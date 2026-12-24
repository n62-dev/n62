// SPDX-License-Identifier: GPL-3.0-or-later
// G188: a stand-in engine host for the view sweep's tests (viewsweep-crash.test.ts), loaded in the sweep's worker thread
// (tools/probes/sweep/viewworker.ts, workerData.host). It refuses every value (so no comparison differs), traps like a wasm engine on
// its `trapAt`-th call or on a call whose arguments hold `trapOn`, and never answers a call whose arguments hold `hangOn`. Home shows
// the x it stores (`x:=…`), so a test sees what a fresh engine was given.
// G812: `answers` gives some calls a value (viewsweep.test.ts): Home of `typed` with x stored at `x=<x> <typed>`, else at `<typed>` (a
// number: a real value, "complex": a value with an imaginary part, "refused"), a raw call at `eval <input>` (its output text) and Solve
// of one equation at `solve <equation>` (its root); G907: Root's answer for f is `root <f>` (a number).
import { decimalFromString } from "../src/engine/format.ts";
import type { HomeResult } from "../src/engine/homeEval.ts";
import type { ViewHost } from "../../tools/probes/sweep/viewworker.ts";

export interface StandInArg {
  trapAt?: number;
  trapOn?: string;
  hangOn?: string;
  answers?: Record<string, string | number>;
}

const refusal = { ok: false, display: "", path: "float-error", approximate: false, exactMs: 0, totalMs: 0, error: "engine" };

/** Home's result for a canned answer: a real number (exact facts, all digits claimed) or one with an imaginary part. */
const valueOf = (v: number | "complex"): HomeResult => {
  const text = v === "complex" ? "-1.5" : String(v);
  const im = decimalFromString(v === "complex" ? "0.5" : "0")!;
  return { ok: true, display: text, value: { re: decimalFromString(text)!, im }, path: "exact", approximate: false, exactMs: 0, totalMs: 0, facts: { exact: true, reliableDigits: null }, full: text };
};

export function createHost(arg: StandInArg | null): ViewHost & { calls: () => number } {
  const o = arg ?? {};
  const answers = o.answers ?? {};
  let n = 0;
  let x: string | null = null;
  const step = (args: unknown[]): void => {
    n++;
    const text = JSON.stringify(args);
    if (o.trapAt !== undefined && n === o.trapAt) throw new WebAssembly.RuntimeError("memory access out of bounds");
    if (o.trapOn !== undefined && text.includes(o.trapOn)) throw new WebAssembly.RuntimeError("memory access out of bounds");
    if (o.hangOn !== undefined && text.includes(o.hangOn)) for (;;);
  };
  const host = {
    eval: (input: string) => (step([input]), { output: input === "about(x)" ? "x" : String(answers[`eval ${input}`] ?? "undef"), ok: true, engineMs: 0, defs: [] }),
    home: (typed: string) => {
      step([typed]);
      const m = /^x:=(.*)$/.exec(typed);
      if (m) x = m[1]!;
      if (typed === "purge(x)") x = null;
      const a = (x === null ? undefined : answers[`x=${x} ${typed}`]) ?? answers[typed];
      if (a !== undefined && a !== "refused") return { result: valueOf(typeof a === "number" ? a : "complex"), defs: [] };
      return { result: { ...refusal, display: x === null ? "" : `x=${x}` }, defs: [] };
    },
    cas: (typed: string) => (step([typed]), { result: { ok: false, display: "" }, defs: [] }),
    table: (req: { fns: string[]; xs: string[] }) => (step([req]), req.xs.map(() => req.fns.map(() => refusal))),
    analyze: (req: { kind?: string; f?: string }) => {
      step([req]);
      const root = req.kind === "root" ? answers[`root ${req.f ?? ""}`] : undefined;
      if (typeof root !== "number") return { ok: false, warn: false, info: "", method: "none", error: "engine", ms: 0 };
      return { ok: true, warn: false, info: "", method: "exact", ms: 0, x: { value: valueOf(root).value, display: String(root) } };
    },
    solve: (req: { equations?: string[] }) => {
      step([req]);
      const root = answers[`solve ${req.equations?.[0] ?? ""}`];
      if (typeof root !== "number") return { ok: false, warn: false, roots: [] };
      return { ok: true, warn: false, roots: [{ result: valueOf(root) }] };
    },
    calls: () => n,
  };
  return host as unknown as ViewHost & { calls: () => number };
}
