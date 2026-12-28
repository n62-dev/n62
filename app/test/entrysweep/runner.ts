// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's runner, shared by the gate spec (test/entrysweep.spec.ts) and the nightly script (scripts/entrysweep.ts).
// A sequence is pressed key by key through helpers.ts `anyTap` (the real keypad, Shift or Alpha first), the line read from
// `window.n62.entry` after each press and checked (checks.ts); after the last press ⇥ and ⌫ empty the line (b4). The first
// failure ends the sequence; the shrinker then drops presses while the same check still fails (at most 50 runs).
import type { Page } from "@playwright/test";
import { anyTap, tap, unitsKey } from "../helpers.ts";
import {
  badScript, deadPress, drainLimit, drainProblem, enterProblem, g2Walk, gluedDigits, hasEmptyBox, lineProblem, nDigits, pasteGlued, powerTaken, separatorLeft, strayLeft,
  walkAsked, walkBack, walkLimit,
  sweepDigitsDropped,
  type Snap,
} from "./checks.ts";
import { caretOnly, selectsNode } from "./checks.ts";
import { emptyBoxes, growProblem, keyExponents, landProblem, replaceProblem, shrinkProblem, tapProblem, termProblem, TREE_SRC, turnProblem, walkProblem, type Step, type Tree } from "./caret.ts";
import { isAction, keysOf, PALETTE, pressName, tapsOf, type KeyOf, type Kind, type Line, type Press, type Sequence } from "./gen.ts";
import { seenOf, shrinkPresses, type Failure } from "./known.ts";
import { unitSequence } from "./unitRun.ts";
import type { Values } from "./value.ts";

export { compare, failureLine, gateScope, idOf, KNOWN_FILE, loadKnown, type Failure, type Known } from "./known.ts";

interface Seen extends Snap {
  rows: number;
  input?: string;
  status?: string;
  /** R955: the line's boxes, caret and selection (caret.ts treeIn). */
  tree: Tree;
}

/** The page's errors since it opened (page errors and console errors), as the runner collects them. */
export function watchErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(`page error: ${e.message}`));
  page.on("console", (m) => void (m.type() === "error" && errs.push(`console error: ${m.text()}`)));
  return errs;
}

/** R955: the field of the line under test, as each view exposes it: the unit view's own (window.n62.unitView, bug list 5: not
 *  `entry.field`) while it is open, else the shared entry line (Home, CAS, Function's and Solve's Symb, a matrix cell's edit). */
export const FIELD_SRC = "(window.n62.unitView?.field ?? window.n62.entry.field)";

/** R957: the caret, or a selected lone □, stands at the end of an exponent (A1's place: the next atom is the exponent's own `^`,
 *  or a `_{…}^{…}`'s (R1057), one level up). Plain JS for the page (Snap.expEnd); the grid (bksp-grid.spec.ts) has its own copy. */
const EXP_END_SRC = `(mf) => {
  const r = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const p = mf.selectionIsCollapsed ? mf.position : Math.max(r[0], r[1]);
  const at = (o) => mf.getElementInfo(o);
  let next = at(p + 1)?.latex ?? "";
  while (/\\{[^{}]*\\}/.test(next)) next = next.replace(/\\{[^{}]*\\}/g, "");
  return p < mf.lastOffset && /^(?:_[^^]*)?\\^/.test(next) && (at(p + 1)?.depth ?? 0) < (at(p)?.depth ?? 0);
}`;

const snap = (page: Page): Promise<Seen> =>
  page.evaluate(([fieldSrc, treeSrc, expEndSrc]) => {
    const mf = (0, eval)(fieldSrc) as typeof window.n62.entry.field;
    if (!mf) throw new Error("no field");
    const expEndOf = (0, eval)(`(${expEndSrc})`) as (m: typeof mf) => boolean;
    const items = window.n62.session.items;
    const last = items.at(-1);
    return {
      value: mf.value, pos: mf.position, last: mf.lastOffset, sel: JSON.stringify(mf.selection.ranges),
      selTex: mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex"),
      expEnd: expEndOf(mf),
      rows: items.length, ...(last ? { input: last.latex, status: last.status } : {}),
      tree: (0, eval)(`(${treeSrc})`)(mf) as Tree,
    };
  }, [FIELD_SRC, TREE_SRC, EXP_END_SRC] as const);

/** The line holds an empty box or the view's entry step refuses it (input/entry.ts giacOfEntry with the line's chips and the
 *  stored names, read in the page from the dev server; Ans, resolved only at Enter, read as 1). */
const badLine = async (page: Page, line: string): Promise<boolean> =>
  hasEmptyBox(line) ||
  page.evaluate(async (l) => {
    const m = (await (0, eval)('import("/src/input/parser.ts")')) as {
      loadEntry: () => Promise<{ giacOfEntry: (x: string, v: "home" | "cas", o: object) => { giac: string } }>;
    };
    const p = window.n62;
    try {
      (await m.loadEntry()).giacOfEntry(l.replace(/\\ans(?![a-zA-Z])/g, "1"), p.session.view === "cas" ? "cas" : "home", { chips: p.entry.chips, names: p.session.userNames });
      return false;
    } catch {
      return true;
    }
  }, line);

/** Back to an empty line in the sequence's view and entry mode, nothing picked or open, no Shift or Alpha armed, no history, and the
 *  sequence's clipboard (gen.ts CLIPS): a sequence (and its shrunk presses) runs the same whatever ran before it. R955: the
 *  sequence's decimal mark, and its line: Home's or CAS's; Function's or Solve's Symb (the app opened, its line emptied); the unit
 *  view opened anew from an empty Home line (the units key, Shift + Tmpl's flick); a matrix cell (matrixCell). False when the
 *  line could not be opened (a matrix cell whose grid did not come within its time): the sequence is not run, and counted so. */
export async function reset(page: Page, seq: Pick<Sequence, "view" | "entry" | "clip" | "comma">): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => document.querySelector('[role="menu"], article.item[data-selected="true"], [data-testid="matrix-grid"]') !== null);
    if (!open) break;
    await tap(page, ["esc"]);
  }
  const line: Line = seq.view;
  await page.evaluate(async ([line, entry, clip, comma]) => {
    const p = window.n62;
    p.unitView?.line?.reset(); // R959: the view keeps no slots for the empty line, so the next open is a fresh one
    p.unitView?.close();
    p.session.home.splice(0);
    p.session.cas.splice(0);
    await navigator.clipboard.writeText(clip);
    p.session.clearModifiers();
    p.session.setDecimalMark(comma ? "comma" : "point");
    const app = line === "function" || line === "solve" ? line : null;
    if (app === null && p.shell.app !== null) p.shell.close();
    const view = line === "cas" ? "cas" : "home";
    if (p.session.view !== view) p.session.setView(view);
    p.session.setEntry(entry);
    if (app !== null && (p.shell.app !== app || p.shell.view !== "symb")) await p.shell.open(app, "symb");
    p.entry.clear();
    p.entry.field?.focus();
  }, [line, seq.entry, seq.clip, seq.comma === true] as const);
  if (line === "unit") {
    await unitsKey(page, 30_000); // (the first open loads its chunk and Find's index)
  } else if (line === "matrix") return matrixCell(page).then(() => true, () => false);
  return true;
}

/** A matrix cell's edit (R189): Shift + 4's sheet, a new 2 × 2 matrix's grid, its cell (1,1), and a 1 typed there starts the edit on
 *  the entry line (a key that moves would move the grid's highlight, not the caret). The real engine (the grid stores M). */
async function matrixCell(page: Page): Promise<void> {
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
  await tap(page, ["shift", "d4"]);
  await page.getByTestId("menu").locator('[data-id="matrix:new"]').waitFor({ timeout: 5000 });
  await page.evaluate(() => window.n62.entry.onKey("d9", undefined as never, false)); // (the sheet's 9: New, helpers.ts matrixKey)
  await page.getByTestId("matrix-grid").waitFor({ timeout: 10_000 });
  await tap(page, ["d1"]);
  await page.locator('[data-testid="matrix-grid"] td[data-editing="true"]').waitFor({ timeout: 5000 });
}

/** Press `p`: its taps (helpers.ts anyTap: a key drawn dead, R340, is pressed all the same, a press the line must ignore); a Tmpl palette cell (gen.ts PALETTE) is Tmpl, then a tap on the cell (the palette closes). */
export async function pressOn(page: Page, p: Press): Promise<void> {
  for (const id of tapsOf(p)) await anyTap(page, id);
  if (!p.key.startsWith(PALETTE)) return;
  const menu = page.getByTestId("menu");
  const cell = menu.locator(`[data-id="${p.key.slice(PALETTE.length)}"]`);
  // (R955: where Tmpl opens no palette, a matrix cell's edit, the press is a dead key)
  if (!(await cell.waitFor({ timeout: 1500 }).then(() => true, () => false))) return;
  await cell.tap({ timeout: 3000 });
  await menu.waitFor({ state: "hidden", timeout: 3000 });
}

export interface Runner {
  page: Page;
  errors: string[];
  kinds: Map<string, KeyOf>;
  /** R955: how often each of c1-c4 and t1 was asked, per line (`<line> <check>`), and the runs per line (`<line> runs`). R959: the unit
   *  line's v1 too (`unit v1`, `unit v1 not read`, `unit v1 not read: <why>`). */
  asked: Map<string, number>;
  /** R959: R954's Giac of the test's own (value.ts), for v1 on the unit line; without it v1 is not read there. */
  values?: Values;
}
export const runnerOf = (page: Page, values?: Values): Runner => ({ page, errors: watchErrors(page), kinds: new Map(keysOf().map((k) => [pressName(k), k])), asked: new Map(), ...(values ? { values } : {}) });
const count = (r: Runner, key: string): void => void r.asked.set(key, (r.asked.get(key) ?? 0) + 1);
/** R955: the tally as lines, one per line: `<line>: N runs; c1 a, c2 b, c3 c, c4 d, t1 e asked`; R959: on the unit line then
 *  `; v1 a read, b not read (<n> <why>; …)`. */
export const askedLines = (r: Runner): string[] =>
  [...new Set([...r.asked.keys()].map((k) => k.split(" ")[0] as string))].map((line) =>
    `${line}: ${r.asked.get(`${line} runs`) ?? 0} runs${r.asked.has(`${line} not started`) ? ` (${r.asked.get(`${line} not started`)} not started: the line did not open)` : ""}; ${["c1", "c2", "c3", "c4", "t1"].map((c) => `${c} ${r.asked.get(`${line} ${c}`) ?? 0}`).join(", ")} asked${v1Tally(r, line)}`);
const v1Tally = (r: Runner, line: string): string => {
  if (!r.asked.has(`${line} v1`) && !r.asked.has(`${line} v1 not read`)) return "";
  const why = [...r.asked].filter(([k]) => k.startsWith(`${line} v1 not read: `)).map(([k, n]) => `${n} ${k.slice(`${line} v1 not read: `.length)}`);
  return `; v1 ${r.asked.get(`${line} v1`) ?? 0} read, ${r.asked.get(`${line} v1 not read`) ?? 0} not read${why.length ? ` (${why.join("; ")})` : ""}`;
};

type Hit = Omit<Failure, "shrunk" | "small">;

/** Press `seq` and check every press; the first failure, or null. `stopAt`: only that check counts as a failure (the shrinker). */
export async function runSequence(r: Runner, seq: Sequence, stopAt?: string): Promise<Hit | null> {
  const { page } = r;
  if (!(await reset(page, seq))) {
    if (stopAt === undefined) count(r, `${seq.view} not started`);
    return null;
  }
  if (stopAt === undefined) count(r, `${seq.view} runs`);
  // R959: the unit view's line is read through its hook, with the unit pad's presses and checks of its own (unitRun.ts)
  if (seq.view === "unit") return unitSequence({ page, errors: r.errors, asked: (c) => count(r, `unit ${c}`), press: pressOn, ...(r.values ? { values: r.values } : {}) }, seq, stopAt);
  const hit = (check: string, index: number, detail: string, before: Snap, after: Snap): Hit | null =>
    stopAt !== undefined && check !== stopAt ? null : { seq: seq.id, view: seq.view, entry: seq.entry, clip: seq.clip, ...(seq.comma ? { comma: true } : {}), check, index, detail, before: before.value, after: after.value };
  let prev = await snap(page);
  let beforeLast: Seen | undefined; // the line before the press before this one (b6g)
  let lastKind: Kind | undefined;
  let walk: { before: Snap; key: Snap; steps: Snap[] } | undefined; // (b6g: the ⌫s since the last key that inserted)
  let clip = seq.clip; // (what the clipboard holds now: a Copy writes it)
  let chain: { sel?: Tree["sel"]; pos: number }[] = []; // (c4: what each Select grew from, for Deselect)
  /** b6g: a ⌫ right after a key that inserts starts a walk, each ⌫ after it goes on with it; any other press ends it. */
  const b6g = (kind: Kind | undefined, now: Seen): string | undefined => {
    if (kind !== "bksp") return void (walk = undefined);
    if (!walk && (lastKind === "template" || lastKind === "type") && beforeLast && walkAsked(beforeLast, prev)) walk = { before: beforeLast, key: prev, steps: [] };
    if (!walk) return undefined;
    walk.steps.push(now);
    const why = g2Walk(walk.before, walk.key, walk.steps);
    if (walkBack(walk.before, now)) walk = undefined;
    return why;
  };
  const one = async (p: Press, index: number, kind: Kind | undefined): Promise<Hit | null> => {
    const errs = r.errors.length;
    if (kind === "act") {
      const got = await act(r, p, prev);
      if (got?.asked && stopAt === undefined) count(r, `${seq.view} ${got.asked}`);
      const now = await snap(page);
      const why = r.errors.length > errs ? r.errors.slice(errs).join("; ") : lineProblem(now);
      const h = why !== undefined ? hit("s1", index, why, prev, now) : got?.why !== undefined ? hit(got.check, index, got.why, prev, now) : null;
      if (h) return h;
      beforeLast = prev;
      lastKind = kind;
      prev = now;
      chain = [];
      walk = undefined;
      return null;
    }
    const bad = kind === "enter" && prev.value !== "" ? await badLine(page, prev.value) : false;
    await pressOn(page, p);
    if (kind === "enter") {
      await page.waitForFunction(() => !window.n62.session.busy, undefined, { timeout: 8000, polling: 20 }).catch(() => {});
    } else if (kind === "paste" || pressName(p) === "shift+select") {
      // (the clipboard is read and written async, and Paste exposes no promise: wait 150 ms, then until two reads 100 ms apart agree)
      await page.waitForTimeout(150);
      for (let i = 0, v = ""; i < 20; i++) {
        const now = await page.evaluate(() => window.n62.entry.value);
        if (i > 0 && now === v) break;
        v = now;
        await page.waitForTimeout(100);
      }
      if (kind !== "paste") clip = await page.evaluate(() => navigator.clipboard.readText());
    }
    const now = await snap(page);
    const caretFound = caretChecks(pressName(p), prev, now, chain);
    if (stopAt === undefined) for (const [c] of caretFound) count(r, `${seq.view} ${c}`);
    const found: [string, string | undefined][] = [
      ["s1", r.errors.length > errs ? r.errors.slice(errs).join("; ") : lineProblem(now)],
      ...(kind === "enter" && (seq.view === "home" || seq.view === "cas") ? [["s2", enterProblem({ line: prev.value, bad, after: now.value, rows: prev.rows, rowsAfter: now.rows, ...(now.input !== undefined ? { input: now.input } : {}), ...(now.status !== undefined ? { status: now.status } : {}) })] as [string, string | undefined]] : []),
      ...(kind === "bksp" || kind === "del" ? ([
        ["b1", deadPress(prev, now, kind === "bksp" ? "deleteBackward" : "deleteForward")],
        ["b2", sweepDigitsDropped(prev, now)],
        ["b5", separatorLeft(prev, now)],
        ["b7", strayLeft(prev, now, walk?.before ?? (lastKind === "template" || lastKind === "type" ? beforeLast : undefined))],
      ] as [string, string | undefined][]) : []),
      ["s3", kind === "paste" ? pasteGlued(prev.value, now.value, clip) : undefined],
      ["b8", kind === "type" || kind === "template" || kind === "paste" ? powerTaken(prev, now) : undefined],
      ["b9", kind === "type" || kind === "template" || kind === "paste" ? badScript(prev, now) : undefined],
      ["b3", kind !== "enter" && nDigits(now.value) <= nDigits(prev.value) ? gluedDigits(prev.value, now.value) : undefined],
      ["b6g", b6g(kind, now)],
      ...caretFound,
    ];
    for (const [check, why] of found) if (why !== undefined) {
      const h = hit(check, index, why, prev, now);
      if (h) return h;
    }
    beforeLast = prev;
    lastKind = kind;
    const name = pressName(p);
    if (name === "select" && now.tree.sel) chain.push({ ...(caretOnly(prev) ? {} : { sel: prev.tree.sel }), pos: prev.pos });
    else if (name !== "deselect") chain = [];
    prev = now;
    return null;
  };
  for (const [i, p] of seq.presses.entries()) {
    const h = await one(p, i, isAction(p) ? "act" : r.kinds.get(pressName(p))?.kind);
    if (h) return h;
  }
  // b6g: a walk the sequence left open goes on to its end, the line back or its bound (each ⌫ checked as any other)
  const bksp: Press = { key: "bksp", layer: "primary" };
  while (walk && walk.steps.length < walkLimit(walk.before, walk.key)) {
    const h = await one(bksp, seq.presses.length, "bksp");
    if (h) return h;
  }
  walk = undefined;
  // b4: ⇥ then ⌫ until the line is empty (the ⌫s are checked as any other)
  await tap(page, ["shift", "redo"]);
  prev = await snap(page);
  lastKind = undefined;
  const start = prev;
  let n = 0;
  while (prev.value !== "" && n < drainLimit(start.last)) {
    n++;
    const h = await one(bksp, seq.presses.length, "bksp");
    if (h) return h;
  }
  const why = start.value === "" ? undefined : drainProblem(n, start.last, prev.value === "");
  return why === undefined ? null : hit("b4", seq.presses.length, why, start, prev);
}

// ---- R955: c3 and c4 after a key, and the actions (c1, c2, t1) ----------------------------------------------------------
/** c3 after a digit at the caret, c4 after Select, Deselect and a digit on a selection. `chain`: what each Select of the current
 *  run of Selects grew from (the runner pops it on Deselect). */
function caretChecks(name: string, prev: Seen, now: Seen, chain: { sel?: Tree["sel"]; pos: number }[]): [string, string | undefined][] {
  const digit = /^d(\d)$/.exec(name)?.[1];
  if (digit !== undefined) return [selectsNode(prev) ? ["c4", replaceProblem(prev.tree, now.tree, digit)] : ["c3", landProblem(prev.tree, now.tree, digit)]];
  if (name === "select" && prev.value !== "") return [["c4", caretOnly(prev) ? termProblem(now.tree) : growProblem(prev.tree, now.tree)]];
  if (name === "deselect") {
    const was = chain.pop();
    return was ? [["c4", shrinkProblem(was, now.tree, now.pos)]] : [];
  }
  return [];
}

const press1 = async (page: Page, key: string): Promise<Seen> => {
  await tap(page, [key]);
  return snap(page);
};

/** c1's walk in one call: ⇤, then ▶ until the line's end and ◀ until its start (at most the last offset + 3 presses each way), each
 *  press sent as the keypad sends it (`entry.onKey`, the route a tap takes: one call instead of a tap per press, as a walk is long). */
const walkIn = (page: Page): Promise<{ right: Step[]; left: Step[]; boxes: number; last: number }> =>
  page.evaluate(async ([fieldSrc, treeSrc]) => {
    const mf = (0, eval)(fieldSrc) as NonNullable<typeof window.n62.entry.field>;
    const tree = (0, eval)(`(${treeSrc})`) as (f: unknown) => Tree;
    const key = async (id: string, layer: "primary" | "shift"): Promise<Step> => {
      window.n62.entry.onKey(id, layer as never, false);
      await new Promise((r) => setTimeout(r, 0));
      return { pos: mf.position, box: tree(mf).caret.box, last: mf.lastOffset };
    };
    const last = mf.lastOffset;
    const right = [await key("undo", "shift")];
    // (R989: the end is the step's own line's: a ▶ that grew a matrix (R185) can stand at the walk's line's last offset, in the
    // column it added; the next ▶ takes the column back)
    const done = (s: Step): boolean => s.pos === (s.last ?? last);
    while (right.length < last + 4 && !done(right.at(-1) as Step)) right.push(await key("right", "primary"));
    const left = [right.at(-1) as Step];
    while (left.length < last + 4 && (left.at(-1) as Step).pos !== 0) left.push(await key("left", "primary"));
    return { right, left, boxes: tree(mf).boxes.length, last };
  }, [FIELD_SRC, TREE_SRC, EXP_END_SRC] as const);

/** One finger tap at (x, y), as linetouch.spec.ts's `finger` (CDP touch events), past MathLive's double-tap time. */
async function touchAt(page: Page, x: number, y: number): Promise<void> {
  await page.waitForTimeout(550);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: Math.round(x), y: Math.round(y), id: 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(120);
}

/** The glyphs a tap can aim at: offsets whose atom is one drawn character (no boxes of its own, no □, no chip) inside the field's
 *  drawn box, with its bounds; MathLive's own boxes (getElementInfo), after a render. */
const glyphs = (page: Page): Promise<{ k: number; glyph: string; left: number; right: number; top: number; bottom: number }[]> =>
  page.evaluate(async (fieldSrc) => {
    const mf = (0, eval)(fieldSrc) as NonNullable<typeof window.n62.entry.field>;
    mf.minFontScale = mf.minFontScale; // (a render: MathLive keeps bounds from one, linetouch.spec.ts boxOf)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    type A = { type: string; mode?: string; value?: string; command?: string; captureSelection?: boolean; branches: unknown[]; branch: (b: unknown) => unknown[] | undefined; parent?: A };
    const model = (mf as unknown as { _mathfield: { model: { at: (o: number) => A } } })._mathfield.model;
    const f = mf.getBoundingClientRect();
    const out = [];
    for (let k = 1; k <= mf.lastOffset; k++) {
      const a = model.at(k);
      if (a.type === "first" || a.type === "placeholder" || a.captureSelection || a.branches.some((b) => (a.branch(b) ?? []).length > 0)) continue;
      if (model.at(k - 1).type === "spacing" || a.mode === "text") continue; // (∫'s d after its thin space, piecewise's `if `: no caret place beside them, R27b)
      let up = a.parent; // (a glyph in a chip or a function's name: no caret place beside it, R27b)
      while (up && !up.captureSelection && up.command !== "\\operatorname") up = up.parent;
      if (up) continue;
      const g = a.value ?? "";
      const b = mf.getElementInfo(k)?.bounds;
      if (!b || g.length !== 1 || b.right - b.left < 4 || b.left < f.left || b.right > f.right) continue;
      out.push({ k, glyph: g, left: b.left, right: b.right, top: b.top, bottom: b.bottom });
    }
    return out;
  }, FIELD_SRC);

/** An action (gen.ts ACTIONS) from the line `prev`: the check it asked (`asked`) and, when it failed, what it saw; null when the
 *  line gave it nothing to do (an empty line, a selection for c2, no glyph in sight for t1). */
async function act(r: Runner, p: Press, prev: Seen): Promise<{ check: string; why?: string; asked: string } | null> {
  const { page } = r;
  const fail = (check: string, why: string | undefined): { check: string; why?: string; asked: string } => (why === undefined ? { check, asked: check } : { check, why, asked: check });
  if (p.key === "walk") {
    if (prev.value === "") return null;
    const w = await walkIn(page);
    return fail("c1", walkProblem(w.right, w.left, w.boxes, w.last, emptyBoxes(prev.tree), keyExponents(prev.tree)));
  }
  if (p.key === "turn") {
    // (not while an empty box is on the line: ▶ goes on to it, R10, so ▶ ◀ comes back one step short by design)
    if (!caretOnly(prev) || prev.value === "" || emptyBoxes(prev.tree).length > 0) return null;
    const m1 = await press1(page, "right");
    const b1 = await press1(page, "left");
    const why = turnProblem(prev.pos, m1.pos, b1.pos, "▶◀", prev.last);
    if (why !== undefined || b1.pos !== prev.pos) return fail("c2", why); // (at the end: ▶ stayed, ◀ moved; the ◀ ▶ half from there is another place)
    const m2 = await press1(page, "left");
    const b2 = await press1(page, "right");
    return fail("c2", turnProblem(prev.pos, m2.pos, b2.pos, "◀▶", prev.last));
  }
  const m = /^touch:(\d+)([lr])$/.exec(p.key);
  if (!m) return null;
  const all = await glyphs(page);
  const g = all[Math.floor((Number(m[1]) / 100) * all.length)];
  if (!g) return null;
  const half = m[2] as "l" | "r";
  await touchAt(page, g.left + (g.right - g.left) * (half === "l" ? 0.25 : 0.75), (g.top + g.bottom) / 2);
  const now = await snap(page);
  const hole = now.selTex.trim() === "\\placeholder{}" ? (JSON.parse(now.sel) as [number, number][])[0] : undefined;
  return fail("t1", tapProblem(g.k, half, g.glyph, now.pos, now.selTex === "" || hole !== undefined, hole));
}

/** Drop presses of `seq` while the same check still fails (known.ts shrinkPresses: at most 50 runs, none past `deadline`). */
export async function shrink(r: Runner, seq: Sequence, h: Hit, deadline = Infinity): Promise<{ shrunk: Press[]; small: string }> {
  let small = seenOf(h);
  const shrunk = await shrinkPresses(seq.presses.slice(0, Math.min(h.index + 1, seq.presses.length)), async (presses) => {
    const got = await runSequence(r, { ...seq, presses }, h.check);
    if (got) small = seenOf(got);
    return got !== null;
  }, deadline);
  return { shrunk, small };
}

/** Run the sequences, shrink each failure (one of a kind per run: the check, the mode and the two presses that met it are
 *  shrunk once), and return the failures. `onFailure` sees each as it is found. */
export async function sweep(r: Runner, seqs: readonly Sequence[], onFailure?: (f: Failure) => void, deadline = Infinity): Promise<{ failures: Failure[]; runs: number }> {
  const failures: Failure[] = [];
  const shrunkOf = new Map<string, { shrunk: Press[]; small: string }>();
  let runs = 0;
  for (const seq of seqs) {
    if (performance.now() > deadline) break;
    runs++;
    const h = await runSequence(r, seq);
    if (!h) continue;
    const at = h.index < seq.presses.length ? seq.presses.slice(Math.max(0, h.index - 1), h.index + 1) : [{ key: "drain", layer: "primary" as const }];
    const sig = `${h.check} ${seq.view} ${seq.entry} ${at.map(pressName).join(" ")}`;
    const shrunk = shrunkOf.get(sig) ?? (await shrink(r, seq, h, deadline));
    shrunkOf.set(sig, shrunk);
    const f = { ...h, ...shrunk };
    failures.push(f);
    onFailure?.(f);
  }
  return { failures, runs };
}
