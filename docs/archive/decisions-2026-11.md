<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# decisions.md's entries of Opus passes (S55, archived to make room)

Moved here as they stood (links adjusted to this folder): decided entries of Opus passes whose rule now stands in code, tests or a doc. None is an owner rule; the owner's entries, and those an open package edits in place (R4b, R15b, R21, R299), stay in [../decisions.md](../decisions.md). The full texts of the Archived ones: [decisions-2026-10.md](decisions-2026-10.md).

- **A64: a reply that says not done ends the run before the checks (Opus pass 93),** only as the done field (A64f1). Archived, "Opus pass 97". Would change if: a finished package ends NOT MERGED on it.
- **G125 (Opus pass 5): a bug an earlier merge already fixed** keeps its tests as regression tests that fail on the stock build, and merges review-only. Rule: brief section 8a (A71). Would change if: a test passes on stock too.
- **S2: one menu system (2026-10-13).** Rule: [r8-menus.md](r8-menus.md) sections 5–6 (M1–M7). Archived, "Opus pass 96". Would change if: a G2 answer contradicts a rule.
- **G133f1 (Opus pass 24):** Home's "Underflow" for an exact 0 it cannot prove (`re(asin(i/10))`) is a bug line, F139 (wrong reason, no wrong number), not a plan change.
- **G138 (Opus pass 69): a nightly known row names one tree, not a shape:** a shape would hide a new cause that shrinks to it (F175: ∛ of F151's leaf); G141 removes F151's families. Would change if: one cause fills two weekly reports.
- **R261 (Opus pass 135):** Symb's ☰ lists Clear, then R83's pointer row; Esc on Solve's Num value line puts the value back; a new value takes Clear or ⌫ first (docs/05 3.5). Would change if: the owner wants type-to-replace.
- **G557 (Opus pass 213): patch 0045's dropped square root is a fix, not a plan change:** `normal(sqrt(2^(1/3)+3^(1/3)))` and two more show `= 1` (right 1.64382803851; mpmath), an exact wrong answer of our own patch, so G340f1 fixes 0045 at its cause before features (brief 0's order; a fix row after the freeze). Would change if: the cause is past a day of work (then Needs the user). Done: G340f1 (run 1355), cause under a day.
- **G78 (Opus pass 45; F50, F51):** `√(asinh(asin 3.7))` stays refused at Home's budget; a series or limit at ±∞ keeps Giac's infinity. Archived, "Opus pass 106". Would change if: the owner wants these refused or computed.

## Moved 2026-11-27 (Opus pass 254: decisions.md over 39 kB; its rule stands in docs/05 3.5)
- **R98, Clear and Delete:** rule: docs/05 3.5 (cancelled and note rows too; one Undo copy per view; a backup never holds it). Archived.

## Moved 2026-11-22 (coord, owner's yes: room for the 2026-11-22 packages)

- **R780's `.` and space in Find (pass 225):** on an empty query they pick rows 11 and 12, as the digits pick 1–10; a hardware `.` or space there picks too (Shift + `.` types `.`); with a typed query they do what they did before. Would change if: a query needs `.` first.
- **R777's question (pass 223): one rule at finger-down, not a later click and not more dimmed keys.** The look, pop and click stay at finger-down; a key drawn dead, or a press that one predicate in route.ts says is dead (route() takes its dead branches through it, so no second copy), gets only the double pulse; a press only the route's later steps find dead (the unit pad) keeps R112's three pulses. Would change if: the owner hears a click on a key that does nothing.
- **Plot's ☰ keeps its numbers (R785, pass 222):** To Home is always the ninth row, off with "No result yet" until a Root or other answer, and Mode the tenth, so no row's number moves with the state (docs/06 3b); R262's ninth row shown only with an answer goes. With ten rows Plot's ☰ may scroll at 412 × 1000 too; a test asserts what the real size does, never a viewport picked to pass. Would change if: the owner's look at the beta wants Plot's ☰ whole at 1000 px tall.
- **Our Giac text binds only `pas…_` names (pass 123; G303, F205):** no user can type one; a free name in a cdf or icdf call gives no number, the inverse ones too (G221f1). Would change if: the parser takes a trailing `_`.
- **R286 (pass 153):** a σ chip limits the value at σ's last confirmed decade, then markOf (`1000.5 ± 0.0707`, 3 digits: ⚠ 8 at STD 12).
- **σ's forms and budget (pass 199; G270, G272, G273):** no relative σ for an absolute temperature, a level or an offset end slot; R328 reads a key's kind (`pasr_`), never its run number. Archived.
- **A cut in a feature package (R782, pass 223):** the budget's cut belongs to the package that needs it, not to scope creep; a cut whose chunk can fail to load leaves stored data unwritten, with a test (R782's stored log check).
- **R41 at font scale 2.0, as built by R703 (2026-11-22):** the fit measures after the WebView's text zoom and writes back through it; faces, legends, the bar's text and sheet rows shrink to their floors, then end in … with the whole text kept for the screen reader; the bar keeps its 28 px, its format and digits chip shrinking first (rule: docs/05 3.7). `WebSettings.setTextZoom(100)` was turned down: it would ignore the user's own text size, which those who set it need (accessibility). The gate is the device test at font_scale 1.3, 1.5 and 2.0 (`tools/fontscale-device.sh`, R703f1: the Tab One, test builds, nine screens each). Phase-1 95028148: `FONTSCALE 1.3: zoom 1.3 smallest 17.16px cut 0`, `1.5: smallest 19.8px cut 0`, `2: smallest 26.4px cut 0`, all three red (1.3: "Home" and π pass their controls, Mode's "Number format" is cut; 1.5: also ☰, ∫ CAS, Deselect and Help's Settings key; 2.0: also the format chip, ▾, three more Mode rows, "Got it" off the screen). The branch: `FONTSCALE 1.3: smallest 13.2px cut 2`, `1.5: smallest 13.2px cut 2`, `2: smallest 16px cut 2`, all green; the 2 cut are the tabs' names, kept at the WebView's own minimum font size (8 CSS px before the zoom), which ends them in …. A place tab whose name does not fit shows its glyph alone, never "Ho…" (pass 228, R703f1's question; built by R856; moved here by pass 231). Would change if: a face is ellipsed at 1.5, or text still cut at 2.0.

## Moved 2026-11-23 (Opus pass 231: decisions.md under 1 kB left)

- **Home/CAS ☰ of four rows (owner, 2026-11-20, R830; R720 had seven):** 1 Delete, 2 Share session, 3 Clear history, 4 Export ›. Store, Copy and Paste left because each has a route of equal or lower cost (the picked row's bar, Shift + Select, Shift + Deselect, Ctrl + V); Delete is first because it is TalkBack's only route (a swipe needs a gesture TalkBack does not pass on). Insert and Recall went in R720 (Enter and ◀ on a pick do their jobs). Rule: docs/05 3.3, 3.5. Would change if: the counters show keys-only users missing Copy or Paste on ☰.

## Moved 2026-11-23 (Opus pass 233: decisions.md under 1 kB left)

- **A ratio chip (G369, G782; pass 229):** a chip in one ratio unit (%, ‰, ppm, ppb) is its pure number wherever it goes: Home and CAS (G782); in the unit view its slot holds the ratio (`chip × 200 m` with 0.42 % is 0.84 m, not 84 m) and Store ▶ stores the pure number with its σ (G782f1). Built. A pure number in another unit (rev) keeps "unit dropped" in Home; Ans of a % or rev result is refused in the unit view (R259). Would change if: the owner wants the ratio dropped there.

## Moved 2026-11-23 (R873 fix round 1: decisions.md at 39,998 B; its rule stands in docs/04 and `parse.ts` `markThen`)

- **R376, a letter or bracket after a mark (pass 232, P5):** stays a product as Giac reads it (`5!x` = 120·x, `2%x`, `30°(1+2)`), as `2x` and `2(1+2)` do; only a digit, which runs into the mark, is refused (`parse.ts` `markThen`), or a result chip, which draws its digits (R376f1). Would change if: a user reads `30°(15)` as minutes.

## Moved 2026-11-24 (Opus pass 237: decisions.md at 40,000 B; built, rule in docs/05 and docs/06)

- **Super mode dropped (owner, 2026-11-22):** no super mode, no Super + ⌫ or Super + ◀ ▶, no green (R810, R811, R850 and R845's mock-up deleted; the 2026-11-21 yes on docs/06's lines withdrawn, the lines stay). Select then ⌫ deletes a block; a key held any length gives the same output as its tap (no hold on a user key); setup input never mixes with maths input (no Find + Store ▶ onto a key). The unit view moves slot to slot by two buttons beside → Check (R853); with nothing shown above their row their 44 px touch area takes the field's blank bottom (about 8 px, no slot's box), and R852's 40 px stands (pass 228). Settings › Your keys is one window: U1–U6 in their keypad places, the picked key's slots below, Clear makes a key "+" again; a tap on an empty "+" opens only its small sheet, the same rows (R849, R848; mock-up yourkeys-onewindow.html, outside the repo). N62 Light's Enter: orange A `#c26a00` (R843). The unit view's reading beside → Check (R852); the field's top may still rise 0.64 px on the first unit (MathLive's filled slot; its bottom and → Check stay), no package (pass 228).

## Moved 2026-11-25 (Opus pass 244: room for G801's default; built, rules in docs/04 2.8 and docs/05)

- **R746's exact maths on the line (run 1400):** a result goes as its maths only when its drawing is its exact value (rule: docs/04 2.8, `render/exactMaths.ts`); `\left[…\right]` reads as Giac's vector, a typed bare `[` stays refused. Would change if: the owner wants `\cdot`, or a result kind that should go plain stays a chip.
- **A phone held sideways (R860; pass 230):** no layout of its own (mh-C decision 5: the wide layout is for tablets and desktops); at 915 × 412 the history is 16 px, the mark is left out and the hint's line sits mostly out of sight. Would change if: the owner uses a phone sideways.
- **R41 at font scale 2.0, as built by R703 (2026-11-22):** faces, legends, the bar's text and sheet rows shrink to their floors, then end in … with the whole text kept for the screen reader; no `setTextZoom(100)`; a place tab that does not fit shows its glyph (R856). Archived ("Moved 2026-11-22"; pass 231; moved here by pass 247). Would change if: a face is ellipsed at 1.5, or text still cut at 2.0.

## Moved 2026-11-26 (Opus pass 248: room for R881's, R883's and R885's defaults; built, rules in docs/05 3.2, docs/03 rule 9)

- **The bar on the keypad (owner, 2026-11-17, R722; 2026-11-20, R783, R785; 2026-11-22, R856):** the status line is the keypad's top edge (28 px; the lock's `bar:`), Home and slot 2 one tap each (owner, 2026-11-20, R782: Home fixed, slot 2 CAS until a second tap on it opens the Apps sheet "Slot 2"; APP▾ outside the track opens the apps; `Settings.barSlot`). Rule: docs/05 3.2, docs/03 rule 9. The angle is a word in one group with the format, never an icon (owner, 2026-11-22, R856). Would change if: over 2 % of angle-word taps are undone within 3 s in four weeks (`bar.angle.undo` against `bar.angle`, under their own key `bar-uses`; Settings › Counters › Removal tests › Angle chip).
- **P16 (2026-10-18, 2026-11-06): results mode folds the keypad** by a swipe down on the entry line (R53, R283), ⌄ and the folded bar (owner, 2026-11-17, R724; owner, 2026-11-20: ⌄ on the bar, a 28 px target, R786; owner, 2026-11-20, R782: the folded bar shows ⌃, Home and slot 2 at the open bar's x); a tap on the line unfolds (owner, 2026-11-22, R868); Plot folds too, the graph at the same scale (owner, 2026-11-23, R928). Would change if: under 14 folds or 10 actions while folded in 14 days; ⌄ makes under 5 % of folds in four weeks (`fold.tap`; then ⌄ goes, the bar stays). Archived.

## Moved 2026-11-26 (Opus pass 249: decisions.md over 39 kB; rule in rules section 10)

- **The declutter (owner, 2026-11-05 evening): history lives in git.** Rule: rules section 10. Archived. Would change if: a deleted file is needed back twice a month.

## Moved 2026-11-27 (Opus pass 250: decisions.md over 39 kB; built, the rules in code and docs/05 3.10)

- **Owner answers of 2026-10-25 and 2026-11-02 to 11-08 (pipeline):** built; a 1507 ms CAS-last cold start does not hold v0.1.0. Archived.
- **R153–R155:** the generator's moves stand. Archived. Would change if: the owner's look after R24d.

## Moved 2026-11-27 (Opus pass 251: decisions.md over 39 kB; built, their sections in decisions-2026-10.md "Shortened 2026-11-12, evening")

- **Built, archived ("2026-11-12, evening"):** A73f1; R140–R150, R53; R95, R100, R94, R110; S12 (R66–R68, G45); R34, R43, R7, A4a points 3 and 4.
- **Built, archived ("2026-11-12, evening"):** G78f1, G68, G84, G70, G71, G67, G65; A20 (G82); A12 and A62 (G83); A16 after G53; F50, F51 (G78); G33 and R56; A4a point 1 (G52); G20 (G28).
- **Built, archived ("2026-11-12, evening"):** G81, R24d, R24b and R24c, G37, G15 and G25, the units menu ([spec/units-menu.yaml](../../spec/units-menu.yaml)).

## Moved 2026-11-27 (Opus pass 253: decisions.md over 39 kB; built, the rules in code)

- **G212:** a Home row keeps its stored values as `defsUsed` (the session line's `defs`), not drawn; +10 B at start accepted. Would change if: the owner wants them drawn.
- **The LaTeX export (G232):** only a ⚠ row gets its reason (whyLine) after the result; `\approx` and `=` stand alone, as the CSV's mark column. Would change if: the owner wants the rounding reason in a document.

## Moved 2026-11-28 (Opus pass 261: decisions.md over 39 kB; built, the rules in docs/05 3.5, docs/04 5.5 and docs/06 3b)

- **Touch, keys and Store (owner, 2026-11-10; the keys 2026-11-12):** as built (docs/05 3.5; docs/04 5.5); the keys: [06-keypad-vs-g2.md](../06-keypad-vs-g2.md) section 3b. Archived. Would change if: A139 shows the gestures clash on a real WebView.

## Moved 2026-11-29 (Opus pass 264: decisions.md over 39 kB; built, the rules in code, docs/04 2.4 and 4.3, docs/05)

- **Owner answers of 2026-11-02 (vision; interview with sandra).** A working engineer, phone first; units and constants first; no AI in the app; marks, σ and digit groups each a setting. Archived. Would change if: an outside round shows another first user.
- **Owner answers of 2026-11-02.** Stored names (R33) get a colour token per theme; the app's switch alone decides key vibration (A9, R112); the splash Dark (A59); the bars follow the look (owner, 2026-11-22, A266). Archived. Would change if: users want the system switch to mute the keys.

## Moved 2026-11-30 (Opus pass 268: decisions.md over 39 kB; built, the rules in code, docs/04 2.4 and docs/05)

- **Grouped by Opus pass 265 (October entry and keys, built):** R9 flicks arm at 20 px; Alpha twice locks capitals; R58 CAS Alpha is lower case; R17 a selection is the key's argument, L8 a power brackets the term before it; R14 `ᴇ` is one number literal, its exponent an integer; R10 one toggle per result type; Enter during a job starts nothing; R7, R8, R21a; R15b a slot is `{ label, action }`; R6 dimmed legends, 4.5:1; R34 the kept line per view; R76 an app's line stays with the app; F8 Working… after 150 ms; one-line `^`, radians by default. Full text: [archive](decisions-2026-10.md).
- **Honest precision** (G2): rule: docs/04 2.4 rules 2–3; assignments evaluated once. **G44, G23:** the inverse distributions are solved against our MPFR forward functions, every fallback keeps ⚠. Archived. Would change if: a G2 user types Giac's aliases.
- **G18:** ± is `pasupm(value,sigma)`, each an independent standard uncertainty in the slot's unit; ± inside sin, cos, tan works. **G25:** a typed product is kept when at most one token carries a prefix or its factor is 1 (N·m, kW·h), else SI with a prefix; **G389** (owner, 2026-11-16): a product of SI base units (kg, m, s, A, K, mol, cd; two or more) is shown as its named unit (N, W, Pa, C), except kg·m²/s² (no J: a torque as often as an energy) and 1/s (no Hz: a decay constant as often, docs/04 4.3), the typed product next among the alternatives.

## Moved 2026-11-30 (Opus pass 271: decisions.md over 39 kB; built, the rules in docs/05 3.1 "Scroll, no shrinking" and in input/emit.ts, emit-js.ts and their tests)

- **A sheet that cannot fit at its floor scrolls, at 360 × 740 too** (R148f1; docs/05 3.1). Archived.
- **R39 (Function, Solve; S12):** a literal fraction exponent is reduced first (`(-8)^(2/6)` = −2); the root template stays the real root in every view.

## Moved 2026-12-02 (Opus pass 278: decisions.md over 39 kB; the rules stand in must-have.md, release-0.1.0.md, brief section 0c and the package files)

- **Owner answers of 2026-11-15, evening:** RPN (mh-D1) before the freeze, with units and ± on the stack; Geometry and a second keypad not planned; the test nights one lane, fixes only: [must-have.md](../must-have.md) sections A, D and E, [release-0.1.0.md](../release-0.1.0.md).
- **The Ultra terminals' answers (owner, 2026-11-16; T1 to T6):** [the archive](owner-answers-2026-11-16.md); each package file and the brief's rows state the answer they build.

## Moved 2026-12-03 (Opus pass 281: decisions.md over 39 kB; built, the rules in docs/04 1.1 P3 and 2.4 (G524, G618), docs/05 (R224, R201, G392), must-have.md (R198), input/parse.ts (R58b) and scripts/golden/rpn.ts (G302))

- **G524:** after a rejected pole the search goes on, so a real root found may not be the nearest; "no root found" only when no bracket holds one. Archived. Would change if: the owner wants the nearest root.
- **G618 (run 1361):** Σ to ∞ is checked against its terms only for a term rational in k, or (−1)^k times one, poles left of start + 100. Archived. Would change if: the owner wants every term estimated.
- **R224's wide layout:** the keypad in a 42 % column of 400–560 px (`--keys-wide`). Archived. Would change if: the owner's look on the Tab One.
- **R201, R353:** Made of is typed text; a unit is not renamed; Store ▶'s title keeps the mark. Archived. Would change if: the owner, after his try on the phone.
- **G392's note:** "unit dropped" rides in the row, never in Copy as shown (R325). Archived.
- **R58b (2026-10-19; built by R67): a letter typed with Alpha is always a name,** in CAS too; e and i come only from their keys. Archived.
- **R198's typed names:** a typed FUNCS or Find function name before `(` is the function, drawn by name; Giac's program words stay letters (R198f1). Archived.
- **`full` of a result that is not exact (G302):** the rpn stage compares it by value, an exact one as text. Archived. Would change if: a user sees the two forms differ.

## Moved 2026-12-03 (Opus pass 279: decisions.md over 39 kB; the release's rules stand in release-0.1.0.md and brief section 0c, "full steam to 12-20")

- **v0.1.0 (owner, 2026-11-12 and 2026-11-17):** the beta after the layout rows and R744, the release candidate Mon 11-23, the tag Tue 11-24, no history rewrite; before the tag only what the layout lock pins, the rest in v0.1.1; the bar and what v0.1.0 keeps for good (point 7): [release-0.1.0.md](../release-0.1.0.md).

## Moved 2026-12-03 (Opus pass 280: decisions.md over 39 kB; the rule stands in docs/05 3.1, "Chars")

- **Chars on Shift + Vars (owner, 2026-11-17, R725):** a sheet of Greek letters and an engineer's symbols over the view, the digit keys uncovered (docs/05 3.1); a cell the parser refuses (≈, Å; µ on a maths line) types nothing and the notice gives the parser's message; in a name prompt every cell types. Would change if: under 10 picks in four weeks (`vars:shift`; the sheet goes and the cell is reserved again).
  - **Its questions:** the unit view's pad keeps yd on Shift + Vars (a typed µ is the prefix there, Ω the ohm); ± from the sheet in an app inserts and the parser says why. Would change if: the owner wants Chars on the pad.

## Moved 2026-12-03 (Opus pass 282: decisions.md over 36 kB, S55's target; settled before 11-19, the rules in docs/04 4.3 (R28, G370), docs/05 3.2, 3.7, 3.10 and docs/06 3b (the keys, legends, gestures, tips), and code (R60 units/alternatives.ts, R361f1, G576, R163, R53); the release key in android/release-cert.sha256; the archived pointers R27b, R280, Releases and Tests in archive/decisions-2026-10.md)

- **Key legends (owner, 2026-11-17, R729):** nothing on a key moves: the face is the tap, the corners their layers; armed a ring, locked a fill on keys and bar; the rest dims (docs/05 3.7, 3.10; [the mockup](../mockups/key-legends.html)). Would change if: the 11 px lit legends misread in daily use.
- **Keys of 2026-11-17 (owner, R723):** row 0, col 4 is Settings (⚙), Shift Help since R863; Shift + Select is Copy, Shift + Deselect Paste, Shift + Vars Chars (R725; its entry archived, rule docs/05 3.1); Mode has no key (`STD 12 ▾`, an app's ☰ › Mode, a user key, Alt + Shift + O). Rule: docs/06 3b, docs/05 3.2. Would change if: Shift + Select is pressed fewer than 10 times in four weeks (`select:shift` and `select:up`); then that cell is reserved.
- **P24 (2026-11-08): commercial reuse of our Giac fixes** is permitted to B. Parisse (email 13). Archived. Would change if: a contributor other than the owner writes a Giac fix.
- **Ans in the unit view (R259; owner, 2026-11-12):** no slot before v0.1.0; an Ans with a unit or σ is refused, naming its row's chip. Would change if: daily use asks (≈0.5 d).
- **Formula, then units (owner, 2026-11-16):** letters get unit slots; → Check turns the end slot on (R349); Store ▶ in the view (R353); SI names, no J or Hz (G389).
- **R299's lock:** `UNPINNED_LISTS` stands; Plot's and Solve Num's ☰ are pinned with their last rows. Would change if: one of those lists gets a fixed row.
- **R130's tenth ☰ row:** it keeps the 36 px floor and scrolls; rows 1–9 stay, key 0 opens Export › (docs/06 3b rule 2). Would change if: the owner's look on a phone.
- **Row gestures (R276):** a hold copies at 500 ms, a swipe goes at 40 % of the row; delete from the right only, behind a red strip; right is reserved (owner, 2026-11-17, R743); would change if over 10 % of row swipes in four weeks go right (R70's counters `swipe.right`, `swipe.left`). A ✕ on each row (owner, 2026-11-20, R834); would change if `row.x` deletes are undone more than 10 % of the time (mis-taps). Archived.
- **Nothing takes focus while the app is away** (R25a–c) and **Focus on return:** MathLive's own restore is off (R22). Would change if: a desktop browser loses the caret after switching windows.
- **The tips' text stops at 17 px** (R171, R722): seven cards (R352) fit 360 × 740 at scale 2.0 with a 6 px gap, 8 px padding. Would change if: the owner wants them to scroll.
  - **Under 1000 px tall with R722's 43 px rows too (R722's question):** Plot's ☰ after a Root, Mode › Digits, Numbers and Appearance scroll at their floor at 412 × 915 and on the Fairphone 6. Would change if: the owner's look at the beta wants them whole (a 32 px floor, measured by R722, brings back Plot's ☰ and Digits).
- **R28:** rule: docs/04 4.3 (slot order, the end slot, there only after → Check, R349; a formula with no number keeps it and hides the button: Enter has no other slot); a slot only right after a number literal; σ is a number literal, `n %` of the value (R104) or a result chip (R271, R271f1; both docs/04 4.2); a product with a slot keeps its brackets.
- **R60:** the alternatives row (units/alternatives.ts) takes a temperature's three units (absolute K, °C, °F; interval K, Δ°C, Δ°F) and no target; Δ°C is K's Find alias, so its tap shows K. Would change if: R62 labels the alias.
- **G370's shape (G385):** a bracketed `(T1 − T2)` of one absolute scale takes part in arithmetic, nested too (owner, 2026-11-16): an interval in K, each side checked against 0 K; unbracketed in a longer formula it is refused, the words asking for brackets; a side is a number with no × or ÷ outside brackets times its unit (`2*80 °C − 20 °C` is no difference, was 140 K). Rule: docs/04 4.3.
- **R163, Key pop-ups (ron, run 763):** one switch for both bubbles over the keypad; a look stored before R163 has it on. Would change if: the owner wants the pop and the flick bubble apart.
- **R53, R159:** Counters: Shift and Alpha share a row (seven rows); `uses` is not backed up. Would change if: the owner wants the counts apart.
- **R361f1:** the names a Plot slot reads are Giac's tree of its text (a bound k or t is none); a call of a function with no definition (`f(x)`) notes "F1 uses f: not drawn, it holds no value"; a stored user function stays silent. Would change if: user functions are drawn (after the tag).
- **G576:** a power past Home's power limit is ≈ even when the input makes it exact (`10^(10^6)` ≈ 1E1000000): the float path proves no exactness and ≈ is never false (principle 3); no package. Would change if: the exact path can state such a power.
- **The release key (owner, 2026-11-16):** alias `n62` (`android/release-cert.sha256`) replaces the Pascaline one before any release; the four secrets keep their names.
- **The cursor stops only at a box** (R27b) **and goes where the user aims** (R42, R43). Archived. Would change if: G2 items 50 or 57 differ.
- **Store ▶ on a picked row (R280):** every key holding ▶ stores as Shift + ᴇ does; no result: the double haptic. Archived. Would change if: the G2 differs (store-design.md 1).
- **Releases:** the engine built in the pinned container (P2), `setarch -R`, bit-reproducible. **Minimum WebView:** Chrome 111 (R160; minSdk 24). Archived.
- **Tests:** the golden gate as docs/04 7.3; values `derived` or `oracle`; timing tests skip their assertion under load; a DOM count is a Playwright test (R132). Archived.

## Moved 2026-12-04 (Opus pass 286: settled more than two weeks, for S55's target; the rules in CLAUDE.md, brief sections 0 and 0c, docs/rules-core.md, docs/04 2.4, docs/05 3.1, tests/core/README.md)
- **F-Droid Reproducible Builds (owner, 2026-11-15):** unticked at v0.1.0 (A158). Archived. Would change if: a deterministic engine build exists before the F-Droid request (the box cannot be ticked later).
- **The name N62 (owner, 2026-11-05):** id `dev.n62.calc`, never changed after the v0.1.0 tag; the web `https://n62.dev/` from a release tag (A45); repo `n62-dev/n62`; spelling: docs/rules-core.md. Archived. Would change if: TMview finds N62 in class 9; the domain lapses.
- **Store ▶ keeps the fold (owner, 2026-11-17, R740):** the sheet "Store in" opens over the history with the keys down; a folded sheet ends with New name…, which brings them up. Would change if `store.new` is over half of folded stores in four weeks (then Store ▶ unfolds again).

## Moved 2026-12-04 (Opus pass 287: settled more than two weeks, for S55's target; the rules in CLAUDE.md, spec/keyboard.yaml (▲), docs/04 1.1, 2.9 and 5.1, docs/05 3.1)
- **Modifier locks (owner, 2026-11-17, R726; 2026-11-20, R783):** a Shift tap arms, a second locks, a third ends it, as Alpha's; with Alpha on, Shift stays one-shot; the sign's tap is a screen press (docs/04 5.2). Rule: docs/05 3.2, 3.10; docs/06 section 2, 3b. Would change if: the owner, after two weeks of daily use, misses the one-tap undo of a stray Shift.
- **R144, R146, changed by R770 (owner, 2026-11-19: every window in the viewport):** the keys stay live below an open sheet and drive it; a key it does not use is dead and the sheet stays. Rule: docs/05 3.1. Archived.

## Moved 2026-12-04 (Opus pass 290: settled more than two weeks, for S55's target; the rules in brief section 0 and rules section 4a, docs/04 2.8 and docs/05 3.2)
- **P25 (owner, 2026-11-08): auto or hands-on, around the clock; on Max since 2026-11-20 (Pro 11-19 to 11-20, A262).** Rule and numbers: brief section 0; the daily stop (05:00, 07:00) and the day's budget: rules section 4a. Would change if: the plan cannot carry the queue.
- **Window edge (owner, 2026-11-20, R840):** every window that pops up has a 2 px edge in the theme's accent (`--sheet-edge`), not orange (Shift's); would change if the owner asks for orange after seeing it.
- **⌄'s place (R724's question):** owner, 2026-11-20: ⌄ on the bar, a 28 px target, so the entry line keeps its full width and a tap on the first term is the line's. Would change if: annabell's Fairphone check finds ⌄ hard to hit.
- **Ans in history (owner, 2026-11-20, G642/R836):** frozen in the history row, live on the entry line, a recalled row comes back live. Rejected: literal digits (1/3 ×3 gives 0.999999999999 or ≈1, σ and unit lost), Giac text (radians, no text over 2 kB), numbered ans1/ans2 (numbers shift when rows are deleted). Would change if: the G2 re-resolves a recalled Ans differently (tests/golden/g2.yaml question) or daily use asks.
- **R795, Plain keys (owner K3, 2026-11-20):** the keys keep their family's fills (Black & White its two neutral tones, unchanged); only the legends' colour coding goes (it reverses R50's "one neutral tone"). Would change if: the owner's look on his phone.

## Moved 2026-12-05 (Opus pass 291: settled more than two weeks, for S55's target; the rules in docs/05 3.4 and 3.5, docs/04 2.4 and 2.8, and the code each names)
- **Owner answers of 2026-11-15 (Needs the user), still binding:** the unit view's raise (entries 42 kB, pin 78.55 kB; the first unit result < 1 s on the Tab One), G164's sources "to verify" at v0.1.0, S45 (units in Solve, [the note](r-solveunits.md)) and R330 after the tag (built: Shift + 7's list sheet), S50's G2 column from the owner's G2 (`source: device`), Shift + a b/c and Fmt reserved. Archived.
- **User keys: two layers, a switch for the third (owner, 2026-11-20, R821):** U1–U6 have tap and Shift; Alpha (a flick down, its legend bottom left) is Settings › Your keys › Third layer (Alpha), off first, on once when an Alpha slot is stored; a stored slot is kept while off. Rule: docs/05 3.4. Would change if: users set Alpha slots often.
- **History pick by part (owner, 2026-11-20, R832):** a tap lights the input or result it hits (the input's and the result's lines, full width; owner 2026-11-22, R859), else the whole row; the keys take what is lit, Delete and Share the row; the notice names the copy's start, with a digit count only for one plain real (R904). Rule: docs/05 3.5 (R858). Would change if: keys-only users cannot light an input (then ◀ ▶ switch a pick's part).
- **N62 Light's Enter orange (owner, 2026-11-20, R843):** #c26a00 with a black label (his pick A from R842's page, 2026-11-22); Dark keeps #529997. The family's `edge` (#529997) keeps the unit pad's prefix cells teal (and R840's window edge). Would change if: users press Shift for Enter (or the reverse) in Light.
- **G307 past the cap:** a huge `pi^n` or `exp(n)` past `MAX_EVAL_DIGITS` counts for the value only in a small value or an argument read modulo 2π (G348); then ⚠; a decision always counts it. Archived. Would change if: S20.
- **Home and CAS share one Giac context, each with its own Ans** (`pasans`, `pcasans`). Would change if: G2 item 52 shows separate variables.
- **Time limits:** CAS 10 s soft budget, Giac's 600 s net; Solve and analysis 30 s; Home and units a 4 s watchdog from engine-ready (G185); Cancel replays the definitions only. Archived.
- **arg(0) and atan2(0, 0) (G362):** both are 0, as Giac gives them and as C's atan2 and Python's cmath.phase do; Find's lines say so. Would change if: the owner wants the angle of 0 refused.

## Moved 2026-12-05 (Opus pass 292: decisions.md over S55's 36 kB; pointer lines, their entries in archive/decisions-2026-10.md)

- **Built, archived ("2026-11-17, the fix lane"):** R140's colour-vision floors (owner, 2026-11-07); R50 (owner 2026-11-07): three themes; Redo after ⌫ (R15c2).
- **Built, archived ("2026-11-16, Ultra"):** Shift + 5's matrix (R185, R186); R194's word; The matrix grid (R188, R189, R300); R277's line scroll; R279's Select; R116, the entry's highlights; View keys and the load queue.
- **Built, archived ("2026-11-16, Ultra"):** G154; G148, G148f1, G148f2; The session line (G210, G211); Copy as Python (G213, G214); A stored name's mark in Vars (S53f1); R258: a stored value of more than one letter is `\operatorname{name}`. The Plot draws a stored real value (owner, 2026-11-16; R361); user functions are not drawn.
- **Built, archived ("2026-11-17, the fix lane"):** G22, G26, G371; G92, G93; The angle mode, route R (S14, R64, G46); R18; Home number formats; Solve and Plot; Function app; Parser (L6); Discrete distributions (G113, G113f1); G140; R55; R36f1; t06 and Find (R221); G158; Unequal shapes are refused.
- **Built, archived ("2026-11-17, the fix lane"):** G17; G13, G7; R24a, R24af1; R61; R63; R92; The deep check of 2026-10-19 (G41). **("2026-11-16, Ultra"):** G161; G143: σ through a step function.
- **Built, archived ("2026-11-17, the fix lane"):** R59, R59f1; R89; R40, R124, R125 (owner, 2026-11-04); R156; A66; G218, G219, G233, G234.
- **Built, archived ("2026-11-16, Ultra"):** A47b; A45; R38b, R88; G119; G172; A101.

## Moved 2026-12-05 (Opus pass 294: settled two weeks, for S55's target; the rules built in the code each names, G369's in docs/04 2.6)

- **Owner answers of 2026-11-21, night:** R128: another device's newer backup is offered as soon as the folder is chosen (the same one offer; R855). R770: a sheet under 120 px drops its margins, as built. R780: `.` and the space bar pick rows 11 and 12; longer lists number 1–10 and take letters, as built. G369: a % chip in Home is its pure number (0.42 % is 0.0042; G782).

## Moved 2026-12-06 (Opus pass 296: settled two weeks, for S55's target; the rules in docs/05 3.3, 3.4 and 3.10, the values in theme-gen.test.ts)

- **Enter's rule (owner, 2026-11-22, R872):** docs/05 3.10; values: theme-gen.test.ts. Would change if: his phone.
- **Round pad and key line floors (owner, 2026-11-22, R873):** docs/05 3.10; values: theme-gen.test.ts. Would change if: his phone.
- **Bulk resets ask once (owner, 2026-11-22, R857); one-slot clears do not.** Archived. Rule: docs/05 3.4.
- **Home/CAS ☰ of five rows (owner, 2026-11-20, R830; row 5 2026-11-28, R939):** Delete, Share session, Clear history, Export ›, Copy as ›; built; titled History, row 1 names its target (owner, 2026-11-22, R879). Rule: docs/05 3.3, 3.5. Archived ("Moved 2026-11-23"). Would change if: the counters show keys-only users missing Copy or Paste on ☰.

## Moved 2026-12-06 (Opus pass 298: settled two weeks, for S55's target; the rules in docs/05 3.4 and 3.10, docs/04 sections 2 and 4)

- **The rainbow egg (owner, 2026-11-22, point 18; R881):** rainbow then Enter, for the session only (never stored); typed again, a theme pick or a restart ends it; a stored one-letter name among its letters keeps it a calculation; its turning keypad is an exception to docs/05 rule 6, still under reduced motion. The key texts are grey while it is on (pass 248: the one way found that keeps 4.5:1 at every turn). Rule: docs/05 "Rainbow". Would change if: the owner's look on the phone.
- **Template letters italic (owner, 2026-11-22, R864):** R142 also covers the letter that stands for the operand (x², xʸ, ⁿ√, |x|, x⁻¹, eˣ, 10ˣ, the unit pad's powers) and the Alpha key's a and A; a b/c stays upright (docs/05 3.10). Would change if: a legend becomes hard to read at 360 px.
- **Your keys is one window (owner, 2026-11-22; slot 2 added 2026-11-23, R849):** the six keys in their keypad places, the picked key's slots under them, Clear for one key; a pick from Find comes back to the window; docs/05 3.4.
- **Fmt names its notation only on request: Shift + Fmt opens the cycle's page, its switch Say the format (off) (owner, 2026-11-22, R871).** The notice's words are short (Std, Sci, Eng, Pfx, Fix; Exact for a CAS row; pass 248). Rule: docs/05 3.4.
- **Find stands out, way A (owner, 2026-11-22, R865):** a lens in the Find key's top-right corner and a 4 px foot bar, in `--ring`, in every view; no fill (Enter's) and no ring (armed). Rule: docs/05 3.10. Would change if: the bar is read as "armed".
- **Settings rows: one kind per row; a row that opens a list has no ◀ ▶ buttons (owner, 2026-11-22, R876–R878):** go-to row (value ›, the whole row opens; the ◀ ▶ keys still step it), choice row (two to four short values as buttons; in Settings the sheet stays), step row (◀ value ▶), switch, info and action rows. Theme, Digits and Preset go to; Brightness, Decimal mark and Uncertainty choose. [Mock-up](../mockups/settings-rows.html), docs/05 3.4. Uncertainty's buttons go in its ◀ ▶ order (σ on tap, Muted, Rounded), so a tap and a key step the same way; Hand becomes a choice row in R877 (pass 264). A box marks any row of a set where several may be on (the Fmt cycle, Preset groups, Restore's parts), a ✓ only the current one of a list (pass 266).
- **T + ΔT gives a temperature (owner, 2026-11-16, G577; G17's "other temperature mixes are refused" otherwise stands):** one absolute °C or °F, not subtracted, plus intervals in K or bracketed T1 − T2: 20 °C + 5 K = 25 °C, 80 °C − 5 K = 75 °C (K22); any other absolute temperature in a sum is refused with words that say what to write.
- **Unequal shapes are refused, `/` too (G555; owner, 2026-11-16):** Giac's `/` of two lists is element by element; a list or matrix over a matrix is refused with "write A·B⁻¹ or B⁻¹·A, or ./" (both are meant, so neither is guessed); a flat list over a matrix with another row count, a matrix over a flat list, and two flat lists of different lengths get "The sizes do not match" (as `./`, G352). Kept: two flat lists of one length (pointwise, as before), a number over a matrix (a·M⁻¹), a matrix over a number. Would change if: the owner wants `A/B` read as A·B⁻¹.

## Moved 2026-12-07 (Opus pass 301: settled two weeks, for S55's target; the rules in docs/05 and docs/06 3b)
- **Help explains the highlight (owner, 2026-11-22):** cursor, Find's row, then the unit view; cards from the index only (R869, R870).
- **Super mode dropped (owner, 2026-11-22):** no super mode; Select then ⌫ deletes a block; the unit view's slot buttons (R853), Your keys one window (R849, R848), N62 Light's Enter (R843). Built; full text above.
- **Settings on the tap of row 0, col 4, Help on Shift (owner, 2026-11-22, R863):** the face is ⚙ (U+2699 U+FE0E, text style; the word fits the key at 360 px only at 10.7 px), the legend Help; the id stays `help`; F1 stays Help, Alt + Shift + M Settings. Two moves in spec/layout-lock.yaml (v0.1.1). Rule: docs/06 3b, docs/05 3.2. Would change if: people reach for Help by the tap, or the ⚙ draws as a colour emoji on the Fairphone (R863f1: an inline SVG).
- **The pad's sideways drag steps per number or name (owner, 2026-11-22, R867):** a token is a digit run, the ᴇ mark with its sign, or a letter run; boxes, chips, names and operators as before; taps, the hardware arrows and a tap on the line stay one character; Ctrl+← → the same as a drag. Changes P7 (1). Would change if: the owner finds the overshoot worse than the gain on the Fairphone.

## Moved 2026-12-07 (Opus pass 303: settled two weeks, for S55's target; the rules in docs/05 3.4, docs/04 and code)
- **A sheet opened at a deep level closes on Back and Esc (owner, 2026-11-16, R704):** changes R86 ("the chip opens the list itself, Mode under it") for Back and Esc only: the format chip, Shift + Fmt and a user key's Mode or path close the sheet from the level they opened (`Sheet.setFloor`, `backOut`); ‹, ◀ and the title's crumbs still go below it, so the path stays true; the ⚙ key and every ☰ menu open at the root as before. Rule: docs/05 3.4. Would change if: people want Back to walk through Settings after the chip.
- **R4b's four defaults, as built:** Memory's tap, Enter or hold copies a name's full value (R815); deleting is its swipe or Shift + ⌫ (R813, R814), without asking (Clear all asks once), with a one-level Undo (R314); a Find pick for a slot closes the sheets; a key's constant keeps its value and σ; Vars is dead without an entry line. Archived.
- **A complex element in median and the quartiles (pass 229, principle 3):** refused, never sorted as 0 (`median([1+i,2+i,3+i])` was 0); built by G786f1 (patch 0058). Would change if: the owner wants an order on complex data.
- **A ratio chip (G369, G782; pass 229):** its pure number wherever it goes, the unit view's slot and Store ▶ too. Built, archived.
- **U1–U6 over the unit pad (R838; pass 230):** while the pad is up they are its cells (R24d), so a user key that holds Settings or Mode does not open it there; Shift + Help, the bar's chip and Alt + Shift + O do. Would change if: the owner wants his user keys over the pad.

## Moved 2026-12-09 (Opus pass 310: settled two weeks, for S55's target; the rules in docs/05 3.4 and 3.8, docs/04 5.5, the name rules and size-check.ts)
- **Tips in place (owner, 2026-11-16, T5: yes, after the tag; R706):** the first start shows two cards (the place and ☰, ringed); the other five come once each at their moment, a note in the history's note row style, no dim, never taking a press. Defaults: one note at a time, gone at the first key after 3 s or at the next row; Settings' seven count as all seen. Rule: docs/05 3.4 "Help and about". Would change if: the owner's eye on the first start (next milestone review), or shorter note words (Needs the user).
- **R711, where menus sit (owner, 2026-11-16; settled pass 298):** done by R770 (owner, 2026-11-19: every sheet in the viewport, never over the keys, a digit key picks its row), so no setting. Its (e), Tmpl's and Shift + 9's cells picked by the key at their place as Shift + 6's are, is R972. Would change if: the owner wants an over-the-keys sheet on a phone again.
- **R354: names entered apart are a product, drawn with a dot; one name only when entered as a name (owner 2026-11-16).** A row's input and Copy show `F·1(2.5)`, `a·b`, `Δ·T` (`input/products.ts`, the parser's tokens); a name before a bracket (`F(2.5)`) is not dotted; `\operatorname{ΔT}` copies as "ΔT". Paste reads neither back (G784). Rule: docs/04 5.5.
- **G393: every defined name goes through one registry; only its pairs are drawn specially (owner 2026-11-16).** `app/src/engine/nameRegistry.ts`: display ↔ engine name, the built-in letters, the allocation (Giac's free test injected, `tools/probes/name-scan.mjs`), the 1,000-pair cap; [name-rules](name-rules.md) section 3.
- **G394: the registry is a stored key, seeded from old data, no rewrite.** `names` (`state/names.ts`, DATA_VERSION 8, a backup part with its check); absent or null, the next start seeds it; each start checks every pair with Giac's free test (`engine/giacFree.ts`); [name-rules](name-rules.md) section 4.
- **The unit alone row is gone (owner, 2026-11-16, R507):** UPART is not offered; the units menu's Tools has the end slot, the SI form, the alternatives, the number into Home and Store in a name (R92's "disabled until built" row removed; lock `units-view:` ☰ 4 to 5, Constants › 7 to 6). Would change if: an engineer asks for the unit part of a result.
- **R918, the unit view's entries budget (owner, 2026-11-24):** 42.6 kB, for the history-tap guard (0.59 kB). Would change if: the owner wants it cut.
- **R892's strip, no (owner, 2026-11-24):** the fill button goes to the title row and Chars has none (R931); Find full by default is a setting, off (R932). Would change if: his look on the phone says otherwise.

## Moved 2026-12-09 (Opus pass 311: decisions.md over S55's 36 kB; settled more than two weeks, each rule where its line names it)
- **One-time hints, the fold hint first (owner, 2026-11-22, point 15; R882):** the first tap on ⌄ shows a hand swiping down on the line (1.7 s), then folds; any touch ends it and folds at once; once per device, Settings › Help and about › "Show tips and hints again" brings it back. Built as a registry later gesture hints reuse; R706's five notes (a history note row, no dim, no hand, no press taken) stay in views/tipMoments.ts with their own `tipsSeen` list, and the one Settings row clears both (pass 307). docs/05 rule 6's exception: each hint at most 2 s, ended by any touch, still under reduced motion. Rules: docs/05 "Hints". Would change if: the owner's look on the phone.
- **R21 (2026-10-14), changed by R770 (owner, 2026-11-19: every window in the viewport): every sheet rises in the viewport over the history, Settings too, never over the keys;** a sheet taller than the viewport scrolls inside its box. Archived. Sheet rows down to 36 px. Would change if (A241): the unused-sheet count (a sheet closed within 1 s with no pick, Settings › Counters › Removal tests › Likely mis-taps) is over 3 % of the presses that opened it, over four weeks; then rows go back to 44 px. Proposed threshold, the owner's to set.
- **R15b (2026-10-17): cluster rows 36 px; every bar target at least 28 × 28 px** (R82f2; R782). Archived. Would change if (A241): the undone-key count (a key followed within 1.5 s by ⌫, Undo or Esc that takes back exactly what it typed; Settings › Counters › Removal tests › Likely mis-taps) is over 3 % of the presses of a cluster key (rows 0–2), over four weeks; then the rows go to 44 px. The dead-next-to-a-tap count (a dead press within 1 s after a tap on its neighbour) is read beside it. Proposed threshold, the owner's to set.
- **Named SI units (owner, 2026-11-16, G389; G25's line in this file):** without an end slot, a typed product of SI base units (kg, m, s, A, K, mol, cd, no other prefix; factor 1; two bases or more) is shown as its named unit (N, W, Pa, C, V…); two exceptions stay as typed: kg·m²/s² (no J, a torque as often as an energy, G25's own reason) and 1/s (no Hz, a decay constant as often, docs/04 4.3).
- **A digit on a disabled sheet row (R862; pass 232, docs/05 rule 4):** a dead press: the short haptic "no" in every sheet (`Sheet.activate` runs nothing today, silently); backlog "Without a package yet". Would change if: the owner wants disabled rows silent.
- **R903's line hold (pass 243):** it copies the line (or the selection it had) and still lights the term under the finger (R277). Would change if: on the device the lit term reads as all that was copied.
- **R157, the mark:** `--mark-faint` is the hint's colour at 1.25:1, ≤ 1.3:1; Home's glyph is a house (R874, R856: owner, 2026-11-22), 16 × 16 on the bar and in the Apps sheet; shown whenever the view is empty (R860); no tap (owner, 2026-11-23, R924). Archived. Would change if: the owner's look on his phone (B&W Dark, N62 Dark).
- **A constant's own unit (G801; pass 244):** NIST's CODATA unit column as Find ids (`find/units.yaml` ownUnit), except h and N_A·h in J·s (owner), c_1L in W·m² (no sr in the dimension key), G_F in J⁻² (GeV⁻² is not coherent), k_e in N·m²/C²; a product of constants' units only when it has fewer symbols than the base form (R·T/p in m³/mol). Would change if: an engineer reads one otherwise.
- **A value with σ (R884):** muted digits by default; Rounded to σ is a setting (owner, 2026-11-23).
- **G798, what a law's side claims:** `=` its exact value, `≈` every shown digit, `⚠ n` n digits (as the sweep's judge reads it), a bare `⚠` or `⚠ 0` nothing; so G622's inverse with ⚠ 14 on a wrong matrix fails its law. Would change if: the owner reads "with ⚠ on either side it passes" as every ⚠.
- **G798's det rows (pass 239):** F479's rows join G622; patch 0068 fixed them (seed 20781: 3 → 0). Would change if: they return.
- **R872, R873 contrast (owner, 2026-11-24):** N62 Light HC Enter stays 2.79:1 (its label 7:1); Solarized's pad arrows stay 4.03 and 4.28:1. Would change if: the owner's look on the phone says otherwise.
- **G783:** a free name keeps ln(1/x) and sqrt(1/x); the rewrite needs a proven positive argument (owner, 2026-11-22).
- **R505, Copy of the uncertainty sheet (owner, 2026-11-16, T1 item 15; built run 1895):** the sheet's last item, "Copy": plain text, columns joined by ` | `, the sheet stays open, counted as `event:unc-copy`. Would change if: `event:unc-copy` is under 2 % of Shift + 1 presses over four weeks after it ships (the row goes).
- **A280 (pass 246):** docs/backlog.md and find/ plan no e2e (no core case has a `known:` id). Would change if: one gets one.

## Moved 2026-12-09 (Opus pass 313: settled more than two weeks, for S55's target; each rule where its line names it)
- **Find words with no function (G401; pass 258):** `cylindrical`, `spherical` and `percent change` stay out of Find: Giac has no command for them. Would change if: EN7 brings the functions.
- **kindOf on a vector led by undef (G365; pass 258):** api.cc `kindOf` calls `[undef,1]` undef (Giac's `is_undef` reads v[0]); bridge.ts `noValueOf` tells it apart by shape or tree, so nothing shows wrong. api.cc changes (is_undef on a non-vector only, with the golden gate) in the next package that rebuilds the engine for api.cc. Would change if: code reads `kind` without `noValueOf`.
- **G404's climb (pass 249):** its top level is CLIMB_TOP = 980 (the check's second run at MAX_EVAL_DIGITS); infinite at every level is ⚠ past the cap when its stated size is within MPFR's range, else an overflow; CAS approx and evalf climb as Home's; a list element past reach leaves Giac's text. Would change if: a value finite only from 981 digits.
- **R807's look (pass 257):** the caret a 1.5 px `--text` bar; armed `--key-on`, rare `--warn`, empty □ muted. Would change if: the owner's look.
- **A257's queue (pass 254):** a try without a wait (`devlock.sh acquire … 0`) takes only a lock nobody waits for, a free one too, so a poller never jumps the queue; `lock_wait` then waits in it, its log line naming the holder `?`. Would change if: a caller needs a free lock at once.
