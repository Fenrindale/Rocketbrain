import java.util.ArrayList;
import java.util.List;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/**
 * What Alt+Enter offers at a place besides repairing problems: each offer is a title and the edits that do it
 * (docs/desktop-03350-intentions.md). The groups of the settings page stand in files of their own.
 */
final class Intentions {
  /** The edits, or for the few that only copy a text to the clipboard that text. Some have several ways to choose from; some only show with their edits what the refactoring of a value does. */
  record Offer(String title, List<Report.Edit> edits, String copied, List<Way> ways, int now, Expression value) { Offer(String title, List<Report.Edit> edits, String copied) { this(title, edits, copied, List.of(), 0, null); } }
  record Way(String name, List<Report.Edit> edits) {}
  interface Change { void to(Report.Problem p); }
  interface Choice { void to(Report.Problem p, String way); }

  final Report r; final CompilationUnit unit; final String text, end; final int at; final ASTNode node; final List<Offer> offers = new ArrayList<>(); private String step;

  private Intentions(Report r, int at) { this.r = r; this.at = at; unit = r.unit; text = r.text; end = text.contains("\r\n") ? "\r\n" : "\n"; ASTNode found = NodeFinder.perform(unit, at, 0); node = found == null ? unit : found; }

  static List<Offer> at(Report r, int at) {
    Intentions here = new Intentions(r, at); if (here.inComment()) { attempt(() -> new TextIntentions(here).comments()); return here.offers; }
    for (Runnable part : List.<Runnable>of(() -> new ConditionIntentions(here).offer(), () -> new BranchIntentions(here).offer(), () -> new SwitchIntentions(here).offer(), () -> new TryIntentions(here).offer(), () -> new LoopIntentions(here).offer(), () -> new ExpressionIntentions(here).offer(),
      () -> new TextIntentions(here).offer(), () -> new FunctionIntentions(here).offer(), () -> new StreamIntentions(here).offer(), () -> new DeclarationIntentions(here).offer(), () -> new MemberIntentions(here).offer())) attempt(part);
    return here.offers;
  }
  /** One that can't deal with a place doesn't keep the others from their offers. */
  static void attempt(Runnable part) { try { part.run(); } catch (RuntimeException | StackOverflowError e) { if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); } }
  void offer(String title, Change change) {
    attempt(() -> { Report.Problem made = new Report.Problem(r, "", 0, 0, ""); change.to(made); if (!made.edits.isEmpty() && made.edits.stream().anyMatch(e -> !r.text(e.start(), e.end()).equals(e.text()))) offers.add(new Offer(title, List.copyOf(made.edits), null)); });
  }
  void introduce(String title, Expression value, Change change) { attempt(() -> { Report.Problem made = new Report.Problem(r, "", 0, 0, ""); change.to(made); offers.add(new Offer(title, List.copyOf(made.edits), null, List.of(), 0, value)); }); }
  /** The ways in their order, and the one that is there now. */
  void choose(String title, List<String> names, int now, Choice change) {
    attempt(() -> { List<Way> ways = new ArrayList<>(); for (String name : names) { Report.Problem made = new Report.Problem(r, "", 0, 0, ""); if (names.indexOf(name) != now) change.to(made, name); ways.add(new Way(name, List.copyOf(made.edits))); } offers.add(new Offer(title, List.of(), null, ways, now, null)); });
  }
  void copy(String title, String text) { offers.add(new Offer(title, List.of(), text)); }
  /** One edit in place of a node. */
  void offer(String title, ASTNode from, String to) { offer(title, p -> p.fix(title, from, to)); }

  private boolean inComment() { return comment() != null; }
  Comment comment() { for (Object item : unit.getCommentList()) { Comment c = (Comment) item; if (at > c.getStartPosition() && (at < Code.end(c) || c.isLineComment() && at == Code.end(c))) return c; } return null; }

  /** The innermost expression of a kind around the caret. */
  <T extends Expression> T expression(Class<T> kind, Predicate<T> test) {
    for (ASTNode up = node; up instanceof Expression || up instanceof Name || up instanceof Type || up instanceof VariableDeclaration && up.getParent() instanceof LambdaExpression; up = up.getParent()) if (kind.isInstance(up) && test.test(kind.cast(up))) return kind.cast(up);
    return null;
  }
  <T extends Expression> T expression(Class<T> kind) { return expression(kind, item -> true); }
  /** The innermost statement around the caret. */
  Statement statement() { for (ASTNode up = node; up != null && !(up instanceof BodyDeclaration); up = up.getParent()) if (up instanceof Statement s && !(s instanceof Block)) return s; return null; }
  /** The statement whose first line, up to its body, holds the caret. */
  <T extends Statement> T header(Class<T> kind) {
    for (ASTNode up = node; up != null && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression); up = up.getParent()) if (up instanceof Statement s && !(s instanceof Block)) { if (!kind.isInstance(s)) return null; return at <= headerEnd(s) ? kind.cast(s) : null; }
    return null;
  }
  static int headerEnd(Statement s) {
    Statement body = s instanceof IfStatement i ? i.getThenStatement() : Code.loopBody(s); if (s instanceof DoStatement) return s.getStartPosition() + 2;
    return body != null ? body.getStartPosition() : s instanceof SwitchStatement w && !w.statements().isEmpty() ? ((ASTNode) w.statements().get(0)).getStartPosition() - 1 : Code.end(s);
  }
  /** Whether the caret stands on a word or directly at one of its ends. */
  boolean on(int start, int length) { return at >= start && at <= start + length; }
  boolean on(ASTNode n) { return n != null && on(n.getStartPosition(), n.getLength()); }
  boolean onWord(ASTNode n, String word) { return text.startsWith(word, n.getStartPosition()) && on(n.getStartPosition(), word.length()); }

  // Text.
  String text(ASTNode n) { return r.text(n); }
  String bare(Expression e) { return r.text(Code.bare(e)); }
  /** The blanks before the first word of a line. */
  String indent(int place) { int from = text.lastIndexOf('\n', place - 1) + 1, to = from; while (to < text.length() && (text.charAt(to) == ' ' || text.charAt(to) == '\t')) to++; return text.substring(from, to); }
  String indent(ASTNode n) { return indent(n.getStartPosition()); }
  /** One more level, as this file does it. */
  String step() {
    if (step != null) return step; String[] found = { null };
    unit.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) {
      if (found[0] != null || !(n instanceof BodyDeclaration) || !(n.getParent() instanceof AbstractTypeDeclaration)) return; String own = indent(n), outer = indent(n.getParent()); if (own.length() > outer.length() && own.startsWith(outer)) found[0] = own.substring(outer.length());
    } });
    return step = found[0] == null ? "    " : found[0];
  }
  /** Lines that stood at one indentation, moved to another. The first one has none in front of it. */
  static String moved(String code, String from, String to) {
    String[] lines = code.split("(?<=\n)", -1); StringBuilder out = new StringBuilder(lines[0]);
    for (int i = 1; i < lines.length; i++) out.append(lines[i].isBlank() ? lines[i].replaceAll("[ \t]+", "") : lines[i].startsWith(from) ? to + lines[i].substring(from.length()) : lines[i]);
    return out.toString();
  }
  /** A statement for a line with this indentation, without the braces around several. */
  String inside(Statement s, String to) {
    if (!(s instanceof Block b)) return moved(text(s), indent(s), to);
    String all = r.text(b.getStartPosition() + 1, Code.end(b) - 1), code = all.strip(); if (code.isEmpty()) return ""; return moved(code, indent(b.getStartPosition() + 1 + all.indexOf(code)), to);
  }
  /** Statements in braces. */
  String block(String code, String indent) { return code.isEmpty() ? "{" + end + indent + "}" : "{" + end + indent + step() + code + end + indent + "}"; }
  String block(Statement s, String indent) { return block(inside(s, indent + step()), indent); }
  boolean hasComment(int from, int to) { for (Object item : unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= from && Code.end(c) <= to) return true; } return false; }

  // Expressions.
  /** How tightly an expression holds together: a smaller number needs parentheses inside a greater one. */
  static int rank(Expression e) {
    e = Code.bare(e);
    if (e instanceof LambdaExpression || e instanceof Assignment || e instanceof SwitchExpression) return 2; if (e instanceof ConditionalExpression) return 3; if (e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression) return 10;
    if (e instanceof CastExpression || e instanceof PrefixExpression) return 14; if (e instanceof PostfixExpression) return 15; return e instanceof InfixExpression i ? rank(i.getOperator()) : 16;
  }
  static int rank(Operator o) {
    if (o == Operator.CONDITIONAL_OR) return 4; if (o == Operator.CONDITIONAL_AND) return 5; if (o == Operator.OR) return 6; if (o == Operator.XOR) return 7; if (o == Operator.AND) return 8; if (o == Operator.EQUALS || o == Operator.NOT_EQUALS) return 9;
    if (o == Operator.LESS || o == Operator.GREATER || o == Operator.LESS_EQUALS || o == Operator.GREATER_EQUALS) return 10; if (o == Operator.LEFT_SHIFT || o == Operator.RIGHT_SHIFT_SIGNED || o == Operator.RIGHT_SHIFT_UNSIGNED) return 11;
    return o == Operator.PLUS || o == Operator.MINUS ? 12 : 13;
  }
  String in(Expression e, int least) { return rank(e) < least ? "(" + bare(e) + ")" : bare(e); }
  /** The variables that instanceof names in a condition. */
  static List<IVariableBinding> binds(ASTNode n) {
    List<IVariableBinding> all = new ArrayList<>(); if (n != null) n.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName x) { if (x.isDeclaration() && x.resolveBinding() instanceof IVariableBinding v && !v.isField()) all.add(v); return true; }
      @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } @Override public boolean visit(SwitchExpression x) { return false; }
    }); return all;
  }
  /** Whether code needs such a variable of a condition. */
  static boolean leans(ASTNode code, ASTNode on) { for (IVariableBinding v : binds(on)) if (code != null && !Code.uses(code, v).isEmpty()) return true; return false; }
  static boolean isBoolean(Expression e) { return Code.isPrimitive(Code.type(e), "boolean") || Code.is(Code.type(e), "java.lang.Boolean"); }
  static Operator opposite(Operator o) {
    return o == Operator.EQUALS ? Operator.NOT_EQUALS : o == Operator.NOT_EQUALS ? Operator.EQUALS : o == Operator.LESS ? Operator.GREATER_EQUALS : o == Operator.GREATER_EQUALS ? Operator.LESS : o == Operator.GREATER ? Operator.LESS_EQUALS
      : o == Operator.LESS_EQUALS ? Operator.GREATER : null;
  }
  /** The parts of a || b || c; the parser keeps the first two in an expression of their own when a holds another sign. */
  @SuppressWarnings("unchecked") static List<Expression> operands(InfixExpression n) {
    List<Expression> all = new ArrayList<>(); if (n.getLeftOperand() instanceof InfixExpression first && first.getOperator() == n.getOperator()) all.addAll(operands(first)); else all.add(n.getLeftOperand()); all.add(n.getRightOperand()); all.addAll(n.extendedOperands()); return all;
  }
  /** The outermost a || b || c around a part of it. */
  static InfixExpression chain(InfixExpression n) { while (n.getParent() instanceof InfixExpression up && up.getOperator() == n.getOperator() && up.getLeftOperand() == n) n = up; return n; }
  /** The opposite of a condition. */
  String not(Expression e) { return not(e, 0); }
  String not(Expression whole, int least) {
    Expression e = Code.bare(whole); String code; int rank;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { code = bare(p.getOperand()); rank = rank(p.getOperand()); }
    else if (e instanceof BooleanLiteral b) { code = String.valueOf(!b.booleanValue()); rank = 16; }
    else if (e instanceof InfixExpression i && !i.hasExtendedOperands() && opposite(i.getOperator()) != null) { code = text(i.getLeftOperand()) + " " + opposite(i.getOperator()) + " " + text(i.getRightOperand()); rank = rank(opposite(i.getOperator())); }
    else if (e instanceof InfixExpression i && (i.getOperator() == Operator.CONDITIONAL_AND || i.getOperator() == Operator.CONDITIONAL_OR)) {
      Operator other = i.getOperator() == Operator.CONDITIONAL_AND ? Operator.CONDITIONAL_OR : Operator.CONDITIONAL_AND; rank = rank(other); List<String> all = new ArrayList<>(); for (Expression item : operands(i)) all.add(not(item, rank)); code = String.join(" " + other + " ", all);
    }
    else { code = "!" + in(e, 14); rank = 14; }
    return rank < least ? "(" + code + ")" : code;
  }
  /** The text of a node with other words for some of the nodes in it. */
  String with(ASTNode whole, List<? extends ASTNode> parts, java.util.function.Function<ASTNode, String> word) {
    StringBuilder out = new StringBuilder(); int from = whole.getStartPosition(); List<ASTNode> all = new ArrayList<>(parts); all.sort(java.util.Comparator.comparingInt(ASTNode::getStartPosition));
    for (ASTNode part : all) { if (part.getStartPosition() < from) continue; out.append(r.text(from, part.getStartPosition())).append(word.apply(part)); from = Code.end(part); } return out.append(r.text(from, Code.end(whole))).toString();
  }
  /** A short name of a type as this file would write it: "~" before one that may have to be imported. */
  String type(ITypeBinding t) {
    if (t == null) return "Object"; if (t.isAnonymous()) t = t.getInterfaces().length > 0 ? t.getInterfaces()[0] : t.getSuperclass(); if (t.isPrimitive() || t.isNullType()) return t.isNullType() ? "Object" : t.getName(); if (t.isArray()) return type(t.getElementType()) + "[]".repeat(t.getDimensions());
    if (t.isCapture() || t.isWildcardType()) return type(t.isWildcardType() && t.getBound() != null && t.isUpperbound() ? t.getBound() : t.getErasure()); if (t.isTypeVariable()) return t.getName(); if (t.isIntersectionType()) return type(t.getTypeBounds()[0]);
    ITypeBinding plain = t.getErasure(); String full = plain.getQualifiedName(), name = plain.getDeclaringClass() == null && full.contains(".") && !full.matches("java\\.lang\\.\\w+") ? full.matches("(?:[a-z_]\\w*\\.)+[A-Z]\\w*") ? "~" + full : full : plain.getDeclaringClass() != null ? nested(plain) : plain.getName(); if (!t.isParameterizedType()) return name;
    StringBuilder out = new StringBuilder(name).append('<'); for (ITypeBinding item : t.getTypeArguments()) out.append(out.charAt(out.length() - 1) == '<' ? "" : ", ").append(item.isCapture() && item.getWildcard() != null ? wild(item.getWildcard()) : item.isWildcardType() ? wild(item) : type(item)); return out.append('>').toString();
  }
  String wild(ITypeBinding t) { return t.getBound() == null ? "?" : (t.isUpperbound() ? "? extends " : "? super ") + type(t.getBound()); }
  private String nested(ITypeBinding t) { for (ASTNode up = node; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration own && own.resolveBinding() != null && t.getDeclaringClass().getErasure().isEqualTo(own.resolveBinding().getErasure())) return t.getName(); return type(t.getDeclaringClass().getErasure()) + "." + t.getName(); }
  /** A name nobody uses at this place yet. */
  static String free(ASTNode place, String name) { if (!isKnown(place, name) && !isWord(name)) return name; for (int i = 1; ; i++) if (!isKnown(place, name + i)) return name + i; }
  /** Whether a variable has the name at this place, or the code in it means something else by the name. */
  private static boolean isKnown(ASTNode place, String name) {
    boolean[] known = { Code.isTaken(place, name) }; place.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { known[0] |= x.getIdentifier().equals(name) && (x.resolveBinding() instanceof IVariableBinding || x.resolveBinding() == null) && !(x.getParent() instanceof QualifiedName q && q.getName() == x) && !(x.getParent() instanceof FieldAccess f && f.getName() == x); return true; } }); return known[0];
  }
  /** The variables of types that a type names. */
  static List<ITypeBinding> open(ITypeBinding t) { List<ITypeBinding> all = new ArrayList<>(); if (t == null) return all; if (t.isTypeVariable()) all.add(t); else if (t.isArray()) all.addAll(open(t.getElementType())); else if (t.isWildcardType()) all.addAll(open(t.getBound())); else for (ITypeBinding item : t.getTypeArguments()) all.addAll(open(item)); return all; }
  static boolean isWord(String name) { return org.eclipse.jdt.core.JavaConventions.validateIdentifier(name, "17", "17").getSeverity() == org.eclipse.core.runtime.IStatus.ERROR; }
  /** How tightly the place of an expression holds: what stands there with a smaller rank needs parentheses. */
  int place(Expression e) {
    ASTNode up = e.getParent(); if (up instanceof InfixExpression n) return rank(n.getOperator()) + (n.getLeftOperand() == e ? 0 : 1); if (up instanceof PrefixExpression || up instanceof CastExpression) return 14; if (up instanceof PostfixExpression) return 15;
    if (up instanceof InstanceofExpression) return 11; if (up instanceof ConditionalExpression c) return c.getExpression() == e ? 4 : 3; if (up instanceof MethodInvocation m && m.getExpression() == e || up instanceof FieldAccess || up instanceof ArrayAccess a && a.getArray() == e || up instanceof MethodReference) return 16; return 0;
  }
  /** Code for the place of an expression, in parentheses when it needs them there. */
  String wrapped(String code, int rank, Expression at) { return at.getParent() instanceof ParenthesizedExpression || rank >= place(at) ? code : "(" + code + ")"; }
  /** Another expression where one stood. */
  String placed(ASTNode at, Expression other) { return in(other, at instanceof Expression e ? place(e) : 0); }
  /** The declaration of a variable without its value. */
  String declared(VariableDeclarationStatement d, VariableDeclarationFragment f) {
    Type type = d.getType(); String before = r.text(d.getStartPosition(), type.getStartPosition()); if (type.isVar()) return before + type(f.resolveBinding().getType()) + " " + f.getName() + ";"; return before + r.text(type.getStartPosition(), f.getName().getStartPosition()) + f.getName() + (f.extraDimensions().isEmpty() ? "" : "[]".repeat(f.extraDimensions().size())) + ";";
  }
}
