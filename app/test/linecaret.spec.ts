// SPDX-License-Identifier: GPL-3.0-or-later
// R1100 (F675, UI test round 2, verified by sofia 2026-12-28): one-line x² and xʸ with no term before the caret (after an operator,
// a sign, `=`, `,` or a ^) bracket a box as x⁻¹ does; they put a bare ^ there (`2-^23`, which Enter refused). Values derived:
// 2−3² = −7, 2+3² = 11, 2×3² = 18, −3² = −9, 2^(3²) = 512.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

const BOX = "\\left(\\placeholder{}\\right)";
const C = '\\char"5E ';
const PH = "\\placeholder{}";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

/** An empty one-line (or textbook) entry line in Home, CAS, Function's f(x) line or Solve's equation line, with no history. */
async function line(page: Page, view: "home" | "cas" | "function" | "solve", entry: "line" | "textbook" = "line"): Promise<void> {
  await page.evaluate(async ([view, entry]) => {
    const p = window.n62;
    const app = view === "function" || view === "solve" ? view : null;
    if (app === null && p.shell.app !== null) p.shell.close();
    if (app === null) p.session.setView(view as "home" | "cas");
    p.session.clearHistory();
    p.session.setEntry(entry);
    if (app !== null && (p.shell.app !== app || p.shell.view !== "symb")) await p.shell.open(app, "symb");
    p.entry.clear();
    p.entry.field?.focus();
  }, [view, entry] as const);
}

/** What stands before the key: the presses, the line they leave, and the value of that line with x² of 3 after it (Home and CAS). */
const LEADS: [string[], string, string?][] = [
  [["d2", "sub"], "2-", "-7"],
  [["d2", "add"], "2+", "11"],
  [["d2", "mul"], "2\\times", "18"],
  [["d2", "div"], "2\\div"],
  [["sub"], "-", "-9"],
  [["d2", "shift", "dot"], "2="],
  [["d2", "comma"], "2,"],
  [["d2", "pow"], `2${C}`],
];
/** The key, the box it leaves, and the presses that fill the box with 3 (and xʸ's exponent with 2). */
const KEYS: [string, string, string[]][] = [
  ["sq", `${BOX}${C}2`, ["d3"]],
  ["pow", `${BOX}${C}${PH}`, ["d3", "right", "right", "d2"]],
];

for (const view of ["home", "cas", "function", "solve"] as const)
  test(`R1100: ${view}: one-line x² and xʸ after an operator or a sign bracket a box, and ⌫ gives the line back`, async ({ page }) => {
    await line(page, view);
    for (const [lead, before, value] of LEADS)
      for (const [key, boxed, fill] of KEYS) {
        const what = `${before} then ${key}`;
        await line(page, view);
        await tap(page, lead);
        expect(await entryValue(page), what).toBe(before);
        await tap(page, [key]);
        expect(await entryValue(page), what).toBe(`${before}${boxed}`);
        await tap(page, ["bksp", "bksp"]); // the G2 way, as x⁻¹ and R1069f1: select the power, then delete it
        expect(await entryValue(page), `${what}, ⌫`).toBe(before);
        await tap(page, [key, ...fill]); // the caret is in the box
        expect(await entryValue(page), what).toBe(`${before}\\left(3\\right)${C}2`);
        if (value === undefined || view === "function" || view === "solve") continue;
        await tap(page, ["enter"]);
        await expect(lastResult(page), what).toHaveAttribute("data-text", value);
      }
  });

test("R1100 controls: after ( and x⁻¹, a typed ^, a term before the caret and textbook entry as before", async ({ page }) => {
  await line(page, "home");
  await tap(page, ["paren", "sq"]);
  expect(await entryValue(page)).toBe(`\\left(${BOX}${C}2\\right)`);
  await line(page, "home");
  await tap(page, ["d2", "mul", "shift", "div"]);
  expect(await entryValue(page)).toBe(`2\\times${BOX}^{-1}`);
  await line(page, "home");
  await tap(page, ["d2", "add"]);
  await page.locator("math-field").first().focus();
  await page.keyboard.type("^"); // a typed ^ is the caret as typed
  expect(await entryValue(page)).toBe(`2+${C}`);
  await line(page, "home");
  await tap(page, ["d5", "sq"]);
  expect(await entryValue(page)).toBe(`5${C}2`);
  await line(page, "home");
  await tap(page, ["d2", "pow", "d3", "sq"]); // R986: a power as base, bracketed
  expect(await entryValue(page)).toBe(`\\left(2${C}3\\right)${C}2`);
  await line(page, "home", "textbook");
  await tap(page, ["d2", "add", "sq"]);
  expect(await entryValue(page)).toBe(`2+${PH}^2`);
});

// F596's □ (the base of a one-line power after ⌫ took it): an operator typed there wrote over it and left a bare ^ too. As on a
// textbook power's □ base (R989, R1002): a sign goes into it, bracketed, another operator before it; ⌫ takes either back.
test("R1100: an operator typed on a one-line base's □ keeps the ^ its base", async ({ page }) => {
  await line(page, "home");
  await tap(page, ["x", "pow", "d2", "left", "left", "bksp"]);
  const hole = `${PH}${C}2`;
  expect(await entryValue(page)).toBe(hole);
  await tap(page, ["sub"]);
  expect(await entryValue(page)).toBe(`\\left(-\\right)${C}2`);
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toBe(hole);
  await tap(page, ["mul"]);
  expect(await entryValue(page)).toBe(`\\times${hole}`);
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toBe(hole);
  await tap(page, ["sub", "d3"]);
  expect(await entryValue(page)).toBe(`\\left(-3\\right)${C}2`);
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "9"); // (−3)²
});
