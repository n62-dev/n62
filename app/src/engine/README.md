<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# app/src/engine: the MathEngine

The UI talks to maths only through `MathEngine` (`types.ts`); `WorkerEngine` is the implementation.

**Import direction (G147, checked by the gate's `rules` stage, `app/scripts/import-rules.ts`).** What the start chunk reaches imports from here only `types`, `defs`, `giacPrintStart`, `workerEngine`, `protocol`, `homeDefaults`, `pasdeg`, `standIns`, `nameRegistryStart` and `trust`; everything else loads in the Worker or in a lazy chunk. Nothing here imports from any folder but this one (G407: every other folder, a new one too, imports from here); the edges out are named in the check (`i18n/` for the words of a refusal; `units/types.ts` for the unit job's types, `units/evaluate.ts` for the unit evaluator that runs in the Worker). No folder but this one and the unit worker's own files (`units/evaluate`, `equation`, `build`, `dims`, `types`, `uncertainty`) reaches `homeEval`, `numeric`, `host`, `converge` or `decisions` by value imports, and a folder outside `units/` imports one of those unit files only where the check names it. Stored data (the library's version and migration) is passed in, not imported.

One line per module: what it owns, who calls it. Groups as in docs/04 section 6.1.

**Main thread (in the start chunk)**

| File | Role |
|---|---|
| `types.ts` | `MathEngine`, `CasSettings`/`CasResult`, `ValueFacts`, `EngineCancelled`, `CAS_SOFT_BUDGET_MS`; imported by `calc/`, `state/`, `apps/`, `find/`, `units/` |
| `trust.ts` | G502: trust facts (`ValueFacts`) are built here: `exactFacts`, `confirmed`, `unchecked`, `unaudited`, `failedFacts`, and combined with `weaken`, `forElements`, `inheritFrom`; pure. A `reliableDigits:` literal elsewhere fails the gate's `rules` stage (`app/scripts/facts-baseline.json`) |
| `workerEngine.ts` | starts the worker, Cancel = terminate + new worker + replay of definitions; a crash takes the same path; called by `calc/engine.ts` |
| `protocol.ts` | messages between `workerEngine.ts` and `host.ts` (via `giac.worker.ts`) |
| `homeDefaults.ts` | Home's default settings, `HOME_BUDGET_STEPS`, `safePrecision` (R103): what `calc/` reads without `homeEval.ts`'s graph |
| `pasdeg.ts` | the name of the degree factor alone; read by `state/session.svelte.ts` and `angles.ts` |
| `standIns.ts` | G311, R260: the parser's letter tables, `GREEK_NAMES` (Unicode order) and `LETTER_NAMES`, the kept-for-good data of `nameRegistry.ts`'s built-in pairs; `input/parseTables.ts` builds `GREEK` from `GREEK_NAMES` and re-exports `LETTER_NAMES`; no imports |
| `nameRegistry.ts` | G393: the one registry of defined names, display ↔ engine name (`ΔT` `DeltaT`): the grammar, the built-in pairs (from `standIns.ts`), `displayOf`, `engineOf`, `latexOf`, `displayOfGroup`, `allocate` (Giac's free test injected), `validate`, the session's snapshot (`setNames`, G394); `isStandIn` (by which `ourNames.ts` takes `beta_`, `e_`, … as the user's names), `writtenAsDisplay` (Copy and the formula text); `typedName` and `pairLatex` re-exported from `nameRegistryStart.ts`; only a pair spelled differently is drawn specially; pure; not in the start chunk |
| `giacFree.ts` | G394: Giac's free test of engine names, one Giac call for all (`[X,evalf(X),type(X)]` prints `[X,X,identifier]`, or the user's own stored name); the host's `isGiacFree` and the worker's `giacFree` request; the registry's start re-check and allocate ask it (`state/nameStore.ts`) |
| `nameRegistryStart.ts` | G393: the registry's part the start chunk reads: `typedName`, `pairLatex`, `greekCommand` and the pairs spelled differently as `setNames` leaves them (engine name → display, LaTeX); `render/home.ts` draws with it |
| `exactLiterals.ts` | G163: decimal literals as exact rationals (`toExactLiterals`), pure text with no engine; `homeEval.ts` re-exports it, the unit view's chunks read it from here |
| `precisionFacts.ts` | G163: `precisionFacts()` maps a Home result to the facts `format.ts` reads; pure, a module of its own so the start chunk does not carry it; `homeEval.ts` re-exports it |
| `format.ts` | Home number formatter (D5): STD/SCI/ENG/FIX/PFX from a BigInt-derived `DecimalValue`, no engine round trip; `markOf()` and `formatConfirmed()` turn the engine's facts into the mark and the digits shown; called by `state/`, `render/`, `apps/`, `clipboard/` |
| `intMath.ts` | G858: `gcd` (bigint and number, of the absolute values) and `pow10`, written once; no imports; not in the start chunk (keyboard.ts uses a loop, so the start does not grow), the Worker, the unit files and the lazy parts take it (import-rules.ts, rule 6) |
| `polarDigits.ts` | G312: how many digits of r and θ of a polar form the confirmed digits of its value confirm (an error bound carried through abs and arg); out of the start chunk, run by `state/cycleForms.ts` where r and θ are computed, the counts kept in the history item |
| `formatBase.ts` | G228: `formatBase()` writes an integer text as `0x…`, `0b…` or `0o…` in a word of n bits (BigInt on the digits, never `Number`; an error value for a non-integer or a value outside the word); pure, loaded lazily by the base display |
| `defs.ts` | the definitions log (docs/04 6.2): plain data and pure functions used on both sides; called by `workerEngine.ts`, `host.ts`, `find/`; the stored log's load check `validDefs` is `defsCheck.ts` |
| `defsCheck.ts` | R782: `validDefs`, the stored log's load check, out of `defs.ts` so the start chunk does not carry it; `workerEngine.ts` imports it dynamically while the store is read; `state/backup.ts` calls it too |
| `rational.ts` | R832: `decimalFromRational`, a rational as a DecimalValue, out of `format.ts` so the start chunk does not carry it; called by `numeric.ts`, `homeResult.ts`, `polarDigits.ts`, `state/resultItem.ts`, `clipboard/text.ts` |
| `readFacts.ts` | R832: `readValueFacts`, stored facts read back as ValueFacts, out of `types.ts` so the start chunk does not carry it; called by `defsCheck.ts` and `state/storedItem.ts` |
| `giacPrint.ts` | G105: the one reader of Giac text (string skip, bracket walk, names, lists, G363's arithmetic tree `arithmeticOf`); imports only `giacPrintStart.ts`, its own part; used by nearly every module here and by `state/resultItem.ts`, `units/` |
| `giacPrintStart.ts` | R264: `giacPrint.ts`'s part the start chunk reads (the string skip, the walk, the name pattern, `balanced`, `isName`, `names`, `mapNames`, `RATIONAL`), re-exported by `giacPrint.ts`; no imports; used at start by `render/home.ts`, `state/results.ts` |

**Worker side: the host and the Home pipeline**

| File | Role |
|---|---|
| `giac.worker.ts` | the Web Worker: its loader is `giac.mjs` (copied to `app/public/engine/` by `npm run engine:copy`), bundled into its script; it instantiates the wasm `workerEngine.ts` compiled on the page (G863), or fetches its own, and runs `host.ts` |
| `host.ts` | engine side, synchronous, UI-free: Home/CAS modes (D3), syntax-error detection, replay log; also runs in Node (golden runner, tests) |
| `giacApi.ts` | G829: what `host.ts` needs from a loaded Giac module (`GiacApi`, `LoadedGiac`, `GiacLoader`) and the loaders' setup (`setGiacHostGlobals`, `messageBuffer`); no imports but a type; re-exported by `host.ts`, which `giac.worker.ts` and `nodeGiac.ts` import |
| `defsReplay.ts` | G314: the definitions replay over `EngineHost`'s state: our definitions on first use (`needOurs`), the user's functions that wait until an input names them (G83, `need`), the log's entries in batches of `REPLAY_BATCH` (G29, `replay`); called by `host.ts` (`need`, `restore`) |
| `defsLog.ts` | G827: this engine's copy of the definitions log over `EngineHost`'s state: `byName`, what an input that may store changed (`defsAfter`, a variable's value as its command in `snapshot`), the entries `restore` migrates (G46, G67, F58; `takeMigrated`) and the purges of names a command cleared (G93, `followLost`); called by `host.ts` |
| `hostTree.ts` | G829: `HostTree`, the tree helpers over `EngineHost`'s state: Giac's tree of the input (`treeOf`, parsed once per Enter) and of a stored text (`treeFrom`), a program's kept stores (G100 `keptOf`), the bodies `nonsquare.ts` walks (G101 `bodiesFor`), how an input stores (`formFor`, `storesIn`), the names it may change (G104 `candidatesOf`), reads (G99 `readsOf`) and may lend facts by (`mayLend`); called by `host.ts`, `hostReads.ts`, `hostAfter.ts` |
| `hostReads.ts` | G829: `HostReads`, an input's reads before it runs in `home()` and `cas()`: the stored variables it uses (F28 `usesOf`, G213f1 `valuesOf`), the variables with a unit or σ it reaches (G392, G550 `unitNamesOf`) and the stored functions it reaches (R552f1 `programsOf`); called by `host.ts` |
| `hostAfter.ts` | G829: `HostAfter`, the call after an input (G65, G67, G102 `after`): Giac's settings checked and put back, the names read, the stored table read again where it may have changed (G104), the assumptions an input left put back (G92) and the log's names Giac no longer holds (G93); holds `AfterInput` (re-exported by `host.ts`), the post and the assumption risk; called by `host.ts` |
| `casSteps.ts` | G314: `casRun`'s steps after its first run: Giac's error, the decisions taken again, Home's refusals, the result as a checked number or Giac's text; `host.ts` sets the run up and passes a `CasRun` |
| `storedMark.ts` | S53f1, G317: `storedMark()` gives the mark (equals or approx) a stored variable carries into Vars, and `sideShown()` the preview and mark of a name set beside the result (its own value as Home shows it, Ans kept); worker side only, called by `host.ts`, `defsLog.ts`; `defs.ts` must not import it, as that would pull the formatter into the start chunk |
| `shownText.ts` | G317: the CAS view's text of a value that is not one checked number (floats at the view's digits, regrouped, DEG text, `when`, list braces), one path for the CAS result and for a name set beside a result (`nameShown()`, never Giac's print at P); called by `host.ts` and `storedMark.ts` |
| `dead.ts` | G183: `deadEngine()`, whether a throw out of a request left the engine dead (`memory` G24, or `crash`: a wasm trap or a stack overflow), so the client restarts it; called by `host.ts` |
| `regrouped.ts` | G575: the shown form of a result that is not one checked number: Giac's `regroup` when it merges factors or reduces numbers (4*pi/8 → 1/2*pi), and `normal` for a constant when strictly shorter (2*sqrt(3)+3*sqrt(3) → 5*sqrt(3)); a constant's rewrite only with the same value, read through the bridge at 30 and 50 digits (G575f1); called by `shownText.ts` and `homeEval.ts`, which re-exports it |
| `homeEval.ts` | exact-first Home (from the Phase 0 spike): results carry a `value` and the precision facts; `sigfig` and our other engine definitions; called by `host.ts`, `solve.ts`, `analysis.ts`, `units/` |
| `homeResult.ts` | G372: `HomeResult` and a numeric result built from its element facts (`resultFromFacts`), with the proofs that make an exact scalar rational and the ⚠ of an undecided result; out of `homeEval.ts`, which runs them and re-exports the type and `resultFromFacts` |
| `numeric.ts` | honest precision (docs/04 2.4): the agreement check at two precisions, the re-evaluation of floats, the double fallback; re-exports `numericRead.ts`; called by `homeEval.ts` and most guards |
| `numericRead.ts` | G826: `numeric.ts`'s first part, the `Giac` handle, the precision an input asks for (`askedDigits`, `isAudited`, `whyOf`), shapes and the readers of a value's parts (`atParts`, `valueAt`, `ElementFacts`); called by `numeric.ts`, which re-exports it |
| `gammaPole.ts` | G856: whether a whole `evalf`/`approx` of Γ of a constant real is decided by the MPFR reads at S and S + 20, its double read not sharing the digits shown (next to a pole a double of the argument has lost the distance); called by `numeric.ts` |
| `names.ts` | G315: the lists of Giac's names (`AUDITED_FUNCTIONS`, `PERIODIC`) and the prints of names (`namePrint`, `notBuiltin`), out of `numeric.ts` and `converge.ts` so engine/ has no import cycle (`importCycle.test.ts`); called by `numeric.ts`, `complex.ts`, `converge.ts`, `literalPrec.ts`, `degrees.ts` and the guards |
| `lname.ts` | G771: `namesOf`, Giac's lname of an expression (the names in it) from the bridge's elements; called by `converge.ts`, `novalue.ts` |
| `decisions.ts` | G38: the decisions Giac makes inside an exact evaluation, and their second run at P+20 and P+40; called by `homeEval.ts`, `host.ts` |
| `floatPivots.ts` | G845: whether a float rank's kept pivots (lu's U) hold between two precisions (`floatPivotsHold`), else the rank is ⚠ as G806's; called by `decisions.ts` (decideTwice) |
| `counts.ts` | G405: `size`, `dim`, `nops` of a list Giac computed with floats take the list's mark (⚠ when a function in it is not audited, else ≈), never =; called by `homeEval.ts` |
| `rootCount.ts` | G527 (HUNT-2's rule C): a whole `solve(eq,x)` of a rational polynomial (degree 1 to 30, no assumption on x) whose answer shows fewer real elements than `nops(realroot(p))` is refused (`rootsLost`); one Giac call; called by `homeEval.ts` and `casSteps.ts` |
| `decisionAlias.ts` | G360: Giac's other spellings of the decision functions (`ceiling`, `IP`, `FP`, …) → the canonical name (`DECISION_ALIAS`, census in `tools/probes/g360/`), the angle commands' through `angles.ts`; called by `decisions.ts`, `numeric.ts`, `converge.ts` |
| `facts.ts` | the mark facts that stored names lend (M4-7); called by `host.ts` |
| `nameShape.ts` | R818: `shapeOfName`, what a stored name holds (list, matrix, complex) from the bridge's kind and `subtype` (the one eval, reason in its header); called by `defsLog.ts` when a name is stored (snapshot) |
| `stateRead.ts` | G65: which names an input stored and read, from Giac's own state; called by `host.ts`, `facts.ts` |
| `chipFacts.ts` | G49: a result reused through Ans or a chip (`pasr_<k>`) keeps its facts; called by `host.ts`, `workerEngine.ts` |
| `nameSigma.ts` | G371: a name stored from a result keeps its σ and its unit chip's unit; a Home read of it takes its σ as a chip's; called by `host.ts` |
| `casLent.ts` | G914: the facts of the inexact chips and constants a CAS line holds by value, on its result and the names it stores; called by `host.ts` |
| `constUnc.ts` | G26: constants sent by name (`pasc_<id>`) with CODATA values and σ; the first-order σ of a Home result and its `uncDigits`; called by `host.ts` |
| `constBasis.ts` | G81: an inexact constant's basis (value over its measured leaves); called by `constUnc.ts`, `units/` |
| `converge.ts` | G39: refusals for a divergent integral or series and a limit that does not exist; called by `homeEval.ts`, `host.ts`, `analysis.ts` |
| `trigFamily.ts` | G854: the later members in [a, b] of a singular family whose trig argument is not linear (tan(1/x)/x² at 2/(3π)), from the bridge's tree of f, for the integral check's points; called by `converge.ts` |
| `zeroIntegral.ts` | G841: a whole definite integral whose exact run timed out is exactly 0 when simplify makes its integrand 0 and romberg's value at P and P + 20 is 0 within 10^(10−d) and shrinks; called by `homeEval.ts` |
| `icdf.ts` | G44: inverse distributions polished by substituting back; called by `homeEval.ts`, `numeric.ts` |
| `icdfForms.ts` | G847: `icdf(law(args),p)` as `law_icdf(args,p)` and a user function that reaches a polished call as its program, before the run, so the polish reads them (G847f2: one passed uncalled, `map([p],f)`, is ⚠); called by `homeEval.ts`, `host.ts` |
| `icdfDecide.ts` | G846: a decision over a polished inverse distribution (a cut, an `==` or `≠` test) read on the polished values at P, P + 20 and moved by ±10^(10−P), a tie refused; called by `homeEval.ts`, `casSteps.ts` |
| `eseries.ts` | IEC 60063 E-series as published (G30); called by `homeEval.ts`, `decisions.ts`, `host.ts` |
| `binary64.ts` | G140: whether a part Giac printed holds only a double's bits (exact BigInt); called by `numeric.ts` |
| `hugeAngle.ts` | G814: a periodic call whose angle is past the cap, sized by MPFR's log10 without a reduction (`angleTooBig`, `namedAngleTooBig`), a decision on one (`decidesOnHugeAngle`) and Home's ⚠ 0 answer (`hugeAnswer`, `NO_DIGIT`); called by `homeEval.ts`, `host.ts`, `defsLog.ts` |
| `literalPrec.ts` | G141: where the agreement check starts for an input with a long exact literal (its digits plus P); called by `numeric.ts` |
| `constDouble.ts` | G363: the double value and the log10 magnitude (past the double's range) of a constant expression as `giacPrint.ts` `arithmeticOf` reads it (numbers, `pi`, `euler_gamma`, elementary functions; any other name gives NaN), the magnitude bound of a power of a constant base; called by `literalPrec.ts` |
| `rootofNoise.ts` | G60's rounding-noise rule for a part of a non-real value; G324: a part 0 in the double and not at P is read at P + 20 and shown as 0 when it is noise; called by `numeric.ts` |
| `rootofDecimals.ts` | G624: the decimal drawn beside each rootof element of an exact CAS answer (`1/54·rootof(…) ≈ -1.879…`; text, `full` and Ans stay Giac's); called by `host.ts` |
| `doubleElements.ts` | G172: the double fallback of a result with no MPFR value, element by element in a list or matrix; called by `homeEval.ts` |
| `approxClimb.ts` | G404: CAS's approx or evalf of a value finite only higher up the climb (`approxClimbed`: decided again, facts from `doubleElements.ts` climbedFacts, the number kept); called by `host.ts` |
| `complex.ts` | G50, G60: the complex workaround (our atan); called by `numeric.ts`, `homeEval.ts`, `stateRead.ts` |
| `powers.ts` | G59f1: powers that Giac's exact evaluation may move to another branch; called by `homeEval.ts` |
| `asked.ts` | G91: the precision an `evalf(e,n)`/`approx(e,n)` asks for, made a literal; called by `host.ts` |
| `assumed.ts` | G92: an assumption Giac's `simplify` leaves is put back; called by `host.ts`, `stateRead.ts` |
| `assumeWords.ts` | G623: about(x) and purge(x) of an assumed name (Giac's assume vector) said in words, Ans the name; called by `casSteps.ts`, `homeEval.ts` |

**Worker side: what Giac must not answer as text (guards of docs/04 6.1)**

| File | Role |
|---|---|
| `bridge.ts` | G85: typed wrappers for the JSON exports of `engine/giac/wasm/api.cc` (names, stores, settings, a value's kind); called by `host.ts`, `numeric.ts` and the guards |
| `ctxGate.ts` | G102: Giac's `Digits` set through bridge-1, applied before the next call; called by `host.ts` |
| `tree.ts` | G103: the tree of a quoted input or stored body for `nonsquare.ts` and `novalue.ts` |
| `stores.ts` | G100: whether an input stores, from Giac's tree; called by `host.ts`, `homeEval.ts`, `defs.ts`, `library.ts` |
| `capture.ts` | G912, G922: a definition or a line by which a function would read a name that its caller binds (Giac's dynamic scoping), refused in words before it is stored or run, from Giac's trees; called by `host.ts` |
| `captureFlow.ts` | G922: the captures in one tree: a function called under a binder, and one handed to a call and used there; called by `capture.ts` |
| `flags.ts` | G67: Giac's global settings that user text can change, put back after the call; called by `host.ts`, `stores.ts`, `library.ts` |
| `ourNames.ts` | G54: our replacements for Giac functions by the name the user writes; called by `input/emit.ts`, `host.ts`, `library.ts` |
| `listargs.ts` | G111: functions that read one list argument as their argument list; called by `homeEval.ts`, `host.ts` |
| `listargsTable.ts` | generated table for `listargs.ts` (`tools/probes/list-args.ts`); the evidence behind it is `tests/engine/listargs-evidence.ts` (G189), read by `listargsTable.test.ts` only |
| `listIndex.ts` | R630: an index of a list or matrix (`L(2)`, `M(1,2)`) that is no whole number or outside, refused; called by `homeEval.ts`, `host.ts` |
| `matrixType.ts` | G130, G173: Giac's matrix subtype printed as `matrix[…]`, at any depth; called by `homeEval.ts`, `host.ts` |
| `sequences.ts` | G119, G173: Giac's sequence answers as a value or a list, none refused; called by `homeEval.ts`, `host.ts` |
| `storedCases.ts` | G929: a stored piecewise with an open == or ≠ test evaluated once more (patch 0110); called by `homeEval.ts`, `casSteps.ts` |
| `nonsquare.ts` | G97: powers of a non-square matrix; called by `homeEval.ts`, `host.ts` |
| `novalue.ts` | G78: no number that went through a division by zero; called by `homeEval.ts`, `listargs.ts` |
| `polyvec.ts` | G106: a list plus or minus a number read as polynomial coefficients; called by `homeEval.ts`, `host.ts` |
| `stats.ts` | G223: our `linreg` and `stats1` definitions, G361: `linterp` (a value between two rows of a table), and their refusals in words; read by `homeEval.ts` (ENGINE_DEFINITIONS) and `converge.ts` (errorRefusal) |
| `wordOps.ts` | G229: our `shl`, `shr`, `rotl`, `rotr`, `bnot` in a word of 8 to 64 bits (docs/04 5.4) and their refusals; read by `homeEval.ts` (ENGINE_DEFINITIONS) and `converge.ts` (errorRefusal) |
| `wordSettings.ts` | R194: the word ops' definitions for the word of the settings (`word`, `signed` of HomeSettings and CasSettings), swapped into wordOps.ts's defaults; the host only (the worker, not the start chunk) |

**Angles (route R, S14)**

| File | Role |
|---|---|
| `angles.ts` | R64: the angle mode in Giac text: `rewriteAngles`, `dropAngleFactor` and the tables (`ANGLE_IN`, `ANGLE_OUT`, …); called by `input/emit.ts`, `homeEval.ts`, `host.ts`, `library.ts`, `units/evaluate.ts` (moved here from `input/`, G147) |
| `degrees.ts` | G46: a symbolic result is radian text, read in degrees in DEG; called by `homeEval.ts`, `host.ts` |
| `degValue.ts` | G918: in DEG an exact CAS answer that is a number still holding a trig call is drawn as its value, with the facts `approx` gives; called by `casSteps.ts` |
| `angleMigration.ts` | G46: the stored definitions log and library text brought to route R; loaded by `state/migrations.ts` |

**Apps and stored text**

| File | Role |
|---|---|
| `solve1.ts` | Solve-app strategy for one equation in one unknown; called by `solve.ts`, `analysis.ts` |
| `solveCorners.ts` | G844: the exact points a root or sign change of `solve1.ts` may stand for (an integer, a simple fraction, a zero of f's denominator) and f there: a hole, a jump through 0, a pole or jump (a corner for the Extremum); called by `solve1.ts` |
| `orderedDoubles.ts` | G842: the double halfway between two in the ordered doubles, for the bisections toward a domain edge; called by `solve1.ts` |
| `infoCodes.ts` | G505: the info line of Solve and of the Function analysis as codes (`{ code, args }`, a closed union and its builders; no English); wording is `i18n/enInfo.ts`; called by `solve.ts`, `solve1.ts`, `analysis.ts` |
| `rootAtHome.ts` | G607: a root of an equation with the unknown in an integral's, sum's or product's bound substituted back on Home's road (every unknown and known put into the text first), one equation and systems; `keepingAns`; called by `solve.ts`, `analysis.ts` |
| `solve.ts` | Solve app engine side: systems, polynomials, every candidate polished; called by `host.ts` |
| `analysis.ts` | Function app: the Num table and the Plot analysis menu (root, extremum, intersection, slope, area); called by `host.ts` |
| `zeroProof.ts` | G853: whether the y of an extremum or an intersection is 0 in truth (an exact x* with f′ or f − g and f exactly 0); called by `analysis.ts` |
| `matrixRead.ts` | R188: the matrix sheet's reads through the bridge: which names hold a matrix, their sizes and elements with Home's facts; called by `host.ts` (posted by `calc/matrices.ts`) |
| `plotValues.ts` | R361: the Plot's read of the stored names a Function definition uses (R361f1: the names from Giac's tree of its text, `host.ts` plotValues): each one's kind from the log and a variable's value from the bridge's parts, with its σ and unit (G371); called by `host.ts` (posted by `calc/plotValues.ts`) |
| `unitDims.ts` | G500: Solve with units: the dimensions of the unknowns and of each equation from the terms' exponents (one `linsolve`), then the unit view's check of each equation; what it shares with the unit evaluator comes in as `DIMS_KIT`; called by `host.ts` |
| `decimalLatex.ts` | R189f1: a plain decimal as the entry line types it (its exponent after the mark ᴇ); called by `matrixRead.ts` and the Solve app |
| `library.ts` | S4, G33: the library file, read as a whole, defined through `cas()`, tested; loaded lazily (`state/libraryFormat.ts` passes it the stored data's version and migration) |
| `libraryHeader.ts` | R59f1: the library file's stamp line (`HEADER`) and size limit (`LIB_MAX_BYTES`), imports nothing; imported by `library.ts`, `state/libraryFormat.ts` and `views/libraryJobs.ts` (lazy chunks, so the main thread gets these bytes and not the reader) |

**Node only (never bundled)**

| File | Role |
|---|---|
| `nodeGiac.ts` | loads a Giac build in Node for tests and the golden runner (`GIAC_MJS`, `GIAC_OUT`, else `engine/giac/_out/gsl`) |
| `fakeGiac.ts` | a `Giac` that answers evals with fixed texts, for tests without an engine |

```ts
const engine = new WorkerEngine();          // at launch (D2)
await engine.ready();
const h = await engine.home("1/3", defaultHomeSettings);   // h.display "0.333333333333"
const c = await engine.cas("sqrt(8)", defaultCasSettings); // c.latex: Giac latex(), tidy up and render (D4)
await engine.cancel();                       // pending calls reject with EngineCancelled
```

- **Modes (D3).** Home: exact with Giac's interrupt after `budgetSteps` checks (G82; 300 ms on the desktop), then floats; power limit 1e5.
  CAS: no fallback, `hardTimeoutS` (600 s) is only a safety net, the UI shows Cancel prominently after
  `CAS_SOFT_BUDGET_MS`; power limit 1e8. The host re-applies a mode only when mode or settings change.
- **Ans.** Home keeps its answer in `pasans`, CAS in `pcasans`; user variables are shared (one Giac context).
- **Precision (G2, docs/04 2.4–2.10).** Every result carries `facts: ValueFacts` (G76, `types.ts`): `exact`, `reliableDigits`
  (null = not limited), maybe `warn` with `why`, `inexact` and `uncDigits`; carriers pass it whole;
  `display` shows confirmed digits only. Exact non-rationals: `evalf` at P = max(40, digits+10) and P+20 (one more step to
  P+40 if they disagree). A float Giac's numeric code returned on the exact path: run again with a double and with MPFR
  (`warn: "unaudited"` unless every function is in `AUDITED_FUNCTIONS`), or at P and P+20 when all are audited. Float
  fallback: W = max(workDigits, digits+10) and W+20. CAS: typed decimals exact (P9); a float result gets `numeric`.
  `full` is the exact text (≤ 2 kB) or every confirmed digit up to P. `grep warn`/`markOf` for the details.
- **Errors.** `error: "syntax" | "timeout" | "engine"` for the UI's own translated message; Giac's text is in `display`/`text`. G39 adds the refusals `"integralDiverges" | "seriesDiverges" | "noLimit"` (`converge.ts`: a number for a divergent integral or series, or a limit that does not exist), G618 `"sumUnchecked"` (`sumcheck.ts`: Giac's closed form of Σ to ∞ that the series' own terms contradict); their text is `error.<code>` in `i18n/enEngine.ts`.
- **Replay.** Definitions (`:=`, `=>`, `purge`, `assume`) are logged in the form that ran and replayed into a new worker.
  Not replayed: `Ans`, random values are re-drawn.

Tests: `npx vitest run src/engine` (the real-engine tests are skipped when no Giac build is found).
