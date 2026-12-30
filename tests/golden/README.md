<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Golden cases (D8)

One format, one folder. Each file is YAML with one flow mapping per case line:
`id`, the input (`input`, or `latex` / `eq` `var` `guess`), `settings`, `oracle` (an inline expression),
`expect`, `mark`, `source`, `g2`, `status`, `note`. `source` is one of `device`, `virtual-calc`, `oracle`,
`derived`, `reference`, `assumed` (CLAUDE.md); `reference` is a published value with its citation in `note` (the CODATA cases), neither derivable nor an oracle's; `assumed` needs a `g2:` item. Solve and Function cases also use `kind`
and `f` `g` `x0` `lo` `hi` `a` `b` `xs`; inputs and `expect` may be lists (one value per unknown, root,
or table cell; an oracle returns a list). In those two files `status: "warn"` means the case must raise
the ⚠, and every other case must not.

The Cases column and the block under "The counts" are written by `npm run trust:refresh` and checked by `npm run trust:check` (A93); the Python step of the refresh is `oracle.py --counts`.

| File | Cases | What |
|---|---|---|
| `home.yaml` | 1866 | exact-first Home, STD 12 digits (no `assumed` case: the G2's differing answers are `derived` with a note, items 8 and 43, G45; 1 `device`: G2 item 16); every number has a `mark:` (`⚠` for unaudited functions, a non-number that holds a float, G27, an undecided decision, or Giac's [exact, numeric] pair, G39; G47 pins the `round`/`trunc`/`normald_icdf` displays); a refusal (G39) expects its message; 21 are the accuracy cases of Find tier-0 functions, derived and checked by `oracle.py` |
| `precision.yaml` | 2982 (16 `pending`) | docs/04 section 2.3 regression list (#2–#6, #9, #17) and the 20/30-digit `oracle` cases; `settings: { digits: N }`; `kind: cas` for the CAS view (`beforeHome:` runs inputs in Home first, `afterAns:` runs CAS lines after `before` without replacing its Ans, `uses:` lists the stored names the result must report, G20); mark-only cases (no `expect`) for results whose true digits are out of reach |
| `solve.yaml` | 154 | Solve: 1-D (nearest root to the guess), systems (`kind: system`), polynomials (`kind: poly`) |
| `function.yaml` | 88 | Function app: Plot analysis (root, extremum, intersection, slope, area) and Num table rows |
| `solve-units.yaml` | 11 | Solve with units end to end (G522, G500's builder): `eqs`, `knowns` and `targets` in unit-case.ts syntax (`X*{s}*2=6*{m}`, a known `3*{p:C}`), `expect` the value in the unit of `unit` (a list for a system), or the refusal's `message` (no `expect`). The gate's `solveunits` stage runs it, then the scale sweep, which has no file: every `solve.yaml` case but `kind: poly` with each unknown v as V/L (L a known of 1 km, V in m, guess × 1000) must give the plain case's ok, "no root found" and ⚠, and 1000 × its answer on every digit both show; the cases red for the solver's own reasons are listed in `SWEEP_KNOWN` (`app/scripts/golden/solveUnits.ts`). Needs the Find index |
| `bench.yaml` | 57 | benchmark inputs (timing set; 14 `derived` values checked) |
| `units.yaml` | 486 | the unit view (G16, P15): the formula with its unit slots on the Find index's factors; a result chip's ± is `pasupm(value,sigma,key)`, one input per key (R115); value, mark, `exact` (Giac's exact text, checked by `oracle.py` against the oracle), `dim` (the dimension key) and, with an end slot, `si` (the SI value's exact text, against `si_oracle`), or the refusal's `message`; `to` is the end slot; `tap` (R60) evaluates without one and takes the alternative of that text as the end slot (`target`: `units.targets` for it). Needs the Find index (`npm run index`). The gate also holds the desktop p95 of an evaluation to ≤ 5 ms |
| `parser.yaml` | 790 | LaTeX to Giac round trip for our parser (2 known gaps, `status: gap`; group "palettes" 39); `error: true` cases must be rejected, `chips:` gives the chip table |
| `calls-baseline.yaml` | 2 totals | G52: Giac calls per Enter at 12 digits, summed over the bench inputs (CAS) and home.yaml's single inputs (Home), with the commit they were taken on. The gate's `calls` stage prints both totals and the five largest, and fails when a total is more than 10 % above its value. Raising a value is a one-line change and the package's report must give the reason |
| `invariants-known.yaml` | 0 | G43: the invariants the gate's `invariants` stage finds failing today, each with its package. The stage runs every `home.yaml` and `precision.yaml` input without settings (312 distinct, angle-only-setting cases with no angle function included, no expected values): (a) no angle function: same mark and text in RAD and DEG (252 inputs); (b) 12 and 30 digits round to the same 12-digit text (254); (c) the copy text read back by the paste reader gives the same text and no weaker mark (259); (d) `X:=input` in one mode, `X` in the other shows what the store line showed (505 runs, both directions). It passes when the failures are exactly the listed ones: a new failure, or a listed one that now passes, fails it. About 59 s on win99 for 1083 inputs; the limit is 70 ms per input (75 s at 1071; G324f1, pass 144) |
| `sweep-known.yaml` | — | G61: the oracle sweep's failures today (`app/scripts/sweep.ts`), each with the package whose fix removes it |
| `seqsweep-known.yaml` | — | G62: the sequence sweep's failures today (`app/scripts/seqsweep.ts`), each with its backlog id |
| `viewsweep-known.yaml` | — | G63: the view sweep's failures today (`app/scripts/viewsweep.ts`), each with its backlog id |
| `unitsweep-known.yaml` | — | G800: the unit sweep's failures today (`app/scripts/unitsweep.ts`: round trips, σ against the GUM, one drawing in four formats), each with its finding or backlog id |
| `casback-known.yaml` | — | G64: the CAS check-back's failures today (`app/scripts/casback.ts`), each with its backlog id |
| `findcensus-known.yaml` | — | G110: the census of Find's tier-1 functions (`app/scripts/findcensus.ts`): each function's classes in Home and CAS |
| `giaccheck-known.yaml` | — | A19: the inputs of Giac's own check suite whose answer differs on our build (`tools/probes/giac-check.mjs`) |
| `corpus.yaml` | 199 inputs, 6 sequences | G55: everyday engineering inputs with **no expected values** (rounding, statistics, distributions, trig, complex, physics formulas, stored names and functions, lists and run-once assignments), one per line under an area comment, plus short `sequences` run in order. Not a gate: `app/scripts/behaviour-diff.ts <treeA> <treeB>` runs it, with the single inputs of `home.yaml`, `precision.yaml` and `bench.yaml`, through two trees (Home and CAS, 12 and 30 digits, RAD and DEG) and prints every input whose display, mark, warn or why differs; "none" when equal; about 170 s |
| `oracle-counts.json` | `{ "exact": 225, "mpmath": 2156 }` | G202: how many `source: oracle` rows have an oracle value that is an int or a Fraction (exact; a list element by element) and how many one that is not (mpmath: a float, or a Label such as "true" from a comparison). Written by `oracle.py --counts` (the whole tree), by hand at the release only; no check reads its age, so a row added in between is no PROBLEM. "The counts" below prints the two numbers (A93) |
| `g2.yaml` | 79 items; the unanswered ones are backlog "Needs the user" 2 (G2-CHECKLIST.md is generated: `oracle.py --g2`) | G2 checklist questions and answers; `tests/golden/G2-CHECKLIST.md` is generated from it |

**Marks (docs/04 section 2.4).** In `home.yaml` and `precision.yaml` every case whose `expect` is a number has `mark:`.
`oracle.py` derives it: `=` when the oracle value equals the shown text exactly, `≈` when the text is rounded. `⚠` is
never derived: it is written by hand for functions whose result the engine cannot confirm, and needs a `note`;
`⚠ n` (n confirmed digits) is a `⚠` with a count. Where no value can be derived (no `oracle:` expression, or `expect` is no number)
a hand-written `=` or `≈` needs a `note` as well (the golden gate checks it against the engine). `numeric_kept: true` (with a
`note`) lets a case show `≈` for an exact oracle value: Home keeps the numeric value where Giac's exact form is wrong
(G923). An exception from a case's `oracle:`
expression is one problem for that case, and the check goes on. `corpus.yaml` is not checked (no ids, no values). The gate's
`oraclecheck` stage runs `oracle.py` when a `tests/golden/` file changed (G200).
A case with a mark and no `expect` is mark-only (the gate checks the mark, and that an answer came back: a number, or a
non-number that holds a float, never the input echoed back).

**Hunt rows.** The `hunt-<group>.<n>` rows of `home.yaml` and `precision.yaml` (G509) are the tasks of the architecture review's hunt (`docs/archive/arch-review-2026-11-10/hunt-tasks.yaml`), written by `node scripts/huntImport.ts home` from `app/`: `expect` from the oracle, never from what n62 showed; it skips what a golden file already holds. `node scripts/huntImport.ts raw` adds HUNT-2's rows with an oracle (G533): `<task>-home12`, `-home30`, `-cas12`, `-cas30`; a row still failing is `pending`. `node scripts/huntImport.ts views` adds the tasks of the other views with an oracle to `precision.yaml`, `units.yaml`, `solve.yaml` and `function.yaml`, in each file's own form (G534: CAS, units, Solve, Function).

**Pending.** `status: "pending"` (precision.yaml) marks a regression case written before its fix. The gate runs
it, lists it as still pending or `NOW PASSING`, and never fails on it. The package that fixes it removes the status.

**Digits.** `settings: { digits: N }` sets the significant digits of a case (default 12); `oracle.py --digits N` changes the
default for cases without it. The oracle is evaluated at N+20 and N+50 digits and must agree.

The gate also runs `tests/engine/interrupt-test.mjs` (16 forced interrupts, Giac patch 0002).

The gate's `pydiff` stage (G215, `app/scripts/pydiff.ts`, rows in `app/scripts/pydiff-rows.yaml`) runs Copy as Python's script of each row set in this venv and compares every translated row with n62's value at 12 digits; sympy, pint and uncertainties (BSD-3-Clause, test-only, never in the APK) and pint's own dependencies are pinned in the line below, and the stage fails without them.

```bash
python3 -m venv tests/golden/.venv && tests/golden/.venv/bin/pip install mpmath==1.3.0 pyyaml==6.0.2 sympy==1.14.0 pint==0.26.2 uncertainties==3.2.3 flexcache==0.3 flexparser==0.4 platformdirs==4.14.5 typing_extensions==4.16.0   # once (app/scripts/g2check.ts VENV_PINS)
tests/golden/.venv/bin/python tests/golden/oracle.py          # check expect values and the format
tests/golden/.venv/bin/python tests/golden/oracle.py --write  # fill expect for source: oracle
tests/golden/.venv/bin/python tests/golden/oracle.py --counts # G202: write oracle-counts.json (at the release)
tests/golden/.venv/bin/python tests/golden/oracle.py --g2     # regenerate tests/golden/G2-CHECKLIST.md
(cd app && npm run golden)                                    # the gate: interrupt, steps, flags, home, precision, solve, function, bench, calls, invariants, units, parser
(cd app && GIAC_MJS=<other>/giac.mjs npm run golden)          # gate another engine build
(cd app && node scripts/compare-engines.ts <a/giac.mjs> <b/giac.mjs>)   # list output differences between builds
```

**Recording a G2 answer:** put it in `g2.yaml` (`answer` with who and when, `source: device`), re-tag the
linked `assumed` cases (change `expect` if needed), then run `oracle.py --g2`. Never delete an answer.

## The counts

<!-- trust:begin (generated by npm run trust:refresh; do not edit by hand) -->

5,587 recorded answers, 16 of them open cases. 2,381 expected values are computed independently of Giac (2,156 by mpmath, 225 by exact arithmetic); 997 more are hand-derived or reference values cross-checked by machine; the other 2,209 are hand-derived expected results or behaviour guards.

111 Giac patches. 93 sent to the author: he wrote that 56 should be integrated and applied 2 in his 11 Dec 2026 source, with differences being resolved; 35 more wait for his answer; 18 not sent.

When the engine, the parser or the units change, the golden gate re-runs the answers; when a golden file changes, the oracle recomputes the expected values.

| Trap | n62 | True value | Ordinary IEEE double |
|---|---|---|---|
| Rump's expression at (77617, 33096) | ≈ -0.827396059947 | -54767/66192 | about ±1.18E21; the sign depends on evaluation order |
| `1-cos(10⁻⁸)` (RAD) | ≈ 5E-17 | 4.99999999999999995833E-17 | 0 |
| `(1+10⁻¹⁶)^(10¹⁶)` | ≈ 2.71828182846 | 2.71828182845904509945 | 1 |
| `e^(π√163)` at 30 digits | ≈ 262537412640768743.999999999999 | 262537412640768743.99999999999925 | 2.6253741264076826E17 |
| `∫ 1/x dx` from -1 to 1 | refused: "The integral does not converge" | diverges | n/a |

*The sign of the first double depends on the order the expression is evaluated in; the other doubles are what a plain IEEE double returns.*

<!-- trust:end -->
