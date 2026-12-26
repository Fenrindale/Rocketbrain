import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** The loop that does what a chain of a stream does: its source and steps, what comes out of it and the statements around. */
final class LayoutLoops {
  /** The loops of one chain: a chain that a step makes for every value has its own ones inside. */
  private static final class Level { final String label; final boolean isNested; final LayoutCall.Body in; LayoutCall.Body before; int names; final List<LayoutCall.Body> loops = new ArrayList<>(); Level(String label, List<MethodInvocation> all, LayoutCall.Body in) { this.label = label; this.in = in; isNested = all.stream().anyMatch(m -> m.getName().getIdentifier().startsWith("flatMap")); } }
  /** What the chain gives once its loops are over; whether that is the declared variable itself. */
  private record Result(String code, int rank, boolean isOwn) {}
  private final LayoutHelp h; private final Report r; private final LayoutCall c; private final MethodInvocation end; private final Expression whole; private final List<MethodInvocation> all; private final String name, tail; private final Set<String> declared = new HashSet<>(); private final List<String> starts = new ArrayList<>(), locals = new ArrayList<>();
  private Level outer, now; private boolean isLast, isOdd; private String sorting, list; private VariableDeclarationFragment mine; private Expression root; private int skip;
  /** "all" are the calls in front of the last one, null for the forEach of a collection or a map. */
  LayoutLoops(LayoutHelp help, ASTNode place, List<MethodInvocation> all, MethodInvocation end) {
    h = help; r = h.r; c = new LayoutCall(h, place); this.end = end; this.all = all; name = end.getName().getIdentifier(); MethodInvocation up = end.getParent() instanceof MethodInvocation m && m.getExpression() == end ? m : null; String next = up == null ? "" : up.getName().getIdentifier();
    ASTNode out = up == null ? null : Code.above(up); boolean isDropped = out instanceof ExpressionStatement || out instanceof LambdaExpression l && LayoutStreams.isVoid(l), isLeft = name.matches("max|min|average") || LayoutStreams.key(end).equals("reduce/1");
    if (next.matches("ifPresent|orElseGet") && !(Code.bare(LayoutStreams.argument(up, 0)) instanceof LambdaExpression) && !LayoutStreams.isKnown(LayoutStreams.argument(up, 0))) next = ""; tail = next.equals("ifPresent") && name.startsWith("find") || !isDropped && (name.startsWith("find") && (next.matches("orElse|isPresent") || next.equals("orElseGet") && isGiven(root(up).getParent())) || isLeft && (next.equals("orElse") || next.equals("orElseGet") && LayoutCall.isOpen(LayoutStreams.argument(up, 0), true) || next.equals("orElseGet") && LayoutCall.written(LayoutStreams.argument(up, 0)) == null)) ? next : ""; whole = tail.isEmpty() ? end : up; if (all != null) { forget(all); for (MethodInvocation m : all) if (m.getName().getIdentifier().equals("sorted")) m.arguments().forEach(x -> ((ASTNode) x).accept(new ASTVisitor() { @Override public boolean visit(LambdaExpression l) { c.forget(l); return true; } })); } if (!name.equals("toArray")) for (Object f : end.arguments()) forget((Expression) f); if (tail.equals("ifPresent")) forget(tail());
  }
  /** Whether what stands around gives its value to somebody and leaves. */
  private static boolean isGiven(ASTNode up) { return up instanceof ReturnStatement || up instanceof LambdaExpression l && !LayoutStreams.isVoid(l); }
  private Expression tail() { return LayoutStreams.argument((MethodInvocation) whole, 0); }
  private void forget(List<MethodInvocation> all) { for (MethodInvocation m : all) if (!m.getName().getIdentifier().equals("sorted")) for (Object f : m.arguments()) { forget((Expression) f); List<MethodInvocation> in = m.getName().getIdentifier().startsWith("flatMap") ? LayoutStreams.inner((Expression) f) : null; if (in != null) forget(in); } }
  /** The parameters of functions that are written out go away; what their blocks declare stays and needs names of its own. */
  private void forget(Expression e) {
    Expression f = Code.bare(e); if (f instanceof LambdaExpression l) { c.forget(l); if (l.getBody() instanceof Block b) for (Object s : b.statements()) if (s instanceof VariableDeclarationStatement d) for (Object v : d.fragments()) isOdd |= !declared.add(((VariableDeclaration) v).getName().getIdentifier()); }
    else if (f instanceof MethodInvocation m && Code.is(LayoutStreams.owner(m), "java.util.stream.Collectors")) for (int i = 0; i < m.arguments().size() && !m.getName().getIdentifier().equals("toCollection"); i++) if (i < 2 || !m.getName().getIdentifier().endsWith("Map")) forget(LayoutStreams.argument(m, i));
  }

  // Names.
  /** The names the next functions have for a value, until a step makes another one of it. */
  private static List<String> names(List<MethodInvocation> all, int from, List<String> behind) {
    List<String> names = new ArrayList<>(); for (int i = from; i < all.size(); i++) { MethodInvocation m = all.get(i); String own = m.getName().getIdentifier(); if (!m.arguments().isEmpty()) name(names, LayoutStreams.argument(m, 0)); if (own.matches("(flat)?[mM]ap.*|boxed|as\\w+")) return names; }
    names.addAll(behind); return names;
  }
  private List<String> names() {
    List<String> names = new ArrayList<>(); if (name.matches("(any|all|none)Match|forEach(Ordered)?")) name(names, LayoutStreams.argument(end, 0)); else if (name.equals("collect") && end.arguments().size() == 1) collector(names, LayoutStreams.argument(end, 0)); else if (name.equals("collect") && LayoutCall.parameter(LayoutStreams.argument(end, 1), 1) != null) names.add(LayoutCall.parameter(LayoutStreams.argument(end, 1), 1)); if (tail.equals("ifPresent") && !(Code.bare(tail()) instanceof LambdaExpression l && l.getBody() instanceof Block b && b.statements().size() != 1)) name(names, tail()); return names;
  }
  private static void name(List<String> names, Expression f) { while (LayoutCall.turned(f) != null) f = LayoutCall.turned(f); if (Code.bare(f) instanceof LambdaExpression l && l.parameters().size() == 1 && (LayoutCall.only(l) != null || LayoutStreams.isVoid(l))) names.add(LayoutCall.parameter(f, 0)); }
  private static void collector(List<String> names, Expression e) { if (!(Code.bare(e) instanceof MethodInvocation m)) return; String own = m.getName().getIdentifier(); if (own.equals("collectingAndThen")) { collector(names, LayoutStreams.argument(m, 0)); return; } if (own.matches("reducing|toCollection|joining|m..By")) return; for (Object x : m.arguments()) name(names, (Expression) x); if (own.matches("groupingBy|partitioningBy")) collector(names, LayoutStreams.argument(m, m.arguments().size() - 1)); }
  private String fresh(List<String> names, List<String> more) { List<String> all = new ArrayList<>(names); all.addAll(more); all.add(names.isEmpty() ? more.get(0) : names.get(0)); String own = c.fresh(all.toArray(new String[0])); locals.add(own); return own; }
  /** A name for a variable in front of a loop; one inside another loop says so where the loops around have the same. */
  private String helper(String own, String step) { return now != outer && all.stream().anyMatch(m -> m.getName().getIdentifier().equals(step)) ? c.held(own + "Inner") : own.equals("toSort") ? c.held(own, "listToSort", own) : c.held(own); }
  private String text(ITypeBinding t) { if (!LayoutTypes.isNamed(t, true) || LayoutTypes.isHidden(t, c.place)) { isOdd = true; return "?"; } return LayoutTypes.text(t, c.place); }
  private String box(ITypeBinding t) { return t != null && t.isPrimitive() ? Code.boxed(t) : text(t); }
  /** A variable for a value that a step makes. */
  private LayoutCall.Value named(LayoutCall.Value v, ITypeBinding type, List<String> names, Expression made) {
    made = LayoutCall.written(made); String own = text(type); if (isOdd) return v; String name = fresh(names, LayoutCall.names(made, type, LayoutTypes.names(type))); c.line(own + " " + name + " = " + open(v.code(), own) + ";", false); return LayoutCall.named(name, type, type.isPrimitive());
  }

  private static final String PACKAGE = "(?<![\\w.])~?(?:[a-z_]\\w*\\.)+(?=[A-Z])";
  /** "new" without the type arguments that the variable has already. */
  private static String open(String code, String type) { int at = type.indexOf('<'); if (at < 0 || !code.startsWith("new ")) return code; int to = code.indexOf('('); return to > 0 && code.substring(4, to).replaceAll(PACKAGE, "").equals(type.replaceAll(PACKAGE, "")) ? "new " + type.substring(0, at) + "<>" + code.substring(to) : code; }

  // Functions.
  /** What a function gives; the statements in front of its value come before what uses that. */
  private LayoutCall.Value call(Expression whole, String usual, ITypeBinding type, LayoutCall.Value... values) {
    Expression f = Code.bare(whole); for (int i = 0; i < values.length; i++) values[i] = c.own(values[i], f, i);
    if (f instanceof LambdaExpression l && LayoutCall.only(l) == null) { c.give(l, values); List<?> all = ((Block) l.getBody()).statements(); c.kept.add(l.getBody()); if (all.size() > 1) c.line(moved(c.text(all.subList(0, all.size() - 1), null), (ASTNode) all.get(0)), false); return c.value(last(l), type); }
    store(f, usual); return c.call(f, type, values);
  }
  private static Expression last(LambdaExpression l) { if (LayoutCall.only(l) != null) return LayoutCall.only(l); List<?> all = ((Block) l.getBody()).statements(); return ((ReturnStatement) all.get(all.size() - 1)).getExpression(); }
  private static boolean isOf(Expression e, String type, String name) { return Code.bare(e) instanceof MethodInvocation m && m.getName().getIdentifier().equals(name) && Code.is(LayoutStreams.owner(m), type); }
  private String moved(String code, ASTNode from) { return Intentions.moved(code, h.indent(from), h.indent(c.place)); }
  /** A function that has to be made first gets a variable in front of the loops. */
  private void store(Expression f, String usual) { String code = c.store(f, usual); isOdd |= c.isOdd; if (code != null && isLast) starts.add(code); else if (code != null) front(code); }
  /** The functions of a collector get theirs in front of what is collected. */
  private void store(MethodInvocation m) {
    String own = m.getName().getIdentifier(); int size = m.arguments().size(); if (own.equals("groupingBy") && size == 3) store(LayoutStreams.argument(m, 1), "mapFactory"); if (own.equals("toMap") && size == 4) store(LayoutStreams.argument(m, 3), "mapFactory");
    if (own.endsWith("Map")) { store(LayoutStreams.argument(m, 0), "keyMapper"); store(LayoutStreams.argument(m, 1), "valueMapper"); } else if (size > 0) store(LayoutStreams.argument(m, 0), own.equals("groupingBy") ? "classifier" : own.equals("partitioningBy") ? "predicate" : own.equals("toCollection") ? "collectionFactory" : "mapper");
    if (size > 1 && own.matches("mapping|groupingBy|partitioningBy")) store((MethodInvocation) Code.bare(LayoutStreams.argument(m, size - 1)));
  }
  /** A condition and its opposite. */
  private String[] test(Expression whole, LayoutCall.Value v) { return test(whole, "predicate", v); }
  private String[] test(Expression whole, String usual, LayoutCall.Value v) {
    Expression f = Code.bare(whole); if (LayoutCall.turned(f) != null) { String[] own = test(LayoutCall.turned(f), "target", v); return new String[] { own[1], own[0] }; }
    LayoutCall.Value yes = call(f, usual, null, v); return new String[] { yes.code(), f instanceof LambdaExpression l ? LayoutCode.not(c::text, last(l), 0) : LayoutCall.turned(yes) };
  }
  /** What a function that gives nothing does with values: where it ends early, the next one is on. */
  private void run(Expression whole, LayoutCall.Value... values) {
    Expression f = Code.bare(whole); if (isLast) c.spent.addAll(locals); if (!(f instanceof LambdaExpression l) || LayoutCall.isOpen(l, false)) { store(f, "action"); c.run(f, values); return; } if (tail.equals("ifPresent")) { isOdd = true; return; }
    for (int i = 0; i < values.length; i++) values[i] = c.own(values[i], f, i); c.give(l, values); Block b = (Block) l.getBody(); c.kept.add(b); c.line(moved(c.text(b.statements(), "continue;"), (ASTNode) b.statements().get(0)), false);
  }

  // Source and steps.
  private void begin(Level l) { now = l; l.names = locals.size(); c.at = l.in; l.before = c.group(); }
  private void front(String code) { LayoutCall.first(now.before, List.of(code)); }
  private String leave(Level l) { if (!l.isNested) return "break;"; isOdd |= l.label == null; for (LayoutCall.Body b : l.loops) b.label = l.label; return "break " + l.label + ";"; }
  private void loop(Level l, String head) { l.loops.add(c.open(head)); }
  private LayoutCall.Value each(Level l, String code, ITypeBinding type, List<String> names, List<String> more) { String own = text(type); if (isOdd) return null; List<String> after = new ArrayList<>(more); after.addAll(LayoutTypes.names(type)); String name = fresh(names, after); loop(l, "for (" + own + " " + name + " : " + code + ")"); return LayoutCall.named(name, type, type.isPrimitive()); }
  private static List<String> single(Expression all) { Expression e = Code.bare(all); String name = e instanceof SimpleName s ? s.getIdentifier() : e instanceof QualifiedName q ? q.getName().getIdentifier() : e instanceof FieldAccess f ? f.getName().getIdentifier() : "", one = LayoutTypes.single(name); return one == null ? List.of() : List.of(one); }
  /** Whether an expression gives the same whenever it is asked. */
  private static boolean isFixed(Expression e) { return e.resolveConstantExpressionValue() != null || Code.bare(e) instanceof SimpleName n && n.resolveBinding() instanceof IVariableBinding v && !v.isField() && v.isEffectivelyFinal(); }
  /** The parameters that functions inside of the functions of a call keep: each needs a variable that never changes. */
  private static List<String> caught(MethodInvocation m) { List<String> names = new ArrayList<>(); for (Object x : m.arguments()) if (Code.bare((Expression) x) instanceof LambdaExpression l && !l.parameters().isEmpty()) { IBinding own = ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); l.getBody().accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (own != null && own.isEqualTo(n.resolveBinding())) for (ASTNode up = n; up != l; up = up.getParent()) if (up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration) names.add(n.getIdentifier()); return true; } }); } return names; }
  /** The head of a loop that counts. */
  private LayoutCall.Value count(Level l, ITypeBinding type, Expression from, Expression to, String sign, List<String> names) {
    String own = text(type), bound = c.text(to); if (!isFixed(to)) { bound = helper("bound", "range"); front(own + " " + bound + " = " + c.text(to) + ";"); } names = new ArrayList<>(names); for (MethodInvocation m : all == null ? List.<MethodInvocation>of() : all) names.removeAll(caught(m)); names.removeAll(caught(end)); String i = fresh(names, LayoutTypes.names(type)); c.moving.add(i); loop(l, "for (" + own + " " + i + " = " + c.text(from) + "; " + i + " " + sign + " " + bound + "; " + i + "++)"); return LayoutCall.named(i, type, true);
  }
  private LayoutCall.Value source(List<MethodInvocation> all, Level l, List<String> names) {
    MethodInvocation m = all.get(0); String own = m.getName().getIdentifier(), of = LayoutStreams.owner(m).getErasure().getName(); ITypeBinding type = LayoutStreams.item(m); List<?> parts = m.arguments(); Expression first = parts.isEmpty() ? null : (Expression) parts.get(0); String in = text(type); if (isOdd) return null; begin(l);
    if (own.startsWith("range")) return count(l, type, first, (Expression) parts.get(1), own.equals("range") ? "<" : "<=", names);
    if (parts.size() == 3 && own.equals("stream")) { String array = LayoutCall.isSteady(first) ? c.text(first) : helper("array", "stream"); if (!LayoutCall.isSteady(first)) front(in + "[] " + array + " = " + c.text(first) + ";"); LayoutCall.Value i = count(l, m.getAST().resolveWellKnownType("int"), (Expression) parts.get(1), (Expression) parts.get(2), "<", List.of()); return named(new LayoutCall.Value(array + "[" + i.code() + "]", 16, type, false, false), type, names, null); }
    if (own.equals("stream")) { Expression x = parts.isEmpty() ? m.getExpression() : parts.size() == 2 ? LayoutStreams.split(m) : first; return each(l, x == null ? "this" : c.text(x), type, names, x == null ? List.of() : single(x)); }
    if (own.equals("of")) { if (LayoutStreams.isArray(m)) return each(l, c.text(first), type, names, single(first)); String items = parts.isEmpty() ? "" : c.text(parts, null); return each(l, of.equals("Stream") ? "~java.util.Arrays." + (m.typeArguments().isEmpty() ? "" : "<" + c.text(m.typeArguments(), null) + ">") + "asList(" + items + ")" : "new " + in + "[]{" + items + "}", type, names, List.of()); }
    if (own.equals("iterate")) { List<String> own_ = new ArrayList<>(); name(own_, (Expression) parts.get(1)); own_.addAll(names); String x = fresh(own_, LayoutTypes.names(type)); LayoutCall.Value v = LayoutCall.named(x, type, false); c.moving.add(x); Expression f = Code.bare((Expression) parts.get(1)); if (f instanceof LambdaExpression y && LayoutCall.only(y) == null) { isOdd = true; return null; } loop(l, "for (" + in + " " + x + " = " + c.text(first) + "; ; " + x + " = " + call(f, "f", type, v).code() + ")"); return v; }
    if (isCounted(all)) { String n = helper("count", "generate"); loop(l, "for (long " + n + " = " + c.text(LayoutStreams.argument(all.get(1), 0)) + "; " + n + " > 0; " + n + "--)"); } else loop(l, "while (true)"); return named(call(first, "s", type), type, names, Code.bare(first) instanceof LambdaExpression y && LayoutCall.only(y) != null && Code.bare(LayoutCall.only(y)) instanceof StringLiteral ? null : first);
  }
  /** Values that are made anew each time and a number of them right behind. */
  private static boolean isCounted(List<MethodInvocation> all) { return all.size() > 1 && all.get(0).getName().getIdentifier().equals("generate") && all.get(1).getName().getIdentifier().equals("limit"); }
  /** Lines for the source and the steps of a chain; the value behind them. */
  private LayoutCall.Value through(List<MethodInvocation> all, Level l, List<String> behind) {
    LayoutCall.Value v = source(all, l, names(all, 1, behind)); int size = all.size();
    for (int i = isCounted(all) ? 2 : 1; i < size && !isOdd; i++) {
      now = l; MethodInvocation m = all.get(i); String own = m.getName().getIdentifier(); List<String> names = names(all, i + 1, behind); Expression f = m.arguments().isEmpty() ? null : LayoutStreams.argument(m, 0); ITypeBinding type = LayoutStreams.item(m);
      switch (own) {
        case "filter" -> c.open("if (" + test(f, v)[0] + ")");
        case "peek" -> run(f, v);
        case "boxed", "asLongStream", "asDoubleStream" -> v = named(v, type, names, null);
        case "distinct" -> { String set = helper("uniqueValues", "distinct"); front("~java.util.Set<" + box(type) + "> " + set + " = new ~java.util.HashSet<>();"); c.open("if (" + set + ".add(" + v.code() + "))"); }
        case "limit" -> { String limit = helper("limit", "limit"); front("long " + limit + " = " + c.text(f) + ";"); c.line("if (" + limit + "-- == 0) " + leave(l)); }
        case "skip" -> { boolean isOne = f instanceof NumberLiteral n && n.getToken().equals("1"); String skip = helper(isOne ? "first" : "toSkip", "skip"); front(isOne ? "boolean " + skip + " = true;" : "long " + skip + " = " + c.text(f) + ";"); LayoutCall.Body at = c.at; c.open("if (" + skip + (isOne ? ")" : " > 0)")); c.line(isOne ? skip + " = false;" : skip + "--;"); c.line("continue;"); c.at = at; }
        case "takeWhile" -> { String no = test(f, v)[1]; LayoutCall.Body at = c.at; c.open("if (" + no + ")"); c.line(leave(l)); c.at = at; }
        case "dropWhile" -> { String dropping = helper("dropping", "dropWhile"); front("boolean " + dropping + " = true;"); LayoutCall.Body at = c.at; c.open("if (" + dropping + ")"); LayoutCall.Body in = c.at; c.open("if (" + test(f, v)[0] + ")"); c.line("continue;"); c.at = in; c.line(dropping + " = false;"); c.at = at; }
        case "sorted" -> {
          String order = f == null ? "null" : c.text(f); if (f != null) c.kept.add(f); if (l == outer && i == size - 1 && (name.matches("toList|toArray") || name.equals("collect") && end.arguments().size() == 1 && (isOf(LayoutStreams.argument(end, 0), "java.util.stream.Collectors", "toList") || isOf(LayoutStreams.argument(end, 0), "java.util.stream.Collectors", "toCollection") && Code.isA(Code.type(end), "java.util.List")))) { sorting = order; continue; }
          String sorted = helper("toSort", "sorted"); front("~java.util.List<" + text(type) + "> " + sorted + " = new ~java.util.ArrayList<>();"); c.line(sorted + ".add(" + v.code() + ");"); c.at = l.in; c.free(locals.subList(l.names, locals.size())); c.line(sorted + ".sort(" + order + ");"); begin(l); List<String> known = new ArrayList<>(names); if (!known.contains(v.code())) known.add(v.code()); v = each(l, sorted, type, known, List.of());
        }
        default -> v = own.startsWith("flatMap") ? inside(f, l, v, type, names) : named(call(f, "mapper", type, v), type, names, f);
      }
    }
    return isOdd ? null : v;
  }
  /** The loops of a chain that a function gives for a value. */
  private LayoutCall.Value inside(Expression f, Level l, LayoutCall.Value v, ITypeBinding type, List<String> names) {
    List<MethodInvocation> in = LayoutStreams.inner(f); String label = l == outer ? "INNER" : null;
    if (in == null) { Level own = new Level(label, List.of(), c.at); begin(own); MethodReference m = (MethodReference) Code.bare(f); boolean isOf = m.resolveMethodBinding().getName().equals("of"), isArray = v.type() != null && v.type().isArray(); List<String> usual = LayoutTypes.names(type); return each(own, isOf && !isArray ? "~java.util.Arrays.asList(" + v.code() + ")" : v.code(), type, names, isOf && isArray ? List.of("value") : isArray ? List.of() : List.of(usual.get(usual.size() - 1))); }
    v = c.own(v, f, 0); LambdaExpression y = (LambdaExpression) Code.bare(f); c.give(y, v); if (Code.bare(LayoutCall.only(y)) instanceof ConditionalExpression choice) { boolean isSecond = LayoutStreams.isEmpty(choice.getThenExpression()); c.open("if (" + (isSecond ? LayoutCode.not(c::text, choice.getExpression(), 0) : c.text(Code.bare(choice.getExpression()))) + ")"); }
    return through(in, new Level(label, in, c.at), names);
  }

  // What comes out.
  /** Loops up to the place where the last call gets its values. */
  private LayoutCall.Value begin() { outer = new Level("OUTER", all, c.at); LayoutCall.Value v = through(all, outer, names()); now = outer; isLast = true; if (isOdd) return v; if (name.endsWith("Match")) store(LayoutStreams.argument(end, 0), true); if (tail.equals("orElseGet") && isHit()) store(tail(), "supplier"); return v; }
  private void store(Expression f, boolean isTest) { Expression own = f; while (LayoutCall.turned(own) != null) own = LayoutCall.turned(own); store(own, own == f ? "predicate" : "target"); }
  private void close() { LayoutCall.first(outer.before, starts); starts.clear(); c.at = outer.in; if (sorting != null) c.line(list + ".sort(" + sorting + ");"); }
  /** The variable for what comes out: the declared one where it fits, otherwise a new one. */
  private String variable(String type, String value, boolean isChanging, String... names) {
    if (mine != null && fits(type, isChanging)) { String own = mine.getName().getIdentifier(); ASTNode in = mine.getParent(); boolean isOpen = ((VariableDeclarationStatement) in).getType().isVar() && value.endsWith("<>()"); starts.add((isOpen ? type : r.text((isChanging ? ((VariableDeclarationStatement) in).getType() : in).getStartPosition(), Code.end(((VariableDeclarationStatement) in).getType()))) + " " + own + " = " + open(value, type) + ";"); isOwn = true; return own; }
    String own = c.fresh(names); starts.add(type + " " + own + " = " + open(value, type) + ";"); return own;
  }
  private boolean isOwn;
  private boolean fits(String type, boolean isChanging) {
    ITypeBinding t = mine.resolveBinding() == null ? null : mine.resolveBinding().getType(); if (!LayoutTypes.isNamed(t)) return false; if (isChanging && LayoutOptionalChains.isKept(mine)) return false; String own = LayoutTypes.text(t, c.place).replace("~", ""); type = type.replace("~", ""); int from = type.indexOf('<');
    return own.equals(type) || from > 0 && own.matches("java\\.util\\.(Collection|List|Set|Map)<.*") && own.endsWith(type.substring(from)) && own.indexOf('<') == own.length() - type.length() + from;
  }
  private boolean isHit() { return name.matches("\\w+Match|find\\w+"); }
  private boolean isTest() { return name.endsWith("Match") || tail.equals("isPresent"); }
  /** Up to the place where the answer is known. */
  private void ask(LayoutCall.Value v) { if (name.endsWith("Match")) c.open("if (" + test(LayoutStreams.argument(end, 0), v)[name.startsWith("all") ? 1 : 0] + ")"); }
  /** The answer for a value and the one for none. */
  private LayoutCall.Value hit(LayoutCall.Value v) { if (isTest()) return new LayoutCall.Value(String.valueOf(name.startsWith("any") || !name.endsWith("Match")), 16, null, false, true); return tail.isEmpty() ? new LayoutCall.Value(optional(v.type()) + ".of(" + v.code() + ")", 16, null, false, true) : v; }
  private LayoutCall.Value none(ITypeBinding type, boolean isKnown) {
    if (isTest()) return new LayoutCall.Value(String.valueOf(name.matches("allMatch|noneMatch")), 16, null, false, true); if (tail.isEmpty()) return new LayoutCall.Value(empty(type, isKnown), 16, null, false, true); return other(type);
  }
  private static String optional(ITypeBinding type) { return "~java.util.Optional" + (type.isPrimitive() ? type.getName().equals("int") ? "Int" : type.getName().equals("long") ? "Long" : "Double" : ""); }
  private String empty(ITypeBinding type, boolean isKnown) { return optional(type) + (type.isPrimitive() || isKnown ? ".empty()" : ".<" + text(type) + ">empty()"); }
  private String optionalOf(ITypeBinding type) { return optional(type) + (type.isPrimitive() ? "" : "<" + text(type) + ">"); }
  /** Whether the type of an empty Optional follows from where it goes. */
  private boolean isKnown(ITypeBinding type) {
    ASTNode up = Code.above(whole); ITypeBinding wanted = null; if (up instanceof ReturnStatement) { ASTNode body = Code.body(up); wanted = body instanceof MethodDeclaration m && m.getReturnType2() != null ? m.getReturnType2().resolveBinding() : null; } else if (up instanceof VariableDeclarationFragment f && f.resolveBinding() != null) wanted = f.resolveBinding().getType(); else if (up instanceof Assignment a) wanted = Code.type(a.getLeftHandSide());
    return wanted != null && wanted.getTypeArguments().length == 1 && Code.is(wanted, "java.util.Optional") && wanted.getTypeArguments()[0].isEqualTo(type);
  }
  /** What stands there for no value. */
  private LayoutCall.Value other(ITypeBinding type) { return tail.equals("orElse") ? c.value(tail(), type) : c.call(tail(), type); }
  /** Something that may stay without a value. */
  private Result seen(LayoutCall.Value v, String value, String condition, String name) {
    ITypeBinding type = v.type(); String other = tail.isEmpty() ? empty(type, isKnown(type)) : other(type).code(); return new Result(condition + " ? " + (!tail.isEmpty() ? value : optional(type) + ".of(" + value + ")") + " : " + other, 3, false);
  }
  private static String zero(ITypeBinding t) { return !t.isPrimitive() ? "null" : t.getName().equals("boolean") ? "false" : "0"; }

  private Result best(LayoutCall.Value v, Expression order, boolean isMax) {
    String type = text(v.type()), seen = c.fresh("seen"), best = c.fresh("best"), sign = isMax ? " > " : " < "; starts.add("boolean " + seen + " = false;"); starts.add(type + " " + best + " = " + zero(v.type()) + ";"); if (tail.equals("orElseGet")) store(tail(), "supplier"); LayoutCall.Value old = LayoutCall.named(best, v.type(), true); String is;
    if (order == null) is = v.code() + sign + best; else if (isOf(order, "java.util.Comparator", "naturalOrder")) is = v.code() + ".compareTo(" + best + ")" + sign + "0"; else if (isOf(order, "java.util.Comparator", "reverseOrder")) is = best + ".compareTo(" + v.code() + ")" + sign + "0"; else { LayoutCall.Value own = call(order, "comparator", null, v, old); is = (own.rank() < 11 ? "(" + own.code() + ")" : own.code()) + sign + "0"; }
    c.open("if (!" + seen + " || " + is + ")"); c.line(seen + " = true;"); c.line(best + " = " + v.code() + ";"); return seen(v, best, seen, best);
  }
  private Result joined(LayoutCall.Value v, Expression f, String usual) {
    String type = text(v.type()), seen = c.fresh("seen"), acc = c.fresh("acc"); starts.add("boolean " + seen + " = false;"); starts.add(type + " " + acc + " = " + zero(v.type()) + ";"); if (tail.equals("orElseGet")) store(tail(), "supplier"); LayoutCall.Body at = c.at; c.open("if (!" + seen + ")"); c.line(seen + " = true;"); c.line(acc + " = " + v.code() + ";"); c.at = at; c.open("else"); LayoutCall.Value next = call(f, usual, v.type(), LayoutCall.named(acc, v.type(), true), v); c.line(acc + " = " + next.code() + ";"); return seen(v, acc, seen, acc);
  }
  private Result average(String value, boolean isExact, String none, String type) {
    String sum = c.fresh("sum"), count = c.fresh("count"); starts.add((isExact ? "double " : "long ") + sum + " = 0;"); starts.add("long " + count + " = 0;"); c.line(sum + " += " + value + ";"); c.line(count + "++;"); String all = (isExact ? "" : "(double) ") + sum + " / " + count; return new Result(count + " > 0 ? " + (type == null ? all : type + ".of(" + all + ")") + " : " + none, 3, false);
  }
  private Result sum(String type, String value) { String sum = variable(type, type.equals("int") ? "0" : type.equals("long") ? "0L" : "0.0", true, "sum"); c.line(sum + " += " + value + ";"); return own(sum); }
  private Result count() { String count = variable("long", "0L", true, "count"); c.line(count + "++;"); return own(count); }
  private Result own(String name) { return new Result(name, 16, isOwn); }
  private Result collected(LayoutCall.Value v, ITypeBinding item, String type, String made, String... names) { list = variable(type + "<" + box(item) + ">", made, false, names); c.line(list + ".add(" + v.code() + ");"); return own(list); }
  private Result statistics(String kind, String value) { String type = "~java.util." + kind + "SummaryStatistics", stat = variable(type, "new " + type + "()", false, "stat"); c.line(stat + ".accept(" + value + ");"); return own(stat); }
  /** The array of a stream of numbers grows as they come. */
  private Result array(LayoutCall.Value v) {
    String type = v.type().getName(), arr = variable(type + "[]", "new " + type + "[10]", true, "arr"), count = c.fresh("count"); starts.add("int " + count + " = 0;"); c.line("if (" + arr + ".length == " + count + ") " + arr + " = ~java.util.Arrays.copyOf(" + arr + ", " + count + " * 2);"); c.line(arr + "[" + count + "++] = " + v.code() + ";"); behind = arr + " = ~java.util.Arrays.copyOfRange(" + arr + ", 0, " + count + ");"; return own(arr);
  }
  private String behind;

  /** What the last call makes of all the values. */
  private Result gather(LayoutCall.Value v) {
    Expression f = end.arguments().isEmpty() ? null : LayoutStreams.argument(end, 0); ITypeBinding type = Code.type(end);
    switch (name) {
      case "toList": return collected(v, v.type(), "~java.util.List", "new ~java.util.ArrayList<>()", "list");
      case "count": return count();
      case "sum": return sum(text(v.type()), v.code());
      case "average": { if (tail.equals("orElseGet")) store(tail(), "supplier"); String none = tail.isEmpty() ? "~java.util.OptionalDouble.empty()" : other(null).code(); return average(v.code(), v.type().getName().equals("double"), none, tail.isEmpty() ? "~java.util.OptionalDouble" : null); }
      case "summaryStatistics": return statistics(kind(v.type()), v.code());
      case "max", "min": return best(v, f, name.equals("max"));
      case "reduce": if (end.arguments().size() == 1) return joined(v, f, "accumulator"); { ITypeBinding own = end.arguments().size() == 2 ? v.type() : type; String acc = variable(text(own), c.text(Code.bare(f)), true, "acc"); LayoutCall.Value next = call(LayoutStreams.argument(end, 1), "accumulator", own, LayoutCall.named(acc, own, true), v); c.line(acc + " = " + next.code() + ";"); return own(acc); }
      case "toArray": { if (v.type().isPrimitive()) return array(v); mine = null; Result all = collected(v, v.type(), "~java.util.List", "new ~java.util.ArrayList<>()", "list"); if (f != null) store(f, "generator"); return new Result(all.code + ".toArray(" + (f == null ? "" : c.call(f, null, new LayoutCall.Value("0", 16, null, true, true)).code()) + ")", 16, false); }
      default: return end.arguments().size() == 1 ? collect(LayoutStreams.argument(end, 0), v, type) : container(v, f, LayoutStreams.argument(end, 1), type);
    }
  }
  private static String kind(ITypeBinding t) { return Code.boxed(t).equals("Integer") ? "Int" : Code.boxed(t); }
  /** Something of an own that takes the values. */
  private Result container(LayoutCall.Value v, Expression supplier, Expression accumulator, ITypeBinding type) {
    ITypeBinding made = Code.bare(supplier) instanceof LambdaExpression ? null : type; store(supplier, "supplier"); String start = c.call(supplier, made).code(); List<String> names = new ArrayList<>(); if (Code.bare(accumulator) instanceof LambdaExpression l) names.add(LayoutCall.parameter(l, 0)); names.addAll(LayoutTypes.names(type)); names.add(names.get(0)); String own = variable(text(type), start, false, names.toArray(new String[0])); LayoutCall.Value to = LayoutCall.named(own, type, true); boolean isLeft = !(Code.bare(accumulator) instanceof LambdaExpression); if (isLeft) store(accumulator, "accumulator"); if (isLeft) c.run(accumulator, to, v); else run(accumulator, to, v); return own(own);
  }

  /** The same for a collector. */
  private Result collect(Expression e, LayoutCall.Value v, ITypeBinding type) {
    MethodInvocation m = (MethodInvocation) Code.bare(e); String own = m.getName().getIdentifier(), of = own.replaceAll("^(?:summing|averaging|summarizing)", ""); int size = m.arguments().size(); Expression f = size == 0 ? null : LayoutStreams.argument(m, 0); ITypeBinding made = Code.type(m); ITypeBinding[] parts = made == null ? new ITypeBinding[0] : made.getTypeArguments(); if (parts.length != 3) { isOdd = true; return null; } ITypeBinding item = parts[2].getTypeArguments().length == 1 && !parts[2].getTypeArguments()[0].isWildcardType() ? parts[2].getTypeArguments()[0] : v.type();
    switch (own) {
      case "toList": return collected(v, item, "~java.util.List", "new ~java.util.ArrayList<>()", "list");
      case "toSet": return collected(v, item, "~java.util.Set", "new ~java.util.HashSet<>()", "set");
      case "toUnmodifiableList", "toUnmodifiableSet": { mine = null; Result all = own.endsWith("List") ? collected(v, item, "~java.util.List", "new ~java.util.ArrayList<>()", "list") : collected(v, item, "~java.util.Set", "new ~java.util.HashSet<>()", "set"); return new Result("~java.util.Collections.unmodifiable" + own.substring(14) + "(" + all.code + ")", 16, false); }
      case "toCollection": { store(m); ITypeBinding to = parts[2]; List<String> names = new ArrayList<>(LayoutTypes.names(to)); names.add(names.get(0)); String all = variable(text(to), c.call(f, to).code(), false, names.toArray(new String[0])); list = all; c.line(all + ".add(" + v.code() + ");"); return own(all); }
      case "joining": { mine = null; boolean isPlain = size == 0; String to = isPlain ? c.fresh("sb") : c.fresh("joiner"), kind = isPlain ? "StringBuilder" : "~java.util.StringJoiner"; starts.add(kind + " " + to + " = new " + kind + "(" + (isPlain ? "" : c.text(m.arguments(), null)) + ");"); c.line(to + (isPlain ? ".append(" : ".add(") + v.code() + ");"); return new Result(to + ".toString()", 16, false); }
      case "counting": return count();
      case "summingInt", "summingLong", "summingDouble": return sum(of.toLowerCase(), call(f, "mapper", null, v).code());
      case "averagingInt", "averagingLong", "averagingDouble": return average(call(f, "mapper", null, v).code(), of.equals("Double"), "0.0", null);
      case "summarizingInt", "summarizingLong", "summarizingDouble": return statistics(of, call(f, "mapper", null, v).code());
      case "minBy", "maxBy": return best(v, f, own.equals("maxBy"));
      case "reducing": { if (size == 1) return joined(v, f, "op"); if (size == 3) v = named(call(LayoutStreams.argument(m, 1), "mapper", parts[2], v), parts[2], List.of(), LayoutStreams.argument(m, 1)); String acc = variable(text(v.type()), c.text(Code.bare(f)), true, "acc"); LayoutCall.Value next = call(LayoutStreams.argument(m, size - 1), "op", v.type(), LayoutCall.named(acc, v.type(), true), v); c.line(acc + " = " + next.code() + ";"); return own(acc); }
      case "mapping": return collect(LayoutStreams.argument(m, 1), mapped(f, v, List.of()), type);
      case "collectingAndThen": { mine = null; Expression then = LayoutStreams.argument(m, 1); Result all = collect(f, v, null); if (all == null) return null; store(then, "finisher"); close(); LayoutCall.Value last = c.call(then, type, new LayoutCall.Value(all.code, all.rank, null, all.rank == 16, true)); return new Result(last.code(), last.rank(), false); }
      case "groupingBy", "partitioningBy": return grouped(m, v, parts[2]);
      default: return mapped(m, v, parts[2]);
    }
  }
  /** What a function gives, as a type of a variable. */
  private static ITypeBinding result(Expression whole) { Expression f = Code.bare(whole); if (f instanceof LambdaExpression l) return Code.type(last(l)); if (f instanceof MethodReference m && m.resolveMethodBinding() != null && !(m instanceof CreationReference)) return m.resolveMethodBinding().getReturnType(); ITypeBinding t = Code.type(f); return t == null || t.getTypeArguments().length < 2 ? null : LayoutStreams.part(t, 1); }
  private LayoutCall.Value mapped(Expression f, LayoutCall.Value v, List<String> names) { ITypeBinding type = result(f); if (type == null || type.isPrimitive() && (type = r.unit.getAST().resolveWellKnownType("java.lang." + Code.boxed(type))) == null) { isOdd = true; return v; } return named(call(f, "mapper", type, v), type, names, f); }
  private Result mapped(MethodInvocation m, LayoutCall.Value v, ITypeBinding type) {
    boolean isKept = m.getName().getIdentifier().equals("toMap"); int size = m.arguments().size(); if (!isKept) mine = null; store(m); String map = variable(text(type), size > 3 ? c.call(LayoutStreams.argument(m, 3), type).code() : "new ~java.util.HashMap<>()", false, "map"); String key = call(LayoutStreams.argument(m, 0), "keyMapper", null, v).code(), value = call(LayoutStreams.argument(m, 1), "valueMapper", null, v).code(), both = "(" + key + ", " + value; Expression merge = size > 2 ? Code.bare(LayoutStreams.argument(m, 2)) : null;
    if (merge == null) unique(map + ".put" + both + NEW); else c.line(map + merged(merge, both)); return isKept ? own(map) : new Result("~java.util.Collections.unmodifiableMap(" + map + ")", 16, false);
  }
  private static final String NEW = ") != null";
  private void unique(String put) { c.open("if (" + put + ")"); c.line("throw new IllegalStateException(\"Duplicate key\");"); }
  /** What happens to a second value for a key. */
  private String merged(Expression merge, String both) {
    int kept = merge instanceof LambdaExpression l && l.parameters().size() == 2 && LayoutCall.only(l) != null && Code.bare(LayoutCall.only(l)) instanceof SimpleName n ? n.getIdentifier().equals(LayoutCall.parameter(l, 0)) ? 0 : n.getIdentifier().equals(LayoutCall.parameter(l, 1)) ? 1 : 2 : 2; c.kept.add(merge); return (kept == 0 ? ".putIfAbsent" : kept == 1 ? ".put" : ".merge") + both + (kept < 2 ? "" : ", " + c.text(merge)) + ");";
  }

  // Groups.
  private Result grouped(MethodInvocation m, LayoutCall.Value v, ITypeBinding type) {
    boolean isTwo = m.getName().getIdentifier().equals("partitioningBy"); int size = m.arguments().size(); if (!isTwo) store(m); String map = variable(LayoutTypes.isNamed(type, true) ? LayoutTypes.made(type, c.place) : text(type), size > 2 ? c.call(LayoutStreams.argument(m, 1), type).code() : "new ~java.util.HashMap<>()", false, "map"); MethodInvocation down = size > 1 ? (MethodInvocation) Code.bare(LayoutStreams.argument(m, size - 1)) : null;
    if (isTwo) { store(m); String none = start(down); if (none == null) { isOdd = true; return null; } starts.add(map + ".put(false, " + none + ");"); starts.add(map + ".put(true, " + none + ");"); } String own = map + group(m, v, v, down, isTwo); if (own.endsWith(NEW)) unique(own); else c.line(own); return own(map);
  }
  /** What a group is before it has a value. */
  private String start(MethodInvocation down) {
    if (down == null) return "new ~java.util.ArrayList<>()"; int size = down.arguments().size(); return switch (down.getName().getIdentifier()) { case "toList" -> "new ~java.util.ArrayList<>()"; case "toSet" -> "new ~java.util.HashSet<>()"; case "toCollection" -> c.call(LayoutStreams.argument(down, 0), null).code(); case "counting" -> "0L"; case "summingInt" -> "0"; case "summingLong" -> "0L"; case "summingDouble" -> "0.0"; case "mapping" -> start((MethodInvocation) Code.bare(LayoutStreams.argument(down, 1))); case "summarizingInt", "summarizingLong", "summarizingDouble" -> "new ~java.util." + down.getName().getIdentifier().substring(11) + "SummaryStatistics()"; case "toMap" -> size > 3 ? c.call(LayoutStreams.argument(down, 3), null).code() : "new ~java.util.HashMap<>()"; case "groupingBy" -> size > 2 ? c.call(LayoutStreams.argument(down, 1), null).code() : "new ~java.util.HashMap<>()"; default -> null; };
  }
  /** What a value does to its group in a map. */
  private String group(MethodInvocation by, LayoutCall.Value of, LayoutCall.Value v, MethodInvocation down, boolean isTwo) {
    String own = down == null ? "toList" : down.getName().getIdentifier(), to; int size = down == null ? 0 : down.arguments().size(); if (own.equals("mapping")) return group(by, of, mapped(LayoutStreams.argument(down, 0), v, List.of()), (MethodInvocation) Code.bare(LayoutStreams.argument(down, 1)), isTwo);
    if (own.equals("counting") || own.startsWith("summing")) { String key = key(by, of), kind = own.equals("counting") ? "Long" : own.equals("summingInt") ? "Integer" : own.substring(7); LayoutCall.Value one = own.equals("counting") ? new LayoutCall.Value("1L", 16, null, false, true) : call(LayoutStreams.argument(down, 0), "mapper", null, v); ITypeBinding type = own.equals("counting") ? null : result(LayoutStreams.argument(down, 0)); boolean isCast = type != null && !Code.boxed(type).equals(kind); return ".merge(" + key + ", " + (isCast ? "(" + kind.toLowerCase() + ") " + (one.rank() < 14 ? "(" + one.code() + ")" : one.code()) : one.code()) + ", " + kind + "::sum);"; }
    if (own.equals("groupingBy")) to = group(down, v, v, size > 1 ? (MethodInvocation) Code.bare(LayoutStreams.argument(down, size - 1)) : null, false); else if (own.startsWith("summarizing")) to = ".accept(" + call(LayoutStreams.argument(down, 0), "mapper", null, v).code() + ");";
    else if (own.equals("toMap")) { String both = "(" + call(LayoutStreams.argument(down, 0), "keyMapper", null, v).code() + ", " + call(LayoutStreams.argument(down, 1), "valueMapper", null, v).code(); to = size == 2 ? ".put" + both + NEW : merged(Code.bare(LayoutStreams.argument(down, 2)), both); } else to = ".add(" + v.code() + ");"; String start = start(down); if (start == null) { isOdd = true; return ""; } String key = key(by, of); return (isTwo ? ".get(" + key + ")" : ".computeIfAbsent(" + key + ", " + c.fresh("k", "key") + " -> " + start + ")") + to;
  }
  private String key(MethodInvocation by, LayoutCall.Value v) { return call(LayoutStreams.argument(by, 0), "classifier", null, v).code(); }

  // The place.
  /** The outermost expression around the chain. */
  private static Expression root(Expression e) { while (e.getParent() instanceof Expression up && !(up instanceof LambdaExpression) && !(up instanceof SwitchExpression) && !(up instanceof Annotation) && !(up instanceof VariableDeclarationExpression) && !(up instanceof Assignment a && a.getParent() instanceof ExpressionStatement)) e = up; return e; }
  /** The statements for the whole place; null where they can't be written. */
  String written() {
    ASTNode place = c.place; root = root(whole); ASTNode up = root.getParent(); int from = place.getStartPosition(), to = Code.end(place), begin = root.getStartPosition(), last = Code.end(root); boolean isVoid = name.startsWith("forEach") || tail.equals("ifPresent");
    if (place instanceof ForStatement || place instanceof EnhancedForStatement) from = labels((Statement) place); if (isVoid) doing(); else if (up instanceof ReturnStatement) give(root, "return ", ";", true); else if (up instanceof YieldStatement y && !(y.isImplicit() && y.getParent() instanceof SwitchStatement)) give(root, "yield ", ";", true); else if (up instanceof LambdaExpression l) give(root, LayoutStreams.isVoid(l) ? "" : "return ", ";", !LayoutStreams.isVoid(l)); else if (up instanceof ThrowStatement) give(root, "throw ", ";", false);
    else if (up instanceof Assignment a) { if (a.getRightHandSide() != root) return null; give(root, r.text(from, begin), ";", false); }
    else if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.fragments().size() == 1) {
      if (!isIn(Code.bare(root))) { if (climb(root, 0) == root) mine = f; give(root, r.text(from, begin), ";", false); }
      else { if (!f.extraDimensions().isEmpty() || !LayoutTypes.isNamed(f.resolveBinding().getType())) return null; c.line((s.getType().isVar() ? LayoutTypes.text(f.resolveBinding().getType(), place) : r.text(from, Code.end(s.getType()))) + " " + r.text(f.getName()) + ";"); give(root, r.text(f.getName()) + " = ", ";", false); }
    } else if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement && isIn(Code.bare(root))) return null; else if (up.getParent() instanceof FieldDeclaration) give(root, r.text(((VariableDeclarationFragment) up).getName()) + " = ", ";", false);
    else if (up instanceof IfStatement s) when(s); else if (up instanceof WhileStatement s) loop(s); else give(root, r.text(from, begin), r.text(last, to), false);
    return isOdd ? null : c.written(h.indent(place));
  }
  /** The statement with its labels where they go along behind the new lines; null where a block takes them. */
  Statement top;
  private int labels(Statement s) { top = s; while (top.getParent() instanceof LabeledStatement l) top = l; return top.getStartPosition(); }
  private static boolean isAnd(Expression e, boolean isAnd) { return Code.bare(e) instanceof InfixExpression i && i.getOperator() == (isAnd ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR); }
  private boolean isAround(Expression e) { return e.getStartPosition() <= whole.getStartPosition() && Code.end(e) >= Code.end(whole); }
  /** Whether the chain only runs on one side of a choice. */
  private boolean isIn(Expression e) { return e instanceof ConditionalExpression c && !isAround(c.getExpression()); }
  /** Comments between the parts of a condition that is taken apart have no place any more. */
  private void apart(Expression e) { if (!h.lost(e.getStartPosition(), Code.end(e), whole.getStartPosition(), Code.end(whole)).isEmpty()) isOdd = true; }
  /** An expression without the parentheses around it. */
  private Expression bare(Expression e) { Expression own = Code.bare(e); if (own != e && !h.lost(e.getStartPosition(), Code.end(e), own.getStartPosition(), Code.end(own)).isEmpty()) isOdd = true; return own; }

  private void doing() {
    if (tail.equals("ifPresent")) { LayoutCall.Value v = begin(); if (isOdd) return; run(tail(), v); c.line(leave(outer)); close(); return; } Expression f = LayoutStreams.argument(end, 0); if (all != null) { LayoutCall.Value v = begin(); if (isOdd) return; run(f, v); close(); return; }
    outer = now = new Level("OUTER", List.of(), c.at); begin(outer); Expression x = end.getExpression(); if (x instanceof SuperMethodInvocation) { isOdd = true; return; } ITypeBinding[] of = end.resolveMethodBinding().getParameterTypes()[0].getTypeArguments(); String in = x == null ? "this" : c.text(x); ITypeBinding first = held(of[0]); LayoutCall.Value v;
    if (of.length == 1) v = each(outer, in, first, names(List.of(), 0, names()), x == null ? List.of() : single(x));
    else {
      ITypeBinding second = held(of[1]); String pair = LayoutTypes.entry(c.place) + "<" + given(of[0], first) + ", " + given(of[1], second) + ">", entry = c.fresh("entry"); if (isOdd) return; loop(outer, "for (" + pair + " " + entry + " : " + (x == null ? "" : Intentions.rank(x) < 16 ? "(" + in + ")." : in + ".") + "entrySet())"); isLast = true; LayoutCall.Value key = part(entry, "Key", first, f, 0), value = part(entry, "Value", second, f, 1); run(f, key, value); close(); return;
    }
    if (isOdd) return; isLast = true; run(f, v); close();
  }
  /** What a function gets that also takes types above it. */
  private static ITypeBinding held(ITypeBinding t) { return LayoutStreams.bound(t.isWildcardType() && t.getBound() != null ? t.getBound() : t); }
  /** A type argument of a map as its pairs have it: with the wildcard of the map. */
  private String given(ITypeBinding t, ITypeBinding own) { ITypeBinding in = t.isWildcardType() ? t.getBound() : t; return in != null && in.isCapture() && LayoutTypes.isNamed(in.getWildcard(), true) ? LayoutTypes.text(in, c.place) : text(own); }
  private LayoutCall.Value part(String entry, String which, ITypeBinding type, Expression f, int at) { String own = LayoutCall.parameter(f, at); return named(new LayoutCall.Value(entry + ".get" + which + "()", 16, type, false, false), type, own != null ? List.of(own, which.toLowerCase()) : List.of(which.toLowerCase()), null); }

  /** Lines that give an expression with the chain in it to what stands around: "before" and "after" are that text. */
  private void give(Expression whole, String before, String after, boolean isReturn) {
    Expression e = Code.bare(whole); if (!isAround(e)) { c.line(before + r.text(e) + after); return; }
    if (isIn(e) && e != root || isIn(e) && !(root.getParent() instanceof Statement s && !(s instanceof ReturnStatement || s instanceof YieldStatement || s instanceof ThrowStatement))) { ConditionalExpression choice = (ConditionalExpression) e; apart(e); LayoutCall.Body at = c.at; c.open("if (" + r.text(Code.bare(choice.getExpression())) + ")"); give(choice.getThenExpression(), before, after, isReturn); c.at = at; c.open("else"); give(choice.getElseExpression(), before, after, isReturn); c.at = at; return; }
    if (isReturn && (isAnd(e, true) || isAnd(e, false))) {
      List<Expression> all = Common.operands((InfixExpression) e); int at = 0; while (!isAround(all.get(at))) at++; boolean isAll = isAnd(e, true);
      if (at > 0) { apart(e); c.line("if (" + left(all.subList(0, at), isAll) + ") " + before + !isAll + after); if (at == all.size() - 1) { give(bare(all.get(at)), before, after, true); return; } first(all.get(at)); leaf(e, at, before, after, true); return; }
    }
    leaf(whole, 0, before, after, isReturn);
  }
  /** Conditions in a row; turned: when one of them doesn't hold. */
  private String left(List<Expression> all, boolean isTurned) {
    if (!isTurned) return r.text(all.get(0).getStartPosition(), Code.end(all.get(all.size() - 1))); if (all.size() == 1) return LayoutCode.not(r, all.get(0), 0); List<String> out = new ArrayList<>(); for (Expression x : all) out.add(LayoutCode.not(r, x, 4)); return String.join(" || ", out);
  }

  /** The text of an expression with other code for the chain or for what stands around it. "skip" operands at its beginning are done already. */
  private String around(Expression from, String code, int rank, Expression to, int skip) {
    Expression at = from; while (at != to) {
      Expression up = chain((Expression) at.getParent()); boolean isKnown = code.equals("true") || code.equals("false"), isYes = code.equals("true"); if (up instanceof ParenthesizedExpression) { if (!isKnown) { code = "(" + code + ")"; rank = 16; } } else if (isKnown && up instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) code = String.valueOf(!isYes);
      else if ((isAnd(up, true) || isAnd(up, false)) && up instanceof InfixExpression i) {
        List<Expression> all = Common.operands(i); int own = all.indexOf(at), first = up == to ? skip : 0; boolean isAll = isAnd(up, true); String rest = own + 1 < all.size() ? r.text(all.get(own + 1).getStartPosition(), Code.end(up)) : "";
        if (isKnown && own == first) { if (isYes == isAll) { code = own + 2 == all.size() ? r.text(Code.bare(all.get(own + 1))) : rest; rank = own + 2 == all.size() ? Intentions.rank(all.get(own + 1)) : Intentions.rank(up); } } else { int least = Intentions.rank(up); String before = own > first ? r.text(all.get(first).getStartPosition(), at.getStartPosition()) : ""; code = before + (rank < least ? "(" + code + ")" : code) + r.text(Code.end(at), Code.end(up)); rank = least; }
      } else { boolean isTight = rank < 16 && (up instanceof MethodInvocation m && m.getExpression() == at || up instanceof FieldAccess || up instanceof ArrayAccess x && x.getArray() == at || up instanceof CastExpression || up instanceof PrefixExpression || up instanceof InfixExpression || up instanceof InstanceofExpression || up instanceof ExpressionMethodReference || up instanceof ConditionalExpression c && c.getExpression() == at); code = r.text(up.getStartPosition(), at.getStartPosition()) + (isTight ? "(" + code + ")" : code) + r.text(Code.end(at), Code.end(up)); rank = Intentions.rank(up); if (rank == 16 || up instanceof ParenthesizedExpression) rank = 16; }
      at = up;
    } return code;
  }
  /** How far an answer of yes or no is taken into the loop: a "not" before it, and the rest of a condition that only a hit has to ask for. */
  private Expression climb(Expression to, int skip) {
    if (!isTest()) return whole; boolean isNo = !name.matches("allMatch|noneMatch"); Expression top = whole, at = up(whole, to); if (Common.isNot(at)) { isNo = !isNo; top = at; at = up(at, to); }
    at = chain(at); if (!(at instanceof InfixExpression i) || !isAnd(at, isNo)) return top; Expression own = Common.operands(i).get(at == to ? skip : 0); return own.getStartPosition() <= top.getStartPosition() && Code.end(own) >= Code.end(top) ? at : top;
  }
  /** What a condition asks before the chain can keep it from running, so nothing is written where that would be lost. */
  private void first(Expression e) { e = Code.bare(e); if (e instanceof InfixExpression i && (isAnd(e, true) || isAnd(e, false))) { if (isAround(Common.operands(i).get(0))) first(Common.operands(i).get(0)); else isOdd = true; } else if (Common.isNot(e)) first(((PrefixExpression) e).getOperand()); }
  /** All of a || b || c, where the tree has it in pairs. */
  private static Expression chain(Expression e) { return e instanceof InfixExpression i ? Intentions.chain(i) : e; }
  /** What stands around an expression and its parentheses, no further than the last one. */
  private static Expression up(Expression e, Expression last) { while (e != last) { e = (Expression) e.getParent(); if (!(e instanceof ParenthesizedExpression)) break; } return e; }
  private void leaf(Expression to, int skip, String before, String after, boolean isReturn) {
    LayoutCall.Value v = begin(); if (isOdd) return;
    if (!isHit()) { Result all = gather(v); if (isOdd || all == null) return; if (outer.before != null && !starts.isEmpty() || sorting != null || c.at != outer.in) close(); if (behind != null) c.line(behind); if (!all.isOwn) c.line(before + around(whole, all.code, all.rank, to, skip) + after); return; }
    if (isReturn && !before.startsWith("yield")) { ask(v); LayoutCall.Value yes = hit(v); c.line(before + around(whole, yes.code(), yes.rank(), to, skip) + after); close(); LayoutCall.Value no = none(v.type(), to == whole && isKnown(v.type())); c.line(before + around(whole, no.code(), no.rank(), to, skip) + after); return; }
    Expression top = climb(to, skip); String own = answer(v, top, skip, false); if (!isOwn) c.line(before + around(top, own, 16, to, skip) + after);
  }
  /** A variable for the answer; turned: for its opposite. */
  private String answer(LayoutCall.Value v, Expression top, int skip, boolean isTurned) {
    String type = isTest() ? "boolean" : tail.isEmpty() ? optionalOf(v.type()) : text(whole.resolveTypeBinding() != null && whole.resolveTypeBinding().isPrimitive() ? whole.resolveTypeBinding() : v.type()); LayoutCall.Value no = none(v.type(), true); String none = isTurned ? String.valueOf(no.code().equals("false")) : around(whole, no.code(), no.rank(), top, skip), own = isTest() ? variable(type, none, true, tail.isEmpty() ? new String[] { "b", "result" } : new String[] { "found" }) : variable(type, none, true, "found");
    ask(v); LayoutCall.Value yes = hit(v); c.line(own + " = " + (isTurned ? String.valueOf(yes.code().equals("false")) : around(whole, yes.code(), yes.rank(), top, skip)) + ";"); c.line(leave(outer)); close(); return own;
  }

  // Conditions of statements.
  private void when(IfStatement s) {
    Expression to = bare(s.getExpression()); Statement then = s.getThenStatement(); int at; boolean isNested = false;
    while (true) { List<Expression> all = isAnd(to, true) ? Common.operands((InfixExpression) to) : List.of(to); at = 0; while (!isAround(all.get(at))) at++; if (at == 0) break; isNested = true; apart(to); c.open("if (" + left(all.subList(0, at), false) + ")"); if (at < all.size() - 1) { first(all.get(at)); break; } to = bare(all.get(at)); }
    Statement one = then instanceof Block b && b.statements().size() == 1 ? (Statement) b.statements().get(0) : then; boolean isJump = one instanceof ReturnStatement || one instanceof ThrowStatement, isTurned = Common.isNot(Code.bare(to)) && Code.bare(((PrefixExpression) Code.bare(to)).getOperand()) == whole, isPlain = (isTurned || Code.bare(to) == whole) && isTest() && isTurned == name.matches("(all|none)Match") && s.getElseStatement() == null && (isJump || one instanceof ExpressionStatement); if (!isNested) labels(s);
    if (isPlain) { LayoutCall.Value v = begin(); if (isOdd) return; ask(v); if (!h.lost(then.getStartPosition(), Code.end(then), one.getStartPosition(), Code.end(one)).isEmpty()) isOdd = true; c.line(h.moved(one, h.indent(s)), true); if (!isJump) c.line(leave(outer)); close(); return; } leaf(to, at, top == null ? "if (" : r.text(top.getStartPosition(), s.getStartPosition()) + "if (", r.text(Code.end(s.getExpression()), Code.end(s)), false);
  }
  private void loop(WhileStatement s) {
    Expression e = bare(s.getExpression()), to = e; List<Expression> all = isAnd(e, true) ? Common.operands((InfixExpression) e) : List.of(e); int at = 0; while (!isAround(all.get(at))) at++; if (at > 0) apart(e); c.open(at > 0 ? "while (" + left(all.subList(0, at), false) + ")" : "while (true)"); LayoutCall.Body in = c.at; if (at == all.size() - 1) { to = bare(all.get(at)); at = 0; }
    LayoutCall.Value v = begin(); if (isOdd) return; if (isHit()) { if (Code.bare(to) == whole && isTest()) c.line("if (" + answer(v, whole, 0, true) + ") break;"); else { Expression top = climb(to, at); String own = answer(v, top, at, false); c.line("if (" + opposite(to, around(top, own, 16, to, at)) + ") break;"); } }
    else { Result own = gather(v); if (isOdd || own == null) return; close(); if (behind != null) c.line(behind); c.line("if (" + opposite(to, around(whole, own.code, own.rank, to, at)) + ") break;"); }
    c.at = in; Statement body = s.getBody(); if (body instanceof Block b) { for (Object x : b.statements()) c.line(h.moved((ASTNode) x, h.indent(s)), false); if (!h.lost(b.getStartPosition(), Code.end(b), kept(b)).isEmpty()) isOdd = true; } else if (!(body instanceof EmptyStatement)) c.line(h.moved(body, h.indent(s)), false);
  }
  private static int[] kept(Block b) { int[] all = new int[b.statements().size() * 2]; for (int i = 0; i < all.length; i += 2) { ASTNode n = (ASTNode) b.statements().get(i / 2); all[i] = n.getStartPosition(); all[i + 1] = Code.end(n); } return all; }
  private static String opposite(Expression of, String code) { return Intentions.rank(of) < 14 ? "!(" + code + ")" : "!" + code; }
  /** The parts of the place whose comments stay where they are. */
  int[] kept() { int[] all = new int[c.kept.size() * 2 + 4]; int at = 0; ASTNode place = c.place; for (ASTNode n : c.kept) { all[at++] = n.getStartPosition(); all[at++] = Code.end(n); } all[at++] = (top == null ? place : top).getStartPosition(); all[at++] = whole.getStartPosition(); all[at++] = Code.end(whole); all[at] = Code.end(place); return all; }
}
