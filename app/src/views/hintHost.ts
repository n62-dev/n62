// SPDX-License-Identifier: GPL-3.0-or-later
// R882: the one-time hints' host (docs/05 "Hints", docs/mockups/fold-hint.html). This module, hints.css, the registry and the
// words are one lazy chunk, loaded only when a hint is due (keyboard/foldHint.ts asks). Plain DOM, as views/tipsHost.ts.
//
// It dims the screen with a hole at the target's box (its `data-hint` element), rings the hole in orange, puts the card
// (role="status") above it, and draws a hand of our own making the gesture (one keyframe set per gesture, hints.css). It
// ends after the entry's `ms` (2.5 s under reduced motion, where nothing moves), at any pointerdown or key, or at Back
// (openLayer). An `after` hint runs the press that asked for it when it ends, and the touch or key that ended it is used
// up (it does nothing else). One hint at a time, never over a sheet.
// R1043: `units.first` (`beside`, `ms` 0) is the one hint that waits for a press: no timer, no dim (the ring stays), the card
// above the line and never over the keys. The first key or touch ends it and does its job; only a tap on the card, Esc and
// Back are used up.
import "./hints.css";
import { hintsText as tr } from "../i18n/enHints.ts";
import { openLayer } from "../input/backLayer.ts";
import { markHintSeen } from "../state/hints.ts";
import { hintOf } from "./hintRegistry.ts";

/** The still pose's time, under reduced motion (the motion's own is the entry's `ms`, ≤ 2 s). */
export const STILL_MS = 2500;
const PAD = 4;
const GAP = 12;
/** A press that ended the hint is eaten to its end; past this the listeners go whatever came (a lost pointerup). */
const EAT_MAX_MS = 1500;
const SVG = "http://www.w3.org/2000/svg";
/** The hand: an index finger up, the other fingers folded (our own drawing, the mock-up's); its tip is at (22, 4). */
const HAND = [
  "M16 8a6 6 0 0 1 12 0v26c2-3 8-3 10 1 2-3 8-3 10 1 3-2 9 0 9 5v15c0 12-8 21-20 21h-6c-8 0-13-4-17-11L4 52c-2-4 0-7 4-7 3 0 5 2 8 6z",
  "M28 34v12M38 36v10M48 40v8",
];
const CHEVRONS = ["M5 4l7 6 7-6", "M5 12l7 6 7-6", "M5 20l7 6 7-6"];
/** The events a hint takes while it shows, and until the press that ended it is over. */
const TAKEN = ["pointerdown", "pointerup", "pointercancel", "pointermove", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "touchstart", "touchmove", "touchend", "keydown", "keyup", "keypress"] as const;

let live: (() => void) | null = null;

function el(tag: string, cls: string, parent: Node, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}
function drawing(cls: string, box: string, paths: readonly string[], parent: Node): void {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("class", cls);
  s.setAttribute("viewBox", box);
  s.setAttribute("aria-hidden", "true");
  for (const d of paths) s.appendChild(document.createElementNS(SVG, "path")).setAttribute("d", d);
  parent.appendChild(s);
}

/**
 * Show hint `id` and run `after` when it ends (`then: "after"`; a `beside` hint runs it at once and takes no press). When the
 * hint cannot show (unknown, its target not drawn, a hint or a sheet already up) `after` runs at once and nothing is marked
 * seen. `asked`: a tap asked for it (false counts as the launch's one unasked hint). Returns whether it shows.
 */
export function showHint(id: string, after: () => void, asked = true): boolean {
  const h = hintOf(id);
  const target = h && document.querySelector<HTMLElement>(`[data-hint="${h.target}"]`);
  const r = target?.getBoundingClientRect();
  if (!h || h.then === "stays" || !r || r.width <= 0 || r.height <= 0 || live || document.querySelector('[role="menu"], .tips')) {
    after();
    return false;
  }
  markHintSeen(id, asked);
  const takes = h.then === "after";
  const untilPress = h.then === "beside" && h.ms === 0;
  if (!takes) after();
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const root = el("div", "hint", document.body);
  Object.assign(root.dataset, { testid: "hint", hint: id, gesture: h.gesture });
  root.style.setProperty("--ms", `${h.ms}ms`);
  if (!takes) root.style.pointerEvents = "none";
  if (untilPress) root.classList.add("calm");
  // the dim, with the target's box as its hole and the orange ring round it
  const hole = el("div", "hole", root);
  Object.assign(hole.style, { left: `${r.left - PAD}px`, top: `${r.top - PAD}px`, width: `${r.width + 2 * PAD}px`, height: `${r.height + 2 * PAD}px` });
  // the card: above the hole where the room is, else below it
  const card = el("div", "card", root);
  card.setAttribute("role", "status");
  el("b", "", card, tr(h.text));
  if (h.sub) el("small", "", card, tr(h.sub));
  const above = r.top - PAD - 2 * GAP;
  if (untilPress) Object.assign(card.style, { bottom: `${innerHeight - r.top + PAD + GAP}px`, maxHeight: `${r.top - PAD - GAP}px` }); // over the history, never the keys
  else if (above >= innerHeight - (r.bottom + PAD + 2 * GAP)) Object.assign(card.style, { bottom: `${innerHeight - r.top + PAD + GAP}px`, maxHeight: `${above}px` });
  else Object.assign(card.style, { top: `${r.bottom + PAD + GAP}px`, maxHeight: `${innerHeight - r.bottom - PAD - 2 * GAP}px` });
  // the gesture, from the target's centre
  const g = el("div", "gesture", root);
  Object.assign(g.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
  g.style.setProperty("--below", `${r.height / 2 + PAD}px`); // the arrows start under the hole, to the right of the hand
  g.style.setProperty("--aside", `${Math.min(r.width / 4, 90)}px`);
  el("div", "trail", g);
  el("div", "ripple", g);
  drawing("arrows", "0 0 24 30", CHEVRONS, g);
  drawing("hand", "0 0 60 80", HAND, g);

  // what ends it, and the press that did
  let timer = 0;
  let eatTimer = 0;
  const swallow = (e: Event): void => {
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };
  const opts = { capture: true, passive: false } as const;
  const unlisten = (): void => {
    clearTimeout(eatTimer);
    for (const t of TAKEN) window.removeEventListener(t, on, opts);
  };
  /** The press that ended it is over: the listeners go once its last events (a mouse's click, a touch's touchend) are past. */
  const over = (): void => void setTimeout(unlisten);
  let eating = false;
  /** A press that does not go through: every press of an `after` hint, else a tap on the card, Esc (R1043). */
  const taken = (e: Event): boolean =>
    takes || (e.target instanceof Node && card.contains(e.target)) || (e instanceof KeyboardEvent && e.key === "Escape");
  const on = (e: Event): void => {
    const down = e.type === "pointerdown" || e.type === "keydown";
    if (!takes && !eating && (!down || !taken(e))) return void (down && end());
    swallow(e);
    if (e.type === "pointerdown" || e.type === "keydown") {
      eating = true;
      eatTimer = window.setTimeout(unlisten, EAT_MAX_MS);
      end();
    } else if (eating && (e.type === "pointerup" || e.type === "pointercancel" || e.type === "keyup")) over();
  };
  for (const t of TAKEN) window.addEventListener(t, on, opts);

  const end = (): void => {
    if (live !== end) return;
    live = null;
    clearTimeout(timer);
    root.remove();
    release();
    if (!eating) unlisten();
    if (takes) after();
  };
  live = end;
  const release = openLayer(end);
  if (!untilPress) timer = window.setTimeout(end, still ? STILL_MS : h.ms);
  return true;
}
