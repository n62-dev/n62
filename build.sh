#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Clean source -> engines -> web app (dist/) -> Capacitor sync -> Gradle -> APK. The F-Droid recipe runs the same steps itself (fdroid/README.md).
#
#   ./build.sh [--web] [--dev] [--measure] [--test] [--unsigned] [--engine-dir DIR] [--no-units] [--install [SERIAL]]
#   ./build.sh --release [--engine-dir DIR] [--install [SERIAL]]
#
#   --web            steps 1 and 2 only (engine, Find index, web app), no Android SDK, no Gradle: app/dist for GitHub Pages (A45, .github/workflows/pages.yml)
#   (default)        engine built with the pinned Debian trixie Emscripten in a container (P2: what every release ships)
#   --dev            engine built with the local emsdk instead (engine/giac/build-wasm.sh; fast iteration only)
#   --engine-dir D   use an existing engine build (giac.mjs + giac.wasm in D) and skip the engine step
#   --no-units       leave units, prefixes and constants out of the Find index (functions only); the numbers come from find/factors.yaml, no libqalculate build (A21)
#   --measure        measurement build: timing marks to logcat (N62_MEASURE=1), a failing size check only warns; never for release
#   --test           device test build (A32): the WebView's remote debugging on so Playwright can attach over adb; never for release
#   --unsigned       leave the APK unsigned (what F-Droid wants); default signs with the throwaway key in ~/.cache/n62/keys/ (N62_KEYS; copied once from ~/.cache/pascaline/keys/)
#   --release        the release (A7): signed with the owner's key from N62_KEYSTORE, N62_KEYSTORE_PASS, N62_KEY_ALIAS and N62_KEY_PASS
#                    (GitHub secrets in the release workflow, never a file here); fails before any build step when one is missing, the keystore file is
#                    absent or the alias is `throwaway`, when tools/check-version.sh disagrees (with N62_RELEASE_TAG as its tag when set: vX.Y.Z or
#                    the test tag vX.Y.Z-<suffix>, only X.Y.Z compared with the version files; .github/workflows/release.yml sets it, A8), and
#                    after Gradle unless the APK's certificate equals android/release-cert.sha256 (tools/release-verify.sh deletes it then). Never
#                    creates or falls back to the throwaway key; refuses --dev, --measure, --test, --unsigned, --no-units and --web. Also writes
#                    dist/n62-<versionName>.apk and .apk.sha256
#   --install [S]    adb install -r on device S (default $ANDROID_SERIAL or the only device); installs dev.n62.calc only
# Output: dist/n62.apk (last line printed; --release also dist/n62-<versionName>.apk and .apk.sha256); with --web, app/dist. Env: N62_DL_DIR (Giac/GMP/MPFR/GSL tarball cache), N62_QALC_DL_DIR (libqalculate tarball cache: names and titles for the Find index), ANDROID_HOME (default ~/Android/Sdk),
# N62_KEYS (the throwaway signing key's folder, default ~/.cache/n62/keys), N62_CACHE (the key and Gradle, default ~/.cache/n62), NO_LOCK=1 (the caller holds the host-cpu lock).
set -euo pipefail
export N62_LOCK_PID=$$   # A35: tools/devlock.sh records this pid; a lock whose pid is gone is broken by the next acquire
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

DEV=0 WEB=0 MEASURE=0 TEST=0 RELEASE=0 SIGN=1 INSTALL=0 SERIAL="${ANDROID_SERIAL:-}" ENGINE_DIR="" WITH_UNITS=1
while (( $# )); do
  case "$1" in
    --dev) DEV=1; shift ;;
    --web) WEB=1; shift ;;
    --no-units) WITH_UNITS=0; shift ;;
    --measure) MEASURE=1; shift ;;
    --test) TEST=1; shift ;;
    --unsigned) SIGN=0; shift ;;
    --release) RELEASE=1; shift ;;
    --engine-dir) ENGINE_DIR="$(cd "$2" && pwd)"; shift 2 ;;
    --install) INSTALL=1; shift; if [[ $# -gt 0 && "$1" != --* ]]; then SERIAL="$1"; shift; fi ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done

# A7: a release has one meaning. Every refusal comes before the lock, the engine and any other step.
if (( RELEASE )); then
  refuse=""
  (( DEV )) && refuse=--dev; (( MEASURE )) && refuse=--measure; (( TEST )) && refuse=--test; (( WEB )) && refuse=--web
  (( WITH_UNITS )) || refuse=--no-units; (( SIGN )) || refuse=--unsigned
  [[ -z "$refuse" ]] || { echo "build.sh: --release does not go with $refuse" >&2; exit 2; }
  tools/release-guard.sh || exit $?
else
  # the release key reaches only a --release build: nothing in the caller's environment signs a dev build with it
  unset N62_KEYSTORE_PASS N62_KEY_ALIAS N62_KEY_PASS
  (( SIGN )) || unset N62_KEYSTORE
fi

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
COORD_LOCK=(tools/devlock.sh)
lock()   { [[ "${NO_LOCK:-0}" == 1 ]] || "${COORD_LOCK[@]}" acquire host-cpu build.sh 1800 >&2; }
unlock() { [[ "${NO_LOCK:-0}" == 1 ]] || "${COORD_LOCK[@]}" release host-cpu build.sh >&2 || true; }

# 1. engine
if [[ -n "$ENGINE_DIR" ]]; then
  GIAC_OUT="$ENGINE_DIR"
elif (( DEV )); then
  engine/giac/build-wasm.sh >&2
  GIAC_OUT="$ROOT/engine/giac/_out/gsl"
else
  engine/giac/build-wasm-release.sh >&2     # takes the host-cpu lock itself
  GIAC_OUT="$ROOT/engine/giac/_out/release"
fi
export GIAC_OUT

# 2. web app -> app/dist. First the Find index (docs/04 3.3): app/src/find/_gen/find-index.json from the pinned
#    tarballs and the numbers in find/factors.yaml (no libqalculate build, A21); it needs the app's packages (yaml).
(( MEASURE )) && export N62_MEASURE=1 VITE_MEASURE=1
# R1111: only a developer build shows Settings › Counters › Removal tests; a value left in the caller's environment never reaches another build
unset VITE_DEV_BUILD
(( DEV || TEST || MEASURE )) && export VITE_DEV_BUILD=1
# WebView debugging is on only under --test; a value left in the caller's environment never reaches a release build
unset N62_WEBVIEW_DEBUG
(( TEST )) && export N62_WEBVIEW_DEBUG=1
INDEX_ARGS=(); (( WITH_UNITS )) || INDEX_ARGS=(--no-units)
(cd app && npm ci --no-audit --no-fund >&2 && npm run index -- "${INDEX_ARGS[@]}" >&2)
if (( MEASURE )); then
  # the size check only warns: the timing marks put the start chunk over its pin (R91), which holds what ships; this build never does
  (cd app && npm run engine:copy >&2 && npm run typecheck >&2 && npx --no-install vite build >&2)
  (cd app && npm run size >&2) || echo "build.sh: --measure: size check failed (the timing marks), not stopping" >&2
else
  (cd app && npm run build >&2)
fi

(( WEB )) && { echo "$ROOT/app/dist"; exit 0; }

# 3. Capacitor project (android/ is committed; sync copies dist/ and the plugin list into it)
[[ -d android ]] || (cd app && npx cap add android >&2)
(cd app && npx cap sync android >&2)

# 4. Gradle. The cache (the throwaway key and Gradle) is ~/.cache/n62 (N62_CACHE); until A80 it was ~/.cache/pascaline. A missing key
#    there is copied from the old folder first (the old folder stays): a new key would make `install -r` fail and the install
#    below uninstall the app, with its data.
CACHE="${N62_CACHE:-$HOME/.cache/n62}"
KEYS="${N62_KEYS:-$CACHE/keys}"
OLD_KEY="$HOME/.cache/pascaline/keys/throwaway.jks"
if (( ! RELEASE )) && [[ ! -f "$KEYS/throwaway.jks" && -f "$OLD_KEY" ]]; then
  mkdir -p "$KEYS" && cp -p "$OLD_KEY" "$KEYS/"
fi
if (( RELEASE )); then
  rm -f dist/n62.apk dist/n62-*.apk dist/n62-*.apk.sha256   # a failed release leaves no APK behind
elif (( SIGN )); then
  # One key for every checkout and worktree (outside git), so an install over the last one keeps the app's data;
  # android/_keys/ of the main checkout is where it lived until 2026-10-14 and is moved here once.
  if [[ ! -f "$KEYS/throwaway.jks" && -f "$ROOT/android/_keys/throwaway.jks" ]]; then
    mkdir -p "$KEYS" && cp -p "$ROOT/android/_keys/throwaway.jks" "$KEYS/"
  fi
  if [[ ! -f "$KEYS/throwaway.jks" ]]; then
    mkdir -p "$KEYS"
    keytool -genkeypair -keystore "$KEYS/throwaway.jks" -alias throwaway -keyalg RSA -keysize 2048 -validity 3650 \
      -storepass pascaline-throwaway -keypass pascaline-throwaway -dname "CN=n62 throwaway, O=not for release" >&2
  fi
  export N62_KEYSTORE="$KEYS/throwaway.jks"
fi
# Gradle: pinned distribution, SHA-256 checked, cached outside git (no wrapper jar in the repo; F-Droid uses its own Gradle)
GRADLE_VERSION=8.14.3
GRADLE_SHA256=bd71102213493060956ec229d946beee57158dbd89d0e62b91bca0fa2c5f3531
GRADLE_HOME_DIR="$CACHE/gradle-$GRADLE_VERSION"
if [[ ! -x "$GRADLE_HOME_DIR/bin/gradle" ]]; then
  mkdir -p "$CACHE"
  ZIP="$CACHE/gradle-$GRADLE_VERSION-bin.zip"
  OLD_ZIP="$HOME/.cache/pascaline/gradle-$GRADLE_VERSION-bin.zip"   # A80: the old cache's download, SHA-256 checked below like a new one
  [[ -f "$ZIP" || ! -f "$OLD_ZIP" ]] || cp -p "$OLD_ZIP" "$ZIP"
  if [[ ! -f "$ZIP" ]]; then
    curl -fL --retry 3 -o "$ZIP.part" "https://services.gradle.org/distributions/gradle-$GRADLE_VERSION-bin.zip"
    mv -f "$ZIP.part" "$ZIP"
  fi
  echo "$GRADLE_SHA256  $ZIP" | sha256sum -c - >&2 || { rm -f "$ZIP"; exit 1; }
  unzip -q "$ZIP" -d "$CACHE"
fi
lock
trap unlock EXIT
(cd android && "$GRADLE_HOME_DIR/bin/gradle" --no-daemon --console=plain -q assembleRelease >&2 < /dev/null)
unlock; trap - EXIT

# 5. dist/
if (( SIGN )); then SRC=android/app/build/outputs/apk/release/app-release.apk
else SRC=android/app/build/outputs/apk/release/app-release-unsigned.apk; fi
[[ -f "$SRC" ]] || { echo "no APK at $SRC" >&2; exit 1; }
mkdir -p dist
if (( RELEASE )); then
  tools/release-verify.sh "$SRC" >&2 || { rm -f dist/n62.apk; exit 1; }   # deletes the APK on a mismatch
  VNAME="$(sed -n 's/^  "version": *"\([^"]*\)".*/\1/p' app/package.json | head -n1)"
  cp "$SRC" "dist/n62-$VNAME.apk"
  (cd dist && sha256sum "n62-$VNAME.apk" > "n62-$VNAME.apk.sha256")
fi
cp "$SRC" dist/n62.apk

if (( INSTALL )); then
  ADB=(adb); [[ -n "$SERIAL" ]] && ADB=(adb -s "$SERIAL")
  if ! "${ADB[@]}" install -r dist/n62.apk >&2; then
    "${ADB[@]}" uninstall dev.n62.calc >&2   # signature clash: remove our own app only
    "${ADB[@]}" install dist/n62.apk >&2
  fi
fi
echo "$ROOT/dist/n62.apk"
