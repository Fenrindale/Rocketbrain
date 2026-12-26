import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Arrays that are only filled or only asked. */
final class BugArrays extends ASTVisitor {
  private static final Set<String> FILLS = Set.of("fill", "setAll", "parallelSetAll", "sort", "parallelSort", "parallelPrefix");
  private final Report r; private final Map<IVariableBinding, Uses> known = new LinkedHashMap<>();
  BugArrays(Report report) { r = report; }
  /** What happens to one array: a variable that goes elsewhere is lost, nobody knows what becomes of it. A variable that only gets arrays isn't even asked. */
  private static final class Uses { VariableDeclarationFragment made; boolean read, written, lost, asked; final List<Expression> values = new ArrayList<>(); }

  @Override public boolean visit(CompilationUnit n) { return r.on("MismatchedArrayReadWrite"); }
  @Override public boolean visit(VariableDeclarationFragment n) {
    IVariableBinding v = n.resolveBinding(); if (v == null || v.getType() == null || !v.getType().isArray() || n.getParent() instanceof LambdaExpression || v.isField() && !Modifier.isPrivate(v.getModifiers())) return true;
    Uses own = uses(v); own.made = n; if (n.getInitializer() != null) own.values.add(n.getInitializer()); return true;
  }
  private Uses uses(IVariableBinding v) { return known.computeIfAbsent(v.getVariableDeclaration(), x -> new Uses()); }
  @Override public boolean visit(SimpleName n) {
    if (!n.isDeclaration() && n.resolveBinding() instanceof IVariableBinding v && v.getType() != null && v.getType().isArray()) use(uses(v), Code.reference(n), v); return false;
  }
  @Override public void endVisit(CompilationUnit n) {
    for (Uses own : known.values()) {
      if (own.made == null || own.lost || !own.asked) continue; for (Expression value : own.values) own.written |= !isEmpty(value); if (own.read == own.written) continue; boolean fits = true; for (Expression value : own.values) fits &= own.written ? isOwn(value) : isEmpty(value); if (!fits) continue;
      r.add("MismatchedArrayReadWrite", own.made.getName(), "The array '" + own.made.getName().getIdentifier() + "' is " + (own.written ? "filled, but nothing ever reads it" : "read, but nothing ever fills it"));
    }
  }

  private void use(Uses own, Expression e, IVariableBinding v) {
    ASTNode at = Code.outmost(e); while (at.getParent() instanceof CastExpression c) at = Code.outmost(c); ASTNode up = at.getParent();
    if (up instanceof Assignment a && a.getLeftHandSide() == at && Code.outmost(a).getParent() instanceof ExpressionStatement) { own.values.add(a.getRightHandSide()); return; } own.asked = true;
    if (up instanceof ArrayAccess a && a.getArray() == at) { item(own, a, v); return; }
    if (up instanceof QualifiedName q && q.getQualifier() == at && q.getName().getIdentifier().equals("length") || up instanceof FieldAccess f && f.getExpression() == at) return;
    if (up instanceof EnhancedForStatement f && f.getExpression() == at) { own.read = true; return; }
    if (up instanceof MethodInvocation m) {
      if (m.getExpression() == at) { own.read |= m.getName().getIdentifier().equals("clone"); return; }
      IMethodBinding b = Code.method(m); String type = b == null ? "" : Code.name(b.getDeclaringClass()), name = m.getName().getIdentifier(); int number = m.arguments().indexOf(at);
      if (type.equals("java.util.Arrays") && b.getParameterTypes().length > number && b.getParameterTypes()[number].isArray() && (!b.isVarargs() || m.arguments().size() == 1)) { if (!FILLS.contains(name)) own.read = true; else if (number == 0) own.written = true; else own.lost = true; return; }
      if (type.equals("java.lang.System") && name.equals("arraycopy") && (number == 0 || number == 2)) { if (number == 0) own.read = true; else own.written = true; return; }
    }
    own.lost = true;
  }
  private static void item(Uses own, ArrayAccess a, IVariableBinding v) {
    ASTNode at = Code.outmost(a); while (at.getParent() instanceof ArrayAccess up && up.getArray() == at) at = Code.outmost(up); ASTNode up = at.getParent(); ITypeBinding type = Code.type((Expression) at);
    if (up instanceof Assignment s && s.getLeftHandSide() == at) { own.written = true; own.read |= s.getOperator() != Assignment.Operator.ASSIGN && Code.isUsed(s); return; }
    if (up instanceof PostfixExpression || up instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT)) { own.written = true; own.read |= Code.isUsed((Expression) up) && !(up.getParent() instanceof ForStatement f && f.getExpression() != up); return; }
    if (isForItself(at, v)) return; if (type == null || type.isArray()) own.lost = true; else own.read = true;
  }
  /** Whether a value is only computed into another place of the same array. */
  private static boolean isForItself(ASTNode n, IVariableBinding v) {
    for (ASTNode from = n, up = n.getParent(); up != null; from = up, up = up.getParent()) {
      if (up instanceof Assignment a) { if (a.getLeftHandSide() == from || Code.isUsed(a)) return false; Expression to = Code.bare(a.getLeftHandSide()); if (!(to instanceof ArrayAccess)) return false; while (to instanceof ArrayAccess x) to = Code.bare(x.getArray()); return v.isEqualTo(Code.variable(to)); }
      if (!(up instanceof InfixExpression || up instanceof ParenthesizedExpression || up instanceof ConditionalExpression || up instanceof CastExpression || up instanceof PrefixExpression p && p.getOperator() != PrefixExpression.Operator.INCREMENT && p.getOperator() != PrefixExpression.Operator.DECREMENT)) return false;
    }
    return false;
  }
  /** An array that is made here, or none: nobody else has it. */
  private static boolean isOwn(Expression e) {
    e = BugCode.inner(e); if (e instanceof ConditionalExpression c) return isOwn(c.getThenExpression()) && isOwn(c.getElseExpression());
    return isPlain(e) && (e instanceof ArrayCreation || e instanceof ArrayInitializer) || e instanceof NullLiteral || e instanceof MethodInvocation m && (m.getName().getIdentifier().equals("clone") && m.arguments().isEmpty() || Code.calls(m, "java.util.Arrays", "copyOf", "copyOfRange") || Code.calls(m, "java.util.Collection", "toArray"));
  }
  /** A value that nothing has to be computed for. The original looks no further at an array with other items. */
  private static boolean isPlain(Expression e) {
    e = BugCode.inner(e); if (e instanceof ConditionalExpression c) return isPlain(c.getThenExpression()) && isPlain(c.getElseExpression()); if (e instanceof ArrayCreation c) return c.getInitializer() == null || isPlain(c.getInitializer());
    if (e instanceof ArrayInitializer i) { for (Object item : i.expressions()) if (!isPlain((Expression) item)) return false; return true; }
    return BugCode.isReference(e) && !isPerhapsArray(Code.type(e)) || e instanceof ClassInstanceCreation || e instanceof MethodReference || e instanceof NullLiteral || e instanceof StringLiteral || e instanceof TextBlock || e instanceof CharacterLiteral || e instanceof NumberLiteral || e instanceof BooleanLiteral;
  }
  private static boolean isPerhapsArray(ITypeBinding t) { return t == null || t.isArray() || !t.isTypeVariable() && Code.is(t, "java.lang.Object"); }
  /** An array with nothing in it so far. */
  private static boolean isEmpty(Expression e) { return e instanceof ArrayCreation c ? c.getInitializer() == null || c.getInitializer().expressions().isEmpty() : e instanceof ArrayInitializer i && i.expressions().isEmpty(); }
}
