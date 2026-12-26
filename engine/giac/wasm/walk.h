// SPDX-License-Identifier: GPL-3.0-or-later
// bridge-2: the walk of Giac's tree that giac_parse (api.cc) answers from (G85, G99, G100, G328). Moved whole out of
// api.cc by G373 (a split, no change of behaviour); api.cc keeps the exports and the JSON.
#ifndef N62_WASM_WALK_H
#define N62_WASM_WALK_H

#include <map>
#include <set>
#include <string>
#include <utility>
#include <vector>

#include "giac.h"

namespace n62 {
using giac::gen;

// ---- bridge-2: the walk ----------------------------------------------------------------------------------------------
// G922: a program (its parameters) or a `local`: what Giac binds for everything the body calls (dynamic scope). A sum's,
// a seq's or an int's variable is none. `uses`: the names read in the body, its own and those of the binders around it
// too, but not one bound inside it or by a quoting command. `in`: the binder around it, or -1.
struct Binder {
  bool local = false;
  int in = -1;
  std::vector<std::string> names, uses;
  std::set<std::string> seen;
};
// The functions an expression may give: names as they stand (`f`, `[f,g]`, `L[0]`, `f@g`) and programs (binder indices).
struct Given {
  std::vector<std::string> names;
  std::vector<int> fns;
};
// G922: a call of a user function with an argument that may be a function; `in`: the binder it stands in, or -1.
struct Call {
  int in = -1;
  Given fn;
  std::vector<Given> args;
};

struct Walk {
  std::vector<std::string> heads, reads, targets, bound;
  std::set<std::string> seenH, seenR, seenT, seenB;
  std::vector<std::string> scope;  // names bound where the walk is (parameters, locals, a quoting command's variable)
  std::vector<std::pair<size_t, int>> frames;  // by binding in `scope`: where its names start, its binder (-1: a quoting command's)
  std::vector<Binder> binders;
  std::vector<Call> calls;
  std::map<const void *, int> programs;  // a program's node: its binder
  std::set<std::string> seenC;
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

// G922: the binders and the calls as JSON lists, `"binders":[…],"calls":[…]` (bridge.ts GiacBinder, GiacCall).
std::string scopesJson(const Walk &w);

// G328: by name a store sets, what sets it (walk.cc sideSet and sidesOf).
using Sides = std::map<std::string, Walk>;
void sidesOf(const gen &g, std::vector<std::string> &path, Sides &s);
}  // namespace n62

#endif
