import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** The values that a variable of a method can have where it is used. */
final class RedundancyReach {
  private enum Way { SAME, SOME, SET }
  private final IVariableBinding v; private final List<Expression> values = new ArrayList<>(); private boolean isKnown = true;
  private RedundancyReach(IVariableBinding v) { this.v = v; }

  /** What the statements before a place can have given a variable. Null when a part of that isn't known. */
  static List<Expression> values(Expression at, IVariableBinding v) { RedundancyReach own = new RedundancyReach(v); own.look(at); return own.isKnown ? own.values : null; }
  private void look(Expression from) {
    for (ASTNode at = from, up = at.getParent(); up != null && isKnown; at = up, up = up.getParent()) {
      if (at instanceof Expression && at != from && !(at instanceof Assignment a && isOwn(a) && a.getParent() instanceof ExpressionStatement) && isWritten(at)) { isKnown = false; return; }
      List<?> all = up instanceof Block b ? b.statements() : up instanceof SwitchStatement s ? s.statements() : up instanceof SwitchExpression s ? s.statements() : List.of(); boolean isCase = false;
      for (int i = all.indexOf(at) - 1; i >= 0; i--) { Statement s = (Statement) all.get(i); if (s instanceof SwitchCase c && c.isSwitchLabeledRule()) break; isCase |= s instanceof SwitchCase; if (way(s) == Way.SET && !isCase) return; }
      if (up instanceof ForStatement f) { if (at != f.getExpression() || !f.updaters().isEmpty() || isWritten(f.getBody())) take(f); for (Object one : f.initializers()) if (one instanceof VariableDeclarationExpression d && declares(d.fragments())) return; }
      else if (up instanceof EnhancedForStatement f) { if (f.getParameter().resolveBinding() != null && f.getParameter().resolveBinding().isEqualTo(v)) isKnown = false; else take(f.getBody()); } else if (Code.isLoop(up)) take(up);
      else if (up instanceof TryStatement t) { if (at != t.getBody()) take(up); } else if (up instanceof IfStatement i) take(i.getExpression()); else if (up instanceof MethodDeclaration || up instanceof LambdaExpression l && l.parameters().stream().anyMatch(p -> v.isEqualTo(((VariableDeclaration) p).resolveBinding()))) isKnown = false;
    } isKnown = false;
  }
  private boolean isWritten(ASTNode n) { return Code.uses(n, v).stream().anyMatch(Code::isWritten); }
  private boolean isOwn(Assignment a) { return a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof SimpleName n && v.isEqualTo(Code.variable(n)); }
  /** Everything that a piece of code gives the variable, on whatever way. */
  private void take(ASTNode n) { for (SimpleName use : Code.uses(n, v)) if (Code.isWritten(use)) { if (Code.outmost(use).getParent() instanceof Assignment a && isOwn(a)) values.add(a.getRightHandSide()); else isKnown = false; } }
  private boolean declares(List<?> fragments) { for (Object one : fragments) if (one instanceof VariableDeclaration d && v.isEqualTo(d.resolveBinding())) { if (d.getInitializer() != null) values.add(d.getInitializer()); return true; } return false; }
  /** What a whole statement does to the variable. */
  private Way way(Statement s) {
    if (s instanceof VariableDeclarationStatement d && declares(d.fragments())) return Way.SET; if (!isWritten(s)) return Way.SAME;
    if (Code.expression(s) instanceof Assignment a && isOwn(a) && !isWritten(a.getRightHandSide())) { values.add(a.getRightHandSide()); return Way.SET; }
    if (s instanceof Block b) { Way found = Way.SAME; for (int i = b.statements().size() - 1; i >= 0; i--) { Way one = way((Statement) b.statements().get(i)); if (one == Way.SET) return one; if (one == Way.SOME) found = one; } return found; }
    if (s instanceof IfStatement i && !isWritten(i.getExpression())) { Way then = Code.leaves(i.getThenStatement()) ? Way.SET : way(i.getThenStatement()), other = i.getElseStatement() == null ? Way.SAME : Code.leaves(i.getElseStatement()) ? Way.SET : way(i.getElseStatement()); return then == Way.SET && other == Way.SET ? Way.SET : Way.SOME; }
    take(s); return Way.SOME;
  }
}
