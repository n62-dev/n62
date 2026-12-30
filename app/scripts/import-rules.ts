// SPDX-License-Identifier: GPL-3.0-or-later
// G147: the import direction between the main thread and the engine, checked by the gate's `rules` stage, and R979's import cycles. The rules:
//  1. What the start chunk reaches (static value imports from src/main.ts) may import from src/engine/ only START_ENGINE
//     (small, UI-free modules): the worker side (homeEval, host, numeric, ...) loads in the Worker, not at start (G30's
//     start-chunk overrun came from the entry holding homeEval's graph).
//  2. G407: a file in src/engine/ imports only from src/engine/, and from outside it only what ENGINE_EXCEPTIONS names (the
//     i18n tables and the unit evaluator the worker runs). Every folder, a new one too, is outside: `x/` -> `engine/` is the
//     only direction.
//  3. G163, G407: the main-thread side holds no worker evaluator. No file in any folder of src/ but engine/ and the unit
//     worker's own files (UNIT_WORKER_FILES) reaches engine/homeEval, numeric, host, converge or decisions (WORKER_ENGINE)
//     by a chain of static value imports (type-only imports are erased): the unit view's chunks would carry the whole
//     evaluator's graph (docs/04 8.2: views see `Calc`; 8.1: format.ts is pure). A folder outside units/ and engine/ imports
//     a UNIT_WORKER_FILES member (units/build.ts, uncertainty.ts, ...: they sit on the main thread by design, but one more
//     import in them carries the evaluator into a lazy chunk) only where MAIN_UNIT_IMPORTS names it, with its reason.
//  4. R979: no cycle of static value imports in src/ (a strongly connected set of two files or more; type-only imports are
//     erased, import() is lazy): the probes of review-1109/1114 found the last one, apps/shellSheets.ts <-> views/sheet.svelte.ts.
//  5. R1000: the plain-object guard is written once, src/state/guards.ts's isObject (R267; six copies had come back).
//  6. G858: gcd and pow10 are written once, src/engine/intMath.ts (seven gcd and three pow10 had been copied, two of the gcd
//     differing for a negative argument).
// Imports are read from the source text (import/export ... from, and bare `import "x"`); `import()` is lazy and not
// counted for rule 1. Tests (*.test.ts) are not checked.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative } from "node:path";

export interface Import {
  spec: string;
  /** `import type` / `export type`: erased, so no weight for the start chunk, but still a direction. */
  type: boolean;
  line: number;
}

/** The static imports and re-exports of a source text. Comments at a line's start (`*`, `//`) are never matched. */
export function importsOf(source: string): Import[] {
  const out: Import[] = [];
  const lineAt = (i: number): number => source.slice(0, i).split("\n").length;
  for (const m of source.matchAll(/^[ \t]*(?:import|export)\s+(type\s+)?[^'";]*?\s*from\s*["']([^"']+)["']/gm)) out.push({ spec: m[2]!, type: m[1] !== undefined, line: lineAt(m.index ?? 0) });
  for (const m of source.matchAll(/^[ \t]*import\s*["']([^"']+)["']/gm)) out.push({ spec: m[1]!, type: false, line: lineAt(m.index ?? 0) });
  return out;
}

/** Rule 1: the engine modules the start chunk may import (value imports). Types and helpers with no further imports of
 *  their own into the worker side: types.ts, defs.ts, giacPrintStart.ts (giacPrint.ts's part the start reads,
 *  Giac text, no imports; R264: giacPrint.ts itself is the lazy parts'), workerEngine.ts and protocol.ts (the main-thread
 *  client), homeDefaults.ts (Home's defaults, R103), pasdeg.ts (the degree factor's name, R103), standIns.ts (the letters'
 *  names), nameRegistryStart.ts (the name registry's part render/home.ts draws with, G393) and trust.ts (the facts'
 *  constructors, G502: workerEngine.ts and homeDefaults.ts build a placeholder's facts with them). */
export const START_ENGINE: ReadonlySet<string> = new Set(["types", "defs", "giacPrintStart", "workerEngine", "protocol", "homeDefaults", "pasdeg", "standIns", "nameRegistryStart", "trust"].map((n) => `src/engine/${n}.ts`));

/** Rule 2's named exceptions: "<file> -> <module>" and why. Every other import from outside src/engine/ fails. An exception
 *  nothing uses fails the check ("now passing"). */
export const ENGINE_EXCEPTIONS: Readonly<Record<string, string>> = {
  "src/engine/types.ts -> src/units/types.ts": "the unit job and quantity types (type-only): the unit view's types are the units folder's own",
  "src/engine/protocol.ts -> src/units/types.ts": "likewise (type-only)",
  "src/engine/workerEngine.ts -> src/units/types.ts": "likewise (type-only)",
  "src/engine/host.ts -> src/units/types.ts": "likewise (type-only)",
  "src/engine/host.ts -> src/units/evaluate.ts": "the unit evaluator runs in the Giac worker beside Home (P15, docs/04 4.2) and imports engine/homeEval.ts and numeric.ts back; moving it into engine/ is a package of its own (G147 'Not done')",
  "src/engine/stateRead.ts -> src/units/evaluate.ts": "reads UNIT_DEFINITIONS: the same unit evaluator (see host.ts above)",
  "src/engine/host.ts -> src/units/equation.ts": "G388: an equation's verdict, the same unit evaluator's (units/equation.ts runs unitEval on each side; see host.ts above)",
  ...Object.fromEntries(
    [
      ["assumeWords", "enEngine"],
      ["casSteps", "enEngine"],
      ["homeEval", "enEngine"],
      ["host", "enEngine"],
      ["host", "enParser"],
      ["library", "enParser"],
      ["listIndex", "enEngine"],
      ["nameRegistry", "enParser"],
      ["rootAtHome", "enEngine"],
      ["workerEngine", "enEngine"],
    ].map(([f, t]) => [`src/engine/${f}.ts -> src/i18n/${t}.ts`, "G407: the words of a refusal or a name come from the i18n table (the words are N62's own, not Giac's; nameRegistry's is type-only)"]),
  ),
};

/** Rule 3: the engine modules that run in the Giac worker (the evaluator and its decision code). */
export const WORKER_ENGINE: ReadonlySet<string> = new Set(["homeEval", "numeric", "host", "converge", "decisions"].map((n) => `src/engine/${n}.ts`));

/** Rule 3: the files of src/units/ that run in the worker beside Home (units/evaluate.ts and what it builds on) and may import them. */
export const UNIT_WORKER_FILES: ReadonlySet<string> = new Set(["evaluate", "equation", "build", "dims", "types", "uncertainty"].map((n) => `src/units/${n}.ts`));

/** Rule 3: a main-thread file: in a folder of src/ other than engine/, and not one of the unit worker's own files. */
const isMainThread = (f: string): boolean => /^src\/[^/]+\//.test(f) && !f.startsWith("src/engine/") && !UNIT_WORKER_FILES.has(f);

/** Rule 3's named exceptions: a value import of a UNIT_WORKER_FILES member from a folder outside units/ and engine/
 *  ("<file> -> <module>"), and why. A new one fails until it is named here. One nothing uses fails ("now passing"). */
export const MAIN_UNIT_IMPORTS: Readonly<Record<string, string>> = {
  "src/sets/closed.ts -> src/units/build.ts": "G407: a closed set's unit slot is built with units/build.ts's pure builders on the main thread, by design; build.ts imports no WORKER_ENGINE module, and rule 3's chain walk keeps it so",
  "src/sets/closed.ts -> src/units/types.ts": "G407: the unit slot's types, no code",
  "src/clipboard/pasteUnit.ts -> src/units/build.ts": "G407: a pasted unit row is read with units/build.ts's pure parts",
  "src/apps/function/stored.ts -> src/units/uncertainty.ts": "G407: the stored value's σ is read with units/uncertainty.ts's pure parts",
  "src/budget/model.ts -> src/units/uncertainty.ts": "G407: the budget's rows keep σ with units/uncertainty.ts's pure parts",
  "src/budget/rows.ts -> src/units/uncertainty.ts": "G407: likewise",
  "src/views/helpCard.ts -> src/units/dims.ts": "G407: a unit's dimension for the help card (pure)",
  "src/views/uncSheet.ts -> src/units/uncertainty.ts": "G407: the σ sheet reads units/uncertainty.ts's pure parts",
  "src/state/storeRow.ts -> src/units/uncertainty.ts": "G932: a Units store row forms its σ texts as the unit view does, with units/uncertainty.ts's pure parts",
  "src/apps/solve/withUnits.ts -> src/units/build.ts": "R521: a Solve row's dimension (slotDim, the chip's unit) with build.ts's pure parts, on the main thread as G500's solveJob.ts",
  "src/apps/solve/withUnits.ts -> src/units/dims.ts": "R521: an answer's SI slot (siSlot) with dims.ts's pure parts",
};

/** Rule 3: from main-thread file `from`, the shortest chain of static value imports (type-only imports are erased, as in
 *  startReach) to each WORKER_ENGINE module it reaches, with the line of `from`'s own first import on the chain. The walk
 *  goes through every file, the unit worker's own too: a chunk that imports them carries their graph. */
function workerChains(sources: Sources, from: string): { path: string[]; line: number }[] {
  const parent = new Map<string, { via: string; line: number }>();
  const queue = [from];
  const seen = new Set([from]);
  const out: { path: string[]; line: number }[] = [];
  while (queue.length > 0) {
    const f = queue.shift()!;
    for (const i of importsOf(sources[f]!)) {
      if (i.type) continue;
      const to = resolveImport(sources, f, i.spec);
      if (to === null || seen.has(to)) continue;
      seen.add(to);
      parent.set(to, { via: f, line: i.line });
      if (WORKER_ENGINE.has(to)) {
        const path = [to];
        for (let p = parent.get(to)!; ; p = parent.get(p.via)!) {
          path.unshift(p.via);
          if (p.via === from) break;
        }
        out.push({ path, line: parent.get(path[1]!)!.line });
      } else if (!isTest(to)) queue.push(to);
    }
  }
  return out;
}

/** Source files (relative to app/, forward slashes) -> text: the .ts and .svelte files of src/. */
export type Sources = Readonly<Record<string, string>>;

const isTest = (p: string): boolean => /\.(test|spec)\.ts$/.test(p);

/** `spec` imported from `from`, as a key of `sources`, or null when it is not a relative import of a file we hold. */
function resolveImport(sources: Sources, from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const p = posix.normalize(posix.join(posix.dirname(from), spec));
  for (const c of [p, `${p}.ts`, `${p}/index.ts`]) if (Object.hasOwn(sources, c)) return c;
  return null;
}

/** The files the start chunk loads: src/main.ts and everything it imports by a static value import, transitively. */
export function startReach(sources: Sources, entry = "src/main.ts"): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length > 0) {
    const f = stack.pop()!;
    if (seen.has(f) || !Object.hasOwn(sources, f)) continue;
    seen.add(f);
    for (const i of importsOf(sources[f]!)) {
      if (i.type) continue;
      const to = resolveImport(sources, f, i.spec);
      if (to !== null) stack.push(to);
    }
  }
  return seen;
}

/** Rule 4: the cycles of static value imports among the non-test files of `sources` (Tarjan's strongly connected sets of two
 *  files or more, iterative), each sorted, in file order. */
export function valueCycles(sources: Sources): string[][] {
  const files = Object.keys(sources).filter((f) => !isTest(f)).sort();
  const next = new Map(files.map((f) => [f, importsOf(sources[f]!).flatMap((i) => (i.type ? [] : [resolveImport(sources, f, i.spec)])).filter((to): to is string => to !== null && !isTest(to))]));
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const on = new Set<string>();
  const out: string[][] = [];
  for (const root of files) {
    if (index.has(root)) continue;
    const work: { f: string; i: number }[] = [{ f: root, i: 0 }];
    index.set(root, index.size);
    low.set(root, index.get(root)!);
    stack.push(root);
    on.add(root);
    while (work.length > 0) {
      const top = work.at(-1)!;
      const to = next.get(top.f)![top.i++];
      if (to !== undefined) {
        if (!index.has(to)) {
          index.set(to, index.size);
          low.set(to, index.get(to)!);
          stack.push(to);
          on.add(to);
          work.push({ f: to, i: 0 });
        } else if (on.has(to)) low.set(top.f, Math.min(low.get(top.f)!, index.get(to)!));
        continue;
      }
      work.pop();
      const up = work.at(-1);
      if (up) low.set(up.f, Math.min(low.get(up.f)!, low.get(top.f)!));
      if (low.get(top.f) !== index.get(top.f)) continue;
      const set: string[] = [];
      for (let w = ""; w !== top.f; ) {
        w = stack.pop()!;
        on.delete(w);
        set.push(w);
      }
      if (set.length > 1) out.push(set.sort());
    }
  }
  return out.sort((a, b) => a[0]!.localeCompare(b[0]!));
}

/** Rule 5: the one file that may hold the plain-object guard. */
const GUARD_HOME = "src/state/guards.ts";
const CONJUNCT = String.raw`(?:typeof \w+ === "object"|\w+ !== null|!Array\.isArray\(\w+\))`;
/** A function body that is the guard: its three tests and nothing else (a longer test or a ?: written inline is no copy). */
const GUARD_BODY = new RegExp(String.raw`(?:=>|\breturn)\s*(${CONJUNCT}(?:\s*&&\s*${CONJUNCT}){2})\s*(?=[;,)}])`, "g");

/** Rule 5: "file:line" of every copy of the guard outside GUARD_HOME: the three tests, in any order, of one name. */
export function guardCopies(sources: Sources): string[] {
  const out: string[] = [];
  for (const f of Object.keys(sources).sort()) {
    if (f === GUARD_HOME || isTest(f)) continue;
    const s = sources[f]!;
    for (const m of s.matchAll(GUARD_BODY)) {
      const tests = m[1]!.split("&&").map((x) => x.trim());
      const names = new Set(tests.map((x) => x.match(/^typeof (\w+)|^(\w+) !==|\((\w+)\)$/)!.slice(1).find(Boolean)));
      const kinds = new Set(tests.map((x) => x[0] === "t" ? "typeof" : x[0] === "!" ? "array" : "null"));
      if (names.size === 1 && kinds.size === 3) out.push(`${f}:${s.slice(0, m.index).split("\n").length}`);
    }
  }
  return out;
}

/** Rule 6: the one file that may define gcd and pow10. */
const NUM_HOME = "src/engine/intMath.ts";
const NUM_COPY = /(?:\b(?:const|let|var)\s+|\bfunction\s+)(gcd|pow10)\b/g;

/** Rule 6: "file:line name" of every definition of gcd or pow10 outside NUM_HOME (a const, let, var or function of that name). */
export function numCopies(sources: Sources): string[] {
  const out: string[] = [];
  for (const f of Object.keys(sources).sort()) {
    if (f === NUM_HOME || isTest(f)) continue;
    const s = sources[f]!;
    for (const m of s.matchAll(NUM_COPY)) out.push(`${f}:${s.slice(0, m.index).split("\n").length} ${m[1]}`);
  }
  return out;
}

export interface Verdict {
  ok: boolean;
  detail: string;
  failures: string[];
}

/** The six rules over `sources`. */
export function checkDirection(sources: Sources, entry = "src/main.ts"): Verdict {
  const failures: string[] = [];
  const used = new Set<string>();
  const usedUnit = new Set<string>();
  const reach = startReach(sources, entry);
  for (const f of [...reach].sort()) {
    for (const i of importsOf(sources[f]!)) {
      if (i.type) continue;
      const to = resolveImport(sources, f, i.spec);
      if (to !== null && to.startsWith("src/engine/") && !START_ENGINE.has(to) && !isTest(to)) {
        failures.push(`${f}:${i.line}: the start chunk reaches ${to}, which is worker-side (allowed from src/engine/: ${[...START_ENGINE].map((p) => p.replace("src/engine/", "")).join(", ")}); import it with import(), or move what is needed into an allowed module`);
      }
    }
  }
  for (const f of Object.keys(sources).sort()) {
    if (!f.startsWith("src/engine/") || isTest(f)) continue;
    for (const i of importsOf(sources[f]!)) {
      const to = resolveImport(sources, f, i.spec);
      if (to === null || to.startsWith("src/engine/")) continue;
      const key = `${f} -> ${to}`;
      if (Object.hasOwn(ENGINE_EXCEPTIONS, key)) used.add(key);
      else failures.push(`${f}:${i.line}: src/engine/ imports ${to}: the direction is ${to.match(/^src\/([^/]+)\//)?.[1] ?? "src"}/ -> engine/ only (move what the engine needs into src/engine/, or pass it in; ENGINE_EXCEPTIONS names the few that stay)`);
    }
  }
  for (const f of Object.keys(sources).sort()) {
    if (isTest(f) || !isMainThread(f)) continue;
    for (const chain of workerChains(sources, f)) failures.push(`${f}:${chain.line}: ${chain.path.join(" -> ")}: reaches ${chain.path.at(-1)}, the worker's evaluator, by value imports (the main thread loads none of it; move what is needed into a pure module such as src/engine/format.ts or exactLiterals.ts)`);
    if (f.startsWith("src/units/")) continue;
    for (const i of importsOf(sources[f]!)) {
      const to = i.type ? null : resolveImport(sources, f, i.spec);
      if (to === null || !UNIT_WORKER_FILES.has(to)) continue;
      const key = `${f} -> ${to}`;
      if (Object.hasOwn(MAIN_UNIT_IMPORTS, key)) usedUnit.add(key);
      else failures.push(`${f}:${i.line}: imports ${to}, one of the unit worker's files (UNIT_WORKER_FILES): name it in MAIN_UNIT_IMPORTS with its reason (import-rules.ts), or import a pure module`);
    }
  }
  for (const set of valueCycles(sources)) failures.push(`${set.join(" <-> ")}: a cycle of static value imports (R979): break it with a type-only import, an import(), or a function passed in`);
  for (const at of guardCopies(sources)) failures.push(`${at}: a copy of the plain-object guard (R1000): import isObject from ${GUARD_HOME}`);
  for (const at of numCopies(sources)) failures.push(`${at.replace(" ", ": a copy of ")} (G858): import it from ${NUM_HOME}`);
  for (const key of Object.keys(ENGINE_EXCEPTIONS)) if (!used.has(key)) failures.push(`ENGINE_EXCEPTIONS lists "${key}", which nothing uses any more: remove it (import-rules.ts)`);
  for (const key of Object.keys(MAIN_UNIT_IMPORTS)) if (!usedUnit.has(key)) failures.push(`MAIN_UNIT_IMPORTS lists "${key}", which nothing uses any more: remove it (import-rules.ts)`);
  const note = `${reach.size} files reached from start, ${Object.keys(ENGINE_EXCEPTIONS).length + Object.keys(MAIN_UNIT_IMPORTS).length} named exceptions`;
  return failures.length > 0 ? { ok: false, detail: `${failures.length} failed: ${failures.slice(0, 3).join("; ")}`, failures } : { ok: true, detail: `import direction holds (${note})`, failures };
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|svelte)$/.test(name) && !isTest(name)) out.push(p);
  }
  return out;
}

/** The sources of app/src (tests left out), keyed by path relative to `app`. */
export function readSources(app: string): Sources {
  const out: Record<string, string> = {};
  for (const f of walk(join(app, "src"))) out[relative(app, f).split("\\").join("/")] = readFileSync(f, "utf8");
  return out;
}

export const checkImportDirection = (app: string): Verdict => checkDirection(readSources(app));
