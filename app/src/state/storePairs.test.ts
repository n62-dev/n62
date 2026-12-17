// SPDX-License-Identifier: GPL-3.0-or-later
// R1001: only a store or a definition allocates a name pair for good. A row that only reads a name (Home `T_{1}+1`, CAS
// `2\cdot\operatorname{rate}`, a ΔT row) leaves the stored `names` key as it was, though its pairs serve its job and its
// drawing (R356); a store (`5▶\operatorname{\Delta T}`, `:=`) still commits its pair, also one a row read before.
// Every row runs the session's path: namedEntry (the allocation) then runJob (state/jobRun.ts), on the fake engine.
// R1001f1: after a relaunch or a restore, the pairs the stored history's rows read are held again (never written), so
// Copy and the export of an old row write its display (ΔT*3), not our engine name (DeltaT*3).
import { beforeEach, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import type { UserName } from "../engine/defs.ts";
import { copyNames } from "../clipboard/text.ts";
import { currentNames, displayOf, MAX_SPELLED, ownedNote, setOwned } from "../engine/nameRegistry.ts";
import { namedEntry } from "../input/entry.ts";
import { runJob } from "./jobRun.ts";
import { names as store } from "./nameStore.ts";
import { NAMES_KEY } from "./names.ts";
import { startNames } from "./namesStart.ts";
import type { HistoryItem, Session } from "./session.svelte.ts";
import { rowNames } from "./fakeRows.ts";
import { fakeKv } from "./fakeKv.ts";

const memKv = (init: Record<string, unknown>) => fakeKv(Object.entries(init));
const v = (name: string, kind: UserName["kind"] = "var"): UserName => ({ name, kind, preview: "5", view: "home", time: 1 });

describe("R1001: only a store allocates a name pair", () => {
  beforeEach(() => setOwned(new Map()));

  it("a row that reads a name and stores nothing leaves the names key unchanged (Home T_1, CAS rate, a ΔT row)", async () => {
    const before = [{ display: "ΔP", engine: "DeltaP" }];
    for (const [latex, view] of [["T_{1}+1", "home"], ["2\\cdot\\operatorname{rate}", "cas"], ["\\operatorname{\\Delta T}\\cdot 3", "cas"]] as const) {
      const kv = memKv({ [NAMES_KEY]: before });
      await rowNames(kv, [{ latex, view }]);
      expect.soft(kv.data.get(NAMES_KEY), latex).toEqual(before);
    }
  });

  it("a name read before any store draws as today: the ΔT row's job and its drawing read the pair", async () => {
    const kv = memKv({ [NAMES_KEY]: [] });
    const rows = await rowNames(kv, [{ latex: "\\operatorname{\\Delta T}\\cdot 3", view: "home" }]);
    expect(rows[0]?.status).toBe("done");
    expect(rows[0]?.text).toBe("DeltaT*3"); // (the fake engine echoes the Giac text it was sent)
    expect(rows[0]?.resultLatex).toContain("\\Delta"); // (Home draws the result ΔT through the pair, as before R1001)
    expect(displayOf("DeltaT")).toBe("ΔT");
    expect(currentNames().byDisplay.get("ΔT")).toBe("DeltaT");
    expect(kv.data.get(NAMES_KEY)).toEqual([]);
  });

  it("a store commits its pair: 5▶ΔT, T_1:=5, rate:=2", async () => {
    for (const [latex, stored, pair] of [
      ["5\\blacktriangleright\\operatorname{\\Delta T}", "DeltaT", { display: "ΔT", engine: "DeltaT" }],
      ["T_{1}:=5", "T_1", { display: "T_1", engine: "T_1" }],
      ["\\operatorname{rate}:=2", "rate", { display: "rate", engine: "rate" }],
    ] as const) {
      const kv = memKv({ [NAMES_KEY]: [] });
      await rowNames(kv, [{ latex, view: "home", stores: [v(stored)] }]);
      expect(kv.data.get(NAMES_KEY), latex).toEqual([pair]);
    }
  });

  it("a pair a row read first is committed by the store that follows, and only then", async () => {
    const kv = memKv({ [NAMES_KEY]: [] });
    await rowNames(kv, [{ latex: "\\operatorname{\\Delta T}\\cdot 3", view: "home" }, { latex: "2\\cdot\\operatorname{rate}", view: "home" }]);
    expect(kv.data.get(NAMES_KEY)).toEqual([]);
    await rowNames(kv, [{ latex: "5\\blacktriangleright\\operatorname{\\Delta T}", view: "home", stores: [v("DeltaT")] }], false);
    expect(kv.data.get(NAMES_KEY)).toEqual([{ display: "ΔT", engine: "DeltaT" }]); // (rate, read only, stays out)
  });

  it("a definition commits its pair (a function's name)", async () => {
    const kv = memKv({ [NAMES_KEY]: [] });
    await rowNames(kv, [{ latex: "\\operatorname{gain}\\left(x\\right):=2x", view: "cas", stores: [v("gain", "fn")] }]);
    expect(kv.data.get(NAMES_KEY)).toEqual([{ display: "gain", engine: "gain" }]);
  });

  it("a later store writes the stored pairs only, never a pair this page only read", async () => {
    const kv = memKv({ [NAMES_KEY]: [] });
    await rowNames(kv, [{ latex: "\\operatorname{\\Delta T}\\cdot 3", view: "home" }]);
    await rowNames(kv, [{ latex: "\\operatorname{\\Delta P}:=2", view: "home", stores: [v("DeltaP")] }], false);
    expect(kv.data.get(NAMES_KEY)).toEqual([{ display: "ΔP", engine: "DeltaP" }]);
    expect(displayOf("DeltaT")).toBe("ΔT"); // (still drawn this page)
  });

  it("control: the page's start runs (the session's path)", async () => {
    const kv = memKv({ [NAMES_KEY]: [] });
    const calc = new FakeCalc();
    const session = { kv, settings: { digits: 12, angle: "rad", format: "std" }, calc, userNames: [] } as unknown as Session;
    await startNames(session);
    await store.start(kv, async (ns) => ns.map(() => true));
    const p = await namedEntry("x^2+1", "home", {}, calc);
    const live = { id: 1, view: "home", latex: "x^2+1", status: "pending", resultLatex: "", text: "", approximate: false, startedAt: 0 } as HistoryItem;
    await runJob(session, live, "home", p.giac, p.defines, undefined, undefined, p.pairs);
    expect(live.status).toBe("done");
  });
});

describe("R1001f1: a relaunch or a restore holds the pairs the stored history reads", () => {
  beforeEach(() => setOwned(new Map()));
  const ALL_FREE = async (ns: readonly string[]) => ns.map(() => true);
  const PROBE = "\\operatorname{\\Delta T}\\cdot 3";
  const history = (cas: { latex: string; text: string }[]) => ({ home: [], cas: cas.map((r, id) => ({ id, view: "cas", status: "done", approximate: false, ...r })) });

  it("the probe: a CAS ΔT row with no store, then a relaunch: Copy writes ΔT*3, the names key stays []", async () => {
    const kv = memKv({ [NAMES_KEY]: [] });
    const rows = await rowNames(kv, [{ latex: PROBE, view: "cas" }]);
    expect(rows[0]?.text).toBe("DeltaT*3");
    await kv.set("history", history([{ latex: PROBE, text: rows[0]?.text ?? "" }]));
    await store.start(kv, ALL_FREE);
    expect(copyNames("DeltaT*3").text).toBe("ΔT*3");
    expect(kv.data.get(NAMES_KEY)).toEqual([]);
  });

  it("a restored backup whose history reads ΔT: Copy writes ΔT*3, the names key stays as restored", async () => {
    const kv = memKv({ [NAMES_KEY]: [{ display: "ΔP", engine: "DeltaP" }], history: history([{ latex: PROBE, text: "DeltaT*3" }]) });
    await store.start(kv, ALL_FREE);
    expect(copyNames("DeltaT*3").text).toBe("ΔT*3");
    expect(kv.data.get(NAMES_KEY)).toEqual([{ display: "ΔP", engine: "DeltaP" }]);
  });

  it("a store after the relaunch still writes its pair (and only its own)", async () => {
    const kv = memKv({ [NAMES_KEY]: [], history: history([{ latex: PROBE, text: "DeltaT*3" }, { latex: "2\\cdot\\operatorname{rate}", text: "2*rate" }]) });
    await store.start(kv, ALL_FREE);
    expect(copyNames("DeltaT*3").text).toBe("ΔT*3");
    expect(kv.data.get(NAMES_KEY)).toEqual([]);
    await rowNames(kv, [{ latex: "5\\blacktriangleright\\operatorname{\\Delta T}", view: "home", stores: [v("DeltaT")] }], false);
    expect(kv.data.get(NAMES_KEY)).toEqual([{ display: "ΔT", engine: "DeltaT" }]); // (rate, read only, stays out)
  });

  it("R1021: a CAS ω_n row with no store, then a relaunch: Copy writes ω_n*3, the names key stays []", async () => {
    const kv = memKv({ [NAMES_KEY]: [], history: history([{ latex: "\\omega_{n}\\cdot 3", text: "omega_n*3" }]) });
    await store.start(kv, ALL_FREE);
    expect(copyNames("omega_n*3").text).toBe("ω_n*3");
    expect(kv.data.get(NAMES_KEY)).toEqual([]);
  });

  it("R1021: an omega_n stored before R997, not yet in the registry: a row that reads it keeps the plain pair, drawn as stored", async () => {
    const kv = memKv({ [NAMES_KEY]: [] });
    await store.start(kv, ALL_FREE);
    await store.noteRow("\\omega_{n}+1", [v("omega_n")]);
    expect(store.table.byEngine.get("omega_n")).toBe("omega_n");
    expect(displayOf("omega_n")).toBe("omega_n");
    expect(copyNames("omega_n+1").text).toBe("omega_n+1");
  });

  it("a Greek name Giac now holds is not held (βd: betad), and no note refuses it; a free one beside it is (ΔT)", async () => {
    const kv = memKv({ [NAMES_KEY]: [], history: history([{ latex: "\\operatorname{\\beta d}\\left(1,2,0.5\\right)", text: "betad(1,2,0.5)" }, { latex: PROBE, text: "DeltaT*3" }]) });
    await store.start(kv, async (ns) => ns.map((n) => n !== "betad"));
    expect(store.table.byDisplay.get("ΔT")).toBe("DeltaT");
    expect(store.table.byEngine.get("betad")).toBeUndefined();
    expect(ownedNote("betad")).toBeUndefined();
    expect(copyNames("betad(1,2,0.5)").text).toBe("betad(1,2,0.5)");
  });

  it("the held pairs stay within MAX_SPELLED (the table's spelled pairs counted)", async () => {
    const most = Array.from({ length: MAX_SPELLED - 1 }, (_, k) => ({ display: `Δx${k}`, engine: `Deltax${k}` }));
    const rows = [{ latex: PROBE, text: "DeltaT*3" }, { latex: "\\operatorname{\\Delta P}\\cdot 2", text: "DeltaP*2" }];
    const kv = memKv({ [NAMES_KEY]: most, history: history(rows) });
    await store.start(kv, ALL_FREE);
    expect(store.table.spelled).toBe(MAX_SPELLED);
    expect(store.table.byDisplay.get("ΔT")).toBe("DeltaT");
    expect(store.table.byDisplay.has("ΔP")).toBe(false);
    expect(kv.data.get(NAMES_KEY)).toEqual(most);
  });
});
