// SPDX-License-Identifier: GPL-3.0-or-later
// R506f1: a generated file under find/_gen (gitignored, written by npm run index) is not there on a tree without the index,
// where typecheck and a plain npm test run. Source reads one only as a ?url import or an import.meta.glob (a missing file
// is then no module, not a build or type error); a static `import x from "…/_gen/…json"` fails on such a tree.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The `_gen` module references of a source's text that are neither a ?url import nor an import.meta.glob. */
export function badGenImports(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) continue;
    for (const m of line.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']*_gen\/[^"']*)["']/g)) {
      const path = m[1] ?? "";
      if (!/\?url$/.test(path)) out.push(path);
    }
  }
  return out;
}

describe("generated files are not imported statically (R506f1)", () => {
  it("the scan flags a static and a dynamic import, not a url import or a glob", () => {
    expect(badGenImports('import a from "../find/_gen/x.json";')).toEqual(["../find/_gen/x.json"]);
    expect(badGenImports('const a = await import("./_gen/x.json");')).toEqual(["./_gen/x.json"]);
    expect(badGenImports('import u from "./_gen/find-index.json?url";')).toEqual([]);
    expect(badGenImports('const g = import.meta.glob("../find/_gen/leaf-labels.json", { eager: true });')).toEqual([]);
  });
  it("no file under app/src imports a _gen file other than as a url or a glob", () => {
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(ts|svelte)$/.test(f) && !/\.test\.ts$/.test(f) && !f.split("/").includes("_gen"));
    const bad = files.flatMap((f) => badGenImports(readFileSync(join(src, f), "utf8")).map((p) => `${f}: ${p}`));
    expect(bad).toEqual([]);
  });
});
