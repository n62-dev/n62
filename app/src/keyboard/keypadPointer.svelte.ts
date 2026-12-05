// SPDX-License-Identifier: GPL-3.0-or-later
// The keypad's pointer handling (R890, moved out of Keypad.svelte): one pointer handler on the whole pad, one gesture per finger
// (docs/decisions.md P7), the key pop and the flick bubble with their state. The component hands it what it reads (`PointerEnv`)
// and draws what it returns.
import { legend } from "../i18n/index.ts";
import { FlickTracker, PAD_KEYS, REPEAT_KEYS, Repeat, Stepper, type Flick, type PadDir } from "./gestures.ts";
import { keyNames } from "./keyNamesLoader.svelte.ts";
import { actionFor, gridPlace, keyboard, labelFor, type Key, type Layer } from "./keyboard.ts";
import { typesVariable } from "./variable.ts";
import { createPressFlag } from "../input/pressFlag.ts";
import type { FinishedTouch } from "../state/pressCount.ts";

export const isPadKey = (k: Key): boolean => (PAD_KEYS as readonly string[]).includes(k.id);
export const isMod = (k: Key): boolean => k.id === "shift" || k.id === "alpha";
/** R728: no Alpha action (Esc, ⌫, `.` …; not Shift or Alpha): Alpha and a flick down are its tap, drawn in the tap's colour.
 *  Not the round pad's zones: their arrows keep Alpha's colour (R794f1). */
export const fallsBack = (k: Key): boolean => !k.actions.alpha && !isMod(k) && !isPadKey(k);

/** The round pad's cells; `span` is its width in columns, for the circle's diameter (R141). */
export const padArea = ((): { rows: string; cols: string; span: number } | undefined => {
  const keys = keyboard.keys.filter(isPadKey);
  if (keys.length === 0) return undefined;
  const rows = keys.map((k) => k.row);
  const places = keys.map((k) => gridPlace(keyboard, k));
  const starts = places.map((p) => p.start);
  const ends = places.map((p) => p.start + p.span);
  const [from, to] = [Math.min(...starts), Math.max(...ends)];
  return { rows: `${Math.min(...rows) + 1} / ${Math.max(...rows) + 2}`, cols: `${from} / ${to}`, span: to - from };
})();

/** The keypad's state as the handlers read it: Shift, Alpha, a sheet is open (R144: the sheet itself, any object), Key pop-ups, the
 *  CAS view, the Shift lock, the Alpha lock, the lock is the lower-case one. A tuple: a property of an object is no name a build shortens. */
export type PadState = readonly [shift: boolean, alpha: boolean, sheet: object | undefined, pops: boolean, cas: boolean, shiftLock: boolean, alphaLock: boolean, capsLock: boolean];

/** What the pointer handling reads of the keypad: its state, the key texts and the calls. */
export interface PointerEnv {
  /** The keypad's state, read when a handler runs. */
  state: () => PadState;
  keys: () => Key[];
  pad: () => HTMLDivElement | undefined;
  typed: (k: Key) => string | undefined;
  hint: (k: Key) => string;
  alphaHint: (k: Key) => string;
  sheetOf: (k: Key, layer?: Layer) => { text?: string; dead: boolean } | undefined;
  dead: (k: Key) => boolean;
  quiet: (key: Key, drawnDead: boolean) => boolean;
  onpress: (key: Key, layer?: Layer) => void;
  oncount: (touch: FinishedTouch, layer: { shift: boolean; alpha: boolean }) => void;
  ontouch: () => void;
}

export function createKeypadPointer(env: PointerEnv) {
  const { typed, hint, alphaHint, sheetOf, dead, quiet, onpress, oncount, ontouch } = env;
  /** The sheet that is open, read again at each call (a step or a tap may close it). */
  const sheetUp = (): object | undefined => env.state()[2];
  // Any other key fires when the finger lifts: a tap is the key in the current layer, a flick up or down its shift or
  // letter layer (FlickTracker: distance only, no hold time), a flick slid back to the middle nothing. A sideways slip
  // or a long hold is still a tap. ⌫ fires on touch and repeats while held instead; the trackpad has no flicks.
  type Gesture =
    | { kind: "pad"; key: Key | undefined; el: HTMLElement | undefined; x0: number; y0: number; steps: Stepper; open: unknown }
    | { kind: "key"; key: Key | undefined; el: HTMLElement | undefined; x0: number; y0: number; flick: FlickTracker }
    | { kind: "repeat"; el: HTMLElement | undefined; repeat: Repeat };

  // The press look (R161, F191): the app's own flag `data-down` on the touched key, never CSS :active (input/pressFlag.ts: set
  // at finger-down, out at the later of the lift and 80 ms after the down; a cancel or the app going away clears every flag
  // at once). A key's pop goes with its flag.
  const flag = createPressFlag((el) => {
    if (popEl === el) hidePop(); // (only its own key's: a newer key's pop stays)
  });
  function unlightAll(): void {
    flag.clearAll();
    hidePop();
  }

  /** The key pop (R162): the pressed key's face above the finger, in the flick bubble's box and offset. One at a time, set in
   *  down(), gone with the key's press look (the later of the lift and 80 ms) or at once for a flick bubble or a cancel. */
  let pop = $state<{ x: number; y: number; text: string; key: Key; layer: "shift" | "alpha" | undefined; variable: boolean } | null>(null);
  let popEl: HTMLElement | undefined;
  let popNode: HTMLDivElement | undefined = $state();
  function hidePop(): void {
    pop = null;
    popEl = undefined;
  }
  function showPop(target: Key | "pad" | undefined, el: HTMLElement | undefined): void {
    // (a key that does nothing is never shown a pop: down() skips it, R777)
    const [shift, alpha, , pops, cas] = env.state();
    const text = pops && typeof target === "object" && el && !isPadKey(target) ? typed(target) ?? legend(labelFor(target, shift, alpha, cas) || target.label.primary || "") : ""; // (what a press types in this layer, the tap where it has none)
    if (!el || text === "") return hidePop();
    popEl = el;
    const k = target as Key;
    // R729: in the colour of the layer it types (none: the tap's; a letterless key under Alpha does its tap)
    const layer = typed(k) !== undefined || isMod(k) ? undefined : alpha ? (fallsBack(k) ? undefined : "alpha") : shift ? "shift" : undefined;
    pop = { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop, text, key: k, layer, variable: typed(k) === undefined && typesVariable(actionFor(k, shift, alpha, false, cas)) };
  }
  // the pop and the flick bubble stay inside the pad's width (a key at the edge; R905: one clamp), measured once drawn, before it is painted (+1: offsetWidth is rounded)
  const clampLeft = (node: HTMLElement | undefined, x = 0): void => {
    const half = ((node?.offsetWidth ?? 0) + 1) / 2;
    const pad = env.pad();
    if (node && pad) node.style.left = `${Math.min(Math.max(x, half), pad.clientWidth - half)}px`;
  };
  $effect(() => clampLeft(popNode, pop?.x));
  $effect(() => clampLeft(bubbleNode, bubble?.x));

  /** The bubble above a key while a flick is armed (P7 point 2): what the lift will fire, or ✕ for nothing. None while
   *  Key pop-ups is off (R163): the flick still fires. */
  let bubble = $state<{ x: number; y: number; dir: Flick; text: string; key: Key; none: boolean; variable: boolean; tap: boolean; lock?: { sign: "shift" | "alpha"; fill: boolean } } | null>(null);
  let bubbleOwner: number | undefined;
  let bubbleNode: HTMLDivElement | undefined = $state();

  /** A lock flick on Shift or Alpha (R729): its sign, filled when the lift locks, plain when it ends that lock. */
  function lockFlick(k: Key, dir: Flick): { sign: "shift" | "alpha"; fill: boolean } | undefined {
    const p = k.actions.primary;
    if (p?.kind !== "special" || (p.name !== "shift" && p.name !== "alpha") || (p.name === "shift" && dir === "down")) return undefined;
    // (the lock state is the same in both views: up is the lower-case lock, which types capitals in CAS, R58)
    const [, , , , , shiftLock, alphaLock, capsLock] = env.state();
    return { sign: p.name, fill: p.name === "shift" ? !shiftLock : !(alphaLock && capsLock === (dir === "up")) };
  }
  /** What a flick on this key fires, as the bubble shows it (empty text: nothing). Mirrors App.svelte's press(). */
  function flickText(k: Key, dir: Flick): string {
    if (isMod(k)) return dir === "up" ? hint(k) : alphaHint(k);
    const [, , sheet, , cas] = env.state();
    if (sheet) {
      // R820: what the flick types in the sheet (Find: a, the store sheet in Home: A), the key's own character up in Find
      const t = sheetOf(k, dir === "down" ? "alpha" : "shift")?.text;
      return t === " " ? "␣" : (t ?? "");
    }
    const [sh, al] = dir === "up" ? [true, false] : [false, true];
    const a = actionFor(k, sh, al, false, cas);
    if (!a || (a.kind === "special" && a.name === "none")) return "";
    return legend(labelFor(k, sh, al, cas));
  }

  function showBubble(id: number, g: Extract<Gesture, { kind: "key" }>): void {
    const st = g.flick.state;
    const [, , sheet, pops, cas] = env.state();
    if (!pops || !g.key || !g.el || (st !== "up" && st !== "down")) {
      if (bubbleOwner === id) bubble = null;
      return;
    }
    const text = flickText(g.key, st);
    bubbleOwner = id;
    hidePop(); // (the flick bubble shows alone)
    // (the bubble's letter follows the same flag as the legend it shows; ✕ is none)
    const variable = !sheet && text !== "" && typesVariable(actionFor(g.key, st === "up", st === "down", false, cas));
    const lock = lockFlick(g.key, st);
    bubble = { x: g.el.offsetLeft + g.el.offsetWidth / 2, y: g.el.offsetTop, dir: st, text: text || "✕", key: g.key, none: text === "", variable: variable && !lock, tap: st === "down" && fallsBack(g.key), ...(lock ? { lock } : {}) };
  }
  const gestures = new Map<number, Gesture>();
  /** The app goes away (home, app switcher, a lost pointerup): every gesture ends and nothing fires. */
  function cancelAll(): void {
    for (const g of gestures.values()) cancel(g);
    gestures.clear();
    hideBubble();
    unlightAll();
  }
  $effect(() => {
    const onHide = (): void => {
      if (document.hidden) cancelAll();
    };
    const onBlur = (): void => {
      if (matchMedia("(pointer: coarse)").matches) cancelAll();
    };
    document.addEventListener("visibilitychange", onHide);
    addEventListener("pagehide", cancelAll);
    addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      removeEventListener("pagehide", cancelAll);
      removeEventListener("blur", onBlur);
      cancelAll();
    };
  });

  /** The touched key and its element (no element for the trackpad's surface or hub: they show no press). */
  function targetOf(ev: PointerEvent): { target: Key | "pad" | undefined; el: HTMLElement | undefined } {
    const el = ev.target instanceof Element ? ev.target.closest<HTMLElement>("[data-key],[data-trackpad]") : null;
    if (!el) return { target: undefined, el: undefined };
    if (el.dataset["trackpad"] !== undefined) return { target: "pad", el: undefined };
    const target = env.keys().find((k) => k.id === el.dataset["key"]);
    return { target, el: target ? el : undefined };
  }

  function down(ev: PointerEvent): void {
    // the keys never take focus, so the caret stays in the entry line
    ev.preventDefault();
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    // a second finger finishes the first one's gesture, so fast two-thumb typing keeps its order
    for (const g of gestures.values()) finish(g);
    gestures.clear();
    const { target, el } = targetOf(ev);
    // R777 (docs/05 3.7): a key drawn dead, or one the route will turn into nothing (quiet), has no press look, no pop and no click
    // at finger-down; its tap gives the dead key's double pulse (route.ts c.dead()). A flick that arms on it and types something
    // is felt then (move()).
    const inert = typeof target === "object" && quiet(target, dead(target));
    if (inert) hidePop(); // (the next key's down still replaces the last key's pop at once)
    else {
      flag.light(el);
      if (typeof target === "object" && isPadKey(target)) keyNames()?.placeDot(env.pad(), el); // R774 (the code comes with the key names: after the first paint)
      showPop(target, el);
      if (target) ontouch();
    }
    // a mouse has no implicit capture (a touch has): without it the release outside the pad is never seen
    try {
      env.pad()?.setPointerCapture(ev.pointerId);
    } catch {
      // a synthetic event without an active pointer: the gesture still works while the finger stays on the pad
    }

    if (target && target !== "pad" && REPEAT_KEYS.includes(target.id)) {
      // the repeats keep the layer of the first press (Shift ⌫ = Del), which used up a one-shot Shift
      const [shift, alpha] = env.state();
      oncount({ kind: "key", key: target, flick: { state: "tap" } }, { shift, alpha });
      const open = sheetUp();
      onpress(target);
      if (open && !sheetUp()) return flag.unlight(el); // (R144: the tap closed a sheet; nothing repeats)
      const layer: Layer = alpha ? "alpha" : shift ? "shift" : "primary";
      gestures.set(ev.pointerId, { kind: "repeat", el, repeat: new Repeat(() => onpress(target, layer)) });
      return;
    }
    const [x0, y0] = [ev.clientX, ev.clientY];
    if (target === "pad" || (target && isPadKey(target)))
      gestures.set(ev.pointerId, { kind: "pad", key: target === "pad" ? undefined : target, el, x0, y0, steps: new Stepper(), open: sheetUp() });
    else gestures.set(ev.pointerId, { kind: "key", key: target, el, x0, y0, flick: new FlickTracker() });
  }

  function move(ev: PointerEvent): void {
    const g = gestures.get(ev.pointerId);
    if (!g) return;
    if (g.kind === "pad") {
      // (R144: a drag that began over a sheet steps nothing more once a step has closed it)
      for (const dir of g.steps.move(ev.clientX - g.x0, ev.clientY - g.y0)) if (!g.open || sheetUp()) step(dir);
    } else if (g.kind === "key" && g.key) {
      const before = g.flick.state;
      g.flick.move(ev.clientX - g.x0, ev.clientY - g.y0);
      const st = g.flick.state;
      if (st !== before) {
        showBubble(ev.pointerId, g);
        // a drawn-dead key that was given no feedback at finger-down: a flick that arms with a function is felt as a key press
        if (g.el && !g.el.hasAttribute("data-down") && st !== "tap" && st !== "cancelled" && flickText(g.key, st)) {
          flag.light(g.el);
          ontouch();
        }
      }
    }
  }

  /** A drag step presses its arrow with a copy of the action marked `drag`, so the line tells it from a tap: a drag never
   *  grows Shift + 5's matrix (R185, entry/matgrow.ts). */
  function step(dir: PadDir): void {
    const key = keyboard.byId.get(dir);
    if (key) onpress({ ...key, actions: { primary: Object.assign({ drag: true }, key.actions.primary) } }, "primary");
  }

  function up(ev: PointerEvent): void {
    const g = gestures.get(ev.pointerId);
    if (!g) return;
    move(ev);
    gestures.delete(ev.pointerId);
    finish(g);
  }

  function hideBubble(): void {
    bubble = null;
    bubbleOwner = undefined;
  }

  /**
   * The finger lifts (or another one comes down): a trackpad touch without a step was a tap on its zone, a key
   * touch is the key, ⌫ stops repeating.
   */
  function finish(g: Gesture): void {
    flag.unlight(g.el);
    const [shift, alpha] = env.state();
    oncount(g, { shift, alpha });
    if (g.kind === "pad") {
      if (g.steps.count === 0 && g.key) onpress(g.key);
    } else if (g.kind === "key") {
      hideBubble();
      const st = g.flick.state;
      if (!g.key || st === "cancelled") return;
      if (st === "tap") onpress(g.key);
      else onpress(g.key, st === "up" ? "shift" : "alpha");
    } else g.repeat.stop();
  }

  /** The browser took the touch (a scroll, a system gesture): nothing fires. */
  function cancel(g: Gesture): void {
    if (g.kind === "repeat") g.repeat.stop();
    if (g.kind === "key") hideBubble();
  }

  function cancelled(ev: PointerEvent): void {
    const g = gestures.get(ev.pointerId);
    if (!g) return;
    gestures.delete(ev.pointerId);
    cancel(g);
    unlightAll();
  }

  return {
    get pop() {
      return pop;
    },
    get popNode() {
      return popNode;
    },
    set popNode(n: HTMLDivElement | undefined) {
      popNode = n;
    },
    get bubble() {
      return bubble;
    },
    get bubbleNode() {
      return bubbleNode;
    },
    set bubbleNode(n: HTMLDivElement | undefined) {
      bubbleNode = n;
    },
    down,
    move,
    up,
    cancelled,
  };
}
