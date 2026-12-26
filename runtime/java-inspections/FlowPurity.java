import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;

/** Whether code changes nothing but variables of its own: then it can run once more, or once less. */
final class FlowPurity {
  private final CompilationUnit unit; private final Map<String, Boolean> known = new HashMap<>();
  FlowPurity(CompilationUnit unit) { this.unit = unit; }

  // Classes whose methods only give an answer, and the methods of others that do.
  private static final Set<String> QUIET = Set.of("java.lang.String", "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Double", "java.lang.Float", "java.lang.Boolean", "java.lang.Class", "java.lang.Math", "java.lang.StrictMath", "java.lang.CharSequence", "java.lang.Enum",
    "java.math.BigInteger", "java.math.BigDecimal", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble", "java.time.LocalDate", "java.time.LocalTime", "java.time.LocalDateTime", "java.time.Duration", "java.time.Instant"), BUILDERS = Set.of("java.lang.Object", "java.lang.String", "java.lang.StringBuilder", "java.lang.StringBuffer", "java.util.ArrayList", "java.util.LinkedList", "java.util.HashMap", "java.util.HashSet", "java.util.LinkedHashMap", "java.util.LinkedHashSet", "java.util.TreeMap", "java.util.TreeSet");
  private static final Map<String, Set<String>> ASKING = Map.of("java.util.Collection", Set.of("size", "isEmpty", "contains", "containsAll", "of", "copyOf"), "java.util.List", Set.of("get"), "java.util.Map", Set.of("size", "isEmpty", "containsKey", "containsValue", "keySet", "values", "entrySet", "of"), "java.util.Map.Entry", Set.of("getKey", "getValue"),
    "java.util.Objects", Set.of("equals", "isNull", "nonNull", "requireNonNullElse"), "java.lang.reflect.Member", Set.of("getName", "getModifiers", "getDeclaringClass"), "java.lang.AbstractStringBuilder", Set.of("length", "charAt", "isEmpty", "toString"), "java.util.Optional", Set.of("isPresent", "isEmpty", "get", "of", "empty", "ofNullable"), "java.util.Arrays", Set.of("asList", "equals", "hashCode", "toString"), "java.util.Collections", Set.of("emptyList", "emptyMap", "emptySet"));

  boolean isPure(ASTNode n) { return isPure(n, v -> false); }
  /** own: the variables that the code may change. */
  boolean isPure(ASTNode n, Predicate<IVariableBinding> own) {
    if (n == null) return true; boolean[] pure = { true };
    n.accept(new ASTVisitor() {
      private boolean set(Expression e) { IVariableBinding v = Code.bare(e) instanceof SimpleName s ? Code.variable(s) : null; pure[0] &= v != null && own.test(v); return true; }
      @Override public boolean preVisit2(ASTNode each) { return pure[0]; }
      @Override public boolean visit(Assignment e) { return set(e.getLeftHandSide()); } @Override public boolean visit(PostfixExpression e) { return set(e.getOperand()); }
      @Override public boolean visit(PrefixExpression e) { return e.getOperator() != PrefixExpression.Operator.INCREMENT && e.getOperator() != PrefixExpression.Operator.DECREMENT || set(e.getOperand()); }
      @Override public boolean visit(MethodInvocation e) { pure[0] &= isPure(e.resolveMethodBinding()); return true; } @Override public boolean visit(SuperMethodInvocation e) { pure[0] &= isPure(e.resolveMethodBinding()); return true; }
      @Override public boolean visit(ClassInstanceCreation e) { pure[0] &= e.getAnonymousClassDeclaration() == null && Code.type(e) != null && BUILDERS.contains(Code.name(Code.type(e))); return true; }
      @Override public boolean visit(LambdaExpression e) { return false; } @Override public boolean visit(EnhancedForStatement e) { ITypeBinding t = Code.type(e.getExpression()); pure[0] &= t != null && t.isArray(); return true; }
      @Override public boolean visit(ThrowStatement e) { pure[0] = false; return false; } @Override public boolean visit(TypeDeclarationStatement e) { return false; }
    }); return pure[0];
  }
  boolean isPure(IMethodBinding m) {
    if (m == null || m.getDeclaringClass() == null) return false; String in = Code.name(m.getDeclaringClass()), name = m.getName(); if (QUIET.contains(in) && !name.equals("getChars") && !name.equals("random") && !name.endsWith("ndexOf") || name.equals("equals") && m.getParameterTypes().length == 1 || name.equals("getClass") && m.getParameterTypes().length == 0) return true;
    for (Map.Entry<String, Set<String>> one : ASKING.entrySet()) if (one.getValue().contains(name) && Code.isA(m.getDeclaringClass(), one.getKey())) return true; if (!m.getDeclaringClass().isFromSource()) return false;
    IMethodBinding own = m.getMethodDeclaration(); int kind = own.getModifiers(); if (Code.only(unit.findDeclaringNode(own) instanceof MethodDeclaration d ? d.getBody() : null) instanceof ReturnStatement only && Code.own(only.getExpression()) instanceof IVariableBinding v && v.isField() || own.isSyntheticRecordMethod()) return true; if (!Modifier.isStatic(kind) && !Modifier.isPrivate(kind) && !Modifier.isFinal(kind) && !Modifier.isFinal(own.getDeclaringClass().getModifiers()) || Modifier.isNative(kind)) return false;
    // A method that calls itself is taken as one that changes something.
    Boolean before = known.putIfAbsent(own.getKey(), false); if (before != null) return before; boolean pure = unit.findDeclaringNode(own) instanceof MethodDeclaration d && d.getBody() != null && !Modifier.isSynchronized(kind) && isPure(d.getBody(), v -> !v.isField() && !v.isParameter() || v.isParameter() && !v.getType().isArray()); known.put(own.getKey(), pure); return pure;
  }

  /** Whether a loop finds everything as before when its body has run once: it changes variables, but none that it has read before. */
  boolean isDone(Statement body) {
    boolean[] sets = { false }, walks = { false }; if (!isPure(body, v -> !v.isField())) return false; body.accept(new ASTVisitor() {
      @Override public boolean visit(Assignment n) { sets[0] = true; return true; } @Override public boolean visit(VariableDeclarationFragment n) { sets[0] |= n.getInitializer() != null; return true; } @Override public boolean visit(EnhancedForStatement n) { walks[0] = true; return false; }
    }); return sets[0] && !walks[0] && new Order(body).isKept();
  }
  /** The variables that are set on every way to a place, and those that are read before. */
  private static final class Order extends ASTVisitor {
    private final Map<IVariableBinding, Boolean> changed = new HashMap<>(); private Set<String> set = new java.util.HashSet<>(); private boolean kept = true; private final Statement body;
    Order(Statement body) {
      this.body = body; body.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (Code.isWritten(n) && Code.variable(n) != null) changed.put(Code.variable(n), true); return false; } }); body.accept(this);
    }
    boolean isKept() { return kept; }
    private Set<String> on(ASTNode... way) { Set<String> before = set; set = new java.util.HashSet<>(before); for (ASTNode n : way) if (n != null) n.accept(this); Set<String> after = set; set = before; return after; }
    private void either(Set<String> a, Set<String> b) { a.retainAll(b); set.addAll(a); }
    @Override public boolean visit(SimpleName n) { if (n.isDeclaration() || Code.isSet(n)) return false; IVariableBinding v = Code.variable(n); if (v != null && changed.containsKey(v) && !set.contains(v.getKey())) kept = false; return false; }
    @Override public boolean visit(VariableDeclarationFragment n) { if (n.getInitializer() != null) { n.getInitializer().accept(this); if (n.resolveBinding() != null) set.add(n.resolveBinding().getVariableDeclaration().getKey()); } return false; }
    @Override public void endVisit(Assignment n) { IVariableBinding v = Code.variable(n.getLeftHandSide()); if (v != null) set.add(v.getKey()); }
    @Override public boolean visit(IfStatement n) { n.getExpression().accept(this); either(on(n.getThenStatement()), on(n.getElseStatement())); return false; }
    @Override public boolean visit(ConditionalExpression n) { n.getExpression().accept(this); either(on(n.getThenExpression()), on(n.getElseExpression())); return false; }
    @Override public boolean visit(InfixExpression n) { if (FlowCode.rank(n) < FlowCode.AND) return true; n.getLeftOperand().accept(this); List<Expression> more = FlowCode.operands(n); on(more.subList(1, more.size()).toArray(ASTNode[]::new)); return false; }
    @Override public boolean visit(WhileStatement n) { n.getExpression().accept(this); on(n.getBody()); return false; } @Override public boolean visit(EnhancedForStatement n) { n.getExpression().accept(this); on(n.getBody()); return false; }
    @Override public boolean visit(ForStatement n) { for (Object one : n.initializers()) ((ASTNode) one).accept(this); if (n.getExpression() != null) n.getExpression().accept(this); on(n.getBody()); for (Object one : n.updaters()) on((ASTNode) one); return false; }
    @Override public boolean visit(SwitchStatement n) { n.getExpression().accept(this); for (Object one : n.statements()) on((ASTNode) one); return false; } @Override public boolean visit(SwitchExpression n) { n.getExpression().accept(this); for (Object one : n.statements()) on((ASTNode) one); return false; }
    @Override public boolean visit(TryStatement n) { on(n.getBody()); for (Object one : n.catchClauses()) on((ASTNode) one); if (n.getFinally() != null) n.getFinally().accept(this); return false; }
    // What comes after "continue" may never run.
    @Override public boolean visit(ContinueStatement n) { return false; }
    @Override public boolean visit(BreakStatement n) { ASTNode target = n.getParent(); while (target != body && !(Code.isLoop(target) || target instanceof SwitchStatement) && target != null) target = target.getParent(); if (target == body || n.getLabel() != null) kept = false; return false; }
  }
}
