import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Loops: how they end, what they repeat, and variables that several branches of a switch share. */
final class FlowLoops {
  private final Report r; private final FlowCode c; private final FlowPurity purity;
  FlowLoops(FlowCode code, FlowPurity purity) { c = code; r = code.r; this.purity = purity; }

  void loop(Statement n) {
    Statement body = Code.loopBody(n); if (body == null) return;
    if (r.on("ConditionalBreakInInfiniteLoop") && !(n instanceof EnhancedForStatement)) leave(n, body); if (r.on("ListRemoveInLoop")) remove(n, body); if (r.on("IfStatementMissingBreakInLoop")) last(n, body);
    if (n instanceof WhileStatement w && r.on("WhileCanBeDoWhile")) turn(w); if (r.on("IdempotentLoopBody") && (n instanceof WhileStatement w && purity.isPure(w.getExpression()) || n instanceof ForStatement f && f.updaters().isEmpty() && purity.isPure(f.getExpression())) && !names(condition(n), true) && !names(condition(n), false) && purity.isDone(body)) start("IdempotentLoopBody", n, "The body does the same each time: a second round changes nothing any more");
  }
  /** A problem at the word that a statement begins with. That of "do" stands at its "while". */
  private Report.Problem start(String id, Statement n, String message) { String word = n instanceof IfStatement ? "if" : n instanceof ForStatement || n instanceof EnhancedForStatement ? "for" : "while"; int at = n instanceof DoStatement d ? c.word(Code.end(d.getBody()), word) : n.getStartPosition(); return r.add(id, at, at + word.length(), message); }
  /** An "if" without "else" in a branch before "else" would take that "else" for itself. */
  private String kept(ASTNode n, String text) { ASTNode in = n; while (in.getParent() instanceof LabeledStatement || in.getParent() instanceof IfStatement i && i.getElseStatement() == in || Code.isLoop(in.getParent()) && !(in.getParent() instanceof DoStatement)) in = in.getParent(); return in.getParent() instanceof IfStatement i && i.getThenStatement() == in && i.getElseStatement() != null ? "{" + r.line(n.getStartPosition()) + text + r.line(n.getStartPosition()) + "}" : text; }
  private static Expression condition(Statement n) { return n instanceof WhileStatement w ? w.getExpression() : n instanceof ForStatement f ? f.getExpression() : ((DoStatement) n).getExpression(); }

  // ---- while (true) { if (a) break; … } ----

  private void leave(Statement n, Statement body) {
    if (n instanceof ForStatement f && !(f.initializers().isEmpty() && f.updaters().isEmpty())) return; List<Statement> all = Code.list(body); if (all.size() < 2 && !r.on("ConditionalBreakInInfiniteLoop.suggestConversionWhenIfIsASingleStmtInLoop") || all.isEmpty()) return;
    Expression test = condition(n); boolean endless = test == null || Boolean.TRUE.equals(Code.truth(test)); String label = n.getParent() instanceof LabeledStatement l ? l.getLabel().getIdentifier() : null;
    if (endless || !(n instanceof DoStatement)) {
      Boolean then = !(all.get(0) instanceof IfStatement i) ? null : isBreak(i.getThenStatement(), label) ? Boolean.TRUE : i.getElseStatement() != null && isBreak(i.getElseStatement(), label) ? Boolean.FALSE : null;
      if (then != null) {
        IfStatement first = (IfStatement) all.get(0); Statement other = then ? first.getElseStatement() : first.getThenStatement(); if (breaks(body, label) != 1 || !endless && isLogical(test) && isLogical(first.getExpression()) || then && isTwice(other, all)) return; Report.Problem p = start("ConditionalBreakInInfiniteLoop", n, "The loop ends at the 'break' of its first 'if': its condition can say so"); if (!endless && !r.on("ConditionalBreakInInfiniteLoop.allowConditionFusion")) p.offered(); if (isTaken(first.getExpression(), n) || meets(other, all)) return;
        String asked = then ? c.not(first.getExpression()) : r.text(first.getExpression()); if (!endless) asked = side(test) + " && " + ((then ? FlowCode.opposed(first.getExpression()) : FlowCode.rank(first.getExpression())) > FlowCode.AND ? "(" + asked + ")" : asked); int start = n.getStartPosition(), from = first.getStartPosition(), to = c.tail(first);
        String inside = other == null ? "" : inner(other), before = c.ahead(start, from, to, first.getExpression().getStartPosition(), Code.end(first.getExpression()), other == null ? 0 : other.getStartPosition(), other == null ? 0 : Code.end(other)) + c.ahead(start, start, body.getStartPosition());
        if (inside.isEmpty()) while (Character.isWhitespace(r.text.charAt(to))) to++; String rest = r.text(body.getStartPosition(), from) + inside + r.text(to, Code.end(body));
        p.fix("Move condition to loop", n, before + "while (" + asked + ") " + (rest.matches("\\{\\s*}") ? "{" + r.line(start) + "}" : rest)); return;
      }
    }
    later(n, body, all, test, endless, label);
  }
  private String side(Expression e) { return FlowCode.rank(e) > FlowCode.AND ? "(" + r.text(e) + ")" : r.text(e); }
  private static boolean isLogical(Expression e) { return FlowCode.is(Code.bare(e), InfixExpression.Operator.CONDITIONAL_AND) || FlowCode.is(Code.bare(e), InfixExpression.Operator.CONDITIONAL_OR); }
  /** Whether a block has a variable with the name of one in the statements behind the first. */
  private static boolean isTwice(Statement s, List<Statement> all) { if (!(s instanceof Block)) return false; Set<String> own = names(s, 1), others = new HashSet<>(); for (Statement one : all.subList(1, all.size())) others.addAll(names(one, 99)); own.retainAll(others); return !own.isEmpty(); }
  /** The variables of a statement: the first of each declaration, and of those of a "for" so many. */
  private static Set<String> names(Statement s, int most) {
    Set<String> all = new HashSet<>(); s.accept(new ASTVisitor() { private boolean add(List<?> made) { for (Object one : made) all.add(((VariableDeclaration) one).getName().getIdentifier()); return true; } @Override public boolean visit(VariableDeclarationStatement n) { return add(n.fragments().subList(0, 1)); } @Override public boolean visit(VariableDeclarationExpression n) { return add(n.fragments().subList(0, Math.min(most, n.fragments().size()))); } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } }); return all;
  }
  /** Whether what a block declares would be seen by the statements behind it, when the block opens. */
  private static boolean meets(Statement s, List<Statement> all) {
    if (!(s instanceof Block b)) return false; Set<String> own = new HashSet<>(); for (Object one : b.statements()) if (one instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) own.add(((VariableDeclaration) f).getName().getIdentifier()); else if (one instanceof TypeDeclarationStatement d) own.add(d.getDeclaration().getName().getIdentifier()); if (own.isEmpty()) return false;
    boolean[] found = { false }; for (Statement one : all.subList(1, all.size())) one.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= own.contains(n.getIdentifier()); return false; } }); return found[0];
  }
  private String inner(Statement s) { return s instanceof Block b ? r.text(b.getStartPosition() + 1, Code.end(b) - 1).strip() : r.text(s); }
  /** do { … } while (!a): the 'if' stands at the end. */
  private void later(Statement n, Statement body, List<Statement> all, Expression test, boolean endless, String label) {
    if (r.on("ConditionalBreakInInfiniteLoop.noConversionToDoWhile") || !endless && !(n instanceof DoStatement) || !(all.get(all.size() - 1) instanceof IfStatement i) || all.size() < 2 || i.getElseStatement() != null || !isBreak(i.getThenStatement(), label) || breaks(body, label) != 1 || goesOn(body, label) || !endless && isLogical(test) && isLogical(i.getExpression())) return;
    boolean[] own = { false }; i.getExpression().accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { IVariableBinding v = Code.variable(s); ASTNode made = v == null || v.isField() ? null : ((CompilationUnit) s.getRoot()).findDeclaringNode(v); own[0] |= made != null && made.getStartPosition() >= body.getStartPosition(); return false; } }); if (own[0]) return;
    Report.Problem p = start("ConditionalBreakInInfiniteLoop", n, "The loop ends at the 'break' of its last 'if': a condition behind 'do' can say so"); if (!endless && !r.on("ConditionalBreakInInfiniteLoop.allowConditionFusion")) p.offered(); String asked = c.not(i.getExpression()), name = "Move condition to loop"; int from = i.getStartPosition(), to = c.tail(i), start = n.getStartPosition();
    if (!endless) asked = (FlowCode.opposed(i.getExpression()) > FlowCode.AND ? "(" + asked + ")" : asked) + " && " + side(test); int cut = r.text.lastIndexOf('\n', from - 1); if (cut < 0 || !r.text(cut, from).isBlank()) cut = from; String before = c.ahead(start, from, to, i.getExpression().getStartPosition(), Code.end(i.getExpression())) + (n instanceof DoStatement ? "" : c.ahead(start, start, body.getStartPosition()));
    p.fix(name, n, before + "do " + r.text(body.getStartPosition(), cut) + r.text(to, Code.end(body)) + " while (" + asked + ");");
  }
  /** A variable of "x instanceof T t" in the condition is known behind the loop too. There it would meet another with its name. */
  private static boolean isTaken(Expression e, Statement loop) {
    java.util.Set<String> made = new java.util.HashSet<>(); e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.isDeclaration()) made.add(n.getIdentifier()); return false; } }); if (made.isEmpty()) return false; boolean[] found = { false };
    Code.around(loop, BodyDeclaration.class).accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.isDeclaration() && n.getStartPosition() > Code.end(loop) && made.contains(n.getIdentifier()); return false; } }); return found[0];
  }
  /** A variable of "x instanceof T t" in the condition gets a value each time. */
  private static boolean names(Expression e, boolean when) {
    e = Code.bare(e); if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return names(p.getOperand(), !when); if (e instanceof PatternInstanceofExpression) return when;
    if (e instanceof InfixExpression i && FlowCode.is(i, when ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) for (Expression one : FlowCode.operands(i)) if (names(one, when)) return true; return false;
  }
  private static boolean isBreak(Statement s, String label) { return Common.only(s) instanceof BreakStatement b && (b.getLabel() == null || b.getLabel().getIdentifier().equals(label)); }
  /** A statement alone, or the one of a block. */
  /** How often a loop is left by "break". */
  private static int breaks(Statement body, String label) {
    int[] count = { 0 }; body.accept(new Jumps() {
      @Override public boolean visit(BreakStatement n) { if (n.getLabel() == null ? deep == 0 : n.getLabel().getIdentifier().equals(label)) count[0]++; return false; }
      @Override boolean isTarget(ASTNode n) { return Code.isLoop(n) || n instanceof SwitchStatement; }
    }); return count[0];
  }
  private static boolean goesOn(Statement body, String label) {
    boolean[] found = { false }; body.accept(new Jumps() { @Override public boolean visit(ContinueStatement n) { found[0] |= n.getLabel() == null ? deep == 0 : n.getLabel().getIdentifier().equals(label); return false; } @Override boolean isTarget(ASTNode n) { return Code.isLoop(n); } }); return found[0];
  }
  /** Counts the loops between a jump and the body it stands in. */
  private abstract static class Jumps extends ASTVisitor {
    int deep; abstract boolean isTarget(ASTNode n);
    @Override public void preVisit(ASTNode n) { if (isTarget(n)) deep++; } @Override public void postVisit(ASTNode n) { if (isTarget(n)) deep--; }
    @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
  }

  // ---- while and do ----

  private void turn(WhileStatement n) {
    Statement body = n.getBody(); List<Statement> twice = repeated(n, body); boolean known = !twice.isEmpty(), always = Boolean.TRUE.equals(Code.truth(n.getExpression())), used = known && isNamed(n, twice);
    Report.Problem p = start("WhileCanBeDoWhile", n, known ? "The statements before the loop are its body: a 'do while' needs them once" : "The 'while' can be a 'do while'"); if (!known || leads(body)) p.offered(); int start = n.getStartPosition(), end = c.tail(n);
    // A variable of the condition would be missing in the body, or be there twice.
    if (names(n.getExpression(), true) || FlowCode.isNeeded(n.getExpression())) return;
    String made = "do " + r.text(body) + (body instanceof Block ? " " : r.line(start)) + "while (" + r.text(n.getExpression()) + ");", before = c.ahead(start, start, end, body.getStartPosition(), Code.end(body), n.getExpression().getStartPosition(), Code.end(n.getExpression())), name = "Replace 'while' with 'do while'"; ASTNode old = n;
    boolean alone = !always && (!known || used); if (alone && n.getParent() instanceof LabeledStatement l && goesOn(body, l.getLabel().getIdentifier())) { old = l; made = r.text(l.getLabel()) + ": " + made; }
    if (alone) made = "if (" + r.text(n.getExpression()) + ") {" + r.line(start) + c.step(start) + made.replace(r.line(start), r.line(start) + c.step(start)) + r.line(start) + "}"; if (known && !used) { int from = twice.get(0).getStartPosition(); p.fix(name, from, end, c.ahead(start, c.tail(twice.get(twice.size() - 1)), start) + before + made); } else p.fix(name, old.getStartPosition(), end, before + kept(n, made));
  }
  /** The statements before a loop that are the same as its body. */
  private static List<Statement> repeated(Statement n, Statement body) {
    Statement last = Code.before(n); List<Statement> own = Code.list(body), all = Code.siblings(n); if (last == null || own.isEmpty()) return List.of(); if (last instanceof Block) return FlowSame.is(last, body) ? List.of(last) : List.of(); int at = all.indexOf(n); if (at < own.size()) return List.of();
    List<Statement> before = all.subList(at - own.size(), at); return FlowSame.is(before, own) ? before : List.of();
  }
  /** Whether variables of statements are used behind them. */
  private static boolean isNamed(Statement n, List<Statement> all) {
    for (Statement s : all) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) if (Code.uses(n.getParent(), ((VariableDeclaration) f).resolveBinding()).stream().anyMatch(use -> use.getStartPosition() > Code.end(all.get(all.size() - 1)))) return true; return false;
  }
  private boolean leads(Statement body) { return body instanceof Block b && !b.statements().isEmpty() && !c.ahead(0, b.getStartPosition(), ((ASTNode) b.statements().get(0)).getStartPosition()).isEmpty(); }

  // ---- for (…) if (a) found = true; ----

  private void last(Statement n, Statement body) {
    IfStatement i = null; for (Statement s : Code.list(body)) if (s instanceof IfStatement one) { if (i != null) return; i = one; } if (i == null || i.getElseStatement() != null) return;
    // The variables that belong to the loop: those declared in it and those that its condition counts with.
    Set<IVariableBinding> own = new HashSet<>(); n.accept(new ASTVisitor() { @Override public void preVisit(ASTNode one) { if (one instanceof VariableDeclaration v && v.resolveBinding() != null) own.add(v.resolveBinding().getVariableDeclaration()); } });
    if (n instanceof ForStatement f) { if (!purity.isPure(f.getExpression())) return; for (Object one : f.updaters()) if (!purity.isPure((ASTNode) one, own::contains)) return; }
    else if (!(n instanceof EnhancedForStatement)) { Expression test = condition(n); if (!purity.isPure(test)) return; test.accept(new ASTVisitor() { @Override public boolean visit(SimpleName one) { if (Code.variable(one) != null) own.add(Code.variable(one)); return false; } }); }
    for (Statement s : Code.list(body)) if (s != i && !(s instanceof EmptyStatement) && !((s instanceof VariableDeclarationStatement || s instanceof ExpressionStatement) && purity.isPure(s, own::contains))) return;
    if (!purity.isPure(i.getExpression(), own::contains) || FlowCode.binds(i.getExpression())) return; List<Statement> then = Code.list(i.getThenStatement()); boolean set = false;
    Set<IVariableBinding> later = new HashSet<>(); for (Statement s : then.reversed()) {
      if (s instanceof EmptyStatement) continue; if (!(Code.expression(s) instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || !purity.isPure(a.getRightHandSide()) || !purity.isPure(a.getLeftHandSide()) ) return; Expression to = Code.bare(a.getLeftHandSide()); boolean[] free = { true }; ASTVisitor reads = new ASTVisitor() { @Override public boolean visit(SimpleName one) { free[0] &= !later.contains(Code.variable(one)); return false; } };
      // A value made of what the block itself sets is another one the next time.
      Expression whole = to; while (whole instanceof ArrayAccess in) whole = Code.bare(in.getArray()); if (Code.variable(whole) != null) later.add(Code.variable(whole)); for (Expression in = to; in instanceof ArrayAccess cell; in = Code.bare(cell.getArray())) cell.getIndex().accept(reads); a.getRightHandSide().accept(reads);
      a.accept(new ASTVisitor() { @Override public boolean visit(SimpleName one) { free[0] &= !own.contains(Code.variable(one)); return false; } }); if (!free[0]) return; set = true;
    }
    if (!set) return; Report.Problem p = start("IfStatementMissingBreakInLoop", i, "Once this 'if' was true, the loop changes nothing more: it can end here");
    // Behind an endless loop a method needs no result, but behind one that ends it does.
    if (!(n instanceof EnhancedForStatement) && (condition(n) == null || Boolean.TRUE.equals(Code.truth(condition(n)))) && breaks(body, null) == 0 && !(Code.body(n) instanceof Initializer || Code.body(n) instanceof MethodDeclaration m && (m.isConstructor() || Code.isPrimitive(m.resolveBinding() == null ? null : m.resolveBinding().getReturnType(), "void")))) return;
    Statement s = i.getThenStatement(); int at = i.getStartPosition(); String deeper = r.line(at) + c.step(at); if (s instanceof Block b) p.fix("Add 'break'", c.tail((ASTNode) b.statements().get(b.statements().size() - 1)), Code.end(b) - 1, deeper + "break;" + r.line(at));
    else p.fix("Add 'break'", s.getStartPosition(), c.tail(s), "{" + deeper + r.text(s.getStartPosition(), c.tail(s)) + deeper + "break;" + r.line(at) + "}");
  }

  // ---- for (int i = a; i < b; i++) list.remove(a); ----

  /** A whole number that is a value and something added to it, as the code writes both. */
  private record Sum(String value, int rank, long more, Long known) {
    /** The text with so much added. */
    String plus(long by) { if (known != null) return by == 0 && value != null ? value : String.valueOf(known + by); long all = more + by; return all == 0 ? value : (rank > FlowCode.PLUS ? "(" + value + ")" : value) + (all > 0 ? " + " + all : " - " + -all); }
    /** The same as one side of a comparison. */
    String side(long by) { String text = plus(by); return rank > FlowCode.COMPARE && text.equals(value) ? "(" + text + ")" : text; }
  }
  private Sum sum(Expression e, String whole) {
    Long known = Code.whole(e); if (known != null) return new Sum(whole, FlowCode.rank(e), 0, known); Expression own = Code.bare(e);
    if (own instanceof InfixExpression i && FlowCode.operands(i).size() == 2 && (i.getOperator() == InfixExpression.Operator.PLUS || i.getOperator() == InfixExpression.Operator.MINUS) && Code.whole(i.getRightOperand()) != null) return new Sum(r.text(i.getLeftOperand()), FlowCode.rank(i.getLeftOperand()), i.getOperator() == InfixExpression.Operator.PLUS ? Code.whole(i.getRightOperand()) : -Code.whole(i.getRightOperand()), null);
    return new Sum(whole, FlowCode.rank(e), 0, null);
  }
  /** The end is greater than the start: written without a number that both have. */
  private static String greater(Sum end, long up, Sum start, long down) {
    if (end.known() != null || start.known() != null) { long k = end.known() == null ? end.more() + up : 0; return k == 1 ? end.side(up - 1) + " >= " + start.side(down) : end.side(up) + " > " + start.side(down); } long k = end.more() + up, m = start.more() + down;
    if (k == 1) return end.side(up - 1) + " >= " + start.side(down); if (m == -1) return end.side(up) + " >= " + start.side(down + 1); long less = k != 0 && m != 0 ? Math.min(k, m) : 0; return end.side(up - less) + " > " + start.side(down - less);
  }
  private void remove(Statement n, Statement body) {
    if (!(Common.only(body) instanceof ExpressionStatement s) || !(s.getExpression() instanceof MethodInvocation call) || call.getExpression() == null || call.arguments().size() != 1 || !Code.calls(call, "java.util.List", "remove") || !Code.isPrimitive(call.resolveMethodBinding().getParameterTypes()[0], "int")) return;
    Expression list = call.getExpression(), at = (Expression) call.arguments().get(0); if (!(n instanceof ForStatement f)) { if (n instanceof WhileStatement w) shorten(w, list, at); return; }
    if (f.initializers().size() != 1 || f.updaters().size() != 1 || !(f.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || !(Code.bare(f.getExpression()) instanceof InfixExpression test) || FlowCode.operands(test).size() != 2) return;
    VariableDeclarationFragment v = (VariableDeclarationFragment) d.fragments().get(0); IVariableBinding i = v.resolveBinding(); if (i == null || v.getInitializer() == null || !Code.isPrimitive(i.getType(), "int") && !Code.isPrimitive(i.getType(), "long")) return; int step = step((Expression) f.updaters().get(0), i); boolean turned = Code.own(test.getRightOperand()) == i; if (step == 0 || !turned && Code.own(test.getLeftOperand()) != i) return;
    Expression bound = turned ? test.getLeftOperand() : test.getRightOperand(), begin = v.getInitializer(); String sign = test.getOperator().toString(); if (turned) sign = sign.replace('<', '~').replace('>', '<').replace('~', '>'); if (!Code.uses(bound, i).isEmpty()) return; boolean fixed = Code.uses(list, i).isEmpty() && !FlowCode.sets(begin) && !FlowCode.sets(bound);
    if (step > 0) {
      if (at instanceof ParenthesizedExpression || !Code.same(at, begin) || !sign.equals("<") && !sign.equals("<=") && !sign.equals("!=")) return; cut(n, list, sum(at, r.text(at)), 0, sum(bound, r.text(bound)), sign.equals("<=") ? 1 : 0, fixed && Code.uses(bound, Code.variable(list)).isEmpty());
    } else if (Code.own(at) == i && (sign.equals(">=") || sign.equals(">") || sign.equals("!="))) cut(n, list, sum(bound, r.text(bound)), sign.equals(">=") ? 0 : 1, sum(begin, r.text(begin)), 1, fixed);
  }
  /** 1 for "i++", -1 for "i--", 0 for everything else. */
  private static int step(Expression e, IVariableBinding i) {
    if (e instanceof PostfixExpression p) return Code.own(p.getOperand()) != i ? 0 : p.getOperator() == PostfixExpression.Operator.INCREMENT ? 1 : -1; if (e instanceof PrefixExpression p) return Code.own(p.getOperand()) != i ? 0 : p.getOperator() == PrefixExpression.Operator.INCREMENT ? 1 : p.getOperator() == PrefixExpression.Operator.DECREMENT ? -1 : 0;
    if (!(e instanceof Assignment a) || Code.own(a.getLeftHandSide()) != i) return 0; Expression by = Code.bare(a.getRightHandSide()); if (a.getOperator() != Assignment.Operator.ASSIGN) return !Code.isWholeValue(by, 1) ? 0 : a.getOperator() == Assignment.Operator.PLUS_ASSIGN ? 1 : a.getOperator() == Assignment.Operator.MINUS_ASSIGN ? -1 : 0;
    if (!(by instanceof InfixExpression x) || x.hasExtendedOperands()) return 0; if (x.getOperator() == InfixExpression.Operator.PLUS && Code.isWholeValue(x.getLeftOperand(), 1) && Code.own(x.getRightOperand()) == i) return 1;
    return Code.own(x.getLeftOperand()) != i || !Code.isWholeValue(x.getRightOperand(), 1) ? 0 : x.getOperator() == InfixExpression.Operator.PLUS ? 1 : x.getOperator() == InfixExpression.Operator.MINUS ? -1 : 0;
  }
  /** while (list.size() > a) list.remove(list.size() - 1) */
  private void shorten(WhileStatement n, Expression list, Expression at) {
    if (!(Code.bare(n.getExpression()) instanceof InfixExpression test) || FlowCode.operands(test).size() != 2 || !(Code.bare(at) instanceof InfixExpression last) || last.getOperator() != InfixExpression.Operator.MINUS || !isSize(last.getLeftOperand(), list) || !Code.isWholeValue(last.getRightOperand(), 1)) return; boolean turned = isSize(test.getRightOperand(), list);
    if (!turned && !isSize(test.getLeftOperand(), list)) return; Expression bound = turned ? test.getLeftOperand() : test.getRightOperand(); String sign = test.getOperator().toString(); if (!sign.equals(turned ? "<" : ">") && !sign.equals(turned ? "<=" : ">=")) return;
    cut(n, list, sum(bound, r.text(bound)), sign.length() > 1 ? -1 : 0, new Sum(r.text(list) + ".size()", 0, 0, null), 0, true);
  }
  private static boolean isSize(Expression e, Expression list) { return Code.calls(e, "java.util.List", "size") && Code.same(Code.receiver(e), list); }
  /** sure: the loop really removes this range. Where the end moves with the size of the list, it removes only half. */
  private void cut(Statement n, Expression list, Sum start, long down, Sum end, long up, boolean sure) {
    Report.Problem p = start("ListRemoveInLoop", n, "The loop removes a range of the list one by one: 'subList().clear()' does it at once"); if (n instanceof WhileStatement) p.offered(); if (!sure) return;
    String range = r.text(list) + ".subList(" + start.plus(down) + ", " + end.plus(up) + ").clear();", before = c.ahead(n.getStartPosition(), n.getStartPosition(), c.tail(n)); boolean certain = start.known() != null && end.known() != null && end.known() + up > start.known() + down;
    p.fix("Replace with 'List.subList().clear()'", n.getStartPosition(), c.tail(n), before + (certain ? range : kept(n, "if (" + greater(end, up, start, down) + ") {" + r.line(n.getStartPosition()) + c.step(n.getStartPosition()) + range + r.line(n.getStartPosition()) + "}")));
  }

  // ---- A variable of one branch, used in another ----

  void branches(List<?> all) {
    if (!r.on("SwitchStatementWithConfusingDeclaration")) return; int group = 0, number = 0; List<int[]> groups = new ArrayList<>(); boolean label = false;
    for (Object item : all) { if (item instanceof SwitchCase k) { if (k.isSwitchLabeledRule()) return; if (!label) group++; label = true; } else label = false; groups.add(new int[] { ((ASTNode) item).getStartPosition(), group }); }
    for (Object item : all) {
      int own = groups.get(number++)[1]; if (!(item instanceof VariableDeclarationStatement d)) continue; for (Object one : d.fragments()) { VariableDeclarationFragment v = (VariableDeclarationFragment) one; if (Code.uses(d.getParent(), v.resolveBinding()).stream().anyMatch(use -> { int in = 0; for (int[] g : groups) if (g[0] <= use.getStartPosition()) in = g[1]; return in != own; }))
        r.add("SwitchStatementWithConfusingDeclaration", v.getName(), "The variable '" + v.getName() + "' belongs to this branch, but another branch of the 'switch' uses it"); }
    }
  }
}
