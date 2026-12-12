# SPDX-License-Identifier: GPL-3.0-or-later
# Desktop keys note (sandra, 2026-12-12): the keyboard keys of Windows Calculator's scientific functions, read from its
# open-source resources (MIT; github.com/microsoft/calculator, main, read 2026-12-12). Download first, into scratch space:
#   curl -sfL -o Resources.resw https://raw.githubusercontent.com/microsoft/calculator/main/src/Calculator/Resources/en-US/Resources.resw
# Usage: python3 -I wincalc-keys.py Resources.resw
import re
import sys

text = open(sys.argv[1], encoding="utf-8").read()
pat = r'<data name="([a-zA-Z0-9]+)\.\[using:CalculatorApp\.Common\]KeyboardShortcutManager\.(\w+)"[^>]*>\s*<value>([^<]*)</value>'
WANT = ("sin", "cos", "tan", "log", "Root", "power", "invert", "pi", "exp", "abs", "factorial", "negate")
for name, kind, value in re.findall(pat, text):
    if any(w in name for w in WANT):
        print(f"{name:20} {kind:28} {value!r}")
