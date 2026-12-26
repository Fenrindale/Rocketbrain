import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What methods promise about their parameters where no code shows it: in @Contract, or as the well known checks of libraries for tests and arguments do. */
final class ValueContracts {
  /** Classes of such checks. The first ones take what they look at as the last argument, behind a message; the others take it first. */
  private static final Set<String> LAST = Set.of("org.junit.Assert", "org.junit.Assume", "junit.framework.Assert", "junit.framework.TestCase", "org.testng.AssertJUnit"),
    FIRST = Set.of("org.junit.jupiter.api.Assertions", "org.junit.jupiter.api.Assumptions", "org.testng.Assert", "com.google.common.base.Preconditions", "org.apache.commons.lang.Validate", "org.apache.commons.lang3.Validate", "org.springframework.util.Assert");
  /** The value that each check does not let through. */
  private static final Map<String, ValueKnown.Test> REFUSED = Map.ofEntries(Map.entry("assertNotNull", ValueKnown.Test.NULL), Map.entry("checkNotNull", ValueKnown.Test.NULL), Map.entry("notNull", ValueKnown.Test.NULL), Map.entry("assertNull", ValueKnown.Test.THERE), Map.entry("assertFalse", ValueKnown.Test.TRUE), Map.entry("assumeFalse", ValueKnown.Test.TRUE),
    Map.entry("assertTrue", ValueKnown.Test.FALSE), Map.entry("assumeTrue", ValueKnown.Test.FALSE), Map.entry("isTrue", ValueKnown.Test.FALSE), Map.entry("state", ValueKnown.Test.FALSE), Map.entry("validState", ValueKnown.Test.FALSE), Map.entry("checkState", ValueKnown.Test.FALSE), Map.entry("checkArgument", ValueKnown.Test.FALSE));

  static List<ValueKnown.Rule> rules(IMethodBinding m) {
    if (value(m, "value") instanceof String text) return read(text, m.getParameterTypes().length); ValueKnown.Test refused = REFUSED.get(m.getName()); ITypeBinding[] all = m.getParameterTypes(); if (refused == null || all.length == 0 || !Modifier.isStatic(m.getModifiers())) return List.of();
    String in = Code.name(m.getDeclaringClass()); int at = LAST.contains(in) ? all.length - 1 : FIRST.contains(in) ? 0 : -1; return at < 0 || Code.isPrimitive(all[at], "boolean") == isOfValue(refused) || all[at].isArray() ? List.of() : List.of(new ValueKnown.Rule(at, refused, ValueKnown.Result.FAILS));
  }
  private static boolean isOfValue(ValueKnown.Test t) { return t == ValueKnown.Test.NULL || t == ValueKnown.Test.THERE; }
  /** "fail("why")" */
  static boolean fails(IMethodBinding m) { return m.getName().equals("fail") && Modifier.isStatic(m.getModifiers()) && (LAST.contains(Code.name(m.getDeclaringClass())) || FIRST.contains(Code.name(m.getDeclaringClass()))) || value(m, "value") instanceof String text && text.matches("[\\s_,]*->\\s*fail\\s*"); }
  static boolean isPure(IMethodBinding m) { return Boolean.TRUE.equals(value(m, "pure")); }
  /** Whether somebody wrote down what a method promises: then its code is not asked any more. */
  static boolean isSaid(IMethodBinding m) { for (IAnnotationBinding a : m.getMethodDeclaration().getAnnotations()) if (a.getName().equals("Contract")) return true; return false; }

  private static Object value(IMethodBinding m, String name) { for (IAnnotationBinding a : m.getMethodDeclaration().getAnnotations()) if (a.getName().equals("Contract")) for (IMemberValuePairBinding p : a.getDeclaredMemberValuePairs()) if (p.getName().equals(name)) return p.getValue(); return null; }
  /** "null, _ -> fail; !null, _ -> param2". The first part that fits counts, so nothing is read behind one that asks for several parameters or for none. */
  private static List<ValueKnown.Rule> read(String text, int count) {
    List<ValueKnown.Rule> out = new ArrayList<>(); for (String part : text.split(";")) {
      String[] sides = part.split("->"); if (sides.length != 2) break; String[] asked = sides[0].split(","); int at = -1, n = 0; for (int i = 0; i < asked.length; i++) if (!asked[i].isBlank() && !asked[i].strip().equals("_")) { at = i; n++; } if (n != 1 || asked.length != count) break;
      ValueKnown.Test when = switch (asked[at].strip()) { case "null" -> ValueKnown.Test.NULL; case "!null" -> ValueKnown.Test.THERE; case "true" -> ValueKnown.Test.TRUE; case "false" -> ValueKnown.Test.FALSE; default -> null; }; if (when == null) break;
      String gives = sides[1].strip(); if (gives.equals("_") || gives.startsWith("param") && !gives.equals("param" + (at + 1))) break; out.add(new ValueKnown.Rule(at, when, switch (gives) { case "fail" -> ValueKnown.Result.FAILS; case "null" -> ValueKnown.Result.NULL; case "!null", "new", "this" -> ValueKnown.Result.THERE; case "true" -> ValueKnown.Result.TRUE; case "false" -> ValueKnown.Result.FALSE; default -> ValueKnown.Result.SAME; }));
    } return out;
  }
}
