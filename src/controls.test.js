import { describe, it, expect } from 'vitest';
import {
  LAYOUTS, keyAction, dirOf, padState, padEdges, DEAD, PAD_DEFAULT, padPressed, cleanPadMap, loadPadMaps,
  createSetup, setupPress, SETUP_STEPS, claimSlot, slotOf, dropGone,
} from './controls.js';

describe('keyAction: web layout (single player, unchanged)', () => {
  const L = LAYOUTS.web;
  it('moves with arrows and WASD', () => {
    expect(keyAction(L, 'ArrowLeft')).toEqual({ p: 0, dir: 'l' });
    expect(keyAction(L, 'KeyA')).toEqual({ p: 0, dir: 'l' });
    expect(keyAction(L, 'ArrowRight')).toEqual({ p: 0, dir: 'r' });
    expect(keyAction(L, 'KeyD')).toEqual({ p: 0, dir: 'r' });
    expect(keyAction(L, 'ArrowUp')).toEqual({ p: 0, dir: 'u' });
    expect(keyAction(L, 'KeyW')).toEqual({ p: 0, dir: 'u' });
    expect(keyAction(L, 'ArrowDown')).toEqual({ p: 0, dir: 'd' });
    expect(keyAction(L, 'KeyS')).toEqual({ p: 0, dir: 'd' });
  });
  it('maps the A/B/C buttons', () => {
    for (const c of ['Space', 'KeyJ']) expect(keyAction(L, c)).toEqual({ p: 0, btn: 'a' });
    for (const c of ['KeyK', 'KeyX']) expect(keyAction(L, c)).toEqual({ p: 0, btn: 'b' });
    for (const c of ['KeyL', 'KeyC', 'ShiftLeft', 'ShiftRight']) expect(keyAction(L, c)).toEqual({ p: 0, btn: 'c' });
  });
  it('pauses on P and Escape', () => {
    expect(keyAction(L, 'KeyP')).toEqual({ sys: 'pause' });
    expect(keyAction(L, 'Escape')).toEqual({ sys: 'pause' });
  });
  it('ignores other keys', () => {
    expect(keyAction(L, 'KeyZ')).toBeNull();
    expect(keyAction(L, 'Digit1')).toBeNull();
  });
});

describe('keyAction: arcade layout (MAME / I-PAC defaults)', () => {
  const L = LAYOUTS.arcade;
  it('P1 moves with the arrows and uses LeftCtrl / LeftAlt / Space', () => {
    expect(keyAction(L, 'ArrowUp')).toEqual({ p: 0, dir: 'u' });
    expect(keyAction(L, 'ArrowDown')).toEqual({ p: 0, dir: 'd' });
    expect(keyAction(L, 'ArrowLeft')).toEqual({ p: 0, dir: 'l' });
    expect(keyAction(L, 'ArrowRight')).toEqual({ p: 0, dir: 'r' });
    expect(keyAction(L, 'ControlLeft')).toEqual({ p: 0, btn: 'a' });
    expect(keyAction(L, 'AltLeft')).toEqual({ p: 0, btn: 'b' });
    expect(keyAction(L, 'Space')).toEqual({ p: 0, btn: 'c' });
  });
  it('P2 moves with R/F/D/G and uses A / S / Q', () => {
    expect(keyAction(L, 'KeyR')).toEqual({ p: 1, dir: 'u' });
    expect(keyAction(L, 'KeyF')).toEqual({ p: 1, dir: 'd' });
    expect(keyAction(L, 'KeyD')).toEqual({ p: 1, dir: 'l' });
    expect(keyAction(L, 'KeyG')).toEqual({ p: 1, dir: 'r' });
    expect(keyAction(L, 'KeyA')).toEqual({ p: 1, btn: 'a' });
    expect(keyAction(L, 'KeyS')).toEqual({ p: 1, btn: 'b' });
    expect(keyAction(L, 'KeyQ')).toEqual({ p: 1, btn: 'c' });
  });
  it('start and coin keys start for that player (free play)', () => {
    expect(keyAction(L, 'Digit1')).toEqual({ p: 0, sys: 'start' });
    expect(keyAction(L, 'Digit2')).toEqual({ p: 1, sys: 'start' });
    expect(keyAction(L, 'Digit5')).toEqual({ p: 0, sys: 'start' });
    expect(keyAction(L, 'Digit6')).toEqual({ p: 1, sys: 'start' });
  });
  it('pauses on P and Escape', () => {
    expect(keyAction(L, 'KeyP')).toEqual({ sys: 'pause' });
    expect(keyAction(L, 'Escape')).toEqual({ sys: 'pause' });
  });
  it('WASD is not P1 movement here', () => {
    expect(keyAction(L, 'KeyW')).toBeNull();
  });
  it('F2 opens the pad button setup (arcade only)', () => {
    expect(keyAction(L, 'F2')).toEqual({ sys: 'setup' });
    expect(keyAction(LAYOUTS.web, 'F2')).toBeNull();
  });
});

describe('keyAction: duo layout (two players on one keyboard, website)', () => {
  const L = LAYOUTS.duo;
  it('P1 uses WASD + F/G/H, P2 the arrows + J/K/L', () => {
    expect(keyAction(L, 'KeyW')).toEqual({ p: 0, dir: 'u' });
    expect(keyAction(L, 'KeyA')).toEqual({ p: 0, dir: 'l' });
    expect(keyAction(L, 'KeyF')).toEqual({ p: 0, btn: 'a' });
    expect(keyAction(L, 'KeyG')).toEqual({ p: 0, btn: 'b' });
    expect(keyAction(L, 'KeyH')).toEqual({ p: 0, btn: 'c' });
    expect(keyAction(L, 'ArrowLeft')).toEqual({ p: 1, dir: 'l' });
    expect(keyAction(L, 'KeyJ')).toEqual({ p: 1, btn: 'a' });
    expect(keyAction(L, 'KeyK')).toEqual({ p: 1, btn: 'b' });
    expect(keyAction(L, 'KeyL')).toEqual({ p: 1, btn: 'c' });
    expect(keyAction(L, 'Escape')).toEqual({ sys: 'pause' });
  });
});

describe('keyAction: bad input', () => {
  it('returns null for unknown layouts and codes', () => {
    expect(keyAction(null, 'KeyA')).toBeNull();
    expect(keyAction(LAYOUTS.web, undefined)).toBeNull();
    expect(keyAction(LAYOUTS.web, 'constructor')).toBeNull();
    expect(keyAction(LAYOUTS.web, '__proto__')).toBeNull();
  });
  it('returns a fresh object each time', () => {
    const a = keyAction(LAYOUTS.web, 'KeyJ');
    a.p = 5;
    expect(keyAction(LAYOUTS.web, 'KeyJ')).toEqual({ p: 0, btn: 'a' });
  });
});

describe('dirOf', () => {
  it('turns held directions into a unit vector', () => {
    expect(dirOf({ l: 0, r: 0, u: 0, d: 0 })).toEqual([0, 0]);
    expect(dirOf({ l: 0, r: 1, u: 0, d: 0 })).toEqual([1, 0]);
    expect(dirOf({ l: 1, r: 1, u: 1, d: 0 })).toEqual([0, -1]);
    const [x, y] = dirOf({ l: 0, r: 1, u: 0, d: 1 });
    expect(x).toBeCloseTo(Math.SQRT1_2);
    expect(y).toBeCloseTo(Math.SQRT1_2);
  });
});

/** Minimal fake of the Gamepad API object. */
const pad = ({ axes = [0, 0], pressed = [], index = 0, connected = true } = {}) => ({
  index, connected, axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

describe('padState', () => {
  it('is neutral for a missing or disconnected pad', () => {
    const z = { x: 0, y: 0, a: false, b: false, c: false, start: false, select: false };
    expect(padState(null)).toEqual(z);
    expect(padState(undefined)).toEqual(z);
    expect(padState(pad({ connected: false, pressed: [0] }))).toEqual(z);
  });
  it('reads the stick with a dead zone', () => {
    expect(padState(pad({ axes: [DEAD - 0.05, -(DEAD - 0.05)] }))).toMatchObject({ x: 0, y: 0 });
    expect(padState(pad({ axes: [1, 0] }))).toMatchObject({ x: 1, y: 0 });
    expect(padState(pad({ axes: [-0.9, 0.9] }))).toMatchObject({ x: -1, y: 1 });
  });
  it('the stick on axes 0/1 wins; d-pad buttons are only a fallback (zero-delay encoders have none)', () => {
    expect(padState(pad({ axes: [1, -1], pressed: [14, 13] }))).toMatchObject({ x: 1, y: -1 });
    expect(padState(pad({ axes: [0, 0], pressed: [14, 13] }))).toMatchObject({ x: -1, y: 1 });
  });
  it('reads a non-standard pad with only 2 axes and 10 buttons', () => {
    const g = { connected: true, mapping: '', axes: [-1, 1], buttons: Array.from({ length: 10 }, (_, i) => ({ pressed: i === 4, value: i === 4 ? 1 : 0 })) };
    expect(padState(g, { ...PAD_DEFAULT, a: [4] })).toMatchObject({ x: -1, y: 1, a: true });
  });
  it('reads the d-pad buttons 12-15', () => {
    expect(padState(pad({ pressed: [12] }))).toMatchObject({ x: 0, y: -1 });
    expect(padState(pad({ pressed: [13] }))).toMatchObject({ x: 0, y: 1 });
    expect(padState(pad({ pressed: [14] }))).toMatchObject({ x: -1, y: 0 });
    expect(padState(pad({ pressed: [15] }))).toMatchObject({ x: 1, y: 0 });
  });
  it('maps buttons 0 = a, 1 = b, 2 and 3 = c, 9 = start, 8 = select', () => {
    expect(padState(pad({ pressed: [0] }))).toMatchObject({ a: true, b: false, c: false });
    expect(padState(pad({ pressed: [1] }))).toMatchObject({ a: false, b: true });
    expect(padState(pad({ pressed: [2] }))).toMatchObject({ c: true });
    expect(padState(pad({ pressed: [3] }))).toMatchObject({ c: true });
    expect(padState(pad({ pressed: [9] }))).toMatchObject({ start: true, select: false });
    expect(padState(pad({ pressed: [8] }))).toMatchObject({ select: true, start: false });
  });
  it('uses a saved button mapping', () => {
    const map = { a: [5], b: [6], c: [7], start: [2], select: [] };
    expect(padState(pad({ pressed: [5] }), map)).toMatchObject({ a: true, b: false });
    expect(padState(pad({ pressed: [0] }), map)).toMatchObject({ a: false });
    expect(padState(pad({ pressed: [2] }), map)).toMatchObject({ start: true, c: false });
    expect(padState(pad({ pressed: [8] }), map)).toMatchObject({ select: false });
  });
  it('copes with short axes and button arrays, and analogue values', () => {
    expect(padState({ connected: true, axes: [], buttons: [{ pressed: false, value: 0.9 }] })).toMatchObject({ x: 0, y: 0, a: true });
    expect(padState({ connected: true, axes: [NaN, 'x'], buttons: [] })).toMatchObject({ x: 0, y: 0, a: false });
    expect(padState({ connected: true, axes: [0.2], buttons: [0, 1] })).toMatchObject({ x: 0, a: false, b: true });
  });
});

describe('padEdges', () => {
  const S = (o = {}) => ({ x: 0, y: 0, a: false, b: false, c: false, start: false, select: false, ...o });
  it('reports nothing when nothing changed', () => {
    expect(padEdges(S(), S())).toEqual([]);
    expect(padEdges(S({ a: true, x: 1 }), S({ a: true, x: 1 }))).toEqual([]);
  });
  it('reports button presses and the a release', () => {
    expect(padEdges(S(), S({ a: true }))).toEqual(['a']);
    expect(padEdges(S({ a: true }), S())).toEqual(['au']);
    expect(padEdges(S(), S({ b: true, c: true }))).toEqual(['b', 'c']);
    expect(padEdges(S({ b: true }), S())).toEqual([]);
    expect(padEdges(S(), S({ start: true }))).toEqual(['start']);
    expect(padEdges(S(), S({ select: true }))).toEqual(['select']);
  });
  it('reports a direction when the stick enters it', () => {
    expect(padEdges(S(), S({ x: -1 }))).toEqual(['l']);
    expect(padEdges(S(), S({ x: 1 }))).toEqual(['r']);
    expect(padEdges(S(), S({ y: -1 }))).toEqual(['u']);
    expect(padEdges(S(), S({ y: 1 }))).toEqual(['d']);
    expect(padEdges(S({ x: 1 }), S({ x: 1, y: 1 }))).toEqual(['d']);
    expect(padEdges(S({ x: 1 }), S({ x: -1 }))).toEqual(['l']);
  });
  it('treats a missing previous state as neutral', () => {
    expect(padEdges(null, S({ a: true }))).toEqual(['a']);
    expect(padEdges(S({ a: true }), null)).toEqual(['au']);
  });
});

describe('padPressed', () => {
  it('lists the pressed button indices', () => {
    expect(padPressed(pad({ pressed: [3, 9] }))).toEqual([3, 9]);
    expect(padPressed(pad())).toEqual([]);
    expect(padPressed(null)).toEqual([]);
    expect(padPressed(pad({ connected: false, pressed: [1] }))).toEqual([]);
  });
});

describe('cleanPadMap / loadPadMaps', () => {
  it('keeps a valid map', () => {
    const m = { a: [4], b: [5], c: [6, 7], start: [9], select: [8] };
    expect(cleanPadMap(m)).toEqual(m);
  });
  it('rejects anything malformed', () => {
    expect(cleanPadMap(null)).toBeNull();
    expect(cleanPadMap([])).toBeNull();
    expect(cleanPadMap({ a: [4], b: [5], c: [6] })).toBeNull(); // no start
    expect(cleanPadMap({ a: ['x'], b: [5], c: [6], start: [9] })).toBeNull();
    expect(cleanPadMap({ a: [-1], b: [5], c: [6], start: [9] })).toBeNull();
    expect(cleanPadMap({ a: [99], b: [5], c: [6], start: [9] })).toBeNull();
    expect(cleanPadMap({ a: 4, b: [5], c: [6], start: [9] })).toBeNull();
  });
  it('fills a missing select with nothing and drops unknown keys', () => {
    expect(cleanPadMap({ a: [1], b: [2], c: [3], start: [4], evil: [1] })).toEqual({ a: [1], b: [2], c: [3], start: [4], select: [] });
  });
  it('loads saved maps by pad id, skipping bad entries', () => {
    const good = { a: [1], b: [2], c: [3], start: [4], select: [] };
    const raw = JSON.parse('{"__proto__": {"a": [1]}, "Pad A (0079-0006)": ' + JSON.stringify(good) + ', "bad": 5}');
    const m = loadPadMaps(raw);
    expect(m.get('Pad A (0079-0006)')).toEqual(good);
    expect(m.size).toBe(1);
    expect(loadPadMaps(null).size).toBe(0);
    expect(loadPadMaps([good]).size).toBe(0);
    expect(loadPadMaps({ ['x'.repeat(300)]: good }).size).toBe(0);
  });
  it('has the defaults 0 = a, 1 = b, 2/3 = c, 9 = start, 8 = select', () => {
    expect(PAD_DEFAULT).toEqual({ a: [0], b: [1], c: [2, 3], start: [9], select: [8] });
  });
});

describe('button setup', () => {
  it('asks for shoot, pass, special, start in turn and builds a map', () => {
    expect(SETUP_STEPS).toEqual(['a', 'b', 'c', 'start']);
    const S = createSetup();
    expect(S.step).toBe(0);
    expect(setupPress(S, 4)).toBeNull();
    expect(S.step).toBe(1);
    expect(setupPress(S, 4)).toBeNull(); // the same button twice is ignored
    expect(S.step).toBe(1);
    expect(setupPress(S, 5)).toBeNull();
    expect(setupPress(S, 6)).toBeNull();
    expect(setupPress(S, 2)).toEqual({ a: [4], b: [5], c: [6], start: [2], select: [8] });
    expect(S.step).toBe(4);
    expect(setupPress(S, 7)).toBeNull(); // done
  });
  it('drops select when that button was given another job', () => {
    const S = createSetup();
    [0, 1, 2].forEach((i) => setupPress(S, i));
    expect(setupPress(S, 8)).toEqual({ a: [0], b: [1], c: [2], start: [8], select: [] });
  });
  it('ignores bad button numbers', () => {
    const S = createSetup();
    expect(setupPress(S, -1)).toBeNull();
    expect(setupPress(S, 1.5)).toBeNull();
    expect(S.step).toBe(0);
  });
});

describe('player slots (who is P1 / P2)', () => {
  it('the first pad to press a button is P1, the next P2, remembered by gamepad.index', () => {
    const slots = [null, null];
    expect(slotOf(slots, 3)).toBe(-1);
    expect(claimSlot(slots, 3)).toBe(0);
    expect(claimSlot(slots, 1)).toBe(1);
    expect(claimSlot(slots, 3)).toBe(0); // already P1
    expect(claimSlot(slots, 7)).toBe(-1); // both taken
    expect(slotOf(slots, 1)).toBe(1);
  });
  it('a pad that goes away frees its slot', () => {
    const slots = [2, 0];
    dropGone(slots, [0]);
    expect(slots).toEqual([null, 0]);
    expect(claimSlot(slots, 5)).toBe(0);
  });
});

describe('arcade mode on a regular computer', () => {
  const L = LAYOUTS.arcade;
  it('Enter is player 1 start', () => {
    expect(keyAction(L, 'Enter')).toEqual({ p: 0, sys: 'start' });
    expect(keyAction(L, 'NumpadEnter')).toEqual({ p: 0, sys: 'start' });
  });
  it('J / K / L are player 1 A / B / C, so nobody needs Ctrl + arrows (a system shortcut on a Mac)', () => {
    expect(keyAction(L, 'KeyJ')).toEqual({ p: 0, btn: 'a' });
    expect(keyAction(L, 'KeyK')).toEqual({ p: 0, btn: 'b' });
    expect(keyAction(L, 'KeyL')).toEqual({ p: 0, btn: 'c' });
  });
});
