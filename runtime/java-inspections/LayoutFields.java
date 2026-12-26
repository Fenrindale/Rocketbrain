import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Fields that get their first value in a constructor, an initializer or a method instead of their declaration. */
final class LayoutFields {
  private final Report r; private final LayoutHelp h;
  LayoutFields(LayoutHelp help) { h = help; r = h.r; }
  private static final String ID = "MoveFieldAssignmentToInitializer";

  /** A field without a value of its own and the places that set it. */
  private record Field(VariableDeclarationFragment declaration, List<Assignment> values, int[] writes) {}
  void check(CompilationUnit unit) {
    if (!r.on(ID)) return; Map<String, Field> all = new LinkedHashMap<>();
    unit.accept(new ASTVisitor() { @Override public boolean visit(FieldDeclaration n) { if (!(n.getParent() instanceof TypeDeclaration t && t.isInterface()) && !(n.getParent() instanceof AnnotationTypeDeclaration)) for (Object x : n.fragments()) { VariableDeclarationFragment f = (VariableDeclarationFragment) x; if (f.getInitializer() == null && f.resolveBinding() != null) all.put(f.resolveBinding().getKey(), new Field(f, new ArrayList<>(), new int[1])); } return true; } });
    if (all.isEmpty()) return; unit.accept(new ASTVisitor() {
      private Field field(Expression e) { IVariableBinding v = Code.variable(e); return v == null || !v.isField() ? null : all.get(v.getVariableDeclaration().getKey()); }
      @Override public boolean visit(Assignment n) { Field f = field(n.getLeftHandSide()); if (f != null && n.getOperator() == Assignment.Operator.ASSIGN) { f.writes[0]++; if (isAlone(n)) f.values.add(n); } return true; }
    });
    for (Field f : all.values()) for (Assignment a : f.values) look(f, a);
  }
  /** Whether nobody uses the value of the assignment itself. The one line of a switch rule is a "yield" for the parser. */
  private static boolean isAlone(Assignment n) { ASTNode up = n.getParent(); return up instanceof ExpressionStatement || up instanceof ForStatement f && (f.initializers().contains(n) ? f.initializers() : f.updaters()).size() == 1 || up instanceof YieldStatement y && y.isImplicit() && y.getParent() instanceof SwitchStatement || up instanceof LambdaExpression l && l.resolveMethodBinding() != null && Code.isPrimitive(l.resolveMethodBinding().getReturnType(), "void"); }
  /** The constructor or initializer that runs code at the start of an object or a class; null for other code. */
  private static BodyDeclaration start(ASTNode n, ASTNode in) { ASTNode up = n; while (up != null && !(up instanceof BodyDeclaration)) up = up.getParent(); boolean isInside = false; for (ASTNode at = up; at != null; at = at.getParent()) isInside |= at == in; return !isInside ? null : up instanceof Initializer i ? i : up instanceof MethodDeclaration m && m.isConstructor() ? m : null; }
  /** Whether something between a place and the class around it is static, so that no object of that class belongs to the place. */
  private static boolean isStatic(ASTNode n, ASTNode in) { for (ASTNode up = n; up != in; up = up.getParent()) if (up instanceof BodyDeclaration d && (Modifier.isStatic(d.getModifiers()) || up instanceof EnumConstantDeclaration || up instanceof EnumDeclaration || up instanceof RecordDeclaration || up instanceof TypeDeclaration t && t.isInterface())) return true; return false; }

  private void look(Field f, Assignment a) {
    ASTNode type = f.declaration.getParent().getParent(); IVariableBinding v = f.declaration.resolveBinding(); boolean isInside = false; for (ASTNode up = a; up != null; up = up.getParent()) isInside |= up == type; if (!isInside || isStatic(a, type) != Modifier.isStatic(v.getModifiers())) return;
    BodyDeclaration own = start(a, type); for (Assignment b : f.values) if (b != a && start(b, type) != null && !Code.same(a.getRightHandSide(), b.getRightHandSide())) return; Expression value = a.getRightHandSide(); if (!isFree(value, f.declaration) || !isKnown(value, f.declaration)) return;
    Report.Problem p = r.add(ID, a, "'" + v.getName() + "' can get this value where it is declared"); if (!(own instanceof Initializer i) || i.getParent() != type || a.getParent().getParent() != i.getBody() || Code.uses(i, v).size() > 1 || !isSettled(value) && !isFirst(a.getParent(), i.getBody())) p.offered();
    if (!isMovable(value, f.declaration)) return; String name = "Move assignment to field declaration"; List<Assignment> gone = new ArrayList<>(); for (Assignment b : f.values) if (f.writes[0] == 1 || start(b, type) != null) gone.add(b);
    List<Comment> moved = new ArrayList<>(); FieldDeclaration at = (FieldDeclaration) f.declaration.getParent(); for (Assignment b : gone) if (b.getParent() instanceof ExpressionStatement s) remove(p, name, s, b == a ? value : null, type, moved); else {
      ASTNode up = b.getParent(); int from = b.getStartPosition(), to = Code.end(b); moved.addAll(h.lost(from, to, b == a ? value.getStartPosition() : 0, b == a ? Code.end(value) : 0)); p.fix(name, from, up instanceof YieldStatement ? Code.end(up) : to, up instanceof ForStatement ? "" : "{" + h.end + h.indent(b) + "}");
    }
    if (!moved.isEmpty()) { int from = at.getJavadoc() != null ? h.skip(at.getStartPosition()) : at.getStartPosition(); p.fix(name, from, from, moved.stream().map(c -> r.text(c) + h.line(at)).reduce("", String::concat)); } p.fix(name, Code.end(f.declaration), Code.end(f.declaration), " = " + r.text(value));
  }
  /** Takes a statement out, with its line where nothing else stands there and with an initializer that has nothing else. */
  private void remove(Report.Problem p, String name, ExpressionStatement s, Expression kept, ASTNode type, List<Comment> moved) {
    int from = s.getStartPosition(), to = Code.end(s); if (!(s.getParent() instanceof Block) && !(s.getParent() instanceof SwitchStatement)) { moved.addAll(h.lost(from, to, kept == null ? 0 : kept.getStartPosition(), kept == null ? 0 : Code.end(kept))); p.fix(name, from, to, ";"); return; }
    List<Comment> above = new ArrayList<>(); if (h.startsLine(from)) { int last = from; List<Comment> before = h.comments(s.getParent().getStartPosition(), from); for (int i = before.size() - 1; i >= 0; i--) { Comment c = before.get(i); if (!h.startsLine(c.getStartPosition()) || !h.isBlank(Code.end(c), last) || r.text(Code.end(c), last).chars().filter(x -> x == '\n').count() > 1) break; above.add(0, c); last = c.getStartPosition(); } }
    int end = h.end(s); if (!h.endsLine(end)) end = to; List<Comment> inside = h.lost(from, end, kept == null ? 0 : kept.getStartPosition(), kept == null ? 0 : Code.end(kept)); if (!above.isEmpty()) from = above.get(0).getStartPosition(); moved.addAll(above); moved.addAll(inside);
    if (s.getParent() instanceof Block b && b.getParent() instanceof Initializer i && i.getParent() == type && b.statements().size() == 1 && h.comments(i.getStartPosition(), Code.end(i)).stream().allMatch(moved::contains)) { from = i.getStartPosition(); end = Code.end(i); }
    if (h.startsLine(from) && h.endsLine(end)) { from = h.lineStart(from); end = r.text.indexOf('\n', end) < 0 ? r.text.length() : r.text.indexOf('\n', end) + 1; } else while (end < r.text.length() && r.text.charAt(end) == ' ') end++; p.fix(name, from, end, "");
  }

  /** Whether every field and method a value names is one of the class with the declaration or of one around it. */
  private static boolean isKnown(Expression value, ASTNode to) {
    if (LayoutLambdas.around(value).isEqualTo(LayoutLambdas.around(to))) return true; boolean[] known = { true }; value.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) {
      ASTNode up = n.getParent(); if (up instanceof QualifiedName q && q.getName() == n || up instanceof FieldAccess f && !(f.getExpression() instanceof ThisExpression) || up instanceof SuperFieldAccess || up instanceof SuperMethodInvocation || up instanceof MethodInvocation m && m.getName() == n && m.getExpression() != null) return true;
      ITypeBinding in = n.resolveBinding() instanceof IVariableBinding v && v.isField() ? v.getDeclaringClass() : n.resolveBinding() instanceof IMethodBinding m ? m.getDeclaringClass() : null; if (in == null) return true;
      for (ASTNode at = up; at != value.getParent(); at = at.getParent()) if (at instanceof AnonymousClassDeclaration d && LayoutTypes.isBelow(d.resolveBinding(), in)) return true; known[0] &= isAround(to, in); return true;
    } }); return known[0];
  }
  /** Whether "this" and "super" in a value mean the same where the field is declared. */
  private static boolean isMovable(Expression value, ASTNode to) {
    if (LayoutLambdas.around(value).isEqualTo(LayoutLambdas.around(to))) return true; boolean[] same = { true }; value.accept(new ASTVisitor() {
      @Override public boolean visit(ThisExpression n) { same[0] &= n.getQualifier() != null && n.resolveTypeBinding() != null && isAround(to, n.resolveTypeBinding()); return true; } @Override public boolean visit(SuperMethodInvocation n) { same[0] = false; return true; } @Override public boolean visit(SuperFieldAccess n) { same[0] = false; return true; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return same[0];
  }
  private static boolean isAround(ASTNode at, ITypeBinding in) { for (ITypeBinding t = LayoutLambdas.around(at); t != null; t = t.getDeclaringClass()) if (LayoutTypes.isBelow(t, in)) return true; return false; }
  /** Whether only assignments stand before a statement in its block. */
  private static boolean isFirst(ASTNode s, Block in) { for (Object x : in.statements()) { if (x == s) return true; if (!(Code.expression((Statement) x) instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN) return false; } return true; }
  /** Whether a value is the same whenever it is computed: a constant, or a new collection with nothing in it. */
  private static boolean isSettled(Expression whole) {
    Expression e = Code.bare(whole); if (e == null) return false; if (e.resolveConstantExpressionValue() != null || e instanceof NullLiteral || e instanceof TypeLiteral) return true; if (e instanceof CastExpression c) return Code.isNull(c.getExpression()); if (e instanceof Name || e instanceof FieldAccess) { IVariableBinding v = Code.variable(e); return v != null && v.isField() && Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()); }
    if (e instanceof MethodInvocation m && m.resolveMethodBinding() != null) return m.arguments().isEmpty() && m.getName().getIdentifier().startsWith("empty") && "java.util.Collections".equals(Code.name(m.resolveMethodBinding().getDeclaringClass())); if (!(e instanceof ClassInstanceCreation c) || c.getAnonymousClassDeclaration() != null) return false; ITypeBinding t = Code.type(c);
    return t != null && !t.isFromSource() && Code.name(t.getErasure()).startsWith("java.util.") && (Code.isA(t, "java.util.Collection") || Code.isA(t, "java.util.Map")) && c.arguments().stream().allMatch(x -> isSettled((Expression) x) && !(x instanceof ClassInstanceCreation));
  }
  /** Whether the declaration can compute the value: nothing of a method, nothing that has no value yet. */
  private static boolean isFree(Expression value, VariableDeclarationFragment at) {
    IVariableBinding field = at.resolveBinding(); ASTNode type = at.getParent().getParent(); boolean[] free = { !LayoutPure.isThrowing(value) }; boolean isStatic = Modifier.isStatic(field.getModifiers()); ITypeBinding own = field.getDeclaringClass().getErasure(); value.accept(new ASTVisitor() {
      private void look(IVariableBinding v) {
        if (v == null) return; if (v.isField()) { if (v.getDeclaringClass() != null && v.getDeclaringClass().getErasure().isEqualTo(own) && Modifier.isStatic(v.getModifiers()) == isStatic && !v.isEnumConstant()) free[0] &= ((CompilationUnit) at.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment d && d.getInitializer() != null && d.getStartPosition() < at.getStartPosition(); return; }
        ASTNode place = ((CompilationUnit) value.getRoot()).findDeclaringNode(v); free[0] &= place != null && (place.getStartPosition() < type.getStartPosition() || place.getStartPosition() >= Code.end(type) || place.getStartPosition() >= value.getStartPosition() && Code.end(place) <= Code.end(value));
      }
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v) look(v); return free[0]; }
      // A method that only gives a field is as good as the field.
      @Override public boolean visit(MethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); if (m != null && m.getDeclaringClass() != null && m.getDeclaringClass().isFromSource() && ((CompilationUnit) value.getRoot()).findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration d && d.getBody() != null && d.getBody().statements().size() == 1 && d.getBody().statements().get(0) instanceof ReturnStatement s && s.getExpression() != null && Code.variable(s.getExpression()) != null && Code.variable(s.getExpression()).isField()) look(Code.variable(s.getExpression())); return free[0]; }
    }); return free[0];
  }
}
