// SPDX-License-Identifier: GPL-3.0-or-later
// G88: the ratchet on text matches (P20). Lines that read text with a pattern or a hand-written bracket loop are counted per
// file under every folder of src/ (G407; a new folder is counted at once; TEXT_EXEMPT_DIRS names the ones left out) against
// scripts/text-baseline.json; a rising count, or a new file with a match, fails the gate's `rules` stage. The main thread's
// folders are counted too: a read of Giac's print there (clipboard/python.ts's valueOut) would sit beside our own text's.
// G502: the facts ratchet, the same way: lines that write a trust fact by hand (`reliableDigits:` with a value, not a type)
// outside engine/trust.ts and engine/types.ts are counted per file against scripts/facts-baseline.json; a rise fails,
// a fall asks for --update-text-baseline (which writes both baselines). Facts are built with engine/trust.ts.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

/** What counts: a pattern method over text, a RegExp, an indexOf over a string literal, a bracket compare or depth counter. */
const TEXT_LINE = [
  /\.(?:match|matchAll)\(/,
  /\.(?:replace|replaceAll|split|search)\(\s*\//,
  /\.(?:test|exec)\(/,
  /new RegExp\(/,
  /\.(?:indexOf|lastIndexOf)\(\s*["'`]/,
  /\b(?:depth|level|nest|parens?)\s*(?:\+\+|--|\+=\s*1|-=\s*1)/,
  /(?:\+\+|--)\s*(?:depth|level|nest|parens?)\b/,
  /===?\s*["'][()[\]{}]["']/,
];
/** G502: a trust fact written by hand: `reliableDigits:` as an object key (a literal, a spread's override or a
 *  destructuring), not a type (`reliableDigits: number | null`) and not an optional field's type. */
const FACTS_LINE = /(?:^\s*|[{,]\s*)reliableDigits\s*:\s*(?!number\b)\S/;
/** The two files that may write a fact: the constructors and the type's own helpers. */
export const FACTS_HOME: ReadonlySet<string> = new Set(["src/engine/trust.ts", "src/engine/types.ts"]);
/** Giac API evaluation outside the engine and units directories. */
const EVAL_CALL = /\.eval\(/;
/** The golden bench worker drives Giac directly by design. */
export const EVAL_EXEMPT = new Set(["src/golden.worker.ts"]);

export interface Hit {
  line: number;
  text: string;
}

const isComment = (l: string): boolean => /^\s*(\/\/|\*|\/\*)/.test(l);

function scan(source: string, patterns: RegExp[]): Hit[] {
  const hits: Hit[] = [];
  source.split("\n").forEach((l, i) => {
    if (!isComment(l) && patterns.some((p) => p.test(l))) hits.push({ line: i + 1, text: l.trim() });
  });
  return hits;
}

/** The lines of a source text that read text with a pattern. Comments count nothing. */
export function textLines(source: string): Hit[] {
  return scan(source, TEXT_LINE);
}

/** G502: the lines that write a trust fact by hand. Comments count nothing. */
export function factsLines(source: string): Hit[] {
  return scan(source, [FACTS_LINE]);
}

/** The lines that call the Giac API's `.eval(`. */
export function evalLines(source: string): Hit[] {
  return scan(source, [EVAL_CALL]);
}

export const isTestFile = (path: string): boolean => /\.(test|spec)\.ts$/.test(path);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|svelte)$/.test(name) && !isTestFile(name)) out.push(p);
  }
  return out;
}

/** Folders of src/ the ratchet leaves out, each with its reason. G407: none; a folder here is a decision, so it is named. */
export const TEXT_EXEMPT_DIRS: Readonly<Record<string, string>> = {};
/** Where the Giac API's `.eval(` may be called (G365 left this rule's scope as it was: src/apps counts text, never evaluates). */
export const EVAL_DIRS = ["src/engine", "src/units"];
export type Baseline = Record<string, number>;

/** Counts per file (relative to app/) of the lines `lines` finds in the files under src/ that `keep` keeps. */
function countLines(app: string, lines: (source: string) => Hit[], keep: (rel: string) => boolean): { counts: Baseline; hits: Record<string, Hit[]> } {
  const counts: Baseline = {};
  const hits: Record<string, Hit[]> = {};
  for (const f of walk(join(app, "src"))) {
    const rel = relative(app, f).split("\\").join("/");
    if (!keep(rel)) continue;
    const h = lines(readFileSync(f, "utf8"));
    if (h.length > 0) {
      counts[rel] = h.length;
      hits[rel] = h;
    }
  }
  return { counts, hits };
}

/** Counts per file (relative to app/) of the text lines under src/, the exempt folders left out. */
export const countAll = (app: string): { counts: Baseline; hits: Record<string, Hit[]> } => countLines(app, textLines, (rel) => !Object.keys(TEXT_EXEMPT_DIRS).some((d) => rel.startsWith(`${d}/`)));

/** G502: counts per file of the facts written by hand under src/, FACTS_HOME left out. */
export const countFacts = (app: string): { counts: Baseline; hits: Record<string, Hit[]> } => countLines(app, factsLines, (rel) => !FACTS_HOME.has(rel));

/** `.eval(` calls in src outside the counted directories. */
export function evalOutside(app: string): string[] {
  const bad: string[] = [];
  for (const f of walk(join(app, "src"))) {
    const rel = relative(app, f);
    if (EVAL_DIRS.some((d) => rel.startsWith(`${d}/`)) || EVAL_EXEMPT.has(rel)) continue;
    for (const h of evalLines(readFileSync(f, "utf8"))) bad.push(`${rel}:${h.line}: ${h.text}`);
  }
  return bad;
}

export interface Verdict {
  ok: boolean;
  detail: string;
  failures: string[];
}

/** Counts against a baseline: a rise (or a new file) fails with `what` and `fix`; a fall asks to lower the baseline. */
function ratchet(counts: Baseline, baseline: Baseline, hits: Record<string, Hit[]>, what: string, fix: string, more: string[]): Verdict {
  const failures: string[] = [];
  let lower = 0;
  for (const [f, n] of Object.entries(counts)) {
    const b = baseline[f] ?? 0;
    if (n > b) {
      const lines = (hits[f] ?? []).map((h) => h.line).join(",");
      failures.push(`${f}: ${n} ${what}, baseline ${b} (lines ${lines})${fix}`);
    }
  }
  for (const [f, b] of Object.entries(baseline)) if ((counts[f] ?? 0) < b) lower++;
  failures.push(...more);
  const total = Object.values(counts).reduce((a, n) => a + n, 0);
  if (failures.length > 0) return { ok: false, detail: `${failures.length} failed: ${failures.slice(0, 3).join("; ")}`, failures };
  const note = lower > 0 ? `; ${lower} file${lower > 1 ? "s" : ""} below baseline: lower the baseline (npm run gate -- --update-text-baseline)` : "";
  return { ok: true, detail: `${total} ${what} in ${Object.keys(counts).length} files${note}`, failures };
}

/** Compares counts to the baseline: a rise (or a new file) fails; a fall asks to lower the baseline. */
export const judge = (counts: Baseline, baseline: Baseline, hits: Record<string, Hit[]>, evals: string[]): Verdict =>
  ratchet(counts, baseline, hits, "text lines", "", evals.map((e) => `.eval( outside engine/units: ${e}`));

/** G502: the facts counts against facts-baseline.json, as judge. */
export const judgeFacts = (counts: Baseline, baseline: Baseline, hits: Record<string, Hit[]>): Verdict =>
  ratchet(counts, baseline, hits, "facts literal lines", ": build the facts with engine/trust.ts", []);

export const baselinePath = (app: string): string => join(app, "scripts/text-baseline.json");
/** G502: the facts ratchet's baseline. */
export const factsBaselinePath = (app: string): string => join(app, "scripts/facts-baseline.json");

function readJson(path: string): Baseline {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Baseline;
  } catch {
    return {};
  }
}

function writeJson(path: string, counts: Baseline): void {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path, `${JSON.stringify(sorted, null, 2)}\n`);
}

export const readBaseline = (app: string): Baseline => readJson(baselinePath(app));
export const writeBaseline = (app: string, counts: Baseline): void => writeJson(baselinePath(app), counts);
export const readFactsBaseline = (app: string): Baseline => readJson(factsBaselinePath(app));
export const writeFactsBaseline = (app: string, counts: Baseline): void => writeJson(factsBaselinePath(app), counts);

/** The counts' total per folder of src/ ("src" for the files directly in it). */
export function totals(counts: Baseline): Record<string, number> {
  const t: Record<string, number> = {};
  for (const [f, n] of Object.entries(counts)) {
    const d = f.split("/").slice(0, f.split("/").length > 2 ? 2 : 1).join("/");
    t[d] = (t[d] ?? 0) + n;
  }
  return t;
}
