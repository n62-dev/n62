// SPDX-License-Identifier: GPL-3.0-or-later
// Web Worker hosting one Giac wasm instance. Synchronous inside; the main thread cancels by
// terminating us (WorkerEngine.cancel), Giac's own interrupt handles the time budgets.
import createGiacModule from "virtual:giac-loader";
import type { Request, Response } from "./protocol.ts";
import { bridgeOf } from "./bridge.ts";
import { createRequestHandler, messageBuffer, setGiacHostGlobals, type GiacLoader } from "./host.ts";

const load: GiacLoader = async (baseUrl, module) => {
  setGiacHostGlobals();
  const t0 = performance.now();
  // Absolute: the worker's own URL is under assets/.
  const wasm = new URL(`${baseUrl}engine/${__GIAC_WASM__}`, self.location.href).href;
  const out = messageBuffer();
  // G863: the page's compiled module, when it has one. Emscripten's factory never settles when its hook fails, so the
  // failure is raced against it.
  let fail: (e: unknown) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  const instantiate = module && {
    instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => void WebAssembly.instantiate(module, imports).then(done).catch(fail),
  };
  const M = await Promise.race([createGiacModule({ print: out.print, printErr: () => {}, locateFile: () => wasm, ...instantiate }), failed]);
  M.cwrap("giac_init", "number", [])();
  const giacEval = M.cwrap("giac_eval", "string", ["string"]);
  const setPowLimit = M.cwrap("giac_set_pow_limit", "number", ["number"]);
  return {
    giac: { eval: (s) => giacEval(s), setPowLimit: (n) => setPowLimit(n), messages: out.messages, clearMessages: out.clear },
    // G99: the host reads names through it; bridgeOf throws NO_BRIDGE on an engine without the exports.
    bridge: bridgeOf(M),
    instantiateMs: performance.now() - t0,
  };
};

const handle = createRequestHandler(load, (msg: Response) => (self as unknown as Worker).postMessage(msg));
self.onmessage = (ev: MessageEvent<Request>) => void handle(ev.data);
