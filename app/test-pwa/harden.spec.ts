// SPDX-License-Identifier: GPL-3.0-or-later
// A49: the web version survives updates and bad deploys. Production build only (npm run test:pwa). Expected values: derived
// (the rules in the package: manifest id, update line, hashed engine files, kill switch, missing chunk, persist).
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { check, engineReady, loadCore, replay, type CoreCase } from "../test/core-lib.ts";
import { open, tap } from "../test/helpers.ts";
import { writeServiceWorker } from "../vite-plugin-pwa-lite.ts";
import { serve, type Site } from "./site.ts";

const APP = process.cwd();
const DIST = join(APP, "dist");
const copies: string[] = []; // A69: every copy is removed in afterAll
const copyOf = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "pwa-site-"));
  copies.push(dir);
  cpSync(DIST, dir, { recursive: true });
  return dir;
};
test.afterAll(() => {
  for (const d of copies.splice(0)) rmSync(d, { recursive: true, force: true });
});
/** A second deploy: one changed file, the worker rewritten from it. */
function secondBuild(marker = "v2-marker"): string {
  const dir = copyOf();
  writeFileSync(join(dir, "index.html"), `${readFileSync(join(dir, "index.html"), "utf8")}<!-- ${marker} -->`);
  writeServiceWorker(APP, dir);
  return dir;
}
const precache = (sw: string): string[] => JSON.parse(/const PRECACHE = (\[.*\]);/.exec(sw)?.[1] ?? "[]") as string[];
const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
const swReady = (page: Page): Promise<unknown> => page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

test("the manifest's id is /", async ({ request }) => {
  const m = (await (await request.get("/manifest.webmanifest")).json()) as { id?: string };
  expect(m.id).toBe("/");
});

test("every engine file in the precache list carries its content hash", async ({ request }) => {
  const sw = await (await request.get("/sw.js")).text();
  const engine = precache(sw).filter((u) => u.startsWith("engine/"));
  expect(engine.length).toBe(2);
  for (const u of engine) {
    const m = /^engine\/giac\.([0-9a-f]{16})\.(mjs|wasm)$/.exec(u);
    expect(m, u).not.toBeNull();
    const body = await (await request.get(`/${u}`)).body();
    expect(createHash("sha256").update(body).digest("hex").slice(0, 16)).toBe(m?.[1]);
  }
});

test("the worker's install fails when an engine file is missing or its hash differs", async ({ page }) => {
  const site = await serve(copyOf());
  try {
    const engine = precache(readFileSync(join(site.root, "sw.js"), "utf8")).filter((u) => u.startsWith("engine/"));
    const wasm = engine.find((u) => u.endsWith(".wasm")) as string;
    const mjs = engine.find((u) => u.endsWith(".mjs")) as string;
    writeFileSync(join(site.root, "probe.html"), "<!doctype html><title>probe</title>");
    const install = async (): Promise<{ state: string; caches: string[] }> => {
      await page.goto(`${site.url}/probe.html`);
      return page.evaluate(async () => {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const worker = (reg.installing ?? reg.waiting ?? reg.active) as ServiceWorker;
        await new Promise<void>((done) => {
          const check = (): void => (worker.state === "activated" || worker.state === "redundant" ? done() : undefined);
          worker.addEventListener("statechange", check);
          check();
        });
        const state = worker.state;
        await reg.unregister();
        return { state, caches: await caches.keys() };
      });
    };
    site.tamper.set(`/${wasm}`, Buffer.from("not the engine"));
    expect(await install()).toEqual({ state: "redundant", caches: [] });
    site.tamper.set(`/${wasm}`, null);
    expect((await install()).state).toBe("redundant");
    site.tamper.delete(`/${wasm}`);
    site.tamper.set(`/${mjs}`, null);
    expect((await install()).state).toBe("redundant");
    site.tamper.clear();
    const ok = await install(); // untouched files: it installs
    expect(ok.state).toBe("activated");
    expect(ok.caches.length).toBe(1);
  } finally {
    await site.close();
  }
});

test.describe("on a site that can change", () => {
  let site: Site;
  test.beforeEach(async () => {
    site = await serve(copyOf());
  });
  test.afterEach(async () => {
    await site.close();
  });
  const visit = async (page: Page): Promise<void> => {
    await page.goto(`${site.url}/`);
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await ready(page);
    await swReady(page);
    // the page is controlled from its second load on: that is the page an update has to reach
    await page.reload();
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await ready(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  };

  test("a second build shows the update line; Restart loads the new version once, never by itself", async ({ page }) => {
    await visit(page);
    let loads = 0;
    page.on("load", () => loads++);
    await page.evaluate(() => ((window as unknown as { __old: number }).__old = 1));
    await page.evaluate(() => window.n62.entry.set("12+34", {}));
    site.root = secondBuild();
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
    const line = page.locator('[data-testid="update-note"]');
    await expect(line).toBeVisible({ timeout: 20_000 });
    await expect(line).toHaveAttribute("title", /new version/);
    expect(await line.evaluate((el) => el.closest(".stage") !== null && el.closest('[data-testid="bar"]') === null)).toBe(true); // a pill at the stage's top, not on the bar (R722)
    await page.waitForTimeout(1500);
    expect(loads).toBe(0); // nothing reloaded on its own; the user's line is still there
    expect(await page.evaluate(() => (window as unknown as { __old?: number }).__old)).toBe(1);
    expect(await page.evaluate(() => window.n62.entry.value)).toBe("12+34");

    await line.click();
    await page.waitForFunction(() => (window as unknown as { __old?: number }).__old === undefined);
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await page.waitForTimeout(1500);
    expect(loads).toBe(1);
    expect(await page.evaluate(() => fetch("/index.html").then((r) => r.text()))).toContain("v2-marker");
    expect(await page.evaluate(() => caches.keys().then((k) => k.length))).toBe(1);
    await expect(line).toHaveCount(0);
  });

  test("two deploys while the tab stays open: Restart acts on the newest worker and loads the second version", async ({ page }) => {
    await visit(page);
    const update = (): Promise<unknown> => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
    site.root = secondBuild("v2-marker");
    await update();
    const line = page.locator('[data-testid="update-note"]');
    await expect(line).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => ((window as unknown as { __w1: ServiceWorker }).__w1 = r?.waiting as ServiceWorker)));
    site.root = secondBuild("v3-marker");
    await update();
    // the first waiting worker is gone (redundant); the line stays up and now belongs to the second
    await page.waitForFunction(() => (window as unknown as { __w1: ServiceWorker }).__w1.state === "redundant", undefined, { timeout: 20_000 });
    await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => r?.waiting?.state === "installed"));
    await expect(line).toBeVisible();
    await Promise.all([page.waitForEvent("load", { timeout: 20_000 }), line.click()]);
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    expect(await page.evaluate(() => fetch("/index.html").then((r) => r.text()))).toContain("v3-marker");
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await expect(line).toHaveCount(0);
  });

  test("the kill-switch worker, served at the same path, unregisters itself, clears our caches and leaves a working page", async ({ page }) => {
    await visit(page);
    expect(await page.evaluate(() => caches.keys().then((k) => k.length))).toBe(1);
    site.tamper.set("/sw.js", readFileSync(join(APP, "pwa/kill/sw.js")));
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length + (await caches.keys()).length), { timeout: 20_000 })
      .toBe(0);
    await page.reload();
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await page.evaluate(() => window.n62.entry.ready);
    await ready(page);
    await tap(page, ["d1", "add", "d1", "enter"]);
    await expect(page.locator('[data-testid="result"] .result').last()).toHaveAttribute("data-text", "2");
  });

  // A296: the old worker serves the open page while the kill worker deletes our caches; its fetch handler must not make the
  // cache again (caches.open(CACHE) creates a cache that is gone; an empty n62-… would stay).
  test("the worker's fetch handler does not make a cache that is gone", async ({ page }) => {
    await visit(page);
    await page.waitForLoadState("networkidle"); // the page's own lazy loads are done: a load in flight can make the cache again
    expect(await page.evaluate(() => caches.keys().then((k) => k.length))).toBe(1);
    await page.evaluate(() => caches.keys().then((k) => Promise.all(k.map((n) => caches.delete(n)))));
    // the old worker answers the page's requests from the network now, and makes no cache
    expect(await page.evaluate(() => fetch("/manifest.webmanifest?x=1").then((r) => r.status))).toBe(200);
    expect(await page.evaluate(() => fetch("/index.html").then((r) => r.status))).toBe(200);
    expect(await page.evaluate(() => caches.keys())).toEqual([]);
  });
});

test.describe("a lazy chunk that is gone after a deploy", () => {
  test.use({ serviceWorkers: "block" });
  const chunk = (): string => {
    const m = JSON.parse(readFileSync(join(DIST, ".vite/manifest.json"), "utf8")) as Record<string, { file: string }>;
    return (m["src/apps/function/index.ts"] as { file: string }).file;
  };

  test("makes the page reload once and then work", async ({ page }) => {
    let gone = false; // the old deploy's file is gone until the page has reloaded: then the new deploy's index names the new file
    let loads = 0;
    page.on("load", () => {
      if (++loads > 1) gone = false;
    });
    await page.route(`**/${chunk()}`, (route) => (gone ? route.fulfill({ status: 404 }) : route.continue()));
    await open(page, "");
    await ready(page);
    gone = true; // armed after the start, which may fetch the chunk when idle
    const reloaded = page.waitForEvent("load");
    void page.evaluate(() => window.n62.shell.open("function")).catch(() => {});
    await reloaded;
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await ready(page);
    await page.evaluate(() => window.n62.shell.open("function"));
    await expect(page.locator('[data-app="function"]')).toBeVisible();
    expect(loads).toBe(2);
  });

  test("reloads only once when the chunk stays gone", async ({ page }) => {
    await page.route(`**/${chunk()}`, (route) => route.fulfill({ status: 404 }));
    let loads = 0;
    page.on("load", () => loads++);
    await open(page, "");
    await ready(page);
    void page.evaluate(() => window.n62.shell.open("function")).catch(() => {});
    await expect.poll(() => loads, { timeout: 10_000 }).toBe(2);
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await ready(page);
    void page.evaluate(() => window.n62.shell.open("function")).catch(() => {});
    await page.waitForTimeout(2500);
    expect(loads).toBe(2); // the session flag stops the loop
  });
});

test("navigator.storage.persist() is asked once, after the first stored value", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = navigator.storage.persist.bind(navigator.storage);
    navigator.storage.persist = () => {
      sessionStorage.setItem("__persist", String(Number(sessionStorage.getItem("__persist") ?? "0") + 1));
      return orig();
    };
  });
  const asked = (): Promise<number> => page.evaluate(() => Number(sessionStorage.getItem("__persist") ?? "0"));
  await open(page, "");
  await ready(page);
  await tap(page, ["d1", "add", "d1", "enter"]);
  await expect.poll(asked, { timeout: 10_000 }).toBe(1);
  await page.reload();
  await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
  await ready(page);
  await tap(page, ["d2", "add", "d2", "enter"]);
  await page.waitForTimeout(1500);
  expect(await asked()).toBe(1);
});

// A204: the Content-Security-Policy of the built page (same origin only). Expected values: derived (the package's list of
// what the policy blocks and what must go on working). The engine worker takes its policy from its own response headers,
// which a static host does not set: only the page is checked.
interface Violation {
  directive: string;
  blocked: string;
}
declare global {
  interface Window {
    __violations: Violation[];
    __ran?: string[];
  }
}
/** Every violation the page reports from its first byte on (an init script is not under the page's policy). */
const listen = (page: Page): Promise<unknown> => (page.on("console", (m) => m.text().startsWith("CSPDBG") && process.stdout.write(m.text() + "\n")),
  page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener("securitypolicyviolation", (e) => (console.log(`CSPDBG ${e.effectiveDirective} ${e.blockedURI.slice(0, 20)} ${e.sourceFile}:${e.lineNumber}:${e.columnNumber}`), window.__violations.push({ directive: e.effectiveDirective, blocked: e.blockedURI })));
  }));
const violations = (page: Page): Promise<Violation[]> => page.evaluate(() => window.__violations);

test.describe("Content-Security-Policy", () => {
  test.use({ serviceWorkers: "block" });

  test("the built page carries a policy, right after the charset", async ({ page }) => {
    await open(page, "");
    const head = await page.evaluate(() => Array.from(document.head.children).slice(0, 2).map((e) => [e.getAttribute("http-equiv") ?? (e.hasAttribute("charset") ? "charset" : e.tagName), e.getAttribute("content") ?? ""]));
    expect(head.map((h) => h[0])).toEqual(["charset", "Content-Security-Policy"]);
    const rules: Record<string, string[]> = {};
    for (const rule of (head[1]?.[1] ?? "").split(";")) {
      const [name = "", ...from] = rule.trim().split(" ");
      rules[name] = from;
    }
    expect(rules["default-src"]).toEqual(["'self'"]);
    expect(rules["connect-src"]).toEqual(["'self'"]);
    expect(rules["object-src"]).toEqual(["'none'"]);
    expect(rules["base-uri"]).toEqual(["'self'"]);
    const scripts = rules["script-src"] ?? [];
    expect(scripts.filter((s) => !s.startsWith("'sha256-"))).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(scripts.filter((s) => s.startsWith("'sha256-"))).toHaveLength(2); // the stored look and the browser check
  });

  test("a script or a handler added at run time does not run", async ({ page }) => {
    await listen(page);
    await open(page, "");
    await page.evaluate(() => {
      window.__ran = [];
      const s = document.createElement("script");
      s.textContent = "window.__ran.push('script')";
      document.head.append(s);
      const d = document.createElement("div");
      d.innerHTML = '<img src="data:," onerror="window.__ran.push(\'handler\')">'; // markup as {@html} puts it in
      document.body.append(d);
    });
    await expect.poll(async () => (await violations(page)).map((v) => v.directive).sort()).toEqual(["script-src-attr", "script-src-elem"]);
    expect(await page.evaluate(() => window.__ran)).toEqual([]);
  });

  test("a request to another origin is blocked", async ({ page }) => {
    let reached = 0; // answered here: no test goes to the network
    await page.route("https://example.org/**", (route) => (reached++, route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body: "x" })));
    await listen(page);
    await open(page, "");
    expect(await page.evaluate(() => fetch("https://example.org/").then(() => "sent", () => "blocked"))).toBe("blocked");
    await expect.poll(() => violations(page)).toEqual([{ directive: "connect-src", blocked: "https://example.org/" }]);
    expect(reached).toBe(0);
  });

  // Controls: they pass without the policy too, and must go on passing with it, with no violation at all.
  const clean = async (page: Page): Promise<void> => {
    // every font of the page, used or not: a font Vite inlined as data: would be refused only when first drawn
    await page.evaluate(() => Promise.all(Array.from(document.fonts, (f) => f.load().catch(() => undefined))));
    expect(await violations(page)).toEqual([]);
  };

  for (const id of ["c13", "c46", "c67"])
    test(`control ${id}: ${id === "c13" ? "a Home result" : id === "c46" ? "a plot" : "a unit result"}`, async ({ page }) => {
      const c = loadCore().find((x) => x.id === id) as CoreCase;
      await listen(page);
      await open(page, "");
      await engineReady(page);
      await replay(page, c.keys);
      await check(page, c.expect, c.id);
      if (id === "c46") {
        // the curve itself, not only the engine's readout: both of its functions are made on the page, and it has points
        // (x² − 2 at 1.5); then a pan, which draws it again
        const curve = (): Promise<{ x: number | undefined; y: number | undefined; drawn: number }> =>
          page.evaluate(() => {
            type Curve = { elType: string; X(t: number): number; Y(t: number): number; points: { usrCoords: number[] }[] };
            const c = (window.n62.plot.board as unknown as { objectsList: Curve[] }).objectsList.find((o) => o.elType === "curve");
            return { x: c?.X(1.5), y: c?.Y(1.5), drawn: c?.points.filter((p) => p.usrCoords.every(Number.isFinite)).length ?? 0 };
          });
        await expect.poll(async () => (await curve()).drawn).toBeGreaterThan(50);
        expect(await curve()).toMatchObject({ x: 1.5, y: 0.25 });
        const box = await page.locator(".board").boundingBox();
        if (!box) throw new Error("no board");
        await page.mouse.move(box.x + box.width / 3, box.y + box.height / 3);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
        await page.mouse.up();
        await page.mouse.wheel(0, -200);
      }
      await clean(page);
    });

  test("control: Find opens and finds", async ({ page }) => {
    await listen(page);
    await open(page, "");
    await tap(page, ["math", "tmpl"]);
    await expect(page.getByTestId("find").locator('[data-id="const:c"]')).toBeVisible(); // the fetched index
    await clean(page);
  });

  test("control: a stored theme's stylesheet is linked and loaded by the inline script alone", async ({ page }) => {
    await listen(page);
    await page.addInitScript(() => localStorage.setItem("n62.look", JSON.stringify({ family: "solarized", brightness: "dark" })));
    await page.route("**/assets/*.js", (route) => route.abort()); // no bundle: what is linked, the inline script linked
    await page.goto("/");
    await expect.poll(() => page.evaluate(() => Array.from(document.styleSheets).some((s) => /\/solarized-[\w-]+\.css$/.test(s.href ?? "") && s.cssRules.length > 0))).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("data-family", "solarized");
    expect(await violations(page)).toEqual([]);
  });

  test("control: Report a problem opens its link", async ({ page, context }) => {
    await context.route("https://github.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>form</title>" }));
    await listen(page);
    await open(page, "");
    await tap(page, ["help"]);
    const menu = page.getByTestId("menu");
    await menu.locator('[data-id="help"]').tap();
    const popup = page.waitForEvent("popup");
    await menu.locator('[data-id="report"]').tap();
    expect((await popup).url()).toMatch(/^https:\/\/github\.com\/n62-dev\/n62\/issues\/new\?template=bug\.yml&/);
    await clean(page);
  });
});
