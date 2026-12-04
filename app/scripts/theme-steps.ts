// SPDX-License-Identifier: GPL-3.0-or-later
// The theme generator's later steps (R961, split from theme-gen.ts): --pick, --sel, the zebra row, the layers held apart, the
// focus and ring colours, the sheet edge, Enter, the round pad, the key line, the faint mark and the key fills. theme() in
// theme-gen.ts applies them in its order; each takes a palette and returns a new one.
import { apart, CVD, oklabOf } from "./cvd.ts";
import { cr, ensure, get, getAll, hsl2hex, isSplit, keyOf, KEYS, legend, lightInk, lightKeyInk, lum, mix, moveUntil, rgb2hex, rgb2hsl, SCREEN, type Combo } from "./theme-colour.ts";
import type { Palette } from "./theme-families.ts";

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
export function withPick(t: Palette, hc: boolean): Palette {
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
export function withSel(t: Palette, hc: boolean): Palette {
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
export function withRowAlt(t: Palette, hc: boolean): Palette {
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
/**
 * R140: Shift and Alpha stay this far apart (OKLab, scripts/cvd.ts) for protanopia, deuteranopia and tritanopia, and ⚠
 * this far from Shift for normal vision. High contrast puts all four at 7:1 on the same keys, which squeezes them into
 * a narrow band: N62 Light's Shift and Alpha reach 0.105 there at best (a darker Shift needs #5c2800, which then
 * crowds ⚠), so its floors are lower.
 */
export const LAYER_APART = { normal: 0.12, high: 0.1 } as const;
export const WARN_APART = { normal: 0.08, high: 0.06 } as const;

/**
 * R140: if Shift and Alpha come closer than LAYER_APART for any of the three colour-vision deficiencies, Shift moves away
 * from the keys until they do not; the same for ⚠ against Shift. Plain keys draws Shift and Alpha in the text colour on
 * purpose and is left alone.
 */
export function withLayersApart(t: Palette, high: boolean, id: string): Palette {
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
export const worstApart = (a: string, b: string): number => Math.min(...SEEN.map((m) => apart(a, b, m)));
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
export function withFocusOn(t: Palette, hc: boolean): Palette {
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
export function withRing(t: Palette, hc: boolean): Palette {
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
export function withSheetEdge(t: Palette, hc: boolean, from: string): Palette {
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
export function withEnter(t: Palette, c: Combo): Palette {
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
export function withKeyDisc(t: Palette, c: Combo, ctl = get(t, "key-ctl")): Palette {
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
export function withKeyEdge(t: Palette, dark: boolean): Palette {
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
export function withMarkFaint(t: Palette): Palette {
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
export function withKeyFills(t: Palette): Palette {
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
