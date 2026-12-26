import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What the code around a value says about its class: a cast, an "instanceof" that holds there, or what its variable got last. */
final class LanguageKnown {
  private LanguageKnown() {}
  /** The narrowest class that is certain. */
  static ITypeBinding type(Expression e) { if (e instanceof ConditionalExpression c && (Code.isNull(c.getElseExpression()) || type(c.getElseExpression()) == null)) return null; List<ITypeBinding> all = types(e); return !all.isEmpty() && all.stream().allMatch(one -> one.isEqualTo(all.get(0))) ? all.get(0) : e == null ? null : e.resolveTypeBinding(); }
  /** The classes of the values it can be, one for each place it can come from. */
  static List<ITypeBinding> types(Expression e) {
    Expression own = Code.bare(e); ITypeBinding seen = own == null ? null : own.resolveTypeBinding(); if (seen == null) return List.of(); List<ITypeBinding> found = List.of();
    if (own instanceof CastExpression c && !seen.isPrimitive()) found = types(c.getExpression());
    else if (own instanceof ConditionalExpression c) { found = new ArrayList<>(types(c.getThenExpression())); found.addAll(types(c.getElseExpression())); if (seen.isPrimitive() || Code.isBox(seen)) return List.of(seen); }
    else if (own instanceof SwitchExpression s) { List<ITypeBinding> all = found = new ArrayList<>(); s.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement y) { if (Code.around(y, SwitchExpression.class) == s) all.addAll(types(y.getExpression())); return true; } @Override public boolean visit(LambdaExpression l) { return false; } }); if (seen.isPrimitive() || Code.isBox(seen)) return List.of(seen); }
    else if (Code.variable(own) instanceof IVariableBinding v && !seen.isPrimitive()) found = said(own, v);
    if (found.isEmpty()) return List.of(seen); List<ITypeBinding> all = new ArrayList<>(); for (ITypeBinding one : found) all.add(one == null || one.isNullType() ? null : one.isPrimitive() || isBelow(one, seen) ? one : seen); all.removeIf(one -> one == null); return all.isEmpty() ? List.of(seen) : all;
  }
  private static boolean isBelow(ITypeBinding a, ITypeBinding b) { return !a.isTypeVariable() && !a.isArray() && (Code.is(b, "java.lang.Object") || LanguageScope.isBelow(a, b)); }

  private static List<ITypeBinding> said(Expression e, IVariableBinding v) {
    ASTNode at = e;
    for (ASTNode up = e.getParent(); up != null; at = up, up = up.getParent()) {
      ITypeBinding found = null;
      if (up instanceof IfStatement i) found = at == i.getExpression() ? null : fact(i.getExpression(), v, at == i.getThenStatement()); else if (up instanceof ConditionalExpression c) found = at == c.getExpression() ? null : fact(c.getExpression(), v, at == c.getThenExpression());
      else if (up instanceof WhileStatement w && at == w.getBody()) found = fact(w.getExpression(), v, true); else if (up instanceof ForStatement f && at != f.getExpression()) found = fact(f.getExpression(), v, true);
      else if (up instanceof InfixExpression x && (x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) { for (Expression part : Common.parts(x)) if (part == at || found != null) break; else found = fact(part, v, x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND); }
      if (found != null) return List.of(found);
      if (at instanceof Statement s && (up instanceof Block || up instanceof SwitchStatement) && !v.isField()) {
        List<Statement> all = Code.siblings(s);
        for (int i = all.indexOf(s) - 1; i >= 0; i--) {
          Statement before = all.get(i); if (before instanceof SwitchCase c) { found = up instanceof SwitchStatement w && v.isEqualTo(Code.variable(w.getExpression())) ? pattern(c) : null; if (found != null) return List.of(found); break; }
          if (before instanceof VariableDeclarationStatement d) for (Object one : d.fragments()) if (v.isEqualTo(((VariableDeclaration) one).resolveBinding())) return ((VariableDeclaration) one).getInitializer() == null ? List.of() : types(((VariableDeclaration) one).getInitializer());
          if (Code.expression(before) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && v.isEqualTo(Code.variable(a.getLeftHandSide()))) return types(a.getRightHandSide());
          if (Common.isWrittenIn(before, v)) return given(e, v);
          if (before instanceof IfStatement f) found = !LanguageFlow.completes(f.getThenStatement()) ? fact(f.getExpression(), v, false) : f.getElseStatement() != null && !LanguageFlow.completes(f.getElseStatement()) ? fact(f.getExpression(), v, true) : null; else if (before instanceof AssertStatement a) found = fact(a.getExpression(), v, true); else if (before instanceof WhileStatement w) found = fact(w.getExpression(), v, false);
          if (found != null) return List.of(found);
        }
      }
      if (up instanceof MethodDeclaration || up instanceof Initializer || up instanceof FieldDeclaration) return List.of(); if (!v.isField() && (Code.isLoop(up) || up instanceof TryStatement) && Common.isWrittenIn(up, v)) return given(e, v);
    }
    return List.of();
  }
  /** All values a local variable gets in its method, where their order is not clear. */
  private static List<ITypeBinding> given(Expression e, IVariableBinding v) {
    MethodDeclaration in = Code.around(e, MethodDeclaration.class); if (in == null || in.getBody() == null || v.isParameter()) return List.of(); List<ITypeBinding> all = new ArrayList<>();
    in.accept(new ASTVisitor() {
      @Override public boolean visit(Assignment n) { if (v.isEqualTo(Code.variable(n.getLeftHandSide()))) all.add(n.getRightHandSide().resolveTypeBinding()); return true; }
      @Override public boolean visit(VariableDeclarationFragment n) { if (n.getInitializer() != null && v.isEqualTo(n.resolveBinding())) all.add(n.getInitializer().resolveTypeBinding()); return true; }
    });
    return all;
  }
  private static ITypeBinding pattern(SwitchCase c) { return c.expressions().size() == 1 && c.expressions().get(0) instanceof TypePattern p ? Code.declaredType(p.getPatternVariable2()) : null; }

  /** The class a variable has when a condition is true, or when it is not. */
  private static ITypeBinding fact(Expression condition, IVariableBinding v, boolean truth) {
    Expression e = Code.bare(condition); if (e == null) return null; if (e instanceof PrefixExpression p) return p.getOperator() == PrefixExpression.Operator.NOT ? fact(p.getOperand(), v, !truth) : null;
    if (e instanceof InfixExpression x) {
      boolean and = x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND, or = x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR; if (and && truth || or && !truth) { for (Expression part : Common.parts(x)) { ITypeBinding found = fact(part, v, truth); if (found != null) return found; } return null; }
      if (x.getOperator() != (truth ? InfixExpression.Operator.EQUALS : InfixExpression.Operator.NOT_EQUALS)) return null; ITypeBinding found = same(x.getLeftOperand(), x.getRightOperand(), v); return found != null ? found : same(x.getRightOperand(), x.getLeftOperand(), v);
    }
    // A condition that was kept in a variable.
    if (e instanceof SimpleName n && n.resolveBinding() instanceof IVariableBinding kept && !kept.isField() && kept.isEffectivelyFinal() && ((CompilationUnit) e.getRoot()).findDeclaringNode(kept) instanceof VariableDeclarationFragment f && f.getInitializer() != null) return fact(f.getInitializer(), v, truth);
    if (!truth) return null; if (e instanceof InstanceofExpression i) return is(i.getLeftOperand(), v) ? i.getRightOperand().resolveBinding() : null;
    if (e instanceof PatternInstanceofExpression i) return !is(i.getLeftOperand(), v) ? null : i.getPattern() instanceof TypePattern t ? Code.declaredType(t.getPatternVariable2()) : i.getPattern() instanceof RecordPattern t ? t.getPatternType().resolveBinding() : null;
    if (!(e instanceof MethodInvocation m) || m.arguments().size() != 1) return null; Expression to = (Expression) m.arguments().get(0);
    if (m.getName().getIdentifier().equals("isInstance") && is(to, v)) return literal(m.getExpression()); if (!m.getName().getIdentifier().equals("equals")) return null; ITypeBinding found = same(m.getExpression(), to, v); return found != null ? found : same(to, m.getExpression(), v);
  }
  private static boolean is(Expression e, IVariableBinding v) { return v.isEqualTo(Code.variable(e)); }
  private static ITypeBinding literal(Expression e) { return Code.bare(e) instanceof TypeLiteral t ? t.getType().resolveBinding() : null; }
  /** "v.getClass()" beside "String.class", or a value that has the class only of its equals. */
  private static ITypeBinding same(Expression a, Expression b, IVariableBinding v) {
    if (Code.bare(a) instanceof MethodInvocation m && m.getName().getIdentifier().equals("getClass") && m.arguments().isEmpty() && is(m.getExpression(), v)) return literal(b);
    ITypeBinding of = b == null ? null : b.resolveTypeBinding(); return is(a, v) && (Code.is(of, "java.lang.String") || Code.isBox(of) || of != null && of.isEnum()) ? of : null;
  }
}
