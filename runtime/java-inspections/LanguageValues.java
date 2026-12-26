import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Which constants of an enum an expression can have where it stands. It follows the code of the method from its start and keeps, at each step, the constants its variable can hold there. */
final class LanguageValues {
  private static final Set<String> NONE = Set.of();
  private record Two(Set<String> yes, Set<String> no) {}
  private final IVariableBinding own; private final Expression place; private final Set<String> every; private Set<String> found; private final Map<ASTNode, Set<String>> left = new HashMap<>(), again = new HashMap<>();
  private LanguageValues(IVariableBinding v, Expression at, Set<String> all) { own = v; place = at; every = all; }

  static Set<String> of(Expression e, Set<String> every) {
    Expression at = Common.uncast(e); if (at instanceof ConditionalExpression c) return join(of(c.getThenExpression(), every), of(c.getElseExpression(), every)); IVariableBinding v = Code.variable(at); if (v == null) return every; if (v.isEnumConstant()) return Set.of(v.getName());
    BodyDeclaration in = Code.around(at, BodyDeclaration.class); if (in == null || !isMine(at) || Code.uses(in, v).size() < 2 && !(((CompilationUnit) at.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment)) return every;
    LanguageValues all = new LanguageValues(v.getVariableDeclaration(), at, every); if (in instanceof MethodDeclaration m) all.run(m.getBody(), every); else if (in instanceof Initializer i) all.run(i.getBody(), every); else if (in instanceof FieldDeclaration f) for (Object one : f.fragments()) all.pass(((VariableDeclaration) one).getInitializer(), every);
    return all.found == null ? every : all.found;
  }
  private static boolean isMine(Expression e) { return e instanceof SimpleName || e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression; }
  private boolean is(Expression e) { Expression at = Common.uncast(e); return at != null && isMine(at) && own.isEqualTo(Code.variable(at)); }
  private static Set<String> join(Set<String> a, Set<String> b) { if (b == null || a.containsAll(b)) return a; if (b.containsAll(a)) return b; Set<String> all = new HashSet<>(a); all.addAll(b); return all; }
  private static Set<String> only(Set<String> in, Set<String> some, boolean yes) { Set<String> all = new HashSet<>(in); if (yes) all.retainAll(some); else all.removeAll(some); return all; }
  private void leave(Map<ASTNode, Set<String>> to, ASTNode target, Set<String> in) { if (target != null) to.put(target, join(in, to.get(target))); }

  private Set<String> run(ASTNode s, Set<String> in) {
    if (s == null || in.isEmpty()) return in;
    if (s instanceof Block b) { for (Object one : b.statements()) in = run((ASTNode) one, in); return in; }
    if (s instanceof ExpressionStatement e) return pass(e.getExpression(), in);
    if (s instanceof VariableDeclarationStatement d) { for (Object one : d.fragments()) in = pass((ASTNode) one, in); return in; }
    if (s instanceof IfStatement i) { Two said = when(i.getExpression(), in); return join(run(i.getThenStatement(), said.yes), run(i.getElseStatement(), said.no)); }
    if (s instanceof AssertStatement a) return when(a.getExpression(), in).yes;
    if (s instanceof ReturnStatement || s instanceof ThrowStatement) { parts(s, in); return NONE; }
    if (s instanceof YieldStatement y && Common.isArm(y)) return pass(y.getExpression(), in);
    if (s instanceof YieldStatement y) { leave(left, Code.around(y, SwitchExpression.class), pass(y.getExpression(), in)); return NONE; }
    if (s instanceof BreakStatement b) { leave(left, target(b, b.getLabel(), false), in); return NONE; }
    if (s instanceof ContinueStatement c) { leave(again, target(c, c.getLabel(), true), in); return NONE; }
    if (s instanceof LabeledStatement l) return join(run(l.getBody(), in), left.remove(l));
    if (s instanceof SwitchStatement w) return branches(w, w.getExpression(), w.statements(), in);
    if (s instanceof TryStatement t) return attempt(t, in);
    return Code.isLoop(s) ? loop(s, in) : s instanceof SynchronizedStatement y ? run(y.getBody(), pass(y.getExpression(), in)) : in;
  }
  private static ASTNode target(ASTNode from, SimpleName label, boolean loops) {
    for (ASTNode up = from.getParent(); up != null; up = up.getParent()) if (label == null ? Code.isLoop(up) || !loops && up instanceof SwitchStatement : up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier())) return !loops || label == null ? up : ((LabeledStatement) up).getBody(); return null;
  }
  private Set<String> loop(ASTNode s, Set<String> in) {
    if (s instanceof ForStatement f) for (Object one : f.initializers()) in = pass((ASTNode) one, in); if (s instanceof EnhancedForStatement f) in = pass(f.getExpression(), in);
    for (Set<String> start = in; ; ) {
      Two said = new Two(start, start); Set<String> next;
      if (s instanceof DoStatement d) { next = run(d.getBody(), start); said = when(d.getExpression(), join(next, again.remove(s))); next = said.yes; }
      else {
        if (s instanceof WhileStatement w) said = when(w.getExpression(), start); else if (s instanceof ForStatement f) said = f.getExpression() == null ? new Two(start, NONE) : when(f.getExpression(), start);
        next = run(s instanceof WhileStatement w ? w.getBody() : s instanceof ForStatement f ? f.getBody() : ((EnhancedForStatement) s).getBody(), s instanceof EnhancedForStatement f && own.isEqualTo(f.getParameter().resolveBinding()) ? every : said.yes); next = join(next, again.remove(s));
        if (s instanceof ForStatement f) for (Object one : f.updaters()) next = pass((ASTNode) one, next);
      }
      Set<String> out = join(said.no, left.remove(s)), all = join(start, next); if (all.equals(start)) return out; start = all;
    }
  }
  /** What a section for an exception starts with can be any value the "try" had on its way. */
  private Set<String> attempt(TryStatement t, Set<String> in) {
    Set<String> way = own.isField() || Code.uses(t.getBody(), own).stream().anyMatch(Code::isWritten) ? every : in, out = in; for (Object one : t.resources()) out = pass((ASTNode) one, out); out = run(t.getBody(), out);
    for (Object item : t.catchClauses()) out = join(out, run(((CatchClause) item).getBody(), way)); if (t.getFinally() == null) return out; run(t.getFinally(), join(way, out)); return run(t.getFinally(), out);
  }
  /** The branches of a switch, over the variable itself or over something else. */
  private Set<String> branches(ASTNode n, Expression on, List<?> all, Set<String> in) {
    in = pass(on, in); boolean mine = is(on), arrows = false, open = true; Set<String> named = new HashSet<>(), now = NONE, out = NONE; for (Object one : all) if (one instanceof SwitchCase c) named.addAll(LanguageSwitches.named(c));
    for (Object one : all) {
      if (one instanceof SwitchCase c) { boolean rest = LanguageSwitches.isDefault(c); open &= !rest; arrows = c.isSwitchLabeledRule(); now = join(now, !mine ? in : rest ? join(only(in, named, false), only(in, LanguageSwitches.named(c), true)) : only(in, LanguageSwitches.named(c), true)); }
      else { now = run((ASTNode) one, now); if (arrows) { out = join(out, now); now = NONE; } }
    }
    out = join(join(out, now), left.remove(n)); return open ? join(out, mine ? only(in, named, false) : in) : out;
  }

  /** The state behind an expression, or behind a part of a declaration. */
  private Set<String> pass(ASTNode e, Set<String> in) {
    if (e == null) return in; if (e == place) { found = found == null ? in : join(found, in); return in; }
    if (e instanceof VariableDeclarationFragment f) { Set<String> then = pass(f.getInitializer(), in); return !own.isEqualTo(f.resolveBinding()) ? then : f.getInitializer() == null ? every : value(f.getInitializer(), then); }
    if (e instanceof Assignment a) { Set<String> then = pass(a.getRightHandSide(), pass(a.getLeftHandSide(), in)); return is(a.getLeftHandSide()) ? value(a.getRightHandSide(), then) : own.isEqualTo(Code.variable(a.getLeftHandSide())) ? every : then; }
    if (e instanceof LambdaExpression l) { Set<String> then = own.isField() ? every : in; if (l.getBody() instanceof Block b) run(b, then); else pass(l.getBody(), then); return in; }
    if (e instanceof SwitchExpression w) return branches(w, w.getExpression(), w.statements(), in);
    if (e instanceof ConditionalExpression c) { Two said = when(c.getExpression(), in); return join(pass(c.getThenExpression(), said.yes), pass(c.getElseExpression(), said.no)); }
    if (e instanceof InfixExpression || e instanceof PrefixExpression) { Two said = when((Expression) e, in); return join(said.yes, said.no); }
    if (e instanceof AnonymousClassDeclaration || e instanceof Type || e instanceof Name) return in;
    Set<String> then = parts(e, in); return own.isField() && !Modifier.isFinal(own.getModifiers()) && (e instanceof MethodInvocation || e instanceof SuperMethodInvocation || e instanceof ClassInstanceCreation) ? every : then;
  }
  private Set<String> parts(ASTNode n, Set<String> in) {
    for (Object item : n.structuralPropertiesForType()) { Object part = n.getStructuralProperty((StructuralPropertyDescriptor) item); if (part instanceof ASTNode one) in = pass(one, in); else if (part instanceof List<?> many) for (Object one : many) in = pass((ASTNode) one, in); } return in;
  }
  private Set<String> value(Expression whole, Set<String> in) {
    Expression e = Common.uncast(whole); if (is(e)) return in; if (e instanceof Assignment a) return value(a.getRightHandSide(), in); IVariableBinding v = Code.variable(e); if (v != null && v.isEnumConstant()) return Set.of(v.getName());
    return e instanceof ConditionalExpression c ? join(value(c.getThenExpression(), in), value(c.getElseExpression(), in)) : every;
  }

  /** The states when a condition is true and when it is not. */
  private Two when(Expression whole, Set<String> in) {
    Expression e = Code.bare(whole); if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { Two said = when(p.getOperand(), in); return new Two(said.no, said.yes); }
    if (e.resolveConstantExpressionValue() instanceof Boolean sure) return sure ? new Two(in, NONE) : new Two(NONE, in);
    if (e instanceof InfixExpression x) {
      List<Expression> parts = Common.operands(x); boolean and = x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND;
      if (and || x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) { Set<String> on = in, off = NONE; for (Expression part : parts) { Two said = when(part, on); on = and ? said.yes : said.no; off = join(off, and ? said.no : said.yes); } return and ? new Two(on, off) : new Two(off, on); }
      for (Expression part : parts) in = pass(part, in); boolean same = x.getOperator() == InfixExpression.Operator.EQUALS; if (!same && x.getOperator() != InfixExpression.Operator.NOT_EQUALS || parts.size() != 2) return new Two(in, in);
      Two said = equal(parts.get(0), parts.get(1), in); return same ? said : new Two(said.no, said.yes);
    }
    if (e instanceof MethodInvocation m && m.getName().getIdentifier().equals("equals")) { in = pass(m, in); if (m.arguments().size() == 1 && m.getExpression() != null) return equal(m.getExpression(), (Expression) m.arguments().get(0), in); if (Code.calls(m, "java.util.Objects", "equals")) return equal((Expression) m.arguments().get(0), (Expression) m.arguments().get(1), in); return new Two(in, in); }
    // A condition that was kept in a variable, as long as nothing changed since.
    if (e instanceof SimpleName n && n.resolveBinding() instanceof IVariableBinding kept && !kept.isField() && kept.isEffectivelyFinal() && !own.isField() && own.isEffectivelyFinal() && ((CompilationUnit) e.getRoot()).findDeclaringNode(kept) instanceof VariableDeclarationFragment f && f.getInitializer() != null) return when(f.getInitializer(), in);
    in = e instanceof PrefixExpression ? parts(e, in) : pass(e, in); return new Two(in, in);
  }
  private Two equal(Expression a, Expression b, Set<String> in) {
    Expression other = is(a) ? b : is(b) ? a : null; IVariableBinding v = other == null ? null : Code.variable(Common.uncast(other)); return v == null || !v.isEnumConstant() ? new Two(in, in) : new Two(only(in, Set.of(v.getName()), true), only(in, Set.of(v.getName()), false));
  }
}
