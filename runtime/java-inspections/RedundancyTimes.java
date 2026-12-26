import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Calls on dates and times that say in a general way what one method says directly. */
final class RedundancyTimes {
  private final Report r; private final RedundancyCode code; private static final String ID = "RedundantJavaTimeOperations", TIME = "java.time.";
  RedundancyTimes(RedundancyCode code) { this.code = code; r = code.r; }

  private static final Set<String> DAYS = Set.of("LocalDate", "LocalDateTime", "OffsetDateTime", "ZonedDateTime"), HOURS = Set.of("LocalTime", "LocalDateTime", "OffsetTime", "OffsetDateTime", "ZonedDateTime"), COMPARED = Set.of("LocalDate", "LocalDateTime", "LocalTime", "OffsetTime", "OffsetDateTime");
  private static final Map<String, String> DAY_FIELDS = Map.of("DAY_OF_MONTH", "DayOfMonth", "DAY_OF_YEAR", "DayOfYear", "MONTH_OF_YEAR", "Month", "YEAR", "Year"), HOUR_FIELDS = Map.of("NANO_OF_SECOND", "Nano", "SECOND_OF_MINUTE", "Second", "MINUTE_OF_HOUR", "Minute", "HOUR_OF_DAY", "Hour");
  private static final Map<String, String> DAY_UNITS = Map.of("DAYS", "Days", "WEEKS", "Weeks", "MONTHS", "Months", "YEARS", "Years"), HOUR_UNITS = Map.of("NANOS", "Nanos", "SECONDS", "Seconds", "MINUTES", "Minutes", "HOURS", "Hours");
  private static String type(ITypeBinding t) { String name = Code.name(t); return name.startsWith(TIME) ? name.substring(TIME.length()) : ""; }

  /** The type of an argument. "a ? b : c" has that of the parameter as long as nobody looks at its sides. */
  private static String given(Expression e) { return Code.bare(e) instanceof ConditionalExpression c ? given(c.getThenExpression()).equals(given(c.getElseExpression())) ? given(c.getThenExpression()) : "" : type(Code.type(e)); }

  void call(MethodInvocation n) {
    if (!r.on(ID) || n.getExpression() == null || n.arguments().isEmpty()) return; IMethodBinding m = n.resolveMethodBinding(); if (m == null || !Code.name(m.getDeclaringClass()).startsWith(TIME)) return; String name = m.getName(), type = type(m.getDeclaringClass()); List<Expression> all = RedundancyCode.arguments(n);
    if (Modifier.isStatic(m.getModifiers())) { if (name.equals("from") && all.size() == 1 && (DAYS.contains(type) || HOURS.contains(type)) && given(all.get(0)).equals(type)) code.swap(r.add(ID, n.getName(), "This is a '" + type + "' already"), "Remove '" + type + ".from()' call", n, RedundancyCode.wrapped(n, RedundancyCode.rank(Code.bare(all.get(0))), r.text(all.get(0))), all.get(0)); else if (name.equals("of")) copy(n, type, all); return; }
    boolean unit = name.equals("plus") || name.equals("minus"); if (all.size() != (name.equals("get") ? 1 : 2) || !unit && !name.equals("get") && !name.equals("with")) return; Expression last = all.get(unit ? 1 : 0); IVariableBinding v = Code.variable(last); if (last instanceof ParenthesizedExpression || v == null || !Code.is(v.getDeclaringClass(), TIME + "temporal." + (unit ? "ChronoUnit" : "ChronoField"))) return;
    String word = DAYS.contains(type) ? (unit ? DAY_UNITS : DAY_FIELDS).get(v.getName()) : null; if (word == null && HOURS.contains(type)) word = (unit ? HOUR_UNITS : HOUR_FIELDS).get(v.getName()); if (word == null) return; ITypeBinding given = name.equals("with") ? Code.type(all.get(1)) : null; if (given != null && !given.isAssignmentCompatible(n.getAST().resolveWellKnownType("int"))) return;
    // getMonth() gives a Month, where get() has given a number.
    Expression value = name.equals("get") ? null : all.get(unit ? 0 : 1); String to = name + word; code.swap(r.add(ID, n.getName(), "'" + to + "()' says this directly"), "Replace with '" + to + "()' call", n, n.getName().getStartPosition(), Code.end(n), (to.equals("getMonth") ? "getMonthValue" : to) + "(" + (value == null ? "" : r.text(value)) + ")", value);
  }
  /** LocalDate.of(day.getYear(), day.getMonth(), day.getDayOfMonth()) */
  private void copy(MethodInvocation n, String type, List<Expression> all) {
    boolean day = type.equals("LocalDate") && all.size() == 3; if (!day && !(type.equals("LocalTime") && all.size() == 4)) return; List<String> names = day ? List.of("getYear", "getMonth", "getDayOfMonth") : List.of("getHour", "getMinute", "getSecond", "getNano"); Expression from = null;
    for (int i = 0; i < names.size(); i++) { if (!(all.get(i) instanceof MethodInvocation part) || !part.arguments().isEmpty() || part.getExpression() == null || !RedundancyCode.name(part).equals(names.get(i)) && !RedundancyCode.name(part).equals(names.get(i) + "Value")) return; if (from != null && !RedundancyCode.same(from, part.getExpression())) return; from = part.getExpression(); }
    String own = type(Code.type(from)); if (!(day ? DAYS : HOURS).contains(own) || Code.variable(from) == null) return; Report.Problem problem = r.add(ID, n.getName(), own.equals(type) ? "This copies a '" + type + "', which never changes" : "'to" + type + "()' gives this part itself");
    if (own.equals(type)) code.swap(problem, "Remove '" + type + ".of()' call", n, RedundancyCode.wrapped(n, RedundancyCode.rank(Code.bare(from)), r.text(from)), from); else code.swap(problem, "Replace with 'to" + type + "()' call", n, r.text(from) + ".to" + type + "()", from);
  }
  /** a.compareTo(b) > 0 */
  void compare(InfixExpression n) {
    if (!r.on(ID) || n.hasExtendedOperands()) return; boolean turned = Code.isWholeValue(n.getLeftOperand(), 0); if (!turned && !Code.isWholeValue(n.getRightOperand(), 0) || !(Code.bare(turned ? n.getRightOperand() : n.getLeftOperand()) instanceof MethodInvocation m) || m.getExpression() == null || m.arguments().size() != 1 || !RedundancyCode.name(m).equals("compareTo")) return;
    String type = type(Code.type(m.getExpression())), o = n.getOperator().toString(); Expression by = (Expression) m.arguments().get(0); if (!COMPARED.contains(type) || !type(Code.type(by)).equals(type)) return; if (turned) o = o.replace('<', '?').replace('>', '<').replace('?', '>');
    String to = switch (o) { case ">", "<=" -> "isAfter"; case "<", ">=" -> "isBefore"; case "==", "!=" -> type.equals("LocalTime") ? "equals" : "isEqual"; default -> null; }; if (to == null) return; boolean not = o.equals("<=") || o.equals(">=") || o.equals("!=");
    String text = r.text(m.getExpression()) + "." + to + "(" + r.text(by) + ")"; code.swap(r.add(ID, m.getName(), "'" + to + "()' says this directly"), "Replace with '" + to + "' call", n, not ? RedundancyCode.wrapped(n, RedundancyCode.PREFIX, "!" + text) : text, m.getExpression(), by);
  }
}
