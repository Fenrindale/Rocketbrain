import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** What the checks for code that says something twice ask of an expression, and how they write a shorter one. */
final class RedundancyCode extends Common {
  final Report r; private List<Comment> comments;
  RedundancyCode(Report report) { r = report; }

  String text(Expression e, int most) { return text(r, e, most); }
  /** The text of an expression that comes to stand in the place of another. */
  String in(ASTNode old, Expression e) { e = Code.bare(e); return e instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS && old.getParent() instanceof InfixExpression up && up.getOperator() == i.getOperator() && Code.isString(operands(i).get(0)) ? r.text(e) : wrapped(old, rank(e), r.text(e)); }

  private static final Map<InfixExpression.Operator, String> OPPOSITES = Map.of(InfixExpression.Operator.EQUALS, "!=", InfixExpression.Operator.NOT_EQUALS, "==", InfixExpression.Operator.LESS, ">=", InfixExpression.Operator.GREATER_EQUALS, "<", InfixExpression.Operator.GREATER, "<=", InfixExpression.Operator.LESS_EQUALS, ">");
  /** The opposite of a condition. */
  String not(Expression e) {
    e = Code.bare(e); if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return r.text(Code.bare(p.getOperand())); if (e instanceof BooleanLiteral b) return String.valueOf(!b.booleanValue()); if (!(e instanceof InfixExpression i)) return "!" + text(e, PREFIX);
    boolean and = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; if (and || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) { List<String> all = new ArrayList<>(); for (Expression one : operands(i)) { String text = not(one); all.add(!and && Code.bare(one) instanceof InfixExpression in && in.getOperator() == InfixExpression.Operator.CONDITIONAL_AND ? "(" + text + ")" : text); } return String.join(and ? " || " : " && ", all); }
    // With NaN, neither a < b nor a >= b is true.
    String to = i.hasExtendedOperands() ? null : OPPOSITES.get(i.getOperator()); if (to == null || rank(i) == COMPARE && (Code.isFloating(Code.type(i.getLeftOperand())) || Code.isFloating(Code.type(i.getRightOperand())))) return "!" + text(e, PREFIX); return r.text(i.getLeftOperand()) + " " + to + " " + r.text(i.getRightOperand());
  }

  /** All operands of a chain, or the one expression that is none. */
  static List<Expression> operands(Expression e, InfixExpression.Operator o) { return Code.bare(e) instanceof InfixExpression i && i.getOperator() == o ? operands(i) : List.of(e); }
  /** Whether two pieces of code mean the same: "this.a" and "a", with or without parentheses. */
  static boolean same(ASTNode a, ASTNode b) {
    if (a instanceof Expression x) a = Code.bare(x); if (b instanceof Expression y) b = Code.bare(y); if (a == null || b == null) return a == b; if (a instanceof ThisExpression x && b instanceof ThisExpression y) return Code.type(x) != null && Code.type(x).isEqualTo(Code.type(y));
    if (a instanceof FieldAccess != b instanceof FieldAccess) { if (a instanceof QualifiedName) return same(b, a); if (a instanceof FieldAccess f && b instanceof QualifiedName q) return f.resolveFieldBinding() != null && f.resolveFieldBinding().isEqualTo(q.resolveBinding()) && same(f.getExpression(), q.getQualifier()); return a instanceof Expression x && b instanceof Expression y && Code.own(x) != null && Code.own(x).isEqualTo(Code.own(y)); }
    if (a.getNodeType() != b.getNodeType()) return a instanceof Name x && b instanceof Name y && x.resolveBinding() instanceof IVariableBinding v && Modifier.isStatic(v.getModifiers()) && v.isEqualTo(y.resolveBinding()); if (a instanceof MethodInvocation x && b instanceof MethodInvocation y && (x.getExpression() == null || y.getExpression() == null)) { IMethodBinding own = x.resolveMethodBinding(), other = y.resolveMethodBinding(); return own != null && other != null && own.getMethodDeclaration().isEqualTo(other.getMethodDeclaration()) && (x.getExpression() == y.getExpression() || Modifier.isStatic(own.getModifiers()) || isThis(x) && isThis(y)) && same(x.arguments(), y.arguments()); }
    for (Object item : a.structuralPropertiesForType()) {
      StructuralPropertyDescriptor p = (StructuralPropertyDescriptor) item; Object x = a.getStructuralProperty(p), y = b.getStructuralProperty(p);
      if (p.isSimpleProperty() ? !java.util.Objects.equals(x, y) : p.isChildProperty() ? !same((ASTNode) x, (ASTNode) y) : !same((List<?>) x, (List<?>) y)) return false;
    }
    return true;
  }
  private static boolean isThis(MethodInvocation m) { return m.getExpression() == null || Code.bare(m.getExpression()) instanceof ThisExpression; }
  static boolean same(List<?> a, List<?> b) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!same((ASTNode) a.get(i), (ASTNode) b.get(i))) return false; return true; }

  /** The name of Map.Entry in this file. */
  String entry() { for (Object item : r.unit.imports()) if (item instanceof ImportDeclaration i && !i.isStatic() && i.getName().getFullyQualifiedName().equals(i.isOnDemand() ? "java.util.Map" : "java.util.Map.Entry")) return "Entry"; return "~java.util.Map.Entry"; }
  static String name(ASTNode call) { return call instanceof MethodInvocation m ? m.getName().getIdentifier() : ""; }
  /** The name of a type as a message or a fix names it. */
  static String simple(ITypeBinding t) { return t == null ? "?" : t.isArray() ? simple(t.getElementType()) + "[]".repeat(t.getDimensions()) : t.getErasure().getName(); }
  static ITypeBinding owner(MethodInvocation m) { IMethodBinding b = m.resolveMethodBinding(); return b == null ? null : b.getDeclaringClass(); }
  /** Whether a call is one of a static method of that class with so many arguments. */
  static boolean isStatic(Expression e, String type, String name, int arguments) {
    if (!(Code.bare(e) instanceof MethodInvocation m) || !name(m).equals(name) || arguments >= 0 && m.arguments().size() != arguments) return false; IMethodBinding b = m.resolveMethodBinding();
    return b != null && Modifier.isStatic(b.getModifiers()) && Code.is(b.getDeclaringClass(), type);
  }
  static List<Expression> arguments(MethodInvocation m) { List<Expression> all = new ArrayList<>(); for (Object item : m.arguments()) all.add((Expression) item); return all; }

  /** Takes a call out of a chain: "a.b().c()" becomes "a.c()". */
  void cut(Report.Problem problem, String title, MethodInvocation call) { swap(problem, title, call, Code.end(call.getExpression()), Code.end(call), ""); }
  /** Puts a text in the place of a node. Comments in it that no kept part holds move to the line above the statement. */
  Report.Problem swap(Report.Problem problem, String title, ASTNode old, String text, ASTNode... kept) { return swap(problem, title, old, old.getStartPosition(), Code.end(old), text, kept); }
  Report.Problem swap(Report.Problem problem, String title, ASTNode at, int from, int to, String text, ASTNode... kept) {
    StringBuilder lost = new StringBuilder(); ASTNode above = at; while (above.getParent() != null && !(above instanceof BodyDeclaration) && !(above instanceof Statement && (above.getParent() instanceof Block || above.getParent() instanceof SwitchStatement || above.getParent() instanceof SwitchExpression))) above = above.getParent();
    for (Comment c : comments(from, to)) if (!holds(kept, c)) lost.append(r.text(c)).append(r.line(above.getStartPosition()));
    if (!lost.isEmpty()) problem.fix(title, above.getStartPosition(), above.getStartPosition(), lost.toString()); return problem.fix(title, from, to, apart(from, to, text));
  }
  /** A text with a blank where it would grow together with what stands beside it: "return(a)", "-(-a)". */
  private String apart(int from, int to, String text) {
    if (text.isEmpty()) return text; char before = from == 0 ? ' ' : r.text.charAt(from - 1), first = text.charAt(0), after = to == r.text.length() ? ' ' : r.text.charAt(to);
    return (Character.isJavaIdentifierPart(before) && Character.isJavaIdentifierPart(first) || before == first && "+-".indexOf(first) >= 0 ? " " : "") + text + (Character.isJavaIdentifierPart(text.charAt(text.length() - 1)) && Character.isJavaIdentifierPart(after) ? " " : "");
  }
  private List<Comment> comments(int from, int to) { if (comments == null) { comments = new ArrayList<>(); for (Object item : r.unit.getCommentList()) comments.add((Comment) item); } return comments.stream().filter(c -> c.getStartPosition() >= from && Code.end(c) <= to).toList(); }
  private static boolean holds(ASTNode[] kept, Comment c) { for (ASTNode one : kept) if (one != null && one.getStartPosition() <= c.getStartPosition() && Code.end(one) >= Code.end(c)) return true; return false; }
  /** The place of a statement with the line it fills, so that taking it out leaves no empty line, or with the blanks before it. */
  int[] line(int from, int to) {
    int start = from, end = to; while (start > 0 && " \t".indexOf(r.text.charAt(start - 1)) >= 0) start--; while (end < r.text.length() && " \t".indexOf(r.text.charAt(end)) >= 0) end++;
    boolean opens = start == 0 || r.text.charAt(start - 1) == '\n', closes = end == r.text.length() || r.text.charAt(end) == '\n' || r.text.charAt(end) == '\r';
    if (!opens) return new int[] { start, to }; if (!closes) return new int[] { from, to }; if (end < r.text.length() && r.text.charAt(end) == '\r') end++; if (end < r.text.length()) end++; return new int[] { start, end };
  }
  /** Takes code out, with its comments and the line it fills. */
  void take(Report.Problem problem, String title, int from, int to) { int[] place = line(from, to); problem.fix(title, place[0], place[1], ""); }
  /** Takes statements out; the comments in them stay, but for those of the parts that stand somewhere else now. */
  void remove(Report.Problem problem, String title, int from, int to, ASTNode... kept) {
    StringBuilder left = new StringBuilder(); List<Comment> all = comments(from, to).stream().filter(c -> !holds(kept, c)).toList(); for (Comment c : all) left.append(left.isEmpty() ? "" : r.line(from)).append(r.text(c)); if (!all.isEmpty()) problem.fix(title, from, to, left + (all.get(all.size() - 1) instanceof LineComment ? r.line(from) : "")); else take(problem, title, from, to);
  }
  /** Where the brackets of a call open, behind its name or its type. */
  int opens(int at) { while (r.text.charAt(at) != '(') { int here = at; at = comments(at, r.text.length()).stream().filter(c -> c.getStartPosition() == here).mapToInt(Code::end).findFirst().orElse(at + 1); } return at; }
}
