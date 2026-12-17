// SPDX-License-Identifier: GPL-3.0-or-later
// A231: the sync folder in a desktop browser (Chromium's File System Access API), behind the interface of the Android
// plugin N62Files, with its guarantees: the folder is picked once and its handle kept in the store (`folder.web`), names
// are plain (validName), tail and read answer the same text, list shows files only and no staged or swap file. A write
// or an append goes through createWritable: the browser writes a swap file and puts it in place on close(), so a
// failure leaves the old file, and a file made for it is removed again; a Web Lock makes that one write at a time over
// all the origin's pages. Only pickFolder, from a tap, may ask for the permission; without it, or with the folder
// removed, every other call answers "unavailable". Loaded by clipboard/folder.ts, never in the start chunk.
import { idbKv } from "../state/storage.ts";
import { validName, type FolderFile, type N62FolderPlugin } from "./folder.ts";

type Mode = { mode: "readwrite" };
/** The API's parts this uses (the DOM library has no queryPermission, requestPermission or directory iteration). */
interface Writable {
  write(text: string): Promise<void>;
  seek(position: number): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
interface FileHandle {
  readonly kind: "file";
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(o?: { keepExistingData: boolean }): Promise<Writable>;
}
interface DirHandle {
  readonly kind: "directory";
  readonly name: string;
  queryPermission(o: Mode): Promise<PermissionState>;
  requestPermission(o: Mode): Promise<PermissionState>;
  isSameEntry(other: DirHandle): Promise<boolean>;
  getFileHandle(name: string, o?: { create: boolean }): Promise<FileHandle>;
  removeEntry(name: string): Promise<void>;
  values(): AsyncIterable<FileHandle | { readonly kind: "directory"; readonly name: string }>;
}
type Picker = (o: { id: string } & Mode) => Promise<DirHandle>;
type Locks = { request<T>(name: string, run: () => Promise<T>): Promise<T> };
export interface WebFolder extends N62FolderPlugin {
  /** `kept`: the pick got the kept folder back, by a re-grant or by picking it again. Any other folder is kept inside
   *  `change`, which first does what leaving the kept one takes (A231f1). */
  pickFolder(change?: (keep: () => Promise<void>) => Promise<void>): Promise<{ result: "picked" | "cancelled"; name?: string; kept?: boolean } | { result: "unavailable" }>;
  /** A handle is kept, whatever its permission is now: rows are queued for it. */
  kept(): Promise<boolean>;
}

const WEB_FOLDER_KEY = "folder.web";
const RW: Mode = { mode: "readwrite" };
/** A read refuses a file over this size: N62FilesPlugin.READ_MAX. */
const READ_MAX = 9 * 1024 * 1024;
/** N62FilesPlugin refuses a name its staged name (10 bytes more) would pass 255 with; the same names sync everywhere. */
const WRITE_NAME_MAX = 246;
const UNAVAILABLE = { result: "unavailable" } as const;

const is = (e: unknown, ...names: string[]): boolean => e instanceof DOMException && names.includes(e.name);
/** As stored, like Java's UTF-8: a BOM is kept, a cut character is U+FFFD. */
const decode = (bytes: ArrayBuffer): string => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
/** The Android plugin's staged names (another device's, synced in mid-write) and Chromium's swap files. */
const hidden = (name: string): boolean => name.startsWith(".n62-new~") || name.startsWith(".n62-old~") || name.endsWith(".crswap");
function plain(name: string): void {
  if (!validName(name)) throw new Error("a plain file name is required");
}

/** The folder itself was removed: a NotFoundError alone does not say whether it was the file or the folder. */
async function gone(dir: DirHandle): Promise<boolean> {
  try {
    await dir.values()[Symbol.asyncIterator]().next();
    return false;
  } catch (e) {
    return is(e, "NotFoundError");
  }
}

async function fileOf(dir: DirHandle, name: string): Promise<FileHandle | undefined> {
  try {
    return await dir.getFileHandle(name);
  } catch (e) {
    if (is(e, "TypeMismatchError") || (is(e, "NotFoundError") && !(await gone(dir)))) return undefined; // a sub-folder of that name, or no such file
    throw e;
  }
}

/** `text` into `name` through a writable, whole or at the end. Returns the sizes before and after. */
async function put(dir: DirHandle, name: string, text: string, append: boolean): Promise<{ before: number; after: number }> {
  const old = await fileOf(dir, name);
  const file = old ?? (await dir.getFileHandle(name, { create: true }));
  let w: Writable | undefined;
  try {
    const before = append ? (await file.getFile()).size : 0;
    w = await file.createWritable({ keepExistingData: append });
    if (before > 0) await w.seek(before);
    await w.write(text);
    await w.close();
    return { before, after: append ? (await file.getFile()).size : -1 };
  } catch (e) {
    await w?.abort().catch(() => {}); // drops the swap file
    if (!old) await dir.removeEntry(name).catch(() => {}); // the empty file made for this text
    throw e;
  }
}

/** Two writables on a file each start from a copy, and the later close would drop the earlier one's text: the installed
 *  web app and a browser tab take turns over one lock. */
function locked<T>(run: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as { locks?: Locks } | undefined)?.locks;
  return locks ? locks.request("n62-folder", run) : run();
}

function model(): string {
  const platform = (globalThis.navigator as { userAgentData?: { platform?: unknown } } | undefined)?.userAgentData?.platform;
  return typeof platform === "string" && platform !== "" ? platform : "desktop";
}

export function webFolder(): WebFolder {
  /** The kept handle; null: none. Read from the store once per page. */
  let kept: DirHandle | null | undefined;
  /** The user did not give the kept folder's permission back when asked: the next tap opens the picker. */
  let refused = false;
  const handle = async (): Promise<DirHandle | null> => {
    if (kept !== undefined) return kept;
    const stored = await idbKv.get<DirHandle | null>(WEB_FOLDER_KEY);
    return (kept ??= stored ?? null);
  };
  const keep = async (h: DirHandle | null): Promise<void> => {
    kept = h;
    refused = false;
    await idbKv.set(WEB_FOLDER_KEY, h);
  };

  /** Runs on the kept folder while its permission holds. Lost permission or a lost handle is "unavailable"; any other
   *  error is thrown (folder.ts: "failed"), as the Android plugin rejects. */
  async function within<T>(run: (dir: DirHandle) => Promise<T>): Promise<T | typeof UNAVAILABLE> {
    const dir = await handle();
    if (!dir || (await dir.queryPermission(RW).catch(() => "denied")) !== "granted") return UNAVAILABLE;
    try {
      return await run(dir);
    } catch (e) {
      if (is(e, "NotAllowedError", "SecurityError") || (is(e, "NotFoundError") && (await gone(dir)))) return UNAVAILABLE;
      throw e;
    }
  }
  /** One write or append at a time in this page, also where there are no Web Locks. */
  let tail: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const r = tail.then(run);
    tail = r.catch(() => {});
    return r;
  };

  return {
    async kept() {
      return (await handle().catch(() => null)) !== null;
    },
    async pickFolder(change = (run) => run()) {
      const dir = await handle();
      if (dir && !refused && (await dir.queryPermission(RW).catch(() => "denied")) === "prompt") {
        if ((await dir.requestPermission(RW).catch(() => "prompt")) === "granted") return { result: "picked", name: dir.name, kept: true };
        refused = true;
        return { result: "cancelled" };
      }
      let picked: DirHandle;
      try {
        picked = await (globalThis as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker({ id: "n62-sync", ...RW });
      } catch (e) {
        return is(e, "AbortError") ? { result: "cancelled" } : UNAVAILABLE;
      }
      if ((await picked.queryPermission(RW)) !== "granted") return UNAVAILABLE;
      // (a handle that cannot say counts as another folder: its lines are dropped rather than written elsewhere)
      const same = dir !== null && (await (async () => dir.isSameEntry(picked))().catch(() => false));
      if (same) await keep(picked);
      else await change(() => keep(picked));
      return { result: "picked", name: picked.name, kept: same };
    },
    async folder() {
      try {
        return await within(async (dir) => {
          await dir.values()[Symbol.asyncIterator]().next(); // throws when the folder is gone
          return { result: "ok" as const, name: dir.name };
        });
      } catch {
        return UNAVAILABLE;
      }
    },
    async forget() {
      await keep(null);
      return { result: "ok" };
    },
    async write({ name, text }) {
      plain(name);
      if (new TextEncoder().encode(name).length > WRITE_NAME_MAX) throw new Error(`a name of at most ${WRITE_NAME_MAX} bytes is required`);
      return inTurn(() =>
        within(async (dir) => {
          await locked(() => put(dir, name, text, false));
          return { result: "written" as const };
        }),
      );
    },
    async append({ name, text }) {
      plain(name);
      return inTurn(() => within(async (dir) => ({ result: "appended" as const, ...(await locked(() => put(dir, name, text, true))) })));
    },
    async read({ name }) {
      plain(name);
      return within(async (dir) => {
        const file = await (await fileOf(dir, name))?.getFile();
        if (!file) return { result: "missing" as const };
        if (file.size > READ_MAX) throw new Error(`file over ${READ_MAX} bytes`);
        return { result: "ok" as const, text: decode(await file.arrayBuffer()) };
      });
    },
    async tail({ name, n }) {
      plain(name);
      if (!Number.isInteger(n) || n < 1 || n > READ_MAX) throw new Error(`1 <= n <= ${READ_MAX} is required`);
      return within(async (dir) => {
        const file = await (await fileOf(dir, name))?.getFile();
        if (!file) return { result: "missing" as const };
        return { result: "ok" as const, text: decode(await file.slice(Math.max(0, file.size - n)).arrayBuffer()) };
      });
    },
    async list() {
      return within(async (dir) => {
        const files: FolderFile[] = [];
        for await (const e of dir.values()) {
          if (e.kind !== "file" || hidden(e.name)) continue;
          const f = await e.getFile();
          files.push({ name: e.name, size: f.size, modified: f.lastModified });
        }
        return { result: "ok" as const, files };
      });
    },
    async deviceModel() {
      return { result: "ok", model: model() };
    },
  };
}
