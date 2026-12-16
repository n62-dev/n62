// SPDX-License-Identifier: GPL-3.0-or-later
// G534: the hunt's CAS, unit-view, Solve and Function tasks as golden rows, for scripts/huntImport.ts (which runs the oracle and
// writes the files). This module only maps a task to the row of its file's form, or says why there is none. Rows that are one
// run in the golden files and several tasks in the hunt (a system's unknowns, the x and y of a Plot point) become one row, its
// id without the part's "-a". `shown` is read only for a refusal's message, never for a value or a mark.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { IndexItem } from "../src/find/types.ts";
import { factorTable, type FactorTable } from "../src/units/factors.ts";
import type { GoldenRow, HuntTask } from "./huntImport.ts";
import { slotOf } from "./unit-case.ts";

export type ViewFile = "precision.yaml" | "units.yaml" | "solve.yaml" | "function.yaml";

export interface ViewCandidate {
  file: ViewFile;
  row: GoldenRow;
  /** The hunt's oracle_value of each value the row expects, in order; empty when the hunt kept none. */
  values: string[];
  /** units.yaml with a σ: the hunt's unc_value. */
  uncValue?: string;
}

export interface Views {
  wanted: ViewCandidate[];
  listed: { id: string; why: string }[];
}

const FUNCTION_KINDS = new Set(["root", "extremum", "intersection", "slope", "area", "function-table"]);
const VIEW_KINDS = new Set(["cas", "unit", "solve", "solve-poly", "paste", ...FUNCTION_KINDS]);
export const isView = (t: HuntTask): boolean => t.kind !== undefined && VIEW_KINDS.has(t.kind);

/** The package that fixes each of HUNT.md's finds that is still red, where the golden file can hold it as pending. */
const PENDING_FIX: Record<string, string> = { H3: "G526" };

/** Finds whose golden file has no pending form, with where their row comes from instead. */
const NO_PENDING_FORM: Record<string, string> = {
  H7: "still red (≈ where σ is 0 and the value exact); units.yaml has no pending, R523's first test is this row",
};

/** Refusals whose words a later package changed: the message the user reads today, and why (the hunt's was right in November). */
const MESSAGE_NOW: Record<string, { message: string; note: string }> = {
  "hunt-2.14": { message: "Units don't match: mpg_US vs L/km (L⁻² vs L²)", note: "G391: an end slot that does not fit names both units, before the hunt's \"L⁻² vs L²\"" },
  "hunt-2.46": { message: "Units don't match: R vs K (M⁻¹·T·I vs Θ)", note: "R is the röntgen; G391: an end slot that does not fit names both units, before the hunt's dimensions" },
};

/** Giac's exact text of the unit values that are no rational; oracle.py proves each against the row's oracle (check_exact). */
const EXACT_TEXT: Record<string, string> = { "hunt-7.5": "80*sqrt(2941995)/196133*pi", "hunt-7.9": "ln(2)", "hunt-7.14": "exp(1)" };

/** The kind of each extremum: the sign of f'' at the point the oracle gives. */
const EXTREMUM: Record<string, { kind: "min" | "max"; note: string }> = {
  "hunt-6.2": { kind: "max", note: "f''(1) = -1/e < 0: a maximum" },
  "hunt-6.8": { kind: "min", note: "f''(x) = 12x^2-6 is 12 > 0 at sqrt(3/2): a minimum" },
  "hunt-6.15": { kind: "min", note: "sin(x)/x is negative between pi and 2*pi, -0.217 at its turning point: a minimum" },
};

/** Right values N62 shows under ⚠ today, where the hunt's row has another mark. */
const WARN_NOW: Record<string, string> = {
  "hunt-10b.c8": "the right value under ⚠: CAS marks a numeric solve unaudited",
};

/** Rows left out for their time in the golden gate (G534: the stages grow by under 15 s, rows are dropped slowest first). */
const TOO_SLOW: Record<string, string> = {
  "hunt-5.3": "dropped for time: 2 s a round through solve1, 30 s after a host.solve case and through the app's Solve path (the answer is right)",
};

/** The oracles of the polynomial tasks, which the hunt checked against mpmath but kept no expression for. */
const POLY_ORACLE: Record<string, string> = {
  "hunt-5.21": "sortroots(mp.polyroots([1, 0, -10, 0, 9], extraprec=50))",
  "hunt-5.22": "sortroots(mp.polyroots([1, 0, 1], extraprec=50))",
  "hunt-5.23": "sortroots(mp.polyroots([1, -6, 11, mpf('-6.000001')], extraprec=50))",
};

/** CAS answers that are no number and follow from a rule: the row has no oracle expression (oracle.py compares numbers). */
const CAS_TEXT: Record<string, { expect: string; note: string }> = {
  "hunt-8.47": { expect: "sqrt(2)", note: "P9: a typed decimal is exact in CAS, so sqrt(2.0) is sqrt(2)" },
};

/** find/units.yaml's `rename:` map and the Find index's units and prefixes. */
interface UnitIds {
  rename: Record<string, string>;
  table: FactorTable;
}

let cached: UnitIds | null = null;
function unitIds(repo: string): UnitIds {
  if (cached) return cached;
  const index = process.env.FIND_INDEX_JSON ?? join(repo, "app/src/find/_gen/find-index.json");
  if (!existsSync(index)) throw new Error(`huntViews: no Find index at ${index}: run npm run index`);
  const { rename } = parse(readFileSync(join(repo, "find/units.yaml"), "utf8")) as { rename: Record<string, string> };
  cached = { rename, table: factorTable(JSON.parse(readFileSync(index, "utf8")) as IndexItem[]) };
  return cached;
}

/** A slot's text ("k:m / h") with each unit id through the rename map, or the first token that is no Find id. */
export function findSlot(text: string, ids: UnitIds): { text: string; renamed: string[] } | { unknown: string } {
  const renamed: string[] = [];
  const out = text
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (part === "/") return part;
      const m = /^([^:]*:)?(.*?)(\^-?\d+(?:\/\d+)?)?$/.exec(part)!;
      const to = ids.rename[m[2]!];
      if (!to) return part;
      renamed.push(`${m[2]} → ${to}`);
      return `${m[1] ?? ""}${to}${m[3] ?? ""}`;
    })
    .join(" ");
  for (const t of slotOf(out, ids.table).tokens) {
    if (!ids.table.units.has(t.unit) || (t.prefix !== undefined && !ids.table.prefixes.has(t.prefix))) return { unknown: `${t.prefix ? `${t.prefix}:` : ""}${t.unit}` };
  }
  return { text: out, renamed };
}

/** The unit ids a task's slots were renamed to ("gal → gal_US"), for the report. */
export function mapSlots(input: string, to: string | undefined, ids: UnitIds): { input: string; to: string | undefined; renamed: string[] } | { unknown: string } {
  const renamed: string[] = [];
  let unknown: string | null = null;
  const out = input.replace(/\{([^}]*)\}/g, (whole, body: string) => {
    if (body.startsWith("=")) {
      if (!ids.table.consts.has(body.slice(1))) unknown ??= body;
      return whole;
    }
    const s = findSlot(body, ids);
    if ("unknown" in s) {
      unknown ??= s.unknown;
      return whole;
    }
    renamed.push(...s.renamed);
    return `{${s.text}}`;
  });
  if (unknown !== null) return { unknown };
  if (to === undefined) return { input: out, to, renamed };
  const end = findSlot(to, ids);
  if ("unknown" in end) return { unknown: end.unknown };
  return { input: out, to: end.text, renamed: [...renamed, ...end.renamed] };
}

/** An oracle that only does arithmetic on decimals, with F for mpf: its value is then a Fraction, and `exact` follows from it. */
export const exactSpelling = (oracle: string): string => (/\b(sqrt|ln|log10|exp|sin|cos|tan|pi|e|findroot)\b/.test(oracle) ? oracle : oracle.replace(/\bmpf\(/g, "F("));

const finds = (t: HuntTask): string | undefined => /^find (H\d+)/.exec(t.result)?.[1];
const settingsOf = (t: HuntTask): { settings?: { angle?: "deg"; digits?: number } } => {
  const digits = (t.settings?.digits as number | undefined) ?? 12;
  const s = { ...(t.settings?.angle === "deg" ? { angle: "deg" as const } : {}), ...(digits !== 12 ? { digits } : {}) };
  return Object.keys(s).length ? { settings: s } : {};
};
const spelledWith = (t: HuntTask, spell: (o: string) => string): string => spell(t.oracle!).replace(/(?<![\w.])findroot\((?=.*solver=)/g, "mp.findroot(");

function casTask(t: HuntTask, spell: (o: string) => string, out: Views): void {
  const list = (why: string): void => void out.listed.push({ id: t.id, why });
  if (t.duplicate_of) return list(`duplicate_of ${t.duplicate_of}`);
  if (t.result === "drawing" || t.result.startsWith("drawing")) return list("a drawing (casback's: casback-known.yaml has no case form)");
  if (!t.oracle || t.oracle_value === undefined) return list(finds(t) ? `no oracle (${t.result})` : "no oracle (judged by eye or by the drawing read back)");
  const find = finds(t);
  const input = t.input!;
  const push = (row: Omit<GoldenRow, "id" | "kind">, values: string[]): void => void out.wanted.push({ file: "precision.yaml", row: { id: t.id, kind: "cas", ...row }, values });
  const text = CAS_TEXT[t.id];
  if (text) return push({ input, expect: text.expect, source: "derived", note: text.note }, []);
  // rule C (HUNT-2.md), as G533's rows: solve's list is checked by how many distinct real roots it holds
  if (/^solve\([^,]*(,x)?\)$/.test(input)) {
    const roots = t.oracle_value.split(",").length;
    return push({ input: `size(${input})`, expect: String(roots), mark: "=", source: "derived", note: `rule C: ${roots} distinct real root(s), as the oracle lists them${find ? `; HUNT.md ${find}; G322` : ""}` }, []);
  }
  const shownDigits = /^evalf\(.*,(\d+)\)$/.exec(input)?.[1];
  const settings = { ...(t.settings?.angle === "deg" ? { angle: "deg" as const } : {}), ...(shownDigits ? { shown: Number(shownDigits) } : {}) };
  const oracle = spelledWith(t, spell);
  const fix = find ? PENDING_FIX[find] : undefined;
  const warn = WARN_NOW[t.id];
  if (find && !fix) throw new Error(`huntViews: ${t.id}: no package for HUNT.md ${find}`);
  push(
    {
      input,
      ...(Object.keys(settings).length ? { settings } : {}),
      // an exact fraction is shown as one: the oracle's Fraction as its own text
      oracle: /^-?\d+\/\d+$/.test(t.oracle_value) ? `S(str(${oracle}))` : oracle,
      ...(warn ? { mark: "⚠" } : t.mark ? { mark: t.mark } : {}),
      source: "oracle",
      ...(find
        ? { status: "pending" as const, note: `HUNT.md ${find}; ${fix}` }
        : warn
          ? { note: warn }
          : t.mark === "⚠"
            ? { note: `${t.id}: the right value under ⚠, as designed` }
            : {}),
    },
    [t.oracle_value],
  );
}

function unitTask(t: HuntTask, repo: string, spell: (o: string) => string, out: Views): void {
  const list = (why: string): void => void out.listed.push({ id: t.id, why });
  if (t.duplicate_of) return list(`duplicate_of ${t.duplicate_of}`);
  if (t.result.startsWith("not ")) return list(t.result);
  const find = finds(t);
  if (find) return list(`find ${find}: ${NO_PENDING_FORM[find] ?? "no golden form"}`);
  const refused = t.result.startsWith("refused");
  if (!refused && (!t.oracle || t.oracle_value === undefined)) return list("no oracle");
  if (t.settings?.decimalComma) return list("decimal comma (no golden setting)");
  if (((t.settings?.digits as number | undefined) ?? 12) !== 12) return list("units.yaml runs at 12 digits (no digits setting)");
  const mapped = mapSlots(t.input!, t.to, unitIds(repo));
  if ("unknown" in mapped) return list(`{${mapped.unknown}} is no Find id`);
  const head = { id: t.id, input: mapped.input, ...(mapped.to !== undefined ? { to: mapped.to } : {}), ...settingsOf(t) };
  const renamed = mapped.renamed.length ? `ids through find/units.yaml rename: ${[...new Set(mapped.renamed)].join(", ")}` : "";
  if (refused) {
    const shown = t.shown as unknown as string;
    if (!shown.startsWith("REFUSED: ")) throw new Error(`huntViews: ${t.id}: a refusal without its message`);
    const now = MESSAGE_NOW[t.id];
    const note = [now?.note, renamed].filter(Boolean).join("; ");
    out.wanted.push({ file: "units.yaml", row: { ...head, message: now?.message ?? shown.slice("REFUSED: ".length), source: "derived", ...(note ? { note } : {}) }, values: [] });
    return;
  }
  const sigma = t.unc_oracle !== undefined;
  const exact = EXACT_TEXT[t.id];
  out.wanted.push({
    file: "units.yaml",
    row: {
      ...head,
      oracle: exactSpelling(spelledWith(t, spell)),
      ...(sigma ? { mark: "≈" } : {}),
      ...(exact ? { exact } : {}),
      ...(sigma ? { unc_oracle: spell(t.unc_oracle!) } : {}),
      source: "oracle",
      ...(renamed ? { note: renamed } : {}),
    },
    values: [t.oracle_value!],
    ...(sigma ? { uncValue: t.unc_value! } : {}),
  });
}

/** One Solve run: a single equation, or a system whose unknowns are the parts. */
function solveTask(parts: HuntTask[], id: string, spell: (o: string) => string, out: Views): void {
  const t = parts[0]!;
  const why = t.duplicate_of ? `duplicate_of ${t.duplicate_of}` : parts.some((p) => !p.oracle || p.oracle_value === undefined) ? "no oracle" : null;
  if (why) return void out.listed.push(...parts.map((p) => ({ id: p.id, why })));
  const system = Array.isArray(t.eq);
  if (system && parts.length !== t.eq!.length) throw new Error(`huntViews: ${id}: ${parts.length} parts for ${t.eq!.length} unknowns`);
  const settings = settingsOf(t);
  const kind = system ? "system" : settings.settings ? "one" : undefined; // solve1's cases read no settings
  const oracles = parts.map((p) => spelledWith(p, spell));
  out.wanted.push({
    file: "solve.yaml",
    row: { id, ...(kind ? { kind } : {}), eq: t.eq!, var: t.var!, guess: t.guess!, ...settings, oracle: system ? `[${oracles.join(", ")}]` : oracles[0]!, source: "oracle" },
    values: parts.map((p) => p.oracle_value!),
  });
}

function polyTask(t: HuntTask, out: Views): void {
  const oracle = POLY_ORACLE[t.id];
  if (!oracle) throw new Error(`huntViews: ${t.id}: no oracle written for its polynomial`);
  out.wanted.push({ file: "solve.yaml", row: { id: t.id, kind: "poly", eq: t.eq!, var: t.var!, ...settingsOf(t), oracle, source: "oracle" }, values: [] });
}

/** One Plot analysis: a point's x and y are two tasks of the hunt and one row. */
function functionTask(parts: HuntTask[], id: string, spell: (o: string) => string, out: Views): void {
  const answering: HuntTask[] = [];
  for (const p of parts) {
    const why = p.duplicate_of
      ? `duplicate_of ${p.duplicate_of}`
      : p.kind === "function-table"
        ? p.result
        : p.result.startsWith("refused")
          ? "a refusal (function.yaml has no refusal form)"
          : !p.oracle || p.oracle_value === undefined
            ? "no oracle"
            : null;
    if (why) out.listed.push({ id: p.id, why });
    else answering.push(p);
  }
  if (!answering.length) return;
  const t = answering[0]!;
  const kind = t.kind!;
  // a slope's parts without an oracle are the point itself: its one row is the derivative
  const point = kind === "root" || kind === "extremum" || kind === "intersection";
  if (answering.length !== (point ? 2 : 1)) throw new Error(`huntViews: ${id}: ${answering.length} parts with an oracle`);
  const oracles = answering.map((p) => spelledWith(p, spell));
  const ext = kind === "extremum" ? EXTREMUM[id] : undefined;
  if (kind === "extremum" && !ext) throw new Error(`huntViews: ${id}: no kind written for its extremum`);
  const fields = Object.fromEntries((["f", "g", "x0", "lo", "hi", "a", "b"] as const).flatMap((k) => (t[k] !== undefined ? [[k, t[k]]] : [])));
  out.wanted.push({
    file: "function.yaml",
    row: {
      id: point ? id : t.id,
      kind,
      ...fields,
      ...settingsOf(t),
      oracle: point ? `[${[...oracles, ...(ext ? [`S('${ext.kind}')`] : [])].join(", ")}]` : oracles[0]!,
      source: "oracle",
      ...(ext ? { note: ext.note } : {}),
    },
    values: answering.map((p) => p.oracle_value!),
  });
}

/** The golden rows of the view tasks among `tasks`, and the tasks that have none. */
export function viewCandidates(tasks: HuntTask[], repo: string, spell: (o: string) => string): Views {
  const out: Views = { wanted: [], listed: [] };
  const groups = new Map<string, HuntTask[]>();
  for (const t of tasks) {
    if (!isView(t)) continue;
    const slow = TOO_SLOW[t.id];
    if (slow) out.listed.push({ id: t.id, why: slow });
    else if (t.kind === "cas") casTask(t, spell, out);
    else if (t.kind === "unit") unitTask(t, repo, spell, out);
    else if (t.kind === "solve-poly") polyTask(t, out);
    else if (t.kind === "paste") out.listed.push({ id: t.id, why: "a paste (an e2e path, for the next e2e package)" });
    else {
      const id = t.id.replace(/-[a-z]$/, "");
      groups.set(id, [...(groups.get(id) ?? []), t]);
    }
  }
  for (const [id, parts] of groups) (parts[0]!.kind === "solve" ? solveTask : functionTask)(parts, id, spell, out);
  return out;
}

/** What makes two rows of one of these files the same run. */
export function viewKey(file: ViewFile, row: object): string {
  const c = row as Record<string, unknown> & { settings?: { angle?: string; digits?: number } };
  const text = (v: unknown): string => JSON.stringify(v ?? null).replace(/\s+/g, "");
  const fields = file === "units.yaml" ? ["input", "to", "tap", "define", "letters", "slotted", "lone"] : ["kind", "eq", "var", "guess", "knowns", "before", "f", "g", "x0", "lo", "hi", "a", "b", "xs"];
  const kind = file === "solve.yaml" && (c.kind === "one" || c.kind === undefined) ? "one" : c.kind;
  return JSON.stringify([file, ...fields.map((k) => text(k === "kind" ? kind : c[k])), c.settings?.angle ?? "rad", file === "units.yaml" ? 12 : (c.settings?.digits ?? 12)]);
}

/** units.yaml fills: `exact` of a rational value, and `unc` and `shown` of a σ, by oracle.py's own functions from the row's oracles. */
export function unitFields(repo: string, py: string, rows: GoldenRow[]): { exact: string | null; unc?: string; shown?: string; unc12?: string }[] {
  const code = `
import json, sys
sys.path.insert(0, sys.argv[1])
import oracle as O
from fractions import Fraction
out = []
for r in json.load(sys.stdin):
    O.mp.dps = 70
    v = eval(r["oracle"], O.namespace())
    d = {"exact": str(Fraction(v)) if isinstance(v, (int, Fraction)) else None}
    if "unc_oracle" in r:
        s = eval(r["unc_oracle"], O.namespace())
        d["unc12"] = O.display(s, 12)
        if O.M(s) == 0:
            d["unc"], d["shown"] = "0", O.display(v, 12) + " ± 0"
        else:
            text, place = O.two_digits(s)
            d["unc"], d["shown"] = text, O.two_digits(v, place)[0] + " ± " + text
    out.append(d)
print(json.dumps(out))
`;
  const run = spawnSync(py, ["-c", code, join(repo, "tests/golden")], { encoding: "utf8", input: JSON.stringify(rows) });
  if (run.status !== 0) throw new Error(`huntViews: ${run.stderr}`);
  return JSON.parse(run.stdout) as { exact: string | null; unc?: string; shown?: string; unc12?: string }[];
}
