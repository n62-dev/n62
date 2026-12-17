// SPDX-License-Identifier: GPL-3.0-or-later
// R1038 (owner, 2026-12-15): a set free key (U1–U6), a set user cell of the unit pad and a set cell of Settings › Your keys are drawn
// as plain keys, with no ring; only an empty slot keeps its outline and +, and only an outlined key drops its Shift legend (R906).
import { expect, test, type Page } from "@playwright/test";
import { open, tap, unitsKey } from "./helpers.ts";

const set = (page: Page, brightness: "dark" | "light", contrast: "normal" | "high"): Promise<void> =>
  page.evaluate(
    async ([brightness, contrast]) => {
      const url = "/src/theme/apply.ts";
      const m = (await import(/* @vite-ignore */ url)) as typeof import("../src/theme/apply.ts");
      await m.applyTheme(
        { family: "n62", brightness: brightness as "dark", contrast: contrast as "normal", keys: "colour" },
        document.documentElement,
      );
      await document.fonts.ready;
    },
    [brightness, contrast],
  );

const shadow = (page: Page, sel: string): Promise<string> => page.locator(sel).first().evaluate((el) => getComputedStyle(el).boxShadow);
/** The Shift legend's top, from its key's top. */
const legendTop = (page: Page, sel: string): Promise<number> =>
  page.locator(sel).first().evaluate((el) => {
    const l = el.querySelector(".shiftlegend");
    if (!l) throw new Error("no legend");
    return Math.round((l.getBoundingClientRect().top - el.getBoundingClientRect().top) * 10) / 10;
  });
/** A custom property's colour, as the browser computes it. */
const colour = (page: Page, name: string): Promise<string> =>
  page.evaluate((n) => {
    const d = document.body.appendChild(document.createElement("div"));
    d.style.color = `var(${n})`;
    const c = getComputedStyle(d).color;
    d.remove();
    return c;
  }, name);

const SIN = { label: "sinh", action: { insert: "\\sinh\\left(#0\\right)" } };
const ASIN = { label: "asinh", action: { insert: "\\operatorname{asinh}\\left(#0\\right)" } };

for (const [width, height] of [[412, 915], [360, 740]] as const)
  for (const brightness of ["dark", "light"] as const)
    test.describe(`n62 ${brightness} at ${width} × ${height}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height });
      });

      test("a set U1 is drawn as ⚙: the same shadow, the same place of its Shift legend", async ({ page }) => {
        await open(page);
        await set(page, brightness, "normal");
        await page.evaluate(([a, b]) => {
          window.n62.userKeys.set("u1", "primary", a!);
          window.n62.userKeys.set("u1", "shift", b!);
        }, [SIN, ASIN]);
        await expect(page.locator('.pad [data-key="u1"]')).toHaveAttribute("data-user", "set");
        await expect(page.locator('.pad [data-key="u1"] .shiftlegend')).toHaveText("asinh");
        expect.soft(await shadow(page, '.pad [data-key="u1"]')).toBe(await shadow(page, '.pad [data-key="help"]'));
        expect.soft(await legendTop(page, '.pad [data-key="u1"]')).toBe(await legendTop(page, '.pad [data-key="help"]'));
      });

      test("an empty U3 keeps its outline in --line, its + and the drop of its Shift legend", async ({ page }) => {
        await open(page);
        await set(page, brightness, "normal");
        await page.evaluate((b) => window.n62.userKeys.set("u3", "shift", b), ASIN);
        const u3 = page.locator('.pad [data-key="u3"]');
        await expect(u3).toHaveAttribute("data-user", "empty");
        await expect(u3.locator(".main")).toHaveText(/^[+＋]$/);
        await expect(u3.locator(".shiftlegend")).toHaveText("asinh");
        const sh = await shadow(page, '.pad [data-key="u3"]');
        expect(sh).toContain("inset");
        expect(sh).toContain(await colour(page, "--line"));
        expect(await u3.locator(".shiftlegend").evaluate((el) => getComputedStyle(el).translate)).not.toBe("none");
        expect(await legendTop(page, '.pad [data-key="u3"]')).toBeGreaterThan(await legendTop(page, '.pad [data-key="help"]'));
      });

      test("Settings › Your keys: a set cell has no ring, the picked cell keeps its --focus ring, an empty one its outline", async ({ page }) => {
        await open(page);
        await set(page, brightness, "normal");
        await page.evaluate((b) => window.n62.userKeys.set("u2", "primary", b), SIN);
        await tap(page, ["help", "d5"]);
        const cell = (id: string) => `[data-testid="sheet-cells"] [data-id="key:${id}"]`;
        await expect(page.locator(cell("u2"))).toHaveAttribute("data-set", "true");
        await expect(page.locator(cell("u2"))).toHaveAttribute("data-picked", "false");
        expect(await shadow(page, cell("u2"))).toBe("none");
        expect(await page.locator(cell("u2")).evaluate((el) => getComputedStyle(el).borderTopColor)).toBe("rgba(0, 0, 0, 0)");
        expect(await shadow(page, cell("u3"))).toContain(await colour(page, "--line"));
        expect(await shadow(page, cell("u1"))).toContain(await colour(page, "--focus"));
        await page.locator(cell("u2")).tap();
        await expect(page.locator(cell("u2"))).toHaveAttribute("data-picked", "true");
        expect(await shadow(page, cell("u2"))).toContain(await colour(page, "--focus"));
      });

      test("a set unit-pad user cell is drawn as a unit cell; an empty one keeps its outline and drops its legend", async ({ page }) => {
        await open(page, "");
        await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
        await set(page, brightness, "normal");
        // u4 loses its tap and keeps its flick up (eV): an empty cell with a Shift legend
        await page.evaluate(async () => {
          const url = "/src/units/userCells.svelte.ts";
          const m = (await import(/* @vite-ignore */ url)) as typeof import("../src/units/userCells.svelte.ts");
          await m.unitCells.restore();
          m.unitCells.set("u4", "tap", null);
        });
        await unitsKey(page);
        const user = '.pad [data-key="u3"][data-pad="user"]';
        const unit = '.pad [data-pad="unit"]:not([data-key="math"])';
        await expect(page.locator(`${user} .shiftlegend`)).toHaveText("l ton");
        expect.soft(await shadow(page, user)).toBe(await shadow(page, unit));
        expect.soft(await legendTop(page, user)).toBe(await legendTop(page, unit));
        const empty = '.pad [data-key="u4"][data-pad="empty"]';
        await expect(page.locator(`${empty} .main`)).toHaveText(/^[+＋]$/);
        await expect(page.locator(`${empty} .shiftlegend`)).toHaveText("eV");
        const sh = await shadow(page, empty);
        expect(sh).toContain("inset");
        expect(sh).toContain(await colour(page, "--line"));
        expect(await legendTop(page, empty)).toBeGreaterThan(await legendTop(page, unit));
      });

      test("High contrast: every Shift legend is still dropped", async ({ page }) => {
        await open(page);
        await page.evaluate((b) => window.n62.userKeys.set("u1", "primary", b), SIN);
        await set(page, brightness, "high");
        const drops = await page.locator(".pad .key .shiftlegend").evaluateAll((els) => els.map((e) => getComputedStyle(e).translate));
        expect(drops.length).toBeGreaterThanOrEqual(21);
        expect(drops.filter((t) => t === "none")).toEqual([]);
        expect(new Set(drops).size).toBe(1);
      });
    });
