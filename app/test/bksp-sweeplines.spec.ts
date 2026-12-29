// SPDX-License-Identifier: GPL-3.0-or-later
// R973 (R989: night 303): the lines the entry sweep left wrong on nights 296 and 298 (an orphan after ⌫ or a key on a selection, ⌫ taking or
// gluing what stood before the key). Each case presses its shrunk key sequence through the sweep's runner (entrysweep/runner.ts:
// every check after every press, the G2 walk b6g, then ⇥ and ⌫ to the empty line, b4) and asks for no failure; then the same
// presses by hand, with the line the last press must leave (bksp-struct.spec.ts's way).
import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers.ts";
import { pressOf, type Line } from "./entrysweep/gen.ts";
import { FIELD_SRC, pressOn, reset, runnerOf, runSequence, type Runner } from "./entrysweep/runner.ts";

test.use({ viewport: { width: 412, height: 915 }, permissions: ["clipboard-read", "clipboard-write"] });

interface Seq { view: Line; entry: "textbook" | "line"; comma: boolean; clip: string; presses: ReturnType<typeof pressOf>[] }
/** A night's id: `<view> <entry>[ comma][, clip <c>]: <presses>`. */
function sequenceOf(id: string): Seq {
  const m = /^(\w+) (textbook|line)( comma)?(?:, clip (\S+))?: (.+)$/.exec(id);
  if (!m) throw new Error(`not an id: ${id}`);
  return { view: m[1] as Line, entry: m[2] as Seq["entry"], comma: m[3] !== undefined, clip: m[4] ?? "", presses: (m[5] as string).split(" ").map(pressOf) };
}

/** The sequence's presses on a fresh line; the line after each (the unit view's: its hook's line) and its selection's LaTeX. */
async function lines(page: Page, id: string): Promise<[string, string][]> {
  const s = sequenceOf(id);
  await reset(page, s);
  const out: [string, string][] = [];
  for (const p of s.presses) {
    if (p.key === "^") {
      // (R1100: typed on a hardware keyboard, the caret as typed: no key leaves a bare ^ after `2+`)
      await page.locator("math-field").first().focus();
      await page.keyboard.type("^");
    } else await pressOn(page, p);
    out.push(await page.evaluate((src) => {
      const u = window.n62.unitView?.line;
      if (u) return [u.line(), ""] as [string, string];
      const mf = (0, eval)(src) as { value: string; selectionIsCollapsed: boolean; selection: unknown; getValue: (s: unknown, f: string) => string };
      return [mf.value, mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex")] as [string, string];
    }, FIELD_SRC));
  }
  return out;
}

const PH = "\\placeholder{}";
const ROWS: [string, string][] = [
  ["evaluate-at's base", "home textbook: tmpl:evalat d2 select select bksp"],
  ["evaluate-at's base", "cas textbook: tmpl:evalat select bksp"],
  ["mixed fraction", "solve textbook comma: shift+d2 d5 tmpl:mixed d1 bksp d0 shift+dot shift+d5 bksp"],
  ["unit line", "unit line comma: shift+pow shift+sq bksp sq div turn sin d4 d4 walk shift+enter neg bksp sq shift+neg bksp d7 shift+comma bksp u5"],
  ["a key on a selection", "home textbook: d8 shift+paren shift+div select select pow"],
  ["b6g", "home line comma, clip 7: shift+deselect touch:30l shift+d8 touch:82l d2 bksp tmpl:mixed bksp"],
  ["b3", "cas line: d4 left d0 tmpl:integral bksp"],
  ["b6g, DMS on a pair", "home textbook: paren right tmpl:dms bksp"],
  ["b6g, DMS on a pair", "home line: paren right tmpl:dms bksp"],
  ["b6g, ( ) on DMS's degrees", "home textbook: tmpl:dms paren bksp"],
  // R1056: night 351's
  ["b6g, DMS put before a power", "home textbook: sq d9 tmpl:dms bksp bksp"],
  // R989: night 303's
  ["b7, ∂ keeps its box", "home line: tmpl:deriv shift+d3 bksp select shift+ln"],
  ["b3, an emptied vector between digits", "home line comma: tmpl:cases bksp bksp d5 bksp d3 d6 bksp left d3 tmpl:colvec bksp"],
  ["b3, an emptied matrix between digits", "cas textbook: d4 touch:49l d6 tmpl:matrix22 bksp"],
  ["b3, a comma", "solve line, clip {1,16}: shift+deselect touch:35r bksp"],
  ["b6g, a function key before a one-line ^ (R1020)", "cas line comma: pow left shift+sin bksp"],
  ["b6g, x² then the matrix key", "cas textbook comma: sq shift+d5 bksp"],
  ["c1, a matrix's last cell", "function line comma: shift+d5 shift+tan d6 walk"],
  ["b6g, a sign on x⁻¹'s □ base (the gate's seed, met through the matrix key's take-back)", "home textbook: shift+div neg d5 bksp"],
  ["R1002, a sign into x²'s □ base", "cas textbook: sq neg d3 bksp bksp bksp"],
  ["R1002, a sign into x²'s □ base (line entry)", "home line: sq sub d3 left bksp"],
  ["c1, a matrix's cell with a power", "function textbook: d1 shift+pow bksp shift+d5 d2 d9 sq bksp touch:97l sin alpha+vars right d6 bksp shift+paren tmpl:mixed bksp tmpl:integral touch:18l walk"],
];

let r: Runner;
test.beforeEach(async ({ page }) => {
  await open(page);
  r = runnerOf(page);
});

for (const [what, id] of ROWS) {
  test(`R973 ${what}: the sweep finds nothing on ${id}`, async ({ page }) => {
    const s = sequenceOf(id);
    const hit = await runSequence(r, { id: `r973`, ...s });
    const shown = process.env["STRUCT_PROBE"] !== undefined ? ` (lines: ${(await lines(page, id)).map(([v]) => v).join(" | ")})` : "";
    expect(hit === null ? "" : `[${hit.check}] press ${hit.index}: ${hit.detail}; ${hit.before || "(empty)"} → ${hit.after || "(empty)"}${shown}`).toBe("");
  });
}

// ---- the rules, line by line: the line and the selection the last press leaves -------------------------------------------
const EVAL2 = `\\left.2\\right|_{${PH}=${PH}}`;
const EVALPH = `\\left.${PH}\\right|_{${PH}=${PH}}`;
const PAR = `\\operatorname{par}\\left(8,${PH}^{-1}\\right)`;
const LINES: [string, string, string, string][] = [
  ["⌫ on a Select that stopped on evaluate-at's bar selects all of it", "home textbook: tmpl:evalat d2 select select bksp", EVAL2, EVAL2],
  ["(its body empty: the first Select takes the body's □, R1019)", "cas textbook: tmpl:evalat select select bksp", EVALPH, EVALPH],
  ["the next ⌫ deletes it", "home textbook: tmpl:evalat d2 select select bksp bksp", "", ""],
  ["a key on par's whole body takes all of par", "home textbook: d8 shift+paren shift+div select select select pow", `\\left(\\operatorname{\\mathrm{par}}\\left(8,${PH}^{-1}\\right)\\right)^{${PH}}`, PH],
  ["⌫ on par's whole body selects all of par", "home textbook: d8 shift+paren shift+div select select select bksp", PAR, PAR],
  ["the next ⌫ deletes it", "home textbook: d8 shift+paren shift+div select select select bksp bksp", "", ""],
  ["a mixed number that took { } before it puts the caret in its numerator: ⌫ takes the key back", "home line comma: d7 left shift+d8 right tmpl:mixed bksp", `\\left\\{${PH}\\right\\}7`, ""],
  ["DMS on a pair takes it as its degrees: ⌫ right after takes the key back to the empty pair, the caret inside", "home textbook: paren right tmpl:dms bksp", `\\left(${PH}\\right)`, PH],
  ["(line entry)", "home line: paren right tmpl:dms bksp", `\\left(${PH}\\right)`, PH],
  ["the next ⌫ takes the pair", "home textbook: paren right tmpl:dms bksp bksp", "", ""],
  // R1056 (nightly 351, b6g): the ² typed before the key is the DMS's script afterwards; ⌫ takes back the key only
  ["DMS put before a power: ⌫ right after takes back the key, not the line", "home textbook: sq d9 tmpl:dms bksp", "9^2", ""],
  ["(CAS)", "cas textbook: sq d9 tmpl:dms bksp", "9^2", ""],
  ["the next ⌫ takes the 9 only", "home textbook: sq d9 tmpl:dms bksp bksp", `${PH}^2`, PH],
  ["(CAS)", "cas textbook: sq d9 tmpl:dms bksp bksp", `${PH}^2`, PH],
  ["(control: DMS after ∠ and a digit)", "home textbook: shift+mul d9 tmpl:dms bksp", "\\mathbin{\\measuredangle}9", ""],
  ["the caret is back before the ²", "home textbook: sq d9 tmpl:dms bksp d5", "95^2", ""],
  // (R1059: ▶ from a pair goes into its exponent, never between the two, so the DMS lands there)
  ["DMS after ▶ from a filled pair with a power goes into the exponent", "home textbook: sq paren d2 right tmpl:dms bksp", "\\left(2\\right)^2", ""],
  ["(an empty pair)", "home textbook: sq paren right tmpl:dms bksp", `\\left(${PH}\\right)^2`, ""],
  ["DMS on a power's empty base: ⌫ selects the □ again", "home textbook: sq tmpl:dms bksp", `${PH}^2`, PH],
  ["(a digit then fills the base)", "home textbook: sq tmpl:dms bksp d5", "5^2", ""],
  ["DMS before a subscript with no base: ⌫ selects its empty degrees □", "home textbook: shift+space d7 left left tmpl:dms bksp", `${PH}_7`, PH],
  // (controls, as on phase-1: DMS in the pair's box, on a digit, on a filled pair, on an empty line)
  ["DMS in a pair's box", "home textbook: paren tmpl:dms bksp", `\\left(${PH}\\right)`, PH],
  ["DMS on a digit", "home textbook: d5 tmpl:dms bksp", "5", ""],
  ["DMS on a filled pair", "home textbook: paren d3 right tmpl:dms bksp", "\\left(3\\right)", ""],
  ["DMS on an empty line", "home textbook: tmpl:dms bksp", "", ""],
  // (the same line made the other way round: ( ) on DMS's degrees, typed last, is what ⌫ takes back, b6g; and a caret back in the pair later)
  ["( ) on DMS's degrees: ⌫ takes back the ( )", "home textbook: tmpl:dms paren bksp", `${PH}\\degree${PH}\\prime${PH}\\doubleprime`, PH],
  ["a caret back in the pair after ▶ ◀: rule 3, the pair goes", "home textbook: paren right tmpl:dms right left bksp", `${PH}\\degree${PH}\\prime${PH}\\doubleprime`, PH],
  // (the line as it stood before the key: the checks learnt them, scripts/entrysweep-checks.test.ts)
  ["⌫ on an empty ∫ typed between 0 and 4 leaves the 04 the user typed", "cas line: d4 left d0 tmpl:integral bksp", "04", ""],
  ["⌫ in a vector typed after Solve's = leaves the typed =", "solve textbook comma: shift+d2 d5 tmpl:mixed d1 bksp d0 shift+dot shift+d5 bksp", `\\imaginaryI5\\tfrac{0=}{${PH}}`, ""],
  // R989 (night 303): a selection that holds ∂'s mark takes all of ∂; ⌫ right after a template key on a power's □ base takes the key back
  ["a key on ∂'s numerator selected with its mark takes all of ∂", "home line: tmpl:deriv shift+d3 bksp select select shift+ln", `\\exponentialE^{\\frac{\\partial${PH}}{\\partial${PH}}}`, PH],
  ["x² then the matrix key: ⌫ takes back the matrix, the base's □ selected", "cas textbook comma: sq shift+d5 bksp", `${PH}^2`, PH],
  ["(a palette template the same way)", "home textbook: sq tmpl:deriv bksp", `${PH}^2`, PH],
  ["a sign typed on x⁻¹'s □ base goes into it, bracketed, the caret after it (R1002)", "home textbook: shift+div neg", "\\left(-\\right)^{-1}", ""],
  ["⌫ right after takes the sign back", "home textbook: shift+div neg bksp", `${PH}^{-1}`, PH],
  ["(a digit typed in the matrix first: the second ⌫ selects the whole power, rule 3)", "cas textbook: sq shift+d5 d3 bksp bksp", `\\begin{pmatrix}${PH}\\end{pmatrix}^2`, `\\begin{pmatrix}${PH}\\end{pmatrix}^2`],
];
for (const [rule, id, line, sel] of LINES) {
  test(`R973 ${rule}: ${id} leaves ${line || "(empty)"}`, async ({ page }) => {
    expect((await lines(page, id)).at(-1)).toEqual([line, sel]);
  });
}

// ---- R1020 (F542, seed 1796676366): in line entry, ⌫ right after a function key put before a ^ takes the function only -----------
// (the ^ after 2+ is typed on a hardware keyboard: xʸ and x² bracket a box there since R1100, as on an empty line since R1069)
const CARET_LINE = '\\char"5E ';
/** What stands before the ^, the presses that put a key before it, then ⌫; the line the last press must leave. */
const BEFORE_CARET: [string, string, string][] = [
  ["asin", "d2 add ^ left shift+sin bksp", `2+${CARET_LINE}`],
  ["sin", "d2 add ^ left sin bksp", `2+${CARET_LINE}`],
  ["ln", "d2 add ^ left ln bksp", `2+${CARET_LINE}`],
  ["√", "d2 add ^ left shift+sq bksp", `2+${CARET_LINE}`],
  ["asin after a letter", "alpha+vars pow left shift+sin bksp", `a${CARET_LINE}`],
  ["asin, the ^ with an exponent", "d2 add ^ d2 left left shift+sin bksp", `2+${CARET_LINE}2`],
];
for (const view of ["home", "cas"]) {
  for (const comma of ["", " comma"]) {
    for (const [what, presses, typed] of BEFORE_CARET) {
      const line = view === "home" ? typed.replace(/^a/, "A") : typed; // (alpha+vars types A in Home, a in CAS)
      const id = `${view} line${comma}: ${presses}`;
      test(`R1020 ${what}: ${id} leaves ${line}`, async ({ page }) => {
        expect((await lines(page, id)).at(-1)).toEqual([line, ""]);
        // (the caret is before the ^, where the key found it)
        expect(await page.evaluate((src) => ((0, eval)(src) as { position: number }).position, FIELD_SRC)).toBe(/^a/i.test(line) ? 1 : 2);
      });
    }
  }
}
// (controls, as on phase-1: textbook entry, and b6g's walk of sin ⌫ on an empty line)
for (const [what, id, line, sel] of [
  ["textbook xʸ ◀ asin ⌫", "cas textbook: pow left shift+sin bksp", "", ""],
  ["sin ⌫ on an empty line", "cas line: sin bksp", "", ""],
] as [string, string, string, string][]) {
  test(`R1020 control, ${what}: ${id}`, async ({ page }) => {
    expect((await lines(page, id)).at(-1)).toEqual([line, sel]);
  });
}
