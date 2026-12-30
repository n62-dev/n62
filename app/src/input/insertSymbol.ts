// SPDX-License-Identifier: GPL-3.0-or-later
// R1037: what a Find item's insert says about its symbol, in one place with no imports (the start chunk reads it through the keypad's
// face, keyboard/keyFace.ts; find/finder.ts, units/factors.ts and clipboard/plaintext.ts read the same rules, G88: no second copy).
// R1107: not under src/find/: the entry line's copy (clipboard/plaintext.ts) comes with the field, before the browser is idle,
// when nothing of Find may be asked for (find-idle.spec.ts).

/** The Greek letters (the Symbols palette's and the constants' and units' symbols) and ħ as plain characters, by LaTeX command name. */
export const GREEK: Readonly<Record<string, string>> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ",
  phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω", hbar: "ħ",
};

const CONST_HEAD = "\\const{";
const MRM = "{\\mathrm{";

/** A constant's insert `\const{id}{symbol}`: its id (no brace in it) and its symbol as LaTeX; undefined for any other insert. */
export function constInsert(insert: string): { id: string; symbol: string } | undefined {
  if (!insert.startsWith(CONST_HEAD) || !insert.endsWith("}")) return undefined;
  const body = insert.slice(CONST_HEAD.length, -1); // `id}{symbol`
  const id = body.split("}")[0] as string;
  if (id.includes("{") || !body.startsWith("}{", id.length)) return undefined;
  return { id, symbol: body.slice(id.length + 2) };
}

/** The symbol a unit's or prefix's chip shows, the inside of its closing `\mathrm{…}` (`\unit{oC}{\mathrm{°C}}` → °C; `\%` is `%`);
 *  undefined when the insert has none (a chip with LaTeX in it: Wh is `W\cdot\,h`). The result may still hold a backslash. */
export function chipSymbol(insert: string): string | undefined {
  if (!insert.endsWith("}}")) return undefined;
  const body = insert.slice(0, -2);
  const at = body.lastIndexOf(MRM);
  const sym = at < 0 ? "" : body.slice(at + MRM.length);
  return sym === "" || sym.includes("{") || sym.includes("}") ? undefined : sym.replaceAll("\\%", "%");
}
