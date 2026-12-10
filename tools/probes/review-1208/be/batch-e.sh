#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt batch E: inverse of a function simplified away (principal ranges), roots of squares, abs of powers (patches 0073, 0075's kind).
P=$(dirname "$(readlink -f "$0")")
L=('sqrt((-1-i)^2)' '((-1-i)^2)^(1/2)' 'sqrt((1-sqrt(3))^2)' '((-8)^2)^(1/3)' '((-1)^(1/3))^6' 'ln(exp(4*i))' 'ln(exp(10*i))' 'ln(exp(1+4*i))' \
 'asin(sin(2))' 'acos(cos(-1))' 'atan(tan(2))' 'asin(sin(4))' 'acos(cos(7))' 'atan(tan(pi*3/4))' 'asinh(sinh(2+4*i))' 'acosh(cosh(-2))' 'atanh(tanh(1+2*i))' \
 'abs(2^(asin(pi)))' 'abs(exp(asin(pi))^2)' 'abs(sqrt(exp(asin(pi))))' 'abs(exp(i*asin(pi)))' '(exp(2*pi*i/3))^(3/2)' 'sqrt(exp(3*i))^2' '(i^i)^i' \
 'exp(ln(-2)*3/2)' '(-2)^(3/2)' '((-2)^3)^(1/2)' '((-2)^(1/2))^3' 'conj(sqrt(-2+0*i))' 're(ln(-1-i))' 'im(ln(-1-i))')
"$P/run.sh" "${L[@]}"
MODE=cas "$P/run.sh" "${L[@]}"
