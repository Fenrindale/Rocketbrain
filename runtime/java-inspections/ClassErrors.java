import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Exceptions, output of the program and what a compiler is slow at. */
final class ClassErrors extends ASTVisitor {
  private final Report r;
  ClassErrors(Report report) { r = report; }

  // ---- System.out, but not for an exception: another inspection speaks about that
  @Override public boolean visit(SimpleName n) { if (n.getIdentifier().equals("out") || n.getIdentifier().equals("err")) prints(n); return true; }
  private void prints(SimpleName n) {
    if (!r.on("SystemOutErr") || !(n.resolveBinding() instanceof IVariableBinding v) || !v.isField() || !Code.is(v.getDeclaringClass(), "java.lang.System") || Code.around(n, ImportDeclaration.class) != null) return; Expression whole = Code.reference(n);
    ASTNode at = whole.getParent() instanceof MethodInvocation m && m.getExpression() == whole ? m : whole; if (at instanceof MethodInvocation m && m.getName().getIdentifier().startsWith("print") && m.arguments().size() == 1 && !(Code.bare((Expression) m.arguments().get(0)) instanceof ConditionalExpression) && Code.isA(Code.type((Expression) m.arguments().get(0)), "java.lang.Throwable")) return; Report.Problem problem = r.add("SystemOutErr", at, "'System." + n.getIdentifier() + "' goes past every logger"); if (at instanceof MethodInvocation m) new ClassLogs(r).log(problem, m, n.getIdentifier().equals("err"));
  }

  // ---- initCause()
  @Override public boolean visit(MethodInvocation n) {
    String name = n.getName().getIdentifier(); if (name.equals("initCause") && n.arguments().size() == 1 && r.on("UnnecessaryInitCause")) cause(n); if (name.equals("orElseThrow") && n.arguments().size() == 1 && r.on("ThrowableSupplierOnlyThrowException")) supplies(n);
    if (n.arguments().size() >= MANY && r.on("JavacQuirks")) many(n, n.resolveMethodBinding(), n.typeArguments(), n.arguments(), n.getName()); return true;
  }
  @Override public boolean visit(SuperMethodInvocation n) { if (n.arguments().size() >= MANY && r.on("JavacQuirks")) many(n, n.resolveMethodBinding(), n.typeArguments(), n.arguments(), n.getName()); return true; }
  private void cause(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null || !Code.is(m.getDeclaringClass(), "java.lang.Throwable") && !Code.isA(m.getDeclaringClass(), "java.lang.Throwable")) return; Expression on = Code.bare(n.getExpression()), given = (Expression) n.arguments().get(0); if (Code.isNull(given)) return;
    ClassInstanceCreation made = on instanceof ClassInstanceCreation c ? c : made(on, n, given); if (made == null || !takesCause(made, Code.type(given))) return; Report.Problem problem = r.add("UnnecessaryInitCause", n.getName(), "The constructor of '" + made.getType() + "' takes the cause itself"); if (on != made && !Code.uses(given, (IVariableBinding) ((SimpleName) on).resolveBinding()).isEmpty()) return; String title = "Remove 'Throwable.initCause()' call";
    // What is left of the call must still be a statement.
    if (on != made && n.getParent() instanceof LambdaExpression l && Code.single(l.resolveTypeBinding()) instanceof IMethodBinding one && Code.isPrimitive(one.getReturnType(), "void")) return;
    int close = made.getAnonymousClassDeclaration() == null ? Code.end(made) - 1 : r.text.lastIndexOf(')', made.getAnonymousClassDeclaration().getStartPosition()); if (made.arguments().isEmpty()) problem.fix(title, close, close, r.text(given)); else { int at = Code.end((ASTNode) made.arguments().get(made.arguments().size() - 1)); problem.fix(title, at, at, ", " + r.text(given)); }
    if (on == made && n.getParent() instanceof ExpressionStatement) problem.fix(title, n.getStartPosition(), made.getStartPosition(), "").fix(title, Code.end(made), Code.end(n), ""); else if (on == made) problem.fix(title, Code.end(n.getExpression()), Code.end(n), ""); else if (n.getParent() instanceof ExpressionStatement s) { if (s.getParent() instanceof Block || s.getParent() instanceof SwitchStatement) new DeclarationEdits(r).code(problem, title, s); else problem.fix(title, s, "{ }"); } else problem.fix(title, n, r.text(n.getExpression()));
  }
  /** The object that a variable holds when its cause is set: the last one it got before, in the same block. */
  private ClassInstanceCreation made(Expression on, MethodInvocation n, Expression given) {
    if (!(on instanceof SimpleName name) || !(name.resolveBinding() instanceof IVariableBinding v) || v.isField() || v.isParameter() || !(r.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d) || !(d.getParent() instanceof VariableDeclarationStatement set)) return null;
    ASTNode in = n; while (in != null && !(in instanceof Block) && !(in instanceof SwitchStatement) && !(in instanceof BodyDeclaration)) in = in.getParent(); ASTNode body = Code.body(d); Expression value = d.getInitializer(); Statement from = set;
    for (SimpleName use : Code.uses(body, v)) if (use.getStartPosition() < n.getStartPosition() && Code.isWritten(use)) { if (!Code.isSet(use) || !(Code.outmost(use).getParent() instanceof Assignment a) || !(a.getParent() instanceof ExpressionStatement s)) return null; value = a.getRightHandSide(); from = s; }
    if (value == null || !(Code.bare(value) instanceof ClassInstanceCreation made) || from.getParent() != in) return null;
    // What the cause is made of has to be there already, and must not change in between.
    boolean[] late = { false }; int start = from.getStartPosition(); given.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { if (x.resolveBinding() instanceof IVariableBinding w && !w.isField() && !w.isEqualTo(v) && r.unit.findDeclaringNode(w) instanceof VariableDeclaration e) { late[0] |= e.getStartPosition() > start && e.getStartPosition() < given.getStartPosition(); for (SimpleName use : Code.uses(body, w)) late[0] |= Code.isWritten(use) && use.getStartPosition() > start && use.getStartPosition() < n.getStartPosition(); } return true; } }); return late[0] ? null : made;
  }
  private static boolean isOpen(IMethodBinding m, ASTNode from) {
    if (Modifier.isPublic(m.getModifiers())) return true; ASTNode top = from; while (top.getParent() != null && !(top.getParent() instanceof CompilationUnit)) top = top.getParent(); ITypeBinding in = top instanceof AbstractTypeDeclaration t ? t.resolveBinding() : null, of = m.getDeclaringClass().getErasure(); while (of.getDeclaringClass() != null) of = of.getDeclaringClass();
    return in != null && (Modifier.isPrivate(m.getModifiers()) ? in.getErasure().isEqualTo(of.getErasure()) : in.getPackage() != null && in.getPackage().isEqualTo(of.getPackage()));
  }
  /** Whether another constructor of the same class takes the same arguments and the cause behind them. */
  private static boolean takesCause(ClassInstanceCreation c, ITypeBinding cause) {
    ITypeBinding type = c.getType().resolveBinding(); IMethodBinding now = c.resolveConstructorBinding(); if (type == null || now == null || cause == null) return false; List<?> given = c.arguments();
    for (IMethodBinding m : type.getErasure().getDeclaredMethods()) { ITypeBinding[] wanted = m.getParameterTypes(); if (!m.isConstructor() || wanted.length != given.size() + 1 || !isOpen(m, c) || !cause.isAssignmentCompatible(wanted[given.size()])) continue; boolean fits = true; for (int i = 0; i < given.size(); i++) { ITypeBinding own = Code.type((Expression) given.get(i)); fits &= own != null && own.isAssignmentCompatible(wanted[i]); } if (fits) return true; } return false;
  }

  // ---- orElseThrow(() -> { throw … })
  private void supplies(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null || !m.getDeclaringClass().getErasure().getQualifiedName().startsWith("java.util.Optional") || !(n.arguments().get(0) instanceof LambdaExpression l) || !(l.getBody() instanceof Block b)) return; List<ThrowStatement> all = new ArrayList<>(); boolean[] gives = { false };
    b.accept(new ASTVisitor() { @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } @Override public boolean visit(TypeDeclarationStatement x) { return false; } @Override public boolean visit(ReturnStatement x) { gives[0] = true; return false; } @Override public boolean visit(ThrowStatement x) { all.add(x); gives[0] |= x.getExpression() instanceof NullLiteral || isKept(x, b); return true; } });
    if (gives[0] || all.isEmpty()) return; Report.Problem problem = r.add("ThrowableSupplierOnlyThrowException", n.getName(), "The supplier throws the exception itself, but 'orElseThrow()' wants to get it"); String title = "Replace 'throw' with 'return' in lambda";
    if (b.statements().size() == 1 && b.statements().get(0) instanceof ThrowStatement t) { problem.fix(title, b, r.text(t.getExpression())); return; }
    // The results need a type that may be thrown here: an error beside a RuntimeException would make a Throwable of both. A switch that gives a value can't be left by "return".
    if (all.stream().noneMatch(one -> all.stream().allMatch(t -> isBelow(t, one))) && all.stream().anyMatch(t -> !Code.isA(Code.type(t.getExpression()), "java.lang.RuntimeException"))) return;
    for (ThrowStatement t : all) if (!isInValue(t, b)) { boolean isRule = t.getParent() instanceof SwitchStatement && Code.before(t) instanceof SwitchCase at && at.isSwitchLabeledRule(); problem.fix(title, t.getStartPosition(), t.getStartPosition() + 5, isRule ? "{ return" : "return"); if (isRule) problem.fix(title, Code.end(t), Code.end(t), " }"); }
  }

  private static boolean isBelow(ThrowStatement t, ThrowStatement above) { ITypeBinding own = Code.type(t.getExpression()), up = Code.type(above.getExpression()); return own != null && up != null && own.isAssignmentCompatible(up); }
  private static boolean isInValue(ASTNode n, Block b) { for (ASTNode up = n; up != b; up = up.getParent()) if (up instanceof SwitchExpression) return true; return false; }
  /** Whether an exception doesn't get out of a block. */
  private static boolean isKept(ThrowStatement t, Block b) {
    ASTNode from = t; for (ASTNode up = t.getParent(); up != b; from = up, up = up.getParent()) if (up instanceof TryStatement around) {
      if (around.getFinally() != null && around.getFinally() != from && !around.getFinally().statements().isEmpty() && (Code.leaves(around.getFinally()) || Code.isLoop((ASTNode) around.getFinally().statements().getLast()))) return true; if (around.getBody() != from) continue; ITypeBinding type = Code.type(t.getExpression());
      for (Object item : around.catchClauses()) { Type caught = ((CatchClause) item).getException().getType(); for (Object one : caught instanceof UnionType u ? u.types() : List.of(caught)) { ITypeBinding c = ((Type) one).resolveBinding(); if (type == null || c == null || Code.isA(type, c.getErasure().getQualifiedName()) || Code.isA(c, type.getErasure().getQualifiedName())) return true; } }
    } return false;
  }

  // ---- calls that take the compiler long
  private static final int MANY = 52;
  private void many(Expression n, IMethodBinding m, List<?> given, List<?> all, SimpleName name) {
    if (m == null || !m.isVarargs() || !given.isEmpty() || m.getMethodDeclaration().getTypeParameters().length == 0) return; int open = 0; for (Object item : all) if (isOpen((Expression) item)) open++; if (open < MANY) return;
    // Types that nobody can write down can't be told to the compiler either.
    for (ITypeBinding t : m.getTypeArguments()) if (isUnsaid(t)) return;
    int to = Code.end(name); Report.Problem problem = r.add("JavacQuirks", n.getStartPosition(), to, "The compiler has to find out the types of " + open + " arguments together, which takes long"); StringBuilder types = new StringBuilder(); for (ITypeBinding t : m.getTypeArguments()) { if (!LayoutTypes.isNamed(t)) return; types.append(types.isEmpty() ? "" : ", ").append(LayoutTypes.text(t, n)); }
    if (types.isEmpty()) return; int at = name.getStartPosition(); String on = n instanceof MethodInvocation call && call.getExpression() == null ? host(n, m) : ""; if (on != null) problem.fix("Add explicit type arguments", at, at, on + "<" + types + ">");
  }
  private static boolean isUnsaid(ITypeBinding t) {
    if (t == null) return false; if (t.isIntersectionType() || t.isNullType()) return true; if (t.isWildcardType()) return isUnsaid(t.getBound()); if (t.isArray()) return isUnsaid(t.getElementType()); for (ITypeBinding one : t.getTypeArguments()) if (isUnsaid(one)) return true; return false;
  }
  /** What a call without anything before its name goes to. */
  private static String host(ASTNode at, IMethodBinding m) {
    if (Modifier.isStatic(m.getModifiers())) return LayoutTypes.text(m.getDeclaringClass().getErasure(), at) + ".";
    for (ASTNode up = at; up != null; up = up.getParent()) { ITypeBinding in = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (in == null) continue; if (Code.isA(in, m.getDeclaringClass().getErasure().getQualifiedName())) return in == own(at) ? "this." : in.isAnonymous() ? null : in.getErasure().getName() + ".this."; } return null;
  }
  private static ITypeBinding own(ASTNode at) { while (!(at instanceof AbstractTypeDeclaration) && !(at instanceof AnonymousClassDeclaration)) at = at.getParent(); return at instanceof AbstractTypeDeclaration t ? t.resolveBinding() : ((AnonymousClassDeclaration) at).resolveBinding(); }
  /** Whether the type of an expression depends on the place it stands in. */
  private static boolean isOpen(Expression e) {
    e = Code.bare(e); if (e instanceof LambdaExpression || e instanceof MethodReference || e instanceof SwitchExpression) return true; if (e instanceof ConditionalExpression c) return !isPlain(c.getThenExpression()) || !isPlain(c.getElseExpression()); if (e instanceof ClassInstanceCreation c) return c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty();
    return e instanceof MethodInvocation m && m.typeArguments().isEmpty() && m.resolveMethodBinding() instanceof IMethodBinding b && b.getMethodDeclaration().getTypeParameters().length > 0 && mentions(b.getMethodDeclaration().getReturnType(), b.getMethodDeclaration());
  }
  /** Whether an expression is a number or a boolean by itself, or null. */
  private static boolean isPlain(Expression e) {
    e = Code.bare(e); if (Code.isNull(e)) return true; if (e instanceof ConditionalExpression c) return isPlain(c.getThenExpression()) && isPlain(c.getElseExpression());
    ITypeBinding t = e instanceof MethodInvocation c && c.typeArguments().isEmpty() && c.resolveMethodBinding() != null ? c.resolveMethodBinding().getMethodDeclaration().getReturnType() : Code.type(e); return t != null && (t.isPrimitive() || Code.isBox(t));
  }
  private static boolean mentions(ITypeBinding t, IMethodBinding m) {
    if (t.isTypeVariable()) return m.isEqualTo(t.getDeclaringMethod()); if (t.isArray()) return mentions(t.getElementType(), m); if (t.isWildcardType()) return t.getBound() != null && mentions(t.getBound(), m); for (ITypeBinding one : t.getTypeArguments()) if (mentions(one, m)) return true; return false;
  }

  // ---- @ScheduledForRemoval
  @Override public boolean visit(MarkerAnnotation n) { removal(n); return true; }
  @Override public boolean visit(NormalAnnotation n) { if (n.values().isEmpty()) removal(n); return true; }
  private void removal(Annotation n) {
    if (!r.on("RedundantScheduledForRemovalAnnotation") || !n.getTypeName().getFullyQualifiedName().endsWith("ScheduledForRemoval") || !Code.is(n.resolveTypeBinding(), "org.jetbrains.annotations.ApiStatus.ScheduledForRemoval")) return; List<?> all = n.getParent() instanceof BodyDeclaration d ? d.modifiers() : List.of();
    for (Object item : all) if (item instanceof Annotation a && Code.is(a.resolveTypeBinding(), "java.lang.Deprecated")) {
      MemberValuePair told = null; if (a instanceof NormalAnnotation full) for (Object pair : full.values()) if (((MemberValuePair) pair).getName().getIdentifier().equals("forRemoval")) told = (MemberValuePair) pair; boolean isTold = told != null && Boolean.TRUE.equals(told.getValue().resolveConstantExpressionValue());
      Report.Problem problem = r.add("RedundantScheduledForRemovalAnnotation", n, isTold ? "'@Deprecated' says already that this will be removed" : "'@Deprecated(forRemoval = true)' says the same"); String title = isTold ? "Remove annotation" : "Replace @ScheduledForRemoval with 'forRemoval' attribute in @Deprecated annotation";
      int to = Code.end(n); while (to < r.text.length() && Character.isWhitespace(r.text.charAt(to))) to++; problem.fix(title, n.getStartPosition(), to, ""); ClassImports.leave(r, problem, title, n); if (isTold) return;
      if (told != null) problem.fix(title, told.getValue(), "true"); else if (a instanceof NormalAnnotation full && !full.values().isEmpty()) { int at = Code.end((ASTNode) full.values().get(full.values().size() - 1)); problem.fix(title, at, at, ", forRemoval = true"); } else problem.fix(title, a, "@" + a.getTypeName() + "(forRemoval = true)"); return;
    }
  }
}
