// SPDX-License-Identifier: GPL-3.0-or-later
// R869: the help card of a unit, a prefix or a constant (Help on Find's highlighted row, views/helpSheet.ts showHelpFor), made
// from the Find index alone (find/types.ts): no text of its own beyond the card's words (i18n/enHelp.ts). Each row only informs
// (`keep`); the caller adds the Insert row. A unit: its symbol and names, its quantity (the units menu's category whose `dims`
// hold its `dim`, spec/units-menu.yaml), its value in the coherent SI unit (units/dims.ts siUnit) worked out exactly from `si`
// (units/slot.ts exactFactor): a decimal that ends within 30 digits is exact, else the fraction (with π) and 12 digits after ≈;
// an offset scale (°C, °F) as its formula; no `si`: Find's note (finder.ts unitNote). A prefix: its power of ten (or two). A
// constant: its value and uncertainty as the index holds them, in its own unit (G801) or its SI one; an exact one stored as qalc's
// fraction (ℏ, σ, K_J) written with π and powers of ten (exactText), then 12 digits after ≈, as a unit's.
import raw from "../../../spec/units-menu.yaml";
import type { MenuItem } from "../apps/types.ts";
import { entryText } from "../clipboard/plaintext.ts";
import { gcd } from "../engine/intMath.ts";
import { unitNote } from "../find/finder.ts";
import type { FindItem } from "../find/types.ts";
import { helpText as t } from "../i18n/enHelp.ts";
import { unitText, type UnitMessageKey } from "../i18n/enUnits.ts";
import { siUnit, unitProduct } from "../units/dims.ts";
import { exactFactor, type Exact } from "../units/slot.ts";
import { unitRuns } from "../units/symbol.ts";

const categories = (raw as unknown as { categories: { name: string; dims: string[] }[] }).categories;

/** The most digits after the point an exact decimal is written with. */
const EXACT_MAX = 30;
/** The significant digits after ≈. */
const SIG = 12;
/** π to 60 digits (scaled by 10^60): enough for 12 digits of any power the index writes (π⁵ in σ). */
const PI60 = 3141592653589793238462643383279502884197169399375105820974944n;
const PI_SCALE = 10n ** 60n;

const SUPER: Readonly<Record<string, string>> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const sup = (n: number | string): string => [...String(n)].map((c) => SUPER[c] ?? c).join("");

/** n/d as an exact decimal when it ends within `max` digits after the point, else undefined. */
export function exactDecimal(n: bigint, d: bigint, max = EXACT_MAX): string | undefined {
  const g = gcd(n, d);
  [n, d] = [n / g, d / g];
  if (d < 0n) [n, d] = [-n, -d];
  let q = d;
  let twos = 0;
  let fives = 0;
  while (q % 2n === 0n) (q /= 2n), twos++;
  while (q % 5n === 0n) (q /= 5n), fives++;
  const k = Math.max(twos, fives);
  if (q !== 1n || k > max) return undefined;
  const sign = n < 0n ? "-" : "";
  const s = ((n < 0n ? -n : n) * 10n ** BigInt(k) / d).toString().padStart(k + 1, "0");
  const whole = s.slice(0, s.length - k);
  const frac = s.slice(s.length - k).replace(/0+$/, "");
  return sign + whole + (frac ? `.${frac}` : "");
}

/** n/d to SIG significant digits, rounded half up: plain from 1E-5 to below 1E12, else `d.ddd…E±k`; trailing zeros dropped. */
export function approx(n: bigint, d: bigint): string {
  if (n === 0n) return "0";
  const neg = n < 0n !== d < 0n;
  [n, d] = [n < 0n ? -n : n, d < 0n ? -d : d];
  let e = n.toString().length - d.toString().length; // 10^e ≤ n/d < 10^(e+2)
  if (n * 10n ** BigInt(Math.max(0, -e)) < d * 10n ** BigInt(Math.max(0, e))) e--;
  const shift = SIG - 1 - e;
  const scaled = shift >= 0 ? n * 10n ** BigInt(shift) : n;
  const den = shift >= 0 ? d : d * 10n ** BigInt(-shift);
  let m = (2n * scaled + den) / (2n * den); // half up
  if (m >= 10n ** BigInt(SIG)) {
    m /= 10n;
    e++;
  }
  const digits = m.toString();
  const sign = neg ? "-" : "";
  if (e < -5 || e >= SIG) {
    const rest = digits.slice(1).replace(/0+$/, "");
    return `${sign}${digits[0]}${rest ? `.${rest}` : ""}E${e}`;
  }
  const text = e >= 0 ? `${digits.slice(0, e + 1)}.${digits.slice(e + 1)}` : `0.${"0".repeat(-e - 1)}${digits}`;
  return sign + text.replace(/\.?0+$/, "");
}

/** An exact factor with π as a fraction of integers close enough for SIG digits: π^k through PI60. */
export function withPi(x: Exact): { n: bigint; d: bigint } {
  let { n, d } = x;
  for (let i = 0; i < Math.abs(x.pi); i++) {
    if (x.pi > 0) [n, d] = [n * PI60, d * PI_SCALE];
    else [n, d] = [n * PI_SCALE, d * PI60];
  }
  return { n, d };
}

/** The index's `si` with π as the card writes it: "π/180", "2π", "16129π/10¹⁴", "π²/32400". */
const piText = (si: string): string =>
  si.replace(/\s+/g, "").replace(/\*pi\b/g, "π").replace(/\bpi\b/g, "π").replace(/\^(-?\d+)/g, (_, e: string) => sup(e)).replace(/\*/g, "·");

/** A run of trailing zeros this long or longer is written as a power of ten in an exact constant (10⁴¹, not 41 zeros). */
const ZEROS = 4;

/** An exact factor as the card writes a constant's exact value (the index's qalc fraction, made readable at 360 px): reduced, a long run
 *  of trailing zeros as a power of ten, π as π: `132521403/(400…0*pi)` is "132521403/(4·10⁴¹·π)". */
export function exactText(x: Exact): string {
  const g = gcd(x.n, x.d);
  let [n, d] = [x.n / g, x.d / g];
  if (d < 0n) [n, d] = [-n, -d];
  const zeros = (v: bigint): number => {
    let k = 0;
    while (v !== 0n && v % 10n === 0n) (v /= 10n), k++;
    return k >= ZEROS ? k : 0;
  };
  const [zn, zd] = [zeros(n), zeros(d)];
  n /= 10n ** BigInt(zn);
  d /= 10n ** BigInt(zd);
  const ten = zn - zd;
  const part = (m: bigint, e: number, pi: number): string[] => {
    const out = [m === 1n && (e > 0 || pi > 0) ? "" : m.toString(), e > 0 ? `10${sup(e)}` : "", pi > 0 ? (pi === 1 ? "π" : `π${sup(pi)}`) : ""];
    return out.filter((p) => p !== "");
  };
  const top = part(n, ten, x.pi).join("·");
  const bottom = part(d, -ten, -x.pi);
  if (bottom.length === 0 || (bottom.length === 1 && bottom[0] === "1")) return top;
  return `${top}/${bottom.length > 1 ? `(${bottom.join("·")})` : bottom[0]}`;
}

/** An exact constant's value rows (its `value` with no point and no E: an integer, or qalc's fraction with π): the exact value with
 *  "exact (SI definition)", then, when its decimal does not end within 30 digits, a row "≈ 12 digits unit". */
function exactConstant(value: string, u: string): MenuItem[] | undefined {
  const x = /[.E]/i.test(value) ? undefined : exactFactor(value);
  if (!x) return undefined;
  const dec = x.pi === 0 ? exactDecimal(x.n, x.d) : undefined;
  if (dec !== undefined) return [info("value", `${dec}${u}`, t("card.definition"))];
  const v = withPi(x);
  return [info("value", `${exactText(x)}${u}`, t("card.definition")), info("approx", `≈ ${approx(v.n, v.d)}${u}`)];
}

/** A unit's text as the screen draws it (units/symbol.ts), where only plain text fits: a power raised, the lowered variant in
 *  brackets ("gal_US" → "gal (US)"). */
export const drawnUnit = (text: string): string =>
  unitRuns(text.replace(/\^(?:\((-?\d+)\)|(-?\d+))/g, (_, a?: string, b?: string) => sup(a ?? b ?? "")).replace(/· /g, "·")).map((r) => (r.sub ? ` (${r.t})` : r.t)).join("");

/** A unit of your own (id `unit:@name`, units/factors.ts OWN_PREFIX): its name is shown as typed. */
const isOwn = (it: FindItem): boolean => it.id.startsWith("unit:@");

/** An item's symbol as plain text: its insert's chip (`\unit`, `\pfx`, `\const`) by the rule Copy and export use (clipboard/plaintext.ts
 *  entryText: `\%` → %, `\hbar` → ħ, `\mu_{0}` → μ_0), a unit's leading 1 dropped (the degree's `1°`) and the rest as the screen
 *  draws it (drawnUnit); no insert: its first name. */
export function itemSymbol(it: FindItem): string {
  const s = entryText(it.insert);
  const fallback = it.names[0] ?? it.id.slice(it.id.indexOf(":") + 1);
  if (it.kind !== "unit") return s || fallback;
  const sym = s.replace(/^1(?=\D)/, "") || fallback;
  return isOwn(it) ? sym : drawnUnit(sym);
}

/** A word or phrase in lower case. */
const WORDS = /^\p{Ll}+(?:[ -]\p{Ll}+)*$/u;

/** A name that only writes the symbol again, also in lower case ("Torr" · "torr"). */
export const repeatsSymbol = (name: string, symbol: string): boolean => name === symbol || name === symbol.toLowerCase();

/** The names written beside the symbol. A unit of the tables (R1087): its words only, so no table id (oC, Wh, kohm), look-alike
 *  (℔, the Kelvin sign), ASCII spelling (W*h) or short form (lbm). A word that is the id stays only when it is the title without
 *  its bracket (ohm, not kohm); none left then: the title's words. A variant's base (gal of gal_US) goes when another word starts
 *  with it (gallon). Anything else: the names a user may type (not the identifier forms with `_`). */
export function otherNames(symbol: string, it: FindItem): string[] {
  const rest = it.names.filter((n) => n !== symbol && !n.includes("_"));
  if (it.kind !== "unit" || isOwn(it)) return rest;
  const words = rest.filter((n) => n.length > 2 && WORDS.test(n) && /[aeiouäöü]/.test(n) && !repeatsSymbol(n, symbol));
  const [id = "", variant] = it.id.slice(it.id.indexOf(":") + 1).split("_");
  if (variant !== undefined) return words.filter((n) => n !== id || !words.some((w) => w.split(/[ -]/).some((p) => p !== n && p.startsWith(n))));
  const title = it.title.replace(/ \(.*\)$/, "").toLowerCase();
  const kept = words.filter((n) => n !== id || n === title);
  return kept.length || !words.length || repeatsSymbol(title, symbol) ? kept : [title];
}

/** The symbol, then the other names: "ft · foot, feet". */
function namesLine(symbol: string, it: FindItem): string {
  const rest = otherNames(symbol, it);
  return rest.length ? `${symbol} · ${rest.join(", ")}` : symbol;
}

/** A Find unit expression ("m*s^-1", "J*mol^-1*K^-1") as text ("m/s", "J/(mol·K)"). */
export function unitExprText(expr: string): string {
  const shown: Readonly<Record<string, string>> = { ohm: "Ω" };
  return unitProduct(expr.split("*").map((f) => {
    const [sym = "", e = "1"] = f.split("^");
    return [shown[sym] ?? sym, e] as const;
  }));
}

/** The units menu's category of a dimension (spec/units-menu.yaml: the first whose `dims` hold it), translated. */
function quantityOf(dim: string | undefined): string | undefined {
  const cat = dim === undefined ? undefined : categories.find((c) => c.dims.includes(dim));
  return cat && unitText(`units.cat.${cat.name}` as UnitMessageKey);
}

const info = (id: string, label: string, hint?: string): MenuItem => ({ id, label, keep: true, ...(hint ? { hint } : {}) });

/** "1" with a unit symbol: a space before a letter (1 ft, 1 °C), none before ° ′ ″ (1°). */
export const one = (sym: string): string => (/^[°′″]$/.test(sym) ? `1${sym}` : `1 ${sym}`);

/** A unit's value line (R870: also each factor's row of the unit view's Help, units/slotHelp.ts): `1 ft = 0.3048 m` exact; `1 x = p/q m` with ≈; `1° = π/180 rad` with ≈; an offset scale's formula. */
export function unitValue(it: FindItem, sym: string): MenuItem | undefined {
  if (it.si === undefined) {
    const note = unitNote(it);
    return note ? info("value", note) : undefined;
  }
  const si = it.dim === undefined ? "" : siUnit(it.dim).text;
  const off = /^(.+)\+(.+)$/.exec(it.si.replace(/\s+/g, ""));
  if (off) {
    // T in K = a·x + b: x = K/a − b/a; a difference of 1 x is a K
    const a = exactFactor(off[1] as string);
    const b = exactFactor(off[2] as string);
    if (!a || !b || a.pi || b.pi) return undefined;
    const num = (n: bigint, d: bigint): string => exactDecimal(n, d) ?? `${n / gcd(n, d)}/${d / gcd(n, d)}`;
    const inv = a.n === a.d ? "" : `${num(a.d, a.n)}·`;
    return info("value", t("card.offset", { unit: sym, si, scale: inv, offset: num(b.n * a.d, b.d * a.n) }), t("card.step", { unit: sym, si, size: num(a.n, a.d) }));
  }
  const x = exactFactor(it.si);
  if (!x) return undefined;
  const lhs = `${one(sym)} = `;
  if (x.pi === 0) {
    const exact = exactDecimal(x.n, x.d);
    if (exact !== undefined) return info("value", `${lhs}${exact} ${si}`.trim(), t("card.exact"));
    const g = gcd(x.n, x.d);
    return info("value", `${lhs}${x.n / g}/${x.d / g} ${si}`.trim(), `≈ ${approx(x.n, x.d)} ${si}`.trim());
  }
  const v = withPi(x);
  return info("value", `${lhs}${piText(it.si)} ${si}`.trim(), `≈ ${approx(v.n, v.d)} ${si}`.trim());
}

/** A prefix's factor: "× 1000 = 10³", "× 1024 = 2¹⁰"; past 12 digits the power alone ("× 10⁻³⁰"). */
export function prefixValue(it: FindItem): MenuItem | undefined {
  const x = it.si === undefined ? undefined : exactFactor(it.si);
  if (!x || x.pi) return undefined;
  const power = (base: bigint): number | undefined => {
    let [n, d, k] = [x.n, x.d, 0];
    while (n > 1n && n % base === 0n) (n /= base), k++;
    while (d > 1n && d % base === 0n) (d /= base), k--;
    return n === 1n && d === 1n ? k : undefined;
  };
  const p10 = power(10n);
  const p2 = p10 === undefined ? power(2n) : undefined;
  const pow = p10 !== undefined ? `10${sup(p10)}` : p2 !== undefined ? `2${sup(p2)}` : undefined;
  const dec = exactDecimal(x.n, x.d);
  const short = dec !== undefined && dec.replace(/[-.]/g, "").length <= SIG;
  const label = short && pow ? `× ${dec} = ${pow}` : short ? `× ${dec}` : pow ? `× ${pow}` : `× ${x.n}/${x.d}`;
  return info("value", label, t("card.exact"));
}

/** R869: the card's rows for a unit, a prefix or a constant (each only informs; the caller adds Insert); undefined for any other
 *  kind (a function's help is R197's helpRows). */
export function cardRows(it: FindItem): MenuItem[] | undefined {
  const rows: (MenuItem | undefined)[] = [];
  if (it.kind === "unit") {
    const sym = itemSymbol(it);
    const q = quantityOf(it.dim);
    rows.push(info("names", namesLine(sym, it)), q ? info("quantity", q) : undefined, unitValue(it, sym));
  } else if (it.kind === "pfx") {
    const sym = itemSymbol(it);
    rows.push(info("names", namesLine(sym, it)), prefixValue(it));
  } else if (it.kind === "const") {
    const sym = itemSymbol(it);
    const unit = it.ownUnit ?? it.unit;
    const u = unit ? ` ${unitExprText(unit)}` : "";
    const value = it.value ?? "?";
    rows.push(
      info("names", namesLine(sym, it)),
      ...(it.unc === undefined
        ? (exactConstant(value, u) ?? [info("value", `${value}${u}`, t("card.definition"))])
        : [info("value", `${value} ± ${it.unc}${u}`, t("card.codata"))]),
    );
  } else return undefined;
  if (it.tier === 1) rows.push(info("tier", t("card.notChecked")));
  return rows.filter((r): r is MenuItem => r !== undefined);
}
