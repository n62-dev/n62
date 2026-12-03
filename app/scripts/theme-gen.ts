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
import { apart, CVD, oklabOf } from "./cvd.ts";
import { FAMILIES, type Family, type Palette } from "./theme-families.ts";

export const KEYS = ["key-num", "key-op", "key-fn", "key-ctl", "key-nav"] as const;
export type Brightness = "dark" | "light";

// --- colour maths (sRGB, WCAG 2 contrast) -------------------------------------------------------
const hex2rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c: number[]): string => "#" + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
export function lum(h: string): number {
  const c = hex2rgb(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
}
export function cr(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return ((x as number) + 0.05) / ((y as number) + 0.05);
}
function mix(a: string, b: string, t: number): string {
  const p = hex2rgb(a);
  const q = hex2rgb(b);
  return rgb2hex(p.map((v, i) => v + ((q[i] as number) - v) * t));
}
function rgb2hsl(h: string): [number, number, number] {
  const [r, g, b] = hex2rgb(h).map((v) => v / 255) as [number, number, number];
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  let hh = 0;
  let s = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh /= 6;
  }
  return [hh, s, l];
}
function hsl2hex([h, s, l]: [number, number, number]): string {
  const f = (p: number, q: number, t0: number): number => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  if (s === 0) return rgb2hex([l, l, l].map((v) => v * 255));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return rgb2hex([f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map((v) => v * 255));
}
function desat(h: string, k: number): string {
  const [hh, s, l] = rgb2hsl(h);
  return hsl2hex([hh, s * k, l]);
}
/** Move fg's lightness away from the backgrounds (hue and saturation kept) until it reaches min on all of them. */
function ensure(fg: string, bgs: string[], min: number, dark: boolean): string {
  if (bgs.every((b) => cr(fg, b) >= min)) return fg;
  const [h, s, l0] = rgb2hsl(fg);
  for (let i = 1; i <= 200; i++) {
    const l = dark ? Math.min(1, l0 + i * 0.005) : Math.max(0, l0 - i * 0.005);
    const c = hsl2hex([h, s, l]);
    if (bgs.every((b) => cr(c, b) >= min)) return c;
  }
  return dark ? "#ffffff" : "#000000";
}
/** A role's value; a missing one is a bug in the family data. */
const get = (t: Palette, role: string): string => {
  const v = t[role];
  if (v === undefined) throw new Error(`theme-gen: no --${role}`);
  return v;
};
const getAll = (t: Palette, roles: readonly string[]): string[] => roles.map((r) => get(t, r));

// --- the roles with a key twin (R150) ----------------------------------------------------------
/**
 * Legends on the keys and legends on the screen can need different colours (R150's Teal, taken out in R153: near-black on the teal screen, light on
 * its near-black keys). These five roles may have a twin `key-<role>` for the keys; a family that gives none has the twin
 * equal to the role, and then the role is checked against the keys and the screen together, as before R150.
 */
export const TWINS = ["text", "muted", "text-dead", "shift", "alpha"] as const;
const keyOf = (r: string): string => `key-${r}`;
/** Does role `r` have its own colour on the keys? */
const isSplit = (t: Palette, r: string): boolean => t[keyOf(r)] !== undefined && t[keyOf(r)] !== t[r];
/** Is the text on the screen lighter than the screen (a dark theme)? Decides which way the screen's colours move. */
const lightInk = (t: Palette): boolean => lum(get(t, "text")) > lum(get(t, "bg"));
/** The same for the legends on the keys. */
const lightKeyInk = (t: Palette): boolean => lum(get(t, "key-text")) > lum(get(t, "key-num"));
/**
 * Sets role `r` and its key twin in `o` from `from`: the role against the screen's grounds `scr` (and the keys' `keys` too
 * when it has no twin of its own), the twin against `keys`; `sd` and `kd` say which way each moves (true: lighter).
 */
function legend(o: Palette, from: Palette, r: string, scr: readonly string[], keys: readonly string[], min: number, sd: boolean, kd: boolean): void {
  const split = isSplit(from, r);
  o[r] = ensure(get(from, r), getAll(o, split ? scr : [...scr, ...keys]), min, sd);
  o[keyOf(r)] = split ? ensure(get(from, keyOf(r)), getAll(o, keys), min, kd) : get(o, r);
}
const SCREEN = ["bg", "panel", "pick", "chip-bg"];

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

/** How far the box of the bracket that holds the cursor (--pick, R116) stands from the entry line's --panel: 1.13 on
 *  N62 Dark was "not seen well" on the Tab One (night review 2026-11-02). src/style.test.ts uses the same floor. */
export const PICK_APART = 1.3;
/** Below this HSL saturation a colour reads as grey and its hue as none (the caret's hue is then not given to the box). */
export const HUE_SAT = 0.15;
/** The caret and the box are one hue family: at most this far apart in hue (degrees) when both have a hue (R116). */
export const HUE_NEAR = 40;
/**
 * R116: --pick is also the box MathLive draws round the bracket that holds the cursor, on the entry line's --panel.
 * It takes --alpha's hue (the caret's), then its lightness moves away from --panel (hue and saturation kept) until the box stands PICK_APART from it; the roles
 * drawn on a picked row then move as their own floors need (text, muted, the marks: R50b's pairs, unchanged).
 */
function withPick(t: Palette, hc: boolean): Palette {
  const o: Palette = { ...t };
  const sd = lightInk(t);
  const kd = lightKeyInk(t);
  const T = hc ? 7 : 4.5;
  // the box takes the caret's (--alpha's) hue, saturation and lightness kept: caret, box and selection one hue family
  // (Gruvbox Light drew a teal caret in a yellow box, the "blue and yellow" moved to another family; audit of run 519)
  const [ah, as] = rgb2hsl(get(o, "alpha"));
  if (as >= HUE_SAT) {
    const [, ps, pl] = rgb2hsl(get(o, "pick"));
    o["pick"] = hsl2hex([ah, ps, pl]);
  }
  if (cr(get(o, "pick"), get(o, "panel")) < PICK_APART) {
    const [h, s, l0] = rgb2hsl(get(o, "pick"));
    for (let i = 1; i <= 200; i++) {
      const c = hsl2hex([h, s, sd ? Math.min(1, l0 + i * 0.005) : Math.max(0, l0 - i * 0.005)]);
      o["pick"] = c;
      if (cr(c, get(o, "panel")) >= PICK_APART) break;
    }
  }
  legend(o, o, "text", SCREEN, KEYS, T, sd, kd);
  legend(o, o, "muted", ["bg", "panel", "pick"], ["key-num"], T, sd, kd);
  for (const r of ["approx", "warn", "error"]) o[r] = ensure(get(o, r), getAll(o, ["bg", "pick"]), T, sd);
  // R150: a picked row's ground moves away from the text when the text cannot (black on R150's Teal)
  o["pick"] = ensure(get(o, "pick"), [get(o, "text")], T, lum(get(o, "text")) < 0.5);
  return o;
}

/** R274: the selection on the entry line stands this far (non-text, WCAG 1.4.11) from the entry line's --panel and from --pick. */
export const SEL_APART = 3;
/**
 * R274: --sel, the entry line's selection (MathLive's selection ground), and --on-sel, the text on it. It keeps the box's hue and
 * saturation (--pick's, which took the caret's hue); only its lightness moves, from --pick away from the ground, to the nearest
 * value that stands SEL_APART from --panel and --pick and carries black or white at the text floor (7:1 in High contrast).
 */
function withSel(t: Palette, hc: boolean): Palette {
  const T = hc ? 7 : 4.5;
  const sd = lightInk(t);
  const [h, s, l0] = rgb2hsl(get(t, "pick"));
  for (let i = 0; i <= 200; i++) {
    const c = hsl2hex([h, s, sd ? Math.min(1, l0 + i * 0.005) : Math.max(0, l0 - i * 0.005)]);
    const on = cr("#000000", c) >= cr("#ffffff", c) ? "#000000" : "#ffffff";
    if (cr(c, get(t, "panel")) >= SEL_APART && cr(c, get(t, "pick")) >= SEL_APART && cr(on, c) >= T) return { ...t, sel: c, "on-sel": on };
  }
  throw new Error(`theme-gen: no --sel for pick ${get(t, "pick")} on panel ${get(t, "panel")}`);
}

/** R742: the zebra history rows. --row-alt stands at least this far from --bg (the first step that does). */
export const ZEBRA = 1.08;
const ROW_ALT_STEP = 0.005;
/**
 * R742: --row-alt, the ground of every second history row (History.svelte data-alt): the first ROW_ALT_STEP share from --bg
 * toward --text at which it stands ZEBRA from --bg. Then text, muted and the marks are held at their floor (7:1 in High
 * contrast) on it as on --bg and --pick, and --focus (the picked row's edge and start bar) at 3:1 on --bg, --panel, --row-alt
 * and --pick; each moves its lightness only, as base() does.
 */
function withRowAlt(t: Palette, hc: boolean): Palette {
  const o: Palette = { ...t };
  const T = hc ? 7 : 4.5;
  const sd = lightInk(t);
  const kd = lightKeyInk(t);
  const bg = get(o, "bg");
  for (let i = 1; i * ROW_ALT_STEP <= 0.5; i++) {
    const c = mix(bg, get(o, "text"), i * ROW_ALT_STEP);
    if (cr(c, bg) >= ZEBRA) {
      o["row-alt"] = c;
      break;
    }
  }
  if (o["row-alt"] === undefined) throw new Error(`theme-gen: no --row-alt for ${bg}`);
  legend(o, o, "text", [...SCREEN, "row-alt"], KEYS, T, sd, kd);
  legend(o, o, "muted", ["bg", "panel", "pick", "row-alt"], ["key-num"], T, sd, kd);
  for (const r of ["approx", "warn", "error"]) o[r] = ensure(get(o, r), getAll(o, ["bg", "pick", "row-alt"]), T, sd);
  o["focus"] = ensure(get(o, "focus"), getAll(o, ["bg", "panel", "row-alt", "pick"]), 3, sd);
  return o;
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

/**
 * R140: Shift and Alpha stay this far apart (OKLab, scripts/cvd.ts) for protanopia, deuteranopia and tritanopia, and ⚠
 * this far from Shift for normal vision. High contrast puts all four at 7:1 on the same keys, which squeezes them into
 * a narrow band: N62 Light's Shift and Alpha reach 0.105 there at best (a darker Shift needs #5c2800, which then
 * crowds ⚠), so its floors are lower.
 */
export const LAYER_APART = { normal: 0.12, high: 0.1 } as const;
export const WARN_APART = { normal: 0.08, high: 0.06 } as const;
/** `fg`'s lightness moved away from the backgrounds (hue and saturation kept, so every floor it meets only improves) until `ok` holds; fg itself when it already does or never does. */
function moveUntil(fg: string, dark: boolean, ok: (c: string) => boolean): string {
  if (ok(fg)) return fg;
  const [h, s, l0] = rgb2hsl(fg);
  for (let i = 1; i <= 200; i++) {
    const c = hsl2hex([h, s, dark ? Math.min(1, l0 + i * 0.005) : Math.max(0, l0 - i * 0.005)]);
    if (ok(c)) return c;
  }
  return fg;
}
/**
 * R140: if Shift and Alpha come closer than LAYER_APART for any of the three colour-vision deficiencies, Shift moves away
 * from the keys until they do not; the same for ⚠ against Shift. Plain keys draws Shift and Alpha in the text colour on
 * purpose and is left alone.
 */
function withLayersApart(t: Palette, high: boolean, id: string): Palette {
  const k = high ? "high" : "normal";
  const sd = lightInk(t);
  const kd = lightKeyInk(t);
  const o: Palette = { ...t };
  const away = (alpha: string, up: boolean, from: string): string =>
    moveUntil(from, up, (c) => Math.min(...Object.values(CVD).map((m) => apart(c, alpha, m))) >= LAYER_APART[k]);
  o["shift"] = away(get(t, "alpha"), sd, get(t, "shift"));
  // R150: the keys' own Shift and Alpha (R150's Teal; no family since R153) are held apart the same way; without a twin they follow the screen's
  o["key-shift"] = isSplit(t, "shift") || isSplit(t, "alpha") ? away(get(t, "key-alpha"), kd, get(t, "key-shift")) : get(o, "shift");
  if (!isSplit(t, "shift") && !isSplit(t, "alpha")) Object.assign(o, withLayersFromText(t, o, high, id));
  o["warn"] = moveUntil(get(t, "warn"), sd, (c) => apart(c, get(o, "shift")) >= WARN_APART[k]);
  return o;
}

/** R910: Shift and Alpha stand this far from the key legends' --key-text (OKLab, normal vision and the three deficiencies; cvd.ts), as R140 holds them from each other. */
export const LAYER_TEXT_APART = 0.12;
/** R910: N62 Light's Shift, held from its pinned orange Enter (ENTER_SHIFT_APART), cannot reach LAYER_TEXT_APART from its key text: held to its measure (R140's #5b2400: 0.0787, rounded down; High contrast keeps the 0.12). decisions.md, "Needs the user". */
export const SHIFT_TEXT_APART: Readonly<Record<string, { normal: number; high: number }>> = { "n62 light": { normal: 0.078, high: LAYER_TEXT_APART } };
/** The worst OKLab distance of two colours for normal vision and the three deficiencies (cvd.ts). */
const worstApart = (a: string, b: string): number => Math.min(...SEEN.map((m) => apart(a, b, m)));
/** `from` with its lightness moved (hue and saturation kept) by whole steps, 0 first, then 1 step toward `first`, 1 step the other way, 2 steps, and so on. */
function* steps(from: string, first: 1 | -1): Generator<string> {
  const [h, s, l0] = rgb2hsl(from);
  yield from;
  for (let i = 1; i <= 200; i++) for (const d of [first, -first]) if (l0 + d * i * 0.005 >= 0 && l0 + d * i * 0.005 <= 1) yield hsl2hex([h, s, l0 + d * i * 0.005]);
}
/**
 * R910: where Shift (`o`, after R140's move) or Alpha comes nearer than LAYER_TEXT_APART to --key-text for any of the four ways of
 * seeing (N62 Dark's Alpha was 0.078 from it), the layer's lightness moves, either way, as little as its floors allow: 4.5:1 (7:1 in High
 * contrast) on the keypad and every key, and R140's LAYER_APART from the other layer. The pair with the fewest steps in all wins; each
 * moves from the family's own value, not from R140's. Where the owner's orange Enter is pinned (ENTER_SHIFT_APART: N62 Light's #c26a00,
 * Solarized Light's #cb4b16) Shift may not come nearer to it than its floor; N62 Light's Shift then has no colour that is also 0.12 from
 * its key text #062424 (no orange does; only blues), so it stays where R140 put it and is held to SHIFT_TEXT_APART, its measure.
 * A look where neither is near the key text keeps R140's result byte for byte.
 */
function withLayersFromText(t: Palette, o: Palette, high: boolean, id: string): Palette {
  const [text, k, floor] = [get(o, "key-text"), high ? "high" : "normal", high ? 7 : 4.5] as const;
  const [shift, alpha] = [get(o, "shift"), get(o, "alpha")];
  const owed = (c: string): boolean => worstApart(c, text) >= (SHIFT_TEXT_APART[id]?.[k] ?? LAYER_TEXT_APART);
  if (owed(shift) && worstApart(alpha, text) >= LAYER_TEXT_APART) return o;
  const grounds = getAll(o, ["panel", ...KEYS]);
  const ground = (c: string): boolean => grounds.every((g) => cr(c, g) >= floor);
  const enterAt = ENTER_SHIFT_APART[id]?.[k];
  const enterOk = (c: string): boolean => enterAt === undefined || worstApart(c, get(o, "key-enter")) >= enterAt;
  const sd = lightInk(t) ? 1 : -1;
  const near = (from: string, ok: (c: string) => boolean): { c: string; n: number }[] => [...steps(from, sd)].map((c, n) => ({ c, n: Math.ceil(n / 2) })).filter((x) => ground(x.c) && ok(x.c));
  const [ns, na] = [near(get(t, "shift"), (c) => owed(c) && enterOk(c)), near(get(t, "alpha"), (c) => worstApart(c, text) >= LAYER_TEXT_APART)];
  let best: { s: string; a: string; cost: number } | undefined;
  for (const a of na)
    for (const s of ns.length > 0 ? ns : [{ c: shift, n: 0 }]) {
      const cost = a.n + s.n + (a.n > 0 ? 1e-3 * a.n : 0);
      if ((best === undefined || cost < best.cost) && Math.min(...Object.values(CVD).map((m) => apart(s.c, a.c, m))) >= LAYER_APART[k]) best = { s: s.c, a: a.c, cost };
    }
  return best === undefined ? o : { ...o, shift: best.s, alpha: best.a, "key-shift": best.s, "key-alpha": best.a };
}

/** R910: --focus (the picked row's edge, the unit and matrix highlights) and --key-on (the current tab) stand this far from Shift, Alpha and the error colour (worstApart). */
export const FOCUS_APART = 0.12;
/** R910: `from` itself, else its lightness moved (hue and saturation kept, the nearest step either way; steps()) to the first colour for which `ok` returns something; `n` counts the steps. */
function firstFit<V>(from: string, ok: (c: string) => V | undefined): { c: string; v: V; n: number } | undefined {
  let n = 0;
  for (const c of steps(from, 1)) {
    const v = ok(c);
    if (v !== undefined) return { c, v, n: Math.ceil(n / 2) };
    n++;
  }
  return undefined;
}
/**
 * R910: --focus and --key-on, set after the zebra's step (which holds --focus at 3:1 on --bg, --panel, --row-alt and --pick; 4.5:1 on the
 * first two in High contrast) from the final Shift, Alpha and error colours. The family's own value stays where it already stands
 * FOCUS_APART (worstApart) from all three. Else, as R154 finds --ring: from the family's ring, its ≈ colour, its own value, its Enter
 * and its muted colour, the lightness moves (hue and saturation kept: N62 is one hue, R153) to the nearest step that stands apart; the
 * source that needs the fewest steps wins, the earlier one on a tie. --key-on also keeps its label (the family's, else black or white)
 * at 4.5:1 (7:1 in High contrast) and 3:1 on --pick (a switch that is on, drawn in it on a picked row), and both stand 3:1 (4.5:1) on --bg and --panel. Plain keys is left alone: it draws no coloured layers.
 */
function withFocusOn(t: Palette, hc: boolean): Palette {
  const T = hc ? 4.5 : 3;
  const layers = getAll(t, ["key-shift", "key-alpha", "error"]);
  const fits = (c: string): boolean => layers.every((l) => worstApart(c, l) >= FOCUS_APART) && ["bg", "panel"].every((g) => cr(c, get(t, g)) >= T);
  const pick = <V>(own: string, ok: (c: string) => V | undefined): { c: string; v: V } => {
    let best: { c: string; v: V; n: number } | undefined;
    for (const from of [own, ...["ring", "approx", "focus", "key-enter", "muted"].map((r) => t[r])]) {
      const r = from === undefined ? undefined : firstFit(from, ok);
      if (r !== undefined && (best === undefined || r.n < best.n)) best = r;
      if (r !== undefined && r.n === 0) break;
    }
    if (best === undefined) throw new Error(`theme-gen: no --focus or --key-on near ${own} on ${get(t, "bg")}`);
    return best;
  };
  const focus = pick(get(t, "focus"), (c) => (fits(c) && ["row-alt", "pick"].every((g) => cr(c, get(t, g)) >= 3) ? c : undefined));
  const label = get(t, "on-key-on");
  const keyOn = pick(get(t, "key-on"), (c) => (fits(c) && cr(c, get(t, "pick")) >= 3 ? [label, lum(label) < 0.5 ? "#000000" : "#ffffff"].find((l) => cr(l, c) >= (hc ? 7 : 4.5)) : undefined));
  return { ...t, focus: focus.c, "key-on": keyOn.c, "on-key-on": keyOn.v };
}

/** R154: --ring (the entry field's outline at rest) stands this far (OKLab, cvd.ts) from --shift, --alpha and --error. */
export const RING_APART = 0.12;
const SEEN = [null, ...Object.values(CVD)];
/** Does `c` serve as --ring on `o`? 3:1 on the screen and the entry line (4.5:1 in High contrast); from Shift and Alpha for normal vision and the three deficiencies (R140's rule), from the error colour for normal vision. */
function ringOk(o: Palette, c: string, hc: boolean): boolean {
  if (!["bg", "panel"].every((b) => cr(c, get(o, b)) >= (hc ? 4.5 : 3))) return false;
  if (["shift", "alpha"].some((r) => Math.min(...SEEN.map((m) => apart(c, get(o, r), m))) < RING_APART)) return false;
  return apart(c, get(o, "error")) >= RING_APART;
}
/**
 * R154: the outline of the entry field at rest. The family's own --ring when it has one, else the first of its accents
 * that can serve; its lightness moves away from the screen (hue and saturation kept) until it meets ringOk. Set last,
 * from the final colours. A family whose accents none can serve is a bug in the family data.
 */
function withRing(t: Palette, hc: boolean): Palette {
  const sd = lightInk(t);
  for (const from of [t["ring"], t["approx"], t["focus"], t["key-enter"], t["muted"]]) {
    if (from === undefined) continue;
    for (const up of [sd, !sd]) {
      const c = moveUntil(from, up, (x) => ringOk(t, x, hc));
      if (ringOk(t, c, hc)) return { ...t, ring: c };
    }
  }
  throw new Error("theme-gen: no --ring for " + get(t, "bg"));
}

/**
 * R840 (owner, 2026-11-20): --sheet-edge, the 2 px edge of every window that pops up. It starts from the family's accent (`sheet-accent`,
 * else `edge`, where the data names one, else its Enter, as the family wrote it: Plain keys inverts the drawn Enter), its lightness moved
 * (hue and saturation kept) away from the screen until it stands 3:1 (4.5:1 in High contrast) from --bg and --panel and
 * LAYER_APART from --key-shift for normal vision and the three deficiencies: orange is Shift's, a frame in it would read as "Shift is on".
 * Set last, from the final colours.
 */
function withSheetEdge(t: Palette, hc: boolean, from: string): Palette {
  const sd = lightInk(t);
  const ok = (c: string): boolean =>
    ["bg", "panel"].every((b) => cr(c, get(t, b)) >= (hc ? 4.5 : 3)) && SEEN.every((m) => apart(c, get(t, "key-shift"), m) >= LAYER_APART[hc ? "high" : "normal"]);
  for (const up of [sd, !sd]) {
    const c = moveUntil(from, up, ok);
    if (ok(c)) return { ...t, "sheet-edge": c };
  }
  throw new Error("theme-gen: no --sheet-edge from " + from);
}

/** R872: Enter's fill stands at least this far (WCAG non-text) from the keypad's --panel, in every combination. */
export const ENTER_PANEL = 3;
/**
 * R872: the owner's two orange Enters sit nearer their Shift than LAYER_APART; each is held to its measured value, the worst of
 * normal vision and the three deficiencies rounded down: N62 Light's R842 values (R843), Solarized Light's #cb4b16 beside #765800
 * (owner, 2026-11-22). Every
 * other Enter keeps LAYER_APART from Shift, and every Enter from Alpha.
 */
export const ENTER_SHIFT_APART: Readonly<Record<string, { normal: number; high: number }>> = {
  "n62 light": { normal: 0.2685, high: 0.2245 },
  "solarized light": { normal: 0.0385, high: 0.026 },
};
/**
 * R872: N62 Light in High contrast cannot meet ENTER_PANEL with a 7:1 black label: its --panel #f0f9f9 needs a fill of luminance
 * 0.277 at most, the label one of 0.30 at least. Held to its measured 2.789 until the owner decides (decisions.md, "Needs the user").
 */
export const ENTER_PANEL_HIGH: Readonly<Record<string, number>> = { "n62 light": 2.785 };
/** The floors Enter meets in combination `c` (R872): from --panel, and (not Plain keys) apart from --key-shift and --key-alpha. */
export function enterFloors(c: Combo): { panel: number; shift: number; alpha: number } {
  const id = `${c.family} ${c.brightness}`;
  const k = c.high ? "high" : "normal";
  return { panel: (c.high ? ENTER_PANEL_HIGH[id] : undefined) ?? ENTER_PANEL, shift: ENTER_SHIFT_APART[id]?.[k] ?? LAYER_APART[k], alpha: LAYER_APART[k] };
}
/**
 * R872: Enter stands out. When its fill or label misses a floor of enterFloors (or the label its 4.5:1, 7:1 in High contrast),
 * the fill's lightness moves (hue and saturation kept, as withRing moves --ring), the nearest step first; at each step the family's
 * label is tried before that label at black or white. The first pair that meets every floor wins. None: the colours stay, and
 * checks() names the miss, so npm run themes refuses to write (Solarized Dark in High contrast moves: the blue High contrast
 * lightens for its label comes within 0.062 of Alpha, so it steps back toward the family's blue under a black label).
 */
function withEnter(t: Palette, c: Combo): Palette {
  const f = enterFloors(c);
  const ok = (fill: string, label: string): boolean =>
    cr(label, fill) >= (c.high ? 7 : 4.5) &&
    cr(fill, get(t, "panel")) >= f.panel &&
    (c.plain || (worstApart(fill, get(t, "key-shift")) >= f.shift && worstApart(fill, get(t, "key-alpha")) >= f.alpha));
  const label = get(t, "on-enter");
  if (ok(get(t, "key-enter"), label)) return t;
  const [h, s, l0] = rgb2hsl(get(t, "key-enter"));
  for (let i = 0; i <= 200; i++)
    for (const lab of [label, lum(label) < 0.5 ? "#000000" : "#ffffff"])
      for (const d of [-1, 1]) {
        const fill = hsl2hex([h, s, Math.min(1, Math.max(0, l0 + d * i * 0.005))]);
        if (ok(fill, lab)) return { ...t, "key-enter": fill, "on-enter": lab };
      }
  return t;
}

/** An OKLab triple as #rrggbb (Ottosson's inverse; a value outside sRGB is clamped per channel). */
function oklabHex([L, a, b]: number[]): string {
  const [l, m, s] = [
    (L as number) + 0.3963377774 * (a as number) + 0.2158037573 * (b as number),
    (L as number) - 0.1055613458 * (a as number) - 0.0638541728 * (b as number),
    (L as number) - 0.0894841775 * (a as number) - 1.291485548 * (b as number),
  ].map((v) => v ** 3) as [number, number, number];
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return rgb2hex(lin.map((v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055)));
}

/** R873: the round pad (Keypad.svelte .trackpad) stands this far from the keypad's --panel; --key-ctl, which it wore, sat 1.00 to 1.11 from it. */
export const KEY_DISC_APART = 1.25;
/** R873: the arrows on the round pad are --key-text at this opacity (Keypad.svelte .arrows); they keep 4.5:1 on --key-disc. */
export const PAD_ARROWS = 0.7;
/**
 * R873: Solarized's normal looks cannot keep the arrows at 4.5:1 on a pad 1.25:1 from their --panel (Dark: its light --key-text
 * at 70 % reaches 4.04 at the first step that stands 1.25 on #354a61; Light: 4.29 on #f4f0c2; on --key-ctl they stood 4.90 and
 * 4.79). They are held to their measured values, rounded down, until the owner decides (decisions.md, "Needs the user"); still
 * past the 3:1 of a graphic (WCAG 1.4.11). Their High contrast looks keep 4.5.
 */
export const PAD_ARROWS_HELD: Readonly<Record<string, number>> = { "solarized dark": 4.03, "solarized light": 4.28 };
/** The floor of the arrows on the round pad in combination `c` (R873). */
export const padArrowsFloor = (c: Combo): number => (c.high ? undefined : PAD_ARROWS_HELD[`${c.family} ${c.brightness}`]) ?? 4.5;
/**
 * R873 (owner, 2026-11-22, point 4): --key-disc, the round pad's fill: --key-ctl with its OKLCH lightness moved (hue and chroma
 * kept: OKLab a and b) away from the keypad's --panel, lighter in a dark combination and darker in a light one, until it stands
 * KEY_DISC_APART from it with the arrows still at 4.5:1 on it. Set last, from the final colours.
 */
function withKeyDisc(t: Palette, c: Combo, ctl = get(t, "key-ctl")): Palette {
  const panel = get(t, "panel");
  const dark = c.brightness === "dark";
  const ok = (x: string): boolean => cr(x, panel) >= KEY_DISC_APART && lum(x) > lum(panel) === dark && cr(mix(x, get(t, "key-text"), PAD_ARROWS), x) >= padArrowsFloor(c);
  const [L, a, b] = oklabOf(ctl) as [number, number, number];
  for (let i = 0; i <= 400; i++) {
    const x = oklabHex([L + (dark ? i : -i) * 0.0025, a, b]);
    if (ok(x)) return { ...t, "key-disc": x };
  }
  throw new Error(`theme-gen: no --key-disc for key-ctl ${get(t, "key-ctl")} on panel ${panel}`);
}

/** R156: the line under each key (Key shadows): black in a dark combination; in a light one black at 30 % over the final
 *  --bg, written as the opaque mix (N62 Light #8da1a0). R873 (owner, 2026-11-22, point 8): it stands KEY_EDGE_APART from the
 *  keypad's --panel; a dark --panel too near black for that (Black & White Dark, the dark High contrast ones) takes --panel
 *  mixed toward --text instead, the first share that reaches it (B&W Dark #2e3233). Set last, from the final colours. */
export const KEY_EDGE_LIGHT = 0.3;
export const KEY_EDGE_APART = 1.45;
function withKeyEdge(t: Palette, dark: boolean): Palette {
  const panel = get(t, "panel");
  if (!dark) return { ...t, "key-edge": mix(get(t, "bg"), "#000000", KEY_EDGE_LIGHT) };
  if (cr("#000000", panel) >= KEY_EDGE_APART) return { ...t, "key-edge": "#000000" };
  for (let k = 0.01; k <= 1; k += 0.01) {
    const c = mix(panel, get(t, "text"), k);
    if (cr(c, panel) >= KEY_EDGE_APART) return { ...t, "key-edge": c };
  }
  throw new Error(`theme-gen: no --key-edge on panel ${panel}`);
}

/** R157, R874: the faint N62 mark on an empty history (--mark-faint, drawn by History.svelte as a mask) is the hint's colour (--muted)
 *  mixed into the final --bg (sRGB, as mix()), at the smallest share, in steps of MARK_STEP, where it stands MARK_SEEN from --bg: lighter
 *  on a dark screen and darker on a light one, as the hint (owner, 2026-11-22, point 8). N62 Dark #1a3837, N62 Light #b3cfce. Never above
 *  MARK_MAX (R157). Set last, from the final colours. */
export const MARK_SEEN = 1.25;
export const MARK_MAX = 1.3;
const MARK_STEP = 0.005;
function withMarkFaint(t: Palette): Palette {
  const bg = get(t, "bg");
  const muted = get(t, "muted");
  for (let i = 1; i * MARK_STEP <= 1; i++) {
    const c = mix(bg, muted, i * MARK_STEP);
    if (cr(c, bg) >= MARK_SEEN) {
      if (cr(c, bg) > MARK_MAX) break;
      return { ...t, "mark-faint": c };
    }
  }
  throw new Error(`theme-gen: no --mark-faint between ${bg} and ${muted}`);
}

/**
 * R933 (owner, 2026-11-24, on the Fairphone): in these looks the keys that are not number keys sat almost on the keypad's
 * --panel (Keypad.svelte .pad; --key-op 1.02:1 from it, the digits 1.15 to 1.18). Each of the four other fills that stands
 * nearer --panel than --key-num's contrast to it less KEY_FILL_SLACK darkens ("a touch darker"; its OKLCH lightness, hue and
 * chroma kept, as withKeyDisc), the nearest step first, until it stands that far below --panel (Solarized Light's --key-nav, a
 * hair above --panel, crosses it; Black & White Light's Plain keys already stand so above it and stay). A key legend that falls below
 * its floor on the new fills moves as base() moves it (Black & White Light's teal Alpha); High contrast is not moved.
 */
export const KEY_FILL_LOOKS: readonly string[] = ["solarized dark", "solarized light", "bw light"];
export const KEY_FILL_SLACK = 0.05;
function withKeyFills(t: Palette): Palette {
  const panel = get(t, "panel");
  const min = cr(get(t, "key-num"), panel) - KEY_FILL_SLACK;
  const o: Palette = { ...t };
  const rest = KEYS.slice(1);
  for (const k of rest) {
    if (cr(get(t, k), panel) >= min) continue;
    const [L, a, b] = oklabOf(get(t, k)) as [number, number, number];
    for (let i = 1; i <= 400; i++) {
      const c = oklabHex([L - i * 0.0025, a, b]);
      if (lum(c) < lum(panel) && cr(c, panel) >= min) {
        o[k] = c;
        break;
      }
    }
  }
  const fills = getAll(o, rest);
  for (const [r, floor] of [["text", 4.5], ["shift", 4.5], ["alpha", 4.5], ["text-dead", 3]] as const) {
    const split = isSplit(t, r);
    const v = ensure(get(t, keyOf(r)), fills, floor, split ? lightKeyInk(t) : lightInk(t));
    o[keyOf(r)] = v;
    if (!split) o[r] = v;
  }
  return o;
}

export interface Combo {
  family: string;
  brightness: Brightness;
  high: boolean;
  plain: boolean;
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

/** The paths whose content differs from what the generator writes. */
export function outOfDate(): string[] {
  return [...expected()].filter(([p, content]) => !existsSync(p) || readFileSync(p, "utf8") !== content).map(([p]) => p);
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
