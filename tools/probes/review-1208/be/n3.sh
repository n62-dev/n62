#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n3: G845 (rank of a float matrix) controls and neighbours, Home then CAS.
P=$(dirname "$(readlink -f "$0")")
I=('rank(approx([[0.001,0,6],[6.02E22,6,1.05],[0.001+6.02E22,6,7.05]]/10))' 'rank([[1.,2.],[2.,4.]])' 'rank([[1.,2.],[3.,4.]])'
 'rank([[10^-20*1.,0],[0,1.]])' 'rank(approx([[1,2,3],[4,5,6],[7,8,9]]))' 'rank(approx(hilbert(12)))' 'rank([[1.,1.],[1.,1.+10^-14]])'
 'rank(approx([[1,2],[2,4]]))+0.5' 'rank([1.,2.])' 'rank(approx([[sqrt(2),1],[2,sqrt(2)]]))' 'rank(approx([[pi,1],[pi^2,pi]]))'
 'rank(approx([[1,1/3],[3,1]]))' 'rank(approx([[0.1,0.3],[1,3]]))' 'rank(approx([[1,2,3],[2,4,6.000000000001]]))')
FACTS=1 "$P/run.sh" "${I[@]}"
MODE=cas "$P/run.sh" "${I[@]}"
