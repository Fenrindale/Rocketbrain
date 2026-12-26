import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Which method a call takes, and what its type variables stand for, if one of its arguments or the object in front of it had another type. */
final class LanguageOverloads {
  /** A method, and whether the last arguments are collected into its array. */
  record Taken(IMethodBinding method, boolean spread) {
    ITypeBinding parameter(int at) { ITypeBinding[] all = method.getParameterTypes(); return spread && at >= all.length - 1 ? all[all.length - 1].getComponentType() : at < all.length ? all[at] : null; }
  }
  final LanguagePairs pairs; private boolean unclear; private final Map<Expression, Expression> instead = new IdentityHashMap<>();
  LanguageOverloads(LanguagePairs p) { pairs = p; }

  /** From now on an expression counts as another one: a cast as what stands behind it. */
  void see(Expression e, Expression as) { instead.put(e, as); }
  void forget() { instead.clear(); }
  /** What counts for an expression. */
  Expression own(Expression e) { for (Expression at = Code.bare(e); ; at = Code.bare(e)) { Expression as = instead.get(at); if (as == null) return e; e = as; } }
  List<Expression> own(List<Expression> all) { List<Expression> found = new ArrayList<>(); for (Expression e : all) found.add(own(e)); return found; }

  // ---- the call as it stands
  @SuppressWarnings("unchecked") static List<Type> typeArguments(ASTNode call) { return call instanceof MethodInvocation m ? m.typeArguments() : call instanceof SuperMethodInvocation s ? s.typeArguments() : call instanceof ClassInstanceCreation c ? c.typeArguments() : call instanceof ConstructorInvocation t ? t.typeArguments() : call instanceof SuperConstructorInvocation u ? u.typeArguments() : List.of(); }
  static IMethodBinding resolved(ASTNode call) {
    IMethodBinding m = call instanceof MethodInvocation i ? i.resolveMethodBinding() : call instanceof SuperMethodInvocation s ? s.resolveMethodBinding() : call instanceof ClassInstanceCreation c ? c.resolveConstructorBinding() : call instanceof ConstructorInvocation t ? t.resolveConstructorBinding() : call instanceof SuperConstructorInvocation u ? u.resolveConstructorBinding() : call instanceof EnumConstantDeclaration e ? e.resolveConstructorBinding() : null;
    return m == null || m.isRecovered() ? null : m;
  }
  /** The class whose methods a call can take. */
  static ITypeBinding receiver(ASTNode call) {
    if (call instanceof ClassInstanceCreation c) return c.getType().resolveBinding(); IMethodBinding m = resolved(call); if (m == null) return null; if (call instanceof EnumConstantDeclaration || call instanceof ConstructorInvocation || call instanceof SuperConstructorInvocation) return m.getDeclaringClass();
    if (call instanceof SuperMethodInvocation) return m.getDeclaringClass(); MethodInvocation i = (MethodInvocation) call; if (i.getExpression() != null) return i.getExpression().resolveTypeBinding();
    ASTNode own = LanguageScope.owner(call, m, m.getDeclaringClass()); return own == null ? m.getDeclaringClass() : LanguageScope.type(own);
  }

  /** The type that the place of an expression asks for, null where nothing does. */
  ITypeBinding target(Expression e) { unclear = false; return asked(e); }
  /** Whether the last answer was null because the expression itself has a say in that type. */
  boolean isUnclear() { return unclear; }
  private ITypeBinding asked(Expression e) {
    Expression at = (Expression) Code.outmost(e); ASTNode up = at.getParent();
    if (up instanceof VariableDeclaration v) return v.getInitializer() != at || v.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() || v.getParent() instanceof VariableDeclarationExpression x && x.getType().isVar() ? null : Code.declaredType(v); if (up instanceof Assignment a) return a.getRightHandSide() == at ? a.getLeftHandSide().resolveTypeBinding() : null;
    if (up instanceof ReturnStatement) return Code.body(up) instanceof MethodDeclaration m ? m.resolveBinding() == null ? null : m.resolveBinding().getReturnType() : Code.body(up) instanceof LambdaExpression l ? result(l) : null; if (up instanceof LambdaExpression l) return result(l);
    if (up instanceof ConditionalExpression c) return c.getExpression() == at ? null : asked(c); if (up instanceof SwitchExpression s) return s.getExpression() == at ? null : asked(s); if (up instanceof YieldStatement || up instanceof ExpressionStatement && up.getParent() instanceof SwitchExpression) return Common.isArm(up) ? null : asked(Code.around(up, SwitchExpression.class));
    if (up instanceof ArrayInitializer i) { ITypeBinding t = i.resolveTypeBinding(); return t == null ? null : t.getComponentType(); } int place = Common.arguments(up).indexOf(at); IMethodBinding now = place < 0 ? null : resolved(up); if (now == null) return null;
    IMethodBinding open = now.getMethodDeclaration(); boolean many = open.getTypeParameters().length > 0 && typeArguments(up).isEmpty(), diamond = Common.isDiamond(up); Taken asked = new Taken(now, isSpread(now, Common.arguments(up)));
    if (many || diamond) {
      List<ITypeBinding> variables = new ArrayList<>(), given = new ArrayList<>(); if (many) { variables.addAll(List.of(open.getTypeParameters())); given.addAll(List.of(now.getTypeArguments())); } ITypeBinding made = now.getDeclaringClass(); if (diamond) { variables.addAll(List.of(made.getTypeDeclaration().getTypeParameters())); given.addAll(List.of(made.getTypeArguments())); }
      LanguageInference f = new LanguageInference(pairs, variables.toArray(new ITypeBinding[0])); Taken own = new Taken(open, asked.spread); if (f.names(own.parameter(place))) {
        // What the other arguments and the place of the call say is as good as a type that is written there.
        infer(f, own, Common.arguments(up), place, now.isConstructor() ? made.getTypeDeclaration() : open.getReturnType(), up instanceof Expression outer ? asked(outer) : null); if (f.isOpen(own.parameter(place))) return f.limit(own.parameter(place)); if (given.size() != variables.size()) return null;
        for (int i = 0; i < given.size(); i++) if (new LanguageInference(pairs, variables.get(i)).names(own.parameter(place))) { if (!f.isKnown(variables.get(i))) return null; if (!given.get(i).getKey().equals(f.solve(variables.get(i)))) { unclear = true; return null; } }
      }
    }
    return asked.parameter(place);
  }
  /** What a lambda has to give. A type variable that only the lambda itself settles asks for nothing. */
  private ITypeBinding result(LambdaExpression l) {
    IMethodBinding m = Code.single(l.resolveTypeBinding()); if (m == null || Code.isPrimitive(m.getReturnType(), "void")) return null; Expression at = (Expression) Code.outmost(l); ASTNode up = at.getParent(); int place = Common.arguments(up).indexOf(at); IMethodBinding now = place < 0 ? null : resolved(up);
    ITypeBinding[] variables = now == null || !typeArguments(up).isEmpty() ? new ITypeBinding[0] : now.getMethodDeclaration().getTypeParameters(), given = now == null ? variables : now.getTypeArguments(); if (variables.length == 0 || given.length != variables.length) return m.getReturnType();
    IMethodBinding open = now.getMethodDeclaration(); Taken own = new Taken(open, isSpread(now, Common.arguments(up))); IMethodBinding asked = Code.single(own.parameter(place)); ITypeBinding part = asked == null ? null : asked.getReturnType(); LanguageInference f = new LanguageInference(pairs, variables); if (!f.names(part)) return m.getReturnType();
    Expression outer = (Expression) up; ITypeBinding target = asked(outer); unclear = false; if (target != null && part.isEqualTo(open.getReturnType())) return target; infer(f, own, Common.arguments(up), place, open.getReturnType(), target); if (target == null) tell(f, open.getReturnType(), outer);
    if (!f.isOpen(part)) return isSettled(f, part, variables, given) ? m.getReturnType() : null; ITypeBinding limit = f.limit(part); if (limit != null && !Code.is(limit, "java.lang.Object") || part.getTypeBounds().length != 1) return limit;
    ITypeBinding bound = part.getTypeBounds()[0]; int index = List.of(variables).indexOf(part); for (Expression one : Common.arguments(up)) if (one != at && isMaking(one)) return null; return index >= 0 && isSettled(f, bound, variables, given) ? LanguagePairs.as(given[index], Code.name(bound)) : null;
  }
  /** Whether the variables in a type are what the compiler took for them, by what is known without the lambda. */
  private boolean isSettled(LanguageInference f, ITypeBinding t, ITypeBinding[] variables, ITypeBinding[] given) {
    for (int i = 0; i < given.length; i++) if (new LanguageInference(pairs, variables[i]).names(t)) { if (!f.isKnown(variables[i])) return false; if (!given[i].getKey().equals(f.solve(variables[i]))) { unclear = true; return false; } } return true;
  }
  /** Whether a lambda in an argument makes the object that decides about its type. */
  private static boolean isMaking(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(LambdaExpression l) { for (Expression one : results(l)) found[0] |= one instanceof ClassInstanceCreation c && c.getType().isParameterizedType(); return true; } }); return found[0]; }
  /** What the call around a call says about the type arguments of its result, although not all of that parameter is known. */
  private void tell(LanguageInference f, ITypeBinding returned, Expression call) {
    Expression at = (Expression) Code.outmost(call); ASTNode up = at.getParent(); int place = Common.arguments(up).indexOf(at); IMethodBinding now = place < 0 ? null : resolved(up); if (now == null) return; IMethodBinding open = null;
    for (IMethodBinding m : candidates(up, receiver(up), now)) if (m.getMethodDeclaration().isEqualTo(now.getMethodDeclaration())) open = m; if (open == null) return; ITypeBinding wanted = new Taken(open, isSpread(now, Common.arguments(up))).parameter(place), given = LanguagePairs.as(returned, Code.name(wanted)); if (given == null) return;
    ITypeBinding[] own = LanguageInference.arguments(given), asked = wanted.getTypeArguments(), variables = open.getTypeParameters(), values = now.getTypeArguments(); if (own.length != asked.length) return;
    for (int i = 0; i < own.length; i++) {
      ITypeBinding one = asked[i].isWildcardType() ? asked[i].getBound() : asked[i]; if (one == null || !f.isOpen(own[i])) continue; int index = List.of(variables).indexOf(one);
      if (index < 0) { if (new LanguageInference(pairs, variables).names(one)) continue; if (asked[i].isWildcardType() && asked[i].isUpperbound()) f.gives(own[i], one); else f.takes(own[i], one); }
      else if (one.isEqualTo(open.getReturnType())) f.gives(own[i], up instanceof Expression outer ? asked(outer) : null);
      else if (up instanceof Expression outer && values.length == variables.length) { LanguageInference above = new LanguageInference(pairs, variables); tell(above, open.getReturnType(), outer); if (isSettled(above, one, variables, values)) f.takes(own[i], values[index]); }
    }
    unclear = false;
  }
  static boolean isSpread(IMethodBinding m, List<Expression> arguments) { int count = m.getParameterTypes().length; if (!m.isVarargs()) return false; if (arguments.size() != count) return true; ITypeBinding last = arguments.get(count - 1).resolveTypeBinding(); return last != null && !last.isNullType() && !last.isAssignmentCompatible(m.getParameterTypes()[count - 1]) && !isBelow(last, m.getParameterTypes()[count - 1]); }

  // ---- the methods of that name
  List<IMethodBinding> candidates(ASTNode call, ITypeBinding on, IMethodBinding now) {
    List<IMethodBinding> all = new ArrayList<>(); ITypeBinding by = LanguageScope.type(LanguageScope.holder(call)); if (on == null) return all;
    if (now.isConstructor()) { for (IMethodBinding m : on.getDeclaredMethods()) if (m.isConstructor() && isSeen(m, by)) all.add(m); return all; }
    collect(on, on, now.getName(), by, all, new HashSet<>()); if (on.isInterface() || all.isEmpty()) collect(pairs.wellKnown("java.lang.Object"), null, now.getName(), by, all, new HashSet<>()); return all;
  }
  private static void collect(ITypeBinding t, ITypeBinding of, String name, ITypeBinding by, List<IMethodBinding> all, Set<String> seen) {
    if (t == null || !seen.add(t.getKey())) return; if (t.isTypeVariable() || t.isCapture() || t.isWildcardType()) { ITypeBinding up = LanguagePairs.upper(t); for (ITypeBinding bound : t.isTypeVariable() ? t.getTypeBounds() : new ITypeBinding[] { up }) collect(bound, of, name, by, all, seen); return; }
    for (IMethodBinding m : t.getDeclaredMethods()) { if (m.isConstructor() || !m.getName().equals(name) || !isSeen(m, by) || t != of && Modifier.isPrivate(m.getModifiers())) continue; String own = shape(m); if (all.stream().noneMatch(other -> shape(other).equals(own))) all.add(m); }
    collect(t.getSuperclass(), of, name, by, all, seen); for (ITypeBinding i : t.getInterfaces()) collect(i, of, name, by, all, seen);
  }
  static String shape(IMethodBinding m) { StringBuilder all = new StringBuilder(); for (ITypeBinding p : m.getParameterTypes()) all.append(p.getErasure().getKey()).append(','); return all.toString(); }
  static boolean isSeen(IBinding member, ITypeBinding by) {
    ITypeBinding in = member instanceof IMethodBinding m ? m.getDeclaringClass() : ((IVariableBinding) member).getDeclaringClass(); if (in == null || by == null) return true; int modifiers = member.getModifiers();
    if (Modifier.isPrivate(modifiers)) return outmost(in).equals(outmost(by)); return Modifier.isPublic(modifiers) || Modifier.isProtected(modifiers) || in.isInterface() || in.isArray() || LanguageScope.isSamePackage(in, by);
  }
  static String outmost(ITypeBinding t) { while (t.getDeclaringClass() != null) t = t.getDeclaringClass(); return t.getErasure().getKey(); }

  // ---- the one that Java takes
  /** Null when none fits or two fit as well as each other. */
  Taken choose(List<IMethodBinding> all, List<Expression> arguments) {
    List<Taken> fits = fitting(all, arguments); if (fits.size() == 1) return fits.get(0);
    for (Taken one : fits) { boolean best = true; for (Taken other : fits) best &= one == other || isBetter(one, other, arguments); if (best) return one; } return null;
  }
  /** The methods that take the arguments: as they are, else with boxes, else with an array for the last ones. */
  List<Taken> fitting(List<IMethodBinding> all, List<Expression> arguments) {
    for (int phase = 1; phase <= 3; phase++) { List<Taken> fits = new ArrayList<>(); for (IMethodBinding m : all) { Taken one = new Taken(m, phase == 3); if (isFor(one, arguments, phase)) fits.add(one); } if (!fits.isEmpty()) return fits; } return List.of();
  }
  private boolean isFor(Taken one, List<Expression> arguments, int phase) {
    int count = one.method.getParameterTypes().length; if (one.spread ? !one.method.isVarargs() || arguments.size() < count - 1 : arguments.size() != count) return false;
    for (int i = 0; i < arguments.size(); i++) if (!takes(one.parameter(i), arguments.get(i), phase)) return false; return true;
  }
  static boolean isFunction(Expression e) { e = Code.bare(e); return e instanceof LambdaExpression || e instanceof MethodReference; }
  private static boolean takes(ITypeBinding asked, Expression e, int phase) {
    if (asked == null) return false; if (isFunction(e)) return asked.isTypeVariable() || isShaped(Code.bare(e), Code.single(asked)); ITypeBinding t = e.resolveTypeBinding(); if (t == null) return true; if (t.isNullType()) return !asked.isPrimitive();
    if (t.isPrimitive() != asked.isPrimitive()) return phase > 1 && t.isAssignmentCompatible(asked.getErasure()); if (t.isPrimitive()) return t.isAssignmentCompatible(asked); if (asked.isTypeVariable()) { for (ITypeBinding bound : asked.getTypeBounds()) if (!t.getErasure().isSubTypeCompatible(bound.getErasure())) return false; return true; }
    return isBelow(t, asked);
  }
  static boolean isBelow(ITypeBinding a, ITypeBinding b) { return Code.is(b, "java.lang.Object") && !b.isArray() || a.getErasure().isSubTypeCompatible(b.getErasure()); }
  /** Whether a lambda has as many parameters as a function, and a value where that wants one. */
  static boolean isShaped(Expression e, IMethodBinding function) {
    if (function == null) return false; if (!(e instanceof LambdaExpression l)) return !(only((MethodReference) e) instanceof IMethodBinding m) || Code.isPrimitive(function.getReturnType(), "void") || !Code.isPrimitive(m.getReturnType(), "void"); if (l.parameters().size() != function.getParameterTypes().length) return false; boolean empty = Code.isPrimitive(function.getReturnType(), "void");
    if (l.getBody() instanceof Expression body) { body = Code.bare(body); boolean call = body instanceof MethodInvocation || body instanceof SuperMethodInvocation; return empty ? call || body instanceof Assignment || body instanceof PostfixExpression || body instanceof ClassInstanceCreation || body instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) : !(call && Code.isPrimitive(body.resolveTypeBinding(), "void")); }
    List<Expression> given = results(l); return empty ? given.isEmpty() : !given.isEmpty() || !LanguageFlow.completes((Block) l.getBody());
  }
  /** The method that a name such as "this::run" stands for wherever it goes; null when there are several of that name. */
  private static IMethodBinding only(MethodReference n) {
    IMethodBinding own = n.resolveMethodBinding(); if (own == null || own.isConstructor()) return null; ITypeBinding on = n instanceof ExpressionMethodReference e ? e.getExpression().resolveTypeBinding() : n instanceof TypeMethodReference t ? t.getType().resolveBinding() : own.getDeclaringClass();
    List<IMethodBinding> all = new ArrayList<>(); collect(on, on, own.getName(), LanguageScope.type(LanguageScope.holder(n)), all, new HashSet<>()); return all.size() == 1 ? own : null;
  }
  /** The values that a lambda gives. */
  static List<Expression> results(LambdaExpression l) {
    if (l.getBody() instanceof Expression e) return List.of(e); List<Expression> all = new ArrayList<>();
    l.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { if (n.getExpression() != null) all.add(n.getExpression()); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }); return all;
  }
  private static boolean isBetter(Taken a, Taken b, List<Expression> arguments) {
    for (int i = 0; i < arguments.size(); i++) {
      ITypeBinding x = a.parameter(i), y = b.parameter(i), t = isFunction(arguments.get(i)) ? null : arguments.get(i).resolveTypeBinding(); if (x.getErasure().isEqualTo(y.getErasure())) continue; if (isFunction(arguments.get(i)) && (x.isTypeVariable() || y.isTypeVariable())) return false; if (x.isPrimitive() || y.isPrimitive() ? x.isPrimitive() == y.isPrimitive() ? x.isAssignmentCompatible(y) : t != null && t.isPrimitive() == x.isPrimitive() : isBelow(x, y)) continue;
      IMethodBinding f = Code.single(x), g = Code.single(y); Expression own = Code.bare(arguments.get(i)); if (!isFunction(own) || f == null || g == null || own instanceof LambdaExpression l && !l.parameters().isEmpty() && !(l.parameters().get(0) instanceof SingleVariableDeclaration)) return false;
      ITypeBinding p = f.getReturnType(), q = g.getReturnType(); if (Code.isPrimitive(q, "void")) continue; if (Code.isPrimitive(p, "void")) return false;
      if (p.isPrimitive() == q.isPrimitive() ? !(p.isPrimitive() ? p.isAssignmentCompatible(q) : isBelow(p, q)) : !(own instanceof LambdaExpression l && results(l).stream().allMatch(e -> e.resolveTypeBinding() != null && e.resolveTypeBinding().isPrimitive() == p.isPrimitive()))) return false;
    }
    return true;
  }

  // ---- what its type variables stand for
  /** The types for the variables of a method, and of its class for "new X<>()"; null when they are not clear. */
  Map<String, String> solved(ASTNode call, Taken taken, List<Expression> arguments, ITypeBinding target) {
    IMethodBinding m = taken.method.getMethodDeclaration(); boolean diamond = Common.isDiamond(call); List<ITypeBinding> all = new ArrayList<>(List.of(m.getTypeParameters())); ITypeBinding made = m.getDeclaringClass().getTypeDeclaration(); if (diamond) all.addAll(List.of(made.getTypeParameters())); if (all.isEmpty()) return Map.of();
    LanguageInference f = new LanguageInference(pairs, all.toArray(new ITypeBinding[0])); infer(f, new Taken(m, taken.spread), arguments, -1, m.isConstructor() ? made : m.getReturnType(), target);
    Map<String, String> found = new HashMap<>(); for (ITypeBinding one : all) { String own = f.solve(one); if (own == null) return null; found.put(one.getKey(), own); } return found;
  }
  /** Collects what the arguments, all but one, and the place of the call say. */
  void infer(LanguageInference f, Taken m, List<Expression> arguments, int without, ITypeBinding returned, ITypeBinding target) {
    f.gives(returned, target); for (int i = 0; i < arguments.size(); i++) if (i != without && !isFunction(arguments.get(i))) f.takes(m.parameter(i), arguments.get(i).resolveTypeBinding());
    for (int i = 0; i < arguments.size(); i++) { Expression e = Code.bare(arguments.get(i)); if (i != without && isFunction(e)) function(f, Code.single(m.parameter(i)), e); }
  }
  /** What a lambda or a named method says: the types of its own parameters, and of the values it gives. */
  private void function(LanguageInference f, IMethodBinding asked, Expression e) {
    if (asked == null) return; ITypeBinding[] formal = asked.getParameterTypes();
    if (e instanceof LambdaExpression l) {
      for (int i = 0; i < formal.length && i < l.parameters().size(); i++) if (l.parameters().get(i) instanceof SingleVariableDeclaration v && !v.getType().isVar() && f.isOpen(formal[i])) f.gives(formal[i], v.getType().resolveBinding());
      if (!Code.isPrimitive(asked.getReturnType(), "void")) for (Expression one : results(l)) if (!isFunction(one)) f.takes(asked.getReturnType(), own(one).resolveTypeBinding()); return;
    }
    IMethodBinding named = ((MethodReference) e).resolveMethodBinding(); if (named == null) { if (e instanceof CreationReference c) f.takes(asked.getReturnType(), c.getType().resolveBinding()); return; }
    ITypeBinding[] own = named.getParameterTypes(); int before = formal.length - own.length; if (before == 1 && !named.isConstructor() && !Modifier.isStatic(named.getModifiers()) && e instanceof ExpressionMethodReference x && f.isOpen(formal[0])) f.gives(formal[0], x.getExpression().resolveTypeBinding());
    for (int i = 0; i < own.length && before >= 0 && before < 2; i++) if (f.isOpen(formal[i + before]) && !own[i].isPrimitive()) f.gives(formal[i + before], own[i]); if (!Code.isPrimitive(asked.getReturnType(), "void")) f.takes(asked.getReturnType(), named.isConstructor() ? named.getDeclaringClass() : named.getReturnType());
  }
}
