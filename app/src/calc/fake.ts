// SPDX-License-Identifier: GPL-3.0-or-later
// A stand-in engine for UI work and tests (dev server only: ?engine=fake[&delay=ms]). It echoes the
// Giac input as the result, so tests can see exactly what the entry line produced.
import {
  CalcCancelled,
  type AnalysisResult,
  type Allocation,
  type NamePair,
  type Calc,
  type CasOutcome,
  type HomeOutcome,
  type HomeResult,
  type SolveOutcome,
  type SolveRequest,
  type TableRequest,
  type Quantity,
  type UnitDims,
  type UnitError,
  type UserName,
} from "./port.ts";
import { itemsOr, prefetchItems } from "../state/itemLoad.ts";

import { safePrecision } from "../engine/homeDefaults.ts";

/** An echo cell: the Giac text that would be evaluated. */
function echo(display: string): HomeResult {
  return { ok: true, display, path: "exact", approximate: false, exactMs: 0, totalMs: 0, ...safePrecision(display) };
}

export class FakeCalc implements Calc {
  private readonly delayMs: number;
  private readonly waiting = new Set<(e: Error) => void>();
  private readonly readyMs: number;
  /** delayMs: each answer; readyMs: the engine's start (R133's test holds "ready" back to see what is drawn before it). */
  constructor(delayMs = 0, readyMs = 0) {
    this.delayMs = delayMs;
    this.readyMs = readyMs;
  }
  ready(): Promise<{ safeStart?: { skipped: number } } | void> {
    return this.readyMs > 0 ? new Promise((resolve) => setTimeout(resolve, this.readyMs)) : Promise.resolve();
  }
  private run<T>(v: T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.waiting.add(reject);
      setTimeout(() => {
        this.waiting.delete(reject);
        resolve(v);
      }, this.delayMs);
    });
  }
  home(giac: string): Promise<HomeOutcome> {
    return this.run({ ok: true, display: giac, approximate: false, ...safePrecision(giac) });
  }
  cas(giac: string): Promise<CasOutcome> {
    return this.run({ ok: true, text: giac, latex: giac, facts: { exact: false, reliableDigits: null } });
  }
  /** Echoes each guess back as the "root", so UI tests see what was sent. */
  solve(req: SolveRequest): Promise<SolveOutcome> {
    const roots =
      req.kind === "poly"
        ? [{ result: echo(req.equation) }]
        : req.unknowns.map((name, i) => ({ name, result: echo(req.guesses[i] ?? "") }));
    return this.run({ ok: true, roots, method: "none", info: [{ code: "note", args: { text: "fake engine" } }], warn: false, ms: 0 });
  }
  unknowns(equations: string[]): Promise<string[]> {
    const names = equations.join(" ").match(/\b[A-Za-z]\b/g) ?? [];
    return this.run([...new Set(names)].filter((n) => n !== "e" && n !== "i"));
  }
  analyze(): Promise<AnalysisResult> {
    return this.run({ ok: false, warn: false, info: [{ code: "note", args: { text: "fake engine" } }], method: "none", error: "engine", ms: 0 });
  }
  table(req: TableRequest): Promise<HomeResult[][]> {
    return this.run(req.xs.map((x) => req.fns.map((f) => echo(`${f}|${req.variable ?? "x"}=${x}`))));
  }
  /** The fake engine has no unit factors. */
  units(): Promise<Quantity | UnitError> {
    return this.run({ error: "engine", detail: "fake engine" });
  }
  unitDims(): Promise<UnitDims> {
    return this.run({ error: "unit", why: { error: "engine", detail: "fake engine" } });
  }
  /** The fake engine keeps no definitions. */
  names(): Promise<UserName[]> {
    return Promise.resolve([]);
  }
  /** G394: as the engine's (state/nameStore.ts); with no Giac every name is free. */
  allocate(display: string, earlier?: readonly NamePair[]): Promise<Allocation> {
    return itemsOr(prefetchItems()).then((m) => m.allocateName(this, display, earlier));
  }
  /** As the real engine's, which ends its worker: every waiting call stops, not only the latest. */
  cancel(): Promise<void> {
    for (const reject of this.waiting) reject(new CalcCancelled());
    this.waiting.clear();
    return Promise.resolve();
  }
}
