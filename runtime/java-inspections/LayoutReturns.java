import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** A "return" at the end of a method that could stand where its value is computed. */
final class LayoutReturns {
  private final Report r; private final LayoutHelp h;
  LayoutReturns(LayoutHelp help) { h = help; r = h.r; }

  /** The changes for one "return": the places that return now, and those where the variable is only read by it. */
  private final class Move {
    final IVariableBinding v; final ITypeBinding wanted; final List<Assignment> set = new ArrayList<>(); final List<Statement> replaced = new ArrayList<>(), removed = new ArrayList<>(); final List<Block> ends = new ArrayList<>(); boolean isOdd;
    Move(IVariableBinding v, ITypeBinding wanted) { this.v = v; this.wanted = wanted; }

    /** Whether nothing gets to the place behind a statement any more. */
    boolean before(Statement s) {
      if (s == null) return false; if (s instanceof EmptyStatement) return before(Code.before(s)); if (Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && a.getLeftHandSide() instanceof SimpleName n && v.isEqualTo(n.resolveBinding())) { ITypeBinding t = Code.type(a.getRightHandSide()); if (t == null || !t.isAssignmentCompatible(wanted)) return false; set.add(a); return true; }
      if (Code.leaves(s) && !(s instanceof IfStatement) && !(s instanceof Block)) return true; if (s instanceof Block b) return last(b); if (s instanceof IfStatement i) { boolean yes = branch(i.getThenStatement()), no = i.getElseStatement() != null && branch(i.getElseStatement()); return yes && no; }
      if (Code.isLoop(s)) { breaks(s, Code.loopBody(s), null); Expression test = s instanceof WhileStatement w ? w.getExpression() : s instanceof ForStatement f ? f.getExpression() : s instanceof DoStatement d ? d.getExpression() : null; return !(s instanceof EnhancedForStatement) && (test == null || Boolean.TRUE.equals(test.resolveConstantExpressionValue())); }
      if (s instanceof LabeledStatement l) { breaks(l.getBody(), l.getBody(), l.getLabel().getIdentifier()); return l.getBody() instanceof Block b ? end(b) : before(l.getBody()); }
      if (s instanceof SwitchStatement w) { if (w.statements().isEmpty() || w.statements().get(0) instanceof SwitchCase c && c.isSwitchLabeledRule()) return false; breaks(w, w, null); Statement last = (Statement) w.statements().get(w.statements().size() - 1); boolean all = false; for (Object x : w.statements()) all |= x instanceof SwitchCase c && c.isDefault(); return !(last instanceof SwitchCase) && before(last) && all; }
      if (!(s instanceof TryStatement t)) return false; if (t.getFinally() != null && !Code.uses(t.getFinally(), v).isEmpty()) { isOdd = true; return false; } boolean isTop = Code.after(t) instanceof ReturnStatement; int known = count(); boolean done = last(t.getBody()); for (Object x : t.catchClauses()) done &= last(((CatchClause) x).getBody());
      boolean isShut = isTop; for (Object x : t.catchClauses()) isShut &= last(((CatchClause) x).getBody(), false); if ((count() > known || isShut) && !last(t.getBody(), false)) { ends.add(t.getBody()); done = true; for (Object x : t.catchClauses()) done &= last(((CatchClause) x).getBody(), false); } return done;
    }
    int count() { return set.size() + replaced.size() + removed.size(); }
    private boolean branch(Statement s) { return before(s); }
    private boolean last(Block b) { return !b.statements().isEmpty() && before((Statement) b.statements().get(b.statements().size() - 1)); }
    /** The same question without another entry in the lists. */
    private boolean last(Block b, boolean write) { int a = set.size(), c = replaced.size(), d = removed.size(), e = ends.size(); boolean done = last(b); if (!write) { cut(set, a); cut(replaced, c); cut(removed, d); cut(ends, e); } return done; }
    private void cut(List<?> all, int size) { while (all.size() > size) all.remove(all.size() - 1); }
    private boolean end(Block b) { if (!last(b)) ends.add(b); return true; }
    /** Every "break" out of a statement goes to the "return": it can be one. */
    private void breaks(Statement whole, Statement in, String label) {
      List<BreakStatement> all = new ArrayList<>(); String own = label != null ? label : whole.getParent() instanceof LabeledStatement l ? l.getLabel().getIdentifier() : null; in.accept(new ASTVisitor() {
        @Override public boolean visit(BreakStatement n) { if (n.getLabel() != null ? n.getLabel().getIdentifier().equals(own) && label != null : label == null && target(n) == whole) all.add(n); return false; }
        @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
      });
      for (BreakStatement n : all) if (Code.before(n) instanceof Statement p && !(p instanceof SwitchCase) && before(p)) removed.add(n); else replaced.add(n);
    }
    private ASTNode target(ASTNode n) { ASTNode up = n.getParent(); while (up != null && !Code.isLoop(up) && !(up instanceof SwitchStatement) && !(up instanceof SwitchExpression)) up = up.getParent(); return up; }
  }

  void check(ReturnStatement n) {
    if (!r.on("ReturnSeparatedFromComputation") || n.getExpression() == null || !(Code.bare(n.getExpression()) instanceof SimpleName x) || !(x.resolveBinding() instanceof IVariableBinding v) || v.isField() || Code.before(n) == null) return; ITypeBinding wanted = LayoutConditions.wanted(n); if (wanted == null) return;
    if (isGrown(n, v)) return; Move m = new Move(v, wanted); boolean done = false; Statement before = Code.before(n); if (before instanceof Block b) done = m.end(b); else done = m.before(before); if (m.isOdd || isCaught(n, m) || m.count() + m.ends.size() == 0) return; ASTNode own = r.unit.findDeclaringNode(v), body = Code.body(n); if (own == null || body == null) return;

    String name = "Move 'return' closer to computation of the value of '" + v.getName() + "'"; Report.Problem p = r.add("ReturnSeparatedFromComputation", n.getStartPosition(), h.end(n), "'" + v.getName() + "' could be returned where it gets its value"); if (Code.uses(body, v).isEmpty()) return;
    // Without the places that return now the variable may only hold its first value, or nobody may need it.
    Set<ASTNode> gone = new HashSet<>(); for (Assignment a : m.set) gone.add(a.getLeftHandSide()); if (done) gone.add(n.getExpression()); List<SimpleName> left = new ArrayList<>(); for (SimpleName u : Code.uses(body, v)) if (!u.isDeclaration() && !gone.contains(Code.outmost(u))) left.add(u);
    VariableDeclarationStatement d = own instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s ? s : null; Expression first = d == null ? null : ((VariableDeclaration) own).getInitializer(); boolean isPlain = first != null && isPlain(first, body) && !(Code.isNull(first) && wanted.isPrimitive()) && left.stream().allMatch(u -> Code.above(u) instanceof ReturnStatement);
    String value = isPlain ? typed(first, v.getType(), wanted) : v.getName(); if (isPlain) for (SimpleName u : left) p.fix(name, u, value);
    for (Assignment a : m.set) { p.fix(name, a.getStartPosition(), a.getRightHandSide().getStartPosition(), "return " + comments(a)); String cast = cast(a.getRightHandSide(), v.getType(), wanted); if (cast != null) { p.fix(name, a.getRightHandSide(), cast); } }
    for (Statement s : m.replaced) p.fix(name, s, "return " + value + ";"); for (Statement s : m.removed) remove(p, name, s); for (Block b : m.ends) { int at = Code.end(b) - 1, from = at; while (from > 0 && Character.isWhitespace(r.text.charAt(from - 1))) from--; String in = h.indent(b); p.fix(name, from, at, h.end + in + h.step() + "return " + value + ";" + h.end + in); }
    if (done) remove(p, name, n); if (d == null || !isPlain && !left.isEmpty() || m.replaced.size() + m.ends.size() > 0 && !isPlain) return; if (first != null && !isPlain && !(isBare(first) && LayoutPure.isIdleValue(h, first))) return;
    if (d.fragments().size() == 1) remove(p, name, d); else { int i = d.fragments().indexOf(own); int from = i == 0 ? own.getStartPosition() : Code.end((ASTNode) d.fragments().get(i - 1)), to = i == 0 ? ((ASTNode) d.fragments().get(1)).getStartPosition() : Code.end(own); if (h.comments(from, to).isEmpty()) p.fix(name, from, to, ""); }
  }
  /** Whether the block of the "return" gives the value to a variable on the way, be it the same one; only a variable of an inner block may do so. */
  private boolean isGrown(ReturnStatement n, IVariableBinding v) {
    ASTNode own = r.unit.findDeclaringNode(v), in = own == null ? null : own.getParent() instanceof VariableDeclarationStatement s ? s.getParent() : null; if (in == null && !(own instanceof SingleVariableDeclaration p && p.getParent() instanceof MethodDeclaration) && !(own != null && own.getParent() instanceof LambdaExpression) || n.getParent() instanceof SwitchStatement w && w.statements().get(w.statements().size() - 1) != n) return true; if (in instanceof Block b && b.getParent() instanceof Statement || in instanceof Block c && c.getParent() instanceof CatchClause) return false;
    for (Object x : Code.siblings(n)) if (Code.expression((Statement) x) instanceof Assignment a && Code.variable(a.getLeftHandSide()) instanceof IVariableBinding to && !to.isField() && !Code.uses(a.getRightHandSide(), v).isEmpty()) return true; return false;
  }
  /** Whether something that goes wrong on the way to the "return" leads to code that reads the variable. */
  private boolean isCaught(ReturnStatement n, Move m) {
    IVariableBinding v = m.v; ASTNode own = r.unit.findDeclaringNode(v), scope = own.getParent().getParent(); boolean goesOn = false; for (ASTNode at = n, up = n.getParent(); up != null && at != scope && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression); at = up, up = up.getParent()) {
      if (goesOn && Code.isLoop(up) && !Code.uses(up, v).isEmpty()) return true;
      if (goesOn && at instanceof Statement s) { List<Statement> all = Code.siblings(s); for (Statement x : all.subList(all.indexOf(s) + 1, all.size())) { if (isRead(x, v)) return true; if (Code.leaves(x)) { goesOn = false; break; } } }
      if (up instanceof TryStatement t && t.getBody() == at && t.getFinally() != null && isRead(t.getFinally(), v)) return true;
      if (up instanceof TryStatement t && t.getBody() == at && m.set.stream().anyMatch(a -> a.getStartPosition() > t.getBody().getStartPosition())) { for (Object x : t.catchClauses()) { Block body = ((CatchClause) x).getBody(); if (isRead(body, v)) return true; goesOn |= !Code.leaves(body); } }
    }
    return false;
  }
  private static boolean isRead(ASTNode code, IVariableBinding v) { return Code.uses(code, v).stream().anyMatch(x -> !Code.isSet(x)); }
  private String comments(Assignment a) { StringBuilder out = new StringBuilder(); for (Comment c : h.comments(a.getStartPosition(), a.getRightHandSide().getStartPosition())) out.append(c.isLineComment() ? "" : r.text(c) + " "); return out.toString(); }
  private void remove(Report.Problem p, String name, Statement s) {
    int from = s.getStartPosition(), to = Code.end(s); if (!h.comments(from, to).isEmpty()) return; if (h.startsLine(from) && h.endsLine(to)) { from = h.lineStart(from); to = r.text.indexOf('\n', to) < 0 ? r.text.length() : r.text.indexOf('\n', to) + 1; } else if (h.startsLine(from)) while (to < r.text.length() && r.text.charAt(to) == ' ') to++; else while (from > 0 && r.text.charAt(from - 1) == ' ') from--; p.fix(name, from, to, "");
  }
  /** Whether code behind a place may give a field another value. */
  private static boolean isTouched(ASTNode body, int from) {
    boolean[] found = { false }; body.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n.getStartPosition() > from && (n instanceof MethodInvocation m && !LayoutPure.isPure(m.resolveMethodBinding()) || n instanceof SuperMethodInvocation || n instanceof ClassInstanceCreation || n instanceof SynchronizedStatement || n instanceof SimpleName s && Code.isWritten(s) && Code.variable(s) != null && Code.variable(s).isField()); } }); return found[0];
  }
  /** A first value that is the same at every later place. */
  private static boolean isPlain(Expression whole, ASTNode body) {
    Expression e = Code.bare(whole); if (e instanceof PrefixExpression p) return Code.bare(p.getOperand()) instanceof NumberLiteral; if (e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral) return true;
    IVariableBinding v = e instanceof Name || e instanceof FieldAccess ? Code.variable(e) : null; if (v == null) return false; Expression from = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? Code.bare(f.getExpression()) : null; if (from != null && !(from instanceof ThisExpression) && !(from instanceof Name n && n.resolveBinding() instanceof ITypeBinding) && !isPlain(from, body)) return false;
    return (v.isField() ? v.isEnumConstant() || v.getDeclaringClass() == null || (Modifier.isFinal(v.getModifiers()) || !Modifier.isVolatile(v.getModifiers()) && !isTouched(body, Code.end(whole))) : Code.uses(body, v).stream().noneMatch(u -> !u.isDeclaration() && Code.isWritten(u)));
  }
  /** A value that only names something: a declaration that computes more stays, even when nobody needs it. */
  private static boolean isBare(Expression whole) { Expression e = Code.bare(whole); return whole.resolveConstantExpressionValue() != null || e instanceof NullLiteral || e instanceof Name || e instanceof FieldAccess || e instanceof SuperFieldAccess || e instanceof ThisExpression || e instanceof TypeLiteral; }
  private String typed(Expression e, ITypeBinding type, ITypeBinding wanted) { String cast = cast(e, type, wanted); return cast != null ? cast : r.text(Code.bare(e)); }
  /** The value with the type of the variable where the method would make something else of it. */
  private String cast(Expression e, ITypeBinding type, ITypeBinding wanted) { ITypeBinding t = Code.type(e); return t == null || !type.isPrimitive() || t.isEqualTo(type) || wanted.isPrimitive() ? null : "(" + type.getName() + ") " + LayoutCode.in(r, e, 14); }
}
