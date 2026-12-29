// SPDX-License-Identifier: GPL-3.0-or-later
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";
import { aboutPlugin } from "./vite-plugin-about.ts";
import { chunkModulesPlugin } from "./vite-plugin-chunk-modules.ts";
import { cspPlugin } from "./vite-plugin-csp.ts";
import { giacLoaderPlugin } from "./vite-plugin-giac-loader.ts";
import { engineFiles, pwaLite } from "./vite-plugin-pwa-lite.ts";
import { themeCssPlugin } from "./vite-plugin-theme-css.ts";
import { yamlPlugin } from "./vite-plugin-yaml.ts";

// G216: the unit view and Copy as Python both import input/unitFormula.ts, whose own import chipUnit.ts they share already:
// the two in one chunk (their own imports stay where they were), so no chunk of its own adds its name to the start chunk's preload lists (the start pin, R91).
// R997: the view's pair commit (unitHold.ts) there too, off the view's chunk (its pin) and off the golden gate's import closure (A136).
const unitInput = { name: "chipUnit", test: /[\\/]src[\\/]input[\\/](?:chipUnit|unitFormula|unitHold)\.ts$/, priority: 50, includeDependenciesRecursively: false };

// The engine is named by its hashed files in a production build (A49); the dev server and the tests use the plain ones.
function engineNames(command: string) {
  const hashed = command === "build" ? engineFiles("public/engine") : null;
  return { __GIAC_MJS__: JSON.stringify(hashed?.mjs ?? "giac.mjs"), __GIAC_WASM__: JSON.stringify(hashed?.wasm ?? "giac.wasm") };
}

export default defineConfig(({ command }) => ({
  define: engineNames(command),
  base: "./",
  plugins: [giacLoaderPlugin(), yamlPlugin(), aboutPlugin(), svelte(), themeCssPlugin(), cspPlugin(), chunkModulesPlugin(), pwaLite()],
  // R294 (archive/r21-chunks.md): every module an entry imports statically stays in the one start chunk, so a lazy chunk that imports a start value no longer makes Rolldown cut it out into shared files.
  // A204: no font as a data: URL (Vite's default under 4 kB): the page's policy loads fonts from its own origin only.
  build: { target: "es2022", manifest: true, assetsInlineLimit: (file) => (/\.(?:woff2?|ttf|otf)$/.test(file) ? false : undefined), rolldownOptions: { output: { codeSplitting: { groups: [{ name: "start", tags: ["$initial"], priority: 100 }, unitInput] } } } },
  worker: { plugins: () => [giacLoaderPlugin(), yamlPlugin()] }, // golden.worker.ts reads the golden YAML files (A20)
  // spec/keyboard.yaml lives one level above app/
  server: { host: true, fs: { allow: [".."] } },
  test: { include: ["src/**/*.test.ts", "scripts/**/*.test.ts"], environment: "node", setupFiles: ["src/testSetup.ts"], alias: { "vitest-environment-node-client": new URL("./src/testClientEnv.ts", import.meta.url).pathname } },
}));
