// SPDX-License-Identifier: GPL-3.0-or-later
// R1032: a history line that scrolls sideways clips above and below (overflow-y hidden), and a formula's ink (text, svg
// and rule boxes) reaches past its line box, so the line gets that overhang as padding (History.svelte reads --ink-up and
// --ink-down), and takes back up to the row's own padding of it by a negative margin. In the gesture chunk, not the start
// chunk.

/** Set the room of `node`'s ink from where it is drawn now. `end`: the history, when it was at its bottom before the row
 *  grew (by the scrollbar or by this room), to be scrolled there again. */
export function inkRoom(node: HTMLElement, end: Element | null): void {
  const style = getComputedStyle(node);
  const top = node.getBoundingClientRect().top + parseFloat(style.paddingTop);
  const bottom = top + node.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  let up = 0;
  let down = 0;
  const add = (r: DOMRect): void => {
    if (r.width === 0 || r.height === 0) return;
    up = Math.max(up, top - r.top);
    down = Math.max(down, r.bottom - bottom);
  };
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.textContent?.replace(/[\s\u200b]/g, "")) continue; // (MathLive's struts hold a zero-width space: no ink)
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) add(r);
  }
  for (const e of node.querySelectorAll("*")) {
    if (e instanceof SVGSVGElement) add(e.getBoundingClientRect());
    else {
      const s = getComputedStyle(e);
      if (parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0) add(e.getBoundingClientRect());
    }
  }
  node.style.setProperty("--ink-up", `${Math.ceil(up)}px`);
  node.style.setProperty("--ink-down", `${Math.ceil(down)}px`);
  // a desktop's classic scrollbar lies below the padding: pulling the next line up by it would put the bar over that line
  node.toggleAttribute("data-bar", node.offsetHeight > node.clientHeight);
  if (end) end.scrollTop = end.scrollHeight;
}
