<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/wordmark/n62_wordmark_light.svg">
    <img alt="n62" src="logo/wordmark/n62_wordmark_dark.svg" width="320">
  </picture>
</p>

<p align="center">
  <b>Graphing calculator</b><br>
  A graphing calculator with the key layout of the HP Prime G2. It also does units and ± uncertainty.<br>
  Free, offline and open source.
</p>

<p align="center">
  <b><a href="https://n62.dev/">▶ Try it in your browser</a></b> · Android: F-Droid release coming soon
</p>

<!-- Screenshots: the same files F-Droid shows (backlog R3); taken on the Fairphone 6, 2026-11-23. Retake when the look changes. -->
<p align="center">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1.png" width="240" alt="Home: a pendulum's period, and g from its measured swing">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2.png" width="240" alt="A damped oscillation between its two envelopes">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3.png" width="240" alt="The units view: g from a measured pendulum, 9.811 ± 0.053 m/s²">
</p>

> On iPhone or iPad, add it to your Home Screen, or Safari may delete its data after about a week without a visit.

## What it does

- Type a quantity with its unit and convert it; the physical constants are CODATA's.
- Give a value a ± and it carries through the calculation.
- `=` means exact, `≈` means rounded, `⚠` means it couldn't be checked. Up to 30 digits.
- A result you reuse keeps its full value; Copy and Share too.

## Testing

Every change re-runs the stored answers against values computed independently of the engine. The counts and the open cases: [tests/golden/README.md](tests/golden/README.md). The fixes we send to Giac's author: [engine/giac/patches/README.md](engine/giac/patches/README.md).

## Coming next

- A Units app.
- Use from a PC keyboard.
- Later: statistics, more plot types, iOS.

The details: [the task list](docs/backlog.md).

## Build it yourself

```bash
engine/giac/build-wasm.sh          # the maths engine → WebAssembly (needs emsdk)
cd app && npm ci && npm run dev    # open http://localhost:5173
./build.sh                         # the Android app → dist/n62.apk
```

How it works inside: [docs/04-architecture.md](docs/04-architecture.md).

## Built on

[Giac](https://xcas.univ-grenoble-alpes.fr/), the computer algebra system by Bernard Parisse and Renée De Graeve. Also [GSL](https://www.gnu.org/software/gsl/), [GMP](https://gmplib.org/), [MPFR](https://www.mpfr.org/), [libqalculate](https://qalculate.github.io/), [MathLive](https://mathlive.io/), [JSXGraph](https://jsxgraph.org/), [Svelte](https://svelte.dev/) and [Capacitor](https://capacitorjs.com/). Versions and licences: [THIRD_PARTY.md](THIRD_PARTY.md).

## Contributing

Bug reports and ideas are welcome: [open an issue](https://github.com/n62-dev/n62/issues/new/choose). For code, see [CONTRIBUTING.md](CONTRIBUTING.md). The project is clean-room (no HP code, firmware or artwork), and every commit needs a DCO sign-off (`git commit -s`).

## License

Copyright © 2026 n62 contributors. [GPL-3.0-or-later](LICENSE); the licence texts of the parts it ships are in [LICENSES/](LICENSES/), their notices in [THIRD_PARTY.md](THIRD_PARTY.md). What the app stores and sends (nothing leaves the device): [PRIVACY.md](PRIVACY.md).

---

<sub>Not affiliated with HP Inc. or Moravia Consulting. HP and HP Prime are trademarks of HP Inc., named only to describe the key layout.</sub>
