// SPDX-License-Identifier: GPL-3.0-or-later
// The theme generator (R50c): writes every theme value from the families' own colours (theme-families.ts) by the
// contrast rules of docs/archive/shifts/2026-10-18-themes-report.md section 2. Output:
//   - the two start blocks of N62 in src/style.css (replaced in place), and
//   - src/theme/<family>.css, one lazy file per family with all its combinations ([data-contrast="high"],
//     [data-keys="plain"] and both; the other two families' plain light/dark blocks too).
//   node scripts/theme-gen.ts            # write (npm run themes)
//   node scripts/theme-gen.ts --check    # exit 1 when a file is out of date
//   node scripts/theme-gen.ts --audit    # one line per combination (what tools/probes/themes-audit.mjs prints)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cr, desat, ensure, get, getAll, isSplit, keyOf, KEYS, legend, lightInk, lightKeyInk, lum, mix, moveUntil, SCREEN, TWINS, type Brightness, type Combo } from "./theme-colour.ts";
import { FAMILIES, type Family, type Palette } from "./theme-families.ts";
import {
  FOCUS_APART, KEY_DISC_APART, KEY_EDGE_APART, KEY_FILL_LOOKS, LAYER_TEXT_APART, PAD_ARROWS, PICK_APART, SEL_APART, SHIFT_TEXT_APART, ZEBRA, enterFloors, padArrowsFloor, withEnter, withFocusOn, withKeyDisc, withKeyEdge, withKeyFills, withLayersApart, withMarkFaint, withPick, withRing, withRowAlt, withSel, withSheetEdge, worstApart,
} from "./theme-steps.ts";

// The module's public surface is unchanged (R961): the colour toolbox is in theme-colour.ts, the later steps in theme-steps.ts.
export { cr, lum, KEYS, TWINS, type Brightness, type Combo } from "./theme-colour.ts";
export {
  ENTER_PANEL, ENTER_PANEL_HIGH, ENTER_SHIFT_APART, FOCUS_APART, HUE_NEAR, HUE_SAT, KEY_DISC_APART, KEY_EDGE_APART, KEY_EDGE_LIGHT, KEY_FILL_LOOKS, KEY_FILL_SLACK,
  LAYER_APART, LAYER_TEXT_APART, MARK_MAX, MARK_SEEN, PAD_ARROWS, PAD_ARROWS_HELD, PICK_APART, RING_APART, SEL_APART, SHIFT_TEXT_APART, WARN_APART, ZEBRA,
  enterFloors, padArrowsFloor,
} from "./theme-steps.ts";

// --- the base palette after the contrast floor ------------------------------------------------
/** A family's own value is kept when it passes; otherwise only its lightness moves until it does. `fixes` lists what moved. */
export function base(fam: Family, brightness: Brightness): { t: Palette; fixes: [string, string, string][] } {
  const t: Palette = { ...fam[brightness] };
  const fixes: [string, string, string][] = [];
  const sd = lightInk(t);
  const split = new Set<string>(TWINS.filter((r) => isSplit(t, r)));
  const has = (r: string): boolean => split.has(r);
  const kd = t["key-text"] === undefined ? sd : lightKeyInk(t);
  const set = (role: string, v: string): void => {
    if (v !== t[role]) {
      fixes.push([role, get(t, role), v]);
      t[role] = v;
    }
  };
  const fix = (role: string, bgs: readonly string[], min: number, up: boolean): void => set(role, ensure(get(t, role), getAll(t, bgs), min, up));
  // the picked row's ground moves away from the text rather than the text (black cannot go further)
  set("pick", ensure(get(t, "pick"), [get(t, "text")], 4.5, lum(get(t, "text")) < 0.5));
  fix("text", [...(has("text") ? [] : KEYS), ...SCREEN], 4.5, sd);
  if (has("text")) fix(keyOf("text"), KEYS, 4.5, kd);
  fix("muted", ["bg", "panel", "pick", ...(has("muted") ? [] : ["key-num"])], 4.5, sd);
  if (has("muted")) fix(keyOf("muted"), ["key-num"], 4.5, kd);
  for (const r of ["shift", "alpha"]) {
    fix(r, ["panel", ...(has(r) ? [] : KEYS)], 4.5, sd);
    if (has(r)) fix(keyOf(r), KEYS, 4.5, kd);
  }
  fix("alpha", ["pick"], 3, sd); // the caret in the bracket's box (non-text)
  for (const r of ["approx", "warn", "error"]) fix(r, ["bg", "pick"], 4.5, sd);
  fix("focus", ["bg", "panel"], 3, sd);
  fix("text-dead", ["panel", ...(has("text-dead") ? [] : KEYS)], 3, sd);
  if (has("text-dead")) fix(keyOf("text-dead"), KEYS, 3, kd);
  for (const r of TWINS) if (!has(r)) t[keyOf(r)] = get(t, r);
  // on-enter: the key moves rather than the label, so the label keeps the family's colour
  if (cr(get(t, "on-enter"), get(t, "key-enter")) < 4.5) {
    const v = ensure(get(t, "key-enter"), [get(t, "on-enter")], 4.5, lum(get(t, "on-enter")) < 0.5);
    fixes.push(["key-enter", get(t, "key-enter"), v]);
    t["key-enter"] = v;
  }
  if (cr(get(t, "on-key-on"), get(t, "key-on")) < 4.5) {
    const v = ensure(get(t, "on-key-on"), [get(t, "key-on")], 4.5, lum(get(t, "key-on")) < 0.2);
    fixes.push(["on-key-on", get(t, "on-key-on"), v]);
    t["on-key-on"] = v;
  }
  return { t, fixes };
}

/** A key's fill moves away from its label until `min`; when the fill cannot (black under a teal label), the label moves instead. */
function apartPair(fill: string, label: string, min: number): [string, string] {
  const up = lum(label) < lum(fill);
  const f = ensure(fill, [label], min, up);
  return cr(f, label) >= min ? [f, label] : [f, ensure(label, [f], min, !up)];
}

// --- High contrast: grounds pushed away from the ink (a mid-tone screen is lightened along its hue instead), text at 7:1, legends at 7:1, a strong key outline ---
export function highContrast(t: Palette): Palette {
  const o: Palette = { ...t };
  const sd = lightInk(t);
  const kd = lightKeyInk(t);
  const [extS, inkS] = sd ? ["#000000", "#ffffff"] : ["#ffffff", "#000000"];
  const [extK, inkK] = kd ? ["#000000", "#ffffff"] : ["#ffffff", "#000000"];
  const textHC = mix(get(t, "text"), inkS, 0.8);
  // a screen whose own ink cannot reach 7:1 on it (R150's Teal: black on #529997 is 6.4:1; no family since R153) is lightened along its hue until it does
  o["bg"] = !sd && cr(textHC, get(t, "bg")) < 7 ? moveUntil(get(t, "bg"), true, (c) => cr(textHC, c) >= 7) : mix(get(t, "bg"), extS, 0.65);
  o["panel"] = mix(get(t, "panel"), extS, 0.5);
  o["pick"] = mix(get(t, "pick"), extS, 0.3);
  for (const k of KEYS) o[k] = mix(get(t, k), extK, kd ? 0.45 : 0.6);
  o["chip-bg"] = mix(get(t, "chip-bg"), extS, 0.35);
  const split = isSplit(t, "text");
  const from: Palette = { ...t, text: textHC, "key-text": split ? mix(get(t, "key-text"), inkK, 0.8) : textHC };
  legend(o, from, "text", SCREEN, KEYS, 7, sd, kd);
  legend(o, t, "muted", ["bg", "panel", "pick"], ["key-num"], 7, sd, kd);
  for (const r of ["shift", "alpha"]) legend(o, t, r, ["panel"], KEYS, 7, sd, kd);
  for (const r of ["approx", "warn", "error"]) o[r] = ensure(get(t, r), getAll(o, ["bg", "pick"]), 7, sd);
  legend(o, t, "text-dead", ["panel"], KEYS, 4.5, sd, kd);
  o["line"] = ensure(mix(get(t, "line"), inkS, 0.25), getAll(o, ["bg", ...KEYS]), 3, sd);
  o["focus"] = ensure(get(t, "focus"), getAll(o, ["bg", "panel"]), 4.5, sd);
  [o["key-enter"], o["on-enter"]] = apartPair(get(t, "key-enter"), get(t, "on-enter"), 7);
  [o["key-on"], o["on-key-on"]] = apartPair(get(t, "key-on"), get(t, "on-key-on"), 7);
  return o;
}

/**
 * R911: High contrast never lowers a contrast. The normal look can move a legend further from its grounds than High contrast's
 * 7:1 start from the family's own colour (N62 Light's Shift: R140's #5b2400, 11.6:1 on the digit keys; High contrast's #913900, 7.3:1).
 * Shift and Alpha (the legends whose normal value moves after the floor: R140, R910) and their key twins take the darker (Light)
 * or lighter (Dark) of the two values; the grounds of the keys and the keypad only move away from the ink in High contrast, so the
 * contrast on them can only rise. Text, muted and the dead face have the same floor-driven value in both looks, High contrast's
 * the stronger one, and are left to their own floors (muted on a picked or zebra row needs High contrast's own 7:1 move). Set before the layers' own moves.
 */
function noWeaker(hc: Palette, normal: Palette): Palette {
  const o: Palette = { ...hc };
  for (const r of ["shift", "alpha"])
    for (const [role, up] of [[r, lightInk(hc)], [keyOf(r), lightKeyInk(hc)]] as const) {
      const [a, b] = [get(hc, role), get(normal, role)];
      if (a !== b && (up ? lum(b) > lum(a) : lum(b) < lum(a))) o[role] = b;
    }
  return o;
}

/**
 * R911, the rest: --pick (and with it --muted's contrast on the picked row) is only settled by withPick, after noWeaker. In High contrast
 * the screen's roles are held, last, at least as far from --bg, --panel and --pick as in the normal look (lightness only moves, away from the grounds).
 */
function screenNoWeaker(hc: Palette, normal: Palette): Palette {
  const o: Palette = { ...hc };
  const sd = lightInk(hc);
  for (const r of ["text", "muted", "shift", "alpha", "approx", "warn", "error"]) {
    for (const g of ["bg", "panel", "pick"]) o[r] = ensure(get(o, r), [get(o, g)], cr(get(normal, r), get(normal, g)) - 1e-6, sd);
    if (TWINS.includes(r as (typeof TWINS)[number]) && !isSplit(hc, r)) o[keyOf(r)] = get(o, r);
  }
  return o;
}

// --- Plain keys: no colour coding of the legends. Every key keeps its family's fill (R795, owner 2026-11-20: the keys
// are not greyed), legends in the text colour (Shift bold, Alpha italic), Enter inverted. ⚠ and errors keep their colour.
// The key legends use `key-text`, the screen's marks `text`.
// Black & White keeps its two neutral tones from before R795 (the digit block one step brighter, the rest a mix toward
// --bg): R795's criteria leave it unchanged, so its Plain keys output stays byte for byte what phase-1 drew.
export const PLAIN_TWO_TONE: readonly string[] = ["bw"];
export function plain(t: Palette, twoTone = false): Palette {
  const o: Palette = { ...t };
  const sd = lightInk(t);
  const kd = lightKeyInk(t);
  const split = isSplit(t, "text");
  if (twoTone) {
    const n = desat(get(t, "key-num"), 0.35);
    const rest = desat(mix(get(t, "key-num"), get(t, "bg"), 0.5), 0.35);
    o["key-num"] = n;
    for (const k of ["key-op", "key-fn", "key-ctl", "key-nav"]) o[k] = rest;
  }
  const k1 = get(o, "key-num");
  const fills = twoTone ? [k1, get(o, "key-op")] : getAll(t, KEYS);
  o["shift"] = get(t, "text");
  o["alpha"] = get(t, "text");
  o["key-shift"] = get(t, "key-text");
  o["key-alpha"] = get(t, "key-text");
  o["approx"] = get(t, "text");
  o["key-enter"] = get(t, "key-text");
  o["on-enter"] = split ? k1 : get(t, "bg");
  o["key-on"] = get(t, "key-text");
  o["on-key-on"] = split ? k1 : get(t, "bg");
  o["focus"] = get(t, "text");
  o["chip-bg"] = split ? get(t, "chip-bg") : get(o, "key-op");
  o["pick"] = mix(get(t, "bg"), get(t, "text"), 0.1);
  // text-dead must stay dimmer than live text but readable on every key
  if (isSplit(t, "text-dead")) {
    o["text-dead"] = ensure(get(t, "text-dead"), [get(o, "panel")], 3, sd);
    o["key-text-dead"] = ensure(get(t, "key-text-dead"), fills, 3, kd);
  } else {
    o["text-dead"] = ensure(get(t, "text-dead"), [...fills, get(o, "panel")], 3, sd);
    o["key-text-dead"] = get(o, "text-dead");
  }
  return o;
}

/**
 * The unit pad's prefix cells (R24b) get their own key colour, derived last from the final key colours: the Enter
 * colour (the family's `edge` when it names one and Enter wears the family's colour, not Plain keys' inverted one: R843's
 * orange Enter in N62 Light keeps teal prefix cells) in the
 * digit key's, as much as the legends allow (34 % down); where the Enter colour leaves no room (a dark
 * theme with a bright Enter), the digit key moved toward --bg. Either way text, Shift, Alpha and a dead face keep the
 * floors of every other key, so no theme can fall below them; --key-num itself is the last resort.
 */
function withPfx(t: Palette, hc: boolean, plainKeys: boolean): Palette {
  const [floor, dead] = hc ? [7, 4.5] : [4.5, 3];
  const ok = (c: string): boolean =>
    ["text", "shift", "alpha"].every((f) => cr(get(t, keyOf(f)), c) >= floor) && cr(get(t, "key-text-dead"), c) >= dead && cr(get(t, "key-text-dead"), c) <= cr(get(t, "key-text"), c) - 1;
  for (const to of [t["edge"] === undefined || plainKeys ? "key-enter" : "edge", "bg"])
    for (let share = to === "bg" ? 0.5 : 0.34; share > 0.05; share -= 0.02) {
      const c = mix(get(t, "key-num"), get(t, to), share);
      if (ok(c)) return { ...t, "key-pfx": c };
    }
  return { ...t, "key-pfx": get(t, "key-num") };
}

/** The label on an --error ground (Cancel and the like): the family's --bg in dark, white in light. Set last, from the final --bg. */
function withOnError(t: Palette, dark: boolean): Palette {
  return { ...t, "on-error": dark ? get(t, "bg") : "#ffffff" };
}

/** R140: the label on an armed Shift or Alpha key (the key fills with the layer's colour): black or white, whichever reads better (always at least 4.5:1). Set last, from the final colours. */
function withOnLayer(t: Palette): Palette {
  const on = (c: string): string => (cr("#000000", c) >= cr("#ffffff", c) ? "#000000" : "#ffffff");
  return { ...t, "on-shift": on(get(t, "shift")), "on-alpha": on(get(t, "alpha")), "on-key-shift": on(get(t, "key-shift")), "on-key-alpha": on(get(t, "key-alpha")) };
}

export function selector(c: Combo): string {
  return `:root[data-family="${c.family}"][data-brightness="${c.brightness}"]${c.high ? '[data-contrast="high"]' : ""}${c.plain ? '[data-keys="plain"]' : ""}`;
}
/** The 24 combinations: 3 families × dark/light × High contrast × Plain keys. */
export function combos(): Combo[] {
  return FAMILIES.flatMap((f) => (["dark", "light"] as const).flatMap((brightness) => [false, true].flatMap((high) => [false, true].map((pl) => ({ family: f.id, brightness, high, plain: pl })))));
}
export function theme(c: Combo): { t: Palette; fixes: [string, string, string][] } {
  const fam = FAMILIES.find((f) => f.id === c.family);
  if (fam === undefined) throw new Error(`theme-gen: no family ${c.family}`);
  const dark = c.brightness === "dark";
  const { t, fixes } = base(fam, c.brightness);
  let o = t;
  if (c.plain) o = plain(o, PLAIN_TWO_TONE.includes(c.family));
  if (c.high) o = noWeaker(highContrast(o), theme({ ...c, high: false }).t);
  // R933: the round pad keeps the fill R873 gave it, from --key-ctl before the move
  const ctl = get(o, "key-ctl");
  if (!c.high && KEY_FILL_LOOKS.includes(`${c.family} ${c.brightness}`)) o = withKeyFills(o);
  if (!c.plain) o = withLayersApart(o, c.high, `${c.family} ${c.brightness}`);
  o = withEnter(o, c);
  const pickedAll = withPick(o, c.high);
  const picked = c.high ? screenNoWeaker(pickedAll, theme({ ...c, high: false }).t) : pickedAll;
  const accent = fam[c.brightness]["sheet-accent"] ?? fam[c.brightness]["edge"] ?? get(fam[c.brightness], "key-enter");
  return { t: withKeyDisc(withMarkFaint(withKeyEdge(withSheetEdge(withRing(withOnLayer(withOnError(c.plain ? withRowAlt(withSel(withPfx(picked, c.high, c.plain), c.high), c.high) : withFocusOn(withRowAlt(withSel(withPfx(picked, c.high, c.plain), c.high), c.high), c.high), dark)), c.high), c.high, accent), dark)), c, ctl), fixes };
}

// --- the audit: every pair the app draws (docs/archive/shifts/2026-10-18-themes-report.md section 2) ---
export interface Check {
  g: string;
  l: string;
  f: string;
  b: string;
  min: number;
  v: number;
}
export function checks(t: Palette, c: Combo): Check[] {
  const hc = c.high;
  const out: Check[] = [];
  const T = hc ? 7 : 4.5;
  const D = hc ? 4.5 : 3;
  const add = (g: string, l: string, f: string, b: string, min: number): void => {
    out.push({ g, l, f, b, min, v: cr(get(t, f), get(t, b)) });
  };
  add("Screen", "text on screen", "text", "bg", T);
  add("Screen", "input line (muted) on screen", "muted", "bg", T);
  add("Screen", "error text on screen", "error", "bg", T);
  add("Screen", "≈ mark on screen", "approx", "bg", T);
  add("Screen", "⚠ mark on screen", "warn", "bg", T);
  add("Screen", "text on the picked row", "text", "pick", T);
  add("Screen", "muted on the picked row", "muted", "pick", T);
  add("Screen", "text on the status line", "text", "panel", T);
  add("Screen", "text on a chip", "text", "chip-bg", T);
  add("Screen", "focus ring on screen (non-text)", "focus", "bg", 3);
  // R742: every second history row is --row-alt; the picked row's edge and start bar are --focus
  add("Screen", "a zebra row apart from the screen (non-text)", "row-alt", "bg", ZEBRA);
  for (const [f, l] of [["text", "text"], ["muted", "input line (muted)"], ["error", "error text"], ["approx", "≈ mark"], ["warn", "⚠ mark"]] as const)
    add("Screen", `${l} on a zebra row`, f, "row-alt", T);
  for (const b of ["row-alt", "pick", "panel"]) add("Screen", `the picked row's edge on --${b} (non-text)`, "focus", b, 3);
  // R116: the entry line (App.svelte maps MathLive's highlights): the caret is --alpha, the box of the bracket that
  // holds the cursor and the selection are --pick, the box with --text on it, the selection --sel with --on-sel (R274)
  add("Entry", "caret on the entry line", "alpha", "panel", T);
  add("Entry", "caret in the bracket's box (non-text)", "alpha", "pick", 3);
  add("Entry", "the bracket's box apart from the entry line", "pick", "panel", PICK_APART);
  add("Entry", "the selection apart from the entry line (non-text)", "sel", "panel", SEL_APART);
  add("Entry", "the selection apart from the bracket's box (non-text)", "sel", "pick", SEL_APART);
  add("Entry", "selected text", "on-sel", "sel", T);
  add("Entry", "outline at rest on screen (non-text)", "ring", "bg", D);
  add("Entry", "outline at rest on the entry line (non-text)", "ring", "panel", D);
  add("Sheet", "window edge on the screen (non-text)", "sheet-edge", "bg", D);
  add("Sheet", "window edge on the keypad (non-text)", "sheet-edge", "panel", D);
  for (const k of [...KEYS, "key-pfx"]) {
    for (const f of ["text", "shift", "alpha"]) add("Keys", `${f} on ${k}`, keyOf(f), k, T);
    add("Keys", `dead face on ${k}`, "key-text-dead", k, D);
  }
  add("Keys", "Enter label", "on-enter", "key-enter", T);
  // R872: Enter stands out: from the keypad, and from the layers' colours (Plain keys draws all three in the text colour)
  const ef = enterFloors(c);
  add("Keys", "Enter on the keypad (non-text)", "key-enter", "panel", ef.panel);
  if (!c.plain)
    for (const [r, l, min] of [["key-shift", "Enter apart from Shift", ef.shift], ["key-alpha", "Enter apart from Alpha", ef.alpha]] as const)
      out.push({ g: "Keys", l, f: "key-enter", b: r, min, v: worstApart(get(t, "key-enter"), get(t, r)) });
  // R873: the round pad and the line under each key (Key shadows) stand out from the keypad
  add("Keys", "round pad on the keypad (non-text)", "key-disc", "panel", KEY_DISC_APART);
  add("Keys", "key line on the keypad (non-text)", "key-edge", "panel", KEY_EDGE_APART);
  out.push({ g: "Keys", l: "arrows on the round pad", f: "key-text", b: "key-disc", min: padArrowsFloor(c), v: cr(mix(get(t, "key-disc"), get(t, "key-text"), PAD_ARROWS), get(t, "key-disc")) });
  add("Keys", "label of a key that is on", "on-key-on", "key-on", T);
  if (!c.plain) add("Keys", "a switch that is on, on the picked row (non-text)", "key-on", "pick", 3); // R910: the Mode sheet's switches draw --key-on on --pick
  // R910: the picked row's edge and the current tab stand out from the layers and the error colour, the layers from the key text (not Plain keys: it draws no coloured layers)
  if (!c.plain) {
    for (const [r, l] of [["focus", "the picked row's edge"], ["key-on", "the current tab"]] as const)
      for (const [o, n] of [["key-shift", "Shift"], ["key-alpha", "Alpha"], ["error", "the error colour"]] as const)
        out.push({ g: "Keys", l: `${l} apart from ${n}`, f: r, b: o, min: FOCUS_APART, v: worstApart(get(t, r), get(t, o)) });
    for (const [r, n] of [["key-shift", "Shift"], ["key-alpha", "Alpha"]] as const)
      out.push({ g: "Keys", l: `${n} apart from the key text`, f: r, b: "key-text", min: (r === "key-shift" ? SHIFT_TEXT_APART[`${c.family} ${c.brightness}`]?.[c.high ? "high" : "normal"] : undefined) ?? LAYER_TEXT_APART, v: worstApart(get(t, r), get(t, "key-text")) });
  }
  add("Screen", "label on an error ground (Cancel)", "on-error", "error", 4.5);
  add("Keys", "label of the armed Shift key", "on-shift", "shift", 4.5);
  add("Keys", "label of the armed Alpha key", "on-alpha", "alpha", 4.5);
  add("Keys", "label of the armed Shift key (the key's own Shift)", "on-key-shift", "key-shift", 4.5);
  add("Keys", "label of the armed Alpha key (the key's own Alpha)", "on-key-alpha", "key-alpha", 4.5);
  for (const [b, key] of [["panel", false], ["key-num", true]] as const) {
    for (const f of ["text", "shift", "muted"]) add("Sheet", `${f} on ${b}`, key ? keyOf(f) : f, b, T);
    add("Sheet", `disabled row on ${b}`, key ? "key-text-dead" : "text-dead", b, D);
  }
  if (hc) for (const k of KEYS) add("Keys", `key outline on screen around ${k} (non-text)`, "line", "bg", 3);
  return out;
}
/** A dimmed face is at least 1 below a live one on every key. */
export function dimmedOk(t: Palette): boolean {
  return [...KEYS, "key-pfx"].every((k) => cr(get(t, "key-text-dead"), get(t, k)) <= cr(get(t, "key-text"), get(t, k)) - 1);
}

// --- the files ---------------------------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
export const STYLE_CSS = join(here, "../src/style.css");
export const THEME_DIR = join(here, "../src/theme");

/** One block; the first (N62, no transform) ones in style.css carry their long comment elsewhere. */
export function block(c: Combo): string {
  const { t } = theme(c);
  return `${selector(c)} {\n${Object.entries(t).map(([k, v]) => `  --${k}: ${v};`).join("\n")}\n  color-scheme: ${colorScheme(t)};\n}\n`;
}

/** The UA colour scheme (scrollbars, native controls): light when the screen's text is dark, whatever the family's brightness
 *  name says, as R150's Teal Dark (black text on a teal screen) was. */
export const colorScheme = (t: Palette): "light" | "dark" => (lightInk(t) ? "dark" : "light");

/** The content of src/theme/<family>.css. N62's untransformed blocks are in style.css, so they are not here. */
export function familyFile(id: string): string {
  const own = id === "n62" ? "its transforms (the two start blocks are in src/style.css)" : "all its combinations";
  const head = `/* SPDX-License-Identifier: GPL-3.0-or-later */\n/* GENERATED by scripts/theme-gen.ts (npm run themes): ${id}, ${own}. Do not edit; change theme-families.ts. Loaded by applyTheme (src/theme/). */\n`;
  const list = combos().filter((c) => c.family === id && !(id === "n62" && !c.high && !c.plain));
  return head + list.map(block).join("");
}
export const familyPath = (id: string): string => join(THEME_DIR, `${id}.css`);

const START = /:root\[data-family="n62"\]\[data-brightness="(dark|light)"\]\s*\{[^}]*\}\n/g;
/** style.css with N62's two start blocks replaced by the generated ones. */
export function styleFile(source: string): string {
  const gen = (b: Brightness): string => block({ family: "n62", brightness: b, high: false, plain: false });
  if ([...source.matchAll(START)].length !== 2) throw new Error("theme-gen: style.css must hold exactly N62's two start blocks");
  return source.replace(START, (_m, b: string) => gen(b === "light" ? "light" : "dark"));
}

/** Every generated file: path → content it should have. */
export function expected(): Map<string, string> {
  const out = new Map<string, string>();
  out.set(STYLE_CSS, styleFile(readFileSync(STYLE_CSS, "utf8")));
  for (const f of FAMILIES) out.set(familyPath(f.id), familyFile(f.id));
  return out;
}

/** The paths whose content differs from what the generator writes (`read`: a test's stand-in for a hand-edited file). */
export function outOfDate(read: (path: string) => string = (p) => readFileSync(p, "utf8")): string[] {
  return [...expected()].filter(([p, content]) => !existsSync(p) || read(p) !== content).map(([p]) => p);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = process.argv[2];
  if (arg === "--audit") {
    let pass = 0;
    const all = combos();
    for (const c of all) {
      const { t } = theme(c);
      const cs = checks(t, c);
      const bad = cs.filter((x) => x.v < x.min);
      const ok = bad.length === 0 && dimmedOk(t);
      if (ok) pass++;
      console.log(`${ok ? "ok  " : "FAIL"} ${selector(c)}  ${cs.length} pairs${bad.length > 0 ? "  " + bad.map((x) => `${x.l} ${x.v.toFixed(2)} < ${x.min}`).join("; ") : ""}`);
    }
    console.log(`${pass}/${all.length} pass`);
    process.exitCode = pass === all.length ? 0 : 1;
  } else if (arg === "--check") {
    const stale = outOfDate();
    if (stale.length > 0) {
      console.error(`theme-gen: out of date (run npm run themes): ${stale.join(", ")}`);
      process.exitCode = 1;
    } else console.log("theme-gen: up to date");
  } else {
    // R872: a family that breaks a floor is refused rather than written (npm run themes -- --audit lists every pair)
    const bad = combos().flatMap((c) => checks(theme(c).t, c).filter((x) => x.v < x.min).map((x) => `${selector(c)} ${x.l} ${x.v.toFixed(3)} < ${x.min}`));
    if (bad.length > 0) {
      console.error(`theme-gen: not written, a family breaks the contrast rules:\n${bad.join("\n")}`);
      process.exit(1);
    }
    mkdirSync(THEME_DIR, { recursive: true });
    for (const [p, content] of expected()) writeFileSync(p, content);
    console.log(`theme-gen: wrote ${expected().size} files`);
  }
}
