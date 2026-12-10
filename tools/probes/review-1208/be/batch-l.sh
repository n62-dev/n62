#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt batch L: sums whose range holds a pole of the term (an undefined term: no value), beside controls.
P=$(dirname "$(readlink -f "$0")")
L=('sum(1/k^2,k,0,inf)' 'sum(1/k^2,k,-inf,inf)' 'sum(1/(k^2-1),k,0,inf)' 'sum(1/(k^2-1),k,2,inf)' 'sum(1/(k*(k-3)),k,1,inf)' \
 'sum((-1)^k/k,k,-inf,inf)' 'sum(1/(k-1/2)^2,k,-inf,inf)' 'sum(1/(k-3),k,1,5)' 'sum(1/(k^2-4),k,1,10)' 'sum(1/(k-3)^2,k,1,inf)' 'product(1/(k-2),k,1,4)' \
 'sum(1/k,k,-3,3)' 'sum(k/(k^2-9),k,0,inf)' 'sum(1/((k-2)*(k+1)),k,3,inf)')
"$P/run.sh" "${L[@]}"
MODE=cas "$P/run.sh" "${L[@]}"
