// SPDX-License-Identifier: GPL-3.0-or-later
// R1037 (owner, 2026-12-15): what a free key set from Find draws. A constant or a unit its symbol (σ, Ω, k, μ₀: the symbol
// of its insert, input/insertSymbol.ts), a function or template its name; a symbol that is LaTeX (Wh, `W\cdot\,h`) its word, as the
// factor table's symbolOf rules. Only the drawing: the stored label stays the word, so the spoken names (keyNames.ts), `labelOf`
// and the slot rows keep it, and a key stored before this reads the same (no migration). Pure; a chunk of its own, loaded once a free key holds a slot (Keypad.svelte), the word shows until then.
import { chipSymbol, constInsert, GREEK } from "../input/insertSymbol.ts";
import { unitRuns, type SymbolRun } from "../units/symbol.ts";

/** A slot's binding as the face needs it (userKeys.svelte.ts UserBinding). */
interface Bound {
  readonly label: string;
  readonly action: Readonly<Record<string, unknown>>;
}

const MATHRM = "\\mathrm{";
const CLOSE = "}";
const isLetter = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z");
/** Does the text hold any of these marks? */
const holds = (s: string, marks: readonly string[]): boolean => marks.some((m) => s.includes(m));

/** `\mathrm{X}`, a Greek command and plain characters as text; undefined when a brace, a backslash or a script is left. */
function plain(s: string): string | undefined {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const c = s[i] as string;
    if (s.startsWith(MATHRM, i)) {
      const end = s.indexOf(CLOSE, i);
      if (end < 0) return undefined;
      out += s.slice(i + MATHRM.length, end);
      i = end + 1;
    } else if (c === "\\") {
      let j = i + 1;
      while (j < s.length && isLetter(s[j] as string)) j++;
      const g = GREEK[s.slice(i + 1, j)];
      if (g === undefined) return undefined;
      out += g;
      while (s[j] === " ") j++;
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return out === "" || holds(out, ["\\", "{", "}", "^", "_"]) ? undefined : out;
}

/** A constant's symbol (`\sigma`, `\mu_{0}`, `m_{\mathrm{e}}`) as runs, its subscript a `sub` run; undefined when it is more than that. */
function constRuns(symbol: string): SymbolRun[] | undefined {
  const [head, ...tail] = symbol.split("_");
  const base = plain(head as string);
  if (base === undefined) return undefined;
  if (tail.length === 0) return [{ t: base }];
  const rest = tail.join("_");
  const sub = plain(rest.startsWith("{") && rest.endsWith("}") ? rest.slice(1, -1) : rest);
  return sub === undefined ? undefined : [{ t: base }, { t: sub, sub: true }];
}

/** The runs a binding is drawn with: the symbol of a constant, unit or prefix, else its label. */
export function keyFace(b: Bound): SymbolRun[] {
  const insert = b.action["insert"];
  const word = [{ t: b.label }];
  if (typeof insert !== "string") return word;
  const c = constInsert(insert);
  if (c) return constRuns(c.symbol) ?? word;
  if (!insert.startsWith("\\unit{") && !insert.startsWith("\\pfx{")) return word;
  const sym = chipSymbol(insert)?.replaceAll("\\_", "_");
  return sym === undefined || holds(sym, ["\\", "{", "}"]) ? word : unitRuns(sym);
}

/** The characters Unicode has a subscript for (the Your keys cell draws text, not `<sub>`): the digits and the lower-case letters from ₐ to ₓ. */
const SUBSCRIPT: Readonly<Record<string, string>> = {
  ...Object.fromEntries([..."₀₁₂₃₄₅₆₇₈₉"].map((c, i) => [String(i), c])),
  a: "ₐ", e: "ₑ", h: "ₕ", i: "ᵢ", j: "ⱼ", k: "ₖ", l: "ₗ", m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ", r: "ᵣ", s: "ₛ", t: "ₜ", u: "ᵤ", v: "ᵥ", x: "ₓ",
};
/** The runs as one text (the Your keys cell, which draws text): a lowered run as subscript characters when every character of it has
 *  one (μ₀, mₑ); else `word`, the stored word, never a flat join (N_A is not "NA", k_B not "kB"). */
export const faceText = (runs: readonly SymbolRun[], word: string): string => {
  let out = "";
  for (const r of runs) {
    if (!r.sub) out += r.t;
    else if ([...r.t].every((c) => SUBSCRIPT[c] !== undefined)) out += [...r.t].map((c) => SUBSCRIPT[c]).join("");
    else return word;
  }
  return out;
};

/** The runs as the nodes a face is drawn with: text, and a lowered run as `<sub>` (the unit pad's legends draw theirs the same way). */
export const faceNodes = (runs: readonly SymbolRun[]): (string | HTMLElement)[] =>
  runs.map((r) => (r.sub ? Object.assign(document.createElement("sub"), { textContent: r.t, style: "font-size:.7em;line-height:0;vertical-align:-.25em" }) : r.t));
