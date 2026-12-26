import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Text around statements: comments that belong to them, lines and indentation, for the inspections of LayoutChecks. */
final class LayoutHelp {
  final Report r; final String text, end; private final List<Comment> comments = new ArrayList<>();
  LayoutHelp(Report report) { r = report; text = r.text; end = text.contains("\r\n") ? "\r\n" : "\n"; for (Object item : r.unit.getCommentList()) comments.add((Comment) item); comments.sort(Comparator.comparingInt(ASTNode::getStartPosition)); }

  /** The first comment that begins at a place or behind it. */
  private int from(int place) { int low = 0, high = comments.size(); while (low < high) { int mid = (low + high) / 2; if (comments.get(mid).getStartPosition() < place) low = mid + 1; else high = mid; } return low; }
  List<Comment> comments(int from, int to) { List<Comment> found = new ArrayList<>(); for (int at = from(from); at < comments.size() && Code.end(comments.get(at)) <= to; at++) found.add(comments.get(at)); return found; }
  /** The comments of a range that no part of it holds that stays. */
  List<Comment> lost(int from, int to, int... kept) { List<Comment> found = comments(from, to); found.removeIf(c -> { for (int i = 0; i < kept.length; i += 2) if (c.getStartPosition() >= kept[i] && Code.end(c) <= kept[i + 1]) return true; return false; }); return found; }
  /** The end of a statement with the comments that follow it in its line. */
  int end(ASTNode n) { return end(Code.end(n)); }
  int end(int place) {
    int last = place, at = place;
    for (int next = from(place); ; next++) { while (at < text.length() && (text.charAt(at) == ' ' || text.charAt(at) == '\t')) at++; if (next >= comments.size() || comments.get(next) instanceof Javadoc || comments.get(next).getStartPosition() != at) return last; last = at = Code.end(comments.get(next)); if (comments.get(next).isLineComment()) return last; }
  }
  /** Where a member begins with the comments right above it, or a name in its list. */
  int start(ASTNode n) { int at = n.getStartPosition(); for (int i = from(at) - 1; i >= 0; i--) { Comment c = comments.get(i); int from = c.getStartPosition(); if (!isBlank(Code.end(c), at) || breaks(Code.end(c), at) && text.indexOf('\n', text.indexOf('\n', Code.end(c)) + 1) < at && text.indexOf('\n', text.indexOf('\n', Code.end(c)) + 1) >= 0 || !startsLine(from)) break; at = from; } return at; }
  /** The place behind blanks, line breaks and comments. */
  int skip(int place) { int at = place; for (int next = from(place); ; ) { while (at < text.length() && Character.isWhitespace(text.charAt(at))) at++; if (next < comments.size() && comments.get(next).getStartPosition() == at) at = Code.end(comments.get(next++)); else return at; } }
  /** Where a sign or a word stands next, outside of comments. */
  int find(String sign, int place) { int at = skip(place); while (at < text.length() && !text.startsWith(sign, at)) at = skip(at + 1); return at; }

  boolean isBlank(int from, int to) { for (int at = from; at < to; at++) if (!Character.isWhitespace(text.charAt(at))) return false; return true; }
  boolean breaks(int from, int to) { int at = text.indexOf('\n', from); return at >= 0 && at < to; }
  int lineStart(int place) { return text.lastIndexOf('\n', place - 1) + 1; }
  boolean startsLine(int place) { return isBlank(lineStart(place), place); }
  boolean endsLine(int place) { int to = text.indexOf('\n', place); return isBlank(place, to < 0 ? text.length() : to); }
  String indent(int place) { return Common.indent(r, place); }
  String indent(ASTNode n) { return indent(n.getStartPosition()); }
  String line(ASTNode n) { return end + indent(n); }
  String step() { return Common.step(r); }
  /** The text of a place for a line with another indentation. */
  String moved(int from, int to, String indent) { return Intentions.moved(text.substring(from, to), indent(from), indent); }
  String moved(ASTNode n, String indent) { return moved(n.getStartPosition(), Code.end(n), indent); }
  String block(String code, String indent) { return Common.block(r, code, indent); }
  /** Whether a place stands directly behind a line comment: only another line can follow. */
  boolean isOpen(int place) { int at = from(place); return at > 0 && comments.get(at - 1).isLineComment() && Code.end(comments.get(at - 1)) == place; }

  /** Comments that would go with a changed text move in front of the statement. */
  void before(Report.Problem p, String name, ASTNode at, List<Comment> lost) { if (!lost.isEmpty()) p.fix(name, at.getStartPosition(), at.getStartPosition(), before(at, lost)); }
  String before(ASTNode at, List<Comment> lost) {
    StringBuilder out = new StringBuilder(); boolean own = at instanceof Statement && !(at.getParent() instanceof LambdaExpression) && (at.getParent() instanceof Block || at.getParent() instanceof SwitchStatement || at.getParent() instanceof SwitchExpression || at.getParent() instanceof LabeledStatement);
    for (Comment c : lost) out.append(r.text(c)).append(own || c.isLineComment() ? line(at) : " "); return out.toString();
  }
  /** The statement whose line comments of an expression go to: the outermost one that has the others as its only code. */
  static ASTNode anchor(ASTNode n) {
    ASTNode at = n; while (at != null && !(at instanceof Statement) && !(at instanceof FieldDeclaration) && !(at.getParent() instanceof LambdaExpression l && l.getBody() == at)) at = at.getParent();
    if (at == null) return n; ASTNode up = at.getParent(); return at instanceof Statement && !(at instanceof Block) && (up instanceof IfStatement || Code.isLoop(up)) ? up : at;
  }

  /** Whether two expressions always name the same variable or value: x and this.x, A.x and x of the class A, a[i + 1] and a[1 + i]. */
  static boolean same(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); IVariableBinding v = Code.variable(a), w = Code.variable(b);
    if (v != null && w != null) {
      if (!v.isEqualTo(w)) return false; if (!v.isField() || Modifier.isStatic(v.getModifiers())) return true; return isOneOwner(owner(a), owner(b));
    }
    if (a instanceof ArrayAccess x && b instanceof ArrayAccess y) return same(x.getArray(), y.getArray()) && same(x.getIndex(), y.getIndex()); if (a instanceof InfixExpression x && b instanceof InfixExpression y) return same(x, y);
    if (a instanceof CastExpression x && b instanceof CastExpression y) return Code.same(x.getType(), y.getType()) && same(x.getExpression(), y.getExpression()); if (a instanceof PrefixExpression x && b instanceof PrefixExpression y) return x.getOperator() == y.getOperator() && same(x.getOperand(), y.getOperand());
    if (a instanceof ConditionalExpression x && b instanceof ConditionalExpression y) return same(x.getExpression(), y.getExpression()) && same(x.getThenExpression(), y.getThenExpression()) && same(x.getElseExpression(), y.getElseExpression()); if (a instanceof NumberLiteral && b instanceof NumberLiteral) return a.resolveConstantExpressionValue() != null && a.resolveConstantExpressionValue().equals(b.resolveConstantExpressionValue());
    if (a instanceof MethodInvocation x && b instanceof MethodInvocation y && x.resolveMethodBinding() != null && x.typeArguments().isEmpty() && y.typeArguments().isEmpty()) return x.resolveMethodBinding().isEqualTo(y.resolveMethodBinding()) && (Modifier.isStatic(x.resolveMethodBinding().getModifiers()) || isOneOwner(owner(a), owner(b))) && same(x.arguments(), y.arguments()); return Code.same(a, b);
  }
  private static boolean same(List<?> a, List<?> b) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!same((Expression) a.get(i), (Expression) b.get(i))) return false; return true; }
  private static boolean same(InfixExpression a, InfixExpression b) {
    String sign = a.getOperator().toString(), other = b.getOperator().toString(); Expression p = a.getLeftOperand(), q = a.getRightOperand(), v = b.getLeftOperand(), w = b.getRightOperand(); if (sign.equals(other) && same(p, v) && same(q, w) && same(a.extendedOperands(), b.extendedOperands())) return true;
    if (!a.extendedOperands().isEmpty() || !b.extendedOperands().isEmpty() || !(sign.equals("+") ? Code.type(a) != null && Code.type(a).isPrimitive() : sign.matches("[*&|^]|[=!]=|[<>]=?"))) return false; return other.equals(switch (sign) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> sign; }) && same(p, w) && same(q, v);
  }
  /** What a member is taken from: a value, or the class whose object is meant, written or not. */
  private static Object owner(Expression e) {
    Expression own = e instanceof FieldAccess f ? Code.bare(f.getExpression()) : e instanceof QualifiedName q ? q.getQualifier() : e instanceof MethodInvocation m ? Code.bare(m.getExpression()) : null; if (own != null && !(own instanceof ThisExpression)) return own;
    if (own instanceof ThisExpression t && t.getQualifier() != null) return t.getQualifier().resolveBinding(); ITypeBinding in = LayoutLambdas.around(e); if (own != null) return in; ITypeBinding from = e instanceof MethodInvocation m ? m.resolveMethodBinding().getDeclaringClass() : Code.variable(e).getDeclaringClass();
    while (in != null && !LayoutTypes.isBelow(in, from)) in = in.getDeclaringClass(); return in;
  }
  private static boolean isOneOwner(Object a, Object b) { return a instanceof Expression x && b instanceof Expression y ? same(x, y) : a instanceof ITypeBinding t && b instanceof ITypeBinding o && t.getErasure().isEqualTo(o.getErasure()); }

  /** The words in front of a declaration's names, with the type of one of them: "final int[]". */
  String head(List<?> modifiers, Type type, VariableDeclaration v) { String before = modifiers.isEmpty() ? "" : text.substring(((ASTNode) modifiers.get(0)).getStartPosition(), type.getStartPosition()); return before + r.text(type) + dims(v); }
  private String dims(VariableDeclaration v) { StringBuilder out = new StringBuilder(); for (Object d : v.extraDimensions()) out.append(r.text((ASTNode) d)); return out.toString(); }
  /** A variable without the brackets behind its name. */
  String declared(VariableDeclaration v) { return v.extraDimensions().isEmpty() ? r.text(v) : v.getName().getIdentifier() + text.substring(Code.end((ASTNode) v.extraDimensions().get(v.extraDimensions().size() - 1)), Code.end(v)); }
}
