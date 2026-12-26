import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** The same long expression more than once in a method. */
final class RedundancyTwice {
  private final Report r; private final RedundancyCode code; private static final String ID = "DuplicateExpressions"; private final Map<Expression, Integer> costs = new IdentityHashMap<>(); private final Map<ITypeBinding, Boolean> fixed = new HashMap<>(); private final Map<IVariableBinding, Boolean> kept = new HashMap<>();
  private static final int CHANGING = -1, LONG = 100;
  RedundancyTwice(RedundancyCode code) { this.code = code; r = code.r; }

  void look(ASTNode body) {
    if (body == null || !r.on(ID)) return; int least = r.number(ID + ".complexityThreshold", 70); Map<String, List<Expression>> all = new LinkedHashMap<>();
    body.accept(new ASTVisitor() {
      @Override public boolean visit(LambdaExpression n) { return n == body.getParent(); }
      @Override public boolean preVisit2(ASTNode n) {
        if (n instanceof AbstractTypeDeclaration || n instanceof AnonymousClassDeclaration || n instanceof Annotation || n instanceof Type) return false;
        if (n instanceof Expression e && !(e instanceof ParenthesizedExpression || e instanceof LambdaExpression) && !RedundancyCode.isPart(e) && cost(e) >= least) { StringBuilder key = new StringBuilder(); write(e, key, false); all.computeIfAbsent(key.toString(), k -> new ArrayList<>()).add(e); } return true;
      }
    });
    for (List<Expression> same : all.values()) if (same.size() > 1 && isSteady(body, same)) report(body, same);
  }
  private boolean isSteady(ASTNode body, List<Expression> same) {
    Set<IVariableBinding> names = new LinkedHashSet<>(); same.get(0).accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && !v.isField()) names.add(v.getVariableDeclaration()); return true; } });
    if (names.isEmpty()) return true; ASTNode first = same.get(0); while (!(first.getParent() instanceof Block) || !holdsAll(first.getParent(), same)) { if (first == body) break; first = first.getParent(); }
    int from = first.getStartPosition(); for (IVariableBinding v : names) for (SimpleName use : Code.uses(body, v)) if (Code.isWritten(use)) { ASTNode set = Code.outmost(use).getParent(); for (Expression one : same) if (isBetween(from, set, one)) return false; } return true;
  }
  private static boolean holdsAll(ASTNode n, List<Expression> same) { return same.stream().allMatch(one -> Common.isIn(one, n)); }
  /** Whether a change comes after the place where a variable for all of them would stand, and before one of them. */
  private static boolean isBetween(int from, ASTNode set, Expression one) {
    boolean before = set.getStartPosition() >= from && Code.end(set) <= one.getStartPosition(); if (before && RedundancyCasts.goesOn(set, one)) return true;
    for (ASTNode loop = Code.loop(one); loop != null; loop = Code.loop(loop)) if (Common.isIn(set, loop) && (loop.getStartPosition() >= from || before && comesBack(set, loop))) return true; return false;
  }
  /** Whether the next round of a loop can follow a statement in it. */
  private static boolean comesBack(ASTNode set, ASTNode loop) { for (ASTNode at = set; at != loop; at = at.getParent()) if (at instanceof Statement s) { List<Statement> all = Code.siblings(s); for (Statement next : all.subList(all.indexOf(s) + 1, all.size())) if (RedundancyCasts.isEnd(next) || next instanceof BreakStatement b && b.getLabel() == null && RedundancyCasts.left(b) == loop) return false; } return true; }
  private void report(ASTNode body, List<Expression> same) {
    Map<Expression, IVariableBinding> held = new LinkedHashMap<>(); for (Expression e : same) if (Code.outmost(e).getParent() instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement && f.getInitializer() == Code.outmost(e) && f.resolveBinding() != null) held.put(e, f.resolveBinding());
    for (Expression e : same) {
      String text = r.text(e); Report.Problem problem = r.add(ID, e, "The method works this out " + same.size() + " times: '" + text + "'");
      for (Map.Entry<Expression, IVariableBinding> one : held.entrySet()) if (one.getKey() != e && sees(one.getValue(), one.getKey(), e)) { if (problem.title != null) problem = problem.other(); code.swap(problem, "Reuse variable '" + one.getValue().getName() + "' for '" + text + "'", e, one.getValue().getName()); }
      if (held.get(e) == null) continue; if (problem.title != null) problem = problem.other(); for (Expression one : same) if (one != e && sees(held.get(e), e, one)) code.swap(problem, "Replace with '" + held.get(e).getName() + "' other occurrences of '" + text + "'", one, held.get(e).getName());
    }
  }
  /** Whether an expression reads an array: its values may change before they are read again. */
  private static boolean isOpen(Expression e) { boolean[] open = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(ArrayAccess n) { open[0] = true; return false; } }); return open[0]; }
  /** Whether a variable can stand for a later expression: it is known there, never changes and has the same type. */
  private static boolean sees(IVariableBinding v, Expression from, Expression to) {
    if (!v.isEffectivelyFinal() && !Modifier.isFinal(v.getModifiers()) || !v.getType().isEqualTo(Code.type(to)) || to.getStartPosition() < Code.end(from) || isOpen(to)) return false; Statement own = Code.around(from, VariableDeclarationStatement.class); List<Statement> beside = Code.siblings(own);
    ASTNode at = to; while (at != null && at.getParent() != own.getParent() && at != own) at = at.getParent(); return at == own || at != null && beside.subList(beside.indexOf(own), beside.indexOf(at)).stream().noneMatch(SwitchCase.class::isInstance);
  }

  /** How an expression is built, whatever its names and numbers are. */
  private static String shape(ASTNode n) { StringBuilder out = new StringBuilder(); n.accept(new ASTVisitor() { @Override public void preVisit(ASTNode part) { if (!(part instanceof ParenthesizedExpression)) out.append(part.getNodeType()).append(' '); } }); return out.toString(); }
  /** The text of an expression without its parentheses and comments; a variable is named by what it is. */
  private static void write(ASTNode n, StringBuilder out, boolean exact) {
    for (; n instanceof ParenthesizedExpression p; n = p.getExpression()) if (exact) out.append("()"); if (n instanceof SimpleName s) { IBinding b = s.resolveBinding(); out.append(b instanceof IVariableBinding v && !v.isField() ? v.getVariableDeclaration().getKey() + "#" + v.getVariableId() : s.getIdentifier()).append(' '); return; }
    // 7 and 0x7 are the same number, and the parameters of a function have no value outside it.
    if (n instanceof Expression e && (e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof CharacterLiteral) && e.resolveConstantExpressionValue() instanceof Object value) { out.append(value.getClass().getSimpleName()).append('"').append(value).append('"'); return; }
    if (n instanceof LambdaExpression l) { out.append('(').append(l.parameters().size()).append("->"); write(RedundancyFunctions.only(l) instanceof Expression e ? e : l.getBody(), out, exact); out.append(')'); return; }
    if (n instanceof PrefixExpression p) { out.append('(').append(p.getOperator()).append(' '); write(Code.bare(p.getOperand()), out, exact); out.append(')'); return; }
    // In "a * b + c * d", where both sides are built alike, the original doesn't see through the parentheses of the second.
    if (n instanceof InfixExpression i) { List<Expression> parts = RedundancyCode.operands(i); boolean alike = parts.size() == 2 && i.getOperator() == InfixExpression.Operator.PLUS && Code.bare(parts.get(1)) instanceof InfixExpression && shape(parts.get(0)).equals(shape(parts.get(1))); out.append('(').append(i.getOperator()); for (Expression one : parts) write(exact ? one : Code.bare(one), out.append(' '), exact || alike && one == parts.get(1)); out.append(')'); return; }
    out.append('(').append(n.getNodeType()); for (Object item : n.structuralPropertiesForType()) {
      StructuralPropertyDescriptor p = (StructuralPropertyDescriptor) item; Object value = n.getStructuralProperty(p); if (value == null) continue; out.append(','); if (p.isSimpleProperty()) out.append(value); else if (p.isChildProperty()) write((ASTNode) value, out, exact); else for (Object one : (List<?>) value) write((ASTNode) one, out, exact);
    } out.append(')');
  }

  /** How long an expression is, in the units of the option; CHANGING when it may give something else each time. */
  private int cost(Expression e) {
    e = Code.bare(e); Integer known = costs.get(e); if (known == null) costs.put(e, known = measure(e)); return known;
  }
  private int cost(int base, Collection<?> parts) { for (Object one : parts) { int more = cost((Expression) one); if (more == CHANGING) return CHANGING; base += more; } return base; }
  private int measure(Expression e) {
    if (e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof TextBlock || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral) return 0; if (e instanceof TypeLiteral) return 5;
    if (e instanceof Name || e instanceof FieldAccess) {
      if (!(Code.variable(e) instanceof IVariableBinding v)) return e instanceof Name n && n.resolveBinding() instanceof ITypeBinding ? 5 : CHANGING; if (v.isField() && !Modifier.isFinal(v.getModifiers()) && v.getDeclaringClass() != null) return CHANGING;
      int own = v.isField() && Modifier.isStatic(v.getModifiers()) ? 0 : 9; Expression in = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; return in == null ? own : cost(own + 1, List.of(in));
    }
    if (e instanceof PrefixExpression p) return p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT ? CHANGING : cost(p.getOperator() == PrefixExpression.Operator.PLUS ? 10 : 2, List.of(p.getOperand()));
    if (e instanceof InfixExpression i) { List<Expression> all = RedundancyCode.operands(i); return cost((isTest(i.getOperator()) || all.size() == 2 && isSmall(i.getOperator(), all.get(0), all.get(1)) ? 1 : 9) + all.size(), all); }
    if (e instanceof InstanceofExpression i) return cost(i.getLeftOperand()); if (e instanceof PatternInstanceofExpression p) return cost(p.getLeftOperand()); if (e instanceof ConditionalExpression c) return cost(22, List.of(c.getExpression(), c.getThenExpression(), c.getElseExpression()));
    if (e instanceof ArrayAccess a) return isKept(a) ? cost(11, List.of(a.getArray(), a.getIndex())) : CHANGING;
    if (e instanceof MethodInvocation m) { if (m.resolveMethodBinding() == null || !isSteady(m.resolveMethodBinding())) return CHANGING; int own = cost(20 + 2 * m.arguments().size(), m.arguments()); return own == CHANGING ? own : cost(own + (isPath(m.resolveMethodBinding()) ? LONG : 0), m.getExpression() == null ? List.of() : List.of(m.getExpression())); }
    if (e instanceof ClassInstanceCreation n) return n.getAnonymousClassDeclaration() == null && n.getExpression() == null && isSteady(Code.type(n)) ? cost(19 + 2 * n.arguments().size(), n.arguments()) : CHANGING;
    if (e instanceof LambdaExpression l) { Statement only = l.getBody() instanceof Block b ? Code.only(b) : null; Expression body = l.getBody() instanceof Expression x ? x : only instanceof ReturnStatement s ? s.getExpression() : null; return body == null ? CHANGING : cost(20, List.of(body)); }
    if (e instanceof MethodReference m && m.resolveMethodBinding() instanceof IMethodBinding b && !(b.isConstructor() ? isSteady(b.getDeclaringClass()) : isSteady(b))) return CHANGING;
    if (e instanceof ExpressionMethodReference m) return cost(20, List.of(m.getExpression())); return e instanceof CreationReference c && !c.getType().isArrayType() || e instanceof TypeMethodReference ? 25 : CHANGING;
  }
  /** Whether an array is made in the method that reads it and given to nobody else. */
  private boolean isKept(ArrayAccess a) {
    if (!(Code.variable(a.getArray()) instanceof IVariableBinding v) || v.isField() || v.isParameter() || !(r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d)) return false; ArrayInitializer all = d.getInitializer() instanceof ArrayInitializer own ? own : Code.bare(d.getInitializer()) instanceof ArrayCreation made ? made.getInitializer() : null;
    return (all == null || !(a.getIndex().resolveConstantExpressionValue() instanceof Integer at) || at < all.expressions().size()) && kept.computeIfAbsent(v, k -> (d.getInitializer() == null || isMade(d.getInitializer())) && Code.uses(Code.around(d, BodyDeclaration.class), v).stream().allMatch(use -> Code.body(use) == Code.body(d) && isInside(Code.outmost(use))));
  }
  private static boolean isMade(Expression e) { e = Code.bare(e); return e instanceof ArrayInitializer || e instanceof ArrayCreation || e instanceof NullLiteral || e instanceof ConditionalExpression c && isMade(c.getThenExpression()) && isMade(c.getElseExpression()); }
  private static boolean isInside(ASTNode use) {
    ASTNode up = use.getParent(); StructuralPropertyDescriptor at = use.getLocationInParent(); if (at == ArrayAccess.ARRAY_PROPERTY || at == QualifiedName.QUALIFIER_PROPERTY || at == FieldAccess.EXPRESSION_PROPERTY || at == MethodInvocation.EXPRESSION_PROPERTY || at == EnhancedForStatement.EXPRESSION_PROPERTY || up instanceof ReturnStatement || up instanceof InfixExpression) return true;
    return up instanceof Assignment a && a.getLeftHandSide() == use && isMade(a.getRightHandSide()) || up instanceof MethodInvocation m && Code.is(RedundancyCode.owner(m), "java.util.Arrays") && List.of("sort", "fill", "setAll").contains(RedundancyCode.name(m));
  }
  private static boolean isTest(InfixExpression.Operator o) { return o == InfixExpression.Operator.CONDITIONAL_AND || o == InfixExpression.Operator.CONDITIONAL_OR || RedundancyCode.rank(o) == RedundancyCode.EQUAL || RedundancyCode.rank(o) == RedundancyCode.COMPARE; }
  /** a + 1, a - 1, a * 2 and a / 2 are hardly longer than a. */
  private static boolean isSmall(InfixExpression.Operator o, Expression left, Expression right) {
    String number = o == InfixExpression.Operator.PLUS || o == InfixExpression.Operator.MINUS ? "1" : o == InfixExpression.Operator.TIMES || o == InfixExpression.Operator.DIVIDE ? "2" : null; if (number == null) return false;
    return Code.bare(right) instanceof NumberLiteral n && n.getToken().equals(number) || (o == InfixExpression.Operator.PLUS || o == InfixExpression.Operator.TIMES) && Code.bare(left) instanceof NumberLiteral m && m.getToken().equals(number);
  }

  private static final Set<String> VALUES = Set.of("java.lang.String", "java.lang.Integer", "java.lang.Long", "java.lang.Double", "java.lang.Float", "java.lang.Character", "java.lang.Boolean", "java.math.BigDecimal", "java.math.BigInteger", "java.util.UUID");
  private static final Set<String> OF_CLASS = Set.of("getName", "getSimpleName", "getCanonicalName", "isArray", "isInterface", "isPrimitive", "isAnonymousClass", "isMemberClass", "isLocalClass", "isSynthetic", "getComponentType", "getEnclosingClass", "getDeclaringClass", "getClassLoader"), OF_FILE = Set.of("getName", "getParent", "getParentFile", "getPath", "getAbsolutePath", "getAbsoluteFile", "toPath");
  private static boolean isPath(IMethodBinding m) { return m.getName().equals("of") && Code.is(m.getDeclaringClass(), "java.nio.file.Path") || m.getName().equals("get") && Code.is(m.getDeclaringClass(), "java.nio.file.Paths"); }
  /** Whether a method gives the same for the same arguments, whatever happens in between. */
  private boolean isSteady(IMethodBinding b) {
    String name = b.getName(), in = Code.name(b.getDeclaringClass()); int arguments = b.getParameterTypes().length;
    if (arguments == 0 && (name.equals("toString") || name.equals("hashCode") || name.equals("getClass")) || arguments == 1 && (name.equals("equals") && Code.is(b.getMethodDeclaration().getParameterTypes()[0], "java.lang.Object") || name.equals("compareTo") && Code.isA(b.getDeclaringClass(), "java.lang.Comparable"))) return true;
    if (VALUES.contains(in)) return !name.equals("randomUUID") && !name.equals("transform"); if (in.equals("java.util.Objects")) return true; if (in.equals("java.lang.Math") || in.equals("java.lang.StrictMath")) return !name.equals("random");
    if (in.equals("java.lang.Enum")) return arguments == 0 && (name.equals("name") || name.equals("ordinal")); if (in.equals("java.lang.Class")) return arguments == 0 && OF_CLASS.contains(name); if (in.equals("java.io.File")) return OF_FILE.contains(name); if (in.equals("java.lang.Runtime")) return name.equals("getRuntime"); if (name.equals("compare") && arguments == 2) return Code.isA(b.getDeclaringClass(), "java.util.Comparator");
    if (isPath(b)) return true; if (arguments > 0) return false; ITypeBinding of = b.getDeclaringClass(); if (!Modifier.isFinal(b.getModifiers()) && !Modifier.isPrivate(b.getModifiers()) && !Modifier.isStatic(b.getModifiers()) && !Modifier.isFinal(of.getModifiers()) && !of.isRecord()) return false;
    if (of.isRecord() && r.unit.findDeclaringNode(b.getMethodDeclaration()) == null) { for (IVariableBinding v : of.getDeclaredFields()) if (!Modifier.isStatic(v.getModifiers()) && v.getName().equals(name)) return true; return false; }
    return r.unit.findDeclaringNode(b.getMethodDeclaration()) instanceof MethodDeclaration d && d.getBody() != null && d.getBody().statements().size() == 1 && d.getBody().statements().get(0) instanceof ReturnStatement s && Code.own(s.getExpression()) instanceof IVariableBinding v && v.isField() && Modifier.isFinal(v.getModifiers());
  }
  /** Whether objects of a type never change, so that a new one is as good as the last. */
  private boolean isSteady(ITypeBinding t) {
    if (t == null) return false; if (t.isPrimitive()) return true; if (VALUES.contains(Code.name(t)) || Code.is(t, "java.io.File", "java.util.Locale") || t.isRecord()) return true; if (t.isEnum() || t.isArray() || !t.isClass() || !t.isFromSource() || !Modifier.isFinal(t.getModifiers())) return false;
    Boolean known = fixed.get(t); if (known == null) { fixed.put(t, false); known = true; for (IVariableBinding v : t.getErasure().getDeclaredFields()) known &= Modifier.isFinal(v.getModifiers()) && isSteady(v.getType()); fixed.put(t, known); } return known;
  }
}
