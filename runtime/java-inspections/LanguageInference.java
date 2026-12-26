import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** What the type variables of a call or a new object stand for: the part of Java's rules that shows whether a change of the code would alter it. What stays unclear is null. */
final class LanguageInference {
  private final LanguagePairs pairs; private final Map<String, ITypeBinding> variables = new LinkedHashMap<>(); private final Map<String, List<ITypeBinding>> same = new HashMap<>(), below = new HashMap<>(), above = new HashMap<>(); private boolean unclear;
  LanguageInference(LanguagePairs p, ITypeBinding... all) { pairs = p; for (ITypeBinding one : all) variables.put(one.getKey(), one); }

  boolean isOpen(ITypeBinding t) { return t != null && t.isTypeVariable() && variables.containsKey(t.getKey()); }
  /** Whether a type names one of the variables. */
  boolean names(ITypeBinding t) { return names(t, 0); }
  private boolean names(ITypeBinding t, int depth) {
    if (t == null || depth > 6) return false; if (isOpen(t)) return true; if (t.isArray()) return names(t.getElementType(), depth + 1); if (t.isWildcardType()) return names(t.getBound(), depth + 1);
    for (ITypeBinding one : t.getTypeArguments()) if (names(one, depth + 1)) return true; return false;
  }
  private static void put(Map<String, List<ITypeBinding>> in, ITypeBinding variable, ITypeBinding t) { in.computeIfAbsent(variable.getKey(), k -> new ArrayList<>()).add(t); }
  static ITypeBinding[] arguments(ITypeBinding t) { return t.isGenericType() ? t.getTypeParameters() : t.getTypeArguments(); }

  /** A value of the second type goes where the first is asked for. */
  void takes(ITypeBinding formal, ITypeBinding actual) {
    if (actual == null || formal == null || actual.isNullType() || !names(formal)) return;
    if (isOpen(formal)) { if (!Code.isPrimitive(actual, "void")) put(below, formal, pairs.boxed(actual)); return; }
    if (formal.isArray()) { if (actual.isArray() && !(actual.getComponentType().isPrimitive() && isOpen(formal.getComponentType()))) takes(formal.getComponentType(), actual.getComponentType()); return; }
    ITypeBinding at = LanguagePairs.as(actual, Code.name(formal)); if (at == null) return; ITypeBinding[] asked = formal.getTypeArguments(), given = arguments(at); if (asked.length != given.length) { unclear = true; return; }
    for (int i = 0; i < asked.length; i++) {
      if (!asked[i].isWildcardType()) equal(asked[i], given[i]); else if (asked[i].getBound() != null) { if (asked[i].isUpperbound()) takes(asked[i].getBound(), upper(given[i])); else gives(asked[i].getBound(), given[i].isWildcardType() && given[i].getBound() != null && !given[i].isUpperbound() ? given[i].getBound() : given[i]); }
    }
  }
  private static ITypeBinding upper(ITypeBinding t) { if (!t.isWildcardType() && !t.isCapture()) return t; ITypeBinding up = LanguagePairs.upper(t); return up; }
  private void equal(ITypeBinding asked, ITypeBinding given) {
    if (!names(asked)) return; if (isOpen(asked)) { put(same, asked, given); return; }
    if (asked.isArray()) { if (given.isArray()) equal(asked.getComponentType(), given.getComponentType()); return; }
    if (asked.isWildcardType()) { if (given.isWildcardType() && given.getBound() != null && asked.getBound() != null && given.isUpperbound() == asked.isUpperbound()) equal(asked.getBound(), given.getBound()); return; }
    ITypeBinding[] a = asked.getTypeArguments(), b = given.getTypeArguments(); if (a.length == b.length && Code.name(asked).equals(Code.name(given))) for (int i = 0; i < a.length; i++) equal(a[i], b[i]);
  }
  /** What the call gives goes where the second type is asked for. */
  void gives(ITypeBinding returned, ITypeBinding target) {
    if (returned == null || target == null || target.isNullType() || Code.isPrimitive(target, "void")) return;
    if (isOpen(returned)) { put(above, returned, pairs.boxed(target)); return; } if (!names(returned) && !returned.isGenericType()) return;
    if (returned.isArray()) { if (target.isArray()) gives(returned.getComponentType(), target.getComponentType()); return; }
    ITypeBinding at = LanguagePairs.as(returned, Code.name(target)); if (at == null) return; ITypeBinding[] own = arguments(at), asked = target.getTypeArguments(); if (own.length != asked.length) return;
    for (int i = 0; i < own.length; i++) if (!asked[i].isWildcardType()) equal(own[i], asked[i]); else if (asked[i].getBound() != null) { if (asked[i].isUpperbound()) gives(own[i], asked[i].getBound()); else takes(own[i], asked[i].getBound()); }
  }

  /** Whether something says what the variable is, other than its own bound. */
  boolean isKnown(ITypeBinding variable) { return !names(variable) || same.containsKey(variable.getKey()) || below.containsKey(variable.getKey()) || above.containsKey(variable.getKey()); }
  /** The one type that a value for the variable has to fit, because the place of the call or the bound of the variable says so. */
  ITypeBinding limit(ITypeBinding variable) {
    for (Map<String, List<ITypeBinding>> in : List.of(same, above)) { List<ITypeBinding> own = in.get(variable.getKey()); if (own != null) return own.size() == 1 || own.stream().allMatch(own.get(0)::isEqualTo) ? own.get(0) : null; }
    return variable.getTypeBounds().length == 1 && !names(variable.getTypeBounds()[0]) ? variable.getTypeBounds()[0] : null;
  }
  /** The type for one variable: its key, or the keys of several types that it has to hold together. */
  String solve(ITypeBinding variable) {
    if (unclear) return null; Set<String> keys = new TreeSet<>(); for (ITypeBinding one : same.getOrDefault(variable.getKey(), List.of())) keys.add(one.getKey()); if (keys.size() > 1) return null;
    List<ITypeBinding> low = new ArrayList<>(below.getOrDefault(variable.getKey(), List.of())); for (ITypeBinding other : variables.values()) if (other != variable) for (ITypeBinding bound : other.getTypeBounds()) if (bound.getKey().equals(variable.getKey())) { low.addAll(below.getOrDefault(other.getKey(), List.of())); low.addAll(same.getOrDefault(other.getKey(), List.of())); }
    if (keys.size() == 1) { ITypeBinding only = same.get(variable.getKey()).get(0); for (ITypeBinding one : low) if (!isBelow(one, only) && !one.getErasure().isEqualTo(only.getErasure())) return null; return only.getKey(); }
    if (!low.isEmpty()) return joined(low, true); List<ITypeBinding> up = new ArrayList<>(above.getOrDefault(variable.getKey(), List.of())); for (ITypeBinding bound : variable.getTypeBounds()) { if (!names(bound)) up.add(bound); else if (isOpen(bound)) { String own = solve(bound); if (own != null) return own; } }
    return up.isEmpty() ? "Ljava/lang/Object;" : joined(up, false);
  }
  /** The types that hold the others (or are held by them), each once. */
  private static String joined(List<ITypeBinding> all, boolean widest) {
    Set<String> keys = new TreeSet<>();
    for (ITypeBinding one : all) { boolean covered = false; for (ITypeBinding other : all) covered |= !other.getKey().equals(one.getKey()) && (widest ? isBelow(one, other) && !isBelow(other, one) : isBelow(other, one) && !isBelow(one, other)); if (!covered) keys.add(one.getKey()); }
    return String.join("&", keys);
  }
  static boolean isBelow(ITypeBinding a, ITypeBinding b) { return Code.is(b, "java.lang.Object") && !b.isTypeVariable() && !b.isArray() || a.isSubTypeCompatible(b); }
}
