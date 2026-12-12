# SPDX-License-Identifier: GPL-3.0-or-later
# Desktop keys note (sandra, 2026-12-12): checks the keys-mode place table (places.yaml) against spec/keyboard.yaml.
# Fails (exit 1) on: a keypad key with no place, digit or named key; a keyboard key (KeyboardEvent.code) given to two keypad
# keys (the numpad's signs and the F row included: every F1–F12 placed or kept free, a free one untaken); a place that is no KeyboardEvent.code we know; a mapped key that is also listed unmapped; a function key of rows 3–5
# off the left hand, or an operator off the right; a key the spec does not have. Prints the fit (keypad row → keyboard keys),
# every Shift layer reached as Shift + the key, and what is left unmapped. No two-letter codes, no timeouts.
# Usage: python3 -I check-places.py <places.yaml> <spec/keyboard.yaml>
import re
import sys
import yaml

places = yaml.safe_load(open(sys.argv[1], encoding="utf-8"))
spec = yaml.safe_load(open(sys.argv[2], encoding="utf-8"))
keys = {k["id"]: k for k in spec["keys"]}
errors = []
CODE = re.compile(r"^(Key[A-Z]|Digit\d|Numpad\w+|F\d{1,2}|Backquote|Minus|Equal|Backspace|Tab|BracketLeft|BracketRight|Backslash|"
                  r"CapsLock|Semicolon|Quote|Enter|Shift|IntlBackslash|Comma|Period|Slash|Space|Escape|Arrow(Left|Right|Up|Down))$")
taken = {}
unmapped = set(places["unmapped"])

def take(code, kid):
    if not CODE.match(code):
        errors.append(f"{kid}: '{code}' is no KeyboardEvent.code")
    if code in taken:
        errors.append(f"{kid}: {code} is also {taken[code]}")
    if code in unmapped:
        errors.append(f"{kid}: {code} is listed unmapped too")
    taken[code] = kid

for kid, e in places["keys"].items():
    if kid not in keys:
        errors.append(f"{kid}: no such key in the spec")
        continue
    if "place" in e:
        take(e["place"], kid)
        if "also" in e:
            take(e["also"], kid)
    elif "digit" in e:
        take(f"Digit{e['digit']}", kid)
        take(f"Numpad{e['digit']}", kid)
    if any(CODE.match(b) for b in e.get("by", [])):
        for b in e["by"]:
            if CODE.match(b):
                take(b, kid)
    if "place" not in e and "digit" not in e and not e.get("by"):
        errors.append(f"{kid}: neither place, digit nor by")
for act, code in places.get("actions", {}).items():
    take(code, f"action {act}")
for code in places.get("free", []):
    if code in taken:
        errors.append(f"{code} is kept free but is {taken[code]}")
fkeys = {f"F{i}" for i in range(1, 13)}
for f in sorted(fkeys - set(taken) - set(places.get("free", [])), key=lambda x: int(x[1:])):
    errors.append(f"{f}: the F row is neither placed nor kept free")
for code, kid in places.get("numpad", {}).items():
    if kid not in keys:
        errors.append(f"{code}: no such key {kid}")
    take(code, kid)
for kid in keys:
    if kid not in places["keys"]:
        errors.append(f"{kid}: not placed")

# the hands: rows 3–5's function keys on the left; the operator column and xʸ on the right
fn = [k for k, v in keys.items() if v["row"] in (3, 4, 5) and v["cls"] == "fn" and k != "pow"]
ops = ["pow", "div", "mul", "sub", "add"]
for k in fn:
    p = places["keys"][k].get("place")
    if p and p.startswith("Key") and p not in places["left"]:
        errors.append(f"{k}: a function key off the left hand ({p})")
for k in ops:
    p = places["keys"][k].get("place")
    if p not in places["right"]:
        errors.append(f"{k}: an operator off the right hand ({p})")
# the arrows are h j k l
if [places["keys"][d]["place"] for d in ("left", "down", "up", "right")] != ["KeyH", "KeyJ", "KeyK", "KeyL"]:
    errors.append("the arrows are not h j k l")
letters = [c for c in taken if c.startswith("Key")]
print(f"{len(places['keys'])} keypad keys placed; {len(letters)} of 26 letter keys used; {len(taken)} keyboard keys in all")
print("\nthe fit (keypad row: keyboard keys in order)")
rows = {}
for kid, v in keys.items():
    e = places["keys"][kid]
    where = e.get("place") or (f"digit {e['digit']}" if "digit" in e else "/".join(e["by"]))
    rows.setdefault(v["row"], []).append(f"{kid}={where}")
for r in sorted(rows):
    print(f"  row {r}: " + ", ".join(rows[r]))
shift_layers = [k for k, v in keys.items() if "shift" in v and "digit" not in places["keys"][k]]
print(f"\nShift + the key reaches {len(shift_layers)} Shift layers; Shift + a number-row digit {sum(1 for k in keys if 'digit' in places['keys'][k] and 'shift' in keys[k])} more")
print(f"unmapped (type their character as today): {' '.join(sorted(unmapped))}")
free = [f"Key{c}" for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ" if f"Key{c}" not in taken]
print("the F row: " + ", ".join(f"F{i}={taken.get(f'F{i}', 'free')}" for i in range(1, 13)))
print(f"letter keys left free: {' '.join(free) if free else 'none'}")
if errors:
    print("\nFAILED:")
    for e in errors:
        print("  " + e)
    sys.exit(1)
print("\nOK: every keypad key has one place, no keyboard key holds two, functions left, operators right, hjkl the arrows")
