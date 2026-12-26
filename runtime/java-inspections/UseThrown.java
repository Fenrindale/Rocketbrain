import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Exceptions that are made or handed out and then thrown away instead of thrown. */
final class UseThrown extends ASTVisitor {
  private static final String ID = "ThrowableNotThrown", THROWABLE = "java.lang.Throwable";
  private final Report r; private final boolean isOn;
  UseThrown(Report report) { r = report; isOn = r.on(ID); }

  @Override public boolean visit(ClassInstanceCreation n) { if (isOn && Code.isA(n.resolveTypeBinding(), THROWABLE) && isDropped(n, true)) insert(r.add(ID, n.getType(), "This exception is made and never thrown"), n); return true; }
  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = isOn ? Code.method(n) : null; if (m == null) return true; m = m.getMethodDeclaration(); ITypeBinding result = m.getReturnType(); boolean isStatic = Modifier.isStatic(m.getModifiers());
    if (result.isTypeVariable() || !Code.isA(result, THROWABLE) || !isStatic && Code.isA(m.getDeclaringClass(), THROWABLE) || !isDropped(n, true) || neverReturns(m)) return true; insert(r.add(ID, n.getName(), "'" + m.getName() + "()' hands out an exception that is never thrown"), n); return true;
  }
  /** Whether a method only throws, so that nobody waits for its result. What can't be seen of a method that nothing overrides counts as such. */
  private boolean neverReturns(IMethodBinding m) {
    if (!Modifier.isStatic(m.getModifiers()) && !Modifier.isPrivate(m.getModifiers()) && !Modifier.isFinal(m.getModifiers()) && !Modifier.isFinal(m.getDeclaringClass().getModifiers()) || Modifier.isNative(m.getModifiers())) return false; if (m.getDeclaringClass().isRecord() && m.isSyntheticRecordMethod()) return false;
    return !(r.unit.findDeclaringNode(m) instanceof MethodDeclaration d) || d.getBody() != null && onlyThrows(d.getBody());
  }
  private static boolean onlyThrows(Statement s) {
    if (s instanceof ThrowStatement) return true; if (!(s instanceof Block b)) return false;
    for (Statement one : Code.list(b)) { if (onlyThrows(one)) return true; if (!(one instanceof IfStatement i) || !onlyThrows(i.getThenStatement())) return false; if (i.getElseStatement() != null) return onlyThrows(i.getElseStatement()); } return false;
  }
  /** Whether nothing is made of a value or of what comes out of it. deep: a variable that keeps it is looked at too. */
  private boolean isDropped(Expression e, boolean deep) {
    ASTNode at = e; for (ASTNode up = at.getParent(); up != null; at = up, up = up.getParent()) {
      if (UseCode.isAlone((Expression) at)) return true; if (up instanceof YieldStatement) { up = Code.around(up, SwitchExpression.class); if (up == null) return false; continue; } if (up instanceof Statement) return up instanceof SynchronizedStatement || up instanceof SwitchStatement;
      if (up instanceof VariableDeclarationFragment d) { IVariableBinding v = d.resolveBinding(); return deep && v != null && !v.isField() && Code.uses(Code.around(d.getParent(), Block.class), v).stream().allMatch(one -> isDropped(one, false)); }
      if (up instanceof MethodInvocation m) { if (m.getExpression() != at || Code.type(m) == null || Code.isPrimitive(Code.type(m), "void")) return false; } else if (!(up instanceof Expression) || up instanceof Assignment || up instanceof ClassInstanceCreation || up instanceof SuperMethodInvocation || up instanceof LambdaExpression || up instanceof Annotation) return false;
    } return false;
  }
  /** "throw" can stand in front of the last statement of a block. */
  private void insert(Report.Problem p, Expression e) {
    if (!(e.getParent() instanceof ExpressionStatement || e.getParent() instanceof YieldStatement y && y.isImplicit())) return; Statement s = (Statement) e.getParent(); List<?> all = s.getParent() instanceof SwitchExpression w ? w.statements() : Code.siblings(s); int at = all.indexOf(s);
    if (s.getParent() instanceof IfStatement i && i.getThenStatement() == s && i.getElseStatement() != null || at + 1 < all.size() && !(at > 0 && all.get(at - 1) instanceof SwitchCase c && c.isSwitchLabeledRule())) return; p.fix("Insert 'throw '", s.getStartPosition(), s.getStartPosition(), "throw ");
  }
}
