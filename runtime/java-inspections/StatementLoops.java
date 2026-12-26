import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Loops that run once or for ever, that only wait, and that another kind of loop says better. */
final class StatementLoops {
  private final Report r; private final StatementText t; private final String end;
  StatementLoops(StatementText text) { t = text; r = t.r; end = t.end; }

  void look(Statement n) {
    String word = n instanceof WhileStatement ? "while" : n instanceof DoStatement ? "do" : "for"; int from = n.getStartPosition(), to = from + word.length();
    if (r.on("LoopStatementsThatDontLoop") && !(n instanceof EnhancedForStatement && !r.on("LoopStatementsThatDontLoop.!ignoreForeach")) && !StatementFlow.ends(Code.loopBody(n)) && !StatementFlow.isRepeated(n)) r.add("LoopStatementsThatDontLoop", from, to, "The '" + word + "' loop runs at most once");
    if (r.on("InfiniteLoopStatement") && StatementFlow.isEndless(n) && !(!r.on("InfiniteLoopStatement.!myIgnoreInThreadTopLevel") && isThread(n))) r.add("InfiniteLoopStatement", from, to, "The '" + word + "' loop can't end without an exception");
    if (n instanceof ForStatement f) { if (r.on("ForLoopReplaceableByWhile")) whole(f); if (r.on("ForCanBeForeach")) { if (!r.on("ForCanBeForeach.!REPORT_INDEXED_LOOP")) indexed(f); iterated(f); } }
    if (n instanceof WhileStatement w) { if (r.on("WhileLoopSpinsOnField")) waits(w); if (r.on("WhileCanBeForeach")) iterated(w); }
  }
  /** Whether code stands in the lambda or the Runnable of "new Thread(…)". */
  private static boolean isThread(ASTNode n) {
    for (ASTNode up = n; up != null; up = up.getParent()) { ASTNode given = up instanceof LambdaExpression ? up : up instanceof AnonymousClassDeclaration ? up.getParent() : null; if (given != null) return Code.above(given) instanceof ClassInstanceCreation made && made.arguments().contains(Code.outmost(given)) && Code.is(made.resolveTypeBinding(), "java.lang.Thread"); if (up instanceof AbstractTypeDeclaration) return false; } return false;
  }

  // ---- while (flag) { }
  private void waits(WhileStatement n) {
    boolean only = true, waits = false; for (Statement s : flat(n.getBody())) { if (Code.expression(s) instanceof MethodInvocation m && Code.calls(m, "java.lang.Thread", "onSpinWait")) waits = true; else only = false; }
    if (!only && !r.on("WhileLoopSpinsOnField.!ignoreNonEmtpyLoops")) return; Expression test = Code.bare(n.getExpression()); while (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) test = Code.bare(p.getOperand());
    while (test instanceof InfixExpression i && !i.hasExtendedOperands()) test = isLiteral(i.getRightOperand()) ? Code.bare(i.getLeftOperand()) : isLiteral(i.getLeftOperand()) ? Code.bare(i.getRightOperand()) : null;
    if (!(test instanceof SimpleName name) || !(Code.variable(name) instanceof IVariableBinding v) || !v.isField()) return; boolean steady = Modifier.isVolatile(v.getModifiers()); if (steady && waits) return;
    Report.Problem p = r.add("WhileLoopSpinsOnField", n.getStartPosition(), n.getStartPosition() + 5, "The 'while' loop only waits for a change of the field '" + v.getName() + "'"); boolean hint = !waits && r.level >= 9; String title = hint ? "add Thread.onSpinWait()" : "";
    if (!steady) { if (Modifier.isFinal(v.getModifiers()) || !(r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof FieldDeclaration d) || d.fragments().size() != 1) return; title = "Make '" + v.getName() + "' volatile" + (hint ? " and " + title : ""); p.fix(title, d.getType().getStartPosition(), d.getType().getStartPosition(), "volatile "); } else title = "Add Thread.onSpinWait()";
    if (!hint) return; if (!(n.getBody() instanceof Block b)) { p.fix(title, n.getBody(), "Thread.onSpinWait();"); return; } String in = t.indent(n), rest = r.text(b.getStartPosition() + 1, Code.end(b) - 1); p.fix(title, b.getStartPosition() + 1, b.getStartPosition() + 1, end + in + t.step() + "Thread.onSpinWait();" + (rest.isBlank() && !rest.contains("\n") ? end + in : ""));
  }
  private static List<Statement> flat(Statement s) { List<Statement> all = new ArrayList<>(); if (s instanceof Block b) for (Statement one : Code.list(b)) all.addAll(flat(one)); else if (!(s instanceof EmptyStatement)) all.add(s); return all; }
  private static boolean isLiteral(Expression e) { e = Code.bare(e); return e instanceof NullLiteral || e instanceof NumberLiteral || e instanceof BooleanLiteral || e instanceof CharacterLiteral || e instanceof StringLiteral; }

  // ---- for → while
  private void whole(ForStatement n) {
    boolean plain = n.initializers().isEmpty() && n.updaters().isEmpty() && (n.getExpression() != null && !StatementFlow.isConstant(n.getExpression(), true) || r.on("ForLoopReplaceableByWhile.!m_ignoreLoopsWithoutConditions"));
    Report.Problem p = r.add("ForLoopReplaceableByWhile", n.getStartPosition(), n.getStartPosition() + 3, "The 'for' loop can be written as a 'while' loop"); if (!plain) p.offered();
    Statement top = n; while (top.getParent() instanceof LabeledStatement l) top = l; String in = t.indent(top), deeper = in + t.step(), title = "Replace with 'while'"; int body = n.getBody().getStartPosition(), behind = t.behind(top); List<Report.Edit> edits = new ArrayList<>(); List<String> steps = new ArrayList<>(); for (Object u : n.updaters()) steps.add(t.text((ASTNode) u) + ";");
    if (!steps.isEmpty()) n.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } @Override public boolean visit(TypeDeclarationStatement x) { return false; }
      @Override public boolean visit(ContinueStatement c) { if (StatementFlow.target(c) != n) return false; String own = t.indent(c); if (StatementText.isListed(c)) edits.add(new Report.Edit(c.getStartPosition(), c.getStartPosition(), String.join(end + own, steps) + end + own)); else { int last = c.getParent() instanceof IfStatement i && i.getElseStatement() != null && i.getThenStatement() == c ? Code.end(c) : t.behind(c); edits.add(new Report.Edit(c.getStartPosition(), last, t.block(String.join(end + own + t.step(), steps) + end + own + t.step() + r.text(c.getStartPosition(), last), own))); } return false; }
    });
    boolean ends = StatementFlow.completes(n.getBody()); String inner, more = String.join(end + deeper, steps);
    if (n.getBody() instanceof Block b) {
      int close = Code.end(b) - 1, last = close; while (Character.isWhitespace(r.text.charAt(last - 1))) last--; if (!steps.isEmpty() && ends) edits.add(new Report.Edit(last, last, end + deeper + more + (r.text(last, close).contains("\n") ? "" : end + in))); inner = t.edited(body, Code.end(b), edits);
    } else { String only = n.getBody() instanceof EmptyStatement ? "" : Intentions.moved(t.edited(body, Code.end(n.getBody()), edits), t.indent(n.getBody()), deeper); inner = t.block(only + (steps.isEmpty() || !ends ? "" : (only.isEmpty() ? "" : end + deeper) + more), in); }
    int close = t.closing(n.getStartPosition(), body); int[] kept = new int[2 * (n.initializers().size() + n.updaters().size() + 1)]; int at = 0; for (List<?> parts : List.of(n.initializers(), n.updaters(), n.getExpression() == null ? List.of() : List.of(n.getExpression()))) for (Object part : parts) { kept[at++] = ((ASTNode) part).getStartPosition(); kept[at++] = Code.end((ASTNode) part); }
    String words = t.saved(n.getStartPosition(), n.getBody() instanceof Block ? close : body, in, kept), head = words + r.text(top.getStartPosition(), n.getStartPosition()), test = n.getExpression() == null ? "true" : t.bare(n.getExpression()), gap = n.getBody() instanceof Block ? r.text(close, body) : " ", loop = head + "while (" + test + ")" + gap + inner + r.text(Code.end(n), behind); List<String> all = new ArrayList<>(); if (n.initializers().isEmpty()) { p.fix(title, top.getStartPosition(), behind, loop); return; }
    for (Object item : n.initializers()) all.add(t.text((ASTNode) item) + ";"); all.add(loop); boolean[] open = { StatementText.isListed(top) };
    if (open[0] && n.initializers().get(0) instanceof VariableDeclarationExpression d) for (Object f : d.fragments()) if (StatementNames.isField(n, ((VariableDeclaration) f).getName().getIdentifier())) open[0] = false; else top.getParent().accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode x) { if (x instanceof VariableDeclaration v && v.getStartPosition() > Code.end(n) && v.getName().getIdentifier().equals(((VariableDeclaration) f).getName().getIdentifier())) open[0] = false; return open[0]; } });
    p.fix(title, top.getStartPosition(), behind, open[0] ? String.join(end + in, all) : t.block(Intentions.moved(String.join(end + in, all), in, deeper), in));
  }

  // ---- for (T one : all)
  static final String TITLE = "Replace with enhanced 'for'";
  /** What stands for the number of items: all.length, all.size(), or a variable that holds it. Answers the array or the list. */
  static Expression counted(Expression limit, ASTNode loop) {
    limit = Code.bare(limit); Expression all = limit instanceof QualifiedName q && q.getName().getIdentifier().equals("length") ? q.getQualifier() : limit instanceof FieldAccess a && a.getName().getIdentifier().equals("length") ? a.getExpression() : null; if (all != null) return Code.type(all) != null && Code.type(all).isArray() ? all : null;
    if (Code.calls(limit, "java.util.List", "size")) return Code.receiver(limit);
    if (!(limit instanceof SimpleName n) || !(Code.variable(n) instanceof IVariableBinding v) || v.isField() || !StatementFlow.isKept(n, v) || !(((CompilationUnit) loop.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f) || f.getInitializer() == null || Code.bare(f.getInitializer()) instanceof SimpleName) return null;
    all = counted(f.getInitializer(), loop); if (all == null || Code.own(all) == null) return null; for (SimpleName use : Code.uses(Code.body(loop), Code.variable(all))) if (Code.isSet(use) && use.getStartPosition() > f.getStartPosition() && use.getStartPosition() < Code.end(loop)) return null; return all;
  }
  static boolean isStep(Object updater, IVariableBinding i, boolean up) {
    Expression e = Code.bare((Expression) updater); if (e instanceof PostfixExpression p) return StatementText.is(i, Code.own(p.getOperand())) && p.getOperator() == (up ? PostfixExpression.Operator.INCREMENT : PostfixExpression.Operator.DECREMENT);
    if (e instanceof PrefixExpression p) return StatementText.is(i, Code.own(p.getOperand())) && p.getOperator() == (up ? PrefixExpression.Operator.INCREMENT : PrefixExpression.Operator.DECREMENT); if (!(e instanceof Assignment a) || !StatementText.is(i, Code.own(a.getLeftHandSide()))) return false;
    if (a.getOperator() == (up ? Assignment.Operator.PLUS_ASSIGN : Assignment.Operator.MINUS_ASSIGN)) return Code.isWholeValue(a.getRightHandSide(), 1);
    return a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getRightHandSide()) instanceof InfixExpression x && !x.hasExtendedOperands() && x.getOperator() == (up ? InfixExpression.Operator.PLUS : InfixExpression.Operator.MINUS) && (StatementText.is(i, Code.own(x.getLeftOperand())) && Code.isWholeValue(x.getRightOperand(), 1) || up && StatementText.is(i, Code.own(x.getRightOperand())) && Code.isWholeValue(x.getLeftOperand(), 1));
  }
  /** for (int i = 0; i < all.length; i++) with nothing but all[i], or a list with all.get(i). */
  private void indexed(ForStatement n) {
    if (n.initializers().size() != 1 || n.updaters().size() != 1 || !(n.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() > 2 || !(Code.bare(n.getExpression()) instanceof InfixExpression test) || test.hasExtendedOperands()) return;
    VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); IVariableBinding i = f.resolveBinding(); boolean less = test.getOperator() == InfixExpression.Operator.LESS, more = test.getOperator() == InfixExpression.Operator.GREATER; if (i == null || !less && !more || !Code.isWholeValue(f.getInitializer(), 0) || !isStep(n.updaters().get(0), i, true)) return;
    if (!StatementText.is(i, Code.own(less ? test.getLeftOperand() : test.getRightOperand()))) return; Expression limit = less ? test.getRightOperand() : test.getLeftOperand(), all = counted(limit, n); if (all == null || !(Code.own(all) instanceof IVariableBinding source)) return; VariableDeclarationFragment second = d.fragments().size() == 2 ? (VariableDeclarationFragment) d.fragments().get(1) : null; if (second != null && (second.resolveBinding() == null || !StatementText.is(second.resolveBinding(), Code.own(limit)))) return;
    boolean array = Code.type(all).isArray(); if (!array && Code.type(all).isRawType() && r.on("ForCanBeForeach.ignoreUntypedCollections")) return; List<Expression> places = new ArrayList<>(); List<SimpleName> uses = Code.uses(n.getBody(), i); if (uses.isEmpty()) return;
    for (SimpleName use : uses) {
      ASTNode at = Code.outmost(use), up = at.getParent(); if (up instanceof CastExpression c && Code.isWhole(c.resolveTypeBinding())) { at = Code.outmost(c); up = at.getParent(); }
      Expression place = array ? up instanceof ArrayAccess a && a.getIndex() == at && StatementText.alike(a.getArray(), all) ? a : null : up instanceof MethodInvocation m && m.getName().getIdentifier().equals("get") && m.arguments().contains(at) && m.getExpression() != null && StatementText.alike(m.getExpression(), all) ? m : null; if (place == null) return; places.add(place);
    }
    for (SimpleName use : Code.uses(n.getBody(), source)) {
      if (Code.isWritten(use)) return; ASTNode at = Code.outmost(Code.reference(use)), up = at.getParent(); if (!array && !places.contains(up)) return; Expression place = null; while (array && up instanceof ArrayAccess a && a.getArray() == at) { if (place == null) place = a; at = Code.outmost(a); up = at.getParent(); }
      if (place != null && at == Code.outmost(place) && isChanged((Expression) at)) return;
    }
    List<SimpleName> sizes = second == null ? List.of() : Code.uses(n.getBody(), second.resolveBinding()); replaced(n, n, "ForCanBeForeach", all, places, sizes.isEmpty() ? List.of() : sizes, second, true);
  }
  private static boolean isChanged(Expression e) { ASTNode up = e.getParent(); return up instanceof Assignment a && a.getLeftHandSide() == e || up instanceof PostfixExpression || up instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); }
  private void iterated(ForStatement n) { if (n.initializers().size() == 1 && n.updaters().isEmpty() && n.initializers().get(0) instanceof VariableDeclarationExpression d && d.fragments().size() == 1) iterated(n, n, "ForCanBeForeach", (VariableDeclarationFragment) d.fragments().get(0), n.getExpression(), n.getBody()); }
  private void iterated(WhileStatement n) {
    if (!(Code.before(n) instanceof VariableDeclarationStatement s) || s.fragments().size() != 1) return; VariableDeclarationFragment f = (VariableDeclarationFragment) s.fragments().get(0); if (f.resolveBinding() == null || Code.uses(s.getParent(), f.resolveBinding()).stream().anyMatch(use -> use.getStartPosition() > Code.end(n))) return; iterated(n, s, "WhileCanBeForeach", f, n.getExpression(), n.getBody());
  }
  /** The call of next() when an iterator does nothing but walk over a collection. */
  static MethodInvocation next(VariableDeclarationFragment f, Expression test, Statement body) {
    IVariableBinding it = f.resolveBinding(); if (it == null || !Code.isA(it.getType(), "java.util.Iterator") || !(Code.bare(f.getInitializer()) instanceof MethodInvocation made) || !made.arguments().isEmpty() || !Code.calls(made, "java.lang.Iterable", "iterator") && !Code.calls(made, "java.util.List", "listIterator")) return null;
    if (!Code.calls(test, "java.util.Iterator", "hasNext") || Code.receiver(test) == null || !StatementText.is(it, Code.own(Code.receiver(test)))) return null; List<SimpleName> uses = Code.uses(body, it); return uses.size() == 1 && Code.above(uses.get(0)) instanceof MethodInvocation next && Code.bare(next.getExpression()) == uses.get(0) && next.getName().getIdentifier().equals("next") && isSure(next, body) ? next : null;
  }
  /** Whether each round of a loop comes by a call. */
  private static boolean isSure(ASTNode n, Statement body) {
    for (ASTNode at = n; at != body; at = at.getParent()) {
      ASTNode up = at.getParent(); if (up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration || up instanceof ConditionalExpression c && c.getExpression() != at || up instanceof SwitchExpression x && x.getExpression() != at || up instanceof InfixExpression i && i.getLeftOperand() != at && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) return false;
      if (up instanceof Statement && !(up instanceof Block || up instanceof ExpressionStatement || up instanceof VariableDeclarationStatement || up instanceof ReturnStatement || up instanceof ThrowStatement || up instanceof AssertStatement || up instanceof SynchronizedStatement || up instanceof LabeledStatement || up instanceof IfStatement i && i.getExpression() == at || up instanceof SwitchStatement w && w.getExpression() == at)) return false;
    }
    return true;
  }
  private void iterated(Statement n, Statement from, String id, VariableDeclarationFragment f, Expression test, Statement body) {
    MethodInvocation next = next(f, test, body); if (next == null) return; Expression all = Code.receiver(f.getInitializer()); if (f.resolveBinding().getType().isRawType() && r.on("ForCanBeForeach.ignoreUntypedCollections") && n == from) return; replaced(n, from, id, all, List.of(next), List.of(), null, false);
  }
  /** Writes the header, and the name of the item in place of each read; a variable that takes the item first is the variable of the loop. */
  private void replaced(Statement n, Statement from, String id, Expression all, List<Expression> places, List<SimpleName> sizes, VariableDeclarationFragment size, boolean fixed) {
    Report.Problem p = r.add(id, n.getStartPosition(), n.getStartPosition() + (n instanceof WhileStatement ? 5 : 3), "The '" + (n instanceof WhileStatement ? "while" : "for") + "' loop can be an enhanced 'for' loop"); Statement body = Code.loopBody(n), first = Code.list(body).isEmpty() ? null : Code.list(body).get(0); ITypeBinding type = Code.type(places.get(0)); if (type == null) return; int start = body.getStartPosition(), stop = start; String name = null, declared = null;
    if (first instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && s.fragments().get(0) instanceof VariableDeclarationFragment f && f.getExtraDimensions() == 0 && places.contains(Code.bare(f.getInitializer())) && f.resolveBinding() != null && !(fixed && Code.uses(body, f.resolveBinding()).stream().anyMatch(Code::isWritten))) {
      name = f.getName().getIdentifier(); StringBuilder words = new StringBuilder(); for (Object item : s.modifiers()) words.append(t.text((ASTNode) item)).append(' '); declared = words + (s.getType().isVar() ? t.type(f.resolveBinding().getType(), n) : t.text(s.getType())) + " " + name;
    } else if (places.size() == 1 && Code.expression(first) == places.get(0)) name = "";
    boolean gone = name != null; if (declared == null) { name = StatementNames.one(all, type, n); declared = t.type(type, n) + " " + name; } if (gone) { start = first.getStartPosition(); stop = t.behind(first); }
    int close = t.closing(n.getStartPosition(), body.getStartPosition()); String in = t.indent(from), words = t.saved(from.getStartPosition(), close, in) + (gone ? t.saved(start, stop, in) : ""), code = all == null ? "this" : t.text(all);
    p.fix(TITLE, from.getStartPosition(), close, words + "for (" + declared + " : " + code + ")"); if (gone && !StatementText.isListed(first)) p.fix(TITLE, first, "{ }"); else if (gone) { Report.Edit cut = t.without(start, stop); p.fix(TITLE, cut.start(), cut.end(), ""); }
    for (Expression place : places) if (!gone || place.getStartPosition() > stop) p.fix(TITLE, place, name); for (SimpleName use : sizes) p.fix(TITLE, use, t.text(size.getInitializer()));
  }
}
