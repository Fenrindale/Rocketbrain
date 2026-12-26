import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Collections that are only filled or only asked. Methods are known by the start of their names, which the user can change. */
final class StatementContents {
  private static final String ID = "MismatchedCollectionQueryUpdate", ASKS = "contains,copyInto,equals,forEach,get,hashCode,indexOf,iterator,lastIndexOf,parallelStream,peek,propertyNames,save,size,store,stream,toArray,toString,write", CHANGES = "add,clear,insert,load,merge,offer,poll,pop,push,put,remove,replace,retain,set,sort,take";
  private static final Set<String> VIEWS = Set.of("iterator", "listIterator", "subList", "keySet", "values", "entrySet", "headSet", "tailSet", "subSet", "descendingSet", "headMap", "tailMap", "subMap", "descendingMap", "navigableKeySet", "descendingKeySet", "reversed"),
    CALLS = Set.of("removeIf", "replaceAll", "sort", "merge"), EMPTYING = Set.of("remove", "removeAll", "retainAll", "removeIf", "sort", "replaceAll", "replace"), COPIES = Set.of("java.util.ArrayList", "java.util.LinkedList", "java.util.Vector", "java.util.ArrayDeque", "java.util.HashSet", "java.util.LinkedHashSet", "java.util.TreeSet", "java.util.HashMap", "java.util.LinkedHashMap", "java.util.TreeMap"),
    LOOKS = Set.of("max", "min", "frequency", "binarySearch", "unmodifiableList", "unmodifiableSet", "unmodifiableMap", "unmodifiableCollection", "unmodifiableSortedSet", "unmodifiableSortedMap", "unmodifiableNavigableSet", "unmodifiableNavigableMap", "nCopies", "singleton", "singletonList", "singletonMap");
  private final Report r; private final StatementEffects effects; private final String[] asks, changes;
  /** What the uses of one collection say: things go in, it is emptied or ordered, somebody looks at it, or it gets out of sight. */
  private static final class Seen { boolean filled, emptied, asked, away; }
  StatementContents(Report report, StatementEffects effects) { r = report; this.effects = effects; asks = r.value(ID + ".queryNames", ASKS).split("\\s*,\\s*"); changes = r.value(ID + ".updateNames", CHANGES).split("\\s*,\\s*"); }

  static boolean isMany(ITypeBinding t) { return Code.isA(t, "java.util.Collection") || Code.isA(t, "java.util.Map"); }
  private static boolean starts(String name, String[] all) { for (String one : all) if (!one.isEmpty() && name.startsWith(one)) return true; return false; }

  void look(ASTNode in, VariableDeclarationFragment f, IVariableBinding v) {
    if (in == null || !r.on(ID) || !isMany(v.getType()) || isIgnored(v.getType())) return; Seen seen = new Seen(); List<Expression> made = new ArrayList<>(); boolean known = f.getInitializer() == null || isMade(f.getInitializer(), seen, made), given = f.getInitializer() != null;
    if (!known && made.isEmpty()) return;
    for (SimpleName use : Code.uses(in, v)) {
      if (Code.isWritten(use)) { if (!known || !(Code.outmost(Code.reference(use)).getParent() instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || !isMade(a.getRightHandSide(), seen, made)) return; given = true; if (Code.isUsed(a)) follow(a, seen, 0); }
      else follow(Code.reference(use), seen, 0); if (seen.away) return;
    }
    if (!known) { if (!seen.asked) for (Expression one : made) r.add(ID, one, "This collection is made for '" + v.getName() + "', but nobody ever looks into it"); return; } if (!given && !v.isField()) return; String name = "'" + v.getName() + "'";
    if (seen.filled) { if (!seen.asked) r.add(ID, f.getName(), "Things are put into " + name + ", but nobody ever looks into it"); } else if (seen.emptied) r.add(ID, f.getName(), name + " is always empty, so there is nothing to change in it"); else if (seen.asked) r.add(ID, f.getName(), "Nothing is ever put into " + name + ", so there is nothing to find in it");
  }
  private boolean isIgnored(ITypeBinding t) { for (String name : r.value(ID + ".ignoredClasses", "").split("\\s*,\\s*")) if (!name.isEmpty() && Code.isA(t, name)) return true; return false; }

  /** Whether a value is a new collection in every case; the new ones among several cases are gathered. */
  private boolean isMade(Expression e, Seen seen, List<Expression> made) {
    e = Code.bare(e); if (e instanceof CastExpression c) return isMade(c.getExpression(), seen, made); if (e instanceof ConditionalExpression c) return isMade(c.getThenExpression(), seen, made) & isMade(c.getElseExpression(), seen, made);
    if (e instanceof SwitchExpression s) { boolean[] all = { true }; s.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement y) { all[0] &= isMade(y.getExpression(), seen, made); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } }); return all[0]; }
    if (Code.calls(e, "java.util.EnumSet", "noneOf")) return true; if (!(e instanceof ClassInstanceCreation c) || !isMany(Code.type(c))) return false;
    for (Object item : c.arguments()) { ITypeBinding given = Code.type((Expression) item); if (given == null || given.isArray()) return false; seen.filled |= isMany(given) || given.isNullType(); }
    seen.filled |= c.getAnonymousClassDeclaration() != null && isBusy(c.getAnonymousClassDeclaration()); made.add(c); return true;
  }
  /** Whether a class without a name does something to itself. */
  private boolean isBusy(AnonymousClassDeclaration n) {
    boolean[] busy = { false }; for (Object item : n.bodyDeclarations()) if (item instanceof Initializer) busy[0] = true; else if (item instanceof FieldDeclaration f) for (Object one : f.fragments()) busy[0] |= ((VariableDeclaration) one).getInitializer() != null; else ((ASTNode) item).accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation m) { busy[0] |= (m.getExpression() == null || m.getExpression() instanceof ThisExpression) && starts(m.getName().getIdentifier(), changes); return true; } }); return busy[0];
  }

  /** Where the collection goes, or a part of it that stands for the whole, or its iterator. */
  private void follow(Expression e, Seen seen, int depth) {
    if (depth > 30) { seen.away = true; return; } Expression at = (Expression) Code.outmost(e); ASTNode up = at.getParent();
    if (up instanceof MethodInvocation m) { if (m.getExpression() == at) called(m, e, seen, depth); else handed(m, m.arguments().indexOf(at), seen, depth); return; }
    if (up instanceof ExpressionStatement || up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression || up instanceof SynchronizedStatement) return; if (up instanceof CastExpression c) { follow(c, seen, depth + 1); return; } if (up instanceof ConditionalExpression c) { follow(c, seen, depth + 1); return; }
    if (up instanceof InfixExpression i) { seen.asked |= i.getOperator() == InfixExpression.Operator.PLUS; return; } if (up instanceof EnhancedForStatement || up instanceof Assignment a && a.getOperator() == Assignment.Operator.PLUS_ASSIGN) { seen.asked = true; return; }
    if (up instanceof ClassInstanceCreation c && COPIES.contains(Code.name(Code.type(c)))) { seen.asked = true; return; }
    if (up instanceof ExpressionMethodReference m) {
      String name = m.getName().getIdentifier(); boolean asks = starts(name, this.asks), changes = starts(name, this.changes); if (asks == changes) seen.away = true; else if (asks) seen.asked = true; else { seen.filled = true; IMethodBinding wanted = Code.single(Code.type(m)); seen.asked |= wanted == null || !Code.isPrimitive(wanted.getReturnType(), "void"); } return;
    }
    // A second name of the same thing.
    if (up instanceof VariableDeclarationFragment f && !(f.getParent() instanceof FieldDeclaration) && f.resolveBinding() != null && Code.body(f) != null) { for (SimpleName use : Code.uses(Code.body(f), f.resolveBinding())) { if (Code.isWritten(use)) seen.away = true; else follow(use, seen, depth + 1); if (seen.away) return; } return; }
    if (up instanceof LambdaExpression && !isUsed(at)) return; seen.away = true;
  }
  private static boolean isUsed(Expression e) { ASTNode at = Code.outmost(e); return Code.isUsed(e) && !StatementFlow.isAlone(e) && !(at.getParent() instanceof ForStatement f && f.getExpression() != at); }

  private void called(MethodInvocation m, Expression on, Seen seen, int depth) {
    String name = m.getName().getIdentifier(); boolean used = isUsed(m), empty = m.arguments().isEmpty(), isVoid = Code.isPrimitive(Code.type(m), "void");
    if (Code.isA(Code.type(on), "java.util.Iterator")) { if (name.equals("add")) seen.away = true; else { seen.asked = true; seen.emptied |= name.equals("remove") || name.equals("set"); } return; }
    if (VIEWS.contains(name)) { follow(m, seen, depth + 1); return; } if (name.equals("isEmpty")) { seen.asked = true; return; }
    if (starts(name, changes)) {
      // take() and poll(time) wait for others who share the queue.
      if (name.equals("take") || name.equals("poll") && !empty) { seen.away = true; return; } if (EMPTYING.contains(name) || name.equals("clear") && !Code.isA(Code.type(on), "java.util.Map")) seen.emptied = true; else seen.filled = true; seen.asked |= used || CALLS.contains(name) && !empty && isCallback((Expression) m.arguments().get(m.arguments().size() - 1)); return;
    }
    if (!starts(name, asks)) seen.away = true; else seen.asked |= used || isVoid || name.equals("toArray") && !empty;
  }
  /** Whether a function that a call gets may look at what is in the collection, and tell others. */
  private boolean isCallback(Expression e) { e = Code.bare(e); ITypeBinding t = Code.type(e); return e instanceof LambdaExpression l ? !effects.isPure(l.getBody()) : !(e instanceof MethodReference) && t != null && (t.isNullType() || Code.single(t) != null); }

  /** The collection is an argument of a call. */
  private void handed(MethodInvocation m, int at, Seen seen, int depth) {
    String name = m.getName().getIdentifier(); ITypeBinding in = m.resolveMethodBinding() == null ? null : m.resolveMethodBinding().getDeclaringClass(); boolean used = isUsed(m);
    if (Code.is(in, "java.util.Collections")) {
      if (at == 0 && Set.of("sort", "fill", "addAll", "replaceAll", "copy").contains(name)) { seen.filled = true; return; } if (LOOKS.contains(name) || name.equals("copy") || name.equals("addAll")) { seen.asked = true; return; }
      if (Set.of("disjoint", "indexOfSubList", "lastIndexOfSubList").contains(name)) { seen.asked |= used; seen.away |= !used; return; } if (at == 0 && (name.startsWith("synchronized") || name.startsWith("checked"))) { follow(m, seen, depth + 1); return; } seen.away = true; return;
    }
    boolean copied = Code.is(in, "java.util.List", "java.util.Set", "java.util.Map") && (name.equals("of") || name.equals("copyOf")), written = Code.is(in, "java.util.Objects") && Set.of("toString", "equals", "isNull", "nonNull").contains(name) || Code.is(in, "java.lang.String") && Set.of("valueOf", "format").contains(name);
    if (copied || written || isMany(in) && (Set.of("addAll", "containsAll", "removeAll", "putAll").contains(name) || name.equals("remove") && Code.isA(in, "java.util.Collection"))) seen.asked = true;
    // A harmless method can only look, and a number tells nobody where the collection is.
    else if (m.resolveMethodBinding() instanceof IMethodBinding b && b.getReturnType().isPrimitive() && (effects.declared(b) != null || Code.is(in, "java.lang.String")) && effects.isPure(b)) seen.asked = true; else seen.away = true;
  }
}
