// SPDX-License-Identifier: GPL-3.0-or-later
// How big a sheet's rows are (docs/05 3.1, R770): a row has its normal height and a sheet taller than its box scrolls;
// nothing shrinks. Plain numbers, no DOM.
import type { MenuItem } from "../apps/types.ts";

/** A list row's height, and the least one (font and padding together; sheetWindow.ts builds rows from the least). */
export const ROW = 42;
export const ROW_FLOOR = 36;
/** The reason line under a disabled row (docs/05 3.1). */
export const REASON = 16;
/** A row whose value has ◀ ▶ buttons is at least as tall as they are (44 × 44 px for the thumb). */
export const STEP = 44;
/** A row with a button per value (R86, Mode): 44 px buttons and 4 px of air above and below. */
export const OPTIONS = 52;
/** What a row needs besides its line: a reason line, ◀ ▶ buttons. */
export interface RowNeeds {
  readonly reason: boolean;
  readonly steps: boolean;
  /** A button per value (R86). */
  readonly options?: boolean;
}

/** A row's height for a line height `row`. */
export const rowHeight = (row: number, r: RowNeeds): number => Math.max(row + (r.reason ? REASON : 0), r.steps ? STEP : 0, r.options ? OPTIONS : 0);

/** A disabled row says why, once for a run of neighbouring disabled rows with the same reason: under the run's last
 *  row (R7 open point 5: five rows saying "Define a function first" do not fit, and say nothing more). */
export function showsReason(items: readonly MenuItem[], i: number): boolean {
  const item = items[i];
  if (!item?.disabled || !item.reason) return false;
  const next = items[i + 1];
  return !(next?.disabled && next.reason === item.reason);
}

/** The row has a value that the ◀ ▶ keys change in place (the Mode sheet, R21a). */
export const hasValueAdjust = (item: MenuItem): boolean => item.adjust !== undefined && item.value !== undefined;

/** The row's colour dots go under its label, not beside the value (R50e: at 360 px the value and its end leave no room for
 *  them beside the label): a value row that steps (◀ ▶ buttons) or opens a list (Theme, R876). */
export const dotsUnder = (item: MenuItem): boolean => item.dots !== undefined && hasValueAdjust(item);

/** The row has a second line: its reason (showsReason), its hint (R49), or its colour dots (dotsUnder). */
export const twoLines = (items: readonly MenuItem[], i: number): boolean => {
  const item = items[i];
  return showsReason(items, i) || item?.hint !== undefined || (item !== undefined && dotsUnder(item));
};

/** The row draws a button per value (R86). */
export const hasOptions = (item: MenuItem): boolean => item.options !== undefined;

/** The row draws ◀ ▶ buttons round its value (a step row, R21a): not a row that opens a list (a go-to row, R876: value ›, the
 *  whole row opens; the ◀ ▶ keys still step it, `adjust` stays). */
export const hasSteps = (item: MenuItem): boolean => hasValueAdjust(item) && item.submenu === undefined;

/** The row has an end that can give way (R909): value buttons or a value. When label and end do not both fit one line, the end
 *  goes on a second line under the label (CSS wraps it; the row's height is then a minimum), so the label is never cut. */
export const hasWrapEnd = (item: MenuItem): boolean => item.options !== undefined || item.value !== undefined;

/** R877: an info row: a value (or a line) to read, no way to change it: `keep` (a tap does nothing) with no run, adjust, submenu,
 *  options, tick, swipe or copy. Its value is drawn in --muted (orange marks a value you change); a row with no value is a line
 *  of text (`line`: Data's store state), so its label is; any other row keeps its label in --text. */
export const isInfo = (item: MenuItem): boolean =>
  item.keep === true && item.run === undefined && item.adjust === undefined && item.submenu === undefined && item.options === undefined && item.selected === undefined && item.swipe === undefined && item.copy === undefined && item.confirm === undefined;

/** R877: the row's `data-info`: "value" (an info row: only its value is muted), "line" (an info row that is Data's line of text, marked
 *  `line`: its whole label is muted), else none. A kept text row with no value that is not marked keeps its label in --text. */
export const infoKind = (item: MenuItem): "line" | "value" | undefined => (!isInfo(item) ? undefined : item.line === true && item.value === undefined ? "line" : "value");

/** R877: the row's ARIA role: a switch or box row is a checkbox, a pick in a list (a ✓) a radio. */
export const rowRole = (item: MenuItem): "menuitem" | "menuitemcheckbox" | "menuitemradio" =>
  item.kind !== undefined ? "menuitemcheckbox" : item.selected !== undefined ? "menuitemradio" : "menuitem";
