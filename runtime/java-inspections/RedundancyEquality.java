import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** a <= 0 where a is never below 0: the numbers an expression can be, as far as the method itself shows them. */
final class RedundancyEquality {
  private final Report r; private final RedundancyPurity purity; private static final String ID = "NonStrictComparisonCanBeEquality"; private static final long LAST = Integer.MAX_VALUE;
  RedundancyEquality(RedundancyCode code, RedundancyPurity purity) { r = code.r; this.purity = purity; }

  void compare(InfixExpression n) {
    boolean most = n.getOperator() == InfixExpression.Operator.LESS_EQUALS; if (!r.on(ID) || !most && n.getOperator() != InfixExpression.Operator.GREATER_EQUALS || n.hasExtendedOperands()) return;
    if (n.getLeftOperand() instanceof ParenthesizedExpression || n.getRightOperand() instanceof ParenthesizedExpression) return; Expression of = n.getLeftOperand(); Long limit = Code.whole(n.getRightOperand()); if (limit == null) { of = n.getRightOperand(); limit = Code.whole(n.getLeftOperand()); most = !most; } if (limit == null || Code.whole(of) != null || isMixed(n)) return; long[] in = range(of, 0); if (in == null || in[most ? 0 : 1] != limit || in[0] == in[1]) return;
    int at = Code.end(n.getLeftOperand()); String sign = n.getOperator().toString(); while (!r.text.startsWith(sign, at) || isComment(at)) if (++at >= n.getRightOperand().getStartPosition()) return;
    r.add(ID, at, at + 2, "Only the equal value passes this comparison: the other side is never " + (most ? "smaller" : "greater")).fix("Replace with '=='", at, at + 2, "==");
  }
  /** A long beside an int: what is known of the one says nothing about the other. */
  private static boolean isMixed(InfixExpression n) { return Code.isPrimitive(Code.type(n.getLeftOperand()), "long") != Code.isPrimitive(Code.type(n.getRightOperand()), "long"); }
  private boolean isComment(int at) { for (Object c : r.unit.getCommentList()) if (((ASTNode) c).getStartPosition() <= at && Code.end((ASTNode) c) > at) return true; return false; }

  /** The first and the last number an expression can be where it stands; null when that isn't sure. */
  private long[] range(Expression e, int depth) {
    e = Code.bare(e); long[] type = type(Code.type(e)); Long value = Code.whole(e); if (value != null) return new long[] { value, value }; if (type == null || depth > 6) return type; long[] own = type; Expression of = counted(e); IVariableBinding v = of == null && (e instanceof Name || e instanceof FieldAccess) ? Code.variable(e) : null;
    ForStatement counts = v != null && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getParent().getParent() instanceof ForStatement f ? f : null; if (counts != null) { long[] from = isCounter(counts, v) ? range(((VariableDeclaration) r.unit.findDeclaringNode(v)).getInitializer(), depth + 1) : null; if (from != null) own = new long[] { from[0], type[1] }; }
    else if (v != null && !v.isField()) own = before(e, v, type, depth + 1);
    else if (of != null) { if (isKnown(of, e)) return null; own = new long[] { 0, LAST }; }
    else if (e instanceof ConditionalExpression c) { long[] a = range(c.getThenExpression(), depth + 1), b = range(c.getElseExpression(), depth + 1); own = a == null || b == null ? null : new long[] { Math.min(a[0], b[0]), Math.max(a[1], b[1]) }; }
    else if (e instanceof InfixExpression i && !i.hasExtendedOperands()) own = worked(i, type, depth); else if (e instanceof MethodInvocation m) own = given(m, type, depth);
    if (own == null) return null; long[] left = { Math.max(own[0], type[0]), Math.min(own[1], type[1]) }; Expression asked = v != null ? e : of; IVariableBinding name = Code.variable(asked); ASTNode body = body(e); if (name == null || body == null) return left;
    if (name.isField() && (Modifier.isVolatile(name.getModifiers()) || !isNear(asked) || body instanceof Initializer || Code.uses(body, name).stream().anyMatch(use -> Code.isWritten(use) && use.getStartPosition() < here(asked)))) return left;
    boolean isList = of != null && !Code.is(Code.type(of), "java.lang.String") && !Code.type(of).isArray(); if (isList && isLonger(e, of)) return null; List<ASTNode> calls = isList || name.isField() && !Modifier.isFinal(name.getModifiers()) ? calls(body, asked) : List.of(); boolean[] sure = { true }; Expression here = e;
    // Twice: what a later condition says can make an earlier one say more.
    for (int i = 0; i < 2; i++) RedundancyCasts.known(e, (condition, holds) -> { if (!(name.isField() && Code.around(condition, LambdaExpression.class) != Code.around(here, LambdaExpression.class)) && !RedundancyCasts.isChanged(body, name, condition, here, false) && calls.stream().noneMatch(call -> RedundancyCasts.isBetween(call, condition, here))) sure[0] &= narrow(condition, holds, here, name, left, counts != null, depth + 1) && !(condition.getParent() instanceof DoStatement again && Common.isWrittenIn(again, name)); return false; }); return sure[0] && left[0] <= left[1] ? left : null;
  }
  private static int here(Expression e) { return e.getStartPosition(); }
  /** Whether a field is one of this object, of a class or of an object that a variable holds. */
  private static boolean isNear(Expression field) { if (Code.own(field) != null || Modifier.isStatic(Code.variable(field).getModifiers())) return true; Expression of = field instanceof QualifiedName q ? q.getQualifier() : field instanceof FieldAccess f ? Code.bare(f.getExpression()) : null; return of instanceof SimpleName && Code.variable(of) instanceof IVariableBinding v && v.isEffectivelyFinal(); }
  /** The calls of a method that could change a field or the size of a collection. A collection that is made here and given to nobody only changes itself. */
  private List<ASTNode> calls(ASTNode body, Expression of) {
    IVariableBinding v = Code.variable(of); boolean isOwn = !v.isField() && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && Code.bare(d.getInitializer()) instanceof ClassInstanceCreation && Code.uses(body, v).stream().allMatch(use -> use.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY); List<ASTNode> all = new ArrayList<>();
    body.accept(new ASTVisitor() {
      @Override public boolean visit(LambdaExpression n) { return Common.isIn(of, n); } @Override public boolean visit(AnonymousClassDeclaration n) { return Common.isIn(of, n); } @Override public boolean visit(TypeDeclarationStatement n) { return Common.isIn(of, n); }
      @Override public boolean visit(MethodInvocation n) { if (isOwn ? RedundancyCode.same(n.getExpression(), of) && !isKept(n) : !isKept(n)) all.add(n); return true; } @Override public boolean visit(SuperMethodInvocation n) { if (!isOwn) all.add(n); return true; }
      @Override public boolean visit(ClassInstanceCreation n) { ITypeBinding type = n.getType().resolveBinding(); if (!isOwn && type != null && !Code.name(type).startsWith("java.")) all.add(n); return true; }
    }); return all;
  }
  private boolean isKept(MethodInvocation m) { return purity.isPure(m) && !isOpen(m.resolveMethodBinding()) || Code.calls(m, "java.util.List", "set"); }
  /** Whether another class could do something else in a method of a source. */
  private static boolean isOpen(IMethodBinding b) { ITypeBinding in = b.getDeclaringClass(); return in.isFromSource() && !in.isRecord() && !Modifier.isFinal(in.getModifiers()) && (b.getModifiers() & (Modifier.STATIC | Modifier.FINAL | Modifier.PRIVATE)) == 0; }
  /** Whether something was put in a list right before. */
  private static boolean isLonger(Expression e, Expression of) {
    for (ASTNode at = e; at != null && !(at instanceof BodyDeclaration); at = at.getParent()) if (at instanceof Statement s) for (Statement one : Code.siblings(s)) { if (one == s) break; if (Code.expression(one) instanceof MethodInvocation m && Code.calls(m, "java.util.List", "add") && RedundancyCode.same(m.getExpression(), of)) return true; } return false;
  }
  /** What the statements before a place gave a local variable: its last value, and those of conditions on the way. */
  private long[] before(Expression e, IVariableBinding v, long[] type, int depth) {
    List<long[]> values = new ArrayList<>(); long[] limits = type.clone(); ASTNode at = e;
    for (ASTNode up = at.getParent(); up != null && !(at instanceof BodyDeclaration); at = up, up = up.getParent()) {
      if (Code.isLoop(up) && Common.isWrittenIn(up, v) || at instanceof Expression && at != e && Common.isWrittenIn(at, v)) return type; if (!(at instanceof Statement s)) continue; List<Statement> all = Code.siblings(s);
      for (int i = all.indexOf(s) - 1; i >= 0; i--) { Way way = way(all.get(i), e, v, values, limits, depth); if (way == Way.UNKNOWN) return type; if (way == Way.SET) return all(values); }
    } values.add(limits); return all(values);
  }
  /** Whether a statement leaves a variable alone, sets it on some ways or on all, or does something else to it. */
  private enum Way { SAME, SOME, SET, UNKNOWN }
  private Way way(Statement s, Expression e, IVariableBinding v, List<long[]> values, long[] limits, int depth) {
    if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) if (((VariableDeclarationFragment) f).resolveBinding() instanceof IVariableBinding b && b.isEqualTo(v)) return set(((VariableDeclarationFragment) f).getInitializer(), v, values, limits, depth);
    if (!Common.isWrittenIn(s, v)) return Way.SAME; if (Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof SimpleName n && v.isEqualTo(Code.variable(n)) && !Common.isWrittenIn(a.getRightHandSide(), v)) return set(a.getRightHandSide(), v, values, limits, depth);
    if (s instanceof Block b) { Way found = Way.SAME; for (int i = b.statements().size() - 1; i >= 0; i--) { Way one = way((Statement) b.statements().get(i), e, v, values, limits, depth); if (one == Way.SET || one == Way.UNKNOWN) return one; if (one == Way.SOME) found = one; } return found; }
    if (!(s instanceof IfStatement i) || Common.isWrittenIn(i.getExpression(), v)) return Way.UNKNOWN; Way then = Code.leaves(i.getThenStatement()) ? Way.SET : way(i.getThenStatement(), e, v, values, limits, depth), other = i.getElseStatement() == null ? Way.SAME : Code.leaves(i.getElseStatement()) ? Way.SET : way(i.getElseStatement(), e, v, values, limits, depth);
    if (then == Way.UNKNOWN || other == Way.UNKNOWN) return Way.UNKNOWN; if (then == Way.SET && other == Way.SET) return Way.SET; if (then == Way.SET && other == Way.SAME && Code.bare(i.getExpression()) instanceof InfixExpression test && (RedundancyCode.same(test.getLeftOperand(), e) || RedundancyCode.same(test.getRightOperand(), e))) narrow(test, false, e, v, limits, false, depth); return Way.SOME;
  }
  private Way set(Expression value, IVariableBinding v, List<long[]> values, long[] limits, int depth) {
    // From int to long, what is known of the number is lost.
    long[] in = value == null || Code.isPrimitive(v.getType(), "long") && !Code.isPrimitive(Code.type(value), "long") && Code.whole(value) == null ? null : range(value, depth); if (in == null) return Way.UNKNOWN; in = new long[] { Math.max(in[0], limits[0]), Math.min(in[1], limits[1]) }; if (in[0] <= in[1]) values.add(in); return Way.SET;
  }
  private static long[] all(List<long[]> values) { if (values.isEmpty()) return null; long[] all = values.get(0).clone(); for (long[] one : values) { all[0] = Math.min(all[0], one[0]); all[1] = Math.max(all[1], one[1]); } return all; }
  private static ASTNode body(ASTNode n) { while (n != null && !(n instanceof BodyDeclaration)) n = n.getParent(); return n; }
  private static long[] type(ITypeBinding t) {
    return t == null ? null : switch (t.isPrimitive() ? Code.boxed(t) : "") { case "Integer" -> new long[] { Integer.MIN_VALUE, LAST }; case "Long" -> new long[] { Long.MIN_VALUE, Long.MAX_VALUE }; case "Short" -> new long[] { Short.MIN_VALUE, Short.MAX_VALUE }; case "Byte" -> new long[] { Byte.MIN_VALUE, Byte.MAX_VALUE }; case "Character" -> new long[] { 0, Character.MAX_VALUE }; default -> null; };
  }
  /** What a text, an array or a collection is asked for its size; null for other questions. */
  private static Expression counted(Expression e) {
    if (e instanceof MethodInvocation m) return m.getExpression() != null && m.arguments().isEmpty() && (Code.calls(m, "java.lang.String", "length") || Code.is(RedundancyCode.owner(m), "java.lang.CharSequence") && RedundancyCode.name(m).equals("length") || Code.calls(m, "java.util.Collection", "size") || Code.calls(m, "java.util.Map", "size")) ? Code.bare(m.getExpression()) : null;
    Expression of = e instanceof QualifiedName q && q.getName().getIdentifier().equals("length") ? q.getQualifier() : e instanceof FieldAccess f && f.getName().getIdentifier().equals("length") ? f.getExpression() : null; return of != null && Code.type(of) != null && Code.type(of).isArray() ? Code.bare(of) : null;
  }
  /** Whether the size could be read from the code: then the comparison is always true or always false. */
  private boolean isKnown(Expression of, Expression at) {
    of = Code.bare(of); if (of == null) return false; if (Code.string(of) != null || of instanceof TextBlock || of instanceof ArrayInitializer) return true; if (of instanceof ConditionalExpression c) return isKnown(c.getThenExpression(), at) || isKnown(c.getElseExpression(), at);
    if (of instanceof InfixExpression i) return RedundancyCode.operands(i).stream().anyMatch(one -> one.resolveConstantExpressionValue() != null); if (of instanceof ArrayCreation a) return a.getInitializer() != null || Code.whole((Expression) a.dimensions().get(0)) != null;
    if (of instanceof ClassInstanceCreation c) return !Code.isString(c) && (c.arguments().isEmpty() || Code.isNumber(Code.type((Expression) c.arguments().get(0)))); if (of instanceof MethodInvocation m) return isMade(m); if (!(of instanceof SimpleName) || !(Code.variable(of) instanceof IVariableBinding v)) return false; if (v.isField()) return Modifier.isFinal(v.getModifiers()) && Modifier.isStatic(v.getModifiers()) && v.getType().isArray() && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && isKnown(d.getInitializer(), at);
    // What a loop puts in, or another method, is no fixed number.
    int here = of.getStartPosition(); List<SimpleName> uses = Code.uses(body(at), v).stream().filter(use -> use.getStartPosition() < here).toList(); for (SimpleName use : uses) { ASTNode loop = Code.loop(use); if (loop != null && loop != Code.loop(at) || !v.getType().isArray() && !Code.is(v.getType(), "java.lang.String") && arguments(use.getParent()).contains(use)) return false; }
    for (SimpleName use : uses) if (Code.isWritten(use) ? !Code.isSet(use) || isKnown(((Assignment) Code.outmost(use).getParent()).getRightHandSide(), at) : use.getParent() instanceof MethodInvocation m && m.getExpression() == use && RedundancyCode.name(m).equals("clear")) return true; return r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && isKnown(d.getInitializer(), at);
  }
  private static List<?> arguments(ASTNode call) { return call instanceof MethodInvocation m ? m.arguments() : call instanceof ClassInstanceCreation c ? c.arguments() : List.of(); }
  /** List.of(a), Collections.emptyList() … */
  private static boolean isMade(MethodInvocation m) {
    String name = RedundancyCode.name(m); if (name.equals("toCharArray")) return true; if (m.resolveMethodBinding() == null || !Modifier.isStatic(m.resolveMethodBinding().getModifiers())) return false; ITypeBinding only = m.arguments().size() == 1 ? Code.type(Code.argument(m, 0)) : null;
    return name.equals("of") || name.equals("ofEntries") || name.startsWith("empty") || name.startsWith("singleton") || name.equals("asList") && (only == null || !only.isArray()) || name.equals("valueOf") || name.equals("toString");
  }
  /** Whether a variable of a loop only grows, and only at the end of each round. */
  private boolean isCounter(ForStatement f, IVariableBinding v) {
    if (f.initializers().size() != 1 || !(f.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || f.getExpression() == null || RedundancyCode.operands(f.getExpression(), InfixExpression.Operator.CONDITIONAL_AND).stream().noneMatch(one -> isBelow(one, v))) return false;
    for (SimpleName use : Code.uses(f, v)) if (Code.isWritten(use)) { ASTNode set = Code.outmost(use).getParent(); if (!f.updaters().contains(set) || !(set instanceof PostfixExpression p && p.getOperator() == PostfixExpression.Operator.INCREMENT || set instanceof PrefixExpression q && q.getOperator() == PrefixExpression.Operator.INCREMENT)) return false; } return true;
  }
  /** Whether a condition stops a counter before the biggest number. */
  private boolean isBelow(Expression e, IVariableBinding v) {
    if (!(Code.bare(e) instanceof InfixExpression i) || i.hasExtendedOperands()) return false; boolean left = v.isEqualTo(Code.variable(i.getLeftOperand())); if (!left && !v.isEqualTo(Code.variable(i.getRightOperand()))) return false; String sign = i.getOperator().toString(); long[] to = range(left ? i.getRightOperand() : i.getLeftOperand(), 5);
    return sign.equals(left ? "<" : ">") || sign.equals("!=") || sign.equals(left ? "<=" : ">=") && to != null && to[1] < LAST;
  }
  private long[] worked(InfixExpression i, long[] type, int depth) {
    Long right = Code.whole(i.getRightOperand()), left = Code.whole(i.getLeftOperand()); String sign = i.getOperator().toString();
    if (sign.startsWith(">>")) { if (right == null || right <= 0 || right > 31 || Code.isPrimitive(Code.type(i), "long")) return type; long[] of = range(i.getLeftOperand(), depth + 1); return of == null ? null : sign.equals(">>") || of[0] >= 0 ? new long[] { of[0] >> right, of[1] >> right } : new long[] { 0, (1L << 32 - right) - 1 }; }
    if (sign.equals("&")) return right != null && right >= 0 ? new long[] { 0, right } : left != null && left >= 0 ? new long[] { 0, left } : type; if (right == null || right <= 0 || !sign.equals("%") && !sign.equals("/")) return type; long[] of = range(i.getLeftOperand(), depth + 1); if (of == null) return null;
    return sign.equals("/") ? new long[] { of[0] / right, of[1] / right } : new long[] { of[0] >= 0 ? 0 : 1 - right, of[1] <= 0 ? 0 : right - 1 };
  }
  private long[] given(MethodInvocation m, long[] type, int depth) {
    if (Code.calls(m, "java.lang.Enum", "ordinal")) return new long[] { 0, LAST }; if (Code.calls(m, "java.lang.String", "indexOf", "lastIndexOf") || Code.calls(m, "java.util.List", "indexOf", "lastIndexOf")) return new long[] { -1, LAST }; if (RedundancyCode.isStatic(m, "java.lang.Integer", "bitCount", 1)) return new long[] { 0, 32 }; if (Code.calls(m, "java.util.Random", "nextInt") && m.arguments().size() == 1) { long[] below = range(Code.argument(m, 0), depth + 1); return below == null ? null : new long[] { 0, below[1] - 1 }; }
    if (!RedundancyCode.isStatic(m, "java.lang.Math", RedundancyCode.name(m), -1)) return type; String name = RedundancyCode.name(m); if (!name.equals("abs") && !name.equals("min") && !name.equals("max")) return type; long[] a = range(Code.argument(m, 0), depth + 1); if (a == null) return null;
    if (name.equals("abs")) return a[0] == type[0] ? type : new long[] { a[0] <= 0 && a[1] >= 0 ? 0 : Math.min(Math.abs(a[0]), Math.abs(a[1])), Math.max(Math.abs(a[0]), Math.abs(a[1])) };
    long[] b = range(Code.argument(m, 1), depth + 1); return b == null ? null : name.equals("min") ? new long[] { Math.min(a[0], b[0]), Math.min(a[1], b[1]) } : new long[] { Math.max(a[0], b[0]), Math.max(a[1], b[1]) };
  }

  /** Uses what a condition says about an expression. False when it says something that isn't understood here. */
  private boolean narrow(Expression condition, boolean holds, Expression e, IVariableBinding name, long[] left, boolean counts, int depth) {
    condition = Code.bare(condition); if (Code.uses(condition, name).isEmpty()) return true; if (condition instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return narrow(p.getOperand(), !holds, e, name, left, counts, depth);
    Expression of = counted(e); if (condition instanceof MethodInvocation m) { if (of == null || RedundancyCode.name(m).equals("equals")) return true; if (!RedundancyCode.name(m).equals("isEmpty") || !RedundancyCode.same(m.getExpression(), of)) return false; if (holds) left[1] = Math.min(left[1], 0); else left[0] = Math.max(left[0], 1); return true; }
    if (!(condition instanceof InfixExpression i)) return of == null; if (i.getOperator() == (holds ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) { boolean sure = true; for (Expression one : RedundancyCode.operands(i)) sure &= narrow(one, holds, e, name, left, counts, depth); return sure; }
    if (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) { List<long[]> ways = new ArrayList<>(); for (Expression one : RedundancyCode.operands(i)) { long[] way = left.clone(); if (!narrow(one, holds, e, name, way, counts, depth)) return false; if (way[0] <= way[1]) ways.add(way); } if (ways.isEmpty()) return false; long[] all = all(ways); left[0] = all[0]; left[1] = all[1]; return true; }
    if (i.hasExtendedOperands()) return false; boolean first = RedundancyCode.same(i.getLeftOperand(), e); if (!first && !RedundancyCode.same(i.getRightOperand(), e)) return Code.isNull(i.getLeftOperand()) || Code.isNull(i.getRightOperand()) || of == null;
    if (isMixed(i) && !Code.isPrimitive(Code.type(e), "long")) return true; Expression other = first ? i.getRightOperand() : i.getLeftOperand(); long[] to = Code.type(other) != null && type(Code.type(other)) == null ? null : range(other, depth); if (to == null) return false; String sign = i.getOperator().toString(); if (!holds) sign = switch (sign) { case "<" -> ">="; case ">" -> "<="; case "<=" -> ">"; case ">=" -> "<"; case "==" -> "!="; case "!=" -> "=="; default -> sign; };
    if (!first) sign = switch (sign) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> sign; };
    switch (sign) {
      case "<" -> left[1] = Math.min(left[1], to[1] - 1); case "<=" -> left[1] = Math.min(left[1], to[1]); case ">" -> left[0] = Math.max(left[0], to[0] + 1); case ">=" -> left[0] = Math.max(left[0], to[0]);
      case "==" -> { left[0] = Math.max(left[0], to[0]); left[1] = Math.min(left[1], to[1]); } case "!=" -> { if (to[0] == to[1]) { if (counts) return false; if (left[0] == to[0]) left[0]++; if (left[1] == to[0]) left[1]--; } } default -> { return false; }
    } return true;
  }
}
