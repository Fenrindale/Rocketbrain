import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Loops that copy or fill an array, or add everything to a collection: one call does it. */
final class StatementArrays {
  private final Report r; private final StatementText t; private final StatementEffects effects;
  StatementArrays(StatementText text, StatementEffects effects) { t = text; r = t.r; this.effects = effects; }

  /** for (int i = first; i < last; i++), or downwards: the numbers from low + more to high + top, without the last. */
  private record Count(IVariableBinding i, Expression low, int more, Expression high, int top, Operator test, boolean up) {
    Long from() { Long own = Code.whole(low); return own == null ? null : own + more; }
    Long to() { Long own = Code.whole(high); return own == null ? null : own + top; }
  }
  private static Count count(ForStatement n) {
    if (n.initializers().size() != 1 || n.updaters().size() != 1 || !(n.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || !(Code.bare(n.getExpression()) instanceof InfixExpression test) || test.hasExtendedOperands()) return null;
    VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); IVariableBinding i = f.resolveBinding(); if (i == null || f.getInitializer() == null || !Code.isPrimitive(i.getType(), "int")) return null; boolean up = StatementLoops.isStep(n.updaters().get(0), i, true); if (!up && !StatementLoops.isStep(n.updaters().get(0), i, false)) return null;
    boolean left = StatementText.is(i, Code.own(test.getLeftOperand())); if (!left && !StatementText.is(i, Code.own(test.getRightOperand()))) return null; Expression limit = left ? test.getRightOperand() : test.getLeftOperand(), first = f.getInitializer(); Operator sign = left ? test.getOperator() : ConditionIntentions.turned(test.getOperator()); if (sign == null || !Code.uses(limit, i).isEmpty() || Code.type(limit) == null || !Set.of("Integer", "Short", "Character", "Byte").contains(Code.isBox(Code.type(limit)) ? Code.type(limit).getName() : Code.boxed(Code.type(limit)))) return null;
    if (up) return sign == Operator.LESS || sign == Operator.NOT_EQUALS ? new Count(i, first, 0, limit, 0, sign, true) : sign == Operator.LESS_EQUALS ? new Count(i, first, 0, limit, 1, sign, true) : null;
    return sign == Operator.GREATER || sign == Operator.NOT_EQUALS ? new Count(i, limit, 1, first, 1, sign, false) : sign == Operator.GREATER_EQUALS ? new Count(i, limit, 0, first, 1, sign, false) : null;
  }

  void look(ForStatement n) {
    Statement only = StatementText.single(n.getBody()); Count c = null;
    if (Code.expression(only) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof ArrayAccess to && r.on("ManualArrayCopy", "ExplicitArrayFilling") && (c = count(n)) != null) { if (Code.bare(a.getRightHandSide()) instanceof ArrayAccess from && r.on("ManualArrayCopy")) copied(n, c, to, from); if (r.on("ExplicitArrayFilling")) filled(n, c, to, a.getRightHandSide()); return; }
    if (!r.on("ManualArrayToCollectionCopy", "UseBulkOperation")) return; List<Statement> all = Code.list(n.getBody()); if (all.isEmpty() || !(Code.expression(all.get(all.size() - 1)) instanceof MethodInvocation || Code.expression(all.get(all.size() - 1)) instanceof SuperMethodInvocation)) return;
    Expression call = Code.expression(all.get(all.size() - 1)), given = given(call, all);
    if (n.updaters().isEmpty() && n.initializers().size() == 1 && n.initializers().get(0) instanceof VariableDeclarationExpression d && d.fragments().size() == 1) { VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); if (given instanceof MethodInvocation next && next == StatementLoops.next(f, n.getExpression(), n.getBody())) bulk(n, n, call, Code.receiver(f.getInitializer())); return; }
    if (given == null || (c = count(n)) == null || !c.up) return; boolean whole = c.from() != null && c.from() == 0 && c.test == Operator.LESS;
    if (given instanceof ArrayAccess a) { String at = index(a.getIndex(), c); if (at == null || !isNamed(a.getArray()) || Code.type(a) == null || Code.type(a).isPrimitive()) return; whole &= at.equals("0") && isLength(c.high, a.getArray()); added(n, call, a.getArray(), whole ? null : at, whole ? null : index(c, a.getIndex())); if (whole) bulk(n, n, call, a.getArray()); }
    else if (whole && Code.calls(given, "java.util.List", "get") && Code.receiver(given) != null && StatementText.is(c.i, Code.own(Code.argument(given, 0))) && Code.calls(c.high, "java.util.List", "size") && StatementText.alike(Code.receiver(c.high), Code.receiver(given))) bulk(n, n, call, Code.receiver(given));
  }
  /** What is added, also when a variable of its own takes it first. */
  private static Expression given(Expression call, List<Statement> all) {
    if (!isAdding(call)) return null; Expression given = Code.bare((Expression) arguments(call).get(0)); if (all.size() == 1) return given;
    return all.size() == 2 && all.get(0) instanceof VariableDeclarationStatement s && s.fragments().size() == 1 && s.fragments().get(0) instanceof VariableDeclarationFragment f && f.resolveBinding() != null && StatementText.is(f.resolveBinding(), Code.own(given)) ? Code.bare(f.getInitializer()) : null;
  }
  private static List<?> arguments(Expression call) { return call instanceof MethodInvocation m ? m.arguments() : call instanceof SuperMethodInvocation s ? s.arguments() : List.of(); }
  private static boolean isAdding(Expression call) { IMethodBinding m = Code.method(call); return m != null && m.getName().equals("add") && arguments(call).size() == 1 && Code.isA(m.getDeclaringClass(), "java.util.Collection") && (!(call instanceof MethodInvocation i) || i.getExpression() == null || isNamed(i.getExpression())); }
  /** A variable, or a call that only asks: it stands for the same thing each time. */
  private static boolean isNamed(Expression e) { e = Code.bare(e); return e instanceof Name || e instanceof ThisExpression || e instanceof FieldAccess f && isNamed(f.getExpression()) || e instanceof SuperFieldAccess; }

  // ---- numbers
  /** The first index an array is asked for: that of the loop, plus or minus what stands beside i. */
  private String index(Expression e, Count c) {
    e = Code.bare(e); if (StatementText.is(c.i, Code.own(e))) return c.from() != null ? String.valueOf(c.from()) : c.more == 0 ? r.text(c.low) : t.in(c.low, 12) + " + " + c.more;
    if (!(e instanceof InfixExpression x) || x.hasExtendedOperands() || x.getOperator() != Operator.PLUS && x.getOperator() != Operator.MINUS) return null; boolean left = !Code.uses(x.getLeftOperand(), c.i).isEmpty(), right = !Code.uses(x.getRightOperand(), c.i).isEmpty(); if (left == right || right && x.getOperator() == Operator.MINUS) return null;
    Expression other = left ? x.getRightOperand() : x.getLeftOperand(); String own = index(left ? x.getLeftOperand() : x.getRightOperand(), c); if (own == null || !effects.isPure(other)) return null; Long number = Code.whole(other);
    if (number != null && own.matches("-?\\d{1,9}")) return String.valueOf(Long.parseLong(own) + (x.getOperator() == Operator.PLUS ? number : -number)); return left ? own + " " + x.getOperator() + " " + t.in(other, 13) : t.in(other, 12) + " + " + own;
  }
  /** The index behind the last one that an array is asked for. */
  private String index(Count c, Expression at) { return index(at, new Count(c.i, c.high, c.top, c.high, c.top, c.test, true)); }
  /** How many numbers a loop counts. */
  private String length(Count c) {
    Long from = c.from(), to = c.to(); if (from != null && to != null && (from != 0 || c.top != 0 || Code.bare(c.high) instanceof NumberLiteral)) return String.valueOf(to - from); long more = from != null ? c.top - from : c.top - c.more; boolean alone = from != null && more == 0; String high = alone ? r.text(c.high) : t.in(c.high, 12); if (more > 0 && Code.bare(c.high) instanceof InfixExpression x && x.getOperator() == Operator.PLUS && !x.hasExtendedOperands() && Code.bare(x.getRightOperand()) instanceof NumberLiteral && Code.whole(x.getRightOperand()) instanceof Long number) high = t.in(x.getLeftOperand(), 12) + " + " + (number + more); else if (more != 0) high += (more > 0 ? " + " : " - ") + Math.abs(more); return from != null ? high : high + " - " + t.in(c.low, 13);
  }
  private static Expression ofLength(Expression e) { e = Code.bare(e); return e instanceof QualifiedName q && q.getName().getIdentifier().equals("length") ? q.getQualifier() : e instanceof FieldAccess f && f.getName().getIdentifier().equals("length") ? f.getExpression() : null; }
  private static boolean isLength(Expression e, Expression array) { Expression own = ofLength(e); return own != null && StatementText.alike(own, array); }

  // ---- arrays
  private void copied(ForStatement n, Count c, ArrayAccess to, ArrayAccess from) {
    ITypeBinding own = Code.type(from), other = Code.type(to); if (own == null || other == null || !(own.isPrimitive() ? own.isEqualTo(other) : !other.isPrimitive() && own.getErasure().isAssignmentCompatible(other.getErasure()))) return; Expression a = from.getArray(), b = to.getArray(); if (StatementText.alike(a, b) || !effects.isPure(a) || !effects.isPure(b) || !Code.uses(a, c.i).isEmpty() || !Code.uses(b, c.i).isEmpty()) return;
    String first = index(from.getIndex(), c), second = index(to.getIndex(), c); if (first == null || second == null) return; Report.Problem p = r.add("ManualArrayCopy", n.getStartPosition(), n.getStartPosition() + 3, "The loop copies an array item by item"); String length = length(c); if (c.from() != null && c.to() != null && c.to() < c.from()) return;
    // The call can't take a length below zero; the loop does nothing then.
    boolean safe = c.from() != null && (c.to() != null || isKnown(c) || c.from() == 0 && isSize(n, c.high)) || isAhead(c); String code = (safe ? "" : "if (" + length + " >= 0) ") + "System.arraycopy(" + t.bare(a) + ", " + first + ", " + t.bare(b) + ", " + second + ", " + length + ");";
    t.replace(p, "Replace with 'System.arraycopy()'", n, !safe && n.getParent() instanceof IfStatement ? t.block(code, t.indent(n)) : code);
  }
  /** Whether the code around a loop says that it counts nothing below zero. */
  private boolean isKnown(Count c) { long more = c.top - c.from(); return new ExpressionValues(r).range(c.high).fits(ExpressionValues.Range.of(-more, Integer.MAX_VALUE - Math.max(0, more))); }
  /** for (int i = n; i < n + 5; i++) */
  private static boolean isAhead(Count c) {
    if (!(Code.bare(c.high) instanceof InfixExpression x) || x.getOperator() != Operator.PLUS || x.hasExtendedOperands()) return false; boolean left = StatementText.alike(x.getLeftOperand(), c.low); if (!left && !StatementText.alike(x.getRightOperand(), c.low)) return false; Long number = Code.whole(left ? x.getRightOperand() : x.getLeftOperand()); return number != null && number + c.top - c.more >= 0;
  }
  /** Whether an array of that size was made before: then the number isn't below zero. */
  private boolean isSize(ForStatement n, Expression e) {
    boolean[] found = { false }; ASTNode body = Code.body(n); if (!isNamed(e) || Code.variable(e) == null || Code.variable(e).isField() && !Modifier.isFinal(Code.variable(e).getModifiers()) || Code.uses(body, Code.variable(e)).stream().anyMatch(Code::isWritten)) return false;
    for (ASTNode at = n; at != body && at != null; at = at.getParent()) if (at instanceof Statement s) for (Statement before = Code.before(s); before != null; before = Code.before(before)) before.accept(new ASTVisitor() { @Override public boolean visit(ArrayCreation x) { for (Object size : x.dimensions()) found[0] |= StatementText.alike((Expression) size, e); return true; } @Override public boolean visit(LambdaExpression x) { return false; } }); return found[0];
  }
  private void filled(ForStatement n, Count c, ArrayAccess to, Expression value) {
    Expression array = to.getArray(); IVariableBinding a = Code.own(array); ITypeBinding type = Code.type(to); if (a == null && !effects.isPure(array) || type == null || !c.up || c.test == Operator.LESS_EQUALS || c.from() == null || c.from() != 0 || !StatementText.is(c.i, Code.own(to.getIndex()))) return; ArrayCreation made = a == null ? null : made(a);
    if (!(ofLength(c.high) != null && t.text(ofLength(c.high)).equals(t.text(array))) && !(made != null && made.dimensions().size() == 1 && isKept(c.high) && StatementText.alike((Expression) made.dimensions().get(0), c.high) && Code.uses(r.unit, a).stream().noneMatch(Code::isWritten))) return;
    int from = r.text.indexOf('(', n.getStartPosition()) + 1, semicolon = r.text.indexOf(';', Code.end((ASTNode) n.initializers().get(0))) + 1; from = ((ASTNode) n.initializers().get(0)).getStartPosition(); boolean stays = Code.uses(value, c.i).isEmpty() && isSteady(value); String name = t.text(array);
    if (stays && a != null && isUsual(value, type) && isUntouched(n, a, type.isArray())) { Report.Problem p = r.add("ExplicitArrayFilling", from, semicolon, "The new array has these values already"); String words = t.saved(n.getStartPosition(), t.behind(n), t.indent(n)), title = "Remove 'for' statement"; if (!StatementText.isListed(n)) p.fix(title, n, "{" + t.end + t.indent(n) + "}"); else if (words.isEmpty()) t.remove(p, title, n); else p.fix(title, n.getStartPosition(), t.behind(n), t.ended(words, t.behind(n), t.indent(n))); return; }
    if (stays) {
      ITypeBinding own = Code.type(value); String code = t.text(value); if (type.isPrimitive() && own != null && own.isPrimitive() && !own.isEqualTo(type) && Set.of("byte", "short", "char").contains(type.getName())) code = "(" + type.getName() + ") " + t.in(value, 14); else if (Code.bare(value) instanceof LambdaExpression || Code.bare(value) instanceof MethodReference) code = "(" + t.type(type, n) + ") " + code;
      t.replace(r.add("ExplicitArrayFilling", from, semicolon, "The loop does what 'Arrays.fill()' does"), "Replace loop with 'Arrays.fill()' method call", n, "~java.util.Arrays.fill(" + name + ", " + code + ");"); return;
    }
    if (r.level < 8 || type.isPrimitive() && !Set.of("int", "long", "double").contains(type.getName()) || !isLambda(value, c.i)) return;
    Report.Problem p = r.add("ExplicitArrayFilling", n.getStartPosition(), t.closing(n.getStartPosition(), n.getBody().getStartPosition()), "The loop does what 'Arrays.setAll()' does"); if (!r.on("ExplicitArrayFilling.mySuggestSetAll")) p.offered();
    t.replace(p, "Replace loop with 'Arrays.setAll()' method call", n, "~java.util.Arrays.setAll(" + name + ", " + reference(value, c.i, n) + ");");
  }
  private ArrayCreation made(IVariableBinding a) { return r.unit.findDeclaringNode(a) instanceof VariableDeclarationFragment f && Code.bare(f.getInitializer()) instanceof ArrayCreation c && c.getInitializer() == null ? c : null; }
  private static boolean isKept(Expression e) { return Code.own(e) instanceof IVariableBinding v && StatementFlow.isKept(e, v); }
  /** The value that a new array has. */
  private static boolean isUsual(Expression e, ITypeBinding type) {
    e = Code.bare(e); if (!type.isPrimitive()) return e instanceof NullLiteral; if (type.getName().equals("boolean")) return Boolean.FALSE.equals(Code.truth(e)); if (type.getName().equals("char")) return e instanceof CharacterLiteral c && LanguageTexts.value(c).equals("\0");
    return e instanceof NumberLiteral && e.resolveConstantExpressionValue() instanceof Number x && x.doubleValue() == 0;
  }
  /** Whether an array was just made: nothing in between has seen it, and no loop comes back to the same place. */
  private boolean isUntouched(ForStatement n, IVariableBinding a, boolean nested) {
    if (a.isField() || !(r.unit.findDeclaringNode(a) instanceof VariableDeclarationFragment f)) return false; ASTNode body = Code.body(n), made = made(a); if (made == null && f.getInitializer() != null) return false;
    for (SimpleName use : Code.uses(body, a)) { if (use.getStartPosition() > n.getStartPosition()) break; if (made != null || !(Code.isSet(use) && Code.outmost(use).getParent() instanceof Assignment x && Code.bare(x.getRightHandSide()) instanceof ArrayCreation c && c.getInitializer() == null && x.getParent() instanceof ExpressionStatement s && s.getParent() == f.getParent().getParent())) return false; made = Code.outmost(use).getParent(); }
    return made != null && !(nested && made instanceof ArrayCreation c && c.dimensions().size() > 1) && Code.body(made) == body && Code.loop(made) == Code.loop(n);
  }
  private static final Set<String> VALUES = Set.of("java.lang.String", "java.math.BigInteger", "java.math.BigDecimal");
  /** Whether a value is the same each time, not a new object of its own. */
  private boolean isSteady(Expression e) {
    if (!effects.isPure(e)) return false; boolean[] same = { true };
    e.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return same[0]; } @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(ClassInstanceCreation n) { same[0] &= VALUES.contains(Code.name(n.resolveTypeBinding())) || Code.isBox(n.resolveTypeBinding()); return true; }
      @Override public boolean visit(ArrayCreation n) { same[0] &= n.getInitializer() != null ? n.getInitializer().expressions().isEmpty() : n.dimensions().stream().anyMatch(size -> Code.isWholeValue((Expression) size, 0)); return false; }
      @Override public boolean visit(MethodInvocation n) { if (n.resolveTypeBinding() == null) return same[0] = false; ITypeBinding type = n.resolveTypeBinding(), in = n.resolveMethodBinding().getDeclaringClass(); same[0] &= type.isPrimitive() || Code.isBox(type) || VALUES.contains(Code.name(type)) || n.getExpression() != null && Code.isA(in, "java.util.Collection") && !Modifier.isStatic(n.resolveMethodBinding().getModifiers()) || Code.isA(in, "java.util.Map") && n.getName().getIdentifier().equals("get"); return true; }
    });
    return same[0];
  }
  /** Whether code can move into a lambda: it changes no variable of the method, asks none that changes, and throws nothing that has to be declared. */
  private static boolean isLambda(Expression e, IVariableBinding i) {
    boolean[] can = { true };
    e.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return can[0]; }
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && !v.isField() && !n.isDeclaration() && (n.getStartPosition() < 0 || !v.isEqualTo(i))) { ASTNode own = ((CompilationUnit) n.getRoot()).findDeclaringNode(v.getVariableDeclaration()); boolean inside = own != null && own.getStartPosition() >= e.getStartPosition() && Code.end(own) <= Code.end(e); can[0] &= inside || StatementFlow.isKept(e, v); } else if (StatementText.is(i, n.resolveBinding())) can[0] &= !Code.isWritten(n); return true; }
      @Override public void postVisit(ASTNode n) { IMethodBinding m = n instanceof Expression && !(n instanceof MethodReference) ? Code.method(n) : null; if (m != null) for (ITypeBinding t : m.getExceptionTypes()) can[0] &= Code.isA(t, "java.lang.RuntimeException") || Code.isA(t, "java.lang.Error"); }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    });
    return can[0];
  }
  /** i -> name(i) is name itself. */
  private String reference(Expression e, IVariableBinding i, ASTNode place) {
    e = Code.bare(e); if (e instanceof ArrayCreation c && c.getInitializer() == null && c.dimensions().size() == 1 && c.getType().getDimensions() == 1 && StatementText.is(i, Code.own((Expression) c.dimensions().get(0)))) return t.type(c.resolveTypeBinding(), place) + "::new";
    if (e instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null && c.getExpression() == null && c.arguments().size() == 1 && StatementText.is(i, Code.own((Expression) c.arguments().get(0))) && c.resolveTypeBinding() != null) return t.type(c.resolveTypeBinding().getErasure(), place) + "::new";
    if (e instanceof MethodInvocation m && m.arguments().size() == 1 && StatementText.is(i, Code.own((Expression) m.arguments().get(0))) && m.typeArguments().isEmpty() && m.resolveMethodBinding() instanceof IMethodBinding b) {
      if (Modifier.isStatic(b.getModifiers())) return t.type(b.getDeclaringClass().getErasure(), place) + "::" + m.getName(); if (m.getExpression() != null && (Code.bare(m.getExpression()) instanceof StringLiteral || isNamed(m.getExpression()) && isThere(m.getExpression()))) return t.text(m.getExpression()) + "::" + m.getName();
      if (m.getExpression() == null && Common.owner(place) instanceof ITypeBinding own && own.isSubTypeCompatible(b.getDeclaringClass().getErasure())) return "this::" + m.getName();
    }
    return i.getName() + " -> " + t.text(e);
  }

  /** Whether a method can be taken from an object before the loop: name::get fails at once without one, and doesn't see another one that comes later. */
  private boolean isThere(Expression e) {
    if (!(Code.variable(e) instanceof IVariableBinding v)) return true; ASTNode own = r.unit.findDeclaringNode(v); return (!v.isField() || Modifier.isFinal(v.getModifiers())) && !(own instanceof VariableDeclaration d && Code.isNull(d.getInitializer()));
  }

  // ---- collections
  private static boolean isImplicit(Expression call) { return call instanceof MethodInvocation m && m.getExpression() == null; }
  private String owner(Expression call) { return call instanceof SuperMethodInvocation ? "super" : isImplicit(call) ? "this" : t.text(((MethodInvocation) call).getExpression()); }
  private void added(Statement n, Expression call, Expression array, String from, String to) {
    if (!r.on("ManualArrayToCollectionCopy") || !(call instanceof MethodInvocation m) || m.getExpression() == null || m.getExpression() instanceof ParenthesizedExpression) return; Report.Problem p = r.add("ManualArrayToCollectionCopy", n.getStartPosition(), n.getStartPosition() + 3, "The loop adds the items of an array one by one"); if (from != null && to == null) return;
    t.replace(p, "Replace with 'Collections.addAll(...,...)'", n, from == null ? "~java.util.Collections.addAll(" + owner(call) + ", " + t.text(array) + ");" : owner(call) + ".addAll(~java.util.Arrays.asList(" + t.text(array) + ").subList(" + from + ", " + to + "));");
  }
  /** Everything of one collection, array or map goes into another. */
  private void bulk(ASTNode n, ASTNode from, Expression call, Expression all) {
    if (!r.on("UseBulkOperation")) return; boolean array = Code.type(all) != null && Code.type(all).isArray(), map = all != null && Code.isA(Code.type(all), "java.util.Map"); if (all == null || !array && !map && !Code.isA(Code.type(all), "java.util.Collection") || array && r.on("UseBulkOperation.!USE_ARRAYS_AS_LIST")) return;
    // The method that adds everything may well be written with a loop; it can't call itself.
    boolean inner = isImplicit(call) || call instanceof SuperMethodInvocation || call instanceof SuperMethodReference || (call instanceof MethodInvocation m ? m.getExpression() : call instanceof ExpressionMethodReference e ? e.getExpression() : null) instanceof ThisExpression; if (inner && Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration in && in.getName().getIdentifier().equals(map ? "putAll" : "addAll")) return;
    int end = call instanceof MethodInvocation m ? Code.end(m.getName()) : call instanceof SuperMethodInvocation s ? Code.end(s.getName()) : Code.end(call); String name = map ? "putAll" : "addAll"; Report.Problem p = r.add("UseBulkOperation", call.getStartPosition(), end, "One call of '" + name + "()' does the same"); boolean whole = n instanceof Statement;
    String to = call instanceof ExpressionMethodReference e ? t.text(e.getExpression()) : call instanceof SuperMethodReference ? "super" : owner(call), code = to + "." + name + "(" + (array ? "~java.util.Arrays.asList(" + t.text(all) + ")" : t.text(all)) + ")", title = "Replace iteration with bulk '" + (map ? "Map.putAll" : "Collection.addAll") + "()' call";
    if (whole) t.replace(p, title, (Statement) from, (Statement) n, code + ";"); else { p.fix(title, n, code); }
  }
  void look(EnhancedForStatement n) {
    if (!r.on("ManualArrayToCollectionCopy", "UseBulkOperation")) return; Expression call = Code.expression(StatementText.single(n.getBody())); IVariableBinding one = n.getParameter().resolveBinding(); if (call == null || one == null) return; ITypeBinding type = Code.type(n.getExpression()); if (type == null) return;
    if (isAdding(call)) { if (!StatementText.is(one, Code.own((Expression) arguments(call).get(0)))) return; if (type.isArray()) { if (type.getComponentType().isPrimitive()) return; if (!one.getType().isPrimitive()) added(n, call, n.getExpression(), null, null); } bulk(n, n, call, n.getExpression()); return; }
    Expression map = entries(n.getExpression()); if (map != null && isPutting(call, one)) bulk(n, n, call, map);
  }
  /** The map whose entries an expression gives. */
  private static Expression entries(Expression e) { return e instanceof MethodInvocation && Code.calls(e, "java.util.Map", "entrySet") ? Code.receiver(e) : null; }
  private static boolean isPut(Expression call) { IMethodBinding m = Code.method(call); return m != null && m.getName().equals("put") && arguments(call).size() == 2 && Code.isA(m.getDeclaringClass(), "java.util.Map") && call instanceof MethodInvocation i && i.getExpression() != null && isNamed(i.getExpression()); }
  private static boolean isPutting(Expression call, IVariableBinding entry) { if (!isPut(call)) return false; Expression key = (Expression) arguments(call).get(0), value = (Expression) arguments(call).get(1); return key instanceof MethodInvocation && value instanceof MethodInvocation && Code.calls(key, "java.util.Map.Entry", "getKey") && Code.calls(value, "java.util.Map.Entry", "getValue") && Code.receiver(key) != null && Code.receiver(value) != null && StatementText.is(entry, Code.own(Code.receiver(key))) && StatementText.is(entry, Code.own(Code.receiver(value))); }
  void look(WhileStatement n) {
    if (!r.on("UseBulkOperation") || !(Code.before(n) instanceof VariableDeclarationStatement s) || s.fragments().size() != 1) return; VariableDeclarationFragment f = (VariableDeclarationFragment) s.fragments().get(0); List<Statement> all = Code.list(n.getBody()); if (all.isEmpty() || f.resolveBinding() == null) return; Expression call = Code.expression(all.get(all.size() - 1));
    if (call != null && given(call, all) instanceof MethodInvocation next && next == StatementLoops.next(f, n.getExpression(), n.getBody()) && Code.uses(s.getParent(), f.resolveBinding()).stream().noneMatch(use -> use.getStartPosition() > Code.end(n))) bulk(n, s, call, Code.receiver(f.getInitializer()));
  }
  /** all.forEach(to::add) */
  void look(MethodInvocation n) {
    String name = n.getName().getIdentifier(); if (!name.equals("forEach") && !name.equals("forEachOrdered") || n.arguments().size() != 1 || n.getExpression() == null || !r.on("UseBulkOperation")) return; Expression all = Code.bare(n.getExpression()), act = Code.bare((Expression) n.arguments().get(0));
    if (Code.calls(all, "java.util.Collection", "stream")) all = Code.receiver(all); else if (Code.calls(all, "java.util.stream.Stream", "of") && ((MethodInvocation) all).arguments().size() == 1 && Code.type(Code.argument(all, 0)) != null && Code.type(Code.argument(all, 0)).isArray()) all = Code.argument(all, 0); else if (Code.calls(all, "java.util.Arrays", "stream") && ((MethodInvocation) all).arguments().size() == 1) all = Code.argument(all, 0); else if (name.equals("forEachOrdered")) return;
    if (all == null) return; ITypeBinding type = Code.type(all); boolean map = Code.isA(type, "java.util.Map"); if (type == null || type.isArray() && type.getComponentType().isPrimitive()) return;
    if (act instanceof MethodReference m) { IMethodBinding b = m.resolveMethodBinding(); String to = m instanceof ExpressionMethodReference e ? e.getName().getIdentifier() : m instanceof SuperMethodReference s ? s.getName().getIdentifier() : ""; if (b != null && to.equals(map ? "put" : "add") && b.getParameterTypes().length == (map ? 2 : 1) && Code.isA(b.getDeclaringClass(), map ? "java.util.Map" : "java.util.Collection") && (!(m instanceof ExpressionMethodReference e) || isNamed(e.getExpression()) && !Modifier.isStatic(b.getModifiers()) && !(Code.bare(e.getExpression()) instanceof Name x && x.resolveBinding() instanceof ITypeBinding))) bulk(n, n, m, all); return; }
    if (!(act instanceof LambdaExpression l)) return; Expression call = l.getBody() instanceof Block b ? Code.expression(StatementText.single(b)) : (Expression) l.getBody(); List<IVariableBinding> given = new ArrayList<>(); for (Object p : l.parameters()) given.add(((VariableDeclaration) p).resolveBinding()); if (call == null || given.contains(null)) return;
    if (map ? isPut(call) && given.size() == 2 && StatementText.is(given.get(0), Code.own((Expression) arguments(call).get(0))) && StatementText.is(given.get(1), Code.own((Expression) arguments(call).get(1))) : isAdding(call) && StatementText.is(given.get(0), Code.own((Expression) arguments(call).get(0)))) bulk(n, n, call, all);
    else if (!map && entries(all) != null && isPutting(call, given.get(0))) bulk(n, n, call, entries(all));
  }
}
