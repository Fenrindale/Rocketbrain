import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;

/** Everything that is known at one place of the code, on one way there. Never changes: whoever learns something gets a new state. */
final class ValueState {
  static final int LESS = 1, SAME = 2, MORE = 4, OTHER = LESS | MORE, EVERY = 7;

  private final Map<ValuePlace, ValueFact> facts; private final Map<Long, Integer> order;
  /** A way that only exists because a test left it open, for example null after "x instanceof String" failed. */
  final boolean isShaky;
  /** A cast that this way passed only because the value was null, or null. When the cast fails for all other values nobody counts on the code behind it. */
  final ASTNode cast;
  ValueState() { this(Map.of(), Map.of(), false, null); }
  private ValueState(Map<ValuePlace, ValueFact> facts, Map<Long, Integer> order, boolean isShaky, ASTNode cast) { this.facts = facts; this.order = order; this.isShaky = isShaky; this.cast = cast; }
  ValueState shaky() { return isShaky ? this : new ValueState(facts, order, true, cast); }
  /** Whether nobody comes here, because the cast before this fails: what is seen here only counts when it does so on all ways. The type of the cast stands for that. */
  boolean isOver() { return cast instanceof Type; }
  ValueState past(ASTNode c) { return cast != null ? this : new ValueState(facts, order, isShaky, c); }

  ValueFact fact(ValuePlace p) { if (p.kind != ValuePlace.Kind.SIZE) return facts.getOrDefault(p, p.usual); ValueRange r = fact(p.of).size; return ValueFact.of(r == null ? ValueRange.COUNT : r); }
  ValueFact fact(ValueItem v) { return v.place() == null ? v.fact() : fact(v.place()); }
  /** The same value, told apart from the place that had it: that one gets another. */
  ValueItem loose(ValueItem v) { return v.place() == null ? v : new ValueItem(fact(v)); }
  ValueState with(ValuePlace p, ValueFact f) {
    if (p.kind == ValuePlace.Kind.SIZE) return with(p.of, fact(p.of).sized(f.range)); if (f.equals(fact(p))) return this; Map<ValuePlace, ValueFact> all = new HashMap<>(facts); if (f.equals(p.usual)) all.remove(p); else all.put(p, f); return new ValueState(all, order, isShaky, cast);
  }

  // ---- how two places compare
  private static long key(ValuePlace a, ValuePlace b) { return a.number < b.number ? (long) a.number << 32 | b.number : (long) b.number << 32 | a.number; }
  private static int turned(int how) { return how & SAME | (how & LESS) << 2 | (how & MORE) >> 2; }
  private int known(ValuePlace a, ValuePlace b) { if (a == b) return SAME; Integer how = order.get(key(a, b)); return how == null ? EVERY : a.number < b.number ? how : turned(how); }
  private ValueState known(ValuePlace a, ValuePlace b, int how) { if (a == b || how == EVERY) return this; Map<Long, Integer> all = new HashMap<>(order); all.put(key(a, b), a.number < b.number ? how : turned(how)); return new ValueState(facts, all, isShaky, cast); }
  /** The same stream under all its names is used up. */
  ValueState frozen(ValueItem v) { if (v.place() == null) return this; ValueState out = with(v.place(), fact(v).frozen(true)); for (ValuePlace p : related(v.place())) if (known(v.place(), p) == SAME) out = out.with(p, out.fact(p).frozen(true)); return out; }
  private List<ValuePlace> related(ValuePlace p) { List<ValuePlace> out = new ArrayList<>(); if (order.isEmpty()) return out; for (Long k : order.keySet()) { int a = (int) (k >> 32), b = (int) (long) k; if (a == p.number || b == p.number) out.add(BY_NUMBER.get().get(a == p.number ? b : a)); } return out; }
  /** The places of the analysis that runs now, by their number. */
  static final ThreadLocal<List<ValuePlace>> BY_NUMBER = ThreadLocal.withInitial(ArrayList::new);

  /** What the comparisons so far say about two values, whatever their numbers are. */
  private int order(ValueItem a, ValueItem b) {
    if (a.near() != null && b.place() != null) return a.near() == b.place() ? a.how() : through(a.how(), known(a.near(), b.place())); if (b.near() != null && a.place() != null) return turned(order(b, a)); if (a.place() == null || b.place() == null) return EVERY;
    int how = known(a.place(), b.place()); if (how != SAME) for (ValuePlace c : related(a.place())) if (c != b.place()) how &= through(known(a.place(), c), known(c, b.place())); return how == EVERY && isPart(a.place(), b.place()) ? SAME : how;
  }
  /** "a.next" and "b.next" while a and b are the same. */
  private boolean isPart(ValuePlace p, ValuePlace q) { return p.of != null && q.of != null && p.kind == q.kind && p.what.equals(q.what) && (p.of == q.of || order(new ValueItem(p.of, null), new ValueItem(q.of, null)) == SAME); }
  /** The same part of the same object may be known under another name: "b = a" and then "a.next" and "b.next". A field of this class can change at any time: it only tells what it knew. */
  ValueState shared(ValuePlace p) {
    if (p == null || p.of == null || !p.of.isFixed && p.root().kind != ValuePlace.Kind.LOCAL) return this; for (ValuePlace o : related(p.of)) if (known(o, p.of) == SAME) for (ValuePlace q : facts.keySet()) if (q.of == o && q.kind == p.kind && q.what.equals(p.what)) { ValueItem own = new ValueItem(p, null); ValueState s = known(p, q) == SAME ? this : o.isFixed || p.root().kind == o.root().kind ? where(own, new ValueItem(q, null), SAME) : learn(own, fact(q)); if (s != null) return s; } return this;
  }
  /** What is known of the parts of an object. */
  List<ValuePlace> parts(ValuePlace of) { return facts.keySet().stream().filter(p -> p.of == of && (p.kind == ValuePlace.Kind.FIELD || p.kind == ValuePlace.Kind.ELEMENT || p.kind == ValuePlace.Kind.RESULT && p.isFixed)).toList(); }
  /** Another name for the same object. */
  ValuePlace twin(ValuePlace p, Predicate<ValuePlace> isGood) { for (ValuePlace o : related(p)) if (known(o, p) == SAME && isGood.test(o)) return o; return null; }
  /** What can hold between two values, as bits. */
  int between(ValueItem a, ValueItem b) {
    ValueFact x = fact(a), y = fact(b); int how = order(a, b); boolean isNumber = (x.range != null || x.isReal) && (y.range != null || y.isReal);
    if (isNumber && x.range != null && y.range != null) { if (x.range.low() >= y.range.high()) how &= ~LESS; if (x.range.high() <= y.range.low()) how &= ~MORE; if (x.range.meet(y.range).isEmpty()) how &= ~SAME; return how; }
    if (isNumber) { double lowX = x.isReal ? x.from : x.range.low(), highX = x.isReal ? x.to : x.range.high(), lowY = y.isReal ? y.from : y.range.low(), highY = y.isReal ? y.to : y.range.high(); if (lowX >= highY) how &= ~LESS; if (highX <= lowY) how &= ~MORE; if (highX < lowY || highY < lowX || lowY == highY && x.others.contains(lowY + 0.0) || lowX == highX && y.others.contains(lowX + 0.0)) how &= ~SAME; return how; }
    if (x.isNull() && y.isNull()) return SAME; if (x.isNull() && y.isThere() || x.isThere() && y.isNull()) return OTHER;
    if (x.constant != null && y.constant != null && x.isThere() && y.isThere()) return x.constant.equals(y.constant) ? SAME : OTHER; if (x.constant != null && y.others.contains(x.constant) || y.constant != null && x.others.contains(y.constant)) return OTHER;
    return (how & OTHER) != 0 ? how | OTHER : how;
  }
  private static int through(int ab, int bc) { return ab == SAME ? bc : bc == SAME ? ab : ab == EVERY || bc == EVERY ? EVERY : (ab & MORE) == 0 && (bc & MORE) == 0 ? (ab & SAME) != 0 && (bc & SAME) != 0 ? LESS | SAME : LESS : (ab & LESS) == 0 && (bc & LESS) == 0 ? (ab & SAME) != 0 && (bc & SAME) != 0 ? MORE | SAME : MORE : EVERY; }

  /** The state in which one of the given bits holds between two values, null when that cannot be. */
  ValueState where(ValueItem a, ValueItem b, int how) {
    int asked = how & order(a, b); how &= between(a, b); if (how == 0) return null; ValueFact x = fact(a), y = fact(b), x2 = x, y2 = y;
    if (x.range != null && y.range != null) {
      ValueRange m = x.range.cut(y.range, asked), n = m.isEmpty() ? m : y.range.cut(m, turned(asked)); if (x.range.isLooped() || y.range.isLooped()) how = asked; if (m.isEmpty() || n.isEmpty()) return null; x2 = x.ranged(m); y2 = y.ranged(n); if (how == SAME) { if (y.isThere()) x2 = x2.there(ValueFact.There.YES); if (x.isThere()) y2 = y2.there(ValueFact.There.YES); }
    } else if (x.isReal && (y.isReal || y.range != null) || y.isReal && x.range != null) {
      double lowX = x.isReal ? x.from : x.range.low(), highX = x.isReal ? x.to : x.range.high(), lowY = y.isReal ? y.from : y.range.low(), highY = y.isReal ? y.to : y.range.high();
      if ((how & MORE) == 0) { boolean less = (how & SAME) == 0; highX = Math.min(highX, less ? Math.nextDown(highY) : highY); lowY = Math.max(lowY, less ? Math.nextUp(lowX) : lowX); } if ((how & LESS) == 0) { boolean more = (how & SAME) == 0; lowX = Math.max(lowX, more ? Math.nextUp(lowY) : lowY); highY = Math.min(highY, more ? Math.nextDown(highX) : highX); }
      if (lowX > highX || lowY > highY) return null; if (x.isReal) x2 = x.between(lowX, highX, x.canBeNaN); if (y.isReal) y2 = y.between(lowY, highY, y.canBeNaN); if ((how & SAME) == 0) { if (x.isReal && lowY == highY) x2 = x2.unlike(lowY + 0.0); if (y.isReal && lowX == highX) y2 = y2.unlike(lowX + 0.0); }
    } else if (how == SAME) { x2 = x.meet(y); if (x2 == null) return null; y2 = x2; }
    else if ((how & SAME) == 0) { if (x.isNull()) y2 = y.there(ValueFact.There.YES); else if (y.isNull()) x2 = x.there(ValueFact.There.YES); if (y.constant != null) x2 = x2.unlike(y.constant); if (x.constant != null) y2 = y2.unlike(x.constant); }
    ValueState out = this; if (a.place() != null) out = out.with(a.place(), x2); if (b.place() != null) out = out.with(b.place(), y2); if (a.place() != null && b.place() != null) out = out.known(a.place(), b.place(), how); if (how == SAME) out = out.next(a, b).next(b, a);
    if (a.place() != null && x2 != x) out = out.spread(a.place()); if (out != null && b.place() != null && y2 != y) out = out.spread(b.place()); return out;
  }
  /** "a + 1 == b": then b is not a. */
  private ValueState next(ValueItem a, ValueItem b) { return a.place() != null || a.near() == null || b.place() == null || a.near() == b.place() ? this : known(b.place(), a.near(), a.how() & known(b.place(), a.near())); }
  private boolean isLooped(ValueItem v) { ValueRange r = fact(v).range; return r != null && r.isLooped(); }
  /** The next round of a loop begins: from here on its numbers can be all they can become. */
  ValueState looped() { ValueState out = this; for (Map.Entry<ValuePlace, ValueFact> e : facts.entrySet()) { ValueFact f = e.getValue(); if (f.range != null && f.range.isLooped()) f = f.ranged(f.range.later()); if (f.size != null && f.size.isLooped()) f = f.sized(f.size.later()); if (f != e.getValue()) out = out.with(e.getKey(), f); } return out.thawed(); }
  /** Code that runs again, or at another time: nobody knows which streams are used up by then. */
  ValueState thawed() { ValueState out = this; for (Map.Entry<ValuePlace, ValueFact> e : facts.entrySet()) if (e.getValue().isFrozen && Code.isA(e.getKey().type, "java.util.stream.BaseStream")) out = out.with(e.getKey(), e.getValue().frozen(false)); return out; }
  /** Tells the places next to one what was learned about it. */
  private ValueState spread(ValuePlace p) {
    ValueState out = this; if (p.kind == ValuePlace.Kind.SIZE) { out = out.around(p); p = p.of; }
    if (p.kind == ValuePlace.Kind.REST && fact(p).range != null && fact(p.of).range != null) { ValueRange all = fact(p.of).range, some = all.dividing((Long) p.what, fact(p).range); if (some.isEmpty()) return null; if (!some.equals(all)) { out = out.with(p.of, fact(p.of).ranged(some)).around(p.of); } }
    return out == null ? null : out.around(p);
  }
  private ValueState around(ValuePlace p) {
    ValueState out = this; for (ValuePlace c : related(p)) {
      int how = out.known(c, p); ValueFact own = out.fact(p), f = out.fact(c); if (own.range != null && f.range != null) { ValueRange m = f.range.cut(own.range, how); if (m.isEmpty()) return null; if (!m.equals(f.range)) out = out.with(c, f = f.ranged(m)); }
      if (how == SAME) { ValueFact both = f.meet(own); if (both == null) return null; if (both.isNull() && !f.isNull()) both = both.there(ValueFact.There.HEARD); if (!f.isNull() && !both.equals(f)) out = out.with(c, both); }
    }
    return out;
  }
  /** One of two dates is later: it stays so, and turned around it says the same. Null when the other one is known to be later or the same. */
  ValueState ordered(ValueItem a, ValueItem b, int how) { return (order(a, b) & how) == 0 ? null : where(a, b, how); }
  /** The state in which more is known about a value, null when that cannot be. */
  ValueState learn(ValueItem v, ValueFact more) { ValueFact f = fact(v).meet(more); if (f == null) return null; if (v.place() == null) return this; ValueState out = with(v.place(), f); return out == this ? this : out.spread(v.place()); }

  // ---- changes
  /** A place gets a value. */
  ValueState write(ValuePlace p, ValueItem v) {
    ValueFact f = fact(v); ValuePlace from = v.place() == p ? null : v.place(); if (from != null && from.isFrom(p)) from = null; ValueState out = forget(q -> q != p && q.isFrom(p) || q == p || p.kind == ValuePlace.Kind.FIELD && q.isFrom(p) || p.kind == ValuePlace.Kind.FIELD && q.of != null && isBelow(q, p) || p.kind == ValuePlace.Kind.ELEMENT && q.kind == ValuePlace.Kind.ELEMENT && q.what.equals(p.what) && isLike(q, p.of, p.type) && !isAlias(q.of, p.of)); if (p.kind != ValuePlace.Kind.LOCAL) out = out.lost(ValuePlace::isOwnResult);
    ValueFact given = f; if (p.kind == ValuePlace.Kind.FIELD) for (ValuePlace q : Set.copyOf(out.facts.keySet())) if (isOneOf(q, p)) { out = out.forget(k -> k.of == q); out = out.free(q).with(q, out.fact(q).join(given)); } if (f.range == null && p.usual.range != null) f = f.ranged(p.usual.range); if (p.type != null && p.type.isPrimitive() && f.range != null) { ValueRange all = ValueRange.ofType(p.type.getName()); if (all != null) f = f.ranged(f.range.cast(all)); else if (Code.isFloating(p.type)) f = ValueFact.real(f.range.low(), f.range.high(), false); } Map<ValuePlace, ValueFact> all = new HashMap<>(out.facts); all.put(p, f); if (f.equals(p.usual)) all.remove(p); out = new ValueState(all, out.order, isShaky, cast); if (p.kind == ValuePlace.Kind.ELEMENT) for (ValuePlace q : Set.copyOf(out.facts.keySet())) if (q.kind == ValuePlace.Kind.ELEMENT && q.what.equals(p.what) && isAlias(q.of, p.of)) out = out.free(q).with(q, f);
    if (from != null) { ValueState was = out; if (f.canBeNaN && Code.isFloating(p.type)) return out; for (ValuePlace c : was.related(from)) if (c != p) out = out.known(p, c, was.known(from, c)); out = out.known(p, from, SAME); } else if (v.near() == p) { for (ValuePlace c : related(p)) { int how = known(p, c); if (v.how() == MORE && (how & LESS) == 0) out = out.known(p, c, MORE); } } else if (v.near() != null) out = out.known(p, v.near(), v.how()); return out;
  }
  /** Whether an element could be one of an array: of the same one, of an unknown one (null), or of another place that may have the same one. */
  private boolean isLike(ValuePlace element, ValuePlace array, ITypeBinding type) {
    if (element.of == array) return true; if (element.type != null && type != null && (element.type.isPrimitive() || type.isPrimitive()) && !element.type.isEqualTo(type)) return false;
    if (array == null) return !isKept(element.of); return isAlias(element.of, array) || !isKept(element.of) && !isKept(array) && (between(new ValueItem(element.of, null), new ValueItem(array, null)) & SAME) != 0;
  }
  private boolean isAlias(ValuePlace a, ValuePlace b) { return a != b && known(a, b) == SAME; }
  /** What is known about an element through another place that has the same array. */
  ValueFact twin(ValuePlace element) { for (ValuePlace q : facts.keySet()) if (q.kind == ValuePlace.Kind.ELEMENT && q.what.equals(element.what) && isAlias(q.of, element.of)) return fact(q); return fact(element); }
  /** Something was written to an array, and nobody knows to which element. */
  ValueState scattered(ValuePlace array, ITypeBinding type) { return forget(q -> q.kind == ValuePlace.Kind.ELEMENT && isLike(q, array, type)); }
  /** The same field of another object that may be this one. */
  private boolean isOneOf(ValuePlace q, ValuePlace p) { return q.kind == ValuePlace.Kind.FIELD && q.what == p.what && q != p && q.of != null && p.of != null && (between(new ValueItem(q.of, null), new ValueItem(p.of, null)) & SAME) != 0; }
  private boolean isBelow(ValuePlace q, ValuePlace p) { for (ValuePlace up = q.of; up != null; up = up.of) if (isOneOf(up, p)) return true; return false; }
  /** The same without the ways a place compares with others. */
  ValueState free(ValuePlace p) { Map<Long, Integer> left = new HashMap<>(); for (Map.Entry<Long, Integer> e : order.entrySet()) if ((int) (e.getKey() >> 32) != p.number && (int) (long) e.getKey() != p.number) left.put(e.getKey(), e.getValue()); return left.size() == order.size() ? this : new ValueState(facts, left, isShaky, cast); }
  /** Whether another way has something at a place, and is the same in everything else. */
  boolean isLike(ValueState o, ValuePlace p) {
    if (o.isShaky || o.fact(p).isNull()) return false; Predicate<ValuePlace> same = q -> q == p || fact(q).isNull() && o.between(new ValueItem(q, null), new ValueItem(p, null)) == SAME; ValueState a = forget(same), b = o.forget(same); return a.facts.equals(b.facts) && a.order.equals(b.order);
  }
  ValueState forget(Predicate<ValuePlace> gone) {
    Map<ValuePlace, ValueFact> all = null; for (ValuePlace p : facts.keySet()) if (gone.test(p)) { if (all == null) all = new HashMap<>(facts); all.remove(p); } Map<Long, Integer> left = null; List<ValuePlace> by = BY_NUMBER.get();
    for (Long k : order.keySet()) if (gone.test(by.get((int) (k >> 32))) || gone.test(by.get((int) (long) k))) { if (left == null) left = new HashMap<>(order); left.remove(k); } return all == null && left == null ? this : new ValueState(all == null ? facts : all, left == null ? order : left, isShaky, cast);
  }
  /** Other code may have changed some places. Who saw that something is there which can be missing knows better than the declaration: nobody is told to ask again. */
  ValueState lost(Predicate<ValuePlace> gone) { ValueState out = forget(gone); for (Map.Entry<ValuePlace, ValueFact> e : facts.entrySet()) { ValuePlace p = e.getKey(); if (p.usual.there == ValueFact.There.MAYBE && !e.getValue().isNull() && e.getValue().there != ValueFact.There.MAYBE && gone.test(p)) out = out.with(p, p.usual.there(ValueFact.There.OPEN)); } return out; }
  /** Other code ran: what it can reach may have another value now. */
  ValueState called() { return resized(lost(p -> !p.isFixed && !isKept(p))); }
  /** The same for code that runs some time later: there nobody has seen anything yet. */
  ValueState later() { return resized(forget(p -> !p.isFixed && !isKept(p))); }
  private ValueState resized(ValueState out) {
    for (Map.Entry<ValuePlace, ValueFact> e : out.facts.entrySet()) if (e.getValue().size != null && !isKept(e.getKey()) && !isFixed(e.getKey(), e.getValue())) out = out.with(e.getKey(), e.getValue().sized(null)); return out;
  }
  /** An object that nobody else knows was changed: its methods may give something else now. */
  ValueState changed(ValuePlace object) { return lost(p -> p != object && p.isResult() && p.isFrom(object)); }
  /** A collection changed: others that could be the same one may have another size now. */
  ValueState resized(ValuePlace changed) {
    if (changed == null) return this; ValueState out = this; boolean isOwn = isKept(changed); for (Map.Entry<ValuePlace, ValueFact> e : facts.entrySet()) if (e.getKey() != changed && e.getValue().size != null && (isAlias(e.getKey(), changed) || !isOwn && !isKept(e.getKey())) && !isFixed(e.getKey(), e.getValue())) out = out.with(e.getKey(), e.getValue().sized(null)); return out;
  }
  /** Whether a size stays as it is: that of a text, an Optional, or a collection that nobody can change. */
  private static boolean isFixed(ValuePlace p, ValueFact f) { return hasFixedSize(p.type) || f.isFrozen && p.kind != ValuePlace.Kind.VIEW; }
  private boolean isKept(ValuePlace p) { for (ValuePlace up = p; up != null; up = up.of) if ((up.kind == ValuePlace.Kind.LOCAL || up.kind == ValuePlace.Kind.THIS) && fact(up).isOwn) return true; return false; }
  /** So many things are in a collection now, whatever its name is. */
  ValueState counted(ValuePlace of, ValueRange size) { ValueState out = with(of, fact(of).sized(size)); for (ValuePlace p : related(of)) if (isAlias(p, of)) out = out.with(p, out.fact(p).sized(size)); return out; }
  static boolean hasFixedSize(ITypeBinding t) { return t == null || t.isArray() || Code.is(t, "java.lang.String", "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble"); }
  Set<ValuePlace> places() { return facts.keySet(); }

  // ---- several states
  ValueState join(ValueState o) {
    Map<ValuePlace, ValueFact> all = new HashMap<>(); for (ValuePlace p : facts.keySet()) { ValueFact f = both(p, o); if (!f.equals(p.usual)) all.put(p, f); } for (ValuePlace p : o.facts.keySet()) if (!facts.containsKey(p)) { ValueFact f = both(p, o); if (!f.equals(p.usual)) all.put(p, f); }
    Map<Long, Integer> both = new HashMap<>(); for (Map.Entry<Long, Integer> e : order.entrySet()) { Integer how = o.order.get(e.getKey()); if (how == null) { List<ValuePlace> by = BY_NUMBER.get(); ValueItem a = new ValueItem(by.get((int) (e.getKey() >> 32)), null), b = new ValueItem(by.get((int) (long) e.getKey()), null); how = o.isLooped(a) || o.isLooped(b) ? o.order(a, b) : o.between(a, b); } how |= e.getValue(); if (how != EVERY) both.put(e.getKey(), how); }
    return new ValueState(all, both, isShaky && o.isShaky, cast == o.cast ? cast : null).parted(this).parted(o);
  }
  /** Two names had the same object in a state that became a part of this one: now nobody knows, so none of them has it alone. */
  private ValueState parted(ValueState was) { ValueState out = this; for (Map.Entry<Long, Integer> e : was.order.entrySet()) if (e.getValue() == SAME && order.getOrDefault(e.getKey(), EVERY) != SAME) out = out.alone((int) (e.getKey() >> 32)).alone((int) (long) e.getKey()); return out; }
  private ValueState alone(int number) { ValuePlace p = BY_NUMBER.get().get(number); return fact(p).isOwn ? with(p, fact(p).own(false)) : this; }
  /** An object is known to others from now on, whatever its names are. */
  ValueState shared(ValueItem v) { if (v.place() == null) return this; ValuePlace root = v.place().root(); ValueState out = alone(root.number); for (ValuePlace p : related(root)) if (isAlias(p, root)) out = out.alone(p.number); return out; }
  /** A null that is not sure says no more than that anything is possible. */
  private ValueFact both(ValuePlace p, ValueState o) { ValueFact a = fact(p), b = o.fact(p), f = a.join(b); return f.there == ValueFact.There.MAYBE && (a.isNull() && isShaky && b.there != ValueFact.There.MAYBE || b.isNull() && o.isShaky && a.there != ValueFact.There.MAYBE) ? f.there(ValueFact.There.OPEN) : f; }
  /** Whether everything that is possible here is possible in another state too. */
  boolean isIn(ValueState o) { if (o.isShaky && !isShaky || o.cast != null && o.cast != cast) return false; for (ValuePlace p : o.facts.keySet()) if (!fact(p).join(o.fact(p)).equals(o.fact(p))) return false; for (ValuePlace p : facts.keySet()) if (!o.facts.containsKey(p) && !fact(p).join(p.usual).equals(p.usual)) return false; for (Map.Entry<Long, Integer> e : o.order.entrySet()) { Integer own = order.get(e.getKey()); if (own == null || (own | e.getValue()) != e.getValue()) return false; } return o.parted(this) == o; }
  /** The number of places that differ. */
  int distance(ValueState o) { int n = order.equals(o.order) ? 0 : 1; for (ValuePlace p : facts.keySet()) if (!fact(p).equals(o.fact(p))) n++; for (ValuePlace p : o.facts.keySet()) if (!facts.containsKey(p)) n++; return n; }
  /** Numbers that grew from one round of a loop to the next have no bound any more. */
  ValueState wider(ValueState before) { ValueState out = this; for (ValuePlace p : facts.keySet()) { ValueFact f = fact(p), old = before.fact(p); if (f.range != null && old.range != null && !f.range.equals(old.range)) out = out.with(p, f.ranged(f.range.wider(old.range, p.usual.range))); else if (f.size != null && !f.size.equals(old.size)) out = out.with(p, f.sized(null)); } return out; }
  @Override public boolean equals(Object o) { return this == o || o instanceof ValueState s && isShaky == s.isShaky && cast == s.cast && facts.equals(s.facts) && order.equals(s.order); }
  @Override public int hashCode() { return facts.hashCode() * 31 + order.hashCode(); }
  @Override public String toString() { StringBuilder out = new StringBuilder(isShaky ? "~" : ""); facts.forEach((p, f) -> out.append(p.what instanceof IBinding b ? b.getName() : p.kind).append(": ").append(f).append("; ")); return out + (order.isEmpty() ? "" : order.toString()); }
}
