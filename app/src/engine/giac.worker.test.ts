// SPDX-License-Identifier: GPL-3.0-or-later
// G863: the worker's loader is part of its script, and it instantiates the page's module (a stand-in loader that records
// what the factory was given).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "./protocol.ts";

interface Opts {
  locateFile?: (path: string) => string;
  instantiateWasm?: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => unknown;
}
const seen: Opts[] = [];
let got: WebAssembly.Instance | undefined;

vi.mock("virtual:giac-loader", () => ({
  default: (opts: Opts) => {
    seen.push(opts);
    // as Emscripten's createWasm: with the hook, the factory waits for the instance it hands back
    if (opts.instantiateWasm) return new Promise((_, reject) => opts.instantiateWasm!({}, (i) => ((got = i), reject(new Error("stop here")))));
    return Promise.reject(new Error("stop here"));
  },
}));

const EMPTY = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

/** The worker script with a stand-in `self`; `send` posts one message and gives the reply. */
async function worker() {
  vi.resetModules();
  seen.length = 0;
  got = undefined;
  let reply: (r: Response) => void = () => {};
  const self = { location: { href: "http://app.test/assets/giac.worker.js" }, onmessage: null as null | ((ev: { data: Request }) => void), postMessage: (r: Response) => reply(r) };
  vi.stubGlobal("self", self);
  const fetched = vi.fn();
  vi.stubGlobal("fetch", fetched);
  await import("./giac.worker.ts");
  const send = (data: Request) => new Promise<Response>((resolve) => ((reply = resolve), self.onmessage!({ data })));
  return { send, fetched };
}

const init = (module?: WebAssembly.Module): Request => ({ id: 1, type: "init", baseUrl: "http://app.test/", replay: [], ...(module ? { module } : {}) });

describe("giac.worker (G863)", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("instantiates the page's module through instantiateWasm and asks for no wasm", async () => {
    const { send, fetched } = await worker();
    await send(init(await WebAssembly.compile(EMPTY)));
    expect(seen).toHaveLength(1);
    expect(got).toBeInstanceOf(WebAssembly.Instance);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("without a module the factory fetches the engine's wasm itself", async () => {
    const { send } = await worker();
    await send(init());
    expect(seen[0]?.instantiateWasm).toBeUndefined();
    expect(seen[0]?.locateFile?.("giac.wasm")).toBe("http://app.test/engine/giac.wasm");
  });

  it("a module that cannot be instantiated answers fatal, never a silent wait", async () => {
    const { send } = await worker();
    // one import the stand-in's empty import object lacks: (import "a" "f" (func))
    const needs = await WebAssembly.compile(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, 7, 1, 1, 0x61, 1, 0x66, 0, 0]));
    await expect(send(init(needs))).resolves.toMatchObject({ type: "fatal", dead: "load" });
  });
});
