// SPDX-License-Identifier: GPL-3.0-or-later
// R782: the bar's second place (`Settings.barSlot`): "cas" or an app's id, stored (from schema 5, data version 6), checked in a
// backup, and a stored id this build's registry does not know (an older or newer build) loads as CAS.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPS } from "../apps/registry.ts";
import { FakeCalc } from "../calc/fake.ts";
import { hasMessage, t } from "../i18n/index.ts";
import { checkBackup, SETTING_RULES, VALIDATORS } from "./backup.ts";
import { fakeIndexedDb } from "./fakeIdb.ts";
import { restoreParts } from "./restore.ts";
import { defaultSettings, migrateSettings, Session, SETTINGS_SCHEMA } from "./session.svelte.ts";
import { DATA_VERSION, idbKv, SETTINGS_SINCE } from "./storage.ts";

describe("Settings.barSlot holds Units (R1008)", () => {
  it("is kept, checked in a backup, and came with schema 7 (data version 10; R1039's schema 8 is the next)", () => {
    expect(migrateSettings({ schema: SETTINGS_SCHEMA, barSlot: "units" }).settings.barSlot).toBe("units");
    expect(SETTING_RULES["barSlot"]?.("units")).toBe(true);
    expect(VALIDATORS["settings"]?.({ schema: SETTINGS_SCHEMA, ...migrateSettings({ barSlot: "units" }).settings })).toBe(true);
    expect(SETTINGS_SCHEMA).toBeGreaterThanOrEqual(7); // (R1039's schema 8 has the next)
    expect(SETTINGS_SINCE[7]).toBe(10);
    expect(DATA_VERSION).toBeGreaterThanOrEqual(10);
    expect(migrateSettings({ schema: 6, barSlot: "units" })).toMatchObject({ migrated: true, newer: false, settings: { barSlot: "units" } });
  });
});

describe("Settings.barSlot (R782)", () => {
  it("defaults to CAS, and a stored app id is kept", () => {
    expect(defaultSettings.barSlot).toBe("cas");
    expect(migrateSettings({ schema: SETTINGS_SCHEMA }).settings.barSlot).toBe("cas");
    for (const a of APPS) expect(migrateSettings({ schema: SETTINGS_SCHEMA, barSlot: a.id }).settings.barSlot).toBe(a.id);
  });
  it("a stored id the registry does not know loads as CAS (an older or newer build), and so does a non-string", () => {
    for (const bad of ["nosuchapp", "", "home", 5, null, true, {}]) expect(migrateSettings({ schema: SETTINGS_SCHEMA, barSlot: bad }).settings.barSlot, String(bad)).toBe("cas");
  });
  it("came with schema 5 (data version 6; R966's schema 6 has the next), and a record without it is migrated (written back)", () => {
    expect(SETTINGS_SCHEMA).toBeGreaterThanOrEqual(6);
    expect(SETTINGS_SINCE[5]).toBe(6);
    expect(SETTINGS_SINCE[6]).toBe(7); // (R966's step; G394's 8 holds no settings schema)
    expect(DATA_VERSION).toBeGreaterThanOrEqual(7);
    expect(migrateSettings({ schema: 4, barSlot: "solve" })).toMatchObject({ migrated: true, newer: false });
  });
  it("a backup's settings part checks it: CAS or a known app", () => {
    for (const ok of ["cas", ...APPS.map((a) => a.id)]) expect(SETTING_RULES["barSlot"]?.(ok), ok).toBe(true);
    for (const bad of ["nosuchapp", "home", 3, null]) expect(SETTING_RULES["barSlot"]?.(bad), String(bad)).toBe(false);
    expect(VALIDATORS["settings"]?.({ schema: SETTINGS_SCHEMA, ...migrateSettings({ barSlot: "solve" }).settings })).toBe(true);
    expect(VALIDATORS["settings"]?.({ schema: SETTINGS_SCHEMA, barSlot: "nosuchapp" })).toBe(false);
  });
  it("every app has a short name of at most 4 letters (the bar's pill)", () => {
    for (const a of APPS) {
      expect(hasMessage(a.short), a.id).toBe(true);
      expect(t(a.short).length, a.id).toBeLessThanOrEqual(4);
      expect(t(a.short).length, a.id).toBeGreaterThan(0);
    }
    expect(APPS.map((a) => t(a.short))).toEqual(["Func", "Solv"]);
  });
});

describe("a backup restore keeps the slot (R782)", () => {
  beforeEach(() => {
    const idb = fakeIndexedDb();
    idb.stores.set("kv", new Map());
    vi.stubGlobal("indexedDB", idb.factory);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a backup made with slot 2 = Solve, restored over a start on CAS: the session reads \"solve\"", async () => {
    const before = new Session(new FakeCalc(), idbKv);
    await before.restoreSettings();
    expect(before.settings.barSlot).toBe("cas"); // reset to CAS
    const file = { "n62-backup": 1, dataVersion: DATA_VERSION, made: "2026-11-21T00:00:00.000Z", parts: { settings: { "@n62": DATA_VERSION, value: { schema: SETTINGS_SCHEMA, ...migrateSettings({ barSlot: "solve" }).settings } } } };
    const r = checkBackup(new TextEncoder().encode(JSON.stringify(file)));
    if (!r.ok) throw new Error(`refused: ${r.message}`);
    await restoreParts({ settings: r.parts["settings"] }, 1);
    const after = new Session(new FakeCalc(), idbKv);
    await after.restoreSettings();
    expect(after.settings.barSlot).toBe("solve");
  });
});
