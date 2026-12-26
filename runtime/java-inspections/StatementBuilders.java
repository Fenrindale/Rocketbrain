import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** StringBuilder, StringBuffer and StringJoiner: text that nobody reads, and buffers that only one thread sees. */
final class StatementBuilders {
  private static final String ID = "MismatchedStringBuilderQueryUpdate", BUFFER = "java.lang.StringBuffer", BUILDER = "java.lang.StringBuilder", JOINER = "java.util.StringJoiner";
  private static final Set<String> SEARCHES = Set.of("indexOf", "lastIndexOf"), CHANGES = Set.of("append", "appendCodePoint", "delete", "deleteCharAt", "insert", "repeat", "replace", "reverse", "setCharAt", "setLength", "add", "merge", "setEmptyValue"),
    ASKS = Set.of("toString", "length", "charAt", "indexOf", "lastIndexOf", "capacity", "substring", "subSequence", "getChars", "chars", "codePoints", "codePointAt", "codePointBefore", "codePointCount", "offsetByCodePoints", "compareTo", "equals", "hashCode");
  private final Report r; private final StatementEffects effects;
  private static final class Seen { boolean filled, asked, away; }
  StatementBuilders(Report report, StatementEffects effects) { r = report; this.effects = effects; }

  void look(ASTNode in, VariableDeclarationFragment f, IVariableBinding v) {
    if (in == null || !r.on(ID) || !Code.is(v.getType(), BUILDER, BUFFER, JOINER) || !(start(f.getInitializer()) instanceof ClassInstanceCreation made)) return; Seen seen = new Seen(); seen.filled = made != Code.bare(f.getInitializer()) || !Code.is(v.getType(), JOINER) && hasText(made);
    for (SimpleName use : Code.uses(in, v)) { if (Code.isWritten(use)) return; follow(Code.reference(use), v, seen, false); if (seen.away) return; }
    if (seen.filled != seen.asked) r.add(ID, f.getName(), seen.filled ? "Text is put into '" + v.getName() + "', but nobody ever reads it" : "Nothing is ever put into '" + v.getName() + "', so there is no text to read");
  }
  /** The "new" at the start of new StringBuilder().append(x).append(y). */
  private static Expression start(Expression e) { e = Code.bare(e); while (e instanceof MethodInvocation m && m.getExpression() != null && CHANGES.contains(m.getName().getIdentifier())) e = Code.bare(m.getExpression()); return e; }
  private static boolean hasText(ClassInstanceCreation n) { if (n.arguments().isEmpty()) return false; Expression first = Code.bare((Expression) n.arguments().get(0)); return !Code.isPrimitive(Code.type(first), "int") && !(first instanceof StringLiteral s && s.getLiteralValue().isEmpty()); }

  /** Where the text goes; behind a change it can go on in the same call: a.append(x).toString(). */
  private void follow(Expression e, IVariableBinding v, Seen seen, boolean chained) {
    Expression at = (Expression) Code.outmost(e); ASTNode up = at.getParent();
    if (up instanceof MethodInvocation m && m.getExpression() == at) {
      String name = m.getName().getIdentifier(); boolean used = !StatementFlow.isAlone(m);
      if (CHANGES.contains(name)) { seen.filled = true; if (used && !(Code.outmost(m).getParent() instanceof LambdaExpression)) follow(m, v, seen, true); } else if (ASKS.contains(name)) seen.asked |= name.equals("getChars") || used && (chained || !isOwn(m, v)); seen.away |= Code.around(m, Statement.class) instanceof AssertStatement; return;
    }
    if (up instanceof ExpressionMethodReference m) { String name = m.getName().getIdentifier(); if (CHANGES.contains(name)) { seen.filled = true; IMethodBinding wanted = Code.single(Code.type(m)); seen.asked |= wanted == null || !Code.isPrimitive(wanted.getReturnType(), "void"); } else seen.asked |= ASKS.contains(name); return; }
    // What is behind a cast is somebody else's when it asks.
    if (up instanceof CastExpression c) { Seen own = new Seen(); follow(c, v, own, true); seen.filled |= own.filled; seen.away |= own.away || own.asked; } else if (up instanceof InfixExpression i) seen.asked |= i.getOperator() == InfixExpression.Operator.PLUS; else if (up instanceof Assignment a && a.getOperator() == Assignment.Operator.PLUS_ASSIGN) seen.asked = true;
    else if (!(up instanceof ExpressionStatement || up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression || up instanceof SynchronizedStatement)) seen.away = true;
  }
  /** Whether the text is read only to change it: a.setLength(a.length() - 1); if (a.length() > 0) a.append(","); */
  private boolean isOwn(Expression ask, IVariableBinding v) {
    ASTNode at = ask; while (at.getParent() instanceof Expression up && !(up instanceof LambdaExpression)) at = up; ASTNode up = at.getParent(); if (StatementFlow.isAlone((Expression) at)) return isStep((Expression) at, v);
    return (up instanceof IfStatement || up instanceof WhileStatement || up instanceof DoStatement || up instanceof SwitchStatement || up instanceof ForStatement f && f.getExpression() == at) && isOwn((Statement) up, v);
  }
  private boolean isOwn(Statement s, IVariableBinding v) {
    if (s == null || s instanceof EmptyStatement || s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof SwitchCase) return true; if (s instanceof YieldStatement y) return StatementFlow.isAlone(y.getExpression()) && isStep(y.getExpression(), v); if (s instanceof LabeledStatement l) return isOwn(l.getBody(), v); if (s instanceof Block b) return isOwn(b.statements(), v);
    if (s instanceof ExpressionStatement e) return isStep(e.getExpression(), v);
    if (s instanceof IfStatement i) return effects.isPure(i.getExpression()) && isOwn(i.getThenStatement(), v) && isOwn(i.getElseStatement(), v); if (s instanceof WhileStatement w) return effects.isPure(w.getExpression()) && isOwn(w.getBody(), v); if (s instanceof DoStatement d) return effects.isPure(d.getExpression()) && isOwn(d.getBody(), v);
    if (s instanceof ForStatement f) return f.initializers().isEmpty() && f.updaters().isEmpty() && effects.isPure(f.getExpression()) && isOwn(f.getBody(), v); if (s instanceof SwitchStatement w) return effects.isPure(w.getExpression()) && isOwn(w.statements(), v); if (s instanceof SynchronizedStatement y) return effects.isPure(y.getExpression()) && isOwn(y.getBody(), v);
    if (!(s instanceof TryStatement t) || !t.resources().isEmpty() || !isOwn(t.getBody(), v) || !isOwn(t.getFinally(), v)) return false; for (Object item : t.catchClauses()) if (!isOwn(((CatchClause) item).getBody(), v)) return false; return true;
  }
  /** Whether an expression does nothing but change the text. */
  private boolean isStep(Expression e, IVariableBinding v) { if (effects.isPure(e)) return true; if (!(Code.bare(e) instanceof MethodInvocation m) || !StatementText.is(v, Code.variable(m.getExpression()))) return false; for (Object item : m.arguments()) if (!effects.isPure((Expression) item) && !(Code.bare((Expression) item) instanceof MethodInvocation ask && StatementText.is(v, Code.variable(ask.getExpression())) && SEARCHES.contains(ask.getName().getIdentifier()) && ask.arguments().stream().allMatch(one -> effects.isPure((Expression) one)))) return false; return true; }
  private boolean isOwn(List<?> all, IVariableBinding v) { for (Object item : all) if (!isOwn((Statement) item, v)) return false; return true; }

  // ---- StringBuffer
  /** Buffers of one declaration that stay in their method. */
  void local(List<?> fragments, Type type, ASTNode in) {
    String id = "StringBufferReplaceableByStringBuilder", title = "Replace with 'StringBuilder'"; if (!r.on(id) || in == null) return; for (Object item : fragments) if (!(item instanceof VariableDeclarationFragment f) || !isLocal(f, in)) return;
    VariableDeclarationFragment first = (VariableDeclarationFragment) fragments.get(0); Report.Problem p = r.add(id, first.getName(), "Only this method sees 'StringBuffer " + first.getName() + "', so that 'StringBuilder' does as well"); for (Object item : fragments) if (isKept((VariableDeclarationFragment) item, in)) return;
    if (!type.isVar()) p.fix(title, type, "StringBuilder"); for (Object item : fragments) { VariableDeclarationFragment f = (VariableDeclarationFragment) item; renew(p, title, f.getInitializer()); for (SimpleName use : Code.uses(in, f.resolveBinding())) if (Code.isSet(use)) renew(p, title, ((Assignment) Code.above(use)).getRightHandSide()); }
  }
  private static void renew(Report.Problem p, String title, Expression value) { if (start(value) instanceof ClassInstanceCreation made) p.fix(title, made.getType(), "StringBuilder"); }
  private static boolean isMade(Expression value) { return value == null || Code.isNull(value) || start(value) instanceof ClassInstanceCreation made && Code.is(Code.type(made), BUFFER); }
  private static boolean isLocal(VariableDeclarationFragment f, ASTNode in) {
    IVariableBinding v = f.resolveBinding(); if (v == null || !Code.is(v.getType(), BUFFER) || v.getType().isArray() || !isMade(f.getInitializer())) return false;
    for (SimpleName use : Code.uses(in, v)) { if (Code.isWritten(use)) { if (!Code.isSet(use) || !isMade(((Assignment) Code.above(use)).getRightHandSide()) || Code.isUsed((Assignment) Code.above(use))) return false; } else if (Code.body(use) != Code.body(f) || isSeen(use)) return false; } return true;
  }
  /** Whether others get the buffer itself. */
  private static boolean isSeen(Expression e) {
    Expression at = (Expression) Code.outmost(e); ASTNode up = at.getParent(); if (up instanceof CastExpression c) return isSeen(c);
    if (up instanceof MethodInvocation m && m.getExpression() == at) return isSame(m) && Code.isUsed(m) && !StatementFlow.isAlone(m) && !(Code.outmost(m).getParent() instanceof VariableDeclarationFragment) && isSeen(m);
    if (up instanceof MethodInvocation m) return !(m.resolveMethodBinding() != null && Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.lang.String", BUILDER, BUFFER, "java.lang.AbstractStringBuilder", "java.util.regex.Matcher")) || m.getName().getIdentifier().equals("compareTo");
    if (up instanceof ClassInstanceCreation c) return !Code.is(Code.type(c), "java.lang.String", BUILDER, BUFFER); if (up instanceof ArrayInitializer a) return a.getParent() instanceof ArrayCreation made && !Code.is(Code.type(made).getElementType(), "java.lang.Object", "java.lang.CharSequence");
    return !(up instanceof InfixExpression || up instanceof ExpressionStatement || up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression || up instanceof SynchronizedStatement || up instanceof ExpressionMethodReference || up instanceof AssertStatement || up instanceof ForStatement);
  }
  private static boolean isSame(MethodInvocation m) { return CHANGES.contains(m.getName().getIdentifier()) && Code.is(Code.type(m), BUFFER); }
  /** Whether another variable gets the buffer from a call: StringBuffer b = a.reverse(); */
  private static boolean isKept(VariableDeclarationFragment f, ASTNode in) {
    for (SimpleName use : Code.uses(in, f.resolveBinding())) { Expression at = use; while (Code.above(at) instanceof MethodInvocation m && Code.bare(m.getExpression()) == at && isSame(m)) at = m; if (at != use && Code.outmost(at).getParent() instanceof VariableDeclarationFragment) return true; } return false;
  }
}
