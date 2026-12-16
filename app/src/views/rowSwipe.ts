// SPDX-License-Identifier: GPL-3.0-or-later
import { LONG_PRESS_MS } from "../apps/longpress.ts";
import { vibrate } from "../input/haptics.ts";
import { rowText } from "../i18n/enRows.ts";
import "./swipeStrip.css";
// R276, R743: a swipe left on a history row deletes it (docs/05 3.5): the row follows the finger over a red strip that grows
// with it (`.swipe-del`, drawn here in the row, `--swipe-x` on it), armed at 30 % of its width (the finger's own position
// decides, arm and unarm), and slides out on the lift while armed or on a fling, else it springs back. The row follows the
// finger 1:1 to 30 %, then softly (`drawnLeft`) and stops at a third of its width (owner, 2026-12-15, R1044). A swipe right
// does nothing: the row only gives a little (`rubber`), and springs back. The history's vertical scroll wins: the row is `touch-action:
// pan-y`, so the browser takes a gesture that starts vertical (pointercancel), and a drag that moves more down than
// across before it is decided never slides. A long input or result (`.in`, `.out`, scrolling sideways) is scrolled by
// the drag first, here (its own touch scroll would take the gesture away); the row slides only from the end of that
// scroll. A Svelte action on the row; `onswipe` deletes, and a row that comes back from it (nothing deleted) springs
// back.

/** The share of the row's width a drag must reach to arm the delete: a lift while armed deletes (a fling deletes sooner). */
export const SWIPE_SHARE = 0.3;
/** The most the row is drawn out to the left, as a share of its width: it stops softly there (R1044). */
export const STOP_SHARE = 1 / 3;
/** A fling: the finger's speed at the lift (px/ms) in the slide's direction, with the row out at least FLING_MIN_PX. */
export const FLING_SPEED = 0.5;
export const FLING_MIN_PX = 24;
/** The move that decides a drag: across (the row's) or down (the history's). */
const DECIDE_PX = 10;
/** The speed is read over the last moves of this span. */
const SPEED_SPAN_MS = 100;
const OUT_MS = 160;
const BACK_MS = 150;
/** How long after a drag's lift its click is looked for. */
const SWALLOW_MS = 400;

/** The most a drag to the right moves the row (px): right is reserved, it does nothing. */
const RUBBER_MAX = 24;
const RUBBER_SCALE = 48;

/** The one soft band: `x` itself up to `from`, then `from` plus up to `room` more, never reaching it, `scale` px of drag for
 *  the first 63 % of it. */
function band(x: number, from: number, room: number, scale: number): number {
  return x <= from ? x : from + room * (1 - Math.exp(-(x - from) / scale));
}

/** How far the row follows a finger that is `x` px (> 0) to the right of where it started: a band that gives a little and
 *  stays under RUBBER_MAX. */
export function rubber(x: number): number {
  return x <= 0 ? 0 : band(x, 0, RUBBER_MAX, RUBBER_SCALE);
}

/** How far a row of `width` px is drawn out when the finger is `offset` px (< 0) to the left: 1:1 to SWIPE_SHARE of the
 *  width, then a soft band that never passes STOP_SHARE of it (R1044; a slope of 1 at the join). Returned negative, like
 *  `offset`; an offset of 0 or more is 0 here. */
export function drawnLeft(offset: number, width: number): number {
  if (offset >= 0 || width <= 0) return 0;
  const from = SWIPE_SHARE * width;
  const room = (STOP_SHARE - SWIPE_SHARE) * width;
  return -band(-offset, from, room, room);
}

/** True when the finger, out by `offset` px of `width` to the left, has armed the delete (R1044): the finger's own offset,
 *  never the drawn one. Arming while it moves and the lift's decision read this one rule. */
export function isArmed(offset: number, width: number): boolean {
  return offset < 0 && width > 0 && -offset >= SWIPE_SHARE * width;
}

/** True when the row, out by `offset` px of `width` with the finger at `speed` px/ms (+ = right) at the lift, goes: only a
 *  row out to the left (offset < 0) does (R743). */
export function swipeOut(offset: number, width: number, speed: number): boolean {
  if (offset >= 0 || width <= 0) return false;
  if (isArmed(offset, width)) return true;
  return -offset >= FLING_MIN_PX && speed < 0 && -speed >= FLING_SPEED;
}

/** One move of the finger by `d` px (+ = right) split between a sideways scroller (at `scroll` of `max`, from the start
 *  edge) and the row (out by `offset`): a row that is out comes back first, then the scroller moves to its end, then the
 *  row slides. A finger going right scrolls towards the start. The scroller has room in the move's direction (max minus
 *  the start position going left, the start position going right): 1 px of it or more and the move scrolls and the rest
 *  past the end is dropped, even when this one move is under 1 px (a slow drag, fractional clientX; R333f1). Under 1 px
 *  the scroller is at its end and the rest slides the row, unless the drag had scrolled (`moved`): only a new drag
 *  slides the row then (R333). `scrolled` answers whether this drag has moved the scroller, for the next move. */
export function share(d: number, scroll: number, max: number, offset: number, moved = false): { scroll: number; offset: number; scrolled: boolean } {
  let rest = d;
  let off = offset;
  let scrolled = moved;
  if (off !== 0 && Math.sign(rest) !== Math.sign(off)) {
    const back = Math.sign(rest) * Math.min(Math.abs(rest), Math.abs(off));
    off += back;
    rest -= back;
  }
  // (`scrollLeft` can be fractional past the integer `max`: a scroller at its true end counts as at `max`)
  const top = Math.max(max, 0);
  const from = Math.min(Math.max(scroll, 0), top);
  let s = from;
  if (off === 0 && rest !== 0) {
    s = Math.min(Math.max(from - rest, 0), top);
    const room = rest < 0 ? top - from : from;
    if (room >= 1) scrolled = true;
    if (scrolled) rest = 0;
  }
  return { scroll: s, offset: off + rest, scrolled };
}

export interface SwipeOptions {
  /** False: the row does not slide (a running row). */
  enabled: boolean;
  /** The row slid out: delete it. A result of false (nothing deleted) springs the row back. */
  onswipe: () => Promise<boolean> | boolean | void;
}

/** "arm": the drag went past SWIPE_SHARE (30 %) to the left: one 10 ms key pulse when Key vibration is on. "right": a drag to the
 *  right was lifted with the row given at least DECIDE_PX (it does nothing): counted as `swipe.right` (R70). "left": a swipe
 *  left deleted the row: counted as `swipe.left` (R832; one that springs back counts nothing). A tap on the row's ✕ (R834) is counted as
 *  `row.x` by App.svelte's swiped, not here: this chunk may not be in. Read from the app's session, so
 *  the start chunk, which is pinned, carries none of it. */
function note(what: "arm" | "right" | "left"): void {
  const session = window.n62?.session;
  if (!session) return;
  if (what !== "arm") void session.uses().then((c) => c.count(`swipe.${what}`));
  else if (session.settings.haptics.on) vibrate(session.settings.haptics.strength / 100, 10);
}

type Phase = "idle" | "wait" | "drag" | "off";

export function rowSwipe(node: HTMLElement, options: SwipeOptions): { update(o: SwipeOptions): void; destroy(): void } {
  let opts = options;
  let phase: Phase = "idle";
  let pointer = -1;
  let x0 = 0;
  let y0 = 0;
  let lastX = 0;
  let offset = 0;
  let scroller: HTMLElement | null = null;
  /** This drag has moved the scroller (R333): the row stays at 0 for the rest of it. */
  let scrolled = false;
  let moves: { t: number; x: number }[] = [];
  /** A drag ended: the click the browser may send after it (a mouse) is not a tap. */
  let swallow = false;
  /** The finger is past SWIPE_SHARE to the left. */
  let armed = false;
  /** The strip, in the row just past its right edge (swipeStrip.css; its width is the row's `--swipe-x`). Drawn here, with the
   *  gesture's chunk, not by History.svelte: the start chunk is pinned. */
  const strip = document.createElement("div");
  const label = document.createElement("span");
  label.textContent = rowText("history.swipeDelete");
  strip.className = "swipe-del";
  strip.dataset["testid"] = "swipe-del";
  strip.setAttribute("aria-hidden", "true");
  strip.append(label);
  node.append(strip);

  /** The row drawn `shown` px out (+ = right): the strip's width follows it (`--swipe-x`), over `ms`. */
  const place = (shown: number, ms = 0): void => {
    node.style.transition = ms ? `transform ${ms}ms ease-out` : "";
    node.style.transform = shown === 0 ? "" : `translateX(${shown}px)`;
    strip.style.transition = ms ? `width ${ms}ms ease-out` : "";
    node.style.setProperty("--swipe-x", `${Math.min(shown, 0)}px`);
  };
  /** Where the row is drawn for the finger's `x` px (+ = right): the rubber band to the right, the soft stop to the left. */
  const drawn = (x: number): number => (x > 0 ? rubber(x) : drawnLeft(x, node.offsetWidth));
  const arm = (on: boolean): void => {
    if (on === armed) return;
    armed = on;
    if (on) strip.setAttribute("data-armed", "true");
    else strip.removeAttribute("data-armed");
    if (on) note("arm");
  };
  const reset = (): void => {
    phase = "idle";
    pointer = -1;
    scroller = null;
    moves = [];
  };
  const back = (): void => {
    offset = 0;
    arm(false);
    place(0, BACK_MS);
  };

  const down = (e: PointerEvent): void => {
    swallow = false;
    if (!opts.enabled || e.button > 0 || !e.isPrimary || phase === "drag") return;
    phase = "wait";
    pointer = e.pointerId;
    x0 = lastX = e.clientX;
    y0 = e.clientY;
    offset = 0;
    scrolled = false;
    const box = (e.target as Element).closest("[data-scroll]"); // (R1032: a line that fits is no scroller, its overhang is not one)
    scroller = box instanceof HTMLElement && node.contains(box) ? box : null;
    moves = [{ t: e.timeStamp, x: e.clientX }];
  };
  const move = (e: PointerEvent): void => {
    if (e.pointerId !== pointer || (phase !== "wait" && phase !== "drag")) return;
    if (phase === "wait") {
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE_PX) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        phase = "off"; // the history's scroll (docs/05 3.5: vertical wins)
        return;
      }
      phase = "drag";
      try {
        node.setPointerCapture(e.pointerId);
      } catch {
        // (a pointer already gone: the lift or cancel ends the drag)
      }
    }
    const d = e.clientX - lastX;
    lastX = e.clientX;
    const s = scroller;
    const max = s ? s.scrollWidth - s.clientWidth : 0;
    const next = share(d, s ? s.scrollLeft : 0, max, offset, scrolled);
    if (s && next.scroll !== s.scrollLeft) s.scrollLeft = next.scroll;
    scrolled = next.scrolled;
    offset = next.offset;
    place(drawn(offset));
    arm(isArmed(offset, node.offsetWidth));
    moves.push({ t: e.timeStamp, x: e.clientX });
    while (moves.length > 2 && e.timeStamp - moves[0]!.t > SPEED_SPAN_MS) moves.shift();
  };
  const up = (e: PointerEvent): void => {
    if (e.pointerId !== pointer) return;
    const was = phase;
    const first = moves[0];
    const speed = first && e.timeStamp > first.t ? (e.clientX - first.x) / (e.timeStamp - first.t) : 0;
    reset();
    if (was === "wait" && first && e.timeStamp - first.t >= LONG_PRESS_MS && !(e.target as Element).closest(".in, .result")) {
      swallow = true; // R832: a hold on the row's gap picks nothing (a hold on the input or the result is theirs, longpress.ts)
      setTimeout(() => (swallow = false), SWALLOW_MS);
    }
    if (was !== "drag") return;
    swallow = true;
    setTimeout(() => (swallow = false), SWALLOW_MS); // (a touch drag sends no click: the next tap is a tap)
    const width = node.offsetWidth;
    if (!swipeOut(offset, width, speed)) {
      if (offset >= DECIDE_PX) note("right");
      return back();
    }
    const to = -(width + 16);
    place(to, OUT_MS);
    phase = "drag"; // no new drag while it slides out
    setTimeout(() => {
      phase = "idle";
      void Promise.resolve(opts.onswipe()).then(
        (gone) => (gone === false ? back() : note("left")),
        () => back(),
      );
    }, OUT_MS);
  };
  const cancel = (e: PointerEvent): void => {
    if (e.pointerId !== pointer) return;
    const was = phase;
    reset();
    if (was === "drag") back();
  };
  const click = (e: MouseEvent): void => {
    if (!swallow) return;
    swallow = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  };

  node.addEventListener("pointerdown", down);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", cancel);
  node.addEventListener("click", click, true);
  return {
    update(o) {
      opts = o;
      if (!o.enabled && phase !== "idle") {
        reset();
        back();
      }
    },
    destroy() {
      strip.remove();
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", cancel);
      node.removeEventListener("click", click, true);
    },
  };
}
