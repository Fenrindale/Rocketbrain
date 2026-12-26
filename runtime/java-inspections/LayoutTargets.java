import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What the place of a lambda tells about the types of its parameters. */
final class LayoutTargets {
  private LayoutTargets() {}
  /** Whether a lambda can stand at a place without the types of its parameters. */
  static boolean isTold(Expression at) {
    Expression e = top(at); IMethodBinding m = called(e); if (m == null) return true; int i = place(e); IMethodBinding single = parameter(m, i).getFunctionalInterfaceMethod(); if (single == null) return true; if (hasTwin(e, m, i, single)) return single.getParameterTypes().length == 0;
    for (ITypeBinding t : single.getParameterTypes()) for (ITypeBinding v : open(t, m)) if (!isKnown(e.getParent(), m, v, i)) return false; return true;
  }
  private static Expression top(Expression e) { while (e.getParent() instanceof ParenthesizedExpression || e.getParent() instanceof ConditionalExpression c && c.getExpression() != e) e = (Expression) e.getParent(); return e; }
  private static List<?> arguments(ASTNode call) { return call instanceof MethodInvocation m ? m.arguments() : call instanceof SuperMethodInvocation m ? m.arguments() : call instanceof ClassInstanceCreation c ? c.arguments() : List.of(); }
  private static int place(Expression e) { return arguments(e.getParent()).indexOf(e); }
  /** The method, as it is declared, that gets an expression as an argument. */
  private static IMethodBinding called(Expression e) {
    ASTNode up = e.getParent(); if (place(e) < 0) return null; IMethodBinding m = up instanceof MethodInvocation x ? x.resolveMethodBinding() : up instanceof SuperMethodInvocation x ? x.resolveMethodBinding() : ((ClassInstanceCreation) up).resolveConstructorBinding(); if (m == null) return null; m = m.getMethodDeclaration(); return m.getParameterTypes().length == 0 ? null : m;
  }
  private static ITypeBinding parameter(IMethodBinding m, int i) { ITypeBinding[] all = m.getParameterTypes(); ITypeBinding t = all[Math.min(i, all.length - 1)]; return m.isVarargs() && i >= all.length - 1 && t.isArray() && t.getFunctionalInterfaceMethod() == null ? t.getComponentType() : t; }

  /** The type variables in a type that a call of a method has to find a type for. */
  private static List<ITypeBinding> open(ITypeBinding t, IMethodBinding m) {
    List<ITypeBinding> all = new ArrayList<>(); if (t == null) return all; if (t.isCapture()) t = t.getWildcard(); if (t.isWildcardType()) return open(t.getBound(), m); if (t.isArray()) return open(t.getElementType(), m); for (ITypeBinding item : t.getTypeArguments()) all.addAll(open(item, m));
    if (t.isTypeVariable()) for (ITypeBinding own : m.isConstructor() ? m.getDeclaringClass().getTypeDeclaration().getTypeParameters() : m.getTypeParameters()) if (own.isEqualTo(t)) all.add(t); return all;
  }
  /** Whether something other than the argument at a place gives a type variable its type. */
  private static boolean isKnown(ASTNode call, IMethodBinding m, ITypeBinding v, int without) {
    if (call instanceof MethodInvocation x && !x.typeArguments().isEmpty() || call instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType t && !t.typeArguments().isEmpty()) return true; for (ITypeBinding bound : v.getTypeBounds()) if (!Code.is(bound, "java.lang.Object")) return true;
    List<?> given = arguments(call); for (int i = 0; i < given.size(); i++) if (i != without && !isOpen((Expression) given.get(i)) && open(parameter(m, i), m).stream().anyMatch(v::isEqualTo)) return true;
    ITypeBinding result = m.isConstructor() ? m.getDeclaringClass().getTypeDeclaration() : m.getReturnType(); return (m.isConstructor() || open(result, m).stream().anyMatch(v::isEqualTo)) && isWanted((Expression) call, result, v, m);
  }
  /** Whether an argument tells no types itself: a lambda without them, or the name of several methods. */
  private static boolean isOpen(Expression e) {
    e = Code.bare(e); if (e instanceof LambdaExpression l) return !l.parameters().isEmpty() && l.parameters().get(0) instanceof VariableDeclarationFragment; if (!(e instanceof MethodReference x)) return false; IMethodBinding m = x.resolveMethodBinding(), single = Code.single(x.resolveTypeBinding()); if (single != null && single.getParameterTypes().length == 0) return false; if (m == null) return true;
    int count = 0; for (IMethodBinding other : m.getDeclaringClass().getErasure().getDeclaredMethods()) if (other.getName().equals(m.getName())) count++; return count > 1;
  }
  /** Whether the place of a call says what stands for a type variable in its result: one of the places where the variable is written is enough. */
  private static boolean isWanted(Expression call, ITypeBinding result, ITypeBinding v, IMethodBinding from) {
    Expression e = top(call); ASTNode up = e.getParent(); IMethodBinding m = called(e); ITypeBinding wanted; if (up instanceof ReturnStatement) while (!(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression)) up = up.getParent();
    if (m != null) wanted = parameter(m, place(e)); else if (up instanceof VariableDeclarationFragment f) { if (f.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() || f.getParent() instanceof VariableDeclarationExpression x && x.getType().isVar()) return false; wanted = f.resolveBinding().getType(); }
    else if (up instanceof SingleVariableDeclaration d) wanted = d.resolveBinding().getType(); else if (up instanceof Assignment a && a.getRightHandSide() == e) wanted = Code.type(a.getLeftHandSide()); else if (up instanceof MethodDeclaration d) wanted = d.getReturnType2() == null ? null : d.getReturnType2().resolveBinding();
    else if (up instanceof LambdaExpression l && (m = called(e = top(l))) != null) { IMethodBinding single = parameter(m, place(e)).getFunctionalInterfaceMethod(); if (single == null) return false; wanted = single.getReturnType(); up = e.getParent(); }
    else return false;
    if (wanted == null) return true; if (wanted.isWildcardType() || wanted.isCapture()) wanted = wanted.getBound() == null ? wanted.getErasure() : wanted.getBound();
    if (wanted.isTypeVariable()) return m == null || open(wanted, m).isEmpty() || isKnown(up, m, wanted, place(e)); if (result.isTypeVariable()) return !Code.is(wanted, "java.lang.Object"); if (!wanted.isParameterizedType()) return false;
    ITypeBinding[] all = result.isGenericType() ? result.getTypeParameters() : result.getTypeArguments(), given = wanted.getTypeArguments(); if (all.length != given.length || !wanted.getErasure().isEqualTo(result.getErasure())) return isTold(up, m, wanted, e);
    for (int i = 0; i < all.length; i++) if ((all[i].isEqualTo(v) || open(all[i], from).stream().anyMatch(v::isEqualTo)) && !(given[i].isWildcardType() && given[i].getBound() == null) && isTold(up, m, given[i], e)) return true; return false;
  }
  private static boolean isTold(ASTNode call, IMethodBinding m, ITypeBinding t, Expression e) { if (m != null) for (ITypeBinding v : open(t, m)) if (!isKnown(call, m, v, place(e))) return false; return true; }
  /** Whether another method of the same name could get a lambda with as many parameters at the same place. */
  private static boolean hasTwin(Expression e, IMethodBinding m, int i, IMethodBinding single) {
    List<?> given = arguments(e.getParent()); for (IMethodBinding other : m.getDeclaringClass().getErasure().getDeclaredMethods()) {
      if (!other.getName().equals(m.getName()) || other.isConstructor() != m.isConstructor() || other.isEqualTo(m) || other.isSynthetic() || other.getParameterTypes().length != given.size()) continue; IMethodBinding its = parameter(other, i).getFunctionalInterfaceMethod(); if (its == null || its.getParameterTypes().length != single.getParameterTypes().length) continue;
      boolean fits = true; for (int k = 0; k < given.size() && fits; k++) if (k != i) { ITypeBinding t = Code.type((Expression) given.get(k)); fits = t == null || t.isAssignmentCompatible(parameter(other, k).getErasure()); } if (fits) return true;
    } return false;
  }
}
