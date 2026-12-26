import org.eclipse.jdt.core.dom.*;

/** Values that become objects, and objects that become values, without a word of it in the code. */
final class LanguageBoxes extends ASTVisitor {
  private static final String BOXED = "AutoBoxing", UNBOXED = "AutoUnboxing"; private final Report r;
  LanguageBoxes(Report report) { r = report; }

  @Override public void preVisit(ASTNode n) {
    if (!(n instanceof Expression e) || n instanceof ParenthesizedExpression || n instanceof Annotation || n instanceof SimpleName s && isPart(s)) return; if (n instanceof MethodReference m) { refer(m); return; }
    // The compiler says nothing about "j++" when "j" is an object, nor about "(int) o" when "o" is any object.
    Expression counted = n instanceof PostfixExpression p ? p.getOperand() : n instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) ? p.getOperand() : null; if (counted != null && Code.isBox(counted.resolveTypeBinding())) r.add(BOXED, counted, "The new value becomes '" + counted.resolveTypeBinding().getName() + "' here, and the code does not show it");
    Expression whole = (Expression) Code.outmost(e); if (r.on(BOXED) && (e.resolveBoxing() || whole.resolveBoxing()) && !(whole.getParent() instanceof InfixExpression)) boxed(e, whole); if (r.on(UNBOXED) && counted == null && (e.resolveUnboxing() || whole.resolveUnboxing() || isChosen(whole) || Code.isBox(own(whole, e)) && !Code.isBox(e.resolveTypeBinding()))) unboxed(e, whole);
  }
  /** Whether a type is such a class itself, and no variable or "?" for one. */
  private static boolean isBox(ITypeBinding t) { return Code.isBox(t) && !t.isTypeVariable() && !t.isCapture() && !t.isWildcardType(); }
  /** What a "switch" looks at: the compiler says nothing when it has a pattern. */
  private static boolean isChosen(Expression whole) { return whole.getLocationInParent() == SwitchStatement.EXPRESSION_PROPERTY || whole.getLocationInParent() == SwitchExpression.EXPRESSION_PROPERTY; }
  /** The class of the object that "(int) o" needs. */
  private ITypeBinding own(Expression whole, Expression e) { ITypeBinding t = whole.getParent() instanceof CastExpression c ? c.resolveTypeBinding() : null, of = e.resolveTypeBinding(); return t == null || !t.isPrimitive() || of == null || of.isPrimitive() || Code.isBox(of) || of.isNullType() || e instanceof MethodInvocation m && m.resolveMethodBinding() != null && Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.lang.invoke.VarHandle", "java.lang.invoke.MethodHandle") ? null : r.unit.getAST().resolveWellKnownType("java.lang." + Code.boxed(t)); }
  private static boolean isPart(SimpleName n) { ASTNode up = n.getParent(); return up instanceof QualifiedName || up instanceof MethodInvocation m && m.getName() == n || up instanceof FieldAccess f && f.getName() == n || up instanceof SuperMethodInvocation s && s.getName() == n || up instanceof SuperFieldAccess a && a.getName() == n; }
  /** What a value becomes where it stands. */
  private static ITypeBinding target(ASTNode at) {
    while (at.getParent() instanceof ParenthesizedExpression) at = at.getParent(); ASTNode up = at.getParent();
    if (up instanceof ConditionalExpression c && at != c.getExpression()) { ITypeBinding own = c.resolveTypeBinding(); return own != null && own.isPrimitive() ? own : target(c); } if (up instanceof CastExpression c) return c.resolveTypeBinding();
    if (up instanceof MethodInvocation m) return parameter(m.resolveMethodBinding(), m.arguments().indexOf(at)); if (up instanceof ClassInstanceCreation m) return parameter(m.resolveConstructorBinding(), m.arguments().indexOf(at)); if (up instanceof SuperMethodInvocation m) return parameter(m.resolveMethodBinding(), m.arguments().indexOf(at));
    if (up instanceof ConstructorInvocation m) return parameter(m.resolveConstructorBinding(), m.arguments().indexOf(at)); if (up instanceof SuperConstructorInvocation m) return parameter(m.resolveConstructorBinding(), m.arguments().indexOf(at)); if (up instanceof EnumConstantDeclaration m) return parameter(m.resolveConstructorBinding(), m.arguments().indexOf(at));
    if (up instanceof Assignment a) return a.getOperator() == Assignment.Operator.ASSIGN ? a.getLeftHandSide().resolveTypeBinding() : plain(a.getLeftHandSide()); if (up instanceof VariableDeclaration v) return Code.declaredType(v); if (up instanceof ArrayInitializer a) return a.resolveTypeBinding() == null ? null : a.resolveTypeBinding().getComponentType();
    if (up instanceof InfixExpression x) return promoted(x); if (up instanceof LambdaExpression l) return Code.single(l.resolveTypeBinding()) == null ? null : Code.single(l.resolveTypeBinding()).getReturnType();
    if (up instanceof ReturnStatement) { for (ASTNode in = up; in != null; in = in.getParent()) { if (in instanceof LambdaExpression l) return Code.single(l.resolveTypeBinding()) == null ? null : Code.single(l.resolveTypeBinding()).getReturnType(); if (in instanceof MethodDeclaration m) return m.resolveBinding() == null ? null : m.resolveBinding().getReturnType(); } }
    return null;
  }
  /** The type two numbers are counted in: the wider one, at least "int". */
  private static ITypeBinding promoted(InfixExpression x) {
    if (x.getOperator().toString().contains("<<") || x.getOperator().toString().contains(">>")) return null; java.util.List<Expression> all = new java.util.ArrayList<>(java.util.List.of(x.getLeftOperand(), x.getRightOperand())); for (Object more : x.extendedOperands()) all.add((Expression) more);
    ITypeBinding widest = x.getAST().resolveWellKnownType("int"); java.util.List<String> order = java.util.List.of("int", "long", "float", "double"); for (Expression one : all) { ITypeBinding t = one.resolveTypeBinding(); if (t == null || t.getName().equalsIgnoreCase("boolean")) return null; String name = t.isPrimitive() ? t.getName() : t.getName().toLowerCase(java.util.Locale.ROOT); if (order.indexOf(name) > order.indexOf(widest.getName())) widest = x.getAST().resolveWellKnownType(name); } return widest;
  }
  private static ITypeBinding parameter(IMethodBinding m, int at) { if (m == null || at < 0) return null; ITypeBinding[] all = m.getParameterTypes(); ITypeBinding last = all.length == 0 ? null : all[all.length - 1]; return m.isVarargs() && at >= all.length - 1 ? last.getComponentType() : at < all.length ? all[at] : null; }

  private void boxed(Expression e, Expression whole) {
    ITypeBinding t = e.resolveTypeBinding(); if (t == null || !t.isPrimitive() || r.on("AutoBoxing.ignoreAddedToCollection") && whole.getParent() instanceof MethodInvocation m && m.getExpression() != null && (m.getName().getIdentifier().equals("add") && Code.isA(m.getExpression().resolveTypeBinding(), "java.util.Collection") || m.getName().getIdentifier().equals("put") && Code.isA(m.getExpression().resolveTypeBinding(), "java.util.Map"))) return; Boolean truth = Code.truth(e);
    CastExpression cast = whole.getParent() instanceof CastExpression c ? c : null; ITypeBinding wanted = target(e); String box = Code.boxed(t); Report.Problem p = r.add(BOXED, whole, "'" + t.getName() + "' becomes '" + box + "' here, and the code does not show it");
    // "Byte b = 1" takes a number that "Integer.valueOf(1)" would no longer be.
    if (wanted == null || !Code.isBox(wanted) || wanted.getName().equals(box)) p.fix("Make boxing explicit", cast != null ? cast : whole, truth != null ? truth ? "Boolean.TRUE" : "Boolean.FALSE" : box + ".valueOf(" + r.text(e) + ")");
  }

  private static String plain(String box) { return switch (box) { case "Integer" -> "int"; case "Character" -> "char"; default -> box.toLowerCase(java.util.Locale.ROOT); }; }
  /** The type of the number, letter or truth value itself, also when an object holds it. */
  private static ITypeBinding plain(Expression e) { ITypeBinding t = e.resolveTypeBinding(); return Code.isBox(t) ? e.getAST().resolveWellKnownType(plain(t.getName())) : t; }
  /** Whether "x += e" cuts the value down to a smaller type, as a Long for an int: that counts as a cast. */
  private static boolean isNarrowed(Expression whole) {
    if (!(whole.getParent() instanceof Assignment a) || a.getRightHandSide() != whole || a.getOperator() == Assignment.Operator.ASSIGN) return false; ITypeBinding to = plain(a.getLeftHandSide()), from = plain(whole);
    return to != null && from != null && !from.isAssignmentCompatible(to);
  }
  private void unboxed(Expression e, Expression whole) {
    ITypeBinding t = e.resolveTypeBinding(), given = own(whole, e); if (given != null) t = given; if (!isBox(t) || isNarrowed(whole)) return; String name = t.getName(), own = plain(name); ITypeBinding wanted = target(e); if (wanted != null && Code.isNumber(wanted) && !name.equals("Character")) own = wanted.getName();
    ASTNode outer = Code.outmost(e), up = outer.getParent(); Report.Problem p = r.add(UNBOXED, e, "'" + name + "' becomes '" + own + "' here, and the code does not show it"); String title = "Make unboxing explicit", value = given != null ? "((" + name + ") " + r.text(whole) + ")." + own + "Value()" : value(e, own); boolean simple = outer == e && Code.isEffectFree(e); if (value == null) return;
    if (up instanceof Assignment a && a.getLeftHandSide() == outer && a.getOperator() != Assignment.Operator.ASSIGN) { if (simple) p.fix(title, a, r.text(e) + " = " + value + " " + a.getOperator().toString().replace("=", "") + " " + side(a.getRightHandSide())); return; }
    Expression count = up instanceof PostfixExpression x ? x : up instanceof PrefixExpression x && (x.getOperator() == PrefixExpression.Operator.INCREMENT || x.getOperator() == PrefixExpression.Operator.DECREMENT) ? x : null;
    if (count != null) { String sign = count instanceof PostfixExpression x ? x.getOperator().toString() : ((PrefixExpression) count).getOperator().toString(); ASTNode in = count.getParent(); if (simple && (in instanceof ExpressionStatement || in instanceof ForStatement || count instanceof PrefixExpression && (in instanceof Assignment || in instanceof VariableDeclarationFragment))) p.fix(title, count, r.text(e) + " = " + value + " " + sign.charAt(0) + " 1"); return; }
    if (up instanceof CastExpression c && c.resolveTypeBinding() != null && c.resolveTypeBinding().getName().equals(own)) p.fix(title, c, value); else p.fix(title, e, value);
  }
  private String side(Expression e) { return e instanceof InfixExpression || e instanceof ConditionalExpression || e instanceof Assignment || e instanceof LambdaExpression ? "(" + r.text(e) + ")" : r.text(e); }
  /** "x.intValue()", or the value itself where the code only just made an object of it. */
  private String value(Expression e, String own) {
    if (e instanceof MethodInvocation m && m.getName().getIdentifier().equals("valueOf") && m.arguments().size() == 1 && m.getExpression() != null && Code.boxed(((Expression) m.arguments().get(0)).resolveTypeBinding() instanceof ITypeBinding t && t.isPrimitive() ? t : e.resolveTypeBinding()) instanceof String box && box.equals(e.resolveTypeBinding().getName())) return r.text((ASTNode) m.arguments().get(0));
    if (e instanceof QualifiedName q && Code.is(e.resolveTypeBinding(), "java.lang.Boolean") && Code.is(q.getQualifier().resolveTypeBinding(), "java.lang.Boolean") && (q.getName().getIdentifier().equals("TRUE") || q.getName().getIdentifier().equals("FALSE"))) return q.getName().getIdentifier().toLowerCase(java.util.Locale.ROOT);
    // The method finds its type by where its result goes, which ".intValue()" would take away.
    if (e instanceof MethodInvocation m && m.typeArguments().isEmpty() && m.resolveMethodBinding() instanceof IMethodBinding b && b.getMethodDeclaration().getReturnType().isTypeVariable() && b.getMethodDeclaration().getReturnType().getDeclaringMethod() != null) {
      String all = ""; for (ITypeBinding one : b.getTypeArguments()) { if (!Code.isBox(one) && !Code.is(one, "java.lang.String", "java.lang.Object")) return null; all += (all.isEmpty() ? "" : ", ") + one.getName(); }
      if (all.isEmpty()) return null; return (m.getExpression() != null ? r.text(m.getExpression()) : Modifier.isStatic(b.getModifiers()) ? b.getDeclaringClass().getErasure().getName() : "this") + ".<" + all + ">" + r.text(m.getName().getStartPosition(), Code.end(m)) + "." + own + "Value()";
    }
    boolean loose = e instanceof CastExpression || e instanceof ConditionalExpression || e instanceof Assignment || e instanceof SwitchExpression || e instanceof InfixExpression; String text = r.text(e); return (loose && !(e.getParent() instanceof ParenthesizedExpression) ? "(" + text + ")" : text) + "." + own + "Value()";
  }

  /** A method that is only named gives a value where its function gives an object, or the other way round. */
  private void refer(MethodReference n) {
    IMethodBinding m = n.resolveMethodBinding(), function = Code.single(n.resolveTypeBinding()); if (m == null || function == null || m.isConstructor() || !(n instanceof ExpressionMethodReference || n instanceof TypeMethodReference || n instanceof SuperMethodReference)) return;
    SimpleName name = n instanceof ExpressionMethodReference e ? e.getName() : n instanceof TypeMethodReference t ? t.getName() : ((SuperMethodReference) n).getName(); ITypeBinding given = m.getMethodDeclaration().getReturnType(), wanted = function.getReturnType();
    if (given.isPrimitive() && !given.getName().equals("void") && !wanted.isPrimitive()) r.add(BOXED, name, "What '" + m.getName() + "()' gives becomes '" + Code.boxed(given) + "' here, and the code does not show it");
    if (isBox(given) && wanted.isPrimitive() && !wanted.getName().equals("void")) r.add(UNBOXED, name, "What '" + m.getName() + "()' gives becomes '" + wanted.getName() + "' here, and the code does not show it");
  }
}
