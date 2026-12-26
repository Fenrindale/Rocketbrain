import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Format strings, and calls on texts that do nothing or that a shorter call replaces. */
final class ExpressionStrings extends ASTVisitor {
  private static final String FORMAT = "MalformedFormatString", CALL = "RedundantStringFormatCall", TEXT = "StringOperationCanBeSimplified";
  private final Report r; private final ExpressionText texts; private final ExpressionPurity purity;
  ExpressionStrings(Report report, ExpressionText texts, ExpressionPurity purity) { r = report; this.texts = texts; this.purity = purity; }

  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; m = m.getMethodDeclaration(); String in = Code.name(m.getDeclaringClass()), name = n.getName().getIdentifier();
    if (r.on(FORMAT)) format(n, m, in, name); if (r.on(CALL)) called(n, m, in, name); if (r.on(TEXT)) { if (n.getExpression() != null) text(n, m, in, name); appended(n, m, name); if (in.equals("java.lang.String") && name.equals("valueOf") && n.arguments().size() == 1) unwrapped((Expression) n.arguments().get(0)); } return true;
  }
  private void unwrapped(Expression given) {
    if (!(oneCharacter(given) instanceof Expression one)) return; ArrayCreation made = (ArrayCreation) Code.bare(given); texts.put(r.add(TEXT, made.getStartPosition(), made.getInitializer().getStartPosition(), "'String.valueOf()' takes the character without an array"), "Unwrap '" + r.text(one) + "'", made, r.text(one));
  }

  // ---- what a format string asks for
  private static final Pattern ITEM = Pattern.compile("%(\\d{1,9}\\$)?([-#+ 0,(<]*)?(\\d+)?(\\.\\d+)?([tT])?([a-zA-Z%])");
  private static final String DATES = "HIklMSLNpzZsQBbhAaCYyjmdeRTrDFc";
  private void format(MethodInvocation n, IMethodBinding m, String in, String name) {
    boolean known = in.equals("java.lang.String") && (name.equals("format") || name.equals("formatted")) || (Set.of("java.io.PrintStream", "java.io.PrintWriter", "java.io.Console", "java.util.Formatter").contains(in) || listed("MalformedFormatString.classNames").contains(in)) && (name.equals("format") || name.equals("printf") || listed("MalformedFormatString.methodNames").contains(name)); if (!known || !m.isVarargs()) return;
    List<Expression> all = new ArrayList<>(); for (Object item : n.arguments()) all.add((Expression) item); Expression text = name.equals("formatted") ? n.getExpression() : null; if (text == null) { if (!all.isEmpty() && Code.is(m.getParameterTypes()[0], "java.util.Locale")) all.remove(0); if (all.isEmpty()) return; text = all.remove(0); }
    String format = Code.string(text); boolean open = format == null; if (open) format = beginning(text); if (format == null) return; List<String> items = new ArrayList<>(); List<Integer> wanted = new ArrayList<>(); String wrong = read(format, open, items, wanted); if (wrong != null) { r.add(FORMAT, text, wrong); return; }
    if (all.size() == 1 && Code.type(all.get(0)) instanceof ITypeBinding only && only.isArray()) {
      if (!(Code.bare(all.get(0)) instanceof ArrayCreation made) || made.getInitializer() == null) return; all = new ArrayList<>(); for (Object item : made.getInitializer().expressions()) all.add((Expression) item);
    }
    int most = wanted.stream().mapToInt(Integer::intValue).max().orElse(0);
    if (open ? all.size() < most : all.size() != most) { r.add(FORMAT, n.getName(), "The format string takes " + (open ? "at least " : "") + most + (most == 1 ? " argument" : " arguments") + ", but " + all.size() + (all.size() == 1 ? " is" : " are") + " given"); return; }
    for (int i = 0; i < items.size(); i++) { Expression given = all.get(wanted.get(i) - 1); if (items.get(i) != null && !fits(items.get(i), Code.type(given))) r.add(FORMAT, given, "'" + items.get(i) + "' can't show " + (Code.type(given).isNullType() ? "null" : "a value of the type '" + Code.type(given).getName() + "'")); }
  }
  /** What is known of "%s: " + name. */
  private static String beginning(Expression text) {
    if (!(text instanceof InfixExpression i) || i.getOperator() != InfixExpression.Operator.PLUS) return null; StringBuilder known = new StringBuilder(); List<Expression> all = Common.operands(i);
    for (Expression item : all) { String part = Code.bare(item) instanceof CharacterLiteral ? null : ExpressionText.value(item); if (part == null) break; known.append(part); } return known.isEmpty() ? null : known.toString();
  }
  private List<String> listed(String option) { return List.of(r.value(option, "").split("[,\\[\\]\\s]+")); }
  // The beginning of an item that the unknown rest of the text can still complete.
  private static final Pattern BEGUN = Pattern.compile("%(\\d+\\$)?[-#+ 0,(<]*(\\d+)?(\\.\\d+)?[tT]?");
  /** Reads the items of a format string and the number of the argument each of them takes. Gives what is wrong with one. open: something unknown follows, so the last item can turn out as another one and stays null. */
  private static String read(String format, boolean open, List<String> items, List<Integer> wanted) {
    Matcher m = ITEM.matcher(format); int at = 0, next = 0, last = 0;
    while (true) {
      int from = format.indexOf('%', at); if (from < 0 || open && BEGUN.matcher(format.substring(from)).matches()) return null; if (!m.find(at) || m.start() != from) return "The '%' at position " + (from + 1) + " doesn't begin a valid item of a format string";
      String item = m.group(), flags = m.group(2) == null ? "" : m.group(2), kind = m.group(6), told = "'" + item + "': "; boolean date = m.group(5) != null; at = m.end(); boolean before = flags.contains("<"); flags = flags.replace("<", "");
      boolean free = open && at == format.length() && !kind.equals("n") && !kind.equals("%");
      if (!free && (date ? !DATES.contains(kind) : !"bBhHsScCdoxXeEfgGaAn%".contains(kind))) return told + "there is no such conversion"; for (int i = 0; i < flags.length(); i++) if (flags.indexOf(flags.charAt(i)) != i) return told + "the flag '" + flags.charAt(i) + "' stands twice";
      String may = date ? "-" : switch (kind) { case "d" -> "-+ 0,("; case "o", "x", "X" -> "-#0("; case "e", "E" -> "-#+ 0("; case "f" -> "-#+ 0,("; case "g", "G" -> "-+ 0,("; case "a", "A" -> "-#+ 0"; case "s", "S" -> "-#"; case "n" -> ""; default -> "-"; };
      for (char flag : flags.toCharArray()) if (!free && may.indexOf(flag) < 0) return told + "this conversion doesn't know the flag '" + flag + "'";
      if (kind.equals("n") && m.group(3) != null) return told + "a line break has no width"; if (!free && m.group(4) != null && (date || "cCdoxXn%".contains(kind))) return told + "this conversion takes no precision";
      if (flags.contains("-") && flags.contains("0") || flags.contains("+") && flags.contains(" ")) return told + "two of its flags exclude each other"; if ((flags.contains("-") || flags.contains("0")) && m.group(3) == null && !kind.equals("%")) return told + "this flag needs a width";
      if (kind.equals("n") || kind.equals("%")) continue; int number = 0; if (before) { if (last == 0) return told + "no item stands before it"; number = last; } else if (m.group(1) != null) { number = Integer.parseInt(m.group(1).substring(0, m.group(1).length() - 1)); if (number == 0) return told + "arguments are counted from 1"; } else number = ++next;
      last = number; items.add(free ? null : item); wanted.add(number);
    }
  }
  private static boolean fits(String item, ITypeBinding t) {
    if (t == null) return true; char kind = item.charAt(item.length() - 1); if (t.isNullType()) return "bBhHsS".indexOf(kind) >= 0 && !item.contains("#"); String name = t.isPrimitive() ? "java.lang." + Code.boxed(t) : t.isTypeVariable() || t.isIntersectionType() ? "" : Code.name(t); boolean whole = Set.of("java.lang.Integer", "java.lang.Short", "java.lang.Byte").contains(name);
    if (item.matches(".*[tT].")) return name.equals("java.lang.Long") || Code.isA(t, "java.util.Date") || Code.isA(t, "java.util.Calendar") || Code.isA(t, "java.time.temporal.TemporalAccessor");
    return switch (kind) { case 'd', 'o', 'x', 'X' -> whole || name.equals("java.lang.Long") || name.equals("java.math.BigInteger"); case 'c', 'C' -> whole || name.equals("java.lang.Character"); case 'e', 'E', 'f', 'g', 'G', 'a', 'A' -> name.equals("java.lang.Double") || name.equals("java.lang.Float") || name.equals("java.math.BigDecimal");
      case 's', 'S' -> !item.contains("#") || Code.isA(t, "java.util.Formattable"); default -> true; };
  }

  // ---- calls that format nothing
  private void called(MethodInvocation n, IMethodBinding m, String in, String name) {
    boolean own = in.equals("java.lang.String") && (name.equals("format") || name.equals("formatted")), print = in.equals("java.io.PrintStream") && name.equals("printf"); if (!own && !print) return;
    boolean at = !name.equals("formatted") && Code.is(m.getParameterTypes()[0], "java.util.Locale"); List<?> given = n.arguments(); int first = at ? 1 : 0, count = given.size() - (name.equals("formatted") ? 0 : first + 1); if (count < 0) return; Expression text = name.equals("formatted") ? n.getExpression() : (Expression) given.get(first);
    if (count == 0 && !(print && at) && isWritten(text)) {
      Report.Problem problem = r.add(CALL, n.getName(), "'" + ExpressionText.said(Code.string(text) instanceof String value ? value.strip() : r.text(text)) + "' has nothing to fill in, so '" + name + "()' gives it back as it is"); Expression bare = name.equals("formatted") ? text : Code.bare(text); String plain = r.text(bare).replace("%%", "%");
      if (print) { if (!ExpressionText.isUsed(n)) texts.put(problem, "Replace 'printf()' with 'print()'", n.getName(), n.getName().getStartPosition(), Code.end(text), "print(" + plain); } else if (ExpressionText.isUsed(n)) texts.put(problem, "Remove redundant call to 'String." + name + "()'", n, new ExpressionText.Part(plain, ExpressionText.rank(bare)).in(ExpressionText.room(n))); return;
    }
    // print(String.format(…)) is printf(…).
    if (!own || !(n.getParent() instanceof MethodInvocation out) || out.arguments().size() != 1 || out.getExpression() == null || !Code.is(Code.type(out.getExpression()), "java.io.PrintStream") || !out.getName().getIdentifier().matches("print(?:ln)?")) return; boolean line = out.getName().getIdentifier().equals("println");
    Expression last = Code.bare(text); while (last instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS) last = Code.bare(Common.operands(i).getLast()); int end = Code.end(last) - (last instanceof TextBlock ? 3 : 1);
    Report.Problem problem = r.add(CALL, n.getName(), "'printf()' formats and prints at once"); String format = !line ? r.text(text) : last instanceof StringLiteral || last instanceof TextBlock ? r.text(text.getStartPosition(), end) + "%n" + r.text(end, Code.end(text)) : text instanceof ParenthesizedExpression p ? "(" + r.text(p.getExpression() instanceof InfixExpression sum ? sum : p) + " + \"%n\")" : (text instanceof InfixExpression ? r.text(text) : "(" + r.text(text) + ")") + " + \"%n\"";
    int behind = given.isEmpty() ? 0 : Code.end((ASTNode) given.get(given.size() - 1)); String rest = count == 0 ? "" : name.equals("formatted") ? ", " + r.text(((ASTNode) given.get(0)).getStartPosition(), behind) : r.text(Code.end(text), behind);
    texts.put(problem, "Remove redundant call to 'String." + name + "()'", out, out.getName().getStartPosition(), Code.end(out), "printf(" + (at ? r.text(((ASTNode) given.get(0)).getStartPosition(), text.getStartPosition()) : "") + format + rest + ")");
  }
  /** A literal without "%n", something counted or compared, a sum of them, or what a method or constructor of String makes of them. */
  private boolean isWritten(Expression e) {
    e = Code.bare(e); if (e instanceof InfixExpression i) return i.getOperator() != InfixExpression.Operator.PLUS || Common.operands(i).stream().allMatch(this::isWritten);
    IMethodBinding m = e instanceof MethodInvocation c ? c.resolveMethodBinding() : e instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null ? c.resolveConstructorBinding() : null; if (m != null) return Code.is(m.getDeclaringClass(), "java.lang.String") && ExpressionTargets.arguments(e).stream().allMatch(item -> isWritten((Expression) item));
    return e instanceof NumberLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral || (e instanceof StringLiteral || e instanceof TextBlock) && !r.text(e).contains("%n");
  }

  // ---- calls that change nothing
  private Report.Problem needless(MethodInvocation n) { return r.add(TEXT, n.getName(), "'" + n.getName().getIdentifier() + "()' gives back the same text"); }
  /** The receiver takes the place of the call. A statement that does nothing then goes away. */
  private void drop(Report.Problem problem, MethodInvocation n, String behind) {
    String name = "Remove redundant '" + n.getName().getIdentifier() + "()' call"; Expression on = n.getExpression(); if (ExpressionText.isUsed(n)) texts.put(problem, name, n, r.text(on) + behind); else if (!purity.hasEffect(on)) texts.remove(problem, name, n); else if (Code.bare(on) instanceof MethodInvocation) texts.put(problem, name, n, r.text(on));
  }
  private void cut(Report.Problem problem, List<?> given, int at) { Expression item = (Expression) given.get(at); if (at == 0) texts.put(problem, "Remove element", item, ""); else problem.fix("Remove element", Code.end((ASTNode) given.get(at - 1)), Code.end(item), ""); }
  /** What stands behind the last character is empty. */
  private void nothing(MethodInvocation n) { Report.Problem problem = r.add(TEXT, n.getName(), "Nothing stands behind the end of a text"); if (ExpressionText.isUsed(n)) texts.put(problem, "Replace with empty string", n, "\"\""); }
  private static boolean isLength(Expression e, Expression of) { return Code.bare(e) instanceof MethodInvocation m && m.arguments().isEmpty() && m.getName().getIdentifier().equals("length") && m.getExpression() != null && ExpressionText.same(m.getExpression(), of); }

  private void text(MethodInvocation n, IMethodBinding m, String in, String name) {
    Expression on = n.getExpression(); List<?> given = n.arguments(); int count = given.size(); Expression first = count > 0 ? (Expression) given.get(0) : null, second = count > 1 ? (Expression) given.get(1) : null; boolean text = Code.isString(on), builder = Code.is(Code.type(on), "java.lang.StringBuilder", "java.lang.StringBuffer");
    if (!text && !builder) return;
    switch (name) {
      case "toString" -> { if (text && count == 0) drop(needless(n), n, ""); }
      case "intern" -> { if (text && count == 0 && on.resolveConstantExpressionValue() != null) drop(r.add(TEXT, n.getName(), "A constant text is there only once anyway"), n, ""); }
      case "substring" -> {
        if (Code.bare(on) instanceof MethodInvocation s && s.getName().getIdentifier().equals("toString") && s.arguments().isEmpty() && Code.is(Code.type(s.getExpression()), "java.lang.StringBuilder", "java.lang.StringBuffer")) texts.put(r.add(TEXT, s.getName(), "The builder gives a part of its text itself"), "Remove redundant 'toString()' call", s, r.text(s.getExpression()));
        if (count == 1 && Code.isWholeValue(first, 0)) drop(needless(n), n, text ? "" : ".toString()"); if (count == 1 && text && isLength(first, on)) nothing(n); if (count == 2 && text && isLength(second, on)) { if (Code.isWholeValue(first, 0)) drop(needless(n), n, ""); else cut(r.add(TEXT, second, "Without it 'substring()' goes to the end, too"), given, 1); } if (count == 2) single(n, on, first, second, text); }
      case "startsWith", "indexOf" -> { if (count == 2 && text && Code.isWholeValue(second, 0)) cut(r.add(TEXT, second, "'" + name + "()' begins at the start anyway"), given, 1); }
      case "lastIndexOf" -> { if (count == 2 && text && (isLength(second, on) || Code.bare(second) instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.MINUS && !i.hasExtendedOperands() && isLength(i.getLeftOperand(), on) && Code.isWholeValue(i.getRightOperand(), 1))) cut(r.add(TEXT, second, "'lastIndexOf()' begins at the end anyway"), given, 1); }
      case "toCharArray" -> { if (text && Code.above(n) instanceof FieldAccess f && f.getName().getIdentifier().equals("length")) texts.put(r.add(TEXT, n.getName(), "'length()' counts the characters without a copy of them"), "Remove unnecessary 'toCharArray()' call", f, texts.before(on) + ".length()"); }
      case "isEmpty" -> { if (text && count == 0 && Code.bare(on) instanceof MethodInvocation s && s.getExpression() != null && Code.isString(s.getExpression()) && s.getName().getIdentifier().matches("to(?:Low|Upp)erCase")) drop(r.add(TEXT, s.getName(), "An empty text has no letters to change"), s, ""); if (text && count == 0 && r.level >= 11 && Code.bare(on) instanceof MethodInvocation s && s.getExpression() != null && Code.isString(s.getExpression()) && s.arguments().isEmpty() && s.getName().getIdentifier().startsWith("strip") && !s.getName().getIdentifier().equals("stripIndent")) texts.put(r.add(TEXT, s.getName(), "'isBlank()' asks the same without a new text"), "Use 'isBlank()' and remove redundant 'strip()' call", n, texts.before(s.getExpression()) + ".isBlank()"); }
      case "equals", "equalsIgnoreCase" -> { if (text && count == 1 && Code.isString(first)) equal(n, name, on, first); }
      default -> { }
    }
  }
  private void equal(MethodInvocation n, String name, Expression on, Expression first) {
    MethodInvocation left = folded(on), right = folded(first); String constant = Code.string(left == null ? on : first), how = left != null ? left.getName().getIdentifier() : right == null ? "" : right.getName().getIdentifier(); boolean both = left != null && right != null && how.equals(right.getName().getIdentifier());
    if (both || name.equals("equals") && (left == null) != (right == null) && constant != null && constant.equals(how.equals("toLowerCase") ? constant.toLowerCase(Locale.ROOT) : constant.toUpperCase(Locale.ROOT))) {
      MethodInvocation place = left != null ? left : right; String fix = "Use 'equalsIgnoreCase()' and remove redundant '" + how + "()' call"; Report.Problem problem = r.add(TEXT, place.getName(), "'equalsIgnoreCase()' compares without a changed copy of the text");
      if (left != null) texts.put(problem, fix, left, r.text(left.getExpression())); if (!name.equals("equalsIgnoreCase")) problem.fix(fix, n.getName(), "equalsIgnoreCase"); if (right != null) texts.put(problem, fix, right, r.text(right.getExpression())); return;
    }
    if (!name.equals("equals")) return;
    if (Code.bare(first) instanceof MethodInvocation s && s.getName().getIdentifier().equals("toString") && s.arguments().isEmpty() && Code.is(Code.type(s.getExpression()), "java.lang.StringBuilder", "java.lang.StringBuffer")) { String fix = "Use 'contentEquals()' and remove redundant 'toString()' call"; texts.put(r.add(TEXT, s.getName(), "'contentEquals()' compares without a copy of the text").fix(fix, n.getName(), "contentEquals"), fix, first, r.text(s.getExpression())); return; }
    if (!(Code.bare(on) instanceof MethodInvocation cut) || !cut.getName().getIdentifier().equals("substring") || cut.getExpression() == null || !Code.isString(cut.getExpression())) return;
    Expression from = (Expression) cut.arguments().get(0), to = cut.arguments().size() > 1 ? (Expression) cut.arguments().get(1) : null, of = cut.getExpression(); String value = Code.string(first); Integer long1 = value == null ? null : value.length();
    if (long1 != null && long1 == 1 && !(Code.bare(first) instanceof InfixExpression) && Code.variable(first) == null && to != null && Integer.valueOf(1).equals(between(from, to))) {
      PrefixExpression not = Code.above(n) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? p : null; Expression whole = not == null ? n : not; String now = texts.before(of) + ".charAt(" + r.text(from) + ") " + (not == null ? "==" : "!=") + " " + character(first, value.charAt(0));
      texts.put(r.add(TEXT, cut.getName(), "'charAt()' gives the only character without a new text"), "Replace '" + r.text(whole) + "' with '" + now + "'", whole, new ExpressionText.Part(now, ExpressionText.EQUAL).in(ExpressionText.room(whole))); return;
    }
    if ((to == null || isLength(to, of)) && Code.bare(from) instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.MINUS && !i.hasExtendedOperands() && isLength(i.getLeftOperand(), of) && (!isOwn(of) || to != null) && (long1 != null ? Code.isWholeValue(i.getRightOperand(), long1) : isLength(i.getRightOperand(), first) && !isOwn(first))) { report(n, cut, "endsWith", texts.before(of) + ".endsWith(" + r.text(first) + ")"); return; }
    if (to != null && (long1 != null && long1.equals(between(from, to)) || isLengthBehind(from, to, first) && !isOwn(first))) report(n, cut, "startsWith", texts.before(of) + ".startsWith(" + r.text(first) + (Code.isWholeValue(from, 0) ? "" : ", " + r.text(from)) + ")");
  }
  /** Whether it asks the object itself, whose fields another thread could write between the two times. */
  private static boolean isOwn(Expression e) {
    boolean[] own = { false }; e.accept(new ASTVisitor() {
      @Override public boolean visit(ThisExpression n) { own[0] = true; return false; }
      @Override public boolean visit(SimpleName n) { if (!(n.getParent() instanceof QualifiedName q && q.getName() == n) && !(n.getParent() instanceof FieldAccess f && f.getName() == n)) own[0] |= n.resolveBinding() instanceof IVariableBinding v ? v.isField() && !Modifier.isStatic(v.getModifiers()) : n.resolveBinding() instanceof IMethodBinding m && n.getParent() instanceof MethodInvocation call && call.getExpression() == null && !Modifier.isStatic(m.getModifiers()); return false; }
    }); return own[0];
  }
  private void report(MethodInvocation n, MethodInvocation cut, String better, String now) { texts.put(r.add(TEXT, cut.getName(), "'" + better + "()' compares without a new text"), "Use '" + better + "()' and remove redundant 'substring()' call", n, now); }
  private static MethodInvocation folded(Expression e) { return Code.bare(e) instanceof MethodInvocation m && m.arguments().isEmpty() && m.getExpression() != null && Code.isString(m.getExpression()) && (m.getName().getIdentifier().equals("toLowerCase") || m.getName().getIdentifier().equals("toUpperCase")) ? m : null; }
  /** The character as the text writes it: "\0" gives '\0'. */
  private static String character(Expression text, char c) { String own = Code.bare(text) instanceof StringLiteral s ? s.getEscapedValue() : ""; return own.startsWith("\"\\") && c != '"' ? "'" + own.substring(1, own.length() - 1) + "'" : character(c); }
  static String character(char c) { return "'" + switch (c) { case '\'' -> "\\'"; case '\\' -> "\\\\"; case '\n' -> "\\n"; case '\t' -> "\\t"; case '\r' -> "\\r"; case '\f' -> "\\f"; case '\b' -> "\\b"; default -> c < ' ' || c == 0x7f || Character.isSurrogate(c) ? String.format("\\u%04x", (int) c) : String.valueOf(c); } + "'"; }

  /** The only item of new char[] {'a'}. */
  private static Expression oneCharacter(Expression e) { return Code.bare(e) instanceof ArrayCreation a && a.getInitializer() != null && a.getInitializer().expressions().size() == 1 && Code.type(a).getDimensions() == 1 && Code.isPrimitive(Code.type(a).getComponentType(), "char") && a.getInitializer().expressions().get(0) instanceof Expression one && (Code.isPrimitive(Code.type(one), "char") || Code.is(Code.type(one), "java.lang.Character")) ? one : null; }

  /** How much more the second number is, when that is known: n + 1 and n + 4 are 3 apart. */
  private static Integer between(Expression from, Expression to) {
    List<Expression> a = new ArrayList<>(), b = new ArrayList<>(); long less = parts(from, a), more = parts(to, b); if (a.size() != b.size()) return null; for (int i = 0; i < a.size(); i++) if (!ExpressionText.same(a.get(i), b.get(i))) return null; return (int) (more - less);
  }
  private static long parts(Expression e, List<Expression> rest) {
    Long value = Code.whole(e); if (value != null) return value; e = Code.bare(e); if (!(e instanceof InfixExpression i) || i.getOperator() != InfixExpression.Operator.PLUS && i.getOperator() != InfixExpression.Operator.MINUS) { rest.add(e); return 0; }
    List<Expression> all = Common.operands(i); if (i.getOperator() == InfixExpression.Operator.PLUS) { long sum = 0; for (Expression item : all) sum += parts(item, rest); return sum; }
    long sum = parts(all.get(0), rest); for (Expression item : all.subList(1, all.size())) { Long less = Code.whole(item); if (less == null) { rest.clear(); rest.add(e); return 0; } sum -= less; } return sum;
  }
  /** substring(n, n + t.length()) */
  private static boolean isLengthBehind(Expression from, Expression to, Expression text) { if (Code.isWholeValue(from, 0)) return isLength(to, text); if (!(Code.bare(to) instanceof InfixExpression i) || i.getOperator() != InfixExpression.Operator.PLUS || i.hasExtendedOperands()) return false; return isLength(i.getRightOperand(), text) && ExpressionText.same(i.getLeftOperand(), from) || isLength(i.getLeftOperand(), text) && ExpressionText.same(i.getRightOperand(), from); }

  /** One character of a text that something else takes in: a character does the same. */
  private void single(MethodInvocation n, Expression on, Expression first, Expression second, boolean text) {
    boolean one = Integer.valueOf(1).equals(between(first, second)); ASTNode at = Code.outmost(n), up = at.getParent();
    if (up instanceof MethodInvocation c && c.arguments().contains(at) && c.resolveMethodBinding() != null) {
      String in = Code.name(c.resolveMethodBinding().getDeclaringClass()), name = c.getName().getIdentifier(); boolean builder = in.equals("java.lang.StringBuilder") || in.equals("java.lang.StringBuffer") || in.equals("java.lang.AbstractStringBuilder"), append = builder && name.equals("append") && c.arguments().size() == 1;
      if (one && (append || builder && name.equals("insert") || in.equals("java.io.PrintStream") && name.matches("print(?:ln)?"))) character(n, on, first);
      else if (append && !(text && Code.isWholeValue(first, 0) && isLength(second, on))) taken(n, on, r.text(first) + ", " + r.text(second));
    } else if (one && up instanceof InfixExpression sum && sum.getOperator() == InfixExpression.Operator.PLUS && ExpressionSums.isTextWithout(sum, (Expression) at)) character(n, on, first);
  }
  private void character(MethodInvocation n, Expression on, Expression first) { String now = texts.before(on) + ".charAt(" + r.text(first) + ")"; texts.put(r.add(TEXT, n.getName(), "'charAt()' gives the only character without a new text"), "Replace '" + r.text(n) + "' with '" + now + "'", n, now); }
  private void taken(MethodInvocation n, Expression on, String range) { texts.put(r.add(TEXT, n.getName(), "'append()' can take a part of a text without a copy of it"), "Remove redundant 'substring()' call", Code.outmost(n), r.text(on) + ", " + range); }

  private void appended(MethodInvocation n, IMethodBinding m, String name) {
    if (n.arguments().size() != 1 || n.getExpression() == null) return; Expression only = (Expression) n.arguments().get(0); ITypeBinding on = Code.type(n.getExpression()); boolean empty = Code.bare(only) instanceof StringLiteral s && "".equals(ExpressionText.value(s)), builder = Code.is(on, "java.lang.StringBuilder", "java.lang.StringBuffer");
    if (empty && builder && name.equals("append")) drop(r.add(TEXT, n.getName(), "An empty text adds nothing"), n, ""); if (empty && name.equals("println") && Code.is(on, "java.io.PrintStream")) cut(r.add(TEXT, only, "'println()' prints an empty line anyway"), n.arguments(), 0);
    if (builder && name.equals("append") && !r.on(TEXT + ".ignoreSingleArgSubstring") && Code.bare(only) instanceof MethodInvocation c && c.getName().getIdentifier().equals("substring") && c.arguments().size() == 1 && Code.isString(c.getExpression()) && !Code.isWholeValue((Expression) c.arguments().get(0), 0) && !purity.hasEffect(c.getExpression())) taken(c, c.getExpression(), r.text((ASTNode) c.arguments().get(0)) + ", " + texts.before(c.getExpression()) + ".length()");
  }

  @Override public boolean visit(ClassInstanceCreation n) {
    String type = Code.name(Code.type(n)); List<?> given = n.arguments(); Expression first = given.isEmpty() ? null : (Expression) given.get(0); if (!r.on(TEXT) || n.getAnonymousClassDeclaration() != null) return true;
    if ((type.equals("java.lang.StringBuilder") || type.equals("java.lang.StringBuffer")) && given.size() == 1 && Code.bare(first) instanceof StringLiteral s && "".equals(ExpressionText.value(s))) cut(r.add(TEXT, first, "A new '" + Code.type(n).getName() + "' is empty anyway"), given, 0); if (!type.equals("java.lang.String")) return true;
    if (first == null || given.size() == 1 && Code.isString(first)) { if (r.on(TEXT + ".ignoreStringConstructor")) return true; Report.Problem problem = r.add(TEXT, n.getType(), first == null ? "\"\" is the same text" : "The constructor only copies a text that never changes"); if (ExpressionText.isUsed(n)) texts.put(problem, first == null ? "Replace with empty string" : "Replace with argument", n, first == null ? "\"\"" : texts.of(first).in(ExpressionText.room(n))); return true; }
    if (given.size() == 1 && !r.on(TEXT + ".ignoreStringConstructor") && oneCharacter(first) instanceof Expression one) texts.put(r.add(TEXT, n.getType(), "'String.valueOf()' makes this text without an array"), "Replace with 'String.valueOf()'", n, "String.valueOf(" + r.text(one) + ")");
    if (Code.bare(first) instanceof MethodInvocation m && m.getName().getIdentifier().equals("toByteArray") && Code.is(Code.type(m.getExpression()), "java.io.ByteArrayOutputStream") && (given.size() == 1 || given.size() == 2 && (Code.isString((Expression) given.get(1)) || r.level >= 10))) { String now = r.text(m.getExpression()) + ".toString(" + (given.size() == 2 ? r.text((ASTNode) given.get(1)) : "") + ")"; texts.put(r.add(TEXT, n.getType(), "The stream gives its text itself, without a copy of its bytes"), "Replace with '" + now + "'", n, now); }
    return true;
  }
}
