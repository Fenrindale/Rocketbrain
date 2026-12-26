import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Inspections of "try": catch blocks that repeat each other or throw on what they caught, jumps out of "finally", a close() that happens anyway. */
final class StatementTries {
  private final Report r; private final StatementText t;
  StatementTries(StatementText text) { t = text; r = text.r; }

  void look(TryStatement n) {
    if (n.getBody().statements().isEmpty()) r.add("EmptyTryBlock", n.getStartPosition(), n.getStartPosition() + 3, "The 'try' block is empty");
    List<CatchClause> all = clauses(n); for (int i = 0; i < all.size(); i++) { CatchClause c = all.get(i); if (r.on("CaughtExceptionImmediatelyRethrown")) rethrown(n, all, i); if (r.on("AssignmentToCatchBlockParameter")) written(c); if (i > 0 && r.level >= 7 && r.on("TryWithIdenticalCatches")) repeated(all, i); }
    if (!n.resources().isEmpty() && !n.getBody().statements().isEmpty() && r.on("RedundantExplicitClose")) closed(n, (Statement) n.getBody().statements().get(n.getBody().statements().size() - 1));
  }
  @SuppressWarnings("unchecked") static List<CatchClause> clauses(TryStatement n) { return n.catchClauses(); }
  private static List<Type> types(CatchClause c) { Type own = c.getException().getType(); if (!(own instanceof UnionType u)) return List.of(own); List<Type> all = new ArrayList<>(); for (Object item : u.types()) all.add((Type) item); return all; }
  private static boolean isBelow(Type a, Type b) { ITypeBinding x = a.resolveBinding(), y = b.resolveBinding(); return x != null && y != null && x.isSubTypeCompatible(y); }
  /** Whether one of the exceptions of a "catch" is a case of one of the other's. */
  private static boolean isBelow(CatchClause a, CatchClause b) { return types(a).stream().anyMatch(x -> types(b).stream().anyMatch(y -> isBelow(x, y))); }

  // ---- catch blocks that say the same
  private static boolean isSame(CatchClause a, CatchClause b) { StatementTwins twins = new StatementTwins(); twins.put(a.getException(), b.getException()); return twins.same(Code.list(a.getBody()), Code.list(b.getBody())) && !(StatementFlow.completes(a.getBody()) && StatementTwins.isMixed(Code.list(a.getBody()), true)); }
  private List<String> words(CatchClause c) { return t.comments(c.getStartPosition(), Code.end(c)).stream().map(one -> t.text(one).replaceAll("^/[/*]+|\\*+/$", "").strip()).toList(); }
  private void repeated(List<CatchClause> all, int at) {
    CatchClause c = all.get(at); IVariableBinding e = c.getException().resolveBinding(); if (e == null) return;
    for (int i = 0; i < at; i++) {
      CatchClause first = all.get(i); boolean said = words(c).equals(words(first)) || r.on("TryWithIdenticalCatches.!ignoreBlocksWithDifferentComments"); if (!said && !(first.getBody().statements().isEmpty() && c.getBody().statements().isEmpty())) continue;
      // What stands between them must not lose its exceptions to the one that moves.
      List<CatchClause> between = all.subList(i + 1, at); boolean up = between.stream().noneMatch(one -> isBelow(one, c)); if (!up && between.stream().anyMatch(one -> isBelow(first, one)) || !isSame(first, c)) continue;
      if (Code.uses(c.getBody(), e).stream().anyMatch(Code::isWritten)) return;
      List<Type> both = new ArrayList<>(types(first)); both.addAll(types(c)); List<String> names = new ArrayList<>(); for (Type one : both) if (both.stream().noneMatch(other -> other != one && isBelow(one, other) && !(isBelow(other, one) && both.indexOf(other) > both.indexOf(one)))) names.add(t.text(one));
      // One that catches all that its neighbour does stays as it is.
      CatchClause stays = up && !(between.isEmpty() && names.size() == types(c).size() && types(c).stream().allMatch(one -> names.contains(t.text(one)))) ? first : c, goes = stays == c ? first : c; int from = goes.getStartPosition(), end = Code.end(c.getException()); while (Character.isWhitespace(r.text.charAt(from - 1))) from--; String title = "Collapse 'catch' blocks";
      Report.Problem p = r.add("TryWithIdenticalCatches", c.getStartPosition(), t.closing(end - 1, c.getBody().getStartPosition()), "This 'catch' does the same as the one of '" + t.text(first.getException().getType()) + "'").fix(title, stays.getException().getType(), String.join(" | ", names)); if (!said) p.offered();
      // The words of the block that goes stand in front of the one that stays, when it says something else.
      List<String> kept = words(stays); String in = t.indent(goes), lost = said && words(goes).equals(kept) ? "" : t.saved(from, Code.end(goes), in).stripTrailing(); p.fix(title, from, Code.end(goes), lost.isEmpty() ? "" : t.end + in + t.ended(lost, Code.end(goes), in)); return;
    }
  }

  // ---- what happens to the caught exception
  private void rethrown(TryStatement n, List<CatchClause> all, int at) {
    CatchClause c = all.get(at); IVariableBinding e = c.getException().resolveBinding(); if (e == null || c.getBody().statements().size() != 1 || !(c.getBody().statements().get(0) instanceof ThrowStatement s) || !(Code.bare(s.getExpression()) instanceof SimpleName thrown) || !StatementText.is(e, thrown.resolveBinding()) || all.subList(at + 1, all.size()).stream().anyMatch(next -> isBelow(c, next))) return;
    Report.Problem p = r.add("CaughtExceptionImmediatelyRethrown", c.getException().getName(), "The exception '" + e.getName() + "' is caught and thrown again at once"); String in = t.indent(n);
    if (all.size() > 1 || n.getFinally() != null || !n.resources().isEmpty()) {
      int from = c.getStartPosition(); while (Character.isWhitespace(r.text.charAt(from - 1))) from--; String words = t.saved(from, Code.end(c), in).stripTrailing(); words = words.isEmpty() ? "" : t.end + in + words + t.end + in;
      // When all problems are fixed at once, one 'catch' has to stay: this fix takes the one before with it as it is.
      if (at > 0 && n.getFinally() == null && n.resources().isEmpty()) { int before = all.get(at - 1).getStartPosition(); words = r.text(before, from) + words; from = before; } p.fix("Delete 'catch' section", from, Code.end(c), words); return;
    }
    String title = "Remove 'try-catch' statement"; Block body = n.getBody(); boolean open = StatementText.isListed(n), plain = open && !isTaken(body, n); String deeper = plain ? in : in + t.step(), words = t.saved(Code.end(body), Code.end(n), deeper).stripTrailing(), code = t.inside(body, deeper); if (!words.isEmpty()) code += (code.isEmpty() ? "" : t.end + deeper) + words;
    if (open && code.isEmpty()) t.remove(p, title, n); else p.fix(title, n, plain ? code : body.statements().size() == 1 && words.isEmpty() && !open && !t.hasComment(body) ? t.moved((Statement) body.statements().get(0), in) : code.isEmpty() ? "{" + t.end + in + "}" : "{" + t.end + deeper + code + t.end + in + "}");
  }
  /** Whether a name that a block declares means something else behind it. */
  private static boolean isTaken(Block b, Statement n) {
    List<String> names = new ArrayList<>(); for (Statement s : Code.list(b)) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) names.add(((VariableDeclarationFragment) f).getName().getIdentifier()); else if (s instanceof TypeDeclarationStatement d) names.add(d.getDeclaration().getName().getIdentifier()); if (names.isEmpty()) return false;
    boolean[] taken = { false }; List<Statement> all = Code.siblings(n); for (Statement next : all.subList(all.indexOf(n) + 1, all.size())) next.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { taken[0] |= names.contains(x.getIdentifier()) && !(x.getParent() instanceof VariableDeclarationFragment f && f.getName() == x && f.getParent() instanceof FieldDeclaration) && (x.resolveBinding() instanceof IVariableBinding || x.resolveBinding() instanceof ITypeBinding); return false; } }); return taken[0];
  }
  private void written(CatchClause c) {
    IVariableBinding e = c.getException().resolveBinding(); if (e == null) return; List<SimpleName> uses = Code.uses(c.getBody(), e);
    for (SimpleName use : uses) if (Code.isSet(use)) {
      Expression set = (Expression) Code.outmost(use); Assignment a = (Assignment) set.getParent(); boolean here = a.getParent() instanceof ExpressionStatement s && s.getParent() == c.getBody(); Expression value = here ? a.getRightHandSide() : null; Statement from = here ? (Statement) a.getParent() : (Statement) c.getBody().statements().get(0);
      String title = "Extract parameter as local variable", type = t.text(c.getException().getType()), name = here ? LanguageNaming.name(from, isNamed(value) ? value : null, Code.type(value)) : LanguageNaming.name(c.getBody(), use, e.getType()); int start = from.getStartPosition(); Report.Problem p = r.add("AssignmentToCatchBlockParameter", set, "The caught exception '" + e.getName() + "' gets another value");
      if (here) p.fix(title, set, type + " " + name); else p.fix(title, start, start, type + " " + name + " = " + e.getName() + ";" + t.end + t.indent(from));
      for (SimpleName one : uses) if (one.getStartPosition() >= start && !(here && one.getStartPosition() < Code.end(value))) p.fix(title, one, name);
    }
  }

  /** Whether the call that gives a value also gives a name: make(), but not checkAll(). */
  private static boolean isNamed(Expression e) { return !(Code.bare(e) instanceof MethodInvocation m) || m.getName().getIdentifier().matches("[^A-Z]*|(?:get|is|to|create|find)[A-Z].*"); }

  // ---- finally
  void jumped(ReturnStatement n) { if (around(n, null) != null) r.add("ReturnFromFinallyBlock", n.getStartPosition(), t.behind(n), "'return' in a 'finally' block hides an exception or another result"); }
  void jumped(Statement n, String word) { Statement to = StatementFlow.target(n); if (to != null && around(n, to) != null) r.add("ContinueOrBreakFromFinallyBlock", n.getStartPosition(), n.getStartPosition() + word.length(), "'" + word + "' in a 'finally' block hides an exception"); }
  /** The "try" whose "finally" a statement leaves, on the way to another one or to the end of the method. */
  private static TryStatement around(Statement n, Statement to) { for (ASTNode at = n; at != to && !(at instanceof BodyDeclaration) && !(at instanceof LambdaExpression); at = at.getParent()) if (at.getParent() instanceof TryStatement out && out.getFinally() == at) return out; return null; }
  void jumped(ThrowStatement n) {
    ITypeBinding type = Code.type(n.getExpression()); if (type == null) return;
    for (ASTNode at = n; !(at instanceof BodyDeclaration) && !(at instanceof LambdaExpression); at = at.getParent()) if (at.getParent() instanceof TryStatement out) {
      if (out.getBody() == at && clauses(out).stream().anyMatch(c -> types(c).stream().anyMatch(up -> up.resolveBinding() != null && type.isSubTypeCompatible(up.resolveBinding())))) return; if (out.getFinally() != at) continue;
      if (!isKept(n.getExpression(), out.getFinally()) && !isAlone(n, out)) r.add("ThrowFromFinallyBlock", n.getStartPosition(), n.getStartPosition() + 5, "'throw' in a 'finally' block hides the exception before it"); return;
    }
  }
  /** An exception that was kept in a variable before the block. */
  private boolean isKept(Expression e, Block in) { IVariableBinding v = Code.variable(e); if (v == null) return false; ASTNode made = v.isField() ? null : r.unit.findDeclaringNode(v); return v.isField() || made != null && (made.getStartPosition() < in.getStartPosition() || made.getStartPosition() > Code.end(in)); }
  /** Whether a "throw" only happens when no "catch" has put something in a variable. */
  private static boolean isAlone(ThrowStatement n, TryStatement out) {
    ASTNode at = n; while (at.getParent() instanceof Block) at = at.getParent(); if (!(at.getParent() instanceof IfStatement i) || !(Code.bare(i.getExpression()) instanceof InfixExpression test) || test.getOperator() != (i.getThenStatement() == at ? Operator.EQUALS : Operator.NOT_EQUALS)) return false;
    IVariableBinding v = Code.isNull(test.getRightOperand()) ? Code.variable(test.getLeftOperand()) : Code.isNull(test.getLeftOperand()) ? Code.variable(test.getRightOperand()) : null; return v != null && !out.catchClauses().isEmpty() && clauses(out).stream().allMatch(c -> Code.uses(c.getBody(), v).stream().anyMatch(Code::isSet));
  }

  // ---- what the resources do themselves
  private boolean closed(TryStatement n, Statement last) {
    if (last instanceof IfStatement i) { List<Statement> yes = Code.list(i.getThenStatement()), no = Code.list(i.getElseStatement()); if (yes.isEmpty() || !closed(n, yes.get(yes.size() - 1))) return false; if (!no.isEmpty()) closed(n, no.get(no.size() - 1)); return true; }
    if (!(Code.expression(last) instanceof MethodInvocation m) || !m.getName().getIdentifier().equals("close") || !m.arguments().isEmpty() || !(Code.bare(m.getExpression()) instanceof SimpleName name) || n.resources().stream().noneMatch(one -> one instanceof SimpleName s ? s.resolveBinding() == name.resolveBinding() : one instanceof VariableDeclarationExpression d && d.fragments().stream().anyMatch(f -> ((VariableDeclarationFragment) f).resolveBinding() == name.resolveBinding()))) return false;
    Report.Problem p = r.add("RedundantExplicitClose", last.getStartPosition(), t.behind(last), "The 'try' closes '" + name + "' by itself"); String title = "Remove element", words = t.saved(last.getStartPosition(), Code.end(last), t.indent(last)).stripTrailing(); if (last.getParent() instanceof IfStatement i && i.getElseStatement() == last && words.isEmpty() && !t.hasComment(Code.end(i.getThenStatement()), last.getStartPosition())) p.fix(title, Code.end(i.getThenStatement()), Code.end(last), ""); else if (!StatementText.isListed(last)) p.fix(title, last, t.block(words, t.indent(last))); else t.leave(p, title, last, words); return true;
  }
}
