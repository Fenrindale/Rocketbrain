import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections that look at statements and at the variables of a method. */
final class StatementChecks extends ASTVisitor {
  private final Report r; private final StatementText t; private final StatementEffects effects; private final StatementIfs ifs; private final StatementLoops loops; private final StatementArrays arrays; private final StatementSwitches switches; private final StatementChains chains; private final StatementTries tries; private final StatementResources resources; private final StatementLocks locks; private final StatementCalls calls; private final StatementVariables variables; private final StatementContents contents; private final StatementBuilders builders; private final StatementAdds adds; private final StatementPatterns patterns;
  StatementChecks(Report report) { r = report; t = new StatementText(report); effects = new StatementEffects(report); StatementEffects asking = new StatementEffects(report, true); ifs = new StatementIfs(t, effects, asking); loops = new StatementLoops(t); arrays = new StatementArrays(t, effects); StatementRules rules = new StatementRules(t); switches = new StatementSwitches(rules, effects); chains = new StatementChains(rules, asking); tries = new StatementTries(t); resources = new StatementResources(t); locks = new StatementLocks(t); calls = new StatementCalls(r, effects); variables = new StatementVariables(t, effects); contents = new StatementContents(r, effects); builders = new StatementBuilders(r, effects); adds = new StatementAdds(t); patterns = new StatementPatterns(t); }
  private static int wordEnd(ASTNode n, String word) { return n.getStartPosition() + word.length(); }

  // ---- if
  private boolean hasWords(Block b) { String all = r.text(b); return all.length() > 2 && !all.substring(1, all.length() - 1).isBlank(); }
  @Override public boolean visit(IfStatement n) { ifs.look(n); if (r.on("IfCanBeSwitch")) chains.look(n); return true; }
  @Override public boolean visit(InfixExpression n) { if (r.on("DuplicateCondition")) ifs.asked(n); return true; }

  @Override public boolean visit(SwitchStatement n) { switches.look(n, n.getExpression(), n.statements()); return true; }
  @Override public boolean visit(SwitchExpression n) { switches.look(n, n.getExpression(), n.statements()); return true; }

  // ---- loops
  @Override public boolean visit(ForStatement n) { loops.look(n); arrays.look(n); return true; }
  @Override public boolean visit(EnhancedForStatement n) { loops.look(n); arrays.look(n); return true; }
  @Override public boolean visit(WhileStatement n) { loops.look(n); arrays.look(n); return true; }
  @Override public boolean visit(DoStatement n) { loops.look(n); return true; }
  @Override public boolean visit(MethodInvocation n) { arrays.look(n); return true; }
  @Override public boolean visit(BreakStatement n) { tries.jumped(n, "break"); return true; }
  @Override public boolean visit(ContinueStatement n) {
    tries.jumped(n, "continue");
    if (r.on("UnnecessaryContinue") && StatementFlow.closed(n, r.on("UnnecessaryContinue.ignoreInThenBranch")) instanceof Statement loop && loop == StatementFlow.target(n)) last(n, "UnnecessaryContinue", "continue", "The next round of the loop starts here anyway"); return true;
  }
  /** A jump at the end, where its place leads to anyway. */
  private void last(Statement n, String id, String word, String message) {
    Report.Problem p = r.add(id, n.getStartPosition(), wordEnd(n, word), message); String title = "Remove unnecessary '" + word + "'", words = t.saved(n.getStartPosition(), Code.end(n), t.indent(n)).stripTrailing(); if (!StatementText.isListed(n)) p.fix(title, n, words.isEmpty() ? t.block("", t.indent(n)) : t.block(words, t.indent(n))); else t.leave(p, title, n, words);
  }

  // ---- try, return, synchronized
  @Override public boolean visit(TryStatement n) {
    if (n.getFinally() != null && n.getFinally().statements().isEmpty()) { int at = n.getFinally().getStartPosition(); while (at > 0 && !r.text.startsWith("finally", at)) at--; r.add("EmptyFinallyBlock", at, at + 7, "The 'finally' block is empty"); }
    for (Object item : n.catchClauses()) { CatchClause c = (CatchClause) item; String name = c.getException().getName().getIdentifier(); if (c.getBody().statements().isEmpty() && !name.equals("ignore") && !name.equals("ignored") && !name.equals("_") && !(r.on("CatchMayIgnoreException.m_ignoreCatchBlocksWithComments") && hasWords(c.getBody()))) { Report.Problem empty = r.add("CatchMayIgnoreException", c.getStartPosition(), c.getStartPosition() + 5, "The 'catch' block is empty"); if (!Code.isTaken(c, "ignored")) empty.fix("Rename '" + name + "' to 'ignored'", c.getException().getName(), "ignored"); } }
    tries.look(n); resources.look(n); return true;
  }

  @Override public boolean visit(ReturnStatement n) {
    if (n.getExpression() == null && r.on("UnnecessaryReturn") && StatementFlow.closed(n, r.on("UnnecessaryReturn.ignoreInThenBranch")) instanceof ASTNode in && !Code.isLoop(in)) last(n, "UnnecessaryReturn", "return", "The " + (in instanceof LambdaExpression ? "lambda" : ((MethodDeclaration) in).isConstructor() ? "constructor" : "method") + " ends here anyway");
    tries.jumped(n); return true;
  }
  @Override public boolean visit(ThrowStatement n) { tries.jumped(n); return true; }
  @Override public boolean visit(SynchronizedStatement n) { locks.look(n); return true; }
  @Override public boolean visit(AssertStatement n) { calls.look(n); return true; }

  // ---- variables
  @Override public boolean visit(VariableDeclarationStatement n) { local(n.fragments(), n.getType(), Code.body(n)); variables.look(n); return true; }
  @Override public boolean visit(VariableDeclarationExpression n) { local(n.fragments(), n.getType(), Code.body(n)); variables.look(n); return true; }
  private void local(List<?> fragments, Type type, ASTNode in) { for (Object item : fragments) if (item instanceof VariableDeclarationFragment f && f.resolveBinding() != null) { contents.look(in, f, f.resolveBinding()); builders.look(in, f, f.resolveBinding()); } builders.local(fragments, type, in); }
  @Override public boolean visit(MethodDeclaration n) { calls.look(n); return true; }
  /** What others say about a private field that this file holds as a whole. */
  void contents(ASTNode in, VariableDeclarationFragment f, IVariableBinding v) { contents.look(in.getRoot(), f, v); builders.look(in.getRoot(), f, v); }
  @Override public boolean visit(FieldDeclaration n) {
    // Nobody outside the file sees a field without a modifier in a private class either.
    if (!Modifier.isPrivate(n.getModifiers()) && !Modifier.isPublic(n.getModifiers()) && !Modifier.isProtected(n.getModifiers()) && n.getParent() instanceof AbstractTypeDeclaration in && Modifier.isPrivate(in.getModifiers())) for (Object item : n.fragments()) if (item instanceof VariableDeclarationFragment f && f.resolveBinding() != null) contents.look(n.getRoot(), f, f.resolveBinding());
    return true;
  }
  @Override public boolean visit(ExpressionStatement n) { adds.look(n); return true; }
  @Override public boolean visit(CastExpression n) { patterns.look(n); return true; }
}
