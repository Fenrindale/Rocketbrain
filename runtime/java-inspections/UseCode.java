import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What the inspections of this group ask about a file: where a variable comes from and what is known about a value at a place. */
final class UseCode extends Common {
  private UseCode() {}
  static boolean isPlus(Expression e) { return e instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.PLUS; }
  /** The same type among those above a type, with the type arguments it has there. */
  static ITypeBinding above(ITypeBinding t, String name) {
    if (t == null) return null; if (Code.is(t, name)) return t; if (t.isTypeVariable() || t.isCapture() || t.isWildcardType()) { for (ITypeBinding b : t.getTypeBounds()) { ITypeBinding found = above(b, name); if (found != null) return found; } if (t.isWildcardType() && t.isUpperbound()) return above(t.getBound(), name); }
    ITypeBinding found = above(t.getSuperclass(), name); if (found != null) return found; for (ITypeBinding i : t.getInterfaces()) { found = above(i, name); if (found != null) return found; } return null;
  }

  /** The same question as Code.isA, also for a type variable with several bounds. */
  static boolean isA(ITypeBinding t, String name) { return Code.isA(t, name) || above(t, name) != null; }
  /** Whether a value is surely of a class, also where its declared type says less: behind a cast, on both sides of a condition, as the one value of a variable or behind an "instanceof". */
  static boolean isSurely(Report r, Expression e, String name) { return Boolean.TRUE.equals(isSurely(r, e, name, 0)); }
  private static Boolean isSurely(Report r, Expression e, String name, int deep) {
    e = Code.bare(e); if (e == null || deep > 6) return false; if (e instanceof NullLiteral) return null;
    if (e instanceof ConditionalExpression c) return joined(List.of(c.getThenExpression(), c.getElseExpression()), one -> isSurely(r, one, name, deep + 1)); if (e instanceof SwitchExpression s) return joined(results(s), one -> isSurely(r, one, name, deep + 1));
    if (isA(Code.type(e), name)) return true; if (e instanceof CastExpression c) return isSurely(r, c.getExpression(), name, deep + 1); if (e instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN) return isSurely(r, a.getRightHandSide(), name, deep + 1);
    IVariableBinding v = Code.variable(e); if (!(e instanceof SimpleName) || !isLocal(v)) return false; Expression given = valueAt(r, e); if (given != null && Boolean.TRUE.equals(isSurely(r, given, name, deep + 1))) return true; boolean[] told = { false };
    back(e, v, (test, yes) -> told[0] |= yes && asked(test) != null && v.isEqualTo(Code.variable(asked(test))) && isA(askedType(test), name)); return told[0];
  }
  /** What stands before "instanceof", null for another expression. */
  static Expression asked(Expression test) { return test instanceof InstanceofExpression i ? i.getLeftOperand() : test instanceof PatternInstanceofExpression p ? p.getLeftOperand() : null; }
  private static ITypeBinding askedType(Expression test) {
    if (test instanceof InstanceofExpression i) return i.getRightOperand().resolveBinding(); Pattern own = ((PatternInstanceofExpression) test).getPattern(); if (own instanceof RecordPattern p) return p.getPatternType() == null ? null : p.getPatternType().resolveBinding(); return own instanceof TypePattern p ? Code.declaredType(p.getPatternVariable2()) : null;
  }
  /** What all values that can come say together; a null says nothing. */
  private static Boolean joined(List<Expression> all, java.util.function.Function<Expression, Boolean> says) { Boolean own = null; for (Expression one : all) { Boolean now = says.apply(one); if (now != null) own = own == null ? now : own && now; } return own; }

  /** Whether an expression is a statement of its own, so that nobody asks for its value. */
  static boolean isAlone(Expression e) {
    ASTNode up = e.getParent(); return up instanceof ExpressionStatement || up instanceof ForStatement f && f.getExpression() != e || up instanceof YieldStatement && up.getParent() instanceof SwitchStatement || up instanceof LambdaExpression l && l.resolveMethodBinding() instanceof IMethodBinding m && Code.isPrimitive(m.getReturnType(), "void");
  }
  /** The constructor that is called: for an anonymous class the one of the class above it. */
  static IMethodBinding constructor(ClassInstanceCreation n) {
    IMethodBinding made = n.resolveConstructorBinding(); if (made == null || n.getAnonymousClassDeclaration() == null) return made; ITypeBinding above = made.getDeclaringClass().getSuperclass(); if (above == null) return made;
    for (IMethodBinding one : above.getDeclaredMethods()) { boolean fits = one.isConstructor() && one.getParameterTypes().length == made.getParameterTypes().length; for (int i = 0; fits && i < one.getParameterTypes().length; i++) fits = one.getParameterTypes()[i].getErasure().isEqualTo(made.getParameterTypes()[i].getErasure()); if (fits) return one; } return made;
  }

  // ---- variables
  private static boolean isSettled(IVariableBinding v) { return Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal(); }
  private static boolean isWrittenBefore(ASTNode in, IVariableBinding v, int place) { for (SimpleName use : Code.uses(in, v)) if (use.getStartPosition() < place && Code.isWritten(use)) return true; return false; }

  /** What somebody wants to hear about the way to a place: conditions that hold there, and code that ran before it. */
  interface Way { void holds(Expression test, boolean yes); default void ran(ASTNode code) {} default void there(Expression value, boolean is) {} default void changed(Statement s) {} }
  private static void tell(Way way, Expression test, boolean yes) {
    test = Code.bare(test); if (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { tell(way, p.getOperand(), !yes); return; }
    if (test instanceof InfixExpression x && x.getOperator() == (yes ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) for (Expression one : operands(x)) tell(way, one, yes); else if (test != null) way.holds(test, yes);
  }
  /** Whether code can give a variable another value. For a field every call can do that. */
  private static boolean isChangedIn(ASTNode in, IVariableBinding v) { return isWrittenIn(in, v) || v.isField() && callsBefore(in, Integer.MAX_VALUE); }
  private static boolean callsBefore(ASTNode in, int place) {
    boolean[] found = { false }; in.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return !found[0] && n.getStartPosition() < place; }
      @Override public boolean visit(MethodInvocation n) { IMethodBinding m = Code.method(n); found[0] |= Code.end(n) <= place && (m == null || m.getDeclaringClass() == null || m.getDeclaringClass().getPackage() == null || !m.getDeclaringClass().getPackage().getName().equals("java.lang")); return true; }
      @Override public boolean visit(SuperMethodInvocation n) { found[0] = true; return false; } @Override public boolean visit(ClassInstanceCreation n) { found[0] |= Code.type(n) == null || Code.type(n).isFromSource(); return true; }
    });
    return found[0];
  }
  /** Whether an expression reads this variable. Of the fields only those of the object itself. */
  private static boolean reads(Expression e, IVariableBinding v) { e = Code.bare(e); return e != null && v.isEqualTo(Code.variable(e)) && (!v.isField() || isOwnField(e)); }
  private static boolean isOwnField(Expression e) { return e instanceof SimpleName || e instanceof FieldAccess f && f.getExpression() instanceof ThisExpression; }
  /** Goes from a place backwards as long as a variable still has the value of that place. */
  static void back(Expression place, IVariableBinding v, Way way) { back(place, v, way, isSettled(v)); }
  private static void back(Expression place, IVariableBinding v, Way way, boolean settled) {
    ASTNode from = place;
    for (ASTNode up = place.getParent(); up != null; from = up, up = up.getParent()) {
      if (up instanceof BodyDeclaration && !(up.getParent() instanceof AnonymousClassDeclaration) || (up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration) && !settled) return;
      if (!settled && (isWrittenBefore(from, v, place.getStartPosition()) || v.isField() && callsBefore(from, place.getStartPosition()))) return; Expression test = up instanceof IfStatement i ? i.getExpression() : up instanceof ConditionalExpression c ? c.getExpression() : null; if (test != null && test != from && !settled && isChangedIn(test, v)) return;
      if (up instanceof IfStatement i && from != i.getExpression()) { tell(way, i.getExpression(), from == i.getThenStatement()); way.ran(i.getExpression()); }
      if (up instanceof ConditionalExpression c && from != c.getExpression()) { tell(way, c.getExpression(), from == c.getThenExpression()); way.ran(c.getExpression()); }
      if (up instanceof WhileStatement w && from == w.getBody()) { tell(way, w.getExpression(), true); way.ran(w.getExpression()); }
      if (up instanceof ForStatement f && (from == f.getBody() || f.updaters().contains(from)) && f.getExpression() != null) { tell(way, f.getExpression(), true); way.ran(f.getExpression()); }
      if (up instanceof EnhancedForStatement f && from == f.getBody()) { way.there(f.getExpression(), true); way.ran(f.getExpression()); }
      if (up instanceof SynchronizedStatement y && from == y.getBody()) way.there(y.getExpression(), true);
      Expression chosen = up instanceof SwitchStatement s ? s.getExpression() : up instanceof SwitchExpression s ? s.getExpression() : null; if (chosen != null && chosen != from) {
        List<?> all = up instanceof SwitchStatement s ? s.statements() : ((SwitchExpression) up).statements(); if (!settled && isChangedIn(up, v) && !(all.get(0) instanceof SwitchCase c && c.isSwitchLabeledRule())) return; Boolean none = isNullCase(all, from); if (none != null) way.there(chosen, !none);
      }
      if (up instanceof InfixExpression x && (x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) && !(v.isField() && callsBefore(x, place.getStartPosition()))) for (Expression before : operands(x)) { if (before == from) break; tell(way, before, x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND); way.ran(before); }
      if (Code.isLoop(up) && !settled && isChangedIn(up, v)) return;
      if (from instanceof Statement at) { List<Statement> all = Code.siblings(at); for (int i = all.indexOf(at) - 1; i >= 0; i--) {
        Statement before = all.get(i); if (before instanceof SwitchCase) break; if (!settled && isChangedIn(before, v)) { way.changed(before); return; } way.ran(before);
        if (before instanceof AssertStatement a) tell(way, a.getExpression(), true); if (before instanceof IfStatement i2) { if (Code.leaves(i2.getThenStatement())) tell(way, i2.getExpression(), false); else if (i2.getElseStatement() != null && Code.leaves(i2.getElseStatement())) tell(way, i2.getExpression(), true); }
      } }
    }
  }

  private static boolean hasNull(SwitchCase c) { return c.expressions().stream().anyMatch(e -> e instanceof NullLiteral); }
  /** Whether a statement of a switch only runs for null, null where it runs for more than that. */
  private static Boolean isNullCase(List<?> all, ASTNode at) {
    Boolean is = false; Object last = null;
    for (Object one : all) {
      if (one == at) return is;
      if (one instanceof SwitchCase c) { Boolean now = !hasNull(c) ? Boolean.FALSE : c.expressions().size() == 1 ? true : null; is = last == null || c.isSwitchLabeledRule() || last instanceof Statement s && !(s instanceof SwitchCase) && Code.leaves(s) ? now : same(is, now); } last = one;
    }
    return null;
  }

  /** The type of "a ? b : c" and of a switch comes from their sides here: the compiler gives it the type that the place wants. */
  static ITypeBinding type(Expression e) {
    e = Code.bare(e); List<Expression> all = e instanceof ConditionalExpression c ? List.of(c.getThenExpression(), c.getElseExpression()) : e instanceof SwitchExpression s ? results(s) : List.of(); ITypeBinding own = null;
    for (Expression one : all) { ITypeBinding now = type(one); if (now == null) return null; if (now.isNullType()) continue; if (own != null && !own.isEqualTo(now)) return Code.type(e); own = now; } return own == null ? Code.type(e) : own;
  }

  // ---- numbers
  private static final long[] INT = { Integer.MIN_VALUE, Integer.MAX_VALUE }, COUNT = { 0, Integer.MAX_VALUE };
  private static long[] all(ITypeBinding t) { return t == null ? INT : switch (t.getName()) { case "long", "Long" -> new long[] { Long.MIN_VALUE, Long.MAX_VALUE }; case "short", "Short" -> new long[] { Short.MIN_VALUE, Short.MAX_VALUE }; case "byte", "Byte" -> new long[] { Byte.MIN_VALUE, Byte.MAX_VALUE }; case "char", "Character" -> new long[] { 0, Character.MAX_VALUE }; default -> INT; }; }
  /** The smallest and the largest whole number an expression can be, as far as the code around it tells. */
  static long[] range(Report r, Expression e) { return range(r, e, 0); }
  private static long[] range(Report r, Expression e, int deep) {
    e = Code.bare(e); ITypeBinding type = Code.type(e); long[] all = all(type); if (e == null || deep > 6) return all; Long known = Code.whole(e); if (known == null && Code.variable(e) instanceof IVariableBinding c && c.getConstantValue() instanceof Number n && Code.isWhole(type)) known = n.longValue(); if (known != null) return new long[] { known, known };
    if (e instanceof SwitchExpression s) { long[] own = null; for (Expression one : results(s)) { long[] a = range(r, one, deep + 1); own = own == null ? a : new long[] { Math.min(own[0], a[0]), Math.max(own[1], a[1]) }; } return own == null ? all : own; }
    if (e instanceof ConditionalExpression c) { long[] a = range(r, c.getThenExpression(), deep + 1), b = range(r, c.getElseExpression(), deep + 1); return new long[] { Math.min(a[0], b[0]), Math.max(a[1], b[1]) }; }
    if (e instanceof CastExpression c) { if (!Code.isWhole(Code.type(c.getExpression()))) return all; long[] a = range(r, c.getExpression(), deep + 1); return a[0] >= all[0] && a[1] <= all[1] ? a : all; }
    if (e instanceof InfixExpression x && (x.getOperator() == InfixExpression.Operator.PLUS || x.getOperator() == InfixExpression.Operator.MINUS) && Code.isWhole(type)) {
      long[] sum = null; for (Expression one : operands(x)) { long[] a = range(r, one, deep + 1); if (Math.max(Math.abs(a[0]), Math.abs(a[1])) > 1L << 40) return all; sum = sum == null ? a.clone() : x.getOperator() == InfixExpression.Operator.PLUS ? new long[] { sum[0] + a[0], sum[1] + a[1] } : new long[] { sum[0] - a[1], sum[1] - a[0] }; }
      return sum[0] >= all[0] && sum[1] <= all[1] ? sum : all;
    }
    if (e instanceof InfixExpression x && !x.hasExtendedOperands() && Code.isWhole(type)) {
      InfixExpression.Operator sign = x.getOperator(); long[] a = range(r, x.getLeftOperand(), deep + 1), b = range(r, x.getRightOperand(), deep + 1); boolean isNone = a[0] == 0 && a[1] == 0 || b[0] == 0 && b[1] == 0; if (isNone && (sign == InfixExpression.Operator.TIMES || sign == InfixExpression.Operator.AND)) return new long[] { 0, 0 };
      if (sign == InfixExpression.Operator.REMAINDER && b[0] == b[1] && b[0] != 0 && Math.abs(b[0]) <= 1 << 30) { long most = Math.abs(b[0]) - 1; return new long[] { a[0] >= 0 ? 0 : -most, a[1] <= 0 ? 0 : most }; }
    }
    if (Code.calls(e, "java.lang.Math", "min", "max") && UseCode.arguments(e).size() == 2) { long[] a = range(r, Code.argument(e, 0), deep + 1), b = range(r, Code.argument(e, 1), deep + 1); boolean most = ((MethodInvocation) e).getName().getIdentifier().equals("max"); return most ? new long[] { Math.max(a[0], b[0]), Math.max(a[1], b[1]) } : new long[] { Math.min(a[0], b[0]), Math.min(a[1], b[1]) }; }
    if (Code.calls(e, "java.lang.String", "length") || Code.calls(e, "java.util.Collection", "size")) return COUNT;
    if (e instanceof QualifiedName q && q.getName().getIdentifier().equals("length") && q.getQualifier().resolveTypeBinding() != null && q.getQualifier().resolveTypeBinding().isArray()) return length(r, q.getQualifier(), deep + 1);
    IVariableBinding v = e instanceof SimpleName ? Code.variable(e) : null; if (!isLocal(v)) return all; long[] own = all; Expression given = valueAt(r, e); if (given != null) own = range(r, given, deep + 1); else if (counter(r, e, v) instanceof long[] from) own = from;
    return cut(r, e, v, one -> v.isEqualTo(Code.variable(one)), own, deep);
  }
  /** What a loop counts up with "i++" is never below its first value. */
  private static long[] counter(Report r, Expression e, IVariableBinding v) {
    for (ASTNode up = e; up != null; up = up.getParent()) if (up instanceof ForStatement f && f.initializers().size() == 1 && f.initializers().get(0) instanceof VariableDeclarationExpression d && d.fragments().size() == 1 && d.fragments().get(0) instanceof VariableDeclarationFragment one && v.isEqualTo(one.resolveBinding())) {
      if (one.getInitializer() == null || f.updaters().size() != 1 || step(Code.bare((Expression) f.updaters().get(0)), v) != 1 || isWrittenIn(f.getBody(), v)) return null; return new long[] { range(r, one.getInitializer(), 4)[0], all(v.getType())[1] };
    }
    return null;
  }
  /** By how much "i++", "i += 1" or "i = i + 1" changes a variable, 0 for anything else. */
  static int step(Expression e, IVariableBinding v) {
    e = Code.bare(e); Expression changed = e instanceof PostfixExpression p ? p.getOperand() : e instanceof PrefixExpression p ? p.getOperand() : e instanceof Assignment a ? a.getLeftHandSide() : null; if (changed == null || !v.isEqualTo(Code.variable(changed))) return 0;
    if (e instanceof PostfixExpression p) return p.getOperator() == PostfixExpression.Operator.INCREMENT ? 1 : -1; if (e instanceof PrefixExpression p) return p.getOperator() == PrefixExpression.Operator.INCREMENT ? 1 : p.getOperator() == PrefixExpression.Operator.DECREMENT ? -1 : 0;
    Assignment a = (Assignment) e; Expression by = Code.bare(a.getRightHandSide()); Long n = null; boolean down = a.getOperator() == Assignment.Operator.MINUS_ASSIGN; if (down || a.getOperator() == Assignment.Operator.PLUS_ASSIGN) n = Code.whole(by);
    else if (a.getOperator() == Assignment.Operator.ASSIGN && by instanceof InfixExpression x && !x.hasExtendedOperands()) { down = x.getOperator() == InfixExpression.Operator.MINUS; if (down || x.getOperator() == InfixExpression.Operator.PLUS) { if (v.isEqualTo(Code.variable(x.getLeftOperand()))) n = Code.whole(x.getRightOperand()); else if (!down && v.isEqualTo(Code.variable(x.getRightOperand()))) n = Code.whole(x.getLeftOperand()); } }
    return n == null || Math.abs(n) > 1000 ? 0 : (int) (down ? -n : n);
  }
  /** What is left of a range behind the conditions on the way to a place. */
  private static long[] cut(Report r, Expression place, IVariableBinding v, java.util.function.Predicate<Expression> isIt, long[] own, int deep) { long[] found = own.clone(); back(place, v, (test, yes) -> cut(r, test, yes, isIt, found, deep)); return found[0] > found[1] ? own : found; }
  private static void cut(Report r, Expression test, boolean yes, java.util.function.Predicate<Expression> isIt, long[] own, int deep) {
    if (!(test instanceof InfixExpression x) || x.hasExtendedOperands()) return; String sign = x.getOperator().toString(); boolean left = isIt.test(x.getLeftOperand()), right = isIt.test(x.getRightOperand()); if (left == right || !"== != < <= > >=".contains(sign)) return;
    long[] b = range(r, left ? x.getRightOperand() : x.getLeftOperand(), deep + 1); if (!left) sign = switch (sign) { case "<" -> ">"; case "<=" -> ">="; case ">" -> "<"; case ">=" -> "<="; default -> sign; }; if (!yes) sign = switch (sign) { case "<" -> ">="; case "<=" -> ">"; case ">" -> "<="; case ">=" -> "<"; case "==" -> "!="; default -> "=="; };
    if (sign.equals("==") || sign.startsWith("<")) own[1] = Math.min(own[1], b[1] - (sign.equals("<") ? 1 : 0)); if (sign.equals("==") || sign.startsWith(">")) own[0] = Math.max(own[0], b[0] + (sign.equals(">") ? 1 : 0));
    if (sign.equals("!=") && b[0] == b[1]) { if (own[0] == b[0]) own[0]++; if (own[1] == b[0]) own[1]--; }
  }
  /** How many elements an array can have. */
  static long[] length(Report r, Expression array) { return length(r, array, 0); }
  private static long[] length(Report r, Expression array, int deep) {
    array = Code.bare(array); if (deep > 6) return COUNT; if (array instanceof ArrayInitializer i) return new long[] { i.expressions().size(), i.expressions().size() };
    if (array instanceof ArrayCreation a) { if (a.getInitializer() != null) return length(r, a.getInitializer(), deep); long[] size = range(r, (Expression) a.dimensions().get(0), deep + 1); return new long[] { Math.max(0, size[0]), Math.max(0, size[1]) }; }
    if (array instanceof ConditionalExpression c) { long[] a = length(r, c.getThenExpression(), deep + 1), b = length(r, c.getElseExpression(), deep + 1); return new long[] { Math.min(a[0], b[0]), Math.max(a[1], b[1]) }; }
    if (Code.calls(array, "java.util.Arrays", "copyOf")) { long[] size = range(r, Code.argument(array, 1), deep + 1); return new long[] { Math.max(0, size[0]), Math.max(0, size[1]) }; }
    IVariableBinding v = array instanceof SimpleName ? Code.variable(array) : null; if (!isLocal(v)) return COUNT; Expression given = valueAt(r, array); if (given != null && length(r, given, deep + 1) instanceof long[] made && (made[0] > 0 || made[1] < COUNT[1])) return made;
    return cut(r, array, v, one -> Code.bare(one) instanceof QualifiedName q && q.getName().getIdentifier().equals("length") && v.isEqualTo(Code.variable(q.getQualifier())), COUNT, deep);
  }
  /** Whether a local variable can still have its first value at a place: nothing before it surely gives it another one. */
  static boolean isStillFirst(ASTNode place, IVariableBinding v) {
    for (ASTNode at = place; at != null && !(at instanceof BodyDeclaration); at = at.getParent()) if (at instanceof Statement s) for (Statement one : Code.siblings(s)) { if (one == s) break; if (surelyWrites(one, v)) return false; } return true;
  }
  private static boolean surelyWrites(Statement s, IVariableBinding v) {
    if (s instanceof Block b) return Code.list(b).stream().anyMatch(one -> surelyWrites(one, v)); if (s instanceof LabeledStatement l) return surelyWrites(l.getBody(), v); if (s instanceof SynchronizedStatement y) return surelyWrites(y.getBody(), v); if (s instanceof DoStatement d) return surelyWrites(d.getBody(), v);
    if (s instanceof IfStatement i) return i.getElseStatement() != null && (Code.leaves(i.getThenStatement()) || surelyWrites(i.getThenStatement(), v)) && (Code.leaves(i.getElseStatement()) || surelyWrites(i.getElseStatement(), v)); if (!(s instanceof ExpressionStatement x)) return false;
    Expression e = x.getExpression(), to = e instanceof Assignment a ? a.getLeftHandSide() : e instanceof PostfixExpression p ? p.getOperand() : e instanceof PrefixExpression p ? p.getOperand() : null; return to != null && v.isEqualTo(Code.variable(to));
  }
  /** Whether an expression surely has this whole value. */
  static boolean isKnown(Report r, Expression e, long value) { ITypeBinding type = Code.type(Code.bare(e)); if (Code.is(type, "java.lang.Integer")) return Code.isWholeValue(e, value); long[] own = range(r, e); return Code.isPrimitive(type, "int") && own[0] == value && own[1] == value; }

  // ---- null
  /** Methods of the library that always give something, by the simple name of their class. */
  private static final java.util.Set<String> GIVES = java.util.Set.of(("Integer.toString Integer.toHexString Integer.toBinaryString Integer.toOctalString Integer.decode Long.toString Long.toHexString Double.toString Float.toString Boolean.toString Character.toString List.of List.copyOf Set.of Set.copyOf Map.of Map.copyOf Map.entry Map.ofEntries "
    + "Arrays.asList Arrays.copyOf Arrays.copyOfRange Arrays.toString Arrays.deepToString Arrays.stream Objects.requireNonNull Objects.requireNonNullElse Objects.requireNonNullElseGet Optional.of Optional.empty Optional.ofNullable Optional.get Optional.orElseThrow Optional.map Optional.filter Optional.flatMap OptionalInt.of OptionalLong.of OptionalDouble.of "
    + "Class.getName Class.getSimpleName Class.getPackageName Class.forName Class.getMethods Class.getInterfaces Class.getFields StringJoiner.add Thread.currentThread Thread.getStackTrace Locale.getLanguage Locale.toString Path.of Paths.get Path.toFile Path.toString Path.resolve Path.toAbsolutePath Path.normalize Path.toUri Path.getFileSystem "
    + "Files.readString Files.readAllLines Files.readAllBytes Files.list Files.newInputStream Files.newBufferedReader Files.createDirectories Files.getLastModifiedTime File.getName File.getPath File.toPath File.getAbsolutePath File.getAbsoluteFile File.getCanonicalPath File.getCanonicalFile File.toURI File.createTempFile InputStream.readAllBytes "
    + "ZoneId.systemDefault ZoneId.of DateTimeFormatter.ofPattern BigDecimal.valueOf BigDecimal.add BigDecimal.subtract BigDecimal.multiply BigDecimal.divide BigDecimal.setScale BigInteger.valueOf BigInteger.add BigInteger.subtract BigInteger.multiply BigInteger.divide UUID.randomUUID UUID.fromString Pattern.compile Pattern.matcher Pattern.quote "
    + "Matcher.toMatchResult URI.create URI.resolve Charset.forName Charset.defaultCharset Charset.name Stream.of Stream.empty Stream.collect Stream.toList Stream.findFirst Stream.toArray BaseStream.iterator IntStream.range CompletableFuture.completedFuture CompletableFuture.supplyAsync Executors.newCachedThreadPool Executors.callable "
    + "ThreadLocal.withInitial Comparator.naturalOrder Comparator.comparing Function.identity Calendar.getTime ResourceBundle.getString MessageFormat.format Enum.name Enum.getDeclaringClass Enum.valueOf").split(" "));
  private static final java.util.Set<String> VIEWS = java.util.Set.of("iterator", "listIterator", "subList", "toArray", "stream", "reversed", "keySet", "values", "entrySet"), TIMES = java.util.Set.of("LocalDate", "LocalTime", "LocalDateTime", "ZonedDateTime", "Year");
  private static boolean gives(IMethodBinding m) {
    ITypeBinding in = m.getDeclaringClass(); if (in == null) return false; String name = m.getName(), type = in.getErasure().getName(); if (in.isEnum() && Modifier.isStatic(m.getModifiers()) && (name.equals("values") || name.equals("valueOf"))) return true; if (name.equals("getClass") && m.getParameterTypes().length == 0) return true;
    if (in.getPackage() == null || !in.getPackage().getName().startsWith("java.")) return false; if (type.equals("String")) return !name.equals("valueOf") || !Code.is(m.getParameterTypes()[0], "java.lang.Object"); if (type.equals("Collections") || type.equals("Collectors")) return !m.getReturnType().isTypeVariable() && !name.equals("min") && !name.equals("max");
    if (type.equals("StringBuilder") || type.equals("StringBuffer")) return !name.equals("substring") && !name.equals("subSequence"); if (TIMES.contains(type)) return name.matches("(now|of|parse|plus|minus|with|at)\\w*|toString|format"); return GIVES.contains(type + "." + name) || VIEWS.contains(name) && (Code.isA(in, "java.util.Collection") || Code.isA(in, "java.util.Map"));
  }
  /** Whether an expression is null: TRUE and FALSE where that is sure. */
  static Boolean isNull(Report r, Expression e) { return isNull(r, e, 0); }
  private static Boolean isNull(Report r, Expression e, int deep) {
    e = Code.bare(e); if (e == null || deep > 6) return null; if (e instanceof NullLiteral) return true; ITypeBinding type = Code.type(e); if (type != null && type.isPrimitive() || e.resolveConstantExpressionValue() != null) return false;
    if (e instanceof CastExpression c) return isNull(r, c.getExpression(), deep + 1); if (e instanceof Assignment a) return a.getOperator() == Assignment.Operator.ASSIGN ? isNull(r, a.getRightHandSide(), deep + 1) : null;
    if (e instanceof ThisExpression || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof ArrayInitializer || e instanceof TypeLiteral || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof InfixExpression || e instanceof StringLiteral || e instanceof TextBlock) return false;
    if (e instanceof ConditionalExpression c) return same(isNull(r, c.getThenExpression(), deep + 1), isNull(r, c.getElseExpression(), deep + 1));
    if (e instanceof SwitchExpression s) { List<Expression> all = results(s); if (all.isEmpty()) return null; Boolean own = isNull(r, all.get(0), deep + 1); for (Expression one : all) own = same(own, isNull(r, one, deep + 1)); return own; }
    if (e instanceof MethodInvocation m) { IMethodBinding b = Code.method(m); if (b == null) return null; if (Code.calls(m, "java.util.Optional", "orElse")) return Boolean.FALSE.equals(isNull(r, Code.argument(m, 0), deep + 1)) ? false : null; return gives(b) ? Boolean.FALSE : ownGives(r, m, b, deep + 1); }
    IVariableBinding v = Code.variable(e); if (v == null) return null; if (v.isEnumConstant()) return false;
    if (v.isField() && !Modifier.isFinal(v.getModifiers())) return Modifier.isVolatile(v.getModifiers()) || !isOwnField(e) ? null : told(r, e, v, deep, false);
    if (v.isField()) { VariableDeclaration made = declaration(r, v); if (made != null) return made.getInitializer() == null ? null : isNull(r, made.getInitializer(), deep + 1); ITypeBinding in = v.getDeclaringClass(); return in != null && Modifier.isStatic(v.getModifiers()) && in.getPackage() != null && in.getPackage().getName().startsWith("java.") && !Code.is(in, "java.lang.System", "java.io.File") ? false : null; }
    VariableDeclaration made = declaration(r, v); if (made == null) return null; ASTNode up = made.getParent(); if ((up instanceof CatchClause || up instanceof PatternInstanceofExpression || up instanceof TypePattern && !(up.getParent() instanceof RecordPattern) || up instanceof LambdaExpression l && Code.outmost(l).getParent() instanceof MethodInvocation m && Code.calls(m, "java.util.Optional", "map", "flatMap", "filter", "ifPresent", "ifPresentOrElse")) && isSettled(v)) return false;
    Expression given = valueAt(r, e); Boolean own = given == null ? null : isNull(r, given, deep + 1); return own != null ? own : told(r, e, v, deep, isSettled(v) && !(up instanceof VariableDeclarationStatement && made.getInitializer() == null));
  }
  /** What the code before a place tells about the variable there. */
  private static Boolean told(Report r, Expression e, IVariableBinding v, int deep, boolean settled) {
    Boolean[] told = { null }; back(e, v, new Way() {
      @Override public void holds(Expression test, boolean yes) { if (told[0] == null) told[0] = tells(r, test, yes, v, deep + 1); }
      @Override public void ran(ASTNode code) { if (told[0] == null && isAsked(code, v)) told[0] = false; }
      @Override public void there(Expression value, boolean is) { if (told[0] == null && reads(value, v)) told[0] = !is; }
      @Override public void changed(Statement s) { if (told[0] == null) told[0] = after(r, s, v, deep + 1); }
    }, settled);
    return told[0];
  }
  /** The same behind a statement that can give the variable another value. */
  private static Boolean after(Report r, Statement s, IVariableBinding v, int deep) {
    if (s instanceof Block b) {
      List<Statement> all = Code.list(b); for (int i = all.size() - 1; i >= 0; i--) { Statement one = all.get(i); Boolean own = isChangedIn(one, v) ? after(r, one, v, deep) : isAsked(one, v) ? Boolean.FALSE : one instanceof IfStatement t && Code.leaves(t.getThenStatement()) ? tells(r, t.getExpression(), false, v, deep) : null; if (own != null || isChangedIn(one, v)) return own; } return null;
    }
    if (Code.expression(s) instanceof Assignment a) return !reads(a.getLeftHandSide(), v) ? null : a.getOperator() == Assignment.Operator.ASSIGN ? isNull(r, a.getRightHandSide(), deep) : Boolean.FALSE;
    if (Code.isLoop(s)) { Expression test = s instanceof WhileStatement w ? w.getExpression() : s instanceof DoStatement d ? d.getExpression() : s instanceof ForStatement f ? f.getExpression() : null; boolean[] ends = { test == null }; s.accept(new ASTVisitor() { @Override public boolean visit(BreakStatement n) { ends[0] = true; return false; } }); return ends[0] || isChangedIn(test, v) ? null : tells(r, test, false, v, deep); }
    if (!(s instanceof IfStatement i) || isChangedIn(i.getExpression(), v)) return null; Statement a = i.getThenStatement(), b = i.getElseStatement();
    Boolean yes = isChangedIn(a, v) ? after(r, a, v, deep) : tells(r, i.getExpression(), true, v, deep), no = b != null && isChangedIn(b, v) ? after(r, b, v, deep) : tells(r, i.getExpression(), false, v, deep);
    return Code.leaves(a) ? no : b != null && Code.leaves(b) ? yes : same(yes, no);
  }
  /** The same for a call of a method in this file that no other class can replace: it gives something when all its returns do. */
  private static Boolean ownGives(Report r, MethodInvocation m, IMethodBinding b, int deep) {
    if (deep > 5 || isOpen(b) || !(r.unit.findDeclaringNode(b.getMethodDeclaration()) instanceof MethodDeclaration d) || d.getBody() == null) return null; List<Expression> all = returns(d.getBody()); if (all.isEmpty() || all.size() > 8) return null;
    for (Expression one : all) {
      Boolean now = isNull(r, one, deep + 1); if (now == null && !d.isVarargs()) for (int i = 0; i < d.parameters().size(); i++) if (((SingleVariableDeclaration) d.parameters().get(i)).resolveBinding() instanceof IVariableBinding v && v.isEqualTo(Code.variable(one)) && isSettled(v)) now = isNull(r, Code.argument(m, i), deep + 1);
      if (!Boolean.FALSE.equals(now)) return null;
    }
    return false;
  }
  /** Whether another class can put a method of its own in the place of this one. */
  static boolean isOpen(IMethodBinding b) { ITypeBinding in = b.getDeclaringClass(); return in == null || (b.getModifiers() & (Modifier.PRIVATE | Modifier.STATIC | Modifier.FINAL)) == 0 && !Modifier.isFinal(in.getModifiers()) && !in.isEnum() && !in.isRecord(); }
  private static Boolean same(Boolean a, Boolean b) { return a != null && a.equals(b) ? a : null; }
  /** What a condition with this result says about the variable. */
  private static Boolean tells(Report r, Expression whole, boolean result, IVariableBinding v, int deep) {
    Boolean[] told = { null }; tell((test, yes) -> { if (told[0] == null) told[0] = tellsAlone(r, test, yes, v, deep); }, whole, result); return told[0];
  }
  private static Boolean tellsAlone(Report r, Expression test, boolean yes, IVariableBinding v, int deep) {
    if (test instanceof InfixExpression x && !x.hasExtendedOperands()) { boolean equal = x.getOperator() == InfixExpression.Operator.EQUALS; if (!equal && x.getOperator() != InfixExpression.Operator.NOT_EQUALS) return null; Expression other = reads(x.getLeftOperand(), v) ? x.getRightOperand() : reads(x.getRightOperand(), v) ? x.getLeftOperand() : null; Boolean own = other == null ? null : isNull(r, other, deep + 1); return equal == yes ? own : Boolean.TRUE.equals(own) ? false : null; }
    if (asked(test) != null) return yes && reads(asked(test), v) ? false : null;
    if (yes && test instanceof MethodInvocation m && m.getName().getIdentifier().equals("equals") && m.arguments().size() == 1 && reads(Code.argument(m, 0), v)) return false;
    if (Code.calls(test, "java.util.Objects", "isNull", "nonNull") && reads(Code.argument(test, 0), v)) return ((MethodInvocation) test).getName().getIdentifier().equals("isNull") == yes; return null;
  }
  /** Whether code that ran would have failed if a variable were null. */
  private static boolean isAsked(ASTNode code, IVariableBinding v) {
    boolean[] found = { false };
    code.accept(new ASTVisitor() {
      private void on(Expression e) { found[0] |= reads(e, v); }
      @Override public boolean preVisit2(ASTNode n) { return !found[0] && !(n instanceof LambdaExpression || n instanceof AnonymousClassDeclaration || n instanceof AbstractTypeDeclaration || n instanceof TryStatement); }
      @Override public boolean visit(IfStatement n) { n.getExpression().accept(this); return false; }
      @Override public boolean visit(WhileStatement n) { n.getExpression().accept(this); return false; }
      @Override public boolean visit(ForStatement n) { for (Object one : n.initializers()) ((ASTNode) one).accept(this); if (n.getExpression() != null) n.getExpression().accept(this); return false; }
      @Override public boolean visit(EnhancedForStatement n) { on(n.getExpression()); n.getExpression().accept(this); return false; }
      private void chosen(Expression e, List<?> all) { if (all.stream().noneMatch(one -> one instanceof SwitchCase c && hasNull(c))) on(e); }
      @Override public boolean visit(SwitchStatement n) { chosen(n.getExpression(), n.statements()); n.getExpression().accept(this); return false; }
      @Override public boolean visit(SwitchExpression n) { chosen(n.getExpression(), n.statements()); n.getExpression().accept(this); return false; }
      @Override public boolean visit(ConditionalExpression n) { n.getExpression().accept(this); return false; }
      @Override public boolean visit(InfixExpression n) { if (n.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && n.getOperator() != InfixExpression.Operator.CONDITIONAL_OR) return true; n.getLeftOperand().accept(this); return false; }
      @Override public boolean visit(MethodInvocation n) { if (Code.calls(n, "java.util.Objects", "requireNonNull")) on(Code.argument(n, 0)); if (n.getExpression() != null && Code.method(n) != null && !Modifier.isStatic(Code.method(n).getModifiers())) on(n.getExpression()); return true; }
      @Override public boolean visit(FieldAccess n) { on(n.getExpression()); return true; }
      @Override public boolean visit(QualifiedName n) { on(n.getQualifier()); return true; }
      @Override public boolean visit(ArrayAccess n) { on(n.getArray()); return true; }
      @Override public boolean visit(SynchronizedStatement n) { on(n.getExpression()); return true; }
    });
    return found[0];
  }
  /** What the code itself returns, without the classes and lambdas in it. */
  static List<Expression> returns(ASTNode body) {
    if (body instanceof Expression e) return List.of(e); List<Expression> all = new ArrayList<>(); body.accept(new ASTVisitor() {
      @Override public boolean visit(ReturnStatement n) { if (n.getExpression() != null) all.add(n.getExpression()); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    }); return all;
  }
  /** What a switch expression can give. */
  static List<Expression> results(SwitchExpression s) {
    List<Expression> all = new ArrayList<>(); s.accept(new ASTVisitor() {
      @Override public boolean visit(YieldStatement n) { if (n.getExpression() != null) all.add(n.getExpression()); return false; } @Override public boolean visit(SwitchExpression n) { return n == s; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(SwitchStatement n) { return true; }
    });
    return all;
  }
}
