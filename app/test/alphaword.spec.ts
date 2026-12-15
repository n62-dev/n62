// SPDX-License-Identifier: GPL-3.0-or-later
// R358 (docs/archive/name-rules.md; the owner 2026-11-16: one name everywhere, CAS too): a run of letters typed under one
// Alpha lock is one name, `\operatorname{RATE}`, drawn upright with no dots; the lock's end, a key that is not a letter, a
// cursor move or a tap ends the run. ⌫ inside the run takes its last letter back; after it one ⌫ takes the whole name
// (R258's atom). Letters typed apart stay a product, drawn with R355's dot. Under the lock the × key types X, so (d)'s
// key that is no letter is the dot's flick up (=) and + (;). The real engine (the store, Giac's own names, CAS's diff).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, flick, open, tap } from "./helpers.ts";

const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 30_000 });
const lastRow = (page: Page) =>
  page.evaluate(() => {
    const r = window.n62.session.items.at(-1);
    return r && { status: r.status, text: r.text };
  });
/** The drawn letters of the line, each with its face (italic: a letter's own; upright: a name's) and whether it carries R355's dot. */
const leaves = (page: Page): Promise<{ text: string; italic: boolean; dot: boolean }[]> =>
  page.evaluate(() => {
    const root = window.n62.entry.field?.shadowRoot;
    if (!root) throw new Error("no field");
    return [...root.querySelectorAll<HTMLElement>(".ML__latex .ML__mathit, .ML__latex .ML__cmr")]
      .filter((s) => s.children.length === 0)
      .map((s) => {
        const cs = getComputedStyle(s);
        return { text: s.textContent ?? "", italic: s.classList.contains("ML__mathit"), dot: parseFloat(cs.paddingLeft) > 0 && cs.backgroundImage.includes("radial-gradient") };
      });
  });
const dotted = async (page: Page): Promise<string[]> => (await leaves(page)).filter((l) => l.dot).map((l) => l.text);
/** R A T E on the keys (in the alpha layer). */
const RATE = ["d8", "vars", "div", "frac"];
const LOCK = ["alpha", "alpha"];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => !!window.n62.entry.field);
});

test("(a) Alpha lock, R A T E is the name RATE, drawn upright with no dots", async ({ page }) => {
  await tap(page, [...LOCK, ...RATE]);
  expect(await entryValue(page)).toBe("\\operatorname{RATE}");
  await expect.poll(async () => (await leaves(page)).filter((l) => l.italic).map((l) => l.text)).toEqual([]);
  expect(await dotted(page)).toEqual([]);
});

test("(b) the lock ends the word: unlock, then x is RATE·x, a dot drawn before x (R355)", async ({ page }) => {
  await tap(page, [...LOCK, ...RATE, "alpha", "x"]);
  expect(await entryValue(page)).toBe("\\operatorname{RATE}x");
  await expect.poll(() => dotted(page)).toEqual(["x"]);
  // a new lock starts a new word: the old one is not taken up again
  await tap(page, [...LOCK, "vars", "math", "alpha"]);
  expect(await entryValue(page)).toBe("\\operatorname{RATE}x\\operatorname{AB}");
});

test("(c) one letter under the lock stays a letter; one-shot Alpha is unchanged (controls)", async ({ page }) => {
  await tap(page, [...LOCK, "vars", "alpha"]);
  expect(await entryValue(page)).toBe("A");
  await tap(page, ["alpha", "math", "alpha", "tmpl"]);
  expect(await entryValue(page)).toBe("ABC");
});

test("(d) a key that is not a letter ends the word, the lock staying on: A B = C and A B ; C", async ({ page }) => {
  await tap(page, [...LOCK, "vars", "math"]);
  await flick(page, "dot", "up");
  await tap(page, ["tmpl"]);
  expect(await entryValue(page)).toBe("\\operatorname{AB}=C");
  expect(await page.evaluate(() => window.n62.session.alphaLock)).toBe(true);
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["vars", "math", "add", "tmpl", "alpha"]);
  expect(await entryValue(page)).toBe("\\operatorname{AB};C");
});

test("(d2) a cursor move or a tap on the line ends the word", async ({ page }) => {
  await tap(page, [...LOCK, "vars", "math", "left", "right", "tmpl", "alpha"]);
  expect(await entryValue(page)).toBe("\\operatorname{AB}C");
});

test("(e) ⌫ inside the run takes its last letter back; after the lock one ⌫ deletes the whole name", async ({ page }) => {
  await tap(page, [...LOCK, ...RATE, "bksp"]);
  expect(await entryValue(page)).toBe("\\operatorname{RAT}");
  await tap(page, ["frac"]); // the run goes on after ⌫
  expect(await entryValue(page)).toBe("\\operatorname{RATE}");
  await tap(page, ["bksp", "bksp", "bksp"]);
  expect(await entryValue(page)).toBe("R");
  await tap(page, ["vars", "alpha"]);
  expect(await entryValue(page)).toBe("\\operatorname{RA}");
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toBe("");
});

test("(f) 5 ▶ then Alpha-lock R A T E, Enter stores RATE, registered (G394), and Vars shows it", async ({ page }) => {
  await ready(page);
  await tap(page, ["d5", "shift", "emark", ...LOCK, ...RATE, "alpha", "enter"]);
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done" });
  await expect.poll(() => page.evaluate(() => window.n62.session.userNames.map((n) => n.name))).toContain("RATE");
  await tap(page, ["vars"]);
  await expect(page.getByTestId("find").locator('[role="menuitem"][data-id="var:RATE"]')).toContainText("= 5");
  await tap(page, ["esc"]);
  // RATE typed under the lock on the line reads the stored value
  await tap(page, [...LOCK, ...RATE, "alpha", "mul", "d2", "enter"]);
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "10" });
});

for (const [word, keys] of [
  ["PI", ["emark", "tan"]],
  ["DIGITS", ["x", "tan", "sin", "tan", "div", "d9"]],
  ["MAX", ["neg", "vars", "mul"]],
] as const)
  test(`(f2) Giac's own word ${word} under the lock, ×2, Enter is refused (R356), never Giac's value`, async ({ page }) => {
    await ready(page);
    await tap(page, [...LOCK, ...keys, "alpha", "mul", "d2", "enter"]);
    await expect.poll(() => lastRow(page)).toMatchObject({ status: "error", text: `${word} is Giac's own name` });
  });

test("(g) CAS: Alpha lock x y is the name xy, upright with no dot; diff by x gives 0, x·y typed apart gives y", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.n62.session.setView("cas"));
  await tap(page, [...LOCK, "mul", "d1", "alpha"]);
  const word = await entryValue(page);
  expect(word).toBe("\\operatorname{xy}");
  await expect.poll(async () => (await leaves(page)).filter((l) => l.italic).map((l) => l.text)).toEqual([]);
  expect(await dotted(page)).toEqual([]);
  await page.evaluate((w) => window.n62.entry.set(`\\operatorname{diff}\\left(${w},x\\right)`), word);
  await tap(page, ["enter"]);
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "0" });
  // typed apart: one-shot Alpha twice is x·y, drawn with the dot
  await tap(page, ["alpha", "mul", "alpha", "d1"]);
  expect(await entryValue(page)).toBe("xy");
  await expect.poll(() => dotted(page)).toEqual(["y"]);
  await page.evaluate(() => window.n62.entry.set("\\operatorname{diff}\\left(xy,x\\right)"));
  await tap(page, ["enter"]);
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "y" });
});

test("(h) the lower-case lock (Shift + Alpha twice) makes the word in lower case", async ({ page }) => {
  await tap(page, ["shift", ...LOCK, ...RATE, "alpha"]);
  expect(await entryValue(page)).toBe("\\operatorname{rate}");
});

test("(i) hex digits under the lock stay a number (R191): 0x, Alpha lock F F is 0xFF, 255 (a control)", async ({ page }) => {
  await ready(page);
  await tap(page, ["d0", "x", ...LOCK, "pow", "pow", "alpha"]);
  expect(await entryValue(page)).toBe("0xFF");
  await tap(page, ["enter"]);
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "255" });
});
