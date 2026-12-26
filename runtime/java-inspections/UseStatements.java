import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Statements that look like something else than they do. */
final class UseStatements extends ASTVisitor {
  private final Report r;
  UseStatements(Report report) { r = report; }

  @Override public boolean visit(IfStatement n) { indent(n, n.getElseStatement() != null ? n.getElseStatement() : n.getThenStatement(), "if"); return true; }
  @Override public boolean visit(WhileStatement n) { indent(n, n.getBody(), "while"); return true; }
  @Override public boolean visit(DoStatement n) { indent(n, n.getBody(), "do"); return true; }
  @Override public boolean visit(EnhancedForStatement n) { indent(n, n.getBody(), "for"); return true; }
  @Override public boolean visit(ForStatement n) { indent(n, n.getBody(), "for"); removing(n); return true; }
  @Override public boolean visit(SwitchStatement n) { labels(n.statements()); return true; }
  @Override public boolean visit(SwitchExpression n) { labels(n.statements()); return true; }
  @Override public boolean visit(Assignment n) { if (n.getOperator() == Assignment.Operator.TIMES_ASSIGN || n.getOperator() == Assignment.Operator.DIVIDE_ASSIGN) divided(n); else if (n.getOperator() == Assignment.Operator.ASSIGN && Code.bare(n.getLeftHandSide()) instanceof SimpleName to) replaced(to); return true; }
  @Override public boolean visit(MethodDeclaration n) { if (n.getName().getIdentifier().equals("read") && n.parameters().isEmpty() && n.getBody() != null && n.resolveBinding() != null && Code.isA(n.resolveBinding().getDeclaringClass(), "java.io.InputStream")) bytes(n.getBody()); return true; }

  // ---- white space that lies about what belongs to a statement
  /** The column where the line of a place begins. */
  private int indent(int place) { int at = r.text.lastIndexOf('\n', place - 1) + 1, column = 0; for (; at < place && (r.text.charAt(at) == ' ' || r.text.charAt(at) == '\t'); at++) column += r.text.charAt(at) == '\t' ? 4 - column % 4 : 1; return column; }
  /** The start of the line, when nothing but white space stands before a node there; -1 otherwise. */
  private int line(ASTNode n) { int from = r.text.lastIndexOf('\n', n.getStartPosition() - 1) + 1; return r.text.substring(from, n.getStartPosition()).isBlank() ? from : -1; }
  private void indent(Statement n, Statement body, String word) {
    if (body instanceof Block || n instanceof IfStatement i && i.getElseStatement() instanceof IfStatement) return; int own = indent(n.getStartPosition()), within = indent(body.getStartPosition()), line = line(body);
    if (line >= 0 && line(n) >= 0 && within == own) { suspicious(line, body, word); return; }
    Statement next = Code.after(n); if (next == null || next instanceof SwitchCase || line(next) < 0) return; int then = indent(next.getStartPosition()); if (line >= 0 ? then >= within : line(n) >= 0 && then > own) suspicious(line(next), next, word);
  }
  private void suspicious(int line, Statement n, String word) { r.add("SuspiciousIndentAfterControlStatement", line, n.getStartPosition(), "The indentation doesn't show what belongs to the '" + word + "' above"); }

  private void labels(List<?> statements) { for (Object one : statements) if (one instanceof LabeledStatement l) r.add("TextLabelInSwitchStatement", l.getLabel(), "'" + l.getLabel().getIdentifier() + ":' is a label here and no 'case'"); }

  // ---- loops that skip an element
  /** "for (int i = 0; i < …; i++)" whose body calls "list.remove(i)": the element behind the removed one gets its number and is passed over. */
  private void removing(ForStatement loop) {
    if (loop.initializers().size() != 1 || loop.updaters().size() != 1 || !(loop.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || !(Code.bare(loop.getExpression()) instanceof InfixExpression test) || test.hasExtendedOperands()) return;
    IVariableBinding v = ((VariableDeclaration) d.fragments().get(0)).resolveBinding(); if (v == null || !Code.isPrimitive(v.getType(), "int") || ((VariableDeclaration) d.fragments().get(0)).getInitializer() == null) return; Expression update = Code.bare((Expression) loop.updaters().get(0));
    if (UseCode.step(update, v) != 1 || update instanceof Assignment a && a.getOperator() == Assignment.Operator.MINUS_ASSIGN || UseCode.isWrittenIn(loop.getBody(), v)) return; boolean left = v.isEqualTo(Code.variable(test.getLeftOperand())), right = v.isEqualTo(Code.variable(test.getRightOperand()));
    if (!switch (test.getOperator().toString()) { case "<", "<=" -> left; case ">", ">=" -> right; case "!=" -> left || right; default -> false; }) return;
    loop.getBody().accept(new ASTVisitor() {
      private boolean gone(Expression call, SimpleName name, IMethodBinding m, List<?> given) {
        if (m == null || !name.getIdentifier().equals("remove") || given.size() != 1 || !(Code.bare((Expression) given.get(0)) instanceof SimpleName one) || !v.isEqualTo(Code.variable(one)) || !Code.isA(m.getDeclaringClass(), "java.util.List") && !Code.isA(m.getDeclaringClass(), "java.util.AbstractList") || !Code.isPrimitive(m.getMethodDeclaration().getParameterTypes()[0], "int")) return true;
        if ((call.getParent() instanceof ExpressionStatement || call.getParent() instanceof YieldStatement y && y.isImplicit()) && call.getParent() instanceof Statement s && Code.loop(s) == loop && !isLast(s)) r.add("SuspiciousListRemoveInLoop", name, "The next element takes the place of the removed one, and the loop passes over it"); return true;
      }
      @Override public boolean visit(MethodInvocation n) { return gone(n, n.getName(), n.resolveMethodBinding(), n.arguments()); }
      @Override public boolean visit(SuperMethodInvocation n) { return gone(n, n.getName(), n.resolveMethodBinding(), n.arguments()); }
      /** Whether a statement behind this one ends the loop. */
      private boolean isLast(Statement s) {
        for (ASTNode at = s; at != loop; at = at.getParent()) {
          if (at instanceof TryStatement || at instanceof SynchronizedStatement) return true; if (!(at instanceof Statement here)) continue; if (here.getParent() instanceof IfStatement i && i.getThenStatement() == here && i.getElseStatement() != null && ends(i.getElseStatement())) return true;
          List<Statement> all = Code.siblings(here); for (int k = all.indexOf(here) + 1; k > 0 && k < all.size(); k++) if (ends(all.get(k))) return true;
        }
        return false;
      }
      private boolean isOwn(SimpleName label) { return loop.getParent() instanceof LabeledStatement l && Code.same(l.getLabel(), label); }
      private boolean ends(Statement s) {
        if (s instanceof Block b) return Code.list(b).stream().anyMatch(this::ends); if (s instanceof ReturnStatement || s instanceof ThrowStatement) return true; if (s instanceof ContinueStatement c) return c.getLabel() != null && !isOwn(c.getLabel());
        if (!(s instanceof BreakStatement b)) return false; if (b.getLabel() != null) return isOwn(b.getLabel()); ASTNode up = b.getParent(); while (!Code.isLoop(up) && !(up instanceof SwitchStatement)) up = up.getParent(); return up == loop;
      }
    });
  }

  // ---- numbers
  /** "x *= a / b" with whole numbers: the rest of the division is lost before it is multiplied. */
  /** "@SafeVarargs" promises something about the array of the caller, so nothing else may take its place. */
  private void replaced(SimpleName to) {
    if (!r.on("SafeVarargsHasNoEffect")) return; ASTNode up = to; while (!(up instanceof BodyDeclaration || up instanceof LambdaExpression)) up = up.getParent(); if (!(up instanceof MethodDeclaration m) || !Code.hasAnnotation(m.resolveBinding(), "java.lang.SafeVarargs")) return;
    List<?> all = m.isCompactConstructor() ? ((RecordDeclaration) m.getParent()).recordComponents() : m.parameters(); if (!all.isEmpty() && all.get(all.size() - 1) instanceof SingleVariableDeclaration last && last.isVarargs() && last.getName().getIdentifier().equals(to.getIdentifier())) r.add("SafeVarargsHasNoEffect", to, "'" + to.getIdentifier() + "' holds another array from here on, about which '@SafeVarargs' says nothing");
  }
  private void divided(Assignment n) {
    Expression right = Code.bare(n.getRightHandSide()); if (!(right instanceof InfixExpression x) || x.getOperator() != InfixExpression.Operator.DIVIDE || x.hasExtendedOperands() || x.getLeftOperand() instanceof InfixExpression l && l.getOperator() == InfixExpression.Operator.DIVIDE) return;
    if (!Common.isCounted(Code.type(x.getLeftOperand())) || !Common.isCounted(Code.type(x.getRightOperand()))) return; Long a = Code.whole(x.getLeftOperand()), b = Code.whole(x.getRightOperand()); if (b != null && (b == 0 || b == 1 || b == -1) || a != null && (a == 0 || b != null && a % b == 0)) return;
    if ((a == null || b == null) && r.on("SuspiciousIntegerDivAssignment.!myReportPossiblyExactDivision")) return; Expression first = x.getLeftOperand();
    r.add("SuspiciousIntegerDivAssignment", n, "The division of whole numbers drops its rest before the result is used in '" + n.getOperator() + "'").fix("Cast to double", first, first instanceof NumberLiteral l && l.getToken().matches("[1-9][0-9_]*") ? l.getToken() + ".0" : "(double) " + r.text(first));
  }

  private void bytes(Block body) {
    body.accept(new ASTVisitor() {
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(TypeDeclarationStatement n) { return false; }
      @Override public boolean visit(ReturnStatement n) {
        Expression e = n.getExpression(); if (e == null || !Code.isPrimitive(Code.type(e), "byte") && !Code.is(Code.type(e), "java.lang.Byte")) return true;
        // The -1 of "end ? -1 : next" has to stay one: only the other side changes.
        Expression bytes = e instanceof ConditionalExpression c ? Code.isWholeValue(c.getThenExpression(), -1) ? c.getElseExpression() : Code.isWholeValue(c.getElseExpression(), -1) ? c.getThenExpression() : e : e; boolean loose = bytes instanceof ConditionalExpression || bytes instanceof Assignment;
        r.add("SuspiciousReturnByteInputStream", e, "A byte below 0 looks like the end of the stream here").fix("Convert to an unsigned byte", bytes, (loose ? "(" + r.text(bytes) + ")" : r.text(bytes)) + " & 0xFF"); return true;
      }
    });
  }
}
