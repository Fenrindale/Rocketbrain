import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** What the inspections about a newer Java ask of code: whether it only gives a value, whether it can move into a lambda, and how a function of one value is written. */
final class LevelHelp {
  private LevelHelp() {}

  // ---- values
  // Classes whose methods only answer, and of others the methods that do.
  private static final Set<String> VALUES = Set.of("java.lang.String", "java.lang.Math", "java.lang.StrictMath", "java.lang.Character", "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Double", "java.lang.Float", "java.lang.Boolean", "java.lang.Number", "java.lang.CharSequence", "java.lang.Enum", "java.lang.Class",
    "java.math.BigDecimal", "java.math.BigInteger", "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble", "java.util.Map.Entry", "java.util.UUID", "java.nio.file.Path", "java.time.LocalDate", "java.time.LocalDateTime", "java.time.LocalTime", "java.time.Duration", "java.time.Instant");
  private static final Set<String> ASKS = Set.of("size", "isEmpty", "get", "contains", "containsKey", "containsValue", "containsAll", "indexOf", "lastIndexOf", "getOrDefault", "length", "charAt", "substring", "getFirst", "getLast", "peek", "first", "last", "firstKey", "lastKey");
  /** Whether code does nothing but give a value. */
  static boolean isPure(ASTNode e) { return isPure(e, 0); }
  private static boolean isPure(ASTNode e, int depth) {
    if (e == null) return true; boolean[] pure = { true };
    e.accept(new ASTVisitor() {
      private boolean not() { pure[0] = false; return false; }
      @Override public boolean visit(Assignment n) { return not(); } @Override public boolean visit(PostfixExpression n) { return not(); } @Override public boolean visit(SwitchExpression n) { return not(); }
      @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || not(); }
      @Override public boolean visit(MethodInvocation n) { return asks(n.resolveMethodBinding(), n, depth) || not(); } @Override public boolean visit(SuperMethodInvocation n) { return asks(n.resolveMethodBinding(), n, depth) || not(); }
      @Override public boolean visit(ClassInstanceCreation n) { ITypeBinding t = n.resolveTypeBinding(); return t != null && Code.name(t).matches("java\\.(?:lang|util|math|time)\\..*") || not(); }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return pure[0];
  }
  private static boolean asks(IMethodBinding m, ASTNode at, int depth) {
    if (m == null) return false; ITypeBinding in = m.getDeclaringClass(); String owner = Code.name(in), name = m.getName(); if (VALUES.contains(owner)) return !name.equals("getChars") && !name.startsWith("ifPresent") && !name.equals("newInstance"); if (owner.equals("java.util.Objects")) return !name.startsWith("require") && !name.startsWith("check");
    if ((Code.isA(in, "java.util.Collection") || Code.isA(in, "java.util.Map") || Code.isA(in, "java.lang.CharSequence")) && !in.isFromSource()) return ASKS.contains(name) || owner.matches("java\\.util\\.(?:List|Set|Map)") && name.matches("of|entry|copyOf") || name.equals("toString") && Code.isA(in, "java.lang.CharSequence");
    if (owner.equals("java.util.Arrays")) return name.matches("asList|toString|hashCode|equals|copyOf|copyOfRange"); if (owner.equals("java.util.Collections")) return name.startsWith("empty") || name.startsWith("singleton") || name.startsWith("unmodifiable");
    if (in.isRecord() && m.getParameterTypes().length == 0 && !m.isConstructor() && java.util.Arrays.stream(in.getDeclaredFields()).anyMatch(f -> !Modifier.isStatic(f.getModifiers()) && f.getName().equals(name)) && !(declared(m, at) instanceof MethodDeclaration)) return true;
    // A method nobody can override is as good as its body.
    return depth < 3 && isLast(m) && declared(m, at) instanceof MethodDeclaration d && d.getBody() != null && d.getBody().statements().size() == 1 && d.getBody().statements().get(0) instanceof ReturnStatement s && s.getExpression() != null && isPure(s.getExpression(), depth + 1);
  }
  /** Whether no class below can have another method in place of one. */
  private static boolean isLast(IMethodBinding m) { int how = m.getModifiers(); return Modifier.isStatic(how) || Modifier.isPrivate(how) || Modifier.isFinal(how) || Modifier.isFinal(m.getDeclaringClass().getModifiers()) || m.getDeclaringClass().isRecord(); }
  static ASTNode declared(IBinding b, ASTNode at) { return at.getRoot() instanceof CompilationUnit unit && b != null ? unit.findDeclaringNode(b instanceof IMethodBinding m ? m.getMethodDeclaration() : b) : null; }
  /** Whether two expressions always have the same value: x and this.x are the same field. */
  static boolean alike(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); if (a == null || b == null) return a == b; IVariableBinding x = Code.variable(a), y = Code.variable(b);
    if (x != null && x.isEqualTo(y) && (Modifier.isStatic(x.getModifiers()) || Code.own(a) != null && Code.own(b) != null)) return true;
    if (a instanceof FieldAccess f && b instanceof FieldAccess g) return x != null && x.isEqualTo(y) && alike(f.getExpression(), g.getExpression());
    if (a instanceof MethodInvocation m && b instanceof MethodInvocation n) { if (m.arguments().size() != n.arguments().size() || Code.method(m) == null || !Code.method(m).isEqualTo(Code.method(n)) || !alike(m.getExpression(), n.getExpression())) return false; for (int i = 0; i < m.arguments().size(); i++) if (!alike((Expression) m.arguments().get(i), (Expression) n.arguments().get(i))) return false; return true; }
    if (a instanceof ArrayAccess p && b instanceof ArrayAccess q) return alike(p.getArray(), q.getArray()) && alike(p.getIndex(), q.getIndex());
    return Code.same(a, b);
  }
  /** Whether a variable of the method always has the same value where a lambda could use it. */
  static boolean isFixed(IVariableBinding v) { return v != null && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal()); }
  /** The value the compiler or a variable that never changes gives an expression. */
  static Object constant(Expression e) {
    e = Code.bare(e); if (e == null) return null; Object value = e.resolveConstantExpressionValue(); if (value != null) return value; if (e instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN) return constant(a.getRightHandSide()); IVariableBinding v = Code.variable(e); if (v == null) return null; // Where the fields of an object get their first values, each still has the one it is declared with.
    if (v.isField()) return v.getConstantValue() == null && Code.body(e) instanceof FieldDeclaration at && declared(v, e) instanceof VariableDeclarationFragment f && f.getParent().getParent() == at.getParent() && f.getStartPosition() < e.getStartPosition() && f.getInitializer() != null ? f.getInitializer().resolveConstantExpressionValue() : v.getConstantValue();
    if (v.isParameter() || !isFixed(v) || !(declared(v, e) instanceof VariableDeclaration d)) return null; if (d.getInitializer() != null) return d.getInitializer().resolveConstantExpressionValue(); Expression only = null; for (SimpleName use : Code.uses(Code.body(d), v)) if (Code.isWritten(use)) { if (only != null || !Code.isSet(use)) return null; only = ((Assignment) Code.outmost(use).getParent()).getRightHandSide(); } return only == null ? null : only.resolveConstantExpressionValue();
  }
  /** Whether the kind of an expression alone tells that it is a value. For the others the original asks what comes to that place, which is nothing when the check before it is always the same. */
  static boolean isPlain(Expression e) {
    e = Code.bare(e); while (e instanceof CastExpression c) e = Code.bare(c.getExpression()); return e instanceof StringLiteral || e instanceof TextBlock || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof InfixExpression || Code.type(e) != null && Code.type(e).isPrimitive();
  }
  /** Whether two variables are the same one. The binding of a variable from code with mistakes in it fails when it is compared with nothing. */
  static boolean isSame(IVariableBinding a, IVariableBinding b) { return a != null && b != null && a.isEqualTo(b); }
  /** Whether a value can never be null, as far as the code around tells. */
  static boolean isSure(Expression e) { return isSure(e, 0); }
  private static boolean isSure(Expression e, int depth) {
    e = Code.bare(e); if (e == null || e instanceof NullLiteral) return false; ITypeBinding t = Code.type(e); if (t == null) return false; if (t.isPrimitive() || e.resolveConstantExpressionValue() != null) return true;
    if (e instanceof InfixExpression || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof TextBlock) return true;
    if (e instanceof CastExpression c) return isSure(c.getExpression(), depth); if (e instanceof ConditionalExpression c) return isSure(c.getThenExpression(), depth) && isSure(c.getElseExpression(), depth); if (e instanceof SwitchExpression s) { boolean all = true; for (Expression item : LevelTypes.results(s)) all &= isSure(item, depth); return all; }
    IVariableBinding v = Code.variable(e); if (v != null) { if (v.isEnumConstant()) return true; if (!Modifier.isFinal(v.getModifiers()) || !v.isField()) return isKnown(e); if (declared(v, e) instanceof VariableDeclaration d) return d.getInitializer() != null && isSure(d.getInitializer(), depth) || isKnown(e); return Modifier.isStatic(v.getModifiers()) && Code.name(v.getDeclaringClass()).startsWith("java.") && !Code.name(v.getDeclaringClass()).equals("java.lang.System"); }
    IMethodBinding m = Code.method(e); if (m == null) return false; String owner = Code.name(m.getDeclaringClass()), name = m.getName();
    if (e instanceof MethodInvocation call && declared(m, e) instanceof MethodDeclaration d) return depth < 3 && isLast(m) && gives(d, call, depth + 1);
    return owner.equals("java.lang.String") && !(name.equals("valueOf") && Code.is(m.getParameterTypes()[0], "java.lang.Object")) || owner.equals("java.lang.Class") && name.matches("getName|getSimpleName|getTypeName|getClassLoader") && !name.equals("getClassLoader") || owner.matches("java\\.util\\.(?:List|Set|Map)") && name.matches("of|ofEntries|entry|copyOf|keySet|values|entrySet") || owner.equals("java.util.Collections") && !name.matches("max|min") || owner.equals("java.util.Arrays") && name.matches("asList|toString|copyOf|copyOfRange|stream") || owner.equals("java.util.Objects") && name.startsWith("requireNonNull")
      || owner.startsWith("java.util.Optional") && name.matches("of|empty|ofNullable") || name.equals("getClass") && m.getParameterTypes().length == 0 || owner.equals("java.lang.StringBuilder") || Code.isBox(m.getDeclaringClass()) && (name.equals("toString") || name.equals("valueOf") && !m.getParameterTypes()[0].isPrimitive());
  }

  /** Whether each result of a method is a value by what stands in its 'return'. A parameter is as good as the argument for it. */
  private static boolean gives(MethodDeclaration d, MethodInvocation call, int depth) {
    boolean[] all = { d.getBody() != null && !d.isVarargs(), false }; if (all[0]) d.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(ReturnStatement n) { Expression e = Code.bare(n.getExpression()); IVariableBinding v = Code.variable(e); int at = -1; for (int i = 0; i < d.parameters().size() && v != null; i++) if (v.isEqualTo(((VariableDeclaration) d.parameters().get(i)).resolveBinding())) at = i; all[1] = true; all[0] &= v == null ? isSure(e, depth) : at >= 0 && isFixed(v) && isSure((Expression) call.arguments().get(at), depth); return false; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    }); return all[0] && all[1];
  }
  /** What a method stands on that is called by its name alone: its class, or the object the code runs in. Null where neither says it. */
  static String object(MethodInvocation m) {
    IMethodBinding b = m.resolveMethodBinding(); if (b == null) return null; if (Modifier.isStatic(b.getModifiers())) return typeName(b.getDeclaringClass(), m);
    for (ASTNode up = m; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration || up instanceof AnonymousClassDeclaration) { ITypeBinding here = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : ((AnonymousClassDeclaration) up).resolveBinding(); return here == null || !here.isSubTypeCompatible(b.getDeclaringClass().getErasure()) ? null : "this"; } return null;
  }

  // ---- null
  /** Whether the code before a variable shows that it is not null there: it was compared, used, or given a value. */
  static boolean isKnown(Expression e) {
    IVariableBinding v = Code.variable(e); if (v == null || Code.own(e) == null && !Modifier.isStatic(v.getModifiers())) return false; boolean field = v.isField() && !Modifier.isFinal(v.getModifiers());
    if (isFixed(v) && declared(v, e) instanceof SingleVariableDeclaration d) { ASTNode in = d.getParent(); if (in instanceof CatchClause || in instanceof PatternInstanceofExpression || in instanceof TypePattern && !(in.getParent() instanceof RecordPattern)) return true; }
    for (ASTNode at = e, up = e.getParent(); up != null && !(up instanceof BodyDeclaration); at = up, up = up.getParent()) {
      if (up instanceof IfStatement i && at != i.getExpression() && shows(i.getExpression(), at == i.getThenStatement(), v) || up instanceof ConditionalExpression c && at != c.getExpression() && shows(c.getExpression(), at == c.getThenExpression(), v)) return true;
      if (up instanceof InfixExpression i && (i.getOperator() == Operator.CONDITIONAL_AND || i.getOperator() == Operator.CONDITIONAL_OR)) for (Expression item : Common.operands(i)) { if (item == at) break; if (shows(item, i.getOperator() == Operator.CONDITIONAL_AND, v)) return true; }
      Expression loop = up instanceof WhileStatement w && at == w.getBody() ? w.getExpression() : up instanceof ForStatement f && at == f.getBody() ? f.getExpression() : null; if (loop != null && shows(loop, true, v)) return true;
      if (up instanceof SynchronizedStatement s && at == s.getBody() && is(s.getExpression(), v) || up instanceof EnhancedForStatement f && at == f.getBody() && (is(f.getExpression(), v) || needs(f.getExpression(), v))) return true;
      List<?> before = up instanceof Block b ? b.statements() : up instanceof SwitchStatement w && at != w.getExpression() ? w.statements() : up instanceof SwitchExpression x && at != x.getExpression() ? x.statements() : List.of(); boolean reached = true;
      for (int i = before.indexOf(at) - 1; i >= 0; i--) { Statement s = (Statement) before.get(i); if (s instanceof SwitchCase) { reached = false; continue; } Boolean known = reached ? after(s, v) : changes(s, v) ? Boolean.FALSE : null; if (known != null) return known; }
      if (up instanceof SwitchStatement w && at != w.getExpression() && (is(w.getExpression(), v) && !isForNull(w.statements()) || needs(w.getExpression(), v)) || up instanceof SwitchExpression x && at != x.getExpression() && (is(x.getExpression(), v) && !isForNull(x.statements()) || needs(x.getExpression(), v))) return true;
      if ((up instanceof WhileStatement || up instanceof DoStatement || up instanceof ForStatement || up instanceof EnhancedForStatement || up instanceof TryStatement t && at != t.getBody()) && changes(up, v) || field && up instanceof LambdaExpression) return false;
    } return false;
  }
  private static boolean isForNull(List<?> all) { for (Object item : all) if (item instanceof SwitchCase c) for (Object value : c.expressions()) if (value instanceof NullLiteral) return true; return false; }
  private static boolean is(Expression e, IVariableBinding v) { return e != null && isSame(v, Code.variable(e)) && (Code.own(e) != null || Modifier.isStatic(v.getModifiers())); }
  /** Whether code could give a variable another value. For a field any call could. */
  private static boolean changes(ASTNode in, IVariableBinding v) {
    for (SimpleName use : Code.uses(in, v)) if (Code.isWritten(use)) return true; boolean[] calls = { false }; if (v.isField() && !Modifier.isFinal(v.getModifiers())) in.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { calls[0] = true; return false; } @Override public boolean visit(ClassInstanceCreation n) { calls[0] = true; return false; } }); return calls[0];
  }
  /** What a statement says about a variable for the code behind it: that it is a value, that it is anybody's guess, or null for nothing. */
  private static Boolean after(Statement s, IVariableBinding v) {
    if (Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && is(a.getLeftHandSide(), v)) return isSure(a.getRightHandSide());
    if (s instanceof VariableDeclarationStatement d) for (Object item : d.fragments()) if (((VariableDeclarationFragment) item).resolveBinding() instanceof IVariableBinding own && own.isEqualTo(v)) return ((VariableDeclarationFragment) item).getInitializer() instanceof Expression first && isSure(first);
    if (s instanceof Block b) { for (int i = b.statements().size() - 1; i >= 0; i--) { Boolean known = after((Statement) b.statements().get(i), v); if (known != null) return known; } return null; }
    if (changes(s, v)) return false; if (s instanceof IfStatement i) return needs(i.getExpression(), v) || Code.leaves(i.getThenStatement()) && shows(i.getExpression(), false, v) || i.getElseStatement() != null && Code.leaves(i.getElseStatement()) && shows(i.getExpression(), true, v) ? true : null;
    if (s instanceof AssertStatement a) return shows(a.getExpression(), true, v) ? true : null; if (s instanceof SynchronizedStatement b) return is(b.getExpression(), v) || needs(b.getExpression(), v) ? true : null; if (s instanceof EnhancedForStatement f) return is(f.getExpression(), v) || needs(f.getExpression(), v) ? true : null;
    if (s instanceof VariableDeclarationStatement d) for (Object item : d.fragments()) if (((VariableDeclarationFragment) item).getInitializer() instanceof Expression first && needs(first, v)) return true; return s instanceof ExpressionStatement x && needs(x.getExpression(), v) || s instanceof ForStatement f && needs(f.getExpression(), v) || s instanceof WhileStatement w && needs(w.getExpression(), v) || s instanceof SwitchStatement w && (is(w.getExpression(), v) && !isForNull(w.statements()) || needs(w.getExpression(), v)) ? true : null;
  }
  /** Whether a condition with a certain result shows that a variable is not null. */
  private static boolean shows(Expression test, boolean result, IVariableBinding v) {
    test = Code.bare(test); if (needs(test, v)) return true; if (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return shows(p.getOperand(), !result, v);
    if (test instanceof InfixExpression i && i.getOperator() == (result ? Operator.CONDITIONAL_AND : Operator.CONDITIONAL_OR)) { for (Expression item : Common.operands(i)) if (shows(item, result, v)) return true; return false; }
    Expression asked = LevelChecks.asked(test); if (asked != null) return is(asked, v) && LevelChecks.isAbsent(test) != result; if (Code.calls(test, "java.util.Objects", result ? "nonNull" : "isNull")) return is(Code.argument(test, 0), v);
    return result && is(test instanceof InstanceofExpression n ? n.getLeftOperand() : test instanceof PatternInstanceofExpression n ? n.getLeftOperand() : null, v);
  }
  /** Whether an expression always asks a variable for something that null doesn't have. */
  private static boolean needs(Expression e, IVariableBinding v) {
    if (e == null) return false; boolean[] found = { false }; e.accept(new ASTVisitor() {
      private boolean see(Expression on) { found[0] |= is(on, v); return !found[0]; } private boolean first(Expression only) { only.accept(this); return false; }
      @Override public boolean visit(MethodInvocation n) { return see(Code.calls(n, "java.util.Objects", "requireNonNull") ? Code.argument(n, 0) : n.getExpression()); } @Override public boolean visit(FieldAccess n) { return see(n.getExpression()); } @Override public boolean visit(QualifiedName n) { return see(n.getQualifier()); } @Override public boolean visit(ArrayAccess n) { return see(n.getArray()); }
      @Override public boolean visit(SimpleName n) { return n.resolveUnboxing() ? see(n) : false; } @Override public boolean visit(ExpressionMethodReference n) { return see(n.getExpression()); } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(ConditionalExpression n) { return first(n.getExpression()); } @Override public boolean visit(SwitchExpression n) { return see(n.getExpression()) && first(n.getExpression()); } @Override public boolean visit(InfixExpression n) { return n.getOperator() != Operator.CONDITIONAL_AND && n.getOperator() != Operator.CONDITIONAL_OR || first(n.getLeftOperand()); }
    }); return found[0];
  }
  /** Two pieces of code that are the same but for one place, where the second has a variable: what the first has there, and the variable. Null for any others. */
  static Expression[] apart(ASTNode a, ASTNode b, Expression v) { Expression[] found = { null, null }; return meet(a, b, v, found) && found[0] != null ? found : null; }
  private static boolean meet(ASTNode a, ASTNode b, Expression v, Expression[] found) {
    if (a == null || b == null) return a == b || (a == null ? b : a) instanceof ThisExpression t && t.getQualifier() == null;
    if (a instanceof Expression x && b instanceof Expression y) { if (alike(x, y)) return true; if (found[0] == null && alike(v, y) && !(y instanceof SimpleName n && Code.isWritten(n))) { found[0] = x; found[1] = y; return true; } a = Code.bare(x); b = Code.bare(y); }
    // The original doesn't look into these.
    if (a.getNodeType() != b.getNodeType() || a instanceof AnonymousClassDeclaration || a instanceof ArrayInitializer || a instanceof TryStatement || a instanceof InstanceofExpression || a instanceof InfixExpression i && (i.getOperator() == Operator.EQUALS || i.getOperator() == Operator.NOT_EQUALS || Code.type(i) == null || Code.type(i).isPrimitive() && !Code.type(i).getName().equals("boolean"))) return false;
    if ((a instanceof MethodInvocation || a instanceof ClassInstanceCreation) && (Code.method(a) == null || !Code.method(a).isEqualTo(Code.method(b)))) return false;
    for (Object item : a.structuralPropertiesForType()) {
      StructuralPropertyDescriptor p = (StructuralPropertyDescriptor) item; Object x = a.getStructuralProperty(p), y = b.getStructuralProperty(p); if (p.isSimpleProperty() ? !java.util.Objects.equals(x, y) : p.isChildProperty() && !meet((ASTNode) x, (ASTNode) y, v, found)) return false;
      if (p.isChildListProperty()) { List<?> all = (List<?>) x, others = (List<?>) y; if (all.size() != others.size()) return false; for (int i = 0; i < all.size(); i++) if (!meet((ASTNode) all.get(i), (ASTNode) others.get(i), v, found)) return false; }
    } return true;
  }

  // ---- places
  /** Where a member begins with the comments that belong to it. */
  static int from(Report r, BodyDeclaration d) {
    if (d.getJavadoc() != null) return d.getStartPosition(); int from = d.getStartPosition(); List<?> all = r.unit.getCommentList();
    for (int i = all.size() - 1, at = from; i >= 0; i--) {
      ASTNode c = (ASTNode) all.get(i); if (Code.end(c) > from) continue; String between = r.text(Code.end(c), at); if (!between.isBlank() || between.chars().filter(x -> x == '\n').count() > 1) break;
      int line = r.text.lastIndexOf('\n', c.getStartPosition() - 1) + 1; at = c.getStartPosition(); if (line > 0 && r.text(line, at).isBlank()) from = at;
    } return from;
  }
  /** The place of the next word or sign, behind spaces and comments. */
  static int past(Report r, int at) { while (true) { while (at < r.text.length() && Character.isWhitespace(r.text.charAt(at))) at++; int from = at; for (Object item : r.unit.getCommentList()) if (((ASTNode) item).getStartPosition() == from) at = Code.end((ASTNode) item); if (at == from) return at; } }
  static List<ASTNode> comments(Report r, int from, int to) { List<ASTNode> all = new ArrayList<>(); for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= from && Code.end(c) <= to) all.add(c); } return all; }
  /** The comments of code that goes, but for those that stand in what stays: each on a line of its own, before the code that comes instead. */
  static String kept(Report r, ASTNode gone, ASTNode... stays) { return kept(r, gone.getStartPosition(), Code.end(gone), r.line(gone.getStartPosition()), stays); }
  static String kept(Report r, int from, int to, String line, ASTNode... stays) {
    StringBuilder out = new StringBuilder(); for (ASTNode c : comments(r, from, to)) { boolean in = false; for (ASTNode s : stays) in |= s != null && c.getStartPosition() >= s.getStartPosition() && Code.end(c) <= Code.end(s); if (!in) out.append(r.text(c)).append(line); } return out.toString();
  }
  /** The comments of an expression that goes, before the statement or member it stands in. */
  static void hoist(Report.Problem p, Report r, String title, ASTNode gone, ASTNode... stays) { hoist(p, r, title, gone, gone.getStartPosition(), Code.end(gone), stays); }
  static void hoist(Report.Problem p, Report r, String title, ASTNode in, int from, int end, ASTNode... stays) { ASTNode to = in; while (to != null && !(to instanceof Statement) && !(to instanceof BodyDeclaration)) to = to.getParent(); if (to == null) return; int at = to.getStartPosition(); String all = kept(r, from, end, r.line(at), stays); if (!all.isEmpty()) p.fix(title, at, at, all); }
  /** Takes a statement out of its block, with the line it stood on. */
  static void drop(Report.Problem p, Report r, String title, ASTNode s) {
    int from = s.getStartPosition(), to = Code.end(s), line = from; while (line > 0 && (r.text.charAt(line - 1) == ' ' || r.text.charAt(line - 1) == '\t')) line--; int end = to; while (end < r.text.length() && (r.text.charAt(end) == ' ' || r.text.charAt(end) == '\t' || r.text.charAt(end) == '\r')) end++;
    if ((line == 0 || r.text.charAt(line - 1) == '\n') && end < r.text.length() && r.text.charAt(end) == '\n') p.fix(title, line, end + 1, ""); else p.fix(title, from, to < r.text.length() && r.text.charAt(to) == ' ' ? to + 1 : to, "");
  }
  /** A character as a text. */
  static String quoted(CharacterLiteral c) { String s = c.getEscapedValue(); s = s.substring(1, s.length() - 1); return "\"" + (s.equals("\"") ? "\\\"" : s.equals("\\'") ? "'" : s) + "\""; }
  /** The variable of 'x instanceof Type name', null for the parts of a record. */
  static SingleVariableDeclaration typed(PatternInstanceofExpression n) { return n.getPattern() instanceof TypePattern p && p.getPatternVariable2() instanceof SingleVariableDeclaration d ? d : null; }
  /** The text of code with other words for some parts of it. */
  static String with(Report r, ASTNode whole, Map<? extends ASTNode, String> words) { return with(r, whole.getStartPosition(), Code.end(whole), words); }
  static String with(Report r, int from, int end, Map<? extends ASTNode, String> words) {
    StringBuilder out = new StringBuilder(); List<ASTNode> parts = new ArrayList<>(words.keySet()); parts.sort(java.util.Comparator.comparingInt(ASTNode::getStartPosition));
    for (ASTNode part : parts) { if (part.getStartPosition() < from || Code.end(part) > end) continue; out.append(r.text(from, part.getStartPosition())).append(words.get(part)); from = Code.end(part); } return out.append(r.text(from, end)).toString();
  }

  // ---- functions
  /** Whether code could stand in a lambda: it jumps nowhere, changes no variable of the method, uses only those that never change, and throws nothing a caller has to know. own: variables that come with it. */
  static boolean isClosed(ASTNode code, Collection<IVariableBinding> own) {
    boolean[] closed = { true };
    code.accept(new ASTVisitor() {
      private boolean isInside(ASTNode n, Class<?>... kinds) { for (ASTNode up = n; up != code.getParent(); up = up.getParent()) for (Class<?> kind : kinds) if (kind.isInstance(up)) return true; return false; }
      private boolean no() { closed[0] = false; return false; }
      @Override public boolean visit(ReturnStatement n) { return isInside(n, LambdaExpression.class, AnonymousClassDeclaration.class) || no(); } @Override public boolean visit(YieldStatement n) { return isInside(n, SwitchExpression.class) || no(); }
      @Override public boolean visit(BreakStatement n) { return n.getLabel() == null && isInside(n, ForStatement.class, EnhancedForStatement.class, WhileStatement.class, DoStatement.class, SwitchStatement.class) || no(); }
      @Override public boolean visit(ContinueStatement n) { return n.getLabel() == null && isInside(n, ForStatement.class, EnhancedForStatement.class, WhileStatement.class, DoStatement.class) || no(); }
      @Override public boolean visit(SimpleName n) {
        if (n.isDeclaration() || !(n.resolveBinding() instanceof IVariableBinding v) || v.isField() || v.isRecordComponent()) return true; v = v.getVariableDeclaration(); ASTNode at = declared(v, n); if (at != null && at.getStartPosition() >= code.getStartPosition() && at.getStartPosition() < Code.end(code)) return true;
        boolean given = false; for (IVariableBinding item : own) given |= item != null && item.isEqualTo(v); if (Code.isWritten(n) || !given && !isFixed(v)) closed[0] = false; return true;
      }
      private boolean thrown(IMethodBinding m, ASTNode n) { if (m != null) for (ITypeBinding t : m.getExceptionTypes()) thrown(t, n); return true; }
      private void thrown(ITypeBinding t, ASTNode n) {
        if (t == null || Code.isA(t, "java.lang.RuntimeException") || Code.isA(t, "java.lang.Error")) return;
        for (ASTNode up = n; up != code; up = up.getParent()) { if (up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration) return; if (up.getParent() instanceof TryStatement s && up == s.getBody()) for (Object c : s.catchClauses()) if (Code.isA(t, Code.name(Code.declaredType(((CatchClause) c).getException())))) return; } closed[0] = false;
      }
      @Override public boolean visit(MethodInvocation n) { return thrown(n.resolveMethodBinding(), n); } @Override public boolean visit(SuperMethodInvocation n) { return thrown(n.resolveMethodBinding(), n); } @Override public boolean visit(ClassInstanceCreation n) { return thrown(n.resolveConstructorBinding(), n); } @Override public boolean visit(ThrowStatement n) { thrown(Code.type(n.getExpression()), n); return true; }
    }); return closed[0];
  }
  /** A function of one value: a reference to a method where that says the same, else a lambda. holes: where the value stands in the body. */
  static String function(Report r, Expression body, List<? extends ASTNode> holes, String name, ITypeBinding type) {
    String short_ = reference(r, body, holes, type); if (short_ != null) return short_; Map<ASTNode, String> words = new java.util.HashMap<>(); for (ASTNode hole : holes) words.put(hole, name);
    Expression own = Code.bare(body); return name + " -> " + with(r, own, words);
  }
  static String reference(Report r, Expression body, List<? extends ASTNode> holes, ITypeBinding type) {
    Expression e = Code.bare(body); if (holes.size() != 1 || type == null) return null; ASTNode hole = holes.get(0); boolean primitive = type.isPrimitive();
    if (e instanceof InfixExpression i && !i.hasExtendedOperands() && !primitive) { Expression other = Code.bare(i.getLeftOperand()) == hole ? i.getRightOperand() : Code.bare(i.getRightOperand()) == hole ? i.getLeftOperand() : null; if (other == null || !Code.isNull(other)) return null; return i.getOperator() == Operator.EQUALS ? "~java.util.Objects::isNull" : i.getOperator() == Operator.NOT_EQUALS ? "~java.util.Objects::nonNull" : null; }
    if (e instanceof ClassInstanceCreation c) return c.getExpression() == null && c.getAnonymousClassDeclaration() == null && c.arguments().size() == 1 && Code.bare((Expression) c.arguments().get(0)) == hole ? r.text(c.getType()).replace("<>", "") + "::new" : null;
    if (e instanceof SuperMethodInvocation s) return s.getQualifier() == null && s.arguments().size() == 1 && Code.bare((Expression) s.arguments().get(0)) == hole ? "super::" + s.getName().getIdentifier() : null;
    if (!(e instanceof MethodInvocation m) || !m.typeArguments().isEmpty()) return null; IMethodBinding b = m.resolveMethodBinding(); if (b == null || b.isVarargs()) return null; ITypeBinding in = b.getDeclaringClass(); boolean fixed = Modifier.isStatic(b.getModifiers()); String named = m.getName().getIdentifier();
    if (m.arguments().isEmpty()) { if (type.isCapture() && type.getWildcard().isUpperbound() && type.getWildcard().getBound() != null) type = type.getWildcard().getBound(); if (fixed || Code.bare(m.getExpression()) != hole || primitive || type.isTypeVariable() || type.isCapture() || type.isWildcardType() || type.isIntersectionType() || type.isAnonymous() || type.isArray() || twin(type, named, 1)) return null; return typeName(type, body) + "::" + named; }
    if (m.arguments().size() != 1 || Code.bare((Expression) m.arguments().get(0)) != hole) return null; String object = m.getExpression() == null ? object(m) : fixed ? r.text(m.getExpression()) : null; if (object != null || fixed) return object == null || fixed && twin(in, named, 0) ? null : object + "::" + named; if (m.getExpression() == null) return null;
    Expression on = Code.bare(m.getExpression()); if (on instanceof ThisExpression) return r.text(on) + "::" + named; if (on instanceof StringLiteral) return r.text(on) + "::" + named; IVariableBinding v = Code.variable(on); return isFixed(v) && (Code.own(on) != null || on instanceof QualifiedName q && Code.variable(q.getQualifier()) == null) ? r.text(on) + "::" + named : null;
  }
  /** Whether a static and a plain method of one name could both be meant by Type::name. */
  private static boolean twin(ITypeBinding in, String name, int given) { for (ITypeBinding t = in; t != null; t = t.getSuperclass()) for (IMethodBinding m : t.getErasure().getDeclaredMethods()) if (m.getName().equals(name) && Modifier.isStatic(m.getModifiers()) == (given == 1) && m.getParameterTypes().length == given) return true; return false; }
  /** The name of a class as code at a place writes it: Map.Entry for a nested one that is not known by its own name. */
  static String typeName(ITypeBinding t, ASTNode at) { t = t.getErasure(); return t.getDeclaringClass() != null && !t.isLocal() && !LevelTypes.isNear(t, at) ? typeName(t.getDeclaringClass(), at) + "." + t.getName() : t.getName(); }

  // ---- names
  /** The name the original gives a value of a type. */
  static String named(ITypeBinding t) {
    if (t == null) return "o"; if (t.isPrimitive()) return switch (t.getName()) { case "boolean", "byte" -> "b"; case "char" -> "c"; case "long" -> "l"; case "double", "float" -> "v"; default -> "i"; }; if (t.isArray()) return t.getElementType().isPrimitive() ? t.getElementType().getName() + "s" : many(named(t.getElementType())); if (t.isCapture() || t.isWildcardType() || t.isTypeVariable()) return t.isTypeVariable() ? word(t.getName()) : named(t.getErasure());
    String name = t.getErasure().getName(); if (name.equals("String")) return "s"; if (name.equals("Object")) return "o"; StringBuilder with = new StringBuilder(); if (t.isParameterizedType()) for (ITypeBinding item : t.getTypeArguments()) if (item.isClass() || item.isInterface() || item.isEnum() || item.isRecord()) with.append(item.getErasure().getName());
    if (Code.isA(t, "java.util.Collection") && t.getTypeArguments().length == 1) return many(with.isEmpty() ? "object" : word(with.toString())); return word(with + name);
  }
  /** The same as a new name at a place. */
  static String named(ITypeBinding t, ASTNode place) { String name = named(t); return name.equals("s") && !Intentions.free(place, name).equals(name) ? Intentions.free(place, "string") : Intentions.free(place, name); }
  private static String many(String one) { return one.length() == 1 ? switch (one) { case "s" -> "strings"; case "o" -> "objects"; default -> one + "s"; } : one.endsWith("s") || one.endsWith("x") ? one + "es" : one.endsWith("y") ? one.substring(0, one.length() - 1) + "ies" : one + "s"; }
  private static String word(String name) {
    int at = 0; while (at + 1 < name.length() && Character.isUpperCase(name.charAt(at + 1)) && Character.isUpperCase(name.charAt(at))) at++; String low = name.substring(0, Math.max(1, at)).toLowerCase(java.util.Locale.ROOT) + name.substring(Math.max(1, at)); return Intentions.isWord(low) ? "a" + name : low;
  }
}
