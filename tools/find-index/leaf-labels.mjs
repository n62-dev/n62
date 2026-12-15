// SPDX-License-Identifier: GPL-3.0-or-later
// R506 (mh-C1): the label of each basis leaf (libqalculate's reference names, basis.mjs) for the uncertainty sheet, which
// must not load the Find index for a label. A leaf that is exactly one constant's basis (`basis: "pasl_<leaf>"`) reads
// that constant's symbol (the second group of its insert) and Find title; a `<particle>_u` leaf is the relative atomic
// mass of the particle, A_r(<symbol>). A leaf of neither kind fails the build, so a new one is decided here.

/** The symbol of each particle whose `<particle>_u` leaf the index names (LaTeX). */
const PARTICLE = { electron: "e", proton: "p", neutron: "n", tau: "\\tau", muon: "\\mu", deuteron: "d", helion: "h", triton: "t", alpha_particle: "\\alpha" };

/** `\const{alpha}{\alpha}` -> `\alpha`; null for anything else. */
const symbolOf = (insert) => /^\\const\{[^{}]*\}\{(.*)\}$/s.exec(insert)?.[1] ?? null;

/** { [leaf]: { sym, name } } for every leaf an item's basisLeaves names; `fail` reports a leaf with no label. */
export function leafLabels(items, fail) {
  const leaves = [...new Set(items.flatMap((it) => Object.keys(it.basisLeaves ?? {})))].sort();
  const out = {};
  for (const leaf of leaves) {
    const own = items.filter((it) => it.kind === "const" && it.basis === `pasl_${leaf}`);
    if (own.length === 1 && symbolOf(own[0].insert) !== null) {
      out[leaf] = { sym: symbolOf(own[0].insert), name: own[0].title };
      continue;
    }
    const p = leaf.endsWith("_u") ? leaf.slice(0, -2) : null;
    if (p !== null && PARTICLE[p] !== undefined) {
      out[leaf] = { sym: `A_{r}\\left(${PARTICLE[p]}\\right)`, name: `${p.replace(/_/g, " ")} mass in u` };
      continue;
    }
    fail(`leaf-labels: the basis leaf ${leaf} is no one constant's basis and no known <particle>_u; give it a label in tools/find-index/leaf-labels.mjs`);
  }
  return out;
}
