// SPDX-License-Identifier: GPL-3.0-or-later
// R965 fix round 1: how a number and its mark are drawn (state/displayMode.ts, behind state/drawFront.ts) is a lazy chunk. One
// that will not load (a tab open across a redeploy) must never let a row be drawn without its mark (principle 3): a job stops
// before the engine is sent anything (an error row, as for the item chunk), and the start leaves the stored rows unread and
// unwritten (as for the stored rows' reader); the next start, with the chunk in place, reads and marks them.
import { describe, expect, it, vi } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import type { HomeOutcome } from "../calc/port.ts";
import { safePrecision } from "../engine/homeEval.ts";
import { t } from "../i18n/index.ts";
import type { Kv } from "./storage.ts";

/** While `on`, every import of the draw code fails, as a missing hashed file does. */
const fail = vi.hoisted(() => ({ on: true, tries: 0 }));
vi.mock("./displayMode.ts", async (actual) => {
  if (fail.on) {
    fail.tries++;
    throw new TypeError("Failed to fetch dynamically imported module: displayMode");
  }
  return await actual<typeof import("./displayMode.ts")>();
});

class Calc extends FakeCalc {
  override ready = (): Promise<void> => Promise.resolve();
  /** What the engine was sent. */
  sent: string[] = [];
  override names(): Promise<never[]> {
    return Promise.resolve([]);
  }
  override home(giac: string): Promise<HomeOutcome> {
    this.sent.push(giac);
    return Promise.resolve({ ok: true, display: "0.333333333333", approximate: true, ...safePrecision("0.333333333333") });
  }
}

/** A stored float row: drawn with the draw code it carries ≈; without it, the engine's text and no mark. */
const floatRow = (id: number): Record<string, unknown> => ({ id, view: "home", latex: "1/3.", status: "done", resultLatex: "0.333333333333", text: "0.333333333333", approximate: true, startedAt: 0, ...safePrecision("0.333333333333") });

function store(): Kv & { data: Map<string, unknown>; writes: number } {
  const data = new Map<string, unknown>([["history", { home: [floatRow(1), floatRow(2)], cas: [] }]]);
  const kv = {
    data,
    writes: 0,
    get: <T>(k: string) => Promise.resolve(structuredClone(data.get(k)) as T | undefined),
    set: (k: string, v: unknown) => {
      if (k === "history") kv.writes++;
      data.set(k, structuredClone(v));
      return Promise.resolve();
    },
  };
  return kv;
}

describe("the draw code fails to load (R965)", () => {
  it("a job makes an error row before the engine is sent anything; the start draws no row without its mark", async () => {
    const { Session } = await import("./session.svelte.ts");
    const kv = store();
    const a = new Session(new Calc(), kv);
    await expect(a.restoreHistory()).resolves.toBeUndefined();
    expect(fail.tries).toBeGreaterThanOrEqual(2); // one more try after the first failure
    expect(a.home).toEqual([]); // no stored row drawn as the engine's text with no mark

    const calc = a.calc as Calc;
    await a.submit("1/3.");
    const item = a.home[a.home.length - 1];
    expect(calc.sent).toEqual([]);
    expect(item?.status).toBe("error");
    expect(item?.text).toBe(t("error.engine"));
    a.flushHistory();
    await new Promise((r) => setTimeout(r, 0));
    expect(kv.writes).toBe(0); // the stored rows are not overwritten

    fail.on = false; // the next start, with the chunk in place
    const b = new Session(new Calc(), kv);
    await b.restoreHistory();
    expect(b.home).toHaveLength(2);
    for (const row of b.home) expect(b.mark(row)).not.toBeNull();
    await b.submit("1/3.");
    const done = b.home[b.home.length - 1];
    expect(done?.status).toBe("done");
    expect(done && b.mark(done)).not.toBeNull();
  });
});
