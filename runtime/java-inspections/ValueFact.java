import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What is known about one value. Never changes: every new piece of knowledge gives a new object. */
final class ValueFact {
  /** Whether a value is there. MAYBE: somebody says that null is possible. OPEN: nobody says anything. HEARD: null, because another name for the same value was compared with null. */
  enum There { OPEN, MAYBE, YES, NULL, HEARD }
  static final ValueFact ANY = new ValueFact(There.OPEN), SOME = new ValueFact(There.YES), NULLABLE = new ValueFact(There.MAYBE), NOTHING = new ValueFact(There.NULL);
  static final ValueFact TRUE = new ValueFact(ValueRange.YES), FALSE = new ValueFact(ValueRange.NO);

  final There there;
  /** The numbers it can be, 0 and 1 for false and true. null: no whole number, or not known to be one. */
  final ValueRange range;
  /** The same for float and double. */
  final double from, to; final boolean isReal, canBeNaN;
  /** A text, an enum constant or a class that it is, and those that it is not. */
  final Object constant; final Set<Object> others;
  /** Types it has, types it hasn't, and whether it is exactly of the first type and not of a subclass. */
  final List<ITypeBinding> is, isNot; final boolean isExact;
  /** The length of a text or an array, the size of a collection, 1 for an Optional with a value. */
  final ValueRange size;
  /** A collection that, on one way at least, cannot change; an object that nobody else knows. */
  final boolean isFrozen, isOwn;

  private ValueFact(There there) { this(there, null, 0, 0, false, false, null, Set.of(), List.of(), List.of(), false, null, false, false); }
  private ValueFact(ValueRange range) { this(There.YES, range, 0, 0, false, false, null, Set.of(), List.of(), List.of(), false, null, false, false); }
  private ValueFact(There there, ValueRange range, double from, double to, boolean isReal, boolean canBeNaN, Object constant, Set<Object> others, List<ITypeBinding> is, List<ITypeBinding> isNot, boolean isExact, ValueRange size, boolean isFrozen, boolean isOwn) {
    this.there = there; this.range = range; this.from = from; this.to = to; this.isReal = isReal; this.canBeNaN = canBeNaN; this.constant = constant; this.others = others; this.is = is; this.isNot = isNot; this.isExact = isExact; this.size = size; this.isFrozen = isFrozen; this.isOwn = isOwn;
  }
  static ValueFact of(ValueRange range) { return range.equals(ValueRange.YES) ? TRUE : range.equals(ValueRange.NO) ? FALSE : new ValueFact(range); }
  static ValueFact of(boolean b) { return b ? TRUE : FALSE; }
  /** No number at all: nothing is equal to it, less or more. */
  static final ValueFact NAN = real(Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY, true);
  static ValueFact real(double n) { return Double.isNaN(n) ? NAN : real(n, n, false); }
  static ValueFact real(double from, double to, boolean canBeNaN) { return new ValueFact(There.YES, null, from, to, true, canBeNaN, null, Set.of(), List.of(), List.of(), false, null, false, false); }
  static ValueFact text(String s) { return constant(s).sized(ValueRange.of(s.length())); }
  static ValueFact constant(Object o) { return new ValueFact(There.YES, null, 0, 0, false, false, o, Set.of(), List.of(), List.of(), false, null, false, false); }
  /** What a type alone says. */
  static ValueFact of(ITypeBinding t) {
    if (t == null) return ANY; if (!t.isPrimitive()) { ValueRange r = Code.isBox(t) ? ValueRange.ofType(t.getName()) : null; return Code.is(t, "java.lang.Double", "java.lang.Float") ? new ValueFact(There.OPEN, null, Double.NEGATIVE_INFINITY, Double.POSITIVE_INFINITY, true, true, null, Set.of(), List.of(), List.of(), false, null, false, false) : r == null ? ANY : new ValueFact(There.OPEN, r, 0, 0, false, false, null, Set.of(), List.of(), List.of(), false, null, false, false); }
    ValueRange r = ValueRange.ofType(t.getName()); return r != null ? new ValueFact(r) : Code.isFloating(t) ? real(Double.NEGATIVE_INFINITY, Double.POSITIVE_INFINITY, true) : SOME;
  }
  /** The value of a constant expression. */
  static ValueFact ofConstant(Object o) { return o instanceof Boolean b ? of(b) : o instanceof Character c ? of(ValueRange.of(c)) : o instanceof Double || o instanceof Float ? real(((Number) o).doubleValue()) : o instanceof Number n ? of(ValueRange.of(n.longValue())) : o instanceof String s ? text(s) : SOME; }

  /** What a field of a type is before anything gave it a value. */
  static ValueFact empty(ITypeBinding t) { return !t.isPrimitive() ? NOTHING : Code.isPrimitive(t, "boolean") ? FALSE : Code.isWhole(t) || Code.isPrimitive(t, "char") ? of(ValueRange.NO) : real(0, 0, false); }
  ValueFact there(There t) { return t == there ? this : new ValueFact(t, range, from, to, isReal, canBeNaN, constant, others, is, isNot, isExact, size, isFrozen, isOwn); }
  /** The same as an object: nobody looks into a Boolean or an Integer. */
  ValueFact boxed() { return range == null ? there(There.YES) : ANY.there(There.YES); }
  ValueFact ranged(ValueRange r) { return Objects.equals(r, range) ? this : new ValueFact(there, r, from, to, isReal, canBeNaN, constant, others, is, isNot, isExact, size, isFrozen, isOwn); }
  ValueFact between(double a, double b, boolean nan) { return new ValueFact(there, range, a, b, true, nan, constant, others, is, isNot, isExact, size, isFrozen, isOwn); }
  ValueFact sized(ValueRange s) { return Objects.equals(s, size) ? this : new ValueFact(there, range, from, to, isReal, canBeNaN, constant, others, is, isNot, isExact, s, isFrozen, isOwn); }
  ValueFact named(Object c) { return new ValueFact(There.YES, range, from, to, isReal, canBeNaN, c, Set.of(), is, isNot, isExact, c instanceof String s ? ValueRange.of(s.length()) : size, isFrozen, isOwn); }
  ValueFact unlike(Object c) { if (others.contains(c)) return this; Set<Object> all = new java.util.HashSet<>(others); all.add(c); return new ValueFact(there, range, from, to, isReal, canBeNaN, constant, Set.copyOf(all), is, isNot, isExact, size, isFrozen, isOwn); }
  ValueFact typed(ITypeBinding t, boolean exact) {
    if (t == null || !exact && Code.is(t, "java.lang.Object") || !exact && is.stream().anyMatch(own -> isKind(own, t))) return this; List<ITypeBinding> all = new ArrayList<>(List.of(t)); for (ITypeBinding own : is) if (!isKind(t, own)) all.add(own);
    return new ValueFact(there, range, from, to, isReal, canBeNaN, constant, others, List.copyOf(all), isNot, exact || isExact, size, isFrozen, isOwn);
  }
  ValueFact unlike(ITypeBinding t) { if (isNot.stream().anyMatch(own -> isKind(t, own))) return this; List<ITypeBinding> all = new ArrayList<>(isNot); all.add(t); return new ValueFact(there, range, from, to, isReal, canBeNaN, constant, others, is, List.copyOf(all), isExact, size, isFrozen, isOwn); }
  ValueFact frozen(boolean f) { return f == isFrozen ? this : new ValueFact(there, range, from, to, isReal, canBeNaN, constant, others, is, isNot, isExact, size, f, isOwn); }
  ValueFact own(boolean o) { return o == isOwn ? this : new ValueFact(there, range, from, to, isReal, canBeNaN, constant, others, is, isNot, isExact, size, isFrozen, o); }

  boolean isNull() { return there.compareTo(There.NULL) >= 0; }
  boolean isThere() { return there == There.YES; }
  /** true, false, or null when it can be both. */
  Boolean truth() { return range == null || !range.isOne() || isNull() ? null : range.low() != 0; }
  /** The one value it can be, null when there are more. */
  Object only() { return isNull() ? "null" : there != There.YES ? null : range != null && range.isOne() ? (Object) range.low() : isReal && from == to && !canBeNaN ? (Object) from : constant; }

  /** What is known when the value is one of two. */
  ValueFact join(ValueFact o) {
    if (equals(o)) return this; if (isNull() && o.isNull()) return NOTHING; if (isNull() && !o.isNull()) return o.there(There.MAYBE).own(false); if (o.isNull() && !isNull()) return there(There.MAYBE).own(false);
    There t = there == o.there ? there : there == There.MAYBE || o.there == There.MAYBE ? There.MAYBE : There.OPEN; boolean real = isReal && o.isReal; Set<Object> none = Set.copyOf(others.stream().filter(c -> o.others.contains(c) || o.constant != null && !c.equals(o.constant)).toList());
    if (constant != null) { ValueFact own = this; none = Set.copyOf(o.others.stream().filter(c -> !c.equals(own.constant)).toList()); }
    return new ValueFact(t, range == null || o.range == null ? null : range.join(o.range), real ? Math.min(from, o.from) : 0, real ? Math.max(to, o.to) : 0, real, canBeNaN || o.canBeNaN, constant != null && constant.equals(o.constant) ? constant : null, none,
      common(is, o.is, false), common(isNot, o.isNot, true), isExact && o.isExact && !is.isEmpty() && !o.is.isEmpty() && is.get(0).isEqualTo(o.is.get(0)), size == null || o.size == null ? null : size.join(o.size), isFrozen || o.isFrozen, isOwn && o.isOwn);
  }
  /** What both lists say: "a kind of List" and "a kind of ArrayList" are both a List. isNot: "no List" and "no ArrayList" are both no ArrayList. */
  private static List<ITypeBinding> common(List<ITypeBinding> a, List<ITypeBinding> b, boolean isNot) {
    if (a.isEmpty() || b.isEmpty()) return List.of(); if (a.equals(b)) return a; List<ITypeBinding> all = new ArrayList<>(); for (ITypeBinding t : a) if (b.stream().anyMatch(o -> isNot ? isKind(t, o) : isKind(o, t))) all.add(t);
    for (ITypeBinding t : b) if (all.stream().noneMatch(o -> o.isEqualTo(t)) && a.stream().anyMatch(o -> isNot ? isKind(t, o) : isKind(o, t))) all.add(t); return List.copyOf(all);
  }
  /** What is known when two facts are about the same value. null: that cannot be. */
  ValueFact meet(ValueFact o) {
    if (o == ANY || equals(o)) return this; if (this == ANY) return o; There t = there == There.OPEN || there == There.MAYBE && o.there != There.OPEN ? o.there : there;
    if (isNull() && o.there == There.YES || there == There.YES && o.isNull()) return null; if (isNull() || o.isNull()) return there == There.HEARD ? this : NOTHING; if (constant != null && (o.others.contains(constant) || o.constant != null && !o.constant.equals(constant)) || o.constant != null && others.contains(o.constant)) return null;
    ValueRange r = range == null ? o.range : o.range == null ? range : range.meet(o.range), s = size == null ? o.size : o.size == null ? size : size.meet(o.size); if (r != null && r.isEmpty() || s != null && s.isEmpty()) return null;
    double a = isReal && o.isReal ? Math.max(from, o.from) : isReal ? from : o.from, b = isReal && o.isReal ? Math.min(to, o.to) : isReal ? to : o.to; if ((isReal || o.isReal) && a > b) return null;
    ValueFact out = new ValueFact(t, r, a, b, isReal || o.isReal, isReal && o.isReal ? canBeNaN && o.canBeNaN : canBeNaN || o.canBeNaN, constant != null ? constant : o.constant, others, is, isNot, isExact, s, isFrozen || o.isFrozen, isOwn && o.isOwn);
    for (Object c : o.others) out = out.unlike(c); for (ITypeBinding k : o.is) out = out.typed(k, o.isExact && k == o.is.get(0)); for (ITypeBinding k : o.isNot) out = out.unlike(k); return out;
  }

  // ---- types
  static boolean isKind(ITypeBinding t, ITypeBinding of) {
    if (t == null || of == null) return false; t = t.getErasure(); of = of.getErasure(); if (Code.is(of, "java.lang.Object") || t.isEqualTo(of)) return true; if (t.isArray()) return of.isArray() ? !t.getComponentType().isPrimitive() && !of.getComponentType().isPrimitive() && isKind(t.getComponentType(), of.getComponentType()) : Code.is(of, "java.lang.Cloneable", "java.io.Serializable"); return !of.isArray() && Code.isA(t, Code.name(of));
  }
  /** Whether no object can be of both types. */
  static boolean isApart(ITypeBinding a, ITypeBinding b) {
    a = a.getErasure(); b = b.getErasure(); if (isKind(a, b) || isKind(b, a) || a.isRecovered() || b.isRecovered()) return false; if (a.isArray() && b.isArray()) return a.getComponentType().isPrimitive() || b.getComponentType().isPrimitive() || isApart(a.getComponentType(), b.getComponentType()); if (a.isArray() || b.isArray()) return true;
    return !a.isInterface() && !b.isInterface() || Modifier.isFinal(a.getModifiers()) || Modifier.isFinal(b.getModifiers()) || a.isRecord() || b.isRecord();
  }
  /** Whether the value is of a type, apart from null: true, false, or null when that isn't known. */
  Boolean isOf(ITypeBinding declared, ITypeBinding asked) {
    if (asked == null) return null; if (declared != null && isKind(declared, asked)) return true; if (is.stream().anyMatch(own -> isKind(own, asked))) return true; if (constant instanceof String && !asked.isInterface()) return Code.is(asked, "java.lang.String", "java.lang.Object");
    if (isNot.stream().anyMatch(own -> isKind(asked, own)) || is.stream().anyMatch(own -> isApart(own, asked)) || declared != null && !declared.isPrimitive() && isApart(declared, asked) || isExact && !is.isEmpty()) return false; return null;
  }

  @Override public boolean equals(Object o) {
    return this == o || o instanceof ValueFact f && there == f.there && isReal == f.isReal && canBeNaN == f.canBeNaN && from == f.from && to == f.to && isExact == f.isExact && isFrozen == f.isFrozen && isOwn == f.isOwn && Objects.equals(range, f.range) && Objects.equals(size, f.size) && Objects.equals(constant, f.constant) && others.equals(f.others) && isSame(is, f.is) && isSame(isNot, f.isNot);
  }
  private static boolean isSame(List<ITypeBinding> a, List<ITypeBinding> b) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!a.get(i).isEqualTo(b.get(i))) return false; return true; }
  @Override public int hashCode() { return Objects.hash(there, range, from, to, constant, others, is.size(), isNot.size(), size, isExact); }
  @Override public String toString() { return there + (range == null ? "" : " " + range) + (isReal ? " " + from + ".." + to : "") + (constant == null ? "" : " =" + constant) + (others.isEmpty() ? "" : " not " + others) + (is.isEmpty() ? "" : " is " + is.stream().map(ITypeBinding::getName).toList()) + (isNot.isEmpty() ? "" : " isn't " + isNot.stream().map(ITypeBinding::getName).toList()) + (size == null ? "" : " size " + size) + (isOwn ? " own" : "") + (isFrozen ? " frozen" : ""); }
}
