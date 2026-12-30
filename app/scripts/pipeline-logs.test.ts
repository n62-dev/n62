// SPDX-License-Identifier: GPL-3.0-or-later
// The failing-file logic of scripts/pipeline.sh, on a real coloured vitest log of run 15 (2026-10-18).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { invariantsLine } from "./golden/invariants.ts";
import { countMismatch, E2E_TIMING, E2E_TIMING_GREP, failedItems, FLAKE_CAP, failNames, flakeLines, isTiming, knownFlakes, NAMES_CHARS, NAMES_MAX, onlyTiming, rerunnable, testImports } from "./pipeline-logs.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../../tests/fixtures/pipeline");
const colour = readFileSync(join(dir, "vitest-find-timing.log"), "utf8");
const files = (log: string) => [...new Set(failedItems("vitest", log).map((i) => i.file))];

describe("vitest log", () => {
  it("finds the Find timing test through the colour codes", () => {
    expect(colour).toContain("\u001b[");
    expect(files(colour)).toEqual(["src/find/queries.test.ts"]);
    expect(onlyTiming("vitest", colour)).toBe(true);
    // today's grep, for the record: it never matched
    expect(/^ *(FAIL|❯) +[^ ]+\.test\.ts/m.test(colour)).toBe(false);
  });
  it("gets both files when another one fails too, and then it is not timing", () => {
    const log = `${colour}\n\u001b[41m\u001b[1m FAIL \u001b[22m\u001b[49m src/other.test.ts\u001b[2m > \u001b[22mthing works\n`;
    expect(files(log)).toEqual(["src/find/queries.test.ts", "src/other.test.ts"]);
    expect(onlyTiming("vitest", log)).toBe(false);
  });
  it("a suite that fails on import is found, and the count guard refuses a miss", () => {
    const find = " FAIL  src/find/queries.test.ts > Find index > takes well under 16 ms per key\n";
    const suite = " FAIL  src/x.test.ts [ src/x.test.ts ]\nError: Cannot find module './y'\n Test Files  2 failed | 52 passed (54)\n";
    expect(files(find + suite)).toEqual(["src/find/queries.test.ts", "src/x.test.ts"]);
    expect(onlyTiming("vitest", find + suite)).toBe(false);
    // an unseen failure: the summary says 2 files, only 1 was found
    expect(onlyTiming("vitest", `${find} Test Files  2 failed | 52 passed (54)\n`)).toBe(false);
  });
  it("is not timing for another failure in the Find file", () => {
    expect(isTiming("vitest", { file: "src/find/queries.test.ts", title: "Find index > finds pi" })).toBe(false);
  });
});

describe("timing tests of runs 150 and 152", () => {
  const fail = (f: string, t: string) => ` FAIL  src/engine/${f} > ${t}\n`;
  const novalue = fail("novalue.test.ts", "G78 on the real engine > evaluates only the parts that can make an infinity, and none when they would take too long (timing case)");
  const acos = fail("homeDeadline.test.ts", "Home's deadline (real Giac) > acos(120^(5/2+5)) answers: Giac's im() of its exact result looped past the interrupt");
  it("the novalue timing case and the Home acos deadline are timing", () => {
    expect(onlyTiming("vitest", novalue)).toBe(true);
    expect(onlyTiming("vitest", acos)).toBe(true);
    expect(onlyTiming("vitest", novalue + acos + " Test Files  2 failed | 52 passed (54)\n")).toBe(true);
  });
  it("the G83 library restore and first call is timing; another test in library.test.ts is not", () => {
    const lib = (t: string) => ` FAIL  src/engine/library.test.ts > 200 library programs, defined on first use (G83, real Giac) > ${t}\n`;
    expect(onlyTiming("vitest", lib("restore() of the 200 takes under 50 ms in Node, and a first call at most 10 ms more than after an eager replay (median of 7)"))).toBe(true);
    expect(onlyTiming("vitest", lib("a unit request for 2 m and a root analysis of x^2-2 leave every program pending (G83f1: their keys and JSON load nothing)"))).toBe(false);
  });
  it("A322: run 2498's Area and library restore tests are timing together; with another failing test they are not", () => {
    const area = " FAIL  src/engine/analysisArea.test.ts > Area refuses only where Home refuses (G70) > 1/x on 0..1 with the exact integral and the check interrupted (a loaded machine) is refused with Home's words\n";
    const lib = " FAIL  src/engine/library.test.ts > 200 library programs, defined on first use (G83, real Giac) > restore() of the 200 takes under 50 ms in Node, and a first call at most 10 ms more than after an eager replay (median of 7)\n";
    expect(onlyTiming("vitest", area + lib + " Test Files  2 failed | 569 passed (571)\n")).toBe(true);
    expect(onlyTiming("vitest", area + lib + " FAIL  src/engine/analysisArea.test.ts > Area refuses only where Home refuses (G70) > 1/x on [-1, 1] is still refused with Home's reason\n")).toBe(false);
  });
  it("F106: the G102 interrupted-call test is timing; another flags.test.ts test is not", () => {
    const fl = (t: string) => ` FAIL  src/engine/flags.test.ts > Giac's settings (real Giac) > ${t}\n`;
    expect(onlyTiming("vitest", fl("G102: a Digits set right after an interrupted call is set (ctx_set clears ctrl_c, G75: one call, no retry), and adjacent sets are one"))).toBe(true);
    expect(onlyTiming("vitest", fl("G102: after each of G67's leak inputs the settings are back through giac_ctx_set, and no getter list is sent as text"))).toBe(false);
  });

  it("FLAKES 1: the five wall-clock tests of 2026-10-26 are timing; their neighbours are not", () => {
    const t = (file: string, title: string) => isTiming("vitest", { file, title });
    expect(t("src/engine/converge.test.ts", "G39 on the real engine > Home and CAS refuse 3*int(1/x,x,-1,1)+1")).toBe(true);
    expect(t("src/engine/converge.test.ts", "G39 on the real engine > Home and CAS refuse int(1/x,x,-1,1)")).toBe(false);
    expect(t("src/engine/host.test.ts", "EngineHost (real Giac) > switching CAS -> Home restores Home's 300 ms budget")).toBe(true);
    expect(t("src/engine/host.test.ts", "EngineHost (real Giac) > CAS keeps its own Ans; Home's Ans is unaffected")).toBe(false);
    expect(t("src/engine/valueKind.test.ts", "G103: a value's kind from bridge-3 (F73) > an Integer_too_large_for_display print is an integer: 10^1000000+7 is exact, shown from its digits, with no such text as its exact form")).toBe(true);
    expect(t("src/input/fuzz.test.ts", "parser fuzz > 20000 random token strings parse or fail with SerializeError, quickly")).toBe(true);
    expect(isTiming("e2e", { file: "working.spec.ts", title: "a job shows Working… and Cancel only after 150 ms, and its row keeps the result's height" })).toBe(true);
    expect(isTiming("e2e", { file: "working.spec.ts", title: "the Cancel key stops a job" })).toBe(false);
  });
  it("G403f2: the long-chain tests of literalPrec.test.ts are timing; its other tests are not", () => {
    const t = (title: string) => isTiming("vitest", { file: "src/engine/literalPrec.test.ts", title });
    expect(t("a long chain of terms (G403f1) > a sum of sin(1), 30000 terms: phase-1's start, no throw, 30000 take at most 6 times 10000 and under 1000 ms")).toBe(true);
    expect(t("a long chain of terms (G403f1) > a sum of ones, 10000 terms: phase-1's start, no throw")).toBe(true);
    expect(t("a long chain of terms (G403f1) > reads a deep tree with no recursion of constDouble.ts either (a power's base, a product beside a sum)")).toBe(false);
    expect(t("literalStart > is P without a long literal")).toBe(false);
    expect(isTiming("vitest", { file: "src/engine/other.test.ts", title: "x terms: phase-1's start, no throw" })).toBe(false);
  });
  it("another failure in the same files is not timing", () => {
    expect(isTiming("vitest", { file: "src/engine/novalue.test.ts", title: "G78 on the real engine > keeps 1/0 undefined" })).toBe(false);
    expect(isTiming("vitest", { file: "src/engine/homeDeadline.test.ts", title: "Home's deadline (real Giac) > sin(1) answers" })).toBe(false);
    expect(onlyTiming("vitest", novalue + fail("homeDeadline.test.ts", "Home's deadline (real Giac) > factor(x^4-1) answers"))).toBe(false);
  });
  it("e2e: Esc before Working… shows is timing, the Cancel test is not", () => {
    const l = "  2) [chromium-phone] › test/working.spec.ts:61:1 › Esc stops a job before Working… shows ──────────\n";
    expect(onlyTiming("e2e", l)).toBe(true);
    expect(onlyTiming("e2e", l + "  3) [chromium-phone] › test/working.spec.ts:90:1 › the Cancel key stops a job ──────────\n")).toBe(false);
  });
  // G153f1: round 2 of run 480 (load), a g58 case that only missed its budgetMs, from the case line above the stage line
  const g58 = "  precision g58-factorial-1e6-30: took 2119 ms > budgetMs 2000; got error: Stopped: it took too long, expect 8.26393168833124006237664610317E5565708\n";
  const precision = (n: number, m: number, lines: string) => `  precision g137-acosh-cosh-3sqrt-neg-pi-12: pending (got -i, expect -0.965823754463*i)\n${lines}FAIL precision: ${n}/${m} active match; 6 pending; 642 marks checked\n`;
  it("golden: a g58 case that only missed its budgetMs is timing, by case", () => {
    expect(failedItems("golden", precision(868, 869, g58))).toEqual([
      { file: "precision", title: "g58-factorial-1e6-30: took 2119 ms > budgetMs 2000; got error: Stopped: it took too long, expect 8.26393168833124006237664610317E5565708" },
    ]);
    expect(onlyTiming("golden", precision(868, 869, g58))).toBe(true);
    expect(onlyTiming("golden", precision(99, 100, "  precision g58-factorial-1e6-12: took 2100 ms > budgetMs 2000\n"))).toBe(true);
  });
  it("golden: a g58 value or mark mismatch, another case, or a count that does not match is not timing", () => {
    const wrong = "  precision g58-factorial-1e6-30: got 8.26393168833124006237664610316E5565708, expect 8.26393168833124006237664610317E5565708\n";
    expect(onlyTiming("golden", precision(868, 869, wrong))).toBe(false);
    expect(onlyTiming("golden", precision(868, 869, "  precision g58-factorial-1e6-30: took 2119 ms > budgetMs 2000; mark ⚠, expect ≈\n"))).toBe(false);
    expect(onlyTiming("golden", precision(868, 869, "  precision g58-factorial-1e6-30: took 2119 ms > budgetMs 2000; got 8.3E5565708, expect 8.26393168833124006237664610317E5565708\n"))).toBe(false);
    expect(onlyTiming("golden", precision(868, 869, "  precision prec-3-UTPN-30: took 2119 ms > budgetMs 2000\n"))).toBe(false);
    expect(onlyTiming("golden", precision(867, 869, g58 + wrong.replace("1e6-30", "1e6-12")))).toBe(false);
    expect(onlyTiming("golden", precision(867, 869, g58))).toBe(false);
    expect(onlyTiming("golden", precision(868, 869, ""))).toBe(false);
    expect(onlyTiming("golden", precision(868, 869, g58) + "FAIL home: 12/13 match\n")).toBe(false);
  });
});

describe("golden and e2e logs", () => {
  const units = (n: number, p95: string) => `PASS x: 3/3\nFAIL units: ${n}/116 match (value, mark), rounds 5; desktop warm median 2.02 ms, p95 ${p95} ms (≤ 5), max 11 ms\n`;
  it("a golden failure only on the units p95 bar is timing", () => {
    expect(failedItems("golden", units(116, "6.16"))).toHaveLength(1);
    expect(onlyTiming("golden", units(116, "6.16"))).toBe(true);
    expect(onlyTiming("golden", units(115, "6.16"))).toBe(false);
    expect(onlyTiming("golden", "PASS units: 116/116 match\n")).toBe(false);
  });
  const inv = (fresh: number, now: number, secs: string) => `FAIL invariants: 304 inputs, 244 (a) RAD/DEG, 60 (b) 12/30 digits, 40 (c) copy and paste, 12 (d) store; 2 known failures, ${fresh} new, ${now} now passing; ${secs} s (< 60)\n`;
  it("G154f1: a golden invariants failure only on its 60 s limit is timing; a new or now-passing case is not", () => {
    expect(failedItems("golden", inv(0, 0, "71.9"))).toHaveLength(1);
    expect(onlyTiming("golden", inv(0, 0, "71.9"))).toBe(true);
    expect(onlyTiming("golden", inv(1, 0, "71.9"))).toBe(false);
    expect(onlyTiming("golden", inv(0, 1, "71.9"))).toBe(false);
    expect(onlyTiming("golden", inv(1, 0, "42.8"))).toBe(false);
    expect(onlyTiming("golden", inv(0, 0, "71.9") + "FAIL home: 12/13 match\n")).toBe(false);
  });
  // G324f2: since G324f1 the stage prints "137.4 s (< 115.6, 70 ms per input)"; the test builds the line with the stage's own function
  const invNow = (fresh: number, now: number, secs: number) => {
    const summary = `2 known failures, ${fresh} new, ${now} now passing`;
    return `FAIL invariants: ${invariantsLine({ inputs: 1651, a: 1298, b: 1156, c: 1169, d: 2291 }, summary, secs, 115.6, 70)}\n`;
  };
  it("G324f2: the invariants line of today (decimal limit, ms per input) only on its clock is timing; a new or now-passing case is not", () => {
    expect(invNow(0, 0, 137.4)).toContain("137.4 s (< 115.6, 70 ms per input)");
    expect(failedItems("golden", invNow(0, 0, 137.4))).toHaveLength(1);
    expect(onlyTiming("golden", invNow(0, 0, 137.4))).toBe(true);
    expect(onlyTiming("golden", invNow(1, 0, 137.4))).toBe(false);
    expect(onlyTiming("golden", invNow(0, 1, 137.4))).toBe(false);
    expect(onlyTiming("golden", invNow(0, 0, 90.2))).toBe(false);
  });
  it("G324f2: the invariants clock miss next to a units p95 miss is only timing; with a new failure it is not", () => {
    const u = units(116, "6.16");
    expect(onlyTiming("golden", invNow(0, 0, 137.4) + u)).toBe(true);
    expect(onlyTiming("golden", invNow(1, 0, 137.4) + u)).toBe(false);
  });
  it("e2e: the copy poll and the solve reload are timing, others are not", () => {
    const l = (f: string, t: string) => `  1) [chromium-phone] › test/${f}:89:1 › ${t} ────────────\n`;
    expect(onlyTiming("e2e", l("copy.spec.ts", "copy → paste gives the value back (P5)"))).toBe(true);
    expect(onlyTiming("e2e", l("solve.spec.ts", "equations and values are stored"))).toBe(true);
    expect(onlyTiming("e2e", l("working.spec.ts", "the Cancel key stops a job"))).toBe(false);
  });
  it("e2e (A281f1): #1645's load reds are timing, in the quiet project's log lines too", () => {
    const l = (f: string, t: string, p = "chromium-phone-quiet") => `  1) [${p}] › test/${f}:85:5 › ${t} ────────────\n`;
    expect(onlyTiming("e2e", l("persist.spec.ts", "R255: a kept 5, then + 3 Enter before the field: 8, no Ans"))).toBe(true);
    expect(onlyTiming("e2e", l("persist.spec.ts", "a half-typed line with a fraction and a result chip survives a kill (F30)"))).toBe(true);
    expect(onlyTiming("e2e", l("persist.spec.ts", "a kept line the store hands over after the 1 s cap is kept for the next start"))).toBe(false);
    expect(onlyTiming("e2e", l("unittap.spec.ts", "R801: a tap on a unit slot, 412 × 915 › a tap on the reading, then the hardware key m, still types into the slot"))).toBe(true);
    expect(onlyTiming("e2e", l("entrydash.spec.ts", "a job under 50 ms never shows the dash"))).toBe(true);
    expect(onlyTiming("e2e", l("library.spec.ts", "from the clipboard: beams.txt imports; a bad text is refused whole with its line"))).toBe(true);
    expect(onlyTiming("e2e", l("sheetsview.spec.ts", "412 × 915 › (a) Base: the sheet lies in the history area and clear of the keypad"))).toBe(true);
    expect(onlyTiming("e2e", l("startcut.spec.ts", "Menu, then 3, typed before the Menu's rows' code is in, picks the third row (Clear history) once it is"))).toBe(true);
    // the same title in another file, or another sheet of sheetsview, is not
    expect(onlyTiming("e2e", l("persist.spec.ts", "R255: 2 + 3 Enter before the field, with a stored result: 5, no Ans in front"))).toBe(false);
    expect(onlyTiming("e2e", l("sheetsview.spec.ts", "412 × 915 › (a) Copy ›: the sheet lies in the history area and clear of the keypad"))).toBe(false);
    expect(onlyTiming("e2e", l("rows.spec.ts", "a job under 50 ms never shows the dash"))).toBe(false);
  });
  it("e2e (R989f1): the fold hint's ⌄-to-fold time bound is timing (#2076: 2690 ms against 2500 under load), and runs quiet", () => {
    const title = "(a) the first ⌄ tap shows the hint with its card; the keys stay up during it and fold when it ends, within 2 s";
    for (const w of [412, 360]) {
      expect(onlyTiming("e2e", `  1) [chromium-phone] › test/hints.spec.ts:43:5 › at ${w} px › ${title} ────────────\n`)).toBe(true);
      expect(E2E_TIMING_GREP.some((r) => r.test(`chromium-phone hints.spec.ts at ${w} px ${title}`))).toBe(true);
    }
    // the hint's other tests have no time bound of their own
    expect(E2E_TIMING_GREP.some((r) => r.test("chromium-phone hints.spec.ts at 412 px (b) a tap anywhere during the hint folds at once and does nothing else"))).toBe(false);
  });
  it("e2e (A281f1): the quiet project's grep takes a list entry only in its own file (Playwright's grep title: file, describes, title)", () => {
    const grep = (title: string): boolean => E2E_TIMING_GREP.some((r) => r.test(title));
    expect(grep("chromium-phone-quiet unittap.spec.ts R801: a tap on a unit slot, 360 × 740 a tap on the reading, then the hardware key m, still types into the slot")).toBe(true);
    expect(grep(" persist.spec.ts R255: a kept 5, then + 3 Enter before the field: 8, no Ans")).toBe(true);
    expect(grep(" rows.spec.ts a job under 50 ms never shows the dash")).toBe(false);
    // R840f2: the R302 describe's tests run quiet; another describe of persist.spec.ts does not
    expect(grep("chromium-phone-quiet persist.spec.ts R302: a cell edit keeps the user's line through a kill a hide with the grid open and no edit keeps 2+3")).toBe(true);
    expect(grep("chromium-phone persist.spec.ts R298: inserts before the field a cell edit keeps the user's line")).toBe(false);
    expect(grep(" mypersist.spec.ts R255: a kept 5, then + 3 Enter before the field: 8, no Ans")).toBe(false);
    expect(E2E_TIMING_GREP).toHaveLength(E2E_TIMING.length);
    for (const t of E2E_TIMING) expect(() => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../test", t.file)), t.file).not.toThrow();
  });
  it("e2e: a count that differs from Playwright's own summary is a mismatch, never timing", () => {
    const one = "  1) [chromium-phone] › test/copy.spec.ts:89:1 › copy → paste gives the value back (P5) ────────────\n";
    expect(countMismatch("e2e", `${one}\n  1 failed\n  300 passed\n`)).toBeNull();
    expect(onlyTiming("e2e", `${one}\n  1 failed\n`)).toBe(true);
    expect(countMismatch("e2e", `${one}\n  3 failed\n`)).toMatch(/parsed 1.*3 failed/);
    expect(onlyTiming("e2e", `${one}\n  3 failed\n`)).toBe(false);
  });
});

// A51: golden `steps` and `flags` failed at load about 10 and passed alone at load 1.7 (pass 16, 2026-10-30). The load-only
// items, from three runs at load 20-30 beside a quiet one (stage and item, never a whole stage):
//   steps: precision/prec-g44f2f1-chisquare_icdf-1-0.95-12 (Home's 300 ms budget ends the agreement run) and
//          precision/prec-G23-sin-1e2000 (the digit the doubling reached before the same budget); each is a finding of the
//          real clock against the 8× fast one, printed on its own line above the stage line
//   flags: patch-canary.ts and canaries.mjs (which runs it): 40 gunzips of the Giac tarball, 100 s of CPU, against spawnSync's
//          120 s timeout
describe("golden steps and flags under load (A51)", () => {
  const canary = "PASS step-budget-test: 6 runs interrupted at 506 checks (budget 500, clock ×1 and ×8); with ckbudget 0 the 0.2 s clock interrupts";
  const known = "  steps known (HOME_DEADLINE_MS): precision g58-factorial-1e6-12 [display] input factorial(10^6): desktop \"8.26E5565708\", device \"error: Stopped: it took too long\"\n";
  const finding = (id: string, kind = "mark") => `  steps precision ${id} [${kind}] input chisquare_icdf(1,0.95): desktop "≈", device "⚠"\n`;
  // G153f1: the real stage line since G137f1 (run 480, round 1) ends in ", 5 pending", with a "steps pending:" line above it
  const pending = "  steps pending: precision g149-deg-sqrt-asinh-asin-3.7-12 [mark] input sqrt(asinh((asin(3.7)/pasdeg))): desktop \"⚠\", device \"≈\"\n";
  const steps = (n: number, lines: string, head = canary) => `${known}${pending}${lines}FAIL steps: ${head} | 1425 cases, clock ×1 and ×8: ${n} new findings, 2 known, 5 pending\n`;
  it("G153f1: round 1's two findings, as printed, are timing; another case id is not", () => {
    const sin = "  steps precision prec-G23-sin-1e2000 [display] input sin(pasdeg*(10^2000)): desktop \"-0.7\", device \"-0.8\"\n";
    const chi = "  steps precision prec-g44f2f1-chisquare_icdf-1-0.95-12 [mark] input chisquare_icdf(1,0.95): desktop \"≈\", device \"⚠\"\n";
    expect(failedItems("golden", steps(2, sin + chi))).toEqual([
      { file: "steps", title: "precision/prec-G23-sin-1e2000" },
      { file: "steps", title: "precision/prec-g44f2f1-chisquare_icdf-1-0.95-12" },
    ]);
    expect(onlyTiming("golden", steps(2, sin + chi))).toBe(true);
    expect(onlyTiming("golden", steps(2, sin + chi.replace("prec-g44f2f1-chisquare_icdf-1-0.95-12", "prec-g44f2f1-chisquare_icdf-1-0.95-30")))).toBe(false);
  });
  it("steps: a finding of the two load-only cases is timing, by case", () => {
    const one = steps(1, finding("prec-g44f2f1-chisquare_icdf-1-0.95-12"));
    expect(failedItems("golden", one)).toEqual([{ file: "steps", title: "precision/prec-g44f2f1-chisquare_icdf-1-0.95-12" }]);
    expect(onlyTiming("golden", one)).toBe(true);
    expect(onlyTiming("golden", steps(1, finding("prec-G23-sin-1e2000", "display")))).toBe(true);
    expect(onlyTiming("golden", steps(2, finding("prec-G23-sin-1e2000", "display") + finding("prec-g44f2f1-chisquare_icdf-1-0.95-12")))).toBe(true);
  });
  it("steps: any other case, a mix, a failed canary or a count that does not match is not timing", () => {
    expect(onlyTiming("golden", steps(1, finding("prec-3-UTPN-30")))).toBe(false);
    expect(onlyTiming("golden", steps(2, finding("prec-G23-sin-1e2000", "display") + finding("prec-3-UTPN-30")))).toBe(false);
    expect(onlyTiming("golden", steps(1, finding("prec-G23-sin-1e2000", "display"), "FAIL step-budget-test 1 | the count differs between runs"))).toBe(false);
    expect(onlyTiming("golden", steps(2, finding("prec-G23-sin-1e2000", "display")))).toBe(false);
    expect(onlyTiming("golden", steps(1, ""))).toBe(false);
  });
  // A322: run 2510's eight findings (four cases), reproduced with the fast clock: the slow side is the stop, and the mark and
  // copy text follow from it
  const STOP = "Stopped: it took too long";
  const line = (id: string, kind: string, desktop: string, device: string) => `  steps ${id} [${kind}] input x: desktop ${JSON.stringify(desktop)}, device ${JSON.stringify(device)}\n`;
  const ineq = "home g322-solve-ineq-x3-x-1-lt";
  const ineq30 = "precision g322-solve-ineq-x3-x-1-lt-30";
  const asinh = "precision g331-evalf-simplify-asinh-cbrt2-pow-pi-30";
  const int = "precision g864-int-sqrt-one-minus-x-sq-cubed-neg2-2";
  const stopped = [
    line(ineq, "display", "{x<a}", STOP), line(ineq, "mark", "", "≈"), line(ineq, "full", "list[x<a]", STOP),
    line(ineq30, "display", "{x<a}", `error: ${STOP}`), line(ineq30, "mark", "", "≈"),
    line(asinh, "display", "1.17886883625", `error: ${STOP}`), line(asinh, "mark", "⚠12", "≈"),
    line(int, "display", "1.1780972451+3.58579463405*i", `error: ${STOP}`),
  ];
  it("A322: run 2510's four cases, stopped by the clock, are timing; with another finding they are not", () => {
    expect(failedItems("golden", steps(8, stopped.join("")))).toHaveLength(8);
    expect(onlyTiming("golden", steps(8, stopped.join("")))).toBe(true);
    expect(onlyTiming("golden", steps(9, stopped.join("") + finding("prec-3-UTPN-30")))).toBe(false);
  });
  it("A322: a value or mark mismatch in one of the four cases is not timing", () => {
    expect(onlyTiming("golden", steps(1, line(asinh, "display", "1.17886883625", "1.17886883626")))).toBe(false);
    expect(onlyTiming("golden", steps(1, line(int, "display", "1.1780972451", "error: No value found")))).toBe(false);
    expect(onlyTiming("golden", steps(1, line(asinh, "mark", "⚠12", "≈")))).toBe(false);
    expect(onlyTiming("golden", steps(1, line(ineq, "full", "list[x<a]", STOP)))).toBe(false);
    // the stop of one case does not cover another's mismatch
    expect(onlyTiming("golden", steps(2, stopped[7]! + line(asinh, "display", "1.17886883625", "1.2")))).toBe(false);
    // nor does a stop on the real clock's side
    expect(onlyTiming("golden", steps(1, line(int, "display", `error: ${STOP}`, "1.1780972451")))).toBe(false);
  });
  // A328: the pages run of v0.1.0-preview.9 (52624883624): F665's underflow case read "0" with ⚠ on the 8× clock, no stop
  const under = "home g84-underflow-deg-exp-cosh-asin";
  const UNDERFLOW = "Underflow: the number is too small";
  const flipped = [line(under, "display", UNDERFLOW, "0"), line(under, "mark", "", "⚠")];
  it("A328: the F665 underflow case alone is timing without a stop; with an unlisted case it is not", () => {
    expect(failedItems("golden", steps(1, flipped[0]!))).toEqual([{ file: "steps", title: "home/g84-underflow-deg-exp-cosh-asin" }]);
    expect(onlyTiming("golden", steps(1, flipped[0]!))).toBe(true);
    expect(onlyTiming("golden", steps(2, flipped.join("")))).toBe(true);
    expect(onlyTiming("golden", steps(2, flipped[0]! + finding("prec-3-UTPN-30")))).toBe(false);
    expect(onlyTiming("golden", steps(2, flipped[0]! + line("home g84-underflow-list", "display", UNDERFLOW, "0")))).toBe(false);
  });
  const ok = "PASS: 78 context fields | PASS tanh-test: 4 complex tanh values match mpmath";
  const timedOut = (f: string) => `FAIL ${f}: timed out after 120 s`;
  const flags = (...segments: string[]) => `FAIL flags: ${segments.join(" | ")}\nPASS regress: ok\n`;
  it("flags: the tarball canaries that ran out of the spawn timeout are timing, by sub-test", () => {
    const both = flags(ok, timedOut("patch-canary.ts"), timedOut("canaries.mjs"), "PASS fetch-test: 4 fetches");
    expect(failedItems("golden", both)).toEqual([
      { file: "flags", title: "patch-canary.ts: timed out after 120 s" },
      { file: "flags", title: "canaries.mjs: timed out after 120 s" },
    ]);
    expect(onlyTiming("golden", both)).toBe(true);
    expect(onlyTiming("golden", flags(ok, timedOut("canaries.mjs")))).toBe(true);
  });
  it("flags: a wrong value in the same stage, or another sub-test out of time, is not timing", () => {
    const wrong = "FAIL tanh-test.ts: FAIL tanh-test 1 | tanh(1+i) at 30 digits: got 0.8 expect 0.9";
    expect(onlyTiming("golden", flags(ok, timedOut("patch-canary.ts"), wrong))).toBe(false);
    expect(onlyTiming("golden", flags(ok, wrong))).toBe(false);
    expect(onlyTiming("golden", flags(ok, timedOut("tanh-test.ts")))).toBe(false);
    expect(onlyTiming("golden", flags(ok, "FAIL canaries.mjs: FLIPPED 1 of 19 workaround canaries"))).toBe(false);
    expect(onlyTiming("golden", flags(ok))).toBe(false);
  });
  it("a timing item next to a real failure of another stage stays a real failure", () => {
    expect(onlyTiming("golden", flags(ok, timedOut("canaries.mjs")) + "FAIL home: 12/13 match\n")).toBe(false);
  });
});

// A129: an e2e failure the branch cannot have written gets one rerun before a fix round (R165, R159f2, R149 lost rounds to tests they did not touch)
describe("rerunnable e2e failures (A129)", () => {
  const fail = (i: number, spec: string, title: string) => `  ${i}) [chromium-phone] › test/${spec}:12:1 › ${title} ────────────\n`;
  const log = (n: number, summary = n) => `${Array.from({ length: n }, (_, i) => fail(i + 1, `s${i}.spec.ts`, `case ${i}`)).join("\n")}\n  ${summary} failed\n  300 passed\n`;
  const other = ["app/src/views/Foo.svelte", "app/test/other.spec.ts", "docs/backlog.md"];
  it("one to five failures in specs the branch did not change are rerunnable", () => {
    expect(FLAKE_CAP).toBe(5);
    expect(rerunnable("e2e", log(1), other)).toBe(true);
    expect(rerunnable("e2e", log(5), [])).toBe(true);
  });
  it("a failure in a spec the branch changed, or any of several, gets no rerun", () => {
    expect(rerunnable("e2e", log(1), ["app/test/s0.spec.ts"])).toBe(false);
    expect(rerunnable("e2e", log(3), ["app/test/s2.spec.ts"])).toBe(false);
    expect(rerunnable("e2e", fail(1, "sub/x.spec.ts", "t") + "\n  1 failed\n", ["app/test/sub/x.spec.ts"])).toBe(false);
  });
  it("more failures than the cap, none parsed, or a count mismatch get no rerun", () => {
    expect(rerunnable("e2e", log(6), [])).toBe(false);
    expect(rerunnable("e2e", "Error: Timed out waiting 60000 ms from config.webServer\n", [])).toBe(false);
    expect(rerunnable("e2e", "", [])).toBe(false);
    expect(rerunnable("e2e", log(1, 3), [])).toBe(false);
    expect(rerunnable("e2e", `${log(1)}  4 interrupted\n  200 did not run\n`, [])).toBe(false);
  });
  it("a changed shared test helper, fixture or config gets no rerun; a changed spec of another test does not matter", () => {
    expect(rerunnable("e2e", log(1), ["app/test/helpers.ts"])).toBe(false);
    expect(rerunnable("e2e", log(1), ["app/test/gallery/index.html", "app/test/x.spec.ts"])).toBe(false);
    expect(rerunnable("e2e", log(1), ["app/playwright.config.ts"])).toBe(false);
  });
  it("only e2e is rerun this way", () => {
    expect(rerunnable("vitest", " FAIL  src/a.test.ts > one\n Test Files  1 failed (1)\n", [])).toBe(false);
  });
  it("the log lines: one per failing test, cut to 200 characters, a test of two projects once", () => {
    const l = fail(1, "copy.spec.ts", "copy → paste") + fail(2, "copy.spec.ts", "copy → paste").replace("phone", "tablet") + fail(3, "a.spec.ts", "x".repeat(300));
    const lines = flakeLines("e2e", l);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("copy.spec.ts › copy → paste");
    expect(lines[1]).toHaveLength(200);
    expect(lines[1]!.startsWith("a.spec.ts › xxx")).toBe(true);
  });
});

describe("the failing tests of the log line (A130)", () => {
  const pw = (i: number, title: string) => `  ${i}) [chromium-phone] › test/showcase.spec.ts:64:5 › ${title} ────────────\n`;
  it("an e2e log: N failing and the first title, then every test once (a skipped line with × is none)", () => {
    const l = `  -  1 [chromium-phone] › test/showcase.spec.ts:64:5 › E 72.25 kg × g₀\n${pw(1, "first")}${pw(2, "second")}  2 failed\n  1 skipped\n`;
    expect(failNames("e2e", l)).toEqual({ head: "2 failing: first", list: "showcase.spec.ts › first; showcase.spec.ts › second" });
  });
  it("a vitest log gives the same", () => {
    const l = " FAIL  src/a.test.ts > suite > one\n FAIL  src/b.test.ts > two\n FAIL  src/c.test.ts [ src/c.test.ts ]\n Test Files  3 failed (3)\n";
    expect(failNames("vitest", l)).toEqual({ head: "3 failing: suite > one", list: "src/a.test.ts › suite > one; src/b.test.ts › two; src/c.test.ts" });
  });
  it("after a failed rerun the log holds both runs: one entry per file and title", () => {
    const l = `${pw(1, "a")}${pw(2, "b")}  2 failed\n${pw(1, "a")}  1 failed\n`;
    expect(failNames("e2e", l)).toEqual({ head: "2 failing: a", list: "showcase.spec.ts › a; showcase.spec.ts › b" });
  });
  it("golden: the head is the first FAIL stage line, not a PASS line with ×", () => {
    const l = "PASS steps: PASS step-budget-test: … clock ×1 and ×8\nFAIL invariants: 3 known failures, 0 new, 0 now passing; 87.9 s (< 60)\nFAIL interrupt: timed out\nGOLDEN GATE FAILED\n";
    const r = failNames("golden", l);
    expect(r?.head).toBe("FAIL invariants: 3 known failures, 0 new, 0 now passing; 87.9 s (< 60)");
    expect(r?.list).toBe("invariants › 3 known failures, 0 new, 0 now passing; 87.9 s (< 60); interrupt › timed out");
  });
  it("no parsed item: none", () => {
    expect(failNames("e2e", "Error: Timed out waiting for the web server\n")).toBeNull();
    expect(failNames("golden", "GOLDEN GATE FAILED\n")).toBeNull();
    expect(failNames("vitest", "")).toBeNull();
  });
  it("at most 40 tests and 2000 characters, then (and <k> more)", () => {
    const many = Array.from({ length: 45 }, (_, i) => pw(i + 1, `t${i}`)).join("");
    const r = failNames("e2e", many)!;
    expect(NAMES_MAX).toBe(40);
    expect(r.head).toBe("45 failing: t0");
    expect(r.list.endsWith("; showcase.spec.ts › t39 (and 5 more)")).toBe(true);
    const long = Array.from({ length: 20 }, (_, i) => pw(i + 1, `${i}`.padEnd(190, "x"))).join("");
    const c = failNames("e2e", long)!;
    expect(c.list.replace(/ \(and \d+ more\)$/, "").length).toBeLessThanOrEqual(NAMES_CHARS);
    expect(c.list).toMatch(/\(and \d+ more\)$/);
  });
});

// A284: a changed file under app/test/ that is not a spec costs a failing spec its rerun only when that spec imports it (R953f1, run 1823,
// lost two fix rounds to flakes in specs that import nothing of app/test/entrysweep/)
describe("rerunnable: a changed test module and the failing spec's imports (A284)", () => {
  const root = mkdtempSync(join(tmpdir(), "a284-"));
  const put = (rel: string, text: string): void => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  put("app/test/helpers.ts", 'import { expect } from "@playwright/test";\nexport const x = expect;\nconst u = "/src/a.ts"; export const f = async () => await import(/* @vite-ignore */ u);\n');
  put("app/test/entrysweep/checks.ts", 'import { x } from "../helpers.ts";\nexport const c = x;\n');
  put("app/test/unitfind.spec.ts", 'import { test } from "@playwright/test";\nimport { x } from "./helpers.ts";\nimport { s } from "../src/a.ts";\n');
  put("app/test/bksp-grid.spec.ts", 'import {\n  c,\n} from "./entrysweep/checks.ts";\nimport { k } from "./bksp-grid-known.ts";\n');
  put("app/test/bksp-grid-known.ts", "export const k = 1;\n");
  put("app/test/viaspec.spec.ts", 'import { m } from "./mid.ts";\n');
  put("app/test/mid.ts", 'export { d } from "./deep/deep.ts";\n');
  put("app/test/deep/deep.ts", "export const d = 1;\n");
  put("app/test/lazy.spec.ts", 'const { touch } = await import( "./later.ts" );\n');
  put("app/test/later.ts", "export const touch = 1;\n");
  put("app/test/broken.spec.ts", 'import { q } from "./nowhere.ts";\n');
  put("app/test/computed.spec.ts", "const m = await import(name);\n");
  put("app/test/cycle.spec.ts", 'import "./cy1.ts";\n');
  put("app/test/cy1.ts", 'import "./cy2.ts";\n');
  put("app/test/cy2.ts", 'import "./cy1.ts";\n');
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const read = (spec: string): string[] | null => testImports(root, spec);
  const fail = (spec: string) => `  1) [chromium-phone] › test/${spec}:12:1 › case ────────────\n\n  1 failed\n  300 passed\n`;
  const checks = ["app/test/entrysweep/checks.ts", "app/src/x.ts"];

  it("a failing spec that does not import the changed module is rerunnable; one that does is not", () => {
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), checks, read)).toBe(true);
    expect(rerunnable("e2e", fail("bksp-grid.spec.ts"), checks, read)).toBe(false);
  });
  it("a shared helper keeps blocking the specs that import it, and the module that imports it too", () => {
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), ["app/test/helpers.ts"], read)).toBe(false);
    expect(rerunnable("e2e", fail("bksp-grid.spec.ts"), ["app/test/helpers.ts"], read)).toBe(false); // through entrysweep/checks.ts
    expect(rerunnable("e2e", fail("viaspec.spec.ts"), ["app/test/helpers.ts"], read)).toBe(true);
  });
  it("a module imported through a second module blocks", () => {
    expect(rerunnable("e2e", fail("viaspec.spec.ts"), ["app/test/deep/deep.ts"], read)).toBe(false);
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), ["app/test/deep/deep.ts"], read)).toBe(true);
    expect(rerunnable("e2e", fail("lazy.spec.ts"), ["app/test/later.ts"], read)).toBe(false); // a literal dynamic import is followed
  });
  it("a spec whose imports cannot be read, a file that is not importable and the config keep the old rule", () => {
    expect(rerunnable("e2e", fail("broken.spec.ts"), checks, read)).toBe(false); // ./nowhere.ts does not resolve
    expect(rerunnable("e2e", fail("computed.spec.ts"), checks, read)).toBe(false); // import(name)
    expect(rerunnable("e2e", fail("gone.spec.ts"), checks, read)).toBe(false); // no such spec in the worktree
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), ["app/test/gallery/index.html"], read)).toBe(false);
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), ["app/test/core-reporter.ts"], read)).toBe(false); // the config's reporter
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), ["app/playwright.config.ts"], read)).toBe(false);
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), ["app/test/unitfind.spec.ts"], read)).toBe(false);
    expect(rerunnable("e2e", fail("unitfind.spec.ts"), checks)).toBe(false); // no reader: any such file blocks
  });
  it("testImports: the spec and its closure under app/test/ (repo paths), cycles ended, src and packages left out; null when unreadable", () => {
    expect(read("unitfind.spec.ts")?.sort()).toEqual(["app/test/helpers.ts", "app/test/unitfind.spec.ts"]);
    expect(read("bksp-grid.spec.ts")?.sort()).toEqual(["app/test/bksp-grid-known.ts", "app/test/bksp-grid.spec.ts", "app/test/entrysweep/checks.ts", "app/test/helpers.ts"]);
    expect(read("cycle.spec.ts")?.sort()).toEqual(["app/test/cy1.ts", "app/test/cy2.ts", "app/test/cycle.spec.ts"]);
    expect(read("broken.spec.ts")).toBeNull();
    expect(read("computed.spec.ts")).toBeNull();
    expect(read("nope.spec.ts")).toBeNull();
  });
  it("the CLI reads the worktree given as its fourth argument", () => {
    const run = (spec: string, changed: string): number => {
      const dir = mkdtempSync(join(tmpdir(), "a284log-"));
      writeFileSync(join(dir, "e2e.log"), fail(spec));
      const r = spawnSync("node", [join(dirname(fileURLToPath(import.meta.url)), "pipeline-logs.ts"), "rerunnable", "e2e", join(dir, "e2e.log"), root], { input: changed, encoding: "utf8" });
      rmSync(dir, { recursive: true, force: true });
      return r.status ?? -1;
    };
    expect(run("unitfind.spec.ts", "app/test/entrysweep/checks.ts\n")).toBe(0);
    expect(run("bksp-grid.spec.ts", "app/test/entrysweep/checks.ts\n")).toBe(1);
  });
});

// A308: a run's e2e red that is only known flaky tests gets the rerun also when the branch changed a shared helper (R1009, run 2247,
// lost a round to approxline.spec.ts). The list: app/test/known-flakes.txt, one "<spec> › <full title>" per line, as flakeLines prints it.
describe("rerunnable: known flaky tests (A308)", () => {
  const fail = (i: number, spec: string, title: string) => `  ${i}) [chromium-phone] › test/${spec}:12:1 › ${title} ────────────\n`;
  const log = (...items: [string, string][]) => `${items.map(([s, t], i) => fail(i + 1, s, t)).join("")}\n  ${items.length} failed\n  300 passed\n`;
  const known = ["a.spec.ts › the view › one", "b.spec.ts › two"];
  const a: [string, string] = ["a.spec.ts", "the view › one"];
  const b: [string, string] = ["b.spec.ts", "two"];
  const helpers = ["app/test/helpers.ts", "app/src/x.ts"];
  const imports = (f: string): string[] => ["app/test/helpers.ts", `app/test/${f}`];

  it("every failure in the list and a changed helper the failing specs import: rerunnable", () => {
    expect(rerunnable("e2e", log(a), helpers, imports)).toBe(false); // no list: as before
    expect(rerunnable("e2e", log(a), helpers, imports, known)).toBe(true);
    expect(rerunnable("e2e", log(a, b), helpers, imports, known)).toBe(true);
    expect(rerunnable("e2e", log(a), helpers, undefined, known)).toBe(true);
  });
  it("one failure not in the list, matched whole: no rerun", () => {
    expect(rerunnable("e2e", log(a, ["c.spec.ts", "three"]), helpers, imports, known)).toBe(false);
    expect(rerunnable("e2e", log(["a.spec.ts", "the view › one more"]), helpers, imports, known)).toBe(false);
    expect(rerunnable("e2e", log(a), helpers, imports, ["a.spec.ts › the view"])).toBe(false); // a prefix is not the title
    expect(rerunnable("e2e", log(["b.spec.ts", "one"]), helpers, imports, known)).toBe(false); // the title of another spec
  });
  it("a title over 200 characters is matched as flakeLines cuts it", () => {
    const l = log(["a.spec.ts", "x".repeat(300)]);
    expect(rerunnable("e2e", l, helpers, imports, flakeLines("e2e", l))).toBe(true);
    // a cut that ends in a space: the list line has none (knownFlakes and editors strip it)
    const s = log(["a.spec.ts", `${"x".repeat(187)} yz`]);
    expect(flakeLines("e2e", s)[0]!.endsWith(" ")).toBe(true);
    expect(rerunnable("e2e", s, helpers, imports, [flakeLines("e2e", s)[0]!.trimEnd()])).toBe(true);
  });
  it("the failing test's own spec changed, or a file that always blocks: no rerun", () => {
    expect(rerunnable("e2e", log(a), ["app/test/a.spec.ts"], imports, known)).toBe(false);
    expect(rerunnable("e2e", log(a, b), [...helpers, "app/test/b.spec.ts"], imports, known)).toBe(false);
    for (const p of ["app/test/known-flakes.txt", "app/test/core-reporter.ts", "app/test/gallery/index.html", "app/playwright.config.ts"]) {
      expect(rerunnable("e2e", log(a), [p], imports, known), p).toBe(false);
    }
  });
  it("the cap, a count mismatch and an interrupted run still block", () => {
    const six = Array.from({ length: FLAKE_CAP + 1 }, (_, i): [string, string] => [`s${i}.spec.ts`, "t"]);
    expect(rerunnable("e2e", log(...six), helpers, imports, six.map(([s, t]) => `${s} › ${t}`))).toBe(false);
    expect(rerunnable("e2e", `${log(a)}  3 failed\n`.replace("  1 failed\n", ""), helpers, imports, known)).toBe(false);
    expect(rerunnable("e2e", `${log(a)}  4 interrupted\n`, helpers, imports, known)).toBe(false);
  });
  it("the CLI reads the worktree's list, skipping # lines; a missing file is an empty list", () => {
    const dir = mkdtempSync(join(tmpdir(), "a308-"));
    const put = (rel: string, text: string): void => {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    };
    put("app/test/helpers.ts", "export {};\n");
    put("app/test/a.spec.ts", 'import "./helpers.ts";\n');
    put("e2e.log", log(a));
    const run = (): number => spawnSync("node", [join(dirname(fileURLToPath(import.meta.url)), "pipeline-logs.ts"), "rerunnable", "e2e", join(dir, "e2e.log"), dir], { input: "app/test/helpers.ts\n", encoding: "utf8" }).status ?? -1;
    expect(run()).toBe(1);
    put("app/test/known-flakes.txt", "# a comment\n# R1023\na.spec.ts › the view › one\n\n");
    expect(run()).toBe(0);
    put("app/test/known-flakes.txt", "# a.spec.ts › the view › one\n");
    expect(run()).toBe(1);
    rmSync(dir, { recursive: true, force: true });
  });
});

// A312: a package that fixes a flake deletes its line (A308), so a branch whose list only lost lines keeps the rerun for an
// unrelated flake (R1024, run 2316; R1036, run 2323). A line phase-1's copy does not hold still blocks: a branch must not list its own red.
describe("rerunnable: a branch that only deletes lines of known-flakes.txt (A312)", () => {
  const dir = mkdtempSync(join(tmpdir(), "a312-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const LIST = "app/test/known-flakes.txt";
  const header = "# the header\n";
  const base = `${header}# R1024\nfit.spec.ts › five rows\n# no fixing row\na.spec.ts › one\n`;
  const cut = `${header}# no fixing row\na.spec.ts › one\n`;
  const git = (...args: string[]): void => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", ...args], { cwd: dir, encoding: "utf8", env });
    if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  };
  const put = (rel: string, text: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  git("init", "-q", "-b", "phase-1");
  put("app/test/plainexact.spec.ts", "export {};\n");
  put("app/test/fit.spec.ts", "export {};\n");
  put(LIST, base);
  git("add", "-A");
  git("commit", "-qm", "init");
  git("checkout", "-q", "-b", "p1/x");
  /** The CLI as pipeline-lib.sh calls it, with `list` as the worktree's known-flakes.txt. */
  const run = (list: string, changed: string[], spec = "plainexact.spec.ts"): number => {
    put(LIST, list);
    put("e2e.log", `  1) [chromium-phone] › test/${spec}:12:1 › (a) CAS: 5/6 ────────────\n\n  1 failed\n  300 passed\n`);
    return spawnSync("node", [join(dirname(fileURLToPath(import.meta.url)), "pipeline-logs.ts"), "rerunnable", "e2e", join(dir, "e2e.log"), dir], { input: `${changed.join("\n")}\n`, encoding: "utf8" }).status ?? -1;
  };

  it("lines only deleted, the failing test in no list and no changed spec: rerunnable", () => {
    expect(run(cut, [LIST])).toBe(0);
    expect(run(header, [LIST, "app/src/x.ts"])).toBe(0);
  });
  it("a test-only branch that also changed another spec: rerunnable", () => {
    expect(run(cut, [LIST, "app/test/fit.spec.ts"])).toBe(0);
  });
  it("a line phase-1's copy does not hold blocks, the failing test's own or any other", () => {
    expect(run(`${base}plainexact.spec.ts › (a) CAS: 5/6\n`, [LIST])).toBe(1);
    expect(run(`${cut}b.spec.ts › two\n`, [LIST])).toBe(1);
    expect(run(base.replace("a.spec.ts › one", "a.spec.ts › one more"), [LIST])).toBe(1);
  });
  it("the other blocks stay: the failing spec changed, the reporter, the config, a file that is not a .ts", () => {
    expect(run(cut, [LIST, "app/test/plainexact.spec.ts"])).toBe(1);
    for (const p of ["app/test/core-reporter.ts", "app/playwright.config.ts", "app/test/gallery/index.html"]) expect(run(cut, [LIST, p]), p).toBe(1);
  });
  it("every failing test listed still passes the A308 rule beside a deletion", () => {
    put("app/test/helpers.ts", "export {};\n");
    put("app/test/a.spec.ts", 'import "./helpers.ts";\n');
    const changed = [LIST, "app/test/helpers.ts"];
    put(LIST, cut);
    put("e2e.log", "  1) [chromium-phone] › test/a.spec.ts:12:1 › one ────────────\n\n  1 failed\n  300 passed\n");
    const r = spawnSync("node", [join(dirname(fileURLToPath(import.meta.url)), "pipeline-logs.ts"), "rerunnable", "e2e", join(dir, "e2e.log"), dir], { input: `${changed.join("\n")}\n`, encoding: "utf8" });
    expect(r.status).toBe(0);
  });
  it("no phase-1 copy to compare with: it blocks", () => {
    git("branch", "-m", "phase-1", "elsewhere");
    try {
      expect(run(cut, [LIST])).toBe(1);
    } finally {
      git("branch", "-m", "elsewhere", "phase-1");
    }
  });
});

describe("app/test/known-flakes.txt (A308)", () => {
  const repo = join(dirname(fileURLToPath(import.meta.url)), "../..");
  /** The `id` and `title` pairs of the data files a spec builds its titles from, named in its text (tests/tasks, tests/core). */
  const dataTitles = (spec: string): { id: string; title: string }[] => {
    const out: { id: string; title: string }[] = [];
    const walk = (v: unknown): void => {
      if (typeof v !== "object" || v === null) return;
      const o = v as Record<string, unknown>;
      if (typeof o["id"] === "string" && typeof o["title"] === "string") out.push({ id: o["id"], title: o["title"] });
      Object.values(o).forEach(walk);
    };
    for (const f of new Set(spec.match(/tests\/(?:tasks|core)\/[\w-]+\.yaml/g) ?? [])) walk(parse(readFileSync(join(repo, f), "utf8")));
    return out;
  };
  /** Whether `title` is one a `test(\`...\`)` template of `spec` gives: each `${...}` any text, the rest literal. */
  const fromTemplate = (spec: string, title: string): boolean => [...spec.matchAll(/\btest\(`((?:[^`\\]|\\.)*)`/g)].some((m) => {
    const parts = m[1]!.split(/\$\{[^}]*\}/).map((p) => p.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&"));
    return parts.join("").length >= 20 && new RegExp(`^${parts.join(".+?")}$`).test(title);
  });
  /** The lines that name no test: the spec is not under app/test/, or the title's last " › " segment is not literally in it. A title
   *  built at run time: a spec that names data files (tasks, benchmark, the core list) needs "<id> ...<title>" of one of them,
   *  any other spec a `test(` template that gives it (a size, a sheet's name). */
  const stale = (lines: string[]): string[] => lines.filter((line) => {
    const m = /^(\S+\.spec\.ts) › (.+)$/.exec(line);
    if (!m || !existsSync(join(repo, "app/test", m[1]!))) return true;
    const spec = readFileSync(join(repo, "app/test", m[1]!), "utf8");
    const last = m[2]!.split(" › ").pop()!;
    if (spec.includes(last)) return false;
    const data = dataTitles(spec);
    return data.length > 0 ? !data.some((d) => last.startsWith(`${d.id} `) && last.includes(d.title)) : !fromTemplate(spec, last);
  });

  it("every line names a test of its spec, once, none a timing test", () => {
    const lines = knownFlakes(repo);
    expect(lines.length).toBeGreaterThan(20);
    expect(stale(lines)).toEqual([]);
    expect(new Set(lines).size).toBe(lines.length);
    expect(lines.filter((l) => isTiming("e2e", { file: l.split(" › ")[0]!, title: l.slice(l.indexOf(" › ") + 3) }))).toEqual([]);
  });
  it("the list check fails on a stale line", () => {
    const bad = [
      "linetouch.spec.ts › a test nobody wrote",
      "gone.spec.ts › a tap puts the caret at the touched term, on a scrolled line too",
      "tasks.spec.ts › ui tasks › u03 (active, ui) A title that is not in tasks.yaml: state and budget",
      "core.spec.ts › core list › c48 A title that is not in core.yaml",
      "settings.spec.ts › fit at 360 × 740: a title that no template gives",
      "linetouch.spec.ts",
    ];
    expect(stale(bad)).toEqual(bad);
    expect(stale(["linetouch.spec.ts › a tap puts the caret at the touched term, on a scrolled line too"])).toEqual([]);
  });
});
