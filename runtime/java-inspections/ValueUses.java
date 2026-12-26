import java.util.ArrayList;
import java.util.BitSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections that ask who writes a variable and who reads it afterwards. */
final class ValueUses {
  private final Report r; private final ValueKnown known; private final Map<IVariableBinding, List<SimpleName>> names = new HashMap<>(); private final Map<IVariableBinding, VariableDeclaration> made = new LinkedHashMap<>(); private final Set<IVariableBinding> again = new HashSet<>(), touched = new HashSet<>();
  ValueUses(Report report, ValueKnown known) {
    r = report; this.known = known;
    r.unit.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v && v.resolveBinding() != null && !v.resolveBinding().isField()) made.put(v.resolveBinding(), v); }
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v) names.computeIfAbsent(v.getVariableDeclaration(), key -> new ArrayList<>()).add(n); return false; }
    });
  }
  private List<SimpleName> uses(IVariableBinding v) { return names.getOrDefault(v, List.of()).stream().filter(n -> !n.isDeclaration()).toList(); }

  // ---- one body after the other
  /** given: the parameters of a method or a lambda. */
  void body(ASTNode code, List<VariableDeclaration> given, ITypeBinding owner) {
    if (code == null || !r.on("UnusedAssignment", "ParameterCanBeLocal", "ReassignedVariable", "ReuseOfLocalVariable")) return;
    ValueGraph graph = new ValueGraph(code, given, owner, false, known); if (graph.isFull()) return; again.addAll(graph.written()); if (r.on("ReuseOfLocalVariable")) reused(graph); if (!r.on("UnusedAssignment", "ParameterCanBeLocal")) return;
    java.util.function.Predicate<IVariableBinding> lost = v -> code.getParent() instanceof Initializer i && i.getParent() instanceof AbstractTypeDeclaration t && isReplaced(t.bodyDeclarations(), t.resolveBinding(), v, i); BitSet[] needed = graph.needed(lost); BitSet reached = graph.reached(false); Map<ASTNode, Boolean> idle = new LinkedHashMap<>(); Map<ASTNode, IVariableBinding> what = new HashMap<>();
    for (ValueGraph.Node n : graph.nodes) if (n.kind == ValueGraph.Kind.WRITE && reached.get(n.number) && !(n.what.isField() && Modifier.isVolatile(n.what.getModifiers()))) { idle.merge(n.at, !needed[n.number].get(n.spot) && (!n.what.isField() || !isLastCaught(n) && graph.goesOn(n, null, true) || lost.test(n.what)), Boolean::logicalAnd); what.put(n.at, n.what); }
    for (Expression e : graph.stopped) { Expression to = e instanceof Assignment a ? a.getLeftHandSide() : e instanceof PostfixExpression p ? p.getOperand() : e instanceof PrefixExpression p ? p.getOperand() : null; if (to != null && ValueGraph.own(to) instanceof IVariableBinding v && !Modifier.isVolatile(v.getModifiers())) { idle.put(e, true); what.put(e, v.getVariableDeclaration()); } }
    idle.forEach((at, isIdle) -> { if (isIdle) unused(at, what.get(at), graph.read.contains(what.get(at)), given.contains(at) && code.getParent() instanceof MethodDeclaration); });
  }

  private void unused(ASTNode at, IVariableBinding v, boolean isRead, boolean isParameter) {
    String name = v.getName();
    if (at instanceof SingleVariableDeclaration || at instanceof VariableDeclarationFragment f && f.getInitializer() == null) {
      VariableDeclaration own = (VariableDeclaration) at; ASTNode up = own.getParent();
      if (isParameter) { local(own, v); return; } if (!isRead && uses(v).stream().noneMatch(Code::isWritten)) return;
      if (up instanceof EnhancedForStatement) { if (!r.on("UnusedAssignment.!REPORT_FOR_EACH_PARAMETER")) r.add("UnusedAssignment", own.getName(), "The element that the loop puts into '" + name + "' is never read"); }
      else if (Code.around(own, Pattern.class) != null || up instanceof PatternInstanceofExpression) { if (!r.on("UnusedAssignment.!REPORT_PATTERN_VARIABLE")) r.add("UnusedAssignment", own.getName(), "What the pattern puts into '" + name + "' is never read"); }
    } else if (at instanceof VariableDeclaration own) {
      if (!isRead || own.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() || own.getParent() instanceof VariableDeclarationExpression e && (e.getType().isVar() || e.getParent() instanceof TryStatement)) return; initializer(own, v);
    } else if (at instanceof Assignment a) {
      String title = "Remove redundant assignment"; Report.Problem p = r.add("UnusedAssignment", a.getLeftHandSide(), "Nobody reads the value that '" + r.text(a.getLeftHandSide()) + "' gets here"); String text = r.text(a.getRightHandSide()); ASTNode whole = Code.outmost(a), up = whole.getParent();
      if (up instanceof Statement s && ValueGraph.isAlone(s)) {
        boolean keeps = !isCalm(a.getRightHandSide()); String rest = keeps && Code.bare(a.getRightHandSide()) instanceof Expression in && Common.isStatement(in) ? r.text(in) + ";" : "";
        if (keeps && rest.isEmpty()) return; new ValueFixes(r).gone(p, title, s, rest);
      } else if (up instanceof ForStatement f && (f.updaters().contains(whole) || f.initializers().contains(whole))) {
        List<?> all = f.updaters().contains(whole) ? f.updaters() : f.initializers(); int k = all.indexOf(whole); if (!isCalm(a.getRightHandSide())) return;
        p.fix(title, k > 0 ? Code.end((ASTNode) all.get(k - 1)) : whole.getStartPosition(), k > 0 || all.size() == 1 ? Code.end(whole) : ((ASTNode) all.get(k + 1)).getStartPosition(), "");
      } else if (a.getOperator() == Assignment.Operator.ASSIGN) p.fix(title, a.getParent() instanceof ParenthesizedExpression ? whole : a, needsParentheses(whole, a.getRightHandSide()) ? "(" + text + ")" : text);
      else { String sign = a.getOperator().toString(); sign = sign.substring(0, sign.length() - 1); p.fix(title, a, r.text(a.getLeftHandSide()) + " " + sign + " " + (Code.bare(a.getRightHandSide()) == a.getRightHandSide() && a.getRightHandSide() instanceof InfixExpression ? "(" + text + ")" : text)); }
    } else if (at instanceof PostfixExpression) { if (!r.on("UnusedAssignment.!REPORT_POSTFIX_EXPRESSIONS")) r.add("UnusedAssignment", at, "Nobody reads '" + name + "' after this change of its value"); }
    else if (at instanceof PrefixExpression && r.on("UnusedAssignment.REPORT_PREFIX_EXPRESSIONS")) r.add("UnusedAssignment", at, "Nobody reads '" + name + "' after this change of its value");
  }
  private static boolean needsParentheses(ASTNode whole, Expression value) { return (Code.bare(value) instanceof ConditionalExpression || Code.bare(value) instanceof InfixExpression || Code.bare(value) instanceof LambdaExpression) && Code.bare(value) == value && (whole.getParent() instanceof InfixExpression || whole.getParent() instanceof PrefixExpression || whole.getParent() instanceof CastExpression || whole.getParent() instanceof MethodInvocation m && m.getExpression() == whole); }
  /** The same with a method of this file that does nothing else than giving a value. */
  private boolean isCalm(Expression value) { return isIdle(value) || Code.bare(value) instanceof MethodInvocation c && c.resolveMethodBinding() != null && c.resolveMethodBinding().getDeclaringClass().isFromSource() && known.isCalm(c.resolveMethodBinding()) && (c.getExpression() == null || isIdle(c.getExpression())) && c.arguments().stream().allMatch(o -> isCalm((Expression) o)); }
  /** A value nobody misses when it isn't computed. */
  static boolean isIdle(Expression value) {
    Expression e = Code.bare(value); if (e == null || Code.isEffectFree(e) || e instanceof LambdaExpression || e instanceof MethodReference) return true; List<Object> parts = new ArrayList<>();
    if (e instanceof ArrayCreation a) { parts.addAll(a.dimensions()); if (a.getInitializer() != null) parts.add(a.getInitializer()); } else if (e instanceof ArrayInitializer a) parts.addAll(a.expressions()); else if (e instanceof CastExpression c) parts.add(c.getExpression()); else if (e instanceof InfixExpression i) parts.addAll(Common.parts(i));
    else if (e instanceof ConditionalExpression c) parts.addAll(List.of(c.getExpression(), c.getThenExpression(), c.getElseExpression()));
    else if (e instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null && Code.name(c.resolveTypeBinding()).matches("java\\.(lang\\.(Object|String|StringBuilder|StringBuffer)|util\\.(concurrent\\.)?\\w*(List|Map|Set|Deque|Queue))")) parts.addAll(c.arguments());
    else if (e instanceof MethodInvocation m && m.resolveMethodBinding() != null && Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.lang.String", "java.lang.Integer", "java.lang.Math", "java.util.List", "java.util.Set", "java.util.Map", "java.util.Collections", "java.util.Optional") && (m.getExpression() == null || Code.isString(m.getExpression()) || Modifier.isStatic(m.resolveMethodBinding().getModifiers()))) { parts.addAll(m.arguments()); if (m.getExpression() != null && Code.isString(m.getExpression())) parts.add(m.getExpression()); }
    else return false;
    return parts.stream().allMatch(part -> isIdle((Expression) part));
  }

  private void initializer(VariableDeclaration own, IVariableBinding v) {
    if (r.on("UnusedAssignment.!REPORT_REDUNDANT_INITIALIZER")) return; Expression value = own.getInitializer(); String title = "Remove redundant initializer"; Report.Problem p = r.add("UnusedAssignment", value, "The first value of '" + v.getName() + "' is never read");
    int from = Code.end(own.getName()), to = value.getStartPosition(); if (!own.extraDimensions().isEmpty()) from = Code.end((ASTNode) own.extraDimensions().get(own.extraDimensions().size() - 1)); boolean keeps = !isCalm(value);
    if (keeps && (!(Code.bare(value) instanceof Expression in) || !Common.isStatement(in) || !(own.getParent() instanceof VariableDeclarationStatement))) return;
    // A comment between the sign and the value stays.
    String between = r.text(from, to).replaceFirst("\\s*=\\s*", ""); p.fix(title, from, Code.end(value), between.isBlank() ? "" : " " + between.strip()); if (keeps) p.fix(title, own.getParent().getStartPosition(), own.getParent().getStartPosition(), r.text(Code.bare(value)) + ";" + r.line(own.getParent().getStartPosition()));
  }

  // ---- fields
  /** The first value of a field that every constructor, or an initializer behind it, replaces before anyone can read it. */
  void fields(ASTNode type, List<?> members, ITypeBinding owner) {
    if (!r.on("UnusedAssignment") || type instanceof TypeDeclaration t && t.isInterface()) return;
    for (Object item : members) if (item instanceof FieldDeclaration f && !Modifier.isFinal(f.getModifiers())) for (Object one : f.fragments()) {
      VariableDeclarationFragment own = (VariableDeclarationFragment) one; IVariableBinding v = own.resolveBinding(); if (own.getInitializer() != null && v != null && uses(v).stream().anyMatch(Code::isSet) && isReplaced(members, owner, v, own)) initializer(own, v);
    }
  }
  /** Whether every way to a finished object or class leads through another value for the field, behind a place among its members. */
  private boolean isReplaced(List<?> members, ITypeBinding owner, IVariableBinding v, ASTNode from) {
    boolean isStatic = Modifier.isStatic(v.getModifiers()), made = false, all = true;
    for (Object item : members) {
      if (item instanceof Initializer i && Modifier.isStatic(i.getModifiers()) == isStatic && i.getStartPosition() > from.getStartPosition() && graph(i.getBody(), owner).isReplaced(v)) return true;
      if (item instanceof FieldDeclaration f && f.getStartPosition() > from.getStartPosition()) for (Object one : f.fragments()) if (((VariableDeclarationFragment) one).getInitializer() != null && v.isEqualTo(((VariableDeclarationFragment) one).resolveBinding()) && one != from) return true;
      if (!isStatic && item instanceof MethodDeclaration m && m.isConstructor() && m.getBody() != null && !(Code.list(m.getBody()).stream().findFirst().orElse(null) instanceof ConstructorInvocation)) { made = true; all &= graph(m.getBody(), owner).isReplaced(v); }
    }
    return made && all;
  }
  private final Map<ASTNode, ValueGraph> graphs = new HashMap<>();
  private ValueGraph graph(Block body, ITypeBinding owner) { return graphs.computeIfAbsent(body, b -> new ValueGraph(b, List.of(), owner, true, known)); }

  // ---- a parameter whose value nobody reads
  private void local(VariableDeclaration own, IVariableBinding v) {
    MethodDeclaration m = (MethodDeclaration) own.getParent(); IMethodBinding method = m.resolveBinding(); List<SimpleName> uses = uses(v); if (method == null || uses.stream().noneMatch(Code::isSet) || Modifier.isFinal(v.getModifiers()) || Code.overridden(method) != null || isOverridden(method) || !r.on("ParameterCanBeLocal")) return;
    Report.Problem p = r.add("ParameterCanBeLocal", own.getName(), "The value passed for '" + v.getName() + "' is never read, so it can be a local variable"); String title = "Convert parameter to local variable";
    // Other files may call the method, unless it is private.
    if (!Modifier.isPrivate(method.getModifiers()) && !method.getDeclaringClass().isAnonymous() && !method.getDeclaringClass().isLocal() || v.getType().isArray() && ((SingleVariableDeclaration) own).isVarargs()) return; List<List<?>> calls = new ArrayList<>(); boolean[] other = { false };
    r.unit.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) {
        if (n instanceof MethodReference ref && ref.resolveMethodBinding() != null && ref.resolveMethodBinding().getMethodDeclaration().isEqualTo(method)) other[0] = true; if (n instanceof MethodRef ref && ref.resolveBinding() != null && ref.resolveBinding().isEqualTo(method)) other[0] = true;
        IMethodBinding called = n instanceof MethodDeclaration ? null : Code.method(n); if (called == null || !called.isEqualTo(method)) return;
        calls.add(n instanceof MethodInvocation c ? c.arguments() : n instanceof ClassInstanceCreation c ? c.arguments() : n instanceof ConstructorInvocation c ? c.arguments() : n instanceof SuperConstructorInvocation c ? c.arguments() : n instanceof SuperMethodInvocation c ? c.arguments() : List.of());
      }
    });
    int at = m.parameters().indexOf(own); if (other[0] || calls.stream().anyMatch(list -> list.size() <= at || !isIdle((Expression) list.get(at)))) return; without(p, title, m.parameters(), at); for (List<?> list : calls) without(p, title, list, at);
    if (m.getJavadoc() != null) for (Object tag : m.getJavadoc().tags()) if (tag instanceof TagElement t && "@param".equals(t.getTagName()) && !t.fragments().isEmpty() && t.fragments().get(0) instanceof SimpleName n && n.getIdentifier().equals(v.getName())) { int from = t.getStartPosition(), to = Code.end(t); while (from > 0 && r.text.charAt(from - 1) != '\n') from--; while (to < r.text.length() && r.text.charAt(to) != '\n') to++; p.fix(title, from, Math.min(r.text.length(), to + 1), ""); }
    place(p, title, r.text(((SingleVariableDeclaration) own).getType()) + " " + v.getName(), null, common(uses, v, null, true), uses, null);
  }
  private void without(Report.Problem p, String title, List<?> all, int at) { ASTNode n = (ASTNode) all.get(at); if (at + 1 < all.size()) p.fix(title, n.getStartPosition(), ((ASTNode) all.get(at + 1)).getStartPosition(), ""); else p.fix(title, at > 0 ? Code.end((ASTNode) all.get(at - 1)) : n.getStartPosition(), Code.end(n), ""); }
  /** Only the classes of the same file are asked. */
  private boolean isOverridden(IMethodBinding m) {
    if (m.isConstructor() || Modifier.isStatic(m.getModifiers()) || Modifier.isPrivate(m.getModifiers()) || Modifier.isFinal(m.getModifiers())) return false; boolean[] found = { false };
    r.unit.accept(new ASTVisitor() { @Override public boolean visit(MethodDeclaration n) { if (n.resolveBinding() != null && !n.resolveBinding().isEqualTo(m) && n.resolveBinding().overrides(m)) found[0] = true; return true; } }); return found[0];
  }

  // ---- all variables of the file
  void variables() {
    if (r.on("ReassignedVariable")) made.forEach((v, own) -> {
      boolean isLocal = own instanceof VariableDeclarationFragment && !(own.getParent() instanceof LambdaExpression) && Code.around(own, Pattern.class) == null && !(own.getParent() instanceof PatternInstanceofExpression); if (!again.contains(v) || Modifier.isFinal(v.getModifiers())) return;
      for (SimpleName n : names.getOrDefault(v, List.of())) r.add("ReassignedVariable", n, "The " + (isLocal ? "local variable" : "parameter") + " '" + v.getName() + "' gets more than one value");
    });
    if (r.on("TooBroadScope")) made.forEach((v, own) -> { if (own instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s) scope(s, f, v); });
  }

  // ---- a declaration that can stand closer to the uses

  /** The nearest block or "for" around a node. The body of a switch counts as a block, what it asks about doesn't belong to it. */
  private static ASTNode holder(ASTNode n, boolean loops) { ASTNode from = n; for (ASTNode up = n.getParent(); up != null; from = up, up = up.getParent()) { if (up instanceof Block || loops && up instanceof ForStatement || up instanceof SwitchStatement s && s.getExpression() != from || up instanceof SwitchExpression x && x.getExpression() != from) return up; } return null; }
  /** The innermost block with all uses. own: where the variable is declared now, isOpen: without a value. */
  private static ASTNode common(List<SimpleName> uses, IVariableBinding v, ASTNode own, boolean isOpen) {
    ASTNode found = null; for (SimpleName n : uses) { ASTNode at = holder(n, true); if (at == null) return null; if (found == null) found = at; while (found != null && !Common.isIn(at, found)) found = holder(found, true); }
    if (found instanceof ForStatement f && !f.initializers().isEmpty() && !(isOpen && f.initializers().size() == 1 && f.initializers().get(0) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && v.isEqualTo(Code.variable(a.getLeftHandSide())))) found = holder(found, false);
    if ((found instanceof SwitchStatement || found instanceof SwitchExpression) && found != own && uses.size() > 1) found = holder(found, false); return found;
  }
  /** Out of the loops, lambdas and classes that stand between a declaration and the block: there it would run again and again, or later. The head of a "for" may have a free place. */
  private static ASTNode outOfLoops(ASTNode in, ASTNode most) { ASTNode found = in; for (ASTNode n = in instanceof ForStatement ? in.getParent() : in; n != null && n != most; n = n.getParent()) if (Code.isLoop(n) || n instanceof LambdaExpression || n instanceof AnonymousClassDeclaration || n instanceof AbstractTypeDeclaration) found = n instanceof ForStatement f && f.initializers().isEmpty() ? f : holder(n, false); return found; }
  private static Statement child(ASTNode in, ASTNode n) { for (; n != null; n = n.getParent()) if (n.getParent() == in) return n instanceof Statement s ? s : null; return null; }
  private boolean isMoveable(Expression e) {
    e = Code.bare(e); if (e == null || e instanceof NullLiteral || e instanceof TypeLiteral || e.resolveConstantExpressionValue() != null) return true;
    if (e instanceof ArrayInitializer a) return a.expressions().stream().allMatch(item -> isMoveable((Expression) item)); if (e instanceof ArrayCreation a) return a.dimensions().stream().allMatch(item -> isMoveable((Expression) item)) && (a.getInitializer() == null || isMoveable(a.getInitializer()));
    if (e instanceof ClassInstanceCreation c) return c.getAnonymousClassDeclaration() == null && c.getExpression() == null && (r.on("TooBroadScope.m_allowConstructorAsInitializer") || Code.is(c.resolveTypeBinding(), "java.lang.String", "java.lang.StringBuilder", "java.lang.StringBuffer") || Code.isA(c.resolveTypeBinding(), "java.util.Collection") || Code.isA(c.resolveTypeBinding(), "java.util.Map")) && c.arguments().stream().allMatch(item -> isMoveable((Expression) item));
    if (e instanceof InfixExpression i) return Common.parts(i).stream().allMatch(this::isMoveable);
    if (e instanceof Name || e instanceof FieldAccess) { IVariableBinding v = Code.variable(e); return v != null && isFixed(v.getType()) && (v.getConstantValue() != null || !v.isField() ? !again.contains(v) : Modifier.isFinal(v.getModifiers()) && (e instanceof SimpleName || Modifier.isStatic(v.getModifiers()) || e instanceof QualifiedName q && Code.variable(q.getQualifier()) instanceof IVariableBinding of && of.isField() && v.getDeclaringClass() != null && Modifier.isFinal(of.getModifiers()) || e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression)); }
    if (e instanceof MethodInvocation m && m.resolveMethodBinding() != null) return (m.getExpression() == null || Modifier.isStatic(m.resolveMethodBinding().getModifiers()) || isMoveable(m.getExpression())) && isPure(m.resolveMethodBinding()) && m.arguments().stream().allMatch(item -> isMoveable((Expression) item));
    return false;
  }
  private static boolean isFixed(ITypeBinding t) { return t != null && (t.isPrimitive() || t.isEnum() || Code.isBox(t) || Code.is(t, "java.lang.String", "java.lang.Class", "java.math.BigDecimal", "java.math.BigInteger", "java.net.URI", "java.util.UUID", "java.util.Locale")); }
  /** Methods of the JDK that only give a value back, one that cannot change later. */
  private static boolean isPure(IMethodBinding m) {
    String in = Code.name(m.getDeclaringClass()); if (Code.BOXES.contains(in) || in.matches("java\\.(lang\\.(String|Math|StrictMath)|math\\.Big(Decimal|Integer)|net\\.URI|text\\.Normalizer|util\\.(UUID|Locale|EnumSet|Objects))")) return !m.getReturnType().isArray() && !Code.is(m.getReturnType(), "void");
    return in.equals("java.util.Collections") && m.getName().startsWith("empty") || in.equals("java.util.Arrays") && m.getName().equals("asList") || in.matches("java\\.util\\.(List|Set|Map)") && Modifier.isStatic(m.getModifiers());
  }

  private void scope(VariableDeclarationStatement s, VariableDeclarationFragment f, IVariableBinding v) {
    List<SimpleName> uses = uses(v); if (uses.isEmpty()) return; ASTNode scope = holder(f, false), common = common(uses, v, scope, f.getInitializer() == null); if (scope == null || common == null) return;
    boolean isMoveable = isMoveable(f.getInitializer()), closer = false; if (f.getInitializer() != null) common = outOfLoops(common, scope); if (common == null || common != scope && Common.isIn(scope, common)) return; Statement first = common instanceof ForStatement ? null : child(common, uses.get(0));
    if (common == scope && r.on("TooBroadScope.m_onlyLookAtBlocks")) return; if (common != scope) { if (!Common.isIn(common, scope)) return; closer = true; }
    else {
      if (common instanceof ForStatement || first == null) return; List<?> all = common instanceof Block b ? b.statements() : common instanceof SwitchStatement w ? w.statements() : ((SwitchExpression) common).statements(); int from = all.indexOf(s), to = all.indexOf(first); if (from < 0 || to < 0) return;
      if (to == from + 1) { if (!isSetBy(first, v)) return; closer = true; } else { closer = isSetBy(first, v); for (int i = from + 1; i < to; i++) closer |= !(all.get(i) instanceof VariableDeclarationStatement); }
    }
    Report.Problem p = r.add("TooBroadScope", f.getName(), "'" + v.getName() + "' can be declared closer to the code that uses it"); if (!isMoveable || !closer) p.offered();
    String title = "Move declaration of '" + v.getName() + "' closer to usages" + (isMoveable ? "" : " (may change semantics)");
    String head = (s.modifiers().isEmpty() ? "" : r.text(((ASTNode) s.modifiers().get(0)).getStartPosition(), s.getType().getStartPosition())) + r.text(s.getType()) + " ";
    if (s.fragments().size() > 1) without(p, title, s.fragments(), s.fragments().indexOf(f)); else new ValueFixes(r).gone(p, title, s, code().tail(s)); if (p.title != null) place(p, title, head + (hasNotes(s) ? plain(f) : r.text(f.getStartPosition(), Code.end(f))), isMoveable ? f : null, common, uses, s);
  }
  private FlowCode code() { return new FlowCode(r); }
  /** Whether comments stand in a declaration of one variable or behind it: they go along, each on a line of its own. */
  private boolean hasNotes(VariableDeclarationStatement s) { return s != null && s.fragments().size() == 1 && !notes(s, s.getStartPosition()).isEmpty(); }
  private String notes(VariableDeclarationStatement s, int at) { VariableDeclarationFragment f = (VariableDeclarationFragment) s.fragments().get(0); int value = f.getInitializer() == null ? Code.end(f) : f.getInitializer().getStartPosition(); return code().ahead(at, s.getStartPosition(), code().tail(s), s.getStartPosition(), Code.end(s.getType()), value, Code.end(f)); }
  private String plain(VariableDeclarationFragment f) { StringBuilder out = new StringBuilder(r.text(f.getName())); for (Object o : f.extraDimensions()) out.append(r.text((ASTNode) o)); return f.getInitializer() == null ? out.toString() : out + " = " + r.text(f.getInitializer()); }
  /** x = …; as a statement of its own, where the new value doesn't need the old one. */
  private boolean isSetBy(Statement s, IVariableBinding v) { return ValueGraph.alone(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof SimpleName n && v.isEqualTo(n.resolveBinding()) && Code.uses(a.getRightHandSide(), v).isEmpty(); }
  /** Writes a declaration into a block, in front of the first use or as part of it. */
  private void place(Report.Problem p, String title, String declaration, VariableDeclarationFragment f, ASTNode in, List<SimpleName> uses, VariableDeclarationStatement old) {
    SimpleName use = uses.get(0); IVariableBinding v = ((IVariableBinding) use.resolveBinding()).getVariableDeclaration(); boolean joins = f != null || !declaration.contains("="); boolean hasNotes = hasNotes(old); String head = f == null ? declaration : declaration.substring(0, declaration.length() - (hasNotes ? plain(f) : r.text(f)).length()) + r.text(f.getStartPosition(), f.getInitializer() == null ? Code.end(f) : f.extraDimensions().isEmpty() ? Code.end(f.getName()) : Code.end((ASTNode) f.extraDimensions().get(f.extraDimensions().size() - 1)));
    if (in instanceof ForStatement loop) { if (hasNotes) p.fix(title, loop.getStartPosition(), loop.getStartPosition(), notes(old, loop.getStartPosition())); if (loop.initializers().isEmpty()) { int at = r.text.indexOf('(', loop.getStartPosition()) + 1; p.fix(title, at, at, declaration); } else p.fix(title, ((Assignment) loop.initializers().get(0)).getLeftHandSide(), head); return; }
    Statement first = child(in, use); if (first == null) { p.title = null; p.edits.clear(); return; } int at = first.getStartPosition(); String notes = hasNotes ? notes(old, at) : "";
    if (joins && isSetBy(first, v)) {
      Assignment a = (Assignment) ValueGraph.alone(first); Expression value = a.getRightHandSide(); int end = code().tail(first); String own = code().ahead(at, at, end, value.getStartPosition(), Code.end(value));
      if (own.isEmpty() && notes.isEmpty()) p.fix(title, a.getLeftHandSide(), head); else p.fix(title, at, end, own + notes + head + " = " + r.text(value) + ";"); return;
    }
    p.fix(title, at, at, notes + declaration + ";" + r.line(at));
  }

  /** What a "catch" writes last into a field counts as an answer to the failure. */
  private static boolean isLastCaught(ValueGraph.Node n) {
    ASTNode up = n.at; while (up != null && !(up instanceof CatchClause) && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression)) up = up.getParent();
    return up instanceof CatchClause c && Code.uses(c.getBody(), n.what).stream().noneMatch(use -> use.getStartPosition() > Code.end(n.at));
  }

  // ---- a variable that begins a second life
  private void reused(ValueGraph graph) {
    Map<Assignment, Boolean> all = new LinkedHashMap<>(); for (ValueGraph.Node n : graph.nodes) if (n.kind == ValueGraph.Kind.WRITE && !n.what.isField() && n.at instanceof Assignment a && a.getParent() instanceof Statement s) all.merge(a, !graph.goesOn(n, s.getParent(), false), Boolean::logicalAnd); all.forEach((a, isAlone) -> { if (isAlone) reused(a); });
  }
  /** Whether code behind the block of a statement names the variable too, for a reader who sees a break or a continue as no end of the way. */
  private static boolean isNeeded(Statement s, ASTNode block, IVariableBinding v) {
    for (ASTNode n = s; n != block; n = n.getParent()) {
      List<?> all = n.getParent() instanceof Block b ? b.statements() : n.getParent() instanceof SwitchStatement w ? w.statements() : List.of(); if (n.getParent() instanceof SwitchStatement w && Common.isRule(w.statements(), (Statement) n)) all = List.of();
      for (int i = all.indexOf(n) + 1; i > 0 && i < all.size(); i++) { if (n != s && !Code.uses((ASTNode) all.get(i), v).isEmpty()) return true; if (!completes((Statement) all.get(i))) return false; }
    }
    return false;
  }
  private static boolean completes(Statement s) {
    return switch (s) {
      case ReturnStatement x -> false; case ThrowStatement x -> false; case Block b -> b.statements().stream().allMatch(o -> completes((Statement) o)); case LabeledStatement l -> completes(l.getBody()); case SynchronizedStatement x -> completes(x.getBody());
      case IfStatement i -> i.getElseStatement() == null || completes(i.getThenStatement()) || completes(i.getElseStatement()); case TryStatement t -> (t.getFinally() == null || completes(t.getFinally())) && (completes(t.getBody()) || t.catchClauses().stream().anyMatch(o -> completes(((CatchClause) o).getBody()))); default -> true;
    };
  }
  private void reused(Assignment a) {
    if (a.getOperator() != Assignment.Operator.ASSIGN || !(a.getParent() instanceof Statement s) || !ValueGraph.isAlone(s) || !(Code.bare(a.getLeftHandSide()) instanceof SimpleName n) || !(n.resolveBinding() instanceof IVariableBinding v) || !(made.get(v) instanceof VariableDeclarationFragment f) || f.getInitializer() == null || !(f.getParent() instanceof VariableDeclarationStatement d) || !Code.uses(a.getRightHandSide(), v).isEmpty()) return;
    ASTNode block = holder(f, false), own = s.getParent(); if (block == null) return;
    for (ASTNode up = s.getParent(); up != null && up != block; up = up.getParent()) if (Code.isLoop(up) || up instanceof TryStatement || up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration || up instanceof AbstractTypeDeclaration) return;
    List<SimpleName> uses = uses(v); if (uses.stream().anyMatch(use -> Code.body(use) != Code.body(f)) || child(block, s) == null || isNeeded(s, block, v)) return;
    Report.Problem p = r.add("ReuseOfLocalVariable", n, "'" + v.getName() + "' gets a value for another purpose. A variable of its own would say so"); String title = "Split local variable", name = name(a.getRightHandSide(), v, s); String type = d.getType().isVar() ? Types.name(v.getType()) : r.text(d.getType()); if (name == null || !f.extraDimensions().isEmpty()) return;
    boolean bare = !(s.getParent() instanceof Block) && !(s.getParent() instanceof SwitchStatement w && !Common.isRule(w.statements(), s)); if (bare && s.getParent() instanceof LabeledStatement) return;
    int at = s.getStartPosition(), end = code().tail(s); Expression value = a.getRightHandSide(); String notes = bare ? "" : code().ahead(at, at, end, value.getStartPosition(), Code.end(value));
    if (notes.isEmpty()) p.fix(title, a.getLeftHandSide(), (bare ? "{ " : "") + type + " " + name); else p.fix(title, at, end, notes + type + " " + name + " = " + r.text(value) + ";"); if (bare) { p.fix(title, Code.end(s), Code.end(s), " }"); return; } for (SimpleName use : uses) if (use.getStartPosition() > Code.end(a.getLeftHandSide()) && Common.isIn(use, own)) p.fix(title, use, name);
  }
  /** A name for a value: the word it is, the method that gives it, the last word of the old name, or the type. When all are taken, one of them gets a number. */
  private String name(Expression value, IVariableBinding old, ASTNode place) {
    Expression e = Code.bare(value); ITypeBinding type = Code.type(e) == null || Code.type(e).isNullType() ? old.getType() : Code.type(e); List<String> all = new ArrayList<>(); List<?> given = e instanceof MethodInvocation m ? m.arguments() : e instanceof ClassInstanceCreation c ? c.arguments() : List.of();
    if (Code.string(given.size() == 1 ? (Expression) given.get(0) : e) instanceof String word && word.matches("[A-Za-z]\\w*")) all.add(word); if (e instanceof CharacterLiteral c && LanguageTexts.value(c).matches("\\p{L}")) all.add(LanguageTexts.value(c));
    if (e instanceof MethodInvocation m) { String own = m.getName().getIdentifier(), rest = own.replaceFirst("^(get|is|find|create|to)(?=[A-Z])", ""); if (!rest.equals(own) || own.matches("[a-z]+") && !own.matches("get|is|find|create|to|of")) all.add(rest); }
    if (e instanceof QualifiedName q && Code.type(q.getQualifier()) != null && Code.type(q.getQualifier()).isArray() || e instanceof FieldAccess f && Code.type(f.getExpression()) != null && Code.type(f.getExpression()).isArray()) all.add("length"); String base = all.isEmpty() ? e instanceof SimpleName n ? n.getIdentifier() : old.getName() : small(all.get(0));
    java.util.regex.Matcher last = java.util.regex.Pattern.compile("[a-z]\\w*?([A-Z][a-z]+)").matcher(old.getName()); boolean isLong = last.matches(); if (isLong) all.add(last.group(1));
    if (e instanceof NullLiteral) all.add("o"); if (Code.is(type, "java.lang.String")) all.addAll(List.of("s", "string")); else if (Code.isPrimitive(type, "int")) all.addAll(List.of("i", "j", "k")); else if (type.isPrimitive()) all.add(type.getName().equals("double") || type.getName().equals("float") ? "v" : type.getName().substring(0, 1));
    else if (type.isArray()) all.add(many(type.getElementType().getName())); else if (type.isParameterizedType()) { String names = ""; for (ITypeBinding t : type.getTypeArguments()) names += t.getErasure().getName(); if (type.getTypeArguments().length == 1 && Code.isA(type, "java.util.Collection")) all.add(many(names)); all.add(names + type.getErasure().getName()); } else { if (Code.is(type, "java.lang.Object")) all.add("o"); all.add(type.getErasure().getName()); }
    for (String one : all) if (!isTaken(place, small(one))) return small(one); int i = 1; while (isTaken(place, base + i)) i++; return base + i;
  }
  /** Also by a variable of another block of the method. */
  private static boolean isTaken(ASTNode place, String name) {
    ITypeBinding in = Code.around(place, AbstractTypeDeclaration.class) instanceof AbstractTypeDeclaration t ? t.resolveBinding() : null; boolean[] found = { Code.isTaken(place, name) || in != null && java.util.Arrays.stream(in.getDeclaredFields()).anyMatch(f -> f.getName().equals(name)) }; Code.body(place).accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof VariableDeclaration v && v.getName().getIdentifier().equals(name); } }); return found[0];
  }
  private static String many(String one) { return one.endsWith("s") || one.endsWith("x") || one.endsWith("ch") ? one + "es" : one.matches(".*[^aeiou]y") ? one.substring(0, one.length() - 1) + "ies" : one + "s"; }
  /** "JCTree" becomes "jcTree", and a word of the language gets no use as a name. */
  private static String small(String name) { int i = 0; while (i < name.length() && Character.isUpperCase(name.charAt(i)) && (i == 0 || i + 1 == name.length() || Character.isUpperCase(name.charAt(i + 1)))) i++; name = name.substring(0, i).toLowerCase() + name.substring(i); return javax.lang.model.SourceVersion.isKeyword(name) ? name.substring(0, 1) : name; }
}
