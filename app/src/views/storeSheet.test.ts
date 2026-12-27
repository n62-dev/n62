// SPDX-License-Identifier: GPL-3.0-or-later
// R281 (sd-3, docs/archive/store-design.md design A): the store sheet's model. The letters A–Z as cells, a filled one
// with its value and mark; the other names after them, newest first; a tap on a free letter stores at once, a tap on a
// filled one arms it and a second tap stores, any other press disarms; letters typed filter and Enter stores the typed
// name (digits too). A real Session over the fake engine; `store` records the name the sheet types after ▶.
import { describe, expect, it, vi } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import type { Calc } from "../calc/port.ts";
import type { UserName } from "../engine/defs.ts";
import { keyboard, type Key } from "../keyboard/keyboard.ts";
import { showNames } from "../find/names.svelte.ts";
import { Session, type HistoryItem } from "../state/session.svelte.ts";
import type { Kv } from "../state/storage.ts";
import type { Picked, Sheet } from "./sheet.svelte.ts";
import { sheetLetter, sheetPress } from "./sheetKeys.ts";
import { findHeld, showStore, STORE_SHEET, storedText, typedLatex } from "./storeSheet.svelte.ts";

const kv = (): Kv => ({ get: () => Promise.resolve(undefined), set: () => Promise.resolve() });
const name = (n: string, preview: string, time: number, kind: UserName["kind"] = "var"): UserName => ({ name: n, kind, preview, view: "home", time, mark: "=" });

/** F625: the engine's allocation as the sheet asks it: `mean` and `QR` are Giac's own, any other name is free. */
const giacLike: Calc["allocate"] = (d) => Promise.resolve(d === "mean" || d === "QR" ? { refused: { key: "parse.giacOwnName", name: d } } : { pair: { display: d, engine: d }, fresh: true });
/** The sheet's line once the allocation it asked for has answered. */
const answered = async (sheet: Sheet): Promise<string | undefined> => {
  sheet.level.note?.();
  await new Promise((r) => setTimeout(r, 0));
  return sheet.level.note?.();
};

function setup(names: UserName[] = [name("A", "5", 1), name("C", "299792458", 2), name("rate", "0.0425", 3), name("R2", "10000", 4)], folded: () => boolean = () => false, newName: () => void = () => {}, allocate: Calc["allocate"] = giacLike) {
  const calc = new FakeCalc();
  calc.allocate = allocate;
  const session = new Session(calc, kv());
  session.userNames = names;
  const stored: string[] = [];
  const shell: { sheet: Sheet | null } = { sheet: null };
  showStore({ shell, session, store: (latex) => void stored.push(latex), folded, newName }, "≈ 0.333333333333");
  const sheet = shell.sheet as unknown as Sheet;
  /** A tap on the item `id` (Sheet.svelte's ontap: shell.picked(sheet.activate(i))). */
  const tap = (id: string): void => {
    const p = sheet.activate(sheet.level.items.findIndex((x) => x.id === id));
    if (p.kind === "run") p.item.run?.();
  };
  return { session, sheet, stored, tap };
}

describe("the store sheet's New name… row (R740)", () => {
  it("is the last row while folded, keeps the sheet open and calls newName; unfolded it is not there", () => {
    let calls = 0;
    let folded = true;
    const { sheet, tap } = setup([name("rate", "0.0425", 3)], () => folded, () => void (folded = false, calls++));
    const items = sheet.level.items;
    expect(items.at(-1)).toMatchObject({ id: "new", label: "New name…", keep: true });
    expect(items.filter((x) => x.cell)).toHaveLength(26);
    tap("new");
    expect(calls).toBe(1);
    expect(sheet.level.items.some((x) => x.id === "new")).toBe(false); // the keys are up: the row goes
    expect(setup([]).sheet.level.items.some((x) => x.id === "new")).toBe(false);
  });
});

describe("the store sheet (R281)", () => {
  it("lists A–Z as cells, a filled one with its value and mark, then the other names newest first", () => {
    const { sheet } = setup();
    expect(sheet.id).toBe(STORE_SHEET);
    expect(sheet.letters).toBe(true); // it takes letters: above the keypad, whose Alpha and letters still type
    expect(sheet.path).toBe("Store ≈ 0.333333333333 in");
    const items = sheet.level.items;
    expect(items.filter((x) => x.cell).map((x) => x.label).join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(items[0]).toMatchObject({ label: "A", value: "= 5" });
    expect(items[1]?.value).toBeUndefined(); // B is free
    expect(items.slice(26).map((x) => [x.label, x.value])).toEqual([["R2", "= 10000"], ["rate", "= 0.0425"]]);
    expect(sheet.level.cells).toBe(7);
    expect(sheet.level.rows.every((r) => r.n === undefined)).toBe(true); // no numbers: a digit types into the name
    expect(sheet.level.current?.label).toBe("B"); // it opens on the first free letter
  });

  it("a tap on a free letter stores into it at once", () => {
    const { sheet, stored, tap } = setup();
    tap("name:B");
    expect(stored).toEqual(["B"]);
    expect(sheet.armed).toBeNull();
  });

  it("a tap on a filled letter arms it; the second tap stores", () => {
    const { sheet, stored, tap } = setup();
    tap("name:A");
    expect(stored).toEqual([]);
    expect(sheet.armed).toBe("name:A");
    expect(sheet.level.items[0]?.confirm).toEqual({ cell: "= 5 · again?", note: "A = 5. Tap A again to replace it with ≈ 0.333333333333" });
    tap("name:A");
    expect(stored).toEqual(["A"]);
  });

  it("an inexact value keeps its mark in the question (principle 3): ≈ in the cell and in the line under the grid", () => {
    const { sheet, tap } = setup([{ ...name("A", "0.333333333333", 1), mark: "≈" }, { ...name("f", "", 2, "fn") }]);
    tap("name:A");
    expect(sheet.level.items[0]?.confirm).toEqual({ cell: "≈ 0.333333333333 · again?", note: "A ≈ 0.333333333333. Tap A again to replace it with ≈ 0.333333333333" });
    expect(sheet.level.items[26]?.confirm?.note).toBe("f(…). Tap f again to replace it with ≈ 0.333333333333"); // a function: no value
  });

  it("any other press disarms: a tap on another filled name arms that one, a key disarms", () => {
    const { sheet, stored, tap } = setup();
    tap("name:A");
    tap("name:C");
    expect(sheet.armed).toBe("name:C");
    tap("name:A");
    expect(sheet.armed).toBe("name:A");
    sheet.disarm(); // route.ts: any key but Enter
    tap("name:A");
    expect(stored).toEqual([]);
    expect(sheet.armed).toBe("name:A");
  });

  it("a longer name asks first too and stores as one name", () => {
    const { stored, tap } = setup();
    tap("name:rate");
    tap("name:rate");
    expect(stored).toEqual(["\\operatorname{rate}"]);
  });

  it("Enter on a highlighted filled letter asks as a tap does; on a free one it stores", () => {
    const { sheet, stored } = setup();
    const run = (): void => {
      const p = sheet.enter();
      if (p.kind === "run") p.item.run?.();
    };
    sheet.level.highlight = 0;
    run();
    expect(stored).toEqual([]);
    run();
    expect(stored).toEqual(["A"]);
    sheet.level.highlight = 1;
    run();
    expect(stored).toEqual(["A", "B"]);
  });

  it("letters typed filter; Enter stores a new typed name at once, a stored one asks first (R804)", () => {
    const { sheet, stored } = setup();
    const enter = (): void => {
      const p = sheet.enter();
      if (p.kind === "run") p.item.run?.();
    };
    sheet.level.type("A");
    expect(sheet.level.rows.map((r) => r.item.label)).toEqual(["A"]);
    enter(); // A is stored: the first Enter arms it, as a tap does
    expect(stored).toEqual([]);
    expect(sheet.armed).toBe("name:A");
    expect(sheet.level.note?.()).toBe("A is stored · Enter asks before it is replaced");
    expect(sheet.level.items[0]?.confirm?.note).toBe("A = 5. Enter again replaces it with ≈ 0.333333333333");
    enter();
    expect(stored).toEqual(["A"]);
    sheet.level.filter = "";
    sheet.level.type("R");
    expect(sheet.level.rows.map((r) => r.item.label)).toEqual(["R", "R2", "rate"]);
    sheet.level.type("1");
    expect(sheet.level.rows).toEqual([]);
    enter();
    expect(stored).toEqual(["A", "\\operatorname{R1}"]);
  });

  it("◀ ▶ step a cell, ▲ ▼ a row of cells; from the grid's last row ▼ goes on to the names", () => {
    const { sheet } = setup();
    const at = (): string | undefined => sheet.level.current?.label;
    sheet.level.highlight = 0;
    sheet.right();
    expect(at()).toBe("B");
    expect(sheet.left()).toBe(true); // steps, does not close
    expect(at()).toBe("A");
    sheet.level.move(1);
    expect(at()).toBe("H");
    sheet.level.highlight = 23; // X, the grid's last row (V W X Y Z)
    sheet.level.move(1);
    expect(at()).toBe("R2"); // past Z: on to the names, the newest first
  });
});

describe("letters typed in the store sheet (R804)", () => {
  const enter = (sheet: Sheet): Picked => sheet.enter();
  it("a name that equals no stored one: the line says it is free and what Enter does; Enter stores at once", () => {
    const { sheet, stored } = setup();
    sheet.level.type("Q");
    expect(sheet.level.note?.()).toBe("Q is free · Enter stores ≈ 0.333333333333 in Q · keep typing for a longer name");
    const p = enter(sheet);
    if (p.kind === "run") p.item.run?.();
    expect(stored).toEqual(["Q"]);
  });
  it("R804f1: a name n62 refuses reads the parser's reason, never \"is free\"; Q stays free", () => {
    const refusal: Record<string, string> = {
      sigfig: "sigfig is one of n62's own names",
      sin: "sin is a built-in name: store into another name",
      pi: "pi is a built-in name: store into another name",
    };
    for (const [typed, line] of Object.entries(refusal)) {
      const { sheet } = setup();
      for (const ch of typed) sheet.level.type(ch);
      expect(sheet.level.note?.()).toBe(line);
    }
    const { sheet } = setup();
    sheet.level.type("Q");
    expect(sheet.level.note?.()).toMatch(/^Q is free · Enter stores /);
  });
  it("F625: a name Giac keeps reads the reason Enter would give, as the name grows; a free one reads free", async () => {
    for (const typed of ["mean", "QR"]) {
      const { sheet } = setup();
      for (const ch of typed) sheet.level.type(ch);
      expect(await answered(sheet)).toBe(`${typed} is Giac's own name`);
    }
    const { sheet } = setup();
    sheet.level.type("Q");
    expect(sheet.level.note?.()).toMatch(/^Q is free · /);
    sheet.level.type("R");
    expect(await answered(sheet)).toBe("QR is Giac's own name");
  });
  it("F625: \"checking…\" only when the answer is slow; a failed test leaves the line as free", async () => {
    vi.useFakeTimers();
    try {
      let fail = (_: Error): void => {};
      const slow = setup([], () => false, () => {}, () => new Promise((_, reject) => void (fail = reject))).sheet;
      slow.level.type("Q");
      const before = slow.level.note?.();
      slow.level.type("R");
      expect(slow.level.note?.()).toBe(before); // not yet slow: the line stays as it was, no flash
      await vi.advanceTimersByTimeAsync(400);
      expect(slow.level.note?.()).toBe("QR · checking…");
      fail(new Error("no engine"));
      await vi.advanceTimersByTimeAsync(0);
      expect(slow.level.note?.()).toMatch(/^QR is free · /);
    } finally {
      vi.useRealTimers();
    }
  });
  it("a longer stored name typed in full highlights its row and asks first; part of it is free", async () => {
    const { session, sheet, stored } = setup();
    const held = session.userNames;
    for (const ch of "rat") sheet.level.type(ch);
    expect(await answered(sheet)).toBe("rat is free · Enter stores ≈ 0.333333333333 in rat · keep typing for a longer name");
    session.userNames = held; // (the session's own start read the fake engine's none while the answer was awaited)
    sheet.level.type("e");
    expect(sheet.level.current?.id).toBe("name:rate");
    expect(sheet.level.note?.()).toBe("rate is stored · Enter asks before it is replaced");
    expect(enter(sheet).kind).toBe("stay");
    expect(sheet.armed).toBe("name:rate");
    const p = enter(sheet);
    if (p.kind === "run") p.item.run?.();
    expect(stored).toEqual(["\\operatorname{rate}"]);
  });
  it("a tap on a cell that is not the typed name says Tap, not Enter, and the second tap replaces that cell", () => {
    const { sheet, stored, tap } = setup();
    sheet.level.type("R"); // R is free; R2 and rate are stored and match
    expect(sheet.level.rows.map((r) => r.item.label)).toEqual(["R", "R2", "rate"]);
    tap("name:R2");
    expect(sheet.armed).toBe("name:R2");
    expect(sheet.level.items.find((x) => x.id === "name:R2")?.confirm?.note).toBe("R2 = 10000. Tap R2 again to replace it with ≈ 0.333333333333");
    expect(stored).toEqual([]);
    tap("name:R2");
    expect(stored).toEqual(["\\operatorname{R2}"]);
    // with R2 typed in full the line is Enter's
    sheet.level.type("2");
    expect(sheet.level.items.find((x) => x.id === "name:R2")?.confirm?.note).toBe("R2 = 10000. Enter again replaces it with ≈ 0.333333333333");
  });
  it("any other press disarms it, and a letter after it goes on typing the name", () => {
    const { sheet, stored } = setup();
    sheet.level.type("A");
    enter(sheet);
    expect(sheet.armed).toBe("name:A");
    sheet.disarm(); // route.ts: any key but Enter
    sheet.level.type("1");
    expect(sheet.level.filter).toBe("A1");
    const p = enter(sheet); // A1 is free
    if (p.kind === "run") p.item.run?.();
    expect(stored).toEqual(["\\operatorname{A1}"]);
  });
});

describe("the name typed after ▶ (R281)", () => {
  const names = [name("e_", "2", 1), name("rate", "1", 2)];
  it("findHeld: the stored name typed as written or as the keys type it, else none (R804)", () => {
    expect(findHeld("rate", names)?.name).toBe("rate");
    expect(findHeld("e", names)?.name).toBe("e_");
    expect(findHeld("rat", names)).toBeUndefined();
  });
  it("a stored name as Vars inserts it; one new letter as its key types it; else one name", () => {
    expect(typedLatex("A", names)).toBe("A");
    expect(typedLatex("e", names)).toBe("e"); // the stand-in e_ is typed as e (the parser renames it, as typed)
    expect(typedLatex("x", [])).toBe("x");
    expect(typedLatex("rate", names)).toBe("\\operatorname{rate}");
    expect(typedLatex("A1", names)).toBe("\\operatorname{A1}"); // digits after a letter belong to the name here
    expect(typedLatex("ab", [])).toBe("\\operatorname{ab}");
  });
});

describe("the title's value (R281)", () => {
  it("the line's text before ▶ when no row is stored (not worked out yet: no mark), put in the title when it comes", async () => {
    const session = new Session(new FakeCalc(), kv());
    expect(await storedText(session, undefined, "7\\blacktriangleright")).toBe("7");
    expect(await storedText(session, undefined, "\\blacktriangleright")).toBe("");
    session.userNames = [name("A", "5", 1)]; // (after the session's own start has read its names)
    const shell: { sheet: Sheet | null } = { sheet: null };
    const text = storedText(session, undefined, "2+3\\blacktriangleright");
    showStore({ shell, session, store() {}, folded: () => false, newName() {} }, text);
    expect(shell.sheet?.path).toBe("Store in");
    const sheet = shell.sheet as Sheet;
    sheet.activate(0); // A, filled: armed before the text came
    await text;
    expect(shell.sheet?.path).toBe("Store 2+3 in");
    expect(sheet.level.items[0]?.confirm?.note).toBe("A = 5. Tap A again to replace it with 2+3"); // the question has it too
  });

  it("R301: a row stored onto a line with text before its chip names the line (2+5), not the row (5)", async () => {
    const session = new Session(new FakeCalc(), kv());
    await session.submit("5", "5");
    const row = session.items.at(-1) as HistoryItem;
    expect(row.status).toBe("done");
    expect(await storedText(session, row, "2+\\res{0}{5}\\blacktriangleright")).toBe("2+5");
    // the row alone on the line (an empty line before Store ▶): the row's value, with its mark when it has one (none over the fake engine), as before
    expect(await storedText(session, row, "\\res{0}{5}\\blacktriangleright")).toBe("5");
  });
});

describe("a refusal line lasts until the next press (R998)", () => {
  const key = (id: string): Key => keyboard.byId.get(id) as Key;
  const plain = { shift: false, alpha: false };
  /** The sheet over `shell`, keys pressed as route.ts presses them (sheetPress, with their modifiers). */
  function ctx(shell: { sheet: Sheet | null }, session: Session) {
    const entry = { empty: true, endSelect() {}, run() {} };
    const picked = (p: Picked): void => void (p.kind === "run" && p.item.run?.());
    const sh = Object.assign(shell, { picked, closeSheet: () => void (shell.sheet = null) });
    const c = { session, shell: sh, entry, casKeys: false, sheetLoad: null, waiting: [], dead() {} };
    const press = (id: string, mods = plain): void => void sheetPress(c as never, key(id), undefined, mods);
    /** A letter from a hardware keyboard (π on Shift + 3 goes to the line instead). */
    return Object.assign(press, { letter: (ch: string): void => void sheetLetter(c as never, ch) });
  }
  function store() {
    const made = setup();
    const press = ctx({ sheet: made.sheet }, made.session);
    return { ...made, press };
  }
  /** ▼ until the highlight is on the stored name A, then a pick (a tap): it arms. */
  function pickA(sheet: Sheet, press: (id: string) => void): void {
    for (let i = 0; i < 40 && sheet.level.current?.id !== "name:A"; i++) press("right");
    expect(sheet.level.current?.id).toBe("name:A");
    sheet.activate(sheet.level.highlight);
    expect(sheet.armed).toBe("name:A");
  }

  it("a refused digit, then a move and a pick: the question shows, not the refusal", () => {
    const { sheet, press } = store();
    press("d5");
    expect(sheet.level.said).toMatch(/is not a name/);
    press("right");
    expect(sheet.level.said).toBeUndefined();
    pickA(sheet, press);
    expect(sheet.level.said).toBeUndefined();
    expect(sheet.level.current?.confirm?.note).toMatch(/Tap A again to replace it/);
  });
  it("π, then a tap with no key between: the question shows", () => {
    const { sheet, press, tap } = store();
    press.letter("π");
    expect(sheet.level.said).toMatch(/π is not a name/);
    tap("name:A");
    expect(sheet.armed).toBe("name:A");
    expect(sheet.level.said).toBeUndefined();
  });
  it("a refusal, then Enter on a stored name: the question shows", () => {
    const { sheet, press } = store();
    sheet.level.highlight = 0;
    press("d5");
    press("enter");
    expect(sheet.armed).toBe("name:A");
    expect(sheet.level.said).toBeUndefined();
  });
  it("a refusal after the arming press is the newest press: it shows", () => {
    const { sheet, press, tap } = store();
    tap("name:A");
    press("d5");
    expect(sheet.armed).toBeNull();
    expect(sheet.level.said).toMatch(/is not a name/);
  });
  it("a letter typed or ⌫ after a refusal clears it", () => {
    const { sheet, press } = store();
    press("d5");
    press("div");
    expect(sheet.level.filter).toBe("T");
    expect(sheet.level.said).toBeUndefined();
    press.letter("π");
    expect(sheet.level.said).toMatch(/π is not a name/);
    press("bksp");
    expect(sheet.level.said).toBeUndefined();
  });
  it("Vars: a refused letter, then a move: the highlighted name's details show", () => {
    const session = new Session(new FakeCalc(), kv());
    session.userNames = [name("A", "5", 1), name("C", "2", 2)];
    const shell: { sheet: Sheet | null } = { sheet: null };
    showNames(shell, { empty: true } as never, session, false);
    const sheet = shell.sheet as unknown as Sheet;
    const press = ctx(shell, session);
    press.letter("π");
    expect(sheet.level.said).toMatch(/π is not a name/);
    press("right");
    expect(sheet.level.said).toBeUndefined();
    press.letter("π");
    sheet.level.pickChip("var"); // a tap on a chip is a press too
    expect(sheet.level.said).toBeUndefined();
  });
});
