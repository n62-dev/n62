// SPDX-License-Identifier: GPL-3.0-or-later
// R747: a constant on an app's line (Solve, Function) goes in as its value, never as a `\const` chip: an app stores its
// line as text and parses it without the line's chip table, so a chip there could not be valued (docs/04 3.6). The
// rules are here, loaded with the field (entry/field.ts), so the start chunk holds only the hook that names the line.
import type { ActionBody } from "../keyboard/keyboard.ts";
import { constKey, type ChipTable } from "../input/chips.ts";
import { numText } from "../i18n/enNum.ts";

/** The shell, as far as the line's rules read it (main.ts hands the AppShell over): the open app's view says which line this
 *  is (Symb's expression line, Num's number line); no app: Home and CAS, where chips are welcome. */
export interface Where {
  readonly app: string | null;
  readonly view: string;
  /** R1107: whether the view has the entry line (Plot does not): a paste on the page goes to none that is hidden. */
  readonly showsEntry?: boolean;
  readonly clip?: { say(note: string): void } | undefined;
  /** R922: the open sheet, if any: under it the line takes nothing that follows the focus (entry/hwkeys.ts, entry/field.ts).
   *  R1014 (keyboard/keysMode.ts): whether its level takes letters; the name prompt that does; and F5's way to Units. */
  readonly sheet?: {
    readonly id?: string;
    readonly level?: { readonly filterable: boolean; readonly nameField?: unknown; readonly grid?: unknown; readonly filter?: string; readonly numbered?: number };
  } | null;
  readonly prompt?: unknown;
  closeSheet?(): void;
  readonly goTo?: ((view: "units") => void) | undefined;
}
type Kind = "expr" | "num";
const kindOf = (w: Where | undefined): Kind | undefined => (w?.app ? (w.view === "num" ? "num" : "expr") : undefined);
/** Which line this is: an app's expression line, its number line, or (undefined) Home's and CAS's. */
export const lineKind = kindOf;

/** A chip's macro in a line's LaTeX (`\const{..}`, `\res{..}`, `\ans`). */
export const hasChipLatex = (latex: string): boolean => /\\(?:const|res|ans)(?![A-Za-z])/.test(latex);
/** R367: what a line of `kind` cannot value: a number line (Num) takes Ans (Home's last result, apps/numLine.ts), no other chip. */
const unvalued = (latex: string, kind: Kind): boolean => hasChipLatex(kind === "num" ? latex.replace(/\\ans(?![A-Za-z])/g, "") : latex);

const DECIMAL = /^([+-]?\d+(?:\.\d+)?)(?:[eE]([+-]?\d+))?$/;

/** A constant's value as an app's line takes it, every digit as the chip holds it. On an expression line one term: with an
 *  exponent it is bracketed (`\left(6.6743\times10^{-11}\right)`), as is a signed one (`\left(-2.5\right)`); on a number line (Num) it is the number as the exponent
 *  key types it (`6.6743\emark-11`), which the line reads as a plain number. A value that is no plain decimal (a user key's
 *  own text) goes in as written, bracketed on an expression line. */
export function constValueLatex(value: string, kind: Kind): string {
  const v = value.trim();
  const m = DECIMAL.exec(v);
  if (!m) return kind === "expr" ? `\\left(${v}\\right)` : v;
  const mant = m[1] as string;
  const exp = m[2] === undefined ? undefined : String(Number(m[2]));
  if (exp === undefined || exp === "0") return kind === "expr" && /^[+-]/.test(mant) ? `\\left(${mant}\\right)` : mant; // a sign is no part of a term: x^{-2.5}, never x^-2.5
  return kind === "num" ? `${mant}\\emark${exp}` : `\\left(${mant}\\times10^{${exp}}\\right)`;
}

let told = false;
/** The note, once: a constant went on an app's line as its value. */
function tell(w: Where | undefined): void {
  if (!told) w?.clip?.say(numText("app.constValue"));
  told = true;
}

/** What an app's line takes of `latex`: each `\const{id}{symbol}` as the value `table` holds for it, and nothing else of a
 *  chip's kind (a `\const` the table has no value for, `\res`, `\ans`): then undefined. Home and CAS: `latex` as it is.
 *  `ask` (R1107): only whether the line takes it; no note. */
export function appText(latex: string, w: Where | undefined, table: ChipTable, ask = false): string | undefined {
  const kind = kindOf(w);
  if (!kind) return latex;
  let out = "";
  let i = 0;
  let valued = false;
  for (let j = latex.indexOf("\\const{"); j >= 0; j = latex.indexOf("\\const{", i)) {
    const chip = table[constKey(latex.slice(j + 7, latex.indexOf("}", j)))];
    let k = latex.indexOf("}", j) + 1; // the symbol's group follows, braces in it paired
    let depth = 0;
    do depth += latex[k] === "{" ? 1 : latex[k] === "}" ? -1 : 0;
    while (depth > 0 && ++k < latex.length);
    if (!chip || latex[latex.indexOf("}", j) + 1] !== "{") return undefined;
    out += latex.slice(i, j) + constValueLatex(chip.value, kind);
    i = k + 1;
    valued = true;
  }
  out += latex.slice(i);
  if (unvalued(out, kind)) return undefined;
  if (valued && !ask) tell(w); // (only for a line that goes in: a refused one says nothing and keeps the note)
  return out;
}

/** A key's action on an app's line: a constant on a free key (R4b) types its value, any other chip is refused (undefined). */
export function appAction(a: ActionBody, w: Where | undefined): ActionBody | undefined {
  const kind = kindOf(w);
  if (!kind || a.kind !== "insert") return a;
  if (a.chip) {
    tell(w);
    return { kind: "insert", latex: constValueLatex(a.chip.chip.value, kind) };
  }
  return unvalued(a.latex, kind) ? undefined : a;
}
