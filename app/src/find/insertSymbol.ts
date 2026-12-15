// SPDX-License-Identifier: GPL-3.0-or-later
// R1037: what a Find item's insert says about its symbol, in one place with no imports (the start chunk reads it through the keypad's
// face, keyboard/keyFace.ts; finder.ts, units/factors.ts and clipboard/plaintext.ts read the same rules, G88: no second copy).

/** The Greek letters (the Symbols palette's and the constants' and units' symbols) and ħ as plain characters, by LaTeX command name. */
export const GREEK: Readonly<Record<string, string>> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ",
  phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω", hbar: "ħ",
};

/** A constant's insert `\const{id}{symbol}`: its id and its symbol as LaTeX; undefined for any other insert. */
export function constInsert(insert: string): { id: string; symbol: string } | undefined {
  const m = /^\\const\{([^{}]*)\}\{(.*)\}$/.exec(insert);
  return m ? { id: m[1] as string, symbol: m[2] as string } : undefined;
}

/** The symbol a unit's or prefix's chip shows, the inside of its closing `\mathrm{…}` (`\unit{oC}{\mathrm{°C}}` → °C; `\%` is `%`);
 *  undefined when the insert has none (a chip with LaTeX in it: Wh is `W\cdot\,h`). The result may still hold a backslash. */
export function chipSymbol(insert: string): string | undefined {
  const m = /\{\\mathrm\{([^{}]+)\}\}$/.exec(insert);
  return m ? (m[1] as string).replaceAll("\\%", "%") : undefined;
}
