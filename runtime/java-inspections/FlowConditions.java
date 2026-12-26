import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Conditions that can be written another way, and assertions. */
final class FlowConditions {
  private final Report r; private final FlowCode c; private final FlowPurity purity;
  FlowConditions(FlowCode code, FlowPurity purity) { c = code; r = code.r; this.purity = purity; }

  void assertion(AssertStatement n) {
    if (!r.on("AssertionCanBeIf")) return; Expression detail = n.getMessage(); String made = "if (" + c.not(n.getExpression()) + ") throw new AssertionError(" + (detail == null ? "" : r.text(detail)) + ");", before = c.ahead(n, n.getExpression(), detail);
    int at = n.getStartPosition(), end = c.tail(n); Report.Problem p = r.add("AssertionCanBeIf", at, end, "The 'assert' can be an 'if' that throws"); String name = "Replace 'assert' with 'if' statement";
    if (n.getParent() instanceof Block || n.getParent() instanceof SwitchStatement || n.getParent() instanceof SwitchExpression) p.fix(name, n, before + made); else p.fix(name, at, end, "{" + r.line(at) + before + made + r.text(Code.end(n), end) + r.line(at) + "}");
  }
  /** "if (x == null) throw new …" and the like. */
  void check(IfStatement n) {
    if (!r.on("IfCanBeAssertion") || n.getElseStatement() != null || !(Code.only(n.getThenStatement()) instanceof ThrowStatement t) || !(Code.bare(t.getExpression()) instanceof ClassInstanceCreation made)) return;
    int at = n.getStartPosition(), end = c.tail(n); Expression detail = made.arguments().isEmpty() ? null : (Expression) made.arguments().get(0), tested = Code.bare(n.getExpression()) instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.EQUALS && !i.hasExtendedOperands() ? Code.isNull(i.getRightOperand()) ? i.getLeftOperand() : Code.isNull(i.getLeftOperand()) ? i.getRightOperand() : null : null;
    Report.Problem p = r.add("IfCanBeAssertion", at, at + 2, "The 'if' only throws: it can be " + (tested == null ? "an 'assert'" : "'Objects.requireNonNull()' or an 'assert'"));
    if (tested != null) { boolean text = detail != null && Code.isString(detail); p.fix("Replace statement with 'Objects.requireNonNull()'", at, end, before(n, end, tested, text ? detail : null) + "~java.util.Objects.requireNonNull(" + r.text(tested) + (text ? ", " + r.text(detail) : "") + ");"); p = p.other(); }
    if (!FlowCode.isNeeded(n.getExpression())) p.fix("Replace statement with 'assert' statement", at, end, before(n, end, n.getExpression(), detail) + "assert " + c.not(n.getExpression()) + (detail == null ? "" : " : " + r.text(detail)) + ";");
  }
  private String before(ASTNode n, int end, ASTNode one, ASTNode two) { return c.ahead(n.getStartPosition(), n.getStartPosition(), end, one.getStartPosition(), Code.end(one), two == null ? 0 : two.getStartPosition(), two == null ? 0 : Code.end(two)); }

  void operands(InfixExpression n) { List<Expression> two = FlowCode.isPart(n) ? null : FlowCode.pair(n, n.getOperator()); if (two == null) return; if (n.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) { choice(n); simpler(n); } factor(n); }
  /** a && b || !a && c */
  private void choice(InfixExpression n) {
    if (!r.on("BooleanExpressionMayBeConditional")) return; List<Expression> a = FlowCode.pair(n.getLeftOperand(), InfixExpression.Operator.CONDITIONAL_AND), b = FlowCode.pair(n.getRightOperand(), InfixExpression.Operator.CONDITIONAL_AND);
    if (a == null || b == null || !FlowCode.isOpposite(a.get(0), b.get(0)) || !purity.isPure(a.get(0))) return; boolean turned = Common.isNot(Code.bare(a.get(0))); Expression test = (turned ? b : a).get(0), yes = (turned ? b : a).get(1), no = (turned ? a : b).get(1);
    Report.Problem p = r.add("BooleanExpressionMayBeConditional", n, "The condition can be written with '?:'"); if (!isUnsure(a.get(0), b.get(0))) c.swap(p, "Replace with conditional expression", n, FlowCode.wrapped(n, FlowCode.CHOICE, c.text(test, FlowCode.OR) + " ? " + c.text(yes, FlowCode.OR) + " : " + c.text(no, FlowCode.OR)), test, yes, no);
  }
  /** With a missing number "a < b" is false and "a >= b" is too, or the comparison fails. */
  private static boolean isUnsure(Expression a, Expression b) { return !Common.isNot(Code.bare(a)) && !Common.isNot(Code.bare(b)) && Code.bare(a) instanceof InfixExpression i && FlowCode.rank(i) == FlowCode.COMPARE && FlowCode.operands(i).stream().anyMatch(Common::isDecimal); }
  /** a && b || !a, and a && b || a */
  private void simpler(InfixExpression n) {
    Expression own = n.getRightOperand(); if (!r.on("SimplifiableBooleanExpression") || !FlowCode.is(Code.bare(n.getLeftOperand()), InfixExpression.Operator.CONDITIONAL_AND) || !purity.isPure(own)) return;
    if (!FlowSame.is(n.getLeftOperand(), own) && asks(n.getLeftOperand(), own)) { simplify(n, FlowCode.rank(Code.bare(own)), r.text(Code.bare(own)), List.of(own)); return; } List<Expression> all = FlowCode.operands((InfixExpression) Code.bare(n.getLeftOperand())); boolean first = FlowCode.isOpposite(all.get(0), own); if (!first && !FlowCode.isOpposite(all.get(all.size() - 1), own)) return;
    if (isUnsure(first ? all.get(0) : all.get(all.size() - 1), own)) { r.add("SimplifiableBooleanExpression", n, "The second part asks for the opposite of what the first one has asked"); return; } List<Expression> left = first ? all.subList(1, all.size()) : all.subList(0, all.size() - 1); String rest = r.text(left.get(0).getStartPosition(), Code.end(left.get(left.size() - 1))), other = c.text(own, FlowCode.OR); left = new ArrayList<>(left); left.add(own);
    simplify(n, FlowCode.OR, left.size() == 2 && FlowSame.is(left.get(0), own) ? other : first ? other + " || " + rest : rest + " || " + other, left);
  }
  /** Whether a condition is one part of a chain of "&&". */
  private static boolean asks(Expression e, Expression own) { if (FlowSame.is(e, own)) return true; if (FlowCode.is(Code.bare(e), InfixExpression.Operator.CONDITIONAL_AND)) for (Expression one : FlowCode.operands((InfixExpression) Code.bare(e))) if (asks(one, own)) return true; return false; }
  /** !(a ^ b) */
  void not(PrefixExpression n) {
    List<Expression> two = r.on("SimplifiableBooleanExpression") && Common.isNot(n) ? FlowCode.pair(n.getOperand(), InfixExpression.Operator.XOR) : null; if (two != null) simplify(n, FlowCode.EQUAL, side(two.get(0)) + " == " + side(two.get(1)), two);
  }
  private String side(Expression e) { return c.text(e, FlowCode.COMPARE); }
  private void simplify(Expression n, int rank, String text, List<Expression> kept) { c.swap(r.add("SimplifiableBooleanExpression", n, "The condition can be simplified to '" + text.replaceAll("\\s+", " ") + "'"), "Simplify", n, FlowCode.wrapped(n, rank, text), kept.toArray(ASTNode[]::new)); }

  /** a && b || a && c, a * b + a * c */
  private void factor(InfixExpression n) {
    if (!r.on("ExpressionMayBeFactorized") || !(Code.bare(n.getLeftOperand()) instanceof InfixExpression i) || !isOver(n.getOperator(), i.getOperator())) return; List<Expression> a = FlowCode.pair(i, i.getOperator()), b = FlowCode.pair(n.getRightOperand(), i.getOperator());
    if (a == null || b == null || Code.isString(n)) return; Expression a1 = a.get(0), a2 = a.get(1), b1 = b.get(0), b2 = b.get(1), shared, one, two; boolean behind = false;
    if (FlowSame.is(a1, b1)) { shared = b1; one = a2; two = b2; } else if (FlowSame.is(a2, b1)) { shared = b1; one = a1; two = b2; behind = !purity.isPure(a1); } else if (FlowSame.is(a1, b2)) { shared = b2; one = a2; two = b1; behind = true; } else if (FlowSame.is(a2, b2)) { shared = b2; one = a1; two = b1; behind = true; } else return;
    if (FlowSame.is(one, two) || FlowCode.isOpposite(one, two)) return; int outer = FlowCode.rank(n), inner = FlowCode.rank(i);
    // What stands first or last still runs first or last: only the others must have no effect.
    if (!isCalm(shared) || one != a1 && !isCalm(one) || (two != b2 || outer >= FlowCode.AND) && !isCalm(two)) return; if (!isEqual(n, i)) { r.add("ExpressionMayBeFactorized", n, "'" + r.text(shared) + "' stands in both parts"); return; } String joined = "(" + c.text(one, outer) + " " + n.getOperator() + " " + c.text(two, n.getOperator() == InfixExpression.Operator.MINUS ? outer - 1 : outer) + ")", own = c.text(shared, inner), by = " " + i.getOperator() + " ";
    c.swap(r.add("ExpressionMayBeFactorized", n, "'" + r.text(shared) + "' stands in both parts and can be taken out"), "Replace with factorized expression", n, FlowCode.wrapped(n, inner, behind ? joined + by + own : own + by + joined), shared, one, two);
  }
  private boolean isCalm(Expression e) { return purity.isPure(e) && !Code.isBox(Code.type(e)); }
  private static boolean isOver(InfixExpression.Operator outer, InfixExpression.Operator inner) {
    return (switch (outer.toString()) { case "||" -> List.of("&&", "&", "|"); case "&&" -> List.of("||", "|", "&"); case "|" -> List.of("&", "&&", "||", "*"); case "&" -> List.of("|", "&&", "||", "*"); case "+", "-" -> List.of("*", "&", "|"); default -> List.<String>of(); }).contains(inner.toString());
  }
  /** (a & b) + (a & c) is another number than a & (b + c). */
  private static boolean isEqual(InfixExpression outer, InfixExpression inner) { return FlowCode.rank(outer) == FlowCode.PLUS ? FlowCode.rank(inner) == FlowCode.TIMES : FlowCode.rank(inner) != FlowCode.TIMES; }
}
