// SPDX-License-Identifier: GPL-3.0-or-later
// R1054 (F577, nightly 341): eˣ and 10ˣ pressed with the caret at the end of a power's base that already holds atoms (`sq 8 3 ×`
// then 10ˣ) gave the double script `83×10^□^2`, which Enter refuses. R958's rule (decisions.md "⌫ and Del follow one model"): such a
// key never leaves a ^ behind another ^; the base becomes one bracketed term, `(83×10^□)²`, the caret in the key's box. R1051 did
// the lone □ base (bksp-pow.spec.ts). By keys; expected lines derived from that rule, values from mpmath (40 digits):
// (83×10²)² = 68890000, (83×e²)² = 376126.6555783306630091015894265085913168 (Home shows 12 digits: 376126.655578).
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, lastResult, open, tap } from "./helpers.ts";
import { straysOf, walkBack, walkLimit, type Snap } from "./entrysweep/checks.ts";

const PH = "\\placeholder{}";
/** A script right after a script: `10^{□}^2`, `10^2^2`. */
const DOUBLE = /\^(?:\{[^{}]*\}|[^{}\\])\^/;
const P = (x: string): string => `\\left(${x}\\right)`;

/** The newest row's input, as the row holds it. */
const rowInput = (page: Page): Promise<string> => page.evaluate(() => String(window.n62.session.items.at(-1)?.latex ?? ""));

async function fresh(page: Page, view: "home" | "cas"): Promise<void> {
  await open(page, ""); // the real engine
  await page.evaluate((v) => window.n62.session.setView(v), view);
  await page.evaluate(() => window.n62.entry.clear());
}

for (const view of ["home", "cas"] as const) {
  for (const [name, key, power, shown] of [
    ["10ˣ", "log", "10", /^(68890000|\(83\*10\^2\)\^2)$/],
    ["eˣ", "ln", "\\exponentialE", /^(376126\.655578|\(83\*exp\(2\)\)\^2)$/],
  ] as const) {
    test.describe(`R1054: ${view}: sq 8 3 × ${name}`, () => {
      test(`the base becomes one bracketed term, the caret in the key's box; a 2 then Enter computes the square`, async ({ page }) => {
        await fresh(page, view);
        await tap(page, ["sq", "d8", "d3", "mul", "shift", key]);
        const line = await entryValue(page);
        expect(line).toBe(P(`83\\times${power}^{${PH}}`) + "^2");
        expect(DOUBLE.test(line)).toBe(false);
        await tap(page, ["d2"]);
        expect(await entryValue(page)).toBe(P(`83\\times${power}^2`) + "^2");
        await tap(page, ["enter"]);
        await expect(lastResult(page)).toHaveAttribute("data-text", shown);
        const input = await rowInput(page);
        expect(input).not.toBe("");
        expect(DOUBLE.test(input)).toBe(false);
        expect(await page.evaluate(() => window.n62.session.items.at(-1)?.status)).not.toBe("error");
      });

      test(`⌫ after the key brings the line back to before it within the sweep's bound (the key's bracket may stay, A4), no stray on the way`, async ({ page }) => {
        await fresh(page, view);
        await tap(page, ["sq", "d8", "d3", "mul"]);
        const snap = async (): Promise<Snap> => ({ value: await entryValue(page), last: await page.evaluate(() => window.n62.entry.field?.lastOffset ?? 0) }) as Snap;
        const before = await snap();
        await tap(page, ["shift", key]);
        const after = await snap();
        const had = straysOf(after.value);
        const strays: string[] = [];
        let back = false;
        for (let i = 0; i < walkLimit(before, after) && !back; i++) {
          await bksp(page);
          const now = await snap();
          strays.push(...straysOf(now.value).filter((s) => !had.includes(s)).map((s) => `${s}: ${now.value}`));
          back = walkBack(before, now);
        }
        expect(strays).toEqual([]);
        expect(back).toBe(true);
      });
    });
  }

  test(`R1054: ${view}: a digit run in the base: sq 8 3 then 10ˣ is (83×10^□)², the × as after a digit (R27a)`, async ({ page }) => {
    await fresh(page, view);
    await tap(page, ["sq", "d8", "d3", "shift", "log"]);
    expect(await entryValue(page)).toBe(P(`83\\times10^{${PH}}`) + "^2");
    await tap(page, ["d2", "enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", /^(68890000|\(83\*10\^2\)\^2)$/);
  });

  test(`R1054: ${view}: only the term before the key is the base: 2 + x² 8 ×, then 10ˣ keeps the 2 + outside`, async ({ page }) => {
    await fresh(page, view);
    await tap(page, ["d2", "add", "sq", "d8", "mul", "shift", "log"]);
    expect(await entryValue(page)).toBe("2+" + P(`8\\times10^{${PH}}`) + "^2");
  });

  // controls (pass before and after): a caret outside a base, and the lone □ base
  test(`R1054 control: ${view}: 5 10ˣ 2 on a plain line is 5×10², R27a`, async ({ page }) => {
    await fresh(page, view);
    await tap(page, ["d5", "shift", "log", "d2"]);
    expect(await entryValue(page)).toBe("5\\times10^2");
  });

  test(`R1054 control: ${view}: 83 × then x² then 10ˣ fills the lone □ base, (10^□)² (R1051)`, async ({ page }) => {
    await fresh(page, view);
    await tap(page, ["d8", "d3", "mul", "sq", "shift", "log"]);
    expect(await entryValue(page)).toBe(`83\\times${P(`10^{${PH}}`)}^2`);
  });

  test(`R1054 control: ${view}: 83×10^2 then x² on a plain line is 83×(10^2)²`, async ({ page }) => {
    await fresh(page, view);
    await tap(page, ["d8", "d3", "mul", "shift", "log", "d2", "right", "sq"]);
    expect(await entryValue(page)).toBe(`83\\times${P("10^2")}^2`);
  });
}
