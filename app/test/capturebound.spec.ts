// SPDX-License-Identifier: GPL-3.0-or-later
// G922 (F630): with a := 7 and f(x) := a·x, a line or a definition that would hand f another a is refused with its words,
// in Home and in CAS (the real engine); the variable of an integral or a limit keeps its answer. Values derived.
import { expect, test, type Page } from "@playwright/test";
import { lastResult, open } from "./helpers.ts";

const rows = (page: Page) => page.locator('[data-status="done"], [data-status="error"]');
const userNames = (page: Page): Promise<string[]> => page.evaluate(() => window.n62.session.userNames.map((n) => n.name));

/** Enter `latex` and wait for the n-th row. */
async function run(page: Page, latex: string, n: number): Promise<void> {
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect(rows(page)).toHaveCount(n);
}

const F = "f\\left(1\\right)";
const REFUSED: [string, string][] = [
  [`\\operatorname{map}\\left(\\left[1,2\\right],a\\rightarrow ${F}\\right)`, "f reads a, which this line binds: rename one"],
  [`\\operatorname{makelist}\\left(a\\rightarrow ${F},1,3\\right)`, "f reads a, which this line binds: rename one"],
  ["\\operatorname{ap}\\left(f,3\\right)", "f reads a, which ap binds: rename one"],
  [`h\\left(n\\right):=\\left(a\\rightarrow ${F}+a\\right)\\left(n\\right)`, "f reads a, which h binds: rename one"],
  [`h\\left(n\\right):=\\operatorname{makelist}\\left(a\\rightarrow ${F},1,n\\right)`, "f reads a, which h binds: rename one"],
];
const KEPT: [string, string, string][] = [
  // [input, Home, CAS]
  [`\\operatorname{int}\\left(${F},a,0,3\\right)`, "4.5", "9/2"],
  [`\\operatorname{limit}\\left(${F},a,3\\right)`, "3", "3"],
  [`\\operatorname{sum}\\left(${F},a,1,3\\right)`, "21", "21"],
  ["\\operatorname{map}\\left(\\left[1,2\\right],t\\rightarrow t^2\\right)", "[1,4]", "[1,4]"],
];

for (const view of ["home", "cas"] as const) {
  test(`${view}: a bound name that a called function reads is refused, nothing stored; an operator's variable is not`, async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate((v) => window.n62.session.setView(v), view);
    await run(page, "a:=7", 1);
    await run(page, "f\\left(x\\right):=a\\cdot x", 2);
    await run(page, "\\operatorname{ap}\\left(q,a\\right):=q\\left(1\\right)+a", 3);
    const names = await userNames(page);
    let n = 3;
    for (const [latex, why] of REFUSED) {
      await run(page, latex, ++n);
      await expect(rows(page).nth(n - 1), latex).toContainText(why);
      expect(await userNames(page)).toEqual(names);
    }
    for (const [latex, home, cas] of KEPT) {
      await run(page, latex, ++n);
      await expect(lastResult(page), latex).toHaveAttribute("data-text", view === "home" ? home : cas);
    }
  });
}
