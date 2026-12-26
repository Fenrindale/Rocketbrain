import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Calls on collections and maps that ask twice, or take a way around. */
final class RedundancyCollections {
  private final Report r; private final RedundancyCode code; private static final String ID = "RedundantCollectionOperation", COLLECTION = "java.util.Collection", MAP = "java.util.Map", ARRAYS = "java.util.Arrays", COLLECTIONS = "java.util.Collections";
  RedundancyCollections(RedundancyCode code) { this.code = code; r = code.r; }

  /** Whether two expressions are written alike, with their parentheses. */
  private static boolean isSame(Expression one, Expression two) { return one instanceof ParenthesizedExpression == two instanceof ParenthesizedExpression && Code.same(one, two); }
  /** if (set.contains(a)) set.remove(a); */
  void check(IfStatement n) {
    if (!r.on(ID) || n.getElseStatement() != null) return; List<Statement> all = Code.list(n.getThenStatement()); if (all.size() != 1 || !(Code.expression(all.get(0)) instanceof MethodInvocation then)) return;
    List<Expression> parts = RedundancyCode.operands(n.getExpression(), InfixExpression.Operator.CONDITIONAL_AND); Expression last = parts.get(parts.size() - 1), bare = Code.bare(last); boolean not = bare instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT; if (not) bare = Code.bare(((PrefixExpression) bare).getOperand());
    if (!(bare instanceof MethodInvocation ask) || ask.getExpression() == null || then.getExpression() == null || ask.arguments().size() != 1 || then.arguments().size() != 1) return; String name = RedundancyCode.name(ask), to = RedundancyCode.name(then); ITypeBinding in = RedundancyCode.owner(ask), of = RedundancyCode.owner(then); if (in == null || of == null) return;
    if (!(name.equals("contains") && Code.isA(in, COLLECTION) && (not ? to.equals("add") && Code.isA(of, "java.util.Set") : to.equals("remove") && Code.isA(of, COLLECTION) && !then.resolveMethodBinding().getParameterTypes()[0].isPrimitive()) || name.equals("containsKey") && !not && Code.isA(in, MAP) && to.equals("remove") && Code.isA(of, MAP))) return;
    if (!isSame(ask.getExpression(), then.getExpression()) || !isSame((Expression) ask.arguments().get(0), (Expression) then.arguments().get(0))) return;
    Report.Problem problem = r.add(ID, ask.getName(), "'" + to + "()' asks this itself"); String title = "Remove '" + name + "()' check"; if (parts.size() == 1) code.swap(problem, title, n, r.text(all.get(0)), all.get(0)); else code.swap(problem, title, n, Code.end(parts.get(parts.size() - 2)), Code.end(last), "");
  }

  void call(Expression n) {
    if (!r.on(ID)) return; IMethodBinding m = n instanceof MethodInvocation c ? c.resolveMethodBinding() : ((SuperMethodInvocation) n).resolveMethodBinding(); if (m == null) return; Expression on = n instanceof MethodInvocation c ? c.getExpression() : null; SimpleName at = n instanceof MethodInvocation c ? c.getName() : ((SuperMethodInvocation) n).getName();
    List<?> all = n instanceof MethodInvocation c ? c.arguments() : ((SuperMethodInvocation) n).arguments(); ITypeBinding type = m.getDeclaringClass(); String name = m.getName(); Expression first = all.isEmpty() ? null : (Expression) all.get(0);
    if (all.size() == 1) switch (name) {
      case "addAll", "containsAll" -> { Expression one = single(first); if (one != null && Code.isA(type, COLLECTION)) whole(n, at, first, name.equals("addAll") ? "add" : "contains", r.text(one), one); }
      case "putAll" -> { if (Code.isA(type, MAP) && Code.bare(first) instanceof MethodInvocation p && p.arguments().size() == 2 && (RedundancyCode.isStatic(p, MAP, "of", 2) || RedundancyCode.isStatic(p, COLLECTIONS, "singletonMap", 2))) { ASTNode a = (ASTNode) p.arguments().get(0), b = (ASTNode) p.arguments().get(1); whole(n, at, first, "put", r.text(a) + ", " + r.text(b), a, b); } }
      case "remove" -> remove((MethodInvocation) (n instanceof MethodInvocation ? n : null), first, m);
      case "contains" -> contains(n, on, at, first, type);
      case "toArray" -> copy(n, on, at, first);
      case "sort" -> { MethodInvocation list = Code.is(type, COLLECTIONS) ? array(first) : array(on); if (list != null) sort(n, list, Code.is(type, COLLECTIONS) ? "" : ", " + r.text(first), first); }
      default -> { }
    }
    else if (name.equals("sort") && all.size() == 2 && Code.is(type, COLLECTIONS) && array(first) != null) sort(n, array(first), ", " + r.text((ASTNode) all.get(1)), (ASTNode) all.get(1));
    if (on != null && all.isEmpty() && name.equals("iterator") && isEmpty(on)) { nothing((MethodInvocation) n); return; }
    if (on == null || !(all.isEmpty() && (name.equals("size") || name.equals("isEmpty") || name.equals("clear")) || all.size() == 1 && name.equals("remove") && isView(on, "keySet")) || !isView(on, null) || !Code.isA(type, COLLECTION)) return;
    Expression view = Code.bare(on), map = view instanceof MethodInvocation v ? v.getExpression() : null; SimpleName word = view instanceof MethodInvocation v ? v.getName() : ((SuperMethodInvocation) view).getName(); Report.Problem problem = r.add(ID, word, "'" + name + "()' is a method of the map too");
    // Map.remove() gives back the value, not whether there was one.
    if (!name.equals("remove") || n.getParent() instanceof ExpressionStatement || n.getParent() instanceof LambdaExpression l && !Code.isUsed(n)) { if (map != null) code.swap(problem, "Remove redundant '" + word.getIdentifier() + "()' call", view, Code.end(map), Code.end(view), ""); else code.swap(problem, "Remove redundant '" + word.getIdentifier() + "()' call", n, "super." + name + "()"); }
  }
  /** Whether an expression makes a collection that has no elements: new ArrayList<>(), List.of() */
  private static boolean isEmpty(Expression e) {
    if (Code.bare(e) instanceof ClassInstanceCreation c) { ITypeBinding t = Code.type(c); return c.getAnonymousClassDeclaration() == null && t != null && t.getPackage() != null && List.of("java.util", "java.util.concurrent").contains(t.getPackage().getName()) && Code.isA(t, COLLECTION) && ((List<?>) c.arguments()).stream().allMatch(one -> Code.type((Expression) one) != null && Code.type((Expression) one).isPrimitive()); }
    return RedundancyCode.isStatic(e, "java.util.List", "of", 0) || RedundancyCode.isStatic(e, "java.util.Set", "of", 0) || RedundancyCode.isStatic(e, COLLECTIONS, "emptyList", 0) || RedundancyCode.isStatic(e, COLLECTIONS, "emptySet", 0);
  }
  /** List.of().iterator() */
  private void nothing(MethodInvocation n) {
    ITypeBinding made = Code.type(n); String of = made != null && made.isParameterizedType() && !Code.is(made.getTypeArguments()[0], "java.lang.Object") ? Types.name(made.getTypeArguments()[0]) : ""; ASTNode at = Code.outmost(n), up = at.getParent(); ITypeBinding wanted = up instanceof VariableDeclaration v && !(v.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar()) ? Code.declaredType(v) : up instanceof ReturnStatement && up.getParent().getParent() instanceof MethodDeclaration m && m.getReturnType2() != null ? m.getReturnType2().resolveBinding() : null;
    code.swap(r.add(ID, n.getName(), "There is nothing to go through, and an empty iterator needs no collection"), "Replace with 'Collections.emptyIterator()'", n, "~" + COLLECTIONS + "." + (of.isEmpty() || wanted != null && wanted.isEqualTo(made) ? "" : "<" + of + ">") + "emptyIterator()");
  }
  /** Changes a call to one of another method: "a.addAll(List.of(b))" to "a.add(b)". */
  private void whole(Expression n, SimpleName at, Expression first, String to, String text, ASTNode... kept) { String title = "Replace with '" + to + "()'"; Report.Problem problem = r.add(ID, at, "'" + to + "()' does this for the one element"); code.swap(problem, title, first, text, kept); problem.fix(title, at, to); }
  /** The element of a collection that is made of one: List.of(a), Collections.singleton(a). */
  private static Expression single(Expression e) {
    if (!(Code.bare(e) instanceof MethodInvocation m) || m.arguments().size() != 1 || m.resolveMethodBinding() == null || m.resolveMethodBinding().isVarargs()) return null;
    return RedundancyCode.isStatic(m, "java.util.List", "of", 1) || RedundancyCode.isStatic(m, "java.util.Set", "of", 1) || RedundancyCode.isStatic(m, COLLECTIONS, "singleton", 1) || RedundancyCode.isStatic(m, COLLECTIONS, "singletonList", 1) ? (Expression) m.arguments().get(0) : null;
  }
  /** Arrays.asList(array) */
  private static MethodInvocation array(Expression e) { ITypeBinding t = e != null && RedundancyCode.isStatic(e, ARRAYS, "asList", 1) ? Code.type(Code.argument(e, 0)) : null; return t != null && t.isArray() && !t.getComponentType().isPrimitive() ? (MethodInvocation) Code.bare(e) : null; }
  private static boolean isView(Expression e, String name) { IMethodBinding m = Code.bare(e) instanceof MethodInvocation c && c.getExpression() != null && !(Code.bare(c.getExpression()) instanceof ThisExpression) ? c.resolveMethodBinding() : Code.bare(e) instanceof SuperMethodInvocation s ? s.resolveMethodBinding() : null; return m != null && m.getParameterTypes().length == 0 && (name != null ? m.getName().equals(name) : m.getName().equals("keySet") || m.getName().equals("values") || m.getName().equals("entrySet")) && Code.isA(m.getDeclaringClass(), MAP); }

  /** list.remove(list.indexOf(a)) */
  private void remove(MethodInvocation n, Expression at, IMethodBinding m) {
    if (n == null || n.getExpression() == null || !(n.getParent() instanceof ExpressionStatement) || !m.getParameterTypes()[0].isPrimitive() || !Code.isA(m.getDeclaringClass(), "java.util.List") || !(Code.bare(at) instanceof MethodInvocation ask) || !RedundancyCode.name(ask).equals("indexOf") || ask.arguments().size() != 1 || ask.getExpression() == null || !Code.isA(RedundancyCode.owner(ask), "java.util.List") || !Code.same(n.getExpression(), ask.getExpression())) return;
    Expression e = (Expression) ask.arguments().get(0); ITypeBinding t = Code.type(e); boolean index = t != null && Code.isWhole(t) && !t.getName().equals("long"); // remove(3) would take it for an index
    code.swap(r.add(ID, n.getName(), "'remove()' finds the element itself"), "Use removal by object", at, index ? "(" + Code.boxed(t) + ") " + code.text(e, RedundancyCode.PREFIX) : r.text(e), e);
  }
  private void contains(Expression n, Expression on, SimpleName at, Expression first, ITypeBinding type) {
    if (on == null || !Code.isA(type, COLLECTION)) return; Expression one = single(on);
    if (one != null) code.swap(r.add(ID, at, "A collection of one element isn't needed to compare with it"), "Replace with 'Objects.equals()'", n, "~java.util.Objects.equals(" + r.text(one) + ", " + r.text(first) + ")", one, first);
    else if (isView(on, "keySet") || isView(on, "values")) {
      boolean keys = isView(on, "keySet"); String to = keys ? "containsKey" : "containsValue", title = "Replace with 'Map." + to + "()'"; Report.Problem problem = r.add(ID, at, "The map has '" + to + "()' for this"); Expression view = Code.bare(on);
      if (view instanceof MethodInvocation v) code.swap(problem, title, view, Code.end(v.getExpression()), Code.end(view), "").fix(title, at, to); else code.swap(problem, title, n, "super." + to + "(" + r.text(first) + ")", first);
    }
  }
  /** Arrays.asList(array).toArray(new String[0]) */
  private void copy(Expression n, Expression on, SimpleName at, Expression first) {
    MethodInvocation list = array(on); if (list == null || !(Code.bare(first) instanceof ArrayCreation made) || made.getInitializer() != null || made.dimensions().size() != 1) return; Expression from = (Expression) list.arguments().get(0), size = Code.bare((Expression) made.dimensions().get(0)); ITypeBinding a = Code.type(from), b = Code.type(made); if (b == null || b.getDimensions() != 1 || !b.isEqualTo(a)) return;
    boolean length = size instanceof QualifiedName q && q.getName().getIdentifier().equals("length") && RedundancyCode.same(q.getQualifier(), from) || size instanceof FieldAccess f && f.getName().getIdentifier().equals("length") && RedundancyCode.same(f.getExpression(), from); if (!length && !Code.isWholeValue(size, 0)) return;
    code.swap(r.add(ID, at, "The array can be copied without a list"), "Replace with 'clone()'", n, code.text(from, 1) + ".clone()", from);
  }
  private void sort(Expression n, MethodInvocation list, String by, ASTNode order) { code.swap(r.add(ID, list.getName(), "'Arrays.sort()' sorts the array itself"), "Replace with 'Arrays.sort()'", n, "~java.util.Arrays.sort(" + r.text((ASTNode) list.arguments().get(0)) + by + ")", (ASTNode) list.arguments().get(0), order); }
  /** for (String one : Arrays.asList(array)) */
  void loop(EnhancedForStatement n) { MethodInvocation list = r.on(ID) ? array(n.getExpression()) : null; if (list != null) { ASTNode from = (ASTNode) list.arguments().get(0); code.swap(r.add(ID, list.getName(), "A loop takes the array itself"), "Unwrap", list, r.text(from), from); } }
  /** List<String> list = Arrays.asList(array); where only loops use the list. */
  void local(VariableDeclarationStatement n) {
    if (!r.on(ID) || n.fragments().size() != 1) return; VariableDeclarationFragment d = (VariableDeclarationFragment) n.fragments().get(0); MethodInvocation list = array(d.getInitializer()); if (list == null || d.resolveBinding() == null) return; List<SimpleName> uses = Code.uses(n.getParent(), d.resolveBinding()); if (uses.isEmpty()) return;
    for (SimpleName use : uses) if (Code.outmost(use).getLocationInParent() != EnhancedForStatement.EXPRESSION_PROPERTY) return; ASTNode from = (ASTNode) list.arguments().get(0); Report.Problem problem = r.add(ID, list.getName(), "The loops take the array itself"); ITypeBinding[] of = d.resolveBinding().getType().getTypeArguments();
    if (!n.getType().isVar()) { if (!(n.getType() instanceof ParameterizedType p) || of.length != 1 || of[0].isWildcardType()) return; code.swap(problem, "Unwrap", p, r.text((ASTNode) p.typeArguments().get(0)) + "[]"); } code.swap(problem, "Unwrap", list, r.text(from), from);
  }
}
