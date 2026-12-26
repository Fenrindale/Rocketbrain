import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Questions about null that nobody has to ask: something else answers them, or the answer is plain to see. */
final class ValueNulls {
  private final Report r; private final ValueKnown known; private final FlowCode code; private final ValueFixes fixes;
  ValueNulls(Report r, ValueKnown known) { this.r = r; this.known = known; code = new FlowCode(r); fixes = new ValueFixes(r); }

  // ---- x != null && "a".equals(x)
  void chain(InfixExpression chain) {
    boolean isAnd = chain.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; if (!isAnd && chain.getOperator() != InfixExpression.Operator.CONDITIONAL_OR || !r.on("PointlessNullCheck") || chain.getParent() instanceof InfixExpression up && up.getOperator() == chain.getOperator()) return;
    List<Expression> all = FlowCode.operands(chain); for (int i = 0; i + 1 < all.size(); i++) {
      Expression x = asked(all.get(i), isAnd); if (x == null) continue; int k = i + 1; while (k < all.size() && !names(all.get(k), x)) k++; if (k == all.size()) continue; String call = refusing(all.get(k), x, isAnd); if (call == null) continue; Expression test = Code.bare(all.get(i));
      Report.Problem p = r.add("PointlessNullCheck", test, "'" + call + "()' already gives false for null, so nothing has to ask before"); String title = "Remove unnecessary '" + r.text(test) + "' condition"; int from = all.get(i).getStartPosition(), to = all.get(i + 1).getStartPosition(), at = FlowCode.holder(chain).getStartPosition(); String kept = code.ahead(at, from, to); if (!kept.isEmpty()) p.fix(title, at, at, kept); p.fix(title, from, to, ""); return;
    }
  }
  /** The name that "x != null" asks about. */
  private static Expression asked(Expression e, boolean isAnd) {
    if (!(Code.bare(e) instanceof InfixExpression i) || i.hasExtendedOperands() || i.getOperator() != (isAnd ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS)) return null; Expression a = Code.bare(i.getLeftOperand()), b = Code.bare(i.getRightOperand()), x = a instanceof NullLiteral ? b : b instanceof NullLiteral ? a : null; return x != null && Code.variable(x) != null ? x : null;
  }
  private static boolean names(ASTNode in, Expression x) { boolean[] found = { false }; in.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { found[0] |= n instanceof Expression e && !(n instanceof ParenthesizedExpression) && !(n instanceof SimpleName s && s.getLocationInParent() == QualifiedName.NAME_PROPERTY) && ValueSame.same(e, x); return !found[0]; } }); return found[0]; }
  /** The call that says no when it gets null: also the first one of "(a.equals(x) || b.equals(x))". */
  private String refusing(Expression e, Expression x, boolean isPlain) {
    e = Code.bare(e); if (!isPlain) { return Common.isNot(e) ? refusing(((PrefixExpression) e).getOperand(), x, true) : null; }
    if (e instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) { String first = null; for (Expression one : FlowCode.operands(i)) { String c = refusing(one, x, true); if (c == null) return null; if (first == null) first = c; } return first; }
    Expression on = e instanceof MethodInvocation c ? c.getExpression() : null; List<?> given = e instanceof MethodInvocation c ? c.arguments() : e instanceof SuperMethodInvocation c ? c.arguments() : List.of(); IMethodBinding m = Code.method(e); if (m == null || given.isEmpty() || on != null && (names(on, x) || isBusy(on) || Code.variable(x) instanceof IVariableBinding v && !Code.uses(on, v).isEmpty())) return null; int at = -1; for (int i = 0; i < given.size(); i++) { Expression a = (Expression) given.get(i); if (!(a instanceof ParenthesizedExpression) && ValueSame.same(a, x)) { if (at >= 0) return null; at = i; } else if (names(a, x)) return null; }
    int wanted = at; return at >= 0 && !(m.isVarargs() && at >= m.getParameterTypes().length - 1) && Code.isPrimitive(m.getReturnType(), "boolean") && known.rules(m).stream().anyMatch(rule -> rule.parameter() == wanted && rule.when() == ValueKnown.Test.NULL && rule.then() == ValueKnown.Result.FALSE && rule.isAlone()) ? m.getName() : null;
  }

  /** A call of the JDK that may do more than to look. */
  private static boolean isBusy(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { IMethodBinding m = Code.method(n); found[0] |= m == null || Code.name(m.getDeclaringClass()).startsWith("java.") && !ValueLibrary.isLook(m); return !found[0]; } }); return found[0]; }

  // ---- Objects.requireNonNull("a")
  /** Methods of libraries that ask one argument for null: its number, -1 for the last one. */
  private static final Map<String, Integer> CHECKS = Map.of("java.util.Objects", 0, "com.google.common.base.Preconditions", 0, "org.apache.commons.lang3.Validate", 0, "org.springframework.util.Assert", 0, "org.testng.Assert", 0, "org.junit.jupiter.api.Assertions", 0, "org.testng.AssertJUnit", -1, "org.junit.Assert", -1, "junit.framework.Assert", -1, "junit.framework.TestCase", -1);
  private static final Set<String> NAMES = Set.of("requireNonNull", "requireNonNullElse", "requireNonNullElseGet", "checkNotNull", "notNull", "assertNotNull", "assertNull");
  static int asks(IMethodBinding m, ValueKnown known) { if (m == null) return -1; int own = Modifier.isStatic(m.getModifiers()) ? asks(Code.name(m.getDeclaringClass()), m.getName(), m.getParameterTypes().length) : -1; return own < 0 ? known.source(m).asks : own; }
  /** The same for a class whose name is all that is known. */
  static int asks(String type, String name, int count) { if (!NAMES.contains(name)) return -1; for (Map.Entry<String, Integer> one : CHECKS.entrySet()) if (one.getKey().equals(type) || type.indexOf('.') < 0 && one.getKey().endsWith("." + type)) return one.getValue() < 0 ? count - 1 : one.getValue(); return -1; }
  void call(MethodInvocation c) {
    if (c.arguments().isEmpty() || !r.on("ObviousNullCheck")) return; IMethodBinding m = Code.method(c); int at = asks(m, known); if (at < 0 || at >= c.arguments().size() || m.isVarargs() && at == m.getParameterTypes().length - 1) return; if (m.getParameterTypes().length > 1 && m.getName().equals("requireNonNull") && Code.is(m.getParameterTypes()[1], "java.util.function.Supplier")) return; Expression a = (Expression) c.arguments().get(at), e = Code.bare(a); String why = why(e); if (why == null) return;
    if (m.getName().equals("assertNull") && CHECKS.containsKey(Code.name(m.getDeclaringClass()))) { r.add("ObviousNullCheck", e, "This check always fails: " + why); return; } Report.Problem p = r.add("ObviousNullCheck", e, "Nobody has to check this for null: " + why); if (!others(c, a)) return; String title = "Remove redundant null-check"; Expression whole = (Expression) Code.outmost(c);
    boolean isCalm = isCalm(e); if (!isCalm && e instanceof ArrayCreation) return;
    if (whole.getParent() instanceof ExpressionStatement s) fixes.gone(p, title, s, (code.ahead(s, e) + (isCalm ? "" : r.text(e) + ";")).stripTrailing()); else if (!isLost(whole)) code.swap(p, title, c, FlowCode.wrapped(c, FlowCode.rank(e), r.text(e)), e);
  }
  private static boolean others(MethodInvocation c, Expression a) { return c.arguments().stream().allMatch(o -> o == a || o instanceof LambdaExpression || Code.isEffectFree((Expression) o)); }
  /** Whether nobody misses a value that is not made. */
  private boolean isCalm(Expression e) {
    if (e instanceof ArrayCreation a) return a.dimensions().stream().allMatch(o -> Code.isEffectFree((Expression) o)) && (a.getInitializer() == null || a.getInitializer().expressions().stream().allMatch(o -> Code.isEffectFree((Expression) o)));
    return Code.isEffectFree(e) || e instanceof ClassInstanceCreation c && c.arguments().stream().allMatch(o -> Code.isEffectFree((Expression) o)) && (c.getAnonymousClassDeclaration() != null ? c.getAnonymousClassDeclaration().bodyDeclarations().isEmpty() : c.resolveConstructorBinding() != null && known.isPure(c.resolveConstructorBinding()));
  }
  /** "() -> check("a")" for a Runnable: a value alone is no statement. */
  private static boolean isLost(Expression e) { return e.getParent() instanceof LambdaExpression l && l.getBody() == e && (l.resolveMethodBinding() == null || Code.isPrimitive(l.resolveMethodBinding().getReturnType(), "void")); }
  /** Why everybody can see that there is something. */
  private static String why(Expression e) {
    if (e instanceof StringLiteral || e instanceof TextBlock || e instanceof NumberLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral) return "it is a literal"; if (e instanceof ClassInstanceCreation || e instanceof ArrayCreation) return "it is new"; if (e instanceof ThisExpression) return "'this' is always there";
    if (e instanceof InfixExpression && Code.isString(e)) return "a joined string is always there"; return Code.type(e) != null && Code.type(e).isPrimitive() && !Code.isPrimitive(Code.type(e), "void") ? "a value of the type '" + Code.type(e).getName() + "' cannot be null" : null;
  }
}
