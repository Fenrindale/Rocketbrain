import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Jumps to where the code goes anyway, and the branch of a switch that no value reaches. */
final class RedundancyLeaving {
  private final Report r; private final RedundancyCode code;
  RedundancyLeaving(RedundancyCode code) { this.code = code; r = code.r; }

  void jump(BreakStatement n) { if (r.on("UnnecessaryBreak") && isLast(n)) removeBreak(n); if (n.getLabel() != null && r.on("UnnecessaryLabelOnBreakStatement")) label("UnnecessaryLabelOnBreakStatement", n, n.getLabel(), "break"); }
  void jump(ContinueStatement n) { if (n.getLabel() != null && r.on("UnnecessaryLabelOnContinueStatement")) label("UnnecessaryLabelOnContinueStatement", n, n.getLabel(), "continue"); }
  private void removeBreak(BreakStatement n) {
    Report.Problem problem = r.add("UnnecessaryBreak", n.getStartPosition(), n.getStartPosition() + 5, "The code goes on at the same place without this 'break'"); String title = "Remove unnecessary 'break'";
    ASTNode own = n.getParent() instanceof LabeledStatement ? n.getParent() : n;
    if (own.getParent() instanceof Block || own.getParent() instanceof SwitchStatement) code.remove(problem, title, own.getStartPosition(), Code.end(own)); else problem.fix(title, n, "{" + r.line(n.getStartPosition()) + "}");
  }
  /** Whether nothing comes after a jump before the place it jumps to. */
  private static boolean isLast(BreakStatement n) {
    for (ASTNode at = n, up = n.getParent(); up != null; at = up, up = up.getParent()) {
      if (up instanceof LabeledStatement l) { if (n.getLabel() != null && l.getLabel().getIdentifier().equals(n.getLabel().getIdentifier())) return !(l.getBody() instanceof SwitchStatement) && !Code.isLoop(l.getBody()); }
      else if (up instanceof SwitchStatement s) { List<?> all = s.statements(); boolean rules = all.stream().anyMatch(item -> item instanceof SwitchCase c && c.isSwitchLabeledRule()); if (n.getLabel() == null) return rules; if (!rules && all.indexOf(at) != all.size() - 1) return false; }
      else if (up instanceof Block b) { if (b.statements().indexOf(at) != b.statements().size() - 1) return false; }
      else if (!(up instanceof IfStatement || up instanceof TryStatement || up instanceof CatchClause || up instanceof SynchronizedStatement)) return false;
    }
    return false;
  }
  private void label(String id, Statement jump, SimpleName label, String word) {
    for (ASTNode up = jump.getParent(); up != null; up = up.getParent()) if (Code.isLoop(up) || up instanceof SwitchStatement && word.equals("break")) {
      int from = label.getStartPosition(); while (Character.isWhitespace(r.text.charAt(from - 1))) from--; if (!(up.getParent() instanceof LabeledStatement l) || !l.getLabel().getIdentifier().equals(label.getIdentifier())) return;
      r.add(id, label, "'" + word + "' already means the statement with the label '" + label.getIdentifier() + "'").fix("Remove label", from, Code.end(label), ""); return;
    }
  }

  void choose(ASTNode n, Expression of, List<?> statements) {
    if (!r.on("UnnecessaryDefault") || Code.type(of) == null) return; SwitchCase own = null; Expression word = null; List<List<Expression>> rows = new ArrayList<>();
    for (Object item : statements) if (item instanceof SwitchCase c) { if (c.isDefault()) own = c; for (Object one : c.expressions()) if (one instanceof CaseDefaultExpression d) { own = c; word = d; } else for (Expression each : each((Expression) one)) rows.add(List.of(each)); }
    if (own == null || !isCovered(List.of(Code.type(of)), rows, new int[] { 20_000 })) return;
    int at = statements.indexOf(own), end = at + 1; while (end < statements.size() && !(statements.get(end) instanceof SwitchCase)) end++; List<?> mine = statements.subList(at + 1, end); boolean offered = n instanceof SwitchStatement;
    if (offered && (mine.size() == 1 && mine.get(0) instanceof ThrowStatement || isEnd(n)) || isFirstValue(n)) return;
    // A branch that others run into, or that begins with other values, keeps its statements.
    boolean shared = at > 0 && !own.isSwitchLabeledRule() && (statements.get(at - 1) instanceof SwitchCase || !Code.leaves((Statement) statements.get(at - 1))); String title = "Remove 'default' branch"; int from = word != null ? word.getStartPosition() : own.getStartPosition();
    Report.Problem problem = r.add("UnnecessaryDefault", from, from + 7, "The other branches already take every value of '" + RedundancyCode.simple(Code.type(of)) + "'"); if (offered && !r.on("UnnecessaryDefault.!onlyReportSwitchExpressions")) problem.offered();
    if (word != null) { List<?> all = own.expressions(); int place = all.indexOf(word); if (place > 0) problem.fix(title, Code.end((ASTNode) all.get(place - 1)), Code.end(word), ""); }
    else code.remove(problem, title, own.getStartPosition(), shared || mine.isEmpty() ? Code.end(own) : Code.end((ASTNode) mine.get(mine.size() - 1)));
  }
  /** Whether a switch is the end of code that has to give a value: without the branch the compiler takes it for open. */
  private static boolean isEnd(ASTNode n) {
    for (ASTNode at = n, up = n.getParent(); ; at = up, up = up.getParent()) {
      if (up instanceof MethodDeclaration m) return m.getReturnType2() != null && !m.getReturnType2().toString().equals("void"); if (up instanceof LambdaExpression l) return l.resolveMethodBinding() != null && !l.resolveMethodBinding().getReturnType().getName().equals("void");
      if (up instanceof SwitchExpression) return true; if (up instanceof Block b ? b.statements().indexOf(at) != b.statements().size() - 1 : !(up instanceof IfStatement || up instanceof LabeledStatement || up instanceof TryStatement || up instanceof CatchClause || up instanceof SynchronizedStatement)) return false;
    }
  }
  private static boolean isSet(SimpleName use) { return Code.outmost(use).getParent() instanceof Assignment a && a.getLeftHandSide() == Code.outmost(use) && a.getOperator() == Assignment.Operator.ASSIGN; }
  /** Whether the statement of an expression always runs before the switch. */
  private static boolean isBefore(ASTNode n, ASTNode choice) { while (!(n instanceof Statement)) n = n.getParent(); if (!(n instanceof ExpressionStatement)) return false; for (ASTNode up = choice; up != null; up = up.getParent()) if (up == n.getParent()) return true; return false; }
  /** Whether a switch gives a variable its first value: without the branch the compiler doesn't know that it has one. */
  private static boolean isFirstValue(ASTNode choice) {
    boolean[] first = { false }; choice.accept(new ASTVisitor() {
      @Override public boolean visit(Assignment n) {
        IVariableBinding v = Code.variable(n.getLeftHandSide()); if (v == null || v.isParameter()) return true; ASTNode body = choice; while (body.getParent() != null && !(v.isField() ? body instanceof AbstractTypeDeclaration : body instanceof BodyDeclaration)) body = body.getParent();
        if (v.isField() ? !Modifier.isFinal(v.getModifiers()) : Code.uses(body, v).stream().anyMatch(use -> use.getStartPosition() < choice.getStartPosition() && isSet(use) && isBefore(use, choice)) || Code.uses(body, v).stream().noneMatch(use -> use.getStartPosition() > Code.end(choice) && !isSet(use))) return true;
        body.accept(new ASTVisitor() { @Override public boolean visit(VariableDeclarationFragment f) { first[0] |= f.getInitializer() == null && f.resolveBinding() != null && v.isEqualTo(f.resolveBinding()) && (v.isField() || f.getStartPosition() < choice.getStartPosition()); return true; } });
        return true;
      } }); return first[0];
  }
  /** The patterns and constants of a branch, without a condition that is always true. */
  private static List<Expression> each(Expression one) {
    if (one instanceof EitherOrMultiPattern all) return all.patterns().stream().flatMap(p -> each(p).stream()).toList(); return one instanceof GuardedPattern g ? Boolean.TRUE.equals(g.getExpression().resolveConstantExpressionValue()) ? each(g.getPattern()) : List.of() : List.of(one);
  }
  /** Whether patterns take every value of some types that stand side by side. A null in a row takes everything. */
  private boolean isCovered(List<ITypeBinding> types, List<List<Expression>> rows, int[] left) {
    if (rows.isEmpty() || left[0]-- <= 0) return false; if (types.isEmpty()) return true; ITypeBinding type = types.get(0); List<ITypeBinding> rest = types.subList(1, types.size());
    if (isCovered(rest, rows.stream().filter(row -> isWhole(row.get(0), type)).map(row -> row.subList(1, row.size())).toList(), left)) return true; if (type.isTypeVariable() || type.isCapture() || type.isWildcardType()) { for (ITypeBinding bound : type.isWildcardType() ? new ITypeBinding[] { type.getErasure() } : type.getTypeBounds()) if (isCovered(with(List.of(bound), rest), rows, left)) return true; return false; }
    if (type.isEnum()) { int count = 0; for (IVariableBinding f : type.getDeclaredFields()) if (f.isEnumConstant()) { count++; if (!isCovered(rest, rows.stream().filter(row -> isWhole(row.get(0), type) || f.isEqualTo(Code.variable(row.get(0)))).map(row -> row.subList(1, row.size())).toList(), left)) return false; } return count > 0; }
    if (type.isRecord()) {
      List<ITypeBinding> parts = null; List<List<Expression>> open = new ArrayList<>(); for (List<Expression> row : rows) if (row.get(0) instanceof RecordPattern p && p.getPatternType().resolveBinding() instanceof ITypeBinding own && own.getErasure().isEqualTo(type.getErasure())) { if (parts == null) parts = parts(own.isParameterizedType() ? own : type); if (parts.size() != p.patterns().size()) return false; boolean plain = true; List<ITypeBinding> declared = parts(own.getTypeDeclaration());
        // The original looks no further into the parts of a record: their patterns name a type, and one below the declared type counts only where that is open.
        for (int i = 0; i < parts.size(); i++) { boolean isOpen = declared.get(i).isTypeVariable(); if (isOpen && p.patterns().get(i) instanceof RecordPattern) return false; plain &= isOpen || isWhole(p.patterns().get(i), parts.get(i)); }
        if (plain) open.add(with(p.patterns(), row.subList(1, row.size()))); }
      if (parts == null) return false; int count = parts.size(); for (List<Expression> row : rows) if (isWhole(row.get(0), type)) open.add(with(java.util.Collections.nCopies(count, null), row.subList(1, row.size()))); return isCovered(with(parts, rest), open, left);
    }
    if (!Modifier.isSealed(type.getModifiers()) || type.isClass() && !Modifier.isAbstract(type.getModifiers())) return false; List<ITypeBinding> below = code.r.lookup().permitted(type); return !below.isEmpty() && below.stream().allMatch(one -> one != null && (!one.isCastCompatible(type) || isCovered(with(List.of(one), rest), rows, left)));
  }
  private static <T> List<T> with(List<? extends T> first, List<? extends T> more) { List<T> all = new ArrayList<>(first); all.addAll(more); return all; }
  private static List<ITypeBinding> parts(ITypeBinding record) { List<ITypeBinding> all = new ArrayList<>(); for (IVariableBinding f : record.getDeclaredFields()) if (!Modifier.isStatic(f.getModifiers())) all.add(f.getType()); return all; }
  /** Whether a pattern takes every value of a type. */
  private static boolean isWhole(Expression one, ITypeBinding type) { if (one == null) return true; ITypeBinding own = one instanceof TypePattern t ? Code.declaredType(t.getPatternVariable2()) : null; return own != null && (own.isEqualTo(type) || type.getErasure().isSubTypeCompatible(own.getErasure())); }
}
