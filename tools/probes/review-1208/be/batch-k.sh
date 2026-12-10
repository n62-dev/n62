#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt batch K: neighbours of patches 0056 (limit of hyperbolic constants), 0078 (simplify of a root of pi), 0081 (Möbius substitution).
P=$(dirname "$(readlink -f "$0")")
L=('limit((sinh(x+1)-sinh(1))/x,x,0)' 'limit((cosh(x)-cosh(1))/(x-1),x,1)' 'limit((tanh(x)-tanh(2))/(x-2),x,2)' \
 'simplify(cos(sqrt(pi))^2+sin(sqrt(pi))^2)' 'simplify(sqrt(pi+1)*sqrt(pi+1))' 'simplify((pi^(1/3))^3)' 'simplify(sin(sqrt(pi+1))-sin(sqrt(1+pi)))' \
 'simplify(exp(sqrt(2*pi))*exp(-sqrt(2*pi)))' 'simplify(cos(sqrt(e)))' 'simplify(ln(sqrt(pi)))' \
 'int(exp(1/x)/x^2,x,1,2)' 'int(sin(1/x)/x^2,x,1,2)' 'int(exp(x/(x+1))/(x+1)^2,x,0,1)' 'int(cos(2/(2*x-1))/(2*x-1)^2,x,1,2)' 'int(exp(1/x)/x,x,1,2)' \
 'int(exp(1/x)*x,x,1,2)' 'int(sin(x/(x+1)),x,0,1)')
"$P/run.sh" "${L[@]}"
MODE=cas "$P/run.sh" "${L[@]}"
