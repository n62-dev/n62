// SPDX-License-Identifier: GPL-3.0-or-later
// The app library. Only names live here; each app's code is a separate chunk loaded on first use, so the
// start-up bundle does not grow with the number of apps.
import type { MessageKey } from "../i18n/index.ts";
import { instantiate, type AppHost, type AppId, type Glyph, type LoadedApp } from "./types.ts";

export type { Glyph };

export interface AppEntry {
  readonly id: AppId;
  readonly name: MessageKey;
  /** R782: the name on the bar's slot-2 pill, at most 4 letters (Func, Solv; an i18n key like `name`). */
  readonly short: MessageKey;
  readonly glyph: Glyph;
  load(host: AppHost): Promise<LoadedApp>;
}

/** Home, CAS and Units have no app entry; their glyphs stand beside the apps' so all places are in one table. Home's icon is the
 *  house (R856) and Units' a small ruler (R1040), both drawn by views/glyphIcons.ts on the bar and in the Apps sheet. R1008: Units
 *  is a place as CAS is (a View, not an AppId). */
export const HOME_GLYPHS: Readonly<Record<"home" | "cas" | "units", Glyph>> = { home: { icon: "home" }, cas: { text: "∫" }, units: { icon: "units" } };
/** The places that are no app: Home, CAS and Units (R1008), each a session View. */
export type HomePlace = keyof typeof HOME_GLYPHS;
export const isHomePlace = (p: string): p is HomePlace => p === "home" || p === "cas" || p === "units";

export const APPS: readonly AppEntry[] = [
  { id: "function", name: "app.function", short: "app.function.short", glyph: { text: "ƒ" }, load: async (h) => instantiate((await import("./function/index.ts")).default, h) },
  { id: "solve", name: "app.solve", short: "app.solve.short", glyph: { text: "x=?" }, load: async (h) => instantiate((await import("./solve/index.ts")).default, h) },
];

export const isAppId = (v: unknown): v is AppId => APPS.some((a) => a.id === v);
/** R782: what the bar's second place may hold: CAS, an app of the registry, or Units (R1008). */
export type BarSlot = "cas" | AppId | "units";
export const isBarSlot = (v: unknown): v is BarSlot => v === "cas" || v === "units" || isAppId(v);
export const appEntry = (id: AppId): AppEntry => APPS.find((a) => a.id === id) as AppEntry;
/** The glyph of a place: Home, CAS, Units or an app. */
export const placeGlyph = (place: AppId | HomePlace): Glyph => (isHomePlace(place) ? HOME_GLYPHS[place] : appEntry(place).glyph);
