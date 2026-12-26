import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** The whole numbers a value can be: ranges that don't touch, in their order. A number that a loop changes also knows what it can be in later rounds. Never changes. */
final class ValueRange {
  static final ValueRange NONE = new ValueRange(), INT = of(Integer.MIN_VALUE, Integer.MAX_VALUE), LONG = of(Long.MIN_VALUE, Long.MAX_VALUE), COUNT = of(0, Integer.MAX_VALUE), BOTH = of(0, 1), YES = of(1, 1), NO = of(0, 0);
  private static final int MOST = 12;
  private final long[] ends; private final ValueRange later;
  /** Which of the 64 patterns that the last six bits of a number can have are possible: "x & 4" or "x * 2" leave some of them out. */
  private final long bits; private static final long ALL = -1, EVEN = 0x5555555555555555L;
  private ValueRange(long... ends) { this(null, ALL, ends); }
  private ValueRange(ValueRange later, long bits, long... ends) { this.ends = ends; this.later = later; this.bits = bits; }
  /** The same numbers now, and others after some more rounds. */
  ValueRange later(ValueRange then) { return then == null || then.isEmpty() || Arrays.equals(then.ends, ends) && then.bits == bits ? now() : new ValueRange(then.now(), bits, ends); }
  ValueRange later() { return later == null ? this : later; }
  boolean isLooped() { return later != null; }
  static ValueRange of(long from, long to) { return from > to ? NONE : new ValueRange(from, to); }
  static ValueRange of(long one) { return of(one, one); }
  /** All values of a type, null for a type without whole numbers. */
  static ValueRange ofType(String type) { return switch (type) { case "int", "Integer" -> INT; case "long", "Long" -> LONG; case "short", "Short" -> of(Short.MIN_VALUE, Short.MAX_VALUE); case "byte", "Byte" -> of(Byte.MIN_VALUE, Byte.MAX_VALUE); case "char", "Character" -> of(0, 65535); case "boolean", "Boolean" -> BOTH; default -> null; }; }

  boolean isEmpty() { return ends.length == 0; }
  boolean isOne() { return ends.length == 2 && ends[0] == ends[1]; }
  long low() { return ends[0]; }
  long high() { return ends[ends.length - 1]; }
  boolean has(long n) { if (!fits(bits, n)) return false; for (int i = 0; i < ends.length; i += 2) if (n >= ends[i] && n <= ends[i + 1]) return true; return false; }
  boolean has(ValueRange other) { return other.isEmpty() || now().meet(other.now()).equals(other.now()); }
  @Override public boolean equals(Object o) { return this == o || o instanceof ValueRange r && bits == r.bits && Arrays.equals(ends, r.ends) && (later == null ? r.later == null : later.equals(r.later)); }
  @Override public int hashCode() { return Arrays.hashCode(ends); }
  @Override public String toString() { return Arrays.toString(ends) + (bits == ALL ? "" : "&" + Long.toHexString(bits)) + (later == null ? "" : "~" + later); }

  ValueRange meet(ValueRange other) {
    if (this == other) return this; if (later != null || other.later != null) return now().meet(other.now()).later(later().meet(other.later())); List<Long> all = new ArrayList<>();
    for (int i = 0; i < ends.length; i += 2) for (int k = 0; k < other.ends.length; k += 2) { long from = Math.max(ends[i], other.ends[k]), to = Math.min(ends[i + 1], other.ends[k + 1]); if (from <= to) { all.add(from); all.add(to); } }
    ValueRange out = new ValueRange(all.stream().mapToLong(n -> n).toArray()); return (bits & other.bits) == ALL ? out : out.only(bits & other.bits);
  }
  private ValueRange now() { return later == null ? this : new ValueRange(null, bits, ends); }

  // ---- the last bits
  private static boolean fits(long bits, long n) { return (bits >>> (n & 63) & 1) != 0; }
  /** The patterns that the numbers have. */
  private long patterns() { if (bits != ALL) return bits; long all = 0; for (int i = 0; i < ends.length; i += 2) { long count = ends[i + 1] - ends[i]; if (count < 0 || count > 62) return ALL; for (long n = 0; n <= count; n++) all |= 1L << (ends[i] + n); } return all; }
  /** Without the numbers whose last bits are not among the given patterns. A few numbers stand alone. */
  private ValueRange only(long some) {
    if (later != null) return now().only(some).later(later.only(some)); some &= bits; if (some == ALL || isEmpty()) return this; if (some == 0) return NONE; List<Long> all = new ArrayList<>(), single = new ArrayList<>();
    for (int i = 0; i < ends.length; i += 2) {
      long from = ends[i], to = ends[i + 1]; while (from < to && !fits(some, from)) from++; while (to > from && !fits(some, to)) to--; if (!fits(some, from)) continue; all.add(from); all.add(to);
      long count = to - from; if (count < 0 || count > 64 * MOST) single = null; for (long n = 0; single != null && n <= count; n++) if (fits(some, from + n)) { single.add(from + n); if (single.size() > MOST) single = null; }
    }
    if (single != null) { ValueRange out = NONE; for (long n : single) out = out.join(of(n)); return out; } ValueRange plain = new ValueRange(all.stream().mapToLong(n -> n).toArray()); long own = plain.patterns(); return (own & some) == own ? plain : new ValueRange(null, own & some, plain.ends);
  }
  /** The numbers whose rest is one of the given ones, when they are divided by a power of two. */
  ValueRange dividing(long by, ValueRange rest) {
    by = Math.abs(by); if (by > 64 || Long.bitCount(by) != 1 || rest.isEmpty() || rest.later != null) return this; long some = 0; for (int n = 0; n < 64; n++) if (rest.has(n % by) || n % by != 0 && rest.has(n % by - by)) some |= 1L << n;
    ValueRange out = rest.low() > 0 ? atLeast(1) : rest.high() < 0 ? atMost(-1) : this; return out.only(some);
  }
  /** What a loop makes of a number that it changes by the same amount again and again: steps of two, six or ten keep it even or odd. The later rounds can give all of a type. */
  ValueRange looped(String sign, ValueRange before, ValueRange by, ValueRange type) {
    if (!by.isOne()) return later(type); if (sign.equals("*") || sign.equals("<<")) return later(type.only(patterns(sign, type, by, type))); if (by.low() % 4 != 2 && by.low() % 4 != -2) return later(type); long is = before.patterns(); if ((is & EVEN) != 0 && (is & ~EVEN) != 0) return later(type); long some = (is & EVEN) != 0 ? EVEN : ~EVEN; return only(some).later(type.only(some));
  }
  /** All numbers of a type, when a number grew from one round of a loop to the next. */
  ValueRange wider(ValueRange before, ValueRange type) { return type == null || bits != before.bits ? type : type.only(bits); }
  /** The patterns of a result, when one of the numbers is known. Of a sum it only says whether it is even. */
  private static long patterns(String sign, ValueRange a, ValueRange b, ValueRange type) {
    if (!a.isOne() && !b.isOne()) return ALL; long x = a.patterns(), y = b.patterns(), all = 0; if (x == ALL && y == ALL) return ALL;
    switch (sign) {
      case "&": if (((a.isOne() ? a : b).low() & 63) == 0) return ALL; break; case "|", "^", "*", "<<": break;
      case "+", "-": { if (x != EVEN && x != ~EVEN) x = (x & EVEN) == 0 ? ~EVEN : (x & ~EVEN) == 0 ? EVEN : ALL; if (y != EVEN && y != ~EVEN) y = (y & EVEN) == 0 ? ~EVEN : (y & ~EVEN) == 0 ? EVEN : ALL; if (x == ALL || y == ALL) return ALL; return x == y ? EVEN : ~EVEN; }
      default: return ALL;
    }
    if (sign.equals("<<") && !b.isOne()) return ALL;
    for (int i = 0; i < 64; i++) if (fits(x, i)) for (int k = 0; k < 64; k++) if (fits(y, k)) all |= 1L << switch (sign) { case "&" -> i & k; case "|" -> i | k; case "^" -> i ^ k; case "*" -> i * k; case "+" -> i + k; case "-" -> i - k; default -> (b.low() & (type.equals(LONG) ? 63 : 31)) > 5 ? 0 : i << (b.low() & 7); }; return all;
  }
  /** The numbers that can compare with others in one of the given ways. */
  ValueRange cut(ValueRange other, int how) {
    if (later != null) return now().cut(other, how).later(later.cut(other, how)); if (isEmpty() || other.isEmpty()) return NONE; long by = (how & ValueState.SAME) == 0 ? 1 : 0; ValueRange out = this;
    if ((how & ValueState.MORE) == 0) { if (by == 1 && other.high() == Long.MIN_VALUE) return NONE; out = out.atMost(other.high() - by); } if ((how & ValueState.LESS) == 0) { if (by == 1 && other.low() == Long.MAX_VALUE) return NONE; out = out.atLeast(other.low() + by); } if (how == ValueState.SAME) out = out.meet(other); if (by == 1 && other.isOne()) out = out.without(other.low()); return out;
  }
  ValueRange join(ValueRange other) {
    if (isEmpty() || equals(other)) return other; if (other.isEmpty()) return this; if (later != null || other.later != null) return now().join(other.now()).later(later().join(other.later())); List<long[]> all = new ArrayList<>(); for (ValueRange r : List.of(this, other)) for (int i = 0; i < r.ends.length; i += 2) all.add(new long[] { r.ends[i], r.ends[i + 1] });
    all.sort((a, b) -> Long.compare(a[0], b[0])); List<long[]> out = new ArrayList<>();
    for (long[] one : all) { long[] last = out.isEmpty() ? null : out.get(out.size() - 1); if (last != null && (last[1] == Long.MAX_VALUE || one[0] <= last[1] + 1)) last[1] = Math.max(last[1], one[1]); else out.add(one); }
    ValueRange both = out.size() > MOST ? of(out.get(0)[0], out.get(out.size() - 1)[1]) : new ValueRange(out.stream().flatMapToLong(Arrays::stream).toArray()); return bits == ALL && other.bits == ALL ? both : both.only(patterns() | other.patterns());
  }
  /** Without one number. When it was one of those that "x % 2 == 0" allows, nothing but the ranges is left of that. */
  ValueRange without(long n) { if (later == null && bits != ALL && has(n)) return n > low() && n < high() ? atMost(n - 1).loose().join(n % 2 == 0 ? atLeast(n + 1).loose() : loose().atLeast(n + 1)) : meet(n == low() ? of(n + 1, high()) : of(low(), n - 1)); return meet(join(n == Long.MIN_VALUE ? NONE : of(Long.MIN_VALUE, n - 1), n == Long.MAX_VALUE ? NONE : of(n + 1, Long.MAX_VALUE))); }
  private ValueRange loose() { return bits == ALL ? this : new ValueRange(null, ALL, ends); }
  private static ValueRange join(ValueRange a, ValueRange b) { return a.join(b); }
  ValueRange atLeast(long n) { return meet(of(n, Long.MAX_VALUE)); }
  ValueRange atMost(long n) { return meet(of(Long.MIN_VALUE, n)); }

  /** The result of an operation, for the numbers of a type. Where it could leave the type, any number of it is possible. */
  static ValueRange of(String sign, ValueRange a, ValueRange b, ValueRange type) {
    if (a.later != null || b.later != null) return of(sign, a.now(), b.now(), type).later(of(sign, a.later(), b.later(), type)); if (a.isEmpty() || b.isEmpty()) return type; if (a.isOne() && b.isOne()) { Long exact = exact(sign, a.low(), b.low(), type); return exact == null ? type : of(exact); }
    ValueRange out = plain(sign, a, b, type); return sign.equals("%") ? rest(a, b, out) : out.only(patterns(sign, a, b, type));
  }
  /** "x * 2 % 2": the last bits say more about the rest. */
  private static ValueRange rest(ValueRange a, ValueRange b, ValueRange out) {
    if (a.bits == ALL || !b.isOne() || Long.bitCount(Math.abs(b.low())) != 1 || Math.abs(b.low()) > MOST) return out; ValueRange all = NONE; int by = (int) Math.abs(b.low()); for (int n = 0; n < 64; n++) if (fits(a.bits, n)) { if (a.high() >= 0) all = all.join(of(n % by)); if (a.low() < 0) all = all.join(of(n % by == 0 ? 0 : n % by - by)); } return out.meet(all);
  }
  private static ValueRange plain(String sign, ValueRange a, ValueRange b, ValueRange type) {
    try {
      switch (sign) {
        case "+", "-": {
          if (a.ends.length * b.ends.length > 48) { a = of(a.low(), a.high()); b = of(b.low(), b.high()); } boolean plus = sign.equals("+"); ValueRange all = NONE;
          for (int i = 0; i < a.ends.length; i += 2) for (int k = 0; k < b.ends.length; k += 2) all = all.join(around(plus ? Math.addExact(a.ends[i], b.ends[k]) : Math.subtractExact(a.ends[i], b.ends[k + 1]), plus ? Math.addExact(a.ends[i + 1], b.ends[k + 1]) : Math.subtractExact(a.ends[i + 1], b.ends[k]), type)); return all;
        }
        case "*": { long[] all = { Math.multiplyExact(a.low(), b.low()), Math.multiplyExact(a.low(), b.high()), Math.multiplyExact(a.high(), b.low()), Math.multiplyExact(a.high(), b.high()) }; Arrays.sort(all); return fitting(all[0], all[3], type); }
        case "/": { if (a.equals(NO)) return NO; if (!b.isOne() || b.low() <= 0) return type; return fitting(a.low() / b.low(), a.high() / b.low(), type); }
        case "%": { if (b.has(0) || b.low() == Long.MIN_VALUE) { b = b.without(0); if (b.isEmpty() || b.low() == Long.MIN_VALUE) return type; } long most = Math.max(Math.abs(b.low()), Math.abs(b.high())) - 1; return of(a.low() >= 0 ? 0 : Math.max(-most, a.low()), a.high() <= 0 ? 0 : Math.min(most, a.high())); }
        case "&": { if (a.low() < 0 && b.low() < 0) return type; long most = a.low() < 0 ? b.high() : b.low() < 0 ? a.high() : Math.min(a.high(), b.high()); return of(0, most); }
        case "|", "^": { if (a.low() < 0 || b.low() < 0) return type; long most = Long.highestOneBit(Math.max(a.high(), b.high())); return of(sign.equals("|") ? Math.max(a.low(), b.low()) : 0, most == 0 ? 0 : most > Long.MAX_VALUE / 2 ? Long.MAX_VALUE : 2 * most - 1).meet(type); }
        case "<<": { long n = b.isOne() ? b.low() & (type.equals(LONG) ? 63 : 31) : 63; return n > 61 ? type : plain("*", a, of(1L << n), type); }
        case ">>", ">>>": { if (!b.isOne()) return a.low() >= 0 ? of(0, a.high()) : sign.equals(">>") ? of(a.low(), Math.max(-1, a.high())) : type; long n = b.low() & (type.equals(LONG) ? 63 : 31); if (a.low() >= 0) return of(a.low() >> n, a.high() >> n); if (sign.equals(">>")) return of(a.low() >> n, a.high() >> n); return n == 0 ? type : of(0, type.equals(LONG) ? -1L >>> n : 0xFFFFFFFFL >>> n); }
        default: return type;
      }
    } catch (ArithmeticException e) { return type; }
  }
  /** Whether a sum always stays in its type. */
  boolean fits(String sign, ValueRange by, ValueRange type) { try { boolean plus = sign.equals("+"); return Math.addExact(low(), plus ? by.low() : Math.negateExact(by.high())) >= type.low() && Math.addExact(high(), plus ? by.high() : Math.negateExact(by.low())) <= type.high(); } catch (ArithmeticException e) { return false; } }
  /** What runs over one end of an int comes back at the other. */
  private static ValueRange around(long from, long to, ValueRange type) { long all = type.high() - type.low() + 1; if (all <= 0 || from >= type.low() && to <= type.high()) return of(from, to); if (to - from + 1 >= all) return type; if (from > type.high()) return of(from - all, to - all); if (to < type.low()) return of(from + all, to + all); return from < type.low() ? of(type.low(), to).join(of(from + all, type.high())) : of(from, type.high()).join(of(type.low(), to - all)); }
  private static ValueRange fitting(long from, long to, ValueRange type) { return from < type.low() || to > type.high() ? type : of(from, to); }
  private static Long exact(String sign, long a, long b, ValueRange type) {
    boolean wide = type.equals(LONG); if ((sign.equals("/") || sign.equals("%")) && b == 0) return null;
    long n = switch (sign) { case "+" -> a + b; case "-" -> a - b; case "*" -> a * b; case "/" -> a / b; case "%" -> a % b; case "&" -> a & b; case "|" -> a | b; case "^" -> a ^ b; case "<<" -> wide ? a << b : (int) a << b; case ">>" -> wide ? a >> b : (int) a >> b; case ">>>" -> wide ? a >>> b : (int) a >>> b; default -> Long.MIN_VALUE; };
    if (n == Long.MIN_VALUE && !wide && "+-*/%&|^<<>>>".indexOf(sign) < 0) return null; return wide ? n : (long) (int) n;
  }
  /** The numbers after a cast. */
  ValueRange cast(ValueRange type) {
    if (later != null) return now().cast(type).later(later.cast(type)); if (type.has(this)) return this; long all = type.high() - type.low() + 1; if (all <= 0) return type; ValueRange out = NONE;
    for (int i = 0; i < ends.length; i += 2) { long by = Math.floorDiv(ends[i] - type.low(), all) * all; if (ends[i] < type.low() - all * 4 || ends[i + 1] > type.high() + all * 4) { if (!isOne()) return type.only(bits); long n = ends[i] & all - 1; return of(n > type.high() ? n - all : n); } out = out.join(around(ends[i] - by, ends[i + 1] - by, type)); } return out.only(bits);
  }
  ValueRange negated(ValueRange type) { if (later != null) return of("-", NO, this, type); ValueRange out = NONE; for (int i = 0; i < ends.length; i += 2) { long from = ends[i]; if (from == type.low()) out = out.join(of(from)); out = out.join(of(-ends[i + 1], from == type.low() ? -(from + 1) : -from)); } return out.only(patterns("-", NO, this, type)); }
}
