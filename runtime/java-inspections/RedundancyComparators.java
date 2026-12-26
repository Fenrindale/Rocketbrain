import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Comparators that a shorter one replaces. */
final class RedundancyComparators {
  private final Report r; private final RedundancyCode code; private static final String ID = "RedundantComparatorComparing", COMPARATOR = "java.util.Comparator";
  RedundancyComparators(RedundancyCode code) { this.code = code; r = code.r; }

  void order(MethodInvocation n) {
    if (!r.on(ID)) return; String name = RedundancyCode.name(n); List<?> all = n.arguments();
    if (name.equals("comparing") && RedundancyCode.isStatic(n, COMPARATOR, name, -1)) entries(n);
    else if (name.equals("thenComparing") && all.size() == 1 && Code.is(RedundancyCode.owner(n), COMPARATOR)) then(n);
    else if ((name.equals("max") || name.equals("min")) && (all.size() == 1 && Code.is(RedundancyCode.owner(n), "java.util.stream.Stream") || RedundancyCode.isStatic(n, "java.util.Collections", name, 2)) || (name.equals("maxBy") || name.equals("minBy")) && RedundancyCode.isStatic(n, "java.util.stream.Collectors", name, 1)) most(n, (Expression) all.get(all.size() - 1), name);
  }
  /** Comparator.comparing(Map.Entry::getKey) */
  private void entries(MethodInvocation n) {
    Expression by = Code.bare((Expression) n.arguments().get(0)); IMethodBinding get = by instanceof ExpressionMethodReference m && m.getExpression() instanceof Name type && type.resolveBinding() instanceof ITypeBinding in && m.resolveMethodBinding() != null && in.getErasure().isEqualTo(m.resolveMethodBinding().getDeclaringClass().getErasure()) ? m.resolveMethodBinding() : by instanceof LambdaExpression l && l.parameters().size() == 1 && RedundancyFunctions.only(l) instanceof MethodInvocation m && m.arguments().isEmpty() && Code.variable(m.getExpression()) != null && Code.variable(m.getExpression()).isEqualTo(((VariableDeclaration) l.parameters().get(0)).resolveBinding()) ? m.resolveMethodBinding() : null;
    if (get == null || get.getParameterTypes().length > 0 || !Code.isA(get.getDeclaringClass(), "java.util.Map.Entry") || !(get.getName().equals("getKey") || get.getName().equals("getValue"))) return; String to = "comparingBy" + get.getName().substring(3); String more = n.arguments().size() > 1 ? r.text((ASTNode) n.arguments().get(1)) : "";
    Report.Problem problem = r.add(ID, n.getName(), "'Map.Entry' has a comparator for this itself"); IMethodBinding own = n.resolveMethodBinding(); ITypeBinding of = own.getTypeArguments().length == 0 ? null : own.getTypeArguments()[0]; if (!Code.is(of, "java.util.Map.Entry")) return; // it only compares entries of that very type
    ASTNode up = Code.above(n); String types = ""; if (up instanceof MethodInvocation m && Code.bare(m.getExpression()) == n || up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar()) { types = Types.name(of); types = types.indexOf('<') < 0 || types.matches("(?s).*(?:[?&]|<unknown>).*") ? null : types.substring(types.indexOf('<')); } if (types == null) return;
    code.swap(problem, "Replace with 'Entry." + to + "()'", n, code.entry() + "." + types + to + "(" + more + ")", n.arguments().size() > 1 ? (ASTNode) n.arguments().get(1) : null);
  }
  /** a.thenComparing(Comparator.comparing(b)) */
  private void then(MethodInvocation n) {
    if (!(Code.bare((Expression) n.arguments().get(0)) instanceof MethodInvocation inner) || inner.arguments().isEmpty() || inner.getExpression() == null || !Code.is(RedundancyCode.owner(inner), COMPARATOR)) return; String name = RedundancyCode.name(inner), plain = "Remove '" + name + "()' call"; if (!Set.of("comparing", "comparingInt", "comparingLong", "comparingDouble").contains(name)) return;
    String to = "thenC" + name.substring(1), title = name.equals("comparing") ? plain : plain + " and use '" + to + "()'"; Report.Problem problem = r.add(ID, inner.getStartPosition(), Code.end(inner.getName()), "'" + to + "()' takes the same arguments"); if (!name.equals("comparing")) problem.fix(title, n.getName(), to);
    ASTNode first = (ASTNode) inner.arguments().get(0), last = (ASTNode) inner.arguments().get(inner.arguments().size() - 1); code.swap(problem, title, Code.outmost(inner), r.text(first.getStartPosition(), Code.end(last)), RedundancyCode.arguments(inner).toArray(new ASTNode[0]));
  }
  /** stream.max(order.reversed()) */
  private void most(MethodInvocation n, Expression order, String name) {
    List<ASTNode> kept = new ArrayList<>(); String plain = turned(order, kept); if (plain == null) return; String to = (name.startsWith("max") ? "min" : "max") + name.substring(3), title = "Replace with '" + to + "' simplifying the comparator";
    code.swap(r.add(ID, n.getName(), "'" + to + "()' with the order the other way round gives the same").fix(title, n.getName(), to), title, order, plain, kept.toArray(new ASTNode[0]));
  }
  /** The order that a comparator turns round. */
  private String turned(Expression e, List<ASTNode> kept) {
    if (!(Code.bare(e) instanceof MethodInvocation m)) return null; String name = RedundancyCode.name(m); ITypeBinding in = RedundancyCode.owner(m); List<?> all = m.arguments(); kept.add(all.isEmpty() ? m.getExpression() : (ASTNode) all.get(0));
    if (name.equals("reverseOrder")) return !Code.is(in, COMPARATOR, "java.util.Collections") ? null : all.isEmpty() ? "~java.util.Comparator.naturalOrder()" : r.text((ASTNode) all.get(0)); if (name.equals("reversed") && all.isEmpty() && Code.isA(in, COMPARATOR) && m.getExpression() != null) return code.text(m.getExpression(), 0);
    if (!name.equals("comparing") || all.size() != 2 || !Code.is(in, COMPARATOR) || !isReverse((Expression) all.get(1))) return null; return r.text(m.getStartPosition(), Code.end(m.getName())) + "(" + r.text((ASTNode) all.get(0)) + ")";
  }
  private static boolean isReverse(Expression e) { return RedundancyCode.isStatic(e, COMPARATOR, "reverseOrder", 0) || RedundancyCode.isStatic(e, "java.util.Collections", "reverseOrder", 0); }
}
