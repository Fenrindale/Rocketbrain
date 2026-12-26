import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** What the code before a place says about a variable there. Only what is certain without following every way through a method. */
final class WordingFlow {
  /** What a condition says about the variable when it is true, or when it is false; null for nothing. */
  interface Said<T> { T of(Expression test, boolean holds); }

  private final CompilationUnit unit; private Map<IVariableBinding, List<ASTNode>> writes;
  WordingFlow(Report report) { unit = report.unit; }

  private void write(Expression to, ASTNode at) { if (Code.variable(Code.bare(to)) instanceof IVariableBinding v) writes.computeIfAbsent(v.getVariableDeclaration(), own -> new ArrayList<>()).add(at); }
  /** Whether no variable gets a value inside of an expression. */
  static boolean isQuiet(Expression e) {
    if (e instanceof Name) return true; boolean[] quiet = { true };
    e.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { quiet[0] &= !(n instanceof Assignment || n instanceof PostfixExpression || n instanceof PrefixExpression p && p.getOperator().toString().length() == 2); } }); return quiet[0];
  }
  /** The places where a variable gets values, in the order of the text. */
  List<ASTNode> writes(IVariableBinding v) {
    if (writes == null) {
      writes = new HashMap<>();
      unit.accept(new ASTVisitor() {
        @Override public void endVisit(VariableDeclarationFragment n) { if (n.getInitializer() != null) write(n.getName(), n); }
        @Override public void endVisit(Assignment n) { write(n.getLeftHandSide(), n); } @Override public void endVisit(PostfixExpression n) { write(n.getOperand(), n); }
        @Override public void endVisit(PrefixExpression n) { if (n.getOperator().toString().length() == 2) write(n.getOperand(), n); }
      });
    }
    return writes.getOrDefault(v, List.of());
  }
  /** The place that gave a variable the value it certainly has when it is read, null when there may be others. */
  ASTNode written(Expression use, IVariableBinding v) {
    ASTNode last = null; for (ASTNode one : writes(v)) if (Code.end(one) <= use.getStartPosition()) last = one; if (last == null || !isCertain(last, use) || !isSteady(v, last, use)) return null;
    return !v.isField() || last instanceof Assignment a && Code.own(a.getLeftHandSide()) != null && isCalm(v, last, Code.end(last), use) ? last : null;
  }

  /** What the conditions say that the way to a place went through. Without a variable: what any of them says. */
  <T> T told(Expression use, IVariableBinding v, Said<T> about) {
    for (ASTNode n = use, up = use.getParent(); up != null; n = up, up = up.getParent()) {
      T said = null, now; ASTNode from = null;
      if (up instanceof IfStatement s && n != s.getExpression()) said = about.of((Expression) (from = s.getExpression()), n == s.getThenStatement()); else if (up instanceof ConditionalExpression c && n != c.getExpression()) said = about.of((Expression) (from = c.getExpression()), n == c.getThenExpression());
      else if (up instanceof WhileStatement s && n == s.getBody()) said = about.of((Expression) (from = s.getExpression()), true); else if (up instanceof ForStatement s && (n == s.getBody() || s.updaters().contains(n)) && s.getExpression() != null) said = about.of((Expression) (from = s.getExpression()), true);
      else if (up instanceof InfixExpression x && n != x.getLeftOperand() && Common.isChoice(x)) { for (Expression one : Common.operands(x)) { if (one == n) break; if ((now = about.of(one, x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND)) != null) { said = now; from = one; } } }
      else if (up instanceof Block b) for (Object item : b.statements()) { if (item == n) break; if ((now = behind((Statement) item, about)) != null) { said = now; from = (ASTNode) item; } }
      if (said != null && (v == null || isKept(v, from, use))) return said; if (up instanceof MethodDeclaration) return null;
    }
    return null;
  }
  /** What is known behind a statement: "if (x == null) return;". */
  private static <T> T behind(Statement s, Said<T> about) {
    if (s instanceof AssertStatement a) return about.of(a.getExpression(), true); if (s instanceof WhileStatement || s instanceof DoStatement) { T end = about.of(s instanceof WhileStatement w ? w.getExpression() : ((DoStatement) s).getExpression(), false); return end == null || isLeft(s) ? null : end; } if (!(s instanceof IfStatement i)) return null; T no = Code.leaves(i.getThenStatement()) ? about.of(i.getExpression(), false) : null;
    return no == null && i.getElseStatement() != null && Code.leaves(i.getElseStatement()) ? about.of(i.getExpression(), true) : no;
  }
  /** Whether a loop can end in the middle. */
  private static boolean isLeft(Statement loop) { boolean[] left = { false }; loop.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { left[0] |= n instanceof BreakStatement; } }); return left[0]; }
  /** Whether a variable still has the value that a condition saw. */
  boolean isKept(IVariableBinding v, ASTNode test, ASTNode use) {
    int from = test.getStartPosition(), to = use.getStartPosition(); for (ASTNode one : writes(v)) if (Code.end(one) > from && one.getStartPosition() < to) return false; return isSteady(v, test, use) && isCalm(v, test, from, use);
  }
  /** Whether no other code runs in between that may give a field another value. Whoever waits for a lock has let others run. */
  private static boolean isCalm(IVariableBinding v, ASTNode earlier, int from, ASTNode use) {
    if (!v.isField() || Modifier.isFinal(v.getModifiers())) return true; if (Modifier.isVolatile(v.getModifiers())) return false; int to = use.getStartPosition(); boolean[] calm = { Code.body(use) == Code.body(earlier) }; if (calm[0]) Code.body(use).accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if ((n instanceof MethodInvocation || n instanceof ClassInstanceCreation || n instanceof SuperMethodInvocation) && Code.end(n) > from && Code.end(n) <= to) calm[0] = false; int locked = n instanceof SynchronizedStatement s ? s.getBody().getStartPosition() : -1; calm[0] &= locked < from || locked > to; calm[0] &= !Code.isLoop(n) || n.getStartPosition() < from || n.getStartPosition() > to; } }); return calm[0];
  }
  /** Whether the way to a place always leads through an earlier one. */
  static boolean isCertain(ASTNode earlier, ASTNode place) {
    ASTNode n = earlier, up = n.getParent();
    for (; !(n instanceof Statement); n = up, up = up.getParent()) if (up == null || up instanceof LambdaExpression || up instanceof BodyDeclaration || isLater(n, up) && !contains(n, place) && !(up instanceof InfixExpression x && isAllOf(x, place))) return false;
    for (ASTNode in = place, around = place.getParent(); around != null; in = around, around = around.getParent()) {
      if (in == n) return true; if (around != up) continue; if (!(up instanceof SwitchStatement s)) return up instanceof Block; List<?> all = s.statements(); int at = all.indexOf(n), to = all.indexOf(in); return at >= 0 && to >= at && all.subList(at, to).stream().noneMatch(item -> item instanceof SwitchCase);
    }
    return false;
  }
  /** Whether a part of a node only runs under a condition, or behind the rest of it. */
  private static boolean isLater(ASTNode n, ASTNode up) { return up instanceof ConditionalExpression c && n != c.getExpression() || up instanceof ForStatement f && f.updaters().contains(n) || up instanceof InfixExpression x && n != x.getLeftOperand() && Common.isChoice(x); }
  /** Whether a place is only reached when all of "a && b" was true, so that every part of it ran. */
  private static boolean isAllOf(InfixExpression x, ASTNode place) {
    ASTNode n = x; if (x.getOperator() != InfixExpression.Operator.CONDITIONAL_AND) return false; while (n.getParent() instanceof ParenthesizedExpression || n.getParent() instanceof InfixExpression up && up.getOperator() == x.getOperator()) n = n.getParent();
    ASTNode up = n.getParent(), then = up instanceof IfStatement s ? s.getThenStatement() : up instanceof WhileStatement s ? s.getBody() : up instanceof ForStatement s ? s.getBody() : up instanceof ConditionalExpression c && c.getExpression() == n ? c.getThenExpression() : null; return then != null && contains(then, place);
  }
  private static boolean contains(ASTNode n, ASTNode in) { return in.getStartPosition() >= n.getStartPosition() && Code.end(in) <= Code.end(n); }
  /** Whether no loop around a place can change the variable after an earlier place outside of it. */
  boolean isSteady(IVariableBinding v, ASTNode earlier, ASTNode place) {
    for (ASTNode up = place.getParent(); up != null; up = up.getParent()) if (Code.isLoop(up) && !isInside(earlier, up)) for (ASTNode one : writes(v)) if (isInside(one, up)) return false;
    return true;
  }
  /** Whether something runs every time a loop runs. */
  private static boolean isInside(ASTNode n, ASTNode loop) {
    ASTNode part = n; while (part != null && part.getParent() != loop) part = part.getParent(); return part != null && part.getLocationInParent() != ForStatement.INITIALIZERS_PROPERTY && part.getLocationInParent() != EnhancedForStatement.EXPRESSION_PROPERTY;
  }
}
