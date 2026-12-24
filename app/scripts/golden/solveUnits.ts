// SPDX-License-Identifier: GPL-3.0-or-later
// stage solveunits (G522): Solve with units end to end, on G500's builder (units/solveJob.ts) and the solver.
//   (1) tests/golden/solve-units.yaml: equations with unit slots, knowns and unknowns in unit-case.ts syntax; the value
//       (in the unit the plain request is solved in) and its unit, or the refusal's words.
//   (2) the scale sweep: every row of solve.yaml but `kind: poly` with each unknown v replaced by V/L, L a known of 1 km and
//       V an unknown in m (its guess 1000 × the case's). It must come out as the plain case through the same host.solve:
//       ok, "no root found" and ⚠ the same, and 1000 × the plain answer on every digit both show (the confirmed digits
//       may differ). A wrong factor in the builder gives right-looking digits with a blind ⚠ (S45 section 4).
import { existsSync, readFileSync } from "node:fs";
import { EngineHost } from "../../src/engine/host.ts";
import { type Case, type Expect } from "../../src/goldenRun.ts";
import { decimalFromString, formatReal, toText } from "../../src/engine/format.ts";
import { infoText } from "../../src/i18n/enInfo.ts";
import { factorTable, type FactorTable } from "../../src/units/factors.ts";
import { solveJob, solveUnitErrorText, type SolveJobInput } from "../../src/units/solveJob.ts";
import type { UnitSlot } from "../../src/units/types.ts";
import type { IndexItem } from "../../src/find/types.ts";
import type { SolveRequest } from "../../src/engine/types.ts";
import { requestOf, slotOf } from "../unit-case.ts";
import { shownOf } from "./cases.ts";
import { root, ROUNDS, cases, freshHost, report, list, caseSettings } from "./lib.ts";

/** What one solve came to: ok with its shown roots (and ⚠ n each), or why not. */
interface Outcome {
  state: string;
  warn: boolean;
  shown: string[];
  n: (number | undefined)[];
}

/** A row's `3*{p:C}`: the number and the slot; text with no slot is a plain number. */
function valueOf(text: string, table: FactorTable): { value: string; slot?: UnitSlot } {
  const m = /^(.*?)\*?\{([^}]*)\}$/.exec(text.trim());
  return m ? { value: m[1] === "" ? "1" : m[1]!, slot: slotOf(m[2]!, table) } : { value: text.trim() };
}

/** The solve of one request as the Solve app runs it: the case's Home stores first (purged after), then host.solve. */
function solveOf(host: EngineHost, req: SolveRequest, c: Case): Outcome {
  const s = caseSettings(c);
  const stored = (c.before ?? []).map((b) => (host.home(b, s), /^(\w+):=/.exec(b)?.[1])).filter((n): n is string => n !== undefined);
  try {
    const r = host.solve(req, s);
    if (r.ok) {
      const o = shownOf(r.roots.map((x) => x.result), s.digits);
      return { state: "ok", warn: r.warn || o.warn, shown: o.shown, n: o.n };
    }
    return { state: r.error === "no-root" ? "no root found" : r.error === "bad-input" ? "bad input" : infoText(r.info), warn: r.warn, shown: [], n: [] };
  } finally {
    if (stored.length) host.home(`purge(${stored.join(",")})`, s);
  }
}

/** Part 1: a row's job and solve; the refusal's words, or the shown values with the unit of each. */
async function rowOutcome(host: EngineHost, c: Case, table: FactorTable): Promise<{ text: string; got: Outcome | null; units: string[] }> {
  const input: SolveJobInput = {
    equations: (c.eqs ?? []).map((e) => requestOf(e, undefined, table)),
    knowns: Object.entries(c.knowns ?? {}).map(([name, t]) => ({ name, ...valueOf(t, table) })),
    targets: Object.entries(c.targets ?? {}).map(([name, t]) => ({ name, guess: valueOf(t, table).value, ...(valueOf(t, table).slot ? { slot: valueOf(t, table).slot! } : {}) })),
  };
  const job = await solveJob(input, table, { unitDims: (e, u) => Promise.resolve(host.unitDims(e, u)) });
  if ("error" in job) return { text: `refused: ${solveUnitErrorText(job)}`, got: null, units: [] };
  const got = solveOf(host, job.request, c);
  return { text: got.state, got, units: job.units.map((u) => u.scale.text) };
}

/** `text` (a displayed number) × 10^shift, rounded to n significant digits as STD prints it; null when that could round the wrong way. */
function roundedAt(text: string, n: number, shift = 0): string | null {
  const v = decimalFromString(text.replace("E", "e"));
  if (!v || v.digits.slice(n) === "5") return null;
  return toText(formatReal({ ...v, exp: v.digits === "" ? v.exp : v.exp + shift }, { format: "STD", digits: n }));
}

/** 1000 × a decimal guess, as plain text (`0.0014` → `1.4`, `-5.5` → `-5500`). */
export function times1000(t: string): string {
  const v = decimalFromString(t);
  if (!v || v.digits === "") return t;
  const [d, e] = [v.digits, v.exp + 3]; // e: the exponent of the first digit
  const body = e >= d.length - 1 ? d + "0".repeat(e - d.length + 1) : e >= 0 ? `${d.slice(0, e + 1)}.${d.slice(e + 1)}` : `0.${"0".repeat(-e - 1)}${d}`;
  return (v.neg ? "-" : "") + body;
}

/** Why the scaled outcome is not 1000 × the plain one, or null. */
export function scaleMismatch(plain: Outcome, scaled: Outcome, digits: number): string | null {
  if (plain.state !== scaled.state) return `${scaled.state}, plain ${plain.state}`;
  if (plain.warn !== scaled.warn) return `⚠ ${scaled.warn}, plain ${plain.warn}`;
  if (plain.state !== "ok") return null;
  if (plain.shown.length !== scaled.shown.length) return `${scaled.shown.length} roots, plain ${plain.shown.length}`;
  for (const [i, a] of plain.shown.entries()) {
    const b = scaled.shown[i]!;
    const m = Math.min(plain.n[i] ?? digits, scaled.n[i] ?? digits);
    let [x, y] = [roundedAt(a, m, 3), roundedAt(b, m)];
    if (x === null || y === null) [x, y] = [roundedAt(a, m - 1, 3), roundedAt(b, m - 1)];
    if (x === null || y === null || x !== y) return `${b}, 1000 × ${a} = ${roundedAt(a, digits, 3) ?? "?"}, compared at ${m} digits`;
  }
  return null;
}

const NAME = (v: string) => new RegExp(`(?<![\\w.])${v}(?![\\w(])`, "g");

/** Cases whose sweep is red today, and not the builder's (the same equation typed without units, `x/1000` for the scale, is as
 *  red on host.solve): the id and why. One that now passes fails the gate, so the line is cut when the solver's fix lands.
 *  tan-pole (a pole taken as a root at scale 1000, sofia's review 2026-11-16) passes since G524. Each entry names its backlog finding (docs/backlog.md). */
const SWEEP_KNOWN = new Map<string, string>([
  ["g823-sinc-hole-2", "F578: the removable-singularity check (G823) sees a root of sin(V/L)/(V/L) = 1 at the scale 1000 from the guess 2000, as the plain one does not"],
  ["g823-sinc-hole-sqrt2", "F578: as g823-sinc-hole-2, at the hole sqrt(2) × 1000"],
  ["g842-pow10-overflow", "F579: no root found for 10^(x/1000) = 10^250 from 1000: the search does not reach the root 250000 before double overflow"],
  ["g842-pow2-overflow", "F579: as g842-pow10-overflow for 2^(x/1000) = 10^200"],
]);

/** A solve.yaml case with every unknown v replaced by (v/L): L a known of 1 km, v an unknown of m, its guess × 1000. */
async function scaledOutcome(host: EngineHost, c: Case, table: FactorTable): Promise<Outcome> {
  const vars = list(c.var);
  const eqs = list(c.eq);
  const used = new Set(eqs.join(" ").match(/[A-Za-z_]\w*/g));
  const L = ["Lk", "Lq", "Lz"].find((n) => !used.has(n) && !vars.includes(n))!;
  const equations = eqs.map((e) => vars.reduce((t, v) => t.replace(NAME(v), `(${v}/${L})`), e));
  const input: SolveJobInput = {
    equations: equations.map((e) => requestOf(e, undefined, table)),
    knowns: [{ name: L, value: "1", slot: slotOf("k:m", table) }, ...Object.entries(c.knowns ?? {}).map(([name, value]) => ({ name, value }))],
    targets: vars.map((name, i) => ({ name, guess: times1000(list(c.guess)[i]!), slot: slotOf("m", table) })),
  };
  const job = await solveJob(input, table, { unitDims: (e, u) => Promise.resolve(host.unitDims(e, u)) });
  if ("error" in job) return { state: `refused: ${solveUnitErrorText(job)}`, warn: false, shown: [], n: [] };
  return solveOf(host, job.request, c);
}

function plainOutcome(host: EngineHost, c: Case): Outcome {
  const knowns = Object.entries(c.knowns ?? {}).map(([name, value]) => ({ name, value }));
  return solveOf(host, { kind: "equations", equations: list(c.eq), unknowns: list(c.var), guesses: list(c.guess), knowns }, c);
}

export async function stageSolveUnits(): Promise<void> {
  const indexFile = process.env.FIND_INDEX_JSON ?? `${root}app/src/find/_gen/find-index.json`;
  if (!existsSync(indexFile)) {
    report("solveunits", false, `no Find index at ${indexFile}: run npm run index (N62_QALC_DL_DIR=<main checkout>/engine/qalc/_downloads in a worktree)`);
    return;
  }
  const table = factorTable(JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]);
  const rows = cases("solve-units.yaml");
  const sweep = cases("solve.yaml").filter((c) => c.kind !== "poly");
  const got = new Map<string, string[]>();
  const best = new Map<string, number>();
  const timed = async <T>(id: string, f: () => Promise<T>): Promise<T> => {
    const t0 = performance.now();
    const r = await f();
    best.set(id, Math.min(best.get(id) ?? Infinity, performance.now() - t0));
    return r;
  };
  const note = (id: string, text: string) => got.set(id, [...(got.get(id) ?? []), text]);
  for (let r = 0; r < ROUNDS; r++) {
    const host = await freshHost();
    for (const c of rows) {
      const o = await timed(c.id, () => rowOutcome(host, c, table));
      if (!o.got) note(c.id, o.text);
      else note(c.id, o.got.state !== "ok" ? o.got.state : JSON.stringify([o.got.n.some((k) => k !== undefined) || o.got.warn ? "⚠" : "", o.got.shown.length === 1 ? o.got.shown[0] : o.got.shown, o.units.length === 1 ? o.units[0] : o.units]));
    }
    for (const c of sweep) {
      const bad = await timed(`sweep ${c.id}`, async () => {
        const [plain, scaled] = [plainOutcome(host, c), await scaledOutcome(host, c, table)];
        return scaleMismatch(plain, scaled, caseSettings(c).digits) ?? "";
      });
      note(`sweep ${c.id}`, bad);
    }
  }
  let pass = 0;
  for (const c of rows) {
    const want =
      c.message !== undefined ? `refused: ${c.message}` : JSON.stringify(["", c.expect as Expect, c.unit as Expect]);
    const gots = got.get(c.id)!;
    if (gots.every((g) => g === want)) pass++;
    else console.log(`  solveunits ${c.id}: got ${[...new Set(gots)].join(" / ")}, expect ${want}`);
  }
  let swept = 0;
  let known = 0;
  for (const c of sweep) {
    const bad = [...new Set(got.get(`sweep ${c.id}`)!)].filter((x) => x !== "");
    const why = SWEEP_KNOWN.get(c.id);
    if (why !== undefined) {
      if (bad.length) known++;
      else console.log(`  solveunits sweep ${c.id}: now passes, but is listed as known (${why}): remove it from SWEEP_KNOWN`);
      if (!bad.length) continue;
    } else if (bad.length) console.log(`  solveunits sweep ${c.id}: ${bad.join(" / ")}`);
    else swept++;
  }
  const ok = pass === rows.length && swept + known === sweep.length && known === SWEEP_KNOWN.size;
  const times = [...best.values()].sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.ceil(0.95 * times.length) - 1)] ?? 0;
  report("solveunits", ok, `${pass}/${rows.length} rows match, scale sweep ${swept}/${sweep.length} match${known ? ` (${known} known)` : ""}, rounds ${ROUNDS}; best of ${ROUNDS} per case: p95 ${p95.toFixed(1)} ms, max ${(times.at(-1) ?? 0).toFixed(1)} ms`);
}
