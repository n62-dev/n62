// SPDX-License-Identifier: GPL-3.0-or-later
// R370: a Function slot that compiles is the engine's function F1(x):=… (apps/slotDefs.ts slotCommand), so Home and CAS call
// it by name, `\operatorname{F1}\left(2.5\right)` as Vars inserts it, on the real engine as Home reads an entry with the
// session's names (input/entry.ts giacOfEntry). Expected values derived: 2.5² + 1 = 7.25; 2³ = 8; t² + 1 for a free t; F = 10
// typed apart from 1 is the product F·1·2.5 = 25 (R354, R355). A slot cleared gives what a free name gives (step 1, recorded
// on phase-1 with no slot F9: Home and CAS both answer `F9(5/2)`, a result holding the free name): `F1(5/2)`, no stale 7.25.
import { beforeAll, describe, expect, it } from "vitest";
import { applyDefChanges, userNamesOf, type DefEntry } from "../engine/defs.ts";
import { EngineHost } from "../engine/host.ts";
import { defaultHomeSettings } from "../engine/homeDefaults.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import { defaultCasSettings } from "../engine/types.ts";
import { giacOfEntry } from "../input/entry.ts";
import { latexToGiacInfo } from "../input/latex-to-giac.ts";
import { compileDefinition } from "./function/compile.ts";
import type { Session } from "../state/session.svelte.ts";
import { CalcCancelled } from "../calc/port.ts";
import { callsSlot, setSlot, slotCommand, SLOT_FUNCTIONS } from "./slotDefs.ts";

const S = { ...defaultHomeSettings, angle: "rad" as const };
const CALL = "\\operatorname{F1}\\left(2.5\\right)";

describe("R370: the slot commands and the call count's test", () => {
  it("F1…F9, then F0, as the app names its slots", () => {
    expect(SLOT_FUNCTIONS).toEqual(["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F0"]);
  });
  it("a definition in x, or a purge for a slot with no function", () => {
    expect(slotCommand("F1", "x^2+1")).toBe("F1(x):=x^2+1");
    expect(slotCommand("F0", "")).toBe("purge(F0)");
  });
  it("a line calls a slot when a set slot (a function of the log) is called; F·1·(2.5), an unset slot, a value F1 are none", () => {
    const fn = { name: "F1", kind: "fn" as const, preview: "", view: "home" as const, time: 0 };
    expect(callsSlot("F1(2.5)", [fn])).toBe(true);
    expect(callsSlot("1+F1(2)*3", [fn])).toBe(true);
    expect(callsSlot("F*1*(2.5)", [fn])).toBe(false);
    expect(callsSlot("F1(2.5)", [])).toBe(false);
    expect(callsSlot("F1(2.5)", [{ ...fn, kind: "var" }])).toBe(false);
    expect(callsSlot("f(2)", [{ ...fn, name: "f" }])).toBe(false);
  });
});

describe.skipIf(!giacAvailable())("R370: F1 set in the Function app, called from Home and CAS (real Giac)", () => {
  let h: EngineHost;
  let log: DefEntry[] = [];
  const set = (name: string, latex: string): void => void (log = applyDefChanges(log, h.home(slotCommand(name, compileDefinition(latex).giac), S).defs));
  const home = (latex: string): string => h.home(giacOfEntry(latex, "home", { names: userNamesOf(log) }).giac, S).result.display;
  const cas = (latex: string): string => {
    const r = h.cas(giacOfEntry(latex, "cas", { names: userNamesOf(log) }).giac, defaultCasSettings).result;
    return r.ok ? r.text : `error ${r.error}`;
  };
  beforeAll(async () => {
    const L = await loadNodeGiac();
    h = new EngineHost(engineGiac(L), L.bridge);
  });

  it("the registry's free test passes for F1…F0 before a slot is set ([F1,evalf(F1),type(F1)] prints [F1,F1,identifier])", () => {
    expect(SLOT_FUNCTIONS.map((n) => h.eval(`[${n},evalf(${n}),type(${n})]`).output)).toEqual(SLOT_FUNCTIONS.map((n) => `[${n},${n},identifier]`));
    expect(h.isGiacFree(SLOT_FUNCTIONS)).toEqual(SLOT_FUNCTIONS.map(() => true));
  });

  it("F1 = x²+1: Home F1(2.5) = 7.25, CAS F1(t) = t^2+1, one fn entry; edited to x³: F1(2) = 8; a relaunch keeps it; cleared: F1(5/2)", { timeout: 60_000 }, async () => {
    log = [];
    set("F1", "x^{2}+1");
    expect(userNamesOf(log).map((n) => `${n.kind} ${n.name}`)).toEqual(["fn F1"]);
    expect(log[0]?.cmds).toEqual(["F1(x):=x^2+1"]);
    expect(home(CALL)).toBe("7.25");
    expect(cas("\\operatorname{F1}\\left(t\\right)")).toBe("t^2+1");
    expect(h.isGiacFree(["F1"])).toEqual([true]); // the user's own now: the start's re-check never says "Giac's own"
    set("F1", "x^{3}");
    expect(userNamesOf(log).map((n) => n.name)).toEqual(["F1"]);
    expect(home("\\operatorname{F1}\\left(2\\right)")).toBe("8");
    // a relaunch: a fresh engine replays the log
    const L = await loadNodeGiac();
    h = new EngineHost(engineGiac(L), L.bridge);
    h.restore(log);
    expect(home("\\operatorname{F1}\\left(2\\right)")).toBe("8");
    set("F1", "");
    expect(userNamesOf(log)).toEqual([]);
    expect(home(CALL)).toBe("F1(5/2)");
    expect(home("\\operatorname{F9}\\left(2.5\\right)")).toBe("F9(5/2)"); // step 1: a free name's call
    expect(cas(CALL)).toBe("F1(5/2)");
  });

  it("controls: F, 1, (2.5) typed apart with F = 10 is the product 25; a Home f(x):= beside F1; x_{1} a name; Solve refuses the token", () => {
    log = [];
    set("F1", "x^{2}+1");
    log = applyDefChanges(log, h.home(giacOfEntry("F:=10", "home").giac, S).defs);
    expect(home("F1\\left(2.5\\right)")).toBe("25");
    log = applyDefChanges(log, h.home(giacOfEntry("f\\left(x\\right):=x+1", "home", { names: userNamesOf(log) }).giac, S).defs);
    expect(home("f\\left(2\\right)")).toBe("3");
    expect(home(CALL)).toBe("7.25");
    expect(giacOfEntry("x_{1}", "home").giac).toBe("x_1");
    expect(() => latexToGiacInfo("\\operatorname{F1}")).toThrow("read in Home and CAS only"); // Solve's read (no registry): R356's refusal stays
  });

  it("G912: a slot whose new definition is refused (g reads x, F1's parameter) is purged: F1(2.5) is never the old slot's 7.25", async () => {
    log = [];
    log = applyDefChanges(log, h.home("g(t):=t+x", S).defs);
    const session = {
      settings: S,
      userNames: [],
      kv: { get: async () => undefined, set: async () => undefined },
      calc: { ready: async () => undefined, names: async () => userNamesOf(log), home: async (g: string) => { const r = h.home(g, S); log = applyDefChanges(log, r.defs); return r.result; } },
      refreshNames: async () => undefined,
    } as unknown as Session;
    expect(await setSlot(session, "F1", "x^2+1")).toBe(""); // R1088f1: accepted
    expect(home(CALL)).toBe("7.25");
    expect(await setSlot(session, "F1", "g(1)")).toContain("g reads x");
    expect(userNamesOf(log).map((n) => n.name)).toEqual(["g"]);
    expect(home(CALL)).toBe("F1(5/2)");
    await setSlot(session, "F1", "x^2");
    expect(home(CALL)).toBe("6.25");
    // R1088f1: a job that gives no answer decides nothing
    const cancelled = { ...session, calc: { ...session.calc, home: async () => Promise.reject(new CalcCancelled()) } } as unknown as Session;
    expect(await setSlot(cancelled, "F1", "x^3")).toBeUndefined();
  });
});
