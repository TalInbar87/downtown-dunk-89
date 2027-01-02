// Controls as data: keyboard layouts and gamepad reading. Pure, no DOM, so it is fully unit tested.
// Actions: { p, dir } moves player p (dir l/r/u/d), { p, btn } presses a/b/c, { sys: 'pause' }, { p, sys: 'start' }.

const mv = (p, d) => ({ p, dir: d });
const bt = (p, b) => ({ p, btn: b });
const PAUSE = { sys: 'pause' };

/** @type {Record<string, Record<string, any>>} */
export const LAYOUTS = {
  // The website, one player: everything drives P1.
  web: {
    ArrowLeft: mv(0, 'l'), KeyA: mv(0, 'l'), ArrowRight: mv(0, 'r'), KeyD: mv(0, 'r'),
    ArrowUp: mv(0, 'u'), KeyW: mv(0, 'u'), ArrowDown: mv(0, 'd'), KeyS: mv(0, 'd'),
    Space: bt(0, 'a'), KeyJ: bt(0, 'a'), KeyK: bt(0, 'b'), KeyX: bt(0, 'b'),
    KeyL: bt(0, 'c'), KeyC: bt(0, 'c'), ShiftLeft: bt(0, 'c'), ShiftRight: bt(0, 'c'),
    KeyP: PAUSE, Escape: PAUSE,
  },
  // The website, two players on one keyboard: P1 on the left half, P2 on the right half.
  duo: {
    KeyA: mv(0, 'l'), KeyD: mv(0, 'r'), KeyW: mv(0, 'u'), KeyS: mv(0, 'd'),
    KeyF: bt(0, 'a'), KeyG: bt(0, 'b'), KeyH: bt(0, 'c'),
    ArrowLeft: mv(1, 'l'), ArrowRight: mv(1, 'r'), ArrowUp: mv(1, 'u'), ArrowDown: mv(1, 'd'),
    KeyJ: bt(1, 'a'), KeyK: bt(1, 'b'), KeyL: bt(1, 'c'),
    KeyP: PAUSE, Escape: PAUSE,
  },
  // Arcade cabinet: the MAME / I-PAC default keys a keyboard encoder sends.
  arcade: {
    ArrowLeft: mv(0, 'l'), ArrowRight: mv(0, 'r'), ArrowUp: mv(0, 'u'), ArrowDown: mv(0, 'd'),
    ControlLeft: bt(0, 'a'), AltLeft: bt(0, 'b'), Space: bt(0, 'c'),
    KeyD: mv(1, 'l'), KeyG: mv(1, 'r'), KeyR: mv(1, 'u'), KeyF: mv(1, 'd'),
    KeyA: bt(1, 'a'), KeyS: bt(1, 'b'), KeyQ: bt(1, 'c'),
    Digit1: { p: 0, sys: 'start' }, Digit2: { p: 1, sys: 'start' },
    Digit5: { p: 0, sys: 'start' }, Digit6: { p: 1, sys: 'start' }, // coin = start (free play)
    // Regular computer keyboard: Enter starts, J/K/L = A/B/C (Ctrl + arrows is a system shortcut on a Mac).
    Enter: { p: 0, sys: 'start' }, NumpadEnter: { p: 0, sys: 'start' },
    KeyJ: bt(0, 'a'), KeyK: bt(0, 'b'), KeyL: bt(0, 'c'),
    KeyP: PAUSE, Escape: PAUSE,
    F2: { sys: 'setup' }, // gamepad button setup
  },
};

/**
 * What a key does in a layout.
 * @param {Record<string, any>|null|undefined} layout
 * @param {string|undefined} code KeyboardEvent.code
 * @returns {{p?: number, dir?: string, btn?: string, sys?: string}|null}
 */
export function keyAction(layout, code) {
  if (!layout || typeof code !== 'string' || !Object.hasOwn(layout, code)) return null;
  return { ...layout[code] };
}

/**
 * Held directions -> unit vector.
 * @param {{l: number, r: number, u: number, d: number}} k
 * @returns {[number, number]}
 */
export function dirOf(k) {
  const x = k.r - k.l, y = k.d - k.u, m = Math.hypot(x, y);
  return m ? [x / m, y / m] : [0, 0];
}

/** Stick dead zone: arcade sticks are digital, so anything past this is a full push. */
export const DEAD = 0.35;
/** Most buttons a pad mapping may name. */
const MAX_BTN = 32;
/** Button mapping used when nothing is saved for a pad: 0 = a, 1 = b, 2/3 = c, 9 = start, 8 = select. */
export const PAD_DEFAULT = Object.freeze({ a: [0], b: [1], c: [2, 3], start: [9], select: [8] });
const btnOn = (b) => (b && typeof b === 'object' ? !!b.pressed || Number(b.value) > 0.5 : Number(b) > 0.5);
const axis = (v) => { const n = Number(v); return Number.isFinite(n) && Math.abs(n) >= DEAD ? Math.sign(n) : 0; };

/**
 * Read a Gamepad into a digital state. USB "zero delay" encoders report a non-standard mapping:
 * the stick on axes 0/1 and buttons in whatever order they were wired, so axes come first and the
 * standard d-pad buttons 12-15 are only a fallback; buttons go through `map`.
 * @param {any} gp Gamepad (or null)
 * @param {{a: number[], b: number[], c: number[], start: number[], select: number[]}} [map]
 * @returns {{x: number, y: number, a: boolean, b: boolean, c: boolean, start: boolean, select: boolean}}
 */
export function padState(gp, map = PAD_DEFAULT) {
  if (!gp || !gp.connected) return { x: 0, y: 0, a: false, b: false, c: false, start: false, select: false };
  const bs = Array.isArray(gp.buttons) ? gp.buttons : [], ax = Array.isArray(gp.axes) ? gp.axes : [];
  const on = (i) => btnOn(bs[i]);
  const any = (list) => list.some(on);
  let x = axis(ax[0]), y = axis(ax[1]);
  if (!x) x = on(14) ? -1 : on(15) ? 1 : 0;
  if (!y) y = on(12) ? -1 : on(13) ? 1 : 0;
  return { x, y, a: any(map.a), b: any(map.b), c: any(map.c), start: any(map.start), select: any(map.select) };
}

/** Indices of the buttons pressed right now (for the button setup screen). */
export function padPressed(gp) {
  if (!gp || !gp.connected || !Array.isArray(gp.buttons)) return [];
  const out = [];
  gp.buttons.forEach((b, i) => { if (i < MAX_BTN && btnOn(b)) out.push(i); });
  return out;
}

const okBtn = (i) => Number.isInteger(i) && i >= 0 && i < MAX_BTN;
/** A saved mapping, checked: arrays of button numbers for a/b/c/start (select optional). Null if bad. */
export function cleanPadMap(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const out = {};
  for (const k of ['a', 'b', 'c', 'start', 'select']) {
    const v = m[k] ?? (k === 'select' ? [] : null);
    if (!Array.isArray(v) || v.length > 4 || !v.every(okBtn)) return null;
    if (k !== 'select' && !v.length) return null;
    out[k] = [...v];
  }
  return /** @type {any} */ (out);
}

/**
 * Saved mappings from storage ({ [gamepad.id]: map }) -> Map, bad entries dropped.
 * Two identical encoders share an id, so they share a mapping.
 * @returns {Map<string, any>}
 */
export function loadPadMaps(raw) {
  const out = new Map();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const id of Object.keys(raw)) {
    if (id.length > 200 || id === '__proto__') continue;
    const m = cleanPadMap(raw[id]);
    if (m) out.set(id, m);
  }
  return out;
}

/** Button setup asks for these in turn: SHOOT, PASS, SPECIAL, START. */
export const SETUP_STEPS = ['a', 'b', 'c', 'start'];
export function createSetup() { return { step: 0, got: [] }; }
/**
 * A button pressed during setup. Returns the finished mapping after the last step, else null.
 * A button already given a job is ignored.
 */
export function setupPress(S, i) {
  if (!okBtn(i) || S.step >= SETUP_STEPS.length || S.got.includes(i)) return null;
  S.got.push(i); S.step++;
  if (S.step < SETUP_STEPS.length) return null;
  const [a, b, c, start] = S.got;
  return { a: [a], b: [b], c: [c], start: [start], select: S.got.includes(8) ? [] : [8] };
}

/**
 * Player slots: slots[p] = gamepad.index of P1 / P2's pad, or null. A pad claims the first free
 * slot when it first presses a button, so two identical encoders that swap order after a reboot
 * still belong to whoever presses first. Returns the player, or -1 if both are taken.
 * @param {(number|null)[]} slots
 */
export function claimSlot(slots, index) {
  const p = slotOf(slots, index);
  if (p >= 0) return p;
  const free = slots.indexOf(null);
  if (free < 0) return -1;
  slots[free] = index;
  return free;
}
/** @param {(number|null)[]} slots */
export function slotOf(slots, index) { return slots.indexOf(index); }
/** Free the slots of pads that are no longer connected. @param {(number|null)[]} slots */
export function dropGone(slots, connected) {
  slots.forEach((ix, p) => { if (ix !== null && !connected.includes(ix)) slots[p] = null; });
}

const NEUTRAL = padState(null);

/**
 * Press events between two pad states: a, au (a released: the shot goes up), b, c, start, select,
 * and l/r/u/d when the stick moves into a direction (for menus).
 * @returns {string[]}
 */
export function padEdges(prev, cur) {
  const p = prev || NEUTRAL, c = cur || NEUTRAL, out = [];
  if (c.a && !p.a) out.push('a');
  if (!c.a && p.a) out.push('au');
  for (const k of ['b', 'c', 'start', 'select']) if (c[k] && !p[k]) out.push(k);
  if (c.x < 0 && p.x >= 0) out.push('l');
  if (c.x > 0 && p.x <= 0) out.push('r');
  if (c.y < 0 && p.y >= 0) out.push('u');
  if (c.y > 0 && p.y <= 0) out.push('d');
  return out;
}
