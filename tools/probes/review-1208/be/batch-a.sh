#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt batch A: decisions near zero (G553's neighbours), branch cuts with a tiny imaginary part, literal huge angles.
P=$(dirname "$(readlink -f "$0")")
"$P/run.sh" \
 'ceil(pi*10^-13)' 'sign(pi*10^-13)' 'sign(-pi*10^-13)' 'heaviside(-pi*10^-13)' 'frac(-pi*10^-13)' 'fPart(-pi*10^-13)' \
 'max(pi*10^-13,0)' 'min(-pi*10^-13,0)' 'when(pi*10^-13>0,1,2)' 'pi*10^-13>0' 'pi*10^-13==0' 'trunc(-1+pi*10^-13)' 'iPart(1-pi*10^-13)' \
 'sign(cos(10^-7)-1)' 'when(1-cos(10^-6)>0,1,2)' 'heaviside(1-cos(10^-6))' 'abs(cos(10^-7)-1)' \
 'asin(1+pi*10^-14)' 'acos(1+pi*10^-14)' 'acosh(1-pi*10^-14)' 'atan2(pi*10^-13,-1)' 'atan2(-pi*10^-13,-1)' \
 'arg(-1-pi*10^-13*i)' 'sqrt(-1-10^-20*i)' 'ln(-2-10^-20*i)' 'asin(2-10^-20*i)' 'asin(2+10^-20*i)' 'acos(2+10^-20*i)' \
 'atanh(2+10^-20*i)' 'atanh(2-10^-20*i)' 'acosh(-2+10^-20*i)' 'acosh(-2-10^-20*i)' '(-8-10^-20*i)^(1/3)' \
 'cos(1e2000)' 'cos(2e999)' 'sin(1.5e1500)' 'tan(1e990)' 'cos(1e300)'
