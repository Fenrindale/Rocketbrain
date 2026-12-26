import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** What the checks about the way the code takes ask of a condition, a comment or the place of an expression. */
class FlowCode extends Common {
  final Report r; private final List<Comment> comments = new ArrayList<>();
  FlowCode(Report report) { r = report; for (Object item : r.unit.getCommentList()) comments.add((Comment) item); }

  String text(Expression e, int most) { return text(r, e, most); }

  /** The two operands of a chain that has no more. */
  static List<Expression> pair(Expression e, InfixExpression.Operator o) { List<Expression> all = is(Code.bare(e), o) ? operands((InfixExpression) Code.bare(e)) : List.of(); return all.size() == 2 ? all : null; }
  /** Whether an expression sets a variable. What the methods it calls do is another question. */
  static boolean sets(ASTNode e) {
    boolean[] set = { false }; e.accept(new ASTVisitor() {
      @Override public boolean visit(Assignment n) { set[0] = true; return false; } @Override public boolean visit(PostfixExpression n) { set[0] = true; return false; }
      @Override public boolean visit(PrefixExpression n) { set[0] |= n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT; return true; }
    }); return set[0];
  }

  private static final Map<String, String> OPPOSITE = Map.of("==", "!=", "!=", "==", "<", ">=", ">=", "<", ">", "<=", "<=", ">", "&&", "||", "||", "&&"), CALLS = Map.of("isPresent", "isEmpty", "isEmpty", "isPresent", "isNull", "nonNull", "nonNull", "isNull", "anyMatch", "noneMatch", "noneMatch", "anyMatch");
  static String opposite(InfixExpression.Operator o) { return OPPOSITE.get(o.toString()); }
  /** A part of the code, as it stands in the opposite of a condition: who moves that to another place may need other names. */
  String part(int from, int to) { return r.text(from, to); }
  private String part(ASTNode n) { return part(n.getStartPosition(), Code.end(n)); }
  /** The opposite of a condition, as short as it can be written. */
  String not(Expression e) {
    if (e instanceof ParenthesizedExpression p) return "(" + not(p.getExpression()) + ")"; if (Common.isNot(e)) return part(Code.bare(((PrefixExpression) e).getOperand()));
    if (e instanceof BooleanLiteral b) return b.booleanValue() ? "false" : "true"; if (e instanceof ConditionalExpression c) return part(c.getExpression()) + " ? " + not(c.getThenExpression()) + " : " + not(c.getElseExpression());
    if (e instanceof InfixExpression i && opposite(i.getOperator()) != null && (rank(i) != COMPARE || operands(i).stream().noneMatch(Common::isDecimal))) return not(operands(i), i.getOperator());
    if (e instanceof MethodInvocation m && isTwin(m)) return part(m.getStartPosition(), m.getName().getStartPosition()) + CALLS.get(m.getName().getIdentifier()) + part(Code.end(m.getName()), Code.end(m));
    return rank(e) > PREFIX ? "!(" + part(e) + ")" : "!" + part(e);
  }
  /** How tightly the opposite of a condition holds together. */
  static int opposed(Expression e) { return Common.isNot(e) ? rank(Code.bare(((PrefixExpression) e).getOperand())) : is(e, InfixExpression.Operator.CONDITIONAL_AND) ? OR : is(e, InfixExpression.Operator.CONDITIONAL_OR) ? AND : e instanceof ConditionalExpression ? CHOICE : PREFIX; }
  /** Where a word stands behind a place. */
  int word(int from, String word) { int at = r.text.indexOf(word, from); for (Comment in = comment(at); in != null; in = comment(at)) at = r.text.indexOf(word, Code.end(in)); return at; }
  /** The opposite of a chain, or of its beginning. */
  String not(List<Expression> all, InfixExpression.Operator operator) {
    if (all.size() == 1) return not(all.get(0)); boolean logical = rank(operator) >= AND, either = operator == InfixExpression.Operator.CONDITIONAL_OR; StringBuilder out = new StringBuilder(); int from = all.get(0).getStartPosition();
    for (Expression o : all) { out.append(joint(from, o.getStartPosition(), operator.toString())); String own = logical ? not(o) : part(o); out.append(logical && opposed(o) > (either ? AND : OR) ? "(" + own + ")" : own); from = Code.end(o); } return out.toString();
  }
  /** What stands between two operands, with the operator turned around. */
  private String joint(int from, int to, String operator) {
    String between = r.text(from, to); int at = -1; for (int next = between.indexOf(operator); next >= 0 && at < 0; next = between.indexOf(operator, next + 1)) if (comment(from + next) == null) at = next;
    return at < 0 ? between : between.substring(0, at) + OPPOSITE.get(operator) + between.substring(at + operator.length());
  }
  private Comment comment(int at) { for (Comment c : comments) if (c.getStartPosition() <= at && at < Code.end(c)) return c; return null; }
  private boolean isTwin(MethodInvocation m) {
    String name = m.getName().getIdentifier(); if (!CALLS.containsKey(name)) return false; IMethodBinding own = m.resolveMethodBinding(); if (own == null || m.getExpression() == null) return false; String in = Code.name(own.getDeclaringClass());
    return switch (name) { case "isPresent", "isEmpty" -> in.startsWith("java.util.Optional") && r.level >= 11; case "isNull", "nonNull" -> in.equals("java.util.Objects"); default -> in.startsWith("java.util.stream."); };
  }
  /** Whether one condition is always the opposite of another: "!x" and "x", or "a < b" and "a >= b". With NaN it isn't. */
  static boolean isOpposite(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); if (Common.isNot(a) || Common.isNot(b)) { Expression with = Common.isNot(a) ? a : b, other = with == a ? b : a, in = Code.bare(((PrefixExpression) with).getOperand()); return FlowSame.is(in, other); }
    if (!(a instanceof InfixExpression x) || !(b instanceof InfixExpression y) || rank(x) != EQUAL && rank(x) != COMPARE || opposite(x.getOperator()) == null || operands(x).size() > 2 || operands(y).size() > 2 || operands(x).stream().anyMatch(o -> Code.isFloating(Code.type(o)))) return false;
    String wanted = opposite(x.getOperator()); InfixExpression.Operator turned = rank(y) == COMPARE ? FlowSame.turned(y.getOperator()) : null; if (wanted.equals(y.getOperator().toString()) && FlowSame.is(x.getLeftOperand(), y.getLeftOperand()) && FlowSame.is(x.getRightOperand(), y.getRightOperand())) return true;
    return turned != null && wanted.equals(turned.toString()) && FlowSame.is(x.getLeftOperand(), y.getRightOperand()) && FlowSame.is(x.getRightOperand(), y.getLeftOperand());
  }

  /** The end of a statement, with the comments that stand behind it on its line. */
  int tail(ASTNode n) {
    int end = Code.end(n); for (Comment c : comments) { if (c.getStartPosition() < end) continue; String gap = r.text(end, c.getStartPosition()); if (!gap.isBlank() || gap.indexOf('\n') >= 0) break; end = Code.end(c); if (c.isLineComment()) break; } return end;
  }
  /** The comments of a range, without those in the parts that stay: each on a line of its own before the statement at a place. */
  String ahead(int at, int from, int to, int... kept) {
    StringBuilder out = new StringBuilder();
    for (Comment c : comments) { int start = c.getStartPosition(); if (start < from || Code.end(c) > to) continue; boolean stays = false; for (int i = 0; i + 1 < kept.length; i += 2) stays |= kept[i] <= start && Code.end(c) <= kept[i + 1]; if (!stays) out.append(r.text(c)).append(r.line(at)); } return out.toString();
  }
  String ahead(ASTNode old, ASTNode... kept) { int[] places = new int[kept.length * 2]; for (int i = 0; i < kept.length; i++) if (kept[i] != null) { places[2 * i] = kept[i].getStartPosition(); places[2 * i + 1] = Code.end(kept[i]); } return ahead(holder(old).getStartPosition(), old.getStartPosition(), Code.end(old), places); }
  /** A part of the text without its comments. */
  String plain(int from, int to) { StringBuilder out = new StringBuilder(); for (Comment one : comments) if (one.getStartPosition() >= from && Code.end(one) <= to) { out.append(r.text(from, one.getStartPosition())); from = Code.end(one); } return out.append(r.text(from, to)).toString(); }
  /** One more step of indentation, as the line at a place has it. */
  String step(int at) { return r.line(at).indexOf('\t') >= 0 ? "\t" : "    "; }
  /** A type as it stands in a declaration. Null when it has no name. */
  static String type(ITypeBinding t) {
    if (t == null || t.isAnonymous() || t.isIntersectionType() || t.isCapture() || t.isNullType() || t.isRecovered()) return null; if (t.isPrimitive() || t.isTypeVariable()) return t.getName(); if (t.isArray()) { String of = type(t.getComponentType()); return of == null ? null : of + "[]"; }
    if (t.isWildcardType()) { String bound = t.getBound() == null ? "" : type(t.getBound()); return bound == null ? null : t.getBound() == null ? "?" : (t.isUpperbound() ? "? extends " : "? super ") + bound; }
    ITypeBinding own = t.getErasure(); String name = own.isLocal() ? own.getName() : own.isMember() ? type(own.getDeclaringClass().getErasure()) + "." + own.getName() : own.getQualifiedName().startsWith("java.lang.") ? own.getName() : "~" + own.getQualifiedName(); if (!t.isParameterizedType()) return name;
    StringBuilder all = new StringBuilder(); for (ITypeBinding one : t.getTypeArguments()) { String text = type(one); if (text == null) return null; all.append(all.isEmpty() ? "" : ", ").append(text); } return name + "<" + all + ">";
  }
  /** Whether code behind a condition uses a variable that "x instanceof T t" makes in it. */
  static boolean isNeeded(Expression condition) {
    boolean[] found = { false }; condition.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { if (s.isDeclaration() && Code.variable(s) != null && Code.around(s, LambdaExpression.class) == Code.around(condition, LambdaExpression.class)) for (SimpleName use : Code.uses(Code.around(condition, BodyDeclaration.class), Code.variable(s))) found[0] |= use.getStartPosition() > Code.end(condition); return false; } }); return found[0];
  }
  /** Whether a condition gives a name to what it has asked for: "x instanceof T t". */
  static boolean binds(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof PatternInstanceofExpression; } }); return found[0]; }
  /** Whether a statement stands among others: a second one can stand beside it. */
  static boolean isListed(Statement s) { ASTNode up = s.getParent(); return up instanceof Block || (up instanceof SwitchStatement || up instanceof SwitchExpression) && !isRule(s); }
  /** Whether a statement stands behind "case … ->". */
  static boolean isRule(Statement s) { List<?> all = s.getParent() instanceof SwitchStatement w ? w.statements() : s.getParent() instanceof SwitchExpression e ? e.statements() : List.of(); int at = all.indexOf(s); return at > 0 && all.get(at - 1) instanceof SwitchCase k && k.isSwitchLabeledRule(); }
  /** The statement or the member that a node stands in. */
  static ASTNode holder(ASTNode n) { while (n.getParent() != null && !(n instanceof Statement && !(n.getParent() instanceof LambdaExpression)) && !(n instanceof BodyDeclaration)) n = n.getParent(); return n; }
  /** Replaces an expression. Comments that stand in none of the parts that stay move before the statement. */
  Report.Problem swap(Report.Problem p, String name, ASTNode old, String text, ASTNode... kept) {
    String before = ahead(old, kept); int start = holder(old).getStartPosition(); if (before.isEmpty() || start == old.getStartPosition()) return p.fix(name, old, before + text); return p.fix(name, start, start, before).fix(name, old, text);
  }
}
