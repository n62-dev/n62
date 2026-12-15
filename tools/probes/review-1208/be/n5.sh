#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n5: patch 0089 with decimal arguments in CAS (doubles) at a tie with the cdf, and its neighbours in Home; DEG/approx leaks.
P=$(dirname "$(readlink -f "$0")")
I=('binomial_icdf(10,0.1,0.3486784401)' 'binomial_icdf(5,0.1,0.59049)' 'binomial_icdf(2,0.3,0.49)' 'binomial_icdf(2,0.7,0.09)' 'binomial_icdf(3,0.1,0.729)'
 'binomial_icdf(2,0.1,0.81)' 'binomial_icdf(4,0.5,0.6875)' 'poisson_icdf(0.5,0.5)' 'binomial_cdf(10,0.1,0)' 'approx(binomial_icdf(2,0.3,0.49))')
FACTS=1 MODE=cas "$P/run.sh" "${I[@]}"
FACTS=1 "$P/run.sh" "${I[@]}"
