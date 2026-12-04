// SPDX-License-Identifier: GPL-3.0-or-later
// R367: a Solve known takes an expression, Ans or a stored name through Home's path, and keeps its exact text and facts;
// a name with no Solve value starts at Home's stored value. Fails before R367: the line was a plain number only ("Not a
// number"), and R started at 0, so V = I·R with I = 2 gave V = 0. Expected values are derived (exact arithmetic):
// 2·(2π·50) = 200π = 628.318530718; 3·(1/3) = 1; 2·4700 = 9400; 10/2 = 5.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "../../engine/host.ts";
import { defaultHomeSettings } from "../../engine/homeEval.ts";
import { giacAvailable, nodeHost } from "../../engine/nodeGiac.ts";
import type { Calc } from "../../calc/port.ts";
import type { Chip } from "../../input/chips.ts";
import type { AppHost } from "../types.ts";
import { SolveApp } from "./app.svelte.ts";

interface Rig {
  app: SolveApp;
  notices: string[];
  counts: string[];
  kv: Map<string, unknown>;
}

describe.skipIf(!giacAvailable())("R367: Solve's knowns through Home's path", () => {
  let host: EngineHost;
  const settings = { ...defaultHomeSettings, digits: 12 };
  beforeAll(async () => {
    host = await nodeHost();
  });
  const make = (o: { ans?: Chip; stored?: string[]; kv?: Map<string, unknown> } = {}): Rig => {
    const notices: string[] = [];
    const counts: string[] = [];
    const kv = o.kv ?? new Map<string, unknown>();
    const calc = {
      ready: async () => undefined,
      home: async (g: string, s: typeof settings, chips?: Parameters<EngineHost["home"]>[3]) => host.home(g, s, undefined, chips).result,
      solve: async (req: Parameters<EngineHost["solve"]>[0]) => host.solve(req, settings),
      unknowns: async (eqs: string[]) => host.unknowns(eqs),
    } as unknown as Calc;
    const h = {
      calc,
      settings,
      kv: { get: async (k: string) => kv.get(k), set: async (k: string, v: unknown) => void kv.set(k, v) },
      userNames: (o.stored ?? []).map((name) => ({ name, kind: "var", preview: "", view: "home", time: 0 })),
      setEntry: () => undefined,
      copy: () => undefined,
      notice: (s: string) => void notices.push(s),
      count: (e: string) => void counts.push(e),
      ans: () => o.ans,
    } as unknown as AppHost;
    return { app: new SolveApp(h), notices, counts, kv };
  };
  /** E1 `V=I·R` on, in Num, V selected (to solve for). */
  const ohm = async (r: Rig): Promise<void> => {
    r.app.define(0, "V=I\\cdot R");
    await r.app.refreshUnknowns();
    expect(r.app.unknowns).toEqual(["V", "I", "R"]);
    r.app.selectUnknown("V");
  };
  const type = async (r: Rig, name: string, latex: string): Promise<void> => {
    r.app.selectUnknown(name);
    r.app.enter("num", latex);
    await r.app.entering;
  };

  it("2π·50 keeps π exact (the solve's text holds pi, not 314.159…), and V = 2·100π", async () => {
    const r = make();
    await ohm(r);
    await type(r, "R", "2\\pi\\cdot50");
    expect(r.notices).toEqual([]);
    expect(r.app.value("R")).toBe("314.159265359");
    expect(r.app.known("R").value).toMatch(/pi/);
    expect(r.app.known("R").value).not.toMatch(/314/);
    await type(r, "I", "2");
    r.app.selectUnknown("V");
    await r.app.solve();
    expect(r.app.report?.ok).toBe(true);
    expect(r.app.value("V")).toBe("628.318530718");
  });
  it("1/3 keeps 1/3: I = 3 gives V = 1, exact", async () => {
    const r = make();
    await ohm(r);
    await type(r, "R", "\\frac{1}{3}");
    expect(r.app.known("R")).toEqual({ name: "R", value: "1/3" });
    await type(r, "I", "3");
    r.app.selectUnknown("V");
    await r.app.solve();
    expect(r.app.value("V")).toBe("1");
    expect(r.app.warned["V"]).toBe(false);
  });
  it("a stored name takes Home's value, and Ans Home's last answer", async () => {
    host.home("R:=4700", settings);
    try {
      const r = make({ stored: ["R"], ans: { value: "1/7", exact: true } });
      r.app.define(0, "V=I\\cdot X");
      await r.app.refreshUnknowns();
      await type(r, "I", "R");
      expect(r.app.value("I")).toBe("4700");
      expect(r.app.known("I")).toEqual({ name: "I", value: "4700" });
      await type(r, "X", "\\ans");
      expect(r.app.known("X")).toEqual({ name: "X", value: "1/7" });
      expect(r.app.value("X")).toBe("0.142857142857");
      expect(r.notices).toEqual([]);
    } finally {
      host.home("purge(R)", settings);
    }
  });
  it("an inexact Ans keeps its confirmed digits as facts, so the solve moves it (G68f1)", async () => {
    const r = make({ ans: { value: "1.414213562373095048801688724209698078570", exact: false, reliableDigits: 39 } });
    await ohm(r);
    await type(r, "R", "\\ans");
    const k = r.app.known("R");
    expect(k.value).toMatch(/^1\.41421356237309504880/);
    expect(k.facts).toMatchObject({ exact: false, reliableDigits: expect.any(Number) });
  });
  it("a non-real or non-number line keeps \"Not a number\" and the old value", async () => {
    const r = make();
    await ohm(r);
    await type(r, "R", "5");
    for (const bad of ["\\sqrt{-1}", "y", "\\ans", "\\frac{1}{"]) await type(r, "R", bad);
    expect(r.notices).toEqual(Array(4).fill("Not a number"));
    expect(r.app.value("R")).toBe("5");
    expect(r.app.known("R")).toEqual({ name: "R", value: "5" });
    // a store on the line is no value: refused before the engine runs it, so Home keeps no Q
    await type(r, "R", "7\\blacktriangleright Q");
    expect(r.notices).toHaveLength(5);
    expect(host.home("Q", settings).result.display).toBe("Q");
  });
  it("Home's R = 4700 starts R in Num; I = 2 solves V = 9400; the counts hold every known and the entered one", async () => {
    host.home("R:=4700", settings);
    try {
      const r = make({ stored: ["R"] });
      await ohm(r);
      expect(r.app.value("R")).toBe("4700"); // before any edit
      await type(r, "I", "2");
      r.app.selectUnknown("V");
      await r.app.solve();
      expect(r.app.value("V")).toBe("9400");
      expect(r.counts.filter((c) => c === "known-set")).toHaveLength(2);
      expect(r.counts.filter((c) => c === "known-expr")).toHaveLength(1);
      expect(host.home("R", settings).result.display).toBe("4700"); // Home's R stays
    } finally {
      host.home("purge(R)", settings);
    }
  });
  it("controls: a typed decimal as today; an edit after Home's start is kept; the solve still unassigns Home's R", async () => {
    host.home("R:=4700", settings);
    try {
      const r = make({ stored: ["R"] });
      await ohm(r);
      await type(r, "R", "2.5");
      expect(r.app.known("R")).toEqual({ name: "R", value: "2.5" });
      expect(r.app.entered).toEqual({});
      await r.app.refreshUnknowns();
      expect(r.app.value("R")).toBe("2.5"); // the edit stays
      // solving for R itself: Home's 4700 is purged for the solve (withUnassigned), the guess is R's own value
      await type(r, "V", "10");
      await type(r, "I", "2");
      r.app.selectUnknown("R");
      await r.app.solve();
      expect(r.app.value("R")).toBe("5");
      expect(host.home("R", settings).result.display).toBe("4700");
    } finally {
      host.home("purge(R)", settings);
    }
  });
  it("the entered text and facts are stored and read back; a record from before R367 still reads", async () => {
    const r = make();
    await ohm(r);
    await type(r, "R", "\\frac{1}{3}");
    r.app.flush();
    await Promise.resolve();
    const rec = r.kv.get("app.solve") as { entered?: Record<string, unknown> };
    expect(rec.entered).toEqual({ R: { text: "1/3", facts: { exact: true, reliableDigits: null } } });
    const back = make({ kv: r.kv });
    await back.app.restore();
    expect(back.app.known("R")).toEqual({ name: "R", value: "1/3" });
    const { entered: _e, ...old } = rec;
    const oldKv = new Map<string, unknown>([["app.solve", old]]);
    const before = make({ kv: oldKv });
    await before.app.restore();
    expect(before.app.value("R")).toBe("0.333333333333");
    expect(before.app.known("R")).toEqual({ name: "R", value: "0.333333333333" });
  });
});
