import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** The methods of the JDK whose result follows from what is known about their object and their arguments. */
final class ValueResults {
  private final ValueFlow flow; private final ValueKnown known; private final ValueFindings found; private final ValueFunctions functions;
  ValueResults(ValueFlow flow, ValueKnown known, ValueFindings found, ValueFunctions functions) { this.flow = flow; this.known = known; this.found = found; this.functions = functions; }

  /** A collection that shows a part of another one, and can change it. */
  static boolean isView(IMethodBinding m) { return (Code.isA(m.getDeclaringClass(), "java.util.Collection") || Code.isA(m.getDeclaringClass(), "java.util.Map")) && m.getName().matches("keySet|values|entrySet|iterator|listIterator|subList|reversed|descending\\w+|(head|tail|sub)(Set|Map)|navigableKeySet"); }
  private static List<ValueWay> test(ValueState yes, ValueState no) { List<ValueWay> out = new ArrayList<>(); if (yes != null) out.add(new ValueWay(yes, new ValueItem(ValueFact.TRUE))); if (no != null) out.add(new ValueWay(no, new ValueItem(ValueFact.FALSE))); return out; }
  /** "max" and "min" whose result is always the same one of their arguments. */
  private void same(ASTNode at, List<?> arguments, List<ValueItem> given, IMethodBinding m, ValueState s) {
    Expression a = (Expression) arguments.get(0), b = (Expression) arguments.get(1); if (a.resolveConstantExpressionValue() != null && b.resolveConstantExpressionValue() != null) { found.pointless(at, ValueSame.same(a, b) ? 0 : 3); return; } if (s.fact(given.get(0)).range == null || s.fact(given.get(1)).range == null) return; int how = s.between(given.get(0), given.get(1)); boolean isMax = m.getName().equals("max");
    found.pointless(at, how == ValueState.SAME ? 0 : (how & (isMax ? ValueState.LESS : ValueState.MORE)) == 0 && isAs(a, m) ? 1 : (how & (isMax ? ValueState.MORE : ValueState.LESS)) == 0 && isAs(b, m) ? 2 : 3);
  }
  /** Something changes a collection that cannot be changed. That is said once, and from here on it is like any other; only of the empty one of Collections it is said each time. */
  ValueState changed(ASTNode at, IMethodBinding m, ValueItem on, ValueState s) {
    if (on == null || !s.fact(on).isFrozen || !m.getName().matches("add\\w*|remove\\w*|clear|put\\w*|set|sort|retainAll|replaceAll|compute\\w*|merge")) return s; found.frozen(at); return on.place() == null || s.fact(on).isOwn ? s : s.with(on.place(), s.fact(on).frozen(false));
  }
  /** A stream can be asked for something only once: after that it is "frozen", and the next call fails. */
  ValueState used(ASTNode at, IMethodBinding m, ValueItem on, ValueState s) {
    String name = m.getName(); if (on == null || !(at instanceof MethodInvocation c) || c.getExpression() == null || Modifier.isStatic(m.getModifiers()) || !Code.name(m.getDeclaringClass()).matches("java\\.util\\.stream\\.(Base|Int|Long|Double)?Stream") || name.matches("parallel|sequential|unordered|isParallel|gather") || on.place() != null && on.place().kind == ValuePlace.Kind.FIELD && Code.bare(c.getExpression()) instanceof MethodInvocation) return s;
    boolean isOver = s.fact(on).isFrozen; if (!name.equals("close")) { found.used(c.getExpression(), isOver); if (isOver) { flow.raise(s, "java.lang.IllegalStateException"); return null; } if (name.equals("onClose")) return s; } return s.frozen(on);
  }
  /** A first element or a last one can only come out of something that is not empty: null when the call fails. */
  ValueState filled(ASTNode at, IMethodBinding m, ValueItem on, ValueState s) {
    ITypeBinding in = m.getDeclaringClass(); if (on == null || m.getParameterTypes().length > 0 || !(Code.isA(in, "java.util.Queue") && m.getName().matches("element|getFirst|getLast") || Code.isA(in, "java.util.SortedSet") && m.getName().matches("first|last"))) return s;
    ValueItem size = flow.sizeOf(on, s); boolean isEmpty = ValueRange.NO.equals(s.fact(size).range), fails = Code.is(in, "java.util.Deque", "java.util.AbstractQueue"); if (fails) found.fails(at, isEmpty); return !isEmpty ? s.where(size, ZERO, ValueState.MORE) : fails ? null : s;
  }
  private static boolean isMissing(ValueFact f) { return f.isNull() || f.there == ValueFact.There.MAYBE; }
  private static boolean isAs(Expression e, IMethodBinding m) { ITypeBinding t = m.getParameterTypes()[0]; return t.isEqualTo(Code.type(e)) || Code.isPrimitive(t, "int"); }
  /** The methods whose result follows from what is known: null for all others. */
  List<ValueWay> of(ASTNode at, IMethodBinding m, Expression from, ValueItem on, List<?> arguments, ValueState s, List<ValueItem> given) {
    String name = m.getName(); ITypeBinding in = m.getDeclaringClass(); ValueItem zero = ZERO;
    if (given.size() == 2 && (name.equals("equals") && Code.is(in, "java.util.Objects") || name.matches("(deepE|e)quals") && Code.is(in, "java.util.Arrays")) && isOne(given.get(0), given.get(1), s)) return test(s, null); if (on != null && given.size() == 1 && name.equals("compareTo") && Code.is(in, "java.lang.Enum") && isOne(on, given.get(0), s)) return ValueFlow.just(s, ValueFact.of(ValueRange.NO));
    if (on != null && Code.is(in, "java.lang.Enum")) { ValueFact known = constant((CompilationUnit) at.getRoot(), name, s.fact(on), given.isEmpty() ? null : s.fact(given.get(0))); if (known != null) return ValueFlow.just(s, known); }
    if (on != null && Code.is(in, "java.lang.String") && given.size() == 1 && name.matches("startsWith|endsWith|contains") && (on.place() != null && on.place() == given.get(0).place() || isOne(on, given.get(0), s) || "".equals(s.fact(given.get(0)).constant))) return test(s, null);
    if (name.equals("isNaN") && (on != null ? s.fact(on) : s.fact(given.get(0))) instanceof ValueFact f && f.isReal && f.isThere()) { if (!f.canBeNaN) return test(null, s); if (f.from > f.to) return test(s, null); }
    if (Code.is(in, "java.util.Objects")) {
      if (name.equals("equals") && given.size() == 2) {
        ValueState both = s.where(given.get(0), ValueFlow.NULL, ValueState.SAME); if (both != null) both = both.where(given.get(1), ValueFlow.NULL, ValueState.SAME); if (both != null && s.fact(given.get(0)).there == ValueFact.There.OPEN) both = both.shaky(); List<ValueWay> all = new ArrayList<>(); if (both != null) all.add(new ValueWay(both, new ValueItem(ValueFact.TRUE)));
        for (int one = 0; one < 2; one++) { ValueState left = s.where(given.get(one), ValueFlow.NULL, ValueState.SAME); if (left != null) left = left.where(given.get(1 - one), ValueFlow.NULL, ValueState.OTHER); if (left != null && s.fact(given.get(one)).there == ValueFact.There.OPEN) left = left.shaky(); if (left != null) all.add(new ValueWay(left, new ValueItem(ValueFact.FALSE))); }
        ValueState two = s.where(given.get(0), ValueFlow.NULL, ValueState.OTHER); if (two != null) two = two.where(given.get(1), ValueFlow.NULL, ValueState.OTHER); if (two != null) all.addAll(same(given.get(0), given.get(1), (Expression) arguments.get(0), (Expression) arguments.get(1), two)); return all.stream().allMatch(o -> o.val().fact() == ValueFact.TRUE) ? null : all;
      }
      if (name.equals("requireNonNull") && !given.isEmpty()) { ValueItem v = given.get(0); ValueFact f = s.fact(v); found.fails(at, f.isNull()); if (f.isNull()) { flow.raise(s, ValueFlow.NONE); return List.of(); } ValueState n = s.learn(v, ValueFact.SOME); if (n != null && given.size() > 1 && !Code.isString((Expression) arguments.get(1))) n = n.called(); return n == null ? List.of() : List.of(new ValueWay(n, v.place() == null ? new ValueItem(f.there(ValueFact.There.YES)) : new ValueItem(v.place(), n.fact(v)))); }
    }
    if (ValueLibrary.isSelf(m) && on != null) return List.of(new ValueWay(flow.left(at, m, arguments, on, given, s), on.place() != null ? new ValueItem(on.place(), null) : new ValueItem(s.fact(on))));
    if (name.matches("max|min") && Code.is(in, "java.lang.Math", "java.lang.Integer", "java.lang.Long")) same(at, arguments, given, m, s);
    if (name.equals("arraycopy") && given.size() == 5) { boolean isIn = isPart(given.get(0), given.get(1), given.get(4), s) && isPart(given.get(2), given.get(3), given.get(4), s); found.beyond(at, !isIn); if (!isIn) return List.of(); }
    if (at instanceof ClassInstanceCreation && given.size() == 1 && m.getParameterTypes().length == 1 && Code.isPrimitive(m.getParameterTypes()[0], "int") && Code.name(in).startsWith("java.util.") && (Code.isA(in, "java.util.Collection") || Code.isA(in, "java.util.Map"))) { boolean isBelow = s.fact(given.get(0)).range.high() < 0; found.beyond(at, isBelow); if (isBelow) return List.of(); }
    if (Code.is(in, "java.lang.String") && name.equals("replace") && given.size() == 2) { Object old = s.fact(given.get(0)).only(); found.pointless(at, old != null && old.equals(s.fact(given.get(1)).only()) ? 0 : 3); }
    if (Code.is(in, "java.util.Objects") && name.equals("requireNonNullElse")) found.pointless(at, given.get(0).place() != null && s.between(given.get(0), given.get(1)) == ValueState.SAME ? 0 : s.fact(given.get(0)).isNull() && (s.fact(given.get(1)).isThere() || s.fact(given.get(1)).isNull()) ? 2 : s.fact(given.get(0)).isThere() && (((Expression) arguments.get(0)).resolveConstantExpressionValue() == null || ((Expression) arguments.get(1)).resolveConstantExpressionValue() == null) ? 1 : 3);
    if (given.isEmpty() && on != null && ValueRange.NO.equals(s.fact(on).size) && (Code.is(in, "java.util.Queue", "java.util.LinkedList") && name.equals("element") || Code.isA(in, "java.util.LinkedList") && name.matches("get(First|Last)") || Code.isA(in, "java.util.SortedSet") && name.matches("first|last"))) { found.fails(at, true); return List.of(); }
    Object value = ValueConstants.of(m, on == null ? null : s.fact(on), given.stream().map(s::fact).toList()); if (value != null) { found.beyond(at, value == ValueConstants.FAILS); return value == ValueConstants.FAILS ? List.of() : ValueFlow.just(s, ValueFact.ofConstant(value)); }
    ValueRange range = ValueConstants.range(m); if (range != null) return ValueFlow.just(s, ValueFact.of(range)); if (Code.is(in, "java.lang.Math") && name.equals("random")) return ValueFlow.just(behind(at, m, on, s, given), ValueFact.real(0, Math.nextDown(1.0), false));
    if (name.equals("valueOf") && Code.isBox(in) && !Code.is(in, "java.lang.Boolean") && given.size() == 1 && m.getParameterTypes()[0].isPrimitive()) return List.of(new ValueWay(s, new ValueItem(null, s.fact(given.get(0)), given.get(0).place(), given.get(0).place() == null ? 0 : ValueState.SAME)));
    if (Code.is(in, "java.lang.Math") && name.equals("abs") && s.fact(given.get(0)).range != null) { ValueRange all = ValueRange.ofType(m.getReturnType().getName()), own = s.fact(given.get(0)).range; return ValueFlow.just(s, ValueFact.of(own.atLeast(0).join(own.atMost(-1).negated(all)))); }
    if (Code.is(in, "java.lang.Math") && given.size() == 2 && (name.equals("max") || name.equals("min")) && s.fact(given.get(0)).range != null && s.fact(given.get(1)).range != null) {
      // The first one or the second one: in the second case only the numbers tell that it is the larger one.
      ValueItem a = ValueFlow.converted(given.get(0), (Expression) arguments.get(0), m.getReturnType(), s), b = ValueFlow.converted(given.get(1), (Expression) arguments.get(1), m.getReturnType(), s); int how = name.equals("max") ? ValueState.MORE : ValueState.LESS; List<ValueWay> all = new ArrayList<>(); ValueState one = s.where(a, b, how | ValueState.SAME), two = s.where(a, b, ValueState.OTHER & ~how);
      if (one != null) all.add(new ValueWay(one, a)); if (two != null) { two = s.where(new ValueItem(s.fact(a)), b, ValueState.OTHER & ~how); all.add(new ValueWay(two.where(a, new ValueItem(s.fact(b)), ValueState.OTHER & ~how), b)); } return all;
    }
    if (Code.isA(in, "java.util.Map") && given.size() > 1 && name.matches("getOrDefault|merge|compute\\w*")) {
      boolean isAsked = name.equals("getOrDefault"); int last = given.size() - 1; ValueFact back = isAsked ? s.fact(given.get(last)) : functions.gives(arguments.get(last)); ValueFact.There there = back == null ? ValueFact.There.OPEN : back.there;
      if (there != ValueFact.There.OPEN && !(isAsked && there == ValueFact.There.YES)) return ValueFlow.just(isAsked ? s : flow.left(at, m, arguments, on, given, s), ValueFact.of(Code.type((Expression) at)).there(there == ValueFact.There.NULL && !name.matches("compute(IfPresent)?") || there == ValueFact.There.YES && name.equals("computeIfPresent") ? ValueFact.There.MAYBE : there));
    }
    if (Code.is(in, "java.util.stream.Stream") && name.equals("reduce") && given.size() == 2 && functions.gives(arguments.get(1)) instanceof ValueFact back && (isMissing(back) || isMissing(s.fact(given.get(0))) || back.isThere() && s.fact(given.get(0)).isThere())) return ValueFlow.just(functions.isPure(at, m, arguments) ? s : flow.left(at, m, arguments, on, given, s), ValueFact.of(Code.type((Expression) at)).there(isMissing(back) || isMissing(s.fact(given.get(0))) ? ValueFact.There.MAYBE : ValueFact.There.YES));
    if (Code.is(in, "java.util.stream.Stream") && name.equals("of") && (given.size() == 1 && ValueKnown.isFull((Expression) arguments.get(0)) || !given.isEmpty() && given.stream().allMatch(v -> s.fact(v).isThere()) && (given.size() > 1 || Code.type((Expression) arguments.get(0)) instanceof ITypeBinding only && !only.isArray()))) functions.inside((Expression) at, ValueFact.SOME);
    if (Code.name(in).startsWith("java.util.Optional")) { List<ValueWay> known = optional(name, (Expression) at, from, on, arguments, on == null || functions.isPure(at, m, arguments) ? s : flow.left(at, m, arguments, on, given, s), given); if (known != null) return known; }
    if (on == null) return at instanceof MethodInvocation ? made(m, (Expression) at, arguments, s, given) : null; ITypeBinding type = Code.type(from); List<ValueWay> counted = counted(at, m, from, on, s, given); if (counted != null) return counted;
    if (given.isEmpty() && (Code.isString(from) && (name.equals("length") || name.equals("isEmpty")) || (Code.isA(type, "java.util.Collection") || Code.isA(type, "java.util.Map")) && (name.equals("size") || name.equals("isEmpty")))) { ValueItem n = flow.sizeOf(on, s); return name.equals("isEmpty") ? test(s.where(n, zero, ValueState.SAME), s.where(n, zero, ValueState.MORE)) : List.of(new ValueWay(s, n)); }
    if (in != null && name.matches("parallel|sequential") && Code.isA(in, "java.util.stream.BaseStream")) return List.of(new ValueWay(s, on));
    if (in != null && Code.name(in).startsWith("java.util.Optional")) {
      if (given.isEmpty() && (name.equals("isPresent") || name.equals("isEmpty"))) { ValueItem n = flow.sizeOf(on, s); ValueState yes = s.where(n, zero, ValueState.MORE), no = s.where(n, zero, ValueState.SAME); if (yes != null) yes = yes.where(n, new ValueItem(ValueFact.TRUE), ValueState.SAME); return name.equals("isPresent") ? test(yes, no) : test(no, yes); }
      if (name.matches("get(As(Int|Long|Double))?|orElseThrow")) { ValueRange size = s.fact(on).size; found.optional(at, size, s); if (size != null && size.equals(ValueRange.NO)) return List.of(); ValueState n = s; if (on.place() != null) n = s.with(on.place(), s.fact(on).sized(ValueRange.YES)); return value((Expression) at, from, on, n); }
    }
    if (Code.isA(in, "java.util.stream.BaseStream") && at instanceof MethodInvocation step) functions.step(step);
    if (Code.isA(in, "java.util.stream.BaseStream") && name.equals("toList")) return ValueFlow.just(s, ValueFact.SOME.typed(Code.type((Expression) at), false).frozen(true));
    if (Code.isA(in, "java.util.stream.BaseStream") && name.matches("find(First|Any)|max|min|reduce") && Code.name(Code.type((Expression) at)).startsWith("java.util.Optional")) return first(from, s, Code.type((Expression) at));
    if (name.equals("isInstance") && Code.is(in, "java.lang.Class") && Code.bare(from) instanceof TypeLiteral t && t.getType().resolveBinding() instanceof ITypeBinding asked && !asked.isPrimitive()) { ValueState yes = s.fact(given.get(0)).isNull() ? null : s.learn(given.get(0), ValueFact.SOME.typed(asked, false)); return test(yes, Code.type((Expression) arguments.get(0)) instanceof ITypeBinding own && own.isSubTypeCompatible(asked) ? s.where(given.get(0), ValueFlow.NULL, ValueState.SAME) : s); }
    if (name.equals("equals") && given.size() == 1 && Code.is(in, "java.lang.String", "java.lang.Class") && isOther(type, Code.type((Expression) arguments.get(0)))) return test(null, s);
    if (name.equals("equals") && given.size() == 1 && m.getParameterTypes().length == 1 && !m.getParameterTypes()[0].isPrimitive() && !(arguments.get(0) instanceof BooleanLiteral) && !(isOne(on, given.get(0), s) && !Code.is(m.getParameterTypes()[0], "java.lang.Object"))) return same(on, given.get(0), from, (Expression) arguments.get(0), s);
    if (given.size() == 1 && name.matches("(isA|a)fter|(isB|b)efore") && Code.is(in, DATES)) { boolean isAfter = name.endsWith("fter"); return test(s.ordered(on, given.get(0), isAfter ? ValueState.MORE : ValueState.LESS), s.ordered(on, given.get(0), isAfter ? ValueState.LESS | ValueState.SAME : UP) == null ? null : s); }
    if (given.isEmpty() && on.place() != null && Code.isA(in, "java.util.Queue") && name.matches("(poll|peek)(First|Last)?")) {
      ValueItem n = flow.sizeOf(on, s); ValueState none = s.where(n, zero, ValueState.SAME), some = s.where(n, zero, ValueState.MORE); List<ValueWay> out = new ArrayList<>(); if (name.startsWith("poll")) { none = polled(m, on, none); some = polled(m, on, some); } if (none != null) out.add(new ValueWay(none, ValueFlow.NULL)); if (some == null) return out; out.add(new ValueWay(some, new ValueItem(ValueFact.of(Code.type((Expression) at))))); return out;
    }
    if (on.place() != null && (Code.isA(in, "java.util.Collection") || Code.isA(in, "java.util.Map"))) {
      ValueFact f = s.fact(on); ValueState n = s; for (ValueItem v : given) n = flow.shared(v, n); ValueRange old = s.fact(flow.sizeOf(on, s)).range, now = after(m, f, old, given.isEmpty() ? null : s.fact(given.get(given.size() - 1)).size);
      if (now != null) {
        boolean isAdded = name.equals("add") && given.size() == 1 && (Code.is(in, "java.util.List", "java.util.concurrent.CopyOnWriteArrayList") || Code.isA(in, "java.util.Set") && ValueRange.NO.equals(old));
        for (ASTNode up = at.getParent(); up != null && !(up instanceof BodyDeclaration); up = up.getParent()) if (Code.isLoop(up)) { now = now.later(ValueRange.COUNT); break; }
        ValuePlace size = flow.size(on.place()); n = ValueLibrary.isOwn(m) || ValueFunctions.isChange(m) && functions.isQuiet(arguments) ? n.forget(p -> ValueFlow.areRelated(p, m)).resized(on.place()) : n.called().changed(on.place());
        return List.of(new ValueWay(n.with(on.place(), n.fact(on).there(ValueFact.There.YES)).free(size).counted(size.of, now), new ValueItem(isAdded ? ValueFact.TRUE : ValueFact.of(Code.type((Expression) at)).there(flow.gives(at, m, on, s)))));
      }
    }
    if (given.isEmpty() && Code.isBox(type) && Code.type((Expression) at) != null && name.equals(Code.type((Expression) at).getName() + "Value") && Code.boxed(Code.type((Expression) at)).equals(type.getName())) return List.of(new ValueWay(s, on));
    return null;
  }
  /** The dates of which one can be told to be the later one. */
  private static final String[] DATES = { "java.util.Date", "java.sql.Timestamp", "java.time.LocalDate", "java.time.LocalTime", "java.time.LocalDateTime", "java.time.OffsetTime", "java.time.OffsetDateTime", "java.time.Year", "java.time.YearMonth" };
  private static final ValueItem ZERO = new ValueItem(ValueFact.of(ValueRange.NO)); private static final int UP = ValueState.SAME | ValueState.MORE;
  /** What is known after a call: some methods only seem to look. */
  private ValueState behind(ASTNode at, IMethodBinding m, ValueItem on, ValueState s, List<ValueItem> given) { return ValueLibrary.isPure(m) ? s : flow.left(at, m, List.of(), on, given, s); }
  /** Texts, lists and maps: their sizes, and the numbers that count something in them. */
  private List<ValueWay> counted(ASTNode at, IMethodBinding m, Expression from, ValueItem on, ValueState s, List<ValueItem> given) {
    ITypeBinding in = m.getDeclaringClass(); String name = m.getName(); boolean isText = Code.isString(from), isList = Code.isA(in, "java.util.List"), isMany = Code.isA(in, "java.util.Collection"), isMap = Code.isA(in, "java.util.Map"); if (!isText && !isMany && !isMap) return Code.is(in, "java.util.Random") && name.equals("nextInt") && given.size() == 1 ? List.of(new ValueWay(behind(at, m, on, s, given), new ValueItem(ValueFact.of(ValueRange.of(0, Math.max(0, s.fact(given.get(0)).range.high() - 1)))))) : Code.isA(in, "java.util.stream.BaseStream") && name.matches("(any|all|none)Match") && isEmpty(from, s) ? ValueFlow.just(s, ValueFact.of(!name.startsWith("any"))) : null; ValueItem size = flow.sizeOf(on, s); ITypeBinding type = Code.type((Expression) at);
    if (given.size() > 0 && Code.isPrimitive(m.getParameterTypes()[0], "int") && (isText && name.matches("charAt|codePointAt|substring|subSequence|repeat") || isList && given.size() == 1 && name.matches("get|remove"))) { ValueState fits = fitting(name, size, given, s); found.beyond(at, fits == null); if (fits == null) return List.of(); s = fits; if (name.equals("remove")) return null; s = behind(at, m, on, s, given); ValueFact f = ValueFact.of(type); if (isList) f = f.there(flow.gives(at, m, on, s)); if (isText && type != null && !type.isPrimitive()) { ValueRange a = s.fact(given.get(0)).range, b = given.size() < 2 ? null : s.fact(given.get(1)).range; f = ValueFact.SOME.typed(type, true).sized(b == null ? ValueRange.COUNT : ValueRange.of(Math.max(0, b.low() - a.high()), Math.max(0, b.high() - Math.max(0, a.low())))); } return ValueFlow.just(s, f); }
    if (isText) {
      boolean isEmpty = ValueRange.NO.equals(s.fact(size).range); if (name.equals("isBlank")) return isEmpty ? test(s, null) : test(s, s.where(size, ZERO, ValueState.MORE)); if (name.matches("trim|strip")) { ValueFact any = ValueFact.SOME.typed(type, true).sized(ValueRange.COUNT); return flow.kept(name, m, on, s, any, isEmpty ? any.sized(ValueRange.NO) : any); } if (name.equals("toCharArray") && on.place() != null) return List.of(new ValueWay(s, flow.view(on.place(), name, type)));
      if (name.matches("(last)?[iI]ndexOf")) return List.of(new ValueWay(behind(at, m, on, s, given), on.place() == null ? new ValueItem(ValueFact.of(ValueRange.of(-1, Integer.MAX_VALUE - 1))) : new ValueItem(null, ValueFact.of(ValueRange.of(-1, s.fact(size).range.high() - 1)), flow.size(on.place()), ValueState.LESS)));
      if (given.size() == 1 && name.matches("startsWith|endsWith|contains|equalsIgnoreCase") && s.fact(given.get(0)).constant instanceof String part && !part.isEmpty()) return test(s.where(size, new ValueItem(ValueFact.of(ValueRange.of(part.length()))), UP), s); return null;
    }
    if (isList && name.matches("(last)?[iI]ndexOf") && given.size() == 1) return ValueFlow.just(behind(at, m, on, s, given), ValueFact.of(ValueRange.of(-1, s.fact(size).range.high() - 1))); if (given.size() == 1 && (isMany && name.equals("contains") || isMap && name.matches("contains(Key|Value)"))) { ValueState some = s.where(size, ZERO, ValueState.MORE); return test(some, s); }
    if (on.place() != null && (isMany && name.equals("toArray") && (given.isEmpty() || m.getParameterTypes()[0].isArray()) || isMap && given.isEmpty() && name.matches("keySet|values|entrySet"))) return List.of(new ValueWay(s, flow.view(on.place(), name, type))); return isMap && given.isEmpty() && name.matches("keySet|values|entrySet") ? ValueFlow.just(s, ValueFact.SOME.typed(type, false).sized(s.fact(size).range)) : null;
  }
  /** Whether no object can have both types: a text never equals a file. */
  private static boolean isOther(ITypeBinding a, ITypeBinding b) { return a != null && b != null && !b.isPrimitive() && !b.isNullType() && !b.isRecovered() && !b.isTypeVariable() && !b.isCapture() && !b.isWildcardType() && !b.getErasure().isCastCompatible(a.getErasure()); }
  /** Whether an array can have as many elements behind a place as somebody wants. */
  private static boolean isPart(ValueItem array, ValueItem from, ValueItem count, ValueState s) { ValueRange size = s.fact(array).size, at = s.fact(from).range, n = s.fact(count).range; return size == null || at == null || n == null || at.high() >= 0 && n.high() >= 0 && Math.max(0, at.low()) + Math.max(0, n.low()) <= size.high(); }
  /** The state behind a call whose numbers must be places in its object, null when they never are. */
  private static ValueState fitting(String name, ValueItem size, List<ValueItem> given, ValueState s) {
    if (name.equals("repeat")) return s.where(given.get(0), ZERO, UP); int how = name.startsWith("sub") ? ValueState.LESS | ValueState.SAME : ValueState.LESS; s = fitting(given.get(0), given.size() > 1 ? given.get(1) : size, how, s); return s == null || given.size() < 2 ? s : fitting(given.get(1), size, how, s);
  }
  /** Of "just behind the last one is good too" nothing is kept but the numbers. */
  private static ValueState fitting(ValueItem i, ValueItem size, int how, ValueState s) { s = s.where(i, ZERO, UP); return s == null ? null : s.where(how == ValueState.LESS ? i : new ValueItem(s.fact(i)), size, how); }
  /** New lists and arrays that are as long as their arguments say. */
  private List<ValueWay> made(IMethodBinding m, Expression at, List<?> arguments, ValueState s, List<ValueItem> given) {
    String in = Code.name(m.getDeclaringClass()), name = m.getName(); ITypeBinding type = Code.type(at); boolean isPlain = arguments.stream().noneMatch(a -> Code.type((Expression) a) == null || Code.type((Expression) a).isArray()); ValueFact f = ValueFact.SOME.typed(type, false);
    if (in.equals("java.util.Arrays")) { if (name.equals("asList")) return isPlain ? ValueFlow.just(s, f.sized(ValueRange.of(given.size()))) : given.size() == 1 && given.get(0).place() != null ? List.of(new ValueWay(s, flow.view(given.get(0).place(), name, type))) : given.size() == 1 ? ValueFlow.just(s, f.sized(s.fact(given.get(0)).size)) : null; if (name.equals("copyOf") && given.size() == 2 && s.fact(given.get(1)).range != null) return ValueFlow.just(s, f.sized(s.fact(given.get(1)).range.atLeast(0))); return null; }
    if (in.equals("java.util.Collections")) return name.matches("singleton\\w*") ? ValueFlow.just(s, f.sized(ValueRange.YES).frozen(true)) : name.matches("(unmodifiable|synchronized).*") ? given.get(0).place() != null ? List.of(new ValueWay(s, flow.view(given.get(0).place(), name, type))) : ValueFlow.just(s, f.sized(s.fact(given.get(0)).size).frozen(name.startsWith("unmodifiable"))) : null;
    if (!in.matches("java\\.util\\.(List|Set|Map)")) return null; return name.equals("of") && !given.isEmpty() ? ValueFlow.just(s, f.sized(isPlain ? ValueRange.of(in.endsWith("Map") ? given.size() / 2 : given.size()) : null).frozen(true)) : name.equals("copyOf") || name.equals("ofEntries") ? ValueFlow.just(s, f.frozen(true)) : null;
  }
  /** What is known about the value in an Optional, null for nothing. */
  ValueFact inside(Expression from, ValueItem on, ValueState s) { ITypeBinding t = Code.type(from); return on.place() != null && t != null && t.getTypeArguments().length == 1 ? s.fact(flow.content(on.place(), t.getTypeArguments()[0])) : functions.inside(from); }
  /** The value of an Optional that has one. */
  private List<ValueWay> value(Expression at, Expression from, ValueItem on, ValueState s) { ValueFact f = ValueFact.of(Code.type(at)).there(ValueFact.There.YES), inside = functions.inside(from); if (on.place() == null || Code.type(at) == null) return ValueFlow.just(s, inside == null ? f : inside); ValuePlace p = flow.content(on.place(), Code.type(at)); return List.of(new ValueWay(s, new ValueItem(p, null))); }
  /** What makes an Optional, and what asks it for something else than its value. */
  private List<ValueWay> optional(String name, Expression at, Expression from, ValueItem on, List<?> arguments, ValueState s, List<ValueItem> given) {
    ValueFact made = ValueFact.SOME.typed(Code.type(at), false); if (on == null) switch (name) {
      case "empty": return ValueFlow.just(s, made.sized(ValueRange.NO)); case "of": functions.inside(at, s.fact(given.get(0)).there(ValueFact.There.YES)); return ValueFlow.just(s, made.sized(ValueRange.YES));
      case "ofNullable": { functions.inside(at, s.fact(given.get(0)).isNull() ? null : s.fact(given.get(0)).there(ValueFact.There.YES)); ValueState none = s.where(given.get(0), ValueFlow.NULL, ValueState.SAME), some = s.where(given.get(0), ValueFlow.NULL, ValueState.OTHER); List<ValueWay> out = new ArrayList<>(); if (some != null) out.add(new ValueWay(some, new ValueItem(made.sized(ValueRange.YES)))); if (none != null) out.add(new ValueWay(none, new ValueItem(made.sized(ValueRange.NO)))); return out; }
      default: return null;
    }
    ValueRange size = s.fact(on).size; boolean isFull = ValueRange.YES.equals(size), isEmpty = ValueRange.NO.equals(size); ValueFact gives = arguments.size() == 1 ? functions.gives(arguments.get(0)) : null, inside = inside(from, on, s);
    // The result says whether there was a value: each case goes its own way.
    if (!isFull && !isEmpty && on.place() != null && name.matches("orElse(Get)?|map|flatMap|filter|or")) { List<ValueWay> out = new ArrayList<>(); for (boolean is : new boolean[] { true, false }) { ValueState n = s.where(flow.sizeOf(on, s), new ValueItem(ValueFact.of(is)), ValueState.SAME); if (n == null) continue; List<ValueWay> one = optional(name, at, from, on, arguments, n, given); if (one == null) return null; out.addAll(one); } return out; }
    switch (name) {
      case "orElse", "orElseGet": { ValueItem other = name.equals("orElse") ? given.get(0) : gives == null ? null : new ValueItem(gives); ValueFact f = ValueFact.of(Code.type(at)); if (isFull) return value(at, from, on, s); if (other == null) return null; if (isEmpty) return List.of(new ValueWay(s, other)); ValueFact.There there = s.fact(other).there; return ValueFlow.just(s, Code.type(at) != null && Code.type(at).isPrimitive() ? f : f.there(there == ValueFact.There.NULL ? ValueFact.There.MAYBE : there)); }
      case "map": { functions.inside(at, gives != null && gives.isNull() ? null : (gives == null ? ValueFact.ANY : gives.boxed()).there(ValueFact.There.YES)); return ValueFlow.just(s, made.sized(isEmpty || gives != null && gives.isNull() ? ValueRange.NO : isFull && gives != null && gives.isThere() ? ValueRange.YES : null)); }
      case "filter": { Boolean is = gives == null ? null : gives.truth(); functions.inside(at, inside); return ValueFlow.just(s, made.sized(isEmpty || Boolean.FALSE.equals(is) ? ValueRange.NO : Boolean.TRUE.equals(is) ? size : null)); }
      case "flatMap": return ValueFlow.just(s, made.sized(isEmpty ? ValueRange.NO : isFull && gives != null ? gives.size : null)); case "or": return ValueFlow.just(s, made.sized(isFull ? ValueRange.YES : isEmpty && gives != null ? gives.size : null)); default: return null;
    }
  }
  private boolean isEmpty(Expression from, ValueState s) { Expression e = source(from); return e != null && flow.read(e, s).stream().allMatch(o -> ValueRange.NO.equals(o.state().fact(o.val()).size)); }
  /** The collection that a stream reads, when it has a name. */
  private static Expression source(Expression from) { Expression e = Code.bare(from); while (e instanceof MethodInvocation c && c.getExpression() != null && !c.getName().getIdentifier().equals("stream")) e = Code.bare(c.getExpression()); return e instanceof MethodInvocation c && Code.bare(c.getExpression()) instanceof Name n && Code.variable(n) != null && Code.isA(Code.type(n), "java.util.Collection") ? n : null; }
  /** One element of a stream: there is none when the collection behind the stream is empty. */
  private List<ValueWay> first(Expression from, ValueState s, ITypeBinding type) {
    boolean isAll = true; Expression e = Code.bare(from); while (e instanceof MethodInvocation c && c.getExpression() != null && !c.getName().getIdentifier().equals("stream")) { if (!c.getName().getIdentifier().matches("map(To(Int|Long|Double|Obj))?|boxed|sorted|peek|distinct|unordered|sequential|parallel|as(Long|Double)Stream|onClose")) isAll = false; e = Code.bare(c.getExpression()); }
    if (!(e instanceof MethodInvocation c) || !(Code.bare(c.getExpression()) instanceof Name n) || Code.variable(n) == null || !Code.isA(Code.type(n), "java.util.Collection")) return null; List<ValueWay> out = new ArrayList<>(); ValueItem zero = new ValueItem(ValueFact.of(ValueRange.NO));
    for (ValueWay o : flow.read(n, s)) { ValueItem size = flow.sizeOf(o.val(), o.state()); ValueState none = o.state().where(size, zero, ValueState.SAME), some = o.state().where(size, zero, ValueState.MORE); if (some != null) out.add(new ValueWay(some, new ValueItem(ValueFact.SOME.typed(type, false).sized(isAll ? ValueRange.YES : null)))); if (none != null) out.add(new ValueWay(none, new ValueItem(ValueFact.SOME.typed(type, false).sized(ValueRange.NO)))); } return out;
  }
  /** Nobody counts what is left in a queue. */
  private static ValueState polled(IMethodBinding m, ValueItem on, ValueState s) { if (s == null) return null; if (!ValueLibrary.isOwn(m)) s = s.called(); return s.counted(on.place(), ValueRange.COUNT); }
  /** How many things are in a collection after one of its methods ran, null when that says nothing: queues only tell that they were emptied. more: how many are in the collection that is given. */
  private static ValueRange after(IMethodBinding m, ValueFact on, ValueRange old, ValueRange more) {
    ITypeBinding[] all = m.getParameterTypes(); boolean isList = isA(on, m, "java.util.List"), isSet = isA(on, m, "java.util.Set"), isMap = isA(on, m, "java.util.Map"); long most = Integer.MAX_VALUE, low = old.low(), high = old.high(); if (more == null) more = ValueRange.COUNT;
    return switch (m.getName()) {
      case "clear" -> ValueRange.NO; case "removeIf" -> high == 0 ? old : null; case "removeAll", "retainAll" -> ValueRange.of(0, high);
      case "add" -> isList ? ValueRange.of(Math.min(most, low + 1), Math.min(most, high + 1)) : isSet ? ValueRange.of(Math.max(1, low), Math.min(most, high + 1)) : null; case "put" -> isMap ? ValueRange.of(Math.max(1, low), Math.min(most, high + 1)) : null;
      case "addAll", "putAll" -> isList ? ValueRange.of(Math.min(most, low + more.low()), Math.min(most, high + more.high())) : isSet || isMap ? ValueRange.of(Math.max(low, Math.min(1, more.low())), Math.min(most, high + more.high())) : null;
      case "remove" -> isList && all.length == 1 && all[0].isPrimitive() ? ValueRange.of(Math.max(0, low - 1), high == most ? most : Math.max(0, high - 1)) : all.length > 0 && (isList || isSet || isMap) ? ValueRange.of(Math.max(0, low - 1), high) : null; default -> null;
    };
  }
  private static boolean isA(ValueFact on, IMethodBinding m, String type) { return Code.isA(m.getDeclaringClass(), type) || on.is.stream().anyMatch(t -> Code.isA(t, type)); }
  /** Whether two places have the same object, not only two objects that are equal. */
  private static boolean isOne(ValueItem a, ValueItem b, ValueState s) { return a.place() != null && b.place() != null && a.place() != b.place() && s.between(a, b) == ValueState.SAME; }
  /** A number that no place has: a box that is not equal to it says nothing about itself. */
  private static boolean isLoose(ValueItem v) { return v.place() == null && v.near() == null; }
  /** What a constant says about itself: its name, and its number where this file declares it. */
  private static ValueFact constant(CompilationUnit unit, String name, ValueFact on, ValueFact other) {
    EnumConstantDeclaration own = constant(unit, on); if (name.equals("name")) return own == null ? null : ValueFact.text(own.getName().getIdentifier()); int at = number(own); if (name.equals("ordinal")) return ValueFact.of(at < 0 ? ValueRange.COUNT : ValueRange.of(at));
    int to = name.equals("compareTo") ? number(constant(unit, other)) : -1; return at < 0 || to < 0 ? null : ValueFact.of(ValueRange.of(at - to));
  }
  private static EnumConstantDeclaration constant(CompilationUnit unit, ValueFact f) { return f.isThere() && f.constant instanceof String key && unit.findDeclaringNode(key) instanceof EnumConstantDeclaration d ? d : null; }
  private static int number(EnumConstantDeclaration d) { return d != null && d.getParent() instanceof EnumDeclaration all ? all.enumConstants().indexOf(d) : -1; }
  /** a.equals(b). Only texts, enum constants and numbers are the same when their values are. */
  private List<ValueWay> same(ValueItem a, ValueItem b, Expression from, Expression to, ValueState s) {
    // A text or a number in a box is never equal to something of another type.
    if ((Code.isString(from) || Code.isBox(Code.type(from))) && ValueFlow.object(to) instanceof ITypeBinding other && !other.isNullType() && ValueFact.isApart(Code.type(from), other)) return test(null, s);
    if (Code.isBox(Code.type(from)) && b.place() == null && b.near() != null && b.how() == ValueState.SAME && s.fact(b).range != null) b = new ValueItem(b.near(), null);
    ValueFact x = s.fact(a), y = s.fact(b); if (a.place() != null && a.place() == b.place()) return test(s, null); if (x.isReal && x.canBeNaN || y.isReal && y.canBeNaN) return test(s, isOne(a, b, s) ? null : s); if (y.isNull() && x.isThere() || x.isNull() && y.isThere()) return test(null, s); ITypeBinding t = Code.type(from); if (x.size != null && y.size != null && x.size.meet(y.size).isEmpty() && Code.isString(from)) return test(null, s); boolean isPlain = Code.isString(from) || t != null && t.isEnum() || Code.isBox(t) || x.constant != null || y.constant != null;
    if (!isPlain) { if (isOne(a, b, s) && !Code.isA(t, "java.util.List") && !Code.isA(t, "java.util.Set") && !Code.isA(t, "java.util.Map")) return test(s, null); ValueState yes = s; if (x.isThere() && b.place() != null) yes = s.learn(b, ValueFact.SOME); return test(yes, s); } int how = s.between(a, b); if (x.range != null && y.range != null) { ValueState is = s.where(a, b, ValueState.SAME), other = s.where(a, b, ValueState.OTHER); if (other != null && (isLoose(a) || isLoose(b) || Code.is(t, "java.lang.Boolean") && (x.truth() != null || y.truth() != null))) other = s; if (is != null) is = is.learn(b, ValueFact.SOME); List<ValueWay> out = test(is, other == null ? null : other.learn(b, ValueFact.SOME)); if (!y.isThere()) { ValueState none = s.where(b, ValueFlow.NULL, ValueState.SAME); if (none != null) out.add(new ValueWay(y.there == ValueFact.There.OPEN ? none.shaky() : none, new ValueItem(ValueFact.FALSE))); } return out; }
    ValueState yes = (how & ValueState.SAME) == 0 ? null : s.where(a, b, ValueState.SAME), no = how == ValueState.SAME ? null : s.where(a, b, ValueState.OTHER); if (yes != null && x.isThere() && b.place() != null) yes = yes.learn(b, ValueFact.SOME); return test(yes, no);
  }
}
