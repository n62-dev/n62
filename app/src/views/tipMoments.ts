// SPDX-License-Identifier: GPL-3.0-or-later
// R706: the five tips that come at their moment (docs/05 3.4 "Help and about"), in the tips' chunk (views/tipsHost.ts startTips
// starts it once the record says one is due, state/tipsSeen.ts). Plain DOM, as views/tipsHost.ts. It watches the screen, not
// the app's state, so no code of it is in the start chunk:
//   rows   the first finished row (a row that came after an Enter): its card under it;
//   marks  the first finished ≈ or ⚠ row;
//   fold   a finished row when the history holds three or more (the third Enter of a fresh profile);
//   line   the first time the line runs past its field (after a key);
//   units  the first unit view (Shift + Units, or a unit picked in Find); a view that opens with R1011's units.first card
//          up or on its way brings none, the note comes at the next one (R1011f1).
// One row brings one note, in that order (rows, marks, fold); one not shown stays due for a later row. The note is one card's
// words in the history's note row style (R98), its last row, under the newest; no dim, no overlay. It takes no press (a key
// or a tap under it does its job) and goes at the first key once it has been up for READ_MS, or at the next finished row.
// Each card is stored as seen when it shows (state/tips.ts) and never comes again. None shows over the first start's tips,
// a hint (views/hintHost.ts) or a sheet: it waits for its next moment.
import "./tipMoments.css";
import { tipsText } from "../i18n/enTips.ts";
import { hintDue } from "../state/hints.ts";
import { MOMENTS, markTipsSeen, tipDue, type TipId } from "../state/tipsSeen.ts";

/** A key sooner than this after a note came leaves it up (it is read); test/tipsinplace.spec.ts reads the same number. */
export const READ_MS = 3000;
/** The fold card comes at a finished row when the history holds this many. */
const FOLD_ROWS = 3;
/** The line's width is checked this long after a key, once the key has gone in. */
const AFTER_KEY_MS = 150;

let started = false;
let up: { el: HTMLElement; at: number; ro: ResizeObserver | undefined } | null = null;
/** An Enter since the last row was seen: the next finished row is the user's, not one the history read back. */
let armed = false;
let lastRow: Element | undefined;
let observer: MutationObserver | undefined;
/** R1011f1: this unit view had the units.first card: its note waits for the next. */
let held = false;
const opts = { capture: true, passive: true } as const;

const history = (): HTMLElement | null => document.querySelector<HTMLElement>("section.history");

function show(id: TipId): void {
  const h = history();
  if (up || !h || document.querySelector('.tips, .hint, [role="menu"]')) return; // (it waits for its next moment)
  const el = document.createElement("p");
  el.className = "tipnote";
  el.setAttribute("role", "status");
  Object.assign(el.dataset, { testid: "tip-note", tip: id });
  el.textContent = tipsText(`tips.${id}`);
  h.append(el); // after the rows and the Undo note: Svelte inserts its rows before its own anchors, so it stays the last
  // in view, and kept there while the history's room changes (the unit view takes most of it on a small screen)
  const bottom = (): void => void (h.scrollTop = h.scrollHeight);
  bottom();
  const ro = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(bottom);
  ro?.observe(h);
  up = { el, at: performance.now(), ro };
  markTipsSeen([id]);
}

function hide(): void {
  up?.el.remove();
  up?.ro?.disconnect();
  up = null;
  if (MOMENTS.every((id) => !tipDue(id))) stop(); // the last one has been read
}

function stop(): void {
  observer?.disconnect();
  removeEventListener("pointerdown", pressed, opts);
  removeEventListener("keydown", pressed, opts);
}

/** The line runs past its field: MathLive's content box scrolls. */
function lineOver(): boolean {
  const content = document.querySelector(".entry .field math-field")?.shadowRoot?.querySelector<HTMLElement>(".ML__content");
  return !!content && content.scrollWidth > content.clientWidth + 1;
}

function pressed(e: Event): void {
  const key = e instanceof KeyboardEvent ? e.key : (e.target as Element | null)?.closest?.<HTMLElement>("[data-key]")?.dataset["key"];
  if (key === undefined) return; // a tap that is not a key
  if (key === "enter" || key === "Enter") armed = true;
  if (up && performance.now() - up.at >= READ_MS) hide();
  setTimeout(() => tipDue("line") && lineOver() && show("line"), AFTER_KEY_MS);
}

/** Something on the screen changed: a row finished, the unit view opened. */
function look(): void {
  if (up && !up.el.isConnected) hide(); // the history went (an app opened): the note with it
  const rows = history()?.querySelectorAll<HTMLElement>("article.item[data-status]");
  const last = rows?.[rows.length - 1];
  if (last && last !== lastRow) {
    if (!armed) lastRow = last; // rows read back, a row deleted: not the user's new row
    else if (last.dataset["status"] !== "pending") {
      armed = false;
      lastRow = last;
      if (up) hide(); // a new row: the note under the last one goes
      const marked = last.querySelector('[data-testid="mark"][data-mark="≈"], [data-testid="mark"][data-mark="⚠"]') !== null;
      const next = tipDue("rows") ? "rows" : tipDue("marks") && marked ? "marks" : tipDue("fold") && rows!.length >= FOLD_ROWS ? "fold" : undefined;
      if (next) show(next);
    }
  }
  if (!document.querySelector('[data-testid="unit-field"]')) held = false;
  // due: the card's chunk is still on its way (hintHost.ts marks it seen as it draws it)
  else if (hintDue("units.first", true) || document.querySelector('.hint[data-hint="units.first"]')) held = true;
  else if (!held && tipDue("units")) show("units");
}

/** Start watching for the moments (once; tipsHost.ts startTips, once the record is read). */
export function startMoments(): void {
  const screen = document.querySelector(".screen");
  if (started || !screen) return;
  started = true;
  observer = new MutationObserver(look);
  observer.observe(screen, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-status"] });
  addEventListener("pointerdown", pressed, opts);
  addEventListener("keydown", pressed, opts);
  look();
}
