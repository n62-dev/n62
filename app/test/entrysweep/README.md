<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# The entry sweep (R953)

Every other nightly tool (sweep, casback, viewsweep, unitsweep, seqsweep) types text into the engine; this one presses keys. It
presses random key sequences through the real keypad (`helpers.ts` `tap`, Shift or Alpha first) and the real entry line, reads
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
  four (b6's pair).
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
| b1 | no ⌫ or Del that leaves the line unchanged and selects no new node, except at the line's edge | the grid's (a); decisions.md "⌫ and Del follow one model": no press that only moves |
| b2 | a ⌫ or Del removes at most one typed digit, except right after a press that selected a node (a 10ˣ's own 10 is no typed digit) | the grid's (b); rule 1 |
| b3 | no press that adds no digit puts the digits of two boxes of one node side by side (`par(520)`) | the grid's (c) |
| b4 | after the sequence, ⇥ then ⌫ reach the empty line in at most the line's last offset + 1 presses | the grid's (d), with the caret places as its count |
| b5 | a ⌫ or Del never leaves a separator (`,` `;`) outside its node: the separators outside `par( )` never grow | the grid's (e); rule 4 |
| b6 | a key that inserts, then ⌫ right after it, leaves the line and caret as before the key (a `#@` template too; not when the key took a selection) | owner, 2026-10-15, "one ⌫ per key press"; decisions.md "⌫ and Del follow one model" |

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
  text; a denominator), then a pick (each context with each pick in turn, so 27 p1 sequences meet every pair; the row is drawn) (`pick:input`: the input lit and Enter, R832; `pick:result`: the result tapped twice; `pick:copy`:
  the result lit, Copy, Paste).

The second reading is MathLive's own serializer, the field's `getValue("ascii-math")` (`plain-text` gives the very same text, so it
adds nothing), turned into Giac text by `independent.ts`, which imports nothing from `app/src/input/` and reads textbook maths: a
fraction `(a)/(b)` is one atom, a term beside a term is a product, `-2^2` is −4, a power is right-associative, `log` is base 10, `log _b`
base b, `root(n)(x)` the real root. What ascii-math writes without its structure, or what the reader does not take, is not read and is
counted with its reason: a chip, Ans, a unit or constant (`\htmlStyle`), ᴇ (`undefined`), the one-line caret (`\char`, so most of line
entry), a term beside a fraction (`2(5)/(6)`: the mixed number and the product read alike), a power on a function's bracket
(`sin (30)^2`), a name, a letter e or i (ascii-math writes them as ℯ and i; the line's LaTeX tells), a list, `%`, `°′″`, `±`, `=`. Values come from a Giac of the test's own in Node (`GIAC_OUT`), at 30 digits, in
RAD and in DEG: the reading in Giac's own angle mode; the app's text in radians with `pasdeg` as the engine host sets it (R64), the
engine's definitions loaded and the line's chips by name given their values.

| Check | What | Rule |
|---|---|---|
| v1 | a line Enter accepts (no empty box; the view's entry step takes it, as Enter sends it: `giacOfEntry` in the page, then the row's own job text): its reading and the app's text give the same value (both errors, or numbers within 1e-12 relative); else **kind d** | release-0.1.0.md point 3: what the line shows is what is computed |
| v2 | the new row's drawn input (its MathPrint LaTeX, `data-latex`) read the same way gives the value the line was sent with; else kind d | the row shows what was computed (a row `5×536` for `5×5×36` fails) |
| p1 | after the pick, the line as the app sends it is worth its context's frame (the line with `#` at the caret) with the row's value put in as one bracketed term; else kind d. A line the pick leaves refused fails p1 too (not kind d), except a Paste of a copy that is no plain number (`sqrt(2)`: Paste takes one number, docs/04 2.6), which is not read | owner, 2026-11-28; decisions.md "Pick and Paste as one term"; `src/entry/oneTerm.ts` (R937) |

A value failure is not shrunk (a run takes seconds): its id is the whole sequence. Each run prints, per check, how many passed, failed
(of them kind d) and were not read, with the reasons; the failures come kind d first.

## The gate and the night
- `../entrysweep.spec.ts`: seed `GATE_SEED`, `GATE_COUNT` (150) sequences, the fake engine, Pixel 7 (412 × 915), in `CHUNKS` (6)
  tests side by side (`gate.ts`), each about 30 s. It is an e2e file, so every merge that touches the app runs it. R954 adds
  `VALUE_COUNT` (60) value sequences of `VALUE_SEED`, half v and half p1, with the real engine, in `VALUE_CHUNKS` (3) tests, each about
  30 s; their known rows have check v1, v2 or p1 and the value sequence's index as `gate`.
- `app/scripts/entrysweep.ts --nightly`: its own dev server (the engine from `GIAC_OUT`), the real engine, Chromium through
  Playwright's library; as many sequences as fit in 600 s; prints `FINDING` lines, `entrysweep: N runs, K known, M new (seed S)`
  and the `ENTRYSWEEP NIGHTLY:` line `scripts/pipeline.sh nightly` reads (`NIGHTLY_TOOLS`). Repeat a night: `--seed S`. R954: then
  `--count / 5` value sequences of seed S + 1 in the last third of the time (`--values N`; none with `--fake`), an `entryvalues` line
  per check, and their `FINDING` lines first, kind d first.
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
