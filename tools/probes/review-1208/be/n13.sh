#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n13: more real-variable rules on constants with a non-real value and no literal i: abs of sums, comparisons,
# floor and round, max, sqrt of a square, Home with facts.
P=$(dirname "$(readlink -f "$0")")
FACTS=1 "$P/run.sh" 'abs(sqrt(pi-4)+1)' 'abs(ln(pi-4))' 'abs(asin(pi))' 'abs(sqrt(pi-4)-sqrt(2-pi))' 'sqrt(sqrt(pi-4)^2)' 'abs(sqrt(pi-4)^3)' \
 'sqrt(pi-4)>0' 'sqrt(pi-4)<1' 'max(sqrt(pi-4),1)' 'floor(sqrt(pi-4))' 'round(asin(pi))' 'abs(exp(sqrt(pi-4)))' 'abs(1/(sqrt(pi-4)+1))' \
 'arg(sqrt(pi-4)+1)' 'abs(sqrt(pi-4)*i+1)' 'sign(sqrt(pi-4)+1)' 'when(sqrt(pi-4)>0,1,2)' 'sqrt(pi-4)==sqrt(4-pi)*i'
