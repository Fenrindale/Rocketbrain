import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Local variables that say nothing new: their value goes on with the next statement, or they are a second name of another variable. */
final class StatementVariables {
  private static final String ID = "UnnecessaryLocalVariable", TITLE = "Inline variable";
  private final Report r; private final StatementText t; private final StatementEffects effects; private final StatementCasts casts;
  StatementVariables(StatementText text, StatementEffects effects) { t = text; r = text.r; this.effects = effects; casts = new StatementCasts(text); }

  void look(VariableDeclarationStatement n) {
    if (!r.on(ID) || isNoted(n.modifiers())) return;
    for (Object item : n.fragments()) if (item instanceof VariableDeclarationFragment f && f.getInitializer() != null && f.resolveBinding() instanceof IVariableBinding v) {
      Expression place = next(n, v); if (place != null) { Report.Problem p = report(f, "'" + v.getName() + "' only takes its value to the next statement"); if (isMovable(n, f, place)) { p.fix(TITLE, place, casts.code(f, v, place)); undeclare(p, n, f, Code.uses(Code.body(n), v).size() > 1, List.of()); } } else second(n.getParent(), n, f, v);
    }
  }
  void look(VariableDeclarationExpression n) { if (n.getParent() instanceof ForStatement loop && r.on(ID) && !isNoted(n.modifiers())) for (Object item : n.fragments()) if (item instanceof VariableDeclarationFragment f && f.getInitializer() != null && f.resolveBinding() instanceof IVariableBinding v) second(loop, n, f, v); }
  private boolean isNoted(List<?> modifiers) { return !r.on(ID + ".!m_ignoreAnnotatedVariablesNew") && !modifiers.stream().allMatch(item -> item instanceof Modifier); }
  private Report.Problem report(VariableDeclarationFragment f, String message) { return r.add(ID, f.getName(), message); }

  // ---- a value that goes on
  /** The place in the next statement that takes the value and is the only one that asks for it. */
  private Expression next(VariableDeclarationStatement n, IVariableBinding v) {
    Statement next = n.getParent() instanceof SwitchExpression s ? s.statements().stream().skip(s.statements().indexOf(n) + 1).findFirst().orElse(null) instanceof Statement x ? x : null : Code.after(n); Expression left = next instanceof ReturnStatement x ? x.getExpression() : next instanceof ThrowStatement x ? x.getExpression() : next instanceof YieldStatement x ? x.getExpression() : null;
    if (left != null) return isOnly(left, v) && !r.on(ID + ".m_ignoreImmediatelyReturnedVariables") ? Code.bare(left) : null;
    Expression found = null; if (Code.expression(next) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && !(Code.bare(a.getLeftHandSide()) instanceof ArrayAccess) && isOnly(a.getRightHandSide(), v)) found = a.getRightHandSide();
    if (next instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) if (isOnly(((VariableDeclarationFragment) f).getInitializer(), v)) found = ((VariableDeclarationFragment) f).getInitializer();
    return found == null || Code.uses(Code.body(n), v).size() > 1 ? null : Code.bare(found);
  }
  private static boolean isOnly(Expression e, IVariableBinding v) { return Code.bare(e) instanceof SimpleName name && StatementText.is(v, Code.variable(name)); }
  /** Whether the value can be asked for later: what runs before it then must not matter to it. */
  private boolean isMovable(VariableDeclarationStatement n, VariableDeclarationFragment f, Expression place) {
    Expression value = f.getInitializer(); if (value.resolveConstantExpressionValue() != null) return true; List<Expression> among = new ArrayList<>(); List<?> own = n.fragments(); for (int i = own.indexOf(f) + 1; i < own.size(); i++) among.add(((VariableDeclarationFragment) own.get(i)).getInitializer());
    ASTNode up = Code.above(place); if (up instanceof Assignment a) among.add(a.getLeftHandSide()); if (up instanceof VariableDeclarationFragment to && to.getParent() instanceof VariableDeclarationStatement d) for (Object one : d.fragments()) { if (one == to) break; among.add(((VariableDeclarationFragment) one).getInitializer()); }
    return among.stream().allMatch(effects::isPure) || effects.isPure(value) && !reads(value);
  }
  /** Whether a value can differ after other code ran. */
  private static boolean reads(Expression value) { boolean[] found = { false }; value.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.resolveBinding() instanceof IVariableBinding v && !StatementFlow.isKept(n, v); return true; } @Override public boolean visit(MethodInvocation n) { found[0] = true; return false; } @Override public boolean visit(ArrayAccess n) { found[0] = true; return false; } }); return found[0]; }

  // ---- a second name
  private void second(ASTNode scope, ASTNode n, VariableDeclarationFragment f, IVariableBinding v) {
    Expression value = Code.bare(f.getInitializer()); ITypeBinding to = v.getType(), given = Code.type(value);
    if (value instanceof CastExpression c) { ITypeBinding own = Code.type(c.getExpression()), cast = Code.type(c); if (own == null || cast == null || own.isPrimitive() != to.isPrimitive() || !own.isAssignmentCompatible(to) || own.isPrimitive() && !cast.isEqualTo(own) && !cast.isEqualTo(to)) return; value = Code.bare(c.getExpression()); }
    IVariableBinding first = Code.variable(value); if (first == null || first.isEqualTo(v) || given == null || Code.type(value) == null || Code.type(value).isPrimitive() != to.isPrimitive()) return; boolean field = first.isField();
    List<SimpleName> uses = Code.uses(scope, v); if (uses.isEmpty() || uses.stream().anyMatch(Code::isWritten)) return; ASTNode body = Code.body(n); if (field ? uses.size() > 1 || !isKept(value, first, body) : !(value instanceof SimpleName) || Code.uses(scope, first).stream().anyMatch(Code::isWritten)) return;
    for (SimpleName use : uses) {
      // Code that may run later, as in a lambda, asks for the first variable only when nothing can change it.
      if (field ? Code.body(use) != body || value instanceof SimpleName && Code.isTaken(use, first.getName()) : Code.body(use) != body && (!Modifier.isFinal(first.getModifiers()) && (Modifier.isFinal(v.getModifiers()) || !first.isEffectivelyFinal()) || isHidden(use, first, scope))) return; if (!given.isEqualTo(to) && casts.isAnother(use, given) || !Code.type(value).isEqualTo(to) && casts.isAnother(use, Code.type(value))) return;
    }
    Report.Problem p = report(f, "'" + v.getName() + "' is only another name for '" + r.text(value) + "'"); List<Report.Edit> beside = new ArrayList<>();
    for (SimpleName use : uses) { String code = casts.code(f, v, use); if (n instanceof VariableDeclarationStatement && use.getStartPosition() < Code.end(n)) beside.add(new Report.Edit(use.getStartPosition(), Code.end(use), code)); else p.fix(TITLE, use, code); }
    if (n instanceof VariableDeclarationStatement s) undeclare(p, s, f, false, beside); else t.unlist(p, TITLE, ((VariableDeclarationExpression) n).fragments(), f, n);
  }
  /** Whether an expression names a final field of a class around it: that has the same value everywhere. */
  private static boolean isKept(Expression value, IVariableBinding field, ASTNode body) {
    if (!Modifier.isFinal(field.getModifiers()) || field.isEnumConstant() || field.getDeclaringClass() == null || !isFixed(value, body)) return false; ITypeBinding home = field.getDeclaringClass().getErasure();
    for (ASTNode up = value; up != null; up = up.getParent()) { ITypeBinding in = up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : null; for (; in != null; in = in.getSuperclass()) if (in.getErasure().isEqualTo(home)) return true; } return false;
  }
  private static boolean isFixed(Expression e, ASTNode body) {
    e = Code.bare(e); if (e == null || e instanceof ThisExpression || e instanceof Name name && name.resolveBinding() instanceof ITypeBinding) return true; IVariableBinding v = e instanceof Name || e instanceof FieldAccess ? Code.variable(e) : null; if (v == null) return false;
    return v.isField() ? Modifier.isFinal(v.getModifiers()) && isFixed(e instanceof FieldAccess f ? f.getExpression() : e instanceof QualifiedName q ? q.getQualifier() : null, body) : Code.uses(body, v).stream().noneMatch(Code::isWritten);
  }
  /** Whether a class between a place and the code around it gives the name another meaning. */
  private static boolean isHidden(ASTNode use, IVariableBinding v, ASTNode scope) {
    for (ASTNode up = use; up != null && up != scope; up = up.getParent()) {
      ITypeBinding in = up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : null; if (in == null) continue; boolean[] found = { hasField(in, v.getName()) };
      up.accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { found[0] |= x instanceof VariableDeclaration d && d.getName().getIdentifier().equals(v.getName()); } }); if (found[0]) return true;
    } return false;
  }

  private static boolean hasField(ITypeBinding in, String name) { for (ITypeBinding at = in; at != null; at = at.getSuperclass()) for (IVariableBinding f : at.getErasure().getDeclaredFields()) if (f.getName().equals(name)) return true; return false; }

  /** Takes a variable out of its declaration, or only its value. The others get declarations of their own, with the changes in them, and comments stay. */
  private void undeclare(Report.Problem p, VariableDeclarationStatement n, VariableDeclarationFragment f, boolean named, List<Report.Edit> beside) {
    Expression value = f.getInitializer(); int from = n.getStartPosition(), to = Code.end(n); String in = t.indent(n);
    if (named) { p.fix(TITLE, f.getExtraDimensions() > 0 ? Code.end((ASTNode) f.extraDimensions().get(f.getExtraDimensions() - 1)) : Code.end(f.getName()), Code.end(value), ""); return; }
    List<?> all = n.fragments(); int[] stay = new int[all.size() * 2]; for (int i = 0; i < all.size(); i++) { ASTNode part = all.get(i) == f ? value : (ASTNode) all.get(i); stay[i * 2] = part.getStartPosition(); stay[i * 2 + 1] = Code.end(part); } String words = t.saved(from, to, in, stay).stripTrailing();
    if (all.size() == 1) { t.leave(p, TITLE, n, words); return; }
    String start = r.text(from, ((ASTNode) all.get(0)).getStartPosition()); StringBuilder out = new StringBuilder(words); for (Object one : all) if (one != f) out.append(out.isEmpty() ? "" : t.end + in).append(t.hasComment(from, ((ASTNode) all.get(0)).getStartPosition()) ? t.text(n.getType()) + " " : start).append(t.edited(((ASTNode) one).getStartPosition(), Code.end((ASTNode) one), beside)).append(";"); p.fix(TITLE, n, out.toString());
  }
}
