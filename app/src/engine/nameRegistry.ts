// SPDX-License-Identifier: GPL-3.0-or-later
// G393 (docs/archive/name-rules.md section 3; owner 2026-11-16): the one registry of defined names. A name has a display
// (what the user typed and sees: `ΔT`, `σmax`, `T_1`, `rate`) and an engine name (an ASCII Giac identifier: `DeltaT`,
// `sigmamax`, `T_1`, `rate`); the pairs are a bijection. The built-in pairs are the single letters' stand-ins of
// standIns.ts (θ theta, β beta_, e e_, i i_), fixed and never stored; the user's pairs are a snapshot the session sets
// (G394). Only a pair whose display differs from its engine name is drawn specially: any other name is drawn as stored
// (T2, T4: `psia`, `alphabet` never turn Greek). typedName, isStandIn, both nameLatex and typedLatex read names here.
// Pure, no UI. The start chunk holds only nameRegistryStart.ts (typedName, pairLatex), never this file.
import type { ParseKey } from "../i18n/enParser.ts";
import { greekCommand, SPELLED, typedName } from "./nameRegistryStart.ts";
import { GREEK_NAMES, LETTER_NAMES } from "./standIns.ts";
export { pairLatex, typedName } from "./nameRegistryStart.ts";

/** One defined name: as shown, and as Giac knows it. G394: `alias`, a read-only display of a plain pair's engine name (old
 *  data held both a pasted `\operatorname{\Delta T}` and a plain `DeltaT`, which v0.1.0 read alike): it reads as that
 *  engine name, never draws it (the plain pair does), and takes no engine name of its own. */
export interface NamePair {
  display: string;
  engine: string;
  alias?: true;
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
/** A Greek letter's LaTeX command, undefined for any other character. */
const letterLatex = (ch: string): string | undefined => {
  const g = greekEngine(ch);
  return g === undefined ? undefined : greekCommand(g);
};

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
  ...GREEK_NAMES.flatMap((n): [string, string][] => (n === "-" ? [] : [[n, typedName(n)]])),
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
    this.byEngine = new Map(pairs.flatMap((p) => (p.alias ? [] : [[p.engine, p.display] as const])));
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
  /** R356: the table with `earlier`, the fresh pairs one line's displays were given before the next (none: this table). */
  with(earlier: readonly NamePair[]): NameTable {
    return earlier.length ? new NameTable([...this.pairs, ...earlier]) : this;
  }
}

/** An ASCII Giac identifier: a Latin letter, then Latin letters, digits and `_`. */
const isEngineName = (n: string): boolean => isLatin(n.charAt(0)) && [...n].every((ch) => isLatin(ch) || isDigit(ch) || ch === "_");

/** Why `pairs` is not a valid registry, or undefined. */
export function validate(pairs: readonly NamePair[]): string | undefined {
  return invalid(pairs)?.text;
}

/** Why a registry is refused (stored data, G394: the backup's names part names the reason, the cap in its own words). */
export type Invalid = "grammar" | "builtIn" | "ascii" | "ours" | "display" | "engine" | "alias" | "cap";

/** Why `pairs` is not a valid registry (stored data, G394), or undefined: each display a name of the grammar and no built-in;
 *  each engine name an ASCII Giac identifier, not ours (`pas…`) and no stand-in; no display or engine name twice (an alias
 *  takes none: its engine name is a plain pair's); at most MAX_SPELLED pairs whose display differs from their engine name
 *  (a plain pair, display = engine, never counts). */
export function invalid(pairs: readonly NamePair[]): { why: Invalid; text: string } | undefined {
  const displays = new Set<string>();
  const engines = new Set<string>();
  const no = (why: Invalid, text: string): { why: Invalid; text: string } => ({ why, text });
  let spelled = 0;
  for (const { display, engine, alias } of pairs) {
    if (!isName(display)) return no("grammar", `${display} is not a name`);
    if (BUILT_IN_ENGINE.has(display) || BUILT_IN.has(engine)) return no("builtIn", `${display} ${engine} is a built-in letter`);
    if (!isEngineName(engine)) return no("ascii", `${engine} is not an ASCII Giac name`);
    if (engine.startsWith(OUR_PREFIX)) return no("ours", `${engine} starts with ${OUR_PREFIX}`);
    if (displays.has(display)) return no("display", `${display} twice`);
    if (!alias && engines.has(engine)) return no("engine", `${engine} twice`);
    displays.add(display);
    if (!alias) engines.add(engine);
    if (display !== engine && ++spelled > MAX_SPELLED) return no("cap", `more than ${MAX_SPELLED} names spelled differently`);
  }
  const plain = new Set(pairs.filter((p) => !p.alias && p.display === p.engine).map((p) => p.engine));
  const stray = pairs.find((p) => p.alias && !plain.has(p.engine));
  return stray && no("alias", `${stray.display} is an alias of no plain ${stray.engine}`);
}

/** The session's pairs (G394 sets them once the stored key is read; until then none, so every name draws as stored). */
let current: Names = new NameTable();
export function setNames(table: NameTable): void {
  current = table;
  SPELLED.clear();
  for (const p of table.pairs) if (p.display !== p.engine && !p.alias) SPELLED.set(p.engine, [p.display, latexOf(p.display)]);
}
export const currentNames = (): Names => current;

/** G394: the pairs Giac now reads as its own (the start's re-check, state/nameStore.ts), engine name → its note "⚠ X is now
 *  Giac's own name": Vars shows the note, and a text that reads the name is refused with it, never read as Giac's value. */
let owned: ReadonlyMap<string, string> = new Map();
export const setOwned = (notes: ReadonlyMap<string, string>): void => void (owned = notes);
/** The notes as they stand (a row's new pairs join them, state/nameStore.ts commit). */
export const ownedNotes = (): ReadonlyMap<string, string> => owned;
/** The note of `engine`, or of the first of a text's names, the re-check found Giac's own; undefined: none. */
export const ownedNote = (...names: string[]): string | undefined => owned.get(names.find((n) => owned.has(n)) ?? "");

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

/** The Greek commands the keys and MathLive write, by name (the var forms are the same letters, as input/parseTables.ts GREEK). */
const GREEK_COMMANDS: ReadonlyMap<string, string> = new Map([
  ...GREEK_NAMES.flatMap((n): [string, string][] => (n === "-" ? [] : [[spelling(n), typedName(n)]])),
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
export const MAX_TRIES = 64;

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
