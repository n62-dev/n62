// SPDX-License-Identifier: GPL-3.0-or-later
// R782 (a start-chunk cut, docs/research/start-chunk-cuts.md cut 3): the start chunk's front of Android back's layers
// (input/backLayer.ts, loaded when the browser is idle after the start). A layer opened before the code is in waits for
// it and is pushed then, unless it was released meanwhile (then it never had an entry); layers keep the order they were
// opened in, since they wait on one load. The units view and the tips import the real module (they are lazy parts).
// Back pressed before the code is in would leave the app (nothing is pushed to pop), so the first layer opened before it
// puts one guard entry on the history at once. A back before the load pops that guard and closes the newest layer that
// waits at once, as a back with the code in would (R991f1: closed only when the code came, the keys typed meanwhile, c48's
// 2, picked a row of the Tmpl sheet still open); while layers still wait the guard goes up again. When the code arrives it
// takes a guard still there over (backLayer.ts adopt): the first layer pushed replaces it, and with every waiting layer
// released meanwhile it goes back with one history.go(-1) of backLayer's own, so back with nothing open still leaves the app.
let code: typeof import("./backLayer.ts") | undefined;
let loading: Promise<unknown> | undefined;
/** The layers opened before the code is in, oldest first, while neither released nor closed by a back. */
const waiting: { close: () => void }[] = [];
/** A back popped the guard (the history leaves state 1; a back onto it from an entry over it does not: the tips' chunk imports
 *  backLayer.ts and pushes its own entries over the guard, R991f2). */
const onPop = (): void => {
  if (history.state === 1) return;
  waiting.pop()?.close();
  if (waiting.length > 0) guardUp();
};
/** The guard entry (state 1 marks it: backLayer.ts adopt finds it, or finds a back before the load has used it up). */
function guardUp(): void {
  if (code || history.state === 1) return;
  try {
    history.pushState(1, "");
    if (typeof window !== "undefined") window.addEventListener("popstate", onPop);
  } catch {
    // no history here (a sandboxed frame): back just leaves
  }
}

/** One load for every caller (so the layers waiting on it are pushed in the order they were opened); a failed one is tried again by the next call. */
export const loadBackLayer = (): Promise<unknown> =>
  (loading ??= import("./backLayer.ts").then(
    (m) => {
      if (typeof window !== "undefined") window.removeEventListener("popstate", onPop);
      m.adopt(); // (before the layers that waited open: their thens come after this one)
      code = m;
    },
    () => (loading = undefined),
  ));

/** `openLayer` of backLayer.ts: `close` runs when the platform's back pops the layer; the result releases it. */
export function openLayer(close: () => void): () => void {
  if (code) return code.openLayer(close);
  const layer = { close };
  waiting.push(layer);
  guardUp();
  let release: (() => void) | undefined;
  void loadBackLayer().then(() => {
    const i = waiting.indexOf(layer);
    if (i >= 0) waiting.splice(i, 1), (release = code?.openLayer(close)); // (in the order opened: one load, its thens in order)
  });
  return () => {
    const i = waiting.indexOf(layer);
    if (i >= 0) waiting.splice(i, 1);
    release?.();
  };
}
