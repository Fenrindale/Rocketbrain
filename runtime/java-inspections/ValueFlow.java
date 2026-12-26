import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import org.eclipse.jdt.core.dom.*;

/** Walks through the code of a method with everything that is known about its values, on every way it can take, and tells the findings what it sees. */
final class ValueFlow {
  /** The code is too long to look at all its ways. */
  static final class TooMuch extends RuntimeException { TooMuch() { super(null, null, false, false); } }
  private static final int MOST_STATES = 64, MOST_ROUNDS = 40; static final ValueItem NULL = new ValueItem(ValueFact.NOTHING);
  private static final int MOST_WORK = 60000; private int left = MOST_WORK; private final CompilationUnit unit; private final ValueKnown known; private final ValueFindings found;
  private final List<ValuePlace> places = new ArrayList<>(); private final Map<List<Object>, ValuePlace> byKey = new HashMap<>(); private final Map<IVariableBinding, Integer> last = new HashMap<>(); private final Map<IVariableBinding, ASTNode> declared = new HashMap<>(); private final Set<IVariableBinding> counted = new HashSet<>();
  /** Whether code behind "assert" may rely on it. */
  private final boolean isAsserting; private ITypeBinding owner; private final ValueResults results; private final ValueFunctions functions;
  ValueFlow(CompilationUnit unit, ValueKnown known, ValueFindings found, boolean isAsserting) { this.unit = unit; this.known = known; this.found = found; this.isAsserting = isAsserting; functions = new ValueFunctions(known, found); found.fixes.functions = functions; results = new ValueResults(this, known, found, functions); }

  // ---- places
  private ValuePlace place(ValuePlace.Kind kind, Object what, ValuePlace of, ITypeBinding type, ValueFact usual, boolean isFixed) {
    List<Object> key = java.util.Arrays.asList(kind, what, of); ValuePlace p = byKey.get(key); if (p == null) { p = new ValuePlace(places.size(), kind, what, of, type, usual, isFixed); places.add(p); byKey.put(key, p); } return p;
  }
  private ValuePlace local(IVariableBinding v) { v = v.getVariableDeclaration(); return place(ValuePlace.Kind.LOCAL, v, null, v.getType(), ValueFact.of(v.getType()), true); }
  /** "this" of the innermost class around a node that has a member, or of a named class. */
  private ValuePlace self(ASTNode at, ITypeBinding owner) {
    ITypeBinding first = null; for (ASTNode up = at; up != null; up = up.getParent()) { ITypeBinding t = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (t == null) continue; if (first == null) first = t; if (owner == null || ValueFact.isKind(t, owner)) { first = t; break; } }
    return place(ValuePlace.Kind.THIS, first == null ? "" : first.getKey(), null, first, first == null ? ValueFact.SOME : ValueFact.SOME.typed(first, false), true);
  }
  /** What the accessor of a record says about its field: that counts for all records but the own one. */
  private ValueFact.There accessed(IVariableBinding v) { for (IMethodBinding m : v.getDeclaringClass().getDeclaredMethods()) if (m.getParameterTypes().length == 0 && m.getName().equals(v.getName())) return known.gives(m); return ValueFact.There.OPEN; }
  private ValuePlace field(IVariableBinding v, ValuePlace of) {
    v = v.getVariableDeclaration(); if (Modifier.isVolatile(v.getModifiers()) || v.getDeclaringClass() == null) return null; boolean isFinal = Modifier.isFinal(v.getModifiers()), isStatic = Modifier.isStatic(v.getModifiers()); ValueFact usual = known.born.field(v, isEarly, owner);
    if (usual.there == ValueFact.There.OPEN && v.getDeclaringClass().isRecord() && of != null && of.kind != ValuePlace.Kind.THIS) usual = usual.there(accessed(v)); return place(ValuePlace.Kind.FIELD, v, isStatic ? null : of, v.getType(), usual, isFinal && (isStatic || of == null || of.isFixed));
  }
  ValuePlace size(ValuePlace of) { while (of.kind == ValuePlace.Kind.VIEW) of = of.of; return place(ValuePlace.Kind.SIZE, "", of, null, ValueFact.of(ValueRange.COUNT), of.isFixed && ValueState.hasFixedSize(of.type)); }
  /** What a method gives that changes nothing and has no parameters: the same again, until something changes. */
  List<ValueWay> kept(String name, IMethodBinding m, ValueItem on, ValueState s, ValueFact usual, ValueFact f) {
    if (on != null && on.place() == null || Code.name(m.getDeclaringClass()).startsWith("java.util.concurrent.") || on == null && Code.name(m.getDeclaringClass()).startsWith("java.")) return just(s, f); ValuePlace of = on == null ? null : on.place(), p = place(ValuePlace.Kind.RESULT, name, of, m.getReturnType(), usual, of != null && of.isFixed && (m.getDeclaringClass().isRecord() || Code.is(m.getDeclaringClass(), "java.lang.String", "java.lang.Class", "java.util.Optional", "java.io.File"))); if (p.of != null && m.getDeclaringClass().isRecord()) s = s.shared(p); if (f.there == ValueFact.There.MAYBE && s.fact(p).there == ValueFact.There.OPEN) f = f.there(ValueFact.There.OPEN); ValueState n = s.learn(new ValueItem(p, null), f); return n == null ? List.of() : List.of(new ValueWay(n, new ValueItem(p, null)));
  }
  /** The value of an Optional. */
  ValuePlace content(ValuePlace of, ITypeBinding type) { return place(ValuePlace.Kind.RESULT, "get", of, type, ValueFact.of(type).there(ValueFact.There.YES), of.isFixed); }
  /** Something with as many things in it as another place. */
  ValueItem view(ValuePlace of, String how, ITypeBinding type) { return new ValueItem(place(ValuePlace.Kind.VIEW, how, of, type, ValueFact.SOME.typed(type, false).frozen(how.startsWith("unmodifiable")), false), null); }
  /** The length of a text or an array, the number of things in a collection. */
  ValueItem sizeOf(ValueItem v, ValueState s) { ValueFact f = s.fact(v); if (v.place() != null) { ValuePlace p = size(v.place()); return new ValueItem(p, s.fact(p)); } return new ValueItem(ValueFact.of(f.size == null ? ValueRange.COUNT : f.size)); }

  // ---- one body of code
  private final class Frame { final TryStatement t; boolean isOpen = true; final Map<CatchClause, List<ValueState>> thrown = new HashMap<>(); List<ValueState> escaped = new ArrayList<>(); final List<Leave> leaves = new ArrayList<>(); Frame(TryStatement t) { this.t = t; } }
  private record Leave(ASTNode target, Map<ASTNode, List<ValueWay>> into, List<ValueWay> all) {}
  private Deque<Frame> frames = new ArrayDeque<>(); private final Map<ASTNode, List<ValueWay>> breaks = new HashMap<>(), nexts = new HashMap<>(); private Map<ASTNode, List<ValueWay>> returns = new HashMap<>(); private ASTNode body; /** Whether a constructor or an initializer runs. */ private boolean isBorn;

  /** Runs the code of a method. */
  void run(ASTNode code, List<?> parameters, IMethodBinding m) { start(code, () -> { enter(code, List.of(with(parameters, m, new ValueState()))); found.done(code); }); }
  /** Whether a method can only fail when one of its parameters is null. Nothing is reported. */
  boolean needs(MethodDeclaration m, int parameter) { if (!ends(m, -1)) return false; usual.removeAll(good); isNeeding = true; return !ends(m, parameter); }
  /** Places that fail with every value of the parameters: they don't count. good: places that some way passes. */
  private final Set<ASTNode> usual = new HashSet<>(), good = new HashSet<>(); private boolean isNeeding;
  /** Whether a way ends at a place where something is null. */
  private boolean ends(ASTNode at, boolean isNull, ValueState s) { if (isNeeding) return isNull && !usual.contains(at); (isNull && !s.isShaky ? usual : good).add(at); found.given(at, isNull && s.isShaky && s.cast == null); return isNull && s.isShaky; }
  private boolean ends(MethodDeclaration m, int none) {
    boolean[] ends = { true }; start(m.getBody(), () -> { ValueState s = with(m.parameters(), m.resolveBinding(), new ValueState()); if (none >= 0) s = s.write(local(((VariableDeclaration) m.parameters().get(none)).resolveBinding()), NULL).shaky(); ends[0] = !enter(m.getBody(), List.of(s)).isEmpty(); }); return ends[0];
  }
  /** Runs what makes a class and its objects: initializers and constructors. */
  void run(AbstractTypeDeclaration t) { start(t, () -> born(t, t.resolveBinding(), t.bodyDeclarations(), new ValueState(), true)); }
  /** The fields that are not set yet may be seen. */
  private boolean isEarly;
  private void start(ASTNode code, Runnable run) {
    isEarly = code instanceof AbstractTypeDeclaration || known.born.isEarly(code);
    List<ValuePlace> before = ValueState.BY_NUMBER.get(); ValueState.BY_NUMBER.set(places); for (ASTNode up = code; up != null && owner == null; up = up.getParent()) owner = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null;
    try { prepare(code); run.run(); } catch (TooMuch e) { found.forget(); } finally { ValueState.BY_NUMBER.set(before); }
  }
  private ValueState with(List<?> parameters, IMethodBinding m, ValueState s) {
    // The parameters of a short constructor stand at the record.
    if (m != null && m.isCompactConstructor() && unit.findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration d && d.getParent() instanceof RecordDeclaration r) { ValueState[] now = { s }; d.getBody().accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && v.isParameter() && v.getDeclaringMethod() != null && v.getDeclaringMethod().isEqualTo(m)) for (Object o : r.recordComponents()) if (((SingleVariableDeclaration) o).getName().getIdentifier().equals(n.getIdentifier())) now[0] = now[0].write(local(v), new ValueItem(ValueFact.of(v.getType()).there(v.getType().isPrimitive() ? ValueFact.There.YES : ValueKnown.said((SingleVariableDeclaration) o)))); return false; } }); return now[0]; }
    for (int i = 0; i < parameters.size(); i++) if (((VariableDeclaration) parameters.get(i)).resolveBinding() instanceof IVariableBinding v) s = s.write(local(v), new ValueItem(parameter(v, m, i))); return s;
  }
  /** The fields of a class have the empty value of their type first, then the initializers run in their order, and each constructor goes on with what they left; not in a class below another one, whose constructor could have changed everything. */
  private void born(ASTNode at, ITypeBinding t, List<?> members, ValueState s, boolean isWhole) {
    if (t == null) return; boolean was = isBorn; isBorn = true; try { for (boolean isStatic : new boolean[] { true, false }) {
      ValuePlace self = isStatic ? null : place(ValuePlace.Kind.THIS, t.getKey(), null, t, ValueFact.SOME.typed(t, false), true); ValueState first = s; if (self != null) first = first.with(self, first.fact(self).own(true));
      for (Object o : members) if (o instanceof FieldDeclaration f && Modifier.isStatic(f.getModifiers()) == isStatic) for (Object g : f.fragments()) if (((VariableDeclaration) g).resolveBinding() instanceof IVariableBinding v && v.getConstantValue() == null && field(v, self) instanceof ValuePlace p) first = first.with(p, ValueFact.empty(v.getType()));
      List<ValueState> now = List.of(first); if (isStatic && at instanceof EnumDeclaration e) for (Object o : e.enumConstants()) { EnumConstantDeclaration c = (EnumConstantDeclaration) o; List<ValueState> in = now; if (!c.arguments().isEmpty()) now = part(c, isWhole, s, () -> { ASTNode outer = body; body = c; try { return states(call(c, c.resolveConstructorBinding(), null, null, c.arguments(), in)); } finally { body = outer; } }); }
      for (Object o : members) {
        if (o instanceof Initializer i && Modifier.isStatic(i.getModifiers()) == isStatic) { List<ValueState> in = now; now = part(i.getBody(), isWhole, s, () -> enter(i.getBody(), in)); }
        else if (o instanceof FieldDeclaration f && Modifier.isStatic(f.getModifiers()) == isStatic) for (Object g : f.fragments()) { VariableDeclaration v = (VariableDeclaration) g; List<ValueState> in = now; if (v.getInitializer() != null) now = part(v.getInitializer(), isWhole, s, () -> { ASTNode outer = body; body = v.getInitializer(); try { return field(v, self, in); } finally { body = outer; } }); }
      }
      if (!isStatic) for (Object o : members) if (o instanceof MethodDeclaration m && m.isConstructor() && m.getBody() != null) { List<ValueState> in = new ArrayList<>(); for (ValueState n : ground(m, t, members, self, now, s)) in.add(with(m.parameters(), m.resolveBinding(), n)); part(m.getBody(), isWhole, s, () -> enter(m.getBody(), in)); }
    } } finally { isBorn = was; }
  }
  /** What a constructor starts with: the work of the initializers, unless it calls another constructor of its class first, or one of the class above that may do anything. */
  private List<ValueState> ground(MethodDeclaration m, ITypeBinding t, List<?> members, ValuePlace self, List<ValueState> now, ValueState s) {
    Object first = m.getBody().statements().isEmpty() ? null : m.getBody().statements().get(0); ITypeBinding above = t.getSuperclass(); if (!(first instanceof ConstructorInvocation)) {
      if (above == null || Code.is(above, "java.lang.Object", "java.lang.Enum", "java.lang.Record")) return now; List<IMethodBinding> makers = Arrays.stream(above.getDeclaredMethods()).filter(IMethodBinding::isConstructor).toList();
      if (makers.stream().noneMatch(IMethodBinding::isDefaultConstructor) && (first instanceof SuperConstructorInvocation || makers.stream().anyMatch(o -> o.getParameterTypes().length == 0 && known.isPure(o)))) return now;
    }
    ValueState out = s; for (Object o : members) if (o instanceof FieldDeclaration f && Modifier.isFinal(f.getModifiers()) && !Modifier.isStatic(f.getModifiers())) for (Object g : f.fragments()) if (((VariableDeclaration) g).resolveBinding() instanceof IVariableBinding v && v.getConstantValue() == null && field(v, self) instanceof ValuePlace p) out = out.with(p, ValueFact.of(v.getType())); return List.of(out);
  }
  /** One piece of the code of a class. When it is too much, the next one starts with nothing known. */
  private List<ValueState> part(ASTNode code, boolean isWhole, ValueState s, java.util.function.Supplier<List<ValueState>> run) {
    if (!isWhole) return run.get(); left = MOST_WORK; try { List<ValueState> out = run.get(); found.done(code); return out.isEmpty() ? List.of(s) : fewer(out); } catch (TooMuch e) { found.forget(); return List.of(s); }
  }
  /** The first value of a field. */
  private List<ValueState> field(VariableDeclaration d, ValuePlace self, List<ValueState> in) {
    IVariableBinding v = d.resolveBinding(); Expression e = d.getInitializer(); List<ValueWay> out = new ArrayList<>(); if (v == null) return states(eval(e, in)); ValuePlace p = field(v, self); if (isSure(v)) wants(e, ValueFindings.Kind.ASSIGN);
    for (ValueWay o : eval(e, in)) { if (p == null || v.getConstantValue() != null) { out.add(new ValueWay(shared(o.val(), o.state()), NULL)); continue; } keep(p, converted(o.val(), e, v.getType(), o.state()), o.state(), out); } return states(out);
  }
  private ValueFact parameter(IVariableBinding v, IMethodBinding m, int i) {
    ValueFact f = ValueFact.of(v.getType()); if (v.getType().isPrimitive()) return f; ValueFact.There said = ValueKnown.said(v, v.getType()); if (said == ValueFact.There.OPEN && m != null) said = ValueKnown.saidOf(m, i); return f.there(said == ValueFact.There.OPEN && m != null && ValueKnown.loose(m, i) != null ? ValueFact.There.MAYBE : said);
  }
  /** A body of its own: what it leaves are the states at its end and at every "return". */
  private List<ValueState> enter(ASTNode code, List<ValueState> in) { return states(ways(code, in)); }
  private List<ValueWay> ways(ASTNode code, List<ValueState> in) {
    ASTNode wasBody = body; Deque<Frame> wasFrames = frames; Map<ASTNode, List<ValueWay>> wasReturns = returns; body = code; frames = new ArrayDeque<>(); returns = new HashMap<>();
    try { if (code instanceof Statement st) { List<ValueWay> out = new ArrayList<>(outs(exec(st, in))); List<ValueWay> all = returns.remove(code); if (all != null) out.addAll(all); return out; } return eval((Expression) code, in); } finally { body = wasBody; frames = wasFrames; returns = wasReturns; }
  }
  /** Where each variable is mentioned for the last time: behind that nobody needs to know its value. A loop around the use, but not around the declaration, can come back to it. */
  private void prepare(ASTNode code) {
    code.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v && v.resolveBinding() != null) declared.put(v.resolveBinding(), v); }
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && !v.isField()) { v = v.getVariableDeclaration(); ASTNode loop = outerLoop(n, v); last.merge(v, Code.end(loop == null ? n : loop), Math::max); } return false; }
      @Override public void endVisit(ForStatement n) { count(n); }
    });
  }
  private ASTNode outerLoop(ASTNode n, IVariableBinding v) { ASTNode own = declared.get(v), out = null; for (ASTNode up = n.getParent(); up != null && !(up instanceof BodyDeclaration); up = up.getParent()) { if (Code.isLoop(up) && (own == null || !Common.isIn(own, up))) out = up; else if (up instanceof ForStatement f && own != null && f.initializers().contains(own.getParent())) out = up; if (up == own) break; } return out; }
  /** A loop that counts up from a fixed number, to something: its variable only changes in the head and cannot run over the end of its type. */
  private void count(ForStatement n) {
    if (n.initializers().size() != 1 || !(n.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || n.updaters().size() != 1 || !(Code.bare(n.getExpression()) instanceof InfixExpression test) || test.hasExtendedOperands()) return; VariableDeclaration first = (VariableDeclaration) d.fragments().get(0); IVariableBinding v = first.resolveBinding(); if (v == null || ValueRange.ofType(v.getType().getName()) == null || first.getInitializer() == null || first.getInitializer().resolveConstantExpressionValue() == null || !isUp(Code.bare((Expression) n.updaters().get(0)), v)) return;
    InfixExpression.Operator o = test.getOperator(); boolean isLeft = v.isEqualTo(Code.variable(Code.bare(test.getLeftOperand()))), isRight = v.isEqualTo(Code.variable(Code.bare(test.getRightOperand()))); if (!(o == InfixExpression.Operator.NOT_EQUALS && (isLeft || isRight) || o == InfixExpression.Operator.LESS && isLeft || o == InfixExpression.Operator.GREATER && isRight)) return; boolean[] other = { false };
    n.getBody().accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { if (v.isEqualTo(s.resolveBinding()) && Code.isWritten(s)) other[0] = true; return false; } }); if (!other[0]) counted.add(v);
  }
  /** i++, ++i, i += 1 or i = i + 1. */
  private static boolean isUp(Expression e, IVariableBinding v) {
    if (e instanceof PostfixExpression p) return p.getOperator() == PostfixExpression.Operator.INCREMENT && v.isEqualTo(Code.variable(p.getOperand())); if (e instanceof PrefixExpression p) return p.getOperator() == PrefixExpression.Operator.INCREMENT && v.isEqualTo(Code.variable(p.getOperand())); if (!(e instanceof Assignment a) || !v.isEqualTo(Code.variable(a.getLeftHandSide()))) return false; Expression by = Code.bare(a.getRightHandSide());
    return a.getOperator() == Assignment.Operator.PLUS_ASSIGN ? Code.isWholeValue(by, 1) : a.getOperator() == Assignment.Operator.ASSIGN && by instanceof InfixExpression i && !i.hasExtendedOperands() && i.getOperator() == InfixExpression.Operator.PLUS && (v.isEqualTo(Code.variable(i.getLeftOperand())) && Code.isWholeValue(i.getRightOperand(), 1) || v.isEqualTo(Code.variable(i.getRightOperand())) && Code.isWholeValue(i.getLeftOperand(), 1));
  }

  // ---- states
  private List<ValueState> tidy(ASTNode after, List<ValueState> in) {
    if (in.isEmpty()) return in; int end = after == null ? -1 : isBody(after) ? Code.end(after) - 1 : Code.end(after); LinkedHashSet<ValueState> all = new LinkedHashSet<>(); for (ValueState s : in) all.add(end < 0 ? s : left(s, p -> p.root().kind == ValuePlace.Kind.LOCAL && last.getOrDefault(p.root().what, 0) <= end)); return fewer(new ArrayList<>(all));
  }
  /** Forgets variables that nobody reads any more. What was known of the parts of their objects goes to a variable that has the same one. */
  private ValueState left(ValueState s, java.util.function.Predicate<ValuePlace> gone) {
    for (ValuePlace p : s.places().stream().map(p -> p.of).filter(p -> p != null && gone.test(p)).distinct().toList()) if (s.twin(p, o -> o.kind == ValuePlace.Kind.LOCAL && !gone.test(o)) instanceof ValuePlace to)
      for (ValuePlace part : s.parts(p)) if (s.where(new ValueItem(place(part.kind, part.what, to, part.type, part.usual, part.isFixed && to.isFixed), null), new ValueItem(part, null), ValueState.SAME) instanceof ValueState n) s = n; return s.forget(gone);
  }
  /** Whether a loop ends where a statement ends: then the loop may come back to it. */
  private static boolean isBody(ASTNode s) { for (ASTNode n = s; n.getParent() instanceof Statement up && Code.end(up) == Code.end(n); n = up) if (Code.isLoop(up)) return true; return false; }
  private List<ValueState> fewer(List<ValueState> given) {
    if (given.size() < 2) return given; List<ValueState> all = new ArrayList<>(); for (ValueState s : given) if (all.stream().noneMatch(s::isIn)) { all.removeIf(k -> k.isIn(s)); all.add(s); }
    left -= all.size(); while (all.size() > MOST_STATES) { List<ValueState> half = new ArrayList<>(), rest = new ArrayList<>(all); while (!rest.isEmpty()) { ValueState s = rest.remove(0); half.add(rest.isEmpty() ? s : s.join(rest.remove(nearest(s, rest)))); } all = half; } return all;
  }
  /** Which of some states differs least from one. */
  private static int nearest(ValueState s, List<ValueState> all) { int best = 0, least = Integer.MAX_VALUE; for (int i = 0; i < Math.min(all.size(), 60) && least > 1; i++) { int n = s.distance(all.get(i)); if (n < least) { least = n; best = i; } } return best; }
  private static ValueState one(List<ValueState> all) { ValueState s = all.get(0); for (int i = 1; i < all.size(); i++) s = s.join(all.get(i)); return s; }
  private static List<ValueState> states(List<ValueWay> all) { List<ValueState> out = new ArrayList<>(); for (ValueWay o : all) out.add(o.state()); return out; }
  private static List<ValueWay> outs(List<ValueState> all) { List<ValueWay> out = new ArrayList<>(); for (ValueState s : all) out.add(new ValueWay(s, NULL)); return out; }
  /** Several values with the same state become one. */
  private List<ValueWay> merged(List<ValueWay> all) { if (all.size() < 8) return all; Map<ValueState, ValueItem> by = new java.util.LinkedHashMap<>(); for (ValueWay o : all) by.merge(o.state(), o.val(), (a, b) -> a.equals(b) ? a : new ValueItem(o.state().fact(a).join(o.state().fact(b)))); List<ValueWay> out = new ArrayList<>(); by.forEach((s, v) -> out.add(new ValueWay(s, v))); if (out.size() > 4 * MOST_STATES) throw new TooMuch(); return out; }

  static final String ANY = "java.lang.RuntimeException", ERROR = "java.lang.Error", NONE = "java.lang.NullPointerException", CAST = "java.lang.ClassCastException", INDEX = "java.lang.ArrayIndexOutOfBoundsException", MATH = "java.lang.ArithmeticException", MACHINE = "java.lang.VirtualMachineError", ASSERT = "java.lang.AssertionError", LENGTH = "java.lang.NegativeArraySizeException";
  /** Something fails here, or may do so, with an exception of a type, or of a class of the JDK. */
  void raise(ValueState s, Object type) {
    for (Frame f : frames) { if (f.isOpen) for (Object o : f.t.catchClauses()) { CatchClause c = (CatchClause) o; Type t = c.getException().getType(); int most = 0; for (Object u : t instanceof UnionType all ? all.types() : List.of(t)) most = Math.max(most, caught(((Type) u).resolveBinding(), type)); if (most > 0) add(f.thrown.computeIfAbsent(c, k -> new ArrayList<>()), s); if (most == 2) return; } if (f.t.getFinally() != null) { add(f.escaped, s); return; } }
  }
  /** Whether a catch takes an exception: 0 never, 1 perhaps, 2 always. */
  private static int caught(ITypeBinding by, Object type) {
    if (by == null || by.isRecovered() || type == null) return 1; if (type instanceof ITypeBinding t) return ValueFact.isKind(t, by) ? 2 : ValueFact.isKind(by, t) ? 1 : 0; boolean isError = type.equals(ERROR) || type.equals(MACHINE) || type.equals(ASSERT);
    if (Code.is(by, (String) type, "java.lang.Throwable", isError ? ERROR : "java.lang.Exception") || !isError && Code.is(by, ANY) || type.equals(INDEX) && Code.is(by, "java.lang.IndexOutOfBoundsException")) return 2; return (type.equals(ANY) || type.equals(ERROR) || type.equals(MACHINE)) && Code.isA(by, (String) type) ? 1 : 0;
  }
  /** What a method may throw. */
  private void raise(ValueState s, IMethodBinding m) { if (frames.isEmpty()) return; for (ITypeBinding t : m.getExceptionTypes()) raise(s, t); raise(s, ANY); raise(s, ERROR); }
  private void add(List<ValueState> to, ValueState s) { if (!to.contains(s)) to.add(s); if (to.size() > 16) { ValueState all = one(to); to.clear(); to.add(all); } }
  private void leave(ASTNode target, Map<ASTNode, List<ValueWay>> into, List<ValueWay> all) {
    if (all.isEmpty()) return; for (Frame f : frames) if (f.t.getFinally() != null && (target == body || Common.isIn(f.t, target))) { f.leaves.add(new Leave(target, into, all)); return; } into.computeIfAbsent(target, t -> new ArrayList<>()).addAll(all);
  }
  private static List<ValueState> taken(Map<ASTNode, List<ValueWay>> from, ASTNode target) { List<ValueWay> all = from.remove(target); return all == null ? List.of() : states(all); }

  // ---- statements
  private List<ValueState> all(List<?> statements, List<ValueState> in) { for (Object s : statements) { if (in.isEmpty()) return in; in = exec((Statement) s, in); } return in; }
  private List<ValueState> exec(Statement s, List<ValueState> in) { if (in.isEmpty() || s == null) return in; left -= in.size(); if (left < 0) throw new TooMuch(); for (ValueState n : in) found.reached(s, n); return tidy(s, run(s, in)); }
  private List<ValueState> run(Statement s, List<ValueState> in) {
    around = in;
    if (s instanceof Block b) return all(b.statements(), in);
    if (s instanceof ExpressionStatement x) return states(eval(x.getExpression(), in));
    if (s instanceof VariableDeclarationStatement d) { for (Object f : d.fragments()) in = declare((VariableDeclarationFragment) f, in); return in; }
    if (s instanceof IfStatement i) { List<ValueState> yes = new ArrayList<>(), no = new ArrayList<>(); test(i.getExpression(), in, yes, no); List<ValueState> out = new ArrayList<>(exec(i.getThenStatement(), fewer(yes))); out.addAll(i.getElseStatement() == null ? no : exec(i.getElseStatement(), fewer(no))); return out; }
    if (s instanceof WhileStatement w) return loop(w, in, w.getExpression(), true, List.of(), w.getBody());
    if (s instanceof DoStatement d) return loop(d, in, d.getExpression(), false, List.of(), d.getBody());
    if (s instanceof ForStatement f) { for (Object e : f.initializers()) in = states(eval((Expression) e, in)); return loop(f, in, f.getExpression(), true, f.updaters(), f.getBody()); }
    if (s instanceof EnhancedForStatement f) return each(f, in);
    if (s instanceof SwitchStatement w) { choose(w, w.getExpression(), w.statements(), in); return taken(breaks, w); }
    if (s instanceof YieldStatement y) { List<ValueWay> all = eval(y.getExpression(), in); if (ValueGraph.isAlone(y)) return states(all); all.replaceAll(o -> new ValueWay(o.state(), converted(o.val(), y.getExpression(), Code.type(Code.around(y, SwitchExpression.class)), o.state()))); leave(Code.around(y, SwitchExpression.class), breaks, all); return List.of(); }
    if (s instanceof ReturnStatement x) { ends(body.getParent(), x.getExpression()); List<ValueWay> all = x.getExpression() == null ? outs(in) : eval(x.getExpression(), in); if (x.getExpression() != null && maybe(body.getParent()) instanceof Annotation a) for (ValueWay o : all) found.given(a, !isSaid(x.getExpression()) && o.state().fact(o.val()).isThere()); leave(body, returns, all); return List.of(); }
    if (s instanceof BreakStatement b) { leave(target(b, b.getLabel()), breaks, outs(in)); return List.of(); } if (s instanceof ContinueStatement c) { leave(target(c, c.getLabel()), nexts, outs(in)); return List.of(); }
    if (s instanceof ThrowStatement t) { for (ValueWay o : eval(t.getExpression(), in)) { ValueWay there = there(t.getExpression(), o, t.getExpression(), ValueFindings.Kind.THROW); if (there != null) raise(there.state(), Code.type(t.getExpression())); } return List.of(); }
    if (s instanceof TryStatement t) return attempt(t, in);
    if (s instanceof SynchronizedStatement y) { List<ValueState> out = new ArrayList<>(); for (ValueWay o : eval(y.getExpression(), in)) { ValueWay there = there(y.getExpression(), o, y.getExpression(), ValueFindings.Kind.USE); if (there != null) out.add(there.state().called()); } return exec(y.getBody(), out); }
    if (s instanceof LabeledStatement l) { List<ValueState> out = new ArrayList<>(exec(l.getBody(), in)); out.addAll(taken(breaks, l)); return out; }
    if (s instanceof AssertStatement a) { List<ValueState> yes = new ArrayList<>(), no = new ArrayList<>(); test(a.getExpression(), in, yes, no); if (a.getMessage() != null) no = states(eval(a.getMessage(), no)); no.forEach(n -> raise(n, ASSERT)); if (!isAsserting) yes.addAll(no); return yes; }
    if (s instanceof ConstructorInvocation c) return states(call(c, c.resolveConstructorBinding(), null, null, c.arguments(), in)); if (s instanceof SuperConstructorInvocation c) { IMethodBinding m = c.resolveConstructorBinding(); if (m == null || !known.isPure(m)) in = in.stream().map(n -> shared(new ValueItem(self(c, null), null), n)).toList(); return states(call(c, m, null, null, c.arguments(), in)); }
    if (s instanceof TypeDeclarationStatement t) { inside(t.getDeclaration(), t.getDeclaration().resolveBinding(), t.getDeclaration().bodyDeclarations(), in); return in; } return in;
  }
  private static ASTNode target(Statement s, SimpleName label) {
    for (ASTNode up = s.getParent(); up != null; up = up.getParent()) { if (label != null) { if (up instanceof LabeledStatement l && l.getLabel().getIdentifier().equals(label.getIdentifier())) { ASTNode in = l; while (in instanceof LabeledStatement k) in = k.getBody(); return s instanceof ContinueStatement ? in : l; } } else if (Code.isLoop(up) || s instanceof BreakStatement && up instanceof SwitchStatement) return up; } return s;
  }
  private List<ValueState> declare(VariableDeclaration f, List<ValueState> in) {
    IVariableBinding v = f.resolveBinding(); if (v != null && Code.bare(f.getInitializer()) instanceof ArrayInitializer a) return elements(local(v), a, in); if (v != null && Code.bare(f.getInitializer()) instanceof ArrayCreation a && a.getInitializer() != null) { for (ValueState s : in) found.reached(a, s); return elements(local(v), a.getInitializer(), in); } if (f.getInitializer() == null) { if (v != null) { ValuePlace p = local(v); in = in.stream().map(s -> s.forget(q -> q.isFrom(p))).toList(); } return in; }
    if (isSure(v)) wants(f.getInitializer(), ValueFindings.Kind.ASSIGN); List<ValueState> out = new ArrayList<>(); for (ValueWay o : eval(f.getInitializer(), in)) out.add(v == null ? o.state() : sized(f.getInitializer(), o.val(), local(v), passed(o.state(), o.val(), f.getInitializer()).write(local(v), converted(o.val(), f.getInitializer(), v.getType(), o.state())))); return out;
  }
  /** Who gives a null found by a test to another variable knows about it: the way doesn't count any more, unless it only differs in this value from another one that comes along here. */
  private ValueState passed(ValueState s, ValueItem v, Expression from) {
    ValuePlace p = v.place(); if (p == null || !s.fact(v).isNull() || Code.variable(uncast(from)) != null && !isChosen(from) && s.fact(v).there != ValueFact.There.HEARD && around.stream().anyMatch(o -> s.isLike(o, p))) return s; return s.shaky();
  }
  /** The ways that come to the statement that runs now. */
  private List<ValueState> around = List.of();
  /** Whether the statement before gave a variable its value on some ways only: "a ? b : c", or an "if" without an "else" that asks for something else. */
  private static boolean isChosen(Expression e) {
    if (!(Code.bare(uncast(e)) instanceof SimpleName n)) return false; ASTNode s = n; while (s != null && !(s instanceof Statement)) s = s.getParent(); if (s == null || !(s.getParent() instanceof Block b) || b.statements().indexOf(s) < 1) return false; Statement last = (Statement) b.statements().get(b.statements().indexOf(s) - 1); String name = n.getIdentifier();
    if (last instanceof VariableDeclarationStatement d) return d.fragments().stream().anyMatch(o -> o instanceof VariableDeclarationFragment f && f.getName().getIdentifier().equals(name) && Code.bare(f.getInitializer()) instanceof ConditionalExpression); if (last instanceof ExpressionStatement x) return x.getExpression() instanceof Assignment a && a.getLeftHandSide() instanceof SimpleName to && to.getIdentifier().equals(name) && Code.bare(a.getRightHandSide()) instanceof ConditionalExpression;
    if (!(last instanceof IfStatement i && i.getElseStatement() == null && Code.uses(i.getExpression(), (IVariableBinding) n.resolveBinding()).isEmpty() || Code.isLoop(last) || last instanceof SwitchStatement w && w.statements().stream().noneMatch(o -> o instanceof SwitchCase c && c.isDefault()))) return false;
    boolean[] found = { false }; last.accept(new ASTVisitor() { @Override public boolean visit(Assignment a) { found[0] |= a.getLeftHandSide() instanceof SimpleName to && to.getIdentifier().equals(name); return true; } }); return found[0];
  }
  /** "new int[n]": the array is as long as n says. */
  private ValueState sized(Expression from, ValueItem value, ValuePlace to, ValueState s) {
    if (Code.bare(from) instanceof ArrayCreation a && a.getInitializer() == null && a.dimensions().size() == 1 && to.type.isArray() && to.type.getComponentType().isPrimitive() && ((Expression) a.dimensions().get(0)).resolveConstantExpressionValue() instanceof Integer n && n <= 3) for (long i = 0; i < n; i++) s = s.with(element(i, to, to.type.getComponentType()), ValueFact.empty(to.type.getComponentType()));
    ITypeBinding type = object(from); if (type != null && to.type != null && !to.type.isPrimitive() && !type.isNullType() && !type.isEqualTo(to.type)) s = s.with(to, s.fact(to).typed(type, false));
    if (Code.bare(from) instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null && c.resolveConstructorBinding() instanceof IMethodBinding m && m.getDeclaringClass().isRecord() && m.isCanonicalConstructor() && !m.isCompactConstructor()) {
      List<IMethodBinding> all = known.parts(m.getDeclaringClass()); for (int i = 0; i < all.size() && i < c.arguments().size(); i++) if (functions.inside((Expression) c.arguments().get(i)) instanceof ValueFact f) { ValuePlace p = part(all.get(i), new ValueItem(to, null), s).get(0).val().place(); if (p == null) continue; s = sized((Expression) c.arguments().get(i), new ValueItem(f), p, s.with(p, f)); if (Code.variable((Expression) c.arguments().get(i)) instanceof IVariableBinding v && !v.isField() && s.where(new ValueItem(p, null), new ValueItem(local(v), null), ValueState.SAME) instanceof ValueState n) s = n; } return s;
    }
    if (Code.name(to.type).equals("java.util.Optional") && functions.inside(from) instanceof ValueFact inside) return s.with(content(to, to.type.getTypeArguments().length == 1 ? to.type.getTypeArguments()[0] : null), inside);
    if (value.place() != null && value.place().kind == ValuePlace.Kind.VIEW) { ValueState n = s.where(new ValueItem(size(to), null), new ValueItem(size(value.place()), null), ValueState.SAME); return n == null ? s : n; }
    if (count(Code.bare(from)) instanceof Expression e && Code.variable(e) instanceof IVariableBinding v && !v.isField()) { ValueState n = s.where(new ValueItem(size(to), null), new ValueItem(local(v), null), ValueState.SAME); if (n != null) return n; } return s; }
  /** The number of things in a new array or a part of a text, when one expression gives it. */
  private static Expression count(Expression e) { return e instanceof ArrayCreation a && a.getInitializer() == null ? (Expression) a.dimensions().get(0) : e instanceof MethodInvocation c && c.getName().getIdentifier().equals("substring") && c.arguments().size() == 2 && Code.isWholeValue((Expression) c.arguments().get(0), 0) ? (Expression) c.arguments().get(1) : null; }
  /** An array whose elements stand in the code. */
  private List<ValueState> elements(ValuePlace to, ArrayInitializer a, List<ValueState> in) {
    for (ValueState s : in) found.reached(a, s); List<ValueState> now = in;
    if (a.expressions().size() > 20) { for (Object x : a.expressions()) now = states(eval((Expression) x, now)); } else { List<Given> all = new ArrayList<>(); for (ValueState s : in) all.add(new Given(s, List.of())); for (Object x : a.expressions()) all = next((Expression) x, all); now = new ArrayList<>(); for (Given g : all) { ValueState s = g.state.write(to, new ValueItem(ValueFact.SOME.typed(to.type, true).own(true).sized(ValueRange.of(a.expressions().size())))); for (ValueItem v : g.all) s = shared(v, s); for (int i = 0; i < g.all.size(); i++) if (!(Code.bare((Expression) a.expressions().get(i)) instanceof ArrayInitializer) && to.type.isArray()) s = s.with(element(i, to, to.type.getComponentType()), s.fact(g.all.get(i)).own(false)); now.add(s); } return now; }
    List<ValueState> out = new ArrayList<>(); for (ValueState s : now) out.add(s.write(to, new ValueItem(ValueFact.SOME.typed(to.type, true).own(true).sized(ValueRange.of(a.expressions().size()))))); return out;
  }
  private List<ValueState> loop(Statement loop, List<ValueState> in, Expression test, boolean first, List<?> updaters, Statement body) {
    List<ValueState> out = new ArrayList<>();
    rounds(in, head -> {
      List<ValueState> yes = new ArrayList<>(), no = new ArrayList<>(); if (first) { if (test == null) yes = new ArrayList<>(head); else test(test, head, yes, no); out.addAll(no); } else yes = new ArrayList<>(head);
      List<ValueState> after = new ArrayList<>(exec(body, fewer(yes))); after.addAll(taken(nexts, loop)); after = tidy(null, after); if (after.isEmpty()) return after;
      if (!first) { List<ValueState> again = new ArrayList<>(), end = new ArrayList<>(); test(test, after, again, end); out.addAll(end); after = again; } for (Object e : updaters) after = states(eval((Expression) e, after)); return looped(after);
    });
    out.addAll(taken(breaks, loop)); return out;
  }
  private static List<ValueState> looped(List<ValueState> all) { return all.stream().map(ValueState::looped).toList(); }
  /** Runs a part of the code until it brings nothing new. */
  private void rounds(List<ValueState> in, Function<List<ValueState>, List<ValueState>> round) {
    List<ValueState> seen = new ArrayList<>(), first = tidy(null, in), fresh = first;
    for (int n = 0; !fresh.isEmpty(); n++) {
      if (n > MOST_ROUNDS) throw new TooMuch(); if (n >= 5) { seen.removeAll(first); ValueState old = one(seen), all = old.join(one(fresh)).wider(old); if (n > 12) all = all.join(new ValueState()); seen = new ArrayList<>(first); fresh = List.of(all); } seen.addAll(fresh); List<ValueState> known = seen, next = new ArrayList<>(); for (ValueState s : round.apply(fresh)) if (known.stream().noneMatch(s::isIn) && !next.contains(s)) next.add(s); fresh = fewer(next);
    }
  }
  /** What is said about the elements that a loop gives to a variable: at the variable, or at the type of the elements. */
  private static ValueFact.There saidOf(IVariableBinding v, ITypeBinding all) { ValueFact.There own = ValueKnown.said(v, v.getType()); return own != ValueFact.There.OPEN || all == null || all.getTypeArguments().length != 1 ? own : ValueKnown.said(all.getTypeArguments()[0]); }
  private List<ValueState> each(EnhancedForStatement f, List<ValueState> in) {
    List<ValueState> start = new ArrayList<>(), out = new ArrayList<>(); IVariableBinding v = f.getParameter().resolveBinding();
    for (ValueWay o : eval(f.getExpression(), in)) { ValueWay there = there(f.getExpression(), o, f.getExpression(), ValueFindings.Kind.USE); if (there == null) continue; ValueState s = there.state(); ValueItem n = sizeOf(there.val(), s); ValueState none = s.where(n, new ValueItem(ValueFact.of(ValueRange.NO)), ValueState.SAME), some = s.where(n, new ValueItem(ValueFact.of(ValueRange.NO)), ValueState.MORE); if (Code.type(f.getExpression()) != null && !Code.type(f.getExpression()).isArray()) raise(s, ANY); if (none != null) out.add(none); if (some != null) start.add(some); found.through(f.getExpression(), s.fact(n).range); }
    ValuePlace array = Code.bare(f.getExpression()) instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding a && !a.isField() ? local(a) : null; ITypeBinding type = Code.type(f.getExpression());
    rounds(start, head -> { List<ValueState> inside = new ArrayList<>(); for (ValueState s : head) inside.add(v == null ? s : s.write(local(v), new ValueItem(type != null && type.isArray() && known.arrays.union(f.getExpression(), null, k -> array == null ? null : element(s, k, array, type.getComponentType())) instanceof ValueFact all ? all : ValueFact.of(v.getType()).there(v.getType().isPrimitive() || ValueKnown.isFull(f.getExpression()) ? ValueFact.There.YES : saidOf(v, Code.type(f.getExpression())))))); List<ValueState> after = new ArrayList<>(exec(f.getBody(), inside)); after.addAll(taken(nexts, f)); after = tidy(f.getBody(), after); out.addAll(after); return looped(after); });
    out.addAll(taken(breaks, f)); return out;
  }
  private List<ValueState> attempt(TryStatement t, List<ValueState> in) {
    Frame f = new Frame(t); frames.push(f); for (Object o : t.catchClauses()) { Type type = ((CatchClause) o).getException().getType(); for (Object u : type instanceof UnionType all ? all.types() : List.of(type)) if (caught(((Type) u).resolveBinding(), MACHINE) > 0) f.thrown.put((CatchClause) o, new ArrayList<>(in)); } for (Object o : t.resources()) { if (o instanceof VariableDeclarationExpression d) for (Object g : d.fragments()) in = declare((VariableDeclaration) g, in); else in = states(eval((Expression) o, in)); } List<ValueState> out = new ArrayList<>(exec(t.getBody(), in)); for (Object o : t.resources()) { ITypeBinding type = o instanceof VariableDeclarationExpression d ? d.getType().resolveBinding() : Code.type((Expression) o); IMethodBinding close = type == null ? null : close(type); for (ValueState s : out) if (close == null) raise(s, (Object) null); else raise(s, close); } f.isOpen = false;
    for (Object o : t.catchClauses()) { CatchClause c = (CatchClause) o; List<ValueState> caught = new ArrayList<>(); for (ValueState s : fewer(f.thrown.getOrDefault(c, List.of()))) { IVariableBinding v = c.getException().resolveBinding(); if (v == null) caught.add(s); else for (Object u : c.getException().getType() instanceof UnionType all ? all.types() : List.of(c.getException().getType())) caught.add(s.write(local(v), new ValueItem(ValueFact.SOME.typed(((Type) u).resolveBinding(), false)))); } out.addAll(exec(c.getBody(), caught)); }
    frames.pop(); if (t.getFinally() == null) return out; List<ValueState> after = exec(t.getFinally(), tidy(null, out)); if (!f.escaped.isEmpty()) for (ValueState s : exec(t.getFinally(), tidy(null, f.escaped))) raise(s, (Object) null);
    for (Leave l : f.leaves) { List<ValueWay> all = new ArrayList<>(); for (ValueWay o : l.all()) for (ValueState s : exec(t.getFinally(), List.of(o.state()))) all.add(new ValueWay(s, s.loose(o.val()))); leave(l.target(), l.into(), all); } return after;
  }
  /** The close() of a resource, which says what it may throw. */
  private static IMethodBinding close(ITypeBinding t) { for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals("close") && m.getParameterTypes().length == 0) return m; for (ITypeBinding up : t.getInterfaces()) if (close(up) instanceof IMethodBinding m) return m; return t.getSuperclass() == null ? null : close(t.getSuperclass()); }
  private void choose(ASTNode s, Expression on, List<?> all, List<ValueState> in) {
    ITypeBinding type = Code.type(on); boolean takesNull = false, isWhole = s instanceof SwitchExpression, rule = false; for (Object c : all) if (c instanceof SwitchCase k) for (Object e : k.expressions()) { takesNull |= Code.bare((Expression) e) instanceof NullLiteral; isWhole |= e instanceof Pattern; } List<ValueWay> rest = new ArrayList<>();
    for (ValueWay o : eval(on, in)) { ValueWay there = takesNull || type == null || type.isPrimitive() || on.resolveUnboxing() ? o : there(on, o, on, ValueFindings.Kind.USE); if (there != null) rest.add(there); } List<ValueState> now = new ArrayList<>(); boolean open = true; List<ValueWay> others = null;
    // "default" takes what no other label takes, wherever it stands.
    found.choice(s); List<ValueWay> left = rest; for (Object c : all) if (c instanceof SwitchCase k && k.isDefault()) { for (Object d : all) if (d instanceof SwitchCase other && !other.isDefault()) left = labels(other, left, new ArrayList<>(), on, false); others = left; }
    for (Object item : all) {
      if (item instanceof SwitchCase k) { if (rule) now = new ArrayList<>(); rule = k.isSwitchLabeledRule(); if (k.isDefault()) { open = false; if (!others.isEmpty()) found.other(s); now.addAll(states(others)); } else { List<ValueState> into = new ArrayList<>(); rest = labels(k, rest, into, on, true); now.addAll(into); for (Object e : k.expressions()) if (e instanceof CaseDefaultExpression) { open = false; now.addAll(states(rest)); rest = List.of(); } } for (ValueState n : now) found.reached(k, n); now = new ArrayList<>(tidy(null, now)); continue; }
      now = new ArrayList<>(exec((Statement) item, now)); if (rule) { if (!(s instanceof SwitchExpression)) leave(s, breaks, outs(now)); now = new ArrayList<>(); }
    }
    if (open && !rest.isEmpty()) found.other(s); if (!(s instanceof SwitchExpression)) { leave(s, breaks, outs(now)); if (open && !isWhole) leave(s, breaks, rest); }
  }
  /** What is left of a value when a label does not fit. */
  private static ValueFact other(ValueFact f, ValueFact label) { return label.isNull() ? f.there(ValueFact.There.YES) : f.unlike(label.constant == null ? label.range : label.constant); }
  /** Sends what fits a label into its code and gives back the rest. */
  private List<ValueWay> labels(SwitchCase k, List<ValueWay> in, List<ValueState> into, Expression on, boolean isReal) {
    for (Object item : k.expressions()) {
      List<ValueWay> rest = new ArrayList<>(); Expression e = (Expression) item; if (e instanceof CaseDefaultExpression) continue; if (isReal && in.isEmpty()) found.label(k.getParent(), e instanceof GuardedPattern g ? g.getPattern() : e, false);
      for (ValueWay o : in) {
        if (e instanceof GuardedPattern g) { List<ValueState> yes = new ArrayList<>(), no = new ArrayList<>(); match(g.getPattern(), o, Code.type(on), yes, no); if (isReal) { found.label(k.getParent(), g.getPattern(), !yes.isEmpty()); List<ValueState> good = new ArrayList<>(); test(g.getExpression(), yes, good, no); into.addAll(good); } else no.addAll(yes); for (ValueState n : no) rest.add(new ValueWay(n, o.val())); continue; }
        if (e instanceof Pattern p) { List<ValueState> yes = new ArrayList<>(), no = new ArrayList<>(); match(p, o, Code.type(on), yes, no); if (isReal) found.label(k.getParent(), p, !yes.isEmpty()); into.addAll(yes); for (ValueState n : no) rest.add(new ValueWay(n, o.val())); continue; }
        ValueItem label = Code.bare(e) instanceof NullLiteral ? NULL : new ValueItem(Code.bare(e) instanceof Name n && n.resolveBinding() instanceof IVariableBinding v && v.isEnumConstant() ? ValueFact.constant(v.getVariableDeclaration().getKey()) : e.resolveConstantExpressionValue() != null ? ValueFact.ofConstant(e.resolveConstantExpressionValue()) : ValueFact.SOME);
        if (label.fact() == ValueFact.SOME) { if (isReal) found.label(k.getParent(), e, true); into.add(o.state()); rest.add(o); continue; } ValueState yes = o.state().where(o.val(), label, ValueState.SAME), no = o.state().where(o.val(), label, ValueState.OTHER); if (isReal) found.label(k.getParent(), e, yes != null); if (yes != null) into.add(yes); if (no != null) rest.add(new ValueWay(no, o.val().place() == null ? new ValueItem(other(no.fact(o.val()), label.fact())) : o.val()));
      }
      in = rest;
    }
    return in;
  }

  // ---- expressions
  private List<ValueWay> eval(Expression e, List<ValueState> in) { List<ValueWay> out = new ArrayList<>(); for (ValueState s : in) out.addAll(eval(e, s)); return merged(out); }
  private List<ValueWay> eval(Expression e, ValueState s) {
    if (--left < 0) throw new TooMuch(); found.reached(e, s); List<ValueWay> out = new ArrayList<>(); boolean isPart = e.getParent() instanceof QualifiedName, unboxed = !isPart && e.resolveUnboxing() && !isEnd(e), boxed = !isPart && e.resolveBoxing(); if (unboxed && !isPlain(e)) wants(e, ValueFindings.Kind.UNBOX);
    for (ValueWay o : value(e, s)) { boolean isMissing = unboxed && o.state().fact(o.val()).isNull(); if (isMissing) found.value(e, ValueFact.NOTHING, s); if (unboxed) { o = there(uncast(e), o, uncast(e), ValueFindings.Kind.UNBOX); if (o == null) continue; } else if (boxed) o = new ValueWay(o.state(), o.val().place() == null ? o.val() : new ValueItem(null, o.state().fact(o.val()), o.val().place(), ValueState.SAME)); if (!isMissing) found.value(e, o.state().fact(o.val()), s); if (wanted.get(e) instanceof ValueFindings.Kind kind) found.there(e, e, kind, o.state().fact(o.val()).there, o.state()); out.add(o); } return out;
  }
  /** What a lambda gives to a call, or gives back as it got it: whoever runs it takes the number out of its box. */
  private boolean isEnd(Expression e) { if (!(body.getParent() instanceof LambdaExpression l) || !(Code.outmost(l).getParent() instanceof MethodInvocation) && !ValueFunctions.isHanded(l, e)) return false; ASTNode up = Code.outmost(e).getParent(); return up == l || up instanceof ReturnStatement; }
  /** The kinds of numbers: int with all that is smaller, long, float and double. 0 for anything else. */
  private static int kind(ITypeBinding t) { return t == null ? 0 : switch (Code.name(t).replace("java.lang.", "")) { case "byte", "short", "char", "int", "Byte", "Short", "Character", "Integer" -> 1; case "long", "Long" -> 2; case "float", "Float" -> 3; case "double", "Double" -> 4; default -> 0; }; }
  /** A number of another kind is a new value: nobody follows it back to the place it came from. */
  private static ValueItem converted(ValueItem v, int from, int to, ValueState s) {
    if (from == to || from == 0 || to == 0) return v; ValueFact f = s.fact(v); if (f.range != null) return new ValueItem(to > 2 ? ValueFact.real(f.range.low(), f.range.high(), false) : ValueFact.of(f.range)); if (f.isReal && f.from == f.to) return new ValueItem(f); return new ValueItem(ValueFact.real(Double.NEGATIVE_INFINITY, Double.POSITIVE_INFINITY, true));
  }
  static ValueItem converted(ValueItem v, Expression from, ITypeBinding to, ValueState s) { return to == null || !to.isPrimitive() ? v : converted(v, kind(Code.type(from)), kind(to), s); }
  /** What the value of an expression comes from: the branches of a choice, the results of a switch, the value in a cast. */
  static void sources(Expression e, List<Expression> all) {
    Expression in = Code.bare(uncast(e)); if (in instanceof ConditionalExpression c) { sources(c.getThenExpression(), all); sources(c.getElseExpression(), all); } else if (!(in instanceof SwitchExpression)) all.add(in); else in.accept(new ASTVisitor() {
      @Override public boolean visit(YieldStatement n) { sources(n.getExpression(), all); return false; } @Override public boolean visit(SwitchExpression n) { return n == in; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    });
  }
  /** Whether the value of an expression comes from one place only. */
  private static boolean isPlain(Expression e) { e = Code.bare(uncast(e)); return !(e instanceof ConditionalExpression || e instanceof SwitchExpression); }
  private static ASTNode outside(Expression e) { return Code.outmost(e).getParent(); }
  /** Remembers that somebody wants a value from an expression. */
  private void wants(Expression e, ValueFindings.Kind kind) { if (e == null || Code.type(e) != null && Code.type(e).isPrimitive()) return; List<Expression> all = new ArrayList<>(); sources(e, all); for (Expression one : all) wanted.put(one, kind); }
  private final Map<Expression, ValueFindings.Kind> wanted = new HashMap<>();
  /** Whether a field or a variable promises to have a value. */
  private static boolean isSure(IVariableBinding v) { return v != null && v.getType() != null && !v.isParameter() && !v.getType().isPrimitive() && ValueKnown.said(v, v.getType()) == ValueFact.There.YES; }
  /** Whether a value comes from a method that says itself that it may give nothing. */
  private static boolean isSaid(Expression e) { List<Expression> all = new ArrayList<>(); sources(e, all); return all.stream().anyMatch(o -> Code.method(o) instanceof IMethodBinding m && ValueKnown.said(m, m.getReturnType()) == ValueFact.There.MAYBE); }
  /** The annotation of a method that says that it may give nothing, where nobody can write the method anew. */
  private static Annotation maybe(ASTNode code) { return code instanceof MethodDeclaration d && d.resolveBinding() != null && ValueKnown.isFinal(d.resolveBinding()) && ValueMarks.deciding(d.modifiers(), d.getReturnType2()) instanceof Annotation a && ValueMarks.isMaybe(a) && !ValueMarks.isOf(a, "androidx.") && !ValueMarks.isOf(a, "org.springframework.") ? a : null; }
  private static boolean isPromised(ASTNode code) { if (code instanceof MethodDeclaration d) return d.resolveBinding() != null && !Code.is(d.resolveBinding().getReturnType(), "java.lang.Void") && ValueKnown.promised(d.resolveBinding()) == ValueFact.There.YES; IMethodBinding m = code instanceof LambdaExpression l && l.resolveTypeBinding() != null ? l.resolveTypeBinding().getFunctionalInterfaceMethod() : null; return m != null && ValueKnown.said(m, m.getReturnType()) == ValueFact.There.YES; }
  static List<ValueWay> just(ValueState s, ValueFact f) { return List.of(new ValueWay(s, new ValueItem(f))); }
  private List<ValueWay> value(Expression e, ValueState s) {
    if (e instanceof ParenthesizedExpression p) return eval(p.getExpression(), s); if (e instanceof NullLiteral) return just(s, ValueFact.NOTHING);
    Object constant = e.resolveConstantExpressionValue(); if (constant != null && !(e instanceof ConditionalExpression) && !(constant instanceof Boolean && Code.variable(e) != null && Code.variable(e).isField())) return just(s, ValueFact.ofConstant(constant));
    if (e instanceof Name || e instanceof FieldAccess || e instanceof SuperFieldAccess || e instanceof ThisExpression) return read(e, s);
    if (isTest(e)) { List<ValueState> yes = new ArrayList<>(), no = new ArrayList<>(); test(e, List.of(s), yes, no); List<ValueWay> out = new ArrayList<>(); for (ValueState y : yes) out.add(new ValueWay(y, new ValueItem(ValueFact.TRUE))); for (ValueState n : no) out.add(new ValueWay(n, new ValueItem(ValueFact.FALSE))); return out; }
    if (e instanceof Assignment a) return assign(a, s); if (e instanceof InfixExpression i) return compute(i, s);
    if (e instanceof PrefixExpression p) { String sign = p.getOperator().toString(); if (sign.length() == 2) return step(p, p.getOperand(), sign.charAt(0) == '+', true, s); List<ValueWay> out = new ArrayList<>(); for (ValueWay o : eval(p.getOperand(), s)) { ValueFact f = o.state().fact(o.val()); ValueRange type = range(e); out.add(new ValueWay(o.state(), new ValueItem(sign.equals("+") && !f.isReal ? f : f.range != null && type != null ? ValueFact.of(sign.equals("-") ? f.range.cast(type).negated(type) : f.range.isOne() ? ValueRange.of(~f.range.low()) : type) :  ValueFact.of(Code.type(e))))); } return out; }
    if (e instanceof PostfixExpression p) return step(p, p.getOperand(), p.getOperator() == PostfixExpression.Operator.INCREMENT, false, s);
    if (e instanceof ConditionalExpression c) { List<ValueState> yes = new ArrayList<>(), no = new ArrayList<>(); test(c.getExpression(), List.of(s), yes, no); List<ValueWay> out = new ArrayList<>(typed(c.getThenExpression(), eval(c.getThenExpression(), yes))); out.addAll(typed(c.getElseExpression(), eval(c.getElseExpression(), no))); return out; }
    if (e instanceof CastExpression c) return cast(c, s);
    if (e instanceof ArrayAccess a) return element(a, s, true);
    if (e instanceof MethodInvocation c) return invoke(c, s); if (e instanceof SuperMethodInvocation c) return call(c, c.resolveMethodBinding(), null, null, c.arguments(), List.of(s));
    if (e instanceof ClassInstanceCreation c) return make(c, s);
    if (e instanceof ArrayCreation a) { List<ValueWay> now = just(s, ValueFact.SOME); for (Object d : a.dimensions()) { List<ValueWay> next = new ArrayList<>(); for (ValueWay o : now) for (ValueWay n : eval((Expression) d, o.state())) { ValueRange count = n.state().fact(n.val()).range; boolean isBelow = count != null && count.high() < 0; found.negative((Expression) d, isBelow); if (count != null && count.low() < 0) raise(n.state(), LENGTH); if (!isBelow) next.add(n); } now = next; } List<ValueWay> out = new ArrayList<>(); for (ValueWay o : now) { ValueFact n = a.dimensions().size() == 1 ? o.state().fact(o.val()) : null; ValueRange size = a.getInitializer() != null ? ValueRange.of(a.getInitializer().expressions().size()) : n != null && n.range != null ? n.range.atLeast(0) : ValueRange.COUNT; if (a.getInitializer() != null) for (ValueWay i : eval(a.getInitializer(), o.state())) out.add(new ValueWay(i.state(), new ValueItem(ValueFact.SOME.typed(Code.type(e), true).sized(size)))); else out.add(new ValueWay(o.state(), new ValueItem(ValueFact.SOME.typed(Code.type(e), true).own(true).sized(size)))); } return out; }
    if (e instanceof ArrayInitializer a) { List<ValueState> now = List.of(s); for (Object x : a.expressions()) now = states(eval((Expression) x, now)); List<ValueWay> out = new ArrayList<>(); for (ValueState n : now) out.add(new ValueWay(n, new ValueItem(ValueFact.SOME.typed(Code.type(e), true).sized(ValueRange.of(a.expressions().size()))))); return out; }
    if (e instanceof LambdaExpression l) { boolean isAtOnce = functions.isAtOnce(l); if (!isAtOnce) s = captured(l.getBody(), s); lambda(l, isAtOnce ? s : s.later()); return just(s, ValueFact.SOME); } if (e instanceof ExpressionMethodReference m) { if (m.getExpression() instanceof Name n && n.resolveBinding() instanceof ITypeBinding) { functions.gives(m); functions.refer(m, input, null); return just(s, ValueFact.SOME); } List<ValueWay> out = new ArrayList<>(); for (ValueWay o : eval(m.getExpression(), s)) { ValueWay there = there(m.getExpression(), o, m.getExpression(), ValueFindings.Kind.USE); if (there == null) continue; ValueState on = functions.isAtOnce(m) ? there.state() : shared(there.val(), there.state()), then = on == there.state() ? on : on.later(); functions.refer(m, input, then.fact(there.val())); out.add(new ValueWay(on, new ValueItem(ValueFact.SOME))); } return out; }
    if (e instanceof SwitchExpression w) { choose(w, w.getExpression(), w.statements(), List.of(s)); List<ValueWay> out = breaks.remove(w); return out == null ? List.of() : out; }
    if (e instanceof VariableDeclarationExpression d) { List<ValueState> now = List.of(s); for (Object f : d.fragments()) now = declare((VariableDeclaration) f, now); return outs(now); }
    if (e instanceof CreationReference m) { functions.refer(m, input, null); return just(s, ValueFact.SOME); }
    if (e instanceof TypeLiteral t && t.getType().resolveBinding() != null) return just(s, ValueFact.constant(List.of(t.getType().resolveBinding().getKey()))); if (e instanceof TypeLiteral || e instanceof MethodReference) return just(s, ValueFact.SOME); return just(s, ValueFact.of(Code.type(e)));
  }
  private static boolean isTest(Expression e) {
    if (e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression || e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return true; if (!(e instanceof InfixExpression i)) return false; return switch (i.getOperator().toString()) { case "&&", "||", "==", "!=", "<", "<=", ">", ">=" -> true; case "&", "|", "^" -> Code.isPrimitive(Code.type(e), "boolean"); default -> false; };
  }
  private static ValueRange range(Expression e) { ITypeBinding t = Code.type(e); return t == null ? null : ValueRange.ofType(t.getName()); }

  /** A variable, a field or "this". */
  List<ValueWay> read(Expression e, ValueState s) {
    if (e instanceof ThisExpression t) { ValuePlace p = self(t, t.getQualifier() == null ? null : t.resolveTypeBinding()); return List.of(new ValueWay(s, new ValueItem(p, s.fact(p)))); }
    IVariableBinding v = Code.variable(e); if (v == null) { if (e instanceof FieldAccess f) return blind(f.getExpression(), s, e); return just(s, ValueFact.of(Code.type(e))); } v = v.getVariableDeclaration();
    if (!v.isField()) { ValuePlace p = local(v); return List.of(new ValueWay(s, new ValueItem(p, s.fact(p)))); }
    if (v.getDeclaringClass() == null) { Expression array = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; if (array == null) return just(s, ValueFact.of(ValueRange.COUNT)); List<ValueWay> out = new ArrayList<>(); for (ValueWay o : eval(array, s)) { ValueWay there = there(array, o, array, ValueFindings.Kind.USE); if (there != null) out.add(new ValueWay(there.state(), sizeOf(there.val(), there.state()))); } return out; }
    if (Modifier.isStatic(v.getModifiers()) || e instanceof SimpleName || e instanceof SuperFieldAccess) return of(field(v, Modifier.isStatic(v.getModifiers()) ? null : self(e, v.getDeclaringClass())), v, s);
    Expression from = e instanceof QualifiedName q ? q.getQualifier() : ((FieldAccess) e).getExpression(); List<ValueWay> out = new ArrayList<>(); if (v.getConstantValue() != null) { for (ValueWay o : eval(from, s)) out.add(new ValueWay(o.state(), new ValueItem(known.born.field(v, isEarly, owner)))); return out; } for (ValueWay o : eval(from, s)) { ValueWay there = there(from, o, from, ValueFindings.Kind.USE); if (there != null) out.addAll(of(there.val().place() == null ? null : field(v, there.val().place()), v, there.state())); } return out;
  }
  private List<ValueWay> of(ValuePlace p, IVariableBinding v, ValueState s) { if (p != null) s = s.shared(p); return p == null ? just(s, known.born.any(v, isEarly, owner)) : List.of(new ValueWay(s, new ValueItem(p, s.fact(p)))); }
  private List<ValueWay> blind(Expression inner, ValueState s, Expression e) { List<ValueWay> out = new ArrayList<>(); for (ValueWay o : eval(inner, s)) out.add(new ValueWay(o.state(), new ValueItem(ValueFact.of(Code.type(e))))); return out; }
  /** Where an expression that gets a value keeps it. The value of an ValueWay is the place; none for something that nobody follows. */
  private List<ValueWay> target(Expression e, ValueState s) { e = Code.bare(e); if (e instanceof ArrayAccess a) return element(a, s, false); return read(e, s); }
  private List<ValueWay> element(ArrayAccess a, ValueState s, boolean isRead) {
    List<ValueWay> out = new ArrayList<>(); for (ValueWay o : eval(a.getArray(), s)) for (ValueWay i : eval(a.getIndex(), o.state())) {
      ValueWay there = there(a.getArray(), new ValueWay(i.state(), o.val()), a, ValueFindings.Kind.ARRAY); if (there == null) continue; ValueState n = there.state(); ValueItem size = sizeOf(there.val(), n); int how = n.between(i.val(), size); ValueFact at = n.fact(i.val()); boolean isOut = (how & ValueState.LESS) == 0 || n.fact(size).range instanceof ValueRange all && all.high() == 0 || at.range != null && at.range.high() < 0; found.index(a, isOut); raise(n, INDEX); if (isOut) continue; ValueItem index = i.val().place() != null || at.range == null ? i.val() : new ValueItem(null, at.ranged(at.range.atLeast(0)), i.val().near(), i.val().how()); ValueState in = n.where(index, size, ValueState.LESS); if (in != null) in = in.where(index, new ValueItem(ValueFact.of(ValueRange.NO)), ValueState.SAME | ValueState.MORE); if (in == null) continue;
      ValueRange count = in.fact(size).range, where = at.range == null ? null : at.range.cut(ValueRange.of(0, count == null ? Integer.MAX_VALUE : count.high() - 1), ValueState.SAME); if (where != null && where.isEmpty()) where = null; ValuePlace from = there.val().place(), p = from != null && where != null && where.isOne() ? element(where.low(), from, Code.type(a)) : null; ValueState now = in;
      ValueFact any = isRead && (p == null || in.fact(p).equals(p.usual)) ? a.getArray() instanceof ArrayCreation ? null : known.arrays.union(a.getArray(), where, k -> from == null ? null : element(now, k, from, Code.type(a))) : null; if (p != null) in = in.with(p, any != null ? any : in.fact(p).equals(p.usual) ? in.twin(p) : in.fact(p));
      out.add(new ValueWay(in, p == null ? new ValueItem(any != null ? any : ValueFact.of(Code.type(a))) : new ValueItem(p, in.fact(p))));
    } return out;
  }
  private ValuePlace element(long index, ValuePlace array, ITypeBinding type) { return place(ValuePlace.Kind.ELEMENT, index, array, type, ValueFact.of(type), false); }
  /** What is known about an element, or null. */
  private ValueFact element(ValueState s, long index, ValuePlace array, ITypeBinding type) { ValuePlace p = element(index, array, type); return s.fact(p).equals(p.usual) ? null : s.fact(p); }
  /** An element got a value, and nobody knows which one: none of them is sure any more. */
  private ValueState scattered(Expression to, ValueState s) {
    // Whoever writes to an unknown element of a field that can get another array loses its length too.
    if (Code.bare(to) instanceof ArrayAccess a && Code.variable(Code.bare(a.getArray())) instanceof IVariableBinding v && v.isField() && !Modifier.isFinal(v.getModifiers())) for (ValuePlace p : List.copyOf(places)) if (p.kind == ValuePlace.Kind.FIELD && p.what.equals(v.getVariableDeclaration())) s = s.with(p, s.fact(p).sized(null)).free(size(p));
    return Code.bare(to) instanceof ArrayAccess a ? s.scattered(Code.bare(a.getArray()) instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding v && !v.isField() ? local(v) : null, Code.type(a)) : s;
  }
  private List<ValueWay> assign(Assignment a, ValueState s) {
    List<ValueWay> out = new ArrayList<>(); Expression to = a.getLeftHandSide(); String sign = a.getOperator().toString(); sign = sign.substring(0, sign.length() - 1); boolean isBoolean = Code.isPrimitive(Code.type(to), "boolean");
    if (sign.isEmpty() && isSure(Code.variable(to))) wants(a.getRightHandSide(), ValueFindings.Kind.ASSIGN);
    ArrayInitializer list = sign.isEmpty() && Code.bare(a.getRightHandSide()) instanceof ArrayCreation c ? c.getInitializer() : null;
    for (ValueWay t : target(to, s)) for (ValueWay o : list != null && t.val().place() != null ? List.of(t) : eval(a.getRightHandSide(), t.state())) {
      ValuePlace p = t.val().place(); if (list != null && p != null) { for (ValueState n : elements(p, list, List.of(t.state()))) out.add(new ValueWay(n, new ValueItem(p, n.fact(p)))); continue; } if (p == null) o = new ValueWay(scattered(to, o.state()), o.state().loose(o.val())); if (sign.isEmpty()) { o = new ValueWay(o.state(), converted(o.val(), a.getRightHandSide(), Code.type(to), o.state())); if (p != null && p.kind == ValuePlace.Kind.LOCAL && counted.contains(p.what) && o.state().fact(p).range != null) { keep(p, new ValueItem(next(o.state().fact(p), ValueRange.ofType(p.type.getName()))), o.state(), out); continue; } if (p != null) found.same(a, o.state().cast == null && isSame(o.state(), new ValueItem(p, null), o.val()) && !isPart(p, o.val().place()) && !(p.kind == ValuePlace.Kind.FIELD && Code.around(a, BodyDeclaration.class) instanceof Initializer) && !isFresh(a.getRightHandSide(), o.val()) && !isAsked(a, t.state().fact(p)) && !(isBorn && p.kind == ValuePlace.Kind.FIELD && o.state().fact(o.val()).equals(ValueFact.empty(p.type)))); int first = out.size(); keep(p, o.val(), passed(o.state(), o.val(), a.getRightHandSide()), out); if (p != null) for (int i = first; i < out.size(); i++) out.set(i, new ValueWay(sized(a.getRightHandSide(), o.val(), p, out.get(i).state()), out.get(i).val())); continue; }
      if (!isBoolean || p == null) { ValueFact old = p == null ? ValueFact.of(Code.type(to)) : o.state().fact(p); if (to.resolveUnboxing() || Code.isBox(Code.type(to))) old = old.there(ValueFact.There.YES); ValueFact by = o.state().fact(o.val()), next = p != null && p.kind == ValuePlace.Kind.LOCAL && counted.contains(p.what) && old.range != null ? next(old, ValueRange.ofType(p.type.getName())) : looped(a, sign, Code.isString(to) ? joined(old, Code.type(to), by, Code.type(a.getRightHandSide()), Code.type(to)) : result(sign, old, by, Code.type(to), p != null && p == o.val().place()), old, kind(Code.type(a.getRightHandSide())) <= kind(Code.type(to)) ? by : ValueFact.ANY); if (Code.isString(to)) found.value(to, old, o.state()); if (p != null && Code.isWhole(p.type)) found.same(a, !(a.getParent() instanceof ForStatement && (sign.equals("+") || sign.equals("-"))) && isNothing(sign, old.range, by.range, next.range) && !(sign.equals("+") && (o.val().place() == p || Code.variable(a.getRightHandSide()) instanceof IVariableBinding v && v.isParameter()))); if (p != null && Code.is(p.type, "java.lang.Boolean")) found.left(a, old.truth()); keep(p, moved(p, sign, old, by, next), o.state(), out); continue; }
      // Whether a true or false changes depends on what it was.
      found.left(a, o.state().fact(p).truth()); for (boolean x : new boolean[] { false, true }) for (boolean y : new boolean[] { false, true }) { ValueState n = o.state().learn(new ValueItem(p, null), ValueFact.of(x)); if (n != null) n = n.learn(o.val(), ValueFact.of(y)); if (n == null || o.val().place() == null && Boolean.valueOf(!y).equals(o.val().fact().truth())) continue; boolean next = sign.equals("&") ? x && y : sign.equals("|") ? x || y : x != y; found.same(a, next == x); keep(p, new ValueItem(ValueFact.of(next)), n, out); }
    } return merged(out);
  }
  /** Whether "x op= y" leaves a whole number as it is: "x += 0", "x *= 1". Bits count only where the number itself is known. */
  private static boolean isNothing(String sign, ValueRange old, ValueRange by, ValueRange next) {
    if (old == null || by == null) return false; boolean isZero = ValueRange.NO.equals(old), byZero = ValueRange.NO.equals(by); return switch (sign) {
      case "+", "-", "<<" -> byZero; case ">>>" -> byZero || isZero; case ">>" -> byZero || isZero || old.isOne() && old.low() == -1; case "*", "/" -> isZero || by.isOne() && by.low() == 1;
      case "%" -> isZero || by.low() > 0 && old.low() > -by.low() && old.high() < by.low(); default -> old.isOne() && next != null && next.isOne() && old.low() == next.low(); };
  }
  /** Texts are left out: whether two of them are the same object is another question. 0.0 and -0.0 are equal, but not the same. */
  private static boolean isSame(ValueState s, ValueItem a, ValueItem b) { ValueFact x = s.fact(a), y = s.fact(b); if (x.isReal && y.isReal) return x.from == x.to && x.from == y.from && y.from == y.to && x.from != 0 && !x.canBeNaN && !y.canBeNaN; return !x.isReal && !y.isReal && (!Code.is(a.place().type, "java.lang.String") || x.isNull()) && s.between(a, b) == ValueState.SAME && (x.range == null || x.isThere() && y.isThere() || a.place() == b.place()); }
  /** Whether the value comes from a new box, or from "x && y": that only gives the old value when the variable stands at its end or when its value was known before. */
  private static boolean isAsked(Assignment a, ValueFact old) {
    Expression from = Code.bare(a.getRightHandSide()); if (from instanceof MethodInvocation m) return m.getName().getIdentifier().equals("valueOf") && Code.isBox(Code.type(m)) && Code.isBox(Code.type(a.getLeftHandSide()));
    if (!(from instanceof InfixExpression i) || i.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && i.getOperator() != InfixExpression.Operator.CONDITIONAL_OR || old.truth() != null) return false; List<Expression> parts = Common.operands(i); return Code.variable(Code.bare(parts.get(parts.size() - 1))) instanceof IVariableBinding last ? !last.isEqualTo(Code.variable(a.getLeftHandSide())) : true;
  }
  /** The same field, reached by two names of one object. */
  private static boolean isPart(ValuePlace p, ValuePlace q) { return q != null && p != q && p.kind == ValuePlace.Kind.FIELD && q.kind == ValuePlace.Kind.FIELD && p.what.equals(q.what); }
  /** A place gets a value; the way out has the place itself. */
  private void keep(ValuePlace p, ValueItem v, ValueState n, List<ValueWay> out) {
    if (p == null) { out.add(new ValueWay(shared(v, n), v)); return; } if (Code.isPrimitive(p.type, "float") && n.fact(v).isReal) v = new ValueItem(rounded(n.fact(v))); if (n.fact(v).isOwn && p.kind != ValuePlace.Kind.LOCAL) { n = shared(v, n); v = new ValueItem(v.place(), n.fact(v).own(false)); } ValueState after = n.write(p, v); out.add(new ValueWay(after, new ValueItem(p, after.fact(p))));
  }
  private static ValueFact rounded(ValueFact f) { return ValueFact.real((float) f.from, (float) f.to, f.canBeNaN); }
  /** A sum in a loop: the next round may make it any number of its type. */
  private static ValueFact looped(Expression at, String sign, ValueFact f, ValueFact before, ValueFact by) {
    if (f.range == null || !(sign.equals("+") || sign.equals("-") || sign.equals("*") || sign.equals("<<"))) return f; ValueRange all = range(at); if (all == null) return f; for (ASTNode up = at.getParent(); up != null && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression); up = up.getParent()) if (Code.isLoop(up)) return f.ranged(before.range == null || by.range == null ? f.range.later(all) : before.range.isOne() && sign.equals("+") && !by.range.isOne() ? f.range.looped(sign, by.range, before.range, all) : f.range.looped(sign, before.range, by.range, all)); return f;
  }
  /** What "p + by" is, told as more than p was, unless it ran over the end of the type. The way down says nothing. */
  private static ValueItem moved(ValuePlace p, String sign, ValueFact old, ValueFact by, ValueFact next) {
    if (p == null || !sign.equals("+") || old.range == null || by.range == null || by.range.low() <= 0 || p.type == null) return new ValueItem(next); ValueRange all = ValueRange.ofType(p.type.getName()); return all == null || old.range.high() > all.high() - by.range.high() ? new ValueItem(next) : new ValueItem(null, next, p, ValueState.MORE);
  }
  private List<ValueWay> step(Expression e, Expression operand, boolean up, boolean isAfter, ValueState s) {
    List<ValueWay> out = new ArrayList<>(); IVariableBinding v = Code.variable(Code.bare(operand)); boolean counts = v != null && counted.contains(v.getVariableDeclaration());
    for (ValueWay t : target(operand, s)) {
      if (Code.type(operand) != null && !Code.type(operand).isPrimitive()) { t = there(operand, t, operand, ValueFindings.Kind.UNBOX); if (t == null) continue; }
      ValuePlace p = t.val().place(); ValueState n = t.state(); ValueFact old = p == null ? ValueFact.of(Code.type(operand)) : n.fact(p); ITypeBinding type = Code.type(operand); ValueRange all = type == null ? null : ValueRange.ofType(type.getName()); ValueFact next;
      if (counts && old.range != null && all != null) next = next(old, all); else next = looped(e, "+", result(up ? "+" : "-", old, ValueFact.TRUE, type), old, ValueFact.TRUE); if (type != null && !type.isPrimitive()) next = next.there(ValueFact.There.YES);
      ValueItem before = new ValueItem(old); if (p == null) { out.add(new ValueWay(scattered(operand, n), new ValueItem(isAfter ? next : old))); continue; } ValueState after = n.write(p, moved(p, up ? "+" : "-", old, ValueFact.TRUE, next)); out.add(new ValueWay(after, isAfter ? new ValueItem(p, after.fact(p)) : before));
    } return out;
  }
  private static ValueFact next(ValueFact old, ValueRange all) { return ValueFact.of(ValueRange.of(old.range.low() == Long.MAX_VALUE ? old.range.low() : old.range.low() + 1, all.high())); }
  private static ValueFact result(String sign, ValueFact a, ValueFact b, ITypeBinding type, boolean isTwice) { return isTwice && a.range != null && (sign.equals("-") || sign.equals("^")) ? ValueFact.of(ValueRange.NO) : result(sign, a, b, type); }
  private static ValueFact result(String sign, ValueFact a, ValueFact b, ITypeBinding type) {
    if (type == null) return ValueFact.ANY; ValueRange all = type.isPrimitive() || Code.isBox(type) ? ValueRange.ofType(type.getName()) : null; if (all != null && a.range != null && b.range != null) return ValueFact.of(all.equals(ValueRange.LONG) || all.equals(ValueRange.INT) ? ValueRange.of(sign, a.range, b.range, all) : ValueRange.of(sign, a.range, b.range, ValueRange.INT).cast(all)); if (Code.isFloating(type)) { Double x = one(a), y = one(b); if (x != null && y != null) return real(sign, x, y, Code.boxed(type).equals("Float")); } return ValueFact.of(type).there(ValueFact.There.YES);
  }
  /** The one number that a value is, null when it can be more. */
  private static Double one(ValueFact f) { return f.range != null && f.range.isOne() ? (Double) (double) f.range.low() : f.isReal && f.from == f.to && !f.canBeNaN ? (Double) f.from : null; }
  private static ValueFact real(String sign, double x, double y, boolean isFloat) { double n = switch (sign) { case "+" -> x + y; case "-" -> x - y; case "*" -> x * y; case "/" -> y == 0 ? Double.NaN : x / y; default -> x % y; }; if (isFloat) n = (float) n; return Double.isNaN(n) ? ValueFact.real(Double.NEGATIVE_INFINITY, Double.POSITIVE_INFINITY, true) : ValueFact.real(n, n, false); }
  private List<ValueWay> compute(InfixExpression i, ValueState s) {
    List<Expression> parts = Common.parts(i); String sign = i.getOperator().toString(); ITypeBinding type = Code.type(i); boolean isText = Code.is(type, "java.lang.String"); List<ValueWay> now = eval(parts.get(0), s);
    for (int k = 1; k < parts.size(); k++) {
      List<ValueWay> next = new ArrayList<>(); Expression right = parts.get(k); boolean isLoose = !functions.isCalm(right); ITypeBinding here = k == parts.size() - 1 ? type : wider(Code.type(parts.get(0)), Code.type(right), type);
      for (ValueWay a : now) for (ValueWay b : eval(right, a.state())) {
        ValueFact x = isLoose ? a.state().fact(a.val()) : b.state().fact(a.val()), y = b.state().fact(b.val()); if (isText) { next.add(new ValueWay(b.state(), new ValueItem(joined(x, k == 1 ? Code.type(parts.get(0)) : type, y, Code.type(right), type)))); continue; }
        if ((sign.equals("/") || sign.equals("%")) && here != null && Code.isWhole(here) && y.range != null) { boolean isZero = y.range.equals(ValueRange.NO); if (isZero || y.range.has(0)) raise(b.state(), MATH); if (isZero) continue; }
        Object by = right.resolveConstantExpressionValue(); ValuePlace from = a.val().place(); if (by instanceof Integer n && from != null && Code.isWhole(here) && from.type != null && here.getName().equals(from.type.getName())) {
          if (n == 0 && (sign.equals("+") || sign.equals("-") || sign.equals("<<") || sign.equals(">>") || sign.equals(">>>")) || n == 1 && (sign.equals("*") || sign.equals("/"))) { next.add(new ValueWay(b.state(), a.val())); continue; }
          if (sign.equals("%") && n != 0 && !x.range.isOne()) { ValuePlace p = place(ValuePlace.Kind.REST, (long) n, from, here, ValueFact.of(ValueRange.of("%", ValueRange.ofType(here.getName()), y.range, ValueRange.INT)), from.isFixed); ValueState at = b.state(); ValueRange rest = at.fact(p).range;
            // What was learned about the rest goes when the number itself has lost it.
            if (rest != null && x.range != null && !x.range.dividing(n, rest).equals(x.range)) at = at.with(p, at.fact(p).ranged(ValueRange.of("%", ValueRange.ofType(here.getName()), y.range, ValueRange.INT))); at = at.learn(new ValueItem(p, null), result(sign, x, y, here)); if (at != null) next.add(new ValueWay(at, new ValueItem(p, at.fact(p)))); continue; }
        }
        ValueFact f = looped(i, sign, result(sign, x, y, here), x, y); if (sign.equals("-") && !isLoose && f.range != null && k == 1) { int how = b.state().between(a.val(), b.val()); if (isPlace(a.val()) && isPlace(b.val())) f = how == ValueState.SAME ? ValueFact.of(ValueRange.NO) : (how & ValueState.SAME) == 0 ? f.ranged(f.range.without(0)) : f; } ValueItem v = new ValueItem(f); if (from != null && !isLoose && !(f.range != null && f.range.isLooped()) && y.range != null && x.range != null && Code.isWhole(here) && Code.type(parts.get(0)) != null && here.getName().equals(Code.type(parts.get(0)).getName()) && (sign.equals("+") || sign.equals("-")) && !y.range.has(0)) { boolean fits = x.range.fits(sign, y.range, ValueRange.ofType(here.getName())), isMore = sign.equals("+") == y.range.low() > 0; v = new ValueItem(null, f, from, !fits || y.range.low() < 0 && y.range.high() > 0 ? ValueState.OTHER : isMore ? ValueState.MORE : ValueState.LESS); } next.add(new ValueWay(b.state(), v));
      } now = merged(next);
    } return now;
  }
  /** A text made of two values. */
  private static ValueFact joined(ValueFact a, ITypeBinding left, ValueFact b, ITypeBinding right, ITypeBinding type) { String x = text(a, left), y = text(b, right); return x != null && y != null ? ValueFact.text(x + y) : ValueFact.SOME.typed(type, true).sized(ValueRange.of(Math.min(Integer.MAX_VALUE, least(a, x, left) + least(b, y, right)), Integer.MAX_VALUE)); }
  private static String text(ValueFact f, ITypeBinding t) { if (f.isNull()) return t != null && t.isNullType() ? "null" : null; if (f.constant instanceof String s && f.isThere()) return s; if (f.range == null || !f.range.isOne() || !f.isThere()) return null; long n = f.range.low(); return Code.isPrimitive(t, "char") ? String.valueOf((char) n) : Code.isPrimitive(t, "boolean") ? String.valueOf(n != 0) : Code.isWhole(t) ? String.valueOf(n) : null; }
  /** The number of characters that a value has at least. */
  private static long least(ValueFact f, String text, ITypeBinding t) { return text != null ? text.length() : t != null && t.isPrimitive() ? Code.isPrimitive(t, "boolean") ? 4 : 1 : f.isThere() && f.size != null ? f.size.low() : 0; }
  private static ITypeBinding wider(ITypeBinding a, ITypeBinding b, ITypeBinding all) { return a != null && b != null && Code.isWhole(a) && Code.isWhole(b) && !a.getName().equals("long") && !b.getName().equals("long") && all != null && all.getName().equals("long") ? null : all; }
  private List<ValueWay> cast(CastExpression c, ValueState s) {
    List<ValueWay> out = new ArrayList<>(); ITypeBinding to = c.getType().resolveBinding(), from = Code.type(c.getExpression()); for (ValueWay o : eval(c.getExpression(), s)) {
      ValueState n = o.state(); ValueFact f = n.fact(o.val()); if (to == null) { out.add(new ValueWay(n, new ValueItem(ValueFact.ANY))); continue; }
      if (to.isPrimitive()) { if (from != null && !from.isPrimitive() && !c.getExpression().resolveUnboxing()) { ValueWay there = there(uncast(c.getExpression()), o, uncast(c.getExpression()), ValueFindings.Kind.UNBOX); if (there == null) continue; n = there.state(); f = n.fact(there.val()); } ValueRange all = ValueRange.ofType(to.getName()); if (all != null) { if (f.range != null && all.has(f.range) && kind(from) == kind(to)) out.add(new ValueWay(n, from.isPrimitive() && o.val().place() != null ? new ValueItem(o.val().place(), f) : new ValueItem(ValueFact.of(f.range)))); else out.add(new ValueWay(n, new ValueItem(ValueFact.of(f.range != null ? f.range.cast(all) : f.isReal ? whole(f, all) : all)))); } else if (Code.isFloating(to)) out.add(new ValueWay(n, new ValueItem(f.range != null ? ValueFact.real(f.range.low(), f.range.high(), false) : f.isReal && kind(from) == kind(to) ? f : ValueFact.of(to)))); else out.add(new ValueWay(n, new ValueItem(ValueFact.of(to)))); continue; }
      if (f.isNull() || from != null && from.isPrimitive()) { out.add(new ValueWay(f.isNull() && !ValueFact.isKind(from, to) && !(Code.bare(c.getExpression()) instanceof NullLiteral) ? n.past(c) : n, from != null && from.isPrimitive() ? new ValueItem(f.there(ValueFact.There.YES)) : o.val())); continue; } Boolean is = f.isOf(from, to); found.cast(c, is, f, n); if (Boolean.TRUE.equals(is)) { out.add(new ValueWay(n, o.val())); continue; } raise(n, CAST);
      // The code behind a cast that fails is read on, but only casts are reported there.
      if (is != null) { ValueState on = n.where(o.val(), NULL, ValueState.OTHER); if (on != null) out.add(new ValueWay(on.past(c.getType()), new ValueItem(ValueFact.SOME.typed(to, false)))); if (f.isThere()) continue; ValueState none = n.where(o.val(), NULL, ValueState.SAME); if (none != null) out.add(new ValueWay((f.there == ValueFact.There.OPEN ? none.shaky() : none).past(c), NULL)); continue; } ValueFact more = ValueFact.ANY.typed(to, false); ValueState after = n.learn(o.val(), more); if (after != null) out.add(new ValueWay(after, o.val().place() != null ? new ValueItem(o.val().place(), after.fact(o.val())) : new ValueItem(f.typed(to, false))));
    } return out;
  }

  /** A number without what stands behind its point. Too large ones become the last of their type, and what is no number becomes 0. */
  private static ValueRange whole(ValueFact f, ValueRange type) { if (f.from > f.to) return type; ValueRange wide = type.equals(ValueRange.LONG) ? type : ValueRange.INT; long low = Math.clamp((long) f.from, wide.low(), wide.high()), high = Math.clamp((long) f.to, wide.low(), wide.high()); if (f.canBeNaN) { low = Math.min(low, 0); high = Math.max(high, 0); } return ValueRange.of(low, high).cast(type); }

  /** A value that must be there: tells the findings when it may not, and goes on with what is left. */
  private ValueWay there(Expression e, ValueWay o, ASTNode at, ValueFindings.Kind kind) {
    ValueFact f = o.state().fact(o.val()); if (kind != ValueFindings.Kind.UNBOX || isPlain(e) && !(outside(e) instanceof YieldStatement)) found.there(at, e, kind, f.there, o.state()); boolean isOver = ends(at, f.isNull(), o.state()) && (isNeeding || f.there != ValueFact.There.HEARD); if (f.isThere()) return o; if (!frames.isEmpty()) { ValueState none = o.state().where(o.val(), NULL, ValueState.SAME); if (none != null) raise(f.there == ValueFact.There.OPEN ? none.shaky() : none, NONE); } if (isOver) return null; if (f.isNull()) { ValueFact any = ValueFact.of(Code.type(e)).there(ValueFact.There.YES); ValuePlace p = o.val().place(); if (Code.name(Code.type(e)).startsWith("java.util.Optional")) any = any.sized(ValueRange.YES); return p == null ? new ValueWay(o.state(), new ValueItem(any)) : new ValueWay(o.state().write(p, new ValueItem(any)), new ValueItem(p, any)); } ValueFact now = f.there(ValueFact.There.YES);
    if (o.val().place() == null) return new ValueWay(o.state(), new ValueItem(now)); ValueState s = o.state().learn(o.val(), ValueFact.SOME); return s == null ? null : new ValueWay(s, new ValueItem(o.val().place(), s.fact(o.val())));
  }

  // ---- calls
  private List<ValueWay> invoke(MethodInvocation c, ValueState s) {
    IMethodBinding m = c.resolveMethodBinding(); Expression from = c.getExpression(); if (from == null || from instanceof Name n && n.resolveBinding() instanceof ITypeBinding) return call(c, m, null, null, c.arguments(), List.of(s)); if (m != null && Modifier.isStatic(m.getModifiers())) return call(c, m, null, null, c.arguments(), states(eval(from, s)));
    List<ValueWay> out = new ArrayList<>(); for (ValueWay o : eval(from, s)) { ValueWay there = there(from, o, c.getName(), ValueFindings.Kind.CALL); if (there != null) out.addAll(call(c, m, from, there.val(), c.arguments(), List.of(there.state()))); } return out;
  }
  /** The Optional whose value a function gets that is looked at now, and what is known about its argument. */
  private ValueItem full; private ValueFact input;
  private record Given(ValueState state, List<ValueItem> all) {}
  private List<ValueWay> call(ASTNode at, IMethodBinding by, Expression from, ValueItem on, List<?> arguments, List<ValueState> in) {
    // In code with errors a name finds its method also when the arguments don't fit.
    IMethodBinding m = by != null && (by.isVarargs() ? arguments.size() >= by.getParameterTypes().length - 1 : arguments.size() == by.getParameterTypes().length) ? by : null;
    List<Given> now = new ArrayList<>(); for (ValueState s : in) now.add(new Given(s, List.of()));
    ValueItem was = full; ValueFact old = input; boolean isOptional = on != null && m != null && Code.is(m.getDeclaringClass(), "java.util.Optional") && m.getName().matches("ifPresent|map|flatMap|filter"); full = isOptional ? on : m != null && !in.isEmpty() && Code.isA(m.getDeclaringClass(), "java.util.stream.BaseStream") ? streamed(from, in.get(0)) : null; try { for (int i = 0; i < arguments.size(); i++) { Expression a = (Expression) arguments.get(i); if (m != null && !isPlain(a) && i < m.getParameterTypes().length && known.wants(m, i)) wants(a, ValueFindings.Kind.ARGUMENT); List<Given> next = new ArrayList<>(); for (Given g : now) { input = isOptional ? results.inside(from, on, g.state) : at instanceof MethodInvocation c && functions.source(c, m) instanceof Expression stream && ValueFunctions.isFed(m, i) ? functions.input(c, stream, i) : i > 0 && m != null && Code.isA(m.getDeclaringClass(), "java.util.Map") && g.state.fact(g.all.get(0)).isThere() ? ValueFact.SOME : null; next.addAll(next(a, List.of(g))); } now = next; } } finally { full = was; input = old; }
    List<ValueWay> out = new ArrayList<>(); for (Given g : now) { ValueState s = given(m, arguments, g); if (s != null) out.addAll(result(at, m, from, on, arguments, s, g)); } return out;
  }
  /** "o.stream().map(…)": the functions only run when the Optional has a value. */
  private ValueItem streamed(Expression from, ValueState s) {
    for (Expression e = Code.bare(from); e instanceof MethodInvocation c && Code.method(c) instanceof IMethodBinding m; e = Code.bare(c.getExpression())) if (Code.is(m.getDeclaringClass(), "java.util.Optional")) return m.getName().equals("stream") && Code.bare(c.getExpression()) instanceof Name n ? read(n, s).get(0).val() : null; else if (!Code.isA(m.getDeclaringClass(), "java.util.stream.BaseStream")) return null; return null;
  }
  /** Evaluates one more argument. */
  private List<Given> next(Expression a, List<Given> in) { List<Given> next = new ArrayList<>(); boolean isAlone = functions.isCalm(a); for (Given g : in) for (ValueWay o : eval(a, g.state)) { List<ValueItem> all = new ArrayList<>(); for (ValueItem v : g.all) all.add(isAlone ? v : new ValueItem(o.state().fact(v))); all.add(o.val()); next.add(new Given(o.state(), all)); } if (next.size() > 4 * MOST_STATES) throw new TooMuch(); return next; }
  /** Looks at the arguments: some methods want a value for them. */
  private ValueState given(IMethodBinding m, List<?> arguments, Given g) {
    ValueState s = g.state; if (m == null) return s; for (int i = 0; i < arguments.size(); i++) { Expression a = (Expression) arguments.get(i); if (isPacked(m, i, arguments)) break; ValueFact f = s.fact(g.all.get(i)); if (Code.type(a) != null && Code.type(a).isPrimitive() || !known.wants(m, i)) continue; if (isPlain(a)) found.there(Code.bare(uncast(a)), Code.bare(uncast(a)), ValueFindings.Kind.ARGUMENT, f.there, s); boolean isOver = ends(a, f.isNull(), s); if (f.isThere()) continue; if (f.isNull()) { raise(s, NONE); if (isOver) return null; ValuePlace p = g.all.get(i).place(); if (p != null) s = s.write(p, new ValueItem(ValueFact.of(p.type).there(ValueFact.There.YES))); continue; } ValueState next = s.learn(g.all.get(i), ValueFact.SOME); if (next == null) return null; s = next; } return s;
  }
  /** Whether an argument goes into the array of a variable parameter. */
  private static boolean isPacked(IMethodBinding m, int i, List<?> arguments) { int last = m.getParameterTypes().length - 1; return m.isVarargs() && i >= last && !(i == last && arguments.size() == last + 1 && Code.type((Expression) arguments.get(i)) instanceof ITypeBinding t && (t.isArray() || t.isNullType())); }
  /** The state for a "catch": a method that failed may have got null where it wants something. */
  private static ValueState unsure(List<ValueItem> given, ValueState before, ValueState s) { for (ValueItem v : given) if (v.place() != null && s.fact(v).isThere() && !before.fact(v).isThere()) s = s.with(v.place(), s.fact(v).there(before.fact(v).there)); return s; }
  private List<ValueWay> result(ASTNode at, IMethodBinding m, Expression from, ValueItem on, List<?> arguments, ValueState s, Given before) {
    List<ValueItem> given = before.all; if (at instanceof ClassInstanceCreation c && m != null && m.getDeclaringClass().isRecord()) for (int i = 0; i < given.size(); i++) functions.inside((Expression) arguments.get(i), s.fact(given.get(i)));
    if (m == null) { raise(s, (Object) null); return just(s.with(self(at, null), s.fact(self(at, null)).own(false)).called(), at instanceof Expression e ? ValueFact.of(Code.type(e)) : ValueFact.ANY); }
    boolean isPure = functions.isPure(at, m, arguments); if (isPure) s = passed(m, given, s); if (isBorn && isPure && on == null && at instanceof MethodInvocation && !Modifier.isStatic(m.getModifiers())) s = shared(new ValueItem(self(at, m.getDeclaringClass()), null), s).called(); s = results.filled(at, m, on, s); if (s == null) return List.of(); raise(unsure(given, before.state, s), m); Expression container = ValueLibrary.walks(m) ? from : ValueLibrary.walksArray(m) && !arguments.isEmpty() ? (Expression) arguments.get(0) : null; if (container != null) found.through(container, s.fact(sizeOf(container == from ? on : given.get(0), s)).range); if (on != null && ValueResults.isView(m)) s = shared(on, s); s = results.changed(at, m, on, s); s = results.used(at, m, on, s); if (s == null) return List.of(); List<ValueWay> special = isPure || Code.name(m.getDeclaringClass()).startsWith("java.") ? results.of(at, m, from, on, arguments, s, given) : null; if (special != null) return special;
    if (known.fails(m)) return List.of(); if (at instanceof MethodInvocation && (from == null || Code.bare(from) instanceof ThisExpression) && known.simple(m) instanceof Expression e && !(Code.variable(e) instanceof IVariableBinding v && Modifier.isStatic(v.getModifiers()))) return eval(e, List.of(s)).stream().map(o -> new ValueWay(o.state(), converted(o.val(), e, m.getReturnType(), o.state()))).toList(); ITypeBinding type = at instanceof Expression e ? Code.type(e) : null; ValueKnown.Source source = known.source(m); if (source.field != null && type != null && !(Modifier.isStatic(m.getModifiers()) && known.gives(m) == ValueFact.There.MAYBE)) for (IVariableBinding v : m.getDeclaringClass().getTypeDeclaration().getDeclaredFields()) if (v.getName().equals(source.field)) { ValuePlace p = Modifier.isStatic(v.getModifiers()) ? field(v, null) : on == null ? field(v, self(at, m.getDeclaringClass())) : on.place() == null ? null : field(v, on.place()); return p != null && Modifier.isStatic(v.getModifiers()) && s.fact(p).there == ValueFact.There.MAYBE ? just(s, ValueFact.of(v.getType())) : of(p, v, s); }
    if (at instanceof MethodInvocation && known.component(m) instanceof IVariableBinding v && (on == null || on.place() != null)) return of(field(v, on == null ? self(at, m.getDeclaringClass()) : on.place()), v, s);
    ValueFact f = type == null ? ValueFact.ANY : ValueFact.of(type); if (type != null && !type.isPrimitive()) f = f.there(gives(at, m, on, s)).typed(type, false); if (Code.isA(type, "java.util.Collection") && m.getName().matches("of|empty\\w+") && arguments.isEmpty() || Code.isA(type, "java.util.Map") && m.getName().matches("of|emptyMap") && arguments.isEmpty()) f = f.sized(ValueRange.NO).frozen(true).own(m.getName().startsWith("empty"));
    if (f.there == ValueFact.There.OPEN && lambda(from, m) instanceof ValueFact back && !back.isThere() && back.there != ValueFact.There.OPEN) f = f.there(ValueFact.There.MAYBE);
    List<ValueWay> out = new ArrayList<>(); ValueState rest = s; for (ValueKnown.Rule rule : known.rules(m)) {
      if (rest == null || rule.parameter() >= given.size()) break; ValueItem v = isPacked(m, rule.parameter(), arguments) ? new ValueItem(ValueFact.SOME) : given.get(rule.parameter()); boolean isNull = rule.when() == ValueKnown.Test.NULL || rule.when() == ValueKnown.Test.THERE; ValueItem to = isNull ? NULL : new ValueItem(ValueFact.of(rule.when() == ValueKnown.Test.TRUE)); int how = rule.when() == ValueKnown.Test.THERE ? ValueState.OTHER : ValueState.SAME; boolean isOpen = isNull && rest.fact(v).there == ValueFact.There.OPEN; ValueState yes = rest.where(v, to, how); rest = rest.where(v, to, ValueState.EVERY & ~how); if (isOpen && how == ValueState.SAME && yes != null) yes = yes.shaky(); if (isOpen && how == ValueState.OTHER && rest != null) rest = rest.shaky(); if (yes == null) continue; if (rule.then() == ValueKnown.Result.FAILS) { raise(yes, m); continue; }
      ValueState after = isPure ? yes : left(at, m, arguments, on, given, yes); out.add(new ValueWay(after, rule.then() == ValueKnown.Result.SAME ? handed(v, f.there, after) : new ValueItem(switch (rule.then()) { case NULL -> ValueFact.NOTHING; case TRUE -> ValueFact.TRUE; case FALSE -> ValueFact.FALSE; case THERE -> f.there(ValueFact.There.YES); default -> f; })));
    }
    ValueItem handed = source.same == ValueKnown.SELF ? on != null ? on : new ValueItem(self(at, m.getDeclaringClass()), null) : source.same >= 0 && source.same < given.size() ? given.get(source.same) : null; if (handed != null && out.isEmpty() && rest != null) { rest = isPure ? rest : left(at, m, arguments, on, given, rest); return List.of(new ValueWay(rest, handed(handed, f.there, rest))); }
    if (isPure && given.isEmpty() && out.isEmpty() && type != null && !Code.isA(type, "java.util.stream.BaseStream") && at instanceof MethodInvocation && (on != null || Modifier.isStatic(m.getModifiers()) || known.isPure(m))) return kept(m.getMethodDeclaration().getKey(), m, on != null || Modifier.isStatic(m.getModifiers()) ? on : new ValueItem(self(at, m.getDeclaringClass()), null), rest, f, f); if (!isPure && type != null && !type.isPrimitive() && !Code.isA(type, "java.util.stream.BaseStream") && given.isEmpty() && out.isEmpty() && rest != null && at instanceof MethodInvocation && m.getName().matches("get[^a-z].*")) return kept(m.getMethodDeclaration().getKey(), m, on != null || Modifier.isStatic(m.getModifiers()) ? on : new ValueItem(self(at, m.getDeclaringClass()), null), left(at, m, arguments, on, given, rest), f, f); if (rest != null) out.add(new ValueWay(isPure ? rest : left(at, m, arguments, on, given, rest), new ValueItem(source.rest == null ? f : ValueFact.of(source.rest)))); if (!known.rules(m).isEmpty()) found.fails(at, out.isEmpty()); return out;
  }
  /** The value that a method hands on. What is known about its result counts where nothing is known about the value. */
  private static ValueItem handed(ValueItem v, ValueFact.There there, ValueState s) { ValueFact f = s.fact(v); return there == ValueFact.There.OPEN || f.there != ValueFact.There.OPEN ? v : new ValueItem(null, f.there(there), v.place(), ValueState.SAME); }
  /** Whether an object may be another one each time, though nothing tells it from the last one: what a method gives, or a number in its box. */
  private static boolean isFresh(Expression e, ValueItem v) { e = Code.bare(uncast(e)); return e.resolveBoxing() || Code.method(e) instanceof IMethodBinding m && e instanceof MethodInvocation && !m.getReturnType().isPrimitive() && !ValueLibrary.isSelf(m) && (v.place() == null ? v.how() != ValueState.SAME : v.place().kind != ValuePlace.Kind.FIELD); }
  /** Whether a method gives something; the class that the object is known to have can say more than the declared one. */
  ValueFact.There gives(ASTNode at, IMethodBinding m, ValueItem on, ValueState s) { ValueFact.There own = known.gives(m); if (own == ValueFact.There.OPEN && at instanceof MethodInvocation c && (m.getName().equals("get") && ValueKnown.isFull(c.getExpression()) || ValueFunctions.isCollected(c))) return ValueFact.There.YES; ValueFact self = on == null ? null : s.fact(on); return own == ValueFact.There.OPEN && self != null && self.isExact ? ValueLibrary.gives(self.is.get(0).getErasure().getName(), m.getName(), m.getParameterTypes().length) : own; }
  /** What the lambda gives that a variable stands for, when a call runs it. */
  private ValueFact lambda(Expression from, IMethodBinding m) { return Code.bare(from) instanceof SimpleName n && Code.variable(n) instanceof IVariableBinding v && !v.isField() && v.isEffectivelyFinal() && Modifier.isAbstract(m.getModifiers()) && Code.uses(body, v).stream().filter(x -> x.getParent() instanceof MethodInvocation c && c.getExpression() == x).count() == 1 && declared.get(v.getVariableDeclaration()) instanceof VariableDeclaration d && Code.bare(d.getInitializer()) instanceof LambdaExpression l ? functions.gives(l) : null; }
  /** The object of a call without a name before it. */
  private ValuePlace self(ASTNode at, IMethodBinding m, ValueItem on) { return on != null || m.isConstructor() || Modifier.isStatic(m.getModifiers()) ? null : self(at, m.getDeclaringClass()); }
  /** Fields that a call may change that only changes its own object: static ones, and those of objects that could be the same one. */
  static boolean areRelated(ValuePlace p, IMethodBinding m) { return !p.isFixed && (p.isResult() || p.root().kind == ValuePlace.Kind.FIELD || p.what instanceof IVariableBinding v && v.isField() && (ValueFact.isKind(v.getDeclaringClass(), m.getDeclaringClass()) || ValueFact.isKind(m.getDeclaringClass(), v.getDeclaringClass()))); }
  /** A method that changes nothing can still give an array back that it got. */
  private ValueState passed(IMethodBinding m, List<ValueItem> given, ValueState s) { if (!m.getReturnType().isPrimitive() && !Code.is(m.getReturnType(), "java.lang.String")) for (ValueItem v : given) if (v.place() != null && v.place().type != null && v.place().type.isArray()) s = shared(v, s); return s; }
  /** What is still known after a method ran that may change things. */
  ValueState left(ASTNode at, IMethodBinding m, List<?> arguments, ValueItem on, List<ValueItem> given, ValueState s) {
    ValuePlace self = self(at, m, on); if (ValueLibrary.isOwn(m) || ValueFunctions.isChange(m) && functions.isQuiet(arguments)) { ValueState out = s; if (on != null && on.place() != null && s.fact(on).size != null) out = s.with(size(on.place()), ValueFact.of(ValueRange.COUNT)).free(size(on.place())); if (!m.getName().matches("write|append|print|println|put")) for (ValueItem v : given) if (v.place() != null && v.place().type != null && v.place().type.isArray()) out = out.scattered(v.place(), v.place().type.getComponentType()); return out.lost(p -> areRelated(p, m)).resized(on == null ? null : on.place()); } for (ValueItem v : given) s = shared(v, s); if (on != null && (!Code.name(m.getDeclaringClass()).startsWith("java.") || on.place() != null && on.place().kind == ValuePlace.Kind.THIS)) s = shared(on, s); if (on == null && self != null) s = shared(new ValueItem(self, null), s); if (on != null && on.place() != null && s.fact(on).isOwn && !s.fact(on).isFrozen) s = s.counted(on.place(), null); s = s.called(); return on == null || on.place() == null ? s : s.changed(on.place());
  }
  /** An object that other code knows now. */
  static ValueState shared(ValueItem v, ValueState s) { return s.shared(v); }
  private List<ValueWay> make(ClassInstanceCreation c, ValueState s) {
    List<ValueState> in = c.getExpression() == null ? List.of(s) : states(eval(c.getExpression(), s)); IMethodBinding m = c.resolveConstructorBinding(); ITypeBinding type = Code.type(c); List<ValueWay> out = new ArrayList<>(); for (ValueWay o : call(c, m, null, null, c.arguments(), in)) { ValueFact f = ValueFact.SOME.typed(type, true).own(c.getAnonymousClassDeclaration() == null && m != null && (known.isPure(m) || Code.name(type).startsWith("java."))); if (c.getAnonymousClassDeclaration() == null && m != null && Arrays.stream(m.getParameterTypes()).allMatch(ITypeBinding::isPrimitive) && ValueLibrary.isEmpty(type, !c.arguments().isEmpty())) f = f.sized(ValueRange.NO); out.add(new ValueWay(o.state(), new ValueItem(f))); }
    if (c.getAnonymousClassDeclaration() != null) out.replaceAll(o -> new ValueWay(captured(c.getAnonymousClassDeclaration(), o.state()), o.val())); if (c.getAnonymousClassDeclaration() != null) inside(c.getAnonymousClassDeclaration(), c.getAnonymousClassDeclaration().resolveBinding(), c.getAnonymousClassDeclaration().bodyDeclarations(), states(out)); return out;
  }
  /** The values of one branch of "a ? b : c", with the type of this branch. */
  private static List<ValueWay> typed(Expression e, List<ValueWay> all) { ITypeBinding t = object(e), whole = Code.type((Expression) e.getParent()); if (whole != null && whole.isPrimitive()) return all.stream().map(o -> new ValueWay(o.state(), converted(o.val(), e, whole, o.state()))).toList(); return t == null || whole == null || t.isNullType() || t.isEqualTo(whole) ? all : all.stream().map(o -> o.val().place() != null ? new ValueWay(o.state().with(o.val().place(), o.state().fact(o.val().place()).typed(t, false)), o.val()) : new ValueWay(o.state(), new ValueItem(o.val().fact().typed(t, false)))).toList(); }
  static Expression uncast(Expression e) { Expression in = Code.bare(e); return in instanceof CastExpression c && !c.getType().isPrimitiveType() ? uncast(c.getExpression()) : e; }
  /** The type of an expression as an object. */
  static ITypeBinding object(Expression e) { ITypeBinding t = Code.type(e); return t != null && t.isPrimitive() ? e.getAST().resolveWellKnownType("java.lang." + Code.boxed(t)) : t; }
  /** The code of a class in the code: it runs later, with the variables around it as they are now. */
  private void inside(ASTNode at, ITypeBinding t, List<?> members, List<ValueState> in) {
    if (in.isEmpty()) return; ValueState s = one(in).later().thawed().lost(p -> p.kind == ValuePlace.Kind.FIELD && p.root().kind != ValuePlace.Kind.LOCAL); for (Object o : members) if (o instanceof MethodDeclaration m && !m.isConstructor() && m.getBody() != null) enter(m.getBody(), List.of(with(m.parameters(), m.resolveBinding(), s))); else if (o instanceof AbstractTypeDeclaration d) inside(d, d.resolveBinding(), d.bodyDeclarations(), List.of(s));
    born(at, t, members, s, false);
  }
  /** The objects that code uses which runs later: from now on others know them. */
  private ValueState captured(ASTNode code, ValueState s) { ValueState[] now = { s }; code.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && !v.isField() && !v.getType().isPrimitive()) now[0] = shared(new ValueItem(local(v), null), now[0]); return false; } }); return now[0]; }
  /** What a method or a function gives back may have to be there. */
  private void ends(ASTNode of, Expression e) { if (e != null && (isPromised(of) || of instanceof LambdaExpression l && ValueFunctions.isNeeded(l))) wants(e, isPromised(of) ? ValueFindings.Kind.RETURN : ValueFindings.Kind.RESULT); }
  private void lambda(LambdaExpression l, ValueState s) { ValueState n = Code.method(l.getParent() instanceof MethodInvocation up ? up : null) instanceof IMethodBinding to && Code.is(to.getDeclaringClass(), "java.util.Optional") ? s : s.thawed(); if (full != null && full.place() != null && l.getParent() instanceof MethodInvocation) { n = n.where(sizeOf(full, n), new ValueItem(ValueFact.TRUE), ValueState.SAME); if (n == null) return; } boolean isOfMap = ValueFunctions.isOfMap(l); ValueFact given = !isOfMap && (functions.isAtOnce(l) || functions.isFed(l)) ? input : null; IVariableBinding only = null; int i = 0; for (Object p : l.parameters()) if (((VariableDeclaration) p).resolveBinding() instanceof IVariableBinding v) { ValueFact.There known = isOfMap ? ValueFunctions.given(l, i++, input) : ValueFact.There.OPEN; n = n.write(local(v), new ValueItem(!isOfMap && ValueFunctions.given(l, i++, v.getType(), given) instanceof ValueFact own ? own : known != ValueFact.There.OPEN ? ValueFact.of(v.getType()).there(known) : ValueFact.of(v.getType()).there(v.getType().isPrimitive() ? ValueFact.There.YES : ValueKnown.said(v, v.getType())))); only = l.parameters().size() == 1 ? v : null; } if (l.getBody() instanceof Expression e) ends(l, e); List<ValueWay> all = ways(l.getBody(), List.of(n)); for (ValueWay o : all) functions.ran(l, only == null ? null : o.state().fact(local(only)), o.state().fact(o.val())); }

  // ---- conditions
  private void test(Expression e, List<ValueState> in, List<ValueState> yes, List<ValueState> no) { for (ValueState s : in) { if (--left < 0) throw new TooMuch(); int a = yes.size(), b = no.size(); split(e, s, yes, no); found.truth(e, isMet(yes, a), isMet(no, b), s); } }
  private static boolean isMet(List<ValueState> all, int from) { for (int i = from; i < all.size(); i++) if (!all.get(i).isOver()) return true; return false; }
  private void split(Expression e, ValueState s, List<ValueState> yes, List<ValueState> no) {
    if (e instanceof ParenthesizedExpression p) { found.reached(e, s); test(p.getExpression(), List.of(s), yes, no); return; } if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { found.reached(e, s); test(p.getOperand(), List.of(s), no, yes); return; }
    if (e instanceof InfixExpression i && e.resolveConstantExpressionValue() == null && isTest(e)) {
      found.reached(e, s); String sign = i.getOperator().toString(); List<Expression> parts = Common.parts(i);
      if (sign.equals("&&") || sign.equals("||")) { boolean and = sign.equals("&&"); List<ValueState> now = List.of(s); for (int k = 0; k < parts.size() && !now.isEmpty(); k++) { List<ValueState> on = new ArrayList<>(); if (and) test(parts.get(k), now, on, no); else test(parts.get(k), now, yes, on); now = k < parts.size() - 1 ? fewer(on) : on; } if (and) yes.addAll(now); else no.addAll(now); return; }
      // "a == b == c" compares what the first comparison gives.
      List<ValueWay> now = eval(parts.get(0), s); for (int k = 1; k < parts.size(); k++) { boolean isLoose = !functions.isCalm(parts.get(k)); List<ValueState> is = new ArrayList<>(), not = new ArrayList<>(); for (ValueWay a : now) for (ValueWay b : eval(parts.get(k), a.state())) compare(i, sign, isLoose ? new ValueItem(a.state().fact(a.val())) : a.val(), b.val(), b.state(), is, not); if (k == parts.size() - 1) { yes.addAll(is); no.addAll(not); } else { now = new ArrayList<>(); for (ValueState n : is) now.add(new ValueWay(n, new ValueItem(ValueFact.TRUE))); for (ValueState n : not) now.add(new ValueWay(n, new ValueItem(ValueFact.FALSE))); } } return;
    } else if (e instanceof InstanceofExpression i) { found.reached(e, s); for (ValueWay o : eval(i.getLeftOperand(), s)) type(e, o, Code.type(i.getLeftOperand()), i.getRightOperand().resolveBinding(), null, yes, no); return; }
    else if (e instanceof PatternInstanceofExpression i) { found.reached(e, s); for (ValueWay o : eval(i.getLeftOperand(), s)) { if (i.getPattern() instanceof TypePattern t) type(e, o, Code.type(i.getLeftOperand()), Code.declaredType(t.getPatternVariable2()), t.getPatternVariable2().resolveBinding(), yes, no); else match(i.getPattern(), o, Code.type(i.getLeftOperand()), yes, no); } return; }
    else if (e instanceof ConditionalExpression c && Code.isPrimitive(Code.type(e), "boolean")) { found.reached(e, s); List<ValueState> a = new ArrayList<>(), b = new ArrayList<>(); test(c.getExpression(), List.of(s), a, b); test(c.getThenExpression(), a, yes, no); test(c.getElseExpression(), b, yes, no); return; }
    for (ValueWay o : eval(e, s)) { Boolean t = o.state().fact(o.val()).truth(); if (t == null && o.val().place() == null) { yes.add(o.state()); no.add(o.state()); continue; } ValueState a = Boolean.FALSE.equals(t) ? null : o.state().learn(o.val(), ValueFact.TRUE), b = Boolean.TRUE.equals(t) ? null : o.state().learn(o.val(), ValueFact.FALSE); if (a != null) yes.add(a); if (b != null) no.add(b); }
  }
  /** Whether a value is only found to be null because another variable is. */
  private static boolean areEqual(InfixExpression e, ValueFact a, ValueFact b) { return a.there == ValueFact.There.OPEN && b.isNull() && !(Code.bare(e.getLeftOperand()) instanceof NullLiteral) && !(Code.bare(e.getRightOperand()) instanceof NullLiteral); }
  /** Whether a value is the one of a place that the other one has or was handed on from. */
  private static boolean isOne(ValueItem a, ValueItem b) { return a.place() != null && (a.place() == b.place() || a.place() == b.near() && b.how() == ValueState.SAME); }
  private static boolean isPlace(ValueItem v) { return v.place() != null || v.near() != null; }
  private void compare(InfixExpression e, String sign, ValueItem a, ValueItem b, ValueState s, List<ValueState> yes, List<ValueState> no) {
    ITypeBinding left = Code.type(e.getLeftOperand()), right = Code.type(e.getRightOperand()); int one = kind(left), two = kind(right); if (one > 0 && two > 0 && (left.isPrimitive() || right.isPrimitive() || !sign.endsWith("="))) { a = converted(a, one, Math.max(one, two), s); b = converted(b, two, Math.max(one, two), s); } ValueFact x = s.fact(a), y = s.fact(b); boolean isBoolean = Code.isPrimitive(left, "boolean") || Code.isPrimitive(right, "boolean"), areObjects = left != null && right != null && !left.isPrimitive() && !right.isPrimitive() && !x.isNull() && !y.isNull() && (sign.equals("==") || sign.equals("!=")), isOne = isOne(a, b) || isOne(b, a);
    // "a ^ b" is "a != b".
    if (isBoolean && sign.equals("^")) sign = "!=";
    if (isBoolean && "&|^".contains(sign)) { Boolean p = x.truth(), q = y.truth(); Boolean t = sign.equals("&") ? Boolean.FALSE.equals(p) || Boolean.FALSE.equals(q) ? Boolean.FALSE : p != null && q != null ? Boolean.TRUE : null : sign.equals("|") ? Boolean.TRUE.equals(p) || Boolean.TRUE.equals(q) ? Boolean.TRUE : p != null && q != null ? Boolean.FALSE : null : p != null && q != null ? (Boolean) (p.booleanValue() != q.booleanValue()) : isOne ? Boolean.FALSE : null; if (!Boolean.FALSE.equals(t)) yes.add(s); if (!Boolean.TRUE.equals(t)) no.add(s); return; }
    if (areObjects && (isOther(x, y, e.getRightOperand()) || isOther(y, x, e.getLeftOperand()))) { (sign.equals("==") ? no : yes).add(s); return; }
    if (areObjects && (Code.isString(e.getLeftOperand()) || Code.isString(e.getRightOperand()))) { ValueState is = s.where(a, b, ValueState.SAME), not = isOne ? null : s; if (is != null) (sign.equals("==") ? yes : no).add(is); if (not != null) (sign.equals("==") ? no : yes).add(not); return; }
    // Two boxes are the same object or not, whatever their numbers are.
    if (areObjects && x.range != null && y.range != null) { boolean same = isOne || (x.isNull() && y.isNull()); ValueState is = s.where(a, b, ValueState.SAME); if (is != null) (sign.equals("==") ? yes : no).add(is); if (!same) (sign.equals("==") ? no : yes).add(s); return; }
    int how = switch (sign) { case "==" -> ValueState.SAME; case "!=" -> ValueState.OTHER; case "<" -> ValueState.LESS; case "<=" -> ValueState.LESS | ValueState.SAME; case ">" -> ValueState.MORE; default -> ValueState.MORE | ValueState.SAME; }; boolean nan = (x.isReal && x.canBeNaN || y.isReal && y.canBeNaN) && !(isOne && !left.isPrimitive());
    // Of two unknown decimal numbers "<" and ">" tell the order when they hold, "<=" and ">=" when they don't.
    if (nan && !isOne && isPlace(a) && isPlace(b) && x.from != x.to && y.from != y.to) {
      boolean isWide = sign.length() == 2, isOrder = !isWide || sign.charAt(0) == '<' || sign.charAt(0) == '>'; ValueState sure = isOrder ? s.where(a, b, isWide ? ValueState.EVERY & ~how | ValueState.SAME : how) : s, all = isWide && s.where(a, b, how) == null ? null : s;
      if (isOrder && sure != null) for (ValueItem v : List.of(a, b)) if (v.place() != null && s.fact(v).isReal) sure = sure(sure, v); if (!isWide) { if (sure != null) yes.add(sure); no.add(s); } else { if (all != null) yes.add(all); no.add(sure == null ? s : sure); } return;
    }
    if (nan) { boolean isNot = sign.equals("!="); ValueState good = s.where(a, b, isNot ? ValueState.SAME : how); if (good != null) { if (a.place() != null && x.isReal) good = sure(good, a); if (good != null && b.place() != null && y.isReal) good = sure(good, b); } if (good == null && isOne && x.from <= x.to) good = s; if (good != null) (isNot ? no : yes).add(good); ValueState rest = isNot || sign.equals("==") ? s.where(a, b, ValueState.OTHER) : isPlace(a) != isPlace(b) ? s.where(a, b, ValueState.EVERY & ~how) : s; if (rest == null) rest = isPlace(a) == isPlace(b) ? s : isPlace(a) && !y.canBeNaN ? none(s, a) : isPlace(b) && !x.canBeNaN ? none(s, b) : s; (isNot ? yes : no).add(rest); return; }
    if (sum(e.getLeftOperand()) instanceof Expression p && sum(e.getRightOperand()) instanceof Expression q && ValueSame.same(p, q)) { ((how & ValueState.SAME) != 0 ? yes : no).add(s); return; }
    ValueState t = s.where(a, b, how), f = s.where(a, b, ValueState.EVERY & ~how); if (areEqual(e, x, y) || areEqual(e, y, x)) { if (sign.equals("==") && t != null) t = t.shaky(); if (sign.equals("!=") && f != null) f = f.shaky(); } if (t != null) yes.add(t); if (f != null) no.add(f);
  }
  /** Whether an object is exactly of one class, and the other value never is of that class. */
  private static boolean isOther(ValueFact made, ValueFact other, Expression e) { if (!made.isExact || made.is.isEmpty() || !made.isThere()) return false; ITypeBinding own = made.is.get(0), declared = Code.type(uncast(e)); return declared != null && !declared.isPrimitive() && !ValueFact.isKind(own, declared) || other.is.stream().anyMatch(t -> !ValueFact.isKind(own, t)); }
  /** "n + 1" or "n - 1", also as the only thing that a simple method gives. */
  private Expression sum(Expression e) { e = Code.bare(e); if (e instanceof MethodInvocation m && m.getExpression() == null && m.resolveMethodBinding() != null && known.simple(m.resolveMethodBinding()) instanceof Expression x) e = Code.bare(x); return e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.PLUS || i.getOperator() == InfixExpression.Operator.MINUS) && Code.isWhole(Code.type(i)) && Code.isEffectFree(i) ? i : null; }
  /** Only something that is no number is left. */
  private static ValueState none(ValueState s, ValueItem v) { return v.place() == null || !s.fact(v).isReal || !s.fact(v).canBeNaN ? s : s.with(v.place(), ValueFact.NAN); }
  private static ValueState sure(ValueState s, ValueItem v) { ValueFact f = s.fact(v); return s.with(v.place(), f.between(f.from, f.to, false)); }
  /** x instanceof T, with a variable for the result or without one. */
  private void type(Expression e, ValueWay o, ITypeBinding declared, ITypeBinding asked, IVariableBinding into, List<ValueState> yes, List<ValueState> no) {
    ValueFact f = o.state().fact(o.val()); Boolean is = f.isNull() ? Boolean.FALSE : f.isOf(declared, asked); if (e != null) found.type(e, is, f); if (f.isNull()) { no.add(o.state()); return; }
    if (!Boolean.FALSE.equals(is)) { ValueFact more = ValueFact.SOME.typed(asked, false); ValueState s = o.state().learn(o.val(), more); if (s != null) yes.add(into == null ? s : s.write(local(into), o.val().place() != null ? o.val() : new ValueItem(f.there(ValueFact.There.YES).typed(asked, false)))); }
    if (!Boolean.TRUE.equals(is)) { ValueState s = o.state().learn(o.val(), asked == null ? ValueFact.SOME : ValueFact.SOME.unlike(asked)); if (s != null) no.add(s); } if (!f.isThere()) { ValueState s = o.state().where(o.val(), NULL, ValueState.SAME); if (s != null) no.add(f.there == ValueFact.There.OPEN ? s.shaky() : s); }
  }
  /** A pattern of a record asks its parts one after the other. */
  private void match(Pattern p, ValueWay o, ITypeBinding declared, List<ValueState> yes, List<ValueState> no) {
    if (p instanceof TypePattern t) { type(null, o, declared, Code.declaredType(t.getPatternVariable2()), t.getPatternVariable2().resolveBinding(), yes, no); return; }
    ITypeBinding asked = p instanceof RecordPattern q ? q.getPatternType().resolveBinding() : p.resolveTypeBinding(); List<ValueState> good = new ArrayList<>(); type(null, o, declared, asked, null, good, no); List<IMethodBinding> parts = known.parts(asked);
    if (!(p instanceof RecordPattern q) || parts.size() != q.patterns().size()) { no.addAll(good); for (ValueState s : good) { for (VariableDeclaration v : ValueGraph.bound(p)) if (v.resolveBinding() != null) s = s.write(local(v.resolveBinding()), new ValueItem(ValueFact.of(v.resolveBinding().getType()))); yes.add(s); } return; }
    for (int i = 0; i < parts.size(); i++) { List<ValueState> next = new ArrayList<>(); for (ValueState s : good) for (ValueWay w : part(parts.get(i), o.val(), s)) inner(q.patterns().get(i), w, parts.get(i).getReturnType(), next, no); good = fewer(next); } yes.addAll(good);
  }
  /** A pattern in another one takes null, too, when its type is the one of the part. */
  private void inner(Pattern p, ValueWay o, ITypeBinding declared, List<ValueState> yes, List<ValueState> no) {
    if (!(p instanceof TypePattern t)) { match(p, o, declared, yes, no); return; } ITypeBinding asked = Code.declaredType(t.getPatternVariable2()); IVariableBinding into = t.getPatternVariable2().resolveBinding();
    if (asked != null && !asked.isEqualTo(declared) && (asked.isPrimitive() || !declared.isSubTypeCompatible(asked))) match(p, o, declared, yes, no); else yes.add(into == null ? o.state() : o.state().write(local(into), o.val()));
  }
  /** What a method of a record gives for one of its parts. */
  private List<ValueWay> part(IMethodBinding get, ValueItem on, ValueState s) { if (on.place() != null && known.component(get) instanceof IVariableBinding v) return of(field(v, on.place()), v, s); ValueFact usual = ValueFact.of(get.getReturnType()); if (!get.getReturnType().isPrimitive()) usual = usual.there(known.gives(get)); return kept(get.getMethodDeclaration().getKey(), get, on, s, usual, usual); }
}
