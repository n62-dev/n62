// SPDX-License-Identifier: GPL-3.0-or-later
// G863 (A294): the page fetches and compiles the engine's wasm as the app starts, before the first frame, hands the
// module to the worker with `init` and keeps it for every restart (stand-in worker, real compile of an empty module).
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCalc } from "../calc/index.ts";
import type { Request, Response } from "./protocol.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { WorkerEngine } from "./workerEngine.ts";

const two = { ok: true, display: "2", path: "exact", approximate: false, exactMs: 1, totalMs: 1, facts: { exact: true, reliableDigits: null }, full: "2" } as const;

let workers: StandIn[] = [];

/** Answers init and Home ("2"); `crash()` is a worker error event. */
class StandIn {
  onmessage: ((ev: { data: Response }) => void) | null = null;
  onerror: ((ev: { message?: string }) => void) | null = null;
  posted: Request[] = [];
  terminated = false;
  constructor() {
    workers.push(this);
  }
  postMessage(msg: Request): void {
    this.posted.push(msg);
    setTimeout(() => {
      if (this.terminated) return;
      if (msg.type === "init") this.onmessage?.({ data: { id: msg.id, type: "ready", instantiateMs: 1, initMs: 1, replayMs: 0 } });
      else if (msg.type === "home") this.onmessage?.({ data: { id: msg.id, type: "home", result: two, defs: [] } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** The smallest wasm module: magic and version. */
const EMPTY = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

function stubPage(answer: () => Promise<globalThis.Response> = async () => new globalThis.Response(EMPTY, { headers: { "content-type": "application/wasm" } })) {
  workers = [];
  const fetched = vi.fn((_url: string) => answer());
  const frame = vi.fn();
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("Worker", StandIn);
  vi.stubGlobal("requestAnimationFrame", frame);
  vi.stubGlobal("location", { href: "http://app.test/", search: "" });
  return { fetched, frame };
}

const inits = () => workers.map((w) => w.posted.filter((m) => m.type === "init"));
const moduleOf = (w: StandIn): unknown => (w.posted[0] as { module?: unknown }).module;

describe("WorkerEngine: the wasm is compiled by the page as the app starts (G863)", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("createCalc asks for the wasm at once, before any frame (main.ts calls it before mount)", () => {
    const { fetched, frame } = stubPage();
    createCalc();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0]?.[0]).toMatch(/engine\/giac\.wasm$/);
    expect(frame).not.toHaveBeenCalled();
  });

  it("init carries the compiled module and stays first; a crash's and a Cancel's restart reuse it", async () => {
    const { fetched } = stubPage();
    const engine = new WorkerEngine({ baseUrl: "http://app.test/" });
    // a call made before the module is there
    const answer = engine.home("1+1", defaultHomeSettings);
    await expect(answer).resolves.toMatchObject({ display: "2" });
    await engine.ready();
    expect(workers[0]!.posted.map((m) => m.type)).toEqual(["init", "home"]);
    expect(moduleOf(workers[0]!)).toBeInstanceOf(WebAssembly.Module);
    workers[0]!.onerror?.({ message: "boom" });
    await engine.ready();
    await engine.cancel();
    expect(inits().map((i) => i.length)).toEqual([1, 1, 1]);
    for (const w of workers) expect(moduleOf(w)).toBe(moduleOf(workers[0]!));
    expect(fetched).toHaveBeenCalledTimes(1);
    engine.dispose();
  });

  it("a Cancel before the module is there: the stopped worker gets nothing, the fresh one its init", async () => {
    let give: (r: globalThis.Response) => void = () => {};
    stubPage(() => new Promise((resolve) => (give = resolve)));
    const engine = new WorkerEngine({ baseUrl: "http://app.test/" });
    const lost = engine.home("1+1", defaultHomeSettings);
    const ready = engine.cancel();
    await expect(lost).rejects.toThrow(/cancel/i);
    give(new globalThis.Response(EMPTY, { headers: { "content-type": "application/wasm" } }));
    await ready;
    expect(workers.map((w) => w.posted.map((m) => m.type))).toEqual([[], ["init"]]);
    engine.dispose();
  });

  it("a fetch that never answers: the first start waits, a Cancel's fresh worker gets init at once without a module", async () => {
    stubPage(() => new Promise(() => {}));
    const engine = new WorkerEngine({ baseUrl: "http://app.test/" });
    const lost = engine.home("1+1", defaultHomeSettings);
    await new Promise((r) => setTimeout(r, 5));
    expect(workers[0]!.posted).toEqual([]); // the first start keeps waiting for the page's module
    const ready = engine.cancel();
    await expect(lost).rejects.toThrow(/cancel/i);
    expect(workers).toHaveLength(2);
    expect(workers[1]!.posted.map((m) => m.type)).toEqual(["init"]); // at once, no await
    expect(moduleOf(workers[1]!)).toBeUndefined(); // the worker fetches its own
    await ready;
    await expect(engine.home("1+1", defaultHomeSettings)).resolves.toMatchObject({ display: "2" });
    engine.dispose();
  });

  it("a fetch that never answers: a crash's fresh worker is not held either", async () => {
    stubPage(() => new Promise(() => {}));
    const engine = new WorkerEngine({ baseUrl: "http://app.test/" });
    workers[0]!.onerror?.({ message: "boom" });
    expect(workers[1]!.posted.map((m) => m.type)).toEqual(["init"]);
    expect(moduleOf(workers[1]!)).toBeUndefined();
    await engine.ready();
    engine.dispose();
  });

  it("control: a fetch that fails leaves init without a module, and the engine starts", async () => {
    stubPage(() => Promise.reject(new TypeError("network")));
    const engine = new WorkerEngine({ baseUrl: "http://app.test/" });
    await engine.ready();
    expect(moduleOf(workers[0]!)).toBeUndefined();
    engine.dispose();
  });

  it("control: a wasm that does not compile (a 404 page) leaves init without a module", async () => {
    stubPage(async () => new globalThis.Response("not found", { status: 404 }));
    const engine = new WorkerEngine({ baseUrl: "http://app.test/" });
    await engine.ready();
    expect(moduleOf(workers[0]!)).toBeUndefined();
    engine.dispose();
  });
});
