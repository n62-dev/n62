// SPDX-License-Identifier: GPL-3.0-or-later
// What failed in a check log of scripts/pipeline.sh, and whether it was only a wall-clock test (TIMING_CHECKS in
// pipeline.sh). The shell calls this file:
//   node app/scripts/pipeline-logs.ts items <vitest|e2e|golden> <log>   # one "file<TAB>title" per failing item
//   node app/scripts/pipeline-logs.ts files <vitest|e2e|golden> <log>   # the failing files, sorted, unique
//   node app/scripts/pipeline-logs.ts timing <vitest|e2e|golden> <log>  # exit 0 when every failing item is a timing test
//   node app/scripts/pipeline-logs.ts mismatch <vitest|e2e> <log>      # prints the message, exit 0, when the parsed count differs from the runner's own
//   <changed files, one per line on stdin> | node app/scripts/pipeline-logs.ts rerunnable e2e <log> [<worktree>]   # A129: exit 0 when the failures may be flakes (A284: the worktree's specs say which changed test modules they import; A308: its app/test/known-flakes.txt; A312: and phase-1's copy of it)
//   node app/scripts/pipeline-logs.ts flakelines e2e <log>             # A129: one "<spec> › <title>" per failing test, cut to 200 characters
//   node app/scripts/pipeline-logs.ts names <vitest|e2e|golden> <log>  # A130: line 1 the log line's text, line 2 every failing test; exit 1, no output, when none is parsed
// Only erasable TypeScript syntax (Node runs this file).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

export type Check = "vitest" | "e2e" | "golden";
export interface Item {
  file: string;
  title: string;
  /** golden steps only: the fast clock stopped the case (A322). */
  stopped?: true;
}

/** Removes ANSI escape sequences (colour codes do not match a plain `^ *FAIL`). */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "");
}

/** The failing items of a check log. */
export function failedItems(check: Check, log: string): Item[] {
  const lines = stripAnsi(log).split(/\r?\n/);
  const items: Item[] = [];
  if (check === "vitest") {
    for (const l of lines) {
      const m = /^\s*FAIL\s+(\S+\.test\.ts)\s*(?:>\s*(.*))?$/.exec(l);
      if (m) items.push({ file: m[1]!, title: (m[2] ?? "").trim() });
    }
    // a suite that fails to load: "FAIL  src/x.test.ts [ src/x.test.ts ]" (no "> title")
    for (const l of lines) {
      const m = /^\s*FAIL\s+(\S+\.test\.ts)\s*\[/.exec(l);
      if (m && !items.some((i) => i.file === m[1])) items.push({ file: m[1]!, title: "" });
    }
    // a file listed as failed without a FAIL line of its own
    for (const l of lines) {
      const m = /^\s*❯\s+(\S+\.test\.ts)\b.*\bfailed\b/.exec(l);
      if (m && !items.some((i) => i.file === m[1])) items.push({ file: m[1]!, title: "" });
    }
  } else if (check === "e2e") {
    for (const l of lines) {
      const m = /^\s*\d+\)\s+\[[^\]]*\]\s+›\s+(?:test\/)?([^\s:]+\.spec\.ts):\d+:\d+\s+›\s+(.*?)\s*(?:─+)?\s*$/.exec(l);
      if (m) items.push({ file: m[1]!, title: m[2]! });
    }
  } else {
    for (const l of lines) {
      const m = /^FAIL\s+([^:\s]+):\s*(.*)$/.exec(l);
      if (!m) continue;
      const parts = m[1] === "steps" ? stepsItems(lines, m[2]!) : m[1] === "flags" ? flagsItems(m[2]!) : m[1] === "precision" ? precisionItems(lines, m[2]!) : null;
      if (parts) items.push(...parts); else items.push({ file: m[1]!, title: m[2]! });
    }
  }
  return items;
}

/** A51: the golden `steps` stage fails with one line per new finding above its FAIL line ("  steps <stage> <id> [kind] ..."):
 *  one item per finding (title "<stage>/<id>"). The "  steps known (...)" and "  steps pending:" lines are not findings, and
 *  the stage line ends in "N new findings, N known, N pending" (G137f1; G153f1). Null (the stage as one item) when its canary
 *  failed or the findings printed are not the number the stage counted. */
function stepsItems(lines: string[], title: string): Item[] | null {
  const n = /: (\d+) new findings, \d+ known(?:, \d+ pending)?$/.exec(title);
  if (!n || !title.startsWith("PASS step-budget-test")) return null;
  // A322: the cases whose "display" line shows the fast clock's stop; their mark and copy lines follow from it
  const stopped = new Set(lines.flatMap((l) => {
    const m = /^ {2}steps (\S+) (\S+) \[display\] .*, device "(.*)"$/.exec(l);
    return m && isStopText(m[3]!) ? [`${m[1]}/${m[2]}`] : [];
  }));
  const found = lines.flatMap((l): Item[] => {
    const m = /^ {2}steps (?!known |pending: )(\S+) (\S+) \[/.exec(l);
    if (!m) return [];
    const id = `${m[1]}/${m[2]}`;
    return [{ file: "steps", title: id, ...(stopped.has(id) ? { stopped: true as const } : {}) }];
  });
  return found.length === Number(n[1]) && found.length > 0 ? found : null;
}

/** G153f1: the golden `precision` stage fails with "n/m active match; ..." and one line per failing active case above it
 *  ("  precision <id>: <problem>; <problem>", app/scripts/golden/precision.ts; a pending case's line reads "<id>: pending").
 *  One item per failing case (title "<id>: <problems>"); null (the stage as one item) when the lines printed are not m - n. */
function precisionItems(lines: string[], title: string): Item[] | null {
  const n = /^(\d+)\/(\d+) active match/.exec(title);
  if (!n) return null;
  const found = lines.flatMap((l) => {
    const m = /^ {2}precision (\S+): (?!pending\b)(.*)$/.exec(l);
    return m ? [{ file: "precision", title: `${m[1]}: ${m[2]}` }] : [];
  });
  return found.length === Number(n[2]) - Number(n[1]) && found.length > 0 ? found : null;
}

/** A51: the golden `flags` stage joins the last lines of its sub-tests with " | "; a sub-test that failed is a segment
 *  "FAIL <file>: ..." (app/scripts/golden/engine.ts). One item per such segment (title "<file>: ..."); null when none. */
function flagsItems(title: string): Item[] | null {
  const failed = title.split(" | ").flatMap((seg) => {
    const m = /^FAIL (\S+?): (.*)$/.exec(seg);
    return m ? [{ file: "flags", title: `${m[1]}: ${m[2]}` }] : [];
  });
  return failed.length > 0 ? failed : null;
}

/** A shown text that is Home's stop: the clock ran out (a precision record has "error: " before it). */
export const isStopText = (shown: string): boolean => /^(?:error: )?Stopped: it took too long$/.test(shown);
/** A322 (run 2510, R1065, 2026-12-26 14:04, a UI package): cases that stop on the 8× clock under load. They count only when
 *  stopped; a value or a mark that differs without a stop stays a failure. */
const STEPS_STOP_ITEMS = [
  "home/g322-solve-ineq-x3-x-1-lt",
  "precision/g322-solve-ineq-x3-x-1-lt-30",
  "precision/g331-evalf-simplify-asinh-cbrt2-pow-pi-30",
  "precision/g864-int-sqrt-one-minus-x-sq-cubed-neg2-2",
];
/** Golden steps cases that differ between the real clock and the 8× fast one only under load: Home's 300 ms budget (the
 *  agreement run of chisquare_icdf, the doubling of sin(10^2000)) is read from performance.now (A51, 3 runs at load 20-30);
 *  F665's underflow case; and STEPS_STOP_ITEMS. */
export const STEPS_LOAD_ITEMS = new Set([
  "precision/prec-g44f2f1-chisquare_icdf-1-0.95-12",
  "precision/prec-G23-sin-1e2000",
  // A328: F665 skips the underflow check past Home's 2 s, so this case reads 0 with ⚠, no stop, from a clock ×9 on (×8 on the
  // pages run of v0.1.0-preview.9, 52624883624). The line goes when F665 is fixed.
  "home/g84-underflow-deg-exp-cosh-asin",
  ...STEPS_STOP_ITEMS,
]);
/** Whether a steps finding of the case `title` ("<stage>/<id>") is load's doing; `stopped`: the fast clock stopped the case. */
export const isStepsLoad = (title: string, stopped: boolean): boolean => STEPS_LOAD_ITEMS.has(title) && (stopped || !STEPS_STOP_ITEMS.includes(title));
/** Golden flags sub-tests that run out of golden/engine.ts's spawnSync timeout under load: 40 gunzips of the Giac tarball. */
export const FLAGS_LOAD_ITEMS = /^(?:patch-canary\.ts|canaries\.mjs): timed out after \d+ s$/;
/** Golden precision cases of factorial(10^6) that miss their budgetMs under load (G153f1: 2119 ms against 2000 at load,
 *  well inside it alone): the miss, and at most the stop it gives ("got error: Stopped: it took too long, expect ..."). */
const PRECISION_LOAD_ITEMS = /^g58-factorial-\S+: took \d+ ms > budgetMs \d+(?:; got error: Stopped: it took too long, expect [^;]*)?$/;

/** The wall-clock e2e tests, one place (A281f1): isTiming reads them (a failure of only these is run once more, A25/A51), and
 *  playwright.config.ts runs them in a project of their own, after the main one, with one worker (E2E_TIMING_GREP), so the
 *  parallel files never run beside them. `title` matches the test's title as the log gives it (describes joined by " › ").
 *  Solve's persistence, copy.spec's clipboard poll and Working…'s 150 ms (A25); and what #1645 lost to load once the
 *  clipboard lock was gone (A281): the kept line of R34's kills (the 1 s cap on its read, entry/controller.ts; backlog "Flaky (R255f2)"),
 *  MathLive's late focus of a unit slot, a 30 ms job against the dash's 150 ms, the engine running a library's tests within
 *  an expect's 5 s, the first sheet's lazy chunk, the Menu's rows' code held back. And the fold hint's ⌄-to-fold bound of 2.5 s
 *  (R989f1: #2076 took 2690 ms; the 1.7 s hint, its lazy chunk and the test's round trips). */
export const E2E_TIMING: readonly { file: string; title: RegExp }[] = [
  { file: "working.spec.ts", title: /Esc stops a job before Working… shows|a job shows Working… and Cancel only after 150 ms/ },
  { file: "solve.spec.ts", title: /equations and values are stored|kept across a reload/ },
  { file: "copy.spec.ts", title: /copy → paste gives the value back/ },
  // the kept line read under EntryController.load's 1 s cap (A281f1: F30 lost its line once at 16 workers; not the cap's own test).
  // R840f2: the six R302 tests too (a cell edit, a hide, a kill): at 16 workers the read outlasted the cap and the relaunch showed
  // an empty line, twice on R840f1; a branch that touches persist.spec.ts gets no flake rerun, so they run in the quiet project
  { file: "persist.spec.ts", title: /survives a kill \(F30\)|Home and CAS share one line|keys typed while the kept line loads|a hide while the field still loads after a kill|R255: a kept 5|R255f1: 5 then the units key|R302: a cell edit keeps the user's line through a kill/ },
  { file: "unittap.spec.ts", title: /a tap on the reading, then the hardware key m, still types into the slot/ },
  { file: "entrydash.spec.ts", title: /a job under 50 ms never shows the dash/ },
  { file: "library.spec.ts", title: /from the clipboard: beams\.txt imports/ },
  { file: "sheetsview.spec.ts", title: /\(a\) Base: the sheet lies in the history area/ },
  { file: "startcut.spec.ts", title: /Menu, then 3, typed before the Menu's rows' code is in/ },
  { file: "hints.spec.ts", title: /\(a\) the first ⌄ tap shows the hint with its card/ },
];

/** E2E_TIMING as Playwright `grep` patterns: its grep title is the file path under testDir, the describes and the title,
 *  joined by spaces (" › " in the log), so a title pattern is matched after its file's name. */
const escapeRe = (s: string): string => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
export const E2E_TIMING_GREP: RegExp[] = E2E_TIMING.map((t) => new RegExp(`(?:^|[ /])${escapeRe(t.file)} .*(?:${t.title.source})`));

/** A wall-clock test: the Find 16 ms/key test, the golden units p95 bar, the golden invariants 60 s limit (G154f1), the golden steps cases of STEPS_LOAD_ITEMS and two flags sub-tests (A51), the g58-factorial precision cases that only missed their budgetMs (G153f1), the e2e tests of E2E_TIMING, the G78 timing case, Home's acos deadline, the Area test with its check interrupted (A322), the G83 library restore and first call, the Esc-before-Working test; FLAKES 1: G39's 3*int(1/x), the CAS -> Home budget, 10^1000000+7, the parser fuzz, Working… after 150 ms.
 *  The golden g58-factorial cases count only when every failing case line of the precision stage (m - n of them) is such a
 *  miss; a value or mark mismatch, or another case id, is not timing (G153f1). */
export function isTiming(check: Check, item: Item): boolean {
  if (check === "vitest") {
    return (item.file.endsWith("find/queries.test.ts") && /takes well under/.test(item.title)) ||
      (item.file.endsWith("engine/novalue.test.ts") && /timing case/.test(item.title)) ||
      (item.file.endsWith("engine/homeDeadline.test.ts") && /(?:^|> )acos\(120\^\(5\/2\+5\)\) answers/.test(item.title)) ||
      (item.file.endsWith("engine/library.test.ts") && /restore\(\) of the 200 takes under 50 ms/.test(item.title)) ||
      // A322 (run 2498, R1074, 2026-12-26 05:29, a route and keys package): the 5 s test timeout under 3-lane load
      (item.file.endsWith("engine/analysisArea.test.ts") && /1\/x on 0\.\.1 with the exact integral and the check interrupted/.test(item.title)) ||
      // F106 (FLAKES 78): its 1 ms Giac timeout races the interrupt under load
      (item.file.endsWith("engine/flags.test.ts") && /G102: a Digits set right after an interrupted call/.test(item.title)) ||
      // FLAKES 1 (2026-10-26, load 20-40): Giac's 1.5 s clock, a 2 s total, the 5 s test timeout
      (item.file.endsWith("engine/converge.test.ts") && /Home and CAS refuse 3\*int\(1\/x,x,-1,1\)\+1$/.test(item.title)) ||
      (item.file.endsWith("engine/host.test.ts") && /switching CAS -> Home restores Home's 300 ms budget/.test(item.title)) ||
      (item.file.endsWith("engine/valueKind.test.ts") && /10\^1000000\+7 is exact/.test(item.title)) ||
      // G403f2: the growth and ceiling checks of a long chain of terms, in the 30000-term tests
      (item.file.endsWith("engine/literalPrec.test.ts") && /terms: phase-1's start, no throw/.test(item.title)) ||
      (item.file.endsWith("input/fuzz.test.ts") && /20000 random token strings parse or fail/.test(item.title));
  }
  if (check === "e2e") return E2E_TIMING.some((t) => t.file === item.file && t.title.test(item.title));
  if (item.file === "steps") return isStepsLoad(item.title, item.stopped === true);
  if (item.file === "flags") return FLAGS_LOAD_ITEMS.test(item.title);
  if (item.file === "precision") return PRECISION_LOAD_ITEMS.test(item.title);
  // units: every case matched (n/n) and only the p95 bar was missed
  const m = /(\d+)\/(\d+) match/.exec(item.title);
  if (item.file === "units") return !!m && m[1] === m[2] && /p95 [\d.]+ ms \(≤/.test(item.title);
  // invariants (G154f1; 71.9 s against 60 under the other lane, 42.8 s alone): no new failure and none now passing, and
  // only the seconds limit at the line's end was missed. G324f2: the limit is decimal and followed by ", <n> ms per input"
  // since G324f1 (invariantsLine in app/scripts/golden/invariants.ts builds the line; the test feeds its output here).
  const inv = /; \d+ known failures, 0 new, 0 now passing; ([\d.]+) s \(< ([\d.]+)(?:, \d+ ms per input)?\)$/.exec(item.title);
  return item.file === "invariants" && !!inv && Number(inv[1]) >= Number(inv[2]);
}

/** The runner's own failure count against the items we parsed (vitest: failed files; e2e: failed tests); null when they agree or there is no summary. */
export function countMismatch(check: Check, log: string): string | null {
  const items = failedItems(check, log);
  const text = stripAnsi(log);
  if (check === "vitest") {
    const m = /Test Files\s+(\d+) failed/.exec(text);
    const parsed = new Set(items.map((i) => i.file)).size;
    return m && Number(m[1]) !== parsed ? `parsed ${parsed} failing files, vitest says ${m[1]} failed` : null;
  }
  if (check === "e2e") {
    const m = /^\s*(\d+) failed\s*$/m.exec(text);
    return m && Number(m[1]) !== items.length ? `parsed ${items.length} failing tests, Playwright says ${m[1]} failed` : null;
  }
  return null;
}

/** True when something failed and every failing item is a timing test. */
export function onlyTiming(check: Check, log: string): boolean {
  const items = failedItems(check, log);
  // the summary counts what failed: if we found fewer, something failed that we did not see
  if (countMismatch(check, log) !== null) return false;
  return items.length > 0 && items.every((i) => isTiming(check, i));
}

/** A129: the most failing e2e tests that still get one rerun. */
export const FLAKE_CAP = 5;

/** A284: the files under app/test/ the Playwright run itself loads, whatever a spec imports (the config's reporter). */
const TEST_ALWAYS = new Set(["app/test/core-reporter.ts"]);

/** A284: a spec's imports. The repo paths (app/test/...) of the spec and of every file under app/test/ it reaches through static
 *  `import ... from "./x"`, `export ... from`, `import "./x"` and `import("./x")` with a literal relative path (read from `root`, the
 *  worktree; `file` as the log gives it, relative to app/test/). Bare packages, absolute paths (the browser-side loads of the app's modules),
 *  paths out of app/test/ and a dynamic import of a variable with `@vite-ignore` (the app's modules, loaded in the page) are not
 *  test files and are left out. Null when it cannot tell: the spec is missing, a relative path under app/test/ does not resolve to a
 *  file, or a dynamic import of a variable has no `@vite-ignore`. */
export function testImports(root: string, file: string): string[] | null {
  const seen = new Set<string>();
  const todo = [posix.join("app/test", file)];
  const isFile = (rel: string): boolean => existsSync(join(root, rel)) && statSync(join(root, rel)).isFile();
  while (todo.length > 0) {
    const cur = todo.pop()!;
    if (seen.has(cur)) continue;
    if (!isFile(cur)) return null;
    seen.add(cur);
    const text = readFileSync(join(root, cur), "utf8");
    const specs = [
      ...[...text.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"\n]+)\1/g)].map((m) => m[2]!),
      ...[...text.matchAll(/\bimport\s*(['"])([^'"\n]+)\1/g)].map((m) => m[2]!),
      ...[...text.matchAll(/\bimport\s*\(\s*(?:\/\*.*?\*\/\s*)?(['"])([^'"\n]+)\1/g)].map((m) => m[2]!),
    ];
    for (const m of text.matchAll(/\bimport\s*\(([^)]*)/g)) {
      const arg = m[1]!.replace(/^\s*\/\*.*?\*\/\s*/, "").trimStart();
      if (!/^['"]/.test(arg) && !/@vite-ignore/.test(m[1]!)) return null;
    }
    for (const sp of specs) {
      if (!sp.startsWith("./") && !sp.startsWith("../")) continue;
      const target = posix.join(posix.dirname(cur), sp);
      if (!target.startsWith("app/test/")) continue;
      const found = [target, `${target}.ts`, `${target}/index.ts`, target.replace(/\.js$/, ".ts")].find(isFile);
      if (found === undefined) return null;
      todo.push(found);
    }
  }
  return [...seen];
}

/** A308: the known flaky tests of the worktree `root`: the lines of app/test/known-flakes.txt, each "<spec> › <full title>" as
 *  flakeLines prints it; `#` lines are comments, trailing spaces do not count (the 200-character cut can leave one). No file: an empty list.
 *  The path is a constant, not inside the join: golden imports this file, and tools/golden-closure.mjs takes a path joined to `root`
 *  as data the golden gate reads, which the list is not. */
const KNOWN_FLAKES = "app/test/known-flakes.txt";
export function knownFlakes(root: string): string[] {
  const path = join(root, KNOWN_FLAKES);
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l !== "" && !l.startsWith("#"));
}

/** A312: whether the worktree's known-flakes.txt holds no line (comments too) that phase-1's copy lacks, so the branch at most deleted
 *  lines of it. False when phase-1's copy cannot be read. A deleted file holds no line. */
export function flakesOnlyDeleted(root: string): boolean {
  let base: string;
  try {
    base = execFileSync("git", ["show", `phase-1:${KNOWN_FLAKES}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return false;
  }
  const lines = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trimEnd());
  const had = new Set(lines(base));
  const path = join(root, KNOWN_FLAKES);
  return !existsSync(path) || lines(readFileSync(path, "utf8")).every((l) => l === "" || had.has(l));
}

/** A129: an e2e failure the branch cannot have written, worth one rerun before a fix round: 1 to FLAKE_CAP parsed failing
 *  tests that agree with Playwright's own count, nothing interrupted or left unrun, no failing test's spec in `changed`
 *  (the branch's diff against phase-1, repo paths), and not the Playwright config in it. A284: a changed file under app/test/
 *  that is not a spec blocks the rerun only when a failing spec imports it (`imports`: testImports on the worktree, one call per
 *  failing spec file); a changed file that is not a .ts module (a fixture, a page), the config's reporter, a spec whose imports
 *  `imports` cannot tell, or no `imports` at all: it blocks as before. A308: when every failing test is in `known` (knownFlakes,
 *  matched whole as flakeLines prints it), what a failing spec imports does not block; everything else still does. A312: a changed
 *  known-flakes.txt does not block when `onlyDeleted` says the branch only deleted lines of it (flakesOnlyDeleted on the worktree). */
export function rerunnable(check: Check, log: string, changed: string[], imports?: (file: string) => string[] | null, known: string[] = [], onlyDeleted: () => boolean = () => false): boolean {
  if (check !== "e2e") return false;
  const items = failedItems(check, log);
  if (items.length < 1 || items.length > FLAKE_CAP || countMismatch(check, log) !== null) return false;
  if (/^\s*\d+ (?:interrupted|did not run)\s*$/m.test(stripAnsi(log))) return false;
  if (changed.includes("app/playwright.config.ts")) return false;
  const shared = changed.filter((p) => p.startsWith("app/test/") && !p.endsWith(".spec.ts") && !(p === KNOWN_FLAKES && onlyDeleted()));
  if (shared.some((p) => !p.endsWith(".ts") || TEST_ALWAYS.has(p))) return false;
  if (shared.length > 0 && !flakeLines(check, log).every((l) => known.includes(l.trimEnd()))) {
    if (!imports) return false;
    for (const f of new Set(items.map((i) => i.file))) {
      const reach = imports(f);
      if (reach === null || shared.some((p) => reach.includes(p))) return false;
    }
  }
  return !items.some((i) => changed.some((p) => p === `app/test/${i.file}` || p.endsWith(`/${i.file}`)));
}

/** A129: the log lines of a rerun that passed, one per failing test (a test of several projects once). */
export function flakeLines(check: Check, log: string): string[] {
  return [...new Set(failedItems(check, log).map((i) => `${i.file} › ${i.title}`.slice(0, 200)))];
}

/** A130: the most tests, and characters, the log's list of failing tests holds. */
export const NAMES_MAX = 40;
export const NAMES_CHARS = 2000;

/** A130: what .coord/log.md says about a failed check: `head` ends the "checks failed" line, `list` is the continuation line.
 *  vitest and e2e: head "<N> failing: <first title>", N counting the failing tests unique by file and title (after a failed
 *  rerun the log holds both runs); golden: head is the first "FAIL <stage>:" line (120 characters; a passing stage line that
 *  holds a × is no failure). list: "<file> › <title>" separated by "; ", at most NAMES_MAX tests and NAMES_CHARS characters,
 *  with "(and <k> more)" when cut. Null when no failing item is parsed (docs, size, typecheck, a log that only says it failed). */
export function failNames(check: Check, log: string): { head: string; list: string } | null {
  const seen = new Set<string>();
  const items = failedItems(check, log).filter((i) => {
    const k = `${i.file}\t${i.title}`;
    return !seen.has(k) && !!seen.add(k);
  });
  if (items.length === 0) return null;
  let head: string;
  if (check === "golden") {
    const m = /^FAIL\s+[^:\s]+:.*$/m.exec(stripAnsi(log));
    if (!m) return null;
    head = m[0].trim().slice(0, 120);
  } else head = `${items.length} failing: ${(items[0]!.title || items[0]!.file).slice(0, 120)}`;
  const names = items.map((i) => (i.title ? `${i.file} › ${i.title}` : i.file).slice(0, 200));
  let used = 0;
  let len = 0;
  while (used < Math.min(names.length, NAMES_MAX) && len + names[used]!.length + (used > 0 ? 2 : 0) <= NAMES_CHARS) {
    len += names[used]!.length + (used > 0 ? 2 : 0);
    used++;
  }
  const rest = names.length - used;
  return { head, list: names.slice(0, used).join("; ") + (rest > 0 ? ` (and ${rest} more)` : "") };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const [cmd, check, path, root] = process.argv.slice(2);
  if (!cmd || !path || !["vitest", "e2e", "golden"].includes(check ?? "")) {
    console.error("usage: pipeline-logs.ts items|files|timing|mismatch|rerunnable|flakelines|names <vitest|e2e|golden> <log> [<worktree>]");
    process.exit(2);
  }
  const log = readFileSync(path, "utf8");
  const c = check as Check;
  if (cmd === "rerunnable") process.exit(rerunnable(c, log, readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean), root ? (f) => testImports(root, f) : undefined, root ? knownFlakes(root) : [], root ? () => flakesOnlyDeleted(root) : undefined) ? 0 : 1);
  if (cmd === "names") { const r = failNames(c, log); if (r) console.log(`${r.head}\n${r.list}`); process.exit(r ? 0 : 1); }
  if (cmd === "flakelines") { for (const l of flakeLines(c, log)) console.log(l); process.exit(0); }
  if (cmd === "mismatch") { const m = countMismatch(c, log); if (m !== null) console.log(m); process.exit(m !== null ? 0 : 1); }
  if (cmd === "timing") process.exit(onlyTiming(c, log) ? 0 : 1);
  const items = failedItems(c, log);
  if (cmd === "files") console.log([...new Set(items.map((i) => i.file))].sort().join("\n"));
  else for (const i of items) console.log(`${i.file}\t${i.title}`);
}
