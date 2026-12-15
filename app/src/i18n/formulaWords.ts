// SPDX-License-Identifier: GPL-3.0-or-later
// G387: the notes of a formula result (units/formulaNotes.ts). A module of its own, as sumWords.ts, so that the unit view's
// chunks carry them only once R346 shows a formula result (size-check.ts). English only so far; {names} is filled in.
// R1005: a name whose slot is left empty is a pure number with no note (the result's unit shows it).
export const FORMULA_WORDS = {
  /** The constants with a σ in a formula: σ needs values. */
  constSigma: "{names}'s σ needs values",
  constSigmas: "The σ of {names} needs values",
} as const;
