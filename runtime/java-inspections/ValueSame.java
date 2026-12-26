import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Two expressions that ask for the same thing, though they need not be written alike: "this.n" and "n", "a + b" and "b + a". */
final class ValueSame {
  private ValueSame() {}
  static boolean same(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); if (a == null || b == null) return a == b; IVariableBinding v = Code.variable(a);
    if (v != null && Code.variable(b) != null) return v.isEqualTo(Code.variable(b)) && (Modifier.isStatic(v.getModifiers()) || owner(Common.before(a), Common.before(b)));
    if (a instanceof InfixExpression i && b instanceof InfixExpression j) { if (i.getOperator() != j.getOperator()) return false; List<Expression> x = FlowCode.operands(i), y = FlowCode.operands(j); return x.size() == y.size() && (all(x, y) || x.size() == 2 && isEither(i) && same(x.get(0), y.get(1)) && same(x.get(1), y.get(0))); }
    if (a.getNodeType() != b.getNodeType()) return false;
    return switch (a) {
      case MethodInvocation c -> { MethodInvocation d = (MethodInvocation) b; IMethodBinding m = Code.method(c), n = Code.method(d); yield m != null && n != null && m.isEqualTo(n) && all(c.arguments(), d.arguments()) && (Modifier.isStatic(m.getModifiers()) || owner(c.getExpression(), d.getExpression())); }
      case ClassInstanceCreation c -> { ClassInstanceCreation d = (ClassInstanceCreation) b; yield c.getAnonymousClassDeclaration() == null && d.getAnonymousClassDeclaration() == null && type(c, d) && all(c.arguments(), d.arguments()); }
      case PrefixExpression p -> { PrefixExpression q = (PrefixExpression) b; yield p.getOperator() == q.getOperator() && p.getOperator() != PrefixExpression.Operator.INCREMENT && p.getOperator() != PrefixExpression.Operator.DECREMENT && same(p.getOperand(), q.getOperand()); }
      case CastExpression c -> type(c, b) && same(c.getExpression(), ((CastExpression) b).getExpression());
      case ArrayAccess x -> same(x.getArray(), ((ArrayAccess) b).getArray()) && same(x.getIndex(), ((ArrayAccess) b).getIndex());
      case ConditionalExpression c -> { ConditionalExpression d = (ConditionalExpression) b; yield same(c.getExpression(), d.getExpression()) && same(c.getThenExpression(), d.getThenExpression()) && same(c.getElseExpression(), d.getElseExpression()); }
      case PostfixExpression p -> false; case Assignment x -> false; case LambdaExpression l -> false;
      default -> Code.same(a, b);
    };
  }
  private static boolean owner(Expression a, Expression b) { boolean isOwn = a == null || Code.bare(a) instanceof ThisExpression t && t.getQualifier() == null, isToo = b == null || Code.bare(b) instanceof ThisExpression t && t.getQualifier() == null; return isOwn || isToo ? isOwn == isToo : same(a, b); }
  private static boolean type(Expression a, Expression b) { return Code.type(a) != null && Code.type(a).isEqualTo(Code.type(b)); }
  private static boolean all(List<?> a, List<?> b) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!same((Expression) a.get(i), (Expression) b.get(i))) return false; return true; }
  private static boolean isEither(InfixExpression i) { return switch (i.getOperator().toString()) { case "*", "&", "|", "^", "==", "!=", "&&", "||" -> true; case "+" -> !Code.isString(i); default -> false; }; }
}
