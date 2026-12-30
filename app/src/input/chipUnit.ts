// SPDX-License-Identifier: GPL-3.0-or-later
// R61: the check of a result chip's unit (units/chip.ts quantityChip makes it); R63's of a unit row's slots, and the
// unit's label. The loader keeps a stored unit as it reads it (chips.ts validChips, at start); this check runs where
// the unit is used, off the start chunk (R91's pin): do not import this file from code loaded at start. Pure; only erasable TypeScript.
import type { SigmaChip, SigmaFacts, UncWhy, UnitSlot } from "../units/types.ts";
import { chipKeysIn, type Chip, type ChipTable, type ChipUnit } from "./chips.ts";
import { ratioPower } from "./ratioChip.ts";
import { unitTextLatex } from "../units/symbol.ts";

/** A stored text of this form (a non-string never passes). */
const str = (x: unknown, re: RegExp): x is string => typeof x === "string" && re.test(x);
const ID = /^[^\s{}\\]{1,32}$/;

/** R61: a chip's unit when it has its shape (text ≤ 40 characters, a dimension key, R521f1: `m1/2` too, a slot of 1 to 16 Find ids with an
 *  optional prefix id and power), else undefined: a stored table keeps the unit unchecked (chips.ts validChips, so the
 *  check is not in the start chunk), and a bad one is dropped here, never thrown. Each field read is checked. */
export function chipUnit(c: Chip | undefined): ChipUnit | undefined {
  const { text, dim, slot, uncWhy } = (c?.unit ?? {}) as Partial<Record<keyof ChipUnit, unknown>>;
  if (!str(text, /^[^]{1,40}$/) || !str(dim, /^(?=.{1,64}$)(?:[A-Za-z]+-?\d+(?:\/\d+)?)+$/)) return undefined;
  const s = validSlot(slot);
  return s && { text, dim, slot: s, ...(str(uncWhy, /^(?:order2|singular|jump)$/) ? { uncWhy: uncWhy as UncWhy } : {}) };
}

/** R63: the slot the unit view starts a result chip's slot with: its checked unit's (chipUnit), or G782f1's one ratio
 *  unit (ratioChip.ts ratioPower; dimension key "", which chipUnit refuses), so its factor is kept, and G369 drops the
 *  ratio beside another unit (0.42 % × 200 m is 0.84 m); else undefined (a rev chip's slot starts empty, as before). */
export const chipSlot = (c: Chip | undefined): UnitSlot | undefined =>
  chipUnit(c)?.slot ?? (ratioPower(c) ? c!.unit!.slot : undefined); // (ratioSlotPower checked each field the slot model reads)

/** R271: a result chip read as σ after ± (UnitsInfo.sigmas), as the unit view's request takes it: the value's slot,
 *  the chip's checked unit, and the facts it was shown with (an exact chip limits nothing). */
export function sigmaChipOf(c: Chip | undefined, slot: number | null): SigmaChip {
  const unit = chipUnit(c);
  return { slot, ...(unit ? { unit: unit.slot } : {}), reliableDigits: c && !c.exact ? (c.reliableDigits ?? null) : null, ...(c?.warn ? { warn: c.warn } : {}) };
}

/** R271f1: the σ facts (Chip.uncFacts, as stored: build.ts sigmaFacts checks them) of the result chips `latex` holds
 *  that carry a σ: a unit result whose σ came from a result chip. As a value in the unit view, the chip's σ keeps that
 *  limit (UnitRequest.uncChips). */
export const uncChipsIn = (latex: string, chips: ChipTable): SigmaFacts[] =>
  [...chipKeysIn(latex)].flatMap((k) => (chips[k]?.unc !== undefined && chips[k]!.uncFacts ? [chips[k]!.uncFacts!] : []));

/** A stored slot (a chip's unit, R61; a unit row's slots, R63) when it has its shape: 1 to 16 tokens, each a unit id
 *  with an optional prefix id and power, `per` an integer within them; else undefined. Only the fields read are copied;
 *  the slot model checks the ids against Find. */
export function validSlot(x: unknown): UnitSlot | undefined {
  const { tokens: t, per } = (x && typeof x === "object" ? x : {}) as Partial<Record<"tokens" | "per", unknown>>;
  if (!Array.isArray(t) || t.length === 0 || t.length > 16) return undefined;
  if (per !== undefined && !(typeof per === "number" && Number.isInteger(per) && per >= 0 && per <= t.length)) return undefined;
  const tokens: UnitSlot["tokens"] = [];
  for (const y of t as unknown[]) {
    const { unit, prefix, power } = (y && typeof y === "object" ? y : {}) as Record<string, unknown>;
    if (!str(unit, ID) || (prefix !== undefined && !str(prefix, /^[^\s{}\\]{1,8}$/)) || (power !== undefined && !str(power, /^-?\d{1,8}(?:\/\d{1,8})?$/))) return undefined;
    tokens.push({ ...(prefix !== undefined ? { prefix } : {}), unit, ...(power !== undefined ? { power } : {}) });
  }
  return { tokens, ...(per !== undefined ? { per } : {}) };
}

/** R63: a unit row's stored slots by prompt id (`u2`, `end`), the well-formed ones; undefined when none is. */
export function validSlots(x: unknown): Record<string, UnitSlot> | undefined {
  if (!x || typeof x !== "object") return undefined;
  const out: Record<string, UnitSlot> = {};
  for (const [id, y] of Object.entries(x as Record<string, unknown>)) {
    const s = /^(?:u\d{1,3}|end)$/.test(id) ? validSlot(y) : undefined;
    if (s) out[id] = s;
  }
  return Object.keys(out).length ? out : undefined;
}

/** unitLatex's opening: the group after it holds the unit's text (R1060: input/unitCarry.ts bareChips takes both off). */
export const UNIT_OPEN = "\\htmlStyle{color:var(--muted);font-size:smaller}";

/** R63: a unit set apart after a number (r17 section 2): smaller, muted and upright, so a chip and a unit row read it as
 *  a label, never as a factor. Text mode, so any symbol (µ, Ω, °, ², ·) is drawn as it is; its LaTeX specials escaped.
 *  R583: a symbol is drawn as the symbol (units/symbol.ts): `s_ton` as ton, `gal_US` as gal with US lowered. */
export function unitLatex(text: string): string {
  return `${UNIT_OPEN}{\\,${textLatex(text)}}`;
}

/** unitLatex's text alone, in the line's own colour and size (R348: a verdict's words with its units). */
export function textLatex(text: string): string {
  return `\\text{${unitTextLatex(text.replace(/[\\^~]/g, ""), (r) => r.replace(/[#$%&_{}]/g, (c) => `\\${c}`))}}`;
}
