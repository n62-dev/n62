// SPDX-License-Identifier: GPL-3.0-or-later
// R1016: the keyboard help panel. Its keys come from R1013's place table (a changed table changes the panel); the gate
// opens it on the first keyboard key of a device where keys mode starts, once, and swallows that key. Expected faces and
// legends are derived from spec/keyboard.yaml's keys and places.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { desktop, readDesktop, type DesktopMap } from "./desktopKeys.ts";
import { opensHelp } from "./keysHelp.ts";
import { keysModel, type HelpKey } from "./keysHelpModel.ts";

const doc = parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../spec/keyboard.yaml"), "utf8")) as { desktop: { keys: Record<string, Record<string, unknown>> } };
const qwerty = (code: string): string => code.replace(/^Key|^Digit/, "");
const model = (map: DesktopMap, capOf = qwerty): Map<string, HelpKey> => new Map(keysModel(map, capOf).flat().map((k) => [k.code, k]));

describe("the panel's keys (keysModel)", () => {
  const keys = model(desktop);
  const at = (code: string): HelpKey => {
    const k = keys.get(code);
    if (!k) throw new Error(`no ${code}`);
    return k;
  };
  it("draws the keyboard's rows with the F row, and each placed key with the keypad key it presses", () => {
    expect(keysModel(desktop, qwerty)).toHaveLength(6);
    for (const [code, face, shift] of [
      ["KeyA", "sin", "sin⁻¹"], ["KeyQ", "Vars", "Chars"], ["KeyZ", "x²", "√"], ["KeyP", "+", "Ans"], ["KeyH", "◀", "⇤"], ["KeyL", "▶", "⇥"], ["KeyJ", "▼", "Undo"], ["KeyK", "▲", "Redo"],
      ["Digit3", "3", "π"], ["Enter", "Enter", "≈"], ["Backspace", "⌫", "Del"], ["F2", "Symb", ""], ["F5", "Units app", ""], ["F7", "U1", ""], ["F12", "U6", ""], ["F1", "Help", ""],
    ] as const) {
      expect(at(code).face, code).toBe(face);
      expect(at(code).shift, code).toBe(shift);
    }
    expect(at("Tab").face).toBe("type mode");
    expect(at("ShiftLeft").face).toBe("Shift layer");
    expect(at("ShiftRight").face).toBe("Shift layer");
    expect(at("F6").kind).toBe("free");
    expect(at("Minus").kind).toBe("none");
  });
  it("follows the table: a key placed elsewhere moves in the panel", () => {
    const d = structuredClone(doc.desktop);
    (d.keys["sin"] as Record<string, unknown>)["place"] = "Minus";
    const moved = model(readDesktop(d));
    expect(moved.get("Minus")?.face).toBe("sin");
    expect(moved.get("KeyA")?.face).toBe("");
    expect(moved.get("KeyA")?.kind).toBe("none");
  });
  it("shows the caps it is given (the board's)", () => {
    const qwertz = (c: string): string => (c === "KeyZ" ? "Y" : c === "KeyY" ? "Z" : qwerty(c));
    const k = model(desktop, qwertz);
    expect([k.get("KeyZ")?.cap, k.get("KeyZ")?.face]).toEqual(["Y", "x²"]);
    expect(k.get("KeyY")?.cap).toBe("Z");
  });
});

describe("the key that opens the panel (opensHelp)", () => {
  const ev = (over: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({ key: "a", code: "KeyA", repeat: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, ...over }) as KeyboardEvent;
  const where = { keysStart: true, due: true };
  it("opens on a plain key where keys mode starts, while the panel is due", () => {
    expect(opensHelp(ev(), where)).toBe(true);
    expect(opensHelp(ev({ key: "Tab", code: "Tab" }), where)).toBe(true);
    expect(opensHelp(ev({ key: "A", shiftKey: true }), where)).toBe(true);
  });
  it("not on a touch device, not once seen", () => {
    expect(opensHelp(ev(), { keysStart: false, due: true })).toBe(false);
    expect(opensHelp(ev(), { keysStart: true, due: false })).toBe(false);
  });
  it("not on a modifier alone, a chord, a repeat or a composition", () => {
    for (const k of ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"]) expect(opensHelp(ev({ key: k }), where), k).toBe(false);
    for (const c of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }])
      expect(opensHelp(ev(c), where), JSON.stringify(c)).toBe(false);
  });
});
