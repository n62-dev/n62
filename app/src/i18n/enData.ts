// SPDX-License-Identifier: GPL-3.0-or-later
// R38a, R38b: the words of Settings › Data, the backup's notices and the restore. A table of its own, loaded with the
// Mode sheet's chunk (views/modeSheet.ts) and the backup code, so the start chunk does not carry it. English only so far.
export const enData = {
  "data": "Data",
  "data.value": "Backup",
  "backup.save": "Save a backup",
  "backup.saved": "Backup saved",
  "backup.offered": "Backup offered as a download",
  "backup.cancelled": "Backup cancelled",
  "backup.failed": "Could not save the backup",
  "backup.overCap": "{notice}, but it is {size} MB, over the {mb} MB a restore reads: it cannot be restored", // R978: Save a backup and Write now of a file over the cap
  // R272: the one note, once per install, when a view's history first drops its oldest row (state/dropNote.ts)
  "history.dropped": "Older rows are dropped after 200. Save a backup: Settings › Data.",
  // R127: Settings › Counters › Export the counts
  "counts.saved": "Counts saved",
  "counts.offered": "Counts offered as a download",
  "counts.cancelled": "Counts cancelled",
  "counts.failed": "Could not save the counts",
  // R96: the store's state, the level's last row, with the last backup under it
  "store.kept": "Kept on this device",
  "store.mayDelete": "Kept, but the browser may delete it: save a backup",
  "store.mayDeleteAndroid": "Kept on this device; Android may delete it when space runs low: save a backup", // R1092
  "store.notSaved": "Not saved: changes are lost when the app closes",
  "store.lastBackup": "Last backup: {date}",
  "store.lastOffered": "Last backup offered: {date}",
  // R38b: the restore (archive/r11-files.md section 3.4, 3.5)
  "restore.row": "Restore from a file",
  "restore.title": "Restore from a file",
  "restore.made": "Made {made} by version {version}",
  "restore.go": "Restore",
  "restore.cancel": "Cancel",
  "restore.none": "Tick at least one part",
  "restore.failed": "Could not restore the backup",
  "restore.undo": "Undo the restore ({time})",
  "restore.undoFailed": "Could not undo the restore",
  "restore.rows": "Home {home} · CAS {cas} · Units {units} rows",
  "restore.defs": "{n} definitions",
  "restore.keys": "{n} slots: {which}",
  "restore.digits": "{n} digits",
  "refuse.size": "Not a backup: the file is over {mb} MB",
  "refuse.utf8": "Not a backup: the file is not text",
  "refuse.json": "Not a backup; a library is imported under Settings › Data",
  "refuse.envelope": "Not an n62 backup",
  "refuse.format": "Not a backup: its format number is broken",
  "refuse.newerFormat": "Made by a newer n62 (backup format {n}; this one reads up to {max})",
  "refuse.parts": "Not a backup: it holds no parts",
  "refuse.unknown": "{part}: a part this version does not know",
  "refuse.noStamp": "{part}: no version stamp or no value",
  "refuse.stamp": "{part}: a broken version stamp",
  "refuse.newer": "{part}: made by a newer n62 (version {v}; this one reads up to {max})",
  "refuse.invalid": "{part}: holds data this version cannot read",
  "refuse.nameCap": "{part}: holds more than 1,000 names spelled differently from their letters", // G394
  "part.settings": "Settings",
  "part.view": "Open view",
  "part.place": "Open app",
  "part.entry": "Entry line",
  "part.history": "History",
  "part.defs": "Definitions",
  "part.userKeys": "Your keys",
  "part.userKeysAlpha": "Your keys' third layer (Alpha)",
  "part.unitPadCells": "Unit pad cells",
  "part.taps": "Counters",
  "part.presets": "Presets",
  "part.app.function": "Function app",
  "part.app.solve": "Solve app",
  "part.units.targets": "Unit targets",
  "part.units.letters": "Letters' last units", // R351
  "part.units.own": "Your units",
  "part.word": "Word size and sign",
  "part.rpn": "RPN stack", // R252
  "part.fmtSay": "Say the format", // R871
  "part.names": "Names", // G394: the name registry
  "names.giacOwn": "⚠ {name} is now Giac's own name", // G394: the start's re-check (state/nameStore.ts), in Vars and on read
  // R128: Settings › Data › Sync folder, its notices and the start's offer (sync/backupSync.ts)
  "sync": "Sync folder",
  "sync.web": "Android, Chrome and Edge only",
  "sync.choose": "Choose folder",
  "sync.choose.hint": "a sub-folder of Download works",
  "sync.noFolder": "None",
  "sync.mode": "On start",
  "sync.mode.offer": "Offer",
  "sync.mode.silent": "Restore silently",
  "sync.now": "Write now",
  "sync.stop": "Stop syncing",
  "sync.line": "The backup and the library file are kept. The session, Python, report and counts files: the form of these files can change until n62 says otherwise.",
  "sync.jupyter": "Jupyter opens the .py as a script; for a notebook view it needs jupytext.",
  // R183: the page's Status and Device name rows
  "sync.status": "Status",
  "sync.status.ok": "ok",
  "sync.status.queued": "queued {n}",
  "sync.status.cantAppend": "can't append",
  "sync.status.unavailable": "unavailable",
  "sync.device": "Device name",
  "sync.device.none": "made at the first write",
  "sync.device.said": "Device name: {name}",
  "sync.device.taken": "Another device in the sync folder has the name {name}",
  "sync.chosen": "Sync folder: {name}",
  "sync.cancelled": "No folder chosen",
  "sync.unavailable": "No sync folder: choose one first",
  "sync.written": "Written to the sync folder: {n} files",
  "sync.writtenOne": "Written to the sync folder: 1 file",
  "sync.unchanged": "Nothing changed since the last write",
  "sync.failed": "Could not write to the sync folder",
  "sync.stopped": "Sync stopped; the files stay in the folder",
  "sync.offer": "A newer backup from {device}, made {made}",
  "sync.differs": "Differs from this device: {parts}", // R964: the offer's line, the parts the user makes it would change
  "sync.restore": "Restore",
  "sync.notNow": "Not now",
  "sync.refused": "The backup from {device} was not restored: {why}",
  "sync.tooBig": "too big to read (over {mb} MB)", // R364: a file the start's look does not read (sync.refused's {why})
  "sync.unreadable": "the file could not be read", // R364: a read that failed in the start's look (sync.refused's {why})
  "sync.ownThere": "This device's backup is in the sync folder", // R978f1: backup.overCap's {notice}, this device's own file over the cap
  "sync.restored": "Restored the backup from {device}, made {made}, from the sync folder (Settings › Data: Undo the restore)",
  // R59: Settings › Data › Library (decisions.md S4, archive/r10-connector.md)
  "library": "Library",
  "library.value": "Import · Export",
  "library.import": "Import a library",
  "library.clipboard": "Import from the clipboard",
  "library.export": "Export the library",
  "library.format": "Copy the format for your AI",
  "library.imported": "Library imported: {added} new, {replaced} replaced, {same} unchanged; {tests} tests passed",
  "library.guard": "Tests run on plain Giac (radians, no exact-first): a guard, not a proof",
  "library.refused": "Library refused, nothing changed: {why}",
  "library.testsFailed": "tests failed: {list}",
  "library.clash": "Nothing changed: {n} of your own names would be replaced: {list}",
  "library.clashItem": "{name} (line {line})",
  "library.failure": "line {line}: {expr} gave {got}",
  "library.gaveError": "an error",
  "library.then": "{first}. {then}",
  "library.clashTitle": "Replace your own names?",
  "library.replace": "Replace and import",
  "library.cancel": "Cancel",
  "library.noEngine": "The library needs the engine, which is not running",
  "library.failed": "Could not import the library",
  "library.unreadable": "Could not read the file",
  "library.noClip": "Could not read the clipboard",
  "library.emptyClip": "The clipboard holds no text",
  "library.nothing": "No definitions to export",
  "library.saved": "Library saved",
  "library.offered": "Library offered as a download",
  "library.cancelled": "Library export cancelled",
  "library.saveFailed": "Could not save the library",
  "library.left": "{n} left out (assumptions, and decimals in the backup only): {list}",
  "library.formatCopied": "Format copied: paste it into your AI chat",
  "library.copyFailed": "Could not copy the format",
  // R193: Shift + −, the Base menu (views/baseSheet.ts)
  "base.title": "Base",
  "base.notInteger": "Only integers can be shown in a base",
  // R305: the word in force (Settings › Numbers › Word, R194), and a negative in an unsigned word
  "base.noFit": "Does not fit the {bits}-bit {sign} word",
  "base.signed": "signed",
  "base.unsigned": "unsigned",
  "base.needsSigned": "A negative number needs a signed word: Settings › Numbers › Word",
  // R184: the labelled result sheet of linreg and stats1 (views/statSheet.ts); a row inserts its value as a chip
  "stat.linreg": "Linear regression",
  "stat.slope": "Slope",
  "stat.intercept": "Intercept",
  "stat.r2": "r²",
  "stat.stats1": "Statistics",
  "stat.n": "n",
  "stat.mean": "Mean",
  "stat.sample": "Sample s (n−1)",
  "stat.population": "Population s (n)",
  "stat.min": "Min",
  "stat.max": "Max",
} as const;

export type DataKey = keyof typeof enData;

export function dataText(key: DataKey, vars?: Readonly<Record<string, string | number>>): string {
  const m: string = enData[key];
  return vars ? m.replace(/\{(\w+)\}/g, (all, k: string) => String(vars[k] ?? all)) : m;
}

/** A time as Settings › Data and the restore sheet show it (R38b): local `YYYY-MM-DD HH:MM`, or the text itself when it
 *  is not a time. */
export function shownTime(t: string | number): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return String(t);
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
