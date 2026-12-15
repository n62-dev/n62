// SPDX-License-Identifier: GPL-3.0-or-later
// Settings schemas (docs/04 6.2): 2 = digits up to 30 and the PFX format, 3 = the look (R50e), 4 = the decimal mark
// (R57), with field-by-field validation of old data.
import { describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { defaultSettings, migrateSettings, MAX_DIGITS, Session, SETTINGS_SCHEMA } from "./session.svelte.ts";
import { t } from "../i18n/index.ts";
import { decimalFromRational } from "../engine/rational.ts";
import { renderNumeric } from "./displayMode.ts";
import { setFmtMode } from "./modeSets.ts";
import { fakeKv } from "./fakeKv.ts";


describe("migrateSettings", () => {
  it("version 1 (no schema field) is kept as it was and marked as migrated", () => {
    const v1 = { digits: 15, angle: "deg", format: "sci", entry: "line", fmtCycle: ["std", "eng"], fixDecimals: 6, haptics: { on: true, strength: 80, ms: 20 } };
    const { settings, migrated } = migrateSettings(v1);
    expect(migrated).toBe(true);
    expect(settings).toMatchObject({ digits: 15, angle: "deg", format: "sci", entry: "line", fixDecimals: 6, haptics: { on: true, strength: 80, ms: 20 } });
    expect(settings.fmtCycle).toEqual(["std", "eng"]);
  });
  it("version 2 allows digits up to 30 and the pfx format, and keeps the point as the decimal mark", () => {
    const { settings, migrated } = migrateSettings({ schema: 2, digits: 30, format: "pfx" });
    expect(migrated).toBe(true);
    expect(settings).toMatchObject({ digits: 30, format: "pfx", decimalMark: "point" });
  });
  it("the current version holds the decimal mark and needs no migration", () => {
    const { settings, migrated } = migrateSettings({ schema: SETTINGS_SCHEMA, digits: 30, format: "pfx", decimalMark: "comma" });
    expect(SETTINGS_SCHEMA).toBe(8); // R966: findFull, hand, round; R1008: barSlot "units"; R1039: chipSplit
    expect(settings.decimalMark).toBe("comma");
    expect(migrated).toBe(false);
    expect(settings.digits).toBe(30);
    expect(settings.format).toBe("pfx");
  });
  it("every earlier schema, stored with or without a mark, reads as the point unless it holds a valid mark", () => {
    for (const schema of [undefined, 1, 2, 3]) expect(migrateSettings({ schema, digits: 9 }).settings.decimalMark).toBe("point");
    for (const bad of ["dot", 1, null, true]) expect(migrateSettings({ schema: SETTINGS_SCHEMA, decimalMark: bad }).settings.decimalMark).toBe("point");
    expect(migrateSettings({ decimalMark: "comma" }).settings.decimalMark).toBe("comma");
  });
  it("digits are clamped to 1…30 and rounded", () => {
    expect(migrateSettings({ digits: 99 }).settings.digits).toBe(MAX_DIGITS);
    expect(migrateSettings({ digits: 0 }).settings.digits).toBe(1);
    expect(migrateSettings({ digits: 7.6 }).settings.digits).toBe(8);
  });
  it("the Entry setting keeps rpn (R253); another value is the default", () => {
    expect(migrateSettings({ entry: "rpn" }).settings.entry).toBe("rpn");
    expect(migrateSettings({ entry: "nope" }).settings.entry).toBe(defaultSettings.entry);
  });
  it("a wrong field keeps its default and does not spoil the others", () => {
    const { settings } = migrateSettings({ digits: "20", angle: "grad", format: "hex", entry: 3, fmtCycle: "std", fixDecimals: NaN, haptics: 5, schema: 2 });
    expect(settings).toEqual(defaultSettings);
    expect(migrateSettings({ digits: 20, angle: "grad" }).settings).toMatchObject({ digits: 20, angle: defaultSettings.angle });
  });
  it("a haptics record from before the key click (A66) loads with the click off; a stored click is kept, anything else is off", () => {
    expect(migrateSettings({ haptics: { on: true, strength: 80, ms: 20 }, schema: 4 }).settings.haptics).toEqual({ on: true, strength: 80, ms: 20, click: false });
    expect(migrateSettings({ schema: 4 }).settings.haptics.click).toBe(false);
    expect(migrateSettings({ haptics: { on: false, strength: 50, ms: 15, click: true } }).settings.haptics.click).toBe(true);
    expect(migrateSettings({ haptics: { on: true, click: "yes" } }).settings.haptics.click).toBe(false);
    expect(defaultSettings.haptics.click).toBe(false);
  });
  it("nothing stored, or something that is not an object, gives the defaults", () => {
    for (const bad of [undefined, null, 7, "x", []]) expect(migrateSettings(bad).settings).toEqual(defaultSettings);
  });
  it("R125: the digit-group separator is the thin space by default; the apostrophe and the comma are kept, anything else is the default", () => {
    expect(defaultSettings.groupSep).toBe("thin");
    expect(migrateSettings({ schema: SETTINGS_SCHEMA, digits: 9 }).settings.groupSep).toBe("thin");
    for (const g of ["thin", "apos", "comma"] as const) expect(migrateSettings({ schema: SETTINGS_SCHEMA, groupSep: g }).settings.groupSep).toBe(g);
    for (const bad of ["'", ",", "space", "", 1, null]) expect(migrateSettings({ schema: SETTINGS_SCHEMA, groupSep: bad }).settings.groupSep).toBe("thin");
  });
  it("R884: Uncertainty keeps Rounded to σ and Muted digits across a reload; anything else is the default", () => {
    for (const u of ["sigma", "muted", "round"] as const) expect(migrateSettings({ schema: SETTINGS_SCHEMA, uncertainty: u }).settings.uncertainty).toBe(u);
    for (const bad of ["concise", "", 1, null]) expect(migrateSettings({ schema: SETTINGS_SCHEMA, uncertainty: bad }).settings.uncertainty).toBe("sigma");
  });
  it("R125: the display context carries the separator; a stored comma under the decimal comma draws as the thin space", () => {
    const session = new Session(new FakeCalc(), fakeKv());
    const drawn = (): string | undefined => renderNumeric({ value: { re: decimalFromRational(123456789n, 100n), im: decimalFromRational(0n, 1n) } }, "std", session.displayContext(), true)?.latex;
    expect(session.displayContext().groupSep).toBe("thin");
    expect(drawn()).toBe("1\\,234\\,567.89");
    session.settings.groupSep = "comma";
    expect(drawn()).toBe("1{,}234{,}567.89");
    session.setDecimalMark("comma");
    expect(drawn()).toBe("1\\,234\\,567{,}89");
    expect(session.settings.groupSep).toBe("comma"); // nothing stored silently
  });
  it("R124: the mark style is ⚠ + reason by default; Muted and ⚠ coloured are kept, anything else is the default", () => {
    expect(defaultSettings.marks).toBe("reason");
    expect(migrateSettings({ schema: SETTINGS_SCHEMA, digits: 9 }).settings.marks).toBe("reason");
    for (const m of ["muted", "colour", "reason"] as const) expect(migrateSettings({ schema: SETTINGS_SCHEMA, marks: m }).settings.marks).toBe(m);
    for (const bad of ["color", "", 1, null]) expect(migrateSettings({ schema: SETTINGS_SCHEMA, marks: bad }).settings.marks).toBe("reason");
  });
  it("unknown Format key modes are dropped from the cycle, pfx is kept", () => {
    expect(migrateSettings({ fmtCycle: ["std", "bogus", "pfx"] }).settings.fmtCycle).toEqual(["std", "pfx"]);
  });
});

describe("R932: Find opens full screen (look.findFull)", () => {
  it("reads false on a fresh profile and on a stored look without it, with no migration step", async () => {
    expect(defaultSettings.look.findFull).toBe(false);
    const fresh = new Session(new FakeCalc(), fakeKv());
    await fresh.restoreSettings();
    expect(fresh.settings.look.findFull).toBe(false);
    const kv = fakeKv();
    kv.data.set("settings", { schema: SETTINGS_SCHEMA, look: { family: "bw", brightness: "light", contrast: false, plain: false, shadow: true, pops: true, findFull: false } });
    const old = new Session(new FakeCalc(), kv);
    await old.restoreSettings();
    expect(old.settings.look.findFull).toBe(false);
    expect(migrateSettings({ schema: SETTINGS_SCHEMA, look: { family: "bw" } }).migrated).toBe(false);
  });
  it("set to true, it is stored and survives a reload", async () => {
    const kv = fakeKv();
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    s.settings.look = { ...s.settings.look, findFull: true };
    s.save();
    expect((kv.data.get("settings") as { look: { findFull: unknown } }).look.findFull).toBe(true);
    const again = new Session(new FakeCalc(), kv);
    await again.restoreSettings();
    expect(again.settings.look.findFull).toBe(true);
  });
});

describe("the look (R50e, schema 3)", () => {
  const first = { family: "n62", brightness: "dark", contrast: true, plain: false, shadow: true, pops: true, findFull: false, hand: "right" } as const;
  it("every schema before 3 gets the first-start look and is marked as migrated", () => {
    for (const old of [{ digits: 9 }, { schema: 2, digits: 9 }]) {
      const { settings, migrated } = migrateSettings(old, first);
      expect(migrated).toBe(true);
      expect(settings.digits).toBe(9);
      expect(settings.look).toEqual(first);
    }
  });
  it("a stored look wins over the first-start look, field by field", () => {
    const stored = { schema: 3, look: { family: "solarized", brightness: "light", contrast: false, plain: true, shadow: false, pops: false, findFull: false, hand: "right" } };
    const { settings, migrated } = migrateSettings(stored, first);
    expect(migrated).toBe(true); // schema 3 → 4 (R57) keeps the look
    expect(settings.look).toEqual(stored.look);
    expect(migrateSettings({ schema: 3, look: { family: "bogus", brightness: 4, contrast: "yes", plain: true } }, first).settings.look).toEqual({ ...first, plain: true });
    expect(migrateSettings({ schema: 3, look: 7 }, first).settings.look).toEqual(first);
  });
  it("migrating from schema 1, 2 or 3 to 4 keeps a stored look and gives the point as the decimal mark (R57)", () => {
    const look = { family: "bw", brightness: "light", contrast: true, plain: true, shadow: true, pops: true, findFull: false, hand: "right" };
    for (const schema of [undefined, 2, 3]) {
      const { settings, migrated } = migrateSettings({ ...(schema === undefined ? {} : { schema }), digits: 9, look }, first);
      expect(migrated).toBe(true);
      expect(settings).toMatchObject({ digits: 9, look, decimalMark: "point" });
    }
  });
  it("the defaults are N62, System, High contrast and Plain keys off, Key shadows on", () => {
    expect(defaultSettings.look).toEqual({ family: "n62", brightness: "system", contrast: false, plain: false, shadow: true, pops: true, findFull: false, hand: "right" });
  });
  it("restoring tells the page the look it read", async () => {
    const kv = fakeKv();
    kv.data.set("settings", { schema: 3, look: { family: "bw", brightness: "light", contrast: false, plain: false } });
    const s = new Session(new FakeCalc(), kv);
    const seen: unknown[] = [];
    s.onLook = (l) => seen.push(l);
    await s.restoreSettings();
    expect(seen).toEqual([{ family: "bw", brightness: "light", contrast: false, plain: false, shadow: true, pops: true, findFull: false, hand: "right" }]); // R156: a look stored before Key shadows has them on
  });
  it("a start with nothing stored writes its look, so a later start does not ask the phone again", async () => {
    const kv = fakeKv();
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    expect((kv.data.get("settings") as { schema: number; look: unknown }).schema).toBe(SETTINGS_SCHEMA);
    expect((kv.data.get("settings") as { look: unknown }).look).toEqual(defaultSettings.look);
  });
});

describe("a record from a newer settings schema (R94)", () => {
  const newer = { schema: SETTINGS_SCHEMA + 1, digits: 9, angle: "deg", decimalMark: "comma", future: { kept: true } };
  it("is not marked as migrated, and says it is newer", () => {
    const { settings, migrated, newer: isNewer } = migrateSettings(newer);
    expect(migrated).toBe(false);
    expect(isNewer).toBe(true);
    expect(settings).toMatchObject({ digits: 9, angle: "deg", decimalMark: "comma" });
    expect(migrateSettings({ schema: SETTINGS_SCHEMA }).newer).toBe(false);
    expect(migrateSettings({ schema: "9" }).newer).toBe(false);
  });
  it("restore applies what it knows and writes nothing: the record and its unknown field stay, after changes too", async () => {
    const kv = fakeKv();
    kv.data.set("settings", structuredClone(newer));
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    expect(s.settings).toMatchObject({ digits: 9, angle: "deg", decimalMark: "comma" });
    s.setDigits(20);
    s.setDecimalMark("point");
    s.save();
    expect(s.settings.digits).toBe(20); // kept in memory for the session
    expect(kv.data.get("settings")).toEqual(newer);
  });
  it("says once, as a note in both views, that changes are not kept", async () => {
    const kv = fakeKv();
    kv.data.set("settings", structuredClone(newer));
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    await s.restoreSettings();
    const notes = (xs: { status: string; text: string }[]): string[] => xs.filter((i) => i.status === "note").map((i) => i.text);
    expect(notes(s.home)).toEqual([t("settings.newer")]);
    expect(notes(s.cas)).toEqual([t("settings.newer")]);
  });
  it("an older schema still migrates and is written back, with no note", async () => {
    const kv = fakeKv();
    kv.data.set("settings", { schema: SETTINGS_SCHEMA - 1, digits: 9, future: 1 });
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    expect(kv.data.get("settings")).toMatchObject({ schema: SETTINGS_SCHEMA, digits: 9, decimalMark: "point" });
    expect(s.home.some((i) => i.status === "note")).toBe(false);
    s.setDigits(11);
    expect(kv.data.get("settings")).toMatchObject({ digits: 11 });
  });
});

describe("Session settings", () => {
  it("restoring version-1 settings writes them back as the current schema, with the point", async () => {
    const kv = fakeKv();
    kv.data.set("settings", { digits: 10, angle: "rad", format: "eng", entry: "textbook", fmtCycle: ["std"], fixDecimals: 4, haptics: { on: false, strength: 50, ms: 15 } });
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    expect(s.settings.digits).toBe(10);
    expect(s.settings.format).toBe("eng");
    expect((kv.data.get("settings") as { schema: number }).schema).toBe(SETTINGS_SCHEMA);
    expect(s.settings.decimalMark).toBe("point");
    expect(s.decimalComma).toBe(false);
  });
  it("the decimal mark is set, kept and restored", async () => {
    const kv = fakeKv();
    const s = new Session(new FakeCalc(), kv);
    s.setDecimalMark("comma");
    expect(s.decimalComma).toBe(true);
    expect(kv.data.get("settings")).toMatchObject({ schema: SETTINGS_SCHEMA, decimalMark: "comma" });
    const again = new Session(new FakeCalc(), kv);
    await again.restoreSettings();
    expect(again.settings.decimalMark).toBe("comma");
    expect(again.displayContext().decimalComma).toBe(true);
  });
  it("the digits setting takes 30 and nothing above", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.setDigits(30);
    expect(s.settings.digits).toBe(30);
    s.setDigits(31);
    expect(s.settings.digits).toBe(30);
  });
  it("pfx can be the number format and sits in the Format key cycle", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.setFormat("pfx");
    expect(s.settings.format).toBe("pfx");
    setFmtMode(s, "pfx", true);
    expect(s.settings.fmtCycle).toContain("pfx");
  });
});
