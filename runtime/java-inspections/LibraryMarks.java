import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Inspections about marks on an API, and about calls that a newer method of the JDK stands for. */
final class LibraryMarks extends ASTVisitor {
  private static final String PROPERTY = "SystemGetProperty", REMOVAL = "MissingDeprecatedAnnotationOnScheduledForRemovalApi", AGED = "UsagesOfObsoleteApi", STATUS = "org.jetbrains.annotations.ApiStatus.";
  private static final Map<String, String> INSTEAD = Map.of("file.separator", "java.nio.file.FileSystems.getDefault().getSeparator()", "line.separator", "java.lang.System.lineSeparator()", "path.separator", "java.io.File.pathSeparator", "file.encoding", "java.nio.charset.Charset.defaultCharset().displayName()");
  private final Report r;
  LibraryMarks(Report report) { super(true); r = report; }

  @Override public boolean visit(MethodInvocation n) {
    if (!r.on(PROPERTY) || !n.getName().getIdentifier().equals("getProperty") || n.arguments().size() != 1 || !Code.calls(n, "java.lang.System", "getProperty")) return true; Expression asked = (Expression) n.arguments().get(0); String key = Code.string(asked), made = key == null ? null : INSTEAD.get(key); if (made == null) return true;
    Report.Problem p = r.add(PROPERTY, n.getName(), "The JDK has '" + made.replaceAll("^([a-z]+\\.)+", "") + "' for the property '" + key + "'"); for (Object item : r.unit.getCommentList()) if (Common.isIn(NodeFinder.perform(r.unit, ((ASTNode) item).getStartPosition(), 0), n)) return true;
    p.fix("Replace with '" + made + "'", n, "~" + made); return true;
  }

  // ---- marked for removal, but not as deprecated
  @Override public void preVisit(ASTNode n) {
    if (!(n instanceof BodyDeclaration d) || !r.on(REMOVAL) || LibraryCode.annotation(d, STATUS + "ScheduledForRemoval") == null || LibraryCode.annotation(d, "java.lang.Deprecated") != null) return; int at = LibraryCode.start(r, d);
    for (Object item : d instanceof FieldDeclaration f ? f.fragments() : List.of(d)) {
      SimpleName name = item instanceof VariableDeclarationFragment v ? v.getName() : item instanceof MethodDeclaration m ? m.getName() : item instanceof AbstractTypeDeclaration t ? t.getName() : item instanceof EnumConstantDeclaration c ? c.getName() : item instanceof AnnotationTypeMemberDeclaration m ? m.getName() : null;
      if (name != null) r.add(REMOVAL, name, "'" + name.getIdentifier() + "' is going to be removed, and only '@Deprecated' lets the compiler tell its users").fix("Add annotation", at, at, "@~java.lang.Deprecated" + (d instanceof EnumConstantDeclaration || d instanceof AnnotationTypeMemberDeclaration ? " " : r.line(at)));
    }
  }

  // ---- what others have marked as obsolete
  @Override public boolean visit(ImportDeclaration n) { return false; }
  @Override public boolean visit(PackageDeclaration n) { return false; }
  @Override public boolean visit(SimpleName n) {
    if (!r.on(AGED) || n.isVar()) return true; IBinding to = n.resolveBinding(); if (n.isDeclaration()) { if (n.getParent() instanceof MethodDeclaration m && !m.isConstructor() && to instanceof IMethodBinding own) for (IMethodBinding above = Code.overridden(own); above != null; above = Code.overridden(above)) if (aged(n, above)) break; return true; }
    if (!aged(n, to) && to instanceof ITypeBinding && created(n) instanceof ClassInstanceCreation c) aged(n, c.getAnonymousClassDeclaration() == null ? c.resolveConstructorBinding() : above(c.resolveConstructorBinding())); return true;
  }
  @Override public boolean visit(SingleMemberAnnotation n) { if (r.on(AGED) && n.resolveTypeBinding() != null) for (IMethodBinding m : n.resolveTypeBinding().getDeclaredMethods()) if (m.getName().equals("value")) aged(n.getValue(), m); return true; }
  /** The "new" whose class a name ends, with or without its package and type arguments. */
  private static ClassInstanceCreation created(SimpleName n) {
    ASTNode at = n; while (at.getParent() instanceof QualifiedName q && q.getName() == at || at.getParent() instanceof QualifiedType t && t.getName() == at || at.getParent() instanceof NameQualifiedType u && u.getName() == at || at.getParent() instanceof SimpleType || at.getParent() instanceof ParameterizedType p && p.getType() == at) at = at.getParent();
    return at instanceof Type && at.getParent() instanceof ClassInstanceCreation c && c.getType() == at ? c : null;
  }
  private boolean aged(ASTNode place, IBinding b) {
    IBinding own = b instanceof IMethodBinding m ? m.getMethodDeclaration() : b instanceof IVariableBinding v ? v.getVariableDeclaration() : b instanceof ITypeBinding t ? t.getTypeDeclaration() : null; if (own == null || own instanceof IVariableBinding v && !v.isField() || !Code.hasAnnotation(own, STATUS + "Obsolete") || r.unit.findDeclaringNode(own) != null) return false;
    r.add(AGED, place, "'" + own.getName() + "' is obsolete: its author asks to use something newer"); return true;
  }
  /** The constructor of the class above that an anonymous class calls. */
  private static IMethodBinding above(IMethodBinding made) { if (made == null || made.getDeclaringClass() == null || made.getDeclaringClass().getSuperclass() == null) return null; for (IMethodBinding m : made.getDeclaringClass().getSuperclass().getDeclaredMethods()) if (m.isConstructor() && m.getParameterTypes().length == made.getParameterTypes().length) { boolean same = true; for (int i = 0; i < made.getParameterTypes().length; i++) same &= made.getParameterTypes()[i].getErasure().isEqualTo(m.getParameterTypes()[i].getErasure()); if (same) return m; } return null; }
  /** Classes that call the constructor of the class above without a word. */
  @Override public boolean visit(TypeDeclaration n) {
    ITypeBinding above = !r.on(AGED) || n.isInterface() || n.getSuperclassType() == null ? null : n.getSuperclassType().resolveBinding(); if (above == null) return true; IMethodBinding made = null; for (IMethodBinding m : above.getDeclaredMethods()) if (m.isConstructor() && m.getParameterTypes().length == 0) made = m; if (made == null) return true; boolean own = false;
    for (MethodDeclaration m : n.getMethods()) if (m.isConstructor() && m.getBody() != null) { own = true; List<?> all = m.getBody().statements(); if (all.isEmpty() || !(all.get(0) instanceof ConstructorInvocation) && !(all.get(0) instanceof SuperConstructorInvocation)) aged(m.getName(), made); }
    if (!own) aged(n.getName(), made); return true;
  }
  @Override public boolean visit(SuperConstructorInvocation n) { if (r.on(AGED)) { int at = r.text.indexOf("super", n.getExpression() == null ? n.getStartPosition() : Code.end(n.getExpression())); IMethodBinding m = n.resolveConstructorBinding(); if (at >= 0 && m != null && Code.hasAnnotation(m.getMethodDeclaration(), STATUS + "Obsolete") && r.unit.findDeclaringNode(m.getMethodDeclaration()) == null) r.add(AGED, at, at + 5, "This constructor is obsolete: its author asks to use something newer"); } return true; }
  @Override public boolean visit(CreationReference n) { if (r.on(AGED)) { IMethodBinding m = n.resolveMethodBinding(); if (m != null && Code.hasAnnotation(m.getMethodDeclaration(), STATUS + "Obsolete") && r.unit.findDeclaringNode(m.getMethodDeclaration()) == null) r.add(AGED, Code.end(n) - 3, Code.end(n), "This constructor is obsolete: its author asks to use something newer"); } return true; }
}
