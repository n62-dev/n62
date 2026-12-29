// SPDX-License-Identifier: GPL-3.0-or-later
// Solve app key-sequence tests on the real engine (docs/shifts/brief.md section 8, item 2).
// Expected numbers come from tests/golden/solve.yaml (oracle = mpmath 1.3.0 at 30 digits, or derived).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, flick, inUnits, menuItem, open, tap, tapCounts } from "./helpers.ts";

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
  await expect(value(page, "x")).toHaveText("\u22121.99537317006");
  await expect(value(page, "y")).toHaveText("0.135962907412");
  await expect(page.getByTestId("solve-info")).toContainText("checked by putting it back in");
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
    "x ≈ −0.727136084491 − 0.43001428833i",
    "x ≈ −0.727136084491 + 0.43001428833i",
    "x ≈ 0.727136084491 − 0.934099289461i",
    "x ≈ 0.727136084491 + 0.934099289461i",
  ]);
  await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
});

// R1105: a Polynomial root is a rounded number, so the list writes ≈ (docs/04 2.4), by the rule To Home's chip goes by.
test("Solve: the rounded roots of x²=5 are written with ≈, not = (R1105)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "sq", "shift", "dot", "d5", "enter", "@num"]);
  await expect(value(page, "x")).toBeVisible();
  await tap(page, ["@menu", "d2"]); // Polynomial roots
  // oracle mpmath sqrt(5) = 2.23606797749979
  await expect(page.locator('[data-testid="solve-roots"] li')).toHaveText(["x ≈ \u22122.2360679775", "x ≈ 2.2360679775"]);
});

test("Solve: a ⚠ root keeps its ⚠ beside the ≈ (R1105)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "sq", "shift", "dot", "shift", "x", "enter", "@num"]);
  await expect(value(page, "y")).toBeVisible();
  // y = 5 as an answer with 5 confirmed digits: the roots of x² = y have no more, fewer than the 12 shown
  await page.evaluate(() => {
    const app = window.n62.shell.loaded.solve!.instance as unknown as { values: Record<string, string>; copies: Record<string, string>; confirmed: Record<string, number> };
    app.values = { ...app.values, y: "5" };
    app.copies = { y: "5" };
    app.confirmed = { y: 5 };
  });
  await tap(page, ["@menu", "d2"]);
  const roots = page.locator('[data-testid="solve-roots"] li');
  await expect(roots).toHaveText([/^x ≈ \u22122\.236\d*⚠$/, /^x ≈ 2\.236\d*⚠$/]);
});

test("Solve: To Home writes the list's ≈ for the same root of x³=5, complex roots ≈ too (R1105)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d3", "right", "shift", "dot", "d5", "enter", "@num"]);
  await expect(value(page, "x")).toBeVisible();
  await tap(page, ["@menu", "d2"]);
  // oracle mpmath polyroots([1,0,0,-5])
  await expect(page.locator('[data-testid="solve-roots"] li')).toHaveText([
    "x ≈ 1.70997594668",
    "x ≈ \u22120.854987973338 \u2212 1.48088260968i",
    "x ≈ \u22120.854987973338 + 1.48088260968i",
  ]);
  await expect.poll(() => page.evaluate(() => "x" in (window.n62.shell.loaded.solve!.instance as unknown as { copies: Record<string, string> }).copies)).toBe(true);
  await toHome(page);
  expect(await entryValue(page)).toMatch(/^\\res\{\d+\}\{1\.70997594668\}$/);
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]').last().locator(".result")).toHaveAttribute("data-text", "1.70997594668");
  await expect(lastMark(page)).toHaveAttribute("data-mark", "≈");
});

// F595: Polynomial roots puts its one real root on the value line, as Solve does, so Enter keeps it.
test("Solve: after Polynomial roots the line holds the one real root and Enter keeps it (F595)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d5", "right", "sub", "x", "sub", "d1", "shift", "dot", "d0", "enter", "@num"]);
  await setValue(page, "x", ["d3"]);
  await page.locator('[data-testid="solve-table"] tr[data-name="x"] th button').tap(); // the guess is back on the line
  expect(await entryValue(page)).toBe("3");
  await tap(page, ["@menu", "d2"]); // Polynomial roots
  await expect(value(page, "x")).toHaveText("1.16730397826"); // oracle mpmath polyroots, solve.yaml f595-poly-quintic-x
  expect(await entryValue(page)).toBe("1.16730397826");
  await tap(page, ["enter"]);
  expect(await entryValue(page)).toBe("");
  await expect(value(page, "x")).toHaveText("1.16730397826");
  const full = await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { fullOf(n: string): Promise<string> }).fullOf("x"));
  expect(full).toMatch(/^1\.1673039782614\d*$/); // mpmath: 1.16730397826141868…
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
  await expect(value(page, "x")).toHaveText("\u22121.41421356237"); // oracle -sqrt(2), solve.yaml sqrt2-neg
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
  await expect(value(page, "x")).toHaveText("\u22121.41421356237");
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
// answer's: the CAS proved the root an integer, shown as that very integer, so = (R1070), and its chip computes as exact.
test("Solve: V = I·R with I = 2, R = 4700 solved leaves one Home row V = 9400 with its mark; a tap puts the chip on the line (R368)", async ({ page }) => {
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
  await expect(row.locator(".result")).toHaveAttribute("data-text", "V = 9400");
  await expect(row.locator(".result .math")).toHaveAttribute("data-latex", "V=9400"); // the answer's mark as its relation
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
  await expect(lastMark(page)).toHaveAttribute("data-mark", "="); // the chip's facts, as To Home's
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

// R579 (F358): the roots and the info line in the app's words, drawn as Home draws them; the copy text is the engine's.
const PLAIN = /Giac|GSL|proot|hybrid|Newton|polish/;

test("Solve: polynomial roots of x³−2x−5=0 are drawn with a true minus and i, the info line in plain words (R579)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d3", "right", "sub", "d2", "x", "sub", "d5", "shift", "dot", "d0", "enter", "@num"]);
  await expect(value(page, "x")).toBeVisible();
  await tap(page, ["@menu", "d2"]); // Polynomial roots
  const roots = page.locator('[data-testid="solve-roots"] li');
  await expect(roots).toHaveCount(3);
  const texts = await roots.allTextContents();
  for (const text of texts) expect(text).not.toMatch(/[*-]/);
  // oracle mpmath polyroots: -1.04727574077116 ∓ 1.13593988908893 i (the digit groups are gaps, not characters)
  expect(texts).toContain("x ≈ −1.04727574077 − 1.13593988909i");
  expect(texts).toContain("x ≈ −1.04727574077 + 1.13593988909i");
  expect(await page.getByTestId("solve-info").textContent()).not.toMatch(PLAIN);
});

test("Solve: the system x²+y²=4, y=e^x from the default guesses says how it was found in plain words (R579)", async ({ page }) => {
  await openSolve(page);
  await tap(page, ["x", "pow", "d2", "right", "add", "shift", "x", "pow", "d2", "right", "shift", "dot", "d4", "enter", "down"]);
  await tap(page, ["shift", "x", "shift", "dot", "shift", "ln", "x", "right", "enter", "@num"]);
  await expect(value(page, "y")).toBeVisible();
  await tap(page, ["@menu", "d1"]); // Solve from 0, 0: the first two methods fail
  await expect(page.getByTestId("solve-info")).toHaveText("found on a later try from your guesses, checked by putting it back in");
});

test.describe("R579: the copy text of a negative root is unchanged", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test("x³−2x+5=0: drawn with a true minus, copied with the hyphen-minus (R325)", async ({ page }) => {
    await openSolve(page);
    await tap(page, ["x", "pow", "d3", "right", "sub", "d2", "x", "add", "d5", "shift", "dot", "d0", "enter", "@num"]);
    await expect(value(page, "x")).toBeVisible();
    await tap(page, ["@menu", "d2"]);
    await expect(value(page, "x")).toHaveText(/2\.09455148154/);
    await menuItem(page, "copy");
    await expect(page.getByTestId("notice")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^-2\.0945514815423265\d*$/);
  });
});
