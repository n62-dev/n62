#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n12: patch 0086 (product with bounds that are not whole) beside sum, and G607 (Solve with the unknown in a bound),
# through the real engine host; the guard is checked in the same command as each node run.
ROOT=$(git -C "$(dirname "$(readlink -f "$0")")" rev-parse --show-toplevel)
P=$(dirname "$(readlink -f "$0")")
FACTS=1 "$P/run.sh" 'product(k,k,1,5/2)' 'sum(k,k,1,5/2)' 'product(k,k,5/2,1)' 'sum(k,k,5/2,1)' 'product(k,k,3,1)' 'sum(k,k,3,1)' 'product(k,k,-5/2,-1)' \
 'product(1+1/k,k,1,10.5)' 'product(k,k,1,sqrt(10))' 'product(k,k,1,pi)' 'sum(k,k,1,pi)' 'product(2,k,1,7/2)' 'product(k,k,1/2,5/2)'
L=$ROOT/tools/devlock.sh
$L status | grep -q '^host-cpu:' && { echo 'host-cpu held: not run'; exit 3; } || GIAC_OUT=$ROOT/engine/giac/_out/gsl timeout 400 node "$P/solve.ts" \
 'int(1/t^2,t,-1,x)=0 | 1' 'int(t,t,0,x)=2 | 1' 'int(1/t,t,1,x)=1 | 2' 'sum(1/k^2,k,1,x)=1.4 | 3' 'int(1/sqrt(t),t,0,x)=2 | 0.5' 'int(1/(t-2),t,0,x)=-1 | 3' 'product(k,k,1,x)=24 | 3'
