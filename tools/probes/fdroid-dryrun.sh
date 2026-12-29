#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A324: fdroid/dev.n62.calc.yml through fdroiddata's CI jobs for this one app, in the CI's build image
# (registry.gitlab.com/fdroid/fdroidserver:buildserver-trixie), rootless podman, 4 CPUs and 16 GB as the CI's
# saas-linux-medium-amd64 runner. Each job's before_script and script are read from a fresh clone of fdroiddata's
# .gitlab-ci.yml, not copied here. Nothing is sent anywhere, no key of ours and no folder of the host goes into the container.
#
#   tools/probes/fdroid-dryrun.sh start meta|build   a new scratch checkout and container (paused); meta: every job before
#                                                    `fdroid build`; build: `fdroid build`, then `check apk`
#   tools/probes/fdroid-dryrun.sh step <job>         one slice (`build`: under host-cpu, the container paused between
#                                                    slices; the other jobs are light and take no lock); exit 75 = not finished, call again
#   tools/probes/fdroid-dryrun.sh run <job>          slices until the job ends; exit = the job's
#       jobs (container): env readmeta rewritemeta redirect lint tools checkupdates tagged schema source (meta); build apk (build)
#   tools/probes/fdroid-dryrun.sh report             results and active minutes
#   tools/probes/fdroid-dryrun.sh clean              remove both containers and what the probe wrote in the work folder
# The recipe's `commit:` becomes a full hash (the CI template wants one): COMMIT, default origin's phase-1. LOCAL_REF=<ref>
# tries a commit that is not on GitHub (a fix): the container fetches the repo's URL from a bare copy of this checkout.
# Env: N62_DRYRUN_DIR (default ${TMPDIR:-/tmp}/n62-fdroid-dryrun; logs/ and out/ there), DRYRUN_SLICE (seconds a slice waits, 500),
# N62_SLICE_WAIT (devlock: how long a slice waits for host-cpu).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
SELF="$HERE/$(basename "${BASH_SOURCE[0]}")"
WORK="${N62_DRYRUN_DIR:-${TMPDIR:-/tmp}/n62-fdroid-dryrun}"
IMAGE="registry.gitlab.com/fdroid/fdroidserver:buildserver-trixie"
APPID="dev.n62.calc"
CE="${CONTAINER_ENGINE:-podman}"
SLICE="${DRYRUN_SLICE:-500}"
PD=/builds/fdroid/fdroiddata   # CI_PROJECT_DIR

die() { echo "fdroid-dryrun: $*" >&2; exit 1; }
group_of() { case "$1" in build|apk) echo build ;; *) echo meta ;; esac; }
cname() { echo "n62-fdroid-dryrun-$1"; }

# The job scripts, written into the container. $1 = out folder.
write_jobs() {
  local d="$1"; mkdir -p "$d"
  # ci <job>: the job's variables, before_script and script from .gitlab-ci.yml as one bash script, as the runner does it
  cat > "$d/ci.py" <<'EOF'
import shlex, sys, yaml
ci = yaml.safe_load(open(sys.argv[1]))
job = ci[sys.argv[2]]
def flat(x):
    for i in x or []:
        if isinstance(i, list): yield from flat(i)
        else: yield i
print("set -eo pipefail")
for src in (ci.get("variables", {}), {} if isinstance(job, list) else job.get("variables", {})):
    for k, v in src.items():
        print("export %s=%s" % (k, shlex.quote(str(v["value"] if isinstance(v, dict) else v))))
for cmd in (flat(job) if isinstance(job, list) else list(flat(job.get("before_script"))) + list(flat(job["script"]))):
    print(cmd)
EOF
  # common: the runner's environment; a fresh copy of the branch for every job
  cat > "$d/common.sh" <<EOF
export CI=true CI_PROJECT_DIR=$PD CI_PROJECT_PATH=n62-dryrun/fdroiddata CI_PROJECT_URL=https://gitlab.invalid/n62-dryrun/fdroiddata
export CI_JOB_ID=1 CI_COMMIT_BRANCH=n62-add CI_COMMIT_REF_NAME=n62-add CI_DEFAULT_BRANCH=master CI_JOB_STAGE=test CI_JOB_NAME=job
fresh() { rm -rf $PD; cp -a /builds/pristine $PD; cd $PD; export CI_COMMIT_SHA=\$(git -c safe.directory=$PD rev-parse HEAD); git config --global --replace-all safe.directory '*'; }
cijob() { python3 /jobs/ci.py /builds/pristine/.gitlab-ci.yml "\$1" > /tmp/ci-job.sh; bash -l /tmp/ci-job.sh; }
EOF
  cat > "$d/env.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
apt-get update
apt-get -qy install --no-install-recommends ca-certificates git
# the CI's `python` image with pip check-jsonschema, here in a venv
apt-get -qy install --no-install-recommends python3-venv
python3 -m venv /opt/jsonschema
/opt/jsonschema/bin/pip install -q check-jsonschema
EOF
  cat > "$d/readmeta.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
fresh
# no CI job of its own (SUBMIT.md step 3): fdroidserver as the other jobs install it
export fdroidserver=/builds/fdroid/fdroidserver
python3 /jobs/ci.py .gitlab-ci.yml .install_fdroid_server > /tmp/ci-job.sh
echo 'chmod 0600 config.yml config/*.yml config/*/*.yml; fdroid readmeta && echo "readmeta: parsed"' >> /tmp/ci-job.sh
bash -l /tmp/ci-job.sh
EOF
  # rewritemeta: first on the draft as it is in our repo (what the CI would say), then commit its form and run the CI job on that
  cat > "$d/rewritemeta.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
fresh
cp metadata/$APPID.yml /out/draft.yml
rc=0; cijob "fdroid rewritemeta" || rc=$?
echo "rewritemeta job on the draft as copied: exit $rc"
cp metadata/$APPID.yml /out/$APPID.rewritten.yml
# the owner pushes the rewritten file (SUBMIT.md step 3): every later job runs on that
cd /builds/pristine
git config --global --replace-all safe.directory '*'
cp /out/$APPID.rewritten.yml metadata/$APPID.yml
git diff --quiet || git -c user.name=dryrun -c user.email=dryrun@invalid commit -qa --amend --no-edit
fresh
cijob "fdroid rewritemeta"
EOF
  local j name
  for j in redirect:"git redirect" lint:"fdroid lint" tools:"tools check scripts" checkupdates:checkupdates; do
    name="${j#*:}"
    printf 'set -eo pipefail\n. /jobs/common.sh\nfresh\ncijob "%s"\n' "$name" > "$d/${j%%:*}.sh"
  done
  # checkupdates as it will be once the tag v0.1.0 exists: the repo's URL answered by a local mirror that holds the tag
  cat > "$d/tagged.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
fresh
url=$(sed -n 's/^Repo: *//p' metadata/$APPID.yml)
commit=$(sed -n 's/^ *commit: *//p' metadata/$APPID.yml | head -1)
rm -rf /builds/tagged.git
git clone --quiet --mirror "$url" /builds/tagged.git
git -C /builds/tagged.git tag -f v0.1.0 "$commit"
git config --system url."file:///builds/tagged.git".insteadOf "$url"
rc=0; cijob checkupdates || rc=$?
git config --system --unset url."file:///builds/tagged.git".insteadOf
exit $rc
EOF
  cat > "$d/schema.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
fresh
# the CI's `pip install check-jsonschema` is the venv of the env job
python3 /jobs/ci.py .gitlab-ci.yml "schema validation" | grep -v '^pip install' > /tmp/ci-job.sh
PATH=/opt/jsonschema/bin:$PATH bash /tmp/ci-job.sh
EOF
  cat > "$d/source.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
fresh
cijob "check source code"
cp codequality.json /out/fastlane.json
python3 -c 'import json;[print(r["severity"],r["description"][:300]) for r in json.load(open("/out/fastlane.json"))]'
! grep -qE '"severity": *"(critical|major)"' /out/fastlane.json
EOF
  cat > "$d/build.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
fresh
export CI_JOB_NAME="fdroid build" CI_JOB_STAGE=build
rc=0; cijob "fdroid build" || rc=$?
rm -rf /out/tmp; cp -a tmp /out/tmp 2>/dev/null || true
cp codequality.json /out/build-codequality.json 2>/dev/null || true
# the job's loop goes on after some failures: it passed only with an APK
ls -l /out/tmp/*.apk || rc=1
exit $rc
EOF
  cat > "$d/apk.sh" <<'EOF'
set -eo pipefail
. /jobs/common.sh
fresh
rm -rf tmp; cp -a /out/tmp tmp
rc=0; cijob "check apk" || rc=$?
cp codequality.json /out/apk-codequality.json 2>/dev/null || true
grep -o '"description": "[^"]*"' /out/apk-codequality.json || true
. /etc/profile.d/bsenv.sh
aapt2=$(ls -d "$ANDROID_HOME"/build-tools/*/aapt2 | tail -1)
"$aapt2" dump badging tmp/${APPID}_1.apk | grep -E "^(package|sdkVersion|targetSdkVersion|uses-permission|native-code)" || rc=1
ls -l tmp/*.apk tmp/signed/*.apk
exit $rc
EOF
  sed -i "1i export APPID=$APPID" "$d/common.sh"
}

start() {
  local group="${1:?start meta|build}" n commit url sum
  [[ "$group" == meta || "$group" == build ]] || die "start meta|build"
  n="$(cname "$group")"
  url="$(sed -n 's/^Repo: *//p' "$ROOT/fdroid/$APPID.yml")"
  if [[ -n "${LOCAL_REF:-}" ]]; then commit="$(git -C "$ROOT" rev-parse "$LOCAL_REF^{commit}")"
  else commit="${COMMIT:-$(timeout 60 git ls-remote "$url" refs/heads/phase-1 | cut -f1)}"; fi
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || die "no full commit hash ($commit)"
  "$CE" rm -f -t 0 "$n" >/dev/null 2>&1 || true
  rm -rf "${WORK:?}/$group"; mkdir -p "$WORK/$group" "$WORK/logs" "$WORK/out"
  if [[ "$group" == build ]]; then rm -f "$WORK/logs/build."* "$WORK/logs/apk."*; fi
  # a throwaway fdroiddata: today's master (depth 1), our recipe on a branch; `upstream` is a local copy of that master
  local fd="$WORK/$group/pristine"
  timeout 600 git -c transfer.fsckObjects=true clone --quiet --depth 1 https://gitlab.com/fdroid/fdroiddata.git "$fd"
  git clone --quiet --bare "file://$fd" "$WORK/$group/upstream.git" 2>/dev/null
  git -C "$fd" remote add upstream /builds/upstream.git
  git -C "$fd" switch -q -c n62-add
  sed "s/^\( *commit: \).*/\1$commit/" "$ROOT/fdroid/$APPID.yml" > "$fd/metadata/$APPID.yml"
  git -C "$fd" add "metadata/$APPID.yml"
  git -C "$fd" -c user.name=dryrun -c user.email=dryrun@invalid commit -qm 'New app: n62'
  echo "fdroiddata $(git -C "$fd" log -1 --format='%h %cs' HEAD~1), recipe commit $commit"
  write_jobs "$WORK/$group/jobs"
  "$CE" run -d --name "$n" --cpus=4 --memory=16g "$IMAGE" sleep infinity >/dev/null
  "$CE" exec "$n" mkdir -p /builds/fdroid /logs /out
  "$CE" cp "$fd" "$n:/builds/pristine"
  "$CE" cp "$WORK/$group/upstream.git" "$n:/builds/upstream.git"
  "$CE" cp "$WORK/$group/jobs" "$n:/jobs"
  "$CE" exec "$n" chown -R root:root /builds /jobs
  if [[ -n "${LOCAL_REF:-}" ]]; then
    git -C "$ROOT" bundle create -q "$WORK/$group/local.bundle" "$LOCAL_REF" --tags 2>/dev/null || die "bundle of $LOCAL_REF failed"
    "$CE" cp "$WORK/$group/local.bundle" "$n:/builds/local.bundle"
    "$CE" exec "$n" bash -c "set -e; git clone -q --mirror /builds/local.bundle /builds/local.git; git -C /builds/local.git update-ref refs/heads/phase-1 $commit; chmod -R a+rX /builds/local.git; git config --system url.file:///builds/local.git.insteadOf $url; git config --system --add safe.directory '*'"
  fi
  "$CE" pause "$n" >/dev/null
  : > "$WORK/$group/active"
  echo "$commit" > "$WORK/$group/commit"
}

# _wait <group> <job>: inside one host-cpu slice: unpause, start the job if it is not running, wait, pause
_wait() {
  group="$1" job="$2"   # not local: the EXIT trap reads them
  n="$(cname "$group")"
  t0=$(date +%s)
  "$CE" unpause "$n" >/dev/null 2>&1 || true   # not paused after an interrupted slice
  trap '"$CE" cp "$n:/logs/." "$WORK/logs/" >/dev/null 2>&1 || true; "$CE" cp "$n:/out/." "$WORK/out/" >/dev/null 2>&1 || true; "$CE" pause "$n" >/dev/null 2>&1 || true; echo "$job $(( $(date +%s) - t0 ))" >> "$WORK/$group/active"' EXIT
  trap 'exit 143' TERM HUP INT
  if ! "$CE" exec "$n" test -e "/logs/$job.started"; then
    "$CE" exec "$n" touch "/logs/$job.started"
    "$CE" exec -d "$n" bash -c "taskset -c 0-3 bash -l /jobs/$job.sh </dev/null >/logs/$job.log 2>&1; echo \$? >/logs/$job.rc" >/dev/null
  fi
  while ! "$CE" exec "$n" test -s "/logs/$job.rc"; do
    (( $(date +%s) - t0 < SLICE )) || return 75
    sleep 3
  done
}

step() {
  local job="${1:?step <job>}" group rc=0
  group="$(group_of "$job")"
  [[ -e "$WORK/$group/active" ]] || die "no container for '$group': run 'start $group'"
  [[ -e "$WORK/$group/jobs/$job.sh" ]] || die "unknown job $job"
  # only `fdroid build` is heavy: host-cpu, in slices. The other jobs read and check metadata or the finished APK: no lock
  if [[ "$job" != build ]]; then "$SELF" _wait "$group" "$job" || rc=$?
  else N62_SLICE_MAX=$(( SLICE + 90 )) "$ROOT/tools/devlock.sh" slice fdroid-dryrun "$SELF" _wait "$group" "$job" || rc=$?; fi
  if [[ $rc -eq 75 || $rc -eq 124 ]]; then echo "$group/$job: still running ($(active "$group" "$job") s active)"; tail -n 3 "$WORK/logs/$job.log" 2>/dev/null | cut -c1-200; return 75; fi
  [[ $rc -eq 0 ]] || return "$rc"
  rc="$(cat "$WORK/logs/$job.rc")"
  echo "$group/$job: exit $rc, $(active "$group" "$job") s active; log $WORK/logs/$job.log"
  return "$rc"
}

active() { awk -v j="$2" '$1==j {s+=$2} END {print s+0}' "$WORK/$1/active"; }

case "${1:-}" in
  start) start "${2:-}" ;;
  step) step "${2:-}" ;;
  run) rc=75; while [[ $rc -eq 75 ]]; do rc=0; step "${2:-}" || rc=$?; done; exit "$rc" ;;
  _wait) _wait "$2" "$3" ;;
  report)
    for g in meta build; do
      [[ -e "$WORK/$g/active" ]] || continue
      echo "== $g, commit $(cat "$WORK/$g/commit")"
      for j in $(awk '!s[$1]++ {print $1}' "$WORK/$g/active"); do
        printf '%-14s exit %-4s %5.1f min\n' "$j" "$(cat "$WORK/logs/$j.rc" 2>/dev/null || echo '-')" "$(awk -v s="$(active "$g" "$j")" 'BEGIN {print s/60}')"
      done
    done ;;
  clean)
    for g in meta build; do "$CE" rm -f -t 0 "$(cname "$g")" >/dev/null 2>&1 || true; done
    rm -rf "${WORK:?}/meta" "${WORK:?}/build" "${WORK:?}/logs" "${WORK:?}/out"; rmdir "$WORK" 2>/dev/null || true ;;
  *) sed -n '3,23p' "$SELF" >&2; exit 2 ;;
esac
