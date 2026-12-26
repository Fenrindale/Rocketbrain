import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** The fixes for what the walk through a method found. */
final class ValueFixes {
  private static final String SIMPLIFY = "Simplify boolean expression"; private final Report r; private FlowCode code; ValueFunctions functions;
  ValueFixes(Report r) { this.r = r; }
  private FlowCode code() { if (code == null) code = new FlowCode(r); return code; }
  private static Expression outer(Expression e) { return (Expression) Code.outmost(e); }
  private boolean isCalm(ASTNode n) { return functions != null ? functions.isCalm(n, true) : n instanceof Expression e && Code.isEffectFree(e); }
  /** The next way to solve a problem that may have some already. */
  private static Report.Problem way(Report.Problem p) { while (p.next != null) p = p.next; return p.title == null ? p : p.other(); }
  private static String text(Report r, ASTNode whole, ASTNode part, String text) { int from = whole.getStartPosition(); String all = r.text(whole); return all.substring(0, part.getStartPosition() - from) + text + all.substring(Code.end(part) - from); }

  // ---- conditions that never change
  /** Leaves a condition out that always gives the same, with everything that this decides around it. */
  void simplify(Report.Problem p, Expression e, boolean value) {
    Expression at = outer(e), run = isCalm(e) ? null : run(e); if (run == null && !isCalm(e)) return; String first = run == null ? "" : r.text(run) + ";"; Expression begin = e;
    List<PatternInstanceofExpression> bound = new ArrayList<>(); bound(e, value, bound); for (PatternInstanceofExpression x : bound) { String own = declared(x); boolean isRead = isRead(x, e); if (own == null || !first.isEmpty() || bound.size() > 1) { if (isRead) return; } else if (isRead || place(null, begin, own)) first = own; }
    while (true) {
      if (Common.isNot(at.getParent())) { value = !value; at = outer((Expression) at.getParent()); continue; } if (!(at.getParent() instanceof InfixExpression i) || !i.getOperator().toString().matches("&&?|\\|\\|?|\\^|==|!=")) break;
      List<Expression> all = Common.parts(i); int k = all.indexOf(at); String sign = i.getOperator().toString(); boolean isOr = sign.equals("||") || sign.equals("|"), isAnd = sign.equals("&&") || sign.equals("&"); if (k < 0) return;
      if ((isOr || isAnd) && isOr == value) {
        boolean isShort = sign.length() == 2; if (!all.subList(0, isShort ? k : all.size()).stream().allMatch(o -> o == all.get(k) || isCalm(o))) { if (!isShort) break; if (k != 1 || !(Code.bare(all.get(0)) instanceof MethodInvocation c) || !first.isEmpty()) return; first = r.text(c) + ";"; }
        at = outer(i); continue;
      }
      if (all.size() > 2) { int from = k == 0 ? at.getStartPosition() : Code.end(all.get(k - 1)), to = k == 0 ? all.get(1).getStartPosition() : Code.end(at); if ((isOr || isAnd) && place(p, begin, first, lost(at, from, to, run))) p.fix(SIMPLIFY, from, to, ""); return; }
      Expression other = Code.bare(all.get(1 - k)), whole = outer(i); boolean isSame = sign.equals("=="); if ((isSame || sign.equals("!=")) && other instanceof BooleanLiteral b) { value = isSame == (value == b.booleanValue()); at = whole; continue; } if (!place(p, begin, first, lost(at, whole, run, other))) return; if (isOr || isAnd || sign.equals("^") && !value || isSame && value || sign.equals("!=") && !value) p.fix(SIMPLIFY, whole, FlowCode.wrapped(whole, FlowCode.rank(other), r.text(other))); else if (sign.equals("^") || isSame || sign.equals("!=")) p.fix(SIMPLIFY, whole, "!" + (FlowCode.rank(other) > FlowCode.PREFIX ? "(" + r.text(other) + ")" : r.text(other))); return;
    }
    ASTNode up = at.getParent();
    if (up instanceof ConditionalExpression c && c.getExpression() == at) { Expression kept = Code.bare(value ? c.getThenExpression() : c.getElseExpression()), whole = outer(c); if (kept instanceof NullLiteral && at == e && !(whole.getParent() instanceof Assignment || whole.getParent() instanceof VariableDeclaration)) return; if (!place(p, begin, first, lost(at, whole, run, kept))) return; p.fix(SIMPLIFY, whole, FlowCode.wrapped(whole, FlowCode.rank(kept), r.text(kept))); return; }
    if (up instanceof GuardedPattern g) { if (first.isEmpty()) { if (value) p.fix(SIMPLIFY, Code.end(g.getPattern()), Code.end(at), ""); else unlabel(p, SIMPLIFY, g); } return; }
    String notes = lost(at, at, run); if (up instanceof IfStatement i) { branch(p, i, value ? i.getThenStatement() : i.getElseStatement(), first, notes); return; }
    if (up instanceof WhileStatement w && value && !first.isEmpty()) { p.fix(SIMPLIFY, at, "true"); into(p, SIMPLIFY, w.getBody(), first); return; }
    if (up instanceof WhileStatement w && !value) { branch(p, w, null, first, notes); return; } if (up instanceof ForStatement f && !value && f.getExpression() == at) { if (first.isEmpty() && f.initializers().stream().allMatch(o -> o instanceof VariableDeclarationExpression)) branch(p, f, null, first, notes); return; }
    if (up instanceof DoStatement d && !value) { if (first.isEmpty() && !isLeft(d)) branch(p, d, d.getBody(), first, notes); return; } if (up instanceof AssertStatement a && value && a.getExpression() == at) { if (first.isEmpty()) branch(p, a, null, first, notes); return; }
    if (place(p, begin, first, notes)) p.fix(SIMPLIFY, at, String.valueOf(value));
  }
  /** Writes null for a variable, with the type of the parameter where the call would mean another method without it. */
  void nothing(Report.Problem p, Expression e) {
    ASTNode at = outer(e), up = at.getParent(); if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement d && d.getType().isVar()) return; List<?> given = up instanceof MethodInvocation c ? c.arguments() : up instanceof ClassInstanceCreation c ? c.arguments() : List.of(); int k = given.indexOf(at);
    IMethodBinding m = k < 0 ? null : up instanceof MethodInvocation c ? c.resolveMethodBinding() : ((ClassInstanceCreation) up).resolveConstructorBinding(); String type = m == null || k >= m.getParameterTypes().length || !isShared(m, k, given) ? null : type(m.getParameterTypes()[k].getErasure(), e), title = "Replace with constant value"; if (!isCalm(e) && (run(e) == null || !before(p, title, e, r.text(run(e)) + ";"))) return; p.fix(title, e, (type == null ? "" : "(" + type + ") ") + "null");
  }
  /** Whether another method of the same name takes null at this place, too, and isn't the more general one. */
  private static boolean isShared(IMethodBinding m, int k, List<?> given) {
    ITypeBinding own = m.getParameterTypes()[k].getErasure(); for (ITypeBinding t = m.getDeclaringClass(); t != null; t = m.isConstructor() ? null : t.getSuperclass()) for (IMethodBinding o : t.getDeclaredMethods()) {
      ITypeBinding[] all = o.getParameterTypes(); if (!o.getName().equals(m.getName()) || o.isEqualTo(m) || o.overrides(m) || m.overrides(o) || all.length != given.size() || all[k].isPrimitive() || own.isSubTypeCompatible(all[k].getErasure())) continue;
      boolean fits = true; for (int i = 0; i < all.length; i++) fits &= i == k || !(Code.type((Expression) given.get(i)) instanceof ITypeBinding a) || a.isAssignmentCompatible(all[i]); if (fits) return true;
    } return false;
  }
  /** The patterns that certainly fit when an expression gives this value. */
  private static void bound(Expression e, boolean value, List<PatternInstanceofExpression> all) {
    e = Code.bare(e); if (e instanceof PatternInstanceofExpression i) { if (value) all.add(i); } else if (Common.isNot(e)) bound(((PrefixExpression) e).getOperand(), !value, all); else if (e instanceof InfixExpression i && i.getOperator() == (value ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) for (Expression o : FlowCode.operands(i)) bound(o, value, all);
  }
  /** Whether code outside an expression reads what a pattern in it finds. */
  private static boolean isRead(PatternInstanceofExpression i, Expression e) { boolean[] found = { false }; i.getPattern().accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v && v.resolveBinding() != null) { ASTNode body = v; while (body.getParent() != null && !(body instanceof BodyDeclaration)) body = body.getParent(); found[0] |= Code.uses(body, v.resolveBinding()).stream().anyMatch(use -> !Common.isIn(use, e)); } } }); return found[0]; }
  /** The variable of a pattern as a declaration. Null where the name is needed for another one, too. */
  private String declared(PatternInstanceofExpression i) {
    if (!(i.getPattern() instanceof TypePattern t) || !(t.getPatternVariable2() instanceof SingleVariableDeclaration v) || v.getType().isVar() || v.resolveBinding() == null) return null; String name = v.getName().getIdentifier(), from = r.text(i.getLeftOperand()); ITypeBinding type = v.resolveBinding().getType(); boolean[] twice = { false };
    ASTNode in = i; while (in.getParent() != null && !(in instanceof Block && !(in.getParent() instanceof LambdaExpression))) in = in.getParent(); in.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { twice[0] |= n instanceof VariableDeclaration o && o != v && o.getName().getIdentifier().equals(name); } }); if (twice[0]) return null;
    return r.text(v.getType()) + " " + name + " = " + (type.isEqualTo(Code.type(i.getLeftOperand())) ? from : "(" + r.text(v.getType()) + ") " + (FlowCode.rank(i.getLeftOperand()) > FlowCode.PREFIX ? "(" + from + ")" : from)) + ";";
  }
  /** Whether a statement asks an expression first, before anything that does more than to look. */
  private boolean isFirst(Expression e, ASTNode s) {
    for (ASTNode at = e, up = at.getParent(); up != s; at = up, up = up.getParent()) {
      List<Expression> before = new ArrayList<>(); ASTNode own = at; if (up == null || up instanceof AnonymousClassDeclaration || up instanceof LambdaExpression || up instanceof ConditionalExpression c && c.getExpression() != at || up instanceof SwitchExpression x && x.getExpression() != at) return false;
      if (up instanceof InfixExpression i) { if (!isSure((Expression) at, up.getParent())) return false; for (Expression o : FlowCode.operands(i)) { if (Common.isIn(own, o)) break; before.add(o); } } else if (up instanceof MethodInvocation c) { if (c.getExpression() != null && c.getExpression() != at) before.add(c.getExpression()); for (Object a : c.arguments()) { if (a == at) break; before.add((Expression) a); } if (c.getExpression() == at) before.clear(); }
      else if (up instanceof ClassInstanceCreation c) for (Object a : c.arguments()) { if (a == at) break; before.add((Expression) a); } else if (up instanceof ArrayAccess a && a.getIndex() == at) before.add(a.getArray()); else if (up instanceof ArrayInitializer a) for (Object o : a.expressions()) { if (o == at) break; before.add((Expression) o); } else if (up instanceof Assignment a && !(Code.bare(a.getLeftHandSide()) instanceof SimpleName)) before.add(a.getLeftHandSide());
      if (!before.stream().allMatch(this::isCalm)) return false;
    }
    return !(s instanceof VariableDeclarationStatement d) || Common.isIn(e, (ASTNode) d.fragments().get(0));
  }
  /** Puts a statement where an expression was asked: in front of its statement, or into what an "if" does when the expression is its last question. False where there is no such place. p: null to ask only. */
  private boolean place(Report.Problem p, Expression e, String first) { return before(p, SIMPLIFY, e, first); }
  /** The same with comments that would be lost: they go to the front of the next statement in a list. */
  private boolean place(Report.Problem p, Expression e, String first, String notes) {
    if (notes.isEmpty()) return place(p, e, first); Statement top = top(e); boolean isHere = top == statement(e) && lambda(e) == null && isFirst(e, top); if (!first.isEmpty() && !place(p, e, isHere ? notes + first : first)) return false; if (first.isEmpty() || !isHere) p.fix(SIMPLIFY, top.getStartPosition(), top.getStartPosition(), notes); return true;
  }
  private static Statement top(ASTNode n) { Statement s = statement(n); while (s != null && !FlowCode.isListed(s)) s = statement(s.getParent()); return s; }
  /** The comments of a range without those in the parts that stay, those of the condition first. */
  private String lost(Expression e, int from, int to, Expression... kept) {
    Statement top = top(e); if (top == null) return ""; int at = top.getStartPosition(), n = 0; int[] stays = new int[kept.length * 2 + 2]; for (Expression k : kept) if (k != null) { stays[n++] = k.getStartPosition(); stays[n++] = Code.end(k); }
    String own = code().ahead(at, e.getStartPosition(), Code.end(e), stays); stays[n] = e.getStartPosition(); stays[n + 1] = Code.end(e); return own + code().ahead(at, from, to, stays);
  }
  private String lost(Expression e, Expression whole, Expression... kept) { return lost(e, whole.getStartPosition(), Code.end(whole), kept); }
  private boolean before(Report.Problem p, String title, Expression e, String first) {
    if (first.isEmpty()) return true; LambdaExpression lambda = lambda(e); if (lambda != null) { if (!isFirst(e, lambda)) return false; if (p != null) { ASTNode body = lambda.getBody(); String line = r.line(body.getStartPosition()), in = line + code().step(body.getStartPosition()); p.fix(title, body.getStartPosition(), body.getStartPosition(), "{" + in + first + in + result(lambda, "").replace(";", "")); p.fix(title, Code.end(body), Code.end(body), ";" + line + "}"); } return true; }
    Statement s = statement(e); if (s == null || Code.isLoop(s) && !(s instanceof EnhancedForStatement) || s instanceof SwitchStatement || s instanceof AssertStatement) return false;
    if (isFirst(e, s)) { if (p != null) { int at = s.getStartPosition(); String line = r.line(at), in = line + code().step(at); if (FlowCode.isListed(s)) p.fix(title, at, at, first + line); else { p.fix(title, at, at, "{" + in + first + in); p.fix(title, Code.end(s), Code.end(s), line + "}"); } } return true; }
    if (!(s instanceof IfStatement i) || i.getElseStatement() != null) return false; for (ASTNode at = e, up = at.getParent(); up != s; at = up, up = up.getParent()) if (!(up instanceof ParenthesizedExpression) && !(up instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND && FlowCode.operands(x).getLast() == at)) return false;
    if (p != null) into(p, title, i.getThenStatement(), first); return true;
  }
  /** Puts a statement in front of what a body does. */
  private void into(Report.Problem p, String title, Statement body, String first) {
    int at = body.getStartPosition(); String line = r.line(at), in = line + code().step(at); if (body instanceof Block) { p.fix(title, at + 1, at + 1, in + first); return; } p.fix(title, at, at, "{" + in + first + in); p.fix(title, Code.end(body), Code.end(body), line + "}");
  }
  /** The one part of a condition that does more than to look: it runs in any case. */
  private Expression run(Expression e) {
    e = Code.bare(e); if (Common.isNot(e)) return run(((PrefixExpression) e).getOperand()); if (e instanceof MethodInvocation c && functions != null && functions.isGetter(c) && c.getExpression() instanceof Expression from && !isCalm(from)) return run(from); if (e instanceof MethodInvocation || e instanceof PostfixExpression) return e; if (e instanceof FieldAccess f) return run(f.getExpression()); if (!(e instanceof InfixExpression i)) return null;
    List<Expression> all = FlowCode.operands(i); boolean isShort = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR; List<Expression> busy = all.stream().filter(o -> !isCalm(o)).toList(); return busy.size() == 1 && (!isShort || busy.get(0) == all.get(0)) ? run(busy.get(0)) : null;
  }
  /** Whether "break" or "continue" ends a round of this loop. */
  private static boolean isLeft(Statement loop) {
    boolean[] found = { false }; loop.accept(new ASTVisitor() {
      private boolean isOwn(ASTNode n, boolean isBreak) { for (ASTNode up = n.getParent(); up != loop; up = up.getParent()) if (Code.isLoop(up) || isBreak && up instanceof SwitchStatement) return false; return true; }
      @Override public boolean visit(BreakStatement n) { found[0] |= n.getLabel() != null || isOwn(n, true); return false; } @Override public boolean visit(ContinueStatement n) { found[0] |= n.getLabel() != null || isOwn(n, false); return false; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return found[0];
  }
  /** Puts the one branch that is always taken in the place of a statement, or nothing. first: a call that stays. */
  private void branch(Report.Problem p, Statement s, Statement kept, String first, String notes) {
    int at = s.getStartPosition(), to = Code.end(s); String line = r.line(at); if (kept instanceof Block b && b.statements().isEmpty() && r.text(b).substring(1, r.text(b).length() - 1).isBlank()) kept = null;
    if (!notes.isEmpty() && !FlowCode.isListed(s)) { int top = top(s).getStartPosition(); p.fix(SIMPLIFY, top, top, notes); } else if (kept == null) first = (notes + first).stripTrailing();
    if (kept == null) { if (first.isEmpty()) gone(p, SIMPLIFY, s, ""); else p.fix(SIMPLIFY, s, FlowCode.isListed(s) ? first : "{" + line + code().step(at) + first + line + "}"); return; }
    if (!FlowCode.isListed(s)) { String text = r.moved(kept, s); boolean isBlock = !first.isEmpty() || !(kept instanceof Block) && s.getParent() instanceof IfStatement i && i.getThenStatement() == s && i.getElseStatement() != null; p.fix(SIMPLIFY, s, isBlock ? block(at, first.isEmpty() ? List.of(text) : List.of(first, text)) : text); if (Code.leaves(kept)) unreached(p, s); return; }
    if (Code.leaves(kept)) to = Math.max(to, behind(s));
    p.fix(SIMPLIFY, at, to, notes + (first.isEmpty() ? "" : first + line) + (kept instanceof Block b && !isNamed(b, s) ? inner(b, line) : r.moved(kept, s)));
  }
  /** Where the code behind a statement ends that nothing leads to any more: the compiler wants none behind a "return". */
  private static int behind(Statement s) { int to = -1; for (Statement next = Code.after(s); next != null && !(next instanceof SwitchCase); next = Code.after(next)) to = Code.end(next); return to; }
  /** The same behind "if … else if …", when all its other branches leave too. */
  private static void unreached(Report.Problem p, Statement s) { Statement up = s; while (up.getParent() instanceof IfStatement i && i.getElseStatement() == up && Code.leaves(i.getThenStatement())) up = i; if (up != s && behind(up) > 0) p.fix(SIMPLIFY, Code.end(up), behind(up), ""); }
  /** Some statements in braces, in the place of one. */
  private String block(int at, List<String> all) { String line = r.line(at), in = line + code().step(at); StringBuilder out = new StringBuilder("{"); for (String one : all) out.append(in).append(one.replace(line, in)); return out + line + "}"; }
  /** What stands in a block, one step to the left. */
  private String inner(Block b, String line) { String all = r.text(b), text = all.substring(1, all.length() - 1).strip(), own = r.line(((ASTNode) b.statements().get(0)).getStartPosition()); if (own.length() > line.length()) text = text.replace(own, line); return text.lastIndexOf("//") > text.lastIndexOf('\n') ? text + line : text; }
  /** Whether a name of the block has another meaning in the code behind the statement. */
  private static boolean isNamed(Block b, Statement s) {
    java.util.Set<String> names = new java.util.HashSet<>(); for (Object o : b.statements()) if (o instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) names.add(((VariableDeclaration) f).getName().getIdentifier()); else if (o instanceof TypeDeclarationStatement t) names.add(t.getDeclaration().getName().getIdentifier()); if (names.isEmpty()) return false;
    boolean[] found = { false }; for (Statement next = Code.after(s); next != null; next = Code.after(next)) next.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= names.contains(n.getIdentifier()); return false; } }); return found[0];
  }
  /** Takes a statement out, or leaves something else in its place. A branch or a loop keeps an empty block. */
  void gone(Report.Problem p, String title, Statement s, String rest) { if (rest.isEmpty()) gone(p, title, s, Code.end(s)); else p.fix(title, s, rest); }
  /** Takes a statement out with what stands behind it up to a place. */
  void gone(Report.Problem p, String title, Statement s, int to) {
    int from = s.getStartPosition();
    if (FlowCode.isListed(s)) { if (isAlone(from, to)) { while (from > 0 && r.text.charAt(from - 1) != '\n') from--; while (to < r.text.length() && r.text.charAt(to) != '\n') to++; to = Math.min(r.text.length(), to + 1); } p.fix(title, from, to, ""); }
    else if (s.getParent() instanceof IfStatement i && i.getElseStatement() == s) p.fix(title, Code.end(i.getThenStatement()), to, ""); else p.fix(title, s, "{" + r.line(from) + "}");
  }
  private boolean isAlone(int from, int to) { while (from > 0 && r.text.charAt(from - 1) != '\n') if (!Character.isWhitespace(r.text.charAt(--from))) return false; while (to < r.text.length() && r.text.charAt(to) != '\n') if (!Character.isWhitespace(r.text.charAt(to++))) return false; return true; }

  /** Takes out an assignment that changes nothing, but not what else happens in it. */
  void idle(Report.Problem p, Assignment a) {
    String title = "Remove redundant assignment"; Expression by = Code.bare(a.getRightHandSide()); ASTNode whole = Code.outmost(a); if (!(whole.getParent() instanceof ExpressionStatement s)) { String sign = a.getOperator().toString(); p.fix(title, a, r.text(a.getLeftHandSide()) + " " + sign.substring(0, sign.length() - 1) + " " + (a.getRightHandSide() instanceof InfixExpression ? "(" + r.text(by) + ")" : r.text(a.getRightHandSide()))); return; }
    if (isCalm(by)) gone(p, title, s, kept(s)); else if (Common.isStatement(by)) gone(p, title, s, r.text(by) + ";");
  }
  String not(Expression e) { return code().not(e); }
  /** The comments of a statement that goes. */
  private String kept(Statement s) { int at = s.getStartPosition(); String all = code().ahead(at, at, Code.end(s)).stripTrailing(), in = r.line(at) + code().step(at); return all.isEmpty() || FlowCode.isListed(s) ? all : "{" + in + all.replace(r.line(at), in) + r.line(at) + "}"; }
  /** Nothing is lost without a statement that has nothing to do. */
  void empty(Report.Problem p, Expression container) {
    ASTNode up = container.getParent(); Statement s = up instanceof EnhancedForStatement f && f.getExpression() == container ? f : up instanceof MethodInvocation c && Code.outmost(c).getParent() instanceof Statement x && (x instanceof ExpressionStatement || x instanceof YieldStatement y && y.isImplicit() && y.getParent() instanceof SwitchStatement) && c.arguments().stream().allMatch(o -> o == container || o instanceof LambdaExpression || o instanceof MethodReference || isCalm((Expression) o)) ? x : null;
    if (s != null && (up instanceof EnhancedForStatement || isCalm(container))) gone(p, "Remove element", s, kept(s));
  }

  /** "x.equals(null)" was meant as "x == null". */
  void compared(Report.Problem p, Expression e) {
    Expression call = Code.bare(e), at = e; boolean isNot = false; while (Common.isNot(call)) { isNot = !isNot; call = Code.bare(((PrefixExpression) call).getOperand()); }
    if (call instanceof MethodInvocation m && m.getName().getIdentifier().equals("equals") && m.arguments().size() == 1 && Code.isNull((Expression) m.arguments().get(0)) && m.getExpression() != null) way(p).fix(isNot ? "Replace '!equals()' with '!='" : "Replace 'equals()' with '=='", at, FlowCode.wrapped(at, FlowCode.EQUAL, r.text(m.getExpression()) + (isNot ? " != null" : " == null")));
  }

  // ---- null
  /** What to do about a value that can be null. at: where it is used, what: the value. isCall: "what" stands before the dot of a call or an access. */
  void handle(Report.Problem p, ASTNode at, Expression what, ValueFindings.Kind kind, boolean isAlways) {
    if (kind == ValueFindings.Kind.UNBOX && Code.is(Code.type(what), "java.lang.Boolean")) equal(p, Code.bare(what)); if (isAlways) { filter(p, Code.bare(what)); if (kind == ValueFindings.Kind.RETURN) allow(p, what); return; } if (kind == ValueFindings.Kind.UNBOX) return; Expression q = Code.bare(what), top = kind == ValueFindings.Kind.CALL ? at.getParent() instanceof MethodInvocation c && c.getExpression() != null ? c : null : kind == ValueFindings.Kind.ARRAY ? at instanceof ArrayAccess a ? a : null : kind == ValueFindings.Kind.USE && isPart(q) ? (Expression) outer(q).getParent() : q; if (top == null || q instanceof NullLiteral) return;
    boolean isDirect = top == q; while (q instanceof CastExpression c) { what = c.getExpression(); q = Code.bare(what); } while (!isDirect && outer(top).getParent() instanceof Expression up && (up instanceof MethodInvocation c && c.getExpression() == outer(top) || isPart(top))) top = up;
    boolean isShared = Code.variable(q) != null && Modifier.isVolatile(Code.variable(q).getModifiers()), isStable = !isShared && functions.isAgain(q); LambdaExpression lambda = lambda(top); Statement s = lambda == null ? statement(top) : null; String name = isStable ? r.text(q) : named(q, top), type = isStable ? "" : type(Code.type(q), q); boolean isSure = isSure(top, s == null ? lambda : s), isHeld = s instanceof SwitchStatement || isDirect && s instanceof SynchronizedStatement, isSet = isSet(top);
    filter(p, q); if (isStable && s == null && lambda == null && isDirect) choose(p, top, name, name, "null");
    if (isShared) { String own = free(top, Code.variable(q).getName(), List.of()); if (type != null && !isSet && (s != null || lambda != null)) alone(p, what, top, s, lambda, type + " " + own + " = " + r.text(q) + ";", own, isSure); }
    else if ((isStable || isSure && !isSet && type != null && (s == null || (!Code.isLoop(s) || s instanceof EnhancedForStatement) && !(s instanceof SwitchStatement))) && (s != null || lambda != null)) {
      String made = isStable ? "" : type + " " + name + " = " + r.text(q) + ";"; guard(p, q, what, top, s, lambda, name, name + " != null", made, isSure && !isHeld);
      boolean isStatement = outer(top).getParent() instanceof ExpressionStatement || outer(top).getParent() instanceof YieldStatement y && (isDirect || y.isImplicit() && (y.getParent() instanceof SwitchStatement || at.getParent() == top)); if (!isStatement && !isSet && !(Code.type(top) != null && Code.isPrimitive(Code.type(top), "void"))) {
        String value = isDirect ? "null" : Common.usual(Code.type(top)); if (isStable) choose(p, top, name, r.text(top), value); else if (!isDirect) { ASTNode old = outer(top), whole = s != null ? s : lambda.getBody(); place(way(p), "Introduce variable and replace with '" + name + " != null ?:'", whole, lines(made, given(lambda, text(r, whole, old, FlowCode.wrapped(old, FlowCode.CHOICE, name + " != null ? " + text(r, top, what, name) + " : " + value))))); }
      }
    }
    else if (!isStable && !isSure && !isSet && type != null && (s != null || lambda != null)) introduce(p, q, what, top, s != null ? s : lambda.getBody(), type, name, isDirect);
    way(p).fix("Replace with 'Objects.requireNonNull(" + r.text(q) + ")'", q, "~java.util.Objects.requireNonNull(" + r.text(q) + ")");
    if (kind == ValueFindings.Kind.ARGUMENT) open(p, q);
    if (kind == ValueFindings.Kind.CALL && at.getParent() instanceof MethodInvocation c && c.getName().getIdentifier().equals("equals") && c.arguments().size() == 1 && c.getExpression() != null) { String own = r.text(c.getExpression()); way(p).fix("Replace '" + own + ".equals(...)' with 'Objects.equals(" + own + ", ...)'", c, "~java.util.Objects.equals(" + own + ", " + r.text((ASTNode) c.arguments().get(0)) + ")"); }
    if (isDirect && (outer(q).getParent() instanceof SwitchStatement || outer(q).getParent() instanceof SwitchExpression) && r.level >= 21) absent(p, outer(q).getParent()); if (kind == ValueFindings.Kind.RETURN) allow(p, what);
  }
  /** Optional.of() wants a value, its brother takes null too. */
  void open(Report.Problem p, Expression e) { if (outer(e).getParent() instanceof MethodInvocation c && Code.method(c) != null && Code.is(Code.method(c).getDeclaringClass(), "java.util.Optional") && c.getName().getIdentifier().equals("of")) way(p).fix("Replace with '.ofNullable()'", c.getName(), "ofNullable"); }
  /** The same three ways where a statement comes to a call only sometimes: it is taken apart, so that the variable can stand right before. */
  private void introduce(Report.Problem p, Expression q, Expression what, Expression top, ASTNode in, String type, String name, boolean isDirect) {
    String test = name + " != null", made = type + " " + name + " = " + r.text(q) + ";"; String[] titles = { "assert '" + test + "'", "surround with 'if (" + test + ")'", "replace with '" + test + " ?:'" };
    for (int i = 0; i < (isDirect ? 2 : 3); i++) if (split(top, in, i == 0 ? made + "\n" + "assert " + test + ";" : made, new Part(i < 2 ? what : top, i < 2 ? name : test + " ? " + text(r, top, what, name) + " : " + Common.usual(Code.type(top)), i == 1 ? test : "")) instanceof String text) way(p).fix("Introduce variable and " + titles[i], in, in instanceof Statement s && FlowCode.isListed(s) ? text : block(in.getStartPosition(), List.of(text)));
  }
  /** A field that other threads may write is read once, before it is asked for null. */
  private void alone(Report.Problem p, Expression what, Expression top, Statement s, LambdaExpression lambda, String made, String name, boolean isSure) {
    ASTNode in = s != null ? s : lambda.getBody(); if (isSure && s instanceof WhileStatement w) way(p).fix("Introduce variable", in, round(w, "true", made, not(w.getExpression(), new Part(what, name, "")))); else if (isSure && (s == null || !Code.isLoop(s) || s instanceof EnhancedForStatement)) place(way(p), "Introduce variable", in, lines(made, given(lambda, text(r, in, what, name))));
    else if (!isSure && split(top, in, made, new Part(what, name, "")) instanceof String text) way(p).fix("Introduce variable", in, s != null && FlowCode.isListed(s) ? text : block(in.getStartPosition(), List.of(text)));
  }
  /** What gets another text while a statement is taken apart. test: what the rest of the statement needs then. */
  private record Part(Expression old, String text, String test) { }
  /** Some code with the other text. */
  private String part(int from, int to, Part part) {
    if (part == null || part.old.getStartPosition() < from || Code.end(part.old) > to) return r.text(from, to); Expression at = outer(part.old); if (at.getStartPosition() == from && Code.end(at) == to) return part.text;
    return r.text(from, part.old.getStartPosition()) + (part.text.contains(" ? ") ? FlowCode.wrapped(part.old, FlowCode.CHOICE, part.text) : part.text) + r.text(Code.end(part.old), to);
  }
  /** A missing Boolean is neither true nor false. */
  private void equal(Report.Problem p, Expression e) { boolean isNot = Common.isNot(outer(e).getParent()); String text = "Boolean." + (isNot ? "FALSE" : "TRUE") + ".equals(" + r.text(e) + ")"; way(p).fix("Replace with '" + text + "'", isNot ? outer(e).getParent() : e, text); }
  private void choose(Report.Problem p, Expression e, String name, String text, String other) { ASTNode old = e instanceof Name ? e : outer(e); way(p).fix("Replace with '" + name + " != null ?:'", old, FlowCode.wrapped(old, FlowCode.CHOICE, name + " != null ? " + text + " : " + other)); }
  /** Whether an expression needs a variable that the statement itself declares. */
  private static boolean isInner(Expression e, Statement s) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.resolveBinding() instanceof IVariableBinding v && ((CompilationUnit) n.getRoot()).findDeclaringNode(v) instanceof ASTNode own && Common.isIn(own, s) && !Common.isIn(own, e); return false; } }); return found[0]; }
  /** The two ways to ask first: an assert in front of the statement, and an if around it. made: the variable that takes the value before, or nothing. */
  private void guard(Report.Problem p, Expression q, Expression what, Expression top, Statement s, LambdaExpression lambda, String name, String test, String made, boolean isAsserted) {
    boolean isStable = made.isEmpty(); String start = isStable ? "Assert '" : "Introduce variable and assert '", with = isStable ? "Surround with 'if (" : "Introduce variable and surround with 'if (", asked = "assert " + test + ";"; ASTNode body = s != null ? s : lambda.getBody(); String own = (isGiven(s) ? "yield " : "") + (isStable ? r.text(body) : text(r, body, what, name)); boolean isFirst = s instanceof ForStatement f && f.initializers().stream().anyMatch(o -> Common.isIn(top, (ASTNode) o));
    if (s != null && isInner(q, s)) isAsserted = false; if (isAsserted && (isFirst || !Code.isLoop(s) || s instanceof EnhancedForStatement)) place(way(p), start + test + "'", body, s != null ? lines(made, asked, own) : lines(made, asked, result(lambda, own)));
    if (!isAsserted && split(top, body, asked, null) instanceof String text) way(p).fix(start + test + "'", body, s != null && FlowCode.isListed(s) ? text : block(body.getStartPosition(), List.of(text)));
    if (isStable && isAsserted && s instanceof WhileStatement w) way(p).fix(start + test + "'", s, round(w, "true", asked, "!" + (FlowCode.rank(w.getExpression()) > FlowCode.PREFIX ? "(" + r.text(w.getExpression()) + ")" : r.text(w.getExpression()))));
    if (s != null && isInner(q, s)) return; String title = with + test + ")'";
    if (s == null) place(way(p), title, body, lines(made, "if (" + test + ") {" + r.line(body.getStartPosition()) + code().step(body.getStartPosition()) + result(lambda, own) + r.line(body.getStartPosition()) + "}"));
    else if (s instanceof IfStatement i && Common.isIn(top, i.getExpression())) { Expression asks = i.getExpression(); String text = isStable ? r.text(asks) : text(r, asks, what, name); place(way(p), title, s, lines(made, text(r, s, asks, test + " && " + (FlowCode.rank(asks) > FlowCode.AND ? "(" + text + ")" : text)))); }
    else if (s instanceof VariableDeclarationStatement d && isRead(d)) { if (d.fragments().size() == 1 && d.fragments().get(0) instanceof VariableDeclarationFragment f && !(f.getInitializer() instanceof ArrayInitializer) && type(Code.type(f.getName()), s) instanceof String real) { boolean isFinal = Modifier.isFinal(d.getModifiers()); String value = isStable ? r.text(f.getInitializer()) : text(r, f.getInitializer(), what, name); place(way(p), title, s, lines(made, r.text(s.getStartPosition(), d.getType().getStartPosition()) + (d.getType().isVar() ? real : r.text(d.getType())) + r.text(Code.end(d.getType()), Code.end(f.getName())) + (isFinal ? ";" : " = " + Common.usual(Code.type(f.getName())) + ";"), surrounded(s, test, f.getName().getIdentifier() + " = " + value + ";"))); } }
    else if (!(s instanceof ForStatement f && !Common.isIn(top, f.getExpression())) ) place(way(p), title, s, lines(made, surrounded(s, test, own)));
  }
  /** Says at the method around a result that it may give nothing. */
  private void allow(Report.Problem p, ASTNode at) {
    while (!(at instanceof MethodDeclaration d)) { if (at == null || at instanceof LambdaExpression) return; at = at.getParent(); } Annotation own = ValueMarks.deciding(d.modifiers(), d.getReturnType2()); if (own != null) { if (ValueMarks.isNever(own)) change(p, own); return; }
    // The promise comes from above: the method gets the opposite one of the same family.
    if (ValueMarkChecks.never(r, d.resolveBinding()) instanceof ITypeBinding never && ValueMarks.twin(never, false) instanceof String name) { ASTNode first = d.modifiers().isEmpty() ? d.typeParameters().isEmpty() ? d.getReturnType2() : null : (ASTNode) d.modifiers().get(0); if (first != null) way(p).fix("Add annotation", first.getStartPosition(), first.getStartPosition(), "@" + name + r.line(first.getStartPosition())); }
  }
  /** Turns an annotation around: something may be missing, or never is. */
  void change(Report.Problem p, Annotation a) { if (ValueMarks.twin(a) instanceof String name) way(p).fix("Add annotation", a, "@" + name); }
  /** A method reference that may get null: the stream leaves it out before, or a lambda looks first. */
  void refer(Report.Problem p, MethodReference of) {
    if (outer(of).getParent() instanceof MethodInvocation c && c.getExpression() != null && !c.getName().getIdentifier().equals("reduce") && Code.isA(Code.type(c.getExpression()), "java.util.stream.BaseStream")) filtered(p, c.getExpression()); IMethodBinding m = of.resolveMethodBinding();
    if (m.isVarargs() || of.resolveTypeBinding() == null || !(of.resolveTypeBinding().getFunctionalInterfaceMethod() instanceof IMethodBinding to) || Code.isPrimitive(to.getReturnType(), "void") || to.getParameterTypes().length != m.getParameterTypes().length + (ValueFunctions.isUnbound(of, m) ? 1 : 0)) return;
    MethodDeclaration own = r.unit.findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration d ? d : ValueSources.method(m); List<String> names = new ArrayList<>(); if (ValueFunctions.isUnbound(of, m)) names.add(free(of, named(m.getDeclaringClass()), names)); int first = names.size(); for (int i = 0; i < m.getParameterTypes().length; i++) names.add(free(of, own != null ? ((VariableDeclaration) own.parameters().get(i)).getName().getIdentifier() : named(m.getParameterTypes()[i]), names));
    String text = r.text(of), from = text.substring(0, text.lastIndexOf("::")).strip(), name = names.get(0), given = "(" + String.join(", ", names.subList(first, names.size())) + ")"; way(p).fix("Replace with null-checking lambda", of, (names.size() == 1 ? name : "(" + String.join(", ", names) + ")") + " -> " + name + " != null ? " + (m.isConstructor() ? "new " + from + given : (first > 0 ? name : from) + "." + m.getName() + given) + " : " + (m.isConstructor() ? "null" : Common.usual(m.getReturnType())));
  }
  /** A name that nothing else has at this place. */
  private static String free(ASTNode at, String name, List<String> others) { String out = name; for (int i = 1; isTaken(at, out) || others.contains(out); i++) out = name + i; return out; }
  /** A stream that gives nothing to a lambda leaves it out before. */
  private void filter(Report.Problem p, Expression q) { if (q instanceof SimpleName n && Code.variable(n) != null && r.unit.findDeclaringNode(Code.variable(n)) instanceof VariableDeclaration v && v.getParent() instanceof LambdaExpression l && l.parameters().size() == 1 && outer(l).getParent() instanceof MethodInvocation c && c.getExpression() != null && Code.isA(Code.type(c.getExpression()), "java.util.stream.Stream")) filtered(p, c.getExpression()); }
  private void filtered(Report.Problem p, Expression stream) { way(p).fix("Insert 'filter(Objects::nonNull)' step", Code.end(stream), Code.end(stream), ".filter(~java.util.Objects::nonNull)"); }
  /** Whether a variable is used behind its declaration. */
  private static boolean isRead(VariableDeclarationStatement d) { return d.fragments().stream().anyMatch(f -> !Code.uses(d.getParent(), Code.variable(((VariableDeclaration) f).getName())).isEmpty()); }
  /** Another label for null: right before the default, or as the last one. */
  private void absent(Report.Problem p, ASTNode w) {
    List<?> all = statements(w); String value = w instanceof SwitchExpression x ? Common.usual(Code.type(x)) : ""; SwitchCase last = null; boolean isRule = false; for (Object o : all) if (o instanceof SwitchCase c) { isRule |= c.isSwitchLabeledRule(); if (c.isDefault()) last = c; } String added = isRule ? "case null -> " + (value.isEmpty() ? "{}" : value + ";") : "case null:", ends = value.isEmpty() ? "break;" : "yield " + value + ";";
    if (last == null) { int to = Code.end(w) - 1; String line = r.line(w.getStartPosition()), in = line + code().step(w.getStartPosition()); boolean isOpen = !isRule && !all.isEmpty() && !Code.leaves((Statement) all.get(all.size() - 1)); way(p).fix("Create 'null' branch", to, to, (isOpen ? in + "break;" : "") + in + added + (isRule ? "" : in + ends) + line); return; }
    int k = all.indexOf(last); boolean isOpen = !isRule && k > 0 && !Code.leaves((Statement) all.get(k - 1)); if (isOpen && !value.isEmpty()) return;
    String line = r.line(last.getStartPosition()); way(p).fix("Create 'null' branch", last.getStartPosition(), last.getStartPosition(), (isOpen ? code().step(last.getStartPosition()) + "break;" + line : "") + added + line + (isRule ? "" : code().step(last.getStartPosition()) + ends + line));
  }
  /** "a.length", "a.b" and "a::b": something of the object is read. */
  private static boolean isPart(Expression q) { ASTNode at = outer(q); return at.getParent() instanceof QualifiedName n && n.getQualifier() == at || at.getParent() instanceof FieldAccess f && f.getExpression() == at || at.getParent() instanceof ArrayAccess a && a.getArray() == at || at.getParent() instanceof ExpressionMethodReference m && m.getExpression() == at; }
  private static boolean isSet(Expression e) { ASTNode at = outer(e), up = at.getParent(); return up instanceof Assignment a && a.getLeftHandSide() == at || up instanceof PostfixExpression || up instanceof PrefixExpression x && (x.getOperator() == PrefixExpression.Operator.INCREMENT || x.getOperator() == PrefixExpression.Operator.DECREMENT); }
  /** A lambda whose whole body is an expression with this one in it. */
  private static LambdaExpression lambda(ASTNode n) { for (ASTNode at = n; at != null && !(at instanceof Statement) && !(at instanceof BodyDeclaration); at = at.getParent()) if (at.getParent() instanceof LambdaExpression l && l.getBody() == at) return l; return null; }
  private static Statement statement(ASTNode n) { while (n != null && !(n instanceof Statement)) { if (n instanceof BodyDeclaration || n.getParent() instanceof SwitchExpression x && x.getExpression() != n) return null; n = n.getParent(); } return (Statement) n; }
  /** Whether a statement always comes to an expression in it, once. */
  private static boolean isSure(Expression e, ASTNode in) {
    for (ASTNode at = e, up = at.getParent(); up != in && up != null; at = up, up = up.getParent()) if (up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) && i.getLeftOperand() != at || up instanceof ConditionalExpression c && c.getExpression() != at || up instanceof AnonymousClassDeclaration) return false; return true;
  }
  private static List<String> lines(String... all) { return java.util.Arrays.stream(all).filter(one -> !one.isEmpty()).toList(); }
  private String surrounded(Statement s, String test, String text) { String line = r.line(s.getStartPosition()), in = line + code().step(s.getStartPosition()); return "if (" + test + ") {" + in + text.replace(line, in) + line + "}"; }
  /** "case 1 -> value;" of a switch that gives a value: in a block it needs its yield. */
  private static boolean isGiven(Statement s) { return s instanceof YieldStatement y && y.isImplicit() && s.getParent() instanceof SwitchExpression; }
  /** Puts some statements in the place of one, or of the expression that a lambda gives. */
  private void place(Report.Problem p, String title, ASTNode old, List<String> all) { int at = old.getStartPosition(); if (old instanceof Statement s && (all.size() > 1 && !FlowCode.isListed(s) || FlowCode.isRule(s) && !(s instanceof Block)) || old instanceof Expression || old.getParent() instanceof IfStatement i && i.getElseStatement() != null && i.getThenStatement() == old) p.fix(title, old, block(at, all)); else p.fix(title, old, String.join(r.line(at), all)); }
  /** The end of a lambda, or a statement as it is. */
  private static String given(LambdaExpression l, String text) { return l == null ? text : result(l, text); }
  private static String result(LambdaExpression l, String text) { IMethodBinding m = l.resolveTypeBinding() == null ? null : l.resolveTypeBinding().getFunctionalInterfaceMethod(); return (m != null && !Code.isPrimitive(m.getReturnType(), "void") ? "return " : "") + text + ";"; }
  /** A type as it can be written at a place: without the names of the classes around it. */
  private static String type(ITypeBinding t, ASTNode place) { String text = FlowCode.type(t); for (ASTNode up = place; text != null && up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration d && d.resolveBinding() != null) text = text.replace(FlowCode.type(d.resolveBinding().getErasure()) + ".", ""); return text; }
  /** A name for an object of a type: "row" for a Row, "aLong" for a Long. */
  private static String named(ITypeBinding t) { if (t.isPrimitive()) return t.getName().substring(0, 1); String own = t.getErasure().getName(), name = Character.toLowerCase(own.charAt(0)) + own.substring(1); return own.matches("String|Object") ? name.substring(0, 1) : javax.lang.model.SourceVersion.isKeyword(name) ? "a" + own : name; }
  /** A name for what a call gives, the first of these that is free: the text it asks for, the name of the method, the past of that, and the type. */
  private static String named(Expression q, ASTNode place) {
    List<String> names = new ArrayList<>(); ITypeBinding type = Code.type(q); if (q instanceof MethodInvocation c) {
      String own = c.getName().getIdentifier(); if (c.arguments().size() == 1 && Code.string((Expression) c.arguments().get(0)) instanceof String key && key.matches("[A-Za-z]\\w*")) names.add(key);
      if (own.matches("(get|is|find|create|to)[A-Z].*")) names.add(own.replaceFirst("^[a-z]+", "")); else if (own.matches("[a-z]+") && !own.matches("get|find")) { names.add(own); if (!own.endsWith("s")) names.add(past(own)); }
    } else { if (Code.variable(q) != null) names.add(Code.variable(q).getName()); if (outer(q).getParent() instanceof MethodInvocation c && Code.method(c) != null && ((CompilationUnit) q.getRoot()).findDeclaringNode(Code.method(c).getMethodDeclaration()) instanceof MethodDeclaration d && c.arguments().contains(outer(q)) && c.arguments().size() <= d.parameters().size()) names.add(((VariableDeclaration) d.parameters().get(c.arguments().indexOf(outer(q)))).getName().getIdentifier()); }
    names.add(type == null ? "value" : type.isArray() ? type.getElementType().getName() + "s" : named(type)); if (type != null && type.getName().matches("String|Object")) names.add(type.getName()); names.replaceAll(name -> Character.toLowerCase(name.charAt(0)) + name.substring(1)); names.removeIf(javax.lang.model.SourceVersion::isKeyword);
    for (String name : names) if (!isTaken(place, name)) return name; for (int i = 1; ; i++) if (!isTaken(place, names.get(0) + i)) return names.get(0) + i;
  }
  /** Whether a name means something at a place already: in the code around it, or as a field. */
  private static boolean isTaken(ASTNode place, String name) {
    if (Code.isTaken(place, name)) return true;
    for (ASTNode up = place; up != null; up = up.getParent()) for (ITypeBinding t = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration d ? d.resolveBinding() : null; t != null; t = t.getSuperclass()) for (IVariableBinding v : t.getDeclaredFields()) if (v.getName().equals(name)) return true; return false;
  }
  private static final java.util.Map<String, String> PAST = java.util.Map.ofEntries(java.util.Map.entry("take", "taken"), java.util.Map.entry("make", "made"), java.util.Map.entry("write", "written"), java.util.Map.entry("send", "sent"), java.util.Map.entry("build", "built"), java.util.Map.entry("show", "shown"), java.util.Map.entry("give", "given"), java.util.Map.entry("know", "known"), java.util.Map.entry("keep", "kept"), java.util.Map.entry("hold", "held"), java.util.Map.entry("draw", "drawn"), java.util.Map.entry("choose", "chosen"), java.util.Map.entry("read", "read"), java.util.Map.entry("run", "run"), java.util.Map.entry("split", "split"), java.util.Map.entry("cut", "cut"), java.util.Map.entry("put", "put"));
  /** "load" is "loaded", "stop" is "stopped", "apply" is "applied". */
  private static String past(String verb) {
    if (PAST.containsKey(verb)) return PAST.get(verb); if (verb.endsWith("e")) return verb + "d"; if (verb.matches(".*[^aeiou]y")) return verb.substring(0, verb.length() - 1) + "ied";
    return verb + (verb.matches("[^aeiou]*[aeiou][^aeiouwxy]") ? verb.substring(verb.length() - 1) : "") + "ed";
  }

  // ---- casts, collections and switch
  /** The type that the value is known to have instead, or a question before a cast that only fails sometimes. */
  void cast(Report.Problem p, CastExpression c, ITypeBinding real, boolean isAlways) {
    if (isAlways) { ITypeBinding own = real == null ? null : real.getErasure(); String type = own == null ? null : type(own, c); if (type == null) return; int count = own.getTypeDeclaration().getTypeParameters().length; String rest = count == 0 ? "" : "<" + String.join(", ", java.util.Collections.nCopies(count, "?")) + ">"; p.fix("Replace '" + r.text(c.getType()) + "' with '" + own.getName() + rest + "' in cast", c.getType(), type + rest); return; }
    LambdaExpression lambda = lambda(c); Statement s = lambda == null ? statement(c) : null; ITypeBinding to = c.getType().resolveBinding(); if (to == null || to.isPrimitive() || to.isTypeVariable() || to.isIntersectionType() || to.isParameterizedType() && java.util.Arrays.stream(to.getTypeArguments()).anyMatch(a -> !a.isWildcardType() || a.getBound() != null)) return;
    boolean isSure = isSure(c, s == null ? lambda : s); if (s == null && lambda == null || s instanceof SwitchStatement || s instanceof SynchronizedStatement || s instanceof DoStatement || s instanceof ForStatement f && f.initializers().stream().noneMatch(o -> Common.isIn(c, (ASTNode) o)) || !isSure && split(c, s == null ? lambda.getBody() : s, "", null) == null || s instanceof VariableDeclarationStatement d && !Common.isIn(c, (ASTNode) d.fragments().get(0))) return;
    guard(p, Code.bare(c.getExpression()), c, c, s, lambda, "", r.text(c.getExpression()) + " instanceof " + r.text(c.getType()), "", isSure);
  }
  /** A statement taken apart, so that something can be asked right before an expression that is not always reached: a later part of a chain, or a branch of a choice. */
  private String split(Expression e, ASTNode s, String asked, Part part) {
    ASTNode at = e; while (at != s && at.getParent() instanceof Expression up && !(up instanceof InfixExpression i && Common.isChoice(i)) && !(up instanceof ConditionalExpression c && c.getExpression() != at)) at = up; if (at == s || !(at.getParent() instanceof Expression whole)) return null;
    String line = r.line(s.getStartPosition()), in = line + code().step(s.getStartPosition()), next = line + asked.replace("\n", line) + line, inner = in + asked.replace("\n", in) + in, test = part == null || part.test.isEmpty() ? "" : part.test + " && "; if (whole instanceof ConditionalExpression c) return split(c, at, s, asked, part);
    InfixExpression.Operator operator = ((InfixExpression) whole).getOperator(); while (whole.getParent() instanceof InfixExpression i && i.getOperator() == operator) whole = i; List<Expression> all = FlowCode.operands((InfixExpression) whole); int k = 0; while (!Common.isIn(e, all.get(k))) k++; if (k == 0) return null; for (Expression o : all.subList(0, k)) if (part != null && isAsked(o, all.get(k))) return null;
    int from = all.get(k).getStartPosition(), end = Code.end(all.get(k - 1)), to = Code.end(whole); boolean isAnd = operator == InfixExpression.Operator.CONDITIONAL_AND; if (!r.text(end, from).strip().equals(operator.toString())) return null; String first = r.text(whole.getStartPosition(), end), rest = part(from, to, part);
    if (isAnd && s instanceof IfStatement i && i.getExpression() == whole && i.getElseStatement() == null) return "if (" + first + ") {" + inner + "if (" + test + rest + r.text(to, Code.end(s)).replace(line, in) + line + "}";
    if (isAnd && s instanceof WhileStatement w && w.getExpression() == whole) return round(w, first, asked, test + (all.size() - k == 1 ? not(all.get(k), part) : "!(" + rest + ")"));
    if (whole != s && !(whole.getParent() == s && s instanceof ReturnStatement)) return null; String last = "return " + rest + (whole == s ? ";" : r.text(to, Code.end(s)));
    return "if (" + (isAnd ? code().not(all.subList(0, k), operator) : first) + ") return " + !isAnd + ";" + next + (test.isEmpty() ? last : "if (" + part.test + ") {" + in + last + line + "}");
  }
  /** Whether a condition asks for null, and what it asks for stands before a dot in some code behind it: that belongs together. */
  private boolean isAsked(Expression e, ASTNode code) {
    if (Common.isNot(e)) return isAsked(((PrefixExpression) Code.bare(e)).getOperand(), code); if (!(Code.bare(e) instanceof InfixExpression i)) return false; if (Common.isChoice(i)) return FlowCode.operands(i).stream().anyMatch(o -> isAsked(o, code));
    Expression a = Code.bare(i.getLeftOperand()), b = Code.bare(i.getRightOperand()); if (!(a instanceof NullLiteral || b instanceof NullLiteral)) return false; String asked = r.text(a instanceof NullLiteral ? b : a); boolean[] found = { false };
    code.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { ASTNode from = n instanceof MethodInvocation c ? c.getExpression() : n instanceof FieldAccess f ? f.getExpression() : n instanceof QualifiedName q ? q.getQualifier() : n instanceof ArrayAccess x ? x.getArray() : null; found[0] |= from != null && r.text(Code.bare(ValueFlow.uncast((Expression) from))).equals(asked); } }); return found[0];
  }
  /** A loop that does something before it asks whether it ends. */
  private String round(WhileStatement w, String first, String asked, String ends) {
    String line = r.line(w.getStartPosition()), in = line + code().step(w.getStartPosition()); return "while (" + first + ") {" + in + asked.replace("\n", in) + in + "if (" + ends + ") break;" + in + (w.getBody() instanceof Block b && !b.statements().isEmpty() ? inner(b, in) : r.moved(w.getBody(), w).replace(line, in)) + line + "}";
  }
  /** The opposite of an expression with the other text in it. */
  private String not(Expression e, Part part) { if (part == null) return code().not(e); return Common.isNot(e) ? part(((PrefixExpression) e).getOperand().getStartPosition(), Code.end(((PrefixExpression) e).getOperand()), part) : outer(part.old) == e && part.text.contains(" ? ") || FlowCode.rank(e) > FlowCode.PREFIX ? "!(" + part(e.getStartPosition(), Code.end(e), part) + ")" : "!" + part(e.getStartPosition(), Code.end(e), part); }
  /** "x = a ? b : c;" as an "if" with an "else". */
  private String split(ConditionalExpression c, ASTNode branch, ASTNode s, String asked, Part part) {
    ASTNode all = outer(c), up = all.getParent(); String line = r.line(s.getStartPosition()), in = line + code().step(s.getStartPosition()), before = "", start = all == s ? "return " : r.text(s.getStartPosition(), all.getStartPosition());
    if (up instanceof VariableDeclarationFragment f && s instanceof VariableDeclarationStatement d) { if (d.fragments().size() > 1 || type(Code.type(f.getName()), s) == null) return null; Type t = d.getType(); before = r.text(s.getStartPosition(), t.getStartPosition()) + (t.isVar() ? type(Code.type(f.getName()), s) : r.text(t)) + r.text(Code.end(t), Code.end(f.getName())) + ";" + line; start = f.getName().getIdentifier() + " = "; }
    else if (all != s && !(up == s && s instanceof ReturnStatement) && !(up instanceof Assignment a && a.getParent() == s && a.getLeftHandSide() instanceof Name)) return null; String end = all == s ? ";" : r.text(Code.end(all), Code.end(s)); boolean isFirst = c.getThenExpression() == branch; if (part != null && isAsked(c.getExpression(), branch)) return null; String step = code().step(s.getStartPosition()), test = part == null ? "" : part.test, own = start + part(branch.getStartPosition(), Code.end(branch), part) + end; if (!test.isEmpty()) own = "if (" + test + ") {" + in + step + own + in + "}"; own = in + asked.replace("\n", in) + in + own;
    return before + "if (" + r.text(c.getExpression()) + ") {" + (isFirst ? own : in + start + r.text(c.getThenExpression()) + end) + line + "} else {" + (isFirst ? in + start + r.text(c.getElseExpression()) + end : own) + line + "}";
  }
  /** A copy that can be changed, where the variable gets its collection. */
  void wrap(Report.Problem p, MethodInvocation c) {
    if (!(Code.bare(c.getExpression()) instanceof SimpleName n) || !(Code.variable(n) instanceof IVariableBinding v) || v.isField() || !(((CompilationUnit) c.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f) || !(f.getInitializer() instanceof Expression from) || Code.uses(Code.around(c, BodyDeclaration.class), v).stream().anyMatch(Code::isWritten)) return;
    String made = Code.is(v.getType(), "java.util.List", "java.util.Collection") ? "ArrayList" : Code.is(v.getType(), "java.util.Set") ? "HashSet" : Code.is(v.getType(), "java.util.Map") ? "HashMap" : null; if (made != null) p.fix("Wrap '" + n.getIdentifier() + "' with '" + made + "'", from, "new ~java.util." + made + "<>(" + r.text(from) + ")");
  }
  /** Takes out a label that nothing leads to, with the code that only it leads to. */
  void unlabel(Report.Problem p, String title, Expression e) {
    if (!(e.getParent() instanceof SwitchCase k)) return; if (!title.equals(SIMPLIFY) && (e instanceof Pattern || k.getParent() instanceof SwitchExpression)) rest(p, title, k); List<?> all = k.expressions(); int i = all.indexOf(e); if (all.size() > 1) { p.fix(title, i == 0 ? e.getStartPosition() : Code.end((ASTNode) all.get(i - 1)), i == 0 ? ((ASTNode) all.get(1)).getStartPosition() : Code.end(e), ""); return; }
    List<?> own = statements(k.getParent()); int at = own.indexOf(k), to = at + 1; boolean isShared = !k.isSwitchLabeledRule() && (at > 0 && !(own.get(at - 1) instanceof Statement s && !(s instanceof SwitchCase) && Code.leaves(s)) || at + 1 < own.size() && own.get(at + 1) instanceof SwitchCase); if (!isShared) while (to < own.size() && !(own.get(to) instanceof SwitchCase)) { if (!k.isSwitchLabeledRule() && own.get(to) instanceof VariableDeclarationStatement) return; to++; }
    int from = k.getStartPosition(), end = Code.end((ASTNode) own.get(to - 1)); if (isAlone(from, end)) { while (r.text.charAt(from - 1) != '\n') from--; while (end < r.text.length() && r.text.charAt(end) != '\n') end++; end = Math.min(r.text.length(), end + 1); } p.fix(title, from, end, "");
  }
  /** A switch that needs an answer for everything gets a "default" for what the label stood for. */
  private void rest(Report.Problem p, String title, SwitchCase k) {
    ASTNode in = k.getParent(); if (statements(in).stream().anyMatch(o -> o instanceof SwitchCase c && c.isDefault())) return; Expression what = in instanceof SwitchStatement s ? s.getExpression() : ((SwitchExpression) in).getExpression(); int end = Code.end(in) - 1, from = end; while (Character.isWhitespace(r.text.charAt(from - 1))) from--;
    String line = r.line(in.getStartPosition()), step = code().step(in.getStartPosition()), own = r.line(((ASTNode) statements(in).get(0)).getStartPosition()); if (own.equals(line)) own = line + step; p.fix(title, from, end, own + "default" + (k.isSwitchLabeledRule() ? " -> " : ":" + own + step) + "throw new IllegalStateException(\"Unexpected value: \" + " + (FlowCode.rank(what) > FlowCode.PREFIX ? "(" + r.text(what) + ")" : r.text(what)) + ");" + line);
  }
  private static List<?> statements(ASTNode n) { return n instanceof SwitchStatement s ? s.statements() : n instanceof SwitchExpression s ? s.statements() : List.of(); }
  /** Puts the code of the only label that is ever taken in the place of the whole switch. */
  void only(Report.Problem p, Expression e) {
    String title = "Remove unreachable branches"; if (!(e.getParent() instanceof SwitchCase k) || e instanceof Pattern && !(e instanceof TypePattern && k.getParent() instanceof SwitchStatement && k.expressions().size() == 1)) return; List<?> own = statements(k.getParent()); if (own.stream().mapToInt(o -> o instanceof SwitchCase c ? c.expressions().size() : 0).sum() < 2) return; int at = own.indexOf(k); List<Statement> kept = new ArrayList<>(); boolean isLeft = k.isSwitchLabeledRule();
    for (int i = at + 1; i < own.size() && !(k.isSwitchLabeledRule() && i > at + 1); i++) { Statement s = (Statement) own.get(i); if (s instanceof SwitchCase) continue; if (s instanceof BreakStatement b && b.getLabel() == null) { isLeft = true; break; } kept.add(s); if (Code.leaves(s)) { isLeft = true; break; } } if (!isLeft && at + 1 < own.size() && kept.isEmpty()) return;
    if (k.getParent() instanceof SwitchExpression x) { if (kept.size() == 1 && kept.get(0) instanceof YieldStatement y && y.isImplicit()) { Expression value = Code.bare(y.getExpression()); p.fix(title, x, FlowCode.wrapped(x, FlowCode.rank(value), r.text(value))); } else if (own.stream().anyMatch(o -> o instanceof SwitchCase c && c.isDefault())) alone(p, title, e, own, kept); return; }
    SwitchStatement w = (SwitchStatement) k.getParent(); for (Statement s : kept) if (isBroken(s, w)) return; int from = w.getStartPosition(); if (kept.isEmpty()) { gone(p, title, w, ""); return; }
    List<String> all = new ArrayList<>(); if (e instanceof TypePattern t && t.getPatternVariable2() instanceof SingleVariableDeclaration v) all.add(r.text(v.getType()) + " " + v.getName() + " = (" + r.text(v.getType()) + ") " + r.text(w.getExpression()) + ";"); all.addAll(kept.stream().map(s -> s instanceof YieldStatement y && y.isImplicit() ? r.text(y.getExpression()) + ";" : s instanceof Block b && kept.size() == 1 && !b.statements().isEmpty() ? inner(b, r.line(from)) : r.moved(s, w)).toList()); p.fix(title, w, FlowCode.isListed(w) ? String.join(r.line(from), all) : block(from, all));
  }
  /** Leaves one label and the default one of a switch that has to give a value. */
  private void alone(Report.Problem p, String title, Expression e, List<?> own, List<Statement> kept) {
    SwitchCase k = (SwitchCase) e.getParent(); if (k.expressions().size() > 1) p.fix(title, ((ASTNode) k.expressions().get(0)).getStartPosition(), Code.end((ASTNode) k.expressions().get(k.expressions().size() - 1)), r.text(e));
    for (int i = 0; i < own.size(); i++) if (own.get(i) instanceof SwitchCase c && c != k && !c.isDefault()) { int next = i + 1; while (next < own.size() && !(own.get(next) instanceof SwitchCase) && !kept.contains(own.get(next))) next++; p.fix(title, c.getStartPosition(), next < own.size() ? ((ASTNode) own.get(next)).getStartPosition() : Code.end((ASTNode) own.get(next - 1)), ""); }
  }
  private static boolean isBroken(Statement s, SwitchStatement w) { boolean[] found = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement n) { if (n.getLabel() != null) return false; ASTNode up = n.getParent(); while (up != w && !Code.isLoop(up) && !(up instanceof SwitchStatement)) up = up.getParent(); found[0] |= up == w; return false; } }); return found[0]; }
}
