import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Calls whose arguments don't go with the method. */
final class UseCalls extends ASTVisitor {
  private final Report r;
  UseCalls(Report report) { r = report; }

  @Override public boolean visit(ClassInstanceCreation n) {
    ITypeBinding made = n.resolveTypeBinding(); if (made == null) return true; List<Expression> given = UseCode.arguments(n); boolean plain = n.getAnonymousClassDeclaration() == null; if (!plain && made.getSuperclass() != null) made = made.getSuperclass();
    if (plain && given.size() == 1 && Code.is(made, POOL)) idle(given.get(0));
    if (plain && given.isEmpty()) sorted(n, made);
    if (given.size() == 1 && Code.is(made, "java.lang.StringBuilder", "java.lang.StringBuffer")) buffer(n, given.get(0));
    return true;
  }
  @Override public boolean visit(MethodInvocation n) {
    List<Expression> given = UseCode.arguments(n);
    switch (n.getName().getIdentifier()) {
      case "setCorePoolSize": if (given.size() == 1 && n.getExpression() != null && isPool(n.getExpression())) idle(given.get(0)); break;
      case "equals": compared(n, given); if (Code.calls(n, "java.util.Arrays")) arrays(n, given); break;
      case "mismatch", "fill", "binarySearch": if (Code.calls(n, "java.util.Arrays")) arrays(n, given); break;
      case "getClass": if (given.isEmpty() && n.getExpression() != null && Code.is(Code.type(n.getExpression()), "java.lang.Class") && !Code.type(n.getExpression()).isTypeVariable()) ofClass(n); break;
      case "format": if (Code.calls(n, "java.text.MessageFormat") && Modifier.isStatic(Code.method(n).getModifiers()) && given.size() > 1) message(given); else if (Code.calls(n, "java.lang.String") || isPrinter(n) || Code.calls(n, "java.util.Formatter")) format(given); break;
      case "printf": if (isPrinter(n)) format(given); break;
      case "formatted": if (n.getExpression() != null && Code.calls(n, "java.lang.String")) format(n.getExpression()); break;
      case "toArray": if (given.size() == 1 && n.getExpression() != null) toArray(n, Code.type(n.getExpression()), given.get(0)); break;
      case "arraycopy": if (given.size() == 5 && Code.calls(n, "java.lang.System")) copy(n, given); break;
      case "ofNullable": if (given.size() == 1 && Code.calls(n, "java.util.Optional")) nullable(n, given.get(0)); break;
      default:
    }
    several(given, n.resolveMethodBinding()); return true;
  }
  @Override public boolean visit(SuperMethodInvocation n) {
    String name = n.getName().getIdentifier(); if (name.equals("toArray") && n.arguments().size() == 1 && Common.owner(n) != null) toArray(n, Common.owner(n).getSuperclass(), UseCode.arguments(n).get(0)); if ((name.equals("format") || name.equals("printf")) && isPrinter(n)) format(UseCode.arguments(n)); several(UseCode.arguments(n), n.resolveMethodBinding()); return true;
  }
  @Override public boolean visit(ConstructorInvocation n) { several(UseCode.arguments(n), n.resolveConstructorBinding()); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { several(UseCode.arguments(n), n.resolveConstructorBinding()); return true; }
  /** "text::equals" and "String::equals", where the functional interface says what comes. */
  @Override public boolean visit(ExpressionMethodReference n) {
    if (!n.getName().getIdentifier().equals("equals") || !r.on("StringEqualsCharSequence")) return true; IMethodBinding asked = Code.single(n.resolveTypeBinding()), m = Code.method(n); if (asked == null || m == null) return true;
    ITypeBinding[] given = asked.getParameterTypes(); boolean isType = n.getExpression() instanceof Name t && t.resolveBinding() instanceof ITypeBinding, isDirect = !Modifier.isStatic(m.getModifiers());
    if (!isType && isDirect && given.length == 1 && Code.isString(n.getExpression()) || isType && given.length == 2 && Code.is(bound(given[0]), "java.lang.String") && (isDirect || Code.is(m.getDeclaringClass(), "java.util.Objects"))) { ITypeBinding last = bound(given[given.length - 1]); if (last != null && !last.isCapture() && !last.isWildcardType() && UseCode.isA(last, SEQUENCE)) sequence(n.getName(), last, isDirect && Code.isString(n.getExpression())); }
    return true;
  }

  private static final String POOL = "java.util.concurrent.ScheduledThreadPoolExecutor";
  /** A class below the executor may do something of its own with the number. */
  private boolean isPool(Expression e) { ITypeBinding type = Code.type(e); if (Code.isA(type, POOL)) return Code.is(type, POOL); Expression given = UseCode.valueAt(r, e); return Code.isA(Code.type(given), POOL) ? isPool(given) : UseCode.isSurely(r, e, POOL); }
  private void idle(Expression size) { if (UseCode.isKnown(r, size, 0)) r.add("ScheduledThreadPoolExecutorWithZeroCoreThreads", size, "A 'ScheduledThreadPoolExecutor' without core threads: tasks may never run or keep a processor busy"); }

  /** A sorted collection without a comparator, whose elements know no order. */
  private void sorted(ClassInstanceCreation n, ITypeBinding made) {
    if (!Code.is(made, "java.util.TreeMap", "java.util.TreeSet", "java.util.concurrent.ConcurrentSkipListMap", "java.util.concurrent.ConcurrentSkipListSet") || made.getTypeArguments().length == 0) return;
    ITypeBinding key = made.getTypeArguments()[0]; if (key.isRecovered() || Code.is(key, "java.lang.Object") && !key.isTypeVariable() || UseCode.isA(key, "java.lang.Comparable")) return;
    if (key.isTypeVariable() && r.on("SortedCollectionWithNonComparableKeys.IGNORE_TYPE_PARAMETERS")) return;
    r.add("SortedCollectionWithNonComparableKeys", n, "The elements of type '" + Types.name(key) + "' have no order, and no comparator is given");
  }

  private void buffer(ClassInstanceCreation n, Expression size) {
    if (!Code.isPrimitive(Code.type(size), "char")) return; String type = r.text(n.getType()); Report.Problem p = r.add("NewStringBufferWithCharArgument", n.getType(), "The char is taken as the size of the '" + Types.name(n.getType().resolveBinding()) + "', not as its text");
    if (size instanceof CharacterLiteral c) { String one = c.getEscapedValue(); one = one.substring(1, one.length() - 1); p.fix("Replace char argument with String literal", size, '"' + (one.equals("\"") ? "\\\"" : one.equals("\\'") ? "'" : one) + '"'); }
  }
  private void ofClass(MethodInvocation n) {
    if (!Code.isUsed(n)) return; Report.Problem p = r.add("ClassGetClass", n.getName(), "'getClass()' of a Class is always 'Class.class'");
    UseCode.fix(r, p, "Remove 'getClass()' call", n, r.text(n.getExpression()), n.getExpression()); UseCode.fix(r, p.other(), "Replace with 'Class.class'", n, "Class.class");
  }

  // ---- texts
  private static final String TEXT = "java.lang.String", SEQUENCE = "java.lang.CharSequence";
  private static ITypeBinding bound(ITypeBinding t) { return t.isWildcardType() ? t.getBound() : t.isCapture() && !t.getWildcard().isUpperbound() ? t.getWildcard().getBound() : t; }
  private void compared(MethodInvocation n, List<Expression> given) {
    if (!r.on("StringEqualsCharSequence")) return; boolean isDirect = given.size() == 1; Expression text = isDirect ? n.getExpression() : given.size() == 2 && Code.calls(n, "java.util.Objects") ? given.get(0) : null; if (text == null || !UseCode.isSurely(r, text, TEXT)) return;
    Expression other = given.get(given.size() - 1); ITypeBinding type = declared(other); if (UseCode.isA(type, SEQUENCE) || !UseCode.isA(type, TEXT) && UseCode.isSurely(r, other, SEQUENCE) && !UseCode.isSurely(r, other, TEXT)) sequence(n.getName(), type, isDirect && Code.isString(text));
  }
  /** What the code itself says about a value: of "a ? b : c", whose type may come from its place, a side that is no String. */
  private static ITypeBinding declared(Expression e) {
    e = Code.bare(e); List<Expression> all = e instanceof ConditionalExpression c ? List.of(c.getThenExpression(), c.getElseExpression()) : e instanceof SwitchExpression s ? UseCode.results(s) : List.of(); if (all.isEmpty()) return Code.type(e); ITypeBinding own = null;
    for (Expression one : all) { ITypeBinding now = declared(one); if (now == null || now.isNullType()) continue; if (!UseCode.isA(now, SEQUENCE)) return now; if (own == null || UseCode.isA(own, TEXT)) own = now; } return own;
  }
  private void sequence(SimpleName name, ITypeBinding other, boolean isDirect) {
    if (other == null || UseCode.isA(other, TEXT)) return; boolean isSequence = UseCode.isA(other, SEQUENCE);
    Report.Problem p = r.add("StringEqualsCharSequence", name, "'equals()' is only true for another String, but this is a '" + (isSequence ? Types.name(other) : "CharSequence") + "'"); if (isDirect) p.fix("Replace with 'contentEquals()'", name, "contentEquals");
  }

  /** A method of a class below these may do something of its own. */
  private static boolean isPrinter(ASTNode n) { return Code.method(n) != null && Code.is(Code.method(n).getDeclaringClass(), "java.io.PrintStream", "java.io.PrintWriter", "java.io.Console"); }
  private void format(List<Expression> given) { int at = !given.isEmpty() && Code.is(Code.type(given.get(0)), "java.util.Locale") ? 1 : 0; if (at < given.size()) format(given.get(at)); }
  private void format(Expression pattern) { if (isBuilt(pattern)) r.add("StringConcatenationInFormatCall", pattern, "The format string is put together from parts: a '%' in one of them changes the format"); }
  /** Whether a text is put together, and a part of it comes from outside. */
  private static boolean isBuilt(Expression e) { e = Code.bare(e); if (e instanceof CastExpression c && Code.isString(c)) return isBuilt(c.getExpression()); return Code.isString(e) && UseCode.isPlus(e) && UseCode.operands((InfixExpression) e).stream().anyMatch(one -> isGiven(one, false)); }
  private static boolean isGiven(Expression e, boolean inside) {
    e = Code.bare(e); if (e instanceof MethodInvocation || e instanceof SuperMethodInvocation || e instanceof ArrayAccess) return true; if (e instanceof ConditionalExpression c) return isGiven(c.getThenExpression(), true) || isGiven(c.getElseExpression(), true);
    if (e instanceof SwitchExpression s) return UseCode.results(s).stream().anyMatch(one -> isGiven(one, true));
    if (e instanceof CastExpression c) { Expression of = Code.bare(c.getExpression()); return (Common.isReference(of) || of instanceof MethodInvocation) && Code.type(of) != null && !Code.type(of).isPrimitive() && !Code.type(c).isPrimitive() && isGiven(of, inside); }
    return Common.isReference(e) && (inside || e instanceof FieldAccess f && f.getExpression() instanceof ThisExpression || e.resolveConstantExpressionValue() == null && (Code.variable(e) == null || Code.variable(e).getConstantValue() == null));
  }
  private static boolean isText(Expression e) { return Code.bare(e) instanceof StringLiteral || Code.bare(e) instanceof TextBlock; }

  private void message(List<Expression> given) {
    Expression pattern = given.get(0); if (!(pattern instanceof InfixExpression sum) || !isBuilt(sum)) return; Report.Problem p = r.add("StringConcatenationInMessageFormatCall", sum, "The pattern is put together from parts: a brace or an apostrophe in one of them changes the message");
    // An array holds all values of the message: one more argument would not reach it.
    if (given.size() == 2 && Code.type(given.get(1)) != null && (Code.type(given.get(1)).isNullType() || component(Code.type(given.get(1))) instanceof ITypeBinding one && !one.isPrimitive())) return;
    List<Expression> all = UseCode.operands(sum), moved = new ArrayList<>(); for (int i = 0; i < all.size(); i++) if (!isText(all.get(i)) && all.get(i).resolveConstantExpressionValue() == null) { if (i == 0 || !isText(all.get(i - 1))) return; moved.add(all.get(i)); }
    String name = "Replace concatenation with separate argument"; int number = given.size() - 1; StringBuilder more = new StringBuilder();
    for (Expression one : moved) {
      Expression before = Code.bare(all.get(all.indexOf(one) - 1)); int end = Code.end(before) - (before instanceof TextBlock ? 3 : 1); p.fix(name, end, end, "{" + number++ + "}"); p.fix(name, Code.end(all.get(all.indexOf(one) - 1)), Code.end(one), ""); more.append(", ").append(r.text(one));
    }
    int last = Code.end(given.get(given.size() - 1)); p.fix(name, last, last, more.toString());
  }

  // ---- arrays
  private static ITypeBinding component(ITypeBinding t) { return t != null && t.isArray() ? t.getComponentType() : null; }
  /** Whether a value of one type can never be one of the other. */
  private boolean isForeign(ITypeBinding a, ITypeBinding b) {
    if (a == null || b == null || a.isRecovered() || b.isRecovered() || a.isNullType() || b.isNullType()) return false; if (a.isPrimitive() && b.isPrimitive()) return a != b;
    if (a.isPrimitive()) a = r.unit.getAST().resolveWellKnownType("java.lang." + Code.boxed(a)); if (b.isPrimitive()) b = r.unit.getAST().resolveWellKnownType("java.lang." + Code.boxed(b)); return a != null && b != null && !Code.isA(a, Code.name(b)) && !Code.isA(b, Code.name(a)) && !a.getErasure().isCastCompatible(b.getErasure());
  }
  private void arrays(MethodInvocation n, List<Expression> given) {
    String name = n.getName().getIdentifier(); int size = given.size(); IMethodBinding m = Code.method(n); ITypeBinding[] all = m.getParameterTypes(); if (size == 0 || all.length != size) return;
    if (name.equals("fill") || name.equals("binarySearch")) {
      ITypeBinding element = component(Code.type(given.get(0))); if (size != 2 && size != 4 || element == null || element.isPrimitive() || !Code.is(component(all[0]), "java.lang.Object")) return;
      Expression value = given.get(size - 1); if (isForeign(element, Code.type(value))) r.add("SuspiciousArrayMethodCall", value, "An array of '" + Types.name(element) + "' never holds a '" + Types.name(Code.type(value)) + "'");
    } else if ((size == 2 || size == 6) && Code.is(component(all[0]), "java.lang.Object")) {
      ITypeBinding a = component(Code.type(given.get(0))), b = component(Code.type(given.get(size / 2))); if (isForeign(a, b)) r.add("SuspiciousArrayMethodCall", n.getName(), "The elements are '" + Types.name(a) + "' and '" + Types.name(b) + "': they are never equal");
    }
  }

  private void toArray(Expression n, ITypeBinding from, Expression given) {
    IMethodBinding m = Code.method(n); if (m == null || m.getDeclaringClass() == null) return; boolean list = Code.isA(m.getDeclaringClass(), "java.util.Collection"); if (!list && !Code.is(m.getDeclaringClass(), "java.util.stream.Stream")) return;
    ITypeBinding in = UseCode.above(from, list ? "java.util.Collection" : "java.util.stream.Stream"); if (in == null || in.getTypeArguments().length != 1) return;
    ITypeBinding element = upper(in.getTypeArguments()[0]), found = component(Code.type(n)), left = list ? null : left(Code.receiver(n)); if (left != null) element = left; if (element == null || found == null || element.isRecovered() || found.isRecovered() || found.isTypeVariable() || found.getElementType() != null && found.getElementType().isTypeVariable()) return;
    if (found.isPrimitive() || element.getErasure().isSubTypeCompatible(found.getErasure())) return; given = Code.bare(given); boolean made = component(Code.type(given)) != null;
    String type = Types.name(element.getErasure()), simple = type, more = ""; while (simple.endsWith("[]")) { simple = simple.substring(0, simple.length() - 2); more += made ? "[0]" : "[]"; } String own = simple.substring(simple.lastIndexOf('.') + 1); ITypeBinding base = element.isArray() ? element.getElementType() : element;
    String name = made ? "new " + own + "[0]" + more : own + "[]" + more + "::new"; UseCode.fix(r, r.add("SuspiciousToArrayCall", given, "The elements are '" + type + "', but the array is one of '" + Types.name(found) + "'"), "Replace with '" + name + "'", given, name.replace(own + "[", named(base, n) + "["));
  }
  /** A type as it is written in code, with an import where one is needed. */
  private static String named(ITypeBinding t, ASTNode place) {
    t = t.getErasure(); if (t.isPrimitive() || t.isLocal() || t.getQualifiedName().startsWith("java.lang.") && !t.isMember()) return t.getName(); if (!t.isMember()) return t.getQualifiedName().contains(".") ? "~" + t.getQualifiedName() : t.getName();
    for (ASTNode up = place; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration d && d.resolveBinding() != null && Code.isA(d.resolveBinding(), Code.name(t.getDeclaringClass()))) return t.getName(); return named(t.getDeclaringClass(), place) + "." + t.getName();
  }
  /** What the elements of a collection surely are. */
  private ITypeBinding upper(ITypeBinding t) {
    if (t.isCapture()) t = t.getWildcard(); ITypeBinding object = r.unit.getAST().resolveWellKnownType("java.lang.Object"); if (t.isWildcardType()) return t.isUpperbound() && t.getBound() != null ? upper(t.getBound()) : object;
    if (t.isTypeVariable()) return t.getTypeBounds().length > 1 ? null : t.getTypeBounds().length > 0 ? upper(t.getTypeBounds()[0]) : object; return t;
  }
  /** What "filter(x -> x instanceof String)" or "filter(String.class::isInstance)" leaves in a stream, null when nothing says so. */
  private static ITypeBinding left(Expression from) {
    for (; Code.calls(from, "java.util.stream.Stream", "filter"); from = Code.receiver(from)) {
      Expression test = Code.bare(Code.argument(from, 0)); if (test instanceof ExpressionMethodReference f && f.getName().getIdentifier().equals("isInstance") && Code.bare(f.getExpression()) instanceof TypeLiteral t) return t.getType().resolveBinding();
      Expression body = !(test instanceof LambdaExpression l) ? null : l.getBody() instanceof Expression e ? e : Code.only((Statement) l.getBody()) instanceof ReturnStatement back ? back.getExpression() : null; if (Code.bare(body) instanceof InstanceofExpression i) return i.getRightOperand().resolveBinding();
    } return null;
  }

  /** Blocks with a copy that always fails: what stands behind it never runs. */
  private final java.util.Set<ASTNode> ended = new java.util.HashSet<>();
  private void copy(MethodInvocation n, List<Expression> given) {
    Expression from = given.get(0), to = given.get(2), size = given.get(4); ITypeBinding a = UseCode.type(from), b = UseCode.type(to); if (a == null || b == null || a.isRecovered() || b.isRecovered()) return;
    for (Expression one : List.of(from, to)) if (!(one == from ? a : b).isArray()) r.add("SuspiciousSystemArraycopy", one, "'" + r.text(one) + "' is no array: the copy fails");
    if (a.isArray() && b.isArray()) { ITypeBinding x = a.getComponentType(), y = b.getComponentType(); if (x.isPrimitive() || y.isPrimitive() && !Code.isBox(x) ? !x.isEqualTo(y) : !x.isAssignmentCompatible(y)) r.add("SuspiciousSystemArraycopy", to, "'" + Types.name(a) + "' does not fit into '" + Types.name(b) + "'"); }
    for (ASTNode up = n; up != null; up = up.getParent()) if (ended.contains(up)) return; long[] start = number(given.get(1)), place = number(given.get(3)), many = number(size);
    boolean fails = start[1] < 0 || place[1] < 0 || many[1] < 0, isShort = many[0] > UseCode.length(r, from)[1] - Math.max(0, start[0]), isFull = many[0] > UseCode.length(r, to)[1] - Math.max(0, place[0]); if ((fails || isShort || isFull) && n.getParent() instanceof ExpressionStatement s) ended.add(s.getParent()); if (fails) return;
    if (isShort || isFull) { r.add("SuspiciousSystemArraycopy", size, isFull ? "The other array has no room for that many elements" : "The array doesn't have that many elements"); return; }
    if (many[0] > 0 && !(from instanceof ParenthesizedExpression) && !(to instanceof ParenthesizedExpression) && Code.same(from, to) && start[1] - place[0] < many[0] && place[1] - start[0] < many[0]) r.add("SuspiciousSystemArraycopy", n.getName(), "An array is copied into itself, and the two ranges share elements");
  }

  /** The original knows nothing about a number in parentheses here. */
  private long[] number(Expression e) { return e instanceof ParenthesizedExpression ? new long[] { Integer.MIN_VALUE, Integer.MAX_VALUE } : UseCode.range(r, e); }

  /** "cond ? one : array" for "Object..." gives one element with the array in it, or all of them. */
  private void several(List<Expression> given, IMethodBinding m) {
    if (given.isEmpty() || m == null || !m.isVarargs() || given.size() != m.getParameterTypes().length || !(Code.bare(given.get(given.size() - 1)) instanceof ConditionalExpression c)) return;
    ITypeBinding a = side(c.getThenExpression()), b = side(c.getElseExpression()); if (a == null || b == null || a.isNullType() || b.isNullType() || a.isArray() == b.isArray()) return; ITypeBinding whole = m.getMethodDeclaration().getParameterTypes()[given.size() - 1], element = m.getParameterTypes()[given.size() - 1].getComponentType();
    if (whole.getComponentType() == null || whole.getComponentType().isArray() || whole.getComponentType().isPrimitive()) return; Expression one = a.isArray() ? c.getElseExpression() : c.getThenExpression(); ITypeBinding array = a.isArray() ? a : b;
    // "String..." takes no array as an element: that doesn't compile.
    if (element != null && !array.isAssignmentCompatible(element.getErasure())) return;
    Report.Problem p = r.add("SuspiciousTernaryOperatorInVarargsCall", one, "One side of the condition is an array, the other a single value"); if (array.getComponentType().isPrimitive() || element == null || element.isCapture() || element.isTypeVariable()) return;
    String text = "[]{" + r.text(one) + "}"; p.fix("Replace with 'new " + element.getErasure().getName() + text + "'", one, "new " + named(element, one) + text);
  }

  /** Another condition inside has the type of both its sides, or none that is an array. */
  private ITypeBinding side(Expression e) { if (!(Code.bare(e) instanceof ConditionalExpression c)) return Code.type(e); ITypeBinding a = side(c.getThenExpression()), b = side(c.getElseExpression()); return a != null && a.isEqualTo(b) ? a : r.unit.getAST().resolveWellKnownType("java.lang.Object"); }

  private void nullable(MethodInvocation n, Expression given) {
    Boolean none = UseCode.isNull(r, given); if (none == null) return; Expression inner = Code.bare(given);
    Report.Problem p = r.add("OptionalOfNullableMisuse", inner, none ? "The argument is always null: 'Optional.empty()' says that" : "The argument is never null: 'Optional.of()' says that"); String name = none ? "Replace with '.empty()'" : "Replace with '.of()'";
    if (none && given != inner) return; p.fix(name, n.getName(), none ? "empty" : "of"); if (none) p.fix(name, given, "");
  }
}
