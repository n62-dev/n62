#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n9: sqrt of the inverse of an odd power of a negative constant (Giac writes sqrt(1/b^3) as 1/sqrt(b^3)), with facts,
# its neighbours, Home then CAS; plus the special-function refusals of batch P (Ci, Ei near 0, Psi(1+h)+gamma).
P=$(dirname "$(readlink -f "$0")")
I=('sqrt(1/(pi-4)^3)' 'sqrt(1/(1-sqrt(2))^3)' 'sqrt(2/(pi-4)^3)' 'sqrt(1/sin(4)^3)' 'sqrt(1/(pi-4)^5)' 'sqrt(1/(pi-4))' '(1/(pi-4)^3)^(1/2)'
 '(1/(pi-4)^3)^(1/4)' '(1/(pi-4)^3)^(3/2)' 'sqrt(1/(-2)^3)' 'sqrt((pi-4)^(-3))' 'sqrt(1/(pi-4)^3)*sqrt((pi-4)^3)' 'sqrt(1/(pi-4)^3)^2' 'surd(1/(pi-4)^3,2)'
 'Ci(10^-20)' 'Ei(10^-20)' 'Ci(10^-10)' 'Ei(-10^-20)' 'Psi(1+10^-20)+euler_gamma' 'Gamma(-2+10^-20)' 'Gamma(-2+10^-10)' 'product(1/(k-2),k,1,4)' '1/0')
FACTS=1 "$P/run.sh" "${I[@]}"
MODE=cas FACTS=1 "$P/run.sh" 'sqrt(1/(pi-4)^3)' 'evalf(sqrt(1/(pi-4)^3))' 'sqrt(1/(1-sqrt(2))^3)' 'simplify(sqrt(1/(pi-4)^3))'
MODE=raw "$P/run.sh" 'sqrt(1/(pi-4)^3)' 'evalf(sqrt(1/(pi-4)^3),30)' 'sqrt(evalf(1/(pi-4)^3,30))' 'evalf(Ci(10^-20),30)' 'evalf(Ei(10^-20),30)'
