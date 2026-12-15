// SPDX-License-Identifier: GPL-3.0-or-later
// R959: the entry sweep's hook on the unit view's formula line (dev only: units/open.ts puts it on window.n62.unitView under
// import.meta.env.DEV, so no byte of it is in a build). The field is read-only and its caret is a mark the view draws
// (view.ts CARET, `\class{pas-caret}`), not MathLive's, so the sweep (test/entrysweep/unitRun.ts) reads the line and the caret
// here: the line as the user sees it without the caret mark and the active slot's highlight, the caret as the view holds it
// (its slot, the numerator or the denominator, and the factors before it), and a reset that empties every slot, so the view
// keeps nothing for the line and the next open of an empty Home line is a fresh one. Only the view's public reads.
import type { UnitView } from "./view.ts";

/** One box of the line: a slot's numerator, or its denominator once a ÷ is pressed (empty: a ÷ with nothing after it yet).
 *  `toks` names its factors in order (`√` for a root, the prefix, the unit id, `^n` for a power other than 1). */
export interface UnitLineBox {
  slot: string;
  side: "num" | "den";
  toks: string[];
}
/** The caret as the view holds it: the active slot, its side, `i` factors from the side's start; `box` its index in `boxes`;
 *  `pos` and `last` count the caret places of the line in reading order (each box has its factors + 1, one after the other), so ◀
 *  and ▶ move `pos` by one. `armed`: the presses armed at the caret (a prefix id, `√`); `held`: the active slot cannot be left
 *  (something armed, a ÷ with nothing after it, letters that are no unit), so ◀ ▶ are refused by design. */
export interface UnitLineCaret {
  slot: string;
  side: "num" | "den";
  i: number;
  box: number;
  pos: number;
  last: number;
  armed: string[];
  held: boolean;
  boxes: UnitLineBox[];
}
export interface UnitLineHook {
  /** The line's LaTeX as drawn, without the caret mark and the active slot's highlight; an empty slot is `\placeholder{}`. */
  line(): string;
  caret(): UnitLineCaret;
  /** Every slot empty, the end slot off, the first slot active, nothing shown: the view keeps nothing for its line on close. */
  reset(): void;
}

interface Factor {
  prefix?: string;
  unit: string;
  exp: number;
  root: boolean;
}
/** The model's state (slot.ts snapshot: numerator, denominator, side, caret, armed presses, letter run). */
type State = [Factor[], Factor[] | null | undefined, "num" | "den", number, { kind: string; id?: string }[], unknown];

const tok = (f: Factor): string => `${f.root ? "√" : ""}${f.prefix ?? ""}${f.unit}${f.exp !== 1 ? `^${f.exp}` : ""}`;

/** The view's line as the sweep reads it. */
export function unitLineOf(view: UnitView): UnitLineHook {
  const state = (id: string): State | undefined => view.model(id)?.snapshot() as State | undefined;
  return {
    line: () => {
      let latex = view.fieldLatex;
      for (const id of view.ids) {
        const m = view.model(id);
        if (m) latex = latex.replace(`\\placeholder[${id}]{}`, () => (m.empty ? "\\placeholder{}" : m.latex));
      }
      return latex;
    },
    caret: () => {
      const boxes: UnitLineBox[] = [];
      let box = -1;
      let pos = 0;
      let n = 0;
      const active = view.activeId;
      const m = view.model(active);
      const at = m?.caret ?? { side: "num" as const, i: 0 };
      for (const id of view.ids) {
        const s = state(id);
        if (!s) continue;
        for (const [side, list] of [["num", s[0]], ["den", s[1]]] as const) {
          if (!list) continue;
          if (id === active && side === at.side) {
            box = boxes.length;
            pos = n + at.i;
          }
          boxes.push({ slot: id, side, toks: list.map(tok) });
          n += list.length + 1;
        }
      }
      const armed = (state(active)?.[4] ?? []).map((p) => (p.kind === "prefix" ? (p.id ?? "") : "√"));
      const held = armed.length > 0 || m?.typing === true || m?.check().ok === false;
      return { slot: active, side: at.side, i: at.i, box, pos, last: n - 1, armed, held, boxes };
    },
    reset: () => {
      if (view.checking && view.canCheck) view.setChecking(false);
      const empty: State = [[], null, "num", 0, [], null];
      for (const id of view.ids) view.model(id)?.restore(empty);
      view.shown = { kind: "none" };
      view.active = 0;
      view.start();
    },
  };
}
