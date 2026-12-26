import org.eclipse.jdt.core.dom.*;

/** How many elements a collection can have, where the code says so. */
final class FlowSizes {
  private final Report r; private final FlowPurity purity;
  FlowSizes(Report report, FlowPurity purity) { r = report; this.purity = purity; }

  /** The most elements that a collection has at a place. */
  long most(Expression list, ASTNode at) {
    list = Code.bare(list); if (list instanceof ConditionalExpression c) { Boolean way = FlowNulls.truth(c.getExpression()); long yes = Boolean.FALSE.equals(way) ? 0 : most(c.getThenExpression(), at); return Boolean.TRUE.equals(way) ? yes : Math.max(yes, most(c.getElseExpression(), at)); }
    long most = made(list); if (most >= 0) return most; IVariableBinding v = Code.variable(list); if (v == null) return Long.MAX_VALUE; most = asked(list, at); if (v.isField() || v.isParameter()) return most;
    ASTNode d = r.unit.findDeclaringNode(v); if (!(d instanceof VariableDeclarationFragment f) || f.getInitializer() == null) return most; long first = made(Code.bare(f.getInitializer())); if (first < 0) return most; boolean fixed = isFixed(Code.bare(f.getInitializer()));
    for (SimpleName use : Code.uses(d.getParent().getParent(), v)) {
      if (Code.isWritten(use)) return most; if (fixed || use.getStartPosition() >= at.getStartPosition() || use.getStartPosition() == list.getStartPosition()) continue;
      ASTNode up = use.getParent(); if (up instanceof MethodInvocation m && m.getExpression() == use && (m.getName().getIdentifier().equals("size") || m.getName().getIdentifier().equals("isEmpty") || m.getName().getIdentifier().startsWith("contains"))) continue;
      if (!(up instanceof MethodInvocation m) || m.getExpression() != use || !m.getName().getIdentifier().equals("add") || !(m.getParent() instanceof ExpressionStatement s) || !isOnce(s, d.getParent().getParent())) return most; first++;
    }
    return Math.min(most, first);
  }
  /** Whether a statement runs once at most each time the code around does. */
  private static boolean isOnce(ASTNode n, ASTNode in) { for (; n != in; n = n.getParent()) if (n == null || Code.isLoop(n) || n instanceof LambdaExpression || n instanceof BodyDeclaration) return false; return true; }
  private static boolean isFixed(Expression e) { return e instanceof ConditionalExpression c ? isFixed(Code.bare(c.getThenExpression())) && isFixed(Code.bare(c.getElseExpression())) : !(e instanceof ClassInstanceCreation); }
  /** The elements of a collection that is made here, or -1. */
  private static long made(Expression e) {
    if (e instanceof ConditionalExpression c) { long yes = made(Code.bare(c.getThenExpression())), no = made(Code.bare(c.getElseExpression())); return yes < 0 || no < 0 ? -1 : Math.max(yes, no); }
    if (e instanceof ClassInstanceCreation c) return c.arguments().isEmpty() && c.getAnonymousClassDeclaration() == null && Code.isA(Code.type(c), "java.util.Collection") ? 0 : -1; if (!(e instanceof MethodInvocation m) || m.resolveMethodBinding() == null) return -1; int count = m.arguments().size();
    if (Code.calls(m, "java.util.Map", "keySet", "values", "entrySet") && Code.bare(m.getExpression()) instanceof ClassInstanceCreation c && c.arguments().isEmpty() && c.getAnonymousClassDeclaration() == null || Code.calls(m, "java.util.Collections", "emptyList", "emptySet")) return 0; if (Code.calls(m, "java.util.Collections", "singletonList", "singleton")) return 1; if (!Code.calls(m, "java.util.List", "of") && !Code.calls(m, "java.util.Set", "of") && !Code.calls(m, "java.util.Arrays", "asList")) return -1;
    return count == 1 && m.resolveMethodBinding().isVarargs() && Code.type((Expression) m.arguments().get(0)) != null && Code.type((Expression) m.arguments().get(0)).isArray() ? -1 : count;
  }

  /** What the conditions around a place and before it say about the size. */
  private long asked(Expression list, ASTNode at) {
    long most = Long.MAX_VALUE; for (ASTNode n = at, up = n.getParent(); up != null && !(n instanceof BodyDeclaration) && !(n instanceof LambdaExpression); n = up, up = up.getParent()) {
      if (up instanceof InfixExpression i && FlowCode.rank(i) >= FlowCode.AND) { for (Expression one : FlowCode.operands(i)) if (one.getStartPosition() < n.getStartPosition()) most = Math.min(most, known(one, FlowCode.is(i, InfixExpression.Operator.CONDITIONAL_AND), list, Code.end(one), at)); }
      else if (up instanceof IfStatement i && i.getExpression() != n) most = Math.min(most, known(i.getExpression(), i.getThenStatement() == n, list, Code.end(i.getExpression()), at)); else if (up instanceof ConditionalExpression q && q.getExpression() != n) most = Math.min(most, known(q.getExpression(), q.getThenExpression() == n, list, Code.end(q.getExpression()), at));
      else if (up instanceof WhileStatement w && w.getBody() == n) most = Math.min(most, known(w.getExpression(), true, list, Code.end(w.getExpression()), at)); else if (up instanceof ForStatement f && f.getBody() == n && f.getExpression() != null) most = Math.min(most, known(f.getExpression(), true, list, Code.end(f.getExpression()), at));
      else if (up instanceof Block b) for (Object one : b.statements()) { if (one == n) break; if (one instanceof IfStatement i && i.getElseStatement() == null && Code.leaves(i.getThenStatement())) most = Math.min(most, known(i.getExpression(), false, list, Code.end(i), at)); else if (one instanceof AssertStatement a) most = Math.min(most, known(a.getExpression(), true, list, Code.end(a), at)); }
    } return most;
  }
  /** What a condition says, when nothing between it and the place may have changed the collection. */
  private long known(Expression e, boolean yes, Expression list, int start, ASTNode at) {
    long most = said(e, yes, list); if (most == Long.MAX_VALUE) return most; ASTNode body = Code.body(at); int[] since = { start }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (kept(n) != null) since[0] = Math.min(since[0], Code.end(kept(n))); return false; } }); int from = since[0]; int to = at.getStartPosition(); for (ASTNode n = at; n != null && n != body; n = n.getParent()) if (Code.isLoop(n) && n.getStartPosition() >= from) to = Code.end(n);
    long[] more = { 0 }; int end = to; IVariableBinding v = Code.variable(list); body.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return n.getStartPosition() < end && Code.end(n) > from && !(n instanceof LambdaExpression && n != body); }
      private boolean isIn(ASTNode n) { return n.getStartPosition() >= from && Code.end(n) <= end; } private boolean lost(ASTNode n) { if (isIn(n)) more[0] = -1; return true; }
      @Override public boolean visit(Assignment n) { return v.isEqualTo(Code.variable(n.getLeftHandSide())) ? lost(n) : true; } @Override public boolean visit(ClassInstanceCreation n) { return purity.isPure(n) || lost(n); } @Override public boolean visit(SuperMethodInvocation n) { return purity.isPure(n.resolveMethodBinding()) || lost(n); }
      @Override public boolean visit(MethodInvocation n) {
        if (n.getName().getIdentifier().equals("add") && n.arguments().size() == 1 && n.getExpression() != null && FlowSame.is(n.getExpression(), list) && n.getParent() instanceof ExpressionStatement s && isOnce(s, body)) { if (isIn(n) && more[0] >= 0) more[0]++; return true; } return purity.isPure(n.resolveMethodBinding()) || lost(n);
      }
    }); return more[0] < 0 ? Long.MAX_VALUE : most + more[0];
  }
  /** The most elements when a condition is true, or when it is not. */
  private static long said(Expression e, boolean yes, Expression list) {
    e = Code.bare(e); if (Common.isNot(e)) return said(((PrefixExpression) e).getOperand(), !yes, list); if (isAsked(e, "isEmpty", list)) return yes ? 0 : Long.MAX_VALUE; if (!(e instanceof InfixExpression i)) return Long.MAX_VALUE; int rank = FlowCode.rank(i);
    if (rank >= FlowCode.AND) { boolean all = FlowCode.is(i, InfixExpression.Operator.CONDITIONAL_AND) == yes; long most = all ? Long.MAX_VALUE : 0; for (Expression one : FlowCode.operands(i)) most = all ? Math.min(most, said(one, yes, list)) : Math.max(most, said(one, yes, list)); return most; }
    if (rank != FlowCode.EQUAL && rank != FlowCode.COMPARE || i.hasExtendedOperands()) return Long.MAX_VALUE; boolean turned = isAsked(i.getRightOperand(), "size", list); if (!turned && !isAsked(i.getLeftOperand(), "size", list)) return Long.MAX_VALUE; Long to = Code.whole(turned ? i.getLeftOperand() : i.getRightOperand()); if (to == null) return Long.MAX_VALUE;
    InfixExpression.Operator own = turned && rank == FlowCode.COMPARE ? FlowSame.turned(i.getOperator()) : i.getOperator(); return switch (yes ? own.toString() : FlowCode.opposite(own)) { case "==", "<=" -> to; case "<" -> to - 1; default -> Long.MAX_VALUE; };
  }
  /** The value of a variable that never gets another one. */
  private static Expression kept(Expression e) { IVariableBinding v = Code.bare(e) instanceof SimpleName ? Code.variable(e) : null; return v != null && !v.isField() && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal()) && ((CompilationUnit) e.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f ? Code.bare(f.getInitializer()) : null; }
  private static boolean isAsked(Expression e, String name, Expression list) { if (kept(e) instanceof MethodInvocation made) e = made; return Code.bare(e) instanceof MethodInvocation m && m.getName().getIdentifier().equals(name) && m.arguments().isEmpty() && m.getExpression() != null && FlowSame.is(m.getExpression(), list); }
}
