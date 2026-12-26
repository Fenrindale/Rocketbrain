import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Methods that leave out what the method above does. */
final class ClassSuper extends ASTVisitor {
  private final Report r; private final List<String> asked;
  ClassSuper(Report report) { r = report; asked = List.of(r.value("RefusedBequest.annotations", "javax.annotation.OverridingMethodsMustInvokeSuper,org.jetbrains.annotations.MustBeInvokedByOverriders").split("\\s*,\\s*")); }

  @Override public boolean visit(MethodDeclaration n) {
    if (!r.on("RefusedBequest") || n.getBody() == null || n.isConstructor()) return true; IMethodBinding m = n.resolveBinding(); if (m == null || Modifier.isStatic(m.getModifiers())) return true; List<?> all = n.getBody().statements(), only = all; while (only.size() == 1 && only.get(0) instanceof Block b) only = b.statements(); if (only.size() == 1 && only.get(0) instanceof ThrowStatement) return true;
    IMethodBinding above = Code.overridden(m); if (above == null || Modifier.isAbstract(above.getModifiers()) || !isAsked(above) && !isNeeded(above) || calls(n, m) || above.getDeclaringClass().isInterface() && r.on("RefusedBequest.ignoreDefaultSuperMethods")) return true; String name = m.getName();
    Report.Problem problem = r.add("RefusedBequest", n.getName(), "'" + name + "()' never calls 'super." + name + "()', whose work gets lost"); boolean isFace = above.getDeclaringClass().isInterface(); StringBuilder given = new StringBuilder(); for (Object item : n.parameters()) given.append(given.isEmpty() ? "" : ", ").append(((SingleVariableDeclaration) item).getName());
    ITypeBinding wanted = m.getReturnType(), got = java.util.Objects.requireNonNullElse(given(m.getDeclaringClass(), above), above.getReturnType()); String call = (isFace ? above.getDeclaringClass().getErasure().getName() + "." : "") + "super." + name + "(" + given + ")"; if (!Code.isPrimitive(wanted, "void")) call = n.getReturnType2() + " " + StatementNames.free(all.isEmpty() ? n.getBody() : (ASTNode) all.get(0), names(wanted, n)) + " = " + (got.isAssignmentCompatible(wanted) || got.getErasure().isAssignmentCompatible(wanted.getErasure()) && !wanted.isTypeVariable() ? "" : "(" + n.getReturnType2() + ") ") + call;
    if (isFace && !isDirect(m.getDeclaringClass(), above.getDeclaringClass())) return true; int at = n.getBody().getStartPosition() + 1; String line = r.line(n.getStartPosition()); problem.fix("Insert call to super method", at, at, line + "    " + call + ";" + (all.isEmpty() ? r.text(at, Code.end(n)).startsWith("\n") || r.text(at, Code.end(n)).startsWith("\r") ? "" : line : r.text(at, Code.end(n)).startsWith("\n") || r.text(at, Code.end(n)).startsWith("\r") ? "" : line + "    ")); return true;
  }
  /** What the method above gives in the eyes of this class, which may have chosen the types. */
  private static ITypeBinding given(ITypeBinding in, IMethodBinding above) {
    List<ITypeBinding> up = new java.util.ArrayList<>(List.of(in.getInterfaces())); if (in.getSuperclass() != null) up.add(0, in.getSuperclass()); for (ITypeBinding t : up) { for (IMethodBinding m : t.getDeclaredMethods()) if (m.getMethodDeclaration().isEqualTo(above)) return m.getReturnType(); ITypeBinding found = given(t, above); if (found != null) return found; } return null;
  }
  /** One name for the result; an exception isn't just "e" here. */
  private static List<String> names(ITypeBinding t, ASTNode at) { List<String> all = List.of(t.getTypeArguments()).stream().anyMatch(ITypeBinding::isTypeVariable) ? StatementNames.pattern(t, at) : LayoutTypes.names(t); int from = all.size() > 1 && all.get(0).equals("e") ? 1 : 0; return all.subList(from, from + 1); }
  private static boolean isDirect(ITypeBinding t, ITypeBinding face) { for (ITypeBinding one : t.getInterfaces()) if (one.getErasure().isEqualTo(face.getErasure())) return true; return false; }
  private boolean isAsked(IMethodBinding above) { for (String name : asked) if (Code.hasAnnotation(above, name)) return true; return false; }
  /** clone() and finalize() always have to go up, unless nothing is done there. */
  private boolean isNeeded(IMethodBinding above) {
    if (above.getParameterTypes().length > 0 || !above.getName().equals("clone") && !(above.getName().equals("finalize") && !Code.is(above.getDeclaringClass(), "java.lang.Object"))) return false; if (!(r.unit.findDeclaringNode(above) instanceof MethodDeclaration d) || d.getBody() == null) return true;
    List<?> all = d.getBody().statements(); return !all.isEmpty() && !(all.size() == 1 && (all.get(0) instanceof ThrowStatement || all.get(0) instanceof ReturnStatement s && (Code.isNull(s.getExpression()) || s.getExpression().resolveConstantExpressionValue() != null)));
  }
  private static boolean calls(MethodDeclaration n, IMethodBinding m) { boolean[] found = { false }; n.getBody().accept(new ASTVisitor() { @Override public boolean visit(SuperMethodInvocation c) { found[0] |= c.getName().getIdentifier().equals(m.getName()) && c.arguments().size() == m.getParameterTypes().length; return true; } @Override public boolean visit(SuperMethodReference c) { found[0] |= c.getName().getIdentifier().equals(m.getName()); return true; } }); return found[0]; }
}
