#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be n11: what reads conj without typing it: dot, norms, trn of an entry whose value is non-real with no literal i.
P=$(dirname "$(readlink -f "$0")")
FACTS=1 "$P/run.sh" 'dot([sqrt(pi-4),1],[sqrt(pi-4),1])' 'l2norm([sqrt(pi-4),1])' 'norm([sqrt(pi-4),1])' 'abs([sqrt(pi-4),1])' 'dot([sqrt(sin(4))],[1])' \
 'trn([[sqrt(pi-4),1]])' 'dot([2*i,1],[2*i,1])' 'l2norm([2*i,1])' 'maxnorm([sqrt(pi-4),1])' 'conj(sqrt(pi-4))'
