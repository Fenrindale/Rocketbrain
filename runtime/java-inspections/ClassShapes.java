import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** The kind of a class and the place it stands in. */
final class ClassShapes extends ASTVisitor {
  private final Report r; private final ClassMoving moving;
  ClassShapes(Report report) { r = report; moving = new ClassMoving(report); }

  @Override public boolean visit(AnonymousClassDeclaration n) {
    if (r.on("AnonymousInnerClass") && n.getParent() instanceof ClassInstanceCreation c) moving.named(r.add("AnonymousInnerClass", c.getStartPosition(), n.getStartPosition(), "This class has no name: '" + c.getType() + "' could be the parent of a named one"), n, c); return true;
  }
  @Override public boolean visit(TypeDeclarationStatement n) {
    if (n.getDeclaration() instanceof AbstractTypeDeclaration t) limited(n, t, t.getJavadoc() == null ? t.getStartPosition() : new DeclarationEdits(r).next(Code.end(t.getJavadoc()))); return true;
  }
  @Override public boolean visit(EnumDeclaration n) { member(n); return true; }
  @Override public boolean visit(RecordDeclaration n) { member(n); return true; }
  /** A member of a class that can only be used in one place can't be used anywhere else either. */
  private void member(AbstractTypeDeclaration t) { if (t.getParent() instanceof BodyDeclaration || t.getParent() instanceof AnonymousClassDeclaration) for (ASTNode up = t.getParent(); up != null; up = up.getParent()) if (up instanceof AnonymousClassDeclaration || up instanceof TypeDeclarationStatement) { limited(t, t, t.getStartPosition()); return; } }
  private void limited(ASTNode n, AbstractTypeDeclaration t, int from) {
    if (!r.on("LimitedScopeInnerClass")) return; int to = open(r, t); if (to < 0) return; Report.Problem problem = r.add("LimitedScopeInnerClass", from, to, "'" + t.getName() + "' can only be used in this block"); if (!(n.getParent() instanceof BodyDeclaration)) moving.moved(problem, n, t);
  }
  /** Where the brace of a class opens. */
  static int open(Report r, AbstractTypeDeclaration t) { return r.text.indexOf('{', Code.end(head(t))); }
  /** The last part of a declaration before its brace. */
  private static ASTNode head(AbstractTypeDeclaration t) {
    ASTNode last = t.getName(); List<?> parts = t.structuralPropertiesForType(); for (Object item : parts) { if (item == t.getBodyDeclarationsProperty() || item == EnumDeclaration.ENUM_CONSTANTS_PROPERTY) continue; Object value = t.getStructuralProperty((StructuralPropertyDescriptor) item); if (value instanceof ASTNode one && one.getStartPosition() > last.getStartPosition()) last = one; if (value instanceof List<?> all) for (Object one : all) if (((ASTNode) one).getStartPosition() > last.getStartPosition()) last = (ASTNode) one; } return last;
  }

  @Override public boolean visit(FieldDeclaration n) {
    if (!r.on("PublicField") || !Modifier.isPublic(n.getModifiers()) || !(n.getParent() instanceof AbstractTypeDeclaration || n.getParent() instanceof AnonymousClassDeclaration)) return true;
    for (Object item : n.fragments()) {
      VariableDeclarationFragment f = (VariableDeclarationFragment) item; IVariableBinding v = f.resolveBinding(); if (v == null || Modifier.isFinal(v.getModifiers()) && (Modifier.isStatic(v.getModifiers()) || isFixed(v.getType())) || v.getDeclaringClass() != null && v.getDeclaringClass().isInterface()) continue;
      if (isNoted(v) || v.getDeclaringClass() != null && v.getDeclaringClass().isEnum() && Modifier.isFinal(v.getModifiers()) && r.on("PublicField.ignoreEnums")) continue; r.add("PublicField", f.getName(), "Everybody can change '" + f.getName() + "', because it is 'public'");
    }
    return true;
  }
  private boolean isNoted(IVariableBinding v) { for (String name : r.value("PublicField.ignorableAnnotations", "org.junit.runners.Parameterized.Parameter").split("\\s*,\\s*")) if (Code.hasAnnotation(v, name)) return true; return false; }
  /** Whether the value itself never changes, so that a final field of the type is a constant. */
  private static boolean isFixed(ITypeBinding t) { return t.isPrimitive() || Code.isBox(t) || Code.is(t, "java.lang.String"); }

  @Override public boolean visit(TypeDeclaration n) {
    member(n);
    if (!r.on("ClassMayBeInterface") || n.isInterface() || !Modifier.isAbstract(n.getModifiers()) || n.getSuperclassType() != null) return true; for (Object item : n.bodyDeclarations()) if (!isOpen((BodyDeclaration) item)) return true;
    Report.Problem problem = r.add("ClassMayBeInterface", n.getName(), "The abstract class '" + n.getName() + "' holds nothing that an interface can't have"); toInterface(problem, n); return true;
  }
  /** Only for a class that no other file can know, since every child changes with it. */
  private void toInterface(Report.Problem problem, TypeDeclaration n) {
    boolean isOwn = false, isInner = false; for (ASTNode up = n; up != null; up = up.getParent()) { isOwn |= up instanceof BodyDeclaration d && up instanceof AbstractTypeDeclaration && Modifier.isPrivate(d.getModifiers()) || up instanceof TypeDeclarationStatement; isInner |= up != n && (up instanceof AnonymousClassDeclaration || up instanceof TypeDeclaration t && !t.isInterface() && t.getParent() instanceof BodyDeclaration && !Modifier.isStatic(t.getModifiers())) || up instanceof TypeDeclarationStatement; }
    ITypeBinding own = n.resolveBinding(); if (!isOwn || own == null || isInner && r.level < 16) return; for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m && m.isConstructor() || item instanceof TypeDeclaration t && !t.isInterface() && !Modifier.isStatic(t.getModifiers())) return;
    // An interface has no object around it, and no children that call its constructor.
    boolean[] isBad = { false }; List<TypeDeclaration> children = new ArrayList<>(); n.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { isBad[0] |= s.resolveBinding() instanceof ITypeBinding t && t.isTypeVariable() && !isIn(r.unit.findDeclaringNode(t), n); return false; } });
    r.unit.accept(new ASTVisitor() {
      @Override public boolean visit(TypeDeclaration t) { if (t.getSuperclassType() != null && isOwn(t.getSuperclassType().resolveBinding())) children.add(t); return true; }
      @Override public boolean visit(ClassInstanceCreation c) { isBad[0] |= c.getExpression() != null && isOwn(c.getType().resolveBinding()); return true; }
      @Override public boolean visit(SuperConstructorInvocation s) { isBad[0] |= s.getExpression() != null && s.resolveConstructorBinding() instanceof IMethodBinding m && isOwn(m.getDeclaringClass()); return true; }
      private boolean isOwn(ITypeBinding t) { return t != null && t.getErasure().isEqualTo(own.getErasure()); }
    });
    if (isBad[0]) return; String title = "Convert class to interface"; DeclarationEdits edits = new DeclarationEdits(r); drop(edits, problem, title, n, "abstract", "strictfp"); int word = r.text.lastIndexOf("class", n.getName().getStartPosition()); problem.fix(title, word, word + 5, "interface");
    if (!n.superInterfaceTypes().isEmpty()) { int at = r.text.lastIndexOf("implements", ((ASTNode) n.superInterfaceTypes().get(0)).getStartPosition()); problem.fix(title, at, at + 10, "extends"); }
    for (Object item : n.bodyDeclarations()) { BodyDeclaration d = (BodyDeclaration) item; if (d instanceof FieldDeclaration) drop(edits, problem, title, d, "public", "static", "final"); else if (d instanceof MethodDeclaration) drop(edits, problem, title, d, "public", "abstract"); else drop(edits, problem, title, d, "public"); }
    for (TypeDeclaration t : children) {
      Type above = t.getSuperclassType(); int at = r.text.lastIndexOf("extends", above.getStartPosition()); if (t.superInterfaceTypes().isEmpty()) { problem.fix(title, at, at + 7, "implements"); continue; }
      int last = Code.end((ASTNode) t.superInterfaceTypes().get(t.superInterfaceTypes().size() - 1)); problem.fix(title, at, edits.next(Code.end(above)), "").fix(title, last, last, ", " + r.text(above));
    }
  }
  private static void drop(DeclarationEdits edits, Report.Problem problem, String title, BodyDeclaration d, String... words) { for (String word : words) { Modifier m = DeclarationEdits.modifier(d.modifiers(), Modifier.ModifierKeyword.toKeyword(word)); if (m != null) edits.without(problem, title, m); } }
  private static boolean isIn(ASTNode n, ASTNode around) { return n != null && n.getStartPosition() >= around.getStartPosition() && Code.end(n) <= Code.end(around); }
  private boolean isOpen(BodyDeclaration d) {
    int m = d.getModifiers(); if (d instanceof MethodDeclaration one) return one.isConstructor() ? one.getBody() == null || one.getBody().statements().stream().allMatch(s -> s instanceof SuperConstructorInvocation up && up.arguments().isEmpty()) : Modifier.isPublic(m) && Modifier.isAbstract(m);
    if (d instanceof FieldDeclaration) return Modifier.isPublic(m) && Modifier.isStatic(m) && Modifier.isFinal(m); return d instanceof AbstractTypeDeclaration && Modifier.isPublic(m);
  }
}
