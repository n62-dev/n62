// SPDX-License-Identifier: GPL-3.0-or-later
// R1032: a history row (.in, .out) is a scroller only when it is wider than its column; otherwise all of its ink shows,
// with no scrollbars and no false fade (docs/05 3.5). MathLive's ink reaches past the line box, so a box that clips or
// scrolls (overflow-x: auto computes overflow-y to auto) cut the tall parts and drew bars on a row that fits.
import { expect, test, type Page } from "@playwright/test";
import { STILL_MS } from "./core-lib.ts";
import { open } from "./helpers.ts";

// classic scrollbars as a desktop Chromium draws them (headless hides them); file-level, as launchOptions must be
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const OWNER = String.raw`\sin(5)-\cos(5)+\left(\frac{2\times\frac{4}{6}\pi}{\tan\left(-\sqrt{\frac{i}{5}}\right)}\right)`;
const NESTED = String.raw`\frac{\frac12}{\frac3{\frac45}}`;
const CASSUM = String.raw`\frac{2}{15}+\frac{\sqrt6}{6}`;
/** A tall input that scrolls, its result a rational number (so it has a mark; the owner's expression stays symbolic). */
const TALL = String.raw`\left(\frac{\frac{\frac12}{\frac34}}{\frac{\frac56}{\frac78}}\right)+${Array.from({ length: 40 }, (_, k) => `${k + 1}`).join("+")}`;

interface Box {
  cut: string | undefined;
  scrollWidth: number;
  clientWidth: number;
  barX: number;
  barY: number;
  /** How far the ink reaches past the box's content edge (px, 0 when inside). */
  out: { up: number; down: number; left: number; right: number };
}

/** The newest row's `.in` or `.out`: its sizes and how far its ink (glyphs, svg, rules) sticks out of a clipping box. */
const box = (page: Page, sel: ".in" | ".out"): Promise<Box> =>
  page.evaluate((sel) => {
    const el = [...document.querySelectorAll<HTMLElement>(`.history article ${sel}`)].at(-1)!;
    const cs = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    const top = b.top + el.clientTop;
    const left = b.left + el.clientLeft;
    const inner = { top, left, bottom: top + el.clientHeight, right: left + el.clientWidth };
    const out = { up: 0, down: 0, left: 0, right: 0 };
    const add = (r: DOMRect): void => {
      if (r.width === 0 || r.height === 0) return;
      out.up = Math.max(out.up, inner.top - r.top);
      out.down = Math.max(out.down, r.bottom - inner.bottom);
      out.left = Math.max(out.left, inner.left - r.left);
      out.right = Math.max(out.right, r.right - inner.right);
    };
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      // (MathLive's struts hold a zero-width space: no ink)
      if (!t.textContent?.replace(/[\s​]/g, "")) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      for (const r of range.getClientRects()) add(r);
    }
    for (const d of el.querySelectorAll("svg")) add(d.getBoundingClientRect());
    for (const d of el.querySelectorAll<HTMLElement>("span")) {
      const s = getComputedStyle(d);
      if (parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0) add(d.getBoundingClientRect());
    }
    const border = (a: string, b: string): number => parseFloat(cs.getPropertyValue(a)) + parseFloat(cs.getPropertyValue(b));
    return {
      cut: el.dataset["cut"],
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      barX: el.offsetHeight - el.clientHeight - Math.round(border("border-top-width", "border-bottom-width")),
      barY: el.offsetWidth - el.clientWidth - Math.round(border("border-left-width", "border-right-width")),
      out,
    };
  }, sel);

/** Submit `latex` and wait for its finished row, the KaTeX fonts in (else the boxes are the fallback fonts') and drawn. */
async function row(page: Page, latex: string, view: "home" | "cas" = "home"): Promise<void> {
  await page.evaluate((v) => window.n62.session.setView(v), view);
  const rows = page.locator(".history article");
  const n = await rows.count();
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect(rows).toHaveCount(n + 1, { timeout: 20_000 });
  await expect(rows.last()).toHaveAttribute("data-status", "done", { timeout: 20_000 });
  await expect(rows.last().locator(".result .math .ML__latex").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** The tall delimiters' font is in: asked after the owner's row is drawn. */
async function fontsIn(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, "") === "KaTeX_Size4" && f.status === "loaded"))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('16px "KaTeX_Size4"'))).toBe(true);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

/** How far the painted pixels of one element alone reach above and below its box (all else hidden, ink black on white). */
async function painted(page: Page, sel: string): Promise<{ up: number; down: number }> {
  const style = await page.addStyleTag({ content: `body * { visibility: hidden !important; } ${sel}, ${sel} * { visibility: visible !important; color: #000 !important; } ${sel} { background: none !important; outline: none !important; } html, body, #app, .history, .history .item { background: #fff !important; box-shadow: none !important; }` });
  const b = (await page.locator(sel).boundingBox())!;
  const clip = { x: 0, y: Math.max(0, b.y - 40), width: page.viewportSize()!.width, height: b.height + 80 };
  const png = (await page.screenshot({ clip, scale: "css" })).toString("base64");
  await style.evaluate((n) => (n as HTMLElement).remove());
  const rows = await page.evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const dark: number[] = [];
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4]! < 160) { dark.push(y); break; }
    return { top: dark[0]!, bottom: dark.at(-1)! + 1 };
  }, png);
  return { up: b.y - (clip.y + rows.top), down: clip.y + rows.bottom - (b.y + b.height) };
}

async function start(page: Page): Promise<void> {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
}

/** A slow swipe left by 60 % of the width, from the point itself, lifted at rest. */
async function swipeLeftFrom(page: Page, p: { x: number; y: number }): Promise<void> {
  const by = 0.6 * page.viewportSize()!.width;
  const at = (dx: number) => [{ x: Math.round(p.x + by - dx), y: Math.round(p.y), id: 1 }];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at((by * i) / 12) });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(STILL_MS);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

const CASES: [name: string, latex: string, view: "home" | "cas", parts: (".in" | ".out")[]][] = [
  ["the owner's row", OWNER, "home", [".in", ".out"]],
  ["a nested fraction", NESTED, "home", [".in", ".out"]],
  ["the CAS sum", CASSUM, "cas", [".in", ".out"]],
];

test.describe("phone (Pixel 7)", () => {
  for (const [name, latex, view, parts] of CASES) {
    test(`${name} fits: no fade, no scroll, all of its ink inside`, async ({ page }) => {
      await start(page);
      await row(page, OWNER);
      await fontsIn(page);
      if (latex !== OWNER) await row(page, latex, view);
      for (const sel of parts) {
        const b = await box(page, sel);
        expect(b.cut, `${sel} data-cut`).toBeUndefined();
        // (up to 2.3 px past: MathLive's empty .ML__vlist-s spacer beside a tall delimiter, no ink)
        expect(b.scrollWidth, `${sel} scrollWidth`).toBeLessThanOrEqual(b.clientWidth + 3);
        await expect(page.locator(`.history article ${sel}`).last()).not.toHaveAttribute("data-scroll", /.*/);
        // a box that neither clips nor scrolls shows its ink wherever it lies; one that does must hold it
        const clips = await page.locator(`.history article ${sel}`).last().evaluate((e) => getComputedStyle(e).overflowY !== "visible");
        if (clips) for (const [side, px] of Object.entries(b.out)) expect(px, `${sel} ink ${side}`).toBeLessThanOrEqual(0.5);
      }
    });
  }

  test("a row left unclipped paints nothing past its lines, so nothing over the neighbouring row", async ({ page }) => {
    await start(page);
    await row(page, OWNER);
    await fontsIn(page);
    for (const [latex, view] of [[OWNER, "home"], [NESTED, "home"], [CASSUM, "cas"], [String.raw`\begin{bmatrix}1&2\\3&4\\5&6\end{bmatrix}`, "home"]] as const) {
      await row(page, latex, view);
      for (const sel of [".in", ".out"] as const) {
        const past = await painted(page, `.history article:last-of-type ${sel}`);
        // 1.5: a pixel of anti-aliasing; a neighbouring row is 5 px of padding away
        expect(past.up, `${latex} ${sel} painted above`).toBeLessThanOrEqual(1.5);
        expect(past.down, `${latex} ${sel} painted below`).toBeLessThanOrEqual(1.5);
      }
    }
  });

  test("a row wider than the column still scrolls, fades at its end and keeps its ink", async ({ page }) => {
    await start(page);
    await row(page, OWNER);
    await fontsIn(page);
    const long = String.raw`${OWNER}+${Array.from({ length: 40 }, (_, k) => `${k + 1}`).join("+")}`;
    await row(page, long);
    const el = page.locator(".history article .in").last();
    await expect(el).toHaveAttribute("data-scroll", "");
    await expect(el).toHaveAttribute("data-cut", "end");
    await expect.poll(async () => (await box(page, ".in")).out.up, { message: "ink up" }).toBeLessThanOrEqual(0.5);
    const b = await box(page, ".in");
    expect(b.scrollWidth).toBeGreaterThan(b.clientWidth + 1);
    expect(b.out.up, "ink up").toBeLessThanOrEqual(0.5);
    expect(b.out.down, "ink down").toBeLessThanOrEqual(0.5);
    // the ink's room up to the row's own padding takes none of the layout: the result stands its own 2 px under the input's
    // line box, plus only the ink that reaches further than that padding (R1032f1)
    const over = await page.locator(".history article").last().evaluate((a) => {
      const [i, o] = [a.querySelector<HTMLElement>(".in")!, a.querySelector<HTMLElement>(".out")!];
      const pad = parseFloat(getComputedStyle(a).paddingTop);
      const room = (e: HTMLElement, side: "paddingTop" | "paddingBottom") => parseFloat(getComputedStyle(e)[side]);
      const gap = o.getBoundingClientRect().top + room(o, "paddingTop") - (i.getBoundingClientRect().bottom - room(i, "paddingBottom"));
      return gap - Math.max(0, room(i, "paddingBottom") - pad) - Math.max(0, room(o, "paddingTop") - pad);
    });
    expect(Math.abs(over - 2)).toBeLessThanOrEqual(0.5);
    // scrolled to its end, the fade moves to the start
    await el.evaluate((e) => (e.scrollLeft = e.scrollWidth));
    await expect(el).toHaveAttribute("data-cut", "start");
  });

  // R859: a scroller's padding for its ink reaches over the next line, and is no part of its line
  for (const [name, on] of [["on the mark, near its top,", "mark"], ["left of the result, at its line's top,", "left"]] as const) {
    test(`a tap ${name} under a scrolling tall input does not light the input`, async ({ page }) => {
      await start(page);
      await row(page, OWNER);
      await fontsIn(page);
      // (a rational result, so it is a number with a mark; the owner's expression stays symbolic, with none)
      await row(page, TALL);
      const article = page.locator(".history article").last();
      await expect(article.locator(".in")).toHaveAttribute("data-scroll", "");
      await expect.poll(async () => (await box(page, ".in")).out.up, { message: "ink up" }).toBeLessThanOrEqual(0.5);
      const g = await article.evaluate((a) => {
        const at = (sel: string) => a.querySelector(sel)!.getBoundingClientRect();
        const out = a.querySelector(".out")!;
        const mark = at(".mark");
        return { in: at(".in"), line: out.getBoundingClientRect().top + parseFloat(getComputedStyle(out).paddingTop), mark: { x: mark.x + mark.width / 2 }, out: at(".out").left };
      });
      const p = { x: on === "mark" ? g.mark.x : g.out / 2, y: g.line + 1.5 };
      // the point is one the input's padding covers
      expect(p.y).toBeGreaterThan(g.in.top);
      expect(p.y).toBeLessThan(g.in.bottom);
      await page.touchscreen.tap(p.x, p.y);
      await expect(article).toHaveAttribute("data-part", "result");
    });
  }

  // R1032f1: a scroller's ink pulls back at most its row's own padding, so it never owns a part of the row above
  test("just above a scrolling tall input's row is the row above: a tap lights nothing below, a swipe deletes the upper row", async ({ page }) => {
    await start(page);
    await row(page, OWNER);
    await fontsIn(page);
    await row(page, "1+2");
    await row(page, TALL);
    const rows = page.locator(".history article");
    const lower = rows.last();
    await expect(lower.locator(".in")).toHaveAttribute("data-scroll", "");
    await expect.poll(async () => (await box(page, ".in")).out.up, { message: "ink up" }).toBeLessThanOrEqual(0.5);
    await expect(rows.nth(1)).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
    const p = await lower.evaluate((a) => ({ x: a.getBoundingClientRect().left + 40, y: a.getBoundingClientRect().top - 2 }));
    const hit = await page.evaluate(({ x, y }) => [...document.querySelectorAll(".history article")].indexOf(document.elementFromPoint(x, y)!.closest("article")!), p);
    expect(hit, "the article under the point").toBe(1);
    await page.touchscreen.tap(p.x, p.y);
    await expect(lower).not.toHaveAttribute("data-part", /.*/);
    await swipeLeftFrom(page, p);
    await expect(rows).toHaveCount(2);
    await expect(page.locator('.history .result[data-text="3"]')).toHaveCount(0);
    await expect(rows.last().locator(".in")).toHaveAttribute("data-scroll", "");
  });

  test("a row that scrolls stops when the column widens, and starts again when it narrows", async ({ page }) => {
    await start(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await row(page, OWNER);
    await fontsIn(page);
    await row(page, Array.from({ length: 16 }, (_, k) => `${k + 1}`).join("+"));
    const el = page.locator(".history article .in").last();
    await expect(el).toHaveAttribute("data-scroll", "");
    await expect(el).toHaveAttribute("data-cut", "end");
    await page.setViewportSize({ width: 700, height: 800 });
    await expect(el).not.toHaveAttribute("data-scroll", /.*/);
    await expect(el).not.toHaveAttribute("data-cut", /.*/);
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(el).toHaveAttribute("data-cut", "end");
  });
});

test.describe("desktop 1280 x 800, classic scrollbars", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
  test("a long tall row scrolls sideways only, its bar under the ink and over no other line", async ({ page }) => {
    await start(page);
    await row(page, OWNER);
    await fontsIn(page);
    await row(page, String.raw`${OWNER}+${Array.from({ length: 80 }, (_, k) => `${k + 1}`).join("+")}`);
    await expect(page.locator(".history article .in").last()).toHaveAttribute("data-bar", "");
    const b = await box(page, ".in");
    expect(b.barY, "vertical bar").toBe(0);
    expect(b.barX, "horizontal bar").toBeGreaterThan(0);
    const over = await page.locator(".history article").last().evaluate((a) => a.querySelector(".in")!.getBoundingClientRect().bottom - a.querySelector(".out")!.getBoundingClientRect().top);
    expect(over).toBeLessThanOrEqual(0);
  });
  // R1032f1: the newest result's bar comes after the history has scrolled to its bottom, and grows its row
  test("an overflowing history stays at its bottom when the newest row's bar comes", async ({ page }) => {
    await start(page);
    const history = page.locator(".history");
    for (let i = 0; i < 12 && !(await history.evaluate((h) => h.scrollHeight > h.clientHeight + 100)); i++) await row(page, NESTED, "cas");
    expect(await history.evaluate((h) => h.scrollHeight - h.clientHeight)).toBeGreaterThan(100);
    await row(page, Array.from({ length: 60 }, (_, k) => `x^{${k + 1}}`).join("+"), "cas");
    const newest = page.locator(".history article").last();
    await expect(newest.locator(".out")).toHaveAttribute("data-bar", "");
    const past = () => newest.evaluate((a) => a.getBoundingClientRect().bottom - a.parentElement!.getBoundingClientRect().bottom);
    await expect.poll(past, { message: "the row's bottom past the history's" }).toBeLessThanOrEqual(0.5);
  });
  for (const [name, latex, view, parts] of CASES) {
    test(`${name} fits: no scrollbars`, async ({ page }) => {
      await start(page);
      await row(page, OWNER);
      await fontsIn(page);
      if (latex !== OWNER) await row(page, latex, view);
      for (const sel of parts) {
        const b = await box(page, sel);
        expect(b.barX, `${sel} horizontal bar`).toBe(0);
        expect(b.barY, `${sel} vertical bar`).toBe(0);
        expect(b.cut, `${sel} data-cut`).toBeUndefined();
      }
    });
  }
});
