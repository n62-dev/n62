// SPDX-License-Identifier: GPL-3.0-or-later
// R128: the backup through the sync folder (owner brief 2026-11-02 sections 2.6 and 3, decisions.md S6). Leaving the app
// writes this device's backup (as Save makes it), its library file and its counts export, each only when it changed
// since the last write, each under this device's name (`n62-<device>-…`, sync/device.ts): two devices in one folder
// never write one name, and a device never writes a name it did not make. On start the other devices' backups are
// looked at, the newest by the envelope's `made`; one newer than the last one read, newer than this device's own file
// there and not holding this device's own parts (R128f1: else it is marked read and nothing shows), is offered (the
// default), or with "Restore silently" applied whole, but only while this device's own backup in the folder holds its
// state as it is (the last leave wrote it), the file has seen this device's rows (R363, `sawRows`: it holds the newest
// and lacks none but those older than its own oldest, the cap's trim) and brings back no row cleared or deleted here
// (R964, R994, `removedHere`), and it holds each part the user makes (MADE_PARTS: the apps' entries, own units, unit pad cells,
// your keys, presets, Memory's definitions, the RPN stack) as the store does or the store has none (R964); else it is
// offered, the offer naming those parts, so a fresh device's empty history, rows made apart, a row deleted or a part edited here never
// replace this device's own unasked. The other parts (SILENT_PARTS: settings, counts, open view and app, entry line,
// word, Say the format, unit targets) apply whatever they hold here. What a silent restore replaces is kept in `backup.undo` until the
// next restore; this device's next leave rewrites its own file with the restored state. A file the check refuses
// is never applied and the notice says why; a file too big to read is named, never read (R364), this device's own among
// them (R978f1). Nothing writes while
// no folder is chosen; there is no reminder.
// `written` (R364) is a cache of what the chosen folder holds, never the truth: a name the folder's listing lacks is
// written whatever the cache says (a file deleted by hand, a new folder), and a SyncFolder serves one folder: Choose
// folder and Stop syncing drop the page's one (live.ts), so a new folder starts with an empty cache.
// Pure but for its port (live.ts gives the real one). Lazy: never in the start chunk.
import type { FolderFile, ReadResult, Unavailable, WriteResult } from "../clipboard/folder.ts";
import { dataText } from "../i18n/enData.ts";
import { byteSize, checkBackup, MADE_PARTS, makeBackup, MAX_BACKUP_BYTES, overCap, type Backup, type CheckedBackup, type RawReader } from "../state/backup.ts";
import { countsText } from "../state/countsFile.ts";
import type { Kv } from "../state/storage.ts";
import type { TapCounts } from "../state/taps.svelte.ts";
import { deviceName } from "./device.ts";
import { patchSync, readMode, readSync } from "./record.ts";
import { movedUnits, PLACES } from "../state/unitsMove.ts";

/** The folder calls the sync code makes (clipboard/folder.ts in the app; a map in the tests). */
export interface FolderPort {
  name(): Promise<{ name: string } | Unavailable>;
  list(): Promise<FolderFile[] | Unavailable>;
  read(name: string): Promise<ReadResult>;
  write(name: string, text: string): Promise<WriteResult>;
  model(): Promise<string | Unavailable>;
}

/** What the writes read: the folder, the store, the counts and the library's export text (undefined: none). */
export interface SyncHost {
  readonly folder: FolderPort;
  readonly kv: Kv;
  readonly raw: RawReader;
  counts(): TapCounts | undefined;
  library(): Promise<string | undefined>;
  now(): Date;
  random?(): number;
}

/** The three files a device writes, by part. */
export const PARTS = ["backup.json", "counts.json", "library.txt"] as const;
export type Part = (typeof PARTS)[number];
export const fileOf = (device: string, part: Part): string => `n62-${device}-${part}`;
const BACKUP_FILE = /^n62-(.+)-backup\.json$/;

/** What a leave did: wrote `n` files, found nothing changed, had no folder, or a write failed. `overCap` (R978): the
 *  size in bytes of the backup it wrote, when over MAX_BACKUP_BYTES (written all the same; the notice says so). */
export type LeaveResult = { written: number; overCap?: number } | "unchanged" | "unavailable" | "failed";

/** A backup file's parts as one text, the compare key: two backups of the same data differ only in `made`. */
function partsKey(text: string): string | undefined {
  try {
    const parts = (JSON.parse(text) as { parts?: unknown }).parts;
    return typeof parts === "object" && parts !== null ? JSON.stringify(parts) : undefined;
  } catch {
    return undefined;
  }
}

/** One device's writes and start look in one folder; live.ts keeps one per page and chosen folder. */
export class SyncFolder {
  /** Per file name: the compare key of the text this page last wrote there, or found there; a cache of the folder,
   *  trusted only for a name the folder's listing holds (R364). */
  private readonly written = new Map<string, string>();
  private running: Promise<LeaveResult> | undefined;
  private readonly host: SyncHost;

  constructor(host: SyncHost) {
    this.host = host;
  }

  /** The kept device name, made and kept at the first need (with a folder: never a name a file there starts with). */
  private device(list: readonly FolderFile[]): Promise<string> {
    const model = async (): Promise<string | undefined> => {
      const m = await this.host.folder.model();
      return m === "unavailable" ? undefined : m;
    };
    return deviceName(this.host.kv, model, this.host.random ?? Math.random, list.map((f) => f.name));
  }

  /** Leaving the app (and Write now): at most one run at a time; a call while one runs gets that run. */
  leave(): Promise<LeaveResult> {
    this.running ??= this.write().finally(() => (this.running = undefined));
    return this.running;
  }

  private async write(): Promise<LeaveResult> {
    const { folder } = this.host;
    if ((await folder.name()) === "unavailable") return "unavailable";
    const list = await folder.list();
    if (list === "unavailable") return "unavailable";
    const device = await this.device(list);
    const there = new Set(list.map((f) => f.name));
    let written = 0;
    let big: number | undefined;
    // one file at a time, the backup first: the library's export waits for the engine
    const texts: Record<Part, () => Promise<{ text: string; key: string } | undefined>> = {
      "backup.json": async () => {
        const b = await makeBackup(this.host.raw, this.host.now());
        return { text: JSON.stringify(b), key: JSON.stringify(b.parts) };
      },
      "counts.json": async () => {
        const c = this.host.counts();
        if (!c || c.presses === 0) return undefined;
        const text = countsText(c);
        return { text, key: text };
      },
      "library.txt": async () => {
        const text = await this.host.library();
        return text === undefined ? undefined : { text, key: text };
      },
    };
    for (const part of PARTS) {
      const t = await texts[part]();
      if (!t) continue;
      const name = fileOf(device, part);
      if (there.has(name)) {
        if (!this.written.has(name)) {
          const r = await folder.read(name);
          if (typeof r === "object") {
            const key = part === "backup.json" ? partsKey(r.text) : r.text;
            if (key !== undefined) this.written.set(name, key);
          }
        }
        if (this.written.get(name) === t.key) continue;
      } // else the folder lacks it (deleted by hand, another folder): written whatever the cache says (R364)
      const w = await folder.write(name, t.text);
      if (w === "unavailable") return "unavailable";
      if (w === "failed") return "failed";
      this.written.set(name, t.key);
      written++;
      if (part === "backup.json" && byteSize(t.text) > MAX_BACKUP_BYTES) big = byteSize(t.text); // R978: no start look reads it
    }
    return written === 0 ? "unchanged" : { written, ...(big === undefined ? {} : { overCap: big }) };
  }

  /** The start's look at the other devices' backups (see the header); `ui` shows the outcome. */
  async onStart(ui: StartUi): Promise<StartResult> {
    const { folder, kv } = this.host;
    if ((await folder.name()) === "unavailable") return "none";
    const list = await folder.list();
    if (list === "unavailable") return "none";
    const device = await this.device(list);
    const own = fileOf(device, "backup.json");
    let newest: { name: string; device: string; made: string; text: string } | undefined;
    for (const f of list) {
      const m = BACKUP_FILE.exec(f.name);
      if (!m) continue;
      if (f.name === own) {
        // R978f1: a leave on a hide says nothing, so this device's own over-cap file is named at each look too, unread
        if (f.size > MAX_BACKUP_BYTES) ui.own(overCap(dataText("sync.ownThere"), f.size));
        continue;
      }
      if (f.size > MAX_BACKUP_BYTES) {
        // never read (the check would refuse it), never silent (R364): named at each look, then the others are looked at
        ui.skipped({ name: f.name, device: m[1] as string }, dataText("sync.tooBig", { mb: MAX_BACKUP_BYTES / (1024 * 1024) }));
        continue;
      }
      const r = await folder.read(f.name);
      if (r === "failed") {
        // a read error (the plugin's own cap, an I/O fault): named as the size is, never dropped silently (R364)
        ui.skipped({ name: f.name, device: m[1] as string }, dataText("sync.unreadable"));
        continue;
      }
      if (typeof r !== "object") continue; // gone since the listing, or the folder went away
      let made: unknown;
      try {
        made = (JSON.parse(r.text) as { made?: unknown }).made;
      } catch {
        continue; // no envelope: nothing to rank it by
      }
      if (typeof made !== "string" || Number.isNaN(Date.parse(made))) continue;
      if (!newest || Date.parse(made) > Date.parse(newest.made)) newest = { name: f.name, device: m[1] as string, made, text: r.text };
    }
    if (!newest) return "none";
    const last = (await readSync(kv)).read;
    if (last !== undefined && Date.parse(newest.made) <= Date.parse(last.made)) return "none";
    // read now, whatever comes of it: Not now (or a refusal) asks again only for a newer file, never a reminder
    await patchSync(kv, { read: { name: newest.name, made: newest.made } });
    const mine = await this.ownBackup(own, list);
    // R128f1: made no later than this device's own file: older than the work it left there; never over it
    if (mine?.made !== undefined && Date.parse(newest.made) <= Date.parse(mine.made)) return "none";
    const ourBackup = await makeBackup(this.host.raw, this.host.now());
    const now = JSON.stringify(ourBackup.parts);
    if (partsKey(newest.text) === now) return "none"; // R128f1: this device's own parts (another device restored them)
    const checked = checkBackup(new TextEncoder().encode(newest.text));
    const from: OtherBackup = { name: newest.name, device: newest.device, made: newest.made };
    if (!checked.ok) {
      ui.refused(from, checked.message);
      return "refused";
    }
    // R964: the parts the user makes that the file would change here, history among them when its rows would change
    const here = values(ourBackup);
    const rowsKept = sawRows(here["history"], checked.parts["history"]) && !removedHere(here["history"], checked.parts["history"], mine?.made);
    const differs = [...MADE_PARTS.filter((k) => k in here && k in checked.parts && stable(here[k]) !== stable(checked.parts[k])), ...(rowsKept ? [] : ["history"])];
    if ((await readMode(kv)) === "silent" && mine?.key === now && differs.length === 0) {
      await ui.apply(from, checked);
      return "applied";
    }
    ui.offer(from, checked, differs);
    return "offered";
  }

  /** This device's own backup in the folder: its envelope's `made` (when a time) and its compare key. The silent restore
   *  runs only while that key is the store's records as they are now (the last leave wrote them). */
  private async ownBackup(own: string, list: readonly FolderFile[]): Promise<{ made?: string; key?: string } | undefined> {
    if (!list.some((f) => f.name === own)) return undefined;
    const r = await this.host.folder.read(own);
    if (typeof r !== "object") return undefined;
    let made: unknown;
    try {
      made = (JSON.parse(r.text) as { made?: unknown }).made;
    } catch {
      return undefined;
    }
    const key = partsKey(r.text);
    return { ...(typeof made === "string" && !Number.isNaN(Date.parse(made)) ? { made } : {}), ...(key !== undefined ? { key } : {}) };
  }
}

/** A row's making time from its uid (state/results.ts rowUid: the clock in base 36, a hyphen, the id); a uid with no
 *  readable time counts as old. */
function uidTime(uid: unknown): number {
  const m = typeof uid === "string" ? /^([0-9a-z]+)-/.exec(uid) : null;
  const t = m?.[1] === undefined ? NaN : parseInt(m[1], 36);
  return Number.isFinite(t) ? t : -Infinity;
}

/** R363: whether a backup's history (`file`) has seen this store's (`store`), so a silent restore loses none of its rows:
 *  per view where the store has rows, the file holds the store's newest row and every store row not older than the
 *  file's oldest (by uid). A file with no row there has seen none; one whose rows are all newer misses the newest. */
export function sawRows(stored: unknown, read: unknown): boolean {
  const [store, file] = [movedUnits(stored), movedUnits(read)]; // R1007: an older device's file holds its unit rows in Home
  const rows = (h: unknown, view: string): readonly { uid?: unknown }[] => {
    const xs = typeof h === "object" && h !== null ? (h as Record<string, unknown>)[view] : undefined;
    return Array.isArray(xs) ? xs.filter((x): x is { uid?: unknown } => typeof x === "object" && x !== null) : [];
  };
  return PLACES.every((view) => {
    const mine = rows(store, view);
    if (mine.length === 0) return true;
    const theirs = rows(file, view);
    const uids = new Set(theirs.map((r) => r.uid).filter((u) => typeof u === "string"));
    const has = (r: { uid?: unknown }): boolean => typeof r.uid === "string" && uids.has(r.uid);
    const oldest = theirs.reduce((t, r) => Math.min(t, uidTime(r.uid)), Infinity);
    const newest = mine.reduce((a, r) => (uidTime(r.uid) >= uidTime(a.uid) ? r : a));
    return has(newest) && mine.every((r) => uidTime(r.uid) < oldest || has(r));
  });
}

/** R964, R994: a row removed here since the file's rows were made (Clear history, ☰ › Delete, a swipe): per view, a row
 *  the file holds and this store lacks (by uid), made no later than this device's own file in the folder (`before`, its
 *  `made`; none: a fresh look, nothing removed) and not older than the store's oldest row in that view (an older one is
 *  the cap's trim, R363; a view with no row: every such row, a cleared view). A row made after `before` is the other
 *  device's own and replaces nothing. A change to a row kept here (its Format key's `fmt`) has no time of its own and
 *  is not seen. */
export function removedHere(stored: unknown, read: unknown, before: string | undefined): boolean {
  const [store, file] = [movedUnits(stored), movedUnits(read)]; // R1007, as sawRows
  if (before === undefined) return false;
  const t = Date.parse(before);
  const rows = (h: unknown, view: string): readonly { uid?: unknown }[] => {
    const xs = typeof h === "object" && h !== null ? (h as Record<string, unknown>)[view] : undefined;
    return Array.isArray(xs) ? xs.map((x: unknown) => (typeof x === "object" && x !== null ? (x as { uid?: unknown }) : {})) : [];
  };
  return PLACES.some((view) => {
    const mine = rows(store, view);
    const uids = new Set(mine.map((r) => r.uid).filter((u) => typeof u === "string"));
    const oldest = mine.reduce((o, r) => Math.min(o, uidTime(r.uid)), Infinity);
    const from = mine.length === 0 ? -Infinity : oldest;
    return rows(file, view).some((r) => !(typeof r.uid === "string" && uids.has(r.uid)) && uidTime(r.uid) <= t && uidTime(r.uid) >= from);
  });
}

/** R964: the store's parts brought up as the check brings a file's, so the two compare value for value; a store the
 *  check refuses compares as stored. */
function values(b: Backup): Readonly<Record<string, unknown>> {
  const c = checkBackup(new TextEncoder().encode(JSON.stringify(b)));
  return c.ok ? c.parts : Object.fromEntries(Object.entries(b.parts).map(([k, r]) => [k, r.value]));
}

/** A value as one text with each object's keys in order: two stores of the same value compare equal whatever order
 *  their keys were written in. */
export function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    typeof x === "object" && x !== null && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x,
  );
}

/** Another device's backup file not read (too big, or its read failed): its name and the device part of it. */
export interface SkippedBackup {
  readonly name: string;
  readonly device: string;
}
/** Another device's backup file: its name, the device part of it and the envelope's `made`. */
export interface OtherBackup extends SkippedBackup {
  readonly made: string;
}
export type StartResult = "none" | "offered" | "applied" | "refused";
/** How the start's outcome shows: the notice with Restore and Not now, the silent restore, a refusal's notice, and
 *  the notice of a file too big to read or whose read failed (R364; `why` holds the words). */
export interface StartUi {
  /** `differs` (R964): the parts the user makes, and `history`, that the file would change here (MADE_PARTS order). */
  offer(from: OtherBackup, checked: CheckedBackup, differs?: readonly string[]): void;
  apply(from: OtherBackup, checked: CheckedBackup): Promise<void>;
  refused(from: OtherBackup, message: string): void;
  skipped(from: SkippedBackup, why: string): void;
  /** R978f1: the notice of this device's own file over the cap, the whole line. */
  own(message: string): void;
}
