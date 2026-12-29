<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# The entry sweep (R953, R954, R955, R959)

Every other nightly tool (sweep, casback, viewsweep, unitsweep, seqsweep) types text into the engine; this one presses keys. It
presses random key sequences through the real keypad (`helpers.ts` `anyTap`, Shift or Alpha first; a key drawn dead is pressed too) and the real entry line, reads
`window.n62.entry` after every press, and checks the line against the entry rules. The ⌫ grid (`../bksp-grid.spec.ts`) runs the
same rules on every template through ten fixed scenarios; the sweep runs them on what a user might press.

## What is generated (`gen.ts`)
- The keys come from `spec/keyboard.yaml`, so a new key joins by itself: every key and layer whose action types, inserts (Store ▶
  is left out: it opens a name prompt), moves the caret left or right (◀ ▶), deletes (⌫, Del), selects (Select, Deselect), copies
  (Shift + Select), pastes (Shift + Deselect) or enters, and every cell of the Tmpl palette (`templates:`, DMS among them),
  pressed as Tmpl then a tap on the cell (`tmpl:<cell id>`, `runner.ts` `pressOn`). The other keys that open a sheet (Find, the
  Shift palettes, Mode, …), Esc, ▲ ▼ and the user keys are not swept.
- A sequence is 3 to 25 presses, in Home or CAS, in textbook or line entry, from the sweep's PRNG (`tools/probes/sweep/gen.ts`
  `lcg`). Weights: templates 34 % (fractions, x², x⁻¹, xʸ, ⁿ√, √, ( ), |x|, the functions, ∥, 10ˣ, eˣ, { }, [ ], ≈), digits 22 %,
  other typed keys 10 %, moves 16 %, ⌫ 10 %, Del 3 %, Enter 3 %, Paste 2 %. After a key that inserts, ⌫ follows at once one time in
  four (b6g's walk). In line entry, after xʸ or x², half the time ◀ back to between the base and the `^` and ⌫ (F596).
- Each sequence starts with a number on the clipboard, drawn from `CLIPS` (Paste's forms: `36`, `-1.5`, `2.5E-3`, `1+2*i`,
  `{1,16}`, …) by a stream of its own, so every Paste puts something on the line; a Copy then writes what it copies.
- Before each sequence (`runner.ts` `reset`) the line and both histories are emptied, the clipboard holds the sequence's number
  and nothing is picked or armed, so a sequence, and its shrunk presses, runs the same whatever ran before it. The specs' clipboard
  is the context's own (`helpers.ts` `open`, A281), so Paste reads it with no permission.

## The checks (`checks.ts`), after every press
| Check | What | Rule |
|---|---|---|
| s1 | no page error and no console error; the line's LaTeX parses in MathLive (`validateLatex` with the entry macros; `\exponentialE` and `\imaginaryI`, which the SSR build calls unknown, pass); the caret is inside the line | the field holds only what MathLive reads back |
| s2 | Enter adds at most one row, and its input is the line; a line with an empty box or one the view's entry step refuses gives no row or an error row, and the line stays (R899), never a result | docs/05 3.10 (R154: the outline after an Enter that made an error row) |
| s3 | a Paste never makes a number that was neither on the line nor on the clipboard (`5×5`, Paste 36 gave `5×536`); a number the Paste split passes | docs/04 2.6 and R937: what goes on the line is one term; bug list 5 |
| b1 | no ⌫ or Del that leaves the line unchanged and selects no new node, except at the line's edge and A1's press (⌫ right after a power goes into its exponent's end, R957) | the grid's (a); decisions.md "⌫ and Del follow one model": no press that only moves |
| b2 | a ⌫ or Del removes at most one typed digit, except right after a press that selected a node (a 10ˣ's own 10 is no typed digit) | the grid's (b); rule 1 |
| b3 | no press that adds no digit puts the digits of two boxes of one node side by side (`par(520)`); ∫'s `\,d` splits two of its boxes, a ∫ the gap holds whole is the line's own (`0∫□d□4` ⌫ is the typed 04, R973), and so is a whole table (`3(□;□)3` ⌫ is the typed 33, R989); a list's typed comma is no box mark (`{1,16}` ⌫ after the comma is `{116}`, rule 1, R989) | the grid's (c) |
| b4 | after the sequence, ⇥ then ⌫ reach the empty line in at most the line's last offset + 1 presses | the grid's (d), with the caret places as its count |
| b5 | a ⌫ or Del never leaves a separator (`,` `;`) outside its node: the separators outside `par( )` never grow | the grid's (e); rule 4 |
| b6g | after a key that inserts, repeated ⌫ brings the line back to before the key (the bracket a power key put round its base may stay, A4; a one-line `^` that had no base may come back with its □, or be gone when empty, F596) within the key's atoms (its last offset's growth) + 2 presses, never through an orphan the key's line did not have (lineProblems, a one-line caret ^ with no base, an exponent on an emptied base) and never deleting what stood before the key (its digits, letters, operators, scripts); not when the key took a selection. A walk the sequence leaves open goes on with ⌫ to its end before b4 | the owner, 2026-12-02, the G2 way (R957; it replaced b6, "one ⌫ per key press"); decisions.md "⌫ and Del follow one model", A1 to A5 |
| b7 | a ⌫ or Del never leaves a stray the line before it did not have: a half template, a ^ or _ without its base (a one-line caret ^ too), a □ base beside a filled one (`8□^{-1}`); a box lost next to = or → only in a subscript (a typed `0=` is the user's), ∫'s d only after its `\,` (the unit line's `1\mathrm{d}` is a day; R973); a typed comma beside a bracket (`tan(3,)`, a list) is no lost box, only inside EQ's and ∥'s own bracket (R1050); none counts where the ⌫ brought back the line as before the key (R1020) | R958 (F502, F503, F506): a ^ never stands without its base; the base box closes on its remaining atoms |
| b8 | a key that inserts, with no node selected before it, never takes the power off a bracket, a matrix or piecewise, a root or a fraction (`(−3)‸²` then + 1 gave `(−3)+1²`) | F591 (R1059, R1059f1): there is no caret stop between such a box and its power |
| b9 | a key that inserts, with no node selected before it, never leaves two exponents in a row (`3^2^2`) or an exponent without a base (`3+^2`; a one-line `^` too, `2-^2`, at the line's start or after an operator, a sign, a separator or another `^`) | F668 (R1094): a key typed after the digits of a power's base goes into the bracketed base; F675 (R1100): x², xʸ and an operator typed on a one-line base's □ put a box or keep it |

The first failure ends the sequence. The shrinker then tries the shortest tail of the presses that still fails the same check,
then drops one press at a time, at most 50 runs and none once the run's time is up (the night's 600 s: what is shrunk by then
is kept; `known.ts` shrinkPresses); a failure met again in a run (same check, mode and the two presses that met it)
is not shrunk again.

## The values (R954: `independent.ts`, `value.ts`, `valueGen.ts`, `valueRun.ts`)
The worst entry bug is a silent wrong answer: the line shows one thing and the engine gets another (bug list 5: `5×5`, Paste 36 showed
`5×536` and gave 2680). These checks read the line a second way and compare values, on sequences of their own (`valueGen.ts`, the real
engine; no line check runs between their presses):
- **v** sequences: R953's presses with more digits and fewer templates and letters (`VALUE_WEIGHTS`); each box left empty gets a digit.
- **p1** sequences (textbook entry): a row made by Enter (`ROWS`: 36, 1/3, 2+3, 2−7, 1.5, 2², −4, √2, 2³), a line with the caret in one
  place (`CONTEXTS`: an empty line; the end, start and middle of a line with text; after +; an empty box; an exponent, empty and after
  text; a denominator; R988: the empty line, then x² or ÷ 2 after the pick, where an input pick is a recall that stays as typed, so a Paste
  takes its turn; R988f1: an exponent, a denominator, an argument and a numerator, then x² after the pick), then a pick (each
  context with each pick in turn, so 45 p1 sequences meet every pair; the row is drawn) (`pick:input`: the input lit and Enter, R832; `pick:result`: the result tapped twice; `pick:copy`:
  the result lit, Copy, Paste).

The second reading is MathLive's own serializer, the field's `getValue("ascii-math")` (`plain-text` gives the very same text, so it
adds nothing), turned into Giac text by `independent.ts`, which imports nothing from `app/src/input/` and reads textbook maths: a
fraction `(a)/(b)` is one atom, a term beside a term is a product but a whole number beside a fraction is the mixed number it looks like
(`2(5)/(6)` is 2⅚, R985: a line drawn 2 ⅚ that computes 2×5/6 fails v1 as kind d), `-2^2` is −4, a power is right-associative, `log` is base 10, `log _b`
base b, `root(n)(x)` the real root, the one-line caret is `^` (ascii-math writes `\char`; the line's LaTeX tells, R986). What ascii-math
writes without its structure, or what the reader does not take, is not read and is counted with its reason: a chip, Ans, a unit or
constant (`\htmlStyle`), ᴇ (`undefined`), a `\char` that is no one-line caret, a decimal beside a fraction (`2.5(1)/(2)`), a power on a function's bracket
(`sin (30)^2`), a name, a letter e or i (ascii-math writes them as ℯ and i; the line's LaTeX tells), a list, `%`, `°′″`, `±`, `=`. Values come from a Giac of the test's own in Node (`GIAC_OUT`), at 30 digits, in
RAD and in DEG: the reading in Giac's own angle mode (in DEG, asin and acos take their argument evaluated first: R1058, Giac takes an inner tan in radians when the result is complex); the app's text in radians with `pasdeg` as the engine host sets it (R64), the
engine's definitions loaded and the line's chips by name given their values.

| Check | What | Rule |
|---|---|---|
| v1 | a line Enter accepts (no empty box; the view's entry step takes it, as Enter sends it: `giacOfEntry` in the page, then the row's own job text): its reading and the app's text give the same value (both errors, or numbers within 1e-12 relative); else **kind d** | release-0.1.0.md point 3: what the line shows is what is computed |
| v2 | the new row's drawn input (its MathPrint LaTeX, `data-latex`) read the same way gives the value the line was sent with; else kind d | the row shows what was computed (a row `5×536` for `5×5×36` fails) |
| p1 | after the pick, the line as the app sends it is worth its context's frame (the line with `#` at the caret) with the row's value put in as one bracketed term; else kind d. A line the pick leaves refused fails p1 too (not kind d), except a Paste of a copy that is no plain number (`sqrt(2)`: Paste takes one number, docs/04 2.6), which is not read | owner, 2026-11-28; decisions.md "Pick and Paste as one term"; `src/entry/oneTerm.ts` (R937) |

A value failure is not shrunk (a run takes seconds): its id is the whole sequence. Each run prints, per check, how many passed, failed
(of them kind d) and were not read, with the reasons; the failures come kind d first.

## The caret, the selection, every line, the comma and taps (R955: `caret.ts`, `gen.ts` generateLines)
Where a key lands is read from MathLive's own model (`caret.ts` treeIn, run in the page; nothing from `app/src/entry/`): the line as
boxes in reading order (each branch of an atom: a numerator, an exponent, a bracket's body, a cell; a function's name and a chip are
one token), the caret's box and the selection's box and span. The caret sequences run on every entry line (`SWEPT_LINES`): Home, CAS,
Function's f(x) line and Solve's equation line (Symb, opened through `shell.open`), a matrix cell (Shift + 4, New, a 1 typed starts
the cell's edit; the real engine); about half with the decimal comma on (`setDecimalMark`: `.` types `{,}`, `,` types `;`). They add
the actions (9 %): `walk` (⇤, ▶ to the end, ◀ back, sent through `entry.onKey`, the keypad's own route, in one page call), `turn`
(▶ ◀ and ◀ ▶) and `touch:<p><l|r>` (a CDP touch on the left or right quarter of a glyph p % along the line's glyphs, MathLive's own
bounds). No Enter outside Home and CAS (it ends the line under test), so s2 runs there only.

| Check | What | Rule |
|---|---|---|
| c1 | `walk`: no press stays put before the end (a ▶ that changed the line moved: at a Shift + 5 matrix's last cell it adds a column, the next ▶ takes it back at the same offset, R185; the grown line's boxes are left out), ▶ ends at the line's end, ◀ at its start (the end of the press's own line: a ▶ that grew a matrix can stand at the walk's line's last offset in the added column, and the walk goes on, R989); on a line without □ ▶ enters every box in reading order and ◀ goes through the same boxes back; with a □ on the line ▶ reaches every box with a □ and ◀ every box. An exponent box holding just `2` or `-1` may be passed: a key's exponent is one step (R1068; an xʸ exponent's stops are held by fixedexp.spec.ts) | docs/05 3.x; R27b (the caret stops only at a box); R10 (▶ goes on to the next □: entry/stops.ts) |
| c2 | `turn`: ▶ then ◀, ◀ then ▶ come back, except at an edge; not asked while a □ is on the line (R10's jump comes back one step short by design) | owner, 2026-12-02 |
| c3 | a digit typed at the caret: the caret's box gains exactly that digit (a □ takes it; straight before a stacked fraction, the digit and a ×: R985), no other box changes | bug list 5: `3÷4 ▶ xʸ 2 3 ◀◀ ⌫ 7` |
| c4 | Select from a caret takes a whole term (one box, no number cut, not an operator alone; a typed `,` is a separator, no number character, only the decimal comma `{,}` is, R1052); Select again holds it; Deselect goes back (to a caret in an empty box: its □ selected, as before Select); a digit on a selection replaces exactly it (before a stacked fraction with or without the × after it, as c3, R985, R1052) | R279, R17, R26e's select step |
| t1 | `touch`: the left half of a glyph puts the caret before it, the right half after it; an empty box's □ beside it on that side, selected, is that caret (R47: a tap selects the □ at or right after the point); right before ∂ is no stop, so there the left half puts the caret after it too (R1058, R27b) (not a glyph of a name, a chip, piecewise's `if ` or ∫'s d: no caret place beside them) | R277, R42; MathLive #3123 |

The matrix cell's grid did not open in 7 of 20 resets: a reset that fails counts `not started`. The value sequences of a night have
the comma on every other one (`independent.ts` reads `,` as the mark then).

## The unit view's line (R959: `unitRun.ts`, `unitChecks.ts`; the hook `src/units/lineHook.ts`)
The unit view's field is read-only, its caret a mark the view draws (`\class{pas-caret}`), not MathLive's, and the unit pad is on the
keys, so MathLive's offsets and `caret.ts` treeIn mean nothing there. On the dev server the open view carries a hook
(`window.n62.unitView.line`, set under `import.meta.env.DEV` in `units/open.ts`: no byte in a build): `line()`, the line's LaTeX as
drawn without the caret mark and the active slot's highlight (an empty slot `\placeholder{}`); `caret()`, the caret as the view holds it:
its slot, the numerator or denominator (`side`), the factors before it (`i`), the line's boxes (each slot's numerator, then its
denominator once a ÷ is pressed) with their factors, `pos` and `last` (the caret places in reading order, so ◀ ▶ move `pos` by one),
what is `armed` (a prefix, √) and `held` (the slot cannot be left: ◀ ▶ refused by design); `reset()`, every slot empty. The runner's
reset calls it before it closes the view, so the view keeps no slots for the empty Home line and the units key (Shift + Tmpl's flick)
opens a fresh `1□`, one slot.

The presses (`gen.ts` unitKeysOf) are the unit pad's, read from `spec/unit-pad.yaml` as keysOf reads `spec/keyboard.yaml`: every leg of
its units, prefixes, ops and user cells (up is Shift then the cell, down Alpha then the cell; a user cell's empty leg, which opens Find,
is left out), its ⌫ and Enter (Shift + Enter evaluates), and the keypad's ◀ ▶, Select, Deselect, Copy and Paste; mix `UNIT_WEIGHTS`,
with walk and turn (no touch). The checks after every press:

| Check | On the unit line |
|---|---|
| s1, b2, b3, b5, b7, s3 | as on any line, on the hook's LaTeX; s1 also asks that the caret stands in a box, inside its factors |
| s2 | Enter adds one Home row at most (a later result takes the visit's row's place) and changes no slot |
| b1 | a ⌫ with something armed or a factor before the caret changes the line; at a box's start it may do nothing (an empty slot's ⌫ goes to the slot before; R808's refusals at a denominator's start with units and before a numerator's factors) |
| b4 | after the sequence: ⌫ what holds the slot, ▶ to the line's end, then ⌫ to a fresh open's line in at most the last place + 1 presses |
| b6u | one ⌫ right after a unit, a prefix or √ armed, or a ÷ takes it back; not asked when something was armed before the key (a unit takes the armed prefix, and ⌫ removes the factor whole, R808) |
| c1, c2 | walk (◀ to the start, ▶ to the end, ◀ back: every box in reading order, never stays put) and turn, on the hook's places; not while the slot is held |
| c3 | a unit cell puts its unit (with the prefix and √ armed) at the caret in the caret's box and the caret after it, no other box changes, nothing stays armed; a prefix cell arms (the same one again disarms) and moves nothing |
| c4 | Select and Deselect are no cells in the view (it has no selection): they change neither the line nor the caret |
| v1 | after the last press (before b4), when the line holds no unit (no factor in any slot or the end slot, no ÷, nothing armed, no constant): the hook's line with its empty slots dropped, read on its own (`independent.ts`), against the view's request as Enter there sends it (`UnitView.request`, its Giac text), in RAD and DEG (`value.ts` lineValue); else not read, with its reason. The tally line ends `; v1 a read, b not read (<n> <why>; …)`. It needs a Giac of the test's own (`GIAC_OUT`, `runnerOf(page, values)`): the gate's unit test loads one, the night's without `--fake` |

t1 is not asked there: a tap on the line only makes a slot the active one with its caret at the slot's end (R801), never beside a glyph,
and a fresh open from an empty line has one slot.

## The gate and the night
- `../entrysweep.spec.ts`: seed `GATE_SEED`, `GATE_COUNT` (150) sequences, the fake engine, Pixel 7 (412 × 915), in `CHUNKS` (6)
  tests side by side (`gate.ts`), each about 30 s. It is an e2e file, so every merge that touches the app runs it. R954 adds
  `VALUE_COUNT` (90) value sequences of `VALUE_SEED`, half v and half p1, with the real engine, in `VALUE_CHUNKS` (3) tests, each about
  30 s; their known rows have check v1, v2 or p1 and the value sequence's index as `gate`. R955 adds `CARET_PER_LINE` (20) caret
  sequences of `CARET_SEED` on each of `GATE_LINES` (Home, CAS, Function, Solve; the fake engine), one test a line, about 40 s each;
  their known rows carry `caret`, the sequence's index on its line (the id's first word), and print `entry caret <line>: N runs; c1 …`.
  R959 adds the unit line to `GATE_LINES` (last, so the other lines' sequences stay as they were), 20 sequences in one test.
  R1019 adds `GATE_FIXED`, sequences the seeds do not meet (a digit on what Select took), each with every check, in one test.
- `app/scripts/entrysweep.ts --nightly`: its own dev server (the engine from `GIAC_OUT`), the real engine, Chromium through
  Playwright's library; as many sequences as fit in 600 s; prints `FINDING` lines, `entrysweep: N runs, K known, M new (seed S)`
  and the `ENTRYSWEEP NIGHTLY:` line `scripts/pipeline.sh nightly` reads (`NIGHTLY_TOOLS`). Repeat a night: `--seed S`. R954: then
  `--count / 5` value sequences of seed S + 1 in the last third of the time (`--values N`; none with `--fake`), an `entryvalues` line
  per check, and their `FINDING` lines first, kind d first. R955: `--count / 2` caret sequences of seed S + 2 on `SWEPT_LINES` in
  the middle third (`--caret N`), an `entrycaret <line>:` line each; the findings in the order kind d, a line left wrong, then feel
  (c1, c2, t1).
  Without `--nightly` it runs the gate's seed and count and asks, as the spec does, only for the rows with a `gate` index.

## A failure and a known row
A failure reads `<view> <entry>: <shrunk presses> [<check>]: <what the shrunk presses show> (first met: <seed>:<index> press <i>, …)`;
a press is its key id, with `shift+` or `alpha+` for its layer (`shift+div` is x⁻¹), or `tmpl:<cell id>` for a palette cell; an id
whose presses paste names the clipboard it started with (`home textbook, clip 36: …`). Known failures are rows of
`tests/golden/entrysweep-known.yaml`: `id` (the part before ` [`), `check`, `package` (the open backlog id whose fix removes it),
`gate` (the gate's sequence index that meets it: its chunk asks for it, so a fixed row fails as NOW PASSING; a night's finding has
none) and a `note`. To list
the gate's failures as rows: `ENTRYSWEEP_OUT=<file> PW_PORT=<port> npx playwright test entrysweep.spec.ts`, then keep one row per
id and check with the lowest `gate`, and fill in the package.
