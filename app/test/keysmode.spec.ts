// SPDX-License-Identifier: GPL-3.0-or-later
// R1014 (decisions.md "Owner answers 2026-12-12", desktop keys): keys mode. A key of the keyboard presses the keypad key
// at its grid place (KeyboardEvent.code, R1013's table), Shift + it the Shift layer, digits stay digits, h j k l move;
// Tab switches to type mode (letters as names) and back; a physical Esc keeps its chain and only its last step depends on
// the mode (keys: clear; type: back to keys mode). A session starts in keys mode where no coarse pointer exists and in
// type mode on a touch device with a keyboard (desk-1). Key sequences; expected values are derived (what the keys type),
// the walk-through's by the oracle (mpmath, 30 digits: 2*sin(pi/6)+sqrt(2) = 2.41421356237309504880168872421).
import { devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { backOnView, entryValue, inUnits, lastResult, open, tapCounts } from "./helpers.ts";

const DESKTOP = { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false };
const base = (): string => `http://localhost:${Number(process.env["PW_PORT"] ?? 5181)}`;

const focus = (page: Page): Promise<void> => page.evaluate(() => window.n62.entry.focus());
/** Press the keys one after the other (Playwright's names: `KeyI` is the physical key, `Shift+Digit3` with Shift held). */
async function keys(page: Page, ...names: string[]): Promise<void> {
  for (const n of names) await page.keyboard.press(n);
}
const line = (page: Page, value: string | RegExp): Promise<void> =>
  value instanceof RegExp ? expect.poll(() => entryValue(page)).toMatch(value) : expect.poll(() => entryValue(page)).toBe(value);
const done = (page: Page, count: number): Promise<void> => expect(page.locator('[data-status="done"]')).toHaveCount(count, { timeout: 15_000 });
const onLine = (page: Page): Promise<boolean> => page.evaluate(() => document.activeElement === window.n62.entry.field);
/** Keep each keydown, to read `defaultPrevented` once the app has had it. */
const watchKeys = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const w = window as unknown as { __keys: KeyboardEvent[] };
    w.__keys = [];
    window.addEventListener("keydown", (e) => w.__keys.push(e), true);
  });
/** A numpad key with Num Lock on, as a board sends it (Playwright's `Numpad7` is the key with Num Lock off). */
async function numpad(ctx: BrowserContext, page: Page, code: string, key: string): Promise<void> {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", code, key, text: key, location: 3 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", code, key, location: 3 });
  await cdp.detach();
}
const prevented = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { __keys: KeyboardEvent[] }).__keys.at(-1)?.defaultPrevented === true);

test.describe("R1014: keys mode on a desktop", () => {
  let ctx: BrowserContext;
  let page: Page;
  test.beforeEach(async ({ browser }) => {
    ctx = await browser.newContext({ ...DESKTOP, baseURL: base() });
    page = await ctx.newPage();
  });
  test.afterEach(async () => {
    await ctx.close();
  });
  const start = async (query?: string): Promise<void> => {
    await open(page, query);
    await focus(page);
  };

  test("desk-1: no coarse pointer starts in keys mode: A is sin, not the letter a", async () => {
    await start();
    expect(await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches)).toBe(false);
    await keys(page, "KeyA");
    await line(page, /^\\sin/);
  });

  test("walk-through 1: 2·sin(π/6)+√2 in 11 presses is √2+1", async () => {
    await start("");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await focus(page);
    const before = await tapCounts(page);
    await keys(page, "Digit2", "KeyI", "KeyA", "Shift+Digit3", "KeyU", "Digit6", "Shift+KeyL", "KeyP", "Shift+KeyZ", "Digit2");
    await line(page, "2\\times\\sin\\left(\\frac{\\pi}{6}\\right)+\\sqrt2");
    await keys(page, "Enter");
    await done(page, 1);
    await expect(lastResult(page)).toContainText("2.41421356237");
    const after = await tapCounts(page);
    expect(after.presses - before.presses).toBe(11);
    expect(after.keys["hw:KeyA"]).toBe(1);
    expect(after.keys["hw:Digit2"]).toBe(2);
    expect(after.keys["hw:KeyL"]).toBe(1); // Shift + L, the line's end
  });

  test("walk-through 2, up to its first box: 1200×2.5, Shift + E, Enter, 4 6 is kg (all of it: R1017 below)", async () => {
    await start();
    const before = await tapCounts(page);
    await keys(page, "Digit1", "Digit2", "Digit0", "Digit0", "KeyI", "Digit2", "Period", "Digit5");
    await line(page, "1200\\times2.5");
    await keys(page, "Shift+KeyE");
    await page.waitForFunction(() => window.n62.session.view === "units");
    await focus(page);
    await keys(page, "Enter");
    await page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element);
    await keys(page, "Digit4", "Digit6");
    await expect.poll(() => page.evaluate(() => window.n62.unitView?.element.textContent ?? "")).toContain("kilogram");
    expect((await tapCounts(page)).presses - before.presses).toBe(12);
  });

  test("Shift + the key is the Shift layer; the dot, the comma and the numpad stay what they are", async () => {
    await start();
    await keys(page, "Shift+KeyA");
    await line(page, /\\arcsin|\\sin\^\{-1\}/);
    await keys(page, "Escape");
    // a German board's number pad: its decimal key sends a comma, and is the decimal mark
    for (const [code, key] of [["Numpad7", "7"], ["NumpadAdd", "+"], ["Numpad2", "2"], ["NumpadDecimal", ","], ["Numpad5", "5"]] as const) await numpad(ctx, page, code, key);
    await line(page, "7+2.5");
    await keys(page, "Escape", "KeyB"); // B is ᴇ
    await line(page, /\\emark/);
    await keys(page, "Escape", "Digit1", "Minus", "Digit2", "Slash", "Digit3"); // unmapped keys type their character
    await line(page, "1-\\frac23");
  });

  test("Shift + H and Shift + L are the line's start and end", async () => {
    await start();
    await keys(page, "Digit1", "Digit2", "Digit3", "Shift+KeyH", "Digit9");
    await line(page, "9123");
    await keys(page, "Shift+KeyL", "Digit5");
    await line(page, "91235");
    await keys(page, "KeyH", "KeyH", "Digit0"); // h is ◀
    await line(page, "912035");
    await keys(page, "KeyL", "Digit4"); // l is ▶
    await line(page, "9120345");
  });

  test("R1031: Shift + J and Shift + K are Undo and Redo, as a tap on the keypad's keys; in type mode J and K", async () => {
    await start();
    await keys(page, "Digit1", "KeyP", "Digit2");
    await line(page, "1+2");
    await page.locator('[data-key="undo"]').click(); // what the keypad's Undo gives here
    await expect.poll(() => entryValue(page)).not.toBe("1+2");
    const undone = await entryValue(page);
    await page.locator('[data-key="redo"]').click();
    await line(page, "1+2");
    await focus(page);
    await keys(page, "Shift+KeyJ");
    await line(page, undone);
    await keys(page, "Shift+KeyK");
    await line(page, "1+2");
    await keys(page, "Escape", "Tab", "Shift+KeyJ", "Shift+KeyK");
    await line(page, "JK");
  });

  test("Tab to type mode and back", async () => {
    await start();
    await keys(page, "Tab");
    await page.keyboard.type("ab");
    await line(page, "ab");
    await keys(page, "Tab", "KeyA");
    await line(page, /^ab\\sin/);
    expect(await onLine(page)).toBe(true);
  });

  test("Shift + Tab still leaves the line (WCAG 2.1.2)", async () => {
    await start();
    for (const mode of ["keys", "type"]) {
      await focus(page);
      await keys(page, "Shift+Tab");
      await expect.poll(() => onLine(page), mode).toBe(false);
      await focus(page);
      await keys(page, "Tab");
    }
  });

  test("Esc in keys mode clears the line; in type mode it goes to keys mode and wipes nothing", async () => {
    await start();
    await keys(page, "Digit2", "KeyP", "Digit3", "Escape");
    await line(page, "");
    await keys(page, "Tab");
    await page.keyboard.type("ab");
    await keys(page, "Escape");
    await line(page, "ab");
    await keys(page, "KeyA"); // keys mode again
    await line(page, /^ab\\sin/);
    await keys(page, "Escape");
    await line(page, "");
  });

  test("a held Esc that starts in type mode never wipes: its repeat stops at keys mode", async () => {
    await start();
    await keys(page, "Tab");
    await page.keyboard.type("ab");
    await page.keyboard.down("Escape");
    await page.keyboard.down("Escape"); // the auto-repeat (KeyboardEvent.repeat)
    await page.keyboard.down("Escape");
    await page.keyboard.up("Escape");
    await line(page, "ab");
    await keys(page, "Escape"); // a new press, in keys mode: the clear
    await line(page, "");
  });

  test("Esc's chain stays in type mode: a running job, a sheet, a picked row; the mode stays", async () => {
    await start("engine=fake&delay=2000");
    await keys(page, "Tab");
    await keys(page, "Digit2", "Enter", "Escape");
    await expect(page.locator(".item").last()).toHaveAttribute("data-status", "cancelled");
    await page.evaluate(() => window.n62.shell.showMenu("Test", [{ id: "x", label: "x", run: () => {} }]));
    await keys(page, "Escape");
    await expect(page.getByTestId("menu")).toHaveCount(0);
    await keys(page, "ArrowUp");
    await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
    await keys(page, "Escape");
    await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
    await page.keyboard.type("a");
    await line(page, "a"); // still type mode
  });

  test("h j k l in Home's rows: k picks, j and k walk, Enter puts the row on the line, Esc drops", async () => {
    await start();
    await keys(page, "Digit1", "Enter");
    await done(page, 1);
    await keys(page, "Digit2", "Enter");
    await done(page, 2);
    const picked = page.locator('article.item[data-selected="true"]');
    await keys(page, "KeyK");
    await expect(picked).toContainText("2");
    await keys(page, "KeyK");
    await expect(picked).toContainText("1");
    await keys(page, "KeyJ");
    await expect(picked).toContainText("2");
    await keys(page, "Escape");
    await expect(picked).toHaveCount(0);
    await keys(page, "KeyK", "Enter");
    await line(page, /.+/);
  });

  test("h j k l in an app's list: j and k walk Function's definitions", async () => {
    await start();
    await keys(page, "F2");
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    const label = page.getByTestId("entry-label");
    await expect(label).toHaveText("F1(x)=");
    await focus(page);
    await keys(page, "KeyJ");
    await expect(label).toHaveText("F2(x)=");
    await keys(page, "KeyK");
    await expect(label).toHaveText("F1(x)=");
  });

  test("h j k l in a short sheet: j moves, l opens, h goes back, Enter picks", async () => {
    await start();
    await page.evaluate(() => {
      const run = (id: string) => () => void ((window as unknown as { __picked: string }).__picked = id);
      window.n62.shell.showMenu("Test", [
        { id: "a", label: "first", run: run("a") },
        { id: "more", label: "more", submenu: { title: "More", items: [{ id: "x", label: "x", run: run("x") }] } },
        { id: "c", label: "third", run: run("c") },
      ]);
    });
    await expect(page.getByTestId("sheet-title")).toHaveText("Test");
    await keys(page, "KeyJ", "KeyL");
    await expect(page.getByTestId("sheet-title")).toHaveText("Test › More");
    await keys(page, "KeyH");
    await expect(page.getByTestId("sheet-title")).toHaveText("Test");
    await keys(page, "KeyJ", "Enter");
    await expect(page.getByTestId("menu")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __picked: string }).__picked)).toBe("c");
  });

  test("a filtering sheet (Find) keeps its letters as its search, from the first one", async () => {
    await start();
    await keys(page, "KeyW"); // Math: Find
    await page.keyboard.type("gcd");
    await expect(page.getByTestId("sheet-filter")).toHaveText("gcd");
    await line(page, "");
    await keys(page, "Escape");
    await expect(page.getByTestId("menu")).toHaveCount(0);
  });

  test("a click on the history, then a key still reaches the line", async () => {
    await start();
    await keys(page, "Digit1", "Enter");
    await done(page, 1);
    const box = await page.locator(".item").first().boundingBox();
    if (!box) throw new Error("no row");
    await page.mouse.click(box.x + box.width / 2, Math.max(2, box.y - 60));
    expect(await onLine(page)).toBe(false);
    await keys(page, "Digit7");
    await line(page, "7");
    await expect.poll(() => onLine(page)).toBe(true);
    await keys(page, "Digit8");
    await line(page, "78");
  });

  test("a dead key types no accent: the key at its place is pressed", async () => {
    await start();
    await keys(page, "Digit5");
    await watchKeys(page);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Dead", code: "KeyA" });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Dead", code: "KeyA" });
    await line(page, /^5.*\\sin/);
    expect(await prevented(page)).toBe(true);
  });

  test("the F row: F2 to F5 and F7 to F12 are the app's (preventDefault), F6 stays the browser's", async () => {
    await start();
    await watchKeys(page);
    for (const f of ["F7", "F8", "F9", "F10", "F11", "F12"]) {
      await keys(page, f);
      expect(await prevented(page), f).toBe(true);
      await expect(page.getByTestId("menu"), f).toHaveCount(1); // an empty slot opens its own sheet (R848)
      await keys(page, "Escape");
      await expect(page.getByTestId("menu")).toHaveCount(0);
    }
    await keys(page, "F6");
    expect(await prevented(page)).toBe(false);
    await keys(page, "F5");
    expect(await prevented(page)).toBe(true);
    await page.waitForFunction(() => window.n62.session.view === "units");
    expect((await tapCounts(page)).keys["hw:F5"]).toBe(1);
    for (const f of ["F2", "F3", "F4"]) {
      await keys(page, f);
      expect(await prevented(page), f).toBe(true);
    }
  });

  test("the Alt chords stay, in both modes", async () => {
    await start();
    await keys(page, "Alt+S");
    await line(page, /^\\sin/);
    await keys(page, "Escape", "Tab", "Alt+S");
    await line(page, /^\\sin/);
  });

  test("the on-screen Esc key still clears in type mode", async () => {
    await start();
    await keys(page, "Tab", "Digit4");
    await page.locator('[data-key="esc"]').click();
    await line(page, "");
    await page.keyboard.type("a");
    await line(page, "a");
  });
});

// R1109 (decisions.md "Owner answers 2026-12-29"): in keys mode a typed sign types itself, whatever key it sits on. The
// events are what each layout sends (`[key, code, Shift]`; US ANSI, German and Swiss German boards, the layouts' own
// facts); `^` of the German and Swiss boards as their no-dead-keys variants send it. 2*(3+4) = 14, 2^10 = 1024 and
// 5! = 120 are derived (integer arithmetic).
type Typed = readonly [key: string, code: string, shift?: boolean];
const d = (n: number): Typed => [`${n}`, `Digit${n}`];
const LAYOUTS: Readonly<Record<string, Readonly<Record<"paren" | "power" | "fact" | "less", readonly Typed[]>>>> = {
  US: {
    paren: [d(2), ["*", "Digit8", true], ["(", "Digit9", true], d(3), ["+", "Equal", true], d(4), [")", "Digit0", true]],
    power: [d(2), ["^", "Digit6", true], d(1), d(0)],
    fact: [d(5), ["!", "Digit1", true]],
    less: [["x", "KeyR"], ["<", "Comma", true], d(3)],
  },
  German: {
    paren: [d(2), ["*", "BracketRight", true], ["(", "Digit8", true], d(3), ["+", "BracketRight"], d(4), [")", "Digit9", true]],
    power: [d(2), ["^", "Backquote"], d(1), d(0)],
    fact: [d(5), ["!", "Digit1", true]],
    less: [["x", "KeyR"], ["<", "IntlBackslash"], d(3)],
  },
  Swiss: {
    paren: [d(2), ["*", "Digit3", true], ["(", "Digit8", true], d(3), ["+", "Digit1", true], d(4), [")", "Digit9", true]],
    power: [d(2), ["^", "Equal"], d(1), d(0)],
    fact: [d(5), ["!", "BracketRight", true]],
    less: [["x", "KeyR"], ["<", "IntlBackslash"], d(3)],
  },
};

test.describe("R1109: keys mode, a typed sign types itself", () => {
  let ctx: BrowserContext;
  let page: Page;
  test.beforeEach(async ({ browser }) => {
    ctx = await browser.newContext({ ...DESKTOP, baseURL: base() });
    page = await ctx.newPage();
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await focus(page);
  });
  test.afterEach(async () => {
    await ctx.close();
  });
  async function typed(events: readonly Typed[]): Promise<void> {
    const cdp = await ctx.newCDPSession(page);
    for (const [key, code, shift] of events) {
      const modifiers = shift ? 8 : 0;
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, text: key, modifiers });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers });
    }
    await cdp.detach();
  }

  for (const [layout, seqs] of Object.entries(LAYOUTS)) {
    test(`${layout}: 2*(3+4) is 14, 2^10 is 1024, 5! is 120, x<3 is typed`, async () => {
      const results = [["paren", "14"], ["power", "1024"], ["fact", "120"]] as const;
      for (const [i, [name, result]] of results.entries()) {
        await typed(seqs[name]);
        await keys(page, "Enter");
        await done(page, i + 1);
        await expect(lastResult(page)).toHaveAttribute("data-text", result);
      }
      await typed(seqs.less);
      await line(page, "x<3");
    });
  }

  test("controls: Shift + Enter is ≈, the digits' Shift layer keeps its Alt chords, letters and other signs press their place", async () => {
    await keys(page, "Digit1", "Slash", "Digit3", "Shift+Enter");
    await done(page, 1);
    await expect(lastResult(page)).toContainText("0.333333333333");
    await keys(page, "Alt+Shift+Digit7"); // the 7 key's Shift layer, a sheet
    await expect(page.getByTestId("menu")).toHaveCount(1);
    await keys(page, "Escape", "KeyA"); // a letter is its place
    await line(page, /^\\sin/);
    await keys(page, "Escape", "Shift+Digit3"); // `#` is no sign of the list: the 3 key's Shift layer, π
    await line(page, "\\pi");
  });

  test("control: type mode types them as before", async () => {
    await keys(page, "Tab");
    await typed(LAYOUTS["US"]!.paren);
    await keys(page, "Enter");
    await done(page, 1);
    await expect(lastResult(page)).toHaveAttribute("data-text", "14");
  });
});

// R1017: in a unit box, keys mode presses the unit pad's cell at the key's place (the keypad follows the caret); the
// cells and their legs are spec/unit-pad.yaml's, the walk-through the design note's (archive/desktop-keys-2026-12-12.md 3).
test.describe("R1017: keys mode in a unit box", () => {
  let ctx: BrowserContext;
  let page: Page;
  test.beforeEach(async ({ browser }) => {
    ctx = await browser.newContext({ ...DESKTOP, baseURL: base() });
    page = await ctx.newPage();
  });
  test.afterEach(async () => {
    await ctx.close();
  });
  const reading = () => page.getByTestId("unit-reading");
  /** `typed` on the line, then "units on this" (Shift + E): the view with its boxes, the caret in the first. */
  async function boxes(typed: string[] = ["Digit7", "Digit2"], query?: string): Promise<void> {
    await open(page, query);
    if (query === "") await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await focus(page);
    await keys(page, ...typed, "Shift+KeyE");
    await inUnits(page);
    expect(await page.evaluate(() => window.n62.unitView?.view.activeId)).toBe("u1");
  }

  // The note's path (Shift + E from Home) is 17 presses: "units on this" lays the boxes out itself (R1010), so its Enter
  // after Shift + E would go on to the second box. Its 18 are the same formula typed on Units' own line (F5; R1009).
  for (const [way, open18, lay, presses] of [
    ["from Home, units on this", [], ["Shift+KeyE"], 17],
    ["on Units' line", ["F5"], ["Enter"], 18],
  ] as const) {
    test(`walk-through 2, ${way}: 1200 kg × 2.5 m/s² is 3000 N in ${presses} presses`, async () => {
      await open(page, "");
      await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
      await focus(page);
      const before = await tapCounts(page);
      await keys(page, ...open18, "Digit1", "Digit2", "Digit0", "Digit0", "KeyI", "Digit2", "Period", "Digit5");
      await line(page, "1200\\times2.5");
      await keys(page, ...lay);
      await inUnits(page);
      await keys(page, "Digit4", "Digit6"); // k, g
      await expect(reading()).toHaveText("kilogram");
      await keys(page, "Enter", "Digit9", "KeyU", "Digit3", "KeyZ"); // the next box: m ÷ s x²
      await expect(reading()).toHaveText("meter per second squared"); // the active box's
      const slots = await page.evaluate(() => ["u1", "u2"].map((id) => window.n62.unitView?.view.model(id)?.slot.tokens.map((t) => t.unit)));
      expect(slots).toEqual([["g"], ["m", "s"]]);
      await keys(page, "Enter");
      await done(page, 1);
      await expect(lastResult(page)).toContainText("3000");
      await expect(lastResult(page)).toContainText("N");
      expect((await tapCounts(page)).presses - before.presses).toBe(presses);
    });
  }

  test("the prefixes and the pad's Shift layer by Shift; the letters are the cells at their places", async () => {
    await boxes();
    await keys(page, "Shift+Digit7", "Digit9"); // T (the G key's Shift), m
    await expect(reading()).toHaveText("terameter");
    await keys(page, "KeyI", "Digit6", "KeyU", "Shift+Digit3"); // × g ÷ h (the s key's Shift)
    await expect(reading()).toHaveText("terameter gram per hour");
    await keys(page, "Backspace", "Backspace", "Backspace"); // h, the ÷, g
    await keys(page, "Digit4", "KeyX", "Shift+Digit9"); // k J (the (−) key), ft (the m key's Shift)
    await expect(reading()).toHaveText("terameter kilojoule foot");
  });

  test("R1017f1: F1 is the box's Help (R870), in keys and type mode; F2 to F5 are dead", async () => {
    await boxes();
    await keys(page, "Digit4", "Digit6"); // k, g
    await expect(reading()).toHaveText("kilogram");
    const state = () =>
      page.evaluate(() => ({
        view: window.n62.session.view,
        sheet: window.n62.shell.sheet !== null,
        box: window.n62.unitView?.view.activeId,
        units: window.n62.unitView?.view.model("u1")?.slot.tokens.map((t) => `${t.prefix ?? ""}${t.unit}`),
      }));
    const kg = { view: "units", sheet: false, box: "u1", units: ["kg"] };
    expect(await state()).toEqual(kg);
    for (const mode of ["keys", "type"]) {
      await keys(page, "F1");
      await expect(page.getByTestId("sheet-title"), mode).toHaveText("Help: kg");
      await keys(page, "Escape");
      await backOnView(page);
      expect(await state(), mode).toEqual(kg);
      for (const f of ["F2", "F3", "F4", "F5"]) {
        await keys(page, f);
        expect(await state(), `${mode} ${f}`).toEqual(kg);
      }
      await keys(page, "Tab");
    }
  });

  test("Shift + Enter is the Enter cell's Shift layer: it calculates from the first box", async () => {
    await boxes(["Digit7", "KeyI", "Digit2"], "");
    await keys(page, "Digit9", "Shift+Enter"); // m in the first box, the second still empty
    await done(page, 1);
    await expect(lastResult(page)).toContainText("14");
    await expect(lastResult(page)).toContainText("m");
  });

  test("Tab to type mode in a box: k g types kg; Tab again and the keys are cells", async () => {
    await boxes();
    await keys(page, "Tab");
    await page.keyboard.type("kg");
    await expect(reading()).toHaveText("kilogram");
    await keys(page, "Tab", "KeyU", "Digit3"); // ÷ s
    await expect(reading()).toHaveText("kilogram per second");
    expect(await page.evaluate(() => document.activeElement === window.n62.unitView?.element)).toBe(true);
  });

  test("W is Find on units, which takes letters into its query", async () => {
    await boxes();
    await keys(page, "KeyW");
    await expect(page.getByTestId("find")).toBeVisible();
    await page.keyboard.type("km");
    await expect.poll(() => page.evaluate(() => window.n62.shell.sheet?.level.filter)).toBe("km");
    await keys(page, "Enter");
    await backOnView(page);
    await expect(reading()).toHaveText("kilometer");
  });

  test("F5 opens Units; in a box the F row's user keys are the user unit cells, and F5 stays in the box", async () => {
    await open(page);
    await focus(page);
    await keys(page, "F5");
    await page.waitForFunction(() => window.n62.session.view === "units");
    await boxes();
    await keys(page, "F7"); // U1: dB
    await expect(reading()).toHaveText("decibel");
    await keys(page, "F5");
    await expect(reading()).toHaveText("decibel");
    expect(await page.evaluate(() => window.n62.entry.value)).toBe("72");
  });
});

test.describe("R1014: a touch device with a keyboard starts in type mode (desk-1)", () => {
  test("Pixel 7: a letter types itself; Esc goes to keys mode and keeps the line", async ({ browser }) => {
    const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: base() });
    const page = await ctx.newPage();
    await open(page);
    await focus(page);
    expect(await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches)).toBe(true);
    await page.keyboard.type("a");
    await line(page, "a");
    await keys(page, "Escape");
    await line(page, "a");
    await keys(page, "KeyA");
    await line(page, /^a\\sin/);
    await ctx.close();
  });
});

test.describe("R1014: Esc in an app view, type mode", () => {
  test("Function Symb: an edited definition comes back first, then the Esc goes to keys mode and wipes nothing", async ({ page }) => {
    await open(page);
    await focus(page);
    await keys(page, "F2");
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await focus(page);
    await page.keyboard.type("x");
    await keys(page, "Enter", "ArrowUp"); // F1(X) = x is stored; back on its slot
    await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
    await line(page, "x");
    await page.keyboard.type("2");
    await line(page, "x2");
    await keys(page, "Escape");
    await line(page, "x"); // the stored text
    await keys(page, "Escape");
    await line(page, "x"); // nothing wiped: keys mode
    await keys(page, "Digit7");
    await line(page, "x7");
  });
});

// R1122: `^` is a dead key on the default German (Backquote) and Swiss German (Equal) layouts: its keydown has `key:
// "Dead"` and no character. The layout map (stubbed here; Chromium's gives the dead key's sign) says what it is. 2^10 =
// 1024 is derived (integer arithmetic). Synthetic events hold no dead state in the system.
type Pressed = Typed | readonly [key: "Dead", code: string, shift?: boolean];
type LayoutMap = readonly (readonly [code: string, sign: string])[];
const GERMAN: LayoutMap = [["Backquote", "^"], ["Equal", "´"], ["Digit6", "6"]];
const SWISS: LayoutMap = [["Equal", "^"], ["BracketRight", "¨"]];
const US: LayoutMap = [["Backquote", "`"], ["Equal", "="], ["Digit6", "6"]];
const BEPO: LayoutMap = [["KeyY", "^"]]; // French BÉPO: the dead ^ on a letter's place
const X: Typed = ["x", "KeyR"];

test.describe("R1122: a dead ^ types ^", () => {
  let ctx: BrowserContext;
  let page: Page;
  test.afterEach(async () => {
    await ctx.close();
  });
  /** A page whose `navigator.keyboard` gives `map` (null: none, as Firefox and Safari). */
  async function board(browser: Browser, map: LayoutMap | null, typeMode = false): Promise<void> {
    ctx = await browser.newContext({ ...DESKTOP, baseURL: base() });
    page = await ctx.newPage();
    await page.addInitScript((entries) => {
      Object.defineProperty(navigator, "keyboard", { configurable: true, value: entries ? { getLayoutMap: async () => new Map(entries) } : undefined });
    }, map);
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await focus(page);
    if (typeMode) await keys(page, "Tab");
  }
  /** Events as a board sends them: a dead key is a `rawKeyDown` with no text. */
  async function sent(events: readonly Pressed[], alt = 0): Promise<void> {
    const cdp = await ctx.newCDPSession(page);
    for (const [key, code, shift] of events) {
      const modifiers = (shift ? 8 : 0) | alt;
      await cdp.send("Input.dispatchKeyEvent", key === "Dead" ? { type: "rawKeyDown", key, code, modifiers } : { type: "keyDown", key, code, text: key, modifiers });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers });
    }
    await cdp.detach();
  }
  const counted = async (name: string): Promise<number> => (await tapCounts(page)).keys[name] ?? 0;
  /** The keypad's Esc: it clears the line in either mode, and the mode stays. */
  async function wipe(): Promise<void> {
    await page.locator('[data-key="esc"]').click();
    await line(page, "");
    await focus(page);
  }

  for (const [layout, map, code] of [["German", GERMAN, "Backquote"], ["Swiss", SWISS, "Equal"], ["BÉPO", BEPO, "KeyY"]] as const) {
    for (const mode of ["keys", "type"] as const) {
      test(`${layout}, ${mode} mode: 2^10 is 1024 and x^2 is typed`, async ({ browser }) => {
        await board(browser, map, mode === "type");
        await sent([d(2), ["Dead", code], d(1), d(0)]);
        await keys(page, "Enter");
        await done(page, 1);
        await expect(lastResult(page)).toHaveAttribute("data-text", "1024");
        await sent([mode === "keys" ? X : ["x", "KeyX"], ["Dead", code], d(2)]);
        await line(page, /^x\^\{?2\}?$/);
      });
    }
  }

  for (const mode of ["keys", "type"] as const) {
    test(`${mode} mode: the system's ^ or ê on the next key gives no second ^ and no accent`, async ({ browser }) => {
      await board(browser, GERMAN, mode === "type");
      await sent([d(2), ["Dead", "Backquote"], ["^", "Backquote"], d(3)]);
      await line(page, /^2\^\{?3\}?$/);
      await wipe();
      // Space is the system's way to the sign alone: it adds no space
      await sent([d(2), ["Dead", "Backquote"], [" ", "Space"], d(3)]);
      await line(page, /^2\^\{?3\}?$/);
    });
  }

  test("type mode: a composed ê is the letter e, ² is the digit 2", async ({ browser }) => {
    await board(browser, GERMAN, true);
    await sent([d(2), ["Dead", "Backquote"], ["ê", "KeyE"]]);
    await line(page, /^2\^\{?e\}?$/);
    await wipe();
    await sent([d(2), ["Dead", "Backquote"], ["²", "Digit2"]]);
    await line(page, /^2\^\{?2\}?$/);
  });

  test("a system that still composes the dead key puts no text on the line, and the next composition is the line's", async ({ browser }) => {
    await board(browser, GERMAN, true);
    await sent([d(2), ["Dead", "Backquote"]]);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Input.imeSetComposition", { text: "^", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.insertText", { text: "ê" });
    await sent([d(3)]);
    await line(page, /^2\^\{?3\}?$/);
    await cdp.send("Input.imeSetComposition", { text: "µ", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.insertText", { text: "µ" });
    await line(page, /µ|\\mu/);
    await cdp.detach();
  });

  for (const [name, map] of [["no layout map (Firefox, Safari)", null], ["a shifted dead ^ (US International)", US]] as const) {
    test(`${name}: a dead press, not another key's action`, async ({ browser }) => {
      await board(browser, map);
      const [code, shift] = map ? (["Digit6", true] as const) : (["Backquote", false] as const);
      for (const mode of ["keys", "type"]) {
        const before = await tapCounts(page);
        await sent([d(2), ["Dead", code, shift]]);
        await line(page, mode === "keys" ? "2" : "22");
        const after = await tapCounts(page);
        expect(after.presses - before.presses, mode).toBe(2);
        expect(after.keys[`hw:${code}`] ?? 0, mode).toBe(0);
        await expect(page.getByTestId("menu"), mode).toHaveCount(0);
        await keys(page, "Tab");
      }
      // a ^ that arrives as a character is certain
      await sent([["^", code, shift], d(3)]);
      await line(page, /\^\{?3\}?$/);
    });
  }

  test("type mode, no layout map: a dead key on a letter's place (BÉPO's ^) is a dead press", async ({ browser }) => {
    await board(browser, null, true);
    const before = await tapCounts(page);
    await sent([d(2), ["Dead", "KeyY"]]);
    await line(page, "2");
    expect((await tapCounts(page)).presses - before.presses).toBe(2);
  });

  test("controls: another accent's dead key, a US Backquote and Alt stay as they were", async ({ browser }) => {
    await board(browser, GERMAN);
    await sent([d(2), ["Dead", "Equal"], d(3)]); // the acute: no key at that place
    await line(page, "23");
    await sent([["Dead", "Backquote"]], 1); // Alt
    await line(page, "23");
    await keys(page, "Escape");
    await sent([d(5), ["`", "Backquote"]]); // a US board's Backquote: Fmt
    expect(await counted("hw:Backquote")).toBe(1);
    await line(page, "5");
    await sent([["Dead", "KeyA"]]); // no ^ on a letter's place: the key there
    await line(page, /^5.*\\sin/);
  });

  test("controls: a US International grave at Backquote presses its place, as before", async ({ browser }) => {
    await board(browser, US);
    await sent([d(5), ["Dead", "Backquote"]]);
    expect(await counted("hw:Backquote")).toBe(1);
    await line(page, "5");
  });

  test("controls: an open sheet, a name prompt and a unit box take a dead ^ as they did", async ({ browser }) => {
    await board(browser, GERMAN);
    await page.evaluate(() => window.n62.shell.showMenu("Test", [{ id: "x", label: "x", run: () => {} }]));
    await expect(page.getByTestId("menu")).toHaveCount(1); // the sheet's code loads first: the key is sent to an open sheet
    await sent([["Dead", "Backquote"]]);
    expect(await counted("hw:Backquote")).toBe(1);
    await line(page, "");
    await keys(page, "Escape");
    await expect(page.getByTestId("menu")).toHaveCount(0);
    await page.evaluate(() => (window.n62.shell.prompt = { label: "Name", aside: { latex: "", chips: {} }, cancel: () => {}, key: () => true }));
    await sent([["Dead", "Backquote"]]); // a name's letters are text: nothing is pressed, no dead press
    expect(await counted("hw:Backquote")).toBe(1);
    await line(page, "");
    await page.evaluate(() => (window.n62.shell.prompt = null));
    await focus(page);
    await keys(page, "Digit7", "Digit2", "Shift+KeyE");
    await inUnits(page);
    await sent([["Dead", "Backquote"]]);
    expect(await counted("hw:Backquote")).toBe(2);
  });
});
