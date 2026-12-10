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
/** A back popped the guard before the code was in (adopt: the newest layer that waited closes). Seen by the popstate itself, not
 *  by the state at the load: the tips' chunk imports backLayer.ts and may have pushed its own entry over the guard (R991f2). */
let used = false;
const onPop = (): void => void (history.state !== 1 && (used = true)); // (a back onto the guard from an entry over it leaves the guard)

/** One load for every caller (so the layers waiting on it are pushed in the order they were opened); a failed one is tried again by the next call. */
export const loadBackLayer = (): Promise<unknown> =>
  (loading ??= import("./backLayer.ts").then(
    (m) => {
      if (typeof window !== "undefined") window.removeEventListener("popstate", onPop);
      m.adopt(used); // (before the layers that waited open: their thens come after this one)
      code = m;
    },
    () => (loading = undefined),
  ));

/** `openLayer` of backLayer.ts: `close` runs when the platform's back pops the layer; the result releases it. */
export function openLayer(close: () => void): () => void {
  if (!code && history.state !== 1)
    try {
      history.pushState(1, ""); // (state 1 marks the guard: backLayer.ts adopt finds it, or finds a back before the load has used it up)
      if (typeof window !== "undefined") window.addEventListener("popstate", onPop);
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
