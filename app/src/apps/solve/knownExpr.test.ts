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
  copied: string[];
  kv: Map<string, unknown>;
  /** R367f2: what IndexedDB's put would refuse (structuredClone's DataCloneError, a Svelte state proxy in the record). */
  cloneErrors: string[];
}

describe.skipIf(!giacAvailable())("R367: Solve's knowns through Home's path", () => {
  let host: EngineHost;
  const settings = { ...defaultHomeSettings, digits: 12 }; // the engine's
  const appSettings = { digits: 12, angle: "rad", format: "std", decimalMark: "point" } as const; // the app's (R367f2: Home's ⚠ reads its format)
  beforeAll(async () => {
    host = await nodeHost();
  });
  const make = (o: { ans?: Chip; stored?: string[]; fns?: string[]; kv?: Map<string, unknown> } = {}): Rig => {
    const notices: string[] = [];
    const counts: string[] = [];
    const copied: string[] = [];
    const kv = o.kv ?? new Map<string, unknown>();
    const cloneErrors: string[] = [];
    // as IndexedDB's put: the record is cloned, and a value that does not clone is not written (kvPut aborts)
    const set = async (k: string, v: unknown): Promise<void> => {
      try {
        kv.set(k, structuredClone(v));
      } catch (e) {
        cloneErrors.push(`${k}: ${String(e)}`);
      }
    };
    const calc = {
      ready: async () => undefined,
      home: async (g: string, _s: unknown, chips?: Parameters<EngineHost["home"]>[3], _c?: unknown, valueOnly?: boolean) => host.home(g, settings, undefined, chips, valueOnly).result,
      solve: async (req: Parameters<EngineHost["solve"]>[0]) => host.solve(req, settings),
      unknowns: async (eqs: string[]) => host.unknowns(eqs),
    } as unknown as Calc;
    const h = {
      calc,
      settings: appSettings,
      kv: { get: async (k: string) => kv.get(k), set },
      userNames: [...(o.stored ?? []).map((name) => ({ name, kind: "var" })), ...(o.fns ?? []).map((name) => ({ name, kind: "fn" }))].map((u) => ({ ...u, preview: "", view: "home", time: 0 })),
      setEntry: () => undefined,
      copy: (text: string) => void copied.push(text),
      notice: (s: string) => void notices.push(s),
      count: (e: string) => void counts.push(e),
      ans: () => o.ans,
    } as unknown as AppHost;
    return { app: new SolveApp(h), notices, counts, copied, kv, cloneErrors };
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
    await r.app.copyValue("R"); // its confirmed digits, not the 12 shown (R367f1)
    expect(r.copied[0]).toMatch(/^1\.4142135623730950488016887/);
  });
  it("a non-real or non-number line keeps \"Not a number\" and the old value", async () => {
    const r = make();
    await ohm(r);
    await type(r, "R", "5");
    for (const bad of ["\\sqrt{-1}", "y", "\\ans", "\\frac{1}{"]) await type(r, "R", bad);
    expect(r.notices).toEqual(Array(4).fill("Not a number"));
    expect(r.app.value("R")).toBe("5");
    expect(r.app.known("R")).toEqual({ name: "R", value: "5" });
    // a store on the line is no value: the engine refuses it before it runs (valueOnly), so Home keeps no Q
    await type(r, "R", "7\\blacktriangleright Q");
    expect(r.notices).toHaveLength(5);
    expect(host.home("Q", settings).result.display).toBe("Q");
  });
  it("a store inside a stored program the line calls is refused before it runs: g(5) is no number, Home has no Q", async () => {
    // R367f1: before, the line's Giac text was searched for `:` and `;` only, so g(5) ran and stored Q = 5 unseen
    host.home("g(t):=Q:=t", settings);
    try {
      const r = make({ fns: ["g"] });
      await ohm(r);
      await type(r, "R", "5");
      await type(r, "R", "g(5)");
      expect(r.notices).toEqual(["Not a number"]);
      expect(r.app.value("R")).toBe("5");
      expect(host.home("Q", settings).result.display).toBe("Q");
    } finally {
      host.home("purge(g,Q)", settings);
    }
  });
  it("Copy of an entered known gives every digit the engine kept, as an answer's copy (1/3, 2π·50, 4700)", async () => {
    // derived: 1/3 to 40 digits; 100π = 314.15926535897932384626433832795028841971…, to the 39 digits Home's facts confirm
    // for it (as Home's own Copy of 2·π·50): …2884197 rounds to …288420, the trailing 0 dropped
    host.home("R:=4700", settings);
    try {
      const r = make({ stored: ["R"] });
      await ohm(r);
      await type(r, "I", "\\frac{1}{3}");
      await r.app.copyValue("I");
      await type(r, "V", "2\\pi\\cdot50");
      await r.app.copyValue("V");
      await r.app.copyValue("R"); // started from Home's 4700
      expect(r.copied).toEqual([`0.${"3".repeat(40)}`, "314.15926535897932384626433832795028842", "4700"]);
      await r.app.copyValue("V", true); // as shown: the settings' digits
      expect(r.copied.at(-1)).toBe("314.159265359");
    } finally {
      host.home("purge(R)", settings);
    }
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
    expect(rec.entered).toEqual({ R: { text: "1/3", facts: { exact: true, reliableDigits: null }, decimal: expect.stringMatching(/^0\.3{40}e0$/) } });
    const back = make({ kv: r.kv });
    await back.app.restore();
    expect(back.app.known("R")).toEqual({ name: "R", value: "1/3" });
    await back.app.copyValue("R"); // the kept digits come back with the record
    expect(back.copied).toEqual([`0.${"3".repeat(40)}`]);
    const { entered: _e, ...old } = rec;
    const oldKv = new Map<string, unknown>([["app.solve", old]]);
    const before = make({ kv: oldKv });
    await before.app.restore();
    expect(before.app.value("R")).toBe("0.333333333333");
    expect(before.app.known("R")).toEqual({ name: "R", value: "0.333333333333" });
  });
  it("an Ans with 8 confirmed digits shows only those, with the ⚠, and copies only those (R367f2)", async () => {
    // before R367f2: the row showed 1.41421356237 (12 digits, 4 unconfirmed) with no mark; Home draws √2's 8 digits 1.4142136
    const r = make({ ans: { value: "1.414213562373095048801688724209698078570", exact: false, reliableDigits: 8 } });
    await ohm(r);
    await type(r, "R", "\\ans");
    expect(r.notices).toEqual([]);
    expect(r.app.value("R")).toBe("1.4142136");
    expect(r.app.warned["R"]).toBe(true);
    expect(r.app.known("R").facts).toMatchObject({ exact: false, reliableDigits: 8 });
    await r.app.copyValue("R");
    expect(r.copied).toEqual(["1.4142136"]);
  });
  it("a solve waits for the line still in Home's path: 2π·50 then Solve at once gives V = 2·100π (R367f2)", async () => {
    // before R367f2: the solve took R's old value (0) and V = 0; R changed to 314.159265359 only after
    const r = make();
    await ohm(r);
    await type(r, "I", "2");
    r.app.selectUnknown("R");
    r.app.enter("num", "2\\pi\\cdot50"); // no wait
    r.app.selectUnknown("V");
    await r.app.solve();
    expect(r.app.value("R")).toBe("314.159265359");
    expect(r.app.value("V")).toBe("628.318530718");
  });
  it("Polynomial roots waits for the line too: X^2 = R with R = 1/4 entered at once gives ±0.5 (R367f2)", async () => {
    const r = make();
    r.app.define(0, "X^{2}=R");
    await r.app.refreshUnknowns();
    r.app.selectUnknown("R");
    r.app.enter("num", "\\frac{1}{4}"); // no wait
    r.app.selectUnknown("X");
    await r.app.polyRoots();
    expect(r.app.report?.roots).toEqual(["-0.5", "0.5"]);
  });
  it("a later line wins: 1/3 then 5 before the Home call returns leaves R = 5 (R367f2)", async () => {
    // before R367f2: the 1/3 came back after the 5 and replaced it
    const r = make();
    await ohm(r);
    r.app.selectUnknown("R");
    r.app.enter("num", "\\frac{1}{3}");
    r.app.enter("num", "5");
    await r.app.entering;
    expect(r.app.value("R")).toBe("5");
    expect(r.app.known("R")).toEqual({ name: "R", value: "5" });
    expect(r.app.entered).toEqual({});
    // and a refused line that returns late says nothing over the later value
    r.app.enter("num", "\\sqrt{-1}");
    r.app.enter("num", "7");
    await r.app.entering;
    expect(r.app.value("R")).toBe("7");
    expect(r.notices).toEqual([]);
  });
  it("an exact text with a capital letter goes to the engine as Home wrote it: Ei(1), never ei(1) (R367f2)", async () => {
    // before R367f2: the first E of the text became e, so the known was `ei(1)`, a name Giac does not know
    const r = make();
    await ohm(r);
    await type(r, "R", "\\operatorname{Ei}(1)");
    expect(r.notices).toEqual([]);
    expect(r.app.known("R").value).toBe("Ei(1)");
    expect(r.app.value("R")).toBe("1.89511781636"); // derived: Ei(1) = 1.8951178163559367554665209343…
    await type(r, "I", "1");
    r.app.selectUnknown("V");
    await r.app.solve();
    expect(r.app.value("V")).toBe("1.89511781636");
  });
  /** Vitest compiles runes for the server, where `$state` is a plain value; the browser's `$state` holds every nested
   *  object as a proxy, which structuredClone (IndexedDB's put) refuses. The entered knowns, held as the browser holds them. */
  const asBrowserState = (app: SolveApp): void => {
    const deep = <T extends object>(o: T): T =>
      new Proxy(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && typeof v === "object" ? deep(v as object) : v])) as T, {});
    app.entered = deep(app.entered);
  };
  it("a record with entered knowns clones as IndexedDB's put does, and a relaunch reads them back (R367f2)", async () => {
    // before R367f2: flush stored each Entered as a Svelte state proxy; structuredClone (IndexedDB's put) threw a
    // DataCloneError, and the whole app.solve record (equation, values, copies) was not written while the known existed
    const r = make({ ans: { value: "1.414213562373095048801688724209698078570", exact: false, reliableDigits: 8 } });
    await ohm(r);
    await type(r, "R", "2\\pi\\cdot50");
    await type(r, "I", "\\ans"); // an inexact Ans: ⚠, its facts in the record
    r.app.selectUnknown("V");
    asBrowserState(r.app);
    r.app.flush();
    await Promise.resolve();
    expect(r.cloneErrors).toEqual([]);
    const rec = r.kv.get("app.solve") as { slots?: { latex: string[] }; entered?: Record<string, unknown> } | undefined;
    expect(rec?.slots?.latex[0]).toBe("V=I\\cdot R");
    expect(Object.keys(rec?.entered ?? {}).sort()).toEqual(["I", "R"]);
    const back = make({ kv: r.kv });
    await back.app.restore();
    await back.app.refreshUnknowns();
    expect(back.app.unknowns).toEqual(["V", "I", "R"]);
    expect(back.app.value("R")).toBe("314.159265359");
    expect(back.app.known("R").value).toMatch(/pi/); // exact, never 314.159…
    expect(back.app.known("R").facts).toBeUndefined();
    expect(back.app.warned).toEqual({ I: true });
    expect(back.app.known("I").facts).toMatchObject({ exact: false, reliableDigits: 8 });
    // a record saved again after the relaunch clones too
    back.app.flush();
    await Promise.resolve();
    expect(back.cloneErrors).toEqual([]);
  });
  it("controls: a typed decimal stores and clones as today; a record without entered still reads (R367f2)", async () => {
    const r = make();
    await ohm(r);
    await type(r, "R", "4.7");
    r.app.flush();
    await Promise.resolve();
    expect(r.cloneErrors).toEqual([]);
    const rec = r.kv.get("app.solve") as { values: Record<string, string>; entered?: Record<string, unknown> };
    expect(rec.values["R"]).toBe("4.7");
    expect(rec.entered).toEqual({});
    const { entered: _e, ...old } = rec;
    const before = make({ kv: new Map<string, unknown>([["app.solve", old]]) });
    await before.app.restore();
    expect(before.app.known("R")).toEqual({ name: "R", value: "4.7" });
  });
});
