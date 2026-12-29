<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Submitting n62 to F-Droid (the owner's steps, about 2027-04-10)

Application id `dev.n62.calc`; the recipe is `fdroid/dev.n62.calc.yml` (draft, never built: [README.md](README.md)); in fdroiddata it becomes `metadata/dev.n62.calc.yml`. Sources, read on 2026-11-09: fdroiddata at 2e8653f777 (a clone beside this repo): `.gitlab/merge_request_templates/App inclusion.md` (the full-hash line 44, Reproducible Builds line 40, CI runners line 50), `CONTRIBUTING.md` (RFP line 11, squash line 173) and `.gitlab-ci.yml` (the jobs below; `fdroid build` at line 342, image `buildserver-trixie` at line 349). Checked again on 2026-12-29: the template is now `.gitlab/merge_request_templates/Default.md` (2026-12-14), so the line numbers above are the old file's; read it afresh before the request. The request waits for the tag `v0.1.0` and its GitHub release (`tools/check-version.sh v0.1.0` passes; the release holds `n62-0.1.0.apk`, signed with the owner's key).

**When (owner, 2026-12-29): about 2027-04-10.** F-Droid's Inclusion Policy (https://f-droid.org/docs/Inclusion_Policy/) asks for at least 6 months of active public development, unless the app is proven to have some users; our repository dates from 2026-10-10. Earlier only with users to point to (issues, feedback). By then the request is for the newest release: put its version, code and hash in the recipe, not v0.1.0's.

## 1. The fdroiddata merge request (gitlab.com/fdroid/fdroiddata)
1. Fork fdroiddata (public; the owner has the fork); keep its `master` untouched; make a branch `n62-add` (not protected). One app per MR.
2. Copy `fdroid/dev.n62.calc.yml` to `metadata/dev.n62.calc.yml`. The template wants **the full commit hash** in `commit:`, not the tag: put `git rev-parse v0.1.0^{commit}` there. Add nothing else (descriptions, screenshots and the icon come from `fastlane/` in our repo).
3. Run `fdroid readmeta`, `fdroid rewritemeta dev.n62.calc`, `fdroid checkupdates dev.n62.calc`, `fdroid lint dev.n62.calc` (fdroidserver from pip in a venv). **`rewritemeta` is required before the push**: the CI job of that name fails on any difference, and it strips our comments and rewraps the `apt-get` line, so the copy in fdroiddata differs from `fdroid/dev.n62.calc.yml` (the field order already matches, A97f1). All four ran on the draft once (README, 2026-10-11); `lint` only complained that the category is unknown in a scratch repo. `fdroid build -v -l` needs the build-server VM, which does not exist here: the CI is the first build. `UpdateCheckMode` keeps its pattern (`Tags ^v[0-9]+\.[0-9]+\.[0-9]+$`): `checkupdates` looks at the 5 newest tags only, so other tags (`deps-giac-*`) could hide a release (A253; `tools/check-version.sh` checks the line).
4. Title `New app: n62`, the `Default.md` template filled in: summary, why n62 (units, uncertainty, exact or rounded marks), screenshots, the licence GPL-3.0-or-later. Optionally file an RFP issue first (gitlab.com/fdroid/rfp) and link it. The Reproducible Builds box: unticked (owner, 2026-11-15; below), with the reason, which the template asks for. State openly that the code is written with an AI assistant; F-Droid's inclusion page and CONTRIBUTING.md had no rule against it on 2026-12-29.
5. Wait for the pipeline; fix what its jobs report in the same branch (squash is on). F-Droid's runners are free; if GitLab asks for a phone number or card, give nothing and say so in the MR.

**What the CI will be the first to test** (jobs of `.gitlab-ci.yml`, image `registry.gitlab.com/fdroid/fdroidserver:buildserver-trixie`):
- `checkupdates`: runs `fdroid checkupdates --auto` and fails on any `git diff`; the recipe must already read as checkupdates writes it (hash, `CurrentVersion`, `CurrentVersionCode`).
- `fdroid lint`, `fdroid rewritemeta`, schema validation: field order, the category "Calculator" (the template asks for narrow ones), `AuthorName`, the links.
- **`fdroid build`**: the first real build of everything in the recipe. Open points: `apt-get install emscripten=3.1.69+dfsg-3` finds that version in trixie and `build-wasm.sh` accepts the compiler (A96); the `--fetch-only` downloads in `prebuild` and the offline-or-not state of `build` (the reference says nothing on network in either phase, A97); the engine and Find-index steps within the job's time; `refresh-factors.mjs` reporting no difference (A60); Gradle's offline resolution; the system-emscripten wasm matching the release engine (measured, A145: it does not; [README.md](README.md)).

### The recipe as `rewritemeta` writes it (ready to paste)
`metadata/dev.n62.calc.yml`, from `tools/probes/fdroid-dryrun.sh` (2026-12-29). Put the tag's hash for `FULL-COMMIT-HASH-OF-THE-TAG`; for a later release its `versionName`, `versionCode` and `CurrentVersion…` too. The reasons for each line are comments in `fdroid/dev.n62.calc.yml`; `app/scripts/fdroid-recipe.test.ts` fails when the two differ.

```yaml
Categories:
  - Calculator
License: GPL-3.0-or-later
AuthorName: n62 contributors
WebSite: https://n62.dev/
SourceCode: https://github.com/n62-dev/n62
IssueTracker: https://github.com/n62-dev/n62/issues

AutoName: n62

RepoType: git
Repo: https://github.com/n62-dev/n62.git

Builds:
  - versionName: 0.1.0
    versionCode: 1
    commit: FULL-COMMIT-HASH-OF-THE-TAG
    subdir: android/app
    sudo:
      - apt-get update
      - apt-get install -y emscripten=3.1.69+dfsg-3 make patch gcc g++ m4 perl xz-utils
        bzip2 curl python3 pkg-config
      - echo "deb https://deb.debian.org/debian forky main" > /etc/apt/sources.list.d/forky.list
      - apt-get update
      - apt-get install -y -t forky nodejs npm
    gradle:
      - yes
    prebuild:
      - cd ../..
      - export N62_DL_DIR=/tmp/n62-dl
      - export N62_QALC_DL_DIR=/tmp/n62-qalc-dl
      - engine/giac/build-wasm.sh --fetch-only
      - engine/qalc/build-wasm.sh dev --fetch-only
      - cd app
      - npm ci
    scanignore:
      - app/node_modules/@capacitor/cli/assets/capacitor-cordova-android-plugins.tar.gz
    scandelete:
      - app/node_modules/
    build:
      - cd ../..
      - export N62_DL_DIR=/tmp/n62-dl
      - export N62_QALC_DL_DIR=/tmp/n62-qalc-dl
      - export EMSDK_DIR=system
      - export EMSCRIPTEN_PKG_VERSION=3.1.69+dfsg-3
      - engine/giac/build-wasm.sh
      - engine/qalc/build-wasm.sh dev
      - cd app
      - node ../tools/find-index/refresh-factors.mjs
      - npm run index
      - GIAC_OUT=../engine/giac/_out/gsl npm run build
      - npx cap sync android

AutoUpdateMode: Version
UpdateCheckMode: Tags ^v[0-9]+\.[0-9]+\.[0-9]+$
CurrentVersion: 0.1.0
CurrentVersionCode: 1
```

## 2. No IzzyOnDroid request (owner, 2026-12-29)
Its App Inclusion Policy (https://izzyondroid.org/docs/general/AppInclusionPolicy/, read 2026-12-29) rejects apps whose code is written in full or in part by generative AI; ours is, and the commits say so. Until F-Droid has the app, people get it from the GitHub release (Obtainium can follow it) or as the web app at https://n62.dev/.

## Decided 2026-11-15: no Reproducible Build at v0.1.0 (owner; decisions.md "F-Droid Reproducible Builds")
**The box stays unticked: F-Droid builds the APK itself and signs it with its own key.** The recipe has no Reproducible Build fields (A158). What the user sees: the F-Droid APK and ours (GitHub, signed with the key of `android/release-cert.sha256`) carry different signatures, so one does not update the other; moving between them means an uninstall, which clears the app's data (Android's own backup is off, A23). The template (line 40) says the box "can't be enabled later", so this holds for the app, not only for v0.1.0.

Why: A145 measured on 2026-11-14 (`tools/probes/fdroid-bits.sh`; [README.md](README.md)) that the engine the recipe builds is not the release engine: `setarch -R`, which the release build needs, is refused by podman's default seccomp profile, and the tree's path also changes 12 of 59 objects (9 without `setarch`); the Gradle output and the Vite bundle were never compared. A requested Reproducible Build would most likely fail F-Droid's CI.
