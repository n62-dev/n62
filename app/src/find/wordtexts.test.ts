// SPDX-License-Identifier: GPL-3.0-or-later
// R552 (F315): the short forms of the word ops take Settings › Numbers › Word (R194), so no text of find/functions.yaml may say
// "default 64" or "default unsigned"; each of the five names the setting.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { WORD_DEFINITIONS } from "../engine/wordOps.ts";

const here = dirname(fileURLToPath(import.meta.url));
const curated = (parse(readFileSync(join(here, "../../../find/functions.yaml"), "utf8")) as { functions: { id: string; desc: string }[] }).functions;
const wordOps = Object.keys(WORD_DEFINITIONS).map((n) => `fn:${n}`);

describe("the word ops' Find texts (find/functions.yaml)", () => {
  it("are the five of wordOps.ts", () => {
    expect(wordOps.length).toBe(5);
    for (const id of wordOps) expect(curated.some((f) => f.id === id)).toBe(true);
  });
  it("none says the default is 64 bits or unsigned; each names the word of Settings › Numbers", () => {
    for (const f of curated.filter((x) => wordOps.includes(x.id))) {
      expect(f.desc, f.id).not.toMatch(/default (64|unsigned)/i);
      expect(f.desc, f.id).toContain("the word of Settings › Numbers (64 bits, unsigned until set)");
    }
  });
});
