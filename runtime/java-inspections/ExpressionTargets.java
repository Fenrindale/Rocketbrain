import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.IntPredicate;
import org.eclipse.jdt.core.dom.*;

/** What the place of an argument asks for: which of several methods a call means, and whether a lambda there still gets its type. */
final class ExpressionTargets {
  private ExpressionTargets() {}
  static String primitive(ITypeBinding box) { return switch (box.getName()) { case "Integer" -> "int"; case "Character" -> "char"; default -> box.getName().toLowerCase(Locale.ROOT); }; }
  static List<?> arguments(ASTNode call) {
    return call instanceof MethodInvocation i ? i.arguments() : call instanceof ClassInstanceCreation c ? c.arguments() : call instanceof ConstructorInvocation c ? c.arguments() : call instanceof SuperConstructorInvocation c ? c.arguments() : call instanceof SuperMethodInvocation c ? c.arguments() : call instanceof EnumConstantDeclaration e ? e.arguments() : List.of();
  }
  private static IMethodBinding meant(ASTNode call) { IMethodBinding m = call instanceof MethodInvocation i ? i.resolveMethodBinding() : call instanceof EnumConstantDeclaration e ? e.resolveConstructorBinding() : Code.method(call); return m == null ? null : m.getMethodDeclaration(); }

  /** Whether a call would mean another method, or none for certain, with another type for one of its arguments. */
  static boolean isOther(ASTNode call, ASTNode argument, ITypeBinding now) {
    IMethodBinding m = meant(call); if (m == null) return true; List<?> given = arguments(call); List<IMethodBinding> all = all(call, m); if (all.size() == 1) return false;
    for (int phase = 1; phase < 4; phase++) {
      List<IMethodBinding> fits = new ArrayList<>(); for (IMethodBinding one : all) if (fits(one, given, argument, now, phase)) fits.add(one); if (fits.isEmpty()) continue; if (fits.stream().noneMatch(m::isEqualTo)) return true;
      for (IMethodBinding other : fits) if (!other.isEqualTo(m)) for (int i = 0; i < given.size(); i++) if (!fits(type(m, i, phase), type(other, i, phase), false)) return true; return false;
    }
    return true;
  }
  /** The methods, or the constructors, that a call could mean by their name. */
  private static List<IMethodBinding> all(ASTNode call, IMethodBinding m) {
    List<IMethodBinding> all = new ArrayList<>(); ITypeBinding from = call instanceof MethodInvocation i && i.getExpression() != null && Code.type(i.getExpression()) != null ? Code.type(i.getExpression()) : m.getDeclaringClass(); gather(from.getTypeDeclaration(), m, all); if (all.stream().noneMatch(m::isEqualTo)) all.add(m); return all;
  }
  private static void gather(ITypeBinding in, IMethodBinding like, List<IMethodBinding> all) {
    for (IMethodBinding m : in.getDeclaredMethods()) if (m.getName().equals(like.getName()) && m.isConstructor() == like.isConstructor() && all.stream().noneMatch(own -> own.isEqualTo(m) || own.isSubsignature(m))) all.add(m); if (like.isConstructor()) return;
    if (in.getSuperclass() != null) gather(in.getSuperclass().getTypeDeclaration(), like, all); for (ITypeBinding up : in.getInterfaces()) gather(up.getTypeDeclaration(), like, all);
  }
  private static ITypeBinding type(IMethodBinding m, int number, int phase) { ITypeBinding[] all = m.getParameterTypes(); return phase == 3 && m.isVarargs() && number >= all.length - 1 ? all[all.length - 1].getComponentType() : all[Math.min(number, all.length - 1)]; }
  /** Without a new type the argument itself is not asked. */
  private static boolean fits(IMethodBinding m, List<?> given, ASTNode argument, ITypeBinding now, int phase) {
    int count = m.getParameterTypes().length; if (phase < 3 ? count != given.size() : !m.isVarargs() || given.size() < count - 1) return false;
    for (int i = 0; i < given.size(); i++) {
      Expression e = (Expression) given.get(i); if (e == argument && now == null) continue; ITypeBinding to = type(m, i, phase);
      if (Code.bare(e) instanceof LambdaExpression || Code.bare(e) instanceof MethodReference) { if (Code.single(to) == null && !to.isTypeVariable()) return false; } else if (!fits(e == argument ? now : Code.type(e), to, phase > 1)) return false;
    }
    return true;
  }
  /** loose: a number may become an object on the way, or the other way around. */
  static boolean fits(ITypeBinding from, ITypeBinding to, boolean loose) {
    if (from == null || to == null) return false; if (from.isNullType()) return !to.isPrimitive(); from = from.getErasure(); to = to.getErasure(); if (from.isPrimitive() == to.isPrimitive()) return from.isPrimitive() ? from.isEqualTo(to) || from.isAssignmentCompatible(to) : from.isSubTypeCompatible(to); if (!loose) return false;
    if (to.isPrimitive()) return Code.isBox(from) && widens(primitive(from), to.getName()); String box = "java.lang." + Code.boxed(from); return Code.name(to).equals(box) || Code.is(to, "java.lang.Object", "java.lang.Comparable", "java.io.Serializable") || Code.is(to, "java.lang.Number") && Code.isNumber(from) && !from.getName().equals("char");
  }
  private static boolean widens(String from, String to) { List<String> order = List.of("byte", "short", "int", "long", "float", "double"); return from.equals(to) || (from.equals("char") ? order.indexOf(to) >= 2 : order.contains(from) && order.indexOf(from) <= order.indexOf(to)); }

  // ---- lambdas and method references as arguments
  /** What a function looks like from outside: how many parameters it can have, whether their types are written, whether it can give nothing or something, and what. */
  record Shape(IntPredicate takes, boolean typed, boolean empty, boolean gives, ITypeBinding result) {
    // Before the types of its parameters are known nobody knows that a call in a lambda gives nothing.
    static Shape of(int takes, boolean typed, Expression e) { e = Code.bare(e); ITypeBinding t = Code.type(e); typed |= takes == 0; return new Shape(n -> n == takes, typed, Common.isStatement(e), !typed || !Code.isPrimitive(t, "void"), t); }
    static Shape of(int takes, boolean typed, Block b) { List<Expression> all = results(b); return new Shape(n -> n == takes, typed || takes == 0, all.stream().allMatch(e -> e == null), (isEndless(b) || Code.leaves(b)) && !all.contains(null), all.isEmpty() || all.get(0) == null ? null : Code.type(all.get(0))); }
  }
  private static boolean isEndless(Block b) { List<Statement> all = Code.list(b); return !all.isEmpty() && all.get(all.size() - 1) instanceof WhileStatement w && Boolean.TRUE.equals(Code.truth(w.getExpression())); }
  /** What a body gives, one for each "return". Null stands for a "return" without a value. */
  static List<Expression> results(ASTNode body) {
    List<Expression> all = new ArrayList<>(); if (body instanceof Expression e) { all.add(e); return all; }
    body.accept(new ASTVisitor() {
      @Override public boolean visit(ReturnStatement n) { all.add(n.getExpression()); return true; }
      @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(TypeDeclaration n) { return false; }
    });
    return all;
  }
  /** Whether a method takes a subtype of what the other one takes, so that Java chooses it. */
  private static boolean isNarrower(IMethodBinding m, IMethodBinding than) {
    ITypeBinding[] a = m.getParameterTypes(), b = than.getParameterTypes(); if (a.length != b.length || m.isVarargs() || than.isVarargs() || m.getTypeParameters().length + than.getTypeParameters().length > 0) return false; for (int i = 0; i < a.length; i++) if (!a[i].isSubTypeCompatible(b[i])) return false; return true;
  }
  /** Whether a call still means the same method when an argument is a function of this shape. */
  static boolean isStill(ASTNode argument, Shape shape) {
    ASTNode at = Code.outmost(argument), call = at.getParent(); List<?> given = arguments(call); int number = given.indexOf(at); if (number < 0) return true; IMethodBinding m = meant(call); if (m == null) return false; List<IMethodBinding> fits = new ArrayList<>(); IMethodBinding own = null;
    for (IMethodBinding one : all(call, m)) for (int phase = 2; phase < 4; phase++) {
      if (!fits(one, given, at, null, phase)) continue; IMethodBinding single = Code.single(type(one, number, phase)); if (single == null) continue; if (!shape.takes.test(single.getParameterTypes().length) || !(Code.isPrimitive(single.getReturnType(), "void") ? shape.empty : shape.gives)) break; if (one.isEqualTo(m)) own = single; else if (!isNarrower(m, one)) fits.add(single); break;
    }
    if (own == null) return Code.single(m.getParameterTypes()[Math.min(number, m.getParameterTypes().length - 1)]) == null && !m.isVarargs(); if (fits.isEmpty()) return true; if (!shape.typed) return false; boolean empty = Code.isPrimitive(own.getReturnType(), "void");
    // A function that gives something goes before one that gives nothing.
    for (IMethodBinding other : fits) {
      ITypeBinding to = other.getReturnType(); if (Code.isPrimitive(to, "void")) { if (empty) return false; continue; } if (shape.result != null && !to.isTypeVariable() && !fits(shape.result, to, true)) continue;
      if (empty || shape.result == null || own.getReturnType().isPrimitive() != shape.result.isPrimitive() || to.isPrimitive() == own.getReturnType().isPrimitive()) return false;
    }
    return true;
  }

  // ---- the type of a lambda that takes the place of an object
  static final int KNOWN = 0, CAST = 1, LOOSE = 2;
  /** Whether the type of a new object has to be written in front of a lambda: never, always, or because the place doesn't ask for a function at all. */
  static int need(ClassInstanceCreation made, ITypeBinding type, List<Expression> results) {
    ASTNode at = place(made), up = at.getParent(); if (up instanceof CastExpression c) return type.isEqualTo(Code.type(c)) ? KNOWN : CAST;
    ITypeBinding to = up instanceof VariableDeclaration ? Code.declaredType(up) : up instanceof Assignment a ? Code.type(a.getLeftHandSide()) : up instanceof ReturnStatement && Code.body(up) instanceof MethodDeclaration ? ExpressionText.result(up) : up instanceof ArrayInitializer a && a.resolveTypeBinding() != null ? a.resolveTypeBinding().getComponentType() : null;
    if (to != null) return type.isEqualTo(to) ? KNOWN : Code.single(to) == null ? LOOSE : CAST; if (!arguments(up).contains(at)) return CAST; to = ExpressionText.parameter(up, at); if (to == null || isBound(up, at, type)) return KNOWN; return Code.single(to) != null && isFunctionOf(to, type) && isInferred(up, at, type, results) ? KNOWN : CAST;
  }
  /** void run(T task) with T extends Runnable takes a function like any Runnable. */
  private static boolean isBound(ASTNode call, ASTNode argument, ITypeBinding type) {
    IMethodBinding m = meant(call); int number = arguments(call).indexOf(argument); if (m == null || m.isVarargs() || number >= m.getParameterTypes().length) return false; ITypeBinding to = m.getParameterTypes()[number]; return to.isTypeVariable() && to.getTypeBounds().length == 1 && isFunctionOf(to.getTypeBounds()[0], type);
  }
  /** Whether nothing but a function says what a type parameter of the call around it is. */
  static boolean isAlone(ASTNode function) {
    ASTNode at = Code.outmost(function), up = at.getParent(); IMethodBinding m = meant(up); List<?> given = arguments(up); int number = given.indexOf(at); if (m == null || m.isVarargs() || number < 0 || isWanted(up) || up instanceof MethodInvocation i && !i.typeArguments().isEmpty()) return false; ITypeBinding[] all = m.getParameterTypes();
    for (ITypeBinding v : m.getTypeParameters()) { if (!mentions(all[number], v)) continue; boolean known = false; for (int k = 0; k < given.size(); k++) known |= k != number && !(Code.bare((Expression) given.get(k)) instanceof LambdaExpression) && mentions(all[k], v); if (!known) return true; } return false;
  }
  /** Whether the place says what a call with this function as an argument gives, or the call doesn't depend on it. */
  static boolean isResultTold(ASTNode function) {
    ASTNode at = place((Expression) function), up = at.getParent(); IMethodBinding m = meant(up); int number = arguments(up).indexOf(at); if (m == null || number < 0 || up instanceof MethodInvocation i && !i.typeArguments().isEmpty()) return true; ITypeBinding[] all = m.getParameterTypes(); ITypeBinding to = all[Math.min(number, all.length - 1)];
    List<ITypeBinding> open = variables(m, Common.isDiamond(up)).stream().filter(v -> mentions(to, v)).toList(); if (open.isEmpty()) return true; if (!open.stream().allMatch(v -> isTold(up, m, v))) return false; ASTNode whole = place((Expression) up); ITypeBinding asked = arguments(whole.getParent()).contains(whole) ? ExpressionText.parameter(whole.getParent(), whole) : Code.wanted((Expression) whole); return asked == null || asked.isParameterizedType();
  }
  /** Whether a lambda that names the types of its parameters is still the same function when a method reference stands for it. takes: what the method takes, null when the reference doesn't tell. */
  static boolean isKept(LambdaExpression n, List<ITypeBinding> written, List<ITypeBinding> takes) {
    ASTNode at = place(n), up = at.getParent(); IMethodBinding m = meant(up); List<?> given = arguments(up); int number = given.indexOf(at), last; if (m == null || number < 0 || (last = m.getParameterTypes().length - 1) < 0) return true; ITypeBinding[] all = m.getParameterTypes(); boolean spread = m.isVarargs() && number >= last;
    IMethodBinding now = Code.single(ExpressionText.parameter(up, at)), before = Code.single(spread ? all[last].getComponentType() : all[number]); if (now == null || before == null) return true;
    for (int i = 0; i < written.size(); i++) {
      ITypeBinding own = written.get(i), asked = before.getParameterTypes()[i]; if (!now.getParameterTypes()[i].getErasure().isEqualTo(own.getErasure())) return false; if (up instanceof MethodInvocation call && !call.typeArguments().isEmpty() || (takes == null ? asked.getErasure().isEqualTo(own) : isSame(takes.get(i), own))) continue;
      for (ITypeBinding v : variables(m, Common.isDiamond(up))) if (mentions(asked, v)) { boolean known = isTold(up, m, v); for (int k = 0; k < given.size(); k++) known |= k != number && !(Code.bare((Expression) given.get(k)) instanceof LambdaExpression) && mentions(all[Math.min(k, last)], v); if (!known) return false; }
    }
    return true;
  }
  /** Whether the place of a call says what one of the type parameters of its method is. */
  private static boolean isTold(ASTNode call, IMethodBinding m, ITypeBinding v) {
    ITypeBinding back = m.isConstructor() ? m.getDeclaringClass().getTypeDeclaration() : m.getReturnType(); if (!isWanted(call) || !m.isConstructor() && !mentions(back, v)) return false; ASTNode at = place((Expression) call), up = at.getParent(); IMethodBinding outer = meant(up); int number = arguments(up).indexOf(at); if (outer == null || number < 0) return true;
    // An argument of another call: that one may not know its own type parameters yet.
    ITypeBinding[] all = outer.getParameterTypes(); ITypeBinding to = all[Math.min(number, all.length - 1)]; if (outer.isVarargs() && number >= all.length - 1) to = to.getComponentType(); List<ITypeBinding> open = variables(outer, Common.isDiamond(up)); if (open.stream().anyMatch(to::isEqualTo)) return false;
    ITypeBinding[] own = m.isConstructor() ? back.getTypeParameters() : back.getTypeArguments(), asked = to.getTypeArguments(); if (own.length != asked.length || !back.getErasure().isEqualTo(to.getErasure())) return true; for (int i = 0; i < own.length; i++) { ITypeBinding one = asked[i]; if (mentions(own[i], v) && open.stream().noneMatch(o -> mentions(one, o))) return true; } return false;
  }
  /** Where a value ends up: around its parentheses and the conditions that choose it. */
  private static ASTNode place(Expression e) { ASTNode at = Code.outmost(e); while (at.getParent() instanceof ConditionalExpression c && c.getExpression() != at) at = Code.outmost(c); return at; }
  /** Consumer<? super String> takes a function like Consumer<String>. */
  private static boolean isFunctionOf(ITypeBinding to, ITypeBinding type) {
    if (!to.getErasure().isEqualTo(type.getErasure())) return false; ITypeBinding[] a = to.getTypeArguments(), b = type.getTypeArguments(); if (a.length != b.length) return false;
    for (int i = 0; i < a.length; i++) {
      ITypeBinding one = a[i].isCapture() ? a[i].getWildcard() : a[i]; if (one == null) return false; if (one.isWildcardType() && one.getBound() == null) { if (!Code.is(b[i], "java.lang.Object")) return false; continue; }
      if (!(one.isWildcardType() ? one.getBound() : one).isEqualTo(b[i])) return false;
    }
    return true;
  }
  /** Whether the type parameters of a call come out the same without the type of the object. */
  private static boolean isInferred(ASTNode call, ASTNode argument, ITypeBinding type, List<Expression> results) {
    IMethodBinding m = meant(call); if (m == null || call instanceof MethodInvocation i && !i.typeArguments().isEmpty()) return true; boolean diamond = Common.isDiamond(call); List<?> given = arguments(call); int number = given.indexOf(argument), count = m.getParameterTypes().length; if (count == 0) return true;
    ITypeBinding to = type(m, number, number < count - 1 || !m.isVarargs() ? 2 : 3); ITypeBinding[] asked = to.getTypeArguments(), own = to.getTypeDeclaration().getTypeParameters(), args = type.getTypeArguments(); IMethodBinding single = Code.single(to.getTypeDeclaration()); if (single == null || asked.length != own.length || asked.length != args.length) return true;
    for (int i = 0; i < asked.length; i++) for (ITypeBinding v : variables(m, diamond)) {
      if (!mentions(asked[i], v)) continue; boolean known = false;
      for (int k = 0; k < given.size(); k++) if (k != number && !(Code.bare((Expression) given.get(k)) instanceof LambdaExpression) && mentions(m.getParameterTypes()[Math.min(k, count - 1)], v)) { known = true; if (m.getParameterTypes()[Math.min(k, count - 1)].isEqualTo(v) && !isSame(Code.type((Expression) given.get(k)), args[i])) return false; }
      ITypeBinding back = m.isConstructor() ? m.getDeclaringClass() : m.getReturnType(); if (known || isWanted(call) && (m.isConstructor() || !back.isEqualTo(v) && mentions(back, v))) continue; for (ITypeBinding in : single.getParameterTypes()) if (mentions(in, own[i])) return false;
      if (results.isEmpty()) return false; for (Expression e : results) if (!isSame(Code.type(e), args[i])) return false;
    }
    return true;
  }
  /** Whether a value of this type is, as an object, exactly of the other one. */
  private static boolean isSame(ITypeBinding t, ITypeBinding wanted) { return t != null && !t.isNullType() && (t.isPrimitive() ? ("java.lang." + Code.boxed(t)).equals(wanted.getQualifiedName()) : t.isEqualTo(wanted)); }
  private static List<ITypeBinding> variables(IMethodBinding m, boolean diamond) { List<ITypeBinding> all = new ArrayList<>(List.of(m.getTypeParameters())); if (diamond) all.addAll(List.of(m.getDeclaringClass().getTypeDeclaration().getTypeParameters())); return all; }
  private static boolean mentions(ITypeBinding t, ITypeBinding v) {
    if (t == null) return false; if (t.isEqualTo(v)) return true; if (t.isWildcardType()) return mentions(t.getBound(), v); if (t.isArray()) return mentions(t.getElementType(), v); for (ITypeBinding one : t.getTypeArguments()) if (mentions(one, v)) return true; return false;
  }
  /** Whether something around a call says what type it wants. */
  private static boolean isWanted(ASTNode call) {
    if (!(call instanceof Expression e)) return false; ASTNode at = place(e), up = at.getParent();
    return up instanceof VariableDeclaration v ? !ExpressionText.isVar(v) : up instanceof Assignment || up instanceof ReturnStatement || up instanceof ArrayInitializer || up instanceof LambdaExpression || arguments(up).contains(at);
  }
}
