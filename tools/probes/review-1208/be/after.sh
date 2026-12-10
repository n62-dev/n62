#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt: wait until no other queue.sh of this hunt and no chain runs, then queue the named batches.
P=$(dirname "$(readlink -f "$0")")
while pgrep -f '[p]robes/be/queue[.]sh' >/dev/null || pgrep -f '[w]hile kill -0 3624818' >/dev/null; do sleep 3; done
exec "$P/queue.sh" "$@"
