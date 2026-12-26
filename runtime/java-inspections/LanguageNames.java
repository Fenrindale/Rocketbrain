import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections about names: how a member is reached, and what a new name hides. */
final class LanguageNames extends ASTVisitor {
  private static final String INSTANCE = "AccessStaticViaInstance", FIELD = "StaticFieldReferenceOnSubclass", CALL = "StaticCallOnSubclass", INNER = "InnerClassReferencedViaSubclass", PLAIN = "UnqualifiedFieldAccess", LOCAL = "LocalVariableHidingMemberVariable", PARAMETER = "ParameterHidingMemberVariable", ANONYMOUS = "AnonymousClassVariableHidesContainingMethodVariable";
  private final Report r; private final LanguageText t; private final LanguageLift lift;
  LanguageNames(Report report, LanguageText text) { r = report; t = text; lift = new LanguageLift(report, text); }

  @Override public boolean visit(ImportDeclaration n) { return false; }
  @Override public boolean visit(PackageDeclaration n) { return false; }

  // ---- members reached through something else
  @Override public boolean visit(SimpleName n) {
    if (!r.on(PLAIN) || n.isDeclaration() || !(n.resolveBinding() instanceof IVariableBinding v) || !v.isField() || Modifier.isStatic(v.getModifiers()) || v.getDeclaringClass() == null) return true; ASTNode up = n.getParent();
    if (up instanceof QualifiedName q && q.getName() == n || up instanceof FieldAccess || up instanceof SuperFieldAccess) { if (!(up instanceof FieldAccess f && f.getExpression() == n)) return true; }
    Report.Problem p = r.add(PLAIN, n, "The field '" + n.getIdentifier() + "' is used without 'this.'"); ASTNode own = LanguageScope.holder(n), of = LanguageScope.owner(n, v.getVariableDeclaration(), v.getDeclaringClass()); if (of == null) return true;
    if (of == own) p.fix("Add 'this' qualifier", n.getStartPosition(), n.getStartPosition(), "this."); else if (of instanceof AbstractTypeDeclaration t) p.fix("Add 'this' qualifier", n.getStartPosition(), n.getStartPosition(), t.getName().getIdentifier() + ".this."); return true;
  }
  @Override public boolean visit(QualifiedName n) { member(n, n.getQualifier(), n.getName(), n.resolveBinding()); return true; }
  @Override public boolean visit(FieldAccess n) { member(n, n.getExpression(), n.getName(), n.resolveFieldBinding()); return true; }
  @Override public boolean visit(SuperFieldAccess n) { instance(n, n.getName(), n.resolveFieldBinding(), null); return true; }
  @Override public boolean visit(MethodInvocation n) { if (n.getExpression() != null) member(n, n.getExpression(), n.getName(), n.resolveMethodBinding()); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { instance(n, n.getName(), n.resolveMethodBinding(), null); return true; }
  @Override public boolean visit(ExpressionMethodReference n) { if (n.getExpression() instanceof Name q && q.resolveBinding() instanceof ITypeBinding) member(n, q, n.getName(), n.resolveMethodBinding()); return true; }
  @Override public boolean visit(QualifiedType n) { if (n.getName().resolveBinding() instanceof ITypeBinding type) inner(n.getQualifier(), n.getQualifier().resolveBinding(), n.getName(), type); return true; }
  @Override public boolean visit(NameQualifiedType n) { if (n.getName().resolveBinding() instanceof ITypeBinding type && n.getQualifier().resolveBinding() instanceof ITypeBinding by) inner(n.getQualifier(), by, n.getName(), type); return true; }
  private static ITypeBinding declaring(IBinding member) { return member instanceof IMethodBinding m ? m.getDeclaringClass() : member instanceof IVariableBinding v ? v.getDeclaringClass() : null; }

  private void member(ASTNode whole, Expression qualifier, SimpleName name, IBinding member) {
    ITypeBinding by = qualifier instanceof Name q && q.resolveBinding() instanceof ITypeBinding type ? type : null; if (member instanceof ITypeBinding type) { if (by != null) inner(qualifier, by, name, type); return; }
    ITypeBinding declaring = declaring(member); if (declaring == null || !Modifier.isStatic(member.getModifiers())) return; if (by == null) { instance(whole, name, member, qualifier); return; }
    if (declaring.getErasure().isEqualTo(by.getErasure()) || !isReached(declaring, whole)) return; boolean call = member instanceof IMethodBinding;
    r.add(call ? CALL : FIELD, name, "'" + name.getIdentifier() + "' belongs to '" + declaring.getErasure().getName() + "', not to '" + by.getErasure().getName() + "'").fix(call ? "Rationalize static method call" : "Rationalize static field access", qualifier, LanguageScope.written(declaring, whole));
  }
  private void inner(ASTNode qualifier, ITypeBinding by, SimpleName name, ITypeBinding type) {
    if (!r.on(INNER) || by == null || type.getDeclaringClass() == null || by.isTypeVariable()) return; ITypeBinding declaring = type.getErasure().getDeclaringClass(); if (declaring == null || declaring.getErasure().isEqualTo(by.getErasure()) || !isReached(declaring, qualifier)) return;
    r.add(INNER, name, "The class '" + name.getIdentifier() + "' belongs to '" + declaring.getErasure().getName() + "', not to '" + by.getErasure().getName() + "'").fix("Rationalize inner class access", qualifier, LanguageScope.written(declaring, qualifier));
  }
  /** Whether a class can be named at a place. */
  private boolean isReached(ITypeBinding type, ASTNode place) { ITypeBinding own = LanguageScope.type(LanguageScope.holder(place)); return Modifier.isPublic(type.getModifiers()) || own != null && LanguageScope.isSamePackage(type, own) || Modifier.isProtected(type.getModifiers()); }

  /** A static member behind an object, "this" or "super". */
  private void instance(ASTNode whole, SimpleName name, IBinding member, Expression qualifier) {
    ITypeBinding declaring = declaring(member); if (!r.on(INSTANCE) || declaring == null || !Modifier.isStatic(member.getModifiers())) return; int start = whole.getStartPosition();
    Report.Problem p = r.add(INSTANCE, start, Code.end(name), "The static member '" + name.getIdentifier() + "' is reached through an object"); String title = "Qualify static member access with class reference";
    // Type arguments need the class in front of them.
    List<?> given = whole instanceof MethodInvocation m ? m.typeArguments() : whole instanceof SuperMethodInvocation m ? m.typeArguments() : List.of(); int to = given.isEmpty() ? name.getStartPosition() : r.text.lastIndexOf('<', ((ASTNode) given.get(0)).getStartPosition());
    String then = given.isEmpty() && LanguageScope.isPlain(whole, member instanceof IMethodBinding m ? m.getMethodDeclaration() : ((IVariableBinding) member).getVariableDeclaration(), declaring.getErasure()) ? "" : LanguageScope.written(declaring, whole) + ".";
    if (qualifier != null) lift.before(p, title, qualifier, (Expression) whole); p.fix(title, start, to, then);
  }

  // ---- names that hide others
  /** The field that a local name hides, seen from the innermost class to the outermost. */
  /** onlyKnown: a static method knows no object, so the fields of one are not hidden there. */
  private static IVariableBinding hidden(ASTNode place, String name, boolean onlyVisible, boolean onlyKnown) {
    boolean still = LanguageScope.isStatic(place);
    for (ASTNode at = LanguageScope.holder(place); at != null; at = LanguageScope.holder(at)) {
      ITypeBinding own = LanguageScope.type(at); if (own == null) return null; IVariableBinding f = LanguageScope.field(own, name); if (f == null && !onlyVisible) f = any(own.getSuperclass(), name);
      if (f != null && (!still || !onlyKnown || Modifier.isStatic(f.getModifiers()))) return f; still |= LanguageScope.isStaticClass(at) || LanguageScope.isStatic(at.getParent());
    }
    return null;
  }
  private static IVariableBinding any(ITypeBinding in, String name) { for (; in != null; in = in.getSuperclass()) for (IVariableBinding f : in.getDeclaredFields()) if (f.getName().equals(name)) return f; return null; }
  private void local(VariableDeclaration n) {
    String name = n.getName().getIdentifier(); if (r.on(LOCAL)) { IVariableBinding f = hidden(n, name, r.on("LocalVariableHidingMemberVariable.m_ignoreInvisibleFields"), r.on("LocalVariableHidingMemberVariable.m_ignoreStaticMethods")); if (f != null) r.add(LOCAL, n.getName(), "The local variable '" + name + "' hides a field of '" + f.getDeclaringClass().getName() + "'"); }
    around(n, "local variable");
  }
  @Override public boolean visit(VariableDeclarationStatement n) { for (Object v : n.fragments()) local((VariableDeclaration) v); return true; }
  @Override public boolean visit(VariableDeclarationExpression n) { for (Object v : n.fragments()) local((VariableDeclaration) v); return true; }
  @Override public boolean visit(EnhancedForStatement n) { local(n.getParameter()); return true; }
  @Override public boolean visit(CatchClause n) { local(n.getException()); return true; }
  @Override public boolean visit(LambdaExpression n) { for (Object v : n.parameters()) around((VariableDeclaration) v, "parameter"); return true; }
  @Override public boolean visit(MethodDeclaration n) {
    if (r.isMade(n)) return true; for (Object item : n.parameters()) around((VariableDeclaration) item, "parameter"); if (!r.on(PARAMETER) || n.isConstructor() && r.on("ParameterHidingMemberVariable.m_ignoreForConstructors") || n.getBody() == null && r.on("ParameterHidingMemberVariable.m_ignoreForAbstractMethods") && !Modifier.isNative(n.getModifiers())) return true;
    // The constructor that a record has anyway names its fields.
    if (n.resolveBinding() != null && n.resolveBinding().isCanonicalConstructor()) return true;
    for (Object item : n.parameters()) {
      SimpleName own = ((VariableDeclaration) item).getName(); String name = own.getIdentifier(); if (isSetter(n, name) && r.on("ParameterHidingMemberVariable.m_ignoreForPropertySetters")) continue;
      IVariableBinding f = hidden((ASTNode) item, name, r.on("ParameterHidingMemberVariable.m_ignoreInvisibleFields"), r.on("ParameterHidingMemberVariable.m_ignoreStaticMethodParametersHidingInstanceFields")); if (f != null) r.add(PARAMETER, own, "The parameter '" + name + "' hides a field of '" + f.getDeclaringClass().getName() + "'");
    }
    return true;
  }
  private static boolean isSetter(MethodDeclaration n, String name) { return n.parameters().size() == 1 && n.getName().getIdentifier().equalsIgnoreCase("set" + name); }

  @Override public boolean visit(FieldDeclaration n) {
    ITypeBinding own = LanguageScope.type(LanguageScope.holder(n));
    for (Object item : n.fragments()) {
      VariableDeclarationFragment v = (VariableDeclarationFragment) item; around(v, "field"); if (own == null || !r.on("FieldHidesSuperclassField")) continue; String name = v.getName().getIdentifier();
      for (ITypeBinding up = own.getSuperclass(); up != null; up = up.getSuperclass()) {
        IVariableBinding f = null; for (IVariableBinding one : up.getDeclaredFields()) if (one.getName().equals(name)) f = one; if (f == null || r.on("FieldHidesSuperclassField.m_ignoreInvisibleFields") && !LanguageScope.isInherited(f.getModifiers(), up, own)) continue;
        if (Modifier.isStatic(n.getModifiers()) && Modifier.isStatic(f.getModifiers()) && r.on("FieldHidesSuperclassField.ignoreStaticFields")) break; r.add("FieldHidesSuperclassField", v.getName(), "The field '" + name + "' hides a field of '" + up.getErasure().getName() + "'"); break;
      }
    }
    return true;
  }
  /** What stands in an anonymous class, beside the variables of the block that creates it and the parameters of the method or lambda with that block. Blocks further out don't count. */
  private void around(VariableDeclaration n, String kind) {
    if (!r.on(ANONYMOUS) || !(LanguageScope.holder(n) instanceof AnonymousClassDeclaration in)) return; String name = n.getName().getIdentifier(); boolean found = false, near = true;
    for (ASTNode up = in.getParent(); up != null && !found; up = up.getParent()) {
      if (near && (up instanceof Block || up instanceof SwitchStatement)) { near = false; for (Statement s : up instanceof Block b ? Code.list(b) : statements(up)) if (s instanceof VariableDeclarationStatement v && s.getStartPosition() < in.getStartPosition()) for (Object f : v.fragments()) found |= isNamed(f, name); }
      List<?> given = up instanceof MethodDeclaration m ? m.parameters() : !near && up instanceof LambdaExpression l ? l.parameters() : null; if (given != null) { found |= given.stream().anyMatch(v -> isNamed(v, name)); break; } if (up instanceof BodyDeclaration) break;
    }
    if (found) r.add(ANONYMOUS, n.getName(), "The " + kind + " '" + name + "' of the anonymous class hides a variable of the code around it");
  }
  private static boolean isNamed(Object v, String name) { return ((VariableDeclaration) v).getName().getIdentifier().equals(name); }
  @SuppressWarnings("unchecked") private static List<Statement> statements(ASTNode n) { return ((SwitchStatement) n).statements(); }
}
