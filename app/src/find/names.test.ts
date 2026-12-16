// SPDX-License-Identifier: GPL-3.0-or-later
// R4b: Vars and Memory over the session's names (docs/04 3.4, 5.1): live items, Vars' insert, Memory's delete and
// clear all, and the search that is read again after a deletion.
import { describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import type { UserName } from "../engine/defs.ts";
import type { EntryController } from "../entry/controller.ts";
import { Session } from "../state/session.svelte.ts";
import type { Kv } from "../state/storage.ts";
import { Sheet } from "../views/sheet.svelte.ts";
import { nameRow, liveItem, nameLatex, showNames } from "./names.svelte.ts";

const kv = (): Kv => ({ get: () => Promise.resolve(undefined), set: () => Promise.resolve() });
const name = (n: string, kind: UserName["kind"], preview: string, time: number): UserName => ({ name: n, kind, preview, view: "home", time });

function setup(memory: boolean) {
  const copied: string[] = [];
  const withClip = (run: (c: never) => void): void => run({ copyName: (n: string) => void copied.push(n) } as never);
  const session = new Session(new FakeCalc(), kv());
  session.userNames = [{ ...name("A", "var", "5", 1), mark: "=" }, { ...name("b_1", "var", "7", 2), mark: "=" }, name("p", "fn", "done", 3), name("area", "fn", "done", 4)];
  const inserted: string[] = [];
  const entry = { run: (a: { kind: string; latex?: string }) => void inserted.push(a.latex ?? "") } as unknown as EntryController;
  const shell: { sheet: Sheet | null } = { sheet: null };
  showNames(shell, entry, session, memory, withClip);
  return { session, inserted, copied, sheet: shell.sheet as Sheet };
}

describe("R818: the tag of a name's row", () => {
  const ctx = new Session(new FakeCalc(), kv()).displayContext();
  const tag = (preview: string, shape?: UserName["shape"], kind: UserName["kind"] = "var") => nameRow({ ...name("N", kind, preview, 1), ...(shape ? { shape } : {}) }, ctx, "var:N", false).tag;
  it("carries the word for what the name holds, a plain number none", () => {
    expect([tag("{1,2}", "list"), tag("[[1,2],[3,4]]", "matrix"), tag("3+4i", "complex"), tag("done", "function", "fn"), tag("12", "unit")]).toEqual(["list", "matrix", "complex", "function", "unit"]);
    expect(tag("5")).toBeUndefined();
  });
  it("the cell of the grid carries it too (the line under the grid shows it)", () => {
    expect(nameRow({ ...name("L", "var", "{1,2}", 1), shape: "list" }, ctx, "var:L", true)).toMatchObject({ cell: true, tag: "list" });
  });
});

describe("live items", () => {
  it("a variable inserts its name as the keys type it, a function a call with the cursor in the argument", () => {
    expect(liveItem(name("A", "var", "5", 0))).toMatchObject({ id: "var:A", kind: "var", insert: "A", names: ["A"], desc: "5" });
    expect(liveItem(name("b_1", "var", "7", 0)).insert).toBe("b_{1}");
    expect(liveItem(name("p", "fn", "", 0))).toMatchObject({ id: "userfn:p", kind: "userfn", insert: "\\operatorname{p}\\left(#0\\right)" });
    expect(liveItem(name("area", "fn", "", 0)).insert).toBe("\\operatorname{area}\\left(#0\\right)");
  });
});

describe("R258: a stored value of more than one letter", () => {
  it("goes on the line as one name, \\operatorname{…} with \\_ for _ (as functionInsert writes a function)", () => {
    const ins = (n: string): string => liveItem(name(n, "var", "1", 0)).insert ?? "";
    expect(ins("rate")).toBe("\\operatorname{rate}");
    expect(ins("A1")).toBe("\\operatorname{A1}");
    expect(ins("ab")).toBe("\\operatorname{ab}");
    expect(ins("pi2")).toBe("\\operatorname{pi2}");
    expect(ins("g0")).toBe("\\operatorname{g0}");
    expect(ins("beam_w")).toBe("\\operatorname{beam\\_w}");
  });
  it("controls: one letter, a letter with a subscript and a Greek stand-in keep today's form", () => {
    const ins = (n: string): string => liveItem(name(n, "var", "1", 0)).insert ?? "";
    expect(ins("A")).toBe("A");
    expect(ins("x_1")).toBe("x_{1}");
    expect(ins("k_B")).toBe("k_{B}");
    expect(ins("theta")).toBe("\\theta ");
    expect(ins("beta_")).toBe("\\beta ");
  });
});

describe("R337: a variable stored as e or i (the stand-ins e_, i_, R67)", () => {
  it("goes on the line as the letter the keys type, never the stand-in with an empty subscript", () => {
    expect(nameLatex("e_")).toBe("e");
    expect(nameLatex("i_")).toBe("i");
    expect(liveItem(name("e_", "var", "5", 0)).insert).toBe("e");
    expect(liveItem(name("i_", "var", "7", 0)).insert).toBe("i");
  });
  it("controls: x_1, k_B, beta_ and rate keep today's form; a function e_ keeps R260f1's call", () => {
    expect(nameLatex("x_1")).toBe("x_{1}");
    expect(nameLatex("k_B")).toBe("k_{B}");
    expect(nameLatex("beta_")).toBe("\\beta ");
    expect(nameLatex("rate")).toBe("\\operatorname{rate}");
    expect(liveItem(name("e_", "fn", "", 0)).insert).toBe("\\operatorname{e}\\left(#0\\right)");
  });
});

describe("Vars", () => {
  const stored = (sheet: Sheet) => sheet.level.items.filter((r) => !r.id.startsWith("name:")).map((r) => r.id);
  it("draws the store sheet's grid (R282): A–Z as cells with a stored one's value, then the other names newest first; it opens on the newest", () => {
    const { sheet } = setup(false);
    expect(sheet.id).toBe("find");
    expect(sheet.level.cells).toBe(7);
    const cells = sheet.level.items.filter((r) => r.cell);
    expect(cells.map((r) => r.label).join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(cells[0]).toMatchObject({ id: "var:A", value: "= 5", preview: "A = 5" });
    expect(cells[1]).toMatchObject({ id: "name:B" }); // free: no value, and no line under the grid (R1041)
    expect(cells[1]?.preview).toBeUndefined();
    expect(cells[1]?.value).toBeUndefined();
    expect(stored(sheet)).toEqual(["var:A", "userfn:area", "userfn:p", "var:b_1"]); // the cell, then the rest newest first
    expect(sheet.level.rows.every((r) => r.n === undefined)).toBe(true); // a grid has no numbers
    expect(sheet.level.current?.id).toBe("userfn:area"); // the newest name, as before
  });
  it("a tap on a letter inserts its name, a stored one or a free one; the sheet closes, then the name goes in", () => {
    const { sheet, inserted } = setup(false);
    for (const id of ["var:A", "name:B", "var:b_1", "userfn:p"]) {
      const p = sheet.activate(sheet.level.items.findIndex((r) => r.id === id));
      expect(p.kind).toBe("run");
      if (p.kind === "run") p.item.run?.();
    }
    expect(inserted).toEqual(["A", "B", "b_{1}", "\\operatorname{p}\\left(#0\\right)"]);
  });
  it("a typed letter searches the names as before: the hits are rows, without the grid or numbers", () => {
    const { sheet, inserted } = setup(false);
    sheet.level.type("a");
    expect(sheet.level.items.map((r) => r.id)).toEqual(["var:A", "userfn:area", "typed"]); // R357: a, not stored (A is), is the typed row after the hits
    expect(sheet.level.items[2]?.label).toBe("Insert a");
    expect(sheet.level.items.some((r) => r.cell)).toBe(false);
    expect(sheet.level.items[0]?.preview).toBe("A = 5");
    const p = sheet.activate(0);
    expect(p.kind).toBe("run");
    if (p.kind === "run") p.item.run?.();
    expect(inserted).toEqual(["A"]);
  });
  it("with no names every letter is a free cell", () => {
    const session = new Session(new FakeCalc(), kv());
    const shell: { sheet: Sheet | null } = { sheet: null };
    showNames(shell, { run: () => undefined } as unknown as EntryController, session, false);
    const items = (shell.sheet as Sheet).level.items;
    expect(items).toHaveLength(26);
    expect(items.every((r) => r.cell && r.id.startsWith("name:"))).toBe(true);
  });
});

describe("marks (S53f1, store-bu-1)", () => {
  const rowOf = (n: UserName, memory = false) => {
    const session = new Session(new FakeCalc(), kv());
    session.userNames = [n];
    const shell: { sheet: Sheet | null } = { sheet: null };
    showNames(shell, { run: () => undefined } as unknown as EntryController, session, memory);
    return (shell.sheet as Sheet).level.items.find((r) => !r.id.startsWith("name:"));
  };
  const third = { ...name("A", "var", "0.333333333333", 1), facts: { exact: false, reliableDigits: null } };
  it("a name stored from 1/3 reads ≈, in the row and its details line, as History would draw it", () => {
    expect(rowOf(third)?.preview).toBe("A ≈ 0.333333333333");
    expect(rowOf(third)?.value).toBe("≈ 0.333333333333");
    expect(rowOf(third, true)?.preview).toBe("A ≈ 0.333333333333");
  });
  it("an exact name carries the mark the engine noted when it was stored (1/3 stores no facts)", () => {
    expect(rowOf({ ...name("A", "var", "0.333333333333", 1), mark: "≈" })?.preview).toBe("A ≈ 0.333333333333");
    expect(rowOf({ ...name("A", "var", "[0.333333333333,1]", 1), mark: "≈" })?.value).toBe("≈ [0.333333333333,1]");
  });
  it("a name with no facts and no mark (an old saved log) shows no mark, not =", () => {
    expect(rowOf(name("A", "var", "0.333333333333", 1))?.preview).toBe("A 0.333333333333");
    expect(rowOf(name("A", "var", "0.333333333333", 1))?.value).toBe("0.333333333333");
  });
  it("the mark is worked out for the preview as drawn, not for the Digits now (reliable 7, a 12-digit preview: ⚠ 7)", () => {
    const wrong = { ...third, facts: { exact: false, reliableDigits: 7 } };
    const rows = (digits: number) => {
      const session = new Session(new FakeCalc(), kv());
      session.userNames = [wrong];
      session.settings.digits = digits;
      const shell: { sheet: Sheet | null } = { sheet: null };
      showNames(shell, { run: () => undefined } as unknown as EntryController, session, false);
      return (shell.sheet as Sheet).level.items.find((r) => !r.id.startsWith("name:"));
    };
    expect(rows(6)?.value).toBe("⚠ 7 0.333333333333");
    expect(rows(6)?.preview).toBe("A ⚠ 7 0.333333333333");
    expect(rows(12)?.value).toBe("⚠ 7 0.333333333333");
  });
  it("a name whose confirmed digits are fewer than shown reads ⚠ n; an un-audited float a bare ⚠", () => {
    expect(rowOf({ ...third, facts: { exact: false, reliableDigits: 7 } })?.value).toBe("⚠ 7 0.333333333333");
    expect(rowOf({ ...third, facts: { exact: false, reliableDigits: null, warn: "unaudited" } })?.value).toBe("⚠ 0.333333333333");
  });
  it("a value that is not one decimal (a list) still takes ≈ from its facts, never =", () => {
    expect(rowOf({ ...third, preview: "[1,2]" })?.preview).toBe("A ≈ [1,2]");
  });
  it("control: an exact name keeps =", () => {
    expect(rowOf({ ...name("A", "var", "5", 1), mark: "=" })?.preview).toBe("A = 5");
    expect(rowOf({ ...name("A", "var", "5", 1), facts: { exact: true, reliableDigits: null } })?.preview).toBe("A = 5");
  });
  it("a function has no mark", () => {
    expect(rowOf(name("p", "fn", "done", 1))?.preview).toBe("p(…)");
  });
});

describe("Memory", () => {
  it("a pick copies the name's value (R815): nothing is deleted and the sheet stays", () => {
    const { sheet, session, copied } = setup(true);
    sheet.level.type("a");
    expect(sheet.activate(0)).toEqual({ kind: "stay" });
    expect(copied).toEqual(["A"]);
    expect(session.userNames.map((u) => u.name)).toEqual(["A", "b_1", "p", "area"]);
    expect(sheet.level.items.map((r) => r.id)).toEqual(["var:A", "userfn:area"]);
  });

  it("a swipe deletes the name and the sheet stays; the hits are read again", () => {
    const { sheet, session } = setup(true);
    expect(sheet.level.items.at(-1)?.id).toBe("clearall");
    sheet.level.type("a");
    expect(sheet.level.items.map((r) => r.id)).toEqual(["var:A", "userfn:area"]); // (Memory has no typed row, R357)
    sheet.level.items[0]?.swipe?.();
    expect(session.userNames.map((u) => u.name)).toEqual(["b_1", "p", "area"]);
    expect(sheet.level.items.map((r) => r.id)).toEqual(["userfn:area"]);
    expect(sheet.level.highlight).toBe(0);
  });

  it("Clear all asks once, clears on the second pick, and is gone with the last name", () => {
    const { sheet, session } = setup(true);
    const last = () => sheet.level.items.length - 1;
    expect(sheet.level.items[last()]?.label).toBe("Clear all");
    sheet.activate(last());
    expect(sheet.level.items[last()]?.label).toBe("Enter again clears 4");
    expect(session.userNames).toHaveLength(4);
    sheet.activate(last());
    expect(session.userNames).toEqual([]);
    expect(sheet.level.items).toEqual([]);
  });

  it("deleting a row disarms Clear all", () => {
    const { sheet } = setup(true);
    sheet.activate(sheet.level.items.length - 1);
    sheet.level.items[0]?.swipe?.();
    expect(sheet.level.items.at(-1)?.label).toBe("Clear all");
  });
});

// R813: a swipe left on a name's row in Memory deletes it (Sheet.svelte turns an item's `swipe` into rowSwipe); Vars, a search's
// hits in Vars, Clear all and the Undo row carry none.
describe("R815: Memory's and Vars' rows copy", () => {
  it("every name row of Memory and of Vars (list and cells) carries `copy`, which asks the clipboard for that name; Clear all does not", () => {
    const m = setup(true);
    expect(m.sheet.level.items.filter((i) => i.copy).map((i) => i.id)).toEqual(["userfn:area", "userfn:p", "var:b_1", "var:A"]);
    expect(m.sheet.level.items.find((i) => i.id === "clearall")?.copy).toBeUndefined();
    m.sheet.level.items.find((i) => i.id === "var:b_1")?.copy?.();
    expect(m.copied).toEqual(["b_1"]);
    const v = setup(false);
    expect(v.sheet.level.items.filter((i) => i.copy).map((i) => i.id).sort()).toEqual(["userfn:area", "userfn:p", "var:A", "var:b_1"]);
    v.sheet.level.items.find((i) => i.id === "var:A")?.copy?.();
    expect(v.copied).toEqual(["A"]);
    expect(v.inserted).toEqual([]); // a hold inserts nothing
  });
});

describe("R813: Memory's swipe", () => {
  it("only Memory's name rows carry a swipe; Vars' rows and cells do not, nor Clear all", () => {
    const m = setup(true).sheet.level.items;
    expect(m.filter((i) => i.swipe).map((i) => i.id)).toEqual(["userfn:area", "userfn:p", "var:b_1", "var:A"]);
    expect(m.find((i) => i.id === "clearall")?.swipe).toBeUndefined();
    const v = setup(false).sheet;
    expect(v.level.items.some((i) => i.swipe)).toBe(false);
    v.level.type("a");
    expect(v.level.items.some((i) => i.swipe)).toBe(false);
  });

  it("the swipe deletes that name and leaves the sheet open on the others", () => {
    const { sheet, session } = setup(true);
    sheet.level.items.find((i) => i.id === "var:A")?.swipe?.();
    expect(session.userNames.map((u) => u.name)).toEqual(["b_1", "p", "area"]);
    expect(sheet.level.items.some((i) => i.id === "var:A")).toBe(false);
    expect(sheet.level.items.at(-1)?.id === "clearall" || sheet.level.items.at(-1)?.id === "undo").toBe(true);
  });
});

// R260 (vr-2): the engine's stand-in never reaches the user: Vars' row, its details line and the Find item read the
// name as typed (render/home.ts typedName), while a pick still inserts and deletes the stored name.
describe("R260: a stand-in shown as the letter typed", () => {
  it("beta_ and e_ are drawn β and e in the row, the details line and the live item's title", () => {
    const session = new Session(new FakeCalc(), kv());
    session.userNames = [{ ...name("beta_", "var", "2", 1), mark: "=" }, name("e_", "fn", "done", 2)];
    const shell: { sheet: Sheet | null } = { sheet: null };
    const entry = { run: () => {} } as unknown as EntryController;
    for (const memory of [false, true]) {
      showNames(shell, entry, session, memory); // Vars (the grid) and Memory (the list)
      const rows = (shell.sheet as Sheet).level.items.filter((r) => !r.id.startsWith("name:") && r.id !== "clearall");
      expect(rows.map((r) => r.label)).toEqual(["e", "β"]);
      expect(rows.map((r) => r.preview)).toEqual(["e(…)", "β = 2"]);
    }
    expect(liveItem(name("beta_", "var", "2", 0)).title).toBe("β");
    expect(liveItem(name("e_", "fn", "", 0)).title).toBe("e");
  });

  it("control: a name without a stand-in is shown as stored", () => {
    expect(liveItem(name("rate", "var", "2", 0)).title).toBe("rate");
    expect(liveItem(name("A", "var", "2", 0)).title).toBe("A");
  });
});

// R819: filter chips at the top of Vars and Memory, over R818's shape: All, then a chip per kind a stored name has.
describe("R819: the filter chips", () => {
  const open = (memory: boolean, names?: UserName[]) => {
    const session = new Session(new FakeCalc(), kv());
    session.userNames = names ?? [
      { ...name("A", "var", "5", 1), mark: "=" },
      { ...name("L", "var", "{1,2}", 2), shape: "list" },
      { ...name("M", "var", "[[1,2],[3,4]]", 3), shape: "matrix" },
    ];
    const shell: { sheet: Sheet | null } = { sheet: null };
    showNames(shell, { run: () => {} } as unknown as EntryController, session, memory);
    const level = (shell.sheet as Sheet).level;
    const shown = (): string[] => level.items.filter((i) => !i.id.startsWith("name:") && i.id !== "clearall").map((i) => i.id);
    return { level, session, shell, shown };
  };
  for (const memory of [false, true])
    describe(memory ? "Memory" : "Vars", () => {
      it("the chips are All, Lists, Matrices; Lists leaves L, All and a second tap on the chip bring everything back", () => {
        const { level, shown } = open(memory);
        expect(level.chips?.().map((c) => c.label)).toEqual(["All", "Lists", "Matrices"]);
        expect(shown().sort()).toEqual(["var:A", "var:L", "var:M"]);
        level.pickChip("list");
        expect(level.chip).toBe("list");
        expect(shown()).toEqual(["var:L"]);
        level.pickChip("");
        expect(shown().sort()).toEqual(["var:A", "var:L", "var:M"]);
        level.pickChip("matrix");
        expect(shown()).toEqual(["var:M"]);
        level.pickChip("matrix"); // the chosen chip again: everything
        expect(level.chip).toBe("");
        expect(shown()).toHaveLength(3);
      });
      it("typed letters search within the chip's names", () => {
        const { level, shown } = open(memory);
        level.pickChip("list");
        level.type("l");
        expect(shown()).toEqual(["var:L"]);
        level.backspace();
        level.type("m"); // M is a matrix, not in Lists
        expect(shown()).toEqual([]);
      });
      it("each chip has a spoken name, 'Lists, filter'", () => {
        expect(open(memory).level.chips?.().map((c) => c.spoken)).toEqual(["All, filter", "Lists, filter", "Matrices, filter"]);
      });
      it("control: with only plain numbers, or only one kind, there is no chip row", () => {
        expect(open(memory, [{ ...name("A", "var", "5", 1), mark: "=" }, { ...name("B", "var", "6", 2), mark: "=" }]).level.chips?.()).toEqual([]);
        expect(open(memory, [{ ...name("L", "var", "{1}", 1), shape: "list" }, { ...name("K", "var", "{2}", 2), shape: "list" }]).level.chips?.()).toEqual([]);
        expect(open(memory, []).level.chips?.()).toEqual([]);
      });
      it("a kind nobody has shows no chip; a function and a complex number are chips when present", () => {
        const names = [{ ...name("A", "var", "5", 1), mark: "=" as const }, { ...name("z", "var", "3+4i", 2), shape: "complex" as const }, { ...name("f", "fn", "done", 3), shape: "function" as const }];
        expect(open(memory, names).level.chips?.().map((c) => c.label)).toEqual(["All", "Complex", "Functions"]);
      });
      it("a chip whose last name was deleted falls back to All", () => {
        const { level, session, shown } = open(memory);
        level.pickChip("list");
        session.userNames = session.userNames.filter((u) => u.name !== "L");
        level.refresh();
        expect(shown().sort()).toEqual(["var:A", "var:M"]);
      });
    });
  it("Vars' grid shows only the cells of the chosen kind; the rest follow", () => {
    const { level } = open(false, [{ ...name("L", "var", "{1}", 1), shape: "list" }, { ...name("rate", "var", "{2}", 2), shape: "list" }, { ...name("M", "var", "[[1]]", 3), shape: "matrix" }]);
    level.pickChip("list");
    expect(level.items.map((i) => i.id)).toEqual(["var:L", "var:rate"]);
    expect(level.items.map((i) => i.cell === true)).toEqual([true, false]);
    level.pickChip("list");
    expect(level.items.filter((i) => i.cell).length).toBe(26);
  });
  it("control: the store sheet's names have no chips", async () => {
    const sheet = new Sheet("find", "Store", () => [], {});
    expect(sheet.level.chips).toBeUndefined();
  });
});
