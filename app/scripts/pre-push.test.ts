// SPDX-License-Identifier: GPL-3.0-or-later
// A252: the pre-push weight hook and its installer are bash (tools/hooks/); this runs their test, so `npm run gate` and every
// merge do.
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

describe("the pre-push weight hook (tools/hooks/pre-push.test.sh)", () => {
  it("refuses a heavy or unmeasured push and passes the rest", () => {
    const r = spawnSync(join(repo, "tools/hooks/pre-push.test.sh"), { encoding: "utf8", timeout: 120_000 });
    expect(r.stdout + r.stderr).toContain("pre-push.test.sh: ok");
    expect(r.status).toBe(0);
  }, 120_000); // spawnSync blocks; a 6 MB push under load goes past vitest's 5000 ms
});
