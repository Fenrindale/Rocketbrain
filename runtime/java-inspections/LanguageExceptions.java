import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** The exceptions a "try" or a method can meet, as far as they are declared. */
final class LanguageExceptions {
  private LanguageExceptions() {}
  static List<ITypeBinding> of(TryStatement n) {
    List<ITypeBinding> all = new ArrayList<>(); for (Object item : n.resources()) { collect((ASTNode) item, all); ITypeBinding type = item instanceof VariableDeclarationExpression v ? v.getType().resolveBinding() : Code.type((Expression) item); closed(type, all); } collect(n.getBody(), all); return all;
  }
  /** Those that something in a method throws. A constructor without "this(…)" also meets what the one above, the fields and the initializers throw. */
  static List<ITypeBinding> of(MethodDeclaration n) {
    List<ITypeBinding> all = new ArrayList<>(); collect(n.getBody(), all); IMethodBinding own = n.resolveBinding(); if (!n.isConstructor() || own == null) return all;
    Object first = n.getBody().statements().isEmpty() ? null : n.getBody().statements().get(0); if (first instanceof ConstructorInvocation) return all;
    if (!(first instanceof SuperConstructorInvocation) && own.getDeclaringClass().getSuperclass() != null) for (IMethodBinding up : own.getDeclaringClass().getSuperclass().getDeclaredMethods()) if (up.isConstructor() && up.getParameterTypes().length == 0) all.addAll(List.of(up.getExceptionTypes()));
    for (Object item : ((AbstractTypeDeclaration) n.getParent()).bodyDeclarations()) if (item instanceof Initializer i && !Modifier.isStatic(i.getModifiers()) || item instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) collect((ASTNode) item, all); return all;
  }
  private static void closed(ITypeBinding type, List<ITypeBinding> all) { IMethodBinding close = type == null ? null : method(type, "close"); if (close != null) all.addAll(List.of(close.getExceptionTypes())); }
  /** The method without parameters of this name that a class has or inherits. */
  static IMethodBinding method(ITypeBinding type, String name) {
    for (IMethodBinding m : type.getDeclaredMethods()) if (m.getName().equals(name) && m.getParameterTypes().length == 0) return m;
    if (type.getSuperclass() != null) { IMethodBinding up = method(type.getSuperclass(), name); if (up != null) return up; } for (ITypeBinding i : type.getInterfaces()) { IMethodBinding up = method(i, name); if (up != null) return up; } return null;
  }
  private static void collect(ASTNode in, List<ITypeBinding> all) {
    in.accept(new ASTVisitor() {
      private boolean add(IMethodBinding m) { if (m != null) all.addAll(List.of(m.getExceptionTypes())); return true; }
      @Override public boolean visit(MethodInvocation n) { return add(n.resolveMethodBinding()); }
      @Override public boolean visit(SuperMethodInvocation n) { return add(n.resolveMethodBinding()); }
      @Override public boolean visit(ClassInstanceCreation n) { return add(n.resolveConstructorBinding()); }
      @Override public boolean visit(ConstructorInvocation n) { return add(n.resolveConstructorBinding()); }
      @Override public boolean visit(SuperConstructorInvocation n) { return add(n.resolveConstructorBinding()); }
      // A caught exception that is thrown on is what the section above it met, not what its variable could hold.
      @Override public boolean visit(ThrowStatement n) {
        ITypeBinding t = Code.type(n.getExpression()); IVariableBinding v = Code.variable(n.getExpression());
        if (v != null && (v.isEffectivelyFinal() || Modifier.isFinal(v.getModifiers())) && ((CompilationUnit) n.getRoot()).findDeclaringNode(v) instanceof SingleVariableDeclaration own && own.getParent() instanceof CatchClause c) { for (ITypeBinding e : of((TryStatement) c.getParent())) if (e.isSubTypeCompatible(t)) all.add(e); return true; }
        if (t != null) all.add(t); return true;
      }
      @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(TypeDeclarationStatement n) { return false; }
      @Override public boolean visit(TryStatement n) {
        List<ITypeBinding> own = of(n), caught = new ArrayList<>();
        for (Object item : n.catchClauses()) { CatchClause c = (CatchClause) item; List<?> types = c.getException().getType() instanceof UnionType u ? u.types() : List.of(c.getException().getType()); for (Object type : types) { ITypeBinding b = ((Type) type).resolveBinding(); if (b != null) caught.add(b); } collect(c.getBody(), all); }
        for (ITypeBinding e : own) if (caught.stream().noneMatch(e::isSubTypeCompatible)) all.add(e); if (n.getFinally() != null) collect(n.getFinally(), all); return false;
      }
    });
  }
}
