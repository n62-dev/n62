// SPDX-License-Identifier: GPL-3.0-or-later
// The ≈ template (Shift + Enter, special approxLine, R576): the one copy. The key's action (field.ts), the RPN stack (rpnCompose.ts)
// and the round-trip test (input/roundtrip.test.ts) read it. Its own module: the start chunk (keyboard/keyboard.ts) does not hold it.

/** approx(#0): #0 takes a selection, else a box. */
export const APPROX_TEMPLATE = "\\operatorname{approx}\\left(#0\\right)";
