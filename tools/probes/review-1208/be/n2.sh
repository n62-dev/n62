#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n2: patch 0089 (binomial_icdf, poisson_icdf exact): ties with the cdf, ends, parameters at their edges, large n.
P=$(dirname "$(readlink -f "$0")")
I=('binomial_icdf(1,1/2,1/2)' 'binomial_icdf(1,0.5,0.5)' 'binomial_icdf(3,1/2,1/8)' 'binomial_icdf(3,1/2,1/2)' 'binomial_icdf(3,1/2,7/8)'
 'binomial_icdf(5,1/3,112/243)' 'binomial_icdf(5,1/3,0.4609053497942)' 'binomial_icdf(5,1/3,0.4609053497943)' 'binomial_icdf(5,0.1,0.59049)'
 'binomial_icdf(10,0.5,0.5)' 'binomial_icdf(10,0.3,0)' 'binomial_icdf(10,0.3,1)' 'binomial_icdf(10,0,0.5)' 'binomial_icdf(10,1,0.5)' 'binomial_icdf(10,1,0)'
 'binomial_icdf(1000,1/2,10^-30)' 'binomial_icdf(1000,1/2,1-10^-17)' 'binomial_icdf(10,0.5,1.5)' 'binomial_icdf(10,1.5,0.5)' 'binomial_icdf(10.5,0.5,0.5)'
 'binomial_icdf(2,sqrt(2)/2,1/2)' 'binomial_icdf(2,1/sqrt(2),1-sqrt(2)+1/2)' 'binomial_icdf(4,1/2,11/16)'
 'poisson_icdf(1,exp(-1))' 'poisson_icdf(1,2*exp(-1))' 'poisson_icdf(0,0.5)' 'poisson_icdf(2,0)' 'poisson_icdf(2,1)' 'poisson_icdf(-1,0.5)'
 'poisson_icdf(10,1-10^-20)' 'poisson_icdf(1000,1-10^-15)' 'poisson_icdf(200000,0.5)' 'binomial_icdf(1000000,1/2,1/2)' 'poisson_icdf(2,1/2)' 'poisson_icdf(ln(2),1/2)')
TMO=400 "$P/run.sh" "${I[@]}"
