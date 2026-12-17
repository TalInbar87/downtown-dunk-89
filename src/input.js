// Keyboard, touch stick and touch buttons -> a direction vector plus button events.
const KM = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
const BTN = { Space: 'a', KeyJ: 'a', KeyK: 'b', KeyX: 'b', KeyL: 'c', KeyC: 'c', ShiftLeft: 'c', ShiftRight: 'c' };

/**
 * @param {{stick: HTMLElement, knob: HTMLElement, buttons: Record<string, HTMLElement>,
 *   active: () => boolean, onAct: (k: string) => void, onPause: () => void}} o
 */
export function createInput(o) {
  const K = { l: 0, r: 0, u: 0, d: 0 };
  let joy = null;
  const held = { a: false };

  const press = (k) => {
    if (k === 'a') { if (held.a) return; held.a = true; }
    o.onAct(k);
  };
  const releaseA = () => { if (held.a) { held.a = false; o.onAct('au'); } };

  addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' || e.code === 'Escape') { o.onPause(); return; }
    if (!o.active()) return;
    if (e.target instanceof HTMLInputElement) return;
    const d = KM[e.code];
    if (d) { K[d] = 1; e.preventDefault(); }
    const b = BTN[e.code];
    if (b) { e.preventDefault(); if (!e.repeat) press(b); }
  });
  addEventListener('keyup', (e) => {
    const d = KM[e.code];
    if (d) K[d] = 0;
    if (BTN[e.code] === 'a') { if (o.active()) e.preventDefault(); releaseA(); }
  });
  addEventListener('blur', () => { K.l = K.r = K.u = K.d = 0; releaseA(); });

  const { stick, knob } = o;
  const at = (e) => {
    const r = stick.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    const m = Math.hypot(dx, dy), R0 = r.width / 2 - 22, k = Math.min(1, R0 / (m || 1));
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    joy = m > 12 ? [dx / m, dy / m] : [0, 0];
  };
  stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); at(e); });
  stick.addEventListener('pointermove', (e) => { if (stick.hasPointerCapture(e.pointerId)) at(e); });
  for (const ev of ['pointerup', 'pointercancel']) stick.addEventListener(ev, () => { joy = null; knob.style.transform = ''; });

  for (const [k, el] of Object.entries(o.buttons)) {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (o.active()) press(k); });
    if (k === 'a') for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, releaseA);
  }

  return {
    /** @returns {[number, number]} */
    dir() {
      if (joy) return /** @type {[number, number]} */ (joy);
      const x = K.r - K.l, y = K.d - K.u, m = Math.hypot(x, y);
      return m ? [x / m, y / m] : [0, 0];
    },
    aHeld: () => held.a,
  };
}
