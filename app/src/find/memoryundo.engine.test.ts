// SPDX-License-Identifier: GPL-3.0-or-later
// R314: Memory's delete and Clear all have a one-level Undo (as Clear history has, R98): the entries of the deleted names
// are kept as the session's copy before the purge, and Undo replays them through the definitions path, at their old
// places in the log. Real Giac in this thread behind the port and the worker protocol (as session.homeuses.engine.test.ts).
import { describe, expect, it } from "vitest";
import { EngineCalc } from "../calc/engine.ts";
import { createRequestHandler } from "../engine/host.ts";
import { giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import type { Request, Response } from "../engine/protocol.ts";
import { WorkerEngine, type WorkerLike } from "../engine/workerEngine.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { Session } from "../state/session.svelte.ts";
import type { DefEntry } from "../engine/defs.ts";
import { forget, undoCopy, undoForget } from "./names.svelte.ts";
import { entriesOf, restoreDefs } from "./undoDefs.ts";

class InProcessWorker implements WorkerLike {
  onmessage: ((ev: { data: Response }) => void) | null = null;
  onerror: ((ev: { message?: string }) => void) | null = null;
  terminated = false;
  private handle = createRequestHandler(
    () => loadNodeGiac(),
    (r) => setTimeout(() => !this.terminated && this.onmessage?.({ data: r }), 0),
  );
  postMessage(msg: Request): void {
    setTimeout(() => void this.handle(msg), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** A session on the real engine with a:=5, b:=7, c:=9 stored, in that order. */
async function stored() {
  const engine = new WorkerEngine({ createWorker: () => new InProcessWorker() });
  const kv = fakeKv();
  const s = new Session(new EngineCalc(engine), kv);
  for (const x of ["a:=5", "b:=7", "c:=9"]) await s.submit(x, x);
  await s.refreshNames();
  const log = async (): Promise<string[]> => (await engine.definitions()).map((e) => e.name);
  const read = async (n: string): Promise<string | undefined> => {
    await s.submit(n, n);
    return s.home.at(-1)?.text;
  };
  return { s, kv, log, read };
}
const names = (s: Session): string[] => s.userNames.map((u) => u.name).sort();

/** G822: a CAS session with f:=x^2+y (a symbolic value: an `early` log entry) and then y:=3; `log` given, a start from it
 *  (the stored log replayed into a fresh engine, G3's order). */
async function casStored(log?: readonly DefEntry[]) {
  const defs = log ? { load: async () => log, save: () => {} } : undefined;
  const engine = new WorkerEngine({ createWorker: () => new InProcessWorker(), ...(log ? { defs } : {}) });
  const s = new Session(new EngineCalc(engine), fakeKv());
  s.setView("cas");
  if (!log) for (const x of ["f:=x^2+y", "y:=3"]) await s.submit(x, x);
  await s.refreshNames();
  const read = async (x: string): Promise<string | undefined> => {
    await s.submit(x, x);
    return s.cas.at(-1)?.text;
  };
  const entry = async (n: string): Promise<DefEntry | undefined> => (await engine.definitions()).find((e) => e.name === n);
  return { s, engine, read, entry };
}

/** What f and subst(f,x,1) read after y:=5, and then after purge(y) (f's own value, its free y as y). */
async function readsAfter(read: (x: string) => Promise<string | undefined>): Promise<string[]> {
  const out: (string | undefined)[] = [];
  await read("y:=5");
  out.push(await read("f"), await read("subst(f,x,1)"));
  await read("purge(y)");
  out.push(await read("f"), await read("subst(f,x,1)"));
  return out.map(String);
}

describe.skipIf(!giacAvailable())("R314: Memory's one-level Undo (real Giac)", () => {
  it("a deleted name comes back with its value, at its old place in the log", { timeout: 60_000 }, async () => {
    const { s, log, read } = await stored();
    expect(await log()).toEqual(["a", "b", "c"]);
    await forget(s, ["b"]);
    expect(names(s)).toEqual(["a", "c"]);
    expect(await log()).toEqual(["a", "c"]);
    expect(undoCopy(s)?.map((r) => r.entry.name)).toEqual(["b"]);
    expect(await undoForget(s)).toEqual({ back: ["b"], taken: [] });
    expect(names(s)).toEqual(["a", "b", "c"]);
    expect(await log()).toEqual(["a", "b", "c"]); // b between a and c again, not at the end
    expect(await read("b")).toBe("7");
    expect(undoCopy(s)).toBeNull();
  });

  it("Clear all, Undo: every name is back", { timeout: 60_000 }, async () => {
    const { s, log, read } = await stored();
    await forget(s, ["c", "b", "a"]);
    expect(names(s)).toEqual([]);
    expect(await log()).toEqual([]);
    expect(await undoForget(s)).toEqual({ back: ["a", "b", "c"], taken: [] });
    expect(await log()).toEqual(["a", "b", "c"]);
    expect([await read("a"), await read("c")]).toEqual(["5", "9"]);
  });

  it("control: a second delete replaces the copy (one level), Undo brings back the last only", { timeout: 60_000 }, async () => {
    const { s } = await stored();
    await forget(s, ["a"]);
    await forget(s, ["b"]);
    expect(await undoForget(s)).toEqual({ back: ["b"], taken: [] });
    expect(names(s)).toEqual(["b", "c"]);
    expect((await undoForget(s)).back).toEqual([]); // the copy went with the Undo
  });

  it("control: the next Enter drops the copy", { timeout: 60_000 }, async () => {
    const { s } = await stored();
    await forget(s, ["a"]);
    expect(undoCopy(s)).not.toBeNull();
    await s.submit("1+1", "1+1");
    expect(undoCopy(s)).toBeNull();
    expect(await undoForget(s)).toEqual({ back: [], taken: [] });
    expect(names(s)).toEqual(["b", "c"]);
  });

  it("control: a backup never holds it (nothing of the copy is written to the store)", { timeout: 60_000 }, async () => {
    const { s, kv } = await stored();
    const before = kv.writes.length;
    await forget(s, ["a"]);
    await new Promise((r) => setTimeout(r, 20));
    expect(kv.writes.slice(before)).toEqual([]);
    expect(JSON.stringify([...kv.data.values()])).not.toContain('"cmds"');
  });

  it("control: a name defined again after its delete is not overwritten by Undo", { timeout: 60_000 }, async () => {
    const { s, read } = await stored();
    await forget(s, ["a"]);
    await s.calc.home("a:=11", s.settings); // a definition that is not an Enter on the line (a Solve store, a library import): the copy stays
    await s.refreshNames();
    expect(await undoForget(s)).toEqual({ back: [], taken: ["a"] });
    expect(await read("a")).toBe("11");
    expect(undoCopy(s)).toBeNull();
  });

  // G822: an early entry (a symbolic value, set at a start while its names are free, G3) put back by Undo while one of
  // its names holds a value. The reads are compared with the session that never deleted f, not written down.
  describe("G822: Undo puts a symbolic value back as a start sets it", () => {
    it("control: no delete; f keeps x^2+y and its log entry", { timeout: 90_000 }, async () => {
      const { read, entry } = await casStored();
      expect((await entry("f"))?.early).toBe(true);
      const reads = await readsAfter(read);
      expect(reads[2]).toBe("x^2+y"); // y purged: f's own value
      expect(reads[3]).toBe("1+y");
    });

    it("delete f, Undo: f and subst(f,x,1) read as in the control, before and after y is purged", { timeout: 90_000 }, async () => {
      const control = await readsAfter((await casStored()).read);
      const { s, read, entry } = await casStored();
      const logged = await entry("f");
      await forget(s, ["f"]);
      expect(await undoForget(s)).toEqual({ back: ["f"], taken: [] });
      expect(await entry("f")).toEqual(logged); // the log entry is the one taken out
      expect(await readsAfter(read)).toEqual(control);
    });

    it("the replace Undo (R816, `over`): f goes back over a number as in the control", { timeout: 90_000 }, async () => {
      const control = await readsAfter((await casStored()).read);
      const { s, engine, read, entry } = await casStored();
      const rows = await entriesOf(engine, ["f"]);
      await read("f:=7");
      expect(await restoreDefs(engine, rows, true)).toEqual(["f"]);
      expect(await entry("f")).toEqual(rows[0]!.entry);
      expect(await readsAfter(read)).toEqual(control);
    });

    it("after Undo the engine agrees with a start from the log it holds", { timeout: 90_000 }, async () => {
      const { s, engine, read } = await casStored();
      await forget(s, ["f"]);
      await undoForget(s);
      const started = await casStored(await engine.definitions());
      expect(await started.entry("f")).toBeDefined();
      expect(await readsAfter(read)).toEqual(await readsAfter(started.read));
    });

    /** The reads of `after` in a fresh session of `view` after `setup`, with `name` deleted and put back by Undo first or not. */
    async function reads(view: "home" | "cas", setup: readonly string[], name: string, after: readonly string[], undo: boolean): Promise<string[]> {
      const engine = new WorkerEngine({ createWorker: () => new InProcessWorker() });
      const s = new Session(new EngineCalc(engine), fakeKv());
      s.setView(view);
      const read = async (x: string): Promise<string> => {
        await s.submit(x, x);
        const row = (view === "home" ? s.home : s.cas).at(-1);
        return `${row?.text} ${row?.status}`;
      };
      for (const x of setup) await read(x);
      await s.refreshNames();
      if (undo) {
        await forget(s, [name]);
        expect((await undoForget(s)).back).toEqual([name]);
      }
      const out: string[] = [];
      for (const x of after) out.push(await read(x));
      return out;
    }

    it("Home is hit too: b+1▶g, b:=3, delete g, Undo, b:=5: g reads as in the control", { timeout: 90_000 }, async () => {
      const args = ["home", ["b+1▶g", "b:=3"], "g", ["b:=5", "g", "purge(b)", "g"]] as const;
      const control = await reads(...args, false);
      expect(control[1]).toBe("6 done"); // b+1 with b=5
      expect(await reads(...args, true)).toEqual(control);
    });

    it("a name held while f is put back keeps its own value as stored (y:=z+1 stays z+1), and a held function its body", { timeout: 90_000 }, async () => {
      const args = ["cas", ["f:=g(x)+y", "g(t):=t^2", "y:=z+1", "z:=2"], "f", ["y", "g(3)", "f", "z:=7", "subst(f,x,1)", "purge(y)", "purge(g)", "f"]] as const;
      const control = await reads(...args, false);
      expect(control[0]).toBe("z+1 done");
      expect(await reads(...args, true)).toEqual(control);
    });

    it("control: Clear all, Undo: f and y back as in the control", { timeout: 90_000 }, async () => {
      const control = await readsAfter((await casStored()).read);
      const { s, read } = await casStored();
      await forget(s, ["f", "y"]);
      expect((await undoForget(s)).back.sort()).toEqual(["f", "y"]);
      expect(await readsAfter(read)).toEqual(control);
    });
  });
});

