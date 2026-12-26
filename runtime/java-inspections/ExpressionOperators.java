import java.math.BigInteger;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Conditions and arithmetic: operators that do nothing, operands that decide the result, and numbers that lose a part of themselves. */
final class ExpressionOperators extends ASTVisitor {
  private static final Set<String> LOGIC = Set.of("==", "!=", "&&", "||", "&", "|", "^");
  private final Report r; private final ExpressionText texts; private final ExpressionPurity purity; private final ExpressionValues values;
  ExpressionOperators(Report report, ExpressionText texts, ExpressionPurity purity, ExpressionValues values) { r = report; this.texts = texts; this.purity = purity; this.values = values; }

  private String said(ASTNode n) { return ExpressionText.said(r.text(n)); }
  private static boolean isNamed(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.resolveBinding() instanceof IVariableBinding; return false; } }); return found[0]; }
  /** The value that the compiler knows. With the usual options a named constant doesn't count: it may change one day. */
  private Object constant(Expression e, String id) { Object value = e.resolveConstantExpressionValue(); return value != null && r.on(id + ".m_ignoreExpressionsContainingConstants") && isNamed(e) ? null : value; }

  @Override public boolean visit(InfixExpression n) {
    if (ExpressionText.isBeginning(n)) return true; String sign = n.getOperator().toString(); List<Expression> all = Common.operands(n);
    if (LOGIC.contains(sign) && r.on("PointlessBooleanExpression")) logic(n, sign, all);
    switch (sign) {
      case "==", "!=" -> { if (sign.equals("!=")) unequal(n, all); notNumber(n, sign, all); }
      case "<", ">", "<=", ">=" -> notNumber(n, sign, all);
      case "+", "-", "*", "/", "%" -> { if (r.on("PointlessArithmeticExpression")) arithmetic(n, sign, all); if (sign.equals("/") || sign.equals("%")) for (Expression item : all.subList(1, all.size())) if (zero(item, all.get(0), item)) break; if (sign.equals("/")) division(n, all); if (sign.equals("*")) product(n, sign, all); }
      default -> { if (LOGIC.contains(sign) || sign.length() > 1) { if (r.on("PointlessBitwiseExpression")) bits(n, sign, all); if (sign.startsWith("<<") || sign.startsWith(">>")) shift(n, sign, all); if (sign.equals("<<")) product(n, sign, all); } }
    }
    return true;
  }

  // ---- true and false
  private void pointless(ASTNode n, String text) { texts.put(r.add("PointlessBooleanExpression", n, "'" + said(n) + "' is the same as '" + ExpressionText.said(text) + "'"), "Simplify", n, text); }
  private Boolean truth(Expression e) {
    e = Code.bare(e); if (purity.hasEffect(e)) return null; if (Code.variable(e) instanceof IVariableBinding v && Code.is(v.getDeclaringClass(), "java.lang.Boolean")) return v.getName().equals("TRUE") ? Boolean.TRUE : v.getName().equals("FALSE") ? Boolean.FALSE : null;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { Boolean own = truth(p.getOperand()); return own == null ? null : !own; }
    if (e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) { boolean end = i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR, all = true; for (Expression item : Common.operands(i)) { Boolean own = truth(item); if (own != null && own == end) return end; all &= own != null; } return all ? Boolean.valueOf(!end) : null; }
    return e != null && constant(e, "PointlessBooleanExpression") instanceof Boolean b ? b : null;
  }
  /** A constant inside of a larger condition: that one says it. */
  private boolean isPart(Expression n) { if (truth(n) == null) return false; ASTNode up = Code.above(n); return up instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT && truth(p) != null || up instanceof InfixExpression i && LOGIC.contains(i.getOperator().toString()) || up instanceof Assignment a && (a.getOperator() == Assignment.Operator.BIT_AND_ASSIGN || a.getOperator() == Assignment.Operator.BIT_OR_ASSIGN); }
  /** The operands that are neither true nor false for certain. Null when every operand has to stay. isLast: nothing around asks for the value, where a box could be missing. */
  private List<Expression> open(String sign, List<Expression> all, boolean isLast) {
    List<Expression> rest = new ArrayList<>(); boolean ends = false;
    for (Expression item : all) { ITypeBinding t = Code.type(item); boolean box = Code.is(t, "java.lang.Boolean"); if (!box && !Code.isPrimitive(t, "boolean")) return null; Boolean value = truth(item); if (value != null) { ends |= value == sign.equals("||"); continue; } rest.add(item); if (box && (isLast && !values.isPresent(item) || sign.length() == 2 && !sign.endsWith("=") && ends)) return null; }
    return rest.size() == all.size() ? null : rest;
  }
  private void logic(InfixExpression n, String sign, List<Expression> all) {
    List<Expression> rest = open(sign, all, true); if (rest == null || Code.above(n) instanceof InfixExpression up && LOGIC.contains(up.getOperator().toString()) && open(up.getOperator().toString(), Common.operands(up), true) != null) return;
    long trues = all.stream().filter(item -> Boolean.TRUE.equals(truth(item))).count(), falses = all.size() - rest.size() - trues; Boolean end = null; boolean turn = false;
    switch (sign) {
      case "&&", "&" -> end = falses > 0 ? Boolean.FALSE : rest.isEmpty() ? Boolean.TRUE : null; case "||", "|" -> end = trues > 0 ? Boolean.TRUE : rest.isEmpty() ? Boolean.FALSE : null;
      default -> { turn = (sign.equals("==") ? falses : trues) % 2 == 1; if (rest.isEmpty()) end = sign.equals("==") != turn; }
    }
    if (end != null) { if (!isPart(n)) ends(n, sign, all, end); return; }
    Expression first = rest.get(0); String kept = rest.stream().map(item -> rest.size() > 1 || told(item) != null ? shorter(item) : r.text(item)).reduce((a, b) -> a + " " + sign + " " + b).orElseThrow();
    pointless(n, rest.size() > 1 ? turn ? "!(" + kept + ")" : kept : !turn ? kept : first instanceof InfixExpression i && ExpressionText.turned(i.getOperator().toString()) != null && Common.operands(i).size() == 2 ? texts.not(first).text() : "!" + texts.of(first).in(ExpressionText.PREFIX));
  }
  /** Boolean.TRUE.equals(b) and Boolean.FALSE.equals(b), where b can't be a box: the same as b or its opposite. */
  private Boolean told(Expression e) {
    return Code.bare(e) instanceof MethodInvocation m && m.getName().getIdentifier().equals("equals") && m.arguments().size() == 1 && m.getExpression() != null && Code.isPrimitive(Code.type((Expression) m.arguments().get(0)), "boolean") && Code.variable(m.getExpression()) instanceof IVariableBinding v && Code.is(v.getDeclaringClass(), "java.lang.Boolean") ? switch (v.getName()) { case "TRUE" -> true; case "FALSE" -> false; default -> null; } : null;
  }
  @Override public boolean visit(MethodInvocation n) {
    Boolean same = r.on("PointlessBooleanExpression") ? told(n) : null; if (same == null || Code.above(n) instanceof InfixExpression up && LOGIC.contains(up.getOperator().toString()) && open(up.getOperator().toString(), Common.operands(up), true) != null) return true;
    Expression given = (Expression) n.arguments().get(0), inner = Code.bare(given); pointless(n, same ? new ExpressionText.Part(shorter(inner), texts.of(inner).rank()).in(ExpressionText.room(n)) : inner instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? r.text(p.getOperand()) : "!" + texts.of(inner).in(ExpressionText.PREFIX)); return true;
  }
  /** An operand without its own pointless parts: nothing is reported for them inside of a pointless condition. */
  private String shorter(Expression item) {
    if (Boolean.TRUE.equals(told(item))) return shorter((Expression) ((MethodInvocation) Code.bare(item)).arguments().get(0));
    if (item instanceof ParenthesizedExpression p) return "(" + shorter(p.getExpression()) + ")"; if (item instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return "!" + shorter(p.getOperand()); if (!(item instanceof InfixExpression i) || !LOGIC.contains(i.getOperator().toString())) return r.text(item);
    String sign = i.getOperator().toString(); List<Expression> all = Common.operands(i), rest = open(sign, all, false); if (rest == null) return r.text(i); boolean straight = switch (sign) { case "&&", "&", "==" -> true; default -> false; };
    return rest.isEmpty() || all.stream().anyMatch(one -> truth(one) instanceof Boolean value && value != straight) ? r.text(i) : rest.stream().map(this::shorter).reduce((a, b) -> a + " " + sign + " " + b).orElseThrow();
  }
  /** The result is certain. What the other operands do stays, in statements of their own. */
  private void ends(InfixExpression n, String sign, List<Expression> all, boolean value) {
    List<Expression> effects = new ArrayList<>(); for (Expression item : all) { if (sign.length() == 2 && truth(item) != null && truth(item) == value) break; effects.addAll(purity.effects(item)); }
    if (effects.isEmpty()) { pointless(n, String.valueOf(value)); return; } Statement own = Code.around(n, Statement.class); if (own == null || !isReached(n, own)) return;
    Report.Problem problem = r.add("PointlessBooleanExpression", n, "'" + said(n) + "' is always '" + value + "'"); if (Code.siblings(own).isEmpty() || !isFirst(n, own)) return;
    int at = own.getStartPosition(); String before = apart(n, r.line(at)); if (before != null) problem.fix("Extract side effects and simplify", at, at, before).fix("Extract side effects and simplify", n, String.valueOf(value));
  }
  /** Not the right side of && or ||: its effects can't stand in front of the statement. */
  private static boolean isReached(ASTNode n, Statement own) { for (ASTNode at = n, up = n.getParent(); at != own; at = up, up = up.getParent()) if (up instanceof InfixExpression i && i.getOperator().toString().matches("&&|\\|\\|") && i.getStartPosition() != at.getStartPosition()) return false; return true; }
  /** Statements that do what an expression does besides giving a value. Null when a variable of a pattern would be missing. */
  private String apart(Expression e, String line) {
    e = Code.bare(e); if (e instanceof PatternInstanceofExpression) return null; List<Expression> effects = purity.effects(e); if (effects.isEmpty()) return ""; if (effects.get(0) == e) return r.text(e) + ";" + line;
    if (e instanceof InfixExpression i && i.getOperator().toString().matches("&&|\\|\\|")) {
      List<Expression> all = Common.operands(i); int last = all.size() - 1; while (last > 0 && purity.effects(all.get(last)).isEmpty()) last--; String behind = last == 0 ? "" : apart(all.get(last), line + "  "); if (behind == null || all.stream().anyMatch(ExpressionOperators::hasPattern)) return null; if (last == 0) return apart(all.get(0), line);
      boolean and = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; String sign = and ? " && " : " || "; StringBuilder test = new StringBuilder(); for (Expression item : all.subList(0, last)) test.append(test.isEmpty() ? "" : " && ").append((and ? texts.of(item) : texts.not(item)).in(ExpressionText.BOTH)); return block(test.toString(), behind, line);
    }
    if (e instanceof ConditionalExpression c) {
      String yes = apart(c.getThenExpression(), line + "  "), no = apart(c.getElseExpression(), line + "  "); if (yes == null || no == null) return null; if (yes.isEmpty() && no.isEmpty()) return apart(c.getExpression(), line);
      return yes.isEmpty() ? block(texts.not(c.getExpression()).text(), no, line) : no.isEmpty() ? block(r.text(c.getExpression()), yes, line) : block(r.text(c.getExpression()), yes, " else {" + line + "  " + no.stripTrailing() + line + "}" + line, line);
    }
    StringBuilder out = new StringBuilder(); for (Expression item : effects) out.append(r.text(item)).append(";").append(line); return out.toString();
  }
  private static boolean hasPattern(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(PatternInstanceofExpression n) { found[0] = true; return false; } }); return found[0]; }
  private static String block(String test, String inside, String line) { return block(test, inside, line, line); }
  private static String block(String test, String inside, String behind, String line) { return "if (" + test + ") {" + line + "  " + inside.stripTrailing() + line + "}" + behind; }
  /** Whether a statement begins with working out an expression. */
  private static boolean isFirst(Expression n, Statement own) {
    ASTNode at = Code.outmost(n), up = at.getParent(); while (up instanceof PrefixExpression || up instanceof ConditionalExpression c && c.getExpression() == at || up instanceof InfixExpression i && i.getLeftOperand() == at) { at = Code.outmost(up); up = at.getParent(); } if (up instanceof Assignment a && a.getRightHandSide() == at && Code.bare(a.getLeftHandSide()) instanceof SimpleName) { at = up; up = up.getParent(); }
    if (up instanceof VariableDeclarationFragment f && f.getParent() == own) return ((VariableDeclarationStatement) own).fragments().size() == 1; return up == own && (own instanceof ExpressionStatement || own instanceof ReturnStatement || own instanceof IfStatement);
  }

  @Override public boolean visit(PrefixExpression n) {
    Expression inner = Code.bare(n.getOperand());
    if (n.getOperator() == PrefixExpression.Operator.NOT) {
      if (truth(n) instanceof Boolean value && !isPart(n)) pointless(n, value.toString());
      if (inner instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) twice(n, texts.bare(p.getOperand()));
      else if (inner instanceof InfixExpression i && isUnequal(i)) { List<Expression> all = Common.operands(i); twice(n, new ExpressionText.Part(equal(all), ExpressionText.EQUAL)); }
    }
    if (n.getOperator() == PrefixExpression.Operator.PLUS) plus(n);
    if (n.getOperator() == PrefixExpression.Operator.COMPLEMENT) turned(n, inner);
    return true;
  }
  /** a != b, but not for numbers with fractions. */
  private static boolean isUnequal(InfixExpression i) { return i.getOperator() == InfixExpression.Operator.NOT_EQUALS && Common.operands(i).stream().noneMatch(item -> Code.isFloating(Code.type(item))); }
  /** a != b != c turned around is a != b == c. */
  private String equal(List<Expression> all) { StringBuilder out = new StringBuilder(r.text(all.get(0))); for (int i = 1; i < all.size(); i++) out.append(i == all.size() - 1 ? " == " : " != ").append(r.text(all.get(i))); return out.toString(); }
  private void twice(Expression n, ExpressionText.Part text) { String own = text.in(texts.room(n)); texts.put(r.add("DoubleNegation", n, "'" + said(n) + "' is turned around twice"), "Remove double negation", n, own); }
  private static boolean isNegation(Expression e) { e = Code.bare(e); return e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT || e instanceof InfixExpression i && isUnequal(i); }
  private void unequal(InfixExpression n, List<Expression> all) {
    if (!Code.isPrimitive(Code.type(all.get(all.size() - 1)), "boolean") && !Code.is(Code.type(all.get(all.size() - 1)), "java.lang.Boolean")) return; Expression first = all.get(0), second = all.get(1);
    if (all.size() > 2 && !isUnequal(n)) return; if (all.size() > 2) { StringBuilder out = new StringBuilder(r.text(first)).append(" == ").append(r.text(second)).append(" == ").append(r.text(all.get(2))); for (Expression item : all.subList(3, all.size())) out.append(" != ").append(r.text(item)); twice(n, new ExpressionText.Part(out.toString(), ExpressionText.EQUAL)); return; }
    boolean left = isNegation(first); if (!left && !isNegation(second)) return; Expression turned = Code.bare(left ? first : second);
    ExpressionText.Part other = turned instanceof PrefixExpression p ? texts.bare(p.getOperand()) : new ExpressionText.Part(equal(Common.operands((InfixExpression) turned)), ExpressionText.EQUAL); String own = (left ? first : second) instanceof ParenthesizedExpression ? "(" + other.text() + ")" : other.in(left ? ExpressionText.EQUAL : ExpressionText.ORDER);
    twice(n, new ExpressionText.Part(left ? own + " == " + r.text(second) : r.text(first) + " == " + own, ExpressionText.EQUAL));
  }

  @Override public boolean visit(ConditionalExpression n) {
    Expression condition = n.getExpression(), yes = n.getThenExpression(), no = n.getElseExpression();
    if (Code.truth(condition) instanceof Boolean value) texts.put(r.add("ConstantConditionalExpression", n, "'" + said(n) + "' always gives '" + said(value ? yes : no) + "'"), "Simplify", n, typed(n, value ? yes : no).in(ExpressionText.room(n)));
    if (ExpressionText.same(yes, no)) { texts.put(r.add("ConditionalExpressionWithIdenticalBranches", n, "'" + said(n) + "' gives '" + said(yes) + "' either way"), "Collapse conditional expression", n, r.text(yes)); return true; }
    if (!r.on("SimplifiableConditionalExpression") || isAlike(n) || isSpelled(n) || !Common.isTruth(yes) || !Common.isTruth(no)) return true; Boolean a = Code.truth(yes), c = Code.truth(no); String text = null; int rank = ExpressionText.EQUAL;
    if (a != null && c != null) { ExpressionText.Part own = a ? texts.bare(condition) : texts.not(condition); text = own.text(); rank = own.rank(); }
    else if (a != null || c != null) { boolean and = a != null ? !a : !c; rank = and ? ExpressionText.BOTH : ExpressionText.EITHER; text = ((a != null) == and ? texts.not(condition) : texts.of(condition)).in(rank) + (and ? " && " : " || ") + texts.of(a != null ? no : yes).in(rank); }
    else if (ExpressionText.isOpposite(yes, no)) {
      // a ? b : !b is a == b, and each "!" that goes away turns that around.
      Expression first = Code.bare(yes), test = Code.bare(condition); boolean equal = true; if (Common.isNot(first)) { first = ((PrefixExpression) first).getOperand(); equal = false; } if (Common.isNot(test)) { test = ((PrefixExpression) test).getOperand(); equal = !equal; }
      text = texts.of(test).in(ExpressionText.ORDER) + (equal ? " == " : " != ") + texts.of(first).in(ExpressionText.ORDER); if (test instanceof InstanceofExpression || rankOf(test) == ExpressionText.ORDER) text = "(" + r.text(test) + ")" + text.substring(r.text(test).length()); if (rankOf(first) == ExpressionText.ORDER) text = text.substring(0, text.length() - r.text(first).length()) + "(" + r.text(first) + ")";
    }
    if (text != null) texts.put(r.add("SimplifiableConditionalExpression", condition, "'" + said(n) + "' is the same as '" + ExpressionText.said(text) + "'"), "Simplify", n, new ExpressionText.Part(text, rank).in(texts.room(n)));
    return true;
  }
  /** One of the two results as it was given: the 1 of a ? 1 : 2.0 is a double. */
  private ExpressionText.Part typed(ConditionalExpression n, Expression kept) {
    ITypeBinding to = Code.type(n), from = Code.type(kept); if (!Code.isNumber(to) || from == null || !Code.isNumber(from) && !Code.isBox(from) || Code.boxed(from).equals(Code.boxed(to)) || from.isPrimitive() && Code.isPrimitive(Code.wanted(n), to.getName())) return texts.of(kept);
    return new ExpressionText.Part("(" + to.getName() + ") " + texts.of(kept).in(ExpressionText.PREFIX), ExpressionText.PREFIX);
  }
  /** a ? "true" : "false" */
  private boolean isSpelled(ConditionalExpression n) {
    if (!(Code.bare(n.getThenExpression()) instanceof StringLiteral a) || !(Code.bare(n.getElseExpression()) instanceof StringLiteral b)) return false; boolean yes = "true".equals(ExpressionText.value(a)); if (!(yes ? "true" : "false").equals(ExpressionText.value(a)) || !(yes ? "false" : "true").equals(ExpressionText.value(b))) return false;
    Expression condition = n.getExpression(); String text = yes && Code.isBox(Code.type(condition)) ? texts.before(Code.bare(condition)) + ".toString()" : "Boolean.toString(" + (yes ? texts.bare(condition) : texts.not(condition)).text() + ")";
    texts.put(r.add("SimplifiableConditionalExpression", condition, "'" + said(n) + "' only spells '" + said(condition) + "'"), "Simplify", n, text); return true;
  }
  /** a == b ? b : a is a, whether they are equal or not. */
  private boolean isAlike(ConditionalExpression n) {
    if (!(Code.bare(n.getExpression()) instanceof InfixExpression i) || i.hasExtendedOperands() || i.getOperator() != InfixExpression.Operator.EQUALS && i.getOperator() != InfixExpression.Operator.NOT_EQUALS) return false; Expression a = Code.bare(i.getLeftOperand()), b = Code.bare(i.getRightOperand()), yes = n.getThenExpression(), no = n.getElseExpression();
    if (!isFixed(a) || !isFixed(b) || !(Code.same(yes, a) && Code.same(no, b) || Code.same(yes, b) && Code.same(no, a)) || Code.isFloating(Code.type(a)) && Code.isFloating(Code.type(b))) return false; Expression kept = i.getOperator() == InfixExpression.Operator.EQUALS ? no : yes;
    Report.Problem problem = r.add("SimplifiableConditionalExpression", n.getExpression(), "'" + said(n) + "' is always '" + said(kept) + "'");
    // -0.0 equals zero but isn't the same, and a number object must not become one of another class.
    ITypeBinding now = Code.type(kept), before = Code.type(n); if (!Code.isFloating(Code.type(a)) && !Code.isFloating(Code.type(b)) && (now == null || before == null || !before.isPrimitive() || now.isEqualTo(before) || Code.isBox(now) || Code.isPrimitive(Code.wanted(n), before.getName()))) texts.put(problem, "Simplify", n, texts.of(kept).in(texts.room(n))); return true;
  }
  /** A literal, or a variable that nobody else can change in between. */
  private static boolean isFixed(Expression e) { return e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral || e instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && !v.isField(); }
  private static int rankOf(Expression e) { return ExpressionText.rank(e); }

  // ---- signs and comparisons
  private void plus(PrefixExpression n) {
    ASTNode up = Code.above(n); if (!Code.isNumber(Code.type(n))) return;
    if (r.on("UnaryPlus.onlyReportInsideBinaryExpression")) { while (up instanceof CastExpression) up = Code.above(up); if (!(up instanceof InfixExpression || up instanceof PrefixExpression || up instanceof Assignment || up instanceof VariableDeclaration || n.getOperand() instanceof PrefixExpression || n.getOperand() instanceof ParenthesizedExpression)) return; }
    else if (!Code.type(n).isEqualTo(Code.type(n.getOperand())) && !Code.isBox(Code.type(n.getOperand())) && (up instanceof MethodInvocation || up instanceof ClassInstanceCreation)) return;
    int at = n.getStartPosition(); Report.Problem problem = r.add("UnaryPlus", at, at + 1, "The '+' in front of '" + said(n.getOperand()) + "' does nothing"); texts.put(problem, "Remove unary '+'", n, r.text(n.getOperand()));
    // Two signs that were perhaps meant as one: + +a.
    boolean inner = n.getParent() instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.PLUS && isVariable(n.getOperand()); PrefixExpression below = inner ? n : n.getOperand() instanceof PrefixExpression q && q.getOperator() == PrefixExpression.Operator.PLUS && isVariable(q.getOperand()) ? q : null;
    if (below != null) texts.put(problem.other(), "Replace with '++" + Code.variable(below.getOperand()).getName() + "'", below.getParent(), "++" + r.text(below.getOperand()));
  }
  private static boolean isVariable(Expression e) { return !(e instanceof ParenthesizedExpression) && Code.variable(e) != null; }
  private static boolean isNaN(Expression e) { return e instanceof ParenthesizedExpression ? false : Code.variable(e) instanceof IVariableBinding v && v.getName().equals("NaN") && Code.is(v.getDeclaringClass(), "java.lang.Double", "java.lang.Float"); }
  private void notNumber(InfixExpression n, String sign, List<Expression> all) {
    if (all.size() != 2) return; Expression side = isNaN(all.get(0)) ? all.get(0) : isNaN(all.get(1)) ? all.get(1) : null; if (side == null) return;
    boolean equal = sign.equals("=="); Report.Problem problem = r.add("ComparisonToNaN", side, "A comparison with '" + r.text(side) + "' is always '" + sign.equals("!=") + "'"); if (!equal && !sign.equals("!=")) return;
    texts.put(problem, "Replace with 'isNaN()'", n, (equal ? "" : "!") + (Code.is(Code.variable(side).getDeclaringClass(), "java.lang.Float") ? "Float" : "Double") + ".isNaN(" + r.text(Code.bare(side == all.get(0) ? all.get(1) : all.get(0))) + ")");
  }
  @Override public boolean visit(CastExpression n) {
    Expression inner = n.getExpression() instanceof PrefixExpression p ? p.getOperand() : n.getExpression(); if (!Code.isWhole(n.resolveTypeBinding()) || inner instanceof ParenthesizedExpression || !Code.calls(inner, "java.lang.Math", "random") && !Code.calls(inner, "java.lang.StrictMath", "random")) return true;
    Report.Problem problem = r.add("MathRandomCastToInt", inner, "'" + r.text(inner) + "' is less than 1, so '(" + r.text(n.getType()) + ")' always leaves 0");
    if (!(n.getParent() instanceof InfixExpression up) || up.getOperator() != InfixExpression.Operator.TIMES) return true; InfixExpression whole = up; while (ExpressionText.isBeginning(whole)) whole = (InfixExpression) whole.getParent();
    StringBuilder out = new StringBuilder(); for (Expression item : Common.operands(whole)) out.append(out.isEmpty() ? "" : " * ").append(r.text(item == n ? n.getExpression() : item)); texts.put(problem, "Add parentheses to perform multiplication before cast", whole, "(" + r.text(n.getType()) + ") (" + out + ")"); return true;
  }

  // ---- arithmetic
  private static String number(int value, ITypeBinding t) { return switch (t.getName()) { case "long" -> value + "L"; case "float" -> value + ".0f"; case "double" -> value + ".0"; default -> String.valueOf(value); }; }
  private boolean is(Expression e, int value, String id) { Object own = constant(e, id); return own instanceof Number n ? n.doubleValue() == value : own instanceof Character c && c == value; }
  private static boolean isNumeric(ITypeBinding t) { return Code.isNumber(t) || Code.isBox(t) && !Code.is(t, "java.lang.Boolean"); }
  private static boolean isLong(Expression e) { return Code.isPrimitive(Code.type(e), "long") || Code.is(Code.type(e), "java.lang.Long"); }
  private boolean isTwin(Expression a, Expression b) { return ExpressionText.same(a, b) && !purity.hasEffect(a); }
  private String joined(List<Expression> rest, String sign) { StringBuilder out = new StringBuilder(); for (Expression item : rest) out.append(out.isEmpty() ? "" : " " + sign + " ").append(r.text(item)); return out.toString(); }
  private List<Expression> without(List<Expression> all, int value, String id) { return new ArrayList<>(all.stream().filter(item -> !is(item, value, id)).toList()); }

  private void arithmetic(InfixExpression n, String sign, List<Expression> all) {
    String id = "PointlessArithmeticExpression"; ITypeBinding t = Code.type(n); if (!Code.isNumber(t) || !all.stream().allMatch(item -> isNumeric(Code.type(item)))) return;
    boolean floating = Code.isFloating(t), pair = all.size() == 2; Expression first = all.get(0), second = all.get(1); List<Expression> tail = all.subList(1, all.size()), rest = all; String text = null;
    switch (sign) {
      case "+" -> { if (!floating) rest = without(all, 0, id); if (rest.isEmpty()) text = number(0, t); }
      case "-" -> {
        if (pair && isTwin(first, second)) { text = number(0, t); rest = List.of(); }
        else if (floating) return;
        else {
          rest = without(all, 0, id); if (rest.isEmpty()) text = number(0, t);
          // a - b - a is -b.
          Expression again = rest.size() < all.size() || purity.hasEffect(first) ? null : tail.stream().filter(item -> ExpressionText.same(first, item)).findFirst().orElse(null); if (again != null) { rest = new ArrayList<>(tail); rest.remove(again); }
          if (text == null && rest.get(0) != first) text = (r.text(rest.get(0)).startsWith("-") ? "- " : "-") + joined(rest, sign);
        }
      }
      case "*" -> {
        if (floating) { if (pair && Code.type(first).isEqualTo(Code.type(second))) rest = is(second, 1, id) ? List.of(first) : is(first, 1, id) ? List.of(second) : all; }
        else if (all.stream().anyMatch(item -> is(item, 0, id))) { text = number(0, t); rest = List.of(); }
        else { rest = without(all, 1, id); if (rest.isEmpty()) text = number(1, t); }
      }
      case "/" -> {
        if ((pair || !floating) && isTwin(first, second) && !isZero(second)) { text = pair ? number(1, t) : number(1, t) + " / " + joined(all.subList(2, all.size()), sign); rest = List.of(); }
        else if (pair || !floating) { rest = without(tail, 1, id); rest.add(0, first); }
      }
      default -> { if ((pair || !floating) && isTwin(first, second) && !isZero(second) || !floating && tail.stream().anyMatch(item -> is(item, 1, id))) { text = number(0, t); rest = List.of(); } }
    }
    if (rest.size() == all.size()) return; if (text == null) text = joined(rest, sign);
    // 1L * a is a long.
    if (t.getName().equals("long") && !rest.isEmpty() && rest.stream().noneMatch(ExpressionOperators::isLong)) text = "(long) " + text;
    StringBuilder notes = new StringBuilder(); for (Comment item : texts.lost(n.getStartPosition(), Code.end(n), text)) notes.append(' ').append(r.text(item)).append(item.isLineComment() ? r.line(n.getStartPosition()) : "");
    r.add(id, n, "'" + said(n) + "' is the same as '" + ExpressionText.said(text) + "'").fix("Simplify", n, text + notes);
  }
  private static boolean isZero(Expression e) { Object value = e.resolveConstantExpressionValue(); return value instanceof Number n ? n.doubleValue() == 0 : value instanceof Character c && c == 0; }

  /** ~~a is a, and ~(a - 1) is -a. */
  private void turned(PrefixExpression n, Expression inner) {
    String id = "PointlessBitwiseExpression", text; if (!r.on(id)) return; boolean whole = true;
    if (inner instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.COMPLEMENT) { if (Code.bare(p.getOperand()) instanceof PrefixExpression q && q.getOperator() == PrefixExpression.Operator.COMPLEMENT) return; text = texts.of(p.getOperand()).in(texts.room(n)); }
    else if (inner instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.MINUS && Common.operands(i).size() == 2 && is(i.getRightOperand(), 1, id)) { text = "-" + texts.of(i.getLeftOperand()).in(ExpressionText.PREFIX); whole = !Code.isPrimitive(Code.type(n), "long") || Code.isPrimitive(Code.type(i.getLeftOperand()), "long"); } else return;
    // Without the long number the smallest int would stay negative.
    Report.Problem problem = r.add(id, n, "'" + said(n) + "' is the same as '" + ExpressionText.said(text) + "'"); if (whole) texts.put(problem, "Simplify", n, (text.startsWith("-") && r.text(0, n.getStartPosition()).endsWith("-") ? " " : "") + text);
  }
  private void bits(InfixExpression n, String sign, List<Expression> all) {
    String id = "PointlessBitwiseExpression"; ITypeBinding t = Code.type(n); if (!Code.isWhole(t) || !all.stream().allMatch(item -> isNumeric(Code.type(item)))) return;
    String text = null;
    if (sign.length() > 1) { List<Expression> rest = new ArrayList<>(all); rest.subList(1, rest.size()).removeIf(this::isNone); text = isNone(all.get(0)) ? number(0, t) : rest.size() == all.size() ? null : joined(rest, sign); }
    else for (int i = 0; i < all.size() && text == null; i++) {
      // One step at a time: the first operand that adds nothing, or decides the result, or is the same as the one in front of it.
      Expression item = all.get(i); boolean none = isNone(item), full = isFull(item), again = i > 0 && isTwin(all.get(i - 1), item); if (!none && !full && !again) continue; List<String> rest = new ArrayList<>(all.stream().map(r::text).toList());
      if (sign.equals("&") ? none : sign.equals("|") && full) { text = none ? number(0, t) : r.text(item); break; } int at = Math.max(1, i); rest.remove(at);
      if (sign.equals("^") && (full || again)) rest.set(at - 1, full ? "~" + texts.of(all.get(i == 0 ? 1 : i - 1)).in(ExpressionText.PREFIX) : number(0, t)); else if (i == 0) rest.set(0, r.text(all.get(1))); text = String.join(" " + sign + " ", rest);
    }
    if (text == null) return;
    texts.put(r.add(id, n, "'" + said(n) + "' is the same as '" + ExpressionText.said(text) + "'"), "Simplify", n, text);
  }
  /** A number without any bit, written as a number. */
  private boolean isNone(Expression e) { String id = "PointlessBitwiseExpression"; return (e instanceof NumberLiteral || e instanceof CharacterLiteral || !r.on(id + ".m_ignoreExpressionsContainingConstants") && isNamed(e)) && is(e, 0, id); }
  /** A number whose bits are all set, written as a number. */
  private static boolean isFull(Expression e) { Expression bare = Code.bare(e); return (bare instanceof NumberLiteral || bare instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.MINUS && p.getOperand() instanceof NumberLiteral) && Code.isWholeValue(bare, -1); }

  // Where a division by zero throws for certain, the code behind it isn't reached.
  private final List<ASTNode> stops = new ArrayList<>();
  // The divisors that could have been zero: behind them they aren't.
  private final List<Expression> passed = new ArrayList<>();
  private boolean isStopped(ASTNode place) { return stops.stream().anyMatch(stop -> ExpressionValues.isAlwaysBefore(stop, place)); }
  private boolean zero(ASTNode place, Expression left, Expression divisor) {
    boolean certain = values.isZero(divisor, false), on = r.on("DivideByZero"); if (!certain && !(on && place == divisor && r.on("DivideByZero.reportMayBeZero") && values.isZero(divisor, true)) || divisor.resolveConstantExpressionValue() == null && isStopped(place)) return false;
    if (Code.isWhole(Code.type(left)) && Code.isWhole(Code.type(divisor))) {
      if (certain) stops.add(place); else if (passed.stream().anyMatch(before -> ExpressionText.same(before, divisor) && ExpressionValues.isAlwaysBefore(before, divisor) && values.isKept(divisor, Code.end(before), divisor.getStartPosition()))) return false; else passed.add(divisor);
    }
    if (!on) return true; Report.Problem problem = r.add("DivideByZero", place, "'" + said(divisor) + "' is zero" + (certain ? "" : " on one of the ways to this place"));
    if (place == divisor && place.getParent() instanceof InfixExpression n && n.getOperator() == InfixExpression.Operator.DIVIDE && Common.operands(n).size() == 2 && Code.isFloating(Code.type(n)) && isZero(left) && isZero(divisor)) texts.put(problem, "Replace with 'NaN'", n, (Code.isPrimitive(Code.type(n), "float") ? "Float" : "Double") + ".NaN"); return true;
  }
  private void shift(InfixExpression n, String sign, List<Expression> all) {
    ITypeBinding t = Code.type(n); if (all.size() != 2 || !Code.isWhole(t) || Code.isBox(Code.type(all.get(1)))) return; int most = Code.isPrimitive(t, "long") ? 63 : 31; ExpressionValues.Range by = values.range(all.get(1)); if (by.meets(ExpressionValues.Range.of(0, most))) return;
    int at = texts.sign(all.get(0), all.get(1), sign); boolean one = by.isOne(); long now = by.from().longValue() & most;
    Report.Problem problem = r.add("ShiftOutOfRange", at, at + sign.length(), "'" + t.getName() + "' has " + (most + 1) + " bits, so a shift by " + (one ? by.from() + " is one by " + now : "'" + said(all.get(1)) + "' always goes past them")); if (one && !purity.hasEffect(all.get(1))) texts.put(problem, "Replace '" + String.format("%,d", by.from()) + "' with '" + now + "'", all.get(1), String.valueOf(now));
  }

  // ---- a result that gets its type too late
  /** The type that the surroundings turn a number into, going up through arithmetic. Null when they don't say. */
  private static ITypeBinding wanted(Expression e, boolean isDivision) {
    ASTNode at = Code.outmost(e), up = at.getParent();
    if (up instanceof PrefixExpression p) return p.getOperator() == PrefixExpression.Operator.NOT ? null : wanted(p, isDivision);
    // Where nothing around turns c ? a : b into another type, one side still gets the type of the other.
    if (up instanceof ConditionalExpression c) {
      if (c.getExpression() == at) return null; ITypeBinding own = Code.type(c); if (!isDivision && Code.isPrimitive(own, "long")) return own; ASTNode next = Code.above(c); while (next instanceof PrefixExpression) next = Code.above(next);
      return isDivision && (next instanceof CastExpression || next instanceof VariableDeclaration v && ExpressionText.isVar(v) || next instanceof Assignment a && a.getOperator() != Assignment.Operator.ASSIGN && Code.isString(a.getLeftHandSide())) ? own : wanted(c, isDivision);
    }
    if (up instanceof MemberValuePair v) return !isDivision || v.resolveMemberValuePairBinding() == null || v.resolveMemberValuePairBinding().getMethodBinding() == null ? null : v.resolveMemberValuePairBinding().getMethodBinding().getReturnType(); if (up instanceof SingleMemberAnnotation s) { if (isDivision && s.resolveTypeBinding() != null) for (IMethodBinding m : s.resolveTypeBinding().getDeclaredMethods()) if (m.getName().equals("value")) return m.getReturnType(); return null; }
    if (up instanceof CastExpression c) return isDivision ? null : c.resolveTypeBinding();
    if (up instanceof InfixExpression i) {
      String sign = i.getOperator().toString(); ITypeBinding own = Code.type(i);
      if (Code.isPrimitive(own, "boolean")) { ITypeBinding most = null; for (Expression item : Common.operands(i)) { ITypeBinding t = plain(i, Code.type(item)); if (!Code.isNumber(t)) return null; if (most == null || width(t) > width(most)) most = t; } return most; }
      if (!Code.isNumber(own)) return own; if (isDivision) { ITypeBinding outer = wanted(i, true); return outer == null ? own : outer; }
      return i.getLeftOperand() != at && (sign.equals("<<") || sign.startsWith(">>")) ? null : Code.isPrimitive(own, "int") ? wanted(i, false) : own;
    }
    if (up instanceof Assignment a) return a.getRightHandSide() != at || (isDivision ? a.getOperator() != Assignment.Operator.ASSIGN && Code.isString(a.getLeftHandSide()) : a.getOperator().toString().matches("(<<|>>>?)=")) ? null : a.getOperator() == Assignment.Operator.ASSIGN ? Code.type(a.getLeftHandSide()) : plain(a, Code.type(a.getLeftHandSide()));
    if (up instanceof VariableDeclaration v) return v.getInitializer() != at || v.resolveBinding() == null || ExpressionText.isVar(v) ? null : v.resolveBinding().getType();
    if (up instanceof ArrayInitializer) return element(up); if (up instanceof ReturnStatement || up instanceof LambdaExpression) return ExpressionText.result(up);
    // What stands behind the arrows of a switch doesn't look past the sum around it.
    if (up instanceof YieldStatement) { SwitchExpression whole = Code.around(up, SwitchExpression.class); ASTNode next = Code.above(whole); return next instanceof ConditionalExpression ? null : next instanceof InfixExpression || next instanceof PrefixExpression || next instanceof CastExpression || next instanceof VariableDeclaration v && ExpressionText.isVar(v) || next instanceof Assignment a && a.getOperator() != Assignment.Operator.ASSIGN ? Code.type(whole) : wanted(whole, isDivision); }
    return ExpressionText.parameter(up, at);
  }
  /** The type of the number in a box. */
  private static ITypeBinding plain(ASTNode at, ITypeBinding t) { return Code.isBox(t) ? at.getAST().resolveWellKnownType(ExpressionTargets.primitive(t)) : t; }
  private static ITypeBinding element(ASTNode list) { ASTNode up = list.getParent(); ITypeBinding t = up instanceof ArrayCreation c ? c.resolveTypeBinding() : up instanceof VariableDeclaration v && v.resolveBinding() != null ? v.resolveBinding().getType() : up instanceof ArrayInitializer ? element(up) : null; return t == null || !t.isArray() ? null : t.getComponentType(); }
  private static int width(ITypeBinding t) { return switch (t.getName()) { case "byte" -> 1; case "short", "char" -> 2; case "int" -> 3; case "long" -> 4; case "float" -> 5; default -> 6; }; }

  private void division(InfixExpression n, List<Expression> all) {
    if (!r.on("IntegerDivisionInFloatingPointContext") || !isInteger(all.get(0)) || !isInteger(all.get(1))) return; ITypeBinding wanted = wanted(n, true); if (!Code.isFloating(wanted)) return;
    Expression first = n; while (first instanceof InfixExpression i && i.getOperator() == n.getOperator()) first = i.getLeftOperand(); String name = wanted.getName();
    r.add("IntegerDivisionInFloatingPointContext", n, "'" + said(n) + "' drops the fraction before it becomes a '" + name + "'").fix("Cast the numerator to '" + name + "'", first, "(" + name + ") " + texts.of(first).in(ExpressionText.PREFIX));
  }
  private static boolean isInteger(Expression e) { ITypeBinding t = Code.type(e); return Code.isWhole(t) || Code.isBox(t) && !Code.is(t, "java.lang.Boolean", "java.lang.Double", "java.lang.Float"); }

  private void product(InfixExpression n, String sign, List<Expression> all) {
    String id = "IntegerMultiplicationImplicitCastToLong"; if (!r.on(id) || !Code.isPrimitive(Code.type(n), "int") || !Code.isPrimitive(wanted(n, false), "long") || isCut(n)) return;
    for (Expression item : sign.equals("*") ? all : all.subList(0, 1)) if (hasProduct(item)) return; if (r.on(id + ".ignoreNonOverflowingCompileTimeConstants") && fits(sign, all)) return;
    Expression first = all.get(0), number = sign.equals("*") ? literal(Code.bare(first)) : literal(first); if (number == null && sign.equals("*") && all.size() == 2) number = literal(Code.bare(all.get(1))); Report.Problem problem = r.add(id, n, "'" + said(n) + "' is worked out as an 'int' and only then becomes a 'long'");
    if (number != null) problem.fix("Cast to long", Code.end(number), Code.end(number), "L"); else problem.fix("Cast to long", first, "(long) " + texts.of(first).in(ExpressionText.PREFIX));
  }
  /** Whether the long number is only a number of places to shift by, or a cast makes an int of it again: (int) (n * m + j) has the right bits anyway. */
  private static boolean isCut(Expression e) { ASTNode up = Code.above(e); while (up instanceof InfixExpression || up instanceof PrefixExpression || up instanceof ConditionalExpression) up = Code.above(up); return up instanceof Assignment a && a.getOperator().toString().matches("(<<|>>>?)=") || up instanceof CastExpression c && c.resolveTypeBinding() instanceof ITypeBinding t && t.isPrimitive() && Code.isWhole(t) && !t.getName().equals("long"); }
  /** The 5 of 5 and -5. */
  private static Expression literal(Expression e) { if (e instanceof PrefixExpression p) e = p.getOperand(); return e instanceof NumberLiteral ? e : null; }
  /** Whether a part multiplies: then that one is reported. */
  private static boolean hasProduct(Expression e) {
    e = Code.bare(e); if (e instanceof PrefixExpression p) return hasProduct(p.getOperand()); if (e instanceof CastExpression c) return hasProduct(c.getExpression()); if (e instanceof ConditionalExpression c) return hasProduct(c.getThenExpression()) || hasProduct(c.getElseExpression());
    return e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.TIMES || Common.operands(i).stream().anyMatch(ExpressionOperators::hasProduct));
  }
  // 1 << 31 still has all its bits.
  private static final ExpressionValues.Range SHIFTED = ExpressionValues.Range.of(Integer.MIN_VALUE, 1L << 31);
  /** 0, 1 or -1, also as the only value that a variable has here. */
  private boolean isUnit(Expression e) { ExpressionValues.Range now = values.range(e); return now.isOne() && now.fits(ExpressionValues.Range.of(-1, 1)); }
  private boolean fits(String sign, List<Expression> all) {
    if (isStopped(all.get(0)) && all.stream().anyMatch(item -> Code.whole(item) == null)) return false;
    // Nothing is known of ~a and +a in front of a constant.
    if (all.get(0) instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.COMPLEMENT || p.getOperator() == PrefixExpression.Operator.PLUS) && p.getOperand() instanceof Name && all.stream().skip(1).allMatch(item -> Code.whole(item) != null)) return true;
    boolean known = all.stream().allMatch(item -> Code.whole(item) != null); if (known && sign.equals("<<") && all.size() == 2) return ExpressionValues.INT.has(Code.whole(all.get(0)) << (Code.whole(all.get(1)) & 31));
    if (!known && sign.equals("*") && all.stream().filter(item -> !isUnit(item)).count() <= 1) return true; ExpressionValues.Range now = values.range(all.get(0));
    for (Expression item : all.subList(1, all.size())) {
      ExpressionValues.Range next = values.range(item);
      if (sign.equals("<<")) { if (next.from().signum() < 0 || next.to().compareTo(BigInteger.valueOf(31)) > 0) return false; int by = next.to().intValue(); now = new ExpressionValues.Range(now.from().shiftLeft(by).min(now.from()), now.to().shiftLeft(by).max(now.to())); } else now = now.times(next);
      if (!now.fits(sign.equals("<<") && !known ? SHIFTED : ExpressionValues.INT)) return false;
    }
    return true;
  }

  // ---- assignments
  @Override public boolean visit(Assignment n) {
    String sign = n.getOperator().toString(); Expression left = n.getLeftHandSide(), right = n.getRightHandSide(); ITypeBinding to = Code.type(left), from = Code.type(right); if (sign.equals("=") || to == null || from == null) return true;
    if (sign.equals("/=") || sign.equals("%=")) zero(n, left, right);
    if ((sign.equals("&=") || sign.equals("|=")) && r.on("PointlessBooleanExpression") && (Code.isPrimitive(to, "boolean") || Code.is(to, "java.lang.Boolean")) && truth(right) instanceof Boolean value) kept(n, left, value, value == sign.equals("&="));
    if (r.on("LossyConversionCompoundAssignment") && !sign.equals("<<=") && !sign.startsWith(">>") && Code.isNumber(to) && Code.isNumber(from) && loses(to, from) && !holds(to, right)) lossy(n, sign.substring(0, sign.length() - 1), left, right, to, from);
    return true;
  }
  /** a &= true, a |= true */
  private void kept(Assignment n, Expression left, boolean value, boolean keeps) {
    Report.Problem problem = r.add("PointlessBooleanExpression", n, keeps ? "'" + said(n) + "' leaves '" + said(left) + "' as it is" : "'" + said(n) + "' is the same as '" + said(left) + " = " + value + "'"); ASTNode up = n.getParent();
    if (!keeps) { texts.put(problem, "Simplify", n, r.text(left) + " = " + value); return; } String name = "Remove pointless compound assignment"; boolean only = up instanceof ExpressionStatement || up instanceof YieldStatement y && y.isImplicit(), several = up instanceof ForStatement f && (f.initializers().contains(n) ? f.initializers() : f.updaters()).size() > 1;
    List<Expression> effects = purity.effects(left); if (ExpressionText.isUsed(n) || !only && !(up instanceof ForStatement)) texts.put(problem, only ? name : "Simplify", n, r.text(left)); else if (effects.size() == 1 && only) texts.put(problem, name, n, r.text(effects.get(0))); else if (effects.isEmpty()) texts.remove(problem, several ? "Simplify" : name, n);
  }
  private static boolean loses(ITypeBinding to, ITypeBinding from) { return width(from) > width(to) || !from.isEqualTo(to) && (to.getName().equals("char") || from.getName().equals("char") && width(to) < 3); }
  /** A constant that the type can hold needs no cast. */
  private static boolean holds(ITypeBinding to, Expression e) { return width(Code.type(e)) <= 3 && Code.whole(e) instanceof Long v && ExpressionValues.limits(to).has(v); }
  private void lossy(Assignment n, String sign, Expression left, Expression right, ITypeBinding to, ITypeBinding from) {
    String name = to.getName(); Report.Problem problem = r.add("LossyConversionCompoundAssignment", right, "'" + said(right) + "' is a '" + from.getName() + "' and is cut down to '" + name + "'"); Expression bare = Code.bare(right); String token = bare instanceof NumberLiteral l ? l.getToken() : null;
    // A character takes a negative number as well: what is above its bits goes away, except in a division.
    Expression own = bare instanceof PrefixExpression p ? Code.bare(p.getOperand()) : bare; boolean below = own != bare && name.equals("char") && sign.matches("[/%]");
    boolean exact = (own instanceof NumberLiteral || Code.variable(own) != null) && !below && own.resolveConstantExpressionValue() instanceof Number v && (Code.isWhole(to) ? v.doubleValue() == v.longValue() && ExpressionValues.limits(to).has(v.longValue()) : v.doubleValue() == v.floatValue());
    if (exact) problem.fix("Add type cast", right, token != null && from.getName().equals("long") && name.equals("int") ? token.substring(0, token.length() - 1) : token != null && name.equals("float") ? token.replaceAll("[dD]$", "") + "F" : "(" + name + ") " + texts.of(right).in(ExpressionText.PREFIX));
    else if (!purity.hasEffect(left)) texts.put(problem, "Cast to '" + name + "' after expanding compound assignment", n, r.text(left) + " = (" + name + ") (" + r.text(left) + " " + sign + " " + texts.of(right).in(ExpressionText.rank(InfixExpression.Operator.toOperator(sign)) - 1) + ")");
  }
}
