// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { countAll, countFacts, evalLines, evalOutside, factsLines, isTestFile, judge, judgeFacts, readBaseline, readFactsBaseline, TEXT_EXEMPT_DIRS, textLines, totals } from "./text-rules.ts";

describe("textLines (G88)", () => {
  it.each([
    ["const m = s.match(/a/);", 1],
    ["const m = s.match(re);", 1],
    ['s.replace(/x/g, "y");', 1],
    ["const r = new RegExp(p);", 1],
    ['const i = s.indexOf("(");', 1],
    ["if (depth++ > 3) break;", 1],
    ['if (ch === "(") n++;', 1],
    ["const a = [1].indexOf(x);", 0],
    ['s.replace("a", "b");', 0],
    ["// s.match(/a/)", 0],
    [" * new RegExp(x)", 0],
    ["const x = 1;", 0],
    ["if (/x/.test(s)) return;", 1],
    ["const m = RE.exec(s);", 1],
    ['if ("([{".includes(ch)) ++depth; else if (")]}".includes(ch)) --depth;', 1],
  ])("%s -> %i", (src, n) => {
    expect(textLines(src).length).toBe(n);
  });
  it("reports line numbers", () => {
    expect(textLines("a\nb.match(/x/)\nc")).toEqual([{ line: 2, text: "b.match(/x/)" }]);
  });
  it("knows test files", () => {
    expect(isTestFile("src/engine/host.test.ts")).toBe(true);
    expect(isTestFile("src/engine/host.ts")).toBe(false);
  });
});

describe("evalLines and judge (G88)", () => {
  it("finds .eval(", () => expect(evalLines("g.eval('x');\n// g.eval(1)").length).toBe(1));
  it("a rise fails and names file and lines", () => {
    const v = judge({ "src/engine/host.ts": 3 }, { "src/engine/host.ts": 2 }, { "src/engine/host.ts": [{ line: 4, text: "" }] }, []);
    expect(v.ok).toBe(false);
    expect(v.detail).toContain("src/engine/host.ts");
    expect(v.detail).toContain("4");
  });
  it("a new file fails, a fall passes with a note", () => {
    expect(judge({ "src/units/new.ts": 1 }, {}, {}, []).ok).toBe(false);
    const v = judge({ "src/units/a.ts": 1 }, { "src/units/a.ts": 2 }, {}, []);
    expect(v.ok).toBe(true);
    expect(v.detail).toContain("lower the baseline");
  });
  it("an eval outside fails", () => expect(judge({}, {}, {}, ["src/x.ts:1: g.eval(a)"]).ok).toBe(false));
});

describe("the baseline holds (G88f1)", () => {
  const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  it("the real counts pass the real baseline", () => {
    const { counts, hits } = countAll(app);
    const v = judge(counts, readBaseline(app), hits, evalOutside(app));
    expect(v.ok, v.failures.join("\n")).toBe(true);
  });
  it("one more match in a file fails", () => {
    const { counts, hits } = countAll(app);
    const baseline = readBaseline(app);
    const file = Object.keys(baseline).sort()[0] as string;
    const raised = { ...counts, [file]: (baseline[file] ?? 0) + 1 };
    const v = judge(raised, baseline, hits, evalOutside(app));
    expect(v.ok).toBe(false);
    expect(v.failures.some((f) => f.startsWith(`${file}:`))).toBe(true);
  });
});

describe("the main thread's apps are counted (G365)", () => {
  const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  it("src/apps is a counted directory, with its files in the baseline", () => {
    const { counts } = countAll(app);
    const apps = Object.keys(counts).filter((f) => f.startsWith("src/apps/"));
    expect(apps.length).toBeGreaterThan(0);
    const baseline = readBaseline(app);
    for (const f of apps) expect(baseline[f], f).toBe(counts[f]);
    expect(totals(baseline)["src/apps"]).toBeGreaterThan(0);
  });
  it("the Function app reads no Giac word in its cells", () => {
    const { hits } = countAll(app);
    const fn = hits["src/apps/function/app.svelte.ts"] ?? [];
    expect(fn.filter((h) => /infinity|undef/.test(h.text))).toEqual([]);
  });
  it("an .eval( in src/apps still fails (the eval rule keeps engine and units alone)", () => {
    expect(evalOutside(app).every((e) => !e.startsWith("src/engine/") && !e.startsWith("src/units/"))).toBe(true);
    expect(judge({}, {}, {}, ["src/apps/x.ts:1: g.eval(a)"]).ok).toBe(false);
  });
});

describe("every folder of src/ is counted (G407)", () => {
  const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  it("a file in a new folder that reads Giac's print with a pattern is counted, and a new file with a match fails", () => {
    const tmp = mkdtempSync(join(tmpdir(), "g407-"));
    try {
      mkdirSync(join(tmp, "src/zz"), { recursive: true });
      mkdirSync(join(tmp, "src/engine"), { recursive: true });
      writeFileSync(join(tmp, "src/zz/a.ts"), 'export const v = (giac: string) => giac.match(/^-?\\d+$/);\nconst x = 1;\n');
      writeFileSync(join(tmp, "src/zz/a.test.ts"), "const t = s.match(/a/);\n");
      writeFileSync(join(tmp, "src/top.ts"), 'if (s.indexOf("(") > 0) {}\n');
      const { counts, hits } = countAll(tmp);
      expect(counts).toEqual({ "src/zz/a.ts": 1, "src/top.ts": 1 });
      const v = judge(counts, {}, hits, []);
      expect(v.ok).toBe(false);
      expect(v.failures.some((f) => f.startsWith("src/zz/a.ts: 1 text lines, baseline 0"))).toBe(true);
      expect(totals(counts)).toEqual({ "src/zz": 1, src: 1 });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
  it("the baseline holds the main thread's folders, clipboard/python.ts's two reads of a chip's value included", () => {
    const baseline = readBaseline(app);
    const t = totals(baseline);
    for (const d of ["src/clipboard", "src/entry", "src/input", "src/budget", "src/sets", "src/sync", "src/render", "src/views"]) expect(t[d], d).toBeGreaterThan(0);
    expect(baseline["src/clipboard/python.ts"]).toBeGreaterThan(0);
    expect(baseline["src/clipboard/pySigma.ts"]).toBeGreaterThan(0);
  });
  it("no folder is exempt", () => expect(TEXT_EXEMPT_DIRS).toEqual({}));
});

describe("the facts ratchet (G502)", () => {
  const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  it.each([
    ["const f = { exact: false, reliableDigits: 3 };", 1],
    ["return { ...f, reliableDigits: null };", 1],
    ["    reliableDigits: Math.min(a, b),", 1],
    ["const n = els.reduce((n, { facts: { reliableDigits: d } }) => n, 0);", 1],
    ["  reliableDigits: number | null;", 0],
    ["function f(reliableDigits: number | null) {}", 0],
    ["  reliableDigits?: number;", 0],
    ["// { exact: false, reliableDigits: 3 }", 0],
    [" * reliableDigits: null when not limited", 0],
    ["const d = f.reliableDigits ?? null;", 0],
  ])("%s -> %i", (src, n) => expect(factsLines(src).length).toBe(n));
  it("a planted literal fails; trust.ts and types.ts and tests are not counted; a fall asks to lower the baseline", () => {
    const tmp = mkdtempSync(join(tmpdir(), "g502-"));
    try {
      mkdirSync(join(tmp, "src/engine"), { recursive: true });
      mkdirSync(join(tmp, "src/state"), { recursive: true });
      writeFileSync(join(tmp, "src/engine/trust.ts"), "export const failedFacts = () => ({ exact: false, reliableDigits: null });\n");
      writeFileSync(join(tmp, "src/engine/types.ts"), "export const X = { exact: true, reliableDigits: null };\n");
      writeFileSync(join(tmp, "src/engine/a.test.ts"), "const f = { exact: false, reliableDigits: 2 };\n");
      writeFileSync(join(tmp, "src/state/b.ts"), "export const b = 1;\nexport const f = { exact: false, reliableDigits: 4 };\n");
      const { counts, hits } = countFacts(tmp);
      expect(counts).toEqual({ "src/state/b.ts": 1 });
      const v = judgeFacts(counts, {}, hits);
      expect(v.ok).toBe(false);
      expect(v.failures).toEqual(["src/state/b.ts: 1 facts literal lines, baseline 0 (lines 2): build the facts with engine/trust.ts"]);
      const fall = judgeFacts({}, { "src/state/b.ts": 1 }, {});
      expect(fall.ok).toBe(true);
      expect(fall.detail).toContain("--update-text-baseline");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
  it("the real counts pass the real baseline (scripts/facts-baseline.json)", () => {
    const { counts, hits } = countFacts(app);
    const v = judgeFacts(counts, readFactsBaseline(app), hits);
    expect(v.ok, v.failures.join("\n")).toBe(true);
    expect(Object.keys(readFactsBaseline(app)).length).toBeGreaterThan(0);
  });
});
