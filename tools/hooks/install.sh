#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# tools/hooks/install.sh (A252): puts the pre-push hook into the common hooks dir of the clone this script is in, so it covers every
# worktree. The hook is a two-line forwarder to this checkout's tools/hooks/pre-push, not a symlink: git skips a dangling link
# without a word, the forwarder refuses the push. Idempotent; a different hook is never overwritten.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
target="$here/pre-push"
common="$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)"
hook="$common/hooks/pre-push"
fail() { echo "install: $*" >&2; exit 1; }
! git -C "$here" config --get core.hooksPath >/dev/null || fail "core.hooksPath is set, so git ignores $common/hooks: not installed"
[[ -x "$target" ]] || fail "$target is missing or not executable"
[[ "$target" != *\'* ]] || fail "the path holds a quote: $target"
want="#!/bin/sh
# N62 pre-push (A252), installed by tools/hooks/install.sh
[ -x '$target' ] || { echo 'pre-push: $target is missing (that checkout lacks tools/hooks/): push refused' >&2; exit 1; }
exec '$target' \"\$@\""
if [[ -e "$hook" || -L "$hook" ]]; then
  [[ -f "$hook" && ! -L "$hook" && "$(cat "$hook")" == "$want" ]] || fail "$hook is a different hook: not overwritten"
  chmod +x "$hook"
  echo "install: already installed: $hook"
  exit 0
fi
mkdir -p "$common/hooks"
printf '%s\n' "$want" > "$hook"
chmod +x "$hook"
echo "install: $hook runs $target"
