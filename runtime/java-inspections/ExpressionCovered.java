import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Conditions that a later one in the same && or || makes needless: a != null && a instanceof B. */
final class ExpressionCovered extends ASTVisitor {
  private static final String ID = "ConditionCoveredByFurtherCondition";
  private static final int LESS = 1, EQUAL = 2, MORE = 4, MOST = 24;
  private static final long NAN = Long.MAX_VALUE, INFINITE = order(Double.POSITIVE_INFINITY);
  private static final long[] NUMBERS = { order(Double.NEGATIVE_INFINITY), INFINITE }, TRUTH = { 0, 1 }, COUNT = { 0, Integer.MAX_VALUE }, REAL = { order(Double.NEGATIVE_INFINITY), INFINITE, NAN, NAN };
  private final Report r; private final ExpressionText texts; private final ExpressionValues values;
  // The condition that is asked about: what it needs to be, the variables it already goes through, and the one it compares with null.
  private Expression one; private boolean want, blocked, kept, sure, live, asking, nested; private Set<String> open, needed; private Map<String, Expression> used; private String checked;
  ExpressionCovered(Report report, ExpressionText texts, ExpressionValues values) { r = report; this.texts = texts; this.values = values; }

  @Override public boolean visit(InfixExpression n) {
    boolean and = n.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; if (!and && n.getOperator() != InfixExpression.Operator.CONDITIONAL_OR || !r.on(ID) || ExpressionText.isBeginning(n)) return true; List<Expression> all = Common.operands(n); if (all.size() > MOST) return true;
    for (int i = 0; i + 1 < all.size(); i++) if (isCovered(n, all, i, and)) {
      Expression item = all.get(i); String name = "Remove unnecessary '" + texts.shown(Code.bare(item)) + "' condition"; texts.put(r.add(ID, item, "A later condition can only be " + (and ? "true" : "false") + " when this one is, too"), name, item, item.getStartPosition(), all.get(i + 1).getStartPosition(), "");
    }
    return true;
  }
  private boolean isCovered(InfixExpression whole, List<Expression> all, int at, boolean and) {
    Expression item = all.get(at); List<Expression> later = all.subList(at + 1, all.size()); one = item; want = and; blocked = kept = live = sure = false; used = new HashMap<>(); open = new HashSet<>(); checked = Code.bare(item) instanceof InfixExpression i && Code.isNull(i.getRightOperand()) ? key(i.getLeftOperand()) : Code.bare(item) instanceof InfixExpression j && Code.isNull(j.getLeftOperand()) ? key(j.getRightOperand()) : null; if (isBound(whole)) return false;
    item.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) { Expression on = n instanceof MethodInvocation m ? m.getExpression() : n instanceof QualifiedName q ? q.getQualifier() : n instanceof FieldAccess f ? f.getExpression() : null; String key = on == null ? null : key(on); if (key != null) open.add(key); }
    });
    // What is true anyway, by itself or because of the code before, is another inspection's business.
    if (isImplied(List.of(new State()))) return false; List<State> before = given(whole); for (Expression earlier : all.subList(0, at)) if (before.size() <= MOST) before = each(before, earlier, and); if (isImplied(before) || checked != null && values.isPresent(Code.isNull(((InfixExpression) Code.bare(item)).getLeftOperand()) ? ((InfixExpression) Code.bare(item)).getRightOperand() : ((InfixExpression) Code.bare(item)).getLeftOperand())) return false;
    // A condition with others inside goes only when nothing in it can end with an exception that would be gone then.
    needed = null; if (isNested(item)) { nested = true; needed = new HashSet<>(); assume(List.of(new State()), item, true, true); assume(List.of(new State()), item, false, true); if (blocked) return false; }
    Set<String> there = needed; needed = null;
    // Without this condition another one could decide first, before a null in it is noticed.
    List<State> states = List.of(new State()); for (Expression next : later) {
      nested = isNested(next); used.clear(); states = assume(states, next, and, true); if (states.isEmpty()) return false; if (kept) return false; if (states.size() > MOST) return sure; if (sure) continue; if (blocked) return false;
      sure = isImplied(states); if (there == null ? !sure && states.stream().anyMatch(s -> !open.stream().allMatch(s::isThere)) : there.size() > 1 || !there.isEmpty() && states.stream().anyMatch(s -> sure != s.isThere(there.iterator().next()))) return false;
    } return sure;
  }
  /** Whether a condition has conditions inside: all of them have to be asked without an exception. */
  private static boolean isNested(Expression e) { e = Code.bare(e); while (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) e = Code.bare(p.getOperand()); return e instanceof ConditionalExpression || e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR); }
  /** Whether a name that the condition gives to a pattern is needed elsewhere. */
  private boolean isBound(InfixExpression whole) {
    boolean[] used = { false }; one.accept(new ASTVisitor() { @Override public boolean visit(SingleVariableDeclaration n) { IVariableBinding v = n.resolveBinding(); ASTNode body = Code.body(whole); if (v != null && body != null) for (SimpleName use : Code.uses(body, v)) used[0] |= !ExpressionValues.inside(use, one); return true; } }); return used[0];
  }
  /** What the code before says, or nothing where the code can't come. */
  private List<State> given(InfixExpression whole) {
    List<State> now = new ArrayList<>(List.of(new State()));
    if (values.known(whole, one, fact -> { if (values.isKept(fact.condition(), fact.from(), whole.getStartPosition())) { List<State> next = assume(now, fact.condition(), fact.value(), false); if (next.size() <= MOST) { now.clear(); now.addAll(next); } } return now.isEmpty(); })) return List.of(new State());
    one.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) {
      IVariableBinding v = Code.isWhole(Code.type(n)) ? Code.own(n) : null; if (v == null || v.isField()) return true; Expression set = values.lastSet(whole, v); ExpressionValues.Range range = set != null ? values.range(set) : values.counted(n, v); if (range == null) return true; String key = key(n);
      for (State s : now) { long[] both = both(s.set(key, domain(Code.type(n))), new long[] { range.from().longValue(), range.to().longValue() }); if (both.length > 0) s.sets.put(key, both); } return true;
    } });
    return now;
  }
  private boolean isImplied(List<State> states) { boolean before = live; asking = true; try { return assume(states, one, !want, false).isEmpty(); } finally { live = before; asking = false; } }

  // ---- what is known on one of the ways through the conditions
  private final class State {
    final Map<String, long[]> sets = new HashMap<>(); final Map<List<String>, Integer> order = new HashMap<>(); final Map<String, Boolean> isNull = new HashMap<>(); final Map<String, List<ITypeBinding>> is = new HashMap<>(), isNot = new HashMap<>(); final Map<String, String> same = new HashMap<>(), text = new HashMap<>(), notText = new HashMap<>();
    State copy() {
      State c = new State(); c.sets.putAll(sets); c.order.putAll(order); c.isNull.putAll(isNull); is.forEach((k, v) -> c.is.put(k, new ArrayList<>(v))); isNot.forEach((k, v) -> c.isNot.put(k, new ArrayList<>(v))); c.same.putAll(same); c.text.putAll(text); c.notText.putAll(notText); return c;
    }
    long[] set(String key, long[] domain) { return sets.getOrDefault(key, domain); }
    /** What is left of n after a division says something about n as well. */
    boolean narrow(String key, long[] to, long[] domain) {
      long[] now = both(set(key, domain), to); int at = key.indexOf('%'); for (Map.Entry<String, long[]> left : sets.entrySet()) if (left.getKey().startsWith(key + "%")) now = divided(now, left.getValue(), Long.parseLong(left.getKey().substring(key.length() + 1)));
      sets.put(key, now); long[] all = at < 0 ? null : sets.get(key.substring(0, at)); if (all != null) { all = divided(all, now, Long.parseLong(key.substring(at + 1))); sets.put(key.substring(0, at), all); if (all.length == 0) return false; } return now.length > 0;
    }
    boolean isThere(String key) { return Boolean.FALSE.equals(isNull.get(key)); }
    boolean setNull(String key, boolean yes) { Boolean was = isNull.put(key, yes); return (was == null || was == yes) && !(yes && is.containsKey(key)); }
    boolean add(String key, ITypeBinding type) {
      if (!setNull(key, false)) return false; List<ITypeBinding> all = is.computeIfAbsent(key, k -> new ArrayList<>()); for (ITypeBinding other : all) { if (other.isEqualTo(type)) return true; if (isApart(other, type)) return false; } all.add(type); return isNot.getOrDefault(key, List.of()).stream().noneMatch(not -> isBelow(type, not));
    }
    boolean without(String key, ITypeBinding type) { if (is.getOrDefault(key, List.of()).stream().anyMatch(own -> isBelow(own, type))) return false; List<ITypeBinding> all = isNot.computeIfAbsent(key, k -> new ArrayList<>()); if (all.stream().noneMatch(type::isEqualTo)) all.add(type); return true; }
    boolean relate(String a, String b, int how) { return put(a, b, how) && chain() && settle(); }
    private static int turned(int how) { return how & EQUAL | (how & LESS) << 2 | how >> 2; }
    private boolean put(String a, String b, int how) { if (a.equals(b)) return (how & EQUAL) != 0; boolean back = a.compareTo(b) > 0; List<String> pair = back ? List.of(b, a) : List.of(a, b); int now = order.getOrDefault(pair, 7) & (back ? turned(how) : how); order.put(pair, now); return now != 0; }
    /** a &lt; b and b &lt; c: then a is smaller than c, too. */
    private boolean chain() {
      for (int turn = 0; turn < 2 && order.size() > 1; turn++) for (List<String> one : List.copyOf(order.keySet())) for (List<String> two : List.copyOf(order.keySet())) for (int way = 0; way < 4 && one != two; way++) {
        String a = one.get(way & 1), c = two.get(1 - (way >> 1)); if (!one.get(1 - (way & 1)).equals(two.get(way >> 1)) || a.equals(c)) continue; int x = order.get(one), y = order.get(two); if ((way & 1) == 1) x = turned(x); if (way > 1) y = turned(y);
        int both = x == EQUAL ? y : y == EQUAL ? x : ((x | y) & MORE) == 0 ? x & y & EQUAL | LESS : ((x | y) & LESS) == 0 ? x & y & EQUAL | MORE : 7; if (both != 7 && !put(a, c, both)) return false;
      }
      return true;
    }
    /** Carries over what the order of two values says about each of them. */
    boolean settle() {
      for (int turn = 0; turn < 4; turn++) for (Map.Entry<List<String>, Integer> pair : order.entrySet()) {
        String a = pair.getKey().get(0), b = pair.getKey().get(1); int how = pair.getValue(); long[] x = sets.get(a), y = sets.get(b);
        if (x == null || y == null) { if (how == EQUAL ? !join(a, b) || !join(b, a) : how == (LESS | MORE) && (Boolean.TRUE.equals(isNull.get(a)) && Boolean.TRUE.equals(isNull.get(b)) || same.containsKey(a) && same.get(a).equals(same.get(b)))) return false; continue; }
        if (x.length == 0 || y.length == 0) return false; how &= (x[0] < y[y.length - 1] ? LESS : 0) | (both(x, y).length > 0 ? EQUAL : 0) | (x[x.length - 1] > y[0] ? MORE : 0); if (how == 0) return false; pair.setValue(how);
        if (how == EQUAL) x = y = both(x, y); else if (how == (LESS | MORE) || how == LESS || how == MORE) { if (isSingle(y)) x = both(x, not(y)); if (isSingle(x)) y = both(y, not(x)); } if (x.length == 0 || y.length == 0) return false;
        if ((how & MORE) == 0 && how != EQUAL) y = both(y, new long[] { x[0] + (how == LESS ? 1 : 0), NAN }); if ((how & LESS) == 0 && how != EQUAL && y.length > 0) x = both(x, new long[] { y[0] + (how == MORE ? 1 : 0), NAN }); if (x.length == 0 || y.length == 0) return false; sets.put(a, x); sets.put(b, y);
      }
      return true;
    }
    private boolean join(String from, String to) {
      Boolean none = isNull.get(from); if (none != null && !setNull(to, none)) return false; for (ITypeBinding type : List.copyOf(is.getOrDefault(from, List.of()))) if (!add(to, type)) return false; for (ITypeBinding type : List.copyOf(isNot.getOrDefault(from, List.of()))) if (!without(to, type)) return false;
      String own = same.get(from), its = own == null ? null : same.putIfAbsent(to, own); return its == null || its.equals(own);
    }
  }

  // ---- sets of whole numbers: pairs of the first and the last one. Numbers with a point are kept in their order, "not a number" behind them.
  private static long order(double d) { if (Double.isNaN(d)) return Long.MAX_VALUE; long bits = Double.doubleToLongBits(d == 0 ? 0.0 : d); return bits ^ bits >> 63 & Long.MAX_VALUE; }
  private static boolean isSingle(long[] set) { return set.length == 2 && set[0] == set[1]; }
  private static long[] both(long[] a, long[] b) { long[] out = new long[a.length + b.length]; int n = 0; for (int i = 0; i < a.length; i += 2) for (int j = 0; j < b.length; j += 2) { long from = Math.max(a[i], b[j]), to = Math.min(a[i + 1], b[j + 1]); if (from <= to) { out[n++] = from; out[n++] = to; } } return Arrays.copyOf(out, n); }
  private static final long[] ABOVE = { 1, Long.MAX_VALUE }, BELOW = { Long.MIN_VALUE, -1 }, NONE = { 0, 0 };
  /** The numbers that leave one of the rest after the division. */
  private static long[] divided(long[] set, long[] rest, long by) {
    if (set.length == 0 || rest.length == 0) return new long[0]; if (isSingle(set)) return both(rest, new long[] { set[0] % by, set[0] % by }).length > 0 ? set : new long[0];
    return rest[0] > 0 ? both(set, ABOVE) : rest[rest.length - 1] < 0 ? both(set, BELOW) : both(rest, NONE).length == 0 ? both(set, not(NONE)) : set;
  }
  private static long[] not(long[] set) { long[] out = new long[set.length + 2]; int n = 0; long from = Long.MIN_VALUE; for (int i = 0; i < set.length; i += 2) { if (set[i] > from) { out[n++] = from; out[n++] = set[i] - 1; } if (set[i + 1] == Long.MAX_VALUE) return Arrays.copyOf(out, n); from = set[i + 1] + 1; } out[n++] = from; out[n++] = Long.MAX_VALUE; return Arrays.copyOf(out, n); }
  /** Every number a bit larger; what leaves the type comes in again at the other end. */
  private static long[] moved(long[] set, long by, long[] all) {
    if (by == 0) return set; List<long[]> parts = new ArrayList<>(); boolean wide = all[1] == Long.MAX_VALUE; long size = all[1] - all[0] + 1;
    for (int i = 0; i < set.length; i += 2) { long from = set[i] + by, to = set[i + 1] + by; boolean low = wide ? by > 0 && from < set[i] || by < 0 && from > set[i] : from < all[0] || from > all[1], high = wide ? by > 0 && to < set[i + 1] || by < 0 && to > set[i + 1] : to < all[0] || to > all[1]; if (!wide) { if (low) from += by > 0 ? -size : size; if (high) to += by > 0 ? -size : size; } if (low == high) parts.add(new long[] { from, to }); else { parts.add(new long[] { all[0], to }); parts.add(new long[] { from, all[1] }); } }
    parts.sort((a, b) -> Long.compare(a[0], b[0])); long[] out = new long[parts.size() * 2]; for (int i = 0; i < parts.size(); i++) { out[2 * i] = parts.get(i)[0]; out[2 * i + 1] = parts.get(i)[1]; } return out;
  }
  private static long[] domain(ITypeBinding t) { return switch (t.getName()) { case "boolean" -> TRUTH; case "char" -> new long[] { 0, 65535 }; case "short" -> new long[] { -32768, 32767 }; case "byte" -> new long[] { -128, 127 }; case "int" -> new long[] { Integer.MIN_VALUE, Integer.MAX_VALUE }; case "long" -> new long[] { Long.MIN_VALUE, Long.MAX_VALUE }; default -> REAL; }; }

  // ---- values
  /** The name of something that stays the same while the conditions are asked. Fields of the object itself have none, for any call can write them. */
  private static String key(Expression e) {
    e = Code.bare(e); if (e instanceof ThisExpression) return "this";
    if (e instanceof MethodInvocation m) { String on = m.getExpression() != null && m.arguments().isEmpty() && m.getName().getIdentifier().equals("length") && Code.isString(m.getExpression()) ? key(m.getExpression()) : null; return on == null ? null : on + ".length()"; }
    IVariableBinding v = Code.variable(e); if (v == null) return null; if (!v.isField() || Modifier.isStatic(v.getModifiers())) return v.getKey(); Expression on = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; if (on == null || Code.bare(on) instanceof ThisExpression) return null; String own = key(on); return own == null ? null : own + "." + v.getName();
  }
  private static boolean isLength(Expression e) { e = Code.bare(e); return e instanceof MethodInvocation || Code.variable(e) instanceof IVariableBinding v && v.isField() && v.getDeclaringClass() == null; }
  /** A number: what it can be, the variable it comes from, and how much is added to that. */
  private record Num(long[] set, String key, long more, boolean real, long[] domain, long[] all) {}
  private static Num constant(long value) { return new Num(new long[] { value, value }, null, 0, false, null, null); }
  private static Num number(Expression e, State s) {
    e = Code.bare(e); ITypeBinding t = Code.type(e); if (!Code.isNumber(t)) return null; Object value = e.resolveConstantExpressionValue(); boolean real = Code.isFloating(t);
    if (value != null) { long own = value instanceof Character c ? c : real ? order(((Number) value).doubleValue()) : ((Number) value).longValue(); return new Num(new long[] { own, own }, null, 0, real, null, null); } String key = key(e); long[] all = domain(t);
    if (key != null) { long[] domain = isLength(e) ? COUNT : all; return new Num(s.set(key, domain), key, 0, real, domain, all); } if (real) return null;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.MINUS) { Num on = number(p.getOperand(), s); return on != null && isSingle(on.set) ? constant(cut(-on.set[0], t)) : null; }
    if (!(e instanceof InfixExpression i) || Common.operands(i).size() != 2) return null; Num x = number(i.getLeftOperand(), s), y = number(i.getRightOperand(), s); if (x == null || y == null || x.real || y.real) return null; String op = i.getOperator().toString(); boolean one = isSingle(x.set), two = isSingle(y.set); long a = one ? x.set[0] : 0, b = two ? y.set[0] : 0;
    if (one && two) return switch (op) { case "+" -> constant(cut(a + b, t)); case "-" -> constant(cut(a - b, t)); case "*" -> constant(cut(a * b, t)); case "/" -> b == 0 ? null : constant(cut(a / b, t)); case "%" -> b == 0 ? null : constant(a % b); case "&" -> constant(a & b); case "<<" -> constant(cut(a << (int) (b & (t.getName().equals("long") ? 63 : 31)), t)); case ">>" -> constant(a >> (int) (b & (t.getName().equals("long") ? 63 : 31))); default -> null; };
    if (op.equals("%") && two && b != 0 && x.key != null && x.more == 0) {
      // n % 4 == 1 also says what n % 2 is.
      String name = x.key + "%"; for (Map.Entry<String, long[]> known : s.sets.entrySet()) if (known.getKey().startsWith(name) && isSingle(known.getValue()) && Long.parseLong(known.getKey().substring(name.length())) % b == 0) return constant(known.getValue()[0] % b);
      long[] rest = { x.set.length > 0 && x.set[0] >= 0 ? 0 : 1 - Math.abs(b), Math.abs(b) - 1 }; return new Num(s.set(name + b, rest), name + b, 0, false, rest, all);
    }
    Num on = two ? x : one && op.equals("+") ? y : null; if (on == null || on.key == null || !op.equals("+") && !op.equals("-")) return null; long by = op.equals("-") ? -b : two ? b : a; return new Num(moved(on.set, by, all), on.key, on.more + by, false, on.domain, all);
  }
  private static long cut(long value, ITypeBinding t) { return t.getName().equals("long") ? value : (int) value; }

  /** An object: a variable, or a constant whose name is its value. */
  private String object(Expression e, State s) {
    e = Code.bare(e); ITypeBinding t = Code.type(e); Object value = e.resolveConstantExpressionValue(); IVariableBinding v = Code.variable(e); String key = value instanceof String text ? '"' + text : v != null && v.isEnumConstant() ? v.getKey() : e instanceof ThisExpression ? "this" : e instanceof TypeLiteral l && l.getType().resolveBinding() != null ? "class " + l.getType().resolveBinding().getKey() : null; if (key == null) { key = t == null || t.isPrimitive() ? null : key(e); if (key != null && isMade(v, e)) s.setNull(key, false); return key; }
    if (t != null) s.add(key, t); s.same.put(key, key); return key;
  }
  /** A constant that this file makes with "new". */
  private static boolean isMade(IVariableBinding v, Expression e) { return v != null && v.isField() && Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()) && ((CompilationUnit) e.getRoot()).findDeclaringNode(v) instanceof VariableDeclaration made && Code.bare(made.getInitializer()) instanceof ClassInstanceCreation; }
  private static boolean isBelow(ITypeBinding t, ITypeBinding up) { return t.getErasure().isSubTypeCompatible(up.getErasure()); }
  /** Whether no object can have both types. */
  private static boolean isApart(ITypeBinding a, ITypeBinding b) { if (isBelow(a, b) || isBelow(b, a) || a.isTypeVariable() || b.isTypeVariable()) return false; boolean x = a.isInterface(), y = b.isInterface(); return !x && !y || x && !y && Modifier.isFinal(b.getModifiers()) || y && !x && Modifier.isFinal(a.getModifiers()); }

  // ---- the ways on which a condition is true, or false
  private List<State> assume(List<State> states, Expression e, boolean yes, boolean live) { List<State> out = new ArrayList<>(); for (State s : states) { this.live = live; out.addAll(assume(s.copy(), e, yes)); if (out.size() > MOST) break; } return out; }
  private List<State> each(List<State> states, Expression e, boolean yes) { List<State> out = new ArrayList<>(); for (State s : states) { if (out.size() > MOST) break; out.addAll(assume(s.copy(), e, yes)); } return out; }
  private static List<State> when(State s, boolean fits) { return fits ? List.of(s) : List.of(); }
  private List<State> assume(State s, Expression e, boolean yes) {
    e = Code.bare(e); if (e.resolveConstantExpressionValue() instanceof Boolean b) return when(s, b == yes); if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return assume(s, p.getOperand(), !yes);
    if (e instanceof ConditionalExpression c) { List<State> out = new ArrayList<>(each(assume(s.copy(), c.getExpression(), true), c.getThenExpression(), yes)); out.addAll(each(assume(s, c.getExpression(), false), c.getElseExpression(), yes)); return out; }
    if (e instanceof InfixExpression i) {
      String op = i.getOperator().toString(); List<Expression> all = Common.operands(i);
      if (op.equals("&&") || op.equals("||")) { boolean each = op.equals("&&") == yes; List<State> now = List.of(s), out = new ArrayList<>(); for (Expression item : all) { if (!each) out.addAll(each(now, item, yes)); now = each(now, item, each == yes); } return each ? now : out; }
      if (all.size() == 2) return compared(s, i, op, all.get(0), all.get(1), yes);
    }
    if (e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression) {
      Expression left = e instanceof InstanceofExpression i ? i.getLeftOperand() : ((PatternInstanceofExpression) e).getLeftOperand(); ITypeBinding type = asked(e); touch(left, s); String key = object(left, s); if (key == null || type == null) return List.of(s); if (yes) return when(s, s.add(key, type)); if (e instanceof PatternInstanceofExpression p && p.getPattern() instanceof RecordPattern) return List.of(s);
      ITypeBinding own = Code.type(left); return when(s, own != null && isBelow(own, type) ? s.setNull(key, true) : s.without(key, type));
    }
    if (e instanceof MethodInvocation m && m.getExpression() != null && Code.isString(m.getExpression())) {
      String name = m.getName().getIdentifier(), on = key(m.getExpression()), value = Code.string(m.getExpression()); touch(m, s); if (name.equals("isEmpty") && on != null && !asking && s.text.get(on) instanceof String known) return when(s, known.isEmpty() == yes); if (name.equals("isEmpty") && on != null) return when(s, s.narrow(on + ".length()", yes ? new long[] { 0, 0 } : new long[] { 1, NAN }, COUNT) && s.settle());
      if (name.equals("equals") && m.arguments().size() == 1) {
        Expression given = (Expression) m.arguments().get(0); String key = object(given, s), text = Code.string(given); if (value != null && key != null) { if (!yes) { s.notText.put(key + value, value); return when(s, !value.equals(s.text.get(key))); } String was = s.text.put(key, value); return when(s, (was == null || was.equals(value)) && !s.notText.containsKey(key + value) && s.setNull(key, false)); }
        if (yes && on != null) { if (text == null && key != null && Code.isString(given)) { if (!s.setNull(key, false)) return List.of(); s.sets.putIfAbsent(on + ".length()", COUNT); s.sets.putIfAbsent(key + ".length()", COUNT); return when(s, s.relate(on + ".length()", key + ".length()", EQUAL)); } if (text != null) return when(s, s.narrow(on + ".length()", new long[] { text.length(), text.length() }, COUNT)); if (key != null) return when(s, s.setNull(key, false)); }
      }
      if (name.equals("equalsIgnoreCase") && m.arguments().size() == 1 && yes && value != null) { String key = object((Expression) m.arguments().get(0), s); return key == null ? List.of(s) : when(s, s.setNull(key, false)); }
      // What a text begins or ends with, or contains, says how long it is at least.
      String part = m.arguments().isEmpty() ? null : Code.string((Expression) m.arguments().get(0)); int least = !yes ? 0 : part != null && name.matches("startsWith|endsWith|contains|equalsIgnoreCase") ? part.length() : 0; if (name.equals("isBlank") && !yes) least = 1;
      return least == 0 || on == null ? List.of(s) : when(s, s.narrow(on + ".length()", new long[] { least, name.equals("equalsIgnoreCase") ? least : NAN }, COUNT));
    }
    String key = Code.isPrimitive(Code.type(e), "boolean") ? key(e) : null; if (key != null) { touch(e, s); return when(s, s.narrow(key, yes ? new long[] { 1, 1 } : new long[] { 0, 0 }, TRUTH) && s.settle()); } touch(e, s); if (Code.isBox(Code.type(e))) stop(s); return List.of(s);
  }
  private static ITypeBinding asked(Expression e) { if (e instanceof InstanceofExpression i) return i.getRightOperand().resolveBinding(); Pattern pattern = ((PatternInstanceofExpression) e).getPattern(); return pattern instanceof TypePattern t && t.getPatternVariable2() instanceof SingleVariableDeclaration v ? v.getType().resolveBinding() : pattern instanceof RecordPattern p ? p.getPatternType().resolveBinding() : null; }

  private List<State> compared(State s, InfixExpression i, String op, Expression left, Expression right, boolean yes) {
    ITypeBinding a = Code.type(left), b = Code.type(right); boolean equal = op.equals("=="), unequal = op.equals("!="); touch(i, s); boolean before = live; live = false; try {
      if (Code.isPrimitive(a, "boolean") && Code.isPrimitive(b, "boolean") && (equal || unequal || op.equals("^"))) {
        boolean same = equal == yes; if (left.resolveConstantExpressionValue() instanceof Boolean x) return assume(s, right, x == same); if (right.resolveConstantExpressionValue() instanceof Boolean y) return assume(s, left, y == same); String x = key(left), y = key(right);
        if (x != null && y != null) { s.sets.putIfAbsent(x, TRUTH); s.sets.putIfAbsent(y, TRUTH); return when(s, s.relate(x, y, same ? EQUAL : LESS | MORE)); } List<State> out = new ArrayList<>(each(assume(s.copy(), left, true), right, same)); out.addAll(each(assume(s, left, false), right, !same)); return out;
      }
      if (Code.isNumber(a) && Code.isNumber(b)) return numbers(s, op, number(left, s), number(right, s), yes, width(b) - width(a)); if (!equal && !unequal || a != null && a.isPrimitive() || b != null && b.isPrimitive()) return List.of(s); boolean same = equal == yes;
      if (Code.isNull(left) || Code.isNull(right)) { Expression other = Code.isNull(left) ? right : left; if (Code.isNull(other)) return when(s, same); String key = object(other, s); return key == null ? List.of(s) : when(s, s.setNull(key, same) && s.settle()); }
      // Another text, or another box, can still say the same: nothing is known then.
      if (!same && (isVague(left, a) || isVague(right, b))) return List.of(s); String x = object(left, s), y = object(right, s); if (same && x != null && y != null) { if (Code.string(left) != null) s.text.put(y, Code.string(left)); if (Code.string(right) != null) s.text.put(x, Code.string(right)); } return x == null || y == null ? List.of(s) : when(s, s.relate(x, y, same ? EQUAL : LESS | MORE));
    } finally { live = before; }
  }
  private static boolean isVague(Expression e, ITypeBinding t) { return Code.bare(e) instanceof ThisExpression || Code.isString(e) || Code.isBox(t); }
  /** The type in which a number is compared. */
  private static int width(ITypeBinding t) { return switch (t.getName()) { case "double" -> 3; case "float" -> 2; case "long" -> 1; default -> 0; }; }
  /** wide: above 0 when the left number is made wider for the comparison, below 0 when it is the right one. Such a number isn't known better afterwards. */
  private List<State> numbers(State s, String op, Num x, Num y, boolean yes, int wide) {
    if (x == null || y == null || wide > 0 && x.key != null && (x.real || y.real) || wide < 0 && y.key != null && (x.real || y.real)) return List.of(s);
    if (x.real != y.real) { if (x.real && y.key == null) y = constant(order(y.set[0])); else if (y.real && x.key == null) x = constant(order(x.set[0])); else return List.of(s); } boolean real = x.real || y.real;
    int how = switch (op) { case "==" -> EQUAL; case "!=" -> LESS | MORE; case "<" -> LESS; case "<=" -> LESS | EQUAL; case ">" -> MORE; case ">=" -> MORE | EQUAL; default -> 0; }; if (how == 0) return List.of(s);
    // Of two numbers with a point only "smaller" is kept, and what is left when "smaller or the same" is wrong: one of them can be "not a number".
    if (real && x.key != null && y.key != null && !isSingle(x.set) && !isSingle(y.set)) {
      boolean strict = yes && (how == LESS || how == MORE); if (!yes) how ^= 7; if (!asking && !strict) { if (yes || how != LESS && how != MORE) return List.of(s); how |= EQUAL; } for (String key : List.of(x.key, y.key)) { long[] now = s.set(key, REAL); s.sets.put(key, strict ? both(now, NUMBERS) : now); }
      return when(s, asking && !yes && (x.set[x.set.length - 1] == NAN || y.set[y.set.length - 1] == NAN) ? s.put(x.key, y.key, how) && s.chain() : s.relate(x.key, y.key, how));
    }
    if (real && y.key != null && isSingle(x.set)) x = new Num(x.set, null, 0, true, null, null); long[] left, right; if (real) { left = side(how, y.set, true); right = y.set; if (x.key == null) { left = x.set; right = side(how & EQUAL | (how & LESS) << 2 | how >> 2, x.set, true); } if (!yes && x.key != null) left = not(left); else if (!yes) right = not(right); } else { if (!yes) how ^= 7; left = side(how, y.set, false); right = side(how & EQUAL | (how & LESS) << 2 | how >> 2, x.set, false); }
    left = both(x.set, left); right = both(y.set, right); if (left.length == 0 || right.length == 0) return List.of(); if (x.key != null && wide <= 0 && !s.narrow(x.key, x.more == 0 ? left : moved(left, -x.more, x.all), x.domain) || y.key != null && wide >= 0 && !s.narrow(y.key, y.more == 0 ? right : moved(right, -y.more, y.all), y.domain)) return List.of();
    return when(s, x.key != null && y.key != null && x.more == 0 && y.more == 0 && wide == 0 && !real ? s.relate(x.key, y.key, how) : asking || s.settle());
  }
  /** The numbers that can stand on one side when the other one is known. */
  private static long[] side(int how, long[] other, boolean real) {
    long least = other[0], most = other[other.length - 1], first = real ? REAL[0] : Long.MIN_VALUE, last = real ? INFINITE : Long.MAX_VALUE; boolean known = least == most; if (real && most == NAN && known) return how == (LESS | MORE) ? new long[] { Long.MIN_VALUE, Long.MAX_VALUE } : new long[0];
    return switch (how) { case EQUAL -> other; case LESS | MORE -> known ? not(other) : new long[] { Long.MIN_VALUE, Long.MAX_VALUE }; case LESS -> most == first ? new long[0] : new long[] { first, most - 1 }; case LESS | EQUAL -> new long[] { first, most }; case MORE -> least == last ? new long[0] : new long[] { least + 1, last }; default -> new long[] { least, last }; };
  }

  // ---- what a condition does besides
  /** An exception, or anything that can change a value: from there on it matters whether the condition in front was asked. */
  private void stop(State s) { if (live && (nested || !isImplied(List.of(s)))) blocked = true; }
  private void touch(Expression e, State s) {
    e = Code.bare(e); if (!live || e == null || e instanceof SimpleName || e instanceof NullLiteral || e.resolveConstantExpressionValue() != null) return;
    if (e instanceof QualifiedName q) { through(q.getQualifier(), e, s); return; } if (e instanceof FieldAccess f) { touch(f.getExpression(), s); through(f.getExpression(), e, s); return; }
    if (e instanceof InfixExpression i) { List<Expression> all = Common.operands(i); boolean none = all.stream().anyMatch(Code::isNull); for (Expression item : all) { touch(item, s); if (!none && Code.isBox(Code.type(item)) && !(all.size() == 2 && all.stream().allMatch(x -> Code.type(x) != null && !Code.type(x).isPrimitive()) && i.getOperator().toString().matches("[!=]="))) stop(s); } if (i.getOperator().toString().matches("[/%]") && all.stream().skip(1).anyMatch(x -> x.resolveConstantExpressionValue() == null)) stop(s); return; }
    if (e instanceof MethodInvocation m) { Expression on = m.getExpression(); String name = m.getName().getIdentifier(); if (on != null) touch(on, s); for (Object item : m.arguments()) touch((Expression) item, s); if (on != null && Code.isString(on) && (m.arguments().isEmpty() && name.matches("length|isEmpty|isBlank") || name.equals("equals") || name.equals("equalsIgnoreCase") || name.matches("startsWith|endsWith|contains") && Code.string(Code.argument(m, 0)) != null)) through(on, null, s); else stop(s); return; }
    if (e instanceof PrefixExpression p && p.getOperator() != PrefixExpression.Operator.INCREMENT && p.getOperator() != PrefixExpression.Operator.DECREMENT) { touch(p.getOperand(), s); return; }
    if (e instanceof InstanceofExpression i) { touch(i.getLeftOperand(), s); return; } if (e instanceof PatternInstanceofExpression i) { touch(i.getLeftOperand(), s); return; } if (e instanceof ConditionalExpression c) { touch(c.getExpression(), s); touch(c.getThenExpression(), s); touch(c.getElseExpression(), s); return; }
    if (!(e instanceof ThisExpression || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof TypeLiteral || e instanceof SuperFieldAccess)) stop(s);
  }
  /** A field or a method of an object that may be missing. */
  private void through(Expression on, Expression field, State s) {
    // The test for null stays in front of a field that is read behind it.
    if (on.resolveConstantExpressionValue() != null || Code.bare(on) instanceof ThisExpression || on instanceof Name name && !(name.resolveBinding() instanceof IVariableBinding) || field != null && Code.variable(field) instanceof IVariableBinding v && Modifier.isStatic(v.getModifiers())) return;
    String key = key(on); if (key != null && key.equals(checked)) kept = true; if (Code.own(on) instanceof IVariableBinding v && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getParent() instanceof Pattern) return; if (needed != null) { if (key == null || Code.variable(on) instanceof IVariableBinding v && v.isField()) stop(s); else if (!s.isThere(key)) needed.add(key); } else if (key == null || (open.contains(key) ? nested && used.putIfAbsent(key, on) instanceof Expression first && first != on : !s.isThere(key))) stop(s); if (key != null) s.isNull.put(key, false);
  }
}
