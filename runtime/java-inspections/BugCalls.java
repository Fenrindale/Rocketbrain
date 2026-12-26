import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Calls whose arguments don't do what they seem to. */
final class BugCalls extends ASTVisitor {
  private final Report r;
  BugCalls(Report report) { r = report; }

  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = Code.method(n); if (m == null) return true; ITypeBinding of = m.getDeclaringClass();
    if (r.on("MathRoundingWithIntArgument")) rounding(n, of);
    if (r.on("UnsupportedChronoFieldUnitCall") && of.getPackage() != null && of.getPackage().getName().equals("java.time")) chrono(n, of.getName());
    if (r.on("CapturingCleaner") && m.getName().equals("register") && Code.is(of, "java.lang.ref.Cleaner") && n.arguments().size() == 2) cleaner(n);
    if (r.on("StringTokenizerDelimiter") && m.getName().equals("nextToken") && n.arguments().size() == 1 && Code.is(of, "java.util.StringTokenizer")) delimiters((Expression) n.arguments().get(0));
    if (r.on("IterableUsedAsVararg")) iterable(n, m);
    if (r.on("ReflectionForUnavailableAnnotation")) annotation(n, m);
    if (r.on("MismatchedStringCase")) letters(n, of);
    varargs(n); return true;
  }
  @Override public boolean visit(ClassInstanceCreation n) {
    if (Code.is(n.getType().resolveBinding(), "java.util.StringTokenizer") && n.arguments().size() >= 2 && r.on("StringTokenizerDelimiter")) delimiters((Expression) n.arguments().get(1));
    varargs(n); return true;
  }
  @Override public boolean visit(SuperMethodInvocation n) { if (n.getName().getIdentifier().equals("nextToken") && n.arguments().size() == 1 && Code.method(n) != null && Code.is(Code.method(n).getDeclaringClass(), "java.util.StringTokenizer") && r.on("StringTokenizerDelimiter")) delimiters((Expression) n.arguments().get(0)); varargs(n); return true; }
  @Override public boolean visit(ConstructorInvocation n) { varargs(n); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { if (n.arguments().size() >= 2 && Code.method(n) != null && Code.is(Code.method(n).getDeclaringClass(), "java.util.StringTokenizer") && r.on("StringTokenizerDelimiter")) delimiters((Expression) n.arguments().get(1)); varargs(n); return true; }
  @Override public boolean visit(EnumConstantDeclaration n) { varargs(n); return true; }
  @Override public boolean visit(ExpressionMethodReference n) {
    String name = n.getName().getIdentifier(); boolean max = name.equals("max");
    if (!max && !name.equals("min") || !r.on("InvalidComparatorMethodReference") || !isComparator(Code.type(n))) return true;
    IMethodBinding m = Code.method(n); if (m == null || !Code.is(m.getDeclaringClass(), "java.lang.Math", "java.lang.Integer")) return true;
    r.add("InvalidComparatorMethodReference", n, "'" + r.text(n) + "' gives one of the two numbers: a comparator has to say which of them comes first")
      .fix("Replace with 'Comparator." + (max ? "naturalOrder" : "reverseOrder") + "()'", n, "~java.util.Comparator." + (max ? "naturalOrder" : "reverseOrder") + "()");
    return true;
  }
  /** The type itself, also as a part of "Comparator<T> & Serializable". */
  private static boolean isComparator(ITypeBinding t) { return Code.is(t, "java.util.Comparator") || t != null && t.isIntersectionType() && java.util.Arrays.stream(t.getInterfaces()).anyMatch(i -> Code.is(i, "java.util.Comparator")); }
  @Override public boolean visit(SwitchStatement n) { labels(n.getExpression(), n.statements()); return true; }
  @Override public boolean visit(SwitchExpression n) { labels(n.getExpression(), n.statements()); return true; }

  // ---- Math.floor() of a whole number
  private void rounding(MethodInvocation n, ITypeBinding of) {
    String name = n.getName().getIdentifier(); if (n.arguments().size() != 1 || !Code.is(of, "java.lang.Math", "java.lang.StrictMath") || !Set.of("round", "ceil", "floor", "rint").contains(name)) return;
    Expression value = (Expression) n.arguments().get(0); ITypeBinding type = Code.type(value); if (!Code.isPrimitive(type, "int") && !Code.is(type, "java.lang.Integer")) return;
    Report.Problem p = r.add("MathRoundingWithIntArgument", n.getName(), "'" + name + "()' has nothing to round: its argument is an 'int'");
    // A cast alone is no statement.
    if (name.equals("round") || Code.outmost(n).getParent() instanceof ExpressionStatement) return;
    ASTNode whole = isDoubleWanted(n) && type.isPrimitive() ? Code.outmost(n) : n;
    BugCode.fix(r, p, "Simplify '" + r.text.substring(n.getStartPosition(), Code.end(n.getName())) + "()' call", whole, whole != n || isDoubleWanted(n) && type.isPrimitive() ? r.text(Code.bare(value)) : "(double) " + BugCode.tight(r, value, false), Code.bare(value));
  }
  /** Whether an int in this place becomes a double by itself. */
  private static boolean isDoubleWanted(Expression e) {
    ASTNode at = Code.outmost(e), up = at.getParent();
    if (up instanceof Assignment a && a.getRightHandSide() == at) return Code.isPrimitive(Code.type(a.getLeftHandSide()), "double");
    IMethodBinding m = up instanceof EnumConstantDeclaration c ? c.resolveConstructorBinding() : up instanceof Expression x ? Code.method(x) : null; int i = BugCode.arguments(up).indexOf(at);
    if (i >= 0 && m != null && (up instanceof EnumConstantDeclaration || m.isVarargs())) { ITypeBinding[] all = m.getParameterTypes(); ITypeBinding own = all[Math.min(i, all.length - 1)]; return Code.isPrimitive(m.isVarargs() && i >= all.length - 1 ? own.getComponentType() : own, "double"); }
    return !(up instanceof SuperMethodInvocation) && Code.isPrimitive(Code.wanted(e), "double");
  }

  // ---- fields and units of java.time
  private static final List<String> TIMES = List.of("NANO_OF_SECOND", "NANO_OF_DAY", "MICRO_OF_SECOND", "MICRO_OF_DAY", "MILLI_OF_SECOND", "MILLI_OF_DAY", "SECOND_OF_MINUTE", "SECOND_OF_DAY", "MINUTE_OF_HOUR", "MINUTE_OF_DAY", "HOUR_OF_AMPM", "CLOCK_HOUR_OF_AMPM", "HOUR_OF_DAY", "CLOCK_HOUR_OF_DAY", "AMPM_OF_DAY");
  private static final List<String> DATES = List.of("DAY_OF_WEEK", "ALIGNED_DAY_OF_WEEK_IN_MONTH", "ALIGNED_DAY_OF_WEEK_IN_YEAR", "DAY_OF_MONTH", "DAY_OF_YEAR", "EPOCH_DAY", "ALIGNED_WEEK_OF_MONTH", "ALIGNED_WEEK_OF_YEAR", "MONTH_OF_YEAR", "PROLEPTIC_MONTH", "YEAR_OF_ERA", "YEAR", "ERA");
  private static final Set<String> CLOCK = Set.of("NANOS", "MICROS", "MILLIS", "SECONDS", "MINUTES", "HOURS", "HALF_DAYS"), DAYS = Set.of("DAYS", "WEEKS", "MONTHS", "YEARS", "DECADES", "CENTURIES", "MILLENNIA", "ERAS");
  private static final Set<String> LONG_DATES = Set.of("EPOCH_DAY", "PROLEPTIC_MONTH"), LONG_TIMES = Set.of("NANO_OF_DAY", "MICRO_OF_DAY");
  private void chrono(MethodInvocation n, String type) {
    if (!Set.of("LocalDate", "LocalTime", "LocalDateTime", "ZonedDateTime", "OffsetDateTime", "OffsetTime").contains(type)) return;
    String name = n.getName().getIdentifier(); boolean unit = name.equals("plus") || name.equals("minus"), field = name.equals("get") || name.equals("getLong") || name.equals("with");
    int at = unit ? 1 : 0; if (!unit && !field || n.arguments().size() != (unit || name.equals("with") ? 2 : 1)) return;
    Expression argument = (Expression) n.arguments().get(at); if (argument instanceof ParenthesizedExpression) return; String of = unit ? "java.time.temporal.ChronoUnit." : "java.time.temporal.ChronoField.";
    List<String> found = BugFlow.constants(r, argument).stream().filter(one -> one.startsWith(of)).map(one -> one.substring(of.length())).filter(one -> !(unit ? isUnit(type, one) : isField(type, one, name.equals("get")))).toList();
    if (!found.isEmpty()) r.add("UnsupportedChronoFieldUnitCall", argument, "'" + type + "." + name + "()' throws an exception for " + String.join(", ", found));
  }
  private static boolean isField(String type, String field, boolean asInt) {
    boolean date = DATES.contains(field) && !(asInt && LONG_DATES.contains(field)), time = TIMES.contains(field) && !(asInt && LONG_TIMES.contains(field)), offset = field.equals("OFFSET_SECONDS");
    return switch (type) { case "LocalDate" -> date; case "LocalTime" -> time; case "LocalDateTime" -> date || time; case "OffsetTime" -> time || offset; default -> date || time || offset || !asInt; };
  }
  private static boolean isUnit(String type, String unit) { return switch (type) { case "LocalDate" -> DAYS.contains(unit); case "LocalTime", "OffsetTime" -> CLOCK.contains(unit); default -> !unit.equals("FOREVER"); }; }

  // ---- a cleaner that holds what it waits for
  private void cleaner(MethodInvocation n) {
    Expression object = first(Code.bare((Expression) n.arguments().get(0))), action = first(Code.bare((Expression) n.arguments().get(1))); IVariableBinding v = Code.variable(object); int[] held = null;
    if (object instanceof ThisExpression) {
      Expression own = action; ITypeBinding type = classOf((ThisExpression) object);
      if (own instanceof ExpressionMethodReference m) held = m.getExpression() instanceof ThisExpression t && isOne(t, type) ? place(t, t) : null; else if (own instanceof LambdaExpression l) held = self(l.getBody(), type); else if (own instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() != null) held = self(c.getAnonymousClassDeclaration(), type);
    } else if (BugCode.isLocal(v)) { List<SimpleName> uses = Code.uses(action, v); if (!uses.isEmpty()) held = place(uses.get(0), uses.get(0)); }
    if (held != null) r.add("CapturingCleaner", held[0], held[1], "The clean-up action holds a reference to the tracked object, which therefore never becomes unreachable");
  }
  /** What a local variable stands for that is made only for this one place. */
  private Expression first(Expression e) {
    IVariableBinding v = Code.variable(e); VariableDeclaration made = BugCode.isLocal(v) ? BugCode.declaration(r, v) : null; if (made == null || made.getInitializer() == null) return e;
    ASTNode body = made; while (!(body instanceof BodyDeclaration) && body.getParent() != null) body = body.getParent(); return Code.uses(body, v).size() == 1 ? made.getInitializer() : e;
  }
  private static int[] place(ASTNode from, ASTNode to) { return new int[] { from.getStartPosition(), Code.end(to) }; }
  private static ITypeBinding classOf(ThisExpression e) {
    if (e.getQualifier() != null) return e.getQualifier().resolveTypeBinding();
    for (ASTNode up = e.getParent(); up != null; up = up.getParent()) { if (up instanceof AnonymousClassDeclaration a) return a.resolveBinding(); if (up instanceof AbstractTypeDeclaration t) return t.resolveBinding(); }
    return null;
  }
  private static boolean isOne(ThisExpression e, ITypeBinding type) { ITypeBinding own = classOf(e); return own != null && type != null && own.getErasure().isEqualTo(type.getErasure()); }
  /** The first reference to an object of the class, or to one around it, inside of code that runs later. */
  private static int[] self(ASTNode code, ITypeBinding type) {
    int[][] found = { null }; if (type != null) code.accept(new ASTVisitor() {
      private boolean take(ASTNode from, ASTNode to) { found[0] = place(from, to); return false; }
      @Override public boolean preVisit2(ASTNode n) { return found[0] == null; }
      /** A member of another variable belongs to another object. What a call gives back is taken for the same one. */
      private boolean isMember(IBinding b, Expression of) {
        ITypeBinding in = b == null || Modifier.isStatic(b.getModifiers()) || BugCode.isReference(of) ? null : b instanceof IVariableBinding v && v.isField() ? v.getDeclaringClass() : b instanceof IMethodBinding m && !m.isConstructor() ? m.getDeclaringClass() : null; if (in == null) return false; in = in.getErasure();
        for (ITypeBinding up = type.getErasure(); up != null; up = up.getDeclaringClass()) if (up.getErasure().isEqualTo(in)) return true; return Code.is(in, "java.lang.Object") || !Code.name(in).isEmpty() && Code.isA(type, Code.name(in));
      }
      @Override public boolean visit(MethodInvocation n) { return !isMember(n.resolveMethodBinding(), n.getExpression()) || take(n.getExpression() == null ? n.getName() : n, n.getName()); }
      @Override public boolean visit(SuperMethodInvocation n) { return !isMember(n.resolveMethodBinding(), null) || take(n, n.getName()); }
      @Override public boolean visit(FieldAccess n) { return !isMember(n.resolveFieldBinding(), n.getExpression()) || take(n, n); }
      @Override public boolean visit(SuperFieldAccess n) { return isMember(n.resolveFieldBinding(), null) && take(n, n); }
      @Override public boolean visit(ExpressionMethodReference n) { return !isMember(n.resolveMethodBinding(), n.getExpression()) || take(n, n); }
      @Override public boolean visit(SuperMethodReference n) { return !isMember(n.resolveMethodBinding(), null) || take(n, n); }
      @Override public boolean visit(QualifiedName n) { n.getQualifier().accept(this); return false; }
      @Override public boolean visit(SimpleName n) { return !n.isDeclaration() && n.resolveBinding() instanceof IVariableBinding v && isMember(v, null) && !(n.getParent() instanceof FieldAccess f && f.getName() == n) && take(n, n); }
      @Override public boolean visit(ThisExpression n) { return isOne(n, type) && take(n, n); }
    });
    return found[0];
  }

  // ---- an int[] where Object... stands
  private void varargs(ASTNode n) {
    if (!r.on("PrimitiveArrayArgumentToVariableArgMethod")) return; IMethodBinding m = n instanceof MethodInvocation i ? i.resolveMethodBinding() : n instanceof SuperMethodInvocation s ? s.resolveMethodBinding() : n instanceof ClassInstanceCreation c ? c.resolveConstructorBinding()
      : n instanceof ConstructorInvocation t ? t.resolveConstructorBinding() : n instanceof SuperConstructorInvocation u ? u.resolveConstructorBinding() : ((EnumConstantDeclaration) n).resolveConstructorBinding();
    List<Expression> arguments = BugCode.arguments(n); if (m == null || !m.isVarargs() || arguments.isEmpty() || arguments.size() != m.getParameterTypes().length) return;
    Expression last = arguments.get(arguments.size() - 1); ITypeBinding type = whole(last), wanted = m.getParameterTypes()[arguments.size() - 1];
    if (type == null || !type.isArray() || !type.getComponentType().isPrimitive() || !wanted.isArray() || !Code.is(wanted.getComponentType(), "java.lang.Object") || wanted.getDimensions() != 1) return;
    r.add("PrimitiveArrayArgumentToVariableArgMethod", last, "The whole '" + type.getName() + "' becomes one argument of '" + m.getName() + "()', not its items")
      .fix("Add type cast", last, "(Object) " + BugCode.tight(r, Code.bare(last) instanceof CastExpression c ? c.getExpression() : last, false));
  }

  /** The type of an argument. For the compiler a condition has the type that is wanted here, whatever its two values are. */
  private static ITypeBinding whole(Expression e) { if (!(Code.bare(e) instanceof ConditionalExpression c)) return Code.type(e); ITypeBinding one = whole(c.getThenExpression()), other = whole(c.getElseExpression()); return one != null && other != null && one.isEqualTo(other) ? one : null; }

  // ---- StringTokenizer
  private void delimiters(Expression e) {
    if (!(e instanceof StringLiteral) && !(e instanceof TextBlock)) return; String own = Code.string(e); if (own == null) return;
    StringBuilder once = new StringBuilder(); for (char c : own.toCharArray()) if (once.indexOf(String.valueOf(c)) < 0) once.append(c); if (once.length() == own.length()) return;
    StringBuilder text = new StringBuilder("\""); for (char c : once.toString().toCharArray()) text.append(switch (c) { case '\n' -> "\\n"; case '\t' -> "\\t"; case '\r' -> "\\r"; case '\b' -> "\\b"; case '\f' -> "\\f"; case '"' -> "\\\""; case '\\' -> "\\\\"; default -> isShown(c) ? String.valueOf(c) : String.format("\\u%04X", (int) c); });
    r.add("StringTokenizerDelimiter", e, "The list of delimiters names a character more than once: each of them is a delimiter by itself, not the whole text").fix("Remove duplication from 'delimiters' argument", e, text.append('"').toString());
  }

  private static boolean isShown(char c) { return switch (Character.getType(c)) { case Character.UNASSIGNED, Character.CONTROL, Character.FORMAT, Character.PRIVATE_USE, Character.SURROGATE, Character.LINE_SEPARATOR, Character.PARAGRAPH_SEPARATOR -> false; default -> true; }; }

  // ---- a list where its items are wanted
  private void iterable(MethodInvocation n, IMethodBinding m) {
    List<Expression> arguments = BugCode.arguments(n); int last = arguments.size() - 1; if (!m.isVarargs() || last < 0 || !n.typeArguments().isEmpty() || m.getParameterTypes().length != last + 1) return;
    ITypeBinding item = m.getParameterTypes()[last].getComponentType(), type = Code.type(arguments.get(last)); if (item == null || !item.isTypeVariable() || type == null || !Code.isA(type, "java.lang.Iterable") || item.getDeclaringMethod() == null) return;
    int number = List.of(m.getTypeParameters()).indexOf(item); IMethodBinding own = n.resolveMethodBinding(); if (number < 0 || number >= own.getTypeArguments().length || !Code.is(own.getTypeArguments()[number], "java.lang.Object")) return;
    ITypeBinding inside = given(type, "java.lang.Iterable"); if (inside == null || inside.isArray() || Code.is(inside, "java.lang.Object")) return; List<ITypeBinding> all = new ArrayList<>(List.of(inside)); boolean others = false;
    for (int i = 0; i < last; i++) {
      ITypeBinding p = m.getParameterTypes()[i], a = Code.type(arguments.get(i)); if (a == null) return;
      if (p.isEqualTo(item)) { if (a.isNullType()) return; all.add(a); others = true; }
      else if (p.isParameterizedType() && p.getTypeArguments().length == 1 && uses(p.getTypeArguments()[0], item)) { if (Code.bare(arguments.get(i)) instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType open && open.typeArguments().isEmpty()) continue; ITypeBinding one = given(a, Code.name(p)); if (one == null) return; all.add(one); others = true; }
    }
    if (!others || !isShared(all)) return;
    Report.Problem p = r.add("IterableUsedAsVararg", arguments.get(last), "The whole '" + type.getErasure().getName() + "' becomes one argument of '" + m.getName() + "()', not its items");
    if (Code.isA(type, "java.util.Collection") && !inside.isTypeVariable() && !inside.isCapture() && !inside.isWildcardType()) p.fix("Call 'toArray(new " + inside.getErasure().getName() + "[0])'", arguments.get(last), (arguments.get(last) instanceof ParenthesizedExpression ? r.text(arguments.get(last)) : BugCode.tight(r, arguments.get(last), true)) + ".toArray(new " + inside.getErasure().getName() + "[0])");
  }
  private static boolean uses(ITypeBinding argument, ITypeBinding variable) { return argument.isEqualTo(variable) || argument.isWildcardType() && argument.getBound() != null && argument.getBound().isEqualTo(variable); }
  /** What stands between the brackets of a type that this one extends. */
  private static ITypeBinding given(ITypeBinding t, String name) {
    if (t == null) return null; if (Code.name(t).equals(name)) { if (t.getTypeArguments().length != 1) return null; ITypeBinding own = t.getTypeArguments()[0]; if (own.isCapture()) own = own.getWildcard(); return own.isWildcardType() ? own.isUpperbound() ? own.getBound() : null : own; }
    ITypeBinding found = given(t.getSuperclass(), name); for (ITypeBinding i : t.getInterfaces()) if (found == null) found = given(i, name); return found;
  }
  private static void above(ITypeBinding t, Set<String> names) {
    if (t == null) return; if (t.isPrimitive() || t.isArray()) { names.add("java.io.Serializable"); names.add(t.isArray() ? "java.lang.Cloneable" : "java.lang.Comparable"); if (Code.isNumber(t) && !t.getName().equals("char")) names.add("java.lang.Number"); return; }
    if (!Code.is(t, "java.lang.Object")) names.add(Code.name(t)); above(t.getSuperclass(), names); for (ITypeBinding i : t.getInterfaces()) above(i, names); if (t.isTypeVariable()) for (ITypeBinding b : t.getTypeBounds()) above(b, names);
  }
  private static boolean isShared(List<ITypeBinding> types) { Set<String> left = null; for (ITypeBinding t : types) { Set<String> own = new LinkedHashSet<>(); above(t, own); if (left == null) left = own; else left.retainAll(own); } return left != null && !left.isEmpty(); }

  // ---- annotations that are gone when the program runs
  private void annotation(MethodInvocation n, IMethodBinding m) {
    String name = m.getName(); if (!name.equals("getAnnotation") && !name.equals("isAnnotationPresent") || n.getExpression() == null || n.arguments().size() != 1 || !Code.isA(m.getDeclaringClass(), "java.lang.reflect.AnnotatedElement") || !(n.arguments().get(0) instanceof TypeLiteral t)) return;
    ITypeBinding type = t.getType().resolveBinding(); if (type == null || !type.isAnnotation() || !type.isFromSource()) return;
    for (IAnnotationBinding a : type.getAnnotations()) if (Code.is(a.getAnnotationType(), "java.lang.annotation.Retention")) for (IMemberValuePairBinding pair : a.getDeclaredMemberValuePairs()) if (pair.getValue() instanceof IVariableBinding v && v.getName().equals("RUNTIME")) return;
    Report.Problem p = r.add("ReflectionForUnavailableAnnotation", t, "Annotation '" + type.getName() + "' isn't kept for the running program: reflection never finds it"); if (!(r.unit.findDeclaringNode(type.getTypeDeclaration()) instanceof AnnotationTypeDeclaration d)) return;
    String text = "@~java.lang.annotation.Retention(~java.lang.annotation.RetentionPolicy.RUNTIME)";
    for (Object item : d.modifiers()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("Retention")) {
      String own = "Annotate annotation '" + type.getName() + "' as '@Retention(RetentionPolicy.RUNTIME)'"; Expression value = a instanceof SingleMemberAnnotation s ? s.getValue() : a instanceof NormalAnnotation pairs && pairs.values().size() == 1 ? ((MemberValuePair) pairs.values().get(0)).getValue() : null; if (value != null) p.fix(own, value, (isImported("java.lang.annotation", "RetentionPolicy") ? "" : "java.lang.annotation.") + "RetentionPolicy.RUNTIME"); else p.fix(own, a, text); return;
    }
    int at = d.getJavadoc() == null ? d.getStartPosition() : d.modifiers().isEmpty() ? r.text.indexOf("@", Code.end(d.getJavadoc())) : ((ASTNode) d.modifiers().get(0)).getStartPosition(); p.fix("Annotate…", at, at, text + r.line(at));
  }

  private boolean isImported(String in, String type) { for (Object item : r.unit.imports()) if (item instanceof ImportDeclaration i && !i.isStatic() && i.getName().getFullyQualifiedName().equals(i.isOnDemand() ? in : in + "." + type)) return true; return false; }

  // ---- small letters looked for in a text of capitals
  private record Letters(boolean capital, boolean small) {}
  private static final Letters NONE = new Letters(false, false);
  private static Letters inside(String s) { return new Letters(s.chars().anyMatch(Character::isUpperCase), s.chars().anyMatch(Character::isLowerCase)); }
  private void letters(MethodInvocation n, ITypeBinding of) {
    String name = n.getName().getIdentifier(); if (!Code.is(of, "java.lang.String") || n.arguments().isEmpty() || !Set.of("equals", "contains", "startsWith", "endsWith", "indexOf", "lastIndexOf").contains(name) || n.getExpression() == null) return;
    Expression argument = (Expression) n.arguments().get(0); Letters without = without(n.getExpression(), 0), with = with(argument, 0);
    boolean capital = without.capital && with.capital, small = without.small && with.small; if (!capital && !small) return;
    r.add("MismatchedStringCase", n.getName(), "'" + name + "()' always gives " + (name.endsWith("ndexOf") ? "-1" : "'false'") + ": the argument has " + (capital ? "a capital" : "a small") + " letter, the text never has one");
  }
  private void labels(Expression on, List<?> statements) {
    if (!Code.isString(on) || Code.string(on) != null || !r.on("MismatchedStringCase")) return; Letters without = without(on, 0); if (without.equals(NONE)) return;
    for (Object item : statements) if (item instanceof SwitchCase c) for (Object label : c.expressions()) if (label instanceof Expression e && Code.string(e) != null) {
      Letters with = inside(Code.string(e)); boolean capital = without.capital && with.capital; if (capital || without.small && with.small) r.add("MismatchedStringCase", e, "This case is never met: it has " + (capital ? "a capital" : "a small") + " letter, the text never has one");
    }
  }
  /** Which letters a text certainly has not. */
  private Letters without(Expression e, int depth) {
    e = Code.bare(e); String own = Code.string(e); if (own != null) { Letters l = inside(own); return new Letters(!l.capital, !l.small); } if (!Code.isString(e) || depth > 8) return NONE;
    if (e instanceof MethodInvocation m) return !Code.is(Code.method(m) == null ? null : Code.method(m).getDeclaringClass(), "java.lang.String") || m.getExpression() == null ? NONE : switch (m.getName().getIdentifier()) { case "toLowerCase" -> new Letters(true, false); case "toUpperCase" -> new Letters(false, true); case "trim", "strip", "substring", "repeat" -> without(m.getExpression(), depth + 1); default -> NONE; };
    if (e instanceof ConditionalExpression c) return both(List.of(c.getThenExpression(), c.getElseExpression()), depth);
    if (e instanceof InfixExpression i) return both(BugCode.operands(i), depth);
    Expression value = BugCode.isLocal(Code.variable(e)) ? BugCode.valueAt(r, e) : null; return value == null ? NONE : without(value, depth + 1);
  }
  private Letters both(List<Expression> parts, int depth) { Letters all = new Letters(true, true); for (Expression part : parts) { Letters l = without(part, depth + 1); all = new Letters(all.capital && l.capital, all.small && l.small); } return all; }
  /** Which letters a text certainly has. */
  private Letters with(Expression e, int depth) {
    e = Code.bare(e); String own = Code.string(e); if (own != null) return inside(own); if (depth > 8) return NONE;
    if (e instanceof ConditionalExpression c) { Letters a = with(c.getThenExpression(), depth + 1), b = with(c.getElseExpression(), depth + 1); return new Letters(a.capital && b.capital, a.small && b.small); }
    if (!Code.isString(e)) return NONE;
    if (e instanceof InfixExpression i) { Letters all = NONE; for (Expression part : BugCode.operands(i)) { Letters l = with(part, depth + 1); all = new Letters(all.capital || l.capital, all.small || l.small); } return all; }
    if (e instanceof MethodInvocation m) return Code.method(m) != null && Code.is(Code.method(m).getDeclaringClass(), "java.lang.String") && m.getExpression() != null && Set.of("trim", "strip", "substring", "repeat").contains(m.getName().getIdentifier()) ? with(m.getExpression(), depth + 1) : NONE;
    Expression value = BugCode.isLocal(Code.variable(e)) ? BugCode.valueAt(r, e) : null; return value == null ? NONE : with(value, depth + 1);
  }
}
