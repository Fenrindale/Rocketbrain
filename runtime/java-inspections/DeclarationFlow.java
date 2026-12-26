import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Follows the code of a constructor, initializer or method: where a field has surely got a value, and where it surely has none yet. */
final class DeclarationFlow {
  /** set: every way to here gives a value. free: no way to here gives one. */
  record State(boolean set, boolean free) { State and(State other) { return other == null ? this : new State(set && other.set, free && other.free); } }
  private static final State NOWHERE = new State(true, true), SET = new State(true, false);
  static final State FREE = new State(false, true);

  private final IVariableBinding v; private final boolean isOnce; private final Map<ASTNode, State> breaks = new HashMap<>(), again = new HashMap<>(); private State now, done;
  /** False after a value that comes too late, twice or not at all. */
  boolean right = true;
  /** isOnce: a second value is wrong too, and constant conditions count as the language says. Without it they count for loops only, all parts of an "and" or "or" run, and a class or lambda inside takes the field with it. */
  DeclarationFlow(IVariableBinding field, State start, boolean once) { v = field; now = start; isOnce = once; }

  /** The state behind the body of a method or initializer, or null when nothing gets there. */
  State run(Block body) { done = null; statement(body); State end = done == null ? now : now.and(done); now = end; return end; }
  State value(Expression e) { expression(e); return now; }

  private boolean isIt(Expression e) { return Code.own(e) != null && Code.own(e).isEqualTo(v); }
  private void set() { if (isOnce && !now.free) right = false; now = isNowhere(now) ? NOWHERE : SET; }
  private void read() { if (!now.set) right = false; }
  private void leave(Map<ASTNode, State> to, ASTNode target) { if (target != null) to.merge(target, now, State::and); now = NOWHERE; }
  private static boolean isNowhere(State s) { return s.set && s.free; }
  private static State join(State a, State b) { return a == null ? b : a.and(b); }
  private static boolean writes(ASTNode n, IVariableBinding v) { return n != null && Code.uses(n, v).stream().anyMatch(Code::isWritten); }

  private void statement(Statement s) {
    switch (s) {
      case null -> { }
      case Block b -> { for (Statement one : Code.list(b)) statement(one); }
      case ExpressionStatement e -> expression(e.getExpression());
      case VariableDeclarationStatement d -> { for (Object f : d.fragments()) expression(((VariableDeclarationFragment) f).getInitializer()); }
      case IfStatement i -> { State[] ways = condition(i.getExpression(), isOnce); now = ways[0]; statement(i.getThenStatement()); State then = now; now = ways[1]; statement(i.getElseStatement()); now = then.and(now); }
      case WhileStatement w -> loop(w, List.of(), w.getExpression(), w.getBody(), List.of());
      case ForStatement f -> { for (Object one : f.initializers()) expression((Expression) one); loop(f, f.initializers(), f.getExpression(), f.getBody(), f.updaters()); }
      case EnhancedForStatement f -> { expression(f.getExpression()); State before = now; statement(f.getBody()); again(f, before); now = join(breaks.remove(f), before); }
      case DoStatement d -> { State before = now; statement(d.getBody()); now = join(again.remove(d), now); State[] ways = condition(d.getExpression(), true); now = ways[0]; again(d, before); now = join(breaks.remove(d), ways[1]); }
      case LabeledStatement l -> { statement(l.getBody()); now = join(breaks.remove(l), now); }
      case SwitchStatement w -> { expression(w.getExpression()); cases(w, w.statements()); }
      case SynchronizedStatement y -> { expression(y.getExpression()); statement(y.getBody()); }
      case ReturnStatement r -> { expression(r.getExpression()); if (!isNowhere(now)) done = join(done, now); now = NOWHERE; }
      case ThrowStatement t -> { expression(t.getExpression()); now = NOWHERE; }
      case YieldStatement y -> { expression(y.getExpression()); leave(breaks, y.isImplicit() ? y.getParent() : Code.around(y, SwitchExpression.class)); }
      case BreakStatement b -> leave(breaks, target(b, b.getLabel(), true));
      case ContinueStatement c -> leave(again, target(c, c.getLabel(), false));
      case TypeDeclarationStatement t -> { if (!isOnce) inside(t); }
      case AssertStatement a -> { State before = now; State[] ways = condition(a.getExpression(), isOnce); now = ways[1]; expression(a.getMessage()); now = new State(before.set, before.free && ways[0].free); }
      case TryStatement t -> attempt(t);
      case ConstructorInvocation c -> { for (Object one : c.arguments()) expression((Expression) one); now = SET; }
      case SuperConstructorInvocation c -> { expression(c.getExpression()); for (Object one : c.arguments()) expression((Expression) one); }
      default -> { }
    }
  }
  private static ASTNode target(Statement from, SimpleName label, boolean isBreak) {
    for (ASTNode up = from.getParent(); up != null && !(up instanceof BodyDeclaration || up instanceof LambdaExpression); up = up.getParent()) {
      if (label == null ? Code.isLoop(up) || isBreak && up instanceof SwitchStatement : up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier())) return isBreak || label == null ? up : ((LabeledStatement) up).getBody();
    }
    return null;
  }
  /** The way back to the head of a loop: a value given inside would come again and again. */
  private void again(ASTNode loop, State before) { State end = join(again.remove(loop), now); if (isOnce && before.free && !end.free) right = false; }
  private void loop(Statement s, List<?> first, Expression test, Statement body, List<?> after) {
    State before = now; State[] ways = test == null ? new State[] { now, NOWHERE } : condition(test, true); now = ways[0]; statement(body); now = join(again.remove(s), now); for (Object one : after) expression((Expression) one); again(s, before); now = join(breaks.remove(s), ways[1]);
  }
  private void attempt(TryStatement t) {
    State before = now; for (Object one : t.resources()) if (one instanceof VariableDeclarationExpression d) for (Object f : d.fragments()) expression(((VariableDeclarationFragment) f).getInitializer()); statement(t.getBody()); State end = now, broken = new State(before.set, before.free && !writes(t.getBody(), v)); boolean isWritten = !broken.free;
    for (Object one : t.catchClauses()) { now = broken; statement(((CatchClause) one).getBody()); end = end.and(now); isWritten |= writes((ASTNode) one, v); }
    if (t.getFinally() == null) { now = end; return; } now = new State(before.set, before.free && !isWritten); statement(t.getFinally()); now = isNowhere(now) || isNowhere(end) ? NOWHERE : new State(end.set || now.set, end.free && now.free);
  }
  /** Both kinds of switch: an old label is reached from above too. */
  private void cases(ASTNode s, List<?> statements) {
    State head = now; boolean all = s instanceof SwitchExpression || isWhole((SwitchStatement) s), isArrow = false, isFirst = true; now = NOWHERE;
    for (Object one : statements) {
      if (one instanceof SwitchCase c) { if (isArrow && !isFirst) leave(breaks, s); isArrow = c.isSwitchLabeledRule(); all |= c.isDefault() || c.expressions().stream().anyMatch(e -> e instanceof CaseDefaultExpression); now = isFirst || isArrow ? head : now.and(head); isFirst = false; for (Object e : c.expressions()) if (e instanceof GuardedPattern g) { State[] ways = condition(g.getExpression(), isOnce); now = ways[0]; } }
      else statement((Statement) one);
    }
    if (s instanceof SwitchExpression && !isArrow) now = NOWHERE; now = join(breaks.remove(s), now); if (!all || statements.isEmpty()) now = now.and(head);
  }

  /** A switch over other values than numbers, texts and constants, or one with patterns, has a branch for each of them. */
  private static boolean isWhole(SwitchStatement s) {
    ITypeBinding t = s.getExpression().resolveTypeBinding(); if (t != null && !t.isPrimitive() && !t.isEnum() && !Code.isBox(t) && !Code.is(t, "java.lang.String")) return true;
    for (Object one : s.statements()) if (one instanceof SwitchCase c) for (Object e : c.expressions()) if (e instanceof Pattern || e instanceof NullLiteral) return true; return false;
  }

  /** The states where a condition is true and where it is false. isKnown: a constant leaves only one way. */
  private State[] condition(Expression e, boolean isKnown) {
    e = Code.bare(e); if (isKnown && e != null && e.resolveConstantExpressionValue() instanceof Boolean b) return b ? new State[] { now, NOWHERE } : new State[] { NOWHERE, now }; if (!isOnce) { expression(e); return new State[] { now, now }; }
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { State[] ways = condition(p.getOperand(), isKnown); return new State[] { ways[1], ways[0] }; }
    if (e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) {
      int on = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND ? 0 : 1; State[] ways = condition(i.getLeftOperand(), isKnown); List<Expression> more = new java.util.ArrayList<>(List.of(i.getRightOperand())); for (Object one : i.extendedOperands()) more.add((Expression) one);
      for (Expression one : more) { now = ways[on]; State[] next = condition(one, isKnown); State off = ways[1 - on].and(next[1 - on]); ways = on == 0 ? new State[] { next[0], off } : new State[] { off, next[1] }; } return ways;
    }
    expression(e); return new State[] { now, now };
  }
  private void expression(Expression e) {
    if (e == null) return; e.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding b && b.getVariableDeclaration().isEqualTo(v) && isIt(Code.reference(n))) read(); return false; }
      @Override public boolean visit(Assignment n) {
        if (!isIt(n.getLeftHandSide())) { if (!(Code.bare(n.getLeftHandSide()) instanceof Name)) n.getLeftHandSide().accept(this); n.getRightHandSide().accept(this); return false; }
        if (n.getOperator() != Assignment.Operator.ASSIGN) { read(); if (isOnce) right = false; } n.getRightHandSide().accept(this); set(); return false;
      }
      @Override public boolean visit(PostfixExpression n) { return change(n.getOperand()); }
      @Override public boolean visit(PrefixExpression n) { if (n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) return change(n.getOperand()); return true; }
      private boolean change(Expression operand) { if (!isIt(operand)) return true; read(); if (isOnce) right = false; return false; }
      @Override public boolean visit(InfixExpression n) { if (!isOnce || n.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && n.getOperator() != InfixExpression.Operator.CONDITIONAL_OR) return true; State[] ways = condition(n, isOnce); now = ways[0].and(ways[1]); return false; }
      @Override public boolean visit(ConditionalExpression n) { State[] ways = condition(n.getExpression(), isOnce); now = ways[0]; n.getThenExpression().accept(this); State then = now; now = ways[1]; n.getElseExpression().accept(this); now = then.and(now); return false; }
      @Override public boolean visit(SwitchExpression n) { expression(n.getExpression()); cases(n, n.statements()); return false; }
      // What runs later sees the value only when it is there already.
      @Override public boolean visit(LambdaExpression n) {
        State before = now, end = done; boolean isWritten = writes(n, v); if (!isOnce && Code.uses(n, v).isEmpty()) return false; if (isOnce ? isWritten : now.set && !now.free) right = false; if (!isOnce) now = FREE; if (n.getBody() instanceof Block b) statement(b); else ((Expression) n.getBody()).accept(this); now = !isWritten || isNowhere(before) ? before : isOnce ? now : SET; done = end; return false;
      }
      @Override public boolean visit(AnonymousClassDeclaration n) { if (!isOnce) inside(n); else if (writes(n, v)) right = false; return false; }
    });
  }
  /** A class inside takes the value the field has at its place. */
  private void inside(ASTNode type) { if (!Code.uses(type, v).isEmpty()) read(); }
}
