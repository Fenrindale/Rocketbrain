import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Casts that change nothing: the code means the same without them. */
final class LanguageCasts extends ASTVisitor {
  private static final String CAST = "RedundantCast"; private static final List<String> SIZES = List.of("byte", "short", "int", "long");
  /** Classes whose text is known never to be null, which that of any object is not. */
  private static final Set<String> TEXTS = Set.of("java.lang.String", "java.lang.StringBuffer", "java.lang.StringBuilder", "java.lang.CharSequence", "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Character", "java.lang.Boolean", "java.lang.Class", "java.lang.Package", "java.lang.Module", "java.lang.Record", "java.lang.StackTraceElement", "java.lang.reflect.Field",
    "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble", "java.util.Locale", "java.util.Formatter", "java.util.Scanner", "java.util.regex.Matcher", "java.nio.CharBuffer", "java.nio.file.Path", "java.time.LocalDate", "java.time.LocalDateTime", "java.time.Instant", "java.time.Duration", "java.time.ZonedDateTime");
  private final Report r; private final LanguagePairs pairs; private final LanguageOverloads calls; private final Map<CastExpression, Boolean> known = new HashMap<>();
  LanguageCasts(Report report) { r = report; pairs = new LanguagePairs(report); calls = new LanguageOverloads(pairs); }

  @Override public boolean visit(CastExpression n) {
    if (r.on(CAST) && isIdle(n)) { Expression all = (Expression) Code.outmost(n), value = Code.bare(n.getExpression()); boolean tight = isTight(value, all.getParent()); r.add(CAST, n.getType(), "'" + r.text(value) + "' needs no cast to '" + n.getType() + "' here").fix("Remove redundant cast", tight ? n : all, tight && all == n ? r.text(n.getExpression()) : r.text(value)); }
    return true;
  }
  /** Whether an expression needs parentheses inside of another one. */
  private static boolean isTight(Expression e, ASTNode in) {
    if (!(e instanceof InfixExpression || e instanceof PrefixExpression || e instanceof PostfixExpression || e instanceof ConditionalExpression || e instanceof Assignment || e instanceof CastExpression || e instanceof LambdaExpression || e instanceof SwitchExpression || e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression || e instanceof MethodReference)) return false; if (e instanceof InfixExpression && in instanceof InfixExpression && Code.isString(e)) return false;
    return in instanceof InfixExpression || in instanceof PrefixExpression || in instanceof PostfixExpression || in instanceof CastExpression || in instanceof ConditionalExpression || in instanceof FieldAccess || in instanceof InstanceofExpression || in instanceof PatternInstanceofExpression || in instanceof MethodReference || in instanceof ArrayAccess || in instanceof MethodInvocation m && m.getExpression() != null && Code.bare(m.getExpression()) instanceof CastExpression c && Code.bare(c.getExpression()) == e;
  }

  private boolean isIdle(CastExpression n) { Boolean own = known.get(n); if (own == null) { own = look(n); known.put(n, own); } return own; }
  private boolean look(CastExpression n) {
    ITypeBinding to = n.getType().resolveBinding(); Expression value = Code.bare(n.getExpression()), at = (Expression) Code.outmost(n); ASTNode up = at.getParent(); if (to == null || to.isRecovered()) return false;
    boolean function = LanguageOverloads.isFunction(value); ITypeBinding from = value.resolveTypeBinding(); if (!function && (from == null || from.isRecovered() || Code.isPrimitive(from, "void"))) return false; if (value instanceof ClassInstanceCreation && Common.isDiamond(value) && up instanceof CastExpression) return false;
    // Without type arguments a value has to get them from somewhere: the cast says which.
    if (to.isParameterizedType() && first(value) instanceof ITypeBinding plain && isRaw(plain) && !isCalled(up, value)) return false;
    if (value instanceof CastExpression && first(value) == null && !(calls.target(at) instanceof ITypeBinding wanted && to.isEqualTo(wanted))) return false;
    if (Common.arguments(up).contains(at)) return isPassed(up, at, value, from, to, function);
    if (function && up instanceof CastExpression c) return to.isEqualTo(c.getType().resolveBinding()) && !isUnknown(to);
    if (function) return !to.isIntersectionType() && !(up instanceof LambdaExpression || up instanceof ReturnStatement && Code.body(up) instanceof LambdaExpression) && calls.target(at) instanceof ITypeBinding wanted && to.isEqualTo(wanted);
    if (up instanceof MethodInvocation || up instanceof FieldAccess) {
      // What a member is looked for in is the value without all of its casts.
      ITypeBinding own = value instanceof CastExpression ? first(value) : from; if (own == null) return false; if (up instanceof MethodInvocation m) return !(from.isRawType() && to.isParameterizedType()) && isCalled(m, own, to); from = own;
    }
    boolean same = isAlike(to, from);
    if (up instanceof FieldAccess f) return same ? to.isEqualTo(from) || !(f.getParent() instanceof Assignment a && a.getLeftHandSide() == f) : !from.isPrimitive() && (from.isArray() ? to.isArray() && f.getName().getIdentifier().equals("length") : f.resolveFieldBinding() != null && LanguageScope.field(from.isTypeVariable() || from.isCapture() ? LanguagePairs.upper(from) : from, f.getName().getIdentifier()) instanceof IVariableBinding v && v.isEqualTo(f.resolveFieldBinding().getVariableDeclaration()) && LanguageOverloads.isSeen(v, LanguageScope.type(LanguageScope.holder(n))));
    if (up instanceof ArrayAccess a) return a.getIndex() != at ? same && a.getParent() instanceof Assignment s && s.getLeftHandSide() == a : (same || fits(r.unit.getAST().resolveWellKnownType("int"), value, from, to)); if (up instanceof CastExpression c) return isBelowCast(c.getType().resolveBinding(), from, to, same);
    if (up instanceof InfixExpression x) return isOperand(x, at, from, to, same); if (up instanceof InstanceofExpression i) return !(value instanceof CastExpression && first(value) instanceof ITypeBinding none && none.isNullType()) && (same || !from.isPrimitive() && !to.isPrimitive() && i.getRightOperand().resolveBinding() instanceof ITypeBinding t && from.isCastCompatible(t)); if (up instanceof PatternInstanceofExpression) return same;
    if (up instanceof ConditionalExpression c && c.getExpression() != at) return isChoice(c, at, value, from, to, same);
    if (up instanceof IfStatement || up instanceof WhileStatement || up instanceof DoStatement || up instanceof ConditionalExpression || up instanceof AssertStatement a && a.getExpression() == at) return Common.isTruth(from);
    if (up instanceof AssertStatement) return from.isNullType() || Code.is(from, "java.lang.String"); if (up instanceof SynchronizedStatement) return same || !from.isPrimitive() && !to.isPrimitive() && isBelow(from, to); if (up instanceof ThrowStatement) return same || first(value) instanceof ITypeBinding thrown && !thrown.isNullType() && isBelow(thrown, to);
    if (up instanceof SwitchStatement || up instanceof SwitchExpression && !isGiven(at)) return isSwitched(up, from, to, same); if (up instanceof EnhancedForStatement f) return isWalked(f, from, to, same);
    if (up instanceof LambdaExpression || up instanceof ReturnStatement && Code.body(up) instanceof LambdaExpression) return isResult(up instanceof LambdaExpression l ? l : (LambdaExpression) Code.body(up), n, value, from, to);
    ITypeBinding wanted = calls.target(at); if (wanted == null) return isVar(up) && to.isEqualTo(from); if (up instanceof Assignment a && a.getOperator() != Assignment.Operator.ASSIGN && !from.isAssignmentCompatible(wanted)) return false; return up instanceof ArrayInitializer && from.isPrimitive() && to.isPrimitive() ? same : fits(wanted, value, from, to);
  }
  /** A class that could have type arguments and has none, also as the bound of "?". */
  private static boolean isRaw(ITypeBinding t) { ITypeBinding own = t.isCapture() || t.isWildcardType() ? LanguagePairs.upper(t) : t; return own != null && own.isRawType(); }
  /** Whether a method is called on a value that has another cast below the outer one. */
  private static boolean isCalled(ASTNode up, Expression value) { return up instanceof MethodInvocation && value instanceof CastExpression; }
  /** Whether two types are written alike: each use of a "?" has a type of its own for the compiler. */
  private static boolean isAlike(ITypeBinding a, ITypeBinding b) {
    if (a == null || b == null || a.isEqualTo(b)) return a == b || a != null && b != null; if (a.isCapture()) a = a.getWildcard(); if (b.isCapture()) b = b.getWildcard();
    if (a.isWildcardType() && b.isWildcardType()) return a.isUpperbound() == b.isUpperbound() && isAlike(a.getBound(), b.getBound()); if (a.isArray() && b.isArray()) return isAlike(a.getComponentType(), b.getComponentType());
    ITypeBinding[] own = a.getTypeArguments(), other = b.getTypeArguments(); if (own.length == 0 || own.length != other.length || !a.getErasure().isEqualTo(b.getErasure())) return false; for (int i = 0; i < own.length; i++) if (!isAlike(own[i], other[i])) return false; return true;
  }
  /** Whether a type has a "? super T" where T is itself a "?" of the value. */
  private static boolean isOpen(ITypeBinding t) { for (ITypeBinding one : t.getTypeArguments()) if (one.isWildcardType() && !one.isUpperbound() && one.getBound() != null && one.getBound().isCapture() || isOpen(one)) return true; return false; }
  /** Whether a "?" is somewhere in a type. */
  private static boolean isUnknown(ITypeBinding t) { return t.isCapture() || t.isWildcardType() || t.isArray() && isUnknown(t.getElementType()) || Arrays.stream(t.getTypeArguments()).anyMatch(LanguageCasts::isUnknown); }
  /** Whether a type uses a type parameter of the class. */
  private static boolean isOfClass(ITypeBinding t) {
    if (t.isArray()) t = t.getElementType(); if (t.isWildcardType()) return t.getBound() != null && isOfClass(t.getBound()); return t.isTypeVariable() ? t.getDeclaringMethod() == null : Arrays.stream(t.getTypeArguments()).anyMatch(LanguageCasts::isOfClass);
  }
  private static boolean isVar(ASTNode up) { return up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar(); }
  private static boolean isGiven(Expression at) { return at.getParent() instanceof SwitchExpression s && s.getExpression() != at; }
  static boolean isBoxOf(ITypeBinding box, ITypeBinding t) { return Code.isBox(box) && box.getName().equals(Code.boxed(t)); }
  private static boolean isBelow(ITypeBinding a, ITypeBinding b) { return a.isNullType() || LanguageInference.isBelow(a, b); }
  /** Whether a lambda has the very type its parameter gives it: there a "?" is its bound. */
  private boolean isMeant(ITypeBinding to, ITypeBinding wanted) {
    if (wanted == null) return false; ITypeBinding[] own = to.getTypeArguments(), asked = wanted.getTypeArguments(), open = wanted.getTypeDeclaration().getTypeParameters(); if (own.length == 0 || own.length != asked.length || !to.getErasure().isEqualTo(wanted.getErasure())) return to.isEqualTo(wanted);
    for (int i = 0; i < own.length; i++) { ITypeBinding one = asked[i].isCapture() ? asked[i].getWildcard() : asked[i]; if (one.isWildcardType()) one = one.getBound() != null ? one.getBound() : open[i].getTypeBounds().length > 0 ? open[i].getTypeBounds()[0] : pairs.wellKnown("java.lang.Object"); if (!own[i].isEqualTo(one)) return false; } return true;
  }
  /** Whether a number of one type is the same number in the other. */
  private static boolean isKept(ITypeBinding from, ITypeBinding to) {
    if (from.isEqualTo(to)) return true; String a = from.getName(), b = to.getName(); if (a.equals("char")) a = "short"; if (b.equals("double")) return a.equals("float") || SIZES.contains(a) && !a.equals("long"); if (b.equals("float")) return a.equals("byte") || a.equals("short");
    return SIZES.contains(a) && SIZES.contains(b) && SIZES.indexOf(a) < SIZES.indexOf(b) && !(from.getName().equals("char") && b.equals("short"));
  }
  /** The type a value has before all its casts. */
  private static ITypeBinding first(Expression e) { e = Code.bare(e); while (e instanceof CastExpression c) e = Code.bare(c.getExpression()); return LanguageOverloads.isFunction(e) ? null : e.resolveTypeBinding(); }
  private static boolean isAssigned(ITypeBinding from, ITypeBinding to) { if (to == null) return false; if (from.isArray() && from.getElementType().isRawType() && !(to.isArray() && to.getElementType().isRawType()) && !Code.is(to, "java.lang.Object")) return false; return from.isNullType() ? !to.isPrimitive() : from.isPrimitive() && to.isPrimitive() ? isKept(from, to) : from.isAssignmentCompatible(to) && !(from.isRawType() && to.isParameterizedType()) || isBelow(from, to) && !from.isPrimitive() && !to.isPrimitive(); }

  /** Whether a value goes where a type is asked for without its cast. */
  private boolean fits(ITypeBinding wanted, Expression value, ITypeBinding from, ITypeBinding to) {
    if (to.isEqualTo(from)) return !(to.isArray() ? to.getElementType() : to).isRawType() || !(wanted.isArray() ? wanted.getElementType() : wanted).isParameterizedType(); ITypeBinding first = first(value); if (first == null || from.isRawType() && to.isParameterizedType()) return false;
    if (from.isPrimitive() && to.isPrimitive()) return wanted.isEqualTo(to) && isKept(from, to) && (first.isPrimitive() ? isKept(first, wanted) : first.isAssignmentCompatible(wanted));
    if (to.isPrimitive()) return (isBoxOf(from, to) || isBoxOf(first, to)) && first.isAssignmentCompatible(wanted) || first.isEqualTo(to) && !from.isPrimitive() && from.isAssignmentCompatible(wanted); return isAssigned(first, wanted) || isPoly(value) && isBelow(from.getErasure(), wanted.getErasure());
  }
  /** Whether the place of a value has a say in its type. */
  private static boolean isPoly(Expression e) { return Common.isDiamond(e); }
  private static boolean isBelowCast(ITypeBinding above, ITypeBinding from, ITypeBinding to, boolean same) { if (same) return true; if (above == null || to.isPrimitive()) return false; if (from.isPrimitive()) return !above.isPrimitive() && from.isAssignmentCompatible(above); if (from.isNullType()) return !above.isPrimitive(); return above.isPrimitive() ? isBoxOf(from, above) : from.isCastCompatible(above); }

  // ---- operators
  private boolean isOperand(InfixExpression x, Expression at, ITypeBinding from, ITypeBinding to, boolean same) {
    InfixExpression.Operator o = x.getOperator(); List<Expression> all = new ArrayList<>(List.of(x.getLeftOperand(), x.getRightOperand())); for (Object more : x.extendedOperands()) all.add((Expression) more); int place = all.indexOf(at);
    if (o == InfixExpression.Operator.EQUALS || o == InfixExpression.Operator.NOT_EQUALS) {
      if (same) return true; Expression other = all.get(1 - Math.min(place, 1)); ITypeBinding beside = other.resolveTypeBinding(); if (beside == null) return false; if (from.isPrimitive()) return isBoxOf(to, from) && beside.isPrimitive(); if (to.isPrimitive()) return isBoxOf(from, to) && beside.isPrimitive();
      // The left side is looked at first, and counts without its own cast then.
      if (place == 1 && Code.bare(other) instanceof CastExpression c && isIdle(c)) beside = c.getExpression().resolveTypeBinding(); return beside != null && !beside.isPrimitive() && (from.isNullType() || beside.isNullType() || from.isCastCompatible(beside));
    }
    if (o == InfixExpression.Operator.PLUS && Code.isString(x)) {
      if (same) return true; if (from.isPrimitive() || to.isPrimitive()) return false; if (!Code.is(to, "java.lang.String") || Code.is(from, "java.lang.String")) return true;
      if (place < 2) return Code.isString(all.get(1 - place)); for (int i = 0; i < place; i++) if (Code.isString(all.get(i))) return true; return false;
    }
    return same || to.isPrimitive() && isBoxOf(from, to) || from.isPrimitive() && isBoxOf(to, from);
  }
  private boolean isChoice(ConditionalExpression c, Expression at, Expression value, ITypeBinding from, ITypeBinding to, boolean same) {
    Expression other = c.getThenExpression() == at ? c.getElseExpression() : c.getThenExpression(); ITypeBinding beside = other.resolveTypeBinding(), wanted = Code.outmost(c).getParent() instanceof Assignment a && a.getOperator() != Assignment.Operator.ASSIGN ? null : calls.target(c); if (beside == null) return false; if (from.isPrimitive()) return same || isBoxOf(to, from) && (beside.isPrimitive() || wanted != null && wanted.isPrimitive());
    if (from.isNullType()) return wanted != null && !wanted.isPrimitive() && !beside.isPrimitive() && !Code.isBox(to); if (to.isPrimitive()) return isBoxOf(from, to) && beside.isPrimitive();
    // Two numbers are made one type, which an object of any class keeps apart.
    if (!same && Code.isBox(from) && (beside.isPrimitive() || Code.isBox(beside))) return false; if (wanted != null) return !wanted.isPrimitive() && fits(wanted, value, from, to); return isBelow(from, beside) && beside.isEqualTo(c.resolveTypeBinding());
  }
  private static boolean isWalked(EnhancedForStatement f, ITypeBinding from, ITypeBinding to, boolean same) {
    if (same) return true; if (from.isRawType() || from.isPrimitive()) return false; ITypeBinding item = item(from), v = Code.declaredType(f.getParameter()); if (item == null || v == null) return false; return f.getParameter().getType().isVar() ? item.isEqualTo(item(to)) : item.isAssignmentCompatible(v);
  }
  /** A value of any class can be switched on only with patterns, and there a cast is meant. */
  @SuppressWarnings("unchecked") private static boolean isSwitched(ASTNode up, ITypeBinding from, ITypeBinding to, boolean same) {
    if (from.isPrimitive()) return same || !to.isPrimitive() && from.isAssignmentCompatible(to) && !LanguageSwitches.hasPattern(up instanceof SwitchStatement s ? s.statements() : ((SwitchExpression) up).statements());
    return !from.isTypeVariable() && (Code.isBox(from) || from.isEnum() || Code.is(from, "java.lang.String")) && (same || (to.isPrimitive() ? isBoxOf(from, to) : isBelow(from, to)));
  }
  static ITypeBinding item(ITypeBinding t) { if (t == null) return null; if (t.isArray()) return t.getComponentType(); ITypeBinding[] of = LanguagePairs.arguments(t, "java.lang.Iterable"); return of.length != 1 ? null : of[0].isWildcardType() || of[0].isCapture() ? LanguagePairs.upper(of[0]) : of[0]; }

  // ---- calls
  /** A member that is there without the cast as well, with the same types. */
  private boolean isCalled(MethodInvocation n, ITypeBinding from, ITypeBinding to) {
    IMethodBinding now = LanguageOverloads.resolved(n); if (now == null || from.isPrimitive() || from.isNullType() || from.isRawType() && to.isParameterizedType() || Modifier.isStatic(now.getModifiers())) return false; if (isAlike(to, from)) return !isOpen(now.getReturnType()); String name = now.getName(); if (name.equals("getClass") || name.equals("clone") && (from.isArray() || to.isArray())) return false;
    List<Expression> arguments = Common.arguments(n); LanguageOverloads.Taken was = calls.choose(calls.candidates(n, to, now), arguments), will = calls.choose(calls.candidates(n, from, now), arguments); if (was == null || will == null || !now.getMethodDeclaration().isEqualTo(was.method().getMethodDeclaration())) return false;
    IMethodBinding a = was.method(), b = will.method(); if (Arrays.stream(to.getTypeArguments()).anyMatch(LanguageCasts::isUnknown) && isUnknown(a.getReturnType()) && isOfClass(a.getMethodDeclaration().getReturnType()) ||Modifier.isStatic(b.getModifiers()) || !a.getReturnType().isEqualTo(b.getReturnType()) || !thrown(a).equals(thrown(b)) || !isSame(a, b)) return false;
    return !name.equals("toString") || !arguments.isEmpty() || isText(a) == isText(b);
  }
  private static Set<String> thrown(IMethodBinding m) { Set<String> all = new HashSet<>(); for (ITypeBinding t : m.getExceptionTypes()) all.add(t.getKey()); return all; }
  private static boolean isSame(IMethodBinding a, IMethodBinding b) { return a.getMethodDeclaration().isEqualTo(b.getMethodDeclaration()) || LanguageOverloads.shape(a.getMethodDeclaration()).equals(LanguageOverloads.shape(b.getMethodDeclaration())) || a.overrides(b) || b.overrides(a); }
  private static boolean isText(IMethodBinding m) { ITypeBinding in = m.getDeclaringClass(); return in.isRecord() || TEXTS.contains(Code.name(in)); }

  /** Whether that is the method the compiler took. The constructor of a class without a name stands for that of its superclass. */
  static boolean isTaken(LanguageOverloads.Taken own, IMethodBinding now) { return own.method().getMethodDeclaration().isEqualTo(now.getMethodDeclaration()) || now.isConstructor() && now.getDeclaringClass().isAnonymous() && LanguageOverloads.shape(own.method()).equals(LanguageOverloads.shape(now)); }
  private boolean isPassed(ASTNode call, Expression at, Expression value, ITypeBinding from, ITypeBinding to, boolean function) {
    IMethodBinding now = LanguageOverloads.resolved(call); if (now == null || to.isIntersectionType() && function) return false; List<Expression> all = Common.arguments(call); int place = all.indexOf(at);
    if (function && !isMeant(to, new LanguageOverloads.Taken(now, LanguageOverloads.isSpread(now, all)).parameter(place))) return false;
    if (!function) {
      if (!from.isNullType() && call instanceof MethodInvocation m && m.getExpression() != null && LanguageCalls.wanted(m.getExpression().resolveTypeBinding(), now, now.getName().equals("getOrDefault") ? 0 : place) instanceof ITypeBinding held && !pairs.fits(LanguageCalls.isMany(now.getName()) ? LanguageCalls.items(from, r) : from, held, false)) return false;
      if (to.isEqualTo(from)) return true; if (from.isRawType() && to.isParameterizedType()) return false;
    }
    List<IMethodBinding> methods = calls.candidates(call, LanguageOverloads.receiver(call), now); LanguageOverloads.Taken was = calls.choose(methods, all); if (was == null || !isTaken(was, now)) return false; ITypeBinding wanted = was.parameter(place), target = call instanceof Expression e ? calls.target(e) : null;
    if (!function && to.isPrimitive() && !(from.isPrimitive() ? wanted.isEqualTo(to) && isKept(from, to) : isBoxOf(from, to))) return false; if (to.isArray() && !was.spread() && now.isVarargs() && now.getMethodDeclaration().getTypeParameters().length == 0 && place == was.method().getParameterTypes().length - 1) return false;
    // The cast says that the array is one value and not the values.
    if (was.spread() && from.isArray() && all.size() == now.getParameterTypes().length && place == all.size() - 1) return false; Map<String, String> before = calls.solved(call, was, all, target);
    try {
      for (int i = 0; i < place; i++) if (Code.bare(all.get(i)) instanceof CastExpression c && isIdle(c)) calls.see(c, c.getExpression()); calls.see((Expression) Code.bare(at), value); List<Expression> changed = calls.own(all);
      LanguageOverloads.Taken will = calls.choose(methods, changed); if (will == null || will.spread() != was.spread() || !will.method().getMethodDeclaration().isEqualTo(was.method().getMethodDeclaration())) return false;
      if (!LanguageOverloads.typeArguments(call).isEmpty() || before != null && before.isEmpty()) return function || isAssigned(from, now.getParameterTypes().length > 0 ? new LanguageOverloads.Taken(now, was.spread()).parameter(place) : wanted); return before != null && before.equals(calls.solved(call, will, changed, target));
    } finally { calls.forget(); }
  }
  /** What a lambda gives. A type that its interface leaves open needs a method around it that says what it is. */
  private boolean isResult(LambdaExpression l, CastExpression n, Expression value, ITypeBinding from, ITypeBinding to) {
    IMethodBinding function = Code.single(l.resolveTypeBinding()); Expression at = (Expression) Code.outmost(l); ASTNode up = at.getParent(); if (function == null || function.getReturnType() == null) return false; List<Expression> all = Common.arguments(up); int place = all.indexOf(at);
    if (place < 0) { ITypeBinding open = function.getMethodDeclaration().getReturnType(); return !open.isTypeVariable() && !open.isParameterizedType() && fits(function.getReturnType(), value, from, to); }
    IMethodBinding now = LanguageOverloads.resolved(up); if (now == null) return false; List<IMethodBinding> methods = calls.candidates(up, LanguageOverloads.receiver(up), now); LanguageOverloads.Taken was = calls.choose(methods, all); if (was == null || !isTaken(was, now)) return false;
    ITypeBinding target = up instanceof Expression e ? calls.target(e) : null; Map<String, String> before = calls.solved(up, was, all, target); if (before != null && before.isEmpty() || !LanguageOverloads.typeArguments(up).isEmpty()) return to.isEqualTo(from) || !to.isPrimitive() && fits(function.getReturnType(), value, from, to); if (to.isEqualTo(from)) return true;
    try { calls.see(n, value); LanguageOverloads.Taken will = calls.choose(methods, all); return will != null && will.method().isEqualTo(was.method()) && before != null && before.equals(calls.solved(up, will, all, target)); } finally { calls.forget(); }
  }
}
