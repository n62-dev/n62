// SPDX-License-Identifier: GPL-3.0-or-later
// R923: the unit view's keys as a table (units/layer.ts unitJob, the one units/open.ts acts on). Every special of keyboard.ts has
// one verdict here, so a new special fails the typecheck (the Record) and this test until it is classified or dead; the commands
// and inserts the view reads, and every key of spec/keyboard.yaml in each layer that is not dead, are pinned beside them. The table is the
// behaviour before R923 (units/open.ts `unitPad.other`); the e2e controls (unitsettings, unitmenu, unitresultstore, unittap, the
// R895 and R896 specs, R916's sweep) check it in the app.
import { describe, expect, it } from "vitest";
import { SPECIALS, keyboard, type Action, type Special } from "../keyboard/keyboard.ts";
import { layerAction, unitJob, type UnitJob } from "./layer.ts";

const SPECIAL_JOB: Readonly<Record<Special, UnitJob>> = {
  shift: "dead", alpha: "dead", enter: "dead", clear: "clear", esc: "esc", settings: "pass", mode: "pass", fmt: "dead", tmpl: "dead",
  apps: "leave", symb: "leave", plot: "leave", num: "leave", menu: "menu",
  home: "leave", cas: "leave", switch: "leave", slot: "leave",
  relations: "dead", symbols: "dead", chars: "dead", find: "dead", vars: "dead", memory: "dead", units: "dead",
  selectGrow: "dead", selectShrink: "dead", base: "dead", help: "help", matrix: "dead", lists: "dead", uncertainty: "uncertainty",
  paste: "paste", approxLine: "dead", copy: "copy", fmtSettings: "dead", none: "dead",
};

const special = (name: Special): Action => ({ kind: "special", name });

describe("unitJob: every special has one verdict", () => {
  it("the table names each special of keyboard.ts once, and no other", () => {
    expect(new Set(Object.keys(SPECIAL_JOB))).toEqual(new Set(SPECIALS));
  });
  it("no sheet over the view: the table", () => {
    const got = Object.fromEntries(SPECIALS.map((s) => [s, unitJob(special(s), false)]));
    expect(got).toEqual(SPECIAL_JOB);
  });
  it("a sheet over the view takes every key", () => {
    for (const s of SPECIALS) expect(unitJob(special(s), true), s).toBe("pass");
    expect(unitJob({ kind: "cmd", name: "moveUp" }, true)).toBe("pass");
    expect(unitJob(undefined, true)).toBe("pass");
  });
});

describe("unitJob: commands and inserts", () => {
  it("◀ ▶ ▼ ▲, Undo and Redo are the view's; any other command is dead", () => {
    const cmd = (name: string): UnitJob => unitJob({ kind: "cmd", name }, false);
    expect(["moveToPreviousChar", "moveToNextChar", "moveDown", "moveUp", "undo", "redo"].map(cmd)).toEqual(["left", "right", "down", "up", "undo", "redo"]);
    for (const name of ["deleteBackward", "moveToMathfieldEnd", "selectAll", "toString", "constructor"]) expect(cmd(name), name).toBe("dead");
  });
  it("Store ▶ stores; any other insert, a typed character and no action are dead", () => {
    expect(unitJob({ kind: "insert", latex: "\\blacktriangleright" }, false)).toBe("store");
    expect(unitJob({ kind: "insert", latex: "\\sqrt{#?}" }, false)).toBe("dead");
    expect(unitJob({ kind: "type", text: "7" }, false)).toBe("dead");
    expect(unitJob(undefined, false)).toBe("dead");
  });
});

describe("unitJob on the keyboard's keys (layerAction: Alpha falls back to the tap)", () => {
  it("each key in each layer: the verdicts that are not dead", () => {
    const live: Record<string, UnitJob> = {};
    for (const key of keyboard.keys) {
      for (const [layer, mods] of [["primary", { shift: false, alpha: false }], ["shift", { shift: true, alpha: false }], ["alpha", { shift: false, alpha: true }]] as const) {
        const job = unitJob(layerAction(key, mods), false);
        if (job !== "dead") live[`${key.id}.${layer}`] = job;
      }
    }
    expect(live).toEqual({
      "up.primary": "up", "up.alpha": "up", "down.primary": "down", "down.alpha": "down",
      "left.primary": "left", "left.alpha": "left", "right.primary": "right", "right.alpha": "right",
      "undo.primary": "undo", "undo.alpha": "undo", "redo.primary": "redo", "redo.alpha": "redo",
      "esc.primary": "esc", "esc.alpha": "esc", "esc.shift": "clear", // R896: Clear (Shift + Esc) empties the active slot
      "help.primary": "pass", "help.alpha": "pass", "help.shift": "help", // the ⚙ key: Settings over the view (R838), Shift + it Help (R870)
      "select.shift": "copy", "deselect.shift": "paste", "emark.shift": "store", "d1.shift": "uncertainty",
    });
  });
});
