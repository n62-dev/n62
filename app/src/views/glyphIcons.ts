// SPDX-License-Identifier: GPL-3.0-or-later
/** The two drawn place glyphs, in currentColor: Home's house (R856; owner, 2026-11-22) and Units' small ruler (R1040; owner,
 *  2026-12-15), on the bar (views/StatusLine.svelte) and in the Apps sheet's rows (views/Sheet.svelte; the house is also a sheet's
 *  title icon). Our own markup, never user text. */
const PATHS = {
  home: "M2.5 7.6 8 3l5.5 4.6M4.2 6.4V13h2.9V9.6h1.8V13h2.9V6.4",
  units: "M1 11 11 1l4 4L5 15zm2.5-2.5 2 2m.5-4.5 2.5 2.5m0-5 2 2",
};

/** The markup of an icon (apps/types.ts Glyph): every site draws through this, so none draws the house for Units. */
export const glyphIcon = (name: keyof typeof PATHS): string =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
