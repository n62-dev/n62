// SPDX-License-Identifier: GPL-3.0-or-later
// R356 (docs/archive/name-rules.md): the parser reads every name token through the registry. The round trip continued from
// G394 (namestore.spec.ts): ΔT stored by key text, its pair committed and shown in Vars; after a relaunch ΔT·2 gives 10 and a
// hold on that input copies "ΔT·2"; in CAS a free σmax is drawn σmax from the registry. T1: Giac's own names typed as name
// tokens are refused with "X is Giac's own name" in Home, CAS and the unit view, never read as π, 12, 1e-12, ∞ or undef.
// The real engine (Giac's free test).
import { expect, test, type Page } from "@playwright/test";
import { finger } from "./core-lib.ts";
import { flick, lastResult, open, tap, unitsKey } from "./helpers.ts";

const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 30_000 });
const find = (page: Page) => page.getByTestId("find");
const lastRow = (page: Page) => page.evaluate(() => {
  const r = window.n62.session.items.at(-1);
  return r && { status: r.status, text: r.text, latex: r.resultLatex };
});
/** The line `latex` (as the keys type it), Enter. */
async function enter(page: Page, latex: string): Promise<void> {
  await page.evaluate((l) => window.n62.entry.set(l), latex);
  await tap(page, ["enter"]);
}
const T1 = ["PI", "Pi", "DIGITS", "Digits", "epsilon", "inf", "MAX", "mean"];

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await ready(page);
});

test("ΔT stored by key text: the pair is committed, Vars shows ΔT; after a relaunch ΔT·2 gives 10 and its input copies ΔT·2", async ({ page }) => {
  test.setTimeout(120_000);
  await page.evaluate(() => window.n62.entry.insert("5\\blacktriangleright\\operatorname{\\Delta T}"));
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.n62.session.userNames.map((n) => n.name))).toContain("DeltaT");
  await tap(page, ["vars"]);
  await expect(find(page).locator('[role="menuitem"][data-id="var:DeltaT"]')).toContainText("ΔT");
  await tap(page, ["esc"]);
  await expect(find(page)).toBeHidden();

  await page.waitForTimeout(900); // the history write is debounced
  await page.reload();
  await ready(page);
  await enter(page, "\\operatorname{\\Delta T}\\cdot2");
  await expect(lastResult(page)).toHaveAttribute("data-text", "10");

  await finger(page, "input:last", { ms: 700 }); // a hold on the input copies it as text
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("ΔT·2");

  // a free name token beside it (not stored: refused before R356) is read through the registry and its pair committed
  await enter(page, "\\operatorname{\\Delta T}_{1}+\\operatorname{\\Delta T}");
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done" });
  expect((await lastRow(page))?.text).toContain("DeltaT_1");
});

test("CAS: an ω_n row that stores nothing still copies ω_n after a relaunch (R1021)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.evaluate(() => window.n62.session.setView("cas"));
  await enter(page, "3\\cdot\\omega_{n}");
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "3*omega_n" });

  await page.waitForTimeout(900); // the history write is debounced
  await page.reload();
  await ready(page);
  // a row of its own, so the start's read and re-check have answered before the hold
  await enter(page, "1+1");
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "2" });
  await finger(page, ':nth-match([data-status="done"] .result, 1)', { ms: 700 });
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("ω_n");
});

test("CAS: a free σmax is drawn σmax from the registry, never sigmamax", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setView("cas"));
  await enter(page, "\\operatorname{\\sigma max}");
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "sigmamax" });
  expect((await lastRow(page))?.latex).toBe("\\operatorname{\\sigma max}");
  await expect(lastResult(page)).toContainText("σ");
});

for (const view of ["home", "cas"] as const)
  test(`T1 in ${view}: Giac's own names are refused with the reason, never read as Giac's value`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.evaluate((v) => window.n62.session.setView(v), view);
    for (const n of T1) {
      await enter(page, `\\operatorname{${n}}`);
      await expect.poll(() => lastRow(page)).toMatchObject({ status: "error", text: `${n} is Giac's own name` });
    }
  });

test("T1 in the unit view: each of Giac's own names is refused with the reason, no result", async ({ page }) => {
  test.setTimeout(180_000);
  for (const n of T1) {
    await page.evaluate((l) => window.n62.entry.set(l), `\\operatorname{${n}}\\cdot`);
    await tap(page, ["d3"]);
    await unitsKey(page);
    await tap(page, ["d9"]);
    await flick(page, "enter", "up");
    await expect(page.getByTestId("unit-message")).toHaveText(`${n} is Giac's own name`);
    await expect(page.getByTestId("unit-result")).toHaveCount(0);
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    await page.evaluate(() => window.n62.entry.clear());
  }
});
