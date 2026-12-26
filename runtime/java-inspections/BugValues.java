import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Comparisons and results that are the same whatever the values are, or compare the wrong thing. */
final class BugValues extends ASTVisitor {
  private final Report r;
  BugValues(Report report) { r = report; }

  @Override public boolean visit(InfixExpression n) {
    boolean equal = n.getOperator() == InfixExpression.Operator.EQUALS; if (!equal && n.getOperator() != InfixExpression.Operator.NOT_EQUALS || n.hasExtendedOperands() || n.getParent() instanceof InfixExpression up && up.getOperator() == n.getOperator()) return true; // a == b == c is one comparison of three
    if (r.on("IncompatibleMask") && !mask(n, n.getLeftOperand(), n.getRightOperand(), equal)) mask(n, n.getRightOperand(), n.getLeftOperand(), equal);
    if (r.on("ObjectEquality")) objects(n, equal); return true;
  }

  // ---- (x & 4) == 3
  private static Long number(Expression e) { return e == null ? null : e.resolveConstantExpressionValue() instanceof Number n ? Long.valueOf(n.longValue()) : Code.whole(e); }
  private boolean mask(InfixExpression n, Expression masked, Expression with, boolean equal) {
    if (!(Code.bare(masked) instanceof InfixExpression m) || m.hasExtendedOperands()) return false; boolean and = m.getOperator() == InfixExpression.Operator.AND; if (!and && m.getOperator() != InfixExpression.Operator.OR) return false;
    Long mask = number(m.getRightOperand()), value = number(with); if (mask == null) mask = number(m.getLeftOperand()); if (mask == null || value == null || (and ? value & ~mask : mask & ~value) == 0) return false;
    r.add("IncompatibleMask", n, "The condition is always '" + !equal + "': '" + r.text(m) + "' " + (and ? "never has all bits of " : "always has a bit that is not in ") + r.text(Code.bare(with))); return true;
  }

  // ---- a == b of two objects
  private void objects(InfixExpression n, boolean equal) {
    Expression left = n.getLeftOperand(), right = n.getRightOperand(); ITypeBinding a = Code.type(left), b = Code.type(right); if (!isObject(a) || !isObject(b)) return;
    if ((isThis(left) || isThis(right)) && Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration m && m.getName().getIdentifier().equals("equals") && m.resolveBinding() != null && m.parameters().size() == 1 && Code.is(m.resolveBinding().getParameterTypes()[0], "java.lang.Object")) return;
    int at = operator(n);
    Report.Problem p = r.add("ObjectEquality", at, at + 2, "Two objects are compared with '" + n.getOperator() + "', which asks whether they are the same one, not with 'equals()'"); if (isAlone(a) || isAlone(b)) p.offered();
    String call = equal ? "equals()'" : "!equals()'", with = r.text(Code.bare(right));
    boolean isNull = isPerhapsNull(left); if (!isNull) BugCode.fix(r, p, "Replace '" + n.getOperator() + "' with '" + call, n, (equal ? "" : "!") + BugCode.tight(r, left, true) + ".equals(" + with + ")", Code.bare(left), Code.bare(right));
    if (isNull || !isNeverNull(left, 0)) BugCode.fix(r, isNull ? p : p.other(), "Replace '" + n.getOperator() + "' with null-safe '" + call, n, (equal ? "" : "!") + "~java.util.Objects.equals(" + r.text(Code.bare(left)) + ", " + with + ")", Code.bare(left), Code.bare(right));
  }
  private int operator(InfixExpression n) {
    int at = Code.end(n.getLeftOperand()); String text = r.text; // behind the comments, where the operator stands
    for (; at < n.getRightOperand().getStartPosition(); at++) { if (text.startsWith("/*", at)) at = text.indexOf("*/", at) + 1; else if (text.startsWith("//", at)) at = text.indexOf('\n', at); else if (!Character.isWhitespace(text.charAt(at))) return at; }
    return at;
  }
  private static boolean isThis(Expression e) { return e instanceof ThisExpression; }
  /** Texts, numbers, enums and arrays have inspections of their own. */
  private static boolean isObject(ITypeBinding t) { return t != null && !t.isPrimitive() && !t.isNullType() && !t.isArray() && !t.isEnum() && (t.isCapture() || t.isTypeVariable() || !Code.is(t, "java.lang.String")) && (t.isCapture() || !Code.isA(t, "java.lang.Number")) && !(t.isTypeVariable() && Code.isA(t, "java.lang.Enum")) && !(t.getSuperclass() != null && t.getSuperclass().isEnum()); }
  /** A class whose objects are only ever equal to themselves: it can't be extended and has no equals() of its own. */
  private static boolean isAlone(ITypeBinding t) {
    if (t.isTypeVariable() || t.isCapture()) return false; t = t.getErasure(); if (!t.isClass()) return false; boolean closed = Modifier.isFinal(t.getModifiers()), made = false;
    if (!closed) { closed = true; for (IMethodBinding m : t.getDeclaredMethods()) if (m.isConstructor()) { made |= !m.isDefaultConstructor(); closed &= Modifier.isPrivate(m.getModifiers()); } closed &= made; } if (!closed) return false;
    for (ITypeBinding up = t; up != null && !Code.is(up, "java.lang.Object"); up = up.getSuperclass()) for (IMethodBinding m : up.getDeclaredMethods()) if (m.getName().equals("equals") && m.getParameterTypes().length == 1 && Code.is(m.getParameterTypes()[0], "java.lang.Object")) return false;
    return true;
  }
  /** A variable that has just been compared with null, or was before and nothing followed from it. */
  private boolean isPerhapsNull(Expression e) {
    Expression own = Code.bare(e); IVariableBinding v = Code.variable(own); if (v == null) return false;
    for (BugCode.Fact fact : BugCode.facts(e)) if (Code.around(fact.test(), Statement.class) == Code.around(e, Statement.class) && isNullTest(fact.test(), own, fact.holds() ? InfixExpression.Operator.EQUALS : InfixExpression.Operator.NOT_EQUALS)) return true;
    if (!BugCode.isSettled(r, v) || isNeverNull(e, 0)) return false; boolean[] found = { false };
    for (ASTNode from = e, up = e.getParent(); up != null && !(from instanceof BodyDeclaration || from instanceof LambdaExpression); from = up, up = up.getParent()) if (from instanceof Statement at) for (Statement before : Code.siblings(at)) {
      if (before == at) break; before.accept(new ASTVisitor() { @Override public boolean visit(InfixExpression n) { found[0] |= isNullTest(n, own, InfixExpression.Operator.EQUALS) || isNullTest(n, own, InfixExpression.Operator.NOT_EQUALS); return !found[0]; } }); if (found[0]) return true;
    }
    return false;
  }
  private static boolean isNullTest(Expression test, Expression own, InfixExpression.Operator operator) { return test instanceof InfixExpression x && !x.hasExtendedOperands() && x.getOperator() == operator && (Code.isNull(x.getRightOperand()) && isSame(own, x.getLeftOperand()) || Code.isNull(x.getLeftOperand()) && isSame(own, x.getRightOperand())); }
  private boolean isNeverNull(Expression e, int depth) {
    Expression own = BugCode.inner(e); if (Code.type(own) != null && Code.type(own).isPrimitive() || own instanceof ThisExpression || own instanceof ClassInstanceCreation || own instanceof ArrayCreation || own instanceof TypeLiteral || own instanceof LambdaExpression || own instanceof MethodReference || own instanceof InfixExpression || Code.string(own) != null) return true;
    if (own instanceof MethodInvocation m && m.getName().getIdentifier().equals("getClass") && m.arguments().isEmpty()) return true;
    IVariableBinding v = Code.variable(own); if (v == null || depth > 4) return false; boolean isSettled = BugCode.isSettled(r, v); VariableDeclaration made = isSettled ? BugCode.declaration(r, v) : null;
    if (made != null && (made.getInitializer() != null && isNeverNull(made.getInitializer(), depth + 1) || made.getParent() instanceof TypePattern || made.getParent() instanceof PatternInstanceofExpression || made.getParent() instanceof CatchClause)) return true;
    // A variable that changes, or a field, still has the same value within one expression.
    for (BugCode.Fact fact : BugCode.facts(e)) if (isSettled || Code.around(fact.test(), Statement.class) == Code.around(e, Statement.class)) {
      if (isNullTest(fact.test(), own, fact.holds() ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS)) return true;
      if (fact.holds() && (fact.test() instanceof InstanceofExpression i && isSame(own, i.getLeftOperand()) || fact.test() instanceof PatternInstanceofExpression p && isSame(own, p.getLeftOperand())) || needs(fact.test(), own)) return true;
    }
    if (isSettled) for (ASTNode from = e, up = e.getParent(); up != null && !(from instanceof BodyDeclaration || from instanceof LambdaExpression); from = up, up = up.getParent()) {
      if (up instanceof SynchronizedStatement s && from == s.getBody() && isSame(own, s.getExpression())) return true;
      if (from instanceof Statement at) for (Statement before : Code.siblings(at)) { if (before == at) break; if (needs(before, own)) return true; }
    }
    return false;
  }
  /** The same variable, or the same field of the same one. */
  private static boolean isSame(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); SimpleName one = Common.named(a), other = Common.named(b); if (one == null || other == null || !one.getIdentifier().equals(other.getIdentifier()) || !(one.resolveBinding() instanceof IVariableBinding v) || !v.isEqualTo(other.resolveBinding())) return false;
    Expression in = owner(a), also = owner(b); return in == null || also == null ? in == also : isSame(in, also);
  }
  /** Null for a field of this object or of a class. */
  private static Expression owner(Expression e) { return e instanceof QualifiedName q && q.getQualifier().resolveBinding() instanceof IVariableBinding ? q.getQualifier() : e instanceof FieldAccess f && !(f.getExpression() instanceof ThisExpression) ? f.getExpression() : null; }
  /** Whether the code would have thrown an exception with null there. Parts that may be left out don't count. */
  private static boolean needs(ASTNode code, Expression value) {
    boolean[] found = { false };
    code.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) {
        if (found[0] || n instanceof LambdaExpression || n instanceof AnonymousClassDeclaration || n instanceof TypeDeclarationStatement) return false; ASTNode up = n.getParent(); if (n == code) return true;
        return !(up instanceof ConditionalExpression c && n != c.getExpression() || up instanceof IfStatement i && n != i.getExpression() || up instanceof WhileStatement w && n != w.getExpression() || up instanceof ForStatement f && (n == f.getBody() || f.updaters().contains(n)) || up instanceof EnhancedForStatement l && n == l.getBody()
          || up instanceof SwitchStatement s && n != s.getExpression() || up instanceof SwitchExpression x && n != x.getExpression() || up instanceof TryStatement t && !t.catchClauses().isEmpty() && n == t.getBody() || up instanceof CatchClause
          || up instanceof InfixExpression o && n != o.getLeftOperand() && (o.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || o.getOperator() == InfixExpression.Operator.CONDITIONAL_OR));
      }
      private void used(Expression e) { found[0] |= e != null && isSame(value, e); }
      @Override public boolean visit(MethodInvocation n) { used(n.getExpression()); if (n.getName().getIdentifier().equals("requireNonNull") && !n.arguments().isEmpty()) used((Expression) n.arguments().get(0)); return true; }
      @Override public boolean visit(QualifiedName n) { used(n.getQualifier()); return true; }
      @Override public boolean visit(FieldAccess n) { used(n.getExpression()); return true; }
      @Override public boolean visit(ArrayAccess n) { used(n.getArray()); return true; }
      @Override public boolean visit(SynchronizedStatement n) { used(n.getExpression()); return true; }
      @Override public boolean visit(EnhancedForStatement n) { used(n.getExpression()); return true; }
    });
    return found[0];
  }

  // ---- results outside of @Range
  private record Span(long from, long to) {
    static final Span ALL = new Span(Long.MIN_VALUE, Long.MAX_VALUE);
    boolean isApart(Span o) { return to < o.from || from > o.to; }
    Span with(Span o) { Span both = new Span(Math.max(from, o.from), Math.min(to, o.to)); return both.from > both.to ? this : both; }
    @Override public String toString() { return from == to ? String.valueOf(from) : from == Long.MIN_VALUE ? "at most " + to : to == Long.MAX_VALUE ? "at least " + from : from + " to " + to; }
  }
  @Override public boolean visit(MethodDeclaration n) {
    if (!r.on("UnsatisfiedRange") || n.getBody() == null || n.isConstructor() || n.resolveBinding() == null) return true; ITypeBinding type = n.resolveBinding().getReturnType(); Span wanted = Common.isCounted(type) ? declared(n.modifiers()) : null; if (wanted == null || wanted.from > wanted.to) return true;
    n.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(LambdaExpression x) { return false; }
      @Override public boolean visit(AnonymousClassDeclaration x) { return false; }
      @Override public boolean visit(TypeDeclarationStatement x) { return false; }
      @Override public boolean visit(ReturnStatement x) { if (x.getExpression() != null) result(x.getExpression(), wanted); return true; }
    }); return true;
  }
  private void result(Expression e, Span wanted) {
    e = Code.bare(e); if (e instanceof ConditionalExpression c) { result(c.getThenExpression(), wanted); result(c.getElseExpression(), wanted); return; }
    if (e instanceof SwitchExpression s) { if (!(e.getParent() instanceof ConditionalExpression)) for (Object item : s.statements()) arms((ASTNode) item, wanted); return; } check(e, wanted);
  }
  private void arms(ASTNode in, Span wanted) {
    in.accept(new ASTVisitor() {
      @Override public boolean visit(SwitchExpression n) { return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
      @Override public boolean visit(YieldStatement n) { if (!(Code.bare(n.getExpression()) instanceof ConditionalExpression) && !(Code.bare(n.getExpression()) instanceof SwitchExpression)) check(Code.bare(n.getExpression()), wanted); return false; }
    });
  }
  private void check(Expression e, Span wanted) {
    Span own = span(e, e, 0); if (own != null && own.isApart(wanted)) r.add("UnsatisfiedRange", e, "The result is " + own + ", but it has to be " + wanted);
  }
  private static Span declared(List<?> modifiers) {
    for (Object item : modifiers) if (item instanceof NormalAnnotation a && Code.is(a.resolveTypeBinding(), "org.jetbrains.annotations.Range")) {
      Long from = null, to = null; for (Object pair : a.values()) { Long v = Code.whole(((MemberValuePair) pair).getValue()); if (((MemberValuePair) pair).getName().getIdentifier().equals("from")) from = v; else to = v; } if (from != null && to != null) return new Span(from, to);
    }
    return null;
  }
  private static Span of(ITypeBinding t) {
    return t == null ? null : switch (t.getName()) { case "int", "Integer" -> new Span(Integer.MIN_VALUE, Integer.MAX_VALUE); case "short", "Short" -> new Span(Short.MIN_VALUE, Short.MAX_VALUE); case "byte", "Byte" -> new Span(Byte.MIN_VALUE, Byte.MAX_VALUE); case "char", "Character" -> new Span(0, Character.MAX_VALUE); case "long", "Long" -> Span.ALL; default -> null; };
  }
  private static final Set<String> SIZES = Set.of("length", "size");
  /** The numbers that a whole-number expression can give at a place, null when nothing is known about it. */
  private Span span(Expression e, ASTNode place, int depth) {
    e = Code.bare(e); Long known = Code.whole(e); if (known != null) return new Span(known, known); Span type = of(Code.type(e)); if (type == null || depth > 8) return null;
    if (e instanceof CastExpression c) { Span own = span(c.getExpression(), place, depth + 1); return own == null || own.from < type.from || own.to > type.to ? type : own; }
    if (e instanceof MethodInvocation m) return SIZES.contains(m.getName().getIdentifier()) && m.arguments().isEmpty() && Code.method(m) != null && (Code.isA(Code.method(m).getDeclaringClass(), "java.lang.CharSequence") || Code.isA(Code.method(m).getDeclaringClass(), "java.util.Collection")) ? new Span(0, Integer.MAX_VALUE) : type;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.MINUS) { Span own = span(p.getOperand(), place, depth + 1); return own == null || own.from == Long.MIN_VALUE ? type : within(-own.to, -own.from, type); }
    if (e instanceof InfixExpression x && !x.hasExtendedOperands()) return computed(x, place, type, depth);
    IVariableBinding v = Code.variable(e); if (v != null && v.isField() && v.getDeclaringClass() == null) return new Span(0, Integer.MAX_VALUE); // the length of an array
    if (!BugCode.isSettled(r, v)) return type; VariableDeclaration made = BugCode.declaration(r, v);
    if (made != null && made.getInitializer() != null) { Span own = span(made.getInitializer(), made, depth + 1); if (own != null) type = type.with(own); }
    if (made instanceof SingleVariableDeclaration s) { Span own = declared(s.modifiers()); if (own != null) type = type.with(own); }
    for (BugCode.Fact fact : BugCode.facts(place)) if (fact.test() instanceof InfixExpression x && !x.hasExtendedOperands()) {
      boolean first = v.isEqualTo(Code.variable(x.getLeftOperand())); if (!first && !v.isEqualTo(Code.variable(x.getRightOperand()))) continue; Long to = Code.whole(first ? x.getRightOperand() : x.getLeftOperand()); if (to == null || Math.abs(to) > 1L << 40) continue;
      String sign = x.getOperator().toString(); if (!first) sign = switch (sign) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> sign; };
      if (!fact.holds()) sign = switch (sign) { case "<" -> ">="; case ">" -> "<="; case "<=" -> ">"; case ">=" -> "<"; case "!=" -> "=="; default -> ""; };
      type = type.with(switch (sign) { case "<" -> new Span(Long.MIN_VALUE, to - 1); case "<=" -> new Span(Long.MIN_VALUE, to); case ">" -> new Span(to + 1, Long.MAX_VALUE); case ">=" -> new Span(to, Long.MAX_VALUE); case "==" -> new Span(to, to); default -> Span.ALL; });
    }
    return type;
  }
  private static Span within(long from, long to, Span type) { return from < type.from || to > type.to ? type : new Span(from, to); }
  private Span computed(InfixExpression x, ASTNode place, Span type, int depth) {
    Span a = span(x.getLeftOperand(), place, depth + 1), b = span(x.getRightOperand(), place, depth + 1); if (a == null || b == null) return type;
    // Far from the edges, so that nothing here overflows.
    long edge = 1L << 31; if (Math.max(Math.abs(a.from), Math.abs(a.to)) > edge || Math.max(Math.abs(b.from), Math.abs(b.to)) > edge || a.from < -edge || b.from < -edge) return type;
    return switch (x.getOperator().toString()) {
      case "+" -> within(a.from + b.from, a.to + b.to, type); case "-" -> within(a.from - b.to, a.to - b.from, type);
      case "*" -> within(Math.min(Math.min(a.from * b.from, a.from * b.to), Math.min(a.to * b.from, a.to * b.to)), Math.max(Math.max(a.from * b.from, a.from * b.to), Math.max(a.to * b.from, a.to * b.to)), type);
      case "&" -> a.from >= 0 || b.from >= 0 ? within(0, a.from < 0 ? b.to : b.from < 0 ? a.to : Math.min(a.to, b.to), type) : type;
      case "%" -> b.from == b.to && b.to != 0 ? within(a.from >= 0 ? 0 : -Math.abs(b.to) + 1, a.to <= 0 ? 0 : Math.abs(b.to) - 1, type) : type;
      default -> type;
    };
  }
}
