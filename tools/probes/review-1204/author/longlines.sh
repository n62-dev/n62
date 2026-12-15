#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Night review 2026-12-04 (ca-2, author; review 1 point 3): which source files would pass their line in the docs check's
# source-size rule (800, or their line in tools/line-baseline.yaml) if each line counted ceil(length/W) lines (W = 200 by
# default), and how many lines pass 400 characters. Same file set as tools/docs-check.mjs section 5. Shell and awk only.
#   longlines.sh <repo> [W]
set -u
R=${1:?repo}; W=${2:-200}
B="$R/tools/line-baseline.yaml"
git -C "$R" ls-files | grep -E '\.(ts|tsx|svelte|mjs|js|cjs|py|sh|cc|cpp|h|kt|java)$' | grep -vE '(^|/)(node_modules|_gen)/|^(docs|spike)/' |
while read -r f; do
  [ -f "$R/$f" ] || continue
  line=$(awk -v f="$f" -F': *' '$1 == f { split($2, a, " "); print a[1]; exit }' "$B" 2>/dev/null)
  awk -v W="$W" -v f="$f" -v line="${line:-800}" -v base="${line:+baseline}" '{l=length($0); e+=(l>W?int((l+W-1)/W):1); if(l>m)m=l; if(l>400)c++}
    END{ if (e > line && NR <= line) printf "over at W=%s: %s lines %d counted %d, its line %d%s\n", W, f, NR, e, line, (base ? " (baseline)" : "");
         if (m>400) printf "longest %d (%d lines >400): %s\n", m, c, f }' "$R/$f"
done
