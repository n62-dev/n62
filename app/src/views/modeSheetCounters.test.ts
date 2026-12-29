// SPDX-License-Identifier: GPL-3.0-or-later
// Settings › Counters as rows of the one sheet (docs/05 3.4): export, Results mode, the Angle chip and the reset that asks once.
// Split from modeSheet.test.ts (R969): the Counters blocks moved whole.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClipActions } from "../clipboard/actions.svelte.ts";
import { FakeCalc } from "../calc/fake.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { Session } from "../state/session.svelte.ts";
import { UserKeys } from "../keyboard/userKeys.svelte.ts";
import { settingsSections } from "./modeSheet.ts";
import { lastPicks } from "./picks.ts";
import { Sheet } from "./sheet.svelte.ts";

let session: Session;
/** The Settings root (R927, App.svelte openSettings), then its row numbered `n` (1 Mode, 2 on the sections; none: the root). */
const settings = (n?: number): Sheet => {
  const s = new Sheet("settings", "Settings", () => settingsSections(session), { remember: false });
  if (n !== undefined) s.pickNumber(n);
  return s;
};
const at = (s: Sheet, id: string) => s.level.items.findIndex((r) => r.id === id);
const byId = (s: Sheet, id: string) => s.level.items.find((r) => r.id === id);

beforeEach(() => {
  lastPicks.clear();
  session = new Session(new FakeCalc(), fakeKv());
});

describe("Settings › Counters › Removal tests shows in developer builds only (R1111)", () => {
  afterEach(() => void vi.unstubAllEnvs());
  const ids = async () => {
    await session.taps.load();
    return settings(5).level.items.map((x) => x.id);
  };

  it("a release build has no such row; the other counters stay", async () => {
    vi.stubEnv("DEV", false);
    expect(await ids()).toEqual(["presses", "taps", "presets", "since", "reset"]);
  });

  it("the dev server keeps the row", async () => {
    expect(await ids()).toEqual(["presses", "taps", "presets", "uses", "since", "reset"]);
  });

  it("a developer APK (build.sh --dev, --test, --measure) keeps the row", async () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("VITE_DEV_BUILD", "1");
    expect(await ids()).toContain("uses");
  });
});

describe("Settings › Counters › Export the counts (R127)", () => {
  it("is a row before Reset only where the app gives the file port; it saves the counts as they stand", async () => {
    await session.taps.load(); // (R320: the counter is a lazy chunk)
    expect(settings(5).level.items.map((x) => x.id)).toEqual(["presses", "taps", "presets", "uses", "since", "reset"]);
    const saved: string[] = [];
    const userKeys = new UserKeys(fakeKv());
    const clip = { saveCounts: async (counts: unknown) => void saved.push(JSON.stringify(counts)) } as unknown as ClipActions;
    const s = new Sheet("settings", "Settings", () => settingsSections(session, { userKeys, data: (run) => void run(clip) }), { remember: false });
    s.pickNumber(7); // Counters (Your keys and Data come first)
    expect(s.level.items.map((x) => x.id)).toEqual(["presses", "taps", "presets", "uses", "since", "export", "reset"]);
    session.taps.press("d7:primary");
    const picked = s.activate(at(s, "export"));
    if (picked.kind === "run") picked.item.run?.();
    expect(saved).toHaveLength(1);
    expect(JSON.parse(saved[0] ?? "")).toMatchObject({ presses: 1, keys: { "d7:primary": 1 } });
  });
});

describe("Settings › Counters › Results mode (R53, R283: the handle is gone)", () => {
  it("has no row for the handle, and a handle count stored earlier stays in the folds total", async () => {
    session = new Session(new FakeCalc(), fakeKv([["uses", { counts: { "fold.handle": 5, "fold.swipe": 2 }, since: "2026-11-01" }]]));
    const c = await session.uses();
    await c.ready;
    const s = settings(5);
    expect(byId(s, "uses")?.value).toBe("7 folds");
    s.level.highlight = at(s, "uses");
    expect(s.enter()).toEqual({ kind: "stay" }); // R722: Removal tests › Results mode
    expect(s.level.items.map((x) => x.id)).toEqual(["results", "bar", "mistaps"]);
    s.level.highlight = at(s, "results");
    expect(s.enter()).toEqual({ kind: "stay" });
    expect(s.level.items.map((x) => x.id)).toEqual(["swipe", "tap", "pick", "actions", "since", "reset"]); // R724: ⌄'s folds
    expect(byId(s, "swipe")?.value).toBe("2");
    c.count("fold.swipe");
    c.count("fold.tap");
    expect(byId(s, "tap")?.value).toBe("1");
    expect(c.folds).toBe(9);
  });
});

describe("Settings › Counters › Removal tests › Angle chip (R722)", () => {
  it("shows the angle chip's taps and undos under their own key; they leave the results mode's counts and since alone", async () => {
    const kv = fakeKv();
    session = new Session(new FakeCalc(), kv);
    const bar = await session.uses("bar-uses");
    bar.countTap("bar.angle", 1_000);
    bar.countTap("bar.angle", 2_500);
    const results = await session.uses();
    await results.ready;
    expect(results.state).toEqual({ counts: {}, since: "" }); // P16's 14 days do not start on an angle tap
    const s = settings(5);
    s.level.highlight = at(s, "uses");
    s.enter();
    expect(byId(s, "bar")?.value).toBe("1 of 2 undone");
    s.level.highlight = at(s, "bar");
    expect(s.enter()).toEqual({ kind: "stay" });
    expect(s.level.items.map((x) => x.id)).toEqual(["angle", "undo", "since", "reset"]);
    expect([byId(s, "angle")?.value, byId(s, "undo")?.value]).toEqual(["2", "1"]);
    expect(byId(s, "since")?.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    s.activate(at(s, "reset")); // R857: the first pick arms
    await session.uses("bar-uses");
    expect(byId(s, "angle")?.value).toBe("2");
    const reset = s.activate(at(s, "reset"));
    if (reset.kind === "run") reset.item.run?.();
    await session.uses("bar-uses");
    expect(byId(s, "angle")?.value).toBe("0");
    expect(results.state.since).toBe(""); // the angle chip's Reset is its own
  });
});

describe("Settings › Counters: the three resets ask once (R857)", () => {
  it("Counters, Results mode and Angle chip carry confirm, its note the counts' since; the label turns to its armed text", async () => {
    session = new Session(new FakeCalc(), fakeKv([["uses", { counts: { "fold.swipe": 2 }, since: "2026-11-01" }]]));
    await session.taps.load();
    await (await session.uses()).ready;
    await (await session.uses("bar-uses")).ready;
    session.taps.press(); // (a count starts the since)
    const s = settings(5);
    const counters = byId(s, "reset");
    expect(counters?.confirm?.label).toBe("Reset the counter?");
    expect(counters?.confirm?.note).toMatch(/^Clears the counts since \d{4}-\d\d-\d\d\. Tap again\.$/);
    s.activate(at(s, "uses"));
    s.activate(at(s, "results"));
    expect(byId(s, "reset")?.confirm?.note).toBe("Clears the counts since 2026-11-01. Tap again.");
    s.activate(at(s, "reset"));
    expect(s.armed).toBe("reset");
    expect(byId(s, "swipe")?.value).toBe("2");
    s.back(); // a level change disarms: the Angle chip's reset (the same id) is not armed
    expect(s.armed).toBe(null);
    s.activate(at(s, "bar"));
    expect(byId(s, "reset")?.confirm?.note).toBe("Clears the counts. Tap again."); // nothing counted yet: no since
  });
});
