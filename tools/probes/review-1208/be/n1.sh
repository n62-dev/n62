#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n1: neighbours of patches 0087/0088 (sign of a root / exp of a constant with a non-real value), Home then raw Giac.
P=$(dirname "$(readlink -f "$0")")
I=('sign(sqrt(sin(4)))' 'sign(exp(sqrt(sin(4))))' '0^sqrt(sin(4))' '0^exp(sqrt(sin(4)))' '0^(1+i)' '0^exp(2*sqrt(sin(4)))'
 'abs(exp(sqrt(sin(4))))' 'abs(exp(4*sqrt(sin(4))))' 'ln(exp(4*sqrt(sin(4))))' 'ln(exp(sqrt(-16)))' 'sqrt(exp(8*sqrt(sin(4))))'
 'sign(sqrt(1-sqrt(2))*sqrt(1-sqrt(3)))' 'sqrt(1-sqrt(2))*sqrt(1-sqrt(3))' 'sign((pi-4)^(3/2))' 'sign((pi-4)^(-1/2))'
 'abs(sqrt(sin(4)))' 'sqrt(sqrt(sin(4))^2)' 'sqrt(sqrt(sin(4))^4)' 'exp(sqrt(sin(4)))^2' '(sqrt(sin(4))^2)^(1/2)'
 '0^(sqrt(2)-1)' '0^(1-sqrt(2))' '0^(i*sqrt(2))' '0^exp(i)' '0^exp(2*i)' '0^(exp(sqrt(2-pi)))' '0^0.5' '0^(-0.5)'
 'sign(exp(ln(-2)))' 'sign(exp(ln(-1)/2))' 'sign(exp(asin(2)))' 'sign(exp(acos(2)))' 'sign(sqrt(asin(2)))'
 'abs(sqrt(-pi)^3)' 'sqrt(-pi)^3/abs(sqrt(-pi)^3)')
"$P/run.sh" "${I[@]}"
MODE=raw "$P/run.sh" "${I[@]}"
