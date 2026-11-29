// SPDX-License-Identifier: GPL-3.0-or-later
// R877 (owner, 2026-11-22, S6 point 7, hunt A; docs/mockups/settings-rows.html section 2): the setting rows tell their kind by their end.
// A switch is drawn in both states (track and knob), a row of several ticks (the Fmt cycle) draws boxes, a pick in a list keeps its ✓;
// a value that is only information (Counters, Data's storage line) reads in --muted, not in the orange of a value you change. Roles:
// a switch or box row is menuitemcheckbox with aria-checked, a pick in a list menuitemradio. Hand is a choice row (Right | Left).
// The fake engine, at 412 × 915 and 360 × 740.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { open, sheet, sheetKey, tap } from "./helpers.ts";

const row = (page: Page, id: string): Locator => sheet(page).locator(`[data-id="${id}"]`);
const title = (page: Page): Locator => page.getByTestId("sheet-title");
const checked = (l: Locator): Promise<string | null> => l.getAttribute("aria-checked");

/** Settings, then the section row `id`, then (for a deeper level) each further row, by a tap on its label. */
async function go(page: Page, path: string[]): Promise<void> {
  await tap(page, ["help"]);
  for (const id of path) await row(page, id).locator(".label").tap();
}

type Rgb = [number, number, number];
const lum = ([r, g, b]: Rgb): number => {
  const c = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
};
const contrast = (a: Rgb, b: Rgb): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return ((x as number) + 0.05) / ((y as number) + 0.05);
};

/** A computed colour of `sel`'s `prop`, or of a theme token when `sel` is "--name", as three channels. */
const colour = (page: Page, from: string, prop: string): Promise<Rgb> =>
  page.evaluate(
    ([f, p]) => {
      const probe = document.createElement("i");
      let value: string;
      if (f?.startsWith("--")) {
        probe.style.color = `var(${f})`;
        document.body.append(probe);
        value = getComputedStyle(probe).color;
        probe.remove();
      } else value = getComputedStyle(document.querySelector(f as string) as Element).getPropertyValue(p as string);
      const m = value.match(/\d+(\.\d+)?/g) ?? [];
      return [Number(m[0]), Number(m[1]), Number(m[2])] as Rgb;
    },
    [from, prop],
  );

for (const [W, H] of [[412, 915], [360, 740]] as const) {
  test.describe(`${W} × ${H}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
      await page.setViewportSize({ width: W, height: H });
      await open(page);
    });

    test("Appearance's switches: a drawn switch in both states, aria-checked, a tap anywhere on the row flips it and the sheet stays", async ({ page }) => {
      await go(page, ["appearance"]);
      const want: Record<string, string> = { contrast: "false", plain: "false", shadow: "true", pops: "true", findFull: "false" };
      for (const [id, on] of Object.entries(want)) {
        const r = row(page, id);
        await expect(r, id).toHaveAttribute("role", "menuitemcheckbox");
        await expect(r.getByTestId("row-switch"), `${id}'s switch`).toBeVisible();
        expect(await checked(r), id).toBe(on);
        await expect(r.getByTestId("row-switch")).toHaveAttribute("data-on", on);
      }
      for (const id of ["contrast", "plain", "shadow", "pops", "findFull"]) {
        const r = row(page, id);
        const was = await checked(r);
        await r.locator(".label").tap(); // the label
        await expect(r).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
        await expect(title(page)).toHaveText("Settings › Appearance"); // the sheet stays
        await r.getByTestId("row-switch").tap(); // the switch itself
        await expect(r).toHaveAttribute("aria-checked", was as string);
      }
      const box = (await row(page, "plain").boundingBox()) as { x: number; y: number; width: number; height: number };
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); // the middle of the row
      await expect(row(page, "plain")).toHaveAttribute("aria-checked", "true");
      await expect(sheet(page)).toBeVisible();
    });

    test("Key vibration and Key click are switches too", async ({ page }) => {
      await go(page, ["vibration"]);
      for (const id of ["haptics", "click"]) {
        const r = row(page, id);
        await expect(r, id).toHaveAttribute("role", "menuitemcheckbox");
        await expect(r.getByTestId("row-switch")).toBeVisible();
        const was = await checked(r);
        expect(["true", "false"]).toContain(was);
        await r.locator(".label").tap();
        await expect(r).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
        await expect(r.getByTestId("row-switch")).toHaveAttribute("data-on", was === "true" ? "false" : "true");
        await expect(sheet(page)).toBeVisible();
      }
    });

    test("a tap on a switch, a box and a pick in a list counts as screen:row in the press counts (R127)", async ({ page }) => {
      const rows = (): Promise<number> => page.evaluate(() => window.n62.session.taps.counts.keys["screen:row"] ?? 0);
      await go(page, ["appearance"]);
      let n = await rows();
      await row(page, "plain").locator(".label").tap(); // a switch row (menuitemcheckbox)
      await expect.poll(rows).toBe(n + 1);
      await row(page, "theme").locator(".label").tap(); // a go-to row
      n = await rows();
      await row(page, "bw").tap(); // a pick in a list (menuitemradio)
      await expect.poll(rows).toBe(n + 1);
      await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
      await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
      await row(page, "numbers").locator(".label").tap();
      await row(page, "fmtCycle").locator(".label").tap();
      n = await rows();
      await row(page, "eng").tap(); // a box row (menuitemcheckbox)
      await expect.poll(rows).toBe(n + 1);
    });

    test("Numbers › Word › Signed is a switch", async ({ page }) => {
      await go(page, ["numbers", "word"]);
      const r = row(page, "signed");
      await expect(r).toHaveAttribute("role", "menuitemcheckbox");
      await expect(r.getByTestId("row-switch")).toBeVisible();
      const was = await checked(r);
      await r.locator(".label").tap();
      await expect(r).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
      await expect(title(page)).toContainText("Word");
    });

    test("the Fmt key cycle: five boxes, empty ones drawn, any number on; the theme list: radios, the current one ticked", async ({ page }) => {
      await go(page, ["numbers", "fmtCycle"]);
      const modes = ["std", "sci", "eng", "pfx", "fix"];
      for (const id of modes) {
        const r = row(page, id);
        await expect(r, id).toHaveAttribute("role", "menuitemcheckbox");
        await expect(r.getByTestId("row-box"), `${id}'s box`).toBeVisible();
      }
      await expect(sheet(page).getByTestId("row-box")).toHaveCount(5);
      const state = async (): Promise<string[]> => Promise.all(modes.map(async (id) => `${await checked(row(page, id))}:${await row(page, id).getByTestId("row-box").innerText()}`));
      const before = await state();
      expect(before.some((s) => s.startsWith("false:"))).toBe(true); // an empty box is drawn
      expect(before.some((s) => s === "true:✓")).toBe(true);
      expect(before.every((s) => s === "true:✓" || s === "false:")).toBe(true);
      await row(page, "eng").locator(".label").tap();
      await row(page, "pfx").locator(".label").tap();
      const after = await state();
      expect(after[2]).not.toBe(before[2]);
      expect(after[3]).not.toBe(before[3]);
      await expect(row(page, "fmtSay")).toHaveAttribute("role", "menuitemcheckbox"); // the level's switch under the boxes
      await expect(row(page, "fmtSay").getByTestId("row-switch")).toBeVisible();
      await page.getByRole("button", { name: "Back", exact: true }).first().tap();
      await page.getByRole("button", { name: "Back", exact: true }).first().tap();
      await row(page, "appearance").locator(".label").tap();
      await row(page, "theme").locator(".label").tap();
      await expect(sheet(page).getByRole("menuitemradio")).toHaveCount(3);
      await expect(sheet(page).getByRole("menuitem")).toHaveCount(0);
      await expect(row(page, "n62")).toHaveAttribute("aria-checked", "true");
      await expect(row(page, "n62").locator(".tick")).toHaveText("✓");
      for (const id of ["bw", "solarized"]) {
        await expect(row(page, id)).toHaveAttribute("aria-checked", "false");
        await expect(row(page, id).locator(".tick")).toHaveText("");
      }
    });

    test("Counters' values and Data's storage line are muted and a tap on them changes nothing; a setting's value keeps its colour", async ({ page }) => {
      const muted = await colour(page, "--muted", "");
      await go(page, ["counters"]);
      for (const id of ["presses", "taps", "presets", "since"]) {
        const v = row(page, id).getByTestId("sheet-value");
        expect(await colour(page, `[data-id="${id}"] [data-testid="sheet-value"]`, "color"), `${id}'s value`).toEqual(muted);
        const text = await v.innerText();
        await row(page, id).locator(".label").tap();
        await v.tap();
        if (id !== "presses" && id !== "taps") await expect(v).toHaveText(text); // (those two count the taps themselves)
        await expect(title(page)).toHaveText("Settings › Counters");
      }
      for (const [id, inner] of [["uses", "results"], ["uses", "bar"]] as const) {
        await row(page, id).locator(".label").tap();
        await row(page, inner).locator(".label").tap();
        await expect(sheet(page).getByTestId("sheet-value").first()).toBeVisible();
        const n = await sheet(page).getByTestId("sheet-value").count();
        for (let i = 0; i < n; i++)
          expect(await sheet(page).getByTestId("sheet-value").nth(i).evaluate((e) => getComputedStyle(e).color), `${inner} value ${i}`).toBe(`rgb(${muted.join(", ")})`);
        const before = await sheet(page).getByTestId("sheet-value").allInnerTexts();
        await sheet(page).getByTestId("sheet-value").first().tap();
        expect(await sheet(page).getByTestId("sheet-value").allInnerTexts()).toEqual(before);
        await page.getByRole("button", { name: "Back", exact: true }).first().tap();
        await page.getByRole("button", { name: "Back", exact: true }).first().tap();
      }
      await page.getByRole("button", { name: "Back", exact: true }).first().tap();
      // the section rows' own values are settings you change on the next page: not muted
      expect(await colour(page, '[data-id="counters"] [data-testid="sheet-value"]', "color")).not.toEqual(muted);
      await row(page, "data").locator(".label").tap();
      const store = row(page, "store");
      await expect(store).toBeVisible();
      expect(await colour(page, '[data-id="store"] .label', "color"), "the storage line").toEqual(muted);
      await store.locator(".label").tap();
      await expect(title(page)).toHaveText("Settings › Data");
      await expect(row(page, "backup")).toBeVisible();
    });

    test("Hand is a choice row: Right | Left as two buttons, a tap sets it and the sheet stays, ◀ ▶ still step it", async ({ page }) => {
      await go(page, ["appearance"]);
      const r = row(page, "hand");
      await expect(r.locator("[data-option]")).toHaveText(["Right", "Left"]);
      await expect(r.getByTestId("sheet-value")).toHaveCount(0);
      await expect(r.locator('[data-option="right"]')).toHaveAttribute("aria-pressed", "true");
      await r.locator('[data-option="left"]').tap();
      await expect(r.locator('[data-option="left"]')).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("html")).toHaveAttribute("data-hand", "left");
      await expect(title(page)).toHaveText("Settings › Appearance");
      await sheetKey(page, ["left"]); // the highlight is on Hand: ◀ steps back
      await expect(r.locator('[data-option="right"]')).toHaveAttribute("aria-pressed", "true");
      await sheetKey(page, ["right"]);
      await expect(r.locator('[data-option="left"]')).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("html")).toHaveAttribute("data-hand", "left");
    });

    // the switch's two states against the sheet's ground and the highlighted row's, in every family and mode (R12b's roles)
    test("a switch's on and off states stand at least 3:1 from --panel and --pick, in N62, Black & White and Solarized, Dark and Light, High contrast on and off", async ({ page }) => {
      test.setTimeout(120_000);
      await go(page, ["appearance"]);
      const off = '[data-id="plain"] [data-testid="row-switch"]';
      const on = '[data-id="shadow"] [data-testid="row-switch"]';
      for (const family of ["n62", "bw", "solarized"])
        for (const brightness of ["dark", "light"])
          for (const high of [false, true]) {
            await page.evaluate(
              ([f, b, hc]) => {
                const s = window.n62.session;
                s.settings.look = { ...s.settings.look, family: f, brightness: b, contrast: hc, shadow: true } as typeof s.settings.look;
                s.onLook?.({ ...s.settings.look });
              },
              [family, brightness, high] as const,
            );
            await expect(page.locator("html")).toHaveAttribute("data-family", family);
            await expect(page.locator("html")).toHaveAttribute("data-brightness", brightness);
            if (high) await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
            else await expect(page.locator("html")).not.toHaveAttribute("data-contrast", /./);
            await page.waitForTimeout(150); // the lazy theme file
            const [panel, pick] = [await colour(page, "--panel", ""), await colour(page, "--pick", "")];
            const [offEdge, onFill, onKnob] = [await colour(page, off, "border-top-color"), await colour(page, on, "background-color"), await colour(page, on, "border-top-color")];
            const tag = `${family} ${brightness}${high ? " HC" : ""}`;
            for (const [what, c] of [["off edge", offEdge], ["on fill", onFill]] as const)
              for (const [g, ground] of [["--panel", panel], ["--pick", pick]] as const)
                expect(contrast(c, ground), `${tag}: ${what} on ${g}`).toBeGreaterThanOrEqual(3);
            expect(onKnob).toEqual(onFill); // the on track is one colour to its edge
            expect(offEdge, `${tag}: off and on differ`).not.toEqual(onFill);
            const knobOn = await page.evaluate((s) => getComputedStyle(document.querySelector(s) as Element, "::after").backgroundColor, on);
            const k = (knobOn.match(/\d+/g) ?? []).map(Number) as Rgb;
            expect(contrast(k, onFill), `${tag}: the knob on the track`).toBeGreaterThanOrEqual(3);
          }
    });
  });
}
