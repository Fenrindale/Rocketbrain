import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** String builders whose text can be written as one sum. */
final class RedundancyBuilders {
  private final Report r; private final RedundancyCode code; private final RedundancyPurity purity; private static final String ID = "StringBufferReplaceableByString"; private static final String[] TYPES = { "java.lang.StringBuilder", "java.lang.StringBuffer" };
  RedundancyBuilders(RedundancyCode code, RedundancyPurity purity) { this.code = code; this.purity = purity; r = code.r; }
  /** A piece of the text; "words" when it is a String itself, "below" when it stands on another line than the one before. */
  private record Piece(Expression from, String text, int rank, boolean words, boolean below) {}

  /** new StringBuilder(a).append(b).toString() */
  void whole(ClassInstanceCreation n) {
    if (!r.on(ID) || !isBuilder(n)) return; Expression last = chain(n), end = end(last, true); if (end == null || last == null) return; List<Piece> all = new ArrayList<>(); boolean known = pieces(n, last, all);
    Report.Problem problem = r.add(ID, n.getType(), "A plain sum of texts does what this '" + RedundancyCode.simple(Code.type(n)) + "' is for"); if (known && !isAlone(end)) code.swap(problem, title(n), end, written(end, all), kept(all));
  }
  /** Whether nobody takes the text: a sum is no statement. */
  private static boolean isAlone(Expression end) {
    ASTNode up = Code.outmost(end).getParent(); return up instanceof ExpressionStatement || up instanceof LambdaExpression l && (Code.single(Code.type(l)) == null || Code.single(Code.type(l)).getReturnType().getName().equals("void"));
  }
  private static String title(ClassInstanceCreation n) { return "Replace '" + RedundancyCode.simple(Code.type(n)) + "' with 'String'"; }
  private static ASTNode[] kept(List<Piece> all) { return all.stream().map(Piece::from).toArray(ASTNode[]::new); }
  private static boolean isBuilder(ClassInstanceCreation n) { return n.getAnonymousClassDeclaration() == null && Code.is(Code.type(n), TYPES) && n.arguments().size() <= 1; }
  /** The last append() of a chain that begins with an expression; null when something else than plain appending comes in it. */
  private static Expression chain(Expression e) {
    for (; Code.above(e) instanceof MethodInvocation m && Code.bare(m.getExpression()) == e && RedundancyCode.name(m).equals("append"); e = m) if (!isPlain(m)) return null; return e;
  }
  private static boolean isPlain(MethodInvocation m) { ITypeBinding t = m.arguments().isEmpty() ? null : Code.type((Expression) m.arguments().get(0)); return m.arguments().size() == 1 || m.arguments().size() == 3 && t != null && (Code.is(t, "java.lang.String") || t.isArray()); }
  /** The expression that a text replaces: toString() of a builder, or the builder where only its text counts. */
  private static Expression end(Expression e, boolean loose) {
    if (e == null) return null; ASTNode at = loose ? Code.outmost(e) : e, up = at.getParent(); if (up instanceof MethodInvocation m && m.getExpression() == at) return RedundancyCode.name(m).equals("toString") && m.arguments().isEmpty() ? m : null; at = Code.outmost(e); up = at.getParent(); if (up instanceof InfixExpression i) return i.getOperator() == InfixExpression.Operator.PLUS ? e : null;
    if (!(up instanceof MethodInvocation m) || m.arguments().size() != 1 || !m.arguments().contains(at)) return null; ITypeBinding in = RedundancyCode.owner(m); String name = RedundancyCode.name(m);
    return name.equals("append") && Code.is(in, TYPES) || (name.equals("print") || name.equals("println")) && Code.is(in, "java.io.PrintStream", "java.io.PrintWriter") || name.equals("valueOf") && Code.is(in, "java.lang.String") ? e : null;
  }
  /** Collects what a chain writes. False when leaving out the size of the builder would leave out more. */
  private boolean pieces(Expression from, Expression last, List<Piece> all) {
    List<MethodInvocation> calls = new ArrayList<>(); for (Expression e = last; e != from; e = Code.bare(((MethodInvocation) e).getExpression())) calls.add(0, (MethodInvocation) e); boolean known = true;
    if (from instanceof ClassInstanceCreation n && !n.arguments().isEmpty()) { Expression e = (Expression) n.arguments().get(0); IMethodBinding made = n.resolveConstructorBinding(); if (made != null && made.getParameterTypes().length == 1 && made.getParameterTypes()[0].isPrimitive()) known = purity.isPure(e); else all.add(piece(e, false)); }
    for (MethodInvocation m : calls) {
      Expression e = (Expression) m.arguments().get(0); boolean below = isBelow(e, from, all); if (m.arguments().size() == 1) { all.add(piece(e, below)); continue; } String part = "(" + r.text((ASTNode) m.arguments().get(1)) + ", " + r.text((ASTNode) m.arguments().get(2)) + ")";
      all.add(new Piece(e, Code.isString(e) ? code.text(e, 1) + ".substring" + part : "String.valueOf(" + r.text(e) + ", " + part.substring(1), 0, true, below));
    } return known;
  }
  /** Whether a piece stands on another line; a statement right after "new StringBuilder(a)" makes no new line. */
  private boolean isBelow(Expression e, Expression from, List<Piece> all) {
    if (all.isEmpty()) return false; Expression before = all.get(all.size() - 1).from; return !(from instanceof SimpleName && all.size() == 1 && Code.outmost(before).getParent() instanceof ClassInstanceCreation) && r.unit.getLineNumber(before.getStartPosition()) != r.unit.getLineNumber(e.getStartPosition());
  }
  private Piece piece(Expression e, boolean below) { ITypeBinding t = Code.type(e); e = Code.bare(e); return t != null && t.isArray() ? new Piece(e, "String.valueOf(" + r.text(e) + ")", 0, true, below) : new Piece(e, r.text(e), RedundancyCode.rank(e), Code.isString(e), below); }
  /** A piece alone or at the beginning, where it has to be a String. */
  private static String text(Piece p) {
    Object value = p.from instanceof NumberLiteral || p.from instanceof BooleanLiteral || p.from instanceof CharacterLiteral ? p.from.resolveConstantExpressionValue() : null; if (value == null) return "String.valueOf(" + p.text + ")";
    StringLiteral literal = p.from.getAST().newStringLiteral(); literal.setLiteralValue(String.valueOf(value)); return literal.getEscapedValue();
  }
  private static String sum(List<Piece> all, String line) {
    StringBuilder out = new StringBuilder(); boolean open = !all.get(0).words && !all.get(1).words;
    for (int i = 0; i < all.size(); i++) { Piece p = all.get(i); if (i > 0) out.append(p.below ? " +" + line : " + "); if (i == 0 && open) { out.append(text(p)); continue; } boolean flat = p.from instanceof InfixExpression sum && p.words && p.rank == RedundancyCode.PLUS && (i == 0 || RedundancyCode.operands(sum).stream().limit(2).anyMatch(Code::isString)); out.append(p.rank >= RedundancyCode.PLUS && !flat ? "(" + p.text + ")" : p.text); }
    return out.toString();
  }
  private String written(ASTNode at, List<Piece> all) {
    String line = r.line(at.getStartPosition()) + "        "; if (all.isEmpty()) return "\"\""; Piece first = all.get(0); if (all.size() == 1) return first.words ? RedundancyCode.wrapped(at, first.rank, first.text) : text(first);
    boolean part = at.getParent() instanceof InfixExpression up && up.getOperator() == InfixExpression.Operator.PLUS && (first.words || !all.get(1).words); return part ? sum(all, line) : RedundancyCode.wrapped(at, RedundancyCode.PLUS, sum(all, line));
  }

  /** var a = new StringBuilder(); a.append(b); return a.toString(); */
  void local(VariableDeclarationFragment d) {
    if (!r.on(ID) || !(d.getParent() instanceof VariableDeclarationStatement s) || d.getInitializer() == null || d.resolveBinding() == null || !Code.is(d.resolveBinding().getType(), TYPES)) return; Expression last = Code.bare(d.getInitializer()), from = last; while (from instanceof MethodInvocation m && m.getExpression() != null) from = m.getExpression();
    if (!(from instanceof ClassInstanceCreation made) || !isBuilder(made) || chain(made) != last) return; List<Piece> all = new ArrayList<>(); boolean known = pieces(made, last, all); List<Statement> steps = new ArrayList<>(); Expression end = null; SimpleName endAt = null; boolean own = false;
    for (SimpleName use : Code.uses(s.getParent(), d.resolveBinding())) {
      Expression to = chain(use); if (to == null) return; if (to != use && to.getParent() instanceof ExpressionStatement step) { if (step.getParent() != s.getParent() || end != null) return; steps.add(step); known &= pieces(use, to, all); continue; }
      if (end != null || (end = end(to, false)) == null) return; endAt = use; for (ASTNode up = end; up != null; up = up.getParent()) own |= steps.contains(up); known &= pieces(use, to, all);
    }
    if (end == null) return; ASTNode at = end; while (!(at instanceof Statement)) { if (at == null || at instanceof BodyDeclaration) return; at = at.getParent(); }
    if (at.getParent() != s.getParent() || at instanceof IfStatement || Code.isLoop(at) || at instanceof TryStatement || at instanceof SynchronizedStatement || at instanceof LabeledStatement) return; List<Statement> beside = Code.siblings(s); int begin = beside.indexOf(s), stop = beside.indexOf(at), late = begin; if (begin < 0 || stop < 0) return;
    for (Statement step : steps) late = Math.max(late, beside.indexOf(step)); boolean more = chain(endAt) != endAt; if (more && !isFirst(end, at)) return; if (more || late > begin) for (Object other : s.fragments()) if (((ASTNode) other).getStartPosition() > d.getStartPosition() && acts((ASTNode) other, false, Integer.MAX_VALUE)) return; for (int i = begin + 1; i < (more ? stop : late); i++) if (!steps.contains(beside.get(i)) && acts(beside.get(i), false, Integer.MAX_VALUE)) return;
    String name = RedundancyCode.simple(Code.type(made)); Report.Problem problem = r.add(ID, d.getName(), "A plain sum of texts does what the '" + name + "' in '" + d.getName().getIdentifier() + "' is for"); if (own || !known || s.fragments().size() != 1 || isAlone(end)) return;
    boolean moved = acts(at, true, end.getStartPosition()); for (int i = late + 1; i < stop; i++) moved |= acts(beside.get(i), all.stream().anyMatch(p -> !p.words && !(Code.type(p.from) instanceof ITypeBinding t && t.isPrimitive())), Integer.MAX_VALUE); for (ASTNode up = end; up != at; up = up.getParent()) if (up instanceof LambdaExpression) for (Piece p : all) moved |= !purity.isPure(p.from) || !RedundancyOptionals.isCapturable(p.from);
    // Where the code between could change a piece, the text is made at once and keeps the name; one of several lines keeps it too.
    String sum = written(d, all); moved |= sum.contains("\n") && !(Code.outmost(end).getParent() instanceof VariableDeclarationFragment);
    String title = title(made); Statement place = beside.get(late); for (Statement step : beside.subList(begin, stop)) if (step == s || steps.contains(step)) { if (moved && step == place) code.swap(problem, title, step, "String " + d.getName().getIdentifier() + " = " + sum + ";", kept(all)); else code.remove(problem, title, step.getStartPosition(), Code.end(step), kept(all)); }
    if (!moved) code.swap(problem, title, end, written(end, all), kept(all)); else if (end != endAt) code.swap(problem, title, end, d.getName().getIdentifier());
  }
  /** Whether a statement may change something before a place in it; what it writes to another builder counts only when asked for. */
  private static boolean acts(ASTNode s, boolean builders, int to) {
    boolean[] acts = { false }; s.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { acts[0] |= Code.end(n) <= to && (n instanceof Assignment || n instanceof MethodInvocation m && (builders || !Code.is(Code.type(m.getExpression()), TYPES)) || n instanceof SuperMethodInvocation || n instanceof PostfixExpression || n instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT)); } }); return acts[0];
  }
  /** Whether a text that is still appended to where it is used is the first thing its statement does, and no method gets it. */
  private static boolean isFirst(Expression end, ASTNode at) {
    if (!(end instanceof MethodInvocation m) || !RedundancyCode.name(m).equals("toString")) return false; for (ASTNode up = end.getParent(); up != at; up = up.getParent()) if (up instanceof MethodInvocation || up instanceof SuperMethodInvocation || up instanceof Assignment a && a.getRightHandSide() != Code.outmost(end)) return false; return !acts(at, true, end.getStartPosition());
  }
}
