import org.eclipse.jdt.core.dom.*;

/** The import that nobody needs any more when an annotation goes. */
final class ClassImports {
  private ClassImports() {}

  static void leave(Report r, Report.Problem problem, String title, Annotation gone) {
    Name name = gone.getTypeName(); while (name instanceof QualifiedName q) name = q.getQualifier(); if (!(name.resolveBinding() instanceof ITypeBinding type)) return; String full = type.getErasure().getQualifiedName(), id = ((SimpleName) name).getIdentifier(), in = full.substring(0, Math.max(0, full.length() - id.length() - 1));
    ImportDeclaration own = null; for (Object item : r.unit.imports()) if (item instanceof ImportDeclaration i && !i.isStatic() && i.getName().getFullyQualifiedName().equals(i.isOnDemand() ? in : full) && (own == null || own.isOnDemand())) own = i; if (own == null) return;
    boolean isMany = own.isOnDemand(); boolean[] used = { false };
    r.unit.accept(new ASTVisitor(true) {
      @Override public boolean visit(ImportDeclaration n) { return false; } @Override public boolean preVisit2(ASTNode n) { return n != gone && !used[0]; }
      @Override public boolean visit(SimpleName n) { if (n.getParent() instanceof QualifiedName q && q.getName() == n) return false; IBinding b = n.resolveBinding(); used[0] |= !isMany ? n.getIdentifier().equals(id) : b == null || b instanceof ITypeBinding t && !n.isDeclaration() && t.getErasure().getQualifiedName().equals(in + "." + n.getIdentifier()); return false; }
    });
    if (used[0]) return; int from = own.getStartPosition(), to = line(r.text, Code.end(own)); if (to > Code.end(own) && (from == 0 || r.text.substring(0, from).replace("\r", "").endsWith("\n\n"))) to = line(r.text, to); problem.fix(title, from, to, "");
  }
  /** Behind the end of the line, when nothing but blanks stands before it. */
  private static int line(String text, int at) { int to = at; while (to < text.length() && " \t\r".indexOf(text.charAt(to)) >= 0) to++; return to < text.length() && text.charAt(to) == '\n' ? to + 1 : at; }
}
