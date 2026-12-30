// SPDX-License-Identifier: GPL-3.0-or-later
// A history row read back from IndexedDB (split out of session.svelte.ts by R98): its fields are kept when they have
// their shape, else dropped. The history's start read and the stored Undo copy of Clear and Delete (removedRows.ts) use it.
import { readValueFacts } from "../engine/readFacts.ts";
import type { ComplexValue, PrecisionFacts } from "../engine/format.ts";
import { validChips } from "../input/chips.ts";
import { stampedAns } from "../entry/ansLegacy.ts";
import { isFormStep, type ResultFacts } from "./fmtModes.ts";
import { FULL_LIMIT, HISTORY_LIMIT, ITEMS_LIMIT, rowUid } from "./results.ts";
import { validAppRow } from "./appRowCheck.ts";
export { validAppRow }; // R368: the backup check and the apps' put path ask the reader's rule (state/appRowCheck.ts)
import { MAX_DIGITS, type AnsSnapshot, type HistoryItem, type UsedValue, type View } from "./session.svelte.ts";
export { movedUnits } from "./unitsMove.ts"; // R1007: the session reads it with the rows' reader (this chunk)

/** A stored `word` (G211) when whole: the rule of wordSetting.ts validWord, repeated so this chunk does not import that
 *  module (the shared import hoisted it into the start chunk, +40 B gzip); word.test.ts runs both on one table. */
function storedWord(x: unknown): HistoryItem["word"] {
  const w = x as { bits?: unknown; signed?: unknown } | null;
  const ok = typeof w === "object" && w !== null && !Array.isArray(w) && Object.keys(w).length === 2;
  return ok && typeof w.signed === "boolean" && [8, 16, 32, 64].includes(w.bits as number) ? { bits: w.bits as 8, signed: w.signed } : undefined;
}

/** A stored `uses` read back from IndexedDB: the well-formed entries only. */
function validUses(x: unknown): UsedValue[] | undefined {
  const ok = (Array.isArray(x) ? (x as Partial<UsedValue>[]) : []).filter(
    (u): u is UsedValue => typeof u?.name === "string" && typeof u.preview === "string" && (u.view === "home" || u.view === "cas" || u.view === "units"),
  );
  return ok.length ? ok : undefined;
}

/** G213f1: a stored `ans` or `reads` entry when whole (a value and its exactness; a name for `reads`). */
const keptValue = (x: unknown): x is { value: string; exact: boolean } =>
  typeof x === "object" && x !== null && typeof (x as { value?: unknown }).value === "string" && typeof (x as { exact?: unknown }).exact === "boolean";
/** G213f1: stored `reads`, whole or not at all (one entry dropped would make a name the row read look unread). */
function validReads(x: unknown): HistoryItem["reads"] {
  const ok = Array.isArray(x) && x.every((d) => keptValue(d) && typeof (d as { name?: unknown }).name === "string" && d.value.length <= FULL_LIMIT);
  return ok ? (x as NonNullable<HistoryItem["reads"]>).map(({ name, value, exact }) => ({ name, value, exact })) : undefined;
}

/** G642: a stored Ans snapshot. Its value within FULL_LIMIT, else none (as before G642); the chip's fields by the chip's
 *  own check (chips.ts validChips; one it refuses whole, as an exact value with σ, leaves `value` and `exact`, as before);
 *  `shown` a string within FULL_LIMIT (R963: in the fixed form with its stamp; one stored before is given both, ansLegacy.ts) and `from` a uid, each dropped alone when it fails. A row stored before G642 has
 *  only `value` and `exact` and keeps them. */
function validAns(x: unknown): AnsSnapshot | undefined {
  if (!keptValue(x) || x.value.length > FULL_LIMIT) return undefined;
  const { shown, from, fixed } = x as { shown?: unknown; from?: unknown; fixed?: unknown };
  return {
    ...(validChips({ "res:0": x })?.["res:0"] ?? { value: x.value, exact: x.exact }),
    ...(typeof shown === "string" && shown.length <= FULL_LIMIT ? stampedAns(shown, fixed, x.value) : {}),
    ...(typeof from === "string" && /^[^\s{}\\]{1,64}$/.test(from) ? { from } : {}),
  };
}

/** Stored facts read back from IndexedDB, through the one mapping for stored facts (readValueFacts: an item stored
 *  before G76 says `exactRational`): kept when they have the shape, else dropped (the item then shows no mark). F677: a
 *  list's braces are kept too; a row an older reader saved again has lost them, and its `full` still says `list[`. */
function validFacts(x: unknown, full: unknown): ResultFacts | undefined {
  if (!x || typeof x !== "object") return undefined;
  const f = x as Record<string, unknown>;
  const exactKey = (o: Record<string, unknown>): boolean => typeof (o["exact"] ?? o["exactRational"]) === "boolean";
  const facts = readValueFacts(f);
  if (!facts || !exactKey(f) || f["reliableDigits"] === undefined) return undefined;
  const d = f["digits"];
  if (d !== undefined && !(typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 1000)) return undefined;
  const items = f["items"];
  if (items !== undefined && (!Array.isArray(items) || items.length > ITEMS_LIMIT)) return undefined;
  const els: PrecisionFacts[] = [];
  for (const it of Array.isArray(items) ? (items as unknown[]) : []) {
    const e = it && typeof it === "object" ? (it as Record<string, unknown>) : null;
    const ef = e && exactKey(e) ? readValueFacts(e) : null;
    if (!e || !ef) return undefined;
    els.push({ ...ef, ...(e["value"] ? { value: e["value"] as ComplexValue } : {}) });
  }
  const braces = f["braces"] === true || (f["shape"] === undefined && typeof full === "string" && full.startsWith("list["));
  return {
    ...facts,
    ...(d !== undefined ? { digits: d } : {}),
    ...(Array.isArray(items) ? { items: els } : {}),
    ...(f["shape"] !== undefined ? { shape: f["shape"] as [number, number] } : {}),
    ...(braces ? { braces: true as const } : {}),
  };
}

/** A stored history item with a fresh id; chip fields that do not have their shape are dropped. G211: so are the job's
 *  (`giac` as `full`, `angle`, `digits` as the setting allows, `word` as R194's record, `at`); the uid is kept, and a row
 *  stored without one (before G211) is given one here (the session writes it back). */
export function restoredItem(i: HistoryItem, id: number): HistoryItem {
  const { chips, full, fullExact, drawn, exactShown, facts, uses, defsUsed, settingReset, uid, giac, angle, typedIn, readsAngle, readsWord, digits, word, at, ans, reads, app, asWritten, ...rest } = i as HistoryItem & { form?: unknown };
  const { form, ...base } = rest;
  const out: HistoryItem = { ...base, id, uid: typeof uid === "string" && uid !== "" ? uid : rowUid(id) };
  if (typeof giac === "string" && giac.length <= FULL_LIMIT) out.giac = giac;
  if (angle === "rad" || angle === "deg") out.angle = angle;
  if (readsAngle === true) out.readsAngle = true; // R265
  if (readsWord === true) out.readsWord = true; // R552
  if ((typedIn === "rad" || typedIn === "deg") && typedIn !== out.angle) out.typedIn = typedIn; // R265
  if (typeof digits === "number" && Number.isInteger(digits) && digits >= 1 && digits <= MAX_DIGITS) out.digits = digits;
  const w = storedWord(word);
  if (w) out.word = w;
  if (typeof at === "number" && Number.isFinite(at)) out.at = at;
  if (isFormStep(form)) out.form = form;
  const f = validFacts(facts, full);
  if (f) out.facts = f;
  if (asWritten === true) out.asWritten = true; // G914
  const c = validChips(chips);
  if (c) out.chips = c;
  const u = validUses(uses);
  if (u) out.uses = u;
  const du = validUses(defsUsed); // G212
  if (du) out.defsUsed = du;
  if (settingReset === true) out.settingReset = true;
  const a = validAns(ans);
  if (a) out.ans = a;
  const rd = validReads(reads);
  if (rd) out.reads = rd;
  if (typeof full === "string" && full.length <= FULL_LIMIT) {
    out.full = full;
    out.fullExact = fullExact === true;
  }
  if (typeof drawn === "string" && drawn.length <= FULL_LIMIT) out.drawn = drawn;
  if (typeof exactShown === "string" && exactShown.length <= FULL_LIMIT) out.exactShown = exactShown;
  const r = validAppRow(app); // R368 (restoredLists drops a row whose `app` fails)
  if (r) out.app = r;
  return out;
}

/** The stored history's rows read back (Session.restoreHistory): per view the finished ones with their entry (R368: and an
 *  app's row only when whole, apps/appRow.ts validAppRow), the last
 *  HISTORY_LIMIT, each by restoredItem with the next id (`id`; Home's first, then CAS's and Units'). `gained`: a row had no uid and got one
 *  here (G211), so the session writes the history back and the row keeps it. Here, not in the session: the start chunk. */
export function restoredLists(hist: { home?: HistoryItem[]; cas?: HistoryItem[]; units?: HistoryItem[] }, id: () => number): Record<View, HistoryItem[]> & { gained: boolean } {
  let gained = false;
  const keep = (xs: HistoryItem[] | undefined): HistoryItem[] =>
    (xs ?? [])
      .filter((i) => (i.status === "done" || i.status === "error") && typeof i.latex === "string" && (i.app === undefined || validAppRow(i.app) !== undefined))
      .slice(-HISTORY_LIMIT)
      .map((i) => {
        const out = restoredItem(i, id());
        gained ||= out.uid !== i.uid;
        return out;
      });
  const home = keep(hist.home);
  const cas = keep(hist.cas);
  return { home, cas, units: keep(hist.units), gained }; // (R1007: Units' list, after movedUnits)
}
