import java.util.TreeMap;
import org.eclipse.jdt.core.dom.*;

/** new ArrayList<>() {{ add("a"); }}: a class of its own, made only to run a few statements. */
final class FlowBraces {
  private static final String ID = "DoubleBraceInitialization", FIX = "Replace with regular initialization";
  private final Report r; private final FlowCode c;
  FlowBraces(FlowCode code) { c = code; r = code.r; }

  void create(ClassInstanceCreation n) {
    AnonymousClassDeclaration own = n.getAnonymousClassDeclaration(); if (own == null || own.bodyDeclarations().size() != 1 || !(own.bodyDeclarations().get(0) instanceof Initializer start) || Modifier.isStatic(start.getModifiers()) || !r.on(ID)) return;
    Report.Problem p = r.add(ID, n.getType(), "The two braces make a class of its own, only to run statements on the new object"); ASTNode at = Code.outmost(n), up = at.getParent(); String made = r.text(n.getStartPosition(), own.getStartPosition()).stripTrailing(); Block body = start.getBody(); ITypeBinding in = own.resolveBinding(), of = n.getType().resolveBinding(); if (in == null || of == null || of.isInterface() || Modifier.isAbstract(of.getModifiers())) return;
    if (up instanceof VariableDeclarationFragment v && v.resolveBinding() != null) {
      ITypeBinding t = v.resolveBinding().getType(); if (t.isAnonymous()) t = t.getInterfaces().length > 0 ? t.getInterfaces()[0] : t.getSuperclass(); String name = v.getName().getIdentifier();
      if (up.getParent() instanceof VariableDeclarationStatement s && FlowCode.isListed(s)) { String text = body(body, in, t, name, r.line(s.getStartPosition())); if (text == null || collides(body, n, s) || !isSettled(v.resolveBinding(), body)) return; int end = c.tail(s); p.fix(FIX, n, made).fix(FIX, end, end, text); }
      if (up.getParent() instanceof FieldDeclaration f && f.fragments().size() == 1 && !(f.getParent() instanceof TypeDeclaration d && d.isInterface())) { String line = r.line(f.getStartPosition()), text = body(body, in, t, name, line + c.step(f.getStartPosition())); if (text == null) return; int end = c.tail(f); String gap = line.substring(0, line.indexOf('\n') + 1); p.fix(FIX, n, made).fix(FIX, end, end, text.isEmpty() ? "" : gap + line + (Modifier.isStatic(f.getModifiers()) ? "static {" : "{") + text + line + "}"); }
    } else if (up instanceof Assignment a && a.getRightHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN && a.getParent() instanceof ExpressionStatement s && Code.own(a.getLeftHandSide()) instanceof IVariableBinding v && !FlowCode.isRule(s)) {
      String line = r.line(s.getStartPosition()), text = body(body, in, v.getType(), r.text(a.getLeftHandSide()), line); if (text == null || collides(body, n, s) || !v.isField() && !isSettled(v, body)) return; int end = c.tail(s); if (FlowCode.isListed(s)) { p.fix(FIX, n, made).fix(FIX, end, end, text); return; }
      String deeper = line + c.step(s.getStartPosition()); p.fix(FIX, s.getStartPosition(), s.getStartPosition(), "{" + deeper).fix(FIX, n, made).fix(FIX, end, end, text.replace(line, deeper) + line + "}");
    }
  }
  /** The statements, each on a line of its own, with the variable in front of what belongs to the new object. Null when that isn't possible. */
  private String body(Block body, ITypeBinding in, ITypeBinding t, String name, String line) {
    TreeMap<Integer, Object[]> parts = new TreeMap<>(); boolean[] fits = { true }; int[] deep = { 0 }; body.accept(new ASTVisitor() {
      private boolean isMine(ITypeBinding of) { return of != null && in.getErasure().isSubTypeCompatible(of.getErasure()); }
      private void name(ASTNode n, IBinding b, ITypeBinding of, boolean known) { if (!isMine(of)) return; for (ASTNode up = n; up != body; up = up.getParent()) { ITypeBinding inner = up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : null; if (inner != null && inner.getErasure().isSubTypeCompatible(of.getErasure())) return; } fits[0] &= known && isOpen(b, of, in); parts.put(n.getStartPosition(), new Object[] { n.getStartPosition(), name + "." }); }
      @Override public boolean visit(MethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); if (m == null) fits[0] = false; else if (n.getExpression() == null) name(n, m, m.getDeclaringClass(), has(t, m)); else if (n.getExpression() instanceof ThisExpression s && s.getQualifier() == null && deep[0] == 0) fits[0] &= has(t, m) && isOpen(m, m.getDeclaringClass(), in); return true; }
      @Override public boolean visit(SuperMethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); if (deep[0] > 0) return true; if (m == null || n.getQualifier() != null || !has(t, m) || !isOpen(m, m.getDeclaringClass(), in)) fits[0] = false; else parts.put(n.getStartPosition(), new Object[] { n.getName().getStartPosition(), name + "." }); return true; }
      @Override public boolean visit(SimpleName n) { StructuralPropertyDescriptor role = n.getLocationInParent(); if (n.resolveBinding() instanceof IVariableBinding v && v.isField() && role != QualifiedName.NAME_PROPERTY && role != FieldAccess.NAME_PROPERTY && role != SuperFieldAccess.NAME_PROPERTY) name(n, v, v.getDeclaringClass(), v.getDeclaringClass() != null && t.getErasure().isSubTypeCompatible(v.getDeclaringClass().getErasure())); return false; }
      @Override public boolean visit(FieldAccess n) { IVariableBinding v = n.resolveFieldBinding(); if (n.getExpression() instanceof ThisExpression s && s.getQualifier() == null && deep[0] == 0) fits[0] &= v != null && v.getDeclaringClass() != null && t.getErasure().isSubTypeCompatible(v.getDeclaringClass().getErasure()) && isOpen(v, v.getDeclaringClass(), in); return true; }
      @Override public boolean visit(ThisExpression n) { if (n.getQualifier() == null && deep[0] == 0) parts.put(n.getStartPosition(), new Object[] { Code.end(n), name }); return false; } @Override public boolean visit(SuperFieldAccess n) { fits[0] &= deep[0] > 0; return true; } @Override public boolean visit(SuperMethodReference n) { fits[0] &= deep[0] > 0; return true; }
      @Override public boolean visit(AnonymousClassDeclaration n) { deep[0]++; return true; } @Override public void endVisit(AnonymousClassDeclaration n) { deep[0]--; } @Override public boolean visit(TypeDeclarationStatement n) { deep[0]++; return true; } @Override public void endVisit(TypeDeclarationStatement n) { deep[0]--; }
    }); if (!fits[0]) return null; StringBuilder out = new StringBuilder(); int from = body.getStartPosition() + 1;
    for (Object one : body.statements()) { ASTNode s = (ASTNode) one; String old = r.line(s.getStartPosition()); out.append(line).append(text(from, c.tail(s), parts).strip().replace(old, line)); from = c.tail(s); } String rest = r.text(from, Code.end(body) - 1).strip(); return rest.isEmpty() ? out.toString() : out.append(line).append(rest).toString();
  }
  private String text(int from, int to, TreeMap<Integer, Object[]> parts) { StringBuilder out = new StringBuilder(); for (var one : parts.subMap(from, to).entrySet()) { out.append(r.text, from, one.getKey()).append(one.getValue()[1]); from = (int) one.getValue()[0]; } return out.append(r.text, from, to).toString(); }
  /** Whether a member can also be used from outside of the class. */
  private static boolean isOpen(IBinding b, ITypeBinding of, ITypeBinding in) { return Modifier.isPublic(b.getModifiers()) || of.isInterface() || !Modifier.isPrivate(b.getModifiers()) && of.getPackage() != null && in.getPackage() != null && of.getPackage().isEqualTo(in.getPackage()); }
  /** Whether a method can be called on a variable of a type. */
  private static boolean has(ITypeBinding t, IMethodBinding m) {
    if (t == null) return false; for (IMethodBinding own : t.getErasure().getDeclaredMethods()) if (own.getName().equals(m.getName()) && java.util.Arrays.equals(java.util.Arrays.stream(own.getParameterTypes()).map(Code::name).toArray(), java.util.Arrays.stream(m.getMethodDeclaration().getParameterTypes()).map(Code::name).toArray())) return true;
    for (ITypeBinding up : t.getInterfaces()) if (has(up, m)) return true; return has(t.getSuperclass(), m) || t.isInterface() && Code.is(m.getDeclaringClass(), "java.lang.Object");
  }
  /** Whether a variable of the statements would meet another with its name. */
  private static boolean collides(Block body, ClassInstanceCreation n, Statement s) {
    java.util.Set<String> own = new java.util.HashSet<>(); for (Object one : body.statements()) if (one instanceof VariableDeclarationStatement v) for (Object f : v.fragments()) own.add(((VariableDeclaration) f).getName().getIdentifier()); else if (one instanceof TypeDeclarationStatement) return true; if (own.isEmpty()) return false;
    boolean[] met = { false }; Code.around(s, BodyDeclaration.class).accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode one) { return one != n; } @Override public boolean visit(SimpleName one) { met[0] |= own.contains(one.getIdentifier()); return false; } }); return met[0];
  }
  /** A lambda or a class in the statements may only use a variable that is never set again. */
  private static boolean isSettled(IVariableBinding v, Block body) { boolean[] inner = { false }; body.accept(new ASTVisitor() { @Override public boolean visit(LambdaExpression n) { inner[0] = true; return false; } @Override public boolean visit(AnonymousClassDeclaration n) { inner[0] = true; return false; } }); return !inner[0] || Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal(); }
}
