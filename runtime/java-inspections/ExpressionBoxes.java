import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Numbers and their objects: made or read by hand where the language does it, and comparisons that a method already knows. */
final class ExpressionBoxes extends ASTVisitor {
  private static final String BOX = "UnnecessaryBoxing", UNBOX = "UnnecessaryUnboxing", COMPARE = "UseCompareMethod", MOST = "ManualMinMaxCalculation";
  private static final Map<String, String> OWN = Map.of("intValue", "Integer", "longValue", "Long", "doubleValue", "Double", "floatValue", "Float", "shortValue", "Short", "byteValue", "Byte", "charValue", "Character", "booleanValue", "Boolean");
  private final Report r; private final ExpressionText texts; private final ExpressionPurity purity;
  ExpressionBoxes(Report report, ExpressionText texts, ExpressionPurity purity) { r = report; this.texts = texts; this.purity = purity; }

  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; String name = m.getName(); ITypeBinding in = m.getDeclaringClass(); if (!Code.isBox(in)) return true;
    if (name.equals("valueOf") && n.arguments().size() == 1 && r.on(BOX)) boxed(n, n.getName(), (Expression) n.arguments().get(0), in);
    if (n.arguments().isEmpty() && in.getName().equals(OWN.get(name)) && n.getExpression() != null && r.on(UNBOX)) unboxed(n);
    if (name.equals("compareTo") && n.arguments().size() == 1 && n.getExpression() != null && r.on(COMPARE)) { Expression a = held(n.getExpression(), in), b = (Expression) n.arguments().get(0); Expression own = held(b, in); if (own != null) b = own; if (a != null && Code.type(b) != null && Code.type(b).isPrimitive()) compared(n.getName(), n, in.getName(), a, b, false); }
    return true;
  }
  @Override public boolean visit(ClassInstanceCreation n) { ITypeBinding t = Code.type(n); if (r.on(BOX) && Code.isBox(t) && n.arguments().size() == 1 && n.getAnonymousClassDeclaration() == null) boxed(n, n.getType(), (Expression) n.arguments().get(0), t); return true; }
  /** The number in Integer.valueOf(n), new Integer(n) or (Integer) n. */
  private static Expression held(Expression e, ITypeBinding box) {
    e = Code.bare(e); Expression in = e instanceof CastExpression c && Code.is(Code.type(c), box.getQualifiedName()) ? c.getExpression() : e instanceof ClassInstanceCreation n && n.arguments().size() == 1 && Code.is(Code.type(n), box.getQualifiedName()) ? (Expression) n.arguments().get(0) : e instanceof MethodInvocation m && m.getName().getIdentifier().equals("valueOf") && m.arguments().size() == 1 && Code.is(Code.type(m), box.getQualifiedName()) && Code.method(m) != null && Code.isBox(Code.method(m).getDeclaringClass()) ? (Expression) m.arguments().get(0) : null;
    return in != null && Code.type(in) != null && Code.type(in).isPrimitive() ? Code.bare(in) : null;
  }

  // ---- Integer.valueOf(n), new Integer(n)
  private void boxed(Expression n, ASTNode place, Expression given, ITypeBinding box) {
    ITypeBinding t = Code.type(given); if (Code.is(t, "java.lang.String")) read(n, box); if (t == null || !t.isPrimitive()) return; Expression bare = Code.bare(given); ITypeBinding own = n.getAST().resolveWellKnownType(ExpressionTargets.primitive(box)); if (own == null || !isPlain(n, own, false) || r.on(BOX + ".onlyReportSuperfluouslyBoxed") && !isNumberWanted(n)) return;
    Report.Problem problem = r.add(BOX, place, "The '" + box.getName() + "' is made here anyway"); ASTNode up = Code.above(n); if (up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression || up instanceof InfixExpression i && (Code.isNull(i.getLeftOperand()) || Code.isNull(i.getRightOperand()))) return;
    ExpressionText.Part now = t.isEqualTo(own) ? bare instanceof BooleanLiteral b ? new ExpressionText.Part(b.booleanValue() ? "Boolean.TRUE" : "Boolean.FALSE", ExpressionText.CLOSED) : texts.of(bare) : as(bare, t, own); texts.put(problem, "Remove boxing", n, now.in(ExpressionText.room(n)));
  }
  /** Integer.valueOf(text) where a plain number is wanted. */
  private void read(Expression n, ITypeBinding box) {
    ITypeBinding own = n.getAST().resolveWellKnownType(ExpressionTargets.primitive(box)); if (!(n instanceof MethodInvocation m) || own == null || !isPlain(n, own, false) || !isNumberWanted(n)) return;
    String now = "parse" + Character.toUpperCase(own.getName().charAt(0)) + own.getName().substring(1); r.add(BOX, m.getName(), "The '" + box.getName() + "' is only made to be opened again").fix("Replace with '" + box.getName() + "." + now + "()'", m.getName(), now);
  }
  /** A number as one of another type: 4 as long is 4L. */
  private ExpressionText.Part as(Expression e, ITypeBinding from, ITypeBinding to) {
    if (e instanceof NumberLiteral n) {
      String text = n.getToken(); boolean whole = from.getName().equals("int"), plain = !(text.length() > 1 && text.charAt(0) == '0'); String now = whole && to.getName().equals("long") ? text + "L" : whole && plain && to.getName().equals("float") ? text + "F" : whole && plain && to.getName().equals("double") ? text + ".0" : null;
      if (now == null && from.getName().equals("float") && to.getName().equals("double") && n.resolveConstantExpressionValue() instanceof Float f && f == Math.rint(f) && Math.abs(f) < 1e6) now = String.valueOf(f.doubleValue()); if (now != null) return new ExpressionText.Part(now, ExpressionText.CLOSED);
    }
    return new ExpressionText.Part("(" + to.getName() + ") " + texts.of(e).in(ExpressionText.PREFIX), ExpressionText.PREFIX);
  }

  // ---- i.intValue()
  private void unboxed(MethodInvocation n) {
    ITypeBinding own = Code.type(n.getExpression()); if (own == null || own.isTypeVariable() || own.isCapture() || own.isWildcardType() || !Code.isBox(own) || !isPlain(n, own, true) || r.on(UNBOX + ".onlyReportSuperfluouslyUnboxed") && isNumberWanted(n)) return;
    Report.Problem problem = r.add(UNBOX, n.getName(), "The value is taken out of the '" + own.getName() + "' here anyway"); if (!(n.getParent() instanceof ExpressionStatement)) texts.put(problem, "Remove unboxing", n, texts.bare(n.getExpression()).in(ExpressionText.room(n)));
  }

  /** Whether the place takes the value in its other shape, too, and still means the same. */
  private static boolean isPlain(Expression n, ITypeBinding now, boolean toObject) {
    ASTNode at = Code.outmost(n), up = at.getParent(); if (!ExpressionText.isUsed(n)) return toObject; if (up instanceof MethodInvocation m && m.getExpression() == at || up instanceof FieldAccess || up instanceof SynchronizedStatement || up instanceof ExpressionMethodReference || !toObject && (up instanceof SwitchExpression || up instanceof SwitchStatement s && !isCounted(s, now))) return false;
    if (!toObject && up instanceof VariableDeclaration v && ExpressionText.isVar(v)) return false; if (up instanceof MethodInvocation || up instanceof ClassInstanceCreation || up instanceof ConstructorInvocation || up instanceof SuperConstructorInvocation || up instanceof SuperMethodInvocation || up instanceof EnumConstantDeclaration) return !ExpressionTargets.isOther(up, at, now);
    if (up instanceof CastExpression c) { ITypeBinding to = Code.type(c); return to != null && !to.isTypeVariable() && (!to.isPrimitive() || !toObject || Code.type(n).isAssignmentCompatible(to)); }
    if (up instanceof ConditionalExpression c && c.getExpression() != at) { ITypeBinding other = Code.type(c.getThenExpression() == at ? c.getElseExpression() : c.getThenExpression()); return other != null && (other.isPrimitive() || other.isNullType()); }
    if (up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS)) { Expression other = i.getLeftOperand() == at ? i.getRightOperand() : i.getLeftOperand(); ITypeBinding t = Code.type(other); return t != null && (t.isPrimitive() || !toObject && t.isNullType()) && !(toObject && Code.bare(other) instanceof MethodInvocation m && m.arguments().isEmpty() && OWN.containsKey(m.getName().getIdentifier()) && Code.isBox(Code.type(m.getExpression()))); }
    return true;
  }
  /** Whether a switch goes by plain numbers or characters, not by what an object is. */
  private static boolean isCounted(SwitchStatement s, ITypeBinding now) { return List.of("int", "char", "short", "byte").contains(now.getName()) && ((List<?>) s.statements()).stream().noneMatch(item -> item instanceof SwitchCase c && c.expressions().stream().anyMatch(e -> e instanceof Pattern)); }
  /** Whether the place asks for the plain number, not for an object. */
  private static boolean isNumberWanted(Expression n) {
    ASTNode at = Code.outmost(n), up = at.getParent(); if (up instanceof ConditionalExpression c) return c.getExpression() == at || Code.type(c) != null && Code.type(c).isPrimitive() || isNumberWanted(c); if (up instanceof InfixExpression i) return !Code.isString(i) && !Code.isNull(i.getLeftOperand()) && !Code.isNull(i.getRightOperand()); if (up instanceof PrefixExpression || up instanceof ArrayAccess || up instanceof ArrayCreation || up instanceof Statement && !(up instanceof ReturnStatement)) return true;
    ITypeBinding t = up instanceof VariableDeclaration ? Code.declaredType(up) : up instanceof Assignment a ? Code.type(a.getLeftHandSide()) : up instanceof ReturnStatement || up instanceof LambdaExpression ? ExpressionText.result(up) : up instanceof ArrayInitializer a && a.resolveTypeBinding() != null ? a.resolveTypeBinding().getComponentType() : up instanceof CastExpression c ? Code.type(c) : ExpressionText.parameter(up, at); return t != null && t.isPrimitive();
  }

  // ---- a < b ? -1 : a > b ? 1 : 0, and a < b ? a : b
  /** One of the ways of a decision: its condition (none for the last one) and what it gives. */
  private record Way(Expression when, Expression gives) {}
  /** All ways of a chain of ifs that give a value to the caller or to one variable, the statement in front that gave it a value, and the last statement of the chain. */
  private record Ways(List<Way> all, Expression variable, Statement before, Statement last) {}

  @Override public boolean visit(ConditionalExpression n) {
    if (Code.above(n) instanceof ConditionalExpression up && up.getElseExpression() == Code.outmost(n) && r.on(COMPARE) && sign(ways(up)) != 0) return true; List<Way> all = ways(n); if (r.on(COMPARE)) compared(n, all, null); if (r.on(MOST)) most(n, List.of(new Way(n.getExpression(), n.getThenExpression()), new Way(null, n.getElseExpression())), null); return true;
  }
  private static List<Way> ways(ConditionalExpression n) { List<Way> all = new ArrayList<>(List.of(new Way(n.getExpression(), n.getThenExpression()))); if (Code.bare(n.getElseExpression()) instanceof ConditionalExpression c) all.addAll(ways(c)); else all.add(new Way(null, n.getElseExpression())); return all; }
  @Override public boolean visit(IfStatement n) { if (!r.on(COMPARE, MOST)) return true; Ways ways = ways(n); if (ways != null && r.on(COMPARE)) compared(n, ways.all, ways); if (ways == null) ways = changed(n); if (ways != null && r.on(MOST)) most(n, ways.all, ways); return true; }
  /** c = a; if (a > b) c = b; */
  private static Ways changed(IfStatement n) {
    Expression gives = gives(n.getThenStatement()), variable = variable(n.getThenStatement()), value = null; Statement before = Code.before(n); if (n.getElseStatement() != null || variable == null || gives == null) return null;
    if (before instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && s.fragments().get(0) instanceof VariableDeclarationFragment f && f.getInitializer() != null && f.resolveBinding() != null && f.resolveBinding().equals(Code.own(variable)) && f.resolveBinding().getType().isEqualTo(Code.type(gives))) value = f.getInitializer();
    else if (Code.expression(before) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && ExpressionText.same(a.getLeftHandSide(), variable)) value = a.getRightHandSide();
    boolean steady = Code.variable(value) instanceof IVariableBinding v && !v.isField() || value != null && value.resolveConstantExpressionValue() != null; return !steady || Code.variable(variable) == null || !Code.uses(n.getExpression(), Code.variable(variable)).isEmpty() ? null : new Ways(List.of(new Way(n.getExpression(), gives), new Way(null, value)), variable, before, n);
  }
  private static Ways ways(IfStatement n) {
    Expression gives = gives(n.getThenStatement()), variable = variable(n.getThenStatement()); if (gives == null) return null; Statement rest = n.getElseStatement(); boolean other = rest == null; if (other) { if (variable != null) return null; rest = Code.after(n); } if (rest == null) return null; List<Way> all = new ArrayList<>(List.of(new Way(n.getExpression(), gives)));
    if (Code.only(rest) instanceof IfStatement i) { Ways more = ways(i); if (more == null || (more.variable == null) != (variable == null) || variable != null && !ExpressionText.same(variable, more.variable)) return null; all.addAll(more.all); return new Ways(all, variable, null, other ? more.last : n); }
    Expression last = gives(rest), its = variable(rest); if (last == null || (its == null) != (variable == null) || variable != null && !ExpressionText.same(variable, its)) return null; all.add(new Way(null, last)); return new Ways(all, variable, null, other ? rest : n);
  }
  private static Expression gives(Statement s) { Statement only = Code.only(s); return only instanceof ReturnStatement r ? r.getExpression() : Code.expression(only) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN ? a.getRightHandSide() : null; }
  private static Expression variable(Statement s) { return Code.expression(Code.only(s)) instanceof Assignment a ? a.getLeftHandSide() : null; }

  /** The order of two values that a condition asks for: "<", ">" or "==" from left to right. */
  private static String asked(Expression when, Expression a, Expression b) {
    if (!(Code.bare(when) instanceof InfixExpression i) || i.hasExtendedOperands()) return ""; String op = i.getOperator().toString(); if (ExpressionText.same(i.getLeftOperand(), a) && ExpressionText.same(i.getRightOperand(), b)) return op; return ExpressionText.same(i.getLeftOperand(), b) && ExpressionText.same(i.getRightOperand(), a) ? Common.mirrored(op) : "";
  }
  /** 1: the ways give what compare(a, b) gives, -1: compare(b, a), 0: something else. */
  private static int sign(List<Way> all) {
    if (all.size() != 3 || !(Code.bare(all.get(0).when) instanceof InfixExpression i) || i.hasExtendedOperands()) return 0; Expression a = i.getLeftOperand(), b = i.getRightOperand(); String one = i.getOperator().toString(), two = asked(all.get(1).when, a, b); Integer less = null, more = null, same = null;
    for (Way way : all) { Long value = Code.isPrimitive(Code.type(way.gives), "int") ? Code.whole(way.gives) : null; if (value == null) return 0; String op = way == all.get(0) ? one : way == all.get(1) ? two : one.equals("<") && two.equals(">") || one.equals(">") && two.equals("<") ? "==" : one.equals("==") ? two.equals("<") ? ">" : "<" : one.equals("<") ? ">" : "<"; switch (op) { case "<" -> less = value.intValue(); case ">" -> more = value.intValue(); case "==" -> same = value.intValue(); default -> { return 0; } } }
    // The smallest int is a usual way to say "less", too.
    if (less != null && more != null && !one.equals("==") && !"==".equals(two)) { if (less == Integer.MIN_VALUE) less = -1; if (more == Integer.MIN_VALUE) more = -1; }
    return less == null || more == null || same == null || same != 0 || less != -more || Math.abs(less) != 1 ? 0 : more;
  }
  private void compared(ASTNode n, List<Way> all, Ways ways) {
    int sign = sign(all); if (sign == 0) return; InfixExpression i = (InfixExpression) Code.bare(all.get(0).when); Expression a = i.getLeftOperand(), b = i.getRightOperand(); ITypeBinding t = Code.type(a); if (t == null || !t.isEqualTo(Code.type(b)) || !(Code.isNumber(t) || Code.isBox(t))) return; boolean box = !t.isPrimitive(); if ((Code.isFloating(t) || Code.is(t, "java.lang.Double", "java.lang.Float")) && !r.on(COMPARE + ".suggestFloatingCompare")) return;
    compared(n, ways == null ? n : ways, box ? t.getName() : Code.boxed(t), sign > 0 ? a : b, sign > 0 ? b : a, box);
  }
  private void compared(ASTNode place, Object whole, String box, Expression a, Expression b, boolean objects) {
    String call = box + (objects ? ".compareTo()" : ".compare()"), now = objects ? texts.before(a) + ".compareTo(" + texts.bare(b).text() + ")" : box + ".compare(" + texts.bare(a).text() + ", " + texts.bare(b).text() + ")"; Report.Problem problem = place instanceof IfStatement ? r.add(COMPARE, place.getStartPosition(), place.getStartPosition() + 2, "'" + call + "' compares the two values in one step") : r.add(COMPARE, place, "'" + call + "' compares the two values in one step");
    if (!isChanging(a) && !isChanging(b)) replaced(problem, "Replace with '" + call + "'", place, whole, now);
  }
  /** Whether the same words mean another value the second time. */
  private static boolean isChanging(Expression e) {
    boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof Assignment || n instanceof PostfixExpression || n instanceof ClassInstanceCreation || n instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); } }); return found[0];
  }
  private void most(ASTNode n, List<Way> all, Ways ways) {
    if (all.size() != 2 || !(Code.bare(all.get(0).when) instanceof InfixExpression i) || i.hasExtendedOperands()) return; String op = i.getOperator().toString(); if (!op.startsWith("<") && !op.startsWith(">") || op.length() > 1 && op.charAt(1) != '=') return; Expression a = i.getLeftOperand(), b = i.getRightOperand(); ITypeBinding t = Code.type(a);
    boolean first = ExpressionText.same(all.get(0).gives, a) && ExpressionText.same(all.get(1).gives, b), turned = !first && ExpressionText.same(all.get(0).gives, b) && ExpressionText.same(all.get(1).gives, a); if (!first && !turned || t == null || !t.isEqualTo(Code.type(b)) || !(t.isPrimitive() ? t.getName() : Code.isBox(t) ? ExpressionTargets.primitive(t) : "").matches("int|long|float|double")) return;
    if (isChanging(a) || isChanging(b) || r.on(MOST + ".disableForNonIntegralTypes") && !Code.isWhole(t) && !Code.is(t, "java.lang.Integer", "java.lang.Long")) return; String name = op.startsWith(">") == first ? "max" : "min";
    Report.Problem problem = ways != null ? r.add(MOST, n.getStartPosition(), n.getStartPosition() + 2, "'Math." + name + "()' chooses between the two values") : r.add(MOST, n, "'Math." + name + "()' chooses between the two values"); replaced(problem, "Replace with 'Math." + name + "()' call", n, ways == null ? n : ways, "Math." + name + "(" + r.text(a) + ", " + r.text(b) + ")");
  }
  /** Puts a call where an expression or a chain of ifs stood. A variable without a value that only waited for it is declared with it. */
  private void replaced(Report.Problem problem, String name, ASTNode n, Object whole, String now) {
    if (!(whole instanceof Ways ways)) { ASTNode e = (ASTNode) whole; texts.put(problem, name, e, now); return; } int to = Code.end(ways.last); ASTNode at = n; String text = ways.variable == null ? "return " + now + ";" : r.text(ways.variable) + " = " + now + ";";
    if (ways.variable != null && Code.before((Statement) n) instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && s.fragments().get(0) instanceof VariableDeclarationFragment f && f.getName().getIdentifier().equals(r.text(ways.variable)) && (s == ways.before || !purity.hasEffect(f.getInitializer()) && ways.all.stream().allMatch(way -> way.when == null || Code.uses(way.when, f.resolveBinding()).isEmpty()))) { at = s; text = r.text(s.getStartPosition(), Code.end(f.getName())) + " = " + now + ";"; }
    else if (ways.before != null) at = ways.before;
    texts.put(problem, name, at, at.getStartPosition(), to, text);
  }
}
