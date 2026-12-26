import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** OptionalToIf: a whole chain of an Optional that is made for one value, written as conditions. */
final class LayoutOptionalChains {
  private static final String NAME = "Replace Optional chain with if statements", NOTHING = "throw new ~java.util.NoSuchElementException(\"No value present\");";
  private static final Set<String> ENDS = Set.of("orElse/1", "orElseGet/1", "orElseThrow/0", "orElseThrow/1", "get/0", "ifPresent/1", "ifPresentOrElse/2", "isPresent/0", "isEmpty/0"), STEPS = Set.of("map", "filter", "flatMap", "or"), SOURCES = Set.of("of", "ofNullable", "empty");
  private final Report r; private final LayoutHelp h; private LayoutCall c; private LayoutCall.Body front; private int tests; private boolean isOdd;
  LayoutOptionalChains(LayoutHelp help) { h = help; r = h.r; }

  private static boolean isOptional(ITypeBinding t) { return t != null && Code.name(t).matches("java\\.util\\.Optional(Int|Long|Double)?"); }
  /** The calls from the source on; null when the source is another Optional or a step isn't known. */
  private static List<MethodInvocation> chain(Expression whole) {
    if (!(Code.bare(whole) instanceof MethodInvocation m) || m.resolveMethodBinding() == null || !isOptional(m.resolveMethodBinding().getDeclaringClass())) return null; String name = m.getName().getIdentifier();
    if (Modifier.isStatic(m.resolveMethodBinding().getModifiers())) return SOURCES.contains(name) ? new ArrayList<>(List.of(m)) : null; if (!STEPS.contains(name) || m.getExpression() == null || !LayoutCall.isSingle(first(m)) || !(Code.bare(first(m)) instanceof LambdaExpression) && !LayoutStreams.isKnown(first(m))) return null;
    if ((name.equals("flatMap") || name.equals("or")) && inner(m) == null) return null; List<MethodInvocation> all = chain(m.getExpression()); if (all != null) all.add(m); return all;
  }
  /** The chain a function gives. */
  private static List<MethodInvocation> inner(MethodInvocation m) { return Code.bare(first(m)) instanceof LambdaExpression l && LayoutCall.only(l) != null ? chain(LayoutCall.only(l)) : null; }
  private static Expression first(MethodInvocation m) { return m.arguments().isEmpty() ? null : (Expression) m.arguments().get(0); }

  void check(MethodInvocation end) {
    String name = end.getName().getIdentifier(); if (!ENDS.contains(name + "/" + end.arguments().size()) || end.getExpression() == null || end.resolveMethodBinding() == null || !isOptional(end.resolveMethodBinding().getDeclaringClass())) return; List<MethodInvocation> all = chain(end.getExpression()); if (all == null) return;
    Expression whole = end; while (whole.getParent() instanceof ParenthesizedExpression p) whole = p; ASTNode up = whole.getParent(); boolean isValue = !name.startsWith("ifPresent"); Statement place = null;
    if (up instanceof ReturnStatement s) place = s; else if (up instanceof YieldStatement s && s.isImplicit()) { if (s.getParent() instanceof SwitchExpression) { report(end); return; } place = s; } else if (up instanceof ExpressionStatement s) place = s; else if (up instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.variable(a.getLeftHandSide()) != null && !Modifier.isFinal(Code.variable(a.getLeftHandSide()).getModifiers()) && (a.getParent() instanceof ExpressionStatement || a.getParent() instanceof YieldStatement s && s.isImplicit() && s.getParent() instanceof SwitchStatement)) place = (Statement) a.getParent();
    else if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.fragments().size() == 1) place = s; else if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationExpression d && d.fragments().size() == 1 && d.getParent() instanceof ForStatement s && s.initializers().contains(d)) { report(end); return; }
    if (place == null || !isValue && !(up instanceof ExpressionStatement) && !(up instanceof YieldStatement)) return; if (name.matches("orElseGet|orElseThrow") && !end.arguments().isEmpty() && !LayoutStreams.isValue(first(end))) return; for (Object f : end.arguments()) if (!isValue && !LayoutCall.isOpen((Expression) f, false) && (Code.bare((Expression) f) instanceof LambdaExpression || Code.bare((Expression) f) instanceof MethodReference || !LayoutStreams.isKnown((Expression) f))) return;
    Report.Problem p = report(end); String code = written(place, up, end, name, all); if (code == null || isOdd || c.isOdd) return; int from = place.getStartPosition(), to = Code.end(place), at = 0, kept[] = new int[c.kept.size() * 2]; for (ASTNode n : c.kept) { kept[at++] = n.getStartPosition(); kept[at++] = Code.end(n); }
    if (place.getParent() instanceof LabeledStatement || place.getParent() instanceof SwitchStatement s && s.statements().indexOf(place) > 0 && s.statements().get(s.statements().indexOf(place) - 1) instanceof SwitchCase rule && rule.isSwitchLabeledRule() || !(place.getParent() instanceof Block) && !(place.getParent() instanceof SwitchStatement) && !(place.getParent() instanceof SwitchExpression)) code = h.block(Intentions.moved(code, h.indent(place), h.indent(place) + h.step()), h.indent(place));
    h.before(p, NAME, place, h.lost(from, to, kept)); p.fix(NAME, from, to, code);
  }
  private Report.Problem report(MethodInvocation end) { return r.add("OptionalToIf", end, "The chain ending in '" + end.getName().getIdentifier() + "()' can be written as conditions"); }

  /** A function that has to be made first gets a variable: the one of the last step comes first. */
  private void store(Expression f, String usual) { c.isBehind = front == null; String code = c.store(f, usual); c.isBehind = false; if (code != null && front == null) c.line(code, false); else if (code != null) LayoutCall.first(front, List.of(code)); }
  /** The statements for the chain; null where they can't be written. */
  private String written(Statement place, ASTNode up, MethodInvocation end, String name, List<MethodInvocation> all) {
    c = new LayoutCall(h, place); front = null; tests = 0; isOdd = false; forget(all); for (Object f : end.arguments()) c.forget((Expression) f, !name.startsWith("ifPresent"));
    String before, after = ";", target = null; ITypeBinding type = Code.type(end); if (type == null) return null; boolean isReturn = up instanceof ReturnStatement, isLater = false; Expression value = first(end);
    if (up instanceof VariableDeclarationFragment f) { VariableDeclarationStatement s = (VariableDeclarationStatement) place; if (!f.extraDimensions().isEmpty()) return null; target = f.getName().getIdentifier(); isLater = Modifier.isFinal(s.getModifiers()) || isKept(f); ITypeBinding own = s.getType().resolveBinding(); before = r.text(place.getStartPosition(), Code.end(s.getType())) + " " + target + " = "; if (s.getType().isVar() && !isLater) { if (!LayoutTypes.isNamed(own)) return null; if (value == null || !own.isEqualTo(Code.type(value))) before = LayoutTypes.text(own, place) + " " + target + " = "; } }
    else if (up instanceof Assignment a) { Expression left = Code.bare(a.getLeftHandSide()); IVariableBinding v = Code.variable(left); target = left instanceof FieldAccess f && f.getExpression() instanceof ThisExpression t && t.getQualifier() == null && !Code.isTaken(place, f.getName().getIdentifier()) ? f.getName().getIdentifier() : r.text(left); c.kept.add(left); before = target + " = "; isLater = !(left instanceof SimpleName) && !target.matches("[\\w.]+") || uses(all, end, v); }
    else before = isReturn ? "return " : "";
    boolean isSwitch = name.equals("isPresent") || name.equals("isEmpty"); String none = null; LayoutCall.Value other = null; boolean isAsked = name.equals("orElseGet") && !(Code.bare(value) instanceof LambdaExpression l && LayoutCall.only(l) != null && LayoutPure.isIdleValue(h, LayoutCall.only(l)) && LayoutPure.isSettled(LayoutCall.only(l)) || Code.bare(value) instanceof MethodReference m && (m instanceof CreationReference || m.resolveMethodBinding() != null && LayoutPure.isOwn(m.resolveMethodBinding().getMethodDeclaration())) && LayoutPure.isIdle(m.resolveMethodBinding(), m));
    if (name.equals("orElse")) other = c.value(value, type); else if (name.equals("orElseGet")) { if (isAsked) store(value, "supplier"); other = c.call(value, type); } if (other != null) none = other.code(); if (isSwitch) none = String.valueOf(name.equals("isEmpty"));

    if (name.equals("orElseThrow") || name.equals("get")) {
      if (value != null) store(value, "exceptionSupplier"); String leave = value == null ? NOTHING : "throw " + c.call(value, null).code() + ";"; c.guard(leave); LayoutCall.Value v = through(all, null, !isReturn); if (v == null) { c.line(leave); return c.written(h.indent(place)); } if (!before.isEmpty()) c.line(before + v.code() + after); return c.written(h.indent(place));
    }
    if (name.equals("ifPresent")) { store(value, "action"); LayoutCall.Value v = through(all, value, true); if (v != null) c.run(value, v); return c.written(h.indent(place)); }
    if (name.equals("ifPresentOrElse")) {
      ITypeBinding of = held(end.getExpression()); if (!LayoutTypes.isNamed(of) || of.isPrimitive()) return null; store((Expression) end.arguments().get(1), "emptyAction"); store(value, "action"); String own = c.fresh(LayoutCall.parameter(value, 0), "result"); c.moving.add(own); c.declare(of, own, "null"); LayoutCall.Value v = through(all, null, true); if (v != null) c.line(own + " = " + v.code() + ";"); c.at = c.top;
      c.open("if (" + own + " == null)"); c.run((Expression) end.arguments().get(1)); c.at = c.top; c.open("else"); c.run(value, LayoutCall.named(own, of, true)); return c.written(h.indent(place));
    }
    if (before.isEmpty()) { through(all, null, true); return c.written(h.indent(place)); }
    if (isReturn && !isAsked) { LayoutCall.Value v = through(all, null, isSwitch); if (v != null) c.line("return " + (isSwitch ? String.valueOf(name.equals("isPresent")) : v.code()) + ";"); c.at = c.top; if (tests > 0 || v == null) c.line("return " + none + ";"); return c.written(h.indent(place)); }
    String own = target; if (isLater || isAsked) { ITypeBinding of = isSwitch || type.isPrimitive() ? type : held(end.getExpression()); if (!LayoutTypes.isNamed(of)) return null; own = c.fresh("result"); c.declare(of, own, isAsked ? "null" : none); } else c.line(before + none + ";");
    LayoutCall.Value v = through(all, null, true); if (v != null) c.line(own + " = " + (isSwitch ? String.valueOf(name.equals("isPresent")) : v.code()) + ";"); c.at = c.top; if (isAsked) { c.test(own + " == null", 9, null, 0); c.line(own + " = " + none + ";"); c.at = c.top; } if (isLater || isAsked) c.line(before + own + ";"); return c.written(h.indent(place));
  }
  /** Whether a lambda or a class inside uses a variable, which then can't get a second value. */
  static boolean isKept(VariableDeclarationFragment f) { boolean[] found = { false }; ASTNode in = f.getParent().getParent(); in.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n != f.getName() && f.resolveBinding() != null && f.resolveBinding().isEqualTo(n.resolveBinding())) for (ASTNode up = n; up != in; up = up.getParent()) found[0] |= up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration || up instanceof TypeDeclarationStatement; return !found[0]; } }); return found[0]; }
  private static boolean uses(List<MethodInvocation> all, MethodInvocation end, IVariableBinding v) { boolean[] found = { false }; ASTVisitor look = new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= v.isEqualTo(n.resolveBinding()); return !found[0]; } }; end.getExpression().accept(look); return found[0]; }
  private void forget(List<MethodInvocation> all) { for (MethodInvocation m : all) { boolean isChain = m.getName().getIdentifier().equals("flatMap") || m.getName().getIdentifier().equals("or"); if (STEPS.contains(m.getName().getIdentifier())) c.forget(first(m), true); if (isChain) forget(inner(m)); } }
  /** The type of the value in an Optional. */
  private static ITypeBinding held(Expression e) { ITypeBinding t = Code.type(e); ITypeBinding[] own = t.getTypeArguments(); return own.length == 1 ? LayoutStreams.bound(own[0]) : null; }

  private void something(LayoutCall.Value v) { tests++; c.something(v); }
  /** Lines for the steps of a chain; the value behind them, null when there is none. "next" is what is called with it, isNamed asks for a name. */
  private LayoutCall.Value through(List<MethodInvocation> all, Expression next, boolean isNamed) {
    if (front == null) front = c.group(); int last = all.size() - 1, begin = tests; while (last > 0 && !all.get(last).getName().getIdentifier().equals("or")) last--; LayoutCall.Value v; int from = last + 1;
    if (last > 0) {
      ITypeBinding type = held(all.get(last)); if (!LayoutTypes.isNamed(type)) { isOdd = true; return null; } LayoutCall.Body outer = c.at; List<String> usual = new ArrayList<>(LayoutTypes.names(type)); usual.add(0, parameter(all, last + 1, next)); String name = c.held(usual.toArray(new String[0])), before = c.guard(null); c.moving.add(name); c.declare(type, name, "null"); LayoutCall.Value a = through(all.subList(0, last), null, true); if (a != null) c.line(name + " = " + a.code() + ";"); c.at = outer;
      tests++; c.test(name + " == null", 9, null, 0); int known = tests; LayoutCall.Value b = through(inner(all.get(last)), null, true); if (b != null) c.line(name + " = " + b.code() + ";"); boolean isSome = b != null && tests == known; c.at = outer; tests = isSome ? begin : tests; c.guard(before); v = LayoutCall.named(name, type, isSome); if (!isSome) something(v);
    } else {
      MethodInvocation m = all.get(0); String name = m.getName().getIdentifier(); if (name.equals("empty")) return null; Expression x = first(m); ITypeBinding type = held(m); if (type == null) type = Code.type(x); v = c.value(x, type); if (!v.isNamed() && (all.size() > 1 || isNamed || !v.isSome())) { if (!LayoutTypes.isNamed(type)) { isOdd = true; return null; } v = c.name(v, parameter(all, 1, next), x, "value"); }
      if (!v.isSome()) { if (name.equals("of")) { String before = c.guard("throw new NullPointerException();"); c.something(v); c.guard(before); } else something(v); v = new LayoutCall.Value(v.code(), v.rank(), v.type(), true, true); }
    }
    for (int i = from == 0 ? 1 : from; i <= all.size() - 1; i++) {
      MethodInvocation m = all.get(i); Expression f = first(m); String name = m.getName().getIdentifier(); v = c.own(v, f, 0); if (name.equals("filter")) { tests++; Expression is = f; while (LayoutCall.turned(is) != null) is = LayoutCall.turned(is); store(is, is == f ? "predicate" : "target"); c.test(f, v); continue; }
      if (name.equals("flatMap")) { c.give((LambdaExpression) Code.bare(f), v); v = through(inner(m), i == all.size() - 1 ? next : first(all.get(i + 1)), isNamed || i < all.size() - 1); if (v == null) return null; continue; }
      ITypeBinding type = held(m); store(f, "mapper"); v = c.call(f, type, v); boolean isLast = i == all.size() - 1; if (Code.bare(f) instanceof LambdaExpression l && LayoutCall.only(l) != null && Code.variable(Code.bare(LayoutCall.only(l))) instanceof IVariableBinding x && x.isField()) v = new LayoutCall.Value(v.code(), v.rank(), v.type(), false, v.isSome()); if (!v.isNamed() && (!isLast || isNamed || !v.isSome())) { if (!LayoutTypes.isNamed(type)) { isOdd = true; return null; } v = c.name(v, parameter(all, i + 1, next), LayoutCall.written(f), null); } if (!v.isSome()) { something(v); v = new LayoutCall.Value(v.code(), v.rank(), v.type(), true, true); }
    }
    return v;
  }
  /** The name the next function has for the value. */
  private static String parameter(List<MethodInvocation> all, int at, Expression next) { if (at >= all.size()) return LayoutCall.parameter(next, 0); MethodInvocation m = all.get(at); return m.getName().getIdentifier().equals("or") ? null : LayoutCall.parameter(first(m), 0); }
}
