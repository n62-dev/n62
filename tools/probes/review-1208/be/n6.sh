#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n6: patch 0089's walk from k = 0: time near its 100000-step cap, and centre values past it (refused) in Home.
P=$(dirname "$(readlink -f "$0")")
TMO=400 "$P/run.sh" 'poisson_icdf(1000,0.5)' 'poisson_icdf(20000,0.5)' 'poisson_icdf(90000,0.5)' 'binomial_icdf(100000,0.9,0.5)' 'binomial_icdf(250000,0.4,0.5)' 'poisson_icdf(150000,10^-6)'
