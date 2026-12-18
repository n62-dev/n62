// SPDX-License-Identifier: GPL-3.0-or-later
// G215: Copy as Python runs and agrees with n62 (scripts/pydiff.ts). n62's answers are the engine's at the run, Python's
// sympy's in tests/golden/.venv; no expected value is written here but the stage's own verdict. Without the venv's
// pinned packages these tests fail, as the stage does: they never skip on it.
import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { giacAvailable, nodeHost } from "../src/engine/nodeGiac.ts";
import { pasdegCommand } from "../src/engine/homeEval.ts";
import type { PyRow } from "../src/clipboard/python.ts";
import { decimalFromString, decimalToString } from "../src/engine/format.ts";
import { INSTALL_LINE, MIN_COMPARED, SIGMA_TOL, corrupt, indexState, judgeGroup, judgeSigma, n62Rows, probed, readGroups, venvPython, venvVersions, type Group, type GroupResult, type N62Row } from "./pydiff.ts";

const dir = join(resolve(fileURLToPath(import.meta.url), "../.."), "_out/pydiff-test");
const groups = readGroups();
const group = (id: string): Group => {
  const g = groups.find((x) => x.id === id);
  if (!g) throw new Error(`no group ${id} in pydiff-rows.yaml`);
  return g;
};
const py = venvPython();
// G876: the unit rows read the Find index (npm run index); without it (a fresh worktree) those cases skip, as queries.test.ts does,
// and fail with the same message under FIND_INDEX=required (the last case below). The venv check above never skips.
const { full: hasIndex, msg: indexMsg } = indexState();
async function judge(g: Group): Promise<GroupResult> {
  const host = await nodeHost();
  host.giac.eval(pasdegCommand("rad"));
  return judgeGroup(g, n62Rows(host, g.rows), py ?? "python-missing", dir);
}

describe("pydiff: the venv (G215)", () => {
  it("holds sympy, pint and uncertainties at the pinned versions", () => {
    const v = venvVersions(py);
    expect(v.ok ? "" : v.why).toBe("");
  });
  it("without a venv the stage says how to install it, never skips", () => {
    const v = venvVersions(null);
    expect(v.ok).toBe(false);
    expect(v.ok ? "" : v.why).toContain(INSTALL_LINE);
  });
});

describe("pydiff: the probes (no engine)", () => {
  const row = (input: string, o: Partial<PyRow> = {}): PyRow => ({ view: "home", input, ok: true, mark: "=", ...o });
  it("a probe follows each translated line and names its line in the file; a comment row has none", () => {
    const p = probed([row("2^3", { exact: "8" }), row("\\operatorname{median}\\left(1,2\\right)", { exact: "3/2" }), row("\\frac{1}{3}", { exact: "1/3" })]);
    const fileLines = p.file.split("\n");
    expect(p.probes.map((x) => [x.row, x.name, fileLines[x.fileLine - 1]])).toEqual([
      [0, "_1", "_1 = 2**3  # n62: = 8"],
      [2, "_3", "_3 = Rational(1, 3)  # n62: = 1/3"],
    ]);
    expect(p.comments).toEqual([1]);
    // the probed script is the file with the prelude and the probe lines added, nothing else
    const own = p.script.split("\n").filter((_, i) => (p.scriptLine[i] ?? 0) > 0);
    expect(`${own.join("\n")}\n`).toBe(p.file);
  });
});

describe("pydiff: σ against n62's (G217, no engine)", () => {
  // n62's σ 1.0 as given here; Python's σ the numbers below, 5 % and 7 % apart from it
  const n62 = (why?: string): N62Row => ({ line: { input: "", ok: true, ...(why ? { sigmaWhy: why } : {}) }, sigma: decimalFromString("1.0")! });
  it("passes within SIGMA_TOL, fails past it and names both", () => {
    const sig = { sigmas: 0, sigmaSkipped: 0 };
    expect(SIGMA_TOL).toBe(0.06);
    expect(judgeSigma("1.05", n62(), sig)).toBeUndefined();
    expect(judgeSigma("0.95", n62(), sig)).toBeUndefined();
    expect(judgeSigma("1.07", n62(), sig)).toBe("Python σ 1.07, n62 σ 1 (more than 6 % apart)");
    expect(sig).toEqual({ sigmas: 3, sigmaSkipped: 0 });
  });
  it("does not compare a row whose why is order2, jump or singular; a σ on one side only fails", () => {
    const sig = { sigmas: 0, sigmaSkipped: 0 };
    for (const w of ["order2", "jump", "singular"]) expect(judgeSigma("3", n62(w), sig)).toBeUndefined();
    expect(sig).toEqual({ sigmas: 0, sigmaSkipped: 3 });
    expect(judgeSigma(null, n62(), sig)).toBe("n62 gives σ, Python none");
    expect(judgeSigma("0.5", { line: { input: "", ok: true } }, sig)).toBe("Python gives σ 0.5, n62 none");
    expect(judgeSigma(null, { line: { input: "", ok: true } }, sig)).toBeUndefined();
  });
});

describe.skipIf(!giacAvailable())("pydiff: the row set against n62's engine (G215)", () => {
  it.skipIf(!hasIndex)("every row of every group: the file runs, each translated row agrees at 12 digits", { timeout: 120_000 }, async () => {
    let compared = 0;
    const problems: string[] = [];
    for (const g of groups) {
      const r = await judge(g);
      problems.push(...r.problems.map((p) => `${g.id}: ${p}`));
      compared += r.compared;
    }
    expect(problems).toEqual([]);
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it("a corrupted function-table entry fails and names the line", { timeout: 60_000 }, async () => {
    const restore = corrupt("sin=cos");
    let r: GroupResult;
    try {
      r = await judge(group("degrees"));
    } finally {
      restore();
    }
    // \sin(30) in DEG is the first row: line 3 of the file, after the n62 line and the imports
    expect(r.file.split("\n")[2]).toBe("_1 = cos(rad(30))  # n62: = 1/2");
    expect(r.problems.some((p) => p.startsWith("line 3: _1 = cos(rad(30))  # n62: = 1/2: Python "))).toBe(true);
    // the rows that write no sin still agree
    expect(r.problems.some((p) => /^line \d+: _\d+ = (tan|deg)\(/.test(p))).toBe(false);
    // restored: the same group passes again
    expect((await judge(group("degrees"))).problems).toEqual([]);
  });

  it("a corrupted row (n62's answer of another input) fails and names the line", { timeout: 60_000 }, async () => {
    const g = group("functions");
    const host = await nodeHost();
    host.giac.eval(pasdegCommand("rad"));
    const rows = n62Rows(host, g.rows);
    // factorial(5)'s line carries the value of 3! (a wrong answer in the row, not in the table)
    const k = g.rows.findIndex((x) => x.input === "\\operatorname{factorial}\\left(5\\right)");
    const other = rows[g.rows.findIndex((x) => x.input === "3!")]!;
    rows[k] = { ...rows[k]!, ...(other.value ? { value: other.value } : {}) };
    const r = judgeGroup(g, rows, py ?? "python-missing", dir);
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatch(/^line \d+: _\d+ = factorial\(5\)  # n62: = 120: Python 120, n62 6 \(12 digits\)$/);
  });

  it.skipIf(!hasIndex)("G217: the σ rows compare their σ, and a σ n62 did not give fails", { timeout: 60_000 }, async () => {
    const g = group("sigma");
    const host = await nodeHost();
    host.giac.eval(pasdegCommand("rad"));
    const rows = n62Rows(host, g.rows);
    const ok = judgeGroup(g, rows, py ?? "python-missing", dir);
    expect(ok.problems).toEqual([]);
    expect(ok.sigmas).toBeGreaterThanOrEqual(6);
    expect(ok.sigmaSkipped).toBe(2);
    // 2·(1 ± 0.1) kg's line carries the σ of (3 ± 0.2)·(4 ± 0.3) N·m: Python's 0.2 is far from it
    const k = g.rows.findIndex((x) => x.input === "2\\times\\left(1\\pm0.1\\right)");
    const other = rows[g.rows.findIndex((x) => x.input.startsWith("\\left(3\\pm0.2\\right)\\times"))]!;
    rows[k] = { ...rows[k]!, ...(other.sigma ? { sigma: other.sigma } : {}) };
    const bad = judgeGroup(g, rows, py ?? "python-missing", dir);
    expect(bad.problems).toHaveLength(1);
    expect(bad.problems[0]).toMatch(/^line \d+: _3 = 2\*\(_3_u1\*ureg\.kg\)  # n62: ≈ 2 ± 0\.20 kg: Python σ 0\.2\d*, n62 σ \S+ \(more than 6 % apart\)$/);
  });

  it("a NOT TRANSLATED line binds nothing, so the script still runs and the rows after it agree", { timeout: 60_000 }, async () => {
    const r = await judge(group("not translated"));
    expect(r.problems).toEqual([]);
    expect(r.comments).toBe(3);
    expect(r.compared).toBe(1);
    const lines = r.file.split("\n");
    expect(lines.filter((l) => l.startsWith("# n62 NOT TRANSLATED")).length).toBe(3);
    expect(lines.some((l) => /^b = /.test(l))).toBe(false);
    expect(lines.some((l) => l.startsWith("_4 = 7*6  # n62: "))).toBe(true);
  });

  it.skipIf(!hasIndex)("R315f1: F÷0.002 with F stored with N: the stage runs F with its slot (343.35 kPa), Copy as Python reads the same slots", { timeout: 60_000 }, async () => {
    const g = group("stored name with a unit");
    const host = await nodeHost();
    host.giac.eval(pasdegCommand("rad"));
    const rows = n62Rows(host, g.rows);
    const u = rows[1]!;
    expect(u.line.unit).toBe("kPa"); // (no end slot: SI with its prefix, 343350 Pa)
    expect(u.line.slotNames).toEqual(["F"]);
    expect(u.value && Number(decimalToString(u.value.re))).toBe(343.35);
    const r = judgeGroup(g, rows, py ?? "python-missing", dir);
    expect(r.problems).toEqual([]);
    // not "a unit slot that is not read": F's slot u2 is read, and the name is what is not translated
    expect(r.file).toContain("# n62 NOT TRANSLATED (a stored name with a unit is not translated): F\\div0.002");
  });
});

it("finds the full generated index (otherwise the unit cases above were skipped)", () => {
  if (hasIndex) return;
  if (process.env["FIND_INDEX"] === "required") expect.fail(indexMsg);
  console.warn(`pydiff.test: ${indexMsg}; the unit cases were skipped`);
});

describe("pydiff: indexState (G876, no engine)", () => {
  it("names a missing index, a functions-only one and accepts one with units", () => {
    const d = mkdtempSync(join(tmpdir(), "pydiff-index-"));
    const write = (name: string, items: unknown): string => { const f = join(d, name); writeFileSync(f, JSON.stringify(items)); return f; };
    const missing = indexState(join(d, "none.json"));
    expect(missing.full).toBe(false);
    expect(missing.msg).toBe("app/src/find/_gen/find-index.json is missing; run npm run index");
    const fns = indexState(write("fns.json", [{ id: "fn:sin", kind: "function" }]));
    expect(fns.full).toBe(false);
    expect(fns.msg).toBe("app/src/find/_gen/find-index.json holds functions only (a --no-units build); run npm run index");
    expect(indexState(write("full.json", [{ id: "unit:m", kind: "unit" }]))).toEqual({ full: true, msg: "" });
  });
});
