// SPDX-License-Identifier: GPL-3.0-or-later
// R782 (a start-chunk cut, docs/research/start-chunk-cuts.md cut 3): the start chunk's front of Android back's layers
// (input/backLayer.ts, loaded when the browser is idle after the start). A layer opened before the code is in waits for
// it and is pushed then, unless it was released meanwhile (then it never had an entry); layers keep the order they were
// opened in, since they wait on one load. The units view and the tips import the real module (they are lazy parts).
// Back pressed before the code is in would leave the app (nothing is pushed to pop), so the first layer opened before it
// puts one guard entry on the history at once. A back before the load pops that guard; when the code arrives it closes the
// newest layer that waited, as a back after the load would (backLayer.ts adopt; R991: Tmpl then back before it was in left the
// sheet open for the next keys). It takes a guard still there over (backLayer.ts adopt): the first layer
// pushed replaces it, and with every waiting layer released meanwhile it goes back with one history.go(-1) of
// backLayer's own, so back with nothing open still leaves the app.
let code: typeof import("./backLayer.ts") | undefined;
let loading: Promise<unknown> | undefined;
/** A guard was put on the history (adopt: one no longer there was used up by a back). */
let guarded = false;

/** One load for every caller (so the layers waiting on it are pushed in the order they were opened); a failed one is tried again by the next call. */
export const loadBackLayer = (): Promise<unknown> =>
  (loading ??= import("./backLayer.ts").then(
    (m) => {
      m.adopt(guarded); // (before the layers that waited open: their thens come after this one)
      code = m;
    },
    () => (loading = undefined),
  ));

/** `openLayer` of backLayer.ts: `close` runs when the platform's back pops the layer; the result releases it. */
export function openLayer(close: () => void): () => void {
  if (!code && history.state !== 1)
    try {
      history.pushState(1, ""); // (state 1 marks the guard: backLayer.ts adopt finds it, or finds a back before the load has used it up)
      guarded = true;
    } catch {
      // no history here (a sandboxed frame): back just leaves
    }
  let off = false;
  let release: (() => void) | undefined;
  void loadBackLayer().then(() => {
    if (!off) release = code?.openLayer(close);
  });
  return () => {
    off = true;
    release?.();
  };
}
