// SPDX-License-Identifier: GPL-3.0-or-later
// Canaries of our Giac patches (P19, engine/giac/patches/README.md): each checks that the pinned tarball still has the
// line its patch replaces. A patch whose cause upstream has fixed fails here: then the patch can go at that pin (and
// `patch --forward` would refuse it anyway). Reads the tarball only; no engine, no network.
//   node tests/engine/patch-canary.ts        # N62_DL_DIR: the tarball cache (default engine/giac/_downloads)
import { SOURCES, member, tarball } from "../../tools/find-index/state.mjs";

// [patch, file in the tarball, the wrong text it replaces, the text near it that locates it]
const CANARIES: [string, string, RegExp, string][] = [
  // S17: the EMCC add_evalf hook logs on every caseval (and reads the misspelt UI.addevalf)
  ["0001-gen-remove-add_evalf-debug-log.patch", "giac-2.1.0/src/gen.cc", /console\.log\("gen\.cc add_evalf",UI\.addevalf\);/, "double add_evalf=EM_ASM_DOUBLE_V({"],
  // S17: in EMCC builds control_c compares whole seconds from time(0)
  ["0002-emcc-subsecond-caseval-timeout.patch", "giac-2.1.0/src/global.cc", /if \(difftime\(caseval_current,caseval_begin\)>caseval_maxtime\)/, "void control_c(){"],
  // complex MPFR tanh returns coth: `gen g=exp(2*e,contextptr); return (g+1)/(g-1);` in tanh's _CPLX branch
  ["0003-complex-tanh-mpfr.patch", "giac-2.1.0/src/usual.cc", /gen g=exp\(2\*e,contextptr\);\s*return \(g\+1\)\/\(g-1\);/, "gen tanh(const gen & e0,GIAC_CONTEXT){"],
  // G82: control_c checks only the clock; nothing counts its calls between the reset and the clock check
  ["0004-caseval-step-budget.patch", "giac-2.1.0/src/global.cc", /caseval_maxtime=15;\s*\}\s*if \(caseval_mod>0\)\{/, "void control_c(){"],
  // G60, patch 0005: ln of a negative MPFR real adds the symbolic pi, which meets the MPFR value as a double
  ["0005-mpfr-pi-and-real-domains.patch", "giac-2.1.0/src/usual.cc", /return \(-e\)\._REALptr->log\(\)\+cst_pi\*cst_i;/, "gen ln(const gen & e,GIAC_CONTEXT){"],
  // asin and acos of an MPFR real call MPFR outside [-1,1] (NaN, so undef)
  ["0005-mpfr-pi-and-real-domains.patch", "giac-2.1.0/src/usual.cc", /if \(e\.type==_REAL\)\{\s*if \(angle_radian\(contextptr\)\)\s*return e\._REALptr->asin\(\);/, "gen asin(const gen & e0,GIAC_CONTEXT){"],
  ["0005-mpfr-pi-and-real-domains.patch", "giac-2.1.0/src/usual.cc", /if \(e\.type==_REAL\)\{\s*if \(angle_radian\(contextptr\)\)\s*return e\._REALptr->acos\(\);/, "gen acos(const gen & e0,GIAC_CONTEXT){"],
  // complex acos: the symbolic pi/2 meets the MPFR value as a double
  ["0005-mpfr-pi-and-real-domains.patch", "giac-2.1.0/src/usual.cc", /gen res=cst_pi\/2-asinasln\(e,contextptr\);/, "gen acos(const gen & e0,GIAC_CONTEXT){"],
  // acosh of a real below 1: the negated ln, the conjugate of the principal value
  ["0005-mpfr-pi-and-real-domains.patch", "giac-2.1.0/src/usual.cc", /if \(is_positive\(-x,contextptr\)\)\s*return -res;/, "static gen acoshasln(const gen & x,GIAC_CONTEXT){"],
  // G111, patch 0007: exponential's density and chisquare's check no support (exponential(21/10,-2) = 21/10*exp(21/5))
  ["0007-densities-outside-support.patch", "giac-2.1.0/src/moyal.cc", /if \(s==2\)\s*return v\[0\]\*exp\(-v\[0\]\*v\[1\],contextptr\);/, "gen _exponential(const gen & g,GIAC_CONTEXT){"],
  ["0007-densities-outside-support.patch", "giac-2.1.0/src/moyal.cc", /return apply2nd\(n,x,contextptr,chisquare\);\s*gen n2=n\/2;/, "gen chisquare(const gen & n,const gen & x,GIAC_CONTEXT){"],
  // G111, patch 0008: _fracmod passes any modulus to fracmod, whose in_fracmod takes mpz_sqrt of a negative one (a trap)
  ["0008-fracmod-positive-modulus.patch", "giac-2.1.0/src/usual.cc", /vecteur & v=\*args\._VECTptr;\s*return fracmod\(v\[0\],v\[1\]\);/, "gen _fracmod(const gen & args,GIAC_CONTEXT){"],
  // G113, patch 0009: a discrete pmf or cdf at a k off the integers took the formula (poisson(2,3/2) = 0.288)
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /if \(k\.type==_DOUBLE_ \|\| k\.type==_FLOAT_ \|\| k\.type==_FRAC\)\{\s*if \(p\.type==_DOUBLE_ \|\| p\.type==_FLOAT_ \|\| p\.type==_FRAC\)/, "gen binomial(const gen & N,const gen & K,const gen & P,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /swapgen\(k,p\);\s*if \(is_zero\(k\)\)\s*return pow\(p,r,contextptr\);/, "gen _negbinomial(const gen & g,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /gen n=v\[0\],p=v\[1\],k=v\[2\];\s*return _Beta\(makesequence\(n,k\+1,p,1\),contextptr\);/, "gen _negbinomial_cdf(const gen & g,GIAC_CONTEXT){"],
  // negbinomial_cdf(n,p,k1,k2) is cdf(k2)-cdf(k1), which leaves k1 out (aide_cas: Proba(x<=X<=y))
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /return _Beta\(makesequence\(n,k2\+1,p,1\),contextptr\)-_Beta\(makesequence\(n,k1\+1,p,1\),contextptr\);/, "gen _negbinomial_cdf(const gen & g,GIAC_CONTEXT){"],
  // negbinomial_icdf reads T._DOUBLE_val of an unconverted T (an exact 1/5 reads as 0)
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /gen R=v\[0\],P=evalf_double\(v\[1\],1,contextptr\),T=v\[2\];/, "gen _negbinomial_icdf(const gen & g,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /return apply2nd\(m,k,contextptr,poisson\);\s*gen M=evalf_double\(m,1,contextptr\);/, "gen poisson(const gen & m,const gen & k,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /^gen poisson_cdf\(const gen & lambda_,const gen & x,GIAC_CONTEXT\)\{\s*gen fx=_floor\(x,contextptr\);/, "gen poisson_cdf(const gen & lambda_,const gen & x,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /return poisson_cdf\(v\[0\],v\[2\],contextptr\)-poisson_cdf\(v\[0\],v\[1\]-1,contextptr\);/, "gen _poisson_cdf(const gen & g,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /gen K\(k\);\s*if \(is_positive\(-k,contextptr\)\)\s*return gensizeerr\(contextptr\);\s*return pow\(1-p,k-1,contextptr\)\*p;/, "gen geometric(const gen & p,const gen & k,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /if \(is_strictly_positive\(-k,contextptr\)\)\s*return gensizeerr\(contextptr\);\s*return 1-pow\(1-p,k,contextptr\);/, "gen geometric_cdf(const gen & p,const gen & k,GIAC_CONTEXT){"],
  ["0009-pmf-integer-support.patch", "giac-2.1.0/src/moyal.cc", /return geometric_cdf\(v\[0\],v\[2\],contextptr\)-geometric_cdf\(v\[0\],v\[1\]-1,contextptr\);/, "gen _geometric_cdf(const gen & g,GIAC_CONTEXT){"],
  // G113f1, patch 0010: negbinomial_icdf adds the cdf in a long double (an exact tie that is no binary fraction lands one step high) and returns 1 for t >= 1
  ["0010-negbinomial-icdf-exact.patch", "giac-2.1.0/src/moyal.cc", /if \(t<=0\)\s*return 0;\s*if \(t>=1\)\s*return 1;\s*long_double cumul=std::pow\(p,r\),current=cumul;/, "gen _negbinomial_icdf(const gen & g,GIAC_CONTEXT){"],
  // G115, patch 0011: atan's pi/12 test takes a double root within 1e-7 for exact, with no normal(...)==0 (atan(cos(pi/100000)) = pi/4)
  ["0011-atan-pi12-exact-check.patch", "giac-2.1.0/src/usual.cc", /edh=horner\(makevecteur\(-3,55,-198,198,-55,3\),tmp\*tmp\);\s*if \(absdouble\(edh\._DOUBLE_val\)<1e-7\)\{/, "// detect if atan is a multiples of pi/10"],
  // G118, patch 0012: pow takes abs(b)^n as b^n (even n) when b has no literal i, real or not (abs(acos(pi))^2 = acos(pi)^2)
  ["0012-abs-power-real-base.patch", "giac-2.1.0/src/gen.cc", /if \(u==at_abs && exponent\.type==_INT_ && !complex_mode\(contextptr\) && !has_i\(base\)\)\{/, "if (u==at_unit){"],
  ["0012-abs-power-real-base.patch", "giac-2.1.0/src/gen.cc", /if \(\(exponent % 2==0\) && base\._SYMBptr->sommet==at_abs\)\s*return/, "gen pow(const gen & base, unsigned long int exponent){"],
  // G121, patch 0013: asin(sin(a)) = +-(a-n*pi) (and asin(cos(a)), acos(cos(a)) through it) for any a with a numeric value, real or not
  // (asin(sin(2*i)) = i*pi-2*i); the symbolic form of the same rule; ln(a^b) = b*ln(a) for a > 0 and any b (ln(2^(10*i)) = 10*i*ln(2))
  ["0013-asin-ln-real-rules.patch", "giac-2.1.0/src/usual.cc", /^e=symbolic\(at_sin,cste\/2-e\._SYMBptr->feuille\);\s*if \(e\.is_symb_of_sommet\(at_sin\) && has_evalf\(e\._SYMBptr->feuille,a,1,contextptr\)\)\{/, "e=symbolic(at_sin,cste/2-e._SYMBptr->feuille);"],
  ["0013-asin-ln-real-rules.patch", "giac-2.1.0/src/usual.cc", /if \(e\.is_symb_of_sommet\(at_sin\)\)\{\s*a=e\._SYMBptr->feuille;\s*gen n=_round\(a\/cste,contextptr\);/, "e=symbolic(at_sin,cste/2-e._SYMBptr->feuille);"],
  ["0013-asin-ln-real-rules.patch", "giac-2.1.0/src/usual.cc", /^\/\/ ln\(a\^b\)\s*if \(is_positive\(a,contextptr\)\)\s*return b\*ln\(a,contextptr\);/, "// ln(a^b)"],
  // atan(tan(a)) = a-n*pi with n = floor(a/pi+1/2) of the double of any a, real or not (atan(tan(4*i)) = 4*i-i*pi)
  ["0013-asin-ln-real-rules.patch", "giac-2.1.0/src/usual.cc", /gen tmp2=evalf_double\(e\._SYMBptr->feuille,0,contextptr\);\s*if \(tmp2\.type<_IDNT\)\s*tmp2=_floor\(tmp2\/tmp\+plus_one_half,contextptr\);/, "if (atan_tan_no_floor(contextptr))"],
  // G122, patch 0014: asin(sin(a)) = +-(a-n*pi) takes n = round(a/pi) from a at the current Digits and tests the parity of an _INT_ n only
  // (asin(cos(30!)) = 0.221 for -0.221, asin(sin(10^50)) at Digits 40 near 1.4e10)
  ["0014-asin-big-reduction.patch", "giac-2.1.0/src/usual.cc", /gen n=_round\(a\/cste,contextptr\);\s*b=a-n\*cste; \/\/ in \[-pi\/2,pi\/2\]\s*if \(n\.type==_INT_ && n\.val%2==0\)/, "// asin(sin(a))==a-2*k*pi or pi-a-2*k*pi"],
  // G165, patch 0031: the same rule takes n = round(a/pi) at the current Digits with no look at a tie: a/pi = 1/2-10^-50/pi reads as
  // 1/2, so n = 1 and acos(cos(10^-50)) = -10^-50 (right 10^-50)
  ["0031-asin-half-integer-tie.patch", "giac-2.1.0/src/usual.cc", /^\/\/ asin\(sin\(a\)\)==a-2\*k\*pi or pi-a-2\*k\*pi\s*gen n=_round\(a\/cste,contextptr\);\s*b=a-n\*cste;/, "// asin(sin(a))==a-2*k*pi or pi-a-2*k*pi"],
  // G166, patch 0032: atan(tan(a)) floors the double of a/pi+1/2, 16 digits: atan(tan(10^15)) = 10^15-318309886183790*pi (n one
  // low, 2.11), and next to the pole 1-10^-15/pi rounds to 1 (atan(tan(pi/2-10^-15)) = pi/2-10^-15-pi)
  ["0032-atan-tan-reduction-digits.patch", "giac-2.1.0/src/usual.cc", /gen tmp2=evalf_double\(e\._SYMBptr->feuille,0,contextptr\);\s*if \(tmp2\.type<_IDNT\)\s*tmp2=_floor\(tmp2\/tmp\+plus_one_half,contextptr\);\s*else\s*tmp2=_floor\(e\._SYMBptr->feuille\/tmp\+plus_one_half,contextptr\);/, "if (atan_tan_no_floor(contextptr))"],
  // G175, patch 0033: pow takes (e^a)^b as e^(a*b) for any a (sqrt(exp(4*i)) = exp(2*i), the other root)
  ["0033-pow-exp-principal-branch.patch", "giac-2.1.0/src/gen.cc", /if \(u==at_exp\)\{\s*\/\/ \(e\^a\)\^b=e\^\(a\*b\)[\s\S]{0,200}?gen res=exp\(base\._SYMBptr->feuille\*exponent,contextptr\);/, "if (u==at_sign && exponent.type==_INT_ && !complex_mode(contextptr) && !has_i(base)){"],
  // normal takes sqrt(s*d^2) as abs(d)*sqrt(s), and the root of D^d*S as D times that of S, for a d, D with a complex value
  // and no literal i (normal(sqrt(acosh(-1/2)^3)) = abs(z)*sqrt(z), simplify z*sqrt(z))
  ["0033-pow-exp-principal-branch.patch", "giac-2.1.0/src/sym2poly.cc", /if \(keep_abs\)\{\s*tmparg=abs\(tmparg,contextptr\);\s*tmpd=abs\(tmpd,contextptr\);/, "zint2simpldoublpos(cont,simpl,doubl,pos,2,contextptr);"],
  ["0033-pow-exp-principal-branch.patch", "giac-2.1.0/src/sym2poly.cc", /D=D\*pow\(jt->fact,jt->mult\/d\);\s*\}\s*\/\/ Check sign of D/, "const factorization f=rsqff(*num._POLYptr);"],
  // G177, patch 0034: the half-angle rules of cos, sin and tan sign the root by is_positive of the half angle's evalf, false
  // for a complex one (cos(atan(1+i)/2) = -0.891+0.0986*i, the negation)
  ["0034-half-atrig-complex-sign.patch", "giac-2.1.0/src/usual.cc", /f=sqrt\(\(inv\(sqrt\(1\+pow\(f,2\),contextptr\),contextptr\)\+1\)\/2,contextptr\);\s*if \(is_positive\(e_,contextptr\)\) return f; else return -f;/, "int n=is_half_atrig(e,f);"],
  ["0034-half-atrig-complex-sign.patch", "giac-2.1.0/src/usual.cc", /f=sqrt\(\(1-inv\(sqrt\(1\+pow\(f,2\),contextptr\),contextptr\)\)\/2,contextptr\);\s*if \(is_positive\(e_,contextptr\)\) return f; else return -f;/, "return rdiv(f,sqrt(pow(f,2)+1,contextptr),contextptr);"],
  ["0034-half-atrig-complex-sign.patch", "giac-2.1.0/src/usual.cc", /f=sqrt\(\(1-f\)\/\(1\+f\),contextptr\);\s*if \(is_positive\(e_,contextptr\)\) return f; else return -f;/, "return rdiv(sqrt(1-pow(f,2),contextptr),f,contextptr);"],
  // G126, patch 0015: the ln forms of asin and asinh cancel for a large x on one side (acos(-10^20+1/2) lost 40 digits)
  ["0015-asin-asinh-ln-cancellation.patch", "giac-2.1.0/src/usual.cc", /^static gen asinasln\(const gen & x,GIAC_CONTEXT\)\{\s*return -cst_i\*ln\(cst_i\*x\+sqrt\(1-x\*x,contextptr\),contextptr\);/, "static gen asinasln(const gen & x,GIAC_CONTEXT){"],
  ["0015-asin-asinh-ln-cancellation.patch", "giac-2.1.0/src/usual.cc", /^static gen asinhasln\(const gen & x,GIAC_CONTEXT\)\{\s*return ln\(x\+sqrt\(x\*x\+1,contextptr\),contextptr\);/, "static gen asinhasln(const gen & x,GIAC_CONTEXT){"],
  // G127, patch 0016: floor of a complex value that is not an exact Gaussian rational falls to symb_floor (floor(asin(pi)) stays unevaluated)
  ["0016-floor-complex-value.patch", "giac-2.1.0/src/usual.cc", /if \(tmp\.type==_CPLX && is_zero\(\*\(tmp\._CPLXptr\+1\),contextptr\)\)\s*tmp=\*tmp\._CPLXptr;\s*if \(tmp\.type==_REAL\)\{/, "static bool warnfloor=true;"],
  // G131, patch 0017: real_object::is_zero takes an MPFR NaN as zero (mpfr_sgn(NaN) is 0), so NaN times a complex number is the complex number
  ["0017-mpfr-nan-not-zero.patch", "giac-2.1.0/src/gen.cc", /bool real_object::is_zero\(\) const\{\s*#ifdef HAVE_LIBMPFR\s*return !mpfr_sgn\(inf\);/, "bool real_object::is_zero() const{"],
  // G132, patch 0018: pow takes (a^b)^c as a^(b*c) (or abs(a)^(b*c)) for any base with no literal i (sqrt(acosh(-1/2)^3) = the other root)
  ["0018-pow-of-pow-branch.patch", "giac-2.1.0/src/gen.cc", /return inv\(pow\(base\._SYMBptr->feuille,exponent,contextptr\),contextptr\);\s*if \(u==at_pow && !has_i\(base\)\)\{/, "if (u==at_inv && base._SYMBptr->feuille.type==_SYMB"],
  // G133, patch 0020: sqrt of a complex MPFR value takes an imaginary part within epsilon (1e-12) of 0 as 0 (sqrt(1.0-1e-20*i) = 1 at
  // any Digits), and asin's ln form loses -log2|x| bits for a small complex x
  ["0020-complex-sqrt-asin-small.patch", "giac-2.1.0/src/usual.cc", /a=re\(e,contextptr\);b=ratnormal\(im\(e,contextptr\),contextptr\);\s*if \(a!=e && is_zero\(b,contextptr\)\)\s*return sqrt\(a,contextptr\);/, "gen sqrt(const gen & e,GIAC_CONTEXT){"],
  ["0020-complex-sqrt-asin-small.patch", "giac-2.1.0/src/usual.cc", /^static gen asinasln\(const gen & x,GIAC_CONTEXT\)\{\s*return -cst_i\*ln\(cst_i\*x\+sqrt\(1-x\*x,contextptr\),contextptr\);/, "static gen asinasln(const gen & x,GIAC_CONTEXT){"],
  // G134, patch 0021: the exact sqrt of a complex a+b*i tests b = 0 after ratnormal only, then divides b by a+rho, 0/0 when b is an exact 0
  // that ratnormal leaves (sqrt(acosh(10^-6)^2+1) = 8.4e-8-4.3e-7*i, right 1.21*i), and a+rho cancels for a < 0 and a tiny b (fix round 1:
  // the evalf of acosh(1/2+i/10^20) at Digits 40 was a wrong root, -0.49+0.61*i)
  ["0021-complex-sqrt-unproved-zero.patch", "giac-2.1.0/src/usual.cc", /if \(a!=e && is_zero\(b,contextptr\)\)\s*return sqrt\(a,contextptr\);\s*if \( has_i\(a\) \|\| has_i\(b\) \)[\s\S]*return ratnormal\(realpart\/2,contextptr\)\*\(1\+cst_i\*b\/\(a\+rho\)\);/, "// sqrt of an exact complex number"],
  // G134, patch 0022: arg of a complex MPFR value tests its parts with is_zero, which compares an MPFR's double with epsilon (1e-12), so
  // both parts below 1e-12 give undef (ln, powers) and one beside a negative real part is 0 (arg(-1-1e-20*i) = +pi)
  ["0022-arg-mpfr-tiny-parts.patch", "giac-2.1.0/src/gen.cc", /if \(is_zero_or_contains\(realpart,contextptr\)\)\{\s*if \(is_zero_or_contains\(imagpart,contextptr\)\)\s*return undef;/, "gen arg_CPLX(const gen & a,GIAC_CONTEXT){"],
  ["0022-arg-mpfr-tiny-parts.patch", "giac-2.1.0/src/gen.cc", /case _REAL:\s*return fabs\(evalf_double\(a,1,contextptr\)\._DOUBLE_val\)<=epsilon\(contextptr\);/, "bool is_zero(const gen & a,GIAC_CONTEXT){"],
  // G133f1, patch 0023: asin's and asinh's ln forms leave their rounding in the real part of asin(i*y), asinh(i*y) (|y| <= 1),
  // which are purely imaginary (CAS evalf(asinh(i/10)) = -1.2E-66+0.100167421162*i)
  ["0023-asin-imaginary-real-part.patch", "giac-2.1.0/src/usual.cc", /^static gen asinasln\(const gen & x,GIAC_CONTEXT\)\{\s*return -cst_i\*ln\(cst_i\*x\+sqrt\(1-x\*x,contextptr\),contextptr\);/, "static gen asinasln(const gen & x,GIAC_CONTEXT){"],
  ["0023-asin-imaginary-real-part.patch", "giac-2.1.0/src/usual.cc", /^static gen asinhasln\(const gen & x,GIAC_CONTEXT\)\{\s*return ln\(x\+sqrt\(x\*x\+1,contextptr\),contextptr\);/, "static gen asinhasln(const gen & x,GIAC_CONTEXT){"],
  // G140, patch 0024: _evalf's overflow test asks z/z!=1 of a complex double, which rounds (Gamma(1.0+i)), so evalf(Gamma(1+i))
  // at Digits 14 ran again at 30 digits, where Gamma has no complex MPFR path, and stayed Gamma(1.0000000000000+i)
  ["0024-evalf-complex-double-workaround.patch", "giac-2.1.0/src/usual.cc", /^bool need_workaround\(const gen & g\)\{\s*if \(g\.type==_REAL \|\| \(g\.type==_CPLX && g\._CPLXptr->type==_REAL && \(g\._CPLXptr\+1\)->type==_REAL\)\)\s*return false;\s*if \(g\.type<=_CPLX\)\s*return g!=0 && g\/g!=1;/, "bool need_workaround(const gen & g){"],
  // G149, patch 0025: pow writes b^(n*s/d) as ((b^s)^(1/d))^r*(b^s)^q for any b and s, another branch where im(s*ln(b)) is
  // past pi (2^sqrt(-1-10^-3) = (2^(10*i*sqrt(10010)))^(1/1000), the root of 2^(1000.5*i); G160: also for a b whose double is not
  // finite, (10^400)^(i/1000) = ((10^400)^i)^(1/1000))
  ["0025-pow-root-extract-branch.patch", "giac-2.1.0/src/gen.cc", /gen res\(1\);\s*if \(r\)\{\s*if \(complex_mode\(contextptr\) && fastsign\(base,contextptr\)==-1\)\{/, "// extract integral powers in a product exponent"],
  // G151, patch 0026: asinh of an exact real ends in its ln form, which cancels at evalf for a small x
  // (surd(asinh(1/10^100),3) took the noise's sign, the complex root)
  ["0026-asinh-small-real-exact.patch", "giac-2.1.0/src/usual.cc", /if \(keep_acosh_asinh\(contextptr\)\)\s*return symbolic\(at_asinh,e\);\s*return ln\(e\+sqrt\(pow\(e,2\)\+1,contextptr\),contextptr\);/, "gen asinh(const gen & e0,GIAC_CONTEXT){"],
  // G153, patch 0027: atanh of an exact real ends in its ln form ln((1+x)/(1-x))/2, which cancels at evalf for a small x
  // (atanh(89999/10^1003) was 0 at 60 digits, so ln of it -infinity and Home's double fallback read noise)
  ["0027-atanh-small-real-exact.patch", "giac-2.1.0/src/usual.cc", /return symbolic\(at_program,gen\(makevecteur\(a,0,atanh\(b,contextptr\)\),_SEQ__VECT\)\);\s*return rdiv\(ln\(rdiv\(1\+e,1-e,contextptr\),contextptr\),plus_two\);/, "gen atanh(const gen & e0,GIAC_CONTEXT){"],
  // G157, patch 0028: trunc floors an argument whose sign Giac cannot prove (trunc(x) = floor(x), -2 at x = -13/10), and
  // trunc(x,n) floors d*x for either sign (trunc(-27/20,1) = -1.4)
  ["0028-trunc-toward-zero.patch", "giac-2.1.0/src/maple.cc", /if \(is_strictly_positive\(-args,contextptr\)\)\s*return -_floor\(-args,contextptr\);\s*return _floor\(args,contextptr\);\s*\}\s*static const char _trunc_s/, "gen _trunc(const gen & args,GIAC_CONTEXT){"],
  ["0028-trunc-toward-zero.patch", "giac-2.1.0/src/maple.cc", /return _floor\(d\*args\._VECTptr->front\(\),contextptr\)\/d;/, "gen _trunc(const gen & args,GIAC_CONTEXT){"],
  // G157f1, patch 0029: the definite integral splits floor (ceil as floor) at its jumps but not trunc, so x*trunc(x) is used
  // across trunc's jumps (int(trunc(x),x,-1/2,5/2) = 3*trunc(x), right 2)
  ["0029-int-trunc-split.patch", "giac-2.1.0/src/intg.cc", /v\[0\]=ceil2floor\(v\[0\],contextptr,true\);\s*vecteur lfloor\(lop\(v\[0\],at_floor\)\);/, "aorig=borne_inf=v[2];"],
  // ... a falling a*x+b from a non-integer start takes its first jump at n1-1, one interval late (int(ceil(x),x,1/2,3/2) = 1)
  ["0029-int-trunc-split.patch", "giac-2.1.0/src/intg.cc", /gen cur=borne_inf,next=\(n1\+stepn-b\)\/a,res=0;\s*if \(stepn==-1 && n1==a\*borne_inf\+b\)\s*n1 -= 1;\s*for \(/, "// find integers of the form a*x+b in [borne_inf,borne_sup]"],
  // ... the numeric check takes trunc as exactly integrable (its antiderivative x*trunc(x) across the jumps)
  ["0029-int-trunc-split.patch", "giac-2.1.0/src/intg.cc", /sign_floor_ceil_round_tab\)\.empty\(\) \)\s*return false;\s*if \(f\.type!=_SYMB/, "bool approxint_exact(const gen &f,const gen &x,GIAC_CONTEXT){"],
  // ... and an exact 0 fails the check against tegral's own error (int(trunc(x),x,-3/2,3/2) = [0,-2.9e-07])
  ["0029-int-trunc-split.patch", "giac-2.1.0/src/intg.cc", /return simplifier\(exactvalue,contextptr\);\s*\*logptr\(contextptr\) << gettext\("Error while checking exact value with approximate value, returning both!"\)/, "gen ck_int_numerically(const gen & f"],
  // G152, patch 0030: a negative real float to a float power k+1/2 is exp(e*ln(b)), whose real part is noise (evalf(sqrt(-pi))
  // = 4.1e-41+1.77*i at Digits 40, 9.6e-15+1.77*i at Digits 12), so acosh(cosh(3*sqrt(-pi))) took the other side of its cut
  ["0030-pow-half-odd-negative-float.patch", "giac-2.1.0/src/gen.cc", /return std::pow\(base\._DOUBLE_val,exponent\._DOUBLE_val\);\s*#endif\s*else\s*return exp\(exponent\*log\(base,contextptr\),contextptr\);/, "switch ( (base.type<< _DECALAGE) | exponent.type ) {"],
  ["0030-pow-half-odd-negative-float.patch", "giac-2.1.0/src/gen.cc", /\|\| base\.type==_FLOAT_ \|\| \( \(base\.type<_POLY \|\| base\.type==_FLOAT_\) && \(exponent\.type==_REAL \|\| exponent\.type==_DOUBLE_ \|\| exponent\.type==_FLOAT_\)\)\)\s*return exp\(operator_times\(exponent,log\(base,contextptr\),contextptr\),contextptr\);/, "Use matpow to force computation of a power of matrix via jordanisation"],
  // G135, patch 0019: atan keeps an exact argument on its cut symbolic (atan(2*i)), which Giac's cos rule reads on the other side
  ["0019-atan-exact-cut.patch", "giac-2.1.0/src/usual.cc", /atan\(b,contextptr\)\),_SEQ__VECT\)\);\s*gen tmp=evalf_double\(e,0,contextptr\);\s*if \(tmp\.type==_DOUBLE_\)\{/, "return symbolic(at_program,gen(makevecteur(a,0,atan(b,contextptr)),_SEQ__VECT));"],
  // G135, patch 0019: cos(atan(f)) = sqrt(1/(f^2+1)) takes the other root where f^2+1 is a negative real (cos(quote(atan(2*i))) = i*sqrt(3)/3)
  ["0019-atan-exact-cut.patch", "giac-2.1.0/src/usual.cc", /if \(u==at_atan\)\s*return sqrt\(inv\(pow\(f,2\)\+1,contextptr\),contextptr\);/, "return sqrt(1-pow(f,2),contextptr);\n      if (u==at_atan)"],
  // G96, patch 0006: symb_reim takes a non-integer power of a base of unknown sign as real (r=s, i=0)
  ["0006-reim-root-of-unknown-sign.patch", "giac-2.1.0/src/gen.cc", /is_positive\(-e,contextptr\)\)\{\s*r=pow\(-e,expo,contextptr\)\*cos\(cst_pi\*expo,contextptr\);\s*i=pow\(-e,expo,contextptr\)\*sin\(cst_pi\*expo,contextptr\);\s*\}\s*else \{\s*r=s;\s*i=0;/, "sommei.push_back(signei*(*it)*pow(r,n-j)*pow(i,j));"],
  // G176, patch 0035: limit has no rule for trunc (not in sign_floor_ceil_round_tab, no taylor), so it substitutes the point
  // (limit(trunc(x),x,-1,1) = -1, right 0)
  ["0035-limit-trunc-side.patch", "giac-2.1.0/src/series.cc", /direction=-1;\s*vecteur vsign\(loptab\(e,sign_floor_ceil_round_tab\)\);/, "static gen in_limit(const gen & e0,const identificateur & x,const gen & lim_point,int direction,GIAC_CONTEXT){"],
  ["0035-limit-trunc-side.patch", "giac-2.1.0/src/usual.cc", /sign_floor_ceil_round_tab_alias\[\]=\{\(alias_type\)&__sign,\(alias_type\)&__floor,\(alias_type\)&__ceil,\(alias_type\)&__round,\(alias_type\)&__sum,0\};/, "const alias_type sign_floor_ceil_round_tab_alias[]="],
  // G181, patch 0036: complex MPFR atanh is ln((1+e)/(1-e))/2 and atan's atanasln ln((i+e)/(i-e)), which cancel -log10|e|
  // digits for a small e (evalf(atanh(i/10^1000)) at Digits 40 was -0.5e-2000*i, evalf(atan(i/10^1000)) 0)
  ["0036-atanh-atan-small-complex.patch", "giac-2.1.0/src/usual.cc", /return e\._REALptr->atanh\(\);\s*if \( \(e\.type==_CPLX\) && \(e\.subtype \|\| e\._CPLXptr->type==_REAL\)\)\s*return no_context_evalf\(rdiv\(ln\(rdiv\(1\+e,1-e,contextptr\),contextptr\),plus_two\)\);/, "gen atanh(const gen & e0,GIAC_CONTEXT){"],
  ["0036-atanh-atan-small-complex.patch", "giac-2.1.0/src/usual.cc", /return plus_one_half\*cst_i\*ln\(rdiv\(cst_i\+e,cst_i-e,contextptr\),contextptr\);/, "static gen atanasln(const gen & e,GIAC_CONTEXT){"],
  // G169, patch 0038: a cdf's list x stays inside the formula (normald_cdf(0,1,list[1/2,3/2]) = (erf(list[…])+1)/2): the entry of
  // each cdf, icdf and UTP* has no list map (no apply2nd, no pas_ of ours); the first three of the 32 entries it adds one to
  ["0038-list-x-per-element.patch", "giac-2.1.0/src/moyal.cc", /^gen _normal_cdf\(const gen & g,GIAC_CONTEXT\)\{(?![\s\S]{0,700}(apply2nd|pas_map))/, "gen _normal_cdf(const gen & g,GIAC_CONTEXT){"],
  ["0038-list-x-per-element.patch", "giac-2.1.0/src/moyal.cc", /^gen _chisquare_cdf\(const gen & g,GIAC_CONTEXT\)\{(?![\s\S]{0,700}(apply2nd|pas_map))/, "gen _chisquare_cdf(const gen & g,GIAC_CONTEXT){"],
  ["0038-list-x-per-element.patch", "giac-2.1.0/src/moyal.cc", /^gen _UTPC\(const gen & args,GIAC_CONTEXT\)\{(?![\s\S]{0,700}(apply2nd|pas_map))/, "gen _UTPC(const gen & args,GIAC_CONTEXT){"],
  // G188, patch 0037: the integrator's propfrac step takes propf.back() of lvarx(den,x) without checking that it is not empty
  // (the view sweep's engine trapped: memory access out of bounds)
  ["0037-int-propfrac-empty-vars.patch", "giac-2.1.0/src/intg.cc", /vecteur propf=lvarx\(den,gen_x\);\s*gen_sort_f\(propf\.begin\(\),propf\.end\(\),islesscomplexthanf\);\s*nd=_quorem\(makesequence\(num,den,propf\.back\(\)\),contextptr\);/, "// Propfrac step"],
  // G179, patch 0039: int's variable (a name holding BesselJ(1,2) at 40 digits: Bad Argument Value) and fsolve's are read with what they hold
  ["0039-bound-variable-fresh-name.patch", "giac-2.1.0/src/intg.cc", /gen _integrate\(const gen & args_,GIAC_CONTEXT\)\{\s*bool setcplx=false;/, "gen _integrate(const gen & args_,GIAC_CONTEXT){"],
  ["0039-bound-variable-fresh-name.patch", "giac-2.1.0/src/solve.cc", /vecteur v\(plotpreprocess\(args,contextptr\)\);\s*gen res=undef;\s*res=in_fsolve\(v,contextptr\);/, "gen _fsolve(const gen & args,GIAC_CONTEXT){"],
  // G186, patch 0040: simplifier's search for an exact power of an integer base runs to N=int(log2 of the base's double),
  // and a base past the double range (10^330+7) has an infinite double: the loop never ends, with no interrupt check
  ["0040-simplifier-root-huge-base.patch", "giac-2.1.0/src/prog.cc", /gen b=evalf_double\(base,1,contextptr\);\s*if \(b\.type==_DOUBLE_\)\{\s*double bd=b\._DOUBLE_val;\s*bd=std::log\(bd\);\s*int N=int\(bd\/std::log\(2\.0\)\);/, "gen simplifier(const gen & g,GIAC_CONTEXT){"],
  // G187, patch 0041: a double exponent past the int range goes through int() (INT_MIN in wasm), and pow(gen,int) tests INT_MIN
  // with -exponent<0, which the compiler drops: 3.0^(-1e10) recursed until the stack overflowed
  ["0041-pow-double-exponent-int-range.patch", "giac-2.1.0/src/gen.cc", /case _DOUBLE___DOUBLE_:\s*if \(exponent\._DOUBLE_val==int\(std::floor\(exponent\._DOUBLE_val\+\.25\)\)\)/, "case _CPLX__INT_: case _IDNT__INT_:"],
  ["0041-pow-double-exponent-int-range.patch", "giac-2.1.0/src/gen.cc", /if \(exponent<0\)\{\s*if \(-exponent<0\)/, "gen pow(const gen & base, int exponent){"],
  // G170, patch 0042: ilaplace2 assumes its local name ` n` with sto, which keys the table by the name's characters, and never
  // purges it (the _purge line is commented out): every ilaplace left an entry under a freed name in VARS()
  ["0042-ilaplace-assumed-name-purged.patch", "giac-2.1.0/src/signalprocessing.cc", /sto\(gen\(makevecteur\(change_subtype\(2,1\)\),_ASSUME__VECT\),n,contextptr\);(?:(?!purge)[\s\S])*?return true;\s*\}/, "bool ilaplace2(const gen &g,const gen &s,const gen &x,gen &orig,GIAC_CONTEXT) {"],
  // G322, patch 0043: solve_ckrange drops a candidate whose evalf has an imaginary part that is_zero does not take for 0, and
  // epsilon inside solve is 10^-Digits, so the rounding of an MPFR rootof (the real root of x^3-x-1 at Digits 40) dropped it;
  // solve_inequation keeps a double test point complex by the same epsilon
  ["0043-solve-ckrange-imag-noise.patch", "giac-2.1.0/src/solve.cc", /if \(!\(isolate_mode &1\) && \( \(sol\.type==_CPLX && !is_zero\(im\(sol,contextptr\),contextptr\)\)/, "static void solve_ckrange(const identificateur & x,vecteur & v,int isolate_mode,GIAC_CONTEXT){"],
  ["0043-solve-ckrange-imag-noise.patch", "giac-2.1.0/src/solve.cc", /testval=evalf_double\(testval,1,contextptr\);\s*if \(testval\.type==_CPLX && is_zero\(\*\(testval\._CPLXptr\+1\),contextptr\)\)/, "gen testval;"],
  // G325, patch 0044: sqrt's exact complex branch normalizes the imaginary part only, so re(1-x*x) for x = sqrt(-2)-10^35 kept
  // sqrt(2)*sqrt(2) and normalize_sqrt took the sign of a nested root at Digits (asin(sqrt(-2)-10^35) the conjugate at Digits 40)
  ["0044-sqrt-complex-real-part-normal.patch", "giac-2.1.0/src/usual.cc", /a=re\(e,contextptr\);b=ratnormal\(im\(e,contextptr\),contextptr\);/, "// sqrt of an exact complex number"],
  // G340, patch 0045: algnum_convert rewrites only the rootofs lvar lists at the top level, so one inside a power kept its place and
  // the power's base was written with the generator's variable (normal(sqrt(1+sqrt(1+2^(1/3)))) = 0.00732, right 1.58218)
  ["0045-algnum-convert-nested-rootof.patch", "giac-2.1.0/src/sym2poly.cc", /v=lvar\(e\);\s*vecteur vr,wr;\s*\/\/ rewrite rootofs inside e\s*for \(int i=0;i<v\.size\(\);\+\+i\)\{\s*if \(v\[i\]\.is_symb_of_sommet\(at_rootof\)\)\{/, "int algnum_convert(const gen & e_,gen & E,gen & G,vecteur & syst,vecteur & vars,vecteur & v,vecteur & varapprox,ext_param_t & extpar,GIAC_CONTEXT){"],
  // G340f1: ... and it writes a rewritten rootof's generator as the one-argument rootof(pmin), whose x^2-rootof(pmin) the power
  // branch's _factors splits (the root set to 1) once 0045 rewrites a rootof under a power (normal(sqrt(2^(1/3)+3^(1/3))) = 1, right 1.64382803851)
  ["0045-algnum-convert-nested-rootof.patch", "giac-2.1.0/src/sym2poly.cc", /pmin\.subtype=_POLY1__VECT;\s*wr\.push_back\(horner\(p,symbolic\(at_rootof,pmin\)\)\);/, "int algnum_convert(const gen & e_,gen & E,gen & G,vecteur & syst,vecteur & vars,vecteur & v,vecteur & varapprox,ext_param_t & extpar,GIAC_CONTEXT){"],
  // G226, patch 0046: shiftrotate shifts an _INT_ with the C >> and << (the count read mod 32, a left shift wrapping into the sign bit)
  // and returns a _ZINT unchanged (shift(1,-70) = 64, shift(2^70,1) = 2^70)
  ["0046-shift-integer-exact.patch", "giac-2.1.0/src/ti89.cc", /if \(a\.type==_INT_\)\{\s*if \(right\)\s*return a\.val >> nbre;\s*else\s*return a\.val << nbre;/, "static gen shiftrotate(const gen & g,bool right){"],
  // G331, patch 0047: tsimplify_common converts each ln argument with alg_lvar's variables and goes on with an undef one (alg_lvar
  // drops ln(rootof(…))), so decompose recursed to a stack overflow (F214) or expanded_ln looped for ever
  ["0047-tsimplify-ln-undef-arg.patch", "giac-2.1.0/src/subst.cc", /vecteur vars\(alg_lvar\(argln\)\);\s*\/\/ FIXME alg_lvar for alg ext but requires decompose to work!\s*for \(int i=0;i<s;\+\+i\)\s*argln\[i\]=e2r\(argln\[i\],vars,contextptr\);\s*\/\/ extensions must be treated separately/, "vecteur vars(alg_lvar(argln));"],
  // G308, patch 0048: is_one of a complex tests its imaginary part with is_zero, which compares a float with epsilon (1e-12), so
  // 1+1e-15*i was one: pow returned the base ((1+i/10^15)^(1/3) at Digits 40), operator_times the other factor (evalf(1+i/10^15)*x = x)
  ["0048-complex-is-one-exact.patch", "giac-2.1.0/src/gen.cc", /case _CPLX:\s*return is_one\(\*a\._CPLXptr\) && is_zero\(\*\(a\._CPLXptr\+1\)\);/, "bool is_one(const gen & a){"],
  // G353, patch 0049: stddev (stddev, stddevp, variance of a list or a matrix) sums x^2 in one pass and subtracts s*mean^2, which
  // cancels in floats (variance([1.1,1.1,1.1]) = -7.1e-15 at Digits 12; a stored float list gave stddevp 1e-31*i in Home)
  ["0049-stddev-float-two-pass.patch", "giac-2.1.0/src/permu.cc", /somme = somme \+ \(\*jt\)\*\(\*jt\);\s*\}\s*if \(variance!=3\)\s*res\.push_back\(sqrt\(rdiv\(somme-s\*moyenne\[i\]\*moyenne\[i\]/, "vecteur stddev(const matrice & m,bool column,int variance){"],
  // G359, patch 0050: proot's balance and in_proot take eps1=1/(the double of the largest coefficient), 0 past the double range,
  // and convert -log(0) to int (int(+inf)): mpfr_init2 got INT_MAX bits and aborted (proot([1,0,10^400,1]) trapped the engine)
  ["0050-proot-huge-coefficients.patch", "giac-2.1.0/src/vecteur.cc", /double eps1=1\/\(evalf_double\(maxv,1,contextptr\)\._DOUBLE_val\);\s*if \(debug_infolevel\)\s*CERR << "proot coefficients ratio /, "gen bestg=accurate_evalf(gen(best),90);"],
  ["0050-proot-huge-coefficients.patch", "giac-2.1.0/src/vecteur.cc", /double eps1=1\/\(evalf_double\(maxvt,1,contextptr\)\._DOUBLE_val\);\s*if \(debug_infolevel\)\s*CERR << "proot after shift: coefficients ratio /, "gen shift(-v[1]/v[0]/int(v.size()+1));"],
  // G405, patch 0050: protect_sort drops a root == to the one before, and == of two reals is an absolute 1e-12, so two roots
  // realroot isolated apart (1 -+ 5.7735E-16 of x^3-3*x+2-10^-30) were one
  ["0050-proot-huge-coefficients.patch", "giac-2.1.0/src/solve.cc", /if \(res\.empty\(\) \|\| \*it!=res\.back\(\)\)/, "vecteur protect_sort(const vecteur & res,GIAC_CONTEXT){"],
  // G870, patch 0050: in_solve's general branch isolates a polynomial's roots by realroot to epsilon (1e-12) at any Digits
  ["0050-proot-huge-coefficients.patch", "giac-2.1.0/src/solve.cc", /newv=gen2vecteur\(_realroot\(gen\(makevecteur\(w_orig,epsilon\(contextptr\),at_evalf\),_SEQ__VECT\),contextptr\)\);/, "gen w_orig;"],
  // G360, patch 0051: in_limit has no rule for iPart (no series rule, not in sign_floor_ceil_round_tab), so it substitutes the point
  ["0051-limit-ipart-as-trunc.patch", "giac-2.1.0/src/series.cc", /direction=-1;\s*vecteur vsign\(loptab\(e,sign_floor_ceil_round_tab\)\);/, "static gen in_limit(const gen & e0,const identificateur & x,const gen & lim_point,int direction,GIAC_CONTEXT){"],
  // G378, patch 0052: sym2rxrootnum takes arg(num) from evalf(num), so on the cut (a negative real num) the sign of a rounding
  // imaginary part chose the root (simplify(sqrt(acosh(-1/2)^2)) = -ln((i*sqrt(3)-1)/2))
  ["0052-sqrt-root-pick-at-cut.patch", "giac-2.1.0/src/sym2poly.cc", /if \(hasevalf\)\s*numprevf=arg\(numprevf,contextptr\);\s*for \(f_it=f\.begin\(\);/, "static bool sym2rxrootnum(vecteur & v,const vecteur & lv,gen & num,gen & tmpden,GIAC_CONTEXT){"],
  // G557, patch 0053: algnum_rewritable writes a biquadratic E as shift +- sqrt(sol) and takes the minus sign when is_positive(E-shift)
  // is false, as for any complex E (normal(sqrt(2)+i*sqrt(3)) gave its negative)
  ["0053-algnum-complex-root-sign.patch", "giac-2.1.0/src/sym2poly.cc", /e=normalize_sqrt\(e,contextptr\);\s*if \(!is_positive\(Eapproxshift,contextptr\)\)\s*e=-e;/, "gen Eapproxshift=Eapprox-shift;"],
  // ... and algnum_normal and algnum_rref write the generator as rootof([1,0],pminv) with no check that its value r is that root
  // (normal(sqrt(10^(1/3)-sqrt(6))) was a rootof worth 2.1457, right 0.5432*i)
  ["0053-algnum-complex-root-sign.patch", "giac-2.1.0/src/sym2poly.cc", /ext=rootofallowed\?algebraic_EXTension\(makevecteur\(1,0\),pminv\):rexact;\s*r=_evalf\(makesequence\(rexact,extpar\.digits\),contextptr\);\s*nums=/, "  bool algnum_normal(gen & e,GIAC_CONTEXT){\n#ifdef"],
  ["0053-algnum-complex-root-sign.patch", "giac-2.1.0/src/sym2poly.cc", /ext=rootofallowed\?algebraic_EXTension\(makevecteur\(1,0\),pminv\):rexact;\s*r=_evalf\(makesequence\(rexact,extpar\.digits\),contextptr\);\s*nums=/, "++l; ++c;"],
  // G617, patch 0054: in_sumab's branch for c*(-1)^k/k^p from a multiplies sum((-1)^k/k^p,k,a,inf) by -c*(-1)^a (the sign flipped for an
  // even a: sum((-1)^k/k^2,k,2,inf) = pi^2/12-1), and for p = 1 takes the harmonic sum off ln(2) (sum((-1)^k/k,k,3,inf) = 3/2-ln(2))
  ["0054-alternating-sum-start.patch", "giac-2.1.0/src/intgab.cc", /plus_inf\),contextptr\);\s*res = -res\*subst\(g\/R,x,a,false,contextptr\);/, "// coeff*sum((-1)^k/k^pui,k,a,inf)"],
  ["0054-alternating-sum-start.patch", "giac-2.1.0/src/intgab.cc", /res = res-_sum\(makesequence\(R,x,1,a\.val-1\),contextptr\);\s*res=res\*subst\(g\/R,x,1,false,contextptr\);/, "// coeff*sum((-1)^k/k^pui,k,a,inf)"],
  // G770 (F470), patch 0055: _integrate's 4-argument branch previews the integrand numerically for its log, which integrates an inner
  // integral at every sample point (int(int(x^2+y^2,y,0,3),x,0,2): 1.7 million interrupt checks); G787: anchored on the 4-argument test, 123
  // chars before it (from `gen _integrate(` it lies about 2,900 chars on, at the edge of the 3,000-char window in the 22 Nov tree)
  ["0055-nested-integral-no-preview.patch", "giac-2.1.0/src/intg.cc", /if \(x\.type==_IDNT && a\.type!=_DOUBLE_ && b\.type!=_DOUBLE_\)\{\s*gen v0=evalf_double\(v\[0\],1,contextptr\),resapprox,tmp;/, "if (args.type==_VECT && args._VECTptr->size()==4){"],
  // G620 (F434), patch 0056: in_limit's "Rewrite constants" step tsimplifies the numeric constants (cosh(1) to exponentials) and leaves
  // an x-dependent cosh(1+x), whose series starts with cosh(1): limit((cosh(1+x)-cosh(1))/x,x,0) = infinity
  ["0056-limit-hyperbolic-constants.patch", "giac-2.1.0/src/series.cc", /cv\.push_back\(rv\[i\]\);\s*\}\s*if \(!cv\.empty\(\)\)\{\s*gen cvg=tsimplify\(cv,contextptr\);/, "// Rewrite constants"],
  // G398, patch 0057: ln(inv(f)) = -ln(f) (and ln of the fraction 1/d, -ln(d)) and sqrt(inv(f)) = inv(sqrt(f)) for any f, the conjugate
  // for a negative real f (ln(1/(1-sqrt(2))) = -ln(1-sqrt(2)), 0.881-pi*i; sqrt(1/(pi-4)) = 1/sqrt(pi-4), -1.079*i), and G783: for a free
  // name before it has a value (ln(1/y) = -ln(y), so subst(ln(1/y),y=-2) = -ln(-2), the conjugate)
  ["0057-ln-sqrt-inv-negative-real.patch", "giac-2.1.0/src/usual.cc", /if \(e\._SYMBptr->sommet==at_inv && e\._SYMBptr->feuille\.type!=_VECT\)\s*return -ln\(e\._SYMBptr->feuille,contextptr\);[\s\S]{0,400}?if \(e\.type==_FRAC && e\._FRACptr->num==1\)\s*return -ln\(e\._FRACptr->den,contextptr\);/, "return apply_to_equal(e,ln,contextptr);"],
  ["0057-ln-sqrt-inv-negative-real.patch", "giac-2.1.0/src/usual.cc", /if \(e\.is_symb_of_sommet\(at_inv\)\)\s*return inv\(sqrt\(e\._SYMBptr->feuille,contextptr\),contextptr\);/, "return symbolic(at_program,gen(makevecteur(a,0,sqrt(b,contextptr)),_SEQ__VECT));"],
  // G786, patch 0058: ascsort (under median, quartile1, quartile3, quantile, quartiles) writes 0 for an element whose evalf is no double,
  // so a float list above 14 digits (MPFR elements) sorted as zeros (quartile1(evalf([1,2,3,4,5,6])) = 0.0 at Digits 20)
  // G786f1: the same 0 for an element with no real value (a complex: median([1+i,2+i,3+i]) = 0.0), and median, quartile1,
  // quartile3, quantile and quartiles (misc.cc) take ascsort's rows as they come, with no error
  ["0058-ascsort-mpfr-elements.patch", "giac-2.1.0/src/permu.cc", /tmp=evalf\(tmp,1,0\);\s*if \(tmp\.type!=_DOUBLE_\)\s*vv\[j\]=0;/, "matrice ascsort(const matrice & m,bool column){"],
  ["0058-ascsort-mpfr-elements.patch", "giac-2.1.0/src/misc.cc", /return mtran\(ascsort\(mtran\(vecteur\(1,v\)\),true\)\)\[int\(std::ceil\(v\.size\(\)\/4\.0\)\)-1\]\[0\];/, "gen _quartile1(const gen & g,GIAC_CONTEXT){"],
  // G789, patch 0060: median, quartile1 (and quartile3, quantile, quartiles) sort a list that is not fully numeric with
  // islesscomplexthanf_sort, by form: undef and a free name take a place, -inf comes last (median([3,1,-inf]) = 3, right 1)
  ["0060-median-list-by-value.patch", "giac-2.1.0/src/misc.cc", /if \(!is_fully_numeric\(evalf\(v,1,contextptr\)\)\)\{\s*islesscomplexthanf_sort\(v\.begin\(\),v\.end\(\)\);\s*return v\[int\(std::ceil\(v\.size\(\)\/2\.0\)\)-1\];/, "gen _median(const gen & g,GIAC_CONTEXT){"],
  ["0060-median-list-by-value.patch", "giac-2.1.0/src/misc.cc", /if \(!is_fully_numeric\(evalf\(v,1,contextptr\)\)\)\{\s*islesscomplexthanf_sort\(v\.begin\(\),v\.end\(\)\);\s*return v\[int\(std::ceil\(v\.size\(\)\/4\.0\)\)-1\];/, "gen _quartile1(const gen & g,GIAC_CONTEXT){"],
  // G399, patch 0059: arg of a power and of a product returns _smod(x,2*pi), whose range is [-pi,pi) (x-m*round(x/m), round(1/2) = 1),
  // so the arg of a negative real reached that way was -pi (arg((i*pi)^2) = 2*pi/2-2*pi, arg(i*pi*i) = pi/2+pi/2-2*pi)
  ["0059-arg-negative-real-pi.patch", "giac-2.1.0/src/gen.cc", /gen res=im\(ln\(af\._VECTptr->front\(\),contextptr\)\*af\._VECTptr->back\(\),contextptr\);\s*return _smod\(makesequence\(res,cst_two_pi\),contextptr\);/, "gen arg(const gen & a,GIAC_CONTEXT){"],
  ["0059-arg-negative-real-pi.patch", "giac-2.1.0/src/gen.cc", /if \(nonzero>1\)\s*return _smod\(makesequence\(res,cst_two_pi\),contextptr\);/, "gen arg(const gen & a,GIAC_CONTEXT){"],
  // G553, patch 0061: _floor's MPFR branch takes a negative value as its truncation when is_zero(res-tmp), an absolute 1e-12 at any
  // Digits, so ceil(pi*10^-13) = 0 and floor(-pi*10^-13) = 0 (ceil is -floor(-x), round floor(x+1/2))
  ["0061-floor-mpfr-working-precision.patch", "giac-2.1.0/src/usual.cc", /gen res=real2int\(tmp,contextptr\);\s*if \(is_strictly_positive\(-tmp,contextptr\) && !is_zero\(res-tmp,contextptr\)\)\s*return res-1;/, "static bool warnfloor=true;"],
  // G551, patch 0062: bitand, bitor and bitxor set the _INT_ beside a _ZINT with mpz_set_ui, which reads a negative int as 2^32+v
  // (bitand(-2,2^64-1) = 4294967294, bitor(-1,2^31) = 4294967295); the canary is giac_bitand's _INT___ZINT case
  ["0062-bitops-signed-small-integer.patch", "giac-2.1.0/src/misc.cc", /case _INT___ZINT:\s*e = new ref_mpz_t;\s*mpz_set_ui\(e->z,a\.val\);\s*mpz_and\(e->z,e->z,\*b\._ZINTptr\);/, "gen giac_bitand(const gen & a,const gen & b){"],
  // G791 (F476), patch 0072: giac_hamdist sets the _INT_ beside a _ZINT with mpz_set_ui (hamdist(-1,2^40) = 33) and counts integers of
  // opposite signs (mpz_hamdist's largest bit count: hamdist(-2^40,2^40) = 4294967295; hamdist(-1,2) = 30); the canary is the _INT___ZINT case
  ["0072-hamdist-signed-opposite-signs.patch", "giac-2.1.0/src/misc.cc", /case _INT___ZINT:\s*mpz_set_ui\(e->z,a\.val\);\s*t=mpz_hamdist\(e->z,\*b\._ZINTptr\);/, "gen giac_hamdist(const gen & a,const gen & b){"],
  // G554 (F305), patch 0063: numeric_matrix_exp's loop reads linfnorm(term)._DOUBLE_val, a double from an MPFR norm above Digits 14,
  // so exp of a float matrix was the identity (exp(evalf([[1,2],[3,4]])) at Digits 40)
  ["0063-matrix-exp-working-precision.patch", "giac-2.1.0/src/usual.cc", /for \(double j=2;j<max_numexp && linfnorm\(eee,contextptr\)\._DOUBLE_val>eps;\+\+j\)\{/, "static gen numeric_matrix_exp(const gen & e,double eps,GIAC_CONTEXT){"],
  // G790 (F475), patch 0064: mmult_atranb's sparse loop skips a left entry with is_zero(acur,context0), an absolute 1e-12 at any Digits
  // (and matrix_density counts zeros the same way), so a left factor of floats below 1e-12 gave the zero matrix at Digits 40
  ["0064-mmult-tiny-float-factor.patch", "giac-2.1.0/src/vecteur.cc", /const gen & acur=\*it;\s*if \(is_zero\(acur,context0\)\)\{\s*int p=1;\s*\+\+it;\s*for \(; \(it!=itend\) && is_zero\(\*it,context0\);/, "double a_density=matrix_density(a),b_density=matrix_density(btran);"],
  // G622 (F436), patch 0068: linear_combination, the row operation of mrref at Digits > 14, keeps a cancelled MPFR entry (trim tests
  // doubles only) and rref_reduce's pivot test is is_exactly_zero, so the cancelled pivot of a singular float matrix was a pivot
  // (rank(evalf([[1,2,3],[4,5,6],[7,8,9]])) = 0 at Digits 15, rref the identity, ker [])
  ["0068-float-rref-cancelled-pivot.patch", "giac-2.1.0/src/vecteur.cc", /if \(is_one\(c\)\)\{\s*for \(;jt1!=it1end;\+\+jt1,\+\+it2\)\{\s*\*jt1=trim\(c1\*\(\*jt1\)\+c2\*\(\*it2\),c1,eps\);/, "void linear_combination(const gen & c1,const vecteur & v1,const gen & c2,const vecteur & v2,const gen & c,const gen & cinv,vecteur & v,double eps,int cstart){"],
  // ... is_blockmatrix (under det and inv) splits at entries is_zero takes for 0, 1e-12 at any scale (det(evalf([[10^-13,2*10^-13],[3*10^-13,4*10^-13]])) = 1e-13)
  ["0068-float-rref-cancelled-pivot.patch", "giac-2.1.0/src/vecteur.cc", /if \(is_zero\(ai\[j\]\) && is_zero\(\(\*a\[j\]\._VECTptr\)\[i\]\)\)/, "bool is_blockmatrix(const matrice & a,vector<int> & p){"],
  // ... and mrref's det-only path, after that split, returns the first block's det alone when is_zero takes it for 0 (F479:
  // det(evalf([[2*10^-13,0],[0,3*10^-13]])) = 2e-13)
  ["0068-float-rref-cancelled-pivot.patch", "giac-2.1.0/src/vecteur.cc", /det=mdet\(a1,contextptr\);\s*if \(is_zero\(det\)\)\s*return 1;/, "if (rref_or_det_or_lu==-1){ /* det only */"],
  // ... and _rank counts the rows of mrref's result that are not is_zero (pivots below 1e-12: rank(evalf([[1,1],[1,1+10^-20]])) = 0 at Digits 40)
  ["0068-float-rref-cancelled-pivot.patch", "giac-2.1.0/src/misc.cc", /mr=mrref\(mr,contextptr\);\s*int r=int\(mr\.size\(\)\);\s*for \(;r;--r\)\{\s*if \(!is_zero\(mr\[r-1\]\)\)/, "gen _rank(const gen & args,GIAC_CONTEXT){"],
  // G793, G793f1, patch 0065: _lcm returns lcm(a,b) = normal(a/gcd(a,b))*b as it comes, the sign of the product, for integers and
  // fractions of integers alike (lcm(-4,6) = -12, lcm(-4) = -4, lcm(1/2,-1/3) = -1, lcm(-1/2) = -1/2)
  ["0065-lcm-integers-positive.patch", "giac-2.1.0/src/usual.cc", /if \(args\.type!=_VECT\)\s*return args;[\s\S]{0,300}?return apply\(\*it,\*\(it\+1\),lcm\);\s*gen res\(\*it\);\s*for \(\+\+it;it!=itend;\+\+it\)\s*res=lcm\(res,\*it\);\s*return res;/, "gen _lcm(const gen & args,GIAC_CONTEXT){"],
  // G792, patch 0066: sin (and cos, sinh, cosh) send a float matrix to analytic_apply, which diagonalises in doubles over the complex
  // eigenvalues and leaves imaginary noise (sin(evalf([[0,1],[-1,0]])) = [[2.998e-15*i,1.17520119364],…] at Digits 12)
  ["0066-matrix-trig-series.patch", "giac-2.1.0/src/usual.cc", /if \(is_squarematrix\(e\)\)\s*return analytic_apply\(at_sin,\*e\._VECTptr,contextptr\);/, "gen sin(const gen & e0,GIAC_CONTEXT){"],
  // G803 (F240), patch 0067: _convert sets the list's subtype from the last argument's val with no test that it is an _INT_, so a
  // fraction, a float or a name gave a subtype from its pointer's bits (convert(129,2,1/2) = [129,1/2], pnt[…] or gr2d(logo(…)))
  ["0067-convert-subtype-integer.patch", "giac-2.1.0/src/prog.cc", /default:\s*return gensizeerr\(contextptr\);\s*\}\s*\}\s*#endif\s*g\.subtype=v\.back\(\)\.val;/, "case _SET__VECT:"],
  // G802 (F481), patch 0069: rdiv (and sym_add, sym_sub, _division) takes accurate_evalf's result as converted when it is_approx, one
  // float entry for a vector, while exp(1) stays symbolic: [0.1,exp(1)]/2 at Digits 40 called rdiv with the same vector until the stack overflowed
  ["0069-vector-mpfr-arith-recursion.patch", "giac-2.1.0/src/gen.cc", /gen a2=accurate_evalf\(a,mpfr_get_prec\(b\._REALptr->inf\)\);\s*if \(a2\.is_approx\(\)\)\s*return rdiv\(a2,b,contextptr\);/, "if (a==b && a.type!=_REAL && b.type!=_REAL)"],
  // G804 (F486), patch 0070: sym_add (and sym_sub, sym_mult, rdiv, _division) takes an operand accurate_evalf leaves symbolic (pi/10^11)
  // at has_evalf's Digits, the default's under vector arithmetic's context0: [[pi]]/10^11+evalf([[30000000]]) = [[30000000.0]] at Digits 30
  ["0070-vector-entry-mpfr-precision.patch", "giac-2.1.0/src/gen.cc", /b2=accurate_evalf\(b,mpfr_get_prec\(a\._REALptr->inf\)\);\s*if \(b2\.is_approx\(\)\)\s*return a\+b2;/, "gen sym_add(const gen & a,const gen & b,GIAC_CONTEXT){"],
  // ... and Eta (under Zeta) sums its series with the terms of 16 digits at any precision (Zeta(1/2+i) right to about 20 digits at Digits 40)
  ["0070-vector-entry-mpfr-precision.patch", "giac-2.1.0/src/usual.cc", /int ndigits=16; \/\/ FIXME\? use decimal_digits;\s*double n=/, "gen Eta(const gen & s,int ndiff,GIAC_CONTEXT){"],
  // G806 (F486), patch 0071: rref_reduce's det of a matrix with a column of zeros is the exact integer 0, for a float matrix too, so a
  // column the rounding took for 0 read as exact (det(exp(approx([[9.81,2,10!],[pi,7,pi],[0.3,pi,2.5]]))) = 0 at any Digits)
  ["0071-float-pivot-rounding-decision.patch", "giac-2.1.0/src/vecteur.cc", /status=3;\s*if \(rref_or_det_or_lu==1\)\{\s*det=0;\s*return 1;/, "else { // if pivot is 0 increment either the line or the col"],
  // G808 (F497), patch 0073: symb_abs (real mode) returns exp(z) for abs(exp(z)) whenever z holds no literal i (!has_i), so
  // abs(exp(asin(pi))) was exp(asin(pi)), a complex number (right exp(pi/2)); the canary is that test in symb_abs
  ["0073-abs-exp-real-argument.patch", "giac-2.1.0/src/gen.cc", /if \(!has_i\(s\)\)\{\s*if \(u==at_exp \|\| \( \(u==at_sqrt && is_positive\(f,contextptr\)\)/, "static gen symb_abs(const symbolic & s,GIAC_CONTEXT){"],
  // G811 (F480), patch 0074: exp (and sin, cos, sinh, cosh) send an exact matrix to analytic_apply, which finds eigenvalues it
  // cannot find exactly in doubles at any Digits (exp(10^-14*[[pi,1/5,2000],[1/1000,pi,1],[981/100,1/10,7]])[2][1] = 5.3e-17 at Digits 30)
  ["0074-exact-matrix-function-series.patch", "giac-2.1.0/src/usual.cc", /if \(is_fully_numeric\(e\)\)\s*return numeric_matrix_exp\(e,epsilon\(contextptr\),contextptr\);\s*return analytic_apply\(at_exp,\*e\._VECTptr,contextptr\);/, "// check for numeric entries -> numeric exp"],
  // G817 (F499), patch 0075 (after 0018): pow takes (a^b)^c as a^(b*c) for any base with no literal i, a complex b or c too
  // ((1904^asin(pi))^(57/5) = 1904^(57/5*asin(pi)), im(b*ln(a)) = -13.68: another branch; G817f1: (1904^asin(pi))^(i/2) =
  // 1904^(i/2*asin(pi))); the canary is 0018's cause
  ["0075-pow-of-pow-complex-exponent.patch", "giac-2.1.0/src/gen.cc", /return inv\(pow\(base\._SYMBptr->feuille,exponent,contextptr\),contextptr\);\s*if \(u==at_pow && !has_i\(base\)\)\{/, "if (u==at_inv && base._SYMBptr->feuille.type==_SYMB"],
  // G622f2 (nightly 259 C2), patch 0076: minv takes mrref's result whatever its pivots, so a float matrix singular but for its rounding
  // was inverted through a pivot that is rounding alone (inv(evalf(A)^2), row 3 of A = row 1 + row 2, entries of 1e27 to 1e37), and the
  // double path's zero pivot gave infinity entries (inv(evalf([[1,2],[2,4]])) at Digits 12); the canary is minv's unchecked return
  ["0076-float-pivot-lost-not-invertible.patch", "giac-2.1.0/src/vecteur.cc", /2\*256,0,convert_internal,algorithm,0,\s*contextptr\);\s*if \(!ok\)\s*return false;\s*if \(debug_infolevel\)\s*CERR << CLOCK\(\)\*1e-6 << " remove identity"/, "CERR << CLOCK()*1e-6 << \" identity added\""],
  // G816 (nightly 259 C6), patch 0077: analytic_apply diagonalises with egv under no budget of its own; egv of exp of an exact
  // singular 3x3 (10^-13*[[exp(1),602/10^17,2],[3/10,pi,7],[exp(1)+3/10,602/10^17+pi,9]]) for sin ran past Giac's 600 s clock;
  // the canary is analytic_apply's unbounded egv call
  ["0077-exact-matrix-analytic-step-budget.patch", "giac-2.1.0/src/vecteur.cc", /complex_mode\(true,contextptr\);\s*withsqrt\(true,contextptr\);\s*if \(!egv\(m,p,d,contextptr,true,false,false\)\)/, "matrice analytic_apply(const gen &ux,const gen & x,const matrice & m,GIAC_CONTEXT){"],
  // G819 (casback nightly 268, 269), patch 0078: simplify's root substitution takes any identifier of a root's base as its variable, pi
  // too: pi -> pi^2, sqrt(pi) -> pi, and the evaluation made cos(sqrt(pi)) the constant cos(pi) (simplify(tan(sqrt(pi))) = 0)
  ["0078-simplify-root-of-pi.patch", "giac-2.1.0/src/subst.cc", /if \(var\.type==_IDNT && is_linear_wrt\(vbase,var,a,b,contextptr\) && !is_zero\(a=ratnormal\(a,contextptr\)\)\)\{/, "// first check for a fractional power -> substitution"],
  // G560 (F321), patch 0079: algnum_convert's loop over the selected factor's coefficients is `for (int i=…)`, which hides the variable
  // index i, so vars.begin()+i read past the end of vars (simplify((sqrt(2)+i)^(1/3)) trapped the engine)
  ["0079-algnum-convert-factor-coefficient-index.patch", "giac-2.1.0/src/sym2poly.cc", /\/\/ code not tested, needs an example\s*for \(int i=0;i<curP\.size\(\);\+\+i\)\{\s*fxnd\(curP\[i\],ggn,ggd\);/, "// replace syst.back() using curP"],
  // G560 (F321), patch 0080: gen::re (and im, conj) of an _EXT takes the coefficients' parts with the generator kept, right only for a
  // real generator (re(%%{[1,0]:[1,0,1]%%}) was itself, im 0); the canary is gen::re's _EXT case
  ["0080-re-im-algebraic-complex-generator.patch", "giac-2.1.0/src/gen.cc", /case _EXT:\s*return algebraic_EXTension\(_EXTptr->re\(contextptr\),\*\(_EXTptr\+1\)\);/, "gen gen::re(GIAC_CONTEXT) const {"],
  // G613 (F428), patch 0081: linear_integrate_nostep's substitution t = f(x) for f linear over linear puts the remainder it cannot
  // integrate (tmprem, in t) back with no factor f'(x) (int(tan(1/x),x) = integrate(-tan(1/x)/((1/x)^2),x)); the canary is that return
  ["0081-int-mobius-substitution-remainder-factor.patch", "giac-2.1.0/src/intg.cc", /e=linear_integrate_nostep\(e,gen_x,tmprem,intmode,contextptr\);\s*remains_to_integrate=remains_to_integrate\+complex_subst\(tmprem,gen_x,f,contextptr\);\s*return complex_subst\(e,gen_x,f,contextptr\);/, "// let f=x, gen_x=(B*x-b)/(-A*x+a)"],
  // G614 (F426), patch 0082: in_sumab's residue path takes singular(g,x), which honours an assumption on the index (singular(1/k^2,k)
  // is [] after assume(k>0)), so the pole at 0 was lost and g(0) = 1/0 made sum(1/k^2,k,1,inf) infinity; the canary is that call on x
  ["0082-sum-residue-assumed-index.patch", "giac-2.1.0/src/intgab.cc", /vecteur v=singular\(g,x,contextptr\);\s*if \(is_undef\(v\)\)\s*return false;\s*gen g2=g\*cst_pi\*symb_cos\(cst_pi\*x\)\/symb_sin\(cst_pi\*x\);/, "// find the value of int(cos(pi*x)/sin(pi*x)*g,circle(0,R))"],
  // G619 (F432, F433), patch 0083: sumab_int turns do_lnabs off for every sum (the integrator then dropped the atan of a complex pair
  // of roots: sum(1/(k*(4*k+1)),k,1,inf) = 2-3*ln(2)), and in_sumab_int's integer branch has no test for an infinite value at 0
  // (sum(1/(k*(k+3)),k,1,inf) = infinity); sumab_ps's local name, assumed with sto, is purged before return true only
  // A negative real ratio keeps do_lnabs too (-1 after a fractional shift: sum((-1)^k/(2*k+1),k,0,inf) = pi/4); golden g619f1-keep-sum-alt-* watch it
  ["0083-sum-rational-name-purge.patch", "giac-2.1.0/src/intgab.cc", /bool b=do_lnabs\(contextptr\);\s*do_lnabs\(false,contextptr\);\s*\/\/ bool c=complex_mode\(contextptr\);/, "static bool sumab_int(gen & tmp1,const gen & gx,const vecteur & decals,const gen & lcoeff,GIAC_CONTEXT){"],
  ["0083-sum-rational-name-purge.patch", "giac-2.1.0/src/intgab.cc", /tmp1=tmp1-limit\(tmp1,\*gx\._IDNTptr,0,1,contextptr\);\s*tmp1=tmp1\*pow\(gx,decals\[i\],contextptr\);/, "static bool in_sumab_int(gen & tmp1,const gen & gx,const vecteur & decals,const gen & lcoeff,GIAC_CONTEXT){"],
  // G821 (night review 2026-12-04, be-1), patch 0084: LambertW's MPFR routine starts Halley from the double LambertW, which is -1 within
  // 1e-13 of -1/e, and its step divides by w+1 = 0 there (LambertW(-exp(-1)+10^-20) = -1 at any Digits); the canary is that guess
  ["0084-lambertw-branch-point.patch", "giac-2.1.0/src/moyal.cc", /gen w=evalf_double\(z,1,context0\);\s*if \(w\.type==_DOUBLE_\)\{\s*w=LambertW\(complex<double>\(w\._DOUBLE_val,0\),n\);/, "gen LambertW(const gen & Z,int n){"],
  // G559 (F312), patch 0085: egv's Schur branch for a numeric matrix of MPFR (or complex double) entries ends with schur_eigenvectors,
  // which leaves d the diagonalised Schur matrix even when only the eigenvalues are asked, so eigenvals(evalf([[1,2],[3,4]])) at
  // Digits 40 was [5.37…,0],[0,-0.372…]; the canary is that return
  ["0085-eigenvals-float-matrix-diagonal.patch", "giac-2.1.0/src/vecteur.cc", /std_matrix_gen2matrice_destroy\(H,d\);\s*return ans && schur_eigenvectors\(p,d,eps,contextptr\);\s*\}\s*\} \/\/ end if \(numeric_matrix\)/, "matrix_complex_double H2;"],
  // G603f1 (T6a F404), patch 0086: _product sends a number bound that is not whole straight from quote_eval to the polynomial route,
  // which interpolates through Gamma (product(k,k,1,5/2) = 15*sqrt(pi)/8), where _sum takes ceil and floor; the canary is that step
  ["0086-product-number-bounds-whole-k.patch", "giac-2.1.0/src/ti89.cc", /v=quote_eval\(v,makevecteur\(v\[1\]\),contextptr\);\s*gen n=v\[1\];\s*vecteur lv\(1,n\);/, "gen _product(const gen & g,GIAC_CONTEXT){"],
  // G830 (F515), patch 0087: sign takes b^(p/q), q even, as 1 for any base with no literal i (sign(sqrt(sin(4))) = 1, so
  // 0^sqrt(sin(4)) = 0); the canary is that return
  ["0087-sign-even-root-constant-radicand.patch", "giac-2.1.0/src/gen.cc", /if \(f\.type==_FRAC && f\._FRACptr->den\.type==_INT_ && f\._FRACptr->den\.val %2==0\)\s*return 1;/, "gen sign(const gen & a,GIAC_CONTEXT){"],
  // G830f1 (F532), patch 0088: sign takes exp(z) as 1 for any z with no literal i (sign(exp(sqrt(sin(4)))) = 1, so
  // 0^exp(2*sqrt(sin(4))) = 0); the canary is that return, just above 0087's
  ["0088-sign-exp-constant-non-real.patch", "giac-2.1.0/src/gen.cc", /\n {6}if \(a\.is_symb_of_sommet\(at_exp\)\)\n\treturn 1;\n {6}if \(a\.is_symb_of_sommet\(at_pow\)\)\{\n\tgen f=a\._SYMBptr->feuille\[1\];\n/, "gen sign(const gen & a,GIAC_CONTEXT){"],
  // G830f1 fix round, patch 0088's pow hunk: 0^x is undef for any x whose sign is neither 1 nor -1 (0^(1+i) undef, where
  // re(x) > 0 gives 0); the canary is the -1 case and the #else that follows it
  ["0088-sign-exp-constant-non-real.patch", "giac-2.1.0/src/gen.cc", /d=sign\(exponent,contextptr\);\n\tif \(is_one\(d\)\)\n\t  return base;\n\tif \(is_minus_one\(d\)\)\n\t  return unsigned_inf;\n#else\n/, "// 0^k should return 0 if k is assumed to be positive"],
  // G834, patch 0089: binomial_icdf compares a double t with a long double sum from a normal approximation (n*p >= 30 and
  // n*(1-p) >= 30), so the tails are wrong and a t near 10^-15 loops with no control_c; poisson_icdf the same against t*e^m
  ["0089-discrete-icdf-exact.patch", "giac-2.1.0/src/moyal.cc", /if \(N\*P>=30 && N\*\(1-P\)>=30\)\{\s*\/\/ use approximation by normal law as a starting point/, "gen binomial_icdf(const gen & n0,const gen &p0,const gen & x_orig,GIAC_CONTEXT){"],
  ["0089-discrete-icdf-exact.patch", "giac-2.1.0/src/moyal.cc", /long_double T=t\*std::exp\(M\),B=0,prod=1;/, "gen poisson_icdf(double m,double t,GIAC_CONTEXT){"],
  // G848, patch 0090: the double lower igamma returns 1 (Gamma(s)) when z^s*exp(-z)/Gamma(s+1) < exp(-37), for a tiny z
  // below s too (igamma(2,3e-13,1) = 1); and an MPFR x below epsilon is 0 for the unregularized igamma, which has no
  // MPFR path (nor has the regularized one: it stays unevaluated at Digits > 14)
  ["0090-igamma-lower-tail.patch", "giac-2.1.0/src/usual.cc", /if \(z>0 && -z\+s\*std::log\(z\)-lngamma\(s\+1\)<-37\)\s*return regularize\?1:std::exp\(lngamma\(s\)\);/, "gen lower_incomplete_gamma(double s,double z,bool regularize,GIAC_CONTEXT){"],
  ["0090-igamma-lower-tail.patch", "giac-2.1.0/src/usual.cc", /return gendimerr\(contextptr\);\s*if \(s==2 && is_zero\(v\[1\],contextptr\)\)\s*return 0;/, "gen _lower_incomplete_gamma(const gen & args,GIAC_CONTEXT){"],
  // G849, patch 0091: betad_icdf runs newton from its own start with random restarts and no bracket (betad_icdf(1/2,100,1-10^-13)
  // never returns; at Digits 40 betad_icdf(2,3,1-10^-12) = 3.44); the canary is that call
  ["0091-betad-icdf-bracket.patch", "giac-2.1.0/src/moyal.cc", /return newton\(symbolic\(at_Beta,makesequence\(alpha,beta,x,1\)\)-y,x,x0,NEWTON_DEFAULT_ITERATION,1e-5,1e-12,true,1,0,1,0,prefactor,contextptr\);/, "gen betad_icdf(const gen &alpha_orig,const gen & beta_orig,const gen & t_orig,GIAC_CONTEXT){"],
  // G837, patch 0092 (after 0018, 0075): pow takes (a^b)^c as a^(b*c) for a free a ((x^3)^(1/3) = x, the real root,
  // where the principal value at x < 0 is complex); the canary is 0018's cause
  ["0092-pow-of-pow-odd-root-free-base.patch", "giac-2.1.0/src/gen.cc", /return inv\(pow\(base\._SYMBptr->feuille,exponent,contextptr\),contextptr\);\s*if \(u==at_pow && !has_i\(base\)\)\{/, "if (u==at_inv && base._SYMBptr->feuille.type==_SYMB"],
  // the integrator's own (a^b)^c = a^(b*c) step, and recursive_normal's extraction of a d-th power factor from the root
  ["0092-pow-of-pow-odd-root-free-base.patch", "giac-2.1.0/src/intg.cc", /if \( \(\(intmode & 4\)==0\) && u==at_pow && f\[0\]\.is_symb_of_sommet\(at_pow\)\)\{\s*e=symbolic\(at_pow,makesequence\(f\[0\]\._SYMBptr->feuille\[0\],f\[0\]\._SYMBptr->feuille\[1\]\*f\[1\]\)\);/, "gen integrate_id_rem(const gen & e_orig,const gen & gen_x,gen & remains_to_integrate,GIAC_CONTEXT,int intmode){"],
  ["0092-pow-of-pow-odd-root-free-base.patch", "giac-2.1.0/src/sym2poly.cc", /if \(mult%den\.val==0\)\{\s*if \(den\.val%2==0 && is_real\(v\[i\],contextptr\)\)/, "// extract from the root before pow"],
  // G851, patch 0093: pow takes (1/f)^c as 1/f^c for f = b^n or exp(a) and any c, the conjugate where f is a negative real
  // (sqrt(1/(pi-4)^3) = 1/sqrt((pi-4)^3), -1.257*i, right +1.257*i); the canary is that rule with no test on c or f
  ["0093-sqrt-inv-power-negative.patch", "giac-2.1.0/src/gen.cc", /if \(u==at_inv && base\._SYMBptr->feuille\.type==_SYMB && \(base\._SYMBptr->feuille\._SYMBptr->sommet==at_exp \|\|base\._SYMBptr->feuille\._SYMBptr->sommet==at_pow\)\)\s*\n\s*return inv\(pow\(base\._SYMBptr->feuille,exponent,contextptr\),contextptr\);/, "if (u==at_inv && base._SYMBptr->feuille.type==_SYMB"],
  // G852 (be-3), patch 0094: sign of inv(b) is sign(b) and of b^n the base's fastsign, which reads a root with an even denominator as
  // positive (sign((pi-4)^(-1/2)) = sign((sqrt(pi-4))^-1) = 1, sign(1/sqrt(pi-4)) = i, sign(sqrt(pi-4)+1) = 1); the canaries are sign's
  // inv line and fastsign's even-root return
  ["0094-sign-negative-exponent-root.patch", "giac-2.1.0/src/gen.cc", /if \(a\.is_symb_of_sommet\(at_inv\)\)\s*return sign\(a\._SYMBptr->feuille,contextptr\);/, "gen sign(const gen & a,GIAC_CONTEXT){"],
  ["0094-sign-negative-exponent-root.patch", "giac-2.1.0/src/gen.cc", /if \(ex\.type==_FRAC && ex\._FRACptr->den\.type==_INT_ && ex\._FRACptr->den\.val % 2 ==0 \)\s*return 1;/, "int fastsign(const gen & a,GIAC_CONTEXT){"],
  // G850, patch 0095: gen::conj maps conj into an analytic function (sqrt, ln, asin, pow, exp) right after the rootof case, with no
  // test of a constant's value, and a constant with no literal i is its own conj (conj(sqrt(pi-4)) = sqrt(pi-4)); the canary is that map
  ["0095-conj-constant-non-real.patch", "giac-2.1.0/src/gen.cc", /return c;\s*\}\s*\}\s*\}\s*\}\s*if \(equalposcomp\(plot_sommets,_SYMBptr->sommet\) \|\| equalposcomp\(analytic_sommets,_SYMBptr->sommet\)[^\n]*\s*return new_ref_symbolic\(symbolic\(_SYMBptr->sommet,_SYMBptr->feuille\.conj\(contextptr\)\)\);/, "gen gen::conj(GIAC_CONTEXT) const {"],
  // G869, patch 0096: the same rule's f = exp(a): with patch 0093 keeping the power for a negative real exp(a), evalf of it
  // takes the branch from exp(a)'s rounding noise; upstream's cause is the rule 0093 guards
  ["0096-sqrt-inv-exp-negative-cut.patch", "giac-2.1.0/src/gen.cc", /if \(u==at_inv && base\._SYMBptr->feuille\.type==_SYMB && \(base\._SYMBptr->feuille\._SYMBptr->sommet==at_exp \|\|base\._SYMBptr->feuille\._SYMBptr->sommet==at_pow\)\)\s*\n\s*return inv\(pow\(base\._SYMBptr->feuille,exponent,contextptr\),contextptr\);/, "if (u==at_inv && base._SYMBptr->feuille.type==_SYMB"],
  // G869f1: ln(k*exp(a)^n) stays as typed (ln's exp rule takes a real a only), so its evalf takes the side of the noise too
  ["0096-sqrt-inv-exp-negative-cut.patch", "giac-2.1.0/src/usual.cc", /if \(e\._SYMBptr->sommet==at_exp\)\{ \s*if \(is_real\(e\._SYMBptr->feuille,contextptr\) \) \s*return e\._SYMBptr->feuille;\s*\}\s*\}/, "return cst_i*cst_pi+ln(-e,contextptr);"],
  // G871, patch 0097: sym2rxroot takes a root of a negative radicand as i times the root of its negation for any order, right for
  // a square root only (normal((i*sqrt(-2))^(1/3)) = i*2^(1/6)); the canary is that multiplication
  ["0097-normal-root-of-negative.patch", "giac-2.1.0/src/sym2poly.cc", /sym2rxrootnum\(v,vecteur\(l\.begin\(\)\+embeddings,l\.end\(\)\),num,tmpden,contextptr\);\s*if \(neg\)\s*num=cst_i\*num;/, "bool neg=false;"],
  // G872, patch 0098: tsimplify turns a radicand's trig into exponentials and lets simplifylnarg and normal write them
  // outside the root, the other root for a non-real exp (sqrt(sin(x)-2) at x=1)
  ["0098-tsimplify-root-branch.patch", "giac-2.1.0/src/subst.cc", /gen tsimplify\(const gen & e,GIAC_CONTEXT\)\{\s*\/\/[^\n]*\n\s*gen g=trig2exp\(e,contextptr\);/, "gen tsimplify(const gen & e,GIAC_CONTEXT){"],
  // G872f1, the same patch: a ln of such an argument goes the same way, simplifylnarg takes exp(a) out of it as a
  ["0098-tsimplify-root-branch.patch", "giac-2.1.0/src/subst.cc", /res=res\+v\*it->_SYMBptr->feuille;\s*\}\s*res=res\+ln\(r2sym\(n,l,contextptr\)\/r2sym\(d,l,contextptr\),contextptr\);/, "static gen simplifylnarg(const gen & g,GIAC_CONTEXT){"],
  // G864, patch 0099 (after 0092): a root whose index does not divide the power was folded too (sqrt(x^3) = x*sqrt(x), -i at
  // x = -1, right i): by pow (0018's cause) and by in_normalize_sqrt, which takes a square factor of x^3 out of the root
  ["0099-pow-of-pow-any-odd-root-free-base.patch", "giac-2.1.0/src/gen.cc", /return inv\(pow\(base\._SYMBptr->feuille,exponent,contextptr\),contextptr\);\s*if \(u==at_pow && !has_i\(base\)\)\{/, "if (u==at_inv && base._SYMBptr->feuille.type==_SYMB"],
  ["0099-pow-of-pow-any-odd-root-free-base.patch", "giac-2.1.0/src/sym2poly.cc", /if \(is_one\(expnum\) && is_integer\(arg\[0\]\)\)\s*continue;\s*if \(is_one\(expnum\) && arg\[0\]\.type==_SYMB\)\{/, "static gen in_normalize_sqrt(const gen & e,vecteur & L,bool keep_abs,GIAC_CONTEXT){"],
  // G878, patch 0100: integrate0 restores keep_acosh_asinh after a normal return only, so a stopped or failed integral leaves
  // acosh unevaluated for every later input
  ["0100-stop-flags-and-cut-proof.patch", "giac-2.1.0/src/intg.cc", /keep_acosh_asinh\(true,contextptr\);\s*gen res=integrate0_\(e,x,remains_to_integrate,contextptr\);\s*keep_acosh_asinh\(b_acosh,contextptr\);/, "static gen integrate0(const gen & e,const identificateur & x,gen & remains_to_integrate,GIAC_CONTEXT){"],
  // the same patch: caseval resets the interrupt flags only, none of the flags set for a scope
  ["0100-stop-flags-and-cut-proof.patch", "giac-2.1.0/src/gen.cc", /ctrl_c=false;\s*interrupted=false;\s*caseval_begin=time\(0\);/, "if (args.substr(0,8)==\"ckevery \"){"],
  // G873, patch 0101: solve keeps the principal values of each factor's argument, with no shift into one period of x
  // (sin(x)=cos(2*x) lists -pi/2 twice and misses 5*pi/6); the canary is its bare call of solve on the equation, which
  // keeps those values under a condition or an assumption on x too (G873f1)
  ["0101-solve-trig-one-period.patch", "giac-2.1.0/src/solve.cc", /vecteur _res=solve\(arg1,v\.back\(\),isolate_mode,contextptr\);\s*if \(_res\.empty\(\)/, "arg1=subst(arg1,undef,identificateur(\"undef_\"),true,contextptr);"],
  // the same patch: the sum to product shifts by pi radians in degree mode too (sin(x)=cos(2*x) had no root in DEG)
  ["0101-solve-trig-one-period.patch", "giac-2.1.0/src/solve.cc", /b=b\._SYMBptr->feuille\+cst_pi;\s*else\s*b=b\._SYMBptr->feuille;\s*if \(sina\)\s*a=a-cst_pi\/2;/, "bool cosa=a.type==_SYMB && a._SYMBptr->sommet==at_cos;"],
  // G879, patch 0102: recursive_normal takes the d-th root of f^mult as f^(mult/d) for every factor f of the base, whatever its
  // numeric value (normal((acos(pi)^3)^(1/3)) = acos(pi), sqrt(acosh(-2)^2-6*acosh(-2)+9) = acosh(-2)-3); the canary is that
  // fold. The is_algebraic_EXTension line is the second cause: the kept power stayed an algebraic extension
  ["0102-const-root-fold-branch.patch", "giac-2.1.0/src/sym2poly.cc", /if \(mult%den\.val==0\)\{\s*if \(den\.val%2==0 && is_real\(v\[i\],contextptr\)\)\s*v\[i\]=abs\(v\[i\],contextptr\);\s*base1=base1\*pow\(v\[i\],mult\*num\.val\/den\.val,contextptr\);/, "int mult=v[i+1].val;"],
  ["0102-const-root-fold-branch.patch", "giac-2.1.0/src/sym2poly.cc", /if \( \(e\._SYMBptr->sommet==at_pow\) && \(e\._SYMBptr->feuille\._VECTptr->back\(\)\.type==_FRAC\)/, "static bool is_algebraic_EXTension(const gen & e){"],
  // G857 (be-4), patch 0103: Ci and Ei return -infinity for a float within epsilon (1e-12) of 0 at any Digits, and Psi has
  // no MPFR path without PARI (Psi of a _REAL falls through to symbolic)
  ["0103-ci-ei-psi-near-singular.patch", "giac-2.1.0/src/usual.cc", /return evalf2bcd\(_Ci\(get_double\(args\._FLOAT_val\),contextptr\),1,contextptr\);\s*if \(is_zero\(args,contextptr\)\)\s*return minus_inf;/, "gen _Ci(const gen & args,GIAC_CONTEXT){\n    if"],
  ["0103-ci-ei-psi-near-singular.patch", "giac-2.1.0/src/usual.cc", /return Ei\(get_double\(args\._FLOAT_val\),contextptr\);\s*if \(is_zero\(args,contextptr\)\)\s*return minus_inf;/, "gen Ei(const gen & args,GIAC_CONTEXT){"],
  ["0103-ci-ei-psi-near-singular.patch", "giac-2.1.0/src/usual.cc", /return undef;\s*if \( \(x\.type==_INT_\) && \(x\.val<10000\) && \(x\.val>=1\)\)\{/, "gen Psi(const gen & x,GIAC_CONTEXT){"],
  // G856, patch 0104: Gamma calls mpfr_gamma for a positive _REAL only, so Gamma of a negative float that is no integer stays
  // unevaluated at any Digits (evalf(Gamma(-2+10^-10),30)) and only the double reflection gives a number next to a pole
  ["0104-gamma-near-pole-mpfr.patch", "giac-2.1.0/src/usual.cc", /if \(x\.type==_REAL && is_positive\(x,contextptr\)\)\{\s*mpfr_t gam;/, "mpfr_gamma(l,l,GMP_RNDD);"],
  // G902, patch 0105: _Si returns its argument when is_zero(args), which takes a float within epsilon (1e-12) of 0 for 0 at any Digits
  // (Si(10^-13) shows 1E-13, 28 of 30 digits right)
  ["0105-si-tiny.patch", "giac-2.1.0/src/usual.cc", /return evalf2bcd\(_Si\(get_double\(args\._FLOAT_val\),contextptr\),1,contextptr\);\s*if \(is_zero\(args,contextptr\)\)\s*return args;/, "gen _Si(const gen & args,GIAC_CONTEXT){"],
  // G905 (F554), patch 0106: _same answers is_zero of the regrouped difference, so a==b is false for equal constants
  // written differently (sqrt(pi-4)==sqrt(4-pi)*i); and simplify goes to simplifier with no look at a root of a negative
  // constant beside another root (simplify(sqrt(pi-4)/sqrt(4-pi)) = -i, right i)
  ["0106-eq-constants-root-of-negative.patch", "giac-2.1.0/src/usual.cc", /res=is_zero\(res,contextptr\);\s*\}\s*\}\s*if \(is_undef\(res\)\)\s*res=operator_equal\(af,ab,contextptr\);/, "gen _same(const gen & a,GIAC_CONTEXT){"],
  ["0106-eq-constants-root-of-negative.patch", "giac-2.1.0/src/subst.cc", /return set_simplify\(e_orig,contextptr\);\s*gen e=simplifier\(e_orig,contextptr\);/, "gen simplify(const gen & e_orig,GIAC_CONTEXT){"],
  // G906, patch 0107: in_normalize_sqrt takes sqrt(q*S) as sqrt(q)*sqrt(S) for two negative constants
  // (normal(sqrt(e-3)/sqrt(3-e)) = -i)
  ["0107-sqrt-quotient-negative-constant.patch", "giac-2.1.0/src/sym2poly.cc", /gen in=lspow\[i\],expo=in\._SYMBptr->feuille\[1\],quo=g\[0\];\s*larg\[i\]=quo;/, "// check if s divide a previous sqrt arg"],
  // G926, patch 0108: arg_CPLX builds atan(b/a)+(1-sign(a))*sign(b)*pi/2 for a constant b whose sign is undecided
  // (arg(1+i*acos(pi)) = 0, right pi)
  ["0108-arg-unproved-zero-imag.patch", "giac-2.1.0/src/gen.cc", /return operator_plus\(atan\(ratnormal\(rdiv\(imagpart,realpart,contextptr\),contextptr\),contextptr\),\(1-sign\(realpart,contextptr\)\)\*sign\(imagpart,contextptr\)\*cst_pi_over_2,contextptr\);/, "gen arg_CPLX(const gen & a,GIAC_CONTEXT){"],
  // G928, patch 0109: mpfr_asinh has no overflow branch, so asinh(10^(2*10^8)) was ln x; in doubles x*x is inf
  ["0109-asinh-huge-no-square.patch", "giac-2.1.0/src/gen.cc", /mpfr_asinh\(res\.inf,res\.inf,MPFR_RNDN\);/, "gen real_object::asinh() const {"],
  ["0109-asinh-huge-no-square.patch", "giac-2.1.0/src/usual.cc", /if \(e\.type==_DOUBLE_\)\s*return asinhasln\(e,contextptr\);\s*if \(e\.type==_REAL\)\s*return e\._REALptr->asinh\(\);/, "gen asinh(const gen & e0,GIAC_CONTEXT){"],
  // G929, patch 0110: piecewise turns = into == and evaluates it (false with a free name), and evaluates the kept conditions
  ["0110-piecewise-open-test.patch", "giac-2.1.0/src/prog.cc", /test=equaltosame\(test\.eval\(eval_level\(contextptr\),contextptr\)\)\.eval\(eval_level\(contextptr\),contextptr\);/, "gen _piecewise(const gen & g,GIAC_CONTEXT){"],
  ["0110-piecewise-open-test.patch", "giac-2.1.0/src/prog.cc", /return symbolic\(at_piecewise,g\.eval\(eval_level\(contextptr\),contextptr\)\);\s*if \(is_zero\(test\)\)/, "gen _piecewise(const gen & g,GIAC_CONTEXT){"],
  // subst leaves the piecewise it filled in
  ["0110-piecewise-open-test.patch", "giac-2.1.0/src/usual.cc", /gen res=subst\(v\.front\(\),vin,vout,qs,contextptr\);\s*return res;/, "gen _subst(const gen & args,GIAC_CONTEXT){"],
  // normal and expand rebuild every operator, so a kept x==2 is evaluated false
  ["0110-piecewise-open-test.patch", "giac-2.1.0/src/sym2poly.cc", /res=recursive_normal\(e,true,contextptr\);\s*return res;/, "gen _recursive_normal(const gen & e,GIAC_CONTEXT){"],
  ["0110-piecewise-open-test.patch", "giac-2.1.0/src/lin.cc", /define_unary_function_eval \(__expand,&expand,_expand_s\);/, "static const char _expand_s []"],
  // G934, patch 0111: no distribution checks its parameters (cauchy_cdf(0,-1,1), geometric_icdf(0.2,1.5)), and F's cdf of
  // an exact x < 0 is the incomplete beta above 1
  ["0111-distribution-parameters.patch", "giac-2.1.0/src/moyal.cc", /if \(s==3\)\s*return cauchy_cdf\(v\[0\],v\[1\],v\[2\],contextptr\);/, "gen _cauchy_cdf(const gen & g,GIAC_CONTEXT){"],
  ["0111-distribution-parameters.patch", "giac-2.1.0/src/moyal.cc", /return _ceil\(ln\(1-P,contextptr\)\/ln\(1-p,contextptr\),contextptr\);/, "gen geometric_icdf(const gen & p,const gen & P,GIAC_CONTEXT){"],
  ["0111-distribution-parameters.patch", "giac-2.1.0/src/moyal.cc", /return symbolic\(at_Beta,makesequence\(ndof\/2,ddof\/2,ndof\*x\/\(ndof\*x\+ddof\),1\)\);/, "gen snedecor_cdf(const gen & ndof,const gen & ddof,const gen & x,GIAC_CONTEXT){"],
  // G939, patch 0112: a list in a parameter's place goes into the scalar formula (poisson([1,2],1) = 0.6385500076,
  // cauchy(0,[1,2],1) halved): a density's and a cdf's entry hand their arguments over with no loop over one
  ["0112-distribution-list-any-place.patch", "giac-2.1.0/src/moyal.cc", /^gen _poisson\(const gen & g,GIAC_CONTEXT\)\{(?![\s\S]{0,500}(for |pas_map))[\s\S]{0,500}return poisson\(v\[0\],v\[1\],contextptr\);/, "gen _poisson(const gen & g,GIAC_CONTEXT){"],
  ["0112-distribution-list-any-place.patch", "giac-2.1.0/src/moyal.cc", /^gen _cauchy\(const gen & g,GIAC_CONTEXT\)\{(?![\s\S]{0,500}(for |pas_map))[\s\S]{0,500}return cauchy\(v\[0\],v\[1\],v\[2\],contextptr\);/, "gen _cauchy(const gen & g,GIAC_CONTEXT){"],
  // G935, patch 0113: sqff on all of g writes the content the recursion took out a second time; a radical of a name
  // reaches lgcd with no variable (x*sqrt(x) stops the engine); froot takes one as if it were rational
  ["0113-sqrfree-content-once-radicals.patch", "giac-2.1.0/src/misc.cc", /factorization f\(sqff\(\*g\._POLYptr\)\);/, "static gen sqrfree(const gen & g,const vecteur & l,GIAC_CONTEXT){"],
  ["0113-sqrfree-content-once-radicals.patch", "giac-2.1.0/src/misc.cc", /vecteur l\(alg_lvar\(args\)\);\s*gen g=e2r\(args,l,contextptr\);/, "gen _sqrfree(const gen & args_,GIAC_CONTEXT){"],
  ["0113-sqrfree-content-once-radicals.patch", "giac-2.1.0/src/misc.cc", /p=v\.front\(\);\s*\}\s*vecteur lv\(lvar\(p\)\);/, "gen _froot(const gen & args,GIAC_CONTEXT){"],
  // G936, patch 0114: of three arguments of angle a list of two goes on as it is, so it is read as a segment
  ["0114-angle-list-is-a-point.patch", "giac-2.1.0/src/plot.cc", /return gensizeerr\(contextptr\);\s*gen e=v\.front\(\),f=v\[1\],g;/, "gen _angle(const gen & args,GIAC_CONTEXT){"],
  // G936, patch 0115: affix of two arguments is one number, taken for a list
  ["0115-convexhull-points-need-numbers.patch", "giac-2.1.0/src/misc.cc", /vecteur l0\(\*_affixe\(g,contextptr\)\._VECTptr\),l;/, "gen _convexhull(const gen & g,GIAC_CONTEXT){"],
  // G936, patch 0116: the names given are the free letters, the unknowns among them too
  ["0116-isolve-free-letter-no-unknown.patch", "giac-2.1.0/src/optimization.cc", /\}\s*\/\* solve equation\(s\) \*\/\s*if \(n==1\) \{/, "gen _isolve(const gen &g,GIAC_CONTEXT) {"],
  // G938, patch 0117: the rewrite commands rebuild every operator of a kept piecewise, so x==2 is evaluated false
  ["0117-piecewise-test-rewrite.patch", "giac-2.1.0/src/subst.cc", /gen arg=subst\(e\._SYMBptr->feuille,v,w,e\._SYMBptr->sommet==at_of\?true:quotesubst,contextptr\);/, "gen subst(const gen & e,const vector<const unary_function_ptr *> & v,const vector< gen_op_context > & w,"],
  ["0117-piecewise-test-rewrite.patch", "giac-2.1.0/src/prog.cc", /gen g=subst\(v\[0\]\.eval\(eval_level\(contextptr\),contextptr\),w,w,false,contextptr\);/, "gen _unapply(const gen & args,GIAC_CONTEXT){"],
  ["0117-piecewise-test-rewrite.patch", "giac-2.1.0/src/subst.cc", /return apply_to_equal\(args,_sincos,contextptr\);\s*return sincos\(args,contextptr\);/, "gen _sincos(const gen & args,GIAC_CONTEXT){"],
  // G938f1, patch 0118: false or b is true for an undecided b; whentosign reads an or of three parts as an and, and
  // hands a not to when2sign as a list
  ["0118-piecewise-joined-tests.patch", "giac-2.1.0/src/gen.cc", /if \(is_zero\(a,context0\)\)\s*return change_subtype\(!is_zero\(b\),_INT_BOOLEAN\);/, "gen operator || (const gen & a,const gen & b){"],
  ["0118-piecewise-joined-tests.patch", "giac-2.1.0/src/prog.cc", /symbolic\(at_and,vor\),v\[1\],v\[2\]/, "gen whentosign(const gen & g,GIAC_CONTEXT){"],
  ["0118-piecewise-joined-tests.patch", "giac-2.1.0/src/prog.cc", /return when2sign\(makevecteur\(v\[0\]\._SYMBptr->feuille,v\[2\],v\[1\]\),contextptr\);/, "gen whentosign(const gen & g,GIAC_CONTEXT){"],
  // G938f2, patch 0119: operator && gives 1 and pi as pi; convert(..,`+`) rebuilds a kept piecewise test (partfrac, tcollect)
  ["0119-cases-evaluated-once.patch", "giac-2.1.0/src/gen.cc", /if \(b\.type<=_CPLX \|\| b\.type==_FLOAT_ \|\| b\.type==_FRAC\)\s*return change_subtype\(!is_zero\(b\),_INT_BOOLEAN\);\s*return b;/, "gen operator && (const gen & a,const gen & b){"],
  ["0119-cases-evaluated-once.patch", "giac-2.1.0/src/prog.cc", /return partfrac\(tcollect\(g,contextptr\),true,contextptr\);/, "return halftan(g,contextptr);"],
  // G940, patch 0120: and and or hand an unsimplified side to operator && and ||, which ask is_zero
  ["0120-logic-constant-zero.patch", "giac-2.1.0/src/usual.cc", /res = res && eval\(equaltosame\(\*it\),eval_level\(contextptr\),contextptr\);/, "gen _and(const gen & arg,GIAC_CONTEXT){"],
  ["0120-logic-constant-zero.patch", "giac-2.1.0/src/usual.cc", /res = res \|\| eval\(equaltosame\(\*it\),el,contextptr\);/, "gen _ou(const gen & arg,GIAC_CONTEXT){"],
];

const tar = tarball(SOURCES.giac);
const failures: string[] = [];
// G153: each file is unpacked once (tar -xzOf reads the whole tarball, about 2 s); one unpack per canary took 107 s for
// 51 canaries, past the flags stage's 120 s under load.
const files = new Map<string, string>();
const read = (file: string): string => files.get(file) ?? files.set(file, member(tar, file)).get(file)!;
for (const [patch, file, wrong, near] of CANARIES) {
  const src = read(file);
  const at = src.indexOf(near);
  const body = at < 0 ? "" : src.slice(at, at + 3000);
  if (at < 0) failures.push(`${patch}: "${near}" not found in ${file}`);
  else if (!wrong.test(body)) failures.push(`${patch}: ${file} no longer has the line it fixes (upstream fixed it? drop the patch at this pin)`);
}
if (failures.length) {
  console.log(`FAIL patch-canary\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`PASS patch-canary: ${CANARIES.length} patched cause(s) still in the pinned tarball`);
