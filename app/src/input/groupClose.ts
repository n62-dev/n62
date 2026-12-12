// SPDX-License-Identifier: GPL-3.0-or-later
// R1000: the one scanner for the end of a LaTeX group (tokenize.ts, entry/cursorFn.ts and unitFormula.ts each had one,
// with their own answers). Braces count in either kind, so a "]" inside them ends no "[" group.

/**
 * The index of the bracket that closes the group opening at `i`, or -1: no group of kind `open` opens there, or it does
 * not close (for "[": nor before the braces it stands in do). Escaped brackets are skipped.
 */
export function groupClose(s: string, i: number, open: "{" | "[" = "{"): number {
  if (s[i] !== open) return -1;
  let braces = 0;
  let squares = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") j++;
    else if (c === "{") braces++;
    else if (c === "}") {
      braces--;
      if (braces === 0 && open === "{") return j;
      if (braces < 0) return -1;
    } else if (open === "[" && braces === 0) {
      if (c === "[") squares++;
      else if (c === "]" && --squares === 0) return j;
    }
  }
  return -1;
}
