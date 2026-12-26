import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What code does besides its value: effects, exceptions, null. */
final class LayoutPure {
  private LayoutPure() {}
  private static final Set<String> CLASSES = Set.of("java.lang.String", "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Double", "java.lang.Float", "java.lang.Character", "java.lang.Boolean", "java.lang.Math", "java.lang.StrictMath", "java.lang.Class", "java.util.Optional", "java.math.BigInteger", "java.math.BigDecimal", "java.nio.file.Path");
  private static final Set<String> READERS = Set.of("get", "size", "isEmpty", "contains", "containsKey", "containsValue", "indexOf", "lastIndexOf", "getOrDefault", "keySet", "values", "entrySet", "getKey", "getValue", "length", "charAt", "getFirst", "getLast", "peek", "stream", "iterator", "listIterator", "subList", "equals", "hashCode", "toString", "getClass", "getCause", "getMessage", "name", "ordinal", "element");
  private static final Set<String> WRITERS = Set.of("getBytes", "getChars", "ifPresent", "ifPresentOrElse", "orElseThrow", "orElseGet", "map", "flatMap", "filter", "or", "forName", "newInstance");

  /** A method that only answers something. */
  static boolean isPure(IMethodBinding m) {
    if (m == null || m.getDeclaringClass() == null) return false; ITypeBinding in = m.getDeclaringClass(); String type = Code.name(in), name = m.getName(); if (name.equals("getClass") && m.getParameterTypes().length == 0) return true;
    if (in.isEnum() && in.isFromSource() && Modifier.isStatic(m.getModifiers()) && (name.equals("values") || name.equals("valueOf"))) return true; if (CLASSES.contains(type)) return !WRITERS.contains(name) && !name.startsWith("parse");
    return !Modifier.isStatic(m.getModifiers()) && READERS.contains(name) && (type.startsWith("java.util.") && !type.startsWith("java.util.concurrent.atomic") && !type.contains("Queue") || type.equals("java.lang.Object") && !in.isFromSource() || type.equals("java.lang.StringBuilder") || type.equals("java.lang.Enum") || type.equals("java.lang.CharSequence") || type.equals("java.lang.Throwable"));
  }
  /** Whether nobody can replace a method of the source. */
  static boolean isOwn(IMethodBinding b) { int own = b.getModifiers(), in = b.getDeclaringClass().getModifiers(); return b.getDeclaringClass().isFromSource() && (Modifier.isStatic(own) || Modifier.isPrivate(own) || Modifier.isFinal(own) || Modifier.isFinal(in) || b.getDeclaringClass().isRecord()); }
  /** A method that only gives a value which nothing has to be done for. */
  private static boolean isShort(IMethodBinding b, Expression call) {
    if (b == null || !(((CompilationUnit) call.getRoot()).findDeclaringNode(b.getMethodDeclaration()) instanceof MethodDeclaration d) || d.getBody() == null || d.getBody().statements().size() != 1 || !(d.getBody().statements().get(0) instanceof ReturnStatement s) || s.getExpression() == null) return false;
    // What gives a field does so in the classes below too.
    if (!isOwn(b)) return Code.variable(s.getExpression()) != null && Code.variable(s.getExpression()).isField();
    boolean[] found = { false }; s.getExpression().accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof MethodInvocation || n instanceof SuperMethodInvocation || n instanceof ClassInstanceCreation || n instanceof Assignment || n instanceof PostfixExpression || n instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) || n instanceof SwitchExpression; } }); return !found[0];
  }
  /** Methods that nobody misses when the result isn't needed, by their class; all others of these classes do something, may throw or take their time. */
  private static final Map<String, Set<String>> IDLE = new HashMap<>();
  static {
    String streams = "map mapToInt mapToLong mapToDouble mapToObj filter flatMap distinct sorted limit skip peek takeWhile dropWhile parallel sequential range rangeClosed of empty iterate generate concat iterator";
    for (String type : List.of("Stream", "IntStream", "LongStream", "DoubleStream")) know("java.util.stream." + type, streams); know("java.util.stream.BaseStream", "iterator parallel sequential unordered onClose"); know("java.util.stream.Collectors", "toList toSet joining");
    String all = "size isEmpty contains containsAll toArray equals stream parallelStream"; know("java.util.Collection", all); know("java.util.Set", all + " of copyOf"); know("java.util.List", all + " of copyOf get getFirst getLast reversed"); know("java.util.Map", "of ofEntries copyOf entry size isEmpty containsKey containsValue keySet values entrySet equals");
    know("java.util.Iterator", "hasNext"); know("java.util.Deque", all + " peek peekFirst peekLast"); know("java.util.Queue", all + " peek"); know("java.util.Arrays", "asList toString copyOf copyOfRange equals stream"); know("java.util.Objects", "equals toString isNull nonNull"); know("java.util.Optional", "of ofNullable empty isPresent isEmpty orElse stream");
    know("java.util.Comparator", "comparing naturalOrder reverseOrder reversed thenComparing compare"); know("java.util.function.Function", "identity andThen compose"); know("java.util.Locale", "getLanguage getCountry"); know("java.util.concurrent.TimeUnit", "toNanos toMicros toMillis toSeconds toMinutes toHours toDays"); know("java.io.File", "getName getPath"); know("java.nio.charset.Charset", "name");
    know("java.lang.Object", "equals getClass"); know("java.lang.Enum", "name ordinal compareTo equals hashCode"); know("java.lang.Throwable", "getMessage"); know("java.lang.StringBuilder", "toString"); know("java.lang.AbstractStringBuilder", "length charAt"); know("java.lang.CharSequence", "length charAt isEmpty toString"); know("java.lang.System", "lineSeparator"); know("java.lang.Thread", "currentThread");
  }
  private static void know(String type, String names) { IDLE.put(type, Set.of(names.split(" "))); }
  private static final Set<String> BUSY = Set.of("String.intern", "String.join", "String.repeat", "Math.random");
  /** A call or "new" that nobody misses when its result isn't needed. */
  private static boolean isIdle(Expression e) {
    if (e instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() != null) return isBorn(c, 0); return e instanceof MethodInvocation m ? isIdle(m.resolveMethodBinding(), e) : e instanceof ClassInstanceCreation c && isIdle(c.resolveConstructorBinding(), e);
  }
  static boolean isIdle(IMethodBinding b, Expression e) {
    if (b == null) return false; if (!b.isConstructor()) {
      ITypeBinding in = b.getDeclaringClass(); String type = Code.name(in), name = b.getName(); boolean isStatic = Modifier.isStatic(b.getModifiers()); if (in.isEnum() && isStatic && name.equals("values")) return true; Set<String> known = IDLE.get(type); if (known != null) return known.contains(name);
      // A text that is no number, a sum that is too large: such a call may throw something.
      if (CLASSES.contains(type)) return !BUSY.contains(type.substring(10) + "." + name) && !name.endsWith("Exact") && !(isStatic && (name.equals("toString") || name.startsWith("is") || name.equals("valueOf") && !type.equals("java.lang.String") && Code.is(b.getParameterTypes()[0], "java.lang.String"))) && !Set.of("forName", "newInstance").contains(name);
      return isPure(b) || isShort(b, e) || type.startsWith("java.time.") && isStatic && (name.startsWith("of") || name.equals("parse")) || type.equals("java.util.Collections") && name.matches("(empty|unmodifiable|singleton|synchronized).*|max|min|reverseOrder");
    }
    ITypeBinding t = b.getDeclaringClass(); String name = Code.name(t);
    return t.isFromSource() ? isBorn(b, e, 0) : name.startsWith("java.util.") && Code.isA(t, "java.util.Collection") || Code.isA(t, "java.util.Map") || CLASSES.contains(name) || name.startsWith("java.util.concurrent.atomic.") || Set.of("java.lang.Object", "java.lang.StringBuilder", "java.lang.StringBuffer", "java.io.File", "java.util.Date", "java.util.concurrent.locks.ReentrantLock").contains(name);
  }
  /** Whether "new" with a class body only makes an object. */
  private static boolean isBorn(ClassInstanceCreation c, int depth) {
    ITypeBinding above = Code.type(c) == null ? null : Code.type(c).getSuperclass(); if (above == null || !isEmpty(c.getAnonymousClassDeclaration().bodyDeclarations(), true)) return false; if (isTop(above)) return true; IMethodBinding own = c.resolveConstructorBinding();
    for (IMethodBinding b : above.getDeclaredMethods()) if (b.isConstructor() && own != null && Arrays.equals(Arrays.stream(b.getParameterTypes()).map(x -> x.getErasure().getQualifiedName()).toArray(), Arrays.stream(own.getParameterTypes()).map(x -> x.getErasure().getQualifiedName()).toArray())) return above.isFromSource() ? isBorn(b, c, depth + 1) : isIdle(b, c); return false;
  }
  private static boolean isTop(ITypeBinding t) { return t == null || Code.is(t, "java.lang.Object"); }
  /** Whether no code runs for the fields of an object; "simple" lets them have values that need none. */
  private static boolean isEmpty(List<?> members, boolean simple) {
    for (Object x : members) if (x instanceof Initializer i && !Modifier.isStatic(i.getModifiers()) && !i.getBody().statements().isEmpty()) return false; else if (x instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) for (Object v : f.fragments()) { Expression first = ((VariableDeclaration) v).getInitializer(); if (first != null && !(simple && isValue(first))) return false; }
    return true;
  }
  private static boolean isValue(Expression whole) { Expression e = Code.bare(whole); return e instanceof Name || e instanceof NullLiteral || e.resolveConstantExpressionValue() != null || e instanceof InfixExpression i && Common.operands(i).stream().allMatch(LayoutPure::isValue); }
  /** Whether a constructor of the file only gives values to the fields of its own object. */
  private static boolean isBorn(IMethodBinding b, Expression e, int depth) {
    ITypeBinding t = b.getDeclaringClass().getTypeDeclaration(), above = t.getSuperclass(); CompilationUnit unit = (CompilationUnit) e.getRoot(); if (!(unit.findDeclaringNode(t) instanceof TypeDeclaration d)) return b.isDefaultConstructor() && isTop(above) && Arrays.stream(t.getDeclaredFields()).allMatch(f -> Modifier.isStatic(f.getModifiers()));
    ASTNode own = unit.findDeclaringNode(b.getMethodDeclaration()); if (depth > 5 || !isEmpty(d.bodyDeclarations(), own instanceof MethodDeclaration)) return false; if (!(own instanceof MethodDeclaration m)) { if (isTop(above)) return true; for (IMethodBinding x : above.getDeclaredMethods()) if (x.isConstructor() && x.getParameterTypes().length == 0) return above.isFromSource() && isBorn(x, e, depth + 1); return false; }
    if (!isTop(above) || m.getBody() == null) return false; boolean[] idle = { true }; m.getBody().accept(new ASTVisitor() {
      private boolean look(Expression whole) { Expression to = Code.bare(whole); IVariableBinding v = to instanceof SimpleName || to instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression ? Code.variable(to) : null; idle[0] &= v != null && (!v.isField() || !Modifier.isStatic(v.getModifiers()) && v.getDeclaringClass().getTypeDeclaration().isEqualTo(t)); return idle[0]; }
      @Override public boolean visit(Assignment n) { return look(n.getLeftHandSide()); } @Override public boolean visit(PostfixExpression n) { return look(n.getOperand()); } @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || look(n.getOperand()); }
      @Override public boolean visit(MethodInvocation n) { return idle[0] &= isIdle(n.resolveMethodBinding(), n); } @Override public boolean visit(SuperMethodInvocation n) { return idle[0] = false; } @Override public boolean visit(ThrowStatement n) { return idle[0] = false; } @Override public boolean visit(ConstructorInvocation n) { return idle[0] &= n.resolveConstructorBinding() != null && isBorn(n.resolveConstructorBinding(), e, depth + 1); }
      @Override public boolean visit(ClassInstanceCreation n) { IMethodBinding x = n.resolveConstructorBinding(); idle[0] &= x != null && (n.getAnonymousClassDeclaration() != null ? isBorn(n, depth + 1) : x.getDeclaringClass().isFromSource() ? isBorn(x, e, depth + 1) : isIdle(x, n)); return idle[0]; }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    }); return idle[0];
  }
  /** The statements that remain of an expression without its value; false where that can't be written. */
  static boolean effects(LayoutHelp h, Expression whole, String in, List<String> out) {
    Expression e = Code.bare(whole); if (e == null || e instanceof Name || e instanceof LambdaExpression || e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof SuperFieldAccess) return true;
    if (e instanceof MethodReference) return !(e instanceof ExpressionMethodReference f) || effects(h, f.getExpression(), in, out);
    if (e instanceof Assignment || e instanceof PostfixExpression || e instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) || e instanceof SuperMethodInvocation || (e instanceof MethodInvocation || e instanceof ClassInstanceCreation) && !isIdle(e)) { out.add(h.r.text(e) + ";"); return true; }
    if (e instanceof MethodInvocation m) { if (!effects(h, m.getExpression(), in, out)) return false; for (Object x : m.arguments()) if (!effects(h, (Expression) x, in, out)) return false; return true; }
    if (e instanceof ClassInstanceCreation c) { for (Object x : c.arguments()) if (!effects(h, (Expression) x, in, out)) return false; return true; }
    if (e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) { List<String> own = new ArrayList<>(); for (Expression x : Common.operands(i)) if (!effects(h, x, in, own)) return false; if (own.isEmpty()) return true;
      List<Expression> all = Common.operands(i); List<String> first = new ArrayList<>(), then = new ArrayList<>(); if (all.size() != 2 || !effects(h, all.get(1), in + h.step(), then)) return false; if (then.isEmpty()) return effects(h, all.get(0), in, first) && out.addAll(first);
      out.add("if (" + (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND ? h.r.text(Code.bare(all.get(0))) : LayoutCode.not(h.r, all.get(0), 0)) + ") " + h.block(String.join(h.end + in + h.step(), then), in)); return true; }
    if (e instanceof InfixExpression i) { for (Expression x : Common.operands(i)) if (!effects(h, x, in, out)) return false; return true; } if (e instanceof PrefixExpression p) return effects(h, p.getOperand(), in, out); if (e instanceof CastExpression c) return effects(h, c.getExpression(), in, out);
    if (e instanceof FieldAccess f) return effects(h, f.getExpression(), in, out); if (e instanceof ArrayAccess a) return effects(h, a.getArray(), in, out) && effects(h, a.getIndex(), in, out); if (e instanceof InstanceofExpression i) return effects(h, i.getLeftOperand(), in, out);
    if (e instanceof ArrayInitializer a) { for (Object x : a.expressions()) if (!effects(h, (Expression) x, in, out)) return false; return true; } if (e instanceof ArrayCreation a) { for (Object x : a.dimensions()) if (!effects(h, (Expression) x, in, out)) return false; return effects(h, a.getInitializer(), in, out); }
    if (e instanceof ConditionalExpression c) {
      String deeper = in + h.step(); List<String> yes = new ArrayList<>(), no = new ArrayList<>(), test = new ArrayList<>(); if (!effects(h, c.getThenExpression(), deeper, yes) || !effects(h, c.getElseExpression(), deeper, no)) return false; if (yes.isEmpty() && no.isEmpty()) return effects(h, c.getExpression(), in, out);
      out.add("if (" + (yes.isEmpty() ? LayoutCode.not(h.r, c.getExpression(), 0) : h.r.text(Code.bare(c.getExpression()))) + ") " + h.block(String.join(h.end + deeper, yes.isEmpty() ? no : yes), in) + (yes.isEmpty() || no.isEmpty() ? "" : " else " + h.block(String.join(h.end + deeper, no), in))); return true;
    }
    return e instanceof BooleanLiteral || e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof TextBlock || e instanceof CharacterLiteral || e instanceof NullLiteral;
  }
  static boolean isIdleValue(LayoutHelp h, Expression e) { List<String> all = new ArrayList<>(); return effects(h, e, "", all) && all.isEmpty(); }

  /** Whether all methods of the source that code calls are ones nobody can replace. */
  static boolean isSettled(ASTNode code) { boolean[] odd = { false }; code.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { IMethodBinding b = n.resolveMethodBinding(); odd[0] |= b == null || b.getDeclaringClass().isFromSource() && !isOwn(b.getMethodDeclaration()); return !odd[0]; } }); return !odd[0]; }

  /** Whether code throws something that a lambda for the usual interfaces can't. */
  static boolean isThrowing(ASTNode code) {
    boolean[] found = { false }; code.accept(new ASTVisitor() {
      private void look(IMethodBinding m) { if (m == null) found[0] = true; else for (ITypeBinding t : m.getExceptionTypes()) found[0] |= isChecked(t); }
      @Override public boolean visit(MethodInvocation n) { look(n.resolveMethodBinding()); return !found[0]; } @Override public boolean visit(SuperMethodInvocation n) { look(n.resolveMethodBinding()); return !found[0]; } @Override public boolean visit(ClassInstanceCreation n) { look(n.resolveConstructorBinding()); return !found[0]; }
      @Override public boolean visit(ThrowStatement n) { found[0] |= Code.type(n.getExpression()) == null || isChecked(Code.type(n.getExpression())); return !found[0]; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    }); return found[0];
  }
  static boolean isChecked(ITypeBinding t) { return !Code.isA(t, "java.lang.RuntimeException") && !Code.isA(t, "java.lang.Error"); }
  /** Whether code uses a variable of the method around it that changes, so that no lambda can hold the code. */
  static boolean isHeld(ASTNode code) { return isHeld(code, null); }
  static boolean isHeld(ASTNode code, IVariableBinding but) {
    boolean[] held = { false }; code.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (held[0] || !(n.resolveBinding() instanceof IVariableBinding v) || v.isField() || n.isDeclaration() || v.isEqualTo(but)) return !held[0]; ASTNode own = ((CompilationUnit) code.getRoot()).findDeclaringNode(v); if (own != null && own.getStartPosition() >= code.getStartPosition() && Code.end(own) <= Code.end(code)) return true; held[0] = Code.isWritten(n) || !isFixed(v, own); return true; }
    }); return held[0];
  }
  /** A variable that gets its value once. */
  static boolean isFixed(IVariableBinding v, ASTNode declaration) {
    if (Modifier.isFinal(v.getModifiers())) return true; if (declaration == null) return false; ASTNode body = declaration; while (body.getParent() != null && !(body instanceof MethodDeclaration) && !(body instanceof Initializer) && !(body instanceof LambdaExpression) && !(body instanceof FieldDeclaration)) body = body.getParent();
    List<SimpleName> writes = new ArrayList<>(); for (SimpleName n : Code.uses(body, v)) if (!n.isDeclaration() && Code.isWritten(n)) writes.add(n); if (writes.isEmpty()) return true; if (!(declaration instanceof VariableDeclarationFragment f) || f.getInitializer() != null || f.getParent() instanceof VariableDeclarationExpression) return false;
    ASTNode in = declaration.getParent().getParent(); for (SimpleName n : writes) { if (!Code.isSet(n)) return false; for (ASTNode up = n; up != in && up != null; up = up.getParent()) if (Code.isLoop(up)) return false; for (SimpleName m : writes) if (m != n && !isEither(n, m)) return false; } return true;
  }
  /** Whether two places stand in the two branches of the same 'if'. */
  private static boolean isEither(ASTNode a, ASTNode b) { for (ASTNode up = a; up.getParent() != null; up = up.getParent()) if (up.getParent() instanceof IfStatement i && b.getStartPosition() >= i.getStartPosition() && Code.end(b) <= Code.end(i)) return (up == i.getThenStatement()) == (i.getElseStatement() != null && b.getStartPosition() >= i.getElseStatement().getStartPosition()) && up != i.getExpression() && b.getStartPosition() >= i.getThenStatement().getStartPosition(); return false; }

  private static final Set<String> OPEN = Set.of("java.lang.String.valueOf", "java.lang.Class.getPackage", "java.lang.Class.getResource", "java.lang.Class.getResourceAsStream", "java.lang.Class.getSuperclass", "java.lang.Class.getComponentType", "java.lang.Class.getClassLoader", "java.lang.Class.getEnclosingClass", "java.lang.Class.getDeclaringClass", "java.lang.Class.getCanonicalName", "java.lang.Class.cast", "java.lang.Integer.getInteger", "java.lang.Long.getLong", "java.util.Optional.get", "java.util.Optional.orElse", "java.util.Optional.orElseGet", "java.nio.file.Path.getParent", "java.nio.file.Path.getFileName", "java.nio.file.Path.getRoot");
  /** A method of the JDK that never answers null. */
  static boolean isAnswering(IMethodBinding b) {
    ITypeBinding in = b.getDeclaringClass(); if (in == null || in.isFromSource()) return false; String type = Code.name(in), name = b.getName(); return CLASSES.contains(type) && !OPEN.contains(type + "." + name) || name.equals("getClass") || type.startsWith("java.util.stream.") && Set.of("collect", "toList", "findFirst", "findAny", "concat").contains(name) || Set.of("java.lang.StringBuilder", "java.lang.StringBuffer", "java.lang.CharSequence").contains(type) || type.equals("java.util.Objects") && name.startsWith("require") || type.equals("java.net.URI") && name.equals("create") || type.equals("java.nio.charset.Charset") && name.equals("name")
      || type.startsWith("java.util.") && (Set.of("of", "copyOf", "asList", "keySet", "values", "entrySet", "iterator", "stream", "subList", "ofNullable", "empty").contains(name) || type.equals("java.util.Collections")) || type.equals("java.lang.Enum") && !name.equals("valueOf") && !name.equals("toString");
  }
  /** Whether an expression is surely not null; the values in "known" aren't. */
  static boolean isSomething(Expression whole, List<? extends ASTNode> known) { return isSomething(whole, known, 0); }
  private static boolean isSomething(Expression whole, List<? extends ASTNode> known, int depth) {
    Expression e = Code.bare(whole); if (e == null || depth > 4) return false; if (known.contains(e) || known.contains(whole)) return true; ITypeBinding t = Code.type(e); if (t != null && t.isPrimitive()) return true;
    if (e instanceof NullLiteral) return false; if (e instanceof StringLiteral || e instanceof TextBlock || e instanceof TypeLiteral || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof ArrayInitializer || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof ThisExpression || e instanceof InfixExpression) return true;
    if (e instanceof CastExpression c) return isSomething(c.getExpression(), known, depth); if (e instanceof Assignment a) return isSomething(a.getRightHandSide(), known, depth); if (e instanceof ConditionalExpression c) return isSomething(c.getThenExpression(), known, depth) && isSomething(c.getElseExpression(), known, depth);
    if (e instanceof Name || e instanceof FieldAccess) { IVariableBinding v = Code.variable(e); if (v == null) return false; if (v.isEnumConstant()) return true; if (e instanceof SimpleName && known.stream().anyMatch(k -> k instanceof SimpleName s && v.isEqualTo(s.resolveBinding()))) return true; if (!Modifier.isFinal(v.getModifiers())) return false; ASTNode own = ((CompilationUnit) e.getRoot()).findDeclaringNode(v); return own instanceof VariableDeclarationFragment f && f.getInitializer() != null && isSomething(f.getInitializer(), List.of(), depth + 1); }
    if (e instanceof SwitchExpression s) { boolean[] all = { true }; s.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement y) { if (Code.around(y, SwitchExpression.class) == s) all[0] = all[0] && isSomething(y.getExpression(), known, depth); return true; } @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } }); return all[0]; }
    if (!(e instanceof MethodInvocation m) || m.resolveMethodBinding() == null) return false; IMethodBinding b = m.resolveMethodBinding().getMethodDeclaration(); ITypeBinding in = b.getDeclaringClass(); if (b.getName().equals("reduce") && Code.name(in).startsWith("java.util.stream.") && m.arguments().size() == 2) return isSomething((Expression) m.arguments().get(0), known, depth) && m.arguments().get(1) instanceof MethodReference f && f.resolveMethodBinding() != null && isAnswering(f.resolveMethodBinding().getMethodDeclaration()); if (!in.isFromSource()) return isAnswering(b); if (in.isEnum() && (b.getName().equals("valueOf") && b.getParameterTypes().length == 1 || b.getName().equals("values") && b.getParameterTypes().length == 0)) return true;
    MethodDeclaration d = answer(b, e); if (d == null) return false; List<ASTNode> given = new ArrayList<>(); for (int i = 0; i < d.parameters().size() && i < m.arguments().size(); i++) if (!d.isVarargs() && isSomething((Expression) m.arguments().get(i), known, depth + 1)) { SingleVariableDeclaration v = (SingleVariableDeclaration) d.parameters().get(i); if (isFixed(v.resolveBinding(), v)) given.add(v.getName()); }
    return isAnswer(d, given, depth);
  }
  /** Whether what a method reference names never answers null. */
  static boolean isAnswer(IMethodBinding b, ASTNode at) { b = b.getMethodDeclaration(); if (b.getReturnType().isPrimitive() || isAnswering(b)) return true; MethodDeclaration d = answer(b, at); return d != null && isAnswer(d, List.of(), 0); }
  /** The code of a method nobody can replace: it answers what is written there. */
  private static MethodDeclaration answer(IMethodBinding b, ASTNode at) { return isOwn(b) && ((CompilationUnit) at.getRoot()).findDeclaringNode(b) instanceof MethodDeclaration d && d.getBody() != null ? d : null; }
  private static boolean isAnswer(MethodDeclaration d, List<ASTNode> given, int depth) {
    boolean[] all = { true }; d.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement s) { all[0] = all[0] && isSomething(s.getExpression(), given, depth + 1); return false; } @Override public boolean visit(LambdaExpression s) { return false; } @Override public boolean visit(AnonymousClassDeclaration s) { return false; } @Override public boolean visit(TypeDeclarationStatement s) { return false; } }); return all[0];
  }
}
