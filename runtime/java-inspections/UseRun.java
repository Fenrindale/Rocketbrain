import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Goes through the code of a small method once, with what is known about its parameters, and collects what it can return. */
final class UseRun {
  private static final class TooMuch extends RuntimeException { TooMuch() { super(null, null, false, false); } }
  private static final long LOW = Integer.MIN_VALUE, HIGH = Integer.MAX_VALUE;
  /** What is known about a value: the numbers between which it lies (0 and 1 for false and true, and for null and something), whether 0 is one of them, a name that two values only share when they are the same, a constant, and the types it can have. */
  record Value(long low, long high, boolean zero, String key, Object fixed, Set<String> types) {
    boolean canBeZero() { return low <= 0 && high >= 0 && zero; }
    boolean isOne() { return low == high; }
    Value named(String k) { return new Value(low, high, zero, k, fixed, types); }
    Value within(long a, long b, boolean z) { return new Value(a, b, z, key, fixed, types); }
    Value typed(Set<String> t) { return new Value(low, high, zero, key, fixed, t); }
    private Value or(Value o) {
      if (equals(o)) return this; Set<String> both = null; if (types != null && o.types != null) { both = new HashSet<>(types); both.addAll(o.types); }
      return new Value(Math.min(low, o.low), Math.max(high, o.high), canBeZero() || o.canBeZero(), key != null && key.equals(o.key) ? key : null, fixed != null && fixed.equals(o.fixed) ? fixed : null, both);
    }
  }
  static final Value ANY = new Value(LOW, HIGH, true, null, null, null), NULL = new Value(0, 0, true, "null", null, Set.of("null"));
  private static Value number(long n) { return new Value(n, n, true, null, n, null); }
  private static Value range(long a, long b) { return new Value(a, b, true, null, null, null); }
  private static Value truth(boolean yes) { return number(yes ? 1 : 0); }
  private static final Value BOOLEAN = range(0, 1), COUNT = range(0, HIGH), THERE = range(1, 1);
  static Value thing(String key) { return THERE.named(key); }

  /** One way out: the returned expression, and those of its parts between "?" and ":" that can come out of it. */
  record Returned(Expression whole, Map<Expression, Value> parts) {}
  final Map<Expression, Returned> returned = new java.util.LinkedHashMap<>();

  private final Map<String, Value> calls; private final Map<String, String> brief = new HashMap<>(); private int names, epoch, left = 20000;
  /** calls: what a call gives by the key of its receiver and its name. */
  UseRun(Map<String, Value> calls) { this.calls = calls; }
  /** Runs a body with the values of the parameters. false: the code is too long. */
  boolean run(ASTNode body, Map<IVariableBinding, Value> start) {
    State s = new State(); s.vars.putAll(start);
    try { if (body instanceof Statement b) exec(b, s); else back((Expression) body, s); return true; } catch (TooMuch e) { return false; }
  }

  // ---- what is known at one place
  private static final class State {
    final Map<IVariableBinding, Value> vars = new HashMap<>(); final Map<String, Value> facts = new HashMap<>();
    State copy() { State s = new State(); s.vars.putAll(vars); s.facts.putAll(facts); return s; }
    void set(State o) { if (o == this) return; vars.clear(); vars.putAll(o.vars); facts.clear(); facts.putAll(o.facts); }
  }
  private State join(State a, State b) {
    if (a == null || b == null) return a == null ? b : a; State s = new State(); int here = names++; // Two variables that hold the same on both ways hold the same behind them.
    a.vars.forEach((v, one) -> { if (!b.vars.containsKey(v)) return; Value x = known(one, a), y = known(b.vars.get(v), b), both = x.or(y); s.vars.put(v, both.key != null || label(x) == null || label(y) == null ? kept(both) : both.named(brief(here + "(" + label(x) + "|" + label(y) + ")"))); }); a.facts.forEach((k, x) -> { Value y = b.facts.get(k); if (y != null) s.facts.put(k, x.or(y)); }); return s;
  }
  private Value kept(Value v) { return v.key == null ? v.named("#" + names++) : v; }
  /** A short name for a long one, the same each time: names that are built from others would grow without end. */
  private String brief(String name) { return brief.computeIfAbsent(name, k -> "#" + names++); }
  private static Value known(Value v, State s) { Value more = v.key == null ? null : s.facts.get(v.key); return more == null ? v : new Value(Math.max(v.low, more.low), Math.min(v.high, more.high), v.zero && more.zero, v.key, v.fixed, v.types != null ? v.types : more.types); }
  static Value ofType(ITypeBinding t) {
    if (t == null) return ANY; Set<String> own = t.isPrimitive() ? Set.of(Set.of("char", "short", "byte").contains(t.getName()) ? "Integer" : Code.boxed(t)) : Code.is(t, "java.lang.String") || Code.isBox(t) ? Set.of(t.getName()) : null;
    if (!t.isPrimitive()) return ANY.typed(own); Value v = switch (t.getName()) { case "boolean" -> BOOLEAN; case "char" -> range(0, Character.MAX_VALUE); case "byte" -> range(Byte.MIN_VALUE, Byte.MAX_VALUE); case "short" -> range(Short.MIN_VALUE, Short.MAX_VALUE); default -> ANY; }; return v.typed(own);
  }

  // ---- expressions
  private Value eval(Expression e, State s) {
    if (--left < 0) throw new TooMuch(); e = Code.bare(e); if (e == null) return ANY; Object c = e.resolveConstantExpressionValue(); ITypeBinding type = Code.type(e); Value usual = ofType(type);
    if (c instanceof Boolean b) return truth(b).typed(usual.types); if (c instanceof String) return new Value(1, 1, true, "\"" + c, c, usual.types); Long n = Code.whole(e); if (n != null) return n < LOW || n > HIGH ? usual : number(n).typed(usual.types);
    Value v = value(e, s, type, usual); if (isVague(e, type)) return known(v.typed(null), s); return known(v.types == null && usual.types != null && v != NULL && !(e instanceof CastExpression) ? v.typed(usual.types) : v, s);
  }
  /** Expressions whose number nobody follows: nothing is said about the type of the box they end in. */
  private static boolean isVague(Expression e, ITypeBinding type) {
    if (e instanceof PrefixExpression p) return p.getOperator() != PrefixExpression.Operator.NOT && (p.getOperator() != PrefixExpression.Operator.MINUS || Code.isFloating(type)); Expression to = e instanceof PostfixExpression p ? p.getOperand() : e instanceof Assignment a ? a.getLeftHandSide() : null;
    return to != null && !UseCode.isLocal(Code.variable(to));
  }
  private Value value(Expression e, State s, ITypeBinding type, Value usual) {
    if (e instanceof NullLiteral) return NULL; if (e instanceof ThisExpression) return thing("this"); if (e instanceof TypeLiteral t) { String name = "class " + Code.name(t.getType().resolveBinding()); return new Value(1, 1, true, name, name, null); }
    if (e instanceof Name || e instanceof FieldAccess || e instanceof SuperFieldAccess) return name(e, s, usual);
    if (e instanceof ArrayAccess a) { Value of = eval(a.getArray(), s); Long at = Code.whole(a.getIndex()); if (at == null) eval(a.getIndex(), s); return of.key == null || at == null ? usual : usual.named(of.key + "[" + at + "]@" + epoch); }
    if (e instanceof MethodInvocation m) return call(m, s, usual);
    if (e instanceof InfixExpression x) return infix(x, s, type, usual);
    if (e instanceof PrefixExpression p) {
      if (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) { write(p.getOperand(), usual, null, s); return usual; } if (p.getOperator() == PrefixExpression.Operator.NOT) return both(e, s);
      Value v = eval(p.getOperand(), s); return p.getOperator() == PrefixExpression.Operator.PLUS ? v : p.getOperator() == PrefixExpression.Operator.MINUS && Code.isWhole(type) && v.low > LOW ? new Value(-v.high, -v.low, v.zero, null, null, null) : usual;
    }
    if (e instanceof PostfixExpression p) { Value v = eval(p.getOperand(), s); write(p.getOperand(), usual, null, s); return v; }
    if (e instanceof Assignment a) { Value v = eval(a.getRightHandSide(), s); if (a.getOperator() != Assignment.Operator.ASSIGN) v = usual; write(a.getLeftHandSide(), v, a.getRightHandSide(), s); return v; }
    if (e instanceof CastExpression c) { Value v = eval(c.getExpression(), s); if (type == null || !type.isPrimitive()) return Code.isBox(type) && Common.isPrimitive(c.getExpression()) ? v.typed(usual.types) : v; return Code.isWhole(type) && Code.isWhole(Code.type(c.getExpression())) && v.low >= usual.low && v.high <= usual.high ? v.typed(usual.types) : usual; }
    if (e instanceof ConditionalExpression c) { State t = s.copy(), f = s.copy(); boolean yes = assume(c.getExpression(), true, t), no = assume(c.getExpression(), false, f); Value a = yes ? eval(c.getThenExpression(), t) : null, b = no ? eval(c.getElseExpression(), f) : null; State after = join(yes ? t : null, no ? f : null); if (after == null) return usual; s.set(after); if (a == null || b == null) return a == null ? b : a; String test = eval(c.getExpression(), s.copy()).key; return a.or(b).named(test == null || label(a) == null || label(b) == null ? null : brief(test + " ? " + label(a) + " : " + label(b))); }
    if (e instanceof InstanceofExpression i) { Value v = eval(i.getLeftOperand(), s); return v.key == null ? BOOLEAN : BOOLEAN.named(v.key + " is " + Code.name(i.getRightOperand().resolveBinding())); }
    if (e instanceof PatternInstanceofExpression i) { Value v = eval(i.getLeftOperand(), s); return v.key == null ? BOOLEAN : BOOLEAN.named(v.key + " is " + i.getPattern()); }
    if (e instanceof SwitchExpression w) { Jump own = new Jump(w); jumps.push(own); choose(w.getExpression(), w.statements(), s); jumps.pop(); State after = null; for (State one : own.states) after = join(after, one); if (after != null) s.set(after); return own.value == null ? usual : own.value; }
    if (e instanceof ClassInstanceCreation n) { UseCode.arguments(n).forEach(one -> eval(one, s)); return n.getAnonymousClassDeclaration() != null || type == null ? THERE : THERE.typed(Set.of(Code.name(type))); }
    if (e instanceof ArrayCreation && type != null) return THERE.typed(Set.of(type.getName())); if (e instanceof LambdaExpression || e instanceof MethodReference) return THERE; return usual;
  }
  private static String label(Value v) { return v.fixed instanceof Long n ? n.toString() : v.key; }
  private Value name(Expression e, State s, Value usual) {
    IVariableBinding v = Code.variable(e); if (v == null) return usual; if (!v.isField() && s.vars.get(v) instanceof Value own) return own; if (!v.isField()) return usual.named("$" + v.getName());
    Object c = v.getConstantValue(); if (c instanceof String) return new Value(1, 1, true, "\"" + c, c, usual.types); if (c instanceof Integer i) return number(i).typed(usual.types);
    if (Modifier.isVolatile(v.getModifiers())) return usual; Expression of = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; if (v.getName().equals("length") && v.getDeclaringClass() == null) { Value array = eval(of, s); return array.key == null ? COUNT : COUNT.named(array.key + ".length"); }
    if (Modifier.isStatic(v.getModifiers())) return usual.named(Code.name(v.getDeclaringClass()) + "." + v.getName() + (Modifier.isFinal(v.getModifiers()) ? "" : "@" + epoch)); String key = of == null ? "this" : eval(of, s).key; return key == null ? usual : usual.named(key + "." + v.getName() + (Modifier.isFinal(v.getModifiers()) ? "" : "@" + epoch));
  }
  /** What is made of the old value of a variable is nothing that another variable could hold too. */
  private void write(Expression to, Value v, Expression from, State s) { IVariableBinding x = Code.variable(to); if (x != null && !x.isField()) s.vars.put(x, held(x, from == null || !Code.uses(from, x).isEmpty() ? v.named(null) : v)); else { eval(to, s); epoch++; } }
  /** Two "double" with the same number don't have to be equal. */
  private Value held(IVariableBinding x, Value v) { return kept(Code.isFloating(x.getType()) ? v.named(null) : v); }

  private static final Set<String> PURE = Set.of("length", "trim", "strip", "hashCode", "isEmpty", "toLowerCase", "toUpperCase", "name", "ordinal", "size"), TEXTS = Set.of("trim", "strip", "toLowerCase", "toUpperCase");
  /** Types whose "after" and "before" are known to say no for the same object. */
  private static final Set<String> TIMES = Set.of("java.util.Date", "java.sql.Timestamp", "java.time.LocalDate", "java.time.LocalDateTime", "java.time.LocalTime", "java.time.OffsetDateTime", "java.time.OffsetTime", "java.time.Year", "java.time.YearMonth");
  /** Methods without parameters that give the same again as long as nobody changes the object. */
  private static final Map<String, Set<String>> STEADY = new HashMap<>();
  static {
    for (String line : new String[] {
      "java.lang.Object getClass", "java.lang.Class getName getSimpleName getCanonicalName getPackageName getTypeName getSuperclass getModifiers isInterface isEnum isArray isPrimitive isAnnotation isRecord", "java.lang.CharSequence length isEmpty", "java.lang.AbstractStringBuilder length isEmpty",
      "java.math.BigDecimal signum scale precision intValue longValue doubleValue abs negate stripTrailingZeros", "java.math.BigInteger signum bitLength bitCount intValue longValue doubleValue abs negate",
      "java.io.File getName getPath getParent getParentFile getAbsolutePath getAbsoluteFile isAbsolute", "java.nio.file.Path getFileName getNameCount getParent getRoot isAbsolute normalize toAbsolutePath toString", "java.net.URI getHost getPort getScheme", "java.net.URL getHost getPort getPath getFile getProtocol",
      "java.util.Map.Entry getKey getValue", "java.util.List getFirst getLast", "java.util.Iterator hasNext", "java.util.Optional get isPresent isEmpty orElseThrow", "java.util.OptionalInt getAsInt isPresent isEmpty orElseThrow", "java.util.Date getTime", "java.util.Locale getLanguage getCountry getVariant getDisplayName getDisplayLanguage getDisplayCountry toLanguageTag", "java.util.zip.ZipEntry getName getSize getCompressedSize getTime getCrc isDirectory",
      "java.lang.reflect.Method getName getModifiers getParameterCount getParameterTypes getReturnType getDeclaringClass isDefault isVarArgs", "java.lang.reflect.Field getName getModifiers getType getDeclaringClass", "java.lang.reflect.Constructor getName getModifiers getParameterCount getParameterTypes getDeclaringClass", "java.lang.reflect.Parameter getName getModifiers",
      "java.time.LocalDate getYear getMonthValue getDayOfMonth toEpochDay lengthOfMonth", "java.time.LocalTime getHour getMinute getSecond getNano toSecondOfDay toNanoOfDay", "java.time.LocalDateTime getYear getMonthValue getDayOfMonth getHour getMinute getSecond getNano toLocalDate toLocalTime", "java.time.ZonedDateTime getYear getMonthValue getDayOfMonth getHour getMinute getSecond getNano getZone getOffset toLocalDate toLocalTime toLocalDateTime",
      "java.time.Instant getEpochSecond getNano", "java.time.Duration getSeconds getNano toSeconds toMinutes toHours toDays isZero isNegative", "java.time.Month getValue", "java.time.DayOfWeek getValue", "java.nio.file.attribute.FileTime toMillis"
    }) { List<String> words = List.of(line.split(" ")); STEADY.put(words.get(0), Set.copyOf(words.subList(1, words.size()))); }
  }
  /** Whether a method of this file that nobody can replace only reads: it gives the same again too. */
  private static boolean onlyReads(MethodInvocation from, IMethodBinding b, int depth) {
    ITypeBinding in = b.getDeclaringClass(); if (depth > 3 || !in.isFromSource() || Modifier.isStatic(b.getModifiers()) || b.getParameterTypes().length > 0 || UseCode.isOpen(b)) return false;
    if (!(((CompilationUnit) from.getRoot()).findDeclaringNode(b.getMethodDeclaration()) instanceof MethodDeclaration d) || d.getBody() == null) return in.isRecord() && b.isSyntheticRecordMethod(); boolean[] only = { true };
    d.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (!n.isDeclaration() && Code.isWritten(n) && Code.variable(n) instanceof IVariableBinding v && v.isField()) only[0] = false; return true; }
      @Override public boolean visit(ArrayAccess n) { ASTNode up = n.getParent(); if (up instanceof Assignment a && a.getLeftHandSide() == n || up instanceof PostfixExpression || up instanceof PrefixExpression p && p.getOperator().toString().length() == 2) only[0] = false; return true; } @Override public boolean visit(ClassInstanceCreation n) { return only[0] = false; } @Override public boolean visit(SuperMethodInvocation n) { return only[0] = false; } @Override public boolean visit(SynchronizedStatement n) { return only[0] = false; }
      @Override public boolean visit(MethodInvocation n) { IMethodBinding own = Code.method(n); if (own == null || own.getDeclaringClass() == null || !isSteady(own) && !onlyReads(n, own, depth + 1)) only[0] = false; return true; }
    }); return only[0];
  }
  private static boolean isSteady(IMethodBinding b) {
    ITypeBinding in = b.getDeclaringClass(); String own = Code.name(in); return b.getParameterTypes().length == 0 && (STEADY.getOrDefault(own, Set.of()).contains(b.getName()) || PURE.contains(b.getName()) && (own.equals("java.lang.String") || own.equals("java.lang.Enum") || Code.isA(in, "java.util.Collection") || Code.isA(in, "java.util.Map")));
  }
  private Value call(MethodInvocation m, State s, Value usual) {
    Value of = m.getExpression() == null ? thing("this") : m.getExpression() instanceof Name t && t.resolveBinding() instanceof ITypeBinding ? null : eval(m.getExpression(), s); List<Value> given = new ArrayList<>(); for (Expression one : UseCode.arguments(m)) given.add(eval(one, s)); IMethodBinding b = Code.method(m); if (b == null || b.getDeclaringClass() == null) return usual;
    String name = b.getName(), in = Code.name(b.getDeclaringClass()); Value a = given.isEmpty() ? null : given.get(0), z = given.size() < 2 ? null : given.get(1); boolean same = a != null && z != null && a.key != null && a.key.equals(z.key);
    if (of != null && of.key != null && calls.get(of.key + "." + name) instanceof Value told) return told;
    if (name.equals("equals") && given.size() == 1 && of != null) return of.key != null && of.key.endsWith(")") && m.getExpression() instanceof SimpleName ? BOOLEAN : equal(of, a); if (in.equals("java.util.Objects") && name.equals("equals")) return equal(a, z);
    if (of != null && of.fixed instanceof String x && a != null && a.fixed instanceof String y && given.size() == 1) switch (name) { case "startsWith": return truth(x.startsWith(y)); case "endsWith": return truth(x.endsWith(y)); case "contains": return truth(x.contains(y)); case "equalsIgnoreCase": return truth(x.equalsIgnoreCase(y)); default: }
    // The lowest number stays below 0.
    if (in.equals("java.lang.Math") && a != null) { if (name.equals("abs")) return a.low <= LOW ? new Value(LOW, HIGH, a.canBeZero(), null, null, null) : a.low >= 0 ? a.named(null) : new Value(a.high <= 0 ? -a.high : 0, Math.max(-a.low, a.high), a.canBeZero(), null, null, null); if (z != null && Code.isWhole(Code.type(m)) && (name.equals("max") || name.equals("min"))) { boolean max = name.equals("max"); Value v = new Value(max ? Math.max(a.low, z.low) : Math.min(a.low, z.low), max ? Math.max(a.high, z.high) : Math.min(a.high, z.high), a.canBeZero() || z.canBeZero(), same ? a.key : label(a) == null || label(z) == null ? null : brief(name + "(" + label(a) + "," + label(z) + ")"), null, null); relate(v, max ? ">=" : "<=", a, s); relate(v, max ? ">=" : "<=", z, s); return v; } }
    if (name.equals("compare") && given.size() == 2 && Set.of("Integer", "Long", "Short", "Byte").contains(b.getDeclaringClass().getName()) && Code.isBox(b.getDeclaringClass())) { if (same && isSettled(UseCode.arguments(m).get(0), a)) return number(0); return new Value(-1, 1, !isOther(a, z, s), null, null, null); }
    if (name.equals("compareTo") && in.equals("java.lang.Enum") && of != null && isGiven(of.key) && of.key.equals(a.key)) return number(0); if (TIMES.contains(in) && Set.of("after", "before", "isAfter", "isBefore").contains(name) && of != null && of.key != null && a != null && of.key.equals(a.key)) return truth(false);
    if (of != null && given.isEmpty()) {
      if (Code.isBox(b.getDeclaringClass()) && name.endsWith("Value") && usual.low <= LOW) return of.named(of.key); if (name.equals("toString") && in.equals("java.lang.String")) return of; if (name.equals("length") && of.fixed instanceof String x) return number(x.length()); if (name.equals("isEmpty") && of.fixed instanceof String x) return truth(x.isEmpty());
      if (TEXTS.contains(name) && in.equals("java.lang.String") && !isGiven(of.key)) return usual;
      if (isSteady(b) || onlyReads(m, b, 0)) return (name.equals("length") || name.equals("size") || name.equals("ordinal") ? COUNT : usual).named(of.key == null ? null : of.key + "." + name + "()" + (in.startsWith("java.") ? "" : "@" + epoch));
    }
    if (!in.startsWith("java.")) epoch++; return usual;
  }
  private static Value equal(Value a, Value b) {
    if (a.key != null && a.key.equals(b.key)) return truth(true); if (a.fixed != null && b.fixed != null) return truth(a.fixed.equals(b.fixed)); return BOOLEAN.named(a.key == null || b.key == null ? null : a.key + " equals " + b.key);
  }

  private Value infix(InfixExpression x, State s, ITypeBinding type, Value usual) {
    InfixExpression.Operator sign = x.getOperator(); if (sign == InfixExpression.Operator.CONDITIONAL_AND || sign == InfixExpression.Operator.CONDITIONAL_OR) return both(x, s); if (Test.of(x) instanceof Test t) return compared(t, eval(t.left, s), eval(t.right, s), s); if (type != null && type.getName().equals("boolean")) return BOOLEAN;
    List<Expression> all = UseCode.operands(x); Value v = unboxed(all.get(0), s);
    for (int i = 1; i < all.size(); i++) {
      Value o = unboxed(all.get(i), s); boolean whole = Code.isWhole(type) && Code.isNumber(unboxed(all.get(i - 1))) && Code.isWhole(unboxed(all.get(i)));
      if (whole && i == 1 && sign == InfixExpression.Operator.MINUS && v.key != null) { if (v.key.equals(o.key) && isSettled(all.get(0), v) || relation(v, o, s) instanceof Value r && r.isOne() && r.low == 0) { v = number(0); continue; } if (isOther(v, o, s)) { v = new Value(LOW, HIGH, false, null, null, null); continue; } }
      v = whole && type.getName().equals("int") ? sum(sign, v, o) : usual;
    }
    return v;
  }
  /** The number in a box is no wider than its type. */
  private Value unboxed(Expression e, State s) { Value v = eval(e, s); if (!Code.isBox(Code.type(e))) return v; Value most = ofType(unboxed(e)); return new Value(Math.max(v.low, most.low), Math.min(v.high, most.high), v.zero, v.key, v.fixed, v.types); }
  private static boolean isGiven(String key) { return key != null && Set.of("first", "second", "this").contains(key); }
  /** Whether the difference of a value and itself is known to be 0. For what is read from a field right there it isn't, only a comparison of the two is certain. */
  private static boolean isSettled(Expression e, Value v) { return Code.bare(e) instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding x && !x.isField() && x.getType().isPrimitive() || v.key.matches("(first|second|this)(\\.(length|length\\(\\)|size\\(\\)|ordinal\\(\\)))?"); }

  /** A comparison of two values. "a - b > 0" is the same as "a > b". */
  private record Test(String sign, Expression left, Expression right, boolean number) {
    static Test of(InfixExpression x) {
      String sign = x.getOperator().toString(); if (x.hasExtendedOperands()) return null; Expression left = x.getLeftOperand(), right = x.getRightOperand(); if (sign.equals("^") && Code.type(x) != null && Code.type(x).getName().equals("boolean")) return new Test("!=", left, right, true); if (!"== != < > <= >=".contains(sign)) return null;
      if (isZero(right) && difference(left) instanceof InfixExpression d) return new Test(sign, d.getLeftOperand(), d.getRightOperand(), true); if (isZero(left) && difference(right) instanceof InfixExpression d) return new Test(Common.mirrored(sign), d.getLeftOperand(), d.getRightOperand(), true); return new Test(sign, left, right, !isEqual(sign) || Common.isPrimitive(left) || Common.isPrimitive(right));
    }
    private static boolean isEqual(String sign) { return sign.equals("==") || sign.equals("!="); }
    boolean ordered() { return !isEqual(sign); }
    /** Texts and boxes are objects of their own even when they are equal, so nothing is known about "==" between two of them; and nothing is about a "double", which can be no number at all. */
    boolean isLoose() { return isObjects() && isText(left) && isText(right) || Code.isFloating(unboxed(left)) || Code.isFloating(unboxed(right)); }
    /** Whether two objects are compared and none of them is null. */
    boolean isObjects() { return !number && !Code.isNull(left) && !Code.isNull(right); }
    private static boolean isZero(Expression e) { return Long.valueOf(0).equals(Code.whole(e)); }
    private static InfixExpression difference(Expression e) { return Code.bare(e) instanceof InfixExpression d && d.getOperator() == InfixExpression.Operator.MINUS && !d.hasExtendedOperands() && Code.isWhole(unboxed(d.getLeftOperand())) && Code.isWhole(unboxed(d.getRightOperand())) ? d : null; }
  }
  /** What is known about how two values stand to each other: numbers below 0, 0 or above it, as a comparison would give them. */
  private static Value relation(Value a, Value b, State s) { if (a.key == null || b.key == null) return null; boolean turned = a.key.compareTo(b.key) > 0; Value v = s.facts.get(pair(a, b)); return v == null || !turned ? v : new Value(-v.high, -v.low, v.zero, null, null, null); }
  private static String pair(Value a, Value b) { return a.key.compareTo(b.key) > 0 ? b.key + " ~ " + a.key : a.key + " ~ " + b.key; }
  /** Whether two values are only known to be different, not which one is higher. */
  private static boolean isOther(Value a, Value b, State s) { return relation(a, b, s) instanceof Value v && !v.canBeZero() && v.low < 0 && v.high > 0; }
  /** Adds what a comparison that holds says about its two values. false: that cannot be. */
  private static boolean relate(Value a, String sign, Value b, State s) {
    if (a.key == null || b.key == null || a.key.equals(b.key)) return true; Value old = relation(a, b, s); long low = old == null ? -1 : old.low, high = old == null ? 1 : old.high; boolean zero = old == null || old.zero;
    switch (sign) { case "<": high = -1; break; case "<=": high = Math.min(high, 0); break; case ">": low = 1; break; case ">=": low = Math.max(low, 0); break; case "==": low = Math.max(low, 0); high = Math.min(high, 0); break; default: zero = false; }
    if (!zero && low == 0) low = 1; if (!zero && high == 0) high = -1; if (low > high) return false; boolean turned = a.key.compareTo(b.key) > 0; s.facts.put(pair(a, b), new Value(turned ? -high : low, turned ? -low : high, zero, null, null, null)); return true;
  }
  private static ITypeBinding unboxed(Expression e) { ITypeBinding t = Code.type(e); if (!Code.isBox(t)) return t; return e.getAST().resolveWellKnownType(switch (t.getName()) { case "Integer" -> "int"; case "Character" -> "char"; default -> t.getName().toLowerCase(java.util.Locale.ROOT); }); }
  private static Value sum(InfixExpression.Operator sign, Value a, Value b) {
    long low, high; boolean zero = true;
    switch (sign.toString()) {
      case "+": low = a.low + b.low; high = a.high + b.high; if (low < LOW || high > HIGH) return new Value(LOW, HIGH, low <= 0, null, null, null); return new Value(low, high, a.canBeZero() && b.canBeZero() || low < 0, null, null, null);
      case "-": low = a.low - b.high; high = a.high - b.low; return low < LOW || high > HIGH ? ANY : range(low, high);
      case "*": if (Math.max(Math.abs(a.low), Math.abs(a.high)) > 30000 || Math.max(Math.abs(b.low), Math.abs(b.high)) > 30000) return ANY; low = Math.min(Math.min(a.low * b.low, a.low * b.high), Math.min(a.high * b.low, a.high * b.high)); high = Math.max(Math.max(a.low * b.low, a.low * b.high), Math.max(a.high * b.low, a.high * b.high)); return new Value(low, high, a.canBeZero() || b.canBeZero(), null, null, null);
      case "/": return a.low >= 0 && b.low > 0 ? range(a.low / b.high, a.high / b.low) : ANY;
      case "%": high = b.isOne() && b.low != 0 ? Math.abs(b.low) - 1 : HIGH; return a.low >= 0 ? range(0, Math.min(a.high, high)) : range(Math.max(a.low, -high), Math.min(Math.max(a.high, 0), high));
      case ">>": return a.low >= 0 ? range(0, a.high) : ANY;
      case ">>>": return a.low >= 0 || b.low > 0 && b.high < 32 ? COUNT : ANY;
      case "&": return a.low >= 0 || b.low >= 0 ? range(0, a.low < 0 ? b.high : b.low < 0 ? a.high : Math.min(a.high, b.high)) : ANY;
      case "|": return a.low >= 0 && b.low >= 0 ? new Value(Math.max(a.low, b.low), HIGH, a.canBeZero() && b.canBeZero(), null, null, null) : new Value(LOW, HIGH, a.canBeZero() && b.canBeZero(), null, null, null);
      default: return ANY;
    }
  }
  private Value compared(Test t, Value a, Value b, State s) {
    String sign = t.sign; boolean ordered = t.ordered(), equal = sign.equals("=="), loose = t.isLoose(), same = a.key != null && a.key.equals(b.key) && !(t.isObjects() && isText(t.left) && isText(t.right));
    Value open = loose || label(a) == null || label(b) == null ? BOOLEAN : BOOLEAN.named(brief(label(a) + " " + sign + " " + label(b)));
    if (!loose && relation(a, b, s) instanceof Value r) {
      boolean below = r.low < 0, above = r.high > 0, zero = r.canBeZero(), yes = switch (sign) { case "<" -> below; case ">" -> above; case "<=" -> below || zero; case ">=" -> above || zero; case "==" -> zero; default -> below || above; }, no = switch (sign) { case "<" -> above || zero; case ">" -> below || zero; case "<=" -> above; case ">=" -> below; case "==" -> below || above; default -> zero; }; if (yes != no) return truth(yes);
    }
    if (!ordered) {
      if (same) return truth(equal); // Two texts with the same letters, and two boxes with the same number, can be two objects; two classes with the same name can't.
      if (a.fixed instanceof String x && b.fixed instanceof String y && (!x.equals(y) || x.startsWith("class "))) return truth(x.equals(y) == equal); if (t.isObjects()) return open; if (a.high < b.low || b.high < a.low || a.isOne() && a.low == 0 && !b.canBeZero() || b.isOne() && b.low == 0 && !a.canBeZero()) return truth(!equal); return a.isOne() && b.isOne() && a.low == b.low ? truth(equal) : open;
    }
    return switch (sign) { case "<" -> same || a.low >= b.high ? truth(false) : a.high < b.low ? truth(true) : open; case ">" -> same || a.high <= b.low ? truth(false) : a.low > b.high ? truth(true) : open; case "<=" -> same || a.high <= b.low ? truth(true) : a.low > b.high ? truth(false) : open; default -> same || a.low >= b.high ? truth(true) : a.high < b.low ? truth(false) : open; };
  }
  private static boolean isText(Expression e) { return Code.isString(e) || Code.isBox(Code.type(e)); }

  // ---- conditions
  private Value both(Expression e, State s) { State t = s.copy(), f = s.copy(); boolean yes = assume(e, true, t), no = assume(e, false, f); State after = join(yes ? t : null, no ? f : null); if (after != null) s.set(after); return yes && no ? BOOLEAN : truth(yes); }
  /** Makes a state one in which a condition holds or doesn't. false: that cannot be. */
  private boolean assume(Expression e, boolean yes, State s) {
    e = Code.bare(e); if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return assume(p.getOperand(), !yes, s);
    if (e instanceof InfixExpression x && (x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) {
      boolean all = yes == (x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND); State other = null;
      for (Expression one : UseCode.operands(x)) { if (all) { if (!assume(one, yes, s)) return false; continue; } State here = s.copy(); if (assume(one, yes, here)) other = join(other, here); if (!assume(one, !yes, s)) { if (other == null) return false; s.set(other); return true; } }
      if (all) return true; if (other == null) return false; s.set(other); return true;
    }
    if (e instanceof InfixExpression x && Test.of(x) instanceof Test t) {
      Value a = eval(t.left, s), b = eval(t.right, s), v = known(compared(t, a, b, s), s); if (v.isOne()) return v.low == (yes ? 1 : 0); String sign = yes ? t.sign : opposite(t.sign); if (v.key != null) s.facts.put(v.key, truth(yes));
      if (!t.isLoose() && !relate(a, sign, b, s)) return false; return t.isObjects() || cut(a, sign, b, s) && cut(b, Common.mirrored(sign), a, s);
    }
    Value v = eval(e, s); if (v.isOne()) return v.low == (yes ? 1 : 0); if (v.key != null) s.facts.put(v.key, truth(yes)); return true;
  }
  private static String opposite(String sign) { return switch (sign) { case "<" -> ">="; case ">" -> "<="; case "<=" -> ">"; case ">=" -> "<"; case "==" -> "!="; default -> "=="; }; }
  private static boolean cut(Value a, String sign, Value b, State s) {
    if (a.key == null) return true; long low = a.low, high = a.high; boolean zero = a.zero;
    switch (sign) { case "<": high = Math.min(high, b.high - 1); break; case "<=": high = Math.min(high, b.high); break; case ">": low = Math.max(low, b.low + 1); break; case ">=": low = Math.max(low, b.low); break; case "==": low = Math.max(low, b.low); high = Math.min(high, b.high); zero &= b.canBeZero(); break; default: if (!b.isOne()) return true; if (b.low == 0) zero = false; if (low == b.low) low++; if (high == b.low) high--; }
    if (low > high || low == 0 && high == 0 && !zero) return false; s.facts.put(a.key, new Value(low, high, zero, null, null, null)); return true;
  }

  // ---- statements
  /** A place that "break" and "yield" lead to, with the states that arrive there. */
  private static final class Jump { final ASTNode to; final List<State> states = new ArrayList<>(); Value value; Jump(ASTNode to) { this.to = to; } }
  private final Deque<Jump> jumps = new ArrayDeque<>();

  /** Runs a statement. false: the code behind it isn't reached from here. */
  private boolean exec(Statement st, State s) {
    if (--left < 0) throw new TooMuch();
    if (st instanceof Block b) { for (Statement one : Code.list(b)) if (!exec(one, s)) return false; return true; }
    if (st instanceof ExpressionStatement e) { eval(e.getExpression(), s); return true; }
    if (st instanceof VariableDeclarationStatement d) { declare(d.fragments(), s); return true; }
    if (st instanceof ReturnStatement r) { if (r.getExpression() != null) back(r.getExpression(), s); return false; }
    if (st instanceof ThrowStatement) return false;
    if (st instanceof IfStatement i) { State t = s.copy(), f = s.copy(); boolean yes = assume(i.getExpression(), true, t) && exec(i.getThenStatement(), t), no = assume(i.getExpression(), false, f) && (i.getElseStatement() == null || exec(i.getElseStatement(), f)); if (yes || no) s.set(join(yes ? t : null, no ? f : null)); return yes || no; }
    if (st instanceof YieldStatement y) { for (Jump j : jumps) if (j.to instanceof SwitchExpression) { Value v = eval(y.getExpression(), s); j.value = j.value == null ? v : j.value.or(v); j.states.add(s.copy()); break; } return false; }
    if (st instanceof BreakStatement b) { for (Jump j : jumps) if (b.getLabel() == null ? !(j.to instanceof LabeledStatement) : j.to instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(b.getLabel().getIdentifier())) { j.states.add(s.copy()); break; } return false; }
    if (st instanceof ContinueStatement) return false;
    if (st instanceof LabeledStatement l) return jump(l, s, () -> exec(l.getBody(), s));
    if (st instanceof SynchronizedStatement y) { eval(y.getExpression(), s); return exec(y.getBody(), s); }
    if (st instanceof SwitchStatement w) return jump(w, s, () -> choose(w.getExpression(), w.statements(), s));
    if (st instanceof TryStatement t) {
      State before = s.copy(); boolean on = exec(t.getBody(), s); State after = on ? s.copy() : null; for (Object one : t.catchClauses()) { State here = before.copy(); forget(t.getBody(), here); if (exec(((CatchClause) one).getBody(), here)) after = join(after, here); }
      State last = after; if (last == null) { last = before; forget(t, last); } if (t.getFinally() != null && !exec(t.getFinally(), last) || after == null) return false; s.set(last); return true;
    }
    if (st instanceof ForStatement f) { for (Object one : f.initializers()) if (one instanceof VariableDeclarationExpression d) declare(d.fragments(), s); else eval((Expression) one, s); return loop(f, f.getExpression(), f.getBody(), false, s); }
    if (st instanceof WhileStatement w) return loop(w, w.getExpression(), w.getBody(), false, s);
    if (st instanceof DoStatement d) return loop(d, d.getExpression(), d.getBody(), true, s);
    if (st instanceof EnhancedForStatement f) { eval(f.getExpression(), s); return jump(f, s, () -> { forget(f, s); exec(f.getBody(), s.copy()); return true; }); }
    return true;
  }
  private boolean jump(ASTNode to, State s, java.util.function.BooleanSupplier run) { Jump own = new Jump(to); jumps.push(own); boolean on = run.getAsBoolean(); jumps.pop(); State after = on ? s.copy() : null; for (State one : own.states) after = join(after, one); if (after == null) return false; s.set(after); return true; }
  private boolean loop(Statement loop, Expression test, Statement body, boolean first, State s) {
    return jump(loop, s, () -> { forget(loop, s); State in = s.copy(); if (first || test == null || assume(test, true, in)) exec(body, in); return test != null && assume(test, false, s); });
  }
  private void declare(List<?> all, State s) { for (Object one : all) { VariableDeclaration d = (VariableDeclaration) one; IVariableBinding v = d.resolveBinding(); if (v == null) continue; Value first = d.getInitializer() == null ? ofType(v.getType()) : eval(d.getInitializer(), s); s.vars.put(v.getVariableDeclaration(), held(v, first)); } }
  /** What some code writes can be anything afterwards. */
  private void forget(ASTNode code, State s) { code.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (!n.isDeclaration() && Code.isWritten(n) && n.resolveBinding() instanceof IVariableBinding v) { if (v.isField()) epoch++; else s.vars.put(v.getVariableDeclaration(), kept(ofType(v.getType()))); } return false; } }); }
  /** The groups of a switch; what "break" and "yield" give is with the jumps. */
  private boolean choose(Expression on, List<?> statements, State s) {
    Value v = eval(on, s); boolean certain = false, open = true, arrow = false; for (Object one : statements) if (one instanceof SwitchCase c) { if (c.isDefault()) open = false; for (Object label : c.expressions()) certain |= Boolean.TRUE.equals(fits(v, (Expression) label)); }
    State entry = s.copy(), now = null, after = null; for (Object one : statements) {
      if (one instanceof SwitchCase c) { arrow = c.isSwitchLabeledRule(); boolean can = c.isDefault() && !certain; for (Object label : c.expressions()) { Boolean fits = fits(v, (Expression) label); can |= Boolean.TRUE.equals(fits) || fits == null && !certain; } if (can) now = join(arrow ? null : now, entry.copy()); else if (arrow) now = null; continue; }
      if (now == null) continue; boolean goes = exec((Statement) one, now); if (arrow) { if (goes) after = join(after, now); now = null; } else if (!goes) now = null;
    }
    after = join(after, now); if (open && !certain) after = join(after, entry); if (after == null) return false; s.set(after); return true;
  }
  /** Whether a value is the one of a label, null when nobody knows. */
  private static Boolean fits(Value v, Expression label) { Object c = label.resolveConstantExpressionValue(); if (c instanceof String && v.fixed instanceof String) return c.equals(v.fixed); Long n = Code.whole(label); return n == null ? null : n < v.low || n > v.high ? Boolean.FALSE : v.isOne() ? Boolean.TRUE : null; }

  private void back(Expression e, State s) { Map<Expression, Value> parts = new java.util.LinkedHashMap<>(); parts(e, s.copy(), parts); if (!parts.isEmpty()) returned.put(e, new Returned(e, parts)); }
  private void parts(Expression e, State s, Map<Expression, Value> out) {
    if (!(Code.bare(e) instanceof ConditionalExpression c)) { out.put(Code.bare(e), eval(e, s)); return; } State f = s.copy(); if (assume(c.getExpression(), true, s)) parts(c.getThenExpression(), s, out); if (assume(c.getExpression(), false, f)) parts(c.getElseExpression(), f, out);
  }
}
