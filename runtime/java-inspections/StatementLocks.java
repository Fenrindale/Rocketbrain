import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections of "synchronized" statements: locks that other threads may not share, and blocks without code. */
final class StatementLocks {
  private final Report r; private final StatementText t;
  StatementLocks(StatementText text) { t = text; r = text.r; }

  void look(SynchronizedStatement n) {
    Expression on = Code.bare(n.getExpression()); IVariableBinding v = Code.variable(on); if (n.getBody().statements().isEmpty()) empty(n);
    if (v != null && v.isField() && !Modifier.isFinal(v.getModifiers()) && !v.isEnumConstant()) { Report.Problem p = r.add("SynchronizeOnNonFinalField", on, "The lock '" + v.getName() + "' is a field that can get another object"); settled(p, v); }
    if (v != null && !v.isField() && r.on("SynchronizationOnLocalVariableOrMethodParameter") && !isShared(n, v)) r.add("SynchronizationOnLocalVariableOrMethodParameter", on, "The lock '" + v.getName() + "' is a " + (v.isParameter() ? "parameter" : "local variable") + ": other threads may hold another object");
    SimpleName asked = on instanceof MethodInvocation m ? m.getName() : on instanceof SuperMethodInvocation m ? m.getName() : null; if (asked != null && asked.getIdentifier().equals("getClass") && (on instanceof MethodInvocation m ? m.arguments() : ((SuperMethodInvocation) on).arguments()).isEmpty()) r.add("SynchronizationOnGetClass", asked, "'getClass()' gives another lock in a subclass");
  }
  private void empty(SynchronizedStatement n) {
    Report.Problem p = r.add("EmptySynchronizedStatement", n.getStartPosition(), n.getStartPosition() + 12, "The 'synchronized' block is empty"); String title = "Remove unnecessary 'synchronized'", words = t.saved(n.getStartPosition(), Code.end(n), t.indent(n)).stripTrailing(); if (!StatementText.isListed(n)) p.fix(title, n, t.block(words, t.indent(n))); else t.leave(p, title, n, words);
  }
  /** Other files can write a field that they see, so only one that this file has for itself becomes final here. */
  private void settled(Report.Problem p, IVariableBinding v) {
    boolean alone = Modifier.isPrivate(v.getModifiers()); for (ITypeBinding in = v.getDeclaringClass(); in != null && !alone; in = in.getDeclaringClass()) alone = Modifier.isPrivate(in.getModifiers()) || in.isLocal() || in.isAnonymous(); if (!alone || Modifier.isVolatile(v.getModifiers())) return;
    if (!(r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof FieldDeclaration n) || n.fragments().size() > 1 || f.getExtraDimensions() > 0) return; List<?> members = n.getParent() instanceof AbstractTypeDeclaration t ? t.bodyDeclarations() : n.getParent() instanceof AnonymousClassDeclaration a ? a.bodyDeclarations() : List.of();
    if (DeclarationFields.canBeFinal(members, f, v, Code.uses(r.unit, v))) new DeclarationEdits(r).makeFinal(p, n, f);
  }
  /** Whether a local variable only stands for a field or for what a method gives, or comes from the code around a lambda. */
  private boolean isShared(SynchronizedStatement n, IVariableBinding v) {
    ASTNode made = r.unit.findDeclaringNode(v); if (made == null || Code.body(made) != Code.body(n) && !(made.getParent() == Code.body(n))) return true; if (!(made instanceof VariableDeclarationFragment f) || v.isParameter()) return false; Expression first = f.getInitializer(); if (first != null && !isGiven(first)) return false;
    boolean given = first != null; for (SimpleName use : Code.uses(Code.body(n), v)) if (Code.isSet(use)) { if (!isGiven(((Assignment) Code.outmost(use).getParent()).getRightHandSide())) return false; given = true; } return given;
  }
  private static boolean isGiven(Expression e) { IVariableBinding v = e instanceof ParenthesizedExpression ? null : Code.variable(e); return e instanceof MethodInvocation || e instanceof SuperMethodInvocation || v != null && v.isField(); }
}
