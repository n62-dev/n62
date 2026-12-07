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

const GIACS = ["PI", "Pi", "DIGITS", "Digits", "epsilon", "inf", "MAX", "SIN", "ABS", "SIZE", "mean", "euler_gamma"];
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

  it("answers the worker's giacFree request", async () => {
    const got: Response[] = [];
    const handle = createRequestHandler(() => loadNodeGiac(), (r) => void got.push(r));
    await handle({ id: 1, type: "init", baseUrl: "", replay: [] });
    await handle({ id: 2, type: "giacFree", names: ["PI", "rate"] });
    expect(got.at(-1)).toEqual({ id: 2, type: "giacFree", result: [false, true] });
  });
});
