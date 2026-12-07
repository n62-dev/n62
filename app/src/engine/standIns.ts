// SPDX-License-Identifier: GPL-3.0-or-later
// G311: the parser's names for letters (input/parseTables.ts re-exports them for the parser, input/ -> engine/ being the
// allowed direction): the library reader (library.ts) takes the stand-ins among them as the user's names. R260f1: the
// Greek names in Unicode's order. G393: the kept-for-good data of the name registry's built-in pairs (nameRegistry.ts,
// whose isStandIn and, in nameRegistryStart.ts, typedName read them). No imports; the start chunk holds it through render/home.ts, so the
// parser's map of commands to these names (GREEK) is input/parseTables.ts's, read off GREEK_NAMES in the parser's chunk.

/** The Greek variable names as Giac prints them (the values of input/parseTables.ts GREEK), in Unicode's order (R260):
 *  the small letters (α U+03B1 … ω), then the capitals (Α U+0391 … Ω), `-` for a letter that is no variable (ο, π, ς,
 *  Latin look-alikes, …; R725: υ, Ξ and Π are names for the Chars sheet, Π as `Pi_` since Giac's `Pi` is π): a name's place gives its letter. */
export const GREEK_NAMES: readonly string[] = ("alpha beta_ gamma_ delta epsilon_ zeta eta theta iota kappa lambda mu nu xi - - rho - sigma tau upsilon phi chi psi omega " +
  "- - Gamma_ Delta - - - Theta - - Lambda - - Xi - Pi_ - - Sigma - - Phi_ - Psi_ Omega").split(" ");

/**
 * R67 (decisions R58b): a typed letter is always a name. Giac reads `e` as exp(1) and `i` as √−1 (`e:=3` is refused,
 * `sum(i^2,i,1,3)` an error), so the letters e and i go in as the stand-ins `e_` and `i_`, drawn as the letters again
 * (render/tidy.ts). The constants come from the eˣ key (\exponentialE) and Shift + 2 (\imaginaryI).
 */
export const LETTER_NAMES: Readonly<Record<string, string>> = { e: "e_", i: "i_" };
