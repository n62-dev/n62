// SPDX-License-Identifier: GPL-3.0-or-later
// R87: the words of Settings › Help and about. A table of its own, loaded with the Mode sheet's chunk
// (views/aboutItems.ts), so the start chunk does not carry it. English only so far.
export const enAbout = {
  "help": "Help and about",
  "tips.row": "Show tips and hints again",
  "report.row": "Report a problem",
  "report.copied": "Copied. The form opens: paste the report into it",
  "report.openBy": "Copied. Open github.com/n62-dev/n62/issues/new and paste it",
  "title": "About n62",
  "aboutTitle": "About",
  "hint": "Version, source, GPL-3.0",
  "parts": "Parts we use and their licences",
  "partsTitle": "Parts",
  "partsHint": "From THIRD_PARTY.md",
  /** R131: the desktop keys (keyboard/desktopHelp.ts builds the list from spec/keyboard.yaml `desktop:`). */
  "keys": "Desktop keys",
  "keys.hint": "A hardware keyboard's keys",
  "keys.intro": "A character types its own key: digits, letters, . , + = _ # : ;. Ctrl is Cmd and Alt is Option on a Mac; an Option key that gives a sign such as [ or @ types it. The chords are for US and UK layouts; on other layouts some type their character instead. A third entry is the key's place: the keyboard key at the same spot as on the keypad (US names), Shift with it for the Shift layer. In keys mode a typed * ( ) ^ ! % / = < > + types itself, whatever key it sits on; in Chrome and Edge on a computer a dead ^ (German, Swiss) types ^ too. The other keys:",
  "keys.user": "User key",
  "keys.shift": "Shift",
  "keys.or": "or",
  "keys.action.apps": "Apps",
  "keys.action.menu": "☰, the view's menu",
  "keys.action.mode": "Mode",
  "keys.action.switch": "Home ↔ CAS, or back from an app",
  "keys.action.symb": "Symb",
  "keys.action.plot": "Plot",
  "keys.action.num": "Num",
  "keys.action.units": "Units app",
  "keys.action.fold": "Fold or unfold the keypad (results mode)",
  /** R174, R1018: Testing. The page's paragraph is in enTrust.ts (R372); its numbers come from virtual:about's `trust`. */
  "trust.row": "Testing",
  "trust.title": "Testing",
  "trust.hint": "What the answers are checked against",
  "loading": "Loading…",
  "version": "Version",
  "licence": "Licence",
  "source": "Source code",
  /** R285: the engine this browser runs and whether n62 was tested on it (state/browser.ts). */
  "browser": "Browser",
  "engine.blink": "Blink (Chrome)",
  "engine.gecko": "Gecko (Firefox)",
  "engine.webkit": "WebKit (Safari)",
  "engine.other": "Unknown engine",
  "tested": "tested",
  "notTested": "not tested",
  "credits": "Credits",
  "credits.text": "n62 is free software under the GNU General Public License, version 3 or later, with no warranty. It stands on the work of others: the Giac computer algebra system by Bernard Parisse and its authors, with GMP, MPFR and GSL under it; MathLive by Arno Gourdol for the entry line and the result display; libqalculate by Hanna Knutsson for the names and titles of units and constants and for their numbers (unit factors, constant values and uncertainties, checked in as find/factors.yaml); JSXGraph for the plots; Svelte, Vite and Capacitor for the app; the colour scheme Solarized. Every part, its licence and its full licence text are listed under Parts we use.",
  /** R149: the credits sheet (n62, then Enter). The story is the owner's own words (2026-11-20). */
  "credits.title": "n62",
  "credits.story": "n62 stands for \"Number Six Two\": six is the first perfect number, and two is the first prime number.",
  "credits.madeWith": "Made with",
  "credits.licence": "n62 is free software under the GNU General Public License, version 3 or later, with no warranty.",
  "noText": "No licence text in the app",
  "copyright": "No copyright line given",
} as const;

export type AboutKey = keyof typeof enAbout;

export function aboutText(key: AboutKey): string {
  return enAbout[key];
}
