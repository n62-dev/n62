// SPDX-License-Identifier: GPL-3.0-or-later
// F576, F573 (2) (sandra, 2026-12-18): the app's Vite config for corners-1218.engine.test.ts, which lives outside app/src.
// Run from the checkout (GIAC_OUT set): env -C app npx vitest run -c ../tools/probes/corners-1218.vitest.config.mts
import base from "../../app/vite.config.ts";
export default (env: { command: "build" | "serve"; mode: string }) => {
  const c = (base as unknown as (e: typeof env) => Record<string, unknown>)(env);
  return { ...c, server: { fs: { strict: false } }, test: { environment: "node", include: ["../tools/probes/corners-1218.engine.test.ts"], testTimeout: 120_000 } };
};
