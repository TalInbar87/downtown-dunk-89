// Keyboard (via a layout from controls.js), gamepads and the touch stick/buttons -> per-player
// direction vectors and button events. Touch drives P1 only.
import {
  LAYOUTS, keyAction, dirOf, padState, padEdges, padPressed, PAD_DEFAULT, createSetup, setupPress, SETUP_STEPS,
  claimSlot, slotOf, dropGone,
} from './controls.js';

/** Hold one pad button this long on the attract / select screen to open the button setup. */
const HOLD_S = 3;
/** The button setup gives up after this long without a press. */
const SETUP_IDLE_S = 30;

/**
 * @param {{stick: HTMLElement, knob: HTMLElement, buttons: Record<string, HTMLElement>, layout?: string,
 *   active: () => boolean, onAct: (p: number, k: string) => void, onPause: () => void,
 *   onStart?: (p: number) => void, onMenu?: (p: number, ev: string) => void,
 *   padMaps?: Map<string, any>, savePadMap?: (id: string, map: any) => void,
 *   canSetup?: () => boolean, onSetup?: (s: any) => void}} o
 *   onAct: game button (a, au = a released, b, c), only while active() (au always, so a shot is never stuck).
 *   onStart: start / coin key or pad start / select. onMenu: every direction and button press, for menus.
 *   Pads: the first pad to press a button is P1, the next P2 (by gamepad.index, for the session).
 *   Button setup (canSetup() true: hold a pad button 3 s, or the layout's setup key) asks each pad for
 *   SHOOT, PASS, SPECIAL, START and saves the mapping by pad id. onSetup(state) shows it; null = closed.
 */
export function createInput(o) {
  let layout = LAYOUTS[o.layout] || LAYOUTS.web;
  const K = [{ l: 0, r: 0, u: 0, d: 0 }, { l: 0, r: 0, u: 0, d: 0 }];
  const held = [false, false];
  const padCur = [null, null];
  const slots = [null, null];
  /** Per gamepad.index: last digital state, last raw buttons, hold timer. */
  const seen = new Map();
  const maps = o.padMaps || new Map();
  // Button setup: one step list per pad id still to do; `pad` = gamepad.index being set up (null = whichever presses first).
  let setup = null;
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
    if (a.sys === 'setup') { if (!e.repeat) startSetup(null); return; }
    if (a.sys === 'pause') {
      if (e.repeat) return;
      if (setup) cancelSetup(); else o.onPause();
      return;
    }
    if (setup) { e.preventDefault(); return; } // the button setup only listens to pads (Esc cancels)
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

  const gamepads = () => (typeof navigator !== 'undefined' && navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((g) => g && g.connected) : []);
  const showSetup = () => {
    if (!o.onSetup) return;
    if (!setup) { o.onSetup(null); return; }
    o.onSetup({ pad: setup.n + 1, pads: setup.ids.length, bound: setup.pad !== null, step: setup.S.step, steps: SETUP_STEPS, saved: setup.saved });
  };
  /**
   * Open the button setup for one pad (gamepad.index) or, with null, once for each kind of pad
   * connected (identical encoders share an id, so they share one mapping), taking whichever presses first.
   */
  function startSetup(index) {
    if (setup || (o.canSetup && !o.canSetup())) return;
    const pads = gamepads();
    const one = pads.find((g) => g.index === index);
    const ids = index === null ? [...new Set(pads.map((g) => g.id))] : one ? [one.id] : [];
    if (!ids.length) return;
    clearKeys();
    setup = { ids, n: 0, pad: index, S: createSetup(), idle: 0, saved: false };
    showSetup();
  }
  function cancelSetup() { setup = null; showSetup(); }

  /** One pad during setup: new presses fill in the steps. */
  function setupPad(g, fresh, dt) {
    if (setup.pad === null && fresh.length && g.id === setup.ids[setup.n]) setup.pad = g.index;
    if (g.index !== setup.pad) return;
    setup.idle += dt;
    for (const i of fresh) {
      const map = setupPress(setup.S, i);
      setup.idle = 0;
      if (map) {
        maps.set(g.id, map);
        o.savePadMap?.(g.id, map);
        setup.n++;
        setup.S = createSetup(); setup.pad = null;
        if (setup.n >= setup.ids.length) { setup.saved = true; showSetup(); const done = setup; setTimeout(() => { if (setup === done) cancelSetup(); }, 1500); return; }
      }
      showSetup();
    }
  }

  /** Read the gamepads; call once per frame with the frame time. */
  function poll(dt = 0) {
    const pads = gamepads();
    dropGone(slots, pads.map((g) => g.index));
    for (const ix of seen.keys()) if (!pads.some((g) => g.index === ix)) seen.delete(ix);
    const cur = [null, null];
    if (setup && !setup.saved && setup.pad !== null && !pads.some((g) => g.index === setup.pad)) { cancelSetup(); return; } // unplugged

    for (const g of pads) {
      const st = seen.get(g.index) || { prev: null, raw: [], hold: -1, holdT: 0 };
      const raw = padPressed(g), fresh = raw.filter((i) => !st.raw.includes(i));
      const now = padState(g, maps.get(g.id) || PAD_DEFAULT);
      if (setup) {
        if (!setup.saved) setupPad(g, fresh, dt);
      } else {
        // holding one button for a few seconds opens the setup for this pad
        if (raw.length === 1 && raw[0] === st.hold) st.holdT += dt; else { st.hold = raw.length === 1 ? raw[0] : -1; st.holdT = 0; }
        if (st.holdT >= HOLD_S && (!o.canSetup || o.canSetup())) { st.holdT = 0; startSetup(g.index); }
        let p = slotOf(slots, g.index);
        if (p < 0 && fresh.length) p = claimSlot(slots, g.index);
        if (p >= 0) {
          cur[p] = now;
          for (const ev of padEdges(st.prev, now)) {
            if (ev === 'start' || ev === 'select') onStart(p);
            else if (ev === 'au') releaseA(p);
            else if (ev === 'a' || ev === 'b' || ev === 'c') press(p, ev);
            else onMenu(p, ev);
          }
        }
      }
      st.prev = now; st.raw = raw;
      seen.set(g.index, st);
    }
    if (setup && !setup.saved && setup.pad === null && (setup.idle += dt) >= SETUP_IDLE_S) cancelSetup();
    if (setup && !setup.saved && setup.idle >= SETUP_IDLE_S) cancelSetup();
    for (let p = 0; p < 2; p++) {
      if (padCur[p]?.a && !cur[p]?.a) releaseA(p); // pad unplugged mid-shot
      padCur[p] = setup ? null : cur[p];
    }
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
    poll,
    startSetup: () => startSetup(null),
    cancelSetup,
    inSetup: () => !!setup,
    /** Switch keyboard layout ('web', 'duo' or 'arcade'). */
    setLayout(name) { if (LAYOUTS[name] && LAYOUTS[name] !== layout) { clearKeys(); layout = LAYOUTS[name]; } },
  };
}
