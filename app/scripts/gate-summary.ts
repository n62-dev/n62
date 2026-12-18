// SPDX-License-Identifier: GPL-3.0-or-later
// The pure half of `npm run gate` (scripts/gate.ts): turns Vitest's and Playwright's JSON reports (never their text)
// into one summary line each. Kept apart from gate.ts so a test can feed it fake reports.

import { isTiming } from "./pipeline-logs.ts";

export interface Summary {
  ok: boolean;
  /** The text after `PASS name ` / `FAIL name `, without the duration. */
  detail: string;
}

/** At most this many failing tests are named on a FAIL line; the rest are counted. */
const NAMED = 4;

function failLine(total: number, names: string[], what: string): string {
  const shown = names.slice(0, NAMED).join(", ");
  const more = names.length > NAMED ? `, +${names.length - NAMED} more` : "";
  return `${names.length} of ${total} ${what}: ${shown}${more}`;
}

interface VitestReport {
  numTotalTests?: number;
  numPassedTests?: number;
  numFailedTests?: number;
  numPendingTests?: number;
  testResults?: {
    name?: string;
    status?: string;
    message?: string;
    assertionResults?: { status?: string; fullName?: string }[];
  }[];
}

function base(path: string): string {
  return path.split("/").pop() ?? path;
}

/** Vitest's `--reporter=json`. A file that failed to load has no assertions: it is named by its file. */
export function summarizeVitest(report: unknown): Summary {
  const r = report as VitestReport | null;
  if (!r || typeof r.numTotalTests !== "number" || !Array.isArray(r.testResults)) return { ok: false, detail: "no usable report" };
  const names: string[] = [];
  for (const file of r.testResults) {
    const failedTests = (file.assertionResults ?? []).filter((a) => a.status === "failed");
    for (const a of failedTests) names.push(`${base(file.name ?? "?")} "${a.fullName ?? "?"}"`);
    if (file.status === "failed" && failedTests.length === 0) names.push(`${base(file.name ?? "?")} (did not load)`);
  }
  const files = r.testResults.length;
  if (names.length > 0 || (r.numFailedTests ?? 0) > 0) return { ok: false, detail: failLine(r.numTotalTests, names, "tests failed") };
  if (r.numTotalTests === 0) return { ok: false, detail: "0 tests ran" };
  const skipped = (r.numPendingTests ?? 0) > 0 ? `, ${r.numPendingTests} skipped` : "";
  return { ok: true, detail: `${r.numPassedTests} tests in ${files} files${skipped}` };
}

/** The failed tests of a Vitest report as `{ file, title }` (full path of the file), for the gate's one re-run of a timing test. */
export function vitestFailures(report: unknown): { file: string; title: string }[] {
  const out: { file: string; title: string }[] = [];
  for (const f of (report as VitestReport | null)?.testResults ?? [])
    for (const a of f.assertionResults ?? []) if (a.status === "failed") out.push({ file: f.name ?? "?", title: a.fullName ?? "?" });
  return out;
}

interface PwSpec {
  title?: string;
  file?: string;
  ok?: boolean;
  line?: number;
}
interface PwSuite {
  specs?: PwSpec[];
  suites?: PwSuite[];
}
interface PwReport {
  stats?: { expected?: number; unexpected?: number; flaky?: number; skipped?: number };
  suites?: PwSuite[];
  errors?: { message?: string }[];
}

/** The failing specs of a Playwright report as `file:line` (all of them, in order). */
export function playwrightFailures(report: unknown): string[] {
  const out: string[] = [];
  const walk = (s: PwSuite): void => {
    for (const spec of s.specs ?? []) if (spec.ok === false) out.push(`${base(spec.file ?? "?")}:${spec.line ?? 0}`);
    for (const c of s.suites ?? []) walk(c);
  };
  for (const s of (report as PwReport | null)?.suites ?? []) walk(s);
  return out;
}

/** The failing specs of a Playwright report with file, line and title. */
export function playwrightFailedSpecs(report: unknown): { file: string; line: number; title: string }[] {
  const out: { file: string; line: number; title: string }[] = [];
  const walk = (s: PwSuite): void => {
    for (const spec of s.specs ?? []) if (spec.ok === false) out.push({ file: base(spec.file ?? "?"), line: spec.line ?? 0, title: spec.title ?? "" });
    for (const c of s.suites ?? []) walk(c);
  };
  for (const s of (report as PwReport | null)?.suites ?? []) walk(s);
  return out;
}

/** The gate re-runs failed tests once and alone only when every one is a wall-clock test that the pipeline's `isTiming` accepts (one list, not two). */
export function retryable(check: "vitest" | "e2e", failed: readonly { file: string; title: string }[]): boolean {
  return failed.length > 0 && failed.every((f) => isTiming(check, f));
}

interface PwTest {
  expectedStatus?: string;
  status?: string;
}

/** `CORE <passed>/<active> (known <k>, needs <n>)` from a Playwright JSON report, counted as test/core-reporter.ts counts; null without core cases. */
export function coreCount(report: unknown): string | null {
  let passed = 0, active = 0, known = 0, needs = 0, seen = 0;
  const walk = (s: PwSuite & { specs?: (PwSpec & { tests?: PwTest[] })[] }): void => {
    for (const spec of s.specs ?? []) {
      if (base(spec.file ?? "") !== "core.spec.ts" || !/^c\d\d /.test(spec.title ?? "")) continue;
      for (const t of spec.tests ?? []) {
        seen++;
        if (t.status === "skipped") needs++;
        else if (t.expectedStatus === "failed") known++;
        else {
          active++;
          if (t.status === "expected" || t.status === "flaky") passed++;
        }
      }
    }
    for (const c of s.suites ?? []) walk(c);
  };
  for (const s of (report as PwReport | null)?.suites ?? []) walk(s);
  return seen === 0 ? null : `CORE ${passed}/${active} (known ${known}, needs ${needs})`;
}

/** Playwright's `--reporter=json`. */
export function summarizePlaywright(report: unknown): Summary {
  const r = report as PwReport | null;
  if (!r || !r.stats) return { ok: false, detail: "no usable report" };
  const { expected = 0, unexpected = 0, flaky = 0, skipped = 0 } = r.stats;
  const total = expected + unexpected + flaky + skipped;
  const failed = playwrightFailures(r);
  if (unexpected > 0 || failed.length > 0) return { ok: false, detail: failLine(total, failed.length > 0 ? failed : Array(unexpected).fill("?"), "failed") };
  if ((r.errors?.length ?? 0) > 0) return { ok: false, detail: `${r.errors?.length} errors outside tests: ${(r.errors?.[0]?.message ?? "").split("\n")[0]}` };
  if (expected + flaky === 0) return { ok: false, detail: "0 tests ran" };
  const extra = (flaky > 0 ? `, ${flaky} flaky` : "") + (skipped > 0 ? `, ${skipped} skipped` : "") + (coreCount(r) ? `, ${coreCount(r)}` : "");
  return { ok: true, detail: `${expected + flaky} of ${total}${extra}` };
}

/** `PASS typecheck 0 errors (12 s)` / `FAIL e2e 2 of 214 failed: a.spec.ts:40, … (3 min)`. */
export function formatLine(name: string, s: Summary, ms: number): string {
  return `${s.ok ? "PASS" : "FAIL"} ${name} ${s.detail} (${duration(ms)})`;
}

export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
}

/** svelte-check's counts: `COMPLETED 578 FILES 0 ERRORS 0 WARNINGS …` (its machine output, what CI shows) or `svelte-check found 0 errors and 0 warnings`. */
export function summarizeTypecheck(out: string, exitCode: number): Summary {
  const m = /found (\d+) errors? and (\d+) warnings?/.exec(out) ?? /(\d+) ERRORS (\d+) WARNINGS/.exec(out);
  if (!m) return { ok: false, detail: exitCode === 0 ? "no count in the output" : `exit ${exitCode}, no count in the output` };
  const errors = Number(m[1]);
  const warnings = Number(m[2]);
  const ok = exitCode === 0 && errors === 0 && warnings === 0;
  return { ok, detail: `${errors} errors${warnings > 0 ? `, ${warnings} warnings` : ""}` };
}

/** The golden gate ends with `GOLDEN GATE PASSED`, or `GOLDEN GATE FAILED: <stages>`. */
export function summarizeGolden(out: string, exitCode: number): Summary {
  if (exitCode === 0 && /GOLDEN GATE PASSED/.test(out)) {
    // G43: the invariants stage's count rides on the line
    const inv = /PASS invariants: (\d+) inputs.*?; (\d+) known failures/.exec(out);
    return { ok: true, detail: inv ? `GOLDEN GATE PASSED (invariants: ${inv[1]} inputs, ${inv[2]} known failures)` : "GOLDEN GATE PASSED" };
  }
  const failed = /GOLDEN GATE FAILED: (.*)/.exec(out);
  if (failed) return { ok: false, detail: `stages failed: ${failed[1]}` };
  return { ok: false, detail: `exit ${exitCode}, no GOLDEN GATE PASSED: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 120) ?? ""}` };
}

/** The oracle sweep (G61, scripts/sweep.ts) ends with `SWEEP PASSED: <counts>; <known/new/now passing>`, or `SWEEP FAILED: …`. */
export function summarizeSweep(out: string, exitCode: number): Summary {
  const last = out.trim().split("\n").filter((l) => /^SWEEP (PASSED|FAILED)/.test(l)).slice(-1)[0];
  if (exitCode === 0 && last?.startsWith("SWEEP PASSED")) {
    const m = /(\d+) runs of (\d+) trees.*?(\d+) numbers judged.*?total ([\d.]+) s; (\d+) known failures/.exec(last);
    return { ok: true, detail: m ? `${m[1]} runs, ${m[3]} numbers judged, ${m[5]} known failures, sweep ${m[4]} s` : "SWEEP PASSED" };
  }
  const news = out.split("\n").filter((l) => /^ {2}sweep (NEW|NOW PASSING)/.test(l)).map((l) => l.trim().slice(6, 110));
  const tail = last ? last.replace(/^SWEEP FAILED: .*?; (\d+ known failures)/, "$1").slice(0, 100) : `exit ${exitCode}: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 100) ?? ""}`;
  return { ok: false, detail: news.length > 0 ? `${news.length} to look at: ${news.slice(0, 2).join(" | ")}; ${tail}` : tail };
}

/** G62: the sequence sweep (scripts/seqsweep.ts) ends in `SEQ PASSED|FAILED: <n> sequences …, total <s> s; <k> known failures, …`; the lines before it name each NEW or NOW PASSING one. */
export function summarizeSeqSweep(out: string, exitCode: number): Summary {
  const last = out.trim().split("\n").filter((l) => /^SEQ (PASSED|FAILED)/.test(l)).slice(-1)[0];
  if (exitCode === 0 && last?.startsWith("SEQ PASSED")) {
    const m = /(\d+) sequences.*?(\d+) reads checked.*?total ([\d.]+) s; (\d+) known failures/.exec(last);
    return { ok: true, detail: m ? `${m[1]} sequences, ${m[2]} reads checked, ${m[4]} known failures, ${m[3]} s` : "SEQ PASSED" };
  }
  const news = out.split("\n").filter((l) => /^ {2}seq (NEW|NOW PASSING)/.test(l)).map((l) => l.trim().slice(4, 110));
  const tail = last ? last.replace(/^SEQ FAILED: .*?; (\d+ known failures)/, "$1").slice(0, 100) : `exit ${exitCode}: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 100) ?? ""}`;
  return { ok: false, detail: news.length > 0 ? `${news.length} to look at: ${news.slice(0, 2).join(" | ")}; ${tail}` : tail };
}

/** G64: the CAS check-back (scripts/casback.ts) ends in `CASBACK PASSED|FAILED: <n> questions …, <c> checked, <s> skipped as not checkable, <f> failed, total <t> s; <k> known failures, …`. */
export function summarizeCasBack(out: string, exitCode: number): Summary {
  const last = out.trim().split("\n").filter((l) => /^CASBACK (PASSED|FAILED)/.test(l)).slice(-1)[0];
  if (exitCode === 0 && last?.startsWith("CASBACK PASSED")) {
    const m = /(\d+) checked, (\d+) skipped as not checkable, (\d+) failed, total ([\d.]+) s; (\d+) known failures/.exec(last);
    return { ok: true, detail: m ? `${m[1]} checked, ${m[2]} skipped, ${m[3]} failed (${m[5]} known), ${m[4]} s` : "CASBACK PASSED" };
  }
  const news = out.split("\n").filter((l) => /^ {2}casback (NEW|NOW PASSING)/.test(l)).map((l) => l.trim().slice(9, 110));
  const tail = last ? last.replace(/^CASBACK FAILED: .*?; (\d+ known failures)/, "$1").slice(0, 100) : `exit ${exitCode}: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 100) ?? ""}`;
  return { ok: false, detail: news.length > 0 ? `${news.length} to look at: ${news.slice(0, 2).join(" | ")}; ${tail}` : tail };
}

/** G215: the pydiff stage (scripts/pydiff.ts) ends in `PYDIFF PASSED: <g> groups, <n> rows: <c> compared at 12 digits, <k> not
 *  translated; <versions>; total <s> s` or `PYDIFF FAILED: <p> problems; …`; each problem before it is `  pydiff <group>: line <n>: …`. */
export function summarizePyDiff(out: string, exitCode: number): Summary {
  const last = out.trim().split("\n").filter((l) => /^PYDIFF (PASSED|FAILED)/.test(l)).slice(-1)[0];
  if (exitCode === 0 && last?.startsWith("PYDIFF PASSED")) {
    const m = /(\d+) rows: (\d+) compared at (\d+) digits, (\d+) not translated;.*total ([\d.]+) s/.exec(last);
    return { ok: true, detail: m ? `${m[2]} of ${m[1]} rows agree at ${m[3]} digits, ${m[4]} not translated, ${m[5]} s` : "PYDIFF PASSED" };
  }
  const problems = out.split("\n").filter((l) => l.startsWith("  pydiff ")).map((l) => l.slice(9, 150));
  const tail = last ? last.replace(/;.*$/, "").slice(0, 160) : `exit ${exitCode}: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 100) ?? ""}`;
  return { ok: false, detail: problems.length > 0 ? `${problems.slice(0, 2).join(" | ")}; ${tail}` : tail };
}

/** The view sweep (G63, scripts/viewsweep.ts) ends with `VIEWSWEEP PASSED: <counts>; <known/new/now passing>`, or `VIEWSWEEP FAILED: …`. */
export function summarizeViewSweep(out: string, exitCode: number): Summary {
  const last = out.trim().split("\n").filter((l) => /^VIEWSWEEP (PASSED|FAILED)/.test(l)).slice(-1)[0];
  if (exitCode === 0 && last?.startsWith("VIEWSWEEP PASSED")) {
    const m = /(\d+) expressions.*?(\d+) comparisons, total ([\d.]+) s; (\d+) known failures/.exec(last);
    return { ok: true, detail: m ? `${m[1]} expressions, ${m[2]} comparisons, ${m[4]} known failures, ${m[3]} s` : "VIEWSWEEP PASSED" };
  }
  const news = out.split("\n").filter((l) => /^ {2}viewsweep (NEW|NOW PASSING)/.test(l)).map((l) => l.trim().slice(10, 110));
  const tail = last ? last.replace(/^VIEWSWEEP FAILED: .*?; (\d+ known failures)/, "$1").slice(0, 100) : `exit ${exitCode}: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 100) ?? ""}`;
  return { ok: false, detail: news.length > 0 ? `${news.length} to look at: ${news.slice(0, 2).join(" | ")}; ${tail}` : tail };
}

/** G800: the unit sweep (scripts/unitsweep.ts) ends in `UNITSWEEP PASSED|FAILED: <r> runs of <c> cases (seed <s>), <t> s; <k> known failures, <n> new, <p> now passing[ (over 30 s)]`; the lines before it name each NEW or NOW PASSING one. */
export function summarizeUnitSweep(out: string, exitCode: number): Summary {
  const last = out.trim().split("\n").filter((l) => /^UNITSWEEP (PASSED|FAILED)/.test(l)).slice(-1)[0];
  const m = last && /(\d+) runs of (\d+) cases \(seed \d+\), ([\d.]+) s; (\d+) known failures/.exec(last);
  if (exitCode === 0 && last?.startsWith("UNITSWEEP PASSED")) return { ok: true, detail: m ? `${m[2]} cases, ${m[1]} runs, ${m[4]} known failures, ${m[3]} s` : "UNITSWEEP PASSED" };
  const news = out.split("\n").filter((l) => /^ {2}unitsweep (NEW|NOW PASSING)/.test(l)).map((l) => l.trim().slice(10, 110));
  const tail = last ? last.replace(/^UNITSWEEP FAILED: .*?; (\d+ known failures)/, "$1").slice(0, 100) : `exit ${exitCode}: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 100) ?? ""}`;
  return { ok: false, detail: news.length > 0 ? `${news.length} to look at: ${news.slice(0, 2).join(" | ")}; ${tail}` : tail };
}

/** G110: the Find census (scripts/findcensus.ts) ends in `FINDCENSUS PASSED|FAILED: <n> runs of <m> inputs (…): <class counts>; …; total <s> s; <k> findings filed, …`; the lines before it name each CHANGED, NEW, GONE or NOW PASSING one. */
export function summarizeFindCensus(out: string, exitCode: number): Summary {
  const last = out.trim().split("\n").filter((l) => /^FINDCENSUS (PASSED|FAILED)/.test(l)).slice(-1)[0];
  if (exitCode === 0 && last?.startsWith("FINDCENSUS PASSED")) {
    const m = /(\d+) runs of (\d+) inputs.*?total ([\d.]+) s; (\d+) findings filed/.exec(last);
    return { ok: true, detail: m ? `${m[1]} runs of ${m[2]} inputs, ${m[4]} findings filed, ${m[3]} s` : "FINDCENSUS PASSED" };
  }
  const news = out.split("\n").filter((l) => /^ {2}findcensus (CHANGED|NEW|GONE|NOW PASSING)/.test(l)).map((l) => l.trim().slice(11, 110));
  const tail = last ? last.replace(/^FINDCENSUS FAILED: .*?; (\d+ findings filed)/, "$1").slice(0, 100) : `exit ${exitCode}: ${out.trim().split("\n").slice(-1)[0]?.slice(0, 100) ?? ""}`;
  return { ok: false, detail: news.length > 0 ? `${news.length} to look at: ${news.slice(0, 2).join(" | ")}; ${tail}` : tail };
}

/** The size test exits 1 over a budget and lists each failure indented after `size-check FAILED:`. */
export function summarizeSize(out: string, exitCode: number): Summary {
  if (exitCode === 0) return { ok: true, detail: "inside the budgets" };
  const lines = out.split("\n");
  const at = lines.findIndex((l) => l.includes("size-check FAILED"));
  const bad = at < 0 ? [] : lines.slice(at + 1).filter((l) => l.startsWith("  ")).map((l) => l.trim().slice(0, 100));
  return { ok: false, detail: bad.length > 0 ? `${bad.length} over: ${bad.slice(0, 3).join("; ")}` : `exit ${exitCode}` };
}

/** `node tools/docs-check.mjs` (S7): its last line is the summary; on a failure the lines before it name each one. */
export function summarizeDocs(out: string, exitCode: number): Summary {
  const lines = out.split("\n").map((l) => l.trim()).filter((l) => l !== "");
  const last = lines.at(-1) ?? "";
  if (exitCode === 0 && last.startsWith("docs ok: ")) return { ok: true, detail: last.slice("docs ok: ".length) };
  const failures = lines.filter((l) => /^(link|path|budget|package): /.test(l));
  if (failures.length === 0) return { ok: false, detail: `exit ${exitCode}` };
  return { ok: false, detail: `${failures.length} failed: ${failures.slice(0, 3).map((l) => l.slice(0, 100)).join("; ")}` };
}

/** Engine-side, parser, unit or Find code: what the golden gate checks (CLAUDE.md: every engine build; brief section 8a step 3). */
export const goldenPaths: readonly RegExp[] = [/^engine\/giac\//, /^app\/src\/engine\//, /^app\/src\/input\//, /^app\/src\/units\//, /^app\/scripts\/unit-case\.ts$/, /^tests\/golden\//, /^app\/scripts\/(golden\.ts|golden\/.*\.ts|golden-[a-z-]+\.ts|invariants\.ts|calls-budget\.ts|behaviour-diff\.ts|sweep\.ts|seqsweep\.ts|casback\.ts|viewsweep\.ts|findcensus\.ts)$/, /^find\//, /^tools\/find-index\//, /^tools\/probes\/(giac-check\.mjs|giaccheck\/|sweep\/|casback\/)/, /^tests\/engine\//];
/** Find data or its generator: the Find index must be generated again. */
export const indexPaths: readonly RegExp[] = [/^find\//, /^tools\/find-index\//];

export const selectsGolden = (files: readonly string[]): boolean => files.some((f) => goldenPaths.some((p) => p.test(f)));
export const regeneratesIndex = (files: readonly string[]): boolean => files.some((f) => indexPaths.some((p) => p.test(f)));

/** A306: the pwa stage's preview-server port: PW_PWA_PORT, else the e2e port + 100 (the pipeline's rule: pwa_port), else null (the config's own default). */
export function pwaPort(env: Record<string, string | undefined>): string | null {
  if (env["PW_PWA_PORT"]) return env["PW_PWA_PORT"];
  const e2e = Number(env["PW_PORT"]);
  return Number.isInteger(e2e) && e2e > 0 ? String(e2e + 100) : null;
}
