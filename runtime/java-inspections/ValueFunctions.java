import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Lambdas and method references that run where they stand, in the steps of a stream or for the value of an Optional: whether they change anything, what they get and what they give. */
final class ValueFunctions {
  private final ValueKnown known; private final ValueFindings found;
  ValueFunctions(ValueKnown known, ValueFindings found) { this.known = known; this.found = found; }

  private static final Set<String> STEPS = Set.of("map", "filter", "flatMap", "peek", "sorted", "distinct", "limit", "skip", "takeWhile", "dropWhile", "parallel", "sequential", "unordered", "onClose", "mapToInt", "mapToLong", "mapToDouble", "mapToObj", "boxed"), ENDS = Set.of("forEach", "forEachOrdered", "anyMatch", "allMatch", "noneMatch", "max", "min", "reduce", "collect", "toArray", "toList", "sum", "count", "findFirst", "findAny"), COLLECTORS = Set.of("toList", "toSet", "toUnmodifiableList", "toUnmodifiableSet", "toMap", "toUnmodifiableMap", "groupingBy", "partitioningBy", "counting", "toCollection", "reducing");
  /** Methods that only change their own object when the function they get changes nothing. */
  static boolean isChange(IMethodBinding m) { return Code.isA(m.getDeclaringClass(), "java.util.Map") && m.getName().matches("compute(IfAbsent|IfPresent)?|merge") || Code.isA(m.getDeclaringClass(), "java.util.Collection") && m.getName().equals("removeIf"); }
  /** Whether a call changes nothing. The steps of a stream count when its end is written behind them: there everything runs at once. */
  boolean isPure(ASTNode at, IMethodBinding m, List<?> arguments) {
    if (known.isPure(m) || Code.is(m.getDeclaringClass(), "java.util.stream.Collectors") && at.getParent() instanceof MethodInvocation up && up.getName().getIdentifier().equals("collect") && isStep(up) && isQuiet(arguments)) return true; if (!(at instanceof MethodInvocation c) || Modifier.isStatic(m.getModifiers())) return false; ITypeBinding in = m.getDeclaringClass(); if (Code.is(in, "java.util.Optional")) return m.getName().matches("map|flatMap|filter|ifPresent|or|orElseGet|orElseThrow") && isQuiet(arguments); return isStep(c) && isQuiet(arguments);
  }
  static boolean isStep(MethodInvocation c) {
    for (MethodInvocation e = c; ; ) { IMethodBinding m = e.resolveMethodBinding(); if (m == null || !Code.isA(m.getDeclaringClass(), "java.util.stream.BaseStream")) return false; if (isEnd(e, m)) return true; if (!STEPS.contains(m.getName()) || !(Code.outmost(e).getParent() instanceof MethodInvocation up) || Code.bare(up.getExpression()) != e) return false; e = up; }
  }
  private static boolean isEnd(MethodInvocation e, IMethodBinding m) {
    if (m.getName().equals("iterator")) return Code.bare(e.getExpression()) instanceof MethodInvocation from && from.resolveMethodBinding() != null && !Code.isA(from.resolveMethodBinding().getDeclaringClass(), "java.util.stream.BaseStream"); if (!ENDS.contains(m.getName())) return false; int count = e.arguments().size(); boolean isPlain = Code.is(m.getDeclaringClass(), "java.util.stream.Stream"); return switch (m.getName()) { case "reduce" -> isPlain && count < 3; case "toArray" -> isPlain; case "collect" -> count != 1 || Code.bare((Expression) e.arguments().get(0)) instanceof MethodInvocation by && by.resolveMethodBinding() != null && Code.is(by.resolveMethodBinding().getDeclaringClass(), "java.util.stream.Collectors") && COLLECTORS.contains(by.getName().getIdentifier()); default -> true; };
  }
  private final Map<ASTNode, Boolean> quiet = new HashMap<>();
  /** Whether no function among the arguments of a call changes anything. */
  boolean isQuiet(List<?> arguments) { for (Object o : arguments) { Expression a = Code.bare((Expression) o); ITypeBinding t = Code.type(a); if (a instanceof NullLiteral) return false; if (a instanceof MethodInvocation c && c.resolveMethodBinding() != null && Code.name(c.resolveMethodBinding().getDeclaringClass()).startsWith("java.util.")) { if (!isQuiet(c.arguments())) return false; } else if ((a instanceof LambdaExpression || a instanceof MethodReference || t != null && t.getFunctionalInterfaceMethod() != null) && !isQuiet(a)) return false; } return true; }
  private boolean isQuiet(Expression function) {
    if (function instanceof CreationReference) return function.getParent() instanceof MethodInvocation c && c.getName().getIdentifier().matches("toArray|collect|to\\w+"); if (function instanceof MethodReference x) return x.resolveMethodBinding() != null && (known.isPure(x.resolveMethodBinding()) || function.getParent() instanceof MethodInvocation c && c.getName().getIdentifier().equals("collect")); return function instanceof LambdaExpression l && isCalm(l.getBody());
  }
  boolean isGetter(MethodInvocation c) { return c.resolveMethodBinding() != null && known.isGetter(c.resolveMethodBinding()); }
  /** A call without arguments that changes nothing and always means the same method can be written twice. */
  boolean isFixed(MethodInvocation c) { IMethodBinding m = c.resolveMethodBinding(); return m != null && c.arguments().isEmpty() && (c.getExpression() == null || isAgain(Code.bare(c.getExpression()))) && m.getDeclaringClass().isFromSource() && (known.isProperty(m) || ValueKnown.isFinal(m) && known.isCalm(m)); }
  /** Whether an expression can be written twice and means the same. */
  boolean isAgain(Expression e) { return e instanceof Name || e instanceof ThisExpression || e instanceof FieldAccess f && isAgain(Code.bare(f.getExpression())) || e instanceof CastExpression x && isAgain(Code.bare(x.getExpression())) || e instanceof ArrayAccess a && isAgain(Code.bare(a.getArray())) && a.getIndex().resolveConstantExpressionValue() != null || e instanceof MethodInvocation c && isFixed(c); }
  /** Whether some code changes nothing but its own variables. */
  boolean isCalm(ASTNode code) { Boolean is = quiet.get(code); if (is == null) quiet.put(code, is = isCalm(code, false)); return is; }
  /** isTrusting: a method that only gives a field does so in all classes. */
  boolean isCalm(ASTNode code, boolean isTrusting) {
    boolean[] calm = { true };
    code.accept(new ASTVisitor() {
      private boolean not() { calm[0] = false; return false; }
      private boolean changes(Expression to) { return Code.bare(to) instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding v && ((CompilationUnit) code.getRoot()).findDeclaringNode(v.getVariableDeclaration()) instanceof ASTNode own && Common.isIn(own, code) || not(); }
      @Override public boolean preVisit2(ASTNode n) { return calm[0]; }
      @Override public boolean visit(Assignment n) { return changes(n.getLeftHandSide()); } @Override public boolean visit(PostfixExpression n) { return changes(n.getOperand()); } @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || changes(n.getOperand()); }
      @Override public boolean visit(MethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); return m != null && (isTrusting && known.isProperty(m) || isPure(n, m, n.arguments())) || not(); } @Override public boolean visit(ClassInstanceCreation n) { return n.resolveConstructorBinding() != null && known.isPure(n.resolveConstructorBinding()) || not(); }
      @Override public boolean visit(SuperMethodInvocation n) { return not(); } @Override public boolean visit(SynchronizedStatement n) { return not(); } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return calm[0];
  }
  /** Whether a function runs where it stands, and changes nothing. */
  boolean isAtOnce(Expression function) { return Code.outmost(function).getParent() instanceof MethodInvocation c && c.resolveMethodBinding() instanceof IMethodBinding m && c.arguments().contains(Code.outmost(function)) && (isPure(c, m, c.arguments()) && !known.isPure(m) || isChange(m) && isQuiet(c.arguments()) || isEach(c)); }
  /** "s.collect(Collectors.toList())": nearly all collectors give something. */
  static boolean isCollected(MethodInvocation c) { return c.getName().getIdentifier().equals("collect") && c.arguments().size() == 1 && Code.bare((Expression) c.arguments().get(0)) instanceof MethodInvocation by && Code.method(by) instanceof IMethodBinding m && Code.is(m.getDeclaringClass(), "java.util.stream.Collectors") && !m.getName().matches("counting|reducing"); }
  /** Whether a map runs a function for one of its entries. */
  static boolean isOfMap(LambdaExpression l) { return Code.outmost(l).getParent() instanceof MethodInvocation c && Code.method(c) instanceof IMethodBinding m && Code.isA(m.getDeclaringClass(), "java.util.Map") && m.getName().matches("merge|compute(IfAbsent|IfPresent)?"); }
  /** Whether the function of a map gets something for a parameter: the key is the one that the call has, the value depends on the method. */
  static ValueFact.There given(LambdaExpression l, int i, ValueFact key) { String name = ((MethodInvocation) Code.outmost(l).getParent()).getName().getIdentifier(); return name.equals("merge") || i == 1 && name.equals("computeIfPresent") || i == 0 && key != null ? ValueFact.There.YES : i == 1 && name.equals("compute") ? ValueFact.There.MAYBE : ValueFact.There.OPEN; }
  /** "List.of(a, b).forEach(…)": nothing else can happen before the function runs, and it gets something each time. */
  static boolean isEach(MethodInvocation c) { return c.getName().getIdentifier().equals("forEach") && c.arguments().size() == 1 && c.getExpression() != null && ValueKnown.isFull(c.getExpression()); }

  // ---- what goes in and out. Everything is joined over all ways that lead there.
  private final Map<Expression, ValueFact> gives = new HashMap<>(), passes = new HashMap<>(), inside = new HashMap<>();
  private static void add(Map<Expression, ValueFact> to, Expression e, ValueFact f) { to.merge(e, f.own(false), ValueFact::join); }
  /** A function ran once: what it gave for which argument. */
  void ran(Expression function, ValueFact argument, ValueFact result) { add(gives, function, result); if (argument != null && !Boolean.FALSE.equals(result.truth())) add(passes, function, argument); }
  /** Whether the result of a function has to be there: the next step of a stream, a collector or an Optional cannot do without it. */
  static boolean isNeeded(Expression function) {
    ASTNode own = Code.outmost(function); if (!(own.getParent() instanceof MethodInvocation c) || !(c.resolveMethodBinding() instanceof IMethodBinding m)) return false; String name = m.getName(); int i = c.arguments().indexOf(own); if (Code.is(m.getDeclaringClass(), "java.util.stream.Collectors")) return name.equals("groupingBy") && i == 0 || name.equals("toMap") && i == 1; if (Code.is(m.getDeclaringClass(), "java.util.Optional")) return name.equals("flatMap") && i == 0; if (Code.is(m.getDeclaringClass(), "java.util.Comparator")) return name.startsWith("comparing") && c.arguments().size() == 1;
    if (name.equals("reduce")) return c.arguments().size() == 1 && Code.is(m.getDeclaringClass(), "java.util.stream.Stream"); return name.matches("map|mapToObj") && Code.isA(m.getDeclaringClass(), "java.util.stream.BaseStream") && Code.outmost(c).getParent() instanceof MethodInvocation up && Code.bare(up.getExpression()) == c && (up.getName().getIdentifier().matches("find(First|Any)") || up.getName().getIdentifier().matches("sorted|max|min") && (up.arguments().isEmpty() || Code.bare((Expression) up.arguments().get(0)) instanceof MethodInvocation by && by.getName().getIdentifier().matches("(natural|reverse)Order")));
  }
  /** Whether an expression in a lambda is only one of its parameters. */
  static boolean isHanded(ASTNode lambda, Expression e) { return lambda instanceof LambdaExpression l && Code.bare(e) instanceof SimpleName n && l.parameters().stream().anyMatch(p -> ((VariableDeclaration) p).getName().getIdentifier().equals(n.getIdentifier())); }
  /** Whether a method gives back what it got, so that its result tells nothing that the argument doesn't. */
  boolean isHandedBack(MethodInvocation c) { return Code.method(c) != null && !ValueContracts.isSaid(Code.method(c)) && (known.source(Code.method(c)).same >= 0 || known.rules(Code.method(c)).stream().anyMatch(r -> r.then() == ValueKnown.Result.SAME)); }
  void gives(MethodReference r) { if (r.resolveMethodBinding() != null && isNeeded(r)) found.there(r, r, ValueFindings.Kind.RESULT, known.gives(r.resolveMethodBinding()), new ValueState()); }
  /** The result of a function, null when nobody knows. */
  ValueFact gives(Object function) { if (function == null) return null; Expression e = Code.bare((Expression) function); ValueFact f = gives.get(e); return f == null && e instanceof MethodReference r && r.resolveMethodBinding() != null && known.gives(r.resolveMethodBinding()) == ValueFact.There.YES ? ValueFact.SOME : f; }
  /** What the elements of a stream are behind a step, or the value of an Optional that an expression gives. null: nobody knows. */
  ValueFact inside(Expression e) {
    ValueFact known = inside.get(Code.bare(e)); if (known != null) return known; if (ValueKnown.isFull(e)) return ValueFact.SOME; if (!(Code.bare(e) instanceof MethodInvocation c) || !(Code.method(c) instanceof IMethodBinding m)) return null; boolean isFull = m.getName().matches("stream|parallelStream") && (Code.isA(m.getDeclaringClass(), "java.util.Collection") && ValueKnown.isFull(c.getExpression()) || Code.is(m.getDeclaringClass(), "java.util.Arrays") && ValueKnown.isFull((Expression) c.arguments().get(0)));
    return isFull ? ValueFact.SOME : null;
  }
  void inside(Expression e, ValueFact f) { if (f != null) add(inside, e, f); }
  private static boolean isOfStream(IMethodBinding m) { return m != null && Code.isA(m.getDeclaringClass(), "java.util.stream.BaseStream"); }
  /** The stream or the list whose elements the functions of a call get: also for the function that tells a comparator what to look at. */
  static Expression source(MethodInvocation c, IMethodBinding m) {
    if (c.getExpression() != null && (isOfStream(m) || isEach(c))) return c.getExpression(); if (m == null || !(Code.outmost(c).getParent() instanceof MethodInvocation up) || !up.arguments().contains(Code.outmost(c)) || !(Code.is(m.getDeclaringClass(), "java.util.Comparator") && m.getName().startsWith("comparing") || Code.is(m.getDeclaringClass(), "java.util.stream.Collectors"))) return null;
    return up.getExpression() != null && isOfStream(up.resolveMethodBinding()) ? up.getExpression() : null;
  }
  /** Whether a function gets the elements of a stream: not the one that joins two results. */
  static boolean isFed(LambdaExpression l) { return Code.outmost(l).getParent() instanceof MethodInvocation c && c.resolveMethodBinding() instanceof IMethodBinding m && isFed(m, c.arguments().indexOf(Code.outmost(l))) && source(c, m) != null; }
  static boolean isFed(IMethodBinding m, int i) { return i == 0 || !Code.is(m.getDeclaringClass(), "java.util.stream.Collectors") || i == 1 && m.getName().matches("to\\w*Map"); }
  /** What a function gets: the elements of a stream, and in a collector what the function before it let through. */
  ValueFact input(MethodInvocation c, Expression stream, int i) { return i > 0 && c.getExpression() != stream && !isOfStream(c.resolveMethodBinding()) ? passes.get(Code.bare((Expression) c.arguments().get(0))) : inside(stream); }
  /** What a parameter of a lambda gets, null when nobody knows. Only the first one of a comparison is looked at; where elements are joined the second one is an element, and the first one begins with a value of its own. */
  static ValueFact given(LambdaExpression l, int i, ITypeBinding type, ValueFact element) {
    if (!(Code.outmost(l).getParent() instanceof MethodInvocation c && c.getName().getIdentifier().equals("reduce"))) return i == 0 ? element : null; if (i == 1) return element; if (i > 1 || c.arguments().size() == 1) return null;
    Expression first = Code.bare((Expression) c.arguments().get(0)); return first instanceof NullLiteral ? ValueFact.of(type).there(ValueFact.There.MAYBE) : ValueKnown.isThere(first) && Code.type(first) instanceof ITypeBinding own && !own.isPrimitive() ? ValueFact.of(type).there(ValueFact.There.YES) : null;
  }
  /** Sends the elements of a stream through one more step. */
  void step(MethodInvocation c) {
    // Nothing is known about the elements behind "flatMap", whatever comes next.
    for (Expression e = c; e instanceof MethodInvocation up && isOfStream(up.resolveMethodBinding()); e = Code.bare(up.getExpression())) if (up.getName().getIdentifier().equals("flatMap")) return;
    Object first = c.arguments().isEmpty() ? null : c.arguments().get(0); ValueFact before = c.getExpression() == null ? null : inside(c.getExpression()); String name = c.getName().getIdentifier();
    inside(c, switch (name) { case "map", "mapToObj", "mapToInt", "mapToLong", "mapToDouble" -> gives(first); case "filter", "takeWhile", "peek" -> first != null && passes.containsKey(Code.bare((Expression) first)) ? passes.get(Code.bare((Expression) first)) : before; case "findFirst", "findAny", "max", "min", "reduce" -> before == null ? null : before.there(ValueFact.There.YES); case "sorted" -> before != null && first == null ? before.there(ValueFact.There.YES) : before; default -> before; });
  }
  /** Whether a function has to take a number out of the box that a method gives. */
  private static boolean isBoxed(MethodReference r, IMethodBinding m) { return !m.getReturnType().isPrimitive() && r.resolveTypeBinding() != null && r.resolveTypeBinding().getFunctionalInterfaceMethod() instanceof IMethodBinding to && to.getReturnType().isPrimitive() && !Code.isPrimitive(to.getReturnType(), "void"); }
  /** "Row::name" for a method of the object that the function gets. */
  static boolean isUnbound(MethodReference r, IMethodBinding m) { return !m.isConstructor() && !Modifier.isStatic(m.getModifiers()) && (r instanceof TypeMethodReference || r instanceof ExpressionMethodReference e && e.getExpression() instanceof Name n && n.resolveBinding() instanceof ITypeBinding); }
  /** What the method gives: "Object::toString" for a number is the method of the number. */
  private ValueFact.There gives(MethodReference r, IMethodBinding m) {
    ValueFact.There own = known.gives(m); if (own != ValueFact.There.OPEN || !isUnbound(r, m) || !Code.is(m.getDeclaringClass(), "java.lang.Object") || r.resolveTypeBinding() == null || !(r.resolveTypeBinding().getFunctionalInterfaceMethod() instanceof IMethodBinding to) || to.getParameterTypes().length != 1) return own;
    ITypeBinding t = to.getParameterTypes()[0]; if (t.isWildcardType() || t.isCapture()) t = t.getWildcard() != null ? t.getWildcard().getBound() : t.getBound(); return t == null || !Code.name(t).startsWith("java.lang.") ? own : ValueLibrary.gives(t.getName(), m.getName(), 0);
  }
  /** A method reference is a call for an argument that comes from somewhere else. on: the object before the colons, null for a type. */
  void refer(MethodReference r, ValueFact argument, ValueFact on) {
    IMethodBinding m = r.resolveMethodBinding(); if (m == null) return; if (argument != null && (isUnbound(r, m) || m.getParameterTypes().length == 1 && !m.getParameterTypes()[0].isPrimitive() && known.wants(m, 0))) found.there(r, r, ValueFindings.Kind.REFER, argument.there, new ValueState()); if (m.isConstructor()) return; if (isBoxed(r, m)) found.there(r, r, ValueFindings.Kind.HAND, known.gives(m), new ValueState()); if (argument != null && !isUnbound(r, m) && m.getParameterTypes().length > 0 && m.getParameterTypes()[m.getParameterTypes().length - 1].isPrimitive()) found.there(r, r, ValueFindings.Kind.UNBOX, argument.there, new ValueState()); ValueFact f = m.getReturnType().isPrimitive() ? ValueFact.of(m.getReturnType()) : ValueFact.of(m.getReturnType()).there(gives(r, m)); if (m.getParameterTypes().length == 0 && m.getName().matches("size|length")) f = ValueFact.of(ValueRange.COUNT); Object value = on == null ? null : on.size != null && m.getName().equals("isEmpty") && (on.size.low() > 0 || on.size.high() == 0) ? on.size.high() == 0 : ValueConstants.of(m, on, List.of()); if (value != null && value != ValueConstants.FAILS) f = ValueFact.ofConstant(value); ValueFact passed = isUnbound(r, m) ? (argument == null ? ValueFact.ANY : argument).there(ValueFact.There.YES) : argument;
    if (on != null && ValueRange.NO.equals(on.size) && m.getName().equals("contains") && Code.isA(m.getDeclaringClass(), "java.util.Collection")) f = ValueFact.FALSE;
    if (Modifier.isStatic(m.getModifiers())) for (ValueKnown.Rule rule : known.rules(m)) { if (rule.parameter() != 0 || rule.when() != ValueKnown.Test.NULL && rule.when() != ValueKnown.Test.THERE) continue; boolean isNull = rule.when() == ValueKnown.Test.NULL; if (rule.then() == ValueKnown.Result.FALSE) passed = (passed == null ? ValueFact.ANY : passed).there(isNull ? ValueFact.There.YES : ValueFact.There.NULL); if (argument != null && (isNull ? argument.isNull() : argument.isThere())) f = switch (rule.then()) { case TRUE -> ValueFact.TRUE; case FALSE -> ValueFact.FALSE; case NULL -> ValueFact.NOTHING; case THERE -> f.there(ValueFact.There.YES); default -> f; }; }
    ran(r, passed, f); if (Code.isPrimitive(m.getReturnType(), "boolean")) found.truth(r, !Boolean.FALSE.equals(f.truth()), !Boolean.TRUE.equals(f.truth()), new ValueState());
  }
}
