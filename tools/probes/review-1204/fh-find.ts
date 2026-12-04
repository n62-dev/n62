// SPDX-License-Identifier: GPL-3.0-or-later
// Probe (night review 2026-12-04, fh): Find's top 3 for words an engineer types (the 11-16 probe's words that found
// nothing and were not in its fh-4, after G401), in the Math context and a unit slot. Read-only.
//   env -C <review>/app npx tsx <this> <index.json> [query …]
import { readFileSync } from "node:fs";
import { prepare, search } from "../../../.claude/worktrees/review-1204/app/src/find/rank.ts";
import type { IndexItem } from "../../../.claude/worktrees/review-1204/app/src/find/types.ts";

const [file, ...given] = process.argv.slice(2);
const items = JSON.parse(readFileSync(file as string, "utf8")) as IndexItem[];
const index = prepare(items);
const DEFAULT = [
  "round to 2 decimals", "percent change", "percent error", "hypotenuse", "trapezoid", "voltage divider",
  "unit vector", "cylindrical", "spherical", "rectangular to polar", "polar to rectangular", "solve numerically",
  "simultaneous equations", "numerical integration", "partial fractions", "dms", "exponential fit", "curve fit",
  "significant figures", "sig figs", "interpolate", "parallel", "resistor", "e series", "standard deviation",
  "average", "mean", "determinant", "inverse matrix", "cross product", "dot product", "eigenvalues",
  "gcd", "lcm", "modulo", "remainder", "factorial", "combinations", "absolute value", "floor", "ceiling",
  "hex", "binary", "bitwise and", "decibel", "db", "log base", "cube root", "nth root", "atan2", "arg",
  "complex conjugate", "real part", "imaginary part", "magnitude", "derivative", "integral", "limit",
  "taylor series", "laplace", "fourier", "convolution", "min", "max", "sum of list", "product",
  "gon", "grad", "gradian", "rpm", "awg", "wire gauge", "nm3", "normal cubic", "scfm", "btu/h", "m3/h",
];
const queries = given.length ? given : DEFAULT;
const SLOT = { filter: ["unit", "pfx"] as ("unit" | "pfx")[], prefer: ["unit"] as "unit"[] };
const top = (q: string, ctx: object): string =>
  search(index, q, ctx).slice(0, 3).map((h) => `${h.item.id}${h.item.tier ? "" : "*"}`).join("  ") || "(nothing)";
for (const q of queries) console.log(`${JSON.stringify(q).padEnd(26)} math: ${top(q, {})}   |   slot: ${top(q, SLOT)}`);
