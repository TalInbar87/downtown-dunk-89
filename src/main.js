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

// Imports are hoisted; this one sits here to keep the top of the file free for other edits.
import { createArcade, arcadeInput, arcadeTick, arcadeOver, arcadeMatch, isArcadeUrl } from './arcade.js';
import { loadPadMaps } from './controls.js';

// ---------- game state ----------
const R = createRenderer($('cv'));
let mode = 'menu'; // menu | local | host | guest
let duo = false; // local game with two human players
// Arcade cabinet mode (?arcade): full screen, joystick-only menus, arcade keys. On for the page's lifetime.
const ARC = isArcadeUrl(location.href);
const A = createArcade(TEAMS.length);
if (ARC) document.body.classList.add('arcade');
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
  $('keysNow').textContent = duo
    ? 'Player 1: WASD to move, F shoot (hold, let go at the top), G pass, H crossover / steal. Player 2: arrows to move, J shoot, K pass, L crossover / steal. P: pause.'
    : 'Arrows or WASD: move. Space: shoot (hold, let go at the top). K: pass. L: crossover / steal. P: pause.';
  portraitOK = false;
  checkRotate();
  if (!coarse() && !ARC) $('cab').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function toMenu() {
  net?.close(); net = null; V = null; mode = 'menu'; duo = false;
  inp.setLayout(ARC ? 'arcade' : 'web');
  document.body.classList.remove('play');
  if (!ARC) leaveFull();
  G = demoGame();
  $('setup').hidden = false; $('ovOver').hidden = true; $('ovPause').hidden = true;
  hideRotate();
  $('codeOut').hidden = true; $('cancelB').hidden = true; $('invite').hidden = true;
  setOnlineBusy(false);
}

/** The computer-vs-computer game behind the menu (and the arcade attract screen). */
function demoGame() {
  let tids = [myT, opT];
  if (ARC) { const a = Math.floor(Math.random() * TEAMS.length); tids = [a, (a + 1 + Math.floor(Math.random() * (TEAMS.length - 1))) % TEAMS.length]; }
  return createGame({ humans: [false, false], tids });
}

/** A game on this screen: vs the computer, or two players (two = true) with P2 on team 1. */
function startLocal(two = false) {
  audio();
  duo = two;
  G = createGame({ tids: [myT, opT], rosters: [rosterOf(myT), rosterOf(opT)], len, diff: two ? 'medium' : diff, humans: [true, two] });
  mode = 'local';
  inp.setLayout(two ? 'duo' : 'web');
  showGame(true);
}

// ---------- arcade cabinet ----------
/** Start the match the arcade select screen set up. */
function startArcade() {
  audio();
  const m = arcadeMatch(A);
  duo = m.n === 2;
  G = createGame({ tids: m.tids, rosters: m.tids.map(rosterOf), len, diff: m.diff, humans: m.humans });
  mode = 'local';
  showGame();
}
/** Carry out what the arcade flow asked for, then redraw its screen. */
function arcadeDo(cmd) {
  if (cmd === 'play') startArcade();
  else if (cmd === 'attract') toMenu();
  else if (cmd === 'pause' || cmd === 'resume') {
    onPauseLocal();
    // the game could not pause (e.g. it just ended): keep the flow in step with it
    if (cmd === 'pause' && G.mode !== 'pause') A.scr = G.mode === 'over' ? 'over' : 'game';
  }
  renderArcade();
}
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const teamLine = (t) => {
  const T = TEAMS[t], d = el('span', 'tn');
  const sw = el('span', 'sw'); sw.style.background = T.c;
  d.append(sw, document.createTextNode(`${T.city} ${T.name}`.toUpperCase()));
  return d;
};
/** Gamepad button setup on screen (from input.js), or null. */
let padSetup = null;
const STEP_NAME = { a: 'SHOOT', b: 'PASS', c: 'SPECIAL', start: 'START' };
function setupScreen(box) {
  box.classList.add('solid');
  box.append(el('h2', null, 'BUTTON SETUP'));
  if (padSetup.saved) { box.append(el('p', 'blink', 'SAVED!')); return; }
  const which = padSetup.pads > 1 ? `CONTROLLER TYPE ${padSetup.pad} OF ${padSetup.pads}` : 'CONTROLLER';
  box.append(el('p', 'diff', padSetup.bound ? which : `${which}: PRESS ON ANY ONE`));
  padSetup.steps.forEach((k, i) => {
    const r = el('div', 'srow step ' + (i === padSetup.step ? 'on' : i > padSetup.step ? 'off' : ''));
    r.append(el('span', 'who', i < padSetup.step ? 'OK' : i === padSetup.step ? '▶' : ''), el('span', 'tn', `PRESS ${STEP_NAME[k]}`));
    box.append(r);
  });
  box.append(el('p', 'keyhint', 'ESC TO CANCEL'));
}
const padsOn = () => !!navigator.getGamepads && Array.from(navigator.getGamepads()).some((g) => g?.connected);
/** Keyboard help on the arcade screens, left out once a gamepad / USB encoder is in use. */
const keyboardHelp = (box, ...lines) => { if (!padsOn()) lines.forEach((t) => box.append(el('p', 'kbd', t))); };
const KEYS_1P = '1P KEYS: ARROWS MOVE   J SHOOT   K PASS   L STEAL';
const KEYS_2P = '2P KEYS: R F D G MOVE   A SHOOT   S PASS   Q STEAL';
let arcKey = '';
/** Attract and team-select screens over the court (built with textContent only). */
function renderArcade() {
  if (!ARC) return;
  document.body.classList.toggle('pads', padsOn());
  const key = JSON.stringify([A.scr, A.n, A.phase, A.sel, A.cpu, A.diff, A.done, padSetup, padsOn()]);
  if (key === arcKey) return;
  arcKey = key;
  const box = $('ovArc');
  box.textContent = '';
  box.className = 'arcov';
  if (padSetup) {
    setupScreen(box);
  } else if (A.scr === 'attract') {
    box.classList.add('dim');
    box.append(el('h2', 'atitle', "DOWNTOWN DUNK '89"), el('p', 'blink', 'PRESS 1P OR 2P START'), el('p', 'free', 'FREE PLAY'),
      el('p', 'keyhint', 'BUTTON SETUP: HOLD ANY BUTTON 3 S'));
    keyboardHelp(box, 'KEYBOARD: ENTER = 1 PLAYER   2 = 2 PLAYERS');
  } else if (A.scr === 'select') {
    box.classList.add('solid');
    const row = (label, t, state, cls) => {
      const r = el('div', 'srow ' + (cls || ''));
      r.append(el('span', 'who', label), el('span', 'arr', '◀'), teamLine(t), el('span', 'arr', '▶'), el('span', 'st', state));
      return r;
    };
    box.append(el('h2', null, A.n === 1 ? '1 PLAYER' : '2 PLAYERS'));
    if (A.n === 1) {
      box.append(row('1P', A.sel[0], A.phase === 'team' ? 'PICK' : 'OK', A.phase === 'team' ? 'on' : ''));
      box.append(row('CPU', A.cpu, A.phase === 'cpu' ? 'PICK' : '', A.phase === 'cpu' ? 'on' : 'off'));
      box.append(el('p', 'diff', `▲▼ DIFFICULTY: ${A.diff.toUpperCase()}`));
      box.append(el('p', 'keyhint', '◀ ▶ TEAM   A: OK   B: BACK'), el('p', 'join', '2P: PRESS START TO JOIN'));
      keyboardHelp(box, 'ENTER = OK', KEYS_1P);
    } else {
      for (const p of [0, 1]) box.append(row(`${p + 1}P`, A.sel[p], A.done[p] ? 'READY' : 'PICK', A.done[p] ? '' : 'on'));
      box.append(el('p', 'keyhint', '◀ ▶ TEAM   A: READY   B: CHANGE'));
      keyboardHelp(box, KEYS_1P, KEYS_2P);
    }
  } else {
    box.hidden = true;
    return;
  }
  box.hidden = false;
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
function onAct(p, k) {
  if (mode === 'local') { if (G.humans[p]) act(G, p, k); return; }
  if (p !== 0) return; // online: only P1's controls play
  if (mode === 'host') act(G, 0, k);
  else if (mode === 'guest' && V) {
    gcnt[k]++;
    if (k === 'a' && V.B.o && V.B.o === V.P[V.ctrl[1]]) meterT = 0;
    if (k === 'au') meterT = -1;
    guestSend(true);
  }
}
function onPause() {
  if (ARC) { arcadeDo(arcadeInput(A, 0, 'pause')); return; }
  onPauseLocal();
}
function onPauseLocal() {
  if (mode !== 'local' || !$('ovRotate').hidden) return;
  togglePause(G);
  $('ovPause').hidden = G.mode !== 'pause';
  if (G.mode === 'pause') $('pauseP').textContent = `${TEAMS[G.tids[0]].name} ${G.sc[0]}, ${TEAMS[G.tids[1]].name} ${G.sc[1]}`;
}
const inp = createInput({
  stick: $('stick'), knob: $('knob'),
  buttons: { a: $('ta'), b: $('tb'), c: $('tc') },
  active: () => mode !== 'menu' && (mode === 'guest' ? V?.mode === 'live' || V?.mode === 'dead' : G.mode === 'live' || G.mode === 'dead'),
  layout: ARC ? 'arcade' : 'web',
  // Gamepad button mappings, saved per pad id (arcade encoders are wired in any order).
  padMaps: loadPadMaps(store.get('dd89-pads', {})),
  savePadMap: (id, map) => {
    const all = store.get('dd89-pads', {});
    store.set('dd89-pads', { ...(all && typeof all === 'object' && !Array.isArray(all) ? all : {}), [id]: map });
  },
  canSetup: () => ARC && mode === 'menu' && (A.scr === 'attract' || A.scr === 'select'),
  onSetup: (st) => {
    if (st && A.scr === 'select') A.scr = 'attract';
    padSetup = st;
    renderArcade();
  },
  onAct, onPause,
  // Start / coin: drives the arcade flow; on the website it pauses a local game.
  onStart: (p) => {
    if (ARC) { if (A.scr === 'attract') goFull(); arcadeDo(arcadeInput(A, p, 'start')); } else if (mode === 'local') onPauseLocal();
  },
  onMenu: (p, ev) => { if (ARC && A.scr !== 'game') arcadeDo(arcadeInput(A, p, ev)); },
});

if (ARC) {
  // On a regular computer: a click works like 1P start on every screen except during play.
  $('cab').addEventListener('click', () => {
    if (A.scr === 'game' || inp.inSetup()) return;
    if (A.scr === 'attract') goFull();
    arcadeDo(arcadeInput(A, 0, 'start'));
  });
  // The pointer shows while the mouse moves and hides again after 2 seconds.
  let hideT = 0;
  addEventListener('mousemove', () => {
    document.body.classList.add('mouse');
    clearTimeout(hideT);
    hideT = window.setTimeout(() => document.body.classList.remove('mouse'), 2000);
  });
  addEventListener('gamepadconnected', renderArcade);
  addEventListener('gamepaddisconnected', renderArcade);
}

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
  if (mode === 'menu') G = demoGame();
}
document.querySelectorAll('#lens button').forEach((/** @type {HTMLElement} */ b) => b.addEventListener('click', () => { len = +b.dataset.l; renderMenu(); }));
document.querySelectorAll('#diffs button').forEach((/** @type {HTMLElement} */ b) => b.addEventListener('click', () => { if (DIFFS.includes(b.dataset.d)) diff = b.dataset.d; renderMenu(); }));
$('rReset').addEventListener('click', () => { delete saved[TEAMS[myT].id]; store.set('dd89-rosters', saved); renderRoster(); });
$('play').addEventListener('click', () => startLocal(false));
$('play2').addEventListener('click', () => startLocal(true));
$('hostB').addEventListener('click', host);
$('copyB').addEventListener('click', copyInvite);
$('inviteUrl').addEventListener('focus', (e) => /** @type {HTMLInputElement} */ (e.target).select());
$('joinB').addEventListener('click', join);
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('cancelB').addEventListener('click', () => { toMenu(); status(''); });
$('again').addEventListener('click', () => {
  audio();
  if (mode === 'local') startLocal(duo);
  else if (mode === 'host') restartHost();
  else if (mode === 'guest') net?.send({ k: 'again' });
});
$('menuB').addEventListener('click', () => { toMenu(); status(''); });
$('menuOver').addEventListener('click', () => { toMenu(); status(''); });
$('resume').addEventListener('click', onPauseLocal);
$('menuPause').addEventListener('click', toMenu);
$('portraitB').addEventListener('click', () => { portraitOK = true; hideRotate(); });
$('pause').addEventListener('click', onPauseLocal);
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
  const dt = Math.max(0, Math.min(0.05, (ts - last) / 1000 || 0));
  last = ts;
  inp.poll(dt);
  if (ARC) { const cmd = arcadeTick(A, dt); if (cmd) arcadeDo(cmd); }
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
      const [x, y] = inp.dir(0);
      setInput(G, 0, x, y);
      if (mode === 'local' && G.humans[1]) { const [x2, y2] = inp.dir(1); setInput(G, 1, x2, y2); }
    }
    step(G, dt);
    if (mode === 'menu') {
      G.events.length = 0;
      if (G.mode === 'over') G = demoGame();
    } else {
      play(G.events);
      hostEv.push(...G.events.filter((e) => e !== 'dribble'));
      G.events.length = 0;
    }
    // shot meter over each human-controlled shooter (host: only the host's own)
    const meter = [0, 1].map((t) => {
      const ck = G.ctrl[t];
      if (mode === 'menu' || ck < 0 || (t === 1 && mode !== 'local')) return null;
      const p = G.P[ck];
      return p.shoot && !p.dunk ? { k: ck, fill: Math.min(1, p.jt / (2 * (p.v0 / 34))) } : null;
    });
    R.draw(G, { marks: mode === 'menu' ? ['', ''] : ['#ffd23f', mode === 'host' || duo ? '#ffffff' : ''], meter });
    hud(G);
    if (mode !== 'menu' && G.mode === 'over') {
      if (ARC && A.scr !== 'over') { arcadeOver(A); renderArcade(); }
      showOver(G, true);
    }
    if (mode === 'host') {
      sendT += dt;
      if (sendT >= 0.05) { sendT = 0; net?.send({ k: 'st', s: encodeSnapshot(G, hostEv) }); hostEv = []; }
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (ARC) renderArcade(); else acceptInvite();
