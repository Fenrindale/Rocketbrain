import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** getMethod("name") and its sisters: whether the class has such a member, and what the call of it is given. */
final class ClassReflection extends ASTVisitor {
  private static final String MEMBERS = "JavaReflectionMemberAccess"; private final Report r;
  ClassReflection(Report report) { r = report; }

  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = switch (n.getName().getIdentifier()) { case "getField", "getDeclaredField", "getMethod", "getDeclaredMethod", "getConstructor", "getDeclaredConstructor", "invoke", "newInstance" -> n.resolveMethodBinding(); default -> null; }; if (m == null || n.getExpression() == null) return true;
    if (r.on(MEMBERS) && Code.is(m.getDeclaringClass(), "java.lang.Class") && !ClassMirrors.isWrong(n.arguments(), n.getName().getIdentifier().endsWith("Constructor") ? 0 : 1)) looks(n, m.getName()); if (r.on("JavaReflectionInvocation") && (Code.is(m.getDeclaringClass(), "java.lang.reflect.Method") || Code.is(m.getDeclaringClass(), "java.lang.reflect.Constructor"))) calls(n); return true;
  }

  // ---- the member
  private void looks(MethodInvocation n, String how) {
    if (how.equals("newInstance")) return; ITypeBinding in = ClassMirrors.named(n.getExpression()); if (in == null || in.isPrimitive() || in.isArray() || in.isRecovered() || List.of(r.value("JavaReflectionMemberAccess.ignoredClassNames", "java.lang.Object,java.lang.Throwable").split("\\s*,\\s*")).contains(in.getErasure().getQualifiedName())) return; in = in.getErasure();
    boolean isOwn = how.startsWith("getDeclared"), isAsked = Modifier.isFinal(in.getModifiers()) || !r.on("JavaReflectionMemberAccess.!checkMemberExistsInNonFinalClasses"); if (how.endsWith("Constructor")) { makes(n, in, isOwn, isAsked); return; } if (n.arguments().isEmpty()) return;
    Expression at = (Expression) n.arguments().get(0); String name = Code.string(at), type = in.isAnonymous() ? "This class" : "'" + in.getName() + "'"; if (name == null) return; boolean isField = how.endsWith("Field"); IBinding found; ITypeBinding by; String what;
    if (isField) { IVariableBinding f = ClassMirrors.field(in, name); if (f == null) { if (isAsked) r.add(MEMBERS, at, type + " has no field '" + name + "'"); return; } found = f; by = f.getDeclaringClass(); what = "field '" + name + "'"; }
    else {
      List<IMethodBinding> all = ClassMirrors.methods(in, name, n.getAST()); if (all.isEmpty()) { if (isAsked) r.add(MEMBERS, at, type + " has no method '" + name + "()'"); return; } List<ITypeBinding> given = ClassMirrors.named(n.arguments(), 1); IMethodBinding own = null; for (IMethodBinding m : all) if (own == null && ClassMirrors.fits(m.getParameterTypes(), given)) own = m;
      if (own == null) { if (isAsked) r.add(MEMBERS, at, type + " has a method '" + name + "()', but none with these parameters"); return; } found = own; by = own.getDeclaringClass(); what = "method '" + name + "()'";
    }
    boolean isPublic = Modifier.isPublic(found.getModifiers()) || by != null && by.isInterface() && !Modifier.isPrivate(found.getModifiers()); String kind = isField ? "Field" : "Method";
    if (isOwn && by != null && !by.getErasure().isEqualTo(in)) { Report.Problem problem = r.add(MEMBERS, at, "The " + what + " is declared above " + (in.isAnonymous() ? "this class" : type) + ", where '" + how + "()' doesn't look"); if (isPublic) problem.fix("Use 'get" + kind + "()'", n.getName(), "get" + kind); }
    else if (!isOwn && !isPublic) r.add(MEMBERS, at, "The " + what + " isn't 'public': '" + how + "()' doesn't find it").fix("Use 'getDeclared" + kind + "()'", n.getName(), "getDeclared" + kind);
  }
  private boolean isInStatic(ITypeBinding local) { ASTNode at = r.unit.findDeclaringNode(local); while (at != null && !(at.getParent() instanceof AbstractTypeDeclaration) && !(at.getParent() instanceof AnonymousClassDeclaration)) at = at.getParent(); return at instanceof BodyDeclaration d && Modifier.isStatic(d.getModifiers()); }
  private void makes(MethodInvocation n, ITypeBinding in, boolean isOwn, boolean isAsked) {
    int open = new DeclarationEdits(r).next(Code.end(n.getName())), end = Code.end(n); List<ITypeBinding> given = ClassMirrors.named(n.arguments(), 0); boolean isInner = (in.isMember() || in.isLocal() && !isInStatic(in)) && !in.isInterface() && !in.isEnum() && !in.isRecord() && !Modifier.isStatic(in.getModifiers()), isAny = false; IMethodBinding found = null;
    // The first value is the object around. A class without a constructor of its own is taken either way, and so is one in a static class.
    boolean isNeeded = isInner && !(in.getDeclaringClass().isMember() && Modifier.isStatic(in.getDeclaringClass().getModifiers())); for (IMethodBinding m : in.getDeclaredMethods()) if (m.isConstructor()) { isAny |= !m.isDefaultConstructor(); List<ITypeBinding> own = new ArrayList<>(List.of(m.getParameterTypes())); boolean isFit = (m.isDefaultConstructor() ? n.arguments().isEmpty() : !isNeeded) && ClassMirrors.fits(m.getParameterTypes(), given); if (isInner) { own.add(0, in.getDeclaringClass()); isFit |= ClassMirrors.fits(own.toArray(ITypeBinding[]::new), given); } if (found == null && isFit) found = m; }
    if (found == null && (isAny || !n.arguments().isEmpty())) { if (isAsked) r.add(MEMBERS, open, end, "'" + in.getName() + "' has no constructor with these parameters"); return; } int modifiers = found == null || found.isDefaultConstructor() ? in.isInterface() || in.isEnum() ? 0 : in.getModifiers() : found.getModifiers();
    if (!isOwn && !Modifier.isPublic(modifiers)) r.add(MEMBERS, open, end, "The constructor of '" + in.getName() + "' isn't 'public': 'getConstructor()' doesn't find it").fix("Use 'getDeclaredConstructor()'", n.getName(), "getDeclaredConstructor");
  }

  // ---- the call of it
  private void calls(MethodInvocation n) {
    if (!(ClassMirrors.value(n.getExpression()) instanceof MethodInvocation from) || from.resolveMethodBinding() == null || !Code.is(from.resolveMethodBinding().getDeclaringClass(), "java.lang.Class")) return; String how = from.getName().getIdentifier(); boolean isMethod = how.equals("getMethod") || how.equals("getDeclaredMethod"); if (!isMethod && !how.equals("getConstructor") && !how.equals("getDeclaredConstructor")) return;
    int first = isMethod ? 1 : 0; List<ITypeBinding> wanted = ClassMirrors.named(from.arguments(), first); List<?> given = n.arguments(); if (wanted == null || given.size() < first) return; String count = wanted.isEmpty() ? "no values" : wanted.size() == 1 ? "one value" : wanted.size() + " values";
    if (given.size() == first + 1) {
      Expression one = (Expression) given.get(first), bare = Code.bare(one); ITypeBinding type = Code.type(bare); boolean isNull = bare instanceof NullLiteral || bare instanceof CastExpression c && Code.isNull(c.getExpression()) && type != null && type.isArray();
      if (isNull || type != null && type.isArray() && !type.getComponentType().isPrimitive()) {
        List<Expression> items = isNull ? List.of() : ClassMirrors.items(bare); if (items == null) return; if (items.size() != wanted.size()) { r.add("JavaReflectionInvocation", one, "The array has to hold " + count); return; } for (int i = 0; i < items.size(); i++) if (items.get(i) != null) asks(items.get(i), wanted.get(i), "This item"); return;
      }
    }
    if (given.size() - first != wanted.size()) { boolean isNone = given.size() == first; r.add("JavaReflectionInvocation", isNone ? new DeclarationEdits(r).next(Code.end(n.getName())) : ((ASTNode) given.get(first)).getStartPosition(), isNone ? Code.end(n) : Code.end((ASTNode) given.getLast()), "The " + (isMethod ? "method" : "constructor") + " takes " + count); return; }
    for (int i = first; i < given.size(); i++) asks((Expression) given.get(i), wanted.get(i - first), "This value");
  }
  private void asks(Expression e, ITypeBinding wanted, String what) {
    // "(Object) x" only keeps an array or a null from being taken for the list of all values.
    while (Code.bare(e) instanceof CastExpression c && Code.is(Code.type(c), "java.lang.Object")) e = c.getExpression(); ITypeBinding own = Code.type(e); if (wanted == null || own == null || own.isRecovered() || wanted.isRecovered()) return;
    if (own.isNullType() ? wanted.isPrimitive() : !(own.isPrimitive() || own.isArray() || own.isTypeVariable() || own.isCapture() || own.isIntersectionType() ? own : own.getErasure()).isAssignmentCompatible(wanted.isPrimitive() ? wanted : wanted.getErasure())) r.add("JavaReflectionInvocation", e, what + " can't be a '" + wanted.getErasure().getQualifiedName() + "'");
  }
}
