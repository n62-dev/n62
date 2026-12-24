// SPDX-License-Identifier: GPL-3.0-or-later
// G182 (F178): a value whose literal is past MAX_EVAL_DIGITS was compared at P and P + 20 and cannot be raised further
// (G141): its why says so (`pastCap`), never "evaluated once, nothing to compare" (`once`). Real Giac; skipped without a build.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { whyLine } from "../clipboard/whyLine.ts";
import type { HistoryItem } from "../state/session.svelte.ts";

describe.skipIf(!giacAvailable())("G182: the why of a value past the cap (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const line = (input: string): string | null => {
    const r = home(input);
    return whyLine({ id: 1, latex: input, status: "done", resultLatex: "", text: r.display, approximate: true, startedAt: 0, facts: r.facts } as HistoryItem, { mark: "⚠", warn: r.facts.warn }, 12);
  };

  // the cases: a 10^-1000 term and G141f1's 10^-600 (derived: 10^1200 is a 1201-digit literal, past the cap of 1000)
  for (const input of ["atanh(10^-1000)", "(1-cos(10^-600))*10^1200+1"]) {
    it(`${input}: ⚠ unchecked, why pastCap and not once, the line names the cap`, () => {
      const r = home(input);
      expect(r.facts.warn).toBe("unchecked");
      expect(r.facts.why).toEqual({ pastCap: true });
      expect(line(input)).toBe("⚠ more than 1000 digits: compared at two precisions only, not raised further");
    });
  }

  // G903 (nightly 339, F573 (1)): asinh(acos(2)-2^(10!)) showed ≈ with half its imaginary part (1.48E-1092378 for 2.96E-1092378): 2^(10!)
  // is past powLimit, so the float path read it at W and W + 20 only, both of which leave half of it. The float path starts
  // its reads where the exact path does (literalStart); past the cap (derived: 2^(10!) has 1092378 digits) a value with a part lost to the
  // cancellation is refused in our words, never shown under ⚠ with wrong digits (partsLost, literalPrec.ts, G903f1): a part is lost when it
  // is smaller than the largest part of its element by more than the working digits S of the read, or when the imaginary part is zero where
  // Giac's own value has noise; a lone tiny real part is no loss (pi/2^3628800 is right). 2^200000 leaves no part at all, and Giac's own im
  // is noise (-6E-31), which the display zeroes
  for (const input of ["asinh(acos(2)-2^(10!))", "asinh(acos(2)-2^(factorial(10)))", "asinh(acos(2)-2^3628800)", "asinh(acos(2)-2^200000)"]) {
    it(`${input}: refused, no value shown (G903)`, () => {
      const r = home(input);
      expect(r.ok).toBe(false);
      expect(r.error).toBe("noValue");
      expect(r.display).toBe("No value found");
    });
  }
  // the controls: no part is lost to the cancellation, so ⚠ unchecked with the right value (mpmath, derived: 2^1000000 = 9.9006562293E301029)
  for (const [input, display] of [["1+2^1000000", "9.9006562293E301029"], ["asinh(2^200000)", "138630.129259"]] as const) {
    it(`${input}: ⚠ unchecked, why pastCap, the right value (G903 control)`, () => {
      const r = home(input);
      expect(r.ok).toBe(true);
      expect(r.display).toBe(display);
      expect(r.facts.warn).toBe("unchecked");
      expect(r.facts.why).toEqual({ pastCap: true });
    });
  }
  it("a power of two with a few digits stays ≈ with the right imaginary part (G903 control)", () => {
    // derived: 2^100 has 31 digits, below the cap; mpmath: -70.0078652366+1.03889659871E-30*i
    const r = home("asinh(acos(2)-2^100)");
    expect(r.facts.warn).toBeUndefined();
    expect(r.display).toBe("-70.0078652366+1.03889659871E-30*i");
  });

  it("a value evaluated once still says so (a float in a symbolic result, Home and CAS)", () => {
    expect(home("evalf(x-0.54764225985)").facts.why).toEqual({ once: true });
    expect(host.cas("evalf(x-0.54764225985)", defaultCasSettings).result.facts.why).toEqual({ once: true });
    expect(line("evalf(x-0.54764225985)")).toBe("⚠ evaluated once, nothing to compare");
  });

  // homeEval.ts:480: an input that stores runs once (whyOf(…, null)); the stored c is an unchecked float
  it("an input that runs once says so", () => {
    home("c:=evalf(1/3)");
    home("inc(x):={c:=c+1;c}");
    expect(home("inc(1)").facts.why?.once).toBe(true);
    expect(line("inc(1)")).toContain("⚠ evaluated once, nothing to compare");
  });

  it("an input that runs once keeps once beside a past-the-cap term", () => {
    // exact d: the term past the cap is the only warn, and the input still ran once
    home("d:=0");
    home("bump(x):={d:=d+1;d}");
    expect(home("bump(1)+atanh(10^-1000)").facts.why).toEqual({ once: true, pastCap: true });
  });
});
