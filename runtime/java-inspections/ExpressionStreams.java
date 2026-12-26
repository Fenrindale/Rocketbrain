import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Steps of a stream that one shorter step can do, and streams that the collection behind them doesn't need. */
final class ExpressionStreams extends ASTVisitor {
  static final String ID = "SimplifyStreamApiCallChains", COUNT = "ReplaceInefficientStreamCount"; private static final String STREAM = "java.util.stream.Stream", LISTS = "toList|toUnmodifiableList";
  private final Report r; private final ExpressionText texts; private final ExpressionValues values; private final ExpressionReads reads; private final ExpressionSources sources; private final ExpressionReferences references; private final boolean on, count;
  ExpressionStreams(Report report, ExpressionText texts, ExpressionValues values, ExpressionReads reads, ExpressionSources sources, ExpressionReferences references) { r = report; this.texts = texts; this.values = values; this.reads = reads; this.sources = sources; this.references = references; on = r.level >= 8 && r.on(ID); count = r.level >= 8 && r.on(COUNT); }

  @Override public boolean visit(MethodInvocation n) {
    String name = n.getName().getIdentifier(); if (count && name.equals("count") && isStep(n, 0, name)) counted(n); if (!on) return true;
    switch (name) {
      case "forEach", "forEachOrdered" -> { MethodInvocation from = opened(n.getExpression()); if (from != null && isStep(n, 1, name)) each(n, from, name); else if (isStep(n, 1, name) && Code.bare(n.getExpression()) instanceof MethodInvocation of && of.getExpression() != null && Code.calls(of, "java.util.Optional", "stream")) { String fix = "Replace 'stream()." + name + "()' with 'ifPresent()'"; cut(add(n.getName(), "An 'Optional' can do this without a stream"), fix, of).fix(fix, n.getName(), "ifPresent"); } }
      case "toArray" -> { if (n.arguments().size() < 2) array(n); }
      case "collect" -> { if (isStep(n, 1, name) && n.typeArguments().isEmpty() && Code.argument(n, 0) instanceof Expression e && Code.calls(e, "java.util.stream.Collectors")) collected(n, (MethodInvocation) Code.bare(e)); }
      case "isEmpty" -> { if (n.arguments().isEmpty()) { empty(n); any(n, true); } }
      case "size" -> { if (n.arguments().isEmpty()) sized(n); }
      case "isPresent" -> { if (n.arguments().isEmpty()) { present(n); any(n, false); } }
      case "findFirst" -> { if (isStep(n, 0, name)) first(n); only(n, 0, name); }
      case "findAny" -> only(n, 0, name);
      case "max", "min", "reduce" -> only(n, 1, name);
      case "takeWhile" -> { if (isStep(n, 1, name)) bounded(n); }
      case "anyMatch", "allMatch", "noneMatch" -> { if (isStep(n, 1, name)) matched(n, name); }
      case "mapToObj" -> { if (isStep(n, 1, name)) boxed(n); sources.look(n, name); }
      case "map" -> { if (isStep(n, 1, name) && Code.argument(n, 0) instanceof LambdaExpression l && l.getBody() instanceof Block b && l.parameters().size() == 1) peeked(n, l, b); if (isStep(n, 1, name)) swapped(n); sources.look(n, name); }
      case "mapToInt", "mapToLong", "mapToDouble", "stream" -> sources.look(n, name);
      default -> { }
    }
    return true;
  }

  // ---- what a chain consists of
  static boolean isStep(Expression e, int count, String... names) { return Code.bare(e) instanceof MethodInvocation m && m.getExpression() != null && m.arguments().size() == count && Code.calls(m, "java.util.stream.BaseStream", names); }
  /** The call that opens the stream of a collection. */
  static MethodInvocation opened(Expression e) { return Code.bare(e) instanceof MethodInvocation m && m.arguments().isEmpty() && Code.calls(m, "java.util.Collection", "stream") ? m : null; }
  static String kind(Expression stream) { ITypeBinding t = Code.type(stream); return t == null ? "" : t.getErasure().getName(); }
  /** What the elements of a stream or a collection are. */
  static ITypeBinding element(Expression e) { ITypeBinding t = Code.type(e); return t == null || t.getTypeArguments().length != 1 ? null : t.getTypeArguments()[0]; }
  private Report.Problem add(Expression at, String message) { return r.add(ID, at, message); }
  /** From the name of a step to the end of its call. */
  private Report.Problem add(MethodInvocation from, MethodInvocation to, String message) { return r.add(ID, from.getName().getStartPosition(), Code.end(to), message); }
  private void tail(Report.Problem problem, String name, MethodInvocation from, MethodInvocation to, String text) { texts.put(problem, name, to, from.getName().getStartPosition(), Code.end(to), text); }
  /** Takes the step out that opens the stream. */
  private Report.Problem cut(Report.Problem problem, String name, MethodInvocation step) { return step.getExpression() == null ? texts.put(problem, name, step, "this") : texts.put(problem, name, step, Code.end(step.getExpression()), Code.end(step), ""); }
  private String receiver(MethodInvocation step) { return step.getExpression() == null ? "this" : r.text(step.getExpression()); }
  /** The "!" in front of a condition. */
  private static PrefixExpression not(Expression e) { return Code.outmost(e).getParent() instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? p : null; }
  /** Keeps the beginning of a chain and writes another end instead of all the rest. */
  private void end(Report.Problem problem, String name, Expression whole, Expression kept, String text) { if (whole.getStartPosition() < kept.getStartPosition()) problem.fix(name, whole.getStartPosition(), kept.getStartPosition(), ""); texts.put(problem, name, whole, Code.end(kept), Code.end(whole), text); }

  /** Whether an expression is the one parameter of a lambda. */
  private static boolean isGiven(Expression e, LambdaExpression l) { return Code.bare(e) instanceof SimpleName s && s.resolveBinding() != null && s.resolveBinding().isEqualTo(((VariableDeclaration) l.parameters().get(0)).resolveBinding()); }

  // ---- a collection does it itself
  private void each(MethodInvocation n, MethodInvocation from, String name) {
    Report.Problem problem = add(n.getName(), "The collection can do this without a stream"); String fix = "Replace 'stream()." + name + "()' with 'forEach()' (may change semantics)";
    // In its own forEach() the collection would call itself for ever.
    if ((from.getExpression() == null || Code.bare(from.getExpression()) instanceof ThisExpression) && Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration m && m.getName().getIdentifier().equals("forEach")) return; cut(problem, fix, from); if (!name.equals("forEach")) problem.fix(fix, n.getName(), "forEach");
  }
  private void array(MethodInvocation n) {
    Expression given = Code.argument(n, 0); MethodInvocation from = opened(n.getExpression());
    if (from != null && isStep(n, n.arguments().size(), "toArray")) { if (given != null && r.level < 11) return; String fix = "Replace 'stream().toArray()' with 'toArray()'"; Report.Problem problem = cut(add(n.getName(), "The collection can do this without a stream"), fix, from); if (given instanceof CreationReference c && Code.is(c.getType().resolveBinding().getComponentType(), "java.lang.Object") || given instanceof LambdaExpression l && ExpressionLambdas.only(l.getBody()) instanceof Expression e && Code.bare(e) instanceof ArrayCreation a && a.dimensions().size() == 1 && isGiven((Expression) a.dimensions().get(0), l) && Code.type(a).getDimensions() == 1 && Code.is(Code.type(a).getComponentType(), "java.lang.Object")) problem.fix(fix, given, ""); return; }
    MethodInvocation list = listed(n.getExpression(), LISTS, true); if (list == null || !Code.calls(n, "java.util.Collection", "toArray")) return; boolean collect = list.getName().getIdentifier().equals("collect"); String text = "";
    if (given instanceof ArrayCreation a) { boolean none = a.getInitializer() != null ? a.getInitializer().expressions().isEmpty() : a.dimensions().size() == 1 && Integer.valueOf(0).equals(((Expression) a.dimensions().get(0)).resolveConstantExpressionValue()); if (!none) return; text = r.text(a.getType().getElementType()) + "[]".repeat(a.getType().getDimensions()) + "::new"; } else if (given != null) { if (Code.type(given) == null || Code.type(given).isArray()) return; text = r.text(given); }
    end(add(n.getName(), "The stream can make the array itself"), "Replace '" + (collect ? "collect" : "toList") + "().toArray()' with 'toArray()'", n, list.getExpression(), ".toArray(" + text + ")");
  }

  // ---- toList(), collect(Collectors.toList())
  /** The step that makes a list, or another collection, of a stream. */
  private static MethodInvocation listed(Expression e, String collectors, boolean plain) {
    if (!(Code.bare(e) instanceof MethodInvocation m) || m.getExpression() == null || !Code.is(Code.type(m.getExpression()), STREAM)) return null; if (plain && isStep(m, 0, "toList")) return m;
    return isStep(m, 1, "collect") && Code.calls(Code.argument(m, 0), "java.util.stream.Collectors") && ((MethodInvocation) Code.bare(Code.argument(m, 0))).getName().getIdentifier().matches(collectors) ? m : null;
  }
  private void empty(MethodInvocation n) {
    MethodInvocation list = listed(n.getExpression(), "toList|toSet|toUnmodifiableList|toUnmodifiableSet", true); if (list == null) return; PrefixExpression not = not(n); Expression whole = not == null ? n : not;
    if (isStep(list.getExpression(), 1, "filter")) { String name = not == null ? "noneMatch" : "anyMatch"; MethodInvocation filter = (MethodInvocation) Code.bare(list.getExpression()); end(add(n.getName(), "The stream needn't be collected to know this"), "Replace with '" + name + "()'", whole, filter.getExpression(), "." + name + "(" + r.text(Code.argument(filter, 0)) + ")"); }
    else if (r.level >= 11 || not != null) { String name = "findFirst()." + (not == null ? "isEmpty()" : "isPresent()"); end(add(n.getName(), "The stream needn't be collected to know this"), "Replace with '" + name + "'", whole, list.getExpression(), "." + name); }
  }
  private void sized(MethodInvocation n) {
    MethodInvocation list = listed(n.getExpression(), LISTS, false); if (list == null) return; Report.Problem problem = add(list.getName(), "The stream can count without a list"); boolean plain = isLong(n) || !ExpressionText.isUsed(n) || Code.above(n) instanceof InfixExpression i && ExpressionText.rank(i) >= ExpressionText.ORDER && ExpressionText.rank(i) <= ExpressionText.EQUAL;
    end(problem, "Replace with 'count()'", n, list.getExpression(), ".count()"); if (!plain) problem.fix("Replace with 'count()'", n.getStartPosition(), n.getStartPosition(), "(int) ");
  }
  /** Whether a long is taken as it is. */
  private static boolean isLong(Expression e) {
    ASTNode at = Code.outmost(e), up = at.getParent(); if (up instanceof Assignment a) return a.getRightHandSide() == at && Code.isPrimitive(Code.type(a.getLeftHandSide()), "long"); if (up instanceof MethodInvocation m) return Code.calls(m, "java.lang.Math", "toIntExact");
    return (up instanceof VariableDeclaration || up instanceof ReturnStatement) && Code.isPrimitive(Code.wanted(e), "long");
  }

  private void collected(MethodInvocation n, MethodInvocation how) {
    String name = how.getName().getIdentifier(), shown = "Replace 'collect(" + name + "())' with "; List<?> given = how.arguments(); if (!Code.is(Code.type(n.getExpression()), STREAM)) return;
    switch (name) {
      case "counting" -> shorter(n, shown + "'count()'", "count()", "Long");
      case "maxBy", "minBy" -> shorter(n, shown + "'" + name.substring(0, 3) + "()' (may change semantics when result is null)", name.substring(0, 3) + "(" + r.text((ASTNode) given.get(0)) + ")", null);
      case "mapping" -> shorter(n, shown + "'map().collect()'", "map(" + r.text((ASTNode) given.get(0)) + ").collect(" + r.text((ASTNode) given.get(1)) + ")", null);
      case "reducing" -> { if (given.size() == 3) shorter(n, shown + "'map().reduce()'", "map(" + r.text((ASTNode) given.get(1)) + ").reduce(" + r.text((ASTNode) given.get(0)) + ", " + r.text((ASTNode) given.get(2)) + ")", null); else shorter(n, shown + "'reduce()'" + (given.size() == 1 ? " (may change semantics when result is null)" : ""), "reduce(" + inside(how) + ")", null); }
      case "summingInt", "summingLong", "summingDouble" -> { String kind = name.substring(7); shorter(n, shown + "'mapTo" + kind + "().sum()'", "mapTo" + kind + "(" + r.text((ASTNode) given.get(0)) + ").sum()", kind.equals("Int") ? "Integer" : kind); }
      case "toUnmodifiableList" -> { if (r.level >= 16 && isFitting(n, true)) shorter(n, shown + "'toList()'", "toList()", null); }
      case "toList" -> { if (r.level >= 16 && isFitting(n, false) && reads.isRead(n)) { if (!(Code.above(n) instanceof MethodInvocation m && m.getExpression() == Code.outmost(n) && m.getName().getIdentifier().equals("isEmpty"))) { shorter(n, shown + "'toList()'", "toList()", null); return; } } copied(n, "java.util.ArrayList"); }
      case "toSet" -> copied(n, "java.util.HashSet");
      case "toCollection" -> { String type = made((Expression) given.get(0)); if (type != null) copied(n, type); }
      case "joining" -> { if (given.isEmpty() || given.size() == 1 && ExpressionSources.isFixed((Expression) given.get(0))) joined(n, given.isEmpty() ? "\"\"" : r.text((ASTNode) given.get(0))); }
      default -> { }
    }
  }
  private String inside(MethodInvocation call) { return r.text(((ASTNode) call.arguments().get(0)).getStartPosition(), Code.end((ASTNode) call.arguments().get(call.arguments().size() - 1))); }
  /** box: the class of the result until now, where the new one is a plain number. */
  private void shorter(MethodInvocation n, String name, String text, String box) {
    Report.Problem problem = add(n, n, "The stream has a step of its own for this"); boolean called = box != null && Code.above(n) instanceof MethodInvocation m && m.getExpression() == Code.outmost(n); if (called) problem.fix(name, n.getStartPosition(), n.getStartPosition(), "((" + box + ") "); tail(problem, name, n, n, text + (called ? ")" : ""));
  }
  /** Whether a list with exactly these elements can stand at the place. */
  private static boolean isFitting(MethodInvocation n, boolean open) {
    ASTNode up = Code.above(n); Expression at = n; while (up instanceof ConditionalExpression c) { at = c; up = Code.above(c); } ITypeBinding wanted = Code.wanted(at), own = element(n.getExpression()); if (wanted == null) return true; if (!Code.is(wanted, "java.util.List", "java.util.Collection", "java.util.SequencedCollection")) return open;
    if (wanted.getTypeArguments().length != 1) return true; ITypeBinding one = wanted.getTypeArguments()[0]; return one.isWildcardType() || one.isCapture() || one.isTypeVariable() || own != null && own.isEqualTo(one);
  }
  /** The class that "ArrayList::new" or "() -&gt; new ArrayList&lt;&gt;()" makes, when it can also be made of another collection. */
  private static String made(Expression e) {
    e = Code.bare(e); ITypeBinding t = null; if (e instanceof CreationReference c) t = c.getType().resolveBinding(); else if (e instanceof LambdaExpression l && ExpressionLambdas.only(l.getBody()) instanceof Expression only && Code.bare(only) instanceof ClassInstanceCreation c && c.arguments().isEmpty() && c.getAnonymousClassDeclaration() == null) t = Code.type(c);
    if (t == null || !Code.isA(t, "java.util.Collection") || !Code.name(t).startsWith("java.")) return null; for (IMethodBinding m : t.getErasure().getDeclaredMethods()) if (m.isConstructor() && Modifier.isPublic(m.getModifiers()) && m.getParameterTypes().length == 1 && Code.is(m.getParameterTypes()[0], "java.util.Collection")) return Code.name(t); return null;
  }
  private void copied(MethodInvocation n, String type) { MethodInvocation from = opened(n.getExpression()); if (from != null) texts.put(add(from, n, "A constructor makes the same without a stream"), "Replace with '" + type + "' constructor", n, "new ~" + type + "<>(" + receiver(from) + ")"); }
  private void joined(MethodInvocation n, String between) {
    MethodInvocation from = opened(n.getExpression()); String all; if (from != null) all = ", " + receiver(from); else if (!(Code.bare(n.getExpression()) instanceof MethodInvocation m)) return; else if (Code.calls(m, "java.util.Arrays", "stream") && m.arguments().size() == 1) all = ", " + inside(m); else if (Code.calls(m, STREAM, "of") && (m.arguments().size() != 1 || isArray(Code.argument(m, 0)))) all = m.arguments().isEmpty() ? "" : ", " + inside(m); else return;
    if (Code.isA(ExpressionSources.bound(element(n.getExpression())), "java.lang.CharSequence")) texts.put(add(n.getName(), "'String.join()' does this without a stream"), "Replace with 'String.join'", n, "String.join(" + between + all + ")");
  }
  static boolean isArray(Expression e) { return Code.type(e) != null && Code.type(e).isArray() && !Code.type(e).getComponentType().isPrimitive(); }

  /** iterate(a, step).takeWhile(test) is iterate(a, test, step). */
  private void bounded(MethodInvocation n) {
    if (!(Code.bare(n.getExpression()) instanceof MethodInvocation from) || from.arguments().size() != 2 || !Code.calls(from, "java.util.stream.BaseStream", "iterate")) return; Expression step = Code.argument(from, 1); String name = "Replace with three-arg 'iterate()'"; Report.Problem problem = add(n.getName(), "'iterate()' can stop by itself");
    problem.fix(name, step.getStartPosition(), step.getStartPosition(), r.text(Code.argument(n, 0)) + ", "); cut(problem, name, n);
  }

  // ---- searches
  private void present(MethodInvocation n) {
    if (!isStep(n.getExpression(), 0, "findFirst", "findAny") || !Code.is(Code.type(Code.receiver(n.getExpression())), STREAM) || !isStep(Code.receiver(n.getExpression()), 1, "filter")) return; MethodInvocation filter = (MethodInvocation) Code.bare(Code.receiver(n.getExpression()));
    tail(r.add(ID, filter.getName().getStartPosition(), Code.end(n.getName()), "One step asks the same"), "Replace 'filter()." + ((MethodInvocation) Code.bare(n.getExpression())).getName() + "().isPresent()' with 'anyMatch()'", filter, n, "anyMatch(" + r.text(Code.argument(filter, 0)) + ")");
  }
  /** all.stream().findAny().isPresent() is !all.isEmpty(). */
  private void any(MethodInvocation n, boolean empty) {
    if (!isStep(n.getExpression(), 0, "findFirst", "findAny") || !(opened(Code.receiver(n.getExpression())) instanceof MethodInvocation from) || from.getExpression() == null) return; PrefixExpression not = not(n); String name = empty == (not == null) ? "isEmpty()" : "!isEmpty()";
    Report.Problem problem = add(n.getName(), "The collection knows this without a stream"); if (ExpressionText.isUsed(n)) texts.put(problem, "Replace with '" + name + "'", not == null ? n : not, (name.startsWith("!") ? "!" : "") + texts.before(from.getExpression()) + ".isEmpty()");
  }
  /** What is found among one element is this element. */
  private void only(MethodInvocation n, int count, String name) {
    if (!isStep(n, count, name) || !(Code.bare(n.getExpression()) instanceof MethodInvocation of) || !Code.calls(of, STREAM, "of") || of.resolveMethodBinding().isVarargs()) return; texts.put(add(of.getName(), "One element needs no stream"), "Replace with 'Optional.of'", n, "~java.util.Optional.of(" + r.text(Code.argument(of, 0)) + ")");
  }
  private void first(MethodInvocation n) {
    if (!isStep(n.getExpression(), 1, "sorted")) return; MethodInvocation sorted = (MethodInvocation) Code.bare(n.getExpression()); Expression by = Code.argument(sorted, 0); boolean turned = Code.calls(by, "java.util.Comparator", "reversed") && Code.receiver(by) != null; String name = turned ? "max" : "min";
    end(add(n.getName(), "The stream needn't be sorted for this"), "Replace with '" + name + "()'", n, sorted.getExpression(), "." + name + "(" + r.text(turned ? Code.receiver(by) : by) + ")");
  }
  private void matched(MethodInvocation n, String name) {
    Expression test = Code.bare(Code.argument(n, 0)); String kind = kind(n.getExpression()); PrefixExpression not = not(n), inner = test instanceof LambdaExpression l && l.getBody() instanceof Expression e && Code.bare(e) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? p : null;
    // One place has one problem: what else can be done there is another fix of it.
    Report.Problem at = name.equals("allMatch") ? contained(n, test) : name.equals("anyMatch") ? sources.contained(n, test) : null; if (at == null && kind.equals("Stream")) at = merged(n, name, test);
    if (name.equals("anyMatch") && not != null) { if (inner == null) turn(at, n, not, null, "!" + kind + ".anyMatch(...)", "noneMatch"); else turn(at, n, not, inner, "!" + kind + ".anyMatch(x -> !(...))", "allMatch"); }
    if (name.equals("noneMatch")) { if (not != null) at = turn(at, n, not, null, "!" + kind + ".noneMatch(...)", "anyMatch"); if (inner != null) turn(at, n, null, inner, kind + ".noneMatch(x -> !(...))", "allMatch"); }
    if (name.equals("allMatch") && inner != null) turn(at, n, not, inner, (not == null ? "" : "!") + kind + ".allMatch(x -> !(...))", not == null ? "noneMatch" : "anyMatch");
  }
  private Report.Problem turn(Report.Problem at, MethodInvocation n, PrefixExpression not, PrefixExpression inner, String from, String to) {
    String name = "Replace " + from + " with " + to + "(...)"; Report.Problem problem = (at == null ? add(n.getName(), "The other question needs no '!'") : at.other()).fix(name, n.getName(), to); if (not != null) { problem.fix(name, not.getStartPosition(), n.getStartPosition(), ""); if (Code.end(not) > Code.end(n)) problem.fix(name, Code.end(n), Code.end(not), ""); }
    if (inner != null) texts.put(problem, name, inner, r.text(Code.bare(inner.getOperand()))); return problem;
  }
  /** map(f).anyMatch(x -&gt; x) */
  private Report.Problem merged(MethodInvocation n, String name, Expression test) {
    if (!isStep(n.getExpression(), 1, "map") || !Code.is(Code.type(Code.receiver(n.getExpression())), STREAM)) return null; Boolean same = null; boolean open = false;
    if (test instanceof ExpressionMethodReference f) { open = f.getName().getIdentifier().equals("equals"); same = f.getName().getIdentifier().equals("booleanValue") ? Boolean.TRUE : f.getName().getIdentifier().equals("equals") ? fixed(f.getExpression()) : null; }
    if (test instanceof LambdaExpression l && l.parameters().size() == 1 && ExpressionLambdas.only(l.getBody()) instanceof Expression e) {
      Expression only = Code.bare(e); if (Code.calls(only, "java.lang.Boolean", "booleanValue") && Code.receiver(only) != null) only = Code.bare(Code.receiver(only)); if (isGiven(only, l)) same = true; else if (Code.calls(only, "java.lang.Object", "equals") && Code.receiver(only) != null && isGiven(Code.argument(only, 0), l)) { same = fixed(Code.receiver(only)); open = true; }
    }
    // Boolean.TRUE.equals(null) is an answer, a question without one isn't.
    MethodInvocation map = (MethodInvocation) Code.bare(n.getExpression()); if (same == null || !same && name.equals("anyMatch") || open && !values.answers(Code.argument(map, 0))) return null; String now = same ? name : name.equals("allMatch") ? "noneMatch" : "allMatch";
    Report.Problem problem = add(n.getName(), "The step before can be the question"); end(problem, "Merge with previous 'map()' call", n, map.getExpression(), "." + now + "(" + r.text(Code.argument(map, 0)) + ")"); return problem;
  }
  /** The value of Boolean.TRUE and Boolean.FALSE. */
  static Boolean fixed(Expression e) { return Code.variable(e) instanceof IVariableBinding v && Code.is(v.getDeclaringClass(), "java.lang.Boolean") ? v.getName().equals("TRUE") ? Boolean.TRUE : v.getName().equals("FALSE") ? Boolean.FALSE : null : null; }
  /** all.stream().allMatch(other::contains) */
  private Report.Problem contained(MethodInvocation n, Expression test) {
    MethodInvocation from = opened(n.getExpression()); if (from == null) return null; Expression in = null; if (test instanceof ExpressionMethodReference f && f.getName().getIdentifier().equals("contains")) in = f.getExpression();
    if (test instanceof LambdaExpression l && l.parameters().size() == 1 && ExpressionLambdas.only(l.getBody()) instanceof Expression e && Code.calls(e, "java.util.Collection", "contains") && Code.receiver(e) != null) { if (isGiven(Code.argument(e, 0), l) && Code.uses(Code.receiver(e), ((VariableDeclaration) l.parameters().get(0)).resolveBinding()).isEmpty()) in = Code.receiver(e); }
    return in == null || !Code.isA(Code.type(in), "java.util.Collection") ? null : texts.put(add(n.getName(), "'containsAll()' asks the same"), "Replace with 'containsAll'", n, texts.before(in) + ".containsAll(" + receiver(from) + ")");
  }

  // ---- other steps
  private void boxed(MethodInvocation n) {
    String box = switch (kind(n.getExpression())) { case "IntStream" -> "java.lang.Integer"; case "LongStream" -> "java.lang.Long"; case "DoubleStream" -> "java.lang.Double"; default -> null; }; if (box == null || !Code.is(element(n), box)) return; Expression f = Code.bare(Code.argument(n, 0));
    boolean same = f instanceof CreationReference c && Code.is(c.getType().resolveBinding(), box) || f instanceof ExpressionMethodReference m && m.getName().getIdentifier().equals("valueOf") && Code.is(Code.type(m.getExpression()), box);
    if (f instanceof LambdaExpression l && l.parameters().size() == 1 && ExpressionLambdas.only(l.getBody()) instanceof Expression e) { Expression only = Code.bare(e); if (Code.calls(only, box, "valueOf") && ((MethodInvocation) only).arguments().size() == 1) only = Code.bare(Code.argument(only, 0)); else if (only instanceof ClassInstanceCreation c && c.arguments().size() == 1 && Code.is(Code.type(c), box)) only = Code.bare((Expression) c.arguments().get(0)); same = isGiven(only, l); }
    if (same) tail(add(n.getName(), "'boxed()' says the same"), "Replace with 'boxed'", n, n, "boxed()");
  }
  /** filter(x -&gt; test(x.name())).map(x -&gt; x.name()): only the name is tested. */
  private void swapped(MethodInvocation n) {
    IMethodBinding part = asked(Code.argument(n, 0)); if (part == null || !n.typeArguments().isEmpty() || !(n.getExpression() instanceof MethodInvocation filter) || !isStep(filter, 1, "filter") || !(filter.arguments().get(0) instanceof LambdaExpression l) || l.parameters().size() != 1) return;
    IVariableBinding v = ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); List<SimpleName> uses = v == null ? List.of() : Code.uses(l.getBody(), v); if (uses.size() != 1 || !(Code.above(uses.get(0)) instanceof MethodInvocation m) || m.getExpression() != Code.outmost(uses.get(0)) || m.resolveMethodBinding() == null || !part.getMethodDeclaration().isEqualTo(m.resolveMethodBinding().getMethodDeclaration())) return;
    Report.Problem problem = add(n.getName(), "The filter only looks at what comes next");
    // A number object isn't compared or converted like the number.
    if (part.getReturnType().isPrimitive() && (Code.above(m) instanceof CastExpression || Code.above(m) instanceof InfixExpression i && Set.of("==", "!=").contains(i.getOperator().toString()) && Common.operands(i).stream().anyMatch(e -> Code.isBox(Code.type(e))))) return;
    String name = ExpressionFunctions.part(n, l.getBody(), part.getName(), v.getName()); int from = filter.getName().getStartPosition(), at = n.getName().getStartPosition(), body = l.getBody().getStartPosition(), end = Code.end(l.getBody());
    texts.put(problem, "Swap 'filter()' and 'map()'", n, from, Code.end(n), r.text(at, Code.end(n)) + r.text(Code.end(filter), at) + r.text(from, l.getStartPosition()) + name + " -> " + r.text(body, m.getStartPosition()) + name + r.text(Code.end(m), end) + r.text(Code.end(l), Code.end(filter)));
  }
  /** The method without arguments that a function calls on its parameter. The parts of a map's entry have a rule of their own. */
  private static IMethodBinding asked(Expression f) {
    IMethodBinding m = f instanceof ExpressionMethodReference a ? a.resolveMethodBinding() : f instanceof LambdaExpression l && l.parameters().size() == 1 && ExpressionLambdas.only(l.getBody()) instanceof Expression e && Code.bare(e) instanceof MethodInvocation c && c.getExpression() != null && isGiven(c.getExpression(), l) ? c.resolveMethodBinding() : null;
    return m == null || m.getParameterTypes().length > 0 || Modifier.isStatic(m.getModifiers()) || Set.of("getKey", "getValue").contains(m.getName()) && Code.isA(m.getDeclaringClass(), "java.util.Map.Entry") ? null : m;
  }
  /** map(x -&gt; { x.go(); return x; }) */
  private void peeked(MethodInvocation n, LambdaExpression l, Block b) {
    IVariableBinding v = ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); List<Statement> all = Code.list(b); if (v == null || all.size() < 2 || !(all.get(all.size() - 1) instanceof ReturnStatement last) || !(Code.bare(last.getExpression()) instanceof SimpleName s) || !v.isEqualTo(s.resolveBinding()) || Code.uses(b, v).stream().anyMatch(Code::isWritten)) return; int[] returns = { 0 };
    b.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement one) { returns[0]++; return false; } @Override public boolean visit(LambdaExpression one) { return false; } @Override public boolean visit(AnonymousClassDeclaration one) { return false; } @Override public boolean visit(TypeDeclarationStatement one) { return false; } }); if (returns[0] != 1) return;
    Report.Problem problem = add(n.getName(), "The step gives back what it gets"); String name = "Replace with 'peek'"; ITypeBinding now = Code.type(n), before = Code.type(n.getExpression());
    // The new step can't widen the type of the stream.
    if (now == null || before == null || !now.isEqualTo(before)) return; problem.fix(name, n.getName(), "peek"); Expression only = all.size() == 2 ? Code.expression(all.get(0)) : null;
    if (only != null && texts.lost(b.getStartPosition(), Code.end(b), r.text(only)).stream().allMatch(c -> c.getStartPosition() < only.getStartPosition() || Code.end(c) <= last.getStartPosition() && r.text(Code.end(all.get(0)), c.getStartPosition()).contains("\n"))) { ExpressionReferences.Short known = references.of(only, List.of(v), l); if (known != null && known.safe()) texts.put(problem, name, l, known.text()); else texts.put(problem, name, b, r.text(only)); return; }
    int from = last.getStartPosition(), to = Code.end(last); String line = r.text(Code.end(all.get(all.size() - 2)), from); if (line.isBlank()) from = Code.end(all.get(all.size() - 2)); problem.fix(name, from, to, "");
  }

  // ---- count()
  private void counted(MethodInvocation n) {
    MethodInvocation from = opened(n.getExpression()); if (from != null) { size(n, from, "Collection.size()"); return; } Expression before = Code.bare(n.getExpression()); if (before instanceof MethodInvocation chars && chars.arguments().isEmpty() && Code.calls(chars, "java.lang.CharSequence", "chars")) { size(n, chars, "CharSequence.length()"); return; }
    if (isStep(before, 1, "flatMap") && Code.is(Code.type(Code.receiver(before)), STREAM) && opening(Code.argument(before, 0)) instanceof SimpleName stream) {
      String name = "Replace with 'Stream.mapToLong().sum()'"; r.add(COUNT, n.getName(), "The sizes can be added without a look at each element").fix(name, ((MethodInvocation) before).getName(), "mapToLong").fix(name, stream, "size").fix(name, n.getName(), "sum"); return;
    }
    // Behind limit(1) there is nothing to save, and what peek() does would happen less often.
    if (isStep(before, 1, "limit") && Code.isWholeValue(Code.argument(before, 0), 1)) return; for (Expression at = before; at instanceof MethodInvocation step; at = Code.bare(step.getExpression())) if (isStep(step, 1, "peek")) return;
    if (!(Code.above(n) instanceof InfixExpression i) || i.hasExtendedOperands()) return; boolean left = i.getLeftOperand() == Code.outmost(n); if (!((left ? i.getRightOperand() : i.getLeftOperand()).resolveConstantExpressionValue() instanceof Number limit) || limit.longValue() < 0 || limit.longValue() > 1 || !(limit instanceof Integer || limit instanceof Long)) return;
    String sign = left ? i.getOperator().toString() : Common.mirrored(i.getOperator().toString()); boolean one = limit.longValue() == 1, some; if (one ? sign.equals(">=") : sign.equals(">") || sign.equals("!=")) some = true; else if (one ? sign.equals("<") : sign.equals("==") || sign.equals("<=")) some = false; else return;
    boolean filter = isStep(before, 1, "filter") && Code.is(Code.type(before), STREAM); String now = filter ? some ? "anyMatch()" : "noneMatch()" : some ? "findAny().isPresent()" : "findAny().isEmpty()"; if (!filter && !some && r.level < 11) return;
    end(r.add(COUNT, n.getName(), "It isn't necessary to count all elements for this"), "Replace with 'stream." + now + "'", i, filter ? Code.receiver(before) : n.getExpression(), "." + (filter ? now.substring(0, now.length() - 1) + r.text(Code.argument(before, 0)) + ")" : now));
  }
  /** The name "stream" in x -&gt; x.stream() or Collection::stream. */
  private static SimpleName opening(Expression f) {
    if (f instanceof ExpressionMethodReference m) return m.getName().getIdentifier().equals("stream") && Code.isA(Code.type(m.getExpression()), "java.util.Collection") ? m.getName() : null; if (f instanceof TypeMethodReference m) return m.getName().getIdentifier().equals("stream") && Code.isA(m.getType().resolveBinding(), "java.util.Collection") ? m.getName() : null;
    MethodInvocation made = f instanceof LambdaExpression l && ExpressionLambdas.only(l.getBody()) instanceof Expression e ? opened(e) : null; return made == null ? null : made.getName();
  }
  private void size(MethodInvocation n, MethodInvocation from, String method) {
    String name = "Replace with '" + method + "'"; ASTNode up = Code.above(n); boolean cast = up instanceof CastExpression c && Code.isWhole(Code.type(c)), whole = cast && Code.isPrimitive(Code.type((Expression) up), "int"); Expression at = whole ? (Expression) up : n;
    texts.put(r.add(COUNT, n.getName(), "'" + method + "' knows this without a stream"), name, at, (cast || isLong(n) || !ExpressionText.isUsed(n) ? "" : "(long) ") + (from.getExpression() == null ? "" : r.text(from.getExpression()) + ".") + method.substring(method.indexOf('.') + 1));
  }
}
