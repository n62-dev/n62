// SPDX-License-Identifier: GPL-3.0-or-later
// R954: the entry sweep's value sequences (README.md, v1 v2 p1). Two kinds, alternating, from one seed:
//   v   R953's random presses (gen.ts generate) with more digits and fewer templates, so more lines end readable; the runner fills
//       the boxes left empty with digits and presses Enter (valueRun.ts);
//   p1  a row made by Enter (ROWS), a line with the caret in one place (CONTEXTS), then a pick that puts the row on the line
//       (`pick:input` the input lit and Enter, `pick:result` the result tapped twice, `pick:copy` Copy then Paste of the row).
// A p1 sequence's `frame` is the line it builds with `#` at the caret, in the app's Giac (`pasdeg` for the angle, R64): what the
// line must be worth once the row's value goes in there as one bracketed term (R937; decisions.md "Pick and Paste as one term").
import { lcg } from "../../../tools/probes/sweep/gen.ts";
import { CLIPS, generate, keysOf, pressOf, type KeyOf, type Sequence, type Weights } from "./gen.ts";

/** A pick press: its key is `pick:<action>` (valueRun.ts pickOn). */
export const PICK = "pick:";
export const PICKS = ["input", "result", "copy"] as const;
export type Pick = (typeof PICKS)[number];

export interface ValueSeq extends Sequence {
  kind: "v" | "p1";
  /** p1: the line with `#` at the caret (Giac text, `pasdeg` for the angle). */
  frame?: string;
}

/** The value sequences' mix: digits first, the templates less often than R953's (each leaves a box to fill), few typed keys (most are
 *  letters, and a name is not read), a Paste more often. */
export const VALUE_WEIGHTS: Weights = [["template", 18], ["digit", 44], ["type", 4], ["move", 12], ["bksp", 8], ["del", 2], ["paste", 8], ["enter", 4]];

/** The rows a p1 sequence picks: a number (bug list 5's 36), a fraction, a sum, a difference, a decimal, a power, a leading minus, a
 *  root, a power typed in its box. Its value is the row's own Giac text's, as the app sent it. */
export const ROWS: readonly string[][] = [
  ["d3", "d6"], ["d1", "frac", "d3"], ["d2", "add", "d3"], ["d2", "sub", "d7"], ["d1", "dot", "d5"], ["d2", "sq"], ["neg", "d4"],
  ["shift+sq", "d2"], ["d2", "pow", "d3"],
];
/** Where the caret stands when the pick comes (textbook entry): the presses, and the line with `#` there. `then`: keys pressed after the
 *  pick (R988: on the empty line a Paste of −4 then x² must be (−4)², never −4²; R988f1: alone in a box below the line too, and a
 *  picked input there); `recall`: an input pick there is a recall and stays as
 *  typed (owner, 2026-12-07), so the context takes a Paste in its place. */
export const CONTEXTS: readonly { name: string; presses: string[]; frame: string; then?: string[]; recall?: true }[] = [
  { name: "empty line", presses: [], frame: "#" },
  { name: "end", presses: ["d5", "mul", "d5"], frame: "5*5*#" },
  { name: "start", presses: ["d5", "mul", "d5", "left", "left", "left"], frame: "#*5*5" },
  { name: "middle", presses: ["d1", "d2", "d3", "d4", "left", "left"], frame: "12*#*34" },
  { name: "after +", presses: ["d2", "add"], frame: "2+#" },
  { name: "empty box", presses: ["sin"], frame: "sin(#*pasdeg)" },
  { name: "exponent", presses: ["d2", "pow"], frame: "2^#" },
  { name: "exponent with text", presses: ["d2", "pow", "d3"], frame: "2^(3*#)" },
  { name: "denominator", presses: ["d1", "frac"], frame: "1/#" },
  { name: "empty line, then x²", presses: [], frame: "(#)^2", then: ["sq"], recall: true },
  { name: "empty line, then ÷ 2", presses: [], frame: "(#)/2", then: ["div", "d2"], recall: true },
  { name: "exponent, then x²", presses: ["d2", "pow"], frame: "2^((#)^2)", then: ["sq"] },
  { name: "denominator, then x²", presses: ["d1", "frac"], frame: "1/((#)^2)", then: ["sq"] },
  { name: "argument, then x²", presses: ["sin"], frame: "sin((#)^2*pasdeg)", then: ["sq"] },
  { name: "numerator, then x² and ÷ 3", presses: ["d2", "add", "frac"], frame: "2+(#)^2/3", then: ["sq", "down", "d3"] },
];

/** `count` value sequences from `seed`, v and p1 in turn (even indices v): the same seed gives the same sequences. The p1 ones take
 *  each context with each pick in turn (context first), the row and the view drawn. */
export function generateValues(seed: number, count: number, keys: KeyOf[] = keysOf()): ValueSeq[] {
  const vs = generate(seed, Math.ceil(count / 2), keys, VALUE_WEIGHTS);
  const r = lcg(seed ^ 0x5bd1e995);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const out: ValueSeq[] = [];
  for (let i = 0; i < count; i++) {
    const id = `${seed}:${i}`;
    if (i % 2 === 0) {
      out.push({ ...(vs[i / 2] as Sequence), id, kind: "v" });
      continue;
    }
    // (every context with every pick in turn: the gate's 45 p1 sequences meet all 43 pairs; the row is drawn)
    const k = (i - 1) / 2;
    const row = pick(ROWS);
    const ctx = CONTEXTS[k % CONTEXTS.length] as (typeof CONTEXTS)[number];
    const turn = PICKS[Math.floor(k / CONTEXTS.length) % PICKS.length] as Pick;
    const action: Pick = turn === "input" && ctx.recall ? "copy" : turn;
    const view = r() < 0.5 ? "home" : "cas";
    const presses = [...row, "enter", ...ctx.presses, `${PICK}${action}`, ...(ctx.then ?? [])].map(pressOf);
    out.push({ id, view, entry: "textbook", presses, clip: pick(CLIPS), kind: "p1", frame: ctx.frame });
  }
  return out;
}
