// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDirection, checkImportDirection, ENGINE_EXCEPTIONS, importsOf, MAIN_UNIT_IMPORTS, readSources, startReach, valueCycles } from "./import-rules.ts";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const exceptionSources = (): Record<string, string> =>
  Object.fromEntries([...new Set(Object.keys(ENGINE_EXCEPTIONS).flatMap((k) => k.split(" -> ")))].map((f) => [f, ""]));
/** Fixture sources holding every named exception's edge (so none reads as stale), plus `extra`. */
function tree(extra: Record<string, string>): Record<string, string> {
  const s = exceptionSources();
  for (const k of [...Object.keys(ENGINE_EXCEPTIONS), ...Object.keys(MAIN_UNIT_IMPORTS)]) {
    const [from, to] = k.split(" -> ") as [string, string];
    const rel = posix.relative(posix.dirname(from), to);
    s[from] = `${s[from] ?? ""}import { x } from "${rel.startsWith(".") ? rel : `./${rel}`}";\n`;
    s[to] ??= "";
  }
  for (const [k, v] of Object.entries(extra)) s[k] = k === "src/main.ts" ? v : `${s[k] ?? ""}${v}`;
  return { "src/main.ts": "", ...s };
}

describe("importsOf (G147)", () => {
  it("reads imports, re-exports, bare imports and type imports, not dynamic ones or comments", () => {
    const src = [
      'import { a } from "./a.ts";',
      'import type { B } from "./b.ts";',
      'export * from "./c.ts";',
      'export { d } from "./d.ts";',
      'import "./e.ts";',
      "import {",
      "  f,",
      '} from "./f.ts";',
      'const g = import("./g.ts");',
      ' * import { h } from "./h.ts";',
      '// import { i } from "./i.ts";',
    ].join("\n");
    expect(importsOf(src).map((i) => [i.spec, i.type, i.line])).toEqual([
      ["./a.ts", false, 1],
      ["./b.ts", true, 2],
      ["./c.ts", false, 3],
      ["./d.ts", false, 4],
      ["./f.ts", false, 6],
      ["./e.ts", false, 5],
    ]);
  });
});

describe("startReach (G147)", () => {
  it("follows static value imports, not type imports or import()", () => {
    const s = { "src/main.ts": 'import "./a.ts"; import type { T } from "./t.ts"; const l = import("./lazy.ts");', "src/a.ts": 'import { z } from "./sub/z.ts";', "src/sub/z.ts": "", "src/t.ts": "", "src/lazy.ts": "" };
    expect([...startReach(s)].sort()).toEqual(["src/a.ts", "src/main.ts", "src/sub/z.ts"]);
  });
});

describe("the import direction (G147)", () => {
  it("passes a clean tree", () => expect(checkDirection(tree({})).failures).toEqual([]));
  it("fails when the start chunk reaches a worker-side engine module", () => {
    const v = checkDirection(tree({ "src/main.ts": 'import "./calc/engine.ts";', "src/calc/engine.ts": 'import { defaultHomeSettings } from "../engine/homeEval.ts";', "src/engine/homeEval.ts": "" }));
    expect(v.ok).toBe(false);
    expect(v.failures[0]).toMatch(/src\/calc\/engine\.ts:1: the start chunk reaches src\/engine\/homeEval\.ts/);
  });
  it("lets the start chunk reach the allowed engine modules and a lazy chunk reach any", () => {
    const v = checkDirection(tree({ "src/main.ts": 'import "./calc/engine.ts";', "src/calc/engine.ts": 'import { w } from "../engine/workerEngine.ts"; import("../engine/homeEval.ts"); import type { H } from "../engine/homeEval.ts";', "src/engine/workerEngine.ts": "", "src/engine/homeEval.ts": "" }));
    expect(v.failures).toEqual([]);
  });
  it("fails when a file the start chunk reaches inside engine/ imports a worker-side module", () => {
    const v = checkDirection(tree({ "src/main.ts": 'import "./engine/workerEngine.ts";', "src/engine/workerEngine.ts": 'import { n } from "./numeric.ts";', "src/engine/numeric.ts": "" }));
    expect(v.failures.some((f) => f.includes("src/engine/workerEngine.ts:") && f.includes("numeric.ts"))).toBe(true);
  });
  it.each(["views", "state", "keyboard", "entry", "apps", "render", "input", "sync", "budget", "sets", "clipboard", "calc", "find", "theme", "about", "zz"])("fails when engine/ imports from %s/", (dir) => {
    const v = checkDirection(tree({ "src/engine/host.ts": `import { a } from "../${dir}/a.ts";`, [`src/${dir}/a.ts`]: "" }));
    expect(v.failures.some((f) => f.includes("src/engine/host.ts:") && f.includes(`src/${dir}/a.ts`))).toBe(true);
  });
  it("G407: an import from i18n/ fails unless it is a named exception, and so does one from a top-level file of src/", () => {
    const v = checkDirection(tree({ "src/engine/library.ts": 'import { a } from "../i18n/enOther.ts";', "src/i18n/enOther.ts": "", "src/engine/rootAtHome.ts": 'import { m } from "../marks.ts";', "src/marks.ts": "" }));
    expect(v.failures.some((f) => f.includes("src/engine/library.ts:") && f.includes("src/i18n/enOther.ts"))).toBe(true);
    expect(v.failures.some((f) => f.includes("src/engine/rootAtHome.ts:") && f.includes("src/marks.ts"))).toBe(true);
  });
  it("counts a type-only import from a forbidden folder", () => {
    const v = checkDirection(tree({ "src/engine/host.ts": 'import type { A } from "../state/a.ts";', "src/state/a.ts": "" }));
    expect(v.ok).toBe(false);
  });
  it("lets input/ and state/ import from engine/ (the allowed direction) and engine tests import anything", () => {
    const v = checkDirection(tree({ "src/input/p.ts": 'import { a } from "../engine/angles.ts";', "src/engine/angles.ts": "", "src/engine/x.test.ts": 'import { a } from "../input/p.ts";' }));
    expect(v.failures).toEqual([]);
  });
  it("fails on a named exception nothing uses any more", () => {
    const s = tree({});
    s["src/engine/host.ts"] = "";
    const v = checkDirection(s);
    expect(v.failures.some((f) => f.includes("ENGINE_EXCEPTIONS") && f.includes("host.ts -> src/units/"))).toBe(true);
  });
});

describe("the main-thread side holds no worker evaluator (G163)", () => {
  const workerSide = ["homeEval", "numeric", "host", "converge", "decisions"];
  it.each(workerSide)("fails when a unit-view file (result.ts) or a view imports engine/%s", (m) => {
    for (const from of ["src/units/result.ts", "src/units/row.ts", "src/views/V.svelte", "src/state/s.ts", "src/apps/a.ts"]) {
      const v = checkDirection(tree({ [from]: `import { x } from "../engine/${m}.ts";`, [`src/engine/${m}.ts`]: "" }));
      expect(v.failures.some((f) => f.includes(`${from}:`) && f.includes(`src/engine/${m}.ts`))).toBe(true);
    }
  });
  it("lets the unit evaluator and its worker-side files import them", () => {
    const extra: Record<string, string> = { "src/engine/homeEval.ts": "", "src/engine/numeric.ts": "" };
    for (const f of ["evaluate", "build", "dims", "types", "uncertainty"]) extra[`src/units/${f}.ts`] = 'import { x } from "../engine/homeEval.ts"; import { y } from "../engine/numeric.ts";';
    expect(checkDirection(tree(extra)).failures.filter((f) => f.startsWith("src/units/"))).toEqual([]);
  });
  it("fails on a unit file that reaches the evaluator through a relative sibling name too (units/ -> engine/homeEval.ts)", () => {
    const v = checkDirection(tree({ "src/units/open.ts": 'import { x } from "../engine/homeEval.ts";', "src/engine/homeEval.ts": "" }));
    expect(v.ok).toBe(false);
  });
  it("follows value imports transitively and reports the chain (units/row.ts -> engine/constUnc.ts -> engine/homeEval.ts)", () => {
    const v = checkDirection(tree({ "src/units/row.ts": 'import { c } from "../engine/constUnc.ts";', "src/engine/constUnc.ts": 'import { h } from "./homeEval.ts";', "src/engine/homeEval.ts": "" }));
    expect(v.ok).toBe(false);
    expect(v.failures).toHaveLength(1);
    expect(v.failures[0]).toContain("src/units/row.ts:1: src/units/row.ts -> src/engine/constUnc.ts -> src/engine/homeEval.ts");
  });
  it("lets the same two-step tree pass when the second import is type-only, or the first is", () => {
    const second = checkDirection(tree({ "src/units/row.ts": 'import { c } from "../engine/constUnc.ts";', "src/engine/constUnc.ts": 'import type { h } from "./homeEval.ts";', "src/engine/homeEval.ts": "" }));
    expect(second.failures).toEqual([]);
    const first = checkDirection(tree({ "src/units/row.ts": 'import type { c } from "../engine/constUnc.ts";', "src/engine/constUnc.ts": 'import { h } from "./homeEval.ts";', "src/engine/homeEval.ts": "" }));
    expect(first.failures).toEqual([]);
  });
  it("walks through the unit worker's own files too (a view -> units/build.ts -> engine/numeric.ts)", () => {
    const v = checkDirection(tree({ "src/views/V.svelte": 'import { b } from "../units/build.ts";', "src/units/build.ts": 'import { n } from "../engine/numeric.ts";', "src/engine/numeric.ts": "" }));
    expect(v.failures.some((f) => f.includes("src/views/V.svelte -> src/units/build.ts -> src/engine/numeric.ts"))).toBe(true);
  });
  it.each(["clipboard", "budget", "sets", "sync", "calc", "find", "zz"])("G407: fails when a file of the new folder %s/ reaches engine/homeEval.ts, directly or through a module", (dir) => {
    const direct = checkDirection(tree({ [`src/${dir}/a.ts`]: 'import { x } from "../engine/homeEval.ts";', "src/engine/homeEval.ts": "" }));
    expect(direct.failures.some((f) => f.includes(`src/${dir}/a.ts:1:`) && f.includes("src/engine/homeEval.ts"))).toBe(true);
    const chain = checkDirection(tree({ [`src/${dir}/a.ts`]: 'import { x } from "./b.ts";', [`src/${dir}/b.ts`]: 'import { y } from "../engine/numeric.ts";', "src/engine/numeric.ts": "" }));
    expect(chain.failures.some((f) => f.includes(`src/${dir}/a.ts -> src/${dir}/b.ts -> src/engine/numeric.ts`))).toBe(true);
  });
  it("G407: sets/closed.ts's import of units/build.ts passes as a named exception, any other folder's import of a unit worker file fails until named", () => {
    expect(MAIN_UNIT_IMPORTS["src/sets/closed.ts -> src/units/build.ts"]).toMatch(/\S/);
    expect(checkDirection(tree({})).failures).toEqual([]);
    const v = checkDirection(tree({ "src/zz/a.ts": 'import { b } from "../units/build.ts";\nimport type { T } from "../units/types.ts";', "src/units/build.ts": "", "src/units/types.ts": "" }));
    expect(v.failures).toHaveLength(1);
    expect(v.failures[0]).toContain("src/zz/a.ts:1: imports src/units/build.ts");
  });
  it("G407: build.ts reaching the evaluator fails even where the import of build.ts is named (sets/closed.ts)", () => {
    const v = checkDirection(tree({ "src/units/build.ts": 'import { n } from "../engine/numeric.ts";', "src/engine/numeric.ts": "" }));
    expect(v.failures.some((f) => f.includes("src/sets/closed.ts:") && f.includes("src/units/build.ts -> src/engine/numeric.ts"))).toBe(true);
  });
  it("G407: a named main-thread exception nothing uses fails", () => {
    const s = tree({});
    s["src/sets/closed.ts"] = "";
    expect(checkDirection(s).failures.some((f) => f.includes("MAIN_UNIT_IMPORTS") && f.includes("src/sets/closed.ts -> src/units/build.ts"))).toBe(true);
  });
  it("lets the unit view import the pure modules (precisionFacts.ts, exactLiterals.ts)", () => {
    const v = checkDirection(tree({ "src/units/result.ts": 'import { precisionFacts } from "../engine/precisionFacts.ts"; import { toExactLiterals } from "../engine/exactLiterals.ts";', "src/engine/precisionFacts.ts": "", "src/engine/exactLiterals.ts": "" }));
    expect(v.failures).toEqual([]);
  });
});

describe("no cycle of value imports (R979)", () => {
  it("finds a two-file cycle through a re-export, and a longer one, each once", () => {
    const s = {
      "src/apps/rows.ts": 'import { Sheet } from "../views/sheet.ts";',
      "src/views/sheet.ts": 'export { rows } from "../apps/rows.ts";',
      "src/a.ts": 'import "./b.ts";',
      "src/b.ts": 'import { c } from "./c.ts";',
      "src/c.ts": 'import { a } from "./a.ts";\nimport { d } from "./d.ts";',
      "src/d.ts": "",
    };
    expect(valueCycles(s)).toEqual([["src/a.ts", "src/b.ts", "src/c.ts"], ["src/apps/rows.ts", "src/views/sheet.ts"]]);
    const v = checkDirection(tree(s));
    expect(v.failures.filter((f) => f.includes("cycle"))).toHaveLength(2);
    expect(v.failures).toContain("src/apps/rows.ts <-> src/views/sheet.ts: a cycle of static value imports (R979): break it with a type-only import, an import(), or a function passed in");
  });
  it("lets a type-only import, an import() or a test close the loop", () => {
    const s = {
      "src/apps/rows.ts": 'import type { Sheet } from "../views/sheet.ts";',
      "src/views/sheet.ts": 'export { rows } from "../apps/rows.ts";\nconst l = import("./lazy.ts");',
      "src/views/lazy.ts": 'import { s } from "./sheet.ts";',
      "src/views/sheet.test.ts": 'import { s } from "./sheet.ts";',
      "src/views/x.ts": 'import { t } from "./sheet.test.ts";',
    };
    expect(valueCycles(s)).toEqual([]);
  });
  it("finds none in app/src (the probes' last one was apps/shellSheets.ts <-> views/sheet.svelte.ts)", () => expect(valueCycles(readSources(app))).toEqual([]));
});

describe("one plain-object guard (R1000)", () => {
  it("fails on a local copy outside state/guards.ts, in any order and name, not on an inline test", () => {
    const copy = 'const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);\n';
    const v = checkDirection(tree({
      "src/state/guards.ts": copy,
      "src/views/a.ts": copy,
      "src/views/b.svelte": 'function f(v: unknown) {\n  return v !== null && typeof v === "object" && !Array.isArray(v);\n}',
      "src/views/c.ts": 'const k = (x: unknown) => typeof x === "object" && x !== null && !Array.isArray(x) ? x : {};\nconst o = (v: unknown) => typeof v === "object" && v !== null;',
    }));
    expect(v.failures.filter((f) => f.includes("R1000")).map((f) => f.split(": ")[0])).toEqual(["src/views/a.ts:1", "src/views/b.svelte:2"]);
  });
});

describe("gcd and pow10 are written once (G858)", () => {
  it("keeps intMath.ts out of the start chunk (the start does not grow), a lazy chunk may take it", () => {
    const base = { "src/engine/intMath.ts": "export const gcd = 1;", "src/views/lazy.ts": 'import { gcd } from "../engine/intMath.ts";' };
    const atStart = checkDirection(tree({ ...base, "src/main.ts": 'import "./keyboard/k.ts";', "src/keyboard/k.ts": 'import { gcd } from "../engine/intMath.ts";' }));
    expect(atStart.failures.join("\n")).toMatch(/src\/keyboard\/k\.ts:1: the start chunk reaches src\/engine\/intMath\.ts/);
    expect(checkDirection(tree({ ...base, "src/main.ts": "" })).failures).toEqual([]);
  });
  it("fails on a local gcd or pow10 outside src/engine/intMath.ts, whatever its form, not on a use or a longer name", () => {
    const v = checkDirection(tree({
      "src/engine/intMath.ts": "export const gcd = 1;\nexport function pow10() {}\n",
      "src/views/a.ts": "const gcd = (a: bigint, b: bigint): bigint => a;\n",
      "src/units/b.ts": "const x = 1;\nfunction pow10(k: number) { return k; }\n",
      "src/input/c.ts": "function f() {\n  const gcd = (a: number, b: number): number => a;\n}\n",
      "src/views/d.ts": "const lcm = gcd(1, 2), gcdOf = 3, pow10s = pow10(2);\n",
    }));
    expect(v.failures.filter((f) => f.includes("G858")).map((f) => f.split(": ")[0])).toEqual(["src/input/c.ts:2", "src/units/b.ts:2", "src/views/a.ts:1"]);
  });
});

describe("the real tree (G147)", () => {
  it("holds the direction, every exception named", () => {
    const v = checkImportDirection(app);
    expect(v.failures).toEqual([]);
  });
});

describe("the engine README (G147)", () => {
  it("names every non-test module of src/engine", () => {
    const readme = readFileSync(resolve(app, "src/engine/README.md"), "utf8");
    const missing = readdirSync(resolve(app, "src/engine")).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f) && !readme.includes(`\`${f}\``));
    expect(missing).toEqual([]);
  });
});
