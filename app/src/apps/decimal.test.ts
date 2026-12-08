// SPDX-License-Identifier: GPL-3.0-or-later
// R371f1: parseDec bounds the exponent as a number (|e| ≤ 9999), so no 10n power or run of padding zeros can hang.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppHost } from "./types.ts";
vi.mock("../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./function/app.svelte.ts";
import { decText, parseDec } from "./decimal.ts";

afterEach(() => vi.useRealTimers());

describe("R371f1: parseDec's exponent", () => {
  it("1e9999 and 1e-9999 are numbers", () => {
    expect(parseDec("1e9999")).toEqual({ m: 10n ** 9999n, scale: 0 });
    expect(parseDec("1e-9999")).toEqual({ m: 1n, scale: 9999 });
  });
  it("past four digits it is undefined, and returns at once", () => {
    const t = Date.now();
    for (const s of ["1e10000", "1e-10000", "1e999999999", "1e-999999999", "1e+99999999999999999999", "2.5e-99999999"]) expect(parseDec(s)).toBeUndefined();
    expect(Date.now() - t).toBeLessThan(500);
  });
  it("leading zeros of the exponent are no digits", () => {
    expect(parseDec("1e00012")).toEqual(parseDec("1e12"));
    expect(parseDec("1e-00012")).toEqual(parseDec("1e-12"));
  });
  it("a fraction's own digits do not count against the exponent", () => {
    expect(decText(parseDec("1.5e3") as never)).toBe("1500");
  });
});

describe("R371f1: Num's Start", () => {
  it("1e999999999 gives the not-a-number notice and Start stays", async () => {
    const notices: string[] = [];
    const h = {
      settings: { digits: 12, angle: "rad", format: "std" },
      calc: { ready: async () => undefined },
      kv: { get: async () => undefined, set: async () => undefined },
      userNames: [],
      setEntry: () => undefined,
      copy: () => undefined,
      notice: (s: string) => void notices.push(s),
    };
    const app = new FunctionApp(h as unknown as AppHost);
    const before = app.num.start;
    app.enter("num", "1e999999999");
    await vi.waitFor(() => expect(notices).toHaveLength(1)); // R367: no plain number: Home's path (this fake has none)
    expect(app.num.start).toBe(before);
    app.enter("num", "1e-999999999");
    await vi.waitFor(() => expect(notices).toHaveLength(2));
  });
});
