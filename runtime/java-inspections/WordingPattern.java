import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** "o instanceof String s" without the pattern: a cast where the variable is used, or a variable of its own. */
final class WordingPattern {
  private final Report r;
  WordingPattern(Report report) { r = report; }

  void report(PatternInstanceofExpression n) {
    if (!(n.getPattern() instanceof TypePattern pattern) || !(pattern.getPatternVariable2() instanceof SingleVariableDeclaration v) || v.getType() == null) return;
    Expression from = n.getLeftOperand(); int start = WordingChecks.next(r.text, WordingChecks.next(r.text, Code.end(from)) + "instanceof".length()); String declared = r.text(start, Code.end(n));
    Report.Problem p = r.add("PatternVariablesCanBeReplacedWithCast", n, "A cast can take the place of '" + v.getName() + "'"); if (v.resolveBinding() == null || isChanging(from)) return;

    // The variable lives on where the whole condition says that the test held.
    boolean yes = true, no = false; Expression top = n;
    for (ASTNode up; ; top = (Expression) up) {
      up = top.getParent(); if (up instanceof ParenthesizedExpression) continue;
      if (up instanceof PrefixExpression x && x.getOperator() == PrefixExpression.Operator.NOT) { boolean old = yes; yes = no; no = old; }
      else if (up instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND) no = false; else if (up instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) yes = false; else break;
    }
    Statement body = null, before = null; ASTNode holder = top.getParent();
    if (holder instanceof IfStatement s) { if (yes) body = s.getThenStatement(); else if (no && s.getElseStatement() != null) body = s.getElseStatement(); else if (no && Code.leaves(s.getThenStatement())) before = s; }
    else if (holder instanceof WhileStatement s) { if (yes) body = s.getBody(); else if (no) before = s; } else if (holder instanceof ForStatement s && s.getExpression() == top) { if (yes) body = s.getBody(); else if (no) before = s; } else if (holder instanceof DoStatement s && no) before = s;
    if (before != null && !(before.getParent() instanceof Block || before.getParent() instanceof SwitchStatement)) before = null;

    // The text between the annotations and the name: the parser mixes them up behind "final".
    String type = r.text(start, v.getName().getStartPosition()).strip().replaceAll("^((final|@[\\w.]+(\\([^)]*\\))?)\\s+)+", ""), plain = r.text(from), fix = "Replace '" + declared.replaceAll("\\s+", " ") + "' with casts"; List<SimpleName> places = new ArrayList<>(); boolean[] kept = { true, false }; ASTNode region = body; int behind = before == null ? Integer.MAX_VALUE : Code.end(before);
    boolean isKnown = from.resolveTypeBinding() instanceof ITypeBinding own && own.isEqualTo(v.getType().resolveBinding()), isJoined = WordingOperators.rank(from) > 0; String cast = isKnown ? plain : "(" + type + ") " + (from instanceof InfixExpression ? "(" + plain + ")" : plain);
    Code.body(n).accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName s) {
        if (s == v.getName() || !(s.resolveBinding() instanceof IVariableBinding b) || !b.getVariableDeclaration().isEqualTo(v.resolveBinding())) return false; int at = s.getStartPosition(); if (at > behind || region != null && at >= region.getStartPosition() && at < Code.end(region)) { kept[1] = true; return false; }
        places.add(s); ASTNode up = s.getParent(); kept[0] &= !(up instanceof Assignment a && a.getLeftHandSide() == s || up instanceof PostfixExpression || up instanceof PrefixExpression x && (x.getOperator() == PrefixExpression.Operator.INCREMENT || x.getOperator() == PrefixExpression.Operator.DECREMENT)); return false;
      }
    });
    // Nobody misses a variable that is never used, but with "if" alone it stays.
    if (holder instanceof IfStatement s && s.getElseStatement() != null && !kept[1]) body = null; if (!kept[1] && r.on("PatternVariablesCanBeReplacedWithCast.!tryToPreserveUnusedVariables")) body = before = null; if (!kept[0]) return; p.fix(fix, start, Code.end(n), type);
    for (SimpleName s : places) p.fix(fix, s, isKnown ? isJoined && (isHeld(s) || WordingOperators.isPart(s.getParent()) || s.getParent() instanceof PrefixExpression) ? "(" + cast + ")" : cast : isHeld(s) ? "(" + cast + ")" : cast);
    String line = declared + " = " + cast + ";", level = r.line((holder instanceof Statement ? holder : n).getStartPosition()), in = level + (level.contains("\t") ? "\t" : "    ");
    int at = body == null ? 0 : body.getStartPosition(); while (at > 0 && Character.isWhitespace(r.text.charAt(at - 1))) at--; if (body != null && r.text.charAt(at - 1) != ')' && r.text.charAt(at - 1) != 'e') at = body.getStartPosition();
    if (before != null) p.fix(fix, Code.end(before), Code.end(before), r.line(before.getStartPosition()) + line);
    else if (body instanceof Block b) p.fix(fix, b.getStartPosition() + 1, b.getStartPosition() + 1, in + line + (b.statements().isEmpty() && !r.text(b).contains("\n") ? level : ""));
    else if (body != null) p.fix(fix, at, body.getStartPosition(), (at < body.getStartPosition() ? " {" : "{") + in + line + in).fix(fix, Code.end(body), Code.end(body), level + "}");
  }
  /** Whether a cast needs parentheses where the variable stands. */
  private static boolean isHeld(SimpleName s) {
    StructuralPropertyDescriptor at = s.getLocationInParent();
    return at == MethodInvocation.EXPRESSION_PROPERTY || at == QualifiedName.QUALIFIER_PROPERTY || at == FieldAccess.EXPRESSION_PROPERTY || at == ArrayAccess.ARRAY_PROPERTY || at == ExpressionMethodReference.EXPRESSION_PROPERTY || at == ClassInstanceCreation.EXPRESSION_PROPERTY;
  }
  private static final Set<String> CHANGING = Set.of("next", "previous", "read", "poll", "pop", "take", "remove", "put", "set", "add", "receive", "accept", "advance", "submit", "invoke", "call");
  /** Whether an expression could give something else the second time. */
  private static boolean isChanging(Expression e) {
    boolean[] found = { false };
    e.accept(new ASTVisitor() {
      @Override public boolean visit(MethodInvocation m) { String name = m.getName().getIdentifier(); int end = 0; while (end < name.length() && Character.isLowerCase(name.charAt(end))) end++; found[0] |= CHANGING.contains(name.substring(0, end)); return true; }
      @Override public boolean visit(ClassInstanceCreation m) { found[0] = true; return false; } @Override public boolean visit(Assignment m) { found[0] = true; return false; } @Override public boolean visit(PostfixExpression m) { found[0] = true; return false; }
      @Override public boolean visit(PrefixExpression m) { found[0] |= m.getOperator() == PrefixExpression.Operator.INCREMENT || m.getOperator() == PrefixExpression.Operator.DECREMENT; return true; }
    });
    return found[0];
  }
}
