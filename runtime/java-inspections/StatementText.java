import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** What the inspections of statements need to compare code and to write it: opposite conditions, indentation, the comments of code that goes. */
final class StatementText {
  final Report r; final String end; private Comment[] comments;
  StatementText(Report report) { r = report; end = r.text.contains("\r\n") ? "\r\n" : "\n"; }

  // ---- places
  String text(ASTNode n) { return r.text(n); }
  String bare(Expression e) { return r.text(Code.bare(e)); }
  String indent(int place) { return Common.indent(r, place); }
  String indent(ASTNode n) { return indent(n.getStartPosition()); }
  static boolean isBlank(char c) { return c == ' ' || c == '\t'; }
  String step() { return Common.step(r); }
  /** The start of the line when nothing stands before a place, otherwise the place. */
  int lineStart(int at) { int from = at; while (from > 0 && isBlank(r.text.charAt(from - 1))) from--; return from == 0 || r.text.charAt(from - 1) == '\n' ? from : at; }
  /** The start of the next line when nothing follows a place, otherwise the place. */
  int lineEnd(int at) { int to = at; while (to < r.text.length() && isBlank(r.text.charAt(to))) to++; return r.text.startsWith("\r\n", to) ? to + 2 : r.text.startsWith("\n", to) ? to + 1 : at; }
  void remove(Report.Problem p, String title, int from, int to) { Report.Edit e = without(from, to); p.fix(title, e.start(), e.end(), ""); }
  void remove(Report.Problem p, String title, ASTNode n) { remove(p, title, n.getStartPosition(), Code.end(n)); }

  /** Takes one part out of a list with commas, or the whole when nothing else stands in it. */
  void unlist(Report.Problem p, String title, List<?> all, ASTNode one, ASTNode whole) {
    int at = all.indexOf(one); if (all.size() == 1) p.fix(title, whole, ""); else if (at == 0) p.fix(title, one.getStartPosition(), ((ASTNode) all.get(1)).getStartPosition(), ""); else p.fix(title, Code.end((ASTNode) all.get(at - 1)), Code.end(one), "");
  }
  /** Takes the declaration of a variable away, also from the head of a "for". Its comments stay. */
  void undeclare(Report.Problem p, String title, VariableDeclarationFragment f) {
    if (!(f.getParent() instanceof VariableDeclarationStatement s)) { unlist(p, title, ((VariableDeclarationExpression) f.getParent()).fragments(), f, f.getParent()); return; } if (s.fragments().size() > 1) { unlist(p, title, s.fragments(), f, s); return; }
    leave(p, title, s, saved(s.getStartPosition(), Code.end(s), indent(s)));
  }
  /** Leaves only these comments of a statement. */
  void leave(Report.Problem p, String title, ASTNode n, String words) { if (words.isBlank()) remove(p, title, n); else p.fix(title, n, ended(words, Code.end(n), indent(n))); }
  /** Comments that end in front of a place: when the last one is a "//", what follows there goes on in a new line. */
  String ended(String words, int at, String indent) { words = words.stripTrailing(); return words.startsWith("//", words.lastIndexOf('\n') + 1 + indent.length()) || words.startsWith("//", words.lastIndexOf('\n') + 1) ? words + (lineEnd(at) == at ? end + indent.substring(Math.min(indent.length(), blanks(at))) : "") : words; }
  private int blanks(int at) { int to = at; while (to < r.text.length() && isBlank(r.text.charAt(to))) to++; return to - at; }

  // ---- comments
  /** The comments between two places. */
  List<Comment> comments(int from, int to) {
    if (comments == null) comments = ((List<?>) r.unit.getCommentList()).toArray(new Comment[0]); int low = 0, high = comments.length; while (low < high) { int middle = (low + high) >>> 1; if (comments[middle].getStartPosition() < from) low = middle + 1; else high = middle; }
    List<Comment> found = new ArrayList<>(); for (; low < comments.length && comments[low].getStartPosition() < to; low++) if (Code.end(comments[low]) <= to) found.add(comments[low]); return found;
  }
  boolean hasComment(int from, int to) { return !comments(from, to).isEmpty(); }
  boolean hasComment(ASTNode n) { return hasComment(n.getStartPosition(), Code.end(n)); }
  /** The comments between two places that don't stand in code that stays: each on a line of its own, for the lines before that code. */
  String saved(int from, int to, String indent, int... stay) {
    StringBuilder out = new StringBuilder(); for (Comment c : comments(from, to)) { boolean stays = false; for (int i = 0; i + 1 < stay.length; i += 2) stays |= c.getStartPosition() >= stay[i] && Code.end(c) <= stay[i + 1]; if (!stays) out.append(text(c)).append(end).append(indent); } return out.toString();
  }
  /** The same for code that goes on in the line: only behind a "//" it takes the next one. */
  String beside(int from, int to) { StringBuilder out = new StringBuilder(); for (Comment c : comments(from, to)) out.append(text(c)).append(c.isLineComment() ? end + indent(from) + step() : " "); return out.toString(); }
  /** The place of a sign behind another place, but not in a comment. */
  int find(char sign, int from) { for (int at = from; at < r.text.length(); at++) { if (r.text.charAt(at) == sign) return at; if (r.text.charAt(at) == '/') { List<Comment> next = comments(at, r.text.length()); if (!next.isEmpty() && next.get(0).getStartPosition() == at) at = Code.end(next.get(0)) - 1; } } return -1; }
  /** The text in front of a place without the blanks there; behind a "//" a new line has to follow. */
  String before(int from, int to, String indent) { String text = r.text(from, to).stripTrailing(); List<Comment> all = comments(from, to); return !all.isEmpty() && all.get(all.size() - 1).isLineComment() && Code.end(all.get(all.size() - 1)) >= from + text.length() ? text + end + indent : text; }
  /** The end of a statement with the comment behind it on the same line. */
  int behind(ASTNode n) { int at = Code.end(n); for (int to = at; to < r.text.length(); to++) { char c = r.text.charAt(to); if (isBlank(c)) continue; if (c != '/') break; List<Comment> next = comments(to, r.text.length()); if (next.isEmpty() || next.get(0).getStartPosition() != to || r.text(next.get(0)).contains("\n")) break; at = Code.end(next.get(0)); to = at - 1; } return at; }

  /** The place behind the last ")" before a statement. */
  int closing(int from, int to) { List<Comment> all = comments(from, to); for (int at = to - 1; at > from; at--) { int here = at; Comment in = all.stream().filter(c -> c.getStartPosition() <= here && here < Code.end(c)).findFirst().orElse(null); if (in != null) at = in.getStartPosition(); else if (r.text.charAt(at) == ')') return at + 1; } return to; }

  static boolean isListed(Statement s) { return s.getParent() instanceof Block || s.getParent() instanceof SwitchStatement; }
  /** The only statement of a branch, with or without braces. */
  static Statement single(Statement s) { if (!(s instanceof Block b)) return s; return b.statements().size() == 1 ? (Statement) b.statements().get(0) : null; }
  /** Puts other code in the place of a statement; the comments of the old code stand above it. */
  void replace(Report.Problem p, String title, Statement n, String code) { replace(p, title, n, n, code); }
  void replace(Report.Problem p, String title, Statement from, Statement to, String code) {
    boolean open = isListed(from); int end = open ? behind(to) : Code.end(to); String in = indent(from), words = saved(from.getStartPosition(), end, open ? in : in + step()); p.fix(title, from.getStartPosition(), end, words.isEmpty() || open ? words + code : block(words + code, in));
  }
  /** Lines that stood at one indentation, for another. */
  String moved(ASTNode n, String to) { return Intentions.moved(text(n), indent(n), to); }
  /** The text of statements that follow each other, with the comments among them, for lines with another indentation. */
  String moved(int from, int to, String indent) { return Intentions.moved(r.text(from, to), indent(from), indent); }
  /** What stands in the braces of a branch, or the branch itself. */
  String inside(Statement s, String indent) {
    if (!(s instanceof Block b)) return moved(s, indent);
    int from = b.getStartPosition() + 1, to = Code.end(b) - 1; while (from < to && Character.isWhitespace(r.text.charAt(from))) from++; while (to > from && Character.isWhitespace(r.text.charAt(to - 1))) to--; return moved(from, to, indent);
  }
  String block(String code, String indent) { return Common.block(r, code, indent); }
  /** The statement that runs next when a statement ends, also behind the braces and branches around it. */
  static Statement next(Statement s) {
    for (Statement at = s; ; ) { Statement next = Code.after(at); if (next != null) return next instanceof SwitchCase ? null : next; if (at.getParent() instanceof Block b && (b.getParent() instanceof Block || b.getParent() instanceof IfStatement)) at = b; else if (at.getParent() instanceof IfStatement i) at = i; else return null; }
  }

  // ---- expressions
  /** Whether a name stands for this one. The binding of a variable with an unknown type can't be compared with nothing. */
  static boolean is(IBinding own, IBinding other) { return other != null && own.isEqualTo(other); }
  /** Whether two pieces of code say the same: "this." and parentheses don't matter, nor the order of a + b or a == b. */
  static boolean alike(ASTNode a, ASTNode b) { return ALIKE.same(a, b); }
  private static final Alike ALIKE = new Alike();
  static class Alike {
    /** Without parentheses, and without the braces around a single statement. */
    private static ASTNode plain(ASTNode n) { while (true) if (n instanceof ParenthesizedExpression p) n = p.getExpression(); else if (n instanceof Block b && b.statements().size() == 1) n = (ASTNode) b.statements().get(0); else if (n instanceof ExpressionStatement s) n = s.getExpression(); else if (n instanceof YieldStatement s && s.isImplicit()) n = s.getExpression(); else return n; }
    static boolean isOwn(Expression e) { return e == null || Code.bare(e) instanceof ThisExpression t && (t.getQualifier() == null || Common.owner(t) instanceof ITypeBinding own && t.getQualifier().resolveBinding() instanceof ITypeBinding in && in.getErasure().isEqualTo(own.getErasure())); }
    static Expression owner(ASTNode n) { return n instanceof QualifiedName q ? q.getQualifier() : n instanceof FieldAccess f && !isOwn(f.getExpression()) ? f.getExpression() : null; }
    /** Whether two names stand for the same variable. */
    boolean isSame(IBinding a, IBinding b) { return a.isEqualTo(b); }
    private static Object value(ASTNode n) { return n instanceof NumberLiteral || n instanceof StringLiteral || n instanceof TextBlock || n instanceof CharacterLiteral ? ((Expression) n).resolveConstantExpressionValue() : null; }
    /** What a lambda gives: the expression, also when it stands in braces. */
    private static ASTNode result(ASTNode body) { body = plain(body); return body instanceof ReturnStatement s && s.getExpression() != null ? s.getExpression() : body; }
    private static List<Expression> labels(SwitchCase c) { @SuppressWarnings("unchecked") List<Expression> all = c.expressions(); return all; }
    boolean same(ASTNode a, ASTNode b) {
      a = plain(a); b = plain(b); if (a == null || b == null) return a == b; SimpleName x = Common.named(a), y = Common.named(b);
      if (x != null && y != null && x.resolveBinding() instanceof IVariableBinding v && y.resolveBinding() instanceof IVariableBinding w && !x.isDeclaration() && !y.isDeclaration()) return isSame(v, w) && (Modifier.isStatic(v.getModifiers()) || (owner(a) == null ? owner(b) == null : owner(b) != null && same(owner(a), owner(b))));
      if (x != null && y != null && x.resolveBinding() instanceof ITypeBinding v && y.resolveBinding() instanceof ITypeBinding w && !x.isDeclaration() && !y.isDeclaration()) return v.isEqualTo(w);
      if (value(a) != null) return value(a).equals(value(b)); if (a.getNodeType() != b.getNodeType()) return false; if (a instanceof Type t && !(t instanceof UnionType) && t.resolveBinding() != null && ((Type) b).resolveBinding() != null) return is(t.resolveBinding(), ((Type) b).resolveBinding());
      if (a instanceof LabeledStatement l) return same(l.getBody(), ((LabeledStatement) b).getBody()); if (a instanceof BreakStatement || a instanceof ContinueStatement) return StatementFlow.target((Statement) a) == StatementFlow.target((Statement) b);
      if (a instanceof LambdaExpression l && b instanceof LambdaExpression m) { if (l.parameters().size() != m.parameters().size()) return false; for (int i = 0; i < l.parameters().size(); i++) if (!isTyped((VariableDeclaration) l.parameters().get(i), (VariableDeclaration) m.parameters().get(i))) return false; return same(result(l.getBody()), result(m.getBody())); }
      if (a instanceof CastExpression c && (Code.bare(c.getExpression()) instanceof LambdaExpression || Code.bare(c.getExpression()) instanceof MethodReference) || a instanceof TypeDeclarationStatement || a instanceof YieldStatement && !a.toString().equals(b.toString())) return false;
      if (a instanceof SwitchCase c && b instanceof SwitchCase d) return c.isSwitchLabeledRule() == d.isSwitchLabeledRule() && c.isDefault() == d.isDefault() && labels(c).size() == labels(d).size() && labels(c).stream().allMatch(p -> labels(d).stream().anyMatch(q -> same(p, q)));
      if (a instanceof MethodInvocation n && b instanceof MethodInvocation m) {
        IMethodBinding own = n.resolveMethodBinding(), other = m.resolveMethodBinding(); if (!n.getName().getIdentifier().equals(m.getName().getIdentifier()) || own != null && other != null && !own.getMethodDeclaration().isEqualTo(other.getMethodDeclaration()) || !all(n.arguments(), m.arguments())) return false;
        if (own != null && other != null && Modifier.isStatic(own.getModifiers())) return true; return isOwn(n.getExpression()) ? isOwn(m.getExpression()) : !isOwn(m.getExpression()) && same(n.getExpression(), m.getExpression());
      }
      if (a instanceof InfixExpression n && b instanceof InfixExpression m) return parts(n, m) || turned(n, m);
      return parts(a, b);
    }
    static boolean isTyped(VariableDeclaration a, VariableDeclaration b) { IVariableBinding v = a.resolveBinding(), w = b.resolveBinding(); return v != null && w != null && v.getType() != null && v.getType().isEqualTo(w.getType()); }
    boolean all(List<?> a, List<?> b) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!same((ASTNode) a.get(i), (ASTNode) b.get(i))) return false; return true; }
    private boolean parts(ASTNode a, ASTNode b) {
      for (Object item : a.structuralPropertiesForType()) {
        StructuralPropertyDescriptor part = (StructuralPropertyDescriptor) item; if (part.getId().equals("javadoc")) continue; Object x = a.getStructuralProperty(part), y = b.getStructuralProperty(part);
        if (part.isChildListProperty() ? !all((List<?>) x, (List<?>) y) : part.isChildProperty() ? !(a instanceof VariableDeclaration d && x == d.getName()) && !same((ASTNode) x, (ASTNode) y) : !java.util.Objects.equals(x, y)) return false;
      }
      // Of variables only the fields of a new object count as the same, whatever their names are.
      return !(a instanceof VariableDeclaration) || a.getParent() instanceof FieldDeclaration;
    }
    private boolean turned(InfixExpression n, InfixExpression m) {
      if (n.hasExtendedOperands() || m.hasExtendedOperands()) return false; Operator own = n.getOperator();
      boolean turns = own == Operator.EQUALS || own == Operator.NOT_EQUALS || own == Operator.TIMES || own == Operator.AND || own == Operator.OR || own == Operator.XOR || own == Operator.PLUS && Code.isNumber(n.resolveTypeBinding());
      return (turns ? m.getOperator() == own : Intentions.opposite(own) != null && m.getOperator() == ConditionIntentions.turned(own)) && same(n.getLeftOperand(), m.getRightOperand()) && same(n.getRightOperand(), m.getLeftOperand());
    }
  }
  /** A piece of the file with some edits in it. */
  String edited(int from, int to, List<Report.Edit> edits) {
    StringBuilder out = new StringBuilder(); List<Report.Edit> all = new ArrayList<>(edits); all.sort(java.util.Comparator.comparingInt(Report.Edit::start).thenComparingInt(Report.Edit::end)); int at = from;
    for (Report.Edit e : all) { if (e.start() < at || e.end() > to) continue; out.append(r.text(at, e.start())).append(e.text()); at = e.end(); } return out.append(r.text(at, to)).toString();
  }
  /** The edit that takes code out, with its lines where nothing else stands in them. */
  Report.Edit without(int from, int to) {
    int start = lineStart(from), stop = lineEnd(to); boolean alone = start != from || from == 0 || r.text.charAt(from - 1) == '\n'; if (alone && stop != to) return new Report.Edit(start, stop, "");
    if (stop != to) while (from > 0 && isBlank(r.text.charAt(from - 1))) from--; else while (to < r.text.length() && isBlank(r.text.charAt(to))) to++; return new Report.Edit(from, to, "");
  }
  /** The text of an expression for a place that holds at least so tightly. */
  String in(Expression e, int least) { return Intentions.rank(e) < least ? "(" + bare(e) + ")" : bare(e); }
  String not(Expression e) { return not(e, 0); }
  /** The opposite of a condition. With NaN neither a < b nor a >= b is true, so that decimal numbers keep their sign. */
  String not(Expression whole, int least) {
    Expression e = Code.bare(whole); String code; int rank;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { code = bare(p.getOperand()); rank = Intentions.rank(p.getOperand()); }
    else if (e instanceof BooleanLiteral b) { code = String.valueOf(!b.booleanValue()); rank = 16; }
    else if (e instanceof ConditionalExpression c) { code = r.text(c.getStartPosition(), c.getThenExpression().getStartPosition()) + not(c.getThenExpression(), 3) + r.text(Code.end(c.getThenExpression()), c.getElseExpression().getStartPosition()) + not(c.getElseExpression(), 3); rank = 3; }
    else if (e instanceof InfixExpression i && !i.hasExtendedOperands() && Intentions.opposite(i.getOperator()) != null && (i.getOperator() == Operator.EQUALS || i.getOperator() == Operator.NOT_EQUALS || !Common.isDecimal(i.getLeftOperand()) && !Common.isDecimal(i.getRightOperand()))) {
      Operator other = Intentions.opposite(i.getOperator()); code = signed(i, List.of(text(i.getLeftOperand()), text(i.getRightOperand())), List.of(i.getLeftOperand(), i.getRightOperand()), other); rank = Intentions.rank(other);
    } else if (e instanceof InfixExpression i && (i.getOperator() == Operator.CONDITIONAL_AND || i.getOperator() == Operator.CONDITIONAL_OR)) {
      Operator other = i.getOperator() == Operator.CONDITIONAL_AND ? Operator.CONDITIONAL_OR : Operator.CONDITIONAL_AND; rank = Intentions.rank(other); List<Expression> all = Common.operands(i); List<String> parts = new ArrayList<>(); for (Expression item : all) parts.add(item instanceof ParenthesizedExpression ? "(" + not(item) + ")" : not(item, rank)); code = signed(i, parts, all, other);
    } else { code = "!" + (e instanceof SwitchExpression ? bare(e) : in(e, 14)); rank = 14; }
    return rank < least ? "(" + code + ")" : code;
  }
  /** Operands with another sign between them; line breaks and comments around the signs stay. */
  private String signed(InfixExpression n, List<String> parts, List<Expression> all, Operator other) {
    StringBuilder out = new StringBuilder(parts.get(0)); String sign = n.getOperator().toString();
    for (int i = 1; i < parts.size(); i++) {
      int from = Code.end(all.get(i - 1)), to = all.get(i).getStartPosition(), at = from; List<Comment> among = comments(from, to);
      while (at < to && !r.text.startsWith(sign, at)) { int here = at; Comment next = among.stream().filter(c -> c.getStartPosition() == here).findFirst().orElse(null); at = next == null ? at + 1 : Code.end(next); }
      if (at < to) out.append(r.text(from, at)).append(other).append(r.text(at + sign.length(), to)); else out.append(' ').append(other).append(' '); out.append(parts.get(i));
    }
    return out.toString();
  }
  /** A type as this file would write it: "~" before one that may have to be imported. */
  String type(ITypeBinding t, ASTNode place) {
    if (t == null || t.isNullType()) return "Object"; if (t.isPrimitive() || t.isTypeVariable()) return t.getName(); if (t.isArray()) return type(t.getElementType(), place) + "[]".repeat(t.getDimensions());
    if (t.isAnonymous()) return type(t.getInterfaces().length > 0 ? t.getInterfaces()[0] : t.getSuperclass(), place); if (t.isCapture()) return type(t.getWildcard(), place); if (t.isWildcardType()) return t.getBound() != null && t.isUpperbound() ? type(t.getBound(), place) : type(t.getErasure(), place); if (t.isIntersectionType()) return type(t.getTypeBounds()[0], place);
    ITypeBinding plain = t.getErasure(); String full = plain.getQualifiedName(), name = plain.getName();
    if (plain.getDeclaringClass() != null) { boolean here = false; for (ASTNode up = place; up != null; up = up.getParent()) here |= up instanceof AbstractTypeDeclaration own && own.resolveBinding() != null && plain.getDeclaringClass().getErasure().isEqualTo(own.resolveBinding().getErasure()); if (!here) name = type(plain.getDeclaringClass().getErasure(), place) + "." + name; }
    else if (full.contains(".") && !full.matches("java\\.lang\\.\\w+")) name = full.matches("(?:[a-z_]\\w*\\.)+[A-Z]\\w*") ? "~" + full : full;
    if (!t.isParameterizedType()) return name; List<String> all = new ArrayList<>(); for (ITypeBinding item : t.getTypeArguments()) { ITypeBinding wild = item.isCapture() ? item.getWildcard() : item; all.add(wild != null && wild.isWildcardType() ? wild.getBound() == null ? "?" : (wild.isUpperbound() ? "? extends " : "? super ") + type(wild.getBound(), place) : type(item, place)); }
    return name + "<" + String.join(", ", all) + ">";
  }
}
