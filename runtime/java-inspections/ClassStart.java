import org.eclipse.jdt.core.dom.*;

/** What runs when a class is loaded. */
final class ClassStart extends ASTVisitor {
  private static final String ID = "StaticInitializerReferencesSubClass"; private final Report r;
  ClassStart(Report report) { r = report; }

  @Override public boolean visit(FieldDeclaration n) { if (r.on(ID) && Modifier.isStatic(n.getModifiers())) for (Object item : n.fragments()) look(((VariableDeclarationFragment) item).getInitializer(), n); return true; }
  @Override public boolean visit(Initializer n) { if (r.on(ID) && Modifier.isStatic(n.getModifiers())) look(n.getBody(), n); return true; }
  /** The last place that loads a class below this one. Only one is told for each field and each block. */
  private void look(ASTNode code, BodyDeclaration in) {
    if (code == null || !(in.getParent() instanceof AbstractTypeDeclaration type)) return; ITypeBinding own = type.resolveBinding(); if (own == null || own.isInterface()) return; ASTNode[] last = { null }; ITypeBinding[] below = { null };
    code.accept(new ASTVisitor() {
      private void found(ASTNode at, ITypeBinding t) { if (t == null || !isBelow(t, own)) return; last[0] = at; below[0] = t; }
      // The code of a method or a lambda runs later, if at all.
      @Override public boolean visit(MethodDeclaration n) { return false; }
      @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(TypeLiteral n) { return false; }
      @Override public boolean preVisit2(ASTNode n) {
        if (n instanceof Type) return false; if (n instanceof CreationReference c) { if (!c.getType().isArrayType()) found(name(c.getType()), c.getType().resolveBinding()); } else if (n instanceof ClassInstanceCreation c) { ITypeBinding made = c.getType().resolveBinding(); found(name(c.getType()), made); }
        else if (n instanceof Name name) { if (name.resolveBinding() instanceof ITypeBinding t && !(name.getParent() instanceof AbstractTypeDeclaration)) found(name instanceof QualifiedName q ? q.getName() : name, t); }
        else if (n instanceof Expression e && !(n instanceof FieldAccess || n instanceof SuperFieldAccess || n instanceof MethodReference || n instanceof Pattern)) found(e instanceof MethodInvocation m ? m.getName() : e, e.resolveTypeBinding());
        return true;
      }
    });
    if (last[0] != null) r.add(ID, last[0], "Loading '" + own.getName() + "' needs its subclass '" + below[0].getErasure().getName() + "', which needs '" + own.getName() + "': two threads can wait for each other forever");
  }
  private static ASTNode name(Type t) { return t instanceof ParameterizedType p ? name(p.getType()) : t instanceof SimpleType s ? s.getName() instanceof QualifiedName q ? q.getName() : s.getName() : t instanceof QualifiedType q ? q.getName() : t instanceof NameQualifiedType q ? q.getName() : t; }
  private boolean isBelow(ITypeBinding t, ITypeBinding own) {
    t = t.getErasure(); if (t.isAnonymous() || t.isArray() || t.isEqualTo(own.getErasure())) return false; for (ITypeBinding up = t.getSuperclass(); up != null; up = up.getSuperclass()) if (up.getErasure().isEqualTo(own.getErasure())) return !Modifier.isPrivate(t.getModifiers()) || isKnown(t); return false;
  }
  /** A private class that is named in one place alone can only be loaded from there, so no other thread is in its way. */
  private boolean isKnown(ITypeBinding t) {
    int[] times = { 0 }; r.unit.accept(new ASTVisitor(true) { @Override public boolean visit(SimpleName n) { if (n.getIdentifier().equals(t.getName()) && !n.isDeclaration() && n.resolveBinding() instanceof ITypeBinding own && own.getErasure().isEqualTo(t)) times[0]++; return false; } }); return times[0] > 1;
  }
}
