// SPDX-License-Identifier: GPL-3.0-or-later
// R24a: the unit slot's model (docs/archive/r9-unit-pad.md section 2, docs/04 4.3 "Grammar per slot"). Its input is
// pad actions, never keys (R24b maps the pad's cells to them, R24c drives the entry); its state is G16's UnitSlot,
// a token list of Find ids, never text. The LaTeX it gives is output only (the entry writes it with setPromptValue),
// and the reading in words comes from Find's titles, with a prefixed pair outside Find's list marked (r7 5.4 guard 3).
// Plain TS, loaded with the unit view (nothing in the start chunk imports it).
import type { IndexItem } from "../find/types.ts";
import { unitText, type UnitMessageKey } from "../i18n/enUnits.ts";
import { isOwnId, OWN_PREFIX } from "./factors.ts";
import { keepSymbols, unitSymbolLatex } from "./symbol.ts";
import type { UnitSlot, UnitToken } from "./types.ts";

/** A press on the unit pad, as R24b hands it on. `power` -1 is ⁻¹; `delete` is ⌫. × has no action: units in a row
 *  multiply, so the dot it types changes nothing. */
export type PadAction =
  | { do: "prefix"; id: string }
  | { do: "unit"; id: string }
  | { do: "pair"; prefix: string; id: string }
  | { do: "per" }
  | { do: "power"; n: 2 | 3 | 4 | -1 }
  | { do: "sqrt" }
  | { do: "delete" };

/** `back`: ⌫ on an empty slot changed nothing; the view steps to the slot before (R118, as ⌫ at the start of a box on
 *  the entry line), or the key is dead on the first slot. */
export type SlotResult = { ok: true; back?: true } | { ok: false; key: UnitMessageKey; message: string };

/** R808: a caret move: `moved` false is an edge of the slot (the view crosses to the slot before or after, or has the
 *  key's other job), a refusal is the armed one (as leaving the slot) or letters that are no unit. */
export type SlotWalk = { ok: true; moved: boolean } | { ok: false; key: UnitMessageKey; message: string };

/** What the model needs of one Find unit or prefix: its symbol as LaTeX, its name in words, and from the Find index
 *  its exact factor to SI base units (`si`, "1/1000", "16129*pi/10^14") and a unit's dimension key (`dim`). */
export interface SlotName {
  latex: string;
  words: string;
  si?: string;
  dim?: string;
}

/** The Find items the slot may hold: units and prefixes by id (without "unit:", "pfx:"). A prefixed pair is in
 *  Find's list when `units` has the prefix id followed by the unit id ("k" + "m" = "km") and that unit is the pair:
 *  the same dimension, and its factor the prefix's times the unit's, exactly (m + in is not min, d + B is not dB). */
export interface SlotCatalogue {
  units: ReadonlyMap<string, SlotName>;
  prefixes: ReadonlyMap<string, SlotName>;
  /** R313: the names of Find's units and prefixes that a keyboard types (letters only, as cased: `km`, `kWh`, `psi`,
   *  `hour`), each to its id; a name two units share goes to the one Find ranks first (tier, then id). Absent: no
   *  letters are read (a catalogue built by hand). */
  symbols?: { units: ReadonlyMap<string, string>; prefixes: ReadonlyMap<string, string> };
}

export interface ReadingPart {
  text: string;
  /** A prefixed pair outside Find's list (`Mm`, `Ms`, `kpsi`): drawn in the warning colour. */
  marked: boolean;
}

export interface Reading {
  text: string;
  parts: ReadingPart[];
  marked: boolean;
}

/** The symbol of a chip (`\unit{oC}{\mathrm{°C}}` → `°C`) as LaTeX inside \mathrm: a variant suffix a subscript, ton
 *  and l ton by name (symbol.ts, R583), and the degree without the 1 its chip carries (`1°`, so that ° does not stand alone in Home). */
function symbolLatex(it: IndexItem): string {
  const m = /\{\\mathrm\{(.+)\}\}$/.exec(it.insert ?? "");
  const id = it.id.slice(it.id.indexOf(":") + 1);
  const s = m?.[1] ?? it.names[0] ?? id;
  return isOwnId(id) ? s.replaceAll("_", "\\_") : unitSymbolLatex(s.replace(/^1(?=\D)/, "")); // (your own unit: its name as typed, `_` and all)
}

/** Words of a unit's name that keep their capital: names of people and calendars. */
const PROPER = new Set(["Celsius", "Fahrenheit", "Rankine", "Réaumur", "Planck", "Gregorian", "Julian", "British", "American", "Johnson"]);

/** A Find title in words: "Kilo (10^3)" → "kilo", "Degree Celsius" → "degree Celsius", "Nautical Mile" → "nautical
 *  mile", "U.S. Survey Inch" → "U.S. survey inch". A word keeps its capital when it has a second one (an acronym:
 *  "TNT", "U.S.") or is a name (PROPER); "Watt hour" and "Ohm" lose only the first. */
function titleWords(title: string): string {
  const t = title.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return t.replace(/\p{L}[\p{L}.]*/gu, (w) =>
    /^\p{Lu}/u.test(w) && !/^.[\p{L}.]*\p{Lu}/u.test(w) && !PROPER.has(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w);
}

/** An exact factor n/d·π^pi (not reduced: compared by cross-multiplying). */
export interface Exact { n: bigint; d: bigint; pi: number }

/** The Find index's `si` text as an exact factor: integers, `pi`, `*`, `/`, `^` with an integer, parentheses
 *  ("201168/125", "16129*pi/10^14", "44173801/(21362355120000000000000*pi)"). Anything else ("1+5463/20", the
 *  offset of °C) is undefined: such a unit is never part of a pair. */
export function exactFactor(text: string): Exact | undefined {
  const toks = text.replace(/\s+/g, "").match(/\d+|pi|[-*/^()]|./g) ?? [];
  let i = 0;
  const mul = (a: Exact, b: Exact, inv: boolean): Exact =>
    inv ? { n: a.n * b.d, d: a.d * b.n, pi: a.pi - b.pi } : { n: a.n * b.n, d: a.d * b.d, pi: a.pi + b.pi };
  const atom = (): Exact | undefined => {
    const t = toks[i++];
    if (t === "pi") return { n: 1n, d: 1n, pi: 1 };
    if (t !== undefined && /^\d+$/.test(t)) return { n: BigInt(t), d: 1n, pi: 0 };
    if (t !== "(") return undefined;
    const e = expr();
    return toks[i++] === ")" ? e : undefined;
  };
  const power = (): Exact | undefined => {
    const a = atom();
    if (!a || toks[i] !== "^") return a;
    i++;
    const neg = toks[i] === "-" ? (i++, true) : false;
    const k = toks[i++];
    if (k === undefined || !/^\d+$/.test(k) || Number(k) > 64) return undefined;
    let r: Exact = { n: 1n, d: 1n, pi: 0 };
    for (let j = 0; j < Number(k); j++) r = mul(r, a, false);
    return neg ? mul({ n: 1n, d: 1n, pi: 0 }, r, true) : r;
  };
  const expr = (): Exact | undefined => {
    let a = power();
    while (a && (toks[i] === "*" || toks[i] === "/")) {
      const inv = toks[i++] === "/";
      const b = power();
      a = b && b.n !== 0n ? mul(a, b, inv) : undefined;
    }
    return a;
  };
  const e = expr();
  return e && i === toks.length && e.d !== 0n ? e : undefined;
}

/** Whether `pair` is `prefix` times `unit`: the same dimension, and the factors equal as exact fractions. */
export function isPair(pair: SlotName, prefix: SlotName | undefined, unit: SlotName | undefined): boolean {
  if (!prefix || !unit || pair.dim === undefined || pair.dim !== unit.dim) return false;
  const [p, a, b] = [pair.si, prefix.si, unit.si].map((x) => (x === undefined ? undefined : exactFactor(x)));
  if (!p || !a || !b) return false;
  return p.pi === a.pi + b.pi && p.n * a.d * b.d === a.n * b.n * p.d;
}

/** A Find unit that is a prefix and a unit of Find's list (R24d: `MPa` is M and Pa, `kWh` is k and Wh): the pair
 *  the slot holds as tokens, else undefined. The longest prefix first (`da` before `d`); only an exact pair counts
 *  (isPair: `min` is no milli-inch, `dB` no deci-byte). */
export function splitPair(cat: SlotCatalogue, id: string): { prefix: string; unit: string } | undefined {
  const pair = cat.units.get(id);
  if (!pair) return undefined;
  const ids = [...cat.prefixes.keys()].filter((p) => id.length > p.length && id.startsWith(p)).sort((a, b) => b.length - a.length);
  for (const prefix of ids) {
    const unit = id.slice(prefix.length);
    if (isPair(pair, cat.prefixes.get(prefix), cat.units.get(unit))) return { prefix, unit };
  }
  return undefined;
}

/** The catalogue from the Find index's units and prefixes. */
export function slotCatalogue(items: readonly IndexItem[]): SlotCatalogue {
  const units = new Map<string, SlotName>();
  const prefixes = new Map<string, SlotName>();
  const symbols = { units: new Map<string, string>(), prefixes: new Map<string, string>() };
  const own: string[] = [];
  const ranked = [...items].sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const it of ranked) {
    if (it.kind !== "unit" && it.kind !== "pfx") continue;
    const id = it.id.slice(it.id.indexOf(":") + 1);
    if (it.kind === "unit" && isOwnId(id)) own.push(bareName(id));
    (it.kind === "unit" ? units : prefixes).set(id, {
      latex: symbolLatex(it), words: titleWords(it.title),
      ...(it.si !== undefined ? { si: it.si } : {}), ...(it.dim !== undefined ? { dim: it.dim } : {}),
    });
    const to = it.kind === "unit" ? symbols.units : symbols.prefixes;
    for (const n of it.names) if (isLetters(n) && !to.has(n)) to.set(n, id);
  }
  keepSymbols(own);
  return { units, prefixes, symbols };
}

/** R313: `s` is ASCII letters only, what a keyboard types into a slot's letter run (by char code: no pattern, G88). */
export function isLetters(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) | 32; // (A–Z to a–z)
    if (c < 97 || c > 122) return false;
  }
  return s.length > 0;
}

/** R313: a run of letters typed on a hardware keyboard as a slot factor, the way Find reads an exact symbol: the whole
 *  run as a unit's name (`km`, `kWh`, `psi`; a unit that is a prefix and a unit of Find's list as both, as a pick from
 *  Find gives it: km is k and m), else the longest prefix name and a unit's name for the rest (`mN`, as the pad's prefix
 *  and unit cells give it). Exact, as cased (`Ms` is no ms); undefined: no unit. */
export function readSymbol(cat: SlotCatalogue, text: string, split = true): { prefix?: string; unit: string } | undefined {
  const sym = cat.symbols;
  if (!sym) return undefined;
  const whole = sym.units.get(text);
  if (whole !== undefined) return splitPair(cat, whole) ?? { unit: whole };
  for (let i = split ? text.length - 1 : 0; i >= 1; i--) {
    const prefix = sym.prefixes.get(text.slice(0, i));
    const unit = sym.units.get(text.slice(i));
    if (prefix !== undefined && unit !== undefined && !splitPair(cat, unit)) return { prefix, unit };
  }
  return undefined;
}

/** G402: a symbol of Find's query in a unit slot. A symbol with a capital letter is read as typed only (readSymbol: `Ms`
 *  is M and s, never ms; `Mm` is M and m, never mm). One in lower case: a whole unit's name as cased, then case-folded,
 *  and only then a prefix and a unit, as cased, then case-folded (readSymbol's `split` false: the whole name only).
 *  `kj` is kJ, `btu` Btu, `kn` kN, `h` stays the hour; `pa` is Pa, never pico and are. */
export function readSymbolFolded(cat: SlotCatalogue, text: string): { prefix?: string; unit: string } | undefined {
  const lower = text.toLowerCase();
  if (lower !== text) return readSymbol(cat, text);
  const folded = foldedCatalogue(cat);
  return readSymbol(cat, text, false) ?? readSymbol(folded, lower, false) ?? readSymbol(cat, text) ?? readSymbol(folded, lower);
}

const foldedCats = new WeakMap<SlotCatalogue, SlotCatalogue>();
/** G402: the catalogue with its keyboard names in lower case, for readSymbolFolded. A lower-case name two ids share
 *  (`h`: h, H; `mw`: mW, MW; the prefixes `m`, `M`) is left out, so it reads as no unit rather than a guessed one. */
function foldedCatalogue(cat: SlotCatalogue): SlotCatalogue {
  const had = foldedCats.get(cat);
  if (had || !cat.symbols) return had ?? cat;
  const fold = (m: ReadonlyMap<string, string>): Map<string, string> => {
    const out = new Map<string, string>();
    const two = new Set<string>();
    for (const [name, id] of m) {
      const k = name.toLowerCase();
      if (out.has(k) && out.get(k) !== id) two.add(k);
      else out.set(k, id);
    }
    for (const k of two) out.delete(k);
    return out;
  };
  const made = { ...cat, symbols: { units: fold(cat.symbols.units), prefixes: fold(cat.symbols.prefixes) } };
  foldedCats.set(cat, made);
  return made;
}

/** A unit the catalogue lacks, as the user sees it: an own unit whose definition is gone (G234) by its name, never with
 *  the internal OWN_PREFIX; any other id as it is. */
const bareName = (id: string): string => (isOwnId(id) ? id.slice(OWN_PREFIX.length) : id);

type Pending = { kind: "prefix"; id: string } | { kind: "sqrt" };

interface Factor {
  prefix?: string;
  unit: string;
  /** The integer power the keys gave (², ³, ⁴, ⁻¹); with `root` the power is exp/2. */
  exp: number;
  root: boolean;
}

/** R313: the letters typed into the slot since the last other key (`text`), with the slot's armed presses when it began
 *  (`took`; ⌫ in the run gives them back) and the factor it reads as, the slot's last (none: the run is no unit, and stays as typed, marked). */
interface Run { text: string; took: Pending[]; factor?: Factor }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** A factor's power as UnitToken text ("2", "-1", "1/2", "-3/2"), the sign turned when `negate`. */
function powerText(f: Factor, negate: boolean): string {
  const num = negate ? -f.exp : f.exp;
  const den = f.root ? 2 : 1;
  const g = gcd(num, den);
  return den / g === 1 ? String(num / g) : `${num / g}/${den / g}`;
}

const refuse = (key: UnitMessageKey, vars?: Readonly<Record<string, string>>): SlotResult =>
  ({ ok: false, key, message: unitText(key, vars) });
const OK: SlotResult = { ok: true };
const BACK: SlotResult = { ok: true, back: true };

/** R806: where a slot's caret is: in the numerator or the denominator, `i` factors from its start (0 … its length). */
export interface SlotCaret { readonly side: "num" | "den"; readonly i: number }

/** The slot is two lists and a caret (R806; docs/04 4.3): the numerator, the denominator once a ÷ is pressed (absent:
 *  no ÷; empty: a ÷ with nothing after it yet), and the caret between two factors of one of them. A unit, a prefix and
 *  unit pair, a prefix, √, a power and ⌫ act at the caret; the ÷ opens the denominator and the caret goes into it.
 *  R808: ◀ ▶ ▲ ▼ move the caret (`move`, `vertical`, `caretTo`); a slot the view enters has it at its end. */
export class SlotModel {
  readonly #cat: SlotCatalogue;
  #num: Factor[] = [];
  #den: Factor[] | undefined;
  #side: "num" | "den" = "num";
  #at = 0;
  #pending: Pending[] = [];
  #run: Run | undefined;

  /** A new slot, empty or as `from` (a line keeps its slots, so the units key shows them again). Throws on a slot
   *  the pad cannot make (a power other than an integer or n/2, a ÷ place outside the tokens). */
  constructor(catalogue: SlotCatalogue, from?: UnitSlot) {
    this.#cat = catalogue;
    if (!from) return;
    if (from.per !== undefined && (from.per < 0 || from.per > from.tokens.length || !Number.isInteger(from.per))) throw new Error(`bad ÷ place ${from.per}`);
    const factors: Factor[] = [];
    for (const t of from.tokens) {
      const m = /^(-?\d+)(?:\/(\d+))?$/.exec(t.power ?? "1");
      const num = Number(m?.[1]), den = Number(m?.[2] ?? "1");
      if (!m || (den !== 1 && den !== 2) || num === 0) throw new Error(`a power the pad cannot make: ${t.power ?? ""}`);
      const root = den === 2;
      factors.push({ ...(t.prefix !== undefined ? { prefix: t.prefix } : {}), unit: t.unit, exp: num, root });
    }
    if (from.per === undefined) this.#num = factors;
    else {
      this.#num = factors.slice(0, from.per);
      this.#den = factors.slice(from.per);
      this.#side = "den";
    }
    this.#at = this.#list().length;
  }

  /** R806: the caret (read-only; R807 draws it). */
  get caret(): SlotCaret {
    return { side: this.#side, i: this.#at };
  }

  /** R806, for tests (a key moves it since R808, `move`): put the caret at `i` of the numerator or denominator. Throws on
   *  a place the slot does not have, and while a letter run is open. */
  caretAtForTest(side: "num" | "den", i: number): void {
    const list = side === "num" ? this.#num : this.#den;
    if (this.#run || !list || !Number.isInteger(i) || i < 0 || i > list.length) throw new Error(`no caret place ${side} ${i}`);
    this.#side = side;
    this.#at = i;
  }

  /** R896: the slot as it stands (both lists, the caret, what is armed, an open letter run), plain data for `restore` (Undo, Redo). */
  snapshot(): unknown[] {
    return [this.#num, this.#den, this.#side, this.#at, this.#pending, this.#run];
  }

  /** R896: the slot as `snapshot` (or its JSON) gave it. */
  restore(state: unknown[]): void {
    const [num, den, side, at, pending, run] = JSON.parse(JSON.stringify(state)) as [Factor[], Factor[] | null, "num" | "den", number, Pending[], Run | null];
    [this.#num, this.#den, this.#side, this.#at, this.#pending, this.#run] = [num, den ?? undefined, side, at, pending, run ?? undefined];
  }

  #list(): Factor[] {
    return this.#side === "num" ? this.#num : (this.#den as Factor[]);
  }

  /** One pad press. A refused press leaves the slot as it was; its message is from the i18n table. R313: a press ends a
   *  letter run first (refused while the run is no unit); ⌫ takes the run's last letter. */
  apply(a: PadAction): SlotResult {
    if (this.#run) {
      if (a.do === "delete") {
        this.untype();
        return OK;
      }
      const r = this.endRun();
      if (!r.ok) return r;
    }
    switch (a.do) {
      case "prefix": {
        if (!this.#cat.prefixes.has(a.id)) return refuse("units.slot.unknown", { unit: a.id });
        const i = this.#pending.findIndex((p) => p.kind === "prefix");
        const was = this.#pending[i];
        if (was?.kind === "prefix" && was.id === a.id) this.#pending.splice(i, 1); // the same again disarms
        else if (was) this.#pending[i] = { kind: "prefix", id: a.id }; // another replaces it
        else this.#pending.push({ kind: "prefix", id: a.id });
        return OK;
      }
      case "sqrt": {
        const i = this.#pending.findIndex((p) => p.kind === "sqrt");
        if (i >= 0) this.#pending.splice(i, 1);
        else this.#pending.push({ kind: "sqrt" });
        return OK;
      }
      case "unit": {
        if (!this.#cat.units.has(a.id)) return refuse("units.slot.unknown", { unit: a.id });
        const prefix = this.#armedPrefix();
        this.#list().splice(this.#at++, 0, { ...(prefix !== undefined ? { prefix } : {}), unit: a.id, exp: 1, root: this.#pending.some((p) => p.kind === "sqrt") });
        this.#pending = [];
        return OK;
      }
      case "pair": {
        if (!this.#cat.prefixes.has(a.prefix)) return refuse("units.slot.unknown", { unit: a.prefix });
        if (!this.#cat.units.has(a.id)) return refuse("units.slot.unknown", { unit: a.id });
        this.#pending = this.#pending.filter((p) => p.kind !== "prefix"); // (a pair replaces an armed prefix, never disarms it)
        this.apply({ do: "prefix", id: a.prefix });
        return this.apply({ do: "unit", id: a.id });
      }
      case "per": {
        const pending = this.#pendingRefusal();
        if (pending) return pending;
        if (this.#den) return refuse("units.slot.secondPer");
        this.#den = []; // (the numerator keeps every factor, the ones after the caret too)
        this.#side = "den";
        this.#at = 0;
        return OK;
      }
      case "power": {
        const pending = this.#pendingRefusal();
        if (pending) return pending;
        const last = this.#list()[this.#at - 1];
        if (!last) return refuse("units.slot.powerAlone");
        // (R808: the same power again takes it off: m², ² gives m)
        last.exp = a.n === -1 ? -last.exp : Math.sign(last.exp) * (Math.abs(last.exp) === a.n ? 1 : a.n);
        return OK;
      }
      case "delete": {
        if (this.empty) return BACK;
        if (this.#pending.length) this.#pending.pop();
        else if (this.#at > 0) this.#list().splice(--this.#at, 1); // (R808: the whole factor, its prefix and power with it; nothing is armed again)
        else if (this.#side === "den") {
          if (this.#den?.length) return refuse("units.slot.denHasUnits"); // (J/(kg·K) never becomes J·kg·K)
          this.#den = undefined; // (the caret in an empty denominator: the ÷ goes)
          this.#side = "num";
          this.#at = this.#num.length;
        } else if (this.#num.length || this.#den?.length) return refuse("units.slot.nothingBefore");
        else this.#den = undefined; // (a bare ÷ with the caret before it)
        return OK;
      }
    }
  }

  /** R808: ◀ (-1) and ▶ (+1) move the caret one factor. At the numerator's end ▶ goes to the denominator's start and ◀
   *  comes back; at the slot's start or end nothing moves (`moved` false: the view crosses to the slot before or after).
   *  Refused while a prefix or √ is armed or letters are no unit, as leaving the slot is; a letter run that reads as a unit ends. */
  move(by: -1 | 1): SlotWalk {
    const r = this.#moveRefusal();
    if (r) return r;
    if (by > 0) {
      if (this.#at < this.#list().length) this.#at++;
      else if (this.#side === "num" && this.#den) {
        this.#side = "den";
        this.#at = 0;
      } else return { ok: true, moved: false };
    } else if (this.#at > 0) this.#at--;
    else if (this.#side === "den") {
      this.#side = "num";
      this.#at = this.#num.length;
    } else return { ok: true, moved: false };
    return { ok: true, moved: true };
  }

  /** R808: ▲ in the denominator goes to the numerator's end, ▼ in the numerator to the denominator's end; anywhere else
   *  nothing moves (the view gives the key its other job). */
  vertical(to: "up" | "down"): SlotWalk {
    if (to === "up" ? this.#side !== "den" : this.#side !== "num" || !this.#den) return { ok: true, moved: false };
    const r = this.#moveRefusal();
    if (r) return r;
    this.#side = to === "up" ? "num" : "den";
    this.#at = this.#list().length;
    return { ok: true, moved: true };
  }

  /** R808: the caret at the slot's start (a ▶ that crossed in) or end (a ◀ that crossed in, a tap, Enter). */
  caretTo(place: "start" | "end"): void {
    this.#side = place === "start" || !this.#den ? "num" : "den";
    this.#at = place === "start" ? 0 : this.#list().length;
  }

  #moveRefusal(): Extract<SlotResult, { ok: false }> | undefined {
    const ended = this.endRun();
    if (!ended.ok) return ended;
    const pending = this.#pendingRefusal();
    return pending?.ok === false ? pending : undefined;
  }

  /** R313: a letter typed on a hardware keyboard: it starts or extends the slot's letter run, read again as a unit at
   *  each letter (readSymbol), so the slot and its reading follow every letter. The run's factor takes the armed prefix
   *  and √ as a unit cell does (a prefix of its own replaces the armed one, as a pair does). */
  type(ch: string): void {
    const run = this.#run ?? { text: "", took: this.#pending };
    this.#unread(run);
    run.text += ch;
    this.#run = run;
    this.#readRun(run);
  }

  /** R313: ⌫ in a letter run: its last letter (the run's last letter gone, the slot is as before it); false: no run. */
  untype(): boolean {
    const run = this.#run;
    if (!run) return false;
    this.#unread(run);
    run.text = run.text.slice(0, -1);
    if (run.text) this.#readRun(run);
    else this.#run = undefined;
    return true;
  }

  /** R313: the letter run ends (any key but a letter or ⌫): one that reads as a unit is that factor from now on; one
   *  that does not stays, and is refused with its letters. */
  endRun(): SlotResult {
    const run = this.#run;
    if (!run) return OK;
    if (!run.factor) return refuse("units.slot.notUnit", { letters: run.text });
    this.#run = undefined;
    return OK;
  }

  /** R313: Esc: a run that reads as a unit ends (its factor stays, as the line showed it); one that reads as no unit is
   *  dropped, the slot as before it (audit, fix round 2: `km` then Esc kept nothing). */
  dropRun(): void {
    this.#run = undefined; // (a run with no factor took nothing from the slot: its armed prefix and √ stay armed)
  }

  /** R313: a letter run is open. */
  get typing(): boolean {
    return this.#run !== undefined;
  }

  #unread(run: Run): void {
    if (!run.factor) return;
    this.#list().splice(--this.#at, 1);
    this.#pending = run.took;
    delete run.factor;
  }

  #readRun(run: Run): void {
    const s = readSymbol(this.#cat, run.text);
    if (!s) return;
    const prefix = s.prefix ?? this.#armedPrefix();
    run.factor = { ...(prefix !== undefined ? { prefix } : {}), unit: s.unit, exp: 1, root: run.took.some((p) => p.kind === "sqrt") };
    this.#list().splice(this.#at++, 0, run.factor);
    this.#pending = [];
  }

  /** Whether the slot can be left (Enter, ▶, evaluate): not with a prefix or √ alone, nor a ÷ with nothing after it,
   *  nor with letters that are no unit (R313). */
  check(): SlotResult {
    if (this.#run && !this.#run.factor) return refuse("units.slot.notUnit", { letters: this.#run.text });
    return this.#pendingRefusal() ?? (this.#den && !this.#den.length ? refuse("units.slot.perEmpty") : OK);
  }

  /** The slot for the evaluator (G16's UnitSlot). A ÷ with nothing after it is left out; a ÷ on an empty slot (1/s)
   *  becomes the powers negated with no ÷, since the evaluator wants a numerator. */
  get slot(): UnitSlot {
    const den = this.#den?.length ? this.#den : undefined;
    const flip = den !== undefined && !this.#num.length;
    const tokens = [...this.#num, ...(den ?? [])].map((f): UnitToken => {
      const power = powerText(f, flip);
      return { ...(f.prefix !== undefined ? { prefix: f.prefix } : {}), unit: f.unit, ...(power !== "1" ? { power } : {}) };
    });
    return den === undefined || flip ? { tokens } : { tokens, per: this.#num.length };
  }

  /** The armed prefix (highlighted on the pad) and whether √ is armed. */
  get armed(): { prefix?: string; sqrt: boolean } {
    const prefix = this.#armedPrefix();
    return { ...(prefix !== undefined ? { prefix } : {}), sqrt: this.#pending.some((p) => p.kind === "sqrt") };
  }

  get empty(): boolean {
    return !this.#num.length && this.#den === undefined && !this.#pending.length && !this.#run;
  }

  /** The slot as LaTeX (output only): factors joined by ·, the ÷ as a stacked fraction, the armed prefix or √ in
   *  `pas-armed`, a pair outside Find's list in `pas-rare`, an empty denominator as `pas-empty` □. */
  get latex(): string {
    return this.latexWith();
  }

  /** R807: the slot's LaTeX with `caret` (a drawn mark, never part of `latex`: the history row and Copy read that) at the
   *  caret, after the armed presses and the run's letters that stand there. An empty denominator keeps its □. */
  latexWith(caret = ""): string {
    const armed = this.#pending.map((p) =>
      p.kind === "prefix" ? `\\class{pas-armed}{\\mathrm{${this.#cat.prefixes.get(p.id)?.latex ?? p.id}}}` : "\\class{pas-armed}{\\sqrt{\\square}}");
    // R313: letters that are no unit, as typed and marked (a run that reads as a unit is its factor)
    if (this.#run && !this.#run.factor) armed.push(`\\class{pas-rare}{\\mathrm{${this.#run.text}}}`);
    // a side's factors joined by ·; the armed presses and the run's letters stand at the caret, in the list it is in, and the
    // caret joins the part after it (else before it) with no · between; a side with no part is `empty` (a 1 above, a □ below; an empty slot drawn with its caret keeps its □)
    const side = (list: readonly Factor[], on: "num" | "den", empty: string): string => {
      const parts = list.map((f) => this.#factorLatex(f));
      if (this.#side !== on) return parts.join("\\cdot") || empty;
      parts.splice(this.#at, 0, ...armed);
      const i = this.#at + armed.length;
      if (i < parts.length) parts[i] = caret + parts[i];
      else if (i) parts[i - 1] += caret;
      else return caret + empty;
      return parts.join("\\cdot");
    };
    const num = side(this.#num, "num", this.#den ? "1" : caret && "\\square");
    return this.#den ? `\\frac{${num}}{${side(this.#den, "den", "\\class{pas-empty}{\\square}")}}` : num;
  }

  /** The reading in words from Find's titles ("kilonewton meter", "joule per kilogram kelvin"): the factors with a
   *  positive power, then "per" and the rest, whichever side of the ÷ they were typed on. */
  get reading(): Reading {
    const all = [...this.#num.map((f) => ({ f, down: false })), ...(this.#den ?? []).map((f) => ({ f, down: true }))];
    const above: ReadingPart[] = [];
    const below: ReadingPart[] = [];
    for (const { f, down } of all) {
      const exp = down ? -f.exp : f.exp;
      const names = this.#names(f);
      const { marked } = names;
      // G37: °C, °F (an offset in its factor) with another unit or a power is an interval, as the evaluator reads it.
      const affine = this.#cat.units.get(f.unit)?.si?.includes("+") === true;
      const words = affine && (all.length > 1 || exp !== 1 || f.root) ? unitText("units.read.interval", { u: names.words }) : names.words;
      let text = Math.abs(exp) === 1 ? words
        : Math.abs(exp) === 2 ? unitText("units.read.square", { u: words })
        : Math.abs(exp) === 3 ? unitText("units.read.cube", { u: words })
        : Math.abs(exp) === 4 ? unitText("units.read.fourth", { u: words })
        : unitText("units.read.power", { u: words, p: String(Math.abs(exp)) });
      if (f.root) text = unitText("units.read.root", { u: text });
      (exp > 0 ? above : below).push({ text, marked });
    }
    if (this.#run && !this.#run.factor) (this.#side === "num" ? above : below).push({ text: this.#run.text, marked: true }); // R313
    const parts = below.length ? [...above, { text: unitText("units.read.per"), marked: false }, ...below] : above;
    return { text: parts.map((p) => p.text).join(" "), parts, marked: parts.some((p) => p.marked) };
  }

  #armedPrefix(): string | undefined {
    const p = this.#pending.find((x) => x.kind === "prefix");
    return p?.kind === "prefix" ? p.id : undefined;
  }

  #pendingRefusal(): SlotResult | undefined {
    if (this.#pending.some((p) => p.kind === "prefix")) return refuse("units.slot.prefixAlone");
    if (this.#pending.length) return refuse("units.slot.rootAlone");
    return undefined;
  }

  /** A factor's words, and whether it is a prefixed pair outside Find's list. A Find unit whose id is the prefix id
   *  and the unit id counts only when it is the pair (isPair): "min" is no milli-inch. */
  #names(f: Factor): { words: string; marked: boolean } {
    const unit = this.#cat.units.get(f.unit);
    const u = unit?.words ?? bareName(f.unit);
    if (f.prefix === undefined) return { words: u, marked: false };
    const prefix = this.#cat.prefixes.get(f.prefix);
    const pair = this.#cat.units.get(f.prefix + f.unit);
    if (pair && isPair(pair, prefix, unit)) return { words: pair.words, marked: false };
    return { words: (prefix?.words ?? f.prefix) + u, marked: true };
  }

  #factorLatex(f: Factor): string {
    const u = `\\mathrm{${this.#cat.units.get(f.unit)?.latex ?? bareName(f.unit)}}`;
    let body = f.prefix !== undefined ? `\\mathrm{${this.#cat.prefixes.get(f.prefix)?.latex ?? f.prefix}}${u}` : u;
    if (f.root) body = `\\sqrt{${body}}`;
    if (f.exp !== 1) body += `^{${f.exp}}`;
    return this.#names(f).marked ? `\\class{pas-rare}{${body}}` : body;
  }
}
