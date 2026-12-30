// SPDX-License-Identifier: GPL-3.0-or-later
import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { errors, expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

/** The bar's controls (R15c1, R15c2, R722), for keys that left the cluster: `@place` (Apps ▾, the Apps sheet), `@menu`
 *  (☰), `@symb` / `@plot` / `@num` (the view tab; from Home or CAS the last app is opened first from the Apps sheet, as
 *  the old view keys did), `@home` and `@cas` (the bar's Home tab, and slot 2 when it holds CAS, one tap; else APP▾ › CAS), `@mode` (the Mode sheet on its
 *  Angle row, as Shift + Apps opened it before R15c2: in Home and CAS the format chip, in an app ☰ › Mode (R785), then ▲). */
/** R991: no key waits for a load (route.ts, R8): for page.waitForFunction, in the page (core-lib.ts settled). */
export const noneHeld = (): boolean => {
  const r = window.n62.shell.route;
  return !r || (r.sheetLoad === null && r.waiting.length === 0);
};

async function statusTap(page: Page, id: string): Promise<void> {
  const apps = page.getByTestId("apps");
  const fromApps = async (row: string): Promise<void> => {
    if (!(await apps.isVisible())) await page.getByTestId("place").tap();
    await apps.locator(`[role^="menuitem"][data-id="${row}"]`).tap();
  };
  if (id === "@place") return page.getByTestId("place").tap();
  if (id === "@menu") return page.getByTestId("menu-button").tap();
  if (id === "@home") return page.getByTestId("tab-home").tap();
  if (id === "@cas") {
    // R782: slot 2 holds CAS by default (one tap); when it holds an app, CAS is APP▾ › CAS. A tap on slot 2 while CAS is current is the sheet, never taken here.
    const now = await page.evaluate(() => ({ slot: window.n62.session.settings.barSlot, here: window.n62.shell.app === null && window.n62.session.view === "cas" }));
    if (now.here) return; // already in CAS (a relaunch keeps the view): a second tap on slot 2 would open its sheet
    if (now.slot === "cas") return page.getByTestId("tab-slot").tap();
    return fromApps("cas");
  }
  if (id === "@mode") {
    // R785: in Home and CAS the format and digits chip; in an app (no chip) ☰ and its Mode row
    if (await page.evaluate(() => window.n62.shell.app !== null)) {
      await page.getByTestId("menu-button").tap();
      await page.getByTestId("menu").locator('[role^="menuitem"][data-id="mode"]').tap();
    } else await page.getByTestId("chip-format").tap();
    await page.getByTestId("menu").locator('[role^="menuitem"]').first().waitFor();
    return sheetKey(page, ["up"]);
  }
  const view = id.slice(1);
  if (!["symb", "plot", "num"].includes(view)) throw new Error(`no bar control ${id}`);
  // R991: keys still queued for a sheet's code (APP▾ then 4 before the sheet's view is in) run first: the place they open is the one the
  // view key is for (an app's load is not waited for: a view key during it is R148f2's case, function.spec)
  await page.waitForFunction(() => !window.n62.shell.route?.sheetLoad, undefined, { timeout: 15_000 });
  const inApp = await page.evaluate(() => window.n62.shell.app !== null);
  if (!inApp) await fromApps(await page.evaluate(() => window.n62.shell.lastApp ?? "function"));
  await page.getByTestId(`tab-${view}`).tap();
}

/** R1039: Settings › Mode › Digits as their own button, switched on (the bar's chip is two buttons, R977); off is the default, one button. */
export async function splitOn(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.n62.session.settings.chipSplit = true;
    window.n62.session.save();
  });
  await expect(page.getByTestId("chip-digits")).toHaveCount(1);
}

/** The bar's format chip read as one text (`STD 12 ▾`): by default the one button (chip-format, R1039); with the split on (R977) its word
 *  (chip-format) and its number with ▾ (chip-digits). */
export async function expectChip(page: Page, text: string): Promise<void> {
  await expect(page.getByTestId("chip-format")).toBeVisible();
  if ((await page.getByTestId("chip-digits").count()) === 0) return expect(page.getByTestId("chip-format")).toHaveText(text);
  const [word, ...rest] = text.split(" ");
  await expect(page.getByTestId("chip-format")).toHaveText(word as string);
  await expect(page.getByTestId("chip-digits")).toHaveText(rest.join(" "));
}

/** Press keys the way a hardware keyboard does (R31: the keypad key with that character, in the current Shift/Alpha
 *  state), the path that steps an open sheet from a hardware keyboard. */
export async function sheetKey(page: Page, ids: string[]): Promise<void> {
  for (const id of ids) await page.evaluate((id) => window.n62.entry.onKey(id, undefined as never, false), id);
}

/** R956: Shift + 4 (the matrix sheet), wait until the sheet has drawn the row `rowId` (`matrix:M`, `matrix:new`, `fn:inv`), then
 *  send `key` as the sheet's. A key sent before its rows are drawn is not the sheet's (under load it types, or does nothing). */
export async function matrixKey(page: Page, rowId: string, key: string): Promise<void> {
  await tap(page, ["shift", "d4"]);
  await expect(sheet(page).locator(`[data-id="${rowId}"]`)).toBeVisible();
  await sheetKey(page, [key]);
}

/** How long `tap` waits for a running row before an Enter (R934). */
export const ENTER_WAIT_MS = 5000;

/** Options of `tap`. `busyEnter`: press each Enter at once, a row running or not, for a spec that means Enter on a
 *  running row (the app refuses it, session.submit; docs/05 3.5). */
export type TapOptions = { busyEnter?: boolean };

/** R934: wait (at most ENTER_WAIT_MS) until no row runs. With nothing running it returns at once. */
async function rowsIdle(page: Page): Promise<void> {
  try {
    await page.waitForFunction(() => window.n62 === undefined || !window.n62.session.busy, undefined, { timeout: ENTER_WAIT_MS, polling: 20 });
  } catch (e) {
    if (!(e instanceof errors.TimeoutError)) throw e; // still running after the wait: Enter goes as before (the app refuses it)
  }
}

/**
 * Tap keys by their id in spec/keyboard.yaml (d0..d9, div, frac, shift, enter, ...). A sheet is in the viewport and never
 * over the keys (R770), so every key is tapped where it is, a sheet open or not. An id that starts with `@` is a bar
 * control (statusTap).
 * R934: an Enter after another key of the same call first waits for the row before it (rowsIdle): the app refuses
 * Enter while a row runs, so `d1 enter d2 enter` lost its second row when the engine answered late (under load).
 */
export async function tap(page: Page, ids: string[], opts: TapOptions = {}): Promise<void> {
  for (const [i, id] of ids.entries()) {
    if (id.startsWith("@")) await statusTap(page, id);
    else {
      if (id === "enter" && i > 0 && opts.busyEnter !== true) await rowsIdle(page);
      await page.locator(`[data-key="${id}"]`).tap({ timeout: 3000 });
    }
  }
}

/** R1012: the unit view is up: its pad on the keys and its field focused. The one place a spec asks it; `timeout` for a first open
 *  that loads the view's chunk (default: Playwright's). */
export const inUnits = (page: Page, timeout?: number): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null, undefined, timeout === undefined ? {} : { timeout });
/** R1012: a sheet over the unit view is closed and the view is back, the focus on it (the hardware keys reach it at once). */
export async function backOnView(page: Page): Promise<void> {
  await page.waitForFunction(() => window.n62.shell.sheet === null);
  await inUnits(page);
}
/** R1012: the units key (a flick up on the template key), then wait for the unit view. The one place a spec opens the view with the key. */
export async function unitsKey(page: Page, timeout?: number): Promise<void> {
  await flick(page, "tmpl", "up");
  await inUnits(page, timeout);
}

/** R1008, R1009: go to Units and make one row of 5 in its list, the line left empty. Sent through the session: Enter on
 *  Units' line lays out its boxes (R1009), and the view's chunk must not be loaded by the set-up (unitopen.spec.ts holds it). */
export async function unitsRow(page: Page): Promise<void> {
  await tap(page, ["@place", "d5"]);
  await page.waitForFunction(() => window.n62.session.view === "units");
  await page.evaluate(() => window.n62.session.submit("5"));
  await expect(page.locator('.history [data-status="done"]')).toHaveCount(1);
}

/** A press on a key that is drawn dead (R340: it is `aria-disabled`, which Playwright will not tap without `force`). */
export async function deadTap(page: Page, id: string): Promise<void> {
  await page.locator(`[data-key="${id}"]`).tap({ timeout: 3000, force: true });
}

/** A press on key `id` whatever its state, for a sweep over every key: `deadTap` where it is `aria-disabled`, else a plain tap. */
export async function anyTap(page: Page, id: string): Promise<void> {
  if ((await page.locator(`[data-key="${id}"]`).getAttribute("aria-disabled")) === "true") await deadTap(page, id);
  else await tap(page, [id]);
}

/** R783: a hardware keyboard is in use (input/hwSeen.svelte.ts): the ⇧ α badge shows on the unfolded bar too. A touch on the
 *  screen turns it off again, so a test that taps keys and reads the badge uses `tapHw`. */
export async function hwOn(page: Page, on = true): Promise<void> {
  await page.evaluate(async (v) => {
    const url = "/src/input/hwSeen.svelte.ts";
    ((await import(/* @vite-ignore */ url)) as typeof import("../src/input/hwSeen.svelte.ts")).hw.keys = v;
  }, on);
}

/** `tap`, each key followed by the hardware keyboard being in use again (the badge reads as it did before R783). */
export async function tapHw(page: Page, ids: string[]): Promise<void> {
  for (const id of ids) {
    await tap(page, [id]);
    await hwOn(page);
  }
}

/** How far a tap on the history must lie from the open sheet's box (px): more than the sheet's own margin (8 px at the sides, 4 above),
 *  so the point is the history and not the sheet's margin (R770f1). */
export const HISTORY_CLEAR = 10;

type Pt = { x: number; y: number };
/** A point of the history area (section.history) that lies outside the open sheet by HISTORY_CLEAR px: the old (20, 20) where it
 *  is outside, else the first of a coarse scan. Null when the sheet fills the view or the view has no history (Plot) and leaves nothing to tap (Mode, Settings
 *  levels and ☰ at 360 × 740; docs/05 3.1). Page coordinates. */
export async function historyPoint(page: Page): Promise<Pt | null> {
  if ((await page.locator("section.history").count()) === 0) return null; // an app's view (Plot) has no history at all
  const [h, s] = [await page.locator("section.history").first().boundingBox(), await page.locator('[role="menu"]').first().boundingBox()];
  if (!h || !s) throw new Error("no history or no open sheet to measure");
  const away = (p: Pt): number => Math.hypot(Math.max(s.x - p.x, 0, p.x - (s.x + s.width)), Math.max(s.y - p.y, 0, p.y - (s.y + s.height)));
  const xs = [20, h.width / 2, h.width - 20];
  const cands: Pt[] = [{ x: h.x + 20, y: h.y + 20 }];
  for (let y = 4; y < h.height; y += 16) for (const x of xs) cands.push({ x: h.x + x, y: h.y + y });
  return cands.find((p) => p.x >= h.x && p.x <= h.x + h.width && p.y >= h.y && p.y <= h.y + h.height && away(p) >= HISTORY_CLEAR) ?? null;
}
/** Tap the history outside the open sheet (a mouse click at that point); throws when the sheet leaves no history to tap. */
export async function tapHistory(page: Page): Promise<void> {
  const p = await historyPoint(page);
  if (!p) throw new Error("the sheet fills the view: no history point to tap");
  await page.mouse.click(p.x, p.y);
}

/** Close the open sheet the way its size allows: a tap on the history where the sheet leaves room, else its × button. */
export async function closeSheet(page: Page): Promise<void> {
  const p = await historyPoint(page);
  if (p) await page.mouse.click(p.x, p.y);
  else await page.locator('[role="menu"]').first().getByRole("button", { name: "Close" }).tap();
}

/** The press counters (window.n62.session.taps.counts) as a plain copy, read once the counter's chunk is in (R990: it loads after
 *  the engine is ready and the browser is idle; until then the counts read zero and a press waits in its front) and the stored
 *  counts are in too (R990f1: `load` resolves before the store read, `ready` after it). */
export const tapCounts = (page: Page): Promise<{ shift: number; alpha: number; presses: number; presets: number; keys: Record<string, number> }> =>
  page.evaluate(async () => {
    const t = window.n62.session.taps;
    const c = await t.load();
    await c?.ready;
    const { shift, alpha, presses, presets, keys } = t.counts;
    return { shift, alpha, presses, presets, keys: { ...keys } };
  });

export const entryValue = (page: Page): Promise<string> => page.evaluate(() => window.n62.entry.value);

// R137: the helpers most specs had a copy of.
/** The newest result row's result (its `.result` part, not the row). */
export const lastResult = (page: Page): Locator => page.locator('[data-testid="result"]').last().locator(".result");
/** R147 (the G2's way): a first tap on a history row's result or input picks the row, a second inserts or recalls it. */
export async function tapTwice(l: Locator, how: "tap" | "click" = "tap"): Promise<void> {
  await l[how]();
  await l[how]();
}
/** The open pick sheet (the `menu` test id). */
export const sheet = (page: Page): Locator => page.getByTestId("menu");
/** Shift + Select, the Copy key (R723; R830: ☰ has no Copy row now): what a hold on the picked row's result copies (the Full value),
 *  else the last finished row's. */
export const KEYCOPY: string[] = ["shift", "select"];
/** Shift + Deselect, the Paste key (R723): the clipboard as one number onto the line, the keys after it waiting for it. */
export const KEYPASTE: string[] = ["shift", "deselect"];
/** The names the specs used before R830 took Copy and Paste off ☰ in Home and CAS. */
export const COPY: string[] = KEYCOPY;
export const PASTE: string[] = KEYPASTE;

/** The picked history row (R940: a pick draws no buttons; the lit row is its only sign). */
export const pickedRow = (page: Page): Locator => page.locator('article.item[data-selected="true"]');
/** Shift + ᴇ, Store ▶ (R940: the picked row's act is on the key, not on a bar). */
export const KEYSTORE: string[] = ["shift", "emark"];

/** ☰ and the view's own item `id` (an app's Copy or CSV: the app menus have no numbers a test can rely on). */
export async function menuItem(page: Page, id: string): Promise<void> {
  await tap(page, ["@menu"]);
  await sheet(page).locator(`[data-id="${id}"]`).tap();
}

/** ☰ 5 Copy as › (R939, R940: the picked row's, else the last result's; the old bar's Copy › is gone) → the sheet of its rows. */
export async function openCopyAs(page: Page): Promise<void> {
  await menuItem(page, "copy-as");
  await expect(sheet(page)).toBeVisible();
}

/** A system paste into the entry field (the `paste` event the context menu and Shift+Insert deliver, R114, with the clipboard's
 *  text), for the views whose ☰ has no Paste item (Solve, Function). The clipboard permissions are the spec's. */
export async function systemPaste(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const text = await navigator.clipboard.readText();
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    mf.focus();
    const target = mf.shadowRoot?.activeElement ?? mf.shadowRoot?.querySelector("textarea") ?? mf;
    const data = new DataTransfer();
    data.setData("text/plain", text);
    target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true, composed: true }));
  });
}

/** Put text on the page's clipboard: its context's own store (A281, `open`), or the system clipboard in a test under useClipboardLock. */
export const setClipboard = (page: Page, text: string): Promise<void> => page.evaluate((s) => navigator.clipboard.writeText(s), text);
/** Press ⌫ once and return the line. */
export async function bksp(page: Page): Promise<string> {
  await tap(page, ["bksp"]);
  return entryValue(page);
}

/** Options of `open`. `systemClipboard`: leave navigator.clipboard as Chromium has it (no store of the context's own,
 *  A281f1): core-lib.ts's `start`, so the core list runs on the real clipboard as the device does. */
export type OpenOptions = { systemClipboard?: boolean };

export async function open(page: Page, query = "engine=fake", opts: OpenOptions = {}): Promise<void> {
  if (!realClipboard && opts.systemClipboard !== true) await ownClipboard(page.context());
  // R15c4: a fresh profile shows the first-start tips over the app; every other test runs without them (`tips=on` keeps them)
  await page.goto(`/?${query}${query.includes("tips=") ? "" : "&tips=off"}`);
  await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
  await page.evaluate(() => window.n62.entry.ready);
  await page.waitForTimeout(150);
}

/**
 * One finger on a key (K5): synthetic touch events through CDP (`Input.dispatchTouchEvent`), since `locator.tap`
 * only taps. `move` slides the finger to an offset (CSS px) from the key's centre, in `steps` moves; `end` lifts it.
 */
export async function touch(
  page: Page,
  id: string | Locator,
): Promise<{
  move: (dx: number, dy: number, steps?: number) => Promise<void>;
  end: () => Promise<void>;
  cancel: () => Promise<void>;
}> {
  // a key id, or a CSS selector (starting with "[") for a surface that is not a key (the pad's hub, R15c2)
  // (R743: or a locator, a history row)
  const box = await (typeof id !== "string" ? id : page.locator(id.startsWith("[") ? id : `[data-key="${id}"]`)).boundingBox();
  if (!box) throw new Error(`key ${String(id)} is not visible`);
  const x0 = box.x + box.width / 2;
  const y0 = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const at = (x: number, y: number) => [{ x: Math.round(x0 + x), y: Math.round(y0 + y), id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0, 0) });
  let cx = 0;
  let cy = 0;
  return {
    async move(dx, dy, steps = 6) {
      const fx = cx;
      const fy = cy;
      for (let i = 1; i <= steps; i++) {
        cx = fx + ((dx - fx) * i) / steps;
        cy = fy + ((dy - fy) * i) / steps;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(cx, cy) });
      }
    },
    async end() {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
    },
    /** The browser takes the touch away (a scroll, a system gesture): pointercancel instead of a lift. */
    async cancel() {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
      await cdp.detach();
    },
  };
}

/**
 * Two fingers: the first goes down on key `a` and stays, then a second comes down on key `b`; `end` lifts both
 * (second, then first). The first finger can be held (`page.waitForTimeout`) before `second` is called.
 */
export async function twoFingers(
  page: Page,
  a: string,
  b: string,
): Promise<{ second: () => Promise<void>; end: () => Promise<void> }> {
  const centre = async (id: string): Promise<{ x: number; y: number }> => {
    const box = await page.locator(`[data-key="${id}"]`).boundingBox();
    if (!box) throw new Error(`key ${id} is not visible`);
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  };
  const p1 = { ...(await centre(a)), id: 1 };
  const p2 = { ...(await centre(b)), id: 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p1] });
  return {
    async second() {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p1, p2] });
    },
    async end() {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [p1] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
    },
  };
}

/** Drag from a key's centre by (dx, dy) and lift. */
export async function drag(page: Page, id: string, dx: number, dy: number): Promise<void> {
  const f = await touch(page, id);
  await f.move(dx, dy);
  await f.end();
}

/** Flick a key up (its shift layer) or down (its letter): a 40 px slide, then lift (R9; FlickTracker arms at 20 px). */
export const flick = (page: Page, id: string, dir: "up" | "down"): Promise<void> => drag(page, id, 0, dir === "up" ? -40 : 40);

/** After a hide (visibilitychange): wait until the kept line (R34) in the page's store is `latex` ("" for none), at most 8 s,
 *  then go on (the test's own check says what it saw). The fixed 300 ms the specs waited was too short on a loaded host: with
 *  no clipboard lock (A281) every worker is busy at once. */
export async function waitKeptLine(page: Page, latex: string): Promise<void> {
  await page.waitForTimeout(300);
  try {
    await page.waitForFunction(
      async (want) => {
        const url = "/src/state/storage.ts";
        const { kvGet } = (await import(/* @vite-ignore */ url)) as typeof import("../src/state/storage.ts");
        const r = await kvGet<{ latex?: string } | null>("entry");
        return (r.kind === "value" && r.value ? (r.value.latex ?? "") : "") === want;
      },
      latex,
      { timeout: 8000, polling: 100 },
    );
  } catch (e) {
    if (!(e instanceof errors.TimeoutError)) throw e;
  }
}

/** A store write is asynchronous (and slow on a loaded host): wait, at most 8 s, until `pick` of the value the page's
 *  store holds under `key` equals `want` (`pick` is not called while nothing is stored there). */
export async function waitStored<T>(page: Page, key: string, pick: (value: T) => unknown, want: unknown): Promise<void> {
  const read = async (): Promise<unknown> => {
    const value = await page.evaluate(async (key) => {
      const url = "/src/state/storage.ts";
      const { kvGet } = (await import(/* @vite-ignore */ url)) as typeof import("../src/state/storage.ts");
      const r = await kvGet<unknown>(key);
      return r.kind === "value" ? r.value : null;
    }, key);
    return value === null ? null : pick(value as T);
  };
  await expect.poll(read, { message: `store key ${key}`, timeout: 8000 }).toEqual(want);
}

/** From `page`'s next load on, its field waits for the kept line's read as long as the app ever does (R339: 5 s, as while
 *  a key waits for the field, EntryController's `keyWaits`), not 1 s: a read that misses the 1 s cap (a loaded host) leaves
 *  the line off that start's field for good. For a test of what the store holds; a test of the cap itself does not use it. */
export async function patientStart(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let n62: Window["n62"] | undefined;
    // main.ts sets window.n62 before the field's wait starts
    Object.defineProperty(window, "n62", { configurable: true, get: () => n62, set: (v: Window["n62"]) => ((v.entry.keyWaits = true), (n62 = v)) });
  });
}

/** A fresh start of the app on the same IndexedDB, as after a kill (patientStart). A killed page also lets go of the
 *  store's writer lock (R95): the old page does that here, without a flush, so the new one is the writer. */
export async function relaunch(page: Page, query: string): Promise<Page> {
  await page.evaluate(() => window.n62.yieldWriter());
  const next = await page.context().newPage();
  await patientStart(next);
  await open(next, query);
  return next;
}

/** Record navigator.vibrate calls (call before `open`); read them with `vibrations`. */
export async function recordVibrations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    (window as unknown as { __vib: unknown[] }).__vib = calls;
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: (p: unknown) => (calls.push(p), true) });
  });
}
export const vibrations = (page: Page): Promise<unknown[]> => page.evaluate(() => (window as unknown as { __vib: unknown[] }).__vib);

// A281: every test has its own clipboard. `open` gives the page's context a store (ownClipboard) that stands in for
// navigator.clipboard (writeText, readText, write, read), so Copy and Paste of the app, `setClipboard` and the specs' reads
// never meet another test's text. The app is not touched and nothing of this ships.
const ownStores = new WeakSet<BrowserContext>();
/** True while a test holds the clipboard lock (useClipboardLock): its pages keep Chromium's own clipboard. */
let realClipboard = false;

/** Give `context` a clipboard of its own: the text lives here in the test process, so it survives a reload and is shared by the
 *  context's pages and by nothing else. Done once per context, before the page loads (`open`). */
async function ownClipboard(context: BrowserContext): Promise<void> {
  if (ownStores.has(context)) return;
  ownStores.add(context);
  let text = "";
  await context.exposeFunction("__n62ClipGet", () => text);
  await context.exposeFunction("__n62ClipSet", (t: string) => void (text = t));
  await context.addInitScript(() => {
    const w = window as unknown as { __n62ClipGet: () => Promise<string>; __n62ClipSet: (t: string) => Promise<void> };
    const clip = {
      writeText: (t: string): Promise<void> => w.__n62ClipSet(String(t)),
      readText: (): Promise<string> => w.__n62ClipGet(),
      write: async (items: ClipboardItem[]): Promise<void> => {
        const item = items.find((i) => i.types.includes("text/plain"));
        await w.__n62ClipSet(item ? await (await item.getType("text/plain")).text() : "");
      },
      read: async (): Promise<ClipboardItem[]> => [new ClipboardItem({ "text/plain": new Blob([await w.__n62ClipGet()], { type: "text/plain" }) })],
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: clip });
  });
}

/** The spec files that call useClipboardLock, each with why: they test Chromium's one system clipboard on purpose (a real
 *  Copy, Paste or Ctrl+V through its permission and API). clipboard-lock.spec.ts checks that every call sits in a listed file
 *  and carries a reason comment on its line, and that no listed file has dropped the call. */
export const CLIPBOARD_LOCK_FILES: Record<string, string> = {
  "clipboard-lock.spec.ts": "the lock itself, and a real Copy and Paste through the system clipboard",
  "core.spec.ts": "the core list's clipboard cases, on the real clipboard as on the device (P23; A281f1)",
  "hwpaste.spec.ts": "Ctrl+V: the browser's own paste reads the system clipboard",
  "lineclip.spec.ts": "Ctrl+C, X and V on the line are the browser's own copy and paste of the system clipboard",
  "sheetchannels.spec.ts": "Ctrl+V and Ctrl+X reach the system clipboard",
};

// R74f1: the system clipboard is one for every Playwright worker, so a test that writes or reads it holds this lock
// (an exclusive lock file under test-results, holding its owner's pid and a nonce) for its whole run. A lock whose
// owner process is dead (a killed worker) is taken over; a live owner is never overridden, however long it holds.
// A281: only the files of CLIPBOARD_LOCK_FILES hold it now; every other test has its own clipboard (ownClipboard), but the
// core list's (core-lib.ts `start`: the real one, A281f1).
const LOCK = resolve("test-results", "clipboard.lock");

/** F202: a waiter first takes a numbered ticket in this directory (a file named by its number, holding its pid and a
 *  nonce); only the lowest live ticket may take the lock, so the waiters are served in the order they came. */
export const CLIPBOARD_TICKETS = resolve("test-results", "clipboard-tickets");

/** How long a test waits for the lock. The lock runs the suite's clipboard tests one at a time, and they hold it about
 *  230 s in all (G301, 16 workers); the waiters are served in turn (F202), so a late one waits through most of that. */
export const CLIPBOARD_WAIT_MS = 300_000;
/** A test's budget that holds the wait as well: its own timeout, the wait, and the time to give up cleanly. */
export const clipboardBudget = (timeout: number): number => timeout + CLIPBOARD_WAIT_MS + 30_000;

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** Take the next ticket: one number above the highest there is, made by an exclusive link (a ticket never shows half
 *  written; two waiters after the same number meet an EEXIST and the later one counts again). Returns its path. */
function takeTicket(token: string): string {
  mkdirSync(CLIPBOARD_TICKETS, { recursive: true });
  const tmp = resolve(CLIPBOARD_TICKETS, `.tmp-${process.pid}-${token.split(" ")[1]}`);
  writeFileSync(tmp, token);
  try {
    for (;;) {
      const top = ticketNames().reduce((m, n) => Math.max(m, Number(n)), 0);
      const path = resolve(CLIPBOARD_TICKETS, String(top + 1).padStart(9, "0"));
      try {
        linkSync(tmp, path);
        return path;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}

const ticketNames = (): string[] => {
  try {
    return readdirSync(CLIPBOARD_TICKETS).filter((n) => /^\d+$/.test(n)).sort();
  } catch {
    return [];
  }
};

/** Is `path` (a ticket of mine) the lowest live ticket? A ticket whose owner process is dead is removed on the way. */
function myTurn(path: string): boolean {
  for (const name of ticketNames()) {
    const p = resolve(CLIPBOARD_TICKETS, name);
    if (p === path) return true;
    try {
      const pid = Number.parseInt(readFileSync(p, "utf8"), 10);
      if (Number.isInteger(pid) && !alive(pid)) rmSync(p, { force: true });
      else return false;
    } catch {
      /* taken back meanwhile */
    }
  }
  return false; // my ticket is gone (cannot happen unless something removed it): wait on
}

/** Wait for the clipboard lock and take it, in the order the waiters came (a numbered ticket, F202); returns the release
 *  function (safe to call twice; it removes only its own file). Throws once `timeoutMs` has passed without the lock, so
 *  a late acquisition never happens after the caller gave up, and withdraws the ticket first. */
export async function acquireClipboardLock(timeoutMs = CLIPBOARD_WAIT_MS): Promise<() => void> {
  mkdirSync(dirname(LOCK), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  const token = `${process.pid} ${Math.random().toString(36).slice(2)}`;
  const ticket = takeTicket(token);
  try {
    for (;;) {
      const turn = myTurn(ticket);
      if (turn) {
        try {
          writeFileSync(LOCK, token, { flag: "wx" });
          return () => {
            try {
              if (readFileSync(LOCK, "utf8") === token) rmSync(LOCK, { force: true });
            } catch {
              /* already gone */
            }
          };
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
          try {
            const pid = Number.parseInt(readFileSync(LOCK, "utf8"), 10);
            if (Number.isInteger(pid) && !alive(pid)) takeOverDead(pid);
          } catch {
            /* released meanwhile */
          }
        }
      }
      if (Date.now() >= deadline) throw new Error(`clipboard lock not free after ${timeoutMs} ms`);
      await new Promise((r) => setTimeout(r, turn ? 25 + Math.random() * 25 : 100 + Math.random() * 100));
    }
  } finally {
    rmSync(ticket, { force: true }); // taken the lock or given up: the ticket goes either way
  }
}

/** Remove a lock whose owner `pid` is dead: rename it away (only one waiter gets the file) and, if it turns out to
 *  belong to a live process after all, link it back. */
function takeOverDead(pid: number): void {
  const mine = `${LOCK}.dead-${process.pid}-${Math.random().toString(36).slice(2)}`;
  renameSync(LOCK, mine);
  try {
    if (Number.parseInt(readFileSync(mine, "utf8"), 10) !== pid) linkSync(mine, LOCK);
  } catch {
    /* nothing to restore */
  } finally {
    rmSync(mine, { force: true });
  }
}

/** Run `fn` holding the clipboard lock; the lock is released in a finally block. */
export async function withClipboardLock<T>(fn: () => Promise<T>): Promise<T> {
  const release = await acquireClipboardLock();
  try {
    return await fn();
  } finally {
    release();
  }
}

/** Call at the top of a describe of a file in CLIPBOARD_LOCK_FILES: every test in it holds the clipboard lock from its first hook
 *  to its last and runs on Chromium's system clipboard (`open` leaves navigator.clipboard alone). */
export function useClipboardLock(): void {
  let release: (() => void) | undefined;
  test.beforeEach(async () => {
    test.setTimeout(clipboardBudget(test.info().project.timeout)); // the wait for the lock must not eat the test's own budget
    release = await acquireClipboardLock();
    realClipboard = true;
  });
  test.afterEach(() => {
    realClipboard = false;
    release?.();
    release = undefined;
  });
}

/**
 * R122: the browser's save picker (`showSaveFilePicker`), set before `open`. Headless Chromium has one that closes at
 * once (AbortError, a cancelled save). "none" removes it, so a save offers the download; "fake" is a stand-in that
 * writes nothing to disk and keeps the text it was given for `savedText`.
 */
export async function savePicker(page: Page, kind: "none" | "fake"): Promise<void> {
  await page.addInitScript((k) => {
    const w = window as unknown as { showSaveFilePicker?: unknown; __saved?: { name: string; text: string } };
    if (k === "none") {
      delete w.showSaveFilePicker;
      w.showSaveFilePicker = undefined;
      return;
    }
    w.showSaveFilePicker = async (o: { suggestedName: string }) => ({
      createWritable: async () => {
        let text = "";
        return { write: async (t: string) => void (text += t), close: async () => void (w.__saved = { name: o.suggestedName, text }) };
      },
    });
  }, kind);
}
/** The file the stand-in picker saved last (savePicker "fake"), or undefined. */
export const savedText = (page: Page): Promise<{ name: string; text: string } | undefined> =>
  page.evaluate(() => (window as unknown as { __saved?: { name: string; text: string } }).__saved);

/**
 * The Android font scale (A4a point 4, R41): the WebView's text zoom multiplies every px font size and leaves the boxes
 * alone. Chromium on a desktop has no text zoom, so the `--fs-*` tokens are multiplied here, then the keypad is fitted
 * again (its effect runs when a modifier changes; on a device the scale is there before the first fit).
 */
export async function setFontScale(page: Page, scale: number): Promise<void> {
  await page.evaluate((s) => {
    const names = ["--fs-cell", "--fs-legend", "--fs-caption", "--fs-small", "--fs-note", "--fs-ui", "--fs-body", "--fs-key-fn", "--fs-glyph", "--fs-key", "--fs-input", "--fs-result", "--fs-entry"];
    // R1034: a token is a calc() (parseFloat of its text is NaN): its px is read off a probe's resolved font size. The bar declares
    // the tokens itself (style.css), so it is scaled apart from the root
    for (const host of [document.documentElement, ...document.querySelectorAll<HTMLElement>(".bar")]) {
      const probe = host.appendChild(document.createElement("span"));
      const sizes = names.map((name) => ((probe.style.fontSize = `var(${name})`), parseFloat(getComputedStyle(probe).fontSize)));
      probe.remove();
      names.forEach((name, i) => host.style.setProperty(name, `${sizes[i]! * s}px`));
    }
  }, scale);
  // the keypad re-fits on a change of its width (R729: no longer on a change of layer): one pixel narrower and back
  const vp = page.viewportSize();
  if (vp) {
    await page.setViewportSize({ width: vp.width - 1, height: vp.height });
    await page.waitForTimeout(50);
    await page.setViewportSize(vp);
  }
  await page.waitForTimeout(100);
}
