// SPDX-License-Identifier: GPL-3.0-or-later
// R1098 (F673): a measured constant on a free key computes in Home. The key's chip carries the constant's basis leaves (G81), an
// object that left the store as a Svelte proxy, which postMessage to the engine's worker refuses (DataCloneError). The expected
// row is what the same line gives with the constant from Find: value, σ and mark alike. Real engine.
import { expect, test, type Page } from "@playwright/test";
import { open, relaunch, tap, waitStored } from "./helpers.ts";
import type * as Finder from "../src/find/finder.ts";

const ready = (page: Page) => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await ready(page);
});

/** The index's item `id`: on the free key U3 (as a slot's Find pick sets it), or on the line (as a Find pick puts it). */
async function use(page: Page, id: string, to: "key" | "line"): Promise<void> {
  await page.evaluate(async ([want, where]) => {
    const url = "/src/find/finder.ts";
    const f = (await import(/* @vite-ignore */ url)) as typeof Finder;
    const it = (await f.loadIndex(true)).byId.get(want as string);
    if (!it) throw new Error(`no ${want} in the index`);
    if (where === "line") f.putOnLine(window.n62.entry, it);
    else window.n62.userKeys.set("u3", "primary", f.bindingOf(it));
  }, [id, to] as const);
}

/** Enter, and the finished row as it is stored and as it is drawn, without what differs from run to run. */
async function enter(page: Page): Promise<{ row: Record<string, unknown>; shown: string }> {
  const n = await page.evaluate(() => window.n62.session.home.length);
  await tap(page, ["enter"]);
  await page.waitForFunction((was) => window.n62.session.home.length === was + 1 && window.n62.session.home[was]!.status !== "pending", n, { timeout: 20_000 });
  const row = await page.evaluate(() => {
    const { id: _i, uid: _u, at: _a, startedAt: _s, ms: _m, timings: _t, ...rest } = JSON.parse(JSON.stringify(window.n62.session.home.at(-1))) as Record<string, unknown>;
    return rest;
  });
  return { row, shown: (await page.locator(".row").last().innerText()).trim() };
}

const two = ["d2", "mul"];

for (const id of ["const:G", "const:m_e", "const:mu_B", "const:Z_0", "const:c"]) {
  test(`${id} on U3: U3 and 2×U3 give what Find's constant gives, before and after a relaunch`, async ({ page }) => {
    await use(page, id, "line");
    const alone = await enter(page);
    await tap(page, two);
    await use(page, id, "line");
    const twice = await enter(page);
    expect(alone.row["status"]).toBe("done");
    expect(twice.row["status"]).toBe("done");

    await use(page, id, "key");
    await tap(page, ["u3"]);
    expect(await enter(page)).toEqual(alone);
    await tap(page, [...two, "u3"]);
    expect(await enter(page)).toEqual(twice);

    await waitStored<Record<string, unknown>>(page, "userKeys", (v) => Object.keys(v), ["u3"]);
    const next = await relaunch(page, "");
    await ready(next);
    await expect(next.locator('[data-key="u3"]')).toHaveAttribute("data-user", "set");
    await tap(next, ["u3"]);
    expect(await enter(next)).toEqual(alone);
    await tap(next, [...two, "u3"]);
    expect(await enter(next)).toEqual(twice);
  });
}

test("control: G from a stored row, recalled after a relaunch, still computes", async ({ page }) => {
  await use(page, "const:G", "line");
  const first = await enter(page);
  expect(first.row["status"]).toBe("done");
  await waitStored<unknown[]>(page, "history", (v) => (v === undefined ? 0 : 1), 1).catch(() => undefined);
  await page.waitForTimeout(500);
  const next = await relaunch(page, "");
  await ready(next);
  await next.evaluate(() => {
    const row = window.n62.session.home.at(-1)!;
    window.n62.entry.set(window.n62.session.input(row), row.chips);
  });
  expect(await enter(next)).toEqual(first);
});

test("control: a formula, a text and a unit on a key; a preset and an edit redraw the keypad", async ({ page }) => {
  const u3 = page.locator('[data-key="u3"]');
  await page.evaluate(() => window.n62.userKeys.set("u3", "primary", { label: "root", action: { insert: "\\sqrt{#0}" } }));
  await expect(u3).toContainText("root");
  await tap(page, ["u3", "d4"]);
  expect((await enter(page)).row["text"]).toBe("2");
  await page.evaluate(() => window.n62.userKeys.set("u3", "primary", { label: "seven", action: { type: "7" } }));
  await expect(u3).toContainText("seven");
  await tap(page, ["u3"]);
  expect((await enter(page)).row["text"]).toBe("7");
  await use(page, "unit:N", "key");
  await expect(u3).toContainText("N");
  await tap(page, ["d2", "u3"]);
  await expect(page.locator('[data-testid="units-view"], [data-view="units"]').first()).toBeVisible();
  await page.evaluate(() => window.n62.userKeys.reset("u3"));
  await expect(u3).toHaveAttribute("data-user", "empty");
});
