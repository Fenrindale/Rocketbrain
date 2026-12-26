import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Casts behind an instanceof that asked for the same: if (x instanceof T) { T t = (T) x; … } */
final class StatementPatterns {
  private static final String ID = "PatternVariableCanBeUsed";
  private final StatementText t; private final Report r;
  StatementPatterns(StatementText text) { t = text; r = text.r; }

  /** An instanceof that is true at a place. Nothing may set the variable from the given position on. */
  private record Test(Expression asked, int from) {
    Expression operand() { return asked instanceof InstanceofExpression i ? i.getLeftOperand() : ((PatternInstanceofExpression) asked).getLeftOperand(); }
    SingleVariableDeclaration known() { return asked instanceof PatternInstanceofExpression p && p.getPattern() instanceof TypePattern y && y.getPatternVariable2() instanceof SingleVariableDeclaration v ? v : null; }
    Type type() { return asked instanceof InstanceofExpression i ? i.getRightOperand() : known() == null ? null : known().getType(); }
  }

  void look(CastExpression c) {
    if (r.level < 16 || !r.on(ID)) return; VariableDeclarationFragment f = Code.above(c) instanceof VariableDeclarationFragment x ? x : null;
    if (f != null && isSame(f, c)) variable(c, f); if (f == null || c.getParent() instanceof ParenthesizedExpression) value(c);
  }
  private static boolean isSame(VariableDeclarationFragment f, CastExpression c) { Type type = f.getParent() instanceof VariableDeclarationStatement s ? s.getType() : f.getParent() instanceof VariableDeclarationExpression e && e.getParent() instanceof ForStatement ? e.getType() : null; ITypeBinding given = c.getType().resolveBinding(); return type != null && given != null && f.resolveBinding() != null && (type.isVar() || given.isEqualTo(f.resolveBinding().getType())); }

  // ---- T t = (T) x;
  private void variable(CastExpression c, VariableDeclarationFragment f) {
    Test test = test(c, true); ASTNode body = Code.body(f); if (test == null || body == null) return; String name = f.getName().getIdentifier(); List<SimpleName> uses = Code.uses(body, f.resolveBinding()); boolean set = uses.stream().anyMatch(Code::isWritten);
    if (test.known() != null) {
      String known = test.known().getName().getIdentifier(), title = "Replace '" + name + "' with existing pattern variable '" + known + "'"; Report.Problem p = r.add(ID, f.getName(), "'" + name + "' is the same as the pattern variable '" + known + "'"); if (set) return;
      for (SimpleName use : uses) p.fix(title, use, known); t.undeclare(p, title, f); return;
    }
    // The pattern variable has the narrower type then.
    ITypeBinding asked = test.type().resolveBinding(); if (!asked.getErasure().isEqualTo(c.getType().resolveBinding().getErasure())) for (SimpleName use : uses) if (Code.isWritten(use)) { ITypeBinding value = Code.isSet(use) ? Code.type(((Assignment) Code.above(use)).getRightHandSide()) : null; if (value == null || !value.isAssignmentCompatible(asked)) return; }
    List<VariableDeclarationFragment> twins = new ArrayList<>(); List<ASTNode> places = known(test.asked()); boolean[] found = { false, isHidden(f, test) };
    for (ASTNode place : places) place.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) {
        if (!n.getIdentifier().equals(name) || n == f.getName() || uses.contains(n) || !(n.resolveBinding() instanceof IVariableBinding other)) return true;
        if (other.isField()) found[1] |= !n.isDeclaration() && Code.reference(n) == n; else if (n.getParent() instanceof VariableDeclarationFragment x && x.getName() == n) { if (isTwin(x, test, c)) twins.add(x); else found[1] = true; found[0] |= places.contains(x.getParent()); } else found[1] |= n.isDeclaration(); return true;
      }
    });
    if (found[0]) return; for (VariableDeclarationFragment x : twins) found[1] |= set || Code.uses(body, x.resolveBinding()).stream().anyMatch(Code::isWritten);
    Report.Problem p = r.add(ID, f.getName(), "'" + name + "' can be a pattern variable of the 'instanceof' before it"); if (found[1]) return; String title = "Replace '" + name + "' with pattern variable"; StringBuilder notes = new StringBuilder();
    for (Object item : f.getParent() instanceof VariableDeclarationStatement s ? s.modifiers() : ((VariableDeclarationExpression) f.getParent()).modifiers()) if (item instanceof Annotation a) notes.append(t.text(a)).append(' '); p.fix(title, test.type(), notes + pattern(test, c) + " " + name); t.undeclare(p, title, f); for (VariableDeclarationFragment x : twins) t.undeclare(p, title, x);
  }
  /** Another variable of the same name with the same value, in another branch. */
  private boolean isTwin(VariableDeclarationFragment f, Test test, CastExpression c) { return Code.bare(f.getInitializer()) instanceof CastExpression same && isSame(f, same) && Code.same(same.getType(), c.getType()) && test(same, true) instanceof Test own && own.asked() == test.asked(); }
  /** Whether the name means something else where the instanceof stands: a class between them lets both be. */
  private static boolean isHidden(VariableDeclarationFragment f, Test test) { return Code.around(f, AnonymousClassDeclaration.class) != Code.around(test.asked(), AnonymousClassDeclaration.class) && Code.isTaken(test.asked(), f.getName().getIdentifier()); }

  // ---- another use of (T) x
  private void value(CastExpression c) {
    if (!(c.getExpression() instanceof Name) && !(c.getExpression() instanceof FieldAccess)) return; Test test = test(c, false); if (test == null) return;
    if (test.known() != null) { String known = test.known().getName().getIdentifier(); instead(r.add(ID, c.getType(), "The pattern variable '" + known + "' already has this type"), "Replace cast expression with existing pattern variable '" + known + "'", c, known); return; }
    String title = "Replace cast expressions with pattern variable", name = StatementNames.free(test.asked(), StatementNames.pattern(c.getType().resolveBinding(), c)); Report.Problem p = r.add(ID, c, "A pattern variable of the 'instanceof' before it can stand here"); if (!r.on(ID + ".reportAlsoCastWithIntroducingNewVariable")) p.offered(); p.fix(title, test.type(), pattern(test, c) + " " + name);
    for (ASTNode place : known(test.asked())) place.accept(new ASTVisitor() { @Override public boolean visit(CastExpression x) { if (x == c || Code.same(x.getType(), c.getType()) && test(x, false) instanceof Test own && own.asked() == test.asked()) { instead(p, title, x, name); return false; } return true; } });
  }
  private void instead(Report.Problem p, String title, CastExpression c, String name) { ASTNode all = Code.outmost(c); int from = all.getStartPosition(); p.fix(title, all, (from > 0 && Character.isJavaIdentifierPart(r.text.charAt(from - 1)) ? " " : "") + t.beside(from, Code.end(all)) + name); }

  // ---- where an instanceof is true
  /** The nearest instanceof that a cast can count on. */
  private Test test(CastExpression c, boolean variable) {
    for (ASTNode n = c, up; (up = n.getParent()) != null; n = up) {
      if (up instanceof AbstractTypeDeclaration || up instanceof LambdaExpression && n instanceof Expression || up instanceof TryStatement y && y.resources().contains(n)) return null; List<Test> found = new ArrayList<>();
      if (up instanceof InfixExpression i && Common.isChoice(i)) { List<Expression> all = Common.parts(i); for (int k = all.indexOf(n) - 1; k >= 0; k--) asked(all.get(k), i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND, -1, found); }
      else if (up instanceof ConditionalExpression i && n != i.getExpression()) asked(i.getExpression(), n == i.getThenExpression(), -1, found); else if (up instanceof IfStatement i && n != i.getExpression()) asked(i.getExpression(), n == i.getThenStatement(), -1, found);
      else if (up instanceof WhileStatement w && n == w.getBody()) asked(w.getExpression(), true, -1, found); else if (up instanceof ForStatement f && f.getExpression() != null && (n == f.getBody() || f.updaters().contains(n))) asked(f.getExpression(), true, -1, found);
      else if (n instanceof Statement s) { List<?> all = siblings(s); for (int k = all.indexOf(s) - 1; k >= 0 && !(all.get(k) instanceof SwitchCase); k--) behind((Statement) all.get(k), found); }
      for (Test one : found) if (one.type() != null && Code.same(Code.bare(one.operand()), Code.bare(c.getExpression())) && fits(one, c, variable) && !isChanged(one, c, n)) return one;
    }
    return null;
  }
  private static List<?> siblings(Statement s) { return s.getParent() instanceof SwitchExpression x ? x.statements() : Code.siblings(s); }
  /** Every instanceof that holds when a condition is true, or false; the last one first. */
  private static void asked(Expression e, boolean yes, int from, List<Test> found) {
    e = Code.bare(e); if (e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression) { if (yes) found.add(new Test(e, from < 0 ? Code.end(e) : from)); }
    else if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) asked(p.getOperand(), !yes, from, found);
    else if (e instanceof InfixExpression i && i.getOperator() == (yes ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) { List<Expression> all = Common.parts(i); for (int k = all.size() - 1; k >= 0; k--) asked(all.get(k), yes, from, found); }
  }
  /** What holds behind a statement: a branch that leaves, or a loop that ended because of its condition. */
  private static void behind(Statement s, List<Test> found) {
    while (s instanceof LabeledStatement l) s = l.getBody(); if (s instanceof IfStatement i) { if (isOver(i.getThenStatement()) != isOver(i.getElseStatement())) asked(i.getExpression(), isOver(i.getElseStatement()), -1, found); }
    else if (looped(s) != null && !StatementFlow.isLeft(s)) asked(looped(s), false, Code.end(s), found);
  }
  private static Expression looped(ASTNode s) { return s instanceof WhileStatement w ? w.getExpression() : s instanceof DoStatement d ? d.getExpression() : s instanceof ForStatement f ? f.getExpression() : null; }
  /** Whether nothing comes behind a branch, so that a pattern variable is known there. */
  private static boolean isOver(Statement s) { return s != null && !StatementFlow.completes(s); }
  /** The places where a pattern variable of an instanceof is known. */
  private static List<ASTNode> known(Expression asked) {
    List<ASTNode> all = new ArrayList<>(); boolean yes = true;
    for (ASTNode n = asked, up; (up = n.getParent()) != null; n = up) {
      if (up instanceof ParenthesizedExpression) continue; if (up instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { yes = !yes; continue; }
      if (up instanceof InfixExpression i && i.getOperator() == (yes ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) { List<Expression> parts = Common.parts(i); all.addAll(parts.subList(parts.indexOf(n) + 1, parts.size())); continue; }
      if (up instanceof ConditionalExpression i && n == i.getExpression()) all.add(yes ? i.getThenExpression() : i.getElseExpression()); boolean behind = false;
      if (up instanceof IfStatement i && n == i.getExpression()) { Statement branch = yes ? i.getThenStatement() : i.getElseStatement(), other = yes ? i.getElseStatement() : i.getThenStatement(); if (branch != null) all.add(branch); behind = isOver(other) && !isOver(branch); }
      else if (looped(up) == n) { if (!yes) behind = !StatementFlow.isLeft((Statement) up); else if (up instanceof WhileStatement w) all.add(w.getBody()); else if (up instanceof ForStatement f) { all.add(f.getBody()); for (Object item : f.updaters()) all.add((ASTNode) item); } }
      if (behind) { while (up.getParent() instanceof LabeledStatement) up = up.getParent(); List<?> list = siblings((Statement) up); for (int k = list.indexOf(up) + 1; k < list.size() && !(list.get(k) instanceof SwitchCase); k++) all.add((ASTNode) list.get(k)); } return all;
    }
    return all;
  }

  /** Whether something between the instanceof and the cast can set what they look at. */
  private static boolean isChanged(Test test, CastExpression c, ASTNode last) {
    ASTNode body = Code.body(test.asked()); if (body == null || test.known() != null && Code.uses(body, test.known().resolveBinding()).stream().anyMatch(Code::isWritten)) return true; boolean[] changed = { false };
    test.operand().accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v) for (SimpleName use : Code.uses(body, v)) changed[0] |= isWritten(use) && isBetween(use, test, c, last); return true; } }); return changed[0];
  }
  private static boolean isWritten(SimpleName n) { return Code.isWritten(n) || Code.outmost(Code.reference(n)).getParent() instanceof ArrayAccess a && Code.outmost(a).getParent() instanceof Assignment set && set.getLeftHandSide() == Code.outmost(a); }
  private static boolean isBetween(SimpleName use, Test test, CastExpression c, ASTNode last) {
    // A loop around the cast comes back to it. The updaters of a "for" run behind its body.
    for (ASTNode n = c; n != null && n != last.getParent() && !Common.isIn(test.asked(), n); n = n.getParent()) if (Code.isLoop(n) && Common.isIn(use, n)) return true;
    if (last.getParent() instanceof ForStatement f && Common.isIn(test.asked(), f)) { if (last != f.getBody() && Common.isIn(use, f.getBody())) return true; if (last == f.getBody()) for (Object item : f.updaters()) if (Common.isIn(use, (ASTNode) item)) return false; }
    return use.getStartPosition() >= test.from() && use.getStartPosition() < c.getStartPosition() && !(Code.around(use, Assignment.class) instanceof Assignment a && Common.isIn(c, a.getRightHandSide()));
  }

  // ---- types
  private static boolean fits(Test test, CastExpression c, boolean variable) {
    IVariableBinding v = Code.variable(c.getExpression()); ITypeBinding from = v == null ? Code.type(c.getExpression()) : v.getType(), asked = test.type().resolveBinding(), to = c.getType().resolveBinding();
    if (from == null || asked == null || to == null || asked.isPrimitive() || to.isPrimitive() || from.isAssignmentCompatible(asked) || from.isAssignmentCompatible(to)) return false; if (asked.isEqualTo(to)) return true; if (asked.isArray() || to.isArray()) return false;
    if (to.isTypeVariable()) return false; if (asked.getErasure().isEqualTo(to.getErasure())) return to.isParameterizedType() && (asked.isParameterizedType() ? asked.isAssignmentCompatible(to) : isSure(from, to)); return variable && !to.isRawType() && asked.getErasure().isAssignmentCompatible(to.getErasure()) && isSure(from, to);
  }
  /** Whether the type of the value alone says what stands between < and >. */
  private static boolean isSure(ITypeBinding from, ITypeBinding to) {
    if (!to.isParameterizedType()) return true; ITypeBinding[] given = to.getTypeArguments(), names = to.getTypeDeclaration().getTypeParameters(); ITypeBinding above = Common.above(to.getTypeDeclaration(), from.getErasure());
    for (int i = 0; i < given.length; i++) {
      if (given[i].isWildcardType() && given[i].getBound() == null) continue; boolean known = false; if (above != null) for (int k = 0; k < above.getTypeArguments().length && k < from.getTypeArguments().length; k++) { ITypeBinding own = from.getTypeArguments()[k]; if (own.isCapture()) own = own.getWildcard(); known |= above.getTypeArguments()[k].isEqualTo(names[i]) && own.getQualifiedName().equals(given[i].getQualifiedName()); } if (!known) return false;
    }
    return true;
  }
  private String pattern(Test test, CastExpression c) {
    ITypeBinding asked = test.type().resolveBinding(), to = c.getType().resolveBinding(); if (!asked.isRawType()) return t.text(test.type()); if (asked.getErasure().isEqualTo(to.getErasure())) return t.text(c.getType()); return t.text(test.type()) + "<" + String.join(", ", java.util.Collections.nCopies(asked.getTypeDeclaration().getTypeParameters().length, "?")) + ">";
  }
}
