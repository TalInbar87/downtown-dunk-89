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
    KeyP: PAUSE, Escape: PAUSE,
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
const btnOn = (b) => (b && typeof b === 'object' ? !!b.pressed || Number(b.value) > 0.5 : Number(b) > 0.5);
const axis = (v) => { const n = Number(v); return Number.isFinite(n) && Math.abs(n) >= DEAD ? Math.sign(n) : 0; };

/**
 * Read a Gamepad into a digital state. USB "zero delay" encoders show up like this.
 * @param {any} gp Gamepad (or null)
 * @returns {{x: number, y: number, a: boolean, b: boolean, c: boolean, start: boolean, select: boolean}}
 */
export function padState(gp) {
  if (!gp || !gp.connected) return { x: 0, y: 0, a: false, b: false, c: false, start: false, select: false };
  const bs = Array.isArray(gp.buttons) ? gp.buttons : [], ax = Array.isArray(gp.axes) ? gp.axes : [];
  const on = (i) => btnOn(bs[i]);
  let x = axis(ax[0]), y = axis(ax[1]);
  if (on(14)) x = -1; else if (on(15)) x = 1;
  if (on(12)) y = -1; else if (on(13)) y = 1;
  return { x, y, a: on(0), b: on(1), c: on(2) || on(3), start: on(9), select: on(8) };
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

/**
 * Connected pads in order: the first is P1, the second P2.
 * @param {ArrayLike<any>|null} list navigator.getGamepads()
 */
export function padOrder(list) {
  if (!list) return [];
  return Array.from(list).filter((g) => g && g.connected).slice(0, 2);
}
