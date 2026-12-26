import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Types and names as code writes them, for the inspections of LayoutChecks. */
final class LayoutTypes {
  private LayoutTypes() {}

  /** Whether code can name a type: no capture, nothing without a name and nothing unknown in it. */
  static boolean isNamed(ITypeBinding t) { return isNamed(t, false); }
  /** The same where a wildcard may stand for a capture inside. */
  static boolean isNamed(ITypeBinding t, boolean isOpen) {
    if (t == null || t.isRecovered() || t.isNullType() || t.isCapture() || t.isIntersectionType() || t.isAnonymous()) return false; if (t.isArray()) return isNamed(t.getElementType(), isOpen); if (t.isWildcardType()) return t.getBound() == null || isNamed(t.getBound(), isOpen);
    for (ITypeBinding item : t.getTypeArguments()) if (!isNamed(isOpen && item.isCapture() ? item.getWildcard() : item, isOpen)) return false; return true;
  }
  /** A type for the code at a place: "~" stands before a name that may have to be imported. */
  static String text(ITypeBinding t, ASTNode at) {
    if (t.isCapture()) t = t.getWildcard(); if (t.isPrimitive() || t.isTypeVariable()) return t.getName(); if (t.isArray()) return text(t.getElementType(), at) + "[]".repeat(t.getDimensions()); if (t.isWildcardType()) return t.getBound() == null ? "?" : (t.isUpperbound() ? "? extends " : "? super ") + text(t.getBound(), at);
    String name = name(t.getErasure(), at); if (!t.isParameterizedType()) return name; List<String> all = new ArrayList<>(); for (ITypeBinding item : t.getTypeArguments()) all.add(text(item, at)); return all.isEmpty() ? name : name + "<" + String.join(", ", all) + ">";
  }
  private static String name(ITypeBinding t, ASTNode at) {
    ITypeBinding outer = t.getDeclaringClass(); if (outer != null && t.isMember()) return isInside(outer.getErasure(), at) || isImported(outer.getErasure().getQualifiedName(), t.getName(), at) ? t.getName() : name(outer.getErasure(), at) + "." + t.getName();
    return t.isLocal() || t.getPackage() == null || t.getPackage().isUnnamed() || t.getPackage().getName().equals("java.lang") ? t.getName() : "~" + t.getQualifiedName();
  }
  /** Whether another type variable of the same name hides one that stands in a type. */
  static boolean isHidden(ITypeBinding t, ASTNode at) {
    if (t.isArray()) return isHidden(t.getElementType(), at); for (ITypeBinding item : t.getTypeArguments()) if (isHidden(item, at)) return true; if (t.isWildcardType() && t.getBound() != null) return isHidden(t.getBound(), at); if (!t.isTypeVariable()) return false;
    for (ASTNode up = at; up != null; up = up.getParent()) for (Object x : up instanceof MethodDeclaration m ? m.typeParameters() : up instanceof TypeDeclaration d ? d.typeParameters() : List.of()) { TypeParameter own = (TypeParameter) x; if (own.getName().getIdentifier().equals(t.getName())) return !own.resolveBinding().isEqualTo(t); } return false;
  }
  /** The type of the pairs of a map. */
  static String entry(ASTNode at) { return isImported("java.util.Map", "Entry", at) ? "Entry" : "~java.util.Map.Entry"; }
  private static boolean isImported(String outer, String name, ASTNode at) { for (Object x : ((CompilationUnit) at.getRoot()).imports()) { ImportDeclaration i = (ImportDeclaration) x; String of = i.getName().getFullyQualifiedName(); if (i.isOnDemand() ? of.equals(outer) : of.equals(outer + "." + name)) return true; } return false; }
  /** Whether the short name of a member of a class is known at a place. */
  private static boolean isInside(ITypeBinding outer, ASTNode at) { for (ASTNode up = at; up != null; up = up.getParent()) { ITypeBinding own = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (own != null && isBelow(own, outer)) return true; } return false; }
  static boolean isBelow(ITypeBinding t, ITypeBinding above) { if (t == null) return false; if (t.getErasure().isEqualTo(above.getErasure())) return true; if (isBelow(t.getSuperclass(), above)) return true; for (ITypeBinding i : t.getInterfaces()) if (isBelow(i, above)) return true; return false; }
  /** The same for a menu: without the classes around a member. */
  static String shown(String text) { return text.replaceAll("~?(?:\\w+\\.)+(?=[A-Za-z_])", ""); }

  /** A type with certain types in place of its wildcards, as "new" and an overriding method need it. */
  static String made(ITypeBinding t, ASTNode at) {
    if (!t.isParameterizedType()) return text(t, at); List<String> all = new ArrayList<>(); ITypeBinding[] own = t.getTypeArguments(), open = t.getTypeDeclaration().getTypeParameters();
    for (int i = 0; i < own.length; i++) all.add(text(plain(own[i], i < open.length ? open[i] : null), at)); return text(t.getErasure(), at) + "<" + String.join(", ", all) + ">";
  }
  private static ITypeBinding plain(ITypeBinding t, ITypeBinding open) { if (t.isCapture()) t = t.getWildcard(); return !t.isWildcardType() ? t : t.getBound() != null ? t.getBound() : open != null && open.getTypeBounds().length > 0 ? open.getTypeBounds()[0].getErasure() : t.getErasure(); }

  /** A name for a value of a type: strings for List<String>, aLong for Long. */
  static String named(ITypeBinding t) {
    if (t.isPrimitive()) return t.getName().substring(0, 1); if (t.isTypeVariable()) return small(t.getName()); if (t.isArray()) return many(t.getElementType()); if (t.isWildcardType() || t.isCapture()) t = t.getErasure(); if (t.isIntersectionType()) t = t.getTypeBounds()[0]; if (t.isAnonymous()) t = t.getInterfaces().length > 0 ? t.getInterfaces()[0] : t.getSuperclass(); if (Code.is(t, "java.lang.String")) return "s"; if (Code.is(t, "java.lang.Object")) return "o"; if (Code.isA(t, "java.lang.Throwable")) return "e";
    ITypeBinding[] own = t.getTypeArguments(); ITypeBinding held = own.length == 1 && Code.is(t, "java.lang.Iterable") ? own[0] : item(t); if (held != null) return many(held); if (own.length == 1 && Code.is(t, "java.util.Optional")) return named(own[0]);
    StringBuilder before = new StringBuilder(); for (ITypeBinding item : own) if (!item.isWildcardType() && !item.isCapture()) before.append(word(item.isArray() ? item.getElementType() : item)); return small(before + t.getErasure().getName());
  }
  /** What a collection holds. */
  private static ITypeBinding item(ITypeBinding t) { if (t == null) return null; if (Code.is(t, "java.util.Collection")) return t.getTypeArguments().length == 1 ? t.getTypeArguments()[0] : null; ITypeBinding own = item(t.getSuperclass()); for (ITypeBinding i : t.getInterfaces()) if (own == null) own = item(i); return own; }
  /** Names for a value of a type: a short one first. */
  static List<String> names(ITypeBinding t) {
    String own = t.getName(), name = named(t); if (own.equals("int")) return List.of("i", "j", "k", "l", "m", "n"); if (own.equals("double") || own.equals("float")) return List.of("v"); if (Code.isBox(t)) return switch (own) { case "Boolean" -> List.of("b", name); case "Double", "Float" -> List.of("v", name); case "Character", "Integer", "Long", "Byte" -> List.of(own.substring(0, 1).toLowerCase(), name); default -> List.of(name); };
    return name.equals("s") ? List.of(name, "string") : name.equals("o") ? List.of(name, "object") : name.equals("e") ? List.of(name, small(own)) : List.of(name);
  }
  private static final java.util.Map<String, String> ONES = java.util.Map.of("children", "child", "data", "datum", "people", "person", "indices", "index", "vertices", "vertex", "matrices", "matrix", "movies", "movie", "series", "");
  /** The name of one of several: name for names, lastEntry for lastEntries; null where that isn't known. */
  static String single(String name) {
    int at = name.length(); while (at > 0 && !Character.isUpperCase(name.charAt(at - 1))) at--; if (at > 0) at--; String word = name.substring(at), low = word.toLowerCase(), one = ONES.get(low);
    if (one == null) one = low.matches(".*(ss|us|is|as)|s|.") || !low.endsWith("s") ? "" : low.matches(".*..ies") ? low.substring(0, low.length() - 3) + "y" : low.matches(".*(sses|xes|ches|shes|zes)") ? low.substring(0, low.length() - 2) : low.substring(0, low.length() - 1); if (one.isEmpty()) return null; if (at > 0) one = Character.toUpperCase(one.charAt(0)) + one.substring(1); String own = small(name.substring(0, at) + one, false); return Intentions.isWord(own) ? null : own;
  }
  private static String many(ITypeBinding t) { if (t.isWildcardType()) t = t.getBound() == null ? t.getErasure() : t.getBound(); while (t.isArray()) t = t.getElementType(); return many(small(word(t), false)); }
  private static String word(ITypeBinding t) { return t.isTypeVariable() ? t.getName() : t.getErasure().getName(); }
  static String many(String one) { return one.matches(".*(s|x|z|ch|sh)") ? one + "es" : one.matches(".*[^aeiou]y") ? one.substring(0, one.length() - 1) + "ies" : one + "s"; }
  static String small(String name) { return small(name, true); }
  /** The name of a class as the name of a variable: URLParser is urlParser; a word of the language gets an article. */
  private static String small(String name, boolean alone) {
    int upper = 0; while (upper < name.length() && Character.isUpperCase(name.charAt(upper))) upper++; if (upper > 1 && upper < name.length() && Character.isLetter(name.charAt(upper))) upper--;
    String own = name.substring(0, Math.max(1, upper)).toLowerCase() + name.substring(Math.max(1, upper)); if (!alone) return own; return Intentions.isWord(own) ? ("aeiou".indexOf(own.charAt(0)) >= 0 ? "an" : "a") + name : own;
  }
  /** The name of a constant as the name of a variable. */
  static String camel(String name) { StringBuilder out = new StringBuilder(); for (String word : name.toLowerCase().split("_+")) out.append(out.length() == 0 || word.isEmpty() ? word : Character.toUpperCase(word.charAt(0)) + word.substring(1)); String own = out.toString(); return Intentions.isWord(own) ? ("aeiou".indexOf(own.charAt(0)) >= 0 ? "an" : "a") + Character.toUpperCase(own.charAt(0)) + own.substring(1) : own; }
  /** A name no variable has at a place, not even a field; behind it more numbers. */
  static String free(ASTNode at, String name, Set<String> taken, int from) { String own = name; for (int i = from; taken.contains(own) || Intentions.isWord(own) || Code.isTaken(at, own) || isField(at, own); i++) own = name + i; return own; }
  private static boolean isField(ASTNode at, String name) { for (ASTNode up = at; up != null; up = up.getParent()) { ITypeBinding own = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (own != null && hasField(own, name)) return true; } return false; }
  private static boolean hasField(ITypeBinding t, String name) { if (t == null) return false; for (IVariableBinding v : t.getDeclaredFields()) if (v.getName().equals(name)) return true; if (hasField(t.getSuperclass(), name)) return true; for (ITypeBinding i : t.getInterfaces()) if (hasField(i, name)) return true; return false; }
}
