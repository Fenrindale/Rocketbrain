import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Questions that several inspections about libraries ask. */
final class LibraryCode {
  private LibraryCode() {}

  static Annotation annotation(List<?> modifiers, String... names) {
    for (Object item : modifiers) if (item instanceof Annotation a && a.resolveTypeBinding() instanceof ITypeBinding type) for (String name : names) if (type.getQualifiedName().equals(name)) return a;
    return null;
  }
  static Annotation annotation(BodyDeclaration d, String... names) { return annotation(d.modifiers(), names); }
  /** What an annotation says for one of its names, null when it leaves that out. */
  static Expression told(Annotation a, String name) {
    if (a instanceof SingleMemberAnnotation s) return name.equals("value") ? s.getValue() : null;
    if (a instanceof NormalAnnotation n) for (Object item : n.values()) { MemberValuePair pair = (MemberValuePair) item; if (pair.getName().getIdentifier().equals(name)) return pair.getValue(); }
    return null;
  }
  /** Where a declaration begins behind its Javadoc. */
  static int start(Report r, BodyDeclaration d) { if (!d.modifiers().isEmpty()) return ((ASTNode) d.modifiers().get(0)).getStartPosition(); int at = d.getJavadoc() == null ? d.getStartPosition() : Code.end(d.getJavadoc()); while (at < r.text.length() && Character.isWhitespace(r.text.charAt(at))) at++; return at; }
  /** Where a declaration or statement ends with the comments behind it in the same line: they are part of its place. */
  static int end(Report r, ASTNode n) {
    int at = Code.end(n); for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; if (comment.getStartPosition() < at) continue; String between = r.text(at, comment.getStartPosition()); if (!between.isBlank() || between.contains("\n")) break; at = Code.end(comment); } return at;
  }
  static List<Expression> each(Expression value) { List<Expression> all = new ArrayList<>(); if (value instanceof ArrayInitializer many) for (Object item : many.expressions()) all.add((Expression) item); else if (value != null) all.add(value); return all; }
  /** Whether the compiler doesn't know what a name stands for, or several things would fit. */
  static boolean isWrong(Report r, SimpleName name) { for (org.eclipse.jdt.core.compiler.IProblem p : r.unit.getProblems()) if (p.isError() && p.getSourceStart() == name.getStartPosition()) return true; return false; }

  /** A value the compiler knows, null, a class or a constant of an enum. */
  static boolean isConstant(Expression e) {
    e = Code.bare(e); if (e == null) return false; if (e instanceof NullLiteral || e instanceof TypeLiteral || e.resolveConstantExpressionValue() != null) return true;
    IVariableBinding v = Code.variable(e); return v != null && v.isEnumConstant();
  }
  /** What a variable of a method holds where it is used: the value it got last, unless another way leads there too. */
  static Expression given(CompilationUnit unit, SimpleName use, IVariableBinding v) {
    if (v.isField() || v.isParameter() || !(unit.findDeclaringNode(v) instanceof VariableDeclarationFragment own) || !(own.getParent() instanceof VariableDeclarationStatement)) return null;
    ASTNode scope = own.getParent().getParent(), last = own; List<SimpleName> writes = Code.uses(scope, v).stream().filter(Code::isWritten).toList(); Expression value = own.getInitializer();
    for (SimpleName w : writes) if (w.getStartPosition() < use.getStartPosition()) last = w;
    if (last != own) { ASTNode at = Code.outmost(last).getParent(), line = at.getParent(); if (!Code.isSet((SimpleName) last) || !(line instanceof ExpressionStatement) || !(line.getParent() instanceof Block block) || !Common.isIn(use, block) || Common.isIn(use, line)) return null; value = ((Assignment) at).getRightHandSide(); }
    // A loop brings back what was written further down.
    for (ASTNode up = use.getParent(); up != null && up != scope; up = up.getParent()) if (Code.isLoop(up) && !Common.isIn(last, up)) for (SimpleName w : writes) if (Common.isIn(w, up)) return null;
    return value;
  }

  /**
   * The name to write for another static method of a class where one of them is called without the class. An import that is missing is added
   * to the fix: from the third name on the class is imported as a whole.
   */
  static String called(Report r, Report.Problem problem, String fix, ASTNode call, String owner, String name) {
    for (ASTNode up = call.getParent(); up != null; up = up.getParent()) {
      ITypeBinding type = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (type == null) continue; if (Code.isA(type, owner)) return name;
      for (IMethodBinding m : type.getDeclaredMethods()) if (m.getName().equals(name)) return "~" + owner + "." + name;
    }
    List<ImportDeclaration> single = new ArrayList<>();
    for (Object item : r.unit.imports()) {
      ImportDeclaration one = (ImportDeclaration) item; if (!one.isStatic()) continue; String from = one.getName().getFullyQualifiedName(); if (one.isOnDemand() ? one.getName().resolveBinding() instanceof ITypeBinding type && Code.isA(type, owner) : from.equals(owner + "." + name)) return name;
      if (!one.isOnDemand() && from.startsWith(owner + ".") && from.indexOf('.', owner.length() + 1) < 0) single.add(one);
    }
    String end = r.text.contains("\r\n") ? "\r\n" : "\n"; if (single.isEmpty()) return "~" + owner + "." + name;
    if (single.size() < 2) {
      ImportDeclaration one = single.get(0); String line = "import static " + owner + "." + name + ";"; boolean before = name.compareTo(one.getName().getFullyQualifiedName().substring(owner.length() + 1)) < 0; int at = before ? one.getStartPosition() : Code.end(one);
      problem.fix(fix, at, at, before ? line + end : end + line); return name;
    }
    problem.fix(fix, single.get(0), "import static " + owner + ".*;"); for (ImportDeclaration one : single.subList(1, single.size())) { int to = r.text.indexOf('\n', Code.end(one)); problem.fix(fix, one.getStartPosition(), to < 0 ? Code.end(one) : to + 1, ""); } return name;
  }
}
