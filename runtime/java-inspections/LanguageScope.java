import java.util.HashSet;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What a name means at a place: the classes around it, their fields and methods, and how a class is written there. */
final class LanguageScope {
  private LanguageScope() {}
  /** The class around a node, a named or an anonymous one. */
  static ASTNode holder(ASTNode n) { for (ASTNode up = n.getParent(); up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration || up instanceof AnonymousClassDeclaration) return up; return null; }
  static ITypeBinding type(ASTNode holder) { return holder instanceof AbstractTypeDeclaration t ? t.resolveBinding() : holder instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; }
  /** Whether the code around a node belongs to no object: a static method, field or initializer of its class. */
  static boolean isStatic(ASTNode n) {
    for (ASTNode up = n; up != null && !(up instanceof AbstractTypeDeclaration || up instanceof AnonymousClassDeclaration); up = up.getParent()) if (up instanceof MethodDeclaration || up instanceof FieldDeclaration || up instanceof Initializer) return Modifier.isStatic(((BodyDeclaration) up).getModifiers()) || up instanceof FieldDeclaration && up.getParent() instanceof TypeDeclaration t && t.isInterface();
    return false;
  }
  /** Whether a class has no object of the class around it. */
  static boolean isStaticClass(ASTNode holder) {
    if (holder instanceof AnonymousClassDeclaration) return false; ITypeBinding own = type(holder); return holder instanceof EnumDeclaration || holder instanceof RecordDeclaration || own == null || own.isInterface() || Modifier.isStatic(own.getModifiers()) || own.isTopLevel() || own.getDeclaringClass() != null && own.getDeclaringClass().isInterface();
  }
  /** Whether another file can override a method. */
  static boolean isOverridable(IMethodBinding m) {
    if (m.isConstructor() || (m.getModifiers() & (Modifier.PRIVATE | Modifier.STATIC | Modifier.FINAL)) != 0) return false; ITypeBinding in = m.getDeclaringClass(); if (in == null || in.isRecord() || Modifier.isFinal(in.getModifiers())) return false;
    for (ITypeBinding at = in; at != null; at = at.getDeclaringClass()) if (at.isLocal() || at.isAnonymous() || Modifier.isPrivate(at.getModifiers())) return false; return true;
  }
  static boolean isSamePackage(ITypeBinding a, ITypeBinding b) { return a.getPackage() != null && b.getPackage() != null && a.getPackage().getName().equals(b.getPackage().getName()); }
  /** Whether a class can use a member that a superclass declares. */
  static boolean isInherited(int modifiers, ITypeBinding declaring, ITypeBinding by) { return !Modifier.isPrivate(modifiers) && (Modifier.isPublic(modifiers) || Modifier.isProtected(modifiers) || declaring.isInterface() || isSamePackage(declaring, by)); }

  /** The field a class has under a name, its own or an inherited one. */
  static IVariableBinding field(ITypeBinding type, String name) { return field(type, name, type, new HashSet<>()); }
  private static IVariableBinding field(ITypeBinding in, String name, ITypeBinding by, Set<String> seen) {
    if (in == null || !seen.add(in.getKey())) return null; for (IVariableBinding f : in.getDeclaredFields()) if (f.getName().equals(name) && (in == by || isInherited(f.getModifiers(), in, by))) return f.getVariableDeclaration();
    IVariableBinding up = field(in.getSuperclass(), name, by, seen); if (up != null) return up; for (ITypeBinding i : in.getInterfaces()) { up = field(i, name, by, seen); if (up != null) return up; } return null;
  }
  private static boolean hasMethod(ITypeBinding in, String name, ITypeBinding by, Set<String> seen) {
    if (in == null || !seen.add(in.getKey())) return false; for (IMethodBinding m : in.getDeclaredMethods()) if (!m.isConstructor() && m.getName().equals(name) && (in == by || isInherited(m.getModifiers(), in, by))) return true;
    if (hasMethod(in.getSuperclass(), name, by, seen)) return true; for (ITypeBinding i : in.getInterfaces()) if (hasMethod(i, name, by, seen)) return true; return false;
  }
  static boolean isBelow(ITypeBinding type, ITypeBinding above) { return isBelow(type, above.getErasure().getKey(), new HashSet<>()); }
  private static boolean isBelow(ITypeBinding type, String key, Set<String> seen) {
    if (type == null) return false; ITypeBinding own = type.getErasure(); if (!seen.add(own.getKey())) return false; if (own.getKey().equals(key)) return true;
    if (isBelow(own.getSuperclass(), key, seen)) return true; for (ITypeBinding i : own.getInterfaces()) if (isBelow(i, key, seen)) return true; return false;
  }

  /** The class around a place whose member an unqualified name stands for. */
  static ASTNode owner(ASTNode place, IBinding member, ITypeBinding declaring) {
    String name = member.getName();
    for (ASTNode at = holder(place); at != null; at = holder(at)) { ITypeBinding own = type(at); if (own == null) return null; if (member instanceof IVariableBinding ? field(own, name) != null : hasMethod(own, name, own, new HashSet<>())) return isBelow(own, declaring) ? at : null; }
    return null;
  }
  /** Whether the plain name of a member means that member at a place. What an interface brings keeps its name in front. */
  static boolean isPlain(ASTNode place, IBinding member, ITypeBinding declaring) {
    if (member instanceof IVariableBinding && Code.isTaken(place, member.getName())) return false; ASTNode own = owner(place, member, declaring); return own != null && (!declaring.isInterface() || declaring.isEqualTo(type(own)));
  }

  /** How a class is written at a place: by its own name where that is known, else through the class around it; the report adds an import. */
  static String written(ITypeBinding type, ASTNode place) {
    type = type.getErasure(); String name = type.getName(); if (type.getDeclaringClass() == null) return type.getPackage() == null || type.getPackage().isUnnamed() || type.getPackage().getName().equals("java.lang") ? name : "~" + type.getQualifiedName();
    for (ASTNode at = holder(place); at != null; at = holder(at)) { ITypeBinding own = type(at); if (own == null) break; if (own.getErasure().isEqualTo(type) || member(own, name, new HashSet<>()) instanceof ITypeBinding found && found.isEqualTo(type)) return name; }
    for (Object item : ((CompilationUnit) place.getRoot()).imports()) if (item instanceof ImportDeclaration i && !i.isOnDemand() && i.getName().getFullyQualifiedName().equals(type.getQualifiedName())) return name;
    return written(type.getDeclaringClass(), place) + "." + name;
  }
  /** A whole type as code at a place writes it; null for one that has no name. */
  static String code(ITypeBinding t, ASTNode place) {
    if (t == null || t.isRecovered() || t.isNullType() || t.isAnonymous() || t.isIntersectionType()) return null; if (t.isPrimitive() || t.isTypeVariable() && !t.isCapture()) return t.getName(); if (t.isArray()) { String of = code(t.getComponentType(), place); return of == null ? null : of + "[]"; }
    if (t.isCapture()) t = t.getWildcard(); if (t.isWildcardType()) { ITypeBinding bound = t.getBound(); if (bound == null || t.isUpperbound() && Code.is(bound, "java.lang.Object")) return "?"; String of = bound.isCapture() ? null : code(bound, place); return of == null ? null : (t.isUpperbound() ? "? extends " : "? super ") + of; }
    String name = t.isLocal() ? t.getErasure().getName() : written(t, place); if (!t.isParameterizedType()) return name; StringBuilder all = new StringBuilder(name).append('<'); for (ITypeBinding one : t.getTypeArguments()) { String of = code(one, place); if (of == null) return null; all.append(all.charAt(all.length() - 1) == '<' ? "" : ", ").append(of); } return all.append('>').toString();
  }
  /** The class of this name inside of another one or of what that one extends. */
  static ITypeBinding member(ITypeBinding in, String name, Set<String> seen) {
    if (in == null || !seen.add(in.getErasure().getKey())) return null; for (ITypeBinding t : in.getErasure().getDeclaredTypes()) if (t.getName().equals(name)) return t.getErasure();
    ITypeBinding up = member(in.getSuperclass(), name, seen); if (up != null) return up; for (ITypeBinding i : in.getInterfaces()) { up = member(i, name, seen); if (up != null) return up; } return null;
  }
}
