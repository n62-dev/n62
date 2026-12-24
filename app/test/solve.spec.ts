// SPDX-License-Identifier: GPL-3.0-or-later
// Solve app key-sequence tests on the real engine (docs/shifts/brief.md section 8, item 2).
// Expected numbers come from tests/golden/solve.yaml (oracle = mpmath 1.3.0 at 30 digits, or derived).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, flick, inUnits, open, tap, tapCounts } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

/** Apps → Solve → Symb. */
async function openSolve(page: Page): Promise<void> {
  await tap(page, ["@place", "d4"]);
  await expect(page.locator('[data-app="solve"]')).toBeVisible();
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
}

const value = (page: Page, name: string) => page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] td`);

/** Flush the shell, then wait until IndexedDB holds the Solve record that `ok` accepts. `kv.set` is fire-and-forget, so a
 *  reload right after `flush()` can come before the write on a busy host (B13). */
async function flushStored(page: Page, ok: (rec: { values?: Record<string, string>; warned?: Record<string, boolean>; entered?: Record<string, { text?: string }> }) => boolean): Promise<void> {
  await page.evaluate(() => window.n62.shell.flush());
  await expect
    .poll(
      async () => {
        const rec = await page.evaluate(
          () =>
            new Promise<{ value?: unknown } | undefined>((resolve, reject) => {
              const req = indexedDB.open("n62", 1);
              req.onerror = () => reject(req.error);
              req.onsuccess = () => {
                const get = req.result.transaction("kv", "readonly").objectStore("kv").get("app.solve");
                get.onsuccess = () => resolve(get.result as { value?: unknown } | undefined); // stamped by storage.ts
                get.onerror = () => reject(get.error);
              };
            }),
        );
        return rec?.value !== undefined && ok(rec.value as Parameters<typeof ok>[0]);
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

/** In Num: select `name` and type a new value (Clear, Shift + Esc, first: the entry holds the current value; R261: Esc puts it back). */
async function setValue(page: Page, name: string, keys: string[]): Promise<void> {
  await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
  await expect(page.getByTestId("entry-label")).toHaveText(`${name}=`);
  await tap(page, ["shift", "esc", ...keys, "enter"]);
}

test("Solve: x·e^x=5 with guess 1 gives the oracle root and the info line", async ({ page }) => {
  await openSolve(page);
  // x e^x = 5
  await tap(page, ["x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter"]);
  await expect(page.locator('[data-name="E1"] .math')).toHaveAttribute("data-latex", /x.*e.*=5/);
  await tap(page, ["@num"]);
  await expect(value(page, "x")).toBeVisible();
  await setValue(page, "x", ["d1"]);
  await expect(value(page, "x")).toHaveAttribute("data-value", "1");
  await tap(page, ["@menu", "d1"]); // Solve
  await expect(value(page, "x")).toHaveText("1.32672466524"); // oracle lambertw(5), solve.yaml lambert-xexp
  await expect(page.getByTestId("solve-info")).toHaveText("sign change in [1.32, 1.64]");
  await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
  expect(await entryValue(page)).toBe("1.32672466524");
});

test("Solve: the 2×2 system x²+y²=4, y=e^x from guesses (-1, 1) gives the oracle roots", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d2", "right", "add", "shift", "x", "pow", "d2", "right", "shift", "dot", "d4", "enter"]);
  await tap(page, ["down"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E2:");
  await tap(page, ["shift", "x", "shift", "dot", "shift", "ln", "x", "right", "enter"]);
  await tap(page, ["@num"]);
  await expect(value(page, "y")).toBeVisible();
  await setValue(page, "x", ["sub", "d1"]);
  await setValue(page, "y", ["d1"]);
  await page.locator('[data-testid="solve-table"] tr[data-name="x"] th button').tap();
  await tap(page, ["@menu", "d1"]); // Solve: two equations on, so x and y
  // oracle findroot from (-1, 1): solve.yaml sys-circle-exp-left
  await expect(value(page, "x")).toHaveText("-1.99537317006");
  await expect(value(page, "y")).toHaveText("0.135962907412");
  await expect(page.getByTestId("solve-info")).toContainText("substituted back");
  await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
});

test("Solve: polynomial roots of x⁴+x+1=0, complex included (oracle)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d4", "right", "add", "x", "add", "d1", "shift", "dot", "d0", "enter"]);
  await tap(page, ["@num"]);
  await expect(value(page, "x")).toBeVisible();
  await tap(page, ["@menu", "d2"]); // Polynomial roots
  // oracle mpmath polyroots, our order: solve.yaml poly-quartic-complex
  await expect(page.locator('[data-testid="solve-roots"] li')).toHaveText([
    "x = -0.727136084491-0.43001428833*i",
    "x = -0.727136084491+0.43001428833*i",
    "x = 0.727136084491-0.934099289461*i",
    "x = 0.727136084491+0.934099289461*i",
  ]);
  await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
});

test("Solve: 1/x=0 — the sign change at the pole is not a root; ⚠ and the reason", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["d1", "div", "x", "right", "shift", "dot", "d0", "enter"]);
  await tap(page, ["@num"]);
  await setValue(page, "x", ["d1"]);
  await tap(page, ["@menu", "d1"]);
  await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "true");
  await expect(page.getByTestId("solve-report")).toHaveAttribute("data-ok", "false");
  await expect(page.getByTestId("solve-info")).toContainText("sign change");
  await expect(page.locator('[data-testid="solve-report"] .warn')).toHaveText("⚠");
  await expect(value(page, "x")).toHaveAttribute("data-value", "1"); // the guess stays
});

test("Solve: Esc stops a long solve; equations and values survive and the engine answers again", async ({ page }) => {
  await openSolve(page);
  // A slow equation with no root (|Σ cos(kx)/k| stays far below 100; about 2.5 s on desktop).
  await page.evaluate(() => {
    const app = window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void };
    app.define(0, "\\sum_{k=1}^{2000}\\frac{\\cos\\left(kx\\right)}{k}=100");
  });
  await tap(page, ["@num"]);
  await setValue(page, "x", ["d1"]);
  await tap(page, ["@menu", "d1"]);
  await expect(page.getByTestId("solve-info")).toHaveText("Working…");
  await page.waitForTimeout(300);
  await tap(page, ["esc"]);
  await expect(page.getByTestId("solve-report")).toHaveCount(0);
  await expect(value(page, "x")).toHaveAttribute("data-value", "1");
  // The engine works again: replace E1 by x^2=2 and solve from 1 (oracle sqrt(2), solve.yaml sqrt2-pos).
  await tap(page, ["@symb"]);
  await expect(page.locator('[data-name="E1"] .math')).toHaveAttribute("data-latex", /sum/);
  await tap(page, ["shift", "esc", "x", "pow", "d2", "right", "shift", "dot", "d2", "enter"]);
  await tap(page, ["@num", "@menu", "d1"]);
  await expect(value(page, "x")).toHaveText("1.41421356237");
});

test("Solve: equations and values are stored", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d2", "right", "shift", "dot", "d2", "enter"]);
  await tap(page, ["@num"]);
  await setValue(page, "x", ["sub", "d3"]);
  await flushStored(page, (r) => r.values?.["x"] === "-3");
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined && window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["@place", "d4"]);
  await tap(page, ["@num"]);
  await expect(value(page, "x")).toHaveAttribute("data-value", "-3");
  await tap(page, ["@menu", "d1"]);
  await expect(value(page, "x")).toHaveText("-1.41421356237"); // oracle -sqrt(2), solve.yaml sqrt2-neg
});

test("Solve: the ⚠ of an answer is kept across a reload (M4-10)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d2", "right", "shift", "dot", "d2", "enter"]);
  await tap(page, ["@num"]);
  await setValue(page, "x", ["d1"]);
  await tap(page, ["@menu", "d1"]);
  await expect(value(page, "x")).toHaveText("1.41421356237");
  await expect(page.locator('[data-testid="solve-table"] [data-testid="mark"]')).toHaveCount(0);
  // an answer with fewer confirmed digits than shown carries the flag (set as solve() sets it from isWarned)
  await page.evaluate(() => {
    const app = window.n62.shell.loaded.solve!.instance as unknown as { warned: Record<string, boolean>; save(): void };
    app.warned = { x: true };
    app.save();
  });
  await flushStored(page, (r) => r.warned?.["x"] === true);
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined && window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["@place", "d4"]);
  await tap(page, ["@num"]);
  await expect(value(page, "x")).toContainText("1.41421356237");
  await expect(page.locator('[data-testid="solve-table"] [data-testid="mark"]')).toHaveText("⚠");
});

test("Solve: E1 p(x)=4 after p(x):=x² in Home gives x = 2, p stays the function, also after a reload (R56b)", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.set("p\\left(x\\right):=x^{2}"));
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await page.evaluate(() => window.n62.entry.set("")); // the next line starts empty
  const solveIt = async (): Promise<void> => {
    await page.evaluate(() => {
      const app = window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void };
      app.define(0, "p\\left(x\\right)=4");
    });
    await tap(page, ["@num"]);
    await expect(page.locator('[data-testid="solve-table"] tr[data-name]')).toHaveCount(1);
    await expect(value(page, "x")).toBeVisible();
    await setValue(page, "x", ["d1"]);
    await tap(page, ["@menu", "d1"]);
    await expect(value(page, "x")).toHaveText("2");
  };
  await openSolve(page);
  await solveIt();
  await tap(page, ["@place", "d1"]);
  await page.evaluate(() => window.n62.entry.set("p\\left(3\\right)"));
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]').last().locator(".result")).toHaveAttribute("data-text", "9");
  await page.waitForTimeout(800);
  await page.evaluate(() => window.n62.shell.flush());
  await page.reload();
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
  await openSolve(page);
  await solveIt();
});

// R76 (F72): R34 clears the shared line after Enter; a value the app put on the line is not the user's typing.
test("a value set in Num does not follow you to Home; nor does a root (F72)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "sq", "shift", "dot", "d2", "enter", "@num"]);
  await page.locator('[data-testid="solve-table"] tr[data-name="x"] th button').tap();
  await tap(page, ["shift", "esc", "d1", "enter", "@home"]);
  expect(await entryValue(page)).toBe("");
  await tap(page, ["@place", "d4", "@num"]);
  await tap(page, ["@menu", "d1"]);
  await expect(value(page, "x")).toHaveText("1.41421356237");
  await tap(page, ["@home"]);
  expect(await entryValue(page)).toBe("");
  // half-typed, no Enter: still follows (R34)
  await tap(page, ["@place", "d4", "@num", "shift", "esc", "d7", "@home"]);
  expect(await entryValue(page)).toBe("7");
});

// R76f1: Enter in Num sets the unknown and empties the line; Enter on an unedited root line keeps the full root.
test("Enter in Num empties the line and never rounds a root (R76f1)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "sq", "shift", "dot", "d2", "enter", "@num"]);
  await tap(page, ["@menu", "d1"]);
  await expect(value(page, "x")).toHaveText("-1.41421356237");
  const full = await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { fullOf(n: string): Promise<string> }).fullOf("x"));
  expect(full.length).toBeGreaterThan(14);
  await page.locator('[data-testid="solve-table"] tr[data-name="x"] th button').tap();
  await tap(page, ["enter"]);
  expect(await entryValue(page)).toBe("");
  expect(await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { fullOf(n: string): Promise<string> }).fullOf("x"))).toBe(full);
  await tap(page, ["d1", "enter"]);
  expect(await entryValue(page)).toBe("");
  await expect(value(page, "x")).toHaveText("1");
});

// R261 (night review 2026-11-09, bu-5; owner 2026-11-09): in Symb and Num, Esc puts the stored text back, Enter on an
// empty line leaves it alone; Symb's Menu › Clear empties an equation as one Undo step.
const edited = (page: Page): Promise<boolean> => page.evaluate(() => window.n62.shell.entryEdited);

/** E1 x²+y²=4, E2 y=x. */
async function twoEquations(page: Page): Promise<void> {
  await openSolve(page);
  await tap(page, ["x", "pow", "d2", "right", "add", "shift", "x", "pow", "d2", "right", "shift", "dot", "d4", "enter", "down"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E2:");
  await tap(page, ["shift", "x", "shift", "dot", "x", "enter"]);
  await expect(page.locator('[data-name="E2"] .math')).toHaveAttribute("data-latex", "y=x");
}

test("Solve Symb: typed text keeps ▲▼ in the line; Esc puts E1 back, then ▼ and ▲ move (R261)", async ({ page }) => {
  await twoEquations(page);
  await tap(page, ["up"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
  const e1 = await page.locator('[data-name="E1"] .math').getAttribute("data-latex");
  await tap(page, ["add", "d1", "down"]); // control
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
  await tap(page, ["esc"]);
  expect(await entryValue(page)).toBe(e1);
  expect(await edited(page)).toBe(false);
  await tap(page, ["down"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E2:");
  await tap(page, ["up"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
});

test("Solve Symb: Esc, the line cleared, Enter keeps E1; Menu › Clear empties it, Undo brings it back (R261)", async ({ page }) => {
  await twoEquations(page);
  await tap(page, ["up", "esc", "shift", "esc", "enter"]);
  await expect(page.locator('[data-name="E1"] .math')).toHaveAttribute("data-latex", /x\^2\+y\^2=4/);
  await tap(page, ["@menu"]);
  await expect(page.getByTestId("menu").getByRole("menuitem").first()).toHaveText("1Clear");
  await tap(page, ["d1"]);
  await expect(page.locator('[data-name="E1"] .math')).toHaveCount(0);
  await tap(page, ["undo"]);
  await expect(page.locator('[data-name="E1"] .math')).toHaveAttribute("data-latex", /x\^2\+y\^2=4/);
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
  await tap(page, ["@num"]);
  await expect(value(page, "y")).toBeVisible(); // both equations count again
});

test("Solve Num: typed text keeps ▲▼ in the line; Esc puts x's value back, then ▼ and ▲ move; Esc, Clear, Enter keeps it (R261)", async ({ page }) => {
  await twoEquations(page);
  await tap(page, ["@num"]);
  await expect(value(page, "y")).toBeVisible();
  await setValue(page, "x", ["d3"]);
  await page.locator('[data-testid="solve-table"] tr[data-name="x"] th button').tap();
  expect(await entryValue(page)).toBe("3");
  await tap(page, ["d5", "down"]); // control
  await expect(page.getByTestId("entry-label")).toHaveText("x=");
  await tap(page, ["esc"]);
  expect(await entryValue(page)).toBe("3");
  expect(await edited(page)).toBe(false);
  await tap(page, ["down"]);
  await expect(page.getByTestId("entry-label")).toHaveText("y=");
  await tap(page, ["up"]);
  await expect(page.getByTestId("entry-label")).toHaveText("x=");
  await tap(page, ["esc", "shift", "esc", "enter"]);
  await expect(value(page, "x")).toHaveAttribute("data-value", "3");
});

// A144f1: `all: unset` put the th button back to content-box, two paddings wider than its th; it covered the left of the value cell.
test("Solve Num: the unknown's button ends before the value cell starts (A144f1)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "sq", "shift", "dot", "d2", "enter", "@num"]);
  await expect(value(page, "x")).toBeVisible();
  const row = page.locator('[data-testid="solve-table"] tr[data-name="x"]');
  const b = await row.locator("th button").boundingBox();
  const v = await value(page, "x").boundingBox();
  expect(b).not.toBeNull();
  expect(v).not.toBeNull();
  expect(b!.x + b!.width).toBeLessThanOrEqual(v!.x + 0.5);
});

// R262: Menu › To Home takes the selected answer to Home's line as a chip with its facts (2 presses, not Copy … Paste).
const menuRow = (page: Page, id: string) => page.getByTestId("menu").locator(`[role^="menuitem"][data-id="${id}"]`);
const lineChips = (page: Page): Promise<number> => page.evaluate(() => Object.keys(window.n62.entry.chips).length);
const lastMark = (page: Page) => page.getByTestId("mark").last();
/** x²=2 solved from x = 1 in Num (the answer's full value kept: the copy code loads on first use). */
async function solvedRoot(page: Page): Promise<void> {
  await openSolve(page);
  await tap(page, ["x", "sq", "shift", "dot", "d2", "enter", "@num"]);
  await setValue(page, "x", ["d1"]);
  await tap(page, ["@menu", "d1"]);
  await expect(value(page, "x")).toHaveText("1.41421356237");
  await expect.poll(() => page.evaluate(() => "x" in (window.n62.shell.loaded.solve!.instance as unknown as { copies: Record<string, string> }).copies)).toBe(true);
}
async function toHome(page: Page): Promise<void> {
  await tap(page, ["@menu"]);
  await expect(menuRow(page, "tohome")).toHaveAttribute("data-count", "tohome");
  await menuRow(page, "tohome").click();
  await expect(page.locator('[data-app="solve"]')).toHaveCount(0);
  await expect.poll(() => lineChips(page)).toBe(1);
}

test("Solve: Menu › To Home puts the answer on Home's line as one chip; ×2 gives 2.82842712475 ≈ (R262, oracle)", async ({ page }) => {
  await solvedRoot(page);
  await toHome(page);
  expect(await entryValue(page)).toMatch(/^\\res\{\d+\}\{1\.41421356237\}$/);
  await tap(page, ["mul", "d2", "enter"]);
  await expect(page.locator('[data-status="done"]:not([data-count])')).toHaveCount(1);
  // 2·√2 = 2.828427124746190… (oracle, mpmath): the chip carries every confirmed digit, so the 12th rounds up
  await expect(page.locator('[data-status="done"]').last().locator(".result")).toHaveAttribute("data-text", "2.82842712475");
  await expect(lastMark(page)).toHaveAttribute("data-mark", "≈");
});

test("Solve: a ⚠ answer goes to Home with its ⚠, and the next line keeps it (R262)", async ({ page }) => {
  await solvedRoot(page);
  // an answer with fewer confirmed digits than shown, as solve() keeps it (isWarned, keepFull's facts)
  await page.evaluate(() => {
    const app = window.n62.shell.loaded.solve!.instance as unknown as { warned: Record<string, boolean>; confirmed: Record<string, number | "exact"> };
    app.warned = { x: true };
    app.confirmed = { x: 5 };
  });
  await expect(page.locator('[data-testid="solve-table"] [data-testid="mark"]')).toHaveText("⚠");
  await toHome(page);
  const chip = await page.evaluate(() => Object.values(window.n62.entry.chips)[0]);
  expect(chip?.exact).toBe(false);
  expect(chip?.warn).toBe("unchecked");
  expect(chip?.reliableDigits).toBe(5);
  await tap(page, ["mul", "d2", "enter"]);
  await expect(page.locator('[data-status="done"]:not([data-count])')).toHaveCount(1);
  await expect(lastMark(page)).toHaveAttribute("data-mark", "⚠");
});

test("Solve: To Home is disabled with its reason while x has no answer; a typed value does not go (R262)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "sq", "shift", "dot", "d2", "enter", "@num"]);
  await setValue(page, "x", ["d1"]);
  await tap(page, ["@menu"]);
  await expect(menuRow(page, "tohome")).toHaveAttribute("aria-disabled", "true");
  await expect(menuRow(page, "tohome").locator(".reason")).toHaveText("No answer yet: solve first");
  await tap(page, ["d5"]); // its number: a disabled row does nothing
  await expect(page.getByTestId("menu")).toBeVisible();
  await expect(page.locator('[data-app="solve"]')).toBeVisible();
  expect(await lineChips(page)).toBe(0);
});

// R367: a known starts at Home's stored value and takes an expression typed with the keys; the counts export holds both
// events (the removal test). Expected values derived: V = I·R = (4/2)·4700 = 9400.
test("Solve: Home's R = 4700 starts R in Num; I typed as 4÷2 solves V = 9400; the counts hold the knowns; Ans is Home's answer (R367)", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.set("R:=4700"));
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await page.evaluate(() => window.n62.entry.set(""));
  await openSolve(page);
  await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void }).define(0, "V=I\\cdot R"));
  await tap(page, ["@num"]);
  await expect(page.locator('[data-testid="solve-table"] tr[data-name]')).toHaveCount(3);
  await expect(value(page, "R")).toHaveAttribute("data-value", "4700"); // before any edit
  await setValue(page, "I", ["d4", "div", "d2"]); // a fraction: not a plain number
  await expect(value(page, "I")).toHaveAttribute("data-value", "2");
  await page.locator('[data-testid="solve-table"] tr[data-name="V"] th button').tap();
  await tap(page, ["@menu", "d1"]); // Solve
  await expect(value(page, "V")).toHaveAttribute("data-value", "9400");
  await tapCounts(page); // the counter's chunk is in (R990)
  const exported = await page.evaluate(async () => {
    const { countsText } = (await (0, eval)('import("/src/state/countsFile.ts")')) as typeof import("../src/state/countsFile.ts");
    return JSON.parse(countsText(window.n62.session.taps.counts)) as { keys: Record<string, number> };
  });
  expect(exported.keys["event:known-set"]).toBe(2);
  expect(exported.keys["event:known-expr"]).toBe(2);
  // the Ans key on the Num line: Home's last answer (R:=4700 gave 4700)
  await setValue(page, "I", ["shift", "add"]);
  await expect(value(page, "I")).toHaveAttribute("data-value", "4700");
  // Home's R stays 4700
  await tap(page, ["@home"]);
  await page.evaluate(() => window.n62.entry.set("R"));
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]').last().locator(".result")).toHaveAttribute("data-text", "4700");
});

// R368: a Solve answer leaves one Home history row (fh-8): the equations, the knowns and the answer with its mark, a muted note
// row; a tap on it puts the answer's chip on the line as To Home does; the counts export holds event:solve-row (a row written)
// and screen:solve-row (a tap on it): the removal test. Expected values derived: V = I·R = 2·4700 = 9400. Its mark is the
// answer's: a Solve root is numeric, confirmed to its digits and never claimed exact (engine/solve.ts), so ≈ (every digit
// shown confirmed), as To Home's chip carries it; the package's text said "=", which the root does not claim (principle 3).
test("Solve: V = I·R with I = 2, R = 4700 solved leaves one Home row V ≈ 9400 with its mark; a tap puts the chip on the line (R368)", async ({ page }) => {
  const counts = async (): Promise<Record<string, number>> => {
    await tapCounts(page); // the counter's chunk is in (R990)
    return page.evaluate(async () => {
      const { countsText } = (await (0, eval)('import("/src/state/countsFile.ts")')) as typeof import("../src/state/countsFile.ts");
      return (JSON.parse(countsText(window.n62.session.taps.counts)) as { keys: Record<string, number> }).keys;
    });
  };
  await openSolve(page);
  await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void }).define(0, "V=I\\cdot R"));
  await tap(page, ["@num"]);
  await expect(page.locator('[data-testid="solve-table"] tr[data-name]')).toHaveCount(3);
  await setValue(page, "I", ["d2"]);
  await setValue(page, "R", ["d4", "d7", "d0", "d0"]);
  await page.locator('[data-testid="solve-table"] tr[data-name="V"] th button').tap();
  await tap(page, ["@menu", "d1"]); // Solve
  await expect(value(page, "V")).toHaveAttribute("data-value", "9400");
  await expect.poll(async () => (await counts())["event:solve-row"]).toBe(1);
  await tap(page, ["@home"]);
  const row = page.locator('[data-count="solve-row"]');
  await expect(row).toHaveCount(1);
  await expect(row.locator(".in .math")).toHaveAttribute("data-latex", "V=I\\cdot R\\quad\\mid\\quad I=2,\\ R=4700");
  await expect(row.locator(".result")).toHaveAttribute("data-text", "V ≈ 9400");
  await expect(row.locator(".result .math")).toHaveAttribute("data-latex", "V\\approx 9400"); // the answer's mark as its relation
  // muted: the note colour, as History's notes (the theme's --muted)
  expect(await row.evaluate((el) => getComputedStyle(el).color)).toBe(await page.evaluate(() => { const p = document.createElement("p"); p.style.color = "var(--muted)"; document.querySelector(".history")!.append(p); const c = getComputedStyle(p).color; p.remove(); return c; }));
  expect((await counts())["screen:solve-row"] ?? 0).toBe(0);
  await row.locator(".result").tap();
  await expect.poll(() => lineChips(page)).toBe(1);
  expect(await entryValue(page)).toMatch(/^\\res\{\d+\}\{9400\}$/);
  expect((await counts())["screen:solve-row"]).toBe(1);
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(2);
  await expect(page.locator('[data-status="done"]').last().locator(".result")).toHaveAttribute("data-text", "9400");
  await expect(lastMark(page)).toHaveAttribute("data-mark", "≈"); // the chip's facts, as To Home's
  expect((await counts())["event:solve-row"]).toBe(1);
  // its ✕ deletes it and counts as a button, never as a use of the row (the removal test reads screen:solve-row)
  const before = (await counts())["screen:button"] ?? 0;
  const x = await row.locator(".rowx").boundingBox();
  await page.touchscreen.tap(x!.x + x!.width / 2, x!.y + x!.height / 2);
  await expect(row).toHaveCount(0);
  await expect.poll(async () => (await counts())["screen:button"] ?? 0).toBe(before + 1);
  expect((await counts())["screen:solve-row"]).toBe(1);
});

// R367f2: an Entered and its facts were stored as Svelte state proxies; IndexedDB's put threw a DataCloneError and the
// whole app.solve record was not written while the known existed, so a relaunch showed an older state. Expected values
// derived: 2π·50 = 100π = 314.159265359 (12 digits); V = 2·100π = 628.318530718.
test("Solve: a known typed as 2π·50 is stored: after a reload the equation, its exact value and no ⚠ come back (R367f2)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => void (m.type() === "error" && errors.push(m.text())));
  await openSolve(page);
  await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void }).define(0, "V=I\\cdot R"));
  await tap(page, ["@num"]);
  await expect(page.locator('[data-testid="solve-table"] tr[data-name]')).toHaveCount(3);
  await setValue(page, "R", ["d2", "shift", "d3", "mul", "d5", "d0"]); // 2π×50: through Home's path
  await expect(value(page, "R")).toHaveAttribute("data-value", "314.159265359");
  await flushStored(page, (r) => r.values?.["R"] === "314.159265359" && /pi/.test(r.entered?.["R"]?.text ?? ""));
  expect(errors.filter((e) => /DataCloneError|could not be cloned/.test(e))).toEqual([]);
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined && window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["@place", "d4", "@symb"]);
  await expect(page.locator('[data-name="E1"] .math')).toHaveAttribute("data-latex", /V=I.*R/);
  await tap(page, ["@num"]);
  await expect(value(page, "R")).toHaveAttribute("data-value", "314.159265359");
  await expect(page.locator('[data-testid="solve-table"] tr[data-name="R"] [data-testid="mark"]')).toHaveCount(0); // exact: no ⚠
  const known = await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { known(n: string): { value: string; facts?: unknown } }).known("R"));
  expect(known.value).toMatch(/pi/); // the exact text, never 314.159…
  expect(known.facts).toBeUndefined();
  await setValue(page, "I", ["d2"]);
  await page.locator('[data-testid="solve-table"] tr[data-name="V"] th button').tap();
  await tap(page, ["@menu", "d1"]); // Solve
  await expect(value(page, "V")).toHaveAttribute("data-value", "628.318530718");
  expect(errors.filter((e) => /DataCloneError|could not be cloned/.test(e))).toEqual([]);
});

// R502: a Num row takes a unit: the units key lays out one box after the row's value (Units' way 1 over Solve's line).
// The pad's cells (spec/unit-pad.yaml): d3 = s, d9 = m, d4 = k, Shift + d3 = h, Shift + space = °C, u1 = dB.
test.describe("Solve Num: a row takes a unit (R502)", () => {
  const up = (page: Page): Promise<void> => expect.poll(() => page.evaluate(() => window.n62.unitView !== undefined)).toBe(true);
  const down = (page: Page): Promise<void> => expect.poll(() => page.evaluate(() => window.n62.unitView !== undefined)).toBe(false);
  const units = async (page: Page): Promise<void> => {
    await flick(page, "tmpl", "up");
    await inUnits(page);
  };
  const select = async (page: Page, name: string): Promise<void> => {
    await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
    await expect(page.getByTestId("entry-label")).toHaveText(`${name}=`);
  };
  const typeOn = async (page: Page, name: string, keys: string[]): Promise<void> => {
    await select(page, name);
    await tap(page, ["shift", "esc", ...keys]);
  };
  /** The one box's slot as tokens, and the formula before it. */
  const boxes = (page: Page): Promise<{ ids: readonly string[]; latex: string; checking: boolean }> =>
    page.evaluate(() => {
      const v = window.n62.unitView!.view;
      return { ids: v.ids, latex: v.formula.latex, checking: v.checking };
    });

  test.beforeEach(async ({ page }) => {
    await openSolve(page);
    await page.evaluate(() => (window.n62.shell.instance as unknown as { define(i: number, l: string): void }).define(0, "X\\cdot T=6"));
    await tap(page, ["@num"]);
    await expect(value(page, "T")).toBeVisible();
  });

  test("E1: 2, the units key, one box after the value; s, Enter: T = 2 s", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    expect(await boxes(page)).toEqual({ ids: ["u1"], latex: expect.stringMatching(/^2.*\\placeholder\[u1\]\{\}$/), checking: false });
    await expect(page.getByTestId("unit-check")).toBeHidden();
    await tap(page, ["d3", "enter"]);
    await down(page);
    await expect(value(page, "T")).toHaveText("2 s");
    await expect(value(page, "T").getByTestId("solve-unit")).toHaveText("s");
    expect(await page.evaluate(() => window.n62.session.view)).not.toBe("units");
    expect(await page.evaluate(() => window.n62.shell.app)).toBe("solve");
  });

  test("Shift + Enter in the box does the same", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    await tap(page, ["d3", "shift", "enter"]);
    await down(page);
    await expect(value(page, "T")).toHaveText("2 s");
  });

  test("an expression gets one box after the whole of it", async ({ page }) => {
    await typeOn(page, "T", ["d1", "add", "d1"]);
    await units(page);
    const b = await boxes(page);
    expect(b.ids).toEqual(["u1"]);
    expect(b.latex.match(/\\placeholder/g)).toHaveLength(1);
    expect(b.latex).toMatch(/^\\left\(1\+1\\right\)/);
    await tap(page, ["d3", "enter"]);
    await down(page);
    await expect(value(page, "T")).toHaveText("2 s");
  });

  test("a single term gets no brackets: 2, and a number with a negative ᴇ part or a leading minus", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    for (const line of ["2", "-2", "2\\times3", "2\\emark-3"]) {
      await page.evaluate((l) => window.n62.entry.set(l), line);
      const typed = await entryValue(page);
      await units(page);
      expect((await boxes(page)).latex, line).toBe(`${typed}\\,\\placeholder[u1]{}`);
      await tap(page, ["esc"]);
      await page.waitForFunction(() => !window.n62.unitView);
    }
  });

  test("Esc in the box: back on the line, the row unchanged", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    await tap(page, ["d3", "esc"]);
    await down(page);
    expect(await entryValue(page)).toBe("2");
    await expect(value(page, "T")).toHaveText("0");
    await expect(value(page, "T").getByTestId("solve-unit")).toHaveCount(0);
  });

  test("an empty line: the box after X's shown value, with its stored unit; an empty box, Enter: the unit goes", async ({ page }) => {
    await select(page, "X");
    await tap(page, ["shift", "esc"]);
    await units(page);
    expect((await boxes(page)).latex).toMatch(/^0/);
    await tap(page, ["d9", "div", "d3", "enter"]);
    await down(page);
    await expect(value(page, "X")).toHaveText("0 m/s");
    await units(page);
    expect(await page.evaluate(() => window.n62.unitView?.view.model("u1")?.slot.tokens.map((t) => t.unit))).toEqual(["m", "s"]);
    await tap(page, ["shift", "esc", "enter"]); // Clear empties the box
    await down(page);
    await expect(value(page, "X")).toHaveText("0");
    await expect(value(page, "X").getByTestId("solve-unit")).toHaveCount(0);
  });

  test("a reload brings both units back", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    await tap(page, ["d3", "enter"]);
    await down(page);
    await select(page, "X");
    await units(page);
    await tap(page, ["d9", "enter"]);
    await down(page);
    await expect(value(page, "X")).toHaveText("0 m");
    await page.evaluate(() => window.n62.shell.flush());
    await flushStored(page, (r) => Object.keys((r as { units?: object }).units ?? {}).length === 2);
    await page.reload();
    await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
    await expect(value(page, "T")).toHaveText("2 s");
    await expect(value(page, "X")).toHaveText("0 m");
  });

  test("R521: with a unit on a row Solve solves (X·T = 6, T = 2 s: X = 3 Hz); Polynomial roots waits for the next step (G501)", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    await tap(page, ["d3", "enter"]);
    await down(page);
    await select(page, "X");
    await tap(page, ["@menu", "d2"]);
    await expect(page.getByTestId("solve-info")).toHaveText("Units in Solve come with the next step");
    await expect(value(page, "X")).toHaveText("0");
    await tap(page, ["@menu", "d1"]);
    await expect(value(page, "X")).toHaveText("3 Hz"); // X = 6 / (2 s), derived; 1/s in coherent SI is Hz
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
  });

  test("°C is taken, as an absolute temperature", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    await tap(page, ["shift", "space", "enter"]);
    await down(page);
    await expect(value(page, "T")).toHaveText("2 °C");
  });

  test("dB is refused on the report line with the unit view's words; nothing is stored", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    await tap(page, ["u1", "enter"]);
    await down(page);
    await expect(page.getByTestId("solve-info")).toHaveText("dB converts only");
    await expect(value(page, "T")).toHaveText("0");
    await expect(value(page, "T").getByTestId("solve-unit")).toHaveCount(0);
  });

  test("a value refused as Not a number stores no unit", async ({ page }) => {
    await typeOn(page, "T", ["x", "add", "d1"]);
    await units(page);
    await tap(page, ["d3", "enter"]);
    await down(page);
    await expect(page.locator("body")).toContainText("Not a number");
    await expect(value(page, "T")).toHaveText("0");
    await expect(value(page, "T").getByTestId("solve-unit")).toHaveCount(0);
  });

  test("the box leaves Units' boxes alone: the same digits typed in Units get an empty box", async ({ page }) => {
    await typeOn(page, "T", ["d2"]);
    await units(page);
    await tap(page, ["d3", "enter"]);
    await down(page);
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.view)).toBe("units");
    await tap(page, ["d2", "enter"]);
    await up(page);
    expect(await page.evaluate(() => window.n62.unitView?.view.ids.map((id) => window.n62.unitView?.view.model(id)?.empty))).toEqual([true]);
  });

  for (const [name, keys] of [["s", ["d3"]], ["km/h", ["d4", "d9", "div", "shift", "d3"]]] as const)
    test(`${name} takes no more presses than in Units' view`, async ({ page }) => {
      const count = async (): Promise<number> => {
        const was = (await tapCounts(page)).presses;
        await units(page);
        await tap(page, [...keys, "enter"]);
        return (await tapCounts(page)).presses - was;
      };
      await typeOn(page, "T", ["d2"]);
      const solve = await count();
      await down(page);
      await expect(value(page, "T")).toContainText(name);
      await tap(page, ["@place", "d5"]);
      await expect.poll(() => page.evaluate(() => window.n62.session.view)).toBe("units");
      await tap(page, ["d2", "enter"]);
      await up(page);
      await tap(page, ["esc"]);
      await down(page);
      const inView = await count();
      await expect(page.getByTestId("unit-result")).toBeVisible();
      expect(solve).toBeLessThanOrEqual(inView);
    });

  test("control: the units key stays dead in Solve's Symb and in Function", async ({ page }) => {
    await tap(page, ["@symb"]);
    await expect(page.getByTestId("entry-label")).toHaveText("E1:");
    await flick(page, "tmpl", "up");
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.n62.unitView === undefined)).toBe(true);
    await page.evaluate(() => window.n62.shell.open("function", "num"));
    await expect(page.locator('[data-app="function"]')).toBeVisible();
    await flick(page, "tmpl", "up");
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.n62.unitView === undefined)).toBe(true);
  });
});

// R521 (S45 rsu-2): Solve solves with the rows' units (G500's builder): the answer in its row's unit, else the first typed
// unit of its dimension, else coherent SI with a prefix; Copy and To Home take the unit. Expected values derived:
// d = v·t = (2 m/s)(3 s) = 6 m = 600 cm; V = Q/C = 3 pC / 1 pF = 3 V; C = Q/V = 1 pF; 600 × 2 = 1200.
test.describe("Solve solves with the rows' units (R521)", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  type Slot = { tokens: { unit: string; prefix?: string }[]; per?: number };
  const one = (unit: string, prefix?: string): Slot => ({ tokens: [{ ...(prefix ? { prefix } : {}), unit }] });
  const define = (page: Page, latex: string): Promise<void> =>
    page.evaluate((l) => (window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void }).define(0, l), latex);
  /** In Num: `name` takes `keys` as its value, then the unit through R502's box (its `set`, as the pad's Enter calls it). */
  const row = async (page: Page, name: string, keys: string[], slot: Slot | null, text = ""): Promise<void> => {
    await setValue(page, name, keys);
    await page.evaluate(([n, u]) => {
      const app = window.n62.shell.loaded.solve!.instance as unknown as { selectUnknown(n: string): void; unitRow(v: string, l: string): { set(u: unknown): void } | undefined };
      app.selectUnknown(n as string);
      app.unitRow("num", "")!.set(u);
    }, [name, slot && { slot, text }] as const);
  };
  const solveFor = async (page: Page, name: string): Promise<void> => {
    await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
    await tap(page, ["@menu", "d1"]);
  };
  const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
  /** E1 d = v·t, v = 2 m/s and t = 3 s typed with the units pad (R502: d9 = m, d3 = s). */
  async function product(page: Page): Promise<void> {
    await openSolve(page);
    await define(page, "d=v\\cdot t");
    await tap(page, ["@num"]);
    await expect(value(page, "t")).toBeVisible();
    for (const [name, keys, unit] of [["v", ["d2"], ["d9", "div", "d3"]], ["t", ["d3"], ["d3"]]] as const) {
      await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
      await tap(page, ["shift", "esc", ...keys]);
      await flick(page, "tmpl", "up");
      await inUnits(page);
      await tap(page, [...unit, "enter"]);
      await expect.poll(() => page.evaluate(() => window.n62.unitView !== undefined)).toBe(false);
    }
    await expect(value(page, "v")).toHaveText("2 m/s");
    await expect(value(page, "t")).toHaveText("3 s");
  }

  test("a product: d = v·t gives d = 6 m; with d's slot cm, 600 cm; the row keeps cm, so 500 typed on it is 500 cm", async ({ page }) => {
    await product(page);
    await solveFor(page, "d");
    await expect(value(page, "d")).toHaveText("6 m");
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
    await row(page, "d", ["d1"], one("m", "c"), "cm");
    await solveFor(page, "d");
    await expect(value(page, "d")).toHaveText("600 cm");
    await setValue(page, "d", ["d5", "d0", "d0"]);
    await expect(value(page, "d")).toHaveText("500 cm");
    await expect(value(page, "d")).toHaveAttribute("data-value", "500");
  });

  test("Q = C·V with C = 1 pF, Q = 3 pC: V = 3 V, no ⚠; C from V's answer as a known: C = 1 pF", async ({ page }) => {
    await openSolve(page);
    await define(page, "Q=C\\cdot V");
    await tap(page, ["@num"]);
    await expect(value(page, "V")).toBeVisible();
    await row(page, "C", ["d1"], one("F", "p"), "pF");
    await row(page, "Q", ["d3"], one("C", "p"), "pC");
    await solveFor(page, "V");
    await expect(value(page, "V")).toHaveText("3 V");
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
    await expect(page.locator('[data-testid="solve-table"] [data-testid="mark"]')).toHaveCount(0);
    await setValue(page, "C", ["d5"]);
    await solveFor(page, "C");
    await expect(value(page, "C")).toHaveText("1 pF");
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
  });

  for (const [latex, rows, words] of [
    ["X+A=B", [["A", ["d3"], "m"], ["B", ["d5"], "s"]], "Units don't match in E1: L vs T"],
    ["X\\cdot A=X\\cdot B", [["A", ["d2"], "m"], ["B", ["d3"], "m"]], "E1 does not fix the unit of X: give X a unit in its row"],
    ["\\exp\\left(\\frac{X}{A}\\right)=2", [["A", ["d2"], "m"]], "X sits inside exp(): give X a unit in its row"],
  ] as const)
    test(`the refusal on the report line in G500's words: ${words}`, async ({ page }) => {
      await openSolve(page);
      await define(page, latex);
      await tap(page, ["@num"]);
      await expect(value(page, "A")).toBeVisible();
      await setValue(page, "X", ["d1"]);
      for (const [name, keys, unit] of rows) await row(page, name, [...keys], one(unit), unit);
      await solveFor(page, "X");
      await expect(page.getByTestId("solve-info")).toHaveText(words);
      await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "true");
      await expect(value(page, "X")).toHaveText("1");
    });

  test("Copy of d = 600 cm gives 600 cm; To Home puts the chip of 600 with its unit, and the row from it says the unit was dropped", async ({ page }) => {
    await product(page);
    await row(page, "d", ["d1"], one("m", "c"), "cm");
    await solveFor(page, "d");
    await expect(value(page, "d")).toHaveText("600 cm");
    await expect.poll(() => page.evaluate(() => "d" in (window.n62.shell.loaded.solve!.instance as unknown as { copies: Record<string, string> }).copies)).toBe(true);
    await tap(page, ["@menu"]);
    await page.getByTestId("menu").locator('[role^="menuitem"][data-id="copy"]').click();
    await expect.poll(() => clipboard(page)).toBe("600 cm");
    await tap(page, ["@menu"]);
    await expect(page.getByTestId("menu").locator('[role^="menuitem"][data-id="tohome"]')).not.toHaveAttribute("aria-disabled", "true");
    await page.getByTestId("menu").locator('[role^="menuitem"][data-id="tohome"]').click();
    await expect(page.locator('[data-app="solve"]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => Object.values(window.n62.entry.chips).map((c) => [c.value, c.unit?.text, c.unit?.dim]))).toEqual([["600", "cm", "m1"]]);
    await tap(page, ["mul", "d2", "enter"]);
    const last = page.locator("article.item").last();
    await expect(last.locator(".result")).toHaveAttribute("data-text", "1200");
    await expect(last.getByTestId("unit-dropped")).toHaveText("unit dropped: Home has no units");
  });

  test("control: a unit on a row the equations do not use leaves the solve as today's (x² = 2 from 1)", async ({ page }) => {
    await openSolve(page);
    await define(page, "y=3");
    await tap(page, ["@num"]);
    await row(page, "y", ["d3"], one("m"), "m");
    await define(page, "x^2=2");
    await tap(page, ["@symb", "@num"]);
    await expect(value(page, "x")).toBeVisible();
    await setValue(page, "x", ["d1"]);
    await solveFor(page, "x");
    await expect(value(page, "x")).toHaveText("1.41421356237"); // oracle sqrt(2), solve.yaml sqrt2-pos
  });
});
