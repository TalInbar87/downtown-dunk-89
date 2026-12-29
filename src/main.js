// Fonts are bundled with the game (not loaded from Google) so it works offline.
import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/rubik/latin-400.css';
import '@fontsource/rubik/latin-600.css';
import './style.css';
// Offline support: the service worker (dist/sw.js, written at build time) stores the game after the first visit.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
import { createGame, step, act, setInput, togglePause, DIFFS } from './sim.js';
import { TEAMS, POS, rosterFor, NAME_MAX } from './teams.js';
import { encodeSnapshot, applySnapshot, sanitizeInput, sanitizeRoster, makeCode, validCode, cleanName, inviteUrl, parseInvite, inviteText } from './protocol.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { hostMatch, joinMatch } from './net.js';

/** @type {(id: string) => any} */
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const teamIdx = (v, d) => (Number.isInteger(v) && v >= 0 && v < TEAMS.length ? v : d);

// ---------- preferences and rosters ----------
let saved = store.get('dd89-rosters', {});
if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
const prefs = store.get('dd89-prefs', {}) || {};
let myT = teamIdx(prefs.me, 0);
let opT = teamIdx(prefs.op, 1);
if (opT === myT) opT = (myT + 1) % TEAMS.length;
let len = [120, 180, 300].includes(prefs.len) ? prefs.len : 120;
let diff = DIFFS.includes(prefs.diff) ? prefs.diff : 'medium';
const savePrefs = () => store.set('dd89-prefs', { ...store.get('dd89-prefs', {}), me: myT, op: opT, len, diff });
const DIFF_HINT = {
  easy: 'The computer misses more, steals less and reacts slowly. Your shots and steals get a boost.',
  medium: 'An even game.',
  hard: 'The computer shoots better, steals and blocks more and closes out fast. Your shots and steals are harder.',
};

// ---------- sound ----------
let ac = null, muted = !!prefs.muted;
function audio() {
  if (!ac) { try { ac = new (window.AudioContext || /** @type {any} */ (window).webkitAudioContext)(); } catch { ac = null; } }
  ac?.resume?.().catch(() => {});
}
function tone(f, d, type = 'square', v = 0.06, slide = 0) {
  if (!ac || muted) return;
  try {
    const o = ac.createOscillator(), n = ac.createGain(), t0 = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + d);
    n.gain.setValueAtTime(v, t0); n.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(n).connect(ac.destination); o.start(); o.stop(t0 + d);
  } catch { /* ignore */ }
}
const SFX = {
  dribble: () => tone(95, 0.07, 'triangle', 0.14),
  swish: () => { tone(1400, 0.3, 'sawtooth', 0.025, 250); tone(660, 0.12, 'square', 0.04, 990); },
  clank: () => tone(320, 0.18, 'square', 0.06, 180),
  buzz: () => tone(130, 0.9, 'square', 0.07),
  whistle: () => tone(2600, 0.35, 'sine', 0.05, 2400),
  pass: () => tone(520, 0.06, 'square', 0.04, 700),
  steal: () => tone(300, 0.2, 'square', 0.05, 900),
  block: () => tone(200, 0.15, 'square', 0.07, 90),
  shoot: () => tone(440, 0.05, 'square', 0.03, 520),
  cross: () => tone(700, 0.08, 'triangle', 0.06, 350),
  reach: () => tone(240, 0.05, 'triangle', 0.08, 160),
};
const BUZZ_ON = ['steal', 'block', 'swish'];
const play = (evs) => {
  evs.forEach((e) => SFX[e]?.());
  // Browsers only allow vibration after the user has really touched the page.
  const tapped = /** @type {any} */ (navigator).userActivation?.hasBeenActive ?? true;
  if (tapped && coarse() && evs.some((e) => BUZZ_ON.includes(e))) { try { navigator.vibrate?.(35); } catch { /* not supported */ } }
};

// ---------- game state ----------
const R = createRenderer($('cv'));
let mode = 'menu'; // menu | local | host | guest
let G = createGame({ humans: [false, false], tids: [myT, opT] }); // attract mode behind the menu
let V = null; // guest's copy of the host's game
let net = null;
let hostLast = null, hostEv = [], sendT = 0;
const gcnt = { a: 0, au: 0, b: 0, c: 0 };
let gSentT = 0, gLastMsg = '', meterT = -1;

const rosterOf = (t) => rosterFor(t, saved);
const status = (m) => { $('stat').textContent = m; };

// Touch device: a coarse pointer, or touch points with no hover (covers tablets with keyboards attached too).
const coarse = () => matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(hover:none)').matches);
const markTouch = () => document.body.classList.toggle('touch', coarse());
markTouch();
matchMedia('(pointer:coarse)').addEventListener?.('change', markTouch);
const fsOK = () => !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false;

/** Full screen + landscape lock where the browser allows it (Android); iPhone uses Add to Home Screen instead. */
function goFull() {
  if (!fsOK() || document.fullscreenElement) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => /** @type {any} */ (screen.orientation)?.lock?.('landscape'))
    .catch(() => {});
}
function leaveFull() {
  try { /** @type {any} */ (screen.orientation)?.unlock?.(); } catch { /* not supported */ }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.addEventListener('fullscreenchange', () => { $('fsB').textContent = document.fullscreenElement ? 'Exit full' : 'Full screen'; });

// ---------- rotate prompt (phones held upright) ----------
const portrait = matchMedia('(orientation: portrait)');
let portraitOK = false, rotPaused = false;
function hideRotate() {
  $('ovRotate').hidden = true;
  if (rotPaused && mode === 'local' && G.mode === 'pause') togglePause(G);
  rotPaused = false;
}
/** On a phone held upright, cover the screen with "rotate your phone" and hold a game vs the computer until it turns. */
function checkRotate() {
  const need = mode !== 'menu' && coarse() && portrait.matches && !portraitOK && G.mode !== 'over';
  if (!need) { hideRotate(); return; }
  if ($('ovRotate').hidden && mode === 'local' && (G.mode === 'live' || G.mode === 'dead')) { togglePause(G); rotPaused = true; }
  $('ovRotate').hidden = false;
}
portrait.addEventListener?.('change', checkRotate);
window.addEventListener('resize', checkRotate);

function showGame(fromClick = false) {
  document.body.classList.add('play');
  $('fsB').hidden = !(coarse() && fsOK());
  if (fromClick && coarse()) goFull();
  $('setup').hidden = true;
  $('ovOver').hidden = true;
  $('ovPause').hidden = true;
  $('pause').hidden = mode !== 'local';
  portraitOK = false;
  checkRotate();
  if (!coarse()) $('cab').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function toMenu() {
  net?.close(); net = null; V = null; mode = 'menu';
  document.body.classList.remove('play');
  leaveFull();
  G = createGame({ humans: [false, false], tids: [myT, opT] });
  $('setup').hidden = false; $('ovOver').hidden = true; $('ovPause').hidden = true;
  hideRotate();
  $('codeOut').hidden = true; $('cancelB').hidden = true; $('invite').hidden = true;
  setOnlineBusy(false);
}

function startLocal() {
  audio();
  G = createGame({ tids: [myT, opT], rosters: [rosterOf(myT), rosterOf(opT)], len, diff, humans: [true, false] });
  mode = 'local';
  showGame(true);
}

// ---------- online ----------
function errText(t) {
  if (t === 'peer-unavailable') return 'No match found with that code. Check it and try again.';
  if (t === 'browser-incompatible') return 'This browser does not support online play.';
  if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(t)) return 'Could not reach the matchmaking service. Check your connection and try again.';
  return 'Connection problem. Try again.';
}
function setOnlineBusy(b) {
  $('hostB').disabled = b; $('joinB').disabled = b; $('code').disabled = b; $('cancelB').hidden = !b;
}

function host() {
  audio();
  const code = makeCode();
  setOnlineBusy(true);
  status('Opening a match…');
  net = hostMatch(code, {
    onReady: () => {
      $('codeOut').hidden = false; $('codeOut').textContent = code.toUpperCase();
      showInvite(code);
      status('Send the invite link (or the code) to your opponent. The game starts when they join.');
    },
    onGuest: () => { $('invite').hidden = true; status('Opponent connected. Tipping off…'); },
    onData: (d) => hostData(d),
    onLeft: () => {
      if (mode === 'host') { G.humans[1] = false; G.ctrl[1] = -1; G.diff = diff; G.msg = 'OPPONENT LEFT'; G.msgT = 2; }
      status('Your opponent left. The computer took over their team.');
    },
    onError: (t) => {
      if (t === 'unavailable-id') { net?.close(); host(); return; }
      status(errText(t)); setOnlineBusy(false); $('codeOut').hidden = true; $('invite').hidden = true;
    },
  });
}

// ---------- invite link ----------
function showInvite(code) {
  const url = inviteUrl(location.href, code), text = inviteText(url, code);
  $('inviteUrl').value = url;
  $('waB').href = 'https://wa.me/?text=' + encodeURIComponent(text);
  $('shareB').hidden = !navigator.share;
  $('shareB').onclick = () => navigator.share({ title: "Downtown Dunk '89", text, url }).catch(() => {});
  $('copyB').textContent = 'Copy link';
  $('invite').hidden = false;
}
async function copyInvite() {
  const box = $('inviteUrl');
  let ok = false;
  try { await navigator.clipboard.writeText(box.value); ok = true; } catch {
    box.select();
    try { ok = document.execCommand('copy'); } catch { /* not supported */ }
  }
  $('copyB').textContent = ok ? 'Copied!' : 'Select & copy';
  if (!ok) box.select();
}
/** Opened from an invite link: fill in the code and point the player at Join. */
function acceptInvite() {
  const code = parseInvite(location.href);
  if (!code) return;
  history.replaceState(null, '', location.pathname); // a refresh or later match should not re-use the code
  $('code').value = code.toUpperCase();
  $('joinB').classList.add('joinme');
  status(`You're invited to match ${code.toUpperCase()}. Pick your team above, then tap Join.`);
  $('joinB').scrollIntoView({ block: 'center' });
}

function hostData(d) {
  if (!d || typeof d !== 'object') return;
  if (d.k === 'hello' && mode !== 'host') {
    let gt = teamIdx(d.team, (myT + 1) % TEAMS.length);
    if (gt === myT) gt = (myT + 1) % TEAMS.length;
    const gr = sanitizeRoster(d.r, rosterFor(gt, {}));
    G = createGame({ tids: [myT, gt], rosters: [rosterOf(myT), gr], len, humans: [true, true] });
    hostLast = { x: 0, y: 0, a: 0, au: 0, b: 0, c: 0 };
    mode = 'host';
    showGame();
  } else if (d.k === 'in' && mode === 'host' && G.humans[1]) {
    const i = sanitizeInput(d);
    setInput(G, 1, i.x, i.y);
    for (const k of ['a', 'au', 'b', 'c']) if (i[k] > hostLast[k]) act(G, 1, k);
    hostLast = i;
  } else if (d.k === 'again' && mode === 'host' && G.mode === 'over') {
    restartHost();
  }
}
function restartHost() {
  G = createGame({ tids: G.tids, rosters: G.rosters, len, humans: [true, !!net?.connected()], diff: net?.connected() ? 'medium' : diff });
  hostLast = { x: 0, y: 0, a: 0, au: 0, b: 0, c: 0 };
  $('ovOver').hidden = true;
}

function join() {
  audio();
  const code = $('code').value.trim().toLowerCase();
  if (!validCode(code)) { status('A match code is 4 letters or digits.'); return; }
  $('joinB').classList.remove('joinme');
  setOnlineBusy(true);
  status('Looking for the match…');
  for (const k in gcnt) gcnt[k] = 0;
  net = joinMatch(code, {
    onOpen: () => {
      net.send({ k: 'hello', team: myT, r: rosterOf(myT).map((p) => ({ n: p.n, num: p.num })) });
      status('Connected. Waiting for the tip-off…');
    },
    onData: (d) => {
      if (!d || d.k !== 'st') return;
      if (!V) { V = createGame({ humans: [true, true] }); mode = 'guest'; showGame(); }
      if (applySnapshot(V, d.s)) play(V.netEvents);
    },
    onLeft: () => { toMenu(); status('The host left the match.'); },
    onError: (t) => { status(errText(t)); setOnlineBusy(false); },
  });
}

function guestSend(force) {
  const [x, y] = inp.dir();
  const msg = { k: 'in', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, ...gcnt };
  const s = JSON.stringify(msg);
  if (force || s !== gLastMsg || gSentT > 0.25) { net?.send(msg); gLastMsg = s; gSentT = 0; }
}

// ---------- controls ----------
function onAct(k) {
  if (mode === 'local' || mode === 'host') act(G, 0, k);
  else if (mode === 'guest' && V) {
    gcnt[k]++;
    if (k === 'a' && V.B.o && V.B.o === V.P[V.ctrl[1]]) meterT = 0;
    if (k === 'au') meterT = -1;
    guestSend(true);
  }
}
function onPause() {
  if (mode !== 'local' || !$('ovRotate').hidden) return;
  togglePause(G);
  $('ovPause').hidden = G.mode !== 'pause';
  if (G.mode === 'pause') $('pauseP').textContent = `${TEAMS[G.tids[0]].name} ${G.sc[0]}, ${TEAMS[G.tids[1]].name} ${G.sc[1]}`;
}
const inp = createInput({
  stick: $('stick'), knob: $('knob'),
  buttons: { a: $('ta'), b: $('tb'), c: $('tc') },
  active: () => mode !== 'menu' && (mode === 'guest' ? V?.mode === 'live' || V?.mode === 'dead' : G.mode === 'live' || G.mode === 'dead'),
  onAct, onPause,
});

// ---------- menu UI ----------
function teamChips(el, get, set) {
  el.textContent = '';
  TEAMS.forEach((t, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip';
    const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = t.c;
    b.append(sw, document.createTextNode(`${t.city} ${t.name}`));
    b.setAttribute('aria-pressed', String(get() === i));
    b.addEventListener('click', () => { set(i); renderMenu(); });
    el.append(b);
  });
}
function renderRoster() {
  const rows = $('rows'), r = rosterOf(myT);
  rows.textContent = '';
  r.forEach((p, i) => {
    const row = document.createElement('div'); row.className = 'rr';
    const pos = document.createElement('span'); pos.className = 'pos'; pos.textContent = POS[i];
    const n = document.createElement('input');
    n.id = `rn${i}`; n.maxLength = NAME_MAX; n.value = p.n; n.setAttribute('aria-label', `${POS[i]} name`);
    const q = document.createElement('input');
    q.id = `rq${i}`; q.type = 'number'; q.min = '0'; q.max = '99'; q.value = String(p.num); q.setAttribute('aria-label', `${POS[i]} number`);
    const rate = document.createElement('span'); rate.className = 'rate';
    rate.textContent = `SPD ${p.v} SHT ${p.s} DEF ${p.d} HGT ${p.h}`;
    const upd = () => {
      const id = TEAMS[myT].id, cur = Array.isArray(saved[id]) ? saved[id] : [];
      const nn = parseInt(q.value, 10);
      cur[i] = { n: cleanName(n.value), num: Number.isInteger(nn) && nn >= 0 && nn <= 99 ? nn : undefined };
      saved[id] = cur; store.set('dd89-rosters', saved);
    };
    n.addEventListener('input', upd); q.addEventListener('input', upd);
    row.append(pos, n, q, rate);
    rows.append(row);
  });
}
function renderMenu() {
  teamChips($('tMe'), () => myT, (i) => { myT = i; if (opT === myT) opT = (myT + 1) % TEAMS.length; });
  teamChips($('tOp'), () => opT, (i) => { if (i !== myT) opT = i; });
  document.querySelectorAll('#lens button').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(+b.dataset.l === len)));
  document.querySelectorAll('#diffs button').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.d === diff)));
  $('diffHint').textContent = DIFF_HINT[diff];
  $('rostTeam').textContent = `${TEAMS[myT].city} ${TEAMS[myT].name}`;
  renderRoster();
  savePrefs();
  if (mode === 'menu') G = createGame({ humans: [false, false], tids: [myT, opT] });
}
document.querySelectorAll('#lens button').forEach((/** @type {HTMLElement} */ b) => b.addEventListener('click', () => { len = +b.dataset.l; renderMenu(); }));
document.querySelectorAll('#diffs button').forEach((/** @type {HTMLElement} */ b) => b.addEventListener('click', () => { if (DIFFS.includes(b.dataset.d)) diff = b.dataset.d; renderMenu(); }));
$('rReset').addEventListener('click', () => { delete saved[TEAMS[myT].id]; store.set('dd89-rosters', saved); renderRoster(); });
$('play').addEventListener('click', startLocal);
$('hostB').addEventListener('click', host);
$('copyB').addEventListener('click', copyInvite);
$('inviteUrl').addEventListener('focus', (e) => /** @type {HTMLInputElement} */ (e.target).select());
$('joinB').addEventListener('click', join);
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('cancelB').addEventListener('click', () => { toMenu(); status(''); });
$('again').addEventListener('click', () => {
  audio();
  if (mode === 'local') startLocal();
  else if (mode === 'host') restartHost();
  else if (mode === 'guest') net?.send({ k: 'again' });
});
$('menuB').addEventListener('click', () => { toMenu(); status(''); });
$('menuOver').addEventListener('click', () => { toMenu(); status(''); });
$('resume').addEventListener('click', onPause);
$('menuPause').addEventListener('click', toMenu);
$('portraitB').addEventListener('click', () => { portraitOK = true; hideRotate(); });
$('pause').addEventListener('click', onPause);
$('fsB').addEventListener('click', () => (document.fullscreenElement ? leaveFull() : goFull()));
// Pause a game against the computer when the phone locks or the player switches apps.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'local' && (G.mode === 'live' || G.mode === 'dead')) onPause();
});
// A long press on the touch controls must not open the system menu or select text.
$('touch').addEventListener('contextmenu', (e) => e.preventDefault());
const muteBtn = $('mute');
const showMute = () => { muteBtn.setAttribute('aria-pressed', String(muted)); muteBtn.textContent = muted ? 'Sound off' : 'Sound on'; };
muteBtn.addEventListener('click', () => { audio(); muted = !muted; store.set('dd89-prefs', { ...store.get('dd89-prefs', {}), muted }); showMute(); });
showMute();
renderMenu();

// ---------- HUD ----------
let hudKey = '';
function hud(S) {
  const c = Math.ceil(S.clock), t = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`;
  const key = [S.sc[0], S.sc[1], S.q, t, Math.ceil(S.shot), S.tids[0], S.tids[1]].join('|');
  if (key === hudKey) return;
  hudKey = key;
  $('s0').textContent = String(S.sc[0]); $('s1').textContent = String(S.sc[1]);
  $('n0').textContent = TEAMS[S.tids[0]].name.toUpperCase(); $('n1').textContent = TEAMS[S.tids[1]].name.toUpperCase();
  $('n0').style.color = TEAMS[S.tids[0]].c; $('n1').style.color = TEAMS[S.tids[1]].c;
  $('s0').style.color = TEAMS[S.tids[0]].c; $('s1').style.color = TEAMS[S.tids[1]].c;
  $('qt').textContent = S.q > 4 ? 'OT' : `Q${S.q}`;
  $('clk').textContent = t; $('shc').textContent = String(Math.ceil(S.shot));
}
function showOver(S, canAgain) {
  if (!$('ovOver').hidden) return;
  const w = S.sc[0] > S.sc[1] ? 0 : 1, T = TEAMS[S.tids[w]];
  $('fin').textContent = `${T.city} ${T.name} win`;
  $('finP').textContent = `Final score ${Math.max(...S.sc)} to ${Math.min(...S.sc)}${S.q > 4 ? ' after overtime' : ''}.`;
  $('again').hidden = !canAgain;
  hideRotate();
  $('ovOver').hidden = false;
}

// ---------- main loop ----------
let last = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000 || 0);
  last = ts;
  if (mode === 'guest' && V) {
    V.T += dt; gSentT += dt;
    for (const p of V.P) {
      const d = Math.hypot(p.tx - p.x, p.ty - p.y), k = d > 8 ? 1 : Math.min(1, dt * 14);
      p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
      if (p.mv) p.ph += dt * 12;
    }
    const B = V.B;
    if (B.st === 'held' && B.o && !B.o.air && !B.o.shoot) {
      const ph = V.T * (B.o.mv ? 10 : 7);
      B.x = B.o.x + B.o.face * 1.3; B.y = B.o.y + 0.6; B.z = 0.3 + Math.abs(Math.sin(ph)) * 2.6;
    } else {
      const k = Math.min(1, dt * 16);
      B.x += (B.tx - B.x) * k; B.y += (B.ty - B.y) * k; B.z += (B.tz - B.z) * k;
    }
    guestSend(false);
    if (meterT >= 0) meterT += dt;
    const mk = V.ctrl[1];
    const meter = meterT >= 0 && mk >= 0 && V.P[mk].shoot ? { k: mk, fill: Math.min(1, meterT / (2 * (11.5 / 34))) } : null;
    if (meter === null && meterT > 1.5) meterT = -1;
    R.draw(V, { marks: ['#ffffff', '#ffd23f'], meter });
    hud(V);
    if (V.mode === 'over') showOver(V, true); else $('ovOver').hidden = true;
  } else {
    if (mode === 'local' || mode === 'host') {
      const [x, y] = inp.dir();
      setInput(G, 0, x, y);
    }
    step(G, dt);
    if (mode === 'menu') {
      G.events.length = 0;
      if (G.mode === 'over') G = createGame({ humans: [false, false], tids: [myT, opT] });
    } else {
      play(G.events);
      hostEv.push(...G.events.filter((e) => e !== 'dribble'));
      G.events.length = 0;
    }
    let meter = null;
    const ck = G.ctrl[0];
    if (mode !== 'menu' && ck >= 0) {
      const p = G.P[ck];
      if (p.shoot && !p.dunk) meter = { k: ck, fill: Math.min(1, p.jt / (2 * (p.v0 / 34))) };
    }
    R.draw(G, { marks: mode === 'menu' ? ['', ''] : ['#ffd23f', mode === 'host' ? '#ffffff' : ''], meter });
    hud(G);
    if (mode !== 'menu' && G.mode === 'over') showOver(G, true);
    if (mode === 'host') {
      sendT += dt;
      if (sendT >= 0.05) { sendT = 0; net?.send({ k: 'st', s: encodeSnapshot(G, hostEv) }); hostEv = []; }
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

acceptInvite();
