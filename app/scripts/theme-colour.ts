// SPDX-License-Identifier: GPL-3.0-or-later
// The theme generator's colour toolbox (R961, split from theme-gen.ts): sRGB maths, WCAG 2 contrast, the lightness moves,
// the roles with a key twin and the legend helper. Both theme-gen.ts and theme-steps.ts build on it; it imports neither.
import type { Palette } from "./theme-families.ts";

export const KEYS = ["key-num", "key-op", "key-fn", "key-ctl", "key-nav"] as const;
export type Brightness = "dark" | "light";

// --- colour maths (sRGB, WCAG 2 contrast) -------------------------------------------------------
const hex2rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const rgb2hex = (c: number[]): string => "#" + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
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
export function mix(a: string, b: string, t: number): string {
  const p = hex2rgb(a);
  const q = hex2rgb(b);
  return rgb2hex(p.map((v, i) => v + ((q[i] as number) - v) * t));
}
export function rgb2hsl(h: string): [number, number, number] {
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
export function hsl2hex([h, s, l]: [number, number, number]): string {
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
export function desat(h: string, k: number): string {
  const [hh, s, l] = rgb2hsl(h);
  return hsl2hex([hh, s * k, l]);
}
/** Move fg's lightness away from the backgrounds (hue and saturation kept) until it reaches min on all of them. */
export function ensure(fg: string, bgs: string[], min: number, dark: boolean): string {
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
export const get = (t: Palette, role: string): string => {
  const v = t[role];
  if (v === undefined) throw new Error(`theme-gen: no --${role}`);
  return v;
};
export const getAll = (t: Palette, roles: readonly string[]): string[] => roles.map((r) => get(t, r));

// --- the roles with a key twin (R150) ----------------------------------------------------------
/**
 * Legends on the keys and legends on the screen can need different colours (R150's Teal, taken out in R153: near-black on the teal screen, light on
 * its near-black keys). These five roles may have a twin `key-<role>` for the keys; a family that gives none has the twin
 * equal to the role, and then the role is checked against the keys and the screen together, as before R150.
 */
export const TWINS = ["text", "muted", "text-dead", "shift", "alpha"] as const;
export const keyOf = (r: string): string => `key-${r}`;
/** Does role `r` have its own colour on the keys? */
export const isSplit = (t: Palette, r: string): boolean => t[keyOf(r)] !== undefined && t[keyOf(r)] !== t[r];
/** Is the text on the screen lighter than the screen (a dark theme)? Decides which way the screen's colours move. */
export const lightInk = (t: Palette): boolean => lum(get(t, "text")) > lum(get(t, "bg"));
/** The same for the legends on the keys. */
export const lightKeyInk = (t: Palette): boolean => lum(get(t, "key-text")) > lum(get(t, "key-num"));
/**
 * Sets role `r` and its key twin in `o` from `from`: the role against the screen's grounds `scr` (and the keys' `keys` too
 * when it has no twin of its own), the twin against `keys`; `sd` and `kd` say which way each moves (true: lighter).
 */
export function legend(o: Palette, from: Palette, r: string, scr: readonly string[], keys: readonly string[], min: number, sd: boolean, kd: boolean): void {
  const split = isSplit(from, r);
  o[r] = ensure(get(from, r), getAll(o, split ? scr : [...scr, ...keys]), min, sd);
  o[keyOf(r)] = split ? ensure(get(from, keyOf(r)), getAll(o, keys), min, kd) : get(o, r);
}
export const SCREEN = ["bg", "panel", "pick", "chip-bg"];

/** `fg`'s lightness moved away from the backgrounds (hue and saturation kept, so every floor it meets only improves) until `ok` holds; fg itself when it already does or never does. */
export function moveUntil(fg: string, dark: boolean, ok: (c: string) => boolean): string {
  if (ok(fg)) return fg;
  const [h, s, l0] = rgb2hsl(fg);
  for (let i = 1; i <= 200; i++) {
    const c = hsl2hex([h, s, dark ? Math.min(1, l0 + i * 0.005) : Math.max(0, l0 - i * 0.005)]);
    if (ok(c)) return c;
  }
  return fg;
}

export interface Combo {
  family: string;
  brightness: Brightness;
  high: boolean;
  plain: boolean;
}
