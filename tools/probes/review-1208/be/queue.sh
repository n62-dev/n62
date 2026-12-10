#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt: run the named batches one at a time; each node call is guarded in run.sh (exit 3 = held: wait 5 s, retry the batch).
P=$(dirname "$(readlink -f "$0")")
for b in "$@"; do
  while :; do "$P/$b.sh" > "$P/$b.out" 2>&1; rc=$?; grep -q 'host-cpu held: not run' "$P/$b.out" || break; sleep 5; done
  echo "# exit $rc $(date +%T)" >> "$P/$b.out"
done
