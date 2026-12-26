// SPDX-License-Identifier: GPL-3.0-or-later
// R1088f1: a refused slot (G912) is defined again each time the app shows a view, so it is on once the cause is fixed
// (g stored again in Home) without its line entered again.
import type { AppHost } from "../types.ts";
import type { FunctionApp } from "./app.svelte.ts";

/** Each refused slot handed to the engine again: accepted, the refusal goes; refused, the new words show; undecided (a
 *  Cancel, a crash, the chunk not loaded), it stays. An answer for a line changed since is dropped. */
export async function retryRefused(app: FunctionApp, host: AppHost): Promise<void> {
  if (!app.slots.refused.some(Boolean)) return;
  // after a relaunch: a user function's call compiled before the names are read would be a product (k(2) = k·2)
  await host.namesRead?.();
  app.recompile();
  let cleared = false;
  await Promise.all(
    app.slots.refused.map(async (was, i) => {
      const latex = app.slots.latex[i] ?? "";
      const giac = app.compiled[i]?.giac ?? "";
      if (!was || !giac) return;
      const why = await host.slot?.(app.slots.names[i] ?? "", giac);
      if (why === undefined || app.slots.latex[i] !== latex) return;
      app.setRefused(i, why);
      cleared ||= why === "";
    }),
  );
  // the slot's stored values and user functions, which the last read left out while it was off (R361, R504)
  if (cleared) await app.readStored(false);
}
