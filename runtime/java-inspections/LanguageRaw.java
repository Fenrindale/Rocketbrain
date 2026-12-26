import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Generic classes without their type arguments, and what the compiler cannot check because of them. */
final class LanguageRaw extends ASTVisitor {
  private static final String RAW = "RawUseOfParameterizedType", UNCHECKED = "UNCHECKED_WARNING";
  private final Report r; private final LanguagePairs pairs; private final LanguageOverloads calls;
  LanguageRaw(Report report) { r = report; pairs = new LanguagePairs(report); calls = new LanguageOverloads(pairs); }

  // ---- the class without its arguments
  @Override public boolean visit(SimpleType n) { raw(n); return true; }
  @Override public boolean visit(QualifiedType n) { raw(n); return true; }
  @Override public boolean visit(NameQualifiedType n) { raw(n); return true; }
  /** "new X<>(…)" whose arguments say nothing certain has none either. */
  @Override public boolean visit(ParameterizedType n) { if (n.typeArguments().isEmpty() && r.on(RAW) && n.resolveBinding() instanceof ITypeBinding t && t.isRawType()) r.add(RAW, n, "'" + t.getErasure().getName() + "' stands without type arguments"); return true; }
  private void raw(Type n) {
    if (!r.on(RAW)) return; ASTNode up = n.getParent(); if (up instanceof ParameterizedType p && p.getType() == n || up instanceof QualifiedType || n.isVar()) return; ITypeBinding t = n.resolveBinding(); if (t == null || t.isRecovered()) return; ASTNode place = n; ITypeBinding own = t;
    if (!t.isRawType()) return; if (t.getTypeDeclaration().getTypeParameters().length == 0) { own = t.getDeclaringClass(); place = n instanceof SimpleType s && s.getName() instanceof QualifiedName q ? q.getQualifier() : n instanceof QualifiedType q ? q.getQualifier() : null; if (own == null || place == null || own.getTypeDeclaration().getTypeParameters().length == 0) return; }
    ASTNode at = n; while (up instanceof ArrayType) { at = up; up = up.getParent(); } if (r.on("RawUseOfParameterizedType.ignoreUncompilable") && (up instanceof ArrayCreation || up instanceof TypeLiteral || up instanceof InstanceofExpression || up instanceof MethodReference || isOfAnnotation(n)) || isGiven(up) || n.getLocationInParent() == TypeDeclaration.PERMITS_TYPES_PROPERTY || isLeft(up)) return;
    Report.Problem p = r.add(RAW, place, "'" + own.getErasure().getName() + "' stands without type arguments"); if (at != n || place != n) return;
    if (up instanceof ClassInstanceCreation c) { ITypeBinding wanted = c.getAnonymousClassDeclaration() == null ? calls.target(c) : null; if (r.level >= 7 && wanted != null && !isBare(wanted)) p.fix("Insert '<>'", Code.end(n), Code.end(n), "<>"); return; }
    if (up instanceof CastExpression c) { if (Code.above(c) instanceof MethodInvocation m && m.getExpression() == Code.outmost(c) && isSafe(m)) { String all = "<" + "?, ".repeat(t.getTypeDeclaration().getTypeParameters().length - 1) + "?>"; p.fix("Change cast type to " + t.getErasure().getName() + all.replace(" ", ""), n, r.text(n) + all); } return; }
    // The first value of a variable can say which type arguments it has.
    List<?> all = up instanceof VariableDeclarationStatement s ? s.fragments() : up instanceof FieldDeclaration f ? f.fragments() : up instanceof VariableDeclarationExpression x ? x.fragments() : List.of(); if (all.size() == 1 && all.get(0) instanceof VariableDeclaration v && v.getInitializer() != null && !LanguageOverloads.isFunction(v.getInitializer()) && Code.type(v.getInitializer()) instanceof ITypeBinding given && LanguagePairs.as(given, Code.name(t)) instanceof ITypeBinding as && as.isParameterizedType()) {
      String written = LanguageScope.code(as, n), name = written == null ? null : written.substring(written.indexOf('<')); if (name != null) p.fix("Change type of " + v.getName() + " to " + t.getErasure().getName() + name.replaceAll("~(?:\\w+\\.)+", ""), n, r.text(n) + name);
    }
  }
  /** Whether an option leaves a place out. */
  private boolean isLeft(ASTNode up) {
    if (r.on("RawUseOfParameterizedType.ignoreObjectConstruction") && up instanceof ClassInstanceCreation || r.on("RawUseOfParameterizedType.ignoreTypeCasts") && up instanceof CastExpression) return true;
    return r.on("RawUseOfParameterizedType.ignoreParametersOfOverridingMethods") && up instanceof SingleVariableDeclaration && up.getParent() instanceof MethodDeclaration m && !LanguageMembers.overridden(m.resolveBinding()).isEmpty();
  }
  /** The parameter of a method that a library declares, whose types nobody can change. */
  private static boolean isGiven(ASTNode up) { return up instanceof SingleVariableDeclaration && up.getParent() instanceof MethodDeclaration m && LanguageMembers.overridden(m.resolveBinding()).stream().anyMatch(o -> !o.getDeclaringClass().isFromSource()); }
  /** The value of an annotation can only be a class without them. */
  private static boolean isOfAnnotation(Type n) { return Code.around(n, BodyDeclaration.class) instanceof AnnotationTypeMemberDeclaration && n.getParent() instanceof WildcardType; }
  /** Whether a call means the same on a class with "?" for each type argument. */
  private static boolean isSafe(MethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); if (m == null || isRawCall(m)) return false; ITypeBinding given = m.getMethodDeclaration().getReturnType(); return given.isTypeVariable() || given.isEqualTo(given.getErasure()) || n.getParent() instanceof ExpressionStatement; }

  // ---- a value without type arguments where some are asked for
  @Override public boolean preVisit2(ASTNode n) { if (n instanceof Expression e && r.on(UNCHECKED) && !r.on("UNCHECKED_WARNING.IGNORE_UNCHECKED_ASSIGNMENT")) given(e); return true; }
  private void given(Expression e) {
    ITypeBinding t = e.resolveTypeBinding(); if (t == null || t.isPrimitive() || t.isNullType() || t.isRecovered() || LanguageOverloads.isFunction(e)) return; ASTNode up = e.getParent();
    if (e instanceof SwitchExpression || up instanceof YieldStatement || up instanceof SwitchExpression || up instanceof ArrayInitializer || up instanceof ParenthesizedExpression || up instanceof ExpressionStatement) return;
    if (Code.bare(e) instanceof ConditionalExpression c && !(isBare(c.getThenExpression().resolveTypeBinding()) && isBare(c.getElseExpression().resolveTypeBinding()))) return; if (up instanceof ConditionalExpression c) { if (c.getExpression() == e || isBare(c.getThenExpression().resolveTypeBinding()) && isBare(c.getElseExpression().resolveTypeBinding())) return; }
    ITypeBinding wanted = wanted(e); Expression own = Code.bare(e); if (own instanceof ConditionalExpression c) t = c.getThenExpression().resolveTypeBinding(); if (wanted == null || !isUnchecked(t, wanted)) return; ASTNode place = e; int end = Code.end(e);
    if (own != e) end = Code.end(e); else if (own instanceof ClassInstanceCreation c) end = Code.end(place = c.getType()); else if (own instanceof ArrayCreation c) end = Code.end(place = c.getType().getElementType()); else if (own instanceof MethodInvocation m) end = Code.end(m.getName()); else if (own instanceof SuperMethodInvocation m) end = Code.end(m.getName());
    change(r.add(UNCHECKED, place.getStartPosition(), end, "'" + t.getName() + "' says nothing about the type arguments of '" + wanted.getName() + "'"), Code.outmost(e), t);
  }
  /** Whether a type is a class without its type arguments, or an array of these. */
  private static boolean isBare(ITypeBinding t) { return t != null && (t.isArray() ? t.getElementType() : t).isRawType(); }
  private ITypeBinding wanted(Expression e) {
    Expression at = (Expression) Code.outmost(e); if (at.getParent() instanceof ConditionalExpression c) return wanted(c); List<Expression> all = Common.arguments(at.getParent()); int place = all.indexOf(at); if (place < 0) return calls.target(at);
    IMethodBinding now = LanguageOverloads.resolved(at.getParent()); if (now == null || isRawCall(now)) return null; ITypeBinding asked = new LanguageOverloads.Taken(now.getMethodDeclaration(), LanguageOverloads.isSpread(now, all)).parameter(place); if (asked == null) return null; ITypeBinding[] variables = now.getMethodDeclaration().getTypeParameters(); if (variables.length == 0) return calls.target(at);
    LanguageInference f = new LanguageInference(pairs, variables); if (!f.names(asked)) return calls.target(at); calls.infer(f, new LanguageOverloads.Taken(now.getMethodDeclaration(), LanguageOverloads.isSpread(now, all)), all, place, now.isConstructor() ? null : now.getMethodDeclaration().getReturnType(), at.getParent() instanceof Expression up ? calls.target(up) : null);
    if (f.isOpen(asked)) return f.limit(asked); f = new LanguageInference(pairs, variables); calls.infer(f, new LanguageOverloads.Taken(now.getMethodDeclaration(), LanguageOverloads.isSpread(now, all)), all, place, null, null);
    // A variable that nothing else speaks of stands for any object: "List<T>" asks for its type arguments then, "List<? extends T>" for nothing.
    boolean open = false; for (ITypeBinding one : variables) if (new LanguageInference(pairs, one).names(asked) && !f.isKnown(one) && !isThrown(now, one)) { if (LanguagePairs.upper(one) instanceof ITypeBinding bound && !Code.is(bound, "java.lang.Object")) return null; open = true; }
    return open && Arrays.stream(asked.getTypeArguments()).allMatch(one -> one.isWildcardType() && (one.getBound() == null || one.isUpperbound())) ? null : asked;
  }
  private static boolean isThrown(IMethodBinding m, ITypeBinding variable) { for (ITypeBinding t : m.getMethodDeclaration().getExceptionTypes()) if (t.isEqualTo(variable)) return true; return false; }
  /** Whether a value of one type becomes the other only because nobody looks at the type arguments. */
  private static boolean isUnchecked(ITypeBinding from, ITypeBinding to) {
    if (to.isArray() || from.isArray()) return to.isArray() && from.isArray() && !to.getComponentType().isPrimitive() && !from.getComponentType().isPrimitive() && isUnchecked(from.getComponentType(), to.getComponentType()); if (!to.isParameterizedType()) return false;
    boolean open = true; for (ITypeBinding one : to.getTypeArguments()) open &= one.isWildcardType() && one.getBound() == null; if (open) return false; ITypeBinding at = LanguagePairs.as(from, Code.name(to)); return at != null && (at.isRawType() || at.isGenericType());
  }
  /** The type of the variable or method that takes the value can lose its arguments as well. */
  private void change(Report.Problem p, ASTNode at, ITypeBinding t) {
    if (t.isAnonymous()) t = t.getSuperclass() == null || t.getInterfaces().length > 0 ? t.getInterfaces()[0] : t.getSuperclass(); if (t.isTypeVariable() || t.isCapture() || t.isIntersectionType()) return; ASTNode up = at.getParent(); ITypeBinding plain = t.isArray() ? t.getElementType().getErasure() : t.getErasure(); String all = "[]".repeat(t.isArray() ? t.getDimensions() : 0), name = plain.getName() + all;
    if (up instanceof ReturnStatement) { if (Code.body(up) instanceof MethodDeclaration m && m.getReturnType2() != null) p.fix("Make '" + m.getName() + "()' return '" + plain.getQualifiedName() + all + "'", m.getReturnType2(), LanguageScope.written(plain, at) + all); return; }
    IVariableBinding v = up instanceof VariableDeclaration d ? d.resolveBinding() : up instanceof Assignment a ? Code.variable(a.getLeftHandSide()) : null; if (v == null || !(r.unit.findDeclaringNode(v.getVariableDeclaration()) instanceof VariableDeclaration d)) return;
    Type type = d instanceof SingleVariableDeclaration s ? s.getType() : d.getParent() instanceof VariableDeclarationStatement s ? s.getType() : d.getParent() instanceof FieldDeclaration f ? f.getType() : d.getParent() instanceof VariableDeclarationExpression x ? x.getType() : null; int count = d.getParent() instanceof VariableDeclarationStatement s ? s.fragments().size() : d.getParent() instanceof FieldDeclaration f ? f.fragments().size() : 1; ITypeBinding old = type == null ? null : type.resolveBinding();
    if (type == null || type.isVar() || old == null || d.getExtraDimensions() > 0 || count > 1 && !old.getErasure().isEqualTo(t.getErasure())) return; p.fix("Change " + (v.isField() ? "field" : v.isParameter() || d instanceof SingleVariableDeclaration ? "parameter" : "variable") + " '" + v.getName() + "' type to '" + name + "'", type, LanguageScope.written(plain, d) + all);
  }
  @Override public boolean visit(EnhancedForStatement n) {
    ITypeBinding from = Code.type(n.getExpression()), v = Code.declaredType(n.getParameter()); if (!r.on(UNCHECKED) || r.on("UNCHECKED_WARNING.IGNORE_UNCHECKED_ASSIGNMENT") || from == null || v == null || n.getParameter().getType().isVar()) return true; ITypeBinding[] of = from.isArray() ? new ITypeBinding[] { from.getComponentType() } : LanguagePairs.arguments(from, "java.lang.Iterable"); if (of.length != 1 || !isUnchecked(of[0], v)) return true;
    SingleVariableDeclaration own = n.getParameter(); r.add(UNCHECKED, own.getType().getStartPosition(), Code.end(own.getName()), "'" + of[0].getName() + "' says nothing about the type arguments of '" + v.getName() + "'").fix("Change parameter '" + own.getName() + "' type to '" + of[0].getName() + "'", own.getType(), LanguageScope.written(of[0], n)); return true;
  }

  // ---- calls
  /** A method or constructor of a class without type arguments whose parameters lost something with these. */
  private static boolean isRawCall(IMethodBinding m) { if (m == null || Modifier.isStatic(m.getModifiers()) || !m.getDeclaringClass().isRawType()) return false; for (ITypeBinding p : m.getMethodDeclaration().getParameterTypes()) if (!p.getErasure().isEqualTo(p) || p.isTypeVariable()) return true; return false; }
  private void called(ASTNode call, IMethodBinding m, int start, int end) {
    if (m == null || !r.on(UNCHECKED)) return; if (isRawCall(m)) { if (!r.on("UNCHECKED_WARNING.IGNORE_UNCHECKED_CALL")) r.add(UNCHECKED, start, end, "'" + m.getDeclaringClass().getName() + "' has no type arguments here, so nobody checks what '" + m.getName() + "' gets"); return; } IMethodBinding open = m.getMethodDeclaration(); List<Expression> all = Common.arguments(call); boolean spread = LanguageOverloads.isSpread(m, all);
    if (spread && !r.on("UNCHECKED_WARNING.IGNORE_UNCHECKED_GENERICS_ARRAY_CREATION") && !Code.hasAnnotation(open, "java.lang.SafeVarargs")) { ITypeBinding one = m.getParameterTypes()[m.getParameterTypes().length - 1].getComponentType(); if (one != null && (!LanguageMembers.isReifiable(one) || one.isParameterizedType() && open.getParameterTypes()[open.getParameterTypes().length - 1].getComponentType().isTypeVariable() && LanguageOverloads.typeArguments(call).isEmpty())) { r.add(UNCHECKED, start, end, "The array for these arguments cannot keep what '" + one.getName() + "' stands for"); return; } }
    if (r.on("UNCHECKED_WARNING.IGNORE_UNCHECKED_CALL")) return; LanguageOverloads.Taken own = new LanguageOverloads.Taken(open, spread); for (ITypeBinding v : open.getTypeParameters()) { if (!isLinked(v)) continue; LanguageInference f = new LanguageInference(pairs, v); for (int i = 0; i < all.size(); i++) if (f.names(own.parameter(i)) && isBare(all.get(i).resolveTypeBinding()) && !LanguageOverloads.isFunction(all.get(i))) { r.add(UNCHECKED, start, end, "Nobody checks what the type arguments of '" + m.getName() + "' are"); return; } }
  }
  /** Whether a type variable has a bound with type arguments, such as "T extends Comparable<T>". */
  private static boolean isLinked(ITypeBinding v) { for (ITypeBinding bound : v.getTypeBounds()) if (bound.isParameterizedType()) return true; return false; }
  @Override public boolean visit(MethodInvocation n) { called(n, n.resolveMethodBinding(), n.getStartPosition(), Code.end(n.getName())); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { called(n, n.resolveMethodBinding(), n.getStartPosition(), Code.end(n.getName())); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { int at = n.getExpression() == null ? n.typeArguments().isEmpty() ? n.getStartPosition() : -1 : -1; if (at >= 0) called(n, n.resolveConstructorBinding(), at, at + 5); return true; }
  @Override public boolean visit(ClassInstanceCreation n) {
    ITypeBinding made = n.getType().resolveBinding(); if (made == null || made.isInterface()) return true; IMethodBinding own = n.resolveConstructorBinding();
    // A class without a name has a constructor of its own, with the parameters of the one it calls.
    if (own != null && n.getAnonymousClassDeclaration() != null) for (IMethodBinding m : made.getDeclaredMethods()) if (m.isConstructor() && LanguageOverloads.shape(m).equals(LanguageOverloads.shape(own))) { own = m; break; }
    called(n, own, n.getType().getStartPosition(), Code.end(n.getType())); return true;
  }
  @Override public boolean visit(ExpressionMethodReference n) { if (r.on(UNCHECKED) && !(n.getExpression() instanceof Name x && x.resolveBinding() instanceof ITypeBinding) && isRawCall(n.resolveMethodBinding())) r.add(UNCHECKED, n.getName(), "'" + n.resolveMethodBinding().getDeclaringClass().getName() + "' has no type arguments here, so nobody checks what '" + n.getName() + "' gets"); return true; }

  // ---- casts and overriding
  @Override public boolean visit(CastExpression n) { ITypeBinding from = Code.type(n.getExpression()), to = n.getType().resolveBinding(); if (r.on(UNCHECKED) && !r.on("UNCHECKED_WARNING.IGNORE_UNCHECKED_CAST") && from != null && to != null && !from.isRecovered() && !to.isRecovered() && !Common.isDiamond(Code.bare(n.getExpression())) && (isBlind(from, to) || isOfVariable(n, to))) r.add(UNCHECKED, n, "Nobody checks whether '" + from.getName() + "' really is '" + to.getName() + "'"); return true; }
  /** "t.getClass()" says nothing about T. */
  private static boolean isOfVariable(CastExpression n, ITypeBinding to) { return Code.is(to, "java.lang.Class") && to.getTypeArguments().length == 1 && LanguagePairs.upperBound(to.getTypeArguments()[0]).isTypeVariable() && Code.bare(n.getExpression()) instanceof MethodInvocation m && m.getName().getIdentifier().equals("getClass") && Code.type(m.getExpression()) instanceof ITypeBinding of && of.isTypeVariable(); }
  /** Whether the program cannot tell at run time that a cast is wrong. */
  private boolean isBlind(ITypeBinding from, ITypeBinding to) {
    if (from.isPrimitive() || from.isNullType() || LanguageMembers.isReifiable(to)) return false; if (to.isIntersectionType()) { for (ITypeBinding one : to.getTypeBounds()) if (isBlind(from, one)) return true; return false; } if (to.isArray()) return !from.isArray() || isBlind(from.getComponentType(), to.getComponentType());
    if (from.isSubTypeCompatible(to) && !(LanguagePairs.as(from, Code.name(to)) instanceof ITypeBinding at && at.isRawType())) return false; if (to.isTypeVariable()) return true; ITypeBinding open = to.getTypeDeclaration(); ITypeBinding[] variables = open.getTypeParameters(), given = to.getTypeArguments(); if (variables.length != given.length || from.isRawType()) return true;
    // What a class says about its superclass can settle all of its type arguments.
    LanguageInference f = new LanguageInference(pairs, variables); f.gives(open, from); for (int i = 0; i < variables.length; i++) { if (given[i].isWildcardType() && given[i].getBound() == null) continue; ITypeBinding own = f.isKnown(variables[i]) ? f.limit(variables[i]) : null; if (own == null || !(own.isEqualTo(given[i]) || given[i].isWildcardType() && given[i].isUpperbound() && own.isSubTypeCompatible(given[i].getBound()))) return true; } return false;
  }
  @Override public boolean visit(MethodDeclaration n) {
    if (!r.on(UNCHECKED) || r.on("UNCHECKED_WARNING.IGNORE_UNCHECKED_OVERRIDING") || n.getReturnType2() == null || n.resolveBinding() == null) return true; ITypeBinding own = n.resolveBinding().getReturnType(); if (own == null || own.isPrimitive()) return true;
    for (IMethodBinding up : LanguageMembers.overridden(n.resolveBinding())) if (up.getReturnType().isParameterizedType() && LanguagePairs.as(own, Code.name(up.getReturnType())) instanceof ITypeBinding at && at.isRawType()) { r.add(UNCHECKED, n.getReturnType2(), "'" + own.getName() + "' says nothing about the type arguments of '" + up.getReturnType().getName() + "', which the overridden method gives"); break; } return true;
  }
}
