import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Whether an expression or a method changes something besides giving its result. */
final class ExpressionPurity {
  private final Report r; private final Map<String, Boolean> known = new HashMap<>();
  ExpressionPurity(Report report) { r = report; }

  /** Whether nothing but the result remains of a call. */
  boolean isPure(IMethodBinding m) {
    if (m == null) return false; m = m.getMethodDeclaration(); ITypeBinding in = m.getDeclaringClass(); if (in == null) return false;
    if (m.isConstructor() && !in.isFromSource()) return MADE.matcher(in.getErasure().getQualifiedName() + "/" + m.getParameterTypes().length).matches() && !(m.getParameterTypes().length > 0 && m.getParameterTypes()[0].isArray() && Code.is(in, "java.lang.String")); if (!m.isConstructor() && Code.isPrimitive(m.getReturnType(), "void")) return false; if (!in.isFromSource()) return ExpressionLibrary.isPure(m);
    Boolean before = known.get(m.getKey()); if (before != null) return before; known.put(m.getKey(), true); boolean pure = isPureSource(m, in); known.put(m.getKey(), pure); return pure;
  }
  /** Whether a method of the code stands in for one of the library that only gives a result. */
  boolean isPureAbove(IMethodBinding m) { if (m.getDeclaringClass().isFromSource()) for (IMethodBinding now = Code.overridden(m); now != null; now = Code.overridden(now)) if (!now.getDeclaringClass().isFromSource() && ExpressionLibrary.isPure(now.getMethodDeclaration())) return true; return false; }
  /** Whether the fields of all other objects are the same after a call. */
  boolean isKeeping(IMethodBinding m) {
    if (m == null) return false; if (isPure(m)) return true; m = m.getMethodDeclaration(); return Code.is(m.getDeclaringClass(), "java.util.Objects") && m.getName().startsWith("requireNonNull") || Code.isPrimitive(m.getReturnType(), "void") && (m.getDeclaringClass().isFromSource() ? isPureSource(m, m.getDeclaringClass()) : Code.is(m.getDeclaringClass(), "java.io.PrintStream") && m.getName().startsWith("print"));
  }
  /** Constructors of the library that only make the object, some of them without a parameter only. */
  private static final Pattern MADE = Pattern.compile("java\\.(lang\\.(Object|String|StringBuilder|StringBuffer|Integer|Long|Short|Byte|Character|Boolean|Double|Float|ref\\.\\w+Reference)|math\\.\\w+|io\\.(File|StringReader|ByteArrayInputStream)|util\\.(ArrayList|LinkedList|ArrayDeque|Vector|Stack|HashMap|LinkedHashMap|TreeMap|Hashtable|IdentityHashMap|WeakHashMap|HashSet|LinkedHashSet|TreeSet|UUID|Date|AbstractMap\\.\\w+)|util\\.concurrent\\.(ConcurrentLinked\\w+|ConcurrentSkipList\\w+|CopyOnWrite\\w+|CompletableFuture|Semaphore|atomic\\.\\w+|locks\\.ReentrantLock))/\\d+|java\\.(util\\.BitSet|util\\.concurrent\\.ConcurrentHashMap|io\\.StringWriter)/0");
  /** What happens before the first line of a constructor. Of a class in another file only the fields are known. */
  private boolean isBegun(IMethodBinding m, ITypeBinding in, MethodDeclaration d) {
    AbstractTypeDeclaration type = r.unit.findDeclaringNode(in) instanceof AbstractTypeDeclaration here ? here : null; ITypeBinding above = in.getSuperclass();
    if (d != null) return !d.getBody().statements().isEmpty() && d.getBody().statements().get(0) instanceof ConstructorInvocation || type != null && !(type instanceof TypeDeclaration t && t.getSuperclassType() != null) && isFilled(type);
    if (!m.isDefaultConstructor()) return false;
    if (type != null) { for (Object item : type.bodyDeclarations()) if (item instanceof BodyDeclaration part && !Modifier.isStatic(part.getModifiers())) if (part instanceof Initializer || part instanceof FieldDeclaration f && !((List<?>) f.fragments()).stream().allMatch(one -> isWritten(((VariableDeclaration) one).getInitializer()))) return false; }
    else for (IVariableBinding v : in.getDeclaredFields()) if (!Modifier.isStatic(v.getModifiers()) && !v.getType().isPrimitive() && !Code.is(v.getType(), "java.lang.String")) return false;
    if (above == null || Code.is(above, "java.lang.Object")) return true; for (IMethodBinding up : above.getTypeDeclaration().getDeclaredMethods()) if (up.isConstructor() && up.getParameterTypes().length == 0) return isPure(up); return false;
  }
  private static boolean isWritten(Expression e) { e = Code.bare(e); return e == null || e instanceof NumberLiteral || e instanceof StringLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof NullLiteral || e instanceof TextBlock; }
  /** Whether the fields get their first values without a call. */
  private static boolean isFilled(AbstractTypeDeclaration type) {
    boolean[] plain = { true }; for (Object item : type.bodyDeclarations()) if (item instanceof BodyDeclaration part && !Modifier.isStatic(part.getModifiers()) && (part instanceof FieldDeclaration || part instanceof Initializer)) part.accept(new ASTVisitor() {
      private boolean stop() { plain[0] = false; return false; }
      private boolean write(Expression to) { return Code.variable(to) instanceof IVariableBinding v && (!v.isField() || !Modifier.isStatic(v.getModifiers())) && !(Code.bare(to) instanceof ArrayAccess) || stop(); }
      @Override public boolean visit(MethodInvocation n) { return stop(); }
      @Override public boolean visit(SuperMethodInvocation n) { return stop(); }
      @Override public boolean visit(ClassInstanceCreation n) { return stop(); }
      @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(Assignment n) { return write(n.getLeftHandSide()); }
      @Override public boolean visit(PostfixExpression n) { return write(n.getOperand()); }
      @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || write(n.getOperand()); }
    }); return plain[0];
  }
  /** Whether another class can put its own method in the place of this one. */
  static boolean isOpen(IMethodBinding m, ITypeBinding in) { int how = m.getModifiers(); return !Modifier.isStatic(how) && !Modifier.isPrivate(how) && !Modifier.isFinal(how) && !Modifier.isFinal(in.getModifiers()) && !in.isRecord() && !in.isAnonymous() && !m.isConstructor(); }
  private boolean isPureSource(IMethodBinding m, ITypeBinding in) {
    ASTNode node = r.unit.findDeclaringNode(m); if (m.isConstructor() && !isBegun(m, in, node instanceof MethodDeclaration own ? own : null)) return false; if (!(node instanceof MethodDeclaration d)) return m.isConstructor() || in.isRecord() && !Modifier.isStatic(m.getModifiers()) || in.isEnum() && m.getName().equals("values");
    if (d.getBody() == null) return false; Statement only = d.getBody().statements().size() == 1 ? (Statement) d.getBody().statements().get(0) : null;
    if (d.parameters().isEmpty() && only instanceof ReturnStatement s && Code.own(s.getExpression()) instanceof IVariableBinding v && v.isField()) return true;
    if (isOpen(m, in)) return false;
    // More than one call is not looked at: the original stops there too.
    int[] calls = { 0 }; boolean[] pure = { true }; IMethodBinding own = m;
    d.getBody().accept(new ASTVisitor() {
      private void call(IMethodBinding other) { if (++calls[0] > 1 || other == null || !own.isEqualTo(other.getMethodDeclaration()) && !isPure(other)) pure[0] = false; }
      private void write(Expression to) {
        Expression at = Code.bare(to); while (at instanceof ArrayAccess a) { at = Code.bare(a.getArray()); if (!(Code.own(at) instanceof IVariableBinding v && !v.isField() && r.unit.findDeclaringNode(v) instanceof VariableDeclaration made && Code.bare(made.getInitializer()) instanceof ArrayCreation)) pure[0] = false; }
        // A constructor fills the fields of the new object.
        IVariableBinding v = Code.variable(at); if (v == null || v.isField() && !(own.isConstructor() && !Modifier.isStatic(v.getModifiers()) && own.getDeclaringClass().isEqualTo(v.getDeclaringClass()) && (at instanceof SimpleName || at instanceof FieldAccess f && f.getExpression() instanceof ThisExpression))) pure[0] = false;
      }
      @Override public boolean visit(Assignment n) { write(n.getLeftHandSide()); return true; }
      @Override public boolean visit(PostfixExpression n) { write(n.getOperand()); return true; }
      @Override public boolean visit(PrefixExpression n) { if (n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) write(n.getOperand()); return true; }
      @Override public boolean visit(MethodInvocation n) { call(n.resolveMethodBinding()); return true; }
      @Override public boolean visit(SuperMethodInvocation n) { call(n.resolveMethodBinding()); return true; }
      @Override public boolean visit(ConstructorInvocation n) { call(n.resolveConstructorBinding()); return true; }
      @Override public boolean visit(SuperConstructorInvocation n) { call(n.resolveConstructorBinding()); return true; }
      @Override public boolean visit(ClassInstanceCreation n) { call(n.resolveConstructorBinding()); return false; }
      @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(TryStatement n) { pure[0] = false; return false; }
      @Override public boolean visit(TypeDeclarationStatement n) { pure[0] = false; return false; }
    });
    return pure[0];
  }

  /** The parts of an expression that do something, from left to right. Empty when only the value counts. */
  List<Expression> effects(Expression in) {
    List<Expression> found = new ArrayList<>(); if (in == null) return found;
    in.accept(new ASTVisitor() {
      private boolean take(Expression n) { found.add(n); return false; }
      @Override public boolean visit(Assignment n) { return take(n); }
      @Override public boolean visit(PostfixExpression n) { return take(n); }
      @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || take(n); }
      @Override public boolean visit(MethodInvocation n) { return isPure(n.resolveMethodBinding()) || take(n); }
      @Override public boolean visit(SuperMethodInvocation n) { return isPure(n.resolveMethodBinding()) || take(n); }
      @Override public boolean visit(ClassInstanceCreation n) { IMethodBinding m = n.resolveConstructorBinding(); return n.getAnonymousClassDeclaration() == null && (m == null || isPure(m) || take(n)); }
      @Override public boolean visit(LambdaExpression n) { return false; }
    });
    return found;
  }
  boolean hasEffect(Expression e) { return !effects(e).isEmpty(); }
}
