// SPDX-License-Identifier: GPL-3.0-or-later
// G393 (docs/archive/name-rules.md section 3; owner 2026-11-16): the one registry of defined names. A name has a display
// (what the user typed and sees: `ΔT`, `σmax`, `T_1`, `rate`) and an engine name (an ASCII Giac identifier: `DeltaT`,
// `sigmamax`, `T_1`, `rate`); the pairs are a bijection. The built-in pairs are the single letters' stand-ins of
// standIns.ts (θ theta, β beta_, e e_, i i_), fixed and never stored; the user's pairs are a snapshot the session sets
// (G394). Only a pair whose display differs from its engine name is drawn specially: any other name is drawn as stored
// (T2, T4: `psia`, `alphabet` never turn Greek). typedName, isStandIn, both nameLatex and typedLatex read names here.
// Pure, no UI, no imports but the tables; the start chunk holds it through render/home.ts.
import type { ParseKey } from "../i18n/enParser.ts";
import { GREEK_NAMES, LETTER_NAMES } from "./standIns.ts";

/** One defined name: as shown, and as Giac knows it. */
export interface NamePair {
  display: string;
  engine: string;
}

/** The most pairs whose display differs from their engine name (decided with the design note, section 4). */
export const MAX_SPELLED = 1000;

/** The prefix of N62's own Giac names (ourNames.ts OUR_PREFIX, G341; not imported: that module is not the start chunk's). */
const OUR_PREFIX = "pas";

/** A Greek letter's place in GREEK_NAMES (α U+03B1 … ω, then Α U+0391 … Ω), or -1. */
const greekIndex = (ch: string): number => {
  const c = ch.length === 1 ? ch.charCodeAt(0) : 0;
  return c >= 945 && c <= 969 ? c - 945 : c >= 913 && c <= 937 ? c - 888 : -1;
};
/** The engine name of a Greek letter that is a variable (`beta_` for β), undefined for any other character (π, ο, ς, Α, …). */
const greekEngine = (ch: string): string | undefined => {
  const n = GREEK_NAMES[greekIndex(ch)];
  return n === undefined || n === "-" ? undefined : n;
};
/** A Greek engine name's spelling: without its stand-in's `_` (`beta_` beta). */
const spelling = (n: string): string => (n.endsWith("_") ? n.slice(0, -1) : n);
const letterOfIndex = (k: number): string => String.fromCharCode(k < 25 ? 945 + k : 888 + k);
/** A Greek letter's LaTeX command, as the keys and Giac's latex() draw it (ε and φ are \varepsilon and \varphi: \epsilon and
 *  \phi draw the other glyphs). */
export const letterLatex = (ch: string): string | undefined => {
  const g = greekEngine(ch);
  const n = g === undefined ? undefined : spelling(g);
  return n === undefined ? undefined : `\\${n === "epsilon" ? "varepsilon" : n === "phi" ? "varphi" : n}`;
};

const LETTER_STAND_INS: ReadonlySet<string> = new Set(Object.values(LETTER_NAMES));
/** One ASCII letter or digit (by code: no pattern over text, P20's ratchet). */
const isLatin = (ch: string): boolean => ch.length === 1 && ((ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z"));
const isDigit = (ch: string): boolean => ch.length === 1 && ch >= "0" && ch <= "9";
const isNameLetter = (ch: string): boolean => isLatin(ch) || greekEngine(ch) !== undefined;
const isNameChar = (ch: string): boolean => isNameLetter(ch) || isDigit(ch);

/** The grammar (section 1): a Latin or Greek letter first (never a digit, π, or a letter GREEK_NAMES marks `-`), then letters
 *  and digits, then at most one subscript `_` with letters or digits; no space, no operator. */
export function isName(display: string): boolean {
  const parts = display.split("_");
  const [body, sub] = parts;
  if (parts.length > 2 || !body || sub === "") return false;
  const chars = [...body, ...(sub === undefined ? [] : [...sub])];
  return isNameLetter(chars[0] as string) && chars.every(isNameChar);
}

/** The built-in pairs: each single letter's stand-in (GREEK_NAMES, LETTER_NAMES), engine name → display. */
const BUILT_IN: ReadonlyMap<string, string> = new Map([
  ...GREEK_NAMES.flatMap((n, k): [string, string][] => (n === "-" ? [] : [[n, letterOfIndex(k)]])),
  ...Object.entries(LETTER_NAMES).map(([letter, n]): [string, string] => [n, letter]),
]);
const BUILT_IN_ENGINE: ReadonlyMap<string, string> = new Map([...BUILT_IN].map(([e, d]) => [d, e]));

/** The engine name a display spells (section 3): each Greek letter as its spelling without `_`, the rest kept (`ΔT_1` DeltaT_1). */
export const spell = (display: string): string => [...display].map((ch) => (greekEngine(ch) === undefined ? ch : spelling(greekEngine(ch) as string))).join("");

/** The user's pairs, both ways (what the drawers read). */
export interface Names {
  readonly pairs: readonly NamePair[];
  readonly byEngine: ReadonlyMap<string, string>;
  readonly byDisplay: ReadonlyMap<string, string>;
}

/** The user's pairs, validated: a second display for an engine name, or a second engine name for a display, throws. */
export class NameTable implements Names {
  readonly pairs: readonly NamePair[];
  readonly byEngine: ReadonlyMap<string, string>;
  readonly byDisplay: ReadonlyMap<string, string>;
  constructor(pairs: readonly NamePair[] = []) {
    const why = validate(pairs);
    if (why) throw new Error(`name registry: ${why}`);
    this.pairs = pairs;
    this.byEngine = new Map(pairs.map((p) => [p.engine, p.display]));
    this.byDisplay = new Map(pairs.map((p) => [p.display, p.engine]));
  }
  /** The table with `pair` added (the same pair again: this table). */
  add(pair: NamePair): NameTable {
    return this.byEngine.get(pair.engine) === pair.display && this.byDisplay.get(pair.display) === pair.engine ? this : new NameTable([...this.pairs, pair]);
  }
  /** The pairs whose display differs from their engine name (the cap counts these). */
  get spelled(): number {
    return this.pairs.filter((p) => p.display !== p.engine).length;
  }
}

/** An ASCII Giac identifier: a Latin letter, then Latin letters, digits and `_`. */
const isEngineName = (n: string): boolean => isLatin(n.charAt(0)) && [...n].every((ch) => isLatin(ch) || isDigit(ch) || ch === "_");

/** Why `pairs` is not a valid registry (stored data, G394), or undefined: each display a name of the grammar and no built-in;
 *  each engine name an ASCII Giac identifier, not ours (`pas…`) and no stand-in; no display or engine name twice; at most
 *  MAX_SPELLED pairs whose display differs from their engine name (a plain pair, display = engine, never counts). */
export function validate(pairs: readonly NamePair[]): string | undefined {
  const displays = new Set<string>();
  const engines = new Set<string>();
  let spelled = 0;
  for (const { display, engine } of pairs) {
    if (!isName(display)) return `${display} is not a name`;
    if (BUILT_IN_ENGINE.has(display) || BUILT_IN.has(engine)) return `${display} ${engine} is a built-in letter`;
    if (!isEngineName(engine)) return `${engine} is not an ASCII Giac name`;
    if (engine.startsWith(OUR_PREFIX)) return `${engine} starts with ${OUR_PREFIX}`;
    if (displays.has(display)) return `${display} twice`;
    if (engines.has(engine)) return `${engine} twice`;
    displays.add(display);
    engines.add(engine);
    if (display !== engine && ++spelled > MAX_SPELLED) return `more than ${MAX_SPELLED} names spelled differently`;
  }
  return undefined;
}

/** The session's pairs (G394 sets them once the stored key is read; until then none, so every name draws as stored). Plain
 *  data, not a NameTable, so the start chunk holds no validator. */
let current: Names = { pairs: [], byEngine: new Map(), byDisplay: new Map() };
export function setNames(table: NameTable): void {
  current = table;
}
export const currentNames = (): Names => current;

/** The display of engine name `engine`: a built-in letter's (`theta` θ, `beta_` β, `e_` e), a pair's, else the name as stored. */
export function displayOf(engine: string, table: Names = current): string {
  return BUILT_IN.get(engine) ?? table.byEngine.get(engine) ?? engine;
}

/** The engine name of `display`: a built-in letter's, a pair's, a plain name itself (letters, digits, a subscript, no Greek);
 *  undefined for a display with Greek letters that has no pair yet, a plain one whose letters are another display's engine
 *  name (`DeltaT` beside ΔT, `theta`; allocate gives it one), or no name at all. */
export function engineOf(display: string, table: Names = current): string | undefined {
  const e = BUILT_IN_ENGINE.get(display) ?? table.byDisplay.get(display);
  if (e !== undefined) return e;
  return isName(display) && spell(display) === display && !BUILT_IN.has(display) && !table.byEngine.has(display) ? display : undefined;
}

/** G311: whether `name` is a stand-in: an engine name of a built-in letter or of a pair that ends in `_` (`beta_`, `e_`,
 *  `DeltaT_`): the user's name, though it ends in `_`. */
export function isStandIn(name: string, table: Names = current): boolean {
  return name.endsWith("_") && (BUILT_IN.has(name) || table.byEngine.has(name));
}

/** Whether a text written from Giac's print (Copy, the formula's text) has `name` as its display: a built-in stand-in (a
 *  Greek name without `_` stays as it is, G784), or a pair spelled differently, whatever its engine name ends in. */
export function writtenAsDisplay(name: string, table: Names = current): boolean {
  return BUILT_IN.has(name) ? name.endsWith("_") : (table.byEngine.get(name) ?? name) !== name;
}

/** R260 (vr-2): a stored name as the user typed it (Vars, the unit note, the uses line, a library's descriptions): displayOf. */
export const typedName = (name: string): string => displayOf(name);

const bodyLatex = (s: string): string =>
  [...s]
    .map((ch) => {
      const cmd = letterLatex(ch);
      return cmd === undefined ? ch : `${cmd} `;
    })
    .join("")
    .trim();

/** A display as LaTeX (section 3, Drawing): one letter as itself or its command, a longer body as one upright atom
 *  `\operatorname{…}`, a subscript braced: `ΔT_1` \operatorname{\Delta T}_{1}, `T_1` T_{1}, `θ` \theta. */
export function latexOf(display: string): string {
  const [body = "", ...rest] = display.split("_");
  const sub = rest.join("_");
  const b = [...body].length === 1 ? bodyLatex(body) : `\\operatorname{${bodyLatex(body)}}`;
  return sub ? `${b}_{${bodyLatex(sub)}}` : b;
}

/** The LaTeX of engine name `engine` when a pair draws it specially (its display differs from it and it is no built-in
 *  letter), else null: the drawers keep their own form for the built-ins and draw every other name as stored. */
export function pairLatex(engine: string, table: Names = current): string | null {
  const d = BUILT_IN.has(engine) ? undefined : table.byEngine.get(engine);
  return d === undefined || d === engine ? null : latexOf(d);
}

/** The Greek commands the keys and MathLive write, by name (the var forms are the same letters, as input/parseTables.ts GREEK). */
const GREEK_COMMANDS: ReadonlyMap<string, string> = /* @__PURE__ */ new Map([
  ...GREEK_NAMES.flatMap((n, k): [string, string][] => (n === "-" ? [] : [[spelling(n), letterOfIndex(k)]])),
  ["varepsilon", "ε"], ["vartheta", "θ"], ["varphi", "φ"],
]);

const BRACES: ReadonlySet<string> = new Set(["{", "}"]);

/** A token as the parser's tokenizer gives it (input/tokenize.ts Tok; engine/ imports nothing from input/). */
export interface NameToken {
  t: string;
  v: string;
}

/** The display a `\operatorname{…}` group spells, from its tokens (the parser's `groupText` joins `\sigma max` to "sigmamax",
 *  the same as a typed "sigmamax"; this keeps the letter: "σmax"). `\mathrm{…}` (MathLive's write-back) and braces are
 *  skipped, a Greek command is its letter, `_` stays. Undefined: a token that is no part of a name (an unknown command). */
export function displayOfGroup(tokens: readonly NameToken[]): string | undefined {
  let s = "";
  for (const tok of tokens) {
    if (tok.t === "cmd") {
      if (tok.v === "mathrm" || tok.v === "mathit") continue;
      const g = GREEK_COMMANDS.get(tok.v);
      if (g === undefined) return undefined;
      s += g;
    } else if (tok.t === "ch" && BRACES.has(tok.v)) continue;
    else if (tok.t === "open" || tok.t === "close") return undefined;
    else s += tok.v;
  }
  return s;
}

/** What is taken when a new display gets its engine name (besides the built-in letters and `pas…`, which always are). */
export interface Taken {
  /** The registry's pairs. */
  table: NameTable;
  /** The stored names (the definitions log's). */
  stored: Iterable<string>;
  /** N62's own tables (ourNames.ts isOurName, OUR_OTHER_NAMES); the caller passes them (not the start chunk's). */
  ours: (engine: string) => boolean;
}

/** A refusal: its parser message (i18n/enParser.ts) and the name. */
export interface NameRefusal {
  key: Extract<ParseKey, "parse.notAName" | "parse.giacOwnName" | "parse.nameCap" | "parse.reservedName" | "parse.ourName">;
  name: string;
}

export type Allocation = { pair: NamePair; fresh: boolean } | { refused: NameRefusal };

/** Engine names tried for one display before it is refused (a display needs at most one per taken name and Giac's few). */
const MAX_TRIES = 64;

/** The engine name for a new display (section 3, Engine names), pure: Giac's free test (`[X,evalf(X),type(X)]` prints
 *  `[X,X,identifier]`, tools/probes/name-scan.mjs) is injected. A built-in letter, a pair or a single Latin letter keeps its
 *  name (`fresh` false). A plain display (no Greek) that Giac reads as its own (`PI`, `mean`) is refused, never renamed (T1);
 *  any other display takes the first free one of its spelling, then that with `_`, `__`, … (never `_` and letters, which is
 *  a subscript's spelling): free is no pair's, stored name's (but its own), stand-in's, `pas…`, ours, and Giac's free test.
 *  Past MAX_SPELLED pairs spelled differently, a display that needs one more is refused, never aliased or renamed. */
export function allocate(display: string, taken: Taken, isGiacFree: (engine: string) => boolean): Allocation {
  const refuse = (key: NameRefusal["key"]): Allocation => ({ refused: { key, name: display } });
  const known = BUILT_IN_ENGINE.get(display) ?? taken.table.byDisplay.get(display);
  if (known !== undefined) return { pair: { display, engine: known }, fresh: false };
  if (!isName(display)) return refuse("parse.notAName");
  if (isLatin(display)) return { pair: { display, engine: display }, fresh: false };
  const base = spell(display);
  const plain = base === display;
  if (base.startsWith(OUR_PREFIX)) return refuse("parse.reservedName");
  if (plain && taken.ours(base)) return refuse("parse.ourName");
  if (plain && !isGiacFree(base)) return refuse("parse.giacOwnName");
  const stored = new Set(taken.stored);
  const free = (c: string): boolean => !taken.table.byEngine.has(c) && !(stored.has(c) && c !== display) && !BUILT_IN.has(c) && !taken.ours(c) && isGiacFree(c);
  for (let k = 0; k < MAX_TRIES; k++) {
    const c = base + "_".repeat(k);
    if (!free(c)) continue;
    if (c !== display && taken.table.spelled >= MAX_SPELLED) return refuse("parse.nameCap");
    return { pair: { display, engine: c }, fresh: true };
  }
  return refuse("parse.giacOwnName");
}
