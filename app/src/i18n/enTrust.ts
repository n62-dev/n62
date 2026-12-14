// SPDX-License-Identifier: GPL-3.0-or-later
// R372: the words of Settings › Help and about › Testing ("trust.page", R1018: one paragraph), and of tests/golden/README.md's
// generated block (the other keys; tools/trust/wording.mts reads this table). No node import: the page loads it with its own chunk
// (views/trustText.ts). {name} is a count the generated facts fill in (tools/trust/facts.mts); no number is written here. A label in
// backticks is markdown for that block. English only so far.
export const enTrust = {
  "trust.page": "Each change to the engine, the parser or the units re-runs {answers} recorded answers; {computed} of their expected values are computed independently of Giac, and {open} cases are still open. Fixes we find in Giac go to its author. The details are in the source code, in tests/golden/README.md.",
  "trust.golden": "{answers} recorded answers, {open} of them open cases. {computed} expected values are computed independently of Giac ({mpmath} by mpmath, {exact} by exact arithmetic); {crossChecked} more are hand-derived or reference values cross-checked by machine; the other {handOrGuard} are hand-derived expected results or behaviour guards.",
  "trust.patches": "{total} Giac patches. {sent} sent to the author: he wrote that {reported} should be integrated and applied {applied} in his {authorDate} source, with differences being resolved; {waiting} more wait for his answer; {notSent} not sent.",
  "trust.gate": "When the engine, the parser or the units change, the golden gate re-runs the answers; when a golden file changes, the oracle recomputes the expected values.",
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
