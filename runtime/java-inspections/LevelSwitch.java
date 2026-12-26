import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** case 1 -> …: a switch with arrows as an older Java writes it, with colons and breaks. */
final class LevelSwitch {
  private static final String TITLE = "Replace with old style 'switch' statement";
  private final Report r;
  LevelSwitch(Report report) { r = report; }

  void statement(SwitchStatement n) { if (isArrow(n.statements())) add(n).fix(TITLE, n, code(n, n.getExpression(), n.statements(), "", "", false)); }
  void expression(SwitchExpression n) {
    if (!isArrow(n.statements())) return; ASTNode up = n.getParent(); Statement s = null; String before, first = "", in;
    if (up instanceof ReturnStatement back) { s = back; before = "return "; }
    else if (up instanceof Assignment a && a.getRightHandSide() == n && a.getParent() instanceof ExpressionStatement e) { s = e; before = r.text(a.getLeftHandSide()) + " " + a.getOperator() + " "; }
    else if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement d) { s = d; before = f.getName() + " = "; in = r.line(d.getStartPosition()); String type = f.resolveBinding() == null ? null : d.getType().isVar() ? LevelTypes.written(f.resolveBinding().getType(), n) : r.text(d.getType()); if (type == null || d.fragments().size() > 1) { add(n); return; } StringBuilder dims = new StringBuilder(); for (Object item : f.extraDimensions()) dims.append(r.text((ASTNode) item)); first = type + " " + f.getName() + dims + ";" + in; }
    else return;
    String code = code(n, n.getExpression(), n.statements(), before, first, isOpen(n)); Report.Problem p = add(n); if (code != null) p.fix(TITLE, s, code);
  }
  private Report.Problem add(ASTNode n) { return r.add("EnhancedSwitchBackwardMigration", n.getStartPosition(), n.getStartPosition() + 6, "This 'switch' can be written with colons for an older Java"); }
  private boolean isArrow(List<?> all) { return r.on("EnhancedSwitchBackwardMigration") && !all.isEmpty() && all.get(0) instanceof SwitchCase c && c.isSwitchLabeledRule(); }
  /** Whether a value has no branch of its own for the rest: a statement has to say that nothing else comes. */
  private static boolean isOpen(SwitchExpression n) { for (Object item : n.statements()) if (item instanceof SwitchCase c) { if (c.isDefault()) return false; for (Object e : c.expressions()) if (e instanceof CaseDefaultExpression) return false; } return true; }

  private String code(ASTNode n, Expression on, List<?> all, String before, String first, boolean open) {
    boolean value = !before.isEmpty(); ASTNode whole = value ? Code.around(n, Statement.class) : n; String line = r.line(whole.getStartPosition()), step = r.text.contains("\n\t") ? "\t" : "    ", one = line + step, two = one + step; StringBuilder out = new StringBuilder(first).append("switch (").append(r.text(Code.bare(on))).append(") {"); int from = Code.end(on);
    for (int i = 0; i + 1 < all.size(); i += 2) {
      if (!(all.get(i) instanceof SwitchCase c) || !(all.get(i + 1) instanceof Statement body)) return null; out.append(comments(from, c.getStartPosition(), one));
      if (c.isDefault()) out.append(one).append("default:"); List<?> labels = c.expressions(); boolean guarded = !labels.isEmpty() && labels.get(labels.size() - 1) instanceof GuardedPattern; if (guarded || labels.stream().anyMatch(e -> e instanceof Pattern)) { ASTNode start = (ASTNode) labels.get(0), end = (ASTNode) labels.get(labels.size() - 1); out.append(one).append("case ").append(r.text(start.getStartPosition(), Code.end(end))).append(":"); } else for (Object e : labels) out.append(one).append(e instanceof CaseDefaultExpression ? "default:" : "case " + r.text((ASTNode) e) + ":");
      ASTNode last = labels.isEmpty() ? c : (ASTNode) labels.get(labels.size() - 1); String notes = comments(labels.isEmpty() ? c.getStartPosition() : Code.end(last), body.getStartPosition(), two), text = body(body, value, before, line, two, all); if (text == null) return null; out.append(notes).append(text); from = Code.end(body);
    }
    out.append(comments(from, Code.end(n) - 1, one)); if (open) out.append(one).append("default:").append(two).append("throw new IllegalArgumentException();"); return out.append(line).append("}").toString();
  }
  private String comments(int from, int to, String line) { StringBuilder out = new StringBuilder(); for (ASTNode c : LevelHelp.comments(r, from, to)) out.append(line).append(r.text(c)); return out.toString(); }
  private String body(Statement body, boolean value, String before, String line, String two, List<?> all) {
    String stop = before.equals("return ") ? "" : two + "break;";
    Expression only = body instanceof YieldStatement y ? y.getExpression() : Code.expression(body); if (only != null) return two + before + moved(r.text(only), only, two) + ";" + comments(Code.end(only), Code.end(body), two) + stop; if (body instanceof ThrowStatement) return two + moved(r.text(body), body, two); if (!(body instanceof Block b)) return null;
    List<YieldStatement> yields = new ArrayList<>(); boolean[] deep = { false }; if (value) b.accept(new ASTVisitor() {
      @Override public boolean visit(YieldStatement y) { yields.add(y); for (ASTNode up = y.getParent(); up != b && !before.equals("return "); up = up.getParent()) deep[0] |= Code.isLoop(up) || up instanceof SwitchStatement; return true; } @Override public boolean visit(SwitchExpression x) { return false; } @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } });
    if (deep[0]) return null; java.util.Map<ASTNode, String> words = new java.util.HashMap<>(); for (YieldStatement y : yields) { String set = before + r.text(y.getExpression()) + ";"; if (!before.equals("return ")) { set += (y.getParent() instanceof Block ? r.line(y.getStartPosition()) : " ") + "break;"; if (!(y.getParent() instanceof Block)) set = "{ " + set + " }"; } words.put(y, set); }
    String code = LevelHelp.with(r, b, words); code = code.substring(1, code.length() - 1).strip(); String end = ends(b) ? "" : two + "break;"; if (code.isEmpty()) return end;
    if (isShared(b, all)) return " {" + two + inner(code, b, two) + end + two.substring(0, two.length() - (two.endsWith("\t") ? 1 : 4)) + "}"; return two + inner(code, b, two) + end;
  }
  /** Whether another branch has a variable of the same name: without braces all of them would stand in one block. */
  private static boolean isShared(Block b, List<?> all) {
    Set<String> own = new HashSet<>(); for (Statement s : Code.list(b)) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) own.add(((VariableDeclaration) f).getName().getIdentifier()); boolean[] shared = { false };
    if (!own.isEmpty()) for (Object other : all) if (other != b) ((ASTNode) other).accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v && own.contains(v.getName().getIdentifier())) shared[0] = true; } }); return shared[0];
  }
  /** Whether the code behind a statement can't be reached, as the compiler sees it. */
  private static boolean ends(Statement s) {
    if (s == null) return false; if (Code.leaves(s)) return true; if (s instanceof Block b) { List<Statement> all = Code.list(b); return !all.isEmpty() && ends(all.get(all.size() - 1)); } if (s instanceof IfStatement i) return i.getElseStatement() != null && ends(i.getThenStatement()) && ends(i.getElseStatement()); if (s instanceof SynchronizedStatement y) return ends(y.getBody()); if (s instanceof LabeledStatement l) return ends(l.getBody()) && !isLeft(l.getBody(), l.getLabel().getIdentifier());
    if (s instanceof TryStatement t) { if (ends(t.getFinally())) return true; if (!ends(t.getBody())) return false; for (Object c : t.catchClauses()) if (!ends(((CatchClause) c).getBody())) return false; return true; }
    Expression test = s instanceof WhileStatement w ? w.getExpression() : s instanceof DoStatement d ? d.getExpression() : s instanceof ForStatement f ? f.getExpression() : null; if (Code.isLoop(s) && !(s instanceof EnhancedForStatement)) return (s instanceof ForStatement && test == null || test != null && Boolean.TRUE.equals(test.resolveConstantExpressionValue())) && !isLeft(s, null);
    if (!(s instanceof SwitchStatement w) || w.statements().isEmpty() || isLeft(s, null)) return false; boolean rest = false; List<?> all = w.statements(); for (int i = 0; i < all.size(); i++) { if (all.get(i) instanceof SwitchCase c) { rest |= c.isDefault() || c.expressions().stream().anyMatch(e -> e instanceof CaseDefaultExpression); continue; } if (((SwitchCase) all.get(0)).isSwitchLabeledRule() && !ends((Statement) all.get(i))) return false; } return rest && ends((Statement) all.get(all.size() - 1));
  }
  /** Whether a 'break' leaves a loop, a switch or a label from inside. */
  private static boolean isLeft(Statement s, String label) {
    boolean[] left = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement b) { if (b.getLabel() != null) { left[0] |= b.getLabel().getIdentifier().equals(label) || s.getParent() instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(b.getLabel().getIdentifier()); return false; } ASTNode up = b.getParent(); while (up != s && !Code.isLoop(up) && !(up instanceof SwitchStatement)) up = up.getParent(); left[0] |= label == null && up == s; return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } }); return left[0];
  }
  /** The text of a block's statements, on lines of their own at the wanted depth. */
  private String inner(String code, Block b, String two) { return Code.list(b).isEmpty() || r.unit.getLineNumber(b.getStartPosition()) == r.unit.getLineNumber(((ASTNode) Code.list(b).get(0)).getStartPosition()) ? code : moved(code, (ASTNode) Code.list(b).get(0), two); }
  private String moved(String code, ASTNode at, String two) { return Intentions.moved(code, r.line(at.getStartPosition()).replace("\r", "").substring(1), two.replace("\r", "").substring(1)); }
}
