// SPDX-License-Identifier: GPL-3.0-or-later
// R993: an allocation waits for the name store's start (state/nameStore.ts), and a start whose free test failed (a Cancel or a
// worker crash during the re-check) settles and is asked again before the next job; an allocation that fails gives our own
// line, and a row cancelled while it waits stays cancelled. Real modules, fresh for each test (the store is one per page).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Allocation, Calc, NamePair, UserName } from "../calc/port.ts";
import type { MathEngine } from "../engine/types.ts";
import { fakeKv } from "./fakeKv.ts";

const ΔT: NamePair = { display: "ΔT", engine: "DeltaT" };
const ours = (): boolean => false;
/** Giac's free test as the probes found it: mean and PI are Giac's, every other name is free. */
const giacFree = (ns: readonly string[]): boolean[] => ns.map((n) => n !== "mean" && n !== "PI");
/** A Calc with the stored names `stored` (the log holds DeltaT: ΔT's value). */
/** A task later: an allocation that does not wait for the start has its answer by then. */
const later = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const calcWith = (stored: string[]): Calc => ({ names: async () => stored.map((name) => ({ name, kind: "var" })) as UserName[] }) as unknown as Calc;

beforeEach(() => void vi.resetModules());

describe("R993: an allocation waits for the start", () => {
  it("ΔT asked before start() with the stored pair ΔT ↔ DeltaT keeps DeltaT (not fresh)", async () => {
    const { allocate, names } = await import("./nameStore.ts");
    const asked = allocate(calcWith(["DeltaT"]), "ΔT", ours);
    await later();
    await names.start(fakeKv([["names", [ΔT]]]), async (ns) => giacFree(ns));
    expect(await asked).toEqual({ pair: ΔT, fresh: false });
  });

  it("\\operatorname{mean} asked before start() is refused as Giac's own", async () => {
    const { allocate, names } = await import("./nameStore.ts");
    const asked = allocate(calcWith([]), "mean", ours);
    await later();
    await names.start(fakeKv([["names", []]]), async (ns) => giacFree(ns));
    expect(await asked).toEqual({ refused: { key: "parse.giacOwnName", name: "mean" } });
  });

  it("the free test fails closed before any engine answered: a commit's new pair is Giac's own until the re-check", async () => {
    const { names } = await import("./nameStore.ts");
    const { ownedNote } = await import("../engine/nameRegistry.ts");
    await names.commit([{ display: "σmax", engine: "sigmamax" }]);
    expect(ownedNote("sigmamax")).toBeDefined();
  });

  it("control: a start with no stored pairs (the seed); an allocation asked before it is fresh", async () => {
    const { allocate, names } = await import("./nameStore.ts");
    const asked = allocate(calcWith([]), "ΔT", ours);
    await later();
    const kv = fakeKv();
    await names.start(kv, async (ns) => giacFree(ns));
    expect(await asked).toEqual({ pair: ΔT, fresh: true });
    expect(kv.data.get("names")).toEqual([]);
  });
});

describe("R993: a failed start settles and is asked again", () => {
  it("a re-check that rejects once: the start settles, a later allocation succeeds, and the re-check runs again", async () => {
    const { allocate, names } = await import("./nameStore.ts");
    const { ownedNote } = await import("../engine/nameRegistry.ts");
    let fail = true;
    const asked: string[][] = [];
    const free = async (ns: readonly string[]): Promise<boolean[]> => {
      asked.push([...ns]);
      if (fail) {
        fail = false;
        throw new Error("EngineCancelled: cancelled");
      }
      return ns.map((n) => n !== "DeltaT"); // DeltaT is Giac's own now
    };
    await expect(names.start(fakeKv([["names", [ΔT]]]), free)).resolves.toBeUndefined();
    expect(await allocate(calcWith([]), "σmax", ours)).toEqual({ pair: { display: "σmax", engine: "sigmamax" }, fresh: true });
    await names.settle(); // (the next job's)
    expect(asked.filter((a) => a.includes("DeltaT"))).toHaveLength(2);
    expect(ownedNote("DeltaT")).toBe("⚠ ΔT is now Giac's own name");
    await names.settle(); // a re-check that answered is not asked again
    expect(asked.filter((a) => a.includes("DeltaT"))).toHaveLength(2);
  });

  it("through the session: the re-check that a Cancel stopped runs again before the next job", async () => {
    const { FakeCalc } = await import("../calc/fake.ts");
    const { Session } = await import("./session.svelte.ts");
    const log: string[] = [];
    let fail = true;
    class WorkerCalc extends FakeCalc {
      engine = {
        call: async (req: { type: string; names: string[] }) => {
          log.push(`free ${req.names.join(",")}`);
          if (fail) {
            fail = false;
            throw new Error("EngineCancelled: cancelled");
          }
          return { type: "giacFree", result: req.names.map(() => true) };
        },
      } as unknown as MathEngine; // (the worker's giacFree request only: state/nameStore.ts freeTestOf)
      override home(giac: string) {
        log.push(`home ${giac}`);
        return super.home(giac);
      }
    }
    const s = new Session(new WorkerCalc(), fakeKv([["names", [ΔT]]]));
    await expect.poll(() => log.length).toBe(1);
    await s.submit("1+1");
    await expect.poll(() => s.items.at(-1)?.status).toBe("done");
    expect(log).toEqual(["free DeltaT", "free DeltaT", "home 1+1"]);
  });
});

describe("R993: an allocation that fails", () => {
  /** A session whose allocation of ΔT is held until the test rejects it. */
  const enter = async () => {
    const { FakeCalc } = await import("../calc/fake.ts");
    const { Session } = await import("./session.svelte.ts");
    let reject: (e: Error) => void = () => undefined;
    let asked = false;
    class HeldCalc extends FakeCalc {
      override allocate(_display: string, _earlier?: readonly NamePair[]): Promise<Allocation> {
        asked = true;
        return new Promise((_, no) => (reject = no));
      }
    }
    const calc = new HeldCalc();
    const s = new Session(calc, fakeKv());
    await calc.ready();
    void s.submit("\\operatorname{\\Delta T}:=5");
    await expect.poll(() => asked).toBe(true);
    return { s, reject: (e: Error) => reject(e) };
  };

  it("gives our own line, never the error's text", async () => {
    const { t } = await import("../i18n/index.ts");
    const { s, reject } = await enter();
    reject(new Error("EngineCancelled: cancelled"));
    await expect.poll(() => s.items.at(-1)?.status).toBe("error");
    expect(s.items.at(-1)?.text).toBe(t("error.engine"));
  });

  it("a row cancelled while it waits stays cancelled", async () => {
    const { s, reject } = await enter();
    await s.cancel();
    reject(new Error("EngineCancelled: cancelled"));
    await new Promise((r) => setTimeout(r, 10));
    expect(s.items.at(-1)?.status).toBe("cancelled");
  });
});
