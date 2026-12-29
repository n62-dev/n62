// SPDX-License-Identifier: GPL-3.0-or-later
// R1030: the name is written n62, always lower case, as the logo. No text a user, a store or a visitor reads has the
// capital form: the en tables and the files below as a whole, the rest of app/src by its string literals (comments not).
import { readFileSync, readdirSync, statSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../../", import.meta.url);
const read = (p: string): string => readFileSync(new URL(p, ROOT), "utf8");
const under = (p: string): string[] =>
  statSync(new URL(p, ROOT)).isDirectory() ? readdirSync(new URL(`${p}/`, ROOT)).flatMap((f) => under(`${p}/${f}`)) : [p];

/** Built from two parts so that this file does not match itself. */
const OLD = new RegExp("\\bN" + "62\\b");

const WHOLE = [
  "android/app/src/main/res/values/strings.xml",
  "app/capacitor.config.ts",
  "app/index.html",
  "app/public/manifest.webmanifest",
  "app/public/samples",
  "app/package.json",
  "README.md",
  "CONTRIBUTING.md",
  "PRIVACY.md",
  "THIRD_PARTY.md",
  "logo/README.md",
  "tests/golden/README.md",
  "tests/core/SHOWCASE.md",
  "fastlane/metadata/android/en-US/title.txt",
  "fastlane/metadata/android/en-US/short_description.txt",
  "fastlane/metadata/android/en-US/full_description.txt",
  "fdroid",
  ".github/ISSUE_TEMPLATE",
  ".github/workflows/release.yml",
];

/** The string and template literals of a TypeScript file, each as written. */
function literals(path: string): string[] {
  const out: string[] = [];
  const walk = (n: ts.Node): void => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) out.push(n.text);
    ts.forEachChild(n, walk);
  };
  walk(ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true));
  return out;
}
/** A Svelte file without its comments. */
const bare = (path: string): string => read(path).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(^|\s)\/\/\s.*$/gm, "");

const hits = (path: string, text: string): string[] => text.split("\n").filter((l) => OLD.test(l)).map((l) => `${path}: ${l.trim().slice(0, 120)}`);

describe("the name is written n62 (R1030)", () => {
  const src = under("app/src").filter((p) => !/\.test\.ts$|\/_gen\//.test(p));
  const tables = src.filter((p) => /\/i18n\/en[A-Za-z]*\.ts$/.test(p));

  it("in every en table", () => {
    expect(tables.length).toBeGreaterThan(20);
    expect(tables.flatMap((p) => hits(p, read(p)))).toEqual([]);
  });

  it("in the launcher, the page, the repo's pages and the stores' texts", () => {
    expect(WHOLE.flatMap(under).flatMap((p) => hits(p, read(p)))).toEqual([]);
  });

  // Run 2586: it parses every source file and ran past the default 5 s on a loaded host.
  it("in every other string of app/src", { timeout: 60_000 }, () => {
    const found = src.flatMap((p) => {
      if (p.endsWith(".ts")) return hits(p, literals(p).join("\n"));
      if (p.endsWith(".svelte")) return hits(p, bare(p));
      return p.endsWith(".md") ? hits(p, read(p)) : [];
    });
    expect(found).toEqual([]);
  });
});
