import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Where a statement leads: on to the next one, out of a loop, or nowhere. */
final class StatementFlow {
  private StatementFlow() {}

  static boolean isConstant(Expression e, boolean value) { return e != null && e.resolveConstantExpressionValue() instanceof Boolean b && b == value; }
  /** Whether a variable has the same value all the time. In a method with errors the engine calls every variable effectively final, so a second value is looked for here. */
  static boolean isKept(ASTNode place, IVariableBinding v) {
    if (Modifier.isFinal(v.getModifiers())) return true; if (v.isField() || !v.isEffectivelyFinal()) return false; IVariableBinding own = v.getVariableDeclaration(); ASTNode at = ((CompilationUnit) place.getRoot()).findDeclaringNode(own);
    return at instanceof VariableDeclarationFragment f && f.getInitializer() == null && !(f.getParent() instanceof Pattern) || Code.uses(at == null ? place.getRoot() : Code.body(at), own).stream().noneMatch(Code::isWritten);
  }
  /** Whether a call or an assignment stands alone, also behind the arrow of a switch. */
  static boolean isAlone(Expression e) { ASTNode up = Code.outmost(e).getParent(); return up instanceof ExpressionStatement || up instanceof YieldStatement y && y.isImplicit() && y.getParent() instanceof SwitchStatement; }
  /** Whether the code behind a statement can be reached, as a reader says who knows the constants of an enum. A "for" without a condition counts as one that ends. */
  static boolean ends(Statement s) { return ends(s, true); }
  /** The same for the compiler, to whom an enum may get more constants and System.exit() is a call like all others. */
  static boolean completes(Statement s) { return ends(s, false); }
  private static boolean ends(Statement s, boolean known) {
    if (s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof YieldStatement y && !y.isImplicit()) return false; if (s instanceof ExpressionStatement e) return !known || !Code.calls(e.getExpression(), "java.lang.System", "exit");
    if (s instanceof Block b) { for (Statement one : Code.list(b)) if (!ends(one, known)) return false; return true; } if (s instanceof LabeledStatement l) return ends(l.getBody(), known) || isLeft(l); if (s instanceof SynchronizedStatement y) return ends(y.getBody(), known);
    if (s instanceof IfStatement i) return isConstant(i.getExpression(), true) ? ends(i.getThenStatement(), known) : isConstant(i.getExpression(), false) || i.getElseStatement() == null || ends(i.getThenStatement(), known) || ends(i.getElseStatement(), known);
    if (Code.isLoop(s)) return (stops(s) || known && s instanceof ForStatement f && f.getExpression() == null) && (known || !(s instanceof DoStatement d) || completes(d.getBody()) || isRepeated(d)) || isLeft(s);
    if (s instanceof TryStatement t) { if (t.getFinally() != null && !ends(t.getFinally(), known)) return false; boolean ends = ends(t.getBody(), known); for (Object item : t.catchClauses()) ends |= ends(((CatchClause) item).getBody(), known); return ends; }
    if (s instanceof SwitchStatement w) {
      boolean all = false, arrows = false, last = true; for (Object item : w.statements()) if (item instanceof SwitchCase c) { all |= isDefault(c); arrows |= c.isSwitchLabeledRule(); } if (!all && (arrows || !known || !hasAll(w)) || isEnded(w)) return true;
      for (Object item : w.statements()) if (item instanceof SwitchCase) { if (!arrows) last = true; } else { boolean ends = ends((Statement) item, known); if (arrows && ends) return true; last &= ends; } return !arrows && last;
    }
    return true;
  }
  /** Whether the condition of a loop can end it. */
  static boolean stops(Statement loop) { Expression test = loop instanceof WhileStatement w ? w.getExpression() : loop instanceof DoStatement d ? d.getExpression() : loop instanceof ForStatement f ? f.getExpression() : null; return loop instanceof EnhancedForStatement || test != null && !isConstant(test, true); }
  /** Whether an old switch has as many labels as its enum has constants. */
  private static boolean hasAll(SwitchStatement s) {
    ITypeBinding type = Code.type(s.getExpression()); if (type == null || !type.isEnum()) return false; int labels = 0, all = 0; for (Object item : s.statements()) if (item instanceof SwitchCase) labels++; for (IVariableBinding f : type.getErasure().getDeclaredFields()) if (f.isEnumConstant()) all++; return all > 0 && labels == all;
  }
  static boolean isDefault(SwitchCase c) { if (c.isDefault()) return true; for (Object label : c.expressions()) if (label instanceof CaseDefaultExpression) return true; return false; }
  private static abstract class Own extends ASTVisitor { @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }
  /** The statement that a "break" or a "continue" is for: the one with its label, or the next loop around (for "break" also a switch). */
  static Statement target(Statement jump) {
    SimpleName label = jump instanceof BreakStatement b ? b.getLabel() : ((ContinueStatement) jump).getLabel();
    for (ASTNode up = jump.getParent(); up != null && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression); up = up.getParent()) {
      if (label == null) { if (Code.isLoop(up) || jump instanceof BreakStatement && up instanceof SwitchStatement) return (Statement) up; continue; }
      if (up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier())) { Statement in = l; while (jump instanceof ContinueStatement && in instanceof LabeledStatement next) in = next.getBody(); return in; }
    }
    return null;
  }
  /** Whether a "break" leaves a statement, or more than it. */
  static boolean isLeft(Statement s) { boolean[] left = { false }; s.accept(new Own() { @Override public boolean visit(BreakStatement n) { left[0] |= Common.isIn(s, target(n)); return false; } }); return left[0]; }
  /** Whether a "break" for a statement stands in it, but not between two places. */
  static boolean isLeft(Statement s, int from, int to) { boolean[] left = { false }; s.accept(new Own() { @Override public boolean visit(BreakStatement n) { left[0] |= target(n) == s && (n.getStartPosition() < from || n.getStartPosition() >= to); return false; } }); return left[0]; }
  private static boolean isEnded(SwitchStatement s) { boolean[] left = { false }; s.accept(new Own() { @Override public boolean visit(BreakStatement n) { left[0] |= StatementRules.past(n) == s; return false; } }); return left[0]; }
  /** Whether a "continue" starts a loop again, or one around it. */
  static boolean isRepeated(Statement loop) { boolean[] again = { false }; loop.accept(new Own() { @Override public boolean visit(ContinueStatement n) { again[0] |= Common.isIn(loop, target(n)); return false; } }); return again[0]; }
  /** Whether nothing but an exception ends a loop. */
  static boolean isEndless(Statement loop) {
    Expression test = loop instanceof WhileStatement w ? w.getExpression() : loop instanceof DoStatement d ? d.getExpression() : loop instanceof ForStatement f ? f.getExpression() : null; if (!isConstant(test, true) || ends(loop)) return false; boolean[] left = { false };
    loop.accept(new Own() {
      @Override public boolean visit(ReturnStatement n) { left[0] = true; return false; } @Override public boolean visit(YieldStatement n) { left[0] |= !Common.isIn(Code.around(n, SwitchExpression.class), loop) && !n.isImplicit(); return true; }
      @Override public boolean visit(ContinueStatement n) { Statement to = target(n); left[0] |= to != loop && Common.isIn(loop, to); return false; }
      @Override public boolean visit(MethodInvocation n) { left[0] |= Code.calls(n, "java.lang.System", "exit") || Code.calls(n, "java.lang.Runtime", "exit"); return true; }
    });
    return !left[0];
  }

  /** What comes behind a statement: a jump, or the loop, method or lambda that is over then. Null when other code follows. */
  static ASTNode next(Statement s) {
    for (ASTNode at = s; ; ) {
      ASTNode up = at.getParent(); if (up instanceof MethodDeclaration || up instanceof LambdaExpression || Code.isLoop(up)) return up;
      if (up instanceof Block || up instanceof SwitchStatement) { List<?> all = up instanceof Block b ? b.statements() : ((SwitchStatement) up).statements(); int i = all.indexOf(at); if (i < all.size() - 1 && !(i > 0 && all.get(i - 1) instanceof SwitchCase c && c.isSwitchLabeledRule())) return all.get(i + 1) instanceof Statement next && (next instanceof ReturnStatement || next instanceof ThrowStatement || next instanceof BreakStatement || next instanceof ContinueStatement) ? next : null; }
      else if (!(up instanceof IfStatement || up instanceof LabeledStatement)) return null; at = up;
    }
  }
  /** The method, lambda or loop whose code is over when a statement is, or null. */
  static ASTNode closed(Statement s, boolean noThen) {
    for (ASTNode at = s; ; ) {
      ASTNode up = at.getParent(); if (up instanceof MethodDeclaration || up instanceof LambdaExpression || Code.isLoop(up)) return up;
      if (up instanceof Block b) { if (b.statements().get(b.statements().size() - 1) != at) return null; } else if (up instanceof SwitchStatement w) { List<?> all = w.statements(); int i = all.indexOf(at); if (i != all.size() - 1 && !(i > 0 && all.get(i - 1) instanceof SwitchCase c && c.isSwitchLabeledRule())) return null; }
      else if (up instanceof TryStatement t) { if (t.getFinally() == at) return null; } else if (up instanceof IfStatement i) { if (noThen && i.getElseStatement() != null && i.getThenStatement() == at) return null; } else if (!(up instanceof CatchClause || up instanceof LabeledStatement || up instanceof SynchronizedStatement)) return null;
      at = up;
    }
  }
}
