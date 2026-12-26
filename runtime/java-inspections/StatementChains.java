import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Several "if" that ask the same value again and again: a switch says it once. */
final class StatementChains {
  private static final String TITLE = "Replace 'if' with 'switch'";
  private final Report r; private final StatementText t; private final StatementRules rules; private final StatementEffects effects;
  StatementChains(StatementRules rules, StatementEffects effects) { this.rules = rules; this.effects = effects; t = rules.t; r = t.r; }

  private enum Kind { NONE, NULL, TEXT, WHOLE, ENUM, TYPE }
  /** One "if" as a branch of a switch: its labels, a pattern with the condition behind it, and the type that needs a name. */
  private static final class Case {
    final IfStatement at; final List<String> labels = new ArrayList<>(); final List<Expression> kept = new ArrayList<>(); boolean empty, alone, asks; Type type; ITypeBinding asked; String pattern; final List<Expression> guard = new ArrayList<>();
    Case(IfStatement at) { this.at = at; }
  }
  /** What the conditions of a chain say so far. */
  private static final class Chain {
    Expression on; Kind kind = Kind.NONE; boolean empty, whole; Object first; final List<Case> cases = new ArrayList<>(); final Set<Object> seen = new HashSet<>(); final List<ITypeBinding> covered = new ArrayList<>(); Statement rest;
    IfStatement last() { return cases.get(cases.size() - 1).at; }
  }

  void look(IfStatement n) {
    if (r.level < 7 || n.getParent() instanceof IfStatement) return; Chain chain = chain(n); if (chain == null || chain.cases.isEmpty() || isLater(n, chain)) return; ITypeBinding type = Code.type(chain.on); boolean plain = type != null && type.isPrimitive(), known = plain || StatementNulls.isFull(chain.on), harmless = known || chain.cases.get(0).asks || chain.empty;
    if (r.level < 21 && (chain.kind == Kind.TYPE || chain.empty || !harmless) ) return; Report.Problem p = r.add("IfCanBeSwitch", n.getStartPosition(), n.getStartPosition() + 2, "The conditions can be the labels of a 'switch'");
    boolean asked = chain.kind == Kind.TEXT || chain.kind == Kind.TYPE || chain.kind == Kind.ENUM && (!type.isEnum() || r.on("IfCanBeSwitch.suggestEnumSwitches")) || chain.kind == Kind.WHOLE && r.on("IfCanBeSwitch.suggestIntSwitches"); if (!asked || chain.cases.size() < r.number("IfCanBeSwitch.minimumBranches", 3) || chain.whole && chain.rest != null || !harmless && chain.rest == null && !r.on("IfCanBeSwitch.!onlySuggestNullSafe")) p.offered();
    if ((chain.kind != Kind.TEXT || Code.isString(chain.on)) && !(chain.whole && known && chain.rest != null) && !(chain.cases.size() + chain.cases.get(0).labels.size() > 2 && isChanging(chain.on)) && chain.cases.stream().noneMatch(StatementChains::isLoose)) write(p, n, chain, known || chain.cases.get(0).asks); if (p.offered && p.title == null) r.found.remove(p);
  }
  /** Whether a value is another one each time it is asked. */
  private static boolean isChanging(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { found[0] |= n instanceof MethodInvocation m && m.getName().getIdentifier().matches("(?:read|next|poll|pop|take|remove|increment|decrement|getAnd).*"); return !found[0]; } }); return found[0] || isWriting(e); }
  private static boolean isWriting(Expression e) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { found[0] |= n instanceof Assignment || n instanceof PostfixExpression || n instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); return !found[0]; } }); return found[0]; }
  /** Whether a condition behind a pattern needs a variable that changes, which the language doesn't allow there. */
  private static boolean isLoose(Case one) { boolean[] found = { false }; for (Expression e : one.guard) e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.resolveBinding() instanceof IVariableBinding v && !v.isField() && !v.isEnumConstant() && !StatementFlow.isKept(n, v); return true; } }); return found[0]; }

  // ---- reading
  /** The "if", its "else if" and, where every branch so far leaves, the next "if" about the same value. */
  private Chain chain(IfStatement n) {
    Chain chain = new Chain(); if (!read(chain, n)) return null;
    while (chain.rest == null && chain.cases.stream().allMatch(c -> !StatementFlow.ends(c.at.getThenStatement())) && n.getParent() instanceof Block | n.getParent() instanceof SwitchStatement && Code.after(top(chain.cases.get(0).at, chain)) instanceof IfStatement next && fits(chain, next)) if (!read(chain, next)) return null; return chain;
  }
  /** The statement of the list that holds the last "if" of a chain. */
  private static Statement top(IfStatement first, Chain chain) { Statement at = chain.last(); while (at.getParent() != first.getParent()) at = (Statement) at.getParent(); return at; }
  private boolean read(Chain chain, IfStatement n) { for (Statement at = n; at != null; at = ((IfStatement) at).getElseStatement()) { if (!(at instanceof IfStatement i)) { chain.rest = at; break; } if (!add(chain, i)) return false; } return true; }
  /** Whether the first condition of an "if" could be one more branch, apart from labels that repeat. */
  private boolean fits(Chain chain, IfStatement n) { Chain own = new Chain(); own.on = chain.on; own.seen.addAll(chain.seen); return add(own, n) && (own.kind == chain.kind || own.empty && own.kind == Kind.NONE && chain.kind != Kind.TEXT && chain.kind != Kind.ENUM || chain.empty && chain.kind == Kind.NONE && own.kind == Kind.TYPE); }
  /** Whether the "if" just before asks the same value, or for the same constant: that is the place to begin. */
  private boolean isLater(IfStatement n, Chain chain) {
    if (!(Code.before(n) instanceof IfStatement before)) return false; Chain own = new Chain(), other = new Chain(); List<Expression> parts = new ArrayList<>(); parts(before.getExpression(), Operator.CONDITIONAL_OR, parts); if (!add(own, n)) return false;
    if (add(other, before) && StatementText.alike(other.on, chain.on) && (other.kind == chain.kind || other.kind == Kind.NONE && chain.kind == Kind.TYPE)) return true; other = new Chain(); return own.first != null && label(other, new Case(before), parts.get(0)) && own.first.equals(other.first);
  }
  private boolean add(Chain chain, IfStatement n) {
    Case one = new Case(n); Expression test = Code.bare(n.getExpression()); List<Expression> parts = new ArrayList<>(); parts(test, Operator.CONDITIONAL_OR, parts);
    if (parts.size() > 1) { for (Expression part : parts) if (!label(chain, one, part)) return false; if (one.type != null && one.labels.size() > (one.empty ? 1 : 0)) return false; chain.cases.add(one); return true; }
    parts.clear(); parts(test, Operator.CONDITIONAL_AND, parts); if (parts.size() == 1) { if (!label(chain, one, test)) return false; chain.cases.add(one); return true; }
    Expression asked = null; for (Expression part : parts) if (asked == null && (part instanceof InstanceofExpression || part instanceof PatternInstanceofExpression)) asked = part; else one.guard.add(part);
    // What stood before the question for the type is asked behind it.
    for (Expression part : parts) if (part == asked) break; else if (!effects.isPure(part)) return false;
    if (asked == null || one.guard.stream().anyMatch(StatementChains::isWriting) || !label(chain, one, asked)) return false; chain.cases.add(one); return true;
  }
  private static void parts(Expression e, Operator sign, List<Expression> out) { if (Code.bare(e) instanceof InfixExpression i && i.getOperator() == sign) for (Expression part : Common.operands(i)) if (sign == Operator.CONDITIONAL_OR) parts(part, sign, out); else out.add(part); else out.add(e); }
  private boolean isOn(Chain chain, Expression e) { ITypeBinding type = Code.type(e); if (type == null || type.isArray()) return false; if (chain.on == null) { chain.on = Code.bare(e); return true; } return StatementText.alike(chain.on, Code.bare(e)); }
  private static boolean is(Chain chain, Kind kind) { if (chain.kind != Kind.NONE && chain.kind != kind || chain.empty && kind != Kind.TYPE) return false; chain.kind = kind; return true; }

  /** Reads one condition: it compares the value of the chain with a constant or asks for its type. */
  private boolean label(Chain chain, Case one, Expression whole) {
    Expression e = Code.bare(whole);
    if (e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression) return type(chain, one, e);
    if (e instanceof InfixExpression i) {
      if (i.getOperator() != Operator.EQUALS || i.hasExtendedOperands()) return false; Expression left = i.getLeftOperand(), right = i.getRightOperand(); boolean swapped = isConstant(left) && !isConstant(right); return constant(chain, one, swapped ? right : left, swapped ? left : right, false);
    }
    if (!(e instanceof MethodInvocation m)) return false; Expression on = m.getExpression(), first = Code.argument(m, 0);
    if (Code.calls(m, "java.util.Objects", "equals") && m.arguments().size() == 2) { Expression second = Code.argument(m, 1); boolean swapped = isConstant(first); return !(Code.bare(swapped ? first : second) instanceof NullLiteral) && constant(chain, one, swapped ? second : first, swapped ? first : second, false); }
    if (Code.calls(m, "java.lang.String", "isEmpty") && on != null) { if (!isOn(chain, on) || !is(chain, Kind.TEXT) || !chain.seen.add("")) return false; if (chain.first == null) chain.first = ""; one.labels.add("\"\""); if (chain.cases.isEmpty() && one.labels.size() == 1) one.asks = true; return true; }
    if (on == null || m.arguments().size() != 1 || !m.getName().getIdentifier().equals("equals")) return false; boolean swapped = isConstant(on); return constant(chain, one, swapped ? first : on, swapped ? on : first, !swapped);
  }
  private static boolean isConstant(Expression e) { return Code.bare(e) instanceof NullLiteral || e.resolveConstantExpressionValue() != null || Code.variable(e) instanceof IVariableBinding v && v.isEnumConstant(); }
  private boolean constant(Chain chain, Case one, Expression on, Expression value, boolean asks) {
    Expression e = Code.bare(value); if (isConstant(on) || !isOn(chain, on)) return false; ITypeBinding type = Code.type(on);
    if (e instanceof NullLiteral) { if (asks || type.isPrimitive() || type.isCapture() || chain.kind != Kind.NONE && chain.kind != Kind.TYPE || chain.empty) return false; one.labels.add("null"); return chain.empty = one.empty = true; }
    if (Code.variable(e) instanceof IVariableBinding v && v.isEnumConstant()) { if (!is(chain, Kind.ENUM) || !chain.seen.add(v.getName())) return false; one.labels.add(type.isEnum() ? v.getName() : t.type(v.getDeclaringClass(), one.at) + "." + v.getName()); }
    else if (e.resolveConstantExpressionValue() instanceof String s) { if (!is(chain, Kind.TEXT) || !chain.seen.add(s)) return false; one.labels.add(t.text(value)); }
    else {
      Object found = e.resolveConstantExpressionValue(); Integer number = found instanceof Character c ? Integer.valueOf(c) : found instanceof Integer || found instanceof Short || found instanceof Byte ? Integer.valueOf(((Number) found).intValue()) : null; String name = Code.name(type);
      if (number == null || !Set.of("int", "char", "short", "byte", "java.lang.Integer", "java.lang.Character", "java.lang.Short", "java.lang.Byte").contains(name) || !is(chain, Kind.WHOLE) || !chain.seen.add(number)) return false; one.labels.add(t.text(value));
    }
    if (chain.first == null) chain.first = Code.variable(e) instanceof IVariableBinding v && v.isEnumConstant() ? v.getKey() : e.resolveConstantExpressionValue(); one.kept.add(value); if (asks && chain.cases.isEmpty() && one.labels.size() == 1) one.asks = true; return true;
  }
  private boolean type(Chain chain, Case one, Expression e) {
    Expression on = Common.tested(e); if (one.type != null || one.pattern != null || !isOn(chain, on) || !is(chain, Kind.TYPE) || chain.whole) return false; ITypeBinding type, own = Code.type(chain.on);
    if (e instanceof InstanceofExpression i) { one.type = i.getRightOperand(); type = one.type.resolveBinding(); one.kept.add(e); }
    else { ASTNode pattern = part((PatternInstanceofExpression) e); int word = r.text.indexOf("instanceof", Code.end(on)); one.pattern = t.hasComment(Code.end(on), pattern.getStartPosition()) ? t.text(pattern) : r.text(word + 10, Code.end(pattern)).strip(); one.kept.add(e); type = pattern instanceof SingleVariableDeclaration v ? v.getType().resolveBinding() : pattern instanceof TypePattern p ? declared(p) : null; if (type == null && !(pattern instanceof RecordPattern)) return false; if (type == null) return true; }
    if (type == null) return false; for (ITypeBinding before : chain.covered) if (type.getErasure().isAssignmentCompatible(before)) return false; one.asked = type; if (one.guard.isEmpty() && one.at.getExpression() != null && !hasGuard(one.at)) { chain.covered.add(type.getErasure()); chain.whole = own.getErasure().isAssignmentCompatible(type.getErasure()); } return true;
  }
  private static boolean hasGuard(IfStatement n) { return Code.bare(n.getExpression()) instanceof InfixExpression i && i.getOperator() == Operator.CONDITIONAL_AND; }
  private static ASTNode part(PatternInstanceofExpression e) { return e.getAST().apiLevel() >= 21 ? e.getPattern() : e.getRightOperand(); }
  private static ITypeBinding declared(TypePattern p) { return p.getPatternVariable2() instanceof SingleVariableDeclaration v ? v.getType().resolveBinding() : p.getPatternVariable2() instanceof VariableDeclarationFragment f && f.resolveBinding() != null ? f.resolveBinding().getType() : null; }

  // ---- writing
  private void write(Report.Problem p, IfStatement n, Chain chain, boolean full) {
    List<StatementRules.Rule> all = new ArrayList<>(); IfStatement last = chain.last(); Statement end = top(n, chain); List<BreakStatement> out = new ArrayList<>(); boolean[] old = { false }; int from = n.getStartPosition();
    for (Case one : chain.cases) { StatementRules.Rule x = rule(one, chain, from, one.at.getThenStatement(), n, out, old); all.add(x); from = t.behind(one.at.getThenStatement()); if (one.empty && one.labels.size() + (one.asked != null || one.pattern != null ? 1 : 0) > 1) split(all, x, one); }
    String missing = full || chain.empty ? "default" : "case null, default"; if (chain.whole) { if (full || chain.empty) missing = null; else missing = "case null"; }
    if (chain.rest != null) { StatementRules.Rule x = body(missing, chain.rest, n, out, old); x.rest = true; List<Comment> before = t.comments(from, chain.rest.getStartPosition()); x.head.addAll(0, before); all.add(x); } boolean arrows = r.level >= 14 && !old[0];
    // What stands behind the last branch in its line stays behind the switch.
    StatementRules.Rule stop = all.get(all.size() - 1); Statement lastly = chain.rest != null ? chain.rest : last.getThenStatement(); int close = Code.end(lastly); stop.tail.removeIf(c -> c.getStartPosition() >= close);
    String header = "switch (" + t.text(chain.on) + ")", in = t.indent(n), at = in + t.step();
    if (arrows && out.isEmpty() && StatementText.isListed(n)) {
      List<StatementRules.Rule> more = new ArrayList<>(all); StatementRules.Value value = more.stream().anyMatch(x -> x.body.size() > 1 || x.body.isEmpty() && !x.rest || x.last() instanceof Block) ? null : rules.value(n, end, more, false, missing, true);
      if (value != null && (value.variable == null || value.old == null || "default".equals(missing))) { rules.put(p, TITLE, n, end, header, List.of(), more, value, in, at); return; }
    }
    if (chain.rest == null && missing != null && (!full || chain.kind == Kind.TYPE || chain.empty)) { StatementRules.Rule x = new StatementRules.Rule(missing, List.of()); x.rest = true; all.add(x); }
    if (!out.isEmpty() && !label(p, StatementRules.past(out.get(0)), all, out)) return; p.fix(TITLE, n.getStartPosition(), close, rules.whole(header, List.of(), all, in, at, arrows));
  }
  /** The branch for one "if": from is the end of the one before. */
  private StatementRules.Rule rule(Case one, Chain chain, int from, Statement then, IfStatement first, List<BreakStatement> out, boolean[] old) {
    StatementRules.Rule x = body(null, then, first, out, old); List<Comment> before = one.at == first ? List.of() : t.comments(from, one.at.getStartPosition()); x.above.addAll(before);
    List<Comment> asked = new ArrayList<>(); for (Comment c : t.comments(one.at.getStartPosition(), then.getStartPosition())) { boolean stays = false; for (Expression e : one.kept) stays |= !(e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression) && c.getStartPosition() >= e.getStartPosition() && Code.end(c) <= Code.end(e); for (Expression e : one.guard) stays |= c.getStartPosition() >= e.getStartPosition() && Code.end(c) <= Code.end(e); if (!stays) asked.add(c); } x.head.addAll(0, asked);
    StringBuilder label = new StringBuilder("case ").append(String.join(", ", one.labels)); List<String> guard = new ArrayList<>(); if (one.pattern != null) label.append(one.labels.isEmpty() ? "" : ", ").append(one.pattern); else if (one.type != null) label.append(one.labels.isEmpty() ? "" : ", ").append(named(one, chain, x, guard));
    if (guard.isEmpty()) for (Expression e : one.guard) guard.add(t.text(e)); if (!guard.isEmpty()) label.append(" when ").append(String.join(" && ", guard)); x.label = label.toString(); return x;
  }
  /** "case null" can't stand beside a pattern: the branch is written twice. */
  private void split(List<StatementRules.Rule> all, StatementRules.Rule x, Case one) { StatementRules.Rule empty = new StatementRules.Rule("case null", x.body); empty.edits.addAll(x.edits); empty.above.addAll(x.above); x.above.clear(); x.label = x.label.replaceFirst("null, ", ""); all.add(all.size() - 1, empty); }
  private StatementRules.Rule body(String label, Statement s, IfStatement first, List<BreakStatement> out, boolean[] old) {
    List<Statement> all = Code.list(s); StatementRules.Rule x = new StatementRules.Rule(label, all); if (s instanceof Block b) { x.head.addAll(t.comments(b.getStartPosition(), all.isEmpty() ? Code.end(b) : all.get(0).getStartPosition())); if (!all.isEmpty()) x.tail.addAll(t.comments(Code.end(x.last()), Code.end(b))); } x.tail.addAll(t.comments(Code.end(s), t.behind(s)));
    for (Statement one : all) one.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement b) { Statement to = StatementRules.past(b); if (b.getLabel() != null) old[0] |= all.contains(b); else if (to != null && to.getStartPosition() < first.getStartPosition()) { out.add(b); old[0] |= all.contains(b); } return false; } @Override public boolean visit(LambdaExpression e) { return false; } @Override public boolean visit(AnonymousClassDeclaration a) { return false; } });
    if (x.last() != null && first.getParent() instanceof LabeledStatement) { rules.jumps(x.last(), first, x.edits); if (x.edits.size() == 1 && x.last() instanceof BreakStatement) { x.edits.clear(); x.body.remove(x.body.size() - 1); } } return x;
  }
  /** The type that is asked without a name, and a name for it: that of the first variable which gets the value with a cast. What else casts the value uses the name. */
  private String named(Case one, Chain chain, StatementRules.Rule x, List<String> guard) {
    Expression on = Code.bare(chain.on); int kept = kept(on, x.body); List<VariableDeclarationFragment> same = new ArrayList<>();
    for (Statement s : x.body) s.accept(new ASTVisitor() { @Override public boolean visit(VariableDeclarationFragment f) { if (f.getStartPosition() < kept && isSame(f, on, one.asked, x.body) && (same.isEmpty() || same.get(0).getName().getIdentifier().equals(f.getName().getIdentifier()))) same.add(f); return true; } });
    if (!same.isEmpty() && isElse(same, one, x.body)) same.clear(); String name = same.isEmpty() ? StatementNames.free(one.at, StatementNames.pattern(one.asked, one.at)) : same.get(0).getName().getIdentifier(), pattern = t.text(one.type) + " " + name;
    for (VariableDeclarationFragment f : same) if (Code.bare(f.getInitializer()) instanceof CastExpression c && isWide(f, x.body)) pattern = t.text(c.getType()) + " " + name;
    for (VariableDeclarationFragment f : same) {
      if (x.body.get(0) == f.getParent() && ((VariableDeclarationStatement) f.getParent()).fragments().size() == 1) { Statement first = x.body.remove(0); x.head.addAll(t.comments(first.getStartPosition(), x.body.isEmpty() ? Code.end(first) : x.body.get(0).getStartPosition())); if (x.body.isEmpty()) break; continue; }
      Report.Problem gone = new Report.Problem(r, "", 0, 0, ""); t.undeclare(gone, "", f); x.edits.addAll(gone.edits);
    }
    // A call may give something else the next time.
    boolean[] calls = { false }; on.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { calls[0] = true; return false; } }); if (calls[0]) return pattern;
    for (Statement s : x.body) s.accept(casts(on, one.asked, name, kept, x.edits)); for (Expression e : one.guard) { List<Report.Edit> edits = new ArrayList<>(); e.accept(casts(on, one.asked, name, Integer.MAX_VALUE, edits)); guard.add(t.edited(e.getStartPosition(), Code.end(e), edits)); } return pattern;
  }
  /** Up to where a value is the one that the switch asks for. A loop comes back to what stands before in it. */
  private static int kept(Expression on, List<Statement> body) {
    int[] kept = { Integer.MAX_VALUE }; on.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v) for (Statement s : body) for (SimpleName use : Code.uses(s, v)) if (Code.isWritten(use)) { int at = use.getStartPosition(); for (ASTNode up = use; up != s.getParent(); up = up.getParent()) if (Code.isLoop(up)) at = up.getStartPosition(); kept[0] = Math.min(kept[0], at); } return true; } }); return kept[0];
  }
  private static boolean isSame(VariableDeclarationFragment f, Expression on, ITypeBinding type, List<Statement> body) {
    Type own = f.getParent() instanceof VariableDeclarationStatement s ? s.getType() : f.getParent() instanceof VariableDeclarationExpression e && e.getParent() instanceof ForStatement ? e.getType() : null;
    return own != null && f.resolveBinding() != null && (own.isVar() || isLike(f.resolveBinding().getType(), type)) && isCast(f.getInitializer(), on, type) && body.stream().noneMatch(s -> Code.uses(s, f.resolveBinding()).stream().anyMatch(Code::isWritten));
  }
  /** Whether the name of some variables means something else in the same branch. */
  private static boolean isElse(List<VariableDeclarationFragment> same, Case one, List<Statement> body) {
    String name = same.get(0).getName().getIdentifier(); boolean[] found = { false }; for (VariableDeclarationFragment f : same) found[0] |= Common.owner(f) != Common.owner(one.at) && Code.isTaken(one.at, name); ASTVisitor all = new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.getIdentifier().equals(name) && n.resolveBinding() instanceof IVariableBinding v && Code.reference(n) == n && same.stream().noneMatch(f -> StatementText.is(v.getVariableDeclaration(), f.resolveBinding()))) found[0] = true; return true; } };
    for (Statement s : body) s.accept(all); for (Expression e : one.guard) e.accept(all); return found[0];
  }
  private static boolean isCast(Expression e, Expression on, ITypeBinding type) { return Code.bare(e) instanceof CastExpression c && Code.same(Code.bare(c.getExpression()), on) && c.getType().resolveBinding() != null && isLike(c.getType().resolveBinding(), type); }
  /** Whether a raw type is too little for a variable: what its calls give has types in its types, like the entries of a map. */
  private static boolean isWide(VariableDeclarationFragment f, List<Statement> body) {
    for (Statement s : body) for (SimpleName use : Code.uses(s, f.resolveBinding())) if (Code.outmost(use).getParent() instanceof MethodInvocation m && m.getExpression() == Code.outmost(use) && Code.type(m) instanceof ITypeBinding given && given.isParameterizedType() && (Code.outmost(m).getParent() instanceof MethodInvocation next && next.getExpression() == Code.outmost(m) || java.util.Arrays.stream(given.getTypeArguments()).anyMatch(ITypeBinding::isParameterizedType))) return true; return false;
  }
  /** Whether a pattern of one type gives what a cast to another does: a list of anything is as good as a raw one. */
  private static boolean isLike(ITypeBinding cast, ITypeBinding type) { if (cast.isEqualTo(type)) return true; if (!cast.isParameterizedType() || !cast.getErasure().isEqualTo(type.getErasure())) return false; for (ITypeBinding one : cast.getTypeArguments()) if (!one.isWildcardType() || one.getBound() != null) return false; return true; }
  private ASTVisitor casts(Expression on, ITypeBinding type, String name, int until, List<Report.Edit> edits) {
    return new ASTVisitor() { @Override public boolean visit(CastExpression c) { if (c.getStartPosition() > until || !isCast(c, on, type)) return true; ASTNode all = Code.outmost(c); edits.add(new Report.Edit(all.getStartPosition(), Code.end(all), t.beside(all.getStartPosition(), Code.end(all)) + name)); return false; } @Override public boolean visit(LambdaExpression n) { return n.getBody() instanceof Block; } };
  }
  /** A "break" for something around needs a label there, as the switch would take it. */
  private boolean label(Report.Problem p, Statement loop, List<StatementRules.Rule> all, List<BreakStatement> out) {
    for (BreakStatement b : out) if (StatementRules.past(b) != loop) return false; String name; if (loop.getParent() instanceof LabeledStatement l) name = l.getLabel().getIdentifier(); else { name = "label"; for (int i = 1; isLabel(loop, name); i++) name = "label" + i; p.fix(TITLE, loop.getStartPosition(), loop.getStartPosition(), name + ":" + t.end + t.indent(loop)); }
    for (StatementRules.Rule x : all) for (BreakStatement b : out) if (!x.body.isEmpty() && b.getStartPosition() >= x.body.get(0).getStartPosition() && Code.end(b) <= Code.end(x.last())) x.edits.add(new Report.Edit(b.getStartPosition(), Code.end(b), "break " + name + ";")); return true;
  }
  private static boolean isLabel(ASTNode at, String name) { ASTNode body = Code.body(at); boolean[] found = { false }; (body == null ? at : body).accept(new ASTVisitor() { @Override public boolean visit(LabeledStatement l) { found[0] |= l.getLabel().getIdentifier().equals(name); return true; } }); return found[0]; }
}
