// SPDX-License-Identifier: GPL-3.0-or-later
// R31 (F27): the keys of a hardware keyboard (a desktop, a Bluetooth keyboard on the phone or the Tab One) take the
// keypad's path. A character some keypad key types does what that key does (digits, `.`, `+ - * / ^ ( ) ,`, and the
// characters on a Shift or Alpha layer); `e` or `E` right after a number's digits is the exponent key ᴇ; a letter types
// itself as a name letter; `%` `{` `[` are the Shift palettes' % and Shift + 8 and Shift + 5 (R131); a character no key
// types does nothing. The grid checks every printable ASCII character
// against the same keys pressed on the keypad (taps), in textbook and one-line entry, after a number and at the start
// of the line. Expected values are derived (mathematically provable).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { devices, expect, test, type Page } from "@playwright/test";
import { parse } from "yaml";
import { entryValue, lastResult, open, sheetKey, tap } from "./helpers.ts";

const here = dirname(fileURLToPath(import.meta.url));

// ---- the keypad's way to each character, from spec/keyboard.yaml ---------------------------------------------------
type Layer = "primary" | "shift" | "alpha";
interface Act { type?: string }
const doc = parse(readFileSync(join(here, "../../spec/keyboard.yaml"), "utf8")) as { keys: Record<string, unknown>[] };

/** A character a key types (`type:` of one character): the key and its layer, primary before Shift before Alpha. */
const TYPED = new Map<string, [string, Layer]>();
for (const layer of ["primary", "shift", "alpha"] as const)
  for (const key of doc.keys) {
    const t = (key[layer] as Act | undefined)?.type;
    if (t !== undefined && t.length === 1 && !TYPED.has(t)) TYPED.set(t, [key["id"] as string, layer]);
  }

/** One step on the keypad: a key tap, a pick in an open sheet, or a name letter (no key types a lower-case letter). */
type Step = { tap: string } | { item: string } | { letter: string };

/** The keypad's steps for a character; `afterNumber`: the line ends in a number's digits. [] = no key types it. */
function keypad(ch: string, afterNumber: boolean): Step[] {
  const taps = (...ids: string[]): Step[] => ids.map((id) => ({ tap: id }));
  if ((ch === "e" || ch === "E") && afterNumber) return taps("emark");
  // the operator keys (the brief: * is ×, / is ÷, ^ is xʸ, ( is the bracket pair; - is the − key, not (−))
  const op: Record<string, string> = { "-": "sub", "*": "mul", "/": "div", "^": "pow", "(": "paren" };
  if (op[ch]) return taps(op[ch] as string);
  if (ch === "|") return taps("shift", "neg"); // |x|, the absolute value
  // the Shift palettes' own symbols (R18): Shift + 6 picks by key, Shift + 9 by a tap on the cell
  if (ch === "<") return taps("shift", "d6", "d7");
  if (ch === ">") return taps("shift", "d6", "d9");
  if (ch === "!") return [...taps("shift", "d9"), { item: "fact" }];
  if (ch === "%") return taps("shift", "d0"); // R323: Shift + 0 is % (`\%`, the Shift + 9 palette's cell, R110, R131)
  if (ch === "{") return taps("shift", "d8"); // R131: the list braces { }
  if (ch === "[") return taps("shift", "d5"); // R131: the matrix [ ]
  const hit = TYPED.get(ch);
  if (hit) return hit[1] === "primary" ? taps(hit[0]) : taps(hit[1], hit[0]);
  if (/^[a-z]$/.test(ch)) return [{ letter: ch }];
  return [];
}

// ---- the page -------------------------------------------------------------------------------------------------------
type Mode = "textbook" | "line";

async function reset(page: Page, mode: Mode): Promise<void> {
  await page.evaluate((m) => {
    const p = window.n62;
    p.shell.closeSheet();
    p.session.clearModifiers();
    p.session.setEntry(m);
    p.entry.clear();
    p.entry.focus();
  }, mode);
}

/** The line and what our parser makes of it (or its error). */
async function line(page: Page): Promise<{ value: string; parsed: string }> {
  return page.evaluate(async () => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    const parser = (await (0, eval)('import("/src/input/parser.ts")')) as {
      loadParser: () => Promise<{ latexToGiac: (l: string) => string }>;
    };
    const mod = await parser.loadParser();
    let parsed: string;
    try {
      parsed = mod.latexToGiac(mf.value);
    } catch (e) {
      parsed = `parser: ${(e as Error).message}`;
    }
    return { value: mf.value, parsed };
  });
}

async function onKeypad(page: Page, steps: Step[]): Promise<void> {
  for (const s of steps) {
    if ("tap" in s) await tap(page, [s.tap]);
    else if ("item" in s) await page.getByTestId("menu").locator(`[data-id="${s.item}"]`).tap();
    else await page.evaluate((c) => window.n62.entry.run({ kind: "type", text: c }), s.letter);
  }
}

// ---- the grid -------------------------------------------------------------------------------------------------------
const PRINTABLE = Array.from({ length: 0x7f - 0x20 }, (_, i) => String.fromCharCode(0x20 + i));

test.describe("the grid", () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    const port = Number(process.env["PW_PORT"] ?? 5181);
    const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: `http://localhost:${port}` });
    page = await ctx.newPage();
    await open(page);
  });
  test.afterAll(async () => {
    await page.context().close();
  });

  test("the yaml gives the keypad's characters (digits, . + - , and the layers' = _ # : ;)", () => {
    for (const ch of "0123456789.+-, =_#:;") expect(TYPED.has(ch), ch).toBe(true);
  });

  for (const ch of PRINTABLE) {
    test(`hardware ${JSON.stringify(ch)} is the keypad's ${JSON.stringify(ch)}`, async () => {
      for (const mode of ["textbook", "line"] as const) {
        for (const [where, before, after, afterNumber] of [
          ["after a number", "2", "3", true],
          ["at the start", "", "3", false],
        ] as const) {
          await reset(page, mode);
          await page.keyboard.type(before + ch + after);
          const hw = await line(page);
          await reset(page, mode);
          if (before !== "") await tap(page, ["d2"]);
          await onKeypad(page, keypad(ch, afterNumber));
          await tap(page, ["d3"]);
          const kp = await line(page);
          const what = `${JSON.stringify(before + ch + after)} ${where}, ${mode}`;
          expect(hw.parsed, `${what}: parses as the keypad's (hardware line ${hw.value}, keypad line ${kp.value})`).toBe(kp.parsed);
          expect(hw.value, `${what}: the same line`).toBe(kp.value);
        }
      }
    });
  }
});

// ---- the brief's cases on the real engine ---------------------------------------------------------------------------
test.describe("on the engine", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.entry.focus());
  });
  const resultIs = async (page: Page, text: string, count: number): Promise<void> => {
    await expect(page.locator('[data-status="done"]')).toHaveCount(count);
    await expect(lastResult(page)).toHaveAttribute("data-text", text);
  };
  const markIs = (page: Page, mark: string) => expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", mark);

  test("1e-3 is 1ᴇ-3 on the line and 0.001, exact (it was 1·e − 3 = −0.281718171541 ≈)", async ({ page }) => {
    await page.keyboard.type("1e-3");
    expect(await entryValue(page)).toBe("1\\emark-3");
    await expect(page.locator("math-field")).toHaveText(/1ᴇ−3/) // drawn with a minus sign;
    await page.keyboard.press("Enter");
    await resultIs(page, "0.001", 1);
    await markIs(page, "=");
  });

  test("2.5E3 is 2500, exact (it was 2.5·E·3)", async ({ page }) => {
    await page.keyboard.type("2.5E3");
    expect(await entryValue(page)).toBe("2.5\\emark3");
    await page.keyboard.press("Enter");
    await resultIs(page, "2500", 1);
    await markIs(page, "=");
  });

  test("(1+2)*3: ( is the bracket pair, ) leaves it, * is ×: 9", async ({ page }) => {
    await page.keyboard.type("(1+2)*3");
    expect(await entryValue(page)).toBe("\\left(1+2\\right)\\times3");
    await page.keyboard.press("Enter");
    await resultIs(page, "9", 1);
  });

  test(") leaves the bracket pair from inside a fraction in it: (1/2)*4 = 2", async ({ page }) => {
    await page.keyboard.type("(1/2)*4");
    expect(await entryValue(page)).toBe("\\left(\\frac12\\right)\\times4");
    await page.keyboard.press("Enter");
    await resultIs(page, "2", 1);
  });

  test("|−2|*3: | opens the absolute value and the next | leaves it: 6", async ({ page }) => {
    await page.keyboard.type("|-2|*3");
    expect(await entryValue(page)).toBe("\\left|-2\\right|\\times3");
    await page.keyboard.press("Enter");
    await resultIs(page, "6", 1);
  });

  test("an operator on an empty line starts with Ans, as on the keypad: 2+3, then *2 = 10", async ({ page }) => {
    await page.keyboard.type("2+3");
    await page.keyboard.press("Enter");
    await resultIs(page, "5", 1);
    await page.keyboard.type("*2");
    expect(await entryValue(page)).toBe("\\ans\\times2");
    await page.keyboard.press("Enter");
    await resultIs(page, "10", 2);
  });

  test("1.5e-3/2 divides the whole number, as ᴇ then ÷ on the keypad (R14): 0.00075", async ({ page }) => {
    await page.keyboard.type("1.5e-3/2");
    expect(await entryValue(page)).toBe("\\frac{1.5\\emark-3}{2}");
    await page.keyboard.press("Enter");
    await resultIs(page, "0.00075", 1);
  });

  test("R1110: pi is π, and e at the start is a name letter", async ({ page }) => {
    await page.keyboard.type("pi");
    expect(await entryValue(page)).toBe("\\pi");
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("e");
    expect(await entryValue(page)).toBe("e");
  });

  // R198 (the owner, 2026-11-12): a function's name typed before ( is the function, as its key or Find's pick puts it
  test("R198: sin(1)*2 typed is the sin key's line (it was s·i·n·(1)·2)", async ({ page }) => {
    // the first letter loads the names (the parser's FUNCS, then Find's index); a `(` before they are in is the bracket pair
    await expect
      .poll(async () => {
        await page.evaluate(() => window.n62.entry.clear());
        await page.keyboard.type("sin(");
        return entryValue(page);
      })
      .toBe("\\sin\\left(\\placeholder{}\\right)"); // the cursor in the bracket
    await page.keyboard.type("1)*2");
    const hw = await entryValue(page);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["sin", "d1", "right", "mul", "d2"]);
    expect(hw).toBe(await entryValue(page));
    expect(hw).toBe("\\sin\\left(1\\right)\\times2");
  });

  test("R198: stddev({1,2,3}) typed is Find's stddev once the index is in: √(2/3) = 0.816496580928…", async ({ page }) => {
    await page.keyboard.type("s"); // the first hardware letter asks for the index
    await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
    await expect
      .poll(async () => {
        await page.evaluate(() => window.n62.entry.clear());
        await page.keyboard.type("stddev(");
        return entryValue(page);
      })
      .toBe("\\operatorname{stddev}\\left(\\placeholder{}\\right)");
    await page.keyboard.type("{1,2,3})");
    expect(await entryValue(page)).toBe("\\operatorname{stddev}\\left(\\left\\{1,2,3\\right\\}\\right)");
    await page.keyboard.press("Enter"); // the population standard deviation sqrt(((1-2)²+0+(3-2)²)/3)
    await resultIs(page, "0.816496580928", 1);
  });

  // R198f1: MathLive has no \lcm: the command drew as an error element and the history row read the raw `lcm(4,6)`
  test("R198f1: every FUNCS name typed with an argument draws with no MathLive error element, and lcm(4,6) is 12", async ({ page }) => {
    const names = await page.evaluate(async () => Object.keys(((await (0, eval)('import("/src/input/parse.ts")')) as { FUNCS: Record<string, string> }).FUNCS));
    expect(names).toContain("lcm");
    await page.keyboard.type("s"); // the first hardware letter asks for the names
    await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
    const errors = (): Promise<number> => page.evaluate(() => window.n62.entry.field?.shadowRoot?.querySelectorAll(".ML__error").length ?? -1);
    for (const name of names) {
      // the names are in once the typed `name(` no longer leaves the plain letters before a bracket pair
      await expect
        .poll(
          async () => {
            await page.evaluate(() => window.n62.entry.clear());
            await page.keyboard.type(`${name}(`);
            return (await entryValue(page)).startsWith(name) ? "pair" : "call";
          },
          { message: name },
        )
        .toBe("call");
      await page.keyboard.type("4,6)");
      expect(await errors(), `${name}: ${await entryValue(page)}`).toBe(0);
    }
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("lcm(4,6)");
    expect(await entryValue(page)).toBe("\\operatorname{lcm}\\left(4,6\\right)");
    await page.keyboard.press("Enter");
    await resultIs(page, "12", 1);
    await expect(page.locator(".history .ML__error")).toHaveCount(0);
  });

  test("R198: one letter (a user function f) and a letter run that names nothing stay letters before (, π stays π (R1110)", async ({ page }) => {
    for (const [typed, line] of [
      ["f(2)", "f\\left(2\\right)"],
      ["pi(2)", "\\pi\\left(2\\right)"],
      ["xsin(2)", "xsin\\left(2\\right)"],
    ] as const) {
      await page.evaluate(() => window.n62.entry.clear());
      await page.keyboard.type(typed);
      expect(await entryValue(page), typed).toBe(line);
    }
  });

  test("R198: the keypad is untouched: the letters s i n and the ( ) key stay letters and a bracket pair", async ({ page }) => {
    for (const c of "sin") await page.evaluate((ch) => window.n62.entry.run({ kind: "type", text: ch }), c);
    await tap(page, ["paren", "d1"]);
    expect(await entryValue(page)).toBe("sin\\left(1\\right)");
  });

  // R312 (bu-9; the owner, 2026-11-14): `e` after digits is ᴇ, so a typed 2exp(1) was 2ᴇ·xp(1) and Enter refused it
  // ("ᴇ needs a whole-number exponent after it"); at `(` a ᴇ right after a number and letters that with e form a known
  // name are that function
  /** Clears the line and types `typed` until the names are in (the first letter loads them: before, `(` is a pair). */
  const typeOnceIn = async (page: Page, typed: string, line: string): Promise<void> => {
    await expect
      .poll(async () => {
        await page.evaluate(() => window.n62.entry.clear());
        await page.keyboard.type(typed);
        return entryValue(page);
      })
      .toBe(line);
  };
  const errorIs = (page: Page, text: string) => expect(page.locator('[data-status="error"]').last()).toContainText(text);

  test("R312: 2exp(1) typed is 2·e = 5.43656365692 in Home, as 2\\exp(1) (it was refused: ᴇ needs a whole-number exponent)", async ({ page }) => {
    await typeOnceIn(page, "2exp(", "2\\exp\\left(\\placeholder{}\\right)");
    await page.keyboard.type("1)");
    expect(await entryValue(page)).toBe("2\\exp\\left(1\\right)");
    await page.keyboard.press("Enter");
    await resultIs(page, "5.43656365692", 1); // 2·e = 5.436563656918…
    await markIs(page, "≈");
    // one Undo step takes the function back to the typed 2ᴇxp
    await page.keyboard.type("2exp(");
    expect(await entryValue(page)).toBe("2\\exp\\left(\\placeholder{}\\right)");
    await page.keyboard.press("Control+z");
    expect(await entryValue(page)).toBe("2\\emark xp");
  });

  test("R312: 3erf(1) typed is 3·erf(1) = 2.52810237885, Find's erf once the index is in", async ({ page }) => {
    await page.keyboard.type("s"); // the first hardware letter asks for the index
    await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
    await typeOnceIn(page, "3erf(", "3\\operatorname{erf}\\left(\\placeholder{}\\right)");
    await page.keyboard.type("1)");
    await page.keyboard.press("Enter");
    await resultIs(page, "2.52810237885", 1); // 3·0.842700792949715 = 2.528102378849145
  });

  test("R312: x+2exp(x) typed in CAS reads x+2*exp(x)", async ({ page }) => {
    await page.evaluate(() => window.n62.session.setView("cas"));
    await page.evaluate(() => window.n62.entry.focus());
    await typeOnceIn(page, "x+2exp(", "x+2\\exp\\left(\\placeholder{}\\right)");
    await page.keyboard.type("x)");
    await page.keyboard.press("Enter");
    await resultIs(page, "x+2*exp(x)", 1);
  });

  test("R312 controls: 2e5, 2e-3, 2E3 stay ᴇ numbers; 2e( alone, 2ex and an unknown 2exq(1) stay as before", async ({ page }) => {
    for (const [typed, line, text] of [
      ["2e5", "2\\emark5", "200000"],
      ["2e-3", "2\\emark-3", "0.002"],
      ["2E3", "2\\emark3", "2000"],
    ] as const) {
      await page.evaluate(() => window.n62.entry.clear());
      await page.keyboard.type(typed);
      expect(await entryValue(page), typed).toBe(line);
      await page.keyboard.press("Enter");
      await expect(lastResult(page), typed).toHaveAttribute("data-text", text);
    }
    await typeOnceIn(page, "sin(", "\\sin\\left(\\placeholder{}\\right)"); // the names are in
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("2e(");
    expect(await entryValue(page)).toBe("2\\emark\\left(\\placeholder{}\\right)");
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("2ex");
    expect(await entryValue(page)).toBe("2\\emark x");
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("2exq(1)");
    expect(await entryValue(page)).toBe("2\\emark xq\\left(1\\right)");
    await page.keyboard.press("Enter");
    await errorIs(page, "whole-number exponent");
  });

  test("Ctrl combinations stay with the field: Ctrl+A then a digit replaces the line", async ({ page }) => {
    await page.keyboard.type("12");
    await page.keyboard.press("Control+A");
    await page.keyboard.type("7");
    expect(await entryValue(page)).toBe("7");
  });
});

// ---- R45 (F38): arrows, ⌫, Del and letters take the keypad's path ----------------------------------------------------
test.describe("R45: the path of a hardware key", () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.n62.entry.focus());
  });
  const positions = async (page: Page, latex: string, how: (key: "left" | "right") => Promise<void>, key: "left" | "right"): Promise<number[]> => {
    await page.evaluate(([l, k]) => {
      const mf = window.n62.entry.field;
      if (!mf) throw new Error("no field");
      mf.value = l as string;
      mf.position = k === "right" ? 0 : mf.lastOffset;
      mf.focus();
    }, [latex, key]);
    const seen: number[] = [];
    for (let i = 0; i < 14; i++) {
      seen.push(await page.evaluate(() => window.n62.entry.field?.position ?? -1));
      await how(key);
    }
    return seen;
  };
  for (const latex of ["\\sin\\left(2\\right)", "\\frac{\\frac12}{\\placeholder{}}"]) {
    for (const key of ["right", "left"] as const) {
      test(`${key === "right" ? "ArrowRight" : "ArrowLeft"} visits the positions of ${key === "right" ? "▶" : "◀"} through ${latex}`, async ({ page }) => {
        const hw = await positions(page, latex, (k) => page.keyboard.press(k === "right" ? "ArrowRight" : "ArrowLeft"), key);
        const kp = await positions(page, latex, (k) => tap(page, [k]), key);
        expect(hw).toEqual(kp);
      });
    }
  }

  test("ArrowUp on an empty line with history picks the last row and Enter inserts it", async ({ page }) => {
    await page.keyboard.type("12");
    await page.keyboard.press("Enter");
    await expect(page.locator('article.item[data-status="done"]')).toHaveCount(1); // a pending row picked by Enter gives its input back, not a chip
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    expect(await entryValue(page)).toBe("\\res{1}{12}"); // the row's result as a chip that carries its value (L5)
  });

  test("with Tmpl open: a hardware letter and Backspace leave the line and the sheet as the keypad's keys do", async ({ page }) => {
    const state = async (): Promise<[string, boolean]> => [await entryValue(page), await page.getByTestId("menu").isVisible()];
    await page.evaluate(() => window.n62.entry.focus());
    await tap(page, ["tmpl"]);
    await expect(page.getByTestId("menu")).toBeVisible();
    await page.evaluate(() => window.n62.entry.focus()); // the field keeps focus while a sheet is open
    await page.keyboard.type("h");
    expect(await state()).toEqual(["", true]);
    await page.keyboard.press("Backspace");
    const hw = await state();
    await sheetKey(page, ["bksp"]); // (the key path: an on-screen ⌫ closes the sheet, R144)
    expect(hw).toEqual(await state());
    expect(hw).toEqual(["", true]);
  });

  test("in a filtering sheet: hardware letters filter, Backspace takes one back, a digit picks its row", async ({ page }) => {
    await page.evaluate(() => {
      const w = window as unknown as { ran: string[] };
      w.ran = [];
      const names = ["hour", "hertz", "henry", "gauss", "coulomb", "candela", "kelvin", "kilogram", "joule", "lux", "lumen", "newton", "ohm", "pascal"];
      window.n62.shell.showMenu("Test", names.map((n) => ({ id: n, label: n, run: () => void w.ran.push(n) })));
      window.n62.entry.focus();
    });
    const items = page.getByTestId("menu").getByRole("menuitem");
    await page.keyboard.type("h");
    await expect(page.getByTestId("sheet-filter")).toHaveText("h");
    await page.keyboard.type("e");
    await expect(items).toHaveText(["1hertz", "2henry"]);
    await page.keyboard.press("Backspace");
    await expect(items).toHaveCount(3);
    await page.keyboard.type("e");
    await page.keyboard.press("2");
    expect(await page.evaluate(() => (window as unknown as { ran: string[] }).ran)).toEqual(["henry"]);
    expect(await entryValue(page)).toBe("");
  });

  test("2x typed fast while Function first opens waits for the load, as keypad keys do", async ({ page }) => {
    await page.evaluate(() => window.n62.entry.focus());
    await tap(page, ["@symb"]); // the app's code loads on its first open
    await page.keyboard.type("2x");
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await expect.poll(() => entryValue(page)).toBe("2x");
  });

  test("2x typed at once while Function opens with its code cached (second visit) reaches the entry", async ({ page }) => {
    await tap(page, ["@symb"]); // first visit: the browser caches the app's code
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await page.evaluate(() => window.n62.shell.close()); // the place is stored: a reload would reopen Function
    await page.waitForTimeout(200);
    await open(page); // a new page load: the code is cached and the shell is cold
    await page.evaluate(() => window.n62.entry.focus());
    await tap(page, ["@symb"]);
    await page.keyboard.type("2x");
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await expect.poll(() => entryValue(page)).toBe("2x");
  });
});

// R73: the in-session warm path (no reload): the app's code and the shell's load cache are already there, so the
// load settles in a microtask and the typed keys must still reach the new view's entry, in order.
test.describe("R73: a warm app opens", () => {
  test("2x typed at once after Symb, with Function already loaded this session, reads 2x", async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.n62.entry.focus());
    await tap(page, ["@symb"]);
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await page.evaluate(() => window.n62.shell.close());
    await page.evaluate(() => window.n62.entry.focus());
    await tap(page, ["@symb"]);
    await page.keyboard.type("2x");
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await expect.poll(() => entryValue(page)).toBe("2x");
  });
});

// ---- R131: the desktop key map (spec/keyboard.yaml `desktop:`) ----------------------------------------------------------
test.describe("R131: the desktop keys", () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.n62.entry.focus());
  });

  test("200*5% gives the line the keys give (the % cell's \\%; it was 200 × 5)", async ({ page }) => {
    await page.keyboard.type("200*5%");
    const hw = await entryValue(page);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["d2", "d0", "d0", "mul", "d5", "shift", "d9"]);
    await page.getByTestId("menu").locator('[data-id="percent"]').tap();
    expect(hw).toBe("200\\times5\\%");
    expect(await entryValue(page)).toBe(hw);
  });

  // `{` and `[` open their pair (Shift + 8, Shift + 5), so `}` and `]` leave it as `)` does: the rest of the line stays
  // outside, as ▶ (the matrix: ▶ adds a column, ▶ on the empty column takes it back and leaves, R185) does on the keys
  for (const [typed, keys, line] of [
    ["{1,2}+3", ["shift", "d8", "d1", "comma", "d2", "right", "add", "d3"], "\\left\\{1,2\\right\\}+3"],
    ["[1,2]*3", ["shift", "d5", "d1", "comma", "d2", "right", "right", "mul", "d3"], "\\begin{pmatrix}1 & 2\\end{pmatrix}\\times3"], // R982: , goes to the next cell
    ["2*{1}*[3]-4", ["d2", "mul", "shift", "d8", "d1", "right", "mul", "shift", "d5", "d3", "right", "right", "sub", "d4"], undefined],
  ] as const) {
    test(`${typed}: the closing bracket leaves its pair, the same line as the keys`, async ({ page }) => {
      await page.keyboard.type(typed);
      const hw = await entryValue(page);
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, [...keys]);
      expect(hw).toBe(await entryValue(page));
      if (line !== undefined) expect(hw).toBe(line);
    });
  }

  test("} and ] with no pair to leave are dead presses: the line is unchanged", async ({ page }) => {
    await page.keyboard.type("2}]3");
    expect(await entryValue(page)).toBe("23");
  });

  test("Alt+S and Alt+Shift+S press sin and sin⁻¹ as the keys do; Home is ⇤", async ({ page }) => {
    await page.keyboard.press("Alt+KeyS");
    await page.keyboard.type("1");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Alt+Shift+KeyS");
    await page.keyboard.type("2");
    const hw = await entryValue(page);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["sin", "d1", "right", "shift", "sin", "d2"]);
    expect(hw).toBe(await entryValue(page));
    expect(hw).toBe("\\sin\\left(1\\right)\\arcsin\\left(2\\right)");
    await page.keyboard.press("Home");
    await page.keyboard.type("3");
    expect(await entryValue(page)).toBe(`3${hw}`);
  });

  test("Alt+K folds and unfolds the keypad in Home and CAS, does nothing in an app, and each fold counts as one (fold.hw)", async ({ page }) => {
    const keys = page.getByTestId("keys");
    const folds = (): Promise<number> => page.evaluate(async () => (await window.n62.session.uses()).get("fold.hw"));
    for (const view of ["home", "cas"]) {
      await expect.poll(() => page.evaluate(() => window.n62.session.view)).toBe(view);
      await page.keyboard.press("Alt+KeyK");
      await expect(keys).toHaveAttribute("data-folded", "true");
      await page.keyboard.press("Alt+KeyK");
      await expect(keys).toHaveAttribute("data-folded", "false");
      await page.keyboard.press("Alt+KeyH"); // the place switch: Home ↔ CAS
    }
    await expect.poll(folds).toBe(2);
    await tap(page, ["@symb"]); // an app: no results mode
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await page.evaluate(() => window.n62.entry.focus());
    await page.keyboard.press("Alt+KeyK");
    await expect(keys).toHaveAttribute("data-folded", "false");
    expect(await folds()).toBe(2);
  });
});

// ---- R995: the number pad's decimal key sends `,` on a continental layout (de, fr, it, es, Nordic) -------------------
test.describe("R995: the number pad's decimal key", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.entry.focus());
  });
  /** Number pad keys as a German layout sends them (key, code, Windows key code), through Chrome's input (trusted events). */
  const numpad = async (page: Page, keys: string): Promise<void> => {
    const cdp = await page.context().newCDPSession(page);
    for (const ch of keys) {
      const [code, vk] = ch === "," ? ["NumpadDecimal", 110] : [`Numpad${ch}`, 96 + Number(ch)];
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: ch, code, text: ch, unmodifiedText: ch, windowsVirtualKeyCode: vk, location: 3 });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: ch, code, windowsVirtualKeyCode: vk, location: 3 });
    }
    await cdp.detach();
  };

  test("Home: number pad 3 , 5 Enter is 3.5 (it was refused: unexpected token at ',')", async ({ page }) => {
    await numpad(page, "3,5");
    expect(await entryValue(page)).toBe("3.5");
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastResult(page)).toHaveAttribute("data-text", "3.5");
  });

  test("in a matrix cell it types the mark and stays in the cell; the main row's , still moves on (R982)", async ({ page }) => {
    await tap(page, ["shift", "d5"]);
    await page.evaluate(() => window.n62.entry.focus());
    await numpad(page, "3,5");
    expect(await entryValue(page)).toBe("\\begin{pmatrix}3.5\\end{pmatrix}");
    await page.keyboard.type(",2");
    expect(await entryValue(page)).toBe("\\begin{pmatrix}3.5 & 2\\end{pmatrix}");
  });

  test("control: the main row's , under the point setting is the separator, so 3,5 typed says the rule (R995's message)", async ({ page }) => {
    await page.keyboard.type("3,5");
    expect(await entryValue(page)).toBe("3,5");
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-status="error"]').last()).toContainText("a comma separates arguments; the decimal mark is the point");
  });
});

// ---- R1049 (the owner's Q2 of 2026-12-17, K3 of the bracket plan): a ) typed where no pair is open ---------------------
// closes the nearest EMPTY pair before it on the same level, taking what lies between; otherwise it is a dead press.
// `→` is ArrowRight, `↶` Ctrl+Z; every other character is typed.
test.describe("R1049: a ) with no open pair closes the nearest empty pair before it", () => {
  const PH = "\\placeholder{}";
  const keys = async (page: Page, line: string): Promise<void> => {
    for (const ch of line) {
      if (ch === "→") await page.keyboard.press("ArrowRight");
      else if (ch === "↶") await page.keyboard.press("Control+z");
      else await page.keyboard.type(ch);
    }
  };
  /** The line, and whether the caret is at its very end. */
  const state = (page: Page): Promise<{ value: string; atEnd: boolean }> =>
    page.evaluate(() => {
      const mf = window.n62.entry.field;
      if (!mf) throw new Error("no field");
      return { value: mf.value, atEnd: mf.position === mf.lastOffset };
    });
  for (const view of ["home", "cas"] as const) {
    test.describe(view, () => {
      test.beforeEach(async ({ page }) => {
        await open(page, "");
        await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
        await page.evaluate((v) => window.n62.session.setView(v), view);
        await page.evaluate(() => window.n62.entry.clear());
        await page.evaluate(() => window.n62.entry.focus());
      });
      /** `typed` is pressed, then `)`: the line is `line`, the caret at the end. */
      const closes = async (page: Page, typed: string, line: string): Promise<void> => {
        await keys(page, typed);
        await keys(page, ")");
        expect(await state(page), `${typed})`).toEqual({ value: line, atEnd: true });
      };
      /** `typed` then `)`: a dead press, the line and the caret as before it. */
      const dead = async (page: Page, typed: string): Promise<void> => {
        await keys(page, typed);
        const before = await page.evaluate(() => ({ value: window.n62.entry.value, pos: window.n62.entry.field?.position }));
        await keys(page, ")");
        expect({ value: await entryValue(page), pos: await page.evaluate(() => window.n62.entry.field?.position) }, `${typed})`).toEqual(before);
      };

      test("( ▶ 3+4 ) is (3+4): the caret after the ), one Undo gives the pair empty and 3+4 after it, Enter gives 7", async ({ page }) => {
        await closes(page, "(→3+4", "\\left(3+4\\right)");
        await keys(page, "↶");
        expect(await entryValue(page)).toBe(`\\left(${PH}\\right)3+4`);
        await page.evaluate(() => window.n62.entry.clear());
        await keys(page, "(→3+4)");
        await page.keyboard.press("Enter");
        await expect(page.locator('[data-status="done"]')).toHaveCount(1);
        await expect(lastResult(page)).toHaveAttribute("data-text", "7");
      });

      test("2*( ▶ 3 ) is 2×(3)", async ({ page }) => {
        await closes(page, "2*(→3", "2\\times\\left(3\\right)");
      });

      test("sin( ▶ 5 ): the name stays", async ({ page }) => {
        await expect
          .poll(async () => {
            await page.evaluate(() => window.n62.entry.clear());
            await page.keyboard.type("sin(");
            return entryValue(page);
          })
          .toBe(`\\sin\\left(${PH}\\right)`);
        await keys(page, "→5)");
        expect(await state(page)).toEqual({ value: "\\sin\\left(5\\right)", atEnd: true });
      });

      test("the nearest EMPTY pair: (□)(□)7 fills the second; (□)(1)3 skips the nearer non-empty pair", async ({ page }) => {
        await closes(page, "(→(→7", `\\left(${PH}\\right)\\left(7\\right)`);
        await page.evaluate(() => window.n62.entry.clear());
        await closes(page, "(→(1)3", "\\left(\\left(1\\right)3\\right)");
      });

      test("another level: the caret in a fraction's denominator, the pair on the line: dead", async ({ page }) => {
        await dead(page, "(→3+1/2");
      });

      test("a mark between the pair and the caret survives: a fraction, a power, ᴇ", async ({ page }) => {
        await closes(page, "(→3+1/2→", "\\left(3+\\frac12\\right)");
        await page.evaluate(() => window.n62.entry.clear());
        await closes(page, "(→3+2^3→", "\\left(3+2^3\\right)");
        await page.evaluate(() => window.n62.entry.clear());
        await closes(page, "(→2e3", "\\left(2\\emark3\\right)");
        await page.keyboard.press("Enter");
        await expect(page.locator('[data-status="done"]')).toHaveCount(1);
        await expect(lastResult(page)).toHaveAttribute("data-text", "2000");
      });

      test("the line typed as ( 2e3 ) gives the same line (the control)", async ({ page }) => {
        await keys(page, "(2e3)");
        expect(await entryValue(page)).toBe("\\left(2\\emark3\\right)");
      });

      test("dead: nothing between the pair and the caret, a non-empty pair before, no pair at all", async ({ page }) => {
        await dead(page, "(→");
        await page.evaluate(() => window.n62.entry.clear());
        await dead(page, "(1)3");
        await page.evaluate(() => window.n62.entry.clear());
        await dead(page, "3");
        await page.evaluate(() => window.n62.entry.clear());
        await dead(page, "");
      });

      test("inside a pair as before: (1+2)*3 and (1/2)*4 are unchanged", async ({ page }) => {
        await keys(page, "(1+2)*3");
        expect(await entryValue(page)).toBe("\\left(1+2\\right)\\times3");
        await page.evaluate(() => window.n62.entry.clear());
        await keys(page, "(1/2)*4");
        expect(await entryValue(page)).toBe("\\left(\\frac12\\right)\\times4");
      });

      test("controls: } and ] keep today's rule (dead with no such pair), | opens an absolute value", async ({ page }) => {
        await keys(page, "(→3");
        const before = await entryValue(page);
        await keys(page, "}]");
        expect(await entryValue(page)).toBe(before);
        await keys(page, "|");
        expect(await entryValue(page)).toContain("\\left|");
      });
    });
  }
});
