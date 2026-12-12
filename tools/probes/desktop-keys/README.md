<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Probes of the desktop keys note (sandra, 2026-12-12)

The probes of [docs/archive/desktop-keys-2026-12-12.md](../../../docs/archive/desktop-keys-2026-12-12.md) (rules section 9). They are read-only, and none needs the host-cpu lock.

- **`check-places.py`** checks the keys-mode place table (`places.yaml`) against `spec/keyboard.yaml`.
  - It checks that every keypad key is placed, that no keyboard code is used twice, that the functions sit on the left hand and the operators on the right, and that hjkl are the arrows; that every F1-F12 is placed or kept free, and F6 stays free.
  - It prints the fit, row by row.
  - It exits 1 on a breach.
  - Run: `python3 -I check-places.py places.yaml <repo>/spec/keyboard.yaml`
- **`letter-tests.mjs`** lists the e2e calls that would change meaning in keys mode: letters typed, Alt/Shift + letter, Escape presses, and files that mix hardware keys with round-pad taps.
  - Run: `node letter-tests.mjs <repo>/app/test`
- **`wincalc-keys.py`** extracts Windows Calculator's function keys from its open-source resources. Download the file first, as the script's header says.
