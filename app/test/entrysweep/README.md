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
| s2 | Enter adds at most one row, and its input is the line; a line with an empty box or one the view's entry step refuses gives no row (the line stays) or an error row, never a result | docs/05 3.10 (R154: the outline after an Enter that made an error row) |
| s3 | a Paste never makes a number that was neither on the line nor on the clipboard (`5×5`, Paste 36 gave `5×536`); a number the Paste split passes | docs/04 2.6 and R937: what goes on the line is one term; bug list 5 |
| b1 | no ⌫ or Del that leaves the line unchanged and selects no new node, except at the line's edge | the grid's (a); decisions.md "⌫ and Del follow one model": no press that only moves |
| b2 | a ⌫ or Del removes at most one typed digit, except right after a press that selected a node (a 10ˣ's own 10 is no typed digit) | the grid's (b); rule 1 |
| b3 | no press that adds no digit puts the digits of two boxes of one node side by side (`par(520)`) | the grid's (c) |
| b4 | after the sequence, ⇥ then ⌫ reach the empty line in at most the line's last offset + 1 presses | the grid's (d), with the caret places as its count |
| b5 | a ⌫ or Del never leaves a separator (`,` `;`) outside its node: the separators outside `par( )` never grow | the grid's (e); rule 4 |
| b6 | a key that inserts, then ⌫ right after it, leaves the line and caret as before the key (a `#@` template too; not when the key took a selection) | owner, 2026-10-15, "one ⌫ per key press"; decisions.md "⌫ and Del follow one model" |

s2 accepts an emptied line or a kept one after an Enter until R899 merges and tightens it.

The first failure ends the sequence. The shrinker then tries the shortest tail of the presses that still fails the same check,
then drops one press at a time, at most 50 runs and none once the run's time is up (the night's 600 s: what is shrunk by then
is kept; `known.ts` shrinkPresses); a failure met again in a run (same check, mode and the two presses that met it)
is not shrunk again.

## The gate and the night
- `../entrysweep.spec.ts`: seed `GATE_SEED`, `GATE_COUNT` (150) sequences, the fake engine, Pixel 7 (412 × 915), in `CHUNKS` (6)
  tests side by side (`gate.ts`), each about 30 s. It is an e2e file, so every merge that touches the app runs it.
- `app/scripts/entrysweep.ts --nightly`: its own dev server (the engine from `GIAC_OUT`), the real engine, Chromium through
  Playwright's library; as many sequences as fit in 600 s; prints `FINDING` lines, `entrysweep: N runs, K known, M new (seed S)`
  and the `ENTRYSWEEP NIGHTLY:` line `scripts/pipeline.sh nightly` reads (`NIGHTLY_TOOLS`). Repeat a night: `--seed S`.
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
