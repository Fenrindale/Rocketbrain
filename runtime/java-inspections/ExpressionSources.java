import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;

/** Streams that can begin with something simpler: an array, the keys of a map, the values themselves. */
final class ExpressionSources {
  private static final String ID = ExpressionStreams.ID;
  private final Report r; private final ExpressionText texts; private final ExpressionValues values; private final ExpressionFunctions functions; private final ExpressionReferences references;
  ExpressionSources(Report report, ExpressionText texts, ExpressionValues values, ExpressionFunctions functions, ExpressionReferences references) { r = report; this.texts = texts; this.values = values; this.functions = functions; this.references = references; }

  void look(MethodInvocation n, String name) {
    if (name.equals("stream")) { if (n.arguments().isEmpty() && Code.calls(n, "java.util.Collection", "stream")) opened(n); else if (n.arguments().size() == 2 && Code.calls(n, "java.util.stream.StreamSupport", "stream")) supported(n); return; }
    if (!ExpressionStreams.isStep(n, 1, name)) return; Expression before = Code.bare(n.getExpression()); if (Code.calls(before, "java.util.stream.IntStream", "range") && ((MethodInvocation) before).arguments().size() == 2) { ranged(n, (MethodInvocation) before, name); return; }
    List<LambdaExpression> tests = new ArrayList<>(); while (ExpressionStreams.isStep(before, 1, "filter") && Code.argument((MethodInvocation) before, 0) instanceof LambdaExpression l) { tests.add(l); before = Code.bare(((MethodInvocation) before).getExpression()); }
    MethodInvocation from = ExpressionStreams.opened(before); if (from != null && Code.calls(from.getExpression(), "java.util.Map", "entrySet") && !name.equals("mapToObj")) entries(n, from, name, tests);
  }
  static ITypeBinding bound(ITypeBinding t) { if (t == null) return null; if (t.isWildcardType() && t.getBound() != null && t.isUpperbound()) return t.getBound(); if (t.isCapture() && t.getWildcard() != null) return bound(t.getWildcard()); return t; }

  // ---- Arrays.asList("a", "b").stream()
  private void opened(MethodInvocation n) {
    if (!(Code.bare(n.getExpression()) instanceof MethodInvocation from)) return; List<?> given = from.arguments(); String own = from.getName().getIdentifier(), in, now = "Stream.of"; if (Code.calls(from, "java.util.Arrays", "asList")) in = "Arrays"; else if (Code.calls(from, "java.util.List", "of")) in = "List"; else if (Code.calls(from, "java.util.Collections", "emptyList", "emptySet", "singletonList", "singleton")) in = "Collections"; else { if (Code.calls(from, "java.util.Collections", "nCopies")) repeated(n, from); return; }
    if (!Modifier.isStatic(from.resolveMethodBinding().getModifiers())) return; boolean array = given.size() == 1 && ExpressionStreams.isArray((Expression) given.get(0)); if (own.startsWith("empty")) now = "Stream.empty"; else if (in.equals("Arrays") && array) now = "Arrays.stream";
    String types = from.typeArguments().isEmpty() ? own.startsWith("singleton") && array ? "<" + references.name(Code.type((Expression) given.get(0)), n) + ">" : "" : "<" + r.text(((ASTNode) from.typeArguments().get(0)).getStartPosition(), Code.end((ASTNode) from.typeArguments().get(from.typeArguments().size() - 1))) + ">"; if (now.equals("Arrays.stream")) types = "";
    // The parentheses keep what is said between them.
    String inside = r.text(from.getName().getStartPosition() + own.length(), Code.end(from)); texts.put(r.add(ID, n.getName(), "The stream needs no list"), "Replace " + in + "." + own + "().stream() with " + now + "()", n, (now.startsWith("Arrays") ? "~java.util.Arrays." : "~java.util.stream.Stream.") + types + now.substring(now.indexOf('.') + 1) + inside);
  }
  /** Collections.nCopies(n, "").stream().map(x -&gt; text) */
  private void repeated(MethodInvocation n, MethodInvocation from) {
    if (!(Code.above(n) instanceof MethodInvocation map) || map.getExpression() != Code.outmost(n) || !ExpressionStreams.isStep(map, 1, "map", "mapToInt", "mapToLong", "mapToDouble") || !(Code.argument(map, 0) instanceof LambdaExpression l) || !(l.getBody() instanceof Expression body) || l.parameters().size() != 1 || !Code.uses(body, ((VariableDeclaration) l.parameters().get(0)).resolveBinding()).isEmpty() || !isFixed(Code.argument(from, 1))) return;
    texts.put(r.add(ID, n.getName(), "The stream needs no list of copies"), "Replace with 'Stream.generate()'", map, "~java.util.stream." + map.getName().getIdentifier().replaceFirst("map(To)?", "") + "Stream.generate(() -> " + r.text(body) + ").limit(" + r.text(Code.argument(from, 0)) + ")");
  }
  private void supported(MethodInvocation n) {
    if (!(Code.bare(Code.argument(n, 0)) instanceof MethodInvocation parts) || !parts.getName().getIdentifier().equals("spliterator") || parts.getExpression() == null || !Code.isA(Code.type(parts.getExpression()), "java.util.Collection") || !(Code.argument(n, 1) instanceof BooleanLiteral side)) return; String now = "." + (side.booleanValue() ? "parallelStream()" : "stream()");
    texts.put(r.add(ID, n.getName(), "The collection opens the stream itself"), "Replace with '" + texts.shown(Code.bare(parts.getExpression())) + now + "' call", n, r.text(parts.getExpression()) + now);
  }

  /** Stream.of("a", "b").anyMatch(text::equals) */
  Report.Problem contained(MethodInvocation n, Expression test) {
    if (!(Code.bare(n.getExpression()) instanceof MethodInvocation from) || from.arguments().isEmpty()) return null; boolean array = from.arguments().size() == 1 && ExpressionStreams.isArray(Code.argument(from, 0)); if (!(Code.calls(from, "java.util.stream.Stream", "of") && Modifier.isStatic(from.resolveMethodBinding().getModifiers()) && (array || from.arguments().size() > 1)) && !(Code.calls(from, "java.util.Arrays", "stream") && array)) return null;
    // List.of(…) can't be asked for null, where an ordinary list only says no.
    Expression what = null; boolean safe = true;
    if (test instanceof ExpressionMethodReference f && f.getName().getIdentifier().equals("equals")) what = f.getExpression(); if (test instanceof LambdaExpression l && l.parameters().size() == 1 && ExpressionLambdas.only(l.getBody()) instanceof Expression e && Code.bare(e) instanceof MethodInvocation call && call.getName().getIdentifier().equals("equals")) {
      IVariableBinding v = ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); Expression a = Code.calls(call, "java.util.Objects", "equals") && call.arguments().size() == 2 ? Code.argument(call, 0) : call.arguments().size() == 1 ? call.getExpression() : null, b = Code.argument(call, call.arguments().size() - 1); if (a == null) return null;
      if (Common.is(a, v) && Code.uses(b, v).isEmpty()) { what = b; safe = values.isPresent(b); } else if (Common.is(b, v) && Code.uses(a, v).isEmpty()) { what = a; safe = call.arguments().size() == 1 || values.isPresent(a); }
      if (what == null || !isFixed(what)) return null;
    }
    if (what == null || what instanceof Name name && name.resolveBinding() instanceof ITypeBinding) return null; boolean plain = !array && r.level >= 9 && safe && from.arguments().stream().allMatch(item -> values.isPresent((Expression) item));
    return texts.put(r.add(ID, n.getName(), "A list can be asked without a stream"), "Replace with 'List.contains()'", n, (plain ? "~java.util.List.of(" : "~java.util.Arrays.asList(") + r.text(((ASTNode) from.arguments().get(0)).getStartPosition(), Code.end((ASTNode) from.arguments().get(from.arguments().size() - 1))) + ").contains(" + r.text(what) + ")");
  }
  /** Whether it is the same for every item: a constant or a variable that nobody writes again. */
  static boolean isFixed(Expression e) {
    e = Code.bare(e); if (e.resolveConstantExpressionValue() != null || e instanceof TypeLiteral || e instanceof NullLiteral) return true; IVariableBinding v = Code.variable(e); if (v == null) return false;
    return !v.isField() || Modifier.isFinal(v.getModifiers()) && (Modifier.isStatic(v.getModifiers()) || e instanceof SimpleName || e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression);
  }

  // ---- a function that takes a part of its parameter
  /** A new function for a step: its one parameter is what the parts were until now. */
  private String function(LambdaExpression l, ITypeBinding type, Predicate<Expression> is, List<Expression> parts, String name, ASTNode at) {
    ExpressionReferences.Short found = ExpressionLambdas.only(l.getBody()) instanceof Expression e ? references.with(e, List.of(new ExpressionReferences.Taken(type, is)), at) : null; if (found != null && found.safe()) return found.text();
    Map<ASTNode, String> now = new LinkedHashMap<>(); for (Expression one : parts) now.put(one, name); return name + " -> " + functions.with(l.getBody(), now);
  }
  private static List<Expression> parts(ASTNode in, Predicate<Expression> is) { List<Expression> all = new ArrayList<>(); in.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { if (n instanceof Expression e && !(n instanceof ParenthesizedExpression) && is.test(e)) { all.add(e); return false; } return true; } }); return all; }

  // ---- map.entrySet().stream().map(e -> e.getKey())
  private void entries(MethodInvocation n, MethodInvocation from, String name, List<LambdaExpression> tests) {
    MethodInvocation all = (MethodInvocation) Code.bare(from.getExpression()); Expression f = Code.bare(Code.argument(n, 0)); Boolean key = f instanceof ExpressionMethodReference m ? asked(m.getName().getIdentifier()) : f instanceof LambdaExpression l ? asked(l) : null; if (key == null) return; for (LambdaExpression test : tests) if (!key.equals(asked(test))) return;
    String fix = "Replace with '" + (key ? ".keySet()" : ".values()") + ".stream()'"; Report.Problem problem = r.add(ID, n.getName(), "Only the " + (key ? "keys" : "values") + " are needed").fix(fix, all.getName(), key ? "keySet" : "values"); for (LambdaExpression test : tests) renamed(problem, fix, test, key, n);
    if (name.equals("map") && (!(f instanceof LambdaExpression l) || ExpressionLambdas.only(l.getBody()) instanceof Expression e && part(l, key).test(Code.bare(e)))) texts.put(problem, fix, n, Code.end(n.getExpression()), Code.end(n), "");
    else if (f instanceof LambdaExpression l) renamed(problem, fix, l, key, n); else { String own = name.equals("mapToInt") ? ExpressionFunctions.free(n, "i", "j", "k") : ExpressionFunctions.free(n, name.equals("mapToLong") ? "l" : "v"); problem.fix(fix, f, own + " -> " + own); }
  }
  /** Whether a function only asks its entry for the key, or only for the value. */
  private static Boolean asked(LambdaExpression l) {
    IVariableBinding v = l.parameters().size() == 1 ? ((VariableDeclaration) l.parameters().get(0)).resolveBinding() : null; if (v == null) return null; Boolean key = null;
    for (SimpleName use : Code.uses(l.getBody(), v)) { Boolean own = Code.above(use) instanceof MethodInvocation m && m.getExpression() == Code.outmost(use) && m.arguments().isEmpty() ? asked(m.getName().getIdentifier()) : null; if (own == null || key != null && !key.equals(own)) return null; key = own; } return key;
  }
  private static Predicate<Expression> part(LambdaExpression l, boolean key) { IVariableBinding v = ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); return e -> e instanceof MethodInvocation m && m.getName().getIdentifier().equals(key ? "getKey" : "getValue") && m.getExpression() != null && Common.is(m.getExpression(), v); }
  /** The function gets the key or the value itself. */
  private void renamed(Report.Problem problem, String fix, LambdaExpression l, boolean key, ASTNode at) {
    Predicate<Expression> is = part(l, key); List<Expression> parts = parts(l.getBody(), is); ITypeBinding type = Code.type(parts.get(0)); String word = ExpressionFunctions.word(type), side = key ? "key" : "value"; boolean text = Code.is(type, "java.lang.String");
    String own = ExpressionFunctions.free(at, l.getBody(), text || Code.is(type, "java.lang.Object") ? word.substring(0, 1) : word, text ? word : side.substring(0, 1), side); texts.put(problem, fix, l, ExpressionLambdas.only(l.getBody()) instanceof Expression e && is.test(Code.bare(e)) ? own + " -> " + own : function(l, type, is, parts, own, at));
  }
  private static Boolean asked(String name) { return name.equals("getKey") ? Boolean.TRUE : name.equals("getValue") ? Boolean.FALSE : null; }

  // ---- IntStream.range(0, array.length).mapToObj(i -> array[i])
  private void ranged(MethodInvocation n, MethodInvocation range, String name) {
    Expression f = Code.bare(Code.argument(n, 0)), from = Code.argument(range, 0), to = Code.bare(Code.argument(range, 1)); LambdaExpression l = f instanceof LambdaExpression one && one.parameters().size() == 1 ? one : null; IVariableBinding i = l == null ? null : ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); if (l != null && i == null) return;
    if (l != null && l.getBody() instanceof Expression body && Code.bare(body) instanceof ArrayAccess a && Common.is(a.getIndex(), i) && Code.uses(a.getArray(), i).isEmpty()) {
      ITypeBinding one = Code.type(a); String rest = one == null ? null : change(one, name, n); if (rest != null) texts.put(r.add(ID, range.getName(), "The array can be the source of the stream"), "Replace with 'Arrays.stream()'", n, "~java.util.Arrays.stream(" + r.text(a.getArray()) + ", " + r.text(from) + ", " + r.text(to) + ")" + rest);
    }
    if (!Integer.valueOf(0).equals(from.resolveConstantExpressionValue())) return; Expression all = to instanceof QualifiedName q && q.getName().getIdentifier().equals("length") ? q.getQualifier() : to instanceof FieldAccess a && a.getName().getIdentifier().equals("length") ? a.getExpression() : Code.calls(to, "java.util.List", "size") ? Code.receiver(to) : null; if (all == null) return;
    boolean array = Code.type(all) != null && Code.type(all).isArray(); if (array == to instanceof MethodInvocation) return; ITypeBinding type = array ? Code.type(all).getComponentType() : bound(taken(Code.type(all))); if (type == null) return; List<Expression> parts = List.of(); Predicate<Expression> is = e -> i != null && (array ? e instanceof ArrayAccess a && Common.is(a.getIndex(), i) && Code.same(a.getArray(), all) : Code.calls(e, "java.util.List", "get") && Code.receiver(e) != null && Common.is(Code.argument(e, 0), i) && Code.same(Code.receiver(e), all));
    boolean whole = !array && f instanceof ExpressionMethodReference m && m.getName().getIdentifier().equals("get") && Code.same(m.getExpression(), all); if (l == null && !whole) return;
    if (l != null) { parts = parts(l.getBody(), is); if (parts.isEmpty() || parts.size() != Code.uses(l.getBody(), i).size()) return; for (Expression one : parts) { ASTNode at = Code.outmost(one), up = at.getParent(); if (up instanceof Assignment a && a.getLeftHandSide() == at || up instanceof PostfixExpression || up instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT)) return; } whole = l.getBody() instanceof Expression e && Code.bare(e) == parts.get(0); }
    String source = array ? "~java.util.Arrays.stream(" + r.text(all) + ")" : r.text(all) + ".stream()", rest = whole ? change(type, name, n) : null; if (array && type.isPrimitive() && kind(type).isEmpty()) return; String own = ExpressionFunctions.each(n, all, type);
    if (whole && rest == null) rest = "." + step(type, name) + "(" + own + " -> " + own + ")"; if (!whole) rest = "." + step(type, name) + "(" + function(l, type, is, parts, own, n) + ")";
    texts.put(r.add(ID, n.getName(), "The elements can be the source of the stream"), "Replace 'IntStream.range()." + name + "()' with '" + (array ? "Arrays.stream(" + texts.shown(all) + ")" : texts.shown(all) + ".stream()") + "'", n, source + rest);
  }
  private static ITypeBinding taken(ITypeBinding list) { return list != null && list.getTypeArguments().length == 1 ? list.getTypeArguments()[0] : null; }
  /** Int, Long or Double for the numbers that have a stream of their own. */
  private static String kind(ITypeBinding t) { return !t.isPrimitive() ? "Obj" : switch (t.getName()) { case "int" -> "Int"; case "long" -> "Long"; case "double" -> "Double"; default -> ""; }; }
  private static String wanted(String name) { return name.equals("map") ? "Int" : name.substring(5); }
  private static String step(ITypeBinding from, String name) { return kind(from).equals(wanted(name)) ? "map" : "mapTo" + wanted(name); }
  /** The step that makes the wanted stream of the elements themselves. Null when only a function can do it. */
  private static String change(ITypeBinding from, String name, MethodInvocation n) {
    String own = kind(from), to = wanted(name); if (own.isEmpty()) return null; if (own.equals(to)) return ""; if (own.equals("Obj")) return null; ITypeBinding one = to.equals("Obj") ? ExpressionStreams.element(n) : null; if (one != null) return Code.name(one).equals("java.lang." + Code.boxed(from)) ? ".boxed()" : null;
    return own.equals("Int") && to.equals("Long") ? ".asLongStream()" : to.equals("Double") ? ".asDoubleStream()" : null;
  }
}
