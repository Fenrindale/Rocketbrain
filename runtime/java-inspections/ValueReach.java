import java.util.List;
import java.util.Set;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;

/** Code that no way through a method leads to. */
final class ValueReach {
  private final Report r;
  ValueReach(Report r) { this.r = r; }

  void report(ASTNode code, Set<ASTNode> reached, Predicate<ASTNode> isGiven) {
    if (!r.on("UnreachableCode")) return; boolean isTrivial = !r.on("UnreachableCode.!ignoreTrivialReturns");
    code.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return !(n instanceof Statement) || n instanceof SwitchCase || reached.contains(n); }
      private void dead(int from, int to) { r.add("UnreachableCode", from, to, "Nothing leads to this code"); }
      private void dead(ASTNode from, ASTNode to) { dead(from.getStartPosition(), Code.end(to)); }
      @Override public boolean visit(Block n) {
        List<?> all = n.statements(); Statement before = null; for (int i = 0; i < all.size(); i++) { Statement s = (Statement) all.get(i), last = before; before = s; if (reached.contains(s)) continue; if (last != null && isGiven.test(last)) break; boolean isLast = i == all.size() - 1; if (i == 0 || isLast && (isTrivial && isTrivial(s) || s instanceof ReturnStatement && all.get(i - 1) instanceof IfStatement f && ValueFindings.isFlag(f.getExpression()))) break; dead(s, (Statement) all.get(all.size() - 1)); break; } return true;
      }
      /** A branch, with the word "else" where it has one. */
      private void branch(Statement s, int from, Expression test) { if (s != null && !reached.contains(s) && !isGiven.test(test) && !(isTrivial && isTrivial(s)) && !ValueFindings.isFlag(test) && !(s instanceof EmptyStatement) && !(s instanceof Block b && b.statements().isEmpty())) dead(from, noted(Code.end(s))); }
      /** Behind the comments that stand on the same line. */
      private int noted(int at) { int to = at; while (true) { while (r.text.startsWith(" ", to) || r.text.startsWith("\t", to)) to++; if (r.text.startsWith("//", to)) { int end = r.text.indexOf('\n', to); return end < 0 ? r.text.length() : r.text.charAt(end - 1) == '\r' ? end - 1 : end; } int end = r.text.startsWith("/*", to) ? r.text.indexOf("*/", to + 2) : -1; if (end < 0) return at; at = to = end + 2; } }
      @Override public boolean visit(IfStatement n) { branch(n.getThenStatement(), n.getThenStatement().getStartPosition(), n.getExpression()); if (n.getElseStatement() != null) { int from = Code.end(n.getThenStatement()); while (!r.text.startsWith("else", from)) from++; branch(n.getElseStatement(), from, n.getExpression()); } return true; }
      @Override public boolean visit(WhileStatement n) { branch(n.getBody(), n.getBody().getStartPosition(), n.getExpression()); return true; } @Override public boolean visit(ForStatement n) { branch(n.getBody(), n.getBody().getStartPosition(), n.getExpression()); updates(n); return true; } @Override public boolean visit(EnhancedForStatement n) { branch(n.getBody(), n.getBody().getStartPosition(), n.getExpression()); return true; }
      /** What a loop would do between two rounds. A loop that only counts is one thing with its head. */
      private void updates(ForStatement n) { if (n.updaters().size() == 1 && n.updaters().get(0) instanceof Expression e && !reached.contains(e) && !ValueLoops.isCount(n) && (n.getExpression() == null || !isGiven.test(n.getExpression()) && !ValueFindings.isFlag(n.getExpression()))) dead(e, e); }
      @Override public boolean visit(TryStatement n) { for (Object o : n.catchClauses()) { Block b = ((CatchClause) o).getBody(); if (!reached.contains(b)) dead(b, b); } return true; }
      @Override public boolean visit(ConditionalExpression n) { if (reached.contains(n) && !ValueFindings.isFlag(n.getExpression()) && !isGiven.test(n.getExpression())) { if (!reached.contains(n.getThenExpression())) dead(n.getThenExpression(), n.getThenExpression()); if (!reached.contains(n.getElseExpression())) dead(n.getElseExpression(), n.getElseExpression()); } return true; }
      @Override public boolean visit(InfixExpression n) {
        if (!reached.contains(n) || n.resolveConstantExpressionValue() != null || n.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && n.getOperator() != InfixExpression.Operator.CONDITIONAL_OR || ValueFindings.isFlag(n)) return true; List<Expression> all = Common.parts(n);
        for (int i = 1; i < all.size(); i++) if (!reached.contains(all.get(i)) && !isGiven.test(all.get(i - 1))) { int from = Code.end(all.get(i - 1)); while (!r.text.startsWith(n.getOperator().toString(), from)) from++; dead(from, Code.end(n)); break; } return true;
      }
      @Override public boolean visit(SwitchStatement n) { groups(n.statements()); return true; }
      @Override public boolean visit(SwitchExpression n) { groups(n.statements()); return true; }
      /** The code behind each label. A switch without any label that fits is reported at its labels only. */
      private void groups(List<?> all) {
        if (all.stream().noneMatch(s -> s instanceof SwitchCase && reached.contains(s))) return; for (int i = 0; i < all.size(); i++) { if (all.get(i) instanceof SwitchCase) continue; int from = i; while (i + 1 < all.size() && !(all.get(i + 1) instanceof SwitchCase)) i++; int at = from; while (at <= i && reached.contains(all.get(at))) at++; boolean isLast = at == i && !(all.get(at) instanceof YieldStatement y && y.isImplicit() && !((SwitchCase) all.get(from - 1)).isDefault()); if (at <= i && !(isLast && isTrivial && isTrivial((Statement) all.get(at)))) dead((ASTNode) all.get(at), (ASTNode) all.get(i)); }
      }
    });
  }
  /** Code that only leaves, as methods often end with for the compiler's sake. */
  private static boolean isTrivial(Statement s) {
    if (s instanceof Block b) return b.statements().size() == 1 && !(b.statements().get(0) instanceof Block) && (b.statements().get(0) instanceof EmptyStatement || isTrivial((Statement) b.statements().get(0))); if (s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof ThrowStatement) return true; if (!(s instanceof ReturnStatement || s instanceof YieldStatement)) return false; Expression e = s instanceof YieldStatement y ? y.getExpression() : Code.bare(((ReturnStatement) s).getExpression());
    return e == null || e instanceof NullLiteral || e instanceof BooleanLiteral || e instanceof ThisExpression || e instanceof StringLiteral t && t.getLiteralValue().isEmpty() || e instanceof NumberLiteral && e.resolveConstantExpressionValue() instanceof Number n && n.doubleValue() == 0;
  }
}
