// SPDX-License-Identifier: GPL-3.0-or-later
// G560 (F321): simplify of a root of a complex value Giac writes over a field with a primitive element trapped the WASM
// engine (RuntimeError: null function or function signature mismatch, or unreachable), in Home and in the CAS view,
// and a trap leaves the module unusable. Each input runs through the engine host as the app runs it; it must give a
// result or a refusal, never throw, and the next input must run on the same engine. Values: mpmath (tests/golden/oracle.py,
// precision.yaml g560-*): (1j**(1/3))**(1/3), (sqrt(2)+1j)**(1/2), (sqrt(2)+1j)**(1/3), (1j*sqrt(2))**(1/9).
import { describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { defaultCasSettings } from "./types.ts";

const HOME: [string, string][] = [
  ["simplify((i^(1/3))^(1/3))", "0.984807753012+0.173648177667*i"],
  ["simplify(((i*sqrt(2))^(1/3))^(1/3))", "1.02347054319+0.180465470724*i"],
  ["simplify((sqrt(2)+i)^(1/2))", "1.25424566372+0.398645986557*i"],
  ["simplify((sqrt(2)+i)^(1/3))", "1.17575141098+0.244659334366*i"],
];

describe.skipIf(!giacAvailable())("G560: simplify of a root of a complex algebraic value never traps the engine", () => {
  for (const [input, value] of HOME) {
    it(`Home ${input}`, async () => {
      const L = await loadNodeGiac(); // a fresh engine: a trap leaves the module unusable
      const host = new EngineHost(L.giac, L.bridge);
      let display = "";
      expect(() => (display = host.home(input, defaultHomeSettings).result.display), input).not.toThrow();
      // the value with its imaginary part, never the real part alone (a refusal would carry no number at all)
      expect(display).toBe(value);
      expect(host.home("1+1", defaultHomeSettings).result.display, "the next input on the same engine").toBe("2");
    }, 60_000);
  }

  // Giac's re() and im() of an algebraic number (_EXT) took its generator as real (patch 0079): Home showed i, Giac's
  // %%{[1,0]:[1,0,1]%%}, as an exact 0 and 1+i as 1. Which root the generator is, is Giac's choice, so the value here is
  // Giac's own evalf of it, read in the CAS view (derived); Home must show that number, never its real part alone.
  for (const input of ["%%{[1,0]:[1,0,1]%%}", "%%{[1,0]:[1,0,1]%%}+1", "%%{[1,0]:[1,0,-12,0,0,0,1920,0,9216,0,0,0,36864]%%}"]) {
    it(`Home ${input}`, async () => {
      const L = await loadNodeGiac();
      const host = new EngineHost(L.giac, L.bridge);
      const evalf = host.cas(`evalf(${input})`, defaultCasSettings).result.text;
      expect(evalf).toMatch(/i/);
      const r = host.home(input, defaultHomeSettings).result;
      expect(r.display, `exact ${r.exact ?? ""}`).toBe(evalf);
      expect(r.facts.exact, "a value read through evalf is not exact").toBe(false);
    }, 60_000);
  }

  it("CAS evalf(simplify((i^(1/3))^(1/3)))", async () => {
    const L = await loadNodeGiac();
    const host = new EngineHost(L.giac, L.bridge);
    let text = "";
    expect(() => (text = host.cas("evalf(simplify((i^(1/3))^(1/3)))", defaultCasSettings).result.text)).not.toThrow();
    expect(text).toBe("0.984807753012+0.173648177667*i");
    expect(host.cas("1+1", defaultCasSettings).result.text, "the next input on the same engine").toBe("2");
  }, 60_000);
});
