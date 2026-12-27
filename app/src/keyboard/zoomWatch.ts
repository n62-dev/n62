// SPDX-License-Identifier: GPL-3.0-or-later
// A318 (F614): Android's font size changed with the app in front. The activity stays (the manifest's configChanges),
// MainActivity sets the WebView's text zoom and the CSS redraws by itself; what was fitted to the old zoom does not: the
// keypad refits only on a new width, the bar only on new content. Lazy (theme/lookApply.ts), off the start chunk.
import { fitLegends, textZoom } from "./fit.ts";

/** Refit on each new text zoom. Another fitted element asks for it with `data-textfit` and an `n62textzoom` listener. */
export function watchTextZoom(doc: Document = document): void {
  if (typeof ResizeObserver === "undefined") return;
  // a box as wide as its text: it follows the text zoom (a box of 1 em does not, the WebView zooms the text alone)
  const probe = doc.createElement("span");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;visibility:hidden;white-space:nowrap";
  probe.textContent = "mmmmmmmm";
  doc.body.append(probe);
  let zoom = textZoom(doc);
  new ResizeObserver(() => {
    const now = textZoom(doc);
    if (now === zoom) return;
    zoom = now;
    const pad = doc.querySelector<HTMLElement>(".pad");
    if (pad) {
      // fitLegends never resets a cut text (its scrollWidth stays the whole width)
      for (const el of pad.querySelectorAll("[data-cut]")) el.removeAttribute("data-cut");
      fitLegends(pad);
      // under a zoom it has loaded zoomFit.ts, which fits the bar too; at zoom 1 the bar takes its sizes back through it
      // (zoomFit.ts, not views/barFit.ts: that import made barFit a chunk of its own, more bytes in the start chunk)
      if (now === 1) void import("./zoomFit.ts").then((m) => m.refit(pad, now)).catch(() => {});
    }
    for (const el of doc.querySelectorAll("[data-textfit]")) el.dispatchEvent(new Event("n62textzoom"));
    // the unit view fits its chips again on a new width only (units/panel.ts, at its size budget): 1 px narrower for a frame
    const units = doc.querySelector<HTMLElement>("[data-testid='unit-view']");
    if (units) {
      units.style.marginRight = "1px";
      requestAnimationFrame(() => requestAnimationFrame(() => (units.style.marginRight = "")));
    }
  }).observe(probe);
}
