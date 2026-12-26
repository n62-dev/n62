// SPDX-License-Identifier: GPL-3.0-or-later
// The Format key on a Session: it changes the last result only, persists, and uses the real engine for polar.
import { describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import type { Calc, CasOutcome, HomeOutcome } from "../calc/port.ts";
import { EngineHost } from "../engine/host.ts";
import { defaultHomeSettings, safePrecision } from "../engine/homeEval.ts";
import { giacAvailable, nodeHost } from "../engine/nodeGiac.ts";
import { loadForms, Session } from "./session.svelte.ts";
import { setFmtMode } from "./modeSets.ts";
import { fakeKv } from "./fakeKv.ts";
import { wordStore } from "./wordStore.svelte.ts";
import { ClipActions } from "../clipboard/actions.svelte.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { EntryController } from "../entry/controller.ts";


/** A Calc on the real Giac in this process: Home through EngineHost, CAS echoes its input. */
async function engineCalc(): Promise<Calc> {
  const host = (await nodeHost());
  return Object.assign(new FakeCalc(), {
    ready: () => Promise.resolve(),
    cancel: () => Promise.resolve(),
    home: (giac: string, s: { digits: number; angle: "rad" | "deg" }): Promise<HomeOutcome> => {
      const r = host.home(giac, { ...defaultHomeSettings, digits: s.digits, angle: s.angle }).result;
      return Promise.resolve({
        ok: r.ok,
        display: r.display,
        approximate: r.approximate,
        ...safePrecision(r.display),
        facts: r.facts, // as the app passes them on (calc/portKeys.ts passHome): the mark needs them
        ...(r.value ? { value: r.value } : {}),
        ...(r.exact ? { exact: r.exact } : {}),
      });
    },
    cas: (giac: string): Promise<CasOutcome> => Promise.resolve({ ok: true, text: giac, latex: giac, facts: { exact: false, reliableDigits: null } }),
  });
}

const text = (s: Session, i = -1): string => s.display(s.home.at(i)!).text;

describe.skipIf(!giacAvailable())("Format key (real Giac)", () => {
  it("1/3 goes Standard, Scientific, Engineering and back; earlier results stay as they were", async () => {
    const s = new Session(await engineCalc(), fakeKv());
    await s.submit("\\frac12");
    await s.submit("\\frac13");
    expect(text(s)).toBe("0.333333333333");
    expect(await s.formKey("cycleFormat")).toBe(true);
    expect(text(s)).toBe("3.33333333333E-1");
    await s.formKey("cycleFormat");
    expect(text(s)).toBe("333.333333333E-3");
    await s.formKey("cycleFormat");
    expect(text(s)).toBe("0.333333333333");
    expect(text(s, 0)).toBe("0.5"); // only the last result moved
    expect(s.settings.format).toBe("std"); // and not the global setting
  });

  it("Fixed is a notation of the Format key; the fraction is a b/c's form (R10)", async () => {
    const s = new Session(await engineCalc(), fakeKv());
    setFmtMode(s, "fix", true);
    await s.submit("\\frac73");
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      await s.formKey("cycleFormat");
      seen.push(text(s));
    }
    // from Standard: sci, fix, std (derived: 7/3 = 2.3333…, exponent 0, so eng draws as sci and is skipped, G785)
    expect(seen).toEqual(["2.33333333333E0", "2.3333", "2.33333333333"]);
    const forms: string[] = [];
    for (let i = 0; i < 2; i++) {
      await s.formKey("cycleForm");
      forms.push(text(s));
    }
    expect(forms).toEqual(["7/3", "2.33333333333"]);
    // the Format key leaves a form: back to the number in its notation
    await s.formKey("cycleForm");
    await s.formKey("cycleFormat");
    expect(text(s)).toBe("2.33333333333");
  });

  it("a b/c: 2.5 ↔ 5/2 (G2 item 29, device); a whole number has no other form", async () => {
    const s = new Session(await engineCalc(), fakeKv());
    await s.submit("\\frac52");
    expect(text(s)).toBe("2.5");
    expect(await s.formKey("cycleForm")).toBe(true);
    expect(text(s)).toBe("5/2");
    expect(await s.formKey("cycleForm")).toBe(true);
    expect(text(s)).toBe("2.5");
    await s.submit("2+3");
    expect(await s.formKey("cycleForm")).toBe(false);
    expect(text(s)).toBe("5");
  });

  it("a b/c in CAS: exact 5/2 → 2.5 → 5/2", async () => {
    const s = new Session(await engineCalc(), fakeKv());
    s.setView("cas");
    const cas = (x: Session): string => x.display(x.cas.at(-1)!).text;
    await s.submit("\\frac52");
    expect(cas(s)).toBe("5/2");
    await s.formKey("cycleForm");
    expect(cas(s)).toBe("2.5");
    await s.formKey("cycleForm");
    expect(cas(s)).toBe("5/2");
  });

  it("a b/c: polar for a complex result (engine abs and arg), and back to a+b*i", async () => {
    const s = new Session(await engineCalc(), fakeKv());
    await s.submit("3+4\\mathrm{i}", "3+4*i");
    expect(text(s)).toBe("3+4*i");
    await s.formKey("cycleForm"); // -> polar
    expect(text(s)).toBe("5∡0.927295218002"); // oracle: atan(4/3)
    await s.formKey("cycleForm"); // -> a+b*i
    expect(text(s)).toBe("3+4*i");
    s.setAngle("deg");
    await s.formKey("cycleForm"); // -> polar, now in degrees
    expect(text(s)).toBe("5∡53.1301023542"); // oracle: atan(4/3) in degrees
  });

  it("a unit imaginary part shows as i (regression: 1.73205080757+1*i)", async () => {
    const s = new Session(await engineCalc(), fakeKv());
    await s.submit("sqrt(3)+i", "sqrt(3)+i");
    expect(text(s)).toBe("1.73205080757+i");
  });

  it("the choice survives a reload with the history, and the ticked modes are stored", async () => {
    const kv = fakeKv();
    const a = new Session(await engineCalc(), kv);
    await a.restoreHistory();
    setFmtMode(a, "eng", false);
    await a.submit("\\frac13");
    await a.formKey("cycleFormat");
    expect(text(a)).toBe("3.33333333333E-1");
    a.flushHistory();
    const b = new Session(await engineCalc(), kv);
    await b.restore();
    expect(b.settings.fmtCycle).toEqual(["std", "sci"]);
    expect(text(b)).toBe("3.33333333333E-1");
  });

  it("R192: an integer in a base form draws formatBase's text with the value's mark, survives a reload, and the Format key leaves it", async () => {
    await loadForms(); // the lazy forms chunk draws the base forms (main.ts fetches it when idle)
    const kv = fakeKv();
    const a = new Session(await engineCalc(), kv);
    await a.restoreHistory();
    await a.submit("2^{64}-1");
    const item = a.home.at(-1)!;
    expect(text(a)).toBe("1.84467440737E19");
    item.fmt = "hex"; // R193's Base menu sets it
    expect(a.display(item)).toEqual({ text: "0xFFFFFFFFFFFFFFFF", latex: "\\mathrm{0xFFFFFFFFFFFFFFFF}" });
    expect(a.mark(item)).toEqual(a.mark({ ...item, fmt: "frac" })); // the integer drawn whole (this stub's facts are the display's)
    await a.submit("255");
    const n = a.home.at(-1)!;
    const before = a.mark(n);
    n.fmt = "oct";
    expect(text(a)).toBe("0o377");
    expect(a.mark(n)).toEqual(before); // the value's mark (this stub engine carries no exact facts)
    a.saveHistory();
    a.flushHistory();
    const b = new Session(await engineCalc(), kv);
    await b.restore();
    expect(text(b, -2)).toBe("0xFFFFFFFFFFFFFFFF");
    expect(text(b)).toBe("0o377");
    expect(await b.formKey("cycleFormat")).toBe(true);
    expect(text(b)).toBe("255");
    await b.submit("-1");
    b.home.at(-1)!.fmt = "bin"; // outside the unsigned word: the number keeps its form
    expect(text(b)).toBe("-1");
  });

  // G915 (F610): -1 in a signed byte is drawn 0xFF, but a typed 0xFF is 255 (R191), so the value goes on as -1 (derived).
  it("G915: a negative value in a signed base form goes on a line as its decimal, chip and frozen Ans; a positive one keeps the base", async () => {
    await loadForms();
    const before = wordStore.value;
    wordStore.set({ bits: 8, signed: true });
    try {
      const s = new Session(await engineCalc(), fakeKv());
      const chips: string[] = [];
      let sent: { value: string; maths: boolean } | undefined;
      const entry = {
        insert: (l: string) => void chips.push(l),
        insertResult: (l: string, chip: { value: string }, maths: boolean) => {
          chips.push(l);
          sent = { value: chip.value, maths };
        },
      } as unknown as EntryController;
      const clip = new ClipActions(s, { app: null, showsEntry: true } as unknown as AppShell, entry, { insert() {} });
      for (const [typed, base, row, chip] of [
        ["-1", "hex", "0xFF", "-1"],
        ["-128", "bin", "0b10000000", "-128"],
        ["-1", "oct", "0o377", "-1"],
        ["127", "hex", "0x7F", "\\mathrm{0x7F}"],
      ] as const) {
        await s.submit(typed);
        const item = s.home.at(-1)!;
        item.fmt = base;
        expect(s.display(item).text).toBe(row); // the row itself stays in its base
        clip.insertResult(item);
        expect(chips.at(-1)).toBe(chip);
        expect(s.ansOf(item, s.chipFor(item)!).shown).toBe(chip);
      }
      // more digits than are shown: the decimal is drawn rounded (≈), so it goes on as the chip of the exact integer, never as maths
      wordStore.set({ bits: 64, signed: true });
      await s.submit("-1234567890123");
      const long = s.home.at(-1)!;
      long.fmt = "hex";
      expect(s.display(long).text).toBe("0xFFFFFEE08E04FB35"); // 2^64 - 1234567890123 (derived)
      clip.insertResult(long);
      expect(sent).toEqual({ value: "-1234567890123", maths: false });
      wordStore.set({ bits: 8, signed: false }); // unsigned: 255 is 0xFF, and typed and chipped agree
      await s.submit("255");
      const n = s.home.at(-1)!;
      n.fmt = "hex";
      clip.insertResult(n);
      expect(chips.at(-1)).toBe("\\mathrm{0xFF}");
    } finally {
      wordStore.set(before ?? { bits: 64, signed: false });
    }
  });
});

describe("Format key (stub engine)", () => {
  it("does nothing when the last result is not a number, and in a CAS result that is symbolic", async () => {
    const s = new Session(new FakeCalc(), fakeKv());
    await s.submit("x");
    expect(await s.formKey("cycleFormat")).toBe(false);
    s.setView("cas");
    await s.submit("x");
    expect(await s.formKey("cycleFormat")).toBe(false);
  });

  it("a CAS number cycles from its exact form through the modes and returns to it", async () => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.setView("cas");
    await s.submit("\\frac14", "1/4");
    const item = s.cas[0]!;
    const shown = (): string => s.display(item).text;
    expect(shown()).toBe("1/4");
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      await s.formKey("cycleFormat");
      seen.push(shown());
    }
    expect(seen).toEqual(["0.25", "2.50000000000E-1", "250.000000000E-3", "1/4"]);
  });

  it("settings: unticking everything keeps the default cycle; vibration settings are clamped and stored", async () => {
    const kv = fakeKv();
    const s = new Session(new FakeCalc(), kv);
    for (const m of ["std", "sci", "eng"] as const) setFmtMode(s, m, false);
    expect(s.settings.fmtCycle).toEqual(["std", "sci", "eng"]);
    expect(s.settings.haptics).toEqual({ on: false, strength: 50, ms: 15, click: false });
    s.setHaptics({ on: true, strength: 500, ms: 1 });
    expect(s.settings.haptics).toEqual({ on: true, strength: 100, ms: 5, click: false });
    s.setHaptics({ strength: 30, ms: 20 });
    const t = new Session(new FakeCalc(), kv);
    await t.restoreSettings();
    expect(t.settings.haptics).toEqual({ on: true, strength: 30, ms: 20, click: false });
  });
});
