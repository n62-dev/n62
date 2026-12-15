// SPDX-License-Identifier: GPL-3.0-or-later
// R1037 (owner, 2026-12-15): what a free key set from Find draws. A constant or a unit its symbol (σ, Ω, k, μ₀: the symbol
// of its insert, find/insertSymbol.ts), a function or template its name; a symbol that is LaTeX (Wh, `W\cdot\,h`) its word, as the
// factor table's symbolOf rules. Only the drawing: the stored label stays the word, so the spoken names (keyNames.ts), `labelOf`
// and the slot rows keep it, and a key stored before this reads the same (no migration). Pure, in the start chunk (Keypad.svelte).
import { chipSymbol, constInsert, GREEK } from "../find/insertSymbol.ts";
import { unitRuns, type SymbolRun } from "../units/symbol.ts";

/** A slot's binding as the face needs it (userKeys.svelte.ts UserBinding). */
interface Bound {
  readonly label: string;
  readonly action: Readonly<Record<string, unknown>>;
}

/** `\mathrm{X}`, a Greek command and plain characters as text; undefined when a brace, a backslash or a script is left. */
function plain(s: string): string | undefined {
  const t = s.replace(/\\mathrm\{([^{}]*)\}/g, "$1").replace(/\\([A-Za-z]+)\s*/g, (m, n: string) => GREEK[n] ?? m);
  return t === "" || /[\\{}^_]/.test(t) ? undefined : t;
}

/** A constant's symbol (`\sigma`, `\mu_{0}`, `m_{\mathrm{e}}`) as runs, its subscript a `sub` run; undefined when it is more than that. */
function constRuns(symbol: string): SymbolRun[] | undefined {
  const at = symbol.indexOf("_");
  const base = plain(at < 0 ? symbol : symbol.slice(0, at));
  if (base === undefined) return undefined;
  if (at < 0) return [{ t: base }];
  const rest = symbol.slice(at + 1);
  const sub = plain(/^\{(.*)\}$/s.exec(rest)?.[1] ?? rest);
  return sub === undefined ? undefined : [{ t: base }, { t: sub, sub: true }];
}

/** The runs a binding is drawn with: the symbol of a constant, unit or prefix, else its label. */
export function keyFace(b: Bound): SymbolRun[] {
  const insert = b.action["insert"];
  const word = [{ t: b.label }];
  if (typeof insert !== "string") return word;
  const c = constInsert(insert);
  if (c) return constRuns(c.symbol) ?? word;
  if (!/^\\(?:unit|pfx)\{/.test(insert)) return word;
  const sym = chipSymbol(insert)?.replaceAll("\\_", "_");
  return sym === undefined || /[\\{}]/.test(sym) ? word : unitRuns(sym);
}

const SUBSCRIPT = "₀₁₂₃₄₅₆₇₈₉";
/** The runs as one text (the Your keys cell, which draws text): a lowered digit as its subscript digit, any other lowered text as it is. */
export const faceText = (runs: readonly SymbolRun[]): string => runs.map((r) => (r.sub ? [...r.t].map((c) => SUBSCRIPT[Number(c)] ?? c).join("") : r.t)).join("");

/** The runs as the nodes a face is drawn with: text, and a lowered run as `<sub>` (the unit pad's legends draw theirs the same way). */
export const faceNodes = (runs: readonly SymbolRun[]): (string | HTMLElement)[] =>
  runs.map((r) => (r.sub ? Object.assign(document.createElement("sub"), { textContent: r.t, style: "font-size:.7em;line-height:0;vertical-align:-.25em" }) : r.t));
