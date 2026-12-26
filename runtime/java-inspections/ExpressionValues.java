import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;

/** What is known about the value of an expression where it stands, without running the whole method in mind: the smallest and the largest whole number, and whether it can be null. */
final class ExpressionValues {
  /** parts: the pieces that it is made of when some numbers between the two ends are missing, three at most. */
  record Range(BigInteger from, BigInteger to, List<Range> parts) {
    Range(BigInteger from, BigInteger to) { this(from, to, List.of()); }
    static Range of(long from, long to) { return new Range(BigInteger.valueOf(from), BigInteger.valueOf(to)); }
    private static Range of(List<Range> pieces) {
      List<Range> all = new ArrayList<>(); for (Range next : pieces.stream().sorted(Comparator.comparing(Range::from)).toList()) { Range last = all.isEmpty() ? null : all.get(all.size() - 1); if (last == null || last.to.add(BigInteger.ONE).compareTo(next.from) < 0) all.add(next); else all.set(all.size() - 1, new Range(last.from, last.to.max(next.to))); }
      return all.size() == 1 ? all.get(0) : new Range(all.get(0).from, all.get(all.size() - 1).to, all.size() > 3 ? List.of() : List.copyOf(all));
    }
    private List<Range> pieces() { return parts.isEmpty() ? List.of(this) : parts; }
    boolean fits(Range other) { return from.compareTo(other.from) >= 0 && to.compareTo(other.to) <= 0; }
    boolean has(long value) { BigInteger v = BigInteger.valueOf(value); return pieces().stream().anyMatch(piece -> piece.from.compareTo(v) <= 0 && piece.to.compareTo(v) >= 0); }
    boolean meets(Range other) { return pieces().stream().anyMatch(piece -> piece.from.compareTo(other.to) <= 0 && piece.to.compareTo(other.from) >= 0); }
    /** Whether a number is one of few: it has at most one neighbour. */
    boolean isAlone(BigInteger value) { return pieces().stream().anyMatch(piece -> piece.from.compareTo(value) <= 0 && piece.to.compareTo(value) >= 0 && piece.to.subtract(piece.from).bitLength() < 2); }
    /** Whether the numbers were counted out or cut to size somewhere, so that they aren't just any int. */
    boolean isFew() { return from.compareTo(INT.from) > 0 && to.compareTo(INT.to) < 0 && pieces().stream().allMatch(piece -> piece.to.subtract(piece.from).bitLength() < 25); }
    Range with(Range other) { List<Range> all = new ArrayList<>(pieces()); all.addAll(other.pieces()); return of(all); }
    /** What both have. When that is nothing, the other one is about something else. */
    Range within(Range other) {
      List<Range> both = new ArrayList<>(); for (Range one : pieces()) for (Range two : other.pieces()) { Range own = new Range(one.from.max(two.from), one.to.min(two.to)); if (own.from.compareTo(own.to) <= 0) both.add(own); } return both.isEmpty() ? this : of(both);
    }
    Range without(BigInteger value) { return within(new Range(from.min(value), to.max(value), List.of(new Range(from.min(value), value.subtract(BigInteger.ONE)), new Range(value.add(BigInteger.ONE), to.max(value))))); }
    Range plus(long n) { return plus(BigInteger.valueOf(n)); }
    private Range plus(BigInteger n) { return of(pieces().stream().map(piece -> new Range(piece.from.add(n), piece.to.add(n))).toList()); }
    Range times(Range b) {
      if (b.isOne() && b.from.signum() != 0 && pieces().stream().allMatch(piece -> piece.to.subtract(piece.from).bitLength() < 2)) return of(pieces().stream().flatMap(piece -> java.util.stream.Stream.of(piece.from, piece.to)).map(n -> new Range(n.multiply(b.from), n.multiply(b.from))).toList());
      BigInteger w = from.multiply(b.from), x = from.multiply(b.to), y = to.multiply(b.from), z = to.multiply(b.to); return new Range(w.min(x).min(y).min(z), w.max(x).max(y).max(z));
    }
    boolean isOne() { return from.equals(to); }
  }
  static final Range INT = Range.of(Integer.MIN_VALUE, Integer.MAX_VALUE), LONG = Range.of(Long.MIN_VALUE, Long.MAX_VALUE), COUNT = Range.of(0, Integer.MAX_VALUE);
  private static final int DEEP = 12;
  private final Report r; private final ExpressionPurity purity; private final ExpressionFlow flow;
  ExpressionValues(Report report) { r = report; purity = new ExpressionPurity(r); flow = new ExpressionFlow(r.unit, this, purity); }

  static Range limits(ITypeBinding t) {
    if (t == null) return LONG; String name = t.isPrimitive() ? t.getName() : Code.name(t);
    return switch (name) { case "byte", "java.lang.Byte" -> Range.of(-128, 127); case "short", "java.lang.Short" -> Range.of(-32768, 32767); case "char", "java.lang.Character" -> Range.of(0, 65535); case "int", "java.lang.Integer" -> INT; default -> LONG; };
  }
  Range range(Expression e) { return range(e, DEEP); }
  private Range range(Expression e, int deep) {
    e = Code.bare(e); Long value = Code.whole(e); if (value != null) return Range.of(value, value); Range all = limits(Code.type(e)); if (deep == 0 || e == null) return all; int next = deep - 1;
    if (e instanceof InfixExpression i) { List<Expression> parts = Common.operands(i); Range now = range(parts.get(0), next); for (int at = 1; at < parts.size(); at++) { now = joined(i.getOperator().toString(), now, range(parts.get(at), next), all); if (now == null || !now.fits(all)) return all; } return now; }
    if (e instanceof PrefixExpression p) { Range own = range(p.getOperand(), next); Range turned = switch (p.getOperator().toString()) { case "-" -> own.times(Range.of(-1, -1)); case "~" -> new Range(own.to.not(), own.from.not()); case "+" -> own; case "++" -> own.plus(1); case "--" -> own.plus(-1); default -> all; }; return turned.fits(all) ? turned : all; }
    if (e instanceof CastExpression c) { if (Code.isWhole(Code.type(c)) && Code.calls(Code.bare(c.getExpression()), "java.lang.Math", "random")) return Range.of(0, 0); Range own = Code.isWhole(Code.type(c.getExpression())) ? range(c.getExpression(), next) : all; return own.fits(all) ? own : all; }
    if (e instanceof Assignment a) { String sign = a.getOperator().toString(); Range own = range(a.getRightHandSide(), next); if (sign.length() > 1) own = joined(sign.substring(0, sign.length() - 1), range(a.getLeftHandSide(), next), own, all); return own != null && own.fits(all) ? own : all; }
    if (e instanceof ConditionalExpression c) return range(c.getThenExpression(), next).with(range(c.getElseExpression(), next));
    if (e instanceof SwitchExpression s) { Range now = null; for (Expression item : results(s)) { Range own = range(item, next); now = now == null ? own : now.with(own); } return now == null || !now.fits(all) ? all : now; }
    if (e instanceof MethodInvocation m) return called(m, all, next).within(guarded(e, next));
    if (e instanceof Name || e instanceof FieldAccess) { IVariableBinding v = Code.variable(e); if (v != null && v.getConstantValue() instanceof Number known && Code.isWhole(v.getType())) return Range.of(known.longValue(), known.longValue()); if (v != null && v.getName().equals("length") && v.getDeclaringClass() == null && v.isField()) all = counted(length(e instanceof FieldAccess f ? f.getExpression() : ((QualifiedName) e).getQualifier(), next)); IVariableBinding own = v != null && Modifier.isStatic(v.getModifiers()) ? v : Code.own(e); if (own != null) return all.within(named(e, own, next)); if (v != null && v.isField() && Code.isWhole(v.getType()) && stored(e, v) instanceof Expression set) all = given(set, limits(v.getType()), next); return all.within(guarded(e, next)); }
    if (e instanceof PostfixExpression p) return range(p.getOperand(), next);
    return all;
  }
  static List<Expression> results(SwitchExpression s) {
    List<Expression> all = new ArrayList<>(); s.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement y) { if (Code.around(y, SwitchExpression.class) == s) all.add(y.getExpression()); return true; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } }); return all;
  }
  private Range called(MethodInvocation m, Range all, int next) {
    IMethodBinding b = m.resolveMethodBinding(); if (b == null) return all; String name = m.getName().getIdentifier(), type = Code.name(b.getDeclaringClass()); int given = m.arguments().size();
    if (given == 0 && (name.equals("length") && Code.isA(b.getDeclaringClass(), "java.lang.CharSequence") || name.equals("size") && (Code.isA(b.getDeclaringClass(), "java.util.Collection") || Code.isA(b.getDeclaringClass(), "java.util.Map")))) return counted(name.equals("length") ? length(m.getExpression(), next) : null);
    if (name.equals("ordinal") && type.equals("java.lang.Enum") && ordinal(m.getExpression(), m) instanceof Range place) return place;
    if (name.equals("compareTo") && type.equals("java.lang.Enum") && ordinal(m.getExpression(), m) instanceof Range one && ordinal(Code.argument(m, 0), m) instanceof Range two) return joined("-", one, two, all);
    if (type.equals("java.lang.Math") && given > 0) {
      Range a = range(Code.argument(m, 0), next), c = given > 1 ? range(Code.argument(m, 1), next) : a;
      switch (name) { case "min": return new Range(a.from.min(c.from), a.to.min(c.to)); case "max": return new Range(a.from.max(c.from), a.to.max(c.to)); case "abs": return a.from.signum() >= 0 ? a : a.from.equals(all.from) ? all : new Range(BigInteger.ZERO, a.to.max(a.from.negate())); case "addExact", "subtractExact", "multiplyExact": return a.isOne() && c.isOne() ? joined(name.startsWith("add") ? "+" : name.startsWith("sub") ? "-" : "*", a, c, all) : all; default: return all; }
    }
    if (type.equals("java.lang.Integer") || type.equals("java.lang.Long")) switch (name) { case "bitCount", "numberOfLeadingZeros", "numberOfTrailingZeros": return Range.of(0, 64);
      case "parseInt", "parseLong": { if (m.arguments().size() != 1 || !(((Expression) m.arguments().get(0)).resolveConstantExpressionValue() instanceof String digits) || !digits.matches("[+-]?\\d{1,18}")) return all; Range known = Range.of(Long.parseLong(digits), Long.parseLong(digits)); return known.fits(all) ? known : all; }
      default: return all; }
    boolean last = name.equals("lastIndexOf"); if (!type.equals("java.lang.String") || !last && !name.equals("indexOf")) return all;
    if (given == 1 && Code.string(m.getExpression()) instanceof String whole && Code.argument(m, 0).resolveConstantExpressionValue() instanceof Object part) { String text = part instanceof Integer c ? Character.toString(c) : part.toString(); int at = last ? whole.lastIndexOf(text) : whole.indexOf(text); return Range.of(at, at); }
    return Range.of(-1, length(m.getExpression(), next) instanceof Integer length ? last ? length : Math.max(0, length - 1) : Integer.MAX_VALUE);
  }
  /** The place of a constant among the others of its enum, or all the places a variable may stand for. */
  private static Range ordinal(Expression e, ASTNode at) {
    if (e != null && !(e instanceof ThisExpression) && Code.variable(e) == null) return null; ITypeBinding in = e != null ? Code.type(e) : Code.around(at, EnumDeclaration.class) instanceof EnumDeclaration d ? d.resolveBinding() : null; if (in == null || !in.isEnum()) return null;
    if (e != null && Code.variable(e) != null && Code.variable(e).isEnumConstant()) { long place = java.util.Arrays.stream(in.getErasure().getDeclaredFields()).filter(IVariableBinding::isEnumConstant).map(IVariableBinding::getName).toList().indexOf(Code.variable(e).getName()); if (place >= 0) return Range.of(place, place); }
    return Range.of(0, java.util.Arrays.stream(in.getErasure().getDeclaredFields()).filter(IVariableBinding::isEnumConstant).count());
  }
  private static Range counted(Integer length) { return length == null ? COUNT : Range.of(length, length); }
  /** How many characters a text has, or how many places an array, when the code around it says so. */
  private Integer length(Expression e, int deep) {
    e = Code.bare(e); if (e == null || deep == 0) return null; String text = Code.string(e); if (text != null) return text.length(); int next = deep - 1;
    if (e instanceof ArrayInitializer a) return a.expressions().size(); if (e instanceof ArrayCreation a) return a.getInitializer() != null ? length(a.getInitializer(), next) : Code.whole((Expression) a.dimensions().get(0)) instanceof Long n && COUNT.has(n) ? Integer.valueOf(n.intValue()) : null;
    if (e instanceof MethodInvocation m) return Code.calls(m, "java.lang.String", "toCharArray") ? length(m.getExpression(), next) : null;
    if (e instanceof InfixExpression i) return Code.isString(i) ? length(Common.operands(i), next) : null; if (e instanceof Assignment a) return a.getOperator() == Assignment.Operator.ASSIGN ? length(a.getRightHandSide(), next) : length(List.of(a.getLeftHandSide(), a.getRightHandSide()), next);
    IVariableBinding v = Code.variable(e); if (v == null) return null; if (v.getConstantValue() instanceof String own) return own.length(); boolean fixed = Modifier.isFinal(v.getModifiers()) && (!v.isField() || Modifier.isStatic(v.getModifiers())) || !v.isField() && v.isEffectivelyFinal();
    if (fixed) return r.unit.findDeclaringNode(v) instanceof VariableDeclaration d ? length(d.getInitializer(), next) : null; return v.isField() ? null : length(lastSet(e, v), next);
  }
  private Integer length(List<Expression> parts, int deep) {
    int all = 0; for (Expression item : parts) { Integer own = Code.isString(item) ? length(item, deep) : item.resolveConstantExpressionValue() instanceof Object value ? Integer.valueOf(value.toString().length()) : null; if (own == null) return null; all += own; } return all;
  }
  private static Range joined(String sign, Range a, Range b, Range all) {
    BigInteger zero = BigInteger.ZERO, one = BigInteger.ONE;
    switch (sign) {
      case "+": return a.isOne() ? b.plus(a.from) : b.isOne() ? a.plus(b.from) : new Range(a.from.add(b.from), a.to.add(b.to)); case "-": return b.isOne() ? a.plus(b.from.negate()) : new Range(a.from.subtract(b.to), a.to.subtract(b.from));
      // Two values that both may be several numbers aren't multiplied.
      case "*": return a.isOne() || b.isOne() ? a.times(b) : all;
      case "/": {
        Range now = null; for (BigInteger by : new BigInteger[] { b.from, b.to, one, one.negate() }) if (by.signum() != 0 && b.from.compareTo(by) <= 0 && b.to.compareTo(by) >= 0) { BigInteger w = a.from.divide(by), x = a.to.divide(by); Range own = new Range(w.min(x), w.max(x)); now = now == null ? own : now.with(own); }
        return now == null ? all : now;
      }
      case "%": if (b.has(0) && b.isOne()) return all; { BigInteger most = b.from.abs().max(b.to.abs()).subtract(one); return new Range(a.from.signum() < 0 ? a.from.max(most.negate()) : zero, a.to.signum() > 0 ? a.to.min(most) : zero); }
      case "&": if (a.isOne() && a.from.bitCount() == 1 && a.from.signum() > 0) return new Range(zero, zero).with(a); if (b.isOne() && b.from.bitCount() == 1 && b.from.signum() > 0) return new Range(zero, zero).with(b); if (a.from.signum() < 0 && b.from.signum() < 0) return all; return new Range(zero, a.from.signum() < 0 ? b.to : b.from.signum() < 0 ? a.to : a.to.min(b.to));
      case "|", "^": if (a.from.signum() < 0 || b.from.signum() < 0) return all; return new Range(sign.equals("|") ? a.from.max(b.from) : zero, one.shiftLeft(Math.max(a.to.bitLength(), b.to.bitLength())).subtract(one));
      case "<<", ">>", ">>>": {
        // Only the last bits of a count that is too big matter.
        if (b.isOne()) { BigInteger count = b.from.and(BigInteger.valueOf(all == LONG ? 63 : 31)); b = new Range(count, count); } if (b.from.signum() < 0 || b.to.compareTo(BigInteger.valueOf(all == LONG ? 63 : 31)) > 0) return sign.equals(">>") || sign.equals(">>>") && a.from.signum() >= 0 ? new Range(a.from.min(zero), a.to.max(zero)) : all; int least = b.from.intValue(), most = b.to.intValue();
        if (sign.equals("<<")) return least == most ? new Range(a.from.shiftLeft(least), a.to.shiftLeft(least)) : all;
        if (a.from.signum() < 0 && sign.equals(">>>")) return least == 0 ? all : new Range(zero, all.to.subtract(all.from).shiftRight(least)); return new Range(a.from.signum() < 0 ? a.from.shiftRight(least) : a.from.shiftRight(most), a.to.signum() < 0 ? a.to.shiftRight(most) : a.to.shiftRight(least));
      }
      default: return all;
    }
  }

  /** A variable: what it was set to, how a loop counts it, and what the conditions around the place say. */
  private Range named(Expression e, IVariableBinding v, int deep) {
    Range now = limits(v.getType()); SimpleName name = e instanceof SimpleName n ? n : e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression ? f.getName() : e instanceof QualifiedName q && Modifier.isStatic(v.getModifiers()) ? q.getName() : null;
    Range there = name != null && Code.isWhole(v.getType()) ? flow.at(name, v) : null; if (there == null && name != null && flow.isDead(name)) return now; if (v.isField()) return (there != null ? there : now).within(guarded(e, deep)); ASTNode made = r.unit.findDeclaringNode(v); Expression first = made instanceof VariableDeclaration d ? d.getInitializer() : null;
    if (first != null && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal())) return given(first, now, deep).within(guarded(e, deep));
    if (counted(e, v, deep) instanceof Range counted) return counted.within(guarded(e, deep));
    if (made != null && made.getParent() instanceof EnhancedForStatement loop && Code.uses(loop, v).stream().noneMatch(Code::isWritten) && items(loop.getExpression()) instanceof List<?> all && !all.isEmpty()) { Range items = null; for (Object item : all) { Range own = range((Expression) item, deep); items = items == null ? own : items.with(own); } return items.within(now).within(guarded(e, deep)); }
    Expression set = lastSet(e, v); if (set != null) now = given(set, now, deep); if (there != null) now = now.within(there); return now.within(guarded(e, deep));
  }
  Range given(Expression set, Range all) { return given(set, all, DEEP); }
  /** What a variable holds after an assignment or a++. Nothing is known of it when it got ~a. */
  private Range given(Expression set, Range all, int deep) {
    if (set instanceof PostfixExpression p) { Range own = range(p.getOperand(), deep).plus(p.getOperator() == PostfixExpression.Operator.INCREMENT ? 1 : -1); return own.fits(all) ? own : all; }
    return Code.bare(set) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.COMPLEMENT && Code.whole(set) == null ? all : range(set, deep).within(all);
  }
  /** The items of new int[] {1, 2} or List.of(1, 2), also behind a variable that nothing changes. */
  private List<?> items(Expression e) {
    e = Code.bare(e); if (e instanceof ArrayCreation a) return a.getInitializer() == null ? null : a.getInitializer().expressions(); if (e instanceof ArrayInitializer a) return a.expressions(); if (e instanceof MethodInvocation m) return Code.calls(m, "java.util.List", "of") && !m.resolveMethodBinding().isVarargs() ? m.arguments() : null;
    IVariableBinding v = Code.own(e); if (v == null || v.isField() || !v.isEffectivelyFinal() || !(r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment made)) return null;
    for (SimpleName use : Code.uses(Code.body(e), v)) if (!(Code.above(use) instanceof EnhancedForStatement) && !(use.getParent() instanceof QualifiedName) && !(use.getParent() instanceof ArrayAccess at && !(at.getParent() instanceof Assignment) && !(at.getParent() instanceof PostfixExpression) && !(at.getParent() instanceof PrefixExpression))) return null; return items(made.getInitializer());
  }
  static boolean inside(ASTNode n, ASTNode in) { return in != null && n.getStartPosition() >= in.getStartPosition() && Code.end(n) <= Code.end(in); }
  /** What a loop makes of its own variable in its body. Null when it doesn't count. */
  Range counted(Expression e, IVariableBinding v) { return counted(e, v, DEEP); }
  private Range counted(Expression e, IVariableBinding v, int deep) { return r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getInitializer() != null && d.getParent() instanceof VariableDeclarationExpression head && head.getParent() instanceof ForStatement loop && inside(e, loop.getBody()) ? counted(loop, v, d.getInitializer(), deep) : null; }
  /** for (int i = a; i < b; i++) with nothing else that writes i. */
  private Range counted(ForStatement loop, IVariableBinding v, Expression first, int deep) {
    if (loop.updaters().size() != 1 || loop.initializers().size() == 1 && loop.initializers().get(0) instanceof VariableDeclarationExpression head && head.fragments().size() > 1 || Code.uses(loop, v).stream().filter(Code::isWritten).count() != 1) return null; Expression step = Code.bare((Expression) loop.updaters().get(0));
    boolean up = step instanceof PostfixExpression p && p.getOperator() == PostfixExpression.Operator.INCREMENT || step instanceof PrefixExpression q && q.getOperator() == PrefixExpression.Operator.INCREMENT;
    if (!up || !(Code.bare(loop.getExpression()) instanceof InfixExpression test) || test.hasExtendedOperands()) return null; String sign = test.getOperator().toString(); Expression end = test.getRightOperand();
    if (!v.equals(Code.own(test.getLeftOperand()))) { if (!v.equals(Code.own(end))) return null; end = test.getLeftOperand(); sign = Common.mirrored(sign); }
    Range from = range(first, deep), to = range(end, deep); boolean until = sign.equals("!=") && from.isOne() && to.isOne() && from.to.compareTo(to.from) <= 0; if (!until && !sign.equals("<") && !(sign.equals("<=") && to.to.compareTo(limits(v.getType()).to) < 0)) return null; return new Range(from.from, sign.equals("<=") ? to.to : to.to.subtract(BigInteger.ONE));
  }
  /** The value a statement right before the place gave to a local variable, a++ for one that only went on. Null when anything else could have written it. */
  Expression lastSet(Expression at, IVariableBinding v) {
    for (Statement now = Code.around(at, Statement.class); now != null; now = Code.around(now, Statement.class)) {
      if (Code.uses(now, v).stream().anyMatch(use -> isWrittenBefore(use, at))) return null; if (Code.isLoop(now) && written(now, v, Integer.MAX_VALUE)) return null;
      for (Statement before = Code.before(now); before != null; before = Code.before(before)) {
        if (before instanceof VariableDeclarationStatement s) for (Object item : s.fragments()) if (v.isEqualTo(((VariableDeclarationFragment) item).resolveBinding())) return ((VariableDeclarationFragment) item).getInitializer();
        List<SimpleName> writes = Code.uses(before, v).stream().filter(Code::isWritten).toList(); if (writes.isEmpty() && !(v.isField() && hasCall(before))) continue;
        return writes.size() == 1 && !(v.isField() && hasCall(before)) && Code.outmost(Code.reference(writes.get(0))).getParent() instanceof Expression step && isAlwaysBefore(step, at) ? step instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN ? a.getRightHandSide() : step : null;
      }
      if (now.getParent() instanceof LambdaExpression || now.getParent() instanceof BodyDeclaration || !(now.getParent() instanceof Statement)) return null;
    }
    return null;
  }
  private static boolean hasCall(ASTNode in) { boolean[] found = { false }; in.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { found[0] = true; return false; } @Override public boolean visit(ClassInstanceCreation n) { found[0] = true; return false; } }); return found[0]; }
  /** In a = a + 1 the right side still sees the old value. */
  private static boolean isWrittenBefore(SimpleName use, Expression at) { return use.getStartPosition() < at.getStartPosition() && Code.isWritten(use) && !(Code.outmost(Code.reference(use)).getParent() instanceof Assignment a && inside(at, a.getRightHandSide())); }
  static boolean written(ASTNode in, IVariableBinding v, int before) { return Code.uses(in, v).stream().anyMatch(use -> use.getStartPosition() < before && Code.isWritten(use)); }

  /** Goes through the conditions that are true (or, turned, false) wherever a place is reached. Ends with true when one of them says enough. */
  boolean known(ASTNode place, Predicate<Fact> says) {
    ASTNode at = place;
    for (ASTNode up = at.getParent(); up != null && !(up instanceof BodyDeclaration); at = up, up = up.getParent()) {
      if (up instanceof LambdaExpression) return false;
      if (up instanceof IfStatement i && i.getExpression() != at && tell(i.getExpression(), i.getThenStatement() == at, says) || up instanceof ConditionalExpression c && c.getExpression() != at && tell(c.getExpression(), c.getThenExpression() == at, says)) return true;
      if (up instanceof WhileStatement w && w.getBody() == at && tell(w.getExpression(), true, says) || up instanceof ForStatement f && f.getExpression() != null && (f.getBody() == at || f.updaters().contains(at)) && tell(f.getExpression(), true, f.getBody() == at ? at.getStartPosition() : -1, says)) return true;
      if (up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) for (Expression item : Common.operands(i)) { if (item.getStartPosition() >= at.getStartPosition()) break; if (tell(item, i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND, says)) return true; }
      // A switch can go to a case without what stands above it.
      if (at instanceof Statement s) for (Statement before = Code.before(s); before != null && !(before instanceof SwitchCase); before = Code.before(before)) if (left(before) instanceof Expression end && tell(end, false, Code.end(before), says) || before instanceof AssertStatement a && tell(a.getExpression(), true, says) || before instanceof IfStatement i && (Code.leaves(i.getThenStatement()) && tell(i.getExpression(), false, says) || i.getElseStatement() != null && Code.leaves(i.getElseStatement()) && tell(i.getExpression(), true, says))) return true;
    }
    return false;
  }
  /** The same about something that never changes: what was known around a lambda or a class made here still holds in it. */
  boolean known(ASTNode place, Expression about, Predicate<Fact> says) {
    for (ASTNode at = place; at != null; at = isFixed(about) ? outer(at) : null) if (known(at, says)) return true; return false;
  }
  private static ASTNode outer(ASTNode at) { do at = at.getParent(); while (at != null && !(at instanceof LambdaExpression) && !(at instanceof AnonymousClassDeclaration) && !(at instanceof TypeDeclarationStatement)); return at; }
  /** Whether only local variables that nobody writes again are in it. */
  private static boolean isFixed(Expression e) {
    boolean[] fixed = { true }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { fixed[0] &= !(n.resolveBinding() instanceof IVariableBinding v) || isFixed(v); return true; } }); return fixed[0];
  }
  private static boolean isFixed(IVariableBinding v) { return !v.isField() && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal()); }
  /** What was false when a loop ended. */
  private static Expression left(Statement loop) {
    Expression end = loop instanceof WhileStatement w ? w.getExpression() : loop instanceof DoStatement d ? d.getExpression() : loop instanceof ForStatement f ? f.getExpression() : null; if (end == null) return null;
    boolean[] out = { false }; loop.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement b) { out[0] |= ExpressionSums.target(b) == loop; return true; } }); return out[0] ? null : end;
  }
  /** A condition, its value, and the place from which on that holds. */
  record Fact(Expression condition, boolean value, int from) {}
  private static boolean tell(Expression condition, boolean value, Predicate<Fact> says) { return tell(condition, value, -1, says); }
  private static boolean tell(Expression condition, boolean value, int from, Predicate<Fact> says) {
    condition = Code.bare(condition);
    if (condition instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return tell(p.getOperand(), !value, from, says);
    if (condition instanceof InfixExpression i && i.getOperator() == (value ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) { for (Expression item : Common.operands(i)) if (tell(item, value, from, says)) return true; return false; }
    if (meaning(condition) instanceof Expression set && tell(set, value, Code.end(set), says)) return true; return says.test(new Fact(condition, value, from < 0 ? Code.end(condition) : from));
  }
  /** Whether a value can have changed between two places of a method. */
  boolean isKept(Expression e, int from, int to) {
    boolean[] kept = { true };
    e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v) { ASTNode body = Code.body(e); if (body != null && v.isField() && !Modifier.isFinal(v.getModifiers()) && isTouched(body, from, to)) kept[0] = false; if (body != null) for (SimpleName use : Code.uses(body, v.getVariableDeclaration())) if (use.getStartPosition() > from && (e.getStartPosition() == to ? isWrittenBefore(use, e) : use.getStartPosition() < to && Code.isWritten(use))) kept[0] = false; } return false; } });
    return kept[0];
  }
  /** Whether a call between two places can have changed a field. */
  private boolean isTouched(ASTNode body, int from, int to) {
    boolean[] found = { false }; body.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { found[0] |= n instanceof SynchronizedStatement s && s.getStartPosition() >= from && s.getBody().getStartPosition() < to; return !found[0] && n.getStartPosition() < to && Code.end(n) > from && (n == body || !(n instanceof LambdaExpression) && !(n instanceof AnonymousClassDeclaration)); }
      @Override public void postVisit(ASTNode n) { found[0] |= n.getStartPosition() >= from && Code.end(n) <= to && flow.isTouching(n); }
    }); return found[0];
  }
  /** Whether an expression gives the same again while nothing is written: a name, its size, or a call of the code that only reads and that no other class can change. */
  boolean isSteady(Expression e) {
    e = Code.bare(e); if (e instanceof FieldAccess f) return isSteady(f.getExpression()); if (!(e instanceof MethodInvocation m)) return e instanceof Name || e instanceof ThisExpression;
    IMethodBinding b = m.resolveMethodBinding(); Expression on = Code.bare(m.getExpression()); if (b == null || !m.arguments().isEmpty() || on != null && !isSteady(on)) return false; b = b.getMethodDeclaration();
    return b.getDeclaringClass().isFromSource() ? !ExpressionPurity.isOpen(b, b.getDeclaringClass()) && purity.isPure(b) : !(on instanceof MethodInvocation) && b.getName().matches("size|length");
  }
  private Range guarded(Expression e, int deep) {
    Range[] now = { limits(Code.type(e)) }; if (!isSteady(e)) return now[0]; Expression counted = e instanceof MethodInvocation m && m.arguments().isEmpty() && m.getName().getIdentifier().matches("length|size") ? m.getExpression() : null;
    boolean fixed = isFixed(e); for (ASTNode at = e, up = at.getParent(); up != null && (!(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression) || fixed && outer(at) != null); at = up, up = up.getParent()) {
      Expression on = up instanceof SwitchStatement s ? s.getExpression() : up instanceof SwitchExpression s ? s.getExpression() : null; if (on == null || on == at || !ExpressionText.same(on, e) && (counted == null || !ExpressionText.same(on, counted)) || !isKept(e, Code.end(on), e.getStartPosition())) continue;
      Range its = chosen(up instanceof SwitchStatement s ? s.statements() : ((SwitchExpression) up).statements(), at); if (its != null) now[0] = now[0].within(its);
    }
    known(e, e, fact -> {
      if (counted != null && fact.value() && isKept(e, fact.from(), e.getStartPosition()) && isUntouched(counted, fact.from(), e.getStartPosition())) { Integer own = told(fact.condition(), counted); if (own != null) { now[0] = now[0].within(Range.of(own, own)); return false; } }
      Range next = limited(fact.condition(), fact.value(), now[0], one -> ExpressionText.same(one, e), null, deep); if (!next.equals(now[0]) && isKept(e, fact.from(), e.getStartPosition())) now[0] = next; return false;
    });
    return now[0];
  }
  /** What a condition leaves of a range. v: the variable that has it, when its conditions can also stand behind the name of another one. */
  Range limited(Expression condition, boolean value, Range now, Predicate<Expression> isIt, IVariableBinding v) { return limited(condition, value, now, isIt, v, DEEP); }
  private Range limited(Expression condition, boolean value, Range now, Predicate<Expression> isIt, IVariableBinding v, int deep) {
    condition = Code.bare(condition); if (condition instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return limited(p.getOperand(), !value, now, isIt, v, deep);
    if (v != null && meaning(condition) instanceof Expression set) { int from = Code.end(set), to = condition.getStartPosition(); return Code.uses(Code.body(condition), v).stream().anyMatch(use -> use.getStartPosition() > from && use.getStartPosition() < to && Code.isWritten(use)) ? now : limited(set, value, now, isIt, v, deep); }
    if (!(condition instanceof InfixExpression i)) return now; InfixExpression.Operator op = i.getOperator();
    if (op == InfixExpression.Operator.CONDITIONAL_AND || op == InfixExpression.Operator.CONDITIONAL_OR) {
      boolean each = op == InfixExpression.Operator.CONDITIONAL_AND == value; Range all = each ? now : null; for (Expression item : Common.operands(i)) if (each) all = limited(item, value, all, isIt, v, deep); else { Range one = limited(item, value, now, isIt, v, deep); all = all == null ? one : all.with(one); } return all;
    }
    if (i.hasExtendedOperands()) return now; String sign = op.toString(); boolean straight = isIt.test(i.getLeftOperand()); if (!straight && !isIt.test(i.getRightOperand())) return now;
    Expression other = straight ? i.getRightOperand() : i.getLeftOperand(); if (!Code.isWhole(Code.type(other))) return now; if (!straight) sign = Common.mirrored(sign); if (!value) sign = ExpressionText.turned(sign); if (sign == null) return now; Range its = range(other, Math.min(deep, 2));
    return switch (sign) { case "==" -> now.within(its); case "<" -> now.within(new Range(now.from, its.to.subtract(BigInteger.ONE))); case "<=" -> now.within(new Range(now.from, its.to)); case ">" -> now.within(new Range(its.from.add(BigInteger.ONE), now.to)); case ">=" -> now.within(new Range(its.from, now.to)); case "!=" -> its.isOne() && now.isAlone(its.from) ? now.without(its.from) : now; default -> now; };
  }
  /** The condition that a boolean variable stands for. */
  private static Expression meaning(Expression name) {
    return name instanceof SimpleName n && n.resolveBinding() instanceof IVariableBinding v && isFixed(v) && Code.isPrimitive(v.getType(), "boolean") && ((CompilationUnit) n.getRoot()).findDeclaringNode(v) instanceof VariableDeclaration d ? d.getInitializer() : null;
  }

  /** The numbers, or the lengths of the texts, that lead to a statement of a switch. Null when every value can. */
  private static Range chosen(List<?> statements, ASTNode at) {
    Range all = null; boolean isLabel = false;
    for (int i = statements.indexOf(at); i >= 0; i--) {
      if (!(statements.get(i) instanceof SwitchCase c)) { if (isLabel && Code.leaves((Statement) statements.get(i))) return all; isLabel = false; continue; }
      isLabel = true; if (c.isDefault()) return null; for (Object item : c.expressions()) { Long value = Code.string((Expression) item) instanceof String s ? Long.valueOf(s.length()) : Code.whole((Expression) item); if (value == null) return null; Range own = Range.of(value, value); all = all == null ? own : all.with(own); }
      if (c.isSwitchLabeledRule()) return all;
    }
    return all;
  }
  /** The length or the size that a condition gives away: s.isEmpty(), s.equals("ab"), s == "ab". */
  private static Integer told(Expression condition, Expression e) {
    if (condition instanceof InfixExpression i && !i.hasExtendedOperands() && i.getOperator() == InfixExpression.Operator.EQUALS) return ExpressionText.same(i.getLeftOperand(), e) ? length(i.getRightOperand()) : ExpressionText.same(i.getRightOperand(), e) ? length(i.getLeftOperand()) : null;
    if (!(condition instanceof MethodInvocation m) || m.getExpression() == null) return null; String name = m.getName().getIdentifier(); if (name.equals("isEmpty") && m.arguments().isEmpty()) return ExpressionText.same(m.getExpression(), e) ? 0 : null;
    if (!name.equals("equals") || m.arguments().size() != 1) return null; Expression other = (Expression) m.arguments().get(0); return ExpressionText.same(m.getExpression(), e) ? length(other) : ExpressionText.same(other, e) ? length(m.getExpression()) : null;
  }
  private static Integer length(Expression constant) { String text = Code.string(constant); return text == null ? null : text.length(); }
  /** Whether nothing happens to a collection between two places except that it is asked for something. A text never changes. */
  private static boolean isUntouched(Expression e, int from, int to) {
    if (Code.isString(e)) return true; IVariableBinding v = Code.variable(e); if (v == null) return false;
    return Code.uses(Code.body(e), v).stream().allMatch(use -> use.getStartPosition() <= from || use.getStartPosition() >= to || Code.reference(use).getParent() instanceof MethodInvocation m && m.getExpression() == Code.reference(use) && m.getName().getIdentifier().matches("size|isEmpty|get|contains|stream|containsKey"));
  }

  /** Whether a divisor is zero. some: on one of the ways to the place is enough. */
  boolean isZero(Expression e, boolean some) { return some ? isSometimesZero(Code.bare(e)) : isZero(e, 6); }
  /** The value is one of a few numbers that the code gives, or the first one of a counter. */
  private boolean isSometimesZero(Expression e) {
    ITypeBinding t = Code.type(e); if (!Code.isWhole(t) || Code.isBox(t)) return false; Range now = range(e); if (!t.getName().equals("long") && now.isAlone(BigInteger.ZERO) && now.isFew()) return !excluded(e);
    IVariableBinding v = Code.own(e); return v != null && !excluded(e) && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getInitializer() != null && isZero(d.getInitializer(), 5) && d.getParent() instanceof VariableDeclarationExpression head && head.getParent() instanceof ForStatement loop && inside(e, loop.getBody()) && counted(loop, v, d.getInitializer(), 3) != null && now.has(0);
  }
  private boolean isZero(Expression e, int deep) {
    Expression bare = Code.bare(e); Object value = bare == null ? null : bare.resolveConstantExpressionValue(); if (value instanceof Number n) return n.doubleValue() == 0; if (value instanceof Character c) return c == 0; if (deep == 0) return false;
    if ((bare instanceof Assignment || bare instanceof MethodInvocation || bare instanceof CastExpression || bare instanceof FieldAccess || bare instanceof ConditionalExpression) && Code.isWhole(Code.type(bare))) return range(bare).equals(Range.of(0, 0));
    if (bare instanceof MethodInvocation m && Code.calls(m, "java.lang.Math", "min", "max", "abs")) { double now = Double.NaN; for (Object item : m.arguments()) { if (!(((Expression) item).resolveConstantExpressionValue() instanceof Number known)) return false; double one = known.doubleValue(); now = Double.isNaN(now) ? one : m.getName().getIdentifier().equals("max") ? Math.max(now, one) : Math.min(now, one); } return now == 0; }
    IVariableBinding v = Code.own(bare);
    if (bare instanceof InfixExpression i && !i.hasExtendedOperands() && Code.isWhole(Code.type(i))) return i.getOperator() == InfixExpression.Operator.MINUS && ExpressionText.same(i.getLeftOperand(), i.getRightOperand()) || range(i).equals(Range.of(0, 0));
    if (v == null) return false; ASTNode made = r.unit.findDeclaringNode(v); Range now = Code.isWhole(v.getType()) ? named(bare, v, 3) : null; if (now != null && now.equals(Range.of(0, 0))) return true; if (now != null && !now.has(0) || excluded(bare)) return false;
    if (made instanceof VariableDeclaration d && d.getInitializer() != null && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal())) return isZero(d.getInitializer(), deep - 1);
    Expression set = lastSet(bare, v); return set != null && isZero(set, deep - 1);
  }
  private boolean excluded(Expression e) { return known(e, fact -> fact.condition() instanceof InfixExpression i && !i.hasExtendedOperands() && i.getOperator() == (fact.value() ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS) && (ExpressionText.same(i.getLeftOperand(), e) && Code.isWholeValue(i.getRightOperand(), 0) || ExpressionText.same(i.getRightOperand(), e) && Code.isWholeValue(i.getLeftOperand(), 0)) && isKept(e, fact.from(), e.getStartPosition())); }

  /** Whether an object is there for certain: it was made here, asked for null, or used before. */
  boolean isPresent(Expression e) { return Boolean.TRUE.equals(presence(e)); }
  /** TRUE: an object, FALSE: it was set to null or compared with null and can still be null, null: nothing is known. */
  Boolean presence(Expression e) { if (asked > 6) return null; asked++; try { return isObject(e) ? Boolean.TRUE : isDoubtful(e) ? Boolean.FALSE : null; } finally { asked--; } }
  private int asked;
  private boolean isObject(Expression e) {
    e = Code.bare(e); if (e == null || Code.isNull(e)) return false; ITypeBinding t = Code.type(e); if (t != null && t.isPrimitive() || e.resolveConstantExpressionValue() != null) return true;
    if (e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof InfixExpression || e instanceof PrefixExpression || e instanceof PostfixExpression || e instanceof InstanceofExpression) return true;
    if (e instanceof CastExpression c) return isPresent(c.getExpression()); if (e instanceof SwitchExpression s) return results(s).stream().allMatch(this::isPresent); if (e instanceof ConditionalExpression c) return isPresent(c.getThenExpression()) && isPresent(c.getElseExpression()); if (e instanceof Assignment a) return a.getOperator() != Assignment.Operator.ASSIGN || isPresent(a.getRightHandSide());
    if (e instanceof MethodInvocation m) return givesObject(m.resolveMethodBinding(), m); Expression place = e; IVariableBinding v = Code.own(e); if (v == null) return Code.variable(e) instanceof IVariableBinding far && (far.isEnumConstant() || ExpressionStreams.fixed(e) != null || isSteady(e) && (known(e, fact -> saysPresent(fact, place) && isKept(place, fact.from(), place.getStartPosition())) || stored(e, far) instanceof Expression set && isPresent(set))); if (v.isEnumConstant() || v.getConstantValue() != null) return true;
    if (r.unit.findDeclaringNode(v) instanceof SingleVariableDeclaration d && (d.getParent() instanceof Pattern p && !isAnyPart(p, d) || d.getParent() instanceof CatchClause || d.getParent() instanceof EnhancedForStatement f && !isRewritten(e, v) && holdsObjects(f.getExpression()))) return true; boolean fixed = isFixed(v);
    // What was known when a lambda was made still holds in it for a variable that never changes.
    for (ASTNode at = e; at != null; at = fixed ? outer(at) : null) if (known(at, fact -> (fixed || isStillObject(place, v, fact.from())) && saysPresent(fact, place)) || usedBefore(at, v)) return true;
    if ((fixed || v.isField() && Modifier.isFinal(v.getModifiers())) && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getInitializer() != null && isPresent(d.getInitializer())) return true;
    if (v.isField()) return stored(e, v) instanceof Expression set && isPresent(set); return Boolean.TRUE.equals(held(e, v)) || v.isParameter() && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getParent() instanceof LambdaExpression in && fixed && isGivenObject(in, (ASTNode) d);
  }
  /** Whether a part of a record pattern takes null, too, because it takes everything the record can hold there. */
  private static boolean isAnyPart(Pattern p, SingleVariableDeclaration d) {
    if (!(p.getParent() instanceof RecordPattern whole)) return false; ITypeBinding in = whole.getPatternType() == null ? null : whole.getPatternType().resolveBinding(); int at = whole.patterns().indexOf(p); if (in == null || d.getType().isVar()) return true;
    ITypeBinding[] parts = Arrays.stream(in.getDeclaredMethods()).filter(IMethodBinding::isCanonicalConstructor).map(IMethodBinding::getParameterTypes).findFirst().orElse(new ITypeBinding[0]); return at < 0 || at >= parts.length || d.getType().resolveBinding() == null || parts[at].getErasure().isSubTypeCompatible(d.getType().resolveBinding().getErasure());
  }
  /** What the last statement that wrote a field gave to it, or in a constructor its declaration. Null when anything behind it could have changed the field. */
  private Expression stored(Expression place, IVariableBinding v) {
    if (Modifier.isVolatile(v.getModifiers())) return null; int to = place.getStartPosition();
    for (Statement now = Code.around(place, Statement.class); now != null; now = Code.around(now, Statement.class)) {
      // A lambda can run much later.
      if (Code.body(now) != Code.body(place) || Code.isLoop(now) && !isKept(place, now.getStartPosition(), Code.end(now))) return null;
      for (Statement before = Code.before(now); before != null && !(before instanceof SwitchCase); before = Code.before(before)) if (Code.expression(before) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && ExpressionText.same(a.getLeftHandSide(), place)) return isKept(place, Code.end(before), to) ? a.getRightHandSide() : null;
      if (now.getParent() instanceof MethodDeclaration m && v.equals(Code.own(place)) && ExpressionFlow.isFresh(m, v) && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && isKept(place, now.getStartPosition(), to) && ExpressionFlow.blocks(m).stream().noneMatch(block -> written(block, v, Integer.MAX_VALUE) || isTouched(block, block.getStartPosition(), Code.end(block)))) return d.getInitializer();
      if (!(now.getParent() instanceof Statement)) return null;
    }
    return null;
  }
  private static boolean isRewritten(Expression e, IVariableBinding v) { ASTNode body = Code.body(e); return body == null || Code.uses(body, v).stream().anyMatch(Code::isWritten); }
  /** Whether a parameter of a function always gets an object: Optional, Map and the streams of known items call it. */
  private boolean isGivenObject(LambdaExpression function, ASTNode parameter) {
    if (!(Code.above(function) instanceof MethodInvocation call) || call.resolveMethodBinding() == null) return false; boolean first = function.parameters().get(0) == parameter; Expression key = Code.argument(call, 0);
    if (Code.calls(call, "java.util.Map", "computeIfPresent", "computeIfAbsent", "compute")) return first ? isPresent(key) : call.getName().getIdentifier().endsWith("Present"); if (Code.calls(call, "java.util.Map", "merge")) return true; if (Code.calls(call, "java.util.Map", "forEach")) return call.getExpression() != null && holdsObjects(call.getExpression());
    if (function.parameters().size() != 1) return false; String type = Code.name(call.resolveMethodBinding().getDeclaringClass()), name = call.getName().getIdentifier();
    return type.equals("java.util.Optional") && !name.equals("of") && !name.equals("ofNullable") || (type.equals("java.util.stream.Stream") && call.arguments().size() == 1 && !name.equals("sorted") && !name.equals("generate") || name.equals("forEach") && type.equals("java.lang.Iterable")) && holdsObjects(call.getExpression());
  }
  /** Whether no item of a collection or a stream is null. */
  private boolean holdsObjects(Expression e) {
    e = Code.bare(e); if (e instanceof ArrayCreation made) return made.getInitializer() != null && isPresentEach(made.getInitializer().expressions()); if (!(e instanceof MethodInvocation call) || call.resolveMethodBinding() == null) return false; String type = Code.name(call.resolveMethodBinding().getDeclaringClass()), name = call.getName().getIdentifier(); List<?> given = call.arguments(); Expression from = call.getExpression();
    return switch (type) {
      case "java.util.List", "java.util.Set", "java.util.Map" -> Set.of("of", "copyOf", "ofEntries").contains(name) || Set.of("stream", "keySet", "values").contains(name) && holdsObjects(from);
      case "java.util.Optional" -> name.equals("stream"); case "java.lang.String" -> name.equals("split"); case "java.nio.file.Files" -> name.equals("readAllLines"); case "java.lang.Class" -> call.resolveTypeBinding().isArray() && !name.equals("getEnumConstants");
      case "java.util.Collection" -> name.equals("stream") || name.equals("parallelStream") ? holdsObjects(from) : false;
      case "java.util.Arrays", "java.util.Collections" -> (name.equals("asList") || name.startsWith("singleton")) && isPresentEach(given);
      case "java.util.stream.IntStream", "java.util.stream.LongStream", "java.util.stream.DoubleStream" -> name.equals("mapToObj") && gives((Expression) given.get(0));
      case "java.util.stream.Stream", "java.util.stream.BaseStream" -> switch (name) { case "of" -> isPresentEach(given); case "map" -> gives((Expression) given.get(0)); case "filter" -> holdsObjects(from) || refuses((Expression) given.get(0)); case "sorted", "distinct", "limit", "skip", "peek", "parallel", "sequential", "unordered", "onClose", "toList", "takeWhile", "dropWhile" -> holdsObjects(from); default -> false; };
      default -> false; };
  }
  private boolean isPresentEach(List<?> all) { return !all.isEmpty() && all.stream().allMatch(item -> isPresent((Expression) item)) && (all.size() > 1 || Code.type((Expression) all.get(0)) instanceof ITypeBinding only && !only.isArray()); }
  /** Whether a function never gives null. */
  private boolean gives(Expression function) {
    function = Code.bare(function); if (function instanceof LambdaExpression l) return l.getBody() instanceof Expression e ? isPresent(e) : Code.only((Statement) l.getBody()) instanceof ReturnStatement end && isPresent(end.getExpression());
    return function instanceof MethodReference to && to.resolveMethodBinding() instanceof IMethodBinding m && (m.isConstructor() || givesObject(m, null));
  }
  /** Whether a function always gives true or false, and not null. */
  boolean answers(Expression function) {
    if (!(Code.bare(function) instanceof LambdaExpression l)) return gives(function); List<Expression> all = l.getBody() instanceof Expression e ? List.of(e) : returned(l.getBody()); return !all.isEmpty() && all.stream().allMatch(this::isPresent);
  }
  /** Whether a test is false for null, or fails with it. */
  private boolean refuses(Expression test) {
    test = Code.bare(test); if (test instanceof ExpressionMethodReference to) return to.getName().getIdentifier().equals("nonNull"); if (!(test instanceof LambdaExpression l) || !(l.getBody() instanceof Expression e) || !(l.parameters().get(0) instanceof VariableDeclaration d)) return false;
    IVariableBinding v = d.resolveBinding(); return v != null && Code.uses(e, v).stream().anyMatch(use -> saysPresent(e, true, use));
  }
  /** Whether a part is worked out whenever the whole is. */
  private static boolean isReached(ASTNode part, Expression whole) {
    for (ASTNode at = part, up = at.getParent(); at != whole; at = up, up = up.getParent()) if (up instanceof LambdaExpression || up instanceof ConditionalExpression c && c.getExpression() != at || up instanceof SwitchExpression || up instanceof InfixExpression i && i.getLeftOperand() != at && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR || i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND)) return false; return true;
  }
  private boolean isDoubtful(Expression e) {
    e = Code.bare(e); if (Code.isNull(e)) return true; if (e instanceof ConditionalExpression c) return Boolean.FALSE.equals(joined(List.of(c.getThenExpression(), c.getElseExpression())));
    if (e instanceof MethodInvocation m) return Boolean.FALSE.equals(joined(returned(m.resolveMethodBinding()))); IVariableBinding v = Code.own(e); ASTNode body = v == null ? null : Code.body(e); if (body == null) return false; if (!v.isField() && Boolean.FALSE.equals(held(e, v))) return true;
    if (v.isField() && Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()) && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && Code.isNull(d.getInitializer())) return true;
    for (SimpleName use : Code.uses(body, v)) if (use.getStartPosition() < e.getStartPosition() && Code.above(Code.reference(use)) instanceof InfixExpression i && (Code.isNull(i.getRightOperand()) || Code.isNull(i.getLeftOperand())) && isKept(e, use.getStartPosition(), e.getStartPosition()) && isAlwaysBefore(i, e)) return true;
    return false;
  }
  /** What one of several values is. An unknown one makes all of them unknown. */
  private Boolean joined(List<Expression> all) { boolean every = !all.isEmpty(); for (Expression item : all) { Boolean one = item == null ? null : presence(item); if (one == null) return null; every &= one; } return all.isEmpty() ? null : every; }
  /** What the ways to a place gave to a local variable: only objects, perhaps null, or something that isn't known. */
  private Boolean held(Expression at, IVariableBinding v) {
    List<Expression> all = new ArrayList<>(); boolean open = true; ASTNode in = at;
    search: for (Statement now = Code.around(at, Statement.class); now != null; in = now, now = Code.around(now, Statement.class)) {
      for (SimpleName use : Code.uses(now, v)) if (Code.isWritten(use) && (use.getStartPosition() < at.getStartPosition() ? !inside(use, in) : Code.isLoop(now))) all.add(written(use));
      if (now.getParent() instanceof LambdaExpression || now.getParent() instanceof BodyDeclaration) break; boolean other = false;
      for (Statement before = Code.before(now); before != null; before = Code.before(before)) {
        // The statements above a case only count when they run on into it.
        if (before instanceof SwitchCase c) { if (c.isSwitchLabeledRule() || Code.before(before) == null || Code.leaves(Code.before(before))) break; other = true; }
        if (before instanceof VariableDeclarationStatement s) for (Object item : s.fragments()) if (v.isEqualTo(((VariableDeclarationFragment) item).resolveBinding())) { if (((VariableDeclarationFragment) item).getInitializer() != null) all.add(((VariableDeclarationFragment) item).getInitializer()); open = false; break search; }
        boolean certain = false; for (SimpleName use : Code.uses(before, v)) if (Code.isWritten(use)) { all.add(written(use)); certain |= isAlwaysBefore(Code.reference(use).getParent(), at) || before instanceof TryStatement t && t.catchClauses().isEmpty(); } if (!other && (certain || isSet(before, v))) { open = false; break search; }
      }
    }
    return open ? null : joined(all);
  }
  /** Whether a variable has a new value behind a statement, or wasn't null when it kept the old one. */
  private static boolean isSet(Statement s, IVariableBinding v) {
    if (s instanceof Block b) { for (Object item : b.statements()) if (isSet((Statement) item, v)) return true; return false; } if (s instanceof ExpressionStatement e) return e.getExpression() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && v.isEqualTo(Code.own(a.getLeftHandSide()));
    if (s instanceof TryStatement t) return t.getFinally() != null && isSet(t.getFinally(), v) || isSet(t.getBody(), v) && t.catchClauses().stream().allMatch(item -> isSetOrLeft(((CatchClause) item).getBody(), v)); if (!(s instanceof IfStatement i) || !isSetOrLeft(i.getThenStatement(), v)) return false;
    if (i.getElseStatement() != null && isSetOrLeft(i.getElseStatement(), v)) return true; return (i.getElseStatement() == null || !written(i.getElseStatement(), v, Integer.MAX_VALUE)) && Code.bare(i.getExpression()) instanceof InfixExpression test && test.getOperator() == InfixExpression.Operator.EQUALS && (Code.isNull(test.getRightOperand()) && v.isEqualTo(Code.own(test.getLeftOperand())) || Code.isNull(test.getLeftOperand()) && v.isEqualTo(Code.own(test.getRightOperand())));
  }
  private static boolean isSetOrLeft(Statement s, IVariableBinding v) { return isSet(s, v) || s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof Block b && !b.statements().isEmpty() && (b.statements().getLast() instanceof ReturnStatement || b.statements().getLast() instanceof ThrowStatement); }
  /** What a variable gets where it is written. A count that goes on is an object, too. */
  private static Expression written(SimpleName use) { return Code.outmost(Code.reference(use)).getParent() instanceof Expression e ? e instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN ? a.getRightHandSide() : e : null; }
  private boolean isStillObject(Expression e, IVariableBinding v, int from) {
    ASTNode body = Code.body(e); if (body == null) return true; ASTNode loop = null; for (ASTNode up = e.getParent(); up != null && up != body; up = up.getParent()) if (Code.isLoop(up)) loop = up;
    for (SimpleName use : Code.uses(body, v)) if (use.getStartPosition() > from && Code.isWritten(use) && (isWrittenBefore(use, e) || loop != null && inside(use, loop) && from < loop.getStartPosition())) { Expression set = v.isField() ? null : written(use); if (set == null || !isPresent(set)) return false; }
    return true;
  }
  /** What a method that nobody can replace gives back. */
  List<Expression> returned(IMethodBinding m) {
    List<Expression> all = new ArrayList<>(); if (m == null || !(r.unit.findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration d) || d.getBody() == null || !(Modifier.isPrivate(m.getModifiers()) || Modifier.isStatic(m.getModifiers()) || Modifier.isFinal(m.getModifiers()) || Modifier.isFinal(m.getDeclaringClass().getModifiers()))) return all; return returned(d.getBody());
  }
  private static List<Expression> returned(ASTNode body) {
    List<Expression> all = new ArrayList<>(); body.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { if (n.getExpression() != null) all.add(n.getExpression()); return true; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }); return all;
  }
  private static boolean saysPresent(Fact fact, Expression e) { return saysPresent(fact.condition(), fact.value(), e); }
  private static boolean saysPresent(Expression c, boolean value, Expression e) {
    c = Code.bare(c); if (c instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return saysPresent(p.getOperand(), !value, e);
    if (c instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) {
      boolean all = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND, before = false; if (value == all) return Common.operands(i).stream().anyMatch(item -> saysPresent(item, value, e));
      // One side decided it, after those before it had gone the other way.
      for (Expression item : Common.operands(i)) { if (!before && !saysPresent(item, value, e)) return false; before |= saysPresent(item, all, e); } return true;
    }
    if (c instanceof ConditionalExpression o) return (saysPresent(o.getExpression(), true, e) || saysPresent(o.getThenExpression(), value, e)) && (saysPresent(o.getExpression(), false, e) || saysPresent(o.getElseExpression(), value, e));
    if (c instanceof InfixExpression i && !i.hasExtendedOperands() && (Code.isNull(i.getRightOperand()) && ExpressionText.same(i.getLeftOperand(), e) || Code.isNull(i.getLeftOperand()) && ExpressionText.same(i.getRightOperand(), e))) return i.getOperator() == (value ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS);
    if (c instanceof MethodInvocation m && m.arguments().size() == 1 && ExpressionText.same(Code.argument(m, 0), e)) { if (Code.calls(m, "java.util.Objects", "isNull")) return !value; if (value && (m.getName().getIdentifier().equals("equals") || Code.calls(m, "java.util.Objects", "nonNull"))) return true; }
    // Whatever t.isEmpty() gave, t was there.
    boolean[] asked = { false }; Expression whole = c; c.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation m) { asked[0] |= m.getExpression() != null && ExpressionText.same(m.getExpression(), e) && isReached(m, whole); return !asked[0]; } }); if (asked[0]) return true;
    return value && (c instanceof InstanceofExpression i ? ExpressionText.same(i.getLeftOperand(), e) : c instanceof PatternInstanceofExpression p && ExpressionText.same(p.getLeftOperand(), e));
  }
  /** Methods that never give null. call: null for a method reference. */
  private boolean givesObject(IMethodBinding m, MethodInvocation call) {
    if (m == null || m.getDeclaringClass() == null) return false; if (m.getReturnType().isPrimitive() || ExpressionLibrary.isPresent(m)) return true; String name = m.getName();
    if ((name.equals("orElse") || name.equals("orElseGet")) && Code.name(m.getDeclaringClass()).equals("java.util.Optional")) return call != null && (name.equals("orElse") ? isPresent(Code.argument(call, 0)) : gives(Code.argument(call, 0))); if ((name.startsWith("compute") || name.equals("merge")) && call != null && Code.calls(call, "java.util.Map", name)) return !name.equals("computeIfPresent") && gives((Expression) call.arguments().getLast());
    if (name.equals("get") && call != null && call.getExpression() != null && Code.calls(call, "java.util.List", "get") && holdsObjects(call.getExpression())) return true;
    if (call != null && Code.calls(call, "java.util.stream.Stream", "reduce") && call.arguments().size() > 1) return isPresent(Code.argument(call, 0)) && gives((Expression) call.arguments().get(1));
    if (call != null && Code.calls(call, "java.util.stream.Stream", "collect") && call.arguments().size() == 1) return isJoining(Code.argument(call, 0));
    List<Expression> own = returned(m); return !own.isEmpty() && own.stream().allMatch(this::isPresent);
  }
  private boolean isJoining(Expression e) { return Code.bare(e) instanceof MethodInvocation m && (Code.calls(m, "java.util.stream.Collectors", "joining") || Code.calls(m, "java.util.stream.Collectors", "collectingAndThen") && isJoining(Code.argument(m, 0)) && Code.bare(Code.argument(m, 1)) instanceof LambdaExpression f && f.getBody() instanceof Expression body && (isPresent(body) || f.parameters().get(0) instanceof VariableDeclaration it && Code.own(body) != null && Code.own(body).isEqualTo(it.resolveBinding()))); }
  /** An earlier statement of the same way has already called something on it, and nothing wrote it since. */
  private boolean usedBefore(ASTNode e, IVariableBinding v) {
    ASTNode body = Code.body(e); if (body == null) return false;
    for (SimpleName use : Code.uses(body, v)) {
      if (use.getStartPosition() >= e.getStartPosition()) continue; ASTNode at = Code.outmost(Code.reference(use)), up = at.getParent();
      boolean used = up instanceof MethodInvocation m && m.getExpression() == at || up instanceof FieldAccess f && f.getExpression() == at || up instanceof QualifiedName q && q.getQualifier() == at || up instanceof ArrayAccess a && a.getArray() == at || up instanceof EnhancedForStatement f && f.getExpression() == at || up instanceof SynchronizedStatement || up instanceof SwitchStatement w && w.statements().stream().noneMatch(item -> item instanceof SwitchCase c && c.expressions().stream().anyMatch(one -> Code.isNull((Expression) one))) || up instanceof MethodInvocation c && c.arguments().indexOf(at) == 0 && (Code.calls(c, "java.util.Objects", "requireNonNull") || Code.calls(c, "java.util.Arrays", "asList") && v.getType().isArray()) || Code.isBox(v.getType()) && (isUnboxed((Expression) at, up) || up instanceof Assignment a && a.getOperator() != Assignment.Operator.ASSIGN);
      if (used && isAlwaysBefore(at, e) && (isFixed(v) || isStillObject((Expression) e, v, use.getStartPosition()))) return true;
    }
    return false;
  }
  private static boolean isUnboxed(Expression at, ASTNode up) {
    if (up instanceof InfixExpression i) { String sign = i.getOperator().toString(); if (Code.isString(i)) return false; if (!sign.equals("==") && !sign.equals("!=")) return true; return Common.operands(i).stream().anyMatch(item -> Code.type(item) != null && Code.type(item).isPrimitive()); }
    return up instanceof PrefixExpression || up instanceof IfStatement || up instanceof WhileStatement || up instanceof DoStatement || up instanceof AssertStatement a && a.getExpression() == at || up instanceof ConditionalExpression c && c.getExpression() == at || Code.isPrimitive(Code.wanted(at), "boolean") || Code.isNumber(Code.wanted(at));
  }
  /** Whether no way from the declaration of a variable to one of its uses leads over another use, or over this one twice. */
  static boolean isFirst(SimpleName use, IVariableBinding v, ASTNode declared) {
    for (ASTNode up = use.getParent(); up != null && (Code.isLoop(up) || !inside(declared, up)); up = up.getParent()) if (Code.isLoop(up) && !isLeft(use, up)) return false;
    return Code.uses(Code.body(use), v).stream().noneMatch(one -> one.getStartPosition() < use.getStartPosition() && isMaybeBefore(one, use));
  }
  private static boolean isMaybeBefore(ASTNode first, ASTNode place) {
    ASTNode child = first, up = first.getParent(); for (; !inside(place, up); child = up, up = up.getParent()) if (isLast(child, place)) return false;
    if (up instanceof IfStatement i) return i.getExpression() == child; if (up instanceof ConditionalExpression c) return c.getExpression() == child; if (!(child instanceof Statement s)) return true;
    List<Statement> all = Code.siblings(s); for (int i = Math.max(0, all.indexOf(s)); i < all.size() && !inside(place, all.get(i)); i++) if (isLast(all.get(i), place)) return false; return true;
  }
  /** Whether a statement leads away from a place behind it. */
  private static boolean isLast(ASTNode n, ASTNode place) {
    if (n instanceof ReturnStatement || n instanceof ThrowStatement) return true; if (n instanceof Block b) return !b.statements().isEmpty() && isLast((ASTNode) b.statements().getLast(), place); if (n instanceof IfStatement i) return i.getElseStatement() != null && isLast(i.getThenStatement(), place) && isLast(i.getElseStatement(), place);
    if (!(n instanceof BreakStatement) && !(n instanceof ContinueStatement)) return false; ASTNode up = n.getParent(); while (up != null && !Code.isLoop(up) && !(n instanceof BreakStatement && up instanceof SwitchStatement)) up = up.getParent(); return up != null && inside(place, up);
  }
  /** Whether a loop ends after a place in it was reached. */
  private static boolean isLeft(ASTNode place, ASTNode loop) { for (ASTNode up = place; up != loop; up = up.getParent()) if (isLast(up, loop)) return true; return false; }
  private static boolean isFilling(ASTNode n) { return n instanceof FieldDeclaration || n instanceof Initializer; }
  /** Whether a statement of a switch stands above a place in the same case. */
  private static boolean isRunInto(SwitchStatement s, ASTNode child, ASTNode place) {
    List<?> all = s.statements(); int at = all.indexOf(child); if (at < 0) return false; for (Object next : all.subList(at + 1, all.size())) if (next instanceof SwitchCase) return false; else if (inside(place, (Statement) next)) return true; return false;
  }
  /** Whether the way to a place always leads over another one. */
  static boolean isAlwaysBefore(ASTNode first, ASTNode place) {
    ASTNode child = first, up = first.getParent();
    for (; up != null; child = up, up = up.getParent()) {
      if (inside(place, up)) return up instanceof Block || up instanceof FieldDeclaration || up instanceof InfixExpression || up instanceof MethodInvocation || up instanceof Assignment || up instanceof VariableDeclarationStatement || up instanceof IfStatement i && i.getExpression() == child || up instanceof ConditionalExpression c && c.getExpression() == child || up instanceof WhileStatement w && w.getExpression() == child || up instanceof SynchronizedStatement || up instanceof SwitchStatement s && (s.getExpression() == child || isRunInto(s, child, place));
      // Fields get their values from top to bottom. A method runs when somebody calls it.
      if (up instanceof BodyDeclaration own) { ASTNode in = up.getParent(), beside = place; while (beside != null && beside.getParent() != in) beside = beside.getParent(); return isFilling(up) && isFilling(beside) && up.getStartPosition() < beside.getStartPosition() && Modifier.isStatic(own.getModifiers()) == Modifier.isStatic(((BodyDeclaration) beside).getModifiers()); }
      boolean later = up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) && i.getLeftOperand() != child;
      if (later || up instanceof ConditionalExpression c && c.getExpression() != child || up instanceof IfStatement i && i.getExpression() != child || up instanceof LambdaExpression || Code.isLoop(up) && Code.loopBody(up) == child || up instanceof CatchClause || up instanceof SwitchStatement s && s.getExpression() != child || up instanceof SwitchExpression || up instanceof TryStatement t && t.getFinally() != child && !t.catchClauses().stream().allMatch(item -> Code.leaves(((CatchClause) item).getBody()))) return false;
    }
    return false;
  }
}
