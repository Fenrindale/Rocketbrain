import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Tests for a missing value that Optional can do, and Optional's own test in front of its value. */
final class LayoutOptionals {
  private final Report r; private final LayoutHelp h;
  LayoutOptionals(LayoutHelp help) { h = help; r = h.r; }
  private static final String CHAIN = "Replace with Optional.ofNullable() chain", STYLE = "Replace Optional presence condition with functional style expression";

  /** x == null ? other : code of x. */
  void nullable(ConditionalExpression n) {
    if (!r.on("ConditionalCanBeOptional") || !(Code.bare(n.getExpression()) instanceof InfixExpression e) || e.hasExtendedOperands() || e.getOperator() != InfixExpression.Operator.EQUALS && e.getOperator() != InfixExpression.Operator.NOT_EQUALS) return;
    Expression x = Code.isNull(e.getRightOperand()) ? Code.bare(e.getLeftOperand()) : Code.isNull(e.getLeftOperand()) ? Code.bare(e.getRightOperand()) : null; if (!(x instanceof SimpleName) && !(x instanceof FieldAccess f && f.getExpression() instanceof ThisExpression) || Code.variable(x) == null) return;
    boolean isNull = e.getOperator() == InfixExpression.Operator.EQUALS; Expression some = isNull ? n.getElseExpression() : n.getThenExpression(), none = isNull ? n.getThenExpression() : n.getElseExpression(); ITypeBinding type = Code.type(x), own = type(none), made = type(some); IVariableBinding v = Code.variable(x); if (type == null || type.isPrimitive() || type.isNullType() || own == null || made == null || Code.isPrimitive(made, "void")) return;
    List<Expression> values = new ArrayList<>(); for (SimpleName u : Code.uses(some, v)) values.add(Code.reference(u)); if (values.isEmpty()) return; boolean isWritten = Code.uses(some, v).stream().anyMatch(Code::isWritten), isSame = Code.bare(some) == values.get(0);
    if (!isAbove(none, some) || !isSame && (LayoutPure.isThrowing(some) || LayoutPure.isHeld(some, v)) || !isPlain(none) && !isEmpty(none) && (LayoutPure.isThrowing(none) || LayoutPure.isHeld(none))) return;
    // Two fields read one after the other may differ when another thread sets them.
    boolean isSafe = isSame && !(v.isField() && Modifier.isVolatile(v.getModifiers())) || own.isNullType() || !isSame && LayoutPure.isSomething(some, values); String name = isSafe ? CHAIN : CHAIN + " (may change semantics)";
    Report.Problem p = r.add("ConditionalCanBeOptional", n.getExpression(), "Optional can take care of the case that '" + r.text(x) + "' is null"); if (!isSafe) p.offered(); if (isWritten) return;
    String code = !isSame && Code.isPrimitive(made, "boolean") && Boolean.FALSE.equals(Code.truth(none)) ? ".filter(" + LayoutCode.function(r, some, values, type) + ").isPresent()" : chain(x, some, none, values, n); if (code == null) return;
    h.before(p, name, LayoutHelp.anchor(n), h.lost(n.getStartPosition(), Code.end(n), some.getStartPosition(), Code.end(some), none.getStartPosition(), Code.end(none))); p.fix(name, n, "~java.util.Optional.ofNullable(" + r.text(x) + ")" + code);
  }
  /** What stands behind ofNullable(x) for "x != null ? some : none". */
  private String chain(Expression x, Expression some, Expression none, List<Expression> values, Expression at) {
    ITypeBinding type = Code.type(x), own = type(none), made = boxed(type(some), at), other = own.isNullType() ? made : boxed(own, at); boolean isSame = Code.bare(some) == values.get(0);
    // An Optional made of the value is the one that ofNullable() gives, or what map() makes of it.
    Expression inner = Code.bare(some) instanceof MethodInvocation m && Code.calls(m, "java.util.Optional", "of", "ofNullable") && m.arguments().size() == 1 ? (Expression) m.arguments().get(0) : null; boolean isAll = inner != null && values.size() == 1 && Code.bare(inner) == values.get(0);
    if (inner != null && !own.isNullType() && (isAll || isEmpty(none))) return (isAll ? "" : ".map(" + LayoutCode.function(r, inner, values, type) + ")") + (isEmpty(none) ? "" : ".or(" + LayoutCode.supplier(r, none) + ")");
    if (isEmpty(none)) return ".flatMap(" + LayoutCode.function(r, some, values, type) + ")"; ITypeBinding wanted = Code.wanted(at); if (isSame && made.isEqualTo(other) && wanted != null && !boxed(wanted, at).isEqualTo(made)) { String name = LayoutCode.parameter(some, type); return ".map(" + name + " -> " + name + ")" + otherwise(none); } if (made.isEqualTo(other)) return (isSame ? "" : "." + explicit(some, at) + "map(" + LayoutCode.function(r, some, values, type) + ")") + otherwise(none); String name = LayoutCode.parameter(some, type);
    ITypeBinding small = Code.type(at); if (small != null && small.isPrimitive() && small.isEqualTo(plain(made, at)) && small.getName().matches("byte|short|char") && none.resolveConstantExpressionValue() != null) return (isSame ? "" : ".map(" + LayoutCode.function(r, some, values, type) + ")") + ".orElse((" + small.getName() + ") " + (Intentions.rank(Code.bare(none)) < 14 ? "(" + r.text(Code.bare(none)) + ")" : r.text(Code.bare(none))) + ")";
    if (Code.isNumber(plain(made, at)) && Code.isNumber(plain(other, at))) { String end = isSame ? null : same(none, plain(made, at)); if (end != null) return ".map(" + LayoutCode.function(r, some, values, type) + ")" + end; String code = LayoutCode.with(r, Code.bare(some), values, name); return ".map(" + name + " -> (" + plain(other, at).getName() + ") " + (Intentions.rank(some) < 14 ? "(" + code + ")" : code) + ")" + otherwise(none); }
    return "." + (LayoutTypes.isNamed(other) ? "<" + LayoutTypes.text(other, at) + ">" : "") + "map(" + (isSame ? name + " -> " + name : LayoutCode.function(r, some, values, type)) + ")" + otherwise(none);
  }
  /** The primitive type of a box; any other type stays. */
  private static ITypeBinding plain(ITypeBinding t, ASTNode at) { return !Code.isBox(t) ? t : at.getAST().resolveWellKnownType(switch (t.getName()) { case "Integer" -> "int"; case "Character" -> "char"; default -> t.getName().toLowerCase(java.util.Locale.ROOT); }); }
  /** Whether a variable for "none" could hold "some" too, each with the type it has when nothing around it says more. */
  private static boolean isAbove(Expression none, Expression some) {
    ITypeBinding a = type(none), b = type(some); if (Code.bare(none) instanceof LambdaExpression || Code.bare(none) instanceof MethodReference) return false; if (a.isNullType() || isEmpty(none) && Code.is(b, "java.util.Optional")) return true; if (!a.isParameterizedType()) return b.isAssignmentCompatible(a); List<ITypeBinding> own = alone(none); if (own == null) return false; ITypeBinding same = above(b, a.getErasure()); if (same == null) return false; List<ITypeBinding> other = same == b ? alone(some) : List.of(same.getTypeArguments());
    if (other == null || other.size() != own.size()) return false; for (int i = 0; i < own.size(); i++) if (own.get(i).isWildcardType() || own.get(i).isCapture() || !own.get(i).isEqualTo(other.get(i))) return false; return true;
  }
  /** The type of a value; two branches with the same type have it, whatever the place wants. */
  private static ITypeBinding type(Expression whole) { if (Code.bare(whole) instanceof ConditionalExpression c) { ITypeBinding a = type(c.getThenExpression()), b = type(c.getElseExpression()); if (a != null && b != null && a.isEqualTo(b)) return a; } return Code.type(whole); }
  private static ITypeBinding above(ITypeBinding t, ITypeBinding wanted) { if (t == null) return null; if (t.getErasure().isEqualTo(wanted)) return t; ITypeBinding up = above(t.getSuperclass(), wanted); for (ITypeBinding x : t.getInterfaces()) if (up == null) up = above(x, wanted); return up; }
  /** The type arguments that a value has by itself; null where only the place could say them. */
  private static List<ITypeBinding> alone(Expression whole) {
    Expression e = Code.bare(whole); if (e instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType t && t.typeArguments().isEmpty()) return null; List<ITypeBinding> all = new ArrayList<>(List.of(Code.type(e).getTypeArguments())); if (!(e instanceof MethodInvocation m) || !m.typeArguments().isEmpty() || m.resolveMethodBinding() == null) return all;
    IMethodBinding b = m.resolveMethodBinding().getMethodDeclaration(); ITypeBinding[] given = b.getReturnType().getTypeArguments(); for (int i = 0; i < given.length && i < all.size(); i++) { if (!given[i].isTypeVariable() || given[i].getDeclaringMethod() == null) continue; ITypeBinding found = null; boolean isKnown = false;
      for (int k = 0; k < m.arguments().size() && b.getParameterTypes().length > 0; k++) { ITypeBinding p = b.getParameterTypes()[Math.min(k, b.getParameterTypes().length - 1)]; if (p.isArray() && b.isVarargs()) p = p.getComponentType(); isKnown |= mentions(p, given[i]); if (!p.isEqualTo(given[i])) continue; ITypeBinding own = Code.type((Expression) m.arguments().get(k)); if (own == null || own.isNullType()) continue; own = boxed(own, e); found = found == null || found.isEqualTo(own) ? own : all.get(i); }
      if (!isKnown) return null; if (found != null) all.set(i, found); } return all;
  }
  private static boolean mentions(ITypeBinding t, ITypeBinding variable) { if (t.isEqualTo(variable)) return true; if (t.isWildcardType() && t.getBound() != null) return mentions(t.getBound(), variable); if (t.isArray()) return mentions(t.getComponentType(), variable); for (ITypeBinding x : t.getTypeArguments()) if (mentions(x, variable)) return true; return false; }
  private static ITypeBinding boxed(ITypeBinding t, ASTNode at) { ITypeBinding own = t.isPrimitive() && !Code.isPrimitive(t, "void") ? at.getAST().resolveWellKnownType("java.lang." + Code.boxed(t)) : null; return own == null ? t : own; }
  private static boolean fits(Expression e, ITypeBinding type) { ITypeBinding t = Code.type(e); return t != null && (t.isNullType() || boxed(t, e).isAssignmentCompatible(type.isWildcardType() || type.isCapture() ? type.getErasure() : type)); }
  /** A value that costs nothing: it can stand there even if nobody needs it. */
  private static boolean isPlain(Expression whole) { Expression e = Code.bare(whole); IVariableBinding v = Code.variable(e); return e instanceof NullLiteral || e instanceof ThisExpression || e instanceof TypeLiteral || e.resolveConstantExpressionValue() != null || v != null && (!v.isField() ? e instanceof Name : Modifier.isFinal(v.getModifiers()) && (Modifier.isStatic(v.getModifiers()) || e instanceof SimpleName || e instanceof FieldAccess a && a.getExpression() instanceof ThisExpression)); }
  /** The end of a chain for the case without a value. */
  private String otherwise(Expression none) { return isPlain(none) ? ".orElse(" + r.text(Code.bare(none)) + ")" : ".orElseGet(" + LayoutCode.supplier(r, none) + ")"; }
  /** The same where a number has to become one of another type first. */
  private String same(Expression none, ITypeBinding type) {
    ITypeBinding own = Code.type(none), plain = type.isPrimitive() ? type : null; if (plain == null || own == null || !own.isPrimitive() || own.isEqualTo(plain) || !Code.isNumber(own)) return otherwise(none); Object value = none.resolveConstantExpressionValue(); if (!(value instanceof Number number)) return null;
    return switch (type.getName()) { case "int" -> number.longValue() == number.intValue() && Code.isWhole(own) ? ".orElse(" + number.intValue() + ")" : null; case "long" -> Code.isWhole(own) ? ".orElse(" + number.longValue() + "L)" : null; case "double" -> ".orElse(" + number.doubleValue() + ")"; default -> null; };
  }
  /** A function for a method that can't know the type a lambda gives. */
  private static String explicit(Expression some, Expression whole) { ITypeBinding t = Code.type(some); return t != null && (Code.bare(some) instanceof LambdaExpression || Code.bare(some) instanceof MethodReference || t.isParameterizedType() && !isOwn(some, t)) && LayoutTypes.isNamed(t) ? "<" + LayoutTypes.text(t, whole) + ">" : ""; }

  /** Whether a value has its type arguments without help from the place where it stands. */
  private static boolean isOwn(Expression e, ITypeBinding t) { List<ITypeBinding> own = alone(e); ITypeBinding[] given = t.getTypeArguments(); if (own == null) return Code.bare(e) instanceof ClassInstanceCreation; for (int i = 0; i < given.length; i++) if (!given[i].isEqualTo(own.get(i))) return false; return true; }

  // Optional.isPresent() in front of Optional.get().
  /** The Optional of a test, and whether the test asks for a value or for none; "isOpen" when only what the value's type extends is known. */
  private record Test(Expression optional, boolean isPresent, ITypeBinding type, boolean isOpen) {}
  private static Test test(Expression whole) {
    Expression e = Code.bare(whole); boolean not = false; if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { not = true; e = Code.bare(p.getOperand()); }
    if (!(e instanceof MethodInvocation m) || !Code.calls(m, "java.util.Optional", "isPresent", "isEmpty") || m.getExpression() == null || Code.variable(m.getExpression()) == null || !isReference(Code.bare(m.getExpression()))) return null; ITypeBinding t = Code.type(m.getExpression()); if (t == null || t.getTypeArguments().length != 1) return null;
    ITypeBinding own = t.getTypeArguments()[0]; if (own.isCapture() && own.getWildcard() != null) own = own.getWildcard(); boolean isOpen = own.isWildcardType() && (own.getBound() == null || own.isUpperbound()); if (own.isWildcardType()) own = own.getBound() != null && own.isUpperbound() ? own.getBound() : own.getErasure(); return new Test(Code.bare(m.getExpression()), m.getName().getIdentifier().equals("isPresent") != not, own, isOpen);
  }
  private static boolean isReference(Expression e) { return e instanceof Name || e instanceof FieldAccess f && (f.getExpression() instanceof ThisExpression || isReference(Code.bare(f.getExpression()))); }
  /** The places where code takes the value of the Optional; null where it uses the Optional in another way. */
  private static List<Expression> values(ASTNode code, Test t) {
    List<Expression> all = new ArrayList<>(); IVariableBinding v = Code.variable(t.optional); for (SimpleName n : Code.uses(code, v)) { Expression at = Code.reference(n); if (!Code.same(at, t.optional)) continue; ASTNode up = Code.above(at); if (!(up instanceof MethodInvocation m) || !Code.calls(m, "java.util.Optional", "get", "orElseThrow") || !m.arguments().isEmpty() || m.getExpression() != at) return null; all.add(m); } return all;
  }

  void present(ConditionalExpression n) {
    if (!r.on("OptionalIsPresent")) return; Test t = test(n.getExpression()); if (t == null) return; Expression some = t.isPresent ? n.getThenExpression() : n.getElseExpression(), none = t.isPresent ? n.getElseExpression() : n.getThenExpression(); boolean[] quiet = { false }; String code = chain(t, some, none, n, quiet); if (code == null) return;
    Report.Problem p = report(n.getExpression(), quiet[0]); h.before(p, STYLE, LayoutHelp.anchor(n), h.lost(n.getStartPosition(), Code.end(n), some.getStartPosition(), Code.end(some), none.getStartPosition(), Code.end(none))); p.fix(STYLE, n, code);
  }
  private Report.Problem report(Expression test, boolean quiet) { Report.Problem p = r.add("OptionalIsPresent", Code.bare(test), "A method of Optional can do what follows this test"); return quiet ? p.offered() : p; }
  /** What stands for "present ? some : none"; quiet where it may give something else or where nobody needs the value. */
  private String chain(Test t, Expression some, Expression none, ASTNode whole, boolean[] quiet) {
    if (some == null || none == null || Code.type(some) == null || Code.type(none) == null) return null; List<Expression> values = values(some, t); if (values == null) return null; String from = r.text(t.optional); Boolean a = Code.truth(some), b = Code.truth(none);
    if (a != null && b != null && !a.equals(b)) { quiet[0] = true; return (a ? "" : "!") + from + ".isPresent()"; } boolean isSame = values.size() == 1 && Code.bare(some) == values.get(0); if (!isPlain(none) && !isEmpty(none) && (LayoutPure.isThrowing(none) || LayoutPure.isHeld(none))) return null;
    if (isSame) return fits(none, t.type) && (!t.isOpen || Code.type(none).isNullType()) ? from + otherwise(none) : null; if (LayoutPure.isThrowing(some) || LayoutPure.isHeld(some, Code.variable(t.optional))) return null; quiet[0] = values.isEmpty();
    if (Code.is(Code.type(some), "java.util.Optional")) {
      Expression inner = Code.bare(some) instanceof MethodInvocation m && Code.calls(m, "java.util.Optional", "of", "ofNullable") && m.arguments().size() == 1 ? (Expression) m.arguments().get(0) : null; boolean isAll = inner != null && values.size() == 1 && Code.bare(inner) == values.get(0);
      if (isAll) return from + (isEmpty(none) ? "" : ".or(" + LayoutCode.supplier(r, none) + ")"); if (!isEmpty(none)) return null; if (inner != null) return from + ".map(" + LayoutCode.function(r, inner, values, t.type) + ")"; quiet[0] |= !LayoutPure.isSomething(some, values); return from + ".flatMap(" + LayoutCode.function(r, some, values, t.type) + ")";
    }
    if (!Code.type(none).isNullType() && !fits(none, boxed(Code.type(some), whole))) return null; quiet[0] |= !Code.type(none).isNullType() && !LayoutPure.isSomething(some, values); return from + "." + explicit(some, some) + "map(" + LayoutCode.function(r, some, values, t.type) + ")" + otherwise(none);
  }
  private static boolean isEmpty(Expression e) { return Code.bare(e) instanceof MethodInvocation m && Code.calls(m, "java.util.Optional", "empty"); }

  void present(IfStatement n) {
    if (!r.on("OptionalIsPresent")) return; Test t = test(n.getExpression()); if (t == null) return; Statement yes = n.getThenStatement(), no = n.getElseStatement(), next = null; if (no == null && LayoutConditions.one(yes) instanceof ReturnStatement) no = next = Code.after(n);
    if (no == null) { if (t.isPresent) consumed(n, t, yes); return; } Statement some = LayoutConditions.one(t.isPresent ? yes : no), none = LayoutConditions.one(t.isPresent ? no : yes); boolean[] quiet = { false }; Expression a, b; String before;
    if (some instanceof ReturnStatement x && none instanceof ReturnStatement y) { a = x.getExpression(); b = y.getExpression(); before = "return "; }
    else if (some != null && none != null && Code.expression(some) instanceof Assignment x && Code.expression(none) instanceof Assignment y && x.getOperator() == Assignment.Operator.ASSIGN && y.getOperator() == Assignment.Operator.ASSIGN && LayoutHelp.same(x.getLeftHandSide(), y.getLeftHandSide()) && Code.isEffectFree(x.getLeftHandSide())) { a = x.getRightHandSide(); b = y.getRightHandSide(); before = r.text(x.getLeftHandSide()) + " = "; }
    else return; String code = chain(t, a, b, n, quiet); if (code == null) return; int end = Code.end(next != null ? next : n);
    Report.Problem p = report(n.getExpression(), quiet[0]); h.before(p, STYLE, n, h.lost(n.getStartPosition(), end, a.getStartPosition(), Code.end(a), b.getStartPosition(), Code.end(b))); p.fix(STYLE, n.getStartPosition(), end, before + code + ";");
  }
  /** Statements that only run with a value. */
  private void consumed(IfStatement n, Test t, Statement body) {
    List<Expression> values = values(body, t); if (values == null || leaves(body) || LayoutPure.isThrowing(body) || LayoutPure.isHeld(body, Code.variable(t.optional))) return; List<Statement> all = Code.list(body); Expression only = all.size() == 1 ? Code.expression(all.get(0)) : null; List<Expression> own = values; String from = r.text(t.optional), code;
    if (all.size() == 2 && values.size() == 1 && Code.expression(all.get(1)) != null && all.get(0) instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && Code.bare(((VariableDeclaration) d.fragments().get(0)).getInitializer()) == values.get(0) && ((VariableDeclaration) d.fragments().get(0)).resolveBinding() != null) {
      List<SimpleName> uses = Code.uses(all.get(1), ((VariableDeclaration) d.fragments().get(0)).resolveBinding()); if (!uses.isEmpty() && uses.stream().noneMatch(Code::isWritten)) { only = Code.expression(all.get(1)); own = List.copyOf(uses); }
    }
    // A value that nobody takes is no statement of a lambda.
    List<Expression> dropped = values.stream().filter(x -> x.getParent() instanceof ExpressionStatement).toList(); if (!dropped.isEmpty() && all.size() == 1 || dropped.stream().anyMatch(x -> Code.calls((MethodInvocation) x, "java.util.Optional", "orElseThrow"))) return;
    Report.Problem p = report(n.getExpression(), only == null || own.isEmpty()); if (!dropped.isEmpty()) return;
    if (only != null) { code = LayoutCode.function(r, only, own, t.type); h.before(p, STYLE, n, h.lost(n.getStartPosition(), Code.end(n), only.getStartPosition(), Code.end(only))); }
    else { String name = LayoutCode.parameter(body, t.type), in = h.indent(n), text = LayoutCode.with(r, body, values, name); code = name + " -> " + (body instanceof Block ? text : h.block(Intentions.moved(text, h.indent(body), in + h.step()), in)); h.before(p, STYLE, n, h.lost(n.getStartPosition(), Code.end(n), body.getStartPosition(), Code.end(body))); }
    p.fix(STYLE, n, from + ".ifPresent(" + code + ");");
  }
  /** Whether code jumps to a place outside of it. */
  private static boolean leaves(Statement body) {
    boolean[] found = { false }; body.accept(new ASTVisitor() {
      @Override public boolean visit(ReturnStatement n) { found[0] = true; return false; } @Override public boolean visit(BreakStatement n) { found[0] |= !isInside(n, n.getLabel(), true); return false; } @Override public boolean visit(ContinueStatement n) { found[0] |= !isInside(n, n.getLabel(), false); return false; } @Override public boolean visit(YieldStatement n) { found[0] |= Code.around(n, SwitchExpression.class) == null || Code.around(n, SwitchExpression.class).getStartPosition() < body.getStartPosition(); return false; }
      private boolean isInside(ASTNode n, SimpleName label, boolean isBreak) { for (ASTNode up = n; up != body.getParent(); up = up.getParent()) if (label != null ? up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier()) : Code.isLoop(up) || isBreak && up instanceof SwitchStatement) return true; return false; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    }); return found[0];
  }
}
