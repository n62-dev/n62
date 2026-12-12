// SPDX-License-Identifier: GPL-3.0-or-later
// G847f1 (run 2138): every PARSE_BARE word is a parse error alone in the pinned Giac, and namePrint answers it without
// asking (Home's strict eval turned the bare read of LQ into the input's syntax error). Real Giac.
import { describe, expect, it } from "vitest";
import { askedBare, namePrint, PARSE_BARE } from "./names.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import type { Giac } from "./numeric.ts";

describe.skipIf(!giacAvailable())("PARSE_BARE (real Giac)", () => {
  it("each word is Giac's parse error alone, and namePrint never asks it", async () => {
    const L = await loadNodeGiac();
    const { giac } = L;
    const real = engineGiac(L);
    const refused = [...PARSE_BARE].filter((w) => {
      giac.clearMessages();
      return giac.eval(w) === "undef" && /syntax error/.test(giac.messages());
    });
    expect(refused).toEqual([...PARSE_BARE]);
    const asked: string[] = [];
    const counting: Giac = { ...real, eval: (s: string): string => (asked.push(s), real.eval(s)) };
    for (const w of PARSE_BARE) {
      expect(askedBare(w), w).toBe(true);
      expect(namePrint(counting, w), w).toBe(`'${w}'`);
    }
    expect(asked).toEqual([]);
  });
});
