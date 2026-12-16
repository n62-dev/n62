// SPDX-License-Identifier: GPL-3.0-or-later
// R966: the stored settings' shape is pinned per SETTINGS_SCHEMA (docs/04 6.2). An added field or an added accepted value
// is a shape change: an older build of the same schema would read the record, drop what it does not know and write it
// back (kvSet refuses only a newer stamp). So a shape change raises the schema, and with it DATA_VERSION (SETTINGS_SINCE).
import { describe, expect, it } from "vitest";
import { APPS } from "../apps/registry.ts";
import { FakeCalc } from "../calc/fake.ts";
import { BRIGHTNESS, FAMILY_IDS, RETIRED_FAMILIES } from "../theme/look.ts";
import { SETTING_RULES } from "./backup.ts";
import { fakeKv } from "./fakeKv.ts";
import { FMT_MODES, NOTATION_MODES } from "./fmtModes.ts";
import { defaultSettings, migrateSettings, Session, SETTING_CHOICES, SETTINGS_SCHEMA, type Settings } from "./session.svelte.ts";

/** A field's accepted values: a list (read as is, anything else is the default), a whole range (clamped), a list whose
 *  members are each kept (fmtCycle), or nested fields. */
type Rule = readonly unknown[] | { whole: readonly [number, number] } | { each: readonly unknown[] } | { fields: Readonly<Record<string, Rule>> };
const BOOL = [true, false] as const;

/** Schema 8 (R1039): schema 7 with `chipSplit` (the bar's chip as two buttons). Schema 7 (R1008): schema 6 with `barSlot: "units"` (Units, the place). Schema 6 (R966): schema 5's `barSlot` (R782) and the three fields that came after it without a bump: `look.findFull`
 *  (R932), `look.hand` (R781), `uncertainty: "round"` (R884). Add the next schema's shape here, never edit an old one. */
const SHAPES: Readonly<Record<number, Readonly<Record<string, Rule>>>> = {
  6: {
    digits: { whole: [1, 30] },
    angle: ["rad", "deg"],
    format: ["std", "sci", "eng", "pfx"],
    entry: ["textbook", "line", "rpn"],
    decimalMark: ["point", "comma"],
    fmtCycle: { each: ["std", "sci", "eng", "pfx", "fix"] },
    fixDecimals: { whole: [0, 12] },
    uncertainty: ["sigma", "muted", "round"],
    marks: ["muted", "colour", "reason"],
    groupSep: ["thin", "apos", "comma"],
    haptics: { fields: { on: BOOL, strength: { whole: [0, 100] }, ms: { whole: [5, 100] }, click: BOOL } },
    look: {
      fields: {
        family: ["n62", "bw", "solarized"],
        brightness: ["system", "light", "dark"],
        contrast: BOOL,
        plain: BOOL,
        shadow: BOOL,
        pops: BOOL,
        findFull: BOOL,
        hand: ["right", "left"],
      },
    },
    barSlot: ["cas", "function", "solve"],
  },
  7: {
    digits: { whole: [1, 30] },
    angle: ["rad", "deg"],
    format: ["std", "sci", "eng", "pfx"],
    entry: ["textbook", "line", "rpn"],
    decimalMark: ["point", "comma"],
    fmtCycle: { each: ["std", "sci", "eng", "pfx", "fix"] },
    fixDecimals: { whole: [0, 12] },
    uncertainty: ["sigma", "muted", "round"],
    marks: ["muted", "colour", "reason"],
    groupSep: ["thin", "apos", "comma"],
    haptics: { fields: { on: BOOL, strength: { whole: [0, 100] }, ms: { whole: [5, 100] }, click: BOOL } },
    look: {
      fields: {
        family: ["n62", "bw", "solarized"],
        brightness: ["system", "light", "dark"],
        contrast: BOOL,
        plain: BOOL,
        shadow: BOOL,
        pops: BOOL,
        findFull: BOOL,
        hand: ["right", "left"],
      },
    },
    barSlot: ["cas", "function", "solve", "units"],
  },
  8: {
    digits: { whole: [1, 30] },
    angle: ["rad", "deg"],
    format: ["std", "sci", "eng", "pfx"],
    entry: ["textbook", "line", "rpn"],
    decimalMark: ["point", "comma"],
    fmtCycle: { each: ["std", "sci", "eng", "pfx", "fix"] },
    fixDecimals: { whole: [0, 12] },
    uncertainty: ["sigma", "muted", "round"],
    marks: ["muted", "colour", "reason"],
    groupSep: ["thin", "apos", "comma"],
    haptics: { fields: { on: BOOL, strength: { whole: [0, 100] }, ms: { whole: [5, 100] }, click: BOOL } },
    look: {
      fields: {
        family: ["n62", "bw", "solarized"],
        brightness: ["system", "light", "dark"],
        contrast: BOOL,
        plain: BOOL,
        shadow: BOOL,
        pops: BOOL,
        findFull: BOOL,
        hand: ["right", "left"],
      },
    },
    barSlot: ["cas", "function", "solve", "units"],
    chipSplit: BOOL,
  },
};
const shape = (): Readonly<Record<string, Rule>> => {
  const s = SHAPES[SETTINGS_SCHEMA];
  if (!s) throw new Error(`no shape pinned for settings schema ${SETTINGS_SCHEMA}: pin it in SHAPES`);
  return s;
};
const isList = (r: Rule): r is readonly unknown[] => Array.isArray(r);

/** Every value any list here or in the code names, and a few that none does: what a list rule is probed with. */
const POOL: readonly unknown[] = [
  ...new Set<unknown>([
    ...Object.values(SHAPES).flatMap((sh) => Object.values(sh).flatMap((r) => (isList(r) ? r : "fields" in r ? Object.values(r.fields).filter(isList).flat() : []))),
    ...Object.values(SETTING_CHOICES).flat(),
    ...FMT_MODES,
    ...FAMILY_IDS,
    ...BRIGHTNESS,
    ...RETIRED_FAMILIES,
    ...APPS.map((a) => a.id),
    ...[true, false, 0, 1, null, "", "nope", "home", "grad", "left ", "sigma2"],
  ]),
];

/** The value migrateSettings reads at `path` from a current-schema record holding only `v` there. */
function read(path: readonly [string] | readonly [string, string], v: unknown): unknown {
  const [top, sub] = path;
  const rec = { schema: SETTINGS_SCHEMA, [top]: sub === undefined ? v : { [sub]: v } };
  const got = migrateSettings(rec).settings[top as keyof Settings];
  return sub === undefined ? got : (got as unknown as Record<string, unknown>)[sub];
}
const sorted = (xs: readonly unknown[]): string[] => xs.map((x) => JSON.stringify(x)).sort();

describe("the settings' shape is pinned for the current schema (R966)", () => {
  it("SETTINGS_SCHEMA has a pinned shape", () => {
    expect(SHAPES[SETTINGS_SCHEMA], `settings schema ${SETTINGS_SCHEMA}`).toBeDefined();
  });
  it("defaultSettings has exactly the pinned fields, `look` and `haptics` field by field", () => {
    const sh = shape();
    expect(Object.keys(defaultSettings).sort()).toEqual(Object.keys(sh).sort());
    for (const k of ["look", "haptics"] as const) {
      const r = sh[k];
      expect(r && "fields" in r ? Object.keys(r.fields).sort() : r, k).toEqual(Object.keys(defaultSettings[k]).sort());
    }
    expect(Object.keys(migrateSettings({}).settings).sort()).toEqual(Object.keys(sh).sort());
  });
  it("each field accepts exactly its pinned values, as migrateSettings reads them", () => {
    const check = (path: readonly [string] | readonly [string, string], r: Rule): void => {
      const at = path.join(".");
      if (isList(r)) {
        expect(sorted(POOL.filter((v) => Object.is(read(path, v), v))), at).toEqual(sorted(r));
      } else if ("whole" in r) {
        const [lo, hi] = r.whole;
        expect([read(path, lo), read(path, hi), read(path, lo - 1), read(path, hi + 1)], at).toEqual([lo, hi, lo, hi]);
      } else if ("each" in r) {
        const kept = POOL.filter((m) => (read(path, [m]) as unknown[]).length === 1 && (read(path, [m]) as unknown[])[0] === m);
        expect(sorted(kept), at).toEqual(sorted(r.each));
        expect(read(path, r.each), at).toEqual(r.each);
      } else for (const [k, sub] of Object.entries(r.fields)) check([path[0], k], sub);
    };
    for (const [k, r] of Object.entries(shape())) check([k], r);
  });
  it("the lists the code reads from are the pinned ones (a value added there is a shape change)", () => {
    const sh = shape();
    for (const [k, vs] of Object.entries(SETTING_CHOICES)) expect(vs, k).toEqual(sh[k]);
    const look = sh["look"] as { fields: Record<string, Rule> };
    expect(FAMILY_IDS).toEqual(look.fields["family"]);
    expect(BRIGHTNESS).toEqual(look.fields["brightness"]);
    expect(NOTATION_MODES).toEqual((sh["fmtCycle"] as { each: unknown[] }).each);
    expect(["cas", ...APPS.map((a) => a.id), "units"]).toEqual(sh["barSlot"]);
  });
  it("a backup's settings check accepts the same values (state/backup.ts SETTING_RULES)", () => {
    for (const [k, r] of Object.entries(shape())) {
      const ok = SETTING_RULES[k];
      expect(ok, k).toBeDefined();
      if (!ok) continue;
      if (isList(r)) expect(sorted(POOL.filter((v) => ok(v))), k).toEqual(sorted(r));
      else if ("whole" in r) expect([ok(r.whole[0]), ok(r.whole[1]), ok(r.whole[0] - 1), ok(r.whole[1] + 1)], k).toEqual([true, true, false, false]);
    }
  });
});

/** Every field away from its default: a migration that dropped one would show. */
const FULL: Settings = {
  digits: 20,
  angle: "deg",
  format: "eng",
  entry: "rpn",
  decimalMark: "comma",
  fmtCycle: ["sci", "pfx", "fix"],
  fixDecimals: 7,
  uncertainty: "round",
  marks: "colour",
  groupSep: "apos",
  haptics: { on: true, strength: 80, ms: 30, click: true },
  look: { family: "solarized", brightness: "light", contrast: true, plain: true, shadow: false, pops: false, findFull: true, hand: "left" },
  barSlot: "solve",
  chipSplit: true,
};

describe("schema 5 → 6 (R966)", () => {
  it("the test record differs from the defaults in every field", () => {
    for (const k of Object.keys(defaultSettings) as (keyof Settings)[]) {
      const d = defaultSettings[k];
      if (k === "look" || k === "haptics") for (const [f, v] of Object.entries(d)) expect((FULL[k] as unknown as Record<string, unknown>)[f], `${k}.${f}`).not.toEqual(v);
      else expect(FULL[k], k).not.toEqual(d);
    }
  });
  it("a schema-5 record migrates to 6 with every field kept, and is written back as the current schema (R1039: 8)", async () => {
    expect(SETTINGS_SCHEMA).toBe(8);
    const old = { schema: 5, ...structuredClone(FULL) };
    expect(migrateSettings(old)).toEqual({ settings: FULL, migrated: true, newer: false });
    const kv = fakeKv([["settings", old]]);
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    expect(s.settings).toEqual(FULL);
    expect(kv.data.get("settings")).toEqual({ schema: SETTINGS_SCHEMA, ...FULL });
  });
});

describe("control: a newer schema's record is read and never written back (R94)", () => {
  it("every field this build knows is read; the record stays as stored after a change and a save", async () => {
    const newer = { schema: SETTINGS_SCHEMA + 1, ...structuredClone(FULL), look: { ...FULL.look, later: 1 }, later: { kept: true } };
    expect(migrateSettings(newer)).toEqual({ settings: FULL, migrated: false, newer: true });
    const kv = fakeKv([["settings", structuredClone(newer)]]);
    const s = new Session(new FakeCalc(), kv);
    await s.restoreSettings();
    expect(s.settings).toEqual(FULL);
    s.setDigits(9);
    s.save();
    expect(kv.data.get("settings")).toEqual(newer);
  });
});

describe("schema 7 → 8 (R1039)", () => {
  it("a stored record without `chipSplit` reads false (the bar's chip is one button) and is written back with the schema", () => {
    const old = { schema: 7, ...structuredClone({ ...FULL, chipSplit: undefined }) };
    const r = migrateSettings(old);
    expect([r.settings.chipSplit, r.migrated, r.newer]).toEqual([false, true, false]);
    expect(defaultSettings.chipSplit).toBe(false);
    expect(migrateSettings({ schema: SETTINGS_SCHEMA, chipSplit: true }).settings.chipSplit).toBe(true);
  });
});
