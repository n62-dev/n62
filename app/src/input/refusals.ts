// SPDX-License-Identifier: GPL-3.0-or-later
// What the parser's (parse.ts) refusals are made of: the operators' signs as the line draws them, and what an exponent may
// hold (R1099).
import { parseError } from "../i18n/enParser.ts";
import type { Json } from "./emit.ts";
import { CARET, LOGIC, PERMILLE, type Tok } from "./tokenize.ts";

/** R575: an operator as the line draws it, keyed by its token's value (a value missing after it, or before it). */
export const SIGN: Readonly<Record<string, string>> = { "+": "+", "-": "−", "*": "×", "/": "/", "^": "^", [CARET]: "^", times: "×", div: "÷", cdot: "·" };
/** R702: the infix and postfix commands that need a value before them, as their keys draw them (none is a name the user typed). */
export const NEEDS_LEFT: Readonly<Record<string, string>> = { [`${LOGIC}and`]: "AND", [`${LOGIC}or`]: "OR", [`${LOGIC}xor`]: "XOR", measuredangle: "∡", bmod: "mod", degree: "°", circ: "°", "%": "%", [PERMILLE]: "‰" };
export const signOf = (t: Tok | undefined): string | undefined => (t && (t.t === "ch" || t.t === "cmd") && Object.hasOwn(SIGN, t.v) ? SIGN[t.v] : undefined);

const RELATION_SIGNS: Readonly<Record<string, string>> = { Equal: "=", Less: "<", Greater: ">", NotEqual: "≠", LessEqual: "≤", GreaterEqual: "≥" };

/**
 * R1099 (F674): the exponent `e` as read, or the refusal naming its relation and the key that leaves the exponent. Its
 * three readers (`^`, the one-line caret, a function's power) read the full grammar, so x^{2=4} was taken and Solve read
 * −x^{2=−4} as x² = x⁻⁴. A relation at its top level is refused; one inside brackets, a call, a cases template or a Σ is
 * that construct's own. `==` is a test, a value (R18).
 */
export function exponent(e: Json): Json {
  const head = Array.isArray(e) ? e[0] : undefined;
  if (typeof head === "string" && Object.hasOwn(RELATION_SIGNS, head)) throw parseError("parse.relationInExponent", { sign: RELATION_SIGNS[head] as string });
  return e;
}
