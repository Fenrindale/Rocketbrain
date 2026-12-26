import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Casts that go when the variable is declared with the type of the values it gets. */
final class RedundancyNarrowing {
  private final Report r; private final RedundancyCode code; private static final String ID = "CastCanBeRemovedNarrowingVariableType";
  RedundancyNarrowing(RedundancyCode code) { this.code = code; r = code.r; }

  void narrow(CastExpression n) {
    if (!r.on(ID) || !(Code.bare(n.getExpression()) instanceof SimpleName) || Code.type(n) == null) return; IVariableBinding v = Code.variable(n.getExpression()); if (v == null || v.isField() || !(r.unit.findDeclaringNode(v) instanceof VariableDeclaration d)) return;
    ITypeBinding now = v.getType(), to = n.getType().resolveBinding(); Type type = type(d); if (type == null || type.isVar() || to == null || now.isPrimitive() || now.isArray() || to.isPrimitive() || to.isArray() || isRaw(to) || now.isAssignmentCompatible(to) || !to.isSubTypeCompatible(now)) return;
    ASTNode scope = d.getParent(); while (!(scope instanceof Statement) || scope instanceof VariableDeclarationStatement) { scope = scope.getParent(); if (scope == null) return; } List<SimpleName> uses = Code.uses(scope, v); if (!takes(d, to)) return; boolean sure = true; Set<CastExpression> casts = new LinkedHashSet<>();
    for (SimpleName use : uses) {
      ASTNode at = Code.outmost(use), up = at.getParent(); if (up instanceof PatternInstanceofExpression p && p.getLeftOperand() == at) return; if (up instanceof InstanceofExpression i && !isPossible(to, i.getRightOperand().resolveBinding())) return;
      if (up instanceof CastExpression c) { ITypeBinding as = c.getType().resolveBinding(); if (!isPossible(to, as)) return; if (isSpare(c, to, as)) casts.add(c); continue; }
      if (up instanceof Assignment a && a.getLeftHandSide() == at) { if (a.getOperator() == Assignment.Operator.ASSIGN ? !fits(a.getRightHandSide(), to) : !Code.is(to, "java.lang.String")) return; continue; }
      List<?> arguments = arguments(up); if (arguments != null && arguments.contains(at)) { IMethodBinding used = Code.method(up); if (used == null || turns(up, used, arguments, arguments.indexOf(at), now, to)) return; sure &= !isInferred(used, up); }
      sure &= !(up instanceof SwitchStatement || up instanceof SwitchExpression || up instanceof ThrowStatement || up instanceof VariableDeclarationFragment f && type(f) != null && type(f).isVar() || up instanceof InfixExpression i && i.getOperator() != InfixExpression.Operator.PLUS && !RedundancyCode.operands(i).stream().allMatch(one -> isPossible(to, Code.type(one))))
        && !(up instanceof MethodInvocation m && m.getExpression() == at && (Code.method(m) == null || turns(m, Code.method(m), m.arguments(), -1, now, to)));
    }
    Report.Problem problem = r.add(ID, n.getType(), "The cast goes when '" + v.getName() + "' is declared as '" + r.text(n.getType()) + "'"); if (sure && !to.isIntersectionType()) fix(problem, d, type, n, casts);
  }
  private void fix(Report.Problem problem, VariableDeclaration d, Type type, CastExpression n, Set<CastExpression> casts) {
    String title = "Change type of '" + d.getName().getIdentifier() + "' to '" + shown(n.getType()) + "' and remove cast", written = written(n.getType()); List<?> all = d.getParent() instanceof VariableDeclarationStatement s ? s.fragments() : d.getParent() instanceof VariableDeclarationExpression e ? e.fragments() : List.of(d);
    if (all.size() > 1 && !(d.getParent() instanceof VariableDeclarationStatement)) return; problem.fix(title, type, all.get(0) == d ? written : r.text(type));
    for (int i = 1; i < all.size(); i++) { ASTNode one = (ASTNode) all.get(i); problem.fix(title, Code.end((ASTNode) all.get(i - 1)), one.getStartPosition(), ";" + r.line(d.getParent().getStartPosition()) + r.text.substring(d.getParent().getStartPosition(), type.getStartPosition()) + (one == d ? written : r.text(type)) + " "); }
    for (CastExpression c : casts) code.swap(problem, title, Code.outmost(c), r.text(Code.bare(c.getExpression())));
  }
  private String shown(Type t) { ITypeBinding b = t.resolveBinding(); return r.text(t).indexOf('.') < 0 ? r.text(t) : t instanceof SimpleType ? RedundancyCode.simple(b) : t instanceof ParameterizedType p ? RedundancyCode.simple(b) + r.text.substring(Code.end(p.getType()), Code.end(p)) : r.text(t); }
  /** The text of a type; one with its package gets an import instead. */
  private String written(Type t) { String text = r.text(t); ITypeBinding b = t.resolveBinding(); return b != null && b.getPackage() != null && !b.getPackage().isUnnamed() && text.startsWith(b.getPackage().getName() + ".") ? text.startsWith("java.lang.") ? shown(t) : "~" + text : text; }
  private static boolean isRaw(ITypeBinding t) { return t.isRawType() || t.isGenericType(); }
  /** The type a local variable is declared with; null for the other kinds of variables. */
  private static Type type(VariableDeclaration d) { return d.getParent() instanceof VariableDeclarationStatement s ? s.getType() : d.getParent() instanceof VariableDeclarationExpression e ? e.getType() : d instanceof SingleVariableDeclaration v && d.getParent() instanceof EnhancedForStatement ? v.getType() : null; }
  private static List<?> arguments(ASTNode n) { return n instanceof MethodInvocation m ? m.arguments() : n instanceof SuperMethodInvocation s ? s.arguments() : n instanceof ClassInstanceCreation c ? c.arguments() : n instanceof ConstructorInvocation t ? t.arguments() : n instanceof SuperConstructorInvocation u ? u.arguments() : null; }

  /** Whether the value a variable begins with has the narrower type. */
  private static boolean takes(VariableDeclaration d, ITypeBinding to) {
    if (!(d.getParent() instanceof EnhancedForStatement f)) return d.getInitializer() == null || fits(d.getInitializer(), to); ITypeBinding from = Code.type(f.getExpression()); if (from == null) return false; if (from.isArray()) return from.getComponentType().isAssignmentCompatible(to);
    ITypeBinding all = iterable(from); return all != null && all.getTypeArguments().length == 1 && all.getTypeArguments()[0].isAssignmentCompatible(to);
  }
  private static ITypeBinding iterable(ITypeBinding t) { if (t == null || Code.is(t, "java.lang.Iterable")) return t; ITypeBinding found = iterable(t.getSuperclass()); for (ITypeBinding one : t.getInterfaces()) if (found == null) found = iterable(one); return found; }
  private static boolean fits(Expression value, ITypeBinding to) {
    value = Code.bare(value); if (Code.isNull(value)) return true; ITypeBinding t = Code.type(value); if (value instanceof SwitchExpression) return false; if (value instanceof ConditionalExpression c) { t = Code.type(c.getThenExpression()); if (t == null || !t.isEqualTo(Code.type(c.getElseExpression()))) return false; } return t != null && t.isAssignmentCompatible(to);
  }
  private static boolean isPossible(ITypeBinding from, ITypeBinding to) { return to != null && (from.isAssignmentCompatible(to) || from.isCastCompatible(to)); }
  /** Whether a cast says nothing any more once the variable has the narrower type. */
  private static boolean isSpare(CastExpression c, ITypeBinding now, ITypeBinding to) {
    if (now.isEqualTo(to)) return true; ASTNode at = Code.outmost(c), up = at.getParent(); boolean set = up instanceof VariableDeclarationFragment f && (type(f) == null || !type(f).isVar()) || up instanceof Assignment a && a.getRightHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN; if (to.isPrimitive()) return set && Code.name(to).equals(primitive(now));
    return now.isSubTypeCompatible(to) && (set || up instanceof EnhancedForStatement || up instanceof MethodInvocation m && m.getExpression() == at && Code.method(m) != null && !turns(m, Code.method(m), m.arguments(), -1, to, now));
  }
  private static String primitive(ITypeBinding box) { return switch (Code.name(box)) { case "java.lang.Integer" -> "int"; case "java.lang.Character" -> "char"; default -> Code.isBox(box) ? box.getName().toLowerCase(Locale.ROOT) : ""; }; }
  /** Whether the result of a call has a type that comes from its arguments, and something depends on that type. */
  private static boolean isInferred(IMethodBinding used, ASTNode call) {
    if (!used.isGenericMethod() && !(call instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty())) return false; ASTNode at = Code.outmost(call), up = at.getParent();
    return up instanceof MethodInvocation m && m.getExpression() == at || up instanceof VariableDeclarationFragment f && type(f) != null && type(f).isVar();
  }

  /** Whether a call means another method once one of its arguments (or, with -1, what it is called on) has the narrower type. */
  private static boolean turns(ASTNode call, IMethodBinding used, List<?> arguments, int at, ITypeBinding before, ITypeBinding now) {
    ITypeBinding in = at < 0 ? now : call instanceof MethodInvocation m && m.getExpression() != null && Code.type(m.getExpression()) != null ? Code.type(m.getExpression()) : used.getDeclaringClass(); Set<String> seen = new HashSet<>(); Deque<ITypeBinding> all = new ArrayDeque<>(List.of(in));
    while (!all.isEmpty()) {
      ITypeBinding t = all.pop(); if (!seen.add(t.getKey())) continue; if (!used.isConstructor()) { if (t.getSuperclass() != null) all.add(t.getSuperclass()); all.addAll(List.of(t.getInterfaces())); } if (at < 0 && before.isSubTypeCompatible(t.getErasure())) continue;
      for (IMethodBinding m : t.getDeclaredMethods()) {
        IMethodBinding own = m.getMethodDeclaration(); if (!m.getName().equals(used.getName()) || m.isConstructor() != used.isConstructor() || own.isEqualTo(used) || own.isSubsignature(used) || used.isSubsignature(own) || own.overrides(used) || used.overrides(own) || !isSeen(call, own)) continue;
        int fits = fits(own, arguments, at, now); if (fits > 0 && (at < 0 || fits(own, arguments, at, before) < fits) && fits >= fits(used, arguments, at, now)) return true;
      }
    } return false;
  }
  private static boolean isSeen(ASTNode call, IMethodBinding m) {
    if (Modifier.isPublic(m.getModifiers()) || m.getDeclaringClass().isInterface()) return true; AbstractTypeDeclaration t = Code.around(call, AbstractTypeDeclaration.class); ITypeBinding in = t == null ? null : t.resolveBinding(), of = m.getDeclaringClass(); if (in == null || in.getPackage() == null || !in.getPackage().isEqualTo(of.getPackage())) return Modifier.isProtected(m.getModifiers());
    return !Modifier.isPrivate(m.getModifiers()) || in.getErasure().isEqualTo(of.getErasure());
  }
  /** 0: a method doesn't take these arguments; 1: only one by one for "..."; 2: with boxing; 3: as they are. */
  private static int fits(IMethodBinding m, List<?> arguments, int at, ITypeBinding now) {
    ITypeBinding[] wanted = m.getParameterTypes(); int found = wanted.length == arguments.size() ? 3 : 0;
    for (int i = 0; found > 0 && i < wanted.length; i++) { ITypeBinding t = i == at ? now : Code.type((Expression) arguments.get(i)), to = wanted[i].getErasure(); found = t == null || !t.isAssignmentCompatible(to) ? 0 : t.isPrimitive() != to.isPrimitive() ? Math.min(found, 2) : found; }
    if (found > 0 || !m.isVarargs() || arguments.size() < wanted.length - 1) return found; for (int i = 0; i < arguments.size(); i++) { ITypeBinding t = i == at ? now : Code.type((Expression) arguments.get(i)), to = (i < wanted.length - 1 ? wanted[i] : wanted[wanted.length - 1].getComponentType()).getErasure(); if (t == null || !t.isAssignmentCompatible(to)) return 0; } return 1;
  }
}
