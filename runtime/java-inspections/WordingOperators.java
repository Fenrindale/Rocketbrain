import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.eclipse.jdt.core.dom.*;

/** Which parentheses an expression needs, and where some would make the order of its operators clear. */
final class WordingOperators {
  private WordingOperators() {}
  private static final int UNARY = 2, CAST = 3, RELATION = 7, CONDITIONAL = 14, ASSIGNMENT = 15, LAMBDA = 16;

  /** How loosely an expression holds together: 0 for a name, a call or a literal, the most for a lambda. */
  static int rank(Expression e) {
    if (e instanceof InfixExpression i) return switch (i.getOperator().toString()) { case "*", "/", "%" -> 4; case "+", "-" -> 5; case "<<", ">>", ">>>" -> 6; case "==", "!=" -> 8; case "&" -> 9; case "^" -> 10; case "|" -> 11; case "&&" -> 12; case "||" -> 13; default -> RELATION; };
    if (e instanceof PostfixExpression) return 1;
    if (e instanceof PrefixExpression || e instanceof SwitchExpression || e instanceof NumberLiteral n && n.getToken().startsWith("-")) return UNARY;
    return e instanceof CastExpression ? CAST : isTypeTest(e) ? RELATION : e instanceof ConditionalExpression ? CONDITIONAL : e instanceof Assignment ? ASSIGNMENT : e instanceof LambdaExpression ? LAMBDA : 0;
  }
  private static boolean isTypeTest(ASTNode e) { return e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression; }

  /** a - b - c: whether an expression is only the beginning of a longer one with the same operator. */
  private static boolean isBeginning(InfixExpression e) { return e.getParent() instanceof InfixExpression up && up.getOperator() == e.getOperator() && up.getLeftOperand() == e; }

  static InfixExpression whole(InfixExpression e) { while (isBeginning(e)) e = (InfixExpression) e.getParent(); return e; }
  /** What becomes one expression when the parentheses go: a + (b + c) + (d) loses all of them at once. */
  static Expression joined(ParenthesizedExpression outer, Expression inner) { return inner instanceof InfixExpression own && outer.getParent() instanceof InfixExpression up && (up.getOperator() == own.getOperator() || rank(up) == rank(own) && up.getLeftOperand() != outer) ? whole(up) : outer; }

  /** Whether parentheses around an expression have to stay where it stands. */
  static boolean isNeeded(ParenthesizedExpression outer, Expression inner) {
    ASTNode up = outer.getParent(); int own = rank(inner);
    if (up instanceof InfixExpression i) { int around = rank(i); return own != around ? own > around : isNeeded(outer, i, inner); }
    if (up instanceof ConditionalExpression c) return c.getExpression() == outer ? own >= CONDITIONAL : own == ASSIGNMENT;
    if (up instanceof PrefixExpression || up instanceof PostfixExpression) return own > UNARY;
    if (up instanceof CastExpression) return own > CAST && own != LAMBDA;
    if (isTypeTest(up)) return own > RELATION;
    // In front of a dot or an index only something that ends like a name can stand by itself.
    if (up instanceof ArrayAccess a) return a.getArray() == outer;
    StructuralPropertyDescriptor role = outer.getLocationInParent();
    return own > 0 && (role == MethodInvocation.EXPRESSION_PROPERTY || role == FieldAccess.EXPRESSION_PROPERTY || role == ExpressionMethodReference.EXPRESSION_PROPERTY || role == ClassInstanceCreation.EXPRESSION_PROPERTY || role == SuperConstructorInvocation.EXPRESSION_PROPERTY);
  }
  /** a + (b + c): two operators of the same strength. */
  private static boolean isNeeded(ParenthesizedExpression outer, InfixExpression up, Expression inner) {
    if (!(inner instanceof InfixExpression own)) return true;
    InfixExpression whole = whole(up); ITypeBinding wanted = whole.resolveTypeBinding(), given = own.resolveTypeBinding(); if (wanted == null || given == null || !wanted.isEqualTo(given)) return true;
    List<Expression> parts = Common.operands(own);
    // x == (a == b): without the parentheses other things would be compared.
    if (Code.isPrimitive(given, "boolean")) for (Expression part : parts) if (!Code.isPrimitive(part.resolveTypeBinding(), "boolean")) return true;
    if (up.getLeftOperand() == outer) return false;
    InfixExpression.Operator first = up.getOperator(), second = own.getOperator();
    if (first == InfixExpression.Operator.PLUS && Code.isString(own)) {
      if (Code.isString(parts.get(0))) return false;
      boolean isText = false; for (Expression before : Common.operands(whole)) { if (before == outer) break; isText |= Code.isString(before); }
      return !(isText && Code.isString(parts.get(1)));
    }
    if (first == InfixExpression.Operator.PLUS) return second != first && second != InfixExpression.Operator.MINUS || Code.isFloating(given);
    if (first == InfixExpression.Operator.TIMES) return second != first || Code.isFloating(given);
    return switch (first.toString()) { case "&", "^", "|", "&&", "||", "==", "!=" -> false; default -> true; };
  }
  /** (Integer) -a is a subtraction. */
  static boolean isSubtraction(ParenthesizedExpression outer, Expression inner) {
    return outer.getParent() instanceof CastExpression cast && !cast.getType().isPrimitiveType() && (inner instanceof NumberLiteral n && n.getToken().startsWith("-") || inner instanceof PrefixExpression p && p.getOperator() != PrefixExpression.Operator.NOT && p.getOperator() != PrefixExpression.Operator.COMPLEMENT);
  }
  /** Parentheses that only say more clearly what belongs together. */
  static boolean isClarifying(ParenthesizedExpression outer, Expression inner) {
    ASTNode up = outer.getParent(); return isTypeTest(inner) && up instanceof Expression || (inner instanceof InfixExpression || inner instanceof ConditionalExpression) && isMixed(up);
  }

  private static boolean isMixed(ASTNode n) { return n instanceof InfixExpression || n instanceof ConditionalExpression || isTypeTest(n); }
  static boolean isPart(ASTNode n) { return isMixed(n) || n instanceof Assignment || n instanceof ParenthesizedExpression; }
  /** Whether somebody could wonder which operator of an expression comes first. */
  static boolean isUnclear(Expression e) {
    ASTNode up = e.getParent();
    if (e instanceof InfixExpression i) {
      if (isMixed(up)) return true;
      for (Expression part : Common.operands(i)) if (Code.isString(part)) return false; else if (isUnclear(part)) return true;
      return false;
    }
    if (e instanceof ConditionalExpression c) return up instanceof ConditionalExpression || isUnclear(c.getExpression()) || isUnclear(c.getThenExpression()) || isUnclear(c.getElseExpression());
    if (isTypeTest(e)) return isMixed(up) || isUnclear(Common.tested(e));
    if (e instanceof Assignment a) return up instanceof Assignment outer && outer.getOperator() != a.getOperator() || up instanceof VariableDeclaration && a.getOperator() != Assignment.Operator.ASSIGN || isUnclear(a.getRightHandSide());
    return e instanceof ParenthesizedExpression p && isUnclear(p.getExpression());
  }
  /** The parentheses that make an expression clear, by their places. */
  static Map<Integer, String> clear(Expression e) { Map<Integer, String> found = new TreeMap<>(); clear(e, found); return found; }
  private static void clear(Expression e, Map<Integer, String> found) {
    if (!isPart(e)) return;
    ASTNode up = e.getParent(); int from = e.getStartPosition(), to = Code.end(e);
    boolean hold = e instanceof Assignment a ? isHeld(a) : !(e instanceof ParenthesizedExpression) && isMixed(up) && !(e instanceof InfixExpression i && isBeginning(i));
    if (hold) { found.merge(from, "(", String::concat); }
    if (e instanceof InfixExpression i) for (Expression part : Common.operands(i)) clear(part, found);
    else if (e instanceof ConditionalExpression c) { clear(c.getExpression(), found); clear(c.getThenExpression(), found); clear(c.getElseExpression(), found); }
    else if (e instanceof Assignment a) clear(a.getRightHandSide(), found);
    else clear(e instanceof ParenthesizedExpression p ? p.getExpression() : Common.tested(e), found);
    if (hold) found.merge(to, ")", String::concat);
  }
  /** An assignment gets parentheses, but not where it is a statement. */
  private static boolean isHeld(Assignment a) {
    ASTNode up = a.getParent(); if (up instanceof ExpressionStatement || up instanceof ForStatement || up instanceof YieldStatement y && y.isImplicit() || up instanceof LambdaExpression && !Code.isUsed(a)) return false;
    return !(up instanceof Assignment outer && outer.getOperator() == a.getOperator() || up instanceof VariableDeclaration && a.getOperator() == Assignment.Operator.ASSIGN);
  }
}
