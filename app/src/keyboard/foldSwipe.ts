// SPDX-License-Identifier: GPL-3.0-or-later
// R53 (P16), R773: the swipe on the entry line that folds the keypad into results mode, and back. A pointer that starts on
// the line and moves at least FOLD_PX down (up: unfold), mostly vertical (|dy| > 2 |dx|) and within SWIPE_MS arms the
// swipe; it acts on the lift, if the pointer is then still FOLD_PX past its start, and a pointer that comes back to within
// BACK_PX of its start cancels it (owner, 2026-11-19). The same goes whichever way the keypad is (down on a folded keypad does nothing, and changes nothing on the line either);
// every other pointer stays the line's (a finger: entry/lineTouch.ts, R277, a tap places the caret, a sideways drag
// scrolls, a hold selects; a mouse: MathLive's, a drag selects). A mouse's pointerdown reaches MathLive, so the caret it
// placed there, and any selection the drag made before it was recognized, are put back from the snapshot taken at the
// pointerdown: the swipe changes nothing on the line. R868 (owner, 2026-11-22): folded, a finger's tap on the line (no
// swipe, lifted within BACK_PX of its start and within SWIPE_MS) also unfolds, two frames after its lift, once the line
// has put its caret where the finger landed (lineTouch.ts, in a frame asked for at the same lift), and with no click
// (the keys are up under the finger by then); a mouse's click keeps the fold. Listeners in the capture phase on the
// line's box, so they run before the field's own. No dependency.

export const FOLD_PX = 24;
export const SWIPE_MS = 400;
/** An armed swipe whose pointer comes back to within this of its start is cancelled. */
export const BACK_PX = 12;

export type Swipe = "down" | "up";

/** One pointer's path since its down: a swipe, "drop" once it can no longer be one, else undefined (undecided). */
export function swipeOf(dx: number, dy: number, ms: number): Swipe | "drop" | undefined {
  const vertical = Math.abs(dy) > 2 * Math.abs(dx);
  if (vertical && Math.abs(dy) >= FOLD_PX && ms <= SWIPE_MS) return dy > 0 ? "down" : "up";
  if (ms > SWIPE_MS || (!vertical && Math.abs(dx) >= FOLD_PX / 2)) return "drop"; // too slow, or sideways: a hold, a scroll of the line or a mouse's selection
  return undefined;
}

/** Where the pointer is at its lift: the swipe it still is (FOLD_PX past its start, mostly vertical), else undefined. */
export function liftOf(dx: number, dy: number): Swipe | undefined {
  if (Math.abs(dy) < FOLD_PX || Math.abs(dy) <= 2 * Math.abs(dx)) return undefined;
  return dy > 0 ? "down" : "up";
}

/** R868: a pointer that lifts within BACK_PX of its start (each way) and within SWIPE_MS of its down is a tap. */
export function isTap(dx: number, dy: number, ms: number): boolean {
  return ms <= SWIPE_MS && Math.max(Math.abs(dx), Math.abs(dy)) < BACK_PX;
}

export interface SwipeEnv {
  /** Swipes are taken now (Home or CAS, no sheet over the keys). Read at each pointerdown. */
  on(): boolean;
  /** The line's caret and selection, taken at the pointerdown before the field has it. */
  snapshot(): unknown;
  restore(snap: unknown): void;
  /** `tap`: R868's tap, not a swipe. */
  fire(s: Swipe, tap?: boolean): void;
  /** R868: a finger's tap on the line now brings the keys back (they are folded); `fire("up")` then does it. */
  tapUnfolds(): boolean;
}

/** Listen on `el` (the entry line's box); returns the remover. */
export function foldSwipe(el: HTMLElement, env: SwipeEnv): () => void {
  // `done`: the pointer was recognized as a swipe (the field no longer gets it); `armed`: it still counts, so the lift acts
  // `scrolls` (R1106): the pointer is on a part of the line that scrolls up and down (the unit view's capped panel): its drag is that scroll
  let track: { id: number; x: number; y: number; t: number; snap: unknown; done: boolean; armed: Swipe | undefined; scrolls: boolean } | undefined;
  const scrolls = (e: PointerEvent): boolean => {
    for (let n = e.target instanceof Element ? e.target : null; n && n !== el; n = n.parentElement)
      if (n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).overflowY === "auto") return true; // (panel.css's)
    return false;
  };
  const down = (e: PointerEvent): void => {
    track = undefined;
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (env.on()) track = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, snap: env.snapshot(), done: false, armed: undefined, scrolls: scrolls(e) };
  };
  const move = (e: PointerEvent): void => {
    const t = track;
    if (!t || e.pointerId !== t.id) return;
    if (t.done) {
      e.stopPropagation(); // the field's drag must not select
      if (t.armed && Math.abs(e.clientY - t.y) < BACK_PX) t.armed = undefined; // back at the start: cancelled for good
      return;
    }
    const s = swipeOf(e.clientX - t.x, e.clientY - t.y, e.timeStamp - t.t);
    if (s === undefined) return;
    if (s === "drop" || t.scrolls) return void (track = undefined);
    t.done = true;
    t.armed = s;
    e.stopPropagation();
    env.restore(t.snap);
  };
  /** A swipe's touch ends with no click and no tap (the browser's gesture code saw it as one in tests, and then took
   *  the next tap within its double-tap time); so does R868's tap. */
  let swiped = false;
  const end = (e: PointerEvent): void => {
    const t = track;
    if (!t || e.pointerId !== t.id) return;
    track = undefined;
    swiped = t.done && e.pointerType === "touch";
    if (!t.done) {
      const tap = e.type === "pointerup" && e.pointerType === "touch" && isTap(e.clientX - t.x, e.clientY - t.y, e.timeStamp - t.t);
      if (tap && env.tapUnfolds()) {
        swiped = true; // no click: it would land on a key
        requestAnimationFrame(() => requestAnimationFrame(() => env.fire("up", true)));
      }
      return;
    }
    if (e.type === "pointerup" && t.armed && liftOf(e.clientX - t.x, e.clientY - t.y) === t.armed) {
      env.restore(t.snap);
      env.fire(t.armed);
    }
    // a mouse: the field ends its own drag on this event, and the line is put back after it (a touch is no field drag, and
    // a later restore would undo what is typed the moment the keys are down)
    if (e.pointerType !== "touch") setTimeout(() => env.restore(t.snap));
  };
  const touchEnd = (e: TouchEvent): void => {
    if (swiped && e.cancelable) e.preventDefault();
    swiped = false;
  };
  /** A touch that is or may become a swipe (mostly vertical so far) starts no scroll, whose fling would take the next
   *  tap's click; a sideways one keeps the line's own pan. */
  const touchMove = (e: TouchEvent): void => {
    const t = track;
    const p = e.touches[0];
    if (!t || !p || !e.cancelable || t.scrolls) return;
    if (t.done || Math.abs(p.clientY - t.y) > 2 * Math.abs(p.clientX - t.x)) e.preventDefault();
  };
  const opts = { capture: true };
  el.addEventListener("pointerdown", down, opts);
  el.addEventListener("pointermove", move, opts);
  // on the window: a mouse's lift may be anywhere
  addEventListener("pointerup", end, opts);
  addEventListener("pointercancel", end, opts);
  el.addEventListener("touchend", touchEnd, { capture: true, passive: false });
  el.addEventListener("touchmove", touchMove, { capture: true, passive: false });
  return () => {
    el.removeEventListener("touchend", touchEnd, opts);
    el.removeEventListener("touchmove", touchMove, opts);
    el.removeEventListener("pointerdown", down, opts);
    el.removeEventListener("pointermove", move, opts);
    removeEventListener("pointerup", end, opts);
    removeEventListener("pointercancel", end, opts);
  };
}
