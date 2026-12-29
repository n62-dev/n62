# Entry: making every input flow work (the entry sweep)

The owner's goal (2026-11-30, 2026-12-02): math entry and MathPrint must work reliably before the first beta. Until R953, every nightly tool typed text into the engine; none pressed keys, and the owner kept finding entry bugs by hand (bug lists 1 to 5). The entry sweep presses random key sequences through the real keypad and entry line and checks rules, not today's output. This file is the plan: what is checked, what is not yet, and the order of work. The tool's own how-to is `app/test/entrysweep/README.md`; its known failures are `tests/golden/entrysweep-known.yaml`.

## The rule for every entry bug from now on
A bug the owner finds in entry gets two things: its fix package, and a check or an action in the sweep that would have found it (if none does). The sweep learns from every bug, so the same family cannot come back unseen.

## The areas, most dangerous first

| # | Area | What can go wrong | Checked by | State (2026-12-02) |
|---|---|---|---|---|
| 1 | The line's value | the line shows one thing and computes another (a silent wrong answer, kind d) | R954 v1, v2: the line read a second way, independent of `app/src/input/`, and the history row's input; R959 v1 on the unit line when it holds no unit; R985: v1 reads a whole number beside a fraction as the mixed number it looks like, so a typed digit before ½ that computes a product is kind d (the line now puts × there) | checked (R954) |
| 2 | Pick and Paste into a line | an item glues onto its neighbour (5×5, Paste 36 → 5×536) | R954 p1: the one-term rule (decisions.md "Pick and Paste as one term"); Copy on a pick takes the pick, the caret's empty box too (R960, F512); a pick or Paste on the empty line, then x² or ÷ 2 (R988); in an exponent, a denominator, an argument or a numerator, then x² (R988f1) | checked (R954); F512, F513 fixed (R960); Paste on the empty line bracketed (R988), alone in a box below the line too (R988f1) |
| 3 | Where a key lands | a key goes into a neighbour box; the caret skips or sticks; Sel selects the wrong span; a key between a digit and its exponent takes the exponent (R1094) | R955 c1–c4; b8, b9 (R1100: b9 counts a one-line `^` with no base too) | checked (R955; first gate run: c1 10, c2 5, c3 188, c4 19 asked on 80 sequences; no c failure) |
| 4 | Every entry line | the unit view, Function, Solve, matrix cells and Plot have their own paths | R955 runs every check on every line; R959 the unit view's, through its dev hook (its line, its caret, a reset) | checked: Home, CAS, Function, Solve, the unit view (gate), a matrix cell (night); the unit view's first gate run: 20 sequences, c1 8, c2 11, c3 95, c4 8 asked, v1 2 read (18 not read: a unit or a ÷ on the line), no failure (t1 not asked: a tap there only makes a slot active); not Plot (no entry line) |
| 5 | Settings that change entry | the decimal comma (`;` for ∥ and lists); textbook against line entry; DEG and RAD | textbook and line: R953, and v1 reads line entry's caret `\char"5E` as `^` (R986: its x² and xʸ bracket a base that ends in a power, as x⁻¹ and textbook do); DEG/RAD: R954; the comma: R955 | checked |
| 6 | Taps into the line | the caret lands away from the tapped glyph (MathLive #3123) | R955 t1 | checked (first gate run: t1 22 asked, no failure) |
| 7 | ⌫ and Del | dead presses, orphan `^` or `□`, a whole template gone in one press, a key ⌫ cannot walk back | R953 b1–b5, R957 b6g (the G2 walk), R958 b7 (no stray `^`, `_` or □ base a ⌫ leaves; a typed comma next to a bracket is no box mark, only EQ's and ∥'s own is, R1050), bksp-grid, bksp-struct | checked; the G2 way built (R957, owner 2026-12-02: ⌫ goes into the exponent, then one character a press; Undo takes back a whole key): F500, F501, F504, F505 are intended; F502, F503, F506–F511 fixed (R958) |
| 8 | The line's structure and Enter | a page error, a caret outside the line, Enter on a broken line | R953 s1, s2 (Enter on an empty box: R154's error row, owner 2026-12-02) | checked |
| 9 | Results shown and copied | MathPrint, the marks, Copy | viewsweep, G799 (marks and Copy agree across views), nightly | checked |
| 10 | A hardware keyboard | typed keys take another path (`hwkeys.spec.ts`) | not in the sweep | after the beta |

## The order of work
1. R953 (merging through R953f1), R954, R955, then R957 and R958 (⌫) on lane A, before every other lane A row.
2. Their findings as fix packages, in this order: kind d (a wrong value), then a line left wrong (orphans, a key in the wrong box), then feel (dead presses, extra presses). Each fix removes its rows from the known file.
3. The beta bar (release-0.1.0.md point 3): five nights in a row with no new kind-d failure.
4. After the beta: area 10, and the owner's device feel (TalkBack, the Fairphone's touch) stays his hand check.

## How a night reads
`scripts/pipeline.sh nightly` logs `NIGHTLY <n> entrysweep: N runs, K known, M new (seed S)` beside the other tools (`NIGHTLY_TOOLS`, `scripts/pipeline-lib.sh`); the entry sweep runs first, so a host-cpu skip later in the step does not cost the night. A new failure is a line in the night's report with its shrunk key sequence; the next Opus pass turns it into a backlog id and a package.
