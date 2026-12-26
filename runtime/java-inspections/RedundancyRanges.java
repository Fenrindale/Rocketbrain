import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Conditions that leave one number, questions for the length that a loop answers by itself, and collections of which one element is used. */
final class RedundancyRanges {
  private final Report r; private final RedundancyCode code; private final RedundancyPurity purity;
  RedundancyRanges(RedundancyCode code, RedundancyPurity purity) { this.code = code; this.purity = purity; r = code.r; }

  /** What a comparison leaves of the values of an expression: pairs of the first and the last number. The length of something is known by what it is asked of, as "isEmpty()" asks for it too. */
  private record Part(Expression of, String asked, List<long[]> left, boolean isHex) {}
  /** a > 2 && a < 4 */
  void range(InfixExpression n) {
    boolean and = n.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; if (!r.on("ExcessiveRangeCheck") || !and && n.getOperator() != InfixExpression.Operator.CONDITIONAL_OR || RedundancyCode.isPart(n)) return;
    List<Expression> all = RedundancyCode.operands(n); Part now = null; int from = 0;
    for (int i = 0; i <= all.size(); i++) {
      Part next = i == all.size() ? null : part(all.get(i), and); if (now != null && next != null && now.asked.equals(next.asked) && RedundancyCode.same(now.of, next.of)) { now = new Part(now.of, now.asked, both(now.left, next.left), now.isHex || next.isHex); continue; }
      if (now != null && i - from > 1 && now.left.size() == 1 && now.left.get(0)[0] == now.left.get(0)[1]) report(all.subList(from, i), now, and); now = next; from = i;
    }
  }
  private void report(List<Expression> all, Part part, boolean and) {
    long value = part.left.get(0)[0]; String number = part.isHex && value >= 0 ? "0x" + Long.toHexString(value).toUpperCase() : Long.toString(value); if (number.startsWith("0X")) number = "0x" + number.substring(2); if (value != (int) value) number += "L";
    String text = (part.asked.isEmpty() ? code.text(part.of, RedundancyCode.EQUAL) : code.text(part.of, 1) + part.asked) + (and ? " == " : " != ") + number; int from = all.get(0).getStartPosition(), to = Code.end(all.get(all.size() - 1));
    code.swap(r.add("ExcessiveRangeCheck", from, to, (and ? "Only " : "Every value but ") + number + (and ? " passes" : " passes") + " these comparisons"), "Replace with '" + text + "'", all.get(0), from, to, text);
  }
  private Part part(Expression e, boolean and) {
    e = Code.bare(e); boolean not = !and; while (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { not = !not; e = Code.bare(p.getOperand()); }
    if (e instanceof MethodInvocation m && RedundancyCode.name(m).equals("isEmpty") && length(m) != null && purity.isPure(m)) return new Part(m.getExpression(), length(m), List.of(not ? new long[] { 1, Integer.MAX_VALUE } : new long[] { 0, 0 }), false);
    if (!(e instanceof InfixExpression i) || i.hasExtendedOperands()) return null; String sign = i.getOperator().toString(); Expression of = Code.bare(i.getLeftOperand()); NumberLiteral literal = literal(i.getRightOperand()); Long limit = literal == null ? null : Code.whole(i.getRightOperand());
    if (literal == null) { of = Code.bare(i.getRightOperand()); literal = literal(i.getLeftOperand()); limit = literal == null ? null : Code.whole(i.getLeftOperand()); sign = switch (sign) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> sign; }; }
    if (limit == null || literal(of) != null) return null; long[] whole = whole(of); if (whole == null || !purity.isPure(of) && !isOrder(of)) return null; if (not) sign = switch (sign) { case "<" -> ">="; case ">" -> "<="; case "<=" -> ">"; case ">=" -> "<"; case "==" -> "!="; case "!=" -> "=="; default -> sign; };
    long low = Long.MIN_VALUE, high = Long.MAX_VALUE, at = limit; List<long[]> left = new ArrayList<>();
    switch (sign) {
      case "<" -> { if (at != low) left.add(new long[] { low, at - 1 }); } case "<=" -> left.add(new long[] { low, at }); case ">" -> { if (at != high) left.add(new long[] { at + 1, high }); } case ">=" -> left.add(new long[] { at, high });
      case "==" -> left.add(new long[] { at, at }); case "!=" -> { if (at != low) left.add(new long[] { low, at - 1 }); if (at != high) left.add(new long[] { at + 1, high }); } default -> { return null; }
    }
    String asked = of instanceof MethodInvocation m && length(m) != null && !RedundancyCode.name(m).equals("isEmpty") ? length(m) : null; return new Part(asked == null ? of : ((MethodInvocation) of).getExpression(), asked == null ? "" : asked, both(left, List.of(whole)), literal.getToken().startsWith("0x") || literal.getToken().startsWith("0X"));
  }
  /** The call that asks a text, a collection or a map how long it is. */
  private static String length(MethodInvocation m) { ITypeBinding in = RedundancyCode.owner(m); return m.getExpression() == null || !m.arguments().isEmpty() || !List.of("isEmpty", "length", "size").contains(RedundancyCode.name(m)) ? null : Code.is(in, "java.lang.String") ? ".length()" : Code.isA(in, "java.util.Collection") || Code.isA(in, "java.util.Map") ? ".size()" : null; }
  /** comparator.compare(a, b) */
  private boolean isOrder(Expression e) { return e instanceof MethodInvocation m && m.arguments().size() == 2 && RedundancyCode.name(m).equals("compare") && Code.is(RedundancyCode.owner(m), "java.util.Comparator") && purity.isPure(m.getExpression()) && RedundancyCode.arguments(m).stream().allMatch(purity::isPure); }
  private static NumberLiteral literal(Expression e) { e = Code.bare(e); return e instanceof NumberLiteral n ? n : e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.MINUS && Code.bare(p.getOperand()) instanceof NumberLiteral n ? n : null; }
  private static List<long[]> both(List<long[]> a, List<long[]> b) { List<long[]> all = new ArrayList<>(); for (long[] x : a) for (long[] y : b) { long from = Math.max(x[0], y[0]), to = Math.min(x[1], y[1]); if (from <= to) all.add(new long[] { from, to }); } return all; }
  /** The numbers an expression can be. Null for a type without whole numbers. */
  private static long[] whole(Expression e) {
    ITypeBinding t = Code.type(e); if (t == null) return null; if (isLength(e) || e instanceof MethodInvocation m && m.arguments().isEmpty() && (RedundancyCode.name(m).equals("length") || RedundancyCode.name(m).equals("size"))) return new long[] { 0, Integer.MAX_VALUE };
    return switch (Code.isBox(t) ? t.getErasure().getName() : t.isPrimitive() ? Code.boxed(t) : "") { case "Integer" -> new long[] { Integer.MIN_VALUE, Integer.MAX_VALUE }; case "Long" -> new long[] { Long.MIN_VALUE, Long.MAX_VALUE }; case "Short" -> new long[] { Short.MIN_VALUE, Short.MAX_VALUE }; case "Byte" -> new long[] { Byte.MIN_VALUE, Byte.MAX_VALUE }; case "Character" -> new long[] { 0, Character.MAX_VALUE }; default -> null; };
  }

  /** The array whose length an expression asks for. */
  private static Expression array(Expression e) { e = Code.bare(e); Expression of = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; return of != null && isLength(e) ? Code.bare(of) : null; }
  private static boolean isLength(Expression e) { return e instanceof QualifiedName q && q.getName().getIdentifier().equals("length") && isArray(q.getQualifier()) || e instanceof FieldAccess f && f.getName().getIdentifier().equals("length") && isArray(f.getExpression()); }
  private static boolean isArray(Expression e) { ITypeBinding t = Code.type(e); return t != null && t.isArray(); }
  /** "array.length > 0", or "array.length == 0" when it is asked for an empty one: the array. */
  private static Expression asked(Expression e, boolean empty) {
    if (!(Code.bare(e) instanceof InfixExpression i) || i.hasExtendedOperands()) return null; String sign = i.getOperator().toString(); boolean left = Code.isWholeValue(i.getRightOperand(), 0), equal = sign.equals(empty ? "==" : "!=");
    return left && (equal || sign.equals(empty ? "<=" : ">")) ? array(i.getLeftOperand()) : equal && Code.isWholeValue(i.getLeftOperand(), 0) ? array(i.getRightOperand()) : null;
  }
  /** if (array.length > 0) for (var one : array) … */
  void length(IfStatement n) {
    if (!r.on("RedundantLengthCheck") || n.getElseStatement() != null) return; List<Expression> and = RedundancyCode.operands(n.getExpression(), InfixExpression.Operator.CONDITIONAL_AND), or = RedundancyCode.operands(n.getExpression(), InfixExpression.Operator.CONDITIONAL_OR); String title = "Simplify boolean expression";
    Expression last = and.get(and.size() - 1), array = asked(last, false); List<Statement> own = Code.list(n.getThenStatement()); if (array != null && own.size() == 1 && loops(own.get(0), array)) {
      Report.Problem problem = r.add("RedundantLengthCheck", last, "The loop does nothing for an array without elements, so the length needs no question"); if (and.size() > 1) { less(problem, title, n, and); return; }
      String text = n.getThenStatement() instanceof Block b ? r.moved(b, n) : r.text(n.getThenStatement()); if (n.getThenStatement() instanceof Block) { text = text.substring(1, text.length() - 1).strip(); String line = r.line(n.getStartPosition()); text = text.replace(line + "  ", line); if (text.contains(line + "  ")) text = text.replace(line + "  ", line); }
      problem.fix(title, n, kept(n, array, text)); return;
    }
    Expression end = or.get(or.size() - 1); array = asked(end, true); if (array == null || own.size() != 1 || !(Code.after(n) instanceof EnhancedForStatement loop) || !loops(loop, array) || !isSameEnd(own.get(0), loop)) return;
    Report.Problem problem = r.add("RedundantLengthCheck", end, "The loop does nothing for an array without elements, and the code after it does the same as this branch"); if (or.size() > 1) less(problem, title, n, or); else if (Code.bare(array) instanceof MethodInvocation) problem.fix(title, n, r.text(array) + ";"); else code.remove(problem, title, n.getStartPosition(), Code.end(n));
  }
  /** Takes the last part out of a condition. */
  private void less(Report.Problem problem, String title, IfStatement n, List<Expression> parts) { if (parts.size() == 2) problem.fix(title, n.getExpression(), r.text(Code.bare(parts.get(0)))); else problem.fix(title, Code.end(parts.get(parts.size() - 2)), Code.end(parts.get(parts.size() - 1)), ""); }
  private static boolean loops(Statement s, Expression array) { return s instanceof EnhancedForStatement f && RedundancyCode.same(f.getExpression(), array); }
  /** Asking for the array can do something: then the call stays. */
  private String kept(IfStatement n, Expression array, String loop) { if (!(array instanceof MethodInvocation)) return loop; String all = r.text(array) + ";" + r.line(n.getStartPosition()) + loop; return n.getParent() instanceof Block ? all : "{ " + all + " }"; }
  private static boolean isSameEnd(Statement leave, EnhancedForStatement loop) {
    Statement next = Code.after(loop); ASTNode block = loop.getParent(), around = block.getParent(); if (!(block instanceof Block)) return false; if (leave instanceof ContinueStatement c) return next == null && Code.isLoop(around) && (c.getLabel() == null || around.getParent() instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(c.getLabel().getIdentifier()));
    if (!(leave instanceof ReturnStatement r)) return false; if (r.getExpression() == null) return next == null && (around instanceof MethodDeclaration || around instanceof LambdaExpression); return next instanceof ReturnStatement other && other.getExpression() != null && RedundancyCode.same(r.getExpression(), other.getExpression());
  }

  /** new int[] { 1, 2 }[0] */
  void element(ArrayAccess n) {
    if (!r.on("OnlyOneElementUsed") || !(Code.bare(n.getArray()) instanceof ArrayCreation c) || c.getInitializer() == null || !(Code.bare(n.getIndex()) instanceof NumberLiteral)) return; List<?> all = c.getInitializer().expressions(); Long at = Code.whole(n.getIndex()); if (at == null || at >= all.size()) return;
    Expression one = (Expression) all.get(at.intValue()); Report.Problem problem = r.add("OnlyOneElementUsed", n, "Only one element of this array is used"); ASTNode up = Code.above(n);
    if (one instanceof ArrayInitializer || up instanceof Assignment a && a.getLeftHandSide() == Code.outmost(n) || up instanceof PostfixExpression || up instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT)) return; use(problem, n, one, Code.type(n));
  }
  /** List.of(a, b).get(0), "text".charAt(1) */
  void element(MethodInvocation n) {
    if (!r.on("OnlyOneElementUsed") || n.arguments().size() != 1 || n.getExpression() == null || !(Code.bare((Expression) n.arguments().get(0)) instanceof NumberLiteral index)) return; String name = RedundancyCode.name(n); Long at = Code.whole(index); Expression of = Code.bare(n.getExpression()); if (at == null) return;
    if (name.equals("charAt") && (of instanceof StringLiteral || of instanceof TextBlock) && Code.string(of) instanceof String text && at < text.length()) { String letter = letter(text.charAt(at.intValue())); Report.Problem problem = r.add("OnlyOneElementUsed", n, "Only one character of this text is used"); if (!(Code.outmost(n).getParent() instanceof ExpressionStatement)) code.swap(problem, "Replace with '" + letter + "'", n, letter); return; }
    if (!name.equals("get") || !(RedundancyCode.isStatic(of, "java.util.List", "of", -1) || RedundancyCode.isStatic(of, "java.util.Arrays", "asList", -1))) return; List<Expression> all = RedundancyCode.arguments((MethodInvocation) of); if (at >= all.size() || all.size() == 1 && isArray(all.get(0))) return;
    Report.Problem problem = r.add("OnlyOneElementUsed", n, "Only one element of this list is used"); use(problem, n, Code.bare(all.get(at.intValue())), null);
  }
  private void use(Report.Problem problem, Expression old, Expression one, ITypeBinding wanted) {
    ASTNode at = Code.outmost(old), up = at.getParent(); Expression bare = Code.bare(one); ITypeBinding place = RedundancyFunctions.place(old); if (up instanceof ExpressionStatement && !(bare instanceof MethodInvocation || bare instanceof ClassInstanceCreation)) return;
    if ((at.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY || at.getLocationInParent() == ExpressionMethodReference.EXPRESSION_PROPERTY) && (Code.isNull(bare) || Code.type(bare) != null && Code.type(bare).isPrimitive())) return;
    if ((bare instanceof LambdaExpression || bare instanceof MethodReference) && Code.single(place) == null && !(at.getLocationInParent() == MethodInvocation.ARGUMENTS_PROPERTY && !Code.isOverloaded(((MethodInvocation) up).resolveMethodBinding()))) return;
    // A whole number in an array of "double" is one of these: "1 / 2" would be 0.
    String text = r.text(one); ITypeBinding own = Code.type(one); boolean cast = wanted != null && wanted.isPrimitive() && own != null && !own.isEqualTo(wanted) && !(place != null && place.isPrimitive() && !(up instanceof CastExpression));
    code.swap(problem, "Replace with '" + text + "'", old, cast ? RedundancyCode.wrapped(old, RedundancyCode.CAST, "(" + wanted.getName() + ") " + code.text(one, RedundancyCode.CAST)) : code.in(old, one), one);
  }
  /** A character as it stands in a source. */
  static String letter(char c) { return "'" + switch (c) { case '\'' -> "\\'"; case '\\' -> "\\\\"; case '\n' -> "\\n"; case '\r' -> "\\r"; case '\t' -> "\\t"; case '\b' -> "\\b"; case '\f' -> "\\f"; default -> c < ' ' || c == 127 || Character.isSurrogate(c) ? String.format("\\u%04x", (int) c) : String.valueOf(c); } + "'"; }
}
