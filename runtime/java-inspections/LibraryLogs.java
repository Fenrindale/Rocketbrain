import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Inspections about the calls of the logging libraries SLF4J and Log4j 2. */
final class LibraryLogs extends ASTVisitor {
  private static final String JOINED = "StringConcatenationArgumentToLogCall", OPEN = "LogStatementNotGuardedByLogCondition", GUARDED = "LoggingGuardedByCondition", ALIKE = "LoggingSimilarMessage", COUNT = "LoggingPlaceholderCountMatchesArgumentCount";
  private static final String SLF = "org.slf4j.Logger", LOG4J = "org.apache.logging.log4j.Logger", SLF_BUILDER = "org.slf4j.spi.LoggingEventBuilder", LOG4J_BUILDER = "org.apache.logging.log4j.LogBuilder";
  private static final List<String> LEVELS = List.of("fatal", "error", "warn", "info", "debug", "trace");
  private static final Pattern HOLE = Pattern.compile("%(?:(\\d{1,9})\\$|(<))?[-#+ 0,(]*\\d*(?:\\.\\d+)?(?:[tT][a-zA-Z]|([bBhHsScCdoxXeEfgGaA%n]))");
  private final Report r; private final Map<String, List<Said>> alike = new HashMap<>();
  LibraryLogs(Report report) { r = report; }

  /** A call that writes to a log. The level is null when only the running program knows it. */
  private record Call(MethodInvocation node, String owner, String level, Expression message, List<Expression> rest) {
    boolean isBuilder() { return owner.endsWith("Builder"); }
    boolean isLog4j() { return owner.startsWith("org.apache"); }
    String logger() { return String.valueOf(Code.bare(node.getExpression())); }
    boolean isThrown() { return !rest.isEmpty() && Code.isA(Code.type(rest.get(rest.size() - 1)), "java.lang.Throwable"); }
  }
  @SuppressWarnings("unchecked") private static Call call(ASTNode node) {
    if (!(node instanceof MethodInvocation n) || n.getExpression() == null) return null; String name = n.getName().getIdentifier(); boolean open = name.equals("log"); if (!open && !LEVELS.contains(name)) return null;
    IMethodBinding m = n.resolveMethodBinding(); String owner = m == null ? "" : Code.name(m.getDeclaringClass()); if (!owner.equals(SLF) && !owner.equals(LOG4J) && !(open && (owner.equals(SLF_BUILDER) || owner.equals(LOG4J_BUILDER)))) return null;
    List<Expression> all = n.arguments(); String level = open ? null : name; int at = 0;
    if (all.isEmpty()) { for (MethodInvocation up : chain(n)) if (up.getName().getIdentifier().equals("setMessage") && up.arguments().size() == 1) return new Call(n, owner, null, (Expression) up.arguments().get(0), List.of()); return null; }
    for (; at < all.size() && Code.is(Code.type(all.get(at)), "org.slf4j.Marker", "org.apache.logging.log4j.Marker", "org.apache.logging.log4j.Level"); at++) if (level(all.get(at)) != null) level = level(all.get(at));
    return at == all.size() ? null : new Call(n, owner, level, all.get(at), all.subList(at + 1, all.size()));
  }
  /** The level that a constant of the library stands for, null for anything else. */
  private static String level(Expression e) { IVariableBinding v = Code.variable(e); return v != null && v.isField() && Code.is(v.getDeclaringClass(), "org.slf4j.event.Level", "org.apache.logging.log4j.Level") ? v.getName().toLowerCase(java.util.Locale.ROOT) : null; }
  /** The calls that lead to the builder of a message, the last one first. */
  private static List<MethodInvocation> chain(MethodInvocation n) { List<MethodInvocation> all = new ArrayList<>(); for (Expression e = Code.bare(n.getExpression()); e instanceof MethodInvocation m && Code.is(Code.type(e), SLF_BUILDER, LOG4J_BUILDER); e = Code.bare(m.getExpression())) all.add(m); return all; }
  /** What a call gets its logger from, null when a builder came from elsewhere. */
  private static Expression logger(Call c) {
    if (!c.isBuilder()) return Code.bare(c.node.getExpression()); List<MethodInvocation> all = chain(c.node); if (all.isEmpty()) return null; MethodInvocation first = all.get(all.size() - 1); Expression e = Code.bare(first.getExpression()); return first.arguments().isEmpty() && Code.is(Code.type(e), SLF, LOG4J) ? e : null;
  }
  private static Call called(Statement s) { return call(Code.bare(Code.expression(s))); }

  @Override public boolean visit(MethodInvocation n) {
    if (!r.on(JOINED, OPEN, ALIKE, COUNT)) return true; Call c = call(n); if (c == null) return true;
    if (r.on(JOINED) && !c.owner.equals(SLF_BUILDER)) joined(c); if (r.on(OPEN) && !c.isBuilder()) open(c); if (r.on(COUNT)) count(c); if (r.on(ALIKE)) collect(c); return true;
  }

  // ---- a message put together with "+"
  private void joined(Call c) {
    // A format counts only as the first argument, a sum also behind a marker or a level.
    Expression message = Code.bare(c.message); int at = c.node.arguments().indexOf(c.message); boolean made = at == 0 && c.message == message && c.rest.size() == (c.isThrown() ? 1 : 0) && isMade(message); if (!made && !(at < 2 && isSum(message)) || message.resolveConstantExpressionValue() != null || !made && parts(message).stream().allMatch(e -> Code.isNull(e) || e.resolveConstantExpressionValue() != null)) return; int most = Math.min(4, r.number("StringConcatenationArgumentToLogCall.warnLevel", 0)); if (most > 0 && c.level != null && LEVELS.indexOf(c.level) < most + 1) return;
    Report.Problem p = r.add(JOINED, c.node.getName(), "The message is put together before '" + c.node.getName().getIdentifier() + "()' knows whether it is logged at all"); if (c.message != message || isFormatter(c)) return; boolean open = !made && parts(message).stream().noneMatch(e -> Code.string(e) instanceof String s && s.contains("{}")); if (c.rest.stream().anyMatch(e -> Code.type(e) == null || Code.type(e).isArray() && !open || e instanceof LambdaExpression || e instanceof MethodReference || Code.isA(Code.type(e), "java.util.function.Supplier") || Code.isA(Code.type(e), "org.apache.logging.log4j.util.Supplier"))) return;
    int from = message.getStartPosition(), to = Code.end((ASTNode) (c.rest.isEmpty() ? message : c.rest.get(c.rest.size() - 1))); for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; if (comment.getStartPosition() >= from && Code.end(comment) <= to) return; }
    if (made) { made((MethodInvocation) message, p); return; } String text = holes(c, parts(message)); if (text != null) p.fix("Replace concatenation with parameterized log message", from, to, text);
  }
  private static boolean isMade(Expression e) { return Code.calls(e, "java.lang.String", "format", "formatted") || Code.calls(e, "java.text.MessageFormat", "format") && Modifier.isStatic(Code.method(e).getModifiers()); }
  /** A message made by a format: "{}" takes the place of what the format writes without more ado. */
  @SuppressWarnings("unchecked") private void made(MethodInvocation n, Report.Problem p) {
    if (n.getName().getIdentifier().equals("formatted")) return; Expression format = (Expression) n.arguments().get(0); String text = r.text(format), whole = Code.string(format); boolean plain = Code.calls(n, "java.lang.String", "format"); List<Expression> values = n.arguments().subList(1, n.arguments().size()), order = values;
    if (whole == null || format instanceof ParenthesizedExpression || whole.contains("{}") || values.stream().anyMatch(e -> Code.type(e) == null || Code.type(e).isArray())) return;
    // A constant with a name keeps its text, so it can't have a place for a value.
    if (plain) { if (rest(text) == null || !rest(text).equals(rest(whole)) || rest(whole).length() != values.size()) return; text = text.replaceAll("(?<!%)((?:%%)*)%[sd]", "$1{}").replace("%n", "\\n").replace("%%", "%"); }
    else {
      List<Integer> all = numbers(whole); if (all == null || !all.equals(numbers(text)) || !all.stream().allMatch(at -> at < values.size()) || all.stream().distinct().count() != values.size()) return;
      order = all.stream().map(values::get).toList(); if (order.size() > values.size() && !values.stream().allMatch(Code::isEffectFree)) return; text = NUMBER.matcher(text).replaceAll("{}").replace("''", "'");
    }
    for (Expression value : order) text += ", " + (value == order.get(order.size() - 1) ? said(value) : r.text(value)); p.fix("Replace '" + (plain ? "String" : "Message") + ".format()' with parameterized log message", n, text);
  }
  /** The last value as it is written: an exception there would be taken for the cause, and leave its "{}" empty. */
  private String said(Expression value) { String text = r.text(Code.bare(value)); return Code.isA(Code.type(value), "java.lang.Throwable") ? "String.valueOf(" + text + ")" : text; }
  private static final Pattern NUMBER = Pattern.compile("\\{(\\d{1,3})\\}");
  /** The numbers that a format of the JDK gives its values, null when it says more than them. */
  private static List<Integer> numbers(String format) { String text = format.replace("''", ""), other = NUMBER.matcher(text).replaceAll(""); return other.matches("(?s).*[{}'].*") ? null : NUMBER.matcher(text).results().map(m -> Integer.parseInt(m.group(1))).toList(); }
  /** One letter for each plain value of a format, null when it has others too. */
  private static String rest(String format) { String text = format.replace("%%", "").replace("%n", ""); return text.replaceAll("%[sd]", "").contains("%") ? null : text.replaceAll("%[sd]", "\0").replaceAll("[^\0]", ""); }
  private static boolean isSum(Expression e) { return e instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS && Code.isString(i); }
  /** The operands of a sum of texts. What is added up before the first text stays together. */
  private static List<Expression> parts(Expression sum) {
    InfixExpression i = (InfixExpression) sum; List<Expression> all = new ArrayList<>(); if (isSum(i.getLeftOperand())) all.addAll(parts(i.getLeftOperand())); else all.add(i.getLeftOperand()); all.add(i.getRightOperand()); for (Object item : i.extendedOperands()) all.add((Expression) item); return all;
  }
  /** The message with "{}" for each value, and the values between the arguments that were there. */
  private String holes(Call c, List<Expression> parts) {
    StringBuilder out = new StringBuilder(); boolean open = false; String quotes = "\""; int first = 0; List<Expression> before = new ArrayList<>(c.rest); Expression thrown = c.isThrown() ? before.remove(before.size() - 1) : null, last = null; List<String> values = new ArrayList<>();
    while (first < parts.size() && !Code.isString(parts.get(first))) first++; if (parts.stream().anyMatch(e -> e instanceof TextBlock)) { if (!(parts.get(0) instanceof TextBlock) || parts.stream().skip(1).anyMatch(LibraryLogs::isWords)) return null; quotes = "\"\"\""; }
    for (int i = 0; i < parts.size(); i++) {
      Expression e = parts.get(i);
      if (i == 0 && first > 1) { String sum = r.text(e.getStartPosition(), Code.end(parts.get(first - 1))); if (parts.subList(0, first).stream().allMatch(one -> one.resolveConstantExpressionValue() != null)) out.append(sum); else { values.add(sum); out.append(quotes).append("{}"); open = true; } i = first - 1; }
      else if (isWords(e)) {
        String words = r.text(e); words = e instanceof TextBlock ? words.substring(0, words.length() - 3) : words.substring(1, words.length() - 1); if (e instanceof CharacterLiteral) words = words.equals("\"") ? "\\\"" : words.equals("\\'") ? "'" : words;
        if (!open) out.append(out.isEmpty() ? "" : " + ").append(e instanceof TextBlock ? "" : quotes); out.append(words); open = true;
        for (Matcher m = Pattern.compile("\\{\\}").matcher(words); m.find() && !before.isEmpty();) values.add(r.text(before.remove(0)));
      } else if (Code.isNull(e) || e.resolveConstantExpressionValue() != null) { if (open) out.append(quotes); out.append(out.isEmpty() ? "" : " + ").append(r.text(e)); open = false; }
      else { if (!open) out.append(out.isEmpty() ? "" : " + ").append(quotes); out.append("{}"); open = true; values.add(r.text(Code.bare(e))); last = e; }
    }
    if (last != null && before.isEmpty() && thrown == null) {
      // A single array would be taken for the list of all values.
      if (values.size() == 1 && Code.type(last) != null && Code.type(last).isArray() && !(Code.type(last).getDimensions() == 1 && Code.type(last).getElementType().isPrimitive())) return null; if (values.get(values.size() - 1).equals(r.text(Code.bare(last)))) values.set(values.size() - 1, said(last));
    }
    if (open) out.append(quotes); for (Expression e : before) values.add(r.text(e)); if (thrown != null) values.add(r.text(thrown)); return out + ", " + String.join(", ", values);
  }
  private static boolean isWords(Expression e) { return e instanceof StringLiteral || e instanceof TextBlock || e instanceof CharacterLiteral; }

  // ---- questions for the level
  /** The logger that a condition asks, how it is written, and the level. The level is null when only the running program knows it. */
  private record Asked(IVariableBinding logger, String text, String level) {}
  private Asked asked(Expression e) {
    if (!(e instanceof MethodInvocation n) || n.getExpression() == null || n.getExpression() instanceof ParenthesizedExpression) return null; String name = n.getName().getIdentifier(); IVariableBinding logger = Code.variable(n.getExpression()); if (logger == null || !Code.calls(n, SLF, name) && !Code.calls(n, LOG4J, name)) return null;
    if (name.equals("isEnabled") || name.equals("isEnabledForLevel")) return new Asked(logger, r.text(n.getExpression()), n.arguments().isEmpty() ? null : level((Expression) n.arguments().get(0)));
    return name.startsWith("is") && name.endsWith("Enabled") ? new Asked(logger, r.text(n.getExpression()), name.substring(2, name.length() - 7).toLowerCase(java.util.Locale.ROOT)) : null;
  }
  /** Whether a condition lets a call through only when its level is on: alone or next to "&&", and behind "!" for the code after "else". */
  private boolean guards(IfStatement i, boolean otherwise, Call c) {
    Expression e = Code.bare(i.getExpression()); if (otherwise) return e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT && asks(p.getOperand(), c); return asks(e, c);
  }
  private boolean asks(Expression e, Call c) {
    if (e instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND) { if (asks(i.getLeftOperand(), c) || asks(i.getRightOperand(), c)) return true; for (Object item : i.extendedOperands()) if (asks((Expression) item, c)) return true; return false; }
    Asked asked = asked(e); return asked != null && Code.bare(c.node.getExpression()) instanceof SimpleName logger && asked.logger.isEqualTo(Code.variable(logger)) && (asked.level == null || asked.level.equals(c.level));
  }

  private void open(Call c) {
    // Behind the arrow of a "case" the call stands in a statement that nobody wrote.
    if (!(c.node.getParent() instanceof Statement line) || !(line instanceof ExpressionStatement) && !(line instanceof ForStatement f && f.getExpression() != c.node) && !(line instanceof YieldStatement y && y.isImplicit())) return;
    for (ASTNode up = line; !(up.getParent() instanceof CompilationUnit); up = up.getParent()) if (up.getParent() instanceof IfStatement i && i.getExpression() != up && guards(i, i.getElseStatement() == up, c)) return;
    if (Code.before(line) instanceof Statement s && called(s) instanceof Call one && isLike(one, c) && !isPlain(one)) return;
    Report.Problem p = r.add(OPEN, c.node, "Nothing asks the logger first whether it wants the level of this message"); if (c.level == null || line instanceof ForStatement) return; boolean arrow = Code.before(line) instanceof SwitchCase s && s.isSwitchLabeledRule();
    Statement last = line; while (Code.after(last) instanceof Statement s && called(s) instanceof Call one && isLike(one, c)) last = s;
    int from = line.getStartPosition(), to = LibraryCode.end(r, last); String end = r.line(from), step = "    ", level = c.level, name = r.text(c.node.getExpression()) + ".is" + Character.toUpperCase(level.charAt(0)) + level.substring(1) + "Enabled()", text = "if (" + name + ") {" + end + step + r.text(from, to).replace("\n", "\n" + step) + end + "}";
    // An "else" behind it would belong to the new condition, and behind an arrow there can't be one.
    if (arrow || line.getParent() instanceof IfStatement i && i.getThenStatement() == line && i.getElseStatement() != null) text = "{ " + text + " }"; p.fix("Surround with a logging condition", from, to, text);
  }
  private static boolean isLike(Call one, Call other) { return !one.isBuilder() && one.level != null && one.level.equals(other.level) && one.node.getName().getIdentifier().equals(other.node.getName().getIdentifier()) && one.logger().equals(other.logger()); }
  /** Whether nothing is worked out for a call: a function is only asked when the level is on. */
  private static boolean isPlain(Call c) { for (Object item : c.node.arguments()) if (!(item instanceof LambdaExpression) && !(item instanceof MethodReference) && !LibraryCode.isConstant((Expression) item)) return false; return true; }

  @Override public boolean visit(IfStatement n) {
    if (!r.on(GUARDED)) return true; Asked asked = asked(n.getExpression()); if (asked == null || asked.level == null) return true; List<Statement> all = Code.list(n.getThenStatement()); boolean same = false; if (all.isEmpty()) return true;
    for (Statement s : all) { Call c = called(s); if (c == null || !writes(c, asked.logger)) return true; same |= asked.level.equals(c.level) && asked.text.equals(r.text(c.node.getExpression())); } if (!same) return true;
    // Behind "else" the same logger may write something in place of it: then the two belong together.
    Statement other = n.getElseStatement(); if (other != null && n.getThenStatement() instanceof Block) { boolean[] writes = { false }; other.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation m) { Call c = call(m); writes[0] |= c != null && writes(c, asked.logger); return true; } }); if (writes[0]) return true; }
    Report.Problem p = r.add(GUARDED, n.getStartPosition(), LibraryCode.end(r, n), "The logger asks for the level itself: this condition is needed only for costly messages"); int from = r.unit.getExtendedStartPosition(all.get(0)), to = r.unit.getExtendedStartPosition(all.get(all.size() - 1)) + r.unit.getExtendedLength(all.get(all.size() - 1)); if (other != null && !Code.list(other).isEmpty()) return true;
    for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; int at = comment.getStartPosition(); if (at > n.getStartPosition() && at < Code.end(n) && (at < from || at >= to)) return true; } if (to > Code.end(n)) to = Code.end(all.get(all.size() - 1));
    String deep = r.line(from), wanted = r.line(n.getStartPosition()), text = r.text(from, to); if (!deep.equals(wanted)) text = text.replace(deep, wanted);
    if (all.size() > 1 && !(n.getParent() instanceof Block) && !(n.getParent() instanceof SwitchStatement)) text = r.moved(n.getThenStatement(), n); p.fix("Unwrap log guard condition", n, text); return true;
  }

  private static boolean writes(Call c, IVariableBinding logger) { return !c.isBuilder() && !(c.node.getExpression() instanceof ParenthesizedExpression) && logger.isEqualTo(Code.variable(c.node.getExpression())); }

  // ---- "{}" and arguments
  /** The text of a message: "\0" stands for each value that only the running program knows, a number for one of its kind. */
  private String words(Expression e, String number) {
    e = Code.bare(e); if (e == null) return "\0"; if (Code.isNull(e)) return "null"; if (isSum(e)) { StringBuilder all = new StringBuilder(); for (Expression part : parts(e)) all.append(words(part, number)); return all.toString(); }
    if (e instanceof StringLiteral s) return s.getLiteralValue(); if (e.resolveConstantExpressionValue() instanceof Object known) return known instanceof String || known instanceof Character ? known.toString() : number;
    if (Code.variable(e) instanceof IVariableBinding v && r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment f && f.getInitializer() != null && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal())) return words(f.getInitializer(), number); return Code.isNumber(Code.type(e)) ? number : "\0";
  }
  private boolean isFormatter(Call c) {
    Expression e = logger(c);
    if (Code.variable(e) instanceof IVariableBinding v && Modifier.isFinal(v.getModifiers()) && r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment f) e = Code.bare(f.getInitializer()); return e instanceof MethodInvocation m && Code.calls(m, "org.apache.logging.log4j.LogManager", "getFormatterLogger");
  }
  private void count(Call c) {
    if (!Code.isString(c.message)) return; int given = c.rest.size(); String text = words(c.message, "0"); boolean some = text.contains("\0"), thrown = c.isThrown(); if (some && text.length() == 1) return;
    if (c.rest.stream().anyMatch(e -> Code.type(e) == null || Code.type(e).isArray())) return; if (thrown) given--; if (c.isBuilder()) { int more = added(c); if (more < 0) return; given += more; }
    // What stands right behind a value may be the end of something else.
    text = text.replace("\0{}", "\0"); int holes = isFormatter(c) ? formats(text) : c.isLog4j() ? text.split("\\{\\}", -1).length - 1 : holes(text);
    if (holes < 0) { if (!some) r.add(COUNT, c.message, "A format of this message starts with '%' and is none"); return; }
    // Log4j also takes the exception for a placeholder, next to other arguments.
    if (holes == given || some && holes < given || thrown && c.isLog4j() && given > 0 && holes == given + 1) return;
    r.add(COUNT, c.message, (some ? "At least " : "") + holes + (holes == 1 ? " placeholder" : " placeholders") + " for " + given + (given == 1 ? " argument" : " arguments"));
  }
  private static int holes(String text) { int all = 0; for (int at = text.indexOf("{}"); at >= 0; at = text.indexOf("{}", at + 2)) if (at == 0 || text.charAt(at - 1) != '\\' || at > 1 && text.charAt(at - 2) == '\\') all++; return all; }
  /** How many arguments the formats of a text take, -1 when one of them is wrong. */
  private static int formats(String text) {
    TreeSet<Integer> used = new TreeSet<>(); Matcher m = HOLE.matcher(text); int next = 0;
    for (int at = text.indexOf('%'); at >= 0; at = text.indexOf('%', m.end())) { if (!m.find(at) || m.start() != at) return -1; if (m.group(2) != null) { if (used.isEmpty()) return -1; } else if (!"%".equals(m.group(3)) && !"n".equals(m.group(3)) && (at == 0 || text.charAt(at - 1) != '\0')) used.add(m.group(1) != null ? Integer.parseInt(m.group(1)) : ++next); }
    return used.isEmpty() ? 0 : used.last() == used.size() ? used.size() : -1;
  }
  /** The arguments that the calls before gave the builder of a message, -1 when they can't be seen. */
  private static int added(Call c) {
    return logger(c) == null || !c.node.arguments().isEmpty() && chain(c.node).stream().anyMatch(m -> m.getName().getIdentifier().equals("setMessage")) ? -1 : (int) chain(c.node).stream().filter(m -> m.getName().getIdentifier().equals("addArgument")).count();
  }

  // ---- the same message in several places
  private void collect(Call c) {
    IVariableBinding v = Code.variable(logger(c)); if (v == null || !Code.isString(c.message) || c.isThrown() || c.isBuilder() && chain(c.node).stream().anyMatch(m -> Code.isA(Code.type(Code.argument(m, 0)), "java.lang.Throwable"))) return;
    String text = words(c.message, "\0"); if (text.replace("{}", "").replace("\0", "").length() < r.number("LoggingSimilarMessage.myMinTextLength", 5)) return;
    // A "{}" stands inside of words, even when these are empty: "\1" tells it from a value that is added at the start, at the end or behind another one.
    String[] words = text.replace("{}", "\1\0\1").split("\0", -1); for (int i = 0; i < words.length; i++) { String own = words[i].replace("\1", ""); if (!own.isEmpty()) words[i] = own; }
    alike.computeIfAbsent(v.getKey() + " " + c.isBuilder() + c.node.getName() + " " + words.length + words[0], key -> new ArrayList<>()).add(new Said(c, words));
  }
  /** A message as its words before, between and behind the values. */
  private record Said(Call call, String[] words) {
    private static boolean isGap(String words) { return !words.isEmpty() && words.replace("\1", "").isBlank(); }
    /** Whether the words are the same, or longer ones behind a value end with those of the other message. */
    boolean isLike(Said other) {
      for (int i = 1; i < words.length; i++) { String more = words[i], less = other.words[i]; if (more.equals(less) || isGap(more) && isGap(less)) continue; if (more.length() < less.length()) { more = less; less = words[i]; } int at = i == words.length - 1 ? more.lastIndexOf(less) : more.indexOf(less); if (less.isEmpty() || less.isBlank() && i == words.length - 1 || at < 0 || at + less.length() != more.length()) return false; } return true;
    }
  }
  @Override public void endVisit(CompilationUnit n) {
    for (List<Said> all : alike.values()) for (Said one : all) for (Said two : all) if (one != two && one.isLike(two) && !isAround(one.call.node, two.call.node) && !isAround(two.call.node, one.call.node)) { r.add(ALIKE, one.call.node, (Arrays.equals(one.words, two.words) ? "The same" : "Nearly the same") + " message stands in line " + n.getLineNumber(two.call.node.getStartPosition()) + ": the log doesn't tell which of them it was"); break; }
  }
  /** Whether the statements around one call have the other one between them. */
  private static boolean isAround(ASTNode one, ASTNode other) {
    ASTNode line = one; while (!(line.getParent() instanceof Block) && !(line.getParent() instanceof SwitchStatement) && !(line.getParent() instanceof IfStatement i && i.getExpression() != line) && !(line.getParent() instanceof BodyDeclaration)) line = line.getParent();
    if (line.getParent() instanceof SwitchStatement s) { int part = part(s, one); return Common.isIn(other, s) && part == part(s, other); } return Common.isIn(other, line.getParent() instanceof IfStatement ? line : line.getParent());
  }
  /** Which "case" of a switch a place stands behind. */
  private static int part(SwitchStatement s, ASTNode place) { int part = 0; for (Object item : s.statements()) if (item instanceof SwitchCase one && one.getStartPosition() < place.getStartPosition()) part++; return part; }
}
