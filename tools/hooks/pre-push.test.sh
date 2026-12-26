#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A252: tools/hooks/pre-push and install.sh, by real pushes from a scratch clone to a local bare remote.
# Run by app/scripts/pre-push.test.ts (Vitest, so in `npm run gate`).
set -uo pipefail
unset N62_WEIGHT_OK GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
tools="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fails=0
fail() { echo "FAIL: $*"; fails=$((fails + 1)); }

r="$tmp/clone"; hook="$r/.git/hooks/pre-push"
git init -q --bare "$tmp/origin.git"
git init -q -b main "$r"; git -C "$r" remote add origin "$tmp/origin.git"
mkdir -p "$r/tools/hooks"
cp "$tools/repo-weight.sh" "$tools/weight-allow.txt" "$r/tools/"
cp "$tools/hooks/pre-push" "$tools/hooks/install.sh" "$r/tools/hooks/"
g() { git -C "$r" "$@"; }
save() { g add -A; g commit -qm "$1"; }
branch() { g checkout -q -b "$1" main; }
bin() { mkdir -p "$(dirname "$r/$1")"; { printf '\000'; head -c "$2" /dev/urandom; } > "$r/$1"; }
# push <args...>: sets out and rc
push() { out="$(g push origin "$@" 2>&1)"; rc=$?; }
on_remote() { git -C "$tmp/origin.git" rev-parse -q --verify "refs/heads/$1" >/dev/null; }
save base; g push -q origin main || fail "setup: the first push (no hook yet) failed"

# install: idempotent, and never over another hook
"$r/tools/hooks/install.sh" >/dev/null 2>&1 || fail "install.sh fails"
[[ -x "$hook" ]] || fail "install.sh leaves no executable $hook"
"$r/tools/hooks/install.sh" >/dev/null 2>&1 || fail "install.sh is not idempotent"
cp "$hook" "$tmp/ours"; printf '#!/bin/sh\nexit 0\n' > "$hook"
"$r/tools/hooks/install.sh" >/dev/null 2>&1 && fail "install.sh overwrites a different hook"
[[ "$(cat "$hook")" == $'#!/bin/sh\nexit 0' ]] || fail "install.sh changed a different hook"
rm "$hook"; ln -s "$tmp/nowhere" "$hook"
"$r/tools/hooks/install.sh" >/dev/null 2>&1 && fail "install.sh replaces a dangling link"
rm "$hook"; g config core.hooksPath "$tmp/elsewhere"
"$r/tools/hooks/install.sh" >/dev/null 2>&1 && fail "install.sh installs although core.hooksPath is set"
g config --unset core.hooksPath; cp "$tmp/ours" "$hook"

branch heavy; bin big.bin 6291456; save heavy
push heavy
[[ $rc -ne 0 ]] && grep -qE 'WEIGHT [0-9]+ kB over origin: refused \(N62_WEIGHT_OK="<reason>" to override\)' <<<"$out" \
  || fail "a 6 MB file is not refused (rc $rc): $out"
grep -q 'big\.bin' <<<"$out" || fail "the refused file is not named: $out"
on_remote heavy && fail "the refused branch reached the remote"

# one heavy ref among several refuses the whole push
branch text; seq 1 40000 | head -c 204800 > "$r/notes.txt"; save text
push text heavy
[[ $rc -ne 0 ]] && ! on_remote text && ! on_remote heavy || fail "a heavy ref beside a light one passes (rc $rc): $out"

push text
[[ $rc -eq 0 ]] && on_remote text || fail "a 200 kB text branch does not pass (rc $rc): $out"

N62_WEIGHT_OK=test push heavy
[[ $rc -eq 0 ]] && on_remote heavy || fail "N62_WEIGHT_OK=test does not pass (rc $rc): $out"
grep -q 'N62_WEIGHT_OK: test' <<<"$out" || fail "the override's reason is not printed: $out"

branch binary; bin docs/a.jpg 10240; save binary
push binary
[[ $rc -ne 0 ]] && grep -q 'docs/a\.jpg' <<<"$out" || fail "a binary outside the allow-list passes (rc $rc): $out"
branch logo; bin logo/a.png 10240; save logo
push logo
[[ $rc -eq 0 ]] || fail "a binary under an allow-listed path does not pass (rc $rc): $out"

# not measured is never passed; a delete adds nothing and needs no measure
g checkout -q main; branch light; echo x > "$r/x.txt"; save light
printf '#!/bin/sh\necho "repo-weight: broken" >&2\nexit 2\n' > "$r/tools/repo-weight.sh"
push light
[[ $rc -ne 0 ]] && grep -q 'not measured over origin (exit 2: repo-weight: broken): refused' <<<"$out" && ! on_remote light \
  || fail "a failing repo-weight.sh (exit 2) does not refuse (rc $rc): $out"
push --delete text
[[ $rc -eq 0 ]] && ! on_remote text || fail "a branch delete does not pass (rc $rc): $out"
rm "$r/tools/repo-weight.sh"
push light
[[ $rc -ne 0 ]] && ! on_remote light || fail "a missing repo-weight.sh does not refuse (rc $rc): $out"
# the checkout that was installed from loses the hook (an old branch): refused, not skipped
rm "$r/tools/hooks/pre-push"
push light
[[ $rc -ne 0 ]] && ! on_remote light || fail "a missing hook file does not refuse (rc $rc): $out"

[[ $fails -eq 0 ]] || { echo "pre-push.test.sh: $fails failed"; exit 1; }
echo "pre-push.test.sh: ok"
