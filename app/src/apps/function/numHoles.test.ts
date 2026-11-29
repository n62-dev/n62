// SPDX-License-Identifier: GPL-3.0-or-later
// G810 (F66): the Function app asks each Num cell and the trace y with the number in place of x (definitionAt), so row 0
// of a default table has no value for x/x, where subst(x/x,x=0) let Giac simplify to 1 first. The real engine answers.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EngineHost } from "../../engine/host.ts";
import { defaultHomeSettings, type HomeSettings } from "../../engine/homeEval.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "../../engine/nodeGiac.ts";
import type { TableRequest } from "../../engine/types.ts";
import type { AppHost } from "../types.ts";
// the app imports the page brightness, which reads the document
vi.mock("../../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./app.svelte.ts";

describe.skipIf(!giacAvailable())("G810: Num and the trace at a hole", () => {
  let engine: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    engine = new EngineHost(engineGiac(L), L.bridge);
  });
  const make = (): FunctionApp => {
    const settings = { ...defaultHomeSettings, format: "std", decimalMark: "point", groupSep: "thin" };
    const calc = { ready: async () => undefined, table: async (r: TableRequest, s: HomeSettings) => engine.table(r, s) };
    const h = { calc, kv: { get: async () => undefined, set: async () => undefined }, settings, userNames: [], setEntry: () => undefined, copy: () => undefined, notice: () => undefined };
    return new FunctionApp(h as unknown as AppHost);
  };
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 50));

  it("Num: x/x at x = 0 has no number, at x = 0.1 it is 1; 1/x at 0 stays infinity", async () => {
    const app = make();
    app.define(0, "\\frac{x}{x}");
    app.define(1, "\\frac{1}{x}");
    app.show("num");
    await tick();
    expect(app.numXs[0]).toBe("0");
    const hole = app.numCell(0, 0);
    expect(hole).toBeDefined();
    expect(hole?.value).toBeUndefined();
    expect(app.fmt(hole)).not.toBe("1");
    expect(app.numCell(1, 0)?.display).toBe("1");
    expect(app.numCell(0, 1)).toMatchObject({ ok: true, kind: "infinity" });
  });

  it("the trace y of x/x-(x-12) at x = 0 has no number (13 before)", async () => {
    const app = make();
    app.define(0, "\\frac{x}{x}-\\left(x-12\\right)");
    app.trace.x = "0";
    app.show("plot");
    await tick();
    expect(app.traceY).toBeDefined();
    expect(app.traceY?.value).toBeUndefined();
    expect(app.fmt(app.traceY)).not.toBe("13");
  });

  it("G810f1: the trace y at the x a Root left (the engine's E text, 1.25E-5) with E stored is the value at that number", async () => {
    engine.home("E:=2", defaultHomeSettings);
    try {
      const app = make();
      app.define(0, "x\\times 10^{5}");
      app.trace.x = "1.25E-5"; // as Root sets it (r.x.display) and the store keeps it
      app.show("plot");
      await tick();
      // 1.25E-5·10⁵ = 1.25; read as LaTeX, 1.25·E−5 with E = 2 gave (2.5−5)·10⁵ = -250000
      expect(app.traceY).toMatchObject({ ok: true, display: "1.25" });
    } finally {
      engine.eval("purge(E)");
    }
  });
});
