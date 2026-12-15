// SPDX-License-Identifier: GPL-3.0-or-later
// Probe (night review 2026-12-08, fh-5): Find's top 3 for the name of a quantity (the unit menu's own category words) in
// a unit slot (units/menu.ts hitsOf: units and prefixes) and in Math. Read-only; the index is the 12-04 run's
// fh-index.json (generated from phase-1 47fe12289; find/units.yaml and factors.yaml unchanged since, checked by git diff).
//   env -C <review>/app npx tsx <this> <index.json> [query …]
import { readFileSync } from "node:fs";
import { prepare, search } from "../../../app/src/find/rank.ts";
import type { IndexItem } from "../../../app/src/find/types.ts";

const [file, ...given] = process.argv.slice(2);
const items = JSON.parse(readFileSync(file as string, "utf8")) as IndexItem[];
const index = prepare(items);
const DEFAULT = ["length", "pressure", "energy", "power", "torque", "viscosity", "flow", "flow rate", "density", "force",
  "speed", "velocity", "temperature", "volume", "mass", "weight", "area", "radiation", "angle"];
const queries = given.length ? given : DEFAULT;
const SLOT = { filter: ["unit", "pfx"] as ("unit" | "pfx")[], prefer: ["unit"] as "unit"[] };
const top = (q: string, ctx: object): string =>
  search(index, q, ctx).slice(0, 3).map((h) => `${h.item.id}${h.item.tier ? "" : "*"}`).join("  ") || "(nothing)";
for (const q of queries) console.log(`${JSON.stringify(q).padEnd(14)} slot: ${top(q, SLOT).padEnd(50)} | math: ${top(q, {})}`);
