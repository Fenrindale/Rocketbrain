import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** What the code around a place says about null. */
final class StatementNulls {
  private StatementNulls() {}

  /** Whether an expression surely isn't null where it stands. */
  static boolean isFull(Expression e) {
    e = Code.bare(e); ITypeBinding type = Code.type(e); if (type == null) return false; if (type.isPrimitive() || e instanceof ThisExpression || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof InfixExpression || e.resolveConstantExpressionValue() != null) return true; if (e instanceof ConditionalExpression c) return isFull(c.getThenExpression()) && isFull(c.getElseExpression());
    IMethodBinding m = Code.method(e); if (m != null) return Code.is(m.getDeclaringClass(), "java.lang.String", "java.lang.StringBuilder") || m.getName().equals("valueOf") && m.getDeclaringClass().isEnum() || Code.calls(e, "java.util.Objects", "requireNonNull"); IVariableBinding v = Code.own(e); if (v == null || v.isField()) return false; if (v.isEnumConstant()) return true;
    for (ASTNode at = e; at != null && !(at instanceof BodyDeclaration) && !(at instanceof LambdaExpression); at = at.getParent()) {
      if (at.getParent() instanceof IfStatement i && at != i.getExpression() && (at == i.getThenStatement() ? says(i.getExpression(), v, Operator.NOT_EQUALS, Operator.CONDITIONAL_AND) : says(i.getExpression(), v, Operator.EQUALS, Operator.CONDITIONAL_OR))) return isKept(at, v);
      if (at.getParent() instanceof SwitchStatement w && at != w.getExpression() && StatementText.is(v, Code.own(w.getExpression())) && w.statements().stream().noneMatch(s -> s instanceof SwitchCase c && c.expressions().stream().anyMatch(label -> label instanceof NullLiteral))) return isKept(w, v);
      if (at instanceof Statement s) for (Statement before = Code.before(s); before != null; before = Code.before(before)) { Boolean full = after(before, v); if (full != null) return full && isKept(at, v); } if (Code.isLoop(at) && !isKept(at, v)) return false;
    }
    return false;
  }
  /** Whether nothing in a statement sets the variable. */
  private static boolean isKept(ASTNode in, IVariableBinding v) { return Code.uses(in, v).stream().noneMatch(Code::isSet); }
  /** Whether a condition asks a variable for null, alone or together with others. */
  private static boolean says(Expression e, IVariableBinding v, Operator sign, Operator with) {
    // Null is of no type.
    e = Code.bare(e); boolean is = sign == Operator.NOT_EQUALS; if (!is && e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return says(p.getOperand(), v, Operator.NOT_EQUALS, Operator.CONDITIONAL_AND); if (is && (e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression)) return StatementText.is(v, Code.own(e instanceof InstanceofExpression x ? x.getLeftOperand() : ((PatternInstanceofExpression) e).getLeftOperand()));
    if (!(e instanceof InfixExpression i)) return false; if (i.getOperator() == with) { for (Expression part : Common.operands(i)) if (says(part, v, sign, with)) return true; return false; }
    return i.getOperator() == sign && (Code.bare(i.getRightOperand()) instanceof NullLiteral && StatementText.is(v, Code.own(i.getLeftOperand())) || Code.bare(i.getLeftOperand()) instanceof NullLiteral && StatementText.is(v, Code.own(i.getRightOperand())));
  }
  /** What a statement before says: true or false when it settles the question. */
  private static Boolean after(Statement s, IVariableBinding v) {
    if (s instanceof IfStatement i && !StatementFlow.ends(i.getThenStatement()) && says(i.getExpression(), v, Operator.EQUALS, Operator.CONDITIONAL_OR)) return true; if (s instanceof AssertStatement a && says(a.getExpression(), v, Operator.NOT_EQUALS, Operator.CONDITIONAL_AND)) return true; Expression e = Code.expression(s);
    if (e instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && StatementText.is(v, Code.own(a.getLeftHandSide()))) return isFull(a.getRightHandSide()); if (s instanceof VariableDeclarationStatement d) for (Object item : d.fragments()) if (item instanceof VariableDeclarationFragment f && StatementText.is(v, f.resolveBinding())) return f.getInitializer() != null && isFull(f.getInitializer());
    if (Code.calls(e, "java.util.Objects", "requireNonNull") && StatementText.is(v, Code.own(Code.argument(e, 0))) || e instanceof MethodInvocation m && m.getExpression() != null && StatementText.is(v, Code.own(m.getExpression()))) return true; return isKept(s, v) ? null : false;
  }
}
