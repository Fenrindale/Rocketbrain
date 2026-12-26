import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What the inspections of this group ask about values: where one comes from and what is known at a place. */
final class BugCode extends Common {
  private BugCode() {}
  /** A condition that is known to hold, or known not to. */
  record Fact(Expression test, boolean holds) {}

  static Expression inner(Expression e) { e = Code.bare(e); while (e instanceof CastExpression c) e = Code.bare(c.getExpression()); return e; }

  /** The conditions that hold where a node stands, as far as the statements around it tell. */
  static List<Fact> facts(ASTNode n) {
    List<Fact> found = new ArrayList<>(); ASTNode from = n;
    for (ASTNode up = n.getParent(); up != null; from = up, up = up.getParent()) {
      if (up instanceof BodyDeclaration || up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration) break;
      if (up instanceof IfStatement i && from != i.getExpression()) add(found, i.getExpression(), from == i.getThenStatement());
      if (up instanceof ConditionalExpression c && from != c.getExpression()) add(found, c.getExpression(), from == c.getThenExpression());
      if (up instanceof WhileStatement w && from == w.getBody()) add(found, w.getExpression(), true);
      if (up instanceof ForStatement f && (from == f.getBody() || f.updaters().contains(from)) && f.getExpression() != null) add(found, f.getExpression(), true);
      if (up instanceof InfixExpression x && (x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR))
        for (Expression before : operands(x)) { if (before == from) break; add(found, before, x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND); }
      if (from instanceof Statement at) for (Statement before : Code.siblings(at)) {
        if (before == at) break; if (before instanceof AssertStatement a) add(found, a.getExpression(), true);
        if (before instanceof DoStatement d && !isLeft(d)) add(found, d.getExpression(), false); if (before instanceof WhileStatement w && !isLeft(w)) add(found, w.getExpression(), false);
        if (before instanceof IfStatement i) { if (Code.leaves(i.getThenStatement())) add(found, i.getExpression(), false); else if (i.getElseStatement() != null && Code.leaves(i.getElseStatement())) add(found, i.getExpression(), true); }
      }
    }
    return found;
  }
  /** Whether a loop may end while its condition still holds. */
  private static boolean isLeft(Statement loop) { boolean[] found = { false }; loop.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement n) { found[0] = true; return false; } }); return found[0]; }
  private static void add(List<Fact> found, Expression test, boolean holds) {
    test = Code.bare(test);
    if (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { add(found, p.getOperand(), !holds); return; }
    if (test instanceof InfixExpression x && x.getOperator() == (holds ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) { for (Expression part : operands(x)) add(found, part, holds); return; }
    found.add(new Fact(test, holds));
  }

  /** The expression in brackets when an operator before it or a dot behind it would take only a part. */
  static String tight(Report r, Expression e, boolean dot) {
    Expression own = Code.bare(e); String text = r.text(own);
    return own instanceof InfixExpression || own instanceof ConditionalExpression || own instanceof Assignment || own instanceof InstanceofExpression || own instanceof PatternInstanceofExpression || own instanceof LambdaExpression || own instanceof SwitchExpression
      || dot && (own instanceof CastExpression || own instanceof PrefixExpression || own instanceof PostfixExpression || own instanceof ArrayCreation || own instanceof MethodReference) ? "(" + text + ")" : text;
  }
}
