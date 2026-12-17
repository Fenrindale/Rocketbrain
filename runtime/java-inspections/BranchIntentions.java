import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** if and else, the braces of all bodies, and statements that stand after an if. */
final class BranchIntentions {
  private final Intentions i; private final String end;
  BranchIntentions(Intentions i) { this.i = i; end = i.end; }

  void offer() {
    IfStatement n = i.header(IfStatement.class), other = other(); boolean word = n != null && i.onWord(n, "if"); braces(other);
    if (n != null || other != null) invert(n != null ? n : other); if (other != null) swap(other);
    if (n != null) split(n);
    if (word) { merge(n); sequence(n); choice(n); cases(n); }
    if (other != null) { unwrap(other); chain(other); }
    moveUp(other);
  }
  /** The if whose "else" holds the caret. */
  private IfStatement other() { for (ASTNode up = i.node; up != null && !(up instanceof BodyDeclaration); up = up.getParent()) if (up instanceof IfStatement n && n.getElseStatement() != null && i.on(word(n), 4)) return n; return null; }
  private int word(IfStatement n) { return i.text.lastIndexOf("else", n.getElseStatement().getStartPosition() - 1); }
  /** A body as it stands after a condition, for a line with this indentation. */
  private String body(Statement s, String in) { return s instanceof Block b && !b.statements().isEmpty() ? i.block(s, in) : s instanceof Block ? "{" + end + in + "}" : Intentions.moved(i.text(s), i.indent(s), in); }
  /** What stands between a body and the "else" behind it. */
  private String gap(String body, String in) { return body.endsWith("}") ? " " : end + in; }
  private String whole(String condition, String yes, String no, String in) { return "if (" + condition + ") " + yes + (no == null ? "" : gap(yes, in) + "else " + no); }

  private void braces(IfStatement other) {
    Statement s = i.statement(); if (s == null && other == null) return; Statement owner = null, body = null; String word = null;
    if (other != null) { body = other.getElseStatement(); owner = other; word = "else"; }
    else {
      if ((s instanceof IfStatement || Code.isLoop(s)) && i.at <= Intentions.headerEnd(s)) owner = s; else if (s.getParent() instanceof Block b && b.statements().size() == 1 && b.getParent() instanceof Statement up) owner = up; else if (s.getParent() instanceof IfStatement || Code.isLoop(s.getParent())) owner = (Statement) s.getParent();
      if (owner instanceof IfStatement n) { boolean second = n.getElseStatement() != null && s != owner && s.getStartPosition() >= n.getElseStatement().getStartPosition(); body = second ? n.getElseStatement() : n.getThenStatement(); word = second ? "else" : "if"; }
      else if (owner != null && Code.isLoop(owner)) { body = Code.loopBody(owner); word = owner instanceof WhileStatement ? "while" : owner instanceof DoStatement ? "do" : "for"; } else return;
    }
    Statement inner = body; Statement at = owner; String in = i.indent(owner), title = word;
    int behind = owner instanceof IfStatement n && n.getElseStatement() != null && body == n.getThenStatement() ? word(n) : owner instanceof DoStatement ? i.text.indexOf("while", Code.end(body)) : Code.end(body); String next = behind == Code.end(body) ? "" : end + in;
    if (!(inner instanceof Block b)) { if (!(inner instanceof EmptyStatement)) i.offer("Add braces to '" + title + "' statement", p -> p.fix("", inner.getStartPosition(), behind, i.block(inner, in) + (next.isEmpty() ? "" : " "))); return; }
    if (b.statements().size() != 1) return; Statement only = (Statement) b.statements().get(0);
    if (only instanceof VariableDeclarationStatement || only instanceof TypeDeclarationStatement || only instanceof LabeledStatement || only instanceof EmptyStatement || i.hasComment(b.getStartPosition(), only.getStartPosition()) || i.hasComment(Code.end(only), Code.end(b))) return;
    if (at instanceof IfStatement n && n.getElseStatement() != null && b == n.getThenStatement() && isOpen(only)) return;
    i.offer("Remove braces from '" + title + "' statement", p -> p.fix("", b.getStartPosition(), behind, Intentions.moved(i.text(only), i.indent(only), in) + next));
  }
  /** Whether an "else" behind a statement would belong to an if in it. */
  private static boolean isOpen(Statement s) { return s instanceof IfStatement n ? n.getElseStatement() == null || isOpen(n.getElseStatement()) : !(s instanceof DoStatement) && Code.loopBody(s) != null && isOpen(Code.loopBody(s)); }

  private void invert(IfStatement n) {
    if (i.node instanceof InstanceofExpression) return; String title = "Invert 'if' condition", in = i.indent(n), not = i.not(n.getExpression()), deeper = in + i.step(); Statement yes = n.getThenStatement(), no = n.getElseStatement();
    if (no != null) { i.offer(title, n, whole(not, i.block(no, in), i.block(yes, in), in)); return; }
    List<Statement> all = Code.siblings(n); int at = all.indexOf(n); Statement next = at >= 0 && at + 1 < all.size() ? all.get(at + 1) : null;
    if (n.getParent() instanceof Block && next != null && Code.leaves(yes)) {
      Statement last = all.get(all.size() - 1); i.offer(title, p -> p.fix("", n.getStartPosition(), Code.end(last), whole(not, "{" + end + deeper + Intentions.moved(i.r.text(next.getStartPosition(), Code.end(last)), in, deeper) + end + in + "}", i.block(yes, in), in))); return;
    }
    String leave = n.getParent() instanceof Block ? next != null ? next instanceof ReturnStatement || next instanceof ThrowStatement || next instanceof BreakStatement || next instanceof ContinueStatement ? i.text(next) : null : leaving((Block) n.getParent()) : null;
    if (leave != null && !Code.leaves(yes)) { i.offer(title, n, whole(not, i.block(Intentions.moved(leave, in, deeper), in), null, in) + end + in + i.inside(yes, in)); return; }
    i.offer(title, n, whole(not, "{" + end + in + "}", i.block(yes, in), in));
  }
  /** The jump that does what the end of a block does. */
  private static String leaving(Block b) {
    if (b.getParent() instanceof MethodDeclaration m) return m.isConstructor() || m.getReturnType2() instanceof PrimitiveType t && t.getPrimitiveTypeCode() == PrimitiveType.VOID ? "return;" : null;
    return b.getParent() instanceof LambdaExpression l && Code.single(l.resolveTypeBinding()) != null && Code.isPrimitive(Code.single(l.resolveTypeBinding()).getReturnType(), "void") ? "return;" : Code.isLoop(b.getParent()) ? "continue;" : null;
  }

  private void split(IfStatement n) {
    if (!(Code.bare(n.getExpression()) instanceof InfixExpression e) || i.node != e && !(i.node instanceof ParenthesizedExpression) || e.getOperator() != Operator.CONDITIONAL_AND && e.getOperator() != Operator.CONDITIONAL_OR) return;
    List<Expression> all = Intentions.operands(e); int cut = all.size() - 1; for (int k = 1; k < all.size(); k++) if (i.at <= all.get(k).getStartPosition()) { cut = k; break; }
    String first = i.r.text(all.get(0).getStartPosition(), Code.end(all.get(cut - 1))), second = i.r.text(all.get(cut).getStartPosition(), Code.end(all.get(all.size() - 1))), in = i.indent(n), deeper = in + i.step(); if (cut == 1) first = i.bare(all.get(0)); if (cut == all.size() - 1) second = i.bare(all.get(cut));
    Statement yes = n.getThenStatement(), no = n.getElseStatement(); String title = "Split into 2 'if' statements";
    if (e.getOperator() == Operator.CONDITIONAL_OR) { for (Statement s = n; s != null; s = Code.after(s)) if (s != n && Intentions.leans(s, e)) return; i.offer(title, n, whole(first, body(yes, in), whole(second, body(yes, in), no == null ? null : body(no, in), in), in)); return; }
    if (no != null && !Intentions.binds(e).isEmpty()) return;
    if (no == null) i.offer(title, n, "if (" + first + ")" + end + deeper + whole(second, body(yes, deeper), null, deeper));
    else i.offer(title, n, whole(first, i.block(whole(second, body(yes, deeper), body(no, deeper), deeper), in), body(no, in), in));
  }

  private void merge(IfStatement n) {
    String in = i.indent(n);
    if (n.getElseStatement() == null && Code.only(n.getThenStatement()) instanceof IfStatement inner && inner.getElseStatement() == null) i.offer("Merge nested 'if' statements", n, whole(i.in(n.getExpression(), 5) + " && " + i.in(inner.getExpression(), 5), body(inner.getThenStatement(), in), null, in));
    if (!(Code.after(n) instanceof IfStatement next)) return; boolean same = Code.same(n.getExpression(), next.getExpression());
    if (same && Code.isEffectFree(n.getExpression())) {
      String yes = joined(n.getThenStatement(), next.getThenStatement(), in), no = n.getElseStatement() == null && next.getElseStatement() == null ? null : joined(n.getElseStatement(), next.getElseStatement(), in);
      i.offer("Merge 'if's", p -> p.fix("", n.getStartPosition(), Code.end(next), whole(i.bare(n.getExpression()), yes, no, in)));
    } else if (!same && Code.same(n.getThenStatement(), next.getThenStatement()) && n.getElseStatement() == null && Code.leaves(n.getThenStatement()) && Intentions.binds(n.getExpression()).isEmpty() && Intentions.binds(next.getExpression()).isEmpty()) i.offer("Merge sequential 'if' statements", p -> p.fix("", n.getStartPosition(), Code.end(next), whole(i.in(n.getExpression(), 4) + " || " + i.in(next.getExpression(), 4), body(next.getThenStatement(), in), next.getElseStatement() == null ? null : body(next.getElseStatement(), in), in)));
  }
  private String joined(Statement a, Statement b, String in) { String deeper = in + i.step(), one = a == null ? "" : i.inside(a, deeper), two = b == null ? "" : i.inside(b, deeper); return i.block(one + (one.isEmpty() || two.isEmpty() ? "" : end + deeper) + two, in); }

  /** Statements that differ in one value become a loop over the values. */
  private void sequence(Statement n) { new LoopIntentions(i).collapse(n); }

  private void choice(IfStatement n) {
    Statement yes = Code.only(n.getThenStatement()), no = Code.only(n.getElseStatement()); if (yes == null || no == null || i.hasComment(n.getStartPosition(), Code.end(n))) return; String title = "Replace 'if else' with '?:'", test = i.in(n.getExpression(), 4);
    if (yes instanceof ReturnStatement a && no instanceof ReturnStatement b && a.getExpression() != null && b.getExpression() != null) i.offer(title, n, "return " + test + " ? " + i.in(a.getExpression(), 3) + " : " + i.in(b.getExpression(), 3) + ";");
    else if (Code.expression(yes) instanceof Assignment a && Code.expression(no) instanceof Assignment b && a.getOperator() == b.getOperator() && Code.same(a.getLeftHandSide(), b.getLeftHandSide())) i.offer(title, n, i.text(a.getLeftHandSide()) + " " + a.getOperator() + " " + test + " ? " + i.in(a.getRightHandSide(), 3) + " : " + i.in(b.getRightHandSide(), 3) + ";");
    else if (Code.expression(yes) instanceof MethodInvocation a && Code.expression(no) instanceof MethodInvocation b && a.arguments().size() == b.arguments().size() && a.getName().getIdentifier().equals(b.getName().getIdentifier()) && Code.method(a) != null && Code.method(a).isEqualTo(Code.method(b)) && (a.getExpression() == null ? b.getExpression() == null : Code.same(a.getExpression(), b.getExpression()))) {
      int other = -1, count = 0; for (int k = 0; k < a.arguments().size(); k++) if (!Code.same((ASTNode) a.arguments().get(k), (ASTNode) b.arguments().get(k))) { other = k; count++; } if (count != 1) return;
      Expression x = (Expression) a.arguments().get(other), y = (Expression) b.arguments().get(other); i.offer(title, n, i.with(yes, List.of(x), part -> test + " ? " + i.in(x, 3) + " : " + i.in(y, 3)));
    }
  }

  /** if (a == 1) … else if (a == 2) … */
  private void cases(IfStatement n) {
    if (n.getParent() instanceof IfStatement up && up.getElseStatement() == n) return; Expression over = null; List<String> labels = new ArrayList<>(); List<Statement> bodies = new ArrayList<>(); List<Object> seen = new ArrayList<>(); Statement rest = n;
    while (rest instanceof IfStatement one) {
      List<Expression> tests = Code.bare(one.getExpression()) instanceof InfixExpression e && e.getOperator() == Operator.CONDITIONAL_OR ? Intentions.operands(e) : List.of(one.getExpression()); List<String> own = new ArrayList<>();
      for (Expression test : tests) {
        Expression a, b; test = Code.bare(test);
        if (test instanceof InfixExpression e && e.getOperator() == Operator.EQUALS && !e.hasExtendedOperands()) { a = Code.bare(e.getLeftOperand()); b = Code.bare(e.getRightOperand()); if (value(a) != null) { Expression c = a; a = b; b = c; } ITypeBinding t = Code.type(a); if (t == null || !t.isEnum() && (!t.isPrimitive() || t.getName().matches("long|float|double|boolean"))) return; }
        else if (test instanceof MethodInvocation m && m.getName().getIdentifier().equals("equals") && m.arguments().size() == 1 && m.getExpression() != null) { a = Code.bare(m.getExpression()); b = Code.bare((Expression) m.arguments().get(0)); if (value(a) != null) { Expression c = a; a = b; b = c; } if (!Code.isString(a)) return; }
        else return;
        String label = value(b); if (label == null || seen.contains(label) || value(a) != null || over != null && !Code.same(over, a) || !Code.isEffectFree(a) && over == null && one != n) return; over = a; seen.add(label); own.add(label);
      }
      labels.add(String.join(", ", own)); bodies.add(one.getThenStatement()); rest = one.getElseStatement() instanceof Block b && b.statements().size() == 1 && b.statements().get(0) instanceof IfStatement inner ? inner : one.getElseStatement();
    }
    boolean arrows = i.r.level >= 14; String in = i.indent(n), deeper = in + i.step(); for (Statement body : bodies) if (breaks(body)) return; if (rest != null && breaks(rest) || over == null) return;
    StringBuilder out = new StringBuilder("switch (").append(i.bare(over)).append(") {").append(end); for (int k = 0; k < bodies.size(); k++) out.append(branch("case " + labels.get(k), bodies.get(k), arrows, deeper)); if (rest != null) out.append(branch("default", rest, arrows, deeper)); i.offer("Replace 'if' with 'switch'", n, out.append(in).append("}").toString());
  }
  private String branch(String label, Statement body, boolean arrows, String in) {
    Statement only = Code.only(body); if (arrows) return in + label + " -> " + (only instanceof ExpressionStatement || only instanceof ThrowStatement ? Intentions.moved(i.text(only), i.indent(only), in) : i.block(body, in)) + end;
    String deeper = in + i.step(); return in + label.replace(", ", ":" + end + in + "case ") + ":" + end + deeper + i.inside(body, deeper) + end + (Code.leaves(body) ? "" : deeper + "break;" + end);
  }
  /** What can stand after "case": a constant, or the short name of an enum constant. */
  private String value(Expression e) { if (e instanceof Name name && name.resolveBinding() instanceof IVariableBinding v && v.isEnumConstant()) return v.getName(); return e != null && !(e instanceof BooleanLiteral) && e.resolveConstantExpressionValue() != null ? i.text(e) : null; }
  /** Whether a "break" in a body leaves something around the if. */
  static boolean breaks(ASTNode body) {
    boolean[] found = { false }; body.accept(new ASTVisitor() {
      @Override public boolean visit(BreakStatement n) { found[0] |= n.getLabel() == null; return false; } @Override public boolean visit(SwitchStatement n) { return false; } @Override public boolean visit(ForStatement n) { return false; } @Override public boolean visit(EnhancedForStatement n) { return false; }
      @Override public boolean visit(WhileStatement n) { return false; } @Override public boolean visit(DoStatement n) { return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(TypeDeclaration n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return found[0];
  }

  private void unwrap(IfStatement n) {
    if (!(n.getParent() instanceof Block)) return; String in = i.indent(n); Statement no = n.getElseStatement(); boolean same = Code.leaves(n.getThenStatement()); if (declares(no, n)) return;
    i.offer(same ? "Remove redundant 'else'" : "Unwrap 'else' branch (changes semantics)", p -> p.fix("", Code.end(n.getThenStatement()), Code.end(n), end + in + i.inside(no, in)));
  }
  /** Whether the statements of a body name a variable that another one beside its new place has too. */
  static boolean declares(Statement body, Statement place) {
    for (Statement s : Code.list(body)) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) if (Code.isTaken(place, ((VariableDeclarationFragment) f).getName().getIdentifier())) return true; return false;
  }
  private void chain(IfStatement n) {
    String in = i.indent(n); Statement no = n.getElseStatement();
    if (no instanceof IfStatement inner) i.offer("Split 'else if'", no, "{" + end + in + i.step() + Intentions.moved(i.text(inner), i.indent(inner), in + i.step()) + end + in + "}");
    else if (no instanceof Block b && b.statements().size() == 1 && b.statements().get(0) instanceof IfStatement inner && !i.hasComment(b.getStartPosition(), inner.getStartPosition()) && !i.hasComment(Code.end(inner), Code.end(b))) i.offer("Merge 'else if'", no, Intentions.moved(i.text(inner), i.indent(inner), in));
  }

  /** A statement behind an if goes to the end of each of its branches. */
  private void moveUp(IfStatement other) {
    Statement s = other != null ? other : i.statement(); if (s == null || s instanceof VariableDeclarationStatement || s instanceof TypeDeclarationStatement || s instanceof LabeledStatement || (s instanceof IfStatement || Code.isLoop(s) || s instanceof SwitchStatement || s instanceof TryStatement) && other == null && i.at > Intentions.headerEnd(s) || !(s.getParent() instanceof Block) || !(Code.before(s) instanceof IfStatement n)) return;
    for (Statement next = Code.after(s); next != null; next = Code.after(next)) if (Intentions.leans(next, s)) return; if (Intentions.leans(s, n.getExpression())) return;
    Statement yes = n.getThenStatement(), no = n.getElseStatement(); if (shares(yes, s) || no != null && shares(no, s)) return; for (IVariableBinding v : Intentions.binds(n.getExpression())) if (names(s).contains(v.getName())) return; if (Code.leaves(yes) && (no == null || Code.leaves(no))) return; String in = i.indent(n), deeper = in + i.step(), code = Intentions.moved(i.text(s), i.indent(s), deeper);
    String first = Code.leaves(yes) ? body(yes, in) : i.block(added(yes, code, deeper), in), second = no == null ? i.block(code, in) : Code.leaves(no) ? body(no, in) : i.block(added(no, code, deeper), in);
    i.offer("Move up into 'if' statement branches", p -> p.fix("", n.getStartPosition(), Code.end(s), whole(i.bare(n.getExpression()), first, second, in)));
  }
  private static List<String> names(Statement s) { List<String> names = new ArrayList<>(); s.accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { if (x instanceof VariableDeclaration v) names.add(v.getName().getIdentifier()); } }); return names; }
  /** Whether a body has a variable whose name another statement declares too. */
  private static boolean shares(Statement body, Statement s) {
    List<String> names = names(s); for (Statement own : Code.list(body)) { if (own instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) if (names.contains(((VariableDeclarationFragment) f).getName().getIdentifier())) return true; for (IVariableBinding v : Intentions.binds(own)) if (names.contains(v.getName())) return true; } return false;
  }
  /** if (a) … else if (b) …: the second question is asked first. */
  private void swap(IfStatement n) {
    if (!(n.getElseStatement() instanceof IfStatement next) || Intentions.leans(next, n.getExpression())) return; String in = i.indent(n); Statement rest = next.getElseStatement();
    i.offer("Swap 'if' statements", n, whole(i.bare(next.getExpression()), body(next.getThenStatement(), in), whole(i.bare(n.getExpression()), body(n.getThenStatement(), in), rest == null ? null : rest instanceof IfStatement ? Intentions.moved(i.text(rest), i.indent(rest), in) : body(rest, in), in), in));
  }
  private String added(Statement body, String code, String in) { String before = i.inside(body, in); return before.isEmpty() ? code : before + end + in + code; }
}
