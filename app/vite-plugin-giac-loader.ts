// SPDX-License-Identifier: GPL-3.0-or-later
// G863 (A294): the engine's loader (Emscripten's giac.mjs) as the module `virtual:giac-loader`, so it is part of the
// engine worker's own script: a request of its own would wait behind a late first frame. The text is the built engine's:
// in a production build the one that names the hashed wasm (vite-plugin-pwa-lite.ts), else public/engine's giac.mjs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { engineFiles } from "./vite-plugin-pwa-lite.ts";

const ID = "virtual:giac-loader";

/** The loader's text without its own naming of the wasm (`new URL(…, import.meta.url)`, which Vite would try to take
 *  as an asset): the worker always passes `locateFile`. Fails when the glue does not have it in that form. */
export function loaderText(mjs: string, wasm: string): string {
  const own = `new URL("${wasm}",import.meta.url).href`;
  if (!mjs.includes(own)) throw new Error(`engine: giac.mjs does not hold ${own}`);
  return mjs.replaceAll(own, JSON.stringify(wasm));
}

export function giacLoaderPlugin(): Plugin {
  let dir = "public/engine";
  let build = false;
  return {
    name: "n62-giac-loader",
    configResolved(c) {
      dir = join(c.root, "public/engine");
      build = c.command === "build";
    },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load(id) {
      if (id !== `\0${ID}`) return null;
      this.addWatchFile(join(dir, "giac.mjs"));
      const hashed = build ? engineFiles(dir) : null;
      return hashed ? loaderText(hashed.mjsText, hashed.wasm) : loaderText(readFileSync(join(dir, "giac.mjs"), "utf8"), "giac.wasm");
    },
  };
}
