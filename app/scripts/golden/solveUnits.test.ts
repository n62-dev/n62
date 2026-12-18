// SPDX-License-Identifier: GPL-3.0-or-later
// G522: the sweep's two helpers (the stage itself runs in the golden gate).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STAGES, unknownStages } from "./lib.ts";
import { scaleMismatch, times1000 } from "./solveUnits.ts";

const ok = (shown: string[], n: (number | undefined)[] = []) => ({ state: "ok", warn: false, shown, n });

describe("times1000", () => {
  it.each([["1", "1000"], ["0.0014", "1.4"], ["-5.5", "-5500"], ["3.4", "3400"], ["0", "0"], ["0.5", "500"], ["1e-3", "1"], ["0.0001", "0.1"]])("%s", (a, b) => {
    expect(times1000(a)).toBe(b);
  });
});

describe("scaleMismatch", () => {
  it("1000 × the plain answer passes, a wrong factor does not", () => {
    expect(scaleMismatch(ok(["1.25992104989"]), ok(["1259.92104989"]), 12)).toBeNull();
    expect(scaleMismatch(ok(["1.25992104989"]), ok(["1.25992104989"]), 12)).not.toBeNull();
  });
  it("compares on the digits both show (⚠ n), and a root of 0 or 1E-10", () => {
    expect(scaleMismatch(ok(["3.42857142857"], [undefined]), ok(["3428.57142857"], [undefined]), 12)).toBeNull();
    expect(scaleMismatch(ok(["3.4285714285714"], [14]), ok(["3428.57142857142857"], [12]), 14)).toBeNull();
    expect(scaleMismatch(ok(["0"]), ok(["0"]), 12)).toBeNull();
    expect(scaleMismatch(ok(["1E-10"]), ok(["1E-7"]), 12)).toBeNull();
  });
  it("ok, no root and ⚠ must be the same", () => {
    expect(scaleMismatch(ok(["1"]), { state: "no root found", warn: false, shown: [], n: [] }, 12)).toMatch(/no root found/);
    expect(scaleMismatch(ok(["1"]), { ...ok(["1000"]), warn: true }, 12)).toMatch(/⚠/);
  });
});

describe("the stage list (G522)", () => {
  it("STAGES is the want(\"…\") list of golden.ts", () => {
    const src = readFileSync(fileURLToPath(new URL("../golden.ts", import.meta.url)), "utf8");
    const wanted = [...src.matchAll(/\bwant\("([a-z0-9]+)"\)/g)].map((m) => m[1]);
    expect(wanted.length).toBeGreaterThan(10);
    expect([...wanted].sort()).toEqual([...STAGES].sort());
  });
  it("an ONLY name that is no stage is reported", () => {
    expect(unknownStages(["home", "solveunit", "units"])).toEqual(["solveunit"]);
    expect(unknownStages(["solveunits"])).toEqual([]);
  });
});
