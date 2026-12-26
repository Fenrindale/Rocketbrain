import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Steps of streams and of optionals that change nothing, and collectors that a simpler one replaces. */
final class RedundancyStreams {
  private final Report r; private final RedundancyCode code; private static final String ID = "RedundantStreamOptionalCall", COLLECTORS = "java.util.stream.Collectors";
  RedundancyStreams(RedundancyCode code) { this.code = code; r = code.r; }

  // What may stand between two steps so that the second still knows of the first.
  private static final Set<String> SORTED = Set.of("filter", "distinct", "boxed", "asLongStream", "asDoubleStream"), DISTINCT = Set.of("filter", "sorted", "boxed", "asLongStream", "limit", "skip", "takeWhile", "dropWhile"), TO_SET = Set.of("sorted", "unordered", "parallel", "sequential"), UNSORTED = Set.of("count", "anyMatch", "allMatch", "noneMatch");
  void step(MethodInvocation n) {
    if (!r.on(ID) || n.getExpression() == null) return; String name = RedundancyCode.name(n); List<?> all = n.arguments(); boolean optional = Code.is(RedundancyCode.owner(n), "java.util.Optional"); if (!optional && !RedundancyCalls.isStream(n)) return;
    if (all.size() == 1) { Expression by = (Expression) all.get(0); switch (name) {
      case "map" -> { if (isSame(n) && (gives(by) instanceof Expression e && isParameter(e, by) || RedundancyCode.isStatic(by, "java.util.function.Function", "identity", 0))) cut(n, "gives back what it gets"); else if (isSame(n) && !r.on(ID + ".!USELESS_BOXING_IN_STREAM_MAP") && isBoxing(n, by)) cut(n, "makes an object of what is one already"); }
      case "filter" -> { if (Boolean.TRUE.equals(Code.truth(gives(by)))) cut(n, "lets everything pass"); }
      case "flatMap" -> flat(n, by, optional); case "sorted" -> sorted(n); default -> { }
    } }
    else if (all.isEmpty() && !optional) switch (name) { case "sorted" -> sorted(n); case "distinct" -> distinct(n); case "unordered" -> unordered(n); case "parallel", "sequential" -> mode(n, name); default -> { } }
  }
  private Report.Problem tell(MethodInvocation n, String why) { return r.add(ID, n.getName().getStartPosition(), Code.end(n), "'" + RedundancyCode.name(n) + "()' " + why); }
  private Report.Problem cut(MethodInvocation n, String why) { Report.Problem problem = tell(n, why); code.cut(problem, "Remove '" + RedundancyCode.name(n) + "()' call", n); return problem; }
  /** What a lambda gives back when it only has one expression. */
  static Expression gives(Expression by) { return Code.bare(by) instanceof LambdaExpression l && !(l.getBody() instanceof Block b && !(b.statements().size() == 1 && b.statements().get(0) instanceof ReturnStatement)) ? RedundancyFunctions.only(l) : null; }
  static boolean isParameter(Expression e, Expression by) { return Code.bare(by) instanceof LambdaExpression l && l.parameters().size() == 1 && Code.bare(e) instanceof SimpleName s && s.resolveBinding() != null && s.resolveBinding().isEqualTo(((VariableDeclaration) l.parameters().get(0)).resolveBinding()); }
  /** Whether a step gives the same kind of stream as it gets. */
  private static boolean isSame(MethodInvocation n) {
    ITypeBinding from = Code.type(n.getExpression()), to = Code.type(n); if (from == null || to == null || !from.getErasure().isEqualTo(to.getErasure())) return false; ITypeBinding[] a = from.getTypeArguments(), b = to.getTypeArguments(); if (a.length != b.length) return false;
    for (int i = 0; i < a.length; i++) if (!plain(a[i]).isEqualTo(plain(b[i])) && !(plain(a[i]).getErasure().isEqualTo(plain(b[i]).getErasure()) && written(a[i]).equals(written(b[i])))) return false; return true;
  }
  private static ITypeBinding plain(ITypeBinding t) { return t.isCapture() ? t.getWildcard() : t; }
  /** A type as somebody would write it: what goes through "x -> x" comes out with a captured "?" inside. */
  private static String written(ITypeBinding t) { return Types.name(t).replace("capture of ", ""); }
  private static boolean isBoxing(MethodInvocation n, Expression by) {
    ITypeBinding[] of = Code.type(n).getTypeArguments(); if (of.length != 1 || !Code.isBox(of[0])) return false; IMethodBinding m = Code.bare(by) instanceof MethodReference ref ? ref.resolveMethodBinding() : gives(by) instanceof MethodInvocation call && call.arguments().size() == 1 && isParameter((Expression) call.arguments().get(0), by) && RedundancyCode.name(call).equals("valueOf") ? call.resolveMethodBinding() : null;
    return m != null && !m.isConstructor() && m.getDeclaringClass().isEqualTo(of[0]) && (m.getName().equals("valueOf") && m.getParameterTypes().length == 1 && m.getParameterTypes()[0].isPrimitive() || m.getName().equals(Code.name(of[0]).equals("java.lang.Integer") ? "intValue" : of[0].getName().equals("Character") ? "charValue" : of[0].getName().toLowerCase() + "Value"));
  }
  /** flatMap(x -> Stream.of(x)), map(…).flatMap(x -> x) */
  private void flat(MethodInvocation n, Expression by, boolean optional) {
    if (!optional && !Code.is(RedundancyCode.owner(n), "java.util.stream.Stream")) return; String type = optional ? "java.util.Optional" : "java.util.stream.Stream";
    if (isSame(n) && (gives(by) instanceof MethodInvocation m && isWrapper(m.resolveMethodBinding(), type) && m.arguments().size() == 1 && isParameter((Expression) m.arguments().get(0), by) || Code.bare(by) instanceof MethodReference ref && isWrapper(ref.resolveMethodBinding(), type))) { cut(n, "wraps each value only to unwrap it"); return; }
    if (optional || !(gives(by) instanceof Expression e && isParameter(e, by) || RedundancyCode.isStatic(by, "java.util.function.Function", "identity", 0)) || !(Code.bare(n.getExpression()) instanceof MethodInvocation before) || !RedundancyCode.name(before).equals("map") || !Code.is(RedundancyCode.owner(before), type)) return;
    String title = "Merge the 'flatMap()' step with the previous 'map()' step"; tell(n, "can take the place of 'map()' before it").fix(title, before.getName(), "flatMap").fix(title, Code.end(n.getExpression()), Code.end(n), "");
  }
  static boolean isWrapper(IMethodBinding m, String type) { return m != null && Modifier.isStatic(m.getModifiers()) && Code.is(m.getDeclaringClass(), type) && (m.getName().equals("of") || type.equals("java.util.Optional") && m.getName().equals("ofNullable")); }

  static MethodInvocation next(MethodInvocation n) { return Code.above(n) instanceof MethodInvocation up && Code.bare(up.getExpression()) == n ? up : null; }
  private static MethodInvocation before(MethodInvocation n) { return n.getExpression() != null && Code.bare(n.getExpression()) instanceof MethodInvocation m ? m : null; }
  private static final Set<String> NOT_MORE = Set.of("filter", "map", "mapToInt", "mapToLong", "mapToDouble", "mapToObj", "boxed", "asLongStream", "asDoubleStream", "peek", "limit", "skip", "takeWhile", "dropWhile", "distinct", "sorted", "unordered", "parallel", "sequential", "onClose");
  /** Whether a stream begins with one element and gets no more on the way: Stream.of(a).map(…) */
  private static boolean isSingle(Expression e) {
    while (Code.bare(e) instanceof MethodInvocation m && RedundancyCalls.isStream(m) && NOT_MORE.contains(RedundancyCode.name(m)) && m.getExpression() != null) e = m.getExpression();
    return Code.bare(e) instanceof MethodInvocation m && RedundancyCalls.isStream(m) && Modifier.isStatic(m.resolveMethodBinding().getModifiers()) && RedundancyCode.name(m).equals("of") && m.arguments().size() == 1 && Code.type((Expression) m.arguments().get(0)) instanceof ITypeBinding t && !t.isArray() && !t.isNullType();
  }
  private void sorted(MethodInvocation n) {
    if (isSingle(n.getExpression())) { cut(n, "has only one element to sort"); return; } MethodInvocation to = next(n); while (to != null && SORTED.contains(RedundancyCode.name(to)) && RedundancyCalls.isStream(to)) to = next(to); if (to == null || !RedundancyCalls.isStream(to)) return; String name = RedundancyCode.name(to);
    if (name.equals("sorted")) { if (isSameOrder(n, to)) cut(n, "sorts what 'sorted()' behind it sorts again"); return; }
    if (UNSORTED.contains(name) || (name.equals("max") || name.equals("min")) && isSameOrder(n, to)) { cut(n, "has no use before '" + name + "()'"); return; }
    if (!name.equals("collect") || to.arguments().size() != 1 || !(Code.bare((Expression) to.arguments().get(0)) instanceof MethodInvocation c) || !Code.is(RedundancyCode.owner(c), COLLECTORS)) return; String into = RedundancyCode.name(c); int count = c.arguments().size(); boolean set = into.equals("toSet") || into.equals("toCollection") && count == 1 && Code.is(made((Expression) c.arguments().get(0)), "java.util.HashSet");
    if (!set && !into.equals("toUnmodifiableSet") && !((into.equals("toMap") || into.equals("toUnmodifiableMap")) && count == 2)) return; Report.Problem problem = cut(n, "has no use before '" + into + "()', which keeps no order");
    if (set) problem.other().fix("Collect to 'LinkedHashSet'", c, (c.getExpression() == null ? "" : r.text(c.getExpression()) + ".") + (c.getExpression() == null ? "~java.util.stream.Collectors." : "") + "toCollection(~java.util.LinkedHashSet::new)");
  }
  /** The class of the objects that "Type::new" or "() -> new Type()" makes. */
  private static ITypeBinding made(Expression e) {
    e = Code.bare(e); if (e instanceof CreationReference c) return c.getType().resolveBinding(); return gives(e) instanceof ClassInstanceCreation c && c.arguments().isEmpty() && c.getAnonymousClassDeclaration() == null ? c.getType().resolveBinding() : null;
  }
  /** Whether sorting by the second order makes the first one forgotten: only equal elements could show it. */
  private static boolean isSameOrder(MethodInvocation a, MethodInvocation b) { Expression x = a.arguments().isEmpty() ? null : (Expression) a.arguments().get(0), y = b.arguments().isEmpty() ? null : (Expression) b.arguments().get(0); return isNatural(x) && isNatural(y) || x != null && y != null && RedundancyCode.same(x, y); }
  private static boolean isNatural(Expression e) { return e == null || RedundancyCode.isStatic(e, "java.util.Comparator", "naturalOrder", 0) || RedundancyCode.isStatic(e, "java.util.Comparator", "reverseOrder", 0) || RedundancyCode.isStatic(e, "java.util.Collections", "reverseOrder", 0); }
  private void distinct(MethodInvocation n) {
    MethodInvocation old = before(n); if (isSingle(n.getExpression()) && !RedundancyCode.name(old).equals("sorted")) { cut(n, "has only one element, which can't come twice"); return; } while (old != null && DISTINCT.contains(RedundancyCode.name(old)) && RedundancyCalls.isStream(old)) old = before(old); if (old != null && RedundancyCode.name(old).equals("distinct") && RedundancyCalls.isStream(old)) { cut(n, "finds nothing after the 'distinct()' before it"); return; }
    MethodInvocation to = next(n); while (to != null && TO_SET.contains(RedundancyCode.name(to)) && RedundancyCalls.isStream(to)) to = next(to); if (to == null || !RedundancyCalls.isStream(to) || !RedundancyCode.name(to).equals("collect") || to.arguments().size() != 1 || !(Code.bare((Expression) to.arguments().get(0)) instanceof MethodInvocation c) || !Code.is(RedundancyCode.owner(c), COLLECTORS)) return;
    String into = RedundancyCode.name(c); if (into.equals("toSet") || into.equals("toUnmodifiableSet") || into.equals("toCollection") && c.arguments().size() == 1 && Code.isA(made((Expression) c.arguments().get(0)), "java.util.Set")) cut(n, "does what the set does that takes the elements");
  }
  private void unordered(MethodInvocation n) { for (MethodInvocation old = before(n); old != null && RedundancyCalls.isStream(old) && !RedundancyCode.name(old).equals("sorted"); old = before(old)) if (RedundancyCode.name(old).equals("unordered")) { cut(n, "says what 'unordered()' before it says already"); return; } }
  private void mode(MethodInvocation n, String name) {
    for (MethodInvocation to = next(n); to != null && RedundancyCalls.isStream(to); to = next(to)) { String later = RedundancyCode.name(to); if (later.equals("parallel") || later.equals("sequential")) { cut(n, "has no effect: '" + later + "()' behind it decides for the whole stream"); return; } }
    for (MethodInvocation old = before(n); old != null; old = before(old)) {
      String first = RedundancyCode.name(old); if (first.equals("parallel") || first.equals("sequential")) return;
      if (!RedundancyCalls.isStream(old)) { if (Code.isA(RedundancyCode.owner(old), "java.util.Collection") && first.equals(name.equals("parallel") ? "parallelStream" : "stream")) cut(n, "says what '" + first + "()' has chosen already"); return; }
    }
  }

  /** groupingBy(a, collectingAndThen(maxBy(b), Optional::get)) */
  void collector(MethodInvocation n) {
    String name = RedundancyCode.name(n); if (!r.on("SimplifyCollector") || !name.startsWith("groupingBy") || n.arguments().size() < 2 || !Code.is(RedundancyCode.owner(n), COLLECTORS)) return; List<?> all = n.arguments(); Expression to = (Expression) all.get(all.size() - 1), value = null; boolean plain = false;
    for (int depth = 0; depth < 4; depth++) {
      if (!(Code.bare(to) instanceof MethodInvocation m) || !Code.is(RedundancyCode.owner(m), COLLECTORS)) return; String own = RedundancyCode.name(m); int count = m.arguments().size();
      if (own.equals("collectingAndThen") && count == 2 && !plain && isGet((Expression) m.arguments().get(1))) { plain = true; to = (Expression) m.arguments().get(0); } else if (own.equals("mapping") && count == 2 && value == null) { value = (Expression) m.arguments().get(0); to = (Expression) m.arguments().get(1); }
      else if (plain && count == 1 && (own.equals("maxBy") || own.equals("minBy") || own.equals("reducing"))) { change(n, name.endsWith("Concurrent") ? "toConcurrentMap" : "toMap", value, own, (Expression) m.arguments().get(0)); return; } else return;
    }
  }
  private static boolean isGet(Expression e) { IMethodBinding m = Code.bare(e) instanceof MethodReference ref ? ref.resolveMethodBinding() : gives(e) instanceof MethodInvocation call && call.arguments().isEmpty() && isParameter(call.getExpression(), e) ? call.resolveMethodBinding() : null; return m != null && m.getName().equals("get") && Code.is(m.getDeclaringClass(), "java.util.Optional"); }
  private void change(MethodInvocation n, String to, Expression value, String own, Expression by) {
    List<?> all = n.arguments(); boolean known = false; for (Object item : r.unit.imports()) known |= item instanceof ImportDeclaration i && i.isStatic() && (i.isOnDemand() && i.getName().getFullyQualifiedName().equals(COLLECTORS) || i.getName().getFullyQualifiedName().equals(COLLECTORS + "." + to));
    String text = (known ? "" : "~" + COLLECTORS + ".") + to + "(" + r.text((ASTNode) all.get(0)) + ", " + (value == null ? "~java.util.function.Function.identity()" : r.text(value)) + ", " + (own.equals("reducing") ? r.text(by) : "~java.util.function.BinaryOperator." + own + "(" + r.text(by) + ")") + (all.size() == 3 ? ", " + r.text((ASTNode) all.get(1)) : "") + ")";
    code.swap(r.add("SimplifyCollector", n.getName(), "'" + to + "()' keeps one value for each key and needs no collector for each group"), "Use 'Collectors." + to + "()' collector", n, text, (ASTNode) all.get(0), value, by, all.size() == 3 ? (ASTNode) all.get(1) : null);
  }
}
