// Canvas drawing: 16-bit style side view of the court. Reads game state, never changes it.
import { TEAMS } from './teams.js';
import { RIM, RY } from './sim.js';

const W = 960, H = 540, SX = 9.6, OX = 29, SY = 5.6, OY = 232, ZS = 6.2;
const sx = (x) => OX + x * SX;
const sy = (y, z = 0) => OY + y * SY - z * ZS;
const SKINS = ['#8d5a3b', '#f1c39b', '#6b4129', '#c68a5e', '#e0a978', '#5a3520', '#b07850', '#f5d0b0'];
const HAIRS = ['#1b0f0a', '#6b3b12', '#120a07', '#2a1a10', '#d8b25a', '#0f0805'];
const SHIRTS = ['#7a2b3a', '#3d5a8a', '#c9a14a', '#5d7d4a', '#8a5a9a', '#d06a3a', '#e8e0cc', '#2f2f45'];
const FONT = '"Press Start 2P", monospace';

const hashI = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  const crowd = [];
  for (let y = 26; y < 196; y += 13)
    for (let x = ((y / 13) % 2) * 6; x < W; x += 12)
      crowd.push({ x, y, c: SHIRTS[(Math.random() * SHIRTS.length) | 0], h: SKINS[(Math.random() * SKINS.length) | 0] });

  function court(V) {
    const t0 = TEAMS[V.tids[0]], t1 = TEAMS[V.tids[1]];
    g.fillStyle = '#24121a'; g.fillRect(0, 0, W, H);
    const jig = V.cheer > 0;
    for (const c of crowd) {
      const j = jig ? Math.round(Math.sin(V.T * 22 + c.x * 0.7) * 2) : 0;
      g.fillStyle = c.c; g.fillRect(c.x, c.y + 4 + j, 8, 8);
      g.fillStyle = c.h; g.fillRect(c.x + 2, c.y + j, 4, 4);
    }
    g.fillStyle = '#0d0609'; g.fillRect(0, 196, W, 26);
    g.font = `10px ${FONT}`; g.textBaseline = 'middle';
    for (let x = 10, k = 0; x < W; x += 240, k++) {
      const t = k % 2 ? t1 : t0;
      g.fillStyle = t.c; g.fillText(`${t.city} ${t.name}`.toUpperCase(), x, 209);
    }
    g.fillStyle = '#6b3a20'; g.fillRect(sx(-2), sy(-1.5), 96 * SX, 53 * SY);
    g.fillStyle = '#d99a55'; g.fillRect(sx(0), sy(0), 94 * SX, 50 * SY);
    g.fillStyle = '#c98a48';
    for (let y = 1; y < 50; y += 2) g.fillRect(sx(0), sy(y), 94 * SX, 2);
    g.fillStyle = t0.c; g.fillRect(sx(0), sy(17), 19 * SX, 16 * SY);
    g.fillStyle = t1.c; g.fillRect(sx(75), sy(17), 19 * SX, 16 * SY);
    g.strokeStyle = '#fff6e6'; g.lineWidth = 2;
    g.strokeRect(sx(0), sy(0), 94 * SX, 50 * SY);
    g.beginPath(); g.moveTo(sx(47), sy(0)); g.lineTo(sx(47), sy(50)); g.stroke();
    const el = (x, r, a0, a1) => { g.beginPath(); g.ellipse(sx(x), sy(RY), r * SX, r * SY, 0, a0, a1); g.stroke(); };
    el(47, 6, 0, 7); el(19, 6, -Math.PI / 2, Math.PI / 2); el(75, 6, Math.PI / 2, Math.PI * 1.5);
    g.strokeRect(sx(0), sy(17), 19 * SX, 16 * SY); g.strokeRect(sx(75), sy(17), 19 * SX, 16 * SY);
    el(RIM[0], 23.75, -Math.PI / 2, Math.PI / 2); el(RIM[1], 23.75, Math.PI / 2, Math.PI * 1.5);
    g.beginPath();
    for (const yy of [1.25, 48.75]) {
      g.moveTo(sx(0), sy(yy)); g.lineTo(sx(RIM[0]), sy(yy));
      g.moveTo(sx(94), sy(yy)); g.lineTo(sx(RIM[1]), sy(yy));
    }
    g.stroke();
    g.fillStyle = '#fff6e6'; g.font = `12px ${FONT}`; g.textAlign = 'center'; g.fillText('DD89', sx(47), sy(RY)); g.textAlign = 'left';
  }

  function hoop(r) {
    const left = r < 47, bx = left ? 4 : 90, px = left ? -1.5 : 95.5;
    g.fillStyle = '#3b3b46';
    g.fillRect(sx(px) - 3, sy(RY, 13), 6, sy(RY) - sy(RY, 13));
    g.fillRect(Math.min(sx(px), sx(bx)), sy(RY, 12.5) - 2, Math.abs(sx(bx) - sx(px)), 5);
    g.fillStyle = '#f4f4f4'; g.fillRect(sx(bx) - 9, sy(RY, 14), 18, sy(RY, 9.4) - sy(RY, 14));
    g.strokeStyle = '#d33'; g.lineWidth = 2; g.strokeRect(sx(bx) - 4, sy(RY, 11.6), 8, sy(RY, 10.1) - sy(RY, 11.6));
    g.strokeStyle = '#eee'; g.lineWidth = 1;
    const rx = sx(r), ry = sy(RY, 10);
    for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(rx + k * 3, ry); g.lineTo(rx + k * 1.6, ry + 16); g.stroke(); }
    g.beginPath(); g.moveTo(rx - 6, ry + 8); g.lineTo(rx + 6, ry + 8); g.stroke();
    g.strokeStyle = '#ff5a1a'; g.lineWidth = 3; g.beginPath(); g.ellipse(rx, ry, 9, 3.5, 0, 0, 7); g.stroke();
  }

  function player(V, p, mark) {
    const tm = TEAMS[V.tids[p.t]], u = 3, f = p.face;
    const X = Math.round(sx(p.x)), Y0 = sy(p.y), Y = Math.round(sy(p.y, p.z));
    const k = hashI(p.n + p.t), skin = SKINS[k % SKINS.length], hair = HAIRS[(k >> 4) % HAIRS.length];
    const tall = p.h >= 9 ? 2 : p.h >= 7 ? 1 : 0, L = Y - tall * u; // tall players get longer legs
    g.fillStyle = '#0005'; g.beginPath(); g.ellipse(X, Y0, 13, 4, 0, 0, 7); g.fill();
    const sw = p.mv && !p.air ? Math.round(Math.sin(p.ph)) : 0;
    g.fillStyle = skin;
    g.fillRect(X - 3 * u, L - 6 * u - sw * u, 2 * u, (5 + tall) * u);
    g.fillRect(X + u, L - 6 * u + sw * u, 2 * u, (5 + tall) * u);
    g.fillStyle = '#f4f4f4'; g.fillRect(X - 3 * u, Y - u - sw * u, 3 * u, u); g.fillRect(X + u, Y - u + sw * u, 3 * u, u);
    g.fillStyle = tm.d; g.fillRect(X - 3 * u, L - 8 * u, 6 * u, 3 * u);
    g.fillStyle = tm.c; g.fillRect(X - 3 * u, L - 13 * u, 6 * u, 5 * u);
    g.fillStyle = tm.n; g.font = `7px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(p.num), X, L - 10.4 * u); g.textAlign = 'left';
    g.fillStyle = skin;
    if (p.shoot || p.air) { g.fillRect(X - 4 * u, L - 18 * u, u, 6 * u); g.fillRect(X + 3 * u, L - 18 * u, u, 6 * u); }
    else {
      g.fillRect(X - 4 * u, L - 13 * u, u, 4 * u); g.fillRect(X + 3 * u, L - 13 * u, u, 4 * u);
      if (V.B.o === p) g.fillRect(f > 0 ? X + 3 * u : X - 5 * u, L - 9 * u, 2 * u, u);
    }
    g.fillRect(X - 2 * u + f, L - 16 * u, 4 * u, 3 * u);
    g.fillStyle = hair; g.fillRect(X - 2 * u + f, L - 17 * u, 4 * u, u + 1);
    g.fillStyle = '#111'; g.fillRect(X + f * u + (f > 0 ? 0 : -1), L - 15 * u, 2, 2);
    if (p.stun) { g.fillStyle = '#ffd23f'; g.font = `8px ${FONT}`; g.fillText('*', X - 9, L - 19 * u); g.fillText('*', X + 5, L - 20 * u); }
    if (mark) {
      g.fillStyle = mark;
      g.beginPath(); g.moveTo(X - 6, L - 21 * u); g.lineTo(X + 6, L - 21 * u); g.lineTo(X, L - 19 * u); g.fill();
    }
    return L;
  }

  function ball(V) {
    const B = V.B, X = sx(B.x), Y = sy(B.y, B.z);
    g.fillStyle = '#0005'; g.beginPath(); g.ellipse(sx(B.x), sy(B.y), 5, 2, 0, 0, 7); g.fill();
    g.fillStyle = '#e8661e'; g.beginPath(); g.arc(X, Y, 5.5, 0, 7); g.fill();
    g.strokeStyle = '#5a2000'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(X - 5, Y); g.lineTo(X + 5, Y); g.moveTo(X, Y - 5); g.lineTo(X, Y + 5); g.stroke();
  }

  /**
   * @param {any} V game state (local game, or the guest's copy built from snapshots)
   * @param {{marks: string[], meter?: {k: number, fill: number}|Array<{k: number, fill: number}|null>|null, names?: boolean}} o
   *   marks[t]: marker colour for team t's controlled player ('' = none)
   *   meter: shot meter over player k (one, or one per human player)
   */
  function draw(V, o) {
    court(V);
    const meters = (Array.isArray(o.meter) ? o.meter : [o.meter]).filter(Boolean);
    const ents = [{ y: RY - 0.1, d: () => hoop(RIM[0]) }, { y: RY - 0.1, d: () => hoop(RIM[1]) }];
    V.P.forEach((p, k) => ents.push({
      y: p.y,
      d: () => {
        const mark = V.ctrl[p.t] === k ? o.marks[p.t] : '';
        const L = player(V, p, mark);
        const mt = meters.find((m) => m.k === k);
        if (mt) {
          const X = sx(p.x), top = L - 72;
          g.fillStyle = '#0d0609'; g.fillRect(X - 20, top, 40, 6);
          g.fillStyle = '#3a7'; g.fillRect(X - 4, top, 8, 6);
          g.fillStyle = '#ffd23f'; g.fillRect(X - 20 + mt.fill * 38, top - 2, 3, 10);
        }
      },
    }));
    ents.push({ y: V.B.y + (V.B.st === 'held' ? 0.05 : 0) - (V.B.st === 'drop' ? 0.2 : 0), d: () => ball(V) });
    ents.sort((a, b) => a.y - b.y).forEach((e) => e.d());

    // name of each controlled player, bottom corners
    g.font = `9px ${FONT}`; g.textBaseline = 'middle';
    for (const t of [0, 1]) {
      const k = V.ctrl[t];
      if (k < 0 || !o.marks[t]) continue;
      const p = V.P[k], txt = `#${p.num} ${p.n}`.toUpperCase();
      g.fillStyle = TEAMS[V.tids[t]].c;
      g.textAlign = t === 0 ? 'left' : 'right';
      g.fillText(txt, t === 0 ? 12 : W - 12, H - 12);
    }
    g.textAlign = 'left';
    if (V.msgT > 0 && V.msg) {
      g.font = `26px ${FONT}`; g.textAlign = 'center';
      g.fillStyle = '#0d0609'; g.fillText(V.msg, W / 2 + 3, 123);
      g.fillStyle = '#ffd23f'; g.fillText(V.msg, W / 2, 120);
      g.textAlign = 'left';
    }
  }
  return { draw };
}
