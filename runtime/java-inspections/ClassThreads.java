import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Locks: what they are held on, and what is done while they are held. */
final class ClassThreads extends ASTVisitor {
  private final Report r; private final DeclarationEdits edits;
  ClassThreads(Report report) { r = report; edits = new DeclarationEdits(report); }

  @Override public boolean visit(MethodInvocation n) { if (n.getName().getIdentifier().equals("wait")) waits(n.getName(), n.resolveMethodBinding()); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { if (n.getName().getIdentifier().equals("wait")) waits(n.getName(), n.resolveMethodBinding()); return true; }
  /** wait() gives back only the lock of its own object. */
  private void waits(SimpleName name, IMethodBinding m) {
    if (!r.on("WaitWhileHoldingTwoLocks") || m == null || !Code.is(m.getDeclaringClass(), "java.lang.Object")) return; int locks = 0; ASTNode from = name;
    for (ASTNode up = name.getParent(); up != null; from = up, up = up.getParent()) {
      if (up instanceof LambdaExpression) return; if (up instanceof SynchronizedStatement s && s.getBody() == from) locks++; if (up instanceof MethodDeclaration d && Modifier.isSynchronized(d.getModifiers())) locks++; if (up instanceof BodyDeclaration) break;
    }
    if (locks > 1) r.add("WaitWhileHoldingTwoLocks", name, "'wait()' gives back one lock, but " + (locks == 2 ? "two" : locks) + " are held here");
  }

  @Override public boolean visit(SynchronizedStatement n) {
    ITypeBinding type = r.on("SynchronizeOnValueBasedClass") && Code.type(n.getExpression()) instanceof ITypeBinding own && !own.isPrimitive() ? valued(n.getExpression(), 0) : null; if (type == null) return true;
    r.add("SynchronizeOnValueBasedClass", n.getExpression(), "'" + type.getErasure().getName() + "' is a class of values: its objects have no lock of their own that one could rely on"); return true;
  }
  /** The class of values that an object certainly has, also when the code only calls it an Object. Null for any other. */
  private static ITypeBinding valued(Expression e, int depth) {
    e = Code.bare(e); ITypeBinding type = Code.type(e); if (type != null && type.isPrimitive()) type = e.getAST().resolveWellKnownType("java.lang." + Code.boxed(type)); if (isValue(type)) return type; if (depth > 8) return null;
    if (e instanceof CastExpression c) return valued(c.getExpression(), depth + 1); if (e instanceof Assignment a) return a.getOperator() == Assignment.Operator.ASSIGN ? valued(a.getRightHandSide(), depth + 1) : null; if (e instanceof ConditionalExpression c) return same(List.of(c.getThenExpression(), c.getElseExpression()), depth);
    IVariableBinding v = Code.variable(e); if (v == null || v.isField() || !(e.getRoot() instanceof CompilationUnit unit)) return null; type = asked(e, v); if (type != null || !(unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d)) return type; Expression last = ClassMirrors.last(e, v, d); if (last != null) return valued(last, depth + 1);
    List<Expression> all = new java.util.ArrayList<>(); if (d.getInitializer() != null) all.add(d.getInitializer()); for (SimpleName use : Code.uses(Code.body(d), v)) if (Code.isSet(use)) all.add(((Assignment) Code.outmost(use).getParent()).getRightHandSide()); else if (Code.isWritten(use)) return null; return same(all, depth);
  }
  /** The one class that all of them have. */
  private static ITypeBinding same(List<Expression> all, int depth) { ITypeBinding found = null; for (Expression e : all) { ITypeBinding type = valued(e, depth + 1); if (type == null || found != null && !found.getErasure().isEqualTo(type.getErasure())) return null; found = type; } return found; }
  /** if (o instanceof Integer) … o …: the class of values that a condition around the place asked for. */
  private static ITypeBinding asked(Expression e, IVariableBinding v) {
    ASTNode from = e; for (ASTNode up = e.getParent(); up != null && !(up instanceof BodyDeclaration); from = up, up = up.getParent()) {
      Expression condition = up instanceof IfStatement i && i.getThenStatement() == from ? i.getExpression() : up instanceof WhileStatement w && w.getBody() == from ? w.getExpression() : null; ITypeBinding type = condition == null ? null : asked(condition, v, 0);
      if (type != null) return Code.uses(from, v).stream().anyMatch(use -> Code.isWritten(use) && (use.getStartPosition() < e.getStartPosition() || Code.loop(e) != null)) ? null : type;
    }
    return null;
  }
  private static ITypeBinding asked(Expression condition, IVariableBinding v, int depth) {
    Expression c = Code.bare(condition); if (depth < 20 && c instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND) { List<Object> all = new java.util.ArrayList<>(List.of(i.getLeftOperand(), i.getRightOperand())); all.addAll(i.extendedOperands()); for (Object item : all) { ITypeBinding type = asked((Expression) item, v, depth + 1); if (type != null) return type; } }
    Expression on = c instanceof InstanceofExpression i ? i.getLeftOperand() : c instanceof PatternInstanceofExpression i ? i.getLeftOperand() : null; if (on == null || !v.isEqualTo(Code.variable(on))) return null;
    ITypeBinding type = c instanceof InstanceofExpression i ? i.getRightOperand().resolveBinding() : ((PatternInstanceofExpression) c).getPattern() instanceof TypePattern p ? Code.declaredType(p.getPatternVariable2()) : null; return isValue(type) ? type : null;
  }
  private static boolean isValue(ITypeBinding t) {
    if (t == null || t.isPrimitive() || t.isArray()) return false; if (t.isTypeVariable() || t.isCapture()) { for (ITypeBinding bound : t.getTypeBounds()) if (isValue(bound)) return true; return false; }
    return Code.hasAnnotation(t.getErasure(), "jdk.internal.ValueBased");
  }

  // ---- if (x == null) synchronized (…) { if (x == null) x = …; }
  @Override public boolean visit(IfStatement n) {
    if (!r.on("DoubleCheckedLocking") || !(Common.only(n.getThenStatement()) instanceof SynchronizedStatement s) || !(Common.only(s.getBody()) instanceof IfStatement again) || !Code.isEffectFree(n.getExpression()) || !isSame(n.getExpression(), again.getExpression())) return true;
    IVariableBinding f = asked(again.getExpression()); if (f == null || f.getDeclaringClass() == null || (f.getModifiers() & (Modifier.VOLATILE | Modifier.FINAL)) != 0) return true;
    Report.Problem problem = r.add("DoubleCheckedLocking", n.getStartPosition(), n.getStartPosition() + 2, "'" + f.getName() + "' is looked at before the lock without being 'volatile': another thread can see an object that is only half ready");
    if (!(r.unit.findDeclaringNode(f) instanceof VariableDeclarationFragment d) || !(d.getParent() instanceof FieldDeclaration own)) return true;
    if (holder(problem, n, again, f, d, own)) problem = problem.other(); edits.with(problem, "Make '" + f.getName() + "' volatile", own, "volatile"); return true;
  }
  /** The only statement of a block, or the statement itself. */
  private static boolean isSame(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); String one = path(a), two = path(b); if (one != null && two != null) return one.equals(two);
    if (a instanceof InfixExpression x && b instanceof InfixExpression y && !x.hasExtendedOperands() && !y.hasExtendedOperands() && mirrored(x.getOperator()) != null) return x.getOperator() == y.getOperator() && isSame(x.getLeftOperand(), y.getLeftOperand()) && isSame(x.getRightOperand(), y.getRightOperand()) || mirrored(x.getOperator()) == y.getOperator() && isSame(x.getLeftOperand(), y.getRightOperand()) && isSame(x.getRightOperand(), y.getLeftOperand());
    return a instanceof PrefixExpression x && b instanceof PrefixExpression y ? x.getOperator() == y.getOperator() && isSame(x.getOperand(), y.getOperand()) : Code.same(a, b);
  }
  /** What a chain of names such as this.a.b means, whichever way it is written. */
  private static String path(Expression e) {
    e = Code.bare(e); IVariableBinding v = Code.variable(e); if (v == null) return null; Expression on = e instanceof QualifiedName q ? q.getQualifier() : e instanceof FieldAccess f ? Code.bare(f.getExpression()) : null;
    if (on == null || on instanceof ThisExpression t && t.getQualifier() == null || Modifier.isStatic(v.getModifiers())) return v.getKey(); String before = path(on); return before == null ? null : before + " " + v.getKey();
  }
  private static InfixExpression.Operator mirrored(InfixExpression.Operator o) {
    if (o == InfixExpression.Operator.EQUALS || o == InfixExpression.Operator.NOT_EQUALS) return o; if (o == InfixExpression.Operator.LESS) return InfixExpression.Operator.GREATER; if (o == InfixExpression.Operator.GREATER) return InfixExpression.Operator.LESS;
    return o == InfixExpression.Operator.LESS_EQUALS ? InfixExpression.Operator.GREATER_EQUALS : o == InfixExpression.Operator.GREATER_EQUALS ? InfixExpression.Operator.LESS_EQUALS : null;
  }
  /** The field that a condition looks at. Parentheses around it hide it from the original too. */
  private static IVariableBinding asked(Expression e) {
    if (e instanceof ParenthesizedExpression) return null; IVariableBinding v = Code.variable(e); if (v != null) return v.isField() ? v : null; if (e instanceof PrefixExpression p) return p.getOperator() == PrefixExpression.Operator.NOT ? asked(p.getOperand()) : null;
    if (!(e instanceof InfixExpression i) || mirrored(i.getOperator()) == null) return null; IVariableBinding left = asked(i.getLeftOperand()); return left != null ? left : asked(i.getRightOperand());
  }

  /** A class of its own that makes the object when it is first asked for. Only for a private static field that this method alone writes. */
  private boolean holder(Report.Problem problem, IfStatement n, IfStatement again, IVariableBinding f, VariableDeclarationFragment d, FieldDeclaration own) {
    if (!Modifier.isStatic(f.getModifiers()) || !Modifier.isPrivate(f.getModifiers()) || own.fragments().size() != 1 || n.getElseStatement() != null || again.getElseStatement() != null || !(Code.expression(Common.only(again.getThenStatement())) instanceof Assignment set) || set.getOperator() != Assignment.Operator.ASSIGN || Code.own(set.getLeftHandSide()) == null || !f.isEqualTo(Code.own(set.getLeftHandSide()))) return false;
    if (!(Code.bare(n.getExpression()) instanceof InfixExpression asks) || asks.getOperator() != InfixExpression.Operator.EQUALS || !Code.isNull(asks.getLeftOperand()) && !Code.isNull(asks.getRightOperand()) || d.getInitializer() != null && !Code.isNull(d.getInitializer()) || !(Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration m) || m.getParent() != own.getParent() || usesLocal(set.getRightHandSide())) return false;
    // The rest of the class may only read the field, and only behind the check in this method.
    List<SimpleName> left = Code.uses(r.unit, f).stream().filter(use -> use.getStartPosition() < n.getStartPosition() || use.getStartPosition() >= Code.end(n)).toList(); if (left.isEmpty() || left.stream().anyMatch(use -> use.getStartPosition() < n.getStartPosition() || use.getStartPosition() >= Code.end(m) || Code.isWritten(use))) return false;
    String title = "Introduce holder class", name = f.getName(), type = Character.toUpperCase(name.charAt(0)) + name.substring(1) + "Holder"; for (ITypeBinding t : f.getDeclaringClass().getDeclaredTypes()) if (t.getName().equals(type)) return false;
    String line = r.line(m.getStartPosition()), doc = own.getJavadoc() == null ? "" : r.moved(own.getJavadoc(), m).replace("\n", "\n    ") + line + "    "; List<ASTNode> behind = edits.beside(own); String note = behind.isEmpty() ? "" : " " + r.text(behind.get(0).getStartPosition(), Code.end(behind.get(behind.size() - 1)));
    StringBuilder modifiers = new StringBuilder(); for (Object item : own.modifiers()) modifiers.append(r.text((ASTNode) item)).append(' '); if (behind.isEmpty()) edits.line(problem, title, own); else edits.line(problem, title, own.getStartPosition(), Code.end(behind.get(behind.size() - 1)));
    problem.fix(title, m.getStartPosition(), m.getStartPosition(), "private static final class " + type + " {" + line + "    " + doc + modifiers + "final " + r.text(own.getType()) + " " + name + " = " + r.text(set.getRightHandSide()) + ";" + note + line + "}" + line.replaceAll("[ \\t]", "") + line);
    edits.code(problem, title, n); for (SimpleName use : left) { Expression whole = Code.reference(use); problem.fix(title, whole, type + "." + name); } return true;
  }
  private static boolean usesLocal(Expression e) {
    boolean[] local = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { local[0] |= n.resolveBinding() instanceof IVariableBinding v && !v.isField() && !n.isDeclaration(); return !local[0]; } @Override public boolean visit(ThisExpression n) { local[0] = true; return false; } }); return local[0];
  }
}
