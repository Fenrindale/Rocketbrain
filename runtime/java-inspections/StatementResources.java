import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** try { … } finally { x.close(); } as a "try" that closes x itself. */
final class StatementResources {
  private static final String TITLE = "Replace with 'try' with resources";
  private final Report r; private final StatementText t;
  StatementResources(StatementText text) { t = text; r = text.r; }

  /** One thing that is closed: opened where it is declared, opened by a statement of the "try", or something that stays known around it. */
  private static final class Opened {
    final IVariableBinding v; final ASTNode place; VariableDeclarationStatement declared; Expression value; Statement set; boolean stays, asked;
    Opened(IVariableBinding v, ASTNode place) { this.v = v; this.place = place; }
  }
  /** What the "finally" block does. */
  private static final class Closing { final List<IVariableBinding> all = new ArrayList<>(), asked = new ArrayList<>(); final List<Statement> gone = new ArrayList<>(), rest = new ArrayList<>(), nulls = new ArrayList<>(); TryStatement caught; boolean odd; }

  void look(TryStatement n) {
    if (n.getFinally() == null || r.level < 7 || !r.on("TryFinallyCanBeTryWithResources")) return; Closing done = closing(n.getFinally()); if (done.all.isEmpty()) return;
    List<Opened> all = new ArrayList<>(); for (IVariableBinding v : done.all) { Opened one = opened(n, v, done); if (one == null) return; all.add(one); } all.sort(java.util.Comparator.comparingInt(one -> one.place.getStartPosition()));
    // Those that the block opens are opened first, in the order of their names.
    int late = 0; for (Opened one : all) if (one.set != null && n.getBody().statements().indexOf(one.set) != late++) return; if (late > 0 && late < all.size() || r.level < 9 && all.stream().anyMatch(one -> one.stays)) return;
    List<Opened> own = all.stream().filter(one -> one.declared != null).toList(); for (int i = 1; i < own.size(); i++) if (Code.after(own.get(i - 1).declared) != own.get(i).declared) return;
    Statement host = host(n, own); List<Statement> between = new ArrayList<>(); if (!own.isEmpty()) { List<Statement> line = Code.siblings(host); between.addAll(line.subList(line.indexOf(own.get(own.size() - 1).declared) + 1, line.indexOf(host))); if (!isWithin(n, between)) return; }
    Report.Problem p = r.add("TryFinallyCanBeTryWithResources", n.getStartPosition(), n.getStartPosition() + 3, "The 'try' can close " + (all.size() > 1 ? "its resources" : "'" + all.get(0).v.getName() + "'") + " by itself"); if (done.odd) return;
    boolean taken = own.size() == 1 && late == 0 && !between.isEmpty() && inner(host) == n; if (taken && between.stream().anyMatch(s -> isKnown(s, n))) return;
    write(p, n, all, done, taken ? between : List.of());
  }

  // ---- what is closed
  private Closing closing(Block in) {
    Closing done = new Closing(); List<Statement> all = Code.list(in);
    for (Statement s : all) {
      IVariableBinding v = closed(s); boolean asked = false; if (v == null && s instanceof IfStatement i) { v = asked(i); asked = v != null; if (v != null && Code.list(i.getThenStatement()).get(0) instanceof TryStatement own) { done.odd |= done.caught != null; done.caught = own; } }
      if (v == null && s == all.get(0) && s instanceof TryStatement own && isSimple(own)) { int count = 0; for (Statement one : Code.list(own.getBody())) { IVariableBinding w = closed(one); boolean first = w == null && one instanceof IfStatement; if (first) w = asked((IfStatement) one); if (w == null) break; count++; done.all.add(w); if (first) done.asked.add(w); } if (count > 0) { done.caught = own; done.odd = count < own.getBody().statements().size(); done.gone.add(s); continue; } }
      if (v != null) { if (!done.all.contains(v)) done.all.add(v); if (asked) done.asked.add(v); done.gone.add(s); } else done.rest.add(s);
    }
    for (Statement s : List.copyOf(done.rest)) if (Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.isNull(a.getRightHandSide()) && Code.bare(a.getLeftHandSide()) instanceof SimpleName x && done.all.contains(x.resolveBinding())) { done.rest.remove(s); done.gone.add(s); done.nulls.add(s); }
    return done;
  }
  private static boolean isSimple(TryStatement n) { return n.getFinally() == null && n.resources().isEmpty() && !n.catchClauses().isEmpty(); }
  /** x.close(); */
  private static IVariableBinding closed(Statement s) { return Code.expression(s) instanceof MethodInvocation m && m.getName().getIdentifier().equals("close") && m.arguments().isEmpty() && m.getExpression() instanceof SimpleName x && x.resolveBinding() instanceof IVariableBinding v && !v.isField() && Code.isA(v.getType(), "java.lang.AutoCloseable") ? v : null; }
  /** if (x != null) x.close(); – in braces also with a "try" around the close(). */
  private static IVariableBinding asked(IfStatement i) {
    if (i.getElseStatement() != null || !(Code.bare(i.getExpression()) instanceof InfixExpression test) || test.getOperator() != Operator.NOT_EQUALS || test.hasExtendedOperands()) return null; Expression x = Code.isNull(test.getRightOperand()) ? test.getLeftOperand() : Code.isNull(test.getLeftOperand()) ? test.getRightOperand() : null; List<Statement> yes = Code.list(i.getThenStatement()); if (x == null || yes.size() != 1) return null;
    IVariableBinding v = closed(yes.get(0)); if (v == null && i.getThenStatement() instanceof Block && yes.get(0) instanceof TryStatement own && isSimple(own) && own.getBody().statements().size() == 1) v = closed((Statement) own.getBody().statements().get(0)); return v != null && StatementText.is(v, Code.variable(x)) ? v : null;
  }

  // ---- where it was opened
  private Opened opened(TryStatement n, IVariableBinding v, Closing done) {
    ASTNode place = r.unit.findDeclaringNode(v); if (place == null) return null; Opened one = new Opened(v, place); one.asked = done.asked.contains(v); Block body = n.getBody();
    List<SimpleName> uses = Code.uses(Code.body(place) == null ? place.getRoot() : Code.body(place), v), writes = new ArrayList<>(); boolean outside = false, before = false;
    for (SimpleName use : uses) {
      int at = use.getStartPosition(); boolean closes = done.gone.stream().anyMatch(s -> isIn(at, s)); if (closes) { if (done.caught != null && done.caught.catchClauses().stream().anyMatch(c -> isIn(at, (ASTNode) c))) return null; continue; }
      if (isIn(at, n.getFinally()) || n.catchClauses().stream().anyMatch(c -> isIn(at, (ASTNode) c))) return null; if (Code.isWritten(use)) writes.add(use); if (!isIn(at, n)) { outside = true; before |= at < n.getStartPosition(); }
    }
    if (!(place instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof VariableDeclarationStatement s)) { if (!(place instanceof SingleVariableDeclaration) || one.asked || !writes.isEmpty() || !done.nulls.isEmpty() || Code.body(place) != Code.body(n) && !(place.getParent() instanceof MethodDeclaration m && m.getBody() == Code.body(n))) return null; one.stays = true; return one; }
    one.declared = s; if (f.getInitializer() == null || Code.body(s) != Code.body(n)) return null;
    if (Code.isNull(f.getInitializer())) {
      if (outside || writes.size() != 1 || !Code.isSet(writes.get(0)) || !(Code.outmost(writes.get(0)).getParent() instanceof Assignment a) || !(a.getParent() instanceof ExpressionStatement set) || set.getParent() != body || Code.isNull(a.getRightHandSide()) || !Code.uses(a.getRightHandSide(), v).isEmpty()) return null; one.set = set; one.value = a.getRightHandSide(); return one;
    }
    if (!writes.isEmpty()) return null; one.value = f.getInitializer(); one.stays = outside; for (ASTNode up = n; up != s.getParent(); up = up.getParent()) one.stays |= Code.isLoop(up); return one.stays && !done.nulls.isEmpty() ? null : one;
  }
  private static boolean isIn(int at, ASTNode n) { return at >= n.getStartPosition() && at < Code.end(n); }
  /** The statement around the "try" that stands in the same block as the declarations. */
  private static Statement host(TryStatement n, List<Opened> own) { ASTNode at = n; if (!own.isEmpty()) while (at.getParent() != own.get(0).declared.getParent()) at = at.getParent(); return (Statement) at; }
  private static Statement inner(Statement s) { while (s instanceof LabeledStatement l) s = l.getBody(); return s; }
  /** Whether nothing but the "try" and its "catch" blocks needs the variables of the statements before it. */
  private boolean isWithin(TryStatement n, List<Statement> between) {
    boolean[] within = { true }; ASTNode in = Code.body(n);
    for (Statement s : between) s.accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { if (x instanceof VariableDeclaration d && d.resolveBinding() != null && !d.resolveBinding().isField()) for (SimpleName use : Code.uses(in, d.resolveBinding())) within[0] &= isIn(use.getStartPosition(), n) && !isIn(use.getStartPosition(), n.getFinally()); } }); return within[0];
  }
  /** Whether a "catch" block needs a variable that would move into the "try". */
  private static boolean isKnown(Statement s, TryStatement n) { return s instanceof VariableDeclarationStatement d && d.fragments().stream().anyMatch(f -> ((VariableDeclarationFragment) f).resolveBinding() instanceof IVariableBinding v && n.catchClauses().stream().anyMatch(c -> !Code.uses((ASTNode) c, v).isEmpty())); }

  // ---- the new "try"
  private String opening(Opened one) {
    if (one.stays) return one.v.getName(); VariableDeclarationFragment f = (VariableDeclarationFragment) one.place; return t.text(one.declared.getType()) + " " + f.getName() + "[]".repeat(f.getExtraDimensions()) + " = " + t.text(one.value);
  }
  private void write(Report.Problem p, TryStatement n, List<Opened> all, Closing done, List<Statement> moved) {
    String in = t.indent(n), deeper = in + t.step(); Block body = n.getBody(), last = n.getFinally(); List<Report.Edit> edits = new ArrayList<>();
    for (Opened one : all) if (!one.stays) { undeclare(p, one); if (one.set != null) { edits.add(t.without(one.set.getStartPosition(), Code.end(one.set))); String words = t.saved(one.set.getStartPosition(), Code.end(one.set), deeper, one.value.getStartPosition(), Code.end(one.value)); if (!words.isEmpty()) edits.add(new Report.Edit(Code.end(one.set), Code.end(one.set), words)); } }
    if (!moved.isEmpty()) {
      int from = moved.get(0).getStartPosition(), to = t.behind(moved.get(moved.size() - 1)); Report.Edit cut = t.without(from, to); p.fix(TITLE, cut.start(), cut.end(), ""); boolean lines = r.text(to, n.getStartPosition()).contains("\n"); int at = body.getStartPosition() + 1;
      edits.add(new Report.Edit(at, at, (lines ? t.end + deeper : " ") + t.moved(from, to, lines ? deeper : in)));
    }
    int close = Code.end(body), tail = n.catchClauses().isEmpty() ? close : Code.end((ASTNode) n.catchClauses().get(n.catchClauses().size() - 1)); String head = r.text(n.getStartPosition(), body.getStartPosition()), names = String.join("; ", all.stream().map(this::opening).toList()); if (n.resources().isEmpty()) head = "try (" + names + ")" + head.substring(3); else { int at = ((ASTNode) n.resources().get(0)).getStartPosition() - n.getStartPosition(); head = head.substring(0, at) + names + "; " + head.substring(at); }
    String code = t.edited(body.getStartPosition(), close, edits), catches = r.text(close, tail), out = head + code + catches; TryStatement own = done.caught;
    if (own != null) {
      CatchClause end = StatementTries.clauses(own).get(own.catchClauses().size() - 1); String caught = Intentions.moved(r.text(Code.end(own.getBody()), Code.end(end)), t.indent(own), in);
      // The old "catch" blocks don't see what goes wrong while something is closed.
      out = (catches.isEmpty() ? head + code : head + "{" + t.end + deeper + Intentions.moved("try " + code + catches, in, deeper) + t.end + in + "}") + caught;
    }
    if (!done.rest.isEmpty()) { List<Report.Edit> gone = new ArrayList<>(); for (Statement s : done.gone) { Report.Edit cut = t.without(s.getStartPosition(), Code.end(s)); String words = own != null && isIn(own.getStartPosition(), s) ? words(s, own, in + t.step()) : t.saved(s.getStartPosition(), Code.end(s), t.indent(s)); gone.add(words.isEmpty() ? cut : new Report.Edit(s.getStartPosition(), Code.end(s), words.stripTrailing())); } out += r.text(tail, last.getStartPosition()) + t.edited(last.getStartPosition(), Code.end(last), gone); }
    else { String words = own == null ? t.saved(tail, Code.end(last), in) : words(n, own, in, tail); if (!words.isEmpty()) out += t.end + in + words.stripTrailing(); }
    p.fix(TITLE, n, out);
  }
  /** The comments of code that goes, without those of the "catch" blocks that stay. */
  private String words(Statement s, TryStatement own, String indent) { return words(s, own, indent, s.getStartPosition()); }
  private String words(Statement s, TryStatement own, String indent, int from) { return t.saved(from, Code.end(s), indent, Code.end(own.getBody()), Code.end(StatementTries.clauses(own).get(own.catchClauses().size() - 1))); }
  private void undeclare(Report.Problem p, Opened one) {
    VariableDeclarationStatement s = one.declared; if (s.fragments().size() > 1) { t.unlist(p, TITLE, s.fragments(), one.place, s); return; }
    t.leave(p, TITLE, s, t.saved(s.getStartPosition(), Code.end(s), t.indent(s), s.getType().getStartPosition(), Code.end(s.getType()), one.value.getStartPosition(), Code.end(one.value)));
  }
}
