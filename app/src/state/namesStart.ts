// SPDX-License-Identifier: GPL-3.0-or-later
// G394: the name registry's start (state/nameStore.ts), once the engine is ready, once per page. Its own small chunk, not the job
// chunk's (state/jobRun.ts, which waits for it before a job): R930, a session that sends no job requests no job code. It holds
// no import of the registry (that chunk is loaded here once the engine is ready), so the start chunk's preload list stays as it was.
import type { Session } from "./session.svelte.ts";

/** The note of the first of a Giac text's names that the registry's start re-check found Giac's own now
 *  (state/nameStore.ts refusal), set by that start; none until it ran. */
let refusal = (_giac: string): string | undefined => undefined;
let namesStart: Promise<void> | undefined;

/** The read refusal as the start left it (state/jobRun.ts: a row's text checked before it is sent). */
export const readRefusal = (giac: string): string | undefined => refusal(giac);

/** The registry read or seeded, then checked (Session at engine ready; the first job waits for it, so the seed never reads a row
 *  or a store of this session as old data). */
export const startNames = (session: Session): Promise<void> => {
  if (namesStart) return namesStart;
  namesStart = Promise.resolve()
    .then(() => session.calc.ready())
    .then(
      () => import("./nameStore.ts").then((m) => m.startNames(session.kv, session.calc, (r) => (refusal = r))),
      // R993: an engine that never got ready: a row's allocation waits for the start, so it fails with our own line instead
      (e: unknown) => import("./nameStore.ts").then((m) => m.names.unavailable(), () => undefined).then(() => Promise.reject(e)),
    )
    // Vars and Find draw the names again, now as the registry shows them (a sheet opened before the start ended)
    .then(() => void (session.userNames = [...(session.userNames ?? [])]))
    .catch(() => undefined);
  // the Calc port refuses every view's job with it too (Solve, Function, the unit view; calc/readRefusal.ts, in the word
  // store's chunk, which each port call loads before it sends anything), once it ran
  const check = namesStart.then(() => refusal);
  void import("./cycleForms.ts").then((m) => m.setReadRefusal(check), () => undefined);
  return namesStart;
};
