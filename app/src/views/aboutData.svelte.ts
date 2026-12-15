// SPDX-License-Identifier: GPL-3.0-or-later
// The About screen's data (R87), loaded from its own chunk when a level that needs it is first drawn, so the start
// chunk carries none of it (vite-plugin-about.ts builds it from package.json, THIRD_PARTY.md and LICENSES/).
import type about from "virtual:about";
import { lazyOnce } from "../lazyOnce.ts";

export type AboutData = typeof about;

let data = $state.raw<AboutData | null>(null);
const door = lazyOnce(() => import("virtual:about").then((m) => void (data = m.default)));
/** The load; one that failed (an offline cache miss) resolves too, and the next look asks again. */
const attempt = (): Promise<void> => door().catch(() => undefined);

/** The data once the chunk has loaded, else null (and the load starts). Read inside a draw, it redraws on arrival. */
export function aboutData(): AboutData | null {
  if (data === null) void attempt();
  return data;
}

/** The load while the data is not in, else null: the keys pressed on a level that shows Loading… wait for it (R8). */
export function aboutLoading(): Promise<void> | null {
  return data === null ? attempt() : null;
}
