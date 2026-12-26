import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What an expression does besides having a value, and how those calls come to stand in front of the code around it when a fix takes them out. */
final class LanguageLift {
  private final Report r; private final LanguageText t; final ExpressionPurity purity;
  LanguageLift(Report report, LanguageText text) { r = report; t = text; purity = new ExpressionPurity(report); }

  static String block(List<String> all, String line) { return "{" + inside(all, line) + line + "}"; }
  /** Statements on lines of their own, one step deeper. */
  private static String inside(List<String> all, String line) { return String.join("", all.stream().map(one -> line + one).toList()).replace(line, line + "    "); }
  /** What an expression does, as statements. A part that is not always reached stays behind its condition. kept: what of the code goes on. */
  List<String> effects(Expression whole, String line, List<Expression> kept) {
    Expression e = Code.bare(whole); List<String> all = new ArrayList<>(); List<Expression> found = purity.effects(e); if (found.isEmpty()) return all; if (found.get(0) == e) { kept.add(e); all.add(r.text(e) + ";"); return all; }
    if (e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) {
      List<Expression> parts = Common.operands(i); int last = parts.size() - 1; while (!purity.hasEffect(parts.get(last))) last--; if (last == 0) return effects(parts.get(0), line, kept); List<Expression> before = parts.subList(0, last); kept.addAll(before); boolean and = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND;
      all.add("if (" + (last == 1 && !and ? LayoutCode.not(r, before.get(0), 0) : String.join(" && ", before.stream().map(one -> and ? r.text(one) : LayoutCode.not(r, one, Intentions.rank(InfixExpression.Operator.CONDITIONAL_AND))).toList())) + ") " + block(effects(parts.get(last), line, kept), line)); return all;
    }
    if (e instanceof ConditionalExpression c) {
      boolean yes = purity.hasEffect(c.getThenExpression()), no = purity.hasEffect(c.getElseExpression()); if (!yes && !no) return effects(c.getExpression(), line, kept); kept.add(c.getExpression()); String test = yes ? r.text(c.getExpression()) : LayoutCode.not(r, c.getExpression(), 0);
      all.add("if (" + test + ") " + block(effects(yes ? c.getThenExpression() : c.getElseExpression(), line, kept), line) + (yes && no ? " else " + block(effects(c.getElseExpression(), line, kept), line) : "")); return all;
    }
    for (Object item : e.structuralPropertiesForType()) { Object part = e.getStructuralProperty((StructuralPropertyDescriptor) item); for (Object one : part instanceof List<?> many ? many : java.util.Arrays.asList(part)) if (one instanceof Expression own) all.addAll(effects(own, line, kept)); } return all;
  }

  /** Writes what a part does in front of the code around the expression that loses it. Where no statement can stand, as before the condition of a "do", the original leaves it out, and so do we. */
  void before(Report.Problem p, String title, Expression part, Expression whole) {
    if (part == null || !purity.hasEffect(part)) return; Expression asked = null;
    for (ASTNode at = whole, up = at.getParent(); up != null; at = up, up = up.getParent()) {
      if (up instanceof InfixExpression i && i.getLeftOperand() != at && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) { if (i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR || !(i.getParent() instanceof WhileStatement)) return; asked = (Expression) at; continue; }
      if (up instanceof SwitchExpression s && s.getExpression() == at || up instanceof Annotation) return; if (up instanceof ConditionalExpression c && c.getExpression() != at) { choice(p, title, part, c, at); return; }
      if (up instanceof LambdaExpression l) { String line = r.line(l.getStartPosition()); boolean gives = Code.single(l.resolveTypeBinding()) instanceof IMethodBinding m && !Code.isPrimitive(m.getReturnType(), "void"); p.fix(title, at.getStartPosition(), at.getStartPosition(), "{" + inside(part, line) + line + "    " + (gives ? "return " : "")).fix(title, Code.end(at), Code.end(at), ";" + line + "}"); return; }
      if (up instanceof FieldDeclaration f) { field(p, title, part, f); return; } if (up instanceof BodyDeclaration || up instanceof AnonymousClassDeclaration) return; if (up instanceof Statement s) { statement(p, title, part, s, at, asked); return; }
    }
  }
  private String inside(Expression part, String line) { return inside(effects(part, line, new ArrayList<>()), line); }
  private void statement(Report.Problem p, String title, Expression part, Statement s, ASTNode at, Expression asked) {
    if (s instanceof WhileStatement w && w.getExpression() == at) { loop(p, title, part, w, asked); return; }
    if (s instanceof DoStatement || s instanceof SwitchStatement || s instanceof AssertStatement || s instanceof SwitchCase || s instanceof ForStatement f && !f.initializers().contains(at) || s instanceof VariableDeclarationStatement v && v.fragments().indexOf(at) > 0) return;
    Statement top = s; while (top.getParent() instanceof LabeledStatement label) top = label; int from = top.getStartPosition(); String line = r.line(from);
    if (top.getParent() instanceof Block || top.getParent() instanceof SwitchStatement w && !LanguageRemoval.isRule(w)) { p.fix(title, from, from, String.join(line, effects(part, line, new ArrayList<>())) + line); return; }
    p.fix(title, from, from, "{" + inside(part, line) + line + "    " + (s instanceof YieldStatement y && y.isImplicit() && !Common.isArm(y) ? "yield " : "")).fix(title, Code.end(top), Code.end(top), line + "}");
  }
  /** while (a() > 1) … gets the form while (true) { …; if (!(… > 1)) break; … }; asked: the part of its condition that comes too late. */
  private void loop(Report.Problem p, String title, Expression part, WhileStatement w, Expression asked) {
    Expression all = w.getExpression(), late = asked == null ? all : asked; int from = late.getStartPosition(), to = Code.end(all), body = w.getBody().getStartPosition(); String line = r.line(w.getStartPosition()), in = line + "    ", said = t.comments(to, body, " "); boolean plain = late == Code.bare(all) && (late instanceof Name || late instanceof MethodInvocation);
    if (asked != null) { List<Expression> parts = Common.operands((InfixExpression) asked.getParent()); from = Code.end(parts.get(parts.indexOf(asked) - 1)); }
    p.fix(title, from, late.getStartPosition(), (asked == null ? "true" : "") + ") {" + inside(part, line) + in + (plain ? "if (!" : "if (!(")); p.fix(title, to, w.getBody() instanceof Block ? body + 1 : body, (plain ? "" : ")") + ") break;" + (said.isEmpty() ? "" : " " + said) + (w.getBody() instanceof Block ? "" : in)); if (!(w.getBody() instanceof Block)) p.fix(title, Code.end(w), Code.end(w), line + "}");
  }
  /** return a ? b() : c; and the like become an "if" with two branches. */
  private void choice(Report.Problem p, String title, Expression part, ConditionalExpression c, ASTNode at) {
    ASTNode up = Code.above(c), whole = up instanceof ReturnStatement ? up : up.getParent(); String head = up instanceof ReturnStatement ? "return " : up instanceof Assignment a && Code.bare(a.getRightHandSide()) == c ? r.text(whole.getStartPosition(), c.getExpression().getStartPosition()) : up instanceof VariableDeclarationFragment f ? f.getName() + " = " : null;
    if (head == null || !(whole instanceof ReturnStatement || whole instanceof ExpressionStatement || whole instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && !s.getType().isVar()) || c.getParent() != up) return; String line = r.line(whole.getStartPosition()), in = line + "    ", steps = inside(part, line); boolean first = c.getThenExpression() == at;
    if (up instanceof VariableDeclarationFragment f) p.fix(title, Code.end(f.getName()), c.getExpression().getStartPosition(), "[]".repeat(f.getExtraDimensions()) + ";" + line + "if ("); else p.fix(title, whole.getStartPosition(), c.getExpression().getStartPosition(), "if (");
    p.fix(title, Code.end(c.getExpression()), c.getThenExpression().getStartPosition(), ") {" + (first ? steps : "") + in + head).fix(title, Code.end(c.getThenExpression()), c.getElseExpression().getStartPosition(), ";" + line + "} else {" + (first ? "" : steps) + in + head).fix(title, Code.end(whole), Code.end(whole), line + "}");
  }
  /** A field gets its value in a block of its own. */
  private void field(Report.Problem p, String title, Expression part, FieldDeclaration f) {
    VariableDeclarationFragment own = (VariableDeclarationFragment) f.fragments().get(0); if (f.fragments().size() > 1 || own.getInitializer() instanceof ArrayInitializer || own.resolveBinding() == null || own.resolveBinding().getDeclaringClass().isInterface()) return; String line = r.line(t.begin(f));
    p.fix(title, Code.end(own.getName()), own.getInitializer().getStartPosition(), "[]".repeat(own.getExtraDimensions()) + ";" + line + (Modifier.isStatic(f.getModifiers()) ? "static {" : "{") + inside(part, line) + line + "    " + own.getName() + " = ").fix(title, Code.end(f), Code.end(f), line + "}");
  }
}
