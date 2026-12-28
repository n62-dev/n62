// SPDX-License-Identifier: GPL-3.0-or-later
// R24b: the unit pad's loader (units/pad.ts over spec/unit-pad.yaml): every cell lies on a maths key (a user cell on a
// user key), no key holds two cells, every unit and prefix id is a Find id (the full index, like find/specids.test.ts),
// and what a cell shows and emits in each layer.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import type { IndexItem } from "../find/types.ts";
import { actionFor, keyboard, labelFor, MATHS_ROW, type Key } from "../keyboard/keyboard.ts";
import { keyLabels, plain } from "../keyboard/keyNames.ts";
import { opensSheet } from "../keyboard/opens.ts";
import { UnitPad, defaultUser } from "./pad.ts";
import { unitPad } from "./padView.svelte.ts";
import type { RouteCtx } from "../keyboard/route.ts";

const here = dirname(fileURLToPath(import.meta.url));
const indexFile = join(here, "../find/_gen/find-index.json");
const items: IndexItem[] = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]) : [];
const hasIndex = items.some((it) => it.kind === "unit");
const ids = new Set(items.map((i) => i.id));

interface Raw { key: string; tap?: string; up?: string; down?: string }
const spec = parse(readFileSync(join(here, "../../../spec/unit-pad.yaml"), "utf8")) as { keep: Raw[]; ops: Raw[]; prefixes: Raw[]; units: Raw[]; user: Raw[] };
const pad = new UnitPad();

/** What the keypad draws on key `id` with Shift and Alpha as given: the face, the two legends and whether it is dead. */
function shown(p: UnitPad, id: string, shift: boolean, alpha: boolean) {
  const k = p.key(keyboard.byId.get(id) as Key, undefined) as Key;
  const a = actionFor(k, shift, alpha);
  return {
    pad: k.pad,
    face: labelFor(k, shift, alpha) || k.label.primary || "",
    up: (shift && !alpha) || !k.label.shift ? "" : k.label.shift,
    down: alpha || !k.label.alpha ? "" : k.label.alpha,
    dead: !a || (a.kind === "special" && a.name === "none"),
  };
}

describe("the unit pad's cells", () => {
  it("lie on a maths key of spec/keyboard.yaml, a user cell on a user key", () => {
    for (const c of pad.cells) {
      const key = keyboard.byId.get(c.key);
      expect(key, `${c.key} is a key`).toBeDefined();
      if (c.kind === "user") expect(key?.user, `${c.key} is a user key`).toBe(true);
      else expect(key?.row, `${c.key} is in the maths rows`).toBeGreaterThanOrEqual(MATHS_ROW);
    }
  });

  it("are one per key: the spec lists no key twice, and every maths key but Shift and Alpha has its cell", () => {
    const listed = [...spec.keep, ...spec.ops, ...spec.prefixes, ...spec.units, ...spec.user].map((c) => c.key).filter((k) => k !== "shift" && k !== "alpha");
    expect(new Set(listed).size).toBe(listed.length);
    expect(pad.cells.length).toBe(listed.length);
    const maths = keyboard.keys.filter((k) => k.row >= MATHS_ROW && k.id !== "shift" && k.id !== "alpha").map((k) => k.id);
    expect(maths.filter((k) => !pad.cell(k))).toEqual([]);
    expect(pad.cells.filter((c) => c.kind === "user").map((c) => c.key)).toEqual(["u1", "u2", "u3", "u4", "u5", "u6"]);
  });

  it("refuse a key given two cells", () => {
    expect(() => new UnitPad({ d1: { tap: "m" } })).toThrow(/two cells/);
  });

  describe.skipIf(!hasIndex)("with the Find index", () => {
    it("name Find units and prefixes only", () => {
      const missing = pad.cells.flatMap((c) =>
        [c.tap, c.up, c.down].flatMap((l) => (l?.emit.do === "unit" ? [`unit:${l.emit.id}`] : l?.emit.do === "prefix" ? [`pfx:${l.emit.id}`] : [])),
      ).filter((i) => !ids.has(i));
      expect(missing).toEqual([]);
    });
  });
});

describe("what a cell shows and emits", () => {
  it("shows a unit on the tap, its flicks as legends, and emits unit ids", () => {
    expect(shown(pad, "d9", false, false)).toMatchObject({ pad: "unit", face: "m", up: "ft", down: "in", dead: false });
    expect(pad.press("d9", "primary")).toEqual({ do: "unit", id: "m" });
    expect(pad.press("d9", "shift")).toEqual({ do: "unit", id: "ft" });
    expect(pad.press("d9", "alpha")).toEqual({ do: "unit", id: "in" });
  });

  it("shows the layer in the face (Shift: the up item) and leaves its legend out", () => {
    expect(shown(pad, "d9", true, false)).toMatchObject({ face: "ft", up: "", down: "in" });
    expect(shown(pad, "d9", false, true)).toMatchObject({ face: "in", up: "ft", down: "" });
  });

  it("draws the Find ids as symbols and uses the spec's labels", () => {
    expect(shown(pad, "space", false, false)).toMatchObject({ face: "K", up: "°C", down: "°F" });
    expect(shown(pad, "tan", false, false)).toMatchObject({ face: "Ω", up: "S" });
    expect(pad.press("tan", "primary")).toEqual({ do: "unit", id: "ohm" });
    expect(shown(pad, "frac", false, false)).toMatchObject({ face: "°", up: "rad" });
    expect(shown(pad, "vars", false, false)).toMatchObject({ face: "mi", up: "yd", down: "mil" });
    expect(pad.press("vars", "alpha")).toEqual({ do: "unit", id: "thou" });
  });

  it("R796: the mol cell holds cd on its flick down (Alpha), so all seven SI base units are on the pad; Shift + ᴇ stays Store", () => {
    expect(shown(pad, "emark", false, false)).toMatchObject({ pad: "unit", face: "mol", down: "cd", dead: false });
    expect(shown(pad, "emark", false, true)).toMatchObject({ face: "cd", down: "", dead: false });
    expect(pad.press("emark", "primary")).toEqual({ do: "unit", id: "mol" });
    expect(pad.press("emark", "alpha")).toEqual({ do: "unit", id: "cd" });
    expect(pad.press("emark", "shift")).toBeNull(); // (the cell has no up item: Store ▶ passes through, R353)
    const base = new Set(pad.cells.flatMap((c) => [c.tap, c.up, c.down]).flatMap((l) => (l?.emit.do === "unit" ? [l.emit.id] : [])));
    expect(["m", "g", "s", "A", "K", "mol", "cd"].filter((u) => !base.has(u))).toEqual([]);
  });

  it("R796 control: every other cell keeps its tap, up and down (only the mol cell gained cd)", () => {
    expect(pad.cells.map((c) => `${c.key} ${c.tap?.text ?? "-"} ${c.up?.text ?? "-"} ${c.down?.text ?? "-"}`)).toEqual([
      "math Find - -", "bksp ⌫ - -", "enter Enter Eval -", "div ÷ `x`⁻¹ -", "mul × - -", "sq `x`² √`x` -", "pow `x`³ `x`⁴ -",
      "d7 G T -", "d8 M - -", "d4 k - h", "d5 c - -", "d1 m - -", "d2 µ - -", "d0 n - -", "dot p - f", "d9 m ft in",
      "d6 g lb t", "d3 s h min", "space K °C °F", "sub N lbf -", "add Pa bar psi", "neg J Wh Btu", "paren W hp TR",
      "comma L gal_US bbl", "sin A - -", "cos V - -", "tan Ω S -", "ln F - -", "log T - -", "vars mi yd mil",
      "tmpl knot mph -", "x Hz rpm -", "frac ° rad -", "emark mol - cd", "fmt atm ksi Torr", "u1 dB - -", "u2 H - -",
      "u3 ton l ton -", "u4 cal eV -", "u5 d - -", "u6 P St -",
    ]);
  });

  it("emits a prefix for a prefix cell, marked as one", () => {
    expect(shown(pad, "d2", false, false)).toMatchObject({ pad: "prefix", face: "µ" });
    expect(pad.press("d2", "primary")).toEqual({ do: "prefix", id: "u" });
    expect(pad.press("d4", "alpha")).toEqual({ do: "prefix", id: "h" });
    expect(pad.press("d7", "shift")).toEqual({ do: "prefix", id: "T" });
  });

  it("maps the operator keys to R24a's actions (× changes nothing but is a press)", () => {
    expect(pad.press("div", "primary")).toEqual({ do: "per" });
    expect(pad.press("div", "shift")).toEqual({ do: "power", n: -1 });
    expect(pad.press("mul", "primary")).toEqual({ do: "times" });
    expect(pad.press("sq", "primary")).toEqual({ do: "power", n: 2 });
    expect(pad.press("sq", "shift")).toEqual({ do: "sqrt" });
    expect(pad.press("pow", "primary")).toEqual({ do: "power", n: 3 });
    expect(pad.press("pow", "shift")).toEqual({ do: "power", n: 4 });
  });

  it("R803: the power keys read x², x³, x⁴, x⁻¹ and √x, as the main keypad's x² does (R864: the x marked as its variable)", () => {
    expect(shown(pad, "sq", false, false)).toMatchObject({ face: "`x`²", up: "√`x`" });
    expect(shown(pad, "pow", false, false)).toMatchObject({ face: "`x`³", up: "`x`⁴" });
    expect(shown(pad, "div", false, false)).toMatchObject({ face: "÷", up: "`x`⁻¹" });
    expect(shown(pad, "sq", true, false)).toMatchObject({ face: "√`x`", up: "" });
    expect(shown(pad, "pow", true, false)).toMatchObject({ face: "`x`⁴", up: "" });
    expect(shown(pad, "div", true, false)).toMatchObject({ face: "`x`⁻¹", up: "" });
    expect(plain(shown(pad, "pow", true, false).face)).toBe("x⁴");
  });

  it("keeps Math, ⌫ and Enter, and leaves Shift and Alpha to the keypad", () => {
    expect(pad.press("math", "primary")).toEqual({ do: "find" });
    expect(pad.press("bksp", "primary")).toEqual({ do: "delete" });
    expect(pad.press("enter", "primary")).toEqual({ do: "next" });
    expect(pad.press("enter", "shift")).toEqual({ do: "evaluate" });
    expect(pad.press("shift", "primary")).toBeUndefined();
    expect(pad.press("alpha", "primary")).toBeUndefined();
    expect(pad.press("esc", "primary")).toBeUndefined();
  });

  it("R861: draws the Math cell as Find, a sheet (its face carries ▾); no other cell's layer opens one but σ and Store (Shift + ᴇ passed through, R912), and Find stays its name", () => {
    const marked: string[] = [];
    for (const c of pad.cells) {
      const k = pad.key(keyboard.byId.get(c.key) as Key, undefined) as Key;
      for (const layer of ["primary", "shift", "alpha"] as const) if (opensSheet(k.actions[layer])) marked.push(`${c.key} ${layer}`);
    }
    expect(marked).toEqual(["math primary", "d1 shift", "emark shift"]);
    const math = pad.key(keyboard.byId.get("math") as Key, undefined) as Key;
    expect(keyLabels(math, false, false, false).label).toBe("Find");
    expect(shown(pad, "math", false, false)).toMatchObject({ face: "Find", dead: false });
    // an empty user cell opens Find for its slot (R24d) but has no leg: its "+" is drawn with no mark
    const empty = new UnitPad({}).key(keyboard.byId.get("u1") as Key, undefined) as Key;
    expect([empty.label.primary, empty.pad, opensSheet(empty.actions.primary)]).toEqual(["+", "empty", false]);
  });

  it("is dead where a cell has nothing: null, and the legends say so", () => {
    expect(pad.press("d8", "shift")).toBeNull();
    expect(shown(pad, "d8", true, false)).toMatchObject({ dead: true });
    // R327: d1's cell has no Shift leg either, but Shift + 1 (the uncertainty sheet) stays on it, drawn with σ and live
    // (UnitPad.route hands it to the unit view); the cell itself still emits nothing there
    expect(pad.press("d1", "shift")).toBeNull();
    expect(shown(pad, "d1", false, false)).toMatchObject({ face: "m", up: "σ" });
    expect(shown(pad, "d1", true, false)).toMatchObject({ face: "σ", dead: false });
    expect(pad.press("math", "shift")).toBeNull();
    // R118: Shift + ⌫ (Del, a hardware Delete) is dead with the pulse: a slot has no cursor, so nothing is after it
    expect(pad.press("bksp", "shift")).toBeNull();
  });

  it("F624: under Alpha a cell with no letter does its tap and keeps its face (R728); a letter cell types its letter", () => {
    for (const id of ["bksp", "enter", "mul", "div", "sq", "pow", "math", "d8"]) {
      expect(pad.press(id, "alpha"), id).toEqual(pad.press(id, "primary"));
      const k = pad.key(keyboard.byId.get(id) as Key, undefined) as Key;
      expect(k.actions.alpha, `${id} has no Alpha action of its own, so the keypad draws it as a letterless key`).toBeUndefined();
      expect(shown(pad, id, false, true), id).toMatchObject({ face: shown(pad, id, false, false).face, dead: false });
    }
    expect(pad.press("d9", "alpha")).toEqual({ do: "unit", id: "in" }); // control: a letter cell
  });

  it("R1093: ⌫ after a once-armed Alpha deletes and uses the Alpha up, as on Home; the lock stays", () => {
    const press = (lock: boolean): { got: unknown[]; alpha: boolean } => {
      const session = { alpha: true, clearModifiers: (): void => void (session.alpha = lock) };
      const got: unknown[] = [];
      unitPad.on = (e) => void got.push(e);
      const c = { shell: { sheet: null }, session, dead: () => expect.fail("dead") } as unknown as RouteCtx;
      expect(pad.route(c, keyboard.byId.get("bksp") as Key, { shift: false, alpha: true })).toBe(true);
      return { got, alpha: session.alpha };
    };
    expect(press(false)).toEqual({ got: [{ do: "delete" }], alpha: false });
    expect(press(true), "the Alpha lock").toEqual({ got: [{ do: "delete" }], alpha: true });
  });

  it("marks the user cells and emits their units; an empty one is dim with a +", () => {
    expect(shown(pad, "u3", false, false)).toMatchObject({ pad: "user", face: "ton", up: "l ton" });
    expect(pad.press("u3", "primary")).toEqual({ do: "unit", id: "s_ton" });
    expect(pad.press("u3", "shift")).toEqual({ do: "unit", id: "l_ton" });
    expect(pad.press("u4", "shift")).toEqual({ do: "unit", id: "eV" });
    const mine = new UnitPad({ ...defaultUser(), u1: {}, u2: { tap: "H", down: "mH", label: { down: "mH" } } });
    expect(shown(mine, "u1", false, false)).toMatchObject({ pad: "empty", face: "+", dead: true });
    expect(mine.press("u1", "primary")).toEqual({ do: "find", into: { key: "u1", leg: "tap" } }); // an empty user cell opens Find (R24d)
    expect(mine.press("u1", "alpha")).toEqual({ do: "find", into: { key: "u1", leg: "down" } });
    expect(mine.press("d1", "shift")).toBeNull(); // (any other empty leg stays dead)
    expect(mine.press("u2", "alpha")).toEqual({ do: "unit", id: "mH" });
  });

  it("a user cell can hold a prefix and a unit (MPa): it shows both and emits the pair (R24d)", () => {
    const mine = new UnitPad({ ...defaultUser(), u1: { tap: "Pa", pfx: { tap: "M" }, up: "u", label: { up: "µm" } } });
    expect(shown(mine, "u1", false, false)).toMatchObject({ pad: "user", face: "MPa", up: "µm" });
    expect(mine.press("u1", "primary")).toEqual({ do: "pair", prefix: "M", id: "Pa" });
    expect(mine.press("u1", "shift")).toEqual({ do: "unit", id: "u" });
  });
});

it("finds the full generated index (otherwise the Find-id test was skipped)", () => {
  if (hasIndex) return;
  const msg = "app/src/find/_gen/find-index.json is missing or holds functions only; run npm run index";
  if (process.env["FIND_INDEX"] === "required") expect.fail(msg);
  console.warn(`pad.test: ${msg}; the test was skipped`);
});

describe("the keypad's drawing of a cell", () => {
  it("shows a user cell's flick down as its alpha legend; an empty Shift or user leg is dead there", () => {
    const mine = new UnitPad({ u2: { tap: "H", down: "mH" } });
    expect(shown(mine, "u2", false, false)).toMatchObject({ face: "H", up: "", down: "mH" });
    expect(shown(mine, "u2", false, true)).toMatchObject({ face: "mH", dead: false });
    expect(shown(mine, "u2", true, false)).toMatchObject({ dead: true });
    expect(shown(pad, "d1", false, true)).toMatchObject({ face: "m", dead: false }); // F624: the prefix m has no flick down, so Alpha is its tap
  });

  it("leaves a key that is not a cell to the keypad, and a user cell no longer a user key", () => {
    expect(pad.key(keyboard.byId.get("esc") as Key, undefined)).toBeUndefined();
    expect(pad.key(keyboard.byId.get("u3") as Key, undefined)?.user).toBeUndefined();
  });
});
