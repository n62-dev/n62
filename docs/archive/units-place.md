<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Units as its own place (S98)

**Status: decided** (owner, 2026-12-11, decisions.md; built by R1007 to R1012, R1029 and A302). Taken: a place with its own history (2.3 A), "units on this" on Shift + Tmpl (2.1) and the two doors (2.4), with way 1 for the entry (boxes after Enter); not taken: the third tab (2.1) and the inline slots (2.2). Below is the note as the owner read it; the built behaviour is docs/05 3.2 and 3.7. Its mockup: [mockups/units-place.html](mockups/units-place.html).

## 1. Evidence

**How others do it** (manual pages or our own record; nothing from HP's manual, clean room).
- **The reference** (`tests/golden/g2.yaml` items 30 and 38; `spec/mapping/vc-2026-10-11/keys.yaml` r4c3; virtual-calc 2.4.2.15751): units live **in Home, on the line**. Shift + Units opens one menu with the tabs Tools, Units and Const. Picking km after 5 types `5_km`. Results stay in Home's history with their unit, `5_km+300_m` gives 5.3_km, and you convert with `CONVERT(5_km,1_m)` or with ▶ and a unit. `UVAL` gives the number alone and `UPART` the unit alone. There is no separate place, and a quantity is carried on by Ans and by stored names like any value.
- **Qalculate** (manual chapter 9, [Units](https://qalculate.github.io/manual/qalculate-units.html), and [Variables](https://qalculate.github.io/manual/qalculate-variables.html)): you type units in the expression. `to` "converts the left-hand expression (or the previous result) to a specified unit". Variables hold "numbers, units, …", and "the ans variable always contains the most recent result". It has one history for everything.
- **SpeedCrunch** ([user guide, advanced](https://www.speedcrunch.org/userguide/advanced.html)): `5 [ft]` puts the unit on the term to its left, and `10[kn] -> [km/h]` (or `in`) converts. A variable holds a quantity (`c = 299792458[m/s]`); the history keeps the units.
- **A phone units app, ConvertAll** (Doug Bell; Android build per [its install page](https://convertall.bellz.org/install.html); behaviour from [its manual](https://sources.debian.org/data/main/c/convertall/0.8.0-3/docs/use.html)): you pick a From unit and a To unit, and a number in either field converts to the other. It keeps **recent units, not results**; nothing carries a result on. (To verify, by the owner on a phone, optional: the Android build does as the manual says; nothing below depends on it.)
- **For us:** the calculators keep a quantity's unit everywhere (Ans, names, history); the converter keeps no results. Units is a calculator: its results keep their units, its Ans is a quantity.

**Our code today.** Line numbers are as of `8937dba32`. The new place keeps (K), moves (M) or drops (D) each item.
- K: the model behind the view, `units/view.ts` (`UnitView`), the pad (`units/pad.ts`, `spec/unit-pad.yaml`), the evaluator on the worker (docs/04 4.2), the row format `unitRow` (`units/row.ts:43-89`, the unit, σ and R61's chip), Store ▶ (`units/open.ts:261-272` to `storeRow`, `clipboard/actions.svelte.ts:504`), names with a unit read as chips (`nameChips`, `input/unitFormula.ts:414`; `open.ts:117`), Tools, Help, → Check and the alternatives, and Settings over the view (R838).
- M: rows go into Home's list through `putRow` (`state/resultItem.ts:155-164`, called at `open.ts:219`). They should go into a list of the place's own, as CAS keeps its own (`state/session.svelte.ts:172-173`, `items` at `:266-268`, stored as `{home, cas}` at `:671`). `View` is `"home" | "cas"` (`session.svelte.ts:47`). The bar segment `views/UnitPlace.svelte` (R707) is today a tap that means Esc (`UnitPlace.svelte:13,17`); it becomes the place's tab. Ans in the view is Home's or CAS's last chip, read once at the open (`open.ts:113`, R259).
- D: the lent line (`lend`, `open.ts:87-98`, R918). The tap guard over Home's history (`open.ts:339-350`, `input/tapGuard.ts`). The jump from CAS to Home (`open.ts:120-124`, R894). The line given back at close (`open.ts:149-151`). Leaving and reopening for a constant (`carry`, `open.ts:227-235`, `units/view.ts:86-88`). A picked row's input set on Home's line (`open.ts:107`).
- **Today's ways in:** Shift + Tmpl (`spec/keyboard.yaml:150`, `keyboard/route.ts:162-163`, `:220`). ▲ on an empty line, which picks the last row (`spec/keyboard.yaml:109`), then the key, which reopens that row's **input** with its slots, not its result (`route.ts:294-295`, `open.ts:107`). A unit picked in Find (`find/finder.ts:209`). The view is dead in an app (`open.ts:106`).

## 2. The design

### 2.1 The place and its key
- **The tab (recommended):** the bar's track holds three fixed segments: ⌂ Home | kg Units | slot 2 (CAS or an app). One tap goes to Units from anywhere, apps included.
  - **The fit:** under 400 px the three segments are 36 px each, glyph only. The track keeps its 108 px (2 × `--pill-w: 54px`, `app/src/style.css:132`): nothing else on the bar moves (R856's 359 px in Function, `views/StatusLine.svelte:627`, holds).
  - **From 400 px:** glyph and short name, 54 px each. (To verify: the fit at 412 px, by ron at the build, with `bar.spec.ts` widths.)
  - **What changes:** this replaces R856's two named segments under 400 px, so the owner decides.
  - TalkBack keeps each segment's full name.
- **Shift + Tmpl becomes "units on this"**, one meaning everywhere:
  - **In Home or CAS:** it goes to Units and carries what the key points at into a new entry:
    - a picked row's **result**, as a chip;
    - else, on an empty line after a result, Ans (docs/04 2.8's rule for operators on an empty line);
    - else a typed line, **copied** (Home's line stays as it was).
    - Its slot is active, the pad up.
  - **In Units:** it steps into the unit slot after the number at the caret.
  - **In an app:** dead, as today, until R502 (section 3).
- **A unit picked in Find** in Home or CAS goes to Units in the same way (`finder.ts:209`).

### 2.2 The entry line: slots from the first key, not a lent line
- **Units has its own line,** as CAS has its own view: typed text stays there across visits, and Home's line is never touched.
- **Slots appear as you type:** after a number, a result chip or a name (R346's rule, `slotFormula`, `input/unitFormula.ts:198`), the slot stands drawn as an empty box.
  - ▶ from the end of the number, or the units key, enters the slot, and the pad comes up on the keys (as today, R24b).
  - ▶ at the slot's end leaves it, and the maths keys come back.
  - Enter evaluates the line from anywhere, in a slot too. (Today Enter steps to the next slot, `units/view.ts:396-402`; here a next slot may not exist yet.)
  - With no slot filled, the line is a plain number calculation: Units does what Home does.
- **Feasibility (to verify):** MathLive's named prompts in an *editable* field, ids renumbered on every edit: ron's probe before section 4 step 4. The fallback, one press less in (a): two phases on the Units line (type, then the units key lays out the slots, as today's view does).

### 2.3 History: own rows (recommended) or none
- **A. Its own history (recommended).** Each result is one row with its unit, σ and mark: today's `unitRow`, filed in the list `units` instead of `home`.
  - A tap on a row picks it. Enter, or the units key, then reopens its formula with its slots, which is R63's reopen, now within Units.
  - Ans in Units is Units' last result **with its unit**: its slot comes filled (R63's chip rule). So F, then `Ans × 3 m/s`, gives watts with no Store.
  - Home's history holds no unit rows. Today's unit rows move to `units` when they are first read after the update (to verify: the backup's validator and a restored old backup, at the package's tests).
  - Why A: chaining and later checks need the earlier results, and a calculator with no record of what it computed is less trustworthy; Copy, the exports and Undo work as in Home and CAS; only the list changes.
  - The cost: a third list in storage and backup.
- **B. None (formula-specific, the owner's first thought).** Units shows one formula and its result. A new entry replaces it, and only the last result survives, as Ans.
  - For: it is the simplest screen, and the formula gets all the room (with the view open today the history keeps only about 90 px at font scale 2, decisions.md R706).
  - Against: reusing the result before last needs a Store; a result not stored leaves no row to copy, check or export. Weaker on trust, and slower once you reuse anything.
- **C. The owner's strip, which slides the keypad down to pick a line:** it already exists as the fold. ⌄ or the swipe folds the keypad into the 44 px bar and shows the whole history (docs/05 3.2, R724; the hint R882). With A, Units gets the fold as Home has it, and the history above the line shows its last rows. A strip of its own would be a second way to do the same; the mockup draws it as the fold in Units.

### 2.4 The doors
- **In:** a Home or CAS result through the units key (2.1); a name stored with a unit, picked in Vars on Units' line, comes with its unit filled (R315, `nameChips`).
- **Out:**
  - **Store ▶** keeps the result with its unit and σ in a name (6.2, unchanged).
  - **☰ › The number into Home** puts the chip on Home's line and goes to Home, with R61's "unit dropped" (`input/chips.ts:9-10`; `open.ts:237-242` today).
  - Home reads a name with a unit as its number (`engine/nameSigma.ts:80`).
- Nothing else crosses.

### 2.5 The first press
- The first time Units opens (by the tab or the key), R882's host shows one card (`views/hintRegistry.ts`, `state/hints.ts:31-37`):
  - It rings the slot after the first number. Its words: "Units: a calculator that keeps units. After a number, ▶ steps into its unit box." The small line: "Store ▶ keeps a result for later; ☰ › Number into Home sends the number home."
  - Once per device (Settings › Help and about › Show tips again resets it).

## 3. The four walk-throughs

The same in each option. Values are derived (exact SI factors). Presses are counted from `spec/unit-pad.yaml`'s cells, a flick counting 1; "today" starts in Home.

| | Today | A (own history) | B (none) |
|---|---|---|---|
| (a) F = m·a, m = 1200 kg, a = 2.5 m/s² → **3000 N** | 1200×2.5 (8), units key (1), k g (2), Enter: next slot (1), m ÷ s x² (4), Enter (1): **17** | Units tab (1), 1200 (4), ▶ (1), k g (2), ▶ (1), × 2.5 (4), ▶ (1), m ÷ s x² (4), Enter (1): **19** (18 once in Units; 18 too with the 2.2 fallback) | as A: **19** |
| (b) Home shows 72; 72 km/h in m/s → **20 m/s** | ▲ (1), units key (1): reopens the row's *input* (`open.ts:107`), k m ÷ h (4), → Check (1), m ÷ s (3), Enter (1): **11** | units key (1): Units opens with the chip 72 and its slot active, k m ÷ h (4), → Check (1), m ÷ s (3), Enter (1): **10** | as A: **10** |
| (c) stored v = 30 km/h; v × 2.5 h → **75 km** | Vars, v (2), × 2.5 (4), units key (1): v's slot filled, h (1), Enter (1): **9** (+1 if v's slot is active first, to verify) | Units tab (1), Vars, v (2): its unit shows filled, × 2.5 (4), ▶ (1), h (1), Enter (1): **10** (9 once in Units) | as A |
| (d) the 3000 N result into Home | ☰ (1), The number into Home (1): **2** | ☰ (1), The number into Home (1): **2**, and the row stays in Units | **2**, and only Ans keeps it |

- **Beyond the counts:**
  - (a) costs 2 presses more than today (1 once in Units): the price of a line of its own.
  - A gains where today's path fails the owner: (b) needs no ▲ trick and gets the *result*, not the input.
  - Chaining works: (a), then on the empty line ÷ (1, Ans first: `spec/keyboard.yaml:57-58`), 0.5 (3), ▶ into its slot (1), m x² (2), Enter (1) is 6000 Pa in 8 presses, no Store; B cannot do that for the result before last.
- **Replayed (A302), way 1:** (a) 17 from Units' empty line, (b) 10, (c) 9, (d) 2, the chain 8 from an empty line and 10 straight after (a) (Esc Esc clears the kept formula first). `unit-presses.mjs --walks`.

## 4. The way there: packages, in order (outlines; one concern each, tests first, no ids minted)

1. **R: Units' own list.** `View` gets `"units"`, `Session.units`, storage `{home, cas, units}`, the backup's validator, and old unit rows moved out of `home` on read. `putRow` takes the list.
   - Tests first: a unit result lands in `units` and Home's list is unchanged; an old backup restores its unit rows into `units`.
   - Sonnet.
2. **R: the place.** The tab (three segments, 36 px glyph-only under 400 px); the place's stage (its history above its own line, the fold as in Home); Shift + Tmpl and Find's unit go there.
   - Drops `lend`, the tap guard, R894's jump, `carry` and the line given back. The two-phase entry stays, on Units' own line.
   - Tests: the e2e cases that open the view (core list cases on the units key; ron lists them at the start) are rewritten to go through the tab.
   - Opus (it moves the most code).
3. **R: the doors.**
   - The units key from Home or CAS carries a picked row's result, Ans on an empty line, or a copy of the typed line.
   - Ans in Units is Units' last result, unit filled.
   - ☰ › The number into Home goes to Home.
   - Tests: walk-throughs (b) and (d) as e2e, failing on phase-1.
   - Sonnet.
4. **R: slots from the first key.** First a probe (MathLive editable prompts, renumbered on edit; `tools/probes/`). Then the inline slots of 2.2.
   - Tests: (a) and (c) as e2e with their counts.
   - Opus. If the probe fails, the 2.2 fallback stays and this package closes with the probe's result.
5. **A: the press replay.** The four walk-throughs in `tools/probes/unit-presses.mjs` and the e2e replay (docs/04 4.4's "unit in ≤ 4 presses").
   - Sonnet.
6. **R: the first-press hint** (2.5), a registry entry and its words.
   - Sonnet.
7. **S: the docs.** Each package rewrites its own lines (docs/04 4 and 4.3, docs/05 3.2 and 3.7); this one checks them as a whole and archives this note. sandra.

**The held rows** (brief "Not queue rows"):
- **R348** (the verdict on an equation) does not depend on where the view lives: its Read and test lines go to the Units line ("Units tab, `F=m·a`", not "the units key"). After step 2.
- **R502** (a unit on a Solve Num row) and **R503** (slots in Solve's equations) asked for the view opened over an app's line: that is a lent line, which this design drops. Both use step 4's line with slots as a component in Solve's own line: one slot for the row's value (R502), slots after the numbers (R503). After step 4; their "dead in an app" line goes.
- **R521** (solving with the rows' units): unchanged; its "unit dropped" note stays (2.4); after R502, as before.

## 5. Risks
- **The bar:** 36 px segments fall short of R708's 48 px touch boxes, as the bay's 30 px faces do (decisions.md R708); the owner judges it on the phone.
- **The editable line with prompts** may fight MathLive (focus, the caret in a prompt, ⌫ across a slot): the probe and the fallback (2.2).
- **The move of old unit rows** touches stored data: step 1 tests it first, and no old backup is refused.
