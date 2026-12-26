import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** What can be done about the problems that only all files together show. The tree of the file need not know any types. */
final class DeclarationFixes {
  private DeclarationFixes() {}
  /** more: what Usage gave along with the problem. */
  static void add(Report r, Report.Problem problem, String more) {
    if (more == null || !(NodeFinder.perform(r.unit, problem.start, problem.end - problem.start) instanceof SimpleName name)) return;
    if (problem.id.equals("RedundantMethodOverride") && name.getParent() instanceof MethodDeclaration n) DeclarationMethods.override(r, problem, n, more);
    if (problem.id.equals("NonFinalFieldInEnum") && name.getParent() instanceof VariableDeclarationFragment f && f.getParent() instanceof FieldDeclaration n) new DeclarationEdits(r).makeFinal(problem, n, f);
    if (problem.id.equals("UnusedReturnValue") && name.getParent() instanceof MethodDeclaration n) quiet(r, problem, n);
    if (problem.id.equals("SameParameterValue") && !more.isEmpty() && name.getParent() instanceof SingleVariableDeclaration p && p.getParent() instanceof MethodDeclaration n) value(r, problem, p, n, more.split("\t"));
  }

  /** The value moves from the calls into the method. */
  private static void value(Report r, Report.Problem problem, SingleVariableDeclaration p, MethodDeclaration n, String[] more) {
    int index = Integer.parseInt(more[0]); String code = more[2], key = p.isVarargs() ? code : more[1], own = p.getName().getIdentifier(); List<int[]> cuts = new ArrayList<>(); List<?> all = n.parameters();
    cuts.add(index > 0 ? new int[] { Code.end((ASTNode) all.get(index - 1)), Code.end(p) } : new int[] { p.getStartPosition(), all.size() > 1 ? ((ASTNode) all.get(1)).getStartPosition() : Code.end(p) }); for (int i = 3; i + 1 < more.length; i += 2) cuts.add(new int[] { Integer.parseInt(more[i]), Integer.parseInt(more[i + 1]) });
    // A comment that stands there would be lost.
    for (Object item : r.unit.getCommentList()) for (int[] cut : cuts) if (((ASTNode) item).getStartPosition() >= cut[0] && Code.end((ASTNode) item) <= cut[1]) return;
    List<SimpleName> reads = new ArrayList<>(); boolean[] odd = { false }; String type = p.getType().toString(), plain = kind(code); boolean isPlain = p.getType().isPrimitiveType() && !p.isVarargs(), isNumber = !plain.isEmpty() && !plain.equals("String");
    if (n.getBody() != null) n.getBody().accept(new ASTVisitor() { @Override public boolean visit(SimpleName one) { if (one.getIdentifier().equals(own)) { if (one.getParent() instanceof VariableDeclaration v && v.getName() == one) odd[0] = true; else if (isRead(one)) reads.add(one); } return false; } });
    if (odd[0] || isPlain && plain.isEmpty() && !type.equals("boolean") && !type.equals("int") && !reads.isEmpty()) return; String title = "Inline value '" + (key.matches("(?s)([\"']).*\\1") || key.matches("-?\\d.*f") ? key.substring(key.charAt(0) == '"' || key.charAt(0) == '\'' ? 1 : 0, key.length() - 1) : key) + "' for parameter '" + own + "'";
    for (SimpleName one : reads) {
      ASTNode up = one.getParent(); boolean isGiven = one.getLocationInParent().isChildListProperty() && !(up instanceof InfixExpression || up instanceof ArrayInitializer), isAsked = one.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY || one.getLocationInParent() == FieldAccess.EXPRESSION_PROPERTY || up instanceof QualifiedName, isCast = code.startsWith("("); String text = code;
      boolean isOwn = !p.isVarargs() && !isPlain && !isNumber && n.typeParameters().stream().anyMatch(t -> type.matches(".*\\b" + ((TypeParameter) t).getName() + "\\b.*"));
      if (p.isVarargs()) text = "new " + type + "[]{" + code + "}"; else if (isOwn || !isClear(one, p) && (isPlain ? !plain.isEmpty() && !plain.equals(type) : (code.equals("null") || isNumber) && (isGiven || isAsked))) { text = "(" + type + ") " + code; isCast = true; }
      if (isAsked && isCast) text = "(" + text + ")"; else if (text.startsWith("-") && one.getStartPosition() > 0 && r.text.charAt(one.getStartPosition() - 1) == '-') text = " " + text; problem.fix(title, one, text);
    }
    for (int[] cut : cuts) problem.fix(title, cut[0], cut[1], "");
  }
  /** The method gives nothing any more: of each value stays what it does. */
  private static void quiet(Report r, Report.Problem problem, MethodDeclaration n) {
    if (n.getReturnType2() == null || !n.extraDimensions().isEmpty() || n.getBody() == null) return; String title = "Make method 'void'"; LayoutHelp h = new LayoutHelp(r); Map<ReturnStatement, List<String>> all = new LinkedHashMap<>(); boolean[] odd = { false };
    n.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(ReturnStatement s) { List<String> stays = new ArrayList<>(); odd[0] |= s.getExpression() == null || !h.comments(s.getStartPosition(), Code.end(s)).isEmpty() || !LayoutPure.effects(h, s.getExpression(), h.indent(s) + (isListed(s) ? "" : h.step()), stays); if (!isLast(s, n.getBody())) stays.add("return;"); all.put(s, stays); return false; }
      @Override public boolean visit(LambdaExpression s) { return false; } @Override public boolean visit(AnonymousClassDeclaration s) { return false; } @Override public boolean visit(TypeDeclarationStatement s) { return false; }
    });
    if (odd[0]) return; problem.fix(title, n.getReturnType2(), "void");
    all.forEach((s, stays) -> { String in = h.indent(s); if (!isListed(s)) problem.fix(title, s, stays.isEmpty() ? "{ }" : stays.size() == 1 ? stays.get(0) : h.block(String.join(h.end + in + h.step(), stays), in)); else if (stays.isEmpty()) LevelHelp.drop(problem, r, title, s); else problem.fix(title, s, String.join(h.end + in, stays)); });
  }
  private static boolean isListed(Statement s) { return s.getParent() instanceof Block || s.getParent() instanceof SwitchStatement; }
  /** Whether the method ends when a statement does. */
  private static boolean isLast(ASTNode s, Block body) {
    if (s == body) return true; ASTNode up = s.getParent(); if (up instanceof Block b && b.statements().get(b.statements().size() - 1) != s || up instanceof TryStatement t && t.getFinally() == s) return false;
    if (up instanceof SwitchStatement w && w.statements().get(w.statements().size() - 1) != s && !(w.statements().get(w.statements().indexOf(s) - 1) instanceof SwitchCase c && c.isSwitchLabeledRule())) return false;
    return (up instanceof Block || up instanceof SwitchStatement || up instanceof IfStatement || up instanceof TryStatement || up instanceof CatchClause || up instanceof SynchronizedStatement || up instanceof LabeledStatement) && isLast(up, body);
  }
  /** Whether a method gets the parameter, and no other one could be meant when it gets the value itself. That shows only in a tree with types. */
  private static boolean isClear(SimpleName n, SingleVariableDeclaration p) {
    if (n.getLocationInParent() != MethodInvocation.ARGUMENTS_PROPERTY || p.resolveBinding() == null || ((MethodInvocation) n.getParent()).resolveMethodBinding() == null) return false; MethodInvocation call = (MethodInvocation) n.getParent(); IMethodBinding used = call.resolveMethodBinding().getMethodDeclaration();
    if (used.isVarargs() || !used.getParameterTypes()[call.arguments().indexOf(n)].isEqualTo(p.resolveBinding().getType())) return false;
    for (ITypeBinding t = used.getDeclaringClass(); t != null; t = t.getSuperclass()) for (IMethodBinding other : t.getDeclaredMethods()) if (other.getName().equals(used.getName()) && !used.isSubsignature(other) && (other.isVarargs() || other.getParameterTypes().length == used.getParameterTypes().length)) return false; return true;
  }
  /** Whether a name can mean the parameter, and not a member or a label. */
  private static boolean isRead(SimpleName n) {
    ASTNode up = n.getParent(); return !(up instanceof FieldAccess f && f.getName() == n || up instanceof SuperFieldAccess || up instanceof QualifiedName q && q.getName() == n || up instanceof MethodInvocation m && m.getName() == n || up instanceof SuperMethodInvocation s && s.getName() == n || up instanceof MethodReference || up instanceof Type || up instanceof LabeledStatement || up instanceof BreakStatement || up instanceof ContinueStatement || up instanceof MemberValuePair || up instanceof MethodDeclaration || up instanceof AbstractTypeDeclaration);
  }
  /** The type of a written value, or nothing for a name. */
  private static String kind(String code) {
    return code.equals("true") || code.equals("false") ? "boolean" : code.startsWith("\"") ? "String" : code.startsWith("'") ? "char" : code.startsWith("(byte)") ? "byte" : code.startsWith("(short)") ? "short" : !code.matches("-?\\d.*") ? "" : code.endsWith("L") ? "long" : code.endsWith("f") ? "float" : code.matches(".*[.E].*") ? "double" : "int";
  }
}
