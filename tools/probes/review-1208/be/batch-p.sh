#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt batch P: special functions Giac keeps symbolic and evaluates in MPFR (the agreement check trusts them), at edges.
P=$(dirname "$(readlink -f "$0")")
FACTS=1 "$P/run.sh" 'Zeta(1+10^-20)' 'Zeta(-2+10^-20)' 'Psi(10^-20)' 'Ci(10^-20)' 'Ei(10^-20)' 'Si(10^-20)' 'Gamma(10^-20)' 'Gamma(-2+10^-20)' \
 'LambertW(-10^-20)' 'LambertW(10^100)' 'LambertW(-1/e+10^-20)' 'Beta(10^-20,1)' 'erf(5)' 'erfc(-5)' 'Zeta(2+10^-20)-pi^2/6' 'Psi(1+10^-20)+euler_gamma' \
 'lgamma(10^-20)' 'Gamma(171.5)' 'Gamma(1/3)^3' 'LambertW(-1/e+10^-16)' 'LambertW(-1/e+10^-14)' 'LambertW(-1/e+10^-15)'
