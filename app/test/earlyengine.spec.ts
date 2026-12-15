// SPDX-License-Identifier: GPL-3.0-or-later
// G863 (A294): the page asks for the engine's wasm before the first frame and hands the compiled module to the worker;
// the worker asks for no loader and no wasm of its own, and a restart asks for nothing again. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";

/** The requests for the engine's files under engine/, the worker's included. */
function engineRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    const m = /\/engine\/(giac[^/?]*\.(?:mjs|wasm))/.exec(r.url());
    if (m) seen.push(m[1]!);
  });
  return seen;
}

const ready = (page: Page) => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 60_000 });

async function answers(page: Page): Promise<void> {
  await tap(page, ["d7", "enter"]);
  await expect.poll(() => page.evaluate(() => window.n62.session.items.length), { timeout: 30_000 }).toBeGreaterThan(0);
}

test("the wasm is asked for before the first frame, once, and the worker asks for no loader", async ({ page }) => {
  await page.addInitScript(() => {
    const order: string[] = [];
    Object.assign(window, { startOrder: order });
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (String(input).endsWith(".wasm")) order.push("wasm");
      return real(input, init);
    };
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => {
      order.push("frame");
      return frame(f);
    };
  });
  const asked = engineRequests(page);
  await open(page, "");
  await ready(page);
  const order = await page.evaluate(() => (window as unknown as { startOrder: string[] }).startOrder);
  expect(order[0]).toBe("wasm");
  expect(asked).toEqual(["giac.wasm"]);
  await answers(page);
  // Cancel's restart: the page's module again
  await page.evaluate(() => window.n62.calc.cancel());
  await ready(page);
  expect(asked).toEqual(["giac.wasm"]);
});

test("control: the page's own fetch fails: the worker fetches the wasm and the engine starts", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => (String(input).endsWith(".wasm") ? Promise.reject(new TypeError("no")) : real(input, init));
  });
  const asked = engineRequests(page);
  await open(page, "");
  await ready(page);
  expect(asked.filter((f) => f.endsWith(".wasm"))).toEqual(["giac.wasm"]);
  await answers(page);
});

test("control: the page's compile fails: the engine starts on the worker's own", async ({ page }) => {
  await page.addInitScript(() => {
    WebAssembly.compileStreaming = () => Promise.reject(new TypeError("no"));
  });
  await open(page, "");
  await ready(page);
  await answers(page);
});
