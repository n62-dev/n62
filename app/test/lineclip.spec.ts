// SPDX-License-Identifier: GPL-3.0-or-later
// R1107 (UI test round 3): Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+Z on the entry line. Copy and cut wrote MathLive's `$$ 34\times2 $$`,
// which Paste refused, so a cut line was gone; after a click on the empty history Ctrl+V and Ctrl+Z did nothing. Now the
// clipboard's plain text is what Shift + Select writes, our own type beside it holds the line's LaTeX and chips, and text
// from outside is never read as LaTeX. Key sequences on the real engine; expected values are derived (34 × 2 = 68,
// √16 + 1 = 5, 12 ÷ 4 = 3, 1,5 + 2 = 3,5).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, KEYCOPY, lastResult, open, setClipboard, tap, tapTwice, useClipboardLock } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
// The system clipboard is one for the whole browser: these tests run one after another.
test.describe.configure({ mode: "serial" });
useClipboardLock(); // A281: Ctrl+C, X and V are real browser copies and pastes of the system clipboard

const ready = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.evaluate(() => window.n62.entry.focus());
};

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await ready(page);
});

const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
const press = async (page: Page, ...keys: string[]): Promise<void> => {
  for (const k of keys) await page.keyboard.press(k);
};
const focusLine = (page: Page): Promise<void> => page.evaluate(() => window.n62.entry.focus());
const clearLine = (page: Page): Promise<void> => page.evaluate(() => window.n62.entry.clear());
const rows = (page: Page) => page.locator('[data-status="done"]');
const resultIs = async (page: Page, text: string, n = 1): Promise<void> => {
  await expect(rows(page)).toHaveCount(n, { timeout: 15_000 });
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
};

/** Type `keys` on the keypad and give the line once it has them. */
async function typed(page: Page, keys: string[]): Promise<string> {
  await tap(page, keys);
  await focusLine(page);
  await expect.poll(() => entryValue(page)).not.toBe("");
  return entryValue(page);
}

/** A click on the history's empty part: the focus goes to the page. */
async function clickHistory(page: Page): Promise<void> {
  const box = await page.locator("section.history").first().boundingBox();
  if (!box) throw new Error("no history");
  // (again if the field's own focus from the step before, a frame late, lands after the click)
  await expect(async () => {
    await page.mouse.click(box.x + 20, box.y + 20);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  }).toPass();
}

const CASES = [
  { name: "34×2", keys: ["d3", "d4", "mul", "d2"], textbook: "34×2", line: "34×2", value: "68" },
  { name: "1/2", keys: ["d1", "div", "d2"], textbook: "1/2", line: "1÷2", value: "0.5" },
  { name: "√16+1", keys: ["shift", "sq", "d1", "d6", "right", "add", "d1"], textbook: "sqrt(16)+1", line: "sqrt(16)+1", value: "5" },
  { name: "x²", keys: ["x", "sq"], textbook: "x^2", line: "x^2", value: "x^2" },
] as const;

for (const mode of ["textbook", "line"] as const) {
  for (const c of CASES) {
    for (const [way, chord] of [["cut", "ControlOrMeta+x"], ["copy", "ControlOrMeta+c"]] as const) {
      test(`${mode} ${c.name}: Ctrl+A, ${way}, Ctrl+V gives the same line and value`, async ({ page }) => {
        if (mode === "line") await page.evaluate(() => window.n62.session.setEntry("line"));
        const line = await typed(page, [...c.keys]);
        await press(page, "ControlOrMeta+a");
        await setClipboard(page, "untouched"); // the system clipboard may still hold the test before's text
        await tap(page, KEYCOPY); // what Shift + Select writes for this selection
        await expect.poll(() => clipboard(page)).toBe(c[mode]);
        await setClipboard(page, "untouched");
        await focusLine(page);
        await press(page, chord);
        await expect.poll(() => clipboard(page)).toBe(c[mode]);
        if (way === "cut") await expect.poll(() => entryValue(page)).toBe("");
        else {
          expect(await entryValue(page)).toBe(line);
          await clearLine(page);
        }
        await press(page, "ControlOrMeta+v");
        await expect.poll(() => entryValue(page)).toBe(line);
        await press(page, "Enter");
        await resultIs(page, c.value);
      });
    }
  }
}

test("nothing selected: Ctrl+C and Ctrl+X copy the whole line and leave it (as MathLive did)", async ({ page }) => {
  const line = await typed(page, ["d3", "d4", "mul", "d2"]);
  for (const chord of ["ControlOrMeta+c", "ControlOrMeta+x"]) {
    await setClipboard(page, "untouched");
    await focusLine(page);
    await press(page, chord);
    await expect.poll(() => clipboard(page)).toBe("34×2");
    expect(await entryValue(page)).toBe(line);
  }
});

test("Ctrl+Z after Ctrl+X brings the line back", async ({ page }) => {
  const line = await typed(page, ["d3", "d4", "mul", "d2"]);
  await press(page, "ControlOrMeta+a", "ControlOrMeta+x");
  await expect.poll(() => entryValue(page)).toBe("");
  await press(page, "ControlOrMeta+z");
  await expect.poll(() => entryValue(page)).toBe(line);
});

test("from the page body, after a click on the empty history, Ctrl+V and Ctrl+Z reach the line", async ({ page }) => {
  const line = await typed(page, ["d3", "d4", "mul", "d2"]);
  await press(page, "ControlOrMeta+a", "ControlOrMeta+x");
  await expect.poll(() => entryValue(page)).toBe("");
  await clickHistory(page);
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe(line);
  await clickHistory(page);
  await press(page, "ControlOrMeta+z");
  await expect.poll(() => entryValue(page)).toBe("");
  await clickHistory(page);
  await press(page, "ControlOrMeta+y");
  await expect.poll(() => entryValue(page)).toBe(line);
});

test("a selection inside a box: the numerator cut and pasted back", async ({ page }) => {
  const line = await typed(page, ["d1", "d2", "div", "d4"]);
  await page.evaluate(() => {
    const mf = window.n62.entry.field!;
    for (let a = mf.lastOffset; a >= 0; a--) // the innermost range: inside the numerator
      for (let b = a + 1; b <= mf.lastOffset; b++)
        if (mf.getValue(a, b, "latex") === "12") return void (mf.selection = { ranges: [[a, b]] });
    throw new Error("no 12 to select");
  });
  await setClipboard(page, "untouched");
  await press(page, "ControlOrMeta+x");
  await expect.poll(() => clipboard(page)).toBe("12");
  await expect.poll(() => entryValue(page)).not.toContain("12");
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe(line);
  await press(page, "Enter");
  await resultIs(page, "3");
});

test("comma mode: 1,5+2 cut and pasted keeps the decimal comma", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
  const line = await typed(page, ["d1", "dot", "d5", "add", "d2"]);
  await setClipboard(page, "untouched");
  await press(page, "ControlOrMeta+a", "ControlOrMeta+x");
  await expect.poll(() => clipboard(page)).toBe("1,5+2");
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe(line);
  await press(page, "Enter");
  await resultIs(page, "3,5");
});

test("a result chip cut before a reload pastes with its value", async ({ page }) => {
  await tap(page, ["d2", "dot", "d5", "enter"]);
  await resultIs(page, "2.5");
  await tap(page, ["up", "enter"]);
  await focusLine(page);
  await expect.poll(() => entryValue(page)).toContain("\\res{");
  const line = await entryValue(page);
  await press(page, "ControlOrMeta+a", "ControlOrMeta+x");
  await expect.poll(() => entryValue(page)).toBe("");
  await page.reload();
  await ready(page);
  await page.waitForFunction(() => window.n62.entry.field !== undefined && window.n62.entry.field !== null); // (the field loads after the engine can be ready)
  await focusLine(page);
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe(line);
  await tap(page, ["mul", "d2", "enter"]);
  await resultIs(page, "5");
});

test("control: text from outside is never read as LaTeX", async ({ page }) => {
  await tap(page, ["d7"]);
  await focusLine(page);
  for (const text of ["\\frac{1}{2}", "34×2", "$$ 34\\times2 $$"]) {
    await setClipboard(page, text);
    await press(page, "ControlOrMeta+v");
    await expect(page.getByTestId("notice")).toHaveText("Paste: not a number");
    expect(await entryValue(page)).toBe("7");
  }
});

test("control: under an open sheet Ctrl+X and Ctrl+V leave the line (R922), from the page too", async ({ page }) => {
  const line = await typed(page, ["d3", "d4"]);
  await setClipboard(page, "12");
  await tap(page, ["tmpl"]);
  await expect(page.getByTestId("menu")).toBeVisible();
  await focusLine(page);
  await press(page, "ControlOrMeta+a", "ControlOrMeta+x", "ControlOrMeta+v");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await press(page, "ControlOrMeta+v");
  await page.waitForTimeout(300);
  expect(await entryValue(page)).toBe(line);
  expect(await clipboard(page)).toBe("12");
});

test("control: a text field keeps its own Ctrl+V and Ctrl+Z", async ({ page }) => {
  const line = await typed(page, ["d3", "d4"]);
  await setClipboard(page, "12");
  await page.evaluate(() => {
    const input = Object.assign(document.createElement("input"), { id: "field" });
    input.style.cssText = "position:fixed;top:0;left:0;z-index:99";
    document.body.append(input);
    input.focus();
  });
  await press(page, "ControlOrMeta+v");
  await expect(page.locator("#field")).toHaveValue("12");
  await press(page, "ControlOrMeta+z");
  await expect(page.locator("#field")).toHaveValue("");
  expect(await entryValue(page)).toBe(line);
});

/** Select the innermost range of the line whose LaTeX is `latex`. */
const select = (page: Page, latex: string): Promise<void> =>
  page.evaluate((want) => {
    const mf = window.n62.entry.field!;
    for (let a = mf.lastOffset; a >= 0; a--)
      for (let b = a + 1; b <= mf.lastOffset; b++)
        if (mf.getValue(a, b, "latex") === want) return void (mf.selection = { ranges: [[a, b]] });
    throw new Error(`no ${want} to select`);
  }, latex);

// A part of a line cut and pasted back is the line again: no × and no brackets, which the whole line gets (R937)
const PARTS = [
  { keys: ["d1", "d2", "add", "d4"], part: "+4", value: "16" },
  { keys: ["d3", "d4", "d5"], part: "34", value: "345" },
  { keys: ["d2", "add", "d3", "mul", "d4"], part: "2+3", value: "14" },
] as const;
for (const p of PARTS) {
  test(`a part of a line, ${p.part}, cut and pasted back gives the same line and value`, async ({ page }) => {
    const line = await typed(page, [...p.keys]);
    await select(page, p.part);
    await press(page, "ControlOrMeta+x");
    await expect.poll(() => entryValue(page)).not.toBe(line);
    await press(page, "ControlOrMeta+v");
    await expect.poll(() => entryValue(page)).toBe(line);
    await press(page, "Enter");
    await resultIs(page, p.value);
  });
}

test("a whole line pasted onto a line with text is one term (R937): 2+3 after 5× is 25", async ({ page }) => {
  await typed(page, ["d2", "add", "d3"]);
  await setClipboard(page, "untouched");
  await press(page, "ControlOrMeta+a", "ControlOrMeta+c");
  await expect.poll(() => clipboard(page)).toBe("2+3");
  await clearLine(page);
  await tap(page, ["d5", "mul"]);
  await focusLine(page);
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toContain("\\left(2+3\\right)");
  await press(page, "Enter");
  await resultIs(page, "25");
});

/** Put the caret at the line's start (`true`) or end. */
const caret = (page: Page, start: boolean): Promise<void> =>
  page.evaluate((first) => void (window.n62.entry.field!.position = first ? 0 : window.n62.entry.field!.lastOffset), start);

// R985: a pasted part never looks like a mixed number: ½ after 3 is 3×½ = 1.5, and 3 before ½ is 3×½ too
test("a cut ½ pasted after 3 is 3×½, never drawn like 3½", async ({ page }) => {
  await typed(page, ["d1", "div", "d2", "right", "add", "d1"]);
  await select(page, "\\frac12");
  await setClipboard(page, "untouched");
  await press(page, "ControlOrMeta+c");
  await expect.poll(() => clipboard(page)).not.toBe("untouched");
  await clearLine(page);
  await tap(page, ["d3"]);
  await focusLine(page);
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe("3\\times\\frac12");
  await press(page, "Enter");
  await resultIs(page, "1.5");
});

test("a cut 3 pasted before ½ gets a × too", async ({ page }) => {
  await typed(page, ["d3", "add", "d1"]);
  await select(page, "3");
  await press(page, "ControlOrMeta+x");
  await clearLine(page);
  await tap(page, ["d1", "div", "d2"]);
  await focusLine(page);
  await caret(page, true);
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe("3\\times\\frac12");
  await press(page, "Enter");
  await resultIs(page, "1.5");
});

// R1102: a part that is a result chip is bracketed where a power would bind into its drawn value
/** A result of −1.5, then its chip on the line. */
async function negativeChip(page: Page): Promise<string> {
  await tap(page, ["neg", "d1", "dot", "d5", "enter"]);
  await resultIs(page, "-1.5");
  await tap(page, ["up", "enter"]);
  await focusLine(page);
  await expect.poll(() => entryValue(page)).toContain("\\res{");
  return entryValue(page);
}

test("a negative result's chip, a part, pasted over the base of a power is squared whole", async ({ page }) => {
  const chip = await negativeChip(page);
  await tap(page, ["add", "d1"]);
  await focusLine(page);
  await select(page, chip);
  await press(page, "ControlOrMeta+c");
  await clearLine(page);
  await tap(page, ["d3", "sq"]);
  await focusLine(page);
  await select(page, "3");
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe(`\\left(${chip}\\right)^2`);
  await press(page, "Enter");
  await resultIs(page, "2.25", 2);
});

test("a power, a part, pasted after a negative result's chip squares it whole", async ({ page }) => {
  await tap(page, ["d3", "sq"]);
  await focusLine(page);
  await select(page, "^2");
  await setClipboard(page, "untouched");
  await press(page, "ControlOrMeta+c");
  await expect.poll(() => clipboard(page)).not.toBe("untouched");
  await clearLine(page);
  const chip = await negativeChip(page);
  await press(page, "ControlOrMeta+v");
  await expect.poll(() => entryValue(page)).toBe(`\\left(${chip}\\right)^2`);
  await press(page, "Enter");
  await resultIs(page, "2.25", 2);
});

// An app's line takes no result and no Ans: the paste says so
for (const app of ["solve", "function"] as const) {
  test(`${app}: our own paste of Ans+1 says that it goes to Home`, async ({ page }) => {
    await tap(page, ["d2", "enter"]);
    await resultIs(page, "2");
    await tap(page, ["shift", "add", "add", "d1"]);
    await focusLine(page);
    await setClipboard(page, "untouched");
    await press(page, "ControlOrMeta+a", "ControlOrMeta+x");
    await expect.poll(() => clipboard(page)).not.toBe("untouched");
    await page.evaluate((id) => window.n62.shell.open(id), app);
    await focusLine(page);
    await press(page, "ControlOrMeta+v");
    await expect(page.getByTestId("notice")).toHaveText("Paste: a result goes to Home's line");
    expect(await entryValue(page)).toBe("");
  });
}

// R1107f1: a result chip pasted as a part gets a × beside a term, as a whole pick does: −1.5 after √16 was drawn √16−1.5
/** A result, its chip cut out of "chip + 1" onto the clipboard, the line left empty. */
async function chipPart(page: Page, keys: string[], value: string): Promise<string> {
  await tap(page, [...keys, "enter"]);
  await resultIs(page, value);
  await tap(page, ["up", "enter"]);
  await focusLine(page);
  await expect.poll(() => entryValue(page)).toContain("\\res{");
  const chip = await entryValue(page);
  await tap(page, ["add", "d1"]);
  await focusLine(page);
  await select(page, chip);
  await copied(page);
  await clearLine(page);
  return chip;
}
const copied = async (page: Page): Promise<void> => {
  await setClipboard(page, "untouched");
  await press(page, "ControlOrMeta+c");
  await expect.poll(() => clipboard(page)).not.toBe("untouched");
};
const NEG = ["neg", "d1", "dot", "d5"];
const POS = ["d2", "dot", "d5"];
const ROOT = "\\sqrt{16}";
const paste = async (page: Page): Promise<void> => {
  await focusLine(page);
  await press(page, "ControlOrMeta+v");
};

const AFTER = [
  { name: "√16", keys: ["shift", "sq", "d1", "d6", "right"], before: ROOT, value: "-6" },
  { name: "one half", keys: ["d1", "div", "d2", "right"], before: "\\frac12", value: "-0.75" },
  { name: "(2)", keys: ["paren", "d2", "right"], before: "\\left(2\\right)", value: "-3" },
  { name: "3!", keys: ["d3"], hw: "!", before: "3!", value: "-9" },
  { name: "the digit 2", keys: ["d2"], before: "2", value: "-3" },
  { name: "x", keys: ["x"], before: "x" },
] as const;
for (const a of AFTER) {
  test(`a result's chip, a part, pasted after ${a.name} gets a ×`, async ({ page }) => {
    const chip = await chipPart(page, NEG, "-1.5");
    await typed(page, [...a.keys]);
    if ("hw" in a) await page.keyboard.type(a.hw);
    await expect.poll(() => entryValue(page)).toBe(a.before);
    await paste(page);
    await expect.poll(() => entryValue(page)).toBe(`${a.before}\\times${chip}`);
    if (!("value" in a)) return;
    await press(page, "Enter");
    await resultIs(page, a.value, 2);
  });
}

for (const b of [
  { name: "x", keys: ["x", "add", "d1"], part: "x" },
  { name: "(2)", keys: ["paren", "d2", "right", "add", "d1"], part: "\\left(2\\right)" },
  { name: "√16", keys: ["shift", "sq", "d1", "d6", "right", "add", "d1"], part: ROOT },
]) {
  test(`${b.name}, a part, pasted before a result's chip gets a ×`, async ({ page }) => {
    await typed(page, b.keys);
    await select(page, b.part);
    await copied(page);
    await clearLine(page);
    const chip = await negativeChip(page);
    await caret(page, true);
    await paste(page);
    await expect.poll(() => entryValue(page)).toBe(`${b.part}\\times${chip}`);
  });
}

test("a positive result's chip, a part, pasted after √16 gets a × too", async ({ page }) => {
  const chip = await chipPart(page, POS, "2.5");
  await typed(page, ["shift", "sq", "d1", "d6", "right"]);
  await paste(page);
  await expect.poll(() => entryValue(page)).toBe(`${ROOT}\\times${chip}`);
  await press(page, "Enter");
  await resultIs(page, "10", 2);
});

test("a chip pasted over the 3 of √16·3² gets the × and the brackets; one Undo takes it back", async ({ page }) => {
  const chip = await chipPart(page, NEG, "-1.5");
  const line = await typed(page, ["shift", "sq", "d1", "d6", "right", "d3", "sq"]);
  await select(page, "3");
  await paste(page);
  await expect.poll(() => entryValue(page)).toBe(`${ROOT}\\times\\left(${chip}\\right)^2`);
  await press(page, "ControlOrMeta+z");
  await expect.poll(() => entryValue(page)).toBe(line);
  await press(page, "ControlOrMeta+y");
  await press(page, "Enter");
  await resultIs(page, "9", 2);
});

test("control: a chip pasted after 3× gets no second ×, after 3− it keeps its brackets", async ({ page }) => {
  const chip = await chipPart(page, NEG, "-1.5");
  await typed(page, ["d3", "mul"]);
  await paste(page);
  await expect.poll(() => entryValue(page)).toBe(`3\\times${chip}`);
  await clearLine(page);
  await typed(page, ["d3", "sub"]);
  await paste(page);
  await expect.poll(() => entryValue(page)).toBe(`3-\\left(${chip}\\right)`);
  await press(page, "Enter");
  await resultIs(page, "4.5", 2);
});

// R1124: a sum chip's part pasted beside × is bracketed, and pasted beside a term gets the × too
const SUM = ["d3", "add", "d4", "shift", "d2"]; // 3+4i
for (const b of [
  { name: "2×", keys: ["d2", "mul"], before: "2\\times" },
  { name: "the digit 2", keys: ["d2"], before: "2" },
]) {
  test(`a sum chip, a part, pasted after ${b.name} is in brackets`, async ({ page }) => {
    const chip = await chipPart(page, SUM, "3+4*i");
    await typed(page, b.keys);
    await paste(page);
    await expect.poll(() => entryValue(page)).toBe(`2\\times\\left(${chip}\\right)`);
    await press(page, "ControlOrMeta+z");
    await expect.poll(() => entryValue(page)).toBe(b.before);
    await press(page, "ControlOrMeta+y");
    await press(page, "Enter");
    await resultIs(page, "6+8*i", 2);
  });
}

test("a sum chip, a part, pasted after x gets a × and the brackets", async ({ page }) => {
  const chip = await chipPart(page, SUM, "3+4*i");
  await typed(page, ["x"]);
  await paste(page);
  await expect.poll(() => entryValue(page)).toBe(`x\\times\\left(${chip}\\right)`);
});

test("×2, a part, pasted after a sum chip brackets the chip", async ({ page }) => {
  await typed(page, ["d5", "mul", "d2"]);
  await select(page, "\\times2");
  await copied(page);
  await clearLine(page);
  await tap(page, [...SUM, "enter"]);
  await resultIs(page, "3+4*i");
  await tap(page, ["up", "enter"]);
  await focusLine(page);
  await expect.poll(() => entryValue(page)).toContain("\\res{");
  const chip = await entryValue(page);
  await paste(page);
  await expect.poll(() => entryValue(page)).toBe(`\\left(${chip}\\right)\\times2`);
  await press(page, "Enter");
  await resultIs(page, "6+8*i", 2);
});

test("control: a sum chip, a part, pasted after 3+ stays bare", async ({ page }) => {
  const chip = await chipPart(page, SUM, "3+4*i");
  await typed(page, ["d3", "add"]);
  await paste(page);
  await expect.poll(() => entryValue(page)).toBe(`3+${chip}`);
});

// R1124: the cut is ⌫'s delete of the selection: a cut that brings × up to a bare chip brackets it
test("a cut of 5+ between 2× and a sum chip puts the chip in brackets", async ({ page }) => {
  await tap(page, [...SUM, "enter"]);
  await resultIs(page, "3+4*i");
  await tap(page, ["d2", "mul", "d5", "add"]);
  await tapTwice(lastResult(page)); // (the pick: ▲ on a half-typed line moves in it)
  await focusLine(page);
  await expect.poll(() => entryValue(page)).toContain("\\res{");
  await press(page, "ArrowLeft", "Shift+ArrowLeft", "Shift+ArrowLeft", "ControlOrMeta+x");
  await expect.poll(() => entryValue(page)).toMatch(/^2\\times\\left\(\\res\{\d+\}\{.*\}\\right\)$/);
  await press(page, "Enter");
  await resultIs(page, "6+8*i", 2);
});
