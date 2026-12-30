// SPDX-License-Identifier: GPL-3.0-or-later
// R1014: what keys mode leaves alone (keysMode.ts): chords, AltGr, the unmapped and named keys, the free F6, a filtering
// sheet and a name prompt; and what it presses, by code. Expected values are R1013's table (derived).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HwTarget } from "../entry/hwkeys.ts";
import { desk } from "../input/deskMode.svelte.ts";
import { keysModeKey } from "./keysMode.ts";

interface Mods { readonly ctrl?: boolean; readonly alt?: boolean; readonly shift?: boolean; readonly graph?: boolean; readonly repeat?: boolean }
const ev = (key: string, code: string, m: Mods = {}): KeyboardEvent =>
  ({ key, code, ctrlKey: !!m.ctrl, metaKey: false, altKey: !!m.alt, shiftKey: !!m.shift, repeat: !!m.repeat, getModifierState: (n: string) => n === "AltGraph" && !!m.graph, stopPropagation: vi.fn() }) as unknown as KeyboardEvent;

function target(shell?: HwTarget["shell"]): { tg: HwTarget; pressed: unknown[] } {
  const pressed: unknown[] = [];
  const onDesk = (as: string, key: { id: string } | null | undefined, layer: string | undefined): void => void pressed.push([as, key?.id ?? key, layer]);
  return { tg: { shell, onDesk } as unknown as HwTarget, pressed };
}

describe("keys mode's dispatch (R1014)", () => {
  beforeEach(() => void (desk.mode = "keys"));

  it("presses the key at the code's place, whatever the layout sends; Shift the Shift layer", () => {
    const { tg, pressed } = target();
    for (const e of [ev("q", "KeyA"), ev("&", "Digit1"), ev("Dead", "Backquote"), ev("#", "Digit3", { shift: true }), ev("h", "KeyH"), ev("L", "KeyL", { shift: true }), ev("J", "KeyJ", { shift: true }), ev("K", "KeyK", { shift: true })])
      expect(keysModeKey(e, tg)).toBe(true);
    expect(pressed).toEqual([["hw:KeyA", "sin", undefined], ["hw:Digit1", "d1", undefined], ["hw:Backquote", "fmt", undefined], ["hw:Digit3", "d3", "shift"], ["hw:KeyH", "left", "primary"], ["hw:KeyL", "redo", "shift"], ["hw:KeyJ", "undo", "primary"], ["hw:KeyK", "redo", "primary"]]);
  });

  it("leaves chords, AltGr, unmapped codes, named keys and F6 to their own path", () => {
    const { tg, pressed } = target();
    for (const e of [ev("a", "KeyA", { ctrl: true }), ev("a", "KeyA", { alt: true }), ev("{", "Digit7", { graph: true }), ev("-", "Minus"), ev("Backspace", "Backspace"), ev("Enter", "NumpadEnter"), ev("Home", "Numpad7"), ev("ArrowLeft", "ArrowLeft"), ev("F6", "F6"), ev("F5", "F5", { shift: true }), ev("Shift", "ShiftLeft")])
      expect(keysModeKey(e, tg), `${e.code} ${e.key}`).toBe(false);
    expect(pressed).toEqual([]);
  });

  it("leaves a typed sign to type itself, on any key; an unshifted number-row key stays its digit (R1109)", () => {
    const { tg, pressed } = target();
    for (const e of [ev("*", "Digit8", { shift: true }), ev("(", "Digit9", { shift: true }), ev(")", "Digit0", { shift: true }), ev("^", "Digit6", { shift: true }), ev("^", "Backquote"), ev("!", "Digit1", { shift: true }), ev("%", "Digit5", { shift: true }), ev("/", "Digit7", { shift: true }), ev("=", "Digit0", { shift: true }), ev("<", "Comma", { shift: true }), ev(">", "Period", { shift: true }), ev("+", "Digit1", { shift: true })])
      expect(keysModeKey(e, tg), `${e.code} ${e.key}`).toBe(false);
    expect(pressed).toEqual([]);
    expect(keysModeKey(ev("(", "Digit5"), tg)).toBe(true); // AZERTY: the 5 key, unshifted
    expect(pressed).toEqual([["hw:Digit5", "d5", undefined]]);
  });

  it("in a unit box the same signs press their place: the pad's cells (R1017)", () => {
    const { tg, pressed } = target();
    expect(keysModeKey(ev("(", "Digit9", { shift: true }), tg, true)).toBe(true);
    expect(pressed).toEqual([["hw:Digit9", "d9", "shift"]]);
  });

  it("opens the help on `?` only from a code with no place: AZERTY's Shift + KeyM stays Paste (R1016)", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    const { tg, pressed } = target();
    expect(keysModeKey(ev("?", "KeyM", { shift: true }), tg)).toBe(true);
    expect(pressed).toEqual([["hw:KeyM", "deselect", "shift"]]);
    expect(dispatchEvent).not.toHaveBeenCalled();
    expect(keysModeKey(ev("?", "Slash", { shift: true }), tg)).toBe(true);
    expect(dispatchEvent.mock.calls.map(([e]) => (e as Event).type)).toEqual(["n62keys"]);
    vi.unstubAllGlobals();
  });

  it("types into a filtering sheet and a name prompt, not into a short sheet", () => {
    expect(keysModeKey(ev("a", "KeyA"), target({ app: null, view: "home", sheet: { level: { filterable: true } } }).tg)).toBe(false);
    expect(keysModeKey(ev("7", "Digit7"), target({ app: null, view: "home", sheet: { level: { filterable: false, nameField: {} } } }).tg)).toBe(false);
    expect(keysModeKey(ev("a", "KeyA"), target({ app: null, view: "home", prompt: {} }).tg)).toBe(false);
    expect(keysModeKey(ev("j", "KeyJ"), target({ app: null, view: "home", sheet: { level: { filterable: false } } }).tg)).toBe(true);
  });

  it("Tab switches the mode, once for a held one; Shift + Tab is the browser's, kept from MathLive", () => {
    const { tg } = target();
    keysModeKey(ev("Tab", "Tab"), tg);
    keysModeKey(ev("Tab", "Tab", { repeat: true }), tg);
    expect(desk.mode).toBe("type");
    const back = ev("Tab", "Tab", { shift: true });
    expect(keysModeKey(back, tg)).toBe(false);
    expect(back.stopPropagation).toHaveBeenCalled();
    expect(desk.mode).toBe("type");
    keysModeKey(ev("Tab", "Tab"), tg);
    expect(desk.mode).toBe("keys");
  });

  it("in type mode a letter is left to type itself", () => {
    desk.mode = "type";
    const { tg, pressed } = target();
    expect(keysModeKey(ev("a", "KeyA"), tg)).toBe(false);
    expect(pressed).toEqual([]);
  });
});
