// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery's shared shape and helpers (gallery.spec.ts runs the shots; the modules beside it list them).
import type { Page } from "@playwright/test";
import { tap } from "../test/helpers.ts";

export interface Shot {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  /** Sets the screen up from a fresh Home. */
  readonly setup: (page: Page) => Promise<void>;
  /** Another phone size than the Pixel 7's 412 × 915 (R21a: the small phone, 360 × 740). */
  readonly viewport?: { width: number; height: number };
  /** Only the top of the screen, this many CSS px (the status line shots, R82f2). */
  readonly clip?: number;
  /** Only this element (looks.ts, R116). */
  readonly element?: string;
}

export const ready = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
};
export const settle = (page: Page): Promise<void> => page.waitForTimeout(250);
export const doneCount = (page: Page, n: number) => page.waitForFunction((k) => document.querySelectorAll('[data-status="done"]').length >= k, n);

/** A few calculations in the history: a fraction, a decimal, an exact root, an error. */
export async function someHistory(page: Page): Promise<void> {
  await tap(page, ["d1", "div", "d3", "enter"]);
  await doneCount(page, 1);
  await tap(page, ["d2", "mul", "d3", "dot", "d5", "add", "d1", "enter"]);
  await doneCount(page, 2);
  await tap(page, ["shift", "sq", "d2", "d0", "enter"]);
  await doneCount(page, 3);
  await tap(page, ["d1", "div", "d0", "enter"]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="result"]').length >= 4);
  await settle(page);
}

export async function defineTwo(page: Page): Promise<void> {
  await tap(page, ["@symb"]);
  await page.getByTestId("entry-label").waitFor();
  await tap(page, ["sin", "x", "enter", "down", "x", "pow", "d3", "right", "sub", "d2", "x", "enter"]);
  await settle(page);
}

/** A 14-item list on the sheet, as Find and the template list will use it (no such list is built in yet). */
export async function longList(page: Page): Promise<void> {
  await page.evaluate(() => {
    const units = ["hour", "hertz", "henry", "gauss", "coulomb", "candela", "kelvin", "kilogram", "joule", "lux", "lumen", "newton", "ohm", "pascal"];
    window.n62.shell.showMenu("Units (sample)", units.map((u) => ({ id: u, label: u, run: () => {} })));
  });
  await settle(page);
}
