#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt: then.sh <first> <next…>: once batch <first> has its exit line, queue the next batches (its own command line
# names no queue script, so the other waiters' pgrep does not see it).
P=$(dirname "$(readlink -f "$0")")
first=$1; shift
until grep -q '^# exit' "$P/$first.out" 2>/dev/null; do sleep 4; done
exec "$P/queue.sh" "$@"
