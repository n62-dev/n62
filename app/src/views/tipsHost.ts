// SPDX-License-Identifier: GPL-3.0-or-later
// R15c4: the first-start tips. This module and tips.css are one lazy chunk (R706: with tipMoments.ts), loaded only when a tip
// is due (state/tips.ts, decided in the start chunk) or when Settings › Help and about asks for them again. Plain DOM, not a
// Svelte component: a component would pull Svelte's runtime functions it alone uses into the start chunk.
//
// It dims the screen, rings the place name and ☰ from their boxes, and says what each opens. Any tap or key closes it
// and does nothing else; Android back closes it (openLayer). R706: the first start shows those two cards only; the other
// five come at their moment (views/tipMoments.ts), and Settings shows all seven.
import "./tips.css";
import { tipsText as tr } from "../i18n/enTips.ts";
import { openLayer } from "../input/backLayer.ts";
import { FIRST, MOMENTS, loadTipsSeen, markTipsSeen, tipDue } from "../state/tipsSeen.ts";
import { startMoments } from "./tipMoments.ts";


/** R870: the tips' words for the unit view's Help on an empty slot (units/slotHelp.ts), from this chunk: the table stays in one chunk. */
export { tipsText } from "../i18n/enTips.ts";

const PAD = 4;
const EDGE = 1; // a ring stays this far inside the screen
const SVG = "http://www.w3.org/2000/svg";
let release: (() => void) | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string, parent?: Node): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>, parent: Node): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
}

/** R706: the tips' start, at idle while a card is due (App.svelte; one import site in the start chunk): the record read, the first
 *  start's two when they are due and `quiet` says no key was pressed in this start (R266), and the other five's moments watched. */
export async function startTips(quiet: () => Promise<boolean>): Promise<void> {
  await loadTipsSeen();
  if (FIRST.some(tipDue) && (await quiet())) showTips(true);
  if (MOMENTS.some(tipDue)) startMoments();
}

/** Put the tips on the page (once at a time): the first start's two (`first`), or all seven. */
export function showTips(first = false): void {
  if (release) return;
  markTipsSeen(first ? FIRST : undefined);
  const root = el("div", "tips", undefined, document.body);
  root.dataset["testid"] = "tips";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", tr("tips.title"));

  // the dimmed screen, with a hole at each ring
  const dim = svg("svg", { class: "dim", "aria-hidden": "true" }, root);
  const mask = svg("mask", { id: "tips-dim" }, svg("defs", {}, dim));
  svg("rect", { width: "100%", height: "100%", fill: "white" }, mask);
  svg("rect", { width: "100%", height: "100%", mask: "url(#tips-dim)" }, dim);
  const cards = el("div", "cards", undefined, root);
  [tr("tips.place"), tr("tips.menu")].forEach((line, i) => {
    const p = el("p", "tip", undefined, cards);
    el("span", "n", String(i + 1), p).setAttribute("aria-hidden", "true");
    p.append(line);
  });
  // R171, R290: the handling no control shows (rows, the fold, the line), the marks and the units key (R352); no ring, no number
  // R722: the rest, a second column: below the rings when they sit low (on the bar, on the keys), inside the first when high
  const rest = el("div", "cards", undefined, root);
  if (!first) for (const key of ["tips.rows", "tips.fold", "tips.line", "tips.marks", "tips.units"] as const) el("p", "tip", tr(key), rest);
  const gotIt = el("button", "gotit", tr("tips.gotIt"), rest);
  const flow = [...rest.children];
  gotIt.type = "button";
  gotIt.dataset["testid"] = "tips-got-it";

  // the rings sit on the controls' boxes, measured now and whenever the screen changes size
  const rings: HTMLElement[] = [];
  const holes: SVGRectElement[] = [];
  const measure = (): void => {
    let bottom = 0;
    let top = innerHeight;
    (["place", "menu"] as const).forEach((id, i) => {
      const target = document.querySelector(`[data-tip="${id}"]`);
      const r = target?.getBoundingClientRect();
      if (!target || !r || r.width <= 0) return;
      // The ring is centred on what is drawn in the control (its content box), not on the control's box, which may
      // reach past the drawing (R113). It is padded by PAD and kept EDGE px inside the screen, evenly above and below.
      const range = document.createRange();
      range.selectNodeContents(target);
      const c = range.getBoundingClientRect();
      const mid = c.height > 0 ? c.top + c.height / 2 : r.top + r.height / 2;
      const half = Math.min((c.height > 0 ? c.height : r.height) / 2 + PAD, mid - EDGE);
      // padded sideways too, but never off the screen (a ring over the screen's edge would lose its border there)
      const x = Math.max(EDGE, r.left - PAD);
      const box = { x, y: mid - half, w: Math.min(innerWidth - EDGE, r.right + PAD) - x, h: 2 * half };
      let ring = rings[i];
      if (!ring) {
        ring = rings[i] = el("div", "ring", undefined, root);
        ring.dataset["testid"] = `tips-ring-${id}`;
        el("span", "n", String(i + 1), ring).setAttribute("aria-hidden", "true");
        holes[i] = svg("rect", { rx: "10", fill: "black" }, mask);
      }
      Object.assign(ring.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      for (const [k, v] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h })) holes[i]?.setAttribute(k, String(v));
      bottom = Math.max(bottom, box.y + box.h);
      top = Math.min(top, box.y);
    });
    // R722: the rings are on the bar, on the keys' top edge: the cards stand above them, the two numbered ones first and
    // then as many more as the room holds, in order, and the rest below, over the keys. When the controls sit at the screen's top (the wide layout: the bar heads the keypad's column) all the
    // cards are below, as before.
    const low = top > innerHeight / 4;
    if (low) {
      root.append(rest);
      Object.assign(cards.style, { top: "auto", bottom: `${innerHeight - top + 8}px`, maxHeight: `${Math.max(0, top - 16)}px` }); // (the numbers hang below the rings, not above)
      Object.assign(rest.style, { position: "", top: `${bottom + 14}px`, bottom: "" });
      rest.append(...flow);
      for (const card of flow) {
        cards.append(card);
        if (cards.scrollHeight > cards.clientHeight + 0.5) {
          rest.prepend(card);
          break;
        }
      }
    } else {
      rest.append(...flow);
      cards.append(rest);
      Object.assign(cards.style, { top: `${bottom + 14}px`, bottom: "", maxHeight: "" });
      Object.assign(rest.style, { position: "static", top: "", bottom: "" });
    }
  };
  // R703: a list that scrolls says so (data-more: the fade above "Got it", tips.css) until its end is in view
  const more = (list: HTMLElement): void => void list.toggleAttribute("data-more", list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  const cues = (): void => [cards, rest].forEach(more);
  for (const list of [cards, rest]) list.addEventListener("scroll", () => more(list), { passive: true });
  measure();
  cues();
  const ro = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => (measure(), cues()));
  ro?.observe(document.documentElement);

  const close = (): void => {
    if (!release) return;
    const done = release;
    release = null;
    for (const [type, f] of on) window.removeEventListener(type, f as EventListener, opts);
    ro?.disconnect();
    root.remove();
    done();
  };
  // Everything is taken here, before the app sees it: a key or a tap closes the tips and does nothing else. A click
  // closes only after a pointer went down since the tips came up (the click of the press that opened them is not ours).
  let armed = false;
  const swallow = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };
  const key = (e: KeyboardEvent): void => {
    swallow(e);
    if (e.type === "keydown") close();
  };
  const down = (e: Event): void => {
    armed = true;
    swallow(e);
  };
  const click = (e: Event): void => {
    swallow(e);
    if (armed) close();
  };
  const opts = { capture: true, passive: false } as const;
  const on: [string, (e: never) => void][] = [["keydown", key], ["keyup", key], ["keypress", key], ["pointerdown", down], ["click", click]];
  for (const [type, f] of on) window.addEventListener(type, f as EventListener, opts);
  release = openLayer(close);
}
