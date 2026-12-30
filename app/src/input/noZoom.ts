// SPDX-License-Identifier: GPL-3.0-or-later
// R1116: iOS ignores the viewport's user-scalable=no, and a two-finger pinch there lifted the page and left controls
// drawn clipped and taking no taps (seen in deck-atlas on an iPhone). WebKit's gesture events are cancelled, and a
// touchmove whose `scale` is not 1; one finger's touchmove has scale 1, so lists still scroll. The plot's own pinch
// takes pointer events, which a cancelled touchmove leaves alone. The double-tap zoom is style.css's touch-action.
// main.ts loads this only where `ongesturestart` exists: a listener that may cancel would make Chromium wait on the
// page before every scroll.

export function noZoom(doc: Document): void {
  const stop = (e: Event): void => void (e.cancelable && e.preventDefault());
  const opts = { capture: true, passive: false };
  doc.addEventListener("gesturestart", stop, opts);
  doc.addEventListener("gesturechange", stop, opts);
  doc.addEventListener("touchmove", (e) => ((e as TouchEvent & { scale?: number }).scale ?? 1) !== 1 && stop(e), opts);
}
