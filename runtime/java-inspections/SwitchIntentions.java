import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** switch, with colons or with arrows. */
final class SwitchIntentions {
  private final Intentions i; private final String end;
  SwitchIntentions(Intentions i) { this.i = i; end = i.end; }
  private static final class Branch { final List<SwitchCase> labels = new ArrayList<>(); final List<Statement> body = new ArrayList<>(); boolean isDefault() { return labels.stream().anyMatch(SwitchCase::isDefault); } }

  void offer() {
    ASTNode n = null; SwitchCase label = null; for (ASTNode up = i.node; up != null && !(up instanceof BodyDeclaration); up = up.getParent()) { if (up instanceof SwitchCase c) label = c; if (up instanceof SwitchStatement || up instanceof SwitchExpression) { n = up; break; } if (up instanceof Block || up instanceof Statement && !(up instanceof SwitchCase) && !(up.getParent() instanceof SwitchStatement || up.getParent() instanceof SwitchExpression)) break; } if (n == null) return;
    List<Statement> all = all(n); if (label == null) for (Statement s : all) if (s instanceof SwitchCase c && i.at >= c.getStartPosition() && i.at <= Code.end(c) + 1) label = c; boolean word = i.onWord(n, "switch"); Expression over = n instanceof SwitchStatement s ? s.getExpression() : ((SwitchExpression) n).getExpression(); boolean arrows = all.stream().anyMatch(s -> s instanceof SwitchCase c && c.isSwitchLabeledRule());
    if (word || label != null) missing(n, over, all, arrows); if (word && n instanceof SwitchStatement s) { List<Branch> branches = branches(all); if (branches != null) { ifs(s, branches); if (arrows) { old(s, branches); push(s, branches); } else arrows(s, branches); } }
    if (label != null) { split(label, all); if (arrows) wrap(label, all, n instanceof SwitchExpression); } if (word && n instanceof SwitchExpression e) pull(e, all);
  }
  @SuppressWarnings("unchecked") private static List<Statement> all(ASTNode n) { return n instanceof SwitchStatement s ? s.statements() : ((SwitchExpression) n).statements(); }
  @SuppressWarnings("unchecked") private static List<Expression> values(SwitchCase c) { return c.expressions(); }
  // The parser takes what stands after an arrow for a "yield" that isn't written.
  private static boolean isArrowed(Statement s) { return s instanceof YieldStatement y && y.isImplicit() && s.getParent() instanceof SwitchStatement; }
  private static Expression value(Statement s) { return isArrowed(s) ? ((YieldStatement) s).getExpression() : Code.expression(s); }
  private static boolean leaves(Statement s) { return !isArrowed(s) && Code.leaves(s); }
  /** The branches of a switch; null when one runs into the next. */
  private static List<Branch> branches(List<Statement> all) {
    List<Branch> found = new ArrayList<>(); Branch now = null; for (Statement s : all) { if (s instanceof SwitchCase c) { if (now == null || !now.body.isEmpty()) found.add(now = new Branch()); now.labels.add(c); } else if (now != null) now.body.add(s); }
    for (Branch b : found) { boolean last = b == found.get(found.size() - 1); if (b.labels.get(0).isSwitchLabeledRule()) continue; if (b.body.isEmpty()) { if (!last) return null; continue; } Statement tail = b.body.get(b.body.size() - 1); if (!last && !Code.leaves(tail)) return null; }
    for (Branch b : found) { Set<String> own = new LinkedHashSet<>(); for (Statement s : b.body) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) own.add(((VariableDeclarationFragment) f).getName().getIdentifier()); for (Branch other : found) if (other != b) for (Statement s : other.body) { boolean[] used = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { if (own.contains(x.getIdentifier()) && x.resolveBinding() instanceof IVariableBinding v && !v.isField()) for (Statement mine : b.body) { ASTNode at = ((CompilationUnit) mine.getRoot()).findDeclaringNode(v); used[0] |= at != null && at.getStartPosition() >= mine.getStartPosition() && at.getStartPosition() < Code.end(mine); } return false; } }); if (used[0]) return null; } }
    return found;
  }
  /** The statements of a branch without the break at its end. Null when another break stands in them. */
  private static List<Statement> body(Branch b) {
    List<Statement> all = b.body.size() == 1 && b.body.get(0) instanceof Block k ? new ArrayList<>(Code.list(k)) : new ArrayList<>(b.body); if (!all.isEmpty() && all.get(all.size() - 1) instanceof BreakStatement x && x.getLabel() == null) all.remove(all.size() - 1); for (Statement s : all) if (BranchIntentions.breaks(s)) return null; return all;
  }
  private String text(List<Statement> all, String in) { List<String> parts = new ArrayList<>(); int last = -1; for (Statement s : all) { String before = last >= 0 && i.r.text(last, s.getStartPosition()).matches("(?s).*\\n\\s*\\n.*") ? end : ""; parts.add((parts.isEmpty() ? "" : before + in) + Intentions.moved(i.text(s), i.indent(s), in)); last = Code.end(s); } return String.join(end, parts); }

  private void missing(ASTNode n, Expression over, List<Statement> all, boolean arrows) {
    ITypeBinding t = Code.type(over); boolean rest = all.stream().anyMatch(s -> s instanceof SwitchCase c && c.isDefault()); if (t == null) return; Set<String> known = new LinkedHashSet<>(); SwitchCase fallback = null; for (Statement s : all) if (s instanceof SwitchCase c) { if (c.isDefault()) fallback = c; for (Expression e : values(c)) if (e instanceof Name x && x.resolveBinding() instanceof IVariableBinding v && v.isEnumConstant()) known.add(v.getName()); else if (!(e instanceof Name)) known.add(""); }
    String in = i.indent(n), one = in + i.step(), two = one + i.step(); Statement last = all.isEmpty() ? null : all.get(all.size() - 1); int close = Code.end(n) - 1, at = fallback != null ? fallback.getStartPosition() : close; String lead = fallback != null ? "" : i.r.text(i.text.lastIndexOf('\n', close - 1) + 1, close).isBlank() ? i.step() : "";
    boolean open = last != null && fallback == null && !arrows && !(last instanceof SwitchCase) && !leaves(last); if (last instanceof SwitchCase && fallback == null && !arrows) open = true; String before = open ? i.step() + i.step() + "break;" + end + one : lead;
    if (t.isEnum()) {
      List<String> none = new ArrayList<>(); for (IVariableBinding f : t.getErasure().getDeclaredFields()) if (f.isEnumConstant() && !known.contains(f.getName())) none.add(f.getName()); if (!none.isEmpty() && !known.contains("")) {
        String title = none.size() == 1 ? "Create missing branch '" + none.get(0) + "'" : "Create missing branches " + (none.size() > 5 ? "" : String.join(", ", none.subList(0, none.size() - 1).stream().map(x -> "'" + x + "'").toList()) + " and '" + none.get(none.size() - 1) + "'"); if (none.size() > 5) title = "Create missing branches " + String.join(", ", none.subList(0, 4).stream().map(x -> "'" + x + "'").toList()) + " and " + (none.size() - 4) + " more";
        StringBuilder out = new StringBuilder(); for (String name : none) out.append(out.isEmpty() ? "" : one).append("case ").append(name).append(arrows ? n instanceof SwitchExpression ? " -> throw new UnsupportedOperationException();" : " -> {" + end + one + "}" : ":" + end + two + (n instanceof SwitchExpression ? "throw new UnsupportedOperationException();" : "break;")).append(end);
        String code = before + out + (fallback != null ? one : in); i.offer(title, p -> p.fix("", at, at, code));
      }
    }
    if (!rest && n instanceof SwitchStatement) i.offer("Create 'default' branch", p -> p.fix("", close, close, before + "default" + (arrows ? " -> {" + end + one + "}" : ":" + end + two + "break;") + end + in));
  }

  private void ifs(SwitchStatement n, List<Branch> branches) {
    Expression over = n.getExpression(); ITypeBinding t = Code.type(over); if (t == null || branches.isEmpty() || branches.get(0).isDefault() && branches.size() == 1 || i.hasComment(n.getStartPosition(), Code.end(n))) return; String in = i.indent(n), deeper = in + i.step(), value = i.in(over, 10), lead = "";
    if (!Code.isEffectFree(over) && branches.size() > 1) { if (!(n.getParent() instanceof Block)) return; String name = Intentions.free(n, LoopIntentions.named(t)); lead = i.type(t) + " " + name + " = " + i.bare(over) + ";" + end + in; value = name; }
    boolean first = true; StringBuilder out = new StringBuilder(lead); Branch rest = null; List<Branch> all = new ArrayList<>(); for (Branch b : branches) if (b.isDefault()) rest = b; else all.add(b);
    for (Branch b : all) {
      List<Statement> body = body(b); if (body == null) return; List<String> tests = new ArrayList<>(); for (SwitchCase c : b.labels) for (Expression e : values(c)) {
        String name = value; if (!(e instanceof NullLiteral) && e.resolveConstantExpressionValue() == null && !(e instanceof Name x && x.resolveBinding() instanceof IVariableBinding v && v.isEnumConstant())) return; if (t.isEnum() || Code.isBox(t)) { if (first && tests.isEmpty() && t.isEnum()) name = "~java.util.Objects.requireNonNull(" + value + ")"; tests.add(name + " == " + (t.isEnum() && e instanceof SimpleName s ? i.type(t) + "." + s : i.text(e))); } else tests.add(Code.is(t, "java.lang.String") ? i.in(over, 16).equals(value) || !value.equals(i.in(over, 10)) ? value + ".equals(" + i.text(e) + ")" : "(" + value + ").equals(" + i.text(e) + ")" : value + " == " + i.text(e));
      }
      out.append(first ? "if (" : " else if (").append(String.join(" || ", tests)).append(") ").append(i.block(text(body, deeper), in)); first = false;
    }
    if (rest != null) { List<Statement> body = body(rest); if (body == null) return; if (!body.isEmpty()) out.append(" else ").append(i.block(text(body, deeper), in)); } i.offer("Replace 'switch' with 'if'", n, out.toString());
  }
  private void arrows(SwitchStatement n, List<Branch> branches) {
    if (i.r.level < 14 || branches.isEmpty() || i.hasComment(n.getStartPosition(), Code.end(n))) return; String in = i.indent(n), one = in + i.step(), two = one + i.step(); StringBuilder out = new StringBuilder("switch (").append(i.bare(n.getExpression())).append(") {").append(end);
    for (Branch b : branches) { List<Statement> body = body(b); if (body == null || b.isDefault() && b.labels.size() > 1 && b.labels.stream().anyMatch(c -> !c.isDefault())) return; out.append(one).append(labels(b)).append(" -> "); if (body.size() == 1 && (body.get(0) instanceof ExpressionStatement || body.get(0) instanceof ThrowStatement)) out.append(text(body, one)); else out.append(i.block(text(body, two), one)); out.append(end); }
    i.offer("Replace with enhanced 'switch' statement", n, out.append(in).append("}").toString());
  }
  private String labels(Branch b) { List<String> all = new ArrayList<>(); for (SwitchCase c : b.labels) for (Expression e : values(c)) all.add(i.text(e)); return b.isDefault() ? "default" : "case " + String.join(", ", all); }
  private void old(SwitchStatement n, List<Branch> branches) {
    if (i.hasComment(n.getStartPosition(), Code.end(n))) return; String in = i.indent(n), one = in + i.step(), two = one + i.step(); StringBuilder out = new StringBuilder("switch (").append(i.bare(n.getExpression())).append(") {").append(end);
    for (Branch b : branches) {
      List<Statement> own = b.body.size() == 1 && b.body.get(0) instanceof Block k ? Code.list(k) : b.body; for (SwitchCase c : b.labels) { if (c.isDefault()) out.append(one).append("default:").append(end); for (Expression e : values(c)) { if (e instanceof CaseDefaultExpression) out.append(one).append("default:").append(end); else if (e.getClass().getSimpleName().contains("Pattern")) return; else out.append(one).append("case ").append(i.text(e)).append(":").append(end); } }
      if (!own.isEmpty()) out.append(two).append(text(own, two)).append(end); if (own.isEmpty() || !leaves(own.get(own.size() - 1))) out.append(two).append("break;").append(end);
    }
    i.offer("Replace with old style 'switch' statement", n, out.append(in).append("}").toString());
  }
  /** Every branch sets the same variable, or returns: the switch becomes the value. */
  private void push(SwitchStatement n, List<Branch> branches) {
    if (i.r.level < 14 || branches.size() < 2 || branches.stream().noneMatch(Branch::isDefault) || i.hasComment(n.getStartPosition(), Code.end(n))) return; Expression to = null; Boolean back = null; String in = i.indent(n), one = in + i.step(); StringBuilder out = new StringBuilder("switch (").append(i.bare(n.getExpression())).append(") {").append(end);
    for (Branch b : branches) {
      List<Statement> body = body(b); if (body == null || body.size() != 1 || b.isDefault() && b.labels.size() > 1) return; Statement s = body.get(0); Expression value; out.append(one).append(labels(b)).append(" -> "); if (s instanceof ThrowStatement) { out.append(text(body, one)).append(end); continue; }
      if (s instanceof ReturnStatement r && r.getExpression() != null) { if (Boolean.FALSE.equals(back)) return; back = true; value = r.getExpression(); } else if (value(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN) { if (Boolean.TRUE.equals(back) || to != null && !Code.same(to, a.getLeftHandSide())) return; back = false; to = a.getLeftHandSide(); value = a.getRightHandSide(); } else return;
      out.append(Intentions.moved(i.bare(value), i.indent(s), one)).append(";").append(end);
    }
    if (back != null) i.offer("Push down 'switch' expression", n, (back ? "return " : i.text(to) + " = ") + out.append(in).append("};"));
  }
  /** x = switch (…) { … } → a switch with colons that sets x in each branch. */
  private void pull(SwitchExpression n, List<Statement> all) {
    Statement s = Code.around(n, Statement.class); if (s == null || Code.body(n) != Code.body(s) || !(s.getParent() instanceof Block) || i.hasComment(s.getStartPosition(), Code.end(s))) return; String in = i.indent(s), one = in + i.step(), lead = "", before; ASTNode whole = Code.outmost(n); List<Branch> branches = branches(all); if (branches == null || all.stream().noneMatch(x -> x instanceof SwitchCase c && c.isSwitchLabeledRule())) return;
    if (s instanceof ReturnStatement r && r.getExpression() == whole) before = "return "; else if (Code.expression(s) instanceof Assignment a && a.getRightHandSide() == whole) before = i.text(a.getLeftHandSide()) + " " + a.getOperator() + " "; else if (s instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && ((VariableDeclarationFragment) d.fragments().get(0)).getInitializer() == whole) { VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); if (f.resolveBinding() == null) return; lead = i.declared(d, f) + end + in; before = f.getName() + " = "; } else return;
    String two = one + i.step(); StringBuilder out = new StringBuilder(lead).append("switch (").append(i.bare(n.getExpression())).append(") {").append(end);
    for (Branch b : branches) {
      if (b.body.size() != 1) return; Statement only = b.body.get(0); for (SwitchCase c : b.labels) { if (c.isDefault()) out.append(one).append("default:").append(end); for (Expression e : values(c)) if (e.getClass().getSimpleName().contains("Pattern")) return; else out.append(one).append(e instanceof CaseDefaultExpression ? "default" : "case " + i.text(e)).append(":").append(end); }
      Expression value = only instanceof ExpressionStatement e ? e.getExpression() : only instanceof YieldStatement y ? y.getExpression() : null; String stop = before.equals("return ") ? "" : "break;"; out.append(two);
      if (value != null) out.append(before).append(Intentions.moved(i.bare(value), i.indent(only), two)).append(";").append(stop.isEmpty() ? "" : end + two + stop);
      else if (only instanceof Block k) {
        List<ASTNode> yields = new ArrayList<>(); k.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement x) { yields.add(x); return false; } @Override public boolean visit(SwitchExpression x) { return false; } @Override public boolean visit(LambdaExpression x) { return false; } }); if (yields.stream().anyMatch(y -> !(y.getParent() instanceof Block))) return; String start = before;
        String all2 = i.with(k, yields, y -> start + i.text(((YieldStatement) y).getExpression()) + ";" + (stop.isEmpty() ? "" : end + i.indent(y) + stop)); out.append(Intentions.moved(all2, i.indent(k), two));
      } else out.append(Intentions.moved(i.text(only), i.indent(only), two)); out.append(end);
    }
    i.offer("Replace with old style 'switch' statement", s, out.append(in).append("}").toString());
  }

  private void split(SwitchCase c, List<Statement> all) {
    List<Expression> values = values(c); if (values.size() < 2 || values.stream().anyMatch(e -> e instanceof CaseDefaultExpression)) return; String in = i.indent(c); int at = all.indexOf(c);
    if (!c.isSwitchLabeledRule()) { i.offer("Split values of 'switch' branch", c, values.stream().map(e -> "case " + i.text(e) + ":").reduce((a, b) -> a + end + in + b).orElse("")); return; }
    if (at + 1 >= all.size()) return; Statement body = all.get(at + 1); String code = i.text(body); i.offer("Split values of 'switch' branch", p -> p.fix("", c.getStartPosition(), Code.end(body), values.stream().map(e -> "case " + i.text(e) + " -> " + code).reduce((a, b) -> a + end + in + b).orElse("")));
  }
  private void wrap(SwitchCase c, List<Statement> all, boolean value) {
    int at = all.indexOf(c); if (at + 1 >= all.size() || all.get(at + 1) instanceof Block) return; Statement body = all.get(at + 1); String in = i.indent(c); boolean result = value && !(body instanceof ThrowStatement); String code = Intentions.moved(i.text(body), in, in + i.step()); if (result && !code.startsWith("yield ")) code = "yield " + code;
    i.offer(value && result ? "Wrap labeled rule's result expression with code block" : "Wrap labeled rule's statement with code block", body, i.block(code, in));
  }
}
