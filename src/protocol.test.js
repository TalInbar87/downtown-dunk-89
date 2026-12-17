import { describe, it, expect } from 'vitest';
import { createGame, step } from './sim.js';
import { encodeSnapshot, applySnapshot, sanitizeInput, sanitizeRoster, validCode, makeCode, inviteUrl, parseInvite, inviteText } from './protocol.js';
import { rosterFor } from './teams.js';

describe('snapshot', () => {
  it('round-trips positions, score, clocks and ball owner', () => {
    const G = createGame({ humans: [true, true], rng: () => 0.9 });
    for (let i = 0; i < 90; i++) step(G, 1 / 60);
    G.sc = [12, 9];
    const snap = encodeSnapshot(G);
    const json = JSON.stringify(snap);
    expect(json.length).toBeLessThan(2000);
    const V = createGame({ humans: [true, true], rng: () => 0.5 });
    expect(applySnapshot(V, JSON.parse(json))).toBe(true);
    G.P.forEach((p, k) => {
      expect(Math.abs(V.P[k].tx - p.x)).toBeLessThan(0.11);
      expect(Math.abs(V.P[k].ty - p.y)).toBeLessThan(0.11);
    });
    expect(V.sc).toEqual([12, 9]);
    expect(V.q).toBe(G.q);
    expect(Math.abs(V.clock - G.clock)).toBeLessThan(0.11);
    expect(V.B.o).toBe(V.P[G.P.indexOf(G.B.o)]);
    expect(V.ctrl).toEqual(G.ctrl);
    expect(V.mode).toBe(G.mode);
  });

  it('rejects malformed snapshots without throwing', () => {
    const V = createGame({});
    expect(applySnapshot(V, null)).toBe(false);
    expect(applySnapshot(V, { p: [1, 2, 3] })).toBe(false);
    expect(applySnapshot(V, 'x')).toBe(false);
  });

  it('clamps hostile values in a snapshot', () => {
    const G = createGame({});
    const s = encodeSnapshot(G);
    s.sc = [1e9, -5];
    s.m = '<img src=x onerror=alert(1)>'.repeat(5);
    s.c = [99, -7];
    s.t = [42, 'x'];
    s.b[3] = 55;
    const V = createGame({});
    expect(applySnapshot(V, s)).toBe(true);
    expect(V.sc).toEqual([999, 0]);
    expect(V.msg.length).toBeLessThanOrEqual(24);
    expect(V.ctrl).toEqual([-1, -1]);
    expect(V.tids).toEqual([0, 0]);
    expect(V.B.o).toBe(null);
  });
});

describe('input and roster sanitising', () => {
  it('clamps a remote input', () => {
    expect(sanitizeInput({ x: 5, y: -0.5, a: 3, au: -1, b: 'z', c: 2.7 })).toEqual({ x: 1, y: -0.5, a: 3, au: 0, b: 0, c: 2 });
    expect(sanitizeInput(null)).toEqual({ x: 0, y: 0, a: 0, au: 0, b: 0, c: 0 });
  });

  it('keeps only safe roster names and numbers', () => {
    const fb = rosterFor(1, {});
    const r = sanitizeRoster([{ n: 'Al\u0000‮ice the very long name', num: 150 }, { n: 7, num: 4 }], fb);
    expect(r).toHaveLength(5);
    expect(r[0].n).toBe('Alice the very lon');
    expect(r[0].num).toBe(fb[0].num);
    expect(r[1].n).toBe(fb[1].n);
    expect(r[1].num).toBe(4);
    expect(r[1].v).toBe(fb[1].v);
    expect(sanitizeRoster('bad', fb)).toEqual(fb);
  });
});

describe('match codes', () => {
  it('makes 4-character codes without look-alike letters', () => {
    for (let i = 0; i < 50; i++) {
      const c = makeCode();
      expect(validCode(c)).toBe(true);
      expect(c).toMatch(/^[a-hjkmnp-z2-9]{4}$/);
    }
    expect(validCode('ab1')).toBe(false);
    expect(validCode('AB2C')).toBe(false);
    expect(validCode(null)).toBe(false);
  });
});

describe('invite links', () => {
  const BASE = 'https://talinbar87.github.io/downtown-dunk-89/';

  it('builds a link with the match code', () => {
    expect(inviteUrl(BASE, 'ab3d')).toBe(BASE + '?join=ab3d');
  });

  it('drops any existing query or hash from the page address', () => {
    expect(inviteUrl(BASE + '?join=zzzz#x', 'ab3d')).toBe(BASE + '?join=ab3d');
    expect(inviteUrl(BASE + 'index.html?v=2', 'ab3d')).toBe(BASE + 'index.html?join=ab3d');
  });

  it('refuses to build a link for an invalid code', () => {
    expect(() => inviteUrl(BASE, 'AB')).toThrow();
  });

  it('reads the code back from a link, case-insensitively', () => {
    expect(parseInvite(BASE + '?join=ab3d')).toBe('ab3d');
    expect(parseInvite(BASE + '?join=AB3D')).toBe('ab3d');
    expect(parseInvite(BASE + '?v=1&join=ab3d#top')).toBe('ab3d');
  });

  it('ignores links without a valid code', () => {
    expect(parseInvite(BASE)).toBe(null);
    expect(parseInvite(BASE + '?join=')).toBe(null);
    expect(parseInvite(BASE + '?join=<script>')).toBe(null);
    expect(parseInvite(BASE + '?join=ab1l')).toBe(null);
    expect(parseInvite('not a url')).toBe(null);
  });

  it('writes a short invite message containing the link', () => {
    const t = inviteText(BASE + '?join=ab3d', 'ab3d');
    expect(t).toContain(BASE + '?join=ab3d');
    expect(t).toContain('AB3D');
  });
});
