// Arcade cabinet flow (?arcade): attract -> team select -> game -> pause / game over -> attract.
// Pure state machine driven by joystick/button events, so it works with no mouse and is unit tested.
// Events: l r u d (stick moved), a b c, start (start or coin), pause (keyboard P / Esc).
// arcadeInput / arcadeTick return a command for main.js: 'play' | 'pause' | 'resume' | 'attract' | null.

import { DIFFS } from './sim.js';

/** Seconds without input on a select screen before going back to attract. */
export const IDLE_S = 60;
/** Seconds the final score stays up before going back to attract. */
export const OVER_S = 8;

/** True when the page was opened with ?arcade (any value but 0/false), or #arcade for file:// pages. */
export function isArcadeUrl(href) {
  let u;
  try { u = new URL(String(href)); } catch { return false; }
  if (u.hash === '#arcade') return true;
  if (!u.searchParams.has('arcade')) return false;
  return !['0', 'false', 'off', 'no'].includes(u.searchParams.get('arcade').toLowerCase());
}

/**
 * @param {number} nT number of teams to choose from
 */
export function createArcade(nT) {
  return {
    nT, scr: 'attract', n: 1, phase: 'team', sel: [0, 1], cpu: 1, diff: 'medium',
    done: [false, false], idle: 0, overT: 0,
  };
}

/** Step a team index by d, wrapping, skipping `avoid`. */
function stepTeam(A, i, d, avoid) {
  let j = i;
  do j = (j + d + A.nT) % A.nT; while (j === avoid && A.nT > 1);
  return j;
}

function toAttract(A) { A.scr = 'attract'; A.idle = 0; return 'attract'; }
function play(A) { A.scr = 'game'; return 'play'; }

function select1(A, p, ev) {
  if (p !== 0) {
    if (ev === 'start') { // P2 joins: two players
      A.n = 2;
      A.done = [A.phase === 'cpu', false];
      A.sel[1] = A.phase === 'cpu' ? A.cpu : A.sel[1] === A.sel[0] ? stepTeam(A, A.sel[0], 1, -1) : A.sel[1];
    }
    return null;
  }
  const dx = ev === 'l' ? -1 : ev === 'r' ? 1 : 0;
  if (ev === 'u' || ev === 'd') {
    const k = DIFFS.indexOf(A.diff) + (ev === 'u' ? 1 : -1);
    A.diff = DIFFS[Math.max(0, Math.min(DIFFS.length - 1, k))];
  } else if (A.phase === 'team') {
    if (dx) {
      A.sel[0] = stepTeam(A, A.sel[0], dx, -1);
      if (A.cpu === A.sel[0]) A.cpu = stepTeam(A, A.cpu, dx, A.sel[0]); // never show the same team twice
    } else if (ev === 'a' || ev === 'start') {
      A.phase = 'cpu';
      if (A.cpu === A.sel[0]) A.cpu = stepTeam(A, A.cpu, 1, A.sel[0]);
    } else if (ev === 'b') return toAttract(A);
  } else {
    if (dx) A.cpu = stepTeam(A, A.cpu, dx, A.sel[0]);
    else if (ev === 'a' || ev === 'start') return play(A);
    else if (ev === 'b') A.phase = 'team';
  }
  return null;
}

function select2(A, p, ev) {
  if (p !== 0 && p !== 1) return null;
  const o = 1 - p, dx = ev === 'l' ? -1 : ev === 'r' ? 1 : 0;
  if (A.done[p]) { if (ev === 'b') A.done[p] = false; return null; }
  if (dx) A.sel[p] = stepTeam(A, A.sel[p], dx, A.sel[o]);
  else if (ev === 'a' || ev === 'start') {
    A.done[p] = true;
    if (A.done[o]) return play(A);
  }
  return null;
}

/**
 * One input event from player p.
 * @returns {string|null}
 */
export function arcadeInput(A, p, ev) {
  A.idle = 0;
  switch (A.scr) {
    case 'attract':
      if (ev !== 'start' || (p !== 0 && p !== 1)) return null;
      Object.assign(A, { scr: 'select', n: p + 1, phase: 'team', done: [false, false] });
      if (A.sel[1] === A.sel[0]) A.sel[1] = stepTeam(A, A.sel[0], 1, -1);
      return null;
    case 'select':
      return A.n === 1 ? select1(A, p, ev) : select2(A, p, ev);
    case 'game':
      if (ev === 'pause' || (ev === 'start' && p < A.n)) { A.scr = 'pause'; return 'pause'; }
      return null;
    case 'pause':
      if (ev !== 'pause' && p >= A.n) return null;
      if (ev === 'a' || ev === 'start' || ev === 'pause') { A.scr = 'game'; return 'resume'; }
      if (ev === 'b') return toAttract(A);
      return null;
    case 'over':
      if (ev === 'start') return play(A);
      return null;
    default:
      return null;
  }
}

/** Time passing on the current screen. */
export function arcadeTick(A, dt) {
  if (A.scr === 'select') {
    A.idle += dt;
    if (A.idle >= IDLE_S) return toAttract(A);
  } else if (A.scr === 'over') {
    A.overT += dt;
    if (A.overT >= OVER_S) return toAttract(A);
  }
  return null;
}

/** The game just ended. */
export function arcadeOver(A) {
  if (A.scr !== 'game' && A.scr !== 'pause') return;
  A.scr = 'over'; A.overT = 0;
}

/** The match the select screen set up. Two players always play on medium. */
export function arcadeMatch(A) {
  return A.n === 2
    ? { tids: [A.sel[0], A.sel[1]], humans: [true, true], diff: 'medium', n: 2 }
    : { tids: [A.sel[0], A.cpu], humans: [true, false], diff: A.diff, n: 1 };
}
