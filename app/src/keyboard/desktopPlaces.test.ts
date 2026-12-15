// SPDX-License-Identifier: GPL-3.0-or-later
// R1013: the place table (spec/keyboard.yaml `desktop:`): the keyboard key at each keypad key's grid place, by
// KeyboardEvent.code. Every keypad key has one, no code is given twice, the function keys are under the left hand and the
// operators under the right, hjkl are the arrows, the F row is placed or kept free. A key that lands later fails here
// until it gets its place. (Keys mode, R1014, is the reader; nothing acts on the table yet.)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { desktop, readDesktop, type DesktopMap } from "./desktopKeys.ts";
import { keyboard } from "./keyboard.ts";

const doc = parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../spec/keyboard.yaml"), "utf8")) as { desktop: Record<string, unknown> };

const LEFT = "QWERTASDFGZXCVB".split("").map((c) => `Key${c}`);
const RIGHT = "YUIOPHJKLNM".split("").map((c) => `Key${c}`);
const OPERATORS = ["pow", "div", "mul", "sub", "add"];
const F_ROW = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);

/** What the table lacks or gets wrong (the reader already refuses a code given twice). */
function problems(map: DesktopMap): string[] {
  const out: string[] = [];
  const { places } = map;
  const code = (id: string): string | undefined => places.keys.get(id)?.code;
  for (const [c, t] of places.byCode) if ("key" in t && !keyboard.byId.has(t.key)) out.push(`${c}: no such key ${t.key}`);
  // the digits stay digits: a digit key is placed by the digit it types, and no other key takes a number-row code
  for (const k of keyboard.keys) {
    const p = places.keys.get(k.id);
    const a = k.actions.primary;
    if (p?.digit !== undefined && !(a?.kind === "type" && a.text === String(p.digit))) out.push(`${k.id}: not the key that types ${p.digit}`);
    if (p?.code?.startsWith("Digit")) out.push(`${k.id}: ${p.code} is a digit's code`);
  }
  const tab = places.byCode.get("Tab");
  if (!(tab && "key" in tab && tab.key === "alpha")) out.push("Tab: not the type-mode key (alpha)");
  for (const k of keyboard.keys) if (!places.keys.has(k.id)) out.push(`${k.id}: no place, digit, named key or why`);
  for (const id of places.keys.keys()) if (!keyboard.byId.has(id)) out.push(`${id}: no such key`);
  for (const k of keyboard.keys) {
    const c = code(k.id);
    if (k.row >= 3 && k.row <= 5 && k.cls === "fn" && k.id !== "pow" && !(c && LEFT.includes(c))) out.push(`${k.id}: a function key off the left hand (${c ?? "none"})`);
  }
  for (const id of OPERATORS) if (!RIGHT.includes(code(id) ?? "")) out.push(`${id}: an operator off the right hand (${code(id) ?? "none"})`);
  for (const [id, want, also] of [["left", "KeyH", "ArrowLeft"], ["down", "KeyJ", "ArrowDown"], ["up", "KeyK", "ArrowUp"], ["right", "KeyL", "ArrowRight"], ["select", "KeyN"], ["deselect", "KeyM"]] as const) {
    if (code(id) !== want) out.push(`${id}: not ${want}`);
    if (also && places.keys.get(id)?.also !== also) out.push(`${id}: not also ${also}`);
  }
  // the F row: a placed code, or a named key that already presses something (help's F1, the bar's F2–F4), or free
  const held = new Set([...places.byCode.keys(), ...map.byName.keys()]);
  for (const f of F_ROW) if (!held.has(f) && !places.free.includes(f)) out.push(`${f}: neither placed nor kept free`);
  for (const f of places.free) if (held.has(f)) out.push(`${f}: kept free but taken`);
  for (const c of places.unmapped) if (places.byCode.has(c)) out.push(`${c}: placed and listed unmapped`);
  return out;
}

/** The spec's `desktop:` with one change. */
function altered(edit: (d: { keys: Record<string, Record<string, unknown>>; actionPlaces: Record<string, unknown> }) => void): DesktopMap {
  const copy = structuredClone(doc.desktop) as Parameters<typeof edit>[0];
  edit(copy);
  return readDesktop(copy);
}
const without = (o: Record<string, unknown>, ...names: string[]): void => names.forEach((n) => delete o[n]);

describe("the desktop keys' place table (R1013)", () => {
  it("every keypad key has a place, a digit, a named key or a reason, and the hands and the F row hold", () => {
    expect(problems(desktop)).toEqual([]);
  });
  it("R1017: every cell of the unit pad lies on a key with a place", () => {
    const pad = parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../spec/unit-pad.yaml"), "utf8")) as Record<string, { key: string }[]>;
    const cells = ["keep", "ops", "prefixes", "units", "user"].flatMap((s) => pad[s] ?? []).map((c) => c.key);
    const placed = (id: string): boolean => {
      const p = desktop.places.keys.get(id);
      return p?.code !== undefined || p?.digit !== undefined || p?.by !== undefined;
    };
    expect(cells.length).toBeGreaterThan(40);
    expect(cells.filter((id) => !placed(id))).toEqual([]);
  });
  it("is the table of the design note 2.1", () => {
    const at = (id: string) => desktop.places.keys.get(id);
    const row = (...ids: string[]) => ids.map((id) => at(id)?.code ?? at(id)?.digit);
    expect(row("vars", "math", "tmpl", "x", "frac", "bksp")).toEqual(["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "Backspace"]);
    expect(row("sin", "cos", "tan", "ln", "log")).toEqual(["KeyA", "KeyS", "KeyD", "KeyF", "KeyG"]);
    expect(row("sq", "neg", "paren", "comma", "enter")).toEqual(["KeyZ", "KeyX", "KeyC", "KeyV", "Enter"]);
    expect(row("pow", "div", "mul", "sub", "add")).toEqual(["KeyY", "KeyU", "KeyI", "KeyO", "KeyP"]);
    expect(row("emark", "alpha", "shift", "fmt")).toEqual(["KeyB", "Tab", "Shift", "Backquote"]);
    expect(row("d7", "d8", "d9", "d4", "d5", "d6", "d1", "d2", "d3", "d0")).toEqual([7, 8, 9, 4, 5, 6, 1, 2, 3, 0]);
    expect(row("dot", "space", "esc", "select", "deselect")).toEqual(["Period", "Space", "Escape", "KeyN", "KeyM"]);
    expect(row("u1", "u2", "u3", "u4", "u5", "u6")).toEqual(["F7", "F8", "F9", "F10", "F11", "F12"]);
    expect(desktop.places.actions).toEqual(new Map([["symb", "F2"], ["plot", "F3"], ["num", "F4"], ["units", "F5"]]));
    expect(desktop.places.free).toEqual(["F6"]);
    expect(at("help")?.by).toEqual(["Alt+Shift+M", "F1"]);
  });
  it("gives each code one keypad key or action: the digits and the numpad's signs included", () => {
    const by = desktop.places.byCode;
    expect(by.get("KeyA")).toEqual({ key: "sin" });
    expect(by.get("Digit7")).toEqual({ key: "d7" });
    expect(by.get("Numpad7")).toEqual({ key: "d7" });
    expect(by.get("ArrowLeft")).toEqual({ key: "left" });
    expect(by.get("Comma")).toEqual({ key: "comma" });
    expect(by.get("F5")).toEqual({ action: "units" });
    for (const [c, key] of [["NumpadDivide", "div"], ["NumpadMultiply", "mul"], ["NumpadSubtract", "sub"], ["NumpadAdd", "add"], ["NumpadDecimal", "dot"], ["NumpadEnter", "enter"]] as const)
      expect(by.get(c)).toEqual({ key });
    expect(by.has("F6")).toBe(false);
  });
  it("a table with one key missing is red", () => {
    const map = altered((d) => without(d.keys["sin"]!, "place"));
    expect(problems(map)).toContain("sin: no place, digit, named key or why");
    expect(problems(altered((d) => without(d.keys["d7"]!, "digit")))).toContain("d7: no place, digit, named key or why");
    expect(problems(altered((d) => without(d.keys["help"]!, "by")))).toContain("help: no place, digit, named key or why");
  });
  it("a reason stands in for a place", () => {
    const map = altered((d) => {
      d.keys["emark"]!["place"] = { why: "a test" };
    });
    expect(problems(map)).toEqual([]);
  });
  it("one code twice is refused", () => {
    expect(() => altered((d) => (d.keys["cos"]!["place"] = "KeyA"))).toThrow(/KeyA is both keys\.sin and keys\.cos/);
    expect(() => altered((d) => (d.actionPlaces["units"] = "F7"))).toThrow(/F7 is both keys\.u1 and actionPlaces\.units/);
    expect(() => altered((d) => (d.keys["d8"]!["digit"] = 7))).toThrow(/Digit7 is both keys\.d7 and keys\.d8/);
  });
  it("refuses what is no KeyboardEvent.code, and a `by` name the key does not have", () => {
    expect(() => altered((d) => (d.keys["sin"]!["place"] = "A"))).toThrow(/'A' is no KeyboardEvent\.code/);
    expect(() => altered((d) => (d.keys["help"]!["by"] = ["F9"]))).toThrow(/by: F9 is none of its desktop keys/);
  });
  it("Tab is type mode's and the digits stay digits", () => {
    expect(desktop.places.byCode.get("Tab")).toEqual({ key: "alpha" });
    expect(problems(altered((d) => (d.keys["alpha"]!["place"] = "CapsLock")))).toEqual(["Tab: not the type-mode key (alpha)", "CapsLock: placed and listed unmapped"]);
    expect(problems(altered((d) => (d.keys["d7"]!["digit"] = undefined)))).toContain("d7: no place, digit, named key or why");
  });
  it("breaks of the hands, the arrows and the F row are named", () => {
    const swap = altered((d) => {
      d.keys["sin"]!["place"] = "KeyU";
      d.keys["div"]!["place"] = "KeyA";
    });
    expect(problems(swap)).toEqual(["sin: a function key off the left hand (KeyU)", "div: an operator off the right hand (KeyA)"]);
    expect(problems(altered((d) => (d.actionPlaces["units"] = "F6")))).toEqual(["F5: neither placed nor kept free", "F6: kept free but taken"]);
  });
});
