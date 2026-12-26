import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections that look at statements: labels, semicolons, branches and what is assigned in them. */
final class LanguageStatements extends ASTVisitor {
  private final Report r; private final LanguageText t; private final LanguageSwitches switches; private final LanguageLift lift;
  LanguageStatements(Report report, LanguageText text) { r = report; t = text; switches = new LanguageSwitches(report, text); lift = new LanguageLift(report, text); }

  @Override public boolean visit(LabeledStatement n) {
    if (!r.on("UnusedLabel")) return true; String name = n.getLabel().getIdentifier(); boolean[] used = { false };
    n.getBody().accept(new ASTVisitor() {
      private boolean look(SimpleName to) { used[0] |= to != null && to.getIdentifier().equals(name); return false; }
      @Override public boolean visit(BreakStatement b) { return look(b.getLabel()); }
      @Override public boolean visit(ContinueStatement c) { return look(c.getLabel()); }
    });
    if (used[0]) return true; int to = t.find(":", Code.end(n.getLabel()), n.getBody().getStartPosition()) + 1; Report.Problem p = r.add("UnusedLabel", n.getLabel(), "No 'break' or 'continue' uses the label '" + name + "'"); if (to == 0) return true;
    while (to < r.text.length() && Character.isWhitespace(r.text.charAt(to))) to++; p.fix("Remove unused label", n.getStartPosition(), to, t.comments(n.getStartPosition(), to, " ")); return true;
  }

  // ---- x = x
  private static final String SILLY = "SillyAssignment", ITSELF = "Remove self assignment";
  /** Whether two expressions name the same variable of the same object. */
  private static boolean isSame(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); if (a instanceof ArrayAccess x) return b instanceof ArrayAccess y && isSame(x.getArray(), y.getArray()) && isSame(x.getIndex(), y.getIndex());
    if (a instanceof MethodInvocation m) return b instanceof MethodInvocation n && m.arguments().isEmpty() && n.arguments().isEmpty() && Code.method(m) != null && Code.method(m).isEqualTo(Code.method(n)) && isSameHolder(Code.method(m), a, b);
    IVariableBinding one = Code.variable(a), other = Code.variable(b); if (one == null && other == null) return Code.same(a, b); return one != null && other != null && one.isEqualTo(other) && (!one.isField() || isSameHolder(one, a, b));
  }
  private static boolean isSameHolder(IBinding member, Expression a, Expression b) {
    if (Modifier.isStatic(member.getModifiers())) return true; Expression of = holder(a), with = holder(b); return isOwn(of) && isOwn(with) ? holderClass(member, a, of) == holderClass(member, b, with) : !isOwn(of) && !isOwn(with) && isSame(of, with);
  }
  /** The class whose object has the member, where no other object is named. */
  private static ASTNode holderClass(IBinding member, Expression e, Expression holder) {
    if (holder == null) return LanguageScope.owner(e, member, member instanceof IVariableBinding v ? v.getDeclaringClass() : ((IMethodBinding) member).getDeclaringClass()); ASTNode at = LanguageScope.holder(e);
    if (((ThisExpression) holder).getQualifier() != null) while (at != null && !holder.resolveTypeBinding().isEqualTo(LanguageScope.type(at))) at = LanguageScope.holder(at); return at;
  }
  private static Expression holder(Expression e) { return Code.bare(e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : e instanceof MethodInvocation m ? m.getExpression() : null); }
  private static boolean isOwn(Expression holder) { return holder == null || holder instanceof ThisExpression; }

  @Override public boolean visit(Assignment n) {
    if (n.getOperator() == Assignment.Operator.ASSIGN) {
      if (r.on(SILLY)) silly(n); if (r.on("AssignmentUsedAsCondition")) condition(n);
    }
    parameter(n.getLeftHandSide()); return true;
  }
  private void silly(Assignment n) {
    Expression right = Common.uncast(n.getRightHandSide()), whole = n.getRightHandSide();
    if (right instanceof Assignment inner && inner.getOperator() == Assignment.Operator.ASSIGN && isSame(n.getLeftHandSide(), inner.getLeftHandSide())) { twice(inner); return; }
    if (!isSame(n.getLeftHandSide(), right) || lift.purity.hasEffect(right)) return; Report.Problem p = r.add(SILLY, right, "The variable gets the value it already has");
    if (n.getParent() instanceof ExpressionStatement s) { t.delete(p, ITSELF, s); return; } if (n.getParent() instanceof ForStatement f && (n.getLocationInParent() == ForStatement.UPDATERS_PROPERTY ? f.updaters() : f.initializers()).size() == 1) { p.fix(ITSELF, n, ""); return; }
    ASTNode at = n.getParent() instanceof ParenthesizedExpression up && !(up.getParent() instanceof InfixExpression) ? up : n; if (n.getParent().getLocationInParent() != ForStatement.INITIALIZERS_PROPERTY && !(n.getParent() instanceof ForStatement)) p.fix(ITSELF, at, r.text(whole));
  }
  private void twice(Assignment inner) { Expression name = Code.bare(inner.getLeftHandSide()); r.add(SILLY, name, "The variable is given the same value twice").fix(ITSELF, inner.getStartPosition(), inner.getRightHandSide().getStartPosition(), ""); }
  @Override public boolean visit(VariableDeclarationFragment n) {
    if (!r.on(SILLY) || n.getInitializer() == null || n.resolveBinding() == null) return true; Expression value = Common.uncast(n.getInitializer()); IVariableBinding own = n.resolveBinding();
    if (value instanceof Assignment inner && inner.getOperator() == Assignment.Operator.ASSIGN && isThis(inner.getLeftHandSide(), own)) twice(inner);
    else if (isThis(value, own)) r.add(SILLY, value, "The variable starts with its own value").fix(ITSELF, Code.end(n.getName()), Code.end(n), "");
    return true;
  }
  private static boolean isThis(Expression e, IVariableBinding own) { IVariableBinding v = Code.variable(e); return v != null && v.isEqualTo(own) && (Modifier.isStatic(own.getModifiers()) || isOwn(holder(Code.bare(e)))); }

  // ---- conditions and parameters
  private void condition(Assignment n) {
    ASTNode at = Code.outmost(n), up = at.getParent(); boolean asked = up instanceof IfStatement i && i.getExpression() == at || up instanceof WhileStatement w && w.getExpression() == at || up instanceof DoStatement d && d.getExpression() == at || up instanceof ForStatement f && f.getExpression() == at || up instanceof ConditionalExpression c && c.getExpression() == at;
    if (!asked || !Code.isPrimitive(n.getLeftHandSide().resolveTypeBinding(), "boolean")) return; int sign = t.find("=", Code.end(n.getLeftHandSide()), n.getRightHandSide().getStartPosition()); if (sign >= 0) r.add("AssignmentUsedAsCondition", n, "This condition assigns a value").fix("Replace '=' with '=='", sign, sign + 1, "==");
  }
  @Override public boolean visit(PostfixExpression n) { parameter(n.getOperand()); return true; }
  @Override public boolean visit(PrefixExpression n) { if (n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) parameter(n.getOperand()); return true; }
  private void parameter(Expression written) {
    if (!r.on("AssignmentToMethodParameter") || !(Code.bare(written) instanceof SimpleName name) || !(name.resolveBinding() instanceof IVariableBinding v) || !v.isParameter() || !(r.unit.findDeclaringNode(v) instanceof SingleVariableDeclaration own) || !(own.getParent() instanceof MethodDeclaration in) || in.getBody() == null) return;
    if (r.on("AssignmentToMethodParameter.ignoreTransformationOfOriginalParameter") && !(written.getParent() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.uses(a.getRightHandSide(), v).isEmpty())) return;
    extract(r.add("AssignmentToMethodParameter", written, "The parameter '" + name.getIdentifier() + "' gets a new value"), own, in, written);
  }
  /** A new variable takes the place of the parameter: from this assignment on, or from the start of the method. */
  private void extract(Report.Problem p, SingleVariableDeclaration own, MethodDeclaration in, Expression written) {
    List<Statement> body = Code.list(in.getBody()); IVariableBinding v = own.resolveBinding(); int first = 0; while (first < body.size() && (body.get(first) instanceof SuperConstructorInvocation || body.get(first) instanceof ConstructorInvocation) && Code.end(body.get(first)) <= written.getStartPosition()) first++;
    // Since Java 25 a variable can stand in front of "this(…)".
    if (first == body.size() || r.level < 25 && (body.get(first) instanceof SuperConstructorInvocation || body.get(first) instanceof ConstructorInvocation)) return;
    String title = "Extract parameter as local variable", type = r.text(own.getType()) + (own.isVarargs() ? "[]" : "") + "[]".repeat(own.getExtraDimensions()); boolean here = written.getParent() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && a.getParent() instanceof ExpressionStatement s && s.getParent() == in.getBody() && !(Code.bare(a.getRightHandSide()) instanceof Assignment);
    Expression value = here ? ((Assignment) written.getParent()).getRightHandSide() : null; Statement from = here ? (Statement) written.getParent().getParent() : body.get(first);
    String name = here ? LanguageNaming.name(from, value, Code.type(value), own.getName().getIdentifier(), v.getType()) : LanguageNaming.name(in.getBody(), own.getName(), v.getType()); int start = from.getStartPosition();
    if (here) p.fix(title, written, type + " " + name); else p.fix(title, start, start, type + " " + name + " = " + own.getName().getIdentifier() + ";" + r.line(start));
    for (SimpleName use : Code.uses(in.getBody(), v)) if (use.getStartPosition() >= start && !(here && use.getStartPosition() <= Code.end(value))) p.fix(title, use, name);
  }

  // ---- branches
  @Override public boolean visit(IfStatement n) {
    if (r.on("ConfusingElse")) otherwise(n); if (r.on(EMPTY)) empty(n); return true;
  }
  private void otherwise(IfStatement n) {
    Statement no = n.getElseStatement(); if (no == null || LanguageFlow.completes(n.getThenStatement())) return; IfStatement top = n;
    while (top.getParent() instanceof IfStatement up && up.getElseStatement() == top) { if (LanguageFlow.completes(up.getThenStatement())) return; top = up; } if (!(top.getParent() instanceof Block || top.getParent() instanceof SwitchStatement || top.getParent() instanceof SwitchExpression)) return;
    if (!r.on("ConfusingElse.reportWhenNoStatementFollow") && Code.after(top) == null) return;
    int at = t.find("else", Code.end(n.getThenStatement()), no.getStartPosition()), from = at; if (at < 0) return; Report.Problem p = r.add("ConfusingElse", at, at + 4, "The branch above always leaves, so the 'else' says nothing");
    String line = r.line(top.getStartPosition()), before = t.comments(at + 4, no.getStartPosition(), line), code = no instanceof Block b ? t.inner(b, top) : r.text(no); while (Character.isWhitespace(r.text.charAt(from - 1))) from--;
    // Names of the branch that the code behind it has as well stay in their block.
    if (no instanceof Block b && clashes(b, top)) code = r.text(no); String all = before + (before.isEmpty() || code.isEmpty() ? "" : line) + code; p.fix("Remove redundant 'else'", from, Code.end(no), all.isEmpty() ? "" : line + all);
  }
  private static boolean clashes(Block b, Statement above) {
    List<String> own = new ArrayList<>(); for (Statement s : Code.list(b)) if (s instanceof VariableDeclarationStatement v) for (Object f : v.fragments()) own.add(((VariableDeclaration) f).getName().getIdentifier()); if (own.isEmpty()) return false; boolean[] found = { false };
    for (Statement s = Code.after(above); s != null; s = Code.after(s)) s.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.isDeclaration() && own.contains(n.getIdentifier()); return false; } }); return found[0];
  }

  private static final String EMPTY = "EmptyStatementBody";
  private boolean isEmpty(Statement s) { return s instanceof EmptyStatement || s instanceof Block b && r.on("EmptyStatementBody.m_reportEmptyBlocks") && Code.list(b).stream().allMatch(this::isEmpty) && !(r.on("EmptyStatementBody.commentsAreContent") && t.hasComment(b.getStartPosition(), Code.end(b))); }
  private Report.Problem word(String id, ASTNode n, String word, String message) { return r.add(id, n.getStartPosition(), n.getStartPosition() + word.length(), message); }
  private void empty(IfStatement n) {
    Statement no = n.getElseStatement(); String effects = "Delete statement extracting side effects";
    if (isEmpty(n.getThenStatement())) { Report.Problem p = word(EMPTY, n, "if", "The 'if' does nothing"); if (no == null || isEmpty(no)) gone(p, effects, n, n.getExpression()); }
    else if (no != null && isEmpty(no)) { int at = t.find("else", Code.end(n.getThenStatement()), no.getStartPosition()); if (at >= 0) r.add(EMPTY, at, at + 4, "The 'else' does nothing"); }
  }
  private void loop(Statement n, String word, Statement body) { if (r.on(EMPTY) && isEmpty(body)) word(EMPTY, n, word, "The loop does nothing"); }
  @Override public boolean visit(ForStatement n) { loop(n, "for", n.getBody()); return true; }
  @Override public boolean visit(WhileStatement n) { loop(n, "while", n.getBody()); return true; }
  @Override public boolean visit(DoStatement n) { loop(n, "do", n.getBody()); return true; }
  @Override public boolean visit(EnhancedForStatement n) { if (r.on(EMPTY) && isEmpty(n.getBody())) gone(word(EMPTY, n, "for", "The loop does nothing"), "Delete statement extracting side effects", n, n.getExpression()); return true; }
  /** The statement goes; what its expression does and its comments stay. */
  private void gone(Report.Problem p, String title, Statement n, Expression e) {
    for (Expression one : lift.purity.effects(e)) for (ASTNode up = one; up != n; up = up.getParent()) if (up instanceof SwitchExpression) return;
    String line = r.line(n.getStartPosition()); List<Expression> kept = new ArrayList<>(); List<String> rest = lift.effects(e, line, kept); int from = n.getStartPosition();
    for (Expression one : kept) { String said = t.comments(from, one.getStartPosition(), line); if (!said.isEmpty()) rest.add(said); from = Code.end(one); } String said = t.comments(from, Code.end(n), line); if (!said.isEmpty()) rest.add(said);
    if (rest.isEmpty() && n.getParent() instanceof IfStatement up && up.getElseStatement() == n) { from = t.find("else", Code.end(up.getThenStatement()), n.getStartPosition()); while (from > 0 && Character.isWhitespace(r.text.charAt(from - 1))) from--; p.fix(title, from, Code.end(n), ""); return; }
    if (rest.isEmpty()) { t.delete(p, title, n); return; } p.fix(title, n, n.getParent() instanceof Block || n.getParent() instanceof SwitchStatement ? String.join(line, rest) : LanguageLift.block(rest, line));
  }

  @Override public boolean visit(SwitchStatement n) {
    List<Statement> all = Code.siblings(n.statements().isEmpty() ? n : (Statement) n.statements().get(0)); if (n.statements().isEmpty()) { all = List.of(); if (r.on(EMPTY)) gone(word(EMPTY, n, "switch", "The 'switch' does nothing"), "Delete statement extracting side effects", n, n.getExpression()); }
    switches.look(n, n.getExpression(), all); return true;
  }
  @SuppressWarnings("unchecked") @Override public boolean visit(SwitchExpression n) { switches.look(n, n.getExpression(), n.statements()); return true; }

  // ---- try
  @Override public boolean visit(TryStatement n) {
    Block last = n.getFinally(); if (last != null && r.on("FinallyBlockCannotCompleteNormally") && !LanguageFlow.completes(last)) { int before = Code.end(n.catchClauses().isEmpty() ? n.getBody() : (ASTNode) n.catchClauses().get(n.catchClauses().size() - 1)), at = t.find("finally", before, last.getStartPosition()); if (at >= 0) r.add("FinallyBlockCannotCompleteNormally", at, at + 7, "The 'finally' section always leaves, and an exception on its way is lost"); }
    if (r.on("UnreachableCatch") && n.catchClauses().size() > 1) caught(n);
    if (r.on(SEMICOLON) && !n.resources().isEmpty()) semicolon(t.skip(Code.end((ASTNode) n.resources().get(n.resources().size() - 1)))); return true;
  }
  private void caught(TryStatement n) {
    List<ITypeBinding> thrown = LanguageExceptions.of(n), before = new ArrayList<>();
    for (Object item : n.catchClauses()) {
      CatchClause c = (CatchClause) item; Type type = c.getException().getType(); List<Type> types = new ArrayList<>(), gone = new ArrayList<>(); if (type instanceof UnionType many) for (Object one : many.types()) types.add((Type) one); else types.add(type);
      if (!before.isEmpty()) for (Type one : types) {
        ITypeBinding own = one.resolveBinding(); if (own == null || !isChecked(own)) continue; boolean covered = false, open = false;
        for (ITypeBinding e : thrown) { if (own.isSubTypeCompatible(e) && !own.isEqualTo(e)) open = true; if (!e.isSubTypeCompatible(own)) continue; if (before.stream().anyMatch(e::isSubTypeCompatible)) covered = true; else open = true; }
        if (covered && !open) gone.add(one);
      }
      if (!gone.isEmpty()) {
        Report.Problem p = word("UnreachableCatch", c, "catch", "The sections above catch everything this one could get"); int from = c.getStartPosition(); while (Character.isWhitespace(r.text.charAt(from - 1))) from--;
        if (gone.size() == types.size()) p.fix("Delete catch", from, Code.end(c), ""); else for (Type one : gone) {
          int at = types.indexOf(one), first = one.getStartPosition(), last = Code.end(one); if (at + 1 < types.size()) { last = t.find("|", last, types.get(at + 1).getStartPosition()) + 1; while (Character.isWhitespace(r.text.charAt(last))) last++; } else { first = t.find("|", Code.end(types.get(at - 1)), first); while (Character.isWhitespace(r.text.charAt(first - 1))) first--; }
          p.fix("Delete catch", first, last, "");
        }
      }
      // Several exceptions of which one can't come are an error of the compiler, and the section says nothing about the next ones.
      if (types.size() == 1 || types.stream().map(Type::resolveBinding).noneMatch(b -> b != null && isChecked(b) && thrown.stream().noneMatch(e -> e.isSubTypeCompatible(b)))) for (Type one : types) if (one.resolveBinding() != null) before.add(one.resolveBinding());
    }
  }
  private static boolean isChecked(ITypeBinding t) { return Code.isA(t, "java.lang.Exception") && !Code.isA(t, "java.lang.RuntimeException") && !Code.is(t, "java.lang.Exception"); }

  // ---- semicolons
  private static final String SEMICOLON = "UnnecessarySemicolon";
  private int semicolon(int at) { if (at >= r.text.length() || r.text.charAt(at) != ';') return at; t.without(r.add(SEMICOLON, at, at + 1, "This semicolon ends nothing"), "Remove unnecessary semicolon", at, at + 1); return t.skip(at + 1); }
  private void semicolons(int from) { for (int at = t.skip(from), next = semicolon(at); next != at; next = semicolon(at)) at = next; }
  @Override public boolean visit(EmptyStatement n) { if (r.on(SEMICOLON) && (n.getParent() instanceof Block || n.getParent() instanceof SwitchStatement || n.getParent() instanceof SwitchExpression)) semicolon(n.getStartPosition()); return true; }
  @Override public boolean visit(CompilationUnit n) { if (r.on(SEMICOLON)) for (Object type : n.types()) semicolons(Code.end((ASTNode) type)); return true; }
  private void members(ASTNode n, List<?> members) {
    if (!r.on(SEMICOLON) || r.isMade(n)) return; if (!(n instanceof EnumDeclaration)) { int from = n instanceof AnonymousClassDeclaration ? n.getStartPosition() : t.opened(n); if (from >= 0) semicolons(from + 1); }
    for (Object m : members) if (!r.isMade((ASTNode) m)) semicolons(Code.end((ASTNode) m));
  }
  @Override public boolean visit(TypeDeclaration n) { members(n, n.bodyDeclarations()); return true; }
  @Override public boolean visit(RecordDeclaration n) { members(n, n.bodyDeclarations()); return true; }
  @Override public boolean visit(AnnotationTypeDeclaration n) { members(n, n.bodyDeclarations()); return true; }
  @Override public boolean visit(AnonymousClassDeclaration n) { members(n, n.bodyDeclarations()); return true; }
  @Override public boolean visit(EnumDeclaration n) {
    if (!r.on(SEMICOLON) || r.isMade(n)) return true; ASTNode last = n.enumConstants().isEmpty() ? null : (ASTNode) n.enumConstants().get(n.enumConstants().size() - 1), before = n.superInterfaceTypes().isEmpty() ? n.getName() : (ASTNode) n.superInterfaceTypes().get(n.superInterfaceTypes().size() - 1);
    int at = t.skip(last != null ? Code.end(last) : t.find("{", Code.end(before), Code.end(n)) + 1); if (r.text.startsWith(",", at)) at = t.skip(at + 1); if (r.text.startsWith(";", at) && (!n.bodyDeclarations().isEmpty() || r.text.startsWith(";", t.skip(at + 1)))) at = t.skip(at + 1);
    if (!r.on("UnnecessarySemicolon.ignoreAfterEnumConstants")) semicolons(at); members(n, n.bodyDeclarations()); return true;
  }
}
