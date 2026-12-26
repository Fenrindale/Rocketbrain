import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Methods that others call with a promise in mind: comparators and the handlers of a Proxy; and what is made of the result of a comparison. */
final class UseCompare extends ASTVisitor {
  private final Report r;
  UseCompare(Report report) { r = report; }

  @SuppressWarnings("unchecked") private static List<VariableDeclaration> parameters(List<?> all) { return (List<VariableDeclaration>) all; }
  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding m = n.resolveBinding(); if (m == null || n.getBody() == null || n.isConstructor() || Modifier.isStatic(n.getModifiers())) return true; ITypeBinding in = m.getDeclaringClass(); int size = n.parameters().size(); String name = m.getName();
    if (size == 2 && name.equals("compare") && Code.isA(in, "java.util.Comparator") || size == 1 && name.equals("compareTo") && Code.isA(in, "java.lang.Comparable")) comparator(n.getBody(), parameters(n.parameters()), name, n.getName().getStartPosition(), Code.end(n.getName()));
    if (size == 3 && name.equals("invoke") && Code.isA(in, "java.lang.reflect.InvocationHandler") && Code.is(m.getParameterTypes()[1], "java.lang.reflect.Method")) handler(n.getBody(), parameters(n.parameters()).get(1)); return true;
  }
  @Override public boolean visit(LambdaExpression n) {
    ITypeBinding t = n.resolveTypeBinding(); if (t != null && t.isIntersectionType()) for (ITypeBinding one : t.getTypeBounds()) if (one.getFunctionalInterfaceMethod() != null) t = one;
    if (Code.is(t, "java.util.Comparator") && n.parameters().size() == 2 && !isOpen(n)) { VariableDeclaration last = parameters(n.parameters()).get(1); comparator(n.getBody(), parameters(n.parameters()), "compare", n.getStartPosition(), r.text.indexOf(')', Code.end(last)) + 1); }
    if (Code.is(t, "java.lang.reflect.InvocationHandler") && n.parameters().size() == 3) handler(n.getBody(), parameters(n.parameters()).get(1)); return true;
  }

  /** A method that a reference makes a handler. */
  @Override public void endVisit(CompilationUnit n) {
    if (r.on("SuspiciousInvocationHandlerImplementation")) n.accept(new ASTVisitor() {
      @Override public void postVisit(ASTNode one) { if (one instanceof MethodReference m && Code.is(m.resolveTypeBinding(), "java.lang.reflect.InvocationHandler") && m.resolveMethodBinding() != null && n.findDeclaringNode(m.resolveMethodBinding().getMethodDeclaration()) instanceof MethodDeclaration d && d.getBody() != null && d.parameters().size() == 3 && Code.is(d.resolveBinding().getParameterTypes()[1], "java.lang.reflect.Method")) handler(d.getBody(), parameters(d.parameters()).get(1)); }
    });
  }

  /** A lambda with written types that goes to a "Comparator<? super T>" whose T the call has to find out first: its type is not certain, so nothing is said about it. */
  private static boolean isOpen(LambdaExpression n) {
    if (!(n.parameters().get(0) instanceof SingleVariableDeclaration d) || d.getType().isVar()) return false; ASTNode e = Code.outmost(n); IMethodBinding m = e.getParent() instanceof MethodInvocation c ? Code.method(c) : e.getParent() instanceof ClassInstanceCreation c ? c.resolveConstructorBinding() : null; if (m == null) return false;
    int at = UseCode.arguments(e.getParent()).indexOf(e); ITypeBinding[] all = m.getMethodDeclaration().getParameterTypes(); if (at < 0 || at >= all.length || all[at].getTypeArguments().length != 1) return false; ITypeBinding wanted = all[at].getTypeArguments()[0]; return wanted.isWildcardType() && wanted.getBound() != null && wanted.getBound().isTypeVariable();
  }

  // ---- comparators
  private void comparator(ASTNode body, List<VariableDeclaration> given, String name, int from, int to) {
    String id = "ComparatorMethodParameterNotUsed"; if (!r.on(id)) return; Map<IVariableBinding, UseRun.Value> any = new HashMap<>(), same = new HashMap<>(); int number = given.size() == 1 ? 1 : 0;
    for (VariableDeclaration d : given) { IVariableBinding v = d.resolveBinding(); if (v == null) return; UseRun.Value one = UseRun.ofType(v.getType()); any.put(v, one.named(number == 0 ? "first" : "second")); same.put(v, one.named(given.size() == 1 ? "this" : "first")); number++; }
    UseRun free = new UseRun(Map.of()); boolean ran = free.run(body, any); List<Expression> all = UseCode.returns(body); if (all.isEmpty() || isZero(body)) return; all.forEach(this::lowest);
    for (VariableDeclaration one : given) if (Code.uses(body, one.resolveBinding()).isEmpty()) r.add(id, one.getName(), "'" + name + "()' never looks at '" + one.getName().getIdentifier() + "'"); if (!ran) return;
    boolean below = false, above = false; for (UseRun.Returned one : free.returned.values()) for (UseRun.Value v : one.parts().values()) { below |= v.low() < 0; above |= v.high() > 0; }
    String sided = above == below ? null : above ? "The result is never below 0: no element comes before another" : "The result is never above 0: no element comes after another", message = "An element compared with itself doesn't give 0";
    UseRun equal = new UseRun(Map.of()); boolean wrong = equal.run(body, same) && !equal.returned.isEmpty() && equal.returned.values().stream().noneMatch(one -> one.parts().values().stream().anyMatch(UseRun.Value::canBeZero)), several = wrong && equal.returned.size() > 1;
    if (free.returned.size() < all.size()) sided = null; // One place shows one problem, so both facts stand in it.
    if (sided != null || several) r.add(id, from, to, sided == null ? message : several ? sided + ". " + message : sided); if (!wrong || several) return;
    UseRun.Returned only = equal.returned.values().iterator().next(); r.add(id, only.parts().size() == 1 ? only.parts().keySet().iterator().next() : only.whole(), message);
  }

  /** A body that is nothing but 0: all elements are equal on purpose. */
  private static boolean isZero(ASTNode body) { ASTNode only = body instanceof Block b && b.statements().size() == 1 && b.statements().get(0) instanceof ReturnStatement one ? one.getExpression() : body; return only instanceof Expression e && Code.whole(e) instanceof Long n && n == 0; }
  /** The lowest number has no opposite: whoever turns the result around gets it back unchanged. */
  private void lowest(Expression e) {
    e = Code.bare(e); if (e instanceof ConditionalExpression c) { lowest(c.getThenExpression()); lowest(c.getElseExpression()); } else if (e instanceof SwitchExpression w) UseCode.results(w).forEach(this::lowest);
    else if (e.resolveConstantExpressionValue() instanceof Integer i && i == Integer.MIN_VALUE) r.add("ComparatorMethodParameterNotUsed", e, "'Integer.MIN_VALUE' stays below 0 when a caller changes the sign of the result").more();
  }

  // ---- the result of a comparison
  @Override public boolean visit(InfixExpression n) {
    String sign = n.getOperator().toString(); if (n.hasExtendedOperands() || n.getParent() instanceof InfixExpression up && up.getOperator() == n.getOperator() && up.getLeftOperand() == n || !"== != < <= > >=".contains(sign) || !r.on("ComparatorResultComparison")) return true; Long right = constant(n.getRightOperand()), left = constant(n.getLeftOperand()); if ((left == null) == (right == null)) return true;
    boolean turned = left != null; long c = turned ? left : right; Expression result = turned ? n.getRightOperand() : n.getLeftOperand(); if (!isComparison(Code.bare(result))) return true; if (turned) sign = switch (sign) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> sign; };
    // "> -1", ">= 1", "< 1" and "<= -1" say the same as a comparison with 0.
    int at = switch (sign) { case ">" -> c == 0 || c == -1 ? 9 : c > 0 ? 1 : 0; case ">=" -> c == 0 || c == 1 ? 9 : c > 0 ? 1 : 0; case "<" -> c == 0 || c == 1 ? 9 : c < 0 ? -1 : 0; case "<=" -> c == 0 || c == -1 ? 9 : c < 0 ? -1 : 0; case "==" -> c == 0 ? 9 : c > 0 ? 1 : -1; default -> c == 0 ? 9 : 0; }; if (at == 9) return true;
    int from = Code.end(n.getLeftOperand()); String own = n.getOperator().toString(); from = operator(from, n.getRightOperand().getStartPosition(), own); if (from < 0) return true; Report.Problem p = r.add("ComparatorResultComparison", from, from + own.length(), "A comparison gives any number below or above 0, not certain ones"); if (at == 0) return true;
    String better = turned ? at > 0 ? "0 <" : "0 >" : at > 0 ? "> 0" : "< 0"; UseCode.fix(r, p, "Replace with '" + better + "'", n, turned ? better + " " + r.text(result) : r.text(result) + " " + better, result); return true;
  }
  /** Where an operator stands between two operands, past the comments there. */
  private int operator(int from, int to, String sign) { for (int at = from; at < to; at++) { if (r.text.startsWith("//", at)) { at = r.text.indexOf('\n', at); if (at < 0) return -1; } else if (r.text.startsWith("/*", at)) at = r.text.indexOf("*/", at) + 1; else if (r.text.startsWith(sign, at)) return at; } return -1; }
  private static Long constant(Expression e) { Object c = e.resolveConstantExpressionValue(); return c instanceof Integer i ? i.longValue() : null; }
  private boolean isComparison(Expression e) {
    if (e instanceof SimpleName) { IVariableBinding v = Code.variable(e); Expression given = UseCode.isLocal(v) && UseCode.declaration(r, v) instanceof VariableDeclaration d ? Code.bare(d.getInitializer()) : null; return given instanceof MethodInvocation && isComparison(given) && UseCode.isStillFirst(e, v); } IMethodBinding b = e instanceof MethodInvocation || e instanceof SuperMethodInvocation ? Code.method(e) : null; if (b == null || Modifier.isStatic(b.getModifiers())) return false;
    return b.getName().equals("compareTo") && b.getParameterTypes().length == 1 && Code.isA(b.getDeclaringClass(), "java.lang.Comparable") || b.getName().equals("compare") && b.getParameterTypes().length == 2 && Code.isA(b.getDeclaringClass(), "java.util.Comparator");
  }

  // ---- InvocationHandler
  private void handler(ASTNode body, VariableDeclaration method) {
    String id = "SuspiciousInvocationHandlerImplementation"; IVariableBinding v = method.resolveBinding(); if (v == null || !r.on(id) || UseCode.returns(body).isEmpty()) return;
    if (Code.uses(body, v).isEmpty()) { r.add(id, method.getName(), "'" + method.getName().getIdentifier() + "' is never used: 'toString()', 'hashCode()' and 'equals()' of the proxy come here too"); return; } Map<Expression, String> wrong = new LinkedHashMap<>();
    for (String[] own : new String[][] { { "toString", "String" }, { "hashCode", "Integer" }, { "equals", "Boolean" } }) {
      String of = "class java.lang.Object"; UseRun run = new UseRun(Map.of("method.getName", new UseRun.Value(1, 1, true, "\"" + own[0], own[0], null), "method.getDeclaringClass", new UseRun.Value(1, 1, true, of, of, null))); if (!run.run(body, Map.of(v, UseRun.ANY.named("method")))) return; Map<Expression, String> here = new LinkedHashMap<>(); java.util.Set<String> all = new java.util.HashSet<>(); boolean right = false;
      for (UseRun.Returned one : run.returned.values()) for (Map.Entry<Expression, UseRun.Value> part : one.parts().entrySet()) { java.util.Set<String> types = part.getValue().types(); right |= types == null || types.contains(own[1]); if (types != null) all.addAll(types); here.put(part.getKey(), types != null && types.equals(java.util.Set.of("null")) ? "'" + own[0] + "()' of the proxy would give null here" : "'" + own[0] + "()' of the proxy has to give a '" + own[1] + "'"); }
      if (!right && !isShared(all, own[1])) here.forEach(wrong::putIfAbsent);
    }
    wrong.forEach((e, message) -> r.add(id, e, message));
  }
  /** Whether values of several types only have in common what the wanted type has too: such a handler looks at the type the method returns. */
  private boolean isShared(java.util.Set<String> types, String wanted) {
    types.remove("null"); if (types.size() < 2) return false; java.util.Set<String> shared = null; for (String one : types) { ITypeBinding t = r.unit.getAST().resolveWellKnownType("java.lang." + one); if (t == null) return true; java.util.Set<String> above = above(t); if (shared == null) shared = above; else shared.retainAll(above); }
    ITypeBinding own = r.unit.getAST().resolveWellKnownType("java.lang." + wanted); return own == null || above(own).containsAll(shared);
  }
  private static java.util.Set<String> above(ITypeBinding t) { java.util.Set<String> all = new java.util.HashSet<>(); for (ITypeBinding up = t; up != null; up = up.getSuperclass()) { all.add(Code.name(up)); for (ITypeBinding one : up.getInterfaces()) all.addAll(above(one)); } return all; }
}
