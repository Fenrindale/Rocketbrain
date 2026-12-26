import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections about the branches of a switch: those that are missing and those that run on. */
final class LanguageSwitches {
  private static final java.util.regex.Pattern RUNS_ON = java.util.regex.Pattern.compile("(?i)falls?[\\s-]*thro?u(?:gh)?");
  private final Report r; private final LanguageText t;
  LanguageSwitches(Report report, LanguageText text) { r = report; t = text; }

  static boolean isArrow(List<Statement> all) { return !all.isEmpty() && all.get(0) instanceof SwitchCase c && c.isSwitchLabeledRule(); }
  @SuppressWarnings("unchecked") private static List<Expression> labels(SwitchCase c) { return c.expressions(); }
  static boolean isDefault(Statement s) { return s instanceof SwitchCase c && (c.isDefault() || labels(c).stream().anyMatch(item -> item instanceof CaseDefaultExpression)); }
  static boolean hasDefault(List<Statement> all) { return all.stream().anyMatch(LanguageSwitches::isDefault); }
  private static boolean hasNull(List<Statement> all) { return all.stream().anyMatch(s -> s instanceof SwitchCase c && labels(c).stream().anyMatch(Code::isNull)); }
  static boolean hasPattern(List<Statement> all) { return all.stream().anyMatch(s -> s instanceof SwitchCase c && labels(c).stream().anyMatch(e -> e instanceof Pattern)); }
  /** The constants of an enum in their order. */
  private static List<String> constants(ITypeBinding type) { return type == null || !type.isEnum() ? List.of() : Arrays.stream(type.getErasure().getDeclaredFields()).filter(IVariableBinding::isEnumConstant).sorted(Comparator.comparingInt(IVariableBinding::getVariableId)).map(IVariableBinding::getName).toList(); }
  static Set<String> named(SwitchCase c) { Set<String> all = new HashSet<>(); for (Expression e : labels(c)) if (Code.bare(e) instanceof Name n) all.add(n instanceof QualifiedName q ? q.getName().getIdentifier() : ((SimpleName) n).getIdentifier()); return all; }
  private static List<String> missing(ITypeBinding type, List<Statement> all) { List<String> rest = new ArrayList<>(constants(type)); for (Statement s : all) if (s instanceof SwitchCase c) rest.removeAll(named(c)); return rest; }
  /** Whether the branches leave no value out, although there is no default. */
  static boolean coversAll(Expression on, List<Statement> all) {
    ITypeBinding type = Code.type(on); if (type == null) return false; if (type.isEnum()) return missing(type, all).isEmpty();
    for (Statement s : all) if (s instanceof SwitchCase c) for (Expression e : labels(c)) if (e instanceof TypePattern p && p.getPatternVariable2() instanceof VariableDeclaration v && v.resolveBinding() != null && type.isSubTypeCompatible(v.resolveBinding().getType())) return true;
    return false;
  }

  void look(ASTNode n, Expression on, List<Statement> all) {
    if (!isArrow(all) && r.on("FallthruInSwitchStatement")) runsOn(n, all); if (n instanceof SwitchStatement && r.on("SwitchStatementsWithoutDefault")) withoutDefault(n, on, all);
    if (r.on("EnumSwitchStatementWhichMissesCases")) missesCases(n, on, all);
  }
  private void runsOn(ASTNode n, List<Statement> all) {
    for (int i = 1; i < all.size(); i++) {
      if (!(all.get(i) instanceof SwitchCase c) || all.get(i - 1) instanceof SwitchCase || !LanguageFlow.completes(all.get(i - 1)) || isSaid(Code.end(all.get(i - 1)), c.getStartPosition())) continue;
      // The comments behind a label belong to it.
      boolean yields = n instanceof SwitchExpression; int end = Code.end(c); for (Object item : r.unit.getCommentList()) { Comment more = (Comment) item; if (more.getStartPosition() >= end && r.text(end, more.getStartPosition()).isBlank() && r.text(end, more.getStartPosition()).indexOf('\n') < 0) end = Code.end(more); }
      r.add("FallthruInSwitchStatement", c.getStartPosition(), end, "The branch above runs on into this one").fix(yields ? "Add 'yield'" : "Add 'break'", c.getStartPosition(), c.getStartPosition(), (yields ? "yield " + Common.usual(Code.type((Expression) n)) + ";" : "break;") + r.line(c.getStartPosition()));
    }
  }
  /** A comment on a line of its own right above the label says that this is meant. */
  private boolean isSaid(int from, int to) {
    Comment last = null; for (Object item : r.unit.getCommentList()) { Comment c = (Comment) item; if (c.getStartPosition() >= from && Code.end(c) <= to) last = c; }
    return last != null && RUNS_ON.matcher(r.text(last)).find() && r.text(from, last.getStartPosition()).indexOf('\n') >= 0;
  }

  private void withoutDefault(ASTNode n, Expression on, List<Statement> all) {
    ITypeBinding type = Code.type(on); if (type == null || hasDefault(all) || !type.isEnum() && isTotal(type, on, all) || hasNull(all) && type.isEnum() && !missing(type, all).isEmpty()) return;
    Report.Problem p = r.add("SwitchStatementsWithoutDefault", n, "The 'switch' has no 'default' branch");
    // The compiler sees to it that patterns leave nothing out.
    if (r.on("SwitchStatementsWithoutDefault.m_ignoreFullyCoveredEnums") && !all.isEmpty() && (coversAll(on, all) || all.stream().anyMatch(s -> s instanceof SwitchCase c && labels(c).stream().anyMatch(e -> e instanceof Pattern || Code.isNull(e))))) p.offered();
    boolean arrows = all.isEmpty() ? r.level >= 14 : isArrow(all); int end = Code.end(n) - 1; String line = r.line(n.getStartPosition()), in = line + "    ", thrown = "throw new IllegalStateException(\"Unexpected value: \" + " + joined(on) + ");";
    Statement last = all.isEmpty() ? null : all.get(all.size() - 1); String before = !arrows && last != null && (last instanceof SwitchCase || LanguageFlow.completes(last)) ? in + "    break;" : "";
    insert(p, "Create 'default' branch", end, before + in + (arrows ? "default -> " + thrown : "default:" + in + "    " + thrown), line);
  }
  /** An expression as it can stand behind a plus. */
  private String joined(Expression e) {
    InfixExpression.Operator sign = e instanceof InfixExpression i ? i.getOperator() : null; boolean binds = sign == InfixExpression.Operator.PLUS || sign == InfixExpression.Operator.MINUS || sign == InfixExpression.Operator.TIMES || sign == InfixExpression.Operator.DIVIDE || sign == InfixExpression.Operator.REMAINDER;
    return sign != null && !binds || e instanceof Assignment || e instanceof ConditionalExpression || e instanceof InstanceofExpression ? "(" + r.text(e) + ")" : r.text(e);
  }
  /** Both truth values, or a pattern that takes everything. */
  private static boolean isTotal(ITypeBinding type, Expression on, List<Statement> all) {
    if (Code.is(type, "boolean", "java.lang.Boolean")) { Set<Boolean> values = new HashSet<>(); for (Statement s : all) if (s instanceof SwitchCase c) for (Expression e : labels(c)) if (Code.truth(e) != null) values.add(Code.truth(e)); return values.size() == 2; }
    return coversAll(on, all);
  }
  private void insert(Report.Problem p, String title, int at, String text, String line) { int from = at; while (from > 0 && Character.isWhitespace(r.text.charAt(from - 1))) from--; p.fix(title, from, at, text + line); }

  private void missesCases(ASTNode n, Expression on, List<Statement> all) {
    ITypeBinding type = Code.type(on); if (type == null || !type.isEnum()) return; boolean has = hasDefault(all); if (!has && (n instanceof SwitchExpression || hasNull(all))) return;
    List<String> rest = missing(type, all), order = constants(type); if (rest.isEmpty() || rest.size() == order.size() && all.stream().anyMatch(s -> s instanceof SwitchCase && !isDefault(s))) return; rest.retainAll(LanguageValues.of(on, new HashSet<>(order))); if (rest.isEmpty()) return;
    String names = String.join(", ", rest.subList(0, Math.min(5, rest.size()))) + (rest.size() > 5 ? " and " + (rest.size() - 5) + " more" : "");
    Report.Problem p = r.add("EnumSwitchStatementWhichMissesCases", n, "The 'switch' over '" + type.getName() + "' has no branch for " + names); if (has && r.on("EnumSwitchStatementWhichMissesCases.ignoreSwitchStatementsWithDefault")) p.offered();
    boolean arrows = all.isEmpty() ? r.level >= 14 : isArrow(all); String title = "Create missing enum switch branches", line = r.line(n.getStartPosition()) + "    ", then = arrows ? n instanceof SwitchExpression ? " -> " + Common.usual(Code.type((Expression) n)) + ";" : " -> {" + line + "}" : ":" + line + "    " + (n instanceof SwitchExpression ? "yield " + Common.usual(Code.type((Expression) n)) + ";" : "break;");
    // Each stands before the branch with the next constant of the enum; what is left goes before the default, or to the end. Labels that share their code stay together.
    List<String> left = new ArrayList<>(rest);
    for (int i = 0; i < all.size() && !left.isEmpty(); i++) {
      if (!(all.get(i) instanceof SwitchCase c)) continue; Set<String> own = new HashSet<>(named(c)); boolean rests = isDefault(c); while (i + 1 < all.size() && all.get(i + 1) instanceof SwitchCase more) { own.addAll(named(more)); rests |= isDefault(more); i++; }
      StringBuilder more = new StringBuilder(); while (!left.isEmpty() && (rests || own.contains(next(order, left)))) more.append("case ").append(left.remove(0)).append(then).append(line); if (!more.isEmpty()) p.fix(title, c.getStartPosition(), c.getStartPosition(), more.toString());
    }
    if (!left.isEmpty()) { StringBuilder more = new StringBuilder(); for (String name : left) more.append(line).append("case ").append(name).append(then); insert(p, title, Code.end(n) - 1, more.toString(), r.line(n.getStartPosition())); }
  }
  private static String next(List<String> order, List<String> left) { for (int at = order.indexOf(left.get(0)) + 1; at < order.size(); at++) if (!left.contains(order.get(at))) return order.get(at); return null; }
}
