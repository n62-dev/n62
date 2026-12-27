// SPDX-License-Identifier: GPL-3.0-or-later
// R1081 (F622): the mark of an exact value written whole. Expected values are derived (mathematically provable decimal
// expansions). Beside text.test.ts, which is at its size limit.
import { describe, expect, it } from "vitest";
import { ZERO_VALUE, type ComplexValue } from "../engine/format.ts";
import { decimalFromRational } from "../engine/rational.ts";
import { copyMark, sessionCsv, sessionText, type CopySource } from "./text.ts";
import type { DisplayContext } from "../state/displayMode.ts";

const CTX: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };

const ratio = (p: bigint, q: bigint): ComplexValue => ({ re: decimalFromRational(p, q), im: ZERO_VALUE });
const done = (o: Partial<CopySource>): CopySource => ({ latex: "x", status: "done", text: "", ...o });

describe("R1081: an exact rational whose decimal ends, written whole, is marked =", () => {
  // F = N_A·e, exact (SI 2019): 120606665154137523/1250000000000 = 96485.3321233100184 (derived), 18 digits, over the 12 shown
  const q = (p: bigint, d: bigint, o: Partial<CopySource> = {}): CopySource =>
    done({ view: "home", value: ratio(p, d), facts: { exact: true, reliableDigits: null }, rational: { n: String(p), d: String(d) }, full: `${p}/${d}`, fullExact: true, ...o });
  const faraday = (o: Partial<CopySource> = {}): CopySource => q(120606665154137523n, 1250000000000n, { latex: "F", ...o });
  const F = "96485.3321233100184";
  it("F: copyMark =, the session line and the CSV mark =", () => {
    expect(copyMark(faraday(), CTX)).toEqual({ mark: "=" });
    expect(sessionText([faraday()], {}, CTX)).toBe(`F = ${F}`);
    expect(sessionCsv([faraday()], {}, CTX).split("\r\n")[1]).toBe(`F,${F},=,,`);
  });
  it("1/2^20 (14 digits, derived) = and 1/8 =", () => {
    expect(copyMark(q(1n, 1048576n), CTX)).toEqual({ mark: "=" });
    expect(copyMark(q(1n, 8n), CTX)).toEqual({ mark: "=" });
  });
  it("controls: 1/3 (40 digits), 1/2^58 (41, cut), an inexact input (G919) and a lost σ keep their marks", () => {
    expect(copyMark(q(1n, 3n), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(q(1n, 2n ** 58n), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(faraday({ rational: undefined, inexactInput: true }), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(faraday({ facts: { exact: true, reliableDigits: null, why: { sigmaLost: ["a"] } } }), CTX)?.mark).toBe("⚠");
  });
});
