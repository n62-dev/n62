// SPDX-License-Identifier: GPL-3.0-or-later
// G393: the name registry's part the start chunk reads (render/home.ts and the history draw names with it): a name as typed
// and as LaTeX, from the built-in letters of standIns.ts and the session's pairs spelled differently, which
// nameRegistry.ts setNames fills in. Everything else of the registry is nameRegistry.ts, which comes with its callers, so
// the start chunk holds none of it (import-rules.ts START_ENGINE).
import { GREEK_NAMES } from "./standIns.ts";

/** The pairs whose display differs from their engine name: engine name → [display, its LaTeX]. */
let spelled: ReadonlyMap<string, readonly [display: string, latex: string]> = new Map();
export function setSpelled(next: typeof spelled): void {
  spelled = next;
}

/** R260 (vr-2): a stored name as the user typed it, for the text that names it (Vars, the unit note, the uses line, a
 *  library's descriptions): a Greek name as its letter (`beta_` β, `Omega` Ω), the letter stand-ins `e_`, `i_`
 *  (LETTER_NAMES, R67) as e, i, a pair's engine name as its display (`DeltaT` ΔT); any other name as stored. */
export function typedName(name: string): string {
  const k = GREEK_NAMES.indexOf(name);
  return name === "e_" || name === "i_" ? name[0]! : k < 0 ? (spelled.get(name)?.[0] ?? name) : String.fromCharCode(k < 25 ? 945 + k : 888 + k);
}

/** The command of a Greek engine name, as the keys and Giac's latex() draw it (`beta_` \beta; ε and φ are \varepsilon and
 *  \varphi: \epsilon and \phi draw the other glyphs). */
export const greekCommand = (name: string): string => {
  const n = name.endsWith("_") ? name.slice(0, -1) : name;
  return `\\${n === "epsilon" ? "varepsilon" : n === "phi" ? "varphi" : n}`;
};

/** The LaTeX of engine name `engine` when a pair draws it specially, else null: the drawers keep their own form for the
 *  built-in letters and draw every other name as stored. */
export const pairLatex = (engine: string): string | null => spelled.get(engine)?.[1] ?? null;
