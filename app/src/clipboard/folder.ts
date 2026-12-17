// SPDX-License-Identifier: GPL-3.0-or-later
// The sync folder (A65): on Android the user picks a folder once (the system folder picker, ACTION_OPEN_DOCUMENT_TREE) and
// our local plugin N62Files keeps the grant across restarts, so the app writes and reads files there with no dialog (a
// folder Syncthing syncs, say). No storage permission. On the web, with no folder picked, or after the user revoked the
// grant or removed the folder, every call answers "unavailable". Never throws. Load lazily (never in the start chunk).
// A231: in a desktop browser with `showDirectoryPicker` the same calls go to clipboard/webFolder.ts (lazy); a browser
// without it (Safari, Firefox) answers "unavailable".
// A100: folderAppend adds text to the end of a file ("wa"), never rewriting it, so a crash can't lose its earlier lines.
// A137: folderWrite replaces a file whole: the new text goes under a staged name, is checked, then takes the name, so a
// kill or an I/O error leaves the old file or the new one, never a cut file (N62FilesPlugin.write has the order).
// A101: appendChecked is the app's append: it confirms each append by the sizes, else by re-reading the file's tail, and
// a folder whose append it cannot confirm answers "cantAppend" (the caller keeps the line queued); no rewrite mode.
// G219f1: folderTail reads a file's last bytes, for the sync queue's check before it sends lines again.
// R701: the plugin Capacitor's registerPlugin returns is a thenable Proxy; it is registered once, kept in a module
// variable and handed round wrapped ({ plugin }), never as a Promise's value (the Promise would call its `then` and hang).

export type Unavailable = "unavailable";
export interface FolderFile {
  name: string;
  /** bytes */
  size: number;
  /** ms since the epoch; 0 when the provider does not say */
  modified: number;
}
/** `kept` (the web port's alone): the folder is the one that was kept, so the lines queued for it are still its own. */
export type PickResult = { name: string; kept?: true } | "cancelled" | Unavailable;
export type WriteResult = "written" | "failed" | Unavailable;
export type ReadResult = { text: string } | "missing" | "failed" | Unavailable;
/** The file's size in bytes before and after the append, as the provider reports it; -1 when it does not say. */
export type AppendResult = { result: "appended"; before: number; after: number } | "failed" | Unavailable;
/** "appended": the text is confirmed at the file's end; "cantAppend": not confirmed, so the caller keeps it queued. */
export type CheckedAppend = "appended" | "cantAppend" | Unavailable;

type Answer<T extends string, X = object> = Promise<({ result: T } & X) | { result: "unavailable" }>;
export interface N62FolderPlugin {
  pickFolder(): Answer<"picked" | "cancelled", { name?: string }>;
  folder(): Answer<"ok", { name: string }>;
  forget(): Promise<{ result: "ok" }>;
  write(o: { name: string; text: string }): Answer<"written">;
  read(o: { name: string }): Answer<"ok" | "missing", { text?: string }>;
  list(): Answer<"ok", { files: FolderFile[] }>;
  append(o: { name: string; text: string }): Answer<"appended", { before?: number; after?: number }>;
  tail(o: { name: string; n: number }): Answer<"ok" | "missing", { text?: string }>;
  deviceModel(): Answer<"ok", { model?: string }>;
}

/** A plain file name directly in the folder: the same rule as android/.../FolderNames.java. */
export function validName(name: string): boolean {
  if (name === "" || name === "." || name === ".." || /[/\\\0]/.test(name)) return false;
  return new TextEncoder().encode(name).length <= 255;
}

/** An APK from before A65 has the plugin but not these methods: Capacitor rejects with code UNIMPLEMENTED. */
function failure(e: unknown): "failed" | Unavailable {
  return (e as { code?: unknown } | null)?.code === "UNIMPLEMENTED" ? "unavailable" : "failed";
}

/** The registered plugin, wrapped. A Capacitor proxy is thenable (every property, `then` too, is a native call): never
 *  return it from an async function, resolve a Promise with it or `await` it, or the Promise calls `then` and never
 *  settles (R701, F380). It is registered once and kept here; callers read `.plugin` off the wrapper. */
interface Held {
  readonly plugin: N62FolderPlugin;
  /** The web port's alone: a handle is kept, whatever its permission. */
  kept?(): Promise<boolean>;
  /** The web port's alone: its pick, told what to run around keeping another folder. */
  pick?(change: (keep: () => Promise<void>) => Promise<void>): Promise<{ result: string; name?: string; kept?: boolean }>;
}
let held: Held | undefined;

let web: Held | undefined;

/** The native plugin, else the web port where the browser can pick a folder, else nothing. */
async function plugin(): Promise<Held | undefined> {
  try {
    const { Capacitor, registerPlugin } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) return Capacitor.isPluginAvailable("N62Files") ? (held ??= { plugin: registerPlugin<N62FolderPlugin>("N62Files") }) : undefined;
  } catch {
    // no Capacitor: the web
  }
  if (typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker !== "function") return undefined;
  try {
    const { webFolder } = await import("./webFolder.ts");
    if (!web) {
      const port = webFolder();
      web = { plugin: port, kept: () => port.kept(), pick: (change) => port.pickFolder(change) };
    }
    return web;
  } catch {
    return undefined;
  }
}

/** What leaving the kept folder takes, before another one or none is kept: the sync queue is emptied (sync/live.ts). */
type Leaving = () => Promise<void>;
const nothing: Leaving = () => Promise.resolve();
/** The changes of the kept folder to another or to none, counted at their start and at their end; how many run now. */
let changes = 0;
let changing = 0;
async function change(leaving: Leaving, keep: () => Promise<void>): Promise<void> {
  changes++;
  changing++;
  try {
    await leaving();
    await keep();
  } finally {
    changes++;
    changing--;
  }
}

/** A231f1: a check, for a row finished now, that the kept folder has not become another or none since. False for good
 *  for a row finished during a change. */
export function folderStamp(): () => boolean {
  const [at, settled] = [changes, changing === 0];
  return () => settled && changes === at;
}
/** As folderStamp, for a row finished before this module was loaded. */
export const folderUnchanged = (): boolean => changes === 0;

/** Opens the system folder picker; on a pick the folder is kept (replacing an earlier one) and its name returned. In a
 *  browser, `leaving` runs before a folder other than the kept one is kept (A231f1); Android never calls it. */
export async function pickFolder(leaving: Leaving = nothing): Promise<PickResult> {
  const h = await plugin();
  if (!h) return "unavailable";
  const p = h.plugin;
  try {
    const r = h.pick ? await h.pick((keep) => change(leaving, keep)) : await p.pickFolder();
    if (r.result === "picked") return { name: typeof r.name === "string" ? r.name : "", ...("kept" in r && r.kept === true ? { kept: true as const } : {}) };
    return r.result === "cancelled" ? "cancelled" : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** The kept folder's name for Settings, or "unavailable" (none picked, the grant revoked, the folder gone). */
export async function folderName(): Promise<{ name: string } | Unavailable> {
  const h = await plugin();
  if (!h) return "unavailable";
  const p = h.plugin;
  try {
    const r = await p.folder();
    return r.result === "ok" && typeof r.name === "string" ? { name: r.name } : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Whether finished rows are queued for the folder. On Android: a folder that answers. In a browser: a kept handle, also
 *  before its permission is given again after a restart (the queue keeps the lines until then). */
export async function folderKept(): Promise<boolean> {
  const h = await plugin();
  if (h?.kept) return h.kept();
  return (await folderName()) !== "unavailable";
}

/** Drops the kept folder and gives its grant back, after `leaving` (A231f1). A `leaving` that fails still drops it: the
 *  next pick is of another folder and runs its own. */
export async function forgetFolder(leaving: Leaving = nothing): Promise<void> {
  await change(
    () => leaving().catch(() => {}),
    async () => {
      try {
        await (await plugin())?.plugin.forget();
      } catch {
        // nothing kept
      }
    },
  );
}

/** Creates `name` in the folder or replaces it whole with `text` (UTF-8); "failed" leaves the old file as it was. A name
 *  over 246 bytes fails (its staged name would pass 255). */
export async function folderWrite(name: string, text: string): Promise<WriteResult> {
  const h = await plugin();
  if (!h) return "unavailable";
  const p = h.plugin;
  if (!validName(name)) return "failed";
  try {
    const r = await p.write({ name, text });
    return r.result === "written" ? "written" : "unavailable";
  } catch (e) {
    return failure(e);
  }
}

/** The plugin's two calls a checked append is made of: the plugin itself by default; the device test passes them through. */
export type AppendPort = Pick<N62FolderPlugin, "append" | "tail">;

/** Appends `text` (UTF-8) to the end of `name`, creating the file when absent; the earlier content is never rewritten.
 *  The app calls appendChecked, never this (its test checks that). */
export async function folderAppend(name: string, text: string, port?: AppendPort): Promise<AppendResult> {
  const p = port ?? (await plugin())?.plugin;
  if (!p) return "unavailable";
  if (!validName(name)) return "failed";
  const size = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : -1);
  try {
    const r = await p.append({ name, text });
    return r.result === "appended" ? { result: "appended", before: size(r.before), after: size(r.after) } : "unavailable";
  } catch (e) {
    return failure(e);
  }
}

/** The last `n` bytes of `name` as UTF-8 (a cut character at the start reads as U+FFFD); the whole file when it is
 *  shorter. G219f1: the sync queue reads it before it sends lines again (appendChecked reads back the same way). */
export async function folderTail(name: string, n: number, port?: AppendPort): Promise<ReadResult> {
  const p = port ?? (await plugin())?.plugin;
  if (!p) return "unavailable";
  if (!validName(name)) return "failed";
  return tailOf(p, name, n);
}

async function tailOf(p: AppendPort, name: string, n: number): Promise<ReadResult> {
  try {
    const r = await p.tail({ name, n });
    if (r.result === "ok") return typeof r.text === "string" ? { text: r.text } : "failed";
    return r.result === "missing" ? "missing" : "unavailable";
  } catch (e) {
    return failure(e);
  }
}

/**
 * Appends `text` to `name` and confirms it: the sizes the provider gives agree (before + bytes == after), or else the
 * file's last bytes read back equal what was sent. Anything else is "cantAppend" and nothing more is written: never a
 * rewrite, never a second try (a stale size on a cloud provider must not switch a mode, A101). A file whose last byte is
 * not "\n" (a line torn by a crash) gets "\n" first, so the torn line stays on a line of its own for the reader to skip.
 */
export async function appendChecked(name: string, text: string, port?: AppendPort): Promise<CheckedAppend> {
  const p = port ?? (await plugin())?.plugin;
  if (!p) return "unavailable";
  if (!validName(name)) return "cantAppend";
  const last = await tailOf(p, name, 1);
  if (last === "unavailable") return "unavailable";
  if (last === "failed") return "cantAppend";
  const sent = last !== "missing" && last.text !== "" && last.text !== "\n" ? "\n" + text : text;
  const r = await folderAppend(name, sent, p);
  if (r === "unavailable") return "unavailable";
  if (r === "failed") return "cantAppend";
  const bytes = new TextEncoder().encode(sent).length;
  if (r.before >= 0 && r.after >= 0 && r.before + bytes === r.after) return "appended";
  const end = await tailOf(p, name, bytes);
  if (end === "unavailable") return "unavailable";
  return typeof end === "object" && end.text === sent ? "appended" : "cantAppend";
}

/** The device's model name (Android's Build.MODEL; a desktop browser's platform), or "unavailable" with no folder port or an older APK. */
export async function folderModel(): Promise<string | Unavailable> {
  const h = await plugin();
  if (!h) return "unavailable";
  const p = h.plugin;
  try {
    const r = await p.deviceModel();
    return r.result === "ok" && typeof r.model === "string" ? r.model : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** The text of `name` in the folder; "missing" when the folder has no such file. */
export async function folderRead(name: string): Promise<ReadResult> {
  const h = await plugin();
  if (!h) return "unavailable";
  const p = h.plugin;
  if (!validName(name)) return "failed";
  try {
    const r = await p.read({ name });
    if (r.result === "ok") return typeof r.text === "string" ? { text: r.text } : "failed";
    return r.result === "missing" ? "missing" : "unavailable";
  } catch (e) {
    return failure(e);
  }
}

/** The files directly in the folder (sub-folders left out). */
export async function folderList(): Promise<FolderFile[] | Unavailable> {
  const h = await plugin();
  if (!h) return "unavailable";
  const p = h.plugin;
  try {
    const r = await p.list();
    if (r.result !== "ok" || !Array.isArray(r.files)) return "unavailable";
    return r.files
      .filter((f) => typeof f?.name === "string")
      .map((f) => ({ name: f.name, size: Number(f.size) || 0, modified: Number(f.modified) || 0 }));
  } catch {
    return "unavailable";
  }
}
