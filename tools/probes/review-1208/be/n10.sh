#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n10: neighbours of sqrt(1/b^3) for a negative constant b (powers, quotients, a stored name, subst, ln) with facts.
P=$(dirname "$(readlink -f "$0")")
FACTS=1 "$P/run.sh" '1/sqrt(1/(pi-4)^3)' 'ln(1/(pi-4)^3)' 'sqrt(1/(sqrt(2)-2)^3)' 'sqrt(1/(pi-4)^7)' '(pi-4)^(-3/2)' 'sqrt((pi-4)^3)' 'sqrt(1/(pi-4)^2)' \
 'subst(sqrt(1/x^3),x=pi-4)' 'a:=1-sqrt(2)' 'sqrt(1/a^3)' 'sqrt(5/a^3)' 'conj(sqrt(a))' 'sqrt(1/(e-3)^3)' 'sqrt(4/(pi-4)^3)' 'sqrt((pi-4)^-3*2)'
