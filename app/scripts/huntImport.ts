// SPDX-License-Identifier: GPL-3.0-or-later
// G509: the tasks of the architecture review's hunt (docs/archive/arch-review-2026-11-10/hunt-tasks.yaml) as golden rows.
// `expect` and `mark` are written by tests/golden/oracle.py from the task's oracle, never copied from what N62 showed; a row
// whose expect differs from the hunt's oracle_value is listed, not written. A task a golden file already holds (its id, or
// its lines at its settings) is skipped, so a second run adds nothing. A find is written as `status: "pending"` in
// precision.yaml (home.yaml has no pending); once the golden stage lists it NOW PASSING, the status is removed.
// G533: HUNT-2's tasks ("raw, home and cas") that have an oracle give one row per view (Home, CAS) and digits pair; their
// `raw` and `shown` fields are Giac's and N62's answers, not a source.
// G534: the CAS, unit-view, Solve and Function tasks go to their golden files in those files' own forms (scripts/huntViews.ts);
// the unit rows need the Find index (`npm run index`).
//   node scripts/huntImport.ts home      # from app/; the Home tasks
//   node scripts/huntImport.ts raw       # HUNT-2's tasks with an oracle
//   node scripts/huntImport.ts views     # CAS, units, Solve, Solve's polynomials, the Function views
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "yaml";
import { oracleVenvPython, setupLine } from "./g2check.ts";
import { isView, unitFields, viewCandidates, viewKey, type ViewCandidate, type ViewFile } from "./huntViews.ts";

type Angle = "rad" | "deg";

export interface HuntTask {
  id: string;
  kind?: string;
  input?: string;
  steps?: { input?: string; shown?: string; settings?: { angle?: Angle; digits?: number } }[];
  /** A list in the raw tasks: each input ran at every digits of it. */
  settings?: { angle?: Angle; digits?: number | number[]; decimalComma?: boolean };
  /** N62's answer, by view and digits ("cas12") in a raw task: never a source, read only to see whether a CAS answer is a
   * number and for the message of a unit refusal. */
  shown?: Record<string, string> | string;
  to?: string;
  eq?: string | string[];
  var?: string | string[];
  guess?: string | string[];
  f?: string;
  g?: string;
  x0?: string;
  lo?: string;
  hi?: string;
  a?: string;
  b?: string;
  unc_oracle?: string;
  unc_value?: string;
  note?: string;
  /** The digits the result was first entered with, before it was redrawn at `settings.digits`. */
  entered?: { digits: number };
  oracle?: string;
  oracle_value?: string;
  expect?: string;
  mark?: string;
  result: string;
  duplicate_of?: string;
}

export interface GoldenRow {
  id: string;
  kind?: string;
  input?: string;
  to?: string;
  eq?: string | string[];
  var?: string | string[];
  guess?: string | string[];
  f?: string;
  g?: string;
  x0?: string;
  lo?: string;
  hi?: string;
  a?: string;
  b?: string;
  steps?: { input: string; angle?: Angle }[];
  before?: string[];
  own?: boolean;
  consts?: Record<string, { value: string; unc: string }>;
  settings?: { angle?: Angle; digits?: number; shown?: number };
  oracle?: string;
  expect?: string | string[];
  mark?: string;
  exact?: string;
  unc?: string;
  unc_oracle?: string;
  shown?: string;
  message?: string;
  source: string;
  status?: "pending";
  note?: string;
}

type GoldenFile = "home.yaml" | ViewFile;

/** What the golden files hold: case ids by file, and lines-at-settings (runKey) by "file:id". */
export interface Held {
  ids: Map<string, string>;
  runs: Map<string, string>;
}

export interface Converted {
  rows: { file: GoldenFile; row: GoldenRow; line: string }[];
  listed: { id: string; why: string }[];
}

const HUNT = "docs/archive/arch-review-2026-11-10/hunt-tasks.yaml";
export const HEADER = "  # --- hunt of the arch review 2026-11-10 (G509) ---";
/** The task kind of HUNT-2's decision list. */
export const RAW = "raw, home and cas";
/** oracle_value is printed with 25 digits: two guard digits are left out of the comparison. */
const VALUE_DIGITS = 23;

export const readHunt = (repo: string): HuntTask[] => (parse(readFileSync(join(repo, HUNT), "utf8")) as { tasks: HuntTask[] }).tasks;

// The hunt ran each group as one session: the lines a task reads that its own row does not hold, as the group's earlier
// rows typed them (3.16, 4.14, 9.0).
const STORED_B = [{ input: "B:=atan(3/4)", angle: "deg" as Angle }];
const STORED_CDE = [{ input: "C:=sqrt(2)" }, { input: "D:=1/3" }, { input: "E:=ln(2)+0.5" }];
const DEFINED_F = [{ input: "a:=3" }, { input: "f(x):=a*x^2" }];
const SESSION: Record<string, readonly { input: string; angle?: Angle }[]> = {
  "hunt-3.17": STORED_B,
  "hunt-3.18": STORED_B,
  "hunt-4.15": STORED_CDE,
  "hunt-4.16": STORED_CDE,
  "hunt-4.17": STORED_CDE,
  "hunt-4.18": STORED_CDE,
  "hunt-4.19": STORED_CDE,
  "hunt-9.1": DEFINED_F,
  "hunt-9.2": DEFINED_F,
};

/** Tasks a golden row holds in another spelling, which the line comparison cannot see. */
const COVERED: Record<string, string> = {
  "hunt-10.2": "home.yaml:g355-seq-chip-sigma-G-x2 (with its σ)",
};

// sqrt(10^30+1)-10^15 cancels 30 digits, past the oracle's working precision: oracle.py finds the hunt's spelling unstable.
const CANCELS = "D200(lambda: mp.sqrt(10**30+1)-10**15)";
const RESPELLED: Record<string, string> = { "hunt-4.8-a": CANCELS, "hunt-4.8-b": CANCELS, "hunt-4.8-c": CANCELS };

/** The package that fixes each of HUNT.md's finds with a Home task and an oracle_value (G355: the g355-* rows; G322: patch 0043). */
const FIND_FIX: Record<string, string> = { H1: "G355", H2: "G322" };

const UNDECIDED = "G533: refused as undecided (Giac's floor flips with Digits), the value is 1; no package yet";
const LAST_DIGIT = "G533: shows 16.34628202041 under ⚠, the 13th digit wrong (16.34628202039860...); no package yet";

/** HUNT-2's rows still failing, by row id: written as pending. Its H2-class finds pass since G322. */
const RAW_PENDING: Record<string, string> = {
  "hunt2-floorceil-124-home12": UNDECIDED,
  "hunt2-floorceil-124-home30": UNDECIDED,
  "hunt2-int-67-home30": LAST_DIGIT,
  "hunt2-int-67-cas30": LAST_DIGIT,
};

/** The constants a hunt line holds by name (pasc_<id>): Find's value and standard uncertainty, as home.yaml writes them. */
const CONSTS: Record<string, { value: string; unc: string }> = { G: { value: "6.67430E-11", unc: "0.00015E-11" } };

/** `name(arg)` rewritten by `to`, brackets matched. */
function rewriteCall(text: string, name: string, to: (arg: string) => string): string {
  const at = new RegExp(`\\b${name}\\(`).exec(text);
  if (!at) return text;
  const open = at.index + name.length;
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return text.slice(0, at.index) + to(text.slice(open + 1, i)) + rewriteCall(text.slice(i + 1), name, to);
  }
  throw new Error(`huntImport: unbalanced ${name}( in ${text}`);
}

/** The hunt's oracle expression in the names of oracle.py's namespace. */
export function goldenSpelling(oracle: string): string {
  let t = oracle.replace(/^.* if False else /, "").replace(/\blog\(/g, "ln(").replace(/(?<![\w.])psi\(/g, "mp.psi(");
  t = rewriteCall(t, "todeg", (a) => `((${a})*180/pi)`);
  return rewriteCall(t, "deg", (a) => `(${/^'.*'$/.test(a) ? `mpf(${a})` : a}*pi/180)`);
}

const EXACT = /^(-?\d+)(?:\/(\d+))?$/;

/** A number's text (a fraction, a decimal, either with an exponent) rounded to `k` significant digits, half away from zero. */
function rounded(text: string, k: number): string | null {
  const frac = EXACT.exec(text);
  const dec = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
  let n: bigint;
  let d = 1n;
  if (frac) {
    n = BigInt(frac[1]!);
    d = BigInt(frac[2] ?? "1");
  } else if (dec) {
    const exp = Number(dec[4] ?? 0) - (dec[3]?.length ?? 0);
    n = BigInt(`${dec[1]}${dec[2]}${dec[3] ?? ""}`);
    if (exp >= 0) n *= 10n ** BigInt(exp);
    else d = 10n ** BigInt(-exp);
  } else return null;
  if (n === 0n) return "0";
  const a = n < 0n ? -n : n;
  const scaled = (e: number): [bigint, bigint] => (k - 1 - e >= 0 ? [a * 10n ** BigInt(k - 1 - e), d] : [a, d * 10n ** BigInt(e - k + 1)]);
  let e = a.toString().length - d.toString().length;
  let [p, q] = scaled(e);
  if (p / q < 10n ** BigInt(k - 1)) [p, q] = scaled(--e);
  let m = (2n * p + q) / (2n * q);
  if (m === 10n ** BigInt(k)) {
    m /= 10n;
    e++;
  }
  return `${n < 0n ? "-" : ""}${m}e${e}`;
}

/** A value printed with at least this many significant digits holds no more: it was found at a lower precision. A shorter
 * one lost only trailing zeros ("1.0", "5.0e-16"). */
const LONG_VALUE = 17;
const significant = (value: string): number => value.replace(/[eE].*$/, "").replace(/[-.]/g, "").replace(/^0+/, "").length;

function agreesNumber(expect: string, value: string, digits: number): boolean {
  const held = significant(value);
  const k = EXACT.test(value) ? digits : Math.min(digits, VALUE_DIGITS, held >= LONG_VALUE ? held : VALUE_DIGITS);
  const a = rounded(expect, k);
  return a !== null && a === rounded(value, k);
}

/** Whether oracle.py's text at `digits` is the hunt's oracle_value rounded to the digits both hold; a `{ }` or `[ ]` list
 * element by element against the hunt's "a, b". */
export function agrees(expect: string, value: string, digits: number): boolean {
  const list = /^[{[](.*)[}\]]$/.exec(expect);
  const shown = list ? list[1]!.split(",") : [expect];
  const values = value.split(",").map((v) => v.trim());
  return shown.length === values.length && shown.every((e, i) => agreesNumber(e, values[i]!, digits));
}

const norm = (line: string): string => line.replace(/\s+/g, "").replace(/(\d)E([+-]?\d)/g, "$1e$2");

/** The lines a case runs, each with its angle, and the digits: two cases with one key compute the same thing. */
function runKey(c: { kind?: string; input?: string; latex?: string; before?: string[]; steps?: { input?: string; latex?: string; angle?: Angle }[]; settings?: { angle?: Angle; digits?: number } }): string {
  const angle = c.settings?.angle ?? "rad";
  const lines = c.steps
    ? c.steps.map((s) => [norm(s.input ?? s.latex ?? ""), s.angle ?? "rad"])
    : [...(c.before ?? []), c.input ?? c.latex ?? ""].map((l) => [norm(l), angle]);
  return JSON.stringify([...(c.kind === "cas" ? ["cas"] : []), lines, c.settings?.digits ?? 12]);
}

export function readHeld(repo: string): Held {
  const held: Held = { ids: new Map(), runs: new Map() };
  for (const file of ["home.yaml", "precision.yaml", "units.yaml", "solve.yaml", "function.yaml", "bench.yaml"]) {
    const doc = parse(readFileSync(join(repo, "tests/golden", file), "utf8")) as { cases: (Parameters<typeof runKey>[0] & { id: string; kind?: string; beforeCas?: string[]; beforeHome?: string[]; relaunch?: boolean })[] };
    for (const c of doc.cases) {
      held.ids.set(c.id, file);
      if (file === "units.yaml" || file === "solve.yaml" || file === "function.yaml") held.runs.set(viewKey(file, c), `${file}:${c.id}`);
      // only a plain Home or CAS run can be the same task as one of the hunt
      if ((file !== "home.yaml" && file !== "precision.yaml") || (c.kind && c.kind !== "cas") || c.beforeCas || c.beforeHome || c.relaunch) continue;
      held.runs.set(runKey(c), `${file}:${c.id}`);
    }
  }
  return held;
}

/** The golden row of a Home task before the oracle ran, or why it is none. */
function candidate(t: HuntTask): { file: GoldenFile; row: GoldenRow } | { why: string } {
  if (t.duplicate_of) return { why: `duplicate_of ${t.duplicate_of}` };
  const find = /^find (H\d+)/.exec(t.result)?.[1];
  if (!find && !t.result.startsWith("pass")) return { why: t.result };
  if (!t.oracle || t.oracle_value === undefined) return { why: "no oracle" };
  if (COVERED[t.id]) return { why: `held by ${COVERED[t.id]}` };
  if (t.entered) return { why: "a result redrawn at other digits (the gate evaluates at the digits shown)" };
  if (t.settings?.decimalComma) return { why: "decimal comma (no golden setting)" };
  const typed = t.steps ?? [{ input: t.input }];
  if (typed.some((s) => s.input === undefined)) return { why: "a step the keys could not type" };
  if (!find && t.expect === undefined) return { why: "judged by eye in the hunt (no expect)" };
  if (!t.steps && /\bpasr_\d/.test(t.input!)) return { why: "a chip of a CAS result (the gate makes chips of Home steps only)" };

  const angle = t.settings?.angle ?? "rad";
  const digits = (t.settings?.digits as number | undefined) ?? 12;
  const lines: { input: string; angle: Angle }[] = [
    ...(SESSION[t.id] ?? []).map((s) => ({ input: s.input, angle: s.angle ?? ("rad" as Angle) })),
    ...(t.steps ? t.steps.map((s) => ({ input: s.input!, angle: s.settings?.angle ?? angle })) : [{ input: t.input!, angle }]),
  ];
  const names = [...new Set(lines.flatMap((l) => [...l.input.matchAll(/\bpasc_(\w+)/g)].map((m) => m[1]!)))];
  const consts = names.length ? Object.fromEntries(names.map((n) => [n, CONSTS[n] ?? missing(n)])) : undefined;
  const settings = { ...(angle === "deg" ? { angle } : {}), ...(digits !== 12 ? { digits } : {}) };
  const tail = {
    ...(Object.keys(settings).length ? { settings } : {}),
    oracle: RESPELLED[t.id] ?? goldenSpelling(t.oracle),
    ...(t.mark ? { mark: t.mark } : {}),
    source: "oracle",
    ...(find
      ? { status: "pending" as const, note: `HUNT.md ${find}; ${FIND_FIX[find] ?? noPackage(find)}` }
      : t.mark === "⚠"
        ? { note: `${t.id}: the right value under ⚠, as designed` }
        : {}),
  };
  // home.yaml runs a plain row at 12 digits and has no pending: such rows go to precision.yaml, where the earlier lines are `before`
  if (digits !== 12 || find) {
    if (consts || lines.some((l) => l.angle !== angle)) throw new Error(`huntImport: ${t.id}: precision.yaml cannot hold its lines`);
    const before = lines.slice(0, -1).map((l) => l.input);
    return { file: "precision.yaml", row: { id: t.id, input: lines.at(-1)!.input, ...(before.length ? { before, own: true } : {}), ...tail } };
  }
  if (lines.length === 1 && !consts) return { file: "home.yaml", row: { id: t.id, input: lines[0]!.input, ...tail } };
  const steps = lines.map((l) => ({ input: l.input, ...(l.angle === "deg" ? { angle: l.angle } : {}) }));
  // a steps row carries each step's angle itself
  const { settings: _angleOnSteps, ...rest } = tail;
  return { file: "home.yaml", row: { id: t.id, ...(consts ? { consts } : {}), steps, ...rest } };
}

const HOME_DIGITS = [12, 30] as const;
const FILES: readonly GoldenFile[] = ["home.yaml", "precision.yaml", "units.yaml", "solve.yaml", "function.yaml"];

/** A CAS answer that is one number (a list, a symbolic form or a refusal is not). */
const NUMBER = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/;

/** The elements of a `{a,b}` list's oracle_value. */
const count = (value: string): number => value.split(",").length;

interface Candidate {
  file: GoldenFile;
  row: GoldenRow;
}

/** The rows of a HUNT-2 task before the oracle ran (Home, then CAS, each at 12 and 30 digits), or why there is none. */
function rawCandidates(t: HuntTask, held: Held): { rows: Candidate[]; why: { id: string; why: string }[] } {
  const none = (why: string): { rows: Candidate[]; why: { id: string; why: string }[] } => ({ rows: [], why: [{ id: t.id, why }] });
  const find = /^find (H\d+)/.exec(t.result)?.[1];
  if (!find && !t.result.startsWith("pass") && !t.result.startsWith("refused")) return none(t.result);
  if (!t.oracle || t.oracle_value === undefined) return none("no oracle");
  const angle = t.settings?.angle ?? "rad";
  const input = t.input!;
  const settings = (digits: number): Pick<GoldenRow, "settings"> => {
    const s = { ...(angle === "deg" ? { angle } : {}), ...(digits !== 12 ? { digits } : {}) };
    return Object.keys(s).length ? { settings: s } : {};
  };
  const finding = find ? `HUNT-2 ${find} class; ${FIND_FIX[find] ?? noPackage(find)}` : undefined;
  // a right value N62 shows under ⚠ keeps that mark: oracle.py never derives it
  const warn = /under ⚠/.test(t.note ?? "");
  const note = finding ?? (warn ? `${t.id}: the right value under ⚠, as designed` : undefined);
  const mark = warn ? "⚠" : t.mark;
  const state = (id: string, held: string | undefined): Pick<GoldenRow, "status" | "note"> => {
    const pending = RAW_PENDING[id];
    return pending ? { status: "pending", note: pending } : held ? { note: held } : {};
  };
  const tail = (id: string, digits: number): Omit<GoldenRow, "id" | "input"> => {
    const { status, note: said } = state(id, note);
    return {
      ...settings(digits),
      oracle: goldenSpelling(t.oracle!),
      ...(mark ? { mark } : {}),
      source: "oracle",
      ...(status ? { status } : {}),
      ...(said ? { note: said } : {}),
    };
  };
  const rows: Candidate[] = HOME_DIGITS.map((digits) => {
    const id = `${t.id}-home${digits}`;
    // home.yaml runs a plain row at 12 digits and has no pending
    return { file: digits === 12 && !RAW_PENDING[id] ? "home.yaml" : "precision.yaml", row: { id, input, ...tail(id, digits) } };
  });
  // a task a golden row holds as typed (G322's rows) has its CAS rows there as well
  const inHome = HOME_DIGITS.map((digits) => held.runs.get(runKey({ input, ...settings(digits) }))).find((h) => h !== undefined);
  const why: { id: string; why: string }[] = [];
  const solve = /^solve\(/.test(input);
  if (inHome) why.push({ id: `${t.id}-cas`, why: `input held by ${inHome}` });
  else
    for (const digits of HOME_DIGITS) {
      const id = `${t.id}-cas${digits}`;
      if (solve) {
        // rule C (HUNT-2.md): the solutions shown are the distinct real roots, which the oracle's list holds
        const roots = count(t.oracle_value);
        const said = `rule C: ${roots} distinct real root(s), as the oracle lists them${note ? `; ${note}` : ""}`;
        const row: GoldenRow = { id, kind: "cas", input: `size(${input})`, ...settings(digits), expect: String(roots), mark: "=", source: "derived", ...state(id, said) };
        rows.push({ file: "precision.yaml", row });
      } else if (NUMBER.test((typeof t.shown === "object" ? t.shown["cas12"] : undefined) ?? "")) rows.push({ file: "precision.yaml", row: { id, kind: "cas", input, ...tail(id, digits) } });
      else why.push({ id, why: "the CAS answer is no number" });
    }
  return { rows, why };
}

function missing(name: string): never {
  throw new Error(`huntImport: no value for the constant pasc_${name}`);
}

function noPackage(find: string): never {
  throw new Error(`huntImport: no package for HUNT.md ${find}`);
}

const CASE_LINE = /^\s*- (\{.*\})\s*$/;

/** A row as the golden files write it (oracle.py rewrites only the rows it fills). */
const flow = (value: unknown): string =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? `{ ${Object.entries(value).map(([k, v]) => `${k}: ${flow(v)}`).join(", ")} }`
    : JSON.stringify(value);

/** oracle.py --write on a scratch file of these rows: each row's line with its expect and mark, and its PROBLEM lines. */
function runOracle(repo: string, py: string, file: GoldenFile, rows: GoldenRow[]): { line: string; row: GoldenRow; problems: string[] }[] {
  const dir = mkdtempSync(join(tmpdir(), "huntImport-"));
  try {
    const path = join(dir, file); // oracle.py derives marks by the file's name
    writeFileSync(path, `cases:\n${rows.map((r) => `  - ${flow(r)}`).join("\n")}\n`);
    const run = spawnSync(py, [join(repo, "tests/golden/oracle.py"), "--write", path], { encoding: "utf8" });
    if (run.status !== 0 && run.status !== 1) throw new Error(`huntImport: oracle.py failed: ${run.stderr}`);
    const lines = readFileSync(path, "utf8").split("\n").filter((l) => CASE_LINE.test(l));
    if (lines.length !== rows.length) throw new Error(`huntImport: oracle.py wrote ${lines.length} of ${rows.length} rows`);
    return lines.map((line, i) => ({
      line,
      row: parse(CASE_LINE.exec(line)![1]!) as GoldenRow,
      problems: run.stdout.split("\n").filter((p) => p.startsWith(`PROBLEM ${file} ${rows[i]!.id}: `)).map((p) => p.slice(p.indexOf(": ") + 2)),
    }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The file's text with `lines` at the end of the block under HEADER (which is added at the end when it is missing). */
export function underHeader(text: string, lines: string[]): string {
  const all = text.replace(/\n$/, "").split("\n");
  let at = all.indexOf(HEADER);
  if (at < 0) at = all.push(HEADER) - 1;
  const next = all.findIndex((l, i) => i > at && l.startsWith("  # --- "));
  all.splice(next < 0 ? all.length : next, 0, ...lines);
  return `${all.join("\n")}\n`;
}

const keyOf = (file: GoldenFile, row: GoldenRow): string => (file === "units.yaml" || file === "solve.yaml" || file === "function.yaml" ? viewKey(file, row) : runKey(row as Parameters<typeof runKey>[0]));

interface Wanted {
  file: GoldenFile;
  row: GoldenRow;
  /** The hunt's oracle_value of each value the row expects; empty for a row with no value to compare. */
  values: string[];
  uncValue?: string;
}

/** Whether oracle.py's `expect` is the hunt's oracle_values, in order (an extremum's kind follows its two values). */
function agreesRow(expect: unknown, values: string[], digits: number): boolean {
  if (typeof expect === "string") return values.length === 1 && agrees(expect, values[0]!, digits);
  return Array.isArray(expect) && expect.length >= values.length && values.every((v, i) => agrees(String(expect[i]), v, digits));
}

/** The units rows with what oracle.py checks but does not write: `exact` of a rational value, and a σ's `unc` and `shown`. */
function withUnitFields(wanted: Wanted[], listed: Converted["listed"], repo: string, py: string): Wanted[] {
  const units = wanted.filter((w) => w.file === "units.yaml" && w.row.oracle !== undefined);
  if (!units.length) return wanted;
  const filled = unitFields(repo, py, units.map((w) => w.row));
  const out: Wanted[] = [];
  for (const w of wanted) {
    const f = filled[units.indexOf(w)];
    if (!f) out.push(w);
    else if (w.row.exact === undefined && f.exact === null) listed.push({ id: w.row.id, why: "no exact text written for its irrational value" });
    else if (w.uncValue !== undefined && !agrees(f.unc12!, w.uncValue, 12)) listed.push({ id: w.row.id, why: `unc_oracle gives ${f.unc12}, unc_value is ${w.uncValue}` });
    else out.push({ ...w, row: { ...w.row, ...(f.exact !== null ? { exact: f.exact } : {}), ...(f.unc !== undefined ? { unc: f.unc, shown: f.shown! } : {}) } });
  }
  return out;
}

export function convert(tasks: HuntTask[], held: Held, repo: string, py: string): Converted {
  const runs = new Map(held.runs);
  const listed: Converted["listed"] = [];
  let wanted: Wanted[] = [];
  const add = (id: string, c: Wanted | ViewCandidate): void => {
    const heldIn = held.ids.get(c.row.id);
    const key = keyOf(c.file, c.row);
    const same = runs.get(key);
    if (heldIn) listed.push({ id, why: `id held by ${heldIn}` });
    else if (same) listed.push({ id, why: `input and settings held by ${same}` });
    else {
      runs.set(key, `${c.file}:${c.row.id}`);
      wanted.push(c);
    }
  };
  for (const task of tasks) {
    if (isView(task)) continue;
    if (task.kind === RAW) {
      const r = rawCandidates(task, held);
      listed.push(...r.why);
      for (const c of r.rows) add(c.row.id, { ...c, values: c.row.oracle === undefined ? [] : [task.oracle_value!] });
    } else {
      const c = candidate(task);
      if ("why" in c) listed.push({ id: task.id, why: c.why });
      else add(task.id, { ...c, values: [task.oracle_value!] });
    }
  }
  const views = viewCandidates(tasks, repo, goldenSpelling);
  listed.push(...views.listed);
  for (const c of views.wanted) add(c.row.id, c);
  wanted = withUnitFields(wanted, listed, repo, py);
  const rows: Converted["rows"] = [];
  for (const file of FILES) {
    const group = wanted.filter((w) => w.file === file);
    if (!group.length) continue;
    runOracle(repo, py, file, group.map((w) => w.row)).forEach((out, i) => {
      const { row, values } = group[i]!;
      const digits = row.settings?.shown ?? row.settings?.digits ?? 12;
      const expect = out.row.expect;
      if (out.problems.length) listed.push({ id: row.id, why: `oracle.py: ${out.problems.join("; ")}` });
      // a count of roots or a refusal has no oracle expression: what it expects is the row's own
      else if (row.oracle === undefined) rows.push({ file, row: out.row, line: out.line });
      else if (values.length && !agreesRow(expect, values, digits)) listed.push({ id: row.id, why: `oracle.py gives ${String(expect)}, oracle_value is ${values.join(", ")}` });
      else if (row.mark && out.row.mark !== row.mark) listed.push({ id: row.id, why: `oracle.py marks ${out.row.mark}, the hunt ${row.mark}` });
      else {
        // an exact fraction is provable by hand: the oracle is its cross-check
        const exact = values.length > 0 && values.every((v) => EXACT.test(v)) && !row.unc_oracle;
        const line = exact ? out.line.replace('source: "oracle"', 'source: "derived"') : out.line;
        rows.push({ file, row: exact ? { ...out.row, source: "derived" } : out.row, line });
      }
    });
  }
  return { rows, listed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const kinds = process.argv.slice(2);
  const kind = kinds.join(" ");
  if (kind !== "home" && kind !== "raw" && kind !== "views") {
    console.error("usage: node scripts/huntImport.ts home|raw|views");
    process.exit(2);
  }
  const repo = resolve(fileURLToPath(new URL("../../", import.meta.url)));
  const common = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).stdout.trim();
  const py = oracleVenvPython(repo, common ? resolve(common, "..") : repo);
  if (py === null) throw new Error(`huntImport: no oracle venv; set it up: ${setupLine}`);
  const tasks = readHunt(repo).filter((t) => (kind === "views" ? isView(t) : t.kind === (kind === "raw" ? RAW : undefined)));
  const { rows, listed } = convert(tasks, readHeld(repo), repo, py);
  for (const file of FILES) {
    const lines = rows.filter((r) => r.file === file).map((r) => r.line);
    if (!lines.length) continue;
    const path = join(repo, "tests/golden", file);
    writeFileSync(path, underHeader(readFileSync(path, "utf8"), lines));
    console.log(`${file}: ${lines.length} rows added`);
  }
  for (const l of listed) console.log(`not written: ${l.id}: ${l.why}`);
  console.log(`${rows.length} written, ${listed.length} not written`);
}
