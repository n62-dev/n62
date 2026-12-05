// SPDX-License-Identifier: GPL-3.0-or-later
// G387: the notes of a formula result (units/formulaNotes.ts). A module of its own, as sumWords.ts, so that the unit view's
// chunks carry them only once R346 shows a formula result (size-check.ts). English only so far; {names} is filled in.
export const FORMULA_WORDS = {
  /** The free letters with no slot: each a pure number. */
  free: "{names} has no unit: a pure number",
  frees: "{names} have no unit: pure numbers",
  /** The constants with a σ in a formula: σ needs values. */
  constSigma: "{names}'s σ needs values",
  constSigmas: "The σ of {names} needs values",
} as const;
