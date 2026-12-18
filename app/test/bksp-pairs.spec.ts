// SPDX-License-Identifier: GPL-3.0-or-later
// R1048 (F-bksp1217; the owner's "( ) brackets are still not working well with del key", 2026-12-17): ⌫ and Del at a bracket, in
// one place. Nothing listed before what ⌫ does at each position of a bracket term (bksp-grid.spec.ts checks the model's own
// invariants over every template, bksp.spec.ts pins the R23 and R945 cases one by one). Three parts, Home and CAS alike:
//  1. the position matrix: every bracket shape at every caret position (right after and right before `)`, right after and right
//     before `(`, in an empty `(□)`, the line's start and end), pressed with ⌫, Del (Shift + ⌫) and the hardware Backspace until
//     the line is empty. Invariants only, as the grid: no stray (straysOf: no half pair, no ^ without its base …), no dead press
//     (a press that changes nothing only at the line's edge, where the other key then goes on), and the empty line within the
//     line's atoms + 3 presses. Exact lines are item 2's.
//  2. the walks: what the probe tools/probes/bksp-paren.spec.ts measured (run on 2e7ceb00a), key by key, the line and the caret
//     after each press, written from the decided rules (docs/decisions.md "⌫ and Del follow one model": rules 1-4, A1-A5; R23: ⌫
//     right after `(` takes the pair and keeps its body; owner Q1, 2026-12-17: ⌫ right after `)` keeps R945's rule 2).
//  3. today's failures as test.fail(), each naming the package that fixes it (R1049, R1051), which removes the mark in its commit.
// No app code. The lines are set with entry.set and the caret with the field's position, as bksp.spec.ts does for its starts.
import { expect, test, type Page } from "@playwright/test";
import { deadPress, strayLeft, straysOf, type Del, type Snap } from "./entrysweep/checks.ts";
import { entryValue, open, tap, touch } from "./helpers.ts";

type View = "home" | "cas";
const VIEWS: View[] = ["home", "cas"];

test.use({ viewport: { width: 412, height: 915 } });

/** The page in a view with an empty line. */
async function start(page: Page, view: View): Promise<void> {
  await open(page);
  await page.evaluate((v) => window.n62.session.setView(v), view);
  await page.evaluate(() => window.n62.entry.clear());
}

// ---- the position matrix --------------------------------------------------------------------------------------------
interface Pair {
  /** The pair's own element (`\left(…\right)`): the offset after it is "right after `)`". */
  latex: string;
  /** A function's name stands before it: `sin(`, `tan(`. */
  fn?: true;
}
interface Shape {
  name: string;
  latex: string;
  pairs: Pair[];
  /** The pair's body is an empty box: the matrix adds "in the □" (the □ selected). */
  empty?: true;
  /** Home only (CAS has no comma key). */
  homeOnly?: true;
}
const P = (latex: string, fn?: true): Pair => (fn ? { latex, fn } : { latex });
const SHAPES: Shape[] = [
  { name: "(12+x)", latex: "\\left(12+x\\right)", pairs: [P("\\left(12+x\\right)")] },
  { name: "(x+3)×5", latex: "\\left(x+3\\right)\\times5", pairs: [P("\\left(x+3\\right)")] },
  { name: "2(3+4)", latex: "2\\left(3+4\\right)", pairs: [P("\\left(3+4\\right)")] },
  { name: "sin(x+1)", latex: "\\sin\\left(x+1\\right)", pairs: [P("\\left(x+1\\right)", true)] },
  {
    name: "((1)+2)",
    latex: "\\left(\\left(1\\right)+2\\right)",
    pairs: [P("\\left(\\left(1\\right)+2\\right)"), P("\\left(1\\right)")],
  },
  {
    name: "(1+(2))",
    latex: "\\left(1+\\left(2\\right)\\right)",
    pairs: [P("\\left(1+\\left(2\\right)\\right)"), P("\\left(2\\right)")],
  },
  { name: "(1)(2)", latex: "\\left(1\\right)\\left(2\\right)", pairs: [P("\\left(1\\right)"), P("\\left(2\\right)")] },
  {
    name: "(1+2)×(3+4)",
    latex: "\\left(1+2\\right)\\times\\left(3+4\\right)",
    pairs: [P("\\left(1+2\\right)"), P("\\left(3+4\\right)")],
  },
  { name: "(1,2)", latex: "\\left(1,2\\right)", pairs: [P("\\left(1,2\\right)")], homeOnly: true },
  { name: "(12+x)²", latex: "\\left(12+x\\right)^2", pairs: [P("\\left(12+x\\right)")] },
  { name: "tan(3,6)", latex: "\\tan\\left(3,6\\right)", pairs: [P("\\left(3,6\\right)", true)], homeOnly: true },
  { name: "(□)", latex: "\\left(\\placeholder{}\\right)", pairs: [P("\\left(\\placeholder{}\\right)")], empty: true },
  { name: "2(□)", latex: "2\\left(\\placeholder{}\\right)", pairs: [P("\\left(\\placeholder{}\\right)")], empty: true },
  // a pair in the box of lim and of Σ (their own body bracket is the outer pair; the pair under test is the inner one)
  {
    name: "lim box (3+4)",
    latex: "\\lim_{x\\to0}\\left(\\left(3+4\\right)\\right)",
    pairs: [P("\\left(3+4\\right)")],
  },
  {
    name: "Σ box (3+4)",
    latex: "\\sum_{k=1}^{5}\\left(\\left(3+4\\right)\\right)",
    pairs: [P("\\left(3+4\\right)")],
  },
];

interface Pos {
  label: string;
  offset: number;
  /** A box to select (the □ of an empty pair). */
  box?: [number, number];
}

/** The caret positions of a shape, found on the line itself: the offset after each pair's element, before its `)` (one before),
 *  after its `(` (the first empty offset one level down) and before it, and the line's start and end; coinciding offsets join. */
async function positionsOf(page: Page, shape: Shape): Promise<Pos[]> {
  const found = await page.evaluate(
    ([latex, pairs, empty]) => {
      const mf = window.n62.entry.field;
      if (!mf) throw new Error("no field");
      window.n62.entry.set(latex);
      const info = (o: number): { latex: string; depth: number } => {
        const e = mf.getElementInfo(o);
        return { latex: e?.latex ?? "", depth: e?.depth ?? 0 };
      };
      const out: { label: string; offset: number; box?: [number, number] }[] = [
        { label: "line start", offset: 0 },
        { label: "line end", offset: mf.lastOffset },
      ];
      pairs.forEach((p, idx) => {
        const tag = pairs.length > 1 ? `pair ${idx + 1}: ` : "";
        let close = -1;
        for (let i = 0; i <= mf.lastOffset && close < 0; i++) if (info(i).latex === p.latex) close = i;
        if (close < 0) throw new Error(`no ${p.latex} in ${latex}`);
        const before = close - 1;
        const d = info(before).depth;
        let after = -1;
        for (let j = before; j >= 1 && after < 0; j--) if (info(j).latex === "" && info(j).depth === d && info(j - 1).depth < d) after = j;
        if (after < 0) throw new Error(`no start of ${p.latex}`);
        out.push({ label: `${tag}right after )`, offset: close });
        out.push({ label: `${tag}right before )`, offset: before });
        out.push({ label: `${tag}right after (`, offset: after });
        out.push({ label: `${tag}right before (`, offset: p.fn ? after - 2 : after - 1 });
        if (p.fn) out.push({ label: `${tag}between the name and (`, offset: after - 1 });
        if (empty) out.push({ label: `${tag}in the □ (selected)`, offset: after, box: [after, before] });
      });
      return out;
    },
    [shape.latex, shape.pairs, shape.empty === true] as const,
  );
  const byOffset = new Map<string, Pos>();
  for (const f of found) {
    const key = `${f.offset}|${f.box ? "box" : ""}`;
    const had = byOffset.get(key);
    if (had) had.label += ` = ${f.label}`;
    else byOffset.set(key, f);
  }
  return [...byOffset.values()];
}

/** The line, caret and selection, as bksp-grid.spec.ts reads them. */
const snap = (page: Page): Promise<Snap> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    const selTex = mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
    // (R957: the caret, or a selected lone □, at the end of an exponent: A1's place)
    const r = mf.selection.ranges[0] ?? [mf.position, mf.position];
    const at = mf.selectionIsCollapsed ? mf.position : Math.max(r[0], r[1]);
    const info = (o: number): { latex?: string; depth?: number } | undefined => mf.getElementInfo(o);
    const expEnd = at < mf.lastOffset && /^\^/.test(info(at + 1)?.latex ?? "") && (info(at + 1)?.depth ?? 0) < (info(at)?.depth ?? 0);
    return { value: mf.value, pos: mf.position, last: mf.lastOffset, sel: JSON.stringify(mf.selection.ranges), selTex, expEnd };
  });

type Press = "bksp" | "del" | "Backspace" | "Delete";
const DEL_OF: Record<Press, Del> = { bksp: "deleteBackward", Backspace: "deleteBackward", del: "deleteForward", Delete: "deleteForward" };
const OTHER: Record<Press, Press> = { bksp: "del", del: "bksp", Backspace: "Delete", Delete: "Backspace" };
const SHOWN: Record<Press, string> = { bksp: "⌫", del: "Del", Backspace: "hardware Backspace", Delete: "hardware Delete" };

/** One press: ⌫ and Del through the entry's key path (window.n62.entry.run, as the grid), the hardware keys through the keyboard. */
async function pressOnce(page: Page, p: Press): Promise<Snap> {
  if (p === "Backspace" || p === "Delete") await page.keyboard.press(p);
  else await page.evaluate((name) => window.n62.entry.run({ kind: "cmd", name }), DEL_OF[p]);
  return snap(page);
}

/** What a ⌫ deletes: the line's digits, letters, operators and commands, without its brackets and boxes. */
const atomsOf = (latex: string): number =>
  (latex.replace(/\\(?:left|right|placeholder)(?![A-Za-z])|[{}()|\s]/g, "").match(/\\[A-Za-z]+|\\.|[^\\]/g) ?? []).length;

/** The caret at a position of the shape's line (the field focused, so the hardware keys reach it). */
async function setAt(page: Page, shape: Shape, pos: Pos): Promise<void> {
  await page.evaluate(
    ([latex, offset, box]) => {
      const mf = window.n62.entry.field;
      if (!mf) throw new Error("no field");
      window.n62.entry.set(latex);
      mf.focus();
      if (box) mf.selection = { ranges: [box], direction: "none" };
      else mf.position = offset;
    },
    [shape.latex, pos.offset, pos.box ?? null] as const,
  );
}

/** One row: press `kind` from the position until the line is empty. A press that changes nothing is allowed only where deadPress
 *  allows it (the line's edge); the other key then goes on from there. Returns the problems, with the trace. */
async function row(page: Page, shape: Shape, pos: Pos, kind: Press): Promise<string[]> {
  await setAt(page, shape, pos);
  const first = await snap(page);
  const shows = (s: Snap): string => `${s.value === "" ? "(empty)" : s.value} @${s.pos}${s.selTex ? ` sel ${s.selTex}` : ""}`;
  if (pos.box && first.selTex.trim() !== "\\placeholder{}") return [`the □ is not selected: ${shows(first)}`];
  const limit = atomsOf(first.value) + 3;
  const trace = [`start ${shows(first)}`];
  const problems: string[] = [];
  let prev = first;
  let now: Press = kind;
  let switched = false;
  let presses = 0;
  while (prev.value !== "" && problems.length === 0 && presses <= limit + 2) {
    const s = await pressOnce(page, now);
    trace.push(`${SHOWN[now]} → ${shows(s)}`);
    const dead = deadPress(prev, s, DEL_OF[now]);
    if (dead) problems.push(dead);
    const stray = strayLeft(prev, s);
    if (stray) problems.push(stray);
    const still = s.value === prev.value && s.pos === prev.pos && s.sel === prev.sel;
    prev = s;
    if (still) {
      if (switched) break; // the other key stopped too, with a line left
      now = OTHER[now];
      switched = true;
    } else presses++;
  }
  if (problems.length === 0 && prev.value !== "") problems.push(`the line is not empty after ${presses} presses (atoms + 3 = ${limit})`);
  else if (problems.length === 0 && presses > limit) problems.push(`${presses} presses to the empty line, more than atoms + 3 = ${limit}`);
  return problems.length === 0 ? [] : [...problems, ...trace];
}

for (const view of VIEWS) {
  test(`${view}: every bracket shape at every caret position, with ⌫, Del and the hardware Backspace`, async ({ page }) => {
    test.setTimeout(75_000);
    await start(page, view);
    for (const shape of SHAPES.filter((s) => s.homeOnly !== true || view === "home")) {
      for (const pos of await positionsOf(page, shape)) {
        for (const kind of ["bksp", "del", "Backspace"] as const) {
          const problems = await row(page, shape, pos, kind);
          expect.soft(problems, `${view} ${shape.name}, ${pos.label}, ${SHOWN[kind]}`).toEqual([]);
        }
      }
    }
  });
}

// ---- the walks: what the probe measured, key by key -----------------------------------------------------------------
/** [press, the line after it (LaTeX), the caret after it]. */
type Step = [press: Press | "DEL", line: string, pos: number];
const PH = "\\placeholder{}";
const rep = (n: number, id: string): string[] => Array.from({ length: n }, () => id);

async function pressKey(page: Page, p: Press | "DEL"): Promise<void> {
  if (p === "bksp") await tap(page, ["bksp"]);
  else if (p === "DEL" || p === "del") await tap(page, ["shift", "bksp"]);
  else {
    await page.evaluate(() => window.n62.entry.field?.focus());
    await page.keyboard.press(p);
  }
}

/** The keys, then the presses with the line and the caret after each. */
async function walk(page: Page, view: View, keys: string[], steps: Step[]): Promise<void> {
  await start(page, view);
  await tap(page, keys);
  const got: string[] = [];
  const want: string[] = [];
  for (const [press, line, pos] of steps) {
    await pressKey(page, press);
    const s = await snap(page);
    got.push(`${press} → ${s.value || "(empty)"} @${s.pos}`);
    want.push(`${press} → ${line || "(empty)"} @${pos}`);
  }
  expect(got).toEqual(want);
}

/** (12+x), ⌫ one leaf a press: R945's rule 2 (owner Q1, 2026-12-17: it stays), the emptied body shows □, the next ⌫ takes the pair. */
const EMPTY_WALK = (p: Press): Step[] => [
  [p, "\\left(12+\\right)", 4],
  [p, "\\left(12\\right)", 3],
  [p, "\\left(1\\right)", 2],
  [p, `\\left(${PH}\\right)`, 2],
  [p, "", 0],
];

for (const view of VIEWS) {
  test(`${view}: (12+x) with the caret after ), ⌫ takes one leaf a press, then the □, then the pair`, async ({ page }) => {
    await walk(page, view, ["paren", "d1", "d2", "add", "x", "right"], EMPTY_WALK("bksp"));
  });

  test(`${view}: (12+x) with the caret just before ), the same walk (the first ⌫ takes the x, rule 1)`, async ({ page }) => {
    await walk(page, view, ["paren", "d1", "d2", "add", "x"], EMPTY_WALK("bksp"));
  });

  test(`${view}: (12+x) the hardware Backspace walks the same`, async ({ page }) => {
    await walk(page, view, ["paren", "d1", "d2", "add", "x", "right"], EMPTY_WALK("Backspace"));
  });

  test(`${view}: 2(3+4) with the caret after (: ⌫ takes the pair and keeps its body, so 2 and 3 glue (decided R23: 23+4, keep)`, async ({ page }) => {
    await walk(
      page,
      view,
      ["d2", "paren", "d3", "add", "d4", ...rep(3, "left")],
      [
        ["bksp", "23+4", 1], // R23: the pair goes, 3+4 stays, the caret between the 2 and the 3: the glue is the rule, kept
        ["bksp", "3+4", 0],
      ],
    );
  });

  test(`${view}: (12) with the caret at the line's start, Del takes the 1, the 2, shows (□), then removes it`, async ({ page }) => {
    await walk(
      page,
      view,
      ["paren", "d1", "d2", "right", ...rep(4, "left")],
      [
        ["del", "\\left(2\\right)", 1],
        ["del", `\\left(${PH}\\right)`, 2],
        ["del", "", 0],
      ],
    );
  });

  test(`${view}: (12+x)² with the caret after it, ⌫ goes into the exponent first (A1), then the 2, the exponent, the pair's leaves`, async ({ page }) => {
    await walk(
      page,
      view,
      ["paren", "d1", "d2", "add", "x", "right", "sq"],
      [
        ["bksp", "\\left(12+x\\right)^2", 8], // A1: the caret goes into the exponent, nothing is deleted
        ["bksp", `\\left(12+x\\right)^{${PH}}`, 8], // A2: one character a press
        ["bksp", "\\left(12+x\\right)", 6], // A3: the emptied exponent goes with the next press
        ...EMPTY_WALK("bksp"),
      ],
    );
  });

  test(`${view}: a held ⌫ empties 3+(12+x)×5, and every line it shows is one single presses give, in order`, async ({ page }) => {
    await start(page, view);
    const keys = ["d3", "add", "paren", "d1", "d2", "add", "x", "right", "mul", "d5"];
    await tap(page, keys);
    const states = [await entryValue(page)];
    for (let i = 0; i < 12 && states.at(-1) !== ""; i++) {
      await tap(page, ["bksp"]);
      states.push(await entryValue(page));
    }
    expect(states.at(-1)).toBe("");
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, keys);
    expect(await entryValue(page)).toBe(states[0]);
    const finger = await touch(page, "bksp");
    const seen: string[] = [];
    for (let i = 0; i < 40 && seen.at(-1) !== ""; i++) {
      await page.waitForTimeout(100);
      const now = await entryValue(page);
      if (now !== seen.at(-1)) seen.push(now);
    }
    await finger.end();
    // (a hold repeats faster than it is sampled: it may skip a state, never invent one or go back)
    const at = seen.map((l) => states.indexOf(l));
    expect(seen.filter((l, i) => at[i] === -1), "lines no single press gives").toEqual([]);
    expect(at.every((n, i) => i === 0 || n > (at[i - 1] as number)), `the order of ${seen.join(" | ")}`).toBe(true);
    expect(seen.at(-1)).toBe("");
  });
}

// (Home only: CAS has no comma key)
test("home: tan(3,6) with the caret before the 6, Del takes the 6 (rule 1; a typed comma is no box mark, R1050), then the pair", async ({ page }) => {
  await walk(
    page,
    "home",
    ["tan", "d3", "comma", "d6", "left"],
    [
      ["del", "\\tan\\left(3,\\right)", 4],
      ["del", "3,", 2],
    ],
  );
});

test("home: (1,2) with the caret after it, ⌫ takes the 2, the comma, shows (□), then removes the pair", async ({ page }) => {
  await walk(
    page,
    "home",
    ["paren", "d1", "comma", "d2", "right"],
    [
      ["bksp", "\\left(1,\\right)", 3],
      ["bksp", "\\left(1\\right)", 2],
      ["bksp", `\\left(${PH}\\right)`, 2],
      ["bksp", "", 0],
    ],
  );
});

// ---- today's failures: each is a test.fail() until its package removes the mark ---------------------------------------
/** The hardware keyboard's keys: `(`, an arrow, characters, `)`. */
async function typeKeys(page: Page, keys: string[]): Promise<void> {
  await page.evaluate(() => window.n62.entry.field?.focus());
  for (const k of keys) await page.keyboard.press(k);
}

for (const view of VIEWS) {
  test.fail(`${view}: R1049: a typed ) with no open pair closes the nearest empty pair: ( ▶ 3+4 ) gives (3+4) (a dead press today)`, async ({ page }) => {
    await start(page, view);
    await typeKeys(page, ["(", "ArrowRight", "3", "+", "4", ")"]);
    expect(await entryValue(page)).toBe("\\left(3+4\\right)");
  });

  for (const [key, power, name] of [
    ["ln", "\\left(\\exponentialE^{3}\\right)^2", "Shift + ln"],
    ["log", "\\left(10^{3}\\right)^2", "Shift + log"],
  ] as const) {
    test.fail(`${view}: R1051: x² then ${name} then 3 is a power of the e or 10 power, not a double script (e^3^2, which Enter refuses)`, async ({ page }) => {
      await start(page, view);
      await tap(page, ["sq", "shift", key, "d3"]);
      const line = await entryValue(page);
      const parse = (l: string): Promise<string> =>
        page.evaluate(async (latex) => {
          const mod = (await (0, eval)('import("/src/input/parser.ts")')) as {
            loadParser: () => Promise<{ latexToGiac: (l: string) => string }>;
          };
          try {
            return (await mod.loadParser()).latexToGiac(latex);
          } catch (e) {
            return `parser: ${(e as Error).message}`;
          }
        }, l);
      expect(await parse(line), line).not.toMatch(/^parser:/);
      expect(line).toBe(power);
    });

    test.fail(`${view}: R1051: ⌫ from x² then ${name} leaves no ^2 without its base at any press`, async ({ page }) => {
      await start(page, view);
      await tap(page, ["sq", "shift", key]);
      const lines = [await entryValue(page)];
      for (let i = 0; i < 4; i++) {
        await tap(page, ["bksp"]);
        lines.push(await entryValue(page));
      }
      expect(lines.flatMap((l) => straysOf(l).map((s) => `${s}: ${l}`))).toEqual([]);
    });
  }
}
