// SPDX-License-Identifier: GPL-3.0-or-later
// R1009: the units of a formula's boxes carried over to the formula as it is now (docs/05 3.7). The two formulas are read as
// tokens, each box as one token with its quantity (a number with its digits, a chip, a name), and aligned as a text diff: a
// number that stayed keeps its unit wherever it moved, a changed one keeps it, a new one gets an empty box and a removed one
// takes its unit with it. Never by position alone. Loaded with the unit view; the entry's LaTeX, so it lives beside
// unitFormula.ts (P20: no text reading under units/).
import type { ChipTable } from "./chips.ts";
import { END, slotFormula, type SlotFormula } from "./unitFormula.ts";
import type { Boxes } from "../units/kept.ts";
import type { UnitSlot } from "../units/types.ts";

/** The slots' ids left to right as the formula draws them (a name's box in its place, not after the numbers'). */
export const drawnOrder = (f: SlotFormula): string[] => {
  const at = (id: string): number => f.latex.indexOf(`\\placeholder[${id}]`);
  return [...f.slots].sort((a, b) => at(a) - at(b));
};

/** A box: its prompt id, what it follows (a number, a chip, a name) and the number's digits. */
interface Box {
  id: string;
  kind: string;
  text: string;
}
type Token = string | Box;

const TOKEN = /\\placeholder\[(u\d+|end)\]\{\}|\\[A-Za-z]+|\\.|(?:\d|\.|\{,\})+|\S/g;

/** The formula's tokens; each box takes the number right before it into itself, and the end slot is left out. */
function tokens(f: SlotFormula): Token[] {
  const out: Token[] = [];
  const names = f.names ?? [];
  const numbers = f.slots.length - names.length;
  for (const m of f.latex.matchAll(TOKEN)) {
    const id = m[1];
    if (id === undefined) {
      out.push(m[0]);
      continue;
    }
    if (id === END) continue;
    const name = names[Number(id.slice(1)) - numbers - 1];
    const chip = f.chips?.[id];
    const last = out[out.length - 1];
    const digits = name === undefined && typeof last === "string" && /^[\d.{]/.test(last) ? (out.pop() as string) : "";
    out.push({ id, kind: name !== undefined ? `name:${name}` : (chip ?? "number"), text: digits });
  }
  return out;
}

/** The cost of `b` standing where `a` stood: none when they are the same, a changed number a little more than a changed
 *  sign (yet less than one removed and one added), and never a box for another kind of quantity. */
function cost(a: Token, b: Token): number {
  if (typeof a === "string" || typeof b === "string") return a === b ? 0 : typeof a === typeof b ? 1 : Infinity;
  return a.kind !== b.kind ? Infinity : a.text === b.text ? 0 : 1.5;
}

/** The old box ids by the new ones: the cheapest alignment of the two token lists (each token added or removed costs 1);
 *  where two cost the same, the earlier quantity keeps the box and the later one is the new one. */
function align(a: readonly Token[], b: readonly Token[]): Map<string, string> {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  const at = (i: number, j: number): number => (d[i] as number[])[j] as number;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) (d[i] as number[])[j] = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost(a[i - 1] as Token, b[j - 1] as Token));
  const out = new Map<string, string>();
  for (let i = a.length, j = b.length; i > 0 && j > 0; ) {
    if (at(i, j) === at(i, j - 1) + 1) j--;
    else if (at(i, j) === at(i - 1, j) + 1) i--;
    else {
      const x = a[--i] as Token;
      const y = b[--j] as Token;
      if (typeof x !== "string" && typeof y !== "string") out.set(y.id, x.id);
    }
  }
  return out;
}

/** The kept units by the ids of `now`, the formula of `line` with its end slot: as they were for the same text, else mapped
 *  by the alignment (none for or from an empty line, whose 1 is nobody's number). */
export function mapBoxes(kept: Boxes | undefined, line: string, now: SlotFormula, chips: ChipTable): Readonly<Record<string, UnitSlot>> | undefined {
  if (!kept || kept.latex === line) return kept?.slots;
  if (!kept.latex.trim() || !line.trim()) return undefined;
  const map = align(tokens(slotFormula(kept.latex, true, chips)), tokens(now));
  const out: Record<string, UnitSlot> = {};
  for (const [id, old] of map) {
    const slot = kept.slots[old];
    if (slot) out[id] = slot;
  }
  if (kept.slots[END]) out[END] = kept.slots[END];
  return out;
}
