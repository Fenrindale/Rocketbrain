import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Collects what the walk through a method saw at each place, on all ways, and reports what was the same on every one of them. */
final class ValueFindings {
  enum Kind { CALL, USE, UNBOX, THROW, ARRAY, ARGUMENT, RESULT, ASSIGN, RETURN, REFER, HAND }
  private final Report r; private final ValueReach reach; private final boolean isAsserting; final ValueFixes fixes;
  /** isAsserting: false for the walk that only looks for dead code, and does not believe any "assert". */
  ValueFindings(Report r, boolean isAsserting) { this.r = r; this.isAsserting = isAsserting; reach = new ValueReach(r); fixes = new ValueFixes(r); }

  private static final Object MANY = new Object(); private final Set<ASTNode> reached = new HashSet<>(); private final Map<Expression, Object> values = new LinkedHashMap<>();
  private record Missing(ASTNode at, Expression what, Kind kind) {} private final Map<Missing, int[]> missing = new LinkedHashMap<>();
  private final Map<ASTNode, int[]> casts = new LinkedHashMap<>(), types = new LinkedHashMap<>(), indexes = new LinkedHashMap<>(), same = new LinkedHashMap<>(), left = new LinkedHashMap<>(), optionals = new LinkedHashMap<>(), frozen = new LinkedHashMap<>(), used = new LinkedHashMap<>(), sizes = new LinkedHashMap<>(), empty = new LinkedHashMap<>(), failing = new LinkedHashMap<>(), beyond = new LinkedHashMap<>(), pointless = new LinkedHashMap<>(), needless = new LinkedHashMap<>(), choices = new LinkedHashMap<>(); private final Map<ASTNode, Map<Expression, int[]>> labels = new LinkedHashMap<>();
  private static void count(Map<ASTNode, int[]> in, ASTNode at, int which) { in.computeIfAbsent(at, k -> new int[4])[which]++; }

  // ---- what the walk tells
  void reached(ASTNode n, ValueState s) { if (s.isOver()) return; if (s.cast == null) reached.add(n); else if (!reached.contains(n)) behind.computeIfAbsent(n, k -> new HashSet<>()).add(s.cast); }
  /** Code that was only reached with a null that came through a cast. */
  private final Map<ASTNode, Set<ASTNode>> behind = new HashMap<>();
  private boolean fails(ASTNode cast) { int[] seen = casts.get(cast instanceof Type ? cast.getParent() : cast); return seen != null && seen[1] == 0; }
  private void value(Expression e, Object only) { values.merge(e, only == null ? MANY : only, (a, b) -> a.equals(b) ? a : MANY); }
  void truth(Expression e, boolean yes, boolean no, ValueState s) { if (s.isOver()) return; if (yes) value(e, 1L); if (no) value(e, 0L); if (s.cast != null) through.put(e, s.cast); }
  void value(Expression e, ValueFact f, ValueState s) { if (e instanceof MethodReference || s.isOver()) return; value(e, f.only()); if (s.cast != null) through.put(e, s.cast); }
  /** null: 0 surely, 1 perhaps; 2: it is there; 3: null, but only because a test left that open. */
  void there(ASTNode at, Expression what, Kind kind, ValueFact.There there, ValueState s) { if (s.isOver()) return; missing.computeIfAbsent(new Missing(at, what, kind), k -> new int[4])[there.compareTo(ValueFact.There.NULL) >= 0 ? s.isShaky ? 3 : 0 : there == ValueFact.There.MAYBE ? 1 : 2]++; if (s.cast != null) through.put(at, s.cast); }
  /** Places that nobody passes, because a null went on to something else before. The code behind them is not dead. */
  private final Map<ASTNode, Boolean> given = new HashMap<>();
  void given(ASTNode at, boolean is) { given.merge(at, is, Boolean::logicalAnd); }
  boolean isGiven(ASTNode in) { return given.entrySet().stream().anyMatch(e -> e.getValue() && Common.isIn(e.getKey(), in)); }
  /** A method that says that it may give nothing gives something back. */
  void given(Annotation maybe, boolean isThere) { count(needless, maybe, isThere ? 0 : 1); }
  private final Map<ASTNode, ASTNode> through = new HashMap<>();
  /** Something goes through a container, or takes something out of it. */
  void through(Expression container, ValueRange size) { count(empty, container, size != null && size.equals(ValueRange.NO) ? 0 : 1); }
  void negative(Expression size, boolean is) { count(sizes, size, is ? 0 : 1); }
  void index(ArrayAccess a, boolean isOut) { count(indexes, a, isOut ? 0 : 1); }
  void same(Assignment a, boolean is) { count(same, a, is ? 0 : 1); }
  /** What the left side of "x &= y" was before. */
  void left(Assignment a, Boolean was) { count(left, a, was == null ? 2 : was ? 1 : 0); }
  private record Late(CastExpression at, int how, ASTNode first) {} private final List<Late> late = new ArrayList<>();
  void cast(CastExpression c, Boolean is, ValueFact f, ValueState s) { int how = !Boolean.FALSE.equals(is) ? 1 : s.isShaky ? 2 : 0; if (s.isOver()) late.add(new Late(c, how, s.cast)); else count(casts, c, how); if (Boolean.FALSE.equals(is)) real.computeIfAbsent(c, k -> new HashMap<>()).put(f.is.size() == 1 ? f.is.get(0).getKey() : "", f.is.size() == 1 ? f.is.get(0) : null); }
  /** The classes that a value really has where its cast fails. The fix takes the one that is left. */
  private final Map<ASTNode, Map<String, ITypeBinding>> real = new HashMap<>();
  private ITypeBinding real(ASTNode cast) { Map<String, ITypeBinding> all = real.getOrDefault(cast, Map.of()); return all.size() == 1 ? all.values().iterator().next() : null; }
  void type(Expression e, Boolean is, ValueFact f) { count(types, e, f.isNull() ? 3 : Boolean.TRUE.equals(is) ? f.isThere() ? 0 : 1 : 2); }
  /** 0: nobody knows, 1: it has a value, 2: it has none, 3: a way that a test only left open. */
  void optional(ASTNode at, ValueRange size, ValueState s) { count(optionals, at, s.isShaky ? 3 : size == null ? 0 : size.low() == 1 ? 1 : size.equals(ValueRange.NO) ? 2 : 0); }
  void frozen(ASTNode at) { count(frozen, at, 0); }
  void used(Expression stream, boolean isOver) { count(used, stream, isOver ? 0 : 1); }
  void fails(ASTNode at, boolean always) { count(failing, at, always ? 0 : 1); }
  /** 0: a call gets the same thing twice, 1 and 2: it gives its first or second argument back, 3: neither. */
  void pointless(ASTNode at, int which) { count(pointless, at, which); }
  /** The numbers of a call fit its object, or they don't. */
  void beyond(ASTNode at, boolean is) { count(beyond, at, is ? 0 : 1); }
  // The labels of a switch: 0 when one fits, 1 when it does not; of the switch: 0 when it is reached, 1 when something without a label is taken.
  void choice(ASTNode s) { count(choices, s, 0); }
  void other(ASTNode s) { count(choices, s, 1); }
  void label(ASTNode s, Expression e, boolean fits) { labels.computeIfAbsent(s, k -> new LinkedHashMap<>()).computeIfAbsent(e, k -> new int[2])[fits ? 0 : 1]++; }

  /** "Collections.emptyList().iterator()" says in words that there is nothing, and so does "List.of().stream()". */
  private static boolean isNamed(Expression e) { if (Code.method(Code.bare(e)) instanceof IMethodBinding m && Code.is(m.getDeclaringClass(), "java.util.List") && Modifier.isStatic(m.getModifiers()) || Code.calls(Code.bare(e), "java.util.Arrays", "asList")) return Code.above(Code.bare(e)) instanceof MethodInvocation up && Code.bare(up.getExpression()) == Code.bare(e) && up.getName().getIdentifier().matches("forEach|stream"); return Code.bare(e) instanceof MethodInvocation c && c.getName().getIdentifier().startsWith("empty") && c.getParent() instanceof MethodInvocation up && up.getName().getIdentifier().equals("iterator"); }

  // ---- the end of a method
  void forget() { for (Map<?, ?> m : List.of(values, missing, casts, types, indexes, same, left, optionals, frozen, used, sizes, empty, failing, beyond, pointless, needless, choices, labels, behind, through, given)) m.clear(); reached.clear(); late.clear(); }
  void done(ASTNode code) {
    for (Late one : late) if (fails(one.first)) count(casts, one.at, one.how);
    // The code of simple methods that are called here was looked at too, but it belongs to them.
    for (Map<? extends ASTNode, ?> m : List.of(values, casts, types, indexes, same, left, optionals, used, sizes, empty, failing, beyond, choices, labels)) m.keySet().removeIf(n -> !Common.isIn(n, code)); missing.keySet().removeIf(m -> !Common.isIn(m.at, code)); needless.keySet().removeIf(a -> !Common.isIn(a, code.getParent()));
    values.keySet().removeIf(e -> isChain(e) && isGiven(e)); labels.keySet().removeIf(s -> isGiven(s instanceof SwitchStatement x ? x.getExpression() : ((SwitchExpression) s).getExpression()));
    behind.forEach((n, all) -> { if (all.stream().anyMatch(c -> !fails(c))) reached.add(n); });
    if (!isAsserting) { if (hasAssert(code)) reach.report(code, reached, this::isGiven); forget(); return; }
    types.forEach((e, seen) -> { if (seen[2] == 0 && (seen[1] > 0 || seen[0] > 0 && seen[3] > 0) && !isBound(e)) { Expression left = e instanceof InstanceofExpression i ? i.getLeftOperand() : ((PatternInstanceofExpression) e).getLeftOperand(); values.remove(e); Report.Problem p = r.add("DataFlowIssue", e, "Only null fails this test: '" + r.text(left) + "' always has the type"); boolean isNot = Common.isNot(Code.above(e)); p.fix("Replace with a null check", isNot ? Code.above(e) : e, r.text(left) + (isNot ? " == null" : " != null")); } });
    values.keySet().removeIf(e -> through.containsKey(e) && fails(through.get(e)));
    // Where a use of the null is reported, the value needs no word of its own.
    missing.forEach((m, seen) -> { if (seen[1] + seen[2] == 0 && m.kind != Kind.UNBOX && m.kind.ordinal() < Kind.ARGUMENT.ordinal()) values.remove(Code.bare(m.what)); });
    if (r.on("ExpressionComparedToItself")) itself(code); values.forEach((e, only) -> { if (only != MANY) constant(e, only); });
    Map<Missing, Boolean> gone = new LinkedHashMap<>(); missing.forEach((m, seen) -> { boolean isBehind = through.containsKey(m.at) && fails(through.get(m.at)); if (seen[0] + seen[1] > 0 || seen[3] > 0 && seen[2] == 0 && !(isBehind && r.text(ValueFlow.uncast(m.what)).equals(r.text(ValueFlow.uncast((Expression) through.get(m.at)))))) gone.put(m, seen[1] + seen[2] == 0 && !isBehind); }); whole(gone).forEach(this::missing);
    casts.forEach((c, seen) -> { if (seen[0] > 0 || seen[2] > 0 && seen[1] == 0) fixes.cast(r.add("DataFlowIssue", ((CastExpression) c).getType(), "'" + r.text(((CastExpression) c).getExpression()) + "' " + (seen[1] == 0 ? "is" : "can be") + " no " + r.text(((CastExpression) c).getType()) + " here: the cast fails"), (CastExpression) c, real(c), seen[1] == 0); });
    indexes.forEach((a, seen) -> { if (seen[1] == 0) r.add("DataFlowIssue", ((ArrayAccess) a).getIndex(), "The array has no element with this index"); });
    sizes.forEach((a, seen) -> { if (seen[1] == 0) r.add("DataFlowIssue", a, "An array cannot have a negative length"); });
    left.forEach((n, seen) -> { if (seen[2] == 0 && seen[0] * seen[1] == 0) { same.remove(n); left((Assignment) n, seen[1] > 0); } });
    same.forEach((n, seen) -> { if (seen[1] == 0 && !(n.getParent() instanceof ForStatement f && f.initializers().contains(n)) && isRead((Assignment) n, code)) same((Assignment) n); });
    optionals.forEach((at, seen) -> { if (at instanceof MethodInvocation c && seen[2] > 0 && seen[0] + seen[1] + seen[3] == 0) r.add("DataFlowIssue", c.getName(), "This call always fails: the Optional is empty here"); else if ((seen[0] + seen[2] > 0 || seen[1] == 0) && at instanceof MethodInvocation c && c.getName().getIdentifier().startsWith("get") && !isAsked(c)) r.add("OptionalGetWithoutIsPresent", c.getName(), "Nothing says that the Optional has a value here"); });
    empty.forEach((e, seen) -> { if (seen[1] == 0 && !(Code.variable((Expression) e) instanceof IVariableBinding v && v.isField() && Modifier.isFinal(v.getModifiers()) && !Code.is(v.getDeclaringClass(), "java.util.Collections")) && !isNamed((Expression) e)) fixes.empty(r.add("RedundantOperationOnEmptyContainer", Code.bare((Expression) e), "This is always empty here, so there is nothing to do"), (Expression) e); });
    if (!r.on("DataFlowIssue.!REPORT_NULLABLE_METHODS_RETURNING_NOT_NULL")) needless.forEach((a, seen) -> { if (seen[1] == 0) { Annotation maybe = (Annotation) a; fixes.change(r.add("DataFlowIssue", maybe.getTypeName(), "This method always gives something back, so '@" + ValueMarks.name(maybe) + "' is not needed"), maybe); } });
    labels.forEach(this::choices);
    failing.forEach((at, seen) -> { if (seen[1] == 0 && !(at instanceof MethodInvocation c && isMeant(c))) { ASTNode name = at instanceof MethodInvocation c ? c.getName() : at instanceof ClassInstanceCreation c ? c.getType() : at; r.add("DataFlowIssue", name, "This call always fails: the method does not accept such values"); } });
    beyond.forEach((at, seen) -> { if (seen[1] == 0) r.add("DataFlowIssue", at instanceof MethodInvocation c ? c.getName() : at instanceof ClassInstanceCreation c ? c.getType() instanceof ParameterizedType t ? t.getType() : c.getType() : at, "This call always fails: it cannot work with these values"); });
    pointless.forEach((at, seen) -> { if (!(at instanceof MethodInvocation c) || seen[3] > 0 || seen[1] > 0 && seen[2] > 0) return; int i = seen[1] > 0 ? 1 : seen[2] > 0 ? 2 : 0; Report.Problem p = r.add("DataFlowIssue", c.getName(), i == 0 ? "Both arguments are the same: the call has nothing to do" : "This always gives its " + (i == 1 ? "first" : "second") + " argument back"); if (!c.getName().getIdentifier().equals("replace")) { Expression gives = (Expression) c.arguments().get(i == 2 ? 1 : 0); p.fix("Replace with '" + (gives instanceof MethodInvocation m && !m.arguments().isEmpty() ? r.text(m.getStartPosition(), Code.end(m.getName())) + "(...)" : r.text(gives)) + "'", c, r.text(gives)); } });
    used.forEach((at, seen) -> { if (seen[0] > 0) r.add("DataFlowIssue", at, seen[1] == 0 ? "This stream was used before: it gives its elements only once" : "This stream may have been used before: it gives its elements only once"); });
    frozen.forEach((at, seen) -> { if (at instanceof MethodInvocation c) fixes.wrap(r.add("DataFlowIssue", c.getName(), "The collection cannot be changed"), c); });
    if (!hasAssert(code)) reach.report(code, reached, this::isGiven); forget();
  }

  static boolean hasAssert(ASTNode code) { boolean[] found = { false }; code.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { return !found[0]; } @Override public boolean visit(AssertStatement n) { return !(found[0] = true); } }); return found[0]; }

  /** An element of an array counts as long as somebody still reads it; one that nobody ever reads counts when it was written before, and not with the array itself. */
  private boolean isRead(Assignment a, ASTNode code) {
    if (!(Code.bare(a.getLeftHandSide()) instanceof ArrayAccess to)) return true; int[] seen = new int[3]; String text = r.text(to); IVariableBinding array = Code.variable(to.getArray()); boolean isOpen = to.getIndex().resolveConstantExpressionValue() == null; code.accept(new ASTVisitor() { @Override public boolean visit(ArrayAccess n) {
      if (n == to || !r.text(n).equals(text) && !(isOpen && array != null && array.isEqualTo(Code.variable(n.getArray())) && n.getIndex().resolveConstantExpressionValue() != null)) return true; boolean isBehind = n.getStartPosition() > to.getStartPosition(); for (ASTNode up = a.getParent(); up != null && up != code; up = up.getParent()) if (Code.isLoop(up) && Common.isIn(n, up)) isBehind = true;
      if (Code.above(n) instanceof Assignment x && Code.bare(x.getLeftHandSide()) == n && x.getOperator() == Assignment.Operator.ASSIGN) { if (n.getStartPosition() < to.getStartPosition()) seen[2]++; } else seen[isBehind ? 1 : 0]++; return true;
    } }); if (seen[0] + seen[1] > 0) return seen[1] > 0;
    return seen[2] > 0 || !(array != null && ((CompilationUnit) to.getRoot()).findDeclaringNode(array.getVariableDeclaration()) instanceof VariableDeclaration d && (Code.bare(d.getInitializer()) instanceof ArrayInitializer || Code.bare(d.getInitializer()) instanceof ArrayCreation c && c.getInitializer() != null));
  }

  /** "check(false)": who writes the value itself wants the call to fail. */
  private static boolean isMeant(MethodInvocation c) { return (Code.method(c) == null || ValueContracts.rules(Code.method(c)).isEmpty()) && !c.arguments().isEmpty() && c.arguments().stream().allMatch(a -> a instanceof BooleanLiteral || a instanceof StringLiteral || a instanceof NumberLiteral); }
  private static boolean isChain(ASTNode n) { return n instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR); }
  private static boolean isStep(Expression e) { return e instanceof PostfixExpression || e instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); }
  private static Expression asked(Expression e) { e = Code.bare(e); return Common.isNot(e) ? asked(((PrefixExpression) e).getOperand()) : e; }
  /** The constant itself: comparing with it has an inspection of its own. */
  private static boolean isNaN(Expression e) { return Code.variable(Code.bare(e)) instanceof IVariableBinding v && v.getName().equals("NaN") && Code.is(v.getDeclaringClass(), "java.lang.Double", "java.lang.Float"); }
  /** "abc".indexOf('a'): whoever asks a constant knows what comes out. */
  private static boolean isPlain(MethodInvocation c) { return (c.resolveMethodBinding() == null || Modifier.isStatic(c.resolveMethodBinding().getModifiers()) ? c.getName().getIdentifier().equals("compare") : c.getExpression() != null && isKnown(c.getExpression())) && c.arguments().stream().allMatch(a -> isKnown((Expression) a)); }
  private static boolean isKnown(Expression e) { return e.resolveConstantExpressionValue() != null || Code.variable(Code.bare(e)) instanceof IVariableBinding v && v.isEnumConstant(); }
  private void constant(Expression e, Object only) {
    if (asked(e) instanceof InfixExpression i && (isNaN(i.getLeftOperand()) || isNaN(i.getRightOperand()))) return;
    if (e instanceof MethodReference m) { IMethodBinding by = Code.type(e) == null ? null : Code.type(e).getFunctionalInterfaceMethod(); if (only instanceof Long n) { Report.Problem p = r.add("ConstantValue", e, "This always gives " + (n != 0)); if (by != null) p.fix("Replace with lambda returning '" + (n != 0) + "'", e, lambda(m, by.getParameterTypes().length) + " -> " + (n != 0)); } return; }
    // A fraction that is cut off leaves nothing.
    if (e instanceof CastExpression c && Long.valueOf(0).equals(only) && Code.isWhole(Code.type(c)) && Code.isFloating(Code.type(c.getExpression()))) { Report.Problem p = r.add("ConstantValue", e, "'" + r.text(e) + "' always gives 0 here"); if (fixes.functions.isCalm(c.getExpression())) p.fix("Replace with constant value", e, "0"); return; }
    ASTNode up = Code.above(e); if (up instanceof InfixExpression i && e instanceof InfixExpression own && own.getParent() == i && isChain(i) && i.getOperator() == own.getOperator() || up instanceof ExpressionStatement || up instanceof YieldStatement y && y.isImplicit() && up.getParent() instanceof SwitchStatement || e instanceof MethodInvocation c && c.getName().getIdentifier().equals("add") && !isCondition(e) || e instanceof ParenthesizedExpression || e instanceof Assignment || e instanceof CastExpression || e instanceof ConditionalExpression || e instanceof SwitchExpression w && w.statements().stream().anyMatch(s -> s instanceof ThrowStatement) || isStep(e) || Common.isNot(up) || (up instanceof FieldAccess || up instanceof QualifiedName) && Code.variable((Expression) up) != null && Code.variable((Expression) up).getConstantValue() != null || e instanceof InfixExpression twice && !isChain(twice) && isTwice(twice)) return; ITypeBinding type = Code.type(e);
    if (Code.isPrimitive(type, "boolean") || Code.is(type, "java.lang.Boolean")) { if (only instanceof Long n && !isCompared(e, up) && !(e instanceof MethodInvocation c && up instanceof MethodInvocation && Code.method(c) != null && !fixes.functions.isPure(c, Code.method(c), c.arguments()))) truth(e, n != 0); return; }
    if (e instanceof MethodInvocation c && fixes.functions.isHandedBack(c)) return;
    if (only.equals("null") && type != null && !type.isNullType()) { if ((isRead(e) || e instanceof SwitchExpression) && !isCompared(e, up) && !(e instanceof MethodInvocation && up instanceof MethodInvocation) && (!isQuiet(e) || missing.containsKey(new Missing(e, e, Kind.ASSIGN)) || missing.containsKey(new Missing(e, e, Kind.RETURN)))) nothing(e); return; }
    if (only.equals(0L) && Code.isWhole(type) && e.resolveConstantExpressionValue() == null && !isCompared(e, up) && (e instanceof MethodInvocation c && !isPlain(c) || e instanceof InfixExpression)) { Report.Problem p = r.add("ConstantValue", e, "'" + r.text(e) + "' always gives 0 here"); if (fixes.functions.isCalm(e)) p.fix("Replace with constant value", e, "0"); }
  }
  private static String lambda(MethodReference e, int count) { return count == 1 ? Code.is(Code.method(e) == null ? null : Code.method(e).getDeclaringClass(), "java.util.Objects") ? "obj" : "o" : count == 0 ? "()" : "(" + String.join(", ", List.of("x", "y", "z").subList(0, Math.min(3, count))) + ")"; }
  private static boolean isRead(Expression e) { return e instanceof Name || e instanceof FieldAccess || e instanceof SuperFieldAccess || e instanceof ArrayAccess || e instanceof MethodInvocation; }
  /** A comparison with null or 0 is reported as a whole. */
  private static boolean isCompared(Expression e, ASTNode up) {
    if (!(up instanceof InfixExpression i) || i.getOperator() != InfixExpression.Operator.EQUALS && i.getOperator() != InfixExpression.Operator.NOT_EQUALS) return false; Expression other = Code.bare(Code.bare(i.getLeftOperand()) == e ? i.getRightOperand() : i.getLeftOperand()); return other instanceof NullLiteral || other instanceof NumberLiteral && Code.isWholeValue(other, 0);
  }
  /** Both sides of a comparison are the same. When it is surely true, the other inspection says enough. */
  private void itself(ASTNode code) {
    code.accept(new ASTVisitor() { @Override public boolean visit(InfixExpression i) {
      switch (i.getOperator().toString()) { case "==", "!=", "<", ">", "<=", ">=": break; default: return true; } Expression a = i.getLeftOperand(), b = i.getRightOperand();
      if (!i.hasExtendedOperands() && (!Long.valueOf(1).equals(values.get(i)) || isTwice(i)) && ValueSame.same(a, b) && a.resolveConstantExpressionValue() == null && !isMoving(a) && !(r.on("ExpressionComparedToItself.ignoreSideEffectConditions") && !fixes.functions.isCalm(i))) { int at = Code.end(a) + r.text(Code.end(a), b.getStartPosition()).indexOf(i.getOperator().toString()); r.add("ExpressionComparedToItself", at, at + i.getOperator().toString().length(), "Both sides of this comparison are the same"); }
      return true;
    } });
  }
  /** Whether a call in it changes something, so that the next one gives another answer. */
  private static boolean isMoving(Expression e) {
    boolean[] moves = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) {
      IMethodBinding m = n.resolveMethodBinding(); if (m == null) return !moves[0]; String name = m.getName(), in = Code.name(m.getDeclaringClass());
      moves[0] |= StatementCalls.isChange(m) && !name.matches("compute(IfAbsent|IfPresent)?|merge") || in.matches("java\\.lang\\.(Abstract)?String(Builder|Buffer)") && name.matches("insert|delete|deleteCharAt|replace|reverse") || name.equals("get") && in.matches("java\\.util\\.concurrent\\.atomic\\.Atomic(Integer|Long|Reference)"); return !moves[0];
    } }); return moves[0];
  }
  /** The same call on both sides, which is only the same answer when nobody else can give another one. */
  private static boolean isTwice(InfixExpression i) { return !i.hasExtendedOperands() && Code.bare(i.getLeftOperand()) instanceof MethodInvocation c && Code.bare(i.getRightOperand()) instanceof MethodInvocation && !(c.arguments().isEmpty() && c.getName().getIdentifier().matches("length|size|isEmpty|(int|long|short|byte|char|boolean)Value") && Code.method(c) != null && Code.name(Code.method(c).getDeclaringClass()).startsWith("java.")) && ValueSame.same(i.getLeftOperand(), i.getRightOperand()); }
  private boolean isKept(Expression e) { return (e instanceof Name || e instanceof FieldAccess) && r.on("ConstantValue.!REPORT_CONSTANT_REFERENCE_VALUES"); }
  private void nothing(Expression e) { if (!isKept(e)) fixes.nothing(r.add("ConstantValue", e, "'" + r.text(e) + "' is always null here"), e); }

  private void truth(Expression e, boolean value) {
    ASTNode up = Code.above(e); if (e instanceof BooleanLiteral || !isCondition(e) && isKept(e)) return;
    Expression core = e; while (Common.isNot(core)) core = Code.bare(((PrefixExpression) core).getOperand()); if (core instanceof BooleanLiteral || isFlag(e) || !isCondition(core) && Code.variable(core) != null && Code.variable(core).isField() && Code.variable(core).getConstantValue() != null || Code.variable(core) != null && Code.is(Code.variable(core).getDeclaringClass(), "java.lang.Boolean") || (!isCondition(core) || core != e) && isQuiet(core) || core instanceof InfixExpression i && Common.parts(i).stream().anyMatch(p -> isFixed(i, Code.bare(p))) || core instanceof MethodInvocation m && m.getName().getIdentifier().equals("equals") && m.arguments().size() == 1 && m.getExpression() != null && ValueSame.same(m.getExpression(), (Expression) m.arguments().get(0))) return; if (r.on("ConstantValue.DONT_REPORT_TRUE_ASSERT_STATEMENTS") && isSure(e, value)) return;
    String text = "'" + r.text(e) + "' is always " + value; Report.Problem p = r.add("ConstantValue", e, text + (isLater(e) ? " when it is asked" : " here")); if (!(isChain(up) && (((InfixExpression) up).getOperator() == InfixExpression.Operator.CONDITIONAL_OR) == value)) fixes.simplify(p, e, value); fixes.compared(p, e);
  }
  /** An operand that is written down as true or false, or a comparison with something that is: the other operand is what counts. */
  private static boolean isFixed(InfixExpression i, Expression e) { return e instanceof BooleanLiteral || (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS) && Code.isPrimitive(Code.type(e), "boolean") && e.resolveConstantExpressionValue() != null; }
  /** "if (true)" and "while (false)" need no look at any value. */
  void literal(Expression e, boolean isLoop) { if (Code.bare(e) instanceof BooleanLiteral b && !(isLoop && b.booleanValue())) fixes.simplify(r.add("ConstantValue", b, "The condition is always " + b.booleanValue()), b, b.booleanValue()); }
  /** Whether a true or false decides something here, instead of being kept or passed on. */
  private static boolean isCondition(Expression e) {
    if (!(e instanceof MethodInvocation) && !(e instanceof Name) && !(e instanceof FieldAccess)) return true; ASTNode up = Code.above(e), at = e; while (Common.isNot(up)) { at = up; up = Code.above(up); } if (up instanceof Statement) return !(up instanceof ReturnStatement) && !(up instanceof YieldStatement);
    if (up instanceof InfixExpression i) return switch (i.getOperator().toString()) { case "&&", "||", "&", "|" -> true; default -> false; }; return up instanceof ConditionalExpression c && Common.isIn(at, c.getExpression());
  }
  /** Variables that are only names for a constant. */
  private static boolean isQuiet(Expression e) {
    IVariableBinding v = e instanceof Name || e instanceof FieldAccess ? Code.variable(e) : null; if (v == null) return false; ASTNode own = ((CompilationUnit) e.getRoot()).findDeclaringNode(v.getVariableDeclaration()); if (!(own instanceof VariableDeclaration d) || d.getInitializer() == null) return v.isField() && Modifier.isStatic(v.getModifiers()) && v.getConstantValue() != null;
    if (v.isField()) return Modifier.isStatic(v.getModifiers()) && Code.bare(d.getInitializer()) instanceof NullLiteral; return (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal()) && d.getInitializer().resolveConstantExpressionValue() != null;
  }
  /** An operand behind another one is not always asked. */
  private static boolean isLater(Expression e) { for (ASTNode at = e, up = e.getParent(); up != null && !(up instanceof BodyDeclaration); at = up, up = up.getParent()) if (up instanceof InfixExpression i && i.getLeftOperand() != at) return true; return false; }
  /** "if (DEBUG)", "if (LEVEL > 2)", "if ((FLAGS & ONE) != 0)": switches for the build, which nobody wants to hear about. */
  static boolean isFlag(Expression e) {
    ASTNode at = e; while (at != null && !(at instanceof Statement) && !(at instanceof VariableDeclaration) && !(at instanceof BodyDeclaration)) at = at.getParent(); Expression whole = at instanceof IfStatement i ? i.getExpression() : at instanceof VariableDeclaration v ? v.getInitializer() : null; if (whole == null || !Common.isIn(e, whole)) return false; boolean[] found = { false };
    whole.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return !found[0]; }
      @Override public boolean visit(SimpleName n) { ASTNode own = n.getParent() instanceof QualifiedName q && q.getName() == n ? q : n; if (own.getParent() instanceof MethodInvocation m && m.getName() == n) return false; if (isSwitch((Expression) own, "boolean")) found[0] = true; return false; }
      @Override public boolean visit(InfixExpression i) {
        if (i.hasExtendedOperands()) return true; switch (i.getOperator().toString()) { case "==", "!=", "<", "<=", ">", ">=": break; default: return true; } Expression a = Code.bare(i.getLeftOperand()), b = Code.bare(i.getRightOperand()), with = isLiteral(b) ? a : isLiteral(a) ? b : null; if (with == null) return true;
        if (isSwitch(with, "int", "long") || with instanceof InfixExpression in && in.getOperator() == InfixExpression.Operator.AND && (isSwitch(Code.bare(in.getLeftOperand()), "int", "long") || isSwitch(Code.bare(in.getRightOperand()), "int", "long"))) found[0] = true; return true;
      }
    });
    return found[0];
  }
  private static boolean isLiteral(Expression e) { return e instanceof NumberLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral || e instanceof StringLiteral || e instanceof CharacterLiteral || e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.MINUS && p.getOperand() instanceof NumberLiteral; }
  private static boolean isSwitch(Expression e, String... types) { IVariableBinding v = e instanceof Name ? Code.variable(e) : null; if (v == null || !v.isField() || !Modifier.isStatic(v.getModifiers()) || !Modifier.isFinal(v.getModifiers())) return false; for (String t : types) if (Code.isPrimitive(v.getType(), t)) return true; return false; }
  /** A condition that is there to be true: in "assert", or before a throw. */
  private static boolean isSure(Expression e, boolean value) {
    ASTNode at = Code.outmost(e), up = at.getParent(); while (Common.isNot(up) || isChain(up)) { if (Common.isNot(up)) value = !value; else { List<Expression> all = Common.parts((InfixExpression) up); if ((((InfixExpression) up).getOperator() == InfixExpression.Operator.CONDITIONAL_OR) == value && all.get(all.size() - 1) != at) break; } at = Code.outmost(up); up = at.getParent(); }
    return up instanceof AssertStatement a && a.getExpression() == at ? value : up instanceof IfStatement i && i.getExpression() == at && Code.only(i.getThenStatement()) instanceof ThrowStatement && !value;
  }

  // ---- switch
  private void choices(ASTNode s, Map<Expression, int[]> all) {
    List<Expression> good = all.entrySet().stream().filter(e -> e.getValue()[0] > 0).map(Map.Entry::getKey).toList(); if (good.size() == 1 && choices.get(s)[1] == 0) { fixes.only(r.add("DataFlowIssue", good.get(0), "Only '" + r.text(good.get(0)) + "' can be taken here"), good.get(0)); return; }
    all.forEach((e, seen) -> { if (seen[0] == 0) fixes.unlabel(r.add("DataFlowIssue", e, "'" + r.text(e) + "' cannot be taken here"), "Remove switch label", e); });
  }

  // ---- null
  /** Two branches of a choice that both may give nothing are one problem: the choice. */
  private static Map<Missing, Boolean> whole(Map<Missing, Boolean> all) {
    for (boolean goesOn = true; goesOn; ) { goesOn = false; for (Missing m : List.copyOf(all.keySet())) { ASTNode up = m.at.getParent(); while (up instanceof ParenthesizedExpression || up instanceof CastExpression) up = up.getParent(); if (m.at != m.what || !all.containsKey(m) || !(up instanceof ConditionalExpression c)) continue; Expression a = Code.bare(ValueFlow.uncast(c.getThenExpression())), b = Code.bare(ValueFlow.uncast(c.getElseExpression())); Boolean one = all.get(new Missing(a, a, m.kind)), two = all.get(new Missing(b, b, m.kind)); if (one == null || two == null) continue; all.remove(new Missing(a, a, m.kind)); all.remove(new Missing(b, b, m.kind)); all.put(new Missing(c, c, m.kind), one && two); goesOn = true; } } return all;
  }
  private void missing(Missing m, boolean always) {
    Expression what = Code.bare(m.what); if (m.kind == Kind.RESULT) { result(what, true); return; } if (always && m.kind == Kind.ARGUMENT && what instanceof ConditionalExpression) return; if (m.kind == Kind.ARGUMENT && what instanceof NullLiteral) { missing(what); return; }
    if (m.kind == Kind.REFER) { fixes.refer(r.add("DataFlowIssue", what, "'" + r.text(what) + "' can get null here"), (MethodReference) what); return; } if (what instanceof MethodReference f && m.kind == Kind.UNBOX) { fixes.refer(r.add("DataFlowIssue", what, "'" + r.text(what) + "' can get null, which is no primitive value"), f); return; } if (m.kind == Kind.HAND) { r.add("DataFlowIssue", what, "'" + r.text(what) + "' can give null, which is no primitive value"); return; }
    Report.Problem p = r.add("DataFlowIssue", m.at, "'" + r.text(what) + "' " + (always ? "is always" : "can be") + " null here" + (m.kind == Kind.ARGUMENT ? ", but the method needs a value" : m.kind == Kind.ASSIGN ? ", but the variable wants a value" : m.kind == Kind.RETURN ? ", but the method promises a value" : m.kind == Kind.UNBOX ? ", so it has no primitive value" : "")); fixes.handle(p, m.at, m.what, m.kind, always);
  }
  private void missing(Expression e) { if (!r.on("DataFlowIssue.!REPORT_NULLS_PASSED_TO_NOT_NULL_PARAMETER")) fixes.open(r.add("DataFlowIssue", e, "The method needs a value here, not null"), e); }

  /** The part of a result that can be null. */
  private void result(Expression e, boolean isWhole) { e = Code.bare(e); if (e instanceof CastExpression c) result(c.getExpression(), isWhole); else if (e instanceof ConditionalExpression c) { result(c.getThenExpression(), false); result(c.getElseExpression(), false); } else if (isWhole || e instanceof NullLiteral) r.add("DataFlowIssue", e, "Null is no good result here: it is used without a test"); }

  // ---- assignments and Optional
  /** "x &= y" where x is known. Several steps that begin with "boolean all = true" are a habit. */
  private void left(Assignment a, boolean was) {
    String sign = a.getOperator().toString(); sign = sign.substring(0, 1); boolean isIdle = was ? sign.equals("|") : sign.equals("&"); Expression to = Code.bare(a.getLeftHandSide()); if (!isIdle && !sign.equals("^") && to instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding v && ((CompilationUnit) a.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f && f.getInitializer() instanceof BooleanLiteral && ValueGraph.isFirst(a, v)) return;
    Report.Problem p = r.add("ConstantValue", to, "'" + r.text(to) + "' is always " + was + " before this"); if (isIdle) fixes.idle(p, a); else { Expression by = a.getRightHandSide(); p.fix("Simplify to normal assignment", Code.end(a.getLeftHandSide()), Code.end(a), " = " + (was && sign.equals("^") ? fixes.not(by) : r.text(by))); }
  }
  private void same(Assignment a) {
    boolean isPlain = a.getOperator() == Assignment.Operator.ASSIGN; Report.Problem p = r.add("DataFlowIssue", a.getLeftHandSide(), isPlain ? "'" + r.text(a.getLeftHandSide()) + "' already has this value" : "This leaves '" + r.text(a.getLeftHandSide()) + "' as it is"); if (a.getParent() instanceof ExpressionStatement s) { Expression from = Code.bare(a.getRightHandSide()); if (!isPlain) fixes.idle(p, a); else if (Code.isEffectFree(from)) fixes.gone(p, "Remove redundant assignment", s, ""); else if (from instanceof MethodInvocation) p.fix("Remove redundant assignment", s, r.text(from) + ";"); }
  }
  /** Whether a test also gives a name to the object, and somebody uses it. */
  private boolean isBound(ASTNode e) { if (!(e instanceof PatternInstanceofExpression p) || !(p.getPattern() instanceof TypePattern t)) return false; IVariableBinding v = t.getPatternVariable2().resolveBinding(); boolean[] found = { false }; Code.around(e, BodyDeclaration.class).accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= !n.isDeclaration() && v != null && v.isEqualTo(n.resolveBinding()); return false; } }); return found[0]; }
  /** Whether isPresent() is asked for the same call somewhere around: then nobody has to be told. */
  private boolean isAsked(MethodInvocation get) {
    if (!(Code.bare(get.getExpression()) instanceof MethodInvocation from)) return false; ASTNode in = get; while (in != null && !(in instanceof BodyDeclaration) && !(in instanceof LambdaExpression)) in = in.getParent(); if (in == null) return false; boolean[] found = { false };
    in.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { if ((n.getName().getIdentifier().equals("isPresent") || n.getName().getIdentifier().equals("isEmpty")) && n.arguments().isEmpty() && n.getExpression() != null && Code.same(Code.bare(n.getExpression()), from)) found[0] = true; return !found[0]; } }); return found[0];
  }
}
