import java.util.ArrayList;
import java.util.BitSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/**
 * The ways through the code of one method, initializer or lambda, as far as they matter for who reads and who writes a variable. Code that can't be reached has no part in it, and what a "finally"
 * does stands there once for every way that leads through it.
 */
final class ValueGraph {
  /** CALL: something may happen to every field. */
  enum Kind { STEP, DECLARE, READ, WRITE, CALL }
  static final class Node {
    final Kind kind; final IVariableBinding what; final ASTNode at; final int number, spot; final List<Node> next = new ArrayList<>(2);
    /** Ways that only matter for what may have a value already: an exception right behind a write. */
    final List<Node> late = new ArrayList<>(0); private boolean isLedTo;
    private Node(Kind kind, IVariableBinding what, ASTNode at, int number, int spot) { this.kind = kind; this.what = what; this.at = at; this.number = number; this.spot = spot; }
  }
  /** A try statement around the place that is built now. */
  private static final class Frame { final TryStatement statement; Node caught; boolean all; final Map<Object, Node> through = new HashMap<>(); Frame(TryStatement statement) { this.statement = statement; } }

  final List<Node> nodes = new ArrayList<>(); final Node entry, end, failed; private final Map<Object, Integer> numbers = new HashMap<>(); private final List<IVariableBinding> variables = new ArrayList<>(), holders = new ArrayList<>();
  final Set<IVariableBinding> read = new HashSet<>(); private Node now; private List<Frame> frames = new ArrayList<>(); private final Map<ASTNode, Node> breaks = new HashMap<>(), continues = new HashMap<>(); private final ITypeBinding owner; private final boolean making; /** An initializer: nobody asks whether its calls read the fields. */ private final boolean isBlock; private final ValueKnown known;
  private static final int MOST = 60_000; private boolean isFull;

  /** body: a block, or the expression of a lambda. given: what already has a value when it begins. owner: the class whose own methods can read and write every field. making: the body fills the fields of a new object that other classes don't know yet. */
  ValueGraph(ASTNode body, List<VariableDeclaration> given, ITypeBinding owner, boolean making, ValueKnown known) {
    this.making = making; this.known = known; isBlock = making && body.getParent() instanceof Initializer;
    this.owner = owner; entry = now = joint(); end = joint(); failed = joint();
    for (VariableDeclaration p : given) if (p.resolveBinding() != null) write(p.resolveBinding(), p);
    if (body instanceof Statement s) statement(s); else if (body instanceof Expression e) value(e); if (body != null && body.getParent() instanceof MethodDeclaration m && m.isCompactConstructor()) for (IVariableBinding v : List.copyOf(variables)) if (v.isParameter()) read(v, m); link(now, end);
  }
  /** Too much of it: nobody should draw conclusions. */
  boolean isFull() { return isFull; }

  private Node node(Kind kind, IVariableBinding what, ASTNode at, int spot) { Node n = new Node(kind, what, at, nodes.size(), spot); nodes.add(n); if (nodes.size() > MOST) isFull = true; return n; }
  private static void link(Node from, Node to) { if (from != null && to != null && !from.next.contains(to)) { from.next.add(to); to.isLedTo = true; } }
  private Node joint() { return node(Kind.STEP, null, null, -1); }
  private void add(Kind kind, IVariableBinding what, ASTNode at, int spot) { if (now == null || kind == Kind.CALL && isBlock) return; Node n = node(kind, what, at, spot); link(now, n); now = n; }
  /** A variable, a field of this object or class, or the field of an object that a local variable holds. */
  private int spot(IVariableBinding v, IVariableBinding of) { Object key = of == null ? v : List.of(v, of); Integer known = numbers.get(key); if (known == null) { numbers.put(key, known = variables.size()); variables.add(v); holders.add(of); } return known; }
  private void read(IVariableBinding v, ASTNode at) { read(v, null, at); }
  private void read(IVariableBinding v, IVariableBinding of, ASTNode at) { int spot = spot(v, of); if (now != null) read.add(v); add(Kind.READ, v, at, spot); }
  private void write(IVariableBinding v, ASTNode at) { write(v, null, at); }
  private void write(IVariableBinding v, IVariableBinding of, ASTNode at) { add(Kind.WRITE, v, at, spot(v, of)); if (now != null) for (Frame f : frames) if (f.caught != null) now.late.add(f.caught); }

  // ---- jumps
  /** Where a way goes that leaves the innermost frames down to a depth: through what their "finally" does. */
  private Node through(int depth, Object key, Node to) {
    for (int i = frames.size() - 1; i >= depth; i--) {
      Frame f = frames.get(i); if (f.statement.getFinally() == null) continue; Node known = f.through.get(key); if (known != null) return known; Node start = joint(); f.through.put(key, start);
      List<Frame> before = frames; Node here = now; frames = new ArrayList<>(before.subList(0, i)); now = start; statement(f.statement.getFinally()); if (now != null) link(now, through(depth, key, to)); frames = before; now = here; return start;
    }
    return to;
  }
  private int depthOf(ASTNode target) { int depth = 0; if (target == null) return 0; for (Frame f : frames) { boolean in = false; for (ASTNode up = f.statement; up != null; up = up.getParent()) if (up == target) { in = true; break; } if (in) break; depth++; } return depth; }
  private void leave(Node to, ASTNode target, boolean again) { if (now != null && to != null) link(now, through(depthOf(target), again ? to : target, to)); now = null; }
  /** An exception may come from here. */
  private void raise() {
    if (now == null) return;
    for (int i = frames.size() - 1; i >= 0; i--) {
      Frame f = frames.get(i); if (f.caught != null) { link(now, f.caught); if (f.all) return; }
      if (f.statement.getFinally() != null) { link(now, throughFailed(i)); return; }
    }
    link(now, failed);
  }
  private Node throughFailed(int i) {
    Frame f = frames.get(i); Node known = f.through.get("failed"); if (known != null) return known; Node start = joint(); f.through.put("failed", start);
    List<Frame> before = frames; Node here = now; frames = new ArrayList<>(before.subList(0, i)); now = start; statement(f.statement.getFinally()); raise(); frames = before; now = here; return start;
  }

  // ---- statements
  private void statements(List<?> all) { for (Object s : all) statement((Statement) s); }
  private void statement(Statement s) {
    if (s == null || isFull) return; if (!frames.isEmpty() && !(s instanceof Block)) raise();
    if (s instanceof Block b) statements(b.statements());
    else if (s instanceof ExpressionStatement e) value(e.getExpression());
    else if (s instanceof VariableDeclarationStatement v) for (Object f : v.fragments()) declare((VariableDeclaration) f);
    else if (s instanceof IfStatement i) { Node yes = joint(), no = joint(), after = joint(); condition(i.getExpression(), yes, no); reach(yes); statement(i.getThenStatement()); link(now, after); reach(no); statement(i.getElseStatement()); link(now, after); reach(after); }
    else if (s instanceof LabeledStatement l) { Node after = joint(); breaks.put(l, after); statement(l.getBody()); link(now, after); reach(after); }
    else if (s instanceof WhileStatement w) loop(w, List.of(), w.getExpression(), List.of(), w.getBody(), true);
    else if (s instanceof DoStatement d) loop(d, List.of(), d.getExpression(), List.of(), d.getBody(), false);
    else if (s instanceof ForStatement f) loop(f, f.initializers(), f.getExpression(), f.updaters(), f.getBody(), true);
    else if (s instanceof EnhancedForStatement e) {
      value(e.getExpression()); Node head = joint(), after = joint(); link(now, head); reach(head); breaks.put(e, after); continues.put(e, head); link(now, after);
      if (e.getParameter().resolveBinding() != null) write(e.getParameter().resolveBinding(), e.getParameter()); statement(e.getBody()); link(now, head); reach(after);
    }
    else if (s instanceof ReturnStatement r) { value(r.getExpression()); leave(end, null, false); }
    else if (s instanceof ThrowStatement t) { value(t.getExpression()); raise(); now = null; }
    else if (s instanceof YieldStatement y) { value(y.getExpression()); if (!isAlone(y)) { ASTNode in = Code.around(y, SwitchExpression.class); leave(breaks.get(in), in, false); } }
    else if (s instanceof BreakStatement b) { ASTNode in = target(b, b.getLabel(), false); leave(breaks.get(in), in, false); }
    else if (s instanceof ContinueStatement c) { ASTNode in = target(c, c.getLabel(), true); leave(continues.get(in), in, true); }
    else if (s instanceof SynchronizedStatement y) { value(y.getExpression()); add(Kind.CALL, null, y, -1); statement(y.getBody()); }
    else if (s instanceof AssertStatement a) { Node yes = joint(), no = joint(); link(now, yes); condition(a.getExpression(), yes, no); reach(no); value(a.getMessage()); raise(); reach(yes); }
    else if (s instanceof SwitchStatement w) choose(w, w.getExpression(), w.statements());
    else if (s instanceof TryStatement t) attempt(t);
    else if (s instanceof ConstructorInvocation c) { values(c.arguments()); called(c.resolveConstructorBinding(), c); }
    else if (s instanceof SuperConstructorInvocation c) { value(c.getExpression()); values(c.arguments()); raise(); }
    else if (s instanceof TypeDeclarationStatement d) inside(d);
  }
  /** Goes on at a joint: it only has a way on when one leads to it. */
  private void reach(Node joint) { now = joint.isLedTo ? joint : null; }
  /** A block of a switch is entered in its middle, so its variables begin with it. */
  private void begins(List<?> statements) { for (Object s : statements) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) if (((VariableDeclaration) f).resolveBinding() instanceof IVariableBinding v) declare(v, (ASTNode) f); }
  private void declare(IVariableBinding v, ASTNode at) { add(Kind.DECLARE, v, at, spot(v, null)); }
  /** "case 1 -> x = 3;" of a switch statement: the tree calls that a value for the switch, which has none. */
  static boolean isAlone(Statement s) { return s instanceof ExpressionStatement || s instanceof YieldStatement y && y.getParent() instanceof SwitchStatement; }
  static Expression alone(Statement s) { return s instanceof ExpressionStatement e ? e.getExpression() : s instanceof YieldStatement y && isAlone(y) ? y.getExpression() : null; }
  private void declare(VariableDeclaration v) {
    IVariableBinding own = v.resolveBinding(); if (v.getInitializer() == null) { if (own != null) declare(own, v); return; }
    value(v.getInitializer()); if (own != null) write(own, v);
  }
  static ASTNode target(Statement from, SimpleName label, boolean again) {
    for (ASTNode up = from.getParent(); up != null && !(up instanceof LambdaExpression) && !(up instanceof BodyDeclaration); up = up.getParent()) {
      if (label == null) { if (Code.isLoop(up) || !again && up instanceof SwitchStatement) return up; continue; }
      if (up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier())) { if (!again) return l; Statement in = l.getBody(); while (in instanceof LabeledStatement more) in = more.getBody(); return in; }
    }
    return null;
  }
  /** "i++" in the heads of loops that never go round: the only code that may stand though nothing leads to it. */
  final List<Expression> stopped = new ArrayList<>();
  private void loop(Statement s, List<?> first, Expression test, List<?> steps, Statement body, boolean before) {
    values(first); Node head = joint(), in = joint(), again = joint(), after = joint(); breaks.put(s, after); continues.put(s, again);
    if (before) { link(now, head); reach(head); if (test == null) link(now, in); else condition(test, in, after); reach(in); statement(body); link(now, again); reach(again); if (now == null && head.isLedTo) for (Object e : steps) stopped.add(Code.bare((Expression) e)); values(steps); link(now, head); }
    else { link(now, in); reach(in); statement(body); link(now, again); reach(again); condition(test, in, after); }
    reach(after);
  }
  private void choose(ASTNode s, Expression on, List<?> all) {
    value(on); begins(all); Node after = joint(), start = now; breaks.put(s, after); boolean open = true, whole = s instanceof SwitchExpression, rule = false; Node next = joint(); link(start, next); now = null;
    for (Object item : all) {
      if (item instanceof SwitchCase c) {
        Node body = joint(); link(now, body); if (c.isDefault()) open = false; Node from = next; reach(from);
        List<?> labels = c.expressions(); boolean guarded = false;
        for (Object label : labels) if (label instanceof CaseDefaultExpression) open = false; else if (label instanceof GuardedPattern g) { bind(g.getPattern()); Node no = joint(); condition(g.getExpression(), body, no); link(from, no); next = no; guarded = true; } else if (label instanceof Pattern p) { whole = true; bind(p); }
        if (!guarded) link(now, body); reach(body); rule = c.isSwitchLabeledRule(); continue;
      }
      statement((Statement) item); if (rule) { link(now, after); now = null; }
    }
    link(now, after); if (open && !whole) link(next, after); reach(after);
  }
  private void attempt(TryStatement t) {
    Frame f = new Frame(t); boolean caught = !t.catchClauses().isEmpty(); if (caught) f.caught = joint(); if (caught || t.getFinally() != null) frames.add(f); List<IVariableBinding> open = new ArrayList<>(); raise();
    for (Object c : t.catchClauses()) { ITypeBinding type = ((CatchClause) c).getException().getType().resolveBinding(); if (Code.is(type, "java.lang.Throwable")) f.all = true; }
    for (Object item : t.resources()) {
      if (item instanceof VariableDeclarationExpression d) { for (Object v : d.fragments()) { declare((VariableDeclaration) v); if (((VariableDeclaration) v).resolveBinding() != null) open.add(((VariableDeclaration) v).resolveBinding()); } } else value((Expression) item);
    }
    statement(t.getBody()); for (IVariableBinding v : open) read(v, t); if (!open.isEmpty()) raise(); Node after = joint(), rest = joint(); link(now, rest);
    if (caught) {
      Node start = f.caught; f.caught = null; f.all = false;
      for (Object item : t.catchClauses()) { CatchClause c = (CatchClause) item; reach(start); if (c.getException().resolveBinding() != null) write(c.getException().resolveBinding(), c.getException()); statement(c.getBody()); link(now, rest); }
    }
    if (caught || t.getFinally() != null) frames.remove(f); reach(rest); if (t.getFinally() != null) statement(t.getFinally()); link(now, after); reach(after);
  }

  // ---- expressions
  private void values(List<?> all) { for (Object e : all) value((Expression) e); }
  private void condition(Expression e, Node yes, Node no) {
    Expression in = Code.bare(e); if (now == null || isFull) return; Object known = in.resolveConstantExpressionValue(); if (known instanceof Boolean b) { link(now, b ? yes : no); return; }
    if (in instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { condition(p.getOperand(), no, yes); return; }
    if (in instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) {
      boolean and = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; List<Expression> parts = Common.parts(i);
      for (int k = 0; k < parts.size(); k++) { if (k == parts.size() - 1) { condition(parts.get(k), yes, no); return; } Node on = joint(); if (and) condition(parts.get(k), on, no); else condition(parts.get(k), yes, on); reach(on); }
    }
    if (in instanceof ConditionalExpression c) { Node a = joint(), b = joint(); condition(c.getExpression(), a, b); reach(a); condition(c.getThenExpression(), yes, no); reach(b); condition(c.getElseExpression(), yes, no); now = null; return; }
    if (in instanceof InstanceofExpression || in instanceof PatternInstanceofExpression) {
      value(in instanceof InstanceofExpression i ? i.getLeftOperand() : ((PatternInstanceofExpression) in).getLeftOperand()); link(now, no); if (in instanceof PatternInstanceofExpression p) bind(p.getPattern()); link(now, yes); return;
    }
    value(in); link(now, yes); link(now, no);
  }
  /** The variables a pattern gives a value to. */
  static List<VariableDeclaration> bound(Pattern p) {
    List<VariableDeclaration> all = new ArrayList<>(); if (p == null) return all;
    p.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v) all.add(v); } }); return all;
  }
  private void bind(Pattern p) { for (VariableDeclaration v : bound(p)) if (v.resolveBinding() != null) write(v.resolveBinding(), v); }
  private void value(Expression e) {
    if (e == null || isFull) return;
    if (e instanceof ParenthesizedExpression p) value(p.getExpression());
    else if (e instanceof SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v) read(v.getVariableDeclaration(), n); }
    else if (e instanceof QualifiedName || e instanceof FieldAccess) { value(of(e)); IVariableBinding v = own(e), of = holder(e); if (v != null) read(v, e); else if (of != null) read(Code.variable(e), of, e); else if (Code.variable(e) instanceof IVariableBinding f && Modifier.isStatic(f.getModifiers())) read(f, e); }
    else if (e instanceof SuperFieldAccess f) { if (f.resolveFieldBinding() != null) read(f.resolveFieldBinding().getVariableDeclaration(), f); }
    else if (e instanceof Assignment a) {
      Expression to = a.getLeftHandSide(); IVariableBinding v = own(to), of = holder(to); boolean plain = a.getOperator() == Assignment.Operator.ASSIGN; if (of != null) { value(of(to)); v = Code.variable(to); } else if (v == null) place(to);
      if (v != null && !plain) read(v, of, to); value(a.getRightHandSide()); if (v != null) write(v, of, a);
    }
    else if (e instanceof PostfixExpression p) step(p.getOperand(), p);
    else if (e instanceof PrefixExpression p) { if (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) step(p.getOperand(), p); else if (p.getOperator() == PrefixExpression.Operator.NOT) either(p); else value(p.getOperand()); }
    else if (e instanceof InfixExpression i) { if (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) either(i); else values(Common.parts(i)); }
    else if (e instanceof ConditionalExpression c) { Node yes = joint(), no = joint(), after = joint(); condition(c.getExpression(), yes, no); reach(yes); value(c.getThenExpression()); link(now, after); reach(no); value(c.getElseExpression()); link(now, after); reach(after); }
    else if (e instanceof PatternInstanceofExpression) either(e);
    else if (e instanceof InstanceofExpression i) value(i.getLeftOperand());
    else if (e instanceof MethodInvocation m) { value(m.getExpression()); values(m.arguments()); given(m.arguments(), m); called(m.resolveMethodBinding(), m); }
    else if (e instanceof SuperMethodInvocation m) { values(m.arguments()); given(m.arguments(), m); called(m.resolveMethodBinding(), m); }
    else if (e instanceof ClassInstanceCreation c) { value(c.getExpression()); values(c.arguments()); given(c.arguments(), c); if (c.getAnonymousClassDeclaration() != null) inside(c.getAnonymousClassDeclaration()); if (c.getAnonymousClassDeclaration() != null) raise(); else called(c.resolveConstructorBinding(), c); }
    // An array of one to three numbers, or of less than none, counts as a call that may look at the fields.
    else if (e instanceof ArrayCreation a) { values(a.dimensions()); value(a.getInitializer()); if (a.dimensions().size() == 1 && Code.type(a) != null && Code.type(a).getComponentType().isPrimitive() && ((Expression) a.dimensions().get(0)).resolveConstantExpressionValue() instanceof Integer n && n != 0 && n <= 3 && !making) add(Kind.CALL, null, a, -1); }
    else if (e instanceof ArrayInitializer a) values(a.expressions());
    else if (e instanceof ArrayAccess a) { value(a.getArray()); value(a.getIndex()); }
    else if (e instanceof CastExpression c) value(c.getExpression());
    else if (e instanceof VariableDeclarationExpression d) for (Object f : d.fragments()) declare((VariableDeclaration) f);
    else if (e instanceof LambdaExpression l) inside(l);
    else if (e instanceof ExpressionMethodReference r) value(r.getExpression());
    else if (e instanceof SwitchExpression s) choose(s, s.getExpression(), s.statements());
  }
  /** A condition whose result is only a value. */
  private void either(Expression e) { Node after = joint(); condition(e, after, after); reach(after); }
  private void step(Expression on, Expression whole) { IVariableBinding v = own(on), of = holder(on); if (of != null) { value(of(on)); v = Code.variable(on); } if (v == null) { place(on); return; } read(v, of, on); write(v, of, whole); }
  /** What is computed before a value is put into an element or a field of another object. */
  private void place(Expression e) {
    e = Code.bare(e); if (e instanceof ArrayAccess a) { value(a.getArray()); value(a.getIndex()); if (!making) add(Kind.CALL, null, a, -1); } else if (e instanceof FieldAccess f) { value(f.getExpression()); foreign(f.resolveFieldBinding(), f); } else if (e instanceof QualifiedName q) { value(q.getQualifier()); foreign(q.resolveBinding(), q); }
  }
  /** A variable, or a field of this object or class. */
  static IVariableBinding own(Expression e) {
    e = Code.bare(e); IVariableBinding v = Code.variable(e); if (v == null) return null;
    return e instanceof SimpleName || e instanceof SuperFieldAccess || Modifier.isStatic(v.getModifiers()) && !(of(e) instanceof Expression of && Code.variable(of) != null) || e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression ? v : null;
  }
  /** What stands before the name of a field. */
  private static Expression of(Expression e) { return Code.bare(e) instanceof QualifiedName q ? q.getQualifier() : Code.bare(e) instanceof FieldAccess f ? f.getExpression() : null; }
  /** The local variable with the object whose field this is. */
  private static IVariableBinding holder(Expression e) { IVariableBinding v = own(e) == null ? Code.variable(e) : null; return v != null && v.isField() && !Modifier.isStatic(v.getModifiers()) && v.getDeclaringClass() != null && Code.bare(of(e)) instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding of && !of.isField() ? of : null; }
  /** A write to a field of another object: what the fields hold is not certain any more. */
  private void foreign(IBinding b, ASTNode at) { if (b instanceof IVariableBinding v && v.isField() && v.getDeclaringClass() != null) { if (making) read(v.getVariableDeclaration(), at); else add(Kind.CALL, null, at, -1); } }
  /** Who gets the new object can look at its fields. */
  private void given(List<?> arguments, ASTNode at) { if (making && arguments.stream().anyMatch(a -> Code.bare((Expression) a) instanceof ThisExpression)) add(Kind.CALL, null, at, -1); }
  /** A call can do anything with the fields when it does more than give a value. While an object is made, only its own methods know it. */
  private void called(IMethodBinding m, ASTNode at) {
    raise(); if (making) { if (m != null && !m.isConstructor() && !Modifier.isStatic(m.getModifiers()) && m.getDeclaringClass() != null && owner != null && owner.getErasure().isEqualTo(m.getDeclaringClass().getErasure())) add(Kind.CALL, null, at, -1); return; }
    if (m == null || !known.isCalm(m)) add(Kind.CALL, null, at, -1); else if (!m.isConstructor() && ((CompilationUnit) at.getRoot()).findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration d) d.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && v.isField()) read(v.getVariableDeclaration(), at); return false; } });
  }
  /** The body of a lambda or a class runs later: which variables it reads is needed from here on. Fields only matter while an object is made. */
  private void inside(ASTNode body) {
    if (now == null || body == null) return; Set<IVariableBinding> seen = new HashSet<>();
    body.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (!n.isDeclaration() && n.resolveBinding() instanceof IVariableBinding v && (!Code.isSet(n) || v.isField()) && (making || !v.isField()) && seen.add(v.getVariableDeclaration())) read(v.getVariableDeclaration(), n); else if (n.resolveBinding() == null) for (IVariableBinding v : List.copyOf(variables)) if (v.getName().equals(n.getIdentifier())) read(v, n); return false; } });
  }

  // ---- questions
  /** For every node: the variables whose value somebody may still read behind it. lost: fields that the code behind the end replaces. */
  BitSet[] needed(java.util.function.Predicate<IVariableBinding> lost) {
    BitSet[] in = new BitSet[nodes.size()], out = new BitSet[nodes.size()]; BitSet all = new BitSet(); for (int i = 0; i < variables.size(); i++) if (variables.get(i).isField()) all.set(i);
    for (int i = 0; i < in.length; i++) { in[i] = new BitSet(); out[i] = new BitSet(); } for (int i = all.nextSetBit(0); i >= 0; i = all.nextSetBit(i + 1)) if (!lost.test(variables.get(i))) out[end.number].set(i);
    // Before an exception that leaves the code nobody looks at the fields.
    BitSet failing = new BitSet(); if (end.isLedTo) { failing.set(0, nodes.size()); for (boolean more = true; more; ) { more = false; for (int i = nodes.size() - 1; i >= 0; i--) if (failing.get(i) && (i == end.number || nodes.get(i).next.stream().anyMatch(n -> !failing.get(n.number)))) { failing.clear(i); more = true; } } }
    boolean again = true; while (again) {
      again = false;
      for (int i = nodes.size() - 1; i >= 0; i--) {
        Node n = nodes.get(i); BitSet behind = out[i]; for (Node next : n.next) behind.or(in[next.number]); BitSet before = (BitSet) behind.clone();
        if (n.kind == Kind.READ) before.set(n.spot); else if (n.kind != Kind.STEP) { boolean isNoted = n.kind == Kind.CALL || !making && n.what.isField(); if (isNoted && !failing.get(i)) before.or(all); if (n.spot >= 0) before.clear(n.spot); }
        if (!before.equals(in[i])) { in[i] = before; again = true; }
      }
    }
    return out;
  }
  /** Whether the code always gives a field another value before anyone can read it, or never ends well. */
  boolean isReplaced(IVariableBinding v) { if (isFull) return false; if (!numbers.containsKey(v)) return !end.isLedTo; if (before == null) before = needed(field -> false); return !before[entry.number].get(numbers.get(v)); }
  private BitSet[] before;
  /** Whether a way leads from a node to another mention of its variable, outside a part of the code. onlyWrites: to another value for it. */
  boolean goesOn(Node from, ASTNode outside, boolean onlyWrites) {
    BitSet seen = new BitSet(); List<Node> open = new ArrayList<>(from.next);
    while (!open.isEmpty()) { Node n = open.remove(open.size() - 1); if (seen.get(n.number)) continue; seen.set(n.number); boolean own = n.spot == from.spot; if (own && (n.kind == Kind.DECLARE || n.at instanceof VariableDeclaration)) continue; if (n.kind == Kind.WRITE && n.what == holders.get(from.spot)) continue; if (own && (n.kind == Kind.WRITE || !onlyWrites) && (outside == null || !Common.isIn(n.at, outside))) return true; open.addAll(n.next); }
    return false;
  }
  /** Whether an assignment always finds the value of the declaration, and the variable gets another one somewhere else too. */
  static boolean isFirst(Assignment a, IVariableBinding v) {
    ASTNode body = a; while (!(body.getParent() instanceof LambdaExpression) && !(body.getParent() instanceof BodyDeclaration)) body = body.getParent(); ValueGraph graph = new ValueGraph(body, List.of(), null, true, null); BitSet seen = new BitSet(); List<Node> open = new ArrayList<>(); boolean isAlone = true;
    for (Node n : graph.nodes) if (n.kind == Kind.WRITE && v.isEqualTo(n.what) && !(n.at instanceof VariableDeclaration)) { isAlone &= n.at == a; open.addAll(n.next); }
    while (!open.isEmpty()) { Node n = open.remove(open.size() - 1); if (n.at == a && n.kind == Kind.WRITE) return false; if (seen.get(n.number) || v.isEqualTo(n.what) && (n.kind == Kind.DECLARE || n.at instanceof VariableDeclaration)) continue; seen.set(n.number); open.addAll(n.next); } return !isAlone;
  }
  /** The nodes that some way from the beginning leads to. isLate: also behind an exception right after a write. */
  BitSet reached(boolean isLate) {
    BitSet found = new BitSet(); List<Node> open = new ArrayList<>(List.of(entry)); found.set(entry.number);
    while (!open.isEmpty()) { Node n = open.remove(open.size() - 1); for (List<Node> ways : isLate ? List.of(n.next, n.late) : List.of(n.next)) for (Node next : ways) if (!found.get(next.number)) { found.set(next.number); open.add(next); } } return found;
  }
  /** The variables that get a value where they may already have one. */
  Set<IVariableBinding> written() {
    BitSet[] in = new BitSet[nodes.size()]; for (int i = 0; i < in.length; i++) in[i] = new BitSet(); BitSet reached = reached(true), waiting = (BitSet) reached.clone(); Set<IVariableBinding> found = new HashSet<>();
    for (int i = waiting.nextSetBit(0); i >= 0; i = waiting.nextSetBit(0)) {
      waiting.clear(i); Node n = nodes.get(i); BitSet out = (BitSet) in[i].clone(); if (n.kind == Kind.WRITE) { if (out.get(n.spot) && !(n.at instanceof VariableDeclaration)) found.add(n.what); out.set(n.spot); } else if (n.kind == Kind.DECLARE) out.clear(n.spot);
      for (List<Node> ways : List.of(n.next, n.late)) for (Node next : ways) { BitSet own = in[next.number]; int size = own.cardinality(); own.or(out); if (own.cardinality() != size) waiting.set(next.number); }
    }
    return found;
  }
}
