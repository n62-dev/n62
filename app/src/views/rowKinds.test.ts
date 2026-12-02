// SPDX-License-Identifier: GPL-3.0-or-later
// R877: a row with a ✓ (`selected`) and no `kind` is drawn as a pick in a list (menuitemradio). A switch or a box that forgot its
// `kind` would silently become one, so this walks Settings (Mode, Appearance, Numbers, Key vibration, Your keys, Data, Counters,
// Help) and checks every ticked row: one that toggles itself (a `keep` row whose run flips its own tick) has a `kind`; the radio
// lists, where one row is the current one, are named here, and a list not named that holds a ticked row without a `kind` fails.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuItem } from "../apps/types.ts";
import { FakeCalc } from "../calc/fake.ts";
import { UserKeys } from "../keyboard/userKeys.svelte.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { Session } from "../state/session.svelte.ts";
import { rowRole } from "./sheetFit.ts";
import { settingsSections } from "./modeSheet.ts";
import { lastPicks } from "./picks.ts";

/** The levels that are lists of one current choice (a ✓ moves; one is on), by their path of row ids, `*` for any one id. */
const RADIO_LISTS: readonly string[] = [
  "mode/digits", // Digits' values
  "mode/preset", // the presets (the active one)
  "appearance/theme", // the theme list
  "keys/*:*", // a key's slot: its places (Home, CAS, Apps, Menu, Mode, Settings)
];
const matches = (path: string, pattern: string): boolean => new RegExp(`^${pattern.replace(/\*/g, "[^/]*").replace(/\//g, "\\/")}$`).test(path);

/** Every level of the tree under `items` with its path and rows. */
function levels(items: readonly MenuItem[], path = "", depth = 0): { path: string; items: readonly MenuItem[] }[] {
  const out = [{ path, items }];
  if (depth > 4) return out;
  for (const it of items) {
    const sub = it.submenu;
    if (sub && typeof sub.text !== "string" && sub.grid === undefined) out.push(...levels(sub.items, path === "" ? it.id : `${path}/${it.id}`, depth + 1));
  }
  return out;
}

const findFetch = vi.fn(async () => new Response("[]"));
let all: { path: string; items: readonly MenuItem[] }[];
beforeAll(async () => {
  // (the walk reads Your units' level, which starts its load: Find's index is fetched; an empty one answers, so no read is left failing when the file ends)
  vi.stubGlobal("fetch", findFetch);
  await import("../entry/hwkeys.ts"); // (Help's desktop-keys level starts this import; awaited here, so none is left running when the file ends)
});
afterAll(async () => {
  // (the load reads the stored units first, then fetches: wait for that fetch, so it is answered by the stub and not left for the real one)
  await vi.waitFor(() => expect(findFetch).toHaveBeenCalled(), { timeout: 3000 }).catch(() => undefined);
  await new Promise((r) => setTimeout(r, 20));
  vi.unstubAllGlobals();
});
beforeEach(() => {
  lastPicks.clear();
  const session = new Session(new FakeCalc(), fakeKv());
  all = levels(settingsSections(session, { userKeys: new UserKeys(fakeKv()), data: () => undefined, tips: () => undefined }));
});

describe("a ticked row's kind (R877)", () => {
  it("walks Settings, Your keys and Data", () => {
    const paths = all.map((l) => l.path);
    for (const p of ["appearance", "numbers/fmtCycle", "numbers/word", "vibration", "keys", "data", "counters"]) expect(paths, p).toContain(p);
  });
  it("every ticked row that is in no named radio list has a kind, and one with a kind is kept and runs", () => {
    for (const { path, items } of all) {
      const radio = RADIO_LISTS.some((p) => matches(path, p));
      for (const it of items) {
        if (it.selected === undefined) continue;
        if (radio) {
          expect(it.kind, `${path}/${it.id} is in a radio list`).toBeUndefined();
          expect(rowRole(it), `${path}/${it.id}`).toBe("menuitemradio");
        } else {
          expect(it.kind, `${path}/${it.id}: a ticked row outside the named radio lists needs a kind (switch or box)`).toBeDefined();
          expect(it.keep, `${path}/${it.id}`).toBe(true);
          expect(it.run, `${path}/${it.id}`).toBeDefined();
          expect(rowRole(it), `${path}/${it.id}`).toBe("menuitemcheckbox");
        }
      }
    }
  });
  it("each named radio list exists and has a ticked row", () => {
    for (const p of RADIO_LISTS) {
      const found = all.filter((l) => matches(l.path, p));
      if (p === "mode/preset") continue; // the presets load from the store: no list in a bare session
      expect(found.length, p).toBeGreaterThan(0);
      if (p.startsWith("keys/")) continue; // a bare slot holds nothing: no place is ticked
      expect(found.some((l) => l.items.some((i) => i.selected === true)), p).toBe(true);
    }
  });
});
