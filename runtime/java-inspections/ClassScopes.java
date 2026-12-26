import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Who can see a class, and which names hide others. */
final class ClassScopes extends ASTVisitor {
  private final Report r;
  ClassScopes(Report report) { r = report; }

  // ---- a member that others see, of a type they don't
  @Override public boolean visit(FieldDeclaration n) { escapes(n, List.of(n.getType())); return true; }
  @Override public boolean visit(AnnotationTypeMemberDeclaration n) { escapes(n, List.of(n.getType())); return true; }
  @Override public boolean visit(MethodDeclaration n) {
    if (!r.on("ClassEscapesItsScope")) return true; List<ASTNode> all = new java.util.ArrayList<>(); for (Object item : n.typeParameters()) all.add((ASTNode) item); if (n.getReturnType2() != null) all.add(n.getReturnType2()); for (Object item : n.parameters()) all.add(((SingleVariableDeclaration) item).getType()); for (Object item : n.thrownExceptionTypes()) all.add((ASTNode) item); escapes(n, all); return true;
  }
  private void escapes(BodyDeclaration n, List<? extends ASTNode> types) {
    if (!r.on("ClassEscapesItsScope") || !(n.getParent() instanceof AbstractTypeDeclaration in) || in.resolveBinding() == null) return; ITypeBinding owner = in.resolveBinding(); int own = owner.isInterface() ? Modifier.isPrivate(n.getModifiers()) ? 0 : 3 : Common.reach(n.getModifiers()), seen = Math.min(own, width(owner)); if (own < 2 && !r.on("ClassEscapesItsScope.checkPackageLocal") || own >= 2 && r.on("ClassEscapesItsScope.!checkPublicApi")) return;
    for (ASTNode type : types) type.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleType t) { return look(t, t.resolveBinding()); }
      @Override public boolean visit(NameQualifiedType t) { return look(t, t.resolveBinding()); }
      // A.B<C> is one name for the original: A alone isn't looked at.
      @Override public boolean visit(QualifiedType t) { look(t, t.resolveBinding()); for (Type up = t.getQualifier(); ; up = ((QualifiedType) up).getQualifier()) { if (up instanceof ParameterizedType p) { for (Object item : p.typeArguments()) ((ASTNode) item).accept(this); up = p.getType(); } if (!(up instanceof QualifiedType)) return false; } }
      private boolean look(Type t, ITypeBinding type) {
        ASTNode at = t.getLocationInParent() == ParameterizedType.TYPE_PROPERTY ? t.getParent() : t;
        if (type == null || type.isTypeVariable() || type.isPrimitive() || type.isRecovered() || !(width(type.getErasure()) < seen)) return true; int from = t instanceof SimpleType s && !s.annotations().isEmpty() ? new DeclarationEdits(r).next(Code.end((ASTNode) s.annotations().getLast())) : at.getStartPosition(); String name = r.text(from, Code.end(at));
        r.add("ClassEscapesItsScope", from, Code.end(at), "'" + name + "' can't be used everywhere this " + (n instanceof FieldDeclaration ? "field" : "method") + " can"); return true;
      }
    });
  }
  private static int width(ITypeBinding t) { return t.getDeclaringClass() != null && t.getDeclaringClass().isInterface() ? 3 : Common.reach(t.getModifiers()); }

  // ---- o instanceof String name, beside a field of that name
  @Override public boolean visit(TypePattern n) { if (r.on("PatternVariableHidesField")) hides(n.getPatternVariable2()); return true; }
  private void hides(VariableDeclaration v) {
    if (v == null) return; String name = v.getName().getIdentifier(); boolean isStatic = false;
    for (ASTNode up = v.getParent(); up != null; up = up.getParent()) {
      if (up instanceof BodyDeclaration d && !(up instanceof AbstractTypeDeclaration)) isStatic |= Modifier.isStatic(d.getModifiers()); ITypeBinding in = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (in == null) continue;
      IVariableBinding f = field(in, in, name); if (f != null && (!isStatic || Modifier.isStatic(f.getModifiers()))) { ITypeBinding of = f.getDeclaringClass(); r.add("PatternVariableHidesField", v.getName(), "'" + name + "' also is a field of '" + (of == null || of.isAnonymous() ? "this class" : in.getErasure().getName()) + "', which can't be seen behind this variable"); return; }
      isStatic |= Modifier.isStatic(in.getModifiers()) || in.isRecord() || in.isEnum() || in.isInterface();
    }
  }
  private static IVariableBinding field(ITypeBinding t, ITypeBinding from, String name) {
    if (t == null) return null; for (IVariableBinding f : t.getDeclaredFields()) if (f.getName().equals(name) && (t == from || !Modifier.isPrivate(f.getModifiers()) && (Common.reach(f.getModifiers()) > 1 || t.getPackage() == null || from.getPackage() == null || t.getPackage().isEqualTo(from.getPackage())))) return f;
    for (ITypeBinding i : t.getInterfaces()) { IVariableBinding f = field(i, from, name); if (f != null) return f; } return field(t.getSuperclass(), from, name);
  }
}
