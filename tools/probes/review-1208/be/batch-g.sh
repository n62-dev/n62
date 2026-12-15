#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt batch G: integer edges beside patches 0062, 0065, 0072; decisions at a near-tie (sqrt(N^2+N) = N + 1/2 - 1/(8N) + …).
P=$(dirname "$(readlink -f "$0")")
"$P/run.sh" 'bitand(-2,-2^70)' 'bitor(-3,2^70+1)' 'bitxor(-2^70,5)' 'hamdist(-2^70,-1)' 'hamdist(5,-3)' 'lcm(-2^70,-3)' 'gcd(-2^70,6)' \
 'powmod(-2,3,5)' 'powmod(2,-1,7)' 'round(sqrt(10^40+10^20))' 'floor(2*sqrt(10^40+10^20))' 'ceil(sqrt(10^40+10^20)-1/2)' \
 'round(sqrt(10^80+10^40))' 'floor(2*sqrt(10^80+10^40))' 'round(sqrt(10^24+10^12))' 'floor(10^30*(sqrt(10^40+10^20)-10^20))' \
 'sign(sqrt(10^40+10^20)-10^20-1/2)' 'round(sqrt(10^40+10^20),2)' 'iPart(2*sqrt(10^40+10^20))' 'floor(log10(10^50-1))' 'ceil(log2(2^100+1))' \
 'floor(log(10^30+1,10))' 'irem(floor(2*sqrt(10^40+10^20)),2)'
