#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n4: sign of a negative-exponent root of a negative constant (patch 0087's neighbour) and what reads that sign.
P=$(dirname "$(readlink -f "$0")")
I=('(pi-4)^(-1/2)' 'sign((pi-4)^(-1/2))' 'sign(1/sqrt(pi-4))' 'sign((pi-4)^(-3/2))' 'abs((pi-4)^(-1/2))' 'abs(1/sqrt(pi-4))'
 '0^((pi-4)^(-1/2))' 'sqrt(((pi-4)^(-1/2))^2)' 'sign((pi-4)^(1/4))' 'sign((pi-4)^(-1/4))' 'sign(sin(4)^(-1/2))' 'abs(sin(4)^(-1/2))'
 'sign(sin(4)^(5/2))' 'sign(exp(-sqrt(sin(4))))' 'ln((pi-4)^(-1/2))' '((pi-4)^(-1/2))^2' '((pi-4)^(-2))^(-1/2)' 'sign(sqrt(pi-4)^(-1))'
 'sign(sqrt(pi-4)*sqrt(pi-4))' 'abs(sin(4)^(-3/2))' 'sign(sin(4)^(-3/2))' 're((pi-4)^(-1/2))' 'im((pi-4)^(-1/2))' 'arg((pi-4)^(-1/2))'
 'sign((pi-4)^(-1/2))*abs((pi-4)^(-1/2))' 'sign((2-pi)^(-1/2)*(3-pi)^(-1/2))' 'conj((pi-4)^(-1/2))')
FACTS=1 "$P/run.sh" "${I[@]}"
MODE=raw "$P/run.sh" "${I[@]}"
MODE=cas "$P/run.sh" 'sign((pi-4)^(-1/2))' 'abs((pi-4)^(-1/2))' 'evalf(sign((pi-4)^(-1/2)))'
