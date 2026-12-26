import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** The branches of a switch, and how they are written with arrows, as code or as the value of the whole switch. */
final class StatementRules {
  final StatementText t; private final Report r; private final String end;
  StatementRules(StatementText text) { t = text; r = t.r; end = t.end; }

  /** One branch: its label, what it does without the "break" at its end, and the comments above the label, before the code and behind it. */
  static final class Rule {
    String label; boolean rest; List<Statement> body; List<Comment> above = new ArrayList<>(), head = new ArrayList<>(), tail = new ArrayList<>(); final List<Report.Edit> edits = new ArrayList<>(); List<Expression> labels = List.of();
    Rule(String label, List<Statement> body) { this.label = label; this.body = new ArrayList<>(body); }
    Statement last() { return body.isEmpty() ? null : body.get(body.size() - 1); }
    /** The statements, also those in braces that hold all of them. */
    List<Statement> inside() { return body.size() == 1 && body.get(0) instanceof Block b ? Code.list(b) : body; }
  }

  // ---- reading
  /** What follows the labels of each branch. Labels one after the other belong to the same branch. */
  static List<List<Statement>> groups(List<?> all) {
    List<List<Statement>> found = new ArrayList<>(); boolean labels = false; for (Object item : all) { boolean label = item instanceof SwitchCase; if (label && !labels || found.isEmpty()) found.add(new ArrayList<>()); found.get(found.size() - 1).add((Statement) item); labels = label; } return found;
  }
  /** The branches of a switch, close is the place of its last brace. */
  List<Rule> rules(List<?> all, Statement jump, int open, int close) {
    List<Rule> rules = new ArrayList<>(); List<List<Statement>> groups = groups(all); List<Comment> above = new ArrayList<>(t.comments(open, groups.isEmpty() ? close : groups.get(0).get(0).getStartPosition()));
    for (int g = 0; g < groups.size(); g++) {
      List<Statement> group = groups.get(g), body = new ArrayList<>(); List<Expression> labels = new ArrayList<>(); boolean rest = false, empty = false; int colon = 0, next = g + 1 < groups.size() ? groups.get(g + 1).get(0).getStartPosition() : close;
      for (Statement s : group) if (s instanceof SwitchCase c) { rest |= StatementFlow.isDefault(c); colon = Code.end(c); for (Object e : c.expressions()) { if (e instanceof CaseDefaultExpression) continue; labels.add((Expression) e); empty |= e instanceof NullLiteral; } } else body.add(s);
      List<String> names = new ArrayList<>(); for (Expression e : labels) if (!rest || e instanceof NullLiteral) names.add(t.text(e)); Rule x = new Rule(rest && !empty ? "default" : "case " + String.join(", ", names) + (rest ? ", default" : ""), body); x.rest = rest; x.labels = labels; x.above = above; int stop = body.isEmpty() ? colon : Code.end(x.last());
      if (isJump(x.last(), jump)) x.body.remove(x.body.size() - 1); else if (x.last() != null) jumps(x.last(), jump, x.edits); above = new ArrayList<>(); int first = x.body.isEmpty() ? next : x.body.get(0).getStartPosition(), kept = x.body.isEmpty() ? next : Code.end(x.last()), line = r.text.indexOf('\n', stop); if (line < 0 || line > next || g == groups.size() - 1) line = next;
      for (Comment c : t.comments(group.get(0).getStartPosition(), next)) { int at = c.getStartPosition(); boolean inLabel = false; for (Expression e : labels) inLabel |= names.contains(t.text(e)) && at >= e.getStartPosition() && at < Code.end(e); if (inLabel) continue; if (at >= stop && at >= line) above.add(c); else if (at < first) x.head.add(c); else if (at >= kept) x.tail.add(c); }
      rules.add(x);
    }
    return rules;
  }
  private static boolean isJump(Statement s, Statement jump) { return jump != null && s instanceof BreakStatement b && past(b) == jump; }
  /** The statement that a "break" ends, without its label. */
  static Statement past(BreakStatement b) { Statement to = StatementFlow.target(b); while (to instanceof LabeledStatement l) to = l.getBody(); return to; }
  /** The edits for each "break" at the end of a statement: the code goes on behind the switch anyway. */
  void jumps(Statement s, Statement jump, List<Report.Edit> edits) {
    if (isJump(s, jump)) edits.add(StatementText.isListed(s) ? t.without(s.getStartPosition(), Code.end(s)) : new Report.Edit(s.getStartPosition(), Code.end(s), "{ }"));
    else if (s instanceof Block b && !b.statements().isEmpty()) jumps(Code.list(b).get(b.statements().size() - 1), jump, edits); else if (s instanceof IfStatement i) { jumps(i.getThenStatement(), jump, edits); if (i.getElseStatement() != null) jumps(i.getElseStatement(), jump, edits); }
    else if (s instanceof LabeledStatement l) jumps(l.getBody(), jump, edits); else if (s instanceof SynchronizedStatement y) jumps(y.getBody(), jump, edits); else if (s instanceof TryStatement w) { jumps(w.getBody(), jump, edits); for (Object c : w.catchClauses()) jumps(((CatchClause) c).getBody(), jump, edits); }
  }
  /** Whether a branch declares a variable that another one uses. */
  static boolean isShared(List<Rule> rules) {
    for (Rule x : rules) for (Statement s : x.body) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) if (((VariableDeclarationFragment) f).resolveBinding() instanceof IVariableBinding v) for (Rule other : rules) if (other != x) for (Statement one : other.body) if (!Code.uses(one, v).isEmpty()) return true;
    return false;
  }

  // ---- writing
  /** Comments and code after an arrow, for a line with this indentation. */
  String single(List<Comment> head, String code, List<Comment> tail, int kept, String in) {
    StringBuilder out = new StringBuilder(); for (Comment c : head) out.append(t.text(c)).append(c.isBlockComment() && head.get(head.size() - 1) == c && !t.text(c).contains("\n") ? " " : end + in + t.step()); out.append(code); return behind(out, tail, kept, in + t.step());
  }
  private String behind(StringBuilder out, List<Comment> tail, int kept, String in) { for (Comment c : tail) { out.append(r.text(kept, c.getStartPosition()).contains("\n") ? end + in : " ").append(t.text(c)); kept = Code.end(c); } return out.toString(); }
  /** "case 1 -> code;" */
  String arrow(Rule x, String in) {
    if (x.body.size() == 1 && (x.last() instanceof ExpressionStatement || x.last() instanceof ThrowStatement)) return x.label + " -> " + single(x.head, code(x, in + t.step()), x.tail, Code.end(x.last()), in);
    if (x.body.size() == 1 && x.last() instanceof Block) return x.label + " -> " + single(x.head, code(x, in), x.tail, Code.end(x.last()), in); return x.label + " -> " + block(x, in);
  }
  private String code(Rule x, String in) { int from = x.body.get(0).getStartPosition(); return Intentions.moved(t.edited(from, Code.end(x.last()), x.edits), t.indent(from), in); }
  private String block(Rule x, String in) {
    String deeper = in + t.step(); StringBuilder out = new StringBuilder("{"); int brace = -1; for (Comment c : x.head) { out.append(brace < 0 && c.isLineComment() && t.lineStart(c.getStartPosition()) == c.getStartPosition() ? " " : end + deeper).append(t.text(c)); brace = 0; }
    if (!x.body.isEmpty()) out.append(end).append(deeper).append(code(x, deeper)); behind(out, x.tail, x.body.isEmpty() ? 0 : Code.end(x.last()), deeper); return out.append(end).append(in).append("}").toString();
  }
  /** "case 1:" with the code below it and a "break" where it doesn't leave by itself. */
  private String colon(Rule x, String in) {
    String deeper = in + t.step(), labels = r.level >= 14 || x.rest ? x.label + ":" : x.label.replace(", ", ":" + end + in + "case ") + ":"; StringBuilder out = new StringBuilder(labels); boolean own = x.body.stream().anyMatch(s -> s instanceof VariableDeclarationStatement || s instanceof TypeDeclarationStatement); if (own) out.append(" {"); for (Comment c : x.head) out.append(end).append(deeper).append(t.text(c));
    if (!x.body.isEmpty()) out.append(end).append(deeper).append(code(x, deeper)); behind(out, x.tail, x.body.isEmpty() ? 0 : Code.end(x.last()), deeper); if (x.body.stream().allMatch(StatementFlow::ends)) out.append(end).append(deeper).append("break;"); if (own) out.append(end).append(in).append("}"); return out.toString();
  }
  private StringBuilder open(String header, List<Comment> first) { StringBuilder out = new StringBuilder(header).append(Character.isWhitespace(header.charAt(header.length() - 1)) ? "{" : " {"); for (Comment c : first) out.append(' ').append(t.text(c)); return out; }
  /** The whole switch. */
  String whole(String header, List<Comment> first, List<Rule> rules, String in, String at, boolean arrows) {
    StringBuilder out = open(header, first); for (Rule x : rules) { out.append(end).append(at); for (Comment c : x.above) out.append(t.text(c)).append(end).append(at); out.append(arrows ? arrow(x, at) : colon(x, at)); } return out.append(end).append(in).append("}").toString();
  }

  // ---- a switch with a value
  /** How the branches give a value: they return it, or they set the same variable. */
  static final class Value {
    IVariableBinding variable; Statement next; VariableDeclarationStatement from; Expression old; boolean apart; int most;
  }
  /** Whether a statement jumps somewhere, apart from a "return" when the branches return. One out of another switch is a jump, too, and the code of a lambda counts like all other. */
  private static boolean jumps(ASTNode n, boolean returns) {
    boolean[] found = { false }; n.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode x) { found[0] |= x instanceof BreakStatement || x instanceof ContinueStatement || x instanceof YieldStatement y && !y.isImplicit() || x instanceof ReturnStatement back && (!returns || isWithin(back, n)); return !found[0]; }
    }); return found[0];
  }
  private static boolean isWithin(ReturnStatement s, ASTNode n) { for (ASTNode at = s; at != n; at = at.getParent()) if (at.getParent() instanceof SwitchStatement) return true; return false; }
  /** What a switch can be the value of, or null. full: some branch runs for every value. */
  Value value(Statement whole, List<Rule> rules, boolean full) { return value(whole, whole, rules, full, "default", false); }
  /** The same for the statements from one to another; missing is the label for what no branch names, short: nothing stands behind the code of a branch but its comments. */
  Value value(Statement whole, Statement end, List<Rule> rules, boolean full, String missing, boolean apart) {
    if (rules.isEmpty() || isShared(rules)) return null; Value value = new Value(); boolean returns = false; int sets = 0; Statement next = StatementText.isListed(whole) ? Code.after(end) : null; Rule rest = null; for (Rule x : rules) if (x.rest) rest = x; if (rest != null && rest.last() instanceof Block b && rest.inside().isEmpty() && !t.hasComment(b)) rest.body.clear();
    for (Rule x : rules) {
      List<Statement> all = x.inside(); Statement last = all.isEmpty() ? null : all.get(all.size() - 1); value.most = Math.max(value.most, all.size()); if (last instanceof ReturnStatement s) { if (s.getExpression() == null) return null; returns = true; } else if (last == null && x == rest) returns |= next instanceof ReturnStatement; else if (last == null) return null;
      else if (!(last instanceof ThrowStatement)) { if (x.body != all || !(Code.expression(last) instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || !(Code.own(a.getLeftHandSide()) instanceof IVariableBinding v) || v.isField() || v.isParameter() || value.variable != null && !v.isEqualTo(value.variable)) return null; value.variable = v; sets++; }
    }
    if (returns == sets > 0) return null; for (Rule x : rules) for (Statement s : x.body) if (jumps(s, returns)) return null;
    if (returns) {
      boolean ends = next instanceof ReturnStatement b && b.getExpression() != null || next instanceof ThrowStatement; if (rest != null && !rest.body.isEmpty()) return value;
      // With a label for every value nobody gets to what stands behind the switch: it goes.
      if (full && rest == null) { for (Statement at = next; at != null && !(at instanceof SwitchCase); at = Code.after(at)) value.next = at; return value; } if (!ends) return null; value.next = next;
      if (rules.stream().noneMatch(x -> x.inside().size() > 0 && x.inside().get(x.inside().size() - 1) instanceof ReturnStatement)) return null; if (rest == null) { if (missing == null) return null; rules.add(rest = new Rule(missing, List.of())); } rest.rest = true; rest.body.add(next); int behind = apart ? t.behind(end) : Code.end(end); if (behind > Code.end(end)) { Rule before = rules.get(rules.size() - 2); before.tail.addAll(t.comments(Code.end(end), behind)); } rest.head.addAll(t.comments(behind, next.getStartPosition())); return value;
    }
    if (rest != null && rest.body.isEmpty()) return null; int used = 0; for (Rule x : rules) for (Statement s : x.body) used += Code.uses(s, value.variable).size(); boolean plain = used == sets && Code.uses(whole.getParent(), value.variable).stream().filter(u -> u.getStartPosition() >= whole.getStartPosition() && u.getStartPosition() < Code.end(end)).count() == sets;
    if (plain && StatementText.isListed(whole) && Code.before(whole) instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && d.fragments().get(0) instanceof VariableDeclarationFragment f && StatementText.is(value.variable, f.resolveBinding())) value.from = d;
    VariableDeclarationFragment f = r.unit.findDeclaringNode(value.variable) instanceof VariableDeclarationFragment own ? own : null; if (f == null) return null; Expression old = f.getInitializer();
    if (rest == null && !full) {
      if (old == null && value.from != null) return null; boolean fixed = value.from != null && old != null && (old instanceof NullLiteral || old.resolveConstantExpressionValue() != null); if (!fixed) value.from = null; if (value.from == null && old == null && !isSetBefore(whole, value.variable)) return null; if (missing == null) return null;
      Rule x = new Rule(missing, List.of()); x.rest = true; value.old = fixed ? old : f.getName(); rules.add(x);
    } else if (value.from != null && old != null && !new StatementEffects(r).isPure(old)) { if (old instanceof MethodInvocation || old instanceof ClassInstanceCreation) value.apart = true; else value.from = null; }
    return value;
  }
  private static boolean isSetBefore(Statement s, IVariableBinding v) { for (Statement at = Code.before(s); at != null; at = Code.before(at)) if (Code.expression(at) instanceof Assignment a && StatementText.is(v, Code.own(a.getLeftHandSide()))) return true; return false; }
  /** "return switch (a) { case 1 -> 3; … };" in the place of the old code. */
  void put(Report.Problem p, String title, Statement whole, String header, List<Comment> first, List<Rule> rules, Value value, String in, String at) { put(p, title, whole, whole, header, first, rules, value, in, at); }
  void put(Report.Problem p, String title, Statement whole, Statement stop, String header, List<Comment> first, List<Rule> rules, Value value, String in, String at) {
    int from = value.from != null ? value.from.getStartPosition() : whole.getStartPosition(), to = t.behind(value.next != null ? value.next : stop); String start = "return ", words = "";
    if (value.variable != null) {
      start = value.variable.getName() + " = "; if (value.from != null) { VariableDeclarationFragment f = (VariableDeclarationFragment) value.from.fragments().get(0); int name = f.getExtraDimensions() > 0 ? Code.end((ASTNode) f.extraDimensions().get(f.getExtraDimensions() - 1)) : Code.end(f.getName()); words = t.saved(name, whole.getStartPosition(), in); start = (value.apart ? t.text(f.getInitializer()) + ";" + end + in : "") + r.text(from, name) + " = "; }
    }
    for (Rule x : rules) edit(x, value); StringBuilder code = new StringBuilder(words).append(start).append(whole(header, first, rules, value, in, at)).append(';');
    // The comments of what goes stay, but those of the last answer have a branch then.
    List<Comment> said = value.next == null || rules.stream().anyMatch(x -> x.body.contains(value.next)) ? List.of() : t.comments(Code.end(stop), to); if (value.next == null) code.append(r.text(Code.end(stop), to)); behind(code, said, Code.end(stop), in);
    if (!said.isEmpty() && said.get(said.size() - 1).isLineComment() && t.lineEnd(to) == to) code.append(end).append(in); p.fix(title, from, to, code.toString());
  }
  private void edit(Rule x, Value value) {
    for (Statement s : x.body) s.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { x.edits.add(new Report.Edit(n.getStartPosition(), n.getStartPosition() + 6, "yield")); return true; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } });
    if (value.variable != null && Code.expression(x.last()) instanceof Assignment a) x.edits.add(new Report.Edit(x.last().getStartPosition(), a.getRightHandSide().getStartPosition(), "yield "));
  }
  /** The same with a value in each branch. */
  String whole(String header, List<Comment> first, List<Rule> rules, Value value, String in, String at) {
    StringBuilder out = open(header, first);
    for (Rule x : rules) {
      out.append(end).append(at); for (Comment c : x.above) out.append(t.text(c)).append(end).append(at); out.append(x.label).append(" -> "); List<Statement> all = x.inside(); Statement only = all.size() == 1 ? all.get(0) : null; if (x.body.isEmpty()) { out.append(t.text(value.old)).append(";"); continue; }
      Expression e = only instanceof ReturnStatement b ? b.getExpression() : only instanceof YieldStatement y ? y.getExpression() : value != null && value.variable != null && Code.expression(only) instanceof Assignment a ? a.getRightHandSide() : null;
      if (e == null && !(only instanceof ThrowStatement)) { out.append(all == x.body ? block(x, at) : single(x.head, code(x, at), x.tail, Code.end(x.last()), at)); continue; }
      List<Comment> head = new ArrayList<>(x.head), tail = new ArrayList<>(); if (all != x.body) { Block b = (Block) x.last(); head.addAll(t.comments(b.getStartPosition(), only.getStartPosition())); tail.addAll(t.comments(Code.end(only), Code.end(b))); } if (e != null) { head.addAll(t.comments(only.getStartPosition(), e.getStartPosition())); tail.addAll(0, t.comments(Code.end(e), Code.end(only))); } tail.addAll(x.tail); ASTNode code = e == null ? only : e;
      out.append(single(head, Intentions.moved(t.edited(code.getStartPosition(), Code.end(code), x.edits), t.indent(code), at + t.step()) + (e == null ? "" : ";"), tail, Code.end(code), at));
    }
    return out.append(end).append(in).append("}").toString();
  }
}
