import java.util.*;
import java.util.function.BiPredicate;
import org.eclipse.jdt.core.dom.*;

/** Casts of a value that a variable of that type already holds. */
final class RedundancyCasts {
  private final Report r; private final RedundancyCode code; private static final String ID = "CastCanBeReplacedWithVariable";
  RedundancyCasts(RedundancyCode code) { this.code = code; r = code.r; }

  void repeated(CastExpression n) {
    if (!r.on(ID) || !(Code.bare(n.getExpression()) instanceof SimpleName) || Code.type(n) == null) return; IVariableBinding of = Code.variable(n.getExpression()); if (of == null || of.isField() || !isChecked(Code.type(n.getExpression()), n.getType().resolveBinding())) return; ITypeBinding type = n.getType().resolveBinding();
    ASTNode body = n; while (body != null && !(body instanceof BodyDeclaration)) body = body.getParent(); if (!(body instanceof MethodDeclaration)) return; List<CastExpression> casts = new ArrayList<>(); List<PatternInstanceofExpression> tests = new ArrayList<>();
    body.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode at) { if (at.getStartPosition() >= n.getStartPosition()) return; if (at instanceof CastExpression c && fits(c.getExpression(), c.getType().resolveBinding())) casts.add(c); if (at instanceof PatternInstanceofExpression p && variable(p) != null && fits(p.getLeftOperand(), Code.declaredType(variable(p)))) tests.add(p); }
      private boolean fits(Expression e, ITypeBinding t) { return t != null && (t.isEqualTo(type) || t.isRawType() && (isOpen(type) || Code.type(e) != null && Code.type(e).isAssignmentCompatible(type)) && t.getErasure().isEqualTo(type.getErasure())) && Code.bare(e) instanceof SimpleName && of.isEqualTo(Code.variable(e)); }
    });
    for (CastExpression c : casts) { ASTNode at = Code.outmost(c); SimpleName name = at.getLocationInParent() == VariableDeclarationFragment.INITIALIZER_PROPERTY ? ((VariableDeclarationFragment) at.getParent()).getName() : at.getParent() instanceof Assignment a && a.getRightHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof SimpleName s ? s : null; if (name != null && name.resolveBinding() instanceof IVariableBinding v && !v.isParameter() && report(n, c, v, of, body, isSure(c, n))) return; }
    for (PatternInstanceofExpression p : tests) if (reaches(p, n) && report(n, p, variable(p).resolveBinding(), of, body, true)) return;
    // Object b = a; … (String) b
    if (!(r.unit.findDeclaringNode(of) instanceof VariableDeclaration d) || !(d.getInitializer() instanceof Name || d.getInitializer() instanceof FieldAccess)) return; Expression from = d.getInitializer(); IVariableBinding first = Code.variable(from); if (first == null || !first.getType().isEqualTo(type) || type.isParameterizedType() && List.of(type.getTypeArguments()).stream().anyMatch(ITypeBinding::isWildcardType)) return;
    if (!first.isField()) report(n, from, first, of, body, true); else if (isNamed(first, n) && !isChanged(body, of, from, n, true)) add(n, first, (Code.own(from) != null || Modifier.isStatic(first.getModifiers())) && (Modifier.isFinal(first.getModifiers()) || !isChanged(body, first, from, n, true) && isQuiet(body, from, n)));
  }
  /** List<?>, which says no more than List. */
  private static boolean isOpen(ITypeBinding t) { return t.isParameterizedType() && Arrays.stream(t.getTypeArguments()).allMatch(one -> one.isWildcardType() && one.getBound() == null); }
  /** Whether a field is known at a place by its name alone. */
  private static boolean isNamed(IVariableBinding field, ASTNode at) {
    for (; at != null; at = at.getParent()) { ITypeBinding in = at instanceof AbstractTypeDeclaration t ? t.resolveBinding() : at instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (in != null && field.getDeclaringClass() != null && in.getErasure().isSubTypeCompatible(field.getDeclaringClass().getErasure())) return true; } return false;
  }
  /** Whether no call comes between two places that could change a field. */
  static boolean isQuiet(ASTNode body, Expression from, Expression to) {
    boolean[] quiet = { Code.loop(to) == Code.loop(from) }; body.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (Code.end(n) > Code.end(from) && Code.end(n) <= to.getStartPosition()) quiet[0] &= !(n instanceof MethodInvocation || n instanceof SuperMethodInvocation || n instanceof ClassInstanceCreation); } }); for (ASTNode up = to; up != body; up = up.getParent()) quiet[0] &= !(up instanceof LambdaExpression); return quiet[0];
  }
  private boolean report(CastExpression n, Expression from, IVariableBinding v, IVariableBinding of, ASTNode body, boolean sure) {
    if (v == null || v.isField() || !(r.unit.findDeclaringNode(v) instanceof VariableDeclaration d)) return false;
    ASTNode scope = d.getParent(); if (scope instanceof VariableDeclarationStatement || scope instanceof VariableDeclarationExpression) scope = scope.getParent(); if (!(scope instanceof Pattern) && !Common.isIn(n, scope) || isChanged(body, of, from, n, true) || isChanged(body, v, from, n, true)) return false;
    for (ASTNode up = n; up != body; up = up.getParent()) sure &= !(up instanceof LambdaExpression) || Common.isIn(from, up) || v.isEffectivelyFinal() || Modifier.isFinal(v.getModifiers());
    add(n, v, sure); return true;
  }
  private void add(CastExpression n, IVariableBinding v, boolean sure) { Report.Problem problem = r.add(ID, n, "'" + v.getName() + "' already holds this value with that type"); if (sure && stands(v.getType(), n)) code.swap(problem, "Replace '" + r.text(n) + "' with '" + v.getName() + "'", Code.outmost(n), v.getName()); }
  /** Whether a variable can stand for a cast though it may have a wider type: "Object a = (String) b" has no length(). */
  private static boolean stands(ITypeBinding own, CastExpression n) {
    ITypeBinding type = n.getType().resolveBinding(); if (own.isEqualTo(type) || own.isRawType() && isOpen(type)) return true; ASTNode at = Code.outmost(n), up = at.getParent(); ITypeBinding place = RedundancyFunctions.place(n); if (place != null) return own.isAssignmentCompatible(place);
    IMethodBinding m = up instanceof MethodInvocation || up instanceof SuperMethodInvocation || up instanceof ClassInstanceCreation ? Code.method(up) : null; if (m != null) { int number = RedundancyFunctions.arguments(up).indexOf(at); ITypeBinding wanted = number < 0 ? null : RedundancyFunctions.parameter(m, number); return wanted != null && own.isAssignmentCompatible(wanted); }
    return own.isPrimitive() == type.isPrimitive() && (up instanceof InfixExpression || up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression || up instanceof SynchronizedStatement);
  }
  static VariableDeclaration variable(PatternInstanceofExpression p) { return p.getPattern() instanceof TypePattern t && t.getPatternVariable2() instanceof VariableDeclaration v ? v : null; }

  /** Whether a variable gets another value on the way from one place to a later one; with "kept", the value of the first place itself doesn't count. */
  static boolean isChanged(ASTNode body, IVariableBinding v, Expression from, Expression to, boolean kept) {
    for (SimpleName use : Code.uses(body, v)) if (Code.isWritten(use)) { ASTNode set = Code.outmost(use).getParent(); if (!(kept && set instanceof Assignment a && a.getRightHandSide() == Code.outmost(from)) && isBetween(set, from, to)) return true; } return false;
  }
  /** Whether something in a method can run after one place and before a later one. */
  static boolean isBetween(ASTNode set, Expression from, Expression to) {
    if (isAskedAgain(set, from, to)) return false; if (Code.end(set) >= Code.end(from) && Code.end(set) <= to.getStartPosition() && goesOn(set, to)) return true;
    for (ASTNode loop = Code.loop(to); loop != null; loop = Code.loop(loop)) if (!Common.isIn(from, loop) && Common.isIn(set, loop)) return true; return false;
  }
  /** Whether a loop asks its condition once more between a change in it and the code behind it. */
  private static boolean isAskedAgain(ASTNode set, Expression condition, ASTNode to) {
    ASTNode loop = condition.getParent(); while (loop instanceof Expression) loop = loop.getParent(); return (loop instanceof WhileStatement || loop instanceof ForStatement || loop instanceof DoStatement) && Common.isIn(set, loop) && !Common.isIn(to, loop) && !(set.getParent() == loop && loop instanceof ForStatement f && f.initializers().contains(set));
  }
  /** Whether the code after one place can come to a later one. */
  static boolean goesOn(ASTNode from, ASTNode to) {
    ASTNode at = from, up = at.getParent();
    for (; !Common.isIn(to, up); at = up, up = up.getParent()) if (at instanceof Statement s) { if (isEnd(s)) return false; List<Statement> all = Code.siblings(s); for (Statement next : all.subList(all.indexOf(s) + 1, all.size())) if (isEnd(next) || next instanceof BreakStatement b && b.getLabel() == null && Code.isLoop(left(b)) && Common.isIn(to, left(b))) return false; }
    if (up instanceof IfStatement i) return i.getExpression() == at; if (up instanceof ConditionalExpression c) return c.getExpression() == at; if (up instanceof ForStatement f && f.updaters().contains(at)) return false; if (!(up instanceof SwitchStatement s) || s.getExpression() == at) return true; ASTNode end = to; while (end.getParent() != up) end = end.getParent();
    List<Statement> between = Code.siblings((Statement) at).subList(s.statements().indexOf(at), s.statements().indexOf(end)); return between.stream().noneMatch(one -> one instanceof SwitchCase c && c.isSwitchLabeledRule() || Code.leaves(one));
  }
  /** The statement that a break without a label ends. */
  static ASTNode left(BreakStatement b) { ASTNode up = b.getParent(); while (up != null && !Code.isLoop(up) && !(up instanceof SwitchStatement)) up = up.getParent(); return up; }
  static boolean isEnd(Statement s) { return s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof Block b && !b.statements().isEmpty() && isEnd((Statement) b.statements().get(b.statements().size() - 1)) || s instanceof IfStatement i && i.getElseStatement() != null && isEnd(i.getThenStatement()) && isEnd(i.getElseStatement()); }
  /** Whether the first of two places is always passed on the way to the second. */
  static boolean isSure(ASTNode from, ASTNode to) {
    ASTNode at = from, up = at.getParent(); for (; !Common.isIn(to, up); at = up, up = up.getParent()) if (isChoice(up, at)) return false;
    if (up instanceof SwitchStatement s) { ASTNode end = to; while (end.getParent() != up) end = end.getParent(); return s.statements().subList(Math.max(0, s.statements().indexOf(at)), s.statements().indexOf(end)).stream().noneMatch(SwitchCase.class::isInstance); } return !(up instanceof IfStatement || up instanceof ConditionalExpression || up instanceof TryStatement) || !isChoice(up, at);
  }
  private static boolean isChoice(ASTNode up, ASTNode at) {
    if (up instanceof IfStatement i) return i.getExpression() != at; if (up instanceof ConditionalExpression c) return c.getExpression() != at; if (up instanceof TryStatement t) return !t.resources().contains(at); if (up instanceof InfixExpression i) return i.getLeftOperand() != at && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR);
    return up instanceof LambdaExpression || up instanceof SwitchExpression || up instanceof SwitchStatement || up instanceof CatchClause || Code.isLoop(up);
  }

  /** Whether what a pattern names is known at a later place. */
  private static boolean reaches(PatternInstanceofExpression p, ASTNode to) { return known(to, (condition, holds) -> !(condition.getParent() instanceof AssertStatement) && names(condition, p, holds)); }
  /** Goes through the conditions that were true, or false, on every way to a place, until one is what the caller looks for. */
  static boolean known(ASTNode to, BiPredicate<Expression, Boolean> found) {
    for (ASTNode at = to, up = at.getParent(); up != null && !(at instanceof BodyDeclaration); at = up, up = up.getParent()) {
      if (up instanceof InfixExpression i) { boolean and = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; if (and || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) for (Expression one : RedundancyCode.operands(i)) { if (Common.isIn(at, one) || Common.isIn(one, at)) break; if (found.test(one, and)) return true; } }
      else if (up instanceof ConditionalExpression c && at != c.getExpression()) { if (found.test(c.getExpression(), at == c.getThenExpression())) return true; }
      else if (up instanceof IfStatement i && at != i.getExpression()) { if (found.test(i.getExpression(), at == i.getThenStatement())) return true; }
      else if (up instanceof WhileStatement w && at == w.getBody()) { if (found.test(w.getExpression(), true)) return true; }
      else if (up instanceof ForStatement f && f.getExpression() != null && at != f.getExpression() && !f.initializers().contains(at)) { if (found.test(f.getExpression(), true)) return true; }
      if (at instanceof Statement s) for (Statement one : Code.siblings(s)) { if (one == s) break; if (isLeft(one, found)) return true; }
    } return false;
  }
  /** The condition that the code behind a statement can count on. */
  private static boolean isLeft(Statement s, BiPredicate<Expression, Boolean> found) {
    if (s instanceof Block || s instanceof SynchronizedStatement) { for (Object one : (s instanceof SynchronizedStatement y ? y.getBody() : (Block) s).statements()) if (isLeft((Statement) one, found)) return true; return false; }
    if (s instanceof IfStatement i) { boolean then = Code.leaves(i.getThenStatement()), other = i.getElseStatement() != null && Code.leaves(i.getElseStatement()); return then != other && found.test(i.getExpression(), other); }
    if (s instanceof AssertStatement a) return found.test(a.getExpression(), true); Expression e = s instanceof WhileStatement w ? w.getExpression() : s instanceof ForStatement f ? f.getExpression() : s instanceof DoStatement d ? d.getExpression() : null; if (e == null) return false;
    boolean[] stops = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement n) { stops[0] = true; return false; } }); return !stops[0] && found.test(e, false);
  }
  /** Whether a pattern has matched when a condition is true, or when it is false. */
  private static boolean names(Expression e, PatternInstanceofExpression p, boolean when) {
    e = Code.bare(e); if (e == p) return when; if (e instanceof PrefixExpression not && not.getOperator() == PrefixExpression.Operator.NOT) return names(not.getOperand(), p, !when);
    if (!(e instanceof InfixExpression i) || i.getOperator() != (when ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) return false; for (Expression one : RedundancyCode.operands(i)) if (names(one, p, when)) return true; return false;
  }

  /** Whether the running program can check a cast wholly: it knows nothing of type arguments. */
  static boolean isChecked(ITypeBinding from, ITypeBinding to) {
    if (from == null || to == null) return false; if (from.isAssignmentCompatible(to) && from.isSubTypeCompatible(to) && !(from.isRawType() && to.isParameterizedType())) return true; if (to.isArray()) return isChecked(from.isArray() && from.getDimensions() == to.getDimensions() ? from.getElementType() : from, to.getElementType()); if (to.isTypeVariable()) return false; if (!to.isParameterizedType()) return true;
    boolean open = true; for (ITypeBinding t : to.getTypeArguments()) open &= t.isWildcardType() && t.getBound() == null; if (open) return true; if (!from.isParameterizedType()) return false; for (ITypeBinding t : from.getTypeArguments()) if (t.isWildcardType() || t.isCapture()) return false;
    ITypeBinding above = Common.above(to.getTypeDeclaration(), from.getErasure()); if (above == null) return false; List<ITypeBinding> known = List.of(above.getTypeArguments()); for (ITypeBinding t : to.getTypeDeclaration().getTypeParameters()) if (known.stream().noneMatch(t::isEqualTo)) return false; return true;
  }
}
