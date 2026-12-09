#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n8: conj, re, im of a constant whose value is non-real with no literal i (roots, logs, inverse trig of negative or
# out-of-range constants), Home then CAS; and the sign errors' neighbours that a user meets without typing sign.
P=$(dirname "$(readlink -f "$0")")
I=('conj((pi-4)^(-1/2))' 'conj(sqrt(pi-4))' 'conj(sqrt(sin(4)))' 'conj(1/sqrt(sin(4)))' 'conj((pi-4)^(1/4))' 'conj(ln(pi-4))' 'conj(asin(pi))' 'conj(acos(2))'
 'conj(sqrt(-2))' 'conj(sqrt(2-pi))' 'conj(exp(sqrt(sin(4))))' 'conj(log10(1-sqrt(2)))' 'conj((1-sqrt(2))^(1/2))' 're(sqrt(2-pi)*(1+i))' 'im(conj(sqrt(2-pi)))'
 'conj(sqrt(pi-4))*sqrt(pi-4)' 'abs(sqrt(pi-4))^2' 'conj(sqrt(pi-4)+1)' 'conj([sqrt(pi-4),1])' 'conj(sqrt(1-sqrt(2))*2)' 'conj(atanh(2))' 'conj(acosh(1/2))'
 '0^(1/sqrt(sin(4)))' '0^(sin(4)^(-1/2))' '0^((2-pi)^(-1/2)*(3-pi)^(-1/2))' '0^((pi-4)^(-1/4))' 'sign((pi-4)^(-1/2))' 'sign(sin(4)^(-3/2))' 'sign((pi-4)^(-1/4))')
FACTS=1 "$P/run.sh" "${I[@]}"
MODE=cas "$P/run.sh" 'conj(sqrt(pi-4))' 'conj((pi-4)^(-1/2))' 'evalf(conj(sqrt(pi-4)))' 'conj(evalf(sqrt(pi-4)))' 'transpose(conj([[sqrt(pi-4)]]))' 'trn([[sqrt(pi-4),1]])'
