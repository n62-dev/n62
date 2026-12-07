// SPDX-License-Identifier: GPL-3.0-or-later
// G394 (docs/archive/name-rules.md section 4): the name registry as stored, the key `names`: a list of `{display, engine}`
// (an alias with `alias: true`), or null for "seed me": the first start after the step, or a restore of a backup made
// before it, seeds the registry from what old data reaches, so an old row keeps its meaning and a name it reads (a deleted
// `rate` too) is never given to a new display. Nothing else stored is rewritten. Pure: the seed's Giac free test is
// handed in (state/nameStore.ts asks the engine). Loaded with the backup's check and the names' start, never in the start
// chunk.
import { invalid, isName, MAX_SPELLED, type Invalid, type NamePair, displayOfGroup, type NameToken } from "../engine/nameRegistry.ts";
import { functionsIn, namesIn } from "../engine/giacPrint.ts";
import { tokenize, type Tok } from "../input/tokenize.ts";

/** The stored key (backup.ts BACKUP_KEYS, docs/04 6.2). */
export const NAMES_KEY = "names";

/** What the key holds: the pairs, or null until they are seeded. */
export type NamesRecord = NamePair[] | null;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Why a stored `names` value is refused (the backup's check, one reason per refusal), or undefined: a list of
 *  `{display, engine}` (an alias `alias: true`, nothing else) that nameRegistry.ts validate takes; null is "seed me". */
export function namesRefusal(v: unknown): Invalid | "shape" | undefined {
  if (v === null) return undefined;
  if (!Array.isArray(v)) return "shape";
  const shaped = v.every(
    (p) =>
      isObject(p) &&
      typeof p["display"] === "string" &&
      typeof p["engine"] === "string" &&
      (p["alias"] === undefined || p["alias"] === true) &&
      Object.keys(p).every((k) => k === "display" || k === "engine" || k === "alias"),
  );
  return shaped ? invalid(v as NamePair[])?.why : "shape";
}
export const namesOk = (v: unknown): boolean => namesRefusal(v) === undefined;

/** The keys whose stored LaTeX or names the seed reads (docs/archive/name-rules.md section 4). */
export const SEED_KEYS: readonly string[] = ["defs", "history", "entry", "app.function", "app.solve", "userKeys", "presets", "rpn"];

/** What old data reaches, before Giac's free test: `plain`, names read as themselves (display = engine); `greek`, the
 *  displays of `\operatorname{…}` groups that hold a Greek command, on the engine name v0.1.0 read them as (the group's
 *  letters joined: `\Delta T` DeltaT). `stored`: the definitions' names, the user's own whatever Giac says. */
export interface SeedSources {
  stored: string[];
  plain: string[];
  greek: NamePair[];
}

/** The commands whose brace group is no name the seed reads: a chip's key, a unit, a text (their letters are no names). */
const SKIPPED_GROUPS: ReadonlySet<string> = new Set(["mathrm", "mathit", "text", "textrm", "unit", "pfx", "const", "res", "mathbf", "mathsf", "mathtt", "boldsymbol"]);

/** The index of the `}` that closes the group opening at `toks[from]` (a `{`), or -1. */
function closing(toks: readonly Tok[], from: number): number {
  let depth = 0;
  for (let k = from; k < toks.length; k++) {
    const t = toks[k]!;
    if (t.t === "ch" && t.v === "{") depth++;
    else if (t.t === "ch" && t.v === "}" && --depth === 0) return k;
  }
  return -1;
}
const isCh = (t: Tok | undefined, v: string): boolean => t?.t === "ch" && t.v === v;
const isLatinLetter = (v: string): boolean => v.length === 1 && ((v >= "A" && v <= "Z") || (v >= "a" && v <= "z"));

/** The names one stored LaTeX text reads (an entry, a history row, a slot, a key's insert): each `\operatorname{…}` group
 *  (plain, or Greek with v0.1.0's engine name) and each Latin letter with a subscript (`T_{1}`, `T_1`), as the parser of
 *  v0.1.0 reads them (input/parse.ts atom, symbol). A text the tokenizer refuses reads nothing. */
export function latexNames(latex: string, into: SeedSources): void {
  let toks: Tok[];
  try {
    toks = tokenize(latex);
  } catch {
    return;
  }
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k]!;
    if (t.t === "cmd" && t.v === "operatorname" && isCh(toks[k + 1], "{")) {
      const end = closing(toks, k + 1);
      if (end < 0) return;
      group(toks.slice(k + 2, end), into);
      k = end;
    } else if (t.t === "cmd" && SKIPPED_GROUPS.has(t.v) && isCh(toks[k + 1], "{")) {
      const end = closing(toks, k + 1);
      if (end < 0) return;
      k = end;
    } else if (t.t === "ch" && isLatinLetter(t.v) && isCh(toks[k + 1], "_")) {
      const sub = subscript(toks, k + 2);
      if (sub && /^[A-Za-z0-9]+$/.test(sub)) into.plain.push(`${t.v}_${sub}`);
    }
  }
}

/** The subscript's text at `toks[at]`: a braced group's letters, or one character (input/parse.ts shortText). */
function subscript(toks: readonly Tok[], at: number): string | undefined {
  const t = toks[at];
  if (isCh(t, "{")) {
    const end = closing(toks, at);
    return end < 0 ? undefined : toks.slice(at + 1, end).map((x) => x.v).join("");
  }
  return t && (t.t === "ch" || t.t === "num") ? t.v.slice(0, 1) : undefined;
}

/** One `\operatorname{…}` group's tokens: its display (nameRegistry.ts displayOfGroup; `\_` is the subscript's `_`) and
 *  the engine name v0.1.0 read (input/parse.ts groupText: the tokens' text joined, a `\mathrm{…}` wrap left out). */
function group(inner: readonly Tok[], into: SeedSources): void {
  const toks = inner.filter((t) => !(t.t === "cmd" && t.v === "mathrm") && !(t.t === "ch" && (t.v === "{" || t.v === "}")));
  const named: NameToken[] = toks.map((t) => (t.t === "cmd" && t.v === "_" ? { t: "ch", v: "_" } : { t: t.t, v: t.v }));
  const display = displayOfGroup(named);
  const engine = toks.map((t) => t.v).join("");
  if (display === undefined || !isName(display)) return;
  if (display === engine) into.plain.push(display);
  else into.greek.push({ display, engine });
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** The free keys' insert actions (`{ insert: latex }`, keyboard/keyboard.ts parseAction's yaml form), per key and layer. */
function insertsOf(v: unknown): string[] {
  if (!isObject(v)) return [];
  return Object.values(v).flatMap((slots) =>
    isObject(slots) ? Object.values(slots).flatMap((b) => (isObject(b) && isObject(b["action"]) && typeof b["action"]["insert"] === "string" ? [b["action"]["insert"]] : [])) : [],
  );
}

/** A chip's Giac text: the names it reads and calls (engine/giacPrint.ts; Giac's own among them go at the free test). */
const chipNames = (chip: unknown): string[] => (isObject(chip) && typeof chip["value"] === "string" ? [...namesIn(chip["value"], "typed"), ...functionsIn(chip["value"], "typed")] : []);

/** What the seed reads from `parts` (each key's value as stored, brought up to DATA_VERSION): see SEED_KEYS. */
export function seedSources(parts: Readonly<Record<string, unknown>>): SeedSources {
  const out: SeedSources = { stored: [], plain: [], greek: [] };
  const defs = parts["defs"];
  if (Array.isArray(defs)) for (const e of defs) if (isObject(e) && typeof e["name"] === "string") out.stored.push(e["name"]);
  const texts: string[] = [];
  const history = parts["history"];
  if (isObject(history))
    for (const view of ["home", "cas"]) {
      const rows = history[view];
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!isObject(row)) continue;
        if (typeof row["latex"] === "string") texts.push(row["latex"]);
        if (isObject(row["chips"])) for (const c of Object.values(row["chips"])) out.plain.push(...chipNames(c));
      }
    }
  const entry = parts["entry"];
  if (isObject(entry) && typeof entry["latex"] === "string") texts.push(entry["latex"]);
  for (const app of ["app.function", "app.solve"]) {
    const v = parts[app];
    if (isObject(v) && isObject(v["slots"])) texts.push(...strings(v["slots"]["latex"]));
  }
  texts.push(...insertsOf(parts["userKeys"]));
  const presets = parts["presets"];
  if (isObject(presets) && Array.isArray(presets["presets"]))
    for (const p of presets["presets"]) if (isObject(p) && isObject(p["groups"]) && isObject(p["groups"]["keys"])) texts.push(...insertsOf(p["groups"]["keys"]["userKeys"]));
  const rpn = parts["rpn"];
  if (isObject(rpn) && Array.isArray(rpn["levels"])) for (const l of rpn["levels"]) if (isObject(l)) out.plain.push(...chipNames(l["chip"]));
  for (const t of texts) latexNames(t, out);
  return out;
}

/** A pair the registry takes on its own (the grammar, ASCII, no built-in letter, not ours). */
const alone = (p: NamePair): boolean => invalid([p]) === undefined;

/**
 * The registry old data reaches (section 4), each name on the engine name v0.1.0 gave it: every multi-character stored
 * name; every plain name a text reads that Giac does not read as its own (`isGiacFree`, one call for all: a Find template's
 * `\operatorname{mean}(` was Giac's mean, never the user's); every Greek group's display on its engine name, Giac's own or
 * not (no Giac name has a Greek letter: the start's re-check refuses one Giac reads). Plain pairs first, so a Greek group
 * whose engine name is a plain pair's (a pasted `\operatorname{\Delta T}` and a typed `DeltaT`) is that pair's read-only
 * alias; a display or engine name met again keeps the first; past MAX_SPELLED spelled pairs the rest are left out.
 */
export function seedPairs(src: SeedSources, isGiacFree: (names: readonly string[]) => readonly boolean[]): NamePair[] {
  const stored = new Set(src.stored);
  const asked = [...new Set(src.plain)].filter((n) => !stored.has(n) && n.length > 1 && alone({ display: n, engine: n }));
  const free = isGiacFree(asked);
  const plain = [...new Set([...src.stored, ...asked.filter((_, k) => free[k] === true)])].filter((n) => n.length > 1 && alone({ display: n, engine: n }));
  const out: NamePair[] = plain.map((n) => ({ display: n, engine: n }));
  const displays = new Set(plain);
  const engines = new Set(plain);
  let spelled = 0;
  for (const g of src.greek) {
    if (displays.has(g.display) || !alone(g)) continue;
    if (engines.has(g.engine)) {
      if (!plain.includes(g.engine)) continue; // (another Greek display took it first)
      if (spelled >= MAX_SPELLED) continue;
      out.push({ ...g, alias: true });
    } else {
      if (spelled >= MAX_SPELLED) continue;
      out.push(g);
      engines.add(g.engine);
    }
    spelled++;
    displays.add(g.display);
  }
  return out;
}

/** The seed of `parts` (seedSources, then seedPairs). */
export const seedNames = (parts: Readonly<Record<string, unknown>>, isGiacFree: (names: readonly string[]) => readonly boolean[]): NamePair[] =>
  seedPairs(seedSources(parts), isGiacFree);
