import { describe, it, expect } from 'vitest';
import { createArcade, arcadeInput, arcadeTick, arcadeOver, arcadeMatch, isArcadeUrl, IDLE_S, OVER_S } from './arcade.js';

const go = (A, ...evs) => evs.map(([p, e]) => arcadeInput(A, p, e));

describe('isArcadeUrl', () => {
  it('turns on with ?arcade in any form', () => {
    expect(isArcadeUrl('http://localhost:8080/index.html?arcade')).toBe(true);
    expect(isArcadeUrl('https://x.github.io/downtown-dunk-89/?arcade=1')).toBe(true);
    expect(isArcadeUrl('http://127.0.0.1:5173/downtown-dunk-89/?foo=2&arcade')).toBe(true);
    expect(isArcadeUrl('file:///home/pi/dd89/index.html#arcade')).toBe(true);
  });
  it('stays off otherwise', () => {
    expect(isArcadeUrl('https://x.github.io/downtown-dunk-89/')).toBe(false);
    expect(isArcadeUrl('https://x.github.io/downtown-dunk-89/?join=ab12')).toBe(false);
    expect(isArcadeUrl('https://x.github.io/?arcade=0')).toBe(false);
    expect(isArcadeUrl('https://x.github.io/?arcade=false')).toBe(false);
    expect(isArcadeUrl('https://x.github.io/?arcadex')).toBe(false);
    expect(isArcadeUrl('not a url')).toBe(false);
    expect(isArcadeUrl(undefined)).toBe(false);
  });
});

describe('attract screen', () => {
  it('starts in attract and ignores everything but start', () => {
    const A = createArcade(6);
    expect(A.scr).toBe('attract');
    expect(go(A, [0, 'a'], [1, 'b'], [0, 'l'], [0, 'pause'])).toEqual([null, null, null, null]);
    expect(A.scr).toBe('attract');
  });
  it('start 1 opens the 1-player select, start 2 the 2-player select', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    expect(A).toMatchObject({ scr: 'select', n: 1, phase: 'team' });
    const B = createArcade(6);
    arcadeInput(B, 1, 'start');
    expect(B).toMatchObject({ scr: 'select', n: 2, done: [false, false] });
  });
  it('a long attract never times out', () => {
    const A = createArcade(6);
    expect(arcadeTick(A, 500)).toBeNull();
    expect(A.scr).toBe('attract');
  });
});

describe('1-player select', () => {
  it('picks your team, then the computer team and difficulty, then plays', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    go(A, [0, 'r'], [0, 'r']);
    expect(A.sel[0]).toBe(2);
    go(A, [0, 'l']);
    expect(A.sel[0]).toBe(1);
    go(A, [0, 'l'], [0, 'l']);
    expect(A.sel[0]).toBe(5); // wraps
    arcadeInput(A, 0, 'a');
    expect(A.phase).toBe('cpu');
    expect(A.cpu).not.toBe(5);
    go(A, [0, 'u']);
    expect(A.diff).toBe('hard');
    go(A, [0, 'u']);
    expect(A.diff).toBe('hard'); // stops at the top
    go(A, [0, 'd'], [0, 'd'], [0, 'd']);
    expect(A.diff).toBe('easy');
    expect(arcadeInput(A, 0, 'a')).toBe('play');
    expect(A.scr).toBe('game');
    expect(arcadeMatch(A)).toEqual({ tids: [5, A.cpu], humans: [true, false], diff: 'easy', n: 1 });
  });
  it('the computer team skips yours', () => {
    const A = createArcade(3);
    arcadeInput(A, 0, 'start');
    arcadeInput(A, 0, 'a'); // you: team 0, cpu starts at 1
    expect(A.cpu).toBe(1);
    arcadeInput(A, 0, 'r');
    expect(A.cpu).toBe(2);
    arcadeInput(A, 0, 'r');
    expect(A.cpu).toBe(1); // 0 is yours, skipped
    arcadeInput(A, 0, 'l');
    expect(A.cpu).toBe(2);
  });
  it('the computer team moves off yours while you browse', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    arcadeInput(A, 0, 'r'); // you: 1, the computer was on 1
    expect(A.cpu).toBe(2);
    arcadeInput(A, 0, 'l'); // you: 0
    expect(A.cpu).toBe(2);
  });
  it('confirming your team moves the computer off it', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    arcadeInput(A, 0, 'r'); // you: 1, cpu default 1
    arcadeInput(A, 0, 'a');
    expect(A.cpu).toBe(2);
  });
  it('start confirms like A, B goes back', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    arcadeInput(A, 0, 'start');
    expect(A.phase).toBe('cpu');
    arcadeInput(A, 0, 'b');
    expect(A.phase).toBe('team');
    expect(arcadeInput(A, 0, 'b')).toBe('attract');
    expect(A.scr).toBe('attract');
  });
  it('P2 buttons other than start do nothing in 1P select', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    go(A, [1, 'r'], [1, 'a'], [1, 'u']);
    expect(A).toMatchObject({ sel: [0, 1], phase: 'team', diff: 'medium', n: 1 });
  });
  it('P2 can join with start', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    arcadeInput(A, 0, 'r');
    arcadeInput(A, 0, 'a'); // you: 1, cpu now 2
    arcadeInput(A, 1, 'start');
    expect(A).toMatchObject({ n: 2, done: [true, false] });
    expect(A.sel).toEqual([1, 2]);
  });
  it('joining before P1 confirms leaves both picking', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    arcadeInput(A, 1, 'start');
    expect(A).toMatchObject({ n: 2, done: [false, false], sel: [0, 1] });
  });
});

describe('2-player select', () => {
  const two = () => { const A = createArcade(4); arcadeInput(A, 1, 'start'); return A; };
  it('each player picks with their own stick and A, the game starts when both are in', () => {
    const A = two();
    arcadeInput(A, 0, 'r'); // 1 is P2's: skip to 2
    expect(A.sel[0]).toBe(2);
    arcadeInput(A, 1, 'l');
    expect(A.sel[1]).toBe(0);
    expect(arcadeInput(A, 0, 'a')).toBeNull();
    expect(A.done).toEqual([true, false]);
    arcadeInput(A, 0, 'r'); // locked in
    expect(A.sel[0]).toBe(2);
    arcadeInput(A, 1, 'r');
    arcadeInput(A, 1, 'r');
    expect(A.sel[1]).toBe(3); // 0 -> 1 -> 3, skipping P1's 2
    expect(arcadeInput(A, 1, 'start')).toBe('play');
    expect(arcadeMatch(A)).toEqual({ tids: [2, 3], humans: [true, true], diff: 'medium', n: 2 });
  });
  it('B unlocks a pick, difficulty does not change', () => {
    const A = two();
    arcadeInput(A, 0, 'a');
    arcadeInput(A, 0, 'b');
    expect(A.done).toEqual([false, false]);
    arcadeInput(A, 0, 'u');
    expect(A.diff).toBe('medium');
    arcadeInput(A, 0, 'b');
    expect(A.scr).toBe('select');
  });
  it('a second A from a locked-in player does nothing', () => {
    const A = two();
    arcadeInput(A, 0, 'a');
    expect(arcadeInput(A, 0, 'a')).toBeNull();
    expect(A.done).toEqual([true, false]);
  });
});

describe('select idle timeout', () => {
  it('goes back to attract after a minute without input', () => {
    const A = createArcade(6);
    arcadeInput(A, 0, 'start');
    expect(arcadeTick(A, IDLE_S - 1)).toBeNull();
    arcadeInput(A, 0, 'r'); // resets the timer
    expect(arcadeTick(A, IDLE_S - 1)).toBeNull();
    expect(arcadeTick(A, 2)).toBe('attract');
    expect(A.scr).toBe('attract');
  });
});

describe('in game, pause and game over', () => {
  const playing = (n = 1) => {
    const A = createArcade(6);
    arcadeInput(A, n - 1, 'start');
    if (n === 1) { arcadeInput(A, 0, 'a'); arcadeInput(A, 0, 'a'); } else { arcadeInput(A, 0, 'a'); arcadeInput(A, 1, 'a'); }
    expect(A.scr).toBe('game');
    return A;
  };
  it('start pauses; A or start resumes', () => {
    const A = playing();
    expect(arcadeInput(A, 0, 'a')).toBeNull();
    expect(arcadeInput(A, 0, 'start')).toBe('pause');
    expect(A.scr).toBe('pause');
    expect(arcadeInput(A, 0, 'a')).toBe('resume');
    expect(arcadeInput(A, 0, 'pause')).toBe('pause');
    expect(arcadeInput(A, 0, 'start')).toBe('resume');
    expect(A.scr).toBe('game');
  });
  it('B on the pause screen quits to attract', () => {
    const A = playing();
    arcadeInput(A, 0, 'start');
    expect(arcadeInput(A, 0, 'b')).toBe('attract');
    expect(A.scr).toBe('attract');
  });
  it('only players in the game can pause it', () => {
    const A = playing(1);
    expect(arcadeInput(A, 1, 'start')).toBeNull();
    const B = playing(2);
    expect(arcadeInput(B, 1, 'start')).toBe('pause');
    expect(arcadeInput(B, 1, 'a')).toBe('resume');
  });
  it('the keyboard pause key works for P1 at any time in game', () => {
    const A = playing(2);
    expect(arcadeInput(A, 0, 'pause')).toBe('pause');
    expect(arcadeInput(A, 0, 'pause')).toBe('resume');
  });
  it('game over returns to attract after a few seconds', () => {
    const A = playing();
    arcadeTick(A, 100); // game time does not count
    expect(A.scr).toBe('game');
    arcadeOver(A);
    expect(A.scr).toBe('over');
    expect(arcadeTick(A, OVER_S - 0.5)).toBeNull();
    expect(arcadeTick(A, 1)).toBe('attract');
    expect(A.scr).toBe('attract');
  });
  it('start on game over plays again with the same teams', () => {
    const A = playing(2);
    const m = arcadeMatch(A);
    arcadeOver(A);
    expect(arcadeInput(A, 0, 'a')).toBeNull();
    expect(arcadeInput(A, 1, 'start')).toBe('play');
    expect(A.scr).toBe('game');
    expect(arcadeMatch(A)).toEqual(m);
  });
  it('arcadeOver only applies during a game', () => {
    const A = createArcade(6);
    arcadeOver(A);
    expect(A.scr).toBe('attract');
  });
});
