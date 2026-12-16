// SPDX-License-Identifier: GPL-3.0-or-later
// R882: the one-time hints, one entry each (docs/05 "Hints"). A hint is shown once per device (state/hints.ts), at most 2 s,
// ended by any touch or key, and still under reduced motion (docs/05 rule 6's exception, the owner's); `units.first` alone has
// no time (`ms` 0, `beside`): it waits for the first press, which does its job (R1043). Read by the host
// (views/hintHost.ts) in its lazy chunk. Each entry:
//   id        its name in `hintsSeen` and the host's `data-hint`;
//   target    the `data-hint` name of the element it rings (the dim's hole is that element's box);
//   gesture   the hand's motion, one keyframe set each in hints.css (`none`: no hand);
//   text, sub the card's two lines (i18n/enHints.ts);
//   ms        the motion's length; 0 on `units.first` only (R1043): no timer, read by the host alone;
//   then      `after`: the press that asked for the hint runs when it ends (the hint's end is the action's start);
//             `beside`: a note beside the action, which takes no press (R706's tips, later);
//             `stays`: not the host's: it stays until a key or a click (R1016's keyboard help, keyboard/keysHelp.ts), no `ms`.
import type { HintKey } from "../i18n/enHints.ts";

export const GESTURES = ["swipe-down", "swipe-up", "swipe-left", "drag-x", "hold", "flick-up", "none"] as const;
export type Gesture = (typeof GESTURES)[number];

export interface Hint {
  readonly id: string;
  readonly target: string;
  readonly gesture: Gesture;
  readonly text: HintKey;
  readonly sub?: HintKey;
  readonly ms: number;
  readonly then: "after" | "beside" | "stays";
}

export const HINTS: readonly Hint[] = [
  // the first tap on ⌄ (R786): the swipe on the line that does the same, shown, then the fold the tap asked for
  { id: "fold.swipe", target: "line", gesture: "swipe-down", text: "fold.swipe", sub: "fold.swipe.sub", ms: 1700, then: "after" },
  // the first open of Units (R1011): what it is, ringing its line (no box exists yet); no timer, no dim; the press that ends it goes through (R1043)
  { id: "units.first", target: "line", gesture: "none", text: "units.first", sub: "units.first.sub", ms: 0, then: "beside" },
  // the first keyboard key on a desktop (R1016): the whole keyboard over the app; the key is not pressed
  { id: "keys.help", target: "app", gesture: "none", text: "keys.help", sub: "keys.help.sub", ms: 0, then: "stays" },
];

export const hintOf = (id: string): Hint | undefined => HINTS.find((h) => h.id === id);
