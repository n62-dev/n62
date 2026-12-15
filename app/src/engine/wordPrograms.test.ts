// SPDX-License-Identifier: GPL-3.0-or-later
// R552f1: a result names the stored functions an input reaches (`programs`: each one's definition as typed), so the row can
// tell that a word op inside f(x):=shl(x,1) makes it rest on the word in force. Against the real Giac build (skipped when
// none is found; see nodeGiac.ts). A stored value that came from a word op (a:=shl(1,7)) is a number, not a call.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { applyDefChanges, type DefEntry } from "./defs.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { readsWordOf } from "../state/resultItem.ts";

describe.skipIf(!giacAvailable())("a result names the stored functions the input reaches (R552f1)", () => {
  let host: EngineHost;
  let log: DefEntry[] = [];
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });
  const home = (i: string) => {
    const out = host.home(i, defaultHomeSettings);
    log = applyDefChanges(log, out.defs);
    return out.result;
  };
  const cas = (i: string) => {
    const out = host.cas(i, defaultCasSettings);
    log = applyDefChanges(log, out.defs);
    return out.result;
  };
  const word = (programs?: string[]) => programs?.some((p) => readsWordOf(p)) === true;

  it("f(x):=shl(x,1), then f(64): f's definition is named, and it calls a word op", () => {
    expect(home("f(x):=shl(x,1)").ok).toBe(true);
    const r = home("f(64)");
    expect(r.display).toBe("128");
    expect(r.programs).toHaveLength(1);
    expect(word(r.programs)).toBe(true);
  });

  it("g(x):=f(x)+1, then g(64): both definitions are named (the op is reached through another function)", () => {
    expect(home("g(x):=f(x)+1").ok).toBe(true);
    const r = home("g(64)");
    expect(r.display).toBe("129");
    expect(r.programs).toHaveLength(2);
    expect(word(r.programs)).toBe(true);
    expect(word(cas("g(64)").programs)).toBe(true);
  });

  it("after a relaunch (functions not loaded yet) g(64) still names them", async () => {
    const next = await loadNodeGiac();
    const h = new EngineHost(next.giac, next.bridge);
    h.restore(log);
    expect(word(h.home("g(64)", defaultHomeSettings).result.programs)).toBe(true);
  });

  it("controls: a name stored from a word op (a:=shl(1,7)) is a value; a function with no word op; a plain line", () => {
    home("a:=shl(1,7)");
    expect(home("a+1").programs).toBeUndefined();
    home("h(x):=x^2+1");
    const r = home("h(3)");
    expect(r.programs).toHaveLength(1);
    expect(word(r.programs)).toBe(false);
    expect(home("1+1").programs).toBeUndefined();
    expect(home("shl(1,7)").programs).toBeUndefined(); // the input's own text is withJob's
  });
});
