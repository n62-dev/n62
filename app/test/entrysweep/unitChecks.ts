// SPDX-License-Identifier: GPL-3.0-or-later
// R959: the checks of the unit view's formula line, where they differ from the entry line's (checks.ts, caret.ts). The line and its
// caret come from the view's dev hook (src/units/lineHook.ts): boxes are a slot's numerator and denominator, tokens its factors, and
// the caret's place counts as ◀ ▶ walk it (docs/archive/r9-unit-pad.md section 2; R806, R808: ⌫ removes the factor left of the
// caret, its prefix and power with it, or what is armed; ÷ opens the denominator; a power key acts on the factor before the caret).
// Plain functions of the line before and after a press, as checks.ts's; README.md lists them.
import type { Snap } from "./checks.ts";

/** The caret as the hook reads it (src/units/lineHook.ts UnitLineCaret; plain data, so the test imports nothing from src/). */
export interface UnitCaret {
  slot: string;
  side: "num" | "den";
  i: number;
  box: number;
  pos: number;
  last: number;
  armed: string[];
  held: boolean;
  boxes: { slot: string; side: "num" | "den"; toks: string[] }[];
}
export interface UnitSnap extends Snap {
  caret: UnitCaret;
  rows: number;
}

const boxesOf = (s: UnitSnap): string => JSON.stringify(s.caret.boxes);

/** s1 on the unit line: the caret stands in a box of the line, inside its factors. */
export function unitCaretProblem(s: UnitSnap): string | undefined {
  const c = s.caret;
  const box = c.boxes[c.box];
  if (!box) return `the caret is in no box of the line (slot ${c.slot}, ${c.side})`;
  return c.i < 0 || c.i > box.toks.length ? `the caret ${c.i} is outside its box ${box.toks.join(" ") || "(empty)"}` : undefined;
}

/** s2 on the unit line: Enter goes to the next slot or asks for the result, one Home row at most (a later result takes the visit's
 *  row's place), and changes no slot. */
export function unitEnterProblem(prev: UnitSnap, now: UnitSnap): string | undefined {
  const added = now.rows - prev.rows;
  if (added > 1) return `${added} rows for one Enter`;
  return boxesOf(now) === boxesOf(prev) && now.caret.armed.join() === prev.caret.armed.join() ? undefined : `Enter changed the slots: ${now.value}`;
}

/** b1 on the unit line: a ⌫ that changes nothing had nothing to remove: nothing armed and no factor before the caret (the start of a
 *  box: an empty slot's ⌫ goes to the slot before, a denominator's start with units and a numerator's start before factors refuse,
 *  R808). */
export function unitDeadPress(prev: UnitSnap, now: UnitSnap): string | undefined {
  if (now.value !== prev.value || now.caret.armed.join() !== prev.caret.armed.join()) return undefined;
  if (prev.caret.armed.length > 0) return `⌫ left ${prev.caret.armed.join(" ")} armed`;
  return prev.caret.i > 0 ? `⌫ did nothing with ${prev.caret.boxes[prev.caret.box]?.toks[prev.caret.i - 1]} before the caret` : undefined;
}

/** c3 on the unit line: a unit cell puts its unit at the caret, in the caret's box (with the prefix and √ armed there), and the caret
 *  after it; no other box changes and nothing stays armed. A prefix cell arms its prefix (the same one armed: disarms it), and
 *  no box nor the caret changes. `cell`: what the pressed cell puts (gen.ts UnitKeyOf). */
export function unitLandProblem(prev: UnitSnap, now: UnitSnap, cell: { unit?: string; prefix?: string }): string | undefined {
  const [p, n] = [prev.caret, now.caret];
  if (cell.prefix !== undefined) {
    const was = p.armed.filter((a) => a !== "√");
    const want = was.includes(cell.prefix) ? p.armed.filter((a) => a !== cell.prefix) : [...p.armed.filter((a) => a === "√"), cell.prefix];
    if (boxesOf(now) !== boxesOf(prev) || n.pos !== p.pos) return `the prefix ${cell.prefix} changed the slots or moved the caret: ${now.value}`;
    return [...n.armed].sort().join() === [...want].sort().join() ? undefined : `the prefix ${cell.prefix} left ${n.armed.join(" ") || "nothing"} armed, not ${want.join(" ") || "nothing"}`;
  }
  if (cell.unit === undefined) return undefined;
  const pre = p.armed.filter((a) => a !== "√").at(-1) ?? "";
  const tok = `${p.armed.includes("√") ? "√" : ""}${pre}${cell.unit}`;
  const want = p.boxes.map((b, k) => (k === p.box ? { ...b, toks: [...b.toks.slice(0, p.i), tok, ...b.toks.slice(p.i)] } : b));
  if (JSON.stringify(n.boxes) !== JSON.stringify(want)) return `${tok} did not land at the caret (box ${p.box}, ${p.i}): ${n.boxes.map((b) => b.toks.join("·") || "□").join(" | ")}`;
  if (n.box !== p.box || n.i !== p.i + 1) return `the caret is at box ${n.box}, ${n.i} after ${tok}, not right after it (box ${p.box}, ${p.i + 1})`;
  return n.armed.length > 0 ? `${n.armed.join(" ")} still armed after ${tok}` : undefined;
}

/** c4 on the unit line: the view has no selection (Select and Deselect are no cells there: dead presses), so they change neither the
 *  line nor the caret. */
export function unitStillProblem(prev: UnitSnap, now: UnitSnap, key: string): string | undefined {
  return now.value === prev.value && now.caret.pos === prev.caret.pos && boxesOf(now) === boxesOf(prev) ? undefined : `${key} changed the line or moved the caret: ${now.value} at ${now.caret.pos}`;
}

/** b6 on the unit line (its G2 walk, R808): one ⌫ right after a key that put something on the line (a unit, a prefix or √ armed, a ÷)
 *  takes it back; asked when nothing was armed before the key (a unit then takes the armed prefix with it, and ⌫ removes the factor
 *  whole, prefix and all, R808). */
export const unitWalkAsked = (beforeKey: UnitSnap, afterKey: UnitSnap): boolean =>
  beforeKey.caret.armed.length === 0 && (afterKey.value !== beforeKey.value || afterKey.caret.armed.length > 0);
export function unitWalkProblem(beforeKey: UnitSnap, afterKey: UnitSnap, now: UnitSnap): string | undefined {
  if (!unitWalkAsked(beforeKey, afterKey)) return undefined;
  return now.value === beforeKey.value && now.caret.armed.length === 0 ? undefined : `⌫ after the key left ${now.value}, not ${beforeKey.value}`;
}

/** b4 on the unit line: the line as a fresh open draws it (every slot empty, no ÷, nothing armed). */
export const unitDrained = (s: UnitSnap): boolean => s.caret.armed.length === 0 && s.caret.boxes.every((b) => b.side === "num" && b.toks.length === 0);

/** v1 on the unit line (R954's, README.md): the line is read only when it holds no unit (no slot or end slot has a factor, no ÷, nothing
 *  armed, no constant); its empty slots dropped as the view's request drops them (an empty slot means no unit, `\to□` the end slot
 *  left empty). Else why it is not read. */
export function unitV1Line(s: UnitSnap): { latex: string } | { skip: string } {
  const c = s.caret;
  if (c.boxes.some((b) => b.toks.length > 0)) return { skip: "a unit on the line" };
  if (c.boxes.some((b) => b.side === "den")) return { skip: "a ÷ in a slot" };
  if (c.armed.length > 0) return { skip: "something armed" };
  if (/\\const(?![A-Za-z])/.test(s.value)) return { skip: "a constant on the line" };
  return { latex: s.value.replaceAll("\\to\\placeholder{}", "").replaceAll("\\placeholder{}", "") };
}
