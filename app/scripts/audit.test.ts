// SPDX-License-Identifier: GPL-3.0-or-later
// A326: the weekly npm audit on GitHub: a finding in what the app ships fails the run (GitHub mails the owner),
// the build tools' findings are only listed.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (name: string): string => readFileSync(join(repo, ".github/workflows", name), "utf8");

interface Step {
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  "working-directory"?: string;
  "continue-on-error"?: boolean;
}
interface Job {
  if?: string;
  permissions?: unknown;
  "continue-on-error"?: boolean;
  steps?: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
}
// read inside each test, so that without the file every test fails by itself and the control below still runs
const wf = (): Workflow => parse(read("audit.yml")) as Workflow;
const jobs = (): Job[] => Object.values(wf().jobs);
const steps = (): Step[] => jobs().flatMap((j) => j.steps ?? []);
const audits = (): Step[] => steps().filter((s) => (s.run ?? "").includes("npm audit"));

describe(".github/workflows/audit.yml", () => {
  it("runs every Monday and by hand, and on no push or pull request", () => {
    expect(Object.keys(wf().on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    const schedule = wf().on["schedule"] as { cron: string }[];
    expect(schedule).toHaveLength(1);
    // a fixed minute and hour, any day of the month, any month, day of week 1: once every Monday
    expect(schedule[0]?.cron).toMatch(/^([0-5]?\d) ([01]?\d|2[0-3]) \* \* 1$/);
  });

  it("has contents: read only, stores no token and uses no secret", () => {
    expect(wf().permissions).toEqual({ contents: "read" });
    for (const j of jobs()) expect(j).not.toHaveProperty("permissions");
    const checkouts = steps().filter((s) => (s.uses ?? "").startsWith("actions/checkout@"));
    expect(checkouts).toHaveLength(1);
    expect(checkouts[0]?.with?.["persist-credentials"]).toBe(false);
    expect(read("audit.yml")).not.toMatch(/secrets\b|github\.token|GITHUB_TOKEN/);
  });

  it("pins every action by a 40-hex commit SHA", () => {
    const uses = steps().flatMap((s) => (s.uses === undefined ? [] : [s.uses]));
    expect(uses.length).toBeGreaterThanOrEqual(2);
    for (const u of uses) expect(u).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
  });

  it("runs both audits in app/, the shipped one first", () => {
    expect(audits().map((s) => s.run?.trim())).toEqual(["npm audit --omit=dev", "npm audit"]);
    for (const s of audits()) expect(s["working-directory"]).toBe("app");
  });

  it("fails on the shipped audit only", () => {
    const [shipped, tools] = audits();
    expect(shipped).toBeDefined();
    expect(shipped).not.toHaveProperty("continue-on-error");
    expect(shipped).not.toHaveProperty("if");
    expect(tools?.["continue-on-error"]).toBe(true);
    for (const j of jobs()) {
      expect(j).not.toHaveProperty("continue-on-error");
      expect(j).not.toHaveProperty("if");
    }
  });

  it("control: pages.yml and release.yml run no audit and no schedule", () => {
    for (const name of ["pages.yml", "release.yml"]) {
      expect(read(name)).not.toContain("npm audit");
      expect((parse(read(name)) as Workflow).on).not.toHaveProperty("schedule");
    }
  });
});
