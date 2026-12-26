import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** FuseStreamOperations: what is done with a collected list or set right after the stream could be the end of the stream itself. */
final class LayoutFuse {
  private static final String COLLECTORS = "java.util.stream.Collectors";
  private static final Set<String> NEW = Set.of("java.util.ArrayList", "java.util.LinkedList", "java.util.HashSet", "java.util.LinkedHashSet", "java.util.TreeSet", "java.util.Vector", "java.util.ArrayDeque", "java.util.concurrent.CopyOnWriteArrayList", "java.util.concurrent.CopyOnWriteArraySet", "java.util.concurrent.ConcurrentSkipListSet", "java.util.concurrent.ConcurrentLinkedQueue", "java.util.concurrent.ConcurrentLinkedDeque", "java.util.concurrent.LinkedBlockingQueue", "java.util.concurrent.LinkedBlockingDeque");
  private final Report r; private final LayoutHelp h; LayoutFuse(LayoutHelp help) { h = help; r = h.r; }

  /** What the values are collected in: a list, one of the sets, or something nothing more is known about. */
  private enum Kind { LIST, HASH, LINKED, TREE, OTHER }
  private static Kind kind(ITypeBinding t) { return Code.is(t, "java.util.ArrayList", "java.util.LinkedList") ? Kind.LIST : Code.is(t, "java.util.HashSet") ? Kind.HASH : Code.is(t, "java.util.LinkedHashSet") ? Kind.LINKED : Code.is(t, "java.util.TreeSet") ? Kind.TREE : Kind.OTHER; }
  /** Null for a collector whose result can't be changed or isn't a collection. */
  private static Kind collected(Expression whole) {
    if (!(Code.bare(whole) instanceof MethodInvocation m) || m.resolveMethodBinding() == null || !Code.is(m.resolveMethodBinding().getDeclaringClass(), COLLECTORS)) return null; String name = m.getName().getIdentifier(); if (name.equals("toList")) return Kind.LIST; if (name.equals("toSet")) return Kind.HASH; if (!name.equals("toCollection") || m.arguments().size() != 1) return null;
    Expression f = Code.bare((Expression) m.arguments().get(0)); if (f instanceof CreationReference c) return kind(c.getType().resolveBinding()); return f instanceof LambdaExpression l && LayoutCall.only(l) != null && Code.bare(LayoutCall.only(l)) instanceof ClassInstanceCreation c && c.arguments().isEmpty() && c.getAnonymousClassDeclaration() == null ? kind(Code.type(c)) : Kind.OTHER;
  }

  private Expression at; private Kind kind; private boolean isFixed, isSorted; private final List<String> names = new ArrayList<>(); private final List<ASTNode> kept = new ArrayList<>(); private final List<Statement> gone = new ArrayList<>(); private final StringBuilder steps = new StringBuilder(); private String end;
  void check(MethodInvocation n) {
    if (!n.getName().getIdentifier().equals("collect") || n.arguments().size() != 1 || n.getExpression() == null || n.resolveMethodBinding() == null || !Code.is(n.resolveMethodBinding().getDeclaringClass(), "java.util.stream.Stream")) return; kind = collected((Expression) n.arguments().get(0)); if (kind == null || !isPlain(place(n))) return;
    at = n; names.clear(); kept.clear(); gone.clear(); steps.setLength(0); end = null; isFixed = false; isSorted = false; kept.add(n.getExpression()); while (step()) { } if (names.isEmpty()) return;
    int last = names.size() - 1; String all = last == 0 ? names.get(0) : last == 1 ? names.get(0) + " and " + names.get(1) : String.join(", ", names.subList(0, last)) + ", and " + names.get(last), name = "Fuse " + all + " into the Stream API chain";
    Report.Problem p = r.add("FuseStreamOperations", n.getName(), "The stream can end with what is done with the collected values: " + all); if (isFixed) return;
    // The dot of the next call stands like the one of "collect".
    int from = Code.end(n.getExpression()), dot = h.find(".", from); String gap = h.isBlank(from, dot) ? r.text(from, dot) : ""; Statement then = around(at); String chain = r.text(n.getExpression()) + steps.toString().replace("\n", gap) + gap + (end != null ? end : ".collect(" + r.text((ASTNode) n.arguments().get(0)) + ")"); if (end == null) kept.add((ASTNode) n.arguments().get(0));
    List<Comment> lost = new ArrayList<>(); int[] stay = new int[kept.size() * 2]; for (int i = 0; i < kept.size(); i++) { stay[2 * i] = kept.get(i).getStartPosition(); stay[2 * i + 1] = Code.end(kept.get(i)); }
    for (Statement s : gone) lost.addAll(h.lost(s.getStartPosition(), Code.end(s), stay)); lost.addAll(h.lost(at.getStartPosition(), Code.end(at), stay)); h.before(p, name, then, lost); p.fix(name, at, chain); for (Statement s : gone) remove(p, name, s);
  }
  /** Goes on to what is done next with the value; false at the end. */
  private boolean step() {
    if (end != null && end.startsWith(".toArray")) return false; ASTNode up = at.getParent(), out = at; while (up instanceof ParenthesizedExpression) { out = up; up = up.getParent(); }
    if (up instanceof MethodInvocation m && m.getExpression() == out) return toArray(m); if (made(at)) return true; if (out != at || !(up instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof VariableDeclarationStatement s) || s.fragments().size() != 1 || f.resolveBinding() == null || isClosed()) return false;
    IVariableBinding v = f.resolveBinding(); Statement next = Code.after(s); while (gone.contains(next)) next = Code.after(next); if (next == null) return false; if (sort(next, v)) return true; List<SimpleName> uses = Code.uses(s.getParent(), v); uses.removeIf(u -> u.isDeclaration() || gone.stream().anyMatch(g -> u.getStartPosition() >= g.getStartPosition() && Code.end(u) <= Code.end(g))); if (uses.isEmpty()) return false;
    SimpleName use = uses.get(0); Statement in = around(use); if (in == null || in.getParent() != s.getParent() || !isPlain(in) || isInner(use, in)) return false; Expression held = at; at = use; ASTNode call = use; while (call.getParent() instanceof ParenthesizedExpression) call = call.getParent(); ASTNode whole = call.getParent();
    if (uses.stream().anyMatch(u -> u != use && !(whole instanceof MethodInvocation m && m.arguments().size() == 1 && u.getStartPosition() > Code.end(m.getName()) && Code.end(u) < Code.end(m)))) { at = held; return false; } if (in == next && made(use)) { gone.add(s); return true; } boolean isNear = true; for (Statement x = next; x != in && x != null; x = Code.after(x)) isNear &= x instanceof VariableDeclarationStatement || x instanceof ExpressionStatement || x instanceof TypeDeclarationStatement;
    if (isNear && call.getParent() instanceof MethodInvocation m && m.getExpression() == call && toArray(m)) { gone.add(s); return true; } at = held; return false;
  }
  /** Nothing goes on behind an unmodifiable collection. */
  private boolean isClosed() { return end != null && end.contains("toUnmodifiable"); }

  private boolean sort(Statement s, IVariableBinding v) {
    if (kind != Kind.LIST && kind != Kind.OTHER || !(s instanceof ExpressionStatement x) || !(x.getExpression() instanceof MethodInvocation m) || !m.getName().getIdentifier().equals("sort") || m.resolveMethodBinding() == null || m.getExpression() == null) return false; Expression order; ITypeBinding in = m.resolveMethodBinding().getDeclaringClass();
    if (Code.is(in, "java.util.Collections") && m.arguments().size() <= 2 && m.arguments().get(0) instanceof SimpleName n && v.isEqualTo(n.resolveBinding())) order = m.arguments().size() == 2 ? (Expression) m.arguments().get(1) : null; else if (Code.isA(in, "java.util.List") && m.arguments().size() == 1 && m.getExpression() instanceof SimpleName n && v.isEqualTo(n.resolveBinding())) order = (Expression) m.arguments().get(0); else return false;
    if (order != null && !Code.uses(order, v).isEmpty()) isFixed = true; steps.append("\n.sorted(").append(order == null || Code.isNull(order) ? "" : r.text(order)).append(")"); if (order != null) kept.add(order); names.add("'sort'"); gone.add(s); isSorted |= end == null; return true;
  }
  /** Values go on from a set without doubles, from a tree in their order. */
  private void leave(boolean isHash) { if (kind == Kind.TREE) steps.append("\n.distinct()\n.sorted()"); else if ((kind == Kind.HASH || kind == Kind.LINKED) && !isHash) steps.append("\n.distinct()"); }
  private boolean toArray(MethodInvocation m) {
    if (!m.getName().getIdentifier().equals("toArray") || kind == Kind.OTHER || isSorted || m.arguments().size() > 1) return false; String made = "";
    if (m.arguments().size() == 1) {
      if (!(m.arguments().get(0) instanceof ArrayCreation a) || a.getInitializer() != null || a.dimensions().size() != 1) return false; Expression size = Code.bare((Expression) a.dimensions().get(0)); boolean isSize = size instanceof MethodInvocation x && x.getName().getIdentifier().equals("size") && x.getExpression() instanceof SimpleName s && at instanceof SimpleName own && s.getIdentifier().equals(own.getIdentifier());
      if (!isSize && !Integer.valueOf(0).equals(size.resolveConstantExpressionValue())) return false; ITypeBinding t = Code.type(a); if (t == null) return false; made = r.text(a.getType().getElementType()) + "[]".repeat(t.getDimensions()) + "::new";
    }
    leave(false); names.add("'toArray'"); end = ".toArray(" + made + ")"; at = m; return true;
  }
  /** A collection made of the value, as what a variable begins with, gets or a method returns. */
  private boolean made(Expression value) {
    ASTNode up = value.getParent(); if (value instanceof SimpleName) while (up instanceof ParenthesizedExpression) up = up.getParent(); if (!(up instanceof Expression e)) return false; ITypeBinding wanted = wanted(e); if (wanted == null) return false;
    if (e instanceof MethodInvocation m && m.arguments().size() == 1 && m.resolveMethodBinding() != null && Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.util.Collections") && m.getName().getIdentifier().matches("unmodifiable(List|Set|Collection)")) {
      String name = m.getName().getIdentifier(); boolean isSet = kind == Kind.HASH; if (r.level < 10 || kind != Kind.LIST && !isSet || isClosed()) return false; names.add(name); end = ".collect(~java.util.stream.Collectors.toUnmodifiable" + (isSet ? "Set" : "List") + "())"; at = e; return true;
    }
    if (!(e instanceof ClassInstanceCreation c) || c.arguments().size() != 1 || c.getAnonymousClassDeclaration() != null || c.getExpression() != null || kind == Kind.OTHER || isSorted || isClosed()) return false; ITypeBinding t = Code.type(c); Kind next = kind(t); if (t == null || !NEW.contains(Code.name(t)) || next == Kind.TREE && kind == Kind.TREE) return false;
    leave(next == Kind.HASH); String type = LayoutTypes.text(t.getErasure(), c); boolean isOpen = !r.on("FuseStreamOperations.myStrictMode"); end = ".collect(~java.util.stream.Collectors." + (isOpen && Code.is(t, "java.util.ArrayList") && Code.is(wanted, "java.util.List", "java.util.Collection") ? "toList()" : isOpen && next == Kind.HASH && Code.is(wanted, "java.util.Set", "java.util.Collection") ? "toSet()" : "toCollection(" + type + "::new)") + ")";
    names.add(t.getErasure().getName()); kind = next; at = e; return true;
  }
  /** The type a value is needed in where it is assigned or returned; null at all other places. */
  private static ITypeBinding wanted(Expression e) {
    ASTNode up = e.getParent(); if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.fragments().size() == 1) return f.resolveBinding() == null ? null : f.resolveBinding().getType(); if (up instanceof Assignment a && a.getRightHandSide() == e && a.getOperator() == Assignment.Operator.ASSIGN) return Code.type(a.getLeftHandSide()); if (!(up instanceof ReturnStatement)) return null;
    while (up != null && !(up instanceof LambdaExpression) && !(up instanceof MethodDeclaration)) up = up.getParent(); IMethodBinding m = up instanceof LambdaExpression l ? l.resolveMethodBinding() : up instanceof MethodDeclaration d ? d.resolveBinding() : null; return m == null ? null : m.getReturnType();
  }
  /** The statement around code; null where a lambda or a class is in between. */
  private static Statement place(ASTNode n) { for (ASTNode up = n; up != null; up = up.getParent()) if (up instanceof Statement s) return s; else if (up instanceof LambdaExpression || up instanceof BodyDeclaration || up instanceof AnonymousClassDeclaration) return null; return null; }
  /** The statement around code, also when a lambda is in between. */
  private static Statement around(ASTNode n) { Statement s = null; for (ASTNode up = n; up != null && s == null; up = up.getParent()) if (up instanceof Statement x) s = x; return s; }
  private static boolean isInner(ASTNode n, Statement in) { for (ASTNode up = n; up != in; up = up.getParent()) if (up instanceof Statement || up instanceof AnonymousClassDeclaration) return true; return false; }
  private static boolean isPlain(Statement s) { return s != null && !(s.getParent() instanceof LabeledStatement) && (s instanceof ReturnStatement || s instanceof ExpressionStatement || s instanceof VariableDeclarationStatement || s instanceof YieldStatement y && y.isImplicit()); }
  private void remove(Report.Problem p, String name, Statement s) { int from = s.getStartPosition(), to = Code.end(s); if (h.startsLine(from) && h.endsLine(to)) { from = h.lineStart(from); to = r.text.indexOf('\n', to) < 0 ? r.text.length() : r.text.indexOf('\n', to) + 1; } else if (h.startsLine(from)) while (to < r.text.length() && r.text.charAt(to) == ' ') to++; else while (from > 0 && r.text.charAt(from - 1) == ' ') from--; p.fix(name, from, to, ""); }
}
