// SPDX-License-Identifier: GPL-3.0-or-later
// A32: the core list (tests/core/core.yaml) on a device's WebView, attached over adb. The same replay and check as
// test/core.spec.ts (R74); only the page differs. Needs the test build (build.sh --test: WebView debugging on) installed;
// tools/core-device.sh holds the device lock and keeps the screen awake around it.
import { _android as android, expect, test, type AndroidDevice, type Page } from "@playwright/test";
import { HINTS_SEEN } from "../src/state/hints.ts";
import { stamp } from "../src/state/storage.ts";
import { TIPS_SEEN } from "../src/state/tips.ts";
import { HINTS } from "../src/views/hintRegistry.ts";
import { check, engineReady, loadCore, replay } from "../test/core-lib.ts";
import { NATIVE_PLUGINS, backProblem, pluginProblem, planDevice } from "./core-plan.ts";
import { installTouchTap } from "./touch-tap.ts";

const PKG = "dev.n62.calc"; // our app only (docs/shifts/rules.md section 3)
const plan = planDevice(loadCore());

let device: AndroidDevice;

/** The app's WebView page once it is up: a force-stop and a start, or a start after `pm clear`. */
async function launch(): Promise<Page> {
  await device.shell(`am start -n ${PKG}/.MainActivity`);
  const view = await device.webView({ pkg: PKG }, { timeout: 30_000 });
  const page = await view.page();
  installTouchTap(page);
  await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined, undefined, { timeout: 30_000 });
  await engineReady(page);
  // R139: a plugin name that differs between the JS and the APK is a silent fallback; failing here turns every case red, which the
  // night's CORE DEVICE count and case list report (a test with a non-case title would not reach them)
  const problem = pluginProblem(await page.evaluate((names) => {
    const cap = (window as unknown as { Capacitor?: { isPluginAvailable(n: string): boolean } }).Capacitor;
    return names.map((n) => [n, cap?.isPluginAvailable(n) ?? false] as const);
  }, NATIVE_PLUGINS));
  if (problem !== null) throw new Error(problem);
  return page;
}

/**
 * A fresh state: our app's data cleared (pm clear stops the app too), then a cold start. A fresh profile has not seen the
 * first-start tips (R15c4), so the overlay is due and takes the case's first key or tap; close it with "Got it" first.
 * It has not seen the one-time hints either (R882): units.first's card (R1043: it waits for a press, which does its job) would
 * stand over the history at the first open of Units, so every HINTS id is stored as seen and the app started again, which
 * reads that record (R1011f2).
 * Only here: a relaunch calls launch() alone, the flags are stored by then.
 */
async function fresh(): Promise<Page> {
  await device.shell(`pm clear ${PKG}`);
  let page = await launch();
  const tips = page.getByTestId("tips");
  await tips.waitFor({ state: "visible", timeout: 15_000 });
  await page.getByTestId("tips-got-it").tap();
  await tips.waitFor({ state: "detached", timeout: 10_000 });
  // the app's own write of the tips' flag must be in before the stop below, or the tips come back
  await expect.poll(() => storedValue(page, TIPS_SEEN)).toBeDefined();
  const ids = HINTS.map((h) => h.id);
  await store(page, HINTS_SEEN, stamp(ids));
  await device.shell(`am force-stop ${PKG}`);
  page = await launch();
  expect(await storedValue(page, HINTS_SEEN)).toEqual(expect.objectContaining({ value: expect.arrayContaining(ids) }));
  return page;
}

test.beforeAll(async () => {
  const serial = process.env["ANDROID_SERIAL"];
  if (!serial) throw new Error("ANDROID_SERIAL is not set");
  const all = await android.devices();
  const found = all.find((d) => d.serial() === serial);
  if (!found) throw new Error(`device ${serial} not attached (seen: ${all.map((d) => d.serial()).join(", ") || "none"})`);
  device = found;
});
test.afterAll(async () => {
  await device?.shell(`am force-stop ${PKG}`).catch(() => undefined);
  await device?.close().catch(() => undefined);
});

/** The record under `key` in the app's store (IndexedDB n62, store kv), stamp and all; undefined: nothing stored. */
async function storedValue(page: Page, key: string): Promise<unknown> {
  return page.evaluate(
    (key) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open("n62");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("kv")) return resolve(undefined);
          const r = db.transaction("kv").objectStore("kv").get(key);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        };
      }),
    key,
  );
}

/** Put `record` under `key` in the app's store, as its kv writer does; done once the transaction committed. */
async function store(page: Page, key: string, record: unknown): Promise<void> {
  await page.evaluate(
    ([key, record]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("n62");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("kv", "readwrite");
          tx.objectStore("kv").put(record, key as string);
          tx.oncomplete = () => resolve();
          tx.onerror = tx.onabort = () => reject(tx.error);
        };
      }),
    [key, record] as const,
  );
}

/** The stored `defs` record as one line (cut to 400 characters); "(no entry)" or "(page gone)". */
async function storedDefs(page: Page): Promise<string> {
  return storedValue(page, "defs")
    .then((v) => (v === undefined ? "(no entry)" : JSON.stringify(v).slice(0, 400)))
    .catch(() => "(page gone)");
}

const title = (c: { id: string; title: string; known?: string; needs?: string }): string =>
  `${c.id} ${c.title}${c.known ? ` [known ${c.known}]` : ""}${c.needs ? ` [needs ${c.needs}]` : ""}`;

test.describe("core list on the device", () => {
  for (const c of [...plan.active, ...plan.known, ...plan.needs].sort((a, b) => a.id.localeCompare(b.id))) {
    test(title(c), async () => {
      test.skip(c.needs !== undefined, `needs ${c.needs}`);
      if (c.known !== undefined) test.fail(true, `known ${c.known}`);
      let page = await fresh();
      try {
        page = await replay(page, c.keys, {
          back: async () => {
            await device.shell("input keyevent 4"); // the real KEYCODE_BACK
            // R700 (F381): a Back that left the app moves the task to the launcher, and the WebView still answers: ask Android who is in front
            await new Promise((done) => setTimeout(done, 700));
            const problem = backProblem((await device.shell("dumpsys activity activities")).toString(), PKG);
            if (problem !== null) throw new Error(problem);
          },
          relaunch: async () => {
            await device.shell(`am force-stop ${PKG}`); // the real stop and start; the data stays
            page = await launch();
            return page;
          },
        });
        await check(page, c.expect, c.id);
      } catch (e) {
        // what the screen showed, for the report (a failing case is read from the log, not from a screenshot)
        const seen = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 400)).catch(() => "(page gone)");
        console.log(`${c.id} screen: ${seen}`);
        console.log(`${c.id} defs: ${await storedDefs(page)}`); // A123 (F200): what the store held, to tell a lost write from a lost replay
        throw e;
      }
    });
  }
});
