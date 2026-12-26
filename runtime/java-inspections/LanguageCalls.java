import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections about calls whose arguments cannot mean what the caller expects. */
final class LanguageCalls extends ASTVisitor {
  private static final String EQUAL = "EqualsBetweenInconvertibleTypes", SUSPICIOUS = "SuspiciousMethodCalls", ARRAY = "ImplicitArrayToString", VARIED = "NullArgumentToVariableArgMethod", ALLOCATED = "ResultOfObjectAllocationIgnored";
  private static final Set<String> ALL = Set.of("containsAll", "removeAll", "retainAll"), ONE = Set.of("contains", "remove", "indexOf", "lastIndexOf"), KEY = Set.of("get", "containsKey", "getOrDefault", "remove");
  private final Report r; private final LanguagePairs pairs;
  LanguageCalls(Report report) { r = report; pairs = new LanguagePairs(report); }

  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; String name = n.getName().getIdentifier(); varied(m, n.arguments());
    if (name.equals("equals") && r.on(EQUAL)) { if (n.arguments().size() == 1) equal(n.getName(), m, n.getExpression() == null ? LanguageScope.type(LanguageScope.holder(n)) : LanguageKnown.type(n.getExpression()), (Expression) n.arguments().get(0)); else if (n.arguments().size() == 2 && Code.is(m.getDeclaringClass(), "java.util.Objects")) equal(n.getName(), LanguageKnown.type((Expression) n.arguments().get(0)), LanguageKnown.type((Expression) n.arguments().get(1))); }
    if (name.equals("isEqual") && r.on(EQUAL) && Code.is(m.getDeclaringClass(), "java.util.function.Predicate") && m.getReturnType().getTypeArguments().length == 1) equal(n.getName(), LanguageKnown.type((Expression) n.arguments().get(0)), m.getReturnType().getTypeArguments()[0]);
    if (r.on(ARRAY)) printed(n, m, name); if (r.on(SUSPICIOUS) && n.getExpression() != null && !(Code.bare(n.getExpression()) instanceof ThisExpression)) for (int i = 0; i < n.arguments().size(); i++) { Expression a = (Expression) n.arguments().get(i); if (Code.isNull(a)) continue; ITypeBinding wanted = wanted(n.getExpression().resolveTypeBinding(), m, i); if (wanted != null) contained(a, wanted, n.getExpression().resolveTypeBinding(), m, ALL.contains(name) ? List.of(items(a.resolveTypeBinding(), r)) : Code.bare(a) instanceof SwitchExpression s ? List.of(s.resolveTypeBinding()) : LanguageKnown.types(a), Code.bare(a)); }
    return true;
  }
  @Override public boolean visit(SuperMethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; varied(m, n.arguments()); if (m.getName().equals("equals") && n.arguments().size() == 1 && r.on(EQUAL)) equal(n.getName(), m, LanguageScope.type(LanguageScope.holder(n)).getSuperclass(), (Expression) n.arguments().get(0)); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { varied(n.resolveConstructorBinding(), n.arguments()); return true; }
  @Override public boolean visit(ConstructorInvocation n) { varied(n.resolveConstructorBinding(), n.arguments()); return true; }
  @Override public boolean visit(EnumConstantDeclaration n) { varied(n.resolveConstructorBinding(), n.arguments()); return true; }

  // ---- equals
  private void equal(SimpleName name, IMethodBinding m, ITypeBinding a, Expression b) { if (!Modifier.isStatic(m.getModifiers()) && Code.is(m.getParameterTypes()[0], "java.lang.Object")) equal(name, a, LanguageKnown.type(b)); }
  private void equal(SimpleName name, ITypeBinding a, ITypeBinding b) { told(pairs.clash(a, b), name.getStartPosition(), Code.end(name), a, b); }
  private void told(int clash, int start, int end, ITypeBinding a, ITypeBinding b) {
    if (clash == LanguagePairs.NEVER) r.add(EQUAL, start, end, "'" + a.getName() + "' and '" + b.getName() + "' have nothing in common: the two are never equal"); else if (clash == LanguagePairs.NO_CLASS && r.on("EqualsBetweenInconvertibleTypes.WARN_IF_NO_MUTUAL_SUBCLASS_FOUND")) r.add(EQUAL, start, end, "There is no class that is both '" + a.getName() + "' and '" + b.getName() + "'");
  }
  private static boolean isType(Expression e) { return e instanceof Name n && n.resolveBinding() instanceof ITypeBinding; }
  @Override public boolean visit(ExpressionMethodReference n) { refer(n, n.getName(), isType(n.getExpression()) ? null : n.getExpression(), isType(n.getExpression())); return true; }
  @Override public boolean visit(TypeMethodReference n) { refer(n, n.getName(), null, true); return true; }
  @Override public boolean visit(SuperMethodReference n) { refer(n, n.getName(), null, false); return true; }
  /** The same for a method that is only named: the function it stands for says what it gets. */
  private void refer(MethodReference n, SimpleName name, Expression of, boolean type) {
    IMethodBinding m = n.resolveMethodBinding(), function = Code.single(n.resolveTypeBinding()); if (m == null || function == null) return; ITypeBinding[] given = function.getParameterTypes();
    if (name.getIdentifier().equals("equals") && r.on(EQUAL)) { if (type && given.length == 2 && (Code.is(m.getDeclaringClass(), "java.util.Objects") || !Modifier.isStatic(m.getModifiers()))) equal(name, given[0], given[1]); else if (!type && given.length == 1 && !Modifier.isStatic(m.getModifiers())) equal(name, of == null ? LanguageScope.type(LanguageScope.holder(n)) : of.resolveTypeBinding(), given[0]); }
    if (of == null || given.length != 1 || Code.bare(of) instanceof ThisExpression || !r.on(SUSPICIOUS)) return; ITypeBinding wanted = wanted(of.resolveTypeBinding(), m, 0); if (wanted != null) contained(name, wanted, of.resolveTypeBinding(), m, List.of(ALL.contains(name.getIdentifier()) ? items(given[0], r) : given[0]), null);
  }
  @Override public boolean visit(InfixExpression n) {
    InfixExpression.Operator o = n.getOperator();
    if (o == InfixExpression.Operator.PLUS && r.on(ARRAY)) { if (Code.isString(n)) { array(n.getLeftOperand()); array(n.getRightOperand()); for (Object more : n.extendedOperands()) array((Expression) more); } return true; }
    if (o != InfixExpression.Operator.EQUALS && o != InfixExpression.Operator.NOT_EQUALS || !r.on(EQUAL)) return true; ITypeBinding a = n.getLeftOperand().resolveTypeBinding(), b = n.getRightOperand().resolveTypeBinding(); if (a == null || b == null || a.isPrimitive() || b.isPrimitive() || a.isNullType() || b.isNullType()) return true;
    int clash = pairs.clash(a, b); if (clash == LanguagePairs.NONE || LanguagePairs.isApart(a, b)) return true; int at = new LanguageText(r).find(o.toString(), Code.end(n.getLeftOperand()), n.getRightOperand().getStartPosition()); if (at >= 0) told(clash, at, at + 2, a, b); return true;
  }

  // ---- collections and maps
  /** What a collection or map holds where one of its methods takes any object; null for other methods. */
  static ITypeBinding wanted(ITypeBinding in, IMethodBinding m, int at) {
    if (in == null || at >= m.getMethodDeclaration().getParameterTypes().length || Modifier.isStatic(m.getModifiers())) return null; String name = m.getName(); ITypeBinding taken = m.getMethodDeclaration().getParameterTypes()[at]; int count = m.getParameterTypes().length;
    ITypeBinding[] of = LanguagePairs.arguments(in, "java.util.Collection"); if (of.length == 1) return count == 1 && (ONE.contains(name) && Code.is(taken, "java.lang.Object") || ALL.contains(name) && Code.is(taken, "java.util.Collection")) ? of[0] : null;
    of = LanguagePairs.arguments(in, "java.util.Map"); if (of.length != 2 || !Code.is(taken, "java.lang.Object")) return null; if (KEY.contains(name) && at == 0) return of[0]; return name.equals("containsValue") || name.equals("remove") && at == 1 || name.equals("contains") && Code.is(m.getDeclaringClass(), "java.util.concurrent.ConcurrentHashMap") ? of[1] : null;
  }
  static boolean isMany(String method) { return ALL.contains(method); }
  static ITypeBinding items(ITypeBinding t, Report r) { ITypeBinding[] of = LanguagePairs.arguments(t, "java.util.Collection"); ITypeBinding object = r.unit.getAST().resolveWellKnownType("java.lang.Object"); if (of.length != 1) return object; ITypeBinding up = LanguagePairs.upper(of[0]); return of[0].isTypeVariable() && !of[0].isCapture() ? of[0] : up == null ? object : up; }
  /** Whether a method only hands on its own parameter to a method of the same name. */
  private static boolean isPassed(Expression e, IMethodBinding m) { IVariableBinding v = e == null ? null : Code.variable(e); return v != null && v.isParameter() && v.getDeclaringMethod() != null && v.getDeclaringMethod().getName().equals(m.getName()); }
  /** Whether the type arguments of a value are its own, not those of the variable or method it came through. */
  private static boolean isMade(Expression e) { return e instanceof ClassInstanceCreation || e instanceof MethodInvocation m && m.resolveMethodBinding() != null && Modifier.isStatic(m.resolveMethodBinding().getModifiers()) && Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.util.Optional"); }
  private void contained(ASTNode place, ITypeBinding wanted, ITypeBinding in, IMethodBinding m, List<ITypeBinding> given, Expression value) {
    if (given.isEmpty() || given.stream().anyMatch(one -> one == null || pairs.fits(one, wanted, isMade(value)))) return; ITypeBinding own = pairs.boxed(value == null || value.resolveTypeBinding() == null || ALL.contains(m.getName()) ? given.get(0) : value.resolveTypeBinding()); boolean wide = own.isCastCompatible(wanted); if (wide && (!r.on("SuspiciousMethodCalls.REPORT_CONVERTIBLE_METHOD_CALLS") || isPassed(value, m))) return;
    r.add(SUSPICIOUS, place, "'" + in.getName() + "' holds '" + wanted.getName() + "', and '" + m.getName() + "()' gets '" + own.getName() + "'" + (wide ? ", which need not be one" : ", which never is one"));
  }

  // ---- arrays as text
  private void array(Expression e) { Expression own = Code.bare(e); ITypeBinding t = own.resolveTypeBinding(); if (t != null && t.isArray() && isPlain(own)) shown(own, own.getStartPosition(), Code.end(own), own, t); }
  private static boolean isPlain(Expression e) { return !(e instanceof ConditionalExpression || e instanceof SwitchExpression || e instanceof Assignment || e instanceof CastExpression || e instanceof ParenthesizedExpression); }
  /** An argument: of a condition, each of the two values that is an array. */
  private void given(Expression e) { if (Code.bare(e) instanceof ConditionalExpression c) { given(c.getThenExpression()); given(c.getElseExpression()); } else array(e); }
  private void shown(Expression place, int start, int end, Expression value, ITypeBinding t) {
    String method = t.getComponentType() != null && t.getComponentType().isArray() ? "deepToString" : "toString"; r.add(ARRAY, start, end, "The text of an array says its type and address, not what is in it").fix("Wrap with 'java.util.Arrays." + method + "()' expression", place, "~java.util.Arrays." + method + "(" + r.text(value) + ")");
  }
  private void printed(MethodInvocation n, IMethodBinding m, String name) {
    ITypeBinding in = m.getDeclaringClass(); int count = n.arguments().size();
    if (count == 0) { if (name.equals("toString") && n.getExpression() != null && n.getExpression().resolveTypeBinding() instanceof ITypeBinding t && t.isArray()) shown(n, n.getName().getStartPosition(), Code.end(n.getName()), n.getExpression(), t); return; }
    if (m.getParameterTypes().length == 0) return; Expression first = (Expression) n.arguments().get(0); ITypeBinding of = first.resolveTypeBinding(), taken = m.getParameterTypes()[0]; boolean print = Code.is(in, "java.io.PrintStream", "java.io.PrintWriter"), text = Code.is(in, "java.lang.String");
    if (count == 1 && of != null && Code.is(taken, "java.lang.Object")) { if (print && (name.equals("print") || name.equals("println")) || name.equals("append") && Code.is(in, "java.lang.StringBuilder", "java.lang.StringBuffer", "java.lang.AbstractStringBuilder")) given(first); else if (text && name.equals("valueOf")) if (of.isArray() && isPlain(first)) shown(n, first.getStartPosition(), Code.end(first), first, of); else given(first); }
    if (!(print && (name.equals("printf") || name.equals("format")) || text && name.equals("format")) || !m.isVarargs()) return; int from = m.getParameterTypes().length - 1; if (count - from > 1) for (int i = from; i < count; i++) given((Expression) n.arguments().get(i));
  }

  // ---- "..." parameters
  private void varied(IMethodBinding m, List<?> arguments) {
    if (m == null || !m.isVarargs() || !r.on(VARIED) || arguments.size() != m.getParameterTypes().length) return; Expression last = (Expression) arguments.get(arguments.size() - 1); ITypeBinding given = last.resolveTypeBinding(), array = m.getMethodDeclaration().getParameterTypes()[arguments.size() - 1]; if (given == null || !array.isArray()) return; ITypeBinding one = array.getComponentType();
    if (!given.isNullType() && (!given.isArray() || Code.bare(last) instanceof ConditionalExpression || one.isTypeVariable() || one.isPrimitive() || given.getErasure().isEqualTo(array.getErasure()) || given.getComponentType().isPrimitive() || !given.getErasure().isAssignmentCompatible(one.getErasure()))) return;
    String name = one.isTypeVariable() ? one.getErasure().getName() : one.getName(), value = Code.bare(last) instanceof ConditionalExpression ? "(" + r.text(Code.bare(last)) + ")" : r.text(Code.bare(last)); Report.Problem p = r.add(VARIED, last, given.isNullType() ? "It is not clear whether 'null' is the array or its only element" : "It is not clear whether the array is the list of arguments or one of them");
    p.fix("Add type cast", last, "(" + name + ") " + value).other().fix("Add type cast", last, "(" + name + "[]) " + value);
  }

  // ---- objects that nobody keeps
  private boolean isIgnored(ITypeBinding t) { String[] all = r.value("ResultOfObjectAllocationIgnored.ignoredClasses", "").split(","); for (String one : all) if (!one.isBlank() && Code.isA(t, one.strip())) return true; return false; }
  private static boolean isDropped(Expression e) { ASTNode up = Code.above(e); return up instanceof ExpressionStatement || Common.isArm(up) || up instanceof ForStatement f && f.getExpression() != Code.outmost(e) || up instanceof LambdaExpression l && Code.single(l.resolveTypeBinding()) instanceof IMethodBinding m && Code.isPrimitive(m.getReturnType(), "void"); }
  @Override public boolean visit(ClassInstanceCreation n) { varied(n.resolveConstructorBinding(), n.arguments()); if (r.on(ALLOCATED) && isDropped(n) && !isIgnored(n.getType().resolveBinding())) r.add(ALLOCATED, n.getType(), "Nobody keeps the new '" + r.text(n.getType()) + "'"); return true; }
  @Override public boolean visit(CreationReference n) { IMethodBinding m = Code.single(n.resolveTypeBinding()); if (r.on(ALLOCATED) && m != null && !n.getType().isParameterizedType() && Code.isPrimitive(m.getReturnType(), "void") && !isIgnored(n.getType().resolveBinding())) r.add(ALLOCATED, n, "Nobody keeps the new '" + r.text(n.getType()) + "'"); return true; }
}
