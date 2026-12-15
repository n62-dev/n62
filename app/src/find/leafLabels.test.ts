// SPDX-License-Identifier: GPL-3.0-or-later
// R506 (mh-C1): the Find index generator writes _gen/leaf-labels.json, { [leaf]: { sym, name } } for every basis leaf an
// index item names, so the uncertainty sheet reads a leaf's symbol and name without loading the index (budget/rows.ts).
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { IndexItem } from "./types.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "_gen");
const indexFile = join(dir, "find-index.json");
const labelFile = join(dir, "leaf-labels.json");
const items: IndexItem[] = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : [];
const hasUnits = items.some((it) => it.kind === "unit"); // functions only = --no-units

it("finds the generated leaf labels (otherwise the R506 tests were skipped)", () => {
  if (hasUnits && existsSync(labelFile)) return;
  const msg = `app/src/find/_gen/leaf-labels.json is missing or the index holds functions only; run npm run index`;
  if (process.env["FIND_INDEX"] === "required") expect.fail(msg);
  console.warn(`leafLabels.test: ${msg}; the R506 tests were skipped`);
});

describe.skipIf(!hasUnits || !existsSync(labelFile))("leaf labels (R506)", () => {
  // (the body of a skipped describe still runs while vitest collects: read only where the file is)
  const labels = (existsSync(labelFile) ? JSON.parse(readFileSync(labelFile, "utf8")) : {}) as Record<string, { sym: string; name: string }>;
  const named = [...new Set(items.flatMap((it) => Object.keys(it.basisLeaves ?? {})))].sort();
  /** The symbol of a constant's insert, `\const{alpha}{\alpha}` -> `\alpha`. */
  const symOf = (insert: string): string => /^\\const\{[^{}]*\}\{(.*)\}$/s.exec(insert)![1]!;

  it("has an entry for every leaf an item's basisLeaves names, and no other", () => {
    expect(named.length).toBeGreaterThanOrEqual(16);
    expect(Object.keys(labels).sort()).toEqual(named);
  });

  it("each leaf that is exactly one constant's basis reads that constant's symbol and Find title", () => {
    const single = named.filter((l) => items.some((it) => it.kind === "const" && it.basis === `pasl_${l}`));
    expect(single).toEqual(expect.arrayContaining(["fine_structure", "rydberg", "newtonian_constant", "w_z_ratio", "lattice_parameter_Si", "sackur_tetrode", "sackur_tetrode_atm"]));
    expect(single.length).toBe(7);
    for (const l of single) {
      const it = items.find((i) => i.kind === "const" && i.basis === `pasl_${l}`)!;
      expect(labels[l], l).toEqual({ sym: symOf(it.insert ?? ""), name: it.title });
    }
    expect(labels["fine_structure"]).toEqual({ sym: "\\alpha", name: "Fine-Structure Constant" });
  });

  it("each <particle>_u leaf is the relative atomic mass A_r(<p>), named '<particle> mass in u'", () => {
    const sym: Record<string, string> = { electron: "e", proton: "p", neutron: "n", tau: "\\tau", muon: "\\mu", deuteron: "d", helion: "h", triton: "t", alpha_particle: "\\alpha" };
    const us = named.filter((l) => l.endsWith("_u"));
    expect(us.length).toBe(9);
    for (const l of us) {
      const p = l.slice(0, -2);
      expect(labels[l], l).toEqual({ sym: `A_{r}\\left(${sym[p]}\\right)`, name: `${p.replace(/_/g, " ")} mass in u` });
    }
  });

  it("is under 2 kB", () => expect(statSync(labelFile).size).toBeLessThan(2048));
});
