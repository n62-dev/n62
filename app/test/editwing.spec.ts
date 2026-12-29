// SPDX-License-Identifier: GPL-3.0-or-later
// R15c2: the R3 cluster's editing wing (Undo | Redo, Copy | Paste, Esc's jobs; since R146 ⇤ ⇥ on Shift + Undo and
// Redo), Store from the last result and the round pad's hub (decisions.md "R15c"
// points 1–5, "R15c Store"). Expected values are derived (what the keys must type).
import { expect, test } from "@playwright/test";
import { drag, entryValue, open, recordVibrations, sheetKey, tap, touch, vibrations } from "./helpers.ts";

test("⇤ and ⇥ (Shift + Undo, Shift + Redo) go to the line's ends", async ({ page }) => {
  await open(page);
  await tap(page, ["d1", "d2", "d3", "shift", "undo", "d9"]);
  expect(await entryValue(page)).toBe("9123");
  await tap(page, ["left", "shift", "redo", "d5"]);
  expect(await entryValue(page)).toBe("91235");
  // from inside a fraction too: ⇤ leaves the box for the start of the line (a digit there gains a ×, R985)
  await tap(page, ["bksp", "bksp", "bksp", "bksp", "bksp"]);
  await tap(page, ["d1", "d2", "div", "d3", "d4", "shift", "undo", "d7"]);
  expect(await entryValue(page)).toBe("7\\times\\frac{12}{34}");
});

test("Undo, then Redo: one press each (R146)", async ({ page }) => {
  await open(page);
  await tap(page, ["d1", "add", "d2", "mul", "d3"]);
  await tap(page, ["undo"]);
  expect(await entryValue(page)).toBe("1+2\\times");
  await tap(page, ["undo"]);
  expect(await entryValue(page)).toBe("1+2");
  await tap(page, ["redo"]);
  expect(await entryValue(page)).toBe("1+2\\times");
  await tap(page, ["redo"]);
  expect(await entryValue(page)).toBe("1+2\\times3");
  // a template comes back whole
  await tap(page, ["div", "d4", "undo"]);
  expect(await entryValue(page)).toBe("1+2\\times\\frac{3}{\\placeholder{}}");
  await tap(page, ["redo"]);
  expect(await entryValue(page)).toBe("1+2\\times\\frac34"); // MathLive's short form of \\frac{3}{4}
  await expect(page.locator('[data-key="redo"] .main')).toHaveText("Redo");
});

test("⇤ ⇥, Undo and Redo are dead in a view without an entry line (Plot)", async ({ page }) => {
  await recordVibrations(page);
  await open(page);
  await page.evaluate(() => window.n62.session.setHaptics({ on: true }));
  await page.getByTestId("place").tap();
  await tap(page, ["d3"]); // Function
  await page.getByTestId("tab-plot").tap();
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "plot");
  for (const id of ["undo", "redo"])
    for (const keys of [[id], ["shift", id]]) {
      await tap(page, keys.slice(0, -1));
      const before = (await vibrations(page)).length;
      await tap(page, [id]);
      await expect.poll(async () => (await vibrations(page)).length - before, keys.join(" ")).toBe(2); // the double dead-key buzz alone: the route turns these into nothing (routeMore.ts deadPress, R777)
    }
});

test("Esc: stops a running job, goes back a sheet level, drops a pick, closes Settings, else clears the line", async ({ page }) => {
  await open(page, "engine=fake&delay=2000");
  // a running job: Esc stops it (Cancel's job, R15c point 3)
  await tap(page, ["d2", "add", "d3", "enter", "esc"]);
  await expect(page.locator(".item").last()).toHaveAttribute("data-status", "cancelled");
  // a sheet: back one level; at the top it closes
  await page.evaluate(() =>
    window.n62.shell.showMenu("Test", [{ id: "more", label: "more", submenu: { title: "More", items: [{ id: "x", label: "x", run: () => {} }] } }]),
  );
  await sheetKey(page, ["d1"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Test › More");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Test");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("menu")).toHaveCount(0);
  // a picked row: Esc drops the pick and nothing else
  await tap(page, ["up"]);
  await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
  await tap(page, ["esc"]);
  await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
  // Settings › Mode (R927, the chip): a sheet opened at that level, Esc closes it (R704); Settings opened at its root: Esc goes back a level, then closes
  await page.getByTestId("chip-format").tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("menu")).toHaveCount(0);
  await tap(page, ["help", "d3"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Numbers");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("menu")).toHaveCount(0);
  // otherwise it clears the line; a hardware Escape is the same key
  await tap(page, ["d7", "esc"]);
  expect(await entryValue(page)).toBe("");
  // (R1014: a touch device with a keyboard starts in type mode, where its first Escape goes to keys mode and wipes nothing)
  await tap(page, ["d8"]);
  await page.keyboard.press("Escape");
  expect(await entryValue(page)).toBe("8");
  await page.keyboard.press("Escape");
  expect(await entryValue(page)).toBe("");
  await tap(page, ["d4", "add", "d4", "enter"]);
  await page.waitForTimeout(100);
  await page.keyboard.press("Escape");
  await expect(page.locator(".item").last()).toHaveAttribute("data-status", "cancelled");
});

test("Store: Shift + ᴇ on an empty line after a result starts Ans ▶ (G2 item 58)", async ({ page }) => {
  await open(page);
  // no result yet and an empty line: nothing to store, a dead press (R702; storeempty.spec.ts counts it)
  await tap(page, ["shift", "emark"]);
  expect(await entryValue(page)).toBe("");
  await expect(page.getByTestId("store")).toHaveCount(0);
  await tap(page, ["d5", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await tap(page, ["shift", "emark", "alpha", "d1"]);
  expect(await entryValue(page)).toBe("\\ans\\blacktriangleright");
  await expect(page.getByTestId("store").getByTestId("sheet-filter")).toHaveText("Y"); // the name is typed into the store sheet (R281)
  // after something typed it follows the value, as before
  await tap(page, ["esc", "esc", "d9", "shift", "emark"]);
  expect(await entryValue(page)).toBe("9\\blacktriangleright");
});

/** The drawn pad and its grid area (the four zones' union) as boxes. */
async function padBoxes(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const r = (el: Element) => el.getBoundingClientRect();
    const pad = r(document.querySelector("[data-trackpad]") as Element);
    const zones = ["up", "down", "left", "right"].map((id) => r(document.querySelector(`[data-key="${id}"]`) as Element));
    const area = {
      left: Math.min(...zones.map((z) => z.left)),
      right: Math.max(...zones.map((z) => z.right)),
      top: Math.min(...zones.map((z) => z.top)),
      bottom: Math.max(...zones.map((z) => z.bottom)),
    };
    return { w: pad.width, h: pad.height, cx: pad.left + pad.width / 2, cy: pad.top + pad.height / 2, ax: (area.left + area.right) / 2, ay: (area.top + area.bottom) / 2 };
  });
}

for (const [width, height] of [
  [360, 740],
  [412, 839],
  [412, 640], // the short-row layout (max-height: 700px)
] as const)
  test(`the round pad is a true circle centred in its area, with no hub ring (${width} × ${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const pad = page.locator("[data-trackpad]").first();
    expect(await pad.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("50%");
    const b = await padBoxes(page);
    expect(Math.abs(b.w - b.h)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.cx - b.ax)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.cy - b.ay)).toBeLessThanOrEqual(1);
    const hub = page.getByTestId("pad-hub");
    expect(await hub.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("none");
    expect(await hub.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth))).toBe(0);
  });

test("the round pad: a drag from the hub steps the cursor, a tap on it does nothing; a drag from ▲ steps too", async ({ page }) => {
  await open(page);
  const hub = page.getByTestId("pad-hub");
  await expect(hub).toHaveCount(1);
  // (R867: a drag step goes over a whole number, so the steps are counted on single digits between operators)
  await tap(page, ["d1", "add", "d2", "add", "d3"]);
  // a tap on the hub: no step
  const t = await touch(page, '[data-testid="pad-hub"]');
  await t.end();
  await tap(page, ["add", "d5"]);
  expect(await entryValue(page)).toBe("1+2+3+5");
  // a drag from the hub: two steps left
  await drag(page, '[data-testid="pad-hub"]', -26, 0);
  await tap(page, ["d0"]);
  expect(await entryValue(page)).toBe("1+2+30+5");
  // a drag that starts on ▲ steps sideways as well (one surface)
  await drag(page, "up", 13, 0);
  await tap(page, ["d9"]);
  expect(await entryValue(page)).toBe("1+2+30+95");
});

test("High contrast: the arrow zones have no outline, the round pad has one, every other key keeps its", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" }); // the first start turns High contrast on (R50e)
  await open(page);
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('[data-trackpad]') as Element).outlineStyle)).toBe("solid");
  const styles = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".pad .key")].map((k) => ({
      id: k.dataset["key"] ?? "",
      zone: k.dataset["zone"] === "true",
      style: getComputedStyle(k).outlineStyle,
    })),
  );
  expect(styles.filter((s) => s.zone).map((s) => s.id).sort()).toEqual(["down", "left", "right", "up"]);
  for (const s of styles) expect(s.style, s.id).toBe(s.zone ? "none" : "solid");
});
