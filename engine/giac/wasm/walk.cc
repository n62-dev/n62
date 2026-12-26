// SPDX-License-Identifier: GPL-3.0-or-later
// bridge-2: the walk of Giac's tree that giac_parse (api.cc) answers from (G85, G99, G100, G328). Moved whole out of
// api.cc by G373 (a split, no change of behaviour): Walk and Sides are declared in walk.h.
#include "walk.h"

namespace n62 {

std::string headOf(const gen &g) { return g._SYMBptr->sommet.ptr()->s; }

const char *const STORE_HEADS[] = {"sto", "array_sto", "increment", "decrement", "multcrement", "divcrement", "purge", "DelVar"};
bool among(const std::string &h, const char *const *list, size_t n) {
  for (size_t k = 0; k < n; ++k)
    if (h == list[k]) return true;
  return false;
}
// The commands that quote their variable argument (G28, tools/probes/bound.ts; the one table since G99): {command,
// minimum arguments}. The variable is argument 1 and is bound in arguments 0 and 1; with fewer arguments it is read
// (int(x^2,x) evaluates the integrand with a stored x). The definite forms (minimum 4) also take it as `x=a..b`
// (sum(x^2,x=1..3)): x is bound in argument 0 and the bounds are read (G99; after x:=3, sum(x^2,x=1..3) = 14,
// product(x,x=1..4) = 24, int(x^2,x=0..1) = 1/3).
struct Quoting {
  const char *cmd;
  size_t min;
};
const Quoting QUOTING[] = {{"diff", 2}, {"solve", 2}, {"csolve", 2}, {"fsolve", 2}, {"linsolve", 2}, {"limit", 3},
                           {"sum", 4},  {"product", 4}, {"seq", 4},  {"int", 4},    {"integrate", 4}};

void walk(const gen &g, Walk &w);

// A store target: a name, `L[k]` (L stored, L and k read), or a list of targets. A name bound here (a local, a parameter)
// is not a target: the store does not outlive the call.
void walkTarget(const gen &t, Walk &w) {
  if (t.type == giac::_IDNT) {
    if (!w.inScope(t._IDNTptr->id_name)) w.add(w.targets, w.seenT, t._IDNTptr->id_name);
    return;
  }
  if (t.type == giac::_VECT) {
    for (const gen &x : *t._VECTptr) walkTarget(x, w);
    return;
  }
  if (t.type == giac::_SYMB && headOf(t) == "at" && t._SYMBptr->feuille.type == giac::_VECT && !t._SYMBptr->feuille._VECTptr->empty()) {
    const giac::vecteur &v = *t._SYMBptr->feuille._VECTptr;
    walkTarget(v[0], w);
    walk(v[0], w);  // L[k]:= keeps L's other elements: it reads L
    for (size_t k = 1; k < v.size(); ++k) walk(v[k], w);
    return;
  }
  walk(t, w);
}

// Pushes the names of a parameter list, a local list or a variable argument onto the scope; returns how many.
size_t names(const gen &p, Walk &w) {
  if (p.type == giac::_IDNT && giac::is_undef(p)) return 0;  // ()->x holds undef as its parameter (G922)
  if (p.type == giac::_IDNT) {
    w.add(w.bound, w.seenB, p._IDNTptr->id_name);
    w.scope.push_back(p._IDNTptr->id_name);
    return 1;
  }
  size_t n = 0;
  if (p.type == giac::_VECT)
    for (const gen &x : *p._VECTptr) n += names(x, w);
  else if (p.is_symb_of_sommet(giac::at_sto) && p._SYMBptr->feuille.type == giac::_VECT && p._SYMBptr->feuille._VECTptr->size() == 2)
    n += names(p._SYMBptr->feuille._VECTptr->back(), w);  // local x:=value (sto(value,x)): the name (G922)
  else if (p.type == giac::_SYMB && p._SYMBptr->feuille.type == giac::_VECT && !p._SYMBptr->feuille._VECTptr->empty())
    n += names(p._SYMBptr->feuille._VECTptr->front(), w);  // x=default, a typed parameter: the name
  return n;
}
// Opens a binding of the names of p; `binder`: its index in w.binders (G922), -1 for a quoting command's variable.
size_t bind(const gen &p, Walk &w, int binder = -1) {
  w.frames.push_back({w.scope.size(), binder});
  const size_t n = names(p, w);
  if (binder >= 0) w.binders[binder].names.assign(w.scope.end() - n, w.scope.end());
  return n;
}
void unbind(size_t n, Walk &w) {
  w.scope.resize(w.scope.size() - n);
  w.frames.pop_back();
}

// G922: the binder the walk stands in, or -1.
int binderHere(const Walk &w) {
  for (size_t k = w.frames.size(); k-- > 0;)
    if (w.frames[k].second >= 0) return w.frames[k].second;
  return -1;
}
int newBinder(bool local, Walk &w) {
  Binder b;
  b.local = local;
  b.in = binderHere(w);
  w.binders.push_back(b);
  return (int)w.binders.size() - 1;
}
// G922: x is read here: a use of every binder between here and the one that binds it (that one too), of all when none
// does; of none when a quoting command binds it (its value is put in, nothing called sees the name).
void use(const std::string &x, Walk &w) {
  size_t from = 0, end = w.scope.size();
  for (size_t k = w.frames.size(); k-- > 0;) {
    bool here = false;
    for (size_t j = w.frames[k].first; j < end; ++j) here = here || w.scope[j] == x;
    end = w.frames[k].first;
    if (!here) continue;
    if (w.frames[k].second < 0) return;
    from = k;
    break;
  }
  for (size_t k = from; k < w.frames.size(); ++k)
    if (w.frames[k].second >= 0) {
      Binder &b = w.binders[w.frames[k].second];
      w.add(b.uses, b.seen, x);
    }
}

// G922: the functions g may give as a value: a name as it stands, a program, an element of a list, what a choice or a
// composition holds. An inner call gives its result, no name in it. Read after g was walked (w.programs).
const char *const GIVING[] = {"copy", "quote", "when", "ifte", "piecewise", "@", "@@"};
void given(const gen &g, const Walk &w, Given &o) {
  if (g.type == giac::_IDNT) {
    if (!(g == giac::cst_pi || g == giac::cst_euler_gamma)) o.names.push_back(g._IDNTptr->id_name);
    return;
  }
  if (g.type == giac::_VECT) {
    for (const gen &x : *g._VECTptr) given(x, w, o);
    return;
  }
  if (g.type != giac::_SYMB) return;
  const auto p = w.programs.find(g._SYMBptr);
  if (p != w.programs.end()) {
    o.fns.push_back(p->second);
    return;
  }
  const std::string h = headOf(g);
  const gen &f = g._SYMBptr->feuille;
  if (h == "at" && f.type == giac::_VECT && !f._VECTptr->empty()) given(f._VECTptr->front(), w, o);
  if (among(h, GIVING, sizeof GIVING / sizeof *GIVING)) given(f, w, o);
}

std::string jsonNames(const std::vector<std::string> &v) {
  std::string o = "[";
  for (const std::string &x : v) {
    if (o.size() > 1) o += ',';
    o += '"';
    for (unsigned char c : x) {
      char b[8];
      if (c < 0x20) snprintf(b, sizeof b, "\\u%04x", c), o += b;
      else {
        if (c == '"' || c == '\\') o += '\\';
        o += (char)c;
      }
    }
    o += '"';
  }
  return o + ']';
}
std::string jsonGiven(const Given &g) {
  std::string o = "{\"names\":" + jsonNames(g.names) + ",\"fns\":[";
  for (size_t k = 0; k < g.fns.size(); ++k) o += (k ? "," : "") + std::to_string(g.fns[k]);
  return o + "]}";
}
std::string jsonCall(const Call &c) {
  std::string o = "{\"in\":" + std::to_string(c.in) + ",\"fn\":" + jsonGiven(c.fn) + ",\"args\":[";
  for (size_t k = 0; k < c.args.size(); ++k) o += (k ? "," : "") + jsonGiven(c.args[k]);
  return o + "]}";
}
std::string scopesJson(const Walk &w) {
  std::string o = "\"binders\":[";
  for (size_t k = 0; k < w.binders.size(); ++k) {
    const Binder &b = w.binders[k];
    o += std::string(k ? "," : "") + "{\"local\":" + (b.local ? "true" : "false") + ",\"in\":" + std::to_string(b.in) +
         ",\"names\":" + jsonNames(b.names) + ",\"uses\":" + jsonNames(b.uses) + "}";
  }
  o += "],\"calls\":[";
  for (size_t k = 0; k < w.calls.size(); ++k) o += (k ? "," : "") + jsonCall(w.calls[k]);
  return o + "]";
}

// G922: records the call `fn(args)` when an argument may be a function; one the same is listed once.
void addCall(const gen &fn, const gen &args, Walk &w) {
  Call c;
  c.in = binderHere(w);
  given(fn, w, c.fn);
  if (c.fn.names.empty() && c.fn.fns.empty()) return;
  bool any = false;
  auto arg = [&](const gen &a) {
    Given o;
    given(a, w, o);
    any = any || !o.names.empty() || !o.fns.empty();
    c.args.push_back(o);
  };
  if (args.type == giac::_VECT && args.subtype == giac::_SEQ__VECT)
    for (const gen &a : *args._VECTptr) arg(a);
  else
    arg(args);
  if (any && w.seenC.insert(jsonCall(c)).second) w.calls.push_back(c);
}

void walk(const gen &g, Walk &w) {
  ++w.nodes;
  switch (g.type) {
    case giac::_DOUBLE_:
    case giac::_REAL:
    case giac::_FLOAT_:
      w.flt = true;
      return;
    case giac::_CPLX:
      walk(g._CPLXptr[0], w);
      walk(g._CPLXptr[1], w);
      return;
    case giac::_STRNG:
      w.str = true;  // a leaf: a := inside a string is never a store
      return;
    case giac::_IDNT: {
      if (g == giac::cst_pi || g == giac::cst_euler_gamma) return;  // as lname
      if (!w.inScope(g._IDNTptr->id_name)) w.add(w.reads, w.seenR, g._IDNTptr->id_name);
      use(g._IDNTptr->id_name, w);
      return;
    }
    case giac::_FUNC:
      w.add(w.heads, w.seenH, g._FUNCptr->ptr()->s);  // a function passed as a value: (tanh)(1+i), map(L,f)
      return;
    case giac::_VECT:
      for (const gen &x : *g._VECTptr) walk(x, w);
      return;
    case giac::_FRAC:
      walk(g._FRACptr->num, w);
      walk(g._FRACptr->den, w);
      return;
    case giac::_SYMB:
      break;
    default:
      return;
  }
  const std::string h = headOf(g);
  w.add(w.heads, w.seenH, h);
  const gen &f = g._SYMBptr->feuille;
  const giac::vecteur *v = f.type == giac::_VECT ? f._VECTptr : nullptr;
  // G100: `for k in L` is for(1, for(k, L), 1, body) in Giac's tree; the loop stores k (Giac leaves L's last element in
  // it, probed), L is read. A two-argument `for` with a name first is only that form.
  if (h == "for" && v && v->size() == 2 && (*v)[0].type == giac::_IDNT) {
    walkTarget((*v)[0], w);
    walk((*v)[1], w);
    return;
  }
  if (among(h, STORE_HEADS, sizeof STORE_HEADS / sizeof *STORE_HEADS)) {
    if (h == "sto" || h == "array_sto") {
      if (v && v->size() == 2) {
        walk((*v)[0], w);
        walkTarget((*v)[1], w);
        return;
      }
    } else if (h == "purge" || h == "DelVar") {
      walkTarget(f, w);
      return;
    } else {  // increment(a[,k]) and the others (a+=k …): a is stored and read
      const gen &t = v && !v->empty() ? (*v)[0] : f;
      walkTarget(t, w);
      walk(t, w);
      if (v)
        for (size_t k = 1; k < v->size(); ++k) walk((*v)[k], w);
      return;
    }
  }
  if (h == "program" && v && v->size() == 3) {  // (parameters, defaults, body): the parameters are bound in the body
    const int b = newBinder(false, w);
    w.programs[g._SYMBptr] = b;
    walk((*v)[1], w);
    size_t n = bind((*v)[0], w, b);
    walk((*v)[2], w);
    unbind(n, w);
    return;
  }
  if (h == "of" && v && v->size() == 2) {
    walk(f, w);
    addCall((*v)[0], (*v)[1], w);
    return;
  }
  if (h == "local" && v && v->size() == 2) {  // local [names, initial values] body, or names that are sto(value, name)
    const gen &names = (*v)[0];
    const bool split = names.type == giac::_VECT && !names._VECTptr->empty() && names._VECTptr->front().type == giac::_VECT;
    const gen &list = split ? names._VECTptr->front() : names;
    if (split && names._VECTptr->size() == 2) walk(names._VECTptr->back(), w);
    if (list.type == giac::_VECT)
      for (const gen &x : *list._VECTptr)
        if (x.is_symb_of_sommet(giac::at_sto) && x._SYMBptr->feuille.type == giac::_VECT && x._SYMBptr->feuille._VECTptr->size() == 2)
          walk(x._SYMBptr->feuille._VECTptr->front(), w);  // G922: evaluated before the names are bound
    size_t n = bind(list, w, newBinder(true, w));
    walk((*v)[1], w);
    unbind(n, w);
    return;
  }
  for (const Quoting &q : QUOTING) {
    if (h != q.cmd || !v || v->size() < 2) continue;
    const gen &a = (*v)[1];
    if (q.min == 4 && a.is_symb_of_sommet(giac::at_equal) && a._SYMBptr->feuille.type == giac::_VECT &&
        a._SYMBptr->feuille._VECTptr->size() == 2 && a._SYMBptr->feuille._VECTptr->front().type == giac::_IDNT &&
        a._SYMBptr->feuille._VECTptr->back().is_symb_of_sommet(giac::at_interval)) {
      w.add(w.heads, w.seenH, headOf(a));
      size_t n = bind(a._SYMBptr->feuille._VECTptr->front(), w);
      walk((*v)[0], w);
      unbind(n, w);
      walk(a._SYMBptr->feuille._VECTptr->back(), w);  // the bounds: outside the binding
      for (size_t k = 2; k < v->size(); ++k) walk((*v)[k], w);
      return;
    }
    if (v->size() < q.min || a.type != giac::_IDNT) continue;
    size_t n = bind((*v)[1], w);
    walk((*v)[0], w);
    unbind(n, w);
    for (size_t k = 2; k < v->size(); ++k) walk((*v)[k], w);  // a limit's point, a sum's bounds: outside the binding
    return;
  }
  walk(f, w);
}

// G328: what sets each name a store sets: the heads on the way from the root to that store (`path`: a `*` around
// `(A:=5)*sin(1.)`, a `when` that chose the branch) and the heads and free names of the value it stores. A list target
// takes the element at its place when the value is a list of the same length (`A,B:=5,sqrt(2.)`: A from 5), else the
// whole value. A name stored twice takes both.
void sideSet(const gen &t, const gen &value, const std::vector<std::string> &path, Sides &s) {
  if (t.type == giac::_IDNT) {
    Walk &w = s[t._IDNTptr->id_name];
    for (const std::string &h : path) w.add(w.heads, w.seenH, h);
    walk(value, w);
    return;
  }
  if (t.type != giac::_VECT) return;
  const giac::vecteur &ts = *t._VECTptr;
  // `A,B:=5,x` stores copy([5,x]) (Giac's tree): copy changes no element
  const gen &v = value.type == giac::_SYMB && headOf(value) == "copy" ? value._SYMBptr->feuille : value;
  const bool paired = v.type == giac::_VECT && v._VECTptr->size() == ts.size();
  for (size_t k = 0; k < ts.size(); ++k) sideSet(ts[k], paired ? (*v._VECTptr)[k] : value, path, s);
}
void sidesOf(const gen &g, std::vector<std::string> &path, Sides &s) {
  if (g.type == giac::_VECT) {
    for (const gen &x : *g._VECTptr) sidesOf(x, path, s);
    return;
  }
  if (g.type != giac::_SYMB) return;
  const std::string h = headOf(g);
  const gen &f = g._SYMBptr->feuille;
  path.push_back(h);
  if (h == "sto" && f.type == giac::_VECT && f._VECTptr->size() == 2) sideSet((*f._VECTptr)[1], (*f._VECTptr)[0], path, s);
  sidesOf(f, path, s);
  path.pop_back();
}
}  // namespace n62
