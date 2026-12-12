// SPDX-License-Identifier: GPL-3.0-or-later
// R131f2: the one load of the desktop key map (hwkeys.ts's chunk) that Settings › Help starts. It is kept as a promise so a test setup can await it:
// a file whose Settings walk starts it would else end with the import still loading (EnvironmentTeardownError). No app behaviour depends on the await.
import type { DesktopMap } from "../keyboard/desktopKeys.ts";

let started: Promise<DesktopMap> | undefined;

/** The desktop key map; the import starts on the first call and is shared after. */
export function loadDesktopKeys(): Promise<DesktopMap> {
  if (started) return started;
  // A failed load is not kept: the next call imports afresh, as before this module (offline, a flaky PWA update).
  const p = import("../entry/hwkeys.ts").then((m) => m.desktop);
  p.catch(() => { if (started === p) started = undefined; });
  return (started = p);
}

/** Resolves when the load, if one was started, has finished (a failed load too); at once when none was started. */
export async function desktopKeysSettled(): Promise<void> {
  await started?.catch(() => undefined);
}
