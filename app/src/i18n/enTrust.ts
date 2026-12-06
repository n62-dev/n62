// SPDX-License-Identifier: GPL-3.0-or-later
// R372: the words of Settings › Help and about › Why trust it, and of README.md's generated section (tools/trust/wording.mts
// reads this table too, so the two say the same). No node import: the page loads it with its own chunk (views/trustText.ts).
// {name} is a count the generated facts fill in (tools/trust/facts.mts); no number is written here. A label in backticks is
// markdown for the README; the page drops the backticks. English only so far.
export const enTrust = {
  "golden": "{answers} recorded answers, {open} of them open cases. {computed} expected values are computed independently of Giac ({mpmath} by mpmath, {exact} by exact arithmetic); {crossChecked} more are hand-derived or reference values cross-checked by machine; the other {handOrGuard} are hand-derived expected results or behaviour guards.",
  "patches": "{total} Giac patches. {sent} sent to the author: he wrote that {reported} should be integrated and applied {applied} in his {authorDate} source, with differences being resolved; {waiting} more wait for his answer; {notSent} not sent.",
  "gate": "When the engine, the parser or the units change, the golden gate re-runs the answers; when a golden file changes, the oracle recomputes the expected values.",
  "traps": "Where a plain double goes wrong",
  "n62": "N62",
  "refused": "refused",
  "true": "True value",
  "double": "A plain double",
  "note": "The lines headed A plain double are what an ordinary IEEE double returns. For trap 1 its sign depends on the order the expression is evaluated in. Trap 2 is in RAD.",
  /** README's table: its four column heads and the caption under it (shown in italics there). */
  "col.trap": "Trap",
  "col.n62": "N62",
  "col.true": "True value",
  "col.double": "Ordinary IEEE double",
  "caption": "The sign of the first double depends on the order the expression is evaluated in; the other doubles are what a plain IEEE double returns.",
  "trap.trust-rump-12.label": "Rump's expression at (77617, 33096)",
  "trap.trust-rump-12.double": "about ±1.18E21; the sign depends on evaluation order",
  "trap.trust-cos-12.label": "`1-cos(10⁻⁸)` (RAD)",
  "trap.trust-cos-12.double": "0",
  "trap.trust-limit-12.label": "`(1+10⁻¹⁶)^(10¹⁶)`",
  "trap.trust-limit-12.double": "1",
  "trap.trust-ramanujan-30.label": "`e^(π√163)` at 30 digits",
  "trap.trust-ramanujan-30.double": "2.6253741264076826E17",
  "trap.g39-int-1/x-pv.label": "`∫ 1/x dx` from -1 to 1",
  /** The one true value that is a word, not a number from a golden note. */
  "trap.g39-int-1/x-pv.truth": "diverges",
  "trap.g39-int-1/x-pv.double": "n/a",
} as const;

export type TrustKey = keyof typeof enTrust;
