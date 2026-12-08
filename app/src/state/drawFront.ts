// SPDX-License-Identifier: GPL-3.0-or-later
// R965 (a start-chunk cut): how a number and its mark are drawn (state/displayMode.ts, with engine/format.ts) is a lazy chunk.
// It hands itself in here when it loads, whoever loads it: the history's start read and each job wait for it (loadDraw), and a
// chunk that makes a row another way (the unit view, an app's result sent Home) imports it. The session keeps it as reactive
// state (onDraw): a row drawn before it is in (none known) shows the engine's own text and is drawn again when it comes.
// Plain TypeScript, no runes: the view sweep runs displayMode.ts in Node as it is (G188).
import { lazyOnce } from "../lazyOnce.ts";
import type { markFor, renderNumeric } from "./displayMode.ts";
import type { rowRequest } from "../apps/appRow.ts";

export interface DrawCode {
  renderNumeric: typeof renderNumeric;
  markFor: typeof markFor;
  /** R368f1: an app's row's input in the screen's decimal mark (apps/appRow.ts rowParts; its result is renderNumeric's),
   *  once displayMode.ts has loaded it. */
  rowRequest?: typeof rowRequest;
}
let code: DrawCode | undefined;
let listener: (c: DrawCode) => void = () => {};
/** The session's hook: called with the code once it is in (at once when it already is). */
export const onDraw = (f: (c: DrawCode) => void): void => {
  listener = f;
  if (code) f(code);
};
/** displayMode.ts's own call when it loads. */
export const setDraw = (c: DrawCode): void => {
  code = c;
  listener(c);
};
const load = lazyOnce(() => import("./displayMode.ts"));
/** The history's start read and each job wait for it (Session), beside the stored rows' reader and the item chunk, so no row
 *  of theirs is drawn before it. One more try if the first load failed (a redeploy); false when neither loads (never rejects):
 *  the job then stops before Giac (an error row) and the start read leaves the stored rows unread, as for the other two chunks,
 *  since a row drawn without this code would show the engine's text with no mark (principle 3). */
export const loadDraw = (): Promise<boolean> =>
  load()
    .catch(load)
    .then(
      () => true,
      () => false,
    );
