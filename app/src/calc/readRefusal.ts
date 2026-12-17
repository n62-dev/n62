// SPDX-License-Identifier: GPL-3.0-or-later
// G394: the name registry's read refusal at the Calc port (calc/engine.ts), so that every view's job is checked, not Home's
// and CAS's rows alone: a Giac text that reads a name the start's re-check found Giac's own now ("⚠ X is now Giac's own
// name", state/nameStore.ts refusal) never reaches the engine. The port sends every call through `gated(engine)`; the check
// is set by the registry's start (state/namesStart.ts startNames) and waited for, so no job runs before the re-check (none set:
// nothing is refused). In the word store's chunk (state/cycleForms.ts re-exports it), which each port call waits for before
// the engine is sent anything, so the start chunk holds none of it.
import type { AnalysisRequest, AnalysisResult, CasResult, HomeResult, MathEngine, SolveOutcome, SolveRequest, TableRequest } from "../engine/types.ts";
import type { UnitDims, UnitError, UnitJob } from "../units/types.ts";

type Refusal = (giac: string) => string | undefined;
let check: Promise<Refusal | undefined> = Promise.resolve(undefined);

/** The registry's start hands its check over (a promise that settles once the re-check ran). */
export const setReadRefusal = (p: Promise<Refusal | undefined>): void => void (check = p.catch(() => undefined));

/** The note of the first of `texts` (Giac texts of one job) that reads a name Giac holds now; undefined: none. */
async function readRefusal(texts: readonly (string | undefined)[]): Promise<string | undefined> {
  const r = await check;
  for (const t of texts) {
    const note = r && t ? r(t) : undefined;
    if (note !== undefined) return note;
  }
  return undefined;
}

/** A failed Home result (a table cell too) with the note. */
const refusedHome = (note: string): HomeResult => ({ ok: false, display: note, path: "exact", approximate: false, exactMs: 0, totalMs: 0, full: "", facts: { exact: false, reliableDigits: null } });

/** Each gated call: the Giac texts its request sends, and its answer when one of them is refused. */
const GATES: Readonly<Record<string, { texts: (req: never) => (string | undefined)[]; no: (note: string, req: never) => unknown }>> = {
  home: { texts: (giac: string) => [giac], no: refusedHome },
  cas: { texts: (giac: string) => [giac], no: (note): CasResult => ({ ok: false, text: note, latex: "", timedOut: false, engineMs: 0, facts: { exact: false, reliableDigits: null } }) },
  solve: {
    texts: (r: SolveRequest) => [...(r.kind === "poly" ? [r.equation] : [...r.equations, ...r.guesses]), ...(r.knowns ?? []).map((k) => k.value)],
    no: (note): SolveOutcome => ({ ok: false, roots: [], method: "none", info: [{ code: "note", args: { text: note } }], warn: true, error: "bad-input", ms: 0 }),
  },
  analyze: {
    texts: (r: AnalysisRequest) => Object.entries(r).flatMap(([k, v]) => (k === "kind" ? [] : [String(v)])),
    no: (note): AnalysisResult => ({ ok: false, warn: true, info: [{ code: "note", args: { text: note } }], method: "none", error: "bad-input", ms: 0 }),
  },
  table: { texts: (r: TableRequest) => [...r.fns, ...(r.cells ?? []).flat()], no: (note, r: TableRequest): HomeResult[][] => r.xs.map(() => r.fns.map(() => refusedHome(note))) },
  units: { texts: (j: UnitJob) => [j.expr, j.number], no: (note): UnitError => ({ error: "owned", note }) },
  unitDims: { texts: (eqs: string[]) => eqs, no: (note): UnitDims => ({ error: "unit", why: { error: "owned", note } }) },
};

/** `engine` with each call of GATES checked first: a refused one answers with its note and sends nothing. */
export const gated = (engine: MathEngine): MathEngine =>
  new Proxy(engine, {
    get(e, k) {
      const f: unknown = Reflect.get(e, k, e);
      const g = typeof k === "string" ? GATES[k] : undefined;
      if (typeof f !== "function") return f;
      const call = f.bind(e) as (req: never, ...rest: unknown[]) => Promise<unknown>;
      return g ? async (req: never, ...rest: unknown[]) => {
        const note = await readRefusal(g.texts(req));
        return note === undefined ? call(req, ...rest) : g.no(note, req);
      } : call;
    },
  });
