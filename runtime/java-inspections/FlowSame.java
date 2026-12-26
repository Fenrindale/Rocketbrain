import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Whether two pieces of code mean the same, however each is written: "own" and "this.own", 16 and 0x10, "a < b" and "b > a". */
final class FlowSame {
  private static final Set<InfixExpression.Operator> SWAPPED = Set.of(InfixExpression.Operator.PLUS, InfixExpression.Operator.TIMES, InfixExpression.Operator.AND, InfixExpression.Operator.OR, InfixExpression.Operator.XOR, InfixExpression.Operator.EQUALS, InfixExpression.Operator.NOT_EQUALS);
  private static final Map<InfixExpression.Operator, InfixExpression.Operator> TURNED = Map.of(InfixExpression.Operator.LESS, InfixExpression.Operator.GREATER, InfixExpression.Operator.GREATER, InfixExpression.Operator.LESS, InfixExpression.Operator.LESS_EQUALS, InfixExpression.Operator.GREATER_EQUALS, InfixExpression.Operator.GREATER_EQUALS, InfixExpression.Operator.LESS_EQUALS);
  // The variables that the first piece declares, with those that stand in their place in the second.
  private final Map<IVariableBinding, IVariableBinding> twins = new HashMap<>(); private final boolean named;
  private FlowSame(boolean named) { this.named = named; }

  static boolean is(ASTNode a, ASTNode b) { return new FlowSame(false).same(a, b) && !(a instanceof Expression e && FlowCode.binds(e)); }
  /** Whether statements are the same one by one. A variable that the first ones declare has a twin in the others. */
  static boolean is(List<Statement> a, List<Statement> b) { FlowSame how = new FlowSame(false); if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!how.same(a.get(i), b.get(i))) return false; return true; }
  /** The same, but the parameters of two lambdas are always two things. */
  static boolean isExactly(ASTNode a, ASTNode b) { return new FlowSame(true).same(a, b); }
  /** Whether the two operands of an expression can change places. */
  static boolean isSwapped(InfixExpression e) { return SWAPPED.contains(e.getOperator()) && !e.hasExtendedOperands() && !FlowCode.is(e.getLeftOperand(), e.getOperator()) && !Code.isString(e); }
  static InfixExpression.Operator turned(InfixExpression.Operator o) { return TURNED.get(o); }

  private boolean same(ASTNode a, ASTNode b) {
    if (a instanceof Expression x) a = Code.bare(x); if (b instanceof Expression y) b = Code.bare(y); if (a instanceof Statement s) a = bare(s); if (b instanceof Statement s) b = bare(s); if (a == null || b == null) return a == b;
    if (a instanceof Expression x && b instanceof Expression y && Code.variable(x) != null && Code.variable(y) != null) return isSameVariable(x, y);
    if (a instanceof Type x && b instanceof Type y && x.resolveBinding() != null && y.resolveBinding() != null) return x.resolveBinding().isEqualTo(y.resolveBinding());
    if (a instanceof Name x && b instanceof Name y && x.resolveBinding() != null && y.resolveBinding() != null) return x.resolveBinding().isEqualTo(y.resolveBinding());
    if (a.getNodeType() != b.getNodeType()) return false; if (a instanceof NumberLiteral || a instanceof CharacterLiteral || a instanceof StringLiteral || a instanceof TextBlock) { Object x = ((Expression) a).resolveConstantExpressionValue(); return x == null ? Code.same(a, b) : x.equals(((Expression) b).resolveConstantExpressionValue()); }
    if (a instanceof InfixExpression x) return isSameChain(x, (InfixExpression) b); if (a instanceof MethodInvocation x) return isSameCall(x, (MethodInvocation) b); if (a instanceof LambdaExpression x) return isSameLambda(x, (LambdaExpression) b);
    if (a instanceof VariableDeclaration x) { IVariableBinding v = x.resolveBinding(), w = ((VariableDeclaration) b).resolveBinding(); if (v != null && w != null) twins.put(v, w); return v != null && w != null && v.getType().isEqualTo(w.getType()) && same(x.getInitializer(), ((VariableDeclaration) b).getInitializer()); }
    if (a instanceof AnonymousClassDeclaration || a instanceof AbstractTypeDeclaration) return Code.same(a, b); return isSameParts(a, b);
  }
  /** Compares everything that two nodes of one kind consist of. */
  private boolean isSameParts(ASTNode a, ASTNode b) {
    for (Object one : a.structuralPropertiesForType()) {
      StructuralPropertyDescriptor role = (StructuralPropertyDescriptor) one; Object x = a.getStructuralProperty(role), y = b.getStructuralProperty(role); if (role == ClassInstanceCreation.TYPE_ARGUMENTS_PROPERTY || role == SuperMethodInvocation.TYPE_ARGUMENTS_PROPERTY || role.getId().equals("modifiers")) continue;
      if (x instanceof List<?> p && y instanceof List<?> q) { if (p.size() != q.size()) return false; for (int i = 0; i < p.size(); i++) if (!same((ASTNode) p.get(i), (ASTNode) q.get(i))) return false; }
      else if (role.isChildProperty() ? !same((ASTNode) x, (ASTNode) y) : !java.util.Objects.equals(x, y)) return false;
    } return true;
  }
  /** "if (c) { a++; }" is the same as "if (c) a++;", and a label says nothing about what is done. */
  private static Statement bare(Statement s) { while (s instanceof LabeledStatement l) s = l.getBody(); return s instanceof Block b && b.statements().size() == 1 ? (Statement) b.statements().get(0) : s; }

  private boolean isSameVariable(Expression a, Expression b) {
    IVariableBinding v = Code.variable(a), w = Code.variable(b); if (twins.containsKey(v)) return twins.get(v).isEqualTo(w); if (!v.isEqualTo(w)) return false; if (!v.isField() || Modifier.isStatic(v.getModifiers())) return true;
    Expression x = owner(a), y = owner(b); return x == null || y == null ? x == y : same(x, y);
  }
  /** The object that a field belongs to, null for the one that the code belongs to itself. */
  private static Expression owner(Expression e) { Expression on = Code.bare(e instanceof QualifiedName n ? n.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null); return on instanceof ThisExpression ? null : on; }

  private boolean isSameChain(InfixExpression a, InfixExpression b) {
    List<Expression> x = FlowCode.operands(a), y = FlowCode.operands(b); if (x.size() != y.size()) return false;
    if (a.getOperator() == b.getOperator()) { boolean all = true; for (int i = 0; all && i < x.size(); i++) all = same(x.get(i), y.get(i)); return all || isSwapped(a) && same(x.get(0), y.get(1)) && same(x.get(1), y.get(0)); }
    return x.size() == 2 && TURNED.get(a.getOperator()) == b.getOperator() && same(x.get(0), y.get(1)) && same(x.get(1), y.get(0));
  }
  private boolean isSameCall(MethodInvocation a, MethodInvocation b) {
    IMethodBinding m = Code.method(a), n = Code.method(b); if (m == null || n == null) return Code.same(a, b); if (!m.isEqualTo(n) || a.arguments().size() != b.arguments().size()) return false; for (int i = 0; i < a.arguments().size(); i++) if (!same((ASTNode) a.arguments().get(i), (ASTNode) b.arguments().get(i))) return false;
    if (Modifier.isStatic(m.getModifiers())) return true; Expression x = Code.bare(a.getExpression()), y = Code.bare(b.getExpression()); if (x instanceof ThisExpression) x = null; if (y instanceof ThisExpression) y = null; return x == null || y == null ? x == y : same(x, y);
  }
  private boolean isSameLambda(LambdaExpression a, LambdaExpression b) {
    if (a.parameters().size() != b.parameters().size()) return false; if (!named) for (int i = 0; i < a.parameters().size(); i++) { IVariableBinding v = ((VariableDeclaration) a.parameters().get(i)).resolveBinding(), w = ((VariableDeclaration) b.parameters().get(i)).resolveBinding(); if (v == null || w == null) return false; twins.put(v, w); } return same(a.getBody(), b.getBody());
  }
}
