import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** clone() and Cloneable. */
final class ClassCloning extends ASTVisitor {
  private final Report r;
  ClassCloning(Report report) { r = report; }

  @Override public boolean visit(MethodDeclaration n) {
    if (!r.on("CloneDeclaresCloneNotSupported") || !n.getName().getIdentifier().equals("clone") || !n.parameters().isEmpty() || Modifier.isPublic(n.getModifiers()) && !r.on("CloneDeclaresCloneNotSupported.!onlyWarnOnProtectedClone")) return true;
    IMethodBinding m = n.resolveBinding(); if (m == null || m.getDeclaringClass().isAnonymous() || Modifier.isFinal(m.getModifiers() | m.getDeclaringClass().getModifiers()) || Modifier.isStatic(m.getModifiers())) return true; IMethodBinding over = Code.overridden(m); if (over == null || !throwsIt(over) || throwsIt(m)) return true;
    Report.Problem problem = r.add("CloneDeclaresCloneNotSupported", n.getName(), "'clone()' doesn't say that a class below may refuse to be copied ('CloneNotSupportedException')"); String title = "Add 'CloneNotSupportedException' to throws clause";
    for (Object item : n.thrownExceptionTypes()) if (Code.isA(((Type) item).resolveBinding(), "java.lang.CloneNotSupportedException")) { problem.fix(title, (Type) item, "CloneNotSupportedException"); return true; } if (!n.thrownExceptionTypes().isEmpty()) { ASTNode last = (ASTNode) n.thrownExceptionTypes().get(n.thrownExceptionTypes().size() - 1); problem.fix(title, Code.end(last), Code.end(last), ", CloneNotSupportedException"); } else { int at = Code.end(n.getName()); at = new DeclarationEdits(r).next(at); at = r.text.indexOf(')', at) + 1; problem.fix(title, at, at, " throws CloneNotSupportedException"); } return true;
  }
  private static boolean throwsIt(IMethodBinding m) { for (ITypeBinding t : m.getExceptionTypes()) if (Code.is(t, "java.lang.CloneNotSupportedException")) return true; return false; }

  @Override public boolean visit(TypeDeclaration n) { copies(n, n.superInterfaceTypes()); return true; }
  @Override public boolean visit(RecordDeclaration n) { copies(n, n.superInterfaceTypes()); return true; }
  /** A class without a name says so at the name behind "new". */
  @Override public boolean visit(ClassInstanceCreation n) {
    if (!r.on("CloneableImplementsClone") || n.getAnonymousClassDeclaration() == null || !isWithout(n.getAnonymousClassDeclaration().resolveBinding()) || !Code.is(n.getType().resolveBinding(), "java.lang.Cloneable") && !r.on("CloneableImplementsClone.!m_ignoreCloneableDueToInheritance") || calls(n.getAnonymousClassDeclaration()) && !r.on("CloneableImplementsClone.!ignoreWhenCloneCalled")) return true;
    r.add("CloneableImplementsClone", n.getType(), "This class is 'Cloneable', but has no 'clone()' of its own"); return true;
  }
  /** Whether the objects may be copied, but the class doesn't say how. */
  private static boolean isWithout(ITypeBinding t) { if (t == null || !Code.isA(t, "java.lang.Cloneable")) return false; for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals("clone") && m.getParameterTypes().length == 0) return false; return true; }
  private void copies(AbstractTypeDeclaration n, List<?> faces) {
    ITypeBinding t = n.resolveBinding(); if (!r.on("CloneableImplementsClone") || t == null || t.isInterface() || !isWithout(t)) return;
    Type direct = null; for (Object item : faces) if (Code.is(((Type) item).resolveBinding(), "java.lang.Cloneable")) direct = (Type) item; boolean isCalled = calls(n);
    Report.Problem problem = r.add("CloneableImplementsClone", n.getName(), "'" + n.getName() + "' is 'Cloneable', but has no 'clone()' of its own"); if (direct == null && !r.on("CloneableImplementsClone.!m_ignoreCloneableDueToInheritance") || isCalled && !r.on("CloneableImplementsClone.!ignoreWhenCloneCalled")) problem.offered();
    if (!Modifier.isFinal(t.getModifiers())) { problem = made(problem, n, t); if (direct != null && !isCalled) problem = problem.other(); } if (direct == null || isCalled) return; int at = faces.indexOf(direct); String title = "Remove 'Cloneable' from 'implements' clause";
    if (at > 0) without(problem, title, Code.end((ASTNode) faces.get(at - 1)), Code.end(direct), false); else if (faces.size() > 1) without(problem, title, direct.getStartPosition(), ((ASTNode) faces.get(1)).getStartPosition(), true); else { int from = r.text.lastIndexOf("implements", direct.getStartPosition()); while (Character.isWhitespace(r.text.charAt(from - 1))) from--; without(problem, title, from, Code.end(direct), false); }
  }
  /** Takes a part of the head away, but not its comments. */
  private void without(Report.Problem problem, String title, int from, int to, boolean isBefore) {
    StringBuilder kept = new StringBuilder(); for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= from && Code.end(c) <= to) kept.append(isBefore ? "" : " ").append(r.text(c)).append(c instanceof LineComment ? r.line(from) + "       " : isBefore ? " " : ""); } problem.fix(title, from, to, kept.toString());
  }
  /** Whether the class copies itself by way of the class above. */
  private static boolean calls(ASTNode of) {
    boolean[] found = { false }; of.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return n == of || !(n instanceof AbstractTypeDeclaration || n instanceof AnonymousClassDeclaration); }
      @Override public boolean visit(SuperMethodInvocation c) { found[0] |= c.getName().getIdentifier().equals("clone") && c.arguments().isEmpty(); return true; }
    }); return found[0];
  }
  private Report.Problem made(Report.Problem problem, AbstractTypeDeclaration n, ITypeBinding t) {
    IMethodBinding above = null; for (ITypeBinding up = t.getSuperclass(); up != null && above == null; up = up.getSuperclass()) for (IMethodBinding m : up.getDeclaredMethods()) if (m.getName().equals("clone") && m.getParameterTypes().length == 0) above = m; if (above != null && Modifier.isFinal(above.getModifiers())) return problem;
    String name = n.getName().getIdentifier(), line = r.line(n.getStartPosition()), in = line + "    ", type = name; if (n instanceof TypeDeclaration c && !c.typeParameters().isEmpty()) { StringBuilder all = new StringBuilder(); for (Object item : c.typeParameters()) all.append(all.isEmpty() ? "" : ", ").append(((TypeParameter) item).getName()); type += "<" + all + ">"; }
    boolean isThrown = above == null || throwsIt(above); boolean isFull = n.bodyDeclarations().stream().anyMatch(FieldDeclaration.class::isInstance); String deep = in + (isThrown ? "        " : "    "), copy = "(" + name + ") super.clone();"; copy = isFull ? deep + name + " clone = " + copy + deep + "// TODO: copy whatever the two objects must not share" + deep + "return clone;" : deep + "return " + copy;
    String body = isThrown ? in + "    try {" + copy + in + "    } catch (CloneNotSupportedException e) {" + in + "        throw new AssertionError();" + in + "    }" : copy, method = "@Override" + in + "public " + type + " clone() {" + body + in + "}";
    // It comes behind the other methods, but before the classes inside.
    List<?> all = n.bodyDeclarations(); int count = 0; while (count < all.size() && !(all.get(count) instanceof AbstractTypeDeclaration)) count++;
    if (count < all.size()) { int from = ClassShapes.open(r, n) + 1; if (count > 0) { ASTNode last = (ASTNode) all.get(count - 1); List<ASTNode> notes = new DeclarationEdits(r).beside(last); from = Code.end(notes.isEmpty() ? last : notes.getLast()); } int to = from; while (Character.isWhitespace(r.text.charAt(to))) to++; return problem.fix("Generate 'clone()' method", from, to, (count > 0 ? line : "") + in + method + line + in); }
    int end = Code.end(n) - 1, at = end; while (at > 0 && Character.isWhitespace(r.text.charAt(at - 1))) at--; return problem.fix("Generate 'clone()' method", at, end, (all.isEmpty() ? "" : line) + in + method + line);
  }
}
