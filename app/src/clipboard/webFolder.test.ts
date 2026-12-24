// SPDX-License-Identifier: GPL-3.0-or-later
// A231: the sync folder's port for a desktop browser (clipboard/webFolder.ts), reached as the app reaches it, through
// clipboard/folder.ts: not native, a `showDirectoryPicker` in the page, the store a map that outlives a "reload" (the
// modules loaded again). The folder is an in-memory FileSystemDirectoryHandle with the spec's methods only; a writable
// works on a swap copy that close() puts in place, as Chromium's does.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ data: new Map<string, unknown>(), hold: undefined as ((key: string) => Promise<void> | undefined) | undefined }));
vi.mock("../state/storage.ts", async (orig) => ({
  ...(await orig<typeof import("../state/storage.ts")>()),
  idbKv: {
    get: async (key: string) => {
      await store.hold?.(key);
      return store.data.get(key);
    },
    set: async (key: string, value: unknown) => void store.data.set(key, value),
  },
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false },
  registerPlugin: () => ({}),
}));

const enc = new TextEncoder();
const err = (name: string): DOMException => new DOMException(name, name);
type State = "granted" | "prompt" | "denied";

class FakeFile {
  readonly kind = "file";
  bytes = new Uint8Array();
  modified = 1_700_000_000_000;
  aborted = 0;
  constructor(
    readonly name: string,
    private readonly dir: FakeDir,
  ) {}
  async getFile(): Promise<File> {
    this.dir.check();
    return new File([this.bytes.slice()], this.name, { lastModified: this.modified });
  }
  async createWritable(o?: { keepExistingData?: boolean }) {
    this.dir.check();
    let swap = o?.keepExistingData ? this.bytes.slice() : new Uint8Array();
    let at = 0;
    return {
      write: async (text: string) => {
        const all = enc.encode(text);
        const bytes = this.dir.failWrite ? all.slice(0, Math.floor(all.length / 2)) : all;
        const next = new Uint8Array(Math.max(swap.length, at + bytes.length));
        next.set(swap);
        next.set(bytes, at);
        swap = next;
        at += bytes.length;
        if (this.dir.failWrite) throw err("QuotaExceededError");
      },
      seek: async (to: number) => void (at = to),
      close: async () => {
        if (this.dir.failClose) throw err("UnknownError");
        await this.dir.holdClose?.(this.name);
        this.bytes = swap;
      },
      abort: async () => void this.aborted++,
    };
  }
}

class FakeDir {
  readonly kind = "directory";
  entries = new Map<string, FakeFile | FakeDir>();
  state: State = "granted";
  /** what requestPermission turns the state into */
  onRequest: State = "granted";
  requests = 0;
  gone = false;
  failWrite = false;
  failClose = false;
  /** Awaited by a writable's close: a test holds an append in flight with it. */
  holdClose: ((name: string) => Promise<void> | undefined) | undefined;
  /** The directory this is a handle of: two handles of one directory are two objects. */
  id: object = {};
  constructor(readonly name: string) {}
  async isSameEntry(other: FakeDir): Promise<boolean> {
    return other.id === this.id;
  }
  check(): void {
    if (this.gone) throw err("NotFoundError");
    if (this.state !== "granted") throw err("NotAllowedError");
  }
  async queryPermission(): Promise<State> {
    return this.state;
  }
  async requestPermission(): Promise<State> {
    this.requests++;
    return (this.state = this.onRequest);
  }
  async getFileHandle(name: string, o?: { create?: boolean }): Promise<FakeFile> {
    this.check();
    let e = this.entries.get(name);
    if (e === undefined) {
      if (!o?.create) throw err("NotFoundError");
      this.entries.set(name, (e = new FakeFile(name, this)));
    }
    if (e.kind !== "file") throw err("TypeMismatchError");
    return e;
  }
  async removeEntry(name: string): Promise<void> {
    this.check();
    if (!this.entries.delete(name)) throw err("NotFoundError");
  }
  async *values(): AsyncGenerator<FakeFile | FakeDir> {
    this.check();
    yield* this.entries.values();
  }
  put(name: string, text: string): FakeFile {
    const f = new FakeFile(name, this);
    f.bytes = enc.encode(text);
    this.entries.set(name, f);
    return f;
  }
  text(name: string): string | undefined {
    const e = this.entries.get(name);
    return e?.kind === "file" ? new TextDecoder().decode(e.bytes) : undefined;
  }
}

let dir: FakeDir;
let picker: ReturnType<typeof vi.fn>;
let f: typeof import("./folder.ts");

/** A new page: the modules loaded again, the store as it was. */
async function reload(): Promise<void> {
  vi.resetModules();
  f = await import("./folder.ts");
}

beforeEach(async () => {
  store.data.clear();
  store.hold = undefined;
  dir = new FakeDir("Syncthing");
  picker = vi.fn(async () => dir);
  vi.stubGlobal("showDirectoryPicker", picker);
  await reload();
});
afterEach(() => vi.unstubAllGlobals());

const picked = async (): Promise<void> => {
  expect(await f.pickFolder()).toEqual({ name: "Syncthing" });
};

describe("pickFolder and folderName", () => {
  it("keeps the handle under folder.web, and folderName gives its name after a reload", async () => {
    expect(await f.folderName()).toBe("unavailable");
    await picked();
    expect(store.data.get("folder.web")).toBe(dir);
    expect(await f.folderName()).toEqual({ name: "Syncthing" });
    await reload();
    expect(await f.folderName()).toEqual({ name: "Syncthing" });
    expect(picker).toHaveBeenCalledTimes(1);
  });
  it("asks the picker for a folder it may write", async () => {
    await picked();
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({ mode: "readwrite" }));
  });
  it("a closed picker is cancelled and keeps nothing; a picker that throws otherwise is unavailable", async () => {
    picker.mockRejectedValueOnce(err("AbortError"));
    expect(await f.pickFolder()).toBe("cancelled");
    picker.mockRejectedValueOnce(err("SecurityError"));
    expect(await f.pickFolder()).toBe("unavailable");
    expect(store.data.get("folder.web") ?? null).toBeNull();
  });
  it("forgetFolder drops the handle, over a reload too", async () => {
    await picked();
    await f.forgetFolder();
    expect(await f.folderName()).toBe("unavailable");
    await reload();
    expect(await f.folderName()).toBe("unavailable");
  });
  it("a kept folder that is gone is unavailable", async () => {
    await picked();
    dir.gone = true;
    expect(await f.folderName()).toBe("unavailable");
  });
  it("a browser without showDirectoryPicker (Safari, Firefox) is unavailable, a kept handle or not", async () => {
    await picked();
    vi.stubGlobal("showDirectoryPicker", undefined);
    await reload();
    expect(await f.folderName()).toBe("unavailable");
    expect(await f.pickFolder()).toBe("unavailable");
  });
});

describe("folderWrite", () => {
  beforeEach(picked);
  it("creates a file, and replaces it whole with a shorter text", async () => {
    expect(await f.folderWrite("n62-a.json", "a longer text")).toBe("written");
    expect(await f.folderWrite("n62-a.json", "short")).toBe("written");
    expect(dir.text("n62-a.json")).toBe("short");
  });
  it("a write that throws before close leaves the old text and aborts the writable", async () => {
    const file = dir.put("n62-a.json", "the old text");
    dir.failWrite = true;
    expect(await f.folderWrite("n62-a.json", "the new text, cut")).toBe("failed");
    expect(dir.text("n62-a.json")).toBe("the old text");
    expect(file.aborted).toBe(1);
  });
  it("a close that throws leaves the old text", async () => {
    dir.put("n62-a.json", "the old text");
    dir.failClose = true;
    expect(await f.folderWrite("n62-a.json", "new")).toBe("failed");
    expect(dir.text("n62-a.json")).toBe("the old text");
  });
  it("a failed write of a new file leaves no empty file under the name", async () => {
    dir.failWrite = true;
    expect(await f.folderWrite("n62-new.json", "text")).toBe("failed");
    expect(dir.entries.has("n62-new.json")).toBe(false);
  });
  it("a name over 246 bytes fails, as on Android", async () => {
    expect(await f.folderWrite("a".repeat(246), "x")).toBe("written");
    expect(await f.folderWrite("a".repeat(247), "x")).toBe("failed");
  });
  it("a sub-folder of that name fails and is left alone", async () => {
    const sub = new FakeDir("sub");
    dir.entries.set("sub", sub);
    expect(await f.folderWrite("sub", "x")).toBe("failed");
    expect(dir.entries.get("sub")).toBe(sub);
  });
});

describe("folderAppend and appendChecked", () => {
  beforeEach(picked);
  it("reports the sizes before and after, in bytes, and keeps the earlier text", async () => {
    expect(await f.folderAppend("r.jsonl", "π\n")).toEqual({ result: "appended", before: 0, after: 3 });
    expect(await f.folderAppend("r.jsonl", "two\n")).toEqual({ result: "appended", before: 3, after: 7 });
    expect(dir.text("r.jsonl")).toBe("π\ntwo\n");
  });
  it("an append that throws leaves the old text and aborts the writable; a new file is not left empty", async () => {
    const file = dir.put("r.jsonl", "one\n");
    dir.failWrite = true;
    expect(await f.folderAppend("r.jsonl", "two\n")).toBe("failed");
    expect(dir.text("r.jsonl")).toBe("one\n");
    expect(file.aborted).toBe(1);
    expect(await f.folderAppend("new.jsonl", "two\n")).toBe("failed");
    expect(dir.entries.has("new.jsonl")).toBe(false);
  });
  it("two appends at once both land", async () => {
    dir.put("r.jsonl", "");
    await Promise.all([f.folderAppend("r.jsonl", "one\n"), f.folderAppend("r.jsonl", "two\n")]);
    expect(dir.text("r.jsonl")?.split("\n").sort()).toEqual(["", "one", "two"]);
  });
  it("appendChecked confirms by the sizes, without reading the text back", async () => {
    const file = dir.put("r.jsonl", "one\n");
    const reads = vi.spyOn(file, "getFile");
    expect(await f.appendChecked("r.jsonl", "two\n")).toBe("appended");
    expect(dir.text("r.jsonl")).toBe("one\ntwo\n");
    // the tail's look at the last byte, the size before and the size after
    expect(reads).toHaveBeenCalledTimes(3);
  });
  it("appendChecked puts a newline after a torn line first", async () => {
    dir.put("r.jsonl", "one\ntw");
    expect(await f.appendChecked("r.jsonl", "three\n")).toBe("appended");
    expect(dir.text("r.jsonl")).toBe("one\ntw\nthree\n");
  });
  it("appendChecked on a close that throws is cantAppend", async () => {
    dir.put("r.jsonl", "one\n");
    dir.failClose = true;
    expect(await f.appendChecked("r.jsonl", "two\n")).toBe("cantAppend");
    expect(dir.text("r.jsonl")).toBe("one\n");
  });
});

// N62FilesPlugin's answers: tail is the last n bytes (the whole file when shorter, a cut character U+FFFD), read the
// whole text as stored (Java's UTF-8 keeps a BOM) up to READ_MAX, list the files only, without staged names.
describe("folderTail, folderRead and folderList", () => {
  beforeEach(picked);
  it("tail: the last n bytes, a cut character as U+FFFD, the whole file when shorter, missing", async () => {
    dir.put("t.txt", "aπb");
    expect(await f.folderTail("t.txt", 1)).toEqual({ text: "b" });
    expect(await f.folderTail("t.txt", 2)).toEqual({ text: "�b" });
    expect(await f.folderTail("t.txt", 3)).toEqual({ text: "πb" });
    expect(await f.folderTail("t.txt", 99)).toEqual({ text: "aπb" });
    expect(await f.folderTail("none.txt", 4)).toBe("missing");
    expect(await f.folderTail("t.txt", 0)).toBe("failed");
  });
  it("read: the text as stored, a BOM kept, an empty file, missing, a sub-folder's name missing", async () => {
    dir.put("t.txt", "﻿π = 3\n");
    dir.put("e.txt", "");
    dir.entries.set("sub", new FakeDir("sub"));
    expect(await f.folderRead("t.txt")).toEqual({ text: "﻿π = 3\n" });
    expect(await f.folderRead("e.txt")).toEqual({ text: "" });
    expect(await f.folderRead("none.txt")).toBe("missing");
    expect(await f.folderRead("sub")).toBe("missing");
  });
  it("read: a file over 9 MiB fails", async () => {
    dir.put("big.json", "").bytes = new Uint8Array(9 * 1024 * 1024 + 1);
    expect(await f.folderRead("big.json")).toBe("failed");
  });
  it("list: name, bytes and ms of each file; no sub-folders, no staged names, no swap files", async () => {
    dir.put("a.json", "π");
    dir.put("b.py", "abc").modified = 1_800_000_000_000;
    dir.put(".n62-new~a.json", "x");
    dir.put(".n62-old~a.json", "x");
    dir.put("b.py.crswap", "x");
    dir.entries.set("sub", new FakeDir("sub"));
    expect(await f.folderList()).toEqual([
      { name: "a.json", size: 2, modified: 1_700_000_000_000 },
      { name: "b.py", size: 3, modified: 1_800_000_000_000 },
    ]);
  });
  it("list: a folder that is gone is unavailable", async () => {
    dir.gone = true;
    expect(await f.folderList()).toBe("unavailable");
  });
});

// As N62FilesPlugin: a folder removed after the pick is "unavailable", never a missing file or a failed write.
describe("a kept folder that was removed", () => {
  beforeEach(async () => {
    await picked();
    dir.put("r.jsonl", "one\n");
    dir.gone = true;
  });
  it.each([
    ["read", () => f.folderRead("r.jsonl")],
    ["read of a new name", () => f.folderRead("none.txt")],
    ["tail", () => f.folderTail("r.jsonl", 1)],
    ["write", () => f.folderWrite("r.jsonl", "x")],
    ["write of a new name", () => f.folderWrite("n62-new.json", "x")],
    ["append", () => f.folderAppend("r.jsonl", "x")],
    ["appendChecked", () => f.appendChecked("r.jsonl", "x")],
  ])("%s answers unavailable", async (_, call) => {
    expect(await call()).toBe("unavailable");
  });
});

// The installed web app and a browser tab are two pages on one folder: each has its own port, both share the origin's locks.
describe("two pages on one folder", () => {
  beforeEach(async () => {
    await picked();
    let chain: Promise<unknown> = Promise.resolve();
    const locks = {
      request: <T>(_name: string, run: () => Promise<T>): Promise<T> => {
        const r = chain.then(run);
        chain = r.catch(() => {});
        return r;
      },
    };
    vi.stubGlobal("navigator", { locks });
  });
  it("two appends at once, one from each, both land", async () => {
    const { webFolder } = await import("./webFolder.ts");
    const [a, b] = [webFolder(), webFolder()];
    dir.put("r.jsonl", "x".repeat(99) + "\n");
    const got = await Promise.all([a.append({ name: "r.jsonl", text: "one\n" }), b.append({ name: "r.jsonl", text: "two\n" })]);
    expect(got).toEqual([
      { result: "appended", before: 100, after: 104 },
      { result: "appended", before: 104, after: 108 },
    ]);
    expect(dir.text("r.jsonl")?.slice(100)).toBe("one\ntwo\n");
  });
});

describe("the sync hook in the browser", { timeout: 30_000 }, () => {
  let session: import("../state/session.svelte.ts").Session;
  let hide: () => Promise<void>;
  let shell: Parameters<typeof import("../sync/hook.ts").start>[1];
  const rows = (): string => [...dir.entries.keys()].filter((n) => n.endsWith(".jsonl")).map((n) => dir.text(n)).join("");
  /** The lazy chunks asked for so far, and a moment for what follows them. A positive outcome is waited for itself
   *  (`eventually`): how long a chunk takes to load depends on the machine's load. */
  const settle = async (): Promise<void> => {
    await vi.dynamicImportSettled();
    await new Promise((r) => setTimeout(r, 100));
  };
  const eventually = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 15_000 });
  /** A page on the kept folder, its hook started as main.ts starts it, with the hook's own ports. */
  async function page(writer: boolean, chunkMs = 0): Promise<void> {
    await reload();
    if (chunkMs > 0)
      vi.doMock("../sync/feed.ts", async (orig) => {
        await new Promise((r) => setTimeout(r, chunkMs));
        return orig();
      });
    const w = await import("../state/writer.ts");
    w.claimWriter(() => {}, { request: async (_n, _o, cb) => void (writer ? cb({}) : cb(null)) });
    const { FakeCalc } = await import("../calc/fake.ts");
    const { fakeKv } = await import("../state/fakeKv.ts");
    const { Session } = await import("../state/session.svelte.ts");
    session = new Session(new FakeCalc(), fakeKv());
    await session.restoreHistory();
    let onHide: (() => void) | undefined;
    const doc = { hidden: false, addEventListener: (_: string, run: () => void) => void (onHide = run) } as unknown as Document;
    shell = { calc: new FakeCalc(), showMenu: () => {}, clip: { say: () => {} } } as unknown as typeof shell;
    (await import("../sync/hook.ts")).start(session, shell, doc, false);
    hide = async () => {
      (doc as { hidden: boolean }).hidden = true;
      onHide?.();
      await settle();
    };
  }
  beforeEach(async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    await picked();
    store.data.set("sync", { device: "Windows-0a3f" });
  });

  // a loaded machine: the feed's chunk takes longer to load than any fixed wait
  afterEach(() => vi.doUnmock("../sync/feed.ts"));

  it.each([0, 1500])("the writer tab: a finished row is in the file after a hide (chunk after %i ms)", async (chunkMs) => {
    await page(true, chunkMs);
    await session.submit("1+2");
    await settle();
    await hide();
    await eventually(() => expect(rows()).toContain('"input":"1+2"'));
  });

  it("a tab without n62-writer: no look, no feed, no leave: nothing is read, queued or written", async () => {
    const stored = { next: 1, lines: [{ seq: 0, file: "n62-Windows-0a3f-2026-12-16.jsonl", text: "the writer's line\n" }], gaps: {}, dropped: 0 };
    store.data.set("sync.queue", stored);
    dir.put("n62-Other-77aa-backup.json", "{}");
    const lists = vi.spyOn(dir, "values");
    await page(false);
    await session.submit("1+2");
    await settle();
    await hide();
    expect(session.home[0]?.status).toBe("done");
    expect([...dir.entries.keys()]).toEqual(["n62-Other-77aa-backup.json"]);
    expect(store.data.get("sync.queue")).toEqual(stored);
    expect(lists).not.toHaveBeenCalled();
  });

  it.each([0, 1500])("a row finished while the permission is prompt is queued, and the re-grant tap writes it (chunk after %i ms)", async (chunkMs) => {
    dir.state = "prompt";
    await page(true, chunkMs);
    await session.submit("1+2");
    await settle();
    await hide();
    await eventually(() => expect(JSON.stringify(store.data.get("sync.queue") ?? null)).toContain('1+2'));
    expect(rows()).toBe("");
    expect(dir.requests).toBe(0);
    const { syncJob } = await import("../sync/live.ts");
    await syncJob("pick", session, shell);
    expect(dir.requests).toBe(1);
    await eventually(() => expect(rows()).toContain('"input":"1+2"'));
  });

  // A231f1: the queue's lines are for the folder they were calculated under (A, `dir`); B is another one.
  describe("another folder after A", () => {
    let b: FakeDir;
    const textIn = (d: FakeDir, ext: string): string => [...d.entries.keys()].filter((n) => n.endsWith(ext)).map((n) => d.text(n)).join("");
    const queued = (): string => JSON.stringify(store.data.get("sync.queue") ?? null);
    const job = async (j: "pick" | "stop"): Promise<void> => void (await (await import("../sync/live.ts")).syncJob(j, session, shell));
    const calc = async (input: string): Promise<void> => {
      await session.submit(input);
      await settle();
      await hide();
    };
    /** A row finished now is in B, after its file's first line, and nothing of A's row is, in either file or the queue. */
    const onlyNew = async (): Promise<void> => {
      await calc("5*6");
      await eventually(() => {
        expect(textIn(b, ".jsonl")).toContain('"input":"5*6"');
        expect(textIn(b, ".py")).toContain("5");
      });
      expect(textIn(b, ".jsonl")).not.toContain("1+2");
      expect(textIn(b, ".jsonl").trim().split("\n")).toHaveLength(1);
      expect(textIn(b, ".py").match(/^# %%/gm)).toHaveLength(1);
      expect(textIn(b, ".py").startsWith("# %%")).toBe(false); // the process's first line: not a later cell of A's file
      expect(queued()).not.toContain("1+2");
    };
    beforeEach(() => {
      b = new FakeDir("Other");
    });

    it.each(["a refused re-grant", "a denied permission"])("rows queued for A, then B picked after %s: B gets none of them", async (how) => {
      dir.state = how === "a denied permission" ? "denied" : "prompt";
      dir.onRequest = "prompt";
      await page(true);
      await calc("1+2");
      await eventually(() => expect(queued()).toContain("1+2"));
      if (how === "a refused re-grant") {
        await job("pick");
        expect(dir.requests).toBe(1);
        expect(queued()).toContain("1+2"); // a refusal is no other folder: the lines wait on
      }
      picker.mockResolvedValue(b);
      await job("pick");
      expect(store.data.get("folder.web")).toBe(b);
      expect(queued()).not.toContain("1+2");
      await hide();
      expect(textIn(b, ".jsonl")).toBe("");
      await onlyNew();
    });

    it("rows queued for A, Stop syncing, then B picked: B gets none of them", async () => {
      dir.state = "prompt";
      await page(true);
      await calc("1+2");
      await eventually(() => expect(queued()).toContain("1+2"));
      await job("stop");
      expect(queued()).not.toContain("1+2");
      picker.mockResolvedValue(b);
      await job("pick");
      await hide();
      expect(textIn(b, ".jsonl")).toBe("");
      await onlyNew();
    });

    it("gap counts of A's dropped lines go with them", async () => {
      dir.state = "denied";
      store.data.set("sync.queue", { next: 0, lines: [], gaps: { "n62-Windows-0a3f-2026-12-16.jsonl": 3 }, dropped: 3 });
      await page(true);
      await settle();
      picker.mockResolvedValue(b);
      await job("pick");
      await hide();
      expect((store.data.get("sync.queue") as { gaps: unknown }).gaps).toEqual({});
      expect(b.entries.has("n62-Windows-0a3f-2026-12-16.jsonl")).toBe(false);
    });

    it("a row still on its way to the queue when B is picked reaches neither the queue nor B", async () => {
      dir.state = "denied";
      await page(true);
      await settle();
      let asked = false;
      let release = (): void => {};
      const gate = new Promise<void>((r) => (release = r));
      store.hold = (key) => {
        if (key !== "sync" || asked) return undefined; // the first read: the device name of the row's files
        asked = true;
        return gate;
      };
      await session.submit("1+2");
      await eventually(() => expect(asked).toBe(true));
      picker.mockResolvedValue(b);
      await job("pick");
      release();
      await settle();
      await hide();
      expect(queued()).not.toContain("1+2");
      expect(textIn(b, ".jsonl")).toBe("");
      await onlyNew();
    });

    it("a row finished before B was picked, its feed still loading, does not reach B", async () => {
      dir.state = "denied";
      await page(true, 1500);
      await session.submit("1+2");
      picker.mockResolvedValue(b);
      await job("pick");
      await settle();
      await hide();
      expect(queued()).not.toContain("1+2");
      expect(textIn(b, ".jsonl")).toBe("");
      await onlyNew();
    });

    it("a write in flight ends in A before B is kept, and its next file does not follow into B", async () => {
      await page(true);
      let held = false;
      let release = (): void => {};
      const gate = new Promise<void>((r) => (release = r));
      dir.holdClose = (name) => {
        if (!name.endsWith(".jsonl")) return undefined;
        held = true;
        return gate;
      };
      await calc("1+2");
      await eventually(() => expect(held).toBe(true));
      picker.mockResolvedValue(b);
      const pick = job("pick");
      await settle();
      expect(store.data.get("folder.web")).toBe(dir);
      release();
      await pick;
      expect(rows()).toContain('"input":"1+2"');
      await hide();
      expect(textIn(b, ".jsonl")).toBe("");
      expect(textIn(b, ".py")).toBe("");
      await onlyNew();
    });

    it("control: A re-granted gets its rows in order", async () => {
      dir.state = "prompt";
      await page(true);
      await calc("1+2");
      await calc("3+4");
      await eventually(() => expect(queued()).toContain("3+4"));
      await job("pick");
      await eventually(() => expect(rows()).toMatch(/"input":"1\+2"[^]*"input":"3\+4"/));
    });

    it("control: A picked again in the picker, as a new handle of it, gets its rows", async () => {
      dir.state = "denied";
      await page(true);
      await calc("1+2");
      await eventually(() => expect(queued()).toContain("1+2"));
      const again = new FakeDir("Syncthing");
      again.id = dir.id;
      again.entries = dir.entries;
      picker.mockResolvedValue(again);
      await job("pick");
      await eventually(() => expect(rows()).toContain('"input":"1+2"'));
    });
  });

  it("after Stop syncing (no kept handle) a finished row is not queued", async () => {
    await f.forgetFolder();
    await page(true);
    await session.submit("1+2");
    await settle();
    await hide();
    expect(store.data.get("sync.queue")).toBeUndefined();
  });
});

describe("a name validName refuses", () => {
  beforeEach(picked);
  it.each(["", ".", "..", "../x", "a/b", "a\\b", "a\0b"])("%j is refused by every call, nothing created", async (name) => {
    expect(await f.folderWrite(name, "x")).toBe("failed");
    expect(await f.folderAppend(name, "x")).toBe("failed");
    expect(await f.folderRead(name)).toBe("failed");
    expect(await f.folderTail(name, 1)).toBe("failed");
    expect(await f.appendChecked(name, "x")).toBe("cantAppend");
    expect(dir.entries.size).toBe(0);
  });
  it("the port refuses it itself, as the Java plugin does", async () => {
    const { webFolder } = await import("./webFolder.ts");
    const p = webFolder();
    await expect(p.write({ name: "a/b", text: "x" })).rejects.toThrow();
    await expect(p.append({ name: "..", text: "x" })).rejects.toThrow();
    await expect(p.read({ name: "a\\b" })).rejects.toThrow();
    await expect(p.tail({ name: "", n: 1 })).rejects.toThrow();
  });
});

describe.each(["prompt", "denied"] as const)("with the permission %s", (state) => {
  beforeEach(async () => {
    await picked();
    dir.put("r.jsonl", "one\n");
    await reload();
    dir.state = state;
    picker.mockClear();
  });
  it("every call answers unavailable and no dialog is opened", async () => {
    expect(await f.folderName()).toBe("unavailable");
    expect(await f.folderWrite("r.jsonl", "x")).toBe("unavailable");
    expect(await f.folderAppend("r.jsonl", "x")).toBe("unavailable");
    expect(await f.appendChecked("r.jsonl", "x")).toBe("unavailable");
    expect(await f.folderTail("r.jsonl", 1)).toBe("unavailable");
    expect(await f.folderRead("r.jsonl")).toBe("unavailable");
    expect(await f.folderList()).toBe("unavailable");
    expect(dir.requests).toBe(0);
    expect(picker).not.toHaveBeenCalled();
    expect(dir.text("r.jsonl")).toBe("one\n");
  });
});

describe("the row's tap on a later start", () => {
  beforeEach(async () => {
    await picked();
    await reload();
    picker.mockClear();
  });
  it("with prompt: asks for the kept folder again, without the picker", async () => {
    dir.state = "prompt";
    expect(await f.pickFolder()).toEqual({ name: "Syncthing", kept: true });
    expect(dir.requests).toBe(1);
    expect(picker).not.toHaveBeenCalled();
    expect(await f.folderName()).toEqual({ name: "Syncthing" });
  });
  it("with prompt, refused: cancelled, and the next tap opens the picker", async () => {
    dir.state = "prompt";
    dir.onRequest = "prompt";
    expect(await f.pickFolder()).toBe("cancelled");
    expect(picker).not.toHaveBeenCalled();
    const other = new FakeDir("Other");
    picker.mockResolvedValueOnce(other);
    expect(await f.pickFolder()).toEqual({ name: "Other" });
    expect(dir.requests).toBe(1);
  });
  it("with denied or granted: the picker at once", async () => {
    dir.state = "denied";
    const other = new FakeDir("Other");
    picker.mockResolvedValueOnce(other);
    expect(await f.pickFolder()).toEqual({ name: "Other" });
    expect(dir.requests).toBe(0);
    picker.mockResolvedValueOnce(dir);
    dir.state = "granted";
    expect(await f.pickFolder()).toEqual({ name: "Syncthing" });
    expect(picker).toHaveBeenCalledTimes(2);
  });
});

describe("deviceModel", () => {
  it("is the platform from navigator.userAgentData", async () => {
    vi.stubGlobal("navigator", { userAgentData: { platform: "Windows" } });
    expect(await f.folderModel()).toBe("Windows");
  });
  it.each([{}, { userAgentData: {} }, { userAgentData: { platform: "" } }])("is desktop without one (%j)", async (nav) => {
    vi.stubGlobal("navigator", nav);
    expect(await f.folderModel()).toBe("desktop");
  });
});
