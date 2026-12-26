import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Whether the code behind a statement can be reached. Only what stands in the method counts: a call that always throws is a call like any other. */
final class LanguageFlow {
  private LanguageFlow() {}
  static boolean completes(List<Statement> all) { for (Statement s : all) if (!completes(s)) return false; return true; }
  static boolean completes(Statement s) {
    if (s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof YieldStatement y && !y.isImplicit()) return false;
    if (s instanceof ExpressionStatement e) return !Code.calls(e.getExpression(), "java.lang.System", "exit");
    if (s instanceof Block b) return completes(Code.list(b));
    if (s instanceof IfStatement i) { Object known = i.getExpression().resolveConstantExpressionValue(); return !Boolean.FALSE.equals(known) && completes(i.getThenStatement()) || !Boolean.TRUE.equals(known) && (i.getElseStatement() == null || completes(i.getElseStatement())); }
    if (s instanceof WhileStatement w) return !Common.isTrue(w.getExpression()) || isLeft(w);
    if (s instanceof DoStatement d) return !Common.isTrue(d.getExpression()) || isLeft(d);
    // The original takes a "for" without a condition for one that ends.
    if (s instanceof ForStatement f) return !Common.isTrue(f.getExpression()) || isLeft(f);
    if (s instanceof LabeledStatement l) return completes(l.getBody()) || isLeft(l);
    if (s instanceof SynchronizedStatement y) return completes(y.getBody());
    if (s instanceof TryStatement t) {
      if (t.getFinally() != null && !completes(t.getFinally())) return false; if (completes(t.getBody())) return true;
      for (Object item : t.catchClauses()) if (completes(((CatchClause) item).getBody())) return true; return false;
    }
    return !(s instanceof SwitchStatement w) || completes(w);
  }
  @SuppressWarnings("unchecked") private static boolean completes(SwitchStatement n) {
    List<Statement> all = n.statements(); if (all.isEmpty() || isLeft(n)) return true; boolean arrows = LanguageSwitches.isArrow(all);
    if (!LanguageSwitches.hasDefault(all) && (arrows || !LanguageSwitches.coversAll(n.getExpression(), all))) return true; if (!arrows) return completes(all.get(all.size() - 1));
    for (Statement s : all) if (!(s instanceof SwitchCase) && completes(s)) return true; return false;
  }
  /** Whether a "break" leaves a loop, a switch or a statement with a label. */
  private static boolean isLeft(Statement target) {
    boolean[] left = { false }; String label = target instanceof LabeledStatement l ? l.getLabel().getIdentifier() : null;
    target.accept(new ASTVisitor() {
      // Without a label a "break" inside of another loop or switch leaves only that one.
      @Override public boolean preVisit2(ASTNode n) { return !left[0] && !(n instanceof LambdaExpression || n instanceof AbstractTypeDeclaration || n instanceof AnonymousClassDeclaration || label == null && n != target && (Code.isLoop(n) || n instanceof SwitchStatement)); }
      @Override public boolean visit(BreakStatement n) { left[0] |= label == null ? n.getLabel() == null : n.getLabel() != null && n.getLabel().getIdentifier().equals(label); return false; }
    });
    return left[0];
  }
}
