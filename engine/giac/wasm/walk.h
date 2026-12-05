// SPDX-License-Identifier: GPL-3.0-or-later
// bridge-2: the walk of Giac's tree that giac_parse (api.cc) answers from (G85, G99, G100, G328). Moved whole out of
// api.cc by G373 (a split, no change of behaviour); api.cc keeps the exports and the JSON.
#ifndef N62_WASM_WALK_H
#define N62_WASM_WALK_H

#include <map>
#include <set>
#include <string>
#include <vector>

#include "giac.h"

namespace n62 {
using giac::gen;

// ---- bridge-2: the walk ----------------------------------------------------------------------------------------------
struct Walk {
  std::vector<std::string> heads, reads, targets, bound;
  std::set<std::string> seenH, seenR, seenT, seenB;
  std::vector<std::string> scope;  // names bound where the walk is (parameters, locals, a quoting command's variable)
  bool flt = false, str = false;
  int nodes = 0;
  void add(std::vector<std::string> &v, std::set<std::string> &s, const std::string &x) {
    if (s.insert(x).second) v.push_back(x);
  }
  bool inScope(const std::string &x) const {
    for (const std::string &n : scope)
      if (n == x) return true;
    return false;
  }
};

std::string headOf(const gen &g);
void walk(const gen &g, Walk &w);
// A store target: a name, `L[k]` (L stored, L and k read), or a list of targets (walk.cc).
void walkTarget(const gen &t, Walk &w);

// G328: by name a store sets, what sets it (walk.cc sideSet and sidesOf).
using Sides = std::map<std::string, Walk>;
void sidesOf(const gen &g, std::vector<std::string> &path, Sides &s);
}  // namespace n62

#endif
