import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** What uses or overrides something deprecated, and what is about to be removed altogether. */
final class LanguageOld extends ASTVisitor {
  private static final String OLD = "Deprecation", GONE = "MarkedForRemoval";
  /** Methods of the JDK whose documentation names another one that takes the same arguments. */
  private static final Map<String, String> INSTEAD = Map.ofEntries(Map.entry("java.lang.Thread.getId", "threadId"), Map.entry("java.util.Date.toLocaleString", "toString"), Map.entry("java.util.Date.toGMTString", "toString"), Map.entry("java.util.logging.LogRecord.getThreadID", "getLongThreadID"), Map.entry("java.util.logging.LogRecord.setThreadID", "setLongThreadID"),
    Map.entry("java.security.cert.X509Certificate.getSubjectDN", "getSubjectX500Principal"), Map.entry("java.security.cert.X509Certificate.getIssuerDN", "getIssuerX500Principal"), Map.entry("java.net.MulticastSocket.getTTL", "getTimeToLive"), Map.entry("java.net.MulticastSocket.setTTL", "setTimeToLive"),
    Map.entry("java.awt.FontMetrics.getMaxDecent", "getMaxDescent"), Map.entry("java.awt.event.InputEvent.getModifiers", "getModifiersEx"), Map.entry("java.awt.Polygon.inside", "contains"), Map.entry("java.awt.Dialog.hide", "dispose"), Map.entry("java.awt.Window.hide", "dispose"), Map.entry("java.awt.Toolkit.getMenuShortcutKeyMask", "getMenuShortcutKeyMaskEx"), Map.entry("javax.swing.text.JTextComponent.modelToView", "modelToView2D"));
  private final Report r; private final LanguageText text; private final boolean old, gone; private final Map<ASTNode, Boolean> inside = new HashMap<>();
  LanguageOld(Report report, LanguageText t) { super(true); r = report; text = t; old = report.on(OLD); gone = report.on(GONE); }
  @Override public boolean preVisit2(ASTNode n) { return old || gone; }

  // ---- what a declaration says about itself
  private static boolean isOld(IBinding b) { return b != null && (Code.hasAnnotation(b, "java.lang.Deprecated") || b.isDeprecated() && (b instanceof ITypeBinding t ? t.getDeclaringClass() == null || !isOld(t.getDeclaringClass()) : !isOld(holder(b)))); }
  private static boolean isGone(IBinding b) {
    if (b != null) for (IAnnotationBinding a : b.getAnnotations()) if (a.getAnnotationType() != null && a.getAnnotationType().getQualifiedName().equals("java.lang.Deprecated")) for (IMemberValuePairBinding p : a.getDeclaredMemberValuePairs()) if (p.getName().equals("forRemoval") && Boolean.TRUE.equals(p.getValue())) return true;
    return false;
  }
  private static ITypeBinding holder(IBinding b) { return b instanceof ITypeBinding t ? t.getDeclaringClass() : b instanceof IMethodBinding m ? m.getDeclaringClass() : b instanceof IVariableBinding v ? v.getDeclaringClass() : null; }
  /** The class around a member that says something about all in it. */
  private static ITypeBinding around(IBinding b, boolean removed) { for (ITypeBinding up = holder(b); up != null; up = up.getDeclaringClass()) if (isGone(up.getTypeDeclaration()) || !removed && isOld(up.getTypeDeclaration())) return up; return null; }
  /** Whether the code around a node is deprecated itself. */
  private boolean isInside(ASTNode n) {
    if (n == null) return false; Boolean known = inside.get(n); if (known != null) return known; boolean own = n instanceof MethodDeclaration m ? isOld(m.resolveBinding()) : n instanceof AbstractTypeDeclaration t ? isOld(t.resolveBinding()) : n instanceof FieldDeclaration f ? isOld(((VariableDeclaration) f.fragments().get(0)).resolveBinding()) : n instanceof EnumConstantDeclaration c ? isOld(c.resolveVariable())
      : n instanceof SingleVariableDeclaration v ? isMarked(v.modifiers()) : n instanceof VariableDeclarationStatement v ? isMarked(v.modifiers()) : n instanceof Initializer i && isMarked(i.modifiers());
    own = own || isInside(n.getParent()); if (n instanceof BodyDeclaration || n instanceof SingleVariableDeclaration || n instanceof Statement) inside.put(n, own); return own;
  }
  private static boolean isMarked(List<?> modifiers) { for (Object item : modifiers) if (item instanceof Annotation a && a.resolveTypeBinding() != null && Code.is(a.resolveTypeBinding(), "java.lang.Deprecated")) return true; return false; }

  // ---- uses
  private static ITypeBinding outmost(ITypeBinding t) { while (t != null && t.getDeclaringClass() != null) t = t.getDeclaringClass(); return t == null ? null : t.getErasure().getTypeDeclaration(); }
  private boolean isNear(ASTNode at, IBinding b, boolean ignored) {
    if (!ignored) return false; ITypeBinding in = outmost(b instanceof ITypeBinding t ? t : holder(b)); if (in == null) return false;
    ASTNode up = at; while (up.getParent() != null && !(up.getParent() instanceof CompilationUnit)) up = up.getParent(); return up instanceof AbstractTypeDeclaration t && t.resolveBinding() != null && t.resolveBinding().isEqualTo(in);
  }
  private Report.Problem use(ASTNode at, IBinding b) { return use(at, at.getStartPosition(), Code.end(at), b); }
  private Report.Problem use(ASTNode at, int start, int end, IBinding b) {
    IBinding own = b instanceof ITypeBinding t ? t.isArray() ? t.getElementType().getTypeDeclaration() : t.getTypeDeclaration() : b instanceof IMethodBinding m ? m.getMethodDeclaration() : b instanceof IVariableBinding v ? v.getVariableDeclaration() : null; if (own == null) return null;
    boolean leave = r.on("MarkedForRemoval.IGNORE_IN_SAME_OUTERMOST_CLASS"); if (isGone(own)) return gone && !isNear(at, own, leave) ? r.add(GONE, start, end, "'" + name(own) + "' is going to be removed") : null; ITypeBinding in = around(own, true);
    if (in != null) return gone && !isNear(at, own, leave) ? r.add(GONE, start, end, "'" + name(own) + "' is part of '" + in.getErasure().getName() + "', which is going to be removed") : null; if (!old || isInside(at) && r.on("Deprecation.IGNORE_INSIDE_DEPRECATED")) return null; boolean marked = isOld(own);
    if (!marked && (r.on("Deprecation.IGNORE_METHODS_OF_DEPRECATED") || around(own, false) == null) || isNear(at, own, r.on("Deprecation.IGNORE_IN_SAME_OUTERMOST_CLASS")) && !(own instanceof IVariableBinding v && isComponent(v)) && !(own instanceof IMethodBinding m && isImplied(m))) return null;
    return r.add(OLD, start, end, "'" + name(own) + "' is " + (marked ? "deprecated" : "part of '" + around(own, false).getErasure().getName() + "', which is deprecated"));
  }
  private static String name(IBinding b) { return b instanceof IMethodBinding ? b.getName() + "()" : b.getName(); }
  /** Whether a field stands for a component of its record. */
  private static boolean isComponent(IVariableBinding v) { return v.isField() && !Modifier.isStatic(v.getModifiers()) && v.getDeclaringClass() != null && v.getDeclaringClass().isRecord(); }
  /** The method a record has for a component without writing it. */
  private static boolean isImplied(IMethodBinding m) { return m.isSyntheticRecordMethod(); }

  @Override public boolean visit(ImportDeclaration n) {
    boolean plain = n.isStatic() || old && !r.on("Deprecation.IGNORE_IMPORT_STATEMENTS"); if (!plain && !gone) return false; Name name = n.getName(); boolean member = n.isStatic() && !n.isOnDemand();
    for (Name at = member && name instanceof QualifiedName q ? q.getQualifier() : name; ; at = ((QualifiedName) at).getQualifier()) { if (at.resolveBinding() instanceof ITypeBinding t && (plain || isGone(t) || around(t, true) != null)) use(last(at), t); if (!(at instanceof QualifiedName)) break; }
    if (member && name instanceof QualifiedName q && q.getQualifier().resolveBinding() instanceof ITypeBinding in && imported(in, q.getName().getIdentifier()) instanceof IBinding only) use(q.getName(), only); return false;
  }
  private static SimpleName last(Name n) { return n instanceof QualifiedName q ? q.getName() : (SimpleName) n; }
  /** What a static import stands for, when that is one thing only. */
  private static IBinding imported(ITypeBinding in, String name) {
    List<IBinding> all = new ArrayList<>(); for (IVariableBinding f : in.getDeclaredFields()) if (f.getName().equals(name) && Modifier.isStatic(f.getModifiers())) all.add(f); for (IMethodBinding m : in.getDeclaredMethods()) if (m.getName().equals(name) && Modifier.isStatic(m.getModifiers())) all.add(m); for (ITypeBinding t : in.getDeclaredTypes()) if (t.getName().equals(name)) all.add(t); return all.size() == 1 ? all.get(0) : null;
  }
  @Override public boolean visit(SimpleName n) {
    ASTNode up = n.getParent(); if (n.isDeclaration() || n.isVar() || up instanceof MethodDeclaration) return true; IBinding b = n.resolveBinding(); if (b == null || b.isRecovered() || b instanceof ITypeBinding t && (t.isTypeVariable() || t.isPrimitive())) return true;
    if (b instanceof IVariableBinding v && !v.isField()) { if (v.getDeclaringMethod() != null && v.getDeclaringMethod().isCompactConstructor()) component(n, v); return true; } if (b instanceof IMethodBinding m && up instanceof MemberRef ref && !isOnly(m, ref)) return true;
    Report.Problem p = use(n, b); if (p == null || !(b instanceof IMethodBinding m) || !(up instanceof MethodInvocation call)) return true; String other = INSTEAD.get(Code.name(m.getDeclaringClass()) + "." + m.getName()); if (other == null) return true;
    p.fix("Replace method call", n, other); return true;
  }
  /** The one value of an annotation without its name. */
  @Override public boolean visit(SingleMemberAnnotation n) { ITypeBinding t = n.resolveTypeBinding(); if (t != null) for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals("value")) use(n.getValue(), m); return true; }
  /** In the short constructor of a record a name means the component. */
  private void component(SimpleName n, IVariableBinding v) { for (IVariableBinding f : v.getDeclaringMethod().getDeclaringClass().getDeclaredFields()) if (isComponent(f) && f.getName().equals(v.getName()) && isOld(f)) { use(n, f); return; } }
  /** Whether "Class#name" in a documentation comment means one method. */
  private static boolean isOnly(IMethodBinding m, MemberRef at) { int count = 0; for (IMethodBinding other : m.getDeclaringClass().getDeclaredMethods()) if (other.getName().equals(m.getName())) count++; return count == 1; }

  /** A method that is only named makes an object of its interface, a deprecated one maybe. */
  private void made(MethodReference n) { ITypeBinding t = n.resolveTypeBinding(); if (t != null) use(n, t); }
  @Override public boolean visit(ExpressionMethodReference n) { made(n); return true; }
  @Override public boolean visit(TypeMethodReference n) { made(n); return true; }
  @Override public boolean visit(SuperMethodReference n) { made(n); return true; }

  // ---- constructors
  private void constructor(ASTNode at, int start, int end, IMethodBinding m) { if (m == null || m.isDefaultConstructor()) return; IMethodBinding own = m.getMethodDeclaration(); if (isGone(own) || isOld(own)) use(at, start, end, own); }
  private void constructor(ASTNode at, IMethodBinding m) { constructor(at, at.getStartPosition(), Code.end(at), m); }
  static ASTNode name(Type t) { return t instanceof ParameterizedType p ? name(p.getType()) : t instanceof SimpleType s ? last(s.getName()) : t instanceof QualifiedType q ? q.getName() : t instanceof NameQualifiedType q ? q.getName() : t; }
  @Override public boolean visit(ClassInstanceCreation n) { IMethodBinding m = n.resolveConstructorBinding(); if (n.getAnonymousClassDeclaration() != null && m != null) m = above(m, n.getType().resolveBinding()); constructor(n.getAnonymousClassDeclaration() != null ? n.getType() : name(n.getType()), m); return true; }
  /** The constructor of the superclass that an anonymous class calls. */
  private static IMethodBinding above(IMethodBinding own, ITypeBinding type) {
    if (type == null || type.isInterface()) return null; ITypeBinding[] given = own.getParameterTypes();
    for (IMethodBinding m : type.getDeclaredMethods()) if (m.isConstructor() && m.getParameterTypes().length == given.length) { boolean same = true; for (int i = 0; i < given.length; i++) same &= m.getParameterTypes()[i].getErasure().isEqualTo(given[i].getErasure()); if (same) return m; } return null;
  }
  @Override public boolean visit(SuperConstructorInvocation n) { int at = text.find("super", n.getExpression() == null ? n.getStartPosition() : Code.end(n.getExpression()), Code.end(n)); if (at >= 0) constructor(n, at, at + 5, n.resolveConstructorBinding()); return true; }
  @Override public boolean visit(CreationReference n) { made(n); IMethodBinding m = n.resolveMethodBinding(); ITypeBinding t = n.getType().resolveBinding(); if (t == null || t.isArray()) return true; int end = Code.end(n); use(n, end - 3, end, m == null || m.isDefaultConstructor() ? t : m); return true; }
  /** What a class calls above itself without a word about it. */
  private void silent(SimpleName at, ITypeBinding own) { ITypeBinding up = own == null ? null : own.getSuperclass(); if (up != null) for (IMethodBinding m : up.getDeclaredMethods()) if (m.isConstructor() && m.getParameterTypes().length == 0) constructor(at, m); }
  @Override public boolean visit(TypeDeclaration n) { if (!n.isInterface()) { boolean own = false; for (MethodDeclaration m : n.getMethods()) own |= m.isConstructor(); if (!own) silent(n.getName(), n.resolveBinding()); } return true; }

  // ---- overriding
  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); if (own == null) return true; if (n.isConstructor()) { List<?> body = n.getBody() == null ? List.of() : n.getBody().statements(); if (body.isEmpty() || !(body.get(0) instanceof SuperConstructorInvocation || body.get(0) instanceof ConstructorInvocation)) silent(n.getName(), own.getDeclaringClass()); return true; }
    List<IMethodBinding> all = next(own, own.getDeclaringClass(), new HashSet<>()); if (all.isEmpty() && own.getDeclaringClass().isInterface() && !Modifier.isStatic(own.getModifiers())) for (IMethodBinding m : r.unit.getAST().resolveWellKnownType("java.lang.Object").getDeclaredMethods()) if (own.isSubsignature(m)) all.add(m);
    boolean told = false; for (IMethodBinding up : all) { boolean leaves = isGone(up); if (told || !(leaves ? gone : old && isOld(up) && !(Modifier.isAbstract(up.getModifiers()) && r.on("Deprecation.IGNORE_ABSTRACT_DEPRECATED_OVERRIDES")))) continue; told = true; r.add(leaves ? GONE : OLD, n.getName(), "The method overrides one of '" + up.getDeclaringClass().getErasure().getName() + "' that is " + (leaves ? "going to be removed" : "deprecated")); } return true;
  }
  /** The nearest methods above that a method overrides. */
  private static List<IMethodBinding> next(IMethodBinding m, ITypeBinding in, Set<String> seen) {
    List<ITypeBinding> up = new ArrayList<>(); if (in.getSuperclass() != null) up.add(in.getSuperclass()); up.addAll(List.of(in.getInterfaces())); List<IMethodBinding> all = new ArrayList<>();
    for (ITypeBinding t : up) { if (!seen.add(t.getErasure().getKey())) continue; IMethodBinding found = null; for (IMethodBinding other : t.getDeclaredMethods()) if (other.getName().equals(m.getName()) && other.getParameterTypes().length == m.getParameterTypes().length && m.overrides(other)) found = other.getMethodDeclaration(); if (found != null) all.add(found); else all.addAll(next(m, t, seen)); } return all;
  }
}
