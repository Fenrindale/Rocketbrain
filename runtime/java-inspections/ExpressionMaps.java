import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Steps on a map that one of its own methods does at once. */
final class ExpressionMaps extends ASTVisitor {
  private static final String ID = "Java8MapApi";
  private final Report r; private final ExpressionText texts; private final ExpressionPurity purity; private final ExpressionFunctions functions; private final boolean on;
  ExpressionMaps(Report report, ExpressionText texts, ExpressionPurity purity, ExpressionFunctions functions) { r = report; this.texts = texts; this.purity = purity; this.functions = functions; on = r.level >= 8 && r.on(ID); }

  // ---- what the code asks
  /** A question whether a key is there, or whether something is null. present: the answer is yes when there is something. */
  private record Asked(Expression what, boolean present) {}
  private static Asked key(Expression e) { e = Code.bare(e); Expression not = negated(e); if (not != null) { Asked inner = key(not); return inner == null ? null : new Asked(inner.what, !inner.present); } return isCall(e, "containsKey", 1) ? new Asked(e, true) : null; }
  /** A question for the key itself, or, when that is wanted, for its value. */
  private Asked asked(Expression e) { Asked key = key(e); if (key != null || !r.on(ID + ".myTreatGetNullAsContainsKey")) return key; Asked none = none(e); return none != null && isCall(none.what, "get", 1) ? none : null; }
  private static Asked none(Expression e) {
    e = Code.bare(e); Expression not = negated(e); if (not != null) { Asked inner = none(not); return inner == null ? null : new Asked(inner.what, !inner.present); }
    if (!(e instanceof InfixExpression i) || i.hasExtendedOperands() || i.getOperator() != InfixExpression.Operator.EQUALS && i.getOperator() != InfixExpression.Operator.NOT_EQUALS) return null;
    Expression what = Code.isNull(i.getRightOperand()) ? i.getLeftOperand() : Code.isNull(i.getLeftOperand()) ? i.getRightOperand() : null; return what == null ? null : new Asked(Code.bare(what), i.getOperator() == InfixExpression.Operator.NOT_EQUALS);
  }
  private static Expression negated(Expression e) { return e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? p.getOperand() : null; }
  private static boolean isCall(Expression e, String name, int count) { return Code.bare(e) instanceof MethodInvocation m && m.getName().getIdentifier().equals(name) && m.arguments().size() == count && m.getExpression() != null && Code.calls(m, "java.util.Map", name); }
  /** Whether two calls go to the same map with the same key, written the same way. */
  private static boolean isSame(Expression a, Expression b) { return Code.same(Code.receiver(a), Code.receiver(b)) && Code.same(Code.argument(a, 0), Code.argument(b, 0)); }
  private static List<Expression> all(ASTNode in, java.util.function.Predicate<Expression> is) { List<Expression> all = new ArrayList<>(); in.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof Expression e && is.test(e)) all.add(e); } }); return all; }
  /** A value that costs nothing and is the same whenever it is asked. */
  private static boolean isPlain(Expression e) {
    e = Code.bare(e); if (e instanceof PrefixExpression p) return p.getOperand() instanceof NumberLiteral; if (e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof TextBlock || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral || e instanceof TypeLiteral || e instanceof ThisExpression) return true;
    if (e instanceof MethodInvocation m) return m.arguments().isEmpty() && m.getName().getIdentifier().startsWith("empty") && Code.calls(m, "java.util.Collections", m.getName().getIdentifier()); IVariableBinding v = Code.variable(e); return v != null && (!v.isField() || Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()));
  }
  private String call(Expression on, String name, String rest) { return r.text(Code.receiver(on)) + "." + name + "(" + r.text(Code.argument(on, 0)) + ", " + rest + ")"; }
  private Report.Problem add(Expression at, String name) { return r.add(ID, at, "'Map." + name + "()' does this in one step"); }
  private static String fix(String name) { return "Replace with '" + name + "()' call"; }

  // ---- map.containsKey(key) ? map.get(key) : other
  @Override public boolean visit(ConditionalExpression n) {
    Asked asked = on && r.on(ID + ".mySuggestMapGetOrDefault") ? asked(n.getExpression()) : null; if (asked == null) return true; Expression yes = asked.present ? n.getThenExpression() : n.getElseExpression(), no = asked.present ? n.getElseExpression() : n.getThenExpression(), get = Code.bare(yes);
    if (isCall(get, "get", 1) && isSame(get, asked.what) && isDefault(no, get)) texts.put(add(n.getExpression(), "getOrDefault"), fix("getOrDefault"), n, functions.with(yes, Map.of(get, call(get, "getOrDefault", r.text(no))))); return true;
  }
  private static boolean isDefault(Expression e, Expression get) {
    if (!isPlain(e)) return false; if (Code.isNull(e)) return true; ITypeBinding own = Code.type(e), its = Code.type(get); return ExpressionTargets.fits(own, its, true) && (!own.isParameterizedType() || !its.isParameterizedType() || own.isAssignmentCompatible(its));
  }
  /** What stands in one piece of code where another one has a certain expression, when they are the same apart from that. */
  private static boolean isApart(ASTNode a, ASTNode b, Expression of, Expression[] other) {
    if (a == of) { other[0] = b instanceof Expression e ? e : null; return other[0] != null; } if (a == null || b == null) return a == b; if (a.getNodeType() != b.getNodeType()) return false;
    for (Object item : a.structuralPropertiesForType()) {
      StructuralPropertyDescriptor p = (StructuralPropertyDescriptor) item; Object x = a.getStructuralProperty(p), y = b.getStructuralProperty(p); if (p.isSimpleProperty()) { if (!java.util.Objects.equals(x, y)) return false; continue; }
      List<?> own = p.isChildListProperty() ? (List<?>) x : null, its = p.isChildListProperty() ? (List<?>) y : null; if (own == null) { if (!isApart((ASTNode) x, (ASTNode) y, of, other)) return false; continue; } if (own.size() != its.size()) return false; for (int i = 0; i < own.size(); i++) if (!isApart((ASTNode) own.get(i), (ASTNode) its.get(i), of, other)) return false;
    }
    return true;
  }
  private void branches(IfStatement n, Asked asked) {
    Statement yes = Code.only(asked.present ? n.getThenStatement() : n.getElseStatement()), no = Code.only(asked.present ? n.getElseStatement() : n.getThenStatement()); if (!(yes instanceof ExpressionStatement) && !(yes instanceof ReturnStatement) || no == null) return;
    List<Expression> gets = all(yes, e -> isCall(e, "get", 1) && !(e instanceof ParenthesizedExpression) && isSame(e, asked.what)); Expression[] other = { null }; if (gets.size() != 1 || !isApart(yes, no, gets.get(0), other) || !isDefault(other[0], gets.get(0))) return;
    texts.put(add(n.getExpression(), "getOrDefault"), fix("getOrDefault"), n, functions.with(yes, Map.of(gets.get(0), call(gets.get(0), "getOrDefault", r.text(other[0])))));
  }

  @Override public boolean visit(IfStatement n) {
    if (!on) return true; Asked key = asked(n.getExpression()); if (key != null && (n.getElseStatement() != null || !isCall(key.what, "get", 1))) { if (n.getElseStatement() != null && r.on(ID + ".mySuggestMapGetOrDefault")) branches(n, key); return true; } Asked none = none(n.getExpression()); if (none == null) return true;
    if (isCall(none.what, "get", 1)) { if (!none.present && n.getElseStatement() == null) missing(n, none.what, null, null); return true; }
    if (!(none.what instanceof SimpleName s) || !(s.resolveBinding() instanceof IVariableBinding v) || v.isField()) return true; Statement before = Code.before(n); Expression get = given(before, v); if (get == null || !isCall(get, "get", 1)) return true;
    if (n.getElseStatement() == null) { if (!none.present) missing(n, Code.bare(get), v, before); } else merged(n, none, Code.bare(get), v, before); return true;
  }
  /** What a statement gives to a variable: T v = value; or v = value; */
  private static Expression given(Statement s, IVariableBinding v) {
    if (s instanceof VariableDeclarationStatement d) return d.fragments().size() == 1 && v.isEqualTo(((VariableDeclaration) d.fragments().get(0)).resolveBinding()) ? ((VariableDeclaration) d.fragments().get(0)).getInitializer() : null; return Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof SimpleName n && v.isEqualTo(n.resolveBinding()) ? a.getRightHandSide() : null;
  }
  private static boolean isUsedAfter(Statement s, IVariableBinding v) { return Code.uses(Code.body(s), v).stream().anyMatch(use -> use.getStartPosition() >= Code.end(s)); }

  // ---- if (value == null) map.put(key, other)
  private void missing(IfStatement n, Expression get, IVariableBinding v, Statement before) {
    List<Statement> all = Code.list(n.getThenStatement()); if (all.isEmpty() || all.size() > 2) return; Expression put = Code.bare(Code.expression(all.get(all.size() - 1))); if (!isCall(put, "put", 2) || !isSame(put, get)) return; Expression value = Code.argument(put, 1); boolean kept = false;
    if (all.size() == 2) { kept = v != null && Code.bare(value) instanceof SimpleName s && v.isEqualTo(s.resolveBinding()); value = kept ? given(all.get(0), v) : null; } else if (v != null && Code.bare(value) instanceof Assignment a) { kept = Code.bare(a.getLeftHandSide()) instanceof SimpleName s && v.isEqualTo(s.resolveBinding()) && a.getOperator() == Assignment.Operator.ASSIGN; value = kept ? a.getRightHandSide() : null; }
    if (value == null || v != null && !kept && isUsedAfter(n, v)) return; boolean ready = !kept && isPlain(value); if (!r.on(ready ? ID + ".mySuggestMapPutIfAbsent" : ID + ".mySuggestMapComputeIfAbsent") || !ready && !ExpressionFunctions.canMove(value)) return;
    String name = ready ? "putIfAbsent" : "computeIfAbsent"; Report.Problem problem = add(n.getExpression(), name); IVariableBinding key = Code.bare(Code.argument(get, 0)) instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding b && !b.isField() ? b : null;
    if (!ready && purity.hasEffect(value) && !r.on(ID + ".mySideEffects")) problem.offered(); String made = call(get, name, ready ? r.text(value) : functions.of(value, key, ExpressionFunctions.free(n, "k"), n));
    if (kept) { StringBuilder left = new StringBuilder(); for (Comment one : texts.lost(Code.end(before), Code.end(n), made)) left.append(r.line(before.getStartPosition())).append(r.text(one)); problem.fix(fix(name), get, made).fix(fix(name), Code.end(before), Code.end(n), left.toString()); }
    else texts.put(problem, fix(name), before == null ? n : before, (before == null ? n : before).getStartPosition(), Code.end(n), made + ";");
  }

  // ---- if (value == null) map.put(key, other); else map.put(key, value + other);
  private void merged(IfStatement n, Asked none, Expression get, IVariableBinding v, Statement before) {
    if (!r.on(ID + ".mySuggestMapMerge")) return; Expression first = Code.bare(Code.expression(Code.only(none.present ? n.getElseStatement() : n.getThenStatement()))), next = Code.bare(Code.expression(Code.only(none.present ? n.getThenStatement() : n.getElseStatement()))); if (!isCall(first, "put", 2) || !isCall(next, "put", 2) || !isSame(first, get) || !isSame(next, get)) return;
    Expression one = Code.argument(first, 1), both = Code.argument(next, 1); List<SimpleName> uses = Code.uses(both, v); List<Expression> others = all(both, e -> !(e instanceof ParenthesizedExpression) && Code.same(e, one)); if (!isPlain(one) || Code.isNull(one) || uses.isEmpty() || uses.stream().anyMatch(Code::isWritten) || others.isEmpty()) return;
    Map<ASTNode, String> now = new LinkedHashMap<>(); String a = ExpressionFunctions.free(n, "a"), b = ExpressionFunctions.free(n, "b"); for (SimpleName use : uses) now.put(use, a); for (Expression other : others) now.put(other, b); if (!isLeft(both, now)) return;
    Report.Problem problem = add(n.getExpression(), "merge"); if (purity.hasEffect(both) && !r.on(ID + ".mySideEffects")) problem.offered(); String made = call(get, "merge", r.text(one) + ", " + joined(both, uses, others, now, a, b)) + ";";
    // The variable stays when somebody still reads it.
    if (isUsedAfter(n, v)) texts.put(problem, fix("merge"), n, made); else texts.put(problem, fix("merge"), before, before.getStartPosition(), Code.end(n), made);
  }
  /** Whether what remains of the code can stand in a lambda. */
  private static boolean isLeft(Expression e, Map<ASTNode, String> gone) { boolean[] can = { true }; for (Expression one : all(e, item -> item instanceof SimpleName)) if (!gone.containsKey(one) && !ExpressionFunctions.canMove(one)) can[0] = false; return can[0] && all(e, item -> (item instanceof MethodInvocation || item instanceof ClassInstanceCreation) && !throwsNothing(item)).isEmpty(); }
  private static boolean throwsNothing(Expression call) { IMethodBinding m = call instanceof MethodInvocation i ? i.resolveMethodBinding() : ((ClassInstanceCreation) call).resolveConstructorBinding(); if (m != null) for (ITypeBinding t : m.getExceptionTypes()) if (!Common.isUnchecked(t)) return false; return true; }
  private String joined(Expression both, List<SimpleName> uses, List<Expression> others, Map<ASTNode, String> now, String a, String b) {
    Expression e = Code.bare(both);
    if (uses.size() == 1 && others.size() == 1) {
      Expression x = uses.get(0), y = others.get(0); ITypeBinding t = Code.type(e); if (e instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS && !i.hasExtendedOperands() && t != null && t.isPrimitive() && isPair(i.getLeftOperand(), i.getRightOperand(), x, y)) return Code.boxed(t) + "::sum";
      if (e instanceof MethodInvocation m && m.arguments().size() == 2 && m.resolveMethodBinding() != null && Modifier.isStatic(m.resolveMethodBinding().getModifiers()) && m.getExpression() != null && Code.bare(Code.argument(m, 0)) == x && Code.bare(Code.argument(m, 1)) == y) return r.text(m.getExpression()) + "::" + m.getName();
    }
    return "(" + a + ", " + b + ") -> " + functions.with(both, now);
  }
  private static boolean isPair(Expression a, Expression b, Expression x, Expression y) { a = Code.bare(a); b = Code.bare(b); return a == x && b == y || a == y && b == x; }

  // ---- T value = map.get(key); map.put(key, value + 1);
  @Override public boolean visit(ExpressionStatement n) {
    if (!on || !isCall(n.getExpression(), "put", 2)) return true; Expression put = Code.bare(n.getExpression()), value = Code.argument(put, 1); if (!(Code.before(n) instanceof VariableDeclarationStatement before) || before.fragments().size() != 1) return true; VariableDeclaration made = (VariableDeclaration) before.fragments().get(0); IVariableBinding v = made.resolveBinding(); Expression get = Code.bare(made.getInitializer());
    if (v == null || !isCall(get, "get", 1) || !isSame(get, put)) return true; List<SimpleName> uses = Code.uses(value, v); if (uses.isEmpty() || uses.size() != Code.uses(Code.body(n), v).size() || uses.stream().anyMatch(Code::isWritten) || Code.bare(value) instanceof SimpleName || !ExpressionFunctions.canMove(value)) return true;
    String key = ExpressionFunctions.free(n, "k", "key"); Map<ASTNode, String> now = Code.bare(Code.argument(get, 0)) instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding k && !k.isField() ? ExpressionFunctions.named(value, k, key) : Map.of(); Report.Problem problem = add(put, "compute"); if (purity.hasEffect(value) && !r.on(ID + ".mySideEffects")) problem.offered();
    texts.put(problem, fix("compute"), before, before.getStartPosition(), Code.end(n), call(get, "compute", "(" + key + ", " + v.getName() + ") -> " + functions.with(value, now)) + ";"); return true;
  }

  // ---- for (Map.Entry<K, V> entry : map.entrySet()) map.put(entry.getKey(), entry.getValue() + 1);
  @Override public boolean visit(EnhancedForStatement n) {
    Expression over = Code.bare(n.getExpression()), put = Code.bare(Code.expression(Code.only(n.getBody()))); IVariableBinding each = n.getParameter().resolveBinding(); if (!on || !r.on(ID + ".mySuggestMapReplaceAll") || each == null || !isCall(put, "put", 2) || Code.argument(put, 0) == null) return true; boolean entries = isCall(over, "entrySet", 0); if (!entries && !isCall(over, "keySet", 0)) return true;
    Expression map = Code.receiver(over), key = Code.bare(Code.argument(put, 0)), value = Code.argument(put, 1); if (!Code.same(map, Code.receiver(put)) || !(entries ? isPart(key, each, "getKey") : Common.is(key, each))) return true; List<SimpleName> uses = Code.uses(value, each); ASTNode place = n.getParent(); Map<ASTNode, String> now = new LinkedHashMap<>();
    String k = entries ? ExpressionFunctions.free(place, "k", "key") : ExpressionFunctions.free(place, each.getName(), "k", "key"), v = ExpressionFunctions.free(place, "v", "value"); List<Expression> own = all(value, e -> !(e instanceof ParenthesizedExpression) && Code.same(e, map)), gets = all(value, e -> e instanceof MethodInvocation && isCall(e, "get", 1) && Code.same(Code.receiver(e), map) && Common.is(Code.argument(e, 0), each));
    if (entries) { for (SimpleName use : uses) { ASTNode part = Code.above(use); if (!(part instanceof Expression e) || !isPart(e, each, "getKey") && !isPart(e, each, "getValue")) return true; now.put(e, isPart(e, each, "getKey") ? k : v); } if (!own.isEmpty()) return true; }
    else { if (own.size() != gets.size()) return true; for (SimpleName use : uses) now.put(use, k); if (gets.size() == 1) now.put(gets.get(0), v); }
    if (!ExpressionFunctions.canMove(value) || !gets.containsAll(purity.effects(value))) return true; if (gets.size() == 1) now.remove(Code.bare(Code.argument(gets.get(0), 0)));
    texts.put(r.add(ID, n.getStartPosition(), n.getStartPosition() + 3, "'Map.replaceAll()' does what the loop does"), fix("replaceAll"), n, r.text(map) + ".replaceAll((" + k + ", " + v + ") -> " + functions.with(value, now) + ");"); return true;
  }
  private static boolean isPart(Expression e, IVariableBinding entry, String name) { return Code.bare(e) instanceof MethodInvocation m && m.getName().getIdentifier().equals(name) && m.arguments().isEmpty() && m.getExpression() != null && Common.is(m.getExpression(), entry); }
}
