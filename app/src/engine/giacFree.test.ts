// SPDX-License-Identifier: GPL-3.0-or-later
// G394 (T1 of docs/archive/name-rules.md, sofia's re-check 3): Giac's free test on the real engine, through the engine
// host and the worker's request. Giac reads its own names as values when they are not stored (`PI` π, `DIGITS` 12,
// `epsilon` 1e-12, `inf` ∞, `MAX` undef, `mean` its function); `[X,evalf(X),type(X)]` prints `[X,X,identifier]` only for
// a free name. Expected values: the design note's T1 lists (smoke on the dev engine) and tests/engine/name-scan.txt.
import { describe, expect, it } from "vitest";
import { createRequestHandler } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, loadNodeGiac, nodeHost } from "./nodeGiac.ts";
import type { Response } from "./protocol.ts";
import { giacFree } from "./giacFree.ts";
import type { Giac } from "./numeric.ts";

// `pi` and `betad` too: state/names.test.ts injects them as Giac's (its free test's source is this list)
const GIACS = ["PI", "Pi", "DIGITS", "Digits", "epsilon", "inf", "MAX", "SIN", "ABS", "SIZE", "mean", "euler_gamma", "pi", "betad"];
const FREE = ["rate", "DeltaT", "omega_n", "Deltax_", "psia"];

describe.skipIf(!giacAvailable())("isGiacFree on the engine host (G394)", () => {
  it("is false for Giac's own names, true for free ones, one answer per name in order", async () => {
    const host = await nodeHost();
    expect(host.isGiacFree([...GIACS, ...FREE])).toEqual([...GIACS.map(() => false), ...FREE.map(() => true)]);
  });

  it("is true for a name the user stored (the user's own), and false for a word Giac reads as an operator or runs bare", async () => {
    const host = await nodeHost();
    host.home("rate:=5", defaultHomeSettings);
    expect(host.isGiacFree(["rate", "mod", "restart", "psia"])).toEqual([true, false, false, true]);
    expect(host.giac.eval("rate")).toBe("5"); // (asking ran nothing: restart was not evaluated)
  });

  it("is false for a stored name whose value no longer reads back as Giac's table holds it", async () => {
    const host = await nodeHost();
    host.home("rate:=5", defaultHomeSettings);
    host.home("f(x):=x^2", defaultHomeSettings);
    expect(host.isGiacFree(["rate", "f"])).toEqual([true, true]);
    // Giac's value of `rate` changes behind the table the host read (as a name Giac reads as its own after an engine
    // update: the stored entry says 5, the name read as typed gives Giac's value)
    host.giac.eval("rate:=7");
    expect(host.stored.get("rate")?.text).toBe("5");
    expect(host.isGiacFree(["rate", "f"])).toEqual([false, true]);
    expect(host.giac.eval("Digits")).toBe("12"); // (the read-back put Digits back)
  });

  it("answers the worker's giacFree request", async () => {
    const got: Response[] = [];
    const handle = createRequestHandler(() => loadNodeGiac(), (r) => void got.push(r));
    await handle({ id: 1, type: "init", baseUrl: "", replay: [] });
    await handle({ id: 2, type: "giacFree", names: ["PI", "rate"] });
    expect(got.at(-1)).toEqual({ id: 2, type: "giacFree", result: [false, true] });
  });
});

describe("giacFree reads Giac's printed list with giacPrint.ts (G394f1)", () => {
  /** A Giac that answers every list question with `answer` and counts the calls. */
  const fake = (answer: (input: string) => string): Giac & { calls: string[] } => {
    const calls: string[] = [];
    return { calls, eval: (input) => (calls.push(input), answer(input)), value: () => { throw new Error("not asked"); } };
  };
  it("reads a print with a space after the comma as one answer for all names, in one call", () => {
    const giac = fake(() => "[true, false]");
    expect(giacFree(giac, ["rate", "PI"])).toEqual([true, false]);
    expect(giac.calls).toHaveLength(1);
  });
  it("asks each name alone when the list does not read as one boolean per name", () => {
    const giac = fake((input) => (input.split("==").length > 2 ? "[[true],false]" : input.includes("rate") ? "[true]" : "[false]"));
    expect(giacFree(giac, ["rate", "PI"])).toEqual([true, false]);
    expect(giac.calls).toHaveLength(3);
  });
});
