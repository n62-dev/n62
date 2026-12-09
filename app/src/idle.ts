// SPDX-License-Identifier: GPL-3.0-or-later
// Run `f` when the browser is idle (at the latest after `timeout` ms, if given), or after `fallback` ms where there is no
// requestIdleCallback. One place for the start chunk's idle loads (size-check.ts START_PIN_GZIP).
export const idle = (f: () => void, timeout?: number, fallback = 200): void => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(f, { timeout });
  else setTimeout(f, fallback);
};

/** The engine's start, settled either way (main.ts sets it before the app mounts; unset, nothing waits). */
let engineUp: Promise<unknown> = Promise.resolve();
export const holdForEngine = (ready: Promise<unknown>): void => void (engineUp = ready.catch(() => {}));
/** R990: `idle`, once the engine's start has settled (ready or failed, so a failed engine never holds them for good). The
 *  start's preloads take this one: fetched beside the engine's start they slowed its init, replay and compile on the Tab
 *  One (F172; A73f2's E1 build, every start-time idle load after ready: engine ready −85 ms Home, −175 ms CAS). */
export const idleAfterEngine = (f: () => void, timeout?: number, fallback?: number): void => void engineUp.then(() => idle(f, timeout, fallback));
