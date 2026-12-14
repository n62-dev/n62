// SPDX-License-Identifier: GPL-3.0-or-later
// A history input or result (docs/05 3.5) is a sideways scroller only when it is wider than its room: this action sets
// `data-scroll` on the node then, and `data-cut` to "start", "end" or "both" while content lies past that edge (the
// component's CSS scrolls and fades by them). Without `data-scroll` nothing clips it, so a formula's tall parts and a
// glyph's overhang of a px or two draw no bar and no fade. The node is measured when its size changes (ResizeObserver:
// after layout) and when it scrolls; a scroller's ink gets its room from the gesture chunk (rowInk.ts).
import { inkRoom } from "./rowGestures.ts";

/** Which edges of a box hide content: `scrollLeft` from the start edge, a pixel of rounding allowed. */
export function cutEdges(scrollLeft: number, clientWidth: number, scrollWidth: number): "start" | "end" | "both" | undefined {
  const start = Math.abs(scrollLeft) > 1;
  const end = Math.abs(scrollLeft) + clientWidth < scrollWidth - 1;
  return start && end ? "both" : start ? "start" : end ? "end" : undefined;
}

/** How far past its room a line may reach and still not scroll (px): MathLive's empty 2 px spacer beside a tall
 *  delimiter, and rounding. It lies in the row's side padding, so nothing is cut. */
const SLACK = 3;

/** The width the node may take: its row's content width, less what the ✕ takes of it (History.svelte's `.rowx + .in`). */
function room(node: HTMLElement): number {
  const row = node.parentElement!;
  const pad = parseFloat(getComputedStyle(row).paddingRight); // (both sides the same; the ✕ lies over the right one)
  const x = node.previousElementSibling;
  return row.clientWidth - pad - (x?.matches(".rowx") ? (x as HTMLElement).offsetWidth : pad);
}

/** `what` is anything that changes with the content (the text drawn): a change measures the node again. */
export function edgeFade(node: HTMLElement, what?: unknown): { update: (what?: unknown) => void; destroy: () => void } {
  void what;
  const fade = (): void => {
    const cut = node.dataset["scroll"] === undefined ? undefined : cutEdges(node.scrollLeft, node.clientWidth, node.scrollWidth);
    if (cut === undefined) delete node.dataset["cut"];
    else if (node.dataset["cut"] !== cut) node.dataset["cut"] = cut;
  };
  const measure = (): void => {
    const wide = node.scrollWidth > room(node) + SLACK;
    // a scrollbar and the ink's room grow the row: a history that is at its bottom now is put back there (rowInk.ts)
    const list = node.parentElement!.parentElement!;
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 2;
    node.toggleAttribute("data-scroll", wide);
    fade();
    if (wide) inkRoom(node, atEnd ? list : null);
  };
  node.addEventListener("scroll", fade, { passive: true });
  const ro = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
  // the content may grow inside a box of the same size (MathLive's markup arrives after the row): watch the children too.
  // Observing again after a disconnect gives a first notification after the next layout, so a change is measured once.
  const watch = (): void => {
    if (!ro) return;
    ro.disconnect();
    ro.observe(node);
    for (const child of node.children) ro.observe(child);
  };
  watch();
  return {
    // a change of `what` (a row turns done) is measured at once, so the row's first layout is its last (docs/03 rule 8);
    // a mount is left to the observer: a page of rows would each force a layout
    update: () => {
      measure();
      watch();
    },
    destroy: () => {
      node.removeEventListener("scroll", fade);
      ro?.disconnect();
    },
  };
}
