// SPDX-License-Identifier: GPL-3.0-or-later
// R131: the desktop keys, spec/keyboard.yaml `desktop:`. Each key and layer of the keypad names the hardware key that
// presses it (a typed character, a chord such as Alt+S, or a KeyboardEvent.key name such as F1), or why it has none;
// `actions:` name the keys of the status line's controls and of results mode. entry/hwkeys.ts acts on the map, and
// Settings › Help and about lists it (views/aboutItems.ts).
// R1013: the place table beside it: the keyboard key at each keypad key's grid place (KeyboardEvent.code), for keys mode.
// Its own lazy chunk (`keyboard.yaml?desktop`), loaded with
// MathLive: nothing here is in the start chunk.
import raw from "../../../spec/keyboard.yaml?desktop";
import type { Layer } from "./keyboard.ts";
import { isObject } from "../state/guards.ts";

/** Shift + h and l: ⇤ and ⇥ are Shift + Undo and Shift + Redo on the keypad (R146). */
export const LINE_ENDS: Readonly<Record<string, string>> = { left: "undo", right: "redo" };
/** R1031: Shift + j and k are Undo and Redo, those keys' own primary layer. */
export const LINE_STEPS: Readonly<Record<string, string>> = { down: "undo", up: "redo" };
export const LAYERS = ["primary", "shift", "alpha"] as const satisfies readonly Layer[];
/** What a desktop key presses: a keypad key in a layer, or an action no key holds. */
export type DeskTarget = { readonly key: string; readonly layer: Layer } | { readonly action: string };
/** One key and layer (or action) of the table: its desktop keys, or why it has none. */
export interface DeskEntry {
  readonly target: DeskTarget;
  readonly names: readonly string[];
  readonly why?: string;
}
/** What a place presses: a keypad key (Shift held: its Shift layer), or an action of the bar. */
export type PlaceTarget = { readonly key: string } | { readonly action: string };
/** A keypad key's line of the place table: the keyboard key at its grid place (`code`, and `also` a second one), or its
 *  `digit` (the number row's and the numpad's), or `by` which of its desktop keys press it, or why it has none. */
export interface KeyPlace {
  readonly code?: string;
  readonly also?: string;
  readonly digit?: number;
  readonly by?: readonly string[];
  readonly why?: string;
}
export interface DeskPlaces {
  readonly keys: ReadonlyMap<string, KeyPlace>;
  /** The bar's actions on a code (the F row). */
  readonly actions: ReadonlyMap<string, string>;
  /** Every placed code's target: the keys', the digits', the numpad's and the actions'. */
  readonly byCode: ReadonlyMap<string, PlaceTarget>;
  /** Codes kept free for a later key. */
  readonly free: readonly string[];
  /** Codes with no place: they type their character. */
  readonly unmapped: readonly string[];
}
export interface DesktopMap {
  readonly entries: readonly DeskEntry[];
  /** Each desktop key's target. */
  readonly byName: ReadonlyMap<string, DeskTarget>;
  readonly places: DeskPlaces;
}

/** The KeyboardEvent.code values a place may name; `Shift` is either Shift key, held. */
const CODE = /^(Key[A-Z]|Digit\d|Numpad(\d|Divide|Multiply|Subtract|Add|Decimal|Enter)|F([1-9]|1[0-2])|Arrow(Left|Right|Up|Down)|Backquote|Minus|Equal|Backspace|Tab|BracketLeft|BracketRight|Backslash|CapsLock|Semicolon|Quote|Enter|Shift|IntlBackslash|Comma|Period|Slash|Space|Escape)$/;
const PLACE_FIELDS: readonly string[] = ["place", "also", "digit", "by"];

function code(v: unknown, at: string): string {
  if (typeof v !== "string" || !CODE.test(v)) throw new Error(`keyboard.yaml desktop.${at}: '${String(v)}' is no KeyboardEvent.code`);
  return v;
}

const where = (t: DeskTarget): string => ("action" in t ? `actions.${t.action}` : `keys.${t.key}.${t.layer}`);

/** A key's place fields; undefined when it states none. */
function keyPlace(line: Record<string, unknown>, own: readonly string[], at: string): KeyPlace | undefined {
  const { place, also, digit, by } = line;
  const out: { -readonly [K in keyof KeyPlace]: KeyPlace[K] } = {};
  if (isObject(place)) {
    if (typeof place["why"] !== "string" || place["why"] === "") throw new Error(`keyboard.yaml desktop.${at}.place: a code or { why: … }`);
    out.why = place["why"];
  } else if (place !== undefined) out.code = code(place, `${at}.place`);
  if (also !== undefined) out.also = code(also, `${at}.also`);
  if (digit !== undefined) {
    if (typeof digit !== "number" || !Number.isInteger(digit) || digit < 0 || digit > 9) throw new Error(`keyboard.yaml desktop.${at}.digit: 0 to 9`);
    out.digit = digit;
  }
  if (by !== undefined) {
    const list = names(by, `${at}.by`).names;
    for (const n of list) if (!own.includes(n)) throw new Error(`keyboard.yaml desktop.${at}.by: ${n} is none of its desktop keys`);
    out.by = list;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** A `code: key id` or `action: code` mapping of the spec. */
function mapping(v: unknown, at: string): [string, unknown][] {
  if (!isObject(v)) throw new Error(`keyboard.yaml desktop.${at}: a mapping`);
  return Object.entries(v);
}
function codes(v: unknown, at: string): string[] {
  if (!Array.isArray(v)) throw new Error(`keyboard.yaml desktop.${at}: a list of codes`);
  return v.map((c) => code(c, at));
}

function names(v: unknown, at: string): { names: string[]; why?: string } {
  if (typeof v === "string" && v !== "") return { names: [v] };
  if (Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === "string" && n !== "")) return { names: v as string[] };
  if (isObject(v) && typeof v["why"] === "string" && v["why"] !== "") return { names: [], why: v["why"] };
  throw new Error(`keyboard.yaml desktop.${at}: a key name, a list of them, or { why: … }`);
}

/** Read the `desktop:` section; throws on a malformed entry or on two that share a desktop key or a place. */
export function readDesktop(doc: unknown): DesktopMap {
  if (!isObject(doc) || !isObject(doc["keys"]) || !isObject(doc["actions"])) throw new Error("keyboard.yaml desktop: needs 'keys' and 'actions'");
  const entries: DeskEntry[] = [];
  const keys = new Map<string, KeyPlace>();
  const actions = new Map<string, string>();
  const byCode = new Map<string, PlaceTarget>();
  const placedBy = new Map<string, string>();
  const take = (c: string, target: PlaceTarget, at: string): void => {
    const was = placedBy.get(c);
    if (was) throw new Error(`keyboard.yaml desktop: ${c} is both ${was} and ${at}; no two share a place`);
    placedBy.set(c, at);
    byCode.set(c, target);
  };
  for (const [key, line] of Object.entries(doc["keys"])) {
    if (!isObject(line)) throw new Error(`keyboard.yaml desktop.keys.${key}: a mapping of layers`);
    const own: string[] = [];
    for (const [layer, v] of Object.entries(line)) {
      if (PLACE_FIELDS.includes(layer)) continue;
      if (!(LAYERS as readonly string[]).includes(layer)) throw new Error(`keyboard.yaml desktop.keys.${key}: no layer '${layer}'`);
      const e = { target: { key, layer: layer as Layer }, ...names(v, `keys.${key}.${layer}`) };
      own.push(...e.names);
      entries.push(e);
    }
    const p = keyPlace(line, own, `keys.${key}`);
    if (!p) continue;
    keys.set(key, p);
    const taken = [p.code, p.also, ...(p.digit === undefined ? [] : [`Digit${p.digit}`, `Numpad${p.digit}`])];
    for (const c of taken) if (c !== undefined) take(c, { key }, `keys.${key}`);
  }
  for (const [action, v] of Object.entries(doc["actions"])) entries.push({ target: { action }, ...names(v, `actions.${action}`) });
  for (const [action, v] of mapping(doc["actionPlaces"], "actionPlaces")) {
    const c = code(v, `actionPlaces.${action}`);
    actions.set(action, c);
    take(c, { action }, `actionPlaces.${action}`);
  }
  for (const [c, key] of mapping(doc["numpad"], "numpad")) {
    if (typeof key !== "string" || key === "") throw new Error(`keyboard.yaml desktop.numpad.${c}: a key id`);
    take(code(c, "numpad"), { key }, `numpad.${c}`);
  }
  const free = codes(doc["free"], "free");
  const unmapped = codes(doc["unmapped"], "unmapped");
  const byName = new Map<string, DeskTarget>();
  for (const e of entries)
    for (const n of e.names) {
      const was = byName.get(n);
      if (was) throw new Error(`keyboard.yaml desktop: ${n} is both ${where(was)} and ${where(e.target)}; no two share a desktop key`);
      byName.set(n, e.target);
    }
  return { entries, byName, places: { keys, actions, byCode, free, unmapped } };
}

/** The shipped table (in dev and tests the import is the whole file; in the build, `desktop` alone). */
export const desktop: DesktopMap = readDesktop((raw as { desktop?: unknown }).desktop);

/** What the board types unshifted at each place, a dead key's sign too: Chromium's layout map (Firefox, Safari and
 *  Android's WebView have none; an embedded page is refused one). */
let layout: ReadonlyMap<string, string> = new Map();
let asked: Promise<ReadonlyMap<string, string>> | undefined;

/** R1122: the layout map, asked once (deskDraw.svelte.ts, with the field); empty where there is none. */
export function layoutMap(): Promise<ReadonlyMap<string, string>> {
  const board = (globalThis.navigator as (Navigator & { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }) | undefined)?.keyboard;
  return (asked ??= Promise.resolve(board?.getLayoutMap?.()).then((m) => (layout = m ?? layout), () => layout));
}

/** The layout map's sign for a place, once it is in. */
export const layoutSign = (code: string): string | undefined => layout.get(code);

/** The base of an Alt or Ctrl chord: a digit by its place (Alt + Shift + 1 is `!` on most layouts), a letter by the
 *  layout's letter, else by its place (a Mac's Option gives another character: Option + S is ß). */
function chordBase(ev: Pick<KeyboardEvent, "key" | "code">): string | undefined {
  const k = ev.key;
  if (k.length > 1 && k !== "Dead" && k !== "Unidentified") return k; // a named key: Alt+ArrowUp, Alt+Shift+Backspace
  const digit = /^Digit(\d)$/.exec(ev.code);
  if (digit) return digit[1];
  if (/^[a-z]$/i.test(k)) return k.toUpperCase();
  return /^Key([A-Z])$/.exec(ev.code)?.[1];
}

/** A keydown's name as the table writes it: a typed character (`Space` for the space bar), `Ctrl+…` (Cmd on a Mac) or
 *  `Alt+…` with `Shift+` when held, else the key's name with `Shift+` when held (Shift+Enter, F1). Undefined for Ctrl
 *  and Alt together (Windows' AltGr; the caller leaves AltGr's characters as typed). */
export function chordOf(ev: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string | undefined {
  const ctrl = ev.ctrlKey || ev.metaKey;
  if (ctrl && ev.altKey) return undefined;
  if (ctrl || ev.altKey) {
    const base = chordBase(ev);
    return base === undefined ? undefined : `${ctrl ? "Ctrl" : "Alt"}+${ev.shiftKey ? "Shift+" : ""}${base}`;
  }
  if (ev.key.length === 1) return ev.key === " " ? "Space" : ev.key;
  return `${ev.shiftKey ? "Shift+" : ""}${ev.key}`;
}
