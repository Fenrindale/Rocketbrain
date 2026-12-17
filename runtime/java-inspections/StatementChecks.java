import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections that look at statements and at the variables of a method. */
final class StatementChecks extends ASTVisitor {
  private final Report r;
  StatementChecks(Report report) { r = report; }
  private String text(ASTNode n) { return r.text(n); }
  private boolean hasComment(int from, int to) { for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= from && Code.end(c) <= to) return true; } return false; }
  private boolean hasComment(ASTNode n) { return hasComment(n.getStartPosition(), Code.end(n)); }
  private static int wordEnd(ASTNode n, String word) { return n.getStartPosition() + word.length(); }

  // ---- if
  /** An empty block as the body of a statement. An empty statement comes from the compiler. */
  private void empty(Statement whole, Statement body, String word) {
    if (!(body instanceof Block b) || !b.statements().isEmpty() || !r.on("EmptyStatementBody.blocks") || r.on("EmptyStatementBody.comments") && hasWords(b)) return;
    int at = whole.getStartPosition(); if (word.equals("else")) { at = body.getStartPosition(); while (at > 0 && !r.text.startsWith("else", at)) at--; } else if (whole instanceof LabeledStatement) return;
    r.add("EmptyStatementBody", at, at + word.length(), "The body of '" + word + "' is empty");
  }
  private boolean hasWords(Block b) { String all = r.text(b); return all.length() > 2 && !all.substring(1, all.length() - 1).isBlank(); }
  @Override public boolean visit(IfStatement n) { empty(n, n.getThenStatement(), "if"); if (n.getElseStatement() != null) empty(n, n.getElseStatement(), "else");
    Statement yes = n.getThenStatement(), no = n.getElseStatement(); boolean chained = n.getParent() instanceof IfStatement up && up.getElseStatement() == n;
    trivial(n, yes, no);
    if (no != null && !(no instanceof IfStatement) && Code.same(block(yes), block(no)) && !Code.list(yes).isEmpty()) r.add("IfStatementWithIdenticalBranches", n.getStartPosition(), wordEnd(n, "if"), "Both branches of the 'if' do the same");
    if (!chained) { duplicates(n); if (r.on("IfCanBeSwitch")) switchable(n); }
    if (r.level >= 16 && r.on("PatternVariableCanBeUsed")) pattern(n, yes, no);
    map(n, yes, no);
    return true;
  }
  private static ASTNode block(Statement s) { Statement only = Code.only(s); return only != null ? only : s; }
  private static Boolean result(Statement s) { return Code.only(s) instanceof ReturnStatement back && back.getExpression() != null ? Code.truth(back.getExpression()) : null; }
  private void trivial(IfStatement n, Statement yes, Statement no) {
    if (!r.on("TrivialIf") || hasComment(n)) return; Boolean a = result(yes); Statement next = no == null ? Code.after(n) : no; Boolean b = result(next);
    if (a != null && b != null && !a.equals(b)) { if (no == null && next instanceof Block) return; String value = a ? text(Code.bare(n.getExpression())) : not(n.getExpression()); r.add("TrivialIf", n.getStartPosition(), wordEnd(n, "if"), "The 'if' can be replaced with 'return " + value.replaceAll("\\s+", " ") + ";'").fix("Simplify 'if else'", n.getStartPosition(), Code.end(next), "return " + value + ";"); return; }
    if (Code.expression(Code.only(yes)) instanceof Assignment x && Code.expression(no == null ? null : Code.only(no)) instanceof Assignment y && x.getOperator() == Assignment.Operator.ASSIGN && y.getOperator() == Assignment.Operator.ASSIGN && Code.same(x.getLeftHandSide(), y.getLeftHandSide()) && Code.truth(x.getRightHandSide()) instanceof Boolean c && Code.truth(y.getRightHandSide()) instanceof Boolean d && !c.equals(d)) {
      String value = text(x.getLeftHandSide()) + " = " + (c ? text(Code.bare(n.getExpression())) : not(n.getExpression())) + ";"; r.add("TrivialIf", n.getStartPosition(), wordEnd(n, "if"), "The 'if' can be replaced with '" + value + "'").fix("Simplify 'if else'", n, value);
    }
  }
  private String not(Expression e) {
    e = Code.bare(e); if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return text(Code.bare(p.getOperand()));
    if (e instanceof InfixExpression i && !i.hasExtendedOperands()) { String sign = switch (i.getOperator().toString()) { case "==" -> "!="; case "!=" -> "=="; default -> null; }; if (sign != null) return text(i.getLeftOperand()) + " " + sign + " " + text(i.getRightOperand()); }
    return e instanceof InfixExpression || e instanceof ConditionalExpression || e instanceof Assignment || e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression ? "!(" + text(e) + ")" : "!" + text(e);
  }
  private static List<IfStatement> chain(IfStatement n) { List<IfStatement> all = new ArrayList<>(); for (Statement at = n; at instanceof IfStatement i; at = i.getElseStatement()) all.add(i); return all; }
  private void duplicates(IfStatement n) {
    List<IfStatement> all = chain(n);
    for (int i = 1; i < all.size(); i++) for (int j = 0; j < i; j++) if (Code.isEffectFree(all.get(i).getExpression()) && Code.same(all.get(i).getExpression(), all.get(j).getExpression())) { r.add("DuplicateCondition", all.get(i).getExpression(), "The condition '" + text(all.get(i).getExpression()) + "' was already asked above"); break; }
  }
  /** Three or more branches that compare the same value with constants. */
  private void switchable(IfStatement n) {
    List<IfStatement> all = chain(n); if (all.size() < 3) return; Expression on = null; Set<String> labels = new java.util.HashSet<>();
    for (IfStatement item : all) {
      Expression e = Code.bare(item.getExpression()), value = null, constant = null;
      if (e instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.EQUALS && !i.hasExtendedOperands()) { boolean right = isLabel(i.getRightOperand()); value = right ? i.getLeftOperand() : i.getRightOperand(); constant = right ? i.getRightOperand() : i.getLeftOperand(); if (!Code.isWhole(Code.type(value)) && !(Code.type(value) != null && Code.type(value).isEnum()) || Code.isPrimitive(Code.type(value), "long")) return; }
      else if (Code.calls(e, "java.lang.String", "equals") && Code.receiver(e) != null && r.level >= 7) { boolean right = Code.string(Code.argument(e, 0)) != null; value = right ? Code.receiver(e) : Code.argument(e, 0); constant = right ? Code.argument(e, 0) : Code.receiver(e); if (!Code.isString(value)) return; }
      if (value == null || !isLabel(constant) || !labels.add(text(constant)) || Code.variable(value) == null || on != null && !Code.same(on, value)) return; on = value;
      boolean[] breaks = { false }; item.getThenStatement().accept(new ASTVisitor() { @Override public boolean visit(BreakStatement b) { breaks[0] |= b.getLabel() == null; return false; } }); if (breaks[0]) return;
    }
    r.add("IfCanBeSwitch", n.getStartPosition(), wordEnd(n, "if"), "The 'if' can be replaced with a 'switch'");
  }
  private static boolean isLabel(Expression e) { return Code.whole(e) != null || Code.string(e) != null || Code.variable(e) instanceof IVariableBinding v && v.isEnumConstant(); }

  /** if (x instanceof Foo) { Foo foo = (Foo) x; … } */
  private void pattern(IfStatement n, Statement yes, Statement no) {
    Expression test = Code.bare(n.getExpression()); List<Expression> all = test instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND ? ExpressionChecks.operands(i) : List.of(test);
    for (Expression item : all) if (Code.bare(item) instanceof InstanceofExpression is && !Code.list(yes).isEmpty()) cast(is, Code.list(yes).get(0), yes);
    if (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT && Code.bare(p.getOperand()) instanceof InstanceofExpression is && no == null && Code.leaves(yes) && Code.after(n) != null) cast(is, Code.after(n), n.getParent());
  }
  private void cast(InstanceofExpression test, Statement first, ASTNode in) {
    if (Code.own(test.getLeftOperand()) == null || !(first instanceof VariableDeclarationStatement s) || s.fragments().size() != 1 || !(s.fragments().get(0) instanceof VariableDeclarationFragment f) || !(Code.bare(f.getInitializer()) instanceof CastExpression c) || !Code.same(c.getExpression(), test.getLeftOperand()) || f.resolveBinding() == null) return;
    ITypeBinding asked = test.getRightOperand().resolveBinding(), given = c.getType().resolveBinding(); if (asked == null || given == null || !asked.getErasure().isEqualTo(given.getErasure()) || !s.getType().isVar() && !given.isEqualTo(f.resolveBinding().getType())) return;
    String name = f.getName().getIdentifier(); int from = s.getStartPosition(), to = Code.end(s); while (to < r.text.length() && (r.text.charAt(to) == ' ' || r.text.charAt(to) == '\t')) to++; if (r.text.startsWith("\r\n", to)) to += 2; else if (r.text.startsWith("\n", to)) to++; else to = Code.end(s); if (to > Code.end(s)) while (from > 0 && (r.text.charAt(from - 1) == ' ' || r.text.charAt(from - 1) == '\t')) from--;
    r.add("PatternVariableCanBeUsed", f.getName(), "The variable '" + name + "' can be a pattern variable").fix("Replace '" + name + "' with pattern variable", test.getRightOperand(), text(c.getType()) + " " + name).fix("Replace '" + name + "' with pattern variable", from, to, "");
  }
  /** if (!map.containsKey(k)) map.put(k, v); */
  private void map(IfStatement n, Statement yes, Statement no) {
    if (r.level < 8 || no != null || !r.on("Java8MapApi") || hasComment(n)) return; Expression test = Code.bare(n.getExpression()), put = Code.expression(Code.only(yes)); if (!Code.calls(put, "java.util.Map", "put") || ((MethodInvocation) put).arguments().size() != 2 || Code.receiver(put) == null) return;
    Expression value = Code.argument(put, 1), asked = test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT && Code.calls(p.getOperand(), "java.util.Map", "containsKey") ? Code.bare(p.getOperand()) : test instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.EQUALS && Code.isNull(i.getRightOperand()) && Code.calls(i.getLeftOperand(), "java.util.Map", "get") ? Code.bare(i.getLeftOperand()) : null;
    if (asked == null || Code.receiver(asked) == null || !Code.same(Code.receiver(asked), Code.receiver(put)) || !Code.same(Code.argument(asked, 0), Code.argument(put, 0)) || !Code.isEffectFree(value) && !(Code.bare(value) instanceof ClassInstanceCreation)) return;
    boolean made = !Code.isEffectFree(value); if (made && ((ClassInstanceCreation) Code.bare(value)).getAnonymousClassDeclaration() != null) return; String call = made ? "computeIfAbsent" : "putIfAbsent", key = text(Code.argument(put, 0));
    r.add("Java8MapApi", n.getStartPosition(), wordEnd(n, "if"), "The 'if' can be replaced with 'Map." + call + "()'").fix("Replace with '" + call + "()'", n, text(Code.receiver(put)) + "." + call + "(" + key + ", " + (made ? "key -> " : "") + text(value) + ");");
  }

  // ---- switch
  @Override public boolean visit(SwitchStatement n) {
    @SuppressWarnings("unchecked") List<Statement> all = n.statements(); int cases = 0, at = -1, last = -1; boolean arrows = false, patterns = false;
    for (int i = 0; i < all.size(); i++) if (all.get(i) instanceof SwitchCase c) { arrows |= c.isSwitchLabeledRule(); cases += c.isDefault() ? 0 : Math.max(1, c.expressions().size()); if (c.isDefault()) at = i; last = i; for (Object label : c.expressions()) patterns |= label instanceof Pattern; }
    if (cases < 2 && last >= 0 && !patterns) r.add("SwitchStatementWithTooFewBranches", n.getStartPosition(), wordEnd(n, "switch"), "The 'switch' has only " + cases + " case label" + (cases == 1 ? "" : "s") + "; an 'if' says the same");
    if (at >= 0 && at != last) r.add("DefaultNotLastCaseInSwitch", all.get(at), "'default' is not the last branch of the 'switch'");
    if (arrows) rules(n.statements()); else if (r.level >= 14 && cases > 0 && r.on("EnhancedSwitchMigration") && enhanced(all)) r.add("EnhancedSwitchMigration", n.getStartPosition(), wordEnd(n, "switch"), "The 'switch' can be replaced with an enhanced 'switch'").fix("Replace with enhanced 'switch' statement", n, rewritten(n, all));
    identical(all, arrows);
    return true;
  }
  @Override public boolean visit(SwitchExpression n) { @SuppressWarnings("unchecked") List<Statement> all = n.statements(); rules(all); return true; }
  private void rules(List<?> all) {
    for (Object item : all) if (item instanceof Block b && b.statements().size() == 1 && b.getParent() != null && r.on("RedundantLabeledSwitchRuleCodeBlock") && !hasComment(b)) {
      Statement only = (Statement) b.statements().get(0); String body = only instanceof YieldStatement y && y.getExpression() != null ? text(y.getExpression()) + ";" : only instanceof ThrowStatement || only instanceof ExpressionStatement ? text(only) : null; if (only instanceof ExpressionStatement && b.getParent() instanceof SwitchExpression) body = null;
      if (body != null) r.add("RedundantLabeledSwitchRuleCodeBlock", b.getStartPosition(), b.getStartPosition() + 1, "The branch does not need a block").fix("Unwrap code block", b, body);
    }
  }
  private record Branch(List<SwitchCase> labels, List<Statement> body) {}
  private static List<Branch> branches(List<Statement> all) {
    List<Branch> found = new ArrayList<>(); Branch now = null;
    for (Statement s : all) if (s instanceof SwitchCase c) { if (now == null || !now.body.isEmpty()) found.add(now = new Branch(new ArrayList<>(), new ArrayList<>())); now.labels.add(c); } else if (now != null) now.body.add(s);
    return found;
  }
  /** Whether no branch runs on into the next one, so that arrows can take the place of "break". */
  private static boolean enhanced(List<Statement> all) {
    List<Branch> branches = branches(all); if (branches.isEmpty()) return false; java.util.Set<IBinding> declared = new java.util.HashSet<>();
    for (int i = 0; i < branches.size(); i++) {
      Branch b = branches.get(i); List<Statement> body = b.body; boolean last = i == branches.size() - 1; if (b.labels.size() > 1) for (SwitchCase c : b.labels) if (c.isDefault()) return false;
      if (body.isEmpty() ? !last : !last && !Code.leaves(body.get(body.size() - 1))) return false;
      // A "break" in the middle leaves the switch; an arrow body could do that too, but the result would not be simpler.
      boolean[] odd = { false }; for (int j = 0; j < body.size(); j++) { Statement s = body.get(j); boolean end = j == body.size() - 1; s.accept(new ASTVisitor() {
        @Override public boolean visit(BreakStatement x) { if (x.getLabel() == null && !(end && (x == s || s instanceof Block k && k.statements().get(k.statements().size() - 1) == x))) odd[0] = true; return false; }
        @Override public boolean visit(SimpleName x) { if (declared.contains(x.resolveBinding())) odd[0] = true; return false; }
        @Override public boolean visit(ForStatement x) { return inner(x.getBody()); } @Override public boolean visit(WhileStatement x) { return inner(x.getBody()); } @Override public boolean visit(DoStatement x) { return inner(x.getBody()); } @Override public boolean visit(EnhancedForStatement x) { return inner(x.getBody()); } @Override public boolean visit(SwitchStatement x) { return false; }
        private boolean inner(Statement x) { return false; }
      }); if (odd[0]) return false; }
      for (Statement s : body) if (s instanceof VariableDeclarationStatement v) for (Object f : v.fragments()) declared.add(((VariableDeclarationFragment) f).resolveBinding());
    }
    return true;
  }
  private String rewritten(SwitchStatement n, List<Statement> all) {
    if (hasComment(n)) return null; int line = r.unit.getPosition(r.unit.getLineNumber(n.getStartPosition()), 0), at = line; while (at < r.text.length() && (r.text.charAt(at) == ' ' || r.text.charAt(at) == '\t')) at++;
    String indent = r.text.substring(line, at), step = indent.startsWith("\t") ? "\t" : "    ", end = r.text.contains("\r\n") ? "\r\n" : "\n"; StringBuilder out = new StringBuilder("switch (").append(text(Code.bare(n.getExpression()))).append(") {").append(end);
    for (Branch b : branches(all)) {
      StringBuilder labels = new StringBuilder(); for (SwitchCase c : b.labels) for (Object label : c.expressions()) labels.append(labels.isEmpty() ? "" : ", ").append(text((ASTNode) label));
      out.append(indent).append(step).append(b.labels.get(0).isDefault() ? "default" : "case " + labels).append(" -> "); List<Statement> body = b.body.size() == 1 && b.body.get(0) instanceof Block k ? new ArrayList<>(Code.list(k)) : new ArrayList<>(b.body);
      if (!body.isEmpty() && body.get(body.size() - 1) instanceof BreakStatement x && x.getLabel() == null) body.remove(body.size() - 1);
      if (body.size() == 1 && (body.get(0) instanceof ExpressionStatement || body.get(0) instanceof ThrowStatement)) out.append(text(body.get(0))).append(end);
      else { out.append("{").append(end); for (Statement s : body) out.append(shifted(s, indent + step + step, end)).append(end); out.append(indent).append(step).append("}").append(end); }
    }
    return out.append(indent).append("}").toString();
  }
  /** A statement whose lines start where its new place wants them. */
  private String shifted(Statement s, String indent, String end) {
    int column = r.unit.getColumnNumber(s.getStartPosition()); String[] lines = text(s).split("\\r?\\n", -1); StringBuilder out = new StringBuilder(indent).append(lines[0]);
    for (int i = 1; i < lines.length; i++) { int skip = 0; while (skip < column && skip < lines[i].length() && (lines[i].charAt(skip) == ' ' || lines[i].charAt(skip) == '\t')) skip++; out.append(end).append(lines[i].isBlank() ? "" : indent + lines[i].substring(skip)); }
    return out.toString();
  }
  private void identical(List<Statement> all, boolean arrows) {
    if (!r.on("DuplicateBranchesInSwitch")) return; List<Branch> branches = branches(all);
    for (int i = 1; i < branches.size(); i++) for (int j = 0; j < i; j++) {
      List<Statement> a = branches.get(i).body, b = branches.get(j).body; if (a.isEmpty() || a.size() != b.size() || !arrows && !Code.leaves(a.get(a.size() - 1)) || a.size() == 1 && a.get(0) instanceof BreakStatement || a.get(0) instanceof Block k && k.statements().isEmpty()) continue;
      boolean same = true; for (int k = 0; k < a.size(); k++) same &= Code.same(a.get(k), b.get(k)); if (same) { r.add("DuplicateBranchesInSwitch", a.get(0).getStartPosition(), Code.end(a.get(a.size() - 1)), "This branch does the same as another one of the 'switch'"); break; }
    }
  }

  // ---- loops
  @Override public boolean visit(ForStatement n) { empty(n, n.getBody(), "for");
    if (n.initializers().isEmpty() && n.updaters().isEmpty() && n.getExpression() != null) r.add("ForLoopReplaceableByWhile", n.getStartPosition(), wordEnd(n, "for"), "The 'for' loop can be replaced with a 'while' loop").fix("Replace with 'while'", n.getStartPosition(), n.getBody().getStartPosition(), "while (" + text(n.getExpression()) + ") ");
    loop(n, n.getBody(), n.getExpression() == null || Boolean.TRUE.equals(Code.truth(n.getExpression())), "for"); counted(n); iterated(n); return true;
  }
  @Override public boolean visit(EnhancedForStatement n) { empty(n, n.getBody(), "for"); lastContinue(n.getBody()); bulk(n); return true; }
  @Override public boolean visit(WhileStatement n) { empty(n, n.getBody(), "while");
    loop(n, n.getBody(), Boolean.TRUE.equals(Code.truth(n.getExpression())), "while");
    if (Code.only(n.getBody()) == null && Code.list(n.getBody()).isEmpty() && Code.own(n.getExpression() instanceof PrefixExpression p ? p.getOperand() : n.getExpression()) instanceof IVariableBinding v && v.isField() && !Modifier.isVolatile(v.getModifiers())) r.add("WhileLoopSpinsOnField", n.getStartPosition(), wordEnd(n, "while"), "The 'while' loop waits for a change of the field '" + v.getName() + "'");
    if (Code.before(n) instanceof VariableDeclarationStatement s && s.fragments().size() == 1) iterated(n, n.getExpression(), n.getBody(), (VariableDeclarationFragment) s.fragments().get(0), s, "WhileCanBeForeach", "while");
    return true;
  }
  @Override public boolean visit(DoStatement n) { empty(n, n.getBody(), "do"); loop(n, n.getBody(), Boolean.TRUE.equals(Code.truth(n.getExpression())), "do"); return true; }
  private void loop(Statement n, Statement body, boolean endless, String word) {
    boolean[] seen = new boolean[3]; // leaves, goes on, ends the program
    body.accept(new ASTVisitor() {
      private int depth;
      @Override public boolean visit(BreakStatement b) { seen[0] |= b.getLabel() != null || depth == 0; return false; }
      @Override public boolean visit(ContinueStatement b) { seen[1] |= b.getLabel() != null || !isDeeper(b); return false; }
      private boolean isDeeper(ASTNode at) { for (ASTNode up = at.getParent(); up != null && up != n; up = up.getParent()) if (Code.isLoop(up)) return true; return false; }
      @Override public boolean visit(ReturnStatement b) { seen[0] = true; return false; } @Override public boolean visit(ThrowStatement b) { seen[2] = true; return true; } @Override public boolean visit(YieldStatement b) { seen[0] = true; return true; }
      @Override public boolean visit(MethodInvocation b) { if (Code.calls(b, "java.lang.System", "exit")) seen[0] = true; return true; }
      @Override public boolean visit(LambdaExpression b) { return false; } @Override public boolean visit(AnonymousClassDeclaration b) { return false; } @Override public boolean visit(TypeDeclarationStatement b) { return false; }
      @Override public boolean visit(ForStatement b) { depth++; return true; } @Override public void endVisit(ForStatement b) { depth--; } @Override public boolean visit(WhileStatement b) { depth++; return true; } @Override public void endVisit(WhileStatement b) { depth--; }
      @Override public boolean visit(DoStatement b) { depth++; return true; } @Override public void endVisit(DoStatement b) { depth--; } @Override public boolean visit(EnhancedForStatement b) { depth++; return true; } @Override public void endVisit(EnhancedForStatement b) { depth--; }
      @Override public boolean visit(SwitchStatement b) { depth++; return true; } @Override public void endVisit(SwitchStatement b) { depth--; }
    });
    if (endless && !seen[0] && !seen[2] && !(Code.body(n) instanceof MethodDeclaration m && m.getName().getIdentifier().equals("run") && m.parameters().isEmpty()) && !(Code.body(n) instanceof LambdaExpression)) r.add("InfiniteLoopStatement", n.getStartPosition(), wordEnd(n, word), "The '" + word + "' loop can't end without an exception");
    List<Statement> all = Code.list(body); if (!all.isEmpty() && !seen[1] && Code.leaves(all.get(all.size() - 1)) && !(all.get(all.size() - 1) instanceof ContinueStatement)) r.add("LoopStatementsThatDontLoop", n.getStartPosition(), wordEnd(n, word), "The '" + word + "' loop runs at most once");
    lastContinue(body);
  }
  private void lastContinue(Statement body) { if (!Code.list(body).isEmpty() && body instanceof Block && Code.list(body).get(Code.list(body).size() - 1) instanceof ContinueStatement c && c.getLabel() == null) r.add("UnnecessaryContinue", c.getStartPosition(), wordEnd(c, "continue"), "'continue' is the last statement of the loop").fix("Remove 'continue'", c, ""); }

  /** for (int i = 0; i < all.length; i++) with all[i] only */
  private void counted(ForStatement n) {
    if (n.initializers().size() != 1 || n.updaters().size() != 1 || !(n.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || !(d.fragments().get(0) instanceof VariableDeclarationFragment f) || !Code.isWholeValue(f.getInitializer(), 0) || f.resolveBinding() == null) return; IVariableBinding i = f.resolveBinding();
    Expression step = Code.bare((Expression) n.updaters().get(0)), counted = step instanceof PostfixExpression p && p.getOperator() == PostfixExpression.Operator.INCREMENT ? p.getOperand() : step instanceof PrefixExpression q && q.getOperator() == PrefixExpression.Operator.INCREMENT ? q.getOperand() : null; if (counted == null || !i.isEqualTo(Code.own(counted))) return;
    if (!(Code.bare(n.getExpression()) instanceof InfixExpression test) || test.getOperator() != InfixExpression.Operator.LESS || test.hasExtendedOperands() || !i.isEqualTo(Code.own(test.getLeftOperand()))) return;
    Expression limit = Code.bare(test.getRightOperand()), all = limit instanceof QualifiedName q && q.getName().getIdentifier().equals("length") ? q.getQualifier() : limit instanceof FieldAccess a && a.getName().getIdentifier().equals("length") ? a.getExpression() : Code.calls(limit, "java.util.List", "size") && Code.receiver(limit) != null ? Code.receiver(limit) : null; if (all == null) return;
    boolean array = Code.type(all) != null && Code.type(all).isArray(); IVariableBinding source = Code.own(all); if (source == null && !(Code.bare(all) instanceof QualifiedName)) return; if (source == null) source = Code.variable(all);
    List<SimpleName> uses = Code.uses(n.getBody(), i); arrays(n, array, all, i, uses); if (uses.isEmpty() || !r.on("ForCanBeForeach")) return; List<Expression> places = new ArrayList<>();
    for (SimpleName use : uses) {
      ASTNode at = Code.outmost(use), up = at.getParent(); Expression place = array && up instanceof ArrayAccess a && a.getIndex() == at && Code.same(a.getArray(), all) ? a : !array && up instanceof MethodInvocation m && m.getName().getIdentifier().equals("get") && m.arguments().size() == 1 && m.getExpression() != null && Code.same(m.getExpression(), all) ? m : null; if (place == null) return;
      ASTNode over = Code.outmost(place).getParent(); if (over instanceof Assignment a && a.getLeftHandSide() == Code.outmost(place) || over instanceof PostfixExpression || over instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT)) return; places.add(place);
    }
    for (SimpleName use : Code.uses(n.getBody(), source)) { if (Code.isWritten(use)) return; ASTNode up = Code.outmost(Code.reference(use)).getParent(); if (!array && !(up instanceof MethodInvocation m && Set.of("get", "size", "isEmpty", "contains", "indexOf").contains(m.getName().getIdentifier()))) return; }
    ITypeBinding type = Code.type(places.get(0)); if (type == null || type.isCapture() || type.isWildcardType()) return; String name = null, own = null; Statement first = Code.list(n.getBody()).isEmpty() ? null : Code.list(n.getBody()).get(0);
    if (first instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && Code.bare(((VariableDeclarationFragment) s.fragments().get(0)).getInitializer()) == places.get(0)) { name = ((VariableDeclarationFragment) s.fragments().get(0)).getName().getIdentifier(); own = text(s.getType()); }
    Report.Problem problem = r.add("ForCanBeForeach", n.getStartPosition(), wordEnd(n, "for"), "The 'for' loop can be replaced with an enhanced 'for' loop"); String title = "Replace with enhanced 'for'";
    if (name != null) { problem.fix(title, n.getStartPosition(), n.getBody().getStartPosition(), "for (" + own + " " + name + " : " + text(all) + ") ").fix(title, lineStart(first), lineEnd(first), ""); for (Expression place : places.subList(1, places.size())) problem.fix(title, place, name); }
    else { name = fresh(source.getName(), n); problem.fix(title, n.getStartPosition(), n.getBody().getStartPosition(), "for (" + type.getName() + " " + name + " : " + text(all) + ") "); for (Expression place : places) problem.fix(title, place, name); }
  }
  private int lineStart(ASTNode n) { int at = n.getStartPosition(); while (at > 0 && (r.text.charAt(at - 1) == ' ' || r.text.charAt(at - 1) == '\t')) at--; return at > 0 && r.text.charAt(at - 1) == '\n' ? at : n.getStartPosition(); }
  private int lineEnd(ASTNode n) { int at = Code.end(n); if (lineStart(n) == n.getStartPosition()) return at; while (at < r.text.length() && (r.text.charAt(at) == ' ' || r.text.charAt(at) == '\t')) at++; return r.text.startsWith("\r\n", at) ? at + 2 : r.text.startsWith("\n", at) ? at + 1 : Code.end(n); }
  private String fresh(String all, ASTNode in) {
    String base = all.endsWith("ies") ? all.substring(0, all.length() - 3) + "y" : all.endsWith("s") && all.length() > 2 ? all.substring(0, all.length() - 1) : all.length() > 1 ? "one" + Character.toUpperCase(all.charAt(0)) + all.substring(1) : "item"; if (javax.lang.model.SourceVersion.isKeyword(base)) base = "item"; String name = base; ASTNode body = Code.body(in); String text = body == null ? r.text : text(body);
    for (int i = 1; text.matches("(?s).*\\b" + java.util.regex.Pattern.quote(name) + "\\b.*"); i++) name = base + i; return name;
  }
  /** Copying, filling and adding element by element. */
  private void arrays(ForStatement n, boolean array, Expression all, IVariableBinding i, List<SimpleName> uses) {
    if (!(Code.expression(Code.only(n.getBody())) instanceof Expression e)) return;
    if (e instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && a.getLeftHandSide() instanceof ArrayAccess to && i.isEqualTo(Code.own(to.getIndex()))) {
      if (Code.bare(a.getRightHandSide()) instanceof ArrayAccess from && i.isEqualTo(Code.own(from.getIndex())) && Code.own(from.getArray()) != null && Code.own(to.getArray()) != null && !Code.same(from.getArray(), to.getArray()) && uses.size() == 2 && Code.type(a.getRightHandSide()) != null && Code.type(a.getRightHandSide()).isEqualTo(Code.type(to))) r.add("ManualArrayCopy", n.getStartPosition(), wordEnd(n, "for"), "The array is copied by hand").fix("Replace with 'System.arraycopy()'", n, "System.arraycopy(" + text(from.getArray()) + ", 0, " + text(to.getArray()) + ", 0, " + text(all) + ".length);");
      else if (array && uses.size() == 1 && Code.same(to.getArray(), all) && Code.isEffectFree(a.getRightHandSide())) r.add("ExplicitArrayFilling", n.getStartPosition(), wordEnd(n, "for"), "The array is filled by hand").fix("Replace with 'Arrays.fill()'", n, "~java.util.Arrays.fill(" + text(all) + ", " + text(a.getRightHandSide()) + ");");
    }
  }
  private void bulk(EnhancedForStatement n) {
    if (!(Code.expression(Code.only(n.getBody())) instanceof MethodInvocation add) || !Code.calls(add, "java.util.Collection", "add") || add.arguments().size() != 1 || add.getExpression() == null || Code.own(add.getExpression()) == null || n.getParameter().resolveBinding() == null || !n.getParameter().resolveBinding().isEqualTo(Code.own(Code.argument(add, 0)))) return;
    ITypeBinding from = Code.type(n.getExpression()); if (from == null || Code.same(add.getExpression(), n.getExpression())) return; String to = text(add.getExpression()), all = text(n.getExpression());
    if (from.isArray() && !from.getElementType().isPrimitive()) r.add("ManualArrayToCollectionCopy", n.getStartPosition(), wordEnd(n, "for"), "The elements of the array are added one by one").fix("Replace with 'Collections.addAll()'", n, "~java.util.Collections.addAll(" + to + ", " + all + ");");
    else if (Code.isA(from, "java.util.Collection")) r.add("UseBulkOperation", add, "The elements are added one by one").fix("Replace iteration with bulk 'Collection.addAll()' call", n, to + ".addAll(" + all + ");");
  }
  private void iterated(ForStatement n) {
    if (n.initializers().size() == 1 && n.updaters().isEmpty() && n.initializers().get(0) instanceof VariableDeclarationExpression d && d.fragments().size() == 1) iterated(n, n.getExpression(), n.getBody(), (VariableDeclarationFragment) d.fragments().get(0), n, "ForCanBeForeach", "for");
  }
  /** Iterator<T> it = all.iterator(); while (it.hasNext()) { T one = it.next(); … } */
  private void iterated(Statement n, Expression test, Statement body, VariableDeclarationFragment f, Statement from, String id, String word) {
    IVariableBinding it = f.resolveBinding(); if (it == null || !Code.isA(it.getType(), "java.util.Iterator") || !Code.calls(f.getInitializer(), "java.lang.Iterable", "iterator") || Code.receiver(f.getInitializer()) == null || !Code.calls(test, "java.util.Iterator", "hasNext") || Code.receiver(test) == null || !it.isEqualTo(Code.own(Code.receiver(test)))) return;
    List<SimpleName> uses = Code.uses(body, it); if (uses.size() != 1 || !(Code.above(uses.get(0)) instanceof MethodInvocation next) || !next.getName().getIdentifier().equals("next") || Code.loop(next) != n || Code.around(next, LambdaExpression.class) != Code.around(n, LambdaExpression.class)) return;
    if (from != n) { List<Statement> all = Code.siblings(n); for (Statement s : all.subList(all.indexOf(n) + 1, all.size())) if (!Code.uses(s, it).isEmpty()) return; }
    Report.Problem problem = r.add(id, n.getStartPosition(), wordEnd(n, word), "The '" + word + "' loop can be replaced with an enhanced 'for' loop"); String all = text(Code.receiver(f.getInitializer())), title = "Replace with enhanced 'for'"; Statement first = Code.list(body).get(0);
    if (first instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && Code.bare(((VariableDeclarationFragment) s.fragments().get(0)).getInitializer()) == next) problem.fix(title, from.getStartPosition(), body.getStartPosition(), "for (" + text(s.getType()) + " " + ((VariableDeclarationFragment) s.fragments().get(0)).getName() + " : " + all + ") ").fix(title, lineStart(s), lineEnd(s), "");
    else if (Code.type(next) instanceof ITypeBinding t && !t.isCapture() && !t.isWildcardType()) { String name = fresh(all.matches("\\w+") ? all : "items", n); problem.fix(title, from.getStartPosition(), body.getStartPosition(), "for (" + t.getName() + " " + name + " : " + all + ") ").fix(title, next, name); }
  }

  // ---- try, return, synchronized
  @Override public boolean visit(TryStatement n) {
    if (n.getFinally() != null && n.getFinally().statements().isEmpty()) { int at = n.getFinally().getStartPosition(); while (at > 0 && !r.text.startsWith("finally", at)) at--; r.add("EmptyFinallyBlock", at, at + 7, "The 'finally' block is empty"); }
    for (Object item : n.catchClauses()) { CatchClause c = (CatchClause) item; String name = c.getException().getName().getIdentifier(); if (c.getBody().statements().isEmpty() && !name.equals("ignore") && !name.equals("ignored") && !name.equals("_") && !(r.on("CatchMayIgnoreException.comments") && hasWords(c.getBody()))) { Report.Problem empty = r.add("CatchMayIgnoreException", c.getStartPosition(), c.getStartPosition() + 5, "The 'catch' block is empty"); if (!Code.isTaken(c, "ignored")) empty.fix("Rename '" + name + "' to 'ignored'", c.getException().getName(), "ignored"); } }
    if (n.getBody().statements().isEmpty() && n.resources().isEmpty()) r.add("EmptyTryBlock", n.getStartPosition(), wordEnd(n, "try"), "The 'try' block is empty");
    @SuppressWarnings("unchecked") List<CatchClause> all = n.catchClauses();
    for (int i = 0; i < all.size(); i++) {
      CatchClause c = all.get(i); IVariableBinding e = c.getException().resolveBinding(); if (e == null) continue;
      if (Code.only(c.getBody()) instanceof ThrowStatement t && e.isEqualTo(Code.own(t.getExpression())) && all.subList(i + 1, all.size()).stream().noneMatch(next -> next.getException().resolveBinding() != null && types(next).stream().anyMatch(up -> types(c).stream().anyMatch(own -> own.isSubTypeCompatible(up))))) r.add("CaughtExceptionImmediatelyRethrown", c.getException().getName(), "The exception '" + e.getName() + "' is caught and thrown again at once");
      for (SimpleName use : Code.uses(c.getBody(), e)) if (Code.isSet(use)) r.add("AssignmentToCatchBlockParameter", use, "The caught exception '" + e.getName() + "' gets another value");
      for (int j = 0; j < i && r.level >= 7; j++) {
        CatchClause other = all.get(j); if (Code.list(c.getBody()).isEmpty() && hasComment(c.getBody()) || !sameBody(c, other)) continue; List<ITypeBinding> a = types(c), b = types(other); if (a.stream().anyMatch(x -> b.stream().anyMatch(y -> x.isSubTypeCompatible(y) || y.isSubTypeCompatible(x)))) break;
        boolean between = false; for (CatchClause middle : all.subList(j + 1, i)) between |= types(middle).stream().anyMatch(x -> a.stream().anyMatch(y -> x.isSubTypeCompatible(y))); if (between) break;
        String title = "Collapse 'catch' blocks"; r.add("TryWithIdenticalCatches", c.getStartPosition(), Code.end(c.getException()) + 1, "This 'catch' does the same as the one of '" + text(other.getException().getType()) + "'").fix(title, Code.end(other.getException().getType()), Code.end(other.getException().getType()), " | " + text(c.getException().getType())).fix(title, trimmed(c.getStartPosition()), Code.end(c), ""); break;
      }
    }
    if (n.getFinally() != null) finallyBlock(n);
    if (!n.resources().isEmpty() && !n.getBody().statements().isEmpty() && Code.expression((Statement) n.getBody().statements().get(n.getBody().statements().size() - 1)) instanceof MethodInvocation close && close.getName().getIdentifier().equals("close") && close.arguments().isEmpty() && close.getExpression() != null)
      for (Object item : n.resources()) if (item instanceof VariableDeclarationExpression d) for (Object f : d.fragments()) if (((VariableDeclarationFragment) f).resolveBinding() != null && ((VariableDeclarationFragment) f).resolveBinding().isEqualTo(Code.own(close.getExpression()))) r.add("RedundantExplicitClose", close, "The 'try' closes '" + text(close.getExpression()) + "' by itself").fix("Remove 'close()'", lineStart(close.getParent()), lineEnd(close.getParent()), "");
    return true;
  }
  private int trimmed(int at) { while (at > 0 && Character.isWhitespace(r.text.charAt(at - 1))) at--; return at; }
  private static List<ITypeBinding> types(CatchClause c) { List<ITypeBinding> all = new ArrayList<>(); Type t = c.getException().getType(); for (Object item : t instanceof UnionType u ? u.types() : List.of(t)) if (((Type) item).resolveBinding() != null) all.add(((Type) item).resolveBinding()); return all; }
  private static boolean sameBody(CatchClause a, CatchClause b) {
    IVariableBinding x = a.getException().resolveBinding(), y = b.getException().resolveBinding(); if (x == null || y == null) return false;
    return a.getBody().subtreeMatch(new ASTMatcher() { @Override public boolean match(SimpleName n, Object o) { if (!(o instanceof SimpleName m)) return false; boolean own = x.isEqualTo(n.resolveBinding()), other = y.isEqualTo(m.resolveBinding()); return own || other ? own && other : super.match(n, o); } @Override public boolean match(MethodInvocation n, Object o) { return super.match(n, o) && o instanceof MethodInvocation m && (n.resolveMethodBinding() == null || m.resolveMethodBinding() != null && n.resolveMethodBinding().getMethodDeclaration().isEqualTo(m.resolveMethodBinding().getMethodDeclaration())); } }, b.getBody());
  }
  private void finallyBlock(TryStatement n) {
    n.getFinally().accept(new ASTVisitor() {
      private boolean inside(ASTNode at, Class<?>... kinds) { for (ASTNode up = at.getParent(); up != null && up != n; up = up.getParent()) for (Class<?> kind : kinds) if (kind.isInstance(up)) return true; return false; }
      private final Class<?>[] loops = { ForStatement.class, EnhancedForStatement.class, WhileStatement.class, DoStatement.class };
      @Override public boolean visit(ReturnStatement s) { r.add("ReturnFromFinallyBlock", s.getStartPosition(), wordEnd(s, "return"), "'return' in a 'finally' block hides an exception or another result"); return true; }
      @Override public boolean visit(ThrowStatement s) { if (!inside(s, TryStatement.class)) r.add("ThrowFromFinallyBlock", s.getStartPosition(), wordEnd(s, "throw"), "'throw' in a 'finally' block hides the exception before it"); return true; }
      @Override public boolean visit(BreakStatement s) { if (!inside(s, loops) && !inside(s, SwitchStatement.class)) r.add("ContinueOrBreakFromFinallyBlock", s.getStartPosition(), wordEnd(s, "break"), "'break' in a 'finally' block hides an exception"); return false; }
      @Override public boolean visit(ContinueStatement s) { if (!inside(s, loops)) r.add("ContinueOrBreakFromFinallyBlock", s.getStartPosition(), wordEnd(s, "continue"), "'continue' in a 'finally' block hides an exception"); return false; }
      @Override public boolean visit(LambdaExpression s) { return false; } @Override public boolean visit(AnonymousClassDeclaration s) { return false; }
    });
    // X x = …; try { … } finally { x.close(); }
    if (r.level < 7 || !n.resources().isEmpty() || !(Code.before(n) instanceof VariableDeclarationStatement s) || s.fragments().size() != 1 || !(s.fragments().get(0) instanceof VariableDeclarationFragment f) || f.getInitializer() == null || Code.isNull(f.getInitializer()) || f.resolveBinding() == null || !Code.isA(f.resolveBinding().getType(), "java.lang.AutoCloseable")) return;
    Statement close = Code.only(n.getFinally()); if (close instanceof IfStatement i && i.getElseStatement() == null && Code.bare(i.getExpression()) instanceof InfixExpression t && t.getOperator() == InfixExpression.Operator.NOT_EQUALS && Code.isNull(t.getRightOperand())) close = Code.only(i.getThenStatement());
    if (!(Code.expression(close) instanceof MethodInvocation m) || !m.getName().getIdentifier().equals("close") || m.getExpression() == null || !f.resolveBinding().isEqualTo(Code.own(m.getExpression()))) return;
    for (SimpleName use : Code.uses(n.getParent(), f.resolveBinding())) if (Code.isWritten(use) || use.getStartPosition() > Code.end(n)) return;
    String title = "Replace with 'try' with resources"; r.add("TryFinallyCanBeTryWithResources", n.getStartPosition(), wordEnd(n, "try"), "The 'try' can close '" + f.getName() + "' by itself").fix(title, s.getStartPosition(), n.getBody().getStartPosition(), "try (" + text(s).replaceAll(";$", "") + ") ").fix(title, n.catchClauses().isEmpty() ? Code.end(n.getBody()) : Code.end((ASTNode) n.catchClauses().get(n.catchClauses().size() - 1)), Code.end(n.getFinally()), "");
  }

  @Override public boolean visit(ReturnStatement n) {
    if (n.getExpression() == null && n.getParent() instanceof Block b && Code.list(b).get(Code.list(b).size() - 1) == n && (b.getParent() instanceof MethodDeclaration || b.getParent() instanceof LambdaExpression)) r.add("UnnecessaryReturn", n.getStartPosition(), wordEnd(n, "return"), "'return' is the last statement of the " + (b.getParent() instanceof LambdaExpression ? "lambda" : ((MethodDeclaration) b.getParent()).isConstructor() ? "constructor" : "method")).fix("Remove 'return'", lineStart(n), lineEnd(n), "");
    last(n, n.getExpression(), "return"); return true;
  }
  @Override public boolean visit(ThrowStatement n) { last(n, n.getExpression(), "throw"); return true; }
  /** int x = …; return x; */
  private void last(Statement n, Expression e, String word) {
    if (e == null || !r.on("UnnecessaryLocalVariable") || !(Code.before(n) instanceof VariableDeclarationStatement s) || !s.modifiers().stream().allMatch(item -> item instanceof Modifier) || !(s.fragments().get(s.fragments().size() - 1) instanceof VariableDeclarationFragment f) || s.fragments().size() != 1 || f.getInitializer() == null || f.resolveBinding() == null || !f.resolveBinding().isEqualTo(Code.own(e)) || f.getInitializer() instanceof ArrayInitializer || hasComment(s.getStartPosition(), n.getStartPosition())) return;
    r.add("UnnecessaryLocalVariable", f.getName(), "The local variable '" + f.getName() + "' is not needed").fix("Inline variable", s.getStartPosition(), Code.end(n), word + " " + text(f.getInitializer()) + ";");
  }
  @Override public boolean visit(SynchronizedStatement n) {
    Expression on = Code.bare(n.getExpression()); IVariableBinding v = Code.own(on); if (n.getBody().statements().isEmpty()) r.add("EmptySynchronizedStatement", n.getStartPosition(), wordEnd(n, "synchronized"), "The 'synchronized' block is empty");
    if (v != null && v.isField() && !Modifier.isFinal(v.getModifiers())) r.add("SynchronizeOnNonFinalField", on, "The lock '" + v.getName() + "' is a field that can get another object");
    if (v != null && !v.isField()) r.add("SynchronizationOnLocalVariableOrMethodParameter", on, "The lock '" + v.getName() + "' is a " + (v.isParameter() ? "parameter" : "local variable") + ": other threads may hold another object");
    if (Code.calls(on, "java.lang.Object", "getClass")) r.add("SynchronizationOnGetClass", on, "'getClass()' gives another lock in a subclass");
    return true;
  }
  @Override public boolean visit(AssertStatement n) { if (!Code.isEffectFree(n.getExpression())) n.getExpression().accept(new ASTVisitor() { @Override public boolean visit(Assignment a) { r.add("AssertWithSideEffects", n.getStartPosition(), wordEnd(n, "assert"), "The condition of 'assert' changes something, which only happens with assertions on"); return false; } @Override public boolean visit(PostfixExpression a) { r.add("AssertWithSideEffects", n.getStartPosition(), wordEnd(n, "assert"), "The condition of 'assert' changes something, which only happens with assertions on"); return false; } }); return true; }

  // ---- variables
  @Override public boolean visit(VariableDeclarationStatement n) {
    for (Object item : n.fragments()) if (item instanceof VariableDeclarationFragment f && f.resolveBinding() != null) { if (f.getInitializer() != null) overwritten(n, f); contents(Code.body(n), f, f.resolveBinding()); buffer(n, f); copied(n, f); }
    return true;
  }
  /** List<String> typed = rows; where neither changes: the second name says nothing new. */
  private void copied(VariableDeclarationStatement s, VariableDeclarationFragment f) {
    IVariableBinding v = f.resolveBinding(); if (!r.on("UnnecessaryLocalVariable") || s.fragments().size() != 1 || f.getExtraDimensions() > 0 || f.getInitializer() == null || !s.modifiers().stream().allMatch(item -> item instanceof Modifier) || !(Code.bare(f.getInitializer()) instanceof SimpleName n) || !(n.resolveBinding() instanceof IVariableBinding b) || !b.getType().isEqualTo(v.getType())) return;
    IVariableBinding from = b.getVariableDeclaration(); if (from.isField() ? !Modifier.isFinal(from.getModifiers()) : Code.uses(r.unit, from).stream().anyMatch(Code::isWritten)) return; List<SimpleName> uses = Code.uses(r.unit, v); if (uses.isEmpty() || uses.stream().anyMatch(Code::isWritten)) return;
    Statement next = Code.after(s); if (uses.size() == 1 && (next instanceof ReturnStatement x && Code.own(x.getExpression()) == v || next instanceof ThrowStatement y && Code.own(y.getExpression()) == v)) return;
    boolean[] other = { false }; s.getParent().accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { if (x instanceof VariableDeclaration d && d.getName().getIdentifier().equals(from.getName()) && d.resolveBinding() != null && !from.isEqualTo(d.resolveBinding())) other[0] = true; } }); if (other[0]) return;
    Report.Problem p = r.add("UnnecessaryLocalVariable", f.getName(), "'" + v.getName() + "' is only another name for '" + from.getName() + "'").fix("Inline variable", s, ""); for (SimpleName use : uses) p.fix("Inline variable", use, from.getName());
  }
  /** Whether a variable gets a new value before anyone reads the first one. */
  private Boolean isOverwritten(List<Statement> rest, IVariableBinding v) {
    for (Statement s : rest) {
      List<SimpleName> uses = Code.uses(s, v); if (uses.isEmpty()) { if (Code.leaves(s)) return false; continue; }
      if (Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && v.isEqualTo(Code.own(a.getLeftHandSide()))) return uses.size() == 1;
      if (s instanceof IfStatement i && i.getElseStatement() != null && Code.uses(i.getExpression(), v).isEmpty()) return Boolean.TRUE.equals(isOverwritten(Code.list(i.getThenStatement()), v)) && Boolean.TRUE.equals(isOverwritten(Code.list(i.getElseStatement()), v));
      return false;
    }
    return null;
  }
  private void overwritten(VariableDeclarationStatement n, VariableDeclarationFragment f) {
    if (!r.on("UnusedAssignment")) return; List<Statement> all = Code.siblings(n); int at = all.indexOf(n); if (at < 0) return; IVariableBinding v = f.resolveBinding();
    if (Boolean.TRUE.equals(isOverwritten(all.subList(at + 1, all.size()), v)) && Code.uses(f.getInitializer(), v).isEmpty()) { Report.Problem problem = r.add("UnusedAssignment", f.getInitializer(), "The first value of the variable '" + v.getName() + "' is never read"); if (Code.isEffectFree(f.getInitializer()) && !n.getType().isVar()) problem.fix("Remove redundant initializer", Code.end(f.getName()) + 2 * f.getExtraDimensions(), Code.end(f.getInitializer()), ""); }
  }
  @Override public boolean visit(MethodDeclaration n) {
    if (n.getBody() != null && r.on("ParameterCanBeLocal")) for (Object item : n.parameters()) { SingleVariableDeclaration p = (SingleVariableDeclaration) item; if (p.resolveBinding() != null && Boolean.TRUE.equals(isOverwritten(Code.list(n.getBody()), p.resolveBinding())) && Code.overridden(n.resolveBinding()) == null) r.add("ParameterCanBeLocal", p.getName(), "The value given for the parameter '" + p.getName() + "' is never read"); }
    if (n.getBody() != null) recursion(n);
    return true;
  }
  /** A call of the method itself that nothing can keep from happening. */
  private void recursion(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); if (own == null || !r.on("InfiniteRecursion")) return;
    for (Statement s : Code.list(n.getBody())) {
      ASTNode sure = s instanceof IfStatement i ? i.getExpression() : s instanceof WhileStatement w ? w.getExpression() : s instanceof SwitchStatement w ? w.getExpression() : s instanceof ExpressionStatement || s instanceof VariableDeclarationStatement || s instanceof ReturnStatement || s instanceof ThrowStatement ? s : null; boolean[] found = { false };
      if (sure != null) sure.accept(new ASTVisitor() {
        @Override public boolean visit(MethodInvocation m) { if (m.resolveMethodBinding() != null && own.isEqualTo(m.resolveMethodBinding().getMethodDeclaration()) && (m.getExpression() == null || Code.bare(m.getExpression()) instanceof ThisExpression || Modifier.isStatic(own.getModifiers()))) found[0] = true; return true; }
        @Override public boolean visit(LambdaExpression m) { return false; } @Override public boolean visit(AnonymousClassDeclaration m) { return false; } @Override public boolean visit(SwitchExpression m) { m.getExpression().accept(this); return false; }
        @Override public boolean visit(ConditionalExpression m) { m.getExpression().accept(this); return false; }
        @Override public boolean visit(InfixExpression m) { if (m.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && m.getOperator() != InfixExpression.Operator.CONDITIONAL_OR) return true; m.getLeftOperand().accept(this); return false; }
      });
      if (found[0]) { r.add("InfiniteRecursion", n.getName(), "The method '" + n.getName() + "()' calls itself every time and can only end with an error"); return; }
      boolean[] may = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement x) { may[0] = true; return false; } @Override public boolean visit(ThrowStatement x) { may[0] = true; return false; } @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } }); if (may[0]) return;
    }
  }
  private static final Set<String> QUERIES = Set.of("get", "contains", "containsAll", "containsKey", "containsValue", "size", "isEmpty", "indexOf", "lastIndexOf", "iterator", "listIterator", "stream", "parallelStream", "forEach", "toArray", "entrySet", "keySet", "values", "subList", "getOrDefault", "peek", "element", "getFirst", "getLast", "first", "last", "equals", "hashCode", "toString", "removeIf", "poll", "pop", "reversed", "descendingIterator", "headSet", "tailSet", "headMap", "tailMap", "firstKey", "lastKey", "firstEntry", "lastEntry", "floorKey", "ceilingKey", "higherKey", "lowerKey", "pollFirst", "pollLast", "length", "charAt", "substring", "compareTo", "chars", "capacity", "descendingMap", "descendingSet", "navigableKeySet", "floor", "ceiling", "higher", "lower", "floorEntry", "ceilingEntry", "higherEntry", "lowerEntry", "getChars", "codePointAt", "elements", "keys", "stringPropertyNames", "getProperty", "elementAt", "firstElement", "lastElement", "search", "take", "drainTo", "remainingCapacity", "splititerator", "spliterator", "compute", "computeIfAbsent", "computeIfPresent", "merge", "putIfAbsent", "replace");
  private static final Set<String> CHANGES = Set.of("add", "addAll", "put", "putAll", "remove", "removeAll", "retainAll", "clear", "set", "addFirst", "addLast", "offer", "offerFirst", "offerLast", "push", "sort", "replaceAll", "removeFirst", "removeLast", "append", "insert", "delete", "deleteCharAt", "reverse", "setLength", "setCharAt", "ensureCapacity", "trimToSize", "removeFirstOccurrence", "removeLastOccurrence");
  /** A collection or a StringBuilder that is only filled, or only asked. */
  void contents(ASTNode in, VariableDeclarationFragment f, IVariableBinding v) {
    boolean text = Code.is(v.getType(), "java.lang.StringBuilder", "java.lang.StringBuffer"), all = !text && (Code.isA(v.getType(), "java.util.Collection") || Code.isA(v.getType(), "java.util.Map")); String id = text ? "MismatchedStringBuilderQueryUpdate" : "MismatchedCollectionQueryUpdate";
    if (!text && !all || !r.on(id) || in == null || !(Code.bare(f.getInitializer()) instanceof ClassInstanceCreation made) || made.getAnonymousClassDeclaration() != null || !Code.name(made.resolveTypeBinding()).startsWith("java.")) return;
    boolean asked = false, changed = text ? !made.arguments().isEmpty() && !Code.isWhole(Code.type((Expression) made.arguments().get(0))) : !made.arguments().isEmpty() && !Code.isWhole(Code.type((Expression) made.arguments().get(0)));
    for (SimpleName use : Code.uses(in, v)) {
      Expression at = Code.reference(use); ASTNode up = Code.outmost(at).getParent(); if (Code.isSet(use)) { if (!(((Assignment) up).getRightHandSide() instanceof ClassInstanceCreation c && c.arguments().isEmpty())) return; if (Code.isUsed((Expression) up)) return; continue; }
      if (!(up instanceof MethodInvocation m) || m.getExpression() != Code.outmost(at)) { if (up instanceof EnhancedForStatement e && e.getExpression() == Code.outmost(at)) { asked = true; continue; } return; }
      String name = m.getName().getIdentifier(); boolean change = CHANGES.contains(name), query = QUERIES.contains(name); if (!change && !query) return;
      if (text && change) { MethodInvocation last = m; while (Code.above(last) instanceof MethodInvocation next && Code.bare(next.getExpression()) == last && CHANGES.contains(next.getName().getIdentifier())) last = next; changed = true; if (Code.isUsed(last)) asked = true; }
      else { changed |= change; if (query || Code.isUsed(m)) asked = true; if (name.startsWith("compute") || name.equals("merge") || name.equals("putIfAbsent") || name.equals("replace")) { changed = true; asked |= Code.isUsed(m); } if (Set.of("entrySet", "keySet", "values", "iterator", "listIterator", "subList").contains(name)) changed = true; }
    }
    if (changed == asked) return; String kind = text ? "The contents of the " + v.getType().getErasure().getName() : "The contents of the collection";
    r.add(id, f.getName(), kind + " '" + v.getName() + "' are " + (changed ? "changed, but never read" : "read, but never changed"));
  }
  /** A StringBuffer that stays within the method. */
  private void buffer(VariableDeclarationStatement n, VariableDeclarationFragment f) {
    if (!r.on("StringBufferReplaceableByStringBuilder") || !Code.is(f.resolveBinding().getType(), "java.lang.StringBuffer") || !(Code.bare(f.getInitializer()) instanceof ClassInstanceCreation made) || !Code.is(made.resolveTypeBinding(), "java.lang.StringBuffer")) return;
    for (SimpleName use : Code.uses(Code.body(n), f.resolveBinding())) { if (!(Code.above(use) instanceof MethodInvocation m) || Code.bare(m.getExpression()) != use || Code.body(use) != Code.body(n)) return; MethodInvocation last = m; while (Code.above(last) instanceof MethodInvocation next && Code.bare(next.getExpression()) == last) last = next; if (Code.is(Code.type(last), "java.lang.StringBuffer") && Code.isUsed(last)) return; }
    String title = "Replace with 'StringBuilder'"; Report.Problem problem = r.add("StringBufferReplaceableByStringBuilder", f.getName(), "'StringBuffer " + f.getName() + "' can be a 'StringBuilder'"); if (n.fragments().size() != 1) return; if (!n.getType().isVar()) problem.fix(title, n.getType(), "StringBuilder"); problem.fix(title, made.getType(), "StringBuilder");
  }
  @Override public boolean visit(ExpressionStatement n) {
    // List<T> all = new ArrayList<>(); all.addAll(other);
    if (n.getExpression() instanceof MethodInvocation m && m.arguments().size() == 1 && (Code.calls(m, "java.util.Collection", "addAll") || Code.calls(m, "java.util.Map", "putAll")) && Code.before(n) instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && s.fragments().get(0) instanceof VariableDeclarationFragment f && f.resolveBinding() != null && f.resolveBinding().isEqualTo(Code.own(m.getExpression())) && Code.bare(f.getInitializer()) instanceof ClassInstanceCreation c && c.arguments().isEmpty() && c.getAnonymousClassDeclaration() == null && Code.name(c.resolveTypeBinding()).startsWith("java.util.") && Code.uses(m, f.resolveBinding()).size() == 1) {
      String title = "Replace with parametrized constructor call"; r.add("CollectionAddAllCanBeReplacedWithConstructor", m.getName(), "'" + m.getName() + "()' can be replaced with the constructor that takes the elements").fix(title, Code.end(c) - 1, Code.end(c) - 1, text((ASTNode) m.arguments().get(0))).fix(title, lineStart(n), lineEnd(n), "");
    }
    return true;
  }
}
