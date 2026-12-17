// SPDX-License-Identifier: GPL-3.0-or-later
// G500 (S45, docs/archive/r-solveunits.md section 3): the dimensions of Solve's unknowns, Giac side (EngineHost.unitDims).
// An equation comes as Giac text with every unit as factor × dimension symbols and every term's coefficient a symbol of
// its own (solveJob.ts), so no term is worth 0 and no two cancel. Each unknown U is written U·pasdimU<i>, a base of its
// own; the exponents of the terms of the numerator and of the denominator of left − right are read, and homogeneity (the
// terms of each one dimension) is solved for U's exponents with one linsolve: one Giac call. A second call puts the
// dimensions in and runs the unit view's check on each equation (function arguments), which also gives the equation's
// own dimension. What it shares with the unit evaluator comes in as a DimsKit (units/evaluate.ts DIMS_KIT): engine/ imports
// no unit code. Synchronous, UI-free. Only erasable TypeScript syntax.
import { toExactLiterals } from "./homeEval.ts";
import { callsOf, isError, mapNames, names, splitList, topLevelArgs } from "./giacPrint.ts";
import type { GiacBridge } from "./bridge.ts";
import type { Giac } from "./numeric.ts";

/** The refusals this read gives, in the words of units/types.ts (SolveUnitError). */
type UnitError = { error: "engine"; detail: string } | { error: "store" | "equationMany" | "divzero" | "function" };
type SolveUnitError =
  | { error: "dimension"; eq: number; dims: [string, string] }
  | { error: "nofit"; eq: number; name: string }
  | { error: "unfixed"; name: string; system?: true }
  | { error: "inside"; name: string; fn: string }
  | { error: "unit"; eq?: number; why: UnitError };
/** The answer: units/types.ts UnitDims. */
export type DimsAnswer = { unknowns: string[]; equations: string[] } | SolveUnitError;

/** pasuq's answer (units/evaluate.ts checked). */
type Checked = { kind: "term"; exps: string[] } | { kind: "sum"; terms: string[][] } | { kind: "function"; mixed?: string[] } | { kind: "trig" | "zero" | "undefined" };

/** What the dimension read takes from the unit evaluator and its dimension keys. */
export interface DimsKit {
  bases: readonly { symbol: string }[];
  dimKeyOf(exponents: readonly string[]): string;
  dimSymbols(key: string): string;
  dimensionText(key: string): string;
  isExponent(s: string): boolean;
  equationSides(formula: string): [string, string] | "many" | null;
  byDimension(a: string, b: string): number;
  checkArgs(text: string): string;
  checked(text: string): Checked | null;
  withAngles(text: string): string;
  /** The functions of a pure number, sin cos tan, and the inverses, by their typed names. */
  pure: readonly string[];
  trig: readonly string[];
  inverses: readonly string[];
}

/** The most unknowns one request may have: each has a positive symbol of its own. */
const MAX_UNKNOWNS = 16;
const unknownSymbol = (i: number): string => `pasdimU${i}`;

/**
 * For NB base dimensions; loaded with UNIT_DEFINITIONS (EngineHost loads both again after a restart cleared them):
 * - pasudx(f,S): the exponents d·∂t/∂d / t of each term t of expand(f) on the symbols S, one row per term; none for 0. An
 *   exponent that is no number (a sum under a root) stays an expression, and its row is not read;
 * - pasuds(F,S,V,k): for the expressions F, [rows, sol, bad]: rows per expression [numerator's, denominator's], sol
 *   linsolve's answer for the exponents V of the k unknowns (V itself without a constraint, [] without an answer), bad the
 *   first expression at which the constraints so far have no answer (-1 none). Each row read is put beside the first.
 */
export const dimsDefinitions = (NB: number): readonly string[] => [
  ...Array.from({ length: MAX_UNKNOWNS }, (_, i) => `assume(${unknownSymbol(i)}>0)`),
  `pasudx(pasf_,pasS_):={local past_,pasr_,pasj_,pask_,pasb_,pase_; if (type(pasf_)!=DOM_SYMBOLIC and pasf_==0) return []; ` +
    `past_:=expand(pasf_); if (type(past_)==DOM_SYMBOLIC and sommet(past_)=='+') { past_:=[op(past_)]; } else { past_:=[past_]; } pasr_:=[]; ` +
    `for (pasj_:=0;pasj_<size(past_);pasj_++) { pasb_:=[]; for (pask_:=0;pask_<size(pasS_);pask_++) { pase_:=0; ` +
    `if (has(past_[pasj_],pasS_[pask_])) { pase_:=normal(pasS_[pask_]*diff(past_[pasj_],pasS_[pask_])/past_[pasj_]); } pasb_:=append(pasb_,pase_); } ` +
    `pasr_:=append(pasr_,pasb_); } return pasr_; }`,
  `pasuds(pasF_,pasS_,pasV_,pask_):={local pasR_,pasC_,pasi_,pasf_,pasp_,pash_,pasj_,pasb_,pasu_,pasq_,pasa_,pas0_,pasc_,pass_,pasbad_,pasl_; ` +
    `pasR_:=[]; pasC_:=[]; pass_:=pasV_; pasbad_:=-1; ` +
    `for (pasi_:=0;pasi_<size(pasF_);pasi_++) { pasf_:=normal(pasF_[pasi_]); pasp_:=[pasudx(numer(pasf_),pasS_),pasudx(denom(pasf_),pasS_)]; pasR_:=append(pasR_,pasp_); ` +
    `pasl_:=size(pasC_); ` +
    `for (pash_:=0;pash_<2;pash_++) { pas0_:=[]; for (pasj_:=0;pasj_<size(pasp_[pash_]);pasj_++) { pasa_:=pasp_[pash_][pasj_]; if (lvar(pasa_)==[]) { ` +
    `if (pas0_==[]) { pas0_:=pasa_; } else { for (pasb_:=0;pasb_<${NB};pasb_++) { pasc_:=pasa_[pasb_]-pas0_[pasb_]; ` +
    `for (pasu_:=0;pasu_<pask_;pasu_++) { pasc_:=pasc_+(pasa_[${NB}+pasu_]-pas0_[${NB}+pasu_])*pasV_[pasu_*${NB}+pasb_]; } ` +
    `pasc_:=normal(pasc_); if (pasc_!=0) { pasC_:=append(pasC_,pasc_); } } } } } } ` +
    `if (pasbad_<0 and size(pasC_)>pasl_) { if (pask_==0) { pasbad_:=pasi_; } else { pass_:=linsolve(pasC_,pasV_); if (size(pass_)==0) { pasbad_:=pasi_; } } } } ` +
    `if (pasbad_>=0) { pass_:=[]; } return [pasR_,pass_,pasbad_]; }`,
];

/** `text` with each call of `of` replaced by what `to` makes of it and its arguments, outermost first. */
function mapCalls(text: string, of: readonly string[], to: (name: string, args: string[]) => string): string {
  let out = "";
  let i = 0;
  for (const c of callsOf(text, of, "typed")) {
    if (c.at < i) continue;
    if (c.close < 0) break;
    out += text.slice(i, c.at) + to(c.name, topLevelArgs(text.slice(c.open + 1, c.close), "typed"));
    i = c.close + 1;
  }
  return out + text.slice(i);
}

/** abs, max and min keep their argument's dimension: each as its first argument, the others of max and min pushed to
 *  `same` as differences from it, which must be homogeneous too. */
function sameDimension(text: string, same: string[]): string {
  return mapCalls(text, ["abs", "max", "min"], (_name, args) => {
    const [first, ...rest] = args.map((a) => sameDimension(a, same));
    for (const a of rest) same.push(`(${first ?? "0"})-(${a})`);
    return `(${first ?? "0"})`;
  });
}

const pureCalls = (kit: DimsKit): readonly string[] => [...kit.pure, ...kit.trig.map((f) => `pasu${f}`)];
const angleCalls = (kit: DimsKit): readonly string[] => kit.inverses.map((f) => `pasu${f}`);

/** `text` as the dimension read takes it: a function of a pure number as 1, an inverse as one rad, the cube root as a power. */
function readable(kit: DimsKit, text: string): string {
  const flat = mapCalls(mapCalls(text, pureCalls(kit), () => "(1)"), angleCalls(kit), () => "(pasdimA)");
  return mapCalls(flat, ["pasusurd"], (_name, [x, n]) => `((${readable(kit, x ?? "0")})^(1/(${n ?? "1"})))`);
}

const holdsName = (text: string, name: string): boolean => [...names(text, "typed")].some((w) => !w.call && w.name === name);

/** The function (as typed: sin, not pasusin) whose argument holds `name` in `text`, or null. */
function functionAround(kit: DimsKit, text: string, name: string): string | null {
  const c = callsOf(text, [...pureCalls(kit), ...angleCalls(kit)], "typed").find((x) => x.close >= 0 && holdsName(text.slice(x.open + 1, x.close), name));
  return c ? (c.name.startsWith("pasu") ? c.name.slice(4) : c.name) : null;
}

/** A row of exponents as numbers' texts, or null when one of them is not a number. */
function exponents(kit: DimsKit, row: string): string[] | null {
  const e = splitList(row);
  return e && e.every(kit.isExponent) ? e : null;
}

function mismatch(kit: DimsKit, eq: number, keys: readonly string[]): SolveUnitError | null {
  const dims = [...new Set(keys)].sort(kit.byDimension);
  return dims.length < 2 ? null : { error: "dimension", eq, dims: [kit.dimensionText(dims[0]!), kit.dimensionText(dims[1]!)] };
}

const refused = (why: UnitError, eq?: number): SolveUnitError => ({ error: "unit", ...(eq !== undefined ? { eq } : {}), why });

/** One expression of the read: equation `eq`'s left − right, or a pair of max's or min's arguments in it. */
interface Read {
  eq: number;
  text: string;
}

/** The first two dimensions that differ among the terms without an unknown, per expression, or null. */
function knownMismatch(kit: DimsKit, reads: readonly Read[], rows: readonly string[], k: number): SolveUnitError | null {
  const NB = kit.bases.length;
  for (const [i, r] of reads.entries()) {
    for (const part of splitList(rows[i] ?? "") ?? []) {
      const keys: string[] = [];
      for (const row of splitList(part) ?? []) {
        const e = exponents(kit, row);
        if (e && e.slice(NB, NB + k).every((x) => x === "0")) keys.push(kit.dimKeyOf(e.slice(0, NB)));
      }
      const m = mismatch(kit, r.eq, keys);
      if (m) return m;
    }
  }
  return null;
}

/** The first unknown that a term of expression `i` holds (an exponent that is not 0), as its index, else 0. */
function unknownIn(rows: readonly string[], i: number, k: number, NB: number): number {
  const terms = (splitList(rows[i] ?? "") ?? []).flatMap((p) => splitList(p) ?? []).map((row) => splitList(row) ?? []);
  for (let u = 0; u < k; u++) if (terms.some((t) => t[NB + u] !== undefined && t[NB + u] !== "0")) return u;
  return 0;
}

/**
 * The dimensions of `unknowns` (free names in `equations`) and of each equation. `equations` are Giac texts, `left=right`
 * or one expression (= 0). An unknown that stands only inside functions is a pure number; the check then decides.
 */
export function unitDimsEval(giac: Giac, kit: DimsKit, bridge: Pick<GiacBridge, "parse">, equations: readonly string[], unknowns: readonly string[], need: (text: string) => void): DimsAnswer {
  const k = unknowns.length;
  const NB = kit.bases.length;
  if (k > MAX_UNKNOWNS) return refused({ error: "engine", detail: `${k} unknowns` });
  // a store would leave a name holding our dimension symbols, as in the unit view (G390): refused before any eval
  const stores = equations.findIndex((e) => bridge.parse(e).targets.length);
  if (stores >= 0) return refused({ error: "store" }, stores + 1);
  need(equations.join("\n"));
  const diffs: string[] = [];
  const reads: Read[] = [];
  for (const [i, e] of equations.entries()) {
    const sides = kit.equationSides(e);
    if (sides === "many") return refused({ error: "equationMany" }, i + 1);
    const diff = kit.withAngles(toExactLiterals(sides ? `(${sides[0]})-(${sides[1]})` : `(${e})`));
    diffs.push(diff);
    const same: string[] = [];
    reads.push({ eq: i + 1, text: readable(kit, sameDimension(diff, same)) });
    for (const s of same) reads.push({ eq: i + 1, text: readable(kit, s) });
  }
  const withSymbols = (t: string): string => mapNames(t, (w) => (!w.call && unknowns.includes(w.name) ? `(${w.name}*${unknownSymbol(unknowns.indexOf(w.name))})` : null), "typed");
  const symbols = [...kit.bases.map((b) => b.symbol), ...unknowns.map((_, i) => unknownSymbol(i))];
  const vars = unknowns.flatMap((_, u) => kit.bases.map((_b, b) => `pasex${u}b${b}`));
  const out = giac.eval(`pasuds([${reads.map((r) => withSymbols(r.text)).join(",")}],[${symbols.join(",")}],[${vars.join(",")}],${k})`);
  const parts = isError(out) ? null : splitList(out);
  const rows = parts?.[0] !== undefined ? splitList(parts[0]) : null;
  if (!parts || !rows || rows.length !== reads.length) return refused({ error: "engine", detail: out });
  const known = knownMismatch(kit, reads, rows, k);
  if (known) return known;
  const bad = Number(parts[2]);
  if (bad >= 0) return { error: "nofit", eq: reads[bad]!.eq, name: unknowns[unknownIn(rows, bad, k, NB)] ?? "" };
  const sol = splitList(parts[1] ?? "");
  if (!sol || sol.length !== vars.length) return refused({ error: "engine", detail: out });
  const keys: string[] = [];
  const inside: string[] = [];
  for (const [u, name] of unknowns.entries()) {
    const e = sol.slice(u * NB, (u + 1) * NB);
    if (e.every(kit.isExponent)) keys.push(kit.dimKeyOf(e));
    else if (!reads.some((r) => holdsName(r.text, name))) {
      keys.push("");
      inside.push(name);
    } else return { error: "unfixed", name, ...(equations.length > 1 ? { system: true as const } : {}) };
  }
  // The check, with the dimensions in: the unit view's reading of each equation, function arguments included.
  const put = (t: string): string =>
    mapNames(t, (w) => {
      const u = w.call ? -1 : unknowns.indexOf(w.name);
      const d = u < 0 ? "" : kit.dimSymbols(keys[u]!);
      return d ? `(${w.name}*${d})` : null;
    }, "typed");
  const checks = diffs.map((d) => `pasuq(normal(${kit.checkArgs(put(sameDimension(d, [])))}))`);
  const ran = giac.eval(`[${checks.join(",")}]`);
  const answers = isError(ran) ? null : splitList(ran);
  if (!answers || answers.length !== diffs.length) return refused({ error: "engine", detail: ran });
  const dims: string[] = [];
  for (const [i, a] of answers.entries()) {
    const c = kit.checked(a);
    const eq = i + 1;
    if (!c) return refused({ error: "engine", detail: ran }, eq);
    if (c.kind === "term") dims.push(kit.dimKeyOf(c.exps));
    else if (c.kind === "zero") dims.push("");
    else if (c.kind === "undefined") return refused({ error: "divzero" }, eq);
    else if (c.kind === "sum" && c.terms.every((t) => t.every(kit.isExponent))) {
      const all = c.terms.map(kit.dimKeyOf);
      const m = mismatch(kit, eq, all);
      if (m) return m;
      dims.push(all[0]!);
    } else {
      const name = inside.find((n) => functionAround(kit, diffs[i]!, n) !== null);
      if (name !== undefined) return { error: "inside", name, fn: functionAround(kit, diffs[i]!, name)! };
      const m = c.kind === "function" && c.mixed ? mismatch(kit, eq, c.mixed) : null;
      return m ?? refused({ error: "function" }, eq);
    }
  }
  return { unknowns: keys, equations: dims };
}
