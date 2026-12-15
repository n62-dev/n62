#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n7: the discrete icdfs patch 0089 left on Giac's double path (geometric, negbinomial) in their tails, Home and CAS.
P=$(dirname "$(readlink -f "$0")")
I=('geometric_icdf(1/2,1-10^-20)' 'geometric_icdf(1/2,1-10^-15)' 'geometric_icdf(1/2,10^-30)' 'geometric_icdf(1/3,1/3)' 'geometric_icdf(1/2,3/4)' 'geometric_icdf(10^-20,1/2)'
 'negbinomial_icdf(3,1/2,1-10^-20)' 'negbinomial_icdf(3,1/2,1/8)' 'negbinomial_icdf(3,1/2,10^-30)' 'geometric_cdf(1/2,67)')
FACTS=1 "$P/run.sh" "${I[@]}"
MODE=raw "$P/run.sh" "${I[@]}"
