// SPDX-License-Identifier: GPL-3.0-or-later
// English strings of Copy, Paste and Share. They sit beside the code, which loads on first use (not in the start
// chunk, docs/04 section 8.3); the keyboard legends (key.select, key.deselect) stay in i18n/en.ts.
const clip = {
  "clip.title": "History", // R879: ☰ in Home and CAS acts on the history
  "clip.deleteLast": "Delete the last row",
  "clip.deletePicked": "Delete the picked row",
  "clip.emptyHistory": "Nothing in the history yet: these act on it once there is one.",
  "clip.copy": "Copy",
  "clip.copyAs": "Copy as", // R939: ☰ row 5
  "clip.subInput": "Input", // R939: the one row of Copy as › with the input lit
  "clip.asShown": "Copy as shown",
  "clip.exact": "Copy exact",
  "clip.latex": "Copy LaTeX",
  "clip.subFull": "Full value",
  "clip.subShown": "As shown",
  "clip.subExact": "Exact",
  "clip.subLatex": "LaTeX",
  "clip.subPython": "Python",
  "clip.working": "Still working",
  "clip.paste": "Paste",
  "clip.share": "Share session",
  "clip.clear": "Clear history",
  "clip.toHome": "The number into Home", // R1008: ☰ row 6 on a picked Units row (as the unit view's Tools row, units.tool.number)
  "clip.csv": "Copy table as CSV",
  "back.again": "Press back again to leave",
  "clip.copied": "Copied",
  "clip.copiedWhat": "Copied: {what}",
  "clip.copiedDigits": "Copied {n} digits: {what}",
  "clip.copiedTable": "Copied the table as CSV",
  "clip.nothing": "Nothing to copy",
  "clip.noDigit": "No digit confirmed",
  "unit.pasteRefused": "Paste: leave the unit view to change the number", // R895
  "clip.noExact": "No exact form",
  "clip.noResult": "No result yet",
  "clip.notNumber": "Paste: not a number",
  "clip.copiedName": "Paste: the copy holds a name, not a number",
  "clip.unitToHome": "Paste: a unit goes to Home's line", // R366
  "clip.chipToHome": "Paste: a result goes to Home's line", // R1107: our own cut with Ans or a result, on an app's line
  "clip.unknownUnit": "Paste: unit {unit} not found",
  "clip.unavailable": "The clipboard is not available",
  "clip.shared": "Shared",
  "clip.sharedAsCopy": "This device cannot share: copied instead",
  "clip.sessionTitle": "n62 session",
  // R130: ☰ › Export › (item 4, R830, shared with R181 and R200) and the work report it saves (workReport.ts)
  "clip.export": "Export",
  "export.work": "Work report",
  "export.nothing": "Nothing to export",
  "export.saved": "Work report saved",
  "export.offered": "Work report offered as a download",
  "export.cancelled": "Work report not saved",
  "export.failed": "The work report could not be saved",
  // R200: Export › CSV and LaTeX (exportRows.ts)
  "export.csv": "CSV",
  "export.latex": "LaTeX",
  "export.python": "Python", // R181 (pyExport.ts)
  "export.fileSaved": "{what} saved",
  "export.fileOffered": "{what} offered as a download",
  "export.fileCancelled": "{what} not saved",
  "export.fileFailed": "The {what} could not be saved",
  "report.preview": "preview: the form of this file can change",
  "report.title": "Work report",
  "report.view": "View",
  "report.exportAngle": "Angle mode at export",
  "report.angle": "Angle",
  "report.notRecorded": "not recorded",
  "report.digits": "Digits",
  "report.format": "Number format",
  "report.rad": "Radians",
  "report.deg": "Degrees",
  "report.decimalMark": "Decimal mark",
  // R305: the word a base form is drawn in, and a signed negative's decimal beside its two's complement
  "report.word": "Word",
  "report.wordSigned": "{bits}-bit signed",
  "report.wordUnsigned": "{bits}-bit unsigned",
  "report.inDecimal": "decimal {n}",
  "report.point": "point",
  "report.comma": "comma",
  "report.step": "Step",
  "report.input": "Input",
  "report.mark": "Mark",
  "report.value": "Value",
  "report.uncertainty": "Uncertainty",
  "report.sigma": "standard uncertainty (σ)",
  "report.uses": "Uses",
  "report.note": "Note",
  "report.error": "Error",
  "report.about":
    "About this file: Markdown that a person reads and a program can parse. The first line names the n62 version; the list under the title gives the settings that change a value. " +
    "Angle mode at export: the mode when the file was written; a row keeps the value it was computed with when the mode changes. " +
    "Each step is one history row, under a heading `## Step n`, as a list of `Name: text` lines. Input: the entry as typed. " +
    "Angle: the angle mode the step was computed in, when it differs from the mode at export, or `not recorded`; a step without it was computed in the mode at export. " +
    "Mark: `= exact` (the value shown is exact), `≈` (rounded; every digit shown is confirmed) or `⚠` (not every digit shown is confirmed, or not checked), each followed by its reason. " +
    "Word: the word size and sign a value shown in a base (`0x`, `0b`, `0o`) is drawn in, in the list under the title; only when a step is, or a step is a word operation (shl, shr, rotl, rotr, bnot). A step of a word operation run in another word than the one under the title has its own Word line. " +
    "Value: the result as shown, in the decimal mark the header names and without digit groups, with its unit; a result of the unit view holds `± σ` before the unit. " +
    "A negative number in a signed word is shown in two's complement, followed by its decimal: `0xFF` (decimal `-1`). " +
    "Uncertainty: `± σ` of every value that has one (a constant's too), the standard uncertainty (σ, one standard deviation). " +
    "Uses: the stored values the input read. Note: a line the history showed under the row. Error: the message of an entry that failed. A step without a Mark line has no number to mark.",
  // R36: the picked row's line (whyLine.ts)
  "why.exact": "exact",
  "why.rounded": "rounded",
  "why.exactIs": "the exact value is",
  "why.uses": "uses",
  "why.itselfRounded": "itself rounded",
  "why.itselfUncertain": "itself uncertain",
  "why.of": "of",
  "why.confirmed": "digits confirmed",
  "why.noDigit": "no digit confirmed",
  "why.decided": "decided at limited precision",
  "why.differ": "the exact and numeric answers differ",
  "why.once": "evaluated once, nothing to compare",
  "why.pastCap": "more than 1000 digits: compared at two precisions only, not raised further",
  "why.squareUnchecked": "a matrix shape or vector length not checked",
  "why.existsUnchecked": "the check that this value exists did not finish",
  "why.tooLong": "too long to show exactly",
  "why.isNotChecked": "is not checked",
  "why.areNotChecked": "are not checked",
  "why.notChecked": "not checked",
  "why.notConfirmed": "fewer digits confirmed than shown",
  "why.sigmaOf": "σ of",
  "why.sigma": "σ",
  "why.sigmaNotCarried": "not carried through this input",
} as const;

export type ClipKey = keyof typeof clip;

/** Look up a Copy/Paste message. */
export function tc(key: ClipKey): string {
  return clip[key];
}
