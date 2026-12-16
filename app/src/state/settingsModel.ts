// SPDX-License-Identifier: GPL-3.0-or-later
// The settings of the session: their shape, defaults and the migration of a stored record (docs/04 6.2).
// Split from session.svelte.ts (R969), which re-exports all of it; plain values, no runes.
import type { CalcSettings } from "../calc/port.ts";
import type { GroupSep } from "../render/home.ts";
import { DEFAULT_FMT_CYCLE, isFmtMode, normalizeCycle, type FmtMode } from "./fmtModes.ts";
import { defaultLook, validLook, type Look } from "../theme/look.ts";
import { isBarSlot, type BarSlot } from "../apps/registry.ts";

export type EntryMode = "textbook" | "line" | "rpn"; // R253: rpn is kept, no key reads it yet (R343)

/** Key vibration (off by default). Strength 0..100 %, duration in ms; the web build can only set the duration. */
export interface HapticsSettings {
  on: boolean;
  strength: number;
  ms: number;
  /** The optional key click at each press (A66), apart from the vibration: it sounds with the vibration off too. */
  click: boolean;
}
export const HAPTIC_MS_RANGE = { min: 5, max: 100 } as const;

/** The decimal mark (R57, docs/05 3.4): the point, or the comma (typed `{,}`, drawn `,`; `;` separates arguments). */
export type DecimalMark = "point" | "comma";
/** R40, Settings › Numbers › Uncertainty: the digits past a constant's σ are muted, and a tap on the row shows σ (`sigma`,
 *  the default) or nothing (`muted`); R884: `round`, the value drawn to σ's last digit, σ on tap. */
export type UncertaintyView = "sigma" | "muted" | "round";
/** R124, Settings › Numbers › Marks: marks in --muted, a ⚠ in colour, or that with its reason line (the default). */
export type MarkStyle = "muted" | "colour" | "reason";
export interface Settings extends CalcSettings {
  entry: EntryMode;
  decimalMark: DecimalMark;
  /** Notations the Format key (fmt) cycles through, in canonical order. */
  fmtCycle: FmtMode[];
  /** Decimals of the Fixed mode. */
  fixDecimals: number;
  uncertainty: UncertaintyView;
  marks: MarkStyle;
  groupSep: GroupSep; // R125, Settings › Numbers › Digit groups: the drawn groups' separator (Copy has none)
  haptics: HapticsSettings;
  /** Settings › Appearance (R50e): family, brightness, High contrast, Plain keys. */
  look: Look;
  /** R782: the bar's second place beside Home: CAS, or an app (a second tap on it chooses; views/StatusLine.svelte). */
  barSlot: BarSlot;
  /** R1039: the bar's `STD 12 ▾` is two buttons, the word (Mode on Format) and the number (the digits list, R977); off, the default, it is one button that opens Mode on Format. */
  chipSplit: boolean;
}
/** The stored settings' version (docs/04 6.2): 1 = no field (digits ≤ 15, formats std/sci/eng), 2 = digits ≤ 30, pfx, 3 = `look`
 *  (R50e), 4 = the decimal mark (R57), 5 = `barSlot` (R782), 6 = `look.findFull`, `look.hand`, `uncertainty: "round"` (R966), 7 = `barSlot: "units"` (R1008), 8 = `chipSplit` (R1039). An
 *  added field or accepted value raises it (settingsShape.test.ts), and DATA_VERSION with it (storage.ts SETTINGS_SINCE, R94). */
export const SETTINGS_SCHEMA = 8;
/** Most significant digits the setting allows (docs/04 2.5). */
export const MAX_DIGITS = 30;
export const defaultSettings: Settings = {
  digits: 12,
  angle: "rad",
  format: "std",
  entry: "textbook",
  decimalMark: "point",
  fmtCycle: [...DEFAULT_FMT_CYCLE],
  fixDecimals: 4,
  uncertainty: "sigma",
  marks: "reason",
  groupSep: "thin", // R125
  haptics: { on: false, strength: 50, ms: 15, click: false },
  look: defaultLook(),
  barSlot: "cas",
  chipSplit: false,
};

export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(n)));
export const clampDigits = (n: number): number => Math.min(MAX_DIGITS, Math.max(1, Math.round(n)));

type Choice = "angle" | "format" | "entry" | "decimalMark" | "uncertainty" | "marks" | "groupSep";
/** The values migrateSettings keeps for each field of a fixed set (R966: settingsShape.test.ts pins them per schema; an
 *  added value is a shape change, docs/04 6.2). R40, R884 uncertainty; R124 marks; R125 groupSep; R253 entry. */
export const SETTING_CHOICES: { readonly [K in Choice]: readonly Settings[K][] } = {
  angle: ["rad", "deg"], format: ["std", "sci", "eng", "pfx"], entry: ["textbook", "line", "rpn"], decimalMark: ["point", "comma"],
  uncertainty: ["sigma", "muted", "round"], marks: ["muted", "colour", "reason"], groupSep: ["thin", "apos", "comma"],
};

/** The haptics settings from a stored or merged record: a missing number is the default's, the rest is clamped. */
export function hapticsOf(h: Partial<HapticsSettings>): HapticsSettings {
  const d = defaultSettings.haptics;
  return {
    on: h.on === true,
    strength: clamp(typeof h.strength === "number" ? h.strength : d.strength, 0, 100),
    ms: clamp(typeof h.ms === "number" ? h.ms : d.ms, HAPTIC_MS_RANGE.min, HAPTIC_MS_RANGE.max),
    click: h.click === true,
  };
}

/**
 * The settings from what was stored (docs/04 6.2): field by field, so a wrong or missing field keeps its default.
 * `schema` absent is version 1 (digits ≤ 15, formats std/sci/eng); version 2 allows digits ≤ 30 and `pfx`; version 3
 * adds `look`, version 4 `decimalMark`. Every older value stays valid and a missing mark is the point, so the
 * migration only has to write the data back with the new schema. A newer schema (a downgrade) is `newer`, never
 * `migrated`: what this version knows is read, and the record is not written over (R94).
 * `firstLook` is the look of a start with nothing stored (Android: Dark; High contrast when the system asks for it).
 */
export function migrateSettings(saved: unknown, firstLook: Look = defaultSettings.look): { settings: Settings; migrated: boolean; newer: boolean } {
  const s = structuredClone(defaultSettings);
  s.look = { ...firstLook };
  const x = (saved && typeof saved === "object" ? saved : {}) as Partial<Record<keyof Settings | "schema", unknown>>;
  // The stored value when it is one of SETTING_CHOICES's; anything else keeps the default (R884: one rule for these fields).
  for (const k of Object.keys(SETTING_CHOICES) as Choice[]) if ((SETTING_CHOICES[k] as readonly unknown[]).includes(x[k])) (s as Record<Choice, unknown>)[k] = x[k];
  if (typeof x["digits"] === "number" && Number.isFinite(x["digits"])) s.digits = clampDigits(x["digits"]);
  if (Array.isArray(x["fmtCycle"])) s.fmtCycle = normalizeCycle(x["fmtCycle"].filter(isFmtMode));
  if (typeof x["fixDecimals"] === "number" && Number.isFinite(x["fixDecimals"])) s.fixDecimals = clamp(x["fixDecimals"], 0, 12);
  s.haptics = hapticsOf((x["haptics"] ?? {}) as Partial<HapticsSettings>); // (no record, or one from before A66: the defaults, click off)
  s.look = validLook(x["look"], firstLook);
  if (isBarSlot(x["barSlot"])) s.barSlot = x["barSlot"]; // R782: an id this build does not know (an older or newer build) is CAS
  s.chipSplit = x["chipSplit"] === true; // R1039: a record without it reads false
  const newer = typeof x["schema"] === "number" && x["schema"] > SETTINGS_SCHEMA;
  return { settings: s, migrated: !newer && x["schema"] !== SETTINGS_SCHEMA, newer };
}

/** The look of a first start: Dark in the Android app, System in the PWA; High contrast when the phone asks for more (R50e). */
export function firstLook(): Look {
  const w = globalThis as { Capacitor?: { isNativePlatform?: () => boolean }; matchMedia?: (q: string) => { matches: boolean } };
  return defaultLook(w.Capacitor?.isNativePlatform?.() === true, w.matchMedia?.("(prefers-contrast: more)").matches === true);
}
