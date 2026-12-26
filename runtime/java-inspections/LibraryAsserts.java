import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections about the checks of a test: JUnit, TestNG and AssertJ. */
final class LibraryAsserts extends ASTVisitor {
  private static final String MASKED = "MaskedAssertion", ORDER = "MisorderedAssertEqualsArguments", SIMPLE = "SimplifiableAssertion", APART = "AssertBetweenInconvertibleTypes", ASSERTJ = "org.assertj.core.api.";
  // JUnit 5 and TestNG take the message last, and TestNG the found value before the expected one.
  private static final String NG = "org.testng.Assert"; private static final Set<String> FIRST = Set.of("junit.framework.Assert", "junit.framework.TestCase", "org.junit.Assert", "org.testng.AssertJUnit"), LAST = Set.of("org.junit.jupiter.api.Assertions", NG);
  private static final Set<String> SAME = Set.of("assertEquals", "assertNotEquals", "assertSame", "assertNotSame"), COMPARING = Set.of("assertEquals", "assertNotEquals", "assertSame", "assertNotSame", "assertArrayEquals", "assertEqualsNoOrder", "assertIterableEquals");
  private final Report r; private final LanguagePairs pairs;
  LibraryAsserts(Report report) { r = report; pairs = new LanguagePairs(report); }

  /** A call that checks something, and what it checks without the message. */
  private record Check(Expression call, SimpleName name, Expression on, IMethodBinding method, List<Expression> of, Expression message) {
    String owner() { return Code.name(method.getDeclaringClass()); }
    boolean takesNumbers() { ITypeBinding[] types = method.getParameterTypes(); int first = message != null && FIRST.contains(owner()) ? 1 : 0; return types.length < first + 2 || types[first].isPrimitive() || types[first + 1].isPrimitive(); }
    boolean is(String... names) { for (String one : names) if (name.getIdentifier().equals(one)) return true; return false; }
  }
  private Check check(Expression n) {
    SimpleName name = n instanceof MethodInvocation m ? m.getName() : ((SuperMethodInvocation) n).getName(); if (!name.getIdentifier().startsWith("assert")) return null; IMethodBinding method = Code.method(n); if (method == null || LibraryCode.isWrong(r, name)) return null;
    String owner = Code.name(method.getDeclaringClass()); boolean first = FIRST.contains(owner); if (!first && !LAST.contains(owner)) return null;
    List<Expression> of = new ArrayList<>(); for (Object item : n instanceof MethodInvocation m ? m.arguments() : ((SuperMethodInvocation) n).arguments()) of.add((Expression) item);
    int count = switch (name.getIdentifier()) { case "assertTrue", "assertFalse", "assertNull", "assertNotNull" -> 1; default -> 2; }, last = of.size() - 1; ITypeBinding[] types = method.getParameterTypes(); Expression message = null;
    if (types.length == of.size() && last >= count) { if (first && Code.is(types[0], "java.lang.String")) message = of.remove(0); else if (!first && Code.is(types[last], "java.lang.String", "java.util.function.Supplier")) message = of.remove(last); }
    return of.size() < count ? null : new Check(n, name, n instanceof MethodInvocation m ? m.getExpression() : null, method, of, message);
  }

  @Override public boolean visit(MethodInvocation n) { look(n); if (r.on(APART) && n.getExpression() != null && n.arguments().size() == 1) chained(n); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { look(n); return true; }
  private void look(Expression n) {
    if (!r.on(ORDER, SIMPLE, APART)) return; Check check = check(n); if (check == null) return;
    if (r.on(ORDER) && COMPARING.contains(check.name.getIdentifier())) order(check);
    // What a method takes as a number has been compared by the compiler: assertEquals(long, Long) is right for an int.
    if (r.on(APART) && SAME.contains(check.name.getIdentifier()) && !check.takesNumbers()) apart(check.name, Code.type(check.of.get(0)), Code.type(check.of.get(1)));
    if (r.on(SIMPLE)) simplify(check);
  }

  // ---- the expected value in the place of the found one
  private void order(Check c) {
    Expression a = c.of.get(0), b = c.of.get(1), expected = c.owner().equals(NG) ? b : a, found = expected == a ? b : a; if (!isFound(expected) || !isExpected(found)) return;
    String fix = "Flip compared arguments"; r.add(ORDER, c.name, "'" + c.name.getIdentifier() + "()' gets the expected and the found value the wrong way round").fix(fix, a, r.text(b)).fix(fix, b, r.text(a));
  }
  /** Whether a value is only made of what stands in the code: constants, new objects, 'this'. */
  private boolean isExpected(Expression e) { Origin origin = new Origin(); e.accept(origin); return !origin.isUnknown && !origin.isOpen && !origin.isCalled; }
  /** Whether a value comes out of the tested code: from a variable, or a method of the project. */
  private boolean isFound(Expression e) { Origin origin = new Origin(); e.accept(origin); return !origin.isUnknown && origin.isOpen; }
  private final class Origin extends ASTVisitor {
    boolean isOpen, isCalled, isUnknown;
    private void called(IMethodBinding m) { if (m == null) isUnknown = true; else if (m.getDeclaringClass() != null && m.getDeclaringClass().isFromSource()) isOpen = true; else isCalled = true; }
    @Override public boolean visit(MethodInvocation n) { called(n.resolveMethodBinding()); return true; }
    @Override public boolean visit(SuperMethodInvocation n) { called(n.resolveMethodBinding()); return true; }
    @Override public boolean visit(ExpressionMethodReference n) { called(n.resolveMethodBinding()); return true; }
    @Override public boolean visit(TypeMethodReference n) { called(n.resolveMethodBinding()); return true; }
    @Override public boolean visit(SuperMethodReference n) { called(n.resolveMethodBinding()); return true; }
    @Override public boolean visit(CreationReference n) { called(n.resolveMethodBinding()); return true; }
    @Override public boolean visit(SimpleName n) {
      if (n.isDeclaration()) return false; IBinding b = n.resolveBinding(); if (b == null) { isUnknown |= n.getLocationInParent() != MethodInvocation.NAME_PROPERTY; return false; } if (!(b instanceof IVariableBinding v)) return false;
      if (v.isField() ? !Modifier.isStatic(v.getModifiers()) || !Modifier.isFinal(v.getModifiers()) : !LibraryCode.isConstant(LibraryCode.given(r.unit, n, v.getVariableDeclaration()))) isOpen = true; return false;
    }
  }

  // ---- values that are never equal
  private void apart(SimpleName name, ITypeBinding a, ITypeBinding b) {
    if (a == null || b == null || a.isNullType() || b.isNullType()) return; if (pairs.clash(a, b) == LanguagePairs.NONE) return; boolean not = name.getIdentifier().contains("Not");
    r.add(APART, name, "'" + name.getIdentifier() + "()' " + (not ? "can't fail" : "can't succeed") + ": an object is never both '" + Types.name(a) + "' and '" + Types.name(b) + "'");
  }
  private void chained(MethodInvocation n) {
    if (!Set.of("isEqualTo", "isNotEqualTo", "isSameAs", "isNotSameAs").contains(n.getName().getIdentifier())) return; MethodInvocation root = root(n);
    // A method for a number or a text knows how to compare it: a BigDecimal has isEqualTo(String).
    IMethodBinding from = root.resolveMethodBinding(), method = n.resolveMethodBinding(); if (from == null || !from.getName().equals("assertThat") || !Code.name(from.getDeclaringClass()).equals(ASSERTJ + "Assertions") || method == null || !Code.is(method.getParameterTypes()[0], "java.lang.Object")) return;
    ITypeBinding held = held(Code.type(n.getExpression()), 0); if (held != null) apart(n.getName(), held, Code.type((Expression) n.arguments().get(0)));
  }
  private static MethodInvocation root(MethodInvocation n) { while (Code.bare(n.getExpression()) instanceof MethodInvocation m) n = m; return n; }
  /** The type of the value that an object of AssertJ checks. */
  private static ITypeBinding held(ITypeBinding t, int depth) {
    if (t == null || depth > 12) return null; if (t.isParameterizedType() && Code.name(t).equals(ASSERTJ + "Assert")) return t.getTypeArguments().length == 2 ? t.getTypeArguments()[1] : null;
    List<ITypeBinding> up = new ArrayList<>(); if (t.isCapture() && t.getWildcard() != null && t.getWildcard().getBound() != null) up.add(t.getWildcard().getBound()); if (t.isCapture() || t.isTypeVariable()) up.addAll(List.of(t.getTypeBounds())); if (t.getSuperclass() != null) up.add(t.getSuperclass()); up.addAll(List.of(t.getInterfaces()));
    for (ITypeBinding one : up) { ITypeBinding found = held(one, depth + 1); if (found != null) return found; } return null;
  }

  // ---- checks that have a name of their own
  private void simplify(Check c) {
    if (c.is("assertTrue", "assertFalse")) {
      boolean positive = c.is("assertTrue"); Expression e = c.of.get(0);
      if (e instanceof BooleanLiteral b) { if (b.booleanValue() != positive) say(c, "fail", ""); }
      else if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) say(c, positive ? "assertFalse" : "assertTrue", r.text(Code.bare(p.getOperand())));
      else if (e instanceof InfixExpression i && !i.hasExtendedOperands() && (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS)) compared(c, i, i.getOperator() == InfixExpression.Operator.EQUALS, positive);
      else if (e instanceof InstanceofExpression i && positive) made(c, i.getRightOperand().resolveBinding() == null ? null : typed(i.getRightOperand()) + ".class, " + r.text(i.getLeftOperand()));
      else if (e instanceof PatternInstanceofExpression && positive) made(c, null);
      else if (e instanceof MethodInvocation m) asked(c, m, positive);
      else if (e instanceof SuperMethodInvocation m && m.getName().getIdentifier().equals("equals") && m.arguments().size() == 1) say(c, positive ? "assertEquals" : "assertNotEquals", null);
    } else if (c.is("assertEquals") && c.of.size() == 2) {
      Expression a = c.of.get(0), b = c.of.get(1), known = a instanceof BooleanLiteral ? a : b instanceof BooleanLiteral ? b : null, other = known == a ? b : a;
      if (known != null) { if (Code.isPrimitive(Code.type(other), "boolean")) say(c, Code.truth(known) ? "assertTrue" : "assertFalse", r.text(other)); }
      else if (a instanceof NullLiteral || b instanceof NullLiteral) say(c, "assertNull", r.text(a instanceof NullLiteral ? b : a));
    }
  }
  private void compared(Check c, InfixExpression i, boolean same, boolean positive) {
    Expression a = i.getLeftOperand(), b = i.getRightOperand(); boolean is = same == positive;
    if (Code.isNull(a) || Code.isNull(b)) { say(c, is ? "assertNull" : "assertNotNull", r.text(Code.isNull(b) ? a : b)); return; }
    ITypeBinding x = Code.type(a), y = Code.type(b); if (x == null || y == null) return;
    if (!x.isPrimitive() && !y.isPrimitive()) { boolean turned = !isKnown(a) && isKnown(b); say(c, is ? "assertSame" : "assertNotSame", r.text(turned ? b : a) + ", " + r.text(turned ? a : b)); } else if (same) equal(c, a, b, positive);
  }
  private void asked(Check c, MethodInvocation m, boolean positive) {
    IMethodBinding method = m.resolveMethodBinding(); if (method == null || !m.getName().getIdentifier().equals("equals")) return; String of = Code.name(method.getDeclaringClass()); int count = m.arguments().size();
    if (of.equals("java.util.Arrays")) {
      if (count != 2 || !positive) return; Expression a = (Expression) m.arguments().get(0), b = (Expression) m.arguments().get(1); ITypeBinding type = Code.type(a);
      say(c, "assertArrayEquals", r.text(a) + ", " + r.text(b) + (type != null && type.isArray() && Code.isFloating(type.getComponentType()) && !has(c, "assertArrayEquals", type, type) ? ", 0.0" : ""));
    } else if (of.equals("java.util.Objects")) { if (count == 2) equal(c, (Expression) m.arguments().get(0), (Expression) m.arguments().get(1), positive); }
    else if (count == 1 && m.getExpression() != null && !Modifier.isStatic(method.getModifiers())) equal(c, m.getExpression(), (Expression) m.arguments().get(0), positive);
  }
  private void equal(Check c, Expression a, Expression b, boolean positive) {
    if (!isKnown(a) && isKnown(b)) { Expression first = a; a = b; b = first; } if (c.owner().equals(NG)) { Expression first = a; a = b; b = first; }
    ITypeBinding x = Code.type(a), y = Code.type(b); if (x == null || y == null) return; String name = positive ? "assertEquals" : "assertNotEquals", one = r.text(a), two = r.text(b), behind = "";
    // The two are told apart by their types: without a cast a number and its object would fit several methods.
    if (isPlain(x) && Code.isBox(y)) two = "(" + Common.unboxed(y) + ") " + covered(b, two); else if (Code.isBox(x) && isPlain(y)) one = "(" + Common.unboxed(x) + ") " + covered(a, one);
    else if ((isBroken(x) || isBroken(y)) && isAny(x) && isAny(y) && (!positive || x.isPrimitive() != y.isPrimitive() && !has(c, name, x, y) && has(c, name, null, null))) behind = ", 0.0";
    say(c, name, one + ", " + two + behind);
  }
  /** Whether a value stands in the code as it is: written there, or in a 'final' variable that got it at once. */
  private boolean isKnown(Expression e) { return isKnown(e, 0); }
  private boolean isKnown(Expression e, int depth) {
    e = Code.bare(e); if (e == null || depth > 8) return false; if (e instanceof CastExpression c) return Code.is(c.getType().resolveBinding(), "java.lang.String") && isKnown(c.getExpression(), depth + 1);
    if (Code.isNull(e) || e.resolveConstantExpressionValue() != null) return true; IVariableBinding v = Code.variable(e); return v != null && Modifier.isFinal(v.getModifiers()) && r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment own && isKnown(own.getInitializer(), depth + 1);
  }
  private static boolean isPlain(ITypeBinding t) { return t.isPrimitive() && !Code.isFloating(t); }
  private static boolean isBroken(ITypeBinding t) { return Code.isFloating(t) || Code.is(t, "java.lang.Double", "java.lang.Float"); }
  private static boolean isAny(ITypeBinding t) { return t.isPrimitive() || Code.isBox(t); }
  private static String covered(Expression e, String text) { return e instanceof InfixExpression || e instanceof ConditionalExpression || e instanceof Assignment || e instanceof InstanceofExpression ? "(" + text + ")" : text; }
  /** Whether the class of a check has a method for two values of these types; without types for two broken numbers. */
  private static boolean has(Check c, String name, ITypeBinding a, ITypeBinding b) {
    for (IMethodBinding m : methods(c, name)) { ITypeBinding[] p = m.getParameterTypes(); if (p.length == 2 && (a == null ? Code.isFloating(p[0]) && Code.isFloating(p[1]) : p[0].isEqualTo(a) && p[1].isEqualTo(b))) return true; } return false;
  }
  private static List<IMethodBinding> methods(Check c, String name) { List<IMethodBinding> all = new ArrayList<>(); for (ITypeBinding t = c.method.getDeclaringClass(); t != null; t = t.getSuperclass()) for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals(name)) all.add(m); return all; }
  /** The name of a type as a class: without its arguments. */
  private String typed(Type t) { return t instanceof ParameterizedType p ? r.text(p.getType()) : r.text(t); }
  private void made(Check c, String of) {
    // The method is younger than its class, and the one with a message made on demand younger still.
    ITypeBinding[] now = c.method.getParameterTypes(); boolean has = false; for (IMethodBinding m : methods(c, "assertInstanceOf")) { ITypeBinding[] p = m.getParameterTypes(); has |= c.message == null ? p.length == 2 : p.length == 3 && Code.name(p[2]).equals(Code.name(now[now.length - 1])); }
    if (has) say(c, "assertInstanceOf", of);
  }
  private void say(Check c, String name, String of) {
    if (methods(c, name).isEmpty()) return; Report.Problem p = r.add(SIMPLE, c.name, "'" + c.name.getIdentifier() + "()' says less than '" + name + "()' would"); if (of == null) return;
    String fix = "Simplify assertion", said = c.message == null ? "" : r.text(c.message), all = said.isEmpty() ? of : of.isEmpty() ? said : FIRST.contains(c.owner()) ? said + ", " + of : of + ", " + said;
    String before = c.call instanceof SuperMethodInvocation || c.on != null ? r.text(c.call.getStartPosition(), c.name.getStartPosition()) + name : LibraryCode.called(r, p, fix, c.call, c.owner(), name); p.fix(fix, c.call, before + "(" + all + ")");
  }

  // ---- a check whose failure is caught
  @Override public boolean visit(TryStatement n) {
    if (!r.on(MASKED) || n.catchClauses().isEmpty() || n.getBody().statements().isEmpty()) return true; Statement last = (Statement) n.getBody().statements().get(n.getBody().statements().size() - 1); Expression call = Code.expression(last);
    String name = last instanceof AssertStatement ? "assert" : call instanceof MethodInvocation m ? root(m).getName().getIdentifier() : call instanceof SuperMethodInvocation m ? m.getName().getIdentifier() : ""; if (!name.startsWith("assert") && !name.equals("fail")) return true; if (call != null) name += "()";
    for (Object item : n.catchClauses()) {
      CatchClause c = (CatchClause) item; Type type = c.getException().getType(); boolean takes = false; for (Object one : type instanceof UnionType u ? u.types() : List.of(type)) takes |= Code.is(((Type) one).resolveBinding(), "java.lang.AssertionError", "java.lang.Error", "java.lang.Throwable"); if (!takes) continue;
      if (c.getBody().statements().isEmpty()) r.add(MASKED, last.getStartPosition(), call == null ? LibraryCode.end(r, last) : Code.end(call), "'" + name + "' can't fail here: the 'catch' below swallows its error"); break;
    }
    return true;
  }
}
