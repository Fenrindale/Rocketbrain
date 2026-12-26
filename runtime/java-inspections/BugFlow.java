import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Follows one variable through the code that can change it and tells which constants it may hold at a place. Where the code gets too difficult the answer is "anything". The same way tells how a method ends when something is known about its parameters. */
final class BugFlow {
  /** The values that are possible, or with "others" everything but the named ones. "null" is a value too, "?" stands for no value yet. */
  record Values(boolean others, Set<String> names) {
    static final Values ANY = new Values(true, Set.of()), NONE = new Values(false, Set.of()), OBJECT = new Values(true, Set.of("null"));
    static Values only(String name) { return new Values(false, Set.of(name)); }
    boolean isNone() { return !others && names.isEmpty(); }
    boolean isOne() { return !others && names.size() == 1; }
    private static Set<String> joined(Set<String> a, Set<String> b) { Set<String> all = new LinkedHashSet<>(a); all.addAll(b); return all; }
    private static Set<String> common(Set<String> a, Set<String> b) { Set<String> all = new LinkedHashSet<>(a); all.retainAll(b); return all; }
    private static Set<String> left(Set<String> a, Set<String> b) { Set<String> all = new LinkedHashSet<>(a); all.removeAll(b); return all; }
    Values or(Values o) { return others ? new Values(true, o.others ? common(names, o.names) : left(names, o.names)) : o.others ? o.or(this) : new Values(false, joined(names, o.names)); }
    Values and(Values o) { return others ? o.others ? new Values(true, joined(names, o.names)) : new Values(false, left(o.names, names)) : new Values(false, o.others ? left(names, o.names) : common(names, o.names)); }
    Values without(String name) { return and(new Values(true, Set.of(name))); }
  }

  /** How a method ends: what it gives where, and whether something in it may throw an exception or can't be told. */
  private static final class Ends { final boolean isValue; final Map<Expression, Values> given = new LinkedHashMap<>(); final Set<ASTNode> failed = new LinkedHashSet<>(); boolean isLeft, isThrown, isUnsure; Ends(boolean value) { isValue = value; } }

  private final Report r; private final Map<Expression, Values> known; private final Map<String, Values> start; private final IVariableBinding v; private final Expression at;
  private Values state, found = Values.NONE; private Ends ends;
  /** What leaves a loop, a switch or a block before its end, and what a switch gives. */
  private final Map<ASTNode, Values> left = new HashMap<>(), next = new HashMap<>(), given = new HashMap<>();
  /** The variables that decided which of several values it is. Another question about them could know more than is kept here. */
  private final Set<String> deciding = new HashSet<>();
  private BugFlow(Report report, Map<Expression, Values> known, Map<String, Values> start, IVariableBinding variable, Expression place) { r = report; this.known = known; this.start = start; v = variable; at = place; state = v == null ? Values.ANY : start.getOrDefault(v.getKey(), Values.ANY); }

  /** The names of the constants an expression can have as its value, empty when that isn't known or when it could be null. */
  static Set<String> constants(Report r, Expression e) {
    Values all = new BugFlow(r, new HashMap<>(), Map.of(), null, null).eval(e, true).without("?"); return all.others || all.names.contains("null") ? Set.of() : all.names;
  }

  /** Where a method surely doesn't do what a clause of its contract says, with the values of its parameters at the start: the expressions it gives, its name when it should have thrown an exception, or what throws one instead of any value. */
  static List<ASTNode> broken(Report r, MethodDeclaration d, Map<String, Values> start, String result) {
    IVariableBinding first = null; for (Object one : d.parameters()) if (first == null && start.containsKey(((VariableDeclaration) one).resolveBinding().getKey())) first = ((VariableDeclaration) one).resolveBinding();
    BugFlow own = new BugFlow(r, new HashMap<>(), start, first, null); Ends ends = own.ends = new Ends(!result.equals("fail")); own.run(d.getBody()); if (!own.state.isNone()) own.leave(own.left, d); List<ASTNode> found = new ArrayList<>(); boolean fail = result.equals("fail"), left = ends.isLeft || own.left.containsKey(d);
    if (fail && own.left.containsKey(d) && !ends.isUnsure && !ends.isThrown) found.add(d.getName());
    if (!fail && !left && !(isOpen(d) && isFailure(r, d))) found.addAll(ends.failed);
    ends.given.forEach((place, value) -> { if (switch (result) { case "fail" -> true; case "null" -> value.and(Values.only("null")).isNone(); case "true", "false" -> value.and(Values.only(result)).isNone(); case "!null", "this", "new" -> value.equals(Values.only("null")); default -> false; }) found.add(place); });
    return found;
  }
  /** Whether a class below may do something else. */
  private static boolean isOpen(MethodDeclaration d) { int flags = d.resolveBinding().getModifiers(); return !d.isConstructor() && !Modifier.isStatic(flags) && !Modifier.isPrivate(flags) && !Modifier.isFinal(flags) && !Modifier.isFinal(d.resolveBinding().getDeclaringClass().getModifiers()); }
  /** Whether a method never comes to an end, whatever it is called with. */
  private static boolean isFailure(Report r, MethodDeclaration d) { BugFlow own = new BugFlow(r, new HashMap<>(), Map.of(), null, null); own.ends = new Ends(false); own.run(d.getBody()); return own.state.isNone() && !own.ends.isLeft && !own.left.containsKey(d); }
  private void unsure() { if (ends != null && !state.isNone()) ends.isUnsure = true; }
  private void thrown() { if (ends != null && !state.isNone()) ends.isThrown = true; }
  /** Once a variable that is null has been handed on to another one, or was equal to it, the original asks no longer what the method gives. */
  private void copied(IVariableBinding to, Expression value) { if (ends != null && ends.isValue && isNull(to, value) && !state.isNone()) quiet(); }
  private void equal(Expression one, Values a, Expression other, Values b) { if (ends != null && ends.isValue && !state.isNone() && !a.equals(b) && Code.variable(BugCode.inner(one)) != null && Code.variable(BugCode.inner(other)) != null && (isNull(null, one) || isNull(null, other))) quiet(); }
  private void quiet() { ends.isLeft = true; state = Values.NONE; }
  private boolean isNull(IVariableBinding to, Expression e) {
    e = BugCode.inner(e); if (e instanceof ConditionalExpression c) return isNull(to, c.getThenExpression()) && isNull(to, c.getElseExpression());
    return e instanceof SimpleName && Code.variable(e) instanceof IVariableBinding b && !b.getType().isPrimitive() && !b.isEqualTo(to) && (isIt(e) ? state : other(b, e)).equals(Values.only("null"));
  }
  /** Each value a method gives has its own place. */
  private void give(Expression e) {
    if (state.isNone()) return;
    if (e instanceof ParenthesizedExpression p) give(p.getExpression());
    else if (e instanceof ConditionalExpression c) { Values before = state; cond(c.getExpression(), true); give(c.getThenExpression()); state = before; cond(c.getExpression(), false); give(c.getElseExpression()); }
    else { Values value = eval(e, true); if (state.isNone()) return; ends.isLeft = true; if (!ends.isUnsure) ends.given.merge(e instanceof ArrayCreation c && c.getInitializer() != null ? c.getInitializer() : e, value, Values::or); }
  }

  // ---- expressions
  private Values eval(Expression e, boolean wanted) {
    if (e == null) return Values.ANY; if (ends != null && e.resolveUnboxing()) unsure(); Values value = of(e, wanted || e == at); if (e == at && !state.isNone()) found = found.or(value); return value;
  }
  private Values of(Expression e, boolean wanted) {
    if (e instanceof ParenthesizedExpression p) return eval(p.getExpression(), wanted);
    if (e instanceof CastExpression c) return eval(c.getExpression(), wanted);
    if (e instanceof NullLiteral) return Values.only("null"); Object constant = e.resolveConstantExpressionValue(); if (constant instanceof String s) return Values.only("\"" + s); if (constant instanceof Character c) return Values.only(String.valueOf((int) c)); if (constant != null) return constant instanceof Double || constant instanceof Float ? Values.OBJECT : Values.only(constant.toString());
    if (e instanceof Name || e instanceof FieldAccess) {
      IVariableBinding b = Code.variable(e); if (e instanceof FieldAccess f) eval(f.getExpression(), false); if (e instanceof FieldAccess f ? !(Code.bare(f.getExpression()) instanceof ThisExpression) : e instanceof QualifiedName q && q.getQualifier().resolveBinding() instanceof IVariableBinding) unsure(); if (b == null) return Values.ANY; if (isIt(e)) return state;
      return b.isEnumConstant() ? Values.only(Code.name(b.getDeclaringClass()) + "." + b.getName()) : wanted ? other(b, e) : Values.ANY;
    }
    if (e instanceof Assignment a) {
      boolean it = isIt(a.getLeftHandSide()); if (!it) eval(a.getLeftHandSide(), false); else if (isOnAllWays(a)) deciding.clear(); if (!it && v != null && v.isField() && v.isEqualTo(Code.variable(a.getLeftHandSide())) && !state.isNone()) state = Values.ANY; Values value = eval(a.getRightHandSide(), wanted || it);
      if (it && !state.isNone()) state = a.getOperator() == Assignment.Operator.ASSIGN ? value : Values.OBJECT; copied(Code.variable(a.getLeftHandSide()), a.getRightHandSide()); return a.getOperator() == Assignment.Operator.ASSIGN ? value : Values.OBJECT;
    }
    if (e instanceof ConditionalExpression c) {
      Values before = state; cond(c.getExpression(), true); Values yes = state.isNone() ? Values.NONE : eval(c.getThenExpression(), wanted), after = state;
      state = before; cond(c.getExpression(), false); Values no = state.isNone() ? Values.NONE : eval(c.getElseExpression(), wanted); decide(c.getExpression(), wanted && !yes.equals(no) || !after.equals(state)); state = state.or(after); return yes.or(no);
    }
    if (e instanceof SwitchExpression s) { choose(s, s.getExpression(), s.statements(), wanted); Values value = given.remove(s); return value == null ? Values.NONE : value; }
    if (isTest(e)) { Values before = state; cond(e, true); Values yes = state; state = before; cond(e, false); boolean no = !state.isNone(); state = state.or(yes); return no ? yes.isNone() ? Values.only("false") : Values.OBJECT : yes.isNone() ? Values.NONE : Values.only("true"); }
    if (e instanceof PostfixExpression p && isIt(p.getOperand()) || e instanceof PrefixExpression q && isIt(q.getOperand()) && Code.bare(q.getOperand()) instanceof Name n && Code.isWritten((SimpleName) (n instanceof QualifiedName w ? w.getName() : n))) { if (!state.isNone()) state = Values.OBJECT; return Values.OBJECT; }
    if (e instanceof LambdaExpression l) { later(l.getBody()); return Values.OBJECT; }
    if (e instanceof ClassInstanceCreation c) { thrown(); eval(c.getExpression(), false); for (Expression argument : BugCode.arguments(c)) eval(argument, false); if (c.getAnonymousClassDeclaration() != null) later(c.getAnonymousClassDeclaration()); called(c.resolveConstructorBinding()); return Values.OBJECT; }
    if (e instanceof MethodInvocation m) {
      unsure(); eval(m.getExpression(), false); boolean same = Code.calls(m, "java.util.Objects", "requireNonNull"); Values first = Values.ANY; for (Expression argument : BugCode.arguments(m)) { Values value = eval(argument, wanted && same); if (first == Values.ANY) first = value; }
      called(m.resolveMethodBinding()); return same ? first.without("null") : Values.ANY;
    }
    if (e instanceof ArrayAccess a) { unsure(); eval(a.getArray(), false); eval(a.getIndex(), false); return wanted && a.getIndex().resolveConstantExpressionValue() instanceof Integer i && i >= 0 ? item(a.getArray(), i) : Values.ANY; }
    for (Object p : e.structuralPropertiesForType()) { Object child = e.getStructuralProperty((StructuralPropertyDescriptor) p); for (Object one : child instanceof List<?> all ? all : child == null ? List.of() : List.of(child)) if (one instanceof Expression x) eval(x, false); }
    if (e instanceof SuperMethodInvocation m) { unsure(); called(m.resolveMethodBinding()); } return e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof ArrayCreation || e instanceof InfixExpression || Code.type(e) != null && Code.type(e).isPrimitive() ? Values.OBJECT : Values.ANY;
  }
  /** A field of another object is another variable. */
  private boolean isIt(Expression e) { e = Code.bare(e); IVariableBinding b = v == null ? null : Code.variable(e); return b != null && v.isEqualTo(b.getVariableDeclaration()) && (e instanceof SimpleName || e instanceof FieldAccess f && f.getExpression() instanceof ThisExpression); }
  /** An assignment in the block of the declaration: what was before is over, whatever it came from. */
  private boolean isOnAllWays(Assignment a) { ASTNode made = r.unit.findDeclaringNode(v), block = a.getParent().getParent(); return made instanceof VariableDeclarationFragment f && f.getParent().getParent() == block || made instanceof SingleVariableDeclaration p && p.getParent() instanceof MethodDeclaration m && m.getBody() == block; }
  private static boolean isTest(Expression e) { return e instanceof InfixExpression x && (Common.isChoice(x) || isEqual(x) || x.getOperator() == InfixExpression.Operator.NOT_EQUALS) || e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT || e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression; }
  private static boolean isEqual(InfixExpression x) { return x.getOperator() == InfixExpression.Operator.EQUALS; }
  /** Any call can change a field, only those into the library of Java hardly do. */
  private void called(IMethodBinding m) { if (v != null && v.isField() && !Modifier.isFinal(v.getModifiers()) && !state.isNone() && (m == null || !Code.name(m.getDeclaringClass()).startsWith("java."))) state = Values.ANY; }
  /** Code that runs at another time: what is known now still holds when the variable never changes. */
  private void later(ASTNode code) {
    Ends own = ends; ends = null; Values before = state; if (v == null || v.isField() || !BugCode.isSettled(r, v)) state = v == null ? before : Values.ANY;
    if (code instanceof Expression e) eval(e, false); else if (code instanceof Statement s) run(s);
    else for (Object member : code instanceof AbstractTypeDeclaration t ? t.bodyDeclarations() : ((AnonymousClassDeclaration) code).bodyDeclarations()) { Values now = state; if (member instanceof MethodDeclaration m && m.getBody() != null) run(m.getBody()); else if (member instanceof FieldDeclaration f) for (Object one : f.fragments()) eval(((VariableDeclaration) one).getInitializer(), false); state = now; }
    state = before; ends = own;
  }
  private Values item(Expression array, int i) {
    if (Code.bare(array) instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding b && BugCode.isSettled(r, b) && BugCode.declaration(r, b) instanceof VariableDeclaration d && d.getInitializer() != null) { for (SimpleName use : Code.uses(d.getRoot(), b)) if (use.getParent() instanceof ArrayAccess a && Code.outmost(a).getParent() instanceof Assignment) return Values.ANY; return item(d.getInitializer(), i); }
    ArrayInitializer all = i >= 0 && !(array.getParent() instanceof VariableDeclaration) ? null : Code.bare(array) instanceof ArrayInitializer own ? own : Code.bare(array) instanceof ArrayCreation c ? c.getInitializer() : null; if (all == null) return Values.ANY;
    if (i >= 0) return i < all.expressions().size() ? eval((Expression) all.expressions().get(i), true) : Values.ANY; return each(all.expressions());
  }
  /** What a loop over these takes: only one value is worth to be known. */
  private Values each(List<?> items) { Values all = Values.NONE; for (Object item : items) all = all.or(eval((Expression) item, true)); return all.isOne() ? all : Values.ANY; }
  private Values items(Expression e) { return Code.calls(Code.bare(e), "java.util.List", "of") || Code.calls(Code.bare(e), "java.util.Arrays", "asList") ? each(((MethodInvocation) Code.bare(e)).arguments()) : item(e, -1); }

  /** Another variable: its own way through the same code. */
  private Values other(IVariableBinding b, Expression place) {
    Values value = known.get(place); if (value != null) return value; known.put(place, Values.ANY);
    ASTNode made = b.isField() ? null : r.unit.findDeclaringNode(b.getVariableDeclaration()), body = place; if (!b.isField() && made == null || b.isField() && Modifier.isFinal(b.getModifiers()) && hasValue(b)) return Values.ANY;
    while (body != null && !(body instanceof BodyDeclaration && (made == null || isInside(made, body)))) body = body.getParent(); if (body == null) return Values.ANY;
    BugFlow own = new BugFlow(r, known, start, b.getVariableDeclaration(), place);
    if (body instanceof MethodDeclaration m && m.getBody() != null) own.run(m.getBody()); else if (body instanceof Initializer i) own.run(i.getBody()); else if (body instanceof FieldDeclaration f) for (Object one : f.fragments()) own.eval(((VariableDeclaration) one).getInitializer(), false); else return Values.ANY;
    value = own.found; known.put(place, value); return value;
  }
  private static boolean isInside(ASTNode n, ASTNode of) { while (n != null && n != of) n = n.getParent(); return n != null; }
  private boolean hasValue(IVariableBinding b) { VariableDeclaration d = BugCode.declaration(r, b.getVariableDeclaration()); return d == null || d.getInitializer() != null; }

  // ---- conditions
  private void cond(Expression e, boolean holds) {
    e = Code.bare(e); if (state.isNone()) return;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { cond(p.getOperand(), !holds); return; }
    if (e instanceof InfixExpression x && Common.isChoice(x)) {
      if (holds == (x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND)) { for (Expression part : BugCode.operands(x)) cond(part, holds); return; }
      Values all = Values.NONE; for (Expression part : BugCode.operands(x)) { Values here = state; cond(part, holds); all = all.or(state); state = here; cond(part, !holds); } state = all; return;
    }
    if (e.resolveConstantExpressionValue() instanceof Boolean b) { if (b != holds) state = Values.NONE; return; }
    if (v != null && !deciding.isEmpty() && variables(e).stream().anyMatch(b -> deciding.contains(b.getVariableDeclaration().getKey()))) state = Values.ANY;
    if (e instanceof InfixExpression x && isTest(x)) { compare(x.getLeftOperand(), x.getRightOperand(), holds == isEqual(x)); return; }
    if (e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression) { Expression of = e instanceof InstanceofExpression i ? i.getLeftOperand() : ((PatternInstanceofExpression) e).getLeftOperand(); Values value = eval(of, !start.isEmpty()); if (holds && isIt(of)) state = state.without("null"); else if (holds && value.equals(Values.only("null"))) state = Values.NONE; return; }
    if (e instanceof MethodInvocation m && m.getName().getIdentifier().equals("equals") && m.arguments().size() == 1 && m.getExpression() != null && Code.type(m.getExpression()) != null && Code.type(m.getExpression()).isEnum()) { compare(m.getExpression(), (Expression) m.arguments().get(0), holds); return; }
    if (v != null && e instanceof SimpleName && Code.variable(e) instanceof IVariableBinding b && BugCode.isSettled(r, b) && BugCode.isSettled(r, v) && BugCode.declaration(r, b) instanceof VariableDeclaration d && d.getInitializer() != null) { cond(d.getInitializer(), holds); return; }
    Values own = Values.only(String.valueOf(holds)), value = eval(e, !start.isEmpty()); if (isIt(e)) state = state.and(own); else if (value.and(own).isNone()) state = Values.NONE;
  }
  private void compare(Expression one, Expression other, boolean same) {
    boolean first = isIt(BugCode.inner(one)), it = first || isIt(BugCode.inner(other)), ask = it || !start.isEmpty(); Values a = eval(one, ask), b = eval(other, ask), value = first ? b : a; if (state.isNone()) return;
    if (same ? a.and(b).isNone() : a.isOne() && a.equals(b)) { state = Values.NONE; return; } if (same) equal(one, a, other, b); if (!it || state.isNone()) return;
    if (same) state = state.and(value); else if (value.isOne()) state = state.without(value.names.iterator().next());
  }
  /** Remembers what a choice depends on. */
  private void decide(Expression test, boolean differs) { if (differs) for (IVariableBinding b : variables(test)) if (v == null || !v.isEqualTo(b.getVariableDeclaration())) deciding.add(b.getVariableDeclaration().getKey()); }
  private static List<IVariableBinding> variables(Expression e) { List<IVariableBinding> all = new ArrayList<>(); e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding b) all.add(b); return true; } }); return all; }

  // ---- statements
  /** Behind a statement that doesn't change the variable and always goes on, the same is possible as before it. */
  private void run(Statement s) { Values before = state; step(s); if (v != null && !v.isField() && !before.others && state.others && !BugCode.isWrittenIn(s, v) && !isLeft(s)) state = before; }
  private static boolean isLeft(Statement s) { boolean[] found = { false }; s.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { found[0] |= n instanceof ReturnStatement || n instanceof ThrowStatement || n instanceof BreakStatement || n instanceof ContinueStatement || n instanceof YieldStatement; return !found[0]; } }); return found[0]; }
  private void step(Statement s) {
    if (s instanceof Block b) for (Object one : b.statements()) run((Statement) one);
    else if (s instanceof ExpressionStatement x) eval(x.getExpression(), false);
    else if (s instanceof VariableDeclarationStatement d) declare(d.fragments());
    else if (s instanceof IfStatement i) {
      Values before = state; cond(i.getExpression(), true); run(i.getThenStatement()); Values yes = state; state = before; cond(i.getExpression(), false); if (i.getElseStatement() != null) run(i.getElseStatement());
      decide(i.getExpression(), !yes.equals(state) && !yes.isNone() && !state.isNone()); state = state.or(yes);
    }
    else if (s instanceof WhileStatement w) loop(w, w.getExpression(), true, w.getBody(), List.of(), null);
    else if (s instanceof DoStatement d) loop(d, d.getExpression(), false, d.getBody(), List.of(), null);
    else if (s instanceof ForStatement f) { for (Object one : f.initializers()) if (one instanceof VariableDeclarationExpression d) declare(d.fragments()); else eval((Expression) one, false); loop(f, f.getExpression(), true, f.getBody(), f.updaters(), null); }
    else if (s instanceof EnhancedForStatement f) { if (!(Code.bare(f.getExpression()) instanceof ArrayCreation)) unsure(); eval(f.getExpression(), false); loop(f, null, true, f.getBody(), List.of(), f); }
    else if (s instanceof SwitchStatement w) choose(w, w.getExpression(), w.statements(), false);
    else if (s instanceof LabeledStatement l) { run(l.getBody()); state = state.or(taken(left, l)); }
    else if (s instanceof ReturnStatement t) { if (ends == null) eval(t.getExpression(), false); else if (t.getExpression() != null) give(t.getExpression()); else leave(left, Code.around(t, MethodDeclaration.class)); state = Values.NONE; }
    else if (s instanceof ThrowStatement t) { thrown(); if (ends != null && !state.isNone()) ends.failed.add(t); eval(t.getExpression(), false); state = Values.NONE; }
    else if (s instanceof YieldStatement y) { ASTNode of = Code.around(y, SwitchExpression.class); Values value = eval(y.getExpression(), true); if (!state.isNone()) { given.merge(of, value, Values::or); leave(left, of); } }
    else if (s instanceof BreakStatement b) leave(left, target(b, b.getLabel()));
    else if (s instanceof ContinueStatement c) leave(next, target(c, c.getLabel()));
    else if (s instanceof TypeDeclarationStatement t) later(t.getDeclaration());
    else if (s instanceof AssertStatement a) { thrown(); eval(a.getMessage(), false); cond(a.getExpression(), true); }
    else if (s instanceof SynchronizedStatement y) { if (!(Code.bare(y.getExpression()) instanceof ThisExpression)) unsure(); eval(y.getExpression(), false); run(y.getBody()); }
    else if (s instanceof TryStatement t) attempt(t);
    else if (s instanceof ConstructorInvocation || s instanceof SuperConstructorInvocation) { unsure(); for (Expression argument : BugCode.arguments(s)) eval(argument, false); called(null); }
  }
  private void declare(List<?> fragments) { for (Object one : fragments) { VariableDeclaration d = (VariableDeclaration) one; fresh(d.resolveBinding()); boolean it = v != null && v.isEqualTo(d.resolveBinding()); Values value = eval(d.getInitializer(), it); if (it && !state.isNone()) state = d.getInitializer() == null ? Values.only("?") : value; if (d.getInitializer() != null) copied(d.resolveBinding(), d.getInitializer()); } }
  /** Where a break or continue goes to. */
  private static ASTNode target(Statement jump, SimpleName label) {
    for (ASTNode up = jump.getParent(); up != null; up = up.getParent()) if (label != null ? up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier()) : Code.isLoop(up) || jump instanceof BreakStatement && up instanceof SwitchStatement) return up instanceof LabeledStatement l && jump instanceof ContinueStatement ? l.getBody() : up;
    return jump;
  }
  /** A variable with a new value says nothing about earlier choices any more. */
  private void fresh(IVariableBinding b) { if (b != null) deciding.remove(b.getVariableDeclaration().getKey()); }
  private static Values taken(Map<ASTNode, Values> from, ASTNode n) { Values value = from.remove(n); return value == null ? Values.NONE : value; }
  private void leave(Map<ASTNode, Values> to, ASTNode n) { if (!state.isNone()) to.merge(n, state, Values::or); state = Values.NONE; }
  private void loop(Statement s, Expression test, boolean first, Statement body, List<?> updaters, EnhancedForStatement each) {
    Values entry = state, head = state; boolean endless = test == null && each == null, own = each != null && v != null && v.isEqualTo(each.getParameter().resolveBinding());
    for (int turn = 0; turn < 20; turn++) {
      state = head; if (each != null) fresh(each.getParameter().resolveBinding()); if (first && test != null) cond(test, true); if (own && !state.isNone()) state = items(each.getExpression()); run(body); state = state.or(taken(next, s)); for (Object one : updaters) { eval((Expression) one, false); variables((Expression) one).forEach(this::fresh); }
      Values end = state; if (!first) cond(test, true); Values joined = head.or(state); if (!first) state = end; if (joined.equals(head)) break; head = joined;
    }
    // A condition that never changes is asked once.
    if (first && !endless) { state = test != null && isFixed(test) ? entry : head; if (test != null) cond(test, false); } else if (!first) cond(test, false); else state = Values.NONE; state = state.or(taken(left, s));
  }
  private boolean isFixed(Expression test) { return !(test.resolveConstantExpressionValue() instanceof Boolean) && Code.bare(test) instanceof SimpleName n && BugCode.isSettled(r, Code.variable(n)); }
  private void choose(ASTNode s, Expression selector, List<?> statements, boolean wanted) {
    if (Code.type(selector) == null || !Code.type(selector).isPrimitive()) unsure();
    boolean it = isIt(BugCode.inner(selector)); eval(selector, false); if (state.isNone()) return; Values rest = it && statements.stream().noneMatch(one -> one instanceof SwitchCase c && c.expressions().stream().anyMatch(NullLiteral.class::isInstance)) ? state.without("null") : state, whole = rest; boolean open = true;
    for (Object one : statements) if (it && one instanceof SwitchCase c) for (Object label : c.expressions()) { Values value = label(selector, label); if (value.isOne()) rest = rest.without(value.names.iterator().next()); }
    state = Values.NONE; Values before = null;
    for (Object one : statements) {
      if (one instanceof SwitchCase c) {
        Values in = Values.NONE; if (c.isDefault()) in = rest;
        for (Object label : c.expressions()) { Values value = it ? label(selector, label) : Values.ANY; in = in.or(label instanceof CaseDefaultExpression ? rest : value.isOne() ? whole.and(value) : whole); if (label instanceof CaseDefaultExpression) open = false; }
        if (c.isDefault()) open = false; if (c.isSwitchLabeledRule()) { if (!state.isNone()) leave(left, s); state = in; } else state = state.or(in); continue;
      }
      if (s instanceof SwitchExpression && one instanceof ExpressionStatement x) { Values value = eval(x.getExpression(), wanted); if (!state.isNone()) { given.merge(s, value, Values::or); leave(left, s); } } else run((Statement) one);
    }
    if (s instanceof SwitchStatement && open) state = state.or(rest); state = state.or(taken(left, s)); decide(selector, wanted || v != null && BugCode.isWrittenIn(s, v));
  }
  private Values label(Expression selector, Object label) { return label instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding b && b.isEnumConstant() ? Values.only(Code.name(b.getDeclaringClass()) + "." + b.getName()) : label instanceof Expression e && !(e instanceof CaseDefaultExpression) ? eval(e, false) : Values.ANY; }
  /** Where a try ends early nobody knows how much of it was done. */
  private void attempt(TryStatement t) {
    if (!t.resources().isEmpty()) unsure();
    Values before = state; for (Object one : t.resources()) if (one instanceof VariableDeclarationExpression d) declare(d.fragments()); else eval((Expression) one, false);
    run(t.getBody()); Values out = state, early = v != null && BugCode.isWrittenIn(t.getBody(), v) ? Values.ANY : before; boolean unsure = early == Values.ANY;
    // An assignment throws nothing: what it has ended is over in front of the first call.
    if (ends != null && ends.isValue && !t.getBody().statements().isEmpty() && t.getBody().statements().get(0) instanceof Statement first && (first instanceof ExpressionStatement || first instanceof VariableDeclarationStatement)) { state = before; run(first); if (state.isNone()) early = state; }
    for (Object one : t.catchClauses()) { state = early; run(((CatchClause) one).getBody()); out = out.or(state); unsure |= v != null && BugCode.isWrittenIn(((CatchClause) one).getBody(), v); }
    if (t.getFinally() != null) { state = unsure ? Values.ANY : before; run(t.getFinally()); state = out; run(t.getFinally()); } else state = out;
  }
}
