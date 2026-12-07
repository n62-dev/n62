// SPDX-License-Identifier: GPL-3.0-or-later
// G393 (T5, T6 of docs/archive/name-rules.md): which engine names the registry's transliteration can make that Giac
// already reads as its own. Each Greek spelling of engine/standIns.ts GREEK_NAMES (without its `_`) followed by one of
// the 62 characters [A-Za-z0-9]: unstored, `[X,evalf(X),type(X)]` must print `[X,X,identifier]` (a free name), and
// `X:=7` must store (X then reads 7; purged after). Writes the names that fail to _out/name-scan.out, one per line,
// after a summary line. The registry's test (app/src/engine/nameRegistry.test.ts) injects that list as Giac's free test.
//   GIAC_OUT=<dir with giac.mjs> node tools/probes/name-scan.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GREEK_NAMES } from "../../app/src/engine/standIns.ts";

const here = dirname(fileURLToPath(import.meta.url));
const { default: createGiacModule } = await import(`${process.env.GIAC_OUT ?? join(here, "../../engine/giac/_out/gsl")}/giac.mjs`);
globalThis.UI = { add_evalf: 0, js_bigint: 0, disable3d: -1, Datestart: Date.now() };
const M = await createGiacModule({ print: () => {}, printErr: () => {} });
M.cwrap("giac_init", "number", [])();
const ev = M.cwrap("giac_eval", "string", ["string"]);

const spellings = GREEK_NAMES.filter((n) => n !== "-").map((n) => n.replace(/_$/, ""));
const rests = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"];
const t0 = performance.now();
const failed = [];
for (const s of spellings)
  for (const r of rests) {
    const x = s + r;
    const free = ev(`[${x},evalf(${x}),type(${x})]`) === `[${x},${x},identifier]`;
    const stores = ev(`${x}:=7`) === "7" && ev(x) === "7";
    ev(`purge(${x})`);
    if (!free || !stores) failed.push(`${x}\t${free ? "" : "not free"}${!free && !stores ? ", " : ""}${stores ? "" : "does not store"}`);
  }
const ms = performance.now() - t0;
const head = `${spellings.length} spellings × ${rests.length} rests = ${spellings.length * rests.length} names, ${failed.length} fail (${ms.toFixed(0)} ms)`;
mkdirSync(join(here, "_out"), { recursive: true });
writeFileSync(join(here, "_out/name-scan.out"), [head, ...failed].join("\n") + "\n");
console.log([head, ...failed].join("\n"));
