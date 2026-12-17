// Game simulation: pure logic, no DOM. Units are feet and seconds.
// Court is 94 x 50. Team 0 attacks the right rim, team 1 the left.
import { rosterFor } from './teams.js';

export const RIM = [5.25, 88.75];
export const RY = 25;
export const GRAV = 34;
export const atk = (t) => (t === 0 ? RIM[1] : RIM[0]);
const hyp = Math.hypot;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));

// Offensive spots, as [feet out from the rim, y] for PG, SG, SF, PF, C.
const SPOTS = [[22, 25], [18, 8], [18, 42], [7, 12], [6, 37]];
const BODY = 2.0; // players can't get closer than this (feet)

export const DIFFS = ['easy', 'medium', 'hard'];
// Multipliers for the computer's team (cpu*) and for human-controlled teams (hum*).
const DIFF = {
  easy: { cpuShot: 0.8, humShot: 1.12, cpuSteal: 0.45, humSteal: 1.4, cpuReact: 0.65, cpuSpeed: 0.94, cpuBlock: 0.6 },
  medium: { cpuShot: 1, humShot: 1, cpuSteal: 1, humSteal: 1, cpuReact: 1, cpuSpeed: 1, cpuBlock: 1 },
  hard: { cpuShot: 1.15, humShot: 0.9, cpuSteal: 1.7, humSteal: 0.75, cpuReact: 1.45, cpuSpeed: 1.05, cpuBlock: 1.35 },
};
/** Difficulty multiplier for player p: kind is 'Shot' | 'Steal' | 'React' | 'Speed' | 'Block'. */
const dm = (G, p, kind) => {
  const D = DIFF[G.diff], cpu = !G.humans[p.t];
  return cpu ? D['cpu' + kind] : D['hum' + kind] ?? 1;
};

/**
 * @param {{tids?: number[], rosters?: any[], len?: number, humans?: boolean[], diff?: string, rng?: () => number}} [o]
 */
export function createGame(o = {}) {
  const tids = o.tids || [0, 1];
  const len = o.len || 120;
  const diff = DIFFS.includes(o.diff) ? o.diff : 'medium';
  const humans = o.humans || [true, false];
  const ro = o.rosters || [rosterFor(tids[0], {}), rosterFor(tids[1], {})];
  const P = [];
  for (let t = 0; t < 2; t++)
    for (let i = 0; i < 5; i++) {
      const r = ro[t][i];
      P.push({
        t, i, n: r.n, num: r.num, v: r.v, s: r.s, d: r.d, h: r.h,
        x: 0, y: 0, z: 0, vz: 0, v0: 12, face: 1, ph: 0, mv: 0,
        cd: 0, cdC: 0, stealCd: 0, dec: 0, air: false, shoot: false, dunk: false, jt: 0, rel: 0,
        drive: 0, burst: 0, bx: 0, by: 0, stun: 0, gx: 0, gy: 0, cutT: 0, nc: 3 + i * 1.3, tx: 0, ty: 0,
      });
    }
  const G = {
    P,
    B: { st: 'held', o: null, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, f: null, tx: 0, ty: 0, tz: 0 },
    tids: [...tids], rosters: ro, diff, sc: [0, 0], q: 1, len, clock: len, shot: 24, poss: -1,
    ctrl: [-1, -1], humans: [...humans], inputs: [{ x: 0, y: 0 }, { x: 0, y: 0 }],
    mode: 'live', prev: 'live', msg: '', msgT: 0, deadT: 0, after: null, cheer: 0, T: 0,
    events: [], rng: o.rng || Math.random,
  };
  setup(G, 0);
  return G;
}

const speed = (G, p) => (12 + p.v * 0.35) * dm(G, p, 'Speed');
const nearOpp = (G, p) => {
  let m = 99;
  for (const o of G.P) if (o.t !== p.t) m = Math.min(m, hyp(o.x - p.x, o.y - p.y));
  return m;
};
function nearestT(G, t, x, y, ex) {
  let b = -1, bd = 1e9;
  G.P.forEach((p, k) => {
    if (p.t === t && k !== ex) {
      const d = hyp(p.x - x, p.y - y);
      if (d < bd) { bd = d; b = k; }
    }
  });
  return b;
}
function say(G, m, t = 1) { G.msg = m; G.msgT = t; }
function dead(G, msg, t, team) { G.mode = 'dead'; G.msg = msg; G.msgT = t; G.deadT = t; G.after = team == null ? null : { team }; }

function give(G, p) {
  const ch = G.poss !== p.t;
  const B = G.B;
  B.st = 'held'; B.o = p; B.f = null; G.poss = p.t; p.shoot = false;
  if (ch) G.shot = 24;
  for (const t of [0, 1]) {
    if (!G.humans[t]) { G.ctrl[t] = -1; continue; }
    if (t === p.t) G.ctrl[t] = G.P.indexOf(p);
    else if (ch || G.ctrl[t] < 0) G.ctrl[t] = nearestT(G, t, p.x, p.y, -1);
  }
}

/** Reset positions for a new possession, with `team` bringing the ball up. */
export function setup(G, team) {
  const dir = team === 0 ? 1 : -1, a = atk(team);
  for (const p of G.P)
    Object.assign(p, { z: 0, vz: 0, air: false, shoot: false, dunk: false, drive: 0, burst: 0, stun: 0, cd: 0.5, cdC: 0, dec: 0.4, cutT: 0 });
  const off = G.P.filter((p) => p.t === team);
  off.forEach((p) => {
    const [dx, dy] = SPOTS[p.i];
    p.x = a - dir * (dx + 40); p.y = dy; p.face = dir;
  });
  G.P.filter((p) => p.t !== team).forEach((p) => {
    const man = off[p.i];
    p.x = man.x + dir * 5; p.y = man.y; p.face = -dir;
  });
  for (const p of G.P) { p.gx = p.x; p.gy = p.y; p.tx = p.x; p.ty = p.y; }
  G.poss = -1;
  give(G, off[0]);
  G.shot = 24;
}

export function setInput(G, t, x, y) {
  x = cl(Number(x) || 0, -1, 1); y = cl(Number(y) || 0, -1, 1);
  const m = hyp(x, y);
  if (m > 1) { x /= m; y /= m; }
  G.inputs[t] = { x, y };
}

export function togglePause(G) {
  if (G.mode === 'pause') G.mode = G.prev || 'live';
  else if (G.mode === 'live' || G.mode === 'dead') { G.prev = G.mode; G.mode = 'pause'; }
}

function startShot(G, p) {
  if (G.B.o !== p || p.air) return;
  const a = atk(p.t), d = hyp(a - p.x, RY - p.y);
  p.air = true; p.shoot = true; p.jt = 0; p.burst = 0;
  p.dunk = d < 7.5 && (p.h >= 5 || p.v >= 7);
  p.v0 = p.dunk ? 15 : 11.5; p.vz = p.v0;
  p.rel = p.v0 / GRAV + (G.rng() - 0.5) * 0.16;
  p.face = a > p.x ? 1 : -1;
}

function release(G, p) {
  const R = G.rng, B = G.B;
  p.shoot = false;
  const a = atk(p.t), dir = a > 47 ? 1 : -1, d = hyp(a - p.x, RY - p.y);
  const ap = p.v0 / GRAV, q = Math.max(0, 1 - Math.abs(p.jt - ap) / ap), c = nearOpp(G, p);
  for (const o of G.P)
    if (o.t !== p.t && o.air && o.z > 0.6 && hyp(o.x - p.x, o.y - p.y) < 4 && R() < ((p.dunk ? 0.1 : 0.18) + o.h * 0.03) * dm(G, o, 'Block')) {
      Object.assign(B, { st: 'loose', o: null, x: p.x, y: p.y, z: p.z + 8, vx: -dir * (8 + R() * 8), vy: (R() - 0.5) * 14, vz: 3 });
      p.dunk = false; say(G, 'BLOCKED!'); G.events.push('block');
      return;
    }
  let pct = p.dunk ? 0.93 : d < 4 ? 0.72 : d < 10 ? 0.56 : d < 16 ? 0.47 : d < 23.75 ? 0.41 : d < 28 ? 0.34 : Math.max(0.03, 0.34 - (d - 28) * 0.03);
  pct *= c < 3 ? 0.6 : c < 6 ? 0.82 : 1;
  if (!p.dunk) {
    pct *= (0.5 + 0.65 * q) * (0.8 + p.s * 0.035);
    if (d > 22 && p.s < 5) pct *= 0.75;
  }
  pct = Math.min(0.96, pct * dm(G, p, 'Shot'));
  const make = R() < pct, pts = d > 23.75 ? 3 : 2;
  B.st = 'shot'; B.o = null;
  B.f = {
    x0: B.x, y0: B.y, z0: B.z,
    tx: a + (make ? 0 : (R() - 0.5) * 1.5), ty: RY + (make ? 0 : (R() < 0.5 ? -1 : 1) * (0.9 + R() * 0.6)),
    T: p.dunk ? 0.22 : 0.55 + d * 0.025, t: 0, make, pts, arc: p.dunk ? 0.4 : 4 + d * 0.3, team: p.t, dunk: p.dunk,
  };
  G.events.push('shoot');
}

function passTo(G, p, m) {
  let tgt = m;
  for (const o of G.P) {
    if (o.t === p.t) continue;
    const vx = m.x - p.x, vy = m.y - p.y, L2 = vx * vx + vy * vy || 1;
    const s = cl(((o.x - p.x) * vx + (o.y - p.y) * vy) / L2, 0, 1);
    if (hyp(p.x + vx * s - o.x, p.y + vy * s - o.y) < 2.2 && s > 0.15 && G.rng() < Math.min(0.9, 0.4 * dm(G, o, 'Steal'))) { tgt = o; break; }
  }
  Object.assign(G.B, { st: 'pass', o: null, f: { tgt, from: p }, x: p.x + p.face, y: p.y, z: 5 });
  G.events.push('pass');
}

function bestMate(G, p) {
  const a = atk(p.t);
  let best = null, bs = -1e9;
  for (const m of G.P) {
    if (m.t !== p.t || m === p) continue;
    const open = nearOpp(G, m);
    const s = open - hyp(m.x - p.x, m.y - p.y) * 0.1 - hyp(m.x - a, m.y - RY) * 0.05 + G.rng();
    if (s > bs) { bs = s; best = { p: m, open }; }
  }
  return best;
}

function steal(G, p) { say(G, 'STEAL!'); G.events.push('steal'); give(G, p); }

/** A human defender reaches for the ball: the dribbler's, or a pass flying close by. */
function reach(G, p) {
  if (p.air || p.stealCd > 0) return;
  p.stealCd = 0.8;
  G.events.push('reach');
  const B = G.B, R = G.rng, mul = dm(G, p, 'Steal');
  if (B.st === 'pass' && B.f.from.t !== p.t && hyp(B.x - p.x, B.y - p.y) < 3.5 && R() < Math.min(0.9, 0.5 * mul)) {
    say(G, 'PICKED OFF!'); G.events.push('steal'); give(G, p);
    return;
  }
  const h = B.o;
  if (B.st === 'held' && h && h.t !== p.t && !h.air && hyp(p.x - h.x, p.y - h.y) < 4.2) {
    const ch = (0.22 + p.d * 0.025 - (h.v - 5) * 0.015) * mul;
    if (R() < Math.min(0.85, ch)) { steal(G, p); return; }
  }
  p.stun = 0.3; // a missed reach leaves the defender off balance
}

function crossover(G, p, dx, dy) {
  if (p.cdC > 0 || p.air) return;
  const a = atk(p.t);
  let m = hyp(dx, dy);
  if (!m) { dx = a - p.x; dy = RY - p.y; m = hyp(dx, dy) || 1; }
  p.bx = dx / m; p.by = dy / m; p.burst = 0.45; p.cdC = 1.4; p.face = -p.face;
  G.events.push('cross');
  let shook = false;
  for (const o of G.P)
    if (o.t !== p.t && hyp(o.x - p.x, o.y - p.y) < 5 && G.rng() < 0.35 + (p.v - o.d) * 0.06) { o.stun = 0.7; shook = true; }
  if (shook) say(G, 'SHOOK HIM!', 0.8);
}

/** A button event from a human player on team t: a = shoot/jump down, au = up, b = pass/switch, c = crossover. */
export function act(G, t, k) {
  if (G.mode !== 'live' || !G.humans[t]) return;
  const ci = G.ctrl[t];
  if (ci < 0) return;
  const p = G.P[ci], B = G.B;
  if (k === 'a') {
    if (B.o === p) { startShot(G, p); return; }
    if (p.air) return;
    p.air = true; p.v0 = 12 + p.h * 0.2; p.vz = p.v0;
  } else if (k === 'au') {
    if (p.shoot && !p.dunk) release(G, p);
  } else if (k === 'b') {
    if (B.o === p) {
      if (p.air) return;
      const { x: dx, y: dy } = G.inputs[t];
      let best = null, bs = -1e9;
      for (const m of G.P) {
        if (m.t !== p.t || m === p) continue;
        const vx = m.x - p.x, vy = m.y - p.y, d = hyp(vx, vy) || 1;
        const s = dx || dy ? (vx * dx + vy * dy) / d : nearOpp(G, m) - d * 0.1;
        if (s > bs) { bs = s; best = m; }
      }
      passTo(G, p, best);
    } else if (G.poss !== t || B.st === 'loose') {
      G.ctrl[t] = nearestT(G, t, B.o ? B.o.x : B.x, B.o ? B.o.y : B.y, ci);
    }
  } else if (k === 'c') {
    if (B.o === p) crossover(G, p, G.inputs[t].x, G.inputs[t].y);
    else if (G.poss !== t || B.st === 'pass') reach(G, p);
  }
}

function move(G, p, dx, dy, sp, dt) {
  if (p.air) return;
  if (p.burst > 0) { dx = p.bx; dy = p.by; sp = speed(G, p) * 1.6; }
  const m = hyp(dx, dy);
  if (!m) return;
  if (p.stun > 0) sp *= 0.3;
  p.x += (dx / m) * sp * dt; p.y += (dy / m) * sp * dt;
  p.mv = 1; p.ph += dt * 12;
  if (Math.abs(dx) > 0.2 * m) p.face = Math.sign(dx);
}
// AI movement toward a point, steering around bodies in the way instead of pushing through them.
function moveTo(G, p, tx, ty, sp, dt) {
  let dx = tx - p.x, dy = ty - p.y;
  const d = hyp(dx, dy);
  if (p.burst > 0) { move(G, p, 0, 0, sp, dt); return; }
  if (d < 0.4) return;
  dx /= d; dy /= d;
  let ax = 0, ay = 0;
  for (const q of G.P) {
    if (q === p) continue;
    const qx = q.x - p.x, qy = q.y - p.y, qd = hyp(qx, qy);
    if (qd > 3.5 || qd < 0.001 || qd > d + 1) continue;
    const ahead = (qx * dx + qy * dy) / qd;
    if (ahead < 0.3) continue;
    const side = qx * dy - qy * dx >= 0 ? 1 : -1; // go round on the side away from q
    const w = ((3.5 - qd) / 3.5) * ahead * 1.6;
    ax += -dy * side * w; ay += dx * side * w;
  }
  move(G, p, dx + ax, dy + ay, Math.min(sp, d / dt), dt);
}

function spotOf(G, p) {
  const a = atk(p.t), dir = a > 47 ? 1 : -1;
  let [dx, y] = SPOTS[p.i];
  if (p.cutT > 0) { dx = 4; y = RY + (p.i % 2 ? 3 : -3); }
  const x = a - dir * dx;
  const h = G.B.o;
  if (h && h !== p && hyp(h.x - x, h.y - y) < 7) y += y >= h.y ? 7 : -7;
  return [x, cl(y, 2, 48)];
}

function aiHandler(G, p, dt) {
  const R = G.rng, a = atk(p.t), dir = a > 47 ? 1 : -1, d = hyp(a - p.x, RY - p.y), c = nearOpp(G, p);
  let tx, ty;
  if (p.drive > 0) { tx = a - dir * 2.5; ty = RY + (p.y > RY ? 2 : -2); }
  else { const [sx, sy] = SPOTS[p.i]; tx = a - dir * Math.max(14, sx * 0.9); ty = p.i === 0 ? RY + Math.sin(G.T * 0.9) * 8 : sy; }
  moveTo(G, p, tx, ty, speed(G, p) * 0.92, dt);
  if (!p.mv) p.face = dir;
  if (p.dec > 0) return;
  p.dec = 0.3 + R() * 0.35;
  if (d < 6.5 && R() < 0.7) return startShot(G, p);
  if (G.shot < 2.5 || G.clock < 2.5) return startShot(G, p);
  if (c > 6 && d < 24 && R() < 0.22 + p.s * 0.03) return startShot(G, p);
  if (c < 4.5 && p.cdC <= 0 && R() < 0.3) { crossover(G, p, a - p.x, RY - p.y + (R() - 0.5) * 20); p.drive = 1.2; return; }
  if (c > 4.5 && d < 30 && R() < 0.25) p.drive = 1.4;
  const m = bestMate(G, p);
  if (m && ((m.open > c + 2 && R() < 0.45) || R() < 0.12)) return passTo(G, p, m.p);
  if (d < 26 && R() < 0.05) startShot(G, p);
}

function aiDefend(G, p, dt) {
  const R = G.rng, man = G.P.find((q) => q.t !== p.t && q.i === p.i), B = G.B;
  const r = atk(man.t), onBall = man === B.o;
  const dx = r - man.x, dy = RY - man.y, d = hyp(dx, dy) || 1, off = onBall ? 3.6 : 6;
  let tx = man.x + (dx / d) * off, ty = man.y + (dy / d) * off;
  if (!onBall && B.o && B.o.t === man.t) { tx += (B.o.x - tx) * 0.25; ty += (B.o.y - ty) * 0.25; }
  // Defenders react with a delay: they chase a lagging estimate of where they should be.
  const k = Math.min(1, dt * (2.2 + p.d * 0.25) * dm(G, p, 'React'));
  p.gx += (tx - p.gx) * k; p.gy += (ty - p.gy) * k;
  moveTo(G, p, p.gx, p.gy, speed(G, p), dt);
  if (!p.mv) p.face = Math.sign(man.x - p.x) || 1;
  const dmn = hyp(p.x - man.x, p.y - man.y);
  if (onBall && !man.air && dmn < 4.2 && p.cd <= 0 && p.stun <= 0) {
    p.cd = 1.2;
    if (R() < (0.04 + p.d * 0.008) * dm(G, p, 'Steal')) steal(G, p);
  }
  if (man.shoot && dmn < 5 && !p.air && p.cd <= 0 && p.stun <= 0) {
    p.cd = 1.5;
    if (R() < (0.4 + p.h * 0.03) * dm(G, p, 'Block')) { p.air = true; p.v0 = 12 + p.h * 0.2; p.vz = p.v0; }
  }
}

function ai(G, dt) {
  const B = G.B;
  const chase = new Set();
  if (B.st === 'loose')
    for (const t of [0, 1])
      G.P.filter((p, k) => p.t === t && k !== G.ctrl[t])
        .sort((a, b) => hyp(a.x - B.x, a.y - B.y) - hyp(b.x - B.x, b.y - B.y))
        .slice(0, 2).forEach((p) => chase.add(p));
  G.P.forEach((p, k) => {
    if (k === G.ctrl[0] || k === G.ctrl[1]) return;
    if (B.st === 'loose') { if (chase.has(p)) moveTo(G, p, B.x, B.y, speed(G, p) + 1, dt); return; }
    if (B.st === 'shot') {
      if (p.shoot || p.dunk) return;
      const r = atk(B.f.team), kk = p.t === B.f.team ? 9 : 5, d = hyp(p.x - r, p.y - RY) || 1;
      moveTo(G, p, r + ((p.x - r) / d) * kk, RY + ((p.y - RY) / d) * kk, speed(G, p), dt);
      return;
    }
    if (B.st === 'drop') return;
    if (p.t === G.poss) {
      if (p === B.o) aiHandler(G, p, dt);
      else if (B.st === 'pass' && B.f.tgt === p) moveTo(G, p, B.x, B.y, 6, dt);
      else { const [x, y] = spotOf(G, p); moveTo(G, p, x, y, speed(G, p), dt); }
    } else aiDefend(G, p, dt);
  });
}

function human(G, dt) {
  for (const t of [0, 1]) {
    if (!G.humans[t] || G.ctrl[t] < 0) continue;
    const p = G.P[G.ctrl[t]], { x, y } = G.inputs[t];
    move(G, p, x, y, speed(G, p) * (G.B.o === p ? 0.92 : 1.05), dt);
    p.gx = p.x; p.gy = p.y;
  }
}

function timers(G, dt) {
  for (const p of G.P) {
    p.cd -= dt; p.cdC -= dt; p.stealCd -= dt; p.dec -= dt; p.drive -= dt;
    if (p.burst > 0) p.burst -= dt;
    if (p.stun > 0) p.stun -= dt;
    if (p.cutT > 0) p.cutT -= dt;
    if (p.t === G.poss && p !== G.B.o) {
      p.nc -= dt;
      if (p.nc <= 0) { p.cutT = 1.3; p.nc = 5 + G.rng() * 6; }
    }
  }
}

function jumps(G, dt) {
  for (const p of G.P) {
    if (!p.air) continue;
    if (p.shoot) p.jt += dt;
    p.vz -= GRAV * dt; p.z += p.vz * dt;
    if (p.dunk && p.shoot) {
      const a = atk(p.t), d = hyp(a - p.x, RY - p.y);
      if (d > 1.2) { const s = Math.min(d - 1.2, 12 * dt); p.x += ((a - p.x) / d) * s; p.y += ((RY - p.y) / d) * s; }
    }
    if (p.shoot && G.mode === 'live') {
      const hum = G.humans[p.t] && G.ctrl[p.t] === G.P.indexOf(p);
      if (p.dunk && p.vz <= 0) release(G, p);
      else if (!hum && p.jt >= p.rel) release(G, p);
      else if (p.vz < 0 && p.z < 0.8) release(G, p);
    }
    if (p.z <= 0) { p.z = 0; p.air = false; p.dunk = false; p.vz = 0; }
  }
}

function separate(G) {
  for (let it = 0; it < 2; it++)
    for (let i = 0; i < 10; i++)
      for (let j = i + 1; j < 10; j++) {
        const a = G.P[i], b = G.P[j], dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy);
        if (d < BODY) {
          const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0, s = (BODY - d) / 2;
          a.x -= nx * s; a.y -= ny * s; b.x += nx * s; b.y += ny * s;
        }
      }
  for (const p of G.P) { p.x = cl(p.x, 1, 93); p.y = cl(p.y, 0.5, 49.5); }
}

function ball(G, dt) {
  const B = G.B;
  if (B.st === 'held') {
    const o = B.o;
    if (o.shoot || o.air) { B.x = o.x + o.face * 0.6; B.y = o.y; B.z = o.z + 7.6; }
    else {
      const ph = G.T * (o.mv ? 10 : 7), s = Math.abs(Math.sin(ph)), sg = Math.sin(ph) > 0;
      B.x = o.x + o.face * 1.3; B.y = o.y + 0.6; B.z = 0.3 + s * 2.6;
      if (sg !== B.sg && G.mode === 'live') G.events.push('dribble');
      B.sg = sg;
    }
    return;
  }
  if (B.st === 'pass') {
    const t = B.f.tgt, dx = t.x - B.x, dy = t.y - B.y, d = hyp(dx, dy), s = 48 * dt;
    B.z += (5 - B.z) * Math.min(1, dt * 8);
    if (d <= s + 0.8) { if (t.t !== B.f.from.t) { say(G, 'PICKED OFF!'); G.events.push('steal'); } give(G, t); return; }
    B.x += (dx / d) * s; B.y += (dy / d) * s;
    return;
  }
  if (B.st === 'shot') {
    const f = B.f;
    f.t += dt;
    const s = Math.min(1, f.t / f.T);
    B.x = f.x0 + (f.tx - f.x0) * s; B.y = f.y0 + (f.ty - f.y0) * s;
    B.z = f.z0 + (10 - f.z0) * s + f.arc * 4 * s * (1 - s);
    if (s < 1) return;
    if (f.make) {
      G.sc[f.team] += f.pts; G.cheer = 1.6;
      Object.assign(B, { st: 'drop', x: f.tx, y: RY, z: 10 });
      G.events.push('swish');
      dead(G, f.dunk ? 'SLAM DUNK!' : f.pts === 3 ? 'THREE!' : 'TWO POINTS', 1.4, 1 - f.team);
    } else {
      const dir = f.tx > 47 ? -1 : 1, R = G.rng;
      Object.assign(B, { st: 'loose', vx: dir * (3 + R() * 9), vy: (R() - 0.5) * 14, vz: 5 + R() * 3 });
      G.events.push('clank');
    }
    return;
  }
  if (B.st === 'drop') { B.z = Math.max(0, B.z - 12 * dt); return; }
  // loose ball
  B.vz -= 30 * dt; B.x += B.vx * dt; B.y += B.vy * dt; B.z += B.vz * dt;
  if (B.z <= 0) { B.z = 0; B.vz = Math.abs(B.vz) > 2 ? -B.vz * 0.55 : 0; }
  if (B.z === 0) { B.vx *= 1 - 1.5 * dt; B.vy *= 1 - 1.5 * dt; }
  if (B.x < 1 || B.x > 93) { B.vx *= -0.6; B.x = cl(B.x, 1, 93); }
  if (B.y < 0.5 || B.y > 49.5) { B.vy *= -0.6; B.y = cl(B.y, 0.5, 49.5); }
  if (G.mode !== 'live') return;
  for (const p of G.P) {
    if (p.shoot) continue;
    if (hyp(p.x - B.x, p.y - B.y) < 1.6 + p.h * 0.05 && B.z < p.z + 7.5 + p.h * 0.15) {
      give(G, p); G.shot = 24;
      break;
    }
  }
}

function endQ(G) {
  G.events.push('buzz');
  if (G.q >= 4 && G.sc[0] !== G.sc[1]) { G.mode = 'over'; return; }
  const label = G.q >= 5 ? 'OVERTIME' : 'Q' + G.q;
  G.q++;
  G.clock = G.q > 4 ? 60 : G.len;
  dead(G, 'END OF ' + label, 2, G.q % 2 ? 0 : 1);
}

/** Advance the game by dt seconds. */
export function step(G, dt) {
  G.T += dt;
  if (G.msgT > 0) G.msgT -= dt;
  if (G.cheer > 0) G.cheer -= dt;
  for (const p of G.P) p.mv = 0;
  if (G.mode === 'over' || G.mode === 'pause') return;
  if (G.mode === 'dead') {
    ball(G, dt); jumps(G, dt);
    G.deadT -= dt;
    if (G.deadT <= 0) {
      const f = G.after;
      G.after = null; G.mode = 'live';
      if (f) setup(G, f.team);
    }
    return;
  }
  G.clock -= dt;
  if (G.clock <= 0) {
    G.clock = 0;
    if (G.B.st !== 'shot' && G.B.st !== 'drop') { endQ(G); return; }
  }
  if (G.B.st === 'held' || G.B.st === 'pass') {
    G.shot -= dt;
    if (G.shot <= 0) { G.shot = 0; G.events.push('whistle'); dead(G, 'SHOT CLOCK', 1.4, 1 - G.poss); return; }
  }
  timers(G, dt); human(G, dt); ai(G, dt); jumps(G, dt); separate(G); ball(G, dt);
}
