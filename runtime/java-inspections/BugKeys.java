import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Keys, items and places of an array that get a value twice in a row. */
final class BugKeys extends ASTVisitor {
  private final Report r;
  BugKeys(Report report) { r = report; }
  /** One statement that puts something under a key. */
  private record Put(String into, IVariableBinding holder, Expression key, Expression value) {}

  @Override public boolean visit(Block n) { if (r.on("OverwrittenKey")) runs(n.statements()); return true; }
  @Override public boolean visit(SwitchStatement n) { if (r.on("OverwrittenKey")) runs(n.statements()); return true; }
  @Override public boolean visit(MethodInvocation n) {
    if (!r.on("OverwrittenKey") || n.arguments().size() < 2) return true; IMethodBinding m = Code.method(n); if (m == null || !Modifier.isStatic(m.getModifiers())) return true;
    String type = Code.name(m.getDeclaringClass()), name = m.getName(); List<Expression> all = BugCode.arguments(n), keys = new ArrayList<>();
    if (type.equals("java.util.Map") && name.equals("of")) for (int i = 0; i < all.size(); i += 2) keys.add(all.get(i));
    else if (name.equals("of") && (type.equals("java.util.Set") || type.equals("java.util.EnumSet"))) keys.addAll(all);
    else if (type.equals("java.util.Map") && name.equals("ofEntries")) { for (Expression entry : all) if (Code.bare(entry) instanceof MethodInvocation e && e.arguments().size() == 2 && Code.method(e) != null && e.getName().getIdentifier().equals("entry") && Code.is(Code.method(e).getDeclaringClass(), "java.util.Map")) keys.add((Expression) e.arguments().get(0)); }
    Map<Object, List<Expression>> same = new LinkedHashMap<>(); for (Expression key : keys) take(same, key); tell(same); return true;
  }

  private void runs(List<?> statements) {
    Map<Object, List<Expression>> same = new LinkedHashMap<>(); String into = null;
    for (Object item : statements) {
      if (item instanceof SwitchCase) continue; Put put = put((Statement) item);
      if (put == null || !put.into.equals(into)) { tell(same); same.clear(); into = put == null ? null : put.into; } if (put == null) continue;
      if (put.holder != null && !(Code.uses(put.key, put.holder).isEmpty() && Code.uses(put.value, put.holder).isEmpty())) { tell(same); same.clear(); into = null; continue; }
      take(same, put.key);
    }
    tell(same);
  }
  private void take(Map<Object, List<Expression>> same, Expression key) { Object own = identity(key); if (own != null) same.computeIfAbsent(own, x -> new ArrayList<>()).add(key); }
  private void tell(Map<Object, List<Expression>> same) { for (List<Expression> keys : same.values()) if (keys.size() > 1) for (Expression key : keys) r.add("OverwrittenKey", key, "'" + r.text(Code.bare(key)) + "' stands here more than once: only one of the values stays"); }
  /** What tells one key from another: the value and type of a constant, a class, or a variable that never changes. */
  private Object identity(Expression e) {
    e = Code.bare(e); Object value = e.resolveConstantExpressionValue(); if (value != null) return List.of(value.getClass(), value);
    if (e instanceof TypeLiteral t) return t.getType().resolveBinding() == null ? null : t.getType().resolveBinding().getKey(); IVariableBinding v = Code.variable(e); if (v == null) return null; if (!v.isField()) return BugCode.isSettled(r, v) && (Modifier.isFinal(v.getModifiers()) || !BugCode.isLater(BugCode.declaration(r, v))) ? v.getKey() : null;
    boolean isHere = e instanceof SimpleName || e instanceof FieldAccess a && a.getExpression() instanceof ThisExpression || Modifier.isStatic(v.getModifiers()); return isHere && Modifier.isFinal(v.getModifiers()) ? v.getKey() : null;
  }
  private Put put(Statement s) {
    Expression e = Code.expression(s);
    if (e instanceof Assignment a) { if (a.getOperator() != Assignment.Operator.ASSIGN || !(a.getLeftHandSide() instanceof ArrayAccess x)) return null; return new Put("[]" + text(x.getArray()), holder(x.getArray()), x.getIndex(), a.getRightHandSide()); }
    if (e instanceof SuperMethodInvocation m) return put(m.getQualifier() == null ? "super" : text(m.getQualifier()) + ".super", null, m.getName().getIdentifier(), m.arguments(), Code.method(m));
    if (!(e instanceof MethodInvocation m)) return null; Expression on = Code.bare(m.getExpression()); return put(on == null || on instanceof ThisExpression ? "this" : text(on), on == null ? null : holder(on), m.getName().getIdentifier(), m.arguments(), Code.method(m));
  }
  private static Put put(String into, IVariableBinding holder, String name, List<?> arguments, IMethodBinding m) {
    if (m == null) return null; boolean map = name.equals("put") && arguments.size() == 2 && Code.isA(m.getDeclaringClass(), "java.util.Map"), set = name.equals("add") && arguments.size() == 1 && Code.isA(m.getDeclaringClass(), "java.util.Set");
    return map || set ? new Put((map ? "{}" : "()") + into, holder, (Expression) arguments.get(0), (Expression) arguments.get(arguments.size() - 1)) : null;
  }
  private String text(Expression e) { return Code.bare(e).toString().replaceAll("\\s+", " "); }
  /** The variable whose object is filled. */
  private static IVariableBinding holder(Expression e) { e = Code.bare(e); while (e instanceof ArrayAccess a) e = Code.bare(a.getArray()); return Code.variable(e); }
}
