// SPDX-License-Identifier: GPL-3.0-or-later
// Settings and Mode, its row 1 (docs/05 3.4 with section 7; R49, R927: Settings is the top level). Mode (a level of the sheet,
// sheet.svelte.ts) holds what changes in a session: the preset (R89), angle, format, digits, entry. Settings holds what is set once,
// in sections: the Format key's cycle, the key vibration, the counters. A row with a value is changed in place: ◀ ▶ step it, a digit key
// or a tap steps it forward; in Mode Enter closes, in Settings it stays. No native <select> or number input: the keypad
// drives all of it.
import type { MenuItem, SubMenu, ValueOption } from "../apps/types.ts";
import type { AngleUnit, NumberFormat } from "../calc/port.ts";
import { t } from "../i18n/index.ts";
import { modeText, type ModeKey } from "../i18n/enMode.ts";
import { hasStrength, loadClick, vibrate } from "../input/haptics.ts";
import { NOTATION_MODES } from "../state/displayMode.ts";
import { MAX_DIGITS, type DecimalMark, type EntryMode, type MarkStyle, type Session, type UncertaintyView } from "../state/session.svelte.ts";
import { setFixDecimals, setFmtMode } from "../state/modeSets.ts";
import { groupSepFor, type GroupSep } from "../render/home.ts";
import { aboutText } from "../i18n/enAbout.ts";
import { uncText } from "../i18n/enUnc.ts";
import { wordText } from "../i18n/enWord.ts";
import { keyFeelText } from "../i18n/enKeyFeel.ts";
import { lookText } from "../i18n/enLook.ts";
import { helpItems } from "./aboutItems.ts";
import { findText } from "../i18n/enFind.ts";
import { dataSection } from "./dataSection.svelte.ts";
import { BRIGHTNESS, validLook, type Hand, type Look } from "../theme/look.ts";
import { familyOf, FAMILIES, stepped } from "../theme/lookView.ts";
import { yourKeysSection, type SettingsEnv } from "./yourKeys.ts";
import { mistapsRow } from "./mistapsRow.ts";
import { presetRow, switchedRow } from "./presetsView.svelte.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import { wordStore } from "../state/cycleForms.ts";
import type { WordStore } from "../state/wordStore.svelte.ts";
import { DEFAULT_WORD, WORD_SIZES, type WordBits, type WordSetting } from "../state/wordSetting.ts";
import { fmtSay, type FmtSayStore } from "../state/fmtSay.svelte.ts";
import { fmtSayText } from "../i18n/enFmtSay.ts";
/** The presets' model (R88) is part of this chunk; R89 draws it in Mode (views/presetsView.svelte.ts). */
export { presetsFor } from "../state/presets.svelte.ts";

const ANGLES: readonly AngleUnit[] = ["rad", "deg"];
const FORMATS: readonly NumberFormat[] = ["std", "sci", "eng", "pfx"];
const ENTRIES: readonly EntryMode[] = ["textbook", "line"];
const MARKS: readonly DecimalMark[] = ["point", "comma"];
const UNCERTAINTY_VIEWS: readonly UncertaintyView[] = ["sigma", "muted", "round"];
const MARK_STYLES: readonly MarkStyle[] = ["muted", "colour", "reason"];
const GROUP_SEPS: readonly GroupSep[] = ["thin", "apos", "comma"];
/** The values the digits and decimals rows offer when picked (◀ ▶ reach every other one). */
const DIGITS_PRESETS: readonly number[] = [4, 6, 8, 10, 12, 15, 20, 25, MAX_DIGITS];

/** The value after `by` steps from `now`, round the ends. */
function cycle<T>(all: readonly T[], now: T, by: 1 | -1): T {
  const i = all.indexOf(now);
  return all[(i + by + all.length) % all.length] as T;
}

/** A button per value (R86): `label` names it, `set` sets it. */
function buttons<T extends string>(all: readonly T[], get: () => T, set: (v: T) => void, label: (v: T) => string, spoken?: (v: T) => string): ValueOption[] {
  return all.map((v) => ({
    id: v,
    label: label(v),
    ...(spoken ? { spoken: spoken(v) } : {}),
    get selected() {
      return get() === v;
    },
    run: () => set(v),
  }));
}

/** A list of numbers to choose from; picking one sets it and closes the sheet. */
function presets(values: readonly number[], get: () => number, set: (n: number) => void): MenuItem[] {
  return values.map((n) => ({
    id: String(n),
    label: String(n),
    get selected() {
      return get() === n;
    },
    run: () => set(n),
  }));
}

/** Mode's rows (R927: Preset first, no Settings row: Mode is Settings' row 1). The ids are what `at` asks for (a tap on a status chip). */
export function modeItems(session: Session, env: SettingsEnv = {}): MenuItem[] {
  const s = session.settings;
  return [
    presetRow(session, env), // R89: row 1, the active preset (R927: "Preset at the top, then the rest")
    {
      id: "angle",
      label: modeText("mode.angle"),
      get options() {
        return buttons(ANGLES, () => s.angle, (v) => session.setAngle(v), (v) => v.toUpperCase(), (v) => modeText(`angle.${v}`));
      },
      adjust: (by) => session.setAngle(cycle(ANGLES, s.angle, by)),
    },
    {
      id: "format",
      label: modeText("mode.format"),
      get options() {
        return buttons(FORMATS, () => s.format, (v) => session.setFormat(v), (v) => v.toUpperCase(), (v) => t(`format.${v}`));
      },
      adjust: (by) => session.setFormat(cycle(FORMATS, s.format, by)),
    },
    {
      id: "digits",
      label: modeText("mode.digits"),
      get value() {
        return String(s.digits);
      },
      adjust: (by) => session.setDigits(s.digits + by),
      submenu: { title: modeText("mode.digits"), items: presets(DIGITS_PRESETS, () => s.digits, (n) => session.setDigits(n)) },
    },
    {
      id: "entry",
      label: modeText("mode.entry"),
      get options() {
        return buttons(ENTRIES, () => s.entry, (v) => session.setEntry(v), (v) => modeText(`entry.${v as Exclude<EntryMode, "rpn">}`)); // (R253: rpn has no button until R343)
      },
      adjust: (by) => session.setEntry(cycle(ENTRIES, s.entry, by)),
    },
    {
      // R1039: the bar's chip as two buttons (the word: Mode on Format; the number: the digits list, R977); off, one button that opens Mode on Format. A tap toggles it and the sheet stays (R876)
      id: "chipSplit",
      label: modeText("mode.chipSplit"),
      keep: true,
      kind: "switch",
      get selected() {
        return s.chipSplit;
      },
      run: () => ((s.chipSplit = !s.chipSplit), session.save()),
    },
  ];
}

/** R927: the Mode row's value, as the status line's chips say it: `STD 12 RAD`. */
function modeValue(session: Session): string {
  const s = session.settings;
  return `${s.format.toUpperCase()} ${s.digits} ${s.angle.toUpperCase()}`;
}

/** R848: an empty free key's sheet (App.svelte openKey); in this chunk with the rest of Your keys. */
export { showKey } from "./yourKeys.ts";

/** R927: the Settings root (App.svelte openSettings, openMode; Sheet.settingsOpen knows it by its title), on its row 1, Mode; with
 *  `modeAt` (the chip, a user key that holds Mode) Mode is pushed on that row, so back walks up the tree. R901: the pick stays (a
 *  look at Settings changes nothing behind it). In this chunk, not the start chunk (its size pin). */
export function showSettings(shell: AppShell, session: Session, env: SettingsEnv, modeAt?: string, path?: readonly string[]): void {
  shell.showMenu(t("key.settings"), settingsSections(session, env, modeAt), { remember: false, at: "mode" });
  if (modeAt !== undefined) shell.sheet?.enterAt("mode");
  path?.every((id) => shell.sheet?.enterAt(id)); // R871: down a path of rows, those levels one in the other (Shift + Fmt: Numbers, Fmt key cycle)
  if (modeAt !== undefined || path !== undefined) shell.sheet?.setFloor(); // R704: opened at that level: Back and Esc close from it (‹ and ◀ go up)
}

/** Settings (R49, docs/05 3.4): the next level of the open sheet from the Settings › button in every ☰ menu's title row (AppShell.toSettings,
 *  R145) and the ⚙ key over a sheet (R887). Its title joins the path (`History › Settings › Numbers`); each section opens on its
 *  first row, Mode on Angle. */
export function settingsMenu(session: Session, env: SettingsEnv = {}): SubMenu {
  return { title: t("key.settings"), items: settingsSections(session, env), remember: false };
}

/** A section: a row with › that opens its own level (on row `at` when given). */
function section(id: string, title: string, rows: MenuItem[] | (() => MenuItem[]), value?: () => string, at?: string): MenuItem {
  return {
    id,
    label: title,
    get value() {
      return value?.();
    },
    submenu: {
      title,
      // a function: rows that change while the sheet is open (Your keys, R821); a getter, which a spread would read once
      get items() {
        return typeof rows === "function" ? rows() : rows;
      },
      remember: false,
      ...(at === undefined ? {} : { at }),
    },
  };
}

/** Settings' rows, in their fixed order: Mode (R927, row 1: its value `STD 12 RAD`; it opens on row `modeAt`), then the sections,
 *  each at most seven rows: Appearance (R50e), Numbers, Key vibration, Your keys (R4b), Data (R38a), Counters, Help and about
 *  (R87). A section whose package has not landed is left out; each of those packages adds its own in its place, so a section's
 *  digit moves until the first release. A tick (`selected` with `run`) is a switch and stays; a row with `adjust` steps with
 *  ◀ ▶ and stays on Enter; a row with a value only is information. */
export function settingsSections(session: Session, env: SettingsEnv = {}, modeAt = "angle"): MenuItem[] {
  const s = session.settings;
  const off = () => !s.haptics.on;
  return [
    section("mode", t("mode.title"), modeItems(session, env), () => modeValue(session), modeAt),
    section("appearance", modeText("settings.appearance"), appearanceItems(session), () => `${familyOf(s.look.family).name} · ${lookText(`appearance.brightness.${s.look.brightness}`)}`, "theme"),
    section("numbers", modeText("settings.numbers"), numbersItems(session), () => s.fmtCycle.map((m) => m.toUpperCase()).join(" ")),
    section(
      "vibration",
      modeText("settings.vibration"),
      [
        {
          id: "haptics",
          label: keyFeelText("settings.haptics"),
          keep: true,
          kind: "switch",
          get selected() {
            return s.haptics.on;
          },
          run: () => session.setHaptics({ on: !s.haptics.on }),
        },
        {
          id: "strength",
          label: keyFeelText("settings.haptics.strength"),
          keep: true,
          get value() {
            return `${s.haptics.strength} %`;
          },
          get disabled() {
            return off() || !hasStrength(); // read on each look: the native plugin may load after this open
          },
          get reason() {
            return off() ? keyFeelText("settings.haptics.off") : keyFeelText("settings.haptics.webNote");
          },
          adjust: (by) => session.setHaptics({ strength: s.haptics.strength + 10 * by }),
        },
        {
          id: "ms",
          label: keyFeelText("settings.haptics.ms"),
          keep: true,
          get value() {
            return `${s.haptics.ms} ms`;
          },
          get disabled() {
            return off();
          },
          get reason() {
            return keyFeelText("settings.haptics.off");
          },
          adjust: (by) => session.setHaptics({ ms: s.haptics.ms + 5 * by }),
        },
        {
          id: "try",
          label: keyFeelText("settings.haptics.try"),
          keep: true,
          get disabled() {
            return off();
          },
          get reason() {
            return keyFeelText("settings.haptics.off");
          },
          run: () => vibrate(s.haptics.strength / 100, s.haptics.ms), // one key-down pulse, as set
        },
        {
          id: "click", // A66: apart from the vibration, so never disabled by it
          label: keyFeelText("settings.click"),
          hint: keyFeelText("settings.click.hint"),
          keep: true,
          kind: "switch",
          get selected() {
            return s.haptics.click;
          },
          run: () => {
            session.setHaptics({ click: !s.haptics.click });
            if (s.haptics.click) void loadClick().then((click) => click()); // switched on: it sounds once (when its code is in), so the switch can be heard
          },
        },
      ],
      () => keyFeelText(s.haptics.on ? "settings.on" : "settings.off"),
    ),
    // Your keys (R4b, views/yourKeys.ts): only where the app gives the slots
    ...(env.userKeys ? [yourKeysSection(env, () => session.settings.decimalMark)] : []),
    // Data (R38a, R38b: views/dataSection.svelte.ts; R59 adds the library): only where the app gives the backup
    ...(env.data ? [dataSection(env)] : []),
    section("counters", keyFeelText("settings.counters"), tapsItems(session, env), () => {
      return keyFeelText("settings.counters.value", { n: String(session.taps.counts.presses) }); // (a reset replaces the object)
    }),
    section("help", aboutText("help"), helpItems(env)),
  ];
}

/** Hand's two values (R781), in the row's ◀ ▶ order. */
const HANDS: readonly Hand[] = ["right", "left"];

/** Appearance (R50e): the theme (a go-to row, R876: a tap, a digit or Enter lists the families and a pick keeps the sheet open so the status
 *  line and keys above show it; the ◀ ▶ keys step it), the brightness (three buttons, R876), and the five switches (Key shadows: R156; Key pop-ups: R163; Find opens full screen: R932, no line under it), then Hand (R781). */
function appearanceItems(session: Session): MenuItem[] {
  const look = () => session.settings.look;
  const setLook = (patch: Partial<Look>): void => {
    session.settings.look = validLook({ ...look(), ...patch }, look());
    session.save();
    session.onLook?.({ ...session.settings.look });
  };
  const ids = FAMILIES.map((f) => f.id);
  const brightness = (b: (typeof BRIGHTNESS)[number]) => lookText(`appearance.brightness.${b}`);
  return [
    {
      id: "theme",
      label: lookText("appearance.theme"),
      get dots() {
        return familyOf(look().family).dots;
      },
      get value() {
        return familyOf(look().family).name;
      },
      adjust: (by) => setLook({ family: stepped(ids, look().family, by) }),
      submenu: {
        title: lookText("appearance.theme"),
        items: FAMILIES.map((f) => ({
          id: f.id,
          label: f.name,
          dots: f.dots,
          keep: true,
          get selected() {
            return look().family === f.id;
          },
          run: () => setLook({ family: f.id }),
        })),
        remember: false,
      },
    },
    {
      // R876: a choice row, a button per value; a tap sets it and the sheet stays (a look shows on the screen above)
      id: "brightness",
      label: lookText("appearance.brightness"),
      keep: true,
      get options() {
        return buttons(BRIGHTNESS, () => look().brightness, (v) => setLook({ brightness: v }), brightness);
      },
      adjust: (by) => setLook({ brightness: stepped(BRIGHTNESS, look().brightness, by) }),
    },
    {
      id: "contrast",
      label: lookText("appearance.contrast"),
      hint: lookText("appearance.contrast.hint"),
      keep: true,
      kind: "switch",
      get selected() {
        return look().contrast;
      },
      run: () => setLook({ contrast: !look().contrast }),
    },
    {
      id: "plain",
      label: lookText("appearance.plain"),
      hint: lookText("appearance.plain.hint"),
      keep: true,
      kind: "switch",
      get selected() {
        return look().plain;
      },
      run: () => setLook({ plain: !look().plain }),
    },
    {
      id: "shadow",
      label: lookText("appearance.shadow"),
      hint: lookText("appearance.shadow.hint"),
      keep: true,
      kind: "switch",
      get selected() {
        return look().shadow;
      },
      run: () => setLook({ shadow: !look().shadow }),
    },
    {
      id: "pops",
      label: lookText("appearance.pops"),
      hint: lookText("appearance.pops.hint"),
      keep: true,
      kind: "switch",
      get selected() {
        return look().pops;
      },
      run: () => setLook({ pops: !look().pops }),
    },
    {
      id: "findFull",
      label: lookText("appearance.findFull"),
      keep: true,
      kind: "switch",
      get selected() {
        return look().findFull;
      },
      run: () => setLook({ findFull: !look().findFull }),
    },
    {
      // R781: Right | Left (R877: two buttons, ◀ ▶ still step it); Left mirrors the keypad's columns and the bar's order (lookApply.ts)
      id: "hand",
      label: lookText("appearance.hand"),
      keep: true,
      get options() {
        return buttons(HANDS, () => look().hand, (v) => setLook({ hand: v }), (v) => lookText(`appearance.hand.${v}`)); // R877: a choice row as Brightness
      },
      adjust: (by) => setLook({ hand: stepped(HANDS, look().hand, by) }),
    },
  ];
}

/** Numbers (docs/05 3.4, at most seven rows): the decimal mark (R57: Point | Comma, R876: two buttons), the Fmt key's cycle
 *  (R40: a row that opens its five ticks, its value the cycle), the decimals Fixed shows (S2 I3), how a result shows
 *  the digits a constant's σ leaves uncertain (R40; R876: a button per value), how its mark is drawn (R124: three buttons) and the
 *  separator of its digit groups (R125: three buttons; never the comma while the comma is the decimal mark), and the word (R194: a row that opens its two, the size as four buttons and Signed as a switch). */
export function numbersItems(session: Session, words: WordStore = wordStore): MenuItem[] {
  const s = session.settings;
  const mark: MenuItem = {
    id: "mark",
    label: modeText("settings.decimalMark"),
    keep: true,
    get options() {
      return buttons(MARKS, () => s.decimalMark, (v) => session.setDecimalMark(v), (v) => modeText(`settings.decimalMark.${v}`)); // R876: Point | Comma
    },
    adjust: (by) => session.setDecimalMark(cycle(MARKS, s.decimalMark, by)),
  };
  const cycleRow: MenuItem = {
    id: "fmtCycle",
    label: uncText("unc.fmtCycle"),
    get value() {
      return s.fmtCycle.map((m) => m.toUpperCase()).join(" ");
    },
    submenu: { title: uncText("unc.fmtCycle"), items: fmtTicks(session), remember: false },
  };
  const decimals: MenuItem = {
    id: "decimals",
    label: modeText("mode.decimals"),
    keep: true,
    get value() {
      return String(s.fixDecimals);
    },
    adjust: (by) => setFixDecimals(session, s.fixDecimals + by),
  };
  const uncertainty: MenuItem = {
    id: "uncertainty",
    label: uncText("unc.setting"),
    keep: true,
    denseOptions: true,
    // R876: a button per value, the short words; a screen reader says the long ones. In the order ◀ ▶ step through
    get options() {
      return buttons(UNCERTAINTY_VIEWS, () => s.uncertainty, setUncertainty, (v) => uncText(`unc.setting.${v}.short`), (v) => uncText(`unc.setting.${v}`));
    },
    adjust: (by) => setUncertainty(cycle(UNCERTAINTY_VIEWS, s.uncertainty, by)),
  };
  // set here, not by a Session setter: the setting's code stays off the start chunk (R40, docs/04 8.3)
  function setUncertainty(v: UncertaintyView): void {
    s.uncertainty = v;
    session.save();
  }
  const marks: MenuItem = {
    id: "marks",
    label: uncText("marks.setting"),
    keep: true,
    get options() {
      return buttons(MARK_STYLES, () => s.marks, setMarks, (v) => uncText(`marks.setting.${v}`), (v) => uncText(`marks.setting.${v}.spoken`));
    },
    adjust: (by) => setMarks(cycle(MARK_STYLES, s.marks, by)),
  };
  // set here, not by a Session setter, as Uncertainty (R40): the start chunk carries only the field and its reader
  function setMarks(v: MarkStyle): void {
    s.marks = v;
    session.save();
  }
  // R125: under the decimal comma the comma's button is off and the row says why; a stored comma shows (and draws) as the
  // thin space and stays stored, so the point brings it back. ◀ ▶ step from the value shown, over the comma.
  const shownSep = (): GroupSep => groupSepFor(s.groupSep, session.decimalComma);
  const usable = (): readonly GroupSep[] => (session.decimalComma ? GROUP_SEPS.filter((v) => v !== "comma") : GROUP_SEPS);
  function setGroups(v: GroupSep): void {
    s.groupSep = v;
    session.save();
  }
  const groups: MenuItem = {
    id: "groups",
    label: uncText("groups.setting"),
    keep: true,
    get hint() {
      return session.decimalComma ? uncText("groups.setting.commaOff") : undefined;
    },
    get options() {
      const off = session.decimalComma;
      return buttons(GROUP_SEPS, shownSep, setGroups, (v) => uncText(`groups.setting.${v}`), (v) => uncText(`groups.setting.${v}.spoken`)).map((o) =>
        off && o.id === "comma" ? { ...o, disabled: true } : o,
      );
    },
    adjust: (by) => setGroups(cycle(usable(), shownSep(), by)),
  };
  // R194: the word of the base forms and of shl, shr, rotl, rotr and bnot (docs/04 5.4); its own record under `word`, set
  // here and read lazily (state/wordSetting.ts), never a field of the settings. One row (Numbers keeps its seven) that
  // opens a level of two: the size (four buttons) and Signed (a switch).
  void words.restore(); // the stored record, before a row shows or sets the word (a set would stamp the store as read)
  const word = (): WordSetting => words.value ?? DEFAULT_WORD;
  const setWord = (patch: Partial<WordSetting>): void => words.set({ ...word(), ...patch });
  const WORD_IDS = WORD_SIZES.map(String);
  const sizeOf = (v: string): WordBits => WORD_SIZES.find((n) => String(n) === v) ?? DEFAULT_WORD.bits;
  const wordSize: MenuItem = {
    id: "bits",
    label: wordText("word.size"),
    keep: true,
    get options() {
      return buttons(WORD_IDS, () => String(word().bits), (v) => setWord({ bits: sizeOf(v) }), (v) => v, (v) => `${v} ${wordText("word.size.spoken")}`);
    },
    adjust: (by) => setWord({ bits: cycle(WORD_SIZES, word().bits, by) }),
  };
  const signed: MenuItem = {
    id: "signed",
    label: wordText("word.signed"),
    hint: wordText("word.signed.hint"),
    keep: true,
    kind: "switch",
    get selected() {
      return word().signed;
    },
    run: () => setWord({ signed: !word().signed }),
  };
  const wordRow: MenuItem = {
    id: "word",
    label: wordText("word.row"),
    get value() {
      return `${word().bits} · ${wordText(word().signed ? "word.signed.on" : "word.signed.off")}`;
    },
    submenu: { title: wordText("word.row"), items: [wordSize, signed], remember: false },
  };
  return [mark, cycleRow, decimals, uncertainty, marks, groups, wordRow];
}

/** The Fmt key's cycle: a tick per notation, in today's order, the hint a second line under the first; then (R871) the switch
 *  Say the format on each Fmt press (off), its own record (state/fmtSay.svelte.ts). Shift + Fmt opens this level. */
function fmtTicks(session: Session, say: FmtSayStore = fmtSay): MenuItem[] {
  const s = session.settings;
  void say.restore(); // the stored switch, before the row shows or sets it
  const sayRow: MenuItem = {
    id: "fmtSay",
    label: fmtSayText("fmtSay.row"),
    keep: true,
    wrapLabel: true, // R909: a long label beside only its ✓ takes two lines at 360 px, never cut
    kind: "switch",
    get selected() {
      return say.on;
    },
    run: () => say.set(!say.on),
  };
  return [...NOTATION_MODES.map((mode, i): MenuItem => ({
    id: mode,
    label: modeText(`settings.fmt.${mode}` as ModeKey),
    ...(i === 0 ? { hint: modeText("settings.fmtCycle.hint") } : {}),
    keep: true,
    kind: "box", // R877: any number of the five may be on
    get selected() {
      return s.fmtCycle.includes(mode);
    },
    run: () => setFmtMode(session, mode, !s.fmtCycle.includes(mode)),
  })), sayRow];
}

/** The press counter (R70, docs/04 5.2: every key tap, flick and screen tap) and the Shift and Alpha tap counter (R9,
 *  P7 point 4): the counts, since when, and a reset. Counted on this device only, never sent anywhere. The first four
 *  rows are information; Export the counts (R127) saves them per key and layer as a file. */
function tapsItems(session: Session, env: SettingsEnv): MenuItem[] {
  const taps = session.taps;
  return [
    { id: "presses", label: keyFeelText("settings.taps.presses"), keep: true, get value() { return String(taps.counts.presses); } },
    // P7 point 4's two counts share a row (R53: the level keeps docs/05 3.4's seven rows with Results mode in it)
    { id: "taps", label: keyFeelText("settings.taps.shiftAlpha"), keep: true, get value() { return `${taps.counts.shift} / ${taps.counts.alpha}`; } },
    switchedRow(session), // R88, R89: the presets applied
    ...(developerBuild() ? [testsRow(session)] : []), // R53, R722: the removal tests' counts (results mode, the angle chip), one row so the level keeps seven; ours, not the user's (R1111)
    { id: "since", label: keyFeelText("settings.taps.since"), keep: true, get value() { return taps.counts.since || "—"; } },
    // R127: the counts per key and layer as a file (R128 writes the same text into the sync folder); only where the app gives the file port
    ...(env.data ? [{ id: "export", label: keyFeelText("settings.taps.export"), run: () => env.data?.((c) => c.saveCounts(taps.counts)) }] : []),
    resetRow(() => taps.counts.since, () => taps.reset()),
  ];
}

/** A counter's Reset (R857, owner 2026-11-22: a bulk reset asks once): the first pick arms it (MenuItem.confirm, R281), its
 *  label asks and the note under the list says the counts since `since` go; the second pick runs `run`. */
function resetRow(since: () => string, run: () => void): MenuItem {
  return {
    id: "reset",
    label: keyFeelText("settings.taps.reset"),
    keep: true,
    get confirm() {
      const d = since();
      return { cell: "", label: keyFeelText("settings.taps.reset.armed"), note: d ? keyFeelText("settings.taps.reset.note", { since: d }) : keyFeelText("settings.taps.reset.noteAll") };
    },
    run,
  };
}

/** R1111: the dev server, or an APK of build.sh --dev, --test or --measure. */
const developerBuild = (): boolean => import.meta.env.DEV || import.meta.env.VITE_DEV_BUILD === "1";

/** "Removal tests ›" (R722, developer builds only): one row in Counters, its value the folds (P16), its level a row per counted removal test, each
 *  with its own level, counts, since and reset: Results mode (R53) and the bar's angle chip (R722). */
function testsRow(session: Session): MenuItem {
  const folds = () => String(session.useCounters.uses?.folds ?? 0);
  return {
    id: "uses",
    label: keyFeelText("settings.tests"),
    get value() {
      void session.uses(); // (its chunk, once)
      return keyFeelText("settings.uses.value", { n: folds() });
    },
    submenu: { title: keyFeelText("settings.tests"), remember: false, items: [usesRow(session), barRow(session), mistapsRow(session)] },
  };
}

/** R53 (decisions.md P16's removal test): "Results mode ›", the counts under the IndexedDB key `uses` (state/uses.svelte.ts),
 *  loaded when Counters is drawn: folds by a swipe, rows picked while folded, row actions while folded,
 *  since, reset. */
function usesRow(session: Session): MenuItem {
  const u = () => session.useCounters.uses;
  const n = (get: (c: NonNullable<ReturnType<typeof u>>) => number) => () => String(u() ? get(u()!) : 0);
  const row = (id: string, label: string, value: () => string): MenuItem => ({ id, label, keep: true, get value() { return value(); } });
  return {
    id: "results",
    label: keyFeelText("settings.uses"),
    get value() {
      void session.uses(); // (its chunk, once)
      return keyFeelText("settings.uses.value", { n: n((c) => c.folds)() });
    },
    submenu: {
      title: keyFeelText("settings.uses"),
      remember: false,
      items: [
        row("swipe", keyFeelText("settings.uses.swipe"), n((c) => c.get("fold.swipe"))),
        row("tap", keyFeelText("settings.uses.tap"), n((c) => c.get("fold.tap"))), // R724: P16's ⌄ test (under 5 % of folds: ⌄ goes)
        row("pick", keyFeelText("settings.uses.pick"), n((c) => c.get("pick"))),
        row("actions", keyFeelText("settings.uses.actions"), n((c) => c.actions)),
        row("since", keyFeelText("settings.taps.since"), () => u()?.state.since || "—"),
        resetRow(() => u()?.state.since ?? "", () => void session.uses().then((c) => c.reset())),
      ],
    },
  };
}

/** R722 (decisions.md "The bar on the keypad"): "Angle chip ›", the bar's counts under their own IndexedDB key `bar-uses`
 *  (their own since and Reset, apart from the results mode's): taps on the angle chip, taps that undid the one before
 *  within 3 s, since, reset. */
function barRow(session: Session): MenuItem {
  const n = (name: string) => () => String(session.useCounters["bar-uses"]?.get(name) ?? 0);
  const row = (id: string, label: string, value: () => string): MenuItem => ({ id, label, keep: true, get value() { return value(); } });
  return {
    id: "bar",
    label: keyFeelText("settings.bar"),
    get value() {
      void session.uses("bar-uses"); // (its chunk, once)
      return keyFeelText("settings.bar.value", { n: n("bar.angle.undo")(), of: n("bar.angle")() });
    },
    submenu: {
      title: keyFeelText("settings.bar"),
      remember: false,
      items: [
        row("angle", keyFeelText("settings.bar.angle"), n("bar.angle")),
        row("undo", keyFeelText("settings.bar.undo"), n("bar.angle.undo")),
        row("since", keyFeelText("settings.taps.since"), () => session.useCounters["bar-uses"]?.state.since || "—"),
        resetRow(() => session.useCounters["bar-uses"]?.state.since ?? "", () => void session.uses("bar-uses").then((c) => c.reset())),
      ],
    },
  };
}
