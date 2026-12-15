# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n12: whole-k products and sums (Giac's sum rounds non-whole bounds inwards; Karr's rule for an empty range:
# sum_{a}^{b} = -sum_{b+1}^{a-1} when b < a-1), and the Solve roots, derived by hand where closed.
from fractions import Fraction as F
from math import prod
print("product(k,k,1,5/2) whole k 1..2 =", prod(range(1, 3)), "; sum(k,k,1,5/2) =", sum(range(1, 3)))
print("product(1+1/k,k,1,10) =", prod(F(k + 1, k) for k in range(1, 11)), "; product(k,k,1,3) (pi, sqrt(10) inwards) =", prod(range(1, 4)))
print("product(2,k,1,3) =", 2**3, "; product(k,k,1,2) for 1/2..5/2 inwards =", prod(range(1, 3)))
print("int(t,t,0,x)=2: x = 2 (or -2); int(1/t,t,1,x)=1: x = e; int(1/sqrt(t),t,0,x)=2: x = 1; product(k,k,1,x)=24: x = 4")
print("int(1/t^2,t,-1,x)=0: no root (diverges at t=0 for x >= 0, and -1/x-1 = 0 needs x = -1 where the integral is 0: x = -1 is a root)")
print("int(1/(t-2),t,0,x)=-1: for x < 2, ln|x-2| - ln 2 = -1 -> x = 2-2/e =", 2 - 2 / 2.718281828459045)
