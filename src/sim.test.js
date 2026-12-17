import { describe, it, expect } from 'vitest';
import { createGame, step, act, setInput, setup, RIM, DIFFS } from './sim.js';

const DT = 1 / 60;
const run = (G, secs) => {
  for (let i = 0; i < Math.round(secs / DT); i++) step(G, DT);
};
const fixed = (v) => () => v;
const team = (G, t) => G.P.filter((p) => p.t === t);
/** Park every player of team t far from the right-hand rim. */
const park = (G, t, x = 6) => team(G, t).forEach((p, i) => { p.x = x; p.y = 5 + i * 9; p.gx = p.x; p.gy = p.y; });

describe('createGame', () => {
  it('starts 5-on-5 with team 0 holding the ball', () => {
    const G = createGame({ rng: fixed(0.5) });
    expect(G.P).toHaveLength(10);
    expect(team(G, 0)).toHaveLength(5);
    expect(team(G, 1)).toHaveLength(5);
    expect(G.B.st).toBe('held');
    expect(G.B.o.t).toBe(0);
    expect(G.ctrl[0]).toBe(G.P.indexOf(G.B.o));
    expect(G.ctrl[1]).toBe(-1);
    expect(G.clock).toBe(120);
    expect(G.mode).toBe('live');
  });
});

describe('movement', () => {
  it('never lets players stand inside each other', () => {
    const G = createGame({ humans: [false, false], rng: fixed(0.5) });
    let min = 99;
    for (let i = 0; i < 1200; i++) {
      step(G, DT);
      for (let a = 0; a < 10; a++)
        for (let b = a + 1; b < 10; b++)
          min = Math.min(min, Math.hypot(G.P[a].x - G.P[b].x, G.P[a].y - G.P[b].y));
    }
    expect(min).toBeGreaterThan(1.4);
  });

  it('on-ball defender keeps a cushion instead of glueing to the handler', () => {
    const G = createGame({ humans: [true, false], rng: fixed(0.9) });
    const h = G.B.o;
    h.x = 60; h.y = 25;
    run(G, 3);
    const d = team(G, 1).find((p) => p.i === h.i);
    const gap = Math.hypot(d.x - h.x, d.y - h.y);
    expect(gap).toBeGreaterThan(2.8);
    expect(gap).toBeLessThan(6);
  });

  it('a crossover can shake the defender and get the handler past him', () => {
    const G = createGame({ humans: [true, false], rng: fixed(0.2) });
    const h = G.B.o;
    h.x = 60; h.y = 25;
    const d = team(G, 1).find((p) => p.i === h.i);
    d.x = 63.6; d.y = 25; d.gx = d.x; d.gy = d.y;
    setInput(G, 0, 1, 0.5);
    act(G, 0, 'c');
    expect(d.stun).toBeGreaterThan(0);
    run(G, 1);
    expect(h.x).toBeGreaterThan(d.x);
    expect(G.B.o).toBe(h);
  });
});

describe('shooting', () => {
  it('a made shot from beyond the arc scores three, then the other team inbounds', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.2) });
    park(G, 1);
    const h = G.B.o;
    h.x = RIM[1] - 25; h.y = 25;
    act(G, 0, 'a');
    run(G, 0.33);
    act(G, 0, 'au');
    run(G, 1.4);
    expect(G.sc[0]).toBe(3);
    run(G, 1.6);
    expect(G.poss).toBe(1);
    expect(G.mode).toBe('live');
    expect(G.events).toContain('swish');
  });

  it('dunks from close range for two', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.2) });
    park(G, 1);
    const h = G.B.o;
    h.x = RIM[1] - 4; h.y = 25;
    act(G, 0, 'a');
    run(G, 1);
    expect(G.sc[0]).toBe(2);
    expect(G.msg).toBe('SLAM DUNK!');
  });

  it('a missed shot becomes a loose ball someone rebounds', () => {
    const G = createGame({ humans: [false, false], rng: fixed(0.99) });
    const h = G.B.o;
    h.x = RIM[1] - 15; h.y = 25;
    G.ctrl = [-1, -1];
    h.air = false;
    act(G, 0, 'a'); // ignored: no human on team 0
    // force a shot through the AI path
    G.P.forEach((p) => { if (p !== h) p.cd = 5; });
    h.dec = 0;
    G.shot = 1;
    run(G, 0.6);
    expect(['shot', 'loose', 'held']).toContain(G.B.st);
    run(G, 4);
    expect(G.B.st === 'held' || G.mode === 'dead').toBe(true);
  });
});

describe('passing and defence', () => {
  it('passes to the teammate in the steering direction and hands over control', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.9) });
    const h = G.B.o;
    const mate = team(G, 0).find((p) => p !== h);
    h.x = 40; h.y = 25; mate.x = 40; mate.y = 45;
    park(G, 1, 85);
    setInput(G, 0, 0, 1);
    act(G, 0, 'b');
    expect(G.B.st).toBe('pass');
    setInput(G, 0, 0, 0);
    run(G, 1);
    expect(G.B.st).toBe('held');
    expect(G.B.o.t).toBe(0);
    expect(G.ctrl[0]).toBe(G.P.indexOf(G.B.o));
  });

  it('a human defender can steal the ball', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.1) });
    setup(G, 1);
    const h = G.B.o;
    const me = G.P[G.ctrl[0]];
    me.x = h.x + 2; me.y = h.y;
    act(G, 0, 'c');
    expect(G.poss).toBe(0);
    expect(G.B.o).toBe(me);
    expect(G.msg).toBe('STEAL!');
  });

  it('switch button moves control to the defender nearest the ball', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.9) });
    setup(G, 1);
    const before = G.ctrl[0];
    act(G, 0, 'b');
    expect(G.ctrl[0]).not.toBe(before);
    expect(G.P[G.ctrl[0]].t).toBe(0);
  });
});

describe('clocks', () => {
  it('shot clock violation gives the ball to the other team', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.9) });
    run(G, 24.2);
    expect(G.msg).toBe('SHOT CLOCK');
    run(G, 1.6);
    expect(G.poss).toBe(1);
  });

  it('game ends after the fourth quarter when someone leads', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.9) });
    G.q = 4; G.clock = 0.05; G.sc = [10, 5];
    run(G, 0.2);
    expect(G.mode).toBe('over');
    expect(G.events).toContain('buzz');
  });

  it('a tie after four quarters goes to a one-minute overtime', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.9) });
    G.q = 4; G.clock = 0.05; G.sc = [8, 8];
    run(G, 0.2);
    expect(G.q).toBe(5);
    expect(G.clock).toBe(60);
    run(G, 2.2);
    expect(G.clock).toBeGreaterThan(59.5);
    expect(G.mode).toBe('live');
  });

  it('a quarter ends and the next one starts', () => {
    const G = createGame({ humans: [true, true], len: 30, rng: fixed(0.9) });
    G.clock = 0.05;
    run(G, 0.2);
    expect(G.msg).toBe('END OF Q1');
    run(G, 2.2);
    expect(G.q).toBe(2);
    expect(G.clock).toBeGreaterThan(29.5);
    expect(G.poss).toBe(1);
  });
});

describe('loose ball', () => {
  it('a player standing on a loose ball picks it up and resets the shot clock', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.9) });
    const p = team(G, 1)[2];
    Object.assign(G.B, { st: 'loose', o: null, x: p.x, y: p.y, z: 1, vx: 0, vy: 0, vz: 0 });
    G.shot = 3;
    step(G, DT);
    expect(G.B.o).toBe(p);
    expect(G.shot).toBe(24);
    expect(G.ctrl[1]).toBe(G.P.indexOf(p));
  });
});

describe('steal button', () => {
  const near = (rng) => {
    const G = createGame({ humans: [true, true], rng: fixed(rng) });
    setup(G, 1);
    const h = G.B.o, me = G.P[G.ctrl[0]];
    me.x = h.x + 2.5; me.y = h.y;
    return { G, h, me };
  };

  it('jumping (A) on defence no longer steals', () => {
    const { G, me } = near(0.01);
    act(G, 0, 'a');
    expect(me.air).toBe(true);
    expect(G.poss).toBe(1);
  });

  it('a missed reach leaves the defender off balance and the ball with the handler', () => {
    const { G, h, me } = near(0.99);
    act(G, 0, 'c');
    expect(G.B.o).toBe(h);
    expect(me.stun).toBeGreaterThan(0);
    expect(G.events).toContain('reach');
  });

  it('cannot be spammed: a second reach right away does nothing', () => {
    const { G, h, me } = near(0.99);
    act(G, 0, 'c');
    G.rng = fixed(0.01);
    act(G, 0, 'c');
    expect(G.B.o).toBe(h);
    me.stealCd = 0;
    act(G, 0, 'c');
    expect(G.B.o).toBe(me);
  });

  it('does not reach a handler who is far away', () => {
    const { G, h, me } = near(0.01);
    me.x = h.x + 8;
    act(G, 0, 'c');
    expect(G.B.o).toBe(h);
  });

  it('can pick off a pass flying past', () => {
    const G = createGame({ humans: [true, true], rng: fixed(0.01) });
    setup(G, 1);
    const me = G.P[G.ctrl[0]];
    Object.assign(G.B, { st: 'pass', o: null, x: me.x + 1.5, y: me.y, z: 5, f: { tgt: G.P[6], from: G.P[5] } });
    act(G, 0, 'c');
    expect(G.B.o).toBe(me);
    expect(G.msg).toBe('PICKED OFF!');
  });
});

describe('difficulty', () => {
  it('defaults to medium and lists three levels', () => {
    expect(createGame({}).diff).toBe('medium');
    expect(DIFFS).toEqual(['easy', 'medium', 'hard']);
    expect(createGame({ diff: 'nonsense' }).diff).toBe('medium');
  });

  const threeBy = (diff) => {
    const G = createGame({ humans: [true, false], diff, rng: fixed(0.4) });
    park(G, 1);
    G.P.filter((p) => p.t === 1).forEach((p) => { p.cd = 99; });
    const h = G.B.o;
    h.x = RIM[1] - 25; h.y = 25;
    act(G, 0, 'a');
    run(G, 0.33);
    act(G, 0, 'au');
    run(G, 1.4);
    return G.sc[0];
  };

  it('the same human three-pointer goes in on easy but not on hard', () => {
    expect(threeBy('easy')).toBe(3);
    expect(threeBy('hard')).toBe(0);
  });

  const cpuStealsIn3s = (diff) => {
    const G = createGame({ humans: [true, false], diff, rng: fixed(0.1) });
    const h = G.B.o;
    h.x = 60; h.y = 25;
    const d = team(G, 1).find((p) => p.i === h.i);
    d.x = 63.5; d.y = 25; d.gx = d.x; d.gy = d.y;
    run(G, 3);
    return G.poss === 1;
  };

  it('computer defenders steal more on hard than on easy', () => {
    expect(cpuStealsIn3s('hard')).toBe(true);
    expect(cpuStealsIn3s('easy')).toBe(false);
  });

  it('computer defenders react faster on hard', () => {
    const gapAfter = (diff) => {
      const G = createGame({ humans: [true, false], diff, rng: fixed(0.99) });
      const h = G.B.o;
      h.x = 50; h.y = 25;
      run(G, 2);
      const d = team(G, 1).find((p) => p.i === h.i);
      setInput(G, 0, 0, 1);
      run(G, 0.5);
      return Math.abs(d.y - h.y);
    };
    expect(gapAfter('hard')).toBeLessThan(gapAfter('easy'));
  });
});
