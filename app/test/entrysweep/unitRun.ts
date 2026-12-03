// SPDX-License-Identifier: GPL-3.0-or-later
// R959: a sequence on the unit view's formula line (runner.ts runSequence hands it here after its reset). The line and the caret are
// read through the view's dev hook (window.n62.unitView.line, src/units/lineHook.ts): its field is read-only and its caret is a mark
// the view draws, so MathLive's offsets mean nothing there. The presses are the unit pad's (gen.ts unitKeysOf), each pressed through
// the real keypad (runner.ts pressOn), and the line checked after each: s1, s2, s3, b1–b3, b5, b7 as on any line, and the unit line's
// own (unitChecks.ts): c3 (a unit lands at the caret, a prefix arms), c4 (Select and Deselect are dead there), b6u (one ⌫ takes back
// the key), the actions walk (c1) and turn (c2); after the last press R954's v1 when the line holds no unit (the hook's line read on
// its own against the view's request, value.ts lineValue), then b4 (▶ to the line's end, then ⌫ to the fresh line).
import type { Page } from "@playwright/test";
import { tap } from "../helpers.ts";
import { drainLimit, drainProblem, gluedDigits, lineProblem, nDigits, pasteGlued, separatorLeft, strayLeft, sweepDigitsDropped } from "./checks.ts";
import { turnProblem, walkProblem, type Step } from "./caret.ts";
import { pressName, unitKeysOf, type Press, type Sequence, type UnitKeyOf } from "./gen.ts";
import type { Failure } from "./known.ts";
import { unitCaretProblem, unitDeadPress, unitDrained, unitEnterProblem, unitLandProblem, unitStillProblem, unitV1Line, unitWalkProblem, type UnitSnap } from "./unitChecks.ts";
import { asciiOf } from "./independent.ts";
import { lineValue, type Values } from "./value.ts";

type Hit = Omit<Failure, "shrunk" | "small">;
export interface UnitCtx {
  page: Page;
  errors: string[];
  /** Count a check asked (runner.ts's tally, `unit <check>`); not while shrinking. */
  asked: (check: string) => void;
  press: (page: Page, p: Press) => Promise<void>;
  /** R954's Giac of the test's own (value.ts) for v1; without it v1 is not read. */
  values?: Values;
}

let cells: Map<string, UnitKeyOf> | undefined;
const cellOf = (name: string): UnitKeyOf | undefined => (cells ??= new Map(unitKeysOf().map((k) => [pressName(k), k]))).get(name);

/** The unit line now, through the hook; the Home rows for s2. */
const snap = (page: Page): Promise<UnitSnap> =>
  page.evaluate(() => {
    const hook = window.n62.unitView?.line;
    if (!hook) throw new Error("the unit view is not open, or has no hook (not the dev server)");
    const caret = hook.caret();
    return { value: hook.line(), pos: caret.pos, last: caret.last, sel: "[]", selTex: "", caret, rows: window.n62.session.home.length };
  });

const key1 = async (page: Page, key: string): Promise<UnitSnap> => {
  await tap(page, [key]);
  return snap(page);
};

/** c1's walk in one call: ◀ to the line's start, then ▶ to its end and ◀ back (at most the last place + 3 presses each way), each sent
 *  as the keypad sends it (`entry.onKey`, which hands a key to the unit pad's route while the view is up). */
const walkIn = (page: Page): Promise<{ right: Step[]; left: Step[] }> =>
  page.evaluate(async () => {
    const hook = window.n62.unitView?.line;
    if (!hook) throw new Error("no unit view");
    const step = (): Step => {
      const c = hook.caret();
      return { pos: c.pos, box: c.box };
    };
    const key = async (id: string): Promise<Step> => {
      window.n62.entry.onKey(id, "primary" as never, false);
      await new Promise((r) => setTimeout(r, 0));
      return step();
    };
    const last = hook.caret().last;
    for (let k = 0; k < last + 4 && step().pos !== 0; k++) await key("left");
    const right = [step()];
    while (right.length < last + 4 && (right.at(-1) as Step).pos !== last) right.push(await key("right"));
    const left = [right.at(-1) as Step];
    while (left.length < last + 4 && (left.at(-1) as Step).pos !== 0) left.push(await key("left"));
    return { right, left };
  });

/** Press `seq` on the open unit view and check each press; the first failure, or null. `stopAt`: only that check counts (the shrinker). */
export async function unitSequence(x: UnitCtx, seq: Sequence, stopAt?: string): Promise<Hit | null> {
  const { page, errors } = x;
  const hit = (check: string, index: number, detail: string, before: UnitSnap, after: UnitSnap): Hit | null =>
    stopAt !== undefined && check !== stopAt ? null : { seq: seq.id, view: seq.view, entry: seq.entry, clip: seq.clip, ...(seq.comma ? { comma: true } : {}), check, index, detail, before: before.value, after: after.value };
  const ask = (c: string): void => void (stopAt === undefined && x.asked(c));
  let clip = seq.clip;
  let prev = await snap(page);
  let beforeLast: UnitSnap | undefined;
  let lastKind: string | undefined;
  const s1 = (errs: number, now: UnitSnap): string | undefined =>
    errors.length > errs ? errors.slice(errs).join("; ") : (lineProblem(now) ?? unitCaretProblem(now));

  /** The checks of an action (walk: c1, turn: c2), none while the slot cannot be left (◀ ▶ refused by design) or the line is one place. */
  const act = async (p: Press): Promise<{ check: string; why?: string } | null> => {
    if (prev.caret.held || prev.last === 0) return null;
    if (p.key === "walk") {
      const w = await walkIn(page);
      const why = walkProblem(w.right, w.left, prev.caret.boxes.length, prev.last);
      return why === undefined ? { check: "c1" } : { check: "c1", why };
    }
    if (p.key !== "turn") return null;
    const m1 = await key1(page, "right");
    const b1 = await key1(page, "left");
    const why = turnProblem(prev.pos, m1.pos, b1.pos, "▶◀", prev.last);
    if (why !== undefined || b1.pos !== prev.pos) return why === undefined ? { check: "c2" } : { check: "c2", why };
    const m2 = await key1(page, "left");
    const b2 = await key1(page, "right");
    const w2 = turnProblem(prev.pos, m2.pos, b2.pos, "◀▶", prev.last);
    return w2 === undefined ? { check: "c2" } : { check: "c2", why: w2 };
  };

  const one = async (p: Press, index: number): Promise<Hit | null> => {
    const errs = errors.length;
    const name = pressName(p);
    if (p.key === "walk" || p.key === "turn") {
      const got = await act(p);
      if (got) ask(got.check);
      const now = await snap(page);
      const why = s1(errs, now);
      const h = why !== undefined ? hit("s1", index, why, prev, now) : got?.why !== undefined ? hit(got.check, index, got.why, prev, now) : null;
      if (h) return h;
      [beforeLast, lastKind, prev] = [prev, "act", now];
      return null;
    }
    const cell = cellOf(name);
    const kind = cell?.kind;
    await x.press(page, p);
    if (kind === "enter") await page.waitForFunction(() => !window.n62.session.busy, undefined, { timeout: 8000, polling: 20 }).catch(() => {});
    else if (kind === "paste" || name === "shift+select") {
      // (the clipboard is read and written async: wait until two reads 100 ms apart agree; a Paste is refused in the view, R895)
      await page.waitForTimeout(150);
      if (kind !== "paste") clip = await page.evaluate(() => navigator.clipboard.readText());
    }
    const now = await snap(page);
    const found: [string, string | undefined][] = [["s1", s1(errs, now)]];
    if (kind === "enter") found.push(["s2", unitEnterProblem(prev, now)]);
    if (kind === "bksp") {
      found.push(["b1", unitDeadPress(prev, now)], ["b2", sweepDigitsDropped(prev, now)], ["b5", separatorLeft(prev, now)], ["b7", strayLeft(prev, now)]);
      if (beforeLast && (lastKind === "type" || lastKind === "template")) found.push(["b6u", unitWalkProblem(beforeLast, prev, now)]);
    }
    if (kind === "paste") found.push(["s3", pasteGlued(prev.value, now.value, clip)]);
    if (kind !== "enter" && nDigits(now.value) <= nDigits(prev.value)) found.push(["b3", gluedDigits(prev.value, now.value)]);
    if (cell?.unit !== undefined || cell?.prefix !== undefined) found.push(["c3", unitLandProblem(prev, now, cell)]);
    if (name === "select" || name === "deselect") found.push(["c4", unitStillProblem(prev, now, name)]);
    for (const [c] of found) if (c.startsWith("c")) ask(c);
    for (const [check, why] of found) if (why !== undefined) {
      const h = hit(check, index, why, prev, now);
      if (h) return h;
    }
    [beforeLast, lastKind, prev] = [prev, kind, now];
    return null;
  };

  for (const [i, p] of seq.presses.entries()) {
    const h = await one(p, i);
    if (h) return h;
  }
  const v1 = await unitV1(x, prev, seq.comma === true);
  ask(v1.skip === undefined ? "v1" : "v1 not read");
  if (v1.skip !== undefined) ask(`v1 not read: ${v1.skip}`);
  if (v1.problem !== undefined) {
    const h = hit("v1", seq.presses.length, v1.problem, prev, prev);
    if (h) return h;
  }
  // b4: ⌫ what is armed or a bare ÷ (the slot is held: ◀ ▶ refused), ▶ to the line's end, then ⌫ until the line is a fresh open's
  const bksp: Press = { key: "bksp", layer: "primary" };
  const end = seq.presses.length;
  for (let k = 0; k < 3 && prev.caret.held; k++) {
    const h = await one(bksp, end);
    if (h) return h;
  }
  for (let k = 0; k < prev.last + 3 && prev.pos !== prev.last; k++) prev = await key1(page, "right");
  lastKind = undefined;
  const start = prev;
  let n = 0;
  while (!unitDrained(prev) && n < drainLimit(start.last)) {
    n++;
    const h = await one(bksp, end);
    if (h) return h;
  }
  const why = unitDrained(start) ? undefined : drainProblem(n, start.last, unitDrained(prev));
  return why === undefined ? null : hit("b4", end, why, start, prev);
}

/** v1 on the unit line (R954): when the line holds no unit (unitChecks.ts unitV1Line), its LaTeX read on its own (independent.ts) against
 *  the view's request as Enter there sends it (UnitView.request, its Giac text; it reads no slot here), in RAD and DEG; else why not. */
async function unitV1(x: UnitCtx, now: UnitSnap, comma: boolean): Promise<{ skip?: string; problem?: string }> {
  const line = unitV1Line(now);
  if ("skip" in line) return line;
  if (!x.values) return { skip: "no Giac of the test's own" };
  const sent = await x.page.evaluate(() => {
    const u = window.n62.unitView;
    if (!u) return { refused: "the view is closed" };
    try {
      const r = u.view.request();
      return r.slots.length > 0 || (r.consts?.length ?? 0) > 0 || r.end ? { refused: "the request holds a unit" } : { giac: r.formula };
    } catch (e) {
      return { refused: `the view refuses the line (${String(e)})` };
    }
  });
  if (sent.giac === undefined) return { skip: sent.refused ?? "no request" };
  const o = lineValue(x.values, asciiOf(line.latex), { giac: sent.giac }, line.latex, comma);
  return "skip" in o ? { skip: o.skip.replace(/: .*$/, "") } : "problem" in o ? { problem: o.problem } : {};
}
