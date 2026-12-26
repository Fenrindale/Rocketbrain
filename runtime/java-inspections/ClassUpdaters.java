import org.eclipse.jdt.core.dom.*;

/** AtomicIntegerFieldUpdater and its sisters. */
final class ClassUpdaters extends ASTVisitor {
  private final Report r; private final DeclarationEdits edits; private static final String[] TYPES = { "java.util.concurrent.atomic.AtomicIntegerFieldUpdater", "java.util.concurrent.atomic.AtomicLongFieldUpdater", "java.util.concurrent.atomic.AtomicReferenceFieldUpdater" };
  ClassUpdaters(Report report) { r = report; edits = new DeclarationEdits(report); }

  @Override public boolean visit(FieldDeclaration n) {
    if (!r.on("AtomicFieldUpdaterNotStaticFinal")) return true; boolean isWhole = true; for (Object item : n.fragments()) isWhole &= ((VariableDeclarationFragment) item).getInitializer() != null;
    for (Object item : n.fragments()) {
      VariableDeclarationFragment f = (VariableDeclarationFragment) item; IVariableBinding v = f.resolveBinding(); if (v == null || !Code.is(v.getType(), TYPES) || Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers())) continue;
      Report.Problem problem = r.add("AtomicFieldUpdaterNotStaticFinal", f.getName(), "One updater is enough for all objects: '" + f.getName() + "' should be 'static final'"); if (!isWhole || Modifier.isVolatile(v.getModifiers())) continue; String title = "Make '" + f.getName() + "' static final";
      if (!Modifier.isStatic(v.getModifiers()) && !Modifier.isFinal(v.getModifiers())) edits.with(problem, title, n, "static", "final"); else edits.with(problem, title, n, Modifier.isStatic(v.getModifiers()) ? "final" : "static");
    }
    return true;
  }

  @Override public boolean visit(MethodInvocation n) {
    if (!r.on("AtomicFieldUpdaterIssues") || !n.getName().getIdentifier().equals("newUpdater") || n.arguments().size() < 2) return true; IMethodBinding m = n.resolveMethodBinding(); if (m == null || !Code.is(m.getDeclaringClass(), TYPES)) return true;
    Expression last = (Expression) n.arguments().get(n.arguments().size() - 1); String name = Code.string(last); if (name == null || !(Code.bare((Expression) n.arguments().get(0)) instanceof TypeLiteral in)) return true; ITypeBinding owner = in.getType().resolveBinding(); if (owner == null || owner.isRecovered()) return true;
    IVariableBinding f = null; for (IVariableBinding one : owner.getErasure().getDeclaredFields()) if (one.getName().equals(name)) f = one; String said = null;
    if (f == null) said = "'" + owner.getErasure().getName() + "' declares no field '" + name + "'";
    else {
      ITypeBinding wanted = n.arguments().size() == 2 ? null : Code.bare((Expression) n.arguments().get(1)) instanceof TypeLiteral t ? t.getType().resolveBinding() : f.getType(), own = f.getType(); String plain = Code.is(m.getDeclaringClass(), TYPES[0]) ? "int" : "long"; if (wanted == null && n.arguments().size() > 2 || own.isRecovered()) return true;
      if (wanted == null ? !Code.isPrimitive(own, plain) : !wanted.getErasure().isAssignmentCompatible(own.getErasure())) said = "'" + name + "' is of the type '" + own.getName() + "', not '" + (wanted == null ? plain : wanted.getName()) + "'";
      else if (!Modifier.isVolatile(f.getModifiers())) said = "'" + name + "' is not 'volatile'"; else if (Modifier.isStatic(f.getModifiers())) said = "'" + name + "' is 'static': an updater changes the field of an object";
      else if (Modifier.isPrivate(f.getModifiers()) && !isInside(n, f.getDeclaringClass())) said = "'" + name + "' is 'private': only its own class can make an updater for it";
    }
    if (said != null) r.add("AtomicFieldUpdaterIssues", last, said); return true;
  }
  /** Whether a call stands in a class itself, not only in one inside of it. */
  private static boolean isInside(ASTNode n, ITypeBinding type) { for (ASTNode up = n.getParent(); up != null; up = up.getParent()) { ITypeBinding in = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (in != null) return in.getErasure().isEqualTo(type.getErasure()); } return false; }
}
