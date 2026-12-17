import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections that look at one expression. */
final class ExpressionChecks extends ASTVisitor {
  private static final Map<String, String> PARSED = Map.of("java.lang.Integer", "intValue", "java.lang.Long", "longValue", "java.lang.Double", "doubleValue", "java.lang.Float", "floatValue", "java.lang.Short", "shortValue", "java.lang.Byte", "byteValue", "java.lang.Character", "charValue", "java.lang.Boolean", "booleanValue");
  private static final Set<String> NO_EQUALS = Set.of("java.lang.StringBuilder", "java.lang.StringBuffer", "java.util.concurrent.atomic.AtomicInteger", "java.util.concurrent.atomic.AtomicLong", "java.util.concurrent.atomic.AtomicBoolean", "java.util.concurrent.atomic.AtomicReference", "java.util.concurrent.atomic.LongAdder");
  private static final Map<String, String> CHARSETS = Map.of("UTF-8", "UTF_8", "UTF8", "UTF_8", "US-ASCII", "US_ASCII", "ISO-8859-1", "ISO_8859_1", "UTF-16", "UTF_16", "UTF-16BE", "UTF_16BE", "UTF-16LE", "UTF_16LE");
  private final Report r;
  ExpressionChecks(Report report) { r = report; }

  private static String cut(String text) { text = text.replaceAll("\\s+", " "); return text.length() > 60 ? text.substring(0, 57) + "..." : text; }
  private static boolean isLow(Expression e) { e = Code.bare(e); return e instanceof InfixExpression || e instanceof ConditionalExpression || e instanceof Assignment || e instanceof InstanceofExpression || e instanceof LambdaExpression || e instanceof CastExpression || e instanceof PrefixExpression || e instanceof SwitchExpression; }
  /** The text of an expression that gets a dot behind it. */
  private String atom(Expression e) { return isLow(e) ? "(" + r.text(Code.bare(e)) + ")" : r.text(Code.bare(e)); }
  private String not(Expression e) {
    e = Code.bare(e);
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return r.text(Code.bare(p.getOperand()));
    if (e instanceof InfixExpression i && !i.hasExtendedOperands()) { String other = switch (i.getOperator().toString()) { case "==" -> "!="; case "!=" -> "=="; default -> null; }; if (other != null) return r.text(i.getLeftOperand()) + " " + other + " " + r.text(i.getRightOperand()); }
    return "!" + atom(e);
  }

  // ---- operators
  @Override public boolean visit(InfixExpression n) {
    InfixExpression.Operator op = n.getOperator(); Expression left = n.getLeftOperand(), right = n.getRightOperand(); ITypeBinding a = Code.type(left), b = Code.type(right); boolean plain = !n.hasExtendedOperands();
    boolean equal = op == InfixExpression.Operator.EQUALS, unequal = op == InfixExpression.Operator.NOT_EQUALS;
    if (plain && (equal || unequal)) {
      if (Code.isString(left) && Code.isString(right) && r.on("StringEquality") && !Code.isNull(left) && !Code.isNull(right))
        r.add("StringEquality", n, "Strings are compared with '" + op + "', not with 'equals()'").fix("Replace with 'equals()'", n, (equal ? "" : "!") + atom(left) + ".equals(" + r.text(Code.bare(right)) + ")");
      else if (isNumberObject(a) && isNumberObject(b)) r.add("NumberEquality", n, "Number objects are compared with '" + op + "', not with 'equals()'").fix("Replace with 'equals()'", n, (equal ? "" : "!") + atom(left) + ".equals(" + r.text(Code.bare(right)) + ")");
      if (Code.bare(left) instanceof ClassInstanceCreation || Code.bare(right) instanceof ClassInstanceCreation) r.add("NewObjectEquality", n, "A new object is never the same as another one: '" + op + "' is always '" + unequal + "'");
      for (Expression side : new Expression[] { left, right }) if (isNaN(side)) r.add("ComparisonToNaN", n, "Comparison to " + r.text(side) + " is always " + unequal).fix("Replace with 'isNaN()'", n, (equal ? "" : "!") + (Code.isPrimitive(Code.type(side), "float") ? "Float" : "Double") + ".isNaN(" + r.text(side == left ? right : left) + ")");
      for (Expression side : new Expression[] { left, right }) {
        Boolean value = Code.truth(side); Expression other = side == left ? right : left; if (value == null || Code.truth(other) != null || !Code.isPrimitive(Code.type(other), "boolean")) continue;
        String shorter = value == equal ? r.text(Code.bare(other)) : not(other); r.add("PointlessBooleanExpression", n, "'" + cut(r.text(n)) + "' can be simplified to '" + cut(shorter) + "'").fix("Simplify", n, shorter);
      }
    }
    if (plain) sizes(n, op, left, right);
    if (n.resolveConstantExpressionValue() instanceof Boolean value && r.on("ConstantValue") && !(Code.outmost(n).getParent() instanceof InfixExpression) && (Code.variable(left) == null || !Modifier.isStatic(Code.variable(left).getModifiers())) && isVariable(n)) r.add("ConstantValue", n, "The condition '" + cut(r.text(n)) + "' is always '" + value + "'");
    if (op == InfixExpression.Operator.CONDITIONAL_AND || op == InfixExpression.Operator.CONDITIONAL_OR) {
      boolean and = op == InfixExpression.Operator.CONDITIONAL_AND; List<Expression> all = operands(n);
      for (Expression item : all) if (Code.truth(item) instanceof Boolean value && all.size() == 2) {
        Expression other = item == all.get(0) ? all.get(1) : all.get(0); if (Code.truth(other) != null) continue;
        if (value == and) r.add("PointlessBooleanExpression", n, "'" + cut(r.text(n)) + "' can be simplified to '" + cut(r.text(other)) + "'").fix("Simplify", n, r.text(other));
        else if (item == all.get(0)) r.add("PointlessBooleanExpression", n, "'" + cut(r.text(n)) + "' can be simplified to '" + value + "'").fix("Simplify", n, value.toString());
      }
      for (int i = 0; i + 1 < all.size() && r.on("ConditionCoveredByFurtherCondition"); i++) if (Code.bare(all.get(i)) instanceof InfixExpression test && test.getOperator() == (and ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS) && Code.isNull(test.getRightOperand())) {
        Expression next = Code.bare(all.get(i + 1)); if (!and) next = next instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? Code.bare(p.getOperand()) : null;
        Expression tested = next instanceof InstanceofExpression x ? x.getLeftOperand() : next instanceof PatternInstanceofExpression y ? y.getLeftOperand() : null;
        if (tested != null && Code.own(tested) != null && Code.same(tested, test.getLeftOperand())) r.add("ConditionCoveredByFurtherCondition", all.get(i), "Condition '" + cut(r.text(all.get(i))) + "' is covered by the condition behind it").fix("Remove condition", all.get(i).getStartPosition(), all.get(i + 1).getStartPosition(), "");
      }
      if (!and && all.size() == 2 && r.on("EqualsReplaceableByObjectsCall")) objectsEquals(n, all);
    }
    if (op == InfixExpression.Operator.PLUS && Code.isString(n)) joined(n); else arithmetic(n, op, a, b);
    return true;
  }
  private static boolean isVariable(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.resolveBinding() instanceof IVariableBinding v && !Modifier.isStatic(v.getModifiers()); return false; } }); return found[0]; }
  private static boolean isNumberObject(ITypeBinding t) { return Code.isBox(t) && !Code.is(t, "java.lang.Boolean", "java.lang.Character") || Code.is(t, "java.math.BigDecimal", "java.math.BigInteger", "java.lang.Number"); }
  private static boolean isNaN(Expression e) { return Code.variable(e) instanceof IVariableBinding v && v.getName().equals("NaN") && Code.is(v.getDeclaringClass(), "java.lang.Double", "java.lang.Float"); }
  @SuppressWarnings("unchecked") static List<Expression> operands(InfixExpression n) { List<Expression> all = new ArrayList<>(List.of(n.getLeftOperand(), n.getRightOperand())); all.addAll(n.extendedOperands()); return all; }

  /** a == b || a != null && a.equals(b) */
  private void objectsEquals(InfixExpression n, List<Expression> all) {
    if (!(Code.bare(all.get(0)) instanceof InfixExpression same) || same.getOperator() != InfixExpression.Operator.EQUALS || !(Code.bare(all.get(1)) instanceof InfixExpression rest) || rest.getOperator() != InfixExpression.Operator.CONDITIONAL_AND || rest.hasExtendedOperands()) return;
    if (!(Code.bare(rest.getLeftOperand()) instanceof InfixExpression test) || test.getOperator() != InfixExpression.Operator.NOT_EQUALS || !Code.isNull(test.getRightOperand()) || !Code.calls(rest.getRightOperand(), "java.lang.Object", "equals")) return;
    Expression object = Code.receiver(rest.getRightOperand()), value = Code.argument(rest.getRightOperand(), 0);
    if (object != null && Code.own(object) != null && Code.same(object, test.getLeftOperand()) && (Code.same(same.getLeftOperand(), object) && Code.same(same.getRightOperand(), value) || Code.same(same.getLeftOperand(), value) && Code.same(same.getRightOperand(), object)))
      r.add("EqualsReplaceableByObjectsCall", n, "The comparison can be replaced with 'Objects.equals()'").fix("Replace with 'Objects.equals()'", n, "~java.util.Objects.equals(" + r.text(object) + ", " + r.text(value) + ")");
  }

  /** x.size() == 0, s.length() > 0, s.indexOf(t) >= 0 */
  private void sizes(InfixExpression n, InfixExpression.Operator op, Expression left, Expression right) {
    boolean turned = Code.whole(left) != null; Expression call = Code.bare(turned ? right : left); Long value = Code.whole(turned ? left : right); if (value == null || !(call instanceof MethodInvocation m) || m.getExpression() == null) return;
    String sign = turned ? switch (op.toString()) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> op.toString(); } : op.toString(), name = m.getName().getIdentifier(); ITypeBinding type = Code.type(m.getExpression());
    Boolean none = value == 0 ? switch (sign) { case "==", "<=" -> Boolean.TRUE; case "!=", ">" -> Boolean.FALSE; default -> null; } : value == 1 ? switch (sign) { case "<" -> Boolean.TRUE; case ">=" -> Boolean.FALSE; default -> null; } : null;
    if (none != null && m.arguments().isEmpty() && (name.equals("size") || name.equals("length")) && hasIsEmpty(type) && !isInside(m, "isEmpty")) {
      String text = (none ? "" : "!") + r.text(m.getExpression()) + ".isEmpty()"; r.add("SizeReplaceableByIsEmpty", n, "'" + cut(r.text(n)) + "' can be replaced with '" + cut(text) + "'").fix("Replace with 'isEmpty()'", n, text);
    }
    boolean isText = Code.is(type, "java.lang.String"), isList = !isText && Code.isA(type, "java.util.List");
    if (name.equals("indexOf") && m.arguments().size() == 1 && (isText && Code.isString(Code.argument(m, 0)) || isList)) {
      Boolean missing = value == -1 ? switch (sign) { case "==", "<=" -> Boolean.TRUE; case "!=", ">" -> Boolean.FALSE; default -> null; } : value == 0 ? switch (sign) { case "<" -> Boolean.TRUE; case ">=" -> Boolean.FALSE; default -> null; } : null;
      if (missing != null) { String text = (missing ? "!" : "") + r.text(m.getExpression()) + ".contains(" + r.text(Code.argument(m, 0)) + ")"; r.add(isText ? "IndexOfReplaceableByContains" : "ListIndexOfReplaceableByContains", n, "'" + cut(r.text(n)) + "' can be replaced with '" + cut(text) + "'").fix("Replace with 'contains()'", n, text); }
    }
  }
  private boolean hasIsEmpty(ITypeBinding t) { return Code.is(t, "java.lang.String") && r.level >= 6 || Code.isA(t, "java.util.Collection") || Code.isA(t, "java.util.Map") || r.level >= 15 && Code.isA(t, "java.lang.CharSequence"); }
  private static boolean isInside(ASTNode n, String method) { MethodDeclaration m = Code.around(n, MethodDeclaration.class); return m != null && m.getName().getIdentifier().equals(method); }

  private void arithmetic(InfixExpression n, InfixExpression.Operator op, ITypeBinding a, ITypeBinding b) {
    Expression left = n.getLeftOperand(), right = n.getRightOperand(); boolean plain = !n.hasExtendedOperands(), whole = Code.isWhole(a) && Code.isWhole(b); String sign = op.toString();
    if (Code.isNumber(a) && Code.isNumber(b) && plain && (Code.whole(left) == null || Code.whole(right) == null)) {
      boolean zero = whole && Code.isWholeValue(right, 0), first = whole && Code.isWholeValue(left, 0); Expression rest = null; String value = null;
      switch (sign) {
        case "+": rest = zero ? left : first ? right : null; break;
        case "-": rest = zero ? left : null; break;
        case "*": if (Code.isWholeValue(right, 1)) rest = left; else if (Code.isWholeValue(left, 1)) rest = right; else if (zero && Code.isEffectFree(left) || first && Code.isEffectFree(right)) value = "0"; break;
        case "/": if (Code.isWholeValue(right, 1)) rest = left; break;
        case "%": if (whole && Code.isWholeValue(right, 1) && Code.isEffectFree(left)) value = "0"; break;
        default: break;
      }
      // The type of the whole must stay: 1L * x gives a long.
      if (rest != null && !(Code.type(rest) != null && Code.type(rest).isEqualTo(Code.type(n)))) rest = null;
      if (rest != null || value != null) r.add("PointlessArithmeticExpression", n, "'" + cut(r.text(n)) + "' can be replaced with '" + cut(value == null ? r.text(rest) : value) + "'").fix("Simplify", n, value == null ? r.text(rest) : value);
      rest = null; value = null;
      switch (sign) {
        case "&": if (zero && Code.isEffectFree(left) || first && Code.isEffectFree(right)) value = "0"; break;
        case "|": case "^": rest = zero ? left : first ? right : null; break;
        case "<<": case ">>": case ">>>": rest = zero ? left : null; break;
        default: break;
      }
      if (rest != null && !(Code.type(rest) != null && Code.type(rest).isEqualTo(Code.type(n)))) rest = null;
      if (rest != null || value != null) r.add("PointlessBitwiseExpression", n, "'" + cut(r.text(n)) + "' can be replaced with '" + cut(value == null ? r.text(rest) : value) + "'").fix("Simplify", n, value == null ? r.text(rest) : value);
    }
    if (whole && (sign.equals("/") || sign.equals("%")) && Code.isWholeValue(right, 0)) r.add("DivideByZero", n, "Division by zero");
    if (sign.equals("<<") || sign.equals(">>") || sign.equals(">>>")) { Long by = Code.whole(right); int width = Code.isPrimitive(a, "long") ? 63 : 31; if (by != null && Code.isWhole(a) && (by < 0 || by > width)) r.add("ShiftOutOfRange", n, "Shift by '" + by + "' is out of range: an '" + (width == 63 ? "long" : "int") + "' has " + (width + 1) + " bits"); }
    if (whole && sign.equals("/") && isFloatingPlace(n)) {
      Long over = Code.whole(left), under = Code.whole(right); if (!(over != null && under != null && under != 0 && over % under == 0)) r.add("IntegerDivisionInFloatingPointContext", n, "'" + cut(r.text(n)) + "' divides whole numbers where a floating-point number is expected");
    }
    if (whole && (sign.equals("*") || sign.equals("<<")) && Code.isPrimitive(Code.type(n), "int") && n.resolveConstantExpressionValue() == null && Code.isPrimitive(place(n), "long")) {
      Expression first = n.getLeftOperand(); r.add("IntegerMultiplicationImplicitCastToLong", n, "'" + cut(r.text(n)) + "': the " + (sign.equals("*") ? "product" : "shift") + " of 'int' values becomes a 'long' only afterwards").fix("Cast to 'long'", first.getStartPosition(), first.getStartPosition(), "(long) ");
    }
    if (sign.equals("|") || sign.equals("&") || sign.equals("^")) if (Code.isPrimitive(a, "boolean") && plain) for (Expression side : new Expression[] { left, right }) if (Code.truth(side) instanceof Boolean value && value == sign.equals("&") && Code.truth(side == left ? right : left) == null) { Expression other = side == left ? right : left; r.add("PointlessBooleanExpression", n, "'" + cut(r.text(n)) + "' can be simplified to '" + cut(r.text(other)) + "'").fix("Simplify", n, r.text(other)); }
  }
  /** The primitive type that the surroundings turn a number into. */
  private static ITypeBinding place(Expression e) {
    ASTNode at = Code.outmost(e), up = at.getParent(); ITypeBinding wanted = Code.wanted(e); if (wanted != null) return wanted;
    if (up instanceof InfixExpression i && !Code.isString(i) && List.of("+", "-", "*", "/", "%").contains(i.getOperator().toString())) return Code.type(i);
    return null;
  }
  private static boolean isFloatingPlace(Expression e) { ASTNode up = Code.outmost(e).getParent(); return up instanceof CastExpression c ? Code.isFloating(c.resolveTypeBinding()) && e.getParent() instanceof ParenthesizedExpression : Code.isFloating(place(e)); }

  /** "a" + String.valueOf(b), "" + x */
  private void joined(InfixExpression n) {
    List<Expression> all = operands(n);
    if (all.size() == 2 && n.resolveConstantExpressionValue() == null) for (Expression side : all) if ("".equals(Code.string(side)) && !(Code.outmost(n).getParent() instanceof InfixExpression)) {
      Expression other = side == all.get(0) ? all.get(1) : all.get(0); String text = Code.isString(other) && !Code.isNull(other) ? r.text(other) : "String.valueOf(" + r.text(Code.bare(other)) + ")";
      if (!Code.isNull(other)) { r.add("TrivialStringConcatenation", n, "A text is joined with the empty text").fix("Replace with '" + cut(text) + "'", n, text); } break;
    }
    boolean isText = false;
    for (int i = 0; i < all.size(); i++) {
      Expression item = Code.bare(all.get(i)); boolean first = i == 0; Expression value = null;
      if (item instanceof MethodInvocation m && m.arguments().size() == 1 && m.resolveMethodBinding() != null && Modifier.isStatic(m.resolveMethodBinding().getModifiers())) {
        ITypeBinding in = m.resolveMethodBinding().getDeclaringClass(); Expression argument = Code.argument(m, 0); String name = m.getName().getIdentifier();
        if (Code.is(in, "java.lang.String") && name.equals("valueOf") && !Code.type(argument).isArray() || Code.isBox(in) && name.equals("toString")) value = argument;
      }
      // Only next to another text does "+" still join: 1 + String.valueOf(2) is not 1 + 2.
      if (value != null && (isText || first && Code.isString(all.get(1)) || i == 1 && Code.isString(all.get(0)))) r.add("UnnecessaryCallToStringValueOf", item, "The call of '" + ((MethodInvocation) item).getName() + "()' is not needed: '+' turns the value into a text").fix("Remove call", item, isLow(value) ? "(" + r.text(Code.bare(value)) + ")" : r.text(value));
      if (Code.isString(item)) isText = true;
    }
    if (r.level >= 15 && n.resolveConstantExpressionValue() instanceof String && !(Code.outmost(n).getParent() instanceof InfixExpression) && all.size() > 1) {
      int lines = 0; boolean literals = true; for (Expression item : all) { if (!(Code.bare(item) instanceof StringLiteral s)) literals = false; else if (s.getEscapedValue().endsWith("\\n\"")) lines++; }
      if (literals && lines > 0 && all.size() >= 2 && lines >= all.size() - 1) r.add("TextBlockMigration", n, "The joined texts can be written as a text block").fix("Replace with text block", n, block(n, all));
    }
  }
  private String block(InfixExpression n, List<Expression> all) {
    StringBuilder out = new StringBuilder("\"\"\"\n"); int line = r.unit.getPosition(r.unit.getLineNumber(n.getStartPosition()), 0), at = line; while (at < r.text.length() && (r.text.charAt(at) == ' ' || r.text.charAt(at) == '\t')) at++;
    String indent = r.text.substring(line, at) + "        "; boolean ended = false;
    for (Expression item : all) { String text = ((StringLiteral) Code.bare(item)).getEscapedValue(); text = text.substring(1, text.length() - 1).replace("\\\"", "\""); ended = text.endsWith("\\n"); if (ended) text = text.substring(0, text.length() - 2); text = text.replace("\\n", "\n" + indent).replace("\"\"\"", "\\\"\"\""); if (text.endsWith(" ")) text = text.substring(0, text.length() - 1) + "\\s"; out.append(indent).append(text).append(ended ? "\n" : ""); }
    return out.append(ended ? indent : "").append("\"\"\"").toString();
  }

  @Override public boolean visit(PrefixExpression n) {
    Expression inner = Code.bare(n.getOperand());
    if (n.getOperator() == PrefixExpression.Operator.NOT) {
      if (Code.truth(inner) instanceof Boolean value) r.add("PointlessBooleanExpression", n, "'" + r.text(n) + "' can be simplified to '" + !value + "'").fix("Simplify", n, String.valueOf(!value));
      else if (inner instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT || inner instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.NOT_EQUALS && !i.hasExtendedOperands()) r.add("DoubleNegation", n, "Double negation in '" + cut(r.text(n)) + "'").fix("Remove double negation", n, not(inner));
    }
    if (n.getOperator() == PrefixExpression.Operator.PLUS && !Code.is(Code.type(inner), "java.lang.String") && !Code.isPrimitive(Code.type(inner), "char")) r.add("UnaryPlus", n.getStartPosition(), n.getStartPosition() + 1, "Unary plus has no effect").fix("Remove '+'", n, r.text(n.getOperand()));
    return true;
  }

  @Override public boolean visit(ConditionalExpression n) {
    Expression condition = n.getExpression(), yes = n.getThenExpression(), no = n.getElseExpression(); Boolean a = Code.truth(yes), b = Code.truth(no);
    if (Code.truth(condition) instanceof Boolean value) r.add("ConstantConditionalExpression", n, "'" + cut(r.text(n)) + "' always gives '" + cut(r.text(value ? yes : no)) + "'").fix("Simplify", n, r.text(value ? yes : no));
    if (Code.same(yes, no)) r.add("ConditionalExpressionWithIdenticalBranches", n, "Both branches of the conditional expression are '" + cut(r.text(yes)) + "'").fix("Collapse conditional expression", n, r.text(yes));
    else if (a != null || b != null) {
      String text = a != null && b != null ? a ? r.text(Code.bare(condition)) : not(condition) : a != null ? a ? join(condition, "||", no) : null : b ? null : join(condition, "&&", yes);
      if (a != null && a.equals(b)) text = null;
      if (text != null && (a != null || Code.isPrimitive(Code.type(yes), "boolean")) && (b != null || Code.isPrimitive(Code.type(no), "boolean"))) r.add("SimplifiableConditionalExpression", n, "'" + cut(r.text(n)) + "' can be simplified to '" + cut(text) + "'").fix("Simplify", n, text);
    }
    if (Code.bare(condition) instanceof InfixExpression test && !test.hasExtendedOperands()) {
      String sign = test.getOperator().toString(); Expression x = test.getLeftOperand(), y = test.getRightOperand();
      if (Code.isWhole(Code.type(x)) && Code.isWhole(Code.type(y)) && Code.isEffectFree(x) && Code.isEffectFree(y) && sign.matches("[<>]=?")) {
        boolean first = Code.same(yes, x) && Code.same(no, y), turned = Code.same(yes, y) && Code.same(no, x);
        if (first || turned) { String name = sign.startsWith(">") == first ? "max" : "min"; String text = "Math." + name + "(" + r.text(x) + ", " + r.text(y) + ")"; r.add("ManualMinMaxCalculation", n, "The expression can be replaced with 'Math." + name + "()'").fix("Replace with 'Math." + name + "()'", n, text); }
        comparison(n, x, y, sign, yes, no);
      }
      if (Code.isNull(y) && Code.own(x) != null && r.on("EqualsReplaceableByObjectsCall") && sign.equals("==") && Code.bare(yes) instanceof InfixExpression other && other.getOperator() == InfixExpression.Operator.EQUALS && Code.isNull(other.getRightOperand()) && Code.calls(no, "java.lang.Object", "equals") && Code.receiver(no) != null && Code.same(Code.receiver(no), x) && Code.same(Code.argument(no, 0), other.getLeftOperand()))
        r.add("EqualsReplaceableByObjectsCall", n, "The comparison can be replaced with 'Objects.equals()'").fix("Replace with 'Objects.equals()'", n, "~java.util.Objects.equals(" + r.text(x) + ", " + r.text(other.getLeftOperand()) + ")");
    }
    if (r.level >= 8 && Code.calls(condition, "java.util.Map", "containsKey") && Code.calls(yes, "java.util.Map", "get") && Code.receiver(condition) != null && Code.receiver(yes) != null && Code.same(Code.receiver(condition), Code.receiver(yes)) && Code.same(Code.argument(condition, 0), Code.argument(yes, 0)) && Code.isEffectFree(no))
      r.add("Java8MapApi", n, "The expression can be replaced with 'Map.getOrDefault()'").fix("Replace with 'getOrDefault()'", n, r.text(Code.receiver(yes)) + ".getOrDefault(" + r.text(Code.argument(yes, 0)) + ", " + r.text(no) + ")");
    return true;
  }
  private String join(Expression a, String sign, Expression b) { return side(a, sign) + " " + sign + " " + side(b, sign); }
  private String side(Expression e, String sign) { Expression bare = Code.bare(e); return bare instanceof ConditionalExpression || bare instanceof Assignment || bare instanceof InfixExpression i && i.getOperator().toString().equals("||") && sign.equals("&&") ? "(" + r.text(bare) + ")" : r.text(bare); }
  /** a < b ? -1 : a > b ? 1 : 0 */
  private void comparison(ConditionalExpression n, Expression x, Expression y, String sign, Expression yes, Expression no) {
    if (sign.length() != 1 || !(Code.bare(no) instanceof ConditionalExpression next) || !(Code.bare(next.getExpression()) instanceof InfixExpression test) || test.hasExtendedOperands() || !Code.isWholeValue(yes, sign.equals("<") ? -1 : 1)) return;
    String other = test.getOperator().toString(); boolean straight = Code.same(test.getLeftOperand(), x) && Code.same(test.getRightOperand(), y); if (!straight) return; long opposite = sign.equals("<") ? 1 : -1;
    boolean fits = other.equals(sign.equals("<") ? ">" : "<") && Code.isWholeValue(next.getThenExpression(), opposite) && Code.isWholeValue(next.getElseExpression(), 0) || other.equals("==") && Code.isWholeValue(next.getThenExpression(), 0) && Code.isWholeValue(next.getElseExpression(), opposite);
    if (!fits) return; String box = Code.isPrimitive(Code.type(x), "long") || Code.isPrimitive(Code.type(y), "long") ? "Long" : "Integer";
    r.add("UseCompareMethod", n, "The comparison can be replaced with '" + box + ".compare()'").fix("Replace with '" + box + ".compare()'", n, box + ".compare(" + r.text(x) + ", " + r.text(y) + ")");
  }

  @Override public boolean visit(Assignment n) {
    ITypeBinding to = Code.type(n.getLeftHandSide()), from = Code.type(n.getRightHandSide()); String sign = n.getOperator().toString();
    if (!sign.equals("=") && Code.isNumber(to) && Code.isNumber(from) && List.of("+=", "-=", "*=", "/=").contains(sign) && width(from) > width(to) && Code.whole(n.getRightHandSide()) == null) r.add("LossyConversionCompoundAssignment", n.getRightHandSide(), "'" + sign + "' turns the '" + from.getName() + "' value into '" + to.getName() + "' and may lose a part of it").fix("Cast to '" + to.getName() + "'", n, r.text(n.getLeftHandSide()) + " " + sign + " (" + to.getName() + ") " + atom(n.getRightHandSide()));
    if (sign.equals("=") && Code.isNull(n.getRightHandSide())) optionalNull(n.getRightHandSide(), to);
    if ((sign.equals("+=") || sign.equals("=") && Code.bare(n.getRightHandSide()) instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS && Code.same(i.getLeftOperand(), n.getLeftHandSide())) && Code.is(to, "java.lang.String") && r.on("StringConcatenationInLoops")) {
      IVariableBinding v = Code.own(n.getLeftHandSide()); ASTNode loop = Code.loop(n); Statement own = Code.around(n, Statement.class);
      if (v != null && loop != null && !isDeclaredIn(v, loop) && !(Code.after(own) != null && (Code.after(own) instanceof BreakStatement || Code.after(own) instanceof ReturnStatement))) r.add("StringConcatenationInLoops", n, "The text '" + v.getName() + "' is put together in a loop");
    }
    return true;
  }
  private boolean isDeclaredIn(IVariableBinding v, ASTNode in) { ASTNode at = r.unit.findDeclaringNode(v); return at != null && at.getStartPosition() >= in.getStartPosition() && at.getStartPosition() < Code.end(in); }
  private static int width(ITypeBinding t) { return switch (t.getName()) { case "byte" -> 1; case "short", "char" -> 2; case "int" -> 3; case "long" -> 4; case "float" -> 5; default -> 6; }; }
  private void optionalNull(Expression at, ITypeBinding type) { if (Code.is(type, "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble")) r.add("OptionalAssignedToNull", at, "Null stands where an '" + type.getErasure().getName() + "' is expected").fix("Replace with '" + type.getErasure().getName() + ".empty()'", at, type.getErasure().getName() + ".empty()"); }
  @Override public boolean visit(ReturnStatement n) { if (n.getExpression() != null && Code.isNull(n.getExpression()) && Code.body(n) instanceof MethodDeclaration m && m.resolveBinding() != null) optionalNull(n.getExpression(), m.resolveBinding().getReturnType()); return true; }
  @Override public boolean visit(VariableDeclarationFragment n) { if (n.getInitializer() != null && Code.isNull(n.getInitializer()) && n.resolveBinding() != null) optionalNull(n.getInitializer(), n.resolveBinding().getType()); return true; }

  // ---- calls
  @Override public boolean visit(ClassInstanceCreation n) {
    ITypeBinding t = n.resolveTypeBinding(); List<?> arguments = n.arguments(); Expression first = arguments.isEmpty() ? null : (Expression) arguments.get(0); ITypeBinding type = Code.type(first);
    if (arguments.size() == 1 && Code.isBox(t) && n.getAnonymousClassDeclaration() == null) {
      String name = t.getName(); if (Code.is(t, "java.lang.Boolean")) r.add("BooleanConstructor", n, "A new 'Boolean' object is created").fix("Replace with 'Boolean.valueOf()'", n, "Boolean.valueOf(" + r.text(first) + ")");
      else if (type != null && type.isPrimitive()) r.add("CachedNumberConstructorCall", n, "A new '" + name + "' object is created for a number").fix("Replace with '" + name + ".valueOf()'", n, name + ".valueOf(" + r.text(first) + ")");
    }
    if (Code.is(t, "java.lang.String") && arguments.size() == 1 && Code.isString(first)) r.add("StringOperationCanBeSimplified", n, "The text is copied although a text never changes").fix("Replace with argument", n, r.text(first));
    if (Code.is(t, "java.math.BigDecimal") && first != null && Code.isFloating(type)) r.add("UnpredictableBigDecimalConstructorCall", n, "'new BigDecimal()' of a floating-point number gives a number that is slightly off").fix("Replace with 'BigDecimal.valueOf()'", n, "BigDecimal.valueOf(" + r.text(first) + ")");
    AnonymousClassDeclaration body = n.getAnonymousClassDeclaration(); boolean runs = body != null && body.bodyDeclarations().stream().anyMatch(item -> item instanceof MethodDeclaration m && m.getName().getIdentifier().equals("run") && m.parameters().isEmpty());
    if (t != null && Code.is(body == null ? t : t.getSuperclass(), "java.lang.Thread") && !runs && (arguments.isEmpty() || arguments.size() == 1 && Code.isString(first))) r.add("ThreadWithDefaultRunMethod", n, "The thread has nothing to run: 'Thread' is created without a 'Runnable' and 'run()' isn't overridden");
    if (Code.is(t, "java.io.FileInputStream", "java.io.FileOutputStream") && r.level >= 7 && arguments.size() == 1 && (Code.is(type, "java.io.File") || Code.isString(first))) {
      boolean in = Code.is(t, "java.io.FileInputStream"); String call = in ? "newInputStream" : "newOutputStream";
      if (!Code.is(Code.wanted(n), "java.io.FileInputStream", "java.io.FileOutputStream") && Code.wanted(n) != null) r.add("IOStreamConstructor", n, "'" + t.getName() + "' can be opened with 'Files." + call + "()'").fix("Replace with 'Files." + call + "()'", n, "~java.nio.file.Files." + call + "(" + (Code.isString(first) ? "~java.nio.file.Path.of(" + r.text(first) + ")" : atom(first) + ".toPath()") + ")");
    }
    if (n.getAnonymousClassDeclaration() == null && t != null && t.isFromSource() && arguments.isEmpty() && isUtility(t)) r.add("InstantiationOfUtilityClass", n, "'" + t.getName() + "' has only static members, so an object of it is of no use");
    charset(n, arguments, "java.lang.String", t); varargs(n, n.resolveConstructorBinding(), arguments);
    return true;
  }
  private static boolean isUtility(ITypeBinding t) {
    if (t.isInterface() || t.isEnum() || t.isRecord() || t.isAnonymous() || t.getInterfaces().length > 0 || !Code.is(t.getSuperclass(), "java.lang.Object")) return false;
    int members = 0; for (IMethodBinding m : t.getDeclaredMethods()) if (!m.isConstructor()) { members++; if (!Modifier.isStatic(m.getModifiers())) return false; } else if (m.getParameterTypes().length > 0) return false;
    for (IVariableBinding f : t.getDeclaredFields()) { members++; if (!Modifier.isStatic(f.getModifiers())) return false; } return members > 0;
  }
  private void charset(ASTNode n, List<?> arguments, String type, ITypeBinding in) {
    if (r.level < 7 || arguments.isEmpty() || !Code.is(in, type)) return;
    Expression last = (Expression) arguments.get(arguments.size() - 1); String name = Code.bare(last) instanceof StringLiteral s ? CHARSETS.get(s.getLiteralValue().toUpperCase(java.util.Locale.ROOT)) : null; if (name == null) return;
    if (n instanceof ClassInstanceCreation && arguments.size() < 2) return;
    r.add("CharsetObjectCanBeUsed", last, "'StandardCharsets." + name + "' can be used").fix("Replace with 'StandardCharsets." + name + "'", n instanceof MethodInvocation m && m.getName().getIdentifier().equals("forName") ? n : last, "~java.nio.charset.StandardCharsets." + name);
  }
  private void varargs(ASTNode n, IMethodBinding m, List<?> arguments) {
    if (m == null || !m.isVarargs() || arguments.size() != m.getParameterTypes().length || !r.on("RedundantArrayCreation")) return;
    ITypeBinding wanted = m.getMethodDeclaration().getParameterTypes()[arguments.size() - 1], used = m.getParameterTypes()[arguments.size() - 1];
    if (!(Code.bare((Expression) arguments.get(arguments.size() - 1)) instanceof ArrayCreation array) || array.getInitializer() == null || Code.isOverloaded(m.getMethodDeclaration()) || wanted == null || !used.getErasure().isEqualTo(Code.type(array).getErasure())) return;
    List<?> items = array.getInitializer().expressions(); if (items.size() == 1 && (Code.isNull((Expression) items.get(0)) || Code.type((Expression) items.get(0)) != null && Code.type((Expression) items.get(0)).isArray())) return;
    int from = items.isEmpty() ? arguments.size() > 1 ? Code.end((ASTNode) arguments.get(arguments.size() - 2)) : array.getStartPosition() : array.getStartPosition(); String text = items.isEmpty() ? "" : r.text(((ASTNode) items.get(0)).getStartPosition(), Code.end((ASTNode) items.get(items.size() - 1)));
    r.add("RedundantArrayCreation", array.getStartPosition(), array.getInitializer().getStartPosition(), "The array for the variable number of arguments is made by itself").fix("Remove explicit array creation", from, Code.end(array), text);
  }

  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true;
    String name = n.getName().getIdentifier(); ITypeBinding in = m.getDeclaringClass(); Expression on = n.getExpression(); ITypeBinding type = Code.type(on); List<?> arguments = n.arguments(); Expression first = arguments.isEmpty() ? null : (Expression) arguments.get(0); boolean isStatic = Modifier.isStatic(m.getModifiers());
    if (name.equals("equals") && arguments.size() == 1 && on != null && !isStatic) {
      if (type != null && type.isArray()) r.add("ArrayEquals", n.getName(), "'equals()' of an array compares the object, not its elements").fix("Replace with 'Arrays.equals()'", n, "~java.util.Arrays.equals(" + r.text(on) + ", " + r.text(first) + ")");
      else if (NO_EQUALS.contains(Code.name(type))) r.add("EqualsOnSuspiciousObject", n.getName(), "'" + type.getErasure().getName() + "' doesn't define 'equals()': only the same object is equal");
      if (Code.own(on) != null && Code.same(on, first)) r.add("EqualsWithItself", n.getName(), "'equals()' is called on the object it compares with");
      if (Code.is(type, "java.lang.String") && "".equals(Code.string(first)) && r.level >= 6) r.add("StringEqualsEmptyString", n, "'" + cut(r.text(n)) + "' can be replaced with '" + cut(r.text(on)) + ".isEmpty()'").fix("Replace with 'isEmpty()'", n, r.text(on) + ".isEmpty()");
      if (Code.is(type, "java.net.URL")) r.add("UrlHashCode", n.getName(), "'equals()' of a 'URL' looks the host up in the network");
    }
    if (name.equals("hashCode") && arguments.isEmpty() && on != null) { if (type != null && type.isArray()) r.add("ArrayHashCode", n.getName(), "'hashCode()' of an array doesn't look at its elements").fix("Replace with 'Arrays.hashCode()'", n, "~java.util.Arrays.hashCode(" + r.text(on) + ")"); if (Code.is(type, "java.net.URL")) r.add("UrlHashCode", n.getName(), "'hashCode()' of a 'URL' looks the host up in the network"); }
    if (isStatic && Code.is(in, "java.util.Objects") && name.equals("equals") && arguments.size() == 2 && Code.type(first) != null && Code.type(first).isArray() && Code.type((Expression) arguments.get(1)) != null && Code.type((Expression) arguments.get(1)).isArray()) r.add("ArrayObjectsEquals", n, "'Objects.equals()' compares the arrays themselves, not their elements").fix("Replace with 'Arrays.equals()'", n, "~java.util.Arrays.equals(" + r.text(first) + ", " + r.text((Expression) arguments.get(1)) + ")");
    if (name.equals("printStackTrace") && arguments.isEmpty() && Code.isA(in, "java.lang.Throwable")) r.add("ThrowablePrintStackTrace", n.getName(), "'printStackTrace()' writes to the error output; a log would keep it");
    if ((name.equals("println") || name.equals("print")) && arguments.size() == 1 && Code.isA(Code.type(first), "java.lang.Throwable") && on != null && Code.variable(on) instanceof IVariableBinding v && Code.is(v.getDeclaringClass(), "java.lang.System")) r.add("ThrowablePrintedToSystemOut", first, "The exception '" + cut(r.text(first)) + "' is written to 'System." + v.getName() + "'");
    if (Code.is(in, "java.lang.String") && !isStatic && on != null) {
      if (name.equals("toString")) r.add("StringOperationCanBeSimplified", n, "'toString()' of a text gives the same text").fix("Remove call", n, r.text(on));
      if (name.equals("substring") && arguments.size() == 1 && Code.isWholeValue(first, 0)) r.add("StringOperationCanBeSimplified", n, "'substring(0)' gives the whole text").fix("Remove call", n, r.text(on));
      if (name.equals("substring") && arguments.size() == 2 && Code.calls((Expression) arguments.get(1), "java.lang.String", "length") && Code.receiver((Expression) arguments.get(1)) != null && Code.own(on) != null && Code.same(Code.receiver((Expression) arguments.get(1)), on)) r.add("StringOperationCanBeSimplified", n, "The second argument of 'substring()' is not needed").fix("Remove argument", Code.end(first), Code.end((Expression) arguments.get(1)), "");
      if (first != null && (name.equals("split") || name.equals("replaceAll") || name.equals("replaceFirst")) && Code.string(first) instanceof String regex && (regex.equals(".") || regex.equals("|") || regex.equals("||"))) r.add("ReplaceAllDot", first, "'" + regex + "' is a regular expression here that " + (regex.equals(".") ? "fits every character" : "fits everywhere"));
      if (name.equals("replaceAll") && Code.string(first) instanceof String regex && Code.string((Expression) arguments.get(1)) instanceof String to && !regex.isEmpty() && !regex.matches("(?s).*[\\\\^$.|?*+()\\[\\]{}].*") && !to.contains("\\") && !to.contains("$")) r.add("ReplaceAllNonRegex", n.getName(), "'replaceAll()' gets a plain text, so 'replace()' does the same").fix("Replace with 'replace()'", n.getName(), "replace");
      if (name.equals("getBytes")) charset(n, arguments, "java.lang.String", in);
    }
    if (isStatic && Code.is(in, "java.nio.charset.Charset") && name.equals("forName")) charset(n, arguments, "java.nio.charset.Charset", in);
    if (isStatic && Code.is(in, "java.lang.String") && name.equals("format")) format(n, arguments);
    if (!isStatic && name.equals("printf") && Code.isA(in, "java.io.PrintStream")) formats(n, arguments);
    if (!isStatic && name.equals("formatted") && Code.is(in, "java.lang.String") && Code.string(on) != null) { List<Object> all = new ArrayList<>(List.of(on)); all.addAll(arguments); formats(n, all); }
    if (!isStatic && name.equals("append") && arguments.size() == 1 && Code.is(in, "java.lang.StringBuilder", "java.lang.StringBuffer", "java.lang.AbstractStringBuilder") && Code.bare(first) instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS && Code.isString(i) && i.resolveConstantExpressionValue() == null) {
      List<Expression> all = operands(i); int at = 0; while (at < all.size() && !Code.isString(all.get(at))) at++;
      if (at <= 1) { r.add("StringConcatenationInsideStringBufferAppend", n.getName(), "A text is put together inside 'append()'").fix("Replace with chained 'append()' calls", first.getStartPosition(), Code.end(n), chain(all)); }
    }
    if (Code.isA(in, "java.util.Collection") && !isStatic && on != null) {
      if ((name.equals("add") || name.equals("addAll") || name.equals("remove") || name.equals("contains")) && arguments.size() == 1 && Code.own(on) != null && Code.same(on, first)) r.add("CollectionAddedToSelf", n.getName(), "'" + name + "()' is called with the collection itself");
      if (name.equals("toArray") && arguments.size() == 1 && Code.bare(first) instanceof ArrayCreation array && array.getInitializer() == null && array.dimensions().size() == 1 && !Code.isWholeValue((Expression) array.dimensions().get(0), 0)) r.add("ToArrayCallWithZeroLengthArrayArgument", n.getName(), "'toArray()' is called with an array of the final size").fix("Replace with empty array", (Expression) array.dimensions().get(0), "0");
      if (r.level >= 21 && name.equals("get") && Code.isA(type, "java.util.List") && arguments.size() == 1 && Code.own(on) != null) {
        if (Code.isWholeValue(first, 0)) r.add("SequencedCollectionMethodCanBeUsed", n.getName(), "'getFirst()' can be used").fix("Replace with 'getFirst()'", n, r.text(on) + ".getFirst()");
        else if (Code.bare(first) instanceof InfixExpression last && last.getOperator() == InfixExpression.Operator.MINUS && Code.isWholeValue(last.getRightOperand(), 1) && Code.calls(last.getLeftOperand(), "java.util.Collection", "size") && Code.receiver(last.getLeftOperand()) != null && Code.same(Code.receiver(last.getLeftOperand()), on)) r.add("SequencedCollectionMethodCanBeUsed", n.getName(), "'getLast()' can be used").fix("Replace with 'getLast()'", n, r.text(on) + ".getLast()");
      }
    }
    if (isStatic && Code.is(in, "java.util.Collections")) {
      if (name.equals("sort") && r.level >= 8 && arguments.size() == 2) r.add("Java8ListSort", n.getName(), "'Collections.sort()' can be replaced with 'List.sort()'").fix("Replace with 'List.sort()'", n, atom(first) + ".sort(" + r.text((Expression) arguments.get(1)) + ")");
      String kind = switch (name) { case "unmodifiableList" -> "List"; case "unmodifiableSet" -> "Set"; default -> null; }; Expression made = kind == null ? null : Code.bare(first); if (made instanceof ClassInstanceCreation c && c.arguments().size() == 1 && c.getAnonymousClassDeclaration() == null) made = Code.bare((Expression) c.arguments().get(0)); else if ("Set".equals(kind)) made = null;
      if (kind != null && r.level >= 9 && Code.calls(made, "java.util.Arrays", "asList") && ((MethodInvocation) made).arguments().stream().noneMatch(item -> Code.isNull((Expression) item)) && !(((MethodInvocation) made).arguments().size() == 1 && Code.type(Code.argument(made, 0)) != null && Code.type(Code.argument(made, 0)).isArray())) {
        List<?> items = ((MethodInvocation) made).arguments(); r.add("Java9CollectionFactory", n.getName(), "The collection can be made with '" + kind + ".of()'").fix("Replace with '" + kind + ".of()'", n, kind + ".of(" + (items.isEmpty() ? "" : r.text(((ASTNode) items.get(0)).getStartPosition(), Code.end((ASTNode) items.get(items.size() - 1)))) + ")");
      }
    }
    if (isStatic && Code.is(in, "java.util.Arrays") && name.equals("asList") && (arguments.isEmpty() || arguments.size() == 1 && !(Code.type(first) != null && Code.type(first).isArray()) && !Code.isNull(first))) r.add("ArraysAsListWithZeroOrOneArgument", n, "'Arrays.asList()' is called with " + (arguments.isEmpty() ? "no argument" : "one argument")).fix(arguments.isEmpty() ? "Replace with 'Collections.emptyList()'" : "Replace with 'Collections.singletonList()'", n, arguments.isEmpty() ? "~java.util.Collections.emptyList()" : "~java.util.Collections.singletonList(" + r.text(first) + ")");
    streams(n, m, name, in, on);
    if (!isStatic && Code.is(in, "java.math.BigDecimal") && (name.equals("divide") && arguments.size() == 1 || name.equals("setScale") && arguments.size() == 1)) r.add("BigDecimalMethodWithoutRoundingCalled", n.getName(), "'BigDecimal." + name + "()' is called without a way of rounding");
    if (!isStatic && name.equals("finalize") && arguments.isEmpty()) r.add("NoExplicitFinalizeCalls", n.getName(), "'finalize()' is called directly");
    if (!isStatic && name.equals("run") && arguments.isEmpty() && on != null && Code.isA(type, "java.lang.Thread")) r.add("ThreadRun", n.getName(), "'run()' of a thread runs in the present thread").fix("Replace with 'start()'", n.getName(), "start");
    if (isStatic && Code.is(in, "java.lang.Thread") && name.equals("sleep") && Code.loop(n) instanceof ASTNode loop && Code.loopBody(loop) != null) r.add("BusyWait", n.getName(), "'Thread.sleep()' is called in a loop: the thread waits by asking again and again");
    if (!isStatic && name.equals("set") && Code.is(in, "java.lang.ThreadLocal") && arguments.size() == 1 && Code.isNull(first)) r.add("ThreadLocalSetWithNull", n.getName(), "'set(null)' keeps the entry of the thread; 'remove()' takes it away").fix("Replace with 'remove()'", n, r.text(on) + ".remove()");
    if (!isStatic && name.equals("getClass") && arguments.isEmpty() && Code.bare(on) instanceof ClassInstanceCreation made && made.getAnonymousClassDeclaration() == null) r.add("InstantiatingObjectToGetClassObject", n, "An object is created only to get its class").fix("Replace with class literal", n, r.text(made.getType()).replaceAll("<.*>$", "") + ".class");
    if (!isStatic && name.equals("get") && arguments.isEmpty() && Code.is(type, "java.util.Optional") || !isStatic && name.startsWith("getAs") && Code.is(type, "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble")) optionalGet(n, on, type);
    if (!Code.isUsed(n)) ignored(n, m, name, in); else if (!isStatic) unboxed(n, name, type, on);
    if (isStatic && Code.isBox(in) && name.equals("valueOf") && arguments.size() == 1 && Code.type(first) != null && Code.type(first).isPrimitive() && Code.is(Code.type(n), in.getQualifiedName()) && Code.is(Code.wanted(n), in.getQualifiedName()) && PARSED.containsKey(in.getQualifiedName()) && Code.name(in).endsWith(boxOf(Code.type(first)))) r.add("UnnecessaryBoxing", n, "The number is turned into an object by itself").fix("Remove boxing", n, r.text(first));
    varargs(n, m, arguments);
    return true;
  }
  private static String boxOf(ITypeBinding t) { return switch (t.getName()) { case "int" -> "Integer"; case "char" -> "Character"; default -> Character.toUpperCase(t.getName().charAt(0)) + t.getName().substring(1); }; }
  private String chain(List<Expression> all) { StringBuilder out = new StringBuilder(); for (Expression item : all) out.append(out.isEmpty() ? "" : ".append(").append(r.text(Code.bare(item))).append(")"); return out.toString(); }

  /** x.intValue() where an int is wanted anyway. */
  private void unboxed(MethodInvocation n, String name, ITypeBinding type, Expression on) {
    if (on == null || !Code.isBox(type) || !name.equals(PARSED.get(Code.name(type)))) return;
    ASTNode up = Code.above(n); String primitive = name.substring(0, name.length() - 5); boolean fits = Code.isPrimitive(Code.wanted(n), primitive);
    if (!fits && up instanceof InfixExpression i && !Code.isString(i)) { Expression other = Code.same(i.getLeftOperand(), n) ? i.getRightOperand() : i.getLeftOperand(); boolean equality = List.of("==", "!=").contains(i.getOperator().toString()); fits = !equality || Code.type(other) != null && Code.type(other).isPrimitive(); }
    if (fits) r.add("UnnecessaryUnboxing", n, "The object is turned into a number by itself").fix("Remove unboxing", n, r.text(on));
  }

  private void streams(MethodInvocation n, IMethodBinding m, String name, ITypeBinding in, Expression on) {
    if (r.level < 8 || on == null) return;
    boolean stream = Code.isA(in, "java.util.stream.BaseStream"), optional = Code.is(in, "java.util.Optional"); Expression source = Code.bare(on);
    if (stream && name.equals("forEach") && Code.calls(source, "java.util.Collection", "stream") && Code.receiver(source) != null) r.add("SimplifyStreamApiCallChains", source.getStartPosition() + r.text(source).lastIndexOf("stream"), Code.end(n.getName()), "'stream().forEach()' can be replaced with 'forEach()'").fix("Replace with 'forEach()'", Code.end(Code.receiver(source)), Code.end(n.getName()), ".forEach");
    if (stream && name.equals("count") && Code.calls(source, "java.util.Collection", "stream") && Code.receiver(source) != null) r.add("ReplaceInefficientStreamCount", source.getStartPosition() + r.text(source).lastIndexOf("stream"), Code.end(n), "'stream().count()' can be replaced with 'size()'").fix("Replace with 'size()'", Code.end(Code.receiver(source)), Code.end(n), ".size()");
    if (optional && (name.equals("isPresent") || name.equals("isEmpty")) && Code.calls(source, "java.util.stream.Stream", "findFirst", "findAny") && Code.calls(Code.receiver(source), "java.util.stream.Stream", "filter")) {
      MethodInvocation filter = (MethodInvocation) Code.bare(Code.receiver(source)); String better = name.equals("isPresent") ? "anyMatch" : "noneMatch";
      r.add("SimplifyStreamApiCallChains", filter.getName().getStartPosition(), Code.end(n), "'filter()." + ((MethodInvocation) source).getName() + "()." + name + "()' can be replaced with '" + better + "()'").fix("Replace with '" + better + "()'", filter.getName().getStartPosition(), Code.end(n), better + "(" + r.text(Code.argument(filter, 0)) + ")");
    }
    if (name.equals("stream") && Code.isA(in, "java.util.Collection") && Code.calls(source, "java.util.Arrays", "asList") && ((MethodInvocation) source).arguments().size() > 1) r.add("SimplifyStreamApiCallChains", n, "'Arrays.asList().stream()' can be replaced with 'Stream.of()'").fix("Replace with 'Stream.of()'", n, "~java.util.stream.Stream.of(" + r.text(Code.argument(source, 0).getStartPosition(), Code.end((ASTNode) ((MethodInvocation) source).arguments().get(((MethodInvocation) source).arguments().size() - 1))) + ")");
    if (stream && name.equals("collect") && r.level >= 16 && n.arguments().size() == 1 && Code.calls(Code.argument(n, 0), "java.util.stream.Collectors", "toUnmodifiableList")) r.add("SimplifyStreamApiCallChains", n.getName().getStartPosition(), Code.end(n), "'collect(toUnmodifiableList())' can be replaced with 'toList()'").fix("Replace with 'toList()'", n.getName().getStartPosition(), Code.end(n), "toList()");
  }

  private void optionalGet(MethodInvocation n, Expression on, ITypeBinding type) {
    if (!r.on("OptionalGetWithoutIsPresent")) return; IVariableBinding v = Code.own(on); Expression source = Code.bare(on);
    boolean unsure = false;
    if (v != null && !v.isField()) {
      ASTNode body = Code.body(n); while (body instanceof LambdaExpression && Code.body(body) != null && !isDeclaredIn(v, body)) body = Code.body(body);
      unsure = body != null && Code.uses(body, v).stream().allMatch(use -> use == Code.bare(on) || Code.isWritten(use)); ASTNode made = r.unit.findDeclaringNode(v);
      if (made instanceof VariableDeclaration d && d.getInitializer() != null && Code.calls(d.getInitializer(), "java.util.Optional", "of")) unsure = false; if (made instanceof VariableDeclaration d && Code.above(d) instanceof LambdaExpression) unsure = false;
    } else if (source instanceof MethodInvocation call && call.resolveMethodBinding() != null) {
      // Straight behind a call nobody can have asked before, unless the same call stands in a condition.
      String own = r.text(source); boolean[] asked = { Code.calls(source, "java.util.Optional", "of") || Code.calls(source, "java.util.OptionalInt", "of") }; ASTNode body = Code.body(n);
      if (body != null) body.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation other) { if (other.getExpression() != null && (other.getName().getIdentifier().equals("isPresent") || other.getName().getIdentifier().equals("isEmpty")) && r.text(other.getExpression()).equals(own)) asked[0] = true; return true; } }); unsure = !asked[0];
    }
    if (unsure) r.add("OptionalGetWithoutIsPresent", n.getName(), "'" + type.getErasure().getName() + "." + n.getName() + "()' without a look at 'isPresent()'");
  }

  /** Calls whose only purpose is the result. */
  private void ignored(MethodInvocation n, IMethodBinding m, String name, ITypeBinding in) {
    if (Code.isPrimitive(m.getReturnType(), "void")) return; String type = Code.name(in);
    boolean only = switch (type) {
      case "java.lang.String" -> !name.equals("getChars") && !name.equals("intern"); case "java.math.BigDecimal", "java.math.BigInteger", "java.util.regex.Pattern", "java.util.UUID" -> true; case "java.lang.Math", "java.lang.StrictMath" -> !name.endsWith("Exact");
      case "java.util.Optional" -> !name.startsWith("orElseThrow") && !name.equals("map") && !name.equals("filter") && !name.equals("flatMap") && !name.equals("or") && !name.equals("get");
      case "java.io.File" -> Set.of("delete", "mkdir", "mkdirs", "createNewFile", "renameTo", "setLastModified", "setReadOnly", "setWritable", "setReadable", "setExecutable", "exists", "isFile", "isDirectory", "length", "getName", "getPath").contains(name);
      case "java.util.regex.Matcher" -> Set.of("groupCount", "hitEnd", "start", "end", "group", "replaceAll", "replaceFirst").contains(name); case "java.lang.Object" -> name.equals("hashCode") || name.equals("toString") || name.equals("equals") && n.getExpression() != null;
      case "java.util.Collection", "java.util.List", "java.util.Set", "java.util.Map", "java.util.ArrayList", "java.util.HashMap", "java.util.HashSet", "java.util.LinkedList" -> Set.of("size", "isEmpty", "contains", "containsAll", "containsKey", "containsValue", "indexOf", "lastIndexOf", "toArray", "entrySet", "keySet", "values", "subList").contains(name);
      case "java.io.InputStream", "java.io.Reader" -> name.equals("read") && !n.arguments().isEmpty() || name.equals("skip");
      default -> type.startsWith("java.time.") && !type.startsWith("java.time.format") && !name.equals("parse") && !name.equals("of") && !name.startsWith("from") || Code.isA(in, "java.util.stream.BaseStream") && Code.isA(m.getReturnType(), "java.util.stream.BaseStream") && !name.equals("onClose") || Code.isBox(in) && !name.startsWith("parse") && !name.equals("valueOf") && !name.equals("decode");
    };
    if (only) r.add("IgnoreResultOfCall", n.getName(), "The result of '" + in.getErasure().getName() + "." + name + "()' is not used");
  }

  private void format(MethodInvocation n, List<?> arguments) {
    if (arguments.size() == 1 && Code.string((Expression) arguments.get(0)) instanceof String text && !text.contains("%")) r.add("RedundantStringFormatCall", n, "'String.format()' has nothing to fill in").fix("Remove call", n, r.text((Expression) arguments.get(0)));
    else formats(n, arguments);
  }
  private static final java.util.regex.Pattern PLACE = java.util.regex.Pattern.compile("%(?:(\\d+)\\$|(<))?([-#+ 0,(]*)(\\d+)?(\\.\\d+)?([tT])?([a-zA-Z%])?");
  private void formats(MethodInvocation n, List<?> arguments) {
    if (!r.on("MalformedFormatString") || arguments.isEmpty()) return; int at = Code.string((Expression) arguments.get(0)) == null && arguments.size() > 1 ? 1 : 0; String text = Code.string((Expression) arguments.get(at)); if (text == null) return;
    int given = arguments.size() - at - 1; if (given == 1 && Code.type((Expression) arguments.get(at + 1)) != null && Code.type((Expression) arguments.get(at + 1)).isArray()) return;
    int next = 0, most = 0; java.util.regex.Matcher found = PLACE.matcher(text);
    while (found.find()) {
      String kind = found.group(7); if (kind == null || !"bBhHsScCdoxXeEfgGaAn%tT".contains(kind) && found.group(6) == null) { r.add("MalformedFormatString", (Expression) arguments.get(at), "The format '" + found.group() + "' is not known"); return; }
      if (kind.equals("%") || kind.equals("n")) continue; int number = found.group(1) != null ? Integer.parseInt(found.group(1)) : found.group(2) != null ? next : ++next; most = Math.max(most, number);
      if (number >= 1 && number <= given) {
        Expression value = (Expression) arguments.get(at + number); ITypeBinding t = Code.type(value); boolean digits = "doxX".contains(kind) && found.group(6) == null, parts = "eEfgGaA".contains(kind) && found.group(6) == null;
        boolean wrong = digits && (Code.isFloating(t) || Code.is(t, "java.lang.String", "java.lang.Double", "java.lang.Float", "java.lang.Boolean") || Code.isPrimitive(t, "boolean")) || parts && (Code.isWhole(t) || Code.is(t, "java.lang.String", "java.lang.Integer", "java.lang.Long", "java.lang.Boolean") || Code.isPrimitive(t, "boolean"));
        if (wrong) r.add("MalformedFormatString", value, "The argument of type '" + t.getName() + "' does not fit the format '" + found.group() + "'");
      }
    }
    if (most > given) r.add("MalformedFormatString", (Expression) arguments.get(at), "The text asks for " + most + " argument" + (most == 1 ? "" : "s") + ", but " + given + " " + (given == 1 ? "is" : "are") + " given");
    else if (next < given && most < given) r.add("MalformedFormatString", (Expression) arguments.get(at), "The text uses " + most + " argument" + (most == 1 ? "" : "s") + ", but " + given + " are given");
  }

  @Override public boolean visit(CastExpression n) {
    if (Code.isPrimitive(n.resolveTypeBinding(), "int") && Code.calls(n.getExpression(), "java.lang.Math", "random")) r.add("MathRandomCastToInt", n, "'(int) Math.random()' is always 0");
    return true;
  }

  // ---- lambdas and anonymous classes
  @Override public boolean visit(LambdaExpression n) {
    if (n.getBody() instanceof Block b && b.statements().size() == 1) {
      Statement only = (Statement) b.statements().get(0); Expression e = only instanceof ReturnStatement s ? s.getExpression() : Code.expression(only);
      if (e != null && !hasComment(b)) r.add("CodeBlock2Expr", only instanceof ReturnStatement ? only.getStartPosition() : b.getStartPosition(), only instanceof ReturnStatement ? only.getStartPosition() + 6 : b.getStartPosition() + 1, "The lambda can consist of the expression alone").fix("Replace with expression lambda", b, r.text(e));
    }
    Expression body = n.getBody() instanceof Expression e ? e : Code.only((Block) n.getBody()) instanceof ReturnStatement s ? s.getExpression() : Code.expression(Code.only((Block) n.getBody()));
    String shorter = body == null ? null : reference(n, Code.bare(body));
    if (shorter != null) r.add("Convert2MethodRef", body, "The lambda can be replaced with a method reference").fix("Replace lambda with method reference", n, shorter); else if (body != null) comparator(n, Code.bare(body));
    return true;
  }
  private boolean hasComment(ASTNode in) { for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= in.getStartPosition() && Code.end(c) <= Code.end(in)) return true; } return false; }
  private static List<IVariableBinding> parameters(LambdaExpression n) { List<IVariableBinding> all = new ArrayList<>(); for (Object p : n.parameters()) all.add(((VariableDeclaration) p).resolveBinding()); return all; }
  private static boolean isList(List<?> arguments, List<IVariableBinding> parameters, int from) {
    if (arguments.size() != parameters.size() - from) return false;
    for (int i = 0; i < arguments.size(); i++) if (!(Code.bare((Expression) arguments.get(i)) instanceof SimpleName s) || parameters.get(i + from) == null || !parameters.get(i + from).isEqualTo(s.resolveBinding())) return false;
    return true;
  }
  /** The method reference that does the same as a lambda. */
  private String reference(LambdaExpression n, Expression body) {
    List<IVariableBinding> all = parameters(n); ASTNode up = Code.above(n); if (all.contains(null) || Code.single(n.resolveTypeBinding()) == null) return null;
    // The other methods of the same name may stop fitting once the lambda has no parameters of its own.
    if (up instanceof MethodInvocation m && isArgument(m.arguments(), n) && Code.isOverloaded(m.resolveMethodBinding()) || up instanceof ClassInstanceCreation c && isArgument(c.arguments(), n) && Code.isOverloaded(c.resolveConstructorBinding())) return null;
    if (body instanceof ClassInstanceCreation c && c.getExpression() == null && c.getAnonymousClassDeclaration() == null && isList(c.arguments(), all, 0) && c.resolveTypeBinding() != null) return r.text(c.getType()).replace("<>", "") + "::new";
    if (body instanceof ArrayCreation a && all.size() == 1 && a.getInitializer() == null && a.dimensions().size() == 1 && isList(a.dimensions(), all, 0) && a.getType().getDimensions() == 1) return r.text(a.getType().getElementType()) + "[]::new";
    if (body instanceof SuperMethodInvocation s && s.getQualifier() == null && isList(s.arguments(), all, 0)) return "super::" + s.getName();
    if (!(body instanceof MethodInvocation call) || call.resolveMethodBinding() == null || !call.typeArguments().isEmpty()) return null;
    IMethodBinding m = call.resolveMethodBinding(); String name = call.getName().getIdentifier(); Expression on = Code.bare(call.getExpression()); ITypeBinding in = m.getDeclaringClass();
    if (m.isVarargs()) return null;
    if (Modifier.isStatic(m.getModifiers())) return !isList(call.arguments(), all, 0) || hasTwin(in, name, all.size(), true) ? null : (on == null ? in.getErasure().getName() : r.text(on)) + "::" + name;
    if (on instanceof SimpleName s && !all.isEmpty() && all.get(0).isEqualTo(s.resolveBinding()) && isList(call.arguments(), all, 1)) {
      ITypeBinding type = all.get(0).getType(); if (type.isTypeVariable() || type.isCapture() || type.isWildcardType() || type.isIntersectionType() || type.isAnonymous() || hasTwin(type, name, all.size(), false)) return null;
      return type.getErasure().getName() + "::" + name;
    }
    if (!isList(call.arguments(), all, 0)) return null;
    if (on == null) { ITypeBinding here = typeAround(n); return here == null || !here.isSubTypeCompatible(in.getErasure()) ? null : "this::" + name; }
    if (on instanceof ThisExpression) return r.text(on) + "::" + name;
    IVariableBinding v = Code.own(on); if (v != null && (v.isField() ? Modifier.isFinal(v.getModifiers()) : true) && !all.contains(v) && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal())) return r.text(on) + "::" + name;
    return on instanceof QualifiedName q && Code.variable(q) instanceof IVariableBinding f && Modifier.isStatic(f.getModifiers()) && Modifier.isFinal(f.getModifiers()) ? r.text(on) + "::" + name : null;
  }
  private static boolean isArgument(List<?> arguments, ASTNode n) { return arguments.contains(Code.outmost(n)); }
  private static ITypeBinding typeAround(ASTNode n) { for (ASTNode up = n.getParent(); up != null; up = up.getParent()) { if (up instanceof AbstractTypeDeclaration t) return t.resolveBinding(); if (up instanceof AnonymousClassDeclaration a) return a.resolveBinding(); } return null; }
  /** Integer::toString could mean toString() and toString(int). */
  private static boolean hasTwin(ITypeBinding in, String name, int parameters, boolean isStatic) {
    for (ITypeBinding t = in.getErasure(); t != null; t = t.getSuperclass()) for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals(name) && Modifier.isStatic(m.getModifiers()) != isStatic && m.getParameterTypes().length == (isStatic ? parameters - 1 : parameters)) return true;
    return false;
  }
  /** (a, b) -> a.name().compareTo(b.name()) */
  private void comparator(LambdaExpression n, Expression body) {
    List<IVariableBinding> all = parameters(n); if (all.size() != 2 || all.contains(null) || !Code.is(n.resolveTypeBinding(), "java.util.Comparator") || !(body instanceof MethodInvocation call)) return; Expression left, right; String made = "comparing";
    if (Code.calls(call, "java.lang.Comparable", "compareTo") && call.getExpression() != null) { left = Code.bare(call.getExpression()); right = Code.bare(Code.argument(call, 0)); }
    else if (call.getName().getIdentifier().equals("compare") && call.arguments().size() == 2 && call.resolveMethodBinding() != null && Code.isBox(call.resolveMethodBinding().getDeclaringClass())) { left = Code.bare(Code.argument(call, 0)); right = Code.bare(Code.argument(call, 1)); made = switch (Code.name(call.resolveMethodBinding().getDeclaringClass())) { case "java.lang.Integer" -> "comparingInt"; case "java.lang.Long" -> "comparingLong"; case "java.lang.Double" -> "comparingDouble"; default -> null; }; }
    else return;
    if (made == null || !(left instanceof MethodInvocation a) || !(right instanceof MethodInvocation b) || !a.arguments().isEmpty() || !b.arguments().isEmpty() || !a.getName().getIdentifier().equals(b.getName().getIdentifier()) || !(Code.bare(a.getExpression()) instanceof SimpleName x) || !(Code.bare(b.getExpression()) instanceof SimpleName y) || !all.get(0).isEqualTo(x.resolveBinding()) || !all.get(1).isEqualTo(y.resolveBinding())) return;
    String text = "~java.util.Comparator." + made + "(" + all.get(0).getType().getErasure().getName() + "::" + a.getName() + ")"; r.add("ComparatorCombinators", n, "The lambda can be replaced with 'Comparator." + made + "()'").fix("Replace with 'Comparator." + made + "()'", n, text);
  }

  @Override public boolean visit(AnonymousClassDeclaration n) {
    if (r.level < 8 || !(n.getParent() instanceof ClassInstanceCreation made) || n.bodyDeclarations().size() != 1 || !(n.bodyDeclarations().get(0) instanceof MethodDeclaration m) || m.getBody() == null || !made.arguments().isEmpty() && !Code.is(made.resolveTypeBinding(), "java.lang.Thread")) return true;
    ITypeBinding own = n.resolveBinding(); if (own == null || m.resolveBinding() == null) return true;
    for (Object item : m.modifiers()) if (item instanceof Annotation a && !a.getTypeName().getFullyQualifiedName().endsWith("Override")) return true;
    ITypeBinding up = own.getInterfaces().length == 1 ? own.getInterfaces()[0] : null; IMethodBinding single = Code.single(up);
    boolean thread = Code.is(own.getSuperclass(), "java.lang.Thread") && m.getName().getIdentifier().equals("run") && m.parameters().isEmpty() && made.arguments().isEmpty(), local = Code.is(own.getSuperclass(), "java.lang.ThreadLocal") && m.getName().getIdentifier().equals("initialValue");
    if (!(thread || local) && (single == null || !single.getName().equals(m.getName().getIdentifier()) || single.getTypeParameters().length > 0)) return true;
    // "this" means the anonymous class there, the surrounding object in a lambda; a name may already be taken outside.
    boolean[] tied = { false }; Set<String> inside = new java.util.HashSet<>(); for (Object p : m.parameters()) inside.add(((VariableDeclaration) p).getName().getIdentifier());
    m.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(ThisExpression t) { if (t.getQualifier() == null) tied[0] = true; return true; }
      @Override public boolean visit(SuperMethodInvocation t) { tied[0] = true; return true; }
      @Override public boolean visit(AnonymousClassDeclaration t) { return true; }
      @Override public boolean visit(MethodInvocation t) { if (t.getExpression() == null && t.resolveMethodBinding() != null && !Modifier.isStatic(t.resolveMethodBinding().getModifiers()) && own.isSubTypeCompatible(t.resolveMethodBinding().getDeclaringClass()) && !(typeAround(made) != null && typeAround(made).isSubTypeCompatible(t.resolveMethodBinding().getDeclaringClass()) && !t.resolveMethodBinding().getDeclaringClass().isEqualTo(up))) tied[0] = true; return true; }
      @Override public boolean visit(VariableDeclarationFragment t) { inside.add(t.getName().getIdentifier()); return true; }
      @Override public boolean visit(SingleVariableDeclaration t) { inside.add(t.getName().getIdentifier()); return true; }
    });
    ASTNode outside = Code.body(made); if (outside != null && !tied[0] && !(outside instanceof FieldDeclaration)) outside.accept(new ASTVisitor() {
      @Override public boolean visit(AnonymousClassDeclaration t) { return t != n; }
      @Override public boolean visit(VariableDeclarationFragment t) { if (inside.contains(t.getName().getIdentifier()) && t.getStartPosition() < made.getStartPosition()) tied[0] = true; return true; }
      @Override public boolean visit(SingleVariableDeclaration t) { if (inside.contains(t.getName().getIdentifier()) && t.getStartPosition() < made.getStartPosition()) tied[0] = true; return true; }
    });
    // A final field without a value yet can't be read in a lambda.
    if (tied[0]) return true;
    StringBuilder names = new StringBuilder(); for (Object p : m.parameters()) names.append(names.isEmpty() ? "" : ", ").append(((VariableDeclaration) p).getName()); int count = m.parameters().size();
    Statement only = Code.only(m.getBody()); Expression value = hasComment(m.getBody()) ? null : only instanceof ReturnStatement s ? s.getExpression() : Code.expression(only); String lambda = (count == 1 ? names.toString() : "(" + names + ")") + " -> " + (value == null ? r.moved(m.getBody(), made) : r.text(value));
    if (thread) { r.add("AnonymousHasLambdaAlternative", made.getStartPosition(), n.getStartPosition(), "The anonymous 'Thread' can be replaced with 'new Thread(() -> {…})'").fix("Replace with 'new Thread(() -> {…})'", made, "new Thread(" + lambda + ")"); return true; }
    if (local) { r.add("AnonymousHasLambdaAlternative", made.getStartPosition(), n.getStartPosition(), "The anonymous 'ThreadLocal' can be replaced with 'ThreadLocal.withInitial()'").fix("Replace with 'ThreadLocal.withInitial()'", made, "ThreadLocal.withInitial(" + lambda + ")"); return true; }
    ASTNode place = Code.above(made); if (place instanceof MethodInvocation call && isArgument(call.arguments(), made) && Code.isOverloaded(call.resolveMethodBinding()) || place instanceof ClassInstanceCreation c && isArgument(c.arguments(), made) && Code.isOverloaded(c.resolveConstructorBinding())) lambda = "(" + r.text(made.getType()) + ") " + lambda;
    if (lambda.startsWith("(") && r.text(made.getType()).endsWith("<>")) return true; if (place instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() || place instanceof MethodInvocation call && Code.bare(call.getExpression()) == made) return true;
    List<IVariableBinding> all = new ArrayList<>(); for (Object p : m.parameters()) all.add(((VariableDeclaration) p).resolveBinding());
    boolean short_ = value instanceof MethodInvocation call && call.resolveMethodBinding() != null && Modifier.isStatic(call.resolveMethodBinding().getModifiers()) && !call.resolveMethodBinding().isVarargs() && isList(call.arguments(), all, 0);
    if (short_ && r.on("Anonymous2MethodRef")) { MethodInvocation call = (MethodInvocation) value; String text = (call.getExpression() == null ? call.resolveMethodBinding().getDeclaringClass().getErasure().getName() : r.text(call.getExpression())) + "::" + call.getName(); r.add("Anonymous2MethodRef", made.getStartPosition(), n.getStartPosition(), "The anonymous '" + own.getInterfaces()[0].getErasure().getName() + "' can be replaced with a method reference").fix("Replace with method reference", made, text); }
    else r.add("Convert2Lambda", made.getStartPosition(), n.getStartPosition(), "The anonymous '" + r.text(made.getType()) + "' can be replaced with a lambda").fix("Replace with lambda", made, lambda);
    return true;
  }
}
