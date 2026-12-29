<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/wordmark/n62_wordmark_light.svg">
    <img alt="n62" src="logo/wordmark/n62_wordmark_dark.svg" width="320">
  </picture>
</p>

# n62: a graphing calculator with units and uncertainty

## Abstract

n62 is a free graphing calculator with computer algebra, for Android and the browser. It follows the key layout of the HP Prime G2
and adds physical units, measurement uncertainty and a mark on each number that states whether it is exact. It works offline.
The web version runs at <a href="https://n62.dev/">n62.dev</a>; the Android release on F-Droid is in preparation.

<!-- Screenshots: the same files F-Droid shows (backlog R3); taken on the Fairphone 6, 2026-11-23. Retake when the look changes. -->
<p align="center">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1.png" width="240" alt="Home: a pendulum's period, and g from its measured swing">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2.png" width="240" alt="A damped oscillation between its two envelopes">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3.png" width="240" alt="The units view: g from a measured pendulum, 9.811 ± 0.053 m/s²">
</p>

## 1. Purpose

Calculators usually show a rounded number in the same way as an exact one, and leave units and measurement errors to the user.
n62 is intended for everyday engineering calculations in which these three things matter. The familiar key layout is kept so that
users of such calculators do not have to learn a new one.

## 2. Function

Expressions are entered as they are written in a textbook. The calculator evaluates them numerically or symbolically, plots
functions and solves equations. Quantities can be entered with their units and converted, and the physical constants carry their
CODATA values. A value given with a ± passes its uncertainty on to the result.

Results are shown with up to 30 digits. The mark `=` means that the number is exact, `≈` that it is rounded, and `⚠` that it could
not be checked. A result that is reused or copied keeps its full value, not only the digits on the screen.

## 3. Verification

Calculations are performed by the computer algebra system Giac. Changes are tested against a stored set of answers, whose expected
values are derived by hand or computed independently of the engine. The number of cases and the open ones are listed in
[tests/golden/README.md](tests/golden/README.md). Corrections to Giac are sent to its author and documented in
[engine/giac/patches/README.md](engine/giac/patches/README.md).

## 4. Data and privacy

All calculations run on the device, and nothing about them is sent anywhere. The Android app has no network access. Details are
in [PRIVACY.md](PRIVACY.md). On an iPhone or iPad, the web version should be added to the Home Screen, because Safari may otherwise
delete its data after about a week without a visit.

## 5. Status

Version 0.1.0 is in preparation. A separate view for units and input from a PC keyboard are planned next, followed by statistics,
more plot types and an iOS version. Open work is recorded in [docs/backlog.md](docs/backlog.md).

## 6. Build

The engine is compiled to WebAssembly with Emscripten; the app is written in TypeScript with Svelte and packaged for Android with
Capacitor. The structure is described in [docs/04-architecture.md](docs/04-architecture.md).

```bash
engine/giac/build-wasm.sh          # the maths engine → WebAssembly (needs emsdk)
cd app && npm ci && npm run dev    # open http://localhost:5173
./build.sh                         # from the repository root: the Android app → dist/n62.apk
```

## 7. Contributing

Bug reports and ideas can be submitted as an [issue](https://github.com/n62-dev/n62/issues/new/choose). Code contributions are
described in [CONTRIBUTING.md](CONTRIBUTING.md). The project is clean-room: it uses no HP code, firmware or artwork. Every commit
needs a DCO sign-off (`git commit -s`).

## 8. Licence and credits

Copyright © 2026 n62 contributors. [GPL-3.0-or-later](LICENSE). n62 is built on
[Giac](https://xcas.univ-grenoble-alpes.fr/) by Bernard Parisse and Renée De Graeve, and on
[GSL](https://www.gnu.org/software/gsl/), [GMP](https://gmplib.org/), [MPFR](https://www.mpfr.org/),
[libqalculate](https://qalculate.github.io/), [MathLive](https://mathlive.io/), [JSXGraph](https://jsxgraph.org/),
[Svelte](https://svelte.dev/) and [Capacitor](https://capacitorjs.com/). Versions, licences and notices are listed in
[THIRD_PARTY.md](THIRD_PARTY.md), the licence texts in [LICENSES/](LICENSES/).

Not affiliated with HP Inc. or Moravia Consulting. HP and HP Prime are trademarks of HP Inc., named only to describe the key layout.
