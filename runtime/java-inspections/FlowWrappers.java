import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Local variables of a wrapper class that would do as well, or better, with a plain value. */
final class FlowWrappers {
  private static final String ID = "WrapperTypeMayBePrimitive", FIX = "Convert wrapper type to primitive"; private static final int NEVER = Integer.MIN_VALUE;
  // What a plain value can be asked for: by a method of the wrapper class, or by a cast.
  private static final Set<String> STATIC = Set.of("toString", "hashCode", "isNaN", "isInfinite"), VALUES = Set.of("intValue", "longValue", "shortValue", "byteValue", "floatValue", "doubleValue");
  private final Report r; FlowWrappers(Report report) { r = report; }

  void declare(ASTNode n, Type type, List<?> all) {
    ITypeBinding box = type.resolveBinding(); if (type.isVar() || !Code.isBox(box) || !(Code.around(n, BodyDeclaration.class) instanceof MethodDeclaration m) || m.isCompactConstructor() || !r.on(ID)) return; List<VariableDeclaration> plain = new ArrayList<>(); ASTNode in = n instanceof Statement ? n.getParent() : n.getParent().getParent(); boolean every = true;
    for (Object one : all) { VariableDeclaration v = (VariableDeclaration) one; boolean fits = v.getExtraDimensions() == 0 && isPlain(v, in, box); if (fits) { if (isWorth(v, in, box)) plain.add(v); } else every = false; } if (plain.isEmpty()) return;
    List<Object[]> edits = new ArrayList<>(); String name = Common.unboxed(box); for (Object one : all) every = every && convert((VariableDeclaration) one, in, box, name, edits);
    String names = "'" + String.join("', '", plain.stream().map(v -> v.getName().getIdentifier()).toList()) + "'"; Report.Problem p = r.add(ID, type, plain.size() == 1 ? "The variable " + names + " can hold a plain '" + name + "'" : "The variables " + names + " can hold plain '" + name + "' values"); if (!every) return; p.fix(FIX, type, name); for (Object[] e : edits) p.fix(FIX, (int) e[0], (int) e[1], (String) e[2]);
  }

  /** Whether each value that a variable gets can be a plain one: there always is a value, and nobody made the object on purpose. */
  private static boolean isPlain(VariableDeclaration v, ASTNode in, ITypeBinding box) {
    boolean set = v.getInitializer() != null; if (set && !isValue(v.getInitializer(), box)) return false; for (SimpleName use : Code.uses(in, v.resolveBinding())) if (Code.isSet(use)) { if (!isValue(((Assignment) Code.outmost(use).getParent()).getRightHandSide(), box)) return false; set = true; } return set;
  }
  private static boolean isValue(Expression e, ITypeBinding box) { return isPlain(e, box) || (Code.bare(e) instanceof SwitchExpression s ? FlowNulls.isEach(s, 0) : FlowNulls.isMade(e)); }
  private static boolean isPlain(Expression e, ITypeBinding box) { return Code.type(e) != null && Code.type(e).isPrimitive() && !(Code.bare(e) instanceof SwitchExpression) || isParsed(e, box); }
  /** Integer.valueOf("5") has a twin that gives an "int". */
  private static boolean isParsed(Expression e, ITypeBinding box) { return !Code.is(box, "java.lang.Character") && Code.calls(e, Code.name(box), "valueOf") && ((MethodInvocation) Code.bare(e)).arguments().size() == 1 && Code.isString(Code.argument(e, 0)); }

  /** Whether a plain value saves at least as many objects as it needs new ones. A place in a loop counts ten times. */
  private static boolean isWorth(VariableDeclaration v, ASTNode in, ITypeBinding box) {
    int sum = v.getInitializer() == null ? -1 : isPlain(v.getInitializer(), box) ? 0 : -2; boolean used = false; for (SimpleName use : Code.uses(in, v.resolveBinding())) {
      int weight = 1; boolean inner = false; for (ASTNode n = use; n != in; n = n.getParent()) { if (Code.isLoop(n.getParent())) weight = 10; inner |= n instanceof AnonymousClassDeclaration || n instanceof AbstractTypeDeclaration || n.getLocationInParent() == ClassInstanceCreation.ARGUMENTS_PROPERTY && ((ClassInstanceCreation) n.getParent()).getAnonymousClassDeclaration() != null; }
      if (inner) continue; int gain = gain(use, v.resolveBinding(), box); if (gain == NEVER) return false; sum += weight * gain; used = true;
    } return used && sum >= 0;
  }
  /** How many objects a plain value saves at one place, less those that it needs there. */
  private static int gain(SimpleName use, IVariableBinding v, ITypeBinding box) {
    ASTNode at = Code.outmost(use), up = at.getParent(); if (up instanceof Assignment a && a.getLeftHandSide() == at) return Code.isSet(use) ? isPlain(a.getRightHandSide(), box) ? 2 : 0 : Common.isPrimitive(a.getRightHandSide()) ? 3 : FlowNulls.isMade(a.getRightHandSide()) ? 1 : NEVER;
    if (at.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY) return isPossible((MethodInvocation) up) ? 0 : NEVER; if (up instanceof SynchronizedStatement) return NEVER; if (at != use) return 0;
    if (arguments(up).contains(at)) return Code.method(up) == null ? 0 : takesPrimitive(up, at) ? 1 : isAnother(up, at, box) ? NEVER : -1;
    if (up instanceof ReturnStatement back) return !(Code.body(back) instanceof MethodDeclaration m) ? 0 : m.resolveBinding() != null && m.resolveBinding().getReturnType().isPrimitive() ? 1 : -1;
    if (up instanceof Assignment a) return a.getOperator() == Assignment.Operator.ASSIGN || Code.isString(a) ? 0 : 1; return up instanceof InfixExpression i ? gain(i, use, v) : 0;
  }
  /** The same in "a + x + b" or "x == a". */
  private static int gain(InfixExpression e, Expression x, IVariableBinding v) {
    List<Expression> all = FlowCode.operands(e); int at = all.indexOf(x), rank = FlowCode.rank(e); if (at < 0) return 0; List<Expression> before = all.subList(0, at); Expression next = at + 1 < all.size() ? all.get(at + 1) : null; boolean sure = before.stream().allMatch(o -> Common.isPrimitive(o) || Code.variable(o) == v || FlowNulls.isMade(o));
    if (rank == FlowCode.EQUAL) return at == 0 ? next instanceof NullLiteral ? NEVER : 1 : sure || before.get(at - 1) instanceof NullLiteral ? 1 : NEVER; if (rank == FlowCode.COMPARE) return Common.isPrimitive(at == 0 ? next : before.get(0)) ? 1 : sure ? 0 : NEVER;
    if (before.stream().anyMatch(Code::isString)) return 0; if (!sure) return NEVER; return (at == 0 ? 0 : before.stream().anyMatch(o -> !Common.isPrimitive(o)) ? -1 : 1) + (next == null ? 0 : Common.isPrimitive(next) ? 1 : -1);
  }
  private static boolean isPossible(MethodInvocation m) { return m.arguments().isEmpty() && (STATIC.contains(m.getName().getIdentifier()) || VALUES.contains(m.getName().getIdentifier())); }
  private static List<?> arguments(ASTNode n) { return n instanceof MethodInvocation m ? m.arguments() : n instanceof ClassInstanceCreation c ? c.arguments() : n instanceof SuperMethodInvocation s ? s.arguments() : n instanceof ConstructorInvocation c ? c.arguments() : n instanceof SuperConstructorInvocation s ? s.arguments() : List.of(); }
  private static boolean takesPrimitive(ASTNode call, ASTNode given) { ITypeBinding[] all = Code.method(call).getParameterTypes(); int i = arguments(call).indexOf(given); return i < all.length && all[i].isPrimitive(); }
  /** Whether a plain value would choose another method: "println(int)" instead of "println(Object)". */
  private static boolean isAnother(ASTNode call, ASTNode given, ITypeBinding box) { IMethodBinding m = Code.method(call); return isAnother(m, m.getDeclaringClass(), arguments(call).indexOf(given), call.getAST().resolveWellKnownType(Common.unboxed(box))); }
  private static boolean isAnother(IMethodBinding m, ITypeBinding in, int i, ITypeBinding plain) {
    if (in == null || plain == null) return false; for (IMethodBinding other : in.getErasure().getDeclaredMethods()) if (other.getName().equals(m.getName()) && other.isConstructor() == m.isConstructor() && other.getParameterTypes().length == m.getParameterTypes().length && i < other.getParameterTypes().length && other.getParameterTypes()[i].isPrimitive() && plain.isAssignmentCompatible(other.getParameterTypes()[i])) return true;
    if (m.isConstructor()) return false; for (ITypeBinding up : in.getInterfaces()) if (isAnother(m, up, i, plain)) return true; return isAnother(m, in.getSuperclass(), i, plain);
  }

  /** The places where the object was used, written for a plain value. False when one of them can't be. */
  private boolean convert(VariableDeclaration v, ASTNode in, ITypeBinding box, String name, List<Object[]> edits) {
    if (v.getInitializer() != null && isParsed(v.getInitializer(), box)) edits.add(parsed(v.getInitializer(), box)); for (SimpleName use : Code.uses(in, v.resolveBinding())) {
      ASTNode at = Code.outmost(use), up = at.getParent(); if (Code.isSet(use)) { Expression value = ((Assignment) up).getRightHandSide(); if (isParsed(value, box)) edits.add(parsed(value, box)); continue; }
      if (up instanceof MethodInvocation m && m.getExpression() == at) {
        String own = m.getName().getIdentifier(); boolean value = VALUES.contains(own); if (!isPossible(m) || value && m.getParent() instanceof ExpressionStatement) return false; String text = value ? "(" + own.substring(0, own.length() - 5) + ") " + r.text(at) : box.getName() + "." + own + "(" + r.text(at) + ")"; edits.add(new Object[] { m.getStartPosition(), Code.end(m), FlowCode.wrapped(m, value ? FlowCode.CAST : 0, text) }); continue;
      }
      // Without the object another method would be called, a missing value would fail, or the code would not compile.
      if (arguments(up).contains(at) && (Code.method(up) == null || !takesPrimitive(up, at) && isAnother(up, at, box)) || up instanceof ConditionalExpression q && (Code.isBox(Code.type(q.getThenExpression() == at ? q.getElseExpression() : q.getThenExpression()))) || up instanceof SynchronizedStatement || up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression || up instanceof MethodReference || up instanceof InfixExpression i && FlowCode.rank(i) == FlowCode.EQUAL && FlowCode.operands(i).stream().anyMatch(o -> !Common.isPrimitive(o) && !Code.isBox(Code.type(o)))) return false;
      if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() || up instanceof SwitchStatement w && w.statements().stream().anyMatch(one -> one instanceof SwitchCase k && k.expressions().stream().anyMatch(e -> e instanceof Pattern || e instanceof NullLiteral))) return false;
    } return true;
  }
  private Object[] parsed(Expression e, ITypeBinding box) { MethodInvocation m = (MethodInvocation) Code.bare(e); String own = box.getName(); return new Object[] { m.getName().getStartPosition(), Code.end(m.getName()), "parse" + Map.of("Integer", "Int").getOrDefault(own, own) }; }
}
