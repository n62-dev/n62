// SPDX-License-Identifier: GPL-3.0-or-later
// R882: ⌄'s tap asks here (App.svelte, through Fold.svelte's `tap`): the first time on this device it shows the fold hint (a
// hand swipes down on the line, views/hintHost.ts) and the fold comes when it ends; every other time the fold comes at once.
// In the Fold chunk, since ⌄ is wired only once that chunk is in; it reads the seen list as it loads (state/hints.ts), and
// until then no hint is due. Only ⌄ shows it (`fold.tap`); the line's swipe marks it seen (`fold.swipe`); the desktop key
// (`fold.hw`) neither. A hint chunk that does not load folds at once.
import { tick } from "svelte";
import { hintDue, loadHints, markHintSeen } from "../state/hints.ts";

export const FOLD_HINT = "fold.swipe";
const UNITS_HINT = "units.first";
const read = loadHints(location.search);

/** The hint's chunk is on its way: a second ⌄ meanwhile folds at once, and the hint does not come. */
let waiting: (() => void) | undefined;

/** ⌄ was tapped: `fold("fold.tap")`, after the hint the first time. */
export function foldTap(fold: (as: "fold.tap") => void): void {
  const run = (): void => fold("fold.tap");
  if (waiting) return waiting();
  if (!hintDue(FOLD_HINT, true)) return run();
  let gone = false;
  const now = (): void => {
    gone = true;
    waiting = undefined;
    run();
  };
  waiting = now;
  import("../views/hintHost.ts").then((m) => {
    if (gone) return;
    waiting = undefined;
    m.showHint(FOLD_HINT, run);
  }, now);
}

/** R1011: Units is up (Fold.svelte): its card the first time on this device, over what the open drew; `up`: still there. */
export function unitsHint(up: () => boolean): void {
  const due = (): boolean => up() && hintDue(UNITS_HINT, true);
  void read.then(async () => {
    if (!due()) return;
    const m = await import("../views/hintHost.ts");
    await tick(); // (the Apps sheet that picked Units is gone from the screen)
    if (due()) m.showHint(UNITS_HINT, () => {});
  }).catch(() => {});
}

/** A fold by the line's swipe: the gesture is known, so its hint never shows. */
export const swipedFold = (): void => markHintSeen(FOLD_HINT);
