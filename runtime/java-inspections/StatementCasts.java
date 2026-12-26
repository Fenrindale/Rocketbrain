import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** A value in the place of the variable that held it. The variable may have had a wider type, and then the place could mean something else. */
final class StatementCasts {
  private final Report r; private final StatementText t;
  StatementCasts(StatementText text) { t = text; r = text.r; }

  /** The value of a variable as one of its places has to write it. */
  String code(VariableDeclarationFragment f, IVariableBinding v, Expression use) {
    Expression whole = f.getInitializer(), value = Code.bare(whole); ITypeBinding to = v.getType(), given = Code.type(value), wanted = wanted(use); String code = r.text(whole);
    if (value instanceof ArrayInitializer) return "new " + (f.getParent() instanceof VariableDeclarationStatement s && !s.getType().isVar() ? r.text(s.getType()) : t.type(to, use)) + "[]".repeat(f.getExtraDimensions()) + code;
    if (to.isAnonymous() || given == null) return code; if (isOpen(value)) return isLike(wanted, to) ? code : typed(value, "(" + t.type(to, use) + ") ");
    if (given.isPrimitive() && !to.isPrimitive() ? Code.isBox(to) && !Code.boxed(given).equals(to.getName()) && !to.isEqualTo(wanted) : !given.isEqualTo(to) && isCast(use, given, to, wanted)) code = "(" + (given.isPrimitive() && !to.isPrimitive() ? Common.unboxed(to) : t.type(to, use)) + ") " + (Intentions.rank(value) < 14 ? "(" + r.text(value) + ")" : code);
    else if (value == whole && (wanted == null || !wanted.isParameterizedType() || List.of(wanted.getTypeArguments()).stream().anyMatch(ITypeBinding::isWildcardType))) code = told(value, code, use);
    return code.equals(r.text(whole)) && Intentions.rank(whole instanceof ParenthesizedExpression ? null : value) >= least(use) || whole instanceof ParenthesizedExpression && code.equals(r.text(whole)) || !code.startsWith("(") && least(use) < 16 || least(use) < 15 ? code : "(" + code + ")";
  }
  /** How tightly a value has to hold in its place: before a dot or an index a cast needs parentheses. */
  private static int least(Expression use) {
    if (use.getParent() instanceof ParenthesizedExpression) return 0; StructuralPropertyDescriptor role = use.getLocationInParent();
    return role == MethodInvocation.EXPRESSION_PROPERTY || role == FieldAccess.EXPRESSION_PROPERTY || role == QualifiedName.QUALIFIER_PROPERTY || role == ArrayAccess.ARRAY_PROPERTY || role == ExpressionMethodReference.EXPRESSION_PROPERTY || role == ClassInstanceCreation.EXPRESSION_PROPERTY ? 16 : 0;
  }
  /** A lambda gets its type from its place, also as a branch of a choice. */
  private static boolean isOpen(Expression e) { e = Code.bare(e); return e instanceof LambdaExpression || e instanceof MethodReference || e instanceof ConditionalExpression c && (isOpen(c.getThenExpression()) || isOpen(c.getElseExpression())); }
  /** A lambda with its type in front. In a choice a cast has to stand at the branch, as the whole one passes no type on. */
  private String typed(Expression value, String cast) { if (!(value instanceof ConditionalExpression)) return cast + r.text(value); List<Report.Edit> casts = new ArrayList<>(); branches(value, cast, casts); return t.edited(value.getStartPosition(), Code.end(value), casts); }
  private static void branches(Expression e, String cast, List<Report.Edit> casts) { e = Code.bare(e); if (e instanceof ConditionalExpression c) { branches(c.getThenExpression(), cast, casts); branches(c.getElseExpression(), cast, casts); } else if (isOpen(e)) casts.add(new Report.Edit(e.getStartPosition(), e.getStartPosition(), cast)); }
  /** Whether a lambda takes and gives the same in both types. */
  private static boolean isLike(ITypeBinding wanted, ITypeBinding to) {
    if (wanted == null || !Code.name(wanted).equals(Code.name(to))) return false; ITypeBinding[] a = wanted.getTypeArguments(), b = to.getTypeArguments(); if (a.length != b.length) return false;
    for (int i = 0; i < a.length; i++) { String one = a[i].isWildcardType() ? a[i].getBound() == null ? "java.lang.Object" : a[i].getBound().getQualifiedName() : a[i].getQualifiedName(), other = b[i].isWildcardType() ? b[i].getBound() == null ? "java.lang.Object" : b[i].getBound().getQualifiedName() : b[i].getQualifiedName(); if (!one.equals(other)) return false; } return true;
  }
  /** Whether a decimal type can't hold every value of a whole one. */
  private static boolean isRounded(ITypeBinding given, ITypeBinding to) { return Code.isPrimitive(to, "float") && (Code.isPrimitive(given, "int") || Code.isPrimitive(given, "long")) || Code.isPrimitive(to, "double") && Code.isPrimitive(given, "long"); }
  /** The type that a place gives to a value: null where it takes any, as after "var". */
  private static ITypeBinding wanted(Expression use) {
    ASTNode at = Code.outmost(use), up = at.getParent(); if (up instanceof Assignment a && a.getRightHandSide() == at) return Code.type(a.getLeftHandSide()); if (up instanceof SynchronizedStatement || up instanceof ThrowStatement) return Code.type(use); return Code.wanted(use);
  }

  private boolean isCast(Expression use, ITypeBinding given, ITypeBinding to, ITypeBinding wanted) {
    ASTNode at = Code.outmost(use), up = at.getParent(); boolean number = to.isPrimitive() && given.isPrimitive();
    if (up instanceof VariableDeclaration || up instanceof Assignment || up instanceof ReturnStatement) return number ? !to.isEqualTo(wanted) || isRounded(given, to) : wanted == null; if (up instanceof YieldStatement || up instanceof ThrowStatement) return number;
    ITypeBinding parameter = parameter(at); if (parameter != null) return number ? !parameter.isPrimitive() || Code.isFloating(to) && !to.isEqualTo(parameter) : false; if (arguments(up).contains(at)) return number || isSpread(at, given) || isInner(up, at);
    if (up instanceof ArrayAccess a && a.getIndex() == at) return false; if (number || up instanceof LambdaExpression) return true;
    // Which patterns a switch may have, and whether they are all, depends on the type.
    List<?> branches = up instanceof SwitchStatement s ? s.statements() : up instanceof SwitchExpression s ? s.statements() : List.of(); for (Object item : branches) if (item instanceof SwitchCase c) for (Object label : c.expressions()) if (label instanceof Pattern) return true;
    if (up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS)) { ITypeBinding other = Code.type(i.getLeftOperand() == at ? i.getRightOperand() : i.getLeftOperand()); return other != null && !given.isCastCompatible(other); }
    if (up instanceof MethodInvocation m && m.getExpression() == at) return isOther(m, given, to);
    SimpleName field = up instanceof FieldAccess x ? x.getName() : up instanceof QualifiedName x ? x.getName() : null; return field != null && field.resolveBinding() instanceof IVariableBinding b && b.getDeclaringClass() != null && !b.getDeclaringClass().getErasure().isEqualTo(holder(given, b.getName()));
  }
  /** The class that a field of an object comes from. */
  private static ITypeBinding holder(ITypeBinding t, String name) { for (ITypeBinding in = t; in != null; in = in.getSuperclass()) for (IVariableBinding f : in.getErasure().getDeclaredFields()) if (f.getName().equals(name)) return in.getErasure(); return null; }

  // ---- arguments
  private static List<?> arguments(ASTNode call) { return call instanceof MethodInvocation m ? m.arguments() : call instanceof ClassInstanceCreation c ? c.arguments() : call instanceof SuperMethodInvocation s ? s.arguments() : call instanceof ConstructorInvocation c ? c.arguments() : call instanceof SuperConstructorInvocation s ? s.arguments() : call instanceof EnumConstantDeclaration e ? e.arguments() : List.of(); }
  /** The parameter that takes an argument, where it takes only this one and its type is a certain one. */
  private static ITypeBinding parameter(ASTNode at) {
    int i = arguments(at.getParent()).indexOf(at); IMethodBinding m = i < 0 ? null : Code.method(at.getParent()); if (m == null) return null; ITypeBinding[] all = m.getParameterTypes(); return i >= all.length || m.isVarargs() && i == all.length - 1 || all[i].isTypeVariable() ? null : all[i];
  }
  /** Whether an array would give its parts to a method with "...", where a wider type gave it as one. */
  private static boolean isSpread(ASTNode at, ITypeBinding given) { IMethodBinding m = Code.method(at.getParent()); return given.isArray() && m != null && m.isVarargs() && arguments(at.getParent()).indexOf(at) == m.getParameterTypes().length - 1; }
  /** Whether a value chooses the type of a call that is itself an argument: nothing else says it there. */
  private static boolean isInner(ASTNode call, ASTNode at) { IMethodBinding m = Code.method(call); int i = arguments(call).indexOf(at); if (m == null || !(call instanceof Expression e) || !Code.isUsed(e)) return false; ITypeBinding[] all = m.getParameterTypes(); ITypeBinding own = i < all.length ? all[i] : null; return (own == null || own.isTypeVariable() || own.isArray() && own.getElementType().isTypeVariable()) && wanted(e) == null; }

  /** Whether the place would no longer mean the same: another method would take the value, or it can't be asked for the type any more. */
  boolean isAnother(Expression use, ITypeBinding given) {
    ASTNode at = Code.outmost(use), up = at.getParent(); if (up instanceof InstanceofExpression i) return !given.isPrimitive() && !isCastable(given, i.getRightOperand().resolveBinding()); if (up instanceof CastExpression c) return !given.isPrimitive() && !isCastable(given, Code.type(c));
    List<?> arguments = arguments(up); int i = arguments.indexOf(at); if (i < 0) return false; IMethodBinding own = Code.method(up); if (own == null) return true;
    ITypeBinding in = up instanceof MethodInvocation m && m.getExpression() != null ? Code.type(m.getExpression()) : up instanceof MethodInvocation ? around(up, own) : own.getDeclaringClass(); boolean loose = !isTaken(own, arguments, -1, null, false);
    for (IMethodBinding other : methods(in, own)) if (!isSame(own, other) && isTaken(other, arguments, i, given, loose) && !isTaken(other, arguments, -1, null, loose)) return true; return false;
  }
  private static boolean isCastable(ITypeBinding given, ITypeBinding to) { return to == null || given.isCastCompatible(to); }
  /** The class around a call without an object that has the method. */
  private static ITypeBinding around(ASTNode call, IMethodBinding m) { for (ASTNode up = call; up != null; up = up.getParent()) { ITypeBinding in = up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : null; if (in != null && in.isSubTypeCompatible(m.getDeclaringClass().getErasure())) return in; } return m.getDeclaringClass(); }
  /** Whether a wider object had another method to choose from: the narrow one has more of them. */
  private static boolean isOther(MethodInvocation m, ITypeBinding given, ITypeBinding to) {
    IMethodBinding own = Code.method(m); if (own == null) return true; List<IMethodBinding> before = methods(to, own); for (IMethodBinding other : methods(given, own)) if (!isSame(own, other) && before.stream().noneMatch(x -> isSame(x, other)) && isTaken(other, m.arguments(), -1, null, true)) return true; return false;
  }
  private static boolean isSame(IMethodBinding a, IMethodBinding b) { ITypeBinding[] x = a.getMethodDeclaration().getParameterTypes(), y = b.getMethodDeclaration().getParameterTypes(); if (x.length != y.length) return false; if (a.getMethodDeclaration().isEqualTo(b.getMethodDeclaration()) || a.overrides(b) || b.overrides(a)) return true; for (int i = 0; i < x.length; i++) if (!x[i].getErasure().isEqualTo(y[i].getErasure())) return false; return true; }
  /** The methods of a type with the same name. */
  private static List<IMethodBinding> methods(ITypeBinding in, IMethodBinding own) { List<IMethodBinding> all = new ArrayList<>(); add(all, in, own, 0); return all; }
  private static void add(List<IMethodBinding> all, ITypeBinding in, IMethodBinding own, int depth) {
    if (in == null || depth > 30) return; for (IMethodBinding m : in.getErasure().getDeclaredMethods()) if (m.isConstructor() == own.isConstructor() && m.getName().equals(own.getName())) all.add(m.getMethodDeclaration()); if (own.isConstructor()) return;
    add(all, in.getSuperclass(), own, depth + 1); for (ITypeBinding up : in.getInterfaces()) add(all, up, own, depth + 1);
  }
  /** Whether a method takes these arguments, where one may have another type. "Loose" also takes a number for its object. */
  private static boolean isTaken(IMethodBinding m, List<?> arguments, int changed, ITypeBinding type, boolean loose) {
    ITypeBinding[] all = m.getMethodDeclaration().getParameterTypes(); if (all.length != arguments.size()) return false;
    for (int i = 0; i < all.length; i++) { ITypeBinding from = i == changed ? type : Code.type((Expression) arguments.get(i)), to = all[i].getErasure(); if (from == null) return false; if (from.isNullType() ? to.isPrimitive() : !loose && from.isPrimitive() != to.isPrimitive() || !(from.isPrimitive() ? from : from.getErasure()).isAssignmentCompatible(to)) return false; } return true;
  }

  // ---- types that the variable told
  /** A call or "new X<>()" whose types came from the variable says them itself where the new place doesn't. */
  private String told(Expression value, String code, ASTNode place) {
    if (value instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty()) {
      ITypeBinding own = Code.type(c); if (own != null && c.getAnonymousClassDeclaration() != null) own = own.getInterfaces().length > 0 ? own.getInterfaces()[0] : own.getSuperclass(); if (own == null || !own.isParameterizedType() || !isLost(own.getErasure().getTypeDeclaration().getTypeParameters(), own.getTypeArguments(), c.resolveConstructorBinding(), c.arguments(), true)) return code;
      String all = list(own.getTypeArguments(), place); int open = t.find('<', Code.end(p.getType())); return all == null ? code : r.text(value.getStartPosition(), open) + "<" + all + r.text(t.find('>', open), Code.end(value));
    }
    if (value instanceof MethodInvocation m && m.typeArguments().isEmpty() && m.resolveMethodBinding() != null && m.resolveMethodBinding().isParameterizedMethod()) {
      IMethodBinding own = m.resolveMethodBinding(); if (!isLost(own.getMethodDeclaration().getTypeParameters(), own.getTypeArguments(), own, m.arguments(), false)) return code; String all = list(own.getTypeArguments(), place); if (all == null) return code;
      String on = m.getExpression() == null ? Modifier.isStatic(own.getModifiers()) ? t.type(own.getDeclaringClass().getErasure(), place) + "." : around(m, own).isEqualTo(Common.owner(m)) ? "this." : null : ""; return on == null ? code : on + r.text(value.getStartPosition(), m.getName().getStartPosition()) + "<" + all + ">" + r.text(m.getName().getStartPosition(), Code.end(value));
    }
    return code;
  }
  private String list(ITypeBinding[] all, ASTNode place) { List<String> names = new ArrayList<>(); for (ITypeBinding one : all) { if (one.isCapture() || one.isWildcardType() || one.isIntersectionType() || one.isNullType() || one.isAnonymous()) return null; names.add(t.type(one, place)); } return String.join(", ", names); }
  /** Whether the arguments alone would give other types. */
  private static boolean isLost(ITypeBinding[] names, ITypeBinding[] types, IMethodBinding m, List<?> arguments, boolean made) {
    if (m == null || names.length != types.length) return false; ITypeBinding[] all = m.getMethodDeclaration().getParameterTypes();
    for (int i = 0; i < names.length; i++) {
      boolean asked = false, told = false; for (int k = 0; k < arguments.size(); k++) {
        ITypeBinding to = all.length == 0 ? null : all[Math.min(k, all.length - 1)]; if (to == null) continue; if (m.isVarargs() && k >= all.length - 1 && to.isArray()) to = to.getComponentType(); Expression e = (Expression) arguments.get(k); ITypeBinding from = Code.type(e); if (!mentions(to, names[i]) || from == null) continue; asked = true;
        if (e instanceof LambdaExpression || e instanceof MethodReference) { told = !made; continue; } if (e instanceof MethodInvocation x && x.arguments().isEmpty() && x.resolveMethodBinding() != null && x.resolveMethodBinding().isParameterizedMethod()) continue;
        ITypeBinding found = to.isEqualTo(names[i]) ? from : part(from, to, names[i], 0); told = true; if (found == null) continue; String own = found.isPrimitive() ? "java.lang." + Code.boxed(found) : found.getQualifiedName(); if (!own.equals(types[i].getQualifiedName())) return true;
      }
      if (!asked ? !types[i].getQualifiedName().equals("java.lang.Object") : !told && made) return true;
    }
    return false;
  }
  private static boolean mentions(ITypeBinding in, ITypeBinding name) { if (in.isEqualTo(name)) return true; if (in.isArray()) return mentions(in.getElementType(), name); if (in.isWildcardType()) return in.getBound() != null && mentions(in.getBound(), name); for (ITypeBinding one : in.getTypeArguments()) if (mentions(one, name)) return true; return false; }
  /** What a type says for the name in "Collection<? extends E>". */
  private static ITypeBinding part(ITypeBinding from, ITypeBinding to, ITypeBinding name, int depth) {
    if (from == null || depth > 30) return null; if (from.getErasure().isEqualTo(to.getErasure())) { ITypeBinding[] own = from.getTypeArguments(), asked = to.getTypeArguments(); for (int i = 0; i < own.length && i < asked.length; i++) if (asked[i].isEqualTo(name) || asked[i].isWildcardType() && name.isEqualTo(asked[i].getBound())) return own[i]; return null; }
    ITypeBinding found = part(from.getSuperclass(), to, name, depth + 1); for (ITypeBinding up : from.getInterfaces()) if (found == null) found = part(up, to, name, depth + 1); return found;
  }
}
