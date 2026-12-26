import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Loops whose condition stays what it is, and loops that count away from their end. */
final class ValueLoops {
  private final Report r; private final ValueKnown known;
  ValueLoops(Report r, ValueKnown known) { this.r = r; this.known = known; }

  // ---- for (int i = 0; i < n; i--)
  void index(ForStatement f) {
    if (!r.on("OverflowingLoopIndex") || f.updaters().size() != 1 || !(Code.bare(f.getExpression()) instanceof InfixExpression i) || i.hasExtendedOperands()) return; boolean isLess = i.getOperator().toString().startsWith("<") && i.getOperator() != InfixExpression.Operator.LEFT_SHIFT, isMore = i.getOperator().toString().matches(">=?"); if (!isLess && !isMore) return;
    for (Expression e : List.of(i.getLeftOperand(), i.getRightOperand())) {
      IVariableBinding v = Code.variable(e); if (v == null || v.isField() || !Code.isPrimitive(v.getType(), "int") && !Code.isPrimitive(v.getType(), "long")) continue; int step = step((Expression) f.updaters().get(0), v); boolean isUp = (e == i.getLeftOperand()) == isLess; if (step == 0 || step > 0 == isUp || Common.isWrittenIn(f.getBody(), v)) continue;
      r.add("OverflowingLoopIndex", f.getStartPosition(), f.getStartPosition() + 3, "'" + v.getName() + "' moves away from the end: this loop does not run at all, or it runs until the number overflows"); return;
    }
  }
  /** for (int i = 0; i < n; i++) and the like, up or down. */
  static boolean isCount(ForStatement f) {
    if (f.updaters().size() != 1 || !(Code.bare(f.getExpression()) instanceof InfixExpression i)) return false; String sign = i.getOperator().toString(); IVariableBinding left = Code.variable(i.getLeftOperand()), right = Code.variable(i.getRightOperand()); Expression by = (Expression) f.updaters().get(0); int a = left == null ? 0 : step(by, left), b = right == null ? 0 : step(by, right);
    return sign.equals("!=") ? a != 0 || b != 0 : sign.matches("<=?") ? a > 0 || b < 0 : sign.matches(">=?") && (a < 0 || b > 0);
  }
  /** 1 when a variable grows, -1 when it gets smaller, 0 when nobody knows. */
  private static int step(Expression e, IVariableBinding v) {
    e = Code.bare(e); if (e instanceof PostfixExpression p) return !v.isEqualTo(Code.variable(p.getOperand())) ? 0 : p.getOperator() == PostfixExpression.Operator.INCREMENT ? 1 : -1; if (e instanceof PrefixExpression p) return !v.isEqualTo(Code.variable(p.getOperand())) ? 0 : p.getOperator() == PrefixExpression.Operator.INCREMENT ? 1 : p.getOperator() == PrefixExpression.Operator.DECREMENT ? -1 : 0;
    return e instanceof Assignment a && v.isEqualTo(Code.variable(a.getLeftHandSide())) && a.getRightHandSide().resolveConstantExpressionValue() instanceof Number n ? a.getOperator() == Assignment.Operator.PLUS_ASSIGN ? Long.signum(n.longValue()) : a.getOperator() == Assignment.Operator.MINUS_ASSIGN ? -Long.signum(n.longValue()) : 0 : 0;
  }

  // ---- while (n > 0) { … }, and nothing in there changes n
  void condition(Statement loop, Expression e) {
    if (e == null || !r.on("LoopConditionNotUpdatedInsideLoop") || Code.bare(e) instanceof BooleanLiteral b && b.booleanValue() || Code.bare(e) instanceof BooleanLiteral && loop instanceof DoStatement) return; List<SimpleName> all = new ArrayList<>(); if (!asks(e, all) || isOnce(loop)) return;
    Set<IVariableBinding> variables = new LinkedHashSet<>(); for (SimpleName n : all) variables.add(((IVariableBinding) n.resolveBinding()).getVariableDeclaration()); boolean isDeep = isDeep(e), isWide = isDeep && !r.on("LoopConditionNotUpdatedInsideLoop.!ignorePossibleNonLocalChanges"); boolean[] changed = { false };
    loop.accept(new ASTVisitor() {
      /** What only an object or an array holds matters when the condition looks into one. */
      private void change(Expression to) { to = Code.bare(to); while (to instanceof ArrayAccess a && !isDeep) to = Code.bare(a.getArray()); changed[0] |= Code.variable(to) instanceof IVariableBinding v && !v.isField() ? variables.contains(v.getVariableDeclaration()) : isDeep; }
      @Override public boolean visit(EnhancedForStatement n) { changed[0] |= isDeep && Code.type(n.getExpression()) != null && !Code.type(n.getExpression()).isArray(); return true; }
      private boolean call(IMethodBinding m) { changed[0] |= isWide && !isAsking(m); return true; }
      @Override public boolean preVisit2(ASTNode n) { return !changed[0]; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(Assignment n) { change(n.getLeftHandSide()); return true; } @Override public boolean visit(PostfixExpression n) { change(n.getOperand()); return true; } @Override public boolean visit(PrefixExpression n) { if (n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) change(n.getOperand()); return true; }
      @Override public boolean visit(MethodInvocation n) { return call(Code.method(n)); } @Override public boolean visit(SuperMethodInvocation n) { return call(Code.method(n)); } @Override public boolean visit(ClassInstanceCreation n) { return n.getAnonymousClassDeclaration() != null || call(n.resolveConstructorBinding()); }
    });
    if (changed[0]) return; if (all.isEmpty()) r.add("LoopConditionNotUpdatedInsideLoop", Code.bare(e), "Nothing in the loop changes this condition"); for (SimpleName n : all) r.add("LoopConditionNotUpdatedInsideLoop", n, "Nothing in the loop changes '" + n.getIdentifier() + "'");
  }
  /** Whether a condition can only change with the variables that it names. A variable that is declared as final needs no word. */
  private boolean asks(Expression e, List<SimpleName> all) {
    e = Code.bare(e); IVariableBinding v = Code.variable(e);
    if (v != null && !v.isField() && e instanceof SimpleName n) { if (!Modifier.isFinal(v.getModifiers())) all.add(n); return true; }
    if (v != null && v.isField() && v.getDeclaringClass() != null) { Expression of = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; return Modifier.isFinal(v.getModifiers()) && (Modifier.isStatic(v.getModifiers()) || v.getConstantValue() != null || of == null || Code.bare(of) instanceof ThisExpression || asks(of, all)); }
    return switch (e) {
      case null -> false;
      case InfixExpression i -> FlowCode.operands(i).stream().allMatch(o -> asks(o, all));
      case PrefixExpression p -> p.getOperator() != PrefixExpression.Operator.INCREMENT && p.getOperator() != PrefixExpression.Operator.DECREMENT && asks(p.getOperand(), all);
      case CastExpression c -> asks(c.getExpression(), all);
      case InstanceofExpression i -> asks(i.getLeftOperand(), all);
      case ConditionalExpression c -> asks(c.getExpression(), all) && asks(c.getThenExpression(), all) && asks(c.getElseExpression(), all);
      case ArrayAccess a -> !(Code.variable(a.getArray()) instanceof IVariableBinding x && x.isField()) && asks(a.getArray(), all) && asks(a.getIndex(), all);
      case QualifiedName q -> isLength(q.getName().getIdentifier(), q.getQualifier()) && asks(q.getQualifier(), all);
      case FieldAccess f -> isLength(f.getName().getIdentifier(), f.getExpression()) && asks(f.getExpression(), all);
      case MethodInvocation c -> { boolean isKnown = c.getExpression() != null && Code.method(c) instanceof IMethodBinding m && !Modifier.isStatic(m.getModifiers()) && isAsking(m) && asks(c.getExpression(), all); for (Object a : c.arguments()) isKnown = isKnown && asks((Expression) a, all); yield isKnown; }
      case NumberLiteral n -> true; case StringLiteral s -> true; case TextBlock t -> true; case CharacterLiteral c -> true; case BooleanLiteral b -> true; case NullLiteral n -> true; case TypeLiteral t -> true; case ThisExpression t -> true;
      default -> false;
    };
  }
  private static boolean isLength(String name, Expression of) { return name.equals("length") && Code.type(of) != null && Code.type(of).isArray() && !(Code.variable(of) instanceof IVariableBinding v && v.isField()); }
  /** Whether a call only looks at something: "n.isEmpty()", or a method that gives a field. */
  private boolean isAsking(IMethodBinding m) { return m != null && (Code.name(m.getDeclaringClass()).startsWith("java.") && !m.isConstructor() ? ValueLibrary.isLook(m) : known.isPure(m) && !(m.isDefaultConstructor() && isFilled(m.getDeclaringClass())) || known.isGetter(m)); }
  /** Whether making an object of a class makes others too. */
  private boolean isFilled(ITypeBinding t) { return r.unit.findDeclaringNode(t.getKey()) instanceof TypeDeclaration d && java.util.Arrays.stream(d.getFields()).anyMatch(f -> !Modifier.isStatic(f.getModifiers()) && f.fragments().stream().anyMatch(o -> Code.bare(((VariableDeclarationFragment) o).getInitializer()) instanceof ClassInstanceCreation)); }
  /** Whether a condition looks into an object or an array. */
  private static boolean isDeep(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { return !(found[0] |= n instanceof MethodInvocation || n instanceof ArrayAccess); } }); return found[0]; }
  /** Whether a loop never comes to its condition again: its body always leaves, and no "continue" goes on with this loop or one around it. */
  private static boolean isOnce(Statement loop) {
    Statement body = loop instanceof WhileStatement w ? w.getBody() : loop instanceof DoStatement d ? d.getBody() : ((ForStatement) loop).getBody(); if (completes(body)) return false; boolean[] found = { false };
    body.accept(new ASTVisitor() { @Override public boolean visit(ContinueStatement n) { found[0] |= !Common.isIn(ValueGraph.target(n, n.getLabel(), true), body); return false; } }); return !found[0];
  }
  /** Whether some way leads to the end of a statement, as far as its form and its constant conditions say. */
  private static boolean completes(Statement s) {
    return switch (s) {
      case null -> true;
      case Block b -> b.statements().stream().allMatch(o -> completes((Statement) o));
      case LabeledStatement l -> completes(l.getBody()) || isLeft(l);
      case SynchronizedStatement y -> completes(y.getBody());
      case IfStatement i -> !is(i.getExpression(), false) && completes(i.getThenStatement()) || !is(i.getExpression(), true) && completes(i.getElseStatement());
      case WhileStatement w -> !is(w.getExpression(), true) || isLeft(w) || isCrossed(w);
      case DoStatement d -> !is(d.getExpression(), true) || isLeft(d) || isCrossed(d);
      // "for (;;)" is not seen as endless.
      case ForStatement f -> f.getExpression() == null || !is(f.getExpression(), true) || isLeft(f) || isCrossed(f);
      case SwitchStatement w -> isLeft(w) || falls(w.statements());
      case TryStatement t -> completes(t.getFinally()) && (completes(t.getBody()) || t.catchClauses().stream().anyMatch(o -> completes(((CatchClause) o).getBody())));
      case ExpressionStatement x -> !(Code.bare(x.getExpression()) instanceof MethodInvocation c && Code.calls(c, "java.lang.System", "exit"));
      default -> !(s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof YieldStatement y && !y.isImplicit());
    };
  }
  /** Whether a switch goes on behind its last label, or takes none. */
  private static boolean falls(List<?> all) {
    boolean isOpen = true, isRule = false, falls = true; for (Object o : all) if (o instanceof SwitchCase c) { isOpen &= !c.isDefault() && c.expressions().stream().noneMatch(e -> e instanceof CaseDefaultExpression); if (isRule && falls) return true; isRule = c.isSwitchLabeledRule(); falls = true; } else falls &= completes((Statement) o); return isOpen || falls;
  }
  private static boolean is(Expression e, boolean value) { return Boolean.valueOf(value).equals(e.resolveConstantExpressionValue()); }
  /** Whether a "break" ends a statement. */
  /** Whether a "break" in a loop leaves something around it, which counts as an end of the loop, too. */
  private static boolean isCrossed(Statement s) { boolean[] found = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement n) { found[0] |= !Common.isIn(ValueGraph.target(n, n.getLabel(), false), s); return false; } }); return found[0]; }
  private static boolean isLeft(Statement s) { boolean[] found = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement n) { found[0] |= ValueGraph.target(n, n.getLabel(), false) == s; return false; } }); return found[0]; }
}
