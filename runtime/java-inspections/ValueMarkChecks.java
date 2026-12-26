import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Annotations about null that say something impossible, or other than the methods and fields they belong with. */
final class ValueMarkChecks {
  private static final String ID = "NullableProblems", REMOVE = "Remove annotation", ADD = "Add annotation"; private static final ValueFact.There YES = ValueFact.There.YES, MAYBE = ValueFact.There.MAYBE, OPEN = ValueFact.There.OPEN;
  private final Report r; private final ValueKnown known; private Map<String, List<MethodDeclaration>> below;
  ValueMarkChecks(Report r, ValueKnown known) { this.r = r; this.known = known; }

  // ---- marks that cannot be where they are
  void variable(SingleVariableDeclaration v) { if (r.on(ID) && !v.isVarargs()) place(v.modifiers(), v.getType(), v); }
  void variable(VariableDeclarationStatement v) { if (r.on(ID)) place(v.modifiers(), v.getType(), (VariableDeclaration) v.fragments().get(0)); }
  void member(AnnotationTypeMemberDeclaration m) { if (r.on(ID)) place(m.modifiers(), m.getType(), null); }
  void member(EnumConstantDeclaration c) { if (r.on(ID)) wrong(ValueMarks.of(c.modifiers(), null), "A constant of an enum is never null, so it needs no annotation"); }
  void parameter(TypeParameter t) { if (r.on(ID)) wrong(ValueMarks.of(t.modifiers(), null), "A type parameter has no value that this annotation could be about"); }
  private void place(List<?> modifiers, Type type, VariableDeclaration first) {
    List<Annotation> own = ValueMarks.of(modifiers, null); Type of = type instanceof ArrayType t ? t.getElementType() : type; boolean isArray = type instanceof ArrayType || first != null && !first.extraDimensions().isEmpty();
    if (of instanceof PrimitiveType) for (Annotation a : own) if ((ValueMarks.isNever(a) || ValueMarks.isMaybe(a)) && (!isArray || ValueMarks.isExact(a))) {
      Report.Problem p = r.add(ID, a, "'" + of + "' is a type without null, so the annotation says nothing"); if (type instanceof ArrayType t) { int to = ((Dimension) t.dimensions().get(0)).getStartPosition(); ValueMarks.remove(r, p, "Move annotation to array", a); p.fix("Move annotation to array", to, to, " " + r.text(a) + " "); p = p.other(); } ValueMarks.remove(r, p, REMOVE, a);
    }
    List<Annotation> all = ValueMarks.of(modifiers, own.stream().anyMatch(ValueMarks::isExact) ? null : type); if (ValueMarks.first(all, true) != null && ValueMarks.first(all, false) != null) wrong(own, "This says at the same time that the value can be null and that it cannot");
  }
  /** The annotations of JSpecify, for which there are more places where they say nothing. */
  void use(Annotation a) {
    if (!r.on(ID) || !ValueMarks.isExact(a)) { if (r.on(ID) && ValueMarks.isNever(a) && !ValueMarks.isOf(a, "lombok.") && (a.getParent() instanceof FieldDeclaration || a.getParent() instanceof MethodDeclaration || a.getParent().getParent() instanceof MethodDeclaration)) needless(a); return; } ASTNode up = a.getParent(), type = up; while (type.getParent() instanceof ParameterizedType p && p.getType() == type) type = p; StructuralPropertyDescriptor at = type.getLocationInParent();
    if (up instanceof SingleVariableDeclaration v && v.getParent() instanceof EnhancedForStatement || up instanceof TypeParameter || up instanceof MethodDeclaration m && m.isConstructor() || at == CastExpression.TYPE_PROPERTY) return;
    if (up instanceof VariableDeclarationStatement || up instanceof VariableDeclarationExpression || up.getParent() instanceof CatchClause) { if (!r.on(ID + ".!REPORT_NULLABILITY_ANNOTATION_ON_LOCALS")) wrong(List.of(a), "What a local variable can be is seen from the code, so this annotation says nothing"); }
    else if (up instanceof SingleVariableDeclaration && up.getParent() instanceof Pattern) wrong(List.of(a), "A pattern never matches null, so this annotation says nothing");
    else if (up instanceof WildcardType w) { Report.Problem p = r.add(ID, a, "A wildcard has no value that this annotation could be about"); if (w.getBound() == null) { p.fix("Move annotation to upper bound", a.getStartPosition(), Code.end(w), "? extends " + r.text(a) + " Object"); p = p.other(); } ValueMarks.remove(r, p, REMOVE, a); }
    else if (at == TypeDeclaration.SUPERCLASS_TYPE_PROPERTY || at == TypeDeclaration.SUPER_INTERFACE_TYPES_PROPERTY || at == EnumDeclaration.SUPER_INTERFACE_TYPES_PROPERTY || at == RecordDeclaration.SUPER_INTERFACE_TYPES_PROPERTY) wrong(List.of(a), "A class that is extended has no value that this annotation could be about");
    else if (at == MethodDeclaration.THROWN_EXCEPTION_TYPES_PROPERTY) wrong(List.of(a), "What is thrown is never null, so this annotation says nothing");
    else if (at == MethodDeclaration.RECEIVER_TYPE_PROPERTY && ValueMarks.isMaybe(a)) wrong(List.of(a), "The object of a method is never null");
    else if (ValueMarks.isNever(a)) needless(a);
  }
  private void needless(Annotation a) { if (ValueMarks.isMarked(a) && !r.on(ID + ".!REPORT_REDUNDANT_NULLABILITY_ANNOTATION_IN_THE_SCOPE_OF_ANNOTATED_CONTAINER")) wrong(List.of(a), "Here everything is not null unless it says otherwise, so this annotation is not needed"); }
  private void wrong(List<Annotation> all, String message) { for (Annotation a : all) if (ValueMarks.isNever(a) || ValueMarks.isMaybe(a)) ValueMarks.remove(r, r.add(ID, a, message), REMOVE, a); }

  // ---- methods beside those they override
  void method(MethodDeclaration n) {
    if (!r.on(ID)) return; List<Annotation> all = ValueMarks.of(n.modifiers(), n.getReturnType2()); if (n.isConstructor()) { wrong(all, "A constructor gives an object in any case, so the annotation says nothing"); if (n.resolveBinding() != null) given(n); return; }
    if (n.extraDimensions().isEmpty()) place(n.modifiers(), n.getReturnType2(), null); IMethodBinding m = n.resolveBinding(); if (m == null) return; Annotation never = ValueMarks.first(all, true), maybe = ValueMarks.first(all, false); List<IMethodBinding> up = above(m); List<MethodDeclaration> lower = under(m);
    IMethodBinding strict = m.getReturnType().isPrimitive() ? null : up.stream().map(this::promise).filter(o -> o != null && says(o) == YES).findFirst().orElse(null);
    if (strict != null && maybe != null && !r.on(ID + ".!REPORT_NULLABLE_RETURN_OVERRIDES_NOTNULL")) r.add(ID, maybe, "'" + m.getName() + "()' of '" + strict.getDeclaringClass().getErasure().getName() + "' never gives null, so this one must not either");
    else if (strict != null && never == null && maybe == null && known.source(m).gives == MAYBE) r.add(ID, n.getName(), "'" + m.getName() + "()' of '" + strict.getDeclaringClass().getErasure().getName() + "' never gives null, but this one does");
    else if (strict != null && never == null && maybe == null && !r.on(ID + ".!REPORT_NOT_ANNOTATED_METHOD_OVERRIDES_NOTNULL")) mark(r.add(ID, n.getName(), "'" + m.getName() + "()' of '" + strict.getDeclaringClass().getErasure().getName() + "' never gives null, and nothing says it here"), n, strict.getMethodDeclaration().getAnnotations(), strict.getMethodDeclaration().getReturnType());
    if (never != null && maybe == null) { List<MethodDeclaration> bare = lower.stream().filter(o -> said(o.resolveBinding()) != YES).toList(); if (!bare.isEmpty()) lower(r.add(ID, never, "Methods that override this one do not say that they never give null"), "Add missing nullability annotations to overriding methods", bare, -1, never); }
    for (int i = 0; i < n.parameters().size(); i++) parameter(n, (SingleVariableDeclaration) n.parameters().get(i), i, up, lower); reads(n, m); writes(n, m);
  }
  private void parameter(MethodDeclaration n, SingleVariableDeclaration p, int i, List<IMethodBinding> up, List<MethodDeclaration> lower) {
    if (p.resolveBinding() == null || p.resolveBinding().getType().isPrimitive()) return; List<Annotation> all = ValueMarks.of(p.modifiers(), p.getType()); Annotation never = ValueMarks.first(all, true), maybe = ValueMarks.first(all, false);
    if (never != null && maybe == null && !r.on(ID + ".!REPORT_NOTNULL_PARAMETER_OVERRIDES_NULLABLE") && ValueKnown.loose(n.resolveBinding(), i) instanceof IMethodBinding o) { r.add(ID, never, "'" + o.getName() + "()' of '" + o.getDeclaringClass().getErasure().getName() + "' takes null here, so this one must take it too"); return; }
    for (IMethodBinding o : up) {
      ValueFact.There said = ValueKnown.saidOf(o, i); if (said == OPEN && isOuter(o) && ValueLibrary.asks(o, i)) said = YES;
      if (said == YES && never == null && maybe == null && !known.needs(n.resolveBinding(), i) && !r.on(ID + ".!REPORT_NOT_ANNOTATED_METHOD_OVERRIDES_NOTNULL")) { mark(r.add(ID, p.getName(), "'" + p.getName() + "' must not be null in '" + o.getDeclaringClass().getErasure().getName() + "', and nothing says it here"), p, o.getMethodDeclaration().getParameterAnnotations(Math.min(i, o.getParameterTypes().length - 1)), o.getMethodDeclaration().getParameterTypes()[Math.min(i, o.getParameterTypes().length - 1)]); return; }
    }
    if (never == null || maybe != null) return; List<MethodDeclaration> bare = lower.stream().filter(o -> i < o.parameters().size() && ValueKnown.saidOf(o.resolveBinding(), i) == OPEN).toList(); if (!bare.isEmpty()) lower(r.add(ID, never, "Methods that override this one do not say that '" + p.getName() + "' must not be null"), "Annotate overriding method parameters as non-null", bare, i, never);
  }
  /** "class A extends B implements C", where B has a method of C and does not say what C says. */
  void type(AbstractTypeDeclaration n, List<?> interfaces) {
    if (!r.on(ID) || n.resolveBinding() == null) return;
    for (Object o : interfaces) if (((Type) o).resolveBinding() instanceof ITypeBinding t) for (IMethodBinding[] pair : inherited(n.resolveBinding(), t)) if (isLoose((Type) o, pair[0], pair[1])) break;
  }
  private boolean isLoose(Type at, IMethodBinding m, IMethodBinding by) {
    String whose = "'" + m.getName() + "()' of '" + by.getDeclaringClass().getErasure().getName() + "' ", strict = " in '" + m.getDeclaringClass().getErasure().getName() + "'"; ValueFact.There result = says(by);
    if (says(m) == YES && result != YES) { r.add(ID, at, whose + (result == MAYBE ? "can give null, which it must not" : "does not say that it never gives null, as it does") + strict); return true; }
    for (int i = 0; i < m.getParameterTypes().length; i++) if ((ValueKnown.saidOf(m, i) == YES || ValueKnown.saidOf(m, i) == OPEN && isOuter(m) && ValueLibrary.asks(m, i)) && ValueKnown.saidOf(by, i) == OPEN && !(isOuter(by) && ValueLibrary.asks(by, i)) && !known.needs(by, i)) { r.add(ID, at, whose + "does not say that its parameter must not be null, as it does" + strict); return true; }
    return false;
  }
  /** The methods of an interface that a class has only from those above it, which know nothing of the interface. */
  private static List<IMethodBinding[]> inherited(ITypeBinding in, ITypeBinding t) {
    List<IMethodBinding[]> all = new ArrayList<>(); ITypeBinding up = in.getSuperclass(); if (up == null) return all;
    for (IMethodBinding m : methods(t, new ArrayList<>())) if (!up.isSubTypeCompatible(m.getDeclaringClass()) && from(up, m) instanceof IMethodBinding b && from(in, m) == b) all.add(new IMethodBinding[] { m, b }); return all;
  }
  private static List<IMethodBinding> methods(ITypeBinding t, List<IMethodBinding> all) { for (IMethodBinding m : t.getDeclaredMethods()) if (!Modifier.isStatic(m.getModifiers()) && !Modifier.isPrivate(m.getModifiers())) all.add(m); for (ITypeBinding i : t.getInterfaces()) methods(i, all); return all; }
  /** The method that a class has for one of an interface, from itself or from those above it. */
  private static IMethodBinding from(ITypeBinding t, IMethodBinding m) { for (; t != null; t = t.getSuperclass()) for (IMethodBinding o : t.getDeclaredMethods()) if (o.getName().equals(m.getName()) && !Modifier.isStatic(o.getModifiers()) && !Modifier.isPrivate(o.getModifiers()) && o.isSubsignature(m)) return o; return null; }
  private void lower(Report.Problem p, String title, List<MethodDeclaration> all, int i, Annotation as) { for (MethodDeclaration m : all) if (i >= 0 || said(m.resolveBinding()) == OPEN) add(p, title, i < 0 ? m : (ASTNode) m.parameters().get(i), as.resolveAnnotationBinding()); }
  private static ValueFact.There said(IMethodBinding m) { return ValueKnown.said(m.getMethodDeclaration(), m.getMethodDeclaration().getReturnType()); }
  /** The nearest method that says something of its result, from one upwards. */
  private IMethodBinding promise(IMethodBinding m) { if (says(m) != OPEN) return m; for (IMethodBinding o : above(m)) if (promise(o) instanceof IMethodBinding found) return found; return null; }
  private ValueFact.There says(IMethodBinding m) { ValueFact.There own = said(m); return own == OPEN && isOuter(m) && ValueLibrary.promises(m) ? YES : own; }
  private boolean isOuter(IMethodBinding m) { return !m.getDeclaringClass().isFromSource() && !r.on(ID + ".IGNORE_EXTERNAL_SUPER_NOTNULL"); }
  /** The methods that one directly overrides, one for each way up. */
  static List<IMethodBinding> above(IMethodBinding m) { Set<IMethodBinding> all = new LinkedHashSet<>(); if (!m.isConstructor() && !Modifier.isStatic(m.getModifiers()) && !Modifier.isPrivate(m.getModifiers())) above(m, m.getDeclaringClass(), all); return new ArrayList<>(all); }
  private static void above(IMethodBinding m, ITypeBinding in, Set<IMethodBinding> all) {
    List<ITypeBinding> up = new ArrayList<>(List.of(in.getInterfaces())); if (in.getSuperclass() != null) up.add(0, in.getSuperclass());
    next: for (ITypeBinding t : up) { for (IMethodBinding o : t.getDeclaredMethods()) if (o.getName().equals(m.getName()) && !Modifier.isPrivate(o.getModifiers()) && m.overrides(o)) { all.add(o); continue next; } above(m, t, all); }
  }
  /** The methods of this file that override one, at any depth. */
  private List<MethodDeclaration> under(IMethodBinding m) {
    if (below == null) { below = new HashMap<>(); r.unit.accept(new ASTVisitor() { @Override public boolean visit(MethodDeclaration n) { if (n.resolveBinding() != null) for (IMethodBinding o : every(n.resolveBinding(), new LinkedHashSet<>())) below(o, n); return true; }
      private void type(ITypeBinding in) { if (in != null && !in.isInterface()) for (ITypeBinding t : in.getInterfaces()) for (IMethodBinding[] pair : inherited(in, t)) if (r.unit.findDeclaringNode(pair[1].getMethodDeclaration()) instanceof MethodDeclaration d) below(pair[0], d); }
      @Override public boolean visit(TypeDeclaration n) { type(n.resolveBinding()); return true; } @Override public boolean visit(EnumDeclaration n) { type(n.resolveBinding()); return true; } }); }
    return below.getOrDefault(m.getKey(), List.of());
  }
  private void below(IMethodBinding m, MethodDeclaration by) { below.computeIfAbsent(m.getMethodDeclaration().getKey(), k -> new ArrayList<>()).add(by); }
  private static Set<IMethodBinding> every(IMethodBinding m, Set<IMethodBinding> all) { for (IMethodBinding o : above(m)) if (all.add(o)) every(o, all); return all; }

  // ---- fields beside the methods that read and write them
  /** "String getName() { return name; }" */
  private void reads(MethodDeclaration n, IMethodBinding m) {
    if (r.on(ID + ".!REPORT_NOT_ANNOTATED_GETTER") || n.getBody() == null || !n.parameters().isEmpty() || !m.getName().startsWith("get") || n.getBody().statements().size() != 1 || !(n.getBody().statements().get(0) instanceof ReturnStatement s) || !(field(s.getExpression(), m) instanceof IVariableBinding v) || !m.getName().equals("get" + Common.large(v.getName())) || v.getType().isArray() || !v.getType().isEqualTo(m.getReturnType())) return;
    ValueFact.There said = ValueKnown.said(v, v.getType()); List<Annotation> all = ValueMarks.of(n.modifiers(), n.getReturnType2()); Annotation own = ValueMarks.first(all, said != YES); if (said == OPEN || ValueMarks.first(all, said == YES) != null) return;
    ask(r.add(ID, n.getName(), "'" + v.getName() + (said == YES ? "' is never null, and its getter does not say so" : "' can be null, and its getter does not say so")), n, own, v);
  }
  /** "void setName(String name) { this.name = name; }" */
  private void writes(MethodDeclaration n, IMethodBinding m) {
    if (n.getBody() == null || n.parameters().size() != 1 || !m.getName().startsWith("set") || !"void".equals(m.getReturnType().getName()) || n.getBody().statements().size() != 1 || !(n.getBody().statements().get(0) instanceof ExpressionStatement s) || !(Code.bare(s.getExpression()) instanceof Assignment a) || !(field(a.getLeftHandSide(), m) instanceof IVariableBinding v) || !m.getName().equals("set" + Common.large(v.getName()))) return;
    SingleVariableDeclaration p = (SingleVariableDeclaration) n.parameters().get(0); if (a.getOperator() != Assignment.Operator.ASSIGN || p.resolveBinding() == null || !p.resolveBinding().isEqualTo(Code.variable(Code.bare(a.getRightHandSide()))) || !v.getType().isEqualTo(p.resolveBinding().getType())) return; ValueFact.There said = ValueKnown.said(v, v.getType()), own = ValueKnown.said(p.resolveBinding(), p.resolveBinding().getType());
    if (said == YES && own != YES || said == MAYBE && own == OPEN) if (own != OPEN || !known.needs(m, 0)) ask(r.add(ID, p.getName(), "'" + v.getName() + (said == YES ? "' must not be null, and its setter does not say so" : "' can be null, and its setter does not say so")), p, ValueMarks.first(ValueMarks.of(p.modifiers(), p.getType()), false), v);
  }
  /** "Name(String name) { this.name = name; }" */
  private void given(MethodDeclaration n) {
    if (n.getBody() == null || n.parameters().isEmpty() || n.getParent() instanceof RecordDeclaration) return; Map<IVariableBinding, IVariableBinding> all = new LinkedHashMap<>(); Set<IVariableBinding> others = new HashSet<>();
    n.getBody().accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) {
      if (!(s.resolveBinding() instanceof IVariableBinding v) || !v.isField() || !Code.isWritten(s) || ValueKnown.said(v, v.getType()) == OPEN || v.getType().isPrimitive()) return false; v = v.getVariableDeclaration(); ASTNode at = s; while (at.getParent() instanceof FieldAccess || at.getParent() instanceof QualifiedName) at = at.getParent();
      if (!v.getDeclaringClass().isEqualTo(n.resolveBinding().getDeclaringClass()) || !(at.getParent() instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || !(Code.variable(Code.bare(a.getRightHandSide())) instanceof IVariableBinding p) || !p.isParameter() || all.getOrDefault(v, p) != p) others.add(v); else all.put(v, p); return false;
    } });
    for (int i = 0; i < n.parameters().size(); i++) { SingleVariableDeclaration d = (SingleVariableDeclaration) n.parameters().get(i); IVariableBinding p = d.resolveBinding(); if (p == null || p.getType().isPrimitive() || ValueKnown.said(p, p.getType()) != OPEN || known.needs(n.resolveBinding(), i)) continue;
      for (IVariableBinding v : all.keySet()) if (all.get(v).isEqualTo(p) && !others.contains(v)) { boolean isNever = ValueKnown.said(v, v.getType()) == YES; ask(r.add(ID, d.getName(), "'" + v.getName() + (isNever ? "' must not be null, and this parameter for it does not say so" : "' can be null, and this parameter for it does not say so")), d, null, v); }
    }
  }
  /** A field that says it can be null, though every constructor gives it something. */
  void field(FieldDeclaration d) {
    if (!r.on(ID)) return; place(d.modifiers(), d.getType(), (VariableDeclaration) d.fragments().get(0)); Annotation maybe = ValueMarks.first(ValueMarks.of(d.modifiers(), d.getType()), false); if (maybe == null || !Modifier.isFinal(d.getModifiers()) || Modifier.isStatic(d.getModifiers()) || !(d.getParent() instanceof AbstractTypeDeclaration t)) return;
    for (Object o : d.fragments()) if (o instanceof VariableDeclarationFragment f && f.getInitializer() == null && f.resolveBinding() instanceof IVariableBinding v && certain(t, v) instanceof IVariableBinding from) ask(r.add(ID, f.getName(), "Every constructor gives '" + v.getName() + "' something that is not null"), d, maybe, from);
  }
  /** The parameter that a field gets in every constructor, when it is said to be never null. */
  private static IVariableBinding certain(AbstractTypeDeclaration t, IVariableBinding v) {
    IVariableBinding from = null; for (Object o : t.bodyDeclarations()) if (o instanceof MethodDeclaration m && m.isConstructor() && m.getBody() != null) {
      List<?> body = m.getBody().statements(); if (!body.isEmpty() && body.get(0) instanceof ConstructorInvocation) continue; IVariableBinding own = null;
      for (SimpleName s : Code.uses(m.getBody(), v)) if (Code.isWritten(s)) { ASTNode at = s; while (at.getParent() instanceof FieldAccess) at = at.getParent(); if (!(at.getParent() instanceof Assignment a) || !(a.getRightHandSide() instanceof SimpleName given) || !(Code.variable(given) instanceof IVariableBinding p) || !p.isParameter() || ValueKnown.said(p, p.getType()) != YES) return null; own = p; } if (own == null) return null; from = own;
    }
    return from;
  }
  /** The field of the same class that an expression names. */
  private static IVariableBinding field(Expression e, IMethodBinding in) { e = Code.bare(e); if (!(e instanceof SimpleName || e instanceof FieldAccess a && a.getExpression() instanceof ThisExpression || e instanceof QualifiedName)) return null; return Code.variable(e) instanceof IVariableBinding v && v.isField() && v.getDeclaringClass() != null && (!(e instanceof QualifiedName) || Modifier.isStatic(v.getModifiers())) && v.getDeclaringClass().isEqualTo(in.getDeclaringClass()) ? v.getVariableDeclaration() : null; }

  // ---- fixes
  /** Writes the annotation of a field at a method or a parameter too, for the one that says the opposite. */
  private void ask(Report.Problem p, ASTNode at, Annotation old, IVariableBinding as) { for (IAnnotationBinding a : marks(as.getAnnotations(), as.getType().getTypeAnnotations())) { if (old == null) add(p, ADD, at, a); else p.fix(ADD, old, "@~" + a.getAnnotationType().getQualifiedName()); return; } }
  private void mark(Report.Problem p, ASTNode at, IAnnotationBinding[] own, ITypeBinding type) { for (IAnnotationBinding a : marks(own, type.getTypeAnnotations())) { add(p, ADD, at, a); return; } if (usual() != null) add(p, ADD, at, usual()); }
  /** The annotation with which a method above says that its result is never null, or else the one for that that the file uses. */
  static ITypeBinding never(Report r, IMethodBinding m) {
    for (IMethodBinding o : every(m, new LinkedHashSet<>())) for (IAnnotationBinding a : marks(o.getMethodDeclaration().getAnnotations(), o.getMethodDeclaration().getReturnType().getTypeAnnotations())) if (ValueKnown.NEVER.contains(a.getName())) return a.getAnnotationType();
    IAnnotationBinding usual = usual(r); return usual == null ? null : usual.getAnnotationType();
  }
  private static IAnnotationBinding usual(Report r) { IAnnotationBinding[] found = { null }; r.unit.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { return found[0] == null; } @Override public boolean visit(MarkerAnnotation a) { if (ValueMarks.isNever(a)) found[0] = a.resolveAnnotationBinding(); return false; } }); return found[0]; }
  /** The annotation for "never null" that this file already uses. */
  private IAnnotationBinding usual() {
    if (!isAsked) { isAsked = true; usual = usual(r); } return usual;
  }
  private IAnnotationBinding usual; private boolean isAsked;
  private static List<IAnnotationBinding> marks(IAnnotationBinding[] own, IAnnotationBinding[] type) { List<IAnnotationBinding> all = new ArrayList<>(); for (IAnnotationBinding[] some : List.of(own, type)) for (IAnnotationBinding a : some) if (ValueKnown.NEVER.contains(a.getName()) || ValueKnown.MAYBE.contains(a.getName())) all.add(a); return all; }
  /** An annotation of a type stands right before its name, or before the brackets of an array; any other one stands first. */
  private void add(Report.Problem p, String title, ASTNode at, IAnnotationBinding a) {
    String name = "@~" + a.getAnnotationType().getQualifiedName(); List<?> modifiers = at instanceof BodyDeclaration d ? d.modifiers() : ((SingleVariableDeclaration) at).modifiers(); Type type = at instanceof MethodDeclaration m ? m.getReturnType2() : at instanceof FieldDeclaration f ? f.getType() : ((SingleVariableDeclaration) at).getType();
    if (!isOfTypes(a.getAnnotationType())) { int to = modifiers.isEmpty() ? at instanceof MethodDeclaration m && !m.typeParameters().isEmpty() ? r.text.lastIndexOf('<', ((ASTNode) m.typeParameters().get(0)).getStartPosition()) : type.getStartPosition() : ((ASTNode) modifiers.get(0)).getStartPosition(); p.fix(title, to, to, name + (at instanceof BodyDeclaration ? r.line(to) : " ")); return; }
    if (at instanceof SingleVariableDeclaration v && v.isVarargs()) { p.fix(title, Code.end(type), Code.end(type), " " + name + " "); return; } if (type instanceof ArrayType t) { int to = ((Dimension) t.dimensions().get(0)).getStartPosition(); p.fix(title, to, to, " " + name + " "); return; }
    if (type instanceof ParameterizedType t) type = t.getType(); int to = type instanceof SimpleType t && t.getName() instanceof QualifiedName q ? q.getName().getStartPosition() : type instanceof QualifiedType q ? q.getName().getStartPosition() : type.getStartPosition(); p.fix(title, to, to, name + " ");
  }
  private static boolean isOfTypes(ITypeBinding annotation) {
    for (IAnnotationBinding a : annotation.getAnnotations()) if (a.getName().equals("Target")) for (IMemberValuePairBinding pair : a.getDeclaredMemberValuePairs()) for (Object o : pair.getValue() instanceof Object[] some ? some : new Object[] { pair.getValue() }) if (o instanceof IVariableBinding v && v.getName().equals("TYPE_USE")) return true; return false;
  }
}
