// SPDX-License-Identifier: GPL-3.0-or-later
// A298: the sweep's and the Find census' oracle cap their own memory (N62_ORACLE_MEM_MB), so a runaway input is a skip, not an
// out-of-memory kill. Needs the oracle venv (as sweep.test.ts). The runaway input is one allocation of 1.25 GB past a 512 MB cap.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pythonFor, type Judged } from "../../tools/probes/sweep/run.ts";
import { addStats, statsLine, statsOf } from "./sweep-parts.ts";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const mainCheckout = resolve(spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).stdout.trim() || resolve(repo, ".git"), "..");
const python = pythonFor(repo, mainCheckout);

/** A 10^10-bit integer: CPython allocates its 1.25 GB in one piece, so the cap refuses it at once (and without a cap it fits the machine). */
const BIG = "1<<(10**10)";

interface Answer {
  kind: string;
  reason?: string;
  re?: string;
  items?: Answer[];
}

/** The oracle as run.ts spawns it, with the cap in the environment (`undefined`: the default). */
function ask(oracle: "sweep" | "findcensus", requests: unknown[], capMb: number | undefined): Answer[] {
  const env = { ...process.env };
  delete env["N62_ORACLE_MEM_MB"];
  if (capMb !== undefined) env["N62_ORACLE_MEM_MB"] = String(capMb);
  const r = spawnSync(python, ["-I", resolve(repo, "tools/probes", oracle, "oracle.py")], { input: JSON.stringify(requests), encoding: "utf8", timeout: 60_000, env });
  expect(r.status, (r.stderr ?? "").slice(-500)).toBe(0);
  return JSON.parse(r.stdout) as Answer[];
}

const CAP_REASON = { kind: "skip", reason: "oracle memory cap (512 MB)" };

describe("oracle memory cap (A298)", () => {
  const sweep = ["DIV(mpf('1'),mpf('4'))", BIG, "sqrt(mpf('2'))"].map((mp) => ({ mp, deg: false }));
  const census = [
    { name: "erfc", args: ["N('0')"] },
    { name: "comb", args: [BIG, "N('2')"] },
    { name: "log2", args: ["N('8')"] },
  ];

  it("sweep: the case past the cap is a skip that names it, the cases around it have their values", { timeout: 90_000 }, () => {
    const out = ask("sweep", sweep, 512);
    expect(out[1]).toEqual(CAP_REASON);
    expect(out[0]).toMatchObject({ kind: "value", re: "0.25" });
    expect(out[2]!.re?.slice(0, 12)).toBe("1.4142135623");
  });

  it("findcensus: the same, for a scalar sample and an item of a list", { timeout: 90_000 }, () => {
    const out = ask("findcensus", [...census, { name: "log2", args: [`[N('8'), ${BIG}]`] }], 512);
    expect(out[1]).toEqual(CAP_REASON);
    expect(out[0]).toMatchObject({ kind: "value", re: "1.0" });
    expect(out[2]).toMatchObject({ kind: "value", re: "3.0" });
    // a list is built whole before its items are judged, so one runaway item takes the whole sample
    expect(out[3]).toEqual(CAP_REASON);
  });

  it("the sweep's stats line counts the capped cases apart from the other skips, over parts too", () => {
    const skip = (detail: string): Judged => ({ latex: "x", mp: "x", angle: "rad", digits: 12, ms: 0, verdict: { kind: "skip", detail } });
    const part = statsOf([skip("oracle memory cap (512 MB)"), skip("oracle overflow")], 0, 0, 0, 0);
    expect(statsLine(addStats([part, part]), 2, 1)).toContain("4 skipped (0 parser, 2 past the oracle's memory cap),");
    expect(statsLine(statsOf([skip("oracle overflow")], 0, 0, 0, 0), 1, 1)).toContain("1 skipped (0 parser),");
  });

  it("control: a normal batch answers the same under the default cap, under a small one and with none", { timeout: 90_000 }, () => {
    for (const [oracle, batch] of [["sweep", [sweep[0], sweep[2]]], ["findcensus", [census[0], census[2]]]] as const) {
      const free = ask(oracle, [...batch], 0);
      expect(free.map((a) => a.kind)).toEqual(["value", "value"]);
      expect(ask(oracle, [...batch], 512)).toEqual(free);
      expect(ask(oracle, [...batch], undefined)).toEqual(free);
    }
  });
});
