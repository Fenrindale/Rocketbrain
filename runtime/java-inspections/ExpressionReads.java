import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Whether a new list is only looked at. Then it doesn't matter that nobody can change it. */
final class ExpressionReads {
  private static final Set<String> READS = Set.of("get", "size", "isEmpty", "contains", "indexOf", "lastIndexOf", "forEach", "stream", "parallelStream", "toString", "hashCode", "getClass", "equals", "containsAll", "toArray", "getFirst", "getLast");
  private static final Set<String> STEPS = Set.of("hasNext", "next", "hasPrevious", "previous", "nextIndex", "previousIndex");
  // Methods that only read the list they are given.
  private static final Map<String, Set<String>> TAKERS = Map.of("java.util.Collections", Set.of("max", "min", "disjoint", "binarySearch"), "java.util.Collection", Set.of("addAll", "containsAll", "removeAll", "remove"));
  // These keep it, or give a part of it back: only a variable shows that the rest reads, too.
  private static final Map<String, Set<String>> KEEPERS = Map.of("java.lang.String", Set.of("valueOf", "format"), "java.util.List", Set.of("copyOf", "of"), "java.util.Set", Set.of("copyOf"), "java.util.Collections", Set.of("frequency", "unmodifiableList", "unmodifiableCollection"), "java.util.Objects", Set.of("equals", "toString", "isNull"), "java.lang.Object", Set.of("equals"), "java.util.Collection", Set.of("contains", "equals"), "java.util.Map", Set.of("containsKey"));
  private static final Set<String> COPIES = Set.of("java.util.ArrayList", "java.util.HashSet", "java.util.LinkedList", "java.util.TreeSet", "java.util.ArrayDeque", "java.util.LinkedHashSet", "java.util.Vector");
  private final Report r; private final ExpressionPurity purity;
  ExpressionReads(Report report, ExpressionPurity purity) { r = report; this.purity = purity; }

  boolean isRead(Expression made) { return isRead(made, false, new HashSet<>()); }
  /** held: a variable has the list. */
  private boolean isRead(Expression e, boolean held, Set<IVariableBinding> seen) {
    ASTNode at = Code.outmost(e), up = at.getParent();
    if (!ExpressionText.isUsed(e) || up instanceof InfixExpression || up instanceof InstanceofExpression || up instanceof SynchronizedStatement || up instanceof EnhancedForStatement) return true;
    if (up instanceof MethodInvocation m) return m.getExpression() == at ? isRead(m, held, m.getName().getIdentifier(), seen) : isTaken(m, held); if (up instanceof ExpressionMethodReference f) return held && READS.contains(f.getName().getIdentifier());
    if (up instanceof CastExpression c) return (held || Code.is(Code.type(c), "java.util.List", "java.util.Collection")) && isRead(c, held, seen); if (up instanceof ConditionalExpression c) return c.getExpression() != at && isRead(c, held, seen); if (up instanceof ClassInstanceCreation c) return held && COPIES.contains(Code.name(Code.type(c))) && c.getAnonymousClassDeclaration() == null;
    if (up instanceof VariableDeclarationFragment f && f.getInitializer() == at) return f.resolveBinding() != null && (!f.resolveBinding().isField() || Modifier.isPrivate(f.resolveBinding().getModifiers())) && isRead(f.resolveBinding(), f, null, held, seen);
    if (!(up instanceof Assignment a) || a.getRightHandSide() != at || a.getOperator() != Assignment.Operator.ASSIGN || !(a.getParent() instanceof ExpressionStatement) || !(Code.bare(a.getLeftHandSide()) instanceof SimpleName s) || !(s.resolveBinding() instanceof IVariableBinding v) || v.isField()) return false;
    return r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment f && isRead(v, f, s, held, seen);
  }
  /** Whether nobody changes what a variable holds, or gives it another value. */
  private boolean isRead(IVariableBinding v, VariableDeclarationFragment made, SimpleName now, boolean held, Set<IVariableBinding> seen) {
    if (!seen.add(v)) return true; ASTNode in = v.isField() ? r.unit : made.getParent() instanceof VariableDeclarationStatement s ? s.getParent() : made.getParent().getParent(); List<SimpleName> uses = Code.uses(in, v); if (uses.isEmpty()) return true;
    for (SimpleName use : uses) if (use != now && (Code.isWritten(use) || !isRead(Code.reference(use), true, seen))) return false; return true;
  }
  private boolean isRead(MethodInvocation call, boolean held, String name, Set<IVariableBinding> seen) {
    // A part of the list, or the list seen from its end, can change it as well.
    if (READS.contains(name)) return true; if (name.equals("subList") || name.equals("reversed")) return (Code.wanted(call) == null || Code.is(Code.wanted(call), "java.util.List", "java.util.Collection", "java.util.SequencedCollection")) && isRead(call, held, seen); if (!name.equals("iterator") && !(held && name.equals("listIterator"))) return false;
    ASTNode at = Code.outmost(call), up = at.getParent(); if (up instanceof MethodInvocation m && m.getExpression() == at) return STEPS.contains(m.getName().getIdentifier()); if (!held) return false; if (up instanceof ExpressionStatement) return true;
    if (!(up instanceof VariableDeclarationFragment f) || f.resolveBinding() == null || f.resolveBinding().isField()) return false; ASTNode in = f.getParent(); in = in instanceof VariableDeclarationStatement s ? s.getParent() : in.getParent();
    for (SimpleName use : Code.uses(in, f.resolveBinding())) if (!(Code.above(use) instanceof MethodInvocation m) || m.getExpression() != Code.outmost(use) || !STEPS.contains(m.getName().getIdentifier())) return false; return true;
  }
  private boolean isTaken(MethodInvocation m, boolean held) { return isOf(m, TAKERS) || held && (isOf(m, KEEPERS) || m.resolveMethodBinding() != null && m.resolveMethodBinding().getDeclaringClass().isFromSource() && purity.isPure(m.resolveMethodBinding())); }
  private static boolean isOf(MethodInvocation m, Map<String, Set<String>> all) { for (Map.Entry<String, Set<String>> one : all.entrySet()) if (one.getValue().contains(m.getName().getIdentifier()) && Code.calls(m, one.getKey(), m.getName().getIdentifier())) return true; return false; }
}
