// SPDX-License-Identifier: GPL-3.0-or-later
// G925 (F653): on a slow device Home's exact run of solve(x^3-x-1<0,x) times out, and the float path's answer, a list of
// conditions that holds a rootof, is no number: the row read Giac's raw text. It is the stop, as the exact path's
// time-out is. A clock k× fast is how a device k× slower looks to every budget (golden-speed.ts). Which path stops at a
// given k depends on this machine's speed, so the real engine may answer as at ×1 or stop, and never anything else; the
// stand-in Giac makes the float path's answer certain.
import { beforeEach, describe, expect, it } from "vitest";
import { withFastClock } from "../../scripts/golden-speed.ts";
import type { GiacValue } from "./bridge.ts";
import { enEngine } from "../i18n/enEngine.ts";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings, homeEval } from "./homeEval.ts";
import { PLAIN_FORM } from "./stores.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import type { Giac } from "./numeric.ts";

const INPUT = "solve(x^3-x-1<0,x)";
const RIGHT = "{x<(-rootof([[3,0,-15,-27,12],[1,0,-6,0,9,0,23]])/54)}"; // home.yaml g322-solve-ineq-x3-x-1-lt
const RAW = "list[x<(-rootof([[3,0,-15,-27,12],[1,0,-6,0,9,0,23]])/54)]";

describe.skipIf(!giacAvailable())("G925: a float-path time-out with no number is the stop (real engine)", () => {
  let host: EngineHost;
  beforeEach(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const home = (digits: number) => host.home(INPUT, { ...defaultHomeSettings, digits }).result;

  it.each([12, 30])("at the real clock it answers as before (%i digits)", (digits) => {
    expect(home(digits)).toMatchObject({ ok: true, display: RIGHT });
  });

  it.each([10, 12, 16])("on a clock %i× fast it answers or stops, never Giac's list", async (k) => {
    const r = await withFastClock(k, async () => home(12));
    expect(r.display).not.toContain("list[");
    if (r.ok) expect(r.display).toBe(RIGHT);
    else expect(r).toMatchObject({ error: "timeout", display: enEngine["error.timeout"] });
  });
});

/** The exact run is interrupted; the float run (its slot pasf, then the double's run) answers `float`. */
function standIn(float: string): Giac {
  const zero: GiacValue = { kind: "integer", text: "0", num: "0", den: "1" };
  let exact = true;
  return {
    eval: (t) => (t.includes(INPUT) ? float : "0"),
    value: (t) => {
      if (!t.includes(INPUT)) return zero;
      const first = exact;
      exact = false;
      return first ? { kind: "error", text: "GIAC_ERROR: User interrupt or Out of memory" } : { kind: "symbolic", text: float };
    },
  };
}

describe("G925: the float path's answer that is no number (stand-in Giac)", () => {
  it.each([RAW, "x<rootof([[1,0],[1,0,-1,-1]])", "GIAC_ERROR: Bad Argument Value"])("%s is the stop", (float) => {
    const r = homeEval(standIn(float), INPUT, defaultHomeSettings);
    expect(r).toMatchObject({ ok: false, path: "float-timeout", error: "timeout", display: enEngine["error.timeout"] });
  });

  it("an input that runs once (no double run) stops too", () => {
    const r = homeEval(standIn(RAW), INPUT, defaultHomeSettings, undefined, { ...PLAIN_FORM, stores: true, once: true });
    expect(r).toMatchObject({ ok: false, error: "timeout", display: enEngine["error.timeout"] });
  });
});
