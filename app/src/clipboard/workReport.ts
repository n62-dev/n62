// SPDX-License-Identifier: GPL-3.0-or-later
// R130: the work as a readable report (owner brief 2026-11-02 sections 1.3 and 5; S25 part 1): the open view's history as
// Markdown a colleague reads and an AI parses. One block per step (a history row, R53), the marks as words (R36's line,
// whyLine), the value as the screen shows it in the user's decimal mark without digit groups, its unit and σ named as the
// standard uncertainty (must-have C decision 8: never `k = 1`). A header with the version (a preview, owner 2026-11-12),
// the date and the settings that change a value (the angle mode at export; a step computed in another mode, or in one
// not recorded, says so on its own Angle line, R130f1); one paragraph says the format (also in the format for your AI, R59).
// A value drawn in a base, or a step of a word op (R552), names the word in the header, and a signed negative one gives its decimal (R305): `0xFF` alone
// reads as 255. Saved through the save port (files.ts). Loaded on the press only (ClipActions.exportWork), never at start.
import { rowParts, rowText } from "../apps/appRow.ts";
import type { AngleUnit } from "../calc/port.ts";
import type { MarkInfo } from "../engine/format.ts";
import { t } from "../i18n/index.ts";
import { typedName } from "../render/home.ts";
import { commaResult, modeOf } from "../state/displayMode.ts";
import type { HistoryItem, Settings, View } from "../state/session.svelte.ts";
import { DEFAULT_WORD, type WordSetting } from "../state/wordSetting.ts";
import { sameWord } from "../state/wordTag.ts";
import type { SaveResult } from "./files.ts";
import { frozenInput } from "../entry/ansForm.ts";
import { entryText } from "./plaintext.ts";
import { rowSigma } from "./rowSigma.ts";
import { tc } from "./strings.ts";
import { withoutMark } from "./text.ts";
import { whyLine } from "./whyLine.ts";

/** What the report reads of the session (Session has all of it): the row as drawn, its mark, the settings. */
export interface ReportLook {
  settings: Pick<Settings, "digits" | "angle" | "format" | "decimalMark">;
  readonly decimalComma: boolean;
  display(item: HistoryItem): { text: string };
  mark(item: HistoryItem): MarkInfo | null;
  /** A row's input as drawn (the comma rule of R100). */
  input(item: HistoryItem): string;
}

const pad = (n: number): string => String(n).padStart(2, "0");
export const day = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** `n62-work-YYYY-MM-DD.md`, by the local date. */
export const reportName = (now: Date): string => `n62-work-${day(now)}.md`;

/** The format paragraph: in the report's header and in the format for your AI (views/aiFormat.md, part 3). */
export const reportAbout = (): string => tc("report.about");

/** `s` as a Markdown code span: a fence longer than any run of backticks in it, so `*`, `_` and `\` stay as typed. */
function code(s: string): string {
  const longest = Math.max(0, ...[...s.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  const space = s.startsWith("`") || s.endsWith("`") ? " " : "";
  return `${fence}${space}${s}${space}${fence}`;
}

/** One line of text: a line break inside (an error message) becomes a space. */
const line = (s: string): string => s.replace(/\s*[\r\n]+\s*/g, " ").trim();

/** A unit row's fields, read back unchecked (state/session.svelte.ts UnitRow): strings only. `input` is the request as
 *  drawn (LaTeX, units/row.ts). */
function unitOf(item: HistoryItem): { input?: string; unit?: string } {
  const u = item.units as { input?: unknown; unit?: unknown } | undefined;
  if (!u) return {};
  const str = (x: unknown): string | undefined => (typeof x === "string" && x !== "" ? x : undefined);
  const input = str(u.input);
  const unit = str(u.unit);
  return { ...(input ? { input } : {}), ...(unit ? { unit } : {}) };
}

/** A row's input as the history draws it (History.svelte drawnInput: a unit row's request, R100's comma rule), as text. */
function inputOf(item: HistoryItem, look: ReportLook): string {
  if (item.app) return rowText(item.app, look.decimalComma, (l) => entryText(l, look.decimalComma ? { decimalComma: true } : {})).input; // R368
  const u = item.status === "done" ? unitOf(item).input : undefined;
  return entryText(frozenInput(look.input(u ? { ...item, latex: u } : item), item.ans, { decimalComma: look.decimalComma }), look.decimalComma ? { decimalComma: true } : {});
}

/** σ of a row as `± σ unit`: rowSigma, the reader the CSV and LaTeX exports share (G400): a unit row's, else the σ a
 *  constant's uncertainty leaves (R40), with `E` as the Value line writes it. */
function sigmaOf(item: HistoryItem, look: ReportLook): string | null {
  const u = unitOf(item);
  const s = rowSigma(item, modeOf(item, look.settings) ?? look.settings.format, look.decimalComma);
  return s === null ? null : `± ${s}${u.unit ? ` ${u.unit}` : ""}`;
}

/** The notes the history draws under a row (History.svelte), as words. */
function notesOf(item: HistoryItem, view: ReportHead["view"]): string[] {
  const out: string[] = [];
  if (item.settingReset) out.push(t("history.settingReset"));
  const names = (item.units as { names?: unknown } | undefined)?.names;
  if (typeof names === "string" && names !== "") out.push(names);
  if (item.unitDropped) out.push(t(view === "units" ? "history.unitDroppedUnits" : "history.unitDropped")); // R1008f1: Units' own list says so in its own words
  return out;
}

const field = (name: string, text: string): string => `- ${name}: ${text}`;
/** Where a stored value a step read was stored (R1007: Units too). */
const USES = { home: "history.usesHome", cas: "history.usesCas", units: "history.usesUnits" } as const;
const VIEWS = { home: "view.home", cas: "view.cas", units: "view.units" } as const;

/** The report's head: `word` is the word base forms are drawn in (wordStore; none set: 64 bits, unsigned). */
export interface ReportHead {
  version: string;
  now: Date;
  view: View;
  word?: WordSetting;
}

/** The Value line's text: as shown, and a negative drawn in a base (two's complement, only in a signed word) followed by
 *  its decimal (R305). `based.any` is set when the row is drawn in a base. */
function valueOf(item: HistoryItem, look: ReportLook, based: { any: boolean; reads: boolean }): string {
  const shown = line(withoutMark(look.display(item).text));
  const mode = modeOf(item, look.settings);
  if ((mode !== "hex" && mode !== "bin" && mode !== "oct") || !/^0[xbo][0-9A-Fa-f]+$/.test(shown)) return code(shown);
  based.any = true;
  const n = item.rational?.n;
  return n?.startsWith("-") ? `${code(shown)} (${tc("report.inDecimal").replace("{n}", code(n))})` : code(shown);
}
const angleName = (a: AngleUnit): string => tc(a === "deg" ? "report.deg" : "report.rad");

/** The block of one step; null for a row that is no step (running, cancelled, a note). */
function step(item: HistoryItem, n: number, look: ReportLook, based: { any: boolean; reads: boolean }, word: WordSetting, view: ReportHead["view"]): string[] | null {
  if (item.status !== "done" && item.status !== "error") return null;
  const out = [`## ${tc("report.step")} ${n}`, "", field(tc("report.input"), code(line(inputOf(item, look))))];
  // R130f1: rows are not re-evaluated when the mode changes, so a step computed in another mode says which (principle 3)
  if (item.angle !== look.settings.angle) out.push(field(tc("report.angle"), item.angle ? angleName(item.angle) : tc("report.notRecorded")));
  // R552: a word op's value rests on the word it ran in; the head names it for such a step (also when no value is drawn in a base),
  // so a step run in another word says which
  if (item.readsWord && item.word) based.reads = true;
  if (item.readsWord && item.word && !sameWord(item.word, word)) out.push(field(tc("report.word"), wordName(item.word)));
  if (item.status === "error") {
    out.push(field(tc("report.error"), line(item.text)));
    return out;
  }
  if (item.app) {
    // R368: an app's row: its answers, each with the mark the app showed (apps/appRow.ts, as the row draws them)
    for (const a of rowParts(item.app, look.decimalComma).answers) out.push(field(tc("report.value"), code(`${a.name} ${a.mark} ${a.text}`)));
    return out;
  }
  const why = whyLine(item, look.mark(item), look.settings.digits);
  if (why !== null) out.push(field(tc("report.mark"), line(why)));
  out.push(field(tc("report.value"), valueOf(item, look, based)));
  const sigma = sigmaOf(item, look);
  if (sigma !== null) out.push(field(tc("report.uncertainty"), `${sigma}, ${tc("report.sigma")}`));
  if (item.uses?.length) {
    // the preview is Giac's text (a point): in the user's mark, as Session.display draws engine text
    const value = (v: string): string => (look.decimalComma ? commaResult(v, false) : v);
    const used = item.uses.map((v) => `${code(`${typedName(v.name)} = ${value(v.preview)}`)} (${t(USES[v.view])})`);
    out.push(field(tc("report.uses"), used.join(", ")));
  }
  for (const note of notesOf(item, view)) out.push(field(tc("report.note"), line(note)));
  return out;
}

const wordName = (w: WordSetting): string => tc(w.signed ? "report.wordSigned" : "report.wordUnsigned").replace("{bits}", String(w.bits));

/** The report of `items` (the open view's rows, oldest first) as Markdown; "" when no row is a step. */
export function workReport(items: readonly HistoryItem[], look: ReportLook, head: ReportHead): string {
  const blocks: string[][] = [];
  const based = { any: false, reads: false };
  const word = head.word ?? DEFAULT_WORD;
  for (const item of items) {
    const b = step(item, blocks.length + 1, look, based, word, head.view);
    if (b) blocks.push(b);
  }
  if (blocks.length === 0) return "";
  const s = look.settings;
  const time = `${day(head.now)} ${pad(head.now.getHours())}:${pad(head.now.getMinutes())}`;
  const header = [
    `n62 ${head.version} · ${tc("report.preview")}`,
    "",
    `# ${tc("report.title")}, ${time}`,
    "",
    field(tc("report.view"), t(VIEWS[head.view])),
    field(tc("report.exportAngle"), angleName(s.angle)),
    field(tc("report.digits"), String(s.digits)),
    field(tc("report.format"), t(`format.${s.format}`)),
    ...(based.any || based.reads ? [field(tc("report.word"), wordName(word))] : []),
    field(tc("report.decimalMark"), tc(s.decimalMark === "comma" ? "report.comma" : "report.point")),
    "",
    reportAbout(),
  ];
  return [header, ...blocks].map((b) => b.join("\n")).join("\n\n") + "\n";
}

const NOTICE = { saved: "export.saved", offered: "export.offered", cancelled: "export.cancelled", failed: "export.failed" } as const;

/** Saves the report of `items` through the save port and returns the notice; nothing to export says so. Never throws. */
export async function saveWork(
  items: readonly HistoryItem[],
  look: ReportLook,
  head: ReportHead,
  save: (name: string, mime: string, text: string) => Promise<SaveResult> = async (n, m, x) => (await import("./files.ts")).saveFile(n, m, x),
): Promise<string> {
  try {
    const text = workReport(items, look, head);
    if (text === "") return tc("export.nothing");
    return tc(NOTICE[await save(reportName(head.now), "text/markdown", text)]);
  } catch {
    return tc("export.failed");
  }
}
