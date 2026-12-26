import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Calls and comparisons of objects that don't do what they seem to do, or that a shorter call replaces. */
final class ExpressionCalls extends ASTVisitor {
  // Objects that are only equal to themselves, though they hold a value.
  private static final Set<String> HOLDERS = Set.of("java.lang.StringBuilder", "java.lang.StringBuffer", "java.util.concurrent.atomic.AtomicBoolean", "java.util.concurrent.atomic.AtomicInteger", "java.util.concurrent.atomic.AtomicIntegerArray", "java.util.concurrent.atomic.AtomicLong", "java.util.concurrent.atomic.AtomicLongArray",
    "java.util.concurrent.atomic.AtomicReference", "java.util.concurrent.atomic.LongAdder", "java.util.concurrent.atomic.DoubleAdder", "java.util.concurrent.atomic.LongAccumulator", "java.util.concurrent.atomic.DoubleAccumulator");
  private static final Map<String, String> CHARSETS = Map.of("UTF-8", "UTF_8", "UTF8", "UTF_8", "US-ASCII", "US_ASCII", "ASCII", "US_ASCII", "ISO-8859-1", "ISO_8859_1", "UTF-16", "UTF_16", "UTF-16BE", "UTF_16BE", "UTF-16LE", "UTF_16LE");
  // Methods that take the name of a character set, and the Java version since which the same method takes the set itself.
  private static final Map<String, Integer> NAMED = Map.ofEntries(Map.entry("java.lang.String", 6), Map.entry("java.io.InputStreamReader", 6), Map.entry("java.io.OutputStreamWriter", 6), Map.entry("java.io.PrintStream", 10), Map.entry("java.io.PrintWriter", 10), Map.entry("java.util.Scanner", 10),
    Map.entry("java.net.URLEncoder", 10), Map.entry("java.net.URLDecoder", 10), Map.entry("java.nio.channels.Channels", 10), Map.entry("java.util.Properties", 10), Map.entry("java.io.ByteArrayOutputStream", 10));
  // Calls whose result says whether they did anything, by the class that declares them.
  private static final Map<String, Pattern> TOLD = told("java.io.File", ".*", "java.io.InputStream", "read|skip|available|markSupported", "java.io.Reader", "read|skip|ready|markSupported", "java.lang.AbstractStringBuilder", "capacity|(?:last)?[iI]ndexOf|codePoint.*|offsetByCodePoints|substring|subSequence", "java.lang.Math", ".*", "java.lang.StrictMath", ".*", "java.lang.String", ".*", "java.lang.Thread", "interrupted", "java.math.BigDecimal", ".*", "java.math.BigInteger", ".*", "java.net.InetAddress", ".*", "java.net.URI", ".*", "java.nio.channels.AsynchronousChannelGroup", ".*", "java.nio.channels.Channel", "isOpen",
    "java.nio.channels.FileChannel", "open|map|lock|tryLock|write", "java.nio.channels.ScatteringByteChannel", "read", "java.nio.channels.SocketChannel", "open|socket|isConnected|isConnectionPending", "java.util.Arrays", ".*", "java.util.Collections", "(?!addAll).*", "java.util.List", "of", "java.util.Map", "of|ofEntries|entry", "java.util.Set", "of", "java.util.UUID", ".*",
    "java.util.concurrent.BlockingQueue", "offer|remove", "java.util.concurrent.CountDownLatch", "await|getCount", "java.util.concurrent.ExecutorService", "awaitTermination|isShutdown|isTerminated", "java.util.concurrent.ForkJoinPool", "awaitQuiescence", "java.util.concurrent.Semaphore", "tryAcquire|availablePermits|isFair|hasQueuedThreads|getQueueLength|getQueuedThreads",
    "java.util.concurrent.locks.Condition", "await|awaitNanos|awaitUntil", "java.util.concurrent.locks.Lock", "tryLock|newCondition", "java.util.regex.Pattern", ".*", "java.util.regex.Matcher", "pattern|toMatchResult|start|end|group|groupCount|matches|find|lookingAt|quoteReplacement|replace.*|region(?:Start|End)|has.*Bounds|hitEnd|requireEnd",
    "java.util.stream.BaseStream", ".*", "java.util.stream.Stream", ".*", "java.util.stream.IntStream", ".*", "java.util.stream.LongStream", ".*", "java.util.stream.DoubleStream", ".*");
  private static Map<String, Pattern> told(String... rows) { Map<String, Pattern> all = new java.util.HashMap<>(); for (int i = 0; i < rows.length; i += 2) all.put(rows[i], Pattern.compile(rows[i + 1])); for (String box : Code.BOXES) all.put(box, Pattern.compile(".*")); return all; }

  private final Report r; private final ExpressionText texts; private final ExpressionPurity purity; private final ExpressionValues values;
  ExpressionCalls(Report report, ExpressionText texts, ExpressionPurity purity, ExpressionValues values) { r = report; this.texts = texts; this.purity = purity; this.values = values; }
  private String said(ASTNode n) { return ExpressionText.said(r.text(n)); }
  private static ITypeBinding in(IMethodBinding m) { return m == null ? null : m.getDeclaringClass(); }
  private static boolean isStatic(IMethodBinding m) { return m != null && Modifier.isStatic(m.getModifiers()); }

  // ---- the same object or an equal one
  @Override public boolean visit(InfixExpression n) {
    if (n.hasExtendedOperands() || ExpressionText.isBeginning(n) || Common.operands(n).size() != 2) return true; String sign = n.getOperator().toString(); Expression left = n.getLeftOperand(), right = n.getRightOperand();
    if (sign.equals("==") || sign.equals("!=")) { objects(n, sign, left, right); if (Code.isNull(left) != Code.isNull(right)) optional(n, sign.equals("=="), Code.isNull(left) ? right : left); }
    if (Code.isPrimitive(Code.type(right), "char") || Code.isPrimitive(Code.type(left), "char")) return true; if (Code.whole(right) != null) counts(n, sign, left, Code.whole(right)); else if (Code.whole(left) != null) counts(n, Common.mirrored(sign), right, Code.whole(left)); return true;
  }
  private void objects(InfixExpression n, String sign, Expression left, Expression right) {
    ITypeBinding a = Code.type(left), b = Code.type(right); if (a == null || b == null || a.isPrimitive() || b.isPrimitive() || Code.isNull(left) || Code.isNull(right)) return;
    // An element of a List<? extends String> has a type of its own.
    Expression made = isMade(right) || isMadeBefore(right, left) ? right : isMade(left) || isMadeBefore(left, right) ? left : null; int at = texts.sign(left, right, sign); boolean plain = !a.isCapture() && !b.isCapture();
    if (plain && Code.isString(left) && Code.isString(right) && !a.isTypeVariable() && !b.isTypeVariable()) equal(r.add("StringEquality", at, at + 2, "'" + sign + "' only asks whether '" + said(left) + "' and '" + said(right) + "' are the same object, not whether the texts are equal"), n, sign, left, right);
    else if (plain && Code.isA(a, "java.lang.Number") && Code.isA(b, "java.lang.Number")) equal(r.add("NumberEquality", at, at + 2, "'" + sign + "' only asks whether '" + said(left) + "' and '" + said(right) + "' are the same object, not whether the numbers are equal"), n, sign, left, right);
    if (made != null) equal(r.add("NewObjectEquality", made, "'" + said(made) + "' is made here, so '" + sign + "' is always '" + sign.equals("!=") + "'"), n, sign, left, right);
  }
  /** A variable that got a new object where it was declared, and nothing has used since. */
  private boolean isMadeBefore(Expression e, Expression other) {
    if (!(Code.bare(e) instanceof SimpleName n) || !(n.resolveBinding() instanceof IVariableBinding v) || v.isField() || !(Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal()) || !(r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d) || d.getInitializer() == null || d.getInitializer() instanceof ParenthesizedExpression || !isMade(d.getInitializer())) return false;
    ASTNode body = Code.body(n); return body != null && body == Code.body(d) && Code.uses(other, v).isEmpty() && ExpressionValues.isFirst(n, v, d);
  }
  private boolean isMade(Expression e) {
    e = Code.bare(e); if (e instanceof ClassInstanceCreation || e instanceof ArrayCreation) return true; if (!(e instanceof MethodInvocation m) || m.resolveMethodBinding() == null) return false; if (ExpressionLibrary.isNew(m.resolveMethodBinding())) return true;
    List<Expression> own = values.returned(m.resolveMethodBinding()); return !own.isEmpty() && own.stream().allMatch(item -> Code.bare(item) instanceof ClassInstanceCreation || Code.bare(item) instanceof ArrayCreation);
  }
  private void equal(Report.Problem problem, InfixExpression n, String sign, Expression left, Expression right) {
    boolean not = sign.equals("!=");
    // A name in front of another constant: the two are worked out before anybody looks at the values.
    String call = not ? "!equals()" : "equals()", turn = not ? "!" : ""; Boolean present = Code.bare(left) instanceof Name && n.resolveConstantExpressionValue() != null ? null : values.presence(left);
    if (!Boolean.FALSE.equals(present)) texts.put(problem, "Replace '" + sign + "' with '" + call + "'", n, turn + texts.before(Code.bare(left)) + ".equals(" + texts.bare(right).text() + ")"); if (Boolean.TRUE.equals(present)) return;
    texts.put(present == null ? problem.other() : problem, "Replace '" + sign + "' with null-safe '" + call + "'", n, turn + "~java.util.Objects.equals(" + texts.bare(left).text() + ", " + texts.bare(right).text() + ")");
  }

  /** a == null ? b == null : a.equals(b) and other ways to write Objects.equals(a, b). */
  private void safely(MethodInvocation n, IMethodBinding m) {
    Expression a = Code.bare(n.getExpression()), b = Code.bare((Expression) n.arguments().get(0)); if (!Code.is(m.getParameterTypes()[0], "java.lang.Object") || isMadeHere(a) || a instanceof SimpleName && Code.own(a) == null && Code.variable(a) == null) return;
    boolean not = Code.above(n) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT; Expression top = not ? (Expression) Code.above(n) : n, whole = null, part = null; ASTNode up = Code.above(top);
    InfixExpression.Operator and = not ? InfixExpression.Operator.CONDITIONAL_OR : InfixExpression.Operator.CONDITIONAL_AND, or = not ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR;
    if (isPlain(a) && up instanceof ConditionalExpression c && isPlain(b)) { boolean then = Code.bare(c.getThenExpression()) == top; if (isTest(c.getExpression(), a, then) && isTest(then ? c.getElseExpression() : c.getThenExpression(), b, not)) whole = c; }
    if (isPlain(a) && up instanceof InfixExpression i && i.getOperator() == and && isSecond(i, top) && isTest(i.getLeftOperand(), a, !not)) { part = i; if (isPlain(b) && Code.above(i) instanceof InfixExpression o && o.getOperator() == or && isSecond(o, i) && Code.bare(o.getLeftOperand()) instanceof InfixExpression same && !same.hasExtendedOperands() && same.getOperator() == (not ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS)
      && (ExpressionText.same(same.getLeftOperand(), a) && ExpressionText.same(same.getRightOperand(), b) || ExpressionText.same(same.getLeftOperand(), b) && ExpressionText.same(same.getRightOperand(), a))) whole = o; }
    Expression place = whole != null ? whole : part != null ? part : n; if (place == n && up instanceof InfixExpression i && i.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && !ExpressionText.isBeginning(i) && Common.operands(i).size() == 2
      && !(i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR && Code.bare(i.getRightOperand()) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT)) return;
    Report.Problem problem = r.add("EqualsReplaceableByObjectsCall", place, "'Objects.equals()' compares '" + said(a) + "' and '" + said(b) + "' and takes care of null"); if (whole == null && !(part != null && r.on("EqualsReplaceableByObjectsCall.checkNotNull"))) problem.offered();
    texts.put(problem, "Replace with 'Objects.equals()'", place, (not && place != n ? "!" : "") + "~java.util.Objects.equals(" + texts.bare(a).text() + ", " + texts.bare(b).text() + ")");
  }
  private static boolean isSecond(InfixExpression i, Expression e) { List<Expression> both = Common.operands(i); return !ExpressionText.isBeginning(i) && both.size() == 2 && Code.bare(both.get(1)) == e; }
  /** x == null, or with not: x != null */
  private static boolean isTest(Expression e, Expression x, boolean not) { return Code.bare(e) instanceof InfixExpression i && !i.hasExtendedOperands() && i.getOperator() == (not ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS) && (Code.isNull(i.getRightOperand()) && ExpressionText.same(i.getLeftOperand(), x) || Code.isNull(i.getLeftOperand()) && ExpressionText.same(i.getRightOperand(), x)); }
  private static boolean isPlain(Expression e) { e = Code.bare(e); return e instanceof Name || e instanceof ThisExpression || e instanceof FieldAccess f && isPlain(f.getExpression()) || e instanceof ArrayAccess a && isPlain(a.getArray()) && (isPlain(a.getIndex()) || a.getIndex() instanceof NumberLiteral); }
  private boolean isMadeHere(Expression e) {
    e = Code.bare(e); if (e == null || e instanceof ThisExpression || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof StringLiteral || e instanceof TextBlock || e instanceof TypeLiteral || e.resolveConstantExpressionValue() != null) return true; IVariableBinding v = Code.variable(e);
    return v != null && v.isField() && Modifier.isFinal(v.getModifiers()) && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && d.getInitializer() != null && isMadeHere(d.getInitializer());
  }

  /** The class behind casts and branches, where the other side is of a known class, too. */
  private ITypeBinding hidden(Expression e, Expression other) { ITypeBinding t = kind(e, 3), with = kind(other, 3); return t == null || with == null || Code.is(with, "java.lang.Object") ? null : t; }
  /** What an object is for certain, whatever the variable or the cast around it says. */
  private ITypeBinding kind(Expression whole, int deep) {
    Expression e = Code.bare(whole); ITypeBinding t = Code.type(e); if (deep > 0 && Code.own(e) instanceof IVariableBinding v && !v.isField() && t != null && !t.isPrimitive()) {
      Expression set = values.lastSet(e, v); if (set != null && kind(set, deep - 1) instanceof ITypeBinding own && !own.isPrimitive() && own.isSubTypeCompatible(t)) return own;
      ITypeBinding[] told = { null }; if (values.known(e, e, fact -> fact.value() && (told[0] = asked(fact.condition(), e)) != null && values.isKept(e, fact.from(), e.getStartPosition())) && told[0].isSubTypeCompatible(t)) return told[0]; return t;
    }
    if (e instanceof CastExpression c) return kind(c.getExpression(), deep) instanceof ITypeBinding own && !own.isPrimitive() && t != null && own.isSubTypeCompatible(t) ? own : t;
    List<Expression> all = e instanceof ConditionalExpression c ? List.of(c.getThenExpression(), c.getElseExpression()) : e instanceof SwitchExpression s ? ExpressionValues.results(s) : List.of(); if (all.isEmpty()) return Code.isNull(e) ? null : t; ITypeBinding same = null;
    for (Expression item : all) { ITypeBinding own = kind(item, deep); if (own == null || same != null && own.isSubTypeCompatible(same)) continue; if (same != null && !same.isSubTypeCompatible(own)) return t; same = own; } return same;
  }
  private static ITypeBinding asked(Expression test, Expression e) { return test instanceof InstanceofExpression i && ExpressionText.same(i.getLeftOperand(), e) ? i.getRightOperand().resolveBinding() : test instanceof PatternInstanceofExpression p && ExpressionText.same(p.getLeftOperand(), e) && p.getPattern() instanceof TypePattern of ? of.getPatternVariable().getType().resolveBinding() : null; }
  /** The type of "on ? a : b" itself, not the one its place asks for. */
  private static ITypeBinding plain(Expression e) { return Code.bare(e) instanceof ConditionalExpression c && plain(c.getThenExpression()) instanceof ITypeBinding one && one.isEqualTo(plain(c.getElseExpression())) ? one : Code.type(e); }
  /** Whether two sides are the same object whenever they are worked out. */
  private boolean isSame(Expression a, Expression b) { return a != null && b != null && ExpressionText.same(a, b) && !purity.hasEffect(a); }
  private void equals(MethodInvocation n, IMethodBinding m, String name) {
    ITypeBinding in = in(m); Expression on = n.getExpression(); List<?> given = n.arguments(); boolean stat = isStatic(m), both = false; Expression a = null, b = null;
    if (given.size() == 1 && !stat && Set.of("equals", "equalsIgnoreCase", "compareTo", "compareToIgnoreCase").contains(name) && (name.equals("equals") || Code.isA(in, "java.lang.Comparable"))) { a = on; b = (Expression) given.get(0); both = a == null ? Code.bare(b) instanceof ThisExpression : isSame(a, b); }
    else if (given.size() == 3 && stat && name.equals("equals") && Code.is(in, "java.util.Arrays")) both = isSame((Expression) given.get(0), (Expression) given.get(1));
    else if (given.size() == 2 && (stat && ((name.equals("compare") || name.equals("compareUnsigned")) && Code.isBox(in) || (name.equals("equals") || name.equals("deepEquals")) && Code.is(in, "java.util.Objects", "java.util.Arrays")) || !stat && name.equals("compare") && Code.isA(in, "java.util.Comparator"))) { a = (Expression) given.get(0); b = (Expression) given.get(1); both = isSame(a, b); }
    if (both) r.add("EqualsWithItself", n.getName(), "'" + said(b != null ? b : (Expression) given.get(1)) + "' is compared with itself"); if (a == null || !name.contains("quals") || name.endsWith("Case")) return;
    ITypeBinding x = plain(a), y = plain(b); boolean objects = Code.is(in, "java.util.Objects"); if (x == null || y == null) return;
    if (!name.equals("deepEquals") && !Code.is(in, "java.util.Arrays")) for (ITypeBinding t : new ITypeBinding[] { x, y, hidden(a, b), hidden(b, a) }) if (t != null && HOLDERS.contains(Code.name(t))) {
      Report.Problem problem = r.add("EqualsOnSuspiciousObject", n.getName(), "'" + t.getErasure().getName() + "' has no 'equals()' of its own: only the same object is equal"); if (stat || !x.isEqualTo(y) || !HOLDERS.contains(Code.name(x))) break; String text = null, by = "get()"; if (Code.name(x).startsWith("java.lang.")) { by = "toString()"; if (r.level >= 11) text = r.text(a) + ".compareTo(" + r.text(b) + ") == 0"; } else if (!Code.name(x).matches(".*(?:Boolean|Integer|Long)")) break; else text = texts.before(a) + ".get() == " + texts.before(b) + ".get()";
      if (text != null) texts.put(problem, "Replace with a comparison of '" + by + "' call results", n, n.getParent() instanceof InfixExpression ? "(" + text + ")" : new ExpressionText.Part(text, ExpressionText.EQUAL).in(ExpressionText.room(n))); break;
    }
    if (x.isArray() && y.isArray() && (!stat || objects && name.equals("equals") || Code.is(in, "java.util.Arrays") && name.equals("equals") && x.getDimensions() > 1 && y.getDimensions() > 1)) {
      String call = "Arrays." + (x.getDimensions() > 1 ? "deepEquals" : "equals"); texts.put(r.add(stat ? "ArrayObjectsEquals" : "ArrayEquals", n.getName(), stat && !objects ? "'Arrays.equals()' only compares the outer arrays" : "Two arrays are only equal here when they are the same object"), "Replace with '" + call + "()'", n, "~java.util." + call + "(" + r.text(a) + ", " + r.text(b) + ")");
    }
    if (!stat && Code.is(x, "java.net.URL") && !Code.isNull(b)) url(n.getName(), name);
  }
  private void url(ASTNode place, String name) { r.add("UrlHashCode", place, "'" + name + "()' of a URL asks the network for the address of its host"); }
  private void hash(MethodInvocation n, IMethodBinding m, String name) {
    Expression on = n.getExpression(); ITypeBinding t = Code.type(on);
    if (name.equals("hashCode") && n.arguments().isEmpty() && on != null) { if (Code.is(t, "java.net.URL")) url(n.getName(), name); else if (t != null && t.isArray()) hashed(r.add("ArrayHashCode", n.getName(), "The hash code of an array doesn't depend on what is in it"), n, on, "Replace with '", "' call"); }
    if (Code.is(in(m), "java.util.Objects") && name.equals("hash") && n.arguments().size() > 1) for (Object item : n.arguments()) if (Code.type((Expression) item) != null && Code.type((Expression) item).isArray()) hashed(r.add("ArrayHashCode", (Expression) item, "The hash code of the array '" + said((Expression) item) + "' doesn't depend on what is in it"), (Expression) item, (Expression) item, "Wrap with '", "'");
    if (Code.is(in(m), "java.util.Arrays") && name.equals("hashCode") && n.arguments().size() == 1 && Code.type((Expression) n.arguments().get(0)) instanceof ITypeBinding a && a.getDimensions() > 1) texts.put(r.add("ArrayObjectsEquals", n.getName(), "'Arrays.hashCode()' only looks at the outer array"), "Replace with 'Arrays.deepHashCode()'", n, "~java.util.Arrays.deepHashCode(" + r.text((Expression) n.arguments().get(0)) + ")");
  }
  private void hashed(Report.Problem problem, Expression n, Expression array, String before, String behind) { String call = "Arrays." + (Code.type(array).getDimensions() > 1 ? "deepHashCode" : "hashCode"); texts.put(problem, before + call + "()" + behind, n, "~java.util." + call + "(" + r.text(array) + ")"); }

  // ---- URLs as keys
  private static boolean isUrl(ITypeBinding t) { return Code.is(t, "java.net.URL") && !t.isWildcardType() && !t.isCapture(); }
  private static boolean holdsUrls(ITypeBinding t) { if (t == null || !t.isParameterizedType()) return false; ITypeBinding[] of = t.getTypeArguments(); if (Code.is(t, "java.util.Set", "java.util.Map") && isUrl(of[0])) return true; for (ITypeBinding item : of) if (holdsUrls(item)) return true; return false; }
  private void urls(VariableDeclaration n) { IVariableBinding v = n.resolveBinding(); if (v != null && holdsUrls(v.getType())) r.add("UrlHashCode", n.getName(), "'" + v.getName() + "' finds its URLs by their hash codes, and each of them asks the network"); }
  @Override public boolean visit(SingleVariableDeclaration n) { urls(n); return true; }
  @Override public boolean visit(VariableDeclarationFragment n) { urls(n); return true; }

  // ---- null where an Optional belongs
  private static boolean isOptional(ITypeBinding t) { return Code.is(t, "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble") && !t.isTypeVariable(); }
  @Override public boolean visit(NullLiteral n) {
    if (!r.on("OptionalAssignedToNull")) return false; ITypeBinding t = null, cast = null; ASTNode at = Code.outmost(n), up = at.getParent();
    for (; ; at = Code.outmost(up), up = at.getParent()) {
      if (up instanceof ConditionalExpression c && c.getExpression() != at) continue; if (up instanceof CastExpression c) { cast = c.resolveTypeBinding(); continue; }
      if (up instanceof YieldStatement) { SwitchExpression in = Code.around(up, SwitchExpression.class); if (in == null) return false; up = in; continue; } break;
    }
    if (up instanceof Assignment a && a.getRightHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN) t = Code.type(a.getLeftHandSide()); else if (up instanceof VariableDeclaration v && v.resolveBinding() != null) t = v.resolveBinding().getType(); else if (up instanceof ReturnStatement || up instanceof LambdaExpression) t = ExpressionText.result(up);
    else if (up instanceof MethodInvocation || up instanceof ConstructorInvocation || up instanceof SuperConstructorInvocation || up instanceof SuperMethodInvocation) { IMethodBinding m = Code.method(up); t = m == null ? null : ExpressionText.parameter(m.getMethodDeclaration(), up, at); } if (!isOptional(t)) return false;
    String name = t.getErasure().getName(), of = cast != null && cast.isParameterizedType() ? "<" + cast.getTypeArguments()[0].getName() + ">" : "";
    r.add("OptionalAssignedToNull", n, "Whoever gets this '" + name + "' doesn't expect null").fix("Replace with '" + name + ".empty()'", n, "~java.util." + name + "." + of + "empty()"); return false;
  }
  /** o != null && o.isPresent(), or o == null || !o.isPresent(). */
  private static boolean isAskedNext(InfixExpression n, boolean none, Expression value) {
    if (!(Code.above(n) instanceof InfixExpression all) || all.getOperator() != (none ? InfixExpression.Operator.CONDITIONAL_OR : InfixExpression.Operator.CONDITIONAL_AND)) return false; while (all.getParent() instanceof InfixExpression up && up.getOperator() == all.getOperator()) all = up; List<Expression> parts = Common.operands(all); int at = parts.indexOf(Code.outmost(n)); Expression next = at < 0 || at == parts.size() - 1 ? null : Code.bare(parts.get(at + 1));
    if (none) next = next instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? Code.bare(p.getOperand()) : null; return next instanceof MethodInvocation m && m.getName().getIdentifier().equals("isPresent") && ExpressionText.same(m.getExpression(), value) && Code.bare(m.getExpression()) instanceof FieldAccess == Code.bare(value) instanceof FieldAccess;
  }
  private void optional(InfixExpression n, boolean none, Expression value) {
    if (!r.on("OptionalAssignedToNull.WARN_ON_COMPARISON") || !isOptional(Code.type(value)) || isAskedNext(n, none, value)) return; boolean dated = none && r.level < 11; String call = none && !dated ? "isEmpty" : "isPresent()";
    texts.put(r.add("OptionalAssignedToNull", n, "'" + said(value) + "' says by itself whether it holds something, so it shouldn't be compared with null"), "Replace with '" + (dated ? "!" : "") + call + "'", n, (dated ? "!" : "") + texts.before(Code.bare(value)) + "." + (none && !dated ? "isEmpty()" : call));
  }

  // ---- size() == 0, indexOf(x) >= 0
  private void counts(InfixExpression n, String sign, Expression counted, long number) {
    Expression call = Code.bare(counted); boolean up = call instanceof SuperMethodInvocation; IMethodBinding m = Code.method(call); Expression on = call instanceof MethodInvocation c ? c.getExpression() : null; if (m == null || !(call instanceof MethodInvocation) && !up || on == null && !up) return;
    String name = m.getName(), key = sign + number; List<?> given = up ? ((SuperMethodInvocation) call).arguments() : ((MethodInvocation) call).arguments();
    if (given.isEmpty() && (name.equals("size") || name.equals("length")) && Set.of("==0", "!=0", ">0", ">=1", "<1").contains(key) && !(Code.bare(on) instanceof ThisExpression) && r.on("SizeReplaceableByIsEmpty")) {
      ITypeBinding t = up ? m.getDeclaringClass() : Code.type(on); boolean none = key.equals("==0") || key.equals("<1"); if (!none && r.on("SizeReplaceableByIsEmpty.ignoreNegations") || !hasIsEmpty(t) || List.of(r.value("SizeReplaceableByIsEmpty.ignoredTypes", "").split("[,\\[\\]\\s]+")).contains(Code.name(t))) return;
      String own = up ? "super" : texts.before(on); texts.put(r.add("SizeReplaceableByIsEmpty", n, "'" + said(n) + "' asks the same as '" + (none ? "" : "!") + ExpressionText.said(own) + ".isEmpty()'"), "Replace with 'isEmpty()'", n, (none ? "" : "!") + own + ".isEmpty()");
    }
    if (name.equals("indexOf") && given.size() == 1 && Set.of(">=0", "!=-1", "==-1", ">-1", "<0", "<=-1").contains(key)) {
      boolean text = Code.is(in(m), "java.lang.String") && Code.isString((Expression) given.get(0)); if (!text && !Code.isA(up ? in(m) : Code.type(on), "java.util.List") || Code.bare(on) instanceof ThisExpression && Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration d && d.getName().getIdentifier().equals("contains")) return;
      boolean none = Set.of("==-1", "<0", "<=-1").contains(key); String now = (none ? "!" : "") + (up ? "super" : texts.before(on)) + ".contains(" + r.text((Expression) given.get(0)) + ")"; texts.put(r.add(text ? "IndexOfReplaceableByContains" : "ListIndexOfReplaceableByContains", n, "'" + said(n) + "' asks the same as '" + ExpressionText.said(now) + "'"), "Replace 'indexOf()' with 'contains()'", n, now);
    }
  }
  private boolean hasIsEmpty(ITypeBinding t) {
    if (t == null) return false; if (Code.is(t, "java.lang.StringBuilder", "java.lang.StringBuffer", "java.lang.CharSequence") && r.level < 15) return false; List<ITypeBinding> all = new ArrayList<>(List.of(t.getErasure()));
    for (int i = 0; i < all.size(); i++) { ITypeBinding now = all.get(i); for (IMethodBinding m : now.getDeclaredMethods()) if (m.getName().equals("isEmpty") && m.getParameterTypes().length == 0 && Code.isPrimitive(m.getReturnType(), "boolean")) return true; if (now.getSuperclass() != null) all.add(now.getSuperclass().getErasure()); for (ITypeBinding up : now.getInterfaces()) all.add(up.getErasure()); }
    return false;
  }

  // ---- calls
  @Override public boolean visit(SuperMethodInvocation n) {
    if (n.getName().getIdentifier().equals("finalize") && n.arguments().isEmpty()) finalized(n.getName(), n); if (n.resolveMethodBinding() instanceof IMethodBinding m) emptied(n, n.getName(), m, n.arguments(), "super"); ignored(n, n.getName(), n.resolveMethodBinding(), ExpressionText.isUsed(n)); return true;
  }
  private void finalized(SimpleName name, ASTNode n) { if (!(Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration d && d.getName().getIdentifier().equals("finalize") && d.parameters().isEmpty())) r.add("NoExplicitFinalizeCalls", name, "'finalize()' is called by hand; the garbage collector calls it when the object is no longer used"); }
  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; m = m.getMethodDeclaration(); String name = n.getName().getIdentifier(); Expression on = n.getExpression(); List<?> given = n.arguments(); int count = given.size(); ITypeBinding in = m.getDeclaringClass(); Expression first = count > 0 ? (Expression) given.get(0) : null;
    equals(n, m, name); hash(n, m, name); ignored(n, n.getName(), m, ExpressionText.isUsed(n)); charset(n, m, given); varargs(n, m, given); itself(on, given, name); ITypeBinding t = Code.type(on);
    if (first != null && !isStatic(m) && on != null && isUrl(ExpressionText.type(first)) && (Code.isA(t, "java.util.Set") || Code.isA(t, "java.util.Map"))) r.add("UrlHashCode", on, "'" + said(on) + "' finds a URL by its hash code, which asks the network for the address of its host");
    switch (name) {
      case "equals" -> { if (count == 1 && on != null) { empty(n, on, first); if (r.level >= 7 && r.on("EqualsReplaceableByObjectsCall")) safely(n, m); } }
      case "divide", "setScale" -> { if (count == 1 && Code.is(in, "java.math.BigDecimal")) r.add("BigDecimalMethodWithoutRoundingCalled", n.getName(), "'" + name + "()' without a rounding mode throws when the exact result has more digits"); }
      case "set" -> { if (on != null) emptied(n, n.getName(), m, given, r.text(on)); }
      case "finalize" -> { if (count == 0) finalized(n.getName(), n); }
      case "sleep" -> { if (Code.is(in, "java.lang.Thread") && isBusy(n) && m.getParameterTypes().length > 0 && m.getParameterTypes()[0].isPrimitive()) r.add("BusyWait", n.getName(), "'Thread.sleep()' in a loop asks again and again instead of waiting for a signal"); }
      case "run" -> { if (count == 0 && Code.isA(in, "java.lang.Thread")) r.add("ThreadRun", n.getName(), "'run()' does its work in this thread; only 'start()' begins another one").fix("Replace with 'start()'", n.getName(), "start"); }
      case "printStackTrace" -> { if (count == 0 && Code.isA(in, "java.lang.Throwable")) r.add("ThrowablePrintStackTrace", n.getName(), "'printStackTrace()' writes to the error output, where a log can't find it"); }
      case "print", "println" -> { if (count == 1 && Code.isA(ExpressionText.type(first), "java.lang.Throwable") && Code.variable(on) instanceof IVariableBinding v && Code.is(v.getDeclaringClass(), "java.lang.System")) r.add("ThrowablePrintedToSystemOut", first, "'" + said(first) + "' is printed, though a log could keep it"); }
      case "toArray" -> { if (count == 1 && on != null && Code.isA(in, "java.util.Collection")) toArray(n, on, first); }
      case "asList" -> { if (Code.is(in, "java.util.Arrays")) asList(n, given); }
      case "getClass" -> { if (count == 0 && Code.bare(on) instanceof Expression made && (made instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null || made instanceof ArrayCreation)) classOf(n, made); }
      case "replaceAll", "split" -> { if (Code.is(in, "java.lang.String")) pattern(n, name, first, count == 2 ? (Expression) given.get(1) : null); }
      default -> { }
    }
    return true;
  }
  /** local.set(null) */
  private void emptied(Expression n, SimpleName name, IMethodBinding m, List<?> given, String on) { if (m.getName().equals("set") && given.size() == 1 && Code.isNull((Expression) given.get(0)) && Code.isA(m.getDeclaringClass(), "java.lang.ThreadLocal")) texts.put(r.add("ThreadLocalSetWithNull", name, "The thread keeps the entry with null; 'remove()' takes it out"), "Replace with 'ThreadLocal.remove()' call", n, on + ".remove()"); }
  /** s.equals("") */
  private void empty(MethodInvocation n, Expression on, Expression first) {
    boolean turned = "".equals(literal(on)) && !"".equals(literal(first)); Expression text = turned ? first : on; if (!turned && !"".equals(literal(first)) || !Code.is(ExpressionText.type(text), "java.lang.String") || r.level < 6) return;
    if (turned && r.on("StringEqualsEmptyString.SUPPRESS_FOR_VALUES_WHICH_COULD_BE_NULL") && !values.isPresent(text)) return; texts.put(r.add("StringEqualsEmptyString", n.getName(), "'" + said(n) + "' asks the same as 'isEmpty()'"), "Replace with 'isEmpty()'", n, texts.before(text) + ".isEmpty()");
  }
  private static String literal(Expression e) { return Code.bare(e) instanceof StringLiteral || Code.bare(e) instanceof TextBlock ? Code.string(Code.bare(e)) : null; }
  /** list.add(list). Of map.put(map, map) only the value counts. */
  private void itself(Expression on, List<?> given, String name) {
    if (!(on instanceof Name || on instanceof FieldAccess) || name.equals("equals") || !Code.isA(Code.type(on), "java.util.Collection") && !Code.isA(Code.type(on), "java.util.Map")) return; Expression own = null;
    for (Object item : given) if (Code.variable((Expression) item) != null && ExpressionText.same(on, (Expression) item)) own = (Expression) item; if (own != null) r.add("CollectionAddedToSelf", own, "'" + said(on) + "." + name + "()' gets the collection itself");
  }

  /** A loop that waits for something another thread does. */
  private static boolean isBusy(MethodInvocation n) {
    for (ASTNode at = n, up = n.getParent(); up != null && !(up instanceof BodyDeclaration || up instanceof LambdaExpression); at = up, up = up.getParent()) if (at == Code.loopBody(up) && !(up instanceof EnhancedForStatement)) {
      Expression test = up instanceof WhileStatement w ? w.getExpression() : up instanceof DoStatement d ? d.getExpression() : ((ForStatement) up).getExpression(); if (test == null || Boolean.TRUE.equals(test.resolveConstantExpressionValue())) return true; boolean[] open = { false };
      test.accept(new ASTVisitor() {
        @Override public boolean visit(MethodInvocation c) { open[0] = true; return false; }
        @Override public boolean visit(ClassInstanceCreation c) { open[0] = true; return false; }
        @Override public boolean visit(ArrayAccess c) { open[0] = true; return false; }
        @Override public boolean visit(SimpleName c) { if (c.resolveBinding() instanceof IVariableBinding v && v.isField() && v.getDeclaringClass() != null && !Modifier.isFinal(v.getModifiers())) open[0] = true; return false; }
      }); if (open[0]) return true;
    }
    return false;
  }

  // ---- arrays and lists
  private void toArray(MethodInvocation n, Expression on, Expression first) {
    if (!r.value("ToArrayCallWithZeroLengthArrayArgument.myMode", "ALWAYS").equals("ALWAYS") && !(r.value("ToArrayCallWithZeroLengthArrayArgument.myMode", "").equals("BY_LEVEL") && r.level >= 7) || !(Code.bare(first) instanceof ArrayCreation made) || made.getInitializer() != null || made.getType().getDimensions() != 1 || made.dimensions().size() != 1) return;
    Expression size = Code.bare((Expression) made.dimensions().get(0)), of = Code.receiver(size); if (of == null || !(size instanceof MethodInvocation c) || !c.arguments().isEmpty() || !c.getName().getIdentifier().equals("size")) return;
    // The keys and the values of a map are as many as the map says.
    boolean view = Code.bare(on) instanceof MethodInvocation v && v.arguments().isEmpty() && Set.of("keySet", "values", "entrySet").contains(v.getName().getIdentifier()) && v.getExpression() != null && Code.isA(Code.type(v.getExpression()), "java.util.Map") && ExpressionText.same(v.getExpression(), of);
    if (!view && (!ExpressionText.same(on, of) || on.getNodeType() != of.getNodeType())) return;
    texts.put(r.add("ToArrayCallWithZeroLengthArrayArgument", n.getName(), "The array with the size of '" + said(on) + "' is filled with null first; an empty one is enough"), "Replace argument with empty array", first, "new " + r.text(made.getType().getElementType()).replaceFirst("^java\\.lang\\.(?=[A-Z]\\w*$)", "") + "[0]");
  }
  private void asList(MethodInvocation n, List<?> given) {
    if (given.size() > 1 || !given.isEmpty() && Code.isNull((Expression) given.get(0)) || !r.on("ArraysAsListWithZeroOrOneArgument")) return; Expression only = given.isEmpty() ? null : (Expression) given.get(0), bare = Code.bare(only); if (bare instanceof ArrayCreation made && isNoItem(made)) only = null; else if (only != null && Code.type(only) != null && Code.type(only).isArray() && !Code.type(only).getComponentType().isPrimitive()) return;
    boolean list = r.level >= 9 && (only == null || values.isPresent(only)); String call = list ? "List.of" : only == null ? "Collections.emptyList" : "Collections.singletonList", to = n.typeArguments().isEmpty() ? "" : "<" + r.text((ASTNode) n.typeArguments().get(0)) + ">"; ASTNode from = n.getExpression() == null ? n.getName() : n.getExpression();
    Report.Problem problem = r.add("ArraysAsListWithZeroOrOneArgument", n.getName(), only == null ? "'Arrays.asList()' makes an empty list that another call has ready" : "'Arrays.asList()' makes an array for the only item of the list");
    problem.fix("Replace with '" + call + "()'", from.getStartPosition(), Code.end(n.getName()), "~java.util." + call.replace(".", "." + to)); if (only == null && !given.isEmpty()) problem.fix("Replace with '" + call + "()'", (Expression) given.get(0), "");
  }
  private static boolean isNoItem(ArrayCreation made) { return made.getInitializer() != null ? made.getInitializer().expressions().isEmpty() : made.dimensions().size() == 1 && Code.isWholeValue((Expression) made.dimensions().get(0), 0); }
  /** call(new String[] {"a", "b"}) where call("a", "b") does the same. */
  private void varargs(ASTNode n, IMethodBinding m, List<?> given) {
    if (m == null || !m.isVarargs() || given.size() != m.getParameterTypes().length || !r.on("RedundantArrayCreation") || !(Code.bare((Expression) given.get(given.size() - 1)) instanceof ArrayCreation made)) return; if (n instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty()) m = m.getMethodDeclaration(); ITypeBinding[] wanted = m.getParameterTypes(); ITypeBinding last = wanted[wanted.length - 1], own = Code.type(made); boolean generic = last.getElementType().isTypeVariable() && !(n instanceof MethodInvocation c && !c.typeArguments().isEmpty());
    List<?> items = made.getInitializer() == null ? List.of() : made.getInitializer().expressions(); if (own == null || own.getDimensions() < last.getDimensions() || own.getDimensions() > last.getDimensions() && !generic && !Code.is(last.getElementType(), "java.lang.Object") || own.getComponentType().isPrimitive() && !last.getElementType().isPrimitive() || made.getInitializer() == null && !isNoItem(made)) return; for (Object item : items) if (item instanceof ArrayInitializer) return;
    if (items.size() == 1 && Code.type((Expression) items.get(0)) instanceof ITypeBinding only && (only.isArray() || only.isNullType())) return; List<ITypeBinding> now = new ArrayList<>(); for (Object item : given.subList(0, given.size() - 1)) now.add(Code.type((Expression) item)); for (Object item : items) now.add(Code.type((Expression) item));
    if (now.contains(null) || isAnother(m, now) || n instanceof Expression e && (isAsked(e, generic && items.isEmpty()) || generic && Code.isUsed(e) && !keepsType(e, m, own.getComponentType(), items))) return;
    Expression whole = (Expression) given.get(given.size() - 1); ArrayInitializer list = made.getInitializer(); int from = made.getStartPosition(), to = list == null ? Code.end(made) : list.getStartPosition(); Report.Problem problem = r.add("RedundantArrayCreation", from, to, "The compiler makes the array for '" + m.getName() + "()' by itself"); String name = "Remove explicit array creation";
    if (items.isEmpty()) { ASTNode before = given.size() == 1 ? null : (ASTNode) given.get(given.size() - 2); problem.fix(name, before == null ? whole.getStartPosition() : Code.end(before), Code.end(whole), ""); return; }
    int first = ((ASTNode) items.get(0)).getStartPosition(), end = Code.end((ASTNode) items.get(items.size() - 1)); problem.fix(name, whole.getStartPosition(), first, notes(whole.getStartPosition(), first).stripLeading()).fix(name, end, Code.end(whole), notes(end, Code.end(whole)).stripTrailing());
  }
  private String notes(int from, int to) { StringBuilder all = new StringBuilder(" "); for (Comment c : texts.lost(from, to, "")) all.append(r.text(c)).append(c.isLineComment() ? r.line(from) : " "); return all.toString(); }
  /** Whether another call follows: then the original leaves the array alone, except for a few methods. */
  private static boolean isAsked(Expression n, boolean open) {
    if (!(Code.above(n) instanceof MethodInvocation c) || Code.bare(c.getExpression()) != n || c.resolveMethodBinding() == null) return false; ITypeBinding in = c.resolveMethodBinding().getDeclaringClass(); String name = c.getName().getIdentifier(); if (Set.of("toString", "hashCode", "equals", "getClass").contains(name) || Code.isString(n)) return false;
    return in.getPackage() != null && in.getPackage().getName().equals("java.lang.reflect") ? Set.of("getName", "invoke", "newInstance").contains(name) : !(open && Code.isA(Code.type(n), "java.util.Collection"));
  }
  /** Whether the result of a generic call still fits when the items say what it is, and not the array. */
  private static boolean keepsType(Expression n, IMethodBinding m, ITypeBinding component, List<?> items) {
    List<ITypeBinding> all = new ArrayList<>(); for (Object item : items) if (!Code.type((Expression) item).isNullType()) all.add(Code.type((Expression) item)); ITypeBinding[] others = m.getParameterTypes(); boolean same = false; for (ITypeBinding t : all) same |= t.isPrimitive() ? Code.boxed(t).equals(component.getName()) : t.isEqualTo(component);
    if (same && all.stream().allMatch(t -> ExpressionTargets.fits(t, component, true)) || all.isEmpty() && !items.isEmpty() || items.isEmpty() && Arrays.stream(others).limit(others.length - 1).anyMatch(t -> t.isParameterizedType() || t.isTypeVariable())) return true;
    ASTNode at = Code.outmost(n), up = at.getParent(); while (up instanceof ConditionalExpression c && c.getExpression() != at) { at = Code.outmost(c); up = at.getParent(); } if (up instanceof InfixExpression || up instanceof MethodInvocation c && c.getExpression() == at) return true;
    if (up instanceof EnhancedForStatement f) return takes(f.getParameter().getType().resolveBinding(), all); ITypeBinding to = up instanceof ReturnStatement || up instanceof LambdaExpression ? ExpressionText.result(up) : up instanceof MethodInvocation || up instanceof ClassInstanceCreation || up instanceof SuperMethodInvocation ? ExpressionText.parameter(up, at) : Code.wanted(at instanceof Expression e ? e : n);
    if (to == null || !m.isConstructor() && m.getReturnType().isTypeVariable()) return to != null && takes(to, all); for (ITypeBinding of : to.getTypeArguments()) { ITypeBinding w = of.isCapture() ? of.getWildcard() : of; if (!w.isWildcardType() || w.getBound() != null && (!w.isUpperbound() || !takes(w.getBound(), all))) return false; } return true;
  }
  private static boolean takes(ITypeBinding to, List<ITypeBinding> all) { return Code.is(to, "java.lang.Object") || !all.isEmpty() && all.stream().allMatch(t -> ExpressionTargets.fits(t, to, true)); }
  @Override public boolean visit(ConstructorInvocation n) { varargs(n, n.resolveConstructorBinding(), n.arguments()); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { varargs(n, n.resolveConstructorBinding(), n.arguments()); return true; }
  @Override public boolean visit(EnumConstantDeclaration n) { varargs(n, n.resolveConstructorBinding(), n.arguments()); return true; }
  /** Whether the arguments one by one would choose another method of the same name. */
  private static boolean isAnother(IMethodBinding m, List<ITypeBinding> now) {
    List<ITypeBinding> all = new ArrayList<>(List.of(m.getDeclaringClass()));
    for (int i = 0; i < all.size(); i++) {
      for (IMethodBinding other : all.get(i).getErasure().getDeclaredMethods()) if (other.getName().equals(m.getName()) && other.isConstructor() == m.isConstructor() && !other.isEqualTo(m) && !m.overrides(other)) {
        ITypeBinding[] to = other.getParameterTypes(); if (to.length != now.size() && !(other.isVarargs() && to.length <= now.size() + 1)) continue; boolean fits = true;
        for (int at = 0; at < now.size() && fits; at++) { ITypeBinding t = other.isVarargs() && at >= to.length - 1 ? to[to.length - 1].getComponentType() : to[at], own = now.get(at); fits = t.isTypeVariable() || own.isNullType() && !t.isPrimitive() || own.isAssignmentCompatible(t.getErasure()) || own.isPrimitive() && !t.isPrimitive() && (Code.is(t, "java.lang.Object", "java.lang.Number", "java.io.Serializable", "java.lang.Comparable") || Code.name(t).equals("java.lang." + Code.boxed(own))); }
        if (fits) return true;
      }
      if (!m.isConstructor()) { if (all.get(i).getSuperclass() != null) all.add(all.get(i).getSuperclass()); for (ITypeBinding up : all.get(i).getInterfaces()) all.add(up); }
    }
    return false;
  }
  private void classOf(MethodInvocation n, Expression made) {
    Type t = made instanceof ClassInstanceCreation c ? c.getType() : ((ArrayCreation) made).getType(); if (t instanceof ParameterizedType p) t = p.getType(); String text = r.text(t); if (t instanceof ArrayType a) text = r.text(a.getElementType() instanceof ParameterizedType p ? p.getType() : a.getElementType()) + "[]".repeat(a.getDimensions());
    Report.Problem problem = r.add("InstantiatingObjectToGetClassObject", n, "The object is only made to ask for its class, which '" + text + ".class' already names"); if (ExpressionText.isUsed(n)) texts.put(problem, "Replace with direct class object access", n, text + ".class");
  }
  private static final Pattern SPECIAL = Pattern.compile("[\\\\^$.|?*+()\\[{]");
  private void pattern(MethodInvocation n, String name, Expression first, Expression to) {
    if (Code.string(first) instanceof String sign && Set.of(".", "|", "$", "^").contains(sign)) { Report.Problem problem = r.add("ReplaceAllDot", Code.bare(first), "'" + sign + "' has a meaning of its own in a regular expression and doesn't stand for the character itself"); if (literal(first) != null) problem.fix("Escape regex meta character", Code.bare(first), "\"\\\\" + sign + "\""); }
    if (name.equals("replaceAll") && to != null && Code.string(first) instanceof String from && Code.string(to) instanceof String by && !SPECIAL.matcher(from).find() && !by.contains("\\") && !by.contains("$")) r.add("ReplaceAllNonRegex", n.getName(), "'" + said(first) + "' is plain text, so 'replace()' does the same without a regular expression").fix("Replace with 'replace()'", n.getName(), "replace");
  }

  // ---- results nobody takes
  @Override public boolean visit(ExpressionMethodReference n) { reference(n, n.getName(), n.resolveMethodBinding(), n.getExpression()); return true; }
  @Override public boolean visit(TypeMethodReference n) { reference(n, n.getName(), n.resolveMethodBinding(), null); return true; }
  @Override public boolean visit(SuperMethodReference n) { reference(n, n.getName(), n.resolveMethodBinding(), null); return true; }
  private void reference(MethodReference n, SimpleName name, IMethodBinding m, Expression on) {
    IMethodBinding single = Code.single(Code.type(n)); if (m == null) return; ignored(n, name, m, single == null || !Code.isPrimitive(single.getReturnType(), "void"));
    if (Code.is(m.getDeclaringClass(), "java.net.URL") && (m.getName().equals("equals") || m.getName().equals("hashCode"))) url(name, m.getName()); if (!m.getName().equals("equals") || Code.is(m.getDeclaringClass(), "java.util.Arrays")) return;
    List<ITypeBinding> both = new ArrayList<>(); if (on != null && !(on instanceof Name x && x.resolveBinding() instanceof ITypeBinding)) both.add(Code.type(on)); if (single != null) both.addAll(List.of(single.getParameterTypes()));
    for (ITypeBinding t : both) if (HOLDERS.contains(Code.name(t))) { r.add("EqualsOnSuspiciousObject", name, "'" + t.getErasure().getName() + "' has no 'equals()' of its own: only the same object is equal"); return; }
  }
  // What only tests a text when the try around it catches the exception.
  private static final Map<String, Pattern> TRIED = Map.of("java.util.UUID", Pattern.compile("fromString"), "java.util.Optional", Pattern.compile("get|orElseThrow"), "java.util.regex.Pattern", Pattern.compile("compile"));
  private static final Pattern READ = Pattern.compile("(?:parse(?!Unsigned|Boolean)|valueOf|decode).*"), OPENED = Pattern.compile("get|getAs\\w+|orElseThrow");
  private void ignored(Expression n, SimpleName name, IMethodBinding m, boolean used) {
    if (used || m == null || !r.on("IgnoreResultOfCall")) return; m = m.getMethodDeclaration(); ITypeBinding in = m.getDeclaringClass(); if (in == null || Code.isPrimitive(m.getReturnType(), "void") || Code.is(m.getReturnType(), "java.lang.Void")) return;
    boolean near = in.isAnonymous() && n instanceof MethodInvocation call && call.getExpression() != null && !(Code.bare(call.getExpression()) instanceof ThisExpression);
    if ((near || !(r.on("IgnoreResultOfCall.m_reportAllNonLibraryCalls") && in.isFromSource()) && !purity.isPure(m)) && !isTold(m) && !purity.isPureAbove(m) && !(n instanceof MethodInvocation call && isFull(call)) || isAttempt(n, m) || isEcho(m) || isAskedLater(n, m)) return;
    // Own methods with such names are there to throw something.
    if (in.isFromSource() && CHECKING.matcher(m.getName()).matches()) return; r.add("IgnoreResultOfCall", name, "Nobody uses what '" + in.getErasure().getName() + "." + m.getName() + "()' returns");
  }
  private static final Pattern CHECKING = Pattern.compile("(?:assert|check|require).*");
  /** A buffer written to a file and used again below: it knows itself how much is left in it. */
  private static boolean isAskedLater(ASTNode n, IMethodBinding m) {
    if (!m.getName().equals("write") || !Code.is(m.getDeclaringClass(), "java.nio.channels.FileChannel") || !(n instanceof MethodInvocation call) || call.arguments().isEmpty() || !(call.arguments().get(0) instanceof Expression given) || given instanceof ParenthesizedExpression || !(Code.variable(given) instanceof IVariableBinding v)) return false;
    ASTNode body = Code.body(n); return body != null && Code.uses(body, v).stream().anyMatch(use -> use.getStartPosition() > Code.end(given));
  }
  /** A method that hands back its object or what it was given, or fills it: the call may be meant for that. */
  private boolean isEcho(IMethodBinding m) {
    if (m.getParameterTypes().length > 0 && m.getName().equals("toArray") && Code.isA(m.getDeclaringClass(), "java.util.Collection")) return true;
    List<Expression> all = values.returned(m); return !all.isEmpty() && all.stream().allMatch(e -> Code.bare(e) instanceof ThisExpression || Code.bare(e) instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && v.isParameter());
  }
  private static boolean isTold(IMethodBinding m) {
    int given = m.getParameterTypes().length; if (given == 0 && (m.getName().equals("hashCode") || m.getName().equals("toString")) || given == 1 && m.getName().equals("equals") && Code.is(m.getParameterTypes()[0], "java.lang.Object") || given == 1 && m.getName().equals("remove") && Code.isA(m.getDeclaringClass(), "java.util.concurrent.BlockingQueue")) return true;
    for (IMethodBinding now = m; now != null; now = Code.overridden(now)) { ITypeBinding in = now.getDeclaringClass(); Pattern names = TOLD.get(in.getErasure().getBinaryName()); if (names != null && names.matcher(m.getName()).matches() && !(in.getName().equals("String") && m.getName().equals("getChars")) && (now == m || !m.getName().equals("offer"))) return true; } return false;
  }
  /** Integer.parseInt(s) in a try that catches the exception: the call only tests the text. */
  private static boolean isAttempt(ASTNode n, IMethodBinding m) {
    String in = Code.name(m.getDeclaringClass()); Pattern tried = Code.BOXES.contains(in) ? READ : TRIED.get(in); boolean known = tried != null && tried.matcher(m.getName()).matches(); if (!known && isTold(m)) return false;
    ASTNode at = n; while (at.getParent() != null && !(at.getParent() instanceof BodyDeclaration) && !(at.getParent() instanceof TryStatement t && t.getBody() == at)) at = at.getParent(); if (!(at.getParent() instanceof TryStatement around)) return false;
    for (Object item : around.catchClauses()) for (ITypeBinding by : types((CatchClause) item)) { if (known && CAUGHT.contains(Code.name(by))) return true; for (ITypeBinding one : m.getExceptionTypes()) if (Code.isA(one, Code.name(by))) return true; } return false;
  }
  private static final Set<String> CAUGHT = Set.of("java.lang.NumberFormatException", "java.util.regex.PatternSyntaxException", "java.lang.IllegalArgumentException", "java.lang.RuntimeException", "java.lang.Exception", "java.lang.Throwable");
  private static List<ITypeBinding> types(CatchClause c) { Type t = c.getException().getType(); List<ITypeBinding> all = new ArrayList<>(); for (Object one : t instanceof UnionType u ? u.types() : List.of(t)) if (((Type) one).resolveBinding() != null) all.add(((Type) one).resolveBinding()); return all; }
  /** Whether an optional surely holds something, so that get() can't throw. */
  private boolean isFull(MethodInvocation n) {
    if (!OPENED.matcher(n.getName().getIdentifier()).matches() || n.getExpression() == null || !Code.name(Code.type(n.getExpression())).startsWith("java.util.Optional") || !n.arguments().isEmpty() && !Code.is(Code.type(n.getExpression()), "java.util.Optional")) return false; if (isFilled(n.getExpression())) return true;
    Expression on = Code.bare(n.getExpression()); if (!values.isSteady(on)) return false;
    if (values.known(n, on, fact -> fact.condition() instanceof MethodInvocation test && test.getName().getIdentifier().equals(fact.value() ? "isPresent" : "isEmpty") && ExpressionText.same(test.getExpression(), on) && values.isKept(on, fact.from(), on.getStartPosition()))) return true;
    if (!(on instanceof SimpleName s) || !(s.resolveBinding() instanceof IVariableBinding v) || v.isField()) return false; if (values.lastSet(s, v) instanceof Expression set && isFilled(set)) return true;
    if (!v.isEffectivelyFinal() && !Modifier.isFinal(v.getModifiers())) return false; if (((CompilationUnit) n.getRoot()).findDeclaringNode(v) instanceof VariableDeclaration made && made.getInitializer() != null && isFilled(made.getInitializer())) return true;

    return Code.uses(Code.body(n), v).stream().anyMatch(use -> use.getParent() instanceof MethodInvocation m && m.getStartPosition() < n.getStartPosition() && m.getExpression() == use && OPENED.matcher(m.getName().getIdentifier()).matches() && ExpressionValues.isAlwaysBefore(m, n));
  }
  private boolean isFilled(Expression e) { return Code.bare(e) instanceof MethodInvocation m && m.resolveMethodBinding() != null && Code.name(m.resolveMethodBinding().getDeclaringClass()).startsWith("java.util.Optional") && (m.getName().getIdentifier().equals("of") || m.getName().getIdentifier().equals("ofNullable") && values.isPresent((Expression) m.arguments().get(0))); }

  // ---- constructors
  @Override public boolean visit(ClassInstanceCreation n) {
    ITypeBinding t = Code.type(n); if (t == null) return true; if (t.isAnonymous()) t = t.getSuperclass(); boolean plain = n.getAnonymousClassDeclaration() == null; List<?> given = n.arguments(); int count = given.size(); Expression first = count > 0 ? (Expression) given.get(0) : null; IMethodBinding m = n.resolveConstructorBinding(); String name = Code.name(t);
    if (Code.isA(t, "java.lang.Thread") && isIdle(n, t, given)) r.add("ThreadWithDefaultRunMethod", n.getType(), "The thread ends at once: it has neither a 'run()' of its own nor a 'Runnable'"); varargs(n, plain ? m : above(t, m), given); if (!plain) return true; charset(n, m, given);
    if (name.equals("java.math.BigDecimal") && first != null && Code.isFloating(Code.type(first))) decimal(n, first, count);
    if ((name.equals("java.io.FileInputStream") || name.equals("java.io.FileOutputStream")) && count == 1 && !Code.is(Code.type(first), "java.io.FileDescriptor") && r.level >= 7) opened(n, first, name.endsWith("InputStream") ? "newInputStream" : "newOutputStream");
    if (name.equals("java.lang.Boolean") && count == 1) { Object value = first instanceof BooleanLiteral b ? Boolean.valueOf(b.booleanValue()) : "true".equalsIgnoreCase(String.valueOf(literal(first))) ? Boolean.TRUE : null; texts.put(r.add("BooleanConstructor", n.getType(), "'Boolean' has only two values, and both are there already"), "Simplify", n, value == null ? "Boolean.valueOf(" + r.text(first) + ")" : value.equals(true) ? "Boolean.TRUE" : "Boolean.FALSE"); }
    if (Set.of("java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte").contains(name) && count == 1 && !(r.on("CachedNumberConstructorCall.ignoreStringArguments") && Code.isString(first)) && (r.level >= 9 || !r.on("CachedNumberConstructorCall.reportOnlyWhenDeprecated"))) texts.put(r.add("CachedNumberConstructorCall", n.getType(), "'valueOf()' can take a '" + t.getName() + "' that is there already"), "Replace with '" + r.text(n.getType()) + ".valueOf()'", n, r.text(n.getType()).replaceFirst("^java\\.lang\\.", "") + ".valueOf(" + r.text(first) + ")");
    if (isUtility(t)) r.add("InstantiationOfUtilityClass", n.getType(), "'" + t.getErasure().getName() + "' has only static members, so an object of it is of no use"); return true;
  }
  /** The constructor that the one of an anonymous class calls. */
  private static IMethodBinding above(ITypeBinding t, IMethodBinding m) { if (m != null) for (IMethodBinding own : t.getDeclaredMethods()) if (own.isConstructor() && java.util.Arrays.equals(Arrays.stream(own.getParameterTypes()).map(ITypeBinding::getKey).toArray(), Arrays.stream(m.getParameterTypes()).map(ITypeBinding::getKey).toArray())) return own; return null; }
  private boolean isUtility(ITypeBinding t) {
    t = t.getErasure(); if (!t.isClass() || t.isRecord() || t.isAnonymous() || !t.isFromSource() || t.getInterfaces().length > 0 || !Code.is(t.getSuperclass(), "java.lang.Object") || r.unit.findDeclaringNode(t) instanceof TypeDeclaration d && d.getSuperclassType() != null) return false; boolean open = false;
    for (IVariableBinding v : t.getDeclaredFields()) { if (!Modifier.isStatic(v.getModifiers())) return false; open |= !Modifier.isPrivate(v.getModifiers()); }
    for (IMethodBinding m : t.getDeclaredMethods()) if (!m.isConstructor() && !m.isSyntheticRecordMethod()) { if (!Modifier.isStatic(m.getModifiers())) return false; open |= !Modifier.isPrivate(m.getModifiers()); }
    return open;
  }
  private boolean isIdle(ClassInstanceCreation n, ITypeBinding t, List<?> given) {
    for (Object item : given) if (Code.isA(Code.type((Expression) item), "java.lang.Runnable")) return false; if (n.getAnonymousClassDeclaration() != null) for (Object item : n.getAnonymousClassDeclaration().bodyDeclarations()) if (item instanceof MethodDeclaration d && isRun(d.resolveBinding())) return false;
    for (ITypeBinding at = t.getErasure(); at != null && !Code.is(at, "java.lang.Thread"); at = at.getSuperclass() == null ? null : at.getSuperclass().getErasure()) for (IMethodBinding m : at.getDeclaredMethods()) {
      if (isRun(m)) return false; if (!m.isConstructor()) continue; if (!(r.unit.findDeclaringNode(m) instanceof MethodDeclaration d)) { for (ITypeBinding p : m.getParameterTypes()) if (Code.isA(p, "java.lang.Runnable")) return false; continue; }
      for (Object item : d.getBody().statements()) if (item instanceof SuperConstructorInvocation s) for (Object a : s.arguments()) if (Code.isA(Code.type((Expression) a), "java.lang.Runnable")) return false;
    }
    return true;
  }
  private static boolean isRun(IMethodBinding m) { return m != null && m.getName().equals("run") && m.getParameterTypes().length == 0; }
  private void decimal(ClassInstanceCreation n, Expression first, int count) {
    Expression bare = Code.bare(first); boolean[] literal = { true }; first.accept(new ASTVisitor() { @Override public void preVisit(ASTNode at) { if (!(at instanceof NumberLiteral || at instanceof InfixExpression || at instanceof PrefixExpression || at instanceof ParenthesizedExpression)) literal[0] = false; } });
    if (literal[0] ? !(bare instanceof NumberLiteral) && r.on("UnpredictableBigDecimalConstructorCall.ignoreComplexLiterals") : r.on("UnpredictableBigDecimalConstructorCall.ignoreReferences")) return;
    Report.Problem problem = r.add("UnpredictableBigDecimalConstructorCall", n.getType(), "'" + said(first) + "' is only near to what it says, and the 'BigDecimal' keeps that difference");
    if (bare instanceof NumberLiteral number) { String text = number.getToken().replace("_", "").replaceAll("[dDfF]$", ""); if (!text.matches("0[xX].*")) problem.fix("Replace with 'new BigDecimal(\"" + text + "\")'", bare, "\"" + text + "\""); }
    else if (count == 1) texts.put(problem, "Replace with 'BigDecimal.valueOf(" + r.text(first) + ")'", n, "~java.math.BigDecimal.valueOf(" + r.text(first) + ")");
  }
  /** new FileInputStream(…) where the type of the variable leaves the class open. */
  private void opened(ClassInstanceCreation n, Expression from, String call) {
    if (!r.on("IOStreamConstructor")) return; ASTNode at = Code.outmost(n), up = at.getParent();
    for (; up instanceof ConditionalExpression || up instanceof YieldStatement; up = at.getParent()) { if (up instanceof ConditionalExpression c && (c.getExpression() == at || Code.is(Code.type(c.getThenExpression() == at ? c.getElseExpression() : c.getThenExpression()), Code.name(Code.type(n))))) return; ASTNode whole = up instanceof YieldStatement ? Code.around(up, SwitchExpression.class) : up; if (whole == null) return; at = Code.outmost((Expression) whole); }
    ITypeBinding wanted = up instanceof ReturnStatement || up instanceof LambdaExpression ? ExpressionText.result(up) : up instanceof VariableDeclaration v && !ExpressionText.isVar(v) && v.resolveBinding() != null ? v.resolveBinding().getType() : up instanceof Assignment a ? Code.type(a.getLeftHandSide()) : up instanceof ArrayInitializer a && a.resolveTypeBinding() != null ? a.resolveTypeBinding().getComponentType() : ExpressionText.parameter(up, at);
    if (wanted == null || wanted.isPrimitive() || Code.isA(wanted, Code.name(Code.type(n))) || !isCaught(n)) return; boolean file = Code.is(Code.type(from), "java.io.File");
    texts.put(r.add("IOStreamConstructor", n, "'Files." + call + "()' opens the same file without a finalizer").offered(), "Replace with 'Files." + call + "()'", n, "~java.nio.file.Files." + call + "(" + (file ? texts.before(from) + ".toPath()" : r.level >= 11 ? "~java.nio.file.Path.of(" + r.text(from) + ")" : "~java.nio.file.Paths.get(" + r.text(from) + ")") + ")");
  }
  /** Files throws any IOException, not only the one for a missing file. */
  private static boolean isCaught(ASTNode n) {
    for (ASTNode at = n, up = n.getParent(); up != null; at = up, up = up.getParent()) {
      if (up instanceof TryStatement t && (t.getBody() == at || t.resources().contains(at))) for (Object item : t.catchClauses()) { List<ITypeBinding> by = types((CatchClause) item); if (by.stream().anyMatch(b -> Code.is(b, "java.io.FileNotFoundException"))) return false; if (by.stream().anyMatch(b -> Code.is(b, "java.io.IOException", "java.lang.Exception", "java.lang.Throwable"))) return true; }
      IMethodBinding m = up instanceof MethodDeclaration d ? d.resolveBinding() : up instanceof LambdaExpression l && l.resolveTypeBinding() != null ? l.resolveTypeBinding().getFunctionalInterfaceMethod() : null; if (m != null) return isDeclared(m);
      if (up instanceof BodyDeclaration b) { ITypeBinding in = Modifier.isStatic(b.getModifiers()) || !(b.getParent() instanceof TypeDeclaration t) ? null : t.resolveBinding(); return in != null && Arrays.stream(in.getDeclaredMethods()).filter(IMethodBinding::isConstructor).allMatch(ExpressionCalls::isDeclared); } if (up instanceof LambdaExpression) return false;
    }
    return false;
  }
  private static boolean isDeclared(IMethodBinding m) { return Arrays.stream(m.getExceptionTypes()).anyMatch(t -> Code.is(t, "java.io.IOException", "java.lang.Exception", "java.lang.Throwable")); }

  // ---- names of character sets
  private void charset(Expression n, IMethodBinding m, List<?> given) {
    if (m == null || given.isEmpty() || !r.on("CharsetObjectCanBeUsed")) return; String type = Code.name(m.getDeclaringClass()), name = m.getName(); Expression last = (Expression) given.get(given.size() - 1);
    if (type.equals("java.nio.charset.Charset") && name.equals("forName") && given.size() == 1) { String set = set(last); if (set != null && r.level >= 7) texts.put(named(n, set), "Replace with '" + set.replaceFirst("^~.*\\.(?=\\w+\\.)", "") + "'", n, set); return; }
    ITypeBinding[] to = m.getParameterTypes(); if (NAMED.getOrDefault(type, 99) > r.level || !Code.isString(last) || to.length != given.size()) return; if (m.isConstructor() ? given.size() < 2 : !Set.of("getBytes", "encode", "decode", "newReader", "newWriter", "storeToXML", "toString").contains(name) || name.equals("storeToXML") && given.size() != 3) return;
    String set = set(last); if (set == null) return; Report.Problem problem = named(last, set); String fix = "Replace with '" + set.replaceFirst("^~.*\\.(?=\\w+\\.)", "") + "'"; problem.fix(fix, last, set); if (!name.equals("storeToXML")) uncaught(n, problem, fix);
  }
  private Report.Problem named(Expression place, String set) { return r.add("CharsetObjectCanBeUsed", place, "The name of the character set is looked up at run time; '" + set.replaceFirst("^~.*\\.(?=\\w+\\.)", "") + "' is there already"); }
  private String set(Expression e) {
    e = Code.bare(e); String text = literal(e), known = text == null ? null : CHARSETS.get(text.toUpperCase(java.util.Locale.ROOT)); if (known != null) return "~java.nio.charset.StandardCharsets." + known;
    return e instanceof MethodInvocation m && m.arguments().isEmpty() && m.getExpression() != null && (m.getName().getIdentifier().equals("name") || m.getName().getIdentifier().equals("toString")) && Code.isA(Code.type(m.getExpression()), "java.nio.charset.Charset") ? r.text(m.getExpression()) : null;
  }
  /** Whether something else in a try can throw the exception, also when a resource is closed. */
  private static boolean isThrown(TryStatement t, Expression but, ITypeBinding caught) {
    boolean[] found = { false }; ASTVisitor look = new ASTVisitor() {
      private void thrown(IMethodBinding m) { if (m != null) for (ITypeBinding e : m.getExceptionTypes()) found[0] |= Code.isA(e, Code.name(caught)) || Code.isA(caught, Code.name(e)); }
      private void closed(ITypeBinding type) { for (ITypeBinding at = type; at != null; at = at.getSuperclass()) for (IMethodBinding m : at.getDeclaredMethods()) if (m.getName().equals("close") && m.getParameterTypes().length == 0) { thrown(m); return; } found[0] |= type == null || type.isInterface(); }
      @Override public void preVisit(ASTNode at) { if (at != but) thrown(Code.method(at)); found[0] |= at instanceof ThrowStatement; if (at.getLocationInParent() == TryStatement.RESOURCES2_PROPERTY) closed(at instanceof VariableDeclarationExpression d ? d.getType().resolveBinding() : Code.type((Expression) at)); }
    }; for (Object item : t.resources()) ((ASTNode) item).accept(look); t.getBody().accept(look); return found[0];
  }
  /** Without the name nothing throws the exception any more, and the compiler refuses to catch it. */
  private void uncaught(Expression n, Report.Problem problem, String fix) {
    TryStatement t = null; for (ASTNode at = n, up = n.getParent(); up != null && !(up instanceof BodyDeclaration || up instanceof LambdaExpression); at = up, up = up.getParent()) if (up instanceof TryStatement now && now.getBody() == at) { t = now; break; } if (t == null) return;
    CatchClause own = null; ITypeBinding caught = null; for (Object item : t.catchClauses()) if (own == null) for (ITypeBinding by : types((CatchClause) item)) if (Code.is(by, "java.io.UnsupportedEncodingException", "java.io.IOException")) { own = (CatchClause) item; caught = by; } if (own == null || isThrown(t, n, caught)) return;
    if (own.getException().getType() instanceof UnionType u) { for (int i = 0; i < u.types().size(); i++) { Type one = (Type) u.types().get(i); if (caught.isEqualTo(one.resolveBinding())) problem.fix(fix, i == 0 ? one.getStartPosition() : Code.end((ASTNode) u.types().get(i - 1)), i == 0 ? ((ASTNode) u.types().get(1)).getStartPosition() : Code.end(one), ""); } return; }
    if (t.catchClauses().size() > 1 || t.getFinally() != null || !t.resources().isEmpty()) { ASTNode before = t.catchClauses().indexOf(own) == 0 ? t.getBody() : (ASTNode) t.catchClauses().get(t.catchClauses().indexOf(own) - 1); problem.fix(fix, Code.end(before), Code.end(own), ""); return; }
    List<?> all = t.getBody().statements(); if (all.isEmpty()) return; ASTNode first = (ASTNode) all.get(0), end = (ASTNode) all.get(all.size() - 1); problem.fix(fix, t.getStartPosition(), first.getStartPosition(), "").fix(fix, Code.end(end), Code.end(t), "");
  }
}
