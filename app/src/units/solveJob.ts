// SPDX-License-Identifier: GPL-3.0-or-later
// G500 (S45, docs/04 4.3, docs/archive/r-solveunits.md sections 3 to 5): Solve's unit job builder, main thread. Equations
// with unit slots, knowns and unknowns with a slot become a plain-number SolveRequest in the units that were typed, so the
// solver and its checks do not change: the 1 of its residual |f|/max(1,|left|,|right|) stays one of the user's units.
// Pure but for the one engine call (the dimensions, engine/unitDims.ts). Loaded by Solve's chunk only.
import type { KnownValue, SolveRequest } from "../engine/types.ts";
import { decimalFromString } from "../engine/format.ts";
import { mapNames, names, outerGroups, unbracket } from "../engine/giacPrint.ts";
import { confirmed } from "../engine/trust.ts";
import { PASDEG } from "../engine/pasdeg.ts";
import { unitText } from "../i18n/enUnits.ts";
import { buildJob, dimensionForm, isAffine, isInterval, isLog, powerKinds, shownUnits, slotDim, slotFactor, slotGiac, slotText, specialIn, sumMixesPowers, tempDifference } from "./build.ts";
import { dimSymbols, parseDimKey, siUnit } from "./dims.ts";
import { equationSides, sideRequest } from "./equationJob.ts";
import type { FactorTable } from "./factors.ts";
import { unitErrorMessage } from "./messages.ts";
import { withPlaceholders } from "./placeholders.ts";
import { siPrefix } from "./siPrefix.ts";
import type { ShownUnit, SolveUnitError, UnitDims, UnitError, UnitRequest, UnitSlot } from "./types.ts";

export interface SolveJobInput {
  /** E1, E2, …: each an equation as the units-mode parser gives it (`X*(2*pasu1)=6*pasu2` with its slots). */
  equations: readonly UnitRequest[];
  /** The Num rows that are not solved for: the row's number, and its unit when the row has a slot. */
  knowns?: readonly (KnownValue & { slot?: UnitSlot })[];
  /** The unknowns, each with its guess (in the row's unit) and its row's slot. */
  targets: readonly { name: string; guess: string; slot?: UnitSlot }[];
}

/** The unit of one unknown's answer. Factors are exact Giac text. */
export interface SolveUnit {
  name: string;
  /** The dimension key ("" for a pure number). */
  dimension: string;
  /** The unit the plain request solves it in, with its factor to SI. */
  scale: { text: string; factor: string; slot?: UnitSlot };
  /** The unit its answer is shown in, with its factor to SI; `prefix`: coherent SI, whose prefix the answer picks
   *  (answerUnit). */
  shown: { text: string; factor: string; slot?: UnitSlot; prefix?: true };
  /** scale's number = factor × shown's number + offset. */
  factor: string;
  offset?: string;
}

export interface SolveJob {
  request: SolveRequest;
  /** One per target, in order. */
  units: SolveUnit[];
}

/** The engine call of a job: Calc.unitDims in the app, EngineHost.unitDims in a test. */
export interface DimsEngine {
  unitDims(equations: string[], unknowns: string[]): Promise<UnitDims>;
}

class Refused extends Error {
  readonly why: SolveUnitError;
  constructor(why: SolveUnitError) {
    super(why.error);
    this.why = why;
  }
}

const refuse = (why: UnitError, eq?: number): Refused => new Refused({ error: "unit", ...(eq !== undefined ? { eq } : {}), why });

/** base^e of a factor, both as text; "1" for e = 0. */
function powerOf(base: string, e: string): string {
  return e === "0" ? "1" : e === "1" ? `(${base})` : `(${base})^(${e})`;
}

/** A factor with the rad of its dimension: rad is 1/pasdeg in the plain equation (as G319's number part), so the parser's
 *  degree factor in sin, cos and tan cancels for an angle and stays for a pure number, in either angle mode. */
function withRad(factor: string, dim: string): string {
  const rad = powerOf(`1/${PASDEG}`, parseDimKey(dim).get("rad") ?? "0");
  if (rad === "1") return factor;
  return factor === "1" ? rad : `(${factor})*${rad}`;
}

const isDigits = (t: string): boolean => t !== "" && [...t].every((c) => c >= "0" && c <= "9");

/** `text` as a fraction of whole numbers when it is a product of them (`*`, `/`, brackets, whole powers), else null. */
function fraction(text: string): { p: bigint; q: bigint } | null {
  let i = 0;
  const eat = (c: string): boolean => text.charAt(i) === c && ++i > 0;
  const whole = (): bigint | null => {
    const from = i;
    while (isDigits(text.charAt(i))) i++;
    return i > from ? BigInt(text.slice(from, i)) : null;
  };
  const atom = (): { p: bigint; q: bigint } | null => {
    if (eat("(")) {
      const v = product();
      return eat(")") ? v : null;
    }
    const n = whole();
    return n === null ? null : { p: n, q: 1n };
  };
  const power = (): { p: bigint; q: bigint } | null => {
    const b = atom();
    if (!b || !eat("^")) return b;
    if (!eat("(")) return null;
    const minus = eat("-");
    const e = whole();
    if (e === null || !eat(")")) return null;
    return minus ? { p: b.q ** e, q: b.p ** e } : { p: b.p ** e, q: b.q ** e };
  };
  function product(): { p: bigint; q: bigint } | null {
    let v = power();
    while (v) {
      const over = text.charAt(i) === "/";
      if (!over && text.charAt(i) !== "*") break;
      i++;
      const f = power();
      v = f && (over ? { p: v.p * f.q, q: v.q * f.p } : { p: v.p * f.p, q: v.q * f.q });
    }
    return v;
  }
  const v = product();
  return v && i === text.length && v.q !== 0n ? v : null;
}

/** A slot's factor to SI without its dimension: build.ts's slotFactor (°C and °F as an interval), as one reduced fraction
 *  where it is one ("5/18"), else as it is ("pi/180"). The equations' divisors come from here too. */
export function factorOf(slot: UnitSlot, table: FactorTable): string {
  const text = slotFactor(slot, table);
  const r = fraction(text);
  if (!r) return unbracket(text, "typed");
  let [x, y] = [r.p, r.q];
  while (y) [x, y] = [y, x % y];
  return r.q / x === 1n ? `${r.p / x}` : `${r.p / x}/${r.q / x}`;
}

/** `text` with every use of the name `name` multiplied by `factor` (`X` → `X*(5/18)`), bracketed where a ÷ or a power
 *  would take only a part of the product. */
function scaled(text: string, name: string, factor: string): string {
  if (factor === "1") return text;
  const by = isDigits(factor) ? factor : `(${factor})`;
  return mapNames(text, (w) => {
    if (w.call || w.name !== name) return null;
    const before = text.slice(0, w.at).trimEnd();
    const after = text.slice(w.at + name.length).trimStart();
    const product = `${name}*${by}`;
    return ["/", "^"].some((c) => before.endsWith(c)) || ["^", "!"].some((c) => after.startsWith(c)) ? `(${product})` : product;
  }, "typed");
}

/** The kind and number of a placeholder's name (`pasu2`, `pask1`), or null. */
function placeholder(name: string): { kind: "u" | "k"; n: number } | null {
  const kind = name.startsWith("pasu") ? "u" : name.startsWith("pask") ? "k" : null;
  return kind && isDigits(name.slice(4)) ? { kind, n: Number(name.slice(4)) } : null;
}

/** `text` with each slot and constant replaced by its factor; a factor of 1 goes with its `*`. */
function withFactors(text: string, factor: (kind: "u" | "k", n: number) => string): string {
  let t = text;
  for (const w of [...names(text, "typed")].reverse()) {
    const p = w.call ? null : placeholder(w.name);
    if (!p) continue;
    const f = factor(p.kind, p.n);
    const [before, after] = [t.slice(0, w.at).trimEnd(), t.slice(w.at + w.name.length).trimStart()];
    const starts = before === "" || ["(", ",", "=", "+", "-"].some((c) => before.endsWith(c));
    if (f !== "1") t = before + (isDigits(f) ? f : `(${f})`) + after;
    else if (before.endsWith("*") && !after.startsWith("^")) t = before.slice(0, -1).trimEnd() + after;
    else if (starts && after.startsWith("*")) t = before + after.slice(1).trimStart();
    else t = `${before}1${after}`;
  }
  return bareNumbers(t);
}

/** `text` without the brackets around a lone number (`X*(2)` → `X*2`); a call keeps its own. */
function bareNumbers(text: string): string {
  let out = "";
  let i = 0;
  for (const g of outerGroups(text, "typed")) {
    if (g.close < 0) break;
    const inside = text.slice(g.open + 1, g.close);
    const parts = inside.split(".");
    const bare = g.caller === "" && text.startsWith("(", g.open) && parts.length <= 2 && parts.every(isDigits);
    out += text.slice(i, g.open) + (bare ? inside : text.charAt(g.open) + bareNumbers(inside) + text.charAt(g.close));
    i = g.close + 1;
  }
  return out + text.slice(i);
}

/** A slot that is one absolute temperature (°C, °F), or null. */
function absoluteOf(slot: UnitSlot, table: FactorTable): { symbol: string; offset: string } | null {
  const t = slot.tokens.length === 1 && slot.per === undefined ? slot.tokens[0]! : undefined;
  const u = t && t.prefix === undefined && !isInterval(slot, t) ? table.units.get(t.unit) : undefined;
  return u && isAffine(u) ? { symbol: u.symbol, offset: u.si!.split("+")[1]! } : null;
}

/** The unit view's refusal of a slot by itself (a level, a unit with no exact factor, a unit of one's own that is gone);
 *  an absolute temperature passes here. */
function slotRefusal(slot: UnitSlot, table: FactorTable): UnitError | null {
  for (const t of slot.tokens) {
    const u = table.units.get(t.unit);
    if (u && isLog(t.unit, u)) return { error: "logarithmic", unit: u.symbol };
  }
  const job = buildJob({ formula: "1*pasu1", slots: [slot] }, table);
  return "error" in job ? job : null;
}

/** An equation as the builder works on it. */
interface Equation {
  req: UnitRequest;
  /** Left and right; one expression (= 0) has no right. */
  sides: string[];
  /** The slots of a bracketed T1 − T2 (G385), by index in req.slots: intervals. */
  intervals: Set<number>;
}

const holdsSlot = (side: string): number[] => {
  const out: number[] = [];
  withPlaceholders(side, (kind, n, all) => {
    if (kind === "u") out.push(n - 1);
    return all;
  });
  return out.sort((a, b) => a - b);
};

/** E`n` with its sides, each through the unit view's builder for its refusals. */
function equationOf(req: UnitRequest, n: number, table: FactorTable): Equation {
  if (req.formula.includes("pasupm(") || req.sigmas?.length || req.uncChips?.length) throw new Refused({ error: "uncertainty" });
  if (req.end) throw refuse({ error: "equationEnd" }, n);
  const split = equationSides(req.formula);
  if (split === "many") throw refuse({ error: "equationMany" }, n);
  const sides = split ?? [req.formula];
  const intervals = new Set<number>();
  for (const side of sides) {
    const own = sideRequest(req, side);
    const job = buildJob(own, table);
    if ("error" in job) throw refuse(job, n);
    // alone on its side the unit view converts °C and dBm; an equation in Solve takes neither
    for (const s of own.slots) {
      const x = specialIn(s, table);
      if (x && isLog(x.id, x.u)) throw refuse({ error: "logarithmic", unit: x.u.symbol }, n);
      if (x && job.absTemp) throw refuse({ error: "temperature", unit: x.u.symbol }, n);
    }
    const diff = tempDifference(own, table);
    if (diff && "slots" in diff) {
      const at = holdsSlot(side);
      for (const i of diff.slots) intervals.add(at[i]!);
    }
  }
  return { req, sides, intervals };
}

/** G161: kinds of power (W, VA, var) that meet as terms of the equation, a known's and an unknown's unit included. */
function mixesPowers(e: Equation, slotOf: ReadonlyMap<string, UnitSlot>, table: FactorTable): boolean {
  const slots = [...e.req.slots];
  const text = mapNames(e.sides.length > 1 ? `(${e.sides[0]})-(${e.sides[1]})` : e.sides[0]!, (w) => {
    const s = w.call ? undefined : slotOf.get(w.name);
    return s ? `(${w.name}*pasu${slots.push(s)})` : null;
  }, "typed");
  if (powerKinds(slots, table).length < 2) return false;
  return sumMixesPowers(text, (i) => (slots[i] ? powerKinds([slots[i]], table) : []));
}

/** The names a job gives Giac for the request's own names: ours, so a value stored from Home is not read. */
function renaming(input: SolveJobInput): { target: Map<string, string>; known: Map<string, string> } {
  return {
    target: new Map(input.targets.map((t, i) => [t.name, `${t.slot ? "pasyt" : "pasyu"}${i}`])),
    known: new Map((input.knowns ?? []).map((k, i) => [k.name, `pasyk${i}`])),
  };
}

/** The equations as `unitDims` reads them: units as factor × dimension symbols, a coefficient symbol per term. */
function dimensionTexts(eqs: readonly Equation[], input: SolveJobInput, slotOf: ReadonlyMap<string, UnitSlot>, table: FactorTable): string[] {
  const ours = renaming(input);
  const to = new Map([...ours.target, ...ours.known]);
  const units = new Map([...slotOf].map(([name, s]) => [to.get(name)!, slotGiac(s, table, dimSymbols, true)]));
  const n = { k: 0, sum: false };
  const dimensional = new Set([...to.values()]);
  const holds = (f: string): boolean => [...names(f, "typed")].some((w) => !w.call && (dimensional.has(w.name) || placeholder(w.name) !== null));
  return eqs.map((e) =>
    e.sides
      .map((side) => {
        const renamed = mapNames(side, (w) => (w.call ? null : (to.get(w.name) ?? null)), "typed");
        const form = dimensionForm(renamed, n, holds, true);
        const placed = withPlaceholders(form, (kind, i) => {
          if (kind === "u") return slotGiac(e.req.slots[i - 1]!, table, dimSymbols, e.intervals.has(i - 1));
          const d = dimSymbols(table.consts.get(e.req.consts![i - 1]!)!.dim!);
          return d ? `(${d})` : "1";
        });
        return mapNames(placed, (w) => {
          const u = w.call ? undefined : units.get(w.name);
          return u ? `(${w.name}*${u})` : null;
        }, "typed");
      })
      .join("="),
  );
}

/** The units typed in the request that a dimension may take its unit from, best first: per equation and side the unit
 *  view's (G25), then the knowns' slots, then the unknowns'. */
function typedUnits(eqs: readonly Equation[], input: SolveJobInput, table: FactorTable): ShownUnit[] {
  const out = eqs.flatMap((e) => e.sides.flatMap((side) => shownUnits(sideRequest(e.req, side), table)));
  for (const row of [...(input.knowns ?? []), ...input.targets]) if (row.slot) out.push(...shownUnits({ formula: "", slots: [row.slot] }, table));
  return out;
}

function unitOf(target: SolveJobInput["targets"][number], dimension: string, typed: readonly ShownUnit[], table: FactorTable): SolveUnit {
  const { name, slot } = target;
  if (slot) {
    const abs = absoluteOf(slot, table);
    const factor = factorOf(slot, table);
    const shown = { text: slotText(slot, table), factor: withRad(factor, dimension), slot };
    if (abs) return { name, dimension, scale: { text: siUnit(dimension).text, factor: "1" }, shown, factor, offset: abs.offset };
    return { name, dimension, scale: shown, shown, factor: "1" };
  }
  // a pure number stays one, whatever ratio (%) is typed beside it
  const first = dimension === "" ? undefined : typed.find((u) => u.dim === dimension);
  if (first) {
    const u = { text: first.text, factor: withRad(factorOf(first.slot, table), dimension), slot: first.slot };
    return { name, dimension, scale: u, shown: u, factor: "1" };
  }
  const si = { text: dimension === "" ? "" : siUnit(dimension).text, factor: withRad("1", dimension) };
  return { name, dimension, scale: si, shown: { ...si, ...(dimension !== "" && siUnit(dimension).prefixable ? { prefix: true as const } : {}) }, factor: "1" };
}

/** The unit an answer is shown in: `u.shown`, for coherent SI with the prefix that puts `value` (the answer, in scale's
 *  unit) from 1 to 999, as the unit view does (2.7). `factor` is its factor to SI. */
export function answerUnit(u: SolveUnit, value: number): { text: string; factor: string } {
  return u.shown.prefix ? siPrefix(u.dimension, () => value) : { text: u.shown.text, factor: u.shown.factor };
}

/** A constant's value as a term of the plain equation: itself when exact; with a σ a known of its own, confirmed down to
 *  the digit above σ's first, so the solve is checked with it moved (G68f1) and confirms no more than it gives. */
function constantText(id: string, table: FactorTable, extra: Map<string, KnownValue>): string {
  const c = table.consts.get(id)!;
  if (c.unc === undefined) return withRad(c.value, c.dim!);
  let known = extra.get(id);
  if (!known) {
    const [v, s] = [decimalFromString(c.value.replace("E", "e")), decimalFromString(c.unc.replace("E", "e"))];
    const digits = v && s ? Math.max(0, v.exp - s.exp) : 0;
    extra.set(id, (known = { name: `paskc${extra.size + 1}`, value: c.value, facts: confirmed(digits) }));
  }
  return withRad(known.name, c.dim!);
}

/**
 * The plain `SolveRequest` of equations with units and the unit of each answer, or why there is none. Each unknown is
 * solved in its scale unit (its slot; else the first typed unit of its dimension; else coherent SI) and each equation is
 * divided by the scale unit of its dimension; every dimension symbol is then 1. A request with no unit comes back as
 * Solve sends it today, without an engine call.
 */
export async function solveJob(input: SolveJobInput, table: FactorTable, engine: DimsEngine): Promise<SolveJob | SolveUnitError> {
  const rows = input.knowns ?? [];
  const knowns: KnownValue[] = rows.map(({ slot: _slot, ...k }) => k);
  const request = (equations: string[], guesses: string[], ks: KnownValue[]): SolveRequest => ({
    kind: "equations", equations, unknowns: input.targets.map((t) => t.name), guesses, ...(ks.length ? { knowns: ks } : {}),
  });
  const slotOf = new Map([...rows, ...input.targets].flatMap((r) => (r.slot ? [[r.name, r.slot] as const] : [])));
  if (!slotOf.size && !input.equations.some((e) => e.slots.length || e.consts?.length || e.end || e.formula.includes("pasupm("))) {
    const pure = input.targets.map((t) => unitOf(t, "", [], table));
    return { request: request(input.equations.map((e) => e.formula), input.targets.map((t) => t.guess), knowns), units: pure };
  }
  try {
    for (const k of rows) {
      if (!k.slot) continue;
      const abs = absoluteOf(k.slot, table);
      const why = slotRefusal(k.slot, table) ?? (abs ? { error: "temperature" as const, unit: abs.symbol } : null);
      if (why) throw refuse(why);
    }
    for (const t of input.targets) {
      const why = t.slot ? slotRefusal(t.slot, table) : null;
      if (why) throw refuse(why);
    }
    const eqs = input.equations.map((req, i) => equationOf(req, i + 1, table));
    for (const [i, e] of eqs.entries()) if (mixesPowers(e, slotOf, table)) throw refuse({ error: "power" }, i + 1);

    const ours = renaming(input);
    const free = input.targets.filter((t) => !t.slot);
    const found = await engine.unitDims(dimensionTexts(eqs, input, slotOf, table), free.map((t) => ours.target.get(t.name)!));
    if ("error" in found) {
      if (found.error !== "nofit" && found.error !== "unfixed" && found.error !== "inside") return found;
      return { ...found, name: input.targets.find((t) => ours.target.get(t.name) === found.name)?.name ?? found.name };
    }

    const typed = typedUnits(eqs, input, table);
    const units = input.targets.map((t) => unitOf(t, t.slot ? slotDim(t.slot, table) : found.unknowns[free.indexOf(t)]!, typed, table));
    const byName = new Map(units.map((u) => [u.name, u.scale.factor]));
    for (const k of rows) if (k.slot) byName.set(k.name, withRad(factorOf(k.slot, table), slotDim(k.slot, table)));
    const extra = new Map<string, KnownValue>();
    const equations = eqs.map((e, i) => {
      const dim = found.equations[i]!;
      // a pure equation is divided by nothing; else by the first typed unit of its dimension, or coherent SI
      const first = dim === "" ? undefined : typed.find((u) => u.dim === dim);
      const scale = withRad(first ? factorOf(first.slot, table) : "1", dim);
      const sides = e.sides.map((side) => {
        let t = side;
        for (const [name, f] of byName) t = scaled(t, name, f);
        t = withFactors(t, (kind, n) => {
          if (kind === "k") return constantText(e.req.consts![n - 1]!, table, extra);
          const s = e.req.slots[n - 1]!;
          return withRad(factorOf(s, table), slotDim(s, table));
        });
        return scale === "1" || t.trim() === "0" ? t : bareNumbers(`(${t})/(${scale})`);
      });
      return sides.join("=");
    });
    const guesses = input.targets.map((t, i) => {
      const u = units[i]!;
      if (u.offset === undefined) return t.guess;
      return u.factor === "1" ? `(${t.guess})+(${u.offset})` : `(${u.factor})*(${t.guess})+(${u.offset})`;
    });
    return { request: request(equations, guesses, [...knowns, ...extra.values()]), units };
  } catch (e) {
    if (e instanceof Refused) return e.why;
    throw e;
  }
}

/** A refusal in words (enUnits.ts; a unit view refusal in the unit view's). */
export function solveUnitErrorText(e: SolveUnitError): string {
  switch (e.error) {
    case "dimension": {
      const word = (d: string): string => (d === "1" ? unitText("units.pure") : d);
      return unitText("units.solve.mismatch", { n: `${e.eq}`, a: word(e.dims[0]), b: word(e.dims[1]) });
    }
    case "nofit":
      return unitText("units.solve.nofit", { n: `${e.eq}`, name: e.name });
    case "unfixed":
      return unitText(e.system ? "units.solve.unfixedSystem" : "units.solve.unfixed", { name: e.name });
    case "inside":
      return unitText("units.solve.inside", { name: e.name, fn: e.fn });
    case "uncertainty":
      return unitText("units.solve.uncertainty");
    case "unit":
      return unitErrorMessage(e.why);
  }
}
