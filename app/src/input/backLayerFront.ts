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
/** The layers opened before the code is in (their `close`), oldest first, while neither released nor closed by a back. */
const waiting: (() => void)[] = [];
// A reload keeps history.state, but this page starts with no layers, so the entry it starts on is depth 0 (R1115: else a
// back onto it reads as a forward). Here, in the start chunk: before the guard and before anything imports backLayer.ts.
try {
  if ((history.state as { n62Layer?: number } | null)?.n62Layer !== undefined) history.replaceState(null, "");
} catch {
  // no history here (a sandboxed frame, a test without one)
}
/** A back popped the guard (the history leaves state 1; a back onto it from an entry over it does not: the tips' chunk imports
 *  backLayer.ts and pushes its own entries over the guard, R991f2): the newest layer closes, and while others wait the guard
 *  goes up again. Once the code is in, backLayer.ts has the backs. */
const onPop = (): void => void (code || history.state === 1 || (waiting.pop()?.(), waiting.length && history.pushState(1, "")));

/** One load for every caller (so the layers waiting on it are pushed in the order they were opened); a failed one is tried again by the next call. */
export const loadBackLayer = (): Promise<unknown> =>
  (loading ??= import("./backLayer.ts").then(
    (m) => {
      m.adopt(); // (before the layers that waited open: their thens come after this one)
      code = m;
    },
    () => (loading = undefined),
  ));

/** `openLayer` of backLayer.ts: `close` runs when the platform's back pops the layer; the result releases it. */
export function openLayer(close: () => void, handOver?: boolean): () => void {
  if (!code && history.state !== 1)
    try {
      history.pushState(1, ""); // (state 1 marks the guard: backLayer.ts adopt finds it, or finds a back before the load has used it up)
      window.addEventListener("popstate", onPop); // (once: the same listener)
    } catch {
      // no history here (a sandboxed frame): back just leaves
    }
  waiting.push(close);
  let release: (() => void) | undefined;
  // (out of `waiting`: 1, or 0 when gone, a back closed it; -1 >>> 0 is past the end: no splice. The same `close` twice: either, they are one)
  const drop = (): number => waiting.splice(waiting.indexOf(close) >>> 0, 1).length;
  void loadBackLayer().then(() => {
    if (drop()) release = code?.openLayer(close, handOver); // (in the order opened: one load, its thens in order)
  });
  return () => {
    drop();
    release?.();
  };
}
