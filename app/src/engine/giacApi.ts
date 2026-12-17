// SPDX-License-Identifier: GPL-3.0-or-later
// G829: what host.ts needs from a loaded Giac module (engine/giac/wasm/api.cc) and the loaders' setup of it: the
// globals Giac's hooks read before the module is instantiated, and the buffer of what it prints. Out of host.ts, which
// re-exports them; the loaders (giac.worker.ts, nodeGiac.ts) set the module up with them. Only erasable TypeScript
// syntax, so Node runs this file directly.
import type { GiacBridge } from "./bridge.ts";

/** What the host needs from a loaded Giac module (engine/giac/wasm/api.cc). */
export interface GiacApi {
  eval(input: string): string;
  /** giac_set_pow_limit: returns the previous limit. */
  setPowLimit(limit: number): number;
  /** Text Giac printed (Emscripten `print`) since the last clearMessages(). Parse errors arrive here. */
  messages(): string;
  clearMessages(): void;
}

export interface LoadedGiac {
  giac: GiacApi;
  /** G85's structured bridge (bridge.ts); the loader fails with NO_BRIDGE on an engine without it (G99). */
  bridge: GiacBridge;
  /** Instantiate (and fetch + compile without the page's module, G863), measured by the loader. */
  instantiateMs: number;
}

export type GiacLoader = (baseUrl: string, module?: WebAssembly.Module) => Promise<LoadedGiac>;

/** Read by Giac's EMCC hooks (gen.cc, maple.cc): no "=decimal" suffix on fractions, no WebGL 3D.
 *  Must be set before the module is instantiated. */
export function setGiacHostGlobals(): void {
  (globalThis as Record<string, unknown>).UI = {
    add_evalf: 0,
    js_bigint: 0,
    disable3d: -1,
    Datestart: Date.now(),
  };
}

/** Collects what the Emscripten module prints, for GiacApi.messages(). */
export function messageBuffer(): { print: (s: string) => void; messages: () => string; clear: () => void } {
  let buf: string[] = [];
  return {
    print: (s) => {
      if (buf.length < 50) buf.push(s);
    },
    messages: () => buf.join("\n"),
    clear: () => {
      buf = [];
    },
  };
}
