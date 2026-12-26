import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Calls that a shorter expression of the language replaces, and calls that do nothing. */
final class RedundancyCalls {
  private final Report r; private final RedundancyCode code;
  RedundancyCalls(RedundancyCode code) { this.code = code; r = code.r; }

  private static final Set<String> NUMBERS = Set.of("java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Character");
  private static final Map<String, String> TURNED = Map.of("==", "==", "!=", "!=", "<", ">", ">", "<", "<=", ">=", ">=", "<=");
  private static boolean isZero(Expression e) { return Code.isWholeValue(e, 0) || e.resolveConstantExpressionValue() instanceof Number n && n.doubleValue() == 0; }
  /** Integer.compare(a, b) == 0 */
  void compare(InfixExpression n) {
    if (!r.on("RedundantCompareCall") || !TURNED.containsKey(n.getOperator().toString()) || n.hasExtendedOperands()) return; boolean turned = isZero(n.getLeftOperand());
    if (!(Code.bare(turned ? n.getRightOperand() : n.getLeftOperand()) instanceof MethodInvocation m) || !turned && !isZero(n.getRightOperand()) || m.arguments().size() != 2 || !NUMBERS.contains(Code.name(RedundancyCode.owner(m))) || !RedundancyCode.name(m).equals("compare")) return;
    Expression a = (Expression) m.arguments().get(0), b = (Expression) m.arguments().get(1); String sign = n.getOperator().toString(); if (turned) sign = TURNED.get(sign); int rank = RedundancyCode.rank(n.getOperator()); IMethodBinding method = m.resolveMethodBinding();
    // Two wrapper objects would be compared as objects.
    String cast = Code.isBox(Code.type(a)) && Code.isBox(Code.type(b)) && method != null ? "(" + method.getParameterTypes()[0].getName() + ") " : "", left = cast.isEmpty() ? code.text(a, rank) : cast + code.text(a, RedundancyCode.CAST);
    code.swap(r.add("RedundantCompareCall", m.getStartPosition(), code.opens(Code.end(m.getName())), "The values can be compared without '" + (m.getExpression() == null ? "" : m.getExpression() + ".") + "compare()'"), "Inline 'compare()' call", n, left + " " + sign + " " + code.text(b, rank - 1), a, b);
  }

  private static final Set<String> BY_NAME = Set.of("java.io.FileInputStream", "java.io.FileOutputStream", "java.io.FileReader", "java.io.FileWriter", "java.io.PrintStream", "java.io.PrintWriter", "java.util.Formatter");
  /** new FileReader(new File(name)) */
  void open(ClassInstanceCreation n) {
    if (!r.on("RedundantFileCreation") || n.arguments().isEmpty() || !(Code.bare((Expression) n.arguments().get(0)) instanceof ClassInstanceCreation file) || file.arguments().size() != 1 || !Code.isA(Code.type(file), "java.io.File") || !BY_NAME.contains(Code.name(n.getType().resolveBinding()))) return;
    Expression name = (Expression) file.arguments().get(0); if (!Code.isString(name)) return;
    code.swap(r.add("RedundantFileCreation", file.getStartPosition(), file.getAnonymousClassDeclaration() != null ? file.getStartPosition() + 4 : code.opens(Code.end(file.getType())), "'" + RedundancyCode.simple(n.getType().resolveBinding()) + "' also takes the name of a file"), "Replace with file name", file, r.text(name), name);
  }

  /** String.class.isInstance(it), String.class.cast(it) */
  void ofClass(MethodInvocation n) {
    if (!r.on("RedundantClassCall") || n.arguments().size() != 1 || !(Code.bare(n.getExpression()) instanceof TypeLiteral literal) || !Code.is(RedundancyCode.owner(n), "java.lang.Class")) return; boolean asks = RedundancyCode.name(n).equals("isInstance"); if (!asks && !RedundancyCode.name(n).equals("cast")) return;
    Expression value = (Expression) n.arguments().get(0); ITypeBinding from = Code.type(value), to = literal.getType().resolveBinding(); if (from == null || to == null || Code.isPrimitive(to, "void") || !isCastable(from, to, asks)) return; String type = r.text(literal.getType()), title = "Replace with '" + (asks ? "instanceof " + RedundancyCode.simple(to) : "(" + RedundancyCode.simple(to) + ")") + "'";
    Report.Problem problem = r.add("RedundantClassCall", n.getName(), "'" + RedundancyCode.name(n) + "()' of a class that is known does what the language does by itself"); if (to.isPrimitive() || from.isPrimitive() && !from.isAssignmentCompatible(to) || Code.outmost(n).getParent() instanceof ExpressionStatement) return;
    code.swap(problem, title, n, asks ? RedundancyCode.wrapped(n, RedundancyCode.COMPARE, code.text(value, RedundancyCode.COMPARE - 1) + " instanceof " + type) : RedundancyCode.wrapped(n, RedundancyCode.CAST, "(" + type + ") " + code.text(value, RedundancyCode.rank(Code.bare(value)) == RedundancyCode.PREFIX ? 1 : value instanceof LambdaExpression ? RedundancyCode.SET + 1 : RedundancyCode.CAST)), value);
  }
  private boolean isCastable(ITypeBinding from, ITypeBinding to, boolean asks) {
    if (from.isPrimitive()) return !asks && (to.isPrimitive() ? from.isEqualTo(to) || !Code.isPrimitive(from, "boolean") && !Code.isPrimitive(to, "boolean") : from.isAssignmentCompatible(to) || to.isAssignmentCompatible(from));
    return to.isPrimitive() ? Code.is(from, "java.lang.Object", "java.lang." + Code.boxed(to)) : from.isNullType() || from.isCastCompatible(to);
  }

  private static final Set<String> STREAMS = Set.of("java.util.stream.BaseStream", "java.util.stream.Stream", "java.util.stream.IntStream", "java.util.stream.LongStream", "java.util.stream.DoubleStream"), KEEPING = Set.of("map", "mapToInt", "mapToLong", "mapToDouble", "mapToObj", "boxed", "peek", "asLongStream", "asDoubleStream");
  /** stream.map(…).count() */
  void count(MethodInvocation n) {
    if (!r.on("MappingBeforeCount") || !RedundancyCode.name(n).equals("count") || !n.arguments().isEmpty() || !(Code.bare(n.getExpression()) instanceof MethodInvocation before) || !KEEPING.contains(RedundancyCode.name(before)) || before.getExpression() == null || !isStream(n) || !isStream(before)) return;
    String name = RedundancyCode.name(before); code.cut(r.add("MappingBeforeCount", before.getName(), "'" + name + "()' keeps the number of elements, so 'count()' gives the same without it"), "Remove '" + name + "()' call", before);
  }
  static boolean isStream(MethodInvocation n) { return STREAMS.contains(Code.name(RedundancyCode.owner(n))); }
}
