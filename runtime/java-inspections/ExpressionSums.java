import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Texts that are put together with "+": what adds nothing, what a builder does better, and what a text block shows as it is. */
final class ExpressionSums extends ASTVisitor {
  private static final String EMPTY = "TrivialStringConcatenation", VALUE = "UnnecessaryCallToStringValueOf", APPEND = "StringConcatenationInsideStringBufferAppend", LOOP = "StringConcatenationInLoops", BLOCK = "TextBlockMigration";
  private final Report r; private final ExpressionText texts; private final ExpressionValues values;
  ExpressionSums(Report report, ExpressionText texts, ExpressionValues values) { r = report; this.texts = texts; this.values = values; }

  private static boolean isEmpty(Expression e) { return Code.bare(e) instanceof StringLiteral s && "".equals(ExpressionText.value(s)); }
  static boolean isSum(Expression e) { return Code.bare(e) instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS && Code.isString(i); }
  /** Whether the rest is still added up as a text when an operand is left out, or when something else than a text takes its place. */
  static boolean isTextWithout(InfixExpression in, Expression operand) {
    InfixExpression whole = in; while (ExpressionText.isBeginning(whole)) whole = (InfixExpression) whole.getParent(); List<Expression> all = Common.operands(whole); int at = all.indexOf(operand); if (at < 0) return false; if (at == 0) return Code.isString(all.get(1));
    return all.subList(0, at).stream().anyMatch(Code::isString);
  }

  @Override public boolean visit(InfixExpression n) {
    if (n.getOperator() != InfixExpression.Operator.PLUS || ExpressionText.isBeginning(n)) return true; List<Expression> all = Common.operands(n); if (!Code.isString(n) && all.stream().noneMatch(e -> e instanceof StringLiteral)) return true; if (r.on(EMPTY)) for (int i = 0; i < all.size(); i++) if (isEmpty(all.get(i))) empty(n, all, i); if (r.on(BLOCK) && r.level >= 15) blocks(n, all); return true;
  }
  private void empty(InfixExpression n, List<Expression> all, int at) {
    boolean free = all.size() == 2 ? Code.isString(all.get(1 - at)) : at == 0 ? Code.isString(all.get(1)) || Code.isString(all.get(2)) && !isEmpty(all.get(2)) : at + 1 < all.size() && Code.isString(all.get(at + 1)) || all.subList(0, at).stream().anyMatch(Code::isString); if (!free && r.on(EMPTY + ".skipIfNecessary")) return;
    Report.Problem problem = r.add(EMPTY, Code.bare(all.get(at)), "The empty text adds nothing"); String name = "Remove empty string operand";
    if (!free) { Expression next = all.get(at == 0 ? 1 : at - 1); if (all.size() == 2) texts.put(problem, name, n, "String.valueOf(" + texts.bare(next).text() + ")"); else if (at == 0) texts.put(problem, name, n, n.getStartPosition(), Code.end(next), "String.valueOf(" + texts.bare(next).text() + ")"); return; }
    if (all.size() == 2) texts.put(problem, name, n, texts.bare(all.get(1 - at)).in(ExpressionText.room(n))); else if (at == 0) texts.put(problem, name, n, n.getStartPosition(), all.get(1).getStartPosition(), ""); else texts.put(problem, name, n, Code.end(all.get(at - 1)), Code.end(all.get(at)), "");
  }

  // ---- "a" + String.valueOf(x)
  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; m = m.getMethodDeclaration(); if (r.on(VALUE) && n.arguments().size() == 1 && m.getParameterTypes().length == 1 && Modifier.isStatic(m.getModifiers())) turned(n, m); if (r.on(APPEND)) appended(n, m); return true;
  }
  private void turned(MethodInvocation n, IMethodBinding m) {
    ITypeBinding in = m.getDeclaringClass(), wanted = m.getParameterTypes()[0]; String name = m.getName(); if (!(Code.is(in, "java.lang.String") && name.equals("valueOf") && !wanted.isArray() || name.equals("toString") && (Code.is(in, "java.util.Objects") || Code.isBox(in) && wanted.isPrimitive() && Code.boxed(wanted).equals(in.getName())))) return;
    Expression given = Code.bare((Expression) n.arguments().get(0)), at = (Expression) Code.outmost(n); ASTNode up = at.getParent(); ITypeBinding t = ExpressionText.type(given); if (t == null || t.isNullType() && !Code.is(in, "java.util.Objects") || !ExpressionText.isUsed(n)) return;
    boolean straight = !t.isNullType() && (wanted.isPrimitive() ? t.isPrimitive() && t.isEqualTo(wanted) || Code.name(t).equals("java.lang." + Code.boxed(wanted)) : !t.isPrimitive()), sum = up instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS && Code.isString(i); ExpressionText.Part own = texts.bare(given);
    int from = n.getStartPosition(), to = r.text.indexOf('(', Code.end(n.getName())); String told = "'" + r.text(from, Code.end(n.getName())) + "()'";
    if (straight && (sum && isTextWithout((InfixExpression) up, at) || isPrinted(up, at)) || Code.is(t, "java.lang.String") && values.isPresent(given)) {
      // What is only added up inside a longer sum needs its parentheses, except a text.
      String shown = sum && given instanceof InfixExpression && !Code.isString(given) && own.rank() > ExpressionText.TIMES ? "(" + own.text() + ")" : own.text(); int room = sum && Code.isString(given) ? ExpressionText.PLUS : ExpressionText.room(n); texts.put(r.add(VALUE, from, to, told + " isn't needed: the value becomes a text here anyway"), "Replace with '" + shown + "'", n, own.in(room)); return;
    }
    String shown = "\"\" + " + own.in(ExpressionText.TIMES); Report.Problem problem = r.add(VALUE, from, to, told + " can be written as a sum with an empty text"); if (!r.on(VALUE + ".reportWithEmptyString") && !(up instanceof MethodInvocation c && c.getName().getIdentifier().equals("write"))) problem.offered(); texts.put(problem, "Replace with '" + shown + "'", n, sum ? shown : new ExpressionText.Part(shown, ExpressionText.PLUS).in(ExpressionText.room(n)));
  }
  /** Whether a call takes a value of any type for the text. */
  static boolean isPrinted(ASTNode up, Expression at) {
    if (!(up instanceof MethodInvocation c) || c.resolveMethodBinding() == null) return false; int number = c.arguments().indexOf(at); if (number < 0) return false; String in = Code.name(c.resolveMethodBinding().getDeclaringClass()), name = c.getName().getIdentifier(); boolean printer = in.equals("java.io.PrintStream") || in.equals("java.io.PrintWriter");
    if (in.equals("java.lang.StringBuilder") || in.equals("java.lang.StringBuffer") || in.equals("java.lang.AbstractStringBuilder")) return name.equals("append") && c.arguments().size() == 1 || name.equals("insert") && number == 1; if (printer && (name.equals("print") || name.equals("println"))) return true;
    return (printer && (name.equals("printf") || name.equals("format")) || in.equals("java.lang.String") && name.equals("format")) && number >= c.resolveMethodBinding().getMethodDeclaration().getParameterTypes().length - 1;
  }

  // ---- builder.append("a" + x)
  private void appended(MethodInvocation n, IMethodBinding m) {
    if (!m.getName().equals("append") || n.arguments().size() != 1 || n.getExpression() == null || !(Code.bare((Expression) n.arguments().get(0)) instanceof InfixExpression sum) || !isSum(sum) || sum.resolveConstantExpressionValue() != null) return; ITypeBinding on = Code.type(n.getExpression()); boolean builder = Code.isA(on, "java.lang.AbstractStringBuilder"); if (!builder && !Code.isA(on, "java.lang.Appendable")) return;
    Report.Problem problem = r.add(APPEND, n.getName(), "The '+' makes a text of its own before it is appended"); List<String> parts = parts(sum, !builder, r::text); Expression given = (Expression) n.arguments().get(0); if (parts != null) texts.put(problem, "Replace with chained 'append()' calls", given, String.join(").append(", parts));
  }
  /** Gives the text between two places. */
  interface Source { String text(int from, int to); }
  /** The texts that are appended one after the other. What is added up as numbers first, and what the compiler puts together, stays in one piece. */
  List<String> parts(InfixExpression sum, boolean onlyTexts, Source source) {
    List<Expression> all = Common.operands(sum); List<String> out = new ArrayList<>(); int constant = 0, plain = 0; while (constant < all.size() && isKnown(all.get(constant))) constant++; while (plain < all.size() && !Code.isString(all.get(plain))) plain++; int together = Math.max(constant, plain) > 1 ? Math.max(constant, plain) : 0;
    if (together > 0) out.add(taken(source.text(all.get(0).getStartPosition(), Code.end(all.get(together - 1))), onlyTexts && !Code.isString(all.get(0)))); for (Expression item : all.subList(together, all.size())) { List<String> own = part(item, onlyTexts, out.isEmpty(), source); if (own == null) return null; out.addAll(own); } return out;
  }
  /** The parser keeps no value for the single texts of "a" + "b". */
  private static boolean isKnown(Expression e) { return Code.bare(e) instanceof StringLiteral || e.resolveConstantExpressionValue() != null; }
  private static String taken(String text, boolean turned) { return turned ? "String.valueOf(" + text + ")" : text; }
  List<String> part(Expression item, boolean onlyTexts, boolean first, Source source) {
    if (isEmpty(item) && !first) return List.of(); Expression bare = Code.bare(item); ITypeBinding t = Code.type(bare); if (t == null || isCharacters(t)) return null; if (bare instanceof InfixExpression i && isSum(i) && i.resolveConstantExpressionValue() == null) return parts(i, onlyTexts, source);
    if (Code.isNull(bare)) return List.of("(String) null"); String own = source.text(bare.getStartPosition(), Code.end(bare)); int from = item.getStartPosition(); List<Comment> before = List.of(); if (from > 0) before = commentsBefore(from); for (int i = before.size(); i-- > 0; ) own = r.text(before.get(i)) + " " + own;
    return List.of(taken(own, onlyTexts && !Code.isA(t, "java.lang.CharSequence")));
  }
  /** A sum shows an array of characters as an object, append() shows what is in it. */
  static boolean isCharacters(ITypeBinding t) { return t.isArray() && Code.isPrimitive(t.getComponentType(), "char"); }
  /** The comments between an operator and its right side stay with that side. */
  private List<Comment> commentsBefore(int place) {
    List<Comment> found = new ArrayList<>(); for (Object item : r.unit.getCommentList()) { Comment c = (Comment) item; if (Code.end(c) <= place && !c.isLineComment() && r.text(Code.end(c), place).isBlank() && r.text(0, c.getStartPosition()).stripTrailing().endsWith("+")) found.add(c); } return found;
  }

  // ---- r += x in a loop
  @Override public boolean visit(Assignment n) {
    if (!r.on(LOOP) || Code.loop(n) == null) return true; Expression left = n.getLeftHandSide(); IVariableBinding v = Code.variable(left); if (v == null || !Code.isString(n.getRightHandSide()) && n.getOperator() != Assignment.Operator.PLUS_ASSIGN || !turns(n, left, v)) return true; Report.Problem problem;
    if (n.getOperator() == Assignment.Operator.PLUS_ASSIGN) { if (!Code.isString(left)) return true; int at = texts.sign(left, n.getRightHandSide(), "+="); problem = said(at, at + 2, v); builder(problem, n, v); }
    else if (n.getOperator() == Assignment.Operator.ASSIGN) { List<InfixExpression> found = new ArrayList<>(); if (sums(n.getRightHandSide(), left, found)) for (InfixExpression sum : found) { List<Expression> all = Common.operands(sum); int at = texts.sign(all.get(0), all.get(1), "+"); builder(said(at, at + 1, v), n, v); } }
    return true;
  }
  private Report.Problem said(int from, int to, IVariableBinding v) { return r.add(LOOP, from, to, "Each round copies the whole text of '" + v.getName() + "'; a 'StringBuilder' only adds to it"); }
  /** Collects the sums of a sum, and says whether a text is one of the items. */
  private static boolean sums(Expression e, Expression of, List<InfixExpression> found) {
    e = Code.bare(e); if (!(e instanceof InfixExpression sum) || !isSum(sum) || sum.resolveConstantExpressionValue() != null) return ExpressionText.same(e, of); found.add(sum); boolean own = false; for (Expression item : Common.operands(sum)) own |= sums(item, of, found); return own;
  }
  /** Whether a round of a loop begins with the text of the round before. */
  private boolean turns(Assignment n, Expression left, IVariableBinding v) {
    ASTNode made = r.unit.findDeclaringNode(v); if (v.isField() && !isOuter(left, n)) return false; ASTNode at = n; if (!(Code.around(n, Statement.class) instanceof Statement own)) return false; ASTNode loop = Code.loop(n); if (!ExpressionValues.inside(n, Code.loopBody(loop))) return false;
    if (!v.isField() && isAppendedBefore(own, v, loop)) return false; boolean killed = false; at = own;
    for (ASTNode up = at.getParent(); up != null && !(up instanceof BodyDeclaration || up instanceof LambdaExpression); at = up, up = up.getParent()) {
      if (Code.isLoop(up)) { if (made != null && !v.isField() && ExpressionValues.inside(made, up)) return false; return !killed && !isPassed(up, left, v); } if (at instanceof CatchClause) continue; if (!(at instanceof Statement s)) return false; if (!v.isField()) killed |= isSetBefore(s, v);
      // The way behind the assignment: does it come around again?
      boolean other = up instanceof IfStatement i && i.getThenStatement() == at && i.getElseStatement() != null && leaves(i.getElseStatement(), up); if (other) return false;
      if (up instanceof SynchronizedStatement) return isTurned(up, made, v, left, killed);
      for (Statement next = Code.after(s); next != null; next = Code.after(next)) {
        if (next instanceof SwitchCase) break; if (next instanceof ReturnStatement || next instanceof ThrowStatement) return false; if (next instanceof ContinueStatement) return isTurned(up, made, v, left, killed); if (!(next instanceof BreakStatement b)) continue; ASTNode to = target(b); if (to == null) return false; at = to; up = to; if (!v.isField() && at instanceof Statement t) killed |= isSetBefore(t, v); if (Code.isLoop(to) && Code.loop(to) == null) return false; break;
      }
    }
    return false;
  }
  private boolean isTurned(ASTNode in, ASTNode made, IVariableBinding v, Expression left, boolean killed) { ASTNode loop = Code.isLoop(in) ? in : Code.loop(in); return loop != null && !killed && !(made != null && !v.isField() && ExpressionValues.inside(made, loop)) && !isPassed(loop, left, v); }
  static ASTNode target(BreakStatement b) { for (ASTNode up = b.getParent(); up != null && !(up instanceof BodyDeclaration || up instanceof LambdaExpression); up = up.getParent()) if (b.getLabel() == null ? Code.isLoop(up) || up instanceof SwitchStatement : up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(b.getLabel().getIdentifier())) return up; return null; }
  private static boolean leaves(Statement s, ASTNode from) { for (Statement item : Code.list(s)) if (item instanceof ReturnStatement || item instanceof ThrowStatement || item instanceof BreakStatement) return true; return false; }
  /** this.text or other.text, where "other" is the same object in every round. */
  private boolean isOuter(Expression left, ASTNode place) {
    left = Code.bare(left); Expression on = Code.bare(left instanceof FieldAccess f ? f.getExpression() : left instanceof QualifiedName q ? q.getQualifier() : null); if (on == null || on instanceof ThisExpression || left instanceof SuperFieldAccess) return true; IVariableBinding v = Code.variable(on); if (v == null) return on instanceof Name; if (v.isField()) return isOuter(on, place);
    ASTNode made = r.unit.findDeclaringNode(v); for (ASTNode loop = Code.loop(place); loop != null; loop = Code.loop(loop)) if (made != null && ExpressionValues.inside(made, loop) || Code.uses(loop, v).stream().anyMatch(Code::isWritten)) return false; return true;
  }
  private boolean isAppendedBefore(Statement s, IVariableBinding v, ASTNode loop) { for (ASTNode at = s; at != loop; at = at.getParent()) if (at instanceof Statement own && own.getParent() instanceof Block) for (Statement before = Code.before(own); before != null; before = Code.before(before)) if (isAll(before, v, true)) return true; return false; }
  private boolean isSetBefore(Statement s, IVariableBinding v) { if (s.getParent() instanceof Block) for (Statement before = Code.before(s); before != null; before = Code.before(before)) if (isAll(before, v, false)) return true; return false; }
  /** Whether a statement always adds to the variable, or always sets it anew. */
  private boolean isAll(Statement s, IVariableBinding v, boolean adds) {
    if (s instanceof Block b) { for (Object item : b.statements()) if (isAll((Statement) item, v, adds)) return true; return false; } if (s instanceof IfStatement i) return i.getElseStatement() != null && isAll(i.getThenStatement(), v, adds) && isAll(i.getElseStatement(), v, adds);
    return Code.expression(s) instanceof Assignment a && v.equals(Code.own(a.getLeftHandSide())) && adds == (a.getOperator() != Assignment.Operator.ASSIGN || sums(a.getRightHandSide(), a.getLeftHandSide(), new ArrayList<>()) && isSum(a.getRightHandSide()));
  }
  /** Whether the loop needs the text itself in every round: then a builder would have to make it each time. */
  private boolean isPassed(ASTNode loop, Expression left, IVariableBinding v) {
    for (SimpleName use : Code.uses(loop, v)) {
      Expression e = Code.reference(use); if (Code.isWritten(use) || v.isField() && !ExpressionText.same(e, left)) continue; ASTNode at = Code.outmost(e), up = at.getParent(); while (up instanceof CastExpression || up instanceof ConditionalExpression c && c.getExpression() != at || up instanceof ParenthesizedExpression) { at = up; up = up.getParent(); }
      boolean taken = up instanceof Assignment a && a.getRightHandSide() == at || up instanceof MethodInvocation m && m.arguments().contains(at) || up instanceof ClassInstanceCreation c && c.arguments().contains(at); if (!taken) continue; boolean out = false;
      for (Statement s = Code.around(up, Statement.class); s != null && s != loop && !out; s = s.getParent() instanceof Statement next ? next : null) { out = s instanceof ReturnStatement || s instanceof ThrowStatement; for (Statement next = Code.after(s); next != null && !out; next = Code.after(next)) out = next instanceof ReturnStatement || next instanceof ThrowStatement || next instanceof BreakStatement b && target(b) == loop; } if (!out) return true;
    }
    return false;
  }
  private void builder(Report.Problem problem, Assignment n, IVariableBinding v) { if (!v.isField()) new ExpressionBuilder(r, texts, this).fix(problem, n, v, outer(n, v)); }
  /** The outmost loop that one builder can serve. */
  private ASTNode outer(Assignment n, IVariableBinding v) {
    ASTNode loop = Code.loop(n), made = r.unit.findDeclaringNode(v);
    for (ASTNode next = Code.loop(loop); next != null && !ExpressionValues.inside(made, next) && !isAppendedBefore((Statement) loop, v, next) && !isSetIn((Statement) loop, v, next) && !isPassed(next, n.getLeftHandSide(), v); next = Code.loop(loop)) loop = next; return loop;
  }
  private boolean isSetIn(Statement s, IVariableBinding v, ASTNode loop) { for (ASTNode at = s; at != loop; at = at.getParent()) if (at instanceof Statement own && isSetBefore(own, v)) return true; return false; }

  // ---- text blocks
  @Override public boolean visit(StringLiteral n) {
    if (!r.on(BLOCK) || r.level < 15 || Code.above(n) instanceof InfixExpression) return true; Report.Problem problem = r.add(BLOCK, n, "A text block shows this text as it is"); boolean on = r.on(BLOCK + ".mySuggestLiteralReplacement"); if (!on || breaks(List.of(n)) < 2) problem.offered(); block(problem, n, List.of(n)); return true;
  }
  private static int breaks(List<Expression> all) { int count = 0; for (Expression e : all) if ((e instanceof StringLiteral || e instanceof CharacterLiteral) && ExpressionText.value(e) instanceof String text) count += (int) text.chars().filter(c -> c == '\n').count(); return count; }
  private void blocks(InfixExpression n, List<Expression> all) {
    all = all.stream().map(e -> Code.bare(e) instanceof InfixExpression ? e : Code.bare(e)).toList(); boolean text = false; for (Expression e : all) { if (!(e instanceof StringLiteral || e instanceof NumberLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral)) return; text |= e instanceof StringLiteral; } if (!text) return;
    if (breaks(all) < 2 || texts.hasComment(n)) { block(r.add(BLOCK, n, "A text block shows this text as it is").offered(), n, all); return; }
    for (Expression e : all) { int at = written(e); if (at >= 0) { block(r.add(BLOCK, at, at + 2, "The lines of this text are easier to read in a text block"), n, all); return; } }
  }
  /** Where the first line break stands in the source of a literal, or -1. */
  private int written(Expression e) { String own = r.text(e); for (int i = 1; i < own.length() - 1; i++) if (own.charAt(i) == '\\') { if (own.charAt(i + 1) == 'n') return e.getStartPosition() + i; i++; } return -1; }
  private void block(Report.Problem problem, Expression n, List<Expression> all) {
    // Numbers in front are added up before the text begins.
    if (all.stream().anyMatch(e -> e instanceof NullLiteral) || all.size() > 1 && !(all.get(0) instanceof StringLiteral) && !(all.get(1) instanceof StringLiteral)) return; StringBuilder out = new StringBuilder();
    for (int i = 0; i < all.size(); i++) {
      Expression e = all.get(i); String own = r.text(e); own = e instanceof StringLiteral ? own.substring(1, own.length() - 1) : e instanceof CharacterLiteral ? own.substring(1, own.length() - 1).replace("\\'", "'") : String.valueOf(e.resolveConstantExpressionValue());
      for (int at = 0; at < own.length(); at++) { char c = own.charAt(at); if (c != '\\') { out.append(c); continue; } char next = own.charAt(++at); if (next == 'n') { spaces(out); out.append('\n'); } else if (next == '"') out.append('"'); else if (Character.digit(next, 8) < 0) out.append('\\').append(next); else {
        // Three digits, so that a digit of the next text stays a character of its own.
        int end = at + 1; while (end < own.length() && end - at < (next < '4' ? 3 : 2) && Character.digit(own.charAt(end), 8) >= 0) end++; String digits = own.substring(at, end); out.append('\\').append(end < own.length() || i + 1 == all.size() ? digits : "0".repeat(3 - digits.length()) + digits); at = end - 1; } }
      if (i + 1 < all.size() && !own.endsWith("\\n") && !r.text(all.get(i + 1)).startsWith("\"\\n") && r.text(Code.end(e), all.get(i + 1).getStartPosition()).contains("\n")) out.append("\\\n");
    }
    String text = out.toString(); if (all.size() > 1 && text.endsWith("\\\n") && isEmpty(all.get(all.size() - 1))) text = text.substring(0, text.length() - 2); out = new StringBuilder(text); spaces(out); text = out.toString().replace("\"\"\"", "\"\"\\\""); if (text.matches("(?s)(.*[^\\\\])?(\\\\\\\\)*\"")) text = text.substring(0, text.length() - 1) + "\\\"";
    // The end of the block keeps the space in front of the lines.
    if (!text.isBlank() && !text.endsWith("\n") && text.lines().filter(own -> !own.isBlank()).allMatch(own -> own.startsWith(" "))) text += "\\\n";
    Statement around = Code.around(n, Statement.class); String line = r.line(around == null ? n.getStartPosition() : around.getStartPosition()) + "        "; StringBuilder whole = new StringBuilder("\"\"\""); String[] lines = text.split("\n", -1);
    for (int i = 0; i < lines.length; i++) whole.append(lines[i].isEmpty() && i + 1 < lines.length ? line.replaceAll("[ \t]+$", "") : line).append(lines[i]); texts.put(problem, "Replace with text block", n, whole.append("\"\"\"").toString());
  }
  /** A space at the end of a line would get lost. */
  private static void spaces(StringBuilder out) { int at = out.length() - 1; if (at >= 0 && (out.charAt(at) == ' ' || out.charAt(at) == '\t')) out.replace(at, at + 1, out.charAt(at) == ' ' ? "\\s" : "\\t"); }
}
