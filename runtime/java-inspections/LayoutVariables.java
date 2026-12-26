import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Variables and the places where they get their values. */
final class LayoutVariables {
  private final Report r; private final LayoutHelp h;
  LayoutVariables(LayoutHelp help) { h = help; r = h.r; }
  private static final String JOIN = "JoinDeclarationAndAssignmentJava";
  private static boolean isTo(Assignment a, IVariableBinding v) { return a != null && Code.bare(a.getLeftHandSide()) instanceof SimpleName n && v.isEqualTo(n.resolveBinding()); }

  /** A declaration whose variable gets its value only in a later statement. */
  void join(VariableDeclarationStatement n) {
    if (!r.on(JOIN)) return; List<Statement> all = Code.siblings(n); int at = all.indexOf(n); if (at < 0) return; List<?> parts = n.fragments();
    for (int i = 0; i < parts.size(); i++) {
      VariableDeclaration v = (VariableDeclaration) parts.get(i); IVariableBinding own = v.resolveBinding(); if (own == null) continue; int next = at + 1; while (next < all.size() && Code.uses(all.get(next), own).isEmpty()) next++;
      if (next == all.size() || !isTo(LayoutConditions.assignment(all.get(next)), own) || !Code.uses(LayoutConditions.assignment(all.get(next)).getRightHandSide(), own).isEmpty() || next > at + 1 && v.getInitializer() != null && !LayoutPure.isIdleValue(h, v.getInitializer())) continue; Assignment a = LayoutConditions.assignment(all.get(next)); if (parts.subList(i + 1, parts.size()).stream().anyMatch(x -> !Code.uses(a.getRightHandSide(), ((VariableDeclaration) x).resolveBinding()).isEmpty())) continue; boolean isQuiet = a.getOperator() != Assignment.Operator.ASSIGN || next + 1 < all.size() && isTo(LayoutConditions.assignment(all.get(next + 1)), own);
      int from = i == 0 ? n.getStartPosition() : v.getStartPosition(), to = i == parts.size() - 1 ? Code.end(n) : Code.end(v); String message = "'" + v.getName().getIdentifier() + "' can be declared where it gets its value"; Report.Problem p = r.add(JOIN, from, to, message), q = r.add(JOIN, a, message); if (isQuiet) { p.offered(); q.offered(); } if (!joined(p, n, i, all.subList(at + 1, next), a)) continue; joined(q, n, i, all.subList(at + 1, next), a);
    }
  }
  /** Whether a value is the same behind some statements. */
  private static boolean isSteady(Expression value, List<Statement> between) {
    if (value.resolveConstantExpressionValue() != null) return true; boolean[] odd = { false }, field = { false }, touched = { false }; List<IVariableBinding> read = new ArrayList<>();
    value.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { odd[0] |= n instanceof MethodInvocation || n instanceof SuperMethodInvocation || n instanceof ClassInstanceCreation || n instanceof ArrayAccess || n instanceof LambdaExpression || n instanceof Assignment || n instanceof PostfixExpression; if (n instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v) { read.add(v); field[0] |= v.isField(); } } });
    for (Statement s : between) s.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { touched[0] |= !(n instanceof EmptyStatement); odd[0] |= field[0] && (n instanceof MethodInvocation || n instanceof SuperMethodInvocation || n instanceof ClassInstanceCreation); if (n instanceof SimpleName x && !x.isDeclaration() && Code.isWritten(x)) for (IVariableBinding v : read) odd[0] |= v.isEqualTo(x.resolveBinding()); } });
    return !touched[0] || !odd[0];
  }
  private boolean joined(Report.Problem p, VariableDeclarationStatement n, int i, List<Statement> between, Assignment a) {
    String name = "Join declaration and assignment", in = h.indent(n); List<?> parts = n.fragments(); VariableDeclaration v = (VariableDeclaration) parts.get(i); IVariableBinding own = v.resolveBinding(); Expression old = v.getInitializer(), value = a.getRightHandSide(); boolean compound = a.getOperator() != Assignment.Operator.ASSIGN; int last = parts.size() - 1;
    for (Object x : parts) if (x != v && !Code.uses((ASTNode) x, own).isEmpty()) return false; List<String> left = new ArrayList<>(); if (compound ? old == null : !LayoutPure.effects(h, old, in, left) || !left.isEmpty() && i > 0 && i < last) return false; String code = r.text(value), type = null;
    if (compound) { if (!isSteady(old, between)) return false; code = with(old, value, a.getOperator(), own.getType()); }
    if (n.getType().isVar()) { if (!LayoutTypes.isNamed(own.getType())) return false; if (own.getType().isParameterizedType() || Code.type(value) == null || !Code.type(value).isEqualTo(own.getType())) type = LayoutTypes.text(own.getType(), n); }
    String head = type == null ? h.head(n.modifiers(), n.getType(), v) : (n.modifiers().isEmpty() ? "" : r.text(n.getStartPosition(), n.getType().getStartPosition())) + type; List<Comment> lost = new ArrayList<>(); Statement at = (Statement) Code.above(a);
    if (parts.size() == 1) {
      lost.addAll(compound ? h.lost(n.getStartPosition(), Code.end(n), old.getStartPosition(), Code.end(old)) : h.comments(n.getStartPosition(), Code.end(n))); int from = n.getStartPosition(), to = Code.end(n);
      if (left.isEmpty()) { while (to < r.text.length() && (r.text.charAt(to) == ' ' || r.text.charAt(to) == '\t')) to++; if (h.startsLine(from) && h.endsLine(to)) { from = h.lineStart(from); to = Math.min(r.text.length(), r.text.indexOf('\n', to) < 0 ? r.text.length() : r.text.indexOf('\n', to) + 1); } } p.fix(name, from, to, String.join(h.line(n), left));
    } else if (i == 0) { int to = ((ASTNode) parts.get(1)).getStartPosition(); lost.addAll(h.lost(v.getStartPosition(), to, compound ? old.getStartPosition() : 0, compound ? Code.end(old) : 0)); if (!left.isEmpty()) p.fix(name, n.getStartPosition(), n.getStartPosition(), String.join(h.line(n), left) + h.line(n)); p.fix(name, v.getStartPosition(), to, ""); }
    else { int from = Code.end((ASTNode) parts.get(i - 1)); lost.addAll(h.lost(from, Code.end(v), compound ? old.getStartPosition() : 0, compound ? Code.end(old) : 0)); p.fix(name, from, Code.end(v), ""); if (!left.isEmpty()) p.fix(name, Code.end(n), Code.end(n), h.line(n) + String.join(h.line(n), left)); }
    lost.addAll(h.comments(a.getStartPosition(), value.getStartPosition())); h.before(p, name, at, lost); p.fix(name, a, head + " " + v.getName().getIdentifier() + " = " + code); return true;
  }
  /** What "old op= value" gives, with a cast where the assignment has a hidden one. */
  private String with(Expression old, Expression value, Assignment.Operator o, ITypeBinding type) {
    String sign = o.toString().substring(0, o.toString().length() - 1); InfixExpression.Operator infix = InfixExpression.Operator.toOperator(sign); int rank = Intentions.rank(infix); ITypeBinding other = Code.type(value); boolean fits = !type.isPrimitive() || other == null || order(other) <= Math.max(order(type), 2) && (order(type) >= 2 || old.resolveConstantExpressionValue() != null && value.resolveConstantExpressionValue() != null) || Code.isPrimitive(type, "boolean");
    if (fits && (Code.isWholeValue(old, 0) && sign.equals("+") && Code.isNumber(other) || Code.isWholeValue(old, 1) && sign.equals("*") && Code.isNumber(other) || Boolean.TRUE.equals(Code.truth(old)) && sign.equals("&") || Boolean.FALSE.equals(Code.truth(old)) && sign.equals("|"))) return r.text(Code.bare(value));
    String code = LayoutCode.in(r, old, rank) + " " + sign + " " + LayoutCode.in(r, value, rank + 1); return fits ? code : "(" + type.getName() + ") (" + code + ")";
  }
  private static int order(ITypeBinding t) { return switch (t.getName()) { case "byte", "short", "char" -> 1; case "long" -> 3; case "float" -> 4; case "double" -> 5; default -> 2; }; }
}
