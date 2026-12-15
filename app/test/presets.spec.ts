// SPDX-License-Identifier: GPL-3.0-or-later
// R88: two presets applied through the model, then a reload: the settings and the free keys of the last one survive, and
// the model reads its record back with the last one active. The model is part of the Mode sheet's chunk; the test
// imports that module from the dev server (the app's own instance) and gives it window.n62's session and keys, so
// the start chunk carries no hook for it.
import { expect, test } from "@playwright/test";
import { entryValue, keptStart, open, relaunch, tap, tapCounts, waitKeptLine, waitStored } from "./helpers.ts";

/** The Mode sheet's module on the dev server: its presetsFor gives the page's model (one per page). */
const MODE_SHEET = "/src/views/modeSheet.ts";
type ModeSheet = typeof import("../src/views/modeSheet.ts");

test("the settings and free keys of the last preset applied survive a reload", async ({ page }) => {
  await open(page);
  await page.evaluate(async (path) => {
    const { session, userKeys } = window.n62;
    const presets = await ((await import(/* @vite-ignore */ path)) as ModeSheet).presetsFor(session, userKeys);
    session.setAngle("deg");
    session.setFormat("eng");
    session.setDigits(4);
    session.setDecimalMark("comma");
    userKeys.set("u1", "primary", { label: "sinh", action: { insert: "\\sinh\\left(#0\\right)" } });
    const lab = presets.capture("Lab");
    session.setAngle("rad");
    session.setFormat("sci");
    session.setDigits(6);
    session.setDecimalMark("point");
    userKeys.reset();
    userKeys.set("u2", "primary", { label: "mol", action: { type: "mol" } });
    const chem = presets.capture("Chemistry");
    await presets.apply(chem);
    await presets.apply(lab);
    await presets.apply(chem);
  }, MODE_SHEET);
  await expect(page.locator('[data-key="u2"] .main')).toHaveText("mol");
  // the store writes are asynchronous, the counters wait 1 s
  await waitStored<{ presets: number }>(page, "taps", (t) => t.presets, 3);
  await waitStored<{ presets: { id: number; name: string }[]; active: number }>(page, "presets", (r) => r.presets.find((p) => p.id === r.active)?.name, "Chemistry");
  await waitStored<{ format: string; digits: number }>(page, "settings", (s) => [s.format, s.digits], ["sci", 6]);
  await waitStored<{ u1?: unknown; u2?: { primary?: { label: string } } }>(page, "userKeys", (k) => [k.u1 ?? null, k.u2?.primary?.label], [null, "mol"]);
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined);
  await page.evaluate(() => window.n62.entry.ready);
  const switched = (await tapCounts(page)).presets; // the counter's chunk is in (R990)
  const after = await page.evaluate(async (path) => {
    const presets = await ((await import(/* @vite-ignore */ path)) as ModeSheet).presetsFor(window.n62.session, window.n62.userKeys);
    const s = window.n62.session.settings;
    return {
      settings: { angle: s.angle, format: s.format, digits: s.digits, decimalMark: s.decimalMark },
      u1: window.n62.userKeys.labelOf("u1", "primary") ?? null,
      u2: window.n62.userKeys.labelOf("u2", "primary") ?? null,
      names: presets.list.map((p) => p.name),
      active: presets.list.find((p) => p.id === presets.active)?.name,
      modified: presets.modified,
    };
  }, MODE_SHEET);
  expect(after).toEqual({
    settings: { angle: "rad", format: "sci", digits: 6, decimalMark: "point" },
    u1: null,
    u2: "mol",
    names: ["Lab", "Chemistry"],
    active: "Chemistry",
    modified: false,
  });
  expect(switched).toBe(3);
  await expect(page.locator('[data-key="u2"] .main')).toHaveText("mol");
});

// R123 (vr-10): a name typed under "Preset name" holds the entry line for a while; the half-typed line it set aside is
// the one kept (R34). A kill fires no pagehide, so a hide is followed by a fresh page on the same store (persist.spec.ts).
type Page = import("@playwright/test").Page;
/** `kept`: on a hide, the line the store must then hold (without it: a short time for a wrong write to land). A return
 *  writes nothing and is not waited for. */
async function hidden(page: Page, yes: boolean, kept?: string): Promise<void> {
  await page.evaluate((yes) => {
    Object.defineProperty(document, "hidden", { value: yes, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: yes ? "hidden" : "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, yes);
  if (!yes) return;
  if (kept !== undefined) await waitKeptLine(page, kept); // the store write is asynchronous (and slow on a loaded host)
  else await page.waitForTimeout(300);
}
/** Mode › Presets › Save (row 1 while there are none), then a name typed on a hardware keyboard. */
async function startNaming(page: Page, name: string): Promise<void> {
  await tap(page, ["@mode", "d1", "d1"]);
  await expect(page.getByTestId("entry-label")).toHaveText("Preset name");
  await page.keyboard.type(name);
  expect(await entryValue(page)).toBe(name);
}

test("a hide while a preset is being named keeps the half-typed line, not the name (R123)", async ({ page }) => {
  await open(page);
  await tap(page, ["d2", "add", "d3"]);
  expect(await entryValue(page)).toBe("2+3");
  await startNaming(page, "lab");
  await hidden(page, true, "2+3");
  const next = await relaunch(page, "engine=fake");
  await expect.poll(() => entryValue(next)).toBe("2+3");
  await keptStart(async () => {
    await page.reload(); // a reload's pagehide flush keeps the same line
    await page.waitForFunction(() => window.n62 !== undefined);
    await page.evaluate(() => window.n62.entry.ready);
    return page;
  });
  await expect.poll(() => entryValue(page)).toBe("2+3");
});

test("C while naming clears the name only: the line comes back after the prompt and its kept copy stays (R123)", async ({ page }) => {
  await open(page);
  await tap(page, ["d2", "add", "d3"]);
  await hidden(page, true, "2+3"); // the line is kept
  await hidden(page, false);
  await tap(page, ["@mode", "d1", "d1"]);
  await expect(page.getByTestId("entry-label")).toHaveText("Preset name");
  await tap(page, ["vars", "math"]); // a return drops the focus: the name by keys (a, b: Alpha is locked in lower case, R776)
  expect(await entryValue(page)).toBe("ab");
  await tap(page, ["alpha", "shift", "esc"]); // C (the Alpha lock off first: under it Esc is the alpha layer's)
  expect(await entryValue(page)).toBe("");
  await expect(page.getByTestId("entry-label")).toHaveText("Preset name");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("entry-label")).toHaveCount(0);
  expect(await entryValue(page)).toBe("2+3");
  const next = await relaunch(page, "engine=fake"); // a kill with no hide since: the kept line is still the one stored
  await expect.poll(() => entryValue(next)).toBe("2+3");
});

// R990f1: tapCounts reads the stored counts however late the store answers, not the new counter's zeros.
test("tapCounts waits for the stored counts of a slow store", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const c = await window.n62.session.taps.load();
    await c?.ready;
    c?.tap("presets");
    await c?.flush();
  });
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      const r = get.call(this, key);
      if (key === "taps" && this.transaction.mode === "readonly")
        Object.defineProperty(r, "onsuccess", { set: (fn: (e: Event) => void) => r.addEventListener("success", (e) => setTimeout(() => fn.call(r, e), 3000)) });
      return r;
    };
  });
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined);
  expect((await tapCounts(page)).presets).toBe(1);
});
