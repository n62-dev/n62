// SPDX-License-Identifier: GPL-3.0-or-later
// R355 (K7, the owner 2026-11-16): a product of names is drawn with a dot on the entry line too, R33's way (namemarks.ts):
// only the render is touched. The field draws `ab` as two leaves (the step-1 probe, productmarks.spec.ts), so the leaf
// after each gap gets a left padding and a centred dot painted by an inline background: no node is added (MathLive owns
// the tree, and the caret's hit boxes come from the leaves), and `getValue()`, the cursor and ⌫ are as they were.
// Which gaps there are is R354's productGaps on the field's value (one reader: a row, Copy and the line answer alike);
// the leaves only say where each one is drawn. A pair of names can sit side by side in the drawing with no product
// between them (`0xFF`, the `dx` of an integral): a gap is drawn only where the value holds as many products of that pair
// as the drawing holds such neighbours, else none of them (no dot rather than a wrong one; the row shows it after Enter).
// Loaded with MathLive (outside the start chunk), plain TS.
import type { MathfieldElement } from "mathlive";
import { GREEK_NAMES } from "../engine/standIns.ts";
import { GREEK } from "../input/parseTables.ts";
import { productGaps } from "../input/products.ts";

/** One child of a row of the drawing: a name's letter (Latin, or Greek with its name), a digit, a subscript after a
 *  letter (it goes with its name), a free word drawn as one (R358: `\operatorname{RATE}`, its text the word), the empty
 *  glue MathLive draws after it, or anything else (it ends a name). */
export interface Leaf {
  kind: "name" | "digit" | "sub" | "word" | "glue" | "other";
  text: string;
}

/** The drawn Greek letters MathLive uses for the three var forms (\epsilon is ϵ, \vartheta ϑ, \phi ϕ). */
const GREEK_ALSO: Readonly<Record<string, string>> = { "ϵ": "epsilon_", "ϑ": "theta", "ϕ": "phi" };

/** A drawn letter's name as the parser has it (a Greek letter's Giac name; a Latin letter itself); undefined: no name. */
export function letterName(ch: string): string | undefined {
  if (/^[A-Za-z]$/.test(ch)) return ch;
  const c = ch.codePointAt(0) ?? 0;
  const i = c >= 0x3b1 && c <= 0x3c9 ? c - 0x3b1 : c >= 0x391 && c <= 0x3a9 ? 25 + c - 0x391 : -1;
  const n = i >= 0 && ch.length === 1 ? GREEK_NAMES[i] : GREEK_ALSO[ch];
  return n && n !== "-" ? n : undefined;
}

/** A side of a gap in the LaTeX (`x_{1}`, `\Delta`, `12`): the name or digit it starts with, as letterName reads it. */
function sideName(s: string): string {
  const word = /^\\operatorname\{(?:\\mathrm\{)?([A-Za-z][A-Za-z0-9]*)\}?\}$/.exec(s); // R358: a free word, by its letters (products.ts WORD)
  if (word) return word[1] as string;
  const cmd = /^\\([A-Za-z]+)/.exec(s);
  return cmd ? (GREEK[cmd[1] as string] ?? s) : s.charAt(0);
}

const key = (a: string, b: string): string => `${a} ${b}`;

/**
 * The leaves that get the dot: [row, index] for each, the leaf after a gap. `rows` are the drawing's rows (each a parent's
 * children, in order); a pair of neighbours is a gap of the value's by its two names (the left one's subscript skipped).
 */
export function dotLeaves(latex: string, rows: readonly (readonly Leaf[])[]): [number, number][] {
  const want = new Map<string, number>();
  for (const g of productGaps(latex)) {
    const k = key(sideName(latex.slice(g.from, g.at).trim()), sideName(latex.slice(g.at, g.to).trim()));
    want.set(k, (want.get(k) ?? 0) + 1);
  }
  if (want.size === 0) return [];
  const seen = new Map<string, [number, number][]>();
  rows.forEach((row, r) => {
    let left: { name: string; sub: boolean; word?: true } | null = null;
    row.forEach((l, i) => {
      if (l.kind === "word") return void (left = { name: l.text, sub: false, word: true }); // (R358: a word is a name on the left only)
      if (l.kind === "glue" && left?.word) return;
      if (l.kind === "sub") {
        left = left && !left.sub ? { ...left, sub: true } : null;
        return;
      }
      const name = l.kind === "name" ? letterName(l.text) : l.kind === "digit" ? l.text : undefined;
      if (name === undefined) return void (left = null);
      if (left) {
        const k = key(left.name, name);
        seen.set(k, [...(seen.get(k) ?? []), [r, i]]);
      }
      left = l.kind === "name" ? { name, sub: false } : null;
    });
  });
  const out: [number, number][] = [];
  for (const [k, at] of seen) if (at.length <= (want.get(k) ?? 0)) out.push(...at);
  return out;
}

/** The dot: a left padding of about a thin space, a muted dot at its centre (an inline background: no node of ours). */
const PAD = "0.17em";
const DOT = "radial-gradient(circle at 0.085em 50%, var(--muted) 0.05em, transparent 0.06em)";

/** A child of a row as dotLeaves reads it: chips and text are no names (a chip is worth its table value). */
function leafOf(e: Element): Leaf {
  const text = e.textContent ?? "";
  if (e.classList.contains("ML__msubsup")) return { kind: e.querySelector(".ML__vlist-t2") ? "sub" : "other", text };
  if (e.classList.contains("ML__op-group") && /^[A-Za-z][A-Za-z0-9]*$/.test(text)) return { kind: "word", text }; // R358
  if (!e.className && !text && e.children.length === 0) return { kind: "glue", text };
  if (e.children.length > 0 || e.closest('[style*="--chip-tint"], .ML__text')) return { kind: "other", text };
  if (/^[0-9]$/.test(text) && e.classList.contains("ML__cmr")) return { kind: "digit", text };
  const greekCap = /^[Α-Ω]$/.test(text) && e.classList.contains("ML__cmr");
  return { kind: e.classList.contains("ML__mathit") || greekCap ? "name" : "other", text };
}

export class ProductMarks {
  private readonly mf: MathfieldElement;
  private painted: HTMLElement[] = [];

  constructor(mf: MathfieldElement) {
    this.mf = mf;
    const root = mf.shadowRoot;
    if (root) new MutationObserver(() => this.paint()).observe(root, { childList: true, subtree: true });
    this.paint();
  }

  private paint(): void {
    const root = this.mf.shadowRoot;
    const line = root?.querySelector(".ML__latex");
    for (const s of this.painted) s.style.paddingLeft = s.style.backgroundImage = s.style.backgroundRepeat = "";
    this.painted = [];
    if (!line) return;
    const parents = new Set<Element>();
    for (const s of line.querySelectorAll(".ML__mathit, .ML__cmr")) if (s.parentElement) parents.add(s.parentElement);
    const rows = [...parents].map((p) => [...p.children]);
    for (const [r, i] of dotLeaves(this.mf.value, rows.map((row) => row.map(leafOf)))) {
      const s = rows[r]?.[i] as HTMLElement | undefined;
      if (!s) continue;
      s.style.paddingLeft = PAD;
      s.style.backgroundImage = DOT; // (the image only: MathLive's selection colour stays the leaf's background)
      s.style.backgroundRepeat = "no-repeat";
      this.painted.push(s);
    }
  }
}
