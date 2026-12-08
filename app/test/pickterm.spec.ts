// SPDX-License-Identifier: GPL-3.0-or-later
// R937 (owner, 2026-11-28, bug list 5 point 3: "you wanted (5x5)6x6, how can we make this robust?"): a picked row (a lit input
// or result, by Enter or a second tap) or a Paste on a line with text goes in as ONE term: brackets unless it is a plain term or a number
// (alone in a box below the line too, R988f1), a × beside a neighbour that ends or starts a term, bare after ᴇ, a store's value only. Each case checks the
// line's LaTeX after the pick and the value after Enter, on the real engine. Expected values are derived (the sum, the product).
// The helper's own table is src/entry/pickTerm.test.ts. Phone-sized, as the probe tools/probes/pick-insert.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { COPY, PASTE, entryValue, flick, open, setClipboard, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 915 }, permissions: ["clipboard-read", "clipboard-write"] });

const rows = (page: Page) => page.locator("article.item[data-status]");
const finished = (page: Page): Promise<number> => page.locator('[data-status="done"], [data-status="error"]').count();

type How = "enter" | "tap2" | "paste";
type Row = string[] | { latex: string };
interface Case {
  name: string;
  view?: "home" | "cas";
  /** One-line entry (Mode ▸ Entry), set through the session as entry.spec.ts does. */
  oneLine?: true;
  /** Instead of Enter on Home: the unit view opens on the line and evaluates it (Shift + ᴇ's neighbour, the template key flicked up); this message shows. */
  unitMessage?: string;
  rows: Row[];
  /** The line before the pick: keys, or LaTeX set on the field. */
  line: string[] | { latex: string };
  /** Which row is picked (default the first), and its part. */
  pick?: number;
  part: "input" | "result";
  /** The caret before the pick: an offset (0 = the line's start); default the end. `all`: the whole line selected. */
  caret?: number | "all";
  how?: How[];
  /** The line after the pick, `\res{k}` read as `\res{N}`; `paste`: its own, when Paste goes in as a plain number. */
  entry: string;
  paste?: string;
  /** The last row's result (data-text) after Enter. */
  value: string | RegExp;
}

const cases: Case[] = [
  { name: "5×5 + input 6×6", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], part: "input", how: ["enter", "tap2"], entry: "5\\times5\\times\\left(6\\times6\\right)", value: "900" },
  { name: "5×5 + result 36", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], part: "result", how: ["enter", "tap2", "paste"], entry: "5\\times5\\times\\res{N}{36}", paste: "5\\times5\\times36", value: "900" },
  { name: "5 + result 36", rows: [["d6", "mul", "d6"]], line: ["d5"], part: "result", how: ["tap2", "paste"], entry: "5\\times\\res{N}{36}", paste: "5\\times36", value: "180" },
  { name: "5 + Paste 1/3 (0.333…)", rows: [["d1", "div", "d3"]], line: ["d5"], part: "result", how: ["paste"], entry: "", paste: `5\\times0.${"3".repeat(40)}`, value: "1.66666666667" },
  { name: "caret at the start of 5×5 + input 6×6", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], caret: 0, part: "input", entry: "\\left(6\\times6\\right)\\times5\\times5", value: "900" },
  { name: "caret at the start of 5×5 + input 2+3", rows: [["d2", "add", "d3"]], line: ["d5", "mul", "d5"], caret: 0, part: "input", entry: "\\left(2+3\\right)\\times5\\times5", value: "125" },
  { name: "caret at the start of 5×5 + result 36", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], caret: 0, part: "result", how: ["enter", "paste"], entry: "\\res{N}{36}\\times5\\times5", paste: "36\\times5\\times5", value: "900" },
  { name: "caret between 1|2 + input 5", rows: [["d5"]], line: ["d1", "d2"], caret: 1, part: "input", entry: "1\\times5\\times2", value: "10" },
  { name: "2+ + input 3×4", rows: [["d3", "mul", "d4"]], line: ["d2", "add"], part: "input", entry: "2+\\left(3\\times4\\right)", value: "14" },
  { name: "2× + input 3+4", rows: [["d3", "add", "d4"]], line: ["d2", "mul"], part: "input", how: ["enter", "tap2"], entry: "2\\times\\left(3+4\\right)", value: "14" },
  { name: "2÷□ + input 3+4: the denominator, bracketed (R988f1)", rows: [["d3", "add", "d4"]], line: ["d2", "div"], part: "input", entry: "\\frac{2}{\\left(3+4\\right)}", value: "0.285714285714" },
  { name: "sin(□) + input 3+4: the argument, bracketed (R988f1)", rows: [["d3", "add", "d4"]], line: ["sin"], part: "input", entry: "\\sin\\left(\\left(3+4\\right)\\right)", value: "0.656986598719" },
  { name: "5^□ + input 2+1: the exponent, bracketed (R988f1)", rows: [["d2", "add", "d1"]], line: ["d5", "pow"], part: "input", entry: "5^{\\left(2+1\\right)}", value: "125" },
  { name: "5 + result −3 (of 2−5)", rows: [["d2", "sub", "d5"]], line: ["d5"], part: "result", how: ["enter", "paste"], entry: "5\\times\\res{N}{-3}", paste: "5\\times\\left(-3\\right)", value: "-15" },
  { name: "5 + input 2−5", rows: [["d2", "sub", "d5"]], line: ["d5"], part: "input", entry: "5\\times\\left(2-5\\right)", value: "-15" },
  { name: "5 + input (−)3", rows: [["neg", "d3"]], line: ["d5"], part: "input", entry: "5\\times\\left(-3\\right)", value: "-15" },
  { name: "5 + input 1÷3: a fraction is bracketed like any non-plain term", rows: [["d1", "div", "d3"]], line: ["d5"], part: "input", entry: "5\\times\\left(\\frac13\\right)", value: "1.66666666667" },
  { name: "2× + input 5▶A: the value only, A stays 9", rows: [{ latex: "5\\blacktriangleright A" }, { latex: "9\\blacktriangleright A" }], line: ["d2", "mul"], part: "input", entry: "2\\times5", value: "10" },
  { name: "1.5ᴇ + input (−)3: bare after ᴇ", rows: [["neg", "d3"]], line: { latex: "1.5\\emark" }, part: "input", entry: "1.5\\emark-3", value: "0.0015" },
  { name: "1.5ᴇ + result −3: bare after ᴇ", rows: [["d2", "sub", "d5"]], line: { latex: "1.5\\emark" }, part: "result", how: ["enter", "paste"], entry: "1.5\\emark-3", value: "0.0015" },
  { name: "a whole-line selection + input 6×6 replaces the line", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], caret: "all", part: "input", entry: "6\\times6", value: "36" },
  { name: "f + input x+1 is f×(x+1), never the call f(x+1)", view: "cas", rows: [["x", "add", "d1"]], line: { latex: "f" }, part: "input", entry: "f\\times\\left(x+1\\right)", value: /^f/ },
  { name: "R937f1: 5× + input Ans+1 is 5×(Ans+1) = 40, never 5×Ans+1 = 36", rows: [["d2", "add", "d4"], ["shift", "add", "add", "d1"]], line: ["d5", "mul"], pick: 1, part: "input", entry: "5\\times\\left(\\ans+1\\right)", value: "40" },
  { name: "CAS 2 + input x+1", view: "cas", rows: [["x", "add", "d1"]], line: ["d2"], part: "input", entry: "2\\times\\left(x+1\\right)", value: /^2\*?(?:x\+2|\(x\+1\))$/ },
  { name: "CAS 2 + input matrix", view: "cas", rows: [{ latex: "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}" }], line: ["d2"], part: "input", entry: "2\\times\\left(\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}\\right)", value: /^\[\[2,4\],\[6,8\]\]$/ },
  { name: "unit view 2± + input 0.1+0.1: bracketed, so the view refuses it", rows: [{ latex: "0.1+0.1" }], line: { latex: "2\\pm" }, part: "input", entry: "2\\pm\\left(0.1+0.1\\right)", unitMessage: "± needs a plain number", value: "" },
  { name: "one-line 1÷ + input 2π: 1÷(2π), never (1/2)*π", oneLine: true, rows: [{ latex: "2\\pi" }], line: ["d1", "div"], part: "input", entry: "1\\div\\left(2\\pi\\right)", value: "0.159154943092" },
  { name: "one-line 3^ + input 2π: 3^(2π)", oneLine: true, rows: [{ latex: "2\\pi" }], line: ["d3", "pow"], part: "input", entry: '3\\char"5E \\left(2\\pi\\right)', value: "995.041644893" },
];

test.setTimeout(90_000);
for (const c of cases)
  for (const how of c.how ?? ["enter"])
    test(`${c.name} (${how})`, async ({ page }) => {
      await open(page, "");
      await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
      if (c.view) await page.evaluate((v) => window.n62.session.setView(v), c.view);
      if (c.oneLine) await page.evaluate(() => window.n62.session.setEntry("line"));
      for (const r of c.rows) {
        const n = await finished(page);
        if (Array.isArray(r)) await tap(page, [...r, "enter"]);
        else await page.evaluate((l) => window.n62.session.submit(l), r.latex);
        await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(n + 1);
      }
      if (Array.isArray(c.line)) await tap(page, c.line);
      else await page.evaluate((l) => window.n62.entry.set(l, {}), c.line.latex);
      const aim = async (): Promise<void> => {
        if (c.caret === undefined) return;
        await page.evaluate((at) => {
          const mf = window.n62.entry.field as unknown as { position: number; select(): void };
          if (at === "all") mf.select();
          else mf.position = at;
        }, c.caret);
      };
      await aim();
      const target = rows(page).nth(c.pick ?? 0).locator(c.part === "input" ? ".in" : ".result");
      const n = await finished(page);
      if (how === "paste") {
        await target.tap();
        await tap(page, COPY); // the lit result's full value, on this context's own clipboard
        await expect(page.getByTestId("notice")).toBeVisible();
        await aim();
        await tap(page, PASTE);
      } else {
        await target.tap();
        if (how === "tap2") await target.tap();
        else await tap(page, ["enter"]);
      }
      const want = how === "paste" && c.paste !== undefined ? c.paste : c.entry;
      await expect.poll(async () => (await entryValue(page)).replace(/\\res\{\d+\}/g, "\\res{N}")).toBe(want);
      if (c.unitMessage !== undefined) {
        await flick(page, "tmpl", "up");
        await page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
        await flick(page, "enter", "up"); // evaluate at once
        await expect(page.getByTestId("unit-message")).toContainText(c.unitMessage);
        await expect(page.getByTestId("unit-result")).toHaveCount(0);
        return;
      }
      await tap(page, ["enter"]);
      await expect.poll(() => finished(page), { timeout: 20_000 }).toBeGreaterThan(n);
      const last = rows(page).last();
      {
        const r = last.locator(".result");
        if (typeof c.value === "string") await expect(r).toHaveAttribute("data-text", c.value);
        else expect(await r.getAttribute("data-text")).toMatch(c.value);
      }
    });

test("the first of A stays 9: picking 5▶A onto 2× never stores", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  for (const l of ["5\\blacktriangleright A", "9\\blacktriangleright A"]) {
    const n = await finished(page);
    await page.evaluate((x) => window.n62.session.submit(x), l);
    await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(n + 1);
  }
  await tap(page, ["d2", "mul"]);
  await rows(page).first().locator(".in").tap();
  await tap(page, ["enter"]);
  await expect.poll(() => entryValue(page)).toBe("2\\times5");
  await tap(page, ["enter"]);
  await expect.poll(() => finished(page)).toBe(3);
  await page.evaluate(() => window.n62.session.submit("A"));
  await expect.poll(() => finished(page)).toBe(4);
  await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", "9");
});

// A unit result (72 km/h, the unit view's Home row) is a chip beside the 2: 2×[72 km/h] is 144 km/h (R937 also holds it after 2×), where the chip beside a
// number was refused ("put × between a result and a number").
test("2 + result 72 km/h: a unit chip gets its ×, and Enter gives 144 km/h", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  const plan = async (steps: string): Promise<void> => {
    for (const k of steps.split(" ")) {
      if (k.startsWith("↑")) await flick(page, k.slice(1), "up");
      else await tap(page, [k]);
    }
  };
  await plan("d7 d2");
  await flick(page, "tmpl", "up");
  await page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
  await plan("d4 d9 div ↑d3 ↑enter");
  await expect(page.getByTestId("unit-result")).toBeVisible();
  await tap(page, ["esc"]); // leaves the view: the row stays in Home
  await expect(rows(page)).toHaveCount(1);
  await page.evaluate(() => window.n62.entry.clear()); // (the view leaves the 72 it was opened on)
  await tap(page, ["d2"]);
  await rows(page).first().locator(".result").tap();
  await tap(page, ["enter"]);
  await expect.poll(() => entryValue(page)).toMatch(/^2\\times\\res\{\d+\}\{72/);
  await tap(page, ["enter"]);
  await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(2);
  const r = rows(page).last().locator(".result");
  await expect(r).toHaveAttribute("data-text", "144");
  await expect(rows(page).last()).toContainText("km/h");
});

// R937f1: the power key on a selection takes a chip as one term only when the selection IS one chip: Ans+1 selected, x² raises the sum.
test("select Ans+1, then x²: (Ans+1)², never Ans+1²", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["d2", "add", "d4", "enter"]);
  await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(1);
  await tap(page, ["shift", "add", "add", "d1"]);
  await page.evaluate(() => (window.n62.entry.field as unknown as { select(): void }).select());
  await tap(page, ["sq"]);
  await expect.poll(() => entryValue(page)).toMatch(/^\\left\(\\ans\+1\\right\)\^\{?2\}?$/);
  await tap(page, ["enter"]);
  await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(2);
  await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", "49");
});

// R988 (hunt 2026-12-07, F1; owner, 2026-12-07): a Paste on the empty line that is not one plain term (a sign, a sum, a complex)
// goes in brackets too, so the key after it takes the whole value: Paste −3 then x² is (−3)² = 9, never −3² = −9 (the pick
// of the same result gives its chip and 9). A plain number stays bare; a recalled input stays as typed. Values derived.
interface EmptyCase {
  name: string;
  /** A clipboard text, or `copy`: the result of 2−5 lit and copied with the Copy key (the hunt's route). */
  clip: string | "copy";
  line: string;
  keys: string[];
  value: string;
}
const emptyCases: EmptyCase[] = [
  { name: "Copy the result of 2−5, Paste, x²: (−3)² = 9", clip: "copy", line: "\\left(-3\\right)", keys: ["sq"], value: "9" },
  { name: "Paste −1.5, x²: (−1.5)² = 2.25", clip: "-1.5", line: "\\left(-1.5\\right)", keys: ["sq"], value: "2.25" },
  { name: "Paste 1+2*i, ÷ 2: (1+2i)/2 = 0.5+i", clip: "1+2*i", line: "\\left(1+2\\imaginaryI\\right)", keys: ["div", "d2"], value: "0.5+i" },
  { name: "control: Paste 36 stays bare, x²: 1296", clip: "36", line: "36", keys: ["sq"], value: "1296" },
];
for (const c of emptyCases)
  test(`R988 empty line: ${c.name}`, async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    if (c.clip === "copy") {
      await tap(page, ["d2", "sub", "d5", "enter"]);
      await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(1);
      await rows(page).first().locator(".result").tap();
      await tap(page, COPY);
      await expect(page.getByTestId("notice")).toBeVisible();
      await tap(page, ["esc"]); // the pick lets go; the line stays empty
    } else await setClipboard(page, c.clip);
    await expect.poll(() => entryValue(page)).toBe("");
    const n = await finished(page);
    await tap(page, PASTE);
    await expect.poll(() => entryValue(page)).toBe(c.line);
    await tap(page, [...c.keys, "enter"]);
    await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(n + 1);
    await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", c.value);
  });

test("R988 control: a recalled input (−)3 on the empty line stays as typed, x² gives −9", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["neg", "d3", "enter"]);
  await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(1);
  await rows(page).first().locator(".in").tap();
  await tap(page, ["enter"]);
  await expect.poll(() => entryValue(page)).toBe("-3");
  await tap(page, ["sq", "enter"]);
  await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(2);
  await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", "-9");
});

// R988f1 (pass 308's entry default 1): a Paste or a picked input alone in a box below the line (an exponent, a numerator, an
// argument) is on a line with text, so R937's rule holds there too: brackets unless one plain term, a number, i or a list. 5^□,
// Paste −3, x² is 5^((−3)²) = 5⁹, never 5^(−3²) = 5^(−9). Textbook entry; values derived. (A numerator was bracketed already:
// the denominator's box after it counts as a neighbour; its case guards that.)
interface BoxCase {
  name: string;
  /** The line before the pick. */
  line: string[];
  /** A clipboard text, `copy` (the result of 2−5 lit and copied), or `input` (the input 2−5 picked with Enter). */
  clip: string | "copy" | "input";
  /** The line right after the pick, and the keys after it. */
  entry: string;
  keys: string[];
  value: string;
}
const boxCases: BoxCase[] = [
  { name: "5^□, Paste a copied −3 (of 2−5), x²: 5^((−3)²) = 1953125", line: ["d5", "pow"], clip: "copy", entry: "5^{\\left(-3\\right)}", keys: ["sq"], value: "1953125" },
  { name: "2+ a numerator takes a Paste of −3 (Paste reads numbers, not 1+2; a b/c on the empty line cycles a result), x², over 3: 2+(−3)²/3 = 5", line: ["d2", "add", "frac"], clip: "-3", entry: "2+\\frac{\\left(-3\\right)}{\\placeholder{}}", keys: ["sq", "down", "d3"], value: "5" },
  { name: "1÷□ (a denominator), Paste −3, x²: 1/(−3)² = 1/9", line: ["d1", "frac"], clip: "-3", entry: "\\frac{1}{\\left(-3\\right)}", keys: ["sq"], value: "0.111111111111" },
  { name: "5^□, pick the input 2−5, x²: 5^((2−5)²) = 1953125", line: ["d5", "pow"], clip: "input", entry: "5^{\\left(2-5\\right)}", keys: ["sq"], value: "1953125" },
  { name: "control: 2^□, Paste 36 stays bare: 2³⁶", line: ["d2", "pow"], clip: "36", entry: "2^{36}", keys: [], value: "68719476736" },
  { name: "control: 2^(1+□), Paste −3 beside text as before: 2^(1+(−3)) = 0.25", line: ["d2", "pow", "d1", "add"], clip: "-3", entry: "2^{1+\\left(-3\\right)}", keys: [], value: "0.25" },
];
for (const c of boxCases)
  test(`R988f1 box below the line: ${c.name}`, async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    if (c.clip === "copy" || c.clip === "input") {
      await tap(page, ["d2", "sub", "d5", "enter"]);
      await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(1);
    }
    if (c.clip === "copy") {
      await rows(page).first().locator(".result").tap();
      await tap(page, COPY);
      await expect(page.getByTestId("notice")).toBeVisible();
      await tap(page, ["esc"]); // the pick lets go; the line stays empty
    } else if (c.clip !== "input") await setClipboard(page, c.clip);
    await expect.poll(() => entryValue(page)).toBe("");
    await tap(page, c.line);
    const n = await finished(page);
    if (c.clip === "input") {
      await rows(page).first().locator(".in").tap();
      await tap(page, ["enter"]);
    } else await tap(page, PASTE);
    await expect.poll(() => entryValue(page)).toBe(c.entry);
    await tap(page, [...c.keys, "enter"]);
    await expect.poll(() => finished(page), { timeout: 20_000 }).toBe(n + 1);
    await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", c.value);
  });
