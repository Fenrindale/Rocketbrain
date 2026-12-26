import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Whether two branches of a "switch" or two "catch" blocks are written the same. Only the variables that a branch declares itself may have other names in the other one. */
final class StatementTwins {
  private final Map<String, IBinding> names = new HashMap<>(); private boolean plain, mixed;

  /** The variable of the second branch that stands for one of the first. */
  void put(VariableDeclaration a, VariableDeclaration b) { if (a.resolveBinding() != null && b.resolveBinding() != null) names.put(a.resolveBinding().getKey(), b.resolveBinding()); }
  boolean same(List<Statement> a, List<Statement> b) { return all(a, b) && isOne(a) && isOne(b) && !isMixed(a, false); }
  /** Whether an answer comes after a jump inside of the same code: such code is never joined with other code. open: it goes on at the end, so that a "return" is an answer, too. */
  static boolean isMixed(List<Statement> all, boolean open) {
    boolean[] seen = { false, false, false };
    for (Statement s : all) s.accept(new ASTVisitor() {
      @Override public boolean visit(BreakStatement n) { seen[0] |= !seen[1]; return false; }
      @Override public boolean visit(ContinueStatement n) { seen[0] |= !seen[1]; return false; }
      @Override public boolean visit(ReturnStatement n) { if (n.getExpression() == null && !open) return false; seen[1] = true; seen[2] |= seen[0]; return true; }
    });
    return seen[2];
  }
  /** The statements without the braces around some of them and without empty ones. */
  private static List<ASTNode> flat(List<?> given) { List<ASTNode> all = new ArrayList<>(); for (Object item : given) if (item instanceof Block b) all.addAll(flat(b.statements())); else if (!(item instanceof EmptyStatement)) all.add((ASTNode) item); return all; }
  private boolean all(List<?> a, List<?> b) { a = flat(a); b = flat(b); if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!same((ASTNode) a.get(i), (ASTNode) b.get(i))) return false; return true; }
  /** An expression as it is, also where it is a statement. */
  private static ASTNode bare(ASTNode n) { while (true) if (n instanceof ParenthesizedExpression p) n = p.getExpression(); else if (n instanceof ExpressionStatement s) n = s.getExpression(); else if (n instanceof YieldStatement s && s.isImplicit()) n = s.getExpression(); else return n; }
  private static boolean isNew(SimpleName n) { return n.isDeclaration() || n.getParent() instanceof AbstractTypeDeclaration t && t.getName() == n; }
  private static boolean isBraced(ASTNode n) { return n instanceof Block || n instanceof EmptyStatement; }

  boolean same(ASTNode a, ASTNode b) {
    a = bare(a); b = bare(b); if (a == null || b == null) return a == b; if (isBraced(a) || isBraced(b)) return all(List.of(a), List.of(b));
    SimpleName x = Common.named(a), y = Common.named(b); if (x != null && y != null && !isNew(x) && !isNew(y)) {
      if (x.resolveBinding() instanceof IVariableBinding v && y.resolveBinding() instanceof IVariableBinding w) return isSame(v, w) && isOwned(v, StatementText.Alike.owner(a), StatementText.Alike.owner(b), x, y);
      if (x.resolveBinding() instanceof ITypeBinding v && y.resolveBinding() instanceof ITypeBinding w) return v.isEqualTo(w);
    }
    if (a.getNodeType() != b.getNodeType() || a instanceof PatternInstanceofExpression) return false; if (a instanceof ThisExpression t) return StatementText.Alike.isOwn(t) && StatementText.Alike.isOwn((ThisExpression) b);
    if (a instanceof UnionType u) { List<?> all = u.types(), others = ((UnionType) b).types(); return all.size() == others.size() && all.stream().allMatch(t -> others.stream().anyMatch(o -> same((Type) t, (Type) o))); }
    if (a instanceof Type t && t.resolveBinding() != null && ((Type) b).resolveBinding() != null) return t.isVar() == ((Type) b).isVar() && StatementText.is(t.resolveBinding(), ((Type) b).resolveBinding());
    if (a instanceof VariableDeclarationStatement v && b instanceof VariableDeclarationStatement w) return isLike(v.getType(), w.getType()) && all(v.fragments(), w.fragments());
    if (a instanceof VariableDeclarationExpression v && b instanceof VariableDeclarationExpression w) return isLike(v.getType(), w.getType()) && all(v.fragments(), w.fragments());
    if (a instanceof SingleVariableDeclaration v && b instanceof SingleVariableDeclaration w) { put(v, w); return all(v.modifiers(), w.modifiers()) && (v.getParent() instanceof EnhancedForStatement ? isLike(v.getType(), w.getType()) : same(v.getType(), w.getType())); }
    if (a instanceof VariableDeclaration v) put(v, (VariableDeclaration) b); if (a instanceof MethodDeclaration m && m.resolveBinding() != null) names.put(m.resolveBinding().getKey(), ((MethodDeclaration) b).resolveBinding());
    if (a instanceof MethodInvocation m && b instanceof MethodInvocation n) return isSame(m.resolveMethodBinding(), n.resolveMethodBinding()) && isOwned(m.resolveMethodBinding(), m.getExpression(), n.getExpression(), m, n) && all(m.typeArguments(), n.typeArguments()) && all(m.arguments(), n.arguments());
    if (a instanceof ClassInstanceCreation m && b instanceof ClassInstanceCreation n && m.getAnonymousClassDeclaration() == null && n.getAnonymousClassDeclaration() == null) return isSame(m.resolveConstructorBinding(), n.resolveConstructorBinding()) && same(m.getExpression(), n.getExpression()) && all(m.arguments(), n.arguments());
    if (a instanceof LambdaExpression l && l.getBody() instanceof Block != ((LambdaExpression) b).getBody() instanceof Block) return false; if (a instanceof ForStatement f && f.initializers().size() > 1) return false;
    if (a instanceof SwitchStatement s && ruled(s) != null && ruled((SwitchStatement) b) != null) return same(s.getExpression(), ((SwitchStatement) b).getExpression()) && all(ruled(s), ruled((SwitchStatement) b)); return parts(a, b);
  }
  /** A label and its body one after the other: what an arrow leads to counts as one part. */
  private static List<?> ruled(SwitchStatement s) { return s.statements().isEmpty() || !((SwitchCase) s.statements().get(0)).isSwitchLabeledRule() ? null : s.statements(); }
  private boolean isSame(IBinding a, IBinding b) { if (a == null || b == null) return false; if (a instanceof IMethodBinding m) a = m.getMethodDeclaration(); if (b instanceof IMethodBinding m) b = m.getMethodDeclaration(); IBinding other = names.get(a.getKey()); return b.isEqualTo(other != null ? other : a); }
  /** Whether both belong to the same object. "this" may stand in one of them alone, but not behind names that stand alone in both. */
  private boolean isOwned(IBinding what, Expression x, Expression y, ASTNode a, ASTNode b) {
    boolean own = StatementText.Alike.isOwn(x), other = StatementText.Alike.isOwn(y); if (Modifier.isStatic(what.getModifiers())) { plain |= x == null && y == null && !mixed; return true; } if (own != other) return false; if (!own) return same(x, y);
    boolean first = isPlain(a), second = isPlain(b); if (first != second) { mixed = true; return !plain; } plain |= first && !mixed; return true;
  }
  private static boolean isPlain(ASTNode n) { return n instanceof SimpleName s ? !(s.getParent() instanceof FieldAccess f && f.getName() == s) : n instanceof MethodInvocation m && m.getExpression() == null; }
  /** The type of a variable only has to be a class in both: what is called on it is compared anyway. */
  private boolean isLike(Type a, Type b) { ITypeBinding x = a.resolveBinding(), y = b.resolveBinding(); return same(a, b) || x != null && y != null && !a.isVar() && !b.isVar() && x.getDimensions() == y.getDimensions() && !(x.isArray() ? x.getElementType() : x).isPrimitive() && !(y.isArray() ? y.getElementType() : y).isPrimitive(); }
  private boolean parts(ASTNode a, ASTNode b) {
    for (Object item : a.structuralPropertiesForType()) {
      StructuralPropertyDescriptor part = (StructuralPropertyDescriptor) item; if (part.getId().equals("javadoc")) continue; Object x = a.getStructuralProperty(part), y = b.getStructuralProperty(part);
      if (part.isChildListProperty() ? !all((List<?>) x, (List<?>) y) : part.isChildProperty() ? !(a instanceof VariableDeclaration d && x == d.getName()) && !same((ASTNode) x, (ASTNode) y) : !java.util.Objects.equals(x, y)) return false;
    }
    return true;
  }

  /** Whether code goes on behind a branch, be it because of the "break" at its end. */
  private static boolean isOpen(List<?> all) { if (all.isEmpty()) return true; Object last = all.get(all.size() - 1); List<?> rest = all.subList(0, all.size() - 1); return last instanceof BreakStatement b && b.getLabel() == null ? isOpen(rest) : rest.stream().allMatch(s -> StatementFlow.completes((Statement) s)) && (last instanceof Block b ? isOpen(b.statements()) : StatementFlow.completes((Statement) last)); }
  /** A branch that returns something only now and then can be joined with another one only when there is a single value, and none that the branch makes itself. */
  private static boolean isOne(List<Statement> all) {
    if (!isOpen(all)) return true; List<Expression> values = new ArrayList<>(); boolean[] one = { true };
    for (Statement s : all) s.accept(new ASTVisitor() {
      @Override public boolean visit(ReturnStatement n) { if (n.getExpression() != null) values.add(n.getExpression()); return false; }
      @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    });
    for (Expression e : values) { one[0] &= StatementText.alike(e, values.get(0)); e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { ASTNode d = n.resolveBinding() instanceof IVariableBinding v && !v.isField() ? ((CompilationUnit) n.getRoot()).findDeclaringNode(v) : null; for (Statement s : all) one[0] &= d == null || d.getStartPosition() < s.getStartPosition() || Code.end(d) > Code.end(s) || d.getStartPosition() >= e.getStartPosition(); return true; } }); }
    return one[0];
  }

  // ---- branches of a "switch"
  /** What two branches of a "switch" have to share besides: the same braces, and the same names where nothing but a name stands. */
  static String shape(List<?> all) { StringBuilder s = new StringBuilder(); for (Object item : all) s.append(shape((ASTNode) item)).append(' '); return s.toString(); }
  private static String types(List<?> all) { StringBuilder s = new StringBuilder(); for (Object item : all) s.append(((ASTNode) item).getNodeType()).append(' '); return s.toString(); }
  private static String shape(ASTNode n) {
    n = bare(n); if (n == null) return "-"; if (n instanceof Block b) return "{" + shape(b.statements()) + "}"; if (n instanceof ExpressionStatement s) return shape(s.getExpression()); if (n instanceof Assignment a) return shape(a.getLeftHandSide()) + "=" + shape(a.getRightHandSide());
    SimpleName name = Common.named(n); if (name != null) return StatementText.Alike.owner(n) == null ? name.getIdentifier() : "."; if (n instanceof LabeledStatement s) return shape(s.getBody()); if (n instanceof VariableDeclarationStatement d) return shape(d.fragments()); if (n instanceof VariableDeclarationExpression d) return shape(d.fragments()); if (n instanceof VariableDeclaration d) return "v" + shape(d.getInitializer());
    if (n instanceof IfStatement s) return "if " + shape(s.getExpression()) + shape(s.getThenStatement()) + "else " + shape(s.getElseStatement()); if (n instanceof WhileStatement s) return "while " + shape(s.getExpression()) + shape(s.getBody()); if (n instanceof DoStatement s) return "do " + shape(s.getBody()) + shape(s.getExpression());
    if (n instanceof ForStatement s) return "for " + shape(s.initializers()) + shape(s.getExpression()) + shape(s.updaters()) + shape(s.getBody()); if (n instanceof EnhancedForStatement s) return "for " + shape(s.getExpression()) + shape(s.getBody()); if (n instanceof ReturnStatement s) return "return " + shape(s.getExpression()); if (n instanceof YieldStatement s) return "yield " + shape(s.getExpression());
    if (n instanceof ThrowStatement s) return "throw " + shape(s.getExpression()); if (n instanceof AssertStatement s) return "assert " + shape(s.getExpression()); if (n instanceof SynchronizedStatement s) return shape(s.getExpression()) + types(s.getBody().statements()); if (n instanceof TryStatement s) return "try " + types(s.getBody().statements());
    return n instanceof SwitchStatement s ? shape(s.getExpression()) + (ruled(s) == null ? types(s.statements()) : "") : n instanceof Statement ? String.valueOf(n.getNodeType()) : "";
  }
}
