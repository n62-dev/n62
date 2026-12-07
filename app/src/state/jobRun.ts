// SPDX-License-Identifier: GPL-3.0-or-later
// R930 (a start-chunk cut): a job's engine call and its result on the row, split from Session.finish. It runs only once the
// item chunk is in, which finish awaits before the engine is sent anything (R155f2), so it rides in that load (state/itemLoad.ts)
// and nothing waits longer than before.
import { CalcCancelled, CalcFailure, type Allocation, type Calc, type CalcError, type CalcSettings, type ConstTable } from "../calc/port.ts";
import { hasMessage, t, type MessageKey } from "../i18n/index.ts";
import { jobText } from "../i18n/enJob.ts";
import type { ChipTable } from "../input/chips.ts";
import { isOurName, OUR_OTHER_NAMES } from "../engine/ourNames.ts";
import { homeResultToLatex } from "../render/home.ts";
import { casItem, chipFactsOf, homeItem } from "./resultItem.ts";
import type { HistoryItem, Session, View } from "./session.svelte.ts";
import { prefetchTidy, tidyOr } from "./tidyLoad.ts";


const errorText = (code: CalcError | undefined, fallback: string): string => // G223: words only the worker has (enEngine.ts): its text
  code && hasMessage(`error.${code}`) ? t(`error.${code}` as MessageKey) : fallback;

/** G394: the note of the first of a Giac text's names that the name registry's start re-check found Giac's own now
 *  (state/nameStore.ts refusal), set by that start; none until it ran. */
let refusal = (_giac: string): string | undefined => undefined;
let namesStart: Promise<void> | undefined;
/** G394: the name registry's start (state/nameStore.ts), once the engine is ready, once per page: the session asks it then, and
 *  the first job waits for it, so the seed never reads a row or a store of this session as old data. Through this chunk: the
 *  start chunk holds no import of its own, and this chunk none of the registry (its preload list is the start chunk's). */
export const startNames = (session: Session): Promise<void> => {
  if (namesStart) return namesStart;
  namesStart = Promise.resolve()
    .then(() => session.calc.ready())
    .then(() => import("./nameStore.ts"))
    .then((m) => m.startNames(session.kv, session.calc, (r) => (refusal = r)))
    // Vars and Find draw the names again, now as the registry shows them (a sheet opened before the start ended)
    .then(() => void (session.userNames = [...(session.userNames ?? [])]))
    .catch(() => undefined);
  // the Calc port refuses every view's job with it too (Solve, Function, the unit view; calc/readRefusal.ts, in the word
  // store's chunk, which each port call loads before it sends anything), once it ran
  const check = namesStart.then(() => refusal);
  void import("./cycleForms.ts").then((m) => m.setReadRefusal(check), () => undefined);
  return namesStart;
};

/** G394: the Calc port's allocate (calc/engine.ts), in the registry's chunk; N62's own names (`pas…`, our definitions') taken. */
export const allocateName = (calc: Calc, display: string): Promise<Allocation> =>
  import("./nameStore.ts").then((m) => m.allocate(calc, display, (e) => isOurName(e) || OUR_OTHER_NAMES.includes(e)));

/** The parsed line `giac` to the engine, its answer on the pending row `live`; a Cancel meanwhile stands (the row is no longer
 *  pending). `defines`: the function the line defines, noted for the next parse at once (R56; refreshNames then reads the log's). */
export async function runJob(session: Session, live: HistoryItem, view: View, giac: string, defines?: string, named?: ChipTable, consts?: ConstTable): Promise<void> {
  const st = session.settings;
  const s: CalcSettings = { digits: st.digits, angle: st.angle, format: st.format };
  // G394: a name the start's re-check found Giac's own now is refused on read, never read as Giac's value
  await startNames(session);
  if (live.status !== "pending") return; // (a Cancel meanwhile stands)
  const own = refusal(giac);
  if (own !== undefined) return void Object.assign(live, { status: "error", text: own });
  try {
    const tidy = prefetchTidy();
    if (view === "home") {
      const r = await session.calc.home(giac, s, named && chipFactsOf(named), consts); // an absent table is not sent (EngineCalc.home)
      if (live.status !== "pending") return;
      const latex = !r.ok ? "" : r.latex !== undefined ? await tidyOr(tidy, r.latex, homeResultToLatex(r.display)) : homeResultToLatex(r.display);
      if (live.status !== "pending") return; // a Cancel while the tidy chunk loaded stands
      live.status = r.ok ? "done" : "error";
      live.text = r.ok ? r.display : errorText(r.error, r.display);
      if (r.settingReset) live.settingReset = true;
      if (r.ok && r.unitNames?.length) live.unitDropped = true; // G392: a stored name with a unit read, as a chip (R63)
      // The value, its facts and the chip text, by the one rule (results.ts, G86)
      Object.assign(live, homeItem(r, live.inexactInput === true, giac, s)); // (G211: with the text sent and the job's settings)
      // A result that is not a number is drawn from Giac's latex(), as in CAS (R18f3); numbers from our formatter.
      if (r.ok) live.resultLatex = latex;
    } else {
      const r = await session.calc.cas(giac, s);
      if (live.status !== "pending") return;
      const latex = r.ok ? await tidyOr(tidy, r.latex, r.latex) : "";
      if (live.status !== "pending") return;
      live.status = r.ok ? "done" : "error";
      live.text = r.ok ? r.text : errorText(r.error, r.text);
      if (r.settingReset) live.settingReset = true;
      if (r.ok) live.resultLatex = latex;
      if (r.ok && r.uses?.length) live.uses = r.uses;
      Object.assign(live, casItem(r, live.inexactInput === true, giac, s));
    }
    if (defines && live.status === "done")
      session.userNames = [...session.userNames.filter((u) => u.name !== defines), { name: defines, kind: "fn", preview: live.text, view, time: Date.now() }];
    // G394: the names the row reads and the stored ones join the registry (state/nameStore.ts), off the row's own time
    if (live.status === "done") void import("./nameStore.ts").then(async (m) => m.names.noteRow(live.latex, await session.calc.names())).catch(() => undefined);
  } catch (e) {
    if (live.status !== "pending") return;
    if (e instanceof CalcCancelled) {
      live.status = "cancelled";
    } else {
      live.status = "error";
      // G183: our own line, never a JS error's text; G315: the port's kind says which
      const kind = e instanceof CalcFailure ? e.kind : "engine";
      live.text = kind === "memory" ? jobText("job.memory") : kind === "crashed" ? jobText("job.crashed") : t("error.engine");
    }
  }
}
