#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt batch D: patch 0057's identities (ln, sqrt of an inverse) in neighbouring forms: a quotient, a power, a root.
P=$(dirname "$(readlink -f "$0")")
L=('sqrt(2/(pi-4))' 'ln(2/(1-sqrt(2)))' '(1/(pi-4))^(1/3)' 'sqrt((pi-4)^(-3))' 'sqrt(1/(pi-4)^3)' 'sqrt(pi/(pi-4))' \
 'ln(e/(1-sqrt(2)))' 'ln((1-sqrt(2))^(-1))' 'ln((1-sqrt(2))^(-3))' 'surd(1/(pi-4),3)' '(2/(pi-4))^(1/4)' 'sqrt(sqrt(2)/(1-sqrt(2)))' \
 'ln(1/(1-sqrt(2))^2)' 'sqrt(1/(1-sqrt(2))^3)' 'ln(sqrt(2)-2)' 'ln(-1/sqrt(2))' 'sqrt(-1/sqrt(3))' '(1/(1-sqrt(2)))^(3/2)' 'log10(1/(1-sqrt(2)))' 'acosh(1/(1-sqrt(2)))')
"$P/run.sh" "${L[@]}"
MODE=cas "$P/run.sh" "${L[@]}"
