// SPDX-License-Identifier: GPL-3.0-or-later
// R128: the seam main.ts reaches for the sync folder, once the history is in: a chunk that imports only the start chunk's
// own writer.ts, so the start chunk names this one file, not the list of sync/live.ts's chunks (the backup, the restore,
// the folder port). In a browser that cannot pick a folder it does nothing; in one that can (A231) only the tab that holds
// the store (state/writer.ts, R95) does anything, and live.ts loads only once a folder is chosen.
// R182: the hook of the sync queue sits here too, so neither the session nor main.ts (the start chunk) gains a line:
// every finished row ends in `session.saveHistory()` (submit's end, the Ans-too-long line, units/row.ts putRow, which
// puts a later result of a unit visit in its row's place), so the hook wraps that call and hands each row finished in
// this page, once, to the feed (sync/feed.ts: the files' texts, the queue). With no folder kept (clipboard/folder.ts
// folderKept) nothing is handed and the feed's chunk is never loaded. A hide flushes the queue.
import type { AppShell } from "../apps/shell.svelte.ts";
import { guardWrite } from "../state/writer.ts";
import type { HistoryItem, Session } from "../state/session.svelte.ts";

type Shell = Pick<AppShell, "calc" | "showMenu" | "clip">;
/** What the hook hands rows to (sync/feed.ts SyncFeed). */
export interface Feed {
  add(row: HistoryItem, now: Date, still: () => boolean): Promise<void>;
  flush(): Promise<void>;
}
/** The hook's ports: whether this tab holds the store, whether a folder can be used now (the start's look, a leave),
 *  whether one is kept (rows are queued, A231), a check that it is still the one of now (A231f1), and the feed (its chunk
 *  loaded at the first need). */
export interface FeedPorts {
  stamp(): () => boolean;
  writer(): Promise<boolean>;
  chosen(): Promise<boolean>;
  kept(): Promise<boolean>;
  feed(): Promise<Feed>;
}
let folderMod: typeof import("../clipboard/folder.ts") | undefined;
const folder = (): Promise<NonNullable<typeof folderMod>> => import("../clipboard/folder.ts").then((m) => (folderMod = m));
const ports: FeedPorts = {
  // the stamp is taken as the row finishes, without waiting for the module
  stamp: () => folderMod?.folderStamp() ?? (() => folderMod?.folderUnchanged() ?? true),
  writer: () => guardWrite(() => Promise.resolve(true), () => false),
  kept: () => folder().then((m) => m.folderKept()),
  chosen: () => folder().then((m) => m.folderName()).then((r) => r !== "unavailable"),
  feed: () => import("./feed.ts").then((m) => m.pageFeed()),
};

const native = (): boolean => (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true;
/** A browser that can pick a sync folder (clipboard/webFolder.ts). */
const picker = (): boolean => typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";
const live = (run: (m: typeof import("./live.ts")) => Promise<unknown>): void => void import("./live.ts").then(run).catch(() => {});
/** When this page started: a row that finished before it (a restored one) is not handed again. */
const pageStart = Date.now() - performance.now();

/** Called once the history is in: the other devices' backups are looked at (sync/live.ts onStart), from now on each
 *  finished row goes to the sync queue (a folder chosen), and each hide flushes the queue and writes this device's
 *  files (sync/live.ts leave), after main.ts's own hide handler has flushed the store. */
export function start(session: Session, shell: Shell, doc: Document = document, android: boolean = native(), p: FeedPorts = ports): void {
  if (!android && !picker()) return;
  const whenChosen = (run: Parameters<typeof live>[0]): void => (android ? live(run) : void p.writer().then(async (yes) => yes && (await p.chosen()) && live(run)).catch(() => {}));
  whenChosen((m) => m.onStart(session, shell));
  const flush = hookRows(session, p);
  doc.addEventListener("visibilitychange", () => {
    if (!doc.hidden) return;
    void flush();
    whenChosen((m) => m.leave(session, shell));
  });
}

/** The row's line is worked out from what it is now: a later change (the Format key) is not a new result. */
const copy = (row: HistoryItem): HistoryItem => JSON.parse(JSON.stringify(row)) as HistoryItem;

/** Hooks `session.saveHistory`; returns the flush of a hide. Each row done or in error that finished in this page is
 *  handed once per result (its uid, finish time and text: a unit row's later result is a new line with the same id). */
export function hookRows(session: Session, p: FeedPorts): () => Promise<void> {
  const handed = new Set<string>();
  let feed: Promise<Feed> | undefined;
  let chain: Promise<unknown> = Promise.resolve();
  const queues = async (): Promise<boolean> => (await p.writer()) && (await p.kept());
  const loadFeed = (): Promise<Feed> => {
    const f = (feed ??= p.feed());
    f.catch(() => (feed = undefined)); // (a chunk that will not load: tried again by the next row)
    return f;
  };
  const scan = (): void => {
    const now = new Date();
    for (const row of [...session.home, ...session.cas, ...session.units]) {
      if ((row.status !== "done" && row.status !== "error") || row.uid === undefined || row.at === undefined || row.at < pageStart) continue;
      const key = `${row.uid} ${row.at} ${row.status} ${row.text}`;
      if (handed.has(key)) continue;
      handed.add(key);
      const r = copy(row);
      const still = p.stamp();
      chain = chain.then(async () => (await queues()) && (await loadFeed()).add(r, now, still)).catch(() => {});
    }
  };
  const save = session.saveHistory.bind(session);
  session.saveHistory = (): void => {
    save();
    scan();
  };
  scan(); // rows finished before the hook (a quick Enter while the history was read)
  // a folder chosen: the queue's stored lines (a hide or a kill before their write) go out now
  chain = chain.then(async () => (await queues()) && loadFeed()).catch(() => {});
  return () => (chain = chain.then(() => feed?.then((f) => f.flush())).catch(() => {})).then(() => {});
}
