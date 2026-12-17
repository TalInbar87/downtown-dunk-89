// Online play message format. Everything received from the other browser is
// untrusted: every field is type-checked and clamped before use.
import { TEAMS, rosterFor, NAME_MAX } from './teams.js';

const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE_RE = /^[a-hjkmnp-z2-9]{4}$/;
const MODES = ['live', 'dead', 'over', 'pause'];
const BALL_STATES = ['held', 'pass', 'shot', 'loose', 'drop'];
const EVENTS = ['dribble', 'swish', 'clank', 'buzz', 'whistle', 'pass', 'steal', 'block', 'shoot', 'cross', 'reach'];
// Strips control, zero-width and text-direction characters from names sent by the other player.
// eslint-disable-next-line no-control-regex -- matching control characters is the point here
const BAD_CHARS = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069\\ufeff]', 'g');

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function makeCode() {
  const buf = new Uint32Array(4);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(buf);
  else for (let i = 0; i < 4; i++) buf[i] = Math.floor(Math.random() * 2 ** 32);
  return [...buf].map((n) => CODE_CHARS[n % CODE_CHARS.length]).join('');
}
export const validCode = (c) => typeof c === 'string' && CODE_RE.test(c);

/** Link that opens the game with the match code filled in. Any query or hash on the page address is dropped. */
export function inviteUrl(pageUrl, code) {
  if (!validCode(code)) throw new Error('invalid match code');
  const u = new URL(pageUrl);
  u.search = ''; u.hash = '';
  u.searchParams.set('join', code);
  return u.toString();
}

/** The match code from an invite link, or null if the link has none (or an invalid one). */
export function parseInvite(href) {
  try {
    const c = new URL(href).searchParams.get('join');
    const code = typeof c === 'string' ? c.trim().toLowerCase() : '';
    return validCode(code) ? code : null;
  } catch {
    return null;
  }
}

/** Message sent along with the link (Share / WhatsApp). */
export const inviteText = (url, code) => `Play me in Downtown Dunk '89! Match code ${code.toUpperCase()}: ${url}`;

export function sanitizeInput(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const ctr = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  return { x: clamp(num(r.x), -1, 1), y: clamp(num(r.y), -1, 1), a: ctr(r.a), au: ctr(r.au), b: ctr(r.b), c: ctr(r.c) };
}

export function cleanName(v) {
  return typeof v === 'string' ? v.replace(BAD_CHARS, '').trim().slice(0, NAME_MAX) : '';
}

/** Names and numbers from the other player; ratings always come from `fb`. */
export function sanitizeRoster(raw, fb) {
  if (!Array.isArray(raw)) return fb;
  return fb.map((p, i) => {
    const s = raw[i] && typeof raw[i] === 'object' ? raw[i] : {};
    const n = cleanName(s.n);
    return { ...p, n: n || p.n, num: int(s.num, 0, 99, p.num) };
  });
}

/** Host -> guest: the whole visible game state, small enough to send ~20 times a second. */
export function encodeSnapshot(G, ev = []) {
  const p = [];
  for (const q of G.P)
    p.push(Math.round(q.x * 10), Math.round(q.y * 10), Math.round(q.z * 10), q.face,
      (q.shoot ? 1 : 0) | (q.air ? 2 : 0) | (q.mv ? 4 : 0) | (q.dunk ? 8 : 0) | (q.stun > 0 ? 16 : 0));
  const B = G.B;
  return {
    v: 1, t: G.tids, r: G.rosters.map((r) => r.map((x) => ({ n: x.n, num: x.num }))), p,
    b: [Math.round(B.x * 10), Math.round(B.y * 10), Math.round(B.z * 10), B.o ? G.P.indexOf(B.o) : -1],
    bs: B.st, sc: G.sc, q: G.q, ck: Math.round(G.clock * 10), sh: Math.ceil(G.shot),
    m: G.msg, mt: G.msgT > 0 ? 1 : 0, c: G.ctrl, md: G.mode, ch: G.cheer > 0 ? 1 : 0, e: ev.slice(0, 8),
  };
}

/** Apply a host snapshot to a local copy of the game used only for drawing. */
export function applySnapshot(V, s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.p) || s.p.length !== 50 || !Array.isArray(s.b) || s.b.length !== 4) return false;
  const t = Array.isArray(s.t) ? s.t : [];
  V.tids = [0, 1].map((k) => int(t[k], 0, TEAMS.length - 1, 0));
  if (Array.isArray(s.r)) V.rosters = [0, 1].map((k) => sanitizeRoster(s.r[k], rosterFor(V.tids[k], {})));
  V.P.forEach((q, k) => {
    const o = k * 5, r = V.rosters[q.t][q.i];
    q.n = r.n; q.num = r.num; q.h = r.h;
    q.tx = clamp(num(s.p[o]) / 10, -5, 100); q.ty = clamp(num(s.p[o + 1]) / 10, -5, 55);
    q.z = clamp(num(s.p[o + 2]) / 10, 0, 20); q.face = num(s.p[o + 3]) < 0 ? -1 : 1;
    const f = int(s.p[o + 4], 0, 31, 0);
    q.shoot = !!(f & 1); q.air = !!(f & 2); q.mv = f & 4 ? 1 : 0; q.dunk = !!(f & 8); q.stun = f & 16 ? 1 : 0;
  });
  const B = V.B;
  B.tx = clamp(num(s.b[0]) / 10, -5, 100); B.ty = clamp(num(s.b[1]) / 10, -5, 55); B.tz = clamp(num(s.b[2]) / 10, 0, 40);
  const oi = int(s.b[3], 0, 9, -1);
  B.o = oi >= 0 ? V.P[oi] : null;
  B.st = BALL_STATES.includes(s.bs) ? s.bs : 'loose';
  const sc = Array.isArray(s.sc) ? s.sc : [];
  V.sc = [0, 1].map((k) => clamp(Math.floor(num(sc[k])), 0, 999));
  V.q = int(s.q, 1, 20, 1);
  V.clock = clamp(num(s.ck) / 10, 0, 600);
  V.shot = clamp(num(s.sh), 0, 24);
  V.msg = typeof s.m === 'string' ? s.m.replace(/[^\x20-\x7e]/g, '').slice(0, 24) : '';
  V.msgT = s.mt ? 1 : 0;
  const c = Array.isArray(s.c) ? s.c : [];
  V.ctrl = [0, 1].map((k) => int(c[k], 0, 9, -1));
  V.mode = MODES.includes(s.md) ? s.md : 'live';
  V.cheer = s.ch ? 1 : 0;
  V.netEvents = Array.isArray(s.e) ? s.e.filter((e) => EVENTS.includes(e)).slice(0, 8) : [];
  return true;
}
