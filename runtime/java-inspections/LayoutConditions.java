import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** An 'if' or a conditional expression that only chooses a value. */
final class LayoutConditions {
  private final Report r; private final LayoutHelp h;
  LayoutConditions(LayoutHelp help) { h = help; r = h.r; }

  /** Two values of a condition and the statement they go to: before + value + after. */
  private record Choice(Expression yes, Expression no, ITypeBinding type, String before, String after, boolean negated) {}
  static Assignment assignment(Statement s) { return Code.expression(s) != null && Code.bare(Code.expression(s)) instanceof Assignment a ? a : null; }
  static Statement one(Statement s) { return s == null ? null : Code.only(s); }

  void simplify(IfStatement n) {
    if (!r.on("SimplifiableIfStatement")) return; Statement yes = one(n.getThenStatement()), no = n.getElseStatement() == null ? null : one(n.getElseStatement()), next = null, before = null; if (yes == null || n.getElseStatement() != null && no == null) return; Choice c = null;
    if (n.getElseStatement() == null && (yes instanceof ReturnStatement || yes instanceof YieldStatement)) { no = next = Code.after(n); if (no == null) return; }
    if (no != null) { c = choice(yes, no); if (next == null && c != null && c.yes != null && c.no != null && !(yes instanceof ReturnStatement) && LayoutHelp.same(c.yes, c.no) && !c.negated) return; }
    else if (assignment(yes) != null && assignment(yes).getOperator() == Assignment.Operator.ASSIGN) {
      // The value for the other case stands in front of the 'if'.
      Assignment a = assignment(yes); Expression to = a.getLeftHandSide(); before = Code.before(n); Expression old; if (before == null) return;
      if (before instanceof VariableDeclarationStatement d && d.fragments().size() == 1) { VariableDeclaration v = (VariableDeclaration) d.fragments().get(0); old = v.getInitializer(); if (old == null || !(Code.bare(to) instanceof SimpleName x) || !v.getName().getIdentifier().equals(x.getIdentifier()) || !Code.uses(n.getExpression(), v.resolveBinding()).isEmpty() || Code.type(old) == null || !Code.type(old).isEqualTo(Code.type(to)) || !Code.uses(a.getRightHandSide(), v.resolveBinding()).isEmpty()) return; }
      else { Assignment b = assignment(before); if (b == null || b.getOperator() != Assignment.Operator.ASSIGN || !LayoutHelp.same(b.getLeftHandSide(), to)) return; old = b.getRightHandSide(); }
      if (!isPlain(old) || !LayoutPure.isIdleValue(h, to)) return; c = new Choice(a.getRightHandSide(), old, Code.type(to), r.text(before instanceof ExpressionStatement ? assignment(before).getLeftHandSide() : to) + " = ", ";", false);
    }
    if (c == null || c.yes == null || c.no == null || c.type == null) return; Boolean a = c.negated ? null : Code.truth(c.yes), b = c.negated ? null : Code.truth(c.no); boolean plain = Code.isPrimitive(c.type, "boolean"); if (isSettled(n.getExpression(), c)) return; if (a != null && b != null && (plain || Code.isBox(c.type))) return; if (Code.isPrimitive(Code.type(c.yes), "void")) return;
    boolean isLogic = plain && !c.negated && (a != null || b != null) && Common.isTruth(Code.type(c.yes)) && Common.isTruth(Code.type(c.no)); Expression test = n.getExpression(); String sign, code;
    if (isLogic) { boolean or = a != null ? a : b; sign = or ? "||" : "&&"; int rank = or ? 4 : 5; code = ((a != null) == or ? LayoutCode.in(r, test, rank) : LayoutCode.not(r, test, rank)) + " " + sign + " " + LayoutCode.in(r, a != null ? c.no : c.yes, rank); }
    else { sign = "?:"; code = LayoutCode.in(r, test, 4) + " ? " + value(c.yes, c.no, c.type) + " : " + (c.negated ? "-" + LayoutCode.in(r, c.no, 14) : value(c.no, c.yes, c.type)); }
    boolean isChained = n.getParent() instanceof IfStatement up && up.getElseStatement() == n; Report.Problem p = r.add("SimplifiableIfStatement", n.getStartPosition(), n.getStartPosition() + 2, isLogic ? "One expression with '" + sign + "' says the same as this 'if'" : "One conditional expression says the same as this 'if'");
    if (!isLogic && r.on("SimplifiableIfStatement.DONT_WARN_ON_TERNARY") || isLogic && isChained && r.on("SimplifiableIfStatement.DONT_WARN_ON_CHAINED_ID")) p.offered(); String name = "Replace 'if else' with '" + sign + "'";
    // A first value that the condition or the other value still reads can't go.
    if (before instanceof ExpressionStatement && c.type != null && reads(test, assignment(yes).getLeftHandSide()) | reads(c.yes, assignment(yes).getLeftHandSide())) return;
    // Behind the declaration of its variable the statement becomes the first value of the variable.
    Statement start = before != null ? before : n, end = next != null ? next : n, above = start instanceof VariableDeclarationStatement ? start : Code.before(start); ASTNode target = yes instanceof ExpressionStatement && assignment(yes) != null && assignment(yes).getOperator() == Assignment.Operator.ASSIGN ? Code.bare(assignment(yes).getLeftHandSide()) : null;
    int from = test.getStartPosition(), to = Code.end(test); int[] kept = { from, to, c.yes.getStartPosition(), Code.end(c.yes), c.no.getStartPosition(), Code.end(c.no) };
    if (above instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && target instanceof SimpleName x && ((VariableDeclaration) d.fragments().get(0)).resolveBinding() != null) {
      VariableDeclaration v = (VariableDeclaration) d.fragments().get(0); IVariableBinding own = v.resolveBinding(); boolean isFree = above == start || own.isEqualTo(x.resolveBinding()) && !own.getType().isArray() && LayoutPure.isIdleValue(h, v.getInitializer()) && Code.uses(test, own).isEmpty() && Code.uses(c.yes, own).isEmpty() && Code.uses(c.no, own).isEmpty() && !d.getType().isVar();
      if (isFree) { h.before(p, name, d, h.lost(Code.end(v.getInitializer() == null ? v.getName() : v.getInitializer()), Code.end(end), kept)); if (v.getInitializer() == null) p.fix(name, Code.end(v), Code.end(end), " = " + code + ";"); else p.fix(name, v.getInitializer().getStartPosition(), Code.end(end), code + ";"); return; }
    }
    h.before(p, name, start, h.lost(start.getStartPosition(), Code.end(end), kept)); p.fix(name, start.getStartPosition(), Code.end(end), c.before + code + c.after);
  }
  /** Whether the condition compares the two values, so that one of them is the answer in any case. Another thread may change what no variable or constant holds. */
  private static boolean isSettled(Expression test, Choice c) {
    return !c.negated && Code.bare(test) instanceof InfixExpression i && !i.hasExtendedOperands() && (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS) && isPlain(i.getLeftOperand()) && isPlain(i.getRightOperand()) && (LayoutHelp.same(i.getLeftOperand(), c.yes) && LayoutHelp.same(i.getRightOperand(), c.no) || LayoutHelp.same(i.getLeftOperand(), c.no) && LayoutHelp.same(i.getRightOperand(), c.yes));
  }
  private static boolean reads(Expression code, Expression target) { return Code.variable(target) == null || !Code.uses(code, Code.variable(target)).isEmpty(); }
  /** A value that stays the same while the condition is computed. */
  private static boolean isPlain(Expression whole) {
    Expression e = Code.bare(whole); if (e instanceof ArrayInitializer a) { for (Object x : a.expressions()) if (!isPlain((Expression) x)) return false; return true; } if (e instanceof PrefixExpression p) return Code.bare(p.getOperand()) instanceof NumberLiteral;
    if (e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof TextBlock || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral || e instanceof InfixExpression && e.resolveConstantExpressionValue() != null) return true;
    if (e instanceof MethodInvocation m && m.resolveMethodBinding() != null) return m.arguments().isEmpty() && m.getName().getIdentifier().startsWith("empty") && "java.util.Collections".equals(Code.name(m.resolveMethodBinding().getDeclaringClass())); IVariableBinding v = e instanceof Name || e instanceof FieldAccess ? Code.variable(e) : null; return v != null && (!v.isField() || Modifier.isFinal(v.getModifiers()) && v.getDeclaringClass() != null && (Modifier.isStatic(v.getModifiers()) || v.getConstantValue() != null || e instanceof SimpleName || e instanceof FieldAccess a && a.getExpression() instanceof ThisExpression || ((CompilationUnit) e.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f && f.getInitializer() != null && isPlain(f.getInitializer())));
  }
  /** A value for one side of ?: that keeps its own type there. */
  private String value(Expression e, Expression other, ITypeBinding wanted) {
    ITypeBinding t = Code.type(e), o = Code.type(other); Expression own = Code.bare(e); if (own instanceof ArrayInitializer && t != null) return "new " + LayoutTypes.text(t, e) + r.text(own);
    if (t != null && o != null && t.isPrimitive() && !o.isPrimitive() && !o.isNullType() && !wanted.isPrimitive()) return Code.boxed(t) + ".valueOf(" + r.text(own) + ")"; if (own instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty() && t != null && LayoutTypes.isNamed(t)) return "new " + LayoutTypes.text(t, e) + r.text(Code.end(p), Code.end(own)); return LayoutCode.in(r, e, 3);
  }
  private Choice choice(Statement yes, Statement no) {
    if (yes instanceof ReturnStatement a && no instanceof ReturnStatement b) return new Choice(a.getExpression(), b.getExpression(), wanted(yes), "return ", ";", false); if (yes instanceof YieldStatement a && no instanceof YieldStatement b) return new Choice(a.getExpression(), b.getExpression(), Code.type((Expression) Code.around(yes, SwitchExpression.class)), "yield ", ";", false);
    Assignment x = assignment(yes), y = assignment(no);
    if (x != null && y != null) {
      Assignment.Operator o = x.getOperator(); if (!LayoutHelp.same(x.getLeftHandSide(), y.getLeftHandSide())) return null; boolean isOpposite = o == Assignment.Operator.PLUS_ASSIGN && y.getOperator() == Assignment.Operator.MINUS_ASSIGN || o == Assignment.Operator.MINUS_ASSIGN && y.getOperator() == Assignment.Operator.PLUS_ASSIGN; if (y.getOperator() != o && (!isOpposite || !Code.isNumber(Code.type(x.getLeftHandSide())))) return null;
      return new Choice(x.getRightHandSide(), y.getRightHandSide(), Code.type(x.getLeftHandSide()), r.text(x.getLeftHandSide()) + " " + o + " ", ";", isOpposite);
    }
    if (Code.expression(yes) instanceof SuperMethodInvocation a && Code.expression(no) instanceof SuperMethodInvocation b) return LayoutHelp.same(a.getName(), b.getName()) && (a.getQualifier() == null ? b.getQualifier() == null : b.getQualifier() != null && Code.same(a.getQualifier(), b.getQualifier())) ? choice(a, a.arguments(), b.arguments(), a.resolveMethodBinding(), b.resolveMethodBinding()) : null;
    if (!(Code.expression(yes) instanceof MethodInvocation a && Code.expression(no) instanceof MethodInvocation b) || !a.getName().getIdentifier().equals(b.getName().getIdentifier())) return null; Expression p = a.getExpression() instanceof ThisExpression ? null : a.getExpression(), q = b.getExpression() instanceof ThisExpression ? null : b.getExpression(); if (p == null ? q != null : q == null || !Code.same(p, q)) return null; return choice(a, a.arguments(), b.arguments(), a.resolveMethodBinding(), b.resolveMethodBinding());
  }
  /** Two calls that differ in one argument. */
  private Choice choice(Expression whole, List<?> a, List<?> b, IMethodBinding m, IMethodBinding same) {
    if (a.size() != b.size() || m == null || !m.isEqualTo(same)) return null; int at = -1; for (int i = 0; i < a.size(); i++) if (!Code.same((ASTNode) a.get(i), (ASTNode) b.get(i))) { if (at >= 0) return null; at = i; } if (at < 0) return null;
    ITypeBinding[] all = m.getParameterTypes(); boolean isLast = m.isVarargs() && at >= all.length - 1; Expression arg = (Expression) a.get(at); return new Choice(arg, (Expression) b.get(at), isLast ? all[all.length - 1].getComponentType() : all[at], r.text(whole.getStartPosition(), arg.getStartPosition()), r.text(Code.end(arg), Code.end(whole)) + ";", false);
  }
  /** The type of what a "return" returns. */
  static ITypeBinding wanted(ASTNode at) {
    for (ASTNode up = at; up != null; up = up.getParent()) if (up instanceof MethodDeclaration m) return m.resolveBinding() == null ? null : m.resolveBinding().getReturnType(); else if (up instanceof LambdaExpression l) return l.resolveMethodBinding() != null ? l.resolveMethodBinding().getReturnType() : null; return null;
  }
}
