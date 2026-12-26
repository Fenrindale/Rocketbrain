import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** The texts that take the place of an expression: with the parentheses they need, turned around, and without losing a comment. */
final class ExpressionText {
  // How tight an expression holds together, the tightest first.
  static final int CLOSED = 0, POSTFIX = 1, PREFIX = 2, TIMES = 3, PLUS = 4, SHIFT = 5, ORDER = 6, EQUAL = 7, AND = 8, XOR = 9, OR = 10, BOTH = 11, EITHER = 12, CHOICE = 13, SET = 14, ALL = 15;
  /** A text and how tight it holds together. */
  record Part(String text, int rank) {
    /** As an operand of something that holds together as tight as "most". */
    String in(int most) { return rank > most ? "(" + text + ")" : text; }
  }
  private final Report r;
  ExpressionText(Report report) { r = report; }

  static int rank(InfixExpression.Operator op) {
    return switch (op.toString()) { case "*", "/", "%" -> TIMES; case "+", "-" -> PLUS; case "<<", ">>", ">>>" -> SHIFT; case "==", "!=" -> EQUAL; case "&" -> AND; case "^" -> XOR; case "|" -> OR; case "&&" -> BOTH; case "||" -> EITHER; default -> ORDER; };
  }
  static int rank(Expression e) {
    return e instanceof InfixExpression i ? rank(i.getOperator()) : e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression ? ORDER : e instanceof ConditionalExpression ? CHOICE : e instanceof Assignment ? SET : e instanceof LambdaExpression ? ALL
      : e instanceof PostfixExpression ? POSTFIX : e instanceof PrefixExpression || e instanceof CastExpression || e instanceof SwitchExpression ? PREFIX : CLOSED;
  }
  Part of(Expression e) { return new Part(r.text(e), rank(e)); }
  /** Without the parentheses around it. */
  Part bare(Expression e) { return of(Code.bare(e)); }
  /** With a dot behind it. */
  String before(Expression e) { return e instanceof ParenthesizedExpression ? r.text(e) : of(e).in(POSTFIX); }

  /** The text of a literal, null for a broken one. The compiler joins neighbouring ones, and then knows no value for each of them. */
  static String value(Expression literal) {
    if (Code.string(literal) instanceof String known) return known;
    try { return literal instanceof StringLiteral s ? s.getLiteralValue() : literal instanceof TextBlock t ? t.getLiteralValue() : literal instanceof CharacterLiteral c ? LanguageTexts.value(c) : null; } catch (IllegalArgumentException broken) { return null; }
  }
  /** Whether an infix expression is only the beginning of a longer one. */
  static boolean isBeginning(InfixExpression n) { return n.getParent() instanceof InfixExpression up && up.getLeftOperand() == n && up.getOperator() == n.getOperator(); }
  static String turned(String sign) { return switch (sign) { case "==" -> "!="; case "!=" -> "=="; case "<" -> ">="; case ">=" -> "<"; case ">" -> "<="; case "<=" -> ">"; default -> null; }; }

  /** The opposite of a condition. */
  Part not(Expression e) {
    if (e instanceof ParenthesizedExpression p) return not(p.getExpression());
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return bare(p.getOperand());
    if (e instanceof BooleanLiteral b) return new Part(String.valueOf(!b.booleanValue()), CLOSED);
    if (e instanceof ConditionalExpression c) return new Part(r.text(c.getExpression()) + " ? " + not(c.getThenExpression()).in(CHOICE) + " : " + not(c.getElseExpression()).in(CHOICE), CHOICE);
    if (e instanceof InfixExpression i) {
      String sign = i.getOperator().toString(), other = turned(sign); List<Expression> all = Common.operands(i);
      if (sign.equals("&&") || sign.equals("||")) {
        boolean and = sign.equals("&&"); StringBuilder out = new StringBuilder(); int most = and ? EITHER : BOTH;
        for (Expression item : all) out.append(out.isEmpty() ? "" : and ? " || " : " && ").append(item instanceof ParenthesizedExpression && rank(Code.bare(item)) >= BOTH ? "(" + not(item).text() + ")" : not(item).in(most)); return new Part(out.toString(), most);
      }
      // A comparison of floating-point numbers has no opposite: NaN is neither less nor more.
      if (other != null && all.size() == 2 && (rank(i) == EQUAL || !Code.isFloating(Code.type(all.get(0))) && !Code.isFloating(Code.type(all.get(1))) && !Code.is(Code.type(all.get(0)), "java.lang.Double", "java.lang.Float") && !Code.is(Code.type(all.get(1)), "java.lang.Double", "java.lang.Float"))) return new Part(r.text(all.get(0)) + " " + other + " " + r.text(all.get(1)), rank(i));
    }
    return new Part("!" + (e instanceof CastExpression ? "(" + r.text(e) + ")" : of(e).in(PREFIX)), PREFIX);
  }

  /** The text for the name of a fix, with "..." for what calls are given. */
  String shown(Expression e) {
    StringBuilder out = new StringBuilder(); int[] at = { e.getStartPosition() };
    e.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { if (n.arguments().isEmpty()) return true; if (n.getExpression() != null) n.getExpression().accept(this); int from = ((ASTNode) n.arguments().get(0)).getStartPosition(); out.append(plain(at[0], from)).append("..."); at[0] = Code.end(n) - 1; return false; } });
    return out.append(plain(at[0], Code.end(e))).toString().replaceAll("\\s+", " ");
  }
  /** The text between two places without its comments. */
  private String plain(int from, int to) { StringBuilder out = new StringBuilder(); for (Comment item : lost(from, to, "")) { out.append(r.text(from, item.getStartPosition()).stripTrailing()); from = Code.end(item); } return out.append(r.text(from, to)).toString(); }
  /** Whether something takes the value. */
  static boolean isUsed(Expression n) { ASTNode at = Code.outmost(n), up = at.getParent(); return Code.isUsed(n) && !(up instanceof ForStatement f && f.getExpression() != at); }
  static String said(String text) { text = text.replaceAll("\\s+", " "); return text.length() > 60 ? text.substring(0, 57) + "..." : text; }
  /** How loose an expression may be at the place of another without parentheses. */
  static int room(Expression e) {
    ASTNode up = e.getParent();
    if (up instanceof InfixExpression i) return rank(i.getOperator()) - (i.getLeftOperand() == e || Set.of("&&", "||", "&", "|", "^").contains(i.getOperator().toString()) ? 0 : 1);
    if (up instanceof PrefixExpression || up instanceof CastExpression) return PREFIX; if (up instanceof PostfixExpression) return CLOSED; if (up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression) return ORDER;
    if (up instanceof ConditionalExpression c) return c.getExpression() == e ? EITHER : CHOICE; return up instanceof MethodInvocation m && m.getExpression() == e || up instanceof FieldAccess || up instanceof ArrayAccess a && a.getArray() == e || up instanceof ExpressionMethodReference ? POSTFIX : ALL;
  }
  /** Where the operator stands between two operands. */
  int sign(Expression left, Expression right, String sign) {
    int at = Code.end(left); while (at < right.getStartPosition()) { int now = at; Comment over = comments().stream().filter(item -> item.getStartPosition() == now).findFirst().orElse(null); if (over != null) at = Code.end(over); else if (r.text.startsWith(sign, at)) return at; else at++; }
    return Code.end(left);
  }
  /** Takes away an expression whose value nobody wants, with the statement around it. Its comments stay. False where it can't go. */
  boolean remove(Report.Problem problem, String name, Expression n) {
    ASTNode up = n.getParent(); if (isUsed(n)) return false;
    if (up instanceof ForStatement f) {
      List<?> all = f.initializers().contains(n) ? f.initializers() : f.updaters(); int at = all.indexOf(n); if (all.size() == 1) put(problem, name, n, "");
      else problem.fix(name, at > 0 ? Code.end((ASTNode) all.get(at - 1)) : n.getStartPosition(), at > 0 ? Code.end(n) : ((ASTNode) all.get(1)).getStartPosition(), ""); return true;
    }
    if (up instanceof LambdaExpression) { put(problem, name, n, "{}"); return true; } if (!(up instanceof Statement own)) return false;
    StringBuilder notes = new StringBuilder(); for (Comment item : lost(up.getStartPosition(), Code.end(up), "")) notes.append(r.text(item)).append(item.isLineComment() ? r.line(up.getStartPosition()) : " ");
    if (up.getParent() instanceof IfStatement i && i.getElseStatement() == up && notes.isEmpty()) problem.fix(name, Code.end(i.getThenStatement()), Code.end(up), "");
    else if (up instanceof YieldStatement || Code.siblings(own).isEmpty()) problem.fix(name, up, "{" + (notes.isEmpty() ? "" : " " + notes.toString().stripTrailing()) + r.line(up.getParent().getStartPosition()) + "}");
    else if (!notes.isEmpty()) problem.fix(name, up, notes.toString().stripTrailing() + (notes.toString().endsWith(" ") ? "" : r.line(up.getStartPosition()))); else { int[] line = wholeLine(up); problem.fix(name, line[0], line[1], ""); }
    return true;
  }
  /** A statement with the rest of its line, when nothing else stands there. */
  int[] wholeLine(ASTNode n) {
    int from = n.getStartPosition(), to = Code.end(n); while (from > 0 && (r.text.charAt(from - 1) == ' ' || r.text.charAt(from - 1) == '\t')) from--; while (to < r.text.length() && (r.text.charAt(to) == ' ' || r.text.charAt(to) == '\t' || r.text.charAt(to) == '\r')) to++;
    return from > 0 && r.text.charAt(from - 1) == '\n' && to < r.text.length() && r.text.charAt(to) == '\n' ? new int[] { from, to + 1 } : new int[] { n.getStartPosition(), Code.end(n) };
  }

  static boolean isVar(VariableDeclaration v) { return v.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() || v.getParent() instanceof VariableDeclarationExpression e && e.getType().isVar(); }
  /** The type of a value itself. Handed to a method that takes any object, c ? "a" : "b" has the type of the parameter. */
  static ITypeBinding type(Expression e) {
    ITypeBinding t = Code.type(e); if (!(Code.bare(e) instanceof ConditionalExpression c) || t != null && t.isPrimitive()) return t; ITypeBinding one = type(c.getThenExpression()), other = type(c.getElseExpression());
    return one == null || other == null || one.isPrimitive() || other.isPrimitive() ? t : one.isNullType() || one.isEqualTo(other) ? other : other.isNullType() ? one : t;
  }
  /** What the method or the lambda around a place has to give. */
  static ITypeBinding result(ASTNode n) { ASTNode body = n instanceof LambdaExpression ? n : Code.body(n); if (body instanceof MethodDeclaration m) return m.resolveBinding() == null ? null : m.resolveBinding().getReturnType(); IMethodBinding single = body instanceof LambdaExpression l ? Code.single(l.resolveTypeBinding()) : null; return single == null ? null : single.getReturnType(); }
  /** The type of the parameter that an argument is for. */
  static ITypeBinding parameter(ASTNode call, ASTNode argument) { return parameter(call instanceof MethodInvocation i ? i.resolveMethodBinding() : call instanceof ClassInstanceCreation c ? c.resolveConstructorBinding() : Code.method(call), call, argument); }
  static ITypeBinding parameter(IMethodBinding m, ASTNode call, ASTNode argument) {
    List<?> arguments = call instanceof MethodInvocation i ? i.arguments() : call instanceof ClassInstanceCreation c ? c.arguments() : call instanceof SuperMethodInvocation s ? s.arguments() : call instanceof ConstructorInvocation t ? t.arguments() : call instanceof SuperConstructorInvocation u ? u.arguments() : List.of(); int number = arguments.indexOf(argument);
    if (number < 0 || m == null) return null; ITypeBinding[] all = m.getParameterTypes(); if (m.isVarargs() && number >= all.length - 1) return all[all.length - 1].getComponentType(); return number < all.length ? all[number] : null;
  }

  // ---- fixes
  /** Another text for an expression. The comments it leaves out go in front of the statement. */
  Report.Problem put(Report.Problem problem, String name, ASTNode node, String text) { return put(problem, name, node, node.getStartPosition(), Code.end(node), text); }
  Report.Problem put(Report.Problem problem, String name, ASTNode node, int from, int to, String text) {
    if (text == null) return problem; List<Comment> lost = lost(from, to, text); if (lost.isEmpty()) return problem.fix(name, from, to, text);
    ASTNode place = anchor(node); int at = place.getStartPosition(); boolean inline = place instanceof Expression; StringBuilder out = new StringBuilder();
    for (Comment item : lost) out.append(r.text(item)).append(inline && !item.isLineComment() ? " " : r.line(at));
    return at == from ? problem.fix(name, from, to, out + text) : problem.fix(name, at, at, out.toString()).fix(name, from, to, text);
  }
  private List<Comment> comments;
  private List<Comment> comments() { if (comments == null) { comments = new ArrayList<>(); for (Object item : r.unit.getCommentList()) comments.add((Comment) item); } return comments; }
  /** The comments between two places that a text doesn't have. */
  List<Comment> lost(int from, int to, String text) {
    List<Comment> lost = new ArrayList<>(); int at = 0;
    for (Comment item : comments()) if (item.getStartPosition() >= from && Code.end(item) <= to) { String own = r.text(item); int next = text.indexOf(own, at); if (next >= 0) at = next + own.length(); else lost.add(item); }
    return lost;
  }
  boolean hasComment(ASTNode in) { return !lost(in.getStartPosition(), Code.end(in), "").isEmpty(); }
  /** Where a comment goes that stood in an expression: the statement, the field or the body of the lambda around it. */
  static ASTNode anchor(ASTNode n) {
    for (ASTNode at = n, up = n.getParent(); up != null; at = up, up = up.getParent()) {
      if (at instanceof Expression && (up instanceof LambdaExpression l && l.getBody() == at || up instanceof ExpressionStatement && up.getParent() instanceof SwitchExpression)) return at;
      if (at instanceof VariableDeclarationFragment && up instanceof FieldDeclaration f) return f.fragments().get(0) == at ? f : at;
      if (at instanceof Statement) return up instanceof IfStatement ? up : at; if (at instanceof BodyDeclaration) return at;
    }
    return n;
  }

  // ---- the same expression
  /** Whether two expressions mean the same: a + b is b + a, this.x is x, and parentheses don't count. */
  static boolean same(ASTNode a, ASTNode b) {
    if (a instanceof Expression x) a = Code.bare(x);
    if (b instanceof Expression y) b = Code.bare(y);
    if (a == null || b == null) return a == b; if (a instanceof LambdaExpression x) return b instanceof LambdaExpression y && x.parameters().size() == y.parameters().size() && same(body(x), body(y)); if (a instanceof CastExpression c && (Code.bare(c.getExpression()) instanceof LambdaExpression || Code.bare(c.getExpression()) instanceof MethodReference)) return false;
    IVariableBinding v = isUse(a) ? Code.variable((Expression) a) : null, w = isUse(b) ? Code.variable((Expression) b) : null;
    if (isUse(a) && a instanceof SimpleName unknown && unknown.resolveBinding() == null) return false; if (v != null || w != null) return v != null && w != null && v.isEqualTo(w) && (!v.isField() || Modifier.isStatic(v.getModifiers()) || same(owner(a), owner(b)) || owner(a) instanceof ThisExpression t && isOuter(b, v, t) || owner(b) instanceof ThisExpression o && isOuter(a, v, o));
    if (a instanceof Name && b instanceof Name && Code.type((Expression) a) != null && isType(a) && isType(b)) return Code.type((Expression) a).isEqualTo(Code.type((Expression) b)); if ((a instanceof StringLiteral || a instanceof TextBlock) && (b instanceof StringLiteral || b instanceof TextBlock)) return value((Expression) a) instanceof String one && one.equals(value((Expression) b));
    if (a.getNodeType() != b.getNodeType()) return false; if (a instanceof SimpleName x && b instanceof SimpleName y && x.isDeclaration() && y.isDeclaration()) return x.resolveBinding() instanceof IVariableBinding && y.resolveBinding() instanceof IVariableBinding || x.getIdentifier().equals(y.getIdentifier());
    if (a instanceof NumberLiteral x && b instanceof NumberLiteral y) return x.resolveConstantExpressionValue() == null ? x.getToken().equals(y.getToken()) : x.resolveConstantExpressionValue().equals(y.resolveConstantExpressionValue());
    if (a instanceof ThisExpression x && b instanceof ThisExpression y) return Code.type(x) != null && Code.type(x).isEqualTo(Code.type(y)); if (a instanceof TypePattern x && b instanceof TypePattern y && x.getPatternVariable2() instanceof SingleVariableDeclaration p && y.getPatternVariable2() instanceof SingleVariableDeclaration q) return same(p.getType(), q.getType()); if (a instanceof CharacterLiteral x && b instanceof CharacterLiteral y) return value(x) instanceof String one && one.equals(value(y));
    if (a instanceof MethodInvocation x && b instanceof MethodInvocation y) {
      IMethodBinding m = x.resolveMethodBinding(), o = y.resolveMethodBinding(); if (m == null || o == null || !m.getMethodDeclaration().isEqualTo(o.getMethodDeclaration()) || !all(x.arguments(), y.arguments())) return false;
      return Modifier.isStatic(m.getModifiers()) || same(plain(x.getExpression()), plain(y.getExpression()));
    }
    if (a instanceof InfixExpression x && b instanceof InfixExpression y) {
      List<Expression> all = Common.operands(x), other = Common.operands(y); String sign = x.getOperator().toString(), its = y.getOperator().toString(); if (all.size() != other.size()) return false; if (sign.equals(its) && all(all, other)) return true;
      if (all.size() != 2 || !its.equals(Common.mirrored(sign)) || !same(all.get(0), other.get(1)) || !same(all.get(1), other.get(0))) return false;
      return switch (sign) { case "+" -> !Code.isString(x); case "*", "&", "|", "^", "==", "!=", "<", ">", "<=", ">=" -> true; default -> false; };
    }
    for (Object item : a.structuralPropertiesForType()) {
      StructuralPropertyDescriptor own = (StructuralPropertyDescriptor) item; if (own.getId().equals("javadoc") || own.getId().equals("typeArguments") && a instanceof MethodReference) continue; if (own.getId().equals("qualifier") && isAbove(a) && isAbove(b)) continue; Object x = a.getStructuralProperty(own), y = b.getStructuralProperty(own);
      if (own.isSimpleProperty() ? !java.util.Objects.equals(x, y) : own.isChildProperty() ? !same((ASTNode) x, (ASTNode) y) : !all((List<?>) x, (List<?>) y)) return false;
    }
    return true;
  }
  private static boolean isType(ASTNode name) { return ((Name) name).resolveBinding() instanceof ITypeBinding; }
  private static ASTNode body(LambdaExpression n) { Expression only = ExpressionLambdas.only(n.getBody()); return only == null ? n.getBody() : only; }
  private static boolean isUse(ASTNode n) { return n instanceof Expression && !(n instanceof SimpleName s && s.isDeclaration()); }
  private static boolean all(List<?> a, List<?> b) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!same((ASTNode) a.get(i), (ASTNode) b.get(i))) return false; return true; }
  /** What stands in front of the dot of a field: nothing for "this". */
  private static Expression owner(ASTNode n) { return plain(n instanceof FieldAccess f ? f.getExpression() : n instanceof QualifiedName q ? q.getQualifier() : null); }
  /** Whether a plain name in an inner class means the field of the outer object that is named. */
  private static boolean isOuter(ASTNode n, IVariableBinding v, ThisExpression outer) { ITypeBinding in = ExpressionReferences.around(n); while (in != null && !Code.isA(in, Code.name(v.getDeclaringClass()))) in = in.getDeclaringClass(); return n instanceof SimpleName && in != null && in.isEqualTo(Code.type(outer)); }
  private static Expression plain(Expression e) { e = Code.bare(e); return e instanceof ThisExpression t && (t.getQualifier() == null || isOwn(t)) ? null : e; }
  /** Outer.this in Outer itself. */
  private static boolean isOwn(ThisExpression t) { ASTNode at = t; while (at != null && !(at instanceof AbstractTypeDeclaration) && !(at instanceof AnonymousClassDeclaration)) at = at.getParent(); return at instanceof AbstractTypeDeclaration d && d.resolveBinding() != null && d.resolveBinding().isEqualTo(t.getQualifier().resolveBinding()); }
  /** super.call(), and Own.super.call() in Own itself. */
  private static boolean isAbove(ASTNode n) {
    if (!(n instanceof SuperMethodInvocation) && !(n instanceof SuperMethodReference)) return false; Name of = n instanceof SuperMethodInvocation m ? m.getQualifier() : ((SuperMethodReference) n).getQualifier(); return of == null || of.resolveBinding() != null && of.resolveBinding().isEqualTo(ExpressionReferences.around(n));
  }
  /** Whether one condition is the opposite of another. */
  static boolean isOpposite(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b);
    if (a instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return same(p.getOperand(), b) && !(b instanceof PrefixExpression);
    if (b instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return same(p.getOperand(), a);
    return a instanceof InfixExpression x && b instanceof InfixExpression y && Common.operands(x).size() == 2 && y.getOperator().toString().equals(turned(x.getOperator().toString())) && !Code.isFloating(Code.type(x.getLeftOperand())) && !Code.isFloating(Code.type(x.getRightOperand())) && all(Common.operands(x), Common.operands(y));
  }
}
