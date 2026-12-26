// SPDX-License-Identifier: GPL-3.0-or-later
// R362 (S58 cuts 1 and 4): the shell's app-opening part, out of the start chunk. The start keeps the state every key and
// the status line read (shell.svelte.ts); this chunk loads with the first app key (AppShell.open, which also restores the
// app open at the last exit), and carries the view tabs' icons, which the status line draws only while an app is open.
// It imports the shell as a type only: a value import of a start module's class would make Rolldown cut shared modules
// out of the entry (R294).
import type { Chip } from "../input/chips.ts";
import type { AppRow } from "./appRow.ts";
import { openLayer } from "../input/backLayerFront.ts";
import { t } from "../i18n/index.ts";
import { shellText } from "../i18n/enShell.ts";
import type { AppShell } from "./shell.svelte.ts";
import { appEntry } from "./registry.ts";
import { dropLeft, takeBoxes } from "../units/kept.ts";
import type { AppHost, AppId, AppInstance, LoadedApp, MenuItem, ViewId } from "./types.ts";

export { ICONS } from "../views/icons.ts";
export { default as AppViews } from "../views/AppViews.svelte"; // R782: the bay's view icons

/** What an app reaches of the shell (exported for its test). */
export function host(s: AppShell): AppHost {
  let mine: Promise<{ visit: number; id: number } | undefined> = Promise.resolve(undefined); // R368: the row this app wrote, and in which visit
  return {
    calc: s.calc,
    kv: s.kv,
    get settings() {
      return s.settings();
    },
    get userNames() {
      return s.userNames();
    },
    setEntry: (latex: string) => {
      s.entryBase = latex;
      s.entry.set(latex);
    },
    typed: () => {
      s.prompt?.cancel(); // R89: a name being typed ends first, and the line it set aside comes back
      const line = s.editAside?.latex ?? s.entry.value; // R302: a matrix cell being typed is not the app's line
      return line === s.entryBase ? undefined : line;
    },
    copy: (text: string, notice?: string) => void s.clip?.copyRaw(text, notice),
    notice: (text: string) => s.clip?.say(text),
    toHome: (shown: string, chip: Chip) => toHome(s, shown, chip),
    paste: () => s.clip?.pasteHeld(),
    mode: () => s.openMode?.(),
    count: (e: string) => countEvent(s, e),
    ans: () => s.session?.lastChip("home"),
    slot: async (name: string, giac: string) => {
      const home = s.session;
      return home && (await import("./slotDefs.ts").then((m) => m.setSlot(home, name, giac), () => undefined)); // (offline after an update: the next edit tries again)
    },
    namesRead: () => s.session?.namesRead,
    rowPlace: () => s.session?.newId(),
    appRow: (r: AppRow, place = s.session?.newId()) => {
      // R368: one row per visit, as the unit view's: a later answer of the visit takes the row's place (while it is there);
      // in order, through the put chunk (apps/appRowPut.ts); a row entered at Home while that loads stays below it (R521f1)
      const home = s.session;
      const visit = visits;
      if (!home) return;
      if (r.kind === "readout") toPlot = true;
      mine = Promise.all([mine, import("./appRowPut.ts")]).then(
        ([was, m]) => {
          const put = m.putAppRow(home, r, was?.visit === visit ? was.id : undefined, place);
          countEvent(s, put.count); // `event:solve-row`, R368's removal test; `event:solve-row-refused` a row its check refused
          return put.id === undefined ? was : { visit, id: put.id };
        },
        () => undefined, // the chunk did not load (offline after an update): no row, the next answer tries again
      );
    },
  };
}
/** R361: an app's event that is no press, `event:<name>` in the press counts (in the counter's chunk, state/taps.svelte.ts). */
const countEvent = (s: AppShell, name: string): void => void s.session?.taps.load().then((c) => c?.event(name));
/** R368: the visits of the apps, a new one each time an app view is shown from Home (showView, its line set aside). */
let visits = 0;
/** R369: the Plot's readout row came with To Home, which leaves the app: Plot shown next is the same visit still. */
let toPlot = false;

/** Load (once) and restore an app. */
export function load(s: AppShell, id: AppId): Promise<LoadedApp> {
  const have = s.loaded[id];
  if (have) return Promise.resolve(have);
  let p = s.pending.get(id);
  if (!p) {
    p = appEntry(id)
      .load(host(s))
      .then(async (l) => {
        await l.instance.restore();
        s.loaded = { ...s.loaded, [id]: l };
        return l;
      });
    s.pending.set(id, p);
  }
  return p;
}

/** R926 (F378): the app session's back layer (input/backLayer.ts): back closes the app to Home or CAS, where it was
 *  opened from. One per session: an app-to-app switch keeps it; `shut` (AppShell.close) takes it back. */
let back: (() => void) | undefined;
export function shut(s: AppShell): void {
  const { entryBase: base, entryEdited: edited } = s;
  const { value, chips } = s.entry;
  leave(s);
  // R34: what was typed still follows to an empty Home, gone in or not (close() decides)
  if (edited) {
    s.entryBase = base;
    s.entry.set(value, chips);
  }
  back?.();
  back = undefined;
}

/** The rest of AppShell.open, which has already set the app and its loading state: load it, then show the view asked
 *  for (default: the view it was left in, else its first; before any view was shown, the one stored at the last exit,
 *  where the app has it). An app closed before this part came in opens no layer. */
export async function open(s: AppShell, id: AppId, view?: ViewId): Promise<void> {
  if (s.app === id && typeof history !== "undefined") back ??= openLayer(() => s.close()); // (no history: a unit test's shell)
  const l = await load(s, id);
  if (s.app !== id) return;
  const kept = s.leftIn ? s.leftIn[id] : s.view; // R1072: its own, not the view of the app left
  const v = view ?? (kept && l.instance.views.includes(kept) ? kept : (l.instance.views[0] as ViewId));
  showView(s, l.instance, v);
}

/** R1071: before the view or app is left (not while an app loads: the line is still the one left before, not `instance`'s). */
export function leave(s: AppShell): void {
  if (s.loading === null) s.instance?.leave?.(s.view);
}

export function switchView(s: AppShell, a: AppInstance, v: ViewId): void {
  leave(s);
  showView(s, a, v);
}

export function showView(s: AppShell, a: AppInstance, v: ViewId): void {
  if (s.homeLine) {
    setAside(s);
    if (!(toPlot && v === "plot")) visits++;
    toPlot = false;
  }
  if (s.view !== v || s.entryBase !== "" || s.entry.value !== "") {
    s.entryBase = "";
    s.entry.clear();
  }
  s.view = v;
  if (s.app !== null) (s.leftIn ??= {})[s.app] = v;
  s.save();
  a.show?.(v);
}

/** R270: leaving Home for an app view sets Home's unentered line (text and chips) aside; a name being typed (R89) ends
 *  first, so the line it set aside is the one taken. An empty line sets nothing aside (a stored one stays). */
function setAside(s: AppShell): void {
  s.homeLine = false;
  s.prompt?.cancel();
  s.asideBoxes = { boxes: takeBoxes() }; // F561: the unit boxes go aside with Units' line; the app's line starts with none
  dropLeft();
  const latex = s.entry.value;
  if (latex !== "") s.aside = { latex, chips: s.entry.chips ?? {} };
}

/** R262: Menu › To Home: Home comes back as the place keys bring it (Home's set-aside line too), and the answer goes on
 *  its line as a chip, as a tapped history result does. The explicit carry R76 allows: what the app had on its line
 *  (a value, a half-typed one too) stays with the app. */
export function toHome(s: AppShell, shown: string, chip: Chip): void {
  s.entryBase = s.entry.value; // the app's line is not carried: close() clears it
  if (s.goTo) s.goTo("home");
  else s.close();
  s.entry.insertResult?.(shown, chip);
}

/** R83: a view whose Menu has no rows of its own (or only slot rows, R261) gets one row naming the view that has them; it
 *  switches there and opens that Menu on its first row. Nothing when the view has rows, or no view has. */
export function pointer(s: AppShell): MenuItem[] {
  const a = s.instance;
  if (s.app === null || !a?.menu) return [];
  for (const v of a.views) {
    const rows = v === s.view ? [] : a.menu(v);
    if (rows.length === 0) continue;
    const [x, y] = rows;
    const low = (w: string): string => (/^\p{Lu}\p{Ll}/u.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w);
    const labels = `${x?.label ?? ""}${y ? `, ${low(y.label)}` : ""}`;
    return [
      {
        id: `in-${v}`,
        opens: true, // R878: it switches view and opens that Menu: › and no …
        label: shellText("menu.inView", { labels, view: t(`view.${v}`) }),
        run: () => void s.setView(v).then(() => s.toggleMenu({ at: x?.id })),
      },
    ];
  }
  return [];
}
