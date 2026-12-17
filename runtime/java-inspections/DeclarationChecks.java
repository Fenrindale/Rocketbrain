import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.JavaCore;
import org.eclipse.jdt.core.dom.*;

/** Inspections that look at classes, members and the text around them. */
final class DeclarationChecks extends ASTVisitor {
  private final Report r; private final StatementChecks statements;
  DeclarationChecks(Report report, StatementChecks statements) { r = report; this.statements = statements; }
  private String text(ASTNode n) { return r.text(n); }

  // ---- modifiers
  private static Modifier modifier(BodyDeclaration n, Modifier.ModifierKeyword word) { for (Object item : n.modifiers()) if (item instanceof Modifier m && m.getKeyword() == word) return m; return null; }
  private void unneeded(String id, BodyDeclaration n, Modifier.ModifierKeyword word, String why) { Modifier m = modifier(n, word); if (m == null) return; int to = Code.end(m); while (to < r.text.length() && Character.isWhitespace(r.text.charAt(to))) to++; r.add(id, m, why).fix("Remove '" + word + "' modifier", m.getStartPosition(), to, ""); }
  private void unnecessary(BodyDeclaration n, Modifier.ModifierKeyword word, String where) { unneeded("UnnecessaryModifier", n, word, "The modifier '" + word + "' is not needed " + where); }
  private static final Modifier.ModifierKeyword PUBLIC = Modifier.ModifierKeyword.PUBLIC_KEYWORD, STATIC = Modifier.ModifierKeyword.STATIC_KEYWORD, FINAL = Modifier.ModifierKeyword.FINAL_KEYWORD, ABSTRACT = Modifier.ModifierKeyword.ABSTRACT_KEYWORD, PRIVATE = Modifier.ModifierKeyword.PRIVATE_KEYWORD, PROTECTED = Modifier.ModifierKeyword.PROTECTED_KEYWORD;
  private static boolean isInterface(ASTNode n) { return n instanceof TypeDeclaration t && t.isInterface() || n instanceof AnnotationTypeDeclaration; }
  private void type(AbstractTypeDeclaration n) {
    if (isInterface(n.getParent())) { unnecessary(n, PUBLIC, "for a class inside an interface"); unnecessary(n, STATIC, "for a class inside an interface"); }
    else if (n.getParent() instanceof AbstractTypeDeclaration && !(n instanceof TypeDeclaration t && !t.isInterface())) unnecessary(n, STATIC, "here: " + (n instanceof EnumDeclaration ? "an enum" : n instanceof RecordDeclaration ? "a record" : "an interface") + " inside a class is always static");
    if (isInterface(n)) unnecessary(n, ABSTRACT, "for an interface"); if (n instanceof RecordDeclaration) unnecessary(n, FINAL, "for a record");
    serial(n);
  }
  @Override public boolean visit(EnumDeclaration n) { type(n); for (Object item : n.bodyDeclarations()) if (item instanceof FieldDeclaration f && !Modifier.isFinal(f.getModifiers()) && !Modifier.isStatic(f.getModifiers())) for (Object v : f.fragments()) r.add("NonFinalFieldInEnum", ((VariableDeclarationFragment) v).getName(), "The field '" + ((VariableDeclarationFragment) v).getName() + "' of an enum can change"); return true; }
  @Override public boolean visit(AnnotationTypeDeclaration n) { type(n); return true; }
  @Override public boolean visit(RecordDeclaration n) { type(n); constructor(n); return true; }
  @Override public boolean visit(TypeDeclaration n) {
    type(n); ITypeBinding own = n.resolveBinding();
    if (n.getSuperclassType() != null && Code.is(n.getSuperclassType().resolveBinding(), "java.lang.Object")) r.add("ExtendsObject", n.getSuperclassType(), "Every class extends 'Object'").fix("Remove 'extends Object'", Code.end(n.typeParameters().isEmpty() ? n.getName() : (ASTNode) n.typeParameters().get(n.typeParameters().size() - 1)) + (n.typeParameters().isEmpty() ? 0 : 1), Code.end(n.getSuperclassType()), "");
    if (own != null && !n.isInterface()) { inner(n, own); if (Modifier.isFinal(n.getModifiers())) for (Object item : n.bodyDeclarations()) { BodyDeclaration member = (BodyDeclaration) item; if (member instanceof MethodDeclaration m && Code.overridden(m.resolveBinding()) != null) { unneeded("FinalMethodInFinalClass", m, FINAL, "A method of a final class can't be overridden anyway"); continue; } if (member instanceof MethodDeclaration) unneeded("FinalMethodInFinalClass", member, FINAL, "A method of a final class can't be overridden anyway"); unneeded("ProtectedMemberInFinalClass", member, PROTECTED, "A final class has no subclasses that 'protected' could be meant for"); } }
    if (own != null) fields(n);
    return true;
  }
  @Override public boolean visit(TypeParameter n) { for (Object bound : n.typeBounds()) if (Code.is(((Type) bound).resolveBinding(), "java.lang.Object") && n.typeBounds().size() == 1) r.add("TypeParameterExtendsObject", n, "Every type extends 'Object'").fix("Remove 'extends Object'", Code.end(n.getName()), Code.end(n), ""); return true; }
  @Override public boolean visit(WildcardType n) { if (n.getBound() != null && n.isUpperBound() && Code.is(n.getBound().resolveBinding(), "java.lang.Object")) r.add("TypeParameterExtendsObject", n, "Every type extends 'Object'").fix("Remove 'extends Object'", n, "?"); return true; }
  @Override public boolean visit(Initializer n) { if (n.getBody().statements().isEmpty() && n.getParent() instanceof AbstractTypeDeclaration) r.add("EmptyInitializer", n, "The initializer is empty").fix("Remove initializer", start(n), end(n), ""); return true; }
  private int start(ASTNode n) { int at = n.getStartPosition(); while (at > 0 && (r.text.charAt(at - 1) == ' ' || r.text.charAt(at - 1) == '\t')) at--; return at > 0 && r.text.charAt(at - 1) == '\n' ? at : n.getStartPosition(); }
  private int end(ASTNode n) { int at = Code.end(n); if (start(n) == n.getStartPosition()) return at; while (at < r.text.length() && (r.text.charAt(at) == ' ' || r.text.charAt(at) == '\t')) at++; return r.text.startsWith("\r\n", at) ? at + 2 : r.text.startsWith("\n", at) ? at + 1 : Code.end(n); }

  @Override public boolean visit(FieldDeclaration n) {
    if (isInterface(n.getParent())) for (Modifier.ModifierKeyword word : List.of(PUBLIC, STATIC, FINAL)) unnecessary(n, word, "for a field of an interface");
    for (Object item : n.fragments()) { VariableDeclarationFragment f = (VariableDeclarationFragment) item; array(n.getType(), f.getName(), f.extraDimensions(), n.fragments().size() == 1); IVariableBinding v = f.resolveBinding(); if (v == null) continue; optional(v, n.getType(), "field"); if (Modifier.isPrivate(v.getModifiers())) statements.contents(n.getParent(), f, v); logger(n, f, v); }
    return true;
  }
  @Override public boolean visit(VariableDeclarationStatement n) { for (Object item : n.fragments()) array(n.getType(), ((VariableDeclarationFragment) item).getName(), ((VariableDeclarationFragment) item).extraDimensions(), n.fragments().size() == 1); return true; }
  @Override public boolean visit(SingleVariableDeclaration n) { array(n.getType(), n.getName(), n.extraDimensions(), true); if (n.getParent() instanceof MethodDeclaration && n.resolveBinding() != null) optional(n.resolveBinding(), n.getType(), "parameter"); return true; }
  private void array(Type type, SimpleName name, List<?> dimensions, boolean alone) {
    if (dimensions.isEmpty() || type == null) return; Report.Problem problem = r.add("CStyleArrayDeclaration", name, "The brackets of the array '" + name + "' stand behind the name"); String title = "Replace with Java-style array declaration"; StringBuilder text = new StringBuilder(); for (Object d : dimensions) text.append(text((ASTNode) d));
    if (alone) problem.fix(title, Code.end(type), Code.end(type), text.toString()).fix(title, Code.end(name), Code.end((ASTNode) dimensions.get(dimensions.size() - 1)), "");
  }
  private void optional(IVariableBinding v, Type type, String what) { if (Code.is(v.getType(), "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble")) r.add("OptionalUsedAsFieldOrParameterType", type, "'" + v.getType().getErasure().getName() + "' is the type of the " + what + " '" + v.getName() + "'"); }
  private void logger(FieldDeclaration n, VariableDeclarationFragment f, IVariableBinding v) {
    if (!(Code.bare(f.getInitializer()) instanceof MethodInvocation m) || !Set.of("getLogger", "getLog").contains(m.getName().getIdentifier()) || m.arguments().isEmpty() || v.getDeclaringClass() == null) return; Expression argument = Code.bare(Code.argument(m, 0)); if (Code.calls(argument, "java.lang.Class", "getName", "getSimpleName")) argument = Code.bare(Code.receiver(argument));
    if (argument instanceof TypeLiteral t && t.getType().resolveBinding() instanceof ITypeBinding asked && !Code.name(asked).equals(Code.name(v.getDeclaringClass()))) { for (ITypeBinding up = v.getDeclaringClass(); up != null; up = up.getDeclaringClass()) if (Code.name(up).equals(Code.name(asked))) return; r.add("LoggerInitializedWithForeignClass", t, "The logger is named after the class '" + asked.getName() + "'").fix("Replace with '" + v.getDeclaringClass().getErasure().getName() + ".class'", t, v.getDeclaringClass().getErasure().getName() + ".class"); }
  }

  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); ASTNode parent = n.getParent();
    if (isInterface(parent)) { unnecessary(n, PUBLIC, "for a method of an interface"); unnecessary(n, ABSTRACT, "for a method of an interface"); }
    if (parent instanceof EnumDeclaration && n.isConstructor()) unnecessary(n, PRIVATE, "for the constructor of an enum");
    if (Modifier.isPrivate(n.getModifiers()) && !Code.hasAnnotation(own, "java.lang.SafeVarargs")) unneeded("FinalPrivateMethod", n, FINAL, "A private method can't be overridden anyway"); else if (Modifier.isStatic(n.getModifiers()) && !isInterface(parent) && !(parent instanceof TypeDeclaration t && Modifier.isFinal(t.getModifiers()))) unneeded("FinalStaticMethod", n, FINAL, "A static method can't be overridden, only hidden");
    array(n.getReturnType2(), n.getName(), n.extraDimensions(), true);
    List<ITypeBinding> thrown = new ArrayList<>(); for (Object item : n.thrownExceptionTypes()) thrown.add(((Type) item).resolveBinding());
    for (int i = 0; i < thrown.size(); i++) for (int j = 0; j < thrown.size(); j++) if (i != j && thrown.get(i) != null && thrown.get(j) != null && thrown.get(i).isSubTypeCompatible(thrown.get(j)) && (!thrown.get(i).isEqualTo(thrown.get(j)) || j < i)) { ASTNode at = (ASTNode) n.thrownExceptionTypes().get(i); int from = i > 0 ? Code.end((ASTNode) n.thrownExceptionTypes().get(i - 1)) : at.getStartPosition(), to = i > 0 ? Code.end(at) : ((ASTNode) n.thrownExceptionTypes().get(1)).getStartPosition(); r.add("DuplicateThrows", at, thrown.get(i).isEqualTo(thrown.get(j)) ? "The exception '" + thrown.get(i).getName() + "' is named twice" : "'" + thrown.get(i).getName() + "' is already covered by '" + thrown.get(j).getName() + "'").fix("Remove '" + thrown.get(i).getName() + "'", from, to, ""); break; }
    if (own == null) return true;
    if (n.getName().getIdentifier().equals("finalize") && n.parameters().isEmpty() && Modifier.isPublic(n.getModifiers())) r.add("FinalizeNotProtected", n.getName(), "'finalize()' is public").fix("Make 'protected'", modifier(n, PUBLIC), "protected");
    if (n.getBody() != null && n.getBody().statements().size() == 1 && r.on("RedundantMethodOverride")) same(n, own);
    return true;
  }
  /** A method whose only statement calls the overridden one. */
  private void same(MethodDeclaration n, IMethodBinding own) {
    IMethodBinding up = Code.overridden(own); if (up == null || Modifier.isAbstract(up.getModifiers()) || (up.getModifiers() & (Modifier.PUBLIC | Modifier.PROTECTED)) != (own.getModifiers() & (Modifier.PUBLIC | Modifier.PROTECTED)) || Modifier.isFinal(own.getModifiers()) || Modifier.isSynchronized(own.getModifiers()) != Modifier.isSynchronized(up.getModifiers()) || !own.getReturnType().getErasure().isEqualTo(up.getReturnType().getErasure())) return;
    for (Object item : n.modifiers()) if (item instanceof Annotation a && !a.getTypeName().getFullyQualifiedName().endsWith("Override")) return; if (n.getJavadoc() != null) return; if (own.getExceptionTypes().length != up.getExceptionTypes().length) return;
    Statement only = (Statement) n.getBody().statements().get(0); Expression e = Code.bare(only instanceof ReturnStatement s ? s.getExpression() : Code.expression(only)); if (!(e instanceof SuperMethodInvocation call) || call.resolveMethodBinding() == null || !call.resolveMethodBinding().getMethodDeclaration().isEqualTo(up) || call.arguments().size() != n.parameters().size()) return;
    for (int i = 0; i < call.arguments().size(); i++) if (!(Code.bare((Expression) call.arguments().get(i)) instanceof SimpleName s) || !((SingleVariableDeclaration) n.parameters().get(i)).resolveBinding().isEqualTo(s.resolveBinding())) return;
    r.add("RedundantMethodOverride", n.getName(), "The method '" + n.getName() + "()' does the same as the one it overrides").fix("Delete method", start(n), end(n), "");
  }
  private void constructor(RecordDeclaration n) {
    for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m && m.isConstructor() && m.getBody() != null && r.on("RedundantRecordConstructor") && m.getJavadoc() == null && m.modifiers().stream().noneMatch(a -> a instanceof Annotation)) {
      boolean same = m.isCompactConstructor() ? m.getBody().statements().isEmpty() : m.parameters().size() == n.recordComponents().size() && m.getBody().statements().size() == n.recordComponents().size();
      for (int i = 0; same && !m.isCompactConstructor() && i < m.parameters().size(); i++) { SingleVariableDeclaration p = (SingleVariableDeclaration) m.parameters().get(i), c = (SingleVariableDeclaration) n.recordComponents().get(i); same = p.getName().getIdentifier().equals(c.getName().getIdentifier()) && p.resolveBinding() != null && c.resolveBinding() != null && p.resolveBinding().getType().isEqualTo(c.resolveBinding().getType()) && Code.expression((Statement) m.getBody().statements().get(i)) instanceof Assignment a && a.getLeftHandSide() instanceof FieldAccess f && f.getExpression() instanceof ThisExpression && Code.own(a.getRightHandSide()) != null && Code.own(a.getRightHandSide()).isEqualTo(p.resolveBinding()) && f.getName().getIdentifier().equals(p.getName().getIdentifier()); }
      if (same) r.add("RedundantRecordConstructor", m.getName(), "The record has this constructor by itself").fix("Delete constructor", start(m), end(m), "");
    }
  }
  private static boolean isFrameworkClass(ASTNode n) { for (Object item : ((BodyDeclaration) n).modifiers()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("Nested")) return true; return false; }
  /** An inner class that never needs the object around it. */
  private void inner(TypeDeclaration n, ITypeBinding own) {
    if (!r.on("InnerClassMayBeStatic") || !own.isMember() || Modifier.isStatic(own.getModifiers()) || own.getDeclaringClass().isInterface() || isFrameworkClass(n) || r.level < 16 && own.getDeclaringClass().isMember() && !Modifier.isStatic(own.getDeclaringClass().getModifiers()) || own.getDeclaringClass().isAnonymous() || own.getDeclaringClass().isLocal()) return; boolean[] tied = { false };
    n.accept(new ASTVisitor() {
      private boolean isOuter(ITypeBinding in) { if (in == null) return false; in = in.getErasure(); for (ITypeBinding t = typeAround(); t != null; t = t.getDeclaringClass()) { if (t.getErasure().isSubTypeCompatible(in)) return false; if (t.getErasure().isEqualTo(own.getErasure())) break; } for (ITypeBinding t = own.getDeclaringClass(); t != null; t = t.getDeclaringClass()) if (t.getErasure().isSubTypeCompatible(in)) return true; return false; }
      private ASTNode now = n; private ITypeBinding typeAround() { for (ASTNode up = now; up != null; up = up.getParent()) { if (up instanceof AbstractTypeDeclaration t) return t.resolveBinding(); if (up instanceof AnonymousClassDeclaration a) return a.resolveBinding(); } return null; }
      @Override public void preVisit(ASTNode at) { now = at; }
      @Override public boolean visit(SimpleName s) {
        IBinding b = s.resolveBinding(); if (b instanceof ITypeBinding t && t.isTypeVariable() && t.getDeclaringClass() != null && isOuter(t.getDeclaringClass())) tied[0] = true;
        if (s.getParent() instanceof QualifiedName q && q.getName() == s || s.getParent() instanceof FieldAccess f && f.getName() == s || s.getParent() instanceof MethodInvocation m && m.getName() == s && m.getExpression() != null) return true;
        if (b instanceof IVariableBinding v && v.isField() && !Modifier.isStatic(v.getModifiers()) && isOuter(v.getDeclaringClass()) || b instanceof IMethodBinding m && !m.isConstructor() && !Modifier.isStatic(m.getModifiers()) && isOuter(m.getDeclaringClass())) tied[0] = true; return true;
      }
      @Override public boolean visit(ThisExpression s) { if (s.getQualifier() != null && !own.isEqualTo(s.getQualifier().resolveBinding())) tied[0] = true; return true; }
      @Override public boolean visit(ClassInstanceCreation s) { ITypeBinding t = s.resolveTypeBinding(); if (t != null && t.isMember() && !Modifier.isStatic(t.getModifiers()) && !t.isInterface() && s.getExpression() == null && isOuter(t.getDeclaringClass())) tied[0] = true; return true; }
      @Override public boolean visit(SuperConstructorInvocation s) { if (s.getExpression() != null) tied[0] = true; return true; }
    });
    ITypeBinding up = own.getSuperclass(); if (up != null && up.isMember() && !Modifier.isStatic(up.getModifiers())) tied[0] = true;
    if (!tied[0]) { r.add("InnerClassMayBeStatic", n.getName(), "The inner class '" + n.getName() + "' does not use the object around it").fix("Make 'static'", keyword(n), keyword(n), "static "); }
  }
  /** Where the word "class" of a declaration stands. */
  private int keyword(TypeDeclaration n) { int at = n.modifiers().isEmpty() ? n.getJavadoc() == null ? n.getStartPosition() : Code.end(n.getJavadoc()) : Code.end((ASTNode) n.modifiers().get(n.modifiers().size() - 1)); int found = r.text.indexOf("class", at); return found >= 0 && found < n.getName().getStartPosition() ? found : n.getName().getStartPosition(); }

  /** Private fields that never change, or that only one method uses. */
  private void fields(TypeDeclaration n) {
    if (!r.on("FieldMayBeFinal", "FieldCanBeLocal", "NonAtomicOperationOnVolatileField")) return; ASTNode top = n; while (top.getParent() instanceof AbstractTypeDeclaration) top = top.getParent();
    for (FieldDeclaration field : n.getFields()) for (Object item : field.fragments()) {
      VariableDeclarationFragment f = (VariableDeclarationFragment) item; IVariableBinding v = f.resolveBinding(); if (v == null) continue; List<SimpleName> uses = Code.uses(top, v);
      if (Modifier.isVolatile(v.getModifiers())) for (SimpleName use : uses) { ASTNode at = Code.outmost(Code.reference(use)).getParent(); if ((Code.isWritten(use) && !Code.isSet(use) || at instanceof Assignment a && Code.isSet(use) && !Code.uses(a.getRightHandSide(), v).isEmpty()) && Code.around(use, SynchronizedStatement.class) == null && !(Code.around(use, MethodDeclaration.class) instanceof MethodDeclaration m && Modifier.isSynchronized(m.getModifiers()))) r.add("NonAtomicOperationOnVolatileField", use, "The change of the volatile field '" + v.getName() + "' reads and writes it in two steps"); }
      if (!Modifier.isPrivate(v.getModifiers()) || field.modifiers().stream().anyMatch(a -> a instanceof Annotation)) continue;
      if (!Modifier.isFinal(v.getModifiers()) && !Modifier.isVolatile(v.getModifiers()) && isSetOnce(n, f, v, uses)) { int at = field.getType().getStartPosition(); Report.Problem problem = r.add("FieldMayBeFinal", f.getName(), "The field '" + v.getName() + "' may be 'final'"); if (field.fragments().size() == 1) problem.fix("Make '" + v.getName() + "' 'final'", at, at, "final "); }
      if (uses.isEmpty() || Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()) || f.getInitializer() != null || !r.on("FieldCanBeLocal")) continue;
      // Every method that uses the field first gives it a value.
      Set<ASTNode> bodies = new HashSet<>(); boolean local = true; for (SimpleName use : uses) { ASTNode body = Code.body(use); if (!(body instanceof MethodDeclaration) || !(Code.reference(use) == use || Code.own(Code.reference(use)) != null)) { local = false; break; } bodies.add(body); }
      for (ASTNode body : bodies) if (local) { SimpleName first = uses.stream().filter(use -> Code.body(use) == body).findFirst().orElse(null); Statement s = first == null ? null : Code.around(first, Statement.class); local = first != null && Code.isSet(first) && s != null && s.getParent() == ((MethodDeclaration) body).getBody() && s instanceof ExpressionStatement x && x.getExpression() instanceof Assignment a && Code.uses(a.getRightHandSide(), v).isEmpty(); }
      if (local && bodies.size() == 1 && uses.stream().anyMatch(use -> !Code.isWritten(use)) && !(uses.stream().anyMatch(use -> Code.around(use, LambdaExpression.class) != null))) r.add("FieldCanBeLocal", f.getName(), "The field '" + v.getName() + "' can be a local variable");
    }
  }
  static boolean isSetOnce(AbstractTypeDeclaration n, VariableDeclarationFragment f, IVariableBinding v, List<SimpleName> uses) {
    List<SimpleName> writes = uses.stream().filter(Code::isWritten).toList(); if (f.getInitializer() != null) return writes.isEmpty();
    if (writes.isEmpty() || Modifier.isStatic(v.getModifiers())) return false; List<MethodDeclaration> makers = new ArrayList<>(); for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m && m.isConstructor() && !(m.getBody() != null && !m.getBody().statements().isEmpty() && m.getBody().statements().get(0) instanceof ConstructorInvocation)) makers.add(m);
    if (makers.isEmpty()) return false; Set<MethodDeclaration> done = new HashSet<>();
    for (SimpleName use : writes) { Statement s = Code.around(use, Statement.class); Expression at = Code.reference(use); if (!Code.isSet(use) || !(s instanceof ExpressionStatement) || !(s.getParent() instanceof Block b) || !(b.getParent() instanceof MethodDeclaration m) || !makers.contains(m) || !done.add(m) || Code.own(at) == null) return false; for (SimpleName other : uses) if (other != use && Code.body(other) == m && other.getStartPosition() < use.getStartPosition()) return false; }
    // Read in an initializer or a field's value, it would have no value there yet.
    for (SimpleName use : uses) { ASTNode body = Code.body(use); if (body instanceof FieldDeclaration || body instanceof Initializer) return false; } return done.size() == makers.size();
  }
  private void serial(AbstractTypeDeclaration n) {
    ITypeBinding own = n.resolveBinding(); if (own == null) return; boolean serializable = Code.isA(own, "java.io.Serializable"), external = Code.isA(own, "java.io.Externalizable");
    for (Object item : n.bodyDeclarations()) if (item instanceof FieldDeclaration f) for (Object v : f.fragments()) if (((VariableDeclarationFragment) v).getName().getIdentifier().equals("serialVersionUID")) {
      VariableDeclarationFragment id = (VariableDeclarationFragment) v; if (!serializable) r.add("NonSerializableWithSerialVersionUIDField", n.getName(), "'" + n.getName() + "' has a 'serialVersionUID', but isn't 'Serializable'");
      else { int m = f.getModifiers(); if (!Modifier.isPrivate(m) || !Modifier.isStatic(m) || !Modifier.isFinal(m) || !Code.isPrimitive(f.getType().resolveBinding(), "long")) r.add("SerialVersionUIDNotStaticFinal", id.getName(), "'serialVersionUID' is not 'private static final long'"); else if (r.level >= 14 && f.modifiers().stream().noneMatch(a -> a instanceof Annotation x && x.getTypeName().getFullyQualifiedName().endsWith("Serial"))) r.add("MissingSerialAnnotation", id.getName(), "'@Serial' tells the compiler what 'serialVersionUID' is for").fix("Annotate field 'serialVersionUID' as '@Serial'", f.getJavadoc() == null ? f.getStartPosition() : ((ASTNode) f.modifiers().get(0)).getStartPosition(), f.getJavadoc() == null ? f.getStartPosition() : ((ASTNode) f.modifiers().get(0)).getStartPosition(), "@~java.io.Serial "); }
    }
    if (external && n instanceof TypeDeclaration t && !t.isInterface() && !Modifier.isAbstract(n.getModifiers())) { boolean made = false, any = false; for (MethodDeclaration m : t.getMethods()) if (m.isConstructor()) { any = true; made |= m.parameters().isEmpty() && Modifier.isPublic(m.getModifiers()); } if (any && !made) r.add("ExternalizableWithoutPublicNoArgConstructor", n.getName(), "'" + n.getName() + "' is 'Externalizable', but has no public constructor without parameters"); }
  }

  // ---- annotations
  @Override public boolean visit(NormalAnnotation n) { for (Object item : n.values()) { MemberValuePair pair = (MemberValuePair) item; usual(pair.resolveMemberValuePairBinding() == null ? null : pair.resolveMemberValuePairBinding().getMethodBinding(), pair, pair.getValue(), n.values().size() == 1 ? n : null, n.values().indexOf(item), n.values()); } return true; }
  @Override public boolean visit(SingleMemberAnnotation n) { IAnnotationBinding a = n.resolveAnnotationBinding(); if (a != null && a.getDeclaredMemberValuePairs().length == 1) usual(a.getDeclaredMemberValuePairs()[0].getMethodBinding(), n.getValue(), n.getValue(), n, 0, List.of(n.getValue())); return true; }
  private void usual(IMethodBinding m, ASTNode at, Expression value, Annotation only, int index, List<?> all) {
    if (m == null || !r.on("DefaultAnnotationParam")) return; Object usual = m.getDefaultValue(), own = value.resolveConstantExpressionValue(); boolean same = usual != null && (usual.equals(own) || usual instanceof IVariableBinding v && v.isEqualTo(Code.variable(value)) || usual instanceof Object[] array && array.length == 0 && value instanceof ArrayInitializer i && i.expressions().isEmpty()); if (!same) return;
    Report.Problem problem = r.add("DefaultAnnotationParam", at, "'" + m.getName() + "' has this value by itself"); String title = "Remove redundant parameter"; if (only != null) problem.fix(title, Code.end(only.getTypeName()), Code.end(only), ""); else if (index > 0) problem.fix(title, Code.end((ASTNode) all.get(index - 1)), Code.end(at), ""); else problem.fix(title, at.getStartPosition(), ((ASTNode) all.get(1)).getStartPosition(), "");
  }

  // ---- literals
  @Override public boolean visit(NumberLiteral n) {
    String token = n.getToken(); if (token.endsWith("l")) r.add("LongLiteralsEndingWithLowercaseL", n, "The small 'l' at the end of '" + token + "' looks like a 1").fix("Replace 'l' with 'L'", n, token.substring(0, token.length() - 1) + "L");
    if (token.matches("0[0-7_]+[lL]?") && !token.matches("0+")) r.add("OctalLiteral", n, "'" + token + "' is an octal number: " + Long.decode(token.replaceAll("[_lL]", ""))).fix("Convert octal literal to decimal", n, String.valueOf(Long.decode(token.replaceAll("[_lL]", ""))) + (token.matches(".*[lL]") ? "L" : ""));
    return true;
  }
  @Override public boolean visit(StringLiteral n) { escapes(n, n.getEscapedValue(), false); return true; }
  @Override public boolean visit(CharacterLiteral n) { escapes(n, n.getEscapedValue(), true); return true; }
  private void escapes(Expression n, String text, boolean character) {
    if (!r.on("UnnecessaryStringEscape")) return; String odd = character ? "\\\"" : "\\'";
    for (int at = 1; at < text.length() - 2; at++) if (text.charAt(at) == '\\') { if (text.startsWith(odd, at)) { r.add("UnnecessaryStringEscape", n.getStartPosition() + at, n.getStartPosition() + at + 2, "'" + odd + "' needs no backslash here").fix("Remove escaping", n.getStartPosition() + at, n.getStartPosition() + at + 1, ""); } at++; }
  }

  // ---- comments and the plain text
  void comments() {
    List<?> all = r.unit.getCommentList(); List<LineComment> lines = new ArrayList<>(); int line = -2;
    for (Object item : all) {
      if (item instanceof Javadoc doc) { if (doc.getParent() == null) r.add("DanglingJavadoc", doc.getStartPosition(), doc.getStartPosition() + 3, "The Javadoc comment belongs to no declaration").fix("Convert to block comment", doc.getStartPosition(), doc.getStartPosition() + 3, "/*"); else javadoc(doc); continue; }
      ASTNode comment = (ASTNode) item; int own = r.unit.getLineNumber(comment.getStartPosition()); boolean alone = r.text.substring(r.unit.getPosition(own, 0), comment.getStartPosition()).isBlank();
      if (comment instanceof BlockComment && alone) code(comment.getStartPosition(), Code.end(comment), r.text(comment.getStartPosition() + 2, Code.end(comment) - 2));
      if (!(comment instanceof LineComment)) continue; if (own != line + 1 || !alone) { code(lines); lines.clear(); } if (alone) lines.add((LineComment) comment); line = alone ? own : -2;
    }
    code(lines); unicode();
  }
  private void code(List<LineComment> lines) { if (lines.size() < 2) return; StringBuilder all = new StringBuilder(); for (LineComment c : lines) all.append(text(c).substring(2)).append('\n'); code(lines.get(0).getStartPosition(), Code.end(lines.get(lines.size() - 1)), all.toString()); }
  /** Whether a comment of several lines is made of statements or members. */
  private void code(int from, int to, String text) {
    long lines = text.lines().filter(line -> !line.isBlank()).count(); if (lines < 2 || !r.on("CommentedOutCode") || !text.matches("(?s).*[;{}]\\s*") || text.lines().filter(line -> line.strip().matches(".*[;{},)(+]|//.*|")).count() < lines * 0.7) return;
    for (int kind : new int[] { ASTParser.K_STATEMENTS, ASTParser.K_CLASS_BODY_DECLARATIONS }) {
      ASTParser parser = ASTParser.newParser(AST.getJLSLatest()); parser.setKind(kind); java.util.Map<String, String> options = new java.util.HashMap<>(JavaCore.getDefaultOptions()); JavaCore.setComplianceOptions(JavaCore.latestSupportedJavaVersion(), options); parser.setCompilerOptions(options); parser.setSource(text.toCharArray());
      ASTNode made = parser.createAST(null); boolean right = made instanceof Block b ? !b.statements().isEmpty() && (b.getRoot() instanceof CompilationUnit u ? u.getProblems().length == 0 : true) && clean(b) : made instanceof TypeDeclaration t && !t.bodyDeclarations().isEmpty() && t.getRoot() instanceof CompilationUnit u && u.getProblems().length == 0 && clean(t);
      if (right) { r.add("CommentedOutCode", from, Math.min(to, from + 2), "Commented out code (" + lines + " lines)").fix("Delete comment", from, to, ""); return; }
    }
  }
  private static boolean clean(ASTNode n) { boolean[] odd = { false }; n.accept(new ASTVisitor() { @Override public void preVisit(ASTNode at) { if ((at.getFlags() & (ASTNode.MALFORMED | ASTNode.RECOVERED)) != 0) odd[0] = true; } }); return !odd[0]; }
  private static final java.util.regex.Pattern LINK = java.util.regex.Pattern.compile("https?://[^\\s<>\"'})]+"), UNICODE = java.util.regex.Pattern.compile("(?<!\\\\)(?:\\\\\\\\)*(\\\\u+([0-9a-fA-F]{4}))");
  private void javadoc(Javadoc doc) {
    String text = text(doc); java.util.regex.Matcher link = LINK.matcher(text);
    while (link.find()) { String before = text.substring(0, link.start()); int tag = Math.max(before.lastIndexOf("<a"), Math.max(before.lastIndexOf("{@"), before.lastIndexOf("<img"))), closed = Math.max(before.lastIndexOf("</a>"), Math.max(before.lastIndexOf("}"), before.lastIndexOf("/>"))); if (tag > closed || before.endsWith("\"") || before.endsWith("<") || before.matches("(?s).*<[^>]*") || !before.matches("(?s).*[\\s(]")) continue; String url = link.group().replaceAll("[.,;:]+$", ""); r.add("JavadocLinkAsPlainText", doc.getStartPosition() + link.start(), doc.getStartPosition() + link.start() + url.length(), "The address stands in the comment as plain text").fix("Wrap with '<a>'", doc.getStartPosition() + link.start(), doc.getStartPosition() + link.start() + url.length(), "<a href=\"" + url + "\">" + url + "</a>"); }
    if (!r.on("JavadocBlankLines") || text.startsWith("///")) return; String[] lines = text.split("\n", -1); int at = doc.getStartPosition(); boolean pre = false, seen = false;
    for (int i = 0; i < lines.length; i++) {
      String own = lines[i].strip().replaceFirst("^/?\\*+/?", "").strip(); if (own.contains("<pre") || own.contains("{@snippet") || own.contains("{@code") && !own.contains("}")) pre = true; if (own.contains("</pre>") || pre && own.equals("}")) pre = false; if (own.startsWith("@")) break;
      if (own.isEmpty() && seen && !pre && i + 1 < lines.length && i > 0) { String next = lines[i + 1].strip().replaceFirst("^\\*+/?", "").strip(); if (!next.isEmpty() && !next.equals("/") && !next.startsWith("@") && !next.matches("(?i)</?(?:p|ul|ol|li|h\\d|table|tr|td|div|pre|blockquote|dl|hr|br)\\b.*") && lines[i].strip().startsWith("*")) { int star = at + lines[i].indexOf('*'); r.add("JavadocBlankLines", star, star + 1, "A blank line doesn't begin a new paragraph in Javadoc").fix("Insert '<p>'", star + 1, star + 1, " <p>"); } }
      if (!own.isEmpty()) seen = true; at += lines[i].length() + 1;
    }
  }
  private void unicode() {
    if (!r.on("UnnecessaryUnicodeEscape") || !r.text.contains("\\u")) return; java.util.regex.Matcher found = UNICODE.matcher(r.text);
    while (found.find()) { int code = Integer.parseInt(found.group(2), 16); char own = (char) code; if (code < 32 || code > 126 && !Character.isLetterOrDigit(own) || Character.isSurrogate(own) || own == '\\' || own == '"' || own == '\'') continue; r.add("UnnecessaryUnicodeEscape", found.start(1), found.end(1), "'" + found.group(1) + "' can be written as '" + own + "'").fix("Replace with '" + own + "'", found.start(1), found.end(1), String.valueOf(own)); }
  }
}
