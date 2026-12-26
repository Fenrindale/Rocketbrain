import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Whether an expression surely gives an object. What isn't known counts as "maybe not". */
final class FlowNulls {
  // Methods of the JDK that never give null, by the class or interface that has them.
  private static final Map<String, Set<String>> SURE = Map.ofEntries(
    Map.entry("java.lang.Object", Set.of("getClass")), Map.entry("java.lang.Class", Set.of("getName", "getSimpleName", "getPackageName")), Map.entry("java.lang.Enum", Set.of("name")), Map.entry("java.lang.Thread", Set.of("currentThread")), Map.entry("java.lang.StringBuilder", Set.of("toString", "append", "reverse")), Map.entry("java.lang.StringBuffer", Set.of("toString", "append", "reverse")),
    Map.entry("java.util.Collection", Set.of("stream", "iterator", "toArray")), Map.entry("java.util.List", Set.of("iterator", "listIterator", "subList", "toArray", "reversed", "of", "copyOf")), Map.entry("java.util.Set", Set.of("iterator", "toArray", "of", "copyOf")), Map.entry("java.util.Map", Set.of("keySet", "values", "entrySet", "of", "copyOf", "entry", "ofEntries")),
    Map.entry("java.util.Collections", Set.of("unmodifiableList", "unmodifiableSet", "unmodifiableMap", "unmodifiableCollection", "singletonList", "singleton", "singletonMap", "synchronizedList", "synchronizedSet", "synchronizedMap")), Map.entry("java.util.Arrays", Set.of("asList", "copyOf", "copyOfRange", "stream", "toString")), Map.entry("java.util.Objects", Set.of("requireNonNull", "requireNonNullElse", "requireNonNullElseGet")),
    Map.entry("java.util.Optional", Set.of("of", "empty", "ofNullable", "map", "filter", "flatMap", "get", "orElseThrow")), Map.entry("java.util.UUID", Set.of("randomUUID")), Map.entry("java.util.regex.Pattern", Set.of("compile", "quote")), Map.entry("java.util.stream.Stream", Set.of("toList", "toArray", "collect")), Map.entry("java.nio.charset.Charset", Set.of("defaultCharset")),
    Map.entry("java.nio.file.Path", Set.of("of", "toString", "resolve", "toAbsolutePath", "toFile")), Map.entry("java.io.File", Set.of("getName", "getPath", "toPath")), Map.entry("java.time.LocalDate", Set.of("now", "plusDays", "toString")), Map.entry("java.math.BigDecimal", Set.of("valueOf", "add", "subtract", "multiply")));
  private FlowNulls() {}

  /** Whether a variable of the method holds an object at a place, because the code before has asked it for something on every way. */
  static boolean isAsked(IVariableBinding v, ASTNode place) {
    if (v == null || v.isField()) return false; ASTNode body = Code.around(place, BodyDeclaration.class); int at = place.getStartPosition(); List<SimpleName> all = Code.uses(body, v); ASTNode loop = Code.loop(place);
    for (SimpleName use : all) {
      ASTNode up = use.getParent(); if (use.getStartPosition() >= at || !(up instanceof MethodInvocation m && m.getExpression() == use || up instanceof QualifiedName q && q.getQualifier() == use || up instanceof ArrayAccess a && a.getArray() == use || use.resolveUnboxing()) || !isSure(use, place)) continue;
      if (all.stream().noneMatch(one -> Code.isWritten(one) && (one.getStartPosition() > use.getStartPosition() && one.getStartPosition() < at || loop != null && one.getStartPosition() > loop.getStartPosition() && one.getStartPosition() < Code.end(loop)))) return true;
    } return false;
  }
  /** Whether each value of a variable of the method, or of a final field, is an object. */
  private static boolean isHeld(Expression e) {
    IVariableBinding v = Code.variable(e); if (v == null || !(((CompilationUnit) e.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f)) return false; Expression first = f.getInitializer(); if (v.isField()) return Modifier.isFinal(v.getModifiers()) && first != null && isValue(first);
    return (first == null || isValue(first)) && Code.uses(Code.around(e, BodyDeclaration.class), v).stream().allMatch(use -> !(Code.outmost(use).getParent() instanceof Assignment a) || a.getLeftHandSide() != Code.outmost(use) || a.getOperator() != Assignment.Operator.ASSIGN || isValue(a.getRightHandSide()));
  }
  private static boolean isValue(Expression e) { return Code.bare(e) instanceof SimpleName ? isAsked(Code.variable(e), e) : isMade(e, 1); }
  /** Whether a part of the code has run whenever a later one does. */
  private static boolean isSure(ASTNode n, ASTNode place) {
    for (ASTNode up = n.getParent(); up != null; n = up, up = up.getParent()) {
      StructuralPropertyDescriptor role = n.getLocationInParent(); boolean common = up.getStartPosition() <= place.getStartPosition() && Code.end(up) >= Code.end(place);
      if (up instanceof BodyDeclaration || up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration) return common && !(up instanceof AbstractTypeDeclaration); if (up instanceof InfixExpression i && FlowCode.rank(i) >= FlowCode.AND) { if (!common && role != InfixExpression.LEFT_OPERAND_PROPERTY) return false; }
      else if (up instanceof IfStatement && role != IfStatement.EXPRESSION_PROPERTY || up instanceof ConditionalExpression && role != ConditionalExpression.EXPRESSION_PROPERTY || up instanceof CatchClause || up instanceof TryStatement && role != TryStatement.RESOURCES2_PROPERTY || role == SwitchStatement.STATEMENTS_PROPERTY || role == SwitchExpression.STATEMENTS_PROPERTY || role == ForStatement.UPDATERS_PROPERTY || Code.isLoop(up) && Code.loopBody(up) == n || up instanceof LabeledStatement && !common) return false;
      if (common) return true;
    } return false;
  }
  /** What "x == null" gives where that is known. */
  static Boolean truth(Expression e) {
    e = Code.bare(e); if (!(e instanceof InfixExpression i) || FlowCode.rank(i) != FlowCode.EQUAL || i.hasExtendedOperands()) return null; Expression x = Code.isNull(i.getRightOperand()) ? i.getLeftOperand() : Code.isNull(i.getLeftOperand()) ? i.getRightOperand() : null; return x != null && isAsked(Code.own(x), e) ? i.getOperator() == InfixExpression.Operator.NOT_EQUALS : null;
  }

  static boolean isMade(Expression e) { return isMade(e, 0); }
  private static boolean isMade(Expression e, int deep) {
    e = Code.bare(e); ITypeBinding t = Code.type(e); if (t == null) return false; if (t.isPrimitive()) return !Code.isPrimitive(t, "void");
    if (e instanceof CastExpression c) return isMade(c.getExpression(), deep); if (e instanceof ConditionalExpression c) return isMade(c.getThenExpression(), deep) && isMade(c.getElseExpression(), deep); if (e instanceof MethodInvocation m) return isMade(m, deep);
    return e instanceof InfixExpression || e instanceof PrefixExpression || e instanceof PostfixExpression || e instanceof StringLiteral || e instanceof TextBlock || e instanceof TypeLiteral || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof ThisExpression || e instanceof SimpleName && deep == 0 && (isAsked(Code.variable(e), e) || isHeld(e));
  }
  private static boolean isMade(MethodInvocation call, int deep) {
    IMethodBinding m = call.resolveMethodBinding(); if (m == null) return false; String in = Code.name(m.getDeclaringClass()), name = m.getName();
    if (in.equals("java.lang.String")) return !name.equals("describeConstable") && !name.equals("transform") && !(name.equals("valueOf") && Code.is(m.getParameterTypes()[0], "java.lang.Object")); if (SURE.getOrDefault(in, Set.of()).contains(name)) return true;
    // A method of a wrapper class gives another object, except where it only wraps what it gets.
    if (Code.isBox(m.getDeclaringClass()) && Modifier.isStatic(m.getModifiers())) return !name.equals("valueOf") || Code.is(m.getParameterTypes()[0], "java.lang.String"); if (m.getDeclaringClass().isEnum() && Modifier.isStatic(m.getModifiers()) && (name.equals("valueOf") || name.equals("values"))) return true;
    if (deep > 4 || !(((CompilationUnit) call.getRoot()).findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration own) || own.getBody() == null || (m.getModifiers() & (Modifier.PRIVATE | Modifier.STATIC | Modifier.FINAL)) == 0 && !Modifier.isFinal(m.getDeclaringClass().getModifiers())) return false;
    List<Expression> given = new ArrayList<>(); own.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement s) { given.add(s.getExpression()); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } });
    for (Expression one : given) {
      IVariableBinding v = Code.bare(one) instanceof SimpleName ? Code.variable(one) : null; int at = -1; for (int i = 0; v != null && i < own.parameters().size(); i++) if (v.isEqualTo(((VariableDeclaration) own.parameters().get(i)).resolveBinding())) at = i;
      if (at >= 0 && at < call.arguments().size() ? Code.isNull((Expression) call.arguments().get(at)) || !v.isEffectivelyFinal() && !Modifier.isFinal(v.getModifiers()) : !isGiven(one, v, deep)) return false;
    } return true;
  }
  /** The result of a method: also a variable that got its only value where it stands. */
  private static boolean isGiven(Expression e, IVariableBinding v, int deep) {
    if (v == null || v.isField()) return !(Code.bare(e) instanceof ConditionalExpression) && (Code.bare(e) instanceof SwitchExpression s ? isEach(s, deep) : isMade(e, deep + 1)); return v.isEffectivelyFinal() && ((CompilationUnit) e.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f && f.getInitializer() != null && isMade(f.getInitializer(), deep + 1);
  }
  static boolean isEach(SwitchExpression s, int deep) { boolean[] fits = { true }; s.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement y) { fits[0] &= isMade(y.getExpression(), deep + 1); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } }); return fits[0]; }
}
