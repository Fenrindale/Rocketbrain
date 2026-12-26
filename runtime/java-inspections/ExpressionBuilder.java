import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Turns a text that a loop adds to into a StringBuilder: the variable itself, or a new one beside it. */
final class ExpressionBuilder {
  private static final Set<String> SHARED = Set.of("length", "charAt", "substring", "subSequence", "codePointAt", "codePointBefore", "codePointCount", "offsetByCodePoints", "getChars", "chars", "codePoints", "toString");
  private final Report r; private final ExpressionText texts; private final ExpressionSums sums;
  private List<Report.Edit> edits; private List<Comment> gone; private boolean failed;
  ExpressionBuilder(Report report, ExpressionText texts, ExpressionSums sums) { r = report; this.texts = texts; this.sums = sums; }

  void fix(Report.Problem problem, Assignment n, IVariableBinding v, ASTNode loop) {
    if (!(r.unit.findDeclaringNode(v) instanceof VariableDeclaration made) || !Code.isString(made.getName())) return; ASTNode body = made instanceof SingleVariableDeclaration ? made.getParent() : Code.around(made, Statement.class).getParent(); String name = v.getName(); boolean first = true;
    if (made instanceof VariableDeclarationFragment f) { begin(); turn(body, v, name); declared(f, name); if (!failed) { write(problem, "Convert variable '" + name + "' from String to StringBuilder"); first = false; } }
    long outside = Code.uses(body, v).stream().filter(use -> !ExpressionValues.inside(use, loop)).count(); if (!(made instanceof SingleVariableDeclaration) && outside < 2 || isLeft(loop, made)) return;
    begin(); String next = name + "Builder"; for (int i = 1; Code.isTaken(n, next); i++) next = name + "Builder" + i; turn(loop, v, next); beside((Statement) loop, v, made, next); if (!failed) write(first ? problem : problem.other(), "Introduce new StringBuilder to update variable '" + name + "'");
  }
  private void begin() { edits = new ArrayList<>(); gone = new ArrayList<>(); failed = false; }
  private void write(Report.Problem problem, String name) { edits.sort(Comparator.comparingInt(Report.Edit::start)); for (Report.Edit edit : edits) problem.fix(name, edit.start(), edit.end(), edit.text()); }
  private void change(int from, int to, String text) { edits.removeIf(edit -> edit.start() >= from && edit.end() <= to); edits.add(new Report.Edit(from, to, text)); }
  /** The source between two places, with what is changed there already. */
  private String text(int from, int to) {
    StringBuilder out = new StringBuilder(); int at = from; for (Report.Edit edit : edits.stream().filter(item -> item.start() >= from && item.end() <= to).sorted(Comparator.comparingInt(Report.Edit::start)).toList()) { out.append(r.text, at, edit.start()).append(edit.text()); at = edit.end(); } return out.append(r.text, at, to).toString();
  }
  private String text(ASTNode n) { return text(n.getStartPosition(), Code.end(n)); }

  private void turn(ASTNode in, IVariableBinding v, String name) {
    List<Assignment> written = new ArrayList<>();
    for (SimpleName use : Code.uses(in, v)) if (!Code.isWritten(use)) read(use, name); else if (Code.outmost(use).getParent() instanceof Assignment a) written.add(a); else failed = true;
    written.sort(Comparator.comparingInt(ASTNode::getLength)); for (Assignment a : written) { String now = set(a, v, name); if (ExpressionText.isUsed(a)) read(a, now); else change(a.getStartPosition(), Code.end(a), now); }
  }
  /** A place that needs the text: some of them can do with the builder. */
  private void read(Expression e, String own) {
    ASTNode at = Code.outmost(e), up = at.getParent(); boolean keeps = false;
    if (up instanceof MethodInvocation m && m.getExpression() == at) {
      String called = m.getName().getIdentifier(); keeps = SHARED.contains(called) || (called.equals("indexOf") || called.equals("lastIndexOf")) && !m.arguments().isEmpty() && Code.isString((Expression) m.arguments().get(0));
      if (called.equals("isEmpty")) { boolean not = m.getParent() instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT; Expression whole = not ? (Expression) m.getParent() : m; String now = new ExpressionText.Part((at == e ? own : "(" + own + ")") + (not ? ".length() > 0" : ".length() == 0"), ExpressionText.EQUAL).in(ExpressionText.room(whole)); if (at == e) keep(whole.getStartPosition(), Code.end(whole), now); change(whole.getStartPosition(), Code.end(whole), now); return; }
    } else if (up instanceof InfixExpression i) keeps = ExpressionSums.isSum(i) ? ExpressionSums.isTextWithout(i, (Expression) at) : Code.isNull(i.getLeftOperand()) || Code.isNull(i.getRightOperand());
    else if (up instanceof MethodInvocation m) keeps = ExpressionSums.isPrinted(m, (Expression) at);
    else if (up instanceof Assignment a) keeps = a.getOperator() == Assignment.Operator.PLUS_ASSIGN;
    change(e.getStartPosition(), Code.end(e), keeps ? own : e instanceof Assignment && own.contains(" = ") && at == e ? "(" + own + ").toString()" : own + ".toString()");
  }
  private String set(Assignment a, IVariableBinding v, String name) {
    Expression right = a.getRightHandSide(), bare = Code.bare(right); String now = null; boolean adds = a.getOperator() == Assignment.Operator.PLUS_ASSIGN; int from = a.getStartPosition(), to = Code.end(a);
    if (adds) { List<String> parts = bare instanceof InfixExpression i && ExpressionSums.isSum(i) && i.resolveConstantExpressionValue() == null && !isRead(Common.operands(i), 1, v) ? sums.parts(i, false, this::text) : piece(bare); if (parts != null) now = name + ".append(" + String.join(").append(", parts) + ")"; }
    else if (bare instanceof InfixExpression i && ExpressionSums.isSum(i)) {
      List<Expression> all = Common.operands(i); int last = all.size() - 1;
      if (v.equals(Code.own(all.get(0))) && !isRead(all, 2, v)) { List<String> parts = new ArrayList<>(); for (Expression item : all.subList(1, all.size())) { List<String> own = sums.part(item, false, parts.isEmpty(), this::text); if (own == null) { failed = true; return ""; } parts.addAll(own); } now = name + ".append(" + String.join(").append(", parts) + ")"; }
      else if (v.equals(Code.own(all.get(last))) && !isRead(all.subList(0, last), 0, v)) now = name + ".insert(0, " + (last == 1 ? text(Code.bare(all.get(0))) : text(all.get(0).getStartPosition(), Code.end(all.get(last - 1)))) + ")";
    }
    if (now == null) { if (adds) { failed = true; return ""; } now = name + " = " + fresh(right); }
    if (adds && texts.lost(from, to, now).stream().anyMatch(item -> item.getStartPosition() > right.getStartPosition())) now = name + ".append(" + text(texts.sign(a.getLeftHandSide(), right, "+=") + 2, to).strip() + ")"; keep(from, to, now); return now;
  }
  /** Remembers the comments that have no place in the new text. */
  private void keep(int from, int to, String text) { for (Comment item : texts.lost(from, to, text)) if (!gone.contains(item)) gone.add(item); }
  private String notes(String behind) { gone.sort(Comparator.comparingInt(ASTNode::getStartPosition)); StringBuilder out = new StringBuilder(); for (Comment item : gone) out.append(r.text(item)).append(behind); return out.toString(); }
  private static boolean isRead(List<Expression> all, int from, IVariableBinding v) { for (Expression e : all.subList(from, all.size())) if (!Code.uses(e, v).isEmpty()) return true; return false; }
  private List<String> piece(Expression e) { ITypeBinding t = Code.type(e); return t == null || ExpressionSums.isCharacters(t) ? null : List.of(Code.isNull(e) ? "(String) null" : text(e)); }
  private String fresh(Expression e) { return Code.isNull(e) ? "null" : "new StringBuilder(" + (Code.bare(e) instanceof StringLiteral s && "".equals(ExpressionText.value(s)) ? "" : text(Code.bare(e))) + ")"; }

  private void declared(VariableDeclarationFragment f, String name) {
    List<?> all; Type type; if (f.getParent() instanceof VariableDeclarationStatement s) { all = s.fragments(); type = s.getType(); } else if (f.getParent() instanceof VariableDeclarationExpression e) { all = e.fragments(); type = e.getType(); } else { failed = true; return; }
    if (!gone.isEmpty() && !(f.getParent() instanceof Statement)) { failed = true; return; } int head = f.getParent().getStartPosition(); String notes = notes(r.line(head));
    String now = name + (f.getInitializer() == null ? "" : " = " + fresh(f.getInitializer())); if (!texts.lost(f.getStartPosition(), Code.end(f), now).isEmpty()) { failed = true; return; }
    if (all.size() == 1) { boolean starts = type.getStartPosition() == head; if (!starts && !notes.isEmpty()) change(head, head, notes); change(type.getStartPosition(), Code.end(type), (starts ? notes : "") + "StringBuilder"); change(f.getStartPosition(), Code.end(f), now); return; } if (!(f.getParent() instanceof VariableDeclarationStatement s) || !(s.getParent() instanceof Block)) { failed = true; return; }
    int at = all.indexOf(f), from = s.getStartPosition(); String line = r.line(from), typed = r.text(from, Code.end(type)) + " ", own = r.text(from, type.getStartPosition()) + "StringBuilder " + now + ";"; StringBuilder out = new StringBuilder(notes);
    if (at > 0) out.append(typed).append(text(((ASTNode) all.get(0)).getStartPosition(), Code.end((ASTNode) all.get(at - 1)))).append(";").append(line); out.append(own); if (at + 1 < all.size()) out.append(line).append(typed).append(text(((ASTNode) all.get(at + 1)).getStartPosition(), Code.end((ASTNode) all.get(all.size() - 1)))).append(";");
    if (texts.lost(from, Code.end(s), out.toString()).isEmpty()) change(from, Code.end(s), out.toString()); else failed = true;
  }
  /** The builder is made in front of the loop, and the variable gets its text behind it. */
  private void beside(Statement loop, IVariableBinding v, VariableDeclaration made, String name) {
    Statement s = loop; while (s.getParent() instanceof LabeledStatement up) s = up; Statement before = Code.before(s); String own = v.getName(), line = r.line(s.getStartPosition()), first = "StringBuilder " + name + " = ", last = own + " = " + name + ".toString();"; Expression value = null;
    if (before instanceof VariableDeclarationStatement d && d == made.getParent() && d.fragments().size() == 1) { value = made.getInitializer(); last = r.text(d.getStartPosition(), Code.end(d.getType())) + " " + last; } else if (Code.expression(before) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && v.equals(Code.own(a.getLeftHandSide()))) value = a.getRightHandSide();
    if (value != null && !Code.isNull(value)) { String now = first + fresh(value) + ";" + notes(""); if (texts.lost(before.getStartPosition(), Code.end(before), now).isEmpty()) { change(before.getStartPosition(), Code.end(before), now); change(Code.end(s), Code.end(s), line + last); return; } }
    if (value != null && before instanceof VariableDeclarationStatement) last = own + " = " + name + ".toString();"; first += "new StringBuilder(" + own + ");" + notes(""); if (s.getParent() instanceof Block || s.getParent() instanceof SwitchStatement) { change(s.getStartPosition(), s.getStartPosition(), first + line); change(Code.end(s), Code.end(s), line + last); return; }
    String in = line + "    "; change(s.getStartPosition(), Code.end(s), "{" + in + first + in + text(s).replace(line, in) + in + last + line + "}");
  }
  /** A jump or an exception that leaves the loop would pass the statement behind it. */
  private static boolean isLeft(ASTNode loop, VariableDeclaration made) {
    for (ASTNode up = loop.getParent(); up != null && !(up instanceof BodyDeclaration || up instanceof LambdaExpression); up = up.getParent()) if (up instanceof TryStatement && !ExpressionValues.inside(made, up)) return true; boolean[] left = { false };
    loop.accept(new ASTVisitor() {
      private void jump(SimpleName label) { if (label == null) return; for (ASTNode up = label; up != loop; up = up.getParent()) if (up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier())) return; left[0] |= !(loop.getParent() instanceof LabeledStatement own && own.getLabel().getIdentifier().equals(label.getIdentifier())); }
      @Override public boolean visit(BreakStatement n) { jump(n.getLabel()); return true; }
      @Override public boolean visit(ContinueStatement n) { jump(n.getLabel()); return true; }
    });
    return left[0];
  }
}
