#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Build Giac + GSL + GMP + MPFR to WebAssembly from pinned, hash-checked sources.
#
#   [WITH_GSL=0] [WITH_MPFI=1] engine/giac/build-wasm.sh [--fetch-only | stage...]
#
# Stages: fetch gmp mpfr mpfi gsl giac link (default: all, gsl skipped with WITH_GSL=0, mpfi only with WITH_MPFI=1)
# --fetch-only (A97): the SHA-256-checked downloads of stage fetch and nothing else: no emsdk or emcc needed, nothing compiled (the F-Droid recipe's prebuild).
# Output: engine/giac/_out/<variant>/giac.{mjs,wasm}; variant = gsl (default) | base (WITH_GSL=0, comparisons only)
#   | mpfi (WITH_MPFI=1, S20's spike: Giac's real_interval on MPFI, never shipped; use a GIAC_BUILD_DIR of its own)
# GIAC_PATCHES=none (A71): no patch of patches/ is applied, the stock giac_2.1.0-1 for the red-first check of a package that says its
#   tests "fail on the stock build" (scripts/pipeline-lib.sh); variant = stock-<key> (stock-base-<key> with WITH_GSL=0, stock-mpfi-<key> with WITH_MPFI=1), where
#   <key> is `build-wasm.sh stock-key`: a hash of the tarball's SHA-256, of the variant, of this script and of the files in wasm/, so a stock build is made once and reused.
#   Use GIAC_BUILD_DIR of its own, so a build with patches is not clobbered.
# Needs: emsdk (EMSDK_DIR, default ~/emsdk) at $EMSDK_VERSION, or EMSDK_DIR=system for an emcc already on PATH (checked against EMSCRIPTEN_PKG_VERSION's upstream part when that is set: the release container and the F-Droid recipe set it).
# N62_DL_DIR overrides the download cache (e.g. to share one cache between git worktrees).
# Nothing here touches the user's shell rc files.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DL="${N62_DL_DIR:-$HERE/_downloads}"
BUILD="${GIAC_BUILD_DIR:-$HERE/_build}"  # GIAC_BUILD_DIR / GIAC_BUILD_OUT: scripts/pipeline.sh builds a branch's engine away from the shared one (A28)
OUT="${GIAC_BUILD_OUT:-$HERE/_out}"
PREFIX="$BUILD/prefix"
JOBS="${JOBS:-$(nproc)}"
WITH_GSL="${WITH_GSL:-1}"
WITH_MPFI="${WITH_MPFI:-0}"
GIAC_PATCHES="${GIAC_PATCHES:-all}"

EMSDK_DIR="${EMSDK_DIR:-$HOME/emsdk}"
EMSDK_VERSION="6.0.12"

GMP_VERSION="6.3.0"
GMP_URLS=("https://ftp.gnu.org/gnu/gmp/gmp-$GMP_VERSION.tar.xz")
GMP_SHA256="a3c2b80201b89e68616f4ad30bc66aee4927c3ce50e33929ca819d5c43538898"

MPFR_VERSION="4.2.2"
MPFR_URLS=("https://ftp.gnu.org/gnu/mpfr/mpfr-$MPFR_VERSION.tar.xz")
MPFR_SHA256="b67ba0383ef7e8a8563734e2e889ef5ec3c3b898a01d00fa0a6869ad81c6ce01"

# S20: MPFI (interval arithmetic on MPFR) for the spike variant only. The release page's .tar.xz is the 2022-04-01
# snapshot of 1.5.4: its SHA-512 a9bcbbb7…aa48f6 is the one Gentoo's Manifest gives for mpfi-1.5.4_p20220401.tar.xz.
MPFI_VERSION="1.5.4"
MPFI_URLS=("https://perso.ens-lyon.fr/nathalie.revol/softwares/mpfi-$MPFI_VERSION.tar.xz")
MPFI_SHA256="819e98bc7dad7cf7e67c9ddb592f44545c300de143fe30bc29ca1b422b55306a"

# GSL gives Giac's fsolve its Brent/secant/Steffensen and Powell-hybrid (hybrids/hybridj) methods.
GSL_VERSION="2.8"
GSL_URLS=("https://ftp.gnu.org/gnu/gsl/gsl-$GSL_VERSION.tar.gz")
GSL_SHA256="6a99eeed15632c6354895b1dd542ed5a855c0f15d9ad1326c6fe2b2c9e423190"

# P21: Parisse's numbered Debian source archive, which never changes once published (Parisse, 2026-10-19; the
# unnumbered giac-2.1.0.tar.gz is re-published in place). The pin is the tarball's line in the .dsc beside it:
#   https://www-fourier.univ-grenoble-alpes.fr/~parisse/debian/dists/stable/main/source/giac_2.1.0-1.dsc
#   Checksums-Sha256:
#    cdec29897d6a55f9e53f82285ffd85cd82bcaba0bd90a494f710be002bd73f57 150842401 giac_2.1.0-1.tar.gz
# fetch_giac checks the tarball against the pin and the pin against the .dsc. Parisse's folder comes first, our mirror
# (a GitHub release asset holding both exact files) second. The old snapshot giac-2.1.0.tar.gz (1d9536e0…) stays in the
# download cache. See engine/giac/README.md.
GIAC_VERSION="2.1.0"
GIAC_DEBIAN_REVISION="1"
GIAC_TARBALL="giac_$GIAC_VERSION-$GIAC_DEBIAN_REVISION.tar.gz"
GIAC_SHA256="cdec29897d6a55f9e53f82285ffd85cd82bcaba0bd90a494f710be002bd73f57"
GIAC_SITES=(
  "https://www-fourier.univ-grenoble-alpes.fr/~parisse/debian/dists/stable/main/source"
  "https://github.com/n62-dev/n62/releases/download/deps-giac-$GIAC_VERSION-$GIAC_DEBIAN_REVISION-${GIAC_SHA256:0:8}"
)
GIAC_URLS=("${GIAC_SITES[@]/%//$GIAC_TARBALL}")
GIAC_DSC_URLS=("${GIAC_SITES[@]/%//${GIAC_TARBALL%.tar.gz}.dsc}")

log() { printf '\n==> %s\n' "$*"; }

emsdk_env() {
  local v
  if [[ "$EMSDK_DIR" == system ]]; then
    # Emscripten already on PATH (e.g. a distro package, as F-Droid's build server uses). With EMSCRIPTEN_PKG_VERSION set
    # (the Debian package version the release build pins, build-wasm-release.sh) the upstream part of it must match the
    # compiler's version (A96): another compiler is another engine. Unset: any version, not the reference build.
    command -v emcc >/dev/null || { echo "EMSDK_DIR=system but no emcc on PATH" >&2; exit 1; }
    v="$(emcc --version | head -1 | sed -E 's/.* ([0-9]+\.[0-9]+\.[0-9]+).*/\1/')"
    echo "using system emcc $v (pinned: $EMSDK_VERSION)" >&2
    if [[ -n "${EMSCRIPTEN_PKG_VERSION:-}" && "$v" != "${EMSCRIPTEN_PKG_VERSION%%[+-]*}" ]]; then
      echo "system emcc $v found, ${EMSCRIPTEN_PKG_VERSION%%[+-]*} required (EMSCRIPTEN_PKG_VERSION=$EMSCRIPTEN_PKG_VERSION): install emscripten=$EMSCRIPTEN_PKG_VERSION" >&2
      exit 1
    fi
    return 0
  fi
  # shellcheck disable=SC1091
  source "$EMSDK_DIR/emsdk_env.sh" >/dev/null 2>&1
  v="$(emcc --version | head -1 | sed -E 's/.* ([0-9]+\.[0-9]+\.[0-9]+).*/\1/')"
  if [[ "$v" != "$EMSDK_VERSION" ]]; then
    echo "emcc $v found, $EMSDK_VERSION required (cd $EMSDK_DIR && ./emsdk install $EMSDK_VERSION && ./emsdk activate $EMSDK_VERSION)" >&2
    exit 1
  fi
}

fetch_one() { # sha256 url... ; tries each url until one gives a file with the right hash
  local sha="$1"; shift
  local f="$DL/${1##*/}" url rc why
  mkdir -p "$DL"
  if [[ -f "$f" ]]; then
    echo "$sha  $f" | sha256sum -c --quiet - && return 0
    echo "SHA-256 mismatch for cached $f" >&2
    exit 1
  fi
  # A200: a URL that gives nothing usable is named with the reason: curl's exit code, or the check's (1: another hash; any
  # other code, e.g. 141 for a SIGPIPE under pipefail or 126 for a sha256sum that could not run, is not a mismatch)
  for url in "$@"; do
    rc=0; curl -fSL --retry 3 -o "$f.part.$$" "$url" || rc=$?
    if (( rc )); then why="curl exit $rc"
    else
      echo "$sha  $f.part.$$" | sha256sum -c --quiet - 2>/dev/null || rc=$?
      if (( rc == 0 )); then
        mv "$f.part.$$" "$f"
        echo "fetched ${f##*/} from $url"
        return 0
      fi
      why="SHA-256 mismatch"; (( rc == 1 )) || why="SHA-256 check exit $rc"
    fi
    echo "no usable ${f##*/} at $url ($why)" >&2
    rm -f "$f.part.$$"
  done
  echo "could not fetch ${f##*/} with SHA-256 $sha" >&2
  exit 1
}

# dsc_sha256 <dsc file> <tarball name>: the SHA-256 the .dsc's Checksums-Sha256 section gives for the tarball.
dsc_sha256() {
  awk -v name="$2" '/^[^ ]/ { sec = $1 } sec == "Checksums-Sha256:" && /^ / && $3 == name { print $1 }' "$1"
}

fetch_giac() { # the .dsc (no hash of its own: it must name the pin), then the tarball against the pin
  local dsc="$DL/${GIAC_DSC_URLS[0]##*/}" url line rc why
  mkdir -p "$DL"
  if [[ ! -f "$dsc" ]]; then
    for url in "${GIAC_DSC_URLS[@]}"; do
      rc=0; curl -fsSL --retry 3 -o "$dsc.part.$$" "$url" || rc=$?
      if (( rc )); then why="curl exit $rc"
      elif [[ "$(dsc_sha256 "$dsc.part.$$" "$GIAC_TARBALL")" == "$GIAC_SHA256" ]]; then
        mv "$dsc.part.$$" "$dsc"; echo "fetched ${dsc##*/} from $url"; break
      else why="it does not give $GIAC_TARBALL the pinned SHA-256"
      fi
      echo "no usable ${dsc##*/} at $url ($why)" >&2
      rm -f "$dsc.part.$$"
    done
  fi
  [[ -f "$dsc" ]] || { echo "could not fetch ${dsc##*/} naming $GIAC_TARBALL with SHA-256 $GIAC_SHA256" >&2; exit 1; }
  line="$(dsc_sha256 "$dsc" "$GIAC_TARBALL")"
  [[ "$line" == "$GIAC_SHA256" ]] || { echo "$dsc gives $GIAC_TARBALL SHA-256 '${line}', the pin is $GIAC_SHA256" >&2; exit 1; }
  fetch_one "$GIAC_SHA256" "${GIAC_URLS[@]}"
}

stage_fetch() {
  log "fetch"
  fetch_one "$GMP_SHA256" "${GMP_URLS[@]}"
  fetch_one "$MPFR_SHA256" "${MPFR_URLS[@]}"
  fetch_giac
  [[ "$WITH_GSL" != 1 ]] || fetch_one "$GSL_SHA256" "${GSL_URLS[@]}"
  [[ "$WITH_MPFI" != 1 ]] || fetch_one "$MPFI_SHA256" "${MPFI_URLS[@]}"
}

unpack() { # tarball dir
  rm -rf "$2"; mkdir -p "$(dirname "$2")"
  tar -xf "$1" -C "$(dirname "$2")"
}

stage_gmp() {
  log "gmp $GMP_VERSION"
  local src="$BUILD/gmp-$GMP_VERSION"
  unpack "$DL/gmp-$GMP_VERSION.tar.xz" "$src"
  (cd "$src" && emconfigure ./configure --build=none --host=none --disable-assembly \
      --disable-shared --enable-static --prefix="$PREFIX" CFLAGS="-O2" \
    && emmake make -j"$JOBS" && emmake make install)
}

stage_mpfr() {
  log "mpfr $MPFR_VERSION"
  local src="$BUILD/mpfr-$MPFR_VERSION"
  unpack "$DL/mpfr-$MPFR_VERSION.tar.xz" "$src"
  (cd "$src" && emconfigure ./configure --build=none --host=none --disable-assembly \
      --disable-shared --enable-static --prefix="$PREFIX" --with-gmp="$PREFIX" CFLAGS="-O2" \
    && emmake make -j"$JOBS" && emmake make install)
}

stage_mpfi() {
  [[ "$WITH_MPFI" == 1 ]] || return 0
  log "mpfi $MPFI_VERSION"
  local src="$BUILD/mpfi-$MPFI_VERSION"
  unpack "$DL/mpfi-$MPFI_VERSION.tar.xz" "$src"
  (cd "$src" && emconfigure ./configure --build=x86_64-pc-linux-gnu --host=i686-pc-linux-gnu \
      --disable-shared --enable-static --prefix="$PREFIX" --with-gmp="$PREFIX" --with-mpfr="$PREFIX" CFLAGS="-O2" \
    && emmake make -C src -j"$JOBS" && emmake make -C src install && emmake make install-includeHEADERS) > "$BUILD/mpfi-build.log" 2>&1
}

stage_gsl() {
  [[ "$WITH_GSL" == 1 ]] || return 0
  log "gsl $GSL_VERSION"
  local src="$BUILD/gsl-$GSL_VERSION"
  unpack "$DL/gsl-$GSL_VERSION.tar.gz" "$src"
  (cd "$src" && emconfigure ./configure --build=x86_64-pc-linux-gnu --host=i686-pc-linux-gnu \
      --disable-shared --enable-static --prefix="$PREFIX" CFLAGS="-Oz" \
    && emmake make -j"$JOBS" && emmake make install) > "$BUILD/gsl-build.log" 2>&1
}

# Every optional library except GSL is off.
GIAC_CONFIGURE_FLAGS=(
  --build=x86_64-pc-linux-gnu --host=i686-pc-linux-gnu  # config.sub predates wasm32; i686 gives the same type sizes
  --disable-shared --enable-static --without-x
  --disable-gmpxx --disable-ecm --disable-bernmm --disable-ntl --disable-pari --disable-gc
  --disable-png --disable-dl --disable-lapack --disable-cocoa --disable-ao --disable-glpk
  --disable-samplerate --disable-curl --disable-fltk --disable-gui --disable-gettext --disable-nls
  --disable-micropy --disable-quickjs
)
# Same defines GeoGebra's emscripten build uses, minus GIAC_GGB (GeoGebra-specific syntax mode).
GIAC_CXXFLAGS=(-Oz -fwasm-exceptions -DIN_GIAC -DGIAC_GENERIC_CONSTANTS -DHAVE_CONFIG_H -DEMCC2 -DTIMEOUT
  -DHAVE_UNISTD_H -Dgammaf=tgammaf -Wno-everything)
# libgiac_la_SOURCES from src/Makefile.am, without the QuickJS and KhiCAS-UI files.
GIAC_SOURCES=(input_lexer.cc sym2poly.cc gausspol.cc threaded.cc moyal.cc maple.cc ti89.cc mathml.cc
  misc.cc permu.cc quater.cc desolve.cc input_parser.cc symbolic.cc index.cc modpoly.cc modfactor.cc
  ezgcd.cc derive.cc solve.cc intg.cc intgab.cc risch.cc lin.cc series.cc subst.cc vecteur.cc
  sparse.cc csturm.cc tex.cc global.cc ifactor.cc alg_ext.cc gauss.cc isom.cc plot.cc plot3d.cc
  rpn.cc prog.cc pari.cc cocoa.cc unary.cc usual.cc identificateur.cc gen.cc tinymt32.cc first.cc
  proba.cc TmpLESystemSolver.C TmpFGLM.C help.cc lpsolve.cc optimization.cc signalprocessing.cc
  graphe.cc graphtheory.cc nautywrapper.c)
# markup.cc (improved LaTeX export) is excluded: with EMCC2, tex.cc defines stand-ins for it.

# base_variant: the name of the patched build (gsl | base | mpfi), see the header.
base_variant() {
  local v=gsl; [[ "$WITH_GSL" == 1 ]] || v=base; [[ "$WITH_MPFI" != 1 ]] || v=mpfi
  echo "$v"
}

# stock_key: the key of a stock build (A71, A71f1, A162): the tarball's SHA-256, the variant (gsl | base | mpfi: two variants never share a key),
# this script's own hash and every file of wasm/ (api.cc, walk.cc and stubs.cc are compiled into the stock build too), by name in a fixed
# order; engine_key's inputs without patches/.
stock_key() {
  { printf '%s\n' "$GIAC_SHA256" "$(base_variant)" "$(sha256sum "${BASH_SOURCE[0]}" | cut -d' ' -f1)"
    (cd "$HERE/wasm" && LC_ALL=C find . -type f | LC_ALL=C sort | xargs -r sha256sum); } | sha256sum | cut -c1-16
}

# variant: the output directory's name: the base variant, or with GIAC_PATCHES=none stock-<key> (gsl, what scripts/pipeline-redfirst.sh
# reads) and stock-<variant>-<key> (base, mpfi) (A162).
variant() {
  local v; v="$(base_variant)"
  if [[ "$GIAC_PATCHES" != none ]]; then echo "$v"
  elif [[ "$v" == gsl ]]; then echo "stock-$(stock_key)"
  else echo "stock-$v-$(stock_key)"; fi
}

# apply_patches <source root>: every patch of patches/ in name order (none with GIAC_PATCHES=none); a patch that does not apply is named
# and fails. Also src-view.sh's (A315): one patch loop.
apply_patches() {
  local p
  for p in "$HERE"/patches/*.patch; do
    [[ -e "$p" ]] || continue
    [[ "$GIAC_PATCHES" != none ]] || { echo "GIAC_PATCHES=none: ${p##*/} not applied"; continue; }
    echo "patch: ${p##*/}"
    # G787: no fuzz: a moved context or a patch upstream already has stops the build
    patch -d "$1" -p1 --forward -F0 < "$p" || { echo "patch ${p##*/} does not apply" >&2; return 1; }
  done
}

# giac_tree <dir>: the pinned tarball unpacked into <dir> and patched (the giac stage; src-view.sh, A315).
giac_tree() {
  unpack "$DL/$GIAC_TARBALL" "$1"
  # The tarball bundles prebuilt web binaries; never use or ship them.
  rm -f "$1"/doc/giacwasm.js "$1"/doc/giacwasm.wasm
  # The numbered archive is a configured tree (G77: config.h, src/config.h, Makefiles of the Debian host); our configure
  # in stage_giac rewrites them (configure.ac:688 copies its config.h to src/).
  apply_patches "$1"
}

stage_giac() {
  log "giac $GIAC_VERSION ($(variant))"
  local src="$BUILD/giac-$GIAC_VERSION"
  giac_tree "$src"
  local gsl_flag=--disable-gsl
  [[ "$WITH_GSL" == 1 ]] && gsl_flag=--enable-gsl
  (cd "$src" && emconfigure ./configure "${GIAC_CONFIGURE_FLAGS[@]}" "$gsl_flag" \
      CPPFLAGS="-I$PREFIX/include" LDFLAGS="-L$PREFIX/lib" > "$BUILD/giac-configure.log" 2>&1)
  # No threads in the browser build (would need SharedArrayBuffer + COOP/COEP).
  sed -i -E 's@^#define (HAVE_LIBPTHREAD|HAVE_PTHREAD_H|HAVE_LIBRT) .*@/* & (disabled for wasm) */@' "$src/config.h"
  # Configure finds mpfi.h by itself when the prefix holds it: only the mpfi variant keeps it (S20). Both copies: a
  # quoted #include "config.h" in src/ reads src/config.h, the copy configure made.
  [[ "$WITH_MPFI" == 1 ]] || sed -i -E 's@^#define (HAVE_LIBMPFI|HAVE_MPFI_H) .*@/* & (WITH_MPFI=0) */@' "$src/config.h" "$src/src/config.h"
  local obj="$BUILD/giac-obj-$(variant)"
  rm -rf "$obj"; mkdir -p "$obj"
  local f
  for f in "${GIAC_SOURCES[@]}"; do echo "$f"; done | (cd "$src/src" && xargs -P "$JOBS" -I{} \
    sh -c 'case "$1" in *.c) c=emcc; x="-x c";; *) c=em++; x="-x c++ -std=c++17";; esac
           $c $x '"${GIAC_CXXFLAGS[*]}"' -I.. -I. -I'"$PREFIX"'/include -c "$1" -o '"$obj"'/"$1".o \
           || { echo "FAILED: $1" >&2; exit 255; }' _ {})
}

# Exported C API (wasm/api.cc) plus what the JS glue needs.
# G85: giac_ctx_get/giac_ctx_set, giac_parse and giac_value are the structured bridge (JSON answers).
GIAC_EXPORTS='["_giac_init","_giac_eval","_giac_latex","_giac_set_setting","_giac_set_pow_limit","_giac_ctx_get","_giac_ctx_set","_giac_parse","_giac_value","_caseval","_malloc","_free"]'
GIAC_LDFLAGS=(-Oz -fwasm-exceptions
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createGiacModule -sENVIRONMENT=web,worker,node
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB -sMAXIMUM_MEMORY=1GB -sSTACK_SIZE=8MB
  -sEXPORTED_FUNCTIONS="$GIAC_EXPORTS" -sEXPORTED_RUNTIME_METHODS='["cwrap","UTF8ToString","wasmMemory"]')

stage_link() {
  log "link ($(variant))"
  local obj="$BUILD/giac-obj-$(variant)" out="$OUT/$(variant)"
  mkdir -p "$out"
  local f
  local src="$BUILD/giac-$GIAC_VERSION"  # api.cc reads Giac's headers (G85's bridge); config.h comes from the giac stage
  local extra=(); [[ "$GIAC_PATCHES" != none ]] || extra=(-DN62_STOCK_GIAC)  # api.cc skips what patches 0002 and 0004 add
  for f in api walk stubs; do em++ -std=c++17 "${GIAC_CXXFLAGS[@]}" "${extra[@]}" -I"$src" -I"$src/src" -I"$PREFIX/include" -c "$HERE/wasm/$f.cc" -o "$obj/$f.o"; done
  local libs=("$PREFIX/lib/libmpfr.a" "$PREFIX/lib/libgmp.a")  # mpfr before gmp
  [[ "$WITH_GSL" == 1 ]] && libs=("$PREFIX/lib/libgsl.a" "$PREFIX/lib/libgslcblas.a" "${libs[@]}")
  [[ "$WITH_MPFI" != 1 ]] || libs=("$PREFIX/lib/libmpfi.a" "${libs[@]}")
  em++ "${GIAC_LDFLAGS[@]}" "$obj"/*.o "${libs[@]}" -o "$out/giac.mjs"
  ls -l "$out"
}

main() {
  local stages=("$@")
  [[ "$GIAC_PATCHES" == all || "$GIAC_PATCHES" == none ]] || { echo "GIAC_PATCHES is '$GIAC_PATCHES': all (default) or none" >&2; exit 1; }
  [[ "${stages[0]:-}" != stock-key ]] || { stock_key; return; }  # needs no emsdk
  [[ "${stages[0]:-}" != --fetch-only ]] || { [[ ${#stages[@]} -eq 1 ]] || { echo "--fetch-only takes no stage" >&2; exit 2; }; stage_fetch; return; }  # needs no emsdk
  [[ ${#stages[@]} -gt 0 ]] || stages=(fetch gmp mpfr mpfi gsl giac link)
  emsdk_env
  local s
  for s in "${stages[@]}"; do "stage_$s"; done
}

# Run only when executed, so tests can source the functions.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then main "$@"; fi
