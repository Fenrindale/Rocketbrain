import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Wrappers around collections that nobody can change anyway. */
final class RedundancyWrappers {
  private final Report r; private final RedundancyCode code;
  RedundancyWrappers(RedundancyCode code) { this.code = code; r = code.r; }

  private static final Set<String> WRAPPERS = Set.of("unmodifiableCollection", "unmodifiableList", "unmodifiableSet", "unmodifiableSortedSet", "unmodifiableNavigableSet", "unmodifiableMap", "unmodifiableSortedMap", "unmodifiableNavigableMap");
  private static final Set<String> FIXED = Set.of("emptyList", "emptySet", "emptySortedSet", "emptyMap", "singleton", "singletonList", "singletonMap", "nCopies"), CONSTANTS = Set.of("EMPTY_LIST", "EMPTY_SET", "EMPTY_MAP"), COLLECTORS = Set.of("toUnmodifiableList", "toUnmodifiableSet", "toUnmodifiableMap");
  void wrap(MethodInvocation n) {
    if (!r.on("RedundantUnmodifiable") || n.arguments().size() != 1 || n.getParent() instanceof ExpressionStatement || !WRAPPERS.contains(RedundancyCode.name(n)) || !Code.is(RedundancyCode.owner(n), "java.util.Collections")) return; Expression own = (Expression) n.arguments().get(0); if (Code.isNull(own) || !isFixed(own, 0)) return;
    Report.Problem problem = r.add("RedundantUnmodifiable", n.getStartPosition(), code.opens(Code.end(n.getName())), "The collection can't be changed without '" + RedundancyCode.name(n) + "()' either"); ITypeBinding place = RedundancyFunctions.place(n), to = place == null ? Code.type(n) : place, from = Code.type(own);
    // The wrapper can hold a List<String> as a List<Object>. The type of a call without written types follows its place.
    if (from != null && to != null && !from.isAssignmentCompatible(to) && !(Code.bare(own) instanceof MethodInvocation m && m.typeArguments().isEmpty() && m.resolveMethodBinding() != null && m.resolveMethodBinding().getMethodDeclaration().isGenericMethod())) return;
    code.swap(problem, "Unwrap argument", n, RedundancyCode.wrapped(n, RedundancyCode.rank(own), r.text(own)), own);
  }
  /** Whether a collection is one that nobody can change. */
  private boolean isFixed(Expression e, int depth) {
    e = Code.bare(e); if (depth > 5) return false; if (e instanceof NullLiteral) return true; if (e instanceof CastExpression c) return isFixed(c.getExpression(), depth); if (e instanceof ConditionalExpression c) return isFixed(c.getThenExpression(), depth) && isFixed(c.getElseExpression(), depth);
    if (e instanceof SwitchExpression s) { boolean[] all = { true }; s.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement y) { ASTNode up = y.getParent(); while (!(up instanceof SwitchExpression)) up = up.getParent(); if (up == s) all[0] &= isFixed(y.getExpression(), depth + 1); return true; } @Override public boolean visit(LambdaExpression l) { return false; } }); return all[0]; }
    if (e instanceof MethodInvocation m) return isFixed(m, depth); IVariableBinding v = Code.variable(e); if (v == null) return false; if (v.isField() && CONSTANTS.contains(v.getName()) && Code.is(v.getDeclaringClass(), "java.util.Collections")) return true;
    return v.isField() ? Modifier.isFinal(v.getModifiers()) && isFixed(v, depth) : isLocal(v, e, depth);
  }
  private boolean isFixed(MethodInvocation m, int depth) {
    IMethodBinding b = m.resolveMethodBinding(); if (b == null) return false; ITypeBinding owner = b.getDeclaringClass(); String name = b.getName(); if (Code.is(owner, "java.util.Collections")) return WRAPPERS.contains(name) || FIXED.contains(name);
    if (Code.is(owner, "java.util.List", "java.util.Set", "java.util.Map")) return Modifier.isStatic(b.getModifiers()) && (name.equals("of") || name.equals("copyOf") || name.equals("ofEntries")); if (Code.is(owner, "java.util.stream.Stream")) return name.equals("toList") || name.equals("collect") && m.arguments().size() == 1 && isCollector((Expression) m.arguments().get(0), depth);
    int flags = b.getModifiers(); if (!Modifier.isStatic(flags) && !Modifier.isPrivate(flags) && !Modifier.isFinal(flags) || !(r.unit.findDeclaringNode(b.getMethodDeclaration()) instanceof MethodDeclaration d) || d.getBody() == null) return false;
    boolean[] all = { true, false }; d.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { all[1] = true; all[0] &= isFixed(n.getExpression(), depth + 1); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }); return all[0] && all[1];
  }
  private boolean isCollector(Expression e, int depth) {
    if (!(Code.bare(e) instanceof MethodInvocation m) || !Code.is(RedundancyCode.owner(m), "java.util.stream.Collectors")) return false; if (COLLECTORS.contains(RedundancyCode.name(m))) return true; if (!RedundancyCode.name(m).equals("collectingAndThen") || m.arguments().size() != 2) return false;
    Expression by = Code.bare((Expression) m.arguments().get(1)); if (by instanceof LambdaExpression l) return RedundancyFunctions.only(l) instanceof Expression to && isFixed(to, depth + 1);
    return by instanceof MethodReference last && last.resolveMethodBinding() != null && (Code.is(last.resolveMethodBinding().getDeclaringClass(), "java.util.Collections") && WRAPPERS.contains(last.resolveMethodBinding().getName()) || last.resolveMethodBinding().getName().equals("copyOf") && Code.is(last.resolveMethodBinding().getDeclaringClass(), "java.util.List", "java.util.Set", "java.util.Map"));
  }
  /** Whether a variable of a method can only hold such a collection at a place. */
  private boolean isLocal(IVariableBinding v, Expression at, int depth) {
    List<Expression> all = RedundancyReach.values(at, v); if (all == null || all.stream().allMatch(Code::isNull)) return false; for (Expression one : all) if (!isFixed(one, depth + 1)) return false; return true;
  }
  /** Whether everything a field of this file gets is such a collection. */
  private boolean isFixed(IVariableBinding v, int depth) {
    if (!(r.unit.findDeclaringNode(v) instanceof VariableDeclaration d)) return false; ASTNode in = d; while (in.getParent() != null && !(in instanceof AbstractTypeDeclaration)) in = in.getParent(); boolean any = d.getInitializer() != null; if (any && !isFixed(d.getInitializer(), depth + 1)) return false;
    for (SimpleName use : Code.uses(in, v)) if (Code.isWritten(use)) { if (!Code.isSet(use) || !isFixed(((Assignment) Code.outmost(Code.reference(use)).getParent()).getRightHandSide(), depth + 1)) return false; any = true; } return any;
  }
}
