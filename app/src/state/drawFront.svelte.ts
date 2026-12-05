// SPDX-License-Identifier: GPL-3.0-or-later
// R965 (a start-chunk cut): how a number and its mark are drawn (state/displayMode.ts, with engine/format.ts) is a lazy chunk.
// It hands itself in here when it loads, whoever loads it: the history's start read and each job wait for it (Session's
// loadDraw), and a chunk that makes a row another way (the unit view, an app's result sent Home) imports it. Reactive: a row
// drawn before it is in (none known) shows the engine's own text and is drawn again when it comes.
import { lazyOnce } from "../lazyOnce.ts";
import type { markFor, renderNumeric } from "./displayMode.ts";

export interface DrawCode {
  renderNumeric: typeof renderNumeric;
  markFor: typeof markFor;
}
let code = $state.raw<DrawCode>();
/** The drawing code, once in. */
export const drawCode = (): DrawCode | undefined => code;
/** displayMode.ts's own call when it loads. */
export const setDraw = (c: DrawCode): void => {
  code = c;
};
const load = lazyOnce(() => import("./displayMode.ts"));
/** The history's start read and each job wait for it (Session), beside the stored rows' reader and the item chunk, so no row
 *  of theirs is drawn before it. One more try if the first load failed (a redeploy); never rejects. */
export const loadDraw = (): Promise<unknown> => load().catch(load).catch(() => undefined);
