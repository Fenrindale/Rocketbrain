import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Arrays whose elements stand in the code and that nobody changes later: "private static final int[] SIZES = { 3, 4 }". */
final class ValueArrays {
  private static final int MOST = 20; private final CompilationUnit unit; private final Map<IVariableBinding, Fixed> known = new HashMap<>();
  ValueArrays(CompilationUnit unit) { this.unit = unit; }
  /** What each element is; none of them for one that depends on something. isGiven: other code gets the array and could change it. */
  private record Fixed(List<ValueFact> all, boolean isGiven) {}

  /** What the elements of an array in a range of its indexes have in common, or null. now: what is known about one of them at this place. */
  ValueFact union(Expression array, ValueRange where, java.util.function.LongFunction<ValueFact> now) {
    Fixed f = fixed(array); if (f == null || f.all.isEmpty()) return null; long low = where == null ? 0 : Math.max(0, where.low()), high = where == null ? f.all.size() - 1 : Math.min(f.all.size() - 1, where.high()); ValueFact all = null;
    for (long i = low; i <= high; i++) { ValueFact one = f.all.get((int) i); if (one != null && f.isGiven) one = now.apply(i); if (one == null) return null; all = all == null ? one : all.join(one); } return all;
  }
  private Fixed fixed(Expression e) {
    e = Code.bare(e); if (e instanceof ArrayCreation) return facts(e, false); IVariableBinding v = e instanceof Name || e instanceof FieldAccess ? Code.variable(e) : null; if (v == null) return null; v = v.getVariableDeclaration(); if (!known.containsKey(v)) known.put(v, fixed(v)); return known.get(v);
  }
  private Fixed fixed(IVariableBinding v) {
    if (v.isField() && !(Modifier.isPrivate(v.getModifiers()) && Modifier.isStatic(v.getModifiers())) || !(unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d) || list(d.getInitializer()) == null) return null; boolean isGiven = false;
    for (SimpleName n : Code.uses(v.isField() ? unit : Code.around(d, BodyDeclaration.class), v)) {
      if (n == d.getName()) continue; if (Code.isWritten(n)) return null; ASTNode own = n; while (own.getParent() instanceof QualifiedName q && q.getName() == own || own.getParent() instanceof FieldAccess f && f.getName() == own) own = own.getParent(); ASTNode up = Code.above(own);
      if (up instanceof ArrayAccess a && Code.bare(a.getArray()) == own) { if (isChanged(a)) return null; } else isGiven |= !(up instanceof EnhancedForStatement) && !(up instanceof QualifiedName) && !(up instanceof FieldAccess);
    }
    return facts(d.getInitializer(), isGiven && !v.isField());
  }
  static boolean isChanged(ArrayAccess a) { ASTNode up = Code.above(a); return up instanceof Assignment x && Code.bare(x.getLeftHandSide()) == a || up instanceof PostfixExpression || up instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); }
  private static ArrayInitializer list(Expression e) { e = Code.bare(e); return e instanceof ArrayInitializer a ? a : e instanceof ArrayCreation c ? c.getInitializer() : null; }
  private static Fixed facts(Expression array, boolean isGiven) {
    ArrayInitializer list = list(array); if (list == null || list.expressions().size() > MOST) return null; ITypeBinding type = Code.type(array) == null ? null : Code.type(array).getComponentType(); List<ValueFact> all = new ArrayList<>(); for (Object o : list.expressions()) all.add(fact(Code.bare((Expression) o), type)); return new Fixed(all, isGiven);
  }
  private static ValueFact fact(Expression e, ITypeBinding type) {
    Object n = e.resolveConstantExpressionValue(); if (n instanceof Number x && Code.isFloating(type)) return ValueFact.real(x.doubleValue()); if (n != null && !(n instanceof String) && type != null && !type.isPrimitive() && !Code.isBox(type)) return null; return n != null ? ValueFact.ofConstant(n) : e instanceof NullLiteral ? ValueFact.NOTHING : ValueKnown.isThere(e) ? ValueFact.SOME : null;
  }
}
