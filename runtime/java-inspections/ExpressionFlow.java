import java.math.BigInteger;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** The numbers that a local variable, or a field of this object, can have at each place that names it, on all the ways that lead there. */
final class ExpressionFlow {
  // A loop that makes something new of the variable in every one of these rounds could make anything of it.
  private static final int ROUNDS = 3;
  private final CompilationUnit unit; private final ExpressionValues values; private final ExpressionPurity purity; private final Map<List<Object>, Map<SimpleName, ExpressionValues.Range>> all = new HashMap<>(); private final Set<SimpleName> dead = new HashSet<>();
  ExpressionFlow(CompilationUnit unit, ExpressionValues values, ExpressionPurity purity) { this.unit = unit; this.values = values; this.purity = purity; }

  /** Null when nothing is known, also while the variable is still being followed. */
  ExpressionValues.Range at(SimpleName use, IVariableBinding v) {
    ASTNode body = v.isField() ? Code.body(use) : null; if (v.isField() && (body == null || Modifier.isVolatile(v.getModifiers()))) return null;
    List<Object> key = body == null ? List.of(v) : List.of(v, body); Map<SimpleName, ExpressionValues.Range> known = all.get(key); if (known == null) { known = new HashMap<>(); all.put(key, known); new Way(v, known).run(Code.body(use)); } return known.get(use);
  }
  /** Whether no way leads to a place, as far as this variable tells. Only for a place that at() was asked for. */
  boolean isDead(SimpleName use) { return dead.contains(use); }
  /** Whether the fields of any object can have new values behind it: after a call, or where another thread had its turn. */
  boolean isTouching(ASTNode n) {
    return n instanceof MethodInvocation m ? !purity.isKeeping(m.resolveMethodBinding()) : n instanceof SuperMethodInvocation m ? !purity.isKeeping(m.resolveMethodBinding()) : n instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null && !purity.isKeeping(c.resolveConstructorBinding());
  }

  /** Whether a field still has what its class gave it when the body begins: in a constructor that doesn't call another one. */
  static boolean isFresh(MethodDeclaration m, IVariableBinding v) { return m.isConstructor() && !m.isCompactConstructor() && m.getBody() != null && !Modifier.isStatic(v.getModifiers()) && m.resolveBinding() != null && v.getDeclaringClass() != null && v.getDeclaringClass().isEqualTo(m.resolveBinding().getDeclaringClass()) && (m.getBody().statements().isEmpty() || !(m.getBody().statements().get(0) instanceof ConstructorInvocation)); }
  /** The fields and the blocks of the class around a constructor. */
  static List<ASTNode> blocks(MethodDeclaration m) { List<ASTNode> all = new ArrayList<>(); if (m.getParent() instanceof AbstractTypeDeclaration t) for (Object part : t.bodyDeclarations()) if (part instanceof FieldDeclaration || part instanceof Initializer) all.add((ASTNode) part); return all; }

  /** What a try block that fails leaves in the variable. */
  private static final class Failed { boolean can; ExpressionValues.Range now; }

  /** Goes through the statements behind a declaration. A range is null where no value comes: behind a return, or before the variable has one. */
  private final class Way {
    private final IVariableBinding v; private final Map<SimpleName, ExpressionValues.Range> known; private final ExpressionValues.Range limits; private final boolean isFixed;
    private final Map<ASTNode, ExpressionValues.Range> breaks = new HashMap<>(), nexts = new HashMap<>(); private final List<Failed> tries = new ArrayList<>();
    Way(IVariableBinding v, Map<SimpleName, ExpressionValues.Range> known) { this.v = v; this.known = known; limits = ExpressionValues.limits(v.getType()); isFixed = v.isEffectivelyFinal() || Modifier.isFinal(v.getModifiers()); }

    void run(ASTNode body) {
      if (v.isField()) { if (body instanceof MethodDeclaration m) go(m.getBody(), isFresh(m, v) ? begin(m, blocks(m)) : limits); else if (body instanceof Initializer || body instanceof FieldDeclaration) begin((BodyDeclaration) body, body.getParent() instanceof AbstractTypeDeclaration t ? t.bodyDeclarations() : List.of(body)); else if (body instanceof LambdaExpression l) { if (l.getBody() instanceof Block b) go(b, limits); else see((Expression) l.getBody(), limits); } return; }
      // The parameters of a short record constructor are written nowhere.
      ASTNode made = unit.findDeclaringNode(v), up = made != null ? made.getParent() : body instanceof MethodDeclaration m && m.isCompactConstructor() ? m : null;
      if (up instanceof MethodDeclaration m) go(m.getBody(), limits); else if (up instanceof VariableDeclarationExpression && up.getParent() instanceof ForStatement loop) go(loop, null);
      else if (up instanceof VariableDeclarationStatement s) { List<Statement> beside = Code.siblings(s); ExpressionValues.Range now = null; for (Statement next : beside.subList(Math.max(0, beside.indexOf(s)), beside.size())) now = next instanceof SwitchCase ? limits : go(next, now); }
    }
    /** The fields and the blocks beside them run from top to bottom. */
    private ExpressionValues.Range begin(BodyDeclaration last, List<?> parts) {
      if (Modifier.isFinal(v.getModifiers())) return limits; boolean isStatic = Modifier.isStatic(last.getModifiers());
      ExpressionValues.Range now = isStatic == Modifier.isStatic(v.getModifiers()) && unit.findDeclaringNode(v) instanceof VariableDeclarationFragment made && parts.contains(made.getParent()) ? ExpressionValues.Range.of(0, 0) : limits;
      for (Object part : parts) { if (part instanceof BodyDeclaration d && Modifier.isStatic(d.getModifiers()) == isStatic) if (d instanceof FieldDeclaration f) { for (Object one : f.fragments()) now = make((VariableDeclarationFragment) one, now); } else if (d instanceof Initializer i) now = go(i.getBody(), now); if (part == last) return now; } return now;
    }
    private boolean is(ASTNode n) {
      if (n instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression) n = f.getName(); boolean isStatic = Modifier.isStatic(v.getModifiers()); if (isStatic && n instanceof QualifiedName q) n = q.getName(); if (!(n instanceof SimpleName s) || !s.getIdentifier().equals(v.getName()) || !(s.resolveBinding() instanceof IVariableBinding b) || !b.getVariableDeclaration().isEqualTo(v)) return false;
      Expression whole = v.isField() ? Code.reference(s) : s; return whole == s || isStatic || whole instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression;
    }
    private ExpressionValues.Range join(ExpressionValues.Range a, ExpressionValues.Range b) { return a == null ? b : b == null ? a : a.with(b); }
    private void leave(Map<ASTNode, ExpressionValues.Range> to, ASTNode target, ExpressionValues.Range now) { fail(now); if (now != null && target != null) to.merge(target, now, ExpressionValues.Range::with); }
    private void fail(ExpressionValues.Range now) { for (Failed f : tries) { f.can = true; f.now = join(f.now, now); } }
    private ExpressionValues.Range when(Expression condition, boolean value, ExpressionValues.Range now) {
      if (now == null || condition == null) return value ? now : null; if (condition.resolveConstantExpressionValue() instanceof Boolean always) return always == value ? now : null; return values.limited(condition, value, now, e -> is(Code.bare(e)), v);
    }

    private ExpressionValues.Range go(Statement s, ExpressionValues.Range now) {
      switch (s) {
        case null -> { return now; }
        case Block b -> { for (Object next : b.statements()) now = go((Statement) next, now); return now; }
        case ExpressionStatement e -> { return see(e.getExpression(), now); }
        case VariableDeclarationStatement d -> { for (Object one : d.fragments()) now = make((VariableDeclarationFragment) one, now); return now; }
        case IfStatement i -> { now = see(i.getExpression(), now); return join(go(i.getThenStatement(), when(i.getExpression(), true, now)), go(i.getElseStatement(), when(i.getExpression(), false, now))); }
        case WhileStatement w -> { return loop(w, w.getExpression(), List.of(), now); }
        case ForStatement f -> {
          for (Object one : f.initializers()) if (one instanceof VariableDeclarationExpression d) for (Object made : d.fragments()) now = make((VariableDeclarationFragment) made, now); else now = see((Expression) one, now);
          return loop(f, f.getExpression(), f.updaters(), now);
        }
        case EnhancedForStatement f -> { return loop(f, null, List.of(), see(f.getExpression(), now)); }
        case DoStatement d -> { return loop(d, d.getExpression(), List.of(), now); }
        case SwitchStatement w -> { return choose(w, see(w.getExpression(), now)); }
        case TryStatement t -> { return attempt(t, now); }
        case LabeledStatement l -> { now = go(l.getBody(), now); return join(now, breaks.remove(l)); }
        case SynchronizedStatement y -> { now = see(y.getExpression(), now); return go(y.getBody(), v.isField() && now != null ? limits : now); }
        case AssertStatement a -> { return when(a.getExpression(), true, see(a.getExpression(), now)); }
        case ReturnStatement back -> { fail(see(back.getExpression(), now)); return null; }
        case ThrowStatement t -> { fail(see(t.getExpression(), now)); return null; }
        // case 1 -> n++; of a switch that gives no value is a yield statement too.
        case YieldStatement y -> { now = see(y.getExpression(), now); return y.getParent() instanceof SwitchStatement ? now : null; }
        case BreakStatement b -> { leave(breaks, ExpressionSums.target(b), now); return null; }
        case ContinueStatement c -> { leave(nexts, target(c), now); return null; }
        case ConstructorInvocation c -> { for (Object one : c.arguments()) now = see((Expression) one, now); return v.isField() ? limits : now; }
        case SuperConstructorInvocation c -> { for (Object one : c.arguments()) now = see((Expression) one, now); return now; }
        default -> { return now; }
      }
    }
    private ASTNode target(ContinueStatement c) {
      for (ASTNode up = c.getParent(); up != null && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression); up = up.getParent()) if (Code.isLoop(up) && (c.getLabel() == null || up.getParent() instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(c.getLabel().getIdentifier()))) return up; return null;
    }
    private ExpressionValues.Range make(VariableDeclarationFragment d, ExpressionValues.Range now) {
      now = see(d.getInitializer(), now); return !v.isEqualTo(d.resolveBinding()) ? now : d.getInitializer() == null ? v.isField() ? now : null : values.given(d.getInitializer(), limits);
    }
    private ExpressionValues.Range loop(Statement loop, Expression condition, List<?> steps, ExpressionValues.Range in) {
      boolean first = loop instanceof DoStatement, each = loop instanceof EnhancedForStatement;
      for (int round = 0; ; round++) {
        ExpressionValues.Range now = first ? in : see(condition, in), out = each ? in : first ? null : when(condition, false, now); if (!first && !each) now = when(condition, true, now); now = join(go(Code.loopBody(loop), now), nexts.remove(loop));
        for (Object step : steps) now = see((Expression) step, now); if (first) { now = see(condition, now); out = when(condition, false, now); now = when(condition, true, now); }
        ExpressionValues.Range next = join(in, now); if (next == null || next.equals(in)) return join(out, breaks.remove(loop)); in = round < ROUNDS ? next : limits;
      }
    }
    private ExpressionValues.Range choose(SwitchStatement s, ExpressionValues.Range in) {
      ExpressionValues.Range now = null, out = null, rest = in; boolean isRule = false, all = false;
      // What no case names goes on to default, or past the switch.
      if (is(Code.bare(s.getExpression()))) for (Object next : s.statements()) if (next instanceof SwitchCase c) for (Object one : c.expressions()) if (rest != null && Code.whole((Expression) one) instanceof Long value) rest = rest.equals(ExpressionValues.Range.of(value, value)) ? null : rest.without(BigInteger.valueOf(value));
      for (Object next : s.statements()) if (next instanceof SwitchCase c) { isRule = c.isSwitchLabeledRule(); all |= c.isDefault(); ExpressionValues.Range own = c.isDefault() ? rest : in != null && is(Code.bare(s.getExpression())) ? chosen(c, in) : in; now = isRule ? own : join(now, own); } else { now = go((Statement) next, now); if (isRule) { out = join(out, now); now = null; } }
      return join(join(out, now), join(breaks.remove(s), all ? null : rest));
    }
    /** The numbers behind case, when the variable itself is what the switch asks for. */
    private ExpressionValues.Range chosen(SwitchCase c, ExpressionValues.Range in) {
      ExpressionValues.Range its = null; for (Object one : c.expressions()) { Long value = Code.whole((Expression) one); if (value == null) return in; its = join(its, ExpressionValues.Range.of(value, value)); } return its == null ? in : in.meets(its) ? in.within(its) : null;
    }
    private ExpressionValues.Range attempt(TryStatement t, ExpressionValues.Range now) {
      Failed whole = new Failed(), body = new Failed(); tries.add(whole); tries.add(body); for (Object one : t.resources()) now = one instanceof VariableDeclarationExpression d ? see(((VariableDeclarationFragment) d.fragments().get(0)).getInitializer(), now) : see((Expression) one, now);
      now = go(t.getBody(), now); tries.remove(body); if (body.can) for (Object one : t.catchClauses()) now = join(now, go(((CatchClause) one).getBody(), body.now)); tries.remove(whole); if (t.getFinally() == null) return now;
      if (whole.can) go(t.getFinally(), whole.now); return go(t.getFinally(), now);
    }

    /** Notes the values in an expression, and gives what it leaves in the variable. */
    private ExpressionValues.Range see(Expression e, ExpressionValues.Range in) {
      if (e == null) return in; ExpressionValues.Range[] now = { in }; boolean[] fails = { false };
      e.accept(new ASTVisitor() {
        @Override public void preVisit(ASTNode n) { fails[0] |= n instanceof MethodInvocation || n instanceof SuperMethodInvocation || n instanceof ClassInstanceCreation || n instanceof ArrayAccess || n instanceof ArrayCreation || n instanceof CastExpression || n instanceof FieldAccess || n instanceof QualifiedName || n instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.DIVIDE || i.getOperator() == InfixExpression.Operator.REMAINDER); }
        @Override public boolean visit(SimpleName n) { if (!is(n)) return false; if (now[0] != null) { known.merge(n, now[0], ExpressionValues.Range::with); dead.remove(n); } else if (!known.containsKey(n)) dead.add(n); return false; }
        @Override public boolean visit(LambdaExpression n) { return isFixed; }
        @Override public boolean visit(AnonymousClassDeclaration n) { return isFixed; }
        // What happens between the braces of a switch isn't followed.
        @Override public boolean visit(SwitchExpression n) { if (Code.uses(n, v).stream().anyMatch(Code::isWritten)) now[0] = limits; return true; }
        @Override public void endVisit(Assignment n) {
          Expression to = Code.bare(n.getLeftHandSide()), set = n.getOperator() == Assignment.Operator.ASSIGN ? n.getRightHandSide() : n; if (is(to)) put(n, set);
          // a.x can be the same field.
          else if (v.isField() && now[0] != null && v.isEqualTo(Code.variable(to))) now[0] = now[0].with(values.given(set, limits));
        }
        @Override public void endVisit(PostfixExpression n) { if (is(Code.bare(n.getOperand()))) put(n, n); }
        @Override public void endVisit(PrefixExpression n) { if ((n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) && is(Code.bare(n.getOperand()))) put(n, n); }
        @Override public void postVisit(ASTNode n) { if (v.isField() && now[0] != null && isTouching(n)) now[0] = limits; }
        private void put(Expression at, Expression set) { ExpressionValues.Range next = values.given(set, limits); now[0] = isCertain(at, e) ? next : join(now[0], next); }
      });
      if (fails[0]) { fail(in); fail(now[0]); } return now[0];
    }
    private static boolean isCertain(ASTNode part, ASTNode whole) {
      for (ASTNode at = part, up = at.getParent(); at != whole; at = up, up = up.getParent()) if (up instanceof ConditionalExpression c && c.getExpression() != at || up instanceof SwitchExpression || up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) && i.getLeftOperand() != at) return false; return true;
    }
  }
}
