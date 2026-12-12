// SPDX-License-Identifier: GPL-3.0-or-later
// A206: the register "Workarounds in our code" (engine/giac/patches/README.md) and the canaries of
// tests/engine/canaries.mjs name the same rows, so a workaround cannot sit in our code with no canary to say
// when an engine update makes it dead (S17, G77). canaries.mjs is read as text: importing it loads and runs the engine.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string): string => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

/** The section of `md` under the heading `## <title>`, up to the next `## `. */
function section(md: string, title: string): string {
  const start = md.indexOf(`\n## ${title}\n`);
  if (start < 0) throw new Error(`no section "${title}"`);
  const end = md.indexOf("\n## ", start + 1);
  return md.slice(start, end < 0 ? md.length : end);
}

/** The first cell of each table row of the register (the canary id in backticks); the header row has none. */
function registerIds(readme: string): string[] {
  return section(readme, "Workarounds in our code")
    .split("\n")
    .flatMap((l) => {
      const m = /^\| `([^`]+)` \|/.exec(l);
      return m ? [m[1]!] : [];
    });
}

/** The ids of `ROWS` in canaries.mjs: the first string of each entry (`  ["<id>", …`). */
function canaryIds(mjs: string): string[] {
  const start = mjs.indexOf("\nconst ROWS = [");
  if (start < 0) throw new Error("no ROWS in canaries.mjs");
  const end = mjs.indexOf("\n];", start);
  return [...mjs.slice(start, end).matchAll(/^ {2}\["([^"]+)",/gm)].map((m) => m[1]!);
}

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe("the workaround register and its canaries (A206)", () => {
  const readme = read("engine/giac/patches/README.md");
  const register = registerIds(readme);
  const rows = canaryIds(read("tests/engine/canaries.mjs"));

  it("reads both lists", () => {
    expect(register.length).toBeGreaterThan(10);
    expect(rows.length).toBeGreaterThan(10);
  });

  it("every register row has a canary and every canary a register row", () => {
    expect([...rows].sort()).toEqual([...register].sort());
  });

  it("every id is kebab-case and unique in both lists", () => {
    for (const ids of [register, rows]) {
      expect(ids.filter((id) => !KEBAB.test(id))).toEqual([]);
      expect(ids.filter((id, k) => ids.indexOf(id) !== k)).toEqual([]);
    }
  });

  it("the register's sentence on canaries gives the count of its rows", () => {
    const counts = [...section(readme, "Workarounds in our code").matchAll(/PASS canaries: (\d+) workaround rows/g)].map((m) => Number(m[1]));
    expect(counts.length).toBeGreaterThan(0);
    for (const n of counts) expect(n).toBe(register.length);
  });

  it("the readers: a row's first cell, the ROWS block only", () => {
    const md = "# x\n\n## Workarounds in our code\n| Canary | P |\n|---|---|\n| `a-b` | G1 |\n| `c` | G2 |\n\n## Next\n| `d` | G3 |\n";
    expect(registerIds(md)).toEqual(["a-b", "c"]);
    const js = 'const ROWS = [\n  ["a-b", "x", 12,\n    ["f(1)"], ([a]) => a === "1"],\n  ["c", "y", 12, [], () => true],\n];\nconst PATCHED = [\n  ["0001-x.patch", "z", []],\n];\n';
    expect(canaryIds(`\n${js}`)).toEqual(["a-b", "c"]);
  });
});
