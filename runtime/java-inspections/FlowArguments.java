import org.eclipse.jdt.core.dom.*;

/** Values that are made before a call, although the call often doesn't need them. */
final class FlowArguments {
  private final Report r; FlowArguments(Report report) { r = report; }

  void call(MethodInvocation n) {
    if (n.arguments().isEmpty() || n.arguments().size() > 2 || !r.on("ExplicitArgumentCanBeLambda")) return; IMethodBinding m = n.resolveMethodBinding(); if (m == null) return; String in = Code.name(m.getDeclaringClass()), name = m.getName(), then; int count = n.arguments().size();
    if (count == 1 && name.equals("orElse") && in.startsWith("java.util.Optional")) then = "orElseGet"; else if (count == 2 && in.equals("java.util.Objects") && name.equals("requireNonNullElse")) then = "requireNonNullElseGet"; else if (count == 2 && in.equals("java.util.Objects") && name.equals("requireNonNull") && Code.is(m.getParameterTypes()[1], "java.lang.String")) then = name;
    else if (count == 2 && Code.isA(m.getDeclaringClass(), "java.util.Map") && !in.equals("java.util.Properties") && name.equals("putIfAbsent") && !Code.isUsed(n) && n.getExpression() != null) then = "computeIfAbsent"; else return;
    Expression given = (Expression) n.arguments().get(count - 1), own = Code.bare(given); if (!isWork(own) || !isMovable(own) || then.equals("computeIfAbsent") && !FlowNulls.isMade(own)) return; String fix = "Use '" + then + "' method with functional argument", text = then.equals("computeIfAbsent") ? null : reference(own, count > 1 ? (Expression) n.arguments().get(0) : null);
    if (text == null) text = (then.equals("computeIfAbsent") ? key(n) : "()") + " -> " + r.text(then.equals("computeIfAbsent") ? given : own); r.add("ExplicitArgumentCanBeLambda", given, "This value is made each time, also when nobody needs it").fix(fix, n.getName(), then).fix(fix, given, text);
  }
  /** Whether making a value is more than taking it from a variable. */
  private static boolean isWork(Expression e) {
    if (e instanceof CastExpression c) return !Code.isNull(c.getExpression()); if (e.resolveConstantExpressionValue() != null || Code.calls(e, "java.util.Collections", "emptyList", "emptySet", "emptyMap")) return false; if (e instanceof SimpleName || e instanceof QualifiedName || e instanceof FieldAccess) { return isRead(e, Code.variable(e)); }
    return !(e instanceof NullLiteral || e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof SwitchExpression);
  }
  /** Whether a field has to be read anew: its value can change, or belongs to another object. */
  private static boolean isRead(Expression e, IVariableBinding v) {
    if (v == null || !v.isField()) return false; if (!Modifier.isFinal(v.getModifiers()) || v.getDeclaringClass() == null) return true; Expression in = e instanceof FieldAccess f ? Code.bare(f.getExpression()) : e instanceof QualifiedName q ? q.getQualifier() : null;
    return in != null && !(in instanceof ThisExpression) && !Modifier.isStatic(v.getModifiers()) && v.getConstantValue() == null && !(((CompilationUnit) e.getRoot()).findDeclaringNode(v) instanceof VariableDeclaration d && Code.isNull(d.getInitializer()));
  }
  /** Whether a lambda can hold an expression: its variables never change, and it throws nothing that must be caught. */
  private static boolean isMovable(Expression e) {
    boolean[] fits = { true }; e.accept(new ASTVisitor() {
      private void calls(IMethodBinding m) { if (m == null) { fits[0] = false; return; } for (ITypeBinding t : m.getExceptionTypes()) fits[0] &= Common.isUnchecked(t); }
      @Override public boolean visit(SimpleName n) { IVariableBinding v = Code.variable(n); if (v != null && !v.isField() && ((CompilationUnit) n.getRoot()).findDeclaringNode(v) instanceof ASTNode d && (d.getStartPosition() < e.getStartPosition() || d.getStartPosition() > Code.end(e))) fits[0] &= Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal(); return false; }
      @Override public boolean visit(MethodInvocation n) { calls(n.resolveMethodBinding()); return true; } @Override public boolean visit(SuperMethodInvocation n) { calls(n.resolveMethodBinding()); return true; } @Override public boolean visit(ClassInstanceCreation n) { calls(n.resolveConstructorBinding()); return true; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return fits[0];
  }
  /** A call without arguments, written as a method reference. Null when only a lambda does the same. */
  private String reference(Expression e, Expression first) {
    if (e instanceof ClassInstanceCreation c) { if (!c.arguments().isEmpty() || c.getAnonymousClassDeclaration() != null || c.getExpression() != null) return null; String type = r.text(c.getType()); return (type.endsWith("<>") ? type.substring(0, type.length() - 2) : type) + "::new"; }
    if (e instanceof SuperMethodInvocation s) return s.arguments().isEmpty() && s.getQualifier() == null && s.typeArguments().isEmpty() ? "super::" + s.getName() : null; if (!(e instanceof MethodInvocation m) || !m.arguments().isEmpty() || !m.typeArguments().isEmpty()) return null;
    IMethodBinding b = m.resolveMethodBinding(); Expression on = m.getExpression(); if (on == null && Modifier.isStatic(b.getModifiers())) return b.getDeclaringClass().getErasure().getName() + "::" + m.getName();
    if (on == null) { ASTNode in = Code.around(m, AnonymousClassDeclaration.class) instanceof ASTNode a && a.getStartPosition() > Code.around(m, AbstractTypeDeclaration.class).getStartPosition() ? a : Code.around(m, AbstractTypeDeclaration.class); ITypeBinding t = in instanceof AnonymousClassDeclaration a ? a.resolveBinding() : ((AbstractTypeDeclaration) in).resolveBinding(); return t != null && t.getErasure().isSubTypeCompatible(b.getDeclaringClass().getErasure()) ? "this::" + m.getName() : null; }
    if (Modifier.isStatic(b.getModifiers())) return on instanceof Name && on.resolveTypeBinding() != null && Code.variable(on) == null ? r.text(on) + "::" + m.getName() : null; if (on instanceof ThisExpression || on instanceof StringLiteral) return r.text(on) + "::" + m.getName(); IVariableBinding v = on instanceof SimpleName ? Code.variable(on) : null; return v != null && !v.isField() && !(first != null && Code.same(Code.bare(first), on)) && !m.getName().getIdentifier().equals("getClass") ? on + "::" + m.getName() : null;
  }
  /** A name for the parameter that is the key, which nothing in the method has. */
  private static String key(MethodInvocation n) { java.util.Set<String> taken = new java.util.HashSet<>(); Code.around(n, BodyDeclaration.class).accept(new ASTVisitor() { @Override public boolean visit(SimpleName one) { taken.add(one.getIdentifier()); return false; } }); if (!taken.contains("k")) return "k"; int i = 1; while (taken.contains("k" + i)) i++; return "k" + i; }
}
