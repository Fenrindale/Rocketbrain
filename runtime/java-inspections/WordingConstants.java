import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.eclipse.jdt.core.dom.*;

/** Expressions whose value is the same every time: the value can stand there itself. */
final class WordingConstants extends ASTVisitor {
  /** The longest expression that is looked at, and the longest that the name of the fix repeats. */
  private static final int MOST = 200, LONGEST = 39;
  /** No text is computed that is longer. */
  private static final int LIMIT = 100_000;
  /** What stands for null among the values. The constants of an enum stand there as their variables. */
  private static final Object NONE = new Object() { @Override public String toString() { return "null"; } };
  private final Report r; private final WordingFlow flow; private final WordingNull nulls; private final boolean onlyLiterals, onlyFixed;
  WordingConstants(Report report, WordingFlow flow) { r = report; onlyLiterals = r.on("ConstantExpression.skipIfContainsReferenceExpression"); onlyFixed = r.on("ConstantExpression.reportOnlyCompileTimeConstants"); this.flow = flow; nulls = new WordingNull(r, flow); }

  @Override public boolean preVisit2(ASTNode n) {
    if (n instanceof ImportDeclaration || n instanceof PackageDeclaration || n instanceof ModuleDeclaration || n instanceof Type) return false; if (!(n instanceof Expression e)) return true;
    // Assignments in the order of the text: a long row of them never makes one long way back.
    if (e instanceof Assignment) value(e); if (!isAsked(e)) return true; Object value = value(e); if (value == null) return !(e instanceof Name); if (value == NONE || e.getLength() > MOST || isPart(e) || !WordingFlow.isQuiet(e) || onlyFixed && e.resolveConstantExpressionValue() == null || onlyLiterals && isNaming(e)) return true; String text = written(value), given = shortened(e);
    r.add("ConstantExpression", n, "This is always " + (text.length() > LONGEST ? "the same" : text)).fix(given == null ? "Replace with constant value" : "Compute constant value of '" + given + "'", n, shown(value, e)); return true;
  }
  /** Literals and constants of an enum say their value already, and nothing can stand where a variable gets one. */
  private static boolean isAsked(Expression e) {
    if (e instanceof PrefixExpression p) return p.getOperator().toString().length() == 1 && !(p.getOperand() instanceof NumberLiteral && p.getOperator() == PrefixExpression.Operator.MINUS);
    if (e instanceof InfixExpression || e instanceof ConditionalExpression || e instanceof MethodInvocation) return true; if (e instanceof ThisExpression) return e.getLocationInParent() != FieldAccess.EXPRESSION_PROPERTY && e.getLocationInParent() != MethodInvocation.EXPRESSION_PROPERTY; if (!(e instanceof Name || e instanceof FieldAccess) || Code.variable(e) instanceof IVariableBinding v && v.isEnumConstant()) return false;
    StructuralPropertyDescriptor at = e.getLocationInParent(); return !(e instanceof SimpleName s && s.isDeclaration()) && at != Assignment.LEFT_HAND_SIDE_PROPERTY && at != FieldAccess.NAME_PROPERTY && !(e.getParent() instanceof PostfixExpression) && !(e.getParent() instanceof PrefixExpression p && p.getOperator().toString().equals("++") || e.getParent() instanceof PrefixExpression q && q.getOperator().toString().equals("--"));
  }
  /** Whether a constant or another variable has a part in an expression. */
  private static boolean isNaming(Expression e) { boolean[] named = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { named[0] |= n.resolveBinding() instanceof IVariableBinding; return true; } }); return named[0]; }
  /** Whether the expression around it has a value itself. What a method is called on is looked at anyway. */
  private boolean isPart(Expression e) {
    ASTNode in = e, up = e.getParent(); while (up instanceof ParenthesizedExpression) { in = up; up = up.getParent(); } if (!(up instanceof Expression around) || up instanceof Assignment || in.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY) return false;
    if (in == e && isBegin(e)) return true; while (isBegin(around)) around = (Expression) around.getParent(); Object whole = value(around); return whole != null && whole != NONE && WordingFlow.isQuiet(around);
  }
  /** Whether an expression is only the first part of a longer chain with the same operator. */
  private static boolean isBegin(Expression e) { return e instanceof InfixExpression own && e.getParent() instanceof InfixExpression x && x.getLeftOperand() == e && x.getOperator() == own.getOperator(); }

  // ---- The value

  private final Map<Expression, Optional<Object>> values = new IdentityHashMap<>();
  /** The value of an expression as Java's own type for it, NONE, or null when it isn't known. */
  private Object value(Expression e) { Optional<Object> known = values.get(e); if (known == null) values.put(e, known = Optional.ofNullable(found(e))); return known.orElse(null); }
  private Object found(Expression e) {
    if (e instanceof ParenthesizedExpression p) return value(p.getExpression()); if (e instanceof ThisExpression t) return t.getQualifier() == null ? itself(e) : null; if (e instanceof StringLiteral s) return s.getLiteralValue(); if (e instanceof TextBlock s) return s.getLiteralValue(); if (e instanceof NullLiteral) return NONE;
    if (e instanceof NumberLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral) return e.resolveConstantExpressionValue();
    if (e instanceof Name || e instanceof FieldAccess) { IVariableBinding v = Code.variable(e); if (v == null || v.isEnumConstant()) return v; Object fixed = v.getConstantValue(); return fixed != null || v.getType() == null || Code.own(e) == null ? fixed : kept(e, v); }
    if (e instanceof PrefixExpression p) { if (p.getOperator().toString().length() == 2) return after(p); boolean isRead = p.getOperand() instanceof NumberLiteral && e.resolveConstantExpressionValue() != null; return isRead ? e.resolveConstantExpressionValue() : prefixed(p.getOperator().toString(), value(p.getOperand())); }
    if (e instanceof PostfixExpression p) return value(p.getOperand()); if (e instanceof Assignment) return after(e); if (e instanceof MethodInvocation m) return called(m);
    if (e instanceof ConditionalExpression c) { Object a = value(c.getThenExpression()), b = value(c.getElseExpression()); return value(c.getExpression()) instanceof Boolean test && (a != null && b != null || !isFlag(c.getExpression())) ? converted(test ? a : b, Code.type(c)) : a != null && a.equals(b) ? converted(a, Code.type(c)) : null; }
    if (e instanceof CastExpression c) return converted(value(c.getExpression()), c.getType().resolveBinding());
    if (!(e instanceof InfixExpression x)) return null; String sign = x.getOperator().toString(); Object value = computed(x, sign); return value != null ? value : decided(x, sign);
  }
  /** In the methods of an enum constant "this" is that constant. */
  private static IVariableBinding itself(ASTNode at) { return Code.body(at) instanceof MethodDeclaration m && m.getParent() instanceof AnonymousClassDeclaration in && in.getParent() instanceof EnumConstantDeclaration c ? c.resolveVariable() : null; }
  /** Whether code runs while the constants of an enum are made: its other static fields come later. */
  private static boolean isEarly(ASTNode at) { while (at != null && !(at instanceof BodyDeclaration)) at = at.getParent(); return at != null && !(at instanceof MethodDeclaration) && at.getParent() instanceof AnonymousClassDeclaration in && in.getParent() instanceof EnumConstantDeclaration; }
  private Object computed(InfixExpression x, String sign) {
    if (sign.equals("+") && Common.operands(x).stream().anyMatch(Code::isNull)) return null;
    if ((sign.equals("==") || sign.equals("!=")) && (Code.isNull(x.getLeftOperand()) || Code.isNull(x.getRightOperand())) && nulls.isAlwaysThere(Code.isNull(x.getLeftOperand()) ? x.getRightOperand() : x.getLeftOperand())) return sign.equals("!=");
    Object left = value(x.getLeftOperand()); if (left == null || left instanceof String && !isShared(x.getLeftOperand()) && sign.endsWith("=") && !Code.isNull(x.getRightOperand())) return null;
    left = joined(left, sign, value(x.getRightOperand())); for (Object more : x.extendedOperands()) { if (left == null) return null; left = joined(left, sign, value((Expression) more)); } return left;
  }

  /** What one operand decides although the others are not known: x * 0, x || 1 == 1. A constant that only switches something on or off doesn't. */
  private Object decided(InfixExpression x, String sign) {
    ITypeBinding type = Code.type(x); List<Expression> all = new ArrayList<>(List.of(x.getLeftOperand(), x.getRightOperand())); for (Object more : x.extendedOperands()) all.add((Expression) more); if (type == null || !type.isPrimitive() || Code.isFloating(type)) return null; Expression first = all.get(0), last = all.get(all.size() - 1); Object out = null;
    if (type.getName().equals("boolean")) {
      if ("|| && | &".contains(sign)) { boolean way = sign.startsWith("|"); for (Expression one : all) if (value(one) instanceof Boolean b && b == way && !isFlag(one)) out = way; } else if (all.size() == 2 && isSame(first, last)) out = sign.equals("^") ? false : compared(0, sign);
    } else out = switch (sign) {
      case "*", "&" -> all.stream().anyMatch(one -> isNumber(one, 0)) ? 0 : null; case "|" -> all.stream().anyMatch(one -> isNumber(one, -1)) ? -1 : null; case "/", "<<", ">>", ">>>" -> isNumber(first, 0) ? 0 : null; case "%" -> all.size() == 2 && isNumber(last, 1) ? 0 : null; case "-" -> all.size() == 2 && isSame(first, last) ? 0 : null; default -> null; };
    return out == null || !all.stream().allMatch(nulls::isPlain) ? null : converted(out, type);
  }
  private boolean isNumber(Expression e, long n) { return value(e) instanceof Object v && (v instanceof Integer || v instanceof Long) && ((Number) v).longValue() == n; }
  private static boolean isSame(Expression a, Expression b) { return Code.bare(a) instanceof Name one && Code.variable(one) instanceof IVariableBinding v && !Modifier.isVolatile(v.getModifiers()) && !Code.isFloating(v.getType()) && (one.toString().equals(Code.bare(b).toString()) || Code.own(a) != null && is(b, v)); }
  /** DEBUG, !DEBUG: a field that is true or false for good. */
  private static boolean isFlag(Expression e) { e = Code.bare(e); return e instanceof PrefixExpression p ? isFlag(p.getOperand()) : Code.variable(e) instanceof IVariableBinding v && v.isField() && v.getConstantValue() != null; }

  /** Whether a text is certainly the same object as any other constant with these letters. */
  private static boolean isShared(Expression e) { return Code.bare(e) instanceof StringLiteral || Code.variable(e) instanceof IVariableBinding v && v.getConstantValue() != null; }

  // ---- The value of a variable at a place

  /** What a variable holds when it is read: nothing where the code never runs. */
  private Object kept(Expression use, IVariableBinding v) { Object value = held(use, v); return value == null || flow.told(use, null, (test, holds) -> !isFlag(test) && value(test) instanceof Boolean now && now != holds ? true : null) != null ? null : value; }
  /** The last value it got for certain, or what a condition around the place says. */
  private Object held(Expression use, IVariableBinding v) {
    ASTNode last = flow.written(use, v); Object value = last == null ? null : after(last); if (value != null) return value;
    for (ASTNode n = use, up = use.getParent(); up != null && !(up instanceof BodyDeclaration); n = up, up = up.getParent()) if (up instanceof SwitchStatement s && n != s.getExpression() || up instanceof SwitchExpression x && n != x.getExpression()) {
      Expression on = up instanceof SwitchStatement s ? s.getExpression() : ((SwitchExpression) up).getExpression(); if (is(on, v) && flow.isKept(v, on, use) && chosen(up instanceof SwitchStatement s ? s.statements() : ((SwitchExpression) up).statements(), n, v) instanceof Object found) return found;
    }
    return flow.told(use, v, (test, holds) -> said(test, holds, v));
  }
  /** The value of a variable behind the only label that leads to a statement of a switch. */
  private Object chosen(List<?> all, ASTNode at, IVariableBinding v) {
    int i = all.indexOf(at); while (i >= 0 && !(all.get(i) instanceof SwitchCase)) i--; if (i < 0 || !(all.get(i) instanceof SwitchCase c) || c.expressions().size() != 1) return null;
    return c.isSwitchLabeledRule() || i == 0 || all.get(i - 1) instanceof Statement s && !(s instanceof SwitchCase) && Code.leaves(s) ? converted(value((Expression) c.expressions().get(0)), v.getType()) : null;
  }
  /** What a condition says about a variable when it is true, or when it is false. */
  private Object said(Expression test, boolean holds, IVariableBinding v) {
    test = Code.bare(test); if (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return said(p.getOperand(), !holds, v); if (is(test, v)) return holds;
    if (test instanceof MethodInvocation m && holds && m.getExpression() != null && Code.calls(m, "java.lang.String", "equals")) { Expression of = m.getExpression(), to = (Expression) m.arguments().get(0); return (is(of, v) ? value(to) : is(to, v) ? value(of) : null) instanceof String text ? converted(text, v.getType()) : null; } if (!(test instanceof InfixExpression x)) return null;
    if (x.getOperator() == (holds ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR) || x.getOperator() == (holds ? InfixExpression.Operator.AND : InfixExpression.Operator.OR)) { for (Expression one : Common.operands(x)) if (said(one, holds, v) instanceof Object found) return found; return null; }
    boolean isEqual = x.getOperator() == (holds ? InfixExpression.Operator.EQUALS : InfixExpression.Operator.NOT_EQUALS); if (x.hasExtendedOperands() || !isEqual && x.getOperator() != InfixExpression.Operator.EQUALS && x.getOperator() != InfixExpression.Operator.NOT_EQUALS) return null;
    Object other = is(x.getLeftOperand(), v) ? value(x.getRightOperand()) : is(x.getRightOperand(), v) ? value(x.getLeftOperand()) : null; if (!isEqual) return Code.isPrimitive(v.getType(), "boolean") && other instanceof Boolean b ? !b : null; return Code.isFloating(v.getType()) && other != null && other != NONE && number(other).doubleValue() == 0 ? null : converted(other, v.getType()); // -0.0 == 0.0
  }
  private static boolean is(Expression e, IVariableBinding v) { return Code.own(e) instanceof IVariableBinding b && b.isEqualTo(v); }
  /** What a variable holds behind a place that writes it. */
  private Object after(ASTNode write) {
    if (write instanceof VariableDeclarationFragment d) return d.resolveBinding() == null ? null : converted(value(d.getInitializer()), d.resolveBinding().getType());
    if (write instanceof Assignment a) { String sign = a.getOperator().toString(); Object now = value(a.getRightHandSide()); return converted(sign.equals("=") ? now : joined(value(a.getLeftHandSide()), sign.substring(0, sign.length() - 1), now), Code.type(a.getLeftHandSide())); }
    Expression of = write instanceof PostfixExpression p ? p.getOperand() : ((PrefixExpression) write).getOperand(); String sign = write instanceof PostfixExpression p ? p.getOperator().toString() : ((PrefixExpression) write).getOperator().toString(); return converted(joined(value(of), sign.substring(1), 1), Code.type(of));
  }

  // ---- Calls

  /** The few methods whose result is computed: those that readers compute themselves. */
  private Object called(MethodInvocation m) {
    IMethodBinding own = m.resolveMethodBinding(); if (own == null || own.getDeclaringClass() == null || m.arguments().size() > 2 || m.arguments().size() != own.getParameterTypes().length) return null; String in = own.getDeclaringClass().getErasure().getQualifiedName(), name = own.getName(); boolean isStatic = Modifier.isStatic(own.getModifiers());
    if (m.arguments().isEmpty() && m.getExpression() instanceof TypeLiteral of && of.getType().resolveBinding() instanceof ITypeBinding type && !type.isPrimitive() && !type.isArray()) return switch (name) { case "getName" -> type.getErasure().getBinaryName(); case "getSimpleName" -> type.getErasure().getName(); case "getCanonicalName" -> type.isLocal() ? null : type.getErasure().getQualifiedName(); default -> null; };
    if (in.equals("java.lang.Enum") && (m.getExpression() == null ? itself(m) : value(m.getExpression())) instanceof IVariableBinding one) return switch (name) { case "name" -> one.getName(); case "ordinal" -> m.getExpression() == null || Code.bare(m.getExpression()) instanceof ThisExpression ? null : (int) java.util.Arrays.stream(one.getDeclaringClass().getDeclaredFields()).filter(other -> other.isEnumConstant() && other.getVariableId() < one.getVariableId()).count(); default -> null; };
    if (isEarly(m) || !in.equals("java.lang.String") && !in.equals("java.lang.Math") && !in.equals("java.lang.Integer") && !in.equals("java.lang.Long")) return null; Object on = isStatic || m.getExpression() == null ? null : value(m.getExpression()); if (!isStatic && !(on instanceof String)) return null;
    if (name.equals("equals") && value((Expression) m.arguments().get(0)) == NONE) return false; List<Object> given = new ArrayList<>(); for (int i = 0; i < m.arguments().size(); i++) { Object one = value((Expression) m.arguments().get(i)); ITypeBinding type = own.getParameterTypes()[i]; if (one != null && type.isPrimitive()) one = converted(one, type); if (one == null || one == NONE || one instanceof IVariableBinding) return null; given.add(one); }
    Object a = given.isEmpty() ? null : given.get(0), b = given.size() < 2 ? null : given.get(1);
    try {
      if (on instanceof String s) return switch (name + given.size()) {
        case "length0" -> s.length(); case "isEmpty0" -> s.isEmpty(); case "isBlank0" -> s.isBlank(); case "trim0" -> s.trim(); case "strip0" -> s.strip(); case "toString0" -> s; case "charAt1" -> s.charAt((Integer) a); case "substring1" -> s.substring((Integer) a); case "substring2" -> s.substring((Integer) a, (Integer) b);
        case "equals1" -> s.equals(a); case "equalsIgnoreCase1" -> s.equalsIgnoreCase((String) a); case "startsWith1" -> s.startsWith((String) a); case "endsWith1" -> s.endsWith((String) a); case "contains1" -> s.contains((String) a); case "compareTo1" -> s.compareTo((String) a); case "replace2" -> a instanceof String && b instanceof String text && (long) s.length() * text.length() < LIMIT ? s.replace((String) a, text) : null; default -> null; };
      if (in.endsWith("Integer")) return name.equals("parseInt") && b == null ? (Object) Integer.parseInt((String) a) : null; if (in.endsWith("Long")) return name.equals("parseLong") && b == null ? (Object) Long.parseLong((String) a) : null; if (in.endsWith("String")) return name.equals("valueOf") && a instanceof Integer && b == null ? String.valueOf(a) : null;
      String type = own.getReturnType().getName(); if (a instanceof String || a instanceof Boolean || a == null) return null; double x = number(a).doubleValue();
      return switch (name) {
        case "sqrt" -> Math.sqrt(x); case "sin" -> Math.sin(x); case "pow" -> Math.pow(x, number(b).doubleValue());
        case "abs" -> type.equals("int") ? (Object) Math.abs((Integer) a) : type.equals("long") ? (Object) Math.abs((Long) a) : type.equals("float") ? (Object) Math.abs((Float) a) : (Object) Math.abs(x);
        case "max", "min" -> { boolean first = Double.compare(x, number(b).doubleValue()) >= 0 == name.equals("max"); yield type.equals("long") ? (Object) (name.equals("max") ? Math.max((Long) a, (Long) b) : Math.min((Long) a, (Long) b)) : first ? a : b; }
        default -> null; };
    } catch (IndexOutOfBoundsException | NumberFormatException e) { return null; }
  }

  // ---- Computing

  /** The value as another type sees it, null when it can't be. */
  private static Object converted(Object of, ITypeBinding type) {
    if (of == null || type == null) return null; if (of == NONE || of instanceof String || of instanceof IVariableBinding) return type.isPrimitive() || of instanceof IVariableBinding v && !v.getType().isEqualTo(type) ? null : of;
    if (of instanceof Boolean || !type.isPrimitive()) return type.getName().equals("boolean") ? of : null; Number n = number(of);
    return switch (type.getName()) { case "int" -> n.intValue(); case "long" -> n.longValue(); case "double" -> n.doubleValue(); case "float" -> n.floatValue(); case "char" -> (char) n.intValue(); case "short" -> (short) n.intValue(); case "byte" -> (byte) n.intValue(); default -> null; };
  }
  private static Number number(Object of) { return of instanceof Character c ? Integer.valueOf(c) : (Number) of; }
  private static Object prefixed(String sign, Object of) {
    if (of instanceof Boolean b) return sign.equals("!") ? !b : null; if (of == null || of == NONE || of instanceof String || of instanceof IVariableBinding || sign.length() > 1) return null; Number n = number(of);
    if (n instanceof Double || n instanceof Float) return sign.equals("+") ? n : !sign.equals("-") ? null : n instanceof Double d ? (Object) (-d) : (Object) (-n.floatValue());
    long a = n.longValue(), to = sign.equals("-") ? -a : sign.equals("~") ? ~a : a; if (n instanceof Long) return sign.equals("-") && a == Long.MIN_VALUE ? null : (Object) to; return to != (int) to ? null : (Object) (int) to;
  }
  /** a sign b. null when a number leaves its type on the way: then the result isn't what the reader expects. */
  private static Object joined(Object a, String sign, Object b) {
    if (a == null || b == null) return null; if (sign.equals("+") && (a instanceof IVariableBinding || b instanceof IVariableBinding || a.toString().length() + b.toString().length() > LIMIT)) return null;
    if (a == NONE || b == NONE || a instanceof IVariableBinding || b instanceof IVariableBinding || a instanceof String || b instanceof String) return switch (sign) { case "+" -> a.toString() + b; case "==" -> a.equals(b); case "!=" -> !a.equals(b); default -> null; };
    if (a instanceof Boolean x) return !(b instanceof Boolean y) ? null : switch (sign) { case "&&", "&" -> x & y; case "||", "|" -> x | y; case "^", "!=" -> x ^ y; case "==" -> x == y; default -> null; }; if (b instanceof Boolean) return null;
    Number m = number(a), n = number(b);
    if (m instanceof Double || n instanceof Double || m instanceof Float || n instanceof Float) {
      double x = m.doubleValue(), y = n.doubleValue(); boolean isShort = !(m instanceof Double || n instanceof Double); if (sign.equals("%") && y == 0) return null; Object test = Double.isNaN(x) || Double.isNaN(y) ? null : compared(x < y ? -1 : x > y ? 1 : 0, sign); if (test != null) return test;
      double out = switch (sign) { case "+" -> x + y; case "-" -> x - y; case "*" -> x * y; case "/" -> x / y; case "%" -> x % y; default -> Double.POSITIVE_INFINITY; }; if (isShort) out = (float) out; return Double.isInfinite(out) ? null : isShort ? (Object) (float) out : (Object) out;
    }
    long x = m.longValue(), y = n.longValue(); boolean shift = sign.startsWith("<<") || sign.startsWith(">>"), isLong = m instanceof Long || !shift && n instanceof Long; Object test = compared(Long.compare(x, y), sign); if (test != null) return test;
    try {
      long out = switch (sign) {
        case "+" -> Math.addExact(x, y); case "-" -> Math.subtractExact(x, y); case "*" -> Math.multiplyExact(x, y); case "/" -> y == 0 || x == Long.MIN_VALUE && y == -1 ? Math.negateExact(Long.MIN_VALUE) : x / y; case "%" -> x % y; case "&" -> x & y; case "|" -> x | y; case "^" -> x ^ y;
        case "<<" -> { long moved = isLong ? x << y : (int) x << y, back = isLong ? moved >> y : (int) moved >> y; if (back != x) throw new ArithmeticException(); yield moved; } case ">>" -> isLong ? x >> y : (int) x >> y; case ">>>" -> isLong ? x >>> y : (int) x >>> y; default -> throw new ArithmeticException(); };
      return isLong ? (Object) out : out == (int) out ? (Object) (int) out : null;
    } catch (ArithmeticException e) { return null; }
  }
  private static Boolean compared(int how, String sign) { return switch (sign) { case "==" -> how == 0; case "!=" -> how != 0; case "<" -> how < 0; case ">" -> how > 0; case "<=" -> how <= 0; case ">=" -> how >= 0; default -> null; }; }

  // ---- Its text

  private static String written(Object v) {
    if (v instanceof IVariableBinding one) return one.getName();
    if (v instanceof String || v instanceof Character) { char quote = v instanceof String ? '"' : '\''; StringBuilder text = new StringBuilder().append(quote); String of = v.toString(); for (int i = 0; i < of.length(); i++) text.append(escaped(of.charAt(i), quote)); return text.append(quote).toString(); }
    if (v instanceof Double d && (d.isNaN() || d.isInfinite()) || v instanceof Float f && (f.isNaN() || f.isInfinite())) { double d = ((Number) v).doubleValue(); return "java.lang." + v.getClass().getSimpleName() + (Double.isNaN(d) ? ".NaN" : d > 0 ? ".POSITIVE_INFINITY" : ".NEGATIVE_INFINITY"); }
    return v + (v instanceof Long ? "L" : v instanceof Float ? "f" : "");
  }
  private static String escaped(char c, char quote) { return switch (c) { case '\n' -> "\\n"; case '\t' -> "\\t"; case '\r' -> "\\r"; case '\b' -> "\\b"; case '\f' -> "\\f"; case '\\' -> "\\\\"; default -> c == quote ? "\\" + c : Character.isISOControl(c) || !Character.isDefined(c) ? String.format("\\u%04X", (int) c) : String.valueOf(c); }; }
  private String shown(Object v, Expression at) { if (v instanceof IVariableBinding one) return r.lookup().shortest(one.getDeclaringClass(), at) + "." + one.getName(); String text = written(v); String owner = "java.lang."; if (!text.startsWith(owner)) return text; String name = v.getClass().getSimpleName(); return (owner + name).equals(r.lookup().meaning(name, at)) ? text.substring(owner.length()) : text; }
  /** The expression on one line, null when it is too long for a name. */
  private String shortened(Expression e) { String text = Code.bare(e) instanceof InfixExpression x && x.getLeftOperand() instanceof TextBlock ? "\"\"\" ..." : line(e); return text.length() > LONGEST ? null : text; }
  private String line(Expression e) {
    if (e instanceof ParenthesizedExpression p) return "(" + line(p.getExpression()) + ")"; if (e instanceof CastExpression c) return "(" + r.text(c.getType()) + ")" + line(c.getExpression()); if (e instanceof PrefixExpression p) return p.getOperator() + line(p.getOperand());
    if (e instanceof ConditionalExpression c) return line(c.getExpression()) + " ? " + line(c.getThenExpression()) + " : " + line(c.getElseExpression());
    if (e instanceof MethodInvocation m) return (m.getExpression() == null ? "" : line(m.getExpression()) + ".") + m.getName() + (m.arguments().isEmpty() ? "()" : "(...)");
    if (e instanceof StringLiteral) return r.text(e); if (!(e instanceof InfixExpression x)) return r.text(e).replaceAll("\\s+", " "); StringBuilder text = new StringBuilder(line(x.getLeftOperand())).append(' ').append(x.getOperator()).append(' ').append(line(x.getRightOperand())); for (Object more : x.extendedOperands()) text.append(' ').append(x.getOperator()).append(' ').append(line((Expression) more)); return text.toString();
  }
}
