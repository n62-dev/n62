// SPDX-License-Identifier: GPL-3.0-or-later
// R930 (a start-chunk cut): a job's engine call and its result on the row, split from Session.finish. It runs only once the
// item chunk is in, which finish awaits before the engine is sent anything (R155f2), so it rides in that load (state/itemLoad.ts)
// and nothing waits longer than before.
import { CalcCancelled, CalcFailure, type Allocation, type Calc, type CalcError, type CalcSettings, type ConstTable, type NamePair } from "../calc/port.ts";
import { hasMessage, t, type MessageKey } from "../i18n/index.ts";
import { jobText } from "../i18n/enJob.ts";
import type { ChipTable } from "../input/chips.ts";
import { isOurName, OUR_OTHER_NAMES } from "../engine/ourNames.ts";
import { homeResultToLatex } from "../render/home.ts";
import { casItem, chipFactsOf, homeItem } from "./resultItem.ts";
import { storeRow } from "./storeRow.ts";
import type { HistoryItem, Session } from "./session.svelte.ts";
import { prefetchTidy, tidyOr } from "./tidyLoad.ts";
import { readRefusal, startNames } from "./namesStart.ts"; // G394
import { callsSlot } from "../apps/slotDefs.ts";

const errorText = (code: CalcError | undefined, fallback: string): string => // G223: words only the worker has (enEngine.ts): its text
  code && hasMessage(`error.${code}`) ? t(`error.${code}` as MessageKey) : fallback;

/** G394: the Calc port's allocate (calc/engine.ts), in the registry's chunk; N62's own names (`pas…`, our definitions') taken. */
export const allocateName = (calc: Calc, display: string, earlier: readonly NamePair[] = []): Promise<Allocation> =>
  import("./nameStore.ts").then((m) => m.allocate(calc, display, (e) => isOurName(e) || OUR_OTHER_NAMES.includes(e), earlier));

/** The parsed line `giac` to the engine, its answer on the pending row `live`; a Cancel meanwhile stands (the row is no longer
 *  pending). `defines`: the function the line defines, noted for the next parse at once (R56; refreshNames then reads the log's).
 *  `line` (G507): the line's LaTeX when `giac` was parsed from it (not a given text): `src` of a function it defines. `pairs` (R356): the line's new name pairs, held in the registry before it runs (a CAS row draws σmax from it); a store or
 *  a definition keeps them after the row (R1001, nameStore.ts noteRow). */
export async function runJob(session: Session, live: HistoryItem, view: "home" | "cas", giac: string, defines?: string, named?: ChipTable, consts?: ConstTable, pairs?: readonly NamePair[], line?: string): Promise<void> {
  // G507: the line itself (src), for a function it defines; none when a chip or Ans is in it (not the text its definition stored)
  const src = live.chips === undefined && live.ans === undefined ? line : undefined;
  const st = session.settings;
  const s: CalcSettings = { digits: st.digits, angle: st.angle, format: st.format };
  // G394: a name the start's re-check found Giac's own now is refused on read, never read as Giac's value
  await startNames(session);
  // R993: a start whose re-check a Cancel or a crash stopped is asked again first; then the line's pairs
  await import("./nameStore.ts").then((m) => m.names.settle().then(() => (pairs?.length ? m.names.commit(pairs, true) : undefined))).catch(() => undefined);
  if (live.status !== "pending") return; // (a Cancel meanwhile stands)
  const own = readRefusal(giac);
  if (own !== undefined) return void Object.assign(live, { status: "error", text: own });
  try {
    const tidy = prefetchTidy();
    if (view === "home") {
      const r = await session.calc.home(giac, s, named && chipFactsOf(named), consts, undefined, src); // an absent table is not sent (EngineCalc.home)
      if (live.status !== "pending") return;
      const latex = !r.ok ? "" : r.latex !== undefined ? await tidyOr(tidy, r.latex, homeResultToLatex(r.display), r.display) : homeResultToLatex(r.display);
      if (live.status !== "pending") return; // a Cancel while the tidy chunk loaded stands
      live.status = r.ok ? "done" : "error";
      live.text = r.ok ? r.display : errorText(r.error, r.display);
      if (r.settingReset) live.settingReset = true;
      // The value, its facts and the chip text, by the one rule (results.ts, G86)
      Object.assign(live, homeItem(r, live.inexactInput === true, giac, s)); // (G211: with the text sent and the job's settings)
      // G932 (F679): a store from Units keeps the unit on its row, as any Units row has it (Ans reads it)
      const units = r.storedUnit && session.units.includes(live) ? storeRow(live, r.storedUnit) : undefined;
      if (units) live.units = units;
      else if (r.ok && r.unitNames?.length) live.unitDropped = true; // G392: a stored name with a unit read, as a chip (R63)
      // A result that is not a number is drawn from Giac's latex(), as in CAS (R18f3); numbers from our formatter.
      if (r.ok) live.resultLatex = latex;
    } else {
      const r = await session.calc.cas(giac, s, src, named && chipFactsOf(named)); // G914: CAS's `named` are the inexact ones it holds by value
      if (live.status !== "pending") return;
      const latex = r.ok ? await tidyOr(tidy, r.latex, r.latex, r.text) : "";
      if (live.status !== "pending") return;
      live.status = r.ok ? "done" : "error";
      live.text = r.ok ? r.text : errorText(r.error, r.text);
      if (r.settingReset) live.settingReset = true;
      if (r.ok) live.resultLatex = latex;
      if (r.ok && r.uses?.length) live.uses = r.uses;
      if (r.ok && r.unitNames?.length) live.unitDropped = true; // G874: as Home's
      Object.assign(live, casItem(r, live.inexactInput === true, giac, s));
    }
    // R370: a line that calls a Function slot (F1(2.5) by Vars), the removal test's count
    if (callsSlot(giac, session.userNames)) void session.taps.load().then((c) => c?.event("slot-call"), () => undefined);
    if (defines && live.status === "done")
      session.userNames = [...session.userNames.filter((u) => u.name !== defines), { name: defines, kind: "fn", preview: live.text, view, time: Date.now() }];
    // G394: the names the row reads and the stored ones join the registry (state/nameStore.ts), off the row's own time; only
    // the stored ones are written (R1001)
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
