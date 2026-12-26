import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** if and else: branches that only give true or false, conditions that were asked before, branches that say the same. */
final class StatementIfs {
  private final Report r; private final StatementText t; private final StatementEffects effects, asking; private final Set<ASTNode> marked = new HashSet<>();
  StatementIfs(StatementText text, StatementEffects effects, StatementEffects asking) { r = text.r; t = text; this.effects = effects; this.asking = asking; }

  void look(IfStatement n) {
    if (r.on("TrivialIf") && !(isChained(n) && r.on("TrivialIf.ignoreChainedIf"))) trivial(n);
    if (r.on("DuplicateCondition")) asked(n);
    if (r.on("IfStatementWithIdenticalBranches")) alike(n);
  }
  static boolean isChained(IfStatement n) { return n.getParent() instanceof IfStatement up && up.getElseStatement() == n; }

  // ---- if (a) return true; else return false;
  private void trivial(IfStatement n) {
    Statement yes = StatementText.single(n.getThenStatement()), no = n.getElseStatement() == null ? null : StatementText.single(n.getElseStatement()); if (yes == null) return;
    if (n.getElseStatement() == null && yes instanceof AssertStatement a) { if (!r.on("TrivialIf.ignoreAssertStatements")) asserted(n, a); return; }
    Statement next = n.getElseStatement() == null ? StatementText.next(n) : null; if (next instanceof ReturnStatement || next instanceof YieldStatement) no = next; Pair two = no == null ? null : pair(yes, no); if (two == null) { if (n.getElseStatement() == null) before(n, yes); return; }
    if (isTurned(two.one, two.other)) { if (Common.isTruth(two.type)) simplified(n, yes, r.text(yes.getStartPosition(), two.one.getStartPosition()) + asked(two.one, n) + r.text(Code.end(two.one), Code.end(yes)), next); return; }
    Boolean equal = equal(n.getExpression(), two.one, two.other); if (equal != null) { if (equal && next != null) needless(n); else simplified(n, equal ? no : yes, t.text(equal ? no : yes), next); }
  }
  /** The only difference between two statements, and the type its place asks for. */
  private record Pair(Expression one, Expression other, ITypeBinding type) {}
  private static Pair pair(Statement a, Statement b) {
    if (a instanceof ReturnStatement x && b instanceof ReturnStatement y) return x.getExpression() == null || y.getExpression() == null ? null : new Pair(x.getExpression(), y.getExpression(), result(x));
    if (a instanceof YieldStatement x && b instanceof YieldStatement y) return new Pair(x.getExpression(), y.getExpression(), Code.type(x.getExpression()));
    Expression e = Code.expression(a), f = Code.expression(b);
    if (e instanceof Assignment x && f instanceof Assignment y) return x.getOperator() == y.getOperator() && StatementText.alike(x.getLeftHandSide(), y.getLeftHandSide()) ? new Pair(x.getRightHandSide(), y.getRightHandSide(), Code.type(x.getLeftHandSide())) : null;
    if (!(e instanceof MethodInvocation x) || !(f instanceof MethodInvocation y) || x.arguments().size() != y.arguments().size() || x.resolveMethodBinding() == null || y.resolveMethodBinding() == null || !x.resolveMethodBinding().getMethodDeclaration().isEqualTo(y.resolveMethodBinding().getMethodDeclaration())) return null;
    Pair found = null; IMethodBinding m = x.resolveMethodBinding().getMethodDeclaration(); ITypeBinding[] types = m.getParameterTypes(); int last = types.length - 1; if (m.isVarargs() ? x.arguments().size() <= last : x.arguments().size() != types.length) return null;
    for (int i = 0; i < x.arguments().size(); i++) { Expression one = (Expression) x.arguments().get(i), other = (Expression) y.arguments().get(i); if (StatementText.alike(one, other)) continue; if (found != null) return null; ITypeBinding type = m.isVarargs() && i >= last ? types[last].getComponentType() : types[i]; found = new Pair(one, other, type.isTypeVariable() ? null : type); }
    if (found != null && Modifier.isStatic(m.getModifiers())) return found; boolean own = isOwn(x.getExpression()), others = isOwn(y.getExpression()); return found != null && (own ? others : !others && StatementText.alike(x.getExpression(), y.getExpression())) ? found : null;
  }
  private static boolean isOwn(Expression e) { return e == null || Code.bare(e) instanceof ThisExpression; }
  private static boolean isTurned(Expression a, Expression b) { Boolean x = a == null ? null : Code.truth(a), y = b == null ? null : Code.truth(b); return x != null && y != null && !x.equals(y); }
  /** Whether a condition says that two values are the same (true) or that they differ (false): then the value of the branch for different ones always fits. */
  private static Boolean equal(Expression test, Expression one, Expression other) {
    if (!(Code.bare(test) instanceof InfixExpression i) || i.hasExtendedOperands() || i.getOperator() != Operator.EQUALS && i.getOperator() != Operator.NOT_EQUALS) return null; Expression a = i.getLeftOperand(), b = i.getRightOperand(); if (isFloating(a) && isFloating(b)) return null;
    return isFixed(a) && isFixed(b) && (StatementText.alike(a, one) && StatementText.alike(b, other) || StatementText.alike(a, other) && StatementText.alike(b, one)) ? i.getOperator() == Operator.EQUALS : null;
  }
  private static boolean isFixed(Expression e) { e = Code.bare(e); return e instanceof NullLiteral || e.resolveConstantExpressionValue() != null || isNamed(e) && Common.named(e).resolveBinding() instanceof IVariableBinding v && (!v.isField() || Modifier.isFinal(v.getModifiers())); }
  private static boolean isNamed(Expression e) { return Common.named(e) != null && (StatementText.Alike.owner(e) == null || isNamed(StatementText.Alike.owner(e))); }
  /** 0.0 and -0.0 are equal, but not the same. */
  private static boolean isFloating(Expression e) { ITypeBinding t = Code.type(e); return Code.isPrimitive(t, "double") || Code.isPrimitive(t, "float") || Code.is(t, "java.lang.Double", "java.lang.Float"); }
  private void needless(IfStatement n) {
    Report.Problem p = r.add("TrivialIf", n.getStartPosition(), n.getStartPosition() + 2, "The 'if' changes nothing: the code behind it does the same"); t.leave(p, SIMPLIFY, n, t.saved(n.getStartPosition(), Code.end(n), t.indent(n)));
  }
  private static ITypeBinding result(ReturnStatement n) { ASTNode in = Code.body(n); IMethodBinding m = in instanceof MethodDeclaration d ? d.resolveBinding() : in instanceof LambdaExpression l && l.resolveTypeBinding() != null ? Code.single(l.resolveTypeBinding()) : null; return m == null ? null : m.getReturnType(); }
  private static final String SIMPLIFY = "Simplify 'if else'";
  private String asked(Expression value, IfStatement n) { return Code.truth(value) ? t.bare(n.getExpression()) : t.not(n.getExpression()); }
  /** The statement of one branch takes the place of the if, with the condition where "true" or "false" stood. */
  private void simplified(IfStatement n, Statement kept, String code, Statement next) {
    int to = t.behind(kept), whole = next == null ? t.behind(n) : Code.end(n); String in = t.indent(n), words = t.saved(n.getStartPosition(), n.getExpression().getStartPosition(), in) + t.saved(Code.end(n.getExpression()), whole, in, kept.getStartPosition(), to), after = r.text(Code.end(kept), to);
    Report.Problem p = r.add("TrivialIf", n.getStartPosition(), n.getStartPosition() + 2, "The 'if' can be replaced with '" + cut(code) + "'").fix(SIMPLIFY, n.getStartPosition(), whole, words + code + after); if (next == null) return;
    // Behind an if whose other branches leave as well, the last statement is no longer reached.
    boolean reached = false; for (ASTNode at = n; at != next.getParent(); at = at.getParent()) if (at.getParent() instanceof IfStatement up) reached |= up.getElseStatement() == null || StatementFlow.completes(up.getThenStatement() == at ? up.getElseStatement() : up.getThenStatement());
    if (!reached) t.remove(p, SIMPLIFY, next);
  }
  private static String cut(String code) { code = code.replaceAll("\\s+", " "); return code.length() > 80 ? code.substring(0, 77) + "…" : code; }
  /** if (a) assert b; */
  private void asserted(IfStatement n, AssertStatement a) {
    boolean never = Boolean.FALSE.equals(Code.truth(a.getExpression())); int rank = Intentions.rank(Operator.CONDITIONAL_OR); String code = never ? t.not(n.getExpression()) : t.not(n.getExpression(), rank) + " || " + t.in(a.getExpression(), rank), in = t.indent(n);
    r.add("TrivialIf", n.getStartPosition(), n.getStartPosition() + 2, "The 'if' can become a part of the condition of 'assert'").fix(SIMPLIFY, n.getStartPosition(), Code.end(n), t.saved(n.getStartPosition(), n.getExpression().getStartPosition(), in) + t.saved(Code.end(n.getExpression()), Code.end(n), in, a.getStartPosition(), t.behind(a)) + r.text(a.getStartPosition(), a.getExpression().getStartPosition()) + code + r.text(Code.end(a.getExpression()), Math.min(t.behind(a), Code.end(n))));
  }
  /** b = false; if (a) b = true; */
  private void before(IfStatement n, Statement yes) {
    if (!(Code.expression(yes) instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || !effects.isPure(a.getLeftHandSide())) return; Statement first = Code.before(n); Expression value = a.getRightHandSide(); String code;
    if (Code.expression(first) instanceof Assignment b && b.getOperator() == Assignment.Operator.ASSIGN && StatementText.alike(a.getLeftHandSide(), b.getLeftHandSide()) && equal(n.getExpression(), b.getRightHandSide(), value) instanceof Boolean equal) {
      if (equal) { needless(n); return; } code = t.text(yes); value = null;
    } else if (first instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && d.fragments().get(0) instanceof VariableDeclarationFragment f) {
      IVariableBinding v = f.resolveBinding(); value = f.getInitializer(); if (v != null && value != null && StatementText.is(v, Code.own(a.getLeftHandSide())) && Boolean.TRUE.equals(equal(n.getExpression(), value, a.getRightHandSide()))) { needless(n); return; }
      if (v == null || !Code.isPrimitive(v.getType(), "boolean") || !StatementText.is(v, Code.own(a.getLeftHandSide())) || !isTurned(a.getRightHandSide(), value) || !Code.uses(n.getExpression(), v).isEmpty()) return;
      code = r.text(d.getStartPosition(), value.getStartPosition()) + asked(a.getRightHandSide(), n) + r.text(Code.end(value), Code.end(d));
    } else {
      if (!(Code.expression(first) instanceof Assignment b) || b.getOperator() != Assignment.Operator.ASSIGN || !isTurned(b.getRightHandSide(), a.getRightHandSide()) || !Common.isTruth(Code.type(a.getLeftHandSide())) || !StatementText.alike(a.getLeftHandSide(), b.getLeftHandSide())) return;
      code = r.text(yes.getStartPosition(), value.getStartPosition()) + asked(value, n) + r.text(Code.end(value), Code.end(yes));
    }
    Report.Problem p = r.add("TrivialIf", n.getStartPosition(), n.getStartPosition() + 2, "The 'if' can be replaced with '" + cut(code) + "'"); String in = t.indent(n);
    // The condition may ask for the value that would go.
    if (value != null && Code.variable(a.getLeftHandSide()) instanceof IVariableBinding v && !Code.uses(n.getExpression(), v).isEmpty()) return;
    p.fix(SIMPLIFY, first.getStartPosition(), Code.end(n), t.saved(first.getStartPosition(), n.getExpression().getStartPosition(), in) + t.saved(Code.end(n.getExpression()), Code.end(n), in, yes.getStartPosition(), t.behind(yes)) + code + r.text(Code.end(yes), Math.min(t.behind(yes), Code.end(n))));
  }

  // ---- conditions that were asked before
  private void asked(IfStatement n) {
    if (isChained(n) || n.getParent() instanceof IfStatement || begins(n) || Code.before(n) instanceof IfStatement up && up.getElseStatement() == null && !StatementFlow.ends(up.getThenStatement())) return;
    List<Expression> all = new ArrayList<>(); for (Statement at = n; at instanceof IfStatement i; at = i.getElseStatement() != null ? i.getElseStatement() : !StatementFlow.ends(i.getThenStatement()) ? Code.after(i) : null) parts(i.getExpression(), Operator.CONDITIONAL_OR, all); twice(all);
    // An if at the beginning of another one: both conditions have to be true.
    all = new ArrayList<>(); for (Statement at = n; at instanceof IfStatement i; at = first(i.getThenStatement())) parts(i.getExpression(), Operator.CONDITIONAL_AND, all); twice(all);
  }
  private static Statement first(Statement s) { return !(s instanceof Block b) ? s : b.statements().isEmpty() ? null : (Statement) b.statements().get(0); }
  private static boolean begins(IfStatement n) { return n.getParent().getParent() instanceof IfStatement up && first(up.getThenStatement()) == n; }
  void asked(InfixExpression n) {
    Operator own = n.getOperator(); if (own != Operator.CONDITIONAL_AND && own != Operator.CONDITIONAL_OR || Code.above(n) instanceof InfixExpression up && up.getOperator() == own) return;
    List<Expression> all = new ArrayList<>(); parts(n, own, all); twice(all);
  }
  /** What a condition asks. The opposite of a question that was answered is known as well. */
  private static void parts(Expression e, Operator own, List<Expression> all) {
    e = Code.bare(e); if (e instanceof InfixExpression i && i.getOperator() == own) { for (Expression item : Common.operands(i)) parts(item, own, all); return; }
    while (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) e = Code.bare(p.getOperand()); all.add(e);
  }
  private void twice(List<Expression> all) {
    // What a question changes can change the answer to the ones before it.
    boolean any = r.on("DuplicateCondition.!ignoreSideEffectConditions"); int from = 0; if (!any) for (int i = 0; i < all.size(); i++) if (!asking.isPure(all.get(i))) { same(all.subList(from, i)); from = i + 1; } same(all.subList(from, all.size()));
  }
  private void same(List<Expression> all) {
    for (int i = 0; i < all.size(); i++) { boolean found = false; for (int j = 0; j < all.size() && !found; j++) found = i != j && StatementText.alike(all.get(i), all.get(j)); if (found && marked.add(all.get(i))) r.add("DuplicateCondition", all.get(i), "The condition '" + cut(t.text(all.get(i))) + "' is asked twice"); }
  }

  // ---- branches that say the same
  /** Compares two branches: a variable that a statement of the branch itself declares may have another name in the other. */
  private static final class Pairs extends StatementText.Alike {
    final Map<IVariableBinding, IVariableBinding> names = new HashMap<>();
    @Override boolean isSame(IBinding a, IBinding b) { if (a.isEqualTo(b)) return true; IVariableBinding other = a instanceof IVariableBinding v ? names.get(v.getVariableDeclaration()) : null; return other != null && b instanceof IVariableBinding w && other.isEqualTo(w.getVariableDeclaration()); }
    /** Declarations further inside are the same with the same type. Code that uses such a variable is not, because each branch has its own. */
    @Override boolean same(ASTNode a, ASTNode b) {
      if (a instanceof VariableDeclarationStatement v && b instanceof VariableDeclarationStatement w) return all(v.fragments(), w.fragments()); if (a instanceof VariableDeclarationExpression v && b instanceof VariableDeclarationExpression w) return all(v.fragments(), w.fragments());
      if (a instanceof SingleVariableDeclaration v && v.getType() instanceof UnionType && b instanceof SingleVariableDeclaration w) return same(v.getType(), w.getType()); return a instanceof VariableDeclaration v && b instanceof VariableDeclaration w && !(v.getParent() instanceof FieldDeclaration) ? isTyped(v, w) && same(v.getInitializer(), w.getInitializer()) : super.same(a, b);
    }
    /** Whether both statements declare one variable with a value of its own, which then counts as the same variable. */
    boolean declare(Statement a, Statement b) {
      VariableDeclarationFragment f = declared(a), g = declared(b); if (f == null || g == null || !isTyped(f, g) || !all(((VariableDeclarationStatement) a).modifiers(), ((VariableDeclarationStatement) b).modifiers())) return false;
      names.put(f.resolveBinding(), g.resolveBinding()); return true;
    }
    boolean begin(Statement a, Statement b) { return a instanceof VariableDeclarationStatement ? declared(a) != null && declared(b) != null && same(declared(a).getInitializer(), declared(b).getInitializer()) && declare(a, b) : same(a, b); }
    boolean all(List<Statement> a, List<Statement> b, boolean alone) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!(alone && a.size() == 1 ? same(a.get(i), b.get(i)) : begin(a.get(i), b.get(i)))) return false; return true; }
    boolean isRenamed() { return names.entrySet().stream().anyMatch(e -> !e.getKey().getName().equals(e.getValue().getName())); }
  }
  private static VariableDeclarationFragment declared(Statement s) { return s instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && d.fragments().get(0) instanceof VariableDeclarationFragment f && f.getInitializer() != null ? f : null; }
  private static boolean isSame(List<Statement> a, List<Statement> b) { return new Pairs().all(a, b, true); }
  /** The statements of a branch. An empty one only counts where it is the whole branch. */
  private static List<Statement> list(Statement s) { return s instanceof Block ? Code.list(s).stream().filter(one -> !(one instanceof EmptyStatement)).toList() : List.of(s); }
  private static boolean isJump(Statement s) { return s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof YieldStatement; }
  private static boolean isCall(Statement s) { return Code.expression(s) instanceof MethodInvocation; }
  /** Which method a statement calls on what. Two calls in front of the dot count as the same thing. */
  private static String called(Statement s) {
    Expression e = Code.expression(s); if (e instanceof SuperMethodInvocation up) return "super." + up.getName(); if (!(e instanceof MethodInvocation m)) return null; Expression on = Code.bare(m.getExpression()); IVariableBinding v = Code.variable(on);
    return (on == null ? "" : v != null ? v.getKey() : on instanceof Name n ? n.toString() : on.getClass().getSimpleName()) + "." + m.getName();
  }
  private static final String COLLAPSE = "Collapse 'if' statement", IDENTICAL = "IfStatementWithIdenticalBranches", CHANGES = " (may change semantics)";
  private void alike(IfStatement n) {
    Statement yes = n.getThenStatement(), no = n.getElseStatement(); List<Statement> a = list(yes); boolean chained = !(n.getParent() instanceof Block || n.getParent() instanceof SwitchStatement);
    if (no == null) { if (!a.isEmpty() && n.getParent() instanceof Block b && (b.getParent() instanceof MethodDeclaration || Code.isLoop(b.getParent()))) followed(n, a, b); return; }
    if ((no instanceof Block ? StatementText.single(no) : no) instanceof IfStatement i && i.getElseStatement() != null) { if (isSame(a, list(i.getThenStatement()))) { merged(n, i, false); return; } if (!(i.getElseStatement() instanceof IfStatement) && isSame(a, list(i.getElseStatement()))) { merged(n, i, true); return; } }
    // A row of calls often says the same with other values: that is left alone.
    List<Statement> b = list(no); if (a.isEmpty() || b.isEmpty() || a.size() > 2 && called(a.get(0)) != null && a.stream().allMatch(s -> called(a.get(0)).equals(called(s)))) return; if (isSame(a, b)) collapsed(n, a, chained); else if (!(no instanceof IfStatement)) common(n, a, b, chained);
  }
  /** if (a) x(); else x(); */
  private void collapsed(IfStatement n, List<Statement> a, boolean chained) {
    // What the condition does would no longer be done, or not at the same time as the rest.
    boolean pure = asking.isPure(n.getExpression()), moves = !pure && a.stream().anyMatch(s -> s instanceof VariableDeclarationStatement || !isJump(s) && asking.isPure(s)); String title = COLLAPSE + (moves ? CHANGES : ""), message = "Both branches of the 'if' do the same", in = t.indent(n);
    int from = n.getStartPosition(), to = Code.end(n); Report.Problem p = chained || moves ? r.add(IDENTICAL, from, t.behind(n), message).offered() : r.add(IDENTICAL, from, from + 2, message); Statement yes = n.getThenStatement();
    boolean open = n.getParent() instanceof Block, plain = open && a.stream().noneMatch(s -> StatementNames.isAgain(s, n)); String deeper = plain ? in : in + t.step(), first = pure ? "" : effect(n.getExpression(), deeper); if (first == null) return; String code = t.inside(yes, deeper), words = t.saved(Code.end(yes), to, deeper); if (!words.isEmpty()) code += t.end + deeper + words.stripTrailing();
    if (!first.isEmpty()) code = first + t.end + deeper + code; p.fix(title, from, to, plain || !open && !chained && a.size() == 1 && words.isEmpty() && first.isEmpty() && !(a.get(0) instanceof VariableDeclarationStatement) ? code : "{" + t.end + deeper + code + t.end + in + "}");
  }
  /** The statements that do what a condition does besides giving its answer, or null when that can't be told. */
  private String effect(Expression e, String in) {
    e = Code.bare(e); if (asking.isPure(e)) return ""; if (e instanceof MethodInvocation || e instanceof SuperMethodInvocation || e instanceof ClassInstanceCreation || e instanceof Assignment || e instanceof PostfixExpression) return t.text(e) + ";";
    if (e instanceof PrefixExpression p) return p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT ? t.text(e) + ";" : effect(p.getOperand(), in); if (!(e instanceof InfixExpression i)) return null; List<Expression> all = Common.operands(i); Operator own = i.getOperator();
    if (own == Operator.CONDITIONAL_AND || own == Operator.CONDITIONAL_OR) {
      while (asking.isPure(all.get(all.size() - 1))) all = all.subList(0, all.size() - 1); if (all.size() == 1) return effect(all.get(0), in); if (all.size() > 2) return null; String last = effect(all.get(1), in + t.step()); return last == null ? null : "if (" + (own == Operator.CONDITIONAL_AND ? t.bare(all.get(0)) : t.not(all.get(0))) + ") {" + t.end + in + t.step() + last + t.end + in + "}";
    }
    List<String> code = new ArrayList<>(); for (Expression item : all) { String one = effect(item, in); if (one == null) return null; if (!one.isEmpty()) code.add(one); } return String.join(t.end + in, code);
  }
  /** if (a) { x(); return; } x(); */
  private void followed(IfStatement n, List<Statement> a, Block in) {
    List<Statement> all = Code.list(in), rest = all.subList(all.indexOf(n) + 1, all.size()).stream().filter(s -> !(s instanceof EmptyStatement)).toList(); if (rest.size() == 1 && rest.get(0) instanceof Block b) rest = list(b); Statement last = a.get(a.size() - 1); boolean loop = Code.isLoop(in.getParent()); if (rest.isEmpty() || !(loop ? last instanceof ContinueStatement c && c.getLabel() == null : last instanceof ReturnStatement)) return;
    boolean open = loop || last instanceof ReturnStatement s && s.getExpression() == null; List<Statement> own = open && rest.size() == a.size() - 1 ? a.subList(0, a.size() - 1) : a; if (!loop && open && a.size() == 1 || !new Pairs().all(own, rest, true)) return;
    boolean pure = asking.isPure(n.getExpression()); String title = COLLAPSE + (pure ? "" : " and extract side effect"), start = t.indent(n), first = pure ? "" : effect(n.getExpression(), start); Report.Problem p = r.add(IDENTICAL, n.getStartPosition(), n.getStartPosition() + 2, "The branch of the 'if' does the same as the code behind it"); if (first == null) return;
    String code = (t.saved(n.getStartPosition(), Code.end(n), start, n.getExpression().getStartPosition(), pure ? n.getExpression().getStartPosition() : Code.end(n.getExpression())) + first).stripTrailing(); if (code.isEmpty()) t.remove(p, title, n); else p.fix(title, n, code);
  }
  /** The variables that the patterns in a condition declare: two of the same name can't stand in one. */
  private static List<String> patterns(Expression e) { List<String> names = new ArrayList<>(); e.accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { if (x instanceof VariableDeclaration v && !(v.getParent() instanceof LambdaExpression)) names.add(v.getName().getIdentifier()); } }); return names; }
  /** if (a) x(); else if (b) x(); else y(); – and the same where the last branch is the one that repeats the first. */
  private void merged(IfStatement n, IfStatement next, boolean turned) {
    if (Intentions.leans(n.getThenStatement(), n.getExpression()) || Intentions.leans(turned ? next.getElseStatement() : next.getThenStatement(), next.getExpression())) return; Statement no = n.getElseStatement(); int rank = Intentions.rank(Operator.CONDITIONAL_OR), yes = Code.end(n.getThenStatement()); Statement other = next.getThenStatement(), last = next.getElseStatement(), in = turned ? other : last; int behind = Code.end(other);
    for (Comment c : t.comments(behind, last.getStartPosition())) if (r.text(behind, c.getStartPosition()).isBlank()) behind = Code.end(c); while (Character.isWhitespace(r.text.charAt(behind))) behind++;
    String title = "Merge 'else if' statement" + (turned ? " inverting the second condition" : ""), line = t.indent(n), words = t.saved(yes, turned ? Code.end(no) : behind, line, in.getStartPosition(), Code.end(in), next.getExpression().getStartPosition(), Code.end(next.getExpression()));
    Report.Problem p = r.add("IfStatementWithIdenticalBranches", n.getStartPosition(), n.getStartPosition() + 2, "The 'if' and the " + (turned ? "last 'else'" : "next 'else if'") + " do the same");
    if (!r.on("IfStatementWithIdenticalBranches.myHighlightElseIf")) p.offered(); if (!java.util.Collections.disjoint(patterns(n.getExpression()), patterns(next.getExpression())) || !turned && no != next && !t.saved(Code.end(next), Code.end(no), line).isEmpty()) return;
    p.fix(title, n.getExpression(), t.in(n.getExpression(), rank + 1) + " || " + (turned ? t.not(next.getExpression(), rank) : t.in(next.getExpression(), rank + 1)));
    if (!turned && words.isEmpty()) p.fix(title, yes, Code.end(other), ""); else p.fix(title, yes, turned ? Code.end(no) : behind, (words.isEmpty() ? "" : t.end + line + words.stripTrailing()) + (n.getThenStatement() instanceof Block && words.isEmpty() ? " " : t.end + line) + (turned ? "else " + t.text(other) : "")); if (!turned && no != next) p.fix(title, Code.end(next), Code.end(no), "");
  }

  /** Code at the beginning and at the end of both branches. A variable that gets another value in each can be declared before the if. */
  private void common(IfStatement n, List<Statement> a, List<Statement> b, boolean chained) {
    Pairs pairs = new Pairs(); int head = 0, tail = 0, split = -1, most = Math.min(a.size(), b.size()); Set<IVariableBinding> own = new HashSet<>();
    for (; head < most; head++) {
      Statement one = a.get(head), other = b.get(head); if (isJump(one) || split >= 0 && (declared(one) == null || uses(declared(one).getInitializer(), own))) break; if (pairs.begin(one, other)) continue;
      if (!pairs.declare(one, other)) break; own.add(declared(one).resolveBinding()); if (split < 0) split = head;
    }
    while (tail < most - head && pairs.same(a.get(a.size() - 1 - tail), b.get(b.size() - 1 - tail))) tail++;
    if (split >= 0) while (head < most - tail && !(a.get(head) instanceof VariableDeclarationStatement) && !isJump(a.get(head)) && !uses(a.get(head), own) && pairs.same(a.get(head), b.get(head))) head++;
    List<Statement> first = a.subList(0, head), last = a.subList(a.size() - tail, a.size()); boolean plain = first.stream().allMatch(s -> s instanceof VariableDeclarationStatement); if (head + tail == 0 || split >= 0 && tail == 0 && plain) return;
    boolean variables = java.util.stream.Stream.concat(first.stream(), last.stream()).anyMatch(s -> s instanceof VariableDeclarationStatement), only = plain && last.stream().allMatch(s -> s instanceof VariableDeclarationStatement), call = tail == 1 && isCall(last.get(0));
    // What stands before the condition from now on may give it another answer.
    List<Statement> acts = first.stream().filter(s -> !(s instanceof VariableDeclarationStatement)).toList(); boolean moves = head > 0 && (!asking.isPure(n.getExpression()) || !patterns(n.getExpression()).isEmpty() || acts.stream().anyMatch(s -> !asking.isPure(s)) && !isKept(n.getExpression(), acts)), gone = split < 0 && head + tail == most && isEmptied(a.size() == most ? n.getThenStatement() : n.getElseStatement(), a.size() == most ? a : b);
    String what = gone ? "common part" : only ? "variables" : variables ? "common part with variables" : "common part", title = "Extract " + what + (gone ? " removing branch" : " from 'if'") + (moves ? CHANGES : "");
    boolean quiet = moves || chained || call && head == 0 && !r.on("IfStatementWithIdenticalBranches.myHighlightWhenLastStatementIsCall") || head > 0 && pairs.isRenamed(); String message = only ? "Both branches declare the same variables" : "Both branches of the 'if' " + (tail == 0 ? "begin" : head == 0 ? "end" : "begin and end") + " with the same code";
    Report.Problem p = quiet ? r.add("IfStatementWithIdenticalBranches", n.getStartPosition(), t.behind(n), message).offered() : r.add("IfStatementWithIdenticalBranches", n.getStartPosition(), n.getStartPosition() + 2, message); if (split >= 0 && !isMovable(n, first, own, split) || own.stream().anyMatch(v -> v.getType().isAnonymous())) return;
    if (!StatementText.isListed(n) || java.util.stream.Stream.concat(first.stream(), last.stream()).noneMatch(s -> StatementNames.isAgain(s, n))) p.fix(title, n, extracted(n, a, b, head, tail, pairs, own));
  }
  /** Whether a condition only asks variables of the method that these statements leave alone. */
  private static boolean isKept(Expression e, List<Statement> acts) {
    boolean[] kept = { true }; e.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName x) {
        if (x.resolveBinding() instanceof IMethodBinding) kept[0] = false; if (!(x.resolveBinding() instanceof IVariableBinding v)) return false;
        ASTNode at = v.isField() ? null : ((CompilationUnit) x.getRoot()).findDeclaringNode(v); kept[0] &= at instanceof VariableDeclarationFragment && !(at.getParent() instanceof LambdaExpression) && acts.stream().noneMatch(s -> Code.uses(s, v).stream().anyMatch(u -> isChanged(u))); return false;
      }
      @Override public boolean visit(ClassInstanceCreation x) { return kept[0] = false; }
    }); return kept[0];
  }
  private static boolean isChanged(Expression e) {
    ASTNode at = Code.outmost(e), up = at.getParent(); return up instanceof ArrayAccess a && a.getArray() == at ? isChanged(a) : up instanceof Assignment a ? a.getLeftHandSide() == at : up instanceof PostfixExpression || up instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT);
  }
  private static boolean uses(ASTNode n, Set<IVariableBinding> all) { return all.stream().anyMatch(v -> !Code.uses(n, v).isEmpty()); }
  /** Whether the variables can be declared before the condition: what the value of one changes must not matter to the condition or to a value that is only given afterwards. */
  private boolean isMovable(IfStatement n, List<Statement> first, Set<IVariableBinding> split, int from) {
    for (int i = 0; i < first.size(); i++) if (declared(first.get(i)) instanceof VariableDeclarationFragment f && !split.contains(f.resolveBinding()) && !asking.isPure(f.getInitializer()) && (from >= 0 && i > from || !isLocal(n.getExpression()))) return false; return true;
  }
  private static boolean isLocal(Expression e) {
    boolean[] own = { true }; e.accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { own[0] &= !(x instanceof MethodInvocation || x instanceof ArrayAccess || x instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && v.isField() && !Modifier.isFinal(v.getModifiers())); } }); return own[0];
  }
  /** What stays of a declaration when the variable is declared elsewhere: x = 1; */
  private void given(int from, VariableDeclarationFragment f, Type type, List<Report.Edit> edits) {
    edits.add(new Report.Edit(from, f.getName().getStartPosition(), "")); Expression value = f.getInitializer(); String dimensions = "[]".repeat(f.getExtraDimensions());
    if (value instanceof ArrayInitializer || !dimensions.isEmpty()) edits.add(new Report.Edit(Code.end(f.getName()), value.getStartPosition(), " = " + (value instanceof ArrayInitializer ? "new " + t.text(type) + dimensions + " " : "")));
  }
  /** Whether nothing is left of a branch without its statements: neither a comment nor an if without braces. */
  private boolean isEmptied(Statement branch, List<Statement> all) { return branch instanceof Block && t.saved(branch.getStartPosition(), Code.end(branch), "", all.get(0).getStartPosition(), t.behind(all.get(all.size() - 1))).isEmpty(); }
  private String extracted(IfStatement n, List<Statement> a, List<Statement> b, int head, int tail, Pairs pairs, Set<IVariableBinding> own) {
    boolean open = n.getParent() instanceof Block || n.getParent() instanceof SwitchStatement; String in = t.indent(n), deeper = open ? in : in + t.step(); List<Report.Edit> names = new ArrayList<>(), edits = new ArrayList<>(); Statement yes = n.getThenStatement(), no = n.getElseStatement(); StringBuilder before = new StringBuilder(), after = new StringBuilder(); boolean split = false;
    pairs.names.forEach((v, w) -> { String name = Code.isTaken(n, v.getName()) ? Intentions.free(n, v.getName()) : v.getName(); for (Map.Entry<Statement, IVariableBinding> side : Map.of(yes, v, no, w).entrySet()) if (!side.getValue().getName().equals(name)) side.getKey().accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { if (x.resolveBinding() instanceof IVariableBinding own && own.getVariableDeclaration().isEqualTo(side.getValue())) names.add(new Report.Edit(x.getStartPosition(), Code.end(x), name)); return false; } }); });
    for (int i = 0; i < head; i++) {
      Statement one = a.get(i), other = b.get(i); int from = one.getStartPosition(), to = t.behind(one); if (declared(one) == null || !own.contains(declared(one).resolveBinding())) { before.append(Intentions.moved(t.edited(from, to, names), t.indent(one), deeper)).append(t.end).append(deeper).append(t.saved(other.getStartPosition(), t.behind(other), deeper)); edits.add(t.without(from, to)); edits.add(t.without(other.getStartPosition(), t.behind(other))); continue; }
      split = true; VariableDeclarationFragment f = declared(one), g = declared(other); Type type = ((VariableDeclarationStatement) one).getType(); before.append(r.text(from, type.getStartPosition())).append(type.isVar() ? t.type(f.resolveBinding().getType(), n) : t.text(type)).append("[]".repeat(f.getExtraDimensions())).append(' ').append(t.edited(f.getName().getStartPosition(), Code.end(f.getName()), names)).append(";").append(t.end).append(deeper); given(from, f, type, edits); given(other.getStartPosition(), g, type, edits);
    }
    if (tail > 0) for (List<Statement> all : List.of(a, b)) {
      int from = all.get(all.size() - tail).getStartPosition(), to = t.behind(all.get(all.size() - 1)); edits.add(t.without(from, to));
      if (all == a) after.append(t.end).append(deeper).append(Intentions.moved(t.edited(from, to, names), t.indent(from), deeper)); else { String words = t.saved(from, to, deeper); if (!words.isEmpty()) after.append(t.end).append(deeper).append(words.stripTrailing()); }
    }
    edits.addAll(names); String code;
    if (!split && head + tail == a.size() && isEmptied(yes, a)) {
      List<Report.Edit> rest = edits.stream().filter(e -> e.start() >= no.getStartPosition()).toList(); code = r.text(n.getStartPosition(), n.getExpression().getStartPosition()) + t.not(n.getExpression()) + r.text(Code.end(n.getExpression()), yes.getStartPosition()) + t.edited(no.getStartPosition(), Code.end(no), rest);
    } else if (!split && head + tail == b.size() && (isEmptied(no, b) || !(no instanceof Block))) code = t.edited(n.getStartPosition(), Code.end(yes), edits.stream().filter(e -> e.start() < Code.end(yes)).toList());
    else if (!split && head + tail == a.size() && !(yes instanceof Block)) code = t.edited(n.getStartPosition(), yes.getStartPosition(), List.of()) + "{" + t.end + deeper + "}" + (t.lineStart(Code.end(yes)) == Code.end(yes) ? " " : "") + t.edited(Code.end(yes), Code.end(n), edits).stripLeading();
    else code = t.edited(n.getStartPosition(), Code.end(n), edits);
    code = before + Intentions.moved(code, in, deeper) + after; return open ? code : "{" + t.end + deeper + code + t.end + in + "}";
  }
}
