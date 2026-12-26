import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Whether an object can have two types at once, and whether a value can be found among others. */
final class LanguagePairs {
  static final int NONE = 0, NEVER = 1, NO_CLASS = 2;
  private static final String[] KINDS = { "java.util.List", "java.util.Set", "java.util.Map", "java.util.Map.Entry" }; private static final List<String> WIDER = List.of("byte", "short", "int", "long", "float", "double");
  private final Report r; private List<ITypeBinding> declared;
  LanguagePairs(Report report) { r = report; }

  /** What stands for a type in a comparison: the first bound of a variable or of "?"; null when everything fits. */
  static ITypeBinding upper(ITypeBinding t) {
    for (int i = 0; t != null && i < 8; i++) {
      if (t.isCapture()) { ITypeBinding w = t.getWildcard(); if (w == null) return null; t = w; } else if (t.isWildcardType()) { if (t.getBound() == null || !t.isUpperbound()) return null; t = t.getBound(); } else if (t.isTypeVariable()) { ITypeBinding[] of = t.getTypeBounds(); if (of.length == 0) return null; t = of[0]; } else return t;
    }
    return null;
  }
  /** The bound of "? extends X", else the type itself. */
  static ITypeBinding upperBound(ITypeBinding t) { return t.isWildcardType() && t.isUpperbound() && t.getBound() != null ? t.getBound() : t; }
  ITypeBinding wellKnown(String name) { return r.unit.getAST().resolveWellKnownType(name); }
  ITypeBinding boxed(ITypeBinding t) { ITypeBinding box = t.isPrimitive() && !t.getName().equals("void") ? wellKnown("java.lang." + Code.boxed(t)) : null; return box == null ? t : box; }
  private static String unboxed(ITypeBinding t) { return switch (Code.name(t)) { case "java.lang.Integer" -> "int"; case "java.lang.Character" -> "char"; default -> t.getName().toLowerCase(java.util.Locale.ROOT); }; }
  private static boolean isWider(String from, String to) { return from.equals(to) || WIDER.contains(to) && (from.equals("char") ? WIDER.indexOf(to) > 1 : WIDER.contains(from) && WIDER.indexOf(from) < WIDER.indexOf(to)); }

  int clash(ITypeBinding a, ITypeBinding b) { return clash(a, b, 0); }
  // The argument of a type can be the type itself, as in "T extends Comparable<T>": that has an end here.
  private int clash(ITypeBinding a, ITypeBinding b, int depth) {
    if (depth > 5 || a == null || b == null || a.isRecovered() || b.isRecovered()) return NONE; if (a.isNullType() || b.isNullType()) return (a.isNullType() ? b : a).isPrimitive() ? NEVER : NONE;
    if (a.isPrimitive() && b.isPrimitive()) return a.isEqualTo(b) || Code.isNumber(a) && Code.isNumber(b) ? NONE : NEVER; a = a.isPrimitive() ? a : upper(a); b = b.isPrimitive() ? b : upper(b); if (a == null || b == null || Code.is(a, "java.lang.Object") && !a.isAnonymous() || Code.is(b, "java.lang.Object") && !b.isAnonymous()) return NONE;
    if (b.isPrimitive()) return Code.isBox(a) ? isWider(unboxed(a), b.getName()) ? NONE : NEVER : isBelow(boxed(b), a) ? NONE : NEVER; if (a.isPrimitive()) return isBelow(boxed(a), b) ? NONE : NEVER;
    if (a.isArray() || b.isArray()) { if (!a.isArray() || !b.isArray()) return Code.is(a.isArray() ? b : a, "java.lang.Cloneable", "java.io.Serializable") ? NONE : NEVER; ITypeBinding x = a.getComponentType(), y = b.getComponentType(); return x.isPrimitive() || y.isPrimitive() ? x.isEqualTo(y) ? NONE : NEVER : clash(x, y, depth + 1); }
    ITypeBinding above = isBelow(a, b) ? b : isBelow(b, a) ? a : null; if (above != null) { String name = Code.name(above); boolean kind = List.of(KINDS).contains(name); return kind ? arguments(a.getTypeArguments(), b.getTypeArguments(), depth) : arguments(arguments(a, name), arguments(b, name), depth); }
    for (String kind : KINDS) if (Code.isA(a, kind) && Code.isA(b, kind)) return arguments(a.getTypeArguments(), b.getTypeArguments(), depth);
    if (Code.isA(a, KINDS[0]) && Code.isA(b, KINDS[1]) || Code.isA(a, KINDS[1]) && Code.isA(b, KINDS[0]) || !a.isInterface() && !b.isInterface() || isLast(a) || isLast(b) || isApart(a, b)) return NEVER;
    if (!isHere(a) && !isHere(b)) return NONE; for (ITypeBinding one : declared()) if (isBelow(one, a) && isBelow(one, b)) return NONE; return NO_CLASS;
  }
  private static boolean isBelow(ITypeBinding a, ITypeBinding b) { return !a.isArray() && !b.isArray() && LanguageScope.isBelow(a, b); }
  /** Whether a sealed type says that nothing below it is also the other: comparing the two with "==" is an error then. */
  static boolean isApart(ITypeBinding a, ITypeBinding b) { return (Modifier.isSealed(a.getModifiers()) || Modifier.isSealed(b.getModifiers())) && !a.isCastCompatible(b); }
  private static boolean isLast(ITypeBinding t) { return !t.isInterface() && (Modifier.isFinal(t.getModifiers()) || t.isAnonymous() || t.isRecord()); }
  private int arguments(ITypeBinding[] a, ITypeBinding[] b, int depth) { if (a.length != b.length) return NONE; for (int i = 0; i < a.length; i++) { int clash = clash(a[i], b[i], depth + 1); if (clash != NONE) return clash; } return NONE; }
  /** Whether other files hardly know a class: what is below it stands here as well. */
  private boolean isHere(ITypeBinding t) { t = t.getErasure(); if (!t.isFromSource() || r.unit.findDeclaringNode(t.getKey()) == null) return false; for (ITypeBinding up = t; up != null; up = up.getDeclaringClass()) if (up.isLocal() || up.isAnonymous() || !Modifier.isPublic(up.getModifiers()) && !Modifier.isProtected(up.getModifiers())) return true; return false; }
  private List<ITypeBinding> declared() {
    if (declared != null) return declared; declared = new ArrayList<>();
    r.unit.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { ITypeBinding own = n instanceof AbstractTypeDeclaration || n instanceof AnonymousClassDeclaration ? LanguageScope.type(n) : null; if (own != null) declared.add(own); } }); return declared;
  }

  /** The type arguments that a class gives one of its supertypes. */
  static ITypeBinding[] arguments(ITypeBinding t, String above) { ITypeBinding found = as(t, above); return found == null ? new ITypeBinding[0] : found.getTypeArguments(); }
  /** The supertype of that name with the type arguments a class gives it. */
  static ITypeBinding as(ITypeBinding t, String above) { return as(t, above, new HashSet<>()); }
  private static ITypeBinding as(ITypeBinding t, String above, Set<String> seen) {
    if (t == null || t.isPrimitive() || t.isArray() || !seen.add(t.getKey())) return null; if (t.isTypeVariable() || t.isCapture() || t.isWildcardType()) { ITypeBinding up = upper(t); return up == t ? null : as(up, above, seen); } if (Code.name(t).equals(above)) return t;
    ITypeBinding found = as(t.getSuperclass(), above, seen); if (found != null) return found; for (ITypeBinding i : t.getInterfaces()) { found = as(i, above, seen); if (found != null) return found; } return null;
  }

  /** Whether a value of one type can stand among those of another. Type arguments count only for an object that is made right there. */
  boolean fits(ITypeBinding a, ITypeBinding b, boolean exact) {
    if (a.isNullType() || a.isRecovered() || b.isRecovered()) return true; a = boxed(a);
    if (b.isCapture()) { if (b.isEqualTo(a)) return true; b = b.getWildcard(); if (b == null) return true; } if (b.isWildcardType()) { if (b.getBound() == null) return true; b = b.getBound(); }
    if (Code.is(b, "java.lang.Object") && !b.isTypeVariable()) return true; if (b.isTypeVariable()) return a.isEqualTo(b) || a.isTypeVariable() && !a.isCapture() && java.util.Arrays.stream(a.getTypeBounds()).anyMatch(b::isEqualTo);
    if (a.isTypeVariable() || a.isCapture() || a.isWildcardType()) { if (a.isTypeVariable() && !a.isCapture()) { for (ITypeBinding one : a.getTypeBounds()) if (fits(one, b, false)) return true; return false; } ITypeBinding up = upper(a); return up != null && fits(up, b, false); }
    return exact && b.isParameterizedType() && !a.isRawType() ? a.isAssignmentCompatible(b) : a.getErasure().isAssignmentCompatible(b.getErasure());
  }
}
