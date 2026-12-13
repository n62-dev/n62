<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Probes of the desktop keys note (sandra, 2026-12-12)

The probes of [docs/archive/desktop-keys-2026-12-12.md](../../../docs/archive/desktop-keys-2026-12-12.md) (rules section 9). They are read-only, and none needs the host-cpu lock.

- **The place table and its checker** (`places.yaml`, `check-places.py`) moved (R1013): the table is `spec/keyboard.yaml` `desktop:` (`place:`, `digit:`, `by:`, `actionPlaces:`, `numpad:`, `free:`, `unmapped:`), the checks are `app/src/keyboard/desktopPlaces.test.ts`, and `spec/layout-lock.yaml` `places:` pins it.
- **`letter-tests.mjs`** lists the e2e calls that would change meaning in keys mode: letters typed, Alt/Shift + letter, Escape presses, and files that mix hardware keys with round-pad taps.
  - Run: `node letter-tests.mjs <repo>/app/test`
- **`wincalc-keys.py`** extracts Windows Calculator's function keys from its open-source resources. Download the file first, as the script's header says.
