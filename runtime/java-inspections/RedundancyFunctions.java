import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Lambdas, method references and their parameters. */
final class RedundancyFunctions {
  private final Report r; private final RedundancyCode code;
  RedundancyFunctions(RedundancyCode code) { this.code = code; r = code.r; }

  /** @SafeVarargs where every element knows its type */
  void varied(MethodDeclaration n) {
    if (!r.on("SafeVarargsOnNonReifiableType") || !n.isVarargs() || n.parameters().isEmpty()) return; boolean marked = false; for (Object item : n.modifiers()) marked |= item instanceof Annotation a && Code.is(a.resolveTypeBinding(), "java.lang.SafeVarargs"); if (!marked) return;
    SingleVariableDeclaration last = (SingleVariableDeclaration) n.parameters().get(n.parameters().size() - 1); ITypeBinding type = last.getType().resolveBinding(); if (type == null || type.isRecovered() || !isKnown(type) || isBounded(last.getType())) return;
    r.add("SafeVarargsOnNonReifiableType", last.getType().getStartPosition(), r.text.indexOf("...", Code.end(last.getType())) + 3, "'@SafeVarargs' does nothing here: arrays of '" + RedundancyCode.simple(type) + "' know the type of their elements");
  }
  /** List<? extends Object> knows no more than List<?>, but it says so. */
  private static boolean isBounded(Type t) { boolean[] found = { false }; t.accept(new ASTVisitor() { @Override public boolean visit(WildcardType n) { found[0] |= n.getBound() != null; return true; } }); return found[0]; }
  /** Whether nothing of a type is lost when the program runs. */
  private boolean isKnown(ITypeBinding t) {
    if (t.isArray()) return isKnown(t.getElementType()); if (t.isTypeVariable()) return false; if (t.getTypeArguments().length > 0) { for (ITypeBinding a : t.getTypeArguments()) if (!a.isWildcardType() || a.getBound() != null) return false; return true; }
    if ((t.isLocal() || t.isAnonymous()) && r.unit.findDeclaringNode(t) instanceof ASTNode made && Code.around(made, BodyDeclaration.class) instanceof BodyDeclaration in && Modifier.isStatic(in.getModifiers())) return true;
    return t.getDeclaringClass() == null || Modifier.isStatic(t.getModifiers()) || t.isInterface() || t.isEnum() || t.isRecord() || t.isRawType() || isKnown(t.getDeclaringClass());
  }

  /** run::run */
  void fold(ExpressionMethodReference n) {
    if (!r.on("FunctionalExpressionCanBeFolded") || n.getExpression() instanceof Name name && name.resolveBinding() instanceof ITypeBinding || !isSame(n.getExpression(), n.resolveMethodBinding(), wanted(n))) return;
    code.swap(tell(n.getName(), n.getExpression()), "Replace with qualifier", n, r.text(n.getExpression()), n.getExpression());
  }
  /** x -> how.apply(x) */
  void fold(LambdaExpression n) {
    if (!r.on("FunctionalExpressionCanBeFolded") || !(only(n) instanceof MethodInvocation m) || m.getExpression() == null || m.arguments().size() != n.parameters().size() || !isSteady(m.getExpression()) || !isSame(m.getExpression(), m.resolveMethodBinding(), wanted(n))) return;
    for (int i = 0; i < m.arguments().size(); i++) { IVariableBinding own = ((VariableDeclaration) n.parameters().get(i)).resolveBinding(); if (own == null || !own.isEqualTo(Code.variable((Expression) m.arguments().get(i)))) return; } code.swap(tell(m, m.getExpression()), "Replace with qualifier", n, r.text(m.getExpression()), m.getExpression());
  }
  private Report.Problem tell(ASTNode at, Expression of) { return r.add("FunctionalExpressionCanBeFolded", at, "'" + of + "' is such a function already and can stand here itself"); }
  /** The type that the place of a function asks for: that of the function itself has no "?". */
  private static ITypeBinding wanted(Expression n) { ITypeBinding t = Code.outmost(n).getParent() instanceof Assignment ? null : place(n); return t != null && t.isParameterizedType() ? t : Code.type(n); }
  /** The type of the variable, cast or method that a value goes to, or null where that isn't written. */
  static ITypeBinding place(Expression n) {
    ASTNode up = Code.outmost(n).getParent(); if (up instanceof CastExpression c) return c.getType().resolveBinding(); if (up instanceof VariableDeclaration v) return v.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() ? null : Code.declaredType(v); if (up instanceof Assignment a) return Code.type(a.getLeftHandSide());
    MethodDeclaration in = up instanceof ReturnStatement && Code.around(n, LambdaExpression.class) == null ? Code.around(n, MethodDeclaration.class) : null; return in != null && in.resolveBinding() != null ? in.resolveBinding().getReturnType() : null;
  }
  /** Whether a value is no collection, as far as the code shows it: one put in place of "list::iterator" would show more than its elements. */
  private static boolean isPlain(Expression of) {
    of = Code.bare(of); if (of instanceof CastExpression c) return isPlain(c.getExpression()); ITypeBinding own = Code.type(of); if (own == null || Code.isA(own, "java.util.Collection") || !Code.isA(own, "java.lang.Iterable")) return false;
    IVariableBinding v = Code.variable(of); return v == null || v.isField() || v.isParameter() || !v.isEffectivelyFinal() || !(((CompilationUnit) of.getRoot()).findDeclaringNode(v) instanceof VariableDeclaration d) || d.getInitializer() == null || isPlain(d.getInitializer());
  }
  /** Whether a value can stand for a function that only calls this method of it. */
  private static boolean isSame(Expression of, IMethodBinding called, ITypeBinding wanted) {
    ITypeBinding own = Code.type(of); if (called == null || own == null || wanted == null || Modifier.isStatic(called.getModifiers()) || !own.isAssignmentCompatible(wanted) || Code.is(wanted, "java.lang.Iterable") && !isPlain(of)) return false;
    IMethodBinding single = Code.single(wanted), plain = called.getMethodDeclaration(); return single != null && (plain.isEqualTo(single.getMethodDeclaration()) || plain.overrides(single.getMethodDeclaration()));
  }
  /** Whether an expression means the same object when a lambda runs as where the lambda stands. */
  private boolean isSteady(Expression e) {
    e = Code.bare(e); if (e instanceof ThisExpression) return true; IVariableBinding v = Code.variable(e); if (v == null || v.isField() && !Modifier.isFinal(v.getModifiers()) && !v.getDeclaringClass().isRecord() || !v.isField() && !Modifier.isFinal(v.getModifiers()) && !v.isEffectivelyFinal() || r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && Code.isNull(d.getInitializer())) return false;
    return e instanceof SimpleName || e instanceof FieldAccess f && isSteady(f.getExpression()) || e instanceof QualifiedName q && (q.getQualifier().resolveBinding() instanceof ITypeBinding || isSteady(q.getQualifier()));
  }
  /** The one expression that a lambda stands for: its body, or that of its only statement. */
  static Expression only(LambdaExpression n) {
    if (n.getBody() instanceof Expression e) return Code.bare(e); List<?> all = ((Block) n.getBody()).statements(); return all.size() != 1 ? null : all.get(0) instanceof ReturnStatement s ? Code.bare(s.getExpression()) : all.get(0) instanceof ExpressionStatement s ? Code.bare(s.getExpression()) : null;
  }

  /** (String x) -> … where x is a String anyway */
  void parameters(LambdaExpression n) {
    if (!r.on("RedundantLambdaParameterType") || n.parameters().isEmpty() || !(n.parameters().get(0) instanceof SingleVariableDeclaration)) return; List<SingleVariableDeclaration> all = new ArrayList<>(); for (Object item : n.parameters()) all.add((SingleVariableDeclaration) item);
    boolean keeps = all.stream().anyMatch(p -> !p.modifiers().isEmpty()), named = all.stream().allMatch(p -> p.getType().isVar()); if (keeps && named || !isGiven(n, all)) return; String title = "Remove redundant parameter types", first = "The compiler knows the type of '";
    // A modifier needs a type or "var" behind it, and then all parameters have one.
    for (SingleVariableDeclaration own : all) { Report.Problem problem = r.add("RedundantLambdaParameterType", own.getType().getStartPosition(), own.isVarargs() ? r.text.indexOf("...", Code.end(own.getType())) + 3 : Code.end(own.getType()), first + own.getName() + "' by itself");
      if (!keeps) { int from = n.getStartPosition(), to = all.size() == 1 ? r.text.indexOf(")", Code.end(all.get(0))) + 1 : Code.end(all.get(all.size() - 1)); StringBuilder names = new StringBuilder(); for (SingleVariableDeclaration p : all) names.append(names.isEmpty() ? "" : ", ").append(p.getName().getIdentifier()); code.swap(problem, title, n, from, to, all.size() == 1 ? names.toString() : "(" + names); }
      else for (SingleVariableDeclaration p : all) problem.fix(title, p.getType().getStartPosition(), Code.end(p), "var " + p.getName().getIdentifier()); }
  }
  /** Whether the parameters get the same types when the lambda doesn't name them. */
  private boolean isGiven(LambdaExpression n, List<SingleVariableDeclaration> own) {
    ASTNode at = Code.outmost(n), up = at.getParent(); while (up instanceof ConditionalExpression c && c.getExpression() != at) { at = Code.outmost(up); up = at.getParent(); } ITypeBinding wanted; Set<ITypeBinding> open = new java.util.HashSet<>(); boolean fits = true;
    if (up instanceof MethodInvocation || up instanceof ClassInstanceCreation || up instanceof SuperMethodInvocation || up instanceof ConstructorInvocation || up instanceof SuperConstructorInvocation || up instanceof EnumConstantDeclaration) {
      List<?> arguments = arguments(up); int number = arguments.indexOf(at); IMethodBinding m = up instanceof EnumConstantDeclaration e ? e.resolveConstructorBinding() : up instanceof MethodInvocation i ? i.resolveMethodBinding() : up instanceof ClassInstanceCreation c ? c.resolveConstructorBinding() : up instanceof SuperMethodInvocation s ? s.resolveMethodBinding() : up instanceof ConstructorInvocation t ? t.resolveConstructorBinding() : ((SuperConstructorInvocation) up).resolveConstructorBinding();
      if (m == null || number < 0) return false; if (own.stream().allMatch(p -> p.getType().isVar())) return true; wanted = parameter(m, number); if (wanted == null || isOpen(m, wanted, own.size()) || !isAlone(m, arguments.size(), number, n)) return false; fits = isBound(up, m.getMethodDeclaration(), number, arguments);
    } else if (up instanceof ReturnStatement || up instanceof VariableDeclaration || up instanceof Assignment || up instanceof CastExpression || up instanceof LambdaExpression || up instanceof ArrayInitializer || up instanceof YieldStatement || up instanceof SwitchExpression) wanted = Code.type(n); else return false;
    if (!fits || wanted == null) return false; IMethodBinding single = Code.single(wanted); if (single == null || single.getParameterTypes().length != own.size()) return false;
    for (int i = 0; i < own.size(); i++) { ITypeBinding declared = own.get(i).resolveBinding() == null ? null : own.get(i).resolveBinding().getType(), given = plain(single.getParameterTypes()[i]); if (declared == null || !(up instanceof CastExpression) && !own.get(i).getType().isVar() && !declared.isEqualTo(given) && !(given != null && (declared.isParameterizedType() || declared.isArray()) && declared.isAssignmentCompatible(given) && given.isAssignmentCompatible(declared))) return false; }
    return true;
  }
  /** Whether a parameter is "? extends …" of the object whose method is called: the compiler sees some type below that. */
  private static boolean isOpen(IMethodBinding m, ITypeBinding wanted, int count) {
    IMethodBinding single = Code.single(wanted); if (single == null || single.getParameterTypes().length != count) return false; for (ITypeBinding of : m.getDeclaringClass().getTypeArguments()) { ITypeBinding wild = of.isCapture() ? of.getWildcard() : of; if (wild.isWildcardType() && wild.isUpperbound()) for (ITypeBinding t : single.getParameterTypes()) if (t.isCapture() && t.getWildcard().getBound() != null && t.getWildcard().getBound().isEqualTo(wild.getBound())) return true; } return false;
  }
  static List<?> arguments(ASTNode call) { return call instanceof MethodInvocation m ? m.arguments() : call instanceof ClassInstanceCreation c ? c.arguments() : call instanceof SuperMethodInvocation s ? s.arguments() : call instanceof ConstructorInvocation t ? t.arguments() : call instanceof SuperConstructorInvocation u ? u.arguments() : call instanceof EnumConstantDeclaration e ? e.arguments() : List.of(); }
  static ITypeBinding parameter(IMethodBinding m, int number) { ITypeBinding[] all = m.getParameterTypes(); if (all.length == 0) return null; return m.isVarargs() && number >= all.length - 1 ? all[all.length - 1].getComponentType() : number < all.length ? all[number] : null; }
  /** "? super String" gives a String. */
  private static ITypeBinding plain(ITypeBinding t) { if (t != null && t.isCapture()) t = t.getWildcard(); return t != null && t.isWildcardType() && t.getBound() != null ? t.getBound() : t; }
  /** Whether no other method of the name could take a lambda with as many parameters at the same place. */
  private static boolean isAlone(IMethodBinding m, int count, int number, LambdaExpression n) {
    boolean isBlock = n.getBody() instanceof Block; boolean[] gives = { false };
    if (isBlock) n.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement s) { gives[0] |= s.getExpression() != null; return false; } @Override public boolean visit(LambdaExpression s) { return false; } @Override public boolean visit(AnonymousClassDeclaration s) { return false; } });
    List<ITypeBinding> in = new ArrayList<>(); above(m.getDeclaringClass(), in, m.isConstructor()); IMethodBinding own = m.getMethodDeclaration();
    for (ITypeBinding t : in) for (IMethodBinding other : t.getTypeDeclaration().getDeclaredMethods()) {
      if (other.isEqualTo(own) || !other.getName().equals(m.getName()) || other.isConstructor() != m.isConstructor() || other.isSubsignature(own) || own.isSubsignature(other) || other.getParameterTypes().length != count && !(other.isVarargs() && count >= other.getParameterTypes().length - 1)) continue;
      IMethodBinding single = Code.single(parameter(other, number)); if (single == null || single.getParameterTypes().length != n.parameters().size()) continue; if (!isBlock || gives[0] != Code.isPrimitive(single.getReturnType(), "void")) return false;
    }
    return true;
  }
  private static void above(ITypeBinding t, List<ITypeBinding> all, boolean only) { if (t == null || all.contains(t)) return; all.add(t); if (only) return; above(t.getSuperclass(), all, false); for (ITypeBinding i : t.getInterfaces()) above(i, all, false); }
  /** Whether the types of a method that the parameters of a function name come from somewhere else than the lambda. */
  private static boolean isBound(ASTNode call, IMethodBinding m, int number, List<?> arguments) {
    List<ITypeBinding> own = new ArrayList<>(List.of(m.getTypeParameters())); if (call instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty()) own.addAll(List.of(m.getDeclaringClass().getTypeDeclaration().getTypeParameters())); if (call instanceof MethodInvocation i && !i.typeArguments().isEmpty()) return true;
    ITypeBinding declared = parameter(m, number); if (declared != null && declared.isTypeVariable()) return names(m.getReturnType(), declared) && isAsked((Expression) call); IMethodBinding single = declared == null ? null : Code.single(declared); if (single == null) return own.isEmpty();
    for (ITypeBinding open : own) {
      boolean needed = false; for (ITypeBinding t : single.getParameterTypes()) needed |= names(t, open); if (!needed) continue; boolean given = false;
      for (int i = 0; i < arguments.size(); i++) if (i != number && names(parameter(m, i), open)) { Expression other = Code.bare((Expression) arguments.get(i)); given |= !(other instanceof LambdaExpression l && (l.parameters().isEmpty() || l.parameters().get(0) instanceof VariableDeclarationFragment)) && !(other instanceof MethodReference); }
      if (!given && !(names(m.isConstructor() ? m.getDeclaringClass().getTypeDeclaration() : m.getReturnType(), open) && isAsked((Expression) call))) return false;
    }
    return true;
  }
  private static boolean names(ITypeBinding t, ITypeBinding open) {
    if (t == null) return false; if (t.isCapture()) t = t.getWildcard(); if (t.isEqualTo(open)) return true; if (t.isArray()) return names(t.getElementType(), open); if (t.isWildcardType()) return names(t.getBound(), open);
    for (ITypeBinding a : t.isGenericType() ? t.getTypeParameters() : t.getTypeArguments()) if (a != t && names(a, open)) return true; return false;
  }
  /** Whether the place of a call says which type it wants. */
  private static boolean isAsked(Expression call) {
    ASTNode at = Code.outmost(call), up = at.getParent(); if (up instanceof ConditionalExpression c && c.getExpression() != at) return isAsked(c);
    if (up instanceof VariableDeclaration v) return !(v.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar()) && !Code.is(Code.declaredType(v), "java.lang.Object"); if (up instanceof Assignment || up instanceof ReturnStatement || up instanceof LambdaExpression) return true;
    List<?> arguments = arguments(up); int number = arguments.indexOf(at); if (number < 0) return false; IMethodBinding m = Code.method(up); ITypeBinding t = m == null ? null : parameter(m, number); return t != null && !t.isTypeVariable() && !Code.is(t, "java.lang.Object");
  }

  /** optional.orElseGet(() -> "a") */
  void excess(LambdaExpression n) {
    if (!r.on("ExcessiveLambdaUsage") || !(n.getBody() instanceof Expression body) || !(n.getParent() instanceof MethodInvocation || n.getParent() instanceof SuperMethodInvocation) || !arguments(n.getParent()).contains(n)) return; Expression m = (Expression) n.getParent(); IMethodBinding b = Code.method(m); if (b == null) return; String name = b.getName(); ITypeBinding in = b.getDeclaringClass(); int place = arguments(m).indexOf(n), count = arguments(m).size();
    String to = count == 1 && name.equals("orElseGet") && Code.is(in, "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble") ? "orElse" : count == 2 && place == 1 && Code.is(in, "java.util.Objects") ? name.equals("requireNonNull") ? name : name.equals("requireNonNullElseGet") ? "requireNonNullElse" : null
      : count == 2 && place == 1 && name.equals("computeIfAbsent") && Code.isA(in, "java.util.Map") && (m.getParent() instanceof ExpressionStatement || m.getParent() instanceof ForStatement || m.getParent() instanceof YieldStatement y && y.isImplicit() && y.getParent() instanceof SwitchStatement) && isFull(body) && !isInner(m) ? "putIfAbsent" : count == 2 && place == 1 && name.equals("setAll") && Code.is(in, "java.util.Arrays") ? "fill" : count == 1 && name.equals("replaceAll") && Code.isA(in, "java.util.List") ? "Collections.fill()"
      : place == count - 1 && Code.is(in, "org.junit.jupiter.api.Assertions") && (name.equals("fail") || name.startsWith("assert") && !name.startsWith("assertTimeout")) && Code.is(parameter(b, place), "java.util.function.Supplier") ? name : null;
    if (to == null || !isReady(body, n)) return; Report.Problem problem = r.add("ExcessiveLambdaUsage", n.getStartPosition(), body.getStartPosition(), "The value is there already and needs no lambda"); String title = "Use '" + to + "' method without lambda";
    if (to.endsWith(")")) { Expression of = m instanceof MethodInvocation call ? call.getExpression() : null; if (m instanceof MethodInvocation) code.swap(problem, title, m, "~java.util.Collections.fill(" + (of == null ? "this" : r.text(of)) + ", " + r.text(body) + ")", of, body); return; }
    // Nothing would be left to choose the method by: "null" is a text as well as a function.
    if (name.equals("requireNonNull") && Code.isNull(body)) return; if (!to.equals(name)) problem.fix(title, m instanceof SuperMethodInvocation up ? up.getName() : ((MethodInvocation) m).getName(), to); code.swap(problem, title, n, r.text(body), body);
  }
  /** Whether a call stands in a function or a class within a method. The original doesn't look at these, only at methods of such a class that call their own object by its name alone. */
  private static boolean isInner(Expression n) {
    ASTNode own = n; while (!(own instanceof BodyDeclaration || own instanceof LambdaExpression)) own = own.getParent(); BodyDeclaration member = Code.around(n, BodyDeclaration.class); if (n instanceof MethodInvocation m && m.getExpression() == null && member instanceof MethodDeclaration) return false;
    for (ASTNode up = own.getParent(); up != null; up = up.getParent()) if (up instanceof MethodDeclaration || up instanceof Initializer || up instanceof LambdaExpression) return true; return false;
  }
  /** Whether an expression surely is an object: "putIfAbsent()" can't put null. */
  private boolean isFull(Expression e) {
    e = Code.bare(e); if (Code.isNull(e) || e instanceof CastExpression) return false; if (Code.type(e) != null && Code.type(e).isPrimitive() || e.resolveConstantExpressionValue() != null || e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof ClassInstanceCreation || e instanceof MethodInvocation m && (Code.is(RedundancyCode.owner(m), "java.lang.String") || RedundancyCode.name(m).startsWith("empty"))) return true;
    if (e instanceof ConditionalExpression c) return isFull(c.getThenExpression()) && isFull(c.getElseExpression()); IVariableBinding v = Code.variable(e); if (v == null) return false; if (v.isEnumConstant() || r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getInitializer() != null && isFull(d.getInitializer())) return true;
    for (SimpleName use : Code.uses(Code.around(e, BodyDeclaration.class), v)) if (use.getStartPosition() < e.getStartPosition() && (use.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY || use.getLocationInParent() == QualifiedName.QUALIFIER_PROPERTY || use.getLocationInParent() == MethodInvocation.ARGUMENTS_PROPERTY && RedundancyCode.isStatic((Expression) use.getParent(), "java.util.Objects", "requireNonNull", -1)) && RedundancyCasts.isSure(use, e)) return true;
    return RedundancyCasts.known(e, (condition, holds) -> RedundancyCode.operands(condition, holds ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR).stream().anyMatch(one -> Code.bare(one) instanceof InfixExpression i && i.getOperator() == (holds ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS) && (Code.isNull(i.getRightOperand()) && v.isEqualTo(Code.variable(i.getLeftOperand())) || Code.isNull(i.getLeftOperand()) && v.isEqualTo(Code.variable(i.getRightOperand())))));
  }
  /** Whether an expression costs nothing and never changes. */
  private static boolean isReady(Expression e, LambdaExpression in) {
    e = Code.bare(e); if (e instanceof CastExpression c) return Code.isString(c) && (Code.isNull(c.getExpression()) || Code.isString(c.getExpression()) && (Code.bare(c.getExpression()) instanceof CastExpression || c.getExpression().resolveConstantExpressionValue() != null) && isReady(c.getExpression(), in)); if (e.resolveConstantExpressionValue() != null || e instanceof NullLiteral || e instanceof ThisExpression || e instanceof TypeLiteral) return true; if (e instanceof ConditionalExpression c) return isReady(c.getExpression(), in) && isReady(c.getThenExpression(), in) && isReady(c.getElseExpression(), in);
    if (e instanceof MethodInvocation m) return RedundancyCode.isStatic(m, "java.util.Collections", RedundancyCode.name(m), 0) && RedundancyCode.name(m).startsWith("empty"); IVariableBinding v = Code.variable(e); if (v == null) return false;
    for (Object p : in.parameters()) if (v.isEqualTo(((VariableDeclaration) p).resolveBinding())) return false; return !v.isField() || v.isEnumConstant() || Modifier.isFinal(v.getModifiers()) && (Modifier.isStatic(v.getModifiers()) || Code.own(e) != null);
  }
}
