// SPDX-License-Identifier: GPL-3.0-or-later
// R857: Settings › Your keys' bulk resets ask once (R281's `confirm`): Reset all your keys and Reset the unit pad cells arm
// on the first pick, name what goes under the list and clear on the second; a slot's "Empty this slot" and a cell's "Back
// to the default" clear one slot at once.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MenuItem } from "../apps/types.ts";
import { UserKeys } from "../keyboard/userKeys.svelte.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { unitCells } from "../units/userCells.svelte.ts";
import { Sheet } from "./sheet.svelte.ts";
import { slotName } from "../find/slotPlaces.ts";
import { yourKeysItems, yourKeysSection, type SettingsEnv } from "./yourKeys.ts";

const byId = (items: readonly MenuItem[], id: string): MenuItem | undefined => items.find((x) => x.id === id);
const sub = (items: readonly MenuItem[], id: string): readonly MenuItem[] => byId(items, id)?.submenu?.items ?? [];
/** The window on its Unit pad view (R1042). */
const padSheet = (userKeys: UserKeys): Sheet => {
  const s = new Sheet("keys", "Your keys", () => [yourKeysSection({ userKeys })], { remember: false });
  s.activate(0);
  s.pickOption(0, "pad");
  return s;
};

afterEach(() => unitCells.reset());

describe("Your keys' resets (R857)", () => {
  it("Reset all your keys and Reset the unit pad cells carry confirm; Empty this slot and Back to the default do not", () => {
    expect(byId(yourKeysItems({ userKeys: new UserKeys(fakeKv()) }), "reset")?.confirm).toBeDefined();
    const items = padSheet(new UserKeys(fakeKv())).level.items;
    expect(byId(items, "resetcells")?.confirm).toBeDefined();
    const leg = sub(items, "u1:primary");
    expect(byId(leg, "empty")?.confirm).toBeUndefined();
    expect(byId(leg, "default")?.confirm).toBeUndefined();
  });

  it("the note names the keys that go; the label turns to its armed text; the first pick arms, the second clears", () => {
    const userKeys = new UserKeys(fakeKv());
    userKeys.set("u1", "primary", { label: "Home", action: { special: "home" } });
    userKeys.set("u3", "primary", { label: "CAS", action: { special: "cas" } });
    const s = new Sheet("keys", "Your keys", () => yourKeysItems({ userKeys }), { remember: false });
    const reset = () => byId(s.level.items, "reset");
    expect(reset()?.label).toBe("Reset all your keys");
    expect(reset()?.confirm).toMatchObject({ label: "Reset all your keys?", note: "Clears 2 keys: U1, U3. Tap again." });
    const i = s.level.items.findIndex((x) => x.id === "reset");
    expect(s.activate(i)).toEqual({ kind: "stay" });
    expect(s.armed).toBe("reset");
    expect(userKeys.placeOf("u1", "primary")).toBe("home");
    expect(s.activate(i)).toEqual({ kind: "stay" });
    expect(s.armed).toBe(null);
    expect([userKeys.labelOf("u1", "primary"), userKeys.labelOf("u3", "primary")]).toEqual([undefined, undefined]); // empty slots
  });

  it("by keys: Enter arms, Enter again clears; a level change disarms", () => {
    const userKeys = new UserKeys(fakeKv());
    userKeys.set("u2", "shift", { label: "Home", action: { special: "home" } });
    const s = new Sheet("keys", "Your keys", () => yourKeysItems({ userKeys }), { remember: false });
    expect(byId(s.level.items, "reset")?.confirm?.note).toBe("Clears 1 key: U2 ⇧. Tap again.");
    s.level.highlight = s.level.items.findIndex((x) => x.id === "reset");
    s.enter();
    expect(s.armed).toBe("reset");
    s.activate(s.level.items.findIndex((x) => x.id === "u1:primary")); // another row: its level opens
    expect(s.armed).toBe(null);
    s.back();
    s.level.highlight = s.level.items.findIndex((x) => x.id === "reset");
    s.enter();
    s.back(); // ‹ out of the level
    expect(s.armed).toBe(null);
    expect(userKeys.placeOf("u2", "shift")).toBe("home");
  });

  it("the unit pad cells' note names the cells set; the second pick gives the defaults back", async () => {
    await unitCells.restore();
    unitCells.set("u1", "tap", null);
    unitCells.set("u2", "up", null);
    const s = padSheet(new UserKeys(fakeKv()));
    const reset = () => byId(s.level.items, "resetcells");
    expect(reset()?.confirm).toMatchObject({ label: "Reset the unit pad cells?", note: "Gives 2 cells back their default: U1, U2 ⇧. Tap again." });
    const i = s.level.items.findIndex((x) => x.id === "resetcells");
    s.activate(i);
    expect(unitCells.isSet("u1", "tap")).toBe(true);
    s.activate(i);
    expect(unitCells.isSet("u1", "tap")).toBe(false);
    expect(unitCells.isSet("u2", "up")).toBe(false);
  });
});

describe("a slot row opens Find (R847)", () => {
  it("a slot row opens Find itself: no level of its own, ›, and the sheet stays until Find is on top", () => {
    const chosen: string[] = [];
    const userKeys = new UserKeys(fakeKv());
    const s = new Sheet("keys", "Your keys", () => yourKeysItems({ userKeys, chooseFor: (id, layer) => void chosen.push(`${id}:${layer}`) }), { remember: false });
    const i = s.level.items.findIndex((x) => x.id === "u1:shift");
    const row = s.level.items[i] as MenuItem;
    expect(row.submenu).toBeUndefined();
    expect(row.opens).toBe(true);
    expect(s.activate(i)).toEqual({ kind: "stay" });
    expect(s.depth).toBe(1);
    expect(chosen).toEqual(["u1:shift"]);
  });

  it("the Empty option is there only on a set slot, and clears it", () => {
    const userKeys = new UserKeys(fakeKv());
    const s = new Sheet("keys", "Your keys", () => yourKeysItems({ userKeys }), { remember: false });
    const row = () => byId(s.level.items, "u1:shift") as MenuItem; // (U1 is the key picked when the window opens)
    expect(row().options).toBeUndefined();
    userKeys.set("u1", "shift", { label: "Home", action: { special: "home" } });
    expect(row().options?.map((o) => o.id)).toEqual(["empty"]);
    expect(s.pickOption(s.level.items.findIndex((x) => x.id === "u1:shift"), "empty")).toEqual({ kind: "stay" });
    expect(userKeys.labelOf("u1", "shift")).toBeUndefined();
    expect(row().options).toBeUndefined();
  });

  it("the rows follow layers(): the Alpha row with the switch, named Tap, Shift ⇧, Alpha α", () => {
    const userKeys = new UserKeys(fakeKv());
    const slots = () => yourKeysItems({ userKeys }).filter((x) => x.slot !== undefined && !x.cell);
    expect(slots().map((x) => x.id)).toEqual(["u1:primary", "u1:shift"]);
    userKeys.setAlphaLayer(true);
    expect(slots().map((x) => x.id)).toEqual(["u1:primary", "u1:shift", "u1:alpha"]);
    expect(slots().map((x) => x.label)).toEqual(["Tap", "Shift ⇧", "Alpha α"]);
    expect([slotName("u3", "primary"), slotName("u3", "shift"), slotName("u6", "alpha")]).toEqual(["U3", "U3 ⇧", "U6 α"]);
  });
});

describe("Your keys is one window (R849)", () => {
  const sin = { label: "sin", action: { insert: "\\sin\\left(#0\\right)" } };
  const ncr = { label: "nCr", action: { insert: "\\operatorname{nCr}\\left(#0\\right)" } };
  const home = { label: "Home", action: { special: "home" } };
  /** Settings' row opened as the sheet does: the level over a one-row list. */
  const open = (userKeys: UserKeys, extra: Partial<SettingsEnv> = {}) => {
    const s = new Sheet("settings", "Settings", () => [yourKeysSection({ userKeys, ...extra })], { remember: false });
    s.activate(0);
    return s;
  };
  const ids = (s: Sheet) => s.level.items.map((x) => x.id);

  it("the items for U1 set and U4 empty: six cells in the keypad's order, U1 picked, its two rows, then what is under them", () => {
    const userKeys = new UserKeys(fakeKv());
    userKeys.set("u1", "primary", sin);
    userKeys.set("u1", "shift", ncr);
    const s = open(userKeys);
    expect(ids(s)).toEqual(["view", "key:u1", "key:u2", "key:u3", "key:u4", "key:u5", "key:u6", "u1:primary", "u1:shift", "u1:clear", "units", "alphalayer", "reset"]);
    const cell = (id: string) => byId(s.level.items, id) as MenuItem;
    expect(cell("key:u1").label).toBe("sin");
    expect(cell("key:u1").keyCell).toMatchObject({ set: true, picked: true, shift: "nCr", spoken: "U1, sin, Shift nCr" });
    expect(cell("key:u4").label).toBe("+");
    expect(cell("key:u4").keyCell).toMatchObject({ set: false, picked: false, spoken: "U4, empty" });
    expect(byId(s.level.items, "u1:primary")?.value).toBe("sin");
    expect(s.level.rows.filter((r) => r.n !== undefined).map((r) => [r.n, r.item.id])).toEqual([[1, "key:u1"], [2, "key:u2"], [3, "key:u3"], [4, "key:u4"], [5, "key:u5"], [6, "key:u6"]]); // a digit picks a key
  });

  it("a tap, a digit or the real key picks another key and refills the rows; the window stays and ▲ ▼ skip the cells", () => {
    const userKeys = new UserKeys(fakeKv());
    userKeys.set("u3", "shift", ncr);
    const s = open(userKeys);
    expect(s.activate(3)).toEqual({ kind: "stay" }); // tap U3 (after the switch row)
    expect(s.depth).toBe(2);
    expect(byId(s.level.items, "key:u3")?.keyCell?.picked).toBe(true);
    expect(byId(s.level.items, "key:u1")?.keyCell?.picked).toBe(false);
    expect(byId(s.level.items, "u3:shift")?.value).toBe("nCr");
    expect(s.level.current?.id).toBe("u3:primary");
    expect(s.pickNumber(5)).toEqual({ kind: "stay" }); // the digit 5
    expect(byId(s.level.items, "key:u5")?.keyCell?.picked).toBe(true);
    expect(byId(s.level.items, "u5:primary")).toBeDefined();
    expect(byId(s.level.items, "u3:primary")).toBeUndefined();
    expect(s.pickNumber(7)).toEqual({ kind: "stay" }); // there is no seventh key
    expect(s.takes({ id: "u2", user: true } as never, "primary")).toBe(true);
    expect(s.goKey("u2", "shift")).toBe(true); // the real key, with Shift: U2 picked, on its Shift row
    expect(byId(s.level.items, "key:u2")?.keyCell?.picked).toBe(true);
    expect(s.level.current?.id).toBe("u2:shift");
    s.level.move(1); // ▼ walks the rows under the grid, past none of the cells
    expect(s.level.current?.id).toBe("units");
    s.level.move(-1);
    s.level.move(-1);
    expect(s.level.current?.id).toBe("u2:primary");
    expect(s.left()).toBe(false); // ◀ goes back
    expect(s.goKey("sin", "primary")).toBe(false);
  });

  it("the Alpha switch adds the Alpha row and the cell's Alpha legend; it is the key's name too", () => {
    const userKeys = new UserKeys(fakeKv());
    userKeys.set("u1", "primary", sin);
    userKeys.set("u1", "alpha", { label: "x₀", action: { type: "x0" } });
    const s = open(userKeys);
    expect(byId(s.level.items, "key:u1")?.keyCell?.alpha).toBeUndefined();
    expect(byId(s.level.items, "u1:alpha")).toBeUndefined();
    userKeys.setAlphaLayer(true);
    expect(byId(s.level.items, "key:u1")?.keyCell).toMatchObject({ alpha: "x₀", spoken: "U1, sin, Alpha x₀" });
    expect(byId(s.level.items, "u1:alpha")?.label).toBe("Alpha α");
  });

  it("Clear is on a key that holds something (its Alpha slot too), asks once with what goes, and empties every slot of that key only", () => {
    const userKeys = new UserKeys(fakeKv());
    const s = open(userKeys);
    expect(byId(s.level.items, "u1:clear")).toBeUndefined(); // an empty key
    userKeys.set("u1", "alpha", ncr); // the switch is off: the Alpha slot still counts
    userKeys.set("u2", "primary", home);
    expect(byId(s.level.items, "u1:clear")?.label).toBe("Clear U1");
    userKeys.set("u1", "primary", sin);
    const at = s.level.items.findIndex((x) => x.id === "u1:clear");
    expect(byId(s.level.items, "u1:clear")?.confirm).toMatchObject({ label: "Clear U1: sin, nCr?" });
    expect(s.activate(at)).toEqual({ kind: "stay" });
    expect(s.armed).toBe("u1:clear");
    expect(userKeys.labelOf("u1", "primary")).toBe("sin");
    expect(s.activate(at)).toEqual({ kind: "stay" });
    expect([userKeys.labelOf("u1", "primary"), userKeys.labelOf("u1", "shift"), userKeys.labelOf("u1", "alpha")]).toEqual([undefined, undefined, undefined]);
    expect(userKeys.labelOf("u2", "primary")).toBe("Home"); // another key is not touched
    expect(byId(s.level.items, "u1:clear")).toBeUndefined();
    expect(byId(s.level.items, "key:u1")?.label).toBe("+");
    expect(byId(s.level.items, "u1:primary")?.value).toBe("Empty");
  });

  it("reset(id) clears the Alpha slot too, and no other key's", () => {
    const userKeys = new UserKeys(fakeKv());
    userKeys.setAlphaLayer(true);
    userKeys.set("u3", "alpha", ncr);
    userKeys.set("u4", "alpha", ncr);
    userKeys.reset("u3");
    expect(userKeys.slots("u3")).toEqual({});
    expect(userKeys.labelOf("u3", "alpha")).toBeUndefined();
    expect(userKeys.labelOf("u4", "alpha")).toBe("nCr");
  });

  it("the bar's slot 2 is the first cell where the app gives it; a tap opens its sheet, and a pick sets the slot and returns to the window", async () => {
    const userKeys = new UserKeys(fakeKv());
    let slot = "cas";
    const shell = { sheet: null as Sheet | null, barSlot: () => slot, setBarSlot: (p: string) => void (slot = p) };
    const s = new Sheet("settings", "Settings", () => [yourKeysSection({ userKeys, shell: shell as never })], { remember: false });
    shell.sheet = s;
    s.activate(0);
    expect(ids(s).slice(0, 3)).toEqual(["view", "slot2", "key:u1"]);
    expect(byId(s.level.items, "slot2")).toMatchObject({ label: "Slot 2", value: "CAS", wide: true });
    expect(s.level.rows.find((r) => r.n === 1)?.item.id).toBe("key:u1"); // (the digits stay U1–U6)
    expect(s.activate(1)).toEqual({ kind: "stay" });
    await vi.waitFor(() => expect(shell.sheet).not.toBe(s));
    const slots = shell.sheet as Sheet;
    expect(slots).not.toBe(s);
    expect(slots.depth).toBe(2); // ‹ is drawn: Back returns
    const solve = slots.level.items.findIndex((x) => x.id === "solve");
    const picked = slots.activate(solve);
    expect(picked.kind).toBe("run");
    if (picked.kind === "run") picked.item.run?.();
    expect(slot).toBe("solve");
    expect(shell.sheet).toBe(s); // Settings is still open
    expect(byId(s.level.items, "slot2")?.value).toBe("Solve");
  });
});
