import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What code that looks for classes and their members by name means: Sample.class, a variable that holds it, a list of parameter types. */
final class ClassMirrors {
  private ClassMirrors() {}

  /** An expression, or the last value that the variable in its place certainly got. */
  static Expression value(Expression e) {
    for (int i = 0; i < 8; i++) {
      e = Code.bare(e); IVariableBinding v = Code.variable(e); if (v == null || !(e.getRoot() instanceof CompilationUnit unit) || !(unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d)) return e;
      Expression next = v.isField() ? Modifier.isFinal(v.getModifiers()) ? d.getInitializer() != null ? d.getInitializer() : only(v, d) : null : last(e, v, d); if (next == null) return e; e = next;
    }
    return e;
  }
  /** What a final field gets later, when only one place gives it a value. */
  private static Expression only(IVariableBinding v, VariableDeclarationFragment d) { Expression value = null; for (SimpleName use : Code.uses(d.getParent().getParent(), v)) if (Code.isSet(use)) { if (value != null) return null; value = ((Assignment) Code.outmost(Code.reference(use)).getParent()).getRightHandSide(); } return value; }
  /** The value that a local variable got last before a place, null when more than one is possible. */
  static Expression last(Expression e, IVariableBinding v, VariableDeclarationFragment d) {
    Expression value = d.getInitializer(); ASTNode in = d.getParent() instanceof VariableDeclarationStatement s ? s.getParent() : null, loop = Code.loop(e); if (in == null) return null;
    for (SimpleName use : Code.uses(Code.body(d), v)) if (Code.isWritten(use)) {
      if (use.getStartPosition() >= e.getStartPosition()) { if (loop != null && d.getStartPosition() < loop.getStartPosition() && use.getStartPosition() < Code.end(loop)) return null; continue; }
      if (!Code.isSet(use)) return null; Assignment a = (Assignment) Code.outmost(use).getParent(); ASTNode block = Code.around(a, Block.class); if (block == null || !(a.getParent() instanceof ExpressionStatement s) || s.getParent() != block || e.getStartPosition() >= Code.end(block)) return null; value = a.getRightHandSide();
    }
    return value;
  }

  /** The class that an expression of the type Class stands for. Null when that can't be told. */
  static ITypeBinding named(Expression from) { return named(from, false); }
  /** The same for the type of a parameter, where a class that may stand for one below it is taken as it is written. */
  static ITypeBinding named(Expression from, boolean isAny) {
    Expression e = value(from); if (e instanceof NullLiteral) e = Code.bare(from); if (e instanceof TypeLiteral t) return t.getType().resolveBinding(); IVariableBinding v = Code.variable(e);
    if (v != null && v.isField() && v.getName().equals("TYPE") && (Code.isBox(v.getDeclaringClass()) || Code.is(v.getDeclaringClass(), "java.lang.Void"))) return e.getAST().resolveWellKnownType(switch (v.getDeclaringClass().getName()) { case "Integer" -> "int"; case "Character" -> "char"; default -> v.getDeclaringClass().getName().toLowerCase(java.util.Locale.ROOT); });
    if (e instanceof MethodInvocation m && m.getName().getIdentifier().equals("getClass") && m.arguments().isEmpty() && m.getExpression() != null) { ITypeBinding own = Code.type(m.getExpression()); return isAny && own != null || isLast(own) ? own.getErasure() : null; }
    if (e instanceof MethodInvocation m && m.getName().getIdentifier().equals("forName") && m.arguments().size() == 1 && m.resolveMethodBinding() != null && Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.lang.Class")) return called(Code.string((Expression) m.arguments().get(0)), e);
    ITypeBinding type = Code.type(e); if (!Code.is(type, "java.lang.Class") || type.getTypeArguments().length != 1) return null; ITypeBinding own = type.getTypeArguments()[0]; if (own.isCapture()) own = own.getWildcard(); if (own != null && own.isWildcardType()) own = own.isUpperbound() ? own.getBound() : null; return isAny && own != null || isLast(own) ? own.getErasure() : null;
  }
  /** A class by its whole name. */
  private static ITypeBinding called(String name, Expression at) {
    if (name == null || name.indexOf('.') < 0 || !(at.getRoot() instanceof CompilationUnit unit)) return null; if (name.startsWith("java.lang.") && at.getAST().resolveWellKnownType(name) instanceof ITypeBinding known) return known;
    for (Object item : unit.imports()) if (item instanceof ImportDeclaration i && !i.isStatic() && !i.isOnDemand() && i.getName().getFullyQualifiedName().equals(name)) return i.resolveBinding() instanceof ITypeBinding t && !t.isRecovered() ? t : null;
    ITypeBinding[] found = { null }; unit.accept(new ASTVisitor() { @Override public void endVisit(TypeDeclaration n) { look(n); } @Override public void endVisit(EnumDeclaration n) { look(n); } @Override public void endVisit(RecordDeclaration n) { look(n); } private void look(AbstractTypeDeclaration n) { if (n.resolveBinding() instanceof ITypeBinding t && t.getQualifiedName().equals(name)) found[0] = t; } }); return found[0] != null || name.indexOf('$') >= 0 ? found[0] : new Lookup(unit).type(name);
  }
  /** Whether no other class can be below. */
  private static boolean isLast(ITypeBinding t) {
    if (t == null || t.isPrimitive() || t.isArray()) return false; if (t.isTypeVariable() || t.isCapture()) t = t.getErasure(); if (t.isInterface()) return false; if (Modifier.isFinal(t.getModifiers()) || t.isRecord() || t.isAnonymous()) return true; if (t.isEnum()) return false; boolean any = false; for (IMethodBinding m : t.getErasure().getDeclaredMethods()) if (m.isConstructor()) { any = true; if (!Modifier.isPrivate(m.getModifiers())) return false; } return any;
  }

  /** The types in "getMethod(name, A.class, B.class)" from an argument on, null for one that can't be told. Null for a whole array that can't be told. */
  static List<ITypeBinding> named(List<?> arguments, int from) {
    List<ITypeBinding> all = new ArrayList<>(); if (arguments.size() != from + 1) { for (Object item : arguments.subList(Math.min(from, arguments.size()), arguments.size())) all.add(named((Expression) item, true)); return all; }
    Expression one = value((Expression) arguments.get(from)); while (one instanceof CastExpression c) one = value(c.getExpression()); if (one instanceof NullLiteral) return all; if (Code.bare((Expression) arguments.get(from)) instanceof MethodInvocation m && isList(m)) { for (Object item : m.arguments()) all.add(named((Expression) item, true)); return all; } ITypeBinding type = Code.type(one); if (one instanceof ArrayInitializer || type != null && type.isArray()) { List<Expression> items = items(one); if (items == null) return null; for (Expression item : items) all.add(item == null ? null : named(item, true)); return all; }
    all.add(named((Expression) arguments.get(from), true)); return all;
  }
  private static boolean isList(MethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); return m != null && (m.getName().equals("of") && Code.is(m.getDeclaringClass(), "java.util.List") || m.getName().equals("asList") && Code.is(m.getDeclaringClass(), "java.util.Arrays")); }
  /** Whether the only type is neither a class nor an array, which the compiler refuses. */
  static boolean isWrong(List<?> arguments, int from) { if (arguments.size() != from + 1) return false; Expression one = Code.bare((Expression) arguments.get(from)); if (one instanceof ConditionalExpression c && Code.type(c.getThenExpression()) instanceof ITypeBinding a && Code.type(c.getElseExpression()) instanceof ITypeBinding b && !a.isNullType() && !b.isNullType() && a.isArray() != b.isArray()) return true;
    ITypeBinding type = Code.type(one); return type != null && !type.isArray() && !type.isNullType() && !Code.is(type, "java.lang.Class"); }
  /** What a new array holds: null for an item that nobody set. Null for an array that comes from elsewhere. */
  @SuppressWarnings("unchecked") static List<Expression> items(Expression array) {
    ArrayInitializer known = array instanceof ArrayInitializer i ? i : array instanceof ArrayCreation c ? c.getInitializer() : null; if (known != null) return new ArrayList<>(known.expressions()); if (!(array instanceof ArrayCreation c) || c.dimensions().isEmpty()) return null;
    Long size = Code.whole((Expression) c.dimensions().get(0)); if (size == null || size < 0 || size > 255) return null; List<Expression> all = new ArrayList<>(); for (int i = 0; i < size; i++) all.add(null); return all;
  }
  static boolean fits(ITypeBinding[] own, List<ITypeBinding> wanted) {
    if (wanted == null || own.length != wanted.size()) return false; for (int i = 0; i < own.length; i++) if (wanted.get(i) != null && !own[i].getErasure().isEqualTo(wanted.get(i).getErasure())) return false; return true;
  }

  static IVariableBinding field(ITypeBinding t, String name) {
    if (t == null) return null; for (IVariableBinding f : t.getDeclaredFields()) if (f.getName().equals(name)) return f; for (ITypeBinding i : t.getInterfaces()) { IVariableBinding f = field(i, name); if (f != null) return f; } return field(t.getSuperclass(), name);
  }
  /** All methods with a name, those of the class itself first. */
  static List<IMethodBinding> methods(ITypeBinding t, String name, AST ast) {
    List<IMethodBinding> all = new ArrayList<>(); add(all, t, name, new ArrayList<>()); if (t.isInterface()) add(all, ast.resolveWellKnownType("java.lang.Object"), name, new ArrayList<>()); return all;
  }
  private static void add(List<IMethodBinding> all, ITypeBinding t, String name, List<ITypeBinding> seen) {
    if (t == null || seen.contains(t)) return; seen.add(t); for (IMethodBinding m : t.getDeclaredMethods()) if (!m.isConstructor() && m.getName().equals(name) && !(m.isSyntheticRecordMethod() && List.of("equals", "hashCode", "toString").contains(name))) all.add(m.getMethodDeclaration()); add(all, t.getSuperclass(), name, seen); for (ITypeBinding i : t.getInterfaces()) add(all, i, name, seen);
  }
}
