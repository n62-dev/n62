#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-auditin.sh (A295), sourced by pipeline.sh: a huge file (a generated map in one line) never fills an agent's prompt.
# The audit's input shows its diff section, and the worker's bundle shows the file, as one stat line; the agent may Read the file.
AUDIT_MAX_BYTES=200000  # a diff section or a named file over this many bytes,
AUDIT_MAX_LINE=10000    # or with a line over this many, is a stat line

# audit_diff_trim: a diff on stdin, written with each file's section over a cap replaced by its "diff --git" line and one "(not shown:
# <the section's lines> lines, <its bytes> bytes; ...)" line. A section ends at the next one or at a "## " or "### " header (sync_diff's;
# a line inside a diff starts with a space, +, -, \ or @). Everything else passes unchanged.
audit_diff_trim() {
  LC_ALL=C awk -v max_b="$AUDIT_MAX_BYTES" -v max_l="$AUDIT_MAX_LINE" '
    function flush(   i) {
      if (n == 0) return
      if (bytes > max_b || wide) { print sec[1]; printf "(not shown: %d lines, %d bytes; the auditor may Read the file)\n", n, bytes }
      else for (i = 1; i <= n; i++) print sec[i]
      n = 0; bytes = 0; wide = 0
    }
    /^diff --(git|cc|combined) / { flush(); sec[n = 1] = $0; bytes = length($0) + 1; next }
    /^###? / { flush() }
    n == 0 { print; next }
    { sec[++n] = $0; bytes += length($0) + 1; if (length($0) > max_l) wide = 1 }
    END { flush() }'
}

# bundle_skip <path>: succeeds when phase-1's <path> is over a cap, and then prints the bundle's one line for it.
bundle_skip() {
  local bytes lines
  bytes="$(git cat-file -s "phase-1:$1")" || return 1
  lines="$(git show "phase-1:$1" | LC_ALL=C awk -v max_b="$AUDIT_MAX_BYTES" -v max_l="$AUDIT_MAX_LINE" -v b="$bytes" '
    length($0) > max_l { wide = 1 }
    END { print NR; exit !(wide || b > max_b) }')" || return 1
  echo; echo "### $1 (not shown: $lines lines, $bytes bytes; Read it yourself)"
}
