// SPDX-License-Identifier: GPL-3.0-or-later
// vr hunter (night review 2026-12-04): R314's Undo replays a symbolic stored value (an `early` log entry) with its free
// names as they are NOW, not free as the start's replay has them. CAS: f:=x^2+y, then y:=3, Memory deletes f, Undo, then
// y:=5: f should read x^2+5 (as before the delete, and as after a relaunch), not x^2+3. Prints; asserts nothing.
// Run: env -C app npx vitest run -c <abs>/vr-undo-early.vitest.config.mts --silent=false
import { it } from "vitest";
import { EngineCalc } from "../../../.claude/worktrees/review-1204/app/src/calc/engine.ts";
import { createRequestHandler } from "../../../.claude/worktrees/review-1204/app/src/engine/host.ts";
import { loadNodeGiac } from "../../../.claude/worktrees/review-1204/app/src/engine/nodeGiac.ts";
import type { Request, Response } from "../../../.claude/worktrees/review-1204/app/src/engine/protocol.ts";
import { WorkerEngine, type WorkerLike } from "../../../.claude/worktrees/review-1204/app/src/engine/workerEngine.ts";
import { fakeKv } from "../../../.claude/worktrees/review-1204/app/src/state/fakeKv.ts";
import { Session } from "../../../.claude/worktrees/review-1204/app/src/state/session.svelte.ts";
import { forget, undoForget } from "../../../.claude/worktrees/review-1204/app/src/find/names.svelte.ts";

class InProcessWorker implements WorkerLike {
  onmessage: ((ev: { data: Response }) => void) | null = null;
  onerror: ((ev: { message?: string }) => void) | null = null;
  terminated = false;
  private handle = createRequestHandler(() => loadNodeGiac(), (r) => setTimeout(() => !this.terminated && this.onmessage?.({ data: r }), 0));
  postMessage(msg: Request): void { setTimeout(() => void this.handle(msg), 0); }
  terminate(): void { this.terminated = true; }
}

const mk = () => { const engine = new WorkerEngine({ createWorker: () => new InProcessWorker() }); const kv = fakeKv(); const s = new Session(new EngineCalc(engine), kv); s.setView("cas"); return { s, engine, kv }; };

it("R314 Undo of a symbolic value", { timeout: 120_000 }, async () => {
  for (const undo of [false, true]) {
    const { s, engine } = mk();
    const read = async (x: string) => { await s.submit(x, x); return s.cas.at(-1)?.text; };
    await s.submit("f:=x^2+y", "f:=x^2+y");
    await s.submit("y:=3", "y:=3");
    await s.refreshNames();
    const before = await read("f");
    if (undo) { await forget(s, ["f"]); const r = await undoForget(s); console.log("undo:", JSON.stringify(r)); }
    console.log(undo ? "WITH delete+Undo" : "control (no delete)", "f before y:=5 ->", before, "| log f:", JSON.stringify((await engine.definitions()).find((e) => e.name === "f")?.cmds));
    await s.submit("y:=5", "y:=5");
    console.log("   f after y:=5 ->", await read("f"));
  }
});
