// SPDX-License-Identifier: GPL-3.0-or-later
// A318 (F614): a system font-size or Bold-text change with N62 in front keeps the page (no reload), the half-typed line and an
// open sheet, and the app is drawn at the new size. Run by `tools/fontscale-device.sh --change` (which holds the device lock and
// puts both settings back). Nothing is attached while a setting changes (adb only, as the tester did): a page that is watched
// over CDP hears other events than one that is not.
import { execFileSync } from "node:child_process";
import { _android as android, expect, test, type AndroidDevice, type Page } from "@playwright/test";
import { flick, tap, unitsKey } from "../test/helpers.ts";
import { installTouchTap } from "./touch-tap.ts";
import { closeSheet, measure } from "./fontscale-lib.ts";

const PKG = "dev.n62.calc"; // our app only (docs/shifts/rules.md section 3)
const serial = process.env["ANDROID_SERIAL"] ?? "";
const shell = (cmd: string): string => execFileSync("adb", ["-s", serial, "shell", cmd], { encoding: "utf8", timeout: 30_000 }).trim();
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

let device: AndroidDevice | undefined;

async function attach(): Promise<Page> {
  const found = (await android.devices()).find((d) => d.serial() === serial);
  if (!found) throw new Error(`device ${serial} not attached`);
  device = found;
  const page = await (await device.webView({ pkg: PKG }, { timeout: 30_000 })).page();
  installTouchTap(page);
  await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined, undefined, { timeout: 30_000 });
  return page;
}
async function detach(): Promise<void> {
  await device?.close();
  device = undefined;
}

/** What the page is (the mark set on it, its start time) and what it shows: the line, the text zoom, every fitted size. */
const look = (page: Page) =>
  page.evaluate(() => ({
    mark: (window as { a318?: true }).a318 === true,
    started: performance.timeOrigin,
    line: window.n62.entry.value,
    zoom: parseFloat(getComputedStyle(document.body).fontSize) / 16,
    fitted: [...document.querySelectorAll<HTMLElement>(".pad [data-fit], [data-testid='bar'] *")].map(
      (el) => `${el.textContent?.trim() ?? ""} ${el.style.fontSize}${el.hidden ? " hidden" : ""}${el.hasAttribute("data-cut") ? " cut" : ""}`,
    ),
  }));

/** Change one system setting with nothing attached, then look at the page again. */
async function change(put: string): Promise<Page> {
  await detach();
  shell(put);
  await sleep(3000); // a recreate and the reload take about a second on the emulator
  const page = await attach();
  await page.waitForTimeout(500); // the refit
  return page;
}

test.afterAll(async () => {
  await detach().catch(() => undefined);
  shell(`am force-stop ${PKG}`);
});

/** The unit view's row of unit chips: how far it passes its box, and how many chips it shows. */
const chips = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector<HTMLElement>(".alts");
    return row && { over: Math.max(0, row.scrollWidth - row.clientWidth - 1), shown: row.querySelectorAll(".alt:not(.more):not([hidden])").length };
  });

test("a font-size or Bold-text change keeps the page, the line, an open sheet and the unit view", async () => {
  expect(serial, "ANDROID_SERIAL").not.toBe("");
  // tools/fontscale-device.sh's rule, here too, before any setting changes (a run of this file without the script)
  if (!serial.startsWith("emulator-") && process.env["FONTSCALE_DEVICE_OK"] !== "1")
    throw new Error(`${serial} is not an emulator: changing its settings needs the owner's word (FONTSCALE_DEVICE_OK=1)`);
  const api = Number(shell("getprop ro.build.version.sdk"));
  shell("settings put system font_scale 1.0");
  if (api >= 31) shell("settings put secure font_weight_adjustment 0");
  shell(`pm clear ${PKG}`);
  shell(`am start -n ${PKG}/.MainActivity`);
  let page = await attach();
  await page.getByTestId("tips").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByTestId("tips-got-it").tap();
  await page.getByTestId("tips").waitFor({ state: "detached", timeout: 10_000 });
  for (const key of ["d5", "add", "d2"]) await page.locator(`[data-key="${key}"]`).tap();
  await page.evaluate(() => ((window as { a318?: true }).a318 = true));
  await page.waitForTimeout(800);
  const first = await look(page);
  expect(first).toMatchObject({ mark: true, line: "5+2", zoom: 1 });
  const same = { mark: true, started: first.started, line: "5+2" };

  page = await change("settings put system font_scale 1.3");
  expect(await look(page), "font_scale 1.3").toMatchObject({ ...same, zoom: 1.3 });
  expect((await measure(page)).out, "the fit at 1.3").toEqual([]);

  page = await change("settings put system font_scale 1.0");
  expect(await look(page), "font_scale back to 1.0: every size as at the start").toEqual(first);

  // an open sheet stays open and its rows are fitted at the new size
  await page.getByTestId("chip-format").tap();
  await expect(page.locator('[role="menu"]').first()).toBeVisible();
  page = await change("settings put system font_scale 2.0");
  await expect(page.locator('[role="menu"]').first(), "the sheet at 2.0").toBeVisible();
  expect(await look(page), "font_scale 2.0").toMatchObject({ ...same, zoom: 2 });
  expect((await measure(page)).out, "the fit at 2.0, sheet open").toEqual([]);
  page = await change("settings put system font_scale 1.0");
  await closeSheet(page);
  await page.waitForTimeout(500);
  expect(await look(page), "back to 1.0 after the sheet").toEqual(first);

  // the unit view stays, its chips fitted again
  await unitsKey(page, 15_000);
  await tap(page, ["d9", "enter", "d9"]);
  await flick(page, "enter", "up");
  await expect(page.locator(".alts .alt").first()).toBeVisible();
  const small = await chips(page);
  expect(small?.over, "chips at 1.0").toBe(0);
  page = await change("settings put system font_scale 2.0");
  expect(await page.evaluate(() => window.n62.unitView !== undefined), "the unit view at 2.0").toBe(true);
  expect((await chips(page))?.over, "chips at 2.0").toBe(0);
  expect((await measure(page)).out, "the fit at 2.0 in Units").toEqual([]);
  page = await change("settings put system font_scale 1.0");
  expect(await chips(page), "chips back at 1.0").toEqual(small);
  expect((await look(page)).mark, "no reload so far").toBe(true);
  // back to Home's line for the Bold-text checks
  await page.locator('[data-testid="tab-home"]').tap();
  await expect.poll(() => page.evaluate(() => window.n62.entry.value)).toBe("5+2");

  if (api >= 31) {
    page = await change("settings put secure font_weight_adjustment 300");
    expect(await look(page), "Bold text on").toMatchObject(same);
    page = await change("settings put secure font_weight_adjustment 0");
    expect(await look(page), "Bold text off").toMatchObject(same);
  }
});
