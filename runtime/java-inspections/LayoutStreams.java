import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** StreamToLoop: chains of a stream that a loop can do, at places where statements can stand in front. */
final class LayoutStreams {
  private static final Set<String> ENDS = Set.of("forEach/1", "forEachOrdered/1", "count/0", "sum/0", "average/0", "summaryStatistics/0", "max/0", "max/1", "min/0", "min/1", "anyMatch/1", "allMatch/1", "noneMatch/1", "findFirst/0", "findAny/0", "reduce/1", "reduce/2", "reduce/3", "toArray/0", "toArray/1", "toList/0", "collect/1", "collect/3");
  private static final Set<String> STEPS = Set.of("filter/1", "map/1", "mapToInt/1", "mapToLong/1", "mapToDouble/1", "mapToObj/1", "flatMap/1", "flatMapToInt/1", "flatMapToLong/1", "flatMapToDouble/1", "flatMapToObj/1", "boxed/0", "asLongStream/0", "asDoubleStream/0", "distinct/0", "sorted/0", "sorted/1", "limit/1", "skip/1", "peek/1", "takeWhile/1", "dropWhile/1");
  private static final Set<String> SOURCES = Set.of("Arrays.stream/1", "Arrays.stream/3", "StreamSupport.stream/2", "Stream.of", "IntStream.of", "LongStream.of", "DoubleStream.of", "IntStream.range", "IntStream.rangeClosed", "LongStream.range", "LongStream.rangeClosed", "Stream.iterate/2", "IntStream.iterate/2", "LongStream.iterate/2", "DoubleStream.iterate/2", "Stream.generate", "IntStream.generate", "LongStream.generate", "DoubleStream.generate");
  private final Report r; private final LayoutHelp h; LayoutStreams(LayoutHelp help) { h = help; r = h.r; }

  static String key(MethodInvocation m) { return m.getName().getIdentifier() + "/" + m.arguments().size(); }
  static Expression argument(MethodInvocation m, int at) { return (Expression) m.arguments().get(at); }
  static ITypeBinding owner(MethodInvocation m) { return m.resolveMethodBinding() == null ? null : m.resolveMethodBinding().getDeclaringClass(); }
  static boolean isStream(ITypeBinding t) { return t != null && Code.name(t).matches("java\\.util\\.stream\\.(Int|Long|Double|Base)?Stream"); }
  /** The type of the values of a stream; null where code can't name it. */
  static ITypeBinding item(Expression stream) {
    ITypeBinding t = Code.type(stream); if (t == null) return null; String name = Code.name(t); AST ast = stream.getAST(); if (name.endsWith(".IntStream")) return ast.resolveWellKnownType("int"); if (name.endsWith(".LongStream")) return ast.resolveWellKnownType("long"); if (name.endsWith(".DoubleStream")) return ast.resolveWellKnownType("double"); return part(t, 0);
  }
  /** A type argument as the type of a variable. */
  static ITypeBinding part(ITypeBinding t, int at) { ITypeBinding[] all = t.getTypeArguments(); return all.length <= at ? null : bound(all[at]); }
  static ITypeBinding bound(ITypeBinding own) { while (own.isCapture() || own.isWildcardType()) own = own.isCapture() ? own.getWildcard() : own.getBound() != null && own.isUpperbound() ? own.getBound() : own.getErasure(); if (own.isAnonymous()) own = own.getInterfaces().length > 0 ? own.getInterfaces()[0] : own.getSuperclass(); return LayoutTypes.isNamed(own, true) ? own : null; }

  /** The calls of a chain from its source on; null when one of them can't be done by a loop. */
  static List<MethodInvocation> chain(Expression whole) {
    if (!(Code.bare(whole) instanceof MethodInvocation m) || m.resolveMethodBinding() == null) return null; ITypeBinding in = owner(m); String name = m.getName().getIdentifier();
    if (!isStream(in) || Modifier.isStatic(m.resolveMethodBinding().getModifiers())) {
      boolean isSource = name.equals("stream") && m.arguments().isEmpty() && Code.isA(in, "java.util.Collection") || Modifier.isStatic(m.resolveMethodBinding().getModifiers()) && (SOURCES.contains(in.getErasure().getName() + "." + name) || SOURCES.contains(in.getErasure().getName() + "." + key(m))) && (isStream(in) || Code.is(in, "java.util.Arrays") || Code.is(in, "java.util.stream.StreamSupport") && split(m) != null);
      return isSource && item(m) != null && isValue(m) ? new ArrayList<>(List.of(m)) : null;
    }
    if (!STEPS.contains(key(m)) || m.getExpression() == null || item(m) == null || name.equals("sorted") && !Code.is(in, "java.util.stream.Stream") || !isValue(m)) return null;
    if (name.startsWith("flatMap") ? inner(argument(m, 0)) == null && !isPlain(argument(m, 0)) : name.equals("peek") && !isRun(argument(m, 0), false)) return null; List<MethodInvocation> all = chain(m.getExpression()); if (all != null) all.add(m); return all;
  }
  /** Where the values of StreamSupport.stream(x.spliterator(), false) come from. */
  static Expression split(MethodInvocation m) { return Boolean.FALSE.equals(Code.truth(argument(m, 1))) && Code.bare(argument(m, 0)) instanceof MethodInvocation s && key(s).equals("spliterator/0") && Code.isA(owner(s), "java.lang.Iterable") ? s.getExpression() : null; }
  /** Whether of(…) gets an array and not its values. */
  static boolean isArray(MethodInvocation m) { ITypeBinding t = m.arguments().size() == 1 ? Code.type(argument(m, 0)) : null; return t != null && t.isArray() && item(m).isEqualTo(t.getComponentType()); }
  /** Whether the functions of a call give their value at the end only. */
  private static boolean isValue(MethodInvocation m) { if (m.getName().getIdentifier().matches("peek|sorted")) return true; ITypeBinding[] all = m.resolveMethodBinding().getMethodDeclaration().getParameterTypes(); for (int i = 0; i < m.arguments().size() && i < all.length; i++) if (Code.single(all[i]) != null && !isValue(argument(m, i))) return false; return true; }
  static boolean isValue(Expression whole) { Expression f = Code.bare(whole); return f instanceof LambdaExpression l && l.getBody() instanceof Block b ? LayoutCall.isSingle(f) && !b.statements().isEmpty() && b.statements().get(b.statements().size() - 1) instanceof ReturnStatement : f instanceof LambdaExpression || isKnown(f) && (!(f instanceof MethodReference) || LayoutCall.isOpen(f, true)); }
  /** Whether the type of a function says which method to call: an object of a class that has one more or less doesn't. */
  static boolean isKnown(Expression f) { return Code.bare(f) instanceof ConditionalExpression c ? isOpen(c.getThenExpression()) && isOpen(c.getElseExpression()) : Code.single(Code.type(f)) != null; }
  private static boolean isOpen(Expression f) { return LayoutCall.written(f) != null || Code.bare(f) instanceof NullLiteral || isKnown(f); }
  /** Whether a function that gives nothing can stand in a loop: one that ends early can't be in another loop then. */
  private static boolean isRun(Expression whole, boolean isLast) {
    Expression f = Code.bare(whole); if (!(f instanceof LambdaExpression l)) return isKnown(f) && (!(f instanceof MethodReference) || LayoutCall.isOpen(f, false)); if (l.getBody() instanceof Expression) return true; boolean[] odd = { false };
    l.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { odd[0] |= !isLast; for (ASTNode up = n; up != l; up = up.getParent()) odd[0] |= Code.isLoop(up); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }); return !odd[0];
  }
  /** The chain a function gives for a value; the one of the only branch that isn't empty. */
  static List<MethodInvocation> inner(Expression f) { Expression e = given(f); if (e == null) return null; if (Code.bare(e) instanceof ConditionalExpression c) { boolean yes = isEmpty(c.getThenExpression()), no = isEmpty(c.getElseExpression()); return yes == no ? null : chain(yes ? c.getElseExpression() : c.getThenExpression()); } return chain(e); }
  static Expression given(Expression f) { return Code.bare(f) instanceof LambdaExpression l && l.parameters().size() == 1 ? LayoutCall.only(l) : null; }
  static boolean isEmpty(Expression e) { return Code.isNull(e) || Code.bare(e) instanceof MethodInvocation m && key(m).equals("empty/0") && isStream(owner(m)); }
  /** List::stream, Arrays::stream and Stream::of. */
  static boolean isPlain(Expression f) { return Code.bare(f) instanceof MethodReference m && m.resolveMethodBinding() != null && (m.resolveMethodBinding().getName().equals("stream") && (Code.isA(m.resolveMethodBinding().getDeclaringClass(), "java.util.Collection") || Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.util.Arrays")) || m.resolveMethodBinding().getName().equals("of") && isStream(m.resolveMethodBinding().getDeclaringClass())); }

  private static boolean isEnd(MethodInvocation m) {
    if (!ENDS.contains(key(m)) || !isStream(owner(m))) return false; String name = m.getName().getIdentifier(); if (name.startsWith("forEach")) return isRun(argument(m, 0), true); if (name.equals("collect") && m.arguments().size() == 1) return isCollector(argument(m, 0), false);
    if (name.equals("collect")) return isValue(argument(m, 0)) && isRun(argument(m, 1), false); return isValue(m);
  }
  private static final Set<String> COLLECTORS = Set.of("toList/0", "toSet/0", "toUnmodifiableList/0", "toUnmodifiableSet/0", "toCollection/1", "joining/0", "joining/1", "joining/3", "counting/0", "summingInt/1", "summingLong/1", "summingDouble/1", "averagingInt/1", "averagingLong/1", "averagingDouble/1", "summarizingInt/1", "summarizingLong/1", "summarizingDouble/1", "minBy/1", "maxBy/1", "mapping/2", "reducing/1", "reducing/2", "reducing/3", "toMap/2", "toMap/3", "toMap/4", "toUnmodifiableMap/2", "toUnmodifiableMap/3", "groupingBy/1", "groupingBy/2", "groupingBy/3", "partitioningBy/1", "partitioningBy/2", "collectingAndThen/2");
  private static final Set<String> PARTS = Set.of("toList/0", "toSet/0", "toCollection/1", "counting/0", "summingInt/1", "summingLong/1", "summingDouble/1", "summarizingInt/1", "summarizingLong/1", "summarizingDouble/1", "toMap/2", "toMap/3", "toMap/4", "mapping/2", "groupingBy/1", "groupingBy/2", "groupingBy/3");
  private static boolean isCollector(Expression e, boolean isPart) {
    if (!(Code.bare(e) instanceof MethodInvocation m) || !Code.is(owner(m), "java.util.stream.Collectors") || !(isPart ? PARTS : COLLECTORS).contains(key(m))) return false; String name = m.getName().getIdentifier(); int size = m.arguments().size();
    if (name.equals("mapping")) return isValue(argument(m, 0)) && isCollector(argument(m, 1), isPart); if (name.equals("collectingAndThen")) return Code.bare(argument(m, 0)) instanceof MethodInvocation of && of.getName().getIdentifier().matches("toList|toSet|toCollection|toMap|groupingBy") && isCollector(argument(m, 0), isPart) && isValue(argument(m, 1)); boolean isGroup = (name.equals("groupingBy") || name.equals("partitioningBy")) && size > 1;
    for (int i = 0; i < size; i++) if (isGroup && i == size - 1 ? !isCollector(argument(m, i), true) : Code.single(m.resolveMethodBinding().getMethodDeclaration().getParameterTypes()[i]) != null && !isValue(argument(m, i)) && !(i == 2 && name.endsWith("Map"))) return false; return true;
  }

  void check(MethodInvocation n) {
    String key = key(n); if (!ENDS.contains(key) || owner(n) == null || Code.type(n) == null) return;
    if (isStream(owner(n))) { if (n.getExpression() == null || !isEnd(n)) return; List<MethodInvocation> all = chain(n.getExpression()); if (all == null || !isPlace(n)) return; write(r.add("StreamToLoop", n, "A loop can do what the stream does up to '" + n.getName().getIdentifier() + "()'"), "Replace Stream API chain with loop", n, all); return; }
    if (!key.equals("forEach/1") || !Code.isA(owner(n), "java.util.Map") && !Code.isA(owner(n), "java.lang.Iterable") || !isPlace(n) || !isRun(argument(n, 0), true)) return; ITypeBinding t = n.getExpression() == null ? null : Code.type(n.getExpression()), of = n.resolveMethodBinding().getParameterTypes()[0]; if (t != null && (t.isCapture() || t.isWildcardType()) || of.getTypeArguments().length == 0) return;
    write(r.add("StreamToLoop", n, "A loop can do what 'forEach()' does"), "Replace 'forEach()' call with loop", n, null);
  }
  private void write(Report.Problem p, String name, MethodInvocation n, List<MethodInvocation> all) {
    ASTNode place = n; while (!(place instanceof Statement) && !(place instanceof FieldDeclaration) && !(place.getParent() instanceof LambdaExpression)) { place = place.getParent(); if (place == null || place instanceof BodyDeclaration && !(place instanceof FieldDeclaration)) return; }
    if (place instanceof FieldDeclaration f && (f.fragments().size() != 1 || !(f.getParent() instanceof TypeDeclaration t && !t.isInterface()) && !(f.getParent() instanceof AnonymousClassDeclaration)) || (place instanceof ConstructorInvocation || place instanceof SuperConstructorInvocation) && r.level < 25) return;
    LayoutLoops loops = new LayoutLoops(h, place, all, n); String code = loops.written(), indent = h.indent(place), in = indent + h.step(); if (code == null) return; if (loops.top != null) place = loops.top; ASTNode up = place.getParent(); int from = place.getStartPosition(), to = Code.end(place);
    if (place instanceof FieldDeclaration f) { VariableDeclarationFragment v = (VariableDeclarationFragment) f.fragments().get(0); code = r.text(from, Code.end(v.getName())) + ";" + h.end + indent + (Modifier.isStatic(f.getModifiers()) ? "static " : "") + h.block(Intentions.moved(code, indent, in), indent); }
    else if (!(place instanceof Statement) || !(place instanceof WhileStatement && up instanceof LabeledStatement) && !(up instanceof Block) && !(up instanceof SwitchStatement) && !(up instanceof SwitchExpression) || up instanceof SwitchStatement s && Common.isRule(s.statements(), place) || up instanceof SwitchExpression x && Common.isRule(x.statements(), place)) code = h.block(Intentions.moved(code, indent, in), indent);
    h.before(p, name, place, h.lost(from, to, loops.kept())); p.fix(name, from, to, code);
  }
  /** Whether statements can stand in front of a call without running at another time than it does. */
  private static boolean isPlace(MethodInvocation n) {
    List<Expression> split = new ArrayList<>(); ASTNode at = n; boolean isVoid = Code.type(n) != null && Code.name(Code.type(n)).equals("void");
    for (ASTNode up = at.getParent(); ; at = up, up = up.getParent()) {
      Expression last = split.isEmpty() ? null : split.get(split.size() - 1); if (last != null && !(up instanceof ParenthesizedExpression) && !(at instanceof ParenthesizedExpression) && at != last && !(up instanceof Expression)) return ends(up, at, split);
      boolean isSplit = up instanceof ConditionalExpression c && at != c.getExpression() || up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) && at != i.getLeftOperand();
      if (last instanceof InfixExpression a && at == last && up instanceof InfixExpression b && a.getOperator() == b.getOperator()) { split.set(split.size() - 1, b); continue; } if (isSplit) { split.add((Expression) up); continue; } if (up instanceof ParenthesizedExpression) continue; if (last != null) return ends(up, at, split);
      if (up instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() != null && c.arguments().contains(at)) return false; if (up instanceof Expression && !(up instanceof LambdaExpression) && !(up instanceof SwitchExpression) && !(up instanceof Annotation) && !(up instanceof VariableDeclarationExpression)) continue;
      if (Code.bare((at instanceof Expression e ? e : n)) == n && !isVoid && (up instanceof ExpressionStatement || up instanceof LambdaExpression l && isVoid(l))) return false; return ends(up, at, split);
    }
  }
  static boolean isVoid(LambdaExpression l) { return l.resolveMethodBinding() != null && Code.name(l.resolveMethodBinding().getReturnType()).equals("void"); }
  private static boolean ends(ASTNode up, ASTNode at, List<Expression> split) {
    boolean isChoice = split.stream().allMatch(e -> e instanceof ConditionalExpression), isAnd = split.stream().allMatch(e -> e instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND), isPlain = split.isEmpty();
    if (up instanceof ReturnStatement || up instanceof LambdaExpression || up instanceof YieldStatement) return true; if (up instanceof IfStatement s) return isPlain || isAnd && s.getElseStatement() == null; if (up instanceof WhileStatement) return isPlain || isAnd && split.size() == 1;
    if (up instanceof Assignment a) return a.getRightHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN && isChoice && a.getParent() instanceof ExpressionStatement; if (up instanceof VariableDeclarationFragment f) { ASTNode in = f.getParent(); List<?> all = in instanceof VariableDeclarationStatement s ? s.fragments() : in instanceof FieldDeclaration d ? d.fragments() : in instanceof VariableDeclarationExpression d ? d.fragments() : List.of(); return all.indexOf(f) == 0 && (isPlain || isChoice && in instanceof VariableDeclarationStatement); } if (up instanceof ThrowStatement) return isChoice;
    return isPlain && (up instanceof ExpressionStatement || up instanceof ConstructorInvocation || up instanceof SuperConstructorInvocation || up instanceof EnhancedForStatement || up instanceof ForStatement s && s.initializers().contains(at));
  }
}
