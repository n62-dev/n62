<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Desktop keys: the keypad on the keyboard (sandra, 2026-12-12)

**Status: decided, archived at once** (the packages carry the build; S100 writes docs/04 and docs/05) (owner, 2026-12-12: all three of 5.2 as recommended, plus a keyboard help panel; decisions.md "Owner answers 2026-12-12"). Packages: [R1013](../shifts/packages/R1013.md) to [R1017](../shifts/packages/R1017.md), [S100](../shifts/packages/S100.md). Mockup: [mockups/desktop-keys.html](../mockups/desktop-keys.html).

## 1. Evidence

### 1.1 How others do it
Sources are their own pages or source code. Nothing comes from HP's manual (clean room).
- **vim.** A normal mode where every letter is a command, and an insert mode for text. The mode is shown on screen (`'showmode'`, vim 9.1 `options.txt:7295`). Esc goes back to normal mode. The known stumble is not knowing which mode you are in.
- **Vimium** ([README](https://github.com/philc/vimium)). A keys mode for web pages. `i` enters insert mode and Esc leaves it. Its search box takes letters as the query.
- **Windows Calculator** (MIT source, `src/Calculator/Resources/en-US/Resources.resw`, main, read 2026-12-12; [probes/wincalc-keys.py](../../tools/probes/desktop-keys/wincalc-keys.py)).
  - Unshifted single letters press function keys: S sin, O cos, T tan, N ln, L log, Q x², R 1/x, P π.
  - **Shift + the letter gives the inverse** (Shift + S is asin). Ctrl + S gives sinh.
  - It can do this because it has no letters to type. Our keys mode is the same idea, with positions instead of initials.
- **SpeedCrunch, Qalculate, Desmos.** Names are typed, with a completion list. We have that already in type mode (R198: `sin(` becomes sin, `hwkeys.ts:316`).
- **The reference's emulator.** How its PC keyboard presses keys is not recorded in `tests/golden/g2.yaml` or `spec/mapping/`. (To verify, optional: the owner, on the Virtual Calculator, behaviour only.)
- **What we take from them:**
  - Show the mode where the eye is.
  - Use Shift for the second layer (Windows Calculator's rule).
  - Use a second mode for text, entered with one key and left with Esc (vim, Vimium).

### 1.2 Browsers and systems
- **`KeyboardEvent.code` is the physical key.** It is the same on QWERTY, QWERTZ, AZERTY and Swiss boards; only `key` differs.
  - `chordBase` already reads `ev.code` for letters and digits (`app/src/keyboard/desktopKeys.ts:62-69`).
  - On QWERTZ the cap marked Z sends `KeyY`, and the cap marked Y sends `KeyZ`. So there xʸ sits under the Z cap and x² under the Y cap. The place stays the same; only the letter on the cap differs (mockup, Layout switch).
- **Nobody reserves Shift + a letter.**
  - Chromium reserves no key in an installed app window: "In Apps mode, no keys are reserved" (`chrome/browser/ui/browser_command_controller.cc:377-381`, main, read 2026-12-12).
  - In a tab it keeps Ctrl/Cmd + T, W and N (from bug reports, not checked). Keys mode uses none of them.
- **The F row** has browser shortcuts in a tab (F5 reload, F7 caret browsing, F10 menu bar, F11 full screen, F12 DevTools). Which of them a page can take, per browser and with sources, is in 2.5.
- **Shift + Esc** opens Chrome's task manager on Windows (`spec/keyboard.yaml:433`). Clear keeps Alt + Shift + Backspace.
- **Tab** belongs to the browser on the line today: it moves the focus on (`app/src/entry/hwkeys.ts:169`).
  - Keys mode takes Tab for type mode (2.2).
  - Shift + Tab stays the browser's, so a keyboard user still leaves the line with it. The keypad's Shift + Alpha (lowercase lock) has no use on a keyboard.
  - (To verify: ron's keyboard-trap check in package 2, WCAG 2.1.2.)
- **The caps drawn on the keypad.** `navigator.keyboard.getLayoutMap()` gives the user's cap for each code. It exists in Chromium only (to verify: ron, package 3). Elsewhere the caps are QWERTY's until a key is pressed, when `ev.key` names it.

### 1.3 Our code today
- **One table.**
  - `spec/keyboard.yaml:405-496` (`desktop:`) names a hardware key for every key and layer, and for the bar's eight actions.
  - `desktopKeys.ts:36-55` reads it and refuses two entries that share a key.
  - `desktopKeys.test.ts:22-56` checks that it is complete and clash-free.
  - `desktopHelp.ts` builds Settings › Help and about › Desktop keys from it.
  - It is its own lazy chunk (`desktopKeys.ts:7`, test `:91-94`).
- **One door for keys.**
  - Every keydown reaches the app through the line's capture listener (`app/src/entry/field.ts:184-198`, wired in `fieldUp.ts:35-37`) into `hardwareKey` (`hwkeys.ts:182-232`).
  - The unit view has its own handler, `unitViewKey` (`hwkeys.ts:165-180`).
  - No `.svelte` file has an `<input>`. A name is typed into a sheet's filter (`views/sheetKeys.ts:296-313`). A sheet filters when it has more than 10 rows (`sheet.svelte.ts:22,159`).
- **Letters today** go to `onLetter` → `route.ts:484-493` `typeLetter`: into a sheet's filter if one is open, else onto the line (`hwkeys.ts:225-228`).
- **Esc.** A physical Escape is caught before MathLive (`field.ts:189-196`, R582) and pressed as the Esc key. `route.ts:89-95` then, in order:
  1. stops a job;
  2. closes a sheet level;
  3. unfolds;
  4. restores an app's line;
  5. else **clears the line** (`:94`).

  A picked row is dropped first (`route.ts:289`).
- **The arrows** press the round pad's keys (`hwkeys.ts:97,108-117`), the same path as a tap. ▲ on an empty line picks the last row (`route.ts:254-258`). The apps' lists and the sheets take the arrows too (`route.ts:538`, `sheetKeys.ts`). So **h j k l only need to press those four keys.**
- **The unit view already maps by place.**
  - A digit key presses the unit pad's cell at that digit's place, a prefix (`hwkeys.ts:158-159`, R24c).
  - Typed letters become a unit's symbol (R313, `units/typed.ts`).
  - The unit pad lies on the maths keys (`spec/unit-pad.yaml`).
- **The keyboard-in-use flag** (`app/src/input/hwSeen.svelte.ts:6-22`, R783). It turns on at any trusted keydown (window capture) and off at a touch on a `[data-key]`. It drives the bar's ⇧ α slot (`App.svelte:513`).
- **The wide layout** (`views/wide.ts:4`, `App.svelte:76-78,343-344,561-591`, R224) uses the phone's grid (`app/test/wide.spec.ts:61`). The round pad is four keys drawn as one circle (`Keypad.svelte:217`).
- **Legends.** A key's top line holds the Shift layer at its left (`Keypad.svelte:213`, R729). Its right corner is free for the keyboard key.
- **The layout lock** pins the key layers and the fixed list rows (`spec/layout-lock.yaml:1-26`). It holds no hardware keys.

## 2. The design

### 2.1 The fit: the keypad's grid on the keyboard's grid
The keypad has 53 keys (`spec/keyboard.yaml`):
- rows 0-2: the upper cluster;
- rows 3-5: six function keys each;
- rows 6-9: the digit block, with a left column and the operator column.

The keyboard has 26 letter keys in three rows of 10, 9 and 7. The digit block needs no letter, because the digits stay digits, and that frees exactly enough letters:

| Keypad | Keyboard (by code) | Hand |
|---|---|---|
| Row 3: Vars, Find, Tmpl, x, a b/c, ⌫ | Q W E R T, Backspace | left, top row |
| Row 4: sin, cos, tan, ln, log (xʸ goes with the operators) | A S D F G | left, home row |
| Row 5: x², (−), ( ), comma, Enter | Z X C V, Enter (comma also on the Comma key) | left, bottom row |
| The operator column: xʸ, ÷, ×, −, + | Y U I O P, left to right in the keypad's top-down order | right, top row |
| The left column of rows 6-9: ᴇ, Alpha, Shift, Fmt | B, Tab (type mode), Shift, Backquote | left edge |
| The digit block: 0-9, the dot, space | the number row and the numpad (their own digits), Period, Space | — |
| The round pad | H J K L (◀ ▼ ▲ ▶); the arrow keys too | right, home row |
| Select, Deselect | N M | right, bottom row |
| Esc | Escape | — |
| U1-U6 (the user keys) | F7 F8 F9 F10 F11 F12; Alt + 1 … 6 stay the fallback (2.5) | the F row |
| ⚙/Help, Undo/Redo | today's keys: Alt + Shift + M and F1, Ctrl + Z and Ctrl + Y | — |
| The bar: Help, Symb, Plot, Num; the Units app (slot 2) | F1 F2 F3 F4 as today; F5 (fallback Alt + H, today's switch between the two tabs); F6 kept free for a future tab | the F row |

- **Why this fit.**
  - Rows 3 to 5 keep their row and their order, so the hand finds Vars at the top left, where the eye finds it on the pad.
  - sin, cos and tan sit under the home-row fingers: the most used functions on the strongest keys.
  - The operators are one row that the right hand rests on, unshifted, in the keypad's top-down order (xʸ ÷ × − +).
  - The owner asked for a column, but a keyboard has no column of four keys. A row in the column's order is the nearest fit. A column on U J M and the comma key would break hjkl and n m. (To verify: the owner, in the mockup.)
- **What moves.**
  - xʸ leaves the left end of row 4 for the operator row. Row 4's five left-hand letters go to the five functions, and xʸ is an operator.
  - ᴇ takes B, the last left-hand letter.
  - Nothing else changes row.
- **Every letter is used** (26 of 26). The unmapped keys (`Minus Equal [ ] \ ; ' / IntlBackslash CapsLock`) type their character as today (R31's path). So `-` still subtracts and `/` still divides.
- **Shift + the key** presses its Shift layer, the top-left legend.
  - Examples: Shift + A is sin⁻¹, Shift + Z is √, Shift + B is Store, Shift + U is x⁻¹, Shift + P is Ans, Shift + N is Copy.
  - **Shift + a number-row digit** presses that digit key's Shift layer, by code: Shift + 3 is π, Shift + 1 is σ, Shift + 4 is Mat. So `#`, `!` and `$` lose their US meaning in keys mode; type mode keeps it.
  - Shift + H and Shift + L are ⇤ and ⇥ (line start and line end).
  - Only one modifier is used. No Alt, no timeout.
- **The check.** [probes/check-places.py](../../tools/probes/desktop-keys/check-places.py) ran on [places.yaml](../../tools/probes/desktop-keys/places.yaml) against `spec/keyboard.yaml` at 9ec1bac4a. Result: **OK** (exit 0).
  - 53 keys placed;
  - 26 of 26 letters used;
  - no keyboard key holds two keypad keys;
  - functions on the left hand, operators on the right;
  - h j k l are the arrows.

  A table with two planted faults (sin on U, + on Q) gives four errors and exit 1.

### 2.2 Two modes, one key between them
- **Keys mode** is the main way.
  - Every key above presses its keypad key through the tap's path (`onKey(id, layer)`, counted `hw:<code>`).
  - The line, Home's rows, the apps' lists and the short sheets all take the same keys: h j k l move, Enter picks, Esc closes.
  - **A filtering sheet** (more than 10 rows, Find among them) takes letters into its filter in both modes, as today (`sheetKeys.ts:296-313`). The arrows move there.
- **Type mode** (Tab, at the keypad's Alpha place on the left edge). Each key types its character, as every key does today (R31, R198). It is for names: R1, ΔT, a variable. **Esc or Tab** goes back to keys mode.
- **Esc's chain stays:** job, sheet level, unfold, an app's line, a picked row (`route.ts:89-95,289`). Only its last step on a quiet line depends on the mode:
  - in keys mode it clears the line (the keypad's Esc, as today);
  - in type mode it goes back to keys mode and wipes nothing.
- **The mode shows where the eye is** (mockup B):
  - the panel's word, KEYS or TYPE, in the round pad's place;
  - in keys mode, the keyboard keys drawn filled on the keypad;
  - in keys mode, a block caret.
- **desk-1, the start mode.**
  - A session starts in keys mode where no coarse pointer exists (`(any-pointer: coarse)` is false: a desktop or a laptop).
  - It starts in type mode on a touch device (a phone or a tablet with a keyboard). That keeps today's behaviour there until the first Esc.
  - Owner decision 1 (5.2).

### 2.3 The unit pad, by the same rule
- In a unit box the unit pad lies on the maths keys (`spec/unit-pad.yaml`; the keypad follows the caret, owner 2026-12-11). So in keys mode each key presses the unit cell at its place.
  - The digit keys press the prefix and base-unit cells, **as `unitViewKey` already does today** (`hwkeys.ts:158-159`).
  - The letters press the cells at their places: U ÷, I ×, Z x², Q mi/yd/mil, W Find on units.
  - Type mode in a box keeps R313's typed symbols (k g types kg).
- **desk-2.** Today, letters in a box are always typed symbols (R313). Keys mode would turn them into cell presses. Owner decision 3 (5.2).

### 2.4 The architecture: one source and its readers
- **The source.** A `place:` field on each key's line in `spec/keyboard.yaml` `desktop.keys`, one more field beside `primary`, `shift` and `alpha`, plus `numpad:`, the F row's `actions:` (F2-F5) and `free: [F6]`. [places.yaml](../../tools/probes/desktop-keys/places.yaml) is that table written out. There is no second file.
- **The readers**, all in `desktopKeys.ts`'s lazy chunk (no start-chunk bytes):
  - the keys-mode dispatcher (`entry/keysMode.ts`, new, ≈ 120 lines: code → key and layer);
  - the Keypad's keyboard-key corner (the top line's right side, R729's free corner);
  - the panel;
  - Desktop keys in Help (a new column);
  - the clash and coverage test: check-places.py's rules in vitest. Every key is placed, no code appears twice, functions sit on the left, operators on the right, hjkl are the arrows, the digit codes are untouched, and the numpad's signs land on their keys.

  The layout lock gets a `places:` section, pinned from the next tag (places are muscle memory too).
- **The mode state.** One module beside `hwSeen` (`input/deskMode.svelte.ts`: keys or type), read by the panel, the Keypad and the caret.
- **The hooks.**
  - In `hardwareKey`, before the letter branch (`hwkeys.ts:225`), keys mode sends the event's code to the dispatcher, unless a filtering sheet is open.
  - `field.ts:189-196` passes the mode, so Esc's last step is the one in 2.2.
  - `unitViewKey` (`hwkeys.ts:165`) asks the dispatcher with the unit pad's ids, once R1007 to R1011 land.
  - MathLive never sees a keys-mode key: the capture listener stops it (`field.ts:186-188`).
- **Fewest concepts:** one place per key, Shift for its layer, one mode key, one Esc rule, one panel. No codes to learn, no timeout, no new layout.

### 2.5 The F row (owner, 2026-12-12) and what a browser tab does with it
F1 Help, F2 Symb, F3 Plot, F4 Num as today; **F5 the Units app** (slot 2); **F6 kept free** for a future tab; **F7 to F12 the user keys U1 to U6**, with Alt + 1 … 6 kept as their fallback. `check-places.py` now requires every F1-F12 to be placed or kept free and fails if F6 is taken (a planted F6 for Units and two U keys on F11 give four errors, exit 1).

**How the browsers decide** (sources read 2026-12-12: Chromium main `d3120c907f4c`, Firefox main `935724ec422a`):
- **Chrome, Edge (Chromium):** a shortcut that is not *reserved* goes to the page first; the browser runs it only if the page left it alone (`chrome/browser/ui/views/frame/browser_view.cc:3246-3247` returns `NOT_HANDLED_IS_SHORTCUT` for "a non-reserved browser shortcut"). The reserved list is only tab and window commands: close tab or window, new tab, window or incognito window, restore tab, next and previous tab, exit (`chrome/browser/ui/accelerator_table.cc:350-363`). No F key is on it. Exception: **in full screen only full screen's own key and exit stay reserved**, so F11 then leaves full screen whatever the page does (`chrome/browser/ui/browser_command_controller.cc:397-417`). Edge's own extra shortcuts are closed source (to verify, S95 on win99).
- **The installed app window (Chrome, Edge):** "In Apps mode, no keys are reserved" (`browser_command_controller.cc:377-381`), and every key falls through to the page, "even accelerators" (`browser_view.cc:3194-3201`). So all of F1-F12 reach N62 there, F11 in full screen too.
- **Firefox:** a `<key>` without `reserved="true"` can be taken by the page unless the site's shortcuts permission blocks it (`dom/events/GlobalKeyListener.cpp:466-490`; the default allows it, to verify the pref `permissions.default.shortcuts`). Firefox has no installed app window on desktop (to verify).

| Key | N62 | Chrome, Edge tab | Firefox tab | App window | Where the tab keeps it: the fallback |
|---|---|---|---|---|---|
| F5 | Units app | reload (`accelerator_table.cc:121`), not reserved: **the page can take it** | reload (`browser/base/content/browser-sets.inc.xhtml:244`, no `reserved`): **can** | reaches N62 | — (Alt + H switches the two tabs) |
| F6 | kept free | focus the next pane (`accelerator_table.cc:124`) | address bar (to verify) | — | — (N62 leaves it to the browser) |
| F7 | U1 | caret browsing (`accelerator_table.cc:51`, not on ChromeOS), not reserved: **can** | caret browsing; its handler not found in the source read (to verify, S95) | reaches N62 | Alt + 1 |
| F8 | U2 | no shortcut in the table | none in `browser-sets.inc.xhtml` | reaches N62 | Alt + 2 |
| F9 | U3 | no shortcut in the table | none in `browser-sets.inc.xhtml` (Reader view on some systems, to verify) | reaches N62 | Alt + 3 |
| F10 | U4 | focus the menu bar (`accelerator_table.cc:127`), not reserved: **can** | menu bar on Windows and Linux; its handler acts on keypress and gives up on a prevented event (`dom/xul/MenuBarListener.cpp:177,207-221`), reserved only when the site's permission blocks shortcuts (`:309-315`): **can** | reaches N62 | Alt + 4 |
| F11 | U5 | full screen (`accelerator_table.cc:128`): **can** in a window, **cannot** in full screen (it exits) | enter full screen not reserved (`browser-sets.inc.xhtml:248`): **can**; exit reserved (`:249`): **cannot** in full screen | reaches N62, full screen too | Alt + 5 in browser full screen |
| F12 | U6 | DevTools (`accelerator_table.cc:164`), not reserved: **can** | DevTools (`devtools/startup/DevToolsStartup.sys.mjs:108-115`, key made without `reserved` at `:1111-1126`): **can** | reaches N62 | Alt + 6; a developer opens DevTools with Ctrl + Shift + I |

- **Systems before the browser** (to verify, S95 and the owner's Mac if any): a Mac's F keys are media keys unless Fn is held, and F11 may show the desktop; ChromeOS's top row sends browser keys, and its refresh key is reserved (`browser_command_controller.cc:388-393`). There the fallbacks Alt + 1 … 6 and Alt + H are the way.
- **The rule for the build:** keys mode calls `preventDefault` on every placed F key (it does so for its keys already); the Help page names the fallback beside each F key. Nothing depends on a key a tab keeps, except U5 in browser full screen.

### 2.6 Where it applies: switch at run time (recommended), measured
| | Device rule (wide layout only) | Switch at run time (`hw.keys`) |
|---|---|---|
| Condition | `wide` (`App.svelte:343`) | `hw.keys` (`hwSeen.svelte.ts:6`), already wired (`App.svelte:513`) |
| Code beyond the common work | ≈ 6 lines: a gate in hwkeys, the Esc hook and the controller | ≈ 4 lines: the Keypad prop, the flag's first value from `(any-pointer: coarse)`, `pointer-events: none` on the panel |
| Existing e2e changed | 0 (they run as a Pixel 7, narrow) | 3 tests in 2 files, which expect a physical Escape to clear the line: `escmathmode.spec.ts` (two) and `editwing.spec.ts:91`. The e2e start in type mode (desk-1), where Esc now goes to keys mode instead |
| Existing e2e kept by desk-1 | — | 92 letter-typing calls in 21 files, 7 Alt/Shift + letter presses, and 39 Escape presses in 13 files ([probes/letter-tests.mjs](../../tools/probes/desktop-keys/letter-tests.mjs)). A Pixel 7 has a coarse pointer, so these tests start in type mode and mean what they mean today. (To verify: ron's first e2e checks `(any-pointer: coarse)` under Playwright's Pixel 7.) |
| New e2e | narrow + keyboard keeps today's keys (1) | a key shows the panel; a touch on the pad area turns it back (2) |
| Risk | a laptop window under 1000 px gets no keys mode | 28 of 291 e2e files press keys and then tap the round pad; the panel must let the tap through (to verify in package 3's full e2e) |

- **Common to both** (estimates, to verify at the build):

  | Part | Size |
  |---|---|
  | spec | ≈ 60 lines |
  | `desktopKeys.ts` | +40 |
  | `keysMode.ts` | ≈ 120 |
  | mode state | ≈ 30 |
  | hooks | ≈ 15 |
  | Keypad, with CSS | +40 |
  | panel | ≈ 120 |
  | Help | +15 |
  | layout lock and its test | +60 and +15 |
  | tests | ≈ 300 |

- **The answer:** switch at run time.
  - It costs fewer lines (≈ 4 against ≈ 6) and needs no second gate.
  - It works at every width: a laptop, a Chromebook, a tablet with a dock.
  - The geometry never changes, so the switch moves no key.

## 3. The walk-throughs (mockup C steps through them)
Both start from an empty Home line in RAD. A press is one key event as N62 counts it (docs/04 5.2: Shift + a key is one press). "Keys down" counts every key held, Shift too, on a US layout.

**1. `2·sin(π/6)+√2`, Enter** → √2 + 1 ≈ 2.41421356237 (derived; oracle mpmath at 30 digits: 2.41421356237309504880168872421).

| Path | Keys | Presses | Keys down |
|---|---|---|---|
| Keys mode | `2` `I`(×) `A`(sin) `⇧3`(π) `U`(÷) `6` `⇧L`(⇥, out of the fraction and the bracket) `P`(+) `⇧Z`(√) `2` `Enter` | **11** | **14** |
| Today's chords | `2 * Alt+S Alt+P / 6 ) + Alt+Shift+Q 2 Enter` | 11 | 18 |
| Typed names (type mode, R198) | `2*sin(` `Alt+P` `/6)+sqrt(2` `Enter` | 18 | 24 |

**2. Units: F = 1200 kg × 2.5 m/s²** → 3000 kg·m/s² = **3000 N** (derived). This uses the decided flow (owner, 2026-12-11): type the formula; Shift + Tmpl is "units on this"; Enter lays out the boxes; Enter walks them and calculates on the last one.

| Step | Keys | Presses |
|---|---|---|
| The formula | `1200` `I`(×) `2.5` | 8 |
| Units on this | `⇧E` (Shift + Tmpl) | 1 |
| Lay out the boxes | `Enter` | 1 |
| kg | `4`(k) `6`(g) | 2 |
| Next box | `Enter` | 1 |
| m/s² | `9`(m) `U`(÷) `3`(s) `Z`(x²) | 4 |
| Calculate | `Enter` | 1 |
| **In all** | | **18** (19 keys down) |

- That is the same 18 as the phone's taps on the same flow.
- In type mode the box takes `kg` as typed symbols (R313), also 2 presses. The exponent is the open question of desk-2.

## 4. The way there: packages, in order
These are outlines: one concern each, tests first, no ids minted.
1. **R: the place table** (ron, Sonnet).
   - `place:` and `numpad:` in the spec, and the reader.
   - The clash and coverage test (2.4).
   - Help's new column.
   - The layout lock's `places:` section and its test.
   - No behaviour change. Test first: red on a table with one key missing.
2. **R: keys mode** (ron, Opus, because it touches the key path).
   - The mode state, `keysMode.ts`, and the hwkeys and Esc hooks.
   - Tab, the start mode (desk-1), the filtering-sheet rule, and the `hw:<code>` counts.
   - R582's two tests and `editwing.spec.ts:91` move to the new last step.
   - The keyboard-trap check (1.2).
   - Test first: `keysmode.spec.ts`, failing on phase-1. It covers both walk-throughs with their counts, Esc in each state, and hjkl in Home's rows, in an app's list and in a short sheet.
3. **R: the drawing** (ron, Sonnet).
   - The keyboard-key corner on the keys (caps from the layout map, 1.2).
   - The panel over the round pad, the block caret, and the flag's first value.
   - Gallery views: wide, keys mode, type mode.
   - The contrast test for the corner in every theme.
   - Tests: a key shows the panel; a touch on the pad area moves the caret; the 28 files of 2.6 pass.
4. **R: keys mode in Units** (ron, Sonnet), after R1007 to R1011 and the answer on desk-2.
   - `unitViewKey` goes through the dispatcher with the unit pad's ids.
   - Test: the units walk-through's 18 presses.
5. **S: the docs** (sandra).
   - docs/05 3.7 (the corner, the panel) and 3.9 (a keyboard in use).
   - docs/04 section 5 (keys mode and its table).
   - The decisions entries.
   - This note is deleted once the packages exist.
- **Alongside:** S95 (open) adds to the owner's win99 run:
  - both walk-throughs;
  - a QWERTZ board, if one is at hand;
  - the F row table of 2.5 key by key (F5, F7, F10, F11, F12; Edge's own shortcuts; Firefox's F7) and Tab, in a tab and in an app window.

## 5. Decisions

### 5.1 What this changes (settled by the owner's frame)
- **R131.** The Alt chords stay, as type mode's one-press path, as U1 to U6's fallback (Alt + 1 … 6), and for ⚙ and Clear. The F row gains F5 (Units) and F7-F12 (U1-U6); F6 stays free. Keys mode adds a place for every key beside them; nothing is taken away.
- **R582, R15c2.** A physical Escape's last step in type mode becomes "go to keys mode" instead of the clear. In keys mode it still clears.
- **R783.** The flag also draws the corners and the panel, and it starts on where no coarse pointer exists.
- **R729.** A fourth legend, the keyboard key, goes in the top line's right corner. It is drawn only while a keyboard is in use.
- **R224.** The grid is unchanged. The round pad's cells show the panel while a keyboard is in use. docs/03 rule 8 holds: no key moves.
- **The layout lock.** A new `places:` section; no phone line changes.

### 5.2 For the owner (recommendation first)
1. **desk-1, the start mode on a touch device with a keyboard.** Recommended: type mode there, keys mode on a desktop.
   - Why: a phone or tablet user with a Bluetooth keyboard keeps today's typing, and the 21 e2e files that type letters stay as they are.
   - Cost: one Esc to reach keys mode there.
   - Alternative: keys mode everywhere. Then those 21 files must start with a Tab.
   - What would change it: tablet-with-dock users asking for keys mode first.
2. **The type-mode key.** Recommended: Tab.
   - Why: it sits at the keypad's Alpha place (the left edge, above Shift), every keyboard has it, and it types nothing in a calculator.
   - Cost: Tab no longer moves the focus on from the line. Shift + Tab still does.
   - Alternative: CapsLock. Same place, but the system also turns capitals on with it (to verify per OS).
   - Alternative: Backquote. Then Fmt's place would move.
3. **desk-2, letters in a unit box in keys mode.** Recommended: they press the unit cells at their places, as the digits already do.
   - Why: one rule everywhere (the keypad follows the caret), and the units walk-through takes 18 presses.
   - Cost: in keys mode `kg` is 4 6, not k g. Tab gives R313's typed symbols back.
   - Alternative: a box always takes typed symbols (R313 as today), and ÷ and x² come from `/` and `^2`.
   - What would change it: S95's run showing that typed symbols are faster for the owner.

## 6. Risks and what is still (to verify)
- **Mode confusion,** vim's oldest stumble. The panel's word, the filled corners and the block caret say the mode, and Esc never wipes in type mode.
- **US habits.** In keys mode `x` is (−) and `(` is C, so typing `2*x` out of habit gives 2 × (−). The panel and the corners show this, and type mode is one Tab away. (To verify: the owner, in S95's walk-throughs.)
- **Focus.** Keys reach N62 only through the entry line (1.3). After a click outside it or a window switch, a key may go nowhere (`field.ts:158` turns MathLive's refocus off). (To verify: ron's e2e in package 2 clicks the history's background, then presses a key.) The cure would be a window keydown handler that focuses the line.
- **The F row and Tab in a tab.** By the source, a page can take every F key it uses except F11 in browser full screen (2.5). (To verify: S95 on win99, in Chrome, Edge, Firefox and the installed app window; Firefox's F7 and Edge's own shortcuts are unread.)
- **Dead keys.** Backquote is `^` and a dead key on German boards. Keys mode reads `ev.code` and stops the event, so no accent should follow. (To verify: ron's e2e with `key: "Dead"`.) An IME composition stays the IME's (`hwkeys.ts:185`).
- **Playwright taps under the panel** (2.6). (To verify: package 3's full e2e.)
- **The layout map** (`navigator.keyboard.getLayoutMap`) exists in Chromium only. Firefox and Safari draw QWERTY caps until a key is pressed (1.2).
- **No wrong answer users can reach today** was found in this work, so nothing goes to backlog "Open bugs".
