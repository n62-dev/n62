// SPDX-License-Identifier: GPL-3.0-or-later
// R875 (owner, 2026-11-22, S6 point 6): in a sheet's title path every earlier crumb is a button back to its level; the last one is
// text. A tap pops to that level (Sheet.backTo: the levels below come back on the row they were opened from), as ◀ would, n times.
// 412 × 915 and 360 × 740, N62 Dark and Light, the fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, setFontScale, sheet, tap } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const active = (page: Page) => sheet(page).locator('[data-active="true"]');
const crumb = (page: Page, name: string) => title(page).getByRole("button", { name: `Back to ${name}` });
const buttons = (page: Page) => title(page).getByRole("button").evaluateAll((els) => els.map((e) => e.textContent?.trim()));

for (const [w, h] of [[412, 915], [360, 740]] as const)
  for (const scheme of ["dark", "light"] as const)
    test.describe(`${w} × ${h}, ${scheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
        await open(page);
      });

      test("Settings › Appearance › Theme: Settings and Appearance are buttons, Theme is text; a tap goes back to that level, on the row it was opened from", async ({ page }) => {
        await tap(page, ["help", "d2", "enter"]);
        await expect(title(page)).toHaveText("Settings › Appearance › Theme");
        expect(await buttons(page)).toEqual(["Settings", "Appearance"]);
        await expect(title(page).getByText("Theme", { exact: true })).toBeVisible();
        await crumb(page, "Settings").tap();
        await expect(title(page)).toHaveText("Settings");
        await expect(active(page)).toHaveAttribute("data-id", "appearance");
        expect(await buttons(page)).toEqual([]); // one level: its title is text
        await tap(page, ["d2", "enter"]);
        await crumb(page, "Appearance").tap();
        await expect(title(page)).toHaveText("Settings › Appearance");
        await expect(active(page)).toHaveAttribute("data-id", "theme");
        await crumb(page, "Settings").tap();
        await expect(title(page)).toHaveText("Settings");
        await expect(active(page)).toHaveAttribute("data-id", "appearance");
      });

      test("History › Settings › Appearance: the menu's title is a crumb too", async ({ page }) => {
        await tap(page, ["@menu"]);
        await page.getByTestId("sheet-gear").tap();
        await tap(page, ["d2"]);
        await expect(title(page)).toHaveText("History › Settings › Appearance");
        expect(await buttons(page)).toEqual(["History", "Settings"]);
        await crumb(page, "Settings").tap();
        await expect(title(page)).toHaveText("History › Settings");
        await expect(active(page)).toHaveAttribute("data-id", "appearance");
        await crumb(page, "History").tap();
        await expect(title(page)).toHaveText("History");
        await expect(page.getByTestId("sheet-gear")).toBeVisible();
      });

      test("four levels deep the path shows its last three; each earlier crumb shown goes to its level", async ({ page }) => {
        await tap(page, ["help", "d7", "d4", "d1"]);
        await expect(title(page)).toHaveText("Counters › Removal tests › Results mode");
        await expect(sheet(page).getByRole("menu")).toHaveAttribute("data-depth", "4");
        expect(await buttons(page)).toEqual(["Counters", "Removal tests"]);
        await crumb(page, "Removal tests").tap();
        await expect(title(page)).toHaveText("Settings › Counters › Removal tests");
        await expect(active(page)).toHaveAttribute("data-id", "results");
        await tap(page, ["d1"]);
        await crumb(page, "Counters").tap();
        await expect(title(page)).toHaveText("Settings › Counters");
        await expect(active(page)).toHaveAttribute("data-id", "uses");
        await expect(sheet(page).getByRole("menu")).toHaveAttribute("data-depth", "2");
      });

      test("a crumb is at least 44 px tall, inside the head, off ‹, × and the list; the head keeps its height; names say where they go", async ({ page }) => {
        await tap(page, ["help", "d2"]);
        const head = (): Promise<number> => title(page).evaluate((el) => el.parentElement!.getBoundingClientRect().height);
        await tap(page, ["enter"]);
        const h3 = await head();
        await expect(title(page)).toHaveText("Settings › Appearance › Theme");
        const m = await title(page).evaluate((el) => {
          const headEl = el.parentElement!;
          const hb = headEl.getBoundingClientRect();
          const rect = (e: Element) => e.getBoundingClientRect();
          const crumbs = [...el.querySelectorAll("button")].map((b) => ({ name: b.getAttribute("aria-label"), r: rect(b) }));
          const others = [...headEl.querySelectorAll(":scope > button")].map((b) => ({ name: b.getAttribute("aria-label"), r: rect(b) }));
          const list = headEl.parentElement!.querySelector(".list")!.getBoundingClientRect();
          const clash = (a: DOMRect, b: DOMRect): boolean => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          return {
            names: crumbs.map((c) => c.name),
            tall: crumbs.map((c) => c.r.height),
            below: crumbs.map((c) => c.r.bottom - hb.bottom),
            overlaps: crumbs.flatMap((c) => [...others, { name: "list", r: list }].filter((o) => clash(c.r, o.r)).map((o) => `${c.name} / ${o.name}`)),
            crumbOverlap: clash(crumbs[0]!.r, crumbs[1]!.r),
            others: others.map((o) => o.name),
            // the crumb's text sits on the same line as the last crumb's (the head's middle)
            drift: Math.max(...[...el.querySelectorAll(".crumb > span")].map((t) => Math.abs((rect(t).top + rect(t).bottom) / 2 - (rect(el.querySelector(".last")!).top + rect(el.querySelector(".last")!).bottom) / 2))),
          };
        });
        expect(m.names).toEqual(["Back to Settings", "Back to Appearance"]);
        for (const t of m.tall) expect(t).toBeGreaterThanOrEqual(43.5);
        for (const b of m.below) expect(b).toBeLessThanOrEqual(0.5); // no lower than the head: nothing under it is covered
        expect(m.overlaps).toEqual([]);
        expect(m.crumbOverlap).toBe(false);
        expect(m.drift).toBeLessThanOrEqual(1);
        expect(m.others).toContain("Back"); // ‹ keeps its name
        await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
        await expect(title(page)).toHaveText("Settings › Appearance");
        expect(Math.abs((await head()) - h3)).toBeLessThanOrEqual(0.5);
        await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
        await expect(title(page)).toHaveText("Settings");
        expect(Math.abs((await head()) - h3)).toBeLessThanOrEqual(0.5);
      });

      test("at font scale 1.5 the crumbs stay inside the head, cut with …, the whole name kept for the screen reader", async ({ page }) => {
        await tap(page, ["help", "d7", "d4", "d1"]);
        await setFontScale(page, 1.5);
        await expect(title(page)).toHaveText("Counters › Removal tests › Results mode");
        const m = await title(page).evaluate((el) => {
          const head = el.parentElement!;
          const hb = head.getBoundingClientRect();
          return {
            // what the head holds, not the × touch box (R708: a transparent ::after past the head's edge counts in scrollWidth)
            scroll: Math.max(0, ...[...head.children].map((c) => c.getBoundingClientRect().right - hb.right)),
            out: [...el.querySelectorAll("button")].map((b) => b.getBoundingClientRect()).filter((r) => r.left < hb.left - 0.5 || r.right > hb.right + 0.5).length,
            title: el.scrollWidth - el.clientWidth,
            names: [...el.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")),
            wholeText: el.textContent?.replace(/\s+/g, " ").trim(),
          };
        });
        expect(m.scroll).toBeLessThanOrEqual(1);
        expect(m.out).toBe(0);
        expect(m.names).toEqual(["Back to Counters", "Back to Removal tests"]);
        expect(m.wholeText).toBe("Counters › Removal tests › Results mode");
      });
    });
