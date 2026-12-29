// SPDX-License-Identifier: GPL-3.0-or-later
// The Vitest environment `node-client` (vite.config.ts): node, with the files compiled for the client, so a `.svelte.ts` module's `$state` is the proxy the
// app has (the server compile of the node environment makes it a plain value). No DOM. Per file: `@vitest-environment node-client`.
import type { Environment } from "vitest/runtime";

export default { name: "node-client", viteEnvironment: "client", setup: () => ({ teardown: () => undefined }) } satisfies Environment;
