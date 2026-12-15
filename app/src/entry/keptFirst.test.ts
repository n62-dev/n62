// SPDX-License-Identifier: GPL-3.0-or-later
// R339: a line kept from before a kill (R34) goes on the field before the keys pressed while the app starts, also when
// the store's read of it is slow (under load it outlasted the field's 1 s wait, and `+ 3 Enter` ran on an empty line).
// The real route.press and EntryController, a stub context, a fake store and fake timers; the field is a fake that
// appends what it is given.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ActionBody } from "../keyboard/keyboard.ts";
import type { ChipTable } from "../input/chips.ts";

/** The fake field: its value is the text of every action and insert, in the order they reach it. */
class FakeField {
  value = "";
  insert(latex: string): void {
    this.value += latex;
  }
  focus(): void {}
  executeCommand(): void {}
  addEventListener(): void {}
}
/** MathLive's load: at once unless a test holds it back. */
let mathlive: Promise<{ MathfieldElement: unknown }> = Promise.resolve({ MathfieldElement: FakeField });
vi.mock("../render/mathlive.svelte.ts", () => ({ mathlive: { load: () => mathlive } }));
vi.mock("./field.ts", () => ({
  makeField: async () => new FakeField(),
  runOnField: (mf: FakeField, a: ActionBody) => void (mf.value += a.kind === "type" ? a.text : a.kind === "insert" ? a.latex : `<${a.kind}>`),
  SelectChain: class {
    end(): void {}
    step(): boolean {
      return false;
    }
  },
  Grown: class {
    clear(): void {}
    add(): void {}
  },
  putText: (c: { field: FakeField }, shown: string) => c.field.insert(shown),
}));
vi.mock("./hwkeys.ts", () => ({ hardwareKey: () => false }));
vi.mock("./namemarks.ts", () => ({ NameMarks: class { setNames(): void {} } }));
vi.mock("../units/kept.ts", () => ({ dropLeft: () => {}, clearLeft: () => {}, lineEdited: () => {} }));

const { EntryController } = await import("./controller.ts");
const route = await import("../keyboard/route.ts");
const { keyboard } = await import("../keyboard/keyboard.ts");
const { KEPT_WAIT_MS } = await import("./fieldUp.ts"); // (loaded here first, so load()'s import of it is settled by the fake timers' flushes)

type Line = { latex: string; chips: ChipTable } | undefined;
/** The store's read of the kept line: answers `line` after `ms`, or never (`ms` undefined). */
const store = (line: Line, ms?: number): Promise<Line> => new Promise((r) => ms !== undefined && setTimeout(r, ms, line));
const five: Line = { latex: "5", chips: {} };

function ctx() {
  const entry = new EntryController();
  const session = {
    shift: false,
    alpha: false,
    shiftLock: false,
    settings: { entry: "textbook" },
    items: [{ id: 1, status: "done", latex: "7" }], // a stored result: an empty line's + would start with Ans
    taps: { tap() {} },
    toggleShift() {
      this.shift = !this.shift;
    },
    clearModifiers() {
      this.shift = false;
    },
    hasResult: () => true,
    undoRemoved: () => false,
    formKey: async () => true,
  };
  const shell = { app: null, sheet: null, sheetPending: null, loading: null, prompt: null, opening: Promise.resolve(), showsEntry: true };
  /** The line each Enter sent. */
  const sent: string[] = [];
  const c = { session, shell, entry, picked: null, sheetLoad: null, waiting: [], casKeys: false, enter: () => void sent.push(entry.value), insertResult() {}, recallRow() {}, goTo() {}, clearKey() {}, openSettings() {}, openMode() {}, openTemplates() {}, openShiftPalette() {}, openFind() {}, openNames() {}, openHelp() {}, openMatrix() {}, openStore() {}, withClip() {}, loadClip() {}, dead() {}, unfold: () => false };
  const press = (...ids: string[]): void => {
    for (const id of ids) {
      const key = keyboard.byId.get(id);
      if (!key) throw new Error(`no key ${id}`);
      route.press(c as never, key);
    }
  };
  return { entry, press, sent };
}
/** Fake time moves on by `ms`, the promises that come due on the way settling. */
const after = async (ms: number): Promise<void> => void (await vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  mathlive = Promise.resolve({ MathfieldElement: FakeField });
});
afterEach(() => void vi.useRealTimers());

describe("keys queued before the field go after the kept line, however slow its read (R339)", () => {
  test("the read answers 5 after 1.5 s, + 3 Enter queued at 0.1 s: Enter sends 5+3", async () => {
    const { entry, press, sent } = ctx();
    void entry.load(store(five, 1500));
    await after(100);
    press("add", "d3", "enter");
    await after(1300); // 1.4 s: past the 1 s cap, the read not in yet: the field waits for it
    expect(entry.field).toBeUndefined();
    await after(200);
    await entry.ready;
    await after(0);
    expect(sent).toEqual(["5+3"]);
  });
  test("the read answers 5 at 0.2 s, + 3 Enter queued at 0.1 s: Enter sends 5+3", async () => {
    const { entry, press, sent } = ctx();
    void entry.load(store(five, 200));
    await after(100);
    press("add", "d3", "enter");
    await after(200);
    await entry.ready;
    await after(0);
    expect(sent).toEqual(["5+3"]);
  });
  test("the read answers 5 after 1.5 s, Enter alone at 0.1 s (it waits in route's queue, not the entry's): Enter sends 5", async () => {
    const { entry, press, sent } = ctx();
    void entry.load(store(five, 1500));
    await after(100);
    press("enter");
    await after(1300); // 1.4 s: past the 1 s cap, the read not in yet: the field waits for it
    expect(entry.field).toBeUndefined();
    await after(200);
    await entry.ready;
    await after(0);
    expect(sent).toEqual(["5"]);
  });
  test("MathLive slow, the 1 s cap passed with no key, + 3 at 1.2 s, the read at 1.5 s: the line is 5+3", async () => {
    let release = (): void => {};
    mathlive = new Promise((r) => (release = () => r({ MathfieldElement: FakeField })));
    const { entry, press } = ctx();
    void entry.load(store(five, 1500));
    await after(1200);
    press("add", "d3");
    await after(800);
    release();
    await entry.ready;
    expect(entry.value).toBe("5+3");
  });
  test(`a store that never answers, + 3 queued: the field is up at the longer cap (${KEPT_WAIT_MS} ms), the keys on an empty line`, async () => {
    const { entry, press } = ctx();
    void entry.load(store(five));
    await after(100);
    press("add", "d3");
    await after(KEPT_WAIT_MS - 200);
    expect(entry.field).toBeUndefined();
    await after(200);
    await entry.ready;
    expect(entry.value).toBe("+3");
  });
});

describe("controls", () => {
  test("a store that never answers and no key: the field is up after the 1 s cap, the line empty and still stored", async () => {
    const { entry } = ctx();
    void entry.load(store(five));
    await after(900);
    expect(entry.field).toBeUndefined();
    await after(200);
    await entry.ready;
    expect(entry.value).toBe("");
    expect(entry.settled).toBe(false); // a hide leaves the stored line alone (main.ts flush)
  });
  test("a read that fails, + 3 queued: the field does not wait for it, the keys on an empty line", async () => {
    const { entry, press } = ctx();
    void entry.load(Promise.reject(new Error("store")));
    press("add", "d3");
    await after(0);
    await entry.ready;
    expect(entry.value).toBe("+3");
    expect(entry.empty).toBe(false);
  });
  test("a kept line and no key: it is on the field", async () => {
    const { entry } = ctx();
    void entry.load(store(five, 200));
    await after(200);
    await entry.ready;
    expect(entry.value).toBe("5");
    expect(entry.settled).toBe(true);
  });
  test("a line set before the slow read lands: the kept line is not adopted", async () => {
    const { entry, press } = ctx();
    void entry.load(store(five, 1500));
    await after(100);
    entry.set("9");
    press("d1");
    await after(1500);
    await entry.ready;
    expect(entry.value).toBe("91");
  });
  test("a line cleared before the read lands: the kept line is not adopted", async () => {
    const { entry } = ctx();
    void entry.load(store(five, 500));
    await after(100);
    entry.clear();
    await after(500);
    await entry.ready;
    expect(entry.value).toBe("");
  });
});
