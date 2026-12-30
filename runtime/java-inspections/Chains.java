import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/**
 * What completion can write behind a value besides its own members: what stands behind its stream(), and the collectors that end a stream
 * (docs/desktop-05540-java-chains.md). The JDK of the module says which there are.
 */
final class Chains {
  private static final String STREAMS = "java.util.stream."; private static final Set<String> NUMBERS = Set.of("int", "long", "double");

  /**
   * The value that ends at a place, in lines of parts: "value" and its type; "array" where only Arrays.stream makes a stream of it; "chain" with
   * the name of a method, what it gives and each type that it takes; "collector" with its name and what the stream gives with it.
   */
  static List<List<String>> at(CompilationUnit unit, int end) {
    List<List<String>> rows = new ArrayList<>(); ITypeBinding type = end > 0 ? valueAt(unit, end) : null; if (type == null || type.isPrimitive() || type.isNullType() || type.isRecovered()) return rows;
    Lookup lookup = new Lookup(unit); rows.add(List.of("value", Types.name(type)));
    if (isStream(type)) { collectors(type, lookup, rows); return rows; }
    ITypeBinding stream = given(type, new HashSet<>()); String element = null;
    if (type.isArray()) {
      ITypeBinding of = type.getComponentType(); String name = of.isPrimitive() ? of.getName() : ""; if (of.isPrimitive() && !NUMBERS.contains(name)) return rows;
      stream = lookup.type(STREAMS + (name.isEmpty() ? "" : Character.toUpperCase(name.charAt(0)) + name.substring(1)) + "Stream"); element = Types.name(of); rows.add(List.of("array"));
    }
    if (stream != null) methods(stream, element, rows); return rows;
  }

  /** The type of the smallest value that ends at a place. The name of a class or a package is none. */
  private static ITypeBinding valueAt(CompilationUnit unit, int end) {
    for (ASTNode node = NodeFinder.perform(unit, end - 1, 1); node != null && Code.end(node) <= end; node = node.getParent())
      if (Code.end(node) == end && node instanceof Expression e && !(e instanceof Annotation) && !(e instanceof Name name && !(name.resolveBinding() instanceof IVariableBinding))) return e.resolveTypeBinding();
    return null;
  }
  private static boolean isStream(ITypeBinding type) { return type != null && type.getErasure().getQualifiedName().matches("java\\.util\\.stream\\.(?:Int|Long|Double)?Stream"); }
  /** What the stream() of a type gives, its own one or that of a type above it: a Collection has one, and an Optional since Java 9. */
  private static ITypeBinding given(ITypeBinding type, Set<String> seen) {
    if (type == null || !seen.add(type.getKey())) return null;
    for (IMethodBinding m : type.getDeclaredMethods()) if (m.getName().equals("stream") && m.getParameterTypes().length == 0 && Modifier.isPublic(m.getModifiers()) && !Modifier.isStatic(m.getModifiers()) && isStream(m.getReturnType())) return m.getReturnType();
    List<ITypeBinding> above = new ArrayList<>(Arrays.asList(type.getInterfaces())); if (type.getSuperclass() != null) above.add(0, type.getSuperclass());
    if (type.isTypeVariable() || type.isCapture() || type.isIntersectionType()) above.addAll(Arrays.asList(type.getTypeBounds()));
    for (ITypeBinding one : above) if (given(one, seen) instanceof ITypeBinding found) return found; return null;
  }

  /** Every method that gives something. element: what the T of a stream stands for that nobody has made yet. */
  private static void methods(ITypeBinding stream, String element, List<List<String>> rows) {
    Set<String> seen = new HashSet<>(); Deque<ITypeBinding> open = new ArrayDeque<>(List.of(stream));
    for (ITypeBinding type; (type = open.poll()) != null; ) {
      if (!type.getErasure().getQualifiedName().startsWith(STREAMS)) continue;
      for (IMethodBinding m : type.getDeclaredMethods()) {
        if (Modifier.isStatic(m.getModifiers()) || !Modifier.isPublic(m.getModifiers()) || m.isDeprecated() || m.getReturnType().getName().equals("void")) continue;
        List<String> row = new ArrayList<>(List.of("chain", m.getName(), shown(m.getReturnType(), element))); StringBuilder key = new StringBuilder(m.getName());
        for (ITypeBinding taken : m.getParameterTypes()) { row.add(shown(taken, element)); key.append(' ').append(taken.getErasure().getName()); }
        if (seen.add(key.toString())) rows.add(row);
      }
      open.addAll(Arrays.asList(type.getInterfaces()));
    }
  }

  private static void collectors(ITypeBinding stream, Lookup lookup, List<List<String>> rows) {
    ITypeBinding all = lookup.type(STREAMS + "Collectors"); if (all == null || stream.getTypeArguments().length != 1) return;
    ITypeBinding element = stream.getTypeArguments()[0], text = lookup.type("java.lang.CharSequence"); String of = "<" + shown(element, null) + ">"; Set<String> known = new HashSet<>(); for (IMethodBinding m : all.getDeclaredMethods()) known.add(m.getName());
    if (text != null && element.isSubTypeCompatible(text)) rows.add(List.of("collector", "joining", "String"));
    rows.add(List.of("collector", "toCollection", "Collection" + of));
    // Since Java 16 the stream has a toList() of its own.
    if (Arrays.stream(stream.getErasure().getDeclaredMethods()).noneMatch(m -> m.getName().equals("toList"))) rows.add(List.of("collector", "toList", "List" + of));
    rows.add(List.of("collector", "toSet", "Set" + of)); if (known.contains("toUnmodifiableList")) rows.add(List.of("collector", "toUnmodifiableList", "List" + of)); if (known.contains("toUnmodifiableSet")) rows.add(List.of("collector", "toUnmodifiableSet", "Set" + of));
  }

  /** A type as the list shows it. What a wildcard stands for has the name of its bound. */
  private static String shown(ITypeBinding type, String element) {
    String name = Types.name(type).replace("capture of ? extends ", "").replaceAll("capture of \\?(?: super [\\w.]+)?", "Object");
    return element == null ? name : name.replaceAll("(?<![\\w.])T(?!\\w)", java.util.regex.Matcher.quoteReplacement(element));
  }
}
