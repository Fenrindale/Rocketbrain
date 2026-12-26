import java.util.List;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;

/** The short way to write a function that only hands its parameters on: String::trim instead of s -> s.trim(). */
final class ExpressionReferences {
  /** safe: what stands in front of the "::" gives the same whether it is asked once or each time. */
  record Short(String text, boolean safe) {}
  /** One parameter: its type and what stands for it in the code. */
  record Taken(ITypeBinding type, Predicate<Expression> is) {
    static Taken of(IVariableBinding v) { return new Taken(v.getType(), e -> e instanceof SimpleName s && v.isEqualTo(s.resolveBinding())); }
    boolean isIn(ASTNode code) { boolean[] found = { false }; code.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof Expression e && is.test(e); } }); return found[0]; }
  }
  private final Report r;
  ExpressionReferences(Report report) { r = report; }

  /** Whether a parameter has an annotation, which would get lost. */
  static boolean isNoted(List<?> parameters) { for (Object p : parameters) if (p instanceof SingleVariableDeclaration v) for (Object item : v.modifiers()) if (item instanceof Annotation) return true; return false; }
  /** The reference for a function with these parameters that does nothing but call a method, a constructor or make an array. */
  Short of(Expression body, List<IVariableBinding> all, ASTNode at) { return body == null || all.stream().anyMatch(java.util.Objects::isNull) ? null : with(body, all.stream().map(Taken::of).toList(), at); }
  Short with(Expression body, List<Taken> all, ASTNode at) {
    body = Code.bare(body);
    if (body instanceof ClassInstanceCreation c) return c.getExpression() == null && c.getAnonymousClassDeclaration() == null && c.resolveConstructorBinding() != null && !isLost(c) && isList(c.arguments(), all, 0) ? new Short(written(c.getType()) + "::new", true) : null;
    if (body instanceof ArrayCreation a) return a.getInitializer() == null && a.dimensions().size() == 1 && isList(a.dimensions(), all, 0) ? new Short(written(a.getType().getElementType()) + "[]".repeat(a.getType().getDimensions()) + "::new", true) : null;
    if (body instanceof SuperMethodInvocation s) return s.typeArguments().isEmpty() && isList(s.arguments(), all, 0) ? new Short((s.getQualifier() == null ? "" : r.text(s.getQualifier()) + ".") + "super::" + s.getName(), true) : null;
    if (!(body instanceof MethodInvocation call) || call.resolveMethodBinding() == null) return null; IMethodBinding m = call.resolveMethodBinding(); Expression on = call.getExpression(); ITypeBinding in = m.getDeclaringClass().getErasure();
    String name = "::" + (call.typeArguments().isEmpty() ? "" : "<" + r.text(((ASTNode) call.typeArguments().get(0)).getStartPosition(), Code.end((ASTNode) call.typeArguments().get(call.typeArguments().size() - 1))) + ">") + call.getName();
    if (Modifier.isStatic(m.getModifiers())) return !isList(call.arguments(), all, 0) || on != null && !(on instanceof Name of && of.resolveBinding() instanceof ITypeBinding) || hasTwin(in, m.getName(), all, true) ? null : new Short((on instanceof Name n && n.resolveBinding() instanceof ITypeBinding ? written(n) : name(in, at)) + name, true);
    if (!all.isEmpty() && on != null && all.get(0).is.test(Code.bare(on)) && isList(call.arguments(), all, 1)) { String owner = owner(m, all, at); return owner == null ? null : new Short(owner + name, true); }
    if (!isList(call.arguments(), all, 0) || on != null && all.stream().anyMatch(one -> one.isIn(on))) return null; if (on != null) return new Short(r.text(on) + name, isSafe(on));
    ITypeBinding here = around(at); if (here == null) return null; if (here.isSubTypeCompatible(in)) return new Short("this" + name, true); if (here.isAnonymous()) return null; while (here != null && !here.isSubTypeCompatible(in)) here = here.getDeclaringClass(); return here == null || here.isAnonymous() ? null : new Short(here.getErasure().getName() + ".this" + name, true);
  }
  /** A class whose objects belong to an object of the class around it. */
  private static boolean isInner(ITypeBinding t) { return t.isMember() && !Modifier.isStatic(t.getModifiers()) && !t.isInterface() && !t.isEnum() && !t.isRecord() && !t.getDeclaringClass().isInterface(); }
  /** An inner class that has no constructor of its own can't be named by "::new" where something around is static, nor one of a generic class whose object the lambda's own type would have to tell. */
  private static boolean isLost(ClassInstanceCreation c) {
    ITypeBinding t = Code.type(c); if (t == null || !isInner(t)) return false; if (c.resolveConstructorBinding().isDefaultConstructor() && isStaticAround(c)) return true; ITypeBinding around = t.getErasure().getDeclaringClass(); if (!around.getErasure().isGenericType() || !(Code.around(c, LambdaExpression.class) instanceof LambdaExpression function)) return false;
    if (c.getType().isParameterizedType()) { if (function.resolveMethodBinding() == null || !function.resolveMethodBinding().getReturnType().isParameterizedType()) return false; for (ASTNode at = c; at != null; at = at.getParent()) if (at instanceof AbstractTypeDeclaration in && in.resolveBinding().getErasure().isEqualTo(around.getErasure())) return false; return true; }
    ASTNode at = function; while (at.getParent() instanceof LambdaExpression || at.getParent() instanceof ParenthesizedExpression || at.getParent() instanceof ConditionalExpression) at = at.getParent();
    return at.getParent() instanceof MethodInvocation call && call.typeArguments().isEmpty() && call.resolveMethodBinding() != null && call.resolveMethodBinding().getMethodDeclaration().isGenericMethod() || at.getParent() instanceof ClassInstanceCreation made && made.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty();
  }
  private static boolean isStaticAround(ASTNode at) {
    for (; at != null; at = at.getParent()) if (at instanceof BodyDeclaration b && (Modifier.isStatic(b.getModifiers()) || b instanceof AbstractTypeDeclaration t && !t.isPackageMemberTypeDeclaration() && (!(t instanceof TypeDeclaration c) || c.isInterface() || t.getParent() instanceof TypeDeclaration up && up.isInterface()))) return true; return false;
  }
  /** What else a lambda can be: a question for null, a sum, a cast or a question for a type. */
  Short more(Expression body, List<IVariableBinding> given) {
    body = Code.bare(body); if (given.stream().anyMatch(java.util.Objects::isNull)) return null; List<Taken> all = given.stream().map(Taken::of).toList();
    if (body instanceof InfixExpression i && !i.hasExtendedOperands()) {
      boolean equal = i.getOperator() == InfixExpression.Operator.EQUALS; Expression a = i.getLeftOperand(), b = i.getRightOperand(); if ((equal || i.getOperator() == InfixExpression.Operator.NOT_EQUALS) && (Code.isNull(a) && isList(List.of(b), all, 0) || Code.isNull(b) && isList(List.of(a), all, 0))) return new Short("~java.util.Objects::" + (equal ? "isNull" : "nonNull"), true);
      ITypeBinding t = Code.type(i); return i.getOperator() == InfixExpression.Operator.PLUS && t != null && t.isPrimitive() && (isList(List.of(a, b), all, 0) || isList(List.of(b, a), all, 0)) ? new Short(Code.boxed(t) + "::sum", true) : null;
    }
    if (body instanceof CastExpression c && isList(List.of(c.getExpression()), all, 0) && isPlain(c.getType())) return new Short(r.text(c.getType()) + ".class::cast", false);
    return body instanceof InstanceofExpression i && isList(List.of(i.getLeftOperand()), all, 0) && isPlain(i.getRightOperand()) ? new Short(r.text(i.getRightOperand()) + ".class::isInstance", false) : null;
  }
  private static boolean isPlain(Type type) { ITypeBinding t = type.resolveBinding(); return t != null && !t.isPrimitive() && !t.isParameterizedType() && !t.isTypeVariable() && !t.isIntersectionType() && !type.isIntersectionType() && !(t.isArray() && (t.getElementType().isTypeVariable() || t.getElementType().isParameterizedType())); }
  /** Whether the expressions are the parameters, from one of them on, and nothing else. */
  private static boolean isList(List<?> given, List<Taken> all, int from) {
    if (given.size() != all.size() - from) return false; for (int i = 0; i < given.size(); i++) if (!all.get(i + from).is.test(Code.bare((Expression) given.get(i)))) return false; return true;
  }

  // ---- the name in front
  private String owner(IMethodBinding m, List<Taken> all, ASTNode at) {
    ITypeBinding from = all.get(0).type, in = m.getDeclaringClass().getErasure(); if (m.getName().equals("getClass") || from.isArray() && m.getName().equals("clone")) return name(from.getErasure(), at); if (!isOpen(in)) return null; if (!hasTwin(in, m.getName(), all, false)) return name(in, at);
    for (IMethodBinding up = Code.overridden(m); up != null; up = Code.overridden(up)) if (!hasTwin(up.getDeclaringClass().getErasure(), m.getName(), all, false)) return name(up.getDeclaringClass().getErasure(), at); return null;
  }
  private boolean isOpen(ITypeBinding in) { return Modifier.isPublic(in.getModifiers()) || in.isNested() || in.getPackage() == null || in.getPackage().getName().equals(r.unit.getPackage() == null ? "" : r.unit.getPackage().getName().getFullyQualifiedName()); }
  /** Integer::toString could mean toString() and toString(int). */
  private static boolean hasTwin(ITypeBinding in, String name, List<Taken> all, boolean isStatic) {
    if (isStatic && (all.isEmpty() || !all.get(0).type.getErasure().isSubTypeCompatible(in))) return false; int from = isStatic ? 1 : 0;
    for (ITypeBinding t = in; t != null; t = t.getSuperclass() == null ? null : t.getSuperclass().getErasure()) for (IMethodBinding m : t.getDeclaredMethods()) {
      ITypeBinding[] takes = m.getParameterTypes(); if (!m.getName().equals(name) || Modifier.isStatic(m.getModifiers()) == isStatic || takes.length != all.size() - from) continue; boolean fits = true; for (int i = 0; i < takes.length; i++) fits &= takes[i].isTypeVariable() || ExpressionTargets.fits(all.get(i + from).type, takes[i], true); if (fits) return true;
    }
    return false;
  }
  /** The name of a class as code at a place writes it. */
  String name(ITypeBinding t, ASTNode at) {
    if (t.isArray()) return name(t.getElementType(), at) + "[]".repeat(t.getDimensions()); t = t.getErasure(); String name = t.getName(), full = t.getQualifiedName(); if (t.isPrimitive() || t.isLocal() || t.isTypeVariable() || full.isEmpty()) return name; ITypeBinding in = t.getDeclaringClass();
    if (in == null) return t.getPackage() == null || t.getPackage().isUnnamed() || t.getPackage().getName().equals("java.lang") || !Character.isUpperCase(name.charAt(0)) ? name : "~" + full;
    for (Object item : r.unit.imports()) if (((ImportDeclaration) item).getName().getFullyQualifiedName().equals(((ImportDeclaration) item).isOnDemand() ? in.getErasure().getQualifiedName() : full)) return name;
    for (ITypeBinding here = around(at); here != null; here = here.getDeclaringClass()) if (here.getErasure().isEqualTo(t) || here.isSubTypeCompatible(in.getErasure())) return name; return name(in, at) + "." + name;
  }
  /** A type that the code names already, without what is said about its parameters and without its package. */
  private String written(ASTNode type) {
    ASTNode plain = type instanceof ParameterizedType p ? p.getType() : type; String text = r.text(plain); ITypeBinding t = plain instanceof Type a ? a.resolveBinding() : ((Name) plain).resolveTypeBinding(); if (t == null) return text; t = t.getErasure();
    return t.getDeclaringClass() == null && text.contains(".") && text.equals(t.getQualifiedName()) ? t.getPackage().getName().equals("java.lang") ? t.getName() : "~" + text : text;
  }
  static ITypeBinding around(ASTNode n) { for (ASTNode up = n; up != null; up = up.getParent()) { if (up instanceof AbstractTypeDeclaration t) return t.resolveBinding(); if (up instanceof AnonymousClassDeclaration a && a.getParent() != n) return a.resolveBinding(); } return null; }

  // ---- what may stand there
  private boolean isSafe(Expression e) {
    e = Code.bare(e); if (e instanceof ThisExpression || e instanceof TypeLiteral || e.resolveConstantExpressionValue() != null) return true; if (e instanceof InfixExpression i) return Common.operands(i).stream().allMatch(this::isSafe);
    if (e instanceof ConditionalExpression c) return isSafe(c.getExpression()) && (Code.isNull(c.getThenExpression()) || isSafe(c.getThenExpression())) && (Code.isNull(c.getElseExpression()) || isSafe(c.getElseExpression())); IVariableBinding v = Code.variable(e); if (v == null || !v.isField()) return v != null;
    if (!Modifier.isFinal(v.getModifiers()) || r.unit.findDeclaringNode(v.getKey()) instanceof VariableDeclarationFragment f && f.getInitializer() != null && Code.isNull(f.getInitializer())) return false;
    Expression on = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; return on == null || on instanceof Name n && n.resolveBinding() instanceof ITypeBinding || isSafe(on);
  }
}
