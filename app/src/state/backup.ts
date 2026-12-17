// SPDX-License-Identifier: GPL-3.0-or-later
// The backup (R11 section 3, docs/04 6.2): one JSON file with each stored key's record as stored, stamp included, and
// the check a restore runs on it before it writes anything (R38b, r11 section 3.4). Loaded only when the user saves or
// restores one (never in the start chunk).
import { isBarSlot } from "../apps/registry.ts";
import { validAppRow } from "./storedItem.ts";
import { validDefs } from "../engine/defsCheck.ts";
import { dataText, enData, type DataKey } from "../i18n/enData.ts";
import { KeyboardSpecError, keyboard, parseAction } from "../keyboard/keyboard.ts";
import { USER_LAYERS } from "../keyboard/userKeys.svelte.ts";
import { defaultLook, validLook } from "../theme/look.ts";
import { lettersOk, UNIT_LETTERS } from "../units/letters.ts";
import { recordOk, UNITS_OWN } from "../units/ownRecord.ts";
import { CELL_KEYS } from "../units/userCells.svelte.ts";
import { isFmtMode, normalizeCycle } from "./displayMode.ts";
import { isObject } from "./guards.ts";
import { migratePresetKeys, PRESETS_KEY, renamedLook, renamedLooks } from "./presetRecord.ts";
import { DATA_VERSION, kvSet, unstamp, type Migrations } from "./storage.ts";
import { MIGRATIONS } from "./migrations.ts";
import { HISTORY_LIMIT } from "./results.ts";
import { HAPTIC_MS_RANGE, MAX_DIGITS } from "./session.svelte.ts";
import { kvGetRaw, type RawRecord } from "./storageRaw.ts";
import { NAMES_KEY, NAMES_SINCE, namesOk, namesRefusal } from "./namesRecord.ts";
import { PLACES } from "./unitsMove.ts";

/** The keys a backup holds (docs/04 6.2). A new key joins by being added here; the unit test fails until it is here or
 *  in LEFT_OUT. */
export const BACKUP_KEYS: readonly string[] = [
  "settings",
  "view",
  "place",
  "entry",
  "history",
  "defs",
  "userKeys",
  "userKeysAlpha", // R821: the free keys' third layer, a boolean (keyboard/userKeys.svelte.ts)
  "unitPadCells",
  "taps",
  "presets",
  "app.function",
  "app.solve",
  "units.targets",
  UNIT_LETTERS, // R351: the last unit per letter (units/letters.ts)
  UNITS_OWN,
  "word",
  "rpn", // R252: the RPN stack (entry/rpnStore.ts)
  "fmtSay", // R871: Say the format on each Fmt press (state/fmtSay.svelte.ts)
  NAMES_KEY, // G394: the name registry (state/names.ts); a file without it is seeded at the next start
];

/** R964: the parts the user makes. "Restore silently" (sync/backupSync.ts) applies another device's file unasked only
 *  while it holds each of them as the store does (or the store has none); else it offers the file and names them. A new
 *  BACKUP_KEYS key joins this list or SILENT_PARTS (backupSync.test.ts fails until it does); `history` is in neither:
 *  its own rule (sawRows, removedHere). `names` (G394): the registry holds how the user spelled the names they stored. */
export const MADE_PARTS: readonly string[] = ["app.function", "app.solve", UNITS_OWN, "unitPadCells", "userKeys", "userKeysAlpha", "presets", "defs", "rpn", NAMES_KEY];
/** R964: the parts "Restore silently" applies whatever this device holds: two devices' open view, kept line, settings and
 *  counts differ on nearly every start. */
export const SILENT_PARTS: readonly string[] = ["settings", "taps", "view", "place", "entry", "word", "fmtSay", "units.targets", UNIT_LETTERS];

/** Parts an older app wrote that this one no longer keeps: an old file's part is skipped, never refused (R122;
 *  `units.history`: unit results are Home rows since R63). */
export const DROPPED: readonly string[] = ["units.history"];

/** Keys of docs/04 6.2 that stay out: `defsStarts` is per install (restored, it could make the engine skip the replay,
 *  G19); `backup.undo` (R38b) is the restore's own safety copy; `tipsSeen` (R15c4) and `hintsSeen` (R882) belong to this install: a restore
 *  on a new one shows the first-start tips and the one-time hints once; `backup.last` (R96) is when this install last saved one, and
 *  `backup.offered` (R122) when it last offered one as a web download; `uses` (R53) is the results mode's removal-test
 *  count, which judges this install's use (decisions.md P16); `historyDropNoted` (R272) is the note that history drops
 *  rows past 200, said once per install; `sync.queue` (G219) holds the lines this install has not yet written to its
 *  sync folder: restored on another device they would be written there, under that device's name; `sync` (R128) holds this install's sync folder page: "On start", the last other device's
 *  backup read, and the device name its files carry (sync/record.ts); `folder.web` (A231) is this browser's handle of
 *  its sync folder. */
export const LEFT_OUT: readonly string[] = ["defsStarts", "backup.undo", "tipsSeen", "hintsSeen", "backup.last", "backup.offered", "uses", "bar-uses", "historyDropNoted", "sync.queue", "sync", "folder.web"];

export interface Backup {
  "n62-backup": 1;
  dataVersion: number;
  made: string;
  parts: Record<string, RawRecord>;
}

/** The raw read the backup needs: the record as stored, or undefined. */
export type RawReader = (key: string) => Promise<RawRecord | undefined>;

/** The envelope with the parts that are present, in BACKUP_KEYS order. */
export async function makeBackup(read: RawReader, now: Date): Promise<Backup> {
  const parts: Record<string, RawRecord> = {};
  for (const key of BACKUP_KEYS) {
    const rec = await read(key);
    if (rec !== undefined) parts[key] = key === "history" ? withoutUndo(rec) : rec;
  }
  return { "n62-backup": 1, dataVersion: DATA_VERSION, made: now.toISOString(), parts };
}

/** The history record without its Undo copy of Clear and Delete (R98): rows the user removed never leave the device in
 *  a backup, and a restored history starts with no Undo (the check refuses a history part that holds one). */
function withoutUndo(rec: RawRecord): RawRecord {
  const v = rec.value;
  if (typeof v !== "object" || v === null || !("undo" in v)) return rec;
  const rest: Record<string, unknown> = { ...(v as Record<string, unknown>) };
  delete rest["undo"];
  return { ...rec, value: rest };
}

/** `n62-backup-YYYY-MM-DD.json`, by the local date. */
export function backupName(now: Date): string {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `n62-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

/** Settings › Data › Save a backup: makes the file, hands it to the file port, notes the time of a saved one
 *  (`backup.last`, R96) or of a web download that was only offered (`backup.offered`, R122: the browser does not say
 *  whether it saved the file), and returns the notice to show. */
export async function saveBackup(now: Date = new Date()): Promise<string> {
  try {
    const text = JSON.stringify(await makeBackup(kvGetRaw, now));
    const { saveFile } = await import("../clipboard/files.ts");
    const result = await saveFile(backupName(now), "application/json", text);
    if (result === "saved") await kvSet("backup.last", now.toISOString()); // Settings › Data's "Last backup" (R96)
    if (result === "offered") await kvSet("backup.offered", now.toISOString()); // "Last backup offered" (R122)
    const notice = { saved: "backup.saved", offered: "backup.offered", cancelled: "backup.cancelled", failed: "backup.failed" } as const;
    // R978: a file over the cap is written all the same, and the notice says no restore reads it
    return result === "saved" || result === "offered" ? overCap(dataText(notice[result]), byteSize(text)) : dataText(notice[result]);
  } catch {
    return dataText("backup.failed");
  }
}

// ---- the restore's check (R38b, archive/r11-files.md section 3.4)

/** The file format this app reads (the envelope's own number; the parts carry their own stamps). */
export const BACKUP_FORMAT = 1;
/** A restore refuses a larger file, so a wrong pick (a video) is never read: twice today's worst case, rounded up to
 *  whole MiB (R364). `node tools/probes/backup-file.mjs --size`: 200 + 200 history rows with every text at its cap,
 *  `giac`, `ans` and one `reads` entry at FULL_LIMIT each, and 500 definitions at theirs: 4,531,699 B (history
 *  4,248,797, defs 281,772); 2 × 4,531,699 = 9,063,398 ≤ 9 MiB = 9,437,184. (r11 section 3.3's 1.98 MB knew no
 *  `giac`, `ans` or `reads`.) A row that reads many stored names (`reads`, up to 40) can pass it: not a row the cap
 *  is set on. R1007: Units' list, a third 200 rows at the same cap,
 *  makes the worst case 4,248,797 × 1.5 + 281,772 = 6,654,968 B (derived, not measured): still under the cap, which is 1.4 times it, no longer twice (decisions.md, Needs the user). */
export const MAX_BACKUP_BYTES = 9 * 1024 * 1024;
/** A text's size in bytes as UTF-8, as a file holds it. */
export const byteSize = (text: string): number => new TextEncoder().encode(text).length;
/** R978: the one size check of a backup this app writes (Save a backup and the sync folder's leave): a file of `bytes`
 *  over MAX_BACKUP_BYTES is written all the same (never refused at write), and its notice gets its size and the cap in
 *  words, since no restore, and no start look of the sync folder, reads it back; at the cap or under it the notice is
 *  as it was. The size in MB is rounded up to a tenth, so it never reads as the cap. */
export function overCap(notice: string, bytes: number): string {
  if (bytes <= MAX_BACKUP_BYTES) return notice;
  return dataText("backup.overCap", { notice, size: (Math.ceil((bytes / (1024 * 1024)) * 10) / 10).toFixed(1), mb: MAX_BACKUP_BYTES / (1024 * 1024) });
}
/** The refusal of a file over MAX_BACKUP_BYTES, the cap in MB in its words. */
export const tooBig = (): string => dataText("refuse.size", { mb: MAX_BACKUP_BYTES / (1024 * 1024) });
const FORMAT = "n62-backup";
const STAMP = "@n62";
/** The envelope's marker and the parts' stamp field before the name N62 (R138): a file that holds them reads the same
 *  (the format number stays 1); the writer writes only FORMAT and STAMP. */
const OLD_FORMAT = "pascaline-backup";
const OLD_STAMP = "@pascaline";
/** A part's stamp field: the new one, else the old one. */
const stampField = (rec: Record<string, unknown>): string => (STAMP in rec ? STAMP : OLD_STAMP);

/** JSON with sorted keys: two values are the same data whatever order their fields were written in. */
const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) => (isObject(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const isCount = (n: unknown): boolean => typeof n === "number" && Number.isInteger(n) && n >= 0;

/** Per key id and layer: null (an emptied slot) or a binding the reader keeps. */
function slotsOk(v: unknown, ids: readonly string[], layers: readonly string[], binding: (b: Record<string, unknown>) => boolean): boolean {
  if (!isObject(v)) return false;
  return Object.entries(v).every(
    ([id, slots]) => ids.includes(id) && isObject(slots) && Object.entries(slots).every(([l, b]) => layers.includes(l) && (b === null || (isObject(b) && binding(b)))),
  );
}
const text = (x: unknown): boolean => typeof x === "string" && x !== "";
/** UserKeys' load check of a slot's action (keyboard/userKeys.svelte.ts `valid`): the keypad's own parser. */
function actionOk(a: unknown): boolean {
  try {
    parseAction(a, "backup");
    return true;
  } catch (e) {
    if (e instanceof KeyboardSpecError) return false;
    throw e;
  }
}
const bool = (x: unknown): boolean => typeof x === "boolean";
const whole = (x: unknown, lo: number, hi: number): boolean => typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;
/** An object whose every field has a rule that keeps it; a field it lacks is not checked. Own rules only: JSON.parse
 *  makes `"__proto__"` an ordinary key, and `rules["__proto__"]` would be Object.prototype (not a function). */
const fields = (x: unknown, rules: Readonly<Record<string, (v: unknown) => boolean>>): boolean =>
  isObject(x) && Object.entries(x).every(([k, v]) => Object.hasOwn(rules, k) && rules[k]?.(v) === true);

/** The settings fields `migrateSettings` reads and the values it keeps as they are; any other value it resets. A
 *  preset's apply checks each field it holds with them too (R88, state/presets.svelte.ts). */
export const SETTING_RULES: Readonly<Record<string, (x: unknown) => boolean>> = {
  angle: (x) => x === "rad" || x === "deg",
  format: (x) => x === "std" || x === "sci" || x === "eng" || x === "pfx",
  entry: (x) => x === "textbook" || x === "line" || x === "rpn", // R253
  decimalMark: (x) => x === "point" || x === "comma",
  digits: (x) => whole(x, 1, MAX_DIGITS),
  fixDecimals: (x) => whole(x, 0, 12),
  uncertainty: (x) => x === "sigma" || x === "muted" || x === "round", // R40, R884
  marks: (x) => x === "muted" || x === "colour" || x === "reason", // R124
  groupSep: (x) => x === "thin" || x === "apos" || x === "comma", // R125
  barSlot: isBarSlot, // R782
  chipSplit: bool, // R1039
  fmtCycle: (x) => Array.isArray(x) && canon(normalizeCycle(x.filter(isFmtMode))) === canon(x),
  // R122: the nested groups check the fields they hold; a field missing (an older file) is filled by migrateSettings
  // at the next start, as it fills one missing from a stored record. A field this version does not know is a fault.
  haptics: (x) => fields(x, { on: bool, strength: (v) => whole(v, 0, 100), ms: (v) => whole(v, HAPTIC_MS_RANGE.min, HAPTIC_MS_RANGE.max), click: bool }),
  look: (x) => isObject(x) && Object.entries(validLook(x, defaultLook())).every(([k, v]) => !(k in x) || x[k] === v) && Object.keys(x).every((k) => Object.hasOwn(defaultLook(), k)),
};

/** state/presetRecord.ts readPresets, strict: the record keeps every preset (a whole id, a name, groups as a non-empty
 *  object of objects; no id or name, by nameKey, twice), `active` names one of them or is null, `next` is past every id.
 *  (Written before checkBackup imported presetRecord.ts for migratePresetKeys, R88f1, which made it a chunk of its own
 *  on the Mode sheet's preload list in the start chunk; presets.test.ts runs both on the same values.) */
function presetsOk(v: unknown): boolean {
  if (!isObject(v) || !Array.isArray(v["presets"])) return false;
  const ids = new Set<number>();
  const names = new Set<string>();
  for (const p of v["presets"] as unknown[]) {
    if (!isObject(p) || !whole(p["id"], 1, Number.MAX_SAFE_INTEGER) || !text(p["name"]) || !isObject(p["groups"])) return false;
    const groups = Object.values(p["groups"]);
    const name = String(p["name"]).trim().toLocaleLowerCase();
    if (name === "" || groups.length === 0 || !groups.every(isObject) || ids.has(p["id"] as number) || names.has(name)) return false;
    ids.add(p["id"] as number);
    names.add(name);
  }
  return (v["active"] === null || ids.has(v["active"] as number)) && whole(v["next"], Math.max(0, ...ids) + 1, Number.MAX_SAFE_INTEGER);
}

/** R252: a stack's levels as entry/rpnStore.ts stores them, checked by shape (a string uid and shown, a chip object, an
 *  inputs array of strings); the reader drops a level whose chip or inputs it cannot keep, as it does at the start. */
const levelOk = (l: unknown): boolean =>
  isObject(l) && text(l["uid"]) && typeof l["shown"] === "string" && isObject(l["chip"]) && Array.isArray(l["inputs"]) && l["inputs"].every((i) => typeof i === "string");

/** Each key's validator. */
export type Validators = Readonly<Record<string, (value: unknown) => boolean>>;

/**
 * The validators: for each key the check the app runs when it reads that key at start, made strict, so that a row or a
 * field the start would drop is a fault (a restore never loses data silently). Settings: `migrateSettings` keeps every
 * field the part holds. History: `restoreHistory`'s filter (finished rows with their LaTeX, an app's row whole, R368, at most
 * HISTORY_LIMIT per view, Units' too: R1007), and no Undo copy (R98: never exported). Definitions: the log's load check (`validDefs`) keeps every entry. Your keys and the unit pad cells: known keys
 * and layers, each slot null or a binding their reader keeps. The taps and the presets: their load check (presets:
 * state/presetRecord.ts; a held setting the app cannot read is left alone when the preset is applied, as there). Keys whose start reads field by
 * field with defaults (the apps, the place) and the units keys are checked by type.
 */
export const VALIDATORS: Validators = {
  settings: (v) => isObject(v) && Object.entries(SETTING_RULES).every(([k, ok]) => !(k in v) || ok(v[k])),
  view: (v) => v === "home" || v === "cas" || v === "units", // R1008: the app left in Units stores "units"
  place: isObject,
  entry: (v) => v === null || (isObject(v) && (v["view"] === "home" || v["view"] === "cas") && typeof v["latex"] === "string" && (v["units"] === undefined || (isObject(v["units"]) && typeof v["units"]["latex"] === "string"))), // R1008: Units' line beside
  history: (v) =>
    isObject(v) &&
    !("undo" in v) && // R98: a backup never holds the Undo copy of Clear or Delete (makeBackup leaves it out)
    PLACES.every((view) => {
      const xs = v[view]; // (R1007: Units' list too; a file from before holds its unit rows in Home, the start moves them)
      return (
        xs === undefined ||
        (Array.isArray(xs) &&
          xs.length <= HISTORY_LIMIT &&
          xs.every((i: unknown) => isObject(i) && (i["status"] === "done" || i["status"] === "error") && typeof i["latex"] === "string" && (i["app"] === undefined || validAppRow(i["app"]) !== undefined)))
      );
    }),
  defs: (v) => Array.isArray(v) && validDefs(v).length === v.length,
  userKeys: (v) =>
    slotsOk(
      v,
      keyboard.keys.filter((k) => k.user).map((k) => k.id), // USER_KEY_IDS
      USER_LAYERS,
      (b) => text(b["label"]) && actionOk(b["action"]),
    ),
  userKeysAlpha: bool, // R821
  unitPadCells: (v) =>
    slotsOk(v, CELL_KEYS, ["tap", "up", "down"], (b) => text(b["unit"]) && (b["prefix"] === undefined || text(b["prefix"])) && (b["label"] === undefined || text(b["label"]))),
  taps: (v) => isObject(v) && isCount(v["shift"]) && isCount(v["alpha"]) && typeof v["since"] === "string" && (v["presses"] === undefined || isCount(v["presses"])) && (v["presets"] === undefined || isCount(v["presets"])) && (v["keys"] === undefined || (isObject(v["keys"]) && Object.values(v["keys"]).every(isCount))), // keys: R127, absent before
  presets: presetsOk,
  "app.function": isObject,
  "app.solve": isObject,
  "units.targets": (v) => typeof v === "object" && v !== null,
  [UNIT_LETTERS]: lettersOk, // R351: an object of slots, as its read keeps them
  [UNITS_OWN]: recordOk, // G234: `{ units: [{ name, factor, of }] }` as strict as the start's read (units/ownRecord.ts)
  rpn: (v) => isObject(v) && Array.isArray(v["levels"]) && v["levels"].every(levelOk), // R252
  fmtSay: bool, // R871: the switch (fmtSay.svelte.ts reads anything else as off)
  [NAMES_KEY]: namesOk, // G394: the registry's own check (engine/nameRegistry.ts validate), or null: seed at the next start
  word: (v) => isObject(v) && Object.keys(v).length === 2 && fields(v, { bits: (n) => n === 8 || n === 16 || n === 32 || n === 64, signed: bool }), // R194: both fields, a size of 8, 16, 32 or 64, a boolean sign (the same rule as wordSetting.ts validWord, the start's check; word.test.ts runs both on one table; this file stays off its chunk)
};

/** A file that passed: its envelope's facts and each part's value, brought up to DATA_VERSION. */
export interface CheckedBackup {
  readonly ok: true;
  readonly made: string;
  readonly dataVersion: number;
  readonly parts: Readonly<Record<string, unknown>>;
}
/** A refused file: the message to show and the part it names, if any. */
export interface RefusedBackup {
  readonly ok: false;
  readonly message: string;
  readonly part?: string;
}

/** A part's name as the sheet and the messages show it. */
export const partName = (key: string): string => (`part.${key}` in enData ? dataText(`part.${key}` as DataKey) : key);

/**
 * r11 section 3.4, in order: the first fault refuses the whole file, with its message and the part it names, and
 * nothing is written. The probe's `check` (tools/probes/backup-file.mjs) plus step 5: each part through `unstamp` and
 * its key's validator (VALIDATORS; a key without one is refused). The presets part's keys groups go through the steps
 * of their own keys from the part's stamp too (migratePresetKeys, as the model's open does): restored, the part is
 * stamped as current, and nothing runs those steps later. `steps`: the migration steps (tests); MIGRATIONS by default.
 */
export function checkBackup(bytes: Uint8Array, validators: Validators = VALIDATORS, steps: Migrations = MIGRATIONS): CheckedBackup | RefusedBackup {
  const no = (key: DataKey, part?: string, vars: Record<string, string | number> = {}): RefusedBackup => ({
    ok: false,
    message: dataText(key, { ...vars, ...(part === undefined ? {} : { part: partName(part) }) }),
    ...(part === undefined ? {} : { part }),
  });
  if (bytes.length > MAX_BACKUP_BYTES) return { ok: false, message: tooBig() };
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return no("refuse.utf8");
  }
  let f: unknown;
  try {
    f = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    return no("refuse.json");
  }
  if (!isObject(f) || !(FORMAT in f || OLD_FORMAT in f)) return no("refuse.envelope");
  const format = f[FORMAT in f ? FORMAT : OLD_FORMAT];
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) return no("refuse.format");
  if (format > BACKUP_FORMAT) return no("refuse.newerFormat", undefined, { n: format, max: BACKUP_FORMAT });
  const parts = f["parts"];
  if (!isObject(parts)) return no("refuse.parts");
  for (const key of DROPPED) delete parts[key]; // an older app's part this one no longer keeps (R122)
  for (const [key, rec] of Object.entries(parts)) {
    if (!BACKUP_KEYS.includes(key)) return no("refuse.unknown", key);
    if (!isObject(rec) || !(STAMP in rec || OLD_STAMP in rec) || !("value" in rec)) return no("refuse.noStamp", key);
    const v = rec[stampField(rec)];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) return no("refuse.stamp", key);
    if (v > DATA_VERSION) return no("refuse.newer", key, { v, max: DATA_VERSION });
  }
  const up = (k: string, stored: unknown): unknown => unstamp(k, stored, steps).value;
  const values: Record<string, unknown> = {};
  // G394: the envelope says whether the file was made before the name registry (a part's own stamp does not: a record
  // read lazily, Solve's or the unit view's, keeps the stamp it was stored with until it is read again)
  const dataVersion = typeof f["dataVersion"] === "number" ? f["dataVersion"] : 0;
  for (const [key, rec] of Object.entries(parts)) {
    let value: unknown;
    try {
      const from = (rec as Record<string, unknown>)[stampField(rec as Record<string, unknown>)] as number;
      value = up(key, { [STAMP]: from, value: (rec as Record<string, unknown>)["value"] }); // an old stamp, as the store's own (R138)
      if (key === PRESETS_KEY) value = renamedLooks(migratePresetKeys(value, from, (k, v, at) => up(k, { [STAMP]: at, value: v })));
      if (key === "settings" && isObject(value) && "look" in value) value = { ...value, look: renamedLook(value["look"]) }; // R138
    } catch {
      return no("refuse.invalid", key); // a migration step that cannot read the value
    }
    if (!validators[key]?.(value)) return no(key === NAMES_KEY && namesRefusal(value) === "cap" ? "refuse.nameCap" : "refuse.invalid", key);
    values[key] = value;
  }
  // G394: a file made before the registry (its envelope's dataVersion) restores its names through the seed: null, seeded
  // at the next start; a newer file without the part (unticked, or the AI format's keys alone) leaves the registry as it is
  if (dataVersion < NAMES_SINCE && !(NAMES_KEY in values)) values[NAMES_KEY] = null;
  return { ok: true, made: typeof f["made"] === "string" ? f["made"] : "", dataVersion, parts: values };
}
