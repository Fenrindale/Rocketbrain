import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Questions about the syntax tree that several inspections ask. */
final class Code {
  private Code() {}
  private static final ASTMatcher MATCHER = new ASTMatcher();
  static final Set<String> BOXES = Set.of("java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Double", "java.lang.Float", "java.lang.Character", "java.lang.Boolean");

  static Expression bare(Expression e) { while (e instanceof ParenthesizedExpression p) e = p.getExpression(); return e; }
  /** The node around an expression, without the parentheses between them. */
  static ASTNode above(ASTNode n) { ASTNode up = n.getParent(); while (up instanceof ParenthesizedExpression) up = up.getParent(); return up; }
  static ASTNode outmost(ASTNode n) { while (n.getParent() instanceof ParenthesizedExpression p) n = p; return n; }
  static boolean same(ASTNode a, ASTNode b) {
    if (a instanceof Expression x) a = bare(x);
    if (b instanceof Expression y) b = bare(y);
    return a != null && b != null && a.subtreeMatch(MATCHER, b);
  }
  static int end(ASTNode n) { return n.getStartPosition() + n.getLength(); }
  static <T extends ASTNode> T around(ASTNode n, Class<T> kind) { for (ASTNode up = n.getParent(); up != null; up = up.getParent()) if (kind.isInstance(up)) return kind.cast(up); return null; }
  static ITypeBinding declaredType(Object v) { IVariableBinding own = ((VariableDeclaration) v).resolveBinding(); return own == null ? null : own.getType(); }
  /** The method, initializer or lambda whose code holds a node. */
  static ASTNode body(ASTNode n) {
    for (ASTNode up = n.getParent(); up != null; up = up.getParent()) if (up instanceof MethodDeclaration || up instanceof Initializer || up instanceof LambdaExpression || up instanceof FieldDeclaration || up instanceof AbstractTypeDeclaration || up instanceof AnonymousClassDeclaration) return up;
    return null;
  }

  static String name(ITypeBinding t) { return t == null ? "" : t.getErasure().getQualifiedName(); }
  static boolean is(ITypeBinding t, String... names) { if (t == null) return false; String own = name(t); for (String name : names) if (own.equals(name)) return true; return false; }
  static boolean isA(ITypeBinding t, String name) {
    if (t == null) return false;
    t = t.getErasure(); if (name(t).equals(name)) return true; if (isA(t.getSuperclass(), name)) return true;
    for (ITypeBinding i : t.getInterfaces()) if (isA(i, name)) return true;
    return false;
  }
  /** The name of the class that holds a primitive value, of other types their own. */
  static String boxed(ITypeBinding t) { return switch (t.getName()) { case "int" -> "Integer"; case "char" -> "Character"; case "long", "double", "float", "short", "byte", "boolean" -> Character.toUpperCase(t.getName().charAt(0)) + t.getName().substring(1); default -> t.getName(); }; }
  static ITypeBinding type(Expression e) { return e == null ? null : e.resolveTypeBinding(); }
  static boolean isString(Expression e) { return is(type(e), "java.lang.String"); }
  static boolean isBox(ITypeBinding t) { return t != null && BOXES.contains(name(t)); }
  static boolean isWhole(ITypeBinding t) { return t != null && t.isPrimitive() && switch (t.getName()) { case "int", "long", "short", "byte", "char" -> true; default -> false; }; }
  static boolean isFloating(ITypeBinding t) { return t != null && t.isPrimitive() && (t.getName().equals("double") || t.getName().equals("float")); }
  static boolean isNumber(ITypeBinding t) { return isWhole(t) || isFloating(t); }
  static boolean isPrimitive(ITypeBinding t, String name) { return t != null && t.isPrimitive() && t.getName().equals(name); }
  static boolean isEffectFree(Expression e) {
    if (e == null) return true;
    boolean[] free = { true };
    e.accept(new ASTVisitor() {
      private boolean not() { free[0] = false; return false; }
      @Override public boolean visit(Assignment n) { return not(); }
      @Override public boolean visit(PostfixExpression n) { return not(); }
      @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || not(); }
      @Override public boolean visit(MethodInvocation n) { return not(); }
      @Override public boolean visit(SuperMethodInvocation n) { return not(); }
      @Override public boolean visit(ClassInstanceCreation n) { return not(); }
      @Override public boolean visit(ArrayCreation n) { return not(); }
      @Override public boolean visit(LambdaExpression n) { return not(); }
      @Override public boolean visit(SwitchExpression n) { return not(); }
    });
    return free[0];
  }

  static boolean isNull(Expression e) { return bare(e) instanceof NullLiteral; }
  static Boolean truth(Expression e) { return bare(e) instanceof BooleanLiteral b ? b.booleanValue() : null; }
  /** A whole number that the compiler already knows. */
  static Long whole(Expression e) {
    Object value = e == null ? null : e.resolveConstantExpressionValue();
    return value instanceof Integer || value instanceof Long || value instanceof Short || value instanceof Byte ? Long.valueOf(((Number) value).longValue()) : value instanceof Character c ? Long.valueOf(c) : null;
  }
  static boolean isWholeValue(Expression e, long value) { Long own = whole(e); return own != null && own == value; }
  static String string(Expression e) { return e != null && e.resolveConstantExpressionValue() instanceof String s ? s : null; }

  static IVariableBinding variable(Expression e) {
    e = bare(e); if (e == null) return null;
    IBinding b = e instanceof Name n ? n.resolveBinding() : e instanceof FieldAccess f ? f.resolveFieldBinding() : e instanceof SuperFieldAccess s ? s.resolveFieldBinding() : null;
    return b instanceof IVariableBinding v ? v.getVariableDeclaration() : null;
  }
  /** A variable of the method, or a field of the same object: the same name always means the same thing. */
  static IVariableBinding own(Expression e) { e = bare(e); return e instanceof SimpleName || e instanceof FieldAccess f && bare(f.getExpression()) instanceof ThisExpression ? variable(e) : null; }
  static List<SimpleName> uses(ASTNode in, IVariableBinding v) {
    List<SimpleName> found = new ArrayList<>(); if (in == null || v == null) return found;
    in.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (!n.isDeclaration() && n.getIdentifier().equals(v.getName()) && n.resolveBinding() instanceof IVariableBinding b && b.getVariableDeclaration().isEqualTo(v)) found.add(n); return false; }
    });
    return found;
  }
  /** The whole expression that names a variable: x, this.x or a.b.x. */
  static Expression reference(SimpleName n) {
    ASTNode up = n.getParent();
    return up instanceof FieldAccess f && f.getName() == n || up instanceof QualifiedName q && q.getName() == n ? (Expression) up : n;
  }
  static boolean isWritten(SimpleName n) {
    ASTNode at = outmost(reference(n)), up = at.getParent();
    return up instanceof Assignment a && a.getLeftHandSide() == at || up instanceof PostfixExpression
      || up instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT);
  }
  /** A plain "x = …": the old value isn't read. */
  static boolean isSet(SimpleName n) { ASTNode at = outmost(reference(n)); return at.getParent() instanceof Assignment a && a.getLeftHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN; }

  @SuppressWarnings("unchecked") static List<Statement> siblings(Statement s) { return s.getParent() instanceof Block b ? b.statements() : s.getParent() instanceof SwitchStatement w ? w.statements() : s.getParent() instanceof SwitchExpression x ? x.statements() : List.of(); }
  static Statement after(Statement s) { List<Statement> all = siblings(s); int at = all.indexOf(s); return at >= 0 && at + 1 < all.size() ? all.get(at + 1) : null; }
  static Statement before(Statement s) { List<Statement> all = siblings(s); int at = all.indexOf(s); return at > 0 ? all.get(at - 1) : null; }
  @SuppressWarnings("unchecked") static List<Statement> list(Statement s) { return s == null ? List.of() : s instanceof Block b ? b.statements() : List.of(s); }
  static Statement only(Statement s) { List<Statement> all = list(s); return all.size() != 1 ? null : all.get(0) instanceof Block b ? only(b) : all.get(0); }
  static Expression expression(Statement s) { return s instanceof ExpressionStatement e ? e.getExpression() : null; }
  /** Whether the code after a statement is never reached. */
  static boolean leaves(Statement s) {
    if (s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof YieldStatement && !Common.isArm(s)) return true;
    if (s instanceof Block b) { List<Statement> all = list(b); return !all.isEmpty() && leaves(all.get(all.size() - 1)); }
    if (s instanceof IfStatement i) return i.getElseStatement() != null && leaves(i.getThenStatement()) && leaves(i.getElseStatement());
    return false;
  }
  static boolean isLoop(ASTNode n) { return n instanceof ForStatement || n instanceof EnhancedForStatement || n instanceof WhileStatement || n instanceof DoStatement; }
  static Statement loopBody(ASTNode n) { return n instanceof ForStatement f ? f.getBody() : n instanceof EnhancedForStatement e ? e.getBody() : n instanceof WhileStatement w ? w.getBody() : n instanceof DoStatement d ? d.getBody() : null; }
  /** The loop of the same method that runs a node again and again. */
  static ASTNode loop(ASTNode n) {
    ASTNode from = n;
    for (ASTNode up = n.getParent(); up != null; from = up, up = up.getParent()) {
      if (up instanceof MethodDeclaration || up instanceof LambdaExpression || up instanceof Initializer || up instanceof AnonymousClassDeclaration || up instanceof AbstractTypeDeclaration) return null;
      if (isLoop(up) && !(up instanceof ForStatement f && f.initializers().contains(from)) && !(up instanceof EnhancedForStatement e && e.getExpression() == from)) return up;
    }
    return null;
  }

  /** Whether a variable of this name is known at a place, or comes later in a block around it. Fields don't count: a local name may hide them. */
  static boolean isTaken(ASTNode place, String name) {
    ASTNode body = place; while (body.getParent() != null && !(body instanceof BodyDeclaration && !(body.getParent() instanceof AnonymousClassDeclaration))) body = body.getParent();
    boolean[] taken = { false };
    body.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) {
        if (!(n instanceof VariableDeclaration v) || !v.getName().getIdentifier().equals(name) || n.getParent() instanceof FieldDeclaration) return;
        ASTNode scope = n.getParent(); if (scope instanceof VariableDeclarationStatement || scope instanceof VariableDeclarationExpression) scope = scope.getParent();
        // What a pattern names can reach the statements behind its own.
        if (scope instanceof Pattern || scope instanceof PatternInstanceofExpression) { while (scope.getParent() != null && !(scope instanceof Statement)) scope = scope.getParent(); if (scope.getParent() != null) scope = scope.getParent(); }
        for (ASTNode around = place; around != null; around = around.getParent()) taken[0] |= around == scope;
      }
    });
    return taken[0];
  }

  static IMethodBinding method(ASTNode n) {
    IMethodBinding b = n instanceof MethodInvocation m ? m.resolveMethodBinding() : n instanceof SuperMethodInvocation s ? s.resolveMethodBinding() : n instanceof ClassInstanceCreation c ? c.resolveConstructorBinding() : n instanceof MethodDeclaration d ? d.resolveBinding()
      : n instanceof ConstructorInvocation t ? t.resolveConstructorBinding() : n instanceof SuperConstructorInvocation u ? u.resolveConstructorBinding() : n instanceof MethodReference r ? r.resolveMethodBinding() : null;
    return b == null ? null : b.getMethodDeclaration();
  }
  /** A call of one of these methods on that type or one below it. */
  static boolean calls(ASTNode n, String type, String... names) {
    if (n instanceof Expression e) n = bare(e);
    if (!(n instanceof MethodInvocation m)) return false;
    boolean named = names.length == 0; for (String name : names) named |= m.getName().getIdentifier().equals(name);
    if (!named) return false; IMethodBinding b = m.resolveMethodBinding(); return b != null && (isA(b.getDeclaringClass(), type) || m.getExpression() != null && isA(type(m.getExpression()), type));
  }
  static Expression argument(Expression call, int at) { return bare(call) instanceof MethodInvocation m && at < m.arguments().size() ? (Expression) m.arguments().get(at) : null; }
  static Expression receiver(Expression call) { return bare(call) instanceof MethodInvocation m ? m.getExpression() : null; }
  /** Whether another method of the same name takes as many arguments: then a changed argument could choose that one. */
  static boolean isOverloaded(IMethodBinding m) {
    if (m == null) return true;
    int own = 0; for (ITypeBinding t = m.getDeclaringClass(); t != null; t = t.getSuperclass()) for (IMethodBinding other : t.getErasure().getDeclaredMethods())
      if (other.getName().equals(m.getName()) && other.isConstructor() == m.isConstructor() && (other.getParameterTypes().length == m.getParameterTypes().length || other.isVarargs()) && (t == m.getDeclaringClass() || !m.isConstructor() && !m.overrides(other))) own++;
    return own > 1;
  }
  /** The method of a functional interface that a lambda has to give. */
  static IMethodBinding single(ITypeBinding t) { return t == null || !t.isInterface() ? null : t.getFunctionalInterfaceMethod(); }
  static IMethodBinding overridden(IMethodBinding m) {
    if (m == null || m.isConstructor() || Modifier.isStatic(m.getModifiers()) || Modifier.isPrivate(m.getModifiers())) return null;
    return overridden(m, m.getDeclaringClass());
  }
  private static IMethodBinding overridden(IMethodBinding m, ITypeBinding below) {
    List<ITypeBinding> up = new ArrayList<>(List.of(below.getInterfaces())); if (below.getSuperclass() != null) up.add(0, below.getSuperclass()); else if (below.isInterface()) up.add(below);
    for (ITypeBinding t : up) {
      if (t != below) for (IMethodBinding other : t.getDeclaredMethods()) if (m.getName().equals(other.getName()) && m.overrides(other)) return other.getMethodDeclaration();
      if (t != below) { IMethodBinding found = overridden(m, t); if (found != null) return found; }
    }
    return null;
  }
  static boolean hasAnnotation(IBinding b, String name) { if (b != null) for (IAnnotationBinding a : b.getAnnotations()) if (a.getAnnotationType() != null && a.getAnnotationType().getQualifiedName().equals(name)) return true; return false; }
  static boolean isUsed(Expression e) { return !(outmost(e).getParent() instanceof ExpressionStatement) && !Common.isArm(outmost(e).getParent()) && !(outmost(e).getParent() instanceof LambdaExpression l && Code.single(l.resolveTypeBinding()) != null && isPrimitive(Code.single(l.resolveTypeBinding()).getReturnType(), "void")); }

  /** What the place of an expression asks for: the type of the variable, the parameter or the result that takes it. Null when it is something else. */
  static ITypeBinding wanted(Expression e) {
    ASTNode at = outmost(e), up = at.getParent();
    if (up instanceof VariableDeclaration v && v.getInitializer() == at) return v.resolveBinding() == null || v.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() ? null : v.resolveBinding().getType();
    if (up instanceof Assignment a && a.getRightHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN) return type(a.getLeftHandSide());
    if (up instanceof ReturnStatement r) { ASTNode body = body(r); return body instanceof MethodDeclaration m && m.resolveBinding() != null ? m.resolveBinding().getReturnType() : null; }
    List<?> arguments = up instanceof MethodInvocation m ? m.arguments() : up instanceof ClassInstanceCreation c ? c.arguments() : up instanceof SuperMethodInvocation s ? s.arguments() : null;
    int number = arguments == null ? -1 : arguments.indexOf(at); if (number < 0) return null;
    IMethodBinding target = method(up); if (target == null || target.isVarargs() || isOverloaded(target)) return null;
    ITypeBinding[] parameters = target.getParameterTypes(); return number < parameters.length ? parameters[number] : null;
  }
}
