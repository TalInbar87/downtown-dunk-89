// Keyboard (via a layout from controls.js), gamepads and the touch stick/buttons -> per-player
// direction vectors and button events. Touch drives P1 only.
import { LAYOUTS, keyAction, dirOf, padState, padEdges, padOrder } from './controls.js';

/**
 * @param {{stick: HTMLElement, knob: HTMLElement, buttons: Record<string, HTMLElement>, layout?: string,
 *   active: () => boolean, onAct: (p: number, k: string) => void, onPause: () => void,
 *   onStart?: (p: number) => void, onMenu?: (p: number, ev: string) => void}} o
 *   onAct: game button (a, au = a released, b, c), only while active() (au always, so a shot is never stuck).
 *   onStart: start / coin key or pad start / select. onMenu: every direction and button press, for menus.
 */
export function createInput(o) {
  let layout = LAYOUTS[o.layout] || LAYOUTS.web;
  const K = [{ l: 0, r: 0, u: 0, d: 0 }, { l: 0, r: 0, u: 0, d: 0 }];
  const held = [false, false];
  const padPrev = [null, null], padCur = [null, null];
  let joy = null;
  const onStart = o.onStart || (() => {}), onMenu = o.onMenu || (() => {});

  const press = (p, k) => {
    // Check before onMenu: the press that starts or resumes a game must not also jump in it.
    const live = o.active();
    onMenu(p, k);
    if (!live) return;
    if (k === 'a') { if (held[p]) return; held[p] = true; }
    o.onAct(p, k);
  };
  const releaseA = (p) => { if (held[p]) { held[p] = false; o.onAct(p, 'au'); } };
  const clearKeys = () => { for (const k of K) k.l = k.r = k.u = k.d = 0; releaseA(0); releaseA(1); };

  addEventListener('keydown', (e) => {
    const a = keyAction(layout, e.code);
    if (!a) return;
    if (a.sys === 'pause') { if (!e.repeat) o.onPause(); return; }
    if (e.target instanceof HTMLInputElement && layout === LAYOUTS.web) return;
    if (a.sys === 'start') { e.preventDefault(); if (!e.repeat) onStart(a.p); return; }
    if (a.dir) {
      if (o.active() || layout !== LAYOUTS.web) e.preventDefault();
      if (!e.repeat) onMenu(a.p, a.dir);
      if (o.active()) K[a.p][a.dir] = 1;
    } else if (a.btn) {
      // Alt and Ctrl (arcade P1 buttons) must not reach the browser's own shortcuts.
      if (o.active() || layout !== LAYOUTS.web) e.preventDefault();
      if (!e.repeat) press(a.p, a.btn);
    }
  });
  addEventListener('keyup', (e) => {
    const a = keyAction(layout, e.code);
    if (!a) return;
    if (a.dir) K[a.p][a.dir] = 0;
    if (a.btn) {
      if (o.active() || layout !== LAYOUTS.web) e.preventDefault();
      if (a.btn === 'a') releaseA(a.p);
    }
  });
  addEventListener('blur', clearKeys);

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
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (o.active()) press(0, k); });
    if (k === 'a') for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, () => releaseA(0));
  }

  return {
    /**
     * Direction for player p: touch stick (P1), then gamepad, then keys.
     * @returns {[number, number]}
     */
    dir(p = 0) {
      if (p === 0 && joy) return /** @type {[number, number]} */ (joy);
      const s = padCur[p];
      if (s && (s.x || s.y)) { const m = Math.hypot(s.x, s.y); return [s.x / m, s.y / m]; }
      if (!o.active()) return [0, 0];
      return dirOf(K[p]);
    },
    aHeld: (p = 0) => held[p],
    /** Read the gamepads; call once per frame. First connected pad = P1, second = P2. */
    poll() {
      const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : null;
      const pads = padOrder(list);
      for (let p = 0; p < 2; p++) {
        const cur = pads[p] ? padState(pads[p]) : null;
        padCur[p] = cur;
        for (const ev of padEdges(padPrev[p], cur)) {
          if (ev === 'start' || ev === 'select') onStart(p);
          else if (ev === 'au') releaseA(p);
          else if (ev === 'a' || ev === 'b' || ev === 'c') press(p, ev);
          else onMenu(p, ev);
        }
        padPrev[p] = cur;
      }
    },
    /** Switch keyboard layout ('web', 'duo' or 'arcade'). */
    setLayout(name) { if (LAYOUTS[name] && LAYOUTS[name] !== layout) { clearKeys(); layout = LAYOUTS[name]; } },
  };
}
