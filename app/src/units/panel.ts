// SPDX-License-Identifier: GPL-3.0-or-later
// R24c: the unit view's panel in the entry line's place (docs/04 4.3): the read-only formula with its slots (the
// field, made by units/open.ts), a refusal or the result as Calc.units() returns it (R62: the value line, σ, the note and
// the alternatives row, units/result.ts), and last one row: the reading of the active slot in words, then → Check (R349:
// the end slot on and off; R790: directly above the keys, so what is above it never moves it; R852: the reading beside it;
// R853: ← and → before it step one slot). R797: a hold on the formula, the reading, a message or the result copies (`copy`).
// Plain DOM over the view's state (a change calls `draw`).
// Loaded with the unit view.
import "./panel.css";
import { longpress } from "../apps/longpress.ts";
import { unitText, type UnitMessageKey } from "../i18n/enUnits.ts";
import type { UnitShown } from "./result.ts";
import type { FormulaShown } from "./formulaShown.ts";
import type { Alternative } from "./alternatives.ts";
import { mathlive } from "../render/mathlive.svelte.ts";
import { unitRuns } from "./symbol.ts";
import type { UnitView } from "./view.ts";
import type { MarkStyle } from "../state/session.svelte.ts";

function el(tag: string, cls: string, testid?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (testid) e.dataset["testid"] = testid;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** `b` runs `run` on a tap. R159: the pick is made when the finger lifts on the button it went down on (as the keypad's
 *  keys are), not on the click the browser makes from it: under load Chromium now and then gave a chip or More…
 *  pointerdown, touchstart, pointerup and touchend and no click, and the tap was lost. A click that follows a pointer
 *  (detail > 0) is that same press; one without (a keyboard or a screen reader activating the button) picks itself.
 *  R159f2: `picked` is set only where pointerup picked. A touch that lands just beside the button (a finger's radius) is
 *  not on it at pointerup, so nothing is picked and the browser's click, which lands on the button, picks instead. */
function tapped(b: HTMLElement, run: () => void): HTMLElement {
  b.tabIndex = -1;
  let down = false;
  let picked = false;
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault(); // the view keeps the focus (hardware keys)
    down = e.isPrimary && e.button === 0;
    picked = false;
  });
  b.addEventListener("pointercancel", () => (down = false));
  b.addEventListener("pointerup", (e) => {
    const was = down;
    down = false;
    if (!was || e.button !== 0) return;
    const at = document.elementFromPoint(e.clientX, e.clientY); // (a touch is captured by its first target: the finger may have left it)
    if (at === b || b.contains(at)) {
      picked = true;
      run();
    }
  });
  // R159f1: the click the browser still makes after the pick would land on what the pick opened (a tap on More… sent its
  // click to the Find sheet just drawn); a cancelled touchend makes no click. Only after a pick: a near miss keeps its click.
  b.addEventListener("touchend", (e) => {
    if (picked && e.cancelable) e.preventDefault();
    picked = false;
  });
  b.addEventListener("click", (e) => {
    const again = picked;
    picked = false;
    if (e.detail === 0 || !again) run();
  });
  return b;
}

/** R797: what a hold in the panel asks to copy: the active slot's unit (the reading), the slot whose box is at the point
 *  (the formula), a message's text, or the result's Home row. */
export type PanelCopy = { on: "reading" } | { on: "slot"; x: number; y: number } | { on: "message"; text: string } | { on: "result" };

/** R797: a hold (apps/longpress.ts, 500 ms) on `node` asks `copy` for `what` at the point it went down; a hold begun on a
 *  button (Store ▶) copies nothing, since the button acts on its own lift. */
function held(node: HTMLElement, copy: ((w: PanelCopy) => void) | undefined, what: (x: number, y: number) => PanelCopy): HTMLElement {
  if (!copy) return node;
  let x = 0;
  let y = 0;
  let onButton = false;
  node.addEventListener("pointerdown", (e) => {
    x = e.clientX;
    y = e.clientY;
    onButton = e.target instanceof Element && e.target.closest("button") !== null;
  }); // (before longpress's own listener: it reads these when its timer fires)
  longpress(node, () => {
    if (!onButton) copy(what(x, y));
  });
  return node;
}

/** The value line, σ's lines, the note and the alternatives row of a result (`docs/mockups/unit-result.html` at `b1c44ee4`). */
function resultRows(s: UnitShown, v: UnitView, fit: (row: HTMLElement) => void, store?: () => void, copy?: (w: PanelCopy) => void): HTMLElement[] {
  const r = held(el("div", "result", "unit-result"), copy, () => ({ on: "result" }));
  r.dataset["text"] = s.display;
  r.dataset["unit"] = s.unit;
  const mark = el("span", "mark", "unit-mark", s.markText);
  mark.dataset["mark"] = s.mark;
  // σ's ⚠ after the value, before ± σ; with no σ after the value
  const value = el("span", "value", "", s.sigma?.head ?? s.text);
  if (s.warn) value.append(el("span", "warn", "unit-warn", "⚠"));
  if (s.sigma) value.append(s.sigma.tail);
  r.append(mark, value);
  if (s.unit) {
    // R583: the unit as its symbol (ton, gal with US lowered), never qalc's id (s_ton, gal_US)
    const u = el("span", "unit", "unit-unit");
    u.append(...unitRuns(s.unit).map((x) => (x.sub ? el("sub", "", "", x.t) : x.t)));
    r.append(u);
  }
  if (s.dim) r.append(el("span", "dim", "unit-dim", s.dim));
  // R353: Store ▶ beside the result (the key's job: the result's chip into "Store in")
  if (store) r.append(tapped(el("button", "store", "unit-store", unitText("units.store.button")), store));
  const out = [r];
  if (s.sub) {
    // R883: the value in the text colour (`.val`), its digits past σ in R40's muted span inside it, as Home's row draws
    // them; the rest of the line (· σ …) muted
    const t = s.sub, [a, b, c, d] = s.subCut ?? [0, 0, 0, 0];
    const sub = el("div", "sub", "unit-sub"), val = el("span", "val", "", t.slice(a, b));
    if (c > b) val.append(el("span", "unc", "", t.slice(b, c)), t.slice(c, d));
    sub.append(t.slice(0, a), val, t.slice(d));
    out.push(sub);
  }
  if (s.why) out.push(el("div", "why", "unit-why", s.why));
  if (s.note) out.push(el("div", "note", "unit-note", s.note));
  if (s.names) out.push(el("div", "note", "unit-names", s.names));
  if (s.dimension !== "") out.push(altsRow(s.alts, v, fit));
  return out;
}

/** The alternatives row: a chip per unit, then "More…" (R62). */
function altsRow(alts: readonly Alternative[], v: UnitView, fit: (row: HTMLElement) => void): HTMLElement {
  const row = el("div", "alts", "unit-alts");
  row.setAttribute("role", "toolbar");
  row.setAttribute("aria-label", unitText("units.result.alts"));
  const chip = (text: string, i: number, testid: string, cls: string): HTMLElement => {
    const b = el("button", `alt ${cls}`, testid, text);
    b.dataset["i"] = `${i}`;
    return tapped(b, () => void v.pick(i));
  };
  alts.forEach((a, i) => row.append(chip(a.text, i, "unit-alt", "")));
  const more = chip(unitText("units.result.more"), alts.length, "unit-more", "more");
  more.setAttribute("aria-label", unitText("units.result.moreLabel"));
  row.append(more);
  queueMicrotask(() => fit(row));
  return row;
}

/** R347: a formula result: its mark, the formula drawn as Home draws Giac's text (its text until MathLive is in), the unit
 *  set apart and the dimension, then its key line ("m in g, v in km/h"), the notes and the row of other units. No Store ▶:
 *  a formula has no value. */
function formulaRows(s: FormulaShown, v: UnitView, fit: (row: HTMLElement) => void, copy?: (w: PanelCopy) => void): HTMLElement[] {
  const r = held(el("div", "result formula", "unit-result"), copy, () => ({ on: "result" }));
  r.dataset["text"] = s.text;
  r.dataset["unit"] = s.unit;
  r.dataset["kind"] = "formula";
  const mark = el("span", "mark", "unit-mark", s.markText);
  mark.dataset["mark"] = s.mark;
  const value = el("span", "value", "unit-formula");
  value.dataset["latex"] = s.latex;
  const lib = mathlive.mod;
  let drawn: string | undefined;
  try {
    drawn = lib?.convertLatexToMarkup(s.latex, mathlive.options?.(lib));
  } catch {
    drawn = undefined; // (its text instead)
  }
  if (drawn) value.innerHTML = drawn;
  else value.textContent = s.text;
  r.append(mark, value);
  if (s.unit) {
    const u = el("span", "unit", "unit-unit");
    u.append(...unitRuns(s.unit).map((x) => (x.sub ? el("sub", "", "", x.t) : x.t)));
    r.append(u);
  }
  if (s.dim) r.append(el("span", "dim", "unit-dim", s.dim));
  const out = [r];
  if (s.key) out.push(el("div", "note key", "unit-key", s.key));
  for (const n of s.notes) out.push(el("div", "note", "unit-free", n));
  if (s.note) out.push(el("div", "note", "unit-note", s.note));
  if (s.names) out.push(el("div", "note", "unit-names", s.names));
  if (s.dimension !== "") out.push(altsRow(s.alts, v, fit));
  return out;
}

/** R353: what the panel's Store ▶ button runs, and the reason a press of it (or of the key) was refused, shown under
 *  the result or the message while they stand. */
export interface PanelStore {
  run(): void;
  said(): string | undefined;
}

export interface Panel {
  /** The panel (it holds the focus: tabindex -1, nothing editable in it). */
  readonly element: HTMLElement;
  /** Where the field goes. */
  readonly formula: HTMLElement;
  /** Draw the view's state again. */
  draw(): void;
}

/** The panel for `view`, not yet on the page. `marks` (R124): Settings › Numbers › Marks, which panel.css follows. `copy`
 *  (R797): what a hold asks for, run by units/open.ts. */
export function makePanel(view: () => UnitView | undefined, marks: () => MarkStyle = () => "reason", store?: PanelStore, copy?: (w: PanelCopy) => void): Panel {
  const element = el("div", "unitview", "unit-view");
  element.tabIndex = -1;
  const formula = held(el("div", "formula"), copy, (x, y) => ({ on: "slot", x, y }));
  // R349: → Check puts the end slot on (active, empty), ✕ Check takes it off; hidden where it cannot go (no number slot)
  const check = tapped(el("button", "check", "unit-check"), () => view()?.setChecking(!view()?.checking));
  // R853: ← and → step one whole slot, as a tap on it (R801); dim and dead at the ends (the focus comes back to the view
  // as after any tap, units/open.ts)
  const step = (by: -1 | 1, testid: string, face: UnitMessageKey, label: UnitMessageKey): HTMLElement => {
    const b = tapped(el("button", "step", testid, unitText(face)), () => view()?.step(by));
    b.setAttribute("aria-label", unitText(label));
    return b;
  };
  const prev = step(-1, "unit-prev", "units.step.prev", "units.step.prevLabel");
  const next = step(1, "unit-next", "units.step.next", "units.step.nextLabel");
  const reading = held(el("div", "reading", "unit-reading"), copy, () => ({ on: "reading" }));
  const below = el("div", "below");
  const said = el("div", "said", "unit-store-note");
  said.setAttribute("role", "alert");
  said.hidden = true;
  // R790: the panel grows upward from the keys, so → Check last keeps one height whatever the reading, message or result hold;
  // R852: the reading beside it in that row (it wraps upward), and no height for what is not shown
  const last = el("div", "last");
  last.append(reading, prev, next, check);
  element.append(formula, below, said, last);
  /** Hide the chips that do not fit beside "More…" (at least as many as the view can use) and tell the view how many fit. */
  const fitRow = (row: HTMLElement): void => {
    const v = view();
    const chips = [...row.querySelectorAll<HTMLElement>(".alt:not(.more)")];
    const more = row.querySelector<HTMLElement>(".more");
    if (!v || !more) return;
    let n = chips.length;
    if (row.isConnected && row.clientWidth > 0) {
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      let used = more.offsetWidth;
      n = 0;
      for (const c of chips) {
        if (used + gap + c.offsetWidth > row.clientWidth) break;
        used += gap + c.offsetWidth;
        n++;
      }
      v.fit = n;
    }
    chips.forEach((c, i) => {
      c.hidden = i >= n;
      c.toggleAttribute("data-focus", v.row === i);
    });
    more.toggleAttribute("data-focus", v.row === n);
    row.dataset["fit"] = `${n}`;
  };
  /** The state `below` was built from: a draw with the same state (▼, ▲, a new width) keeps its elements and refits the
   *  row, since a chip replaced under a finger drops its tap (G153 fix round 1: a tap on the knot chip did nothing). */
  let built: UnitView["shown"] | undefined;
  const draw = (): void => {
    const v = view();
    if (!v) return;
    element.dataset["slot"] = v.activeId;
    element.dataset["marks"] = marks();
    check.hidden = !v.canCheck;
    check.textContent = unitText(v.checking ? "units.check.off" : "units.check.on");
    check.setAttribute("aria-label", unitText(v.checking ? "units.check.offLabel" : "units.check.onLabel"));
    check.setAttribute("aria-pressed", `${v.checking}`);
    prev.setAttribute("aria-disabled", `${v.active === 0}`);
    next.setAttribute("aria-disabled", `${v.active === v.ids.length - 1}`);
    reading.replaceChildren(...v.reading.parts.flatMap((p, i) => [...(i ? [" "] : []), el("span", p.marked ? "rare" : "", undefined, p.text)])); // (R852: a flex box draws no " ": panel.css's gap)
    const why = store?.said();
    said.hidden = why === undefined;
    said.textContent = why ?? "";
    const s = v.shown;
    if (s === built) {
      const row = below.querySelector<HTMLElement>(".alts");
      if (row) fitRow(row);
      return;
    }
    built = s;
    const out: HTMLElement[] = [];
    if (s.kind === "message") {
      const m = held(el("div", "message", "unit-message", s.text), copy, () => ({ on: "message", text: s.text }));
      m.setAttribute("role", "alert");
      out.push(m);
    } else if (s.kind === "working") out.push(el("div", "working", "unit-working", unitText("units.view.working")));
    else if (s.kind === "result") out.push(...resultRows(s, v, fitRow, store?.run, copy));
    else if (s.kind === "formula") out.push(...formulaRows(s, v, fitRow, copy));
    below.replaceChildren(...out);
  };
  // a new width changes how many chips fit (the first callback is the size at the start: the draws measure it themselves)
  let width = -1;
  if (typeof ResizeObserver !== "undefined")
    new ResizeObserver(() => {
      const was = width;
      width = element.clientWidth;
      if (was >= 0 && width !== was) draw();
    }).observe(element);
  return { element, formula, draw };
}
