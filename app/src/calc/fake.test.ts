// SPDX-License-Identifier: GPL-3.0-or-later
// The stand-in engine's Cancel, as the real engine's (WorkerEngine ends its worker): every call that is waiting stops.
import { describe, expect, it } from "vitest";
import { FakeCalc } from "./fake.ts";
import { CalcCancelled } from "./port.ts";

describe("FakeCalc.cancel", () => {
  it("rejects every waiting call, not only the latest (a definition sent after the Num table, function.spec.ts)", async () => {
    const calc = new FakeCalc(20);
    const first = calc.home("1");
    const second = calc.home("2");
    const out = Promise.allSettled([first, second]);
    await calc.cancel();
    expect((await out).map((r) => (r.status === "rejected" ? r.reason instanceof CalcCancelled : r.status))).toEqual([true, true]);
  });
});
