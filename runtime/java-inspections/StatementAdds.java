import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** A collection that is made empty and then filled from another one: List<T> all = new ArrayList<>(); all.addAll(other). */
final class StatementAdds {
  private static final String ID = "CollectionAddAllCanBeReplacedWithConstructor";
  /** Collections whose constructor does the same as addAll() behind it. A sorted one takes over the order of another sorted one. */
  private static final Set<String> SORTED = Set.of("java.util.TreeSet", "java.util.TreeMap", "java.util.concurrent.ConcurrentSkipListSet", "java.util.concurrent.ConcurrentSkipListMap"),
    PLAIN = Set.of("java.util.ArrayList", "java.util.LinkedList", "java.util.Vector", "java.util.HashSet", "java.util.LinkedHashSet", "java.util.ArrayDeque", "java.util.HashMap", "java.util.LinkedHashMap", "java.util.IdentityHashMap", "java.util.WeakHashMap", "java.util.Hashtable", "java.util.concurrent.ConcurrentHashMap", "java.util.concurrent.CopyOnWriteArrayList", "java.util.concurrent.CopyOnWriteArraySet",
      "java.util.concurrent.ConcurrentLinkedQueue", "java.util.concurrent.ConcurrentLinkedDeque", "java.util.concurrent.LinkedBlockingQueue", "java.util.concurrent.LinkedBlockingDeque", "java.util.concurrent.LinkedTransferQueue");
  private final StatementText t; private final Report r;
  StatementAdds(StatementText text) { t = text; r = text.r; }

  void look(ExpressionStatement n) {
    if (!r.on(ID) || !isFilling(n.getExpression())) return; MethodInvocation m = (MethodInvocation) n.getExpression(); IVariableBinding v = Code.variable(m.getExpression()); if (v == null || v.isField() || !(Code.bare(m.getExpression()) instanceof SimpleName)) return;
    if (isFilling(Code.expression(Code.after(n))) && StatementText.is(v, Code.variable(Code.receiver(Code.expression(Code.after(n)))))) return; ASTNode body = Code.body(n); if (body == null) return; List<SimpleName> uses = Code.uses(body, v);
    for (ASTNode at = n; ; ) {
      Statement before = at instanceof Statement s ? Code.before(s) : null; ClassInstanceCreation made = before == null ? null : made(before, v, uses);
      if (made != null) { if (!isTaken(made, (Expression) m.arguments().get(0))) return; Report.Problem p = r.add(ID, m.getName(), "The constructor of '" + made.getType() + "' can take what '" + m.getName() + "()' puts in"); replace(p, "Replace '" + m.getName() + "()' call with parametrized constructor call", n, m, before, made, v, uses); return; }
      if (before instanceof SwitchCase) return; if (before != null) { if (isUsed(uses, before.getStartPosition(), Code.end(before))) return; at = before; continue; }
      // Out of a branch that doesn't always run: what comes behind it still needs the empty collection.
      ASTNode up = at.getParent(); boolean sure = up instanceof Block || up instanceof SynchronizedStatement || up instanceof LabeledStatement || up instanceof TryStatement y && y.getFinally() == at; if (!sure && !(up instanceof IfStatement || up instanceof TryStatement || up instanceof CatchClause)) return;
      if (isUsed(uses, up.getStartPosition(), n.getStartPosition()) || !sure && isUsed(uses, Code.end(at), Integer.MAX_VALUE)) return; at = up;
    }
  }
  private static boolean isFilling(Expression e) { return e instanceof MethodInvocation m && m.arguments().size() == 1 && (Code.calls(m, "java.util.Collection", "addAll") || Code.calls(m, "java.util.Map", "putAll")); }
  private static boolean isUsed(List<SimpleName> uses, int from, int to) { for (SimpleName use : uses) if (use.getStartPosition() >= from && use.getStartPosition() < to) return true; return false; }
  /** The empty collection that a statement gives to the variable, when it does nothing else with it. */
  private static ClassInstanceCreation made(Statement s, IVariableBinding v, List<SimpleName> uses) {
    Expression value = null; if (s instanceof VariableDeclarationStatement d) { for (Object item : d.fragments()) if (item instanceof VariableDeclarationFragment f && StatementText.is(v, f.resolveBinding())) value = f.getInitializer(); } else if (Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && StatementText.is(v, Code.variable(a.getLeftHandSide()))) value = a.getRightHandSide();
    if (!(value instanceof ClassInstanceCreation c) || !c.arguments().isEmpty() || c.getAnonymousClassDeclaration() != null) return null; int count = 0; for (SimpleName use : uses) if (use.getStartPosition() >= s.getStartPosition() && use.getStartPosition() < Code.end(s)) count++; return count == (s instanceof ExpressionStatement ? 1 : 0) ? c : null;
  }
  private boolean isTaken(ClassInstanceCreation made, Expression from) { String name = Code.name(Code.type(made)); ITypeBinding given = Code.type(from); return PLAIN.contains(name) || List.of(r.value(ID + ".myCollectionClassesRequiringCapacity", "").split("\\s*,\\s*")).contains(name) || SORTED.contains(name) && given != null && !Code.isA(given, "java.util.SortedSet") && !Code.isA(given, "java.util.SortedMap"); }

  private void replace(Report.Problem p, String title, ExpressionStatement n, MethodInvocation m, Statement before, ClassInstanceCreation made, IVariableBinding v, List<SimpleName> uses) {
    Expression from = (Expression) m.arguments().get(0); if (isUsed(uses, from.getStartPosition(), Code.end(from))) return; String filled = t.edited(made.getStartPosition(), Code.end(made), List.of(new Report.Edit(Code.end(made) - 1, Code.end(made) - 1, r.text(r.text.indexOf('(', Code.end(m.getName())) + 1, Code.end(m) - 1)))), in = t.indent(before);
    if (before instanceof VariableDeclarationStatement d && d.getType().isVar() && made.getType() instanceof ParameterizedType type && type.typeArguments().isEmpty()) filled = "new " + t.type(Code.type(made), n) + "(" + t.text(from) + ")";
    if (!(before instanceof VariableDeclarationStatement d)) { gone(p, title, before, in, made); p.fix(title, n.getExpression(), v.getName() + " = " + filled); return; }
    VariableDeclarationFragment f = (VariableDeclarationFragment) made.getParent(); int last = 0; for (SimpleName use : uses) last = Math.max(last, use.getStartPosition());
    if (d.fragments().size() == 1 && StatementText.isListed(n) && last < Code.end(n.getParent())) { String words = r.text(d.getStartPosition(), made.getStartPosition()); gone(p, title, d, in, made, d.getStartPosition(), made.getStartPosition()); p.fix(title, n.getExpression(), words + filled); return; }
    if (d.getType().isVar()) return; p.fix(title, f.getExtraDimensions() > 0 ? Code.end((ASTNode) f.extraDimensions().get(f.getExtraDimensions() - 1)) : Code.end(f.getName()), Code.end(made), ""); p.fix(title, n.getExpression(), v.getName() + " = " + filled);
  }
  /** Takes a statement away whose code stands somewhere else then. */
  private void gone(Report.Problem p, String title, Statement s, String indent, ClassInstanceCreation made, int... stay) {
    int[] all = java.util.Arrays.copyOf(stay, stay.length + 2); all[stay.length] = made.getStartPosition(); all[stay.length + 1] = Code.end(made); String words = t.saved(s.getStartPosition(), Code.end(s), indent, all); t.leave(p, title, s, words);
  }
}
