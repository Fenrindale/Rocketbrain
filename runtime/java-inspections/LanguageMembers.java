import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections about classes and methods: what they override, and what is missing or too much in their declaration. */
final class LanguageMembers extends ASTVisitor {
  private static final String OVERRIDE = "MissingOverrideAnnotation", STATIC = "MethodMayBeStatic", SAFE = "SafeVarargsDetector", FINAL = "TypeParameterExtendsFinalClass", REACHED = "MethodOverridesInaccessibleMethodOfSuper", SYNCHRONIZED = "NonSynchronizedMethodOverridesSynchronizedMethod";
  private static final Set<String> STREAMED = Set.of("readObject", "writeObject", "readObjectNoData", "readResolve", "writeReplace");
  private final Report r; private final LanguageText t;
  // The methods of this file, those of their superclasses that each overrides, and the other way round by the key of the upper method.
  private final Map<MethodDeclaration, List<IMethodBinding>> above = new HashMap<>(); private final Map<String, List<MethodDeclaration>> below = new HashMap<>();
  // Methods that a subclass uses to implement an interface of its own.
  private final Set<String> taken = new HashSet<>();
  LanguageMembers(Report report, LanguageText text) { r = report; t = text; }

  @Override public boolean visit(CompilationUnit n) {
    if (r.on(OVERRIDE) || r.on(STATIC)) n.accept(new ASTVisitor() {
      @Override public boolean visit(MethodDeclaration m) {
        IMethodBinding own = m.resolveBinding(); if (own == null || r.isMade(m) || own.isConstructor() || Modifier.isStatic(own.getModifiers()) || Modifier.isPrivate(own.getModifiers())) return true;
        List<IMethodBinding> up = new ArrayList<>(); overridden(own, own.getDeclaringClass(), up, new HashSet<>()); above.put(m, up); for (IMethodBinding one : up) below.computeIfAbsent(one.getKey(), key -> new ArrayList<>()).add(m); return true;
      }
      @Override public boolean visit(TypeDeclaration d) { ITypeBinding own = d.resolveBinding(); if (own != null && !d.isInterface() && r.on(STATIC)) implemented(own); return true; }
    });
    return true;
  }
  private void implemented(ITypeBinding own) {
    Set<String> wanted = new HashSet<>(); for (ITypeBinding i : own.getInterfaces()) names(i, wanted, new HashSet<>()); if (wanted.isEmpty()) return;
    for (ITypeBinding up = own.getSuperclass(); up != null && up.isFromSource(); up = up.getSuperclass()) for (IMethodBinding m : up.getDeclaredMethods()) if (wanted.contains(m.getName() + m.getParameterTypes().length)) taken.add(m.getMethodDeclaration().getKey());
  }
  private static void names(ITypeBinding i, Set<String> out, Set<String> seen) { if (!seen.add(i.getKey())) return; for (IMethodBinding m : i.getDeclaredMethods()) out.add(m.getName() + m.getParameterTypes().length); for (ITypeBinding up : i.getInterfaces()) names(up, out, seen); }
  /** The methods of the classes and interfaces above that a method overrides. */
  static List<IMethodBinding> overridden(IMethodBinding m) { List<IMethodBinding> all = new ArrayList<>(); if (m != null) overridden(m, m.getDeclaringClass(), all, new HashSet<>()); return all; }
  private static void overridden(IMethodBinding m, ITypeBinding in, List<IMethodBinding> out, Set<String> seen) {
    List<ITypeBinding> up = new ArrayList<>(List.of(in.getInterfaces())); if (in.getSuperclass() != null) up.add(in.getSuperclass());
    for (ITypeBinding t : up) { if (!seen.add(t.getErasure().getKey())) continue; for (IMethodBinding other : t.getDeclaredMethods()) if (other.getName().equals(m.getName()) && other.getParameterTypes().length == m.getParameterTypes().length && m.overrides(other)) out.add(other.getMethodDeclaration()); overridden(m, t, out, seen); }
  }
  private List<MethodDeclaration> overriding(IMethodBinding own) { return below.getOrDefault(own.getMethodDeclaration().getKey(), List.of()); }

  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); if (own == null || r.isMade(n)) return true; String name = n.getName().getIdentifier();
    if (above.containsKey(n) && r.on(OVERRIDE)) override(n, own); if (r.on(STATIC)) still(n, own); if (n.isVarargs() && r.on(SAFE)) safe(n, own); if (n.isConstructor()) return true;
    if (r.on(REACHED) && !STREAMED.contains(name)) unreached(n, own); if (r.on(SYNCHRONIZED) && !Modifier.isSynchronized(n.getModifiers()) && !Modifier.isStatic(n.getModifiers()) && !Modifier.isPrivate(n.getModifiers())) unlocked(n, own);
    ITypeBinding in = own.getDeclaringClass(); if (in == null) return true;
    if (in.isInterface() && !in.isAnnotation() && n.parameters().isEmpty() && own.getReturnType().isPrimitive() && (name.equals("clone") || name.equals("finalize") && !Code.isPrimitive(own.getReturnType(), "void"))) r.add("InterfaceMethodClashesWithObject", n.getName(), "No class can implement '" + name + "()': 'Object' has a method like it with another result");
    if (r.on("MethodNameSameAsClassName") && in.getName().equals(name)) {
      Report.Problem p = r.add("MethodNameSameAsClassName", n.getName(), "The method has the name of its class and looks like a constructor");
      if (n.getBody() == null || in.isInterface() || n.getReturnType2() == null || has(in, own)) return true; String title = "Make method constructor";
      for (Object item : n.modifiers()) if (item instanceof Modifier m && !m.isPublic() && !m.isProtected() && !m.isPrivate()) p.fix(title, m.getStartPosition(), t.blanks(Code.end(m)), ""); p.fix(title, n.getReturnType2().getStartPosition(), t.blanks(Code.end(n.getReturnType2())), "");
    }
    return true;
  }
  private static boolean has(ITypeBinding in, IMethodBinding like) { for (IMethodBinding m : in.getDeclaredMethods()) if (m.isConstructor() && !m.isDefaultConstructor() && isSame(m, like)) return true; return false; }
  private static boolean isSame(IMethodBinding a, IMethodBinding b) { ITypeBinding[] x = a.getMethodDeclaration().getParameterTypes(), y = b.getMethodDeclaration().getParameterTypes(); if (x.length != y.length) return false; for (int i = 0; i < x.length; i++) if (!x[i].getErasure().isEqualTo(y[i].getErasure())) return false; return true; }

  // ---- overriding
  private static boolean isOfObject(IMethodBinding m) { ITypeBinding[] of = m.getParameterTypes(); return of.length == 0 ? m.getName().equals("toString") || m.getName().equals("hashCode") : of.length == 1 && m.getName().equals("equals") && Code.is(of[0], "java.lang.Object"); }
  static boolean isMarked(MethodDeclaration n) { for (Object item : n.modifiers()) if (item instanceof Annotation a) { String name = a.getTypeName().getFullyQualifiedName(); if (name.equals("Override") || name.equals("java.lang.Override")) return true; } return false; }
  private void override(MethodDeclaration n, IMethodBinding own) {
    if (r.on("MissingOverrideAnnotation.ignoreObjectMethods") && isOfObject(own)) return; boolean accessor = n.getParent() instanceof RecordDeclaration d && n.parameters().isEmpty() && d.recordComponents().stream().anyMatch(c -> ((VariableDeclaration) c).getName().getIdentifier().equals(own.getName()));
    boolean missing = !isMarked(n) && (accessor || !above.get(n).isEmpty()) && !(n.getParent() instanceof AnonymousClassDeclaration && r.on("MissingOverrideAnnotation.ignoreAnonymousClassMethods"));
    List<MethodDeclaration> rest = !r.on("MissingOverrideAnnotation.warnInSuper") ? List.of() : overriding(own).stream().filter(m -> !isMarked(m)).toList(); if (!missing && rest.isEmpty()) return;
    Report.Problem p = r.add(OVERRIDE, n.getName(), missing ? "'" + own.getName() + "()' overrides another method and has no '@Override'" : "Methods that override '" + own.getName() + "()' have no '@Override'"); String title = !missing ? "Annotate overriding methods with '@Override'" : rest.isEmpty() ? "Annotate method with '@Override'" : "Annotate overriding methods and self with '@Override'";
    if (missing) annotate(p, title, n, "@Override"); for (MethodDeclaration m : rest) annotate(p, title, m, "@Override");
  }
  @Override public boolean visit(AnnotationTypeMemberDeclaration n) {
    IMethodBinding own = n.resolveBinding(); if (own == null || !r.on(OVERRIDE) || !r.on("MissingOverrideAnnotation.warnInSuper")) return true; List<MethodDeclaration> rest = overriding(own).stream().filter(m -> !isMarked(m)).toList(); if (rest.isEmpty()) return true;
    Report.Problem p = r.add(OVERRIDE, n.getName(), "Methods that override '" + own.getName() + "()' have no '@Override'"); for (MethodDeclaration m : rest) annotate(p, "Annotate overriding methods with '@Override'", m, "@Override"); return true;
  }
  private void annotate(Report.Problem p, String title, BodyDeclaration n, String text) { int at = t.begin(n); p.fix(title, at, at, text + r.line(at)); }
  /** Where a modifier goes: behind the annotations and "public", "protected" or "private", and those of the given ones. */
  private int modifiers(BodyDeclaration n, String... before) {
    int at = t.begin(n); for (Object item : n.modifiers()) if (item instanceof Annotation a) at = t.skip(Code.end(a)); else if (item instanceof Modifier m && (m.isPublic() || m.isProtected() || m.isPrivate() || List.of(before).contains(m.getKeyword().toString()))) at = t.skip(Code.end(m)); else break; return at;
  }

  private void unreached(MethodDeclaration n, IMethodBinding own) {
    ITypeBinding in = own.getDeclaringClass(); if (in == null || in.isInterface()) return;
    for (ITypeBinding up = in.getSuperclass(); up != null; up = up.getSuperclass()) for (IMethodBinding m : up.getDeclaredMethods()) {
      if (m.isConstructor() || !m.getName().equals(own.getName()) || Modifier.isPublic(m.getModifiers()) || Modifier.isProtected(m.getModifiers()) || !Modifier.isPrivate(m.getModifiers()) && LanguageScope.isSamePackage(up, in) || !isAlike(m, own)) continue;
      r.add(REACHED, n.getName(), "'" + own.getName() + "()' looks like it overrides a method of '" + up.getErasure().getName() + "', which " + (Modifier.isPrivate(m.getModifiers()) ? "is 'private'" : "only its own package can see")); return;
    }
  }
  /** Whether a method would override the other one if it could see it: the parameters are the same, or the erased ones. */
  private static boolean isAlike(IMethodBinding up, IMethodBinding own) {
    ITypeBinding[] x = up.getParameterTypes(), y = own.getParameterTypes(); if (x.length != y.length) return false; boolean open = up.getTypeParameters().length > 0 && own.getTypeParameters().length > 0;
    for (int i = 0; i < x.length; i++) if (!x[i].getErasure().isEqualTo(y[i].getErasure()) || y[i].isParameterizedType() && !x[i].isEqualTo(y[i]) && !open) return false; return true;
  }
  private void unlocked(MethodDeclaration n, IMethodBinding own) {
    for (ITypeBinding up = own.getDeclaringClass().getSuperclass(); up != null; up = up.getSuperclass()) for (IMethodBinding m : up.getDeclaredMethods()) {
      if (!m.getName().equals(own.getName()) || m.getParameterTypes().length != own.getParameterTypes().length || !own.overrides(m)) continue; if (!Modifier.isSynchronized(m.getModifiers())) return;
      Report.Problem p = r.add(SYNCHRONIZED, n.getName(), "'" + own.getName() + "()' overrides a 'synchronized' method and is not 'synchronized' itself"); int at = modifiers(n, "static", "final"); if (!Modifier.isAbstract(n.getModifiers())) p.fix("Make 'synchronized'", at, at, "synchronized "); return;
    }
  }

  // ---- static
  private void still(MethodDeclaration n, IMethodBinding own) {
    int m = n.getModifiers(); ITypeBinding in = own.getDeclaringClass(); if (n.getBody() == null || n.isConstructor() || in == null || Modifier.isStatic(m) || Modifier.isSynchronized(m) || Modifier.isNative(m) || Modifier.isDefault(m) && r.on("MethodMayBeStatic.m_ignoreDefaultMethods") || n.getBody().statements().isEmpty() && r.on("MethodMayBeStatic.m_ignoreEmptyMethods")) return;
    if (r.on("MethodMayBeStatic.m_onlyPrivateOrFinal") && !Modifier.isPrivate(m) && !Modifier.isFinal(m) && !Modifier.isFinal(in.getModifiers()) || STREAMED.contains(own.getName()) || r.level < 16 && !in.isTopLevel() && !Modifier.isStatic(in.getModifiers())) return;
    if (!above.getOrDefault(n, List.of()).isEmpty() || !Modifier.isPrivate(m) && LanguageUnused.isOpen(in) || !overriding(own).isEmpty() || taken.contains(own.getKey()) || n.modifiers().stream().anyMatch(a -> a instanceof Annotation x && isTest(x)) || usesObject(n, own)) return;
    int at = modifiers(n); Report.Problem p = r.add(STATIC, n.getName(), "'" + own.getName() + "()' uses nothing of its object").fix("Make 'static'", at, at, "static "); if (LanguageScope.isOverridable(own)) p.unless(own);
    // A method of a class can't be named through an object.
    if (in.getName().isEmpty()) return; r.unit.accept(new ASTVisitor() { @Override public boolean visit(ExpressionMethodReference u) { if (u.getName().getIdentifier().equals(own.getName()) && !(u.getExpression() instanceof Name q && q.resolveBinding() instanceof ITypeBinding) && u.resolveMethodBinding() != null && u.resolveMethodBinding().getMethodDeclaration().isEqualTo(own)) p.fix("Make 'static'", u.getExpression(), in.getErasure().getName()); return true; } });
  }
  private static boolean isTest(Annotation a) { ITypeBinding type = a.resolveTypeBinding(); return type != null && type.getQualifiedName().matches("(org\\.junit|org\\.testng|junit)\\..*"); }
  private boolean usesObject(MethodDeclaration n, IMethodBinding own) {
    boolean[] used = { false };
    n.accept(new ASTVisitor() {
      private boolean yes() { used[0] = true; return false; }
      @Override public boolean preVisit2(ASTNode node) { return !used[0]; }
      @Override public boolean visit(ThisExpression e) { return yes(); }
      @Override public boolean visit(SuperMethodInvocation e) { return yes(); }
      @Override public boolean visit(SuperFieldAccess e) { return yes(); }
      @Override public boolean visit(SuperMethodReference e) { return yes(); }
      // A name before "::" that is more than a class counts as well.
      @Override public boolean visit(TypeMethodReference e) { return e.getType().isParameterizedType() || e.getType().isArrayType() ? yes() : true; }
      @Override public boolean visit(CreationReference e) { return e.getType().isParameterizedType() ? yes() : true; }
      @Override public boolean visit(SimpleName e) {
        IBinding b = e.resolveBinding(); if (b instanceof ITypeBinding type) { if (e.isDeclaration()) return true; type = type.isArray() ? type.getElementType() : type; if (type.isTypeVariable()) { if (type.getDeclaringClass() != null && type.getDeclaringMethod() == null) return yes(); } else if (type.isMember() && !type.isInterface() && !type.isEnum() && !type.isRecord() && !Modifier.isStatic(type.getErasure().getModifiers()) && !(type.getDeclaringClass() != null && type.getDeclaringClass().isInterface())) return yes(); return true; }
        if (b == null || e.isDeclaration() || Modifier.isStatic(b.getModifiers()) || isQualified(e)) return true;
        // A variable of the method around the class of this one is kept by the object, too.
        if (b instanceof IVariableBinding v && !v.isField() && r.unit.findDeclaringNode(v.getVariableDeclaration()) != null && !isWithin(v.getVariableDeclaration(), n)) return yes();
        ITypeBinding declaring = b instanceof IVariableBinding v && v.isField() ? v.getDeclaringClass() : b instanceof IMethodBinding m && !m.isConstructor() && !m.getMethodDeclaration().isEqualTo(own) ? m.getDeclaringClass() : null; if (declaring == null) return true;
        ASTNode of = LanguageScope.owner(e, b instanceof IVariableBinding v ? v.getVariableDeclaration() : ((IMethodBinding) b).getMethodDeclaration(), declaring); for (ASTNode up = of; up != null; up = up.getParent()) if (up == n) return true; return yes();
      }
    });
    return used[0];
  }
  private boolean isWithin(IBinding b, ASTNode around) { ASTNode at = r.unit.findDeclaringNode(b); return at != null && at.getStartPosition() >= around.getStartPosition() && at.getStartPosition() < Code.end(around); }
  /** Whether a name stands behind something that says whose member it is, or in a place that names no member of an object. */
  private static boolean isQualified(SimpleName e) {
    ASTNode up = e.getParent(); return up instanceof QualifiedName q && q.getName() == e || up instanceof FieldAccess f && f.getName() == e || up instanceof MethodInvocation m && m.getName() == e && m.getExpression() != null || up instanceof MethodReference && !(up instanceof ExpressionMethodReference x && x.getExpression() == e) || up instanceof MemberValuePair v && v.getName() == e;
  }

  // ---- generic types
  private void safe(MethodDeclaration n, IMethodBinding own) {
    ITypeBinding last = own.getParameterTypes().length == 0 ? null : own.getParameterTypes()[own.getParameterTypes().length - 1]; if (last == null || isReifiable(last) || Code.hasAnnotation(own, "java.lang.SafeVarargs") || r.isQuiet("UNCHECKED_WARNING", n.getName().getStartPosition(), Code.end(n.getName()))) return;
    Report.Problem p = r.add(SAFE, n.getName(), "Callers of this method get an unchecked warning about its '...' parameter"); int m = n.getModifiers(); if (n.getBody() == null) return;
    if (n.isConstructor() || Modifier.isStatic(m) || Modifier.isPrivate(m) || Modifier.isFinal(m)) annotate(p, "Annotate as '@SafeVarargs'", n, "@SafeVarargs");
    else if (!own.getDeclaringClass().isInterface()) { String title = "Make final and annotate as '@SafeVarargs'"; int first = t.begin(n), at = modifiers(n); if (at == first) p.fix(title, at, at, "@SafeVarargs" + r.line(at) + "final "); else { annotate(p, title, n, "@SafeVarargs"); p.fix(title, at, at, "final "); } }
  }
  /** Whether the virtual machine still knows the whole type while it runs. */
  static boolean isReifiable(ITypeBinding t) {
    if (t.isArray()) return isReifiable(t.getElementType()); if (t.isTypeVariable() || t.isCapture() || t.isIntersectionType()) return false;
    if (t.isParameterizedType()) for (ITypeBinding a : t.getTypeArguments()) if (!(a.isWildcardType() && (a.getBound() == null || a.isUpperbound() && !a.getBound().isTypeVariable() && Code.is(a.getBound(), "java.lang.Object")))) return false; return t.getDeclaringClass() == null || Modifier.isStatic(t.getModifiers()) || !t.isMember() || t.isInterface() || t.isEnum() || t.isRecord() || isReifiable(t.getDeclaringClass());
  }

  private static boolean isLast(ITypeBinding t) { return t != null && !t.isArray() && !t.isPrimitive() && !t.isTypeVariable() && (Modifier.isFinal(t.getModifiers()) || t.isEnum() || t.isRecord()); }
  @SuppressWarnings("unchecked") @Override public boolean visit(TypeParameter n) {
    if (!r.on("TypeParameterExtendsFinalClass") && !r.on("ExtendsAnnotation") || n.typeBounds().isEmpty()) return true; for (Object bound : n.typeBounds()) annotation((Type) bound); Type first = (Type) n.typeBounds().get(0); if (!isLast(first.resolveBinding())) return true;
    Report.Problem p = r.add(FINAL, n.getName(), "Only '" + first.resolveBinding().getName() + "' itself can stand for '" + n.getName() + "'"); ASTNode in = n.getParent(); List<TypeParameter> all = in instanceof MethodDeclaration m ? m.typeParameters() : in instanceof TypeDeclaration d ? d.typeParameters() : in instanceof RecordDeclaration c ? c.typeParameters() : List.of(); int at = all.indexOf(n); if (at < 0 || n.resolveBinding() == null) return true;
    if (!(in instanceof MethodDeclaration) && isGiven(((AbstractTypeDeclaration) in).resolveBinding())) return true; String title = "Replace type parameter with actual class", key = n.resolveBinding().getKey();
    if (all.size() == 1) { int from = n.getStartPosition(), to = t.find(">", Code.end(n), r.text.length()) + 1; while (r.text.charAt(from) != '<') from--; while (in instanceof MethodDeclaration && Character.isWhitespace(r.text.charAt(to))) to++; p.fix(title, from, to, ""); } else p.fix(title, at == 0 ? n.getStartPosition() : Code.end(all.get(at - 1)), at == 0 ? all.get(1).getStartPosition() : Code.end(n), "");
    in.accept(new ASTVisitor() { @Override public boolean visit(SimpleName u) { if (u != n.getName() && u.getIdentifier().equals(n.getName().getIdentifier()) && u.resolveBinding() instanceof ITypeBinding b && b.getKey().equals(key)) p.fix(title, u, r.text(first)); return false; } }); return true;
  }
  /** Whether this file gives type arguments to a class: they would be too many then. */
  private boolean isGiven(ITypeBinding type) { boolean[] found = { type == null }; r.unit.accept(new ASTVisitor() { @Override public boolean visit(ParameterizedType n) { ITypeBinding b = n.resolveBinding(); found[0] |= b != null && b.getErasure().isEqualTo(type.getErasure()); return !found[0]; } }); return found[0]; }
  @Override public boolean visit(WildcardType n) {
    if (!r.on(FINAL) || n.getBound() == null || !n.isUpperBound() || !isLast(n.getBound().resolveBinding())) return true;
    for (ASTNode at = n, up = n.getParent(); up != null && !(up instanceof Statement || up instanceof AbstractTypeDeclaration); at = up, up = up.getParent()) if (up instanceof MethodDeclaration m && at.getLocationInParent() == MethodDeclaration.PARAMETERS_PROPERTY && m.resolveBinding() != null && Code.overridden(m.resolveBinding()) != null) return true;
    if (!fitsExactly(n)) return true; r.add(FINAL, n.getStartPosition(), n.getStartPosition() + 1, "Only '" + n.getBound().resolveBinding().getName() + "' itself can stand here").fix("Replace type parameter with actual class", n.getStartPosition(), n.getBound().getStartPosition(), ""); return true;
  }
  /** Whether the first value of a variable also fits when the class itself stands for "?". */
  private static boolean fitsExactly(WildcardType n) {
    List<Integer> way = new ArrayList<>(); ASTNode at = n; while (at.getParent() instanceof ParameterizedType up) { way.add(0, up.typeArguments().indexOf(at)); at = up; } ASTNode up = at.getParent(); Expression value; ITypeBinding from;
    if (up instanceof VariableDeclarationStatement || up instanceof VariableDeclarationExpression) { value = ((VariableDeclaration) (up instanceof VariableDeclarationStatement s ? s.fragments() : ((VariableDeclarationExpression) up).fragments()).get(0)).getInitializer(); from = value == null ? null : value.resolveTypeBinding(); }
    else if (up instanceof SingleVariableDeclaration v && up.getParent() instanceof EnhancedForStatement f) { value = f.getExpression(); from = LanguageCasts.item(value.resolveTypeBinding()); } else return !(up instanceof SingleVariableDeclaration && up.getParent() instanceof LambdaExpression);
    value = value == null ? null : Code.bare(value); if (value == null || from == null || from.isNullType()) return true; if (value instanceof LambdaExpression l) return l.parameters().isEmpty() || !(l.parameters().get(0) instanceof SingleVariableDeclaration); if (value instanceof ConditionalExpression || value instanceof SwitchExpression || value instanceof MethodReference) return false;
    ITypeBinding wanted = ((Type) at).resolveBinding(); if (wanted == null) return true; from = LanguagePairs.as(from, Code.name(wanted));
    for (int i : way) { if (from == null || from.isRawType() || from.getTypeArguments().length <= i) return true; from = from.getTypeArguments()[i]; } return from.isEqualTo(n.getBound().resolveBinding());
  }

  // ---- classes
  private void annotation(Type type) { ITypeBinding b = type.resolveBinding(); if (b != null && b.isAnnotation()) r.add("ExtendsAnnotation", type, "'" + b.getName() + "' is an annotation, which nothing should extend"); }
  /** What a class extends and implements; clause: the word in front of the interfaces, from: the end of what stands before it. */
  private void heritage(ITypeBinding own, Type above, List<Type> interfaces, String clause, int from) {
    for (Type type : interfaces) annotation(type); if (!r.on("RedundantImplements") || own == null) return;
    for (Type type : interfaces) {
      ITypeBinding b = type.resolveBinding(); if (b == null || !b.isInterface() || r.on("RedundantImplements.ignoreSerializable") && Code.is(b, "java.io.Serializable") || r.on("RedundantImplements.ignoreCloneable") && Code.is(b, "java.lang.Cloneable")) continue; ITypeBinding by = own.getSuperclass() != null && LanguageScope.isBelow(own.getSuperclass(), b) ? own.getSuperclass() : null;
      for (Type other : interfaces) { ITypeBinding o = other.resolveBinding(); if (by == null && other != type && o != null && !o.getErasure().isEqualTo(b.getErasure()) && LanguageScope.isBelow(o, b)) by = o; } if (by == null) continue;
      Report.Problem p = r.add("RedundantImplements", type, "'" + by.getErasure().getName() + "' already brings '" + b.getErasure().getName() + "'"); String title = "Remove redundant interface declaration"; int at = interfaces.indexOf(type);
      int start = type.getStartPosition(), end = Code.end(type); if (at < interfaces.size() - 1) { int comma = t.find(",", end, interfaces.get(at + 1).getStartPosition()); p.fix(title, start, t.blanks(end), "").fix(title, comma, t.blanks(comma + 1), ""); continue; }
      int before = at > 0 ? t.find(",", Code.end(interfaces.get(at - 1)), start) : t.find(clause, from, start); if (before < 0) continue; if (at > 0) p.fix(title, before, before + 1, "").fix(title, start, end, ""); else p.fix(title, before, t.blanks(before + clause.length()), "").fix(title, start, t.blanks(end), "");
    }
  }
  @SuppressWarnings("unchecked") @Override public boolean visit(TypeDeclaration n) {
    int from = Code.end(n.getSuperclassType() != null ? n.getSuperclassType() : n.typeParameters().isEmpty() ? n.getName() : (ASTNode) n.typeParameters().get(n.typeParameters().size() - 1)); if (n.getSuperclassType() != null) annotation(n.getSuperclassType());
    heritage(n.resolveBinding(), n.getSuperclassType(), n.superInterfaceTypes(), n.isInterface() ? "extends" : "implements", from); type(n, n.getName(), n.getName().getStartPosition(), Code.end(n.getName()), n.resolveBinding(), n.bodyDeclarations()); if (!n.isInterface()) serial(n, n.getName(), n.resolveBinding()); return true;
  }
  @SuppressWarnings("unchecked") @Override public boolean visit(EnumDeclaration n) { heritage(n.resolveBinding(), null, n.superInterfaceTypes(), "implements", Code.end(n.getName())); return true; }
  @SuppressWarnings("unchecked") @Override public boolean visit(RecordDeclaration n) {
    heritage(n.resolveBinding(), null, n.superInterfaceTypes(), "implements", Code.end(n.recordComponents().isEmpty() ? n.getName() : (ASTNode) n.recordComponents().get(n.recordComponents().size() - 1))); type(n, n.getName(), n.getName().getStartPosition(), Code.end(n.getName()), n.resolveBinding(), n.bodyDeclarations());
    if (r.on(SAFE) && !n.recordComponents().isEmpty() && ((SingleVariableDeclaration) n.recordComponents().get(n.recordComponents().size() - 1)).isVarargs()) record(n); return true;
  }
  /** The constructor that a record has without writing it down. */
  private void record(RecordDeclaration n) {
    for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m && m.isCompactConstructor()) { compact(n, m); return; } else if (item instanceof MethodDeclaration m && m.isConstructor() && m.parameters().size() == n.recordComponents().size() && m.isVarargs()) return;
    IVariableBinding last = ((SingleVariableDeclaration) n.recordComponents().get(n.recordComponents().size() - 1)).resolveBinding(); if (last == null || isReifiable(last.getType())) return; int at = t.find("{", Code.end((ASTNode) n.recordComponents().get(n.recordComponents().size() - 1)), Code.end(n)) + 1; if (at == 0) return; String line = r.line(n.getStartPosition()) + "    ";
    r.add(SAFE, n.getName(), "Callers of this constructor get an unchecked warning about its '...' parameter").fix("Annotate as '@SafeVarargs'", at, at, line + "@SafeVarargs" + line + "public " + n.getName().getIdentifier() + " {" + line + "}" + line.substring(0, line.length() - 4));
  }
  private void compact(RecordDeclaration n, MethodDeclaration m) {
    IVariableBinding last = ((SingleVariableDeclaration) n.recordComponents().get(n.recordComponents().size() - 1)).resolveBinding(); if (last == null || isReifiable(last.getType()) || Code.hasAnnotation(m.resolveBinding(), "java.lang.SafeVarargs")) return;
    annotate(r.add(SAFE, m.getName(), "Callers of this constructor get an unchecked warning about its '...' parameter"), "Annotate as '@SafeVarargs'", m, "@SafeVarargs");
  }
  @SuppressWarnings("unchecked") @Override public boolean visit(AnonymousClassDeclaration n) {
    if (!(n.getParent() instanceof ClassInstanceCreation c)) return true; type(n, c.getType(), c.getType().getStartPosition(), Code.end(n), n.resolveBinding(), n.bodyDeclarations()); Type type = c.getType(); if (!r.on("SerializableHasSerialVersionUIDField.ignoreAnonymousInnerClasses")) serial(n, LanguageOld.name(type), n.resolveBinding()); return true;
  }
  /** "equals" without "hashCode", or the other way round. */
  private void type(ASTNode n, ASTNode name, int from, int to, ITypeBinding own, List<BodyDeclaration> members) {
    if (!r.on("EqualsAndHashcode") || own == null || own.isInterface()) return; boolean equals = false, hash = false;
    for (BodyDeclaration item : members) if (item instanceof MethodDeclaration m && !Modifier.isStatic(m.getModifiers()) && m.resolveBinding() != null && isOfObject(m.resolveBinding()) && !r.isMade(m)) { boolean still = Modifier.isAbstract(m.getModifiers()); if (m.getName().getIdentifier().equals("equals")) equals |= !still; else if (m.getName().getIdentifier().equals("hashCode")) hash |= !still; }
    if (equals && !hash || hash && !equals && !own.isRecord()) r.add("EqualsAndHashcode", from, to, "The class has '" + (equals ? "equals()" : "hashCode()") + "' but no '" + (equals ? "hashCode()" : "equals()") + "'");
  }

  // ---- serialization
  private void serial(ASTNode n, ASTNode name, ITypeBinding own) {
    if (!r.on("SerializableHasSerialVersionUIDField") || own == null || r.isMade(n) || !Code.isA(own, "java.io.Serializable")) return; for (IVariableBinding f : own.getDeclaredFields()) if (f.getName().equals("serialVersionUID")) return;
    for (IMethodBinding m : own.getDeclaredMethods()) if (m.getName().equals("writeReplace") && m.getParameterTypes().length == 0) return; for (String one : r.value("SerializableHasSerialVersionUIDField.superClassList", "java.awt.Component").split(",")) if (!one.isBlank() && Code.isA(own, one.strip())) return;
    Report.Problem p = r.add("SerializableHasSerialVersionUIDField", name, "The class can be serialized and has no 'serialVersionUID'"); Long number = LanguageSerial.number(n, own); int at = n instanceof AnonymousClassDeclaration ? n.getStartPosition() + 1 : t.opened(n) + 1; if (number == null || at == 0) return;
    // It goes behind the constants at the top.
    for (Object one : n instanceof AbstractTypeDeclaration d ? d.bodyDeclarations() : List.of()) if (one instanceof FieldDeclaration f && Modifier.isStatic(f.getModifiers()) && Modifier.isFinal(f.getModifiers())) at = t.behind(f); else break; String line = r.line(n.getStartPosition()) + "    ";
    p.fix("Create constant field 'serialVersionUID' in '" + shown(n) + "'", at, at, line + (r.level >= 14 ? "@~java.io.Serial" + line : "") + "private static final long serialVersionUID = " + number + "L;" + (r.text.charAt(t.skip(at)) == '}' ? line.substring(0, line.length() - 4) : ""));
  }
  /** A class with the methods and classes around it: "Local in m() in Holder". */
  private static String shown(ASTNode n) {
    String own = n instanceof AbstractTypeDeclaration d ? d.getName().getIdentifier() : "Anonymous"; for (ASTNode up = n.getParent(); up != null; up = up.getParent()) if (up instanceof MethodDeclaration m) return own + " in " + m.getName().getIdentifier() + "() in " + shown(m.getParent()); else if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof FieldDeclaration d) return own + " in " + f.getName() + " in " + shown(d.getParent()); else if (up instanceof AbstractTypeDeclaration || up instanceof AnonymousClassDeclaration) return own + " in " + shown(up); return own;
  }

  // ---- @deprecated
  @Override public void preVisit(ASTNode n) {
    if (!(n instanceof BodyDeclaration d) || d.getJavadoc() == null || d.getParent() instanceof TypeDeclarationStatement || !r.on("MissingDeprecatedAnnotation") || r.isMade(d)) return; SimpleName name = d instanceof AbstractTypeDeclaration t ? t.getName() : d instanceof MethodDeclaration m ? m.getName() : d instanceof FieldDeclaration f ? ((VariableDeclaration) f.fragments().get(0)).getName() : d instanceof EnumConstantDeclaration c ? c.getName() : d instanceof AnnotationTypeMemberDeclaration a ? a.getName() : null;
    if (name == null || d.getJavadoc().tags().stream().noneMatch(tag -> String.valueOf(((TagElement) tag).getTagName()).startsWith("@deprecated"))) return; for (Object item : d.modifiers()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().matches("(java\\.lang\\.)?Deprecated")) return;
    annotate(r.add("MissingDeprecatedAnnotation", name, "Only the Javadoc of '" + name.getIdentifier() + "' says that it is deprecated"), "Add '@Deprecated' annotation", d, "@Deprecated");
  }
}
