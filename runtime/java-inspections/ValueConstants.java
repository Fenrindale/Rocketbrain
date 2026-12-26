import java.lang.reflect.InvocationTargetException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Works out methods for texts and numbers whose object and arguments are all known. */
final class ValueConstants {
  private ValueConstants() {}
  private static final Map<String, Class<?>> OWNERS = Map.of("java.lang.String", String.class, "java.lang.Math", Math.class, "java.lang.Integer", Integer.class, "java.lang.Long", Long.class, "java.lang.Short", Short.class, "java.lang.Byte", Byte.class, "java.lang.Double", Double.class, "java.lang.Float", Float.class, "java.lang.Boolean", Boolean.class);
  private static final Map<String, Class<?>> TYPES = Map.of("int", int.class, "long", long.class, "short", short.class, "byte", byte.class, "char", char.class, "boolean", boolean.class, "double", double.class, "float", float.class, "java.lang.String", String.class, "java.lang.CharSequence", CharSequence.class);
  private static final Set<String> TEXTS = Set.of("charAt", "codePointAt", "indexOf", "lastIndexOf", "isBlank", "contains", "startsWith", "endsWith", "equalsIgnoreCase", "compareTo", "substring", "subSequence", "trim", "strip", "replace", "toString", "valueOf");
  private static final Set<String> NUMBERS = Set.of("toString", "toHexString", "parseInt", "parseLong", "parseBoolean", "parseDouble", "parseFloat", "compare", "max", "min", "sum", "logicalAnd", "logicalOr", "logicalXor", "isNaN", "abs", "sqrt", "pow", "cbrt", "toIntExact", "addExact", "subtractExact", "multiplyExact");
  /** What a method throws for its values. */
  static final Object FAILS = new Object();

  /** The result of a method, FAILS, or null when something about the call isn't known. */
  static Object of(IMethodBinding m, ValueFact on, List<ValueFact> given) {
    Class<?> owner = OWNERS.get(Code.name(m.getDeclaringClass())); if (owner == null || !(owner == String.class ? TEXTS : NUMBERS).contains(m.getName()) || m.getName().equals("replace") && m.getParameterTypes()[0].isPrimitive() || given.size() != m.getParameterTypes().length) return null; boolean isStatic = Modifier.isStatic(m.getModifiers()); Object self = isStatic || on == null ? null : on.constant instanceof String s ? s : m.getName().equals("toString") ? value(on, OWNERS.get(Code.name(m.getDeclaringClass()))) : null; if (!isStatic && self == null) return null;
    Class<?>[] types = new Class<?>[given.size()]; Object[] values = new Object[types.length]; for (int i = 0; i < types.length; i++) { types[i] = TYPES.get(Code.name(m.getParameterTypes()[i])); values[i] = types[i] == null ? null : value(given.get(i), types[i]); if (values[i] == null) return null; }
    try { return owner.getMethod(m.getName(), types).invoke(self, values); } catch (InvocationTargetException e) { return FAILS; } catch (ReflectiveOperationException e) { return null; }
  }
  private static Object value(ValueFact f, Class<?> type) {
    if (!f.isThere()) return null; if (type == String.class || type == CharSequence.class) return f.constant instanceof String s ? s : null; boolean isOne = f.range != null && f.range.isOne(); double real = isOne ? f.range.low() : f.from; if (!isOne && !(f.isReal && f.from == f.to && !f.canBeNaN)) return null; if (type == double.class) return real; if (type == float.class) return (float) real; if (!isOne) return null;
    long n = f.range.low(); return type == int.class || type == Integer.class ? (Object) (int) n : type == long.class || type == Long.class ? (Object) n : type == short.class || type == Short.class ? (Object) (short) n : type == byte.class || type == Byte.class ? (Object) (byte) n : type == char.class || type == Character.class ? (Object) (char) n : type == boolean.class || type == Boolean.class ? (Object) (n != 0) : null;
  }

  /** The numbers that a method can give at all, null when its type says it all. */
  static ValueRange range(IMethodBinding m) {
    String in = Code.name(m.getDeclaringClass()); if (in.startsWith("java.time.")) return switch (m.getName()) { case "getMonthValue" -> ValueRange.of(1, 12); case "getDayOfMonth" -> ValueRange.of(1, 31); case "getDayOfYear" -> ValueRange.of(1, 366); case "getHour" -> ValueRange.of(0, 23); case "getMinute", "getSecond" -> ValueRange.of(0, 59); case "getNano" -> ValueRange.of(0, 999999999); default -> null; };
    boolean isLong = in.equals("java.lang.Long"); if (!isLong && !in.equals("java.lang.Integer")) return null; return switch (m.getName()) { case "bitCount", "numberOfLeadingZeros", "numberOfTrailingZeros" -> ValueRange.of(0, isLong ? 64 : 32); case "toUnsignedLong" -> ValueRange.of(0, 0xFFFFFFFFL); default -> null; };
  }
}
