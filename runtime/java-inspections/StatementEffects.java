import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Whether code only asks: it changes nothing, so that it can be left out, repeated or moved. */
final class StatementEffects {
  private final Report r; private final Map<String, Boolean> known = new HashMap<>(); private Map<String, MethodDeclaration> own;
  /** Whether a method that only gives a field counts as harmless, also where another class can replace it. */
  private final boolean gets;
  StatementEffects(Report report) { this(report, false); }
  StatementEffects(Report report, boolean gets) { r = report; this.gets = gets; }

  boolean isPure(ASTNode code) { if (code == null) return true; Look look = new Look(null); code.accept(look); return look.pure; }
  /** Looks for changes. In the body of a method its own variables may change, and in a constructor the fields of the new object. */
  private class Look extends ASTVisitor {
    final MethodDeclaration in; boolean pure = true;
    Look(MethodDeclaration in) { this.in = in; }
    private boolean not() { pure = false; return false; }
    private boolean set(Expression to) {
      to = Code.bare(to); if (in == null) return not(); if (to instanceof ArrayAccess a && Code.bare(a.getArray()) instanceof SimpleName array && Code.variable(array) instanceof IVariableBinding v && !v.isField() && !v.isParameter() && ((CompilationUnit) in.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f && (f.getInitializer() instanceof ArrayCreation || f.getInitializer() instanceof ArrayInitializer)) return true;
      IVariableBinding v = Code.own(to); return v != null && (!v.isField() || in.isConstructor() && !Modifier.isStatic(v.getModifiers())) || not();
    }
    @Override public boolean preVisit2(ASTNode n) { return pure; }
    @Override public boolean visit(Assignment n) { return set(n.getLeftHandSide()); }
    @Override public boolean visit(PostfixExpression n) { return set(n.getOperand()); }
    @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || set(n.getOperand()); }
    @Override public boolean visit(MethodInvocation n) { return isPure(n.resolveMethodBinding()) || not(); }
    @Override public boolean visit(SuperMethodInvocation n) { return isPure(n.resolveMethodBinding()) || not(); }
    @Override public boolean visit(ClassInstanceCreation n) { return isMade(n.getAnonymousClassDeclaration() == null ? n.resolveConstructorBinding() : null, Code.type(n)) || not(); }
    @Override public boolean visit(ConstructorInvocation n) { return isMade(n.resolveConstructorBinding(), null) || not(); }
    @Override public boolean visit(SuperConstructorInvocation n) { return isMade(n.resolveConstructorBinding(), null) || not(); }
    @Override public boolean visit(ThrowStatement n) { return in == null || not(); }
    @Override public boolean visit(SimpleName n) { if (in != null && n.resolveBinding() instanceof IVariableBinding v && v.isField() && Modifier.isVolatile(v.getModifiers())) not(); return false; }
    @Override public boolean visit(LambdaExpression n) { return false; }
    @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
  }
  boolean isPure(IMethodBinding given) {
    if (given == null) return false; IMethodBinding m = given.getMethodDeclaration(); ITypeBinding type = m.getDeclaringClass(); if (type == null) return false; if (Code.name(type).startsWith("java.")) return StatementLibrary.isPure(m);
    MethodDeclaration d = declared(m); if (d == null) return type.isRecord() && (m.getName().equals("equals") || java.util.Arrays.stream(type.getDeclaredFields()).anyMatch(f -> f.getName().equals(m.getName()))) || type.isEnum() && Modifier.isStatic(m.getModifiers()) && m.getName().equals("values"); if (gets && isGetter(d, m)) return true;
    // Another class can replace a method that isn't static, private or final.
    if (!m.isConstructor() && !Modifier.isStatic(m.getModifiers()) && !Modifier.isPrivate(m.getModifiers()) && !Modifier.isFinal(m.getModifiers()) && !Modifier.isFinal(type.getModifiers()) && !type.isRecord()) return false; return isPure(m, d);
  }
  private boolean isPure(IMethodBinding m, MethodDeclaration d) {
    // A method that calls itself is as harmless as the rest of it.
    Boolean seen = known.putIfAbsent(m.getKey(), true); if (seen != null) return seen; boolean pure = d.getBody() != null && d.getBody().statements().size() < 7; if (pure) { Look look = new Look(d); d.getBody().accept(look); pure = look.pure; } known.put(m.getKey(), pure); return pure;
  }
  /** Whether a new object changes nothing but itself. Without a constructor of its own (an anonymous class) the one above counts. */
  private boolean isMade(IMethodBinding given, ITypeBinding type) {
    if (given == null) { ITypeBinding up = type == null ? null : type.getSuperclass(); return up != null && (Code.is(up, "java.lang.Object") || isMade(plain(up), up)); }
    IMethodBinding m = given.getMethodDeclaration(); ITypeBinding in = m.getDeclaringClass(); if (Code.name(in).startsWith("java.")) return StatementLibrary.isPure(m); if (in.isRecord() || !(((CompilationUnit) r.unit).findDeclaringNode(in.getTypeDeclaration()) instanceof TypeDeclaration here)) return false;
    MethodDeclaration d = declared(m); boolean others = d != null && d.getBody() != null && !d.getBody().statements().isEmpty() && d.getBody().statements().get(0) instanceof ConstructorInvocation;
    if (!others) for (Object item : here.bodyDeclarations()) { if (item instanceof Initializer i && !Modifier.isStatic(i.getModifiers()) && !starts(d, i.getBody())) return false; if (item instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) for (Object v : f.fragments()) if (!starts(d, ((VariableDeclaration) v).getInitializer())) return false; } ITypeBinding up = in.getSuperclass(); return (d == null || isPure(m, d)) && (others || up == null || Code.is(up, "java.lang.Object") || isMade(plain(up), up));
  }
  /** Whether what the fields of a new object start with is harmless. Without a constructor only plain values are. */
  private boolean starts(MethodDeclaration d, ASTNode value) {
    if (value == null) return true; if (d == null) return value instanceof Expression e && (Code.bare(e) instanceof NumberLiteral || Code.bare(e) instanceof BooleanLiteral || Code.bare(e) instanceof CharacterLiteral || Code.bare(e) instanceof StringLiteral || Code.bare(e) instanceof NullLiteral);
    Look look = new Look(d) { @Override public boolean visit(MethodInvocation n) { pure = false; return false; } @Override public boolean visit(ClassInstanceCreation n) { pure = false; return false; } }; value.accept(look); return look.pure;
  }
  /** The constructor of a class that takes nothing. */
  private static IMethodBinding plain(ITypeBinding t) { for (IMethodBinding m : t.getDeclaredMethods()) if (m.isConstructor() && m.getParameterTypes().length == 0) return m; return null; }
  private static boolean isGetter(MethodDeclaration d, IMethodBinding m) {
    List<Statement> all = Code.list(d.getBody()); return m.getParameterTypes().length == 0 && all.size() == 1 && all.get(0) instanceof ReturnStatement s && Code.own(s.getExpression()) instanceof IVariableBinding v && v.isField() && !Modifier.isVolatile(v.getModifiers()) && !v.getType().isArray() && v.getType().isEqualTo(m.getReturnType());
  }
  /** The declaration of a method when it stands in this file. */
  MethodDeclaration declared(IMethodBinding m) {
    if (own == null) { own = new HashMap<>(); r.unit.accept(new ASTVisitor() { @Override public boolean visit(MethodDeclaration n) { if (n.resolveBinding() != null) own.put(n.resolveBinding().getKey(), n); return true; } }); } return own.get(m.getMethodDeclaration().getKey());
  }
}
