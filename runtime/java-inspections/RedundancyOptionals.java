import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Chains of calls on an Optional that a shorter one replaces. */
final class RedundancyOptionals {
  private final Report r; private final RedundancyCode code; private static final String ID = "SimplifyOptionalCallChains", OPTIONAL = "java.util.Optional";
  RedundancyOptionals(RedundancyCode code) { this.code = code; r = code.r; }

  /** !optional.isPresent() */
  void not(PrefixExpression n) {
    if (!r.on(ID) || r.level < 11 || n.getOperator() != PrefixExpression.Operator.NOT || !(Code.bare(n.getOperand()) instanceof MethodInvocation m) || !m.arguments().isEmpty() || !Code.is(RedundancyCode.owner(m), OPTIONAL, "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble")) return;
    String to = RedundancyCode.name(m).equals("isPresent") ? "isEmpty" : RedundancyCode.name(m).equals("isEmpty") ? "isPresent" : null; if (to != null) code.swap(r.add(ID, m.getName(), "'" + to + "()' says this without '!'"), "Replace with '" + to + "()'", n, r.text(m.getExpression()) + "." + to + "()", m.getExpression());
  }
  void chain(MethodInvocation n) {
    String name = RedundancyCode.name(n); if (!r.on(ID) || n.getExpression() == null || n.arguments().size() > 1 || !Code.is(RedundancyCode.owner(n), OPTIONAL) || !(name.equals("orElse") || name.equals("orElseGet") || name.equals("get"))) return;
    if (wrapped(n, name) || name.equals("get") || checked(n) || spare(n)) return; if (Code.bare(n.getExpression()) instanceof MethodInvocation map && RedundancyCode.name(map).equals("map") && Code.is(RedundancyCode.owner(map), OPTIONAL) && map.arguments().size() == 1) mapped(n, map, (Expression) map.arguments().get(0));
  }
  /** Optional.ofNullable(optional.orElse(null)), Optional.of(optional.get()) */
  private boolean wrapped(MethodInvocation n, String name) {
    if (!(Code.above(n) instanceof MethodInvocation up) || Code.type(up) == null || !Code.type(up).isEqualTo(Code.type(n.getExpression()))) return false; boolean open = RedundancyCode.isStatic(up, OPTIONAL, "ofNullable", 1);
    if (name.equals("get") ? !open && !RedundancyCode.isStatic(up, OPTIONAL, "of", 1) || !isThere(n) : !open || !name.equals("orElse") || !Code.isNull((Expression) n.arguments().get(0))) return false;
    Report.Problem problem = r.add(ID, n.getName(), "The Optional is unwrapped only to be wrapped again"); if (!(Code.outmost(up).getParent() instanceof ExpressionStatement)) code.swap(problem, "Unwrap", up, r.text(n.getExpression()), n.getExpression()); return true;
  }
  /** Whether the Optional in a variable has a value for sure where get() asks for it. */
  private boolean isThere(MethodInvocation get) {
    IVariableBinding v = Code.variable(get.getExpression()); BodyDeclaration body = Code.around(get, BodyDeclaration.class); if (v == null || body == null || v.isField() && Code.own(get.getExpression()) == null) return false;
    if (RedundancyCasts.known(get, (condition, holds) -> says(condition, v, holds) && !RedundancyCasts.isChanged(body, v, condition, get, true) && (!v.isField() || RedundancyCasts.isQuiet(body, condition, get)))) return true; if (v.isField()) return false;
    List<Expression> given = new ArrayList<>(); if (r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d && RedundancyCode.isStatic(d.getInitializer(), OPTIONAL, "of", 1)) given.add(d.getInitializer());
    for (SimpleName use : Code.uses(body, v)) if (use.getStartPosition() < get.getStartPosition()) {
      ASTNode at = Code.outmost(use), up = at.getParent(); if (up instanceof Assignment a && a.getLeftHandSide() == at && RedundancyCode.isStatic(a.getRightHandSide(), OPTIONAL, "of", 1)) given.add(a.getRightHandSide());
      if (up instanceof MethodInvocation m && m.getExpression() == at && (RedundancyCode.name(m).equals("get") || RedundancyCode.name(m).equals("orElseThrow"))) given.add(m);
    } return given.stream().anyMatch(from -> RedundancyCasts.isSure(from, get) && !RedundancyCasts.isChanged(body, v, from, get, true));
  }
  /** Whether a condition that holds, or doesn't, means that an Optional has a value. */
  private static boolean says(Expression e, IVariableBinding v, boolean when) {
    e = Code.bare(e); if (e instanceof PrefixExpression not && not.getOperator() == PrefixExpression.Operator.NOT) return says(not.getOperand(), v, !when); if (e instanceof MethodInvocation m) return v.isEqualTo(Code.variable(m.getExpression())) && RedundancyCode.name(m).equals(when ? "isPresent" : "isEmpty");
    return e instanceof InfixExpression i && i.getOperator() == (when ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR) && RedundancyCode.operands(i).stream().anyMatch(one -> says(one, v, when));
  }
  /** Optional.ofNullable(a).orElse(null) */
  private boolean spare(MethodInvocation n) {
    if (!RedundancyCode.name(n).equals("orElse") || !Code.isNull(other(n) instanceof CastExpression c ? c.getExpression() : other(n)) || !(Code.bare(n.getExpression()) instanceof MethodInvocation of) || !RedundancyCode.isStatic(of, OPTIONAL, "ofNullable", 1)) return false; Expression value = (Expression) of.arguments().get(0);
    Report.Problem problem = r.add(ID, of.getName(), "The Optional gives back the value it got"); if (!(Code.outmost(n).getParent() instanceof ExpressionStatement)) code.swap(problem, "Remove redundant Optional chain", n, code.in(n, value), value); return true;
  }
  /** What the end of a chain gives without a value: the argument of orElse(), or what the function of orElseGet() has. */
  private static Expression other(MethodInvocation n) { Expression e = (Expression) n.arguments().get(0); return RedundancyCode.name(n).equals("orElse") ? Code.bare(e) : RedundancyStreams.gives(e); }
  private static boolean isEmpty(MethodInvocation n, String... types) {
    Expression e = other(n); IMethodBinding m = e instanceof MethodInvocation call && call.arguments().isEmpty() ? call.resolveMethodBinding() : Code.bare((Expression) n.arguments().get(0)) instanceof MethodReference ref ? ref.resolveMethodBinding() : null; return m != null && m.getName().equals("empty") && Code.is(m.getDeclaringClass(), types);
  }
  private static final String[] STREAMS = { "java.util.stream.Stream", "java.util.stream.IntStream", "java.util.stream.LongStream", "java.util.stream.DoubleStream" };
  /** The beginning of a chain for the name of a fix: "all.of(...)", or only dots where that is long. */
  private String brief(Expression e) { String text = shown(e); return text.length() > 10 ? ".." : text; }
  private String shown(Expression e) {
    if (e instanceof ParenthesizedExpression in) return "(" + shown(in.getExpression()) + ")"; if (e instanceof FieldAccess f) return shown(f.getExpression()) + "." + f.getName(); if (e instanceof ArrayAccess a) return shown(a.getArray()) + "[" + shown(a.getIndex()) + "]";
    return e instanceof MethodInvocation m ? (m.getExpression() == null ? "" : shown(m.getExpression()) + ".") + m.getName() + (m.arguments().isEmpty() ? "()" : "(...)") : r.text(e);
  }
  private void mapped(MethodInvocation n, MethodInvocation map, Expression by) {
    String of = r.text(map.getExpression()), first = brief(map.getExpression()) + "."; Expression gives = RedundancyStreams.gives(by), other = other(n); IMethodBinding made = gives instanceof MethodInvocation m ? m.resolveMethodBinding() : Code.bare(by) instanceof MethodReference ref ? ref.resolveMethodBinding() : null;
    boolean isRef = Code.bare(by) instanceof MethodReference; Expression inner = gives instanceof MethodInvocation m && m.arguments().size() == 1 ? (Expression) m.arguments().get(0) : null; ITypeBinding to = Code.type(n); String param = Code.bare(by) instanceof LambdaExpression l && l.parameters().size() == 1 ? ((VariableDeclaration) l.parameters().get(0)).getName().getIdentifier() : null;
    if (gives == null && !isRef) return; ITypeBinding from = Code.type(map.getExpression()), into = Code.type(map); boolean same = from != null && from.isEqualTo(into);
    if (gives instanceof CastExpression c && RedundancyStreams.isParameter(c.getExpression(), by) && Code.isNull(other) && into != null && into.isParameterizedType() && into.getTypeArguments()[0].isEqualTo(Code.type(c))) { String type = "(" + r.text(c.getType()) + ")"; code.swap(tell(n), "Simplify optional chain to '" + type + first + "orElse(...)'", n, RedundancyCode.wrapped(n, RedundancyCode.CAST, type + " " + of + ".orElse(null)"), map.getExpression()); return; }
    if (!isRef && RedundancyStreams.isParameter(gives, by)) { if (other != null && same) simplify(n, first + "orElse(...)", of + ".orElse(" + r.text(other) + ")", map, other); return; }
    if (Code.truth(gives) instanceof Boolean yes && Code.truth(other) instanceof Boolean no && yes && !no) { simplify(n, first + "isPresent()", of + ".isPresent()", map); return; } if (Code.truth(gives) instanceof Boolean yes && Code.truth(other) instanceof Boolean no && !yes && no) { simplify(n, "!" + first + "isPresent()", "!" + of + ".isPresent()", map); return; }
    if (gives instanceof ConditionalExpression c && other != null) {
      boolean keeps = RedundancyStreams.isParameter(c.getThenExpression(), by) && RedundancyCode.same(c.getElseExpression(), other);
      if (keeps || RedundancyStreams.isParameter(c.getElseExpression(), by) && RedundancyCode.same(c.getThenExpression(), other)) { simplify(n, first + "filter(...).orElse(...)", of + ".filter(" + (keeps ? lambda(param, c.getExpression(), false) : lambda(param, c.getExpression(), true)) + ").orElse(" + r.text(other) + ")", map, c.getExpression(), other); return; }
    }
    boolean wraps = RedundancyStreams.isWrapper(made, OPTIONAL) && (isRef || inner != null);
    if (Code.is(to, OPTIONAL)) {
      if (isEmpty(n, OPTIONAL)) {
        if (wraps && (isRef || RedundancyStreams.isParameter(inner, by))) { code.swap(tell(n), "Remove redundant steps from optional chain", n, of, map.getExpression()); return; } if (wraps) { simplify(n, first + "map(...)", of + ".map(" + lambda(param, inner) + ")", map, inner); return; }
        simplify(n, first + "flatMap(...)", of + ".flatMap(" + (isRef ? r.text(by) : lambda(param, gives)) + ")", map, isRef ? by : gives); return;
      }
      if (r.level >= 9 && wraps && (isRef || RedundancyStreams.isParameter(inner, by)) && !Code.isNull(other)) simplify(n, first + "or(...)", of + ".or(" + (RedundancyCode.name(n).equals("orElse") ? "() -> " + r.text(other) : other != null ? "() -> " + r.text(other) : r.text((ASTNode) n.arguments().get(0))) + ")", map, (ASTNode) n.arguments().get(0)); return;
    }
    if (r.level < 9 || !Code.is(to, STREAMS) || !isEmpty(n, STREAMS)) return; boolean plain = Code.is(to, STREAMS[0]), single = made != null && made.getName().equals("of") && Code.is(made.getDeclaringClass(), STREAMS) && (isRef || inner != null && Code.type(inner) != null && !Code.type(inner).isArray());
    // A stream of numbers isn't what Optional.stream() gives.
    if (single && (isRef || RedundancyStreams.isParameter(inner, by))) { if (plain) simplify(n, first + "stream()", of + ".stream()", map); else tell(n); return; } if (single && plain) { simplify(n, first + "stream().map(...)", of + ".stream().map(" + lambda(param, inner) + ")", map, inner); return; }
    String step = plain ? "flatMap" : "flatMapTo" + to.getName().replace("Stream", ""); simplify(n, first + "stream()." + step + "(...)", of + ".stream()." + step + "(" + (isRef ? r.text(by) : lambda(param, gives)) + ")", map, isRef ? by : gives);
  }
  private Report.Problem tell(MethodInvocation n) { return r.add(ID, n.getName(), "The Optional can give this with fewer steps"); }
  private void simplify(MethodInvocation n, String short_, String text, MethodInvocation map, ASTNode... kept) { ASTNode[] all = java.util.Arrays.copyOf(kept, kept.length + 1); all[kept.length] = map.getExpression(); code.swap(tell(n), "Simplify optional chain to '" + short_ + "'", n, text.startsWith("!") ? RedundancyCode.wrapped(n, RedundancyCode.PREFIX, text) : text, all); }
  /** A function of one parameter, as a reference to a method where that says the same. */
  String lambda(String param, Expression body, boolean opposite) {
    if (Code.bare(body) instanceof InfixExpression i && !i.hasExtendedOperands() && (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS) && Code.isNull(i.getRightOperand()) && Code.bare(i.getLeftOperand()) instanceof SimpleName s && s.getIdentifier().equals(param)) return "~java.util.Objects::" + (i.getOperator() == InfixExpression.Operator.EQUALS != opposite ? "isNull" : "nonNull");
    return opposite ? param + " -> " + code.not(body) : lambda(param, body);
  }
  String lambda(String param, Expression body) {
    String text = param + " -> " + r.text(body); if (!(Code.bare(body) instanceof MethodInvocation m) || !m.typeArguments().isEmpty()) return text; IMethodBinding b = m.resolveMethodBinding(); if (b == null || b.isVarargs()) return text; Expression on = Code.bare(m.getExpression()); boolean fixed = Modifier.isStatic(b.getModifiers()); String name = "::" + b.getName();
    if (m.arguments().isEmpty() && on instanceof SimpleName s && s.getIdentifier().equals(param) && !fixed) { ITypeBinding t = Code.type(on); if (t == null || t.isCapture() || t.isWildcardType() || t.isTypeVariable() || t.isAnonymous()) return text; for (IMethodBinding more : t.getErasure().getDeclaredMethods()) if (more.getName().equals(b.getName()) && Modifier.isStatic(more.getModifiers()) && more.getParameterTypes().length == 1) return text; return RedundancyCode.simple(t) + name; }
    if (m.arguments().size() != 1 || !(Code.bare((Expression) m.arguments().get(0)) instanceof SimpleName s) || !s.getIdentifier().equals(param)) return text; if (on == null) return fixed ? RedundancyCode.simple(b.getDeclaringClass()) + name : "this" + name;
    IVariableBinding v = Code.variable(on); return on instanceof Name && (on.resolveTypeBinding() != null && v == null || v != null && (!v.isField() || Modifier.isFinal(v.getModifiers()))) || on instanceof ThisExpression ? r.text(on) + name : text;
  }

  /** var a = optional.orElse(null); if (a != null) … */
  private boolean checked(MethodInvocation n) {
    if (!Code.isNull(other(n)) || !(Code.outmost(n).getParent() instanceof VariableDeclarationFragment d) || !(d.getParent() instanceof VariableDeclarationStatement s) || d.resolveBinding() == null) return false; IVariableBinding v = d.resolveBinding(); Statement next = Code.after(s); String of = r.text(n.getExpression()), name = d.getName().getIdentifier(); List<SimpleName> uses = Code.uses(s.getParent(), v); boolean alone = s.fragments().size() == 1;
    if (next instanceof ReturnStatement back && Code.bare(back.getExpression()) instanceof ConditionalExpression c && uses.size() == 2) {
      Boolean empty = isNullCheck(c.getExpression(), v); if (empty == null || !v.isEqualTo(Code.variable(empty ? c.getElseExpression() : c.getThenExpression()))) return false; Expression usual = Code.bare(empty ? c.getThenExpression() : c.getElseExpression()); boolean ready = usual.resolveConstantExpressionValue() != null || usual instanceof NullLiteral || Code.variable(usual) != null && !Code.variable(usual).isField();
      if (!ready && !isCapturable(usual) || Code.type(usual) == null || !Code.type(usual).isNullType() && !Code.type(usual).isAssignmentCompatible(v.getType())) return false; String to = ready ? "orElse" : "orElseGet", title = "Replace null check with " + to + "(" + r.text(usual) + ")"; Report.Problem problem = r.add(ID, n.getName(), "'" + to + "()' can give the other value itself"); String get = usual instanceof MethodInvocation m && m.arguments().isEmpty() && m.getExpression() == null && m.resolveMethodBinding() != null && !Modifier.isStatic(m.resolveMethodBinding().getModifiers()) ? "this::" + RedundancyCode.name(m) : "() -> " + r.text(usual);
      if (!alone) return true; code.swap(problem, title, back.getExpression(), of + "." + to + "(" + (ready ? r.text(usual) : get) + ")", usual); code.remove(problem, title, s.getStartPosition(), Code.end(s), n.getExpression()); return true;
    }
    if (!(next instanceof IfStatement check) || check.getElseStatement() != null || !Boolean.FALSE.equals(isNullCheck(check.getExpression(), v)) || !(Code.only(check.getThenStatement()) instanceof ExpressionStatement run) || uses.stream().anyMatch(use -> use.getStartPosition() > Code.end(check) || Code.isWritten(use)) || !isCapturable(run)) return false;
    // The other variables of the declaration would go with it.
    Report.Problem problem = r.add(ID, n.getName(), "'ifPresent()' runs this code only when there is a value"); if (alone) code.swap(problem, "Replace null check with ifPresent()", s, s.getStartPosition(), Code.end(check), of + ".ifPresent(" + lambda(name, run.getExpression()) + ");", n.getExpression(), run.getExpression()); return true;
  }
  /** "a == null" gives true, "a != null" false. */
  private static Boolean isNullCheck(Expression e, IVariableBinding v) {
    if (!(Code.bare(e) instanceof InfixExpression i) || i.hasExtendedOperands() || i.getOperator() != InfixExpression.Operator.EQUALS && i.getOperator() != InfixExpression.Operator.NOT_EQUALS) return null; Expression a = i.getLeftOperand(), b = i.getRightOperand(); if (Code.isNull(a)) { a = i.getRightOperand(); b = i.getLeftOperand(); }
    return Code.isNull(b) && v.isEqualTo(Code.variable(a)) ? i.getOperator() == InfixExpression.Operator.EQUALS : null;
  }
  /** Whether code can move into a lambda: it changes no variable of the method, uses only those that never change and throws nothing that must be caught. */
  static boolean isCapturable(ASTNode code) {
    List<Boolean> bad = new ArrayList<>(); code.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && !v.isField() && !n.isDeclaration() && (Code.isWritten(n) || !v.isEffectivelyFinal() && !Modifier.isFinal(v.getModifiers()))) bad.add(true); return true; }
      private void check(IMethodBinding m) { if (m != null) for (ITypeBinding t : m.getExceptionTypes()) if (!Code.isA(t, "java.lang.RuntimeException") && !Code.isA(t, "java.lang.Error")) bad.add(true); }
      @Override public boolean visit(MethodInvocation n) { check(n.resolveMethodBinding()); return true; } @Override public boolean visit(ClassInstanceCreation n) { check(n.resolveConstructorBinding()); return true; } @Override public boolean visit(SuperMethodInvocation n) { check(n.resolveMethodBinding()); return true; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return bad.isEmpty();
  }
}
