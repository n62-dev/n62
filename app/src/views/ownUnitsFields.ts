// SPDX-License-Identifier: GPL-3.0-or-later
// R1085 (F627): what the Name and Factor fields of the form that makes your own unit (ownUnitsSheet.svelte.ts) take from
// the entry line, which holds MathLive's LaTeX (`2\emark3`, `\frac13`, `78\sin\left(…`), and the factor read from that
// text. "Made of" has its own reader (ownUnitsText.ts unitFrom). Loaded with the sheet only.
import { entryText } from "../clipboard/plaintext.ts";
import { unitText, type UnitMessageKey } from "../i18n/enUnits.ts";
import { decimal } from "../units/ownRecord.ts";
import { nameFrom } from "./presetsView.svelte.ts";

/** The line without its empty boxes, the ᴇ mark as its character (a literal swap, no pattern: G88). */
const keyed = (latex: string): string => latex.split("\\placeholder{}").join("").split("\\emark").join("ᴇ");

/** What only a key writes, never a typed name: a bracket pair, a root, a fraction, a power. */
const KEYS = ["\\left", "\\sqrt", "\\frac", "\\tfrac", "\\dfrac", "^"];

/** The Factor field's line as `factorText` takes it: `2ᴇ3`, `1/3` (the line's plain text, as a shared entry has it). */
export const factorFrom = (latex: string): string => entryText(keyed(latex));

/** The Name field's line: a typed name as nameFrom reads it (entryText would put a dot between its letters); a line with a
 *  function key as its plain text (`78sin(cos())`, never the markup's words run together), which Save refuses. */
export const nameRead = (latex: string): string => {
  const s = keyed(latex);
  return KEYS.some((k) => s.includes(k)) ? entryText(s) : nameFrom(s);
};

type Factor = { ok: true; text: string } | { ok: false; message: string };
const refuse = (key: UnitMessageKey, vars?: Readonly<Record<string, string>>): Factor => ({ ok: false, message: unitText(key, vars) });

/** The factor as typed, with the session's decimal mark, as the text a definition stores (a point). The other mark is
 *  refused, never read as a group separator (201,168 with the point mark is no 201168). R1085: the line's ᴇ is the stored
 *  e; a negative number is refused as not above 0, and a fraction with its own line (the store holds decimal text). */
export function factorText(typed: string, mark: "point" | "comma"): Factor {
  const t = typed.trim().split("ᴇ").join("e").split("−").join("-");
  const other = mark === "comma" ? "." : ",";
  const point = (s: string): string => (s.includes(other) ? "" : mark === "comma" ? s.split(",").join(".") : s);
  const text = point(t);
  const v = decimal(text);
  if (!v) {
    if (t.startsWith("-") && decimal(point(t.slice(1)))) return refuse("units.own.zero");
    const parts = t.split("/");
    if (parts.length === 2 && parts.every((p) => decimal(point(p)))) return refuse("units.own.fraction", { factor: typed });
    return refuse("units.own.factor", { factor: typed });
  }
  return v.n === 0n ? refuse("units.own.zero") : { ok: true, text };
}
