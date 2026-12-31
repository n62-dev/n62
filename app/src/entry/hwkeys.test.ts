// SPDX-License-Identifier: GPL-3.0-or-later
// R24c: one map from a hardware control key to the keypad key and layer it presses, for the entry line and the unit
// view's field (units/open.ts), so Delete is Shift + ⌫ (Del) in both (it was plain ⌫ on the unit view).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { FindIndex } from "../find/finder.ts";
import { makeIndex } from "../find/testIndex.ts";
import type { IndexItem } from "../find/types.ts";
import { FUNCS } from "../input/parseTables.ts";
import { keyboard, type ActionBody } from "../keyboard/keyboard.ts";
import { layoutMap } from "../keyboard/desktopKeys.ts";
import { desk } from "../input/deskMode.svelte.ts";
import { emptyPairBefore } from "./closeEmpty.ts";
import { controlKey, hardwareKey, keypadKeyOf, unitViewKey, type HwTarget } from "./hwkeys.ts";

// R198: the Find index arrives when the test says so (the app fetches it, finder.ts loadIndex)
const index = vi.hoisted(() => {
  let give: (ix: FindIndex) => void = () => {};
  const promise = new Promise<FindIndex>((r) => (give = r));
  return { promise, give: (ix: FindIndex) => give(ix), asked: 0 };
});
vi.mock("../find/finder.ts", () => ({ loadIndex: () => (index.asked++, index.promise) }));

const k = (key: string, shiftKey = false) => controlKey({ key, shiftKey });

describe("controlKey", () => {
  it("maps Backspace to ⌫ and Delete to Shift + ⌫ (Del)", () => {
    expect(k("Backspace")).toEqual(["bksp", "primary"]);
    expect(k("Delete")).toEqual(["bksp", "shift"]);
  });
  it("maps the arrows to the pad's arrow keys, and Shift + an arrow to none (MathLive's selection)", () => {
    expect(k("ArrowLeft")).toEqual(["left", "primary"]);
    expect(k("ArrowRight")).toEqual(["right", "primary"]);
    expect(k("ArrowUp")).toEqual(["up", "primary"]);
    expect(k("ArrowDown")).toEqual(["down", "primary"]);
    expect(k("ArrowLeft", true)).toBeUndefined();
  });
  it("maps Enter and Escape to Enter and Esc, and nothing else", () => {
    expect(k("Enter")).toEqual(["enter", "primary"]);
    expect(k("Escape")).toEqual(["esc", "primary"]);
    expect(k("Home")).toBeUndefined();
    expect(k("a")).toBeUndefined();
  });
});

describe("hardwareKey passes KeyboardEvent.repeat on (R70f1: a held key counts once, docs/04 5.2)", () => {
  const ev = (key: string, repeat: boolean) =>
    ({ key, repeat, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, getModifierState: () => false }) as unknown as KeyboardEvent;
  const target = () => {
    const keys: [string, string, boolean][] = [];
    const t: HwTarget = {
      field: {} as HwTarget["field"],
      decimalComma: false,
      onSymbol: () => {},
      onKey: (id, layer, repeat) => void keys.push([id, layer, repeat]),
      onLetter: () => {},
      onDead: () => {},
      onPress: () => {},
      onDesk: () => {},
    };
    return { t, keys };
  };
  it("a first press goes on with repeat false, its auto-repeats with repeat true; each still presses the key", () => {
    const { t, keys } = target();
    expect(hardwareKey(ev("Backspace", false), t)).toBe(true);
    expect(hardwareKey(ev("Backspace", true), t)).toBe(true);
    expect(hardwareKey(ev("7", true), t)).toBe(true);
    expect(keys).toEqual([["bksp", "primary", false], ["bksp", "primary", true], ["d7", "primary", true]]);
  });
  it("Ctrl+Z presses Undo, Ctrl+Y and Ctrl+Shift+Z press Redo, both on their tap layer (R146)", () => {
    const { t, keys } = target();
    const ctrl = (key: string, shiftKey: boolean) => ({ ...ev(key, false), ctrlKey: true, shiftKey }) as unknown as KeyboardEvent;
    for (const [key, sh] of [["z", false], ["y", false], ["Z", true]] as const) expect(hardwareKey(ctrl(key, sh), t)).toBe(true);
    expect(keys).toEqual([["undo", "primary", false], ["redo", "primary", false], ["redo", "primary", false]]);
  });
  it("a letter's repeat flag reaches onLetter", () => {
    const { t } = target();
    const letters: [string, boolean][] = [];
    t.onLetter = (ch, repeat) => void letters.push([ch, repeat]);
    hardwareKey(ev("x", false), t);
    hardwareKey(ev("x", true), t);
    expect(letters).toEqual([["x", false], ["x", true]]);
  });
  it("a palette symbol (< > !) goes to onSymbol with the repeat flag, and nothing else runs", () => {
    const { t, keys } = target();
    const symbols: [string, boolean][] = [];
    t.onSymbol = (ch, repeat) => void symbols.push([ch, repeat]);
    for (const ch of ["<", ">", "!"]) hardwareKey(ev(ch, false), t);
    hardwareKey(ev("<", true), t);
    expect(symbols).toEqual([["<", false], [">", false], ["!", false], ["<", true]]);
    expect(keys).toEqual([]);
  });
  it("a dead key's repeat flag reaches onDead", () => {
    const { t } = target();
    const dead: boolean[] = [];
    t.onDead = (repeat) => void dead.push(repeat);
    hardwareKey(ev("$", false), t);
    hardwareKey(ev("$", true), t);
    expect(dead).toEqual([false, true]);
  });
});

// R131: `%` and the desktop key map (spec/keyboard.yaml `desktop:`)
describe("R131: % and the desktop keys", () => {
  type Mods = { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean; altGraph?: boolean };
  const ev = (key: string, code = "", m: Mods = {}) =>
    ({
      key,
      code,
      repeat: false,
      isComposing: false,
      ctrlKey: m.ctrl ?? false,
      metaKey: m.meta ?? false,
      altKey: m.alt ?? false,
      shiftKey: m.shift ?? false,
      getModifierState: (s: string) => s === "AltGraph" && (m.altGraph ?? false),
    }) as unknown as KeyboardEvent;
  /** `got`: what ran; `counts`: the count name App.svelte gives each press (onKey "<key id>:hw", onDesk "hw:<desktop name>"). */
  const target = () => {
    const got: string[] = [];
    const counts: string[] = [];
    const t: HwTarget = {
      field: {} as HwTarget["field"],
      decimalComma: false,
      onSymbol: (latex) => void got.push(`symbol ${latex}`),
      onKey: (id, layer) => void (got.push(`${id}:${layer}`), counts.push(`${id}:hw`)),
      onLetter: (ch) => void got.push(`letter ${ch}`),
      onDead: () => void got.push("dead"),
      onPress: () => void got.push("press"),
      // a keypad key as "<id>:<layer>"; a status-line control (keyboard.ts specialKey, no keypad key) and the fold (no key) as actions
      onDesk: (as, key, layer) =>
        void (got.push(!key ? "action fold" : keyboard.byId.has(key.id) ? `${key.id}:${layer}` : `action ${key.id}`), counts.push(as)),
    };
    return { t, got, counts };
  };
  const run = (...evs: KeyboardEvent[]): { handled: boolean[]; got: string[] } => {
    const { t, got } = target();
    return { handled: evs.map((e) => hardwareKey(e, t)), got };
  };
  const countsOf = (...evs: KeyboardEvent[]): string[] => {
    const { t, counts } = target();
    for (const e of evs) hardwareKey(e, t);
    return counts;
  };

  it("R1122: AltGr's dead key is no ^ and no dead press, though the map names a ^ there", async () => {
    vi.stubGlobal("navigator", { keyboard: { getLayoutMap: async () => new Map([["Backquote", "^"]]) } });
    await layoutMap();
    vi.unstubAllGlobals();
    expect(run(ev("Dead", "Backquote", { altGraph: true }))).toEqual({ handled: [false], got: [] });
    expect(run(ev("Dead", "Backquote"))).toEqual({ handled: [true], got: ["pow:primary"] }); // (the map is in)
  });
  it("% is Shift + 0 (R323), which inserts \\% as the Shift + 9 palette's % cell does; the unit view's field does not take it", () => {
    expect(run(ev("%", "Digit5", { shift: true }))).toEqual({ handled: [true], got: ["d0:shift"] });
    expect(countsOf(ev("%", "Digit5", { shift: true }))).toEqual(["d0:hw"]);
    expect(keypadKeyOf("%", false)).toBeUndefined();
  });
  it("Alt + Shift + 9 is Shift + ( ), ∥ (R323): by place, on any layout", () => {
    expect(run(ev("(", "Digit9", { alt: true, shift: true }), ev(")", "Digit9", { alt: true, shift: true })).got).toEqual(["paren:shift", "paren:shift"]);
    expect(countsOf(ev("(", "Digit9", { alt: true, shift: true }))).toEqual(["hw:Alt+Shift+9"]);
  });
  it("R867: Ctrl+← → press ◀ ▶ as a drag step (the action marked drag), counted hw:<name>; Ctrl+Shift+→ stays MathLive's", () => {
    const { t, got, counts } = target();
    const drags: boolean[] = [];
    const desk = t.onDesk;
    t.onDesk = (as, key, layer, repeat) => void (drags.push(!!key && "drag" in (key.actions.primary ?? {})), desk?.(as, key, layer, repeat));
    const handled = [ev("ArrowRight", "ArrowRight", { ctrl: true }), ev("ArrowLeft", "ArrowLeft", { meta: true }), ev("ArrowRight", "ArrowRight", { ctrl: true, shift: true })].map((e) => hardwareKey(e, t));
    expect({ handled, got, counts, drags }).toEqual({
      handled: [true, true, false],
      got: ["right:primary", "left:primary"],
      counts: ["hw:Ctrl+ArrowRight", "hw:Ctrl+ArrowLeft"],
      drags: [true, true],
    });
  });
  it("< > ! insert their own symbols", () => {
    expect(run(ev("<"), ev(">"), ev("!")).got).toEqual(["symbol <", "symbol >", "symbol !"]);
  });
  it("Alt + a letter is a key's tap, Alt + Shift + the letter its Shift layer (by the layout's letter, by place on a Mac)", () => {
    const r = run(ev("s", "KeyS", { alt: true }), ev("S", "KeyS", { alt: true, shift: true }), ev("ß", "KeyS", { alt: true }), ev("Dead", "KeyE", { alt: true }));
    expect(r).toEqual({ handled: [true, true, true, true], got: ["sin:primary", "sin:shift", "sin:primary", "emark:primary"] });
  });
  it("Alt + a digit is a user key's tap, Alt + Shift + the digit its Shift slot (by place: Shift + 1 is !)", () => {
    expect(run(ev("1", "Digit1", { alt: true }), ev("!", "Digit1", { alt: true, shift: true })).got).toEqual(["u1:primary", "u1:shift"]);
  });
  it("Home and End are ⇤ and ⇥; Shift + Home stays MathLive's selection", () => {
    expect(run(ev("Home", "Home"), ev("End", "End"), ev("Home", "Home", { shift: true }))).toEqual({
      handled: [true, true, false],
      got: ["undo:shift", "redo:shift"],
    });
  });
  it("F1 is Help, Shift+Enter ≈, Alt+Shift+Backspace Clear, Alt+ArrowUp and Alt+ArrowDown Select and Deselect", () => {
    const r = run(ev("F1", "F1"), ev("Enter", "Enter", { shift: true }), ev("Backspace", "Backspace", { alt: true, shift: true }), ev("ArrowUp", "ArrowUp", { alt: true }), ev("ArrowDown", "ArrowDown", { alt: true }));
    expect(r.got).toEqual(["help:shift", "enter:shift", "esc:shift", "select:primary", "deselect:primary"]); // R863: Help is the key's Shift layer
  });
  it("R863: Alt+Shift+M is Settings, the tap of row 0, col 4", () => {
    expect(run(ev("M", "KeyM", { alt: true, shift: true })).got).toEqual(["help:primary"]);
  });
  it("a plain Enter and Escape stay with the controller's own listener", () => {
    desk.mode = "keys";
    expect(run(ev("Enter", "Enter"), ev("Escape", "Escape"))).toEqual({ handled: [false, false], got: [] });
    desk.mode = "type";
  });
  it("R1014: in type mode (where nothing tells the pointer) Escape is taken: the Esc key, its last step keys mode", () => {
    expect(run(ev("Escape", "Escape"))).toEqual({ handled: [true], got: ["esc:primary"] });
    expect(countsOf(ev("Escape", "Escape"))).toEqual(["esc:hw"]);
  });
  it("{ and [ are the list braces and the matrix (Shift + 8, Shift + 5); the unit view's characters stay R24c's", () => {
    expect(run(ev("{"), ev("[")).got).toEqual(["d8:shift", "d5:shift"]);
    expect(keypadKeyOf("{", false)).toBeUndefined();
    expect(keypadKeyOf("[", false)).toBeUndefined();
    expect(keypadKeyOf("7", false)).toEqual(["d7", "primary"]);
  });
  it("the status line's controls and folding are actions: Alt+A Apps, Alt+H the switch, F2 to F4 the views, Alt+K the fold", () => {
    const r = run(ev("a", "KeyA", { alt: true }), ev("h", "KeyH", { alt: true }), ev("F2", "F2"), ev("F3", "F3"), ev("F4", "F4"), ev("k", "KeyK", { alt: true }));
    expect(r.got).toEqual(["action apps", "action switch", "action symb", "action plot", "action num", "action fold"]);
  });
  it("Ctrl+C, Ctrl+V, Ctrl+A and an unmapped Alt chord stay with the field and the browser", () => {
    expect(run(ev("c", "KeyC", { ctrl: true }), ev("v", "KeyV", { ctrl: true }), ev("a", "KeyA", { ctrl: true }), ev("z", "KeyZ", { alt: true }), ev("F6", "F6"))).toEqual({
      handled: [false, false, false, false, false],
      got: [],
    });
  });
  it("a key the table adds counts under its desktop name, apart from the key's tap and from R45's and R119's keys", () => {
    // Home and Ctrl+Z, Shift+Enter and Enter's key, Alt+Shift+Backspace and Backspace, { and 8, Alt+E and ᴇ's key: each
    // pair presses one keypad key, and the removal test (docs/03 rule 11) reads the table's own presses apart
    expect(countsOf(ev("Home", "Home"), ev("z", "KeyZ", { ctrl: true }), ev("y", "KeyY", { ctrl: true }), ev("Z", "KeyZ", { ctrl: true, shift: true }))).toEqual([
      "hw:Home",
      "undo:hw",
      "redo:hw",
      "redo:hw",
    ]);
    expect(countsOf(ev("Enter", "Enter", { shift: true }), ev("Backspace", "Backspace", { alt: true, shift: true }), ev("Backspace", "Backspace"), ev("Delete", "Delete"))).toEqual([
      "hw:Shift+Enter",
      "hw:Alt+Shift+Backspace",
      "bksp:hw",
      "bksp:hw",
    ]);
    expect(countsOf(ev("{"), ev("8"), ev("["), ev("e", "KeyE", { alt: true }), ev("ArrowLeft", "ArrowLeft"), ev("ArrowUp", "ArrowUp", { alt: true }))).toEqual([
      "hw:{",
      "d8:hw",
      "hw:[",
      "hw:Alt+E",
      "left:hw",
      "hw:Alt+ArrowUp",
    ]);
    expect(countsOf(ev("k", "KeyK", { alt: true }), ev("F2", "F2"))).toEqual(["hw:Alt+K", "hw:F2"]);
  });
  it("R131f1: a Mac's Option character that is ASCII punctuation is typed, as AltGr's are (German Mac: Option + 5 is [, Option + L is @)", () => {
    expect(run(ev("[", "Digit5", { alt: true })).got).toEqual(["d5:shift"]);
    expect(run(ev("@", "KeyL", { alt: true })).got).toEqual(["dead"]);
    expect(run(ev("~", "KeyN", { alt: true })).got).toEqual(["dead"]);
    expect(countsOf(ev("[", "Digit5", { alt: true }))).toEqual(["hw:["]);
  });
  it("R131f1: Alt + Shift + a digit stays the user key's Shift slot (Windows, Linux: the key is !), and Option's ß stays Alt+S", () => {
    expect(run(ev("!", "Digit1", { alt: true, shift: true }), ev("ß", "KeyS", { alt: true })).got).toEqual(["u1:shift", "sin:primary"]);
  });
  it("AltGr's characters count as typed (Windows: Ctrl + Alt with AltGraph)", () => {
    expect(run(ev("{", "Digit7", { ctrl: true, alt: true, altGraph: true })).got).toEqual(["d8:shift"]);
  });

  // R922 (F373): under a sheet the line takes nothing that follows the focus; the keys still go to the shell (the sheet's)
  describe("R922: under a sheet", () => {
    const under = (sheet: object | null, ...evs: KeyboardEvent[]): { handled: boolean[]; got: string[] } => {
      const { t, got } = target();
      const s: HwTarget = { ...t, shell: { app: null, view: "home", sheet } };
      return { handled: evs.map((e) => hardwareKey(e, s)), got };
    };
    it("< > !, a character outside ASCII (µ) and a ) that would leave its pair are dead presses, handled", () => {
      expect(under({}, ev("!"), ev("<"), ev(">"), ev("µ"), ev(")"), ev("}"), ev("]"))).toEqual({ handled: Array(7).fill(true), got: Array(7).fill("dead") });
    });
    it("Select all, cut and a word delete (Ctrl or Cmd) are dead presses; copy, paste (field.ts) and the browser's chords stay theirs", () => {
      const r = under({}, ev("a", "KeyA", { ctrl: true }), ev("x", "KeyX", { meta: true }), ev("Backspace", "Backspace", { ctrl: true }), ev("c", "KeyC", { ctrl: true }), ev("v", "KeyV", { ctrl: true }), ev("r", "KeyR", { ctrl: true }), ev("F6", "F6"));
      expect(r).toEqual({ handled: [true, true, true, false, false, false, false], got: ["dead", "dead", "dead"] });
    });
    it("R357: a Greek letter (α, π) goes to the sheet as a letter (a name field takes or refuses it; any other sheet: dead), µ does not", () => {
      expect(under({}, ev("α"), ev("π"), ev("µ"))).toEqual({ handled: [true, true, true], got: ["letter α", "letter π", "dead"] });
    });
    it("the keys still go to the shell, whose sheet takes them: a digit, a letter, |, (, Ctrl+Z, Alt+F", () => {
      expect(under({}, ev("7"), ev("k"), ev("|"), ev("("), ev("z", "KeyZ", { ctrl: true }), ev("f", "KeyF", { alt: true })).got).toEqual([
        "d7:primary",
        "letter k",
        "neg:shift",
        "paren:primary",
        "undo:primary",
        "math:primary",
      ]);
    });
    it("with no sheet each channel is as before: ! the symbol, µ and Ctrl+A MathLive's", () => {
      expect(under(null, ev("!"), ev("µ"), ev("a", "KeyA", { ctrl: true }))).toEqual({ handled: [true, false, false], got: ["symbol !"] });
    });
  });

  // R303 (fh-2): the unit view's capture listener (units/open.ts) stopped every chord and letter
  describe("R303: unitViewKey, the unit view's hardware keys", () => {
    /** What ran, and whether the view stopped each event (left to the browser and MathLive when not). */
    const view = (sheet: boolean, ...evs: KeyboardEvent[]): { got: string[]; stopped: boolean[] } => {
      const { t, got } = target(); // R512: a dead press goes through the target's onDead (counted), as on the entry line
      const stopped = evs.map((e) => {
        let stop = false;
        unitViewKey({ ...(e as object), getModifierState: e.getModifierState, preventDefault: () => void (stop = true), stopPropagation: () => {} } as unknown as KeyboardEvent, t, sheet, () => {});
        return stop;
      });
      return { got, stopped };
    };
    it("Alt+F presses Math (Find on units), Alt+U the units key, Ctrl+Z the Undo key; the fold (Alt+K) and an unnamed chord are dead", () => {
      expect(view(false, ev("f", "KeyF", { alt: true }), ev("u", "KeyU", { alt: true }), ev("z", "KeyZ", { ctrl: true })).got).toEqual(["math:primary", "tmpl:shift", "undo:primary"]);
      expect(view(false, ev("k", "KeyK", { alt: true }), ev("j", "KeyJ", { ctrl: true })).got).toEqual(["dead", "dead"]);
    });
    it("a letter types into an open sheet's query (onLetter); with no sheet it does nothing (P14)", () => {
      expect(view(true, ev("k"), ev("M", "KeyM", { shift: true })).got).toEqual(["letter k", "letter M"]);
      expect(view(false, ev("k")).got).toEqual(["dead"]);
    });
    it("a digit, ⌫, the arrows, Enter and Esc take the keypad's path, with a sheet or without", () => {
      for (const sheet of [false, true])
        expect(view(sheet, ev("4"), ev("Backspace"), ev("ArrowLeft"), ev("Enter"), ev("Escape")).got).toEqual(["d4:primary", "bksp:primary", "left:primary", "enter:primary", "esc:primary"]);
    });
    it("R1017f1: F1 presses Help, the view's own (R870), as on the line; F2 to F5 are dead, and F1 under a sheet", () => {
      for (const mode of ["keys", "type"] as const) {
        desk.mode = mode;
        expect(view(false, ev("F1", "F1"))).toEqual({ got: ["help:shift"], stopped: [true] });
        expect(view(false, ev("F2", "F2"), ev("F3", "F3"), ev("F4", "F4"), ev("F5", "F5")).got).toEqual(["dead", "dead", "dead", "dead"]);
        expect(view(true, ev("F1", "F1")).got).toEqual(["dead"]);
      }
      desk.mode = "type";
    });
    it("Ctrl+C, Ctrl+A, Shift+Tab and a bare modifier are left alone; a typed { or | is dead (the entry line's only)", () => {
      const r = view(false, ev("c", "KeyC", { ctrl: true }), ev("a", "KeyA", { ctrl: true }), ev("Tab", "Tab", { shift: true }), ev("Shift"), ev("{"), ev("|"));
      expect(r.stopped).toEqual([false, false, false, false, true, true]);
      expect(r.got).toEqual(["dead", "dead"]);
    });
    it("R1017: Tab switches the mode as on the line; in keys mode a place presses its cell, Esc keeps the view's step, F5 is dead", () => {
      const r = view(false, ev("Tab", "Tab"), ev("u", "KeyU"), ev("Escape", "Escape"), ev("F5", "F5"), ev("Tab", "Tab"));
      expect(r.stopped).toEqual([true, true, true, true, true]);
      expect(r.got).toEqual(["action fold", "div:undefined", "esc:primary", "dead", "action fold"]); // (Tab: onDesk with no key)
      expect(desk.mode).toBe("type");
    });
  });

  // R995: the number pad's decimal key sends `,` on a continental layout (de, fr, it, es, Nordic); by its code it is the
  // decimal-mark key (the keypad's . key) whatever character it sends, on the line and in the unit view
  describe("R995: the number pad's decimal key", () => {
    const pad = (key: string, m: Mods = {}) => ev(key, "NumpadDecimal", m);
    const lineUnder = (comma: boolean, ...evs: KeyboardEvent[]): { handled: boolean[]; got: string[] } => {
      const { t, got } = target();
      const s: HwTarget = { ...t, decimalComma: comma };
      return { handled: evs.map((e) => hardwareKey(e, s)), got };
    };
    const viewUnder = (comma: boolean, ...evs: KeyboardEvent[]): string[] => {
      const { t, got } = target();
      const s: HwTarget = { ...t, decimalComma: comma };
      for (const e of evs) unitViewKey({ ...(e as object), getModifierState: e.getModifierState, preventDefault: () => {}, stopPropagation: () => {} } as unknown as KeyboardEvent, s, false, () => {});
      return got;
    };
    it("its `,` and its `.` press the . key (the decimal mark), under the point and under the comma setting", () => {
      for (const comma of [false, true]) expect(lineUnder(comma, pad(","), pad("."))).toEqual({ handled: [true, true], got: ["dot:primary", "dot:primary"] });
    });
    it("in the unit view's field too (keypadKeyOf's path)", () => {
      for (const comma of [false, true]) expect(viewUnder(comma, pad(","), pad("."))).toEqual(["dot:primary", "dot:primary"]);
    });
    it("controls: the main row's , is the comma key under the point setting; with the comma setting , and . type the mark (R57)", () => {
      expect(lineUnder(false, ev(",", "Comma"), ev(".", "Period")).got).toEqual(["comma:primary", "dot:primary"]);
      expect(lineUnder(true, ev(",", "Comma"), ev(".", "Period"), ev(";", "Semicolon", { shift: true })).got).toEqual(["dot:primary", "dot:primary", "add:alpha"]);
      expect(viewUnder(false, ev(",", "Comma"))).toEqual(["comma:primary"]);
    });
    it("controls: with Num Lock off the key is Delete (Del) as before; a Ctrl or Meta chord on it stays the browser's", () => {
      expect(lineUnder(false, pad("Delete")).got).toEqual(["bksp:shift"]);
      expect(lineUnder(false, pad(",", { ctrl: true }), pad(".", { meta: true }), pad(",", { ctrl: true, shift: true }))).toEqual({ handled: [false, false, false], got: [] });
    });
    it("Alt alone on it types, as a Mac's Option punctuation does (R131f1): the decimal key is the mark there too", () => {
      expect(lineUnder(false, pad(",", { alt: true })).got).toEqual(["dot:primary"]);
    });
  });
});

// R198: a function name typed on a hardware keyboard, then `(`, becomes the function (the owner, 2026-11-12; it reverses
// R31's "letters stay letters" for this path only). The line before the cursor is a fake field of one-character atoms.
describe("R198: a typed function name and ( give the function", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const indexFile = join(here, "../find/_gen/find-index.json");
  const ev = (key: string) =>
    ({ key, code: "", repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, getModifierState: () => false }) as unknown as KeyboardEvent;
  /** A line of atoms at depth 0 with the cursor at its end (MathLive: the atom at offset o ends there). R312: the ᴇ's
   *  parts come before it, one and two levels deeper, as MathLive lists them (`2exp`: 2, four parts, \emark, x, p). */
  const line = (atoms: readonly string[], collapsed = true) => {
    const parts: [string, number][] = [["", 1], ["", 2], ["ᴇ", 2], ["\\mathopen{ᴇ}", 1]];
    const all = atoms.flatMap((a): [string, number][] => (a === "\\emark" ? [...parts, [a, 0]] : [[a, 0]]));
    return {
      position: all.length,
      lastOffset: all.length,
      selectionIsCollapsed: collapsed,
      getElementInfo: (o: number) => (o > 0 && o <= all.length ? { depth: all[o - 1]?.[1], latex: all[o - 1]?.[0] } : undefined),
    } as unknown as HwTarget["field"];
  };
  /** `(` typed after `typed` (one atom per character): what ran (the bracket pair `paren`, or the insert's LaTeX) and
   *  the count name; `stored`, the user's names. */
  const paren = (typed: string | readonly string[], stored: readonly string[] = [], collapsed = true): { got: string; count: string } => {
    const out = { got: "", count: "" };
    const t: HwTarget = {
      field: line(typeof typed === "string" ? [...typed] : typed, collapsed),
      decimalComma: false,
      stored,
      onSymbol: () => {},
      onKey: (id, layer) => void ((out.got = `${id}:${layer}`), (out.count = `${id}:hw`)),
      onLetter: () => {},
      onDead: () => {},
      onPress: () => {},
      onDesk: (as, key, layer) => {
        const a = key?.actions.primary as (ActionBody & { call?: { name: string; typed?: readonly string[] } }) | undefined;
        const typedAtoms = a?.kind === "insert" && a.call?.typed ? ` [${a.call.typed.join(" ")}]` : "";
        out.got = a?.kind === "insert" ? `${key?.id}:${layer} ${a.latex} (${a.call?.name})${typedAtoms}` : "?";
        out.count = as;
      },
    };
    hardwareKey(ev("("), t);
    return out;
  };
  const letter = (ch: string): void => void hardwareKey(ev(ch), { field: line([]), decimalComma: false, onSymbol: () => {}, onKey: () => {}, onLetter: () => {}, onDead: () => {}, onPress: () => {} });

  it("before the index arrives: a name of the parser's FUNCS is the function, with the cursor in its bracket (sin( is \\sin\\left()", async () => {
    letter("s"); // the first letter loads the names: the parser's FUNCS, then the index
    await vi.waitFor(() => expect(paren("sin").got).not.toBe("paren:primary"));
    expect(paren("sin")).toEqual({ got: "paren:primary \\sin\\left(#0\\right) (sin)", count: "hw:name" });
    expect(paren("2sin").got).toBe("paren:primary \\sin\\left(#0\\right) (sin)"); // a number before the name stays
    expect(paren("arcsin").got).toBe("paren:primary \\arcsin\\left(#0\\right) (arcsin)");
    // (R198f1: every FUNCS name has a MathLive command but lcm; the e2e case types each one and looks for an error element)
    for (const name of Object.keys(FUNCS).filter((n) => n !== "lcm")) expect(paren(name).got, name).toBe(`paren:primary \\${name}\\left(#0\\right) (${name})`);
    expect(paren("lcm").got).toBe("paren:primary"); // MathLive has no \lcm: Find's insert once the index is in, the bracket pair until then
    expect(paren("stddev")).toEqual({ got: "paren:primary", count: "paren:hw" }); // the index is not in yet
  });
  it("a hardware letter asks for the index, once (the tests above typed letters too)", () => {
    letter("x");
    letter("t");
    expect(index.asked).toBe(1);
  });
  it("a letter run that is no name, one letter (a user function f( as today), pi and a selection stay the bracket pair", () => {
    for (const typed of ["abc", "xsin", "f", "x", "e", "pi", "Pi", "2", "", "SIN"]) expect(paren(typed).got, typed).toBe("paren:primary");
    expect(paren("sin", [], false).got).toBe("paren:primary");
  });
  it("a name the user has defined stays the user's", () => {
    expect(paren("sin", ["sin"]).got).toBe("paren:primary");
  });

  // R312 (the owner, 2026-11-14): `e` after a number's digits is ᴇ (R31), so a typed 2exp(1) was 2, ᴇ, x, p and a
  // bracket pair, which Enter refused; at `(` such a ᴇ and the letters after it are the name e + letters when it is one
  const E = "\\emark";
  it("R312: a ᴇ right after a number, then letters that with e form a known name, is that function at (", () => {
    expect(paren(["2", E, "x", "p"])).toEqual({ got: `paren:primary \\exp\\left(#0\\right) (exp) [${E} x p]`, count: "hw:name" });
    expect(paren(["2", ".", "5", E, "x", "p"]).got).toBe(`paren:primary \\exp\\left(#0\\right) (exp) [${E} x p]`);
    expect(paren(["x", "+", "1", "0", E, "x", "p"]).got).toBe(`paren:primary \\exp\\left(#0\\right) (exp) [${E} x p]`);
  });
  it("R312: a digit after ᴇ, no number before it, no letters, a name that is none, a user's name and a selection stay as before", () => {
    for (const atoms of [
      ["2", E, "5", "x", "p"], // a digit after ᴇ keeps it ᴇ (xp names nothing: the bracket pair)
      ["x", E, "x", "p"], // no number before the mark
      ["x", "2", E, "x", "p"], // x2 is a name, not a number (afterNumber's rule)
      [E, "x", "p"],
      ["2", E], // 2e( alone
      ["2", E, "x", "q"], // exq is no name
      ["2", E, "x"], // ex is no name
    ])
      expect(paren(atoms).got, atoms.join(" ")).toBe("paren:primary");
    expect(paren(["2", E, "x", "p"], ["exp"]).got).toBe("paren:primary");
    expect(paren(["2", E, "x", "p"], [], false).got).toBe("paren:primary");
    // the letters' own name still wins where e + them names nothing (2ᴇ, then sin: today's line)
    expect(paren(["2", E, "s", "i", "n"]).got).toBe("paren:primary \\sin\\left(#0\\right) (sin)");
  });

  it("once the index is in: a Find function (stddev, a tier-1 name, log10) is its insert, the user's own names stay theirs", async () => {
    if (!existsSync(indexFile)) {
      if (process.env["FIND_INDEX"] === "required") expect.fail("app/src/find/_gen/find-index.json is missing; run npm run index");
      return;
    }
    const ix = makeIndex(JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]);
    index.give(ix);
    await index.promise;
    await new Promise((r) => setTimeout(r, 0));
    const insertOf = (id: string): string => ix.byId.get(id)?.insert ?? "none";
    expect(paren("stddev").got).toBe(`paren:primary ${insertOf("fn:stddev")} (stddev)`);
    expect(paren("stdevp").got).toBe(`paren:primary ${insertOf("fn:stddev")} (stdevp)`); // an alias of it
    expect(paren("log10").got).toBe(`paren:primary ${insertOf("fn:log10")} (log10)`); // digits after the letters
    expect(paren("sin").got).toBe("paren:primary \\sin\\left(#0\\right) (sin)"); // FUNCS first
    const tier1 = ix.items.find((it) => it.kind === "fn" && it.tier === 1 && /^[a-z]{5,}$/.test(it.id.slice(3)) && !(it.id.slice(3) in FUNCS));
    if (!tier1) return expect.fail("no tier-1 function in the index");
    const name = tier1.id.slice(3);
    expect(tier1.insert).toBe(`\\operatorname{${name}}\\left(#0\\right)`);
    expect(paren(name).got).toBe(`paren:primary ${tier1.insert} (${name})`);
    expect(paren(name, [name]).got).toBe("paren:primary"); // the user's function of that name
    for (const typed of ["pi", "e", "i", "f", "abc"]) expect(paren(typed).got, typed).toBe("paren:primary");
    // R198f1: lcm has no MathLive command, so Find's own insert (the operatorname template) is its call
    expect(paren("lcm").got).toBe(`paren:primary ${insertOf("fn:lcm")} (lcm)`);
    expect(insertOf("fn:lcm")).toBe("\\operatorname{lcm}\\left(#?\\right)");
    // Giac's program words and French operator words are syntax: letters and a bracket pair (tier-1 names of Find, so
    // the index would make them calls); at( stays the function
    for (const typed of ["do", "od", "fi", "si", "by", "in", "of", "et", "ou"]) expect(paren(typed).got, typed).toBe("paren:primary");
    expect(paren("at").got).toBe(`paren:primary ${insertOf("fn:at")} (at)`);
    // R312: a Find function after a number's ᴇ (3erf( typed: 3, ᴇ, r, f)
    expect(insertOf("fn:erf")).not.toBe("none");
    expect(paren(["3", E, "r", "f"]).got).toBe(`paren:primary ${insertOf("fn:erf")} (erf) [${E} r f]`);
  });
});

// R1049: the pair a typed ) with no open pair closes. A line of [latex, depth] as MathLive lists it: a pair's body (its sentinel, its
// atoms) comes before the pair, one level deeper.
describe("R1049: emptyPairBefore, the nearest empty pair before the caret on its level", () => {
  const PH = "\\placeholder{}";
  const E: [string, number] = ["\\left(", 0]; // (the pair atom itself)
  const empty: [string, number][] = [["", 1], [PH, 1], E];
  const full = (...inside: string[]): [string, number][] => [["", 1], ...inside.map((a): [string, number] => [a, 1]), E];
  /** The scan with the caret at the line's end (or at `at`): [x, q] of the pair found. */
  const scan = (atoms: [string, number][], at = atoms.length, collapsed = true): [number, number] | undefined => {
    const mf = {
      position: at,
      lastOffset: atoms.length,
      selectionIsCollapsed: collapsed,
      getElementInfo: (o: number) => (o > 0 && o <= atoms.length ? { depth: atoms[o - 1]?.[1], latex: atoms[o - 1]?.[0] } : undefined),
    } as unknown as Parameters<typeof emptyPairBefore>[0];
    const r = emptyPairBefore(mf);
    return r && [r.x, r.q];
  };
  const body: [string, number][] = [["3", 0], ["+", 0], ["4", 0]];
  it("(□)3+4: the pair, the line's three atoms between", () => {
    expect(scan([...empty, ...body])).toEqual([0, 3]);
  });
  it("a function's pair: the name stays before it (sin(□)5)", () => {
    expect(scan([["\\sin", 0], ["", 1], [PH, 1], E, ["5", 0]])).toEqual([1, 4]);
  });
  it("the nearest empty pair: (□)(□)7 takes the second, (□)(1)3 skips the one with a body", () => {
    expect(scan([...empty, ...empty, ["7", 0]])).toEqual([3, 6]);
    expect(scan([...empty, ...full("1"), ["3", 0]])).toEqual([0, 3]);
  });
  it("nothing between, a pair with a body, no pair, a selection: none", () => {
    expect(scan([...empty])).toBeUndefined();
    expect(scan([...empty, ...empty])).toBeUndefined();
    expect(scan([...full("1"), ["3", 0]])).toBeUndefined();
    expect(scan([...body])).toBeUndefined();
    expect(scan([...empty, ...body], undefined, false)).toBeUndefined();
  });
  it("what lies between may hold atoms of deeper levels (a fraction's parts) and they are skipped", () => {
    const frac: [string, number][] = [["", 1], ["1", 1], ["", 1], ["2", 1], ["\\frac", 0]];
    expect(scan([...empty, ...frac])).toEqual([0, 3]);
  });
  it("another level: a caret inside a box does not reach a pair of the line", () => {
    // (□) 1/2 with the caret after the 2 in the denominator (offset 7 is the 2, depth 1): the scan meets the box's own start
    const line: [string, number][] = [...empty, ["", 1], ["1", 1], ["", 1], ["2", 1], ["\\frac", 0]];
    expect(scan(line, 7)).toBeUndefined();
  });
  it("the box's own start ends the scan: a pair before the caret's box is not reached", () => {
    // (□) then a power's exponent box: the caret in the exponent, at depth 1
    const line: [string, number][] = [...empty, ["2", 0], ["", 1], ["3", 1], ["^", 0]];
    expect(scan(line, 6)).toBeUndefined();
  });
});

// R1077 (F617): a ) leaves the radical around the cursor as it leaves a bracket pair. A line of [latex, depth] as
// MathLive lists it: a box's sentinel and atoms come before the atom itself, one level deeper.
describe("R1077: ) leaves a root", () => {
  const ev = { key: ")", code: "", repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, getModifierState: () => false } as unknown as KeyboardEvent;
  /** `)` with the cursor at `at`: where it goes, and whether the press was dead. */
  const close = (atoms: [string, number][], at: number): { position: number; dead: boolean } => {
    const field = {
      position: at,
      lastOffset: atoms.length,
      selectionIsCollapsed: true,
      focus: () => {},
      getElementInfo: (o: number) => (o > 0 && o <= atoms.length ? { depth: atoms[o - 1]?.[1], latex: atoms[o - 1]?.[0] } : { depth: 0, latex: "" }),
    };
    let dead = false;
    hardwareKey(ev, { field: field as unknown as HwTarget["field"], decimalComma: false, onSymbol: () => {}, onKey: () => {}, onLetter: () => {}, onDead: () => void (dead = true), onPress: () => {} });
    return { position: field.position, dead };
  };
  const box = (latex: string): [string, number][] => [["", 1], ["2", 1], [latex, 0]];

  it("√2, ∛2 and an nth root: the cursor goes after the root", () => {
    for (const latex of ["\\sqrt2", "\\sqrt[3]{2}", "\\sqrt[\\placeholder{}]{2}"]) expect(close(box(latex), 2), latex).toEqual({ position: 3, dead: false });
  });
  it("the innermost one: (√2) is left one box a press", () => {
    const atoms: [string, number][] = [["", 1], ["", 2], ["2", 2], ["\\sqrt2", 1], ["\\left(\\sqrt2\\right)", 0]];
    expect(close(atoms, 3)).toEqual({ position: 4, dead: false });
    expect(close(atoms, 4)).toEqual({ position: 5, dead: false });
  });
  it("control: with nothing around the cursor, or in an |x| (the | key closes that), the press is dead", () => {
    expect(close(box("\\left|2\\right|"), 2)).toEqual({ position: 2, dead: true });
    expect(close([["2", 0]], 1)).toEqual({ position: 1, dead: true });
    expect(close(box("\\sqrt2"), 3)).toEqual({ position: 3, dead: true });
  });
});
