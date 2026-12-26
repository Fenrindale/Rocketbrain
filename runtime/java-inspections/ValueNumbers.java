import java.math.BigInteger;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Calculations with constants whose result does not fit into their type. */
final class ValueNumbers {
  private final Report r; private final Set<ASTNode> found = new HashSet<>();
  ValueNumbers(Report report) { r = report; }

  void visit(InfixExpression e) { check(e, FlowCode.operands(e), e.getOperator().toString()); }
  void visit(PrefixExpression e) { if (e.getOperator() == PrefixExpression.Operator.MINUS && !(Code.bare(e.getOperand()) instanceof NumberLiteral)) check(e, List.of(e.getOperand()), "-"); }
  /** The innermost calculation that goes wrong is the one to tell about. */
  private void check(Expression e, List<Expression> parts, String sign) {
    if (!r.on("NumericOverflow") || !"+-*/%<<".contains(sign) || Code.type(e) == null || !Code.type(e).isPrimitive() || parts.stream().anyMatch(this::isFound)) return; if (!(number(parts.get(0)) instanceof Number n)) return; boolean isWrong = false;
    if (parts.size() == 1) isWrong = isWhole(n) && fit(whole(n).negate(), n) == null;
    else for (Expression next : parts.subList(1, parts.size())) { if (!(number(next) instanceof Number m)) return; Object result = result(n, m, sign, parts.size() > 2); if (result == null) { isWrong = true; break; } if (!(result instanceof Number k)) return; n = k; }
    if (isWrong) { found.add(e); r.add("NumericOverflow", e, "The result of this calculation does not fit into its type"); }
  }
  private static Number number(Expression e) { Object value = Code.bare(e).resolveConstantExpressionValue(); return value instanceof Character c ? (Number) (int) c : value instanceof Number n ? n : null; }
  private boolean isFound(Expression e) { return found.stream().anyMatch(n -> Common.isIn(n, e)); }
  private static boolean isWhole(Number n) { return !(n instanceof Double || n instanceof Float); }
  private static BigInteger whole(Number n) { return BigInteger.valueOf(n.longValue()); }
  /** A result in the type of a number, null when it is too large for that. */
  private static Number fit(BigInteger v, Number type) { return type instanceof Long ? v.bitLength() < 64 ? (Number) v.longValue() : null : v.bitLength() < 32 ? (Number) v.intValue() : null; }
  /** What two numbers give, null when that goes wrong, and "" when it is no number. */
  private Object result(Number a, Number b, String sign, boolean isChain) {
    if (sign.equals("<<")) {
      if (!isWhole(a) || !isWhole(b)) return ""; if (a instanceof Long) { long v = a.longValue() << b.longValue(); return isLost(a.longValue(), v >> b.longValue(), isChain ? 0 : v >>> b.longValue()) ? null : (Object) v; }
      int v = a.intValue() << (int) b.longValue(); return isLost(a.intValue(), v >> (int) b.longValue(), isChain ? 0 : v >>> (int) b.longValue()) ? null : (Object) v;
    }
    if (isWhole(a) && isWhole(b)) { Number type = a instanceof Long || b instanceof Long ? (Number) 0L : (Number) 0; BigInteger x = whole(a), y = whole(b); if ("/%".contains(sign) && y.signum() == 0) return null; boolean isLast = "/%".contains(sign) && fit(x.divide(y), type) == null; return isLast ? null : fit(switch (sign) { case "+" -> x.add(y); case "-" -> x.subtract(y); case "*" -> x.multiply(y); case "/" -> x.divide(y); default -> x.remainder(y); }, type); }
    if (sign.equals("%") && b.doubleValue() == 0) return null; boolean isSmall = !(a instanceof Double) && !(b instanceof Double); double x = a.doubleValue(), y = b.doubleValue(), v = switch (sign) { case "+" -> x + y; case "-" -> x - y; case "*" -> x * y; case "/" -> x / y; default -> x % y; }; if (isSmall) v = (float) v;
    return Double.isInfinite(v) && !Double.isInfinite(x) && !Double.isInfinite(y) ? null : isSmall ? (Object) (float) v : (Object) v;
  }
  /** Whether a shift lost bits. A result that only became negative counts when the option says so, or when there are more shifts than one. */
  private boolean isLost(long value, long back, long bits) { return back != value && (bits != value || r.on("NumericOverflow.!ignoreLeftShiftWithNegativeResult")); }
}
