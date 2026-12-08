// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { CalcCancelled, CalcFailure, type Calc, type CasOutcome, type HomeOutcome, type UserName } from "../calc/port.ts";
import type { ComplexValue } from "../engine/format.ts";
import { safePrecision } from "../engine/homeEval.ts";
import { t } from "../i18n/index.ts";
import { jobText } from "../i18n/enJob.ts";
import { loadRemoved, Session } from "./session.svelte.ts";
import { fakeKv } from "./fakeKv.ts";


const third: ComplexValue = {
  re: { neg: false, digits: "3".repeat(40), exp: -1, sticky: true },
  im: { neg: false, digits: "", exp: 0, sticky: false },
};

/** A Home engine that returns a numeric value, and a CAS that echoes. */
class ValueCalc extends FakeCalc implements Calc {
  override ready = (): Promise<{ safeStart?: { skipped: number } } | void> => Promise.resolve();
  override home(): Promise<HomeOutcome> {
    return Promise.resolve({ ok: true, display: "0.333333333333", approximate: false, ...safePrecision("0.333333333333"), value: third });
  }
  override cas(giac: string): Promise<CasOutcome> {
    return Promise.resolve({ ok: true, text: giac, latex: "\\frac{1}{2}", facts: { exact: false, reliableDigits: null } });
  }
  override cancel(): Promise<void> {
    return Promise.resolve();
  }
}

describe("Session history", () => {
  it("stores finished entries of both views and restores them without calling the engine", async () => {
    const kv = fakeKv();
    const a = new Session(new ValueCalc(), kv);
    await a.restoreHistory(); // the history is written only after it was read (R106)
    await a.submit("\\frac13");
    a.setView("cas");
    await a.submit("\\frac12");
    expect(a.home).toHaveLength(1);

    let engineCalls = 0;
    const counting: Calc = Object.assign(new FakeCalc(), {
      ready: () => Promise.resolve(),
      home: () => (engineCalls++, Promise.reject(new Error("no engine call expected"))),
      cas: () => (engineCalls++, Promise.reject(new Error("no engine call expected"))),
      cancel: () => Promise.resolve(),
    });
    const b = new Session(counting, kv);
    await b.restore();
    expect(engineCalls).toBe(0);
    expect(b.home.map((i) => i.latex)).toEqual(["\\frac13"]);
    expect(b.cas.map((i) => i.resultLatex)).toEqual(["\\frac{1}{2}"]);
    // the Home value comes back, so it re-formats in SCI without the engine
    expect(b.home[0]?.value).toEqual(third);
    b.setFormat("sci");
    expect(b.display(b.home[0] as NonNullable<(typeof b.home)[0]>).text).toBe("3.33333333333E-1");
  });

  it("does not store pending or cancelled entries, and ids keep counting", async () => {
    const kv = fakeKv();
    const slow = new FakeCalc(10_000);
    const a = new Session(slow, kv);
    await a.restoreHistory();
    const job = a.submit("1+1");
    expect(a.busy).toBe(true);
    await a.cancel();
    await job;
    expect(a.home[0]?.status).toBe("cancelled");
    const stored = kv.data.get("history") as { home: unknown[] };
    expect(stored.home).toHaveLength(0);

    const done = new Session(new ValueCalc(), kv);
    await done.restoreHistory();
    await done.submit("2");
    const again = new Session(new ValueCalc(), kv);
    await again.restore();
    await again.submit("3");
    const ids = again.home.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(CalcCancelled).toBeDefined();
  });

  it("an entry typed while the history is still loading is kept, stored with it, and ids stay unique", async () => {
    const kv = fakeKv();
    const old = new Session(new ValueCalc(), kv);
    await old.restoreHistory();
    for (const x of ["1", "2", "3"]) await old.submit(x);
    const s = new Session(new ValueCalc(), kv);
    const restoring = s.restoreHistory();
    const job = s.submit("4"); // before the store has answered
    await restoring;
    await job;
    expect(s.home.map((i) => i.latex)).toEqual(["1", "2", "3", "4"]);
    expect(new Set(s.home.map((i) => i.id)).size).toBe(4);
    const stored = kv.data.get("history") as { home: { latex: string }[] };
    expect(stored.home.map((i) => i.latex)).toEqual(["1", "2", "3", "4"]);
  });

  it("clearing the history clears the store", async () => {
    const kv = fakeKv();
    const a = new Session(new ValueCalc(), kv);
    await a.restoreHistory();
    await a.submit("2");
    await a.clearHistory();
    expect((kv.data.get("history") as { home: unknown[] }).home).toHaveLength(0);
  });
});

describe("deleting a row (R11)", () => {
  it("removes that row only, in the open view, and writes the store", async () => {
    const kv = fakeKv();
    const s = new Session(new ValueCalc(), kv);
    await s.restoreHistory();
    for (const e of ["1", "2", "3"]) await s.submit(e);
    await loadRemoved(); // R98: Delete keeps an Undo copy, whose code main.ts fetches when idle
    const second = s.home[1];
    if (!second) throw new Error("no second row");
    expect(await s.removeItem(second)).toBe(true);
    expect(s.home.map((i) => i.latex)).toEqual(["1", "3"]);
    expect((kv.data.get("history") as { home: { latex: string }[] }).home.map((i) => i.latex)).toEqual(["1", "3"]);
    expect(await s.removeItem(second)).toBe(false); // already gone
  });

  it("refuses a row that is still running", async () => {
    const s = new Session(new ValueCalc(), fakeKv());
    await s.submit("1");
    const row = s.home[0];
    if (!row) throw new Error("no row");
    row.status = "pending";
    expect(await s.removeItem(row)).toBe(false);
    expect(s.home).toHaveLength(1);
  });
});

describe("alpha lock (L3)", () => {
  it("alpha is one-shot; alpha twice locks; alpha again unlocks", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.toggleAlpha();
    s.clearModifiers();
    expect([s.alpha, s.alphaLock]).toEqual([false, false]);
    s.toggleAlpha();
    s.toggleAlpha();
    expect([s.alpha, s.alphaLock, s.capsLock]).toEqual([true, true, false]);
    s.clearModifiers();
    s.clearModifiers();
    expect([s.alpha, s.shift]).toEqual([true, false]);
    s.toggleAlpha();
    expect([s.alpha, s.alphaLock]).toEqual([false, false]);
  });
  it("shift, alpha, alpha locks the shift layer (lower case); shift in the lock is one-shot", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.toggleShift();
    s.toggleAlpha();
    s.toggleAlpha();
    s.clearModifiers();
    expect([s.alpha, s.shift, s.capsLock]).toEqual([true, true, true]);
    s.toggleShift();
    expect(s.shift).toBe(false);
    s.clearModifiers();
    expect(s.shift).toBe(true);
    s.toggleAlpha();
    expect([s.alpha, s.shift, s.alphaLock, s.capsLock]).toEqual([false, false, false, false]);
  });
});

describe("the Alpha lock's word run (R358)", () => {
  it("lasts while the lock does: a lock's start and end, a lock flick and a release move it on; a Shift tap and one-shot Alpha do not", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    const moved = (act: () => void): boolean => {
      const r = s.wordRun;
      act();
      return s.wordRun !== r;
    };
    expect(moved(() => s.toggleAlpha())).toBe(false); // one-shot Alpha: no lock yet
    expect(moved(() => s.toggleAlpha())).toBe(true); // the lock: a new word
    expect(moved(() => (s.toggleShift(), s.clearModifiers()))).toBe(false); // Shift flips one letter's case inside the word
    expect(moved(() => s.clearModifiers())).toBe(false); // a letter keeps the lock and its word
    expect(moved(() => s.toggleAlpha())).toBe(true); // the lock ends
    expect(moved(() => s.flickAlphaLock(false))).toBe(true);
    expect(moved(() => s.flickAlphaLock(true))).toBe(true); // capitals to lower case: a new word
    expect(moved(() => s.releaseModifiers())).toBe(true);
    expect(moved(() => s.endWord())).toBe(true); // route.ts: a key that is no letter
  });
});

describe("Shift locks on a second tap, as Alpha does (R726)", () => {
  const mods = (s: Session) => ({ shift: s.shift, alpha: s.alpha, shiftLock: s.shiftLock, alphaLock: s.alphaLock, capsLock: s.capsLock });
  const off = { shift: false, alpha: false, shiftLock: false, alphaLock: false, capsLock: false };
  it("tap 1 arms Shift for one key, tap 2 locks it (it stays after a key), tap 3 ends it", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.toggleShift();
    expect([s.shift, s.shiftLock]).toEqual([true, false]);
    s.toggleShift();
    expect([s.shift, s.shiftLock]).toEqual([true, true]);
    s.clearModifiers();
    expect([s.shift, s.shiftLock]).toEqual([true, true]);
    s.toggleShift();
    expect(mods(s)).toEqual(off);
  });
  it("with Alpha armed, Shift twice flips the case twice and does not lock", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.toggleAlpha();
    s.toggleShift();
    expect([s.alpha, s.shift, s.shiftLock]).toEqual([true, true, false]);
    s.toggleShift();
    expect([s.alpha, s.shift, s.shiftLock]).toEqual([true, false, false]);
  });
  it("a Shift tap that ends a Shift lock leaves Alpha as it is", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.flickShiftLock();
    s.toggleAlpha();
    s.toggleShift();
    expect(mods(s)).toEqual({ ...off, alpha: true });
  });
  it("releaseModifiers ends every armed layer and every lock", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    for (const set of [() => s.toggleShift(), () => (s.toggleShift(), s.toggleShift()), () => s.toggleAlpha(), () => (s.toggleAlpha(), s.toggleAlpha()), () => (s.toggleShift(), s.toggleAlpha(), s.toggleAlpha())]) {
      set();
      s.releaseModifiers();
      expect(mods(s)).toEqual(off);
    }
  });
});

describe("lock flicks (R9, P7 point 3)", () => {
  const mods = (s: Session) => ({ shift: s.shift, alpha: s.alpha, shiftLock: s.shiftLock, alphaLock: s.alphaLock, capsLock: s.capsLock });
  it("up on Shift locks shift: it stays on after each key; a tap on Shift or the same flick unlocks", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.flickShiftLock();
    s.clearModifiers();
    s.clearModifiers();
    expect([s.shift, s.shiftLock]).toEqual([true, true]);
    s.toggleShift();
    expect([s.shift, s.shiftLock]).toEqual([false, false]);
    s.flickShiftLock();
    s.flickShiftLock();
    expect([s.shift, s.shiftLock]).toEqual([false, false]);
  });
  it("down on Alpha locks capitals, up on Alpha lower case; the same flick or an Alpha tap unlocks", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.flickAlphaLock(false);
    s.clearModifiers();
    expect(mods(s)).toEqual({ shift: false, alpha: true, shiftLock: false, alphaLock: true, capsLock: false });
    s.flickAlphaLock(true); // switches to lower case
    s.clearModifiers();
    expect(mods(s)).toEqual({ shift: true, alpha: true, shiftLock: false, alphaLock: true, capsLock: true });
    s.flickAlphaLock(true);
    expect(mods(s)).toEqual({ shift: false, alpha: false, shiftLock: false, alphaLock: false, capsLock: false });
    s.flickAlphaLock(false);
    s.toggleAlpha();
    expect(mods(s)).toEqual({ shift: false, alpha: false, shiftLock: false, alphaLock: false, capsLock: false });
  });
  it("one lock at a time: a lock flick or Alpha, Alpha replaces the shift lock", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.flickShiftLock();
    s.flickAlphaLock(false);
    expect(mods(s)).toEqual({ shift: false, alpha: true, shiftLock: false, alphaLock: true, capsLock: false });
    s.flickShiftLock();
    expect(mods(s)).toEqual({ shift: true, alpha: false, shiftLock: true, alphaLock: false, capsLock: false });
    s.toggleAlpha(); // one-shot Alpha under the shift lock: the lower-case letter, then the shift lock again
    s.clearModifiers();
    expect(mods(s)).toEqual({ shift: true, alpha: false, shiftLock: true, alphaLock: false, capsLock: false });
    s.toggleAlpha();
    s.toggleAlpha(); // Alpha, Alpha under the shift lock: the lower-case lock, and the shift lock goes
    s.clearModifiers();
    expect(mods(s)).toEqual({ shift: true, alpha: true, shiftLock: false, alphaLock: true, capsLock: true });
  });
  it("the double-tap locks of L3 keep working (taps stay as on the G2)", () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.toggleAlpha();
    s.toggleAlpha();
    expect([s.alphaLock, s.capsLock]).toEqual([true, false]);
  });
});

describe("Session user names (docs/04 3.4)", () => {
  it("reads the engine's names when it is ready and after each finished job", async () => {
    let names: UserName[] = [{ name: "A", kind: "var", preview: "5", view: "home", time: 1 }];
    class NamesCalc extends ValueCalc {
      override names() {
        return Promise.resolve(names);
      }
    }
    const s = new Session(new NamesCalc(), fakeKv());
    await new Promise((r) => setTimeout(r, 0));
    expect(s.userNames.map((u) => u.name)).toEqual(["A"]);
    names = [...names, { name: "f", kind: "fn", preview: "(x)->x^2", view: "home", time: 2 }];
    await s.submit("f(x):=x^2");
    await new Promise((r) => setTimeout(r, 0));
    expect(s.userNames.map((u) => `${u.name}:${u.kind}`)).toEqual(["A:var", "f:fn"]);
  });
});

describe("Session user functions for the parser (R56)", () => {
  const fn = (name: string, kind: UserName["kind"] = "fn"): UserName => ({ name, kind, preview: "", view: "home", time: 1 });
  /** The fake engine echoes the Giac text it gets; names() answers from the list, or never once `hang` is set. */
  class NamesEcho extends FakeCalc {
    constructor(public list: UserName[], public hang = false) {
      super();
    }
    override names(): Promise<UserName[]> {
      return this.hang ? new Promise<UserName[]>(() => {}) : Promise.resolve(this.list);
    }
  }
  const sent = (s: Session): string => s.home[s.home.length - 1]?.text ?? "";

  it("a single-letter function from the stored names is a call from the first Enter on", async () => {
    const s = new Session(new NamesEcho([fn("p")]), fakeKv());
    await s.submit("p\\left(2\\right)"); // straight after the start: the parse waits for the names
    expect(sent(s)).toBe("p(2)");
  });
  it("a stored value or no entry at all leaves it a product; Home and CAS read the same names", async () => {
    const s = new Session(new NamesEcho([fn("p", "var")]), fakeKv());
    await s.submit("p\\left(2\\right)");
    expect(sent(s)).toBe("p*(2)");
    s.setView("cas");
    await s.submit("q\\left(2\\right)");
    expect(s.cas[s.cas.length - 1]?.text).toBe("q*(2)");
  });
  it("a function defined in this session is a call before its names are read back", async () => {
    const calc = new NamesEcho([]);
    const s = new Session(calc, fakeKv());
    await new Promise((r) => setTimeout(r, 0)); // the names read at the start has answered
    calc.hang = true; // the read after the definition does not answer before the next Enter
    await s.submit("p\\left(x\\right):=x^{2}");
    await s.submit("p\\left(2\\right)");
    expect(sent(s)).toBe("p(2)");
  });
});

describe("Session safe start (G19, F31)", () => {
  class SafeCalc extends ValueCalc {
    override ready = (): Promise<{ safeStart?: { skipped: number } } | void> => Promise.resolve({ safeStart: { skipped: 2 } });
  }
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it("says it once, as a history line in the i18n table (not a header note), and does not store it", async () => {
    const kv = fakeKv();
    const s = new Session(new SafeCalc(), kv);
    await s.restoreHistory();
    await tick();
    for (const list of [s.home, s.cas]) {
      expect(list).toHaveLength(1);
      expect(list[0]?.status).toBe("note");
      expect(list[0]?.text).toBe(t("engine.safeStart"));
    }
    // the next entry does not say it again, and a note is no result: Ans, Copy and the stored history skip it
    await s.submit("\\frac13");
    expect(s.home.map((i) => i.status)).toEqual(["note", "done"]);
    expect(s.hasResult("home")).toBe(true);
    s.flushHistory();
    const saved = kv.data.get("history") as { home: { status: string }[]; cas: unknown[] };
    expect(saved.home.map((i) => i.status)).toEqual(["done"]);
    expect(saved.cas).toEqual([]);
  });

  it("a launch that is not a safe start adds no line", async () => {
    const s = new Session(new ValueCalc(), fakeKv());
    await tick();
    expect(s.home).toHaveLength(0);
    expect(s.cas).toHaveLength(0);
  });
});

describe("R66 (S12 row 2a): a power keeps Giac's principal root in Home and CAS", () => {
  it("Home sends the power, not surd, for a p/q exponent with q odd; so does CAS", async () => {
    const s = new Session(new FakeCalc(), fakeKv());
    await s.submit("\\left(-8\\right)^{\\frac{1}{3}}");
    await s.submit("\\left(-8\\right)^{\\frac{2}{3}}");
    await s.submit("\\left(-8\\right)^{\\frac{1}{2}}");
    expect(s.home.map((i) => i.text)).toEqual(["(-8)^(1/3)", "(-8)^(2/3)", "(-8)^(1/2)"]);
    s.setView("cas");
    await s.submit("\\left(-8\\right)^{\\frac{1}{3}}");
    expect(s.cas[0]?.text).toBe("(-8)^(1/3)");
  });

  it("Home keeps the root template's real cube root (L6, S12 row 3)", async () => {
    const s = new Session(new FakeCalc(), fakeKv());
    await s.submit("\\sqrt[3]{-8}");
    expect(s.home[0]?.text).toBe("surd(-8,3)");
  });

  it("CAS keeps the root template's real cube root (L6)", async () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.setView("cas");
    await s.submit("\\sqrt[3]{-8}");
    expect(s.cas[0]?.text).toBe("surd(-8,3)");
  });
});

describe("an engine that stopped on the input (G183, G315: the port's CalcFailure kinds)", () => {
  /** A Home and a CAS that reject with `e`. */
  const failing = (e: unknown): Calc =>
    Object.assign(new FakeCalc(), { ready: () => Promise.resolve(), home: () => Promise.reject(e), cas: () => Promise.reject(e), cancel: () => Promise.resolve() });

  const kinds: [CalcFailure["kind"], string][] = [
    ["memory", jobText("job.memory")], // G24: out of memory keeps its own line
    ["crashed", jobText("job.crashed")],
    ["engine", t("error.engine")],
  ];
  for (const [kind, text] of kinds)
    it(`a CalcFailure of kind "${kind}" shows its own line, never the JS text (Home and CAS)`, async () => {
      const s = new Session(failing(new CalcFailure(kind, new RangeError("Maximum call stack size exceeded"))), fakeKv());
      await s.submit("1+1");
      s.setView("cas");
      await s.submit("1+1");
      for (const row of [s.home[0], s.cas[0]]) expect(row).toMatchObject({ status: "error", text });
    });

  it("the lines are the app's own", () => {
    expect(jobText("job.crashed")).toBe("The engine stopped on this input and was restarted");
    expect(jobText("job.memory")).toBe("Out of memory: the engine was restarted");
  });

  it("any other rejection shows error.engine, not its text (Home and CAS)", async () => {
    for (const e of [new RangeError("Maximum call stack size exceeded"), new Error("unexpected fatal"), "RuntimeError: unreachable"]) {
      const s = new Session(failing(e), fakeKv());
      await s.submit("1+1");
      s.setView("cas");
      await s.submit("1+1");
      for (const row of [s.home[0], s.cas[0]]) expect(row).toMatchObject({ status: "error", text: t("error.engine") });
    }
  });
});

// R284: the kind of a failed start comes from the port's CalcFailure kind (G315), never its text; no row is added while it stands
describe("a failed engine start", () => {
  const failing = (err: Error): Calc => Object.assign(new ValueCalc(), { ready: () => Promise.reject(err) });
  const cases: [string, Error, string][] = [
    ["a load failure", new CalcFailure("load"), "load"],
    ["a memory failure", new CalcFailure("memory"), "memory"],
    ["a crash", new CalcFailure("crashed"), "crash"],
    ["an engine failure", new CalcFailure("engine"), "crash"],
    ["any other error", new Error("x"), "crash"],
  ];
  for (const [name, err, kind] of cases)
    it(`${name} is kept as "${kind}", and Enter adds no row`, async () => {
      const s = new Session(failing(err), fakeKv());
      await new Promise((r) => setTimeout(r, 0));
      expect(s.engineState).toBe("failed");
      expect(s.engineFailure).toBe(kind);
      expect(s.submit("1+1")).toBeUndefined();
      expect(s.items).toHaveLength(0);
    });
});
