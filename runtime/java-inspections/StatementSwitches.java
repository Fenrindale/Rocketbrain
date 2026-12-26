import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Old switches that arrows say shorter, switches with too few branches, and branches that repeat others or stand in the wrong place. */
final class StatementSwitches {
  private final Report r; private final StatementText t; private final StatementRules rules; private final StatementEffects effects; private final String end;
  StatementSwitches(StatementRules rules, StatementEffects effects) { this.rules = rules; t = rules.t; r = t.r; this.effects = effects; end = t.end; }

  void look(ASTNode n, Expression over, List<?> all) {
    if (!r.on("SwitchStatementWithTooFewBranches", "DefaultNotLastCaseInSwitch", "EnhancedSwitchMigration", "RedundantLabeledSwitchRuleCodeBlock", "DuplicateBranchesInSwitch") || all.isEmpty() || !(all.get(0) instanceof SwitchCase head)) return;
    int open = t.find('{', t.closing(Code.end(over) - 1, head.getStartPosition())); if (open < 0 || open > head.getStartPosition()) return; boolean arrows = head.isSwitchLabeledRule(); if (arrows && r.on("RedundantLabeledSwitchRuleCodeBlock")) for (Object item : all) if (item instanceof Block b) braces(b);
    if (r.on("SwitchStatementWithTooFewBranches")) few(n, over, all, open); if (r.on("DefaultNotLastCaseInSwitch")) misplaced(n, all, arrows); if (!arrows && r.level >= 14 && r.on("EnhancedSwitchMigration")) enhanced(n, over, all, open); if (r.on("DuplicateBranchesInSwitch")) repeated(n, all, arrows);
  }

  // ---- case 1 -> { code; }
  private void braces(Block b) {
    if (b.statements().size() != 1) return; Statement only = Code.list(b).get(0); Expression e = only instanceof YieldStatement y ? y.getExpression() : null; if (e == null && !(only instanceof ThrowStatement) && !(only instanceof ExpressionStatement)) return; if (b.getParent() instanceof SwitchExpression && only instanceof ExpressionStatement) return; ASTNode code = e == null ? only : e;
    List<Comment> before = t.comments(b.getStartPosition(), code.getStartPosition()), after = t.comments(Code.end(code), Code.end(b)); String in = t.indent(b), text = rules.single(before, Intentions.moved(t.text(code), t.indent(code), before.isEmpty() ? in : in + t.step()) + (e == null ? "" : ";"), after, Code.end(code), in), message = "The code of the branch doesn't need a block"; if (!after.isEmpty() && after.get(after.size() - 1).isLineComment() && t.lineEnd(Code.end(b)) == Code.end(b)) text += end + in;
    if (e != null) { r.add("RedundantLabeledSwitchRuleCodeBlock", only.getStartPosition(), only.getStartPosition() + 5, message).fix("Unwrap code block of labeled rule", b, text); return; }
    for (int at : new int[] { b.getStartPosition(), Code.end(b) - 1 }) r.add("RedundantLabeledSwitchRuleCodeBlock", at, at + 1, message).fix("Unwrap code block of labeled rule", b, text);
  }

  // ---- arrows
  private static Statement top(Statement n) { Statement top = n; while (top.getParent() instanceof LabeledStatement l) top = l; return top; }
  private String at(ASTNode n, List<?> all) { int from = ((ASTNode) all.get(0)).getStartPosition(); return t.lineStart(from) == from ? t.indent(n) + t.step() : t.indent(from); }
  private void enhanced(ASTNode n, Expression over, List<?> all, int open) {
    Statement jump = n instanceof Statement s ? s : null; if (jump != null && !isMovable(jump, all)) return; int close = Code.end(n) - 1; List<StatementRules.Rule> found = rules.rules(all, jump, open, close); String in = t.indent(n), at = at(n, all), header = t.before(n.getStartPosition(), open, in); List<Comment> first = first(found, open);
    for (StatementRules.Rule x : found) { boolean empty = x.labels.stream().anyMatch(e -> e instanceof NullLiteral); if (empty && !x.rest && x.labels.size() > 1) return; if (x != found.get(found.size() - 1) && isOver(x) && (jump == null || !isLeft(all, found.indexOf(x)))) return; if (jump == null && x.body.isEmpty()) return; } if (StatementRules.isShared(found)) return;
    String message = "The old 'switch' can be written with arrows"; int word = n.getStartPosition() + 6;
    if (jump == null) {
      Report.Problem p = r.add("EnhancedSwitchMigration", n.getStartPosition(), word, message); if (!r.on("EnhancedSwitchMigration.!myWarnOnlyOnExpressionConversion") && found.stream().anyMatch(x -> x.body.size() > 1 || x.last() instanceof Block || !(x.last() instanceof YieldStatement || x.last() instanceof ThrowStatement))) p.offered(); p.fix("Migrate to enhanced switch with rules", n, rules.whole(header, first, found, (StatementRules.Value) null, in, at)); return;
    }
    Statement top = top(jump); List<StatementRules.Rule> more = rules.rules(all, jump, open, close); first(more, open); StatementRules.Value value = rules.value(top, more, isFull(over, more)); int most = r.number("EnhancedSwitchMigration.myMaxNumberStatementsForBranch", 2);
    if (value != null) { Report.Problem p = r.add("EnhancedSwitchMigration", n.getStartPosition(), word, "The 'switch' can be an expression"); if (value.most > most) p.offered(); if (value.variable != null || !isPassed(top)) rules.put(p, "Replace with 'switch' expression", top, header, first, more, value, t.indent(top), at); if (value.most > most) { p = p.other().offered(); if (!isNeeded(jump, found)) p.fix("Replace with enhanced 'switch' statement", n, rules.whole(header, first, found, in, at, true)); return; } }
    Report.Problem p = r.add("EnhancedSwitchMigration", n.getStartPosition(), word, message); if (!r.on("EnhancedSwitchMigration.!myWarnOnlyOnExpressionConversion") || value != null || found.stream().anyMatch(x -> x.body.size() > most)) p.offered(); if (!isNeeded(jump, found)) p.fix("Replace with enhanced 'switch' statement", n, rules.whole(header, first, found, in, at, true));
  }
  /** The comments behind the first brace stay there. */
  private List<Comment> first(List<StatementRules.Rule> all, int open) { List<Comment> above = all.get(0).above, first = new ArrayList<>(); while (!above.isEmpty() && !r.text(open, above.get(0).getStartPosition()).contains("\n")) first.add(above.remove(0)); return first; }
  private static boolean isOver(StatementRules.Rule x) { return x.body.isEmpty() || StatementFlow.ends(x.last()); }
  /** Whether a branch had a "break" at its end. */
  private static boolean isLeft(List<?> all, int branch) { List<Statement> group = StatementRules.groups(all).get(branch); Statement last = group.get(group.size() - 1); return !(last instanceof SwitchCase) && !StatementFlow.ends(last); }
  /** Whether no jump in the branches needs the old form: a "break" with a label goes past the switch or stands in the middle of a loop. */
  private static boolean isMovable(Statement n, List<?> all) {
    boolean[] can = { true };
    n.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement b) { if (b.getLabel() == null) return false; Statement to = StatementRules.past(b); if (to == n) { can[0] &= StatementText.isListed(b) && b.getParent() == n; } else if (b.getParent() == n) for (ASTNode up = n; up != null; up = up.getParent()) can[0] &= up != to; return false; } }); return can[0];
  }
  /** Whether the compiler needs a branch to go on in the next one, where nobody gets: without that the switch would end and the method miss its "return". */
  private static boolean isNeeded(Statement jump, List<StatementRules.Rule> found) {
    if (StatementFlow.completes(jump) || found.stream().noneMatch(x -> x.body.stream().allMatch(StatementFlow::completes))) return false;
    for (ASTNode at = jump, up; ; at = up) {
      up = at.getParent(); if (up instanceof MethodDeclaration m) return m.getReturnType2() != null && !(m.getReturnType2() instanceof PrimitiveType p && p.getPrimitiveTypeCode() == PrimitiveType.VOID); if (!(up instanceof Statement || up instanceof CatchClause)) return !(up instanceof Initializer);
      if (Code.isLoop(up) || up instanceof IfStatement i && i.getElseStatement() == null || at instanceof Statement s && StatementText.isListed(s) && Code.after(s) instanceof Statement next && !(next instanceof SwitchCase c && c.isSwitchLabeledRule())) return false;
    }
  }
  /** Whether code behind the blocks around a statement is only reached when the statement ends: behind a "return" the compiler refuses it. What follows in its own list goes. */
  private static boolean isPassed(Statement s) {
    int from = Code.end(s), to = from; for (Statement x = Code.after(s); x != null && !(x instanceof SwitchCase); x = Code.after(x)) to = Code.end(x);
    for (ASTNode at = s, up; ; at = up) {
      up = at.getParent() instanceof CatchClause c ? c.getParent() : at.getParent(); ASTNode own = at; if (!(up instanceof Statement)) return false;
      if (at != s && StatementText.isListed((Statement) at) && Code.after((Statement) at) instanceof Statement next && !(next instanceof SwitchCase)) return true; if (StatementFlow.isLeft((Statement) up, from, to)) return false;
      if (up instanceof IfStatement i && (i.getElseStatement() == null || StatementFlow.completes(i.getThenStatement() == at ? i.getElseStatement() : i.getThenStatement()))) return false;
      if (up instanceof TryStatement y && y.getFinally() != at && (y.getBody() != at && StatementFlow.completes(y.getBody()) || y.catchClauses().stream().anyMatch(c -> ((CatchClause) c).getBody() != own && StatementFlow.completes(((CatchClause) c).getBody())))) return false;
      if (up instanceof SwitchStatement w) {
        List<List<Statement>> groups = StatementRules.groups(w.statements()); if (!((SwitchCase) w.statements().get(0)).isSwitchLabeledRule()) groups = groups.subList(groups.size() - 1, groups.size());
        if (w.statements().stream().noneMatch(x -> x instanceof SwitchCase c && StatementFlow.isDefault(c)) || groups.stream().anyMatch(g -> !g.contains(own) && g.stream().allMatch(x -> x instanceof SwitchCase || StatementFlow.completes(x)))) return false;
      } else if (Code.isLoop(up) && (up instanceof DoStatement d ? StatementFlow.isRepeated(d) : StatementFlow.stops((Statement) up))) return false;
    }
  }
  /** Whether the labels name every value. */
  static boolean isFull(Expression over, List<StatementRules.Rule> all) {
    ITypeBinding type = Code.type(over); boolean patterns = false; java.util.Set<String> names = new java.util.HashSet<>(); for (StatementRules.Rule x : all) { if (x.rest) return true; for (Expression e : x.labels) { patterns |= e instanceof Pattern; if (Code.variable(e) instanceof IVariableBinding v && v.isEnumConstant()) names.add(v.getName()); } } if (patterns) return true;
    if (type == null || !type.isEnum()) return false; for (IVariableBinding f : type.getErasure().getDeclaredFields()) if (f.isEnumConstant() && !names.contains(f.getName())) return false; return true;
  }

  // ---- default
  private void misplaced(ASTNode n, List<?> all, boolean arrows) {
    List<List<Statement>> groups = StatementRules.groups(all); SwitchCase last = null; for (Object item : all) if (item instanceof SwitchCase c) last = c;
    for (Object item : all) {
      if (!(item instanceof SwitchCase c) || c == last || !StatementFlow.isDefault(c)) continue; int from = c.getStartPosition(); if (!c.isDefault()) for (Object e : c.expressions()) if (e instanceof CaseDefaultExpression d) from = d.getStartPosition(); Report.Problem p = r.add("DefaultNotLastCaseInSwitch", from, from + 7, "'default' is not the last branch of the 'switch'");
      int at = 0; while (!groups.get(at).contains(c)) at++; List<Statement> group = groups.get(at), before = at == 0 ? null : groups.get(at - 1), rest = groups.get(groups.size() - 1); if (group.stream().filter(s -> s instanceof SwitchCase).count() > 1 || group.size() < 2) return; Statement stop = group.get(group.size() - 1), end = rest.get(rest.size() - 1);
      if (!arrows && (!(stop instanceof BreakStatement || stop instanceof YieldStatement) || before != null && before.stream().allMatch(s -> s instanceof SwitchCase || StatementFlow.ends(s)))) return; if (!arrows) { List<StatementRules.Rule> own = new ArrayList<>(); for (List<Statement> g : groups) own.add(new StatementRules.Rule("", g)); if (StatementRules.isShared(own)) return; }
      int to = groups.get(at + 1).get(0).getStartPosition(), behind = t.behind(stop), start = c.getStartPosition(), close = t.behind(end); String in = at(n, all), text = Intentions.moved(r.text(start, behind), t.indent(c), in); boolean open = !arrows && rest.stream().allMatch(s -> s instanceof SwitchCase || StatementFlow.ends(s));
      Report.Edit cut = t.without(start, behind); if (cut.start() == start && r.text(behind, to).isBlank()) cut = new Report.Edit(start, to, ""); p.fix("Make 'default' the last case", cut.start(), cut.end(), ""); p.fix("Make 'default' the last case", close, close, (open ? this.end + in + t.step() + "break;" : "") + this.end + in + text); return;
    }
  }

  // ---- branches that say the same
  /** One branch as it stands in the file. */
  private final class Branch {
    final List<SwitchCase> labels = new ArrayList<>(); final List<Statement> body = new ArrayList<>(); boolean rest, empty, bound, binds; final List<Expression> values = new ArrayList<>(); List<String> words; Statement stop; int next;
    Branch(List<Statement> group) {
      for (Statement s : group) if (s instanceof SwitchCase c) { labels.add(c); rest |= StatementFlow.isDefault(c); for (Object e : c.expressions()) if (!(e instanceof CaseDefaultExpression)) { values.add((Expression) e); empty |= e instanceof NullLiteral; bound |= e instanceof Pattern; binds |= e instanceof GuardedPattern || !Intentions.binds((Expression) e).stream().allMatch(v -> v.getName().isEmpty() || v.getName().equals("_")); } } else body.add(s);
      if (body.size() > 1 && body.get(body.size() - 1) instanceof BreakStatement b && b.getLabel() == null) stop = body.remove(body.size() - 1);
    }
    int start() { return labels.get(0).getStartPosition(); }
    Statement last() { return body.get(body.size() - 1); }
    int end() { return Code.end(stop == null ? body.isEmpty() ? labels.get(labels.size() - 1) : last() : stop); }
  }
  private void repeated(ASTNode n, List<?> all, boolean arrows) {
    List<Branch> list = new ArrayList<>(); Branch rest = null, last = null; boolean over = false;
    // Of two branches with arrows in one line only the first is looked at.
    for (List<Statement> g : StatementRules.groups(all)) { Branch b = new Branch(g); if (last != null) last.next = b.start(); boolean same = arrows && last != null && last == (list.isEmpty() ? null : list.get(list.size() - 1)) && !r.text(last.end(), b.start()).contains("\n"); last = b; b.next = Code.end(n) - 1; if (same) continue; list.add(b); if (b.rest) rest = b; }
    for (int i = 0; i < list.size(); i++) {
      Branch b = list.get(i); boolean entered = over; List<Statement> g = b.body; over = !arrows && b.stop == null && g.stream().allMatch(StatementFlow::ends); Branch like = null; if (g.isEmpty() || entered || over && i < list.size() - 1) { continue; }
      if (rest != null && b != rest && isLike(list, b, rest, arrows)) like = rest; else for (int j = 0; j < i && like == null && b != rest; j++) { Branch a = list.get(j); if (a != rest && isMergeable(list, a, b, arrows) && isLike(list, b, a, arrows)) like = a; }
      if (like != null) report(b, like, arrows);
    }
  }
  /** Whether the labels of a branch can stand beside those of an earlier one. A pattern that moves might come before one that it covers. */
  private boolean isMergeable(List<Branch> all, Branch a, Branch b, boolean arrows) {
    if (a.binds || b.binds || arrows && (a.empty || b.empty)) return false; return !a.bound && !b.bound || a.bound && b.bound && all.subList(all.indexOf(a), all.indexOf(b)).stream().allMatch(x -> x == a || x.bound && !x.binds && isLike(all, x, a, arrows));
  }
  private boolean isLike(List<Branch> all, Branch a, Branch b, boolean arrows) {
    if (a.body.size() != b.body.size() || a.body.isEmpty() || !arrows && (b.stop == null && b != all.get(all.size() - 1) && b.body.stream().allMatch(StatementFlow::ends) || all.indexOf(b) > 0 && isEntered(all, b))) return false;
    if (!StatementTwins.shape(a.body).equals(StatementTwins.shape(b.body)) || !new StatementTwins().same(a.body, b.body)) return false; return (a.stop == null) == (b.stop == null) || a.body.stream().allMatch(StatementFlow::completes) && b.body.stream().allMatch(StatementFlow::completes);
  }
  private static boolean isEntered(List<Branch> all, Branch b) { int i = all.indexOf(b); Branch before = all.get(i - 1); return b.rest ? false : before.stop == null && !before.body.isEmpty() && before.body.stream().allMatch(StatementFlow::ends); }
  /** The comments of a branch, up to the next label. */
  private List<String> words(Branch b) { if (b.words == null) { b.words = new ArrayList<>(); for (Comment c : t.comments(b.start(), b.next)) b.words.add(t.text(c).replaceAll("\\s+", " ")); } return b.words; }
  private void report(Branch b, Branch like, boolean arrows) {
    boolean quiet = !words(b).equals(words(like)); int from = b.body.get(0).getStartPosition(), to = arrows ? Code.end(b.last()) : t.behind(quiet ? b.last() : b.body.get(0)); String title; Report.Problem p;
    int next = b.next, stop = t.behind(b.stop == null ? b.last() : b.stop); String in = t.indent(b.labels.get(0)), words = quiet ? saved(b, stop, like, in) : "";
    if (like.rest) {
      p = r.add("DuplicateBranchesInSwitch", from, to, "This branch does the same as the default one"); if (quiet) p.offered(); boolean other = false;
      if (!b.empty) { title = "Delete redundant 'switch' branch"; cut(p, title, b.start(), stop, next, words); other = true; }
      if (!b.binds && !b.bound && (b.empty || !arrows)) { title = "Merge with the default 'switch' branch"; Report.Problem q = other ? p.other() : p; if (quiet) q.offered(); cut(q, title, b.start(), stop, next, ""); SwitchCase d = null; for (SwitchCase c : like.labels) if (StatementFlow.isDefault(c)) d = c; q.fix(title, d.getStartPosition(), d.getStartPosition(), words); joined(q, title, like, b, d, arrows); } return;
    }
    title = "Merge with 'case " + t.text(like.values.get(0)) + "'"; p = r.add("DuplicateBranchesInSwitch", from, to, "This branch does the same as 'case " + t.text(like.values.get(0)) + "'"); if (quiet) p.offered(); SwitchCase c = like.labels.get(like.labels.size() - 1); String labels = labels(b);
    if (r.level >= 14 && !b.empty && !like.empty) { int end = Code.end((ASTNode) c.expressions().get(c.expressions().size() - 1)); p.fix(title, end, end, ", " + labels); } else p.fix(title, Code.end(c), Code.end(c), end + t.indent(c) + t.text(b.labels.get(0))); cut(p, title, b.start(), stop, next, words);
  }
  /** The comments of a branch that goes, without those that the other one has as well. */
  private String saved(Branch b, int stop, Branch like, String in) { StringBuilder out = new StringBuilder(); for (Comment c : t.comments(b.start(), stop)) if (!words(like).contains(t.text(c).replaceAll("\\s+", " "))) out.append(t.text(c)).append(end).append(in); return out.toString(); }
  private String labels(Branch b) { List<String> all = new ArrayList<>(); for (Expression e : b.values) all.add(t.text(e)); return String.join(", ", all); }
  private void joined(Report.Problem p, String title, Branch rest, Branch b, SwitchCase d, boolean arrows) {
    if (b.empty) { if (d.isDefault()) p.fix(title, d.getStartPosition(), d.getStartPosition() + 7, "case null, default"); return; } SwitchCase c = rest.labels.indexOf(d) > 0 ? rest.labels.get(rest.labels.indexOf(d) - 1) : null;
    if (c != null && r.level >= 14) { int end = Code.end((ASTNode) c.expressions().get(c.expressions().size() - 1)); p.fix(title, end, end, ", " + labels(b)); } else p.fix(title, d.getStartPosition(), d.getStartPosition(), t.text(b.labels.get(0)) + end + t.indent(d));
  }
  /** Takes a branch out; what stays of it is its comments. */
  private void cut(Report.Problem p, String title, int from, int to, int next, String words) { if (!words.isEmpty()) { p.fix(title, from, to, t.ended(words, to, t.indent(from))); return; } Report.Edit e = t.without(from, to); if (e.start() == from && r.text(to, next).isBlank()) p.fix(title, from, next, ""); else p.fix(title, e.start(), e.end(), ""); }

  // ---- one branch
  private void few(ASTNode n, Expression over, List<?> all, int open) {
    int count = 0; boolean rest = false, patterns = false; for (Object item : all) if (item instanceof SwitchCase c) { rest |= StatementFlow.isDefault(c); for (Object e : c.expressions()) if (!(e instanceof CaseDefaultExpression)) { count++; patterns |= e instanceof Pattern; } }
    if (count >= r.number("SwitchStatementWithTooFewBranches.m_limit", 2) || patterns && (!rest || r.on("SwitchStatementWithTooFewBranches.ignorePatternSwitch"))) return;
    Report.Problem p = r.add("SwitchStatementWithTooFewBranches", n.getStartPosition(), n.getStartPosition() + 6, count == 0 ? "The 'switch' has only a default branch" : "An 'if' says the same as this 'switch' with " + count + " label" + (count == 1 ? "" : "s"));
    String title = count == 0 ? "Unwrap 'switch'" : "Replace 'switch' with 'if'"; if (count > 1) return; Statement jump = n instanceof Statement s ? s : null; List<StatementRules.Rule> found = rules.rules(all, jump, open, Code.end(n) - 1); if (jump == null) { alone(p, title, (SwitchExpression) n, over, found); return; }
    StatementRules.Rule one = null, other = null; int at = 0; for (StatementRules.Rule x : found) if (x.rest) other = x; else { one = x; at = found.indexOf(x); } List<List<Statement>> groups = StatementRules.groups(all); boolean falls = found.size() == 2 && groups.get(0).stream().allMatch(s -> s instanceof SwitchCase || StatementFlow.ends(s)) && !((SwitchCase) all.get(0)).isSwitchLabeledRule(); if (falls && at == 1) return;
    if (count > 0) for (List<Statement> g : groups) if (g.size() > 1 && g.get(1) instanceof SwitchCase && StatementFlow.isDefault((SwitchCase) g.get(0))) return; ASTNode next = StatementFlow.next(jump); boolean goes = false; for (StatementRules.Rule x : found) { boolean ends = x.body.stream().allMatch(StatementFlow::completes) || !(falls && x == one) && !x.edits.isEmpty(); goes |= ends && !(falls && x == one); if (!leaves(x, jump, next, falls && x == one)) return; }
    // Nothing would lead to the code behind the switch any more.
    if (!goes && other != null && next instanceof Statement && !Code.isLoop(next) && isReached(jump)) return; if (falls && StatementRules.isShared(found)) return;
    boolean alone = one == null; Statement top = alone ? top(jump) : jump; boolean listed = StatementText.isListed(top); String in = t.indent(top), deeper = in + t.step(), words = t.saved(n.getStartPosition(), Code.end((ASTNode) all.get(0)), in, one != null && found.get(0) == one ? new int[] { ((ASTNode) all.get(0)).getStartPosition(), Code.end((ASTNode) all.get(0)) } : new int[0]); int from = top.getStartPosition(), to = listed ? t.behind(top) : Code.end(top); String after = r.text(Code.end(top), to);
    if (alone) { for (Statement s : other.body) if (!StatementText.isListed(s)) return; String start = effects.isPure(over) ? "" : t.text(over) + ";" + end + in; boolean block = !listed || other.body.stream().anyMatch(s -> StatementNames.isAgain(s, top)); String code = lines(other, block ? deeper : in); if (block) code = t.block(code, in); p.fix(title, from, to, (words + start + code).stripTrailing() + after); if ((words + start + code).isBlank()) { p.edits.clear(); t.remove(p, title, top); } return; }
    // Without "else" the compiler refuses what follows behind a "return", even where a reader sees that nobody gets there.
    boolean leaves = listed && other != null && !falls && isLeft(one) && isLeft(other) && !(Code.after(top) instanceof Statement s && !(s instanceof SwitchCase) && !other.body.stream().allMatch(StatementFlow::completes)), second = other != null && !lines(other, in).isEmpty(), shared = second && !falls && StatementRules.isShared(found); String test = test(over, one.labels.get(0), n), behind = second && !falls && !leaves ? lines(other, deeper) : null; if (test == null) return;
    String own = shared ? shared(one, other) : "", before = shared ? shared(other, one) : ""; if (own == null || before == null) return; if (behind != null && !own.isEmpty()) behind = own + end + deeper + behind;
    String code = "if (" + test + ") " + t.block((before.isEmpty() ? "" : before + end + deeper) + lines(one, deeper), in) + (behind == null ? "" : " else " + t.block(behind, in)); if (second && (falls || leaves)) { if (listed && !(falls && other.body.stream().anyMatch(s -> StatementNames.isAgain(s, top)))) code += end + in + (own.isEmpty() ? "" : own + end + in) + lines(other, in); else code = listed ? code + end + in + t.block(lines(other, deeper), in) : t.block(Intentions.moved(code, in, deeper) + end + deeper + lines(other, deeper), in); } p.fix(title, from, to, words + code + after);
  }
  /** Whether nothing behind the switch runs after a branch. */
  private static boolean isLeft(StatementRules.Rule x) { return x.edits.isEmpty() && x.body.stream().anyMatch(s -> !StatementFlow.ends(s)); }
  private static boolean isReached(Statement jump) { boolean[] left = { false }; jump.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement b) { left[0] |= StatementRules.past(b) == jump; return false; } }); return left[0]; }
  /** Makes each "break" that stays in a branch the jump that comes next. False when nothing says the same there. falls: the branch goes on in the next one, so that every "break" stays. */
  private boolean leaves(StatementRules.Rule x, Statement jump, ASTNode next, boolean falls) {
    if (falls) x.edits.clear(); List<BreakStatement> all = new ArrayList<>(); for (Statement s : x.body) s.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement b) { if (StatementRules.past(b) == jump) all.add(b); return false; } });
    for (BreakStatement b : all) {
      if (x.edits.stream().anyMatch(e -> e.start() <= b.getStartPosition() && e.end() >= Code.end(b))) continue;
      String word = word(b, jump, next); if (word == null) return false; x.edits.add(new Report.Edit(b.getStartPosition(), Code.end(b), word));
    }
    return true;
  }
  private String word(BreakStatement b, Statement jump, ASTNode next) {
    if (next == null) return null; if (next instanceof MethodDeclaration || next instanceof LambdaExpression) return "return;"; boolean again = Code.isLoop(next) || next instanceof ContinueStatement c && c.getLabel() == null, out = next instanceof BreakStatement o && o.getLabel() == null;
    for (ASTNode up = b.getParent(); up != jump; up = up.getParent()) if (again && Code.isLoop(up) || out && (Code.isLoop(up) || up instanceof SwitchStatement)) return null; if (Code.isLoop(next)) return "continue;";
    java.util.Set<String> names = new java.util.HashSet<>(); next.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { names.add(n.getIdentifier()); return true; } }); boolean[] hidden = { false }; jump.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { hidden[0] |= n instanceof VariableDeclaration v && names.contains(v.getName().getIdentifier()); return !hidden[0]; } });
    return hidden[0] ? null : Intentions.moved(t.text(next), t.indent(next), t.indent(b));
  }
  /** Declares again what the first branch did for the second one. */
  private String shared(StatementRules.Rule one, StatementRules.Rule other) {
    StringBuilder out = new StringBuilder(); for (Statement s : one.body) if (s instanceof VariableDeclarationStatement d) for (Object item : d.fragments()) { VariableDeclarationFragment f = (VariableDeclarationFragment) item; if (f.resolveBinding() == null || other.body.stream().noneMatch(x -> !Code.uses(x, f.resolveBinding()).isEmpty())) continue; if (d.getType().isVar()) return null; out.append(out.isEmpty() ? "" : " ").append(t.text(d.getType())).append(' ').append(f.getName()).append("[]".repeat(f.getExtraDimensions())).append(";"); }
    return out.toString();
  }
  /** The code of a branch with its comments, without braces of its own. */
  private String lines(StatementRules.Rule x, String in) {
    StringBuilder out = new StringBuilder(); for (Comment c : x.head) out.append(out.isEmpty() ? "" : end + in).append(t.text(c)); List<Statement> all = x.inside(); boolean open = all != x.body; int from = open ? x.last().getStartPosition() + 1 : all.isEmpty() ? 0 : all.get(0).getStartPosition(), to = open ? Code.end(x.last()) - 1 : all.isEmpty() ? 0 : Code.end(x.last());
    String code = t.edited(from, to, x.edits); if (open) { int skip = from; while (skip < to && Character.isWhitespace(r.text.charAt(skip))) skip++; code = Intentions.moved(code.strip(), t.indent(skip), in); } else code = Intentions.moved(code, t.indent(from), in); if (!code.isEmpty()) out.append(out.isEmpty() ? "" : end + in).append(code);
    int kept = to; for (Comment c : x.tail) { out.append(out.isEmpty() ? "" : r.text(kept, c.getStartPosition()).contains("\n") ? end + in : " ").append(t.text(c)); kept = Code.end(c); } return out.toString();
  }
  /** The condition for one label. */
  private String test(Expression over, Expression label, ASTNode place) {
    if (label instanceof NullLiteral) return t.in(over, 9) + " == null"; ITypeBinding type = Code.type(over); Expression guard = label instanceof GuardedPattern g ? g.getExpression() : null; Pattern pattern = label instanceof GuardedPattern g ? g.getPattern() : label instanceof Pattern q ? q : null; boolean full = StatementNulls.isFull(over); String own = full ? t.in(over, 10) : "~java.util.Objects.requireNonNull(" + t.bare(over) + ")";
    if (pattern != null) return own + " instanceof " + t.text(pattern) + (guard == null ? "" : " && " + t.in(guard, 5)); if (type == null) return null; if (Code.isString(over)) return t.in(over, 16) + ".equals(" + t.bare(label) + ")";
    if (Code.variable(label) instanceof IVariableBinding v && v.isEnumConstant()) return (full ? t.in(over, 9) : own) + " == " + t.type(v.getDeclaringClass(), place) + "." + v.getName(); return t.in(over, 9) + " == " + t.in(label, 9);
  }
  /** switch (a) { default -> 3; } */
  private void alone(Report.Problem p, String title, SwitchExpression n, Expression over, List<StatementRules.Rule> found) {
    if (found.size() != 1 || !found.get(0).rest || !found.get(0).labels.isEmpty() || found.get(0).body.size() != 1 || !(found.get(0).last() instanceof YieldStatement y) || !y.isImplicit()) return; Statement s = Code.around(n, Statement.class); String words = t.saved(n.getStartPosition(), y.getExpression().getStartPosition(), t.indent(n));
    if (!effects.isPure(over)) { if (Code.outmost(n).getParent() != s || !StatementText.isListed(s) || !(over instanceof MethodInvocation)) return; p.fix(title, s.getStartPosition(), s.getStartPosition(), t.text(over) + ";" + end + t.indent(s)); } ASTNode up = n.getParent(); boolean tight = up instanceof InfixExpression || up instanceof PrefixExpression || up instanceof CastExpression || up instanceof MethodInvocation m && m.getExpression() == n; p.fix(title, n, words + (tight ? t.in(y.getExpression(), 16) : t.text(y.getExpression())));
  }
}
