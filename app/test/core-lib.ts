// SPDX-License-Identifier: GPL-3.0-or-later
// R74: the core list (tests/core/core.yaml): loading, the file check and the replay by keys. Types from
// @playwright/test only, so A32's device spec reuses it on a page attached over adb.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { parse } from "yaml";
import { flick, noneHeld, open, tap, inUnits } from "./helpers.ts";

export type CoreStep =
  | string
  | { tmpl: string }
  | { up: string }
  | { down: string }
  | { tap: string }
  | { hold: string }
  | { swipe: string; dir: "left" | "right" }
  | { back: true }
  | { wait: number }
  | { relaunch: true };

export interface RowCheck {
  result?: string;
  mark?: string;
  status?: string;
}

/** R170: the unit view's result (`[data-testid="unit-result"]`: data-text, data-unit, the text holds `has`) and its mark. */
export interface UnitExpect {
  text: string;
  unit: string;
  has?: string;
  mark?: string;
}

export interface CoreExpect {
  result?: string;
  mark?: string;
  rows?: RowCheck[];
  clipboard?: string;
  entry?: string;
  text?: Record<string, string | string[]>;
  unit?: UnitExpect;
}

export interface CoreCase {
  id: string;
  area: string;
  title: string;
  keys: CoreStep[];
  expect: CoreExpect;
  value?: string;
  source: string;
  hand?: boolean;
  known?: string;
  needs?: string;
}

const file = (rel: string): string => readFileSync(new URL(rel, import.meta.url), "utf8");

export function loadCore(): CoreCase[] {
  return (parse(file("../../tests/core/core.yaml")) as { cases: CoreCase[] }).cases;
}

/** The cell ids of spec/keyboard.yaml's `templates:`. */
export function templateIds(): Set<string> {
  const doc = parse(file("../../spec/keyboard.yaml")) as { templates: { items: { id: string }[] } };
  return new Set(doc.templates.items.map((t) => t.id));
}

/** The case ids MORNING.md lists (its table rows). */
export function morningIds(): Set<string> {
  return new Set([...file("../../tests/core/MORNING.md").matchAll(/^\|\s*(c\d\d)\s*\|/gm)].map((m) => m[1] as string));
}

/** The bug ids named by the lines of docs/backlog.md's "Open bugs in the freeze" section. */
export function openBugIds(): Set<string> {
  const md = file("../../docs/backlog.md");
  const from = md.indexOf("### Open bugs in the freeze");
  const rest = md.slice(from + 1);
  const to = rest.search(/\n###? /);
  const ids = new Set<string>();
  for (const line of rest.slice(0, to < 0 ? undefined : to).split("\n"))
    if (line.startsWith("- **")) for (const m of (/^- \*\*([^*]*)\*\*/.exec(line)?.[1] ?? "").matchAll(/[A-Z]\d+/g)) ids.add(m[0]);
  return ids;
}

const SOURCES = ["oracle", "derived"];

/** Problems with the list itself (empty = fine). Needs no browser. */
export function validate(
  cases: readonly CoreCase[],
  keys: ReadonlySet<string>,
  templates: ReadonlySet<string>,
  morning: ReadonlySet<string>,
  openBugs?: ReadonlySet<string>,
): string[] {
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const c of cases) {
    const at = (m: string): number => bad.push(`${c.id}: ${m}`);
    if (!/^c\d\d$/.test(c.id)) at("id malformed");
    if (seen.has(c.id)) at("id repeated");
    seen.add(c.id);
    if (!SOURCES.includes(c.source)) at(`source is ${String(c.source)}`);
    if (c.expect === undefined || c.expect === null || Object.keys(c.expect).length === 0) at("empty expect");
    if (c.expect?.unit !== undefined) {
      const u = c.expect.unit as unknown as Record<string, unknown>;
      if (u === null || typeof u !== "object") at("unit expect is not an object");
      else {
        for (const k of ["text", "unit"]) if (typeof u[k] !== "string") at(`unit expect: ${k} is not a string`);
        for (const k of ["has", "mark"]) if (u[k] !== undefined && typeof u[k] !== "string") at(`unit expect: ${k} is not a string`);
      }
    }
    for (const s of c.keys ?? []) {
      if (typeof s === "string") {
        if (!s.startsWith("@") && !keys.has(s)) at(`no key "${s}" in spec/keyboard.yaml`);
      } else if ("tmpl" in s) {
        if (!templates.has(s.tmpl)) at(`no template cell "${s.tmpl}" in spec/keyboard.yaml`);
      } else if ("swipe" in s) {
        if (s.dir !== "left" && s.dir !== "right") at(`swipe dir is ${String(s.dir)}, not left or right`);
      } else if ("up" in s || "down" in s) {
        const id = "up" in s ? s.up : s.down;
        if (!keys.has(id)) at(`no key "${id}" in spec/keyboard.yaml`);
      }
    }
    if (c.hand === true && !morning.has(c.id)) at("hand: true but not in MORNING.md");
    if (c.hand !== true && morning.has(c.id)) at("in MORNING.md without hand: true");
    if (c.known !== undefined && openBugs && !openBugs.has(c.known)) at(`known: ${c.known} is not an open bug line of docs/backlog.md`);
  }
  for (const id of morning) if (!seen.has(id)) bad.push(`${id}: in MORNING.md but not in core.yaml`);
  return bad;
}

const rowsOf = (page: Page) => page.locator("article.item[data-status]");
const lastRow = (page: Page) => page.locator('[data-testid="result"]').last();

/** R276: what a hold or a swipe step names: `result:last` (the last row's result), `input:last` (its input), `row:last`
 *  (the row), or a CSS selector (its first match). */
function target(page: Page, name: string): import("@playwright/test").Locator {
  if (name === "result:last") return lastRow(page).locator(".result");
  if (name === "input:last") return rowsOf(page).last().locator(".in");
  if (name === "row:last") return rowsOf(page).last();
  return page.locator(name).first();
}

/** R276: one finger on the target's centre by CDP touch events (the browser's own touch path, touch-action included),
 *  for a hold (`ms` down, no move) or a swipe (`dx` across in `steps` moves, then lift). `still`: ms the finger rests
 *  after its last move before the lift, so Chrome reads no speed and starts no fling (a lift at speed starts one, and
 *  Chrome takes the next tap within it as the fling's stop: no click; under load that lasted past a 250 ms wait, R279). */
export async function finger(page: Page, name: string, how: { ms?: number; dx?: number; dy?: number; steps?: number; still?: number }): Promise<void> {
  const loc = target(page, name);
  // a row's hold and swipe come in a lazy chunk (rowGestures.ts): before it is in, a hold is a tap (R196 fix round 2)
  if (/^(?:result|input|row):last$/.test(name)) await expect(loc).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (!box) throw new Error(`${name} is not visible`);
  const x0 = box.x + box.width / 2;
  const y0 = box.y + box.height / 2;
  const at = (x: number, y: number) => [{ x: Math.round(x0 + x), y: Math.round(y0 + y), id: 1 }];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0, 0) });
  if (how.ms) await page.waitForTimeout(how.ms);
  const steps = how.steps ?? 8;
  if (how.dx || how.dy)
    for (let i = 1; i <= steps; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(((how.dx ?? 0) * i) / steps, ((how.dy ?? 0) * i) / steps) });
      await page.waitForTimeout(16);
    }
  if (how.still) await page.waitForTimeout(how.still);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** How long a slow swipe's finger rests before its lift: past Chrome's 40 ms "the pointer stopped" (its velocity tracker). */
export const STILL_MS = 120;
/** R276: a swipe across 60 % of the row's width (past the 30 % that arms the delete), slowly and lifted at rest: no fling. */
async function swipeRow(page: Page, name: string, dir: "left" | "right"): Promise<void> {
  const row = name === "row:last" ? rowsOf(page).last() : target(page, name).locator("xpath=ancestor-or-self::article[1]");
  const width = (await row.boundingBox())?.width ?? 0;
  await finger(page, name, { dx: (dir === "left" ? -0.6 : 0.6) * width, steps: 10, still: STILL_MS });
}

/** Every row's status is settled (nothing pending), and no key waits for a load (R991: an Enter queued behind the sheet's view
 *  has made no row yet; shell.held). */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(noneHeld, undefined, { timeout: 15_000 });
  await page.waitForFunction(() => !document.querySelector('article.item[data-status="pending"]'), undefined, { timeout: 15_000 });
}

export async function engineReady(page: Page): Promise<void> {
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.evaluate(() => window.n62.entry.ready);
}

/** A fresh page at the app, engine ready, on Chromium's own clipboard (no stub here: the device run's WebView clipboard is
 *  the real risk, A281). */
export async function start(page: Page): Promise<void> {
  await open(page, "", { systemClipboard: true });
  await engineReady(page);
}

/** What differs when the page is a phone's WebView (A32): the real Back key and a real stop-and-start of the app. */
export interface ReplayHooks {
  back?: () => Promise<void>;
  /** Stops and starts the app, returns the page of the new process. */
  relaunch?: () => Promise<Page>;
}

/** Press the steps in order. After Enter, wait until the row it made has finished. Returns the page to check (a new
 *  one when a hook relaunched the app). */
export async function replay(page: Page, steps: readonly CoreStep[], hooks: ReplayHooks = {}): Promise<Page> {
  for (const [i, s] of steps.entries()) {
    if (typeof s === "string") {
      if (/^d\d$/.test(s)) await pickSeen(page, s.slice(1));
      await tap(page, [s]);
      if (/^@(symb|plot|num)$/.test(s)) await viewSeen(page, s.slice(1));
      // a new row appears at once as pending (some views, Solve, add none); a {wait} next means the job is to be
      // interrupted, so do not wait for it
      const next = steps[i + 1];
      if (s === "enter" && !(typeof next === "object" && "wait" in next)) {
        await page.waitForTimeout(60);
        await settled(page);
      }
    } else if ("tmpl" in s) {
      await tap(page, ["tmpl"]);
      const sheet = page.getByTestId("menu");
      await sheet.locator(`[data-id="${s.tmpl}"]`).tap();
      await expect(sheet).toBeHidden();
    } else if ("up" in s) {
      await flick(page, s.up, "up");
      // R170: the flick up on Tmpl opens the unit view; the next key lands there only once it has the focus
      if (s.up === "tmpl") await inUnits(page); // (helpers.ts: the view is open and holds the focus, its pad drawn)
    }
    else if ("down" in s) await flick(page, s.down, "down");
    else if ("tap" in s) {
      if (s.tap === "result:last") await lastRow(page).locator(".result").tap();
      else await page.locator(s.tap).first().tap();
      // R281: a tap on a store sheet's letter stores (the name, then Enter): wait for its row as after Enter
      await page.waitForTimeout(60);
      await settled(page);
    } else if ("hold" in s) await finger(page, s.hold, { ms: 700 }); // past the 500 ms hold
    else if ("swipe" in s) {
      const n = await rowsOf(page).count();
      await swipeRow(page, s.swipe, s.dir);
      await expect(rowsOf(page), "the swiped row is gone").toHaveCount(n - 1); // (it slides out, then goes)
      // Chrome takes a touch within about 100 ms of a drag's lift as the stop of its fling, with no click (a tap on the
      // Undo note right after the swipe was lost): the next step waits as a person does
      await page.waitForTimeout(250);
    } else if ("back" in s) await (hooks.back ? hooks.back() : page.evaluate(() => history.back()));
    else if ("wait" in s) await page.waitForTimeout(s.wait);
    else {
      // two waits, two things: the awaited call covers the `defs` write (a promise, started when a call defines something);
      // the 800 ms covers the other stores, whose writes are debounced (persist.spec) and give nothing to wait for
      await page.evaluate(() => Promise.all([window.n62.shell.flush(), window.n62.calc.engine?.defsWritten?.()]));
      await page.waitForTimeout(800);
      if (hooks.relaunch) page = await hooks.relaunch();
      else await page.reload();
      await engineReady(page);
    }
  }
  return page;
}

/** R82f1 (F117): a digit pressed while a menu sheet is open picks the row numbered with it; that row must be on
 *  screen and uncovered first, as the eye needs it (a replay that presses 1 without looking passed c46 on the Fairphone
 *  while Root sat under the status line, before R722 put the bar on the keys). Throws with what covers it, and the boxes, for a device log. */
async function pickSeen(page: Page, digit: string): Promise<void> {
  const id = await page.evaluate((d) => {
    const sheet = document.querySelector('[data-testid="menu"], [data-testid="apps"]');
    if (!sheet) return null;
    const row = [...sheet.querySelectorAll<HTMLElement>(".row[data-id]")].find((r) => r.querySelector(".n")?.textContent?.trim() === d);
    return row ? `[data-testid="${sheet.getAttribute("data-testid")}"] .row[data-id="${row.dataset["id"]}"]` : "";
  }, digit);
  if (id === null || id === "") return; // no list sheet open, or no row with that number (the key does what it does)
  let why = "";
  await expect.poll(async () => (why = await seen(page, id)), { message: `menu row ${digit} (${id}) on screen and uncovered`, timeout: 2000 }).toBe("").catch(() => {
    throw new Error(`the menu row picked by ${digit} (${id}) cannot be seen: ${why}`);
  });
}

/** R82f2 (F118): a view the replay taps must be there for the eye too: its tab on screen, uncovered and not cut (the
 *  Fairphone's status line showed "Sy… P… N…" while a tap by test id still found Plot). Checked right after the tap;
 *  the tab does not move when it is selected. Throws with the cause and the boxes, for a device log. */
async function viewSeen(page: Page, view: string): Promise<void> {
  const sel = `[data-testid="tab-${view}"]`;
  let why = "";
  const check = async (): Promise<string> => {
    const s = await seen(page, sel);
    if (s !== "") return s;
    return page.evaluate((q) => {
      // what is drawn in the tab, not its touch box (R708: a transparent ::after past the tab counts in scrollWidth)
      const el = document.querySelector(q) as HTMLElement;
      const box = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const c = range.getBoundingClientRect();
      return c.width > 0 && (c.left < box.left - 0.5 || c.right > box.right + 0.5) ? `cut (${Math.round(c.width)} > ${Math.round(box.width)} px)` : "";
    }, sel);
  };
  await expect.poll(async () => (why = await check()), { message: `view tab ${view} on screen and uncovered`, timeout: 2000 }).toBe("").catch(() => {
    throw new Error(`the view tab ${view} the replay tapped cannot be seen: ${why}`);
  });
}

async function rowState(row: import("@playwright/test").Locator): Promise<Required<RowCheck>> {
  const status = (await row.getAttribute("data-status")) ?? "";
  const res = row.locator(".result");
  const result = (await res.count()) > 0 ? ((await res.first().getAttribute("data-text")) ?? "") : ((await row.locator(".error, .note").first().textContent().catch(() => null)) ?? "");
  const m = row.locator('[data-testid="mark"]');
  const mark = (await m.count()) > 0 ? ((await m.first().getAttribute("data-mark")) ?? "none") : "none";
  return { result, mark, status };
}

/** Assert the case's `expect` against the page (`id`: the case, for the messages). */
export async function check(page: Page, e: CoreExpect, id = ""): Promise<void> {
  if (e.result !== undefined || e.mark !== undefined) {
    // polled: a b/c to polar asks the engine twice after the key (abs, arg; S24's c63), so the row changes later
    const want = { ...(e.result !== undefined && { result: e.result }), ...(e.mark !== undefined && { mark: e.mark }) };
    await expect
      .poll(async () => {
        const last = await rowState(rowsOf(page).last());
        return { ...(e.result !== undefined && { result: last.result }), ...(e.mark !== undefined && { mark: last.mark }) };
      }, { message: "last row" })
      .toEqual(want);
  }
  if (e.clipboard !== undefined) await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(e.clipboard); // the copy code loads on first use
  if (e.entry !== undefined) expect(await page.evaluate(() => window.n62.entry.value), "entry").toBe(e.entry);
  for (const [sel, want] of Object.entries(e.text ?? {})) {
    const loc = page.locator(sel);
    if (Array.isArray(want)) await expect(loc).toHaveText(want);
    // the first engine result waits for the engine, which under load takes longer than the default 5 s
    else await expect.poll(async () => (await loc.allTextContents()).map((t) => t.trim()), { message: sel, timeout: 20_000 }).toContain(want);
    // R82 (F110): the text is also there for the eye: on screen and not under another element
    await expect.poll(() => seen(page, sel, Array.isArray(want)), { message: `${id} ${sel} on screen and uncovered`.trim(), timeout: 2000 }).toBe("");
  }
  if (e.unit !== undefined) {
    // R170: the unit view's result (showcase.spec.ts reads it the same way); polled, the first engine result waits for the engine
    const r = page.getByTestId("unit-result");
    await expect(r, `${id} unit-result`).toBeVisible({ timeout: 20_000 });
    await expect(r).toHaveAttribute("data-text", e.unit.text);
    await expect(r).toHaveAttribute("data-unit", e.unit.unit);
    if (e.unit.has !== undefined) await expect(r).toContainText(e.unit.has);
    if (e.unit.mark !== undefined) await expect(page.getByTestId("unit-mark"), `${id} unit-mark`).toHaveText(e.unit.mark);
  }
  if (e.rows !== undefined) {
    const all = rowsOf(page);
    const n = await all.count();
    const got: Required<RowCheck>[] = [];
    for (let i = 0; i < n; i++) got.push(await rowState(all.nth(i)));
    // R1008: a case that ends in Units lists Home's rows, then Units' (c69's `[]`: neither list has one, so a refused unit
    // request filed as a Home row fails it); the screen shows Units' list, the tail of `rows`
    const lists = await page.evaluate(() => ({ view: window.n62.session.view, home: window.n62.session.home.length, units: window.n62.session.units.length }));
    const want = lists.view === "units" ? e.rows.slice(lists.home) : e.rows;
    if (lists.view === "units") {
      expect(lists.home + lists.units, `${id} rows in Home's and Units' lists`).toBe(e.rows.length);
      expect(lists.units, `${id} Units' rows`).toBe(want.length);
    }
    expect(got.length, "row count").toBe(want.length);
    want.forEach((w, i) => {
      if (w.result !== undefined) expect(got[i]?.result, `row ${i} result`).toBe(w.result);
      if (w.mark !== undefined) expect(got[i]?.mark, `row ${i} mark`).toBe(w.mark);
      if (w.status !== undefined) expect(got[i]?.status, `row ${i} status`).toBe(w.status);
    });
  }
}

/** Why the first match of `sel` cannot be read ("" = it can): hidden, outside the viewport, or covered at its centre
 *  or an edge's middle (what `elementFromPoint` finds there, with the layout boxes, so a device log names the cause).
 *  `every` (R105, an array expect): each match must be readable; the first that is not is named ("match 2 of 3: …"). */
export function seen(page: Page, sel: string, every = false): Promise<string> {
  return page.evaluate(({ s, every }) => {
    const all = [...document.querySelectorAll(s)];
    if (all.length === 0) return "no match";
    const one = (el: Element, rect?: DOMRect): string => {
    const r = rect ?? el.getBoundingClientRect();
    const box = (b: DOMRect): string => `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}×${Math.round(b.height)}`;
    const where = (): string =>
      ` (viewport ${innerWidth}×${innerHeight} dpr ${devicePixelRatio}; ` +
      ['[data-testid="bar"]', ".screen", ".keys"].map((q) => { const b = document.querySelector(q)?.getBoundingClientRect(); return `${q} ${b ? box(b) : "-"}`; }).join("; ") + ")";
    if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") return `hidden, box ${box(r)}${where()}`;
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return `outside the viewport, box ${box(r)}${where()}`;
    // the centre and the middle of each edge, 2 px in: a text half under the keypad cannot be read either
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, i = Math.min(2, r.width / 4, r.height / 4);
    const points: [string, number, number][] = [["centre", cx, cy], ["top", cx, r.top + i], ["bottom", cx, r.bottom - i], ["left", r.left + i, cy], ["right", r.right - i, cy]];
    let top: Element | null = null, at = "";
    // the list the element scrolls in: a hit on it inside the element's box is its overlay scroll bar (Android's
    // WebView draws one over a scrollable list's right edge, R82f1), not something on top; a clipped point hits what
    // is outside the list instead
    let scroller: Element | null = el.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    for (const [p, x, y] of points) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || (hit !== el && !el.contains(hit) && hit !== scroller)) {
        top = hit;
        at = p;
        break;
      }
    }
    if (at === "") return "";
    const name = (n: Element | null): string => n ? `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ""}${n.className && typeof n.className === "string" ? `.${n.className.trim().split(/\s+/).join(".")}` : ""}` : "nothing";
    const owner = top?.closest("[data-testid], .keys, [data-key]");
    return `covered at its ${at} by ${name(top)}${owner && owner !== top ? ` in ${name(owner)}` : ""}, box ${box(r)}${where()}`;
    };
    for (const [i, el] of (every ? all : all.slice(0, 1)).entries()) {
      let why = one(el);
      // R170: a block's box can be wider than its text (a message on the left of a full-width line, with the fold handle's
      // centred hit area over the box's bottom middle): when the box is covered but the text itself is clear, the text is readable
      if (why !== "" && el.children.length === 0 && el.textContent?.trim()) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const t = range.getBoundingClientRect();
        if (t.width > 0 && t.height > 0 && one(el, t) === "") why = "";
      }
      if (why !== "") return every && all.length > 1 ? `match ${i + 1} of ${all.length}: ${why}` : why;
    }
    return "";
  }, { s: sel, every });
}
