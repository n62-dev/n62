// SPDX-License-Identifier: GPL-3.0-or-later
// The sheet model and its keys (docs/05 3.1 with section 7).
import { beforeEach, describe, expect, it } from "vitest";
import type { MenuItem } from "../apps/types.ts";
import { keyboard, type Key } from "../keyboard/keyboard.ts";
import { lastPicks } from "./picks.ts";
import { FILTER_ABOVE, Sheet, matches } from "./sheet.svelte.ts";
import { letterOf, sheetKey } from "./sheetKeys.ts";

const ran: string[] = [];
const item = (id: string, extra: Partial<MenuItem> = {}): MenuItem => ({ id, label: id, run: () => void ran.push(id), ...extra });
const key = (id: string): Key => {
  const k = keyboard.byId.get(id);
  if (!k) throw new Error(`no key ${id}`);
  return k;
};

beforeEach(() => {
  ran.length = 0;
  lastPicks.clear();
});

describe("Sheet: picking", () => {
  const plot = (): MenuItem[] => [
    item("Root"),
    item("Extremum", { disabled: true, reason: "Define a function first" }),
    item("Intersection", { submenu: { title: "Intersection of F1(x) and", items: [item("F2(x)"), item("x-axis")] } }),
    item("Slope"),
  ];

  it("a digit picks the row with that number; disabled rows keep their place and number, and do nothing", () => {
    const s = new Sheet("t", "Menu", plot);
    expect(s.level.rows.map((r) => r.n)).toEqual([1, 2, 3, 4]);
    expect(s.pickNumber(2)).toMatchObject({ kind: "stay", dead: true });
    expect(s.pickNumber(4)).toMatchObject({ kind: "run", item: { id: "Slope" } });
  });

  it("starts on the first row that can be picked, Enter picks the highlighted row", () => {
    const s = new Sheet("t", "Menu", () => [item("a", { disabled: true }), item("b"), item("c")]);
    expect(s.level.current?.id).toBe("b");
    expect(s.enter()).toMatchObject({ kind: "run", item: { id: "b" } });
  });

  it("▲ ▼ move round the ends and may rest on a disabled row (to read its reason); Enter there does nothing", () => {
    const s = new Sheet("t", "Menu", plot);
    expect(s.level.current?.id).toBe("Root");
    s.level.move(-1);
    expect(s.level.current?.id).toBe("Slope");
    s.level.move(1);
    s.level.move(1);
    expect(s.level.current?.id).toBe("Extremum");
    expect(s.enter()).toMatchObject({ kind: "stay", dead: true });
  });

  it("a submenu opens on top (digit, Enter or ▶), the path is in the title; back returns, false at the root", () => {
    const s = new Sheet("t", "Menu", plot);
    expect(s.right()).toEqual({ kind: "stay" }); // Root has no submenu
    expect(s.depth).toBe(1);
    s.pickNumber(3);
    expect(s.depth).toBe(2);
    expect(s.path).toBe("Menu › Intersection of F1(x) and");
    expect(s.level.title).toBe("Intersection of F1(x) and");
    expect(s.back()).toBe(true);
    expect(s.level.current?.id).toBe("Intersection");
    s.level.move(1);
    s.level.move(-1);
    s.right();
    expect(s.depth).toBe(2);
    expect(s.pickNumber(2)).toMatchObject({ kind: "run", item: { id: "x-axis" } });
    s.back();
    expect(s.back()).toBe(false);
  });

  it("0 picks the tenth row; rows 11 and 12 are numbered 11 and 12 (R780: the keys after 0)", () => {
    const s = new Sheet("t", "Long", () => Array.from({ length: 12 }, (_, i) => item(`i${i + 1}`)));
    const rows = s.level.rows;
    expect(rows.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(s.level.numbered).toBe(12);
    expect(s.pickNumber(10)).toMatchObject({ item: { id: "i10" } });
    expect(s.pickNumber(11)).toMatchObject({ item: { id: "i11" } });
    expect(s.pickNumber(12)).toMatchObject({ item: { id: "i12" } });
  });

  it("a list of more than 12 rows numbers 1…10 only; a tap still reaches the rest", () => {
    const s = new Sheet("t", "Longer", () => Array.from({ length: 13 }, (_, i) => item(`i${i + 1}`)));
    expect(s.level.rows.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, undefined, undefined, undefined]);
    expect(s.level.numbered).toBe(10);
    expect(s.pickNumber(11)).toEqual({ kind: "stay" });
    expect(s.activate(12)).toMatchObject({ item: { id: "i13" } });
  });

  it("a typed filter numbers the matches in order, up to 12 in a list of at most 12 rows", () => {
    const s = new Sheet("t", "Long", () => Array.from({ length: 12 }, (_, i) => item(`i${i + 1}`)));
    s.level.filter = "i1";
    expect(s.level.rows.map((r) => [r.item.id, r.n])).toEqual([["i1", 1], ["i10", 2], ["i11", 3], ["i12", 4]]);
    expect(s.level.numbered).toBe(4);
  });
});

// R1047 (docs/05 3.7): a digit or Enter on a disabled row is a dead press; everything else that stays is a plain stay.
describe("Sheet: a dead press on a disabled row (R1047)", () => {
  const rows = (): MenuItem[] => [
    item("off", { disabled: true, reason: "No result yet" }),
    item("sub", { submenu: { title: "S", items: [item("x")] } }),
    item("ask", { confirm: { cell: "Ask", note: "Sure?" } }),
    item("on"),
  ];
  it("a digit and Enter on a disabled row report a refusal with the row's reason", () => {
    const s = new Sheet("t", "Menu", rows);
    expect(s.pickNumber(1)).toEqual({ kind: "stay", dead: true, why: "No result yet" });
    s.level.highlight = 0;
    expect(s.enter()).toEqual({ kind: "stay", dead: true, why: "No result yet" });
    const plain = new Sheet("t", "Menu", () => [item("off", { disabled: true })]);
    expect(plain.pickNumber(1)).toEqual({ kind: "stay", dead: true });
  });
  it("an enabled row, a submenu, an armed first pick and a digit past the last row stay what they are", () => {
    const s = new Sheet("t", "Menu", rows);
    expect(s.pickNumber(4)).toMatchObject({ kind: "run", item: { id: "on" } });
    expect(s.pickNumber(2)).toEqual({ kind: "stay" });
    expect(s.depth).toBe(2);
    s.back();
    expect(s.pickNumber(3)).toEqual({ kind: "stay" }); // armed, R281
    expect(s.pickNumber(9)).toEqual({ kind: "stay" });
  });
  it("a tap on a disabled row (activate) is not changed by it either way: it runs nothing", () => {
    const s = new Sheet("t", "Menu", rows);
    expect(s.activate(0)).not.toHaveProperty("kind", "run");
    expect(ran).toEqual([]);
  });
});

describe("Sheet: the last pick is remembered per sheet and level", () => {
  it("reopening highlights the item picked last (Menu + Enter repeats it)", () => {
    const items = (): MenuItem[] => [item("a"), item("b"), item("c")];
    new Sheet("menu:home", "Menu", items).pickNumber(3);
    expect(new Sheet("menu:home", "Menu", items).level.current?.id).toBe("c");
    expect(new Sheet("menu:function:plot", "Menu", items).level.current?.id).toBe("a"); // another sheet
  });
  it("is kept by item id, so it follows the item; a pick that is now disabled falls back to the first live row", () => {
    new Sheet("m", "Menu", () => [item("a"), item("b")]).pickNumber(2);
    expect(new Sheet("m", "Menu", () => [item("x"), item("a"), item("b")]).level.current?.id).toBe("b");
    expect(new Sheet("m", "Menu", () => [item("a"), item("b", { disabled: true })]).level.current?.id).toBe("a");
  });
  it("in submenus too", () => {
    const items = (): MenuItem[] => [item("a"), item("s", { submenu: { title: "S", items: [item("x"), item("y")] } })];
    const s = new Sheet("m", "Menu", items);
    s.pickNumber(2);
    s.pickNumber(2);
    const again = new Sheet("m", "Menu", items);
    expect(again.level.current?.id).toBe("s");
    again.enter();
    expect(again.level.current?.id).toBe("y");
  });
});

describe("Sheet: the letter filter", () => {
  const long = (): MenuItem[] =>
    ["Copy", "Copy as shown", "Copy exact", "Paste", "Share session", "Clear history", "sin", "cos", "tan", "x-axis", "F1(x)", "Slope"].map((l) =>
      item(l),
    );

  it("is on for lists longer than ten items only", () => {
    expect(FILTER_ABOVE).toBe(10);
    expect(new Sheet("t", "L", long).level.filterable).toBe(true);
    const short = new Sheet("t", "S", () => long().slice(0, 10)).level;
    expect(short.filterable).toBe(false);
    expect(short.type("C")).toBe(false);
    expect(short.filter).toBe("");
  });

  it("matches the start of any word, ignoring case; the matches are numbered in order", () => {
    const s = new Sheet("t", "L", long);
    s.level.type("C");
    expect(s.level.rows.map((r) => r.item.id)).toEqual(["Copy", "Copy as shown", "Copy exact", "Clear history", "cos"]);
    s.level.type("O");
    expect(s.level.rows.map((r) => [r.n, r.item.id])).toEqual([
      [1, "Copy"],
      [2, "Copy as shown"],
      [3, "Copy exact"],
      [4, "cos"],
    ]);
    expect(s.level.current?.id).toBe("Copy");
    expect(s.pickNumber(4)).toMatchObject({ item: { id: "cos" } });
  });

  it("⌫ takes the last letter back; nothing to delete returns false", () => {
    const s = new Sheet("t", "L", long);
    s.level.type("S");
    s.level.type("H");
    expect(s.level.rows.map((r) => r.item.id)).toEqual(["Copy as shown", "Share session"]);
    expect(s.level.backspace()).toBe(true);
    expect(s.level.rows.length).toBe(4); // Copy as shown, Share session, sin, Slope
    s.level.backspace();
    expect(s.level.backspace()).toBe(false);
    expect(s.level.rows.length).toBe(12);
  });

  it("no match leaves nothing highlighted, and Enter does nothing", () => {
    const s = new Sheet("t", "L", long);
    s.level.type("Q");
    expect(s.level.rows).toEqual([]);
    expect(s.enter()).toEqual({ kind: "stay" });
    s.level.move(1);
    expect(s.level.highlight).toBe(-1);
  });

  it("word starts: after a space, a dash or a bracket", () => {
    expect(matches("x-axis", "a")).toBe(true);
    expect(matches("F1(x)", "x")).toBe(true);
    expect(matches("Copy as shown", "sh")).toBe(true);
    expect(matches("Copy", "py")).toBe(false);
  });
});

describe("Sheet: settings changed in place (docs/05 3.4)", () => {
  const value = { v: 1 };
  const row = (id: string, extra: Partial<MenuItem> = {}): MenuItem => ({
    id,
    label: id,
    get value() {
      return String(value.v);
    },
    adjust: (by) => void (value.v += by),
    ...extra,
  });

  it("▶ and ◀ step the highlighted value; a digit or a tap steps it forward and the sheet stays; Enter closes", () => {
    value.v = 1;
    const s = new Sheet("m", "Mode", () => [row("a"), item("b")]);
    expect(s.right()).toEqual({ kind: "stay" });
    expect(value.v).toBe(2);
    expect(s.left()).toBe(true);
    expect(value.v).toBe(1);
    expect(s.pickNumber(1)).toEqual({ kind: "stay" });
    expect(s.activate(0)).toEqual({ kind: "stay" });
    expect(value.v).toBe(3);
    expect(s.enter().kind).toBe("run"); // picked as it stands: shell.picked closes the sheet
    expect(value.v).toBe(3);
  });
  it("◀ on a row that is not a setting is not taken (it goes back), and a disabled setting does not step", () => {
    value.v = 1;
    const s = new Sheet("m", "Mode", () => [item("b"), row("a", { disabled: true })]);
    expect(s.left()).toBe(false);
    s.level.move(1);
    expect(s.right()).toEqual({ kind: "stay" });
    expect(s.left()).toBe(false);
    expect(value.v).toBe(1);
  });
  it("a setting with a list of values: a digit opens the list, Enter opens it too, the current value is marked and highlighted", () => {
    value.v = 20;
    const list = [4, 12, 20].map((n) => ({ id: String(n), label: String(n), get selected() { return value.v === n; }, run: () => void (value.v = n) }));
    const s = new Sheet("m", "Mode", () => [row("digits", { submenu: { title: "Digits", items: list } })]);
    expect(s.pickNumber(1)).toEqual({ kind: "stay" });
    expect(s.depth).toBe(2);
    expect(s.level.current?.id).toBe("20");
    const at12 = s.pickNumber(2);
    expect(at12.kind).toBe("run");
    if (at12.kind === "run") at12.item.run?.();
    expect(value.v).toBe(12);
  });
  it("a switch (keep) runs and the sheet stays", () => {
    const s = new Sheet("m", "Cycle", () => [item("x", { keep: true }), item("y")]);
    expect(s.pickNumber(1)).toEqual({ kind: "stay" });
    expect(s.enter()).toEqual({ kind: "stay" });
    expect(ran).toEqual(["x", "x"]);
  });
  it("remember: false always starts on the first row, and `at` starts on the row asked for", () => {
    const items = () => [item("a"), item("b"), item("c")];
    new Sheet("m", "Mode", items).pickNumber(3);
    expect(new Sheet("m", "Mode", items, { remember: false }).level.current?.id).toBe("a");
    expect(new Sheet("m", "Mode", items, { remember: false, at: "b" }).level.current?.id).toBe("b");
    expect(new Sheet("m", "Mode", items, { at: "nope" }).level.current?.id).toBe("c");
  });
});

describe("sheet keys (docs/05 3.1)", () => {
  it("digits pick 1…9 and 0 = 10, whatever the layer", () => {
    expect(sheetKey(key("d1"), false)).toEqual({ kind: "pick", n: 1 });
    expect(sheetKey(key("d0"), true)).toEqual({ kind: "pick", n: 10 });
    expect(sheetKey(key("dot"), true, 12)).toEqual({ kind: "pick", n: 11 }); // R780: the keys after 0 pick rows 11 and 12 where they are numbered
    expect(sheetKey(key("space"), true, 12)).toEqual({ kind: "pick", n: 12 });
    expect(sheetKey(key("space"), true, 11)).toEqual({ kind: "none" });
    expect(sheetKey(key("dot"), false)).toEqual({ kind: "none" });
  });
  it("arrows move and go back/forward, Enter picks, Esc and ◀ go back, ⌫ edits the filter; no close-all key (R15c)", () => {
    expect(sheetKey(key("up"), false)).toEqual({ kind: "move", by: -1 });
    expect(sheetKey(key("down"), false)).toEqual({ kind: "move", by: 1 });
    expect(sheetKey(key("right"), false)).toEqual({ kind: "right" });
    expect(sheetKey(key("left"), false)).toEqual({ kind: "left" });
    expect(sheetKey(key("esc"), false)).toEqual({ kind: "back" });
    expect(sheetKey(key("enter"), false)).toEqual({ kind: "enter" });
    expect(sheetKey(key("bksp"), false)).toEqual({ kind: "backspace" });
  });
  it("Shift, Alpha, Tmpl and the controls that change place keep their own job", () => {
    for (const id of ["shift", "alpha", "tmpl"]) expect(sheetKey(key(id), false), id).toEqual({ kind: "pass" });
    // the status line's controls (R15c1) and a free key that holds a place
    for (const name of ["menu", "apps", "home", "cas", "switch", "symb", "plot", "num"] as const) {
      const k: Key = { ...key("u2"), actions: { primary: { kind: "special", name } } };
      expect(sheetKey(k, false), name).toEqual({ kind: "pass" });
    }
    // the editing wing does nothing in a sheet (R15c)
    for (const id of ["undo", "redo", "select", "deselect"]) expect(sheetKey(key(id), true), id).toEqual({ kind: "none" });
  });
  it("a free key that holds no place does nothing in a sheet (R15b): it never types through", () => {
    expect(sheetKey(key("u1"), true)).toEqual({ kind: "none" }); // empty
    const sinh: Key = { ...key("u2"), actions: { primary: { kind: "insert", latex: "\\sinh\\left(#0\\right)" } } };
    expect(sheetKey(sinh, true)).toEqual({ kind: "none" });
    const settings: Key = { ...key("u2"), actions: { primary: { kind: "special", name: "settings" } } };
    expect(sheetKey(settings, false)).toEqual({ kind: "none" });
  });
  it("a non-digit key types its letter into a long list's filter, and does nothing in a short list", () => {
    expect(sheetKey(key("sin"), true)).toEqual({ kind: "letter", ch: "G" });
    expect(sheetKey(key("vars"), true)).toEqual({ kind: "letter", ch: "A" });
    expect(sheetKey(key("sin"), false)).toEqual({ kind: "none" });
    expect(sheetKey(key("sub"), true)).toEqual({ kind: "none" }); // its alpha is ":"
    expect(sheetKey(key("select"), true)).toEqual({ kind: "none" });
  });
  it("every letter A–Z is on exactly one non-digit key, or on a digit key (reached by a flick in R9)", () => {
    const letters = keyboard.keys.map((k) => [k.id, letterOf(k)] as const).filter(([, l]) => l !== undefined);
    expect(letters.map(([, l]) => l).sort().join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  });
});

// The grid variant (the Tmpl palette, R10): ▲ ▼ ◀ ▶ move in two dimensions, Enter or a tap picks, no numbers.
describe("Sheet: grid", () => {
  const cells = (): MenuItem[] => Array.from({ length: 18 }, (_, i) => item(`c${i}`));
  it("▼ ▲ move by a row and wrap in the column; ▶ ◀ move in reading order and wrap round the grid", () => {
    const s = new Sheet("tmpl", "Templates", cells, { columns: 6 });
    expect(s.level.highlight).toBe(0);
    s.level.move(1);
    expect(s.level.highlight).toBe(6);
    s.level.move(1);
    s.level.move(1);
    expect(s.level.highlight).toBe(0); // round the column
    s.level.move(-1);
    expect(s.level.highlight).toBe(12);
    expect(s.right()).toEqual({ kind: "stay" });
    expect(s.level.highlight).toBe(13);
    s.level.highlight = 17;
    s.right();
    expect(s.level.highlight).toBe(0); // round the grid
    expect(s.left()).toBe(true); // ◀ moves, it does not close the sheet
    expect(s.level.highlight).toBe(17);
  });
  it("R110: a short last row (Shift + 9: 24 cells and % under the first column) has the grid's usual rule: ▼ off the end of a column wraps to its top, ▲ off the top to its last cell; ◀ ▶ reach every cell", () => {
    const sym = (): MenuItem[] => Array.from({ length: 25 }, (_, i) => item(`c${i}`));
    const s = new Sheet("sym", "Symbols", sym, { columns: 8 });
    const at = (n: number): number => (s.level.highlight = n);
    at(8);
    s.level.move(1);
    s.level.move(1);
    expect(s.level.highlight).toBe(24); // fact, alpha, mu, %: column 1 reaches the short row's only cell
    s.level.move(-1);
    expect(s.level.highlight).toBe(16);
    at(24);
    s.level.move(1);
    expect(s.level.highlight).toBe(0); // round the column
    s.level.move(-1);
    expect(s.level.highlight).toBe(24); // the top of column 1 wraps to %
    at(21);
    s.level.move(1);
    expect(s.level.highlight).toBe(5); // column 6 ends at row 3 of 3: wraps to its top
    s.level.move(-1);
    expect(s.level.highlight).toBe(21);
    at(23);
    s.level.step(1);
    expect(s.level.highlight).toBe(24); // reading order
    s.level.step(1);
    expect(s.level.highlight).toBe(0);
    // every cell can be reached with the arrows
    const seen = new Set<number>([0]);
    const todo = [0];
    while (todo.length) {
      const h = todo.pop() as number;
      for (const f of [() => s.level.move(1), () => s.level.move(-1), () => s.level.step(1), () => s.level.step(-1)]) {
        at(h);
        f();
        if (!seen.has(s.level.highlight)) {
          seen.add(s.level.highlight);
          todo.push(s.level.highlight);
        }
      }
    }
    expect(seen.size).toBe(25);
  });
  it("R110: Shift + 6's 11 cells in 4 columns keep the rule: ▼ from `or` (row 2, column 4) wraps to `ge` at the top of its column", () => {
    const rel = (): MenuItem[] => Array.from({ length: 11 }, (_, i) => item(`r${i}`));
    const s = new Sheet("rel", "Relations", rel, { columns: 4 });
    s.level.highlight = 7;
    s.level.move(1);
    expect(s.level.highlight).toBe(3);
    s.level.move(-1);
    expect(s.level.highlight).toBe(7);
  });
  it("a grid with no digits (Shift + 6): digits do nothing, letters do not filter, Enter picks and the pick is remembered", () => {
    const s = new Sheet("rel", "Relations", cells, { columns: 6 });
    expect(s.level.filterable).toBe(false);
    expect(s.level.digits).toBe(false);
    expect(s.pickNumber(1)).toEqual({ kind: "stay" });
    expect(sheetKey(key("sin"), s.level.filterable)).toEqual({ kind: "none" });
    expect(sheetKey(key("tmpl"), false)).toEqual({ kind: "pass" }); // Tmpl toggles the palette
    s.level.move(1);
    expect(s.enter()).toMatchObject({ kind: "run", item: { id: "c6" } });
    expect(new Sheet("rel", "Relations", cells, { columns: 6 }).level.highlight).toBe(6);
  });
  it("R972: Tmpl and Shift + 9 take digits, one per column of the focused row, as Chars does; a digit past the row stays", () => {
    for (const [id, columns] of [["tmpl", 6], ["sym", 8]] as const) {
      const s = new Sheet(id, "Palette", cells, { columns });
      expect(s.level.digits).toBe(true);
      expect(s.pickNumber(2)).toMatchObject({ kind: "run", item: { id: "c1" } });
      s.level.move(1);
      expect(s.pickNumber(1)).toMatchObject({ kind: "run", item: { id: `c${columns}` } });
      expect(s.pickNumber(10)).toEqual({ kind: "stay" });
      expect(s.pickKey("d1")).toBeUndefined();
    }
  });
});

// R931 (owner, 2026-11-24; docs/05 3.1 "Fill the screen"): the fill button is for lists that take letters; Chars, a grid of
// characters, has none.
describe("Sheet: fillable (R778, R931)", () => {
  const many = (n: number): MenuItem[] => Array.from({ length: n }, (_, i) => item(`r${i}`));

  it("a list that takes letters (over 10 rows) has the fill button; a short list has none", () => {
    expect(new Sheet("list:Units", "Units", () => many(12)).fillable).toBe(true);
    expect(new Sheet("list:Units", "Units", () => many(5)).fillable).toBe(false);
  });

  it("Chars (Shift + Vars) has no fill button, though it stays above the keypad", () => {
    const chars = new Sheet("chars", "Chars", () => many(40), { columns: 8 });
    expect(chars.letters).toBe(true); // control: the sheet R725 made, a grid over the view
    expect(chars.fillable).toBe(false);
  });
});

describe("Sheet: crumbs and backTo (R875)", () => {
  const deep = (): Sheet => {
    const leaf = [item("leaf")];
    const l3 = [item("c", { submenu: { title: "D", items: leaf } }), item("c2")];
    const l2 = [item("b", { submenu: { title: "C", items: l3 } })];
    const l1 = [item("x"), item("a", { submenu: { title: "B", items: l2 } })];
    return new Sheet("t", "A", () => l1);
  };
  const open = (s: Sheet, ...ids: string[]): void => {
    for (const id of ids) s.activate(s.level.items.findIndex((i) => i.id === id));
  };

  it("the crumbs are the last three levels with their depths; path joins their titles", () => {
    const s = deep();
    open(s, "a", "b", "c");
    expect(s.depth).toBe(4);
    expect(s.crumbs).toEqual([{ title: "B", depth: 2 }, { title: "C", depth: 3 }, { title: "D", depth: 4 }]);
    expect(s.path).toBe("B › C › D");
  });

  it("backOut (R704): at the floor Back and Esc are false (the caller closes) while back() still goes up; below the root nothing changes", () => {
    const s = deep();
    open(s, "a", "b");
    expect(s.backOut()).toBe(true); // no floor set: as back()
    open(s, "b");
    s.setFloor(); // opened at depth 3
    open(s, "c");
    expect(s.backOut()).toBe(true); // 4 → 3
    expect(s.depth).toBe(3);
    expect(s.backOut()).toBe(false); // at the floor: close
    expect(s.depth).toBe(3);
    expect(s.back()).toBe(true); // ‹ and ◀ go below it
    expect(s.depth).toBe(2);
    expect(s.backOut()).toBe(false); // (a level below the floor too: the sheet closes)
    s.back();
    expect(s.backOut()).toBe(false); // the root
  });

  it("backOut (R704): the floor is the lowest depth reached: ‹ below it, then down again, and Back returns to the level the user opened", () => {
    const s = deep();
    open(s, "a", "b");
    s.setFloor(); // opened at depth 3 (the chip's Settings › Mode)
    expect(s.backOut()).toBe(false);
    expect(s.back()).toBe(true); // ‹ to depth 2
    expect(s.back()).toBe(true); // ‹ to the root: the floor is 1
    open(s, "a", "b");
    expect(s.depth).toBe(3);
    expect(s.backOut()).toBe(true); // 3 → 2: a level the user opened
    expect(s.depth).toBe(2);
    expect(s.backOut()).toBe(true);
    expect(s.depth).toBe(1);
    expect(s.backOut()).toBe(false);
  });

  it("backOut (R704): backTo lowers the floor too", () => {
    const s = deep();
    open(s, "a", "b");
    s.setFloor();
    expect(s.backTo(1)).toBe(true);
    open(s, "a");
    expect(s.backOut()).toBe(true);
    expect(s.depth).toBe(1);
  });

  it("backTo(depth) goes back to that level, each level on the row it was opened from, and is false for the open level", () => {
    const s = deep();
    open(s, "a", "b", "c");
    expect(s.backTo(4)).toBe(false);
    expect(s.backTo(0)).toBe(false);
    expect(s.backTo(2)).toBe(true);
    expect(s.depth).toBe(2);
    expect(s.path).toBe("A › B");
    expect(s.level.current?.id).toBe("b");
    expect(s.backTo(1)).toBe(true);
    expect(s.path).toBe("A");
    expect(s.level.current?.id).toBe("a");
  });

  it("backTo ends a full sheet and disarms, as back() does", () => {
    const s = deep();
    open(s, "a");
    s.full = true;
    s.armed = "x";
    expect(s.backTo(1)).toBe(true);
    expect(s.full).toBe(false);
    expect(s.armed).toBeNull();
  });
});
