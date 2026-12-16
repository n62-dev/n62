// SPDX-License-Identifier: GPL-3.0-or-later
// A271: with nothing open the Android shell (MainActivity.installBack) asks the page `window.n62RootBack()`: the first back at
// Home or CAS shows "Press back again to leave" and answers "stay", a second inside 2 s answers "leave" (the activity then
// finishes). The window is the page's (clipboard/actions.svelte.ts), so a notice is never skipped; a layer opening or closing
// and the app going to the background start it again. The shell's side (canGoBack first, no answer leaves) is in the device
// check of A271. The fake engine, 412 × 839.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 839 } });

type Answer = "stay" | "leave";
const ask = (p: Page): Promise<Answer> => p.evaluate(() => (window as unknown as { n62RootBack: () => Answer }).n62RootBack());
const notice = (p: Page) => p.getByRole("status").filter({ hasText: "Press back again to leave" });
/** The clipboard chunk idle-loads once the engine is ready: until then back leaves as today. */
const ready = (p: Page) => p.waitForFunction(() => typeof (window as unknown as { n62RootBack?: unknown }).n62RootBack === "function");

test.beforeEach(async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
  await ready(page);
});

test("(a) Home: the first call shows the notice and stays, a second inside 2 s leaves, after 2.5 s it stays again", async ({ page }) => {
  expect(await ask(page)).toBe("stay");
  await expect(notice(page)).toBeVisible();
  expect(await ask(page)).toBe("leave");
  await page.waitForTimeout(2500);
  expect(await ask(page)).toBe("stay");
  await expect(notice(page)).toBeVisible();
});

test("(b) CAS is a root like Home: the same two answers", async ({ page }) => {
  await tap(page, ["@cas"]);
  expect(await page.evaluate(() => window.n62.session.view)).toBe("cas");
  expect(await ask(page)).toBe("stay");
  await expect(notice(page)).toBeVisible();
  expect(await ask(page)).toBe("leave");
});

test("(c) a layer opening and closing starts the window again", async ({ page }) => {
  expect(await ask(page)).toBe("stay");
  await tap(page, ["shift"]); // a layer (backLayer.ts)
  await page.goBack(); // the shell's back closes it; the call is not reached
  await expect.poll(() => page.evaluate(() => window.n62.session.shift)).toBe(false);
  expect(page.url()).toContain("engine=fake");
  expect(await ask(page)).toBe("stay"); // the window was reset, not "leave"
  expect(await ask(page)).toBe("leave");
});

/** Ask once ("stay"), open a layer, close it with the shell's back, check the app is still here and the window has started
 *  again: "stay", then "leave". A layer that skipped openLayer, its release or the popstate would answer "leave" at once. */
async function resets(page: Page, open: () => Promise<void>, closed: () => Promise<unknown>): Promise<void> {
  expect(await ask(page)).toBe("stay");
  await open();
  await page.goBack();
  await closed();
  expect(page.url()).toContain("engine=fake");
  expect(await ask(page)).toBe("stay");
  expect(await ask(page)).toBe("leave");
}

test("(c2) a sheet (☰) closed by back starts the window again", async ({ page }) => {
  const sheet = page.getByTestId("menu");
  await resets(
    page,
    async () => {
      await tap(page, ["@menu"]);
      await expect(sheet).toBeVisible();
    },
    () => expect(sheet).toHaveCount(0),
  );
});

test("(c3) a picked row dropped by back starts the window again", async ({ page }) => {
  const picked = page.locator('[data-selected="true"]');
  await tap(page, ["d2", "add", "d3", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await resets(
    page,
    async () => {
      await tap(page, ["up"]);
      await expect(picked).toHaveCount(1);
    },
    () => expect(picked).toHaveCount(0),
  );
});

test("(c4) an app (Function) closed by back starts the window again", async ({ page }) => {
  await resets(
    page,
    async () => {
      await tap(page, ["@symb"]);
      await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    },
    () => expect.poll(() => page.evaluate(() => window.n62.shell.app)).toBeNull(),
  );
});

test("(d) the app going to the background starts the window again", async ({ page }) => {
  expect(await ask(page)).toBe("stay");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
  });
  expect(await ask(page)).toBe("stay");
});
