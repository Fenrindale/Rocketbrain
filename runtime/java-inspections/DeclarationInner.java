import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inner classes that never need the object around them. */
final class DeclarationInner {
  private final Report r; private final DeclarationEdits edits;
  DeclarationInner(Report report, DeclarationEdits edits) { r = report; this.edits = edits; }

  void type(TypeDeclaration n, ITypeBinding own) {
    if (n.isInterface() || !r.on("InnerClassMayBeStatic") || !isInner(own) || isKept(n)) return; ITypeBinding around = own.getDeclaringClass();
    // Before Java 16 only a class that needs no object itself could hold a static one.
    if (r.level < 16 && (around.isAnonymous() || around.isLocal() || isInner(around)) || isTied(n, own)) return;
    String title = "Make 'static'"; Report.Problem problem = r.add("InnerClassMayBeStatic", n.getName(), "The inner class '" + n.getName() + "' does not use the object around it"); edits.with(problem, title, n, "static");
    // A static class has no type arguments of the class around.
    r.unit.accept(new ASTVisitor() { @Override public boolean visit(QualifiedType t) {
      if (t.getName().resolveBinding() instanceof ITypeBinding b && b.getErasure().isEqualTo(own.getErasure())) for (Type at = t.getQualifier(); at != null; at = at instanceof QualifiedType q ? q.getQualifier() : null) if (at instanceof ParameterizedType p) { problem.fix(title, Code.end(p.getType()), Code.end(p), ""); at = p.getType(); } return true;
    } });
    for (ClassInstanceCreation made : outside(own)) {
      problem.fix(title, made.getExpression().getStartPosition(), r.text.indexOf("new", Code.end(made.getExpression())), "");
      // Outside of the class around, the name alone says nothing.
      StringBuilder in = new StringBuilder(); for (ASTNode at = n.getParent(); at instanceof AbstractTypeDeclaration t && (made.getStartPosition() < at.getStartPosition() || made.getStartPosition() >= Code.end(at)); at = at.getParent()) in.insert(0, t.getName() + "."); if (!in.isEmpty()) problem.fix(title, made.getType().getStartPosition(), made.getType().getStartPosition(), in.toString());
    }
  }
  private static boolean isInner(ITypeBinding t) { return t.isMember() && t.isClass() && !Modifier.isStatic(t.getModifiers()) && !t.getDeclaringClass().isInterface() && !t.getDeclaringClass().isAnnotation(); }
  private boolean isKept(TypeDeclaration n) {
    List<String> names = List.of(r.value("InnerClassMayBeStatic.ignorableAnnotations", "org.junit.jupiter.api.Nested").split("\\s*,\\s*"));
    for (Object item : n.modifiers()) if (item instanceof Annotation a) { String name = Code.name(a.resolveTypeBinding()), said = a.getTypeName().getFullyQualifiedName(); if (names.contains(name) || names.stream().anyMatch(one -> one.endsWith("." + said))) return true; } return false;
  }
  /** What makes an object of the class with "object.new Name()". */
  private List<ClassInstanceCreation> outside(ITypeBinding own) {
    List<ClassInstanceCreation> all = new ArrayList<>(); r.unit.accept(new ASTVisitor() { @Override public boolean visit(ClassInstanceCreation n) { if (n.getExpression() != null && n.resolveTypeBinding() != null && n.resolveTypeBinding().getErasure().isEqualTo(own.getErasure())) all.add(n); return true; } }); return all;
  }

  /** Whether a class needs the object or the method around it. */
  static boolean isTied(TypeDeclaration n, ITypeBinding own) {
    boolean[] tied = { false }; n.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode at) { return !tied[0]; }
      @Override public boolean visit(SimpleName s) {
        if (s == n.getName()) return false; IBinding b = s.resolveBinding(); ASTNode up = s.getParent(); boolean isBehind = up instanceof QualifiedName q && q.getName() == s || up instanceof FieldAccess f && f.getName() == s || up instanceof SuperFieldAccess || up instanceof MethodInvocation m && m.getName() == s && m.getExpression() != null || up instanceof SuperMethodInvocation u && u.getName() == s || up instanceof MethodReference;
        if (b instanceof ITypeBinding t) tied[0] |= (up instanceof QualifiedType || up instanceof QualifiedName q && q.getName() == s) && !isMade(up) ? false : t.isTypeVariable() ? !isInside(t.getDeclaringClass() != null ? t.getDeclaringClass() : t.getDeclaringMethod() == null ? own : t.getDeclaringMethod().getDeclaringClass()) : isInner(t.getErasure()) && !isInside(t) || t.isLocal() && !isInside(t);
        else if (b instanceof IVariableBinding v && !v.isField()) tied[0] |= ((CompilationUnit) n.getRoot()).findDeclaringNode(v.getVariableDeclaration()) instanceof ASTNode d && (d.getStartPosition() < n.getStartPosition() || Code.end(d) > Code.end(n));
        else if (!isBehind && b instanceof IVariableBinding v && !Modifier.isStatic(v.getModifiers()) && v.getDeclaringClass() != null) tied[0] |= !isOwn(v.getDeclaringClass(), s);
        else if (!isBehind && b instanceof IMethodBinding m && !m.isConstructor() && !Modifier.isStatic(m.getModifiers())) tied[0] |= !isOwn(m.getDeclaringClass(), s);
        return false;
      }
      @Override public boolean visit(ThisExpression s) { if (s.getQualifier() != null) check(s.getQualifier()); return false; }
      @Override public boolean visit(SuperMethodInvocation s) { if (s.getQualifier() != null) check(s.getQualifier()); return true; }
      @Override public boolean visit(SuperFieldAccess s) { if (s.getQualifier() != null) check(s.getQualifier()); return true; }
      @Override public boolean visit(SuperConstructorInvocation s) { tied[0] |= s.getExpression() != null; return true; }
      private void check(Name outer) { tied[0] |= outer.resolveBinding() instanceof ITypeBinding t && !t.isInterface() && !isInside(t); }
      /** Whether an object of a named type begins here, without the one it needs around it. An array counts too when it is made with its size or values. */
      private boolean isMade(ASTNode type) {
        ASTNode at = type; while (at.getParent() instanceof SimpleType || at.getLocationInParent() == ParameterizedType.TYPE_PROPERTY || at.getLocationInParent() == ArrayType.ELEMENT_TYPE_PROPERTY) at = at.getParent();
        return at.getLocationInParent() == TypeDeclaration.SUPERCLASS_TYPE_PROPERTY || at.getParent() instanceof ArrayCreation || at.getParent() instanceof CreationReference && !(at instanceof ArrayType) || at.getParent() instanceof ClassInstanceCreation c && c.getType() == at && c.getExpression() == null;
      }
      /** Whether a class is this one or stands in it. */
      private boolean isInside(ITypeBinding t) { for (ITypeBinding at = t.getErasure(); at != null; at = at.getDeclaringClass()) if (at.getErasure().isEqualTo(own.getErasure())) return true; return false; }
      /** Whether a member without an object before it belongs to a class from here up to the inner one. */
      private boolean isOwn(ITypeBinding in, ASTNode at) {
        for (ASTNode up = at.getParent(); up != null; up = up.getParent()) { ITypeBinding t = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (t != null && (isBelow(t, in.getErasure()))) return true; if (up == n) return false; } return false;
      }
      private boolean isBelow(ITypeBinding t, ITypeBinding wider) { if (t == null) return false; if (t.getErasure().isEqualTo(wider)) return true; if (isBelow(t.getSuperclass(), wider)) return true; for (ITypeBinding face : t.getInterfaces()) if (isBelow(face, wider)) return true; return false; }
    });
    return tied[0];
  }
}
