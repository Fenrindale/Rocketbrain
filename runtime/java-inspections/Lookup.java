import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.internal.compiler.lookup.CompilationUnitScope;
import org.eclipse.jdt.internal.compiler.lookup.ModuleBinding;
import org.eclipse.jdt.internal.compiler.lookup.PackageBinding;
import org.eclipse.jdt.internal.compiler.lookup.ProblemReasons;
import org.eclipse.jdt.internal.compiler.lookup.ReferenceBinding;
import org.eclipse.jdt.internal.compiler.lookup.TypeBinding;

/** What only the compiler behind the syntax tree knows, which gives no way to ask for it: the classes that exist, and what a short name means at a place. */
final class Lookup {
  private final CompilationUnit unit; private final CompilationUnitScope scope; private Object resolver;
  Lookup(CompilationUnit unit) { this.unit = unit; Object found = null; try { found = ask("scope", new Class<?>[0]); } catch (ReflectiveOperationException | RuntimeException e) { /* then no name is known */ } scope = found instanceof CompilationUnitScope known ? known : null; }

  private Object ask(String name, Class<?>[] types, Object... values) throws ReflectiveOperationException {
    if (resolver == null) { Method m = AST.class.getDeclaredMethod("getBindingResolver"); m.setAccessible(true); resolver = m.invoke(unit.getAST()); }
    for (Class<?> t = resolver.getClass(); t != null; t = t.getSuperclass()) try { Method m = t.getDeclaredMethod(name, types); m.setAccessible(true); return m.invoke(resolver, values); } catch (NoSuchMethodException e) { /* perhaps the class above has it */ } return null;
  }
  /** The types that a sealed one lets extend it, wherever they are declared. */
  List<ITypeBinding> permitted(ITypeBinding t) {
    List<ITypeBinding> all = new ArrayList<>();
    try {
      java.lang.reflect.Field own = t.getErasure().getClass().getDeclaredField("binding"); own.setAccessible(true); if (!(own.get(t.getErasure()) instanceof ReferenceBinding inner) || inner.permittedTypes() == null) return all;
      for (ReferenceBinding one : inner.permittedTypes()) all.add((ITypeBinding) ask("getTypeBinding", new Class<?>[] { TypeBinding.class }, one));
    } catch (ReflectiveOperationException | RuntimeException e) { return List.of(); } return all;
  }
  private ReferenceBinding find(String name) {
    if (scope == null) return null; String[] parts = name.split("\\."); char[][] all = new char[parts.length][]; for (int i = 0; i < parts.length; i++) all[i] = parts[i].toCharArray();
    try { ReferenceBinding found = scope.environment().getType(all, scope.module()); return found != null && found.isValidBinding() ? found : null; } catch (RuntimeException e) { return null; }
  }
  /** Whether the code of the file could use a class. */
  boolean isKnown(String name) { return find(name) != null; }
  /** The same for code of any package. */
  boolean isOpen(String name) { return find(name) instanceof ReferenceBinding t && t.isPublic(); }
  /** A class by the name that code gives it, "java.util.Map.Entry" as well. */
  ITypeBinding anyType(String name) {
    ReferenceBinding found = find(name); if (found == null && name.lastIndexOf('.') > 0 && anyType(name.substring(0, name.lastIndexOf('.'))) instanceof ITypeBinding outer) { String last = name.substring(name.lastIndexOf('.') + 1); for (ITypeBinding one : outer.getDeclaredTypes()) if (one.getName().equals(last)) return one; return null; }
    return found == null ? null : type(name);
  }
  ITypeBinding type(String name) { try { return find(name) instanceof ReferenceBinding t && ask("getTypeBinding", new Class<?>[] { TypeBinding.class }, t) instanceof ITypeBinding found ? found : null; } catch (ReflectiveOperationException | RuntimeException e) { return null; } }
  /** The binary name of a class, or null when nobody knows it. */
  String found(String name) { return find(name) instanceof ReferenceBinding t ? id(t) : null; }

  /** Whether packages begin with a name, or are called so. */
  boolean isPackage(String name) { try { return scope != null && scope.module().getVisiblePackage(new char[][] { name.toCharArray() }) != null; } catch (RuntimeException e) { return false; } }
  /** A module, and those that it hands on. */
  private Set<ModuleBinding> handed(String name) {
    Set<ModuleBinding> all = new java.util.LinkedHashSet<>(); if (scope == null) return all; java.util.ArrayDeque<ModuleBinding> open = new java.util.ArrayDeque<>(); ModuleBinding first = scope.environment().getModule(name.toCharArray()); if (first != null) open.add(first);
    for (ModuleBinding m; (m = open.poll()) != null; ) if (all.add(m)) open.addAll(List.of(m.getRequiresTransitive())); return all;
  }
  boolean isHanded(String name, String by) { return !name.equals(by) && handed(by).stream().anyMatch(m -> name.equals(new String(m.name()))); }
  /** The classes with one of these short names that the import of a module brings: those of its packages, and of the modules that it hands on. */
  List<String> brought(String name, java.util.Collection<String> names) {
    List<String> all = new ArrayList<>(); for (ModuleBinding m : handed(name)) for (PackageBinding p : m.getExports()) if (m.isPackageExportedTo(p, scope.module())) { String in = new String(p.readableName()); for (String one : names) if (isOpen(in + "." + one)) all.add(in + "." + one); } return all;
  }

  // ---- what a short name means

  /** What stands for a name that is no class: a type variable, or something that couldn't be found out. */
  static final String OTHER = "?";
  private final Map<String, Map<String, String>> members = new HashMap<>();
  static String id(ITypeBinding t) { t = t.getErasure(); return t.isTypeVariable() ? OTHER : t.getBinaryName() != null ? t.getBinaryName() : t.getKey(); }
  /** The class a short name means at a place, by its binary name, or null when it means nothing there. */
  String meaning(String name, ASTNode at) { String found = within(name, at); return found != null ? found : outside(name); }
  /** The text of a type as the compiler found it, null when no code can say it. */
  String written(ITypeBinding t, ASTNode at) {
    if (t == null || t.isRecovered() || t.isNullType()) return null;
    if (t.isArray()) { String of = written(t.getComponentType(), at); return of == null ? null : of + "[]"; }
    if (t.isPrimitive() || t.isTypeVariable()) return t.getName();
    if (t.isWildcardType()) { if (t.getBound() == null) return "?"; String of = written(t.getBound(), at); return of == null ? null : (t.isUpperbound() ? "? extends " : "? super ") + of; }
    if (t.isCapture() || t.isIntersectionType()) { ITypeBinding[] bounds = t.getTypeBounds(); for (ITypeBinding one : bounds) if (!Code.is(one, "java.lang.Object")) return written(one, at); return "Object"; }
    if (t.isAnonymous()) return null; StringBuilder text = new StringBuilder(shortest(t, at));
    for (int i = 0; i < t.getTypeArguments().length; i++) { ITypeBinding own = t.getTypeArguments()[i]; String of = written(own.isCapture() && own.getWildcard() != null ? own.getWildcard() : own, at); if (of == null) return null; text.append(i == 0 ? "<" : ", ").append(of); }
    return text.append(t.getTypeArguments().length == 0 ? "" : ">").toString();
  }
  /** The shortest way to name a class at a place that needs no new import. */
  String shortest(ITypeBinding t, ASTNode at) {
    t = t.getErasure(); if (id(t).equals(meaning(t.getName(), at))) return t.getName();
    return t.getDeclaringClass() != null ? shortest(t.getDeclaringClass(), at) + "." + t.getName() : t.getQualifiedName();
  }
  /** What a short name means as far as the code of the file itself says it: local classes, type parameters and the members of the classes around the place. */
  String within(String name, ASTNode at) {
    for (ASTNode n = at, up = at.getParent(); up != null; n = up, up = up.getParent()) {
      List<?> before = up instanceof Block b ? b.statements() : up instanceof SwitchStatement s ? s.statements() : List.of();
      for (Object item : before) { if (item instanceof TypeDeclarationStatement t && t.getDeclaration().getName().getIdentifier().equals(name)) return t.getDeclaration().resolveBinding() == null ? OTHER : id(t.getDeclaration().resolveBinding()); if (item == n) break; }
      ITypeBinding around = up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : isInside(n) || n instanceof Javadoc && up instanceof AbstractTypeDeclaration ? ((AbstractTypeDeclaration) up).resolveBinding() : null;
      if (around != null && members(around).get(name) instanceof String found) return found;
      List<?> variables = up instanceof MethodDeclaration m ? m.typeParameters() : up instanceof TypeDeclaration t ? t.typeParameters() : up instanceof RecordDeclaration t ? t.typeParameters() : List.of();
      for (Object item : variables) if (((TypeParameter) item).getName().getIdentifier().equals(name)) return OTHER;
    }
    return null;
  }
  /** Whether a part of a class sees the members of the class by their own names: the body does, the header doesn't. */
  static boolean isInside(ASTNode n) { return n.getParent() instanceof AbstractTypeDeclaration t && (n.getLocationInParent() == t.getBodyDeclarationsProperty() || n instanceof EnumConstantDeclaration || n.getLocationInParent() == RecordDeclaration.RECORD_COMPONENTS_PROPERTY); }
  /** The classes that a class declares or inherits. */
  private Map<String, String> members(ITypeBinding t) {
    Map<String, String> known = members.get(t.getKey()); if (known != null) return known; members.put(t.getKey(), known = new HashMap<>());
    for (ITypeBinding own : t.getDeclaredTypes()) known.put(own.getName(), id(own));
    List<ITypeBinding> up = new ArrayList<>(List.of(t.getInterfaces())); if (t.getSuperclass() != null) up.add(0, t.getSuperclass());
    for (ITypeBinding above : up) {
      above = above.getErasure(); Set<String> hidden = new HashSet<>();
      for (ITypeBinding own : above.getDeclaredTypes()) if (Modifier.isPrivate(own.getModifiers()) || !Modifier.isPublic(own.getModifiers()) && !Modifier.isProtected(own.getModifiers()) && !above.isInterface() && !(above.getPackage() != null && above.getPackage().isEqualTo(t.getPackage()))) hidden.add(own.getName());
      for (Map.Entry<String, String> one : members(above).entrySet()) if (!hidden.contains(one.getKey())) known.putIfAbsent(one.getKey(), one.getValue());
    }
    return known;
  }
  private static String id(TypeBinding t) { return new String(t.constantPoolName()).replace('/', '.'); }
  /** What the imports, the package and java.lang say. */
  String outside(String name) {
    if (scope == null) return OTHER;
    TypeBinding found = scope.getType(name.toCharArray()); if (found == null || found.isValidBinding()) return found == null ? null : id(found);
    return found.problemId() == ProblemReasons.NotFound ? null : "";
  }
}
