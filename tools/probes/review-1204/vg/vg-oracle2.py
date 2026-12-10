# SPDX-License-Identifier: GPL-3.0-or-later
# vg hunter (night review 2026-12-04): oracle for vg-4 (mpmath, 60 digits).
from mpmath import mp, cos, pi
mp.dps = 60
print("cos(4pi/3+1)", cos(4*pi/3+1))
print("10^2000 mod 6", pow(10, 2000, 6), "mod 360", pow(10, 2000, 360))
from mpmath import sin, radians
print("deg sin(1)", sin(radians(1)), "deg cos(1)", cos(radians(1)), "deg sin(10)", sin(radians(10)), "rad sin(1)", sin(1))
