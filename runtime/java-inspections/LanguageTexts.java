import java.util.*;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Texts that stand in the code and that nobody can translate there. */
final class LanguageTexts extends ASTVisitor {
  private static final String ID = "HardCodedStringLiteral";
  /** Texts that are names, addresses and marks and not words. */
  private static final String TECHNICAL = "((?i)https?://.+)|\\w*(\\.\\w+)+|\\w*[$]\\w*|((?i)</?(html|b|i|body|br|li|ol|ul|code)/?>)*|&\\w+;|[A-Za-z][a-z0-9]*([A-Z]+[a-z0-9]*)+";
  private final Report r; private final ExpressionPurity purity; private final Pattern technical; private final Set<Integer> marked = new HashSet<>(); private final Map<IVariableBinding, Boolean> plain = new HashMap<>();
  LanguageTexts(Report report) {
    r = report; purity = new ExpressionPurity(report); Pattern own; try { own = Pattern.compile(report.value("HardCodedStringLiteral.nonNlsLiteralPattern", TECHNICAL)); } catch (java.util.regex.PatternSyntaxException e) { own = Pattern.compile(TECHNICAL); } technical = own; if (!r.on(ID)) return;
    String mark = report.value("HardCodedStringLiteral.nonNlsCommentPattern", "NON-NLS"); for (Object item : r.unit.getCommentList()) if (item instanceof Comment c && !c.isDocComment() && !mark.isBlank() && r.text(c).contains(mark)) marked.add(r.unit.getLineNumber(c.getStartPosition()));
  }
  @Override public boolean preVisit2(ASTNode n) { return r.on(ID) && !(n instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("SuppressWarnings")); }
  @Override public boolean visit(StringLiteral n) { text(n, n.getLiteralValue()); return true; }
  @Override public boolean visit(TextBlock n) { text(n, n.getLiteralValue()); return true; }
  @Override public boolean visit(CharacterLiteral n) { if (!(n.getParent() instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS)) text(n, value(n)); return true; }
  /** The tree can't read every escape, "\s" for one. */
  static String value(CharacterLiteral n) { try { return String.valueOf(n.charValue()); } catch (IllegalArgumentException e) { String own = n.getEscapedValue().replaceAll("\\\\u+005[cC]", "\\\\"); return own.substring(1, own.length() - 1).translateEscapes(); } }
  private void text(Expression n, String value) {
    if (r.on("HardCodedStringLiteral.ignoreForNonAlpha") && value.chars().noneMatch(Character::isLetter) || technical.matcher(value).matches() || marked.contains(r.unit.getLineNumber(Code.end(n))) || isMarked(n)) return;
    if (r.on("HardCodedStringLiteral.ignoreForClassReferences") && isClass(value) || r.on("HardCodedStringLiteral.ignoreForPropertyKeyReferences") && r.isKey.test(value)) return;
    if (r.on("HardCodedStringLiteral.ignoreToString") && Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration m && m.getName().getIdentifier().equals("toString") && m.parameters().isEmpty()) return;
    for (Expression at = n; at != null; at = above(at, true)) if (isTechnical(at) || at.getParent() instanceof Assignment a && isUsedSo(Code.variable(a.getLeftHandSide())) || at.getParent() instanceof VariableDeclaration d && isUsedSo(d.resolveBinding())) return;
    r.add(ID, n, "This text stands in the code: " + r.text(n));
  }
  /** Whether a text names a class of the JDK, as in "java/util/Map$Entry". */
  private static boolean isClass(String value) { if (!value.matches("javax?([./][\\w$]+)+")) return false; try { Class.forName(value.replace('/', '.'), false, ClassLoader.getPlatformClassLoader()); return true; } catch (ClassNotFoundException | LinkageError e) { return false; } }
  /** Whether @NonNls says that the texts of a declaration are no words. */
  private static boolean isMarked(ASTNode n) { for (ASTNode up = n; up != null; up = up.getParent()) for (Object item : up instanceof BodyDeclaration b ? b.modifiers() : up instanceof VariableDeclarationStatement s ? s.modifiers() : List.of()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("NonNls")) return true; return false; }

  /** The value a text is a part of, or null; with given also the result of a method that passes it on. */
  private Expression above(Expression at, boolean given) {
    ASTNode up = at.getParent();
    if (up instanceof ParenthesizedExpression || up instanceof CastExpression || up instanceof ArrayInitializer || up instanceof ArrayCreation || up instanceof ArrayAccess a && a.getArray() == at || up instanceof ConditionalExpression c && c.getExpression() != at || up instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS || up instanceof Assignment) return (Expression) up;
    if (up instanceof LambdaExpression && up.getParent() instanceof MethodInvocation m && m.arguments().contains(up)) return given && isPassed(m, up) ? m : null;
    if (up instanceof MethodInvocation m && (m.getExpression() == at ? Code.isString(at) && Code.isString(m) : given && isPassed(m, at)) || given && up instanceof ClassInstanceCreation c && c.getExpression() == null && Code.isString(c)) return (Expression) up;
    return up instanceof YieldStatement || up instanceof ExpressionStatement && up.getParent() instanceof SwitchExpression ? Code.around(up, SwitchExpression.class) : null;
  }
  /** Whether a method gives back what it gets: a value of the same type parameter, a text with the words in it, or what an own method without effects makes of it. */
  private boolean isPassed(MethodInvocation call, ASTNode given) {
    IMethodBinding m = call.resolveMethodBinding(); if (m == null) return false; IMethodBinding own = m.getMethodDeclaration(); ITypeBinding[] all = own.getParameterTypes(); int at = call.arguments().indexOf(given); if (at < all.length && own.getReturnType().isTypeVariable()) { ITypeBinding[] parts = all[at].getTypeArguments(); ITypeBinding gets = given instanceof LambdaExpression && parts.length > 0 ? parts[parts.length - 1] : all[at]; if (own.getReturnType().isEqualTo(gets.isWildcardType() ? gets.getBound() : gets)) return true; }
    return !(given instanceof LambdaExpression) && Code.isString(call) && (own.getDeclaringClass().isFromSource() ? !ExpressionPurity.isOpen(own, own.getDeclaringClass()) && purity.isPure(own) : WORDING.contains(Code.name(own.getDeclaringClass()) + "." + own.getName()));
  }
  private static final Set<String> WORDING = Set.of("java.lang.String.format", "java.lang.String.formatted", "java.lang.String.replace", "java.lang.String.replaceAll", "java.lang.String.replaceFirst", "java.lang.String.valueOf", "java.text.MessageFormat.format", "java.util.Objects.toString");
  /** Whether nobody reads a value as words where it goes. */
  private boolean isTechnical(Expression at) {
    ASTNode up = at.getParent(), in = up; if (up instanceof MethodInvocation m && m.getExpression() == at) in = up.getParent(); while (in instanceof InfixExpression || in instanceof ParenthesizedExpression) in = in.getParent(); if (in instanceof AssertStatement) return r.on("HardCodedStringLiteral.ignoreForAssertStatements"); if (up instanceof MethodInvocation m && m.getExpression() == at) return m.getName().getIdentifier().equals("length") && Code.isString(at) || isLike(m, m.arguments());
    if (up instanceof VariableDeclarationFragment f && f.getParent() instanceof FieldDeclaration d && Modifier.isStatic(d.getModifiers()) && Modifier.isFinal(d.getModifiers())) return r.on("HardCodedStringLiteral.ignoreAssignedToConstants"); if (up instanceof EnumConstantDeclaration) return r.on("HardCodedStringLiteral.ignoreForEnumConstants");
    if (up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS)) return isName(i.getLeftOperand() == at ? i.getRightOperand() : i.getLeftOperand());
    if (up instanceof ClassInstanceCreation c && c.arguments().contains(at)) return isFault(c.getType().resolveBinding()) || LanguageWords.isName(c.resolveConstructorBinding(), c.arguments().indexOf(at)); if (up instanceof SuperConstructorInvocation || up instanceof ConstructorInvocation) return isFault(LanguageScope.type(LanguageScope.holder(up)));
    if (up instanceof MethodInvocation m && m.arguments().contains(at)) return r.on("HardCodedStringLiteral.ignoreForJUnitAsserts") && isCheck(m.resolveMethodBinding()) || LanguageWords.isName(m.resolveMethodBinding(), m.arguments().indexOf(at)) || m.getExpression() != null && COMPARING.contains(m.getName().getIdentifier()) && isName(m.getExpression()); return false;
  }
  private static final Set<String> COMPARING = Set.of("equals", "equalsIgnoreCase", "startsWith", "endsWith");
  private boolean isLike(MethodInvocation m, List<?> arguments) { return COMPARING.contains(m.getName().getIdentifier()) && !arguments.isEmpty() && isName((Expression) arguments.get(0)); }
  private boolean isFault(ITypeBinding t) { return t != null && (r.on("HardCodedStringLiteral.ignoreForExceptionConstructors") ? Code.isA(t, "java.lang.Throwable") : List.of(r.value("HardCodedStringLiteral.ignoreForSpecifiedExceptionConstructors", "").split(",")).contains(Code.name(t))); }
  private static boolean isCheck(IMethodBinding m) { return m != null && m.getName().matches("(assert|fail).*") && Code.is(m.getDeclaringClass(), "junit.framework.Assert", "junit.framework.TestCase", "org.junit.Assert", "org.junit.jupiter.api.Assertions"); }
  /** Whether a value comes from a method that gives names of the program, or from a variable that began with one. */
  private boolean isName(Expression e) {
    Expression own = Code.bare(e); if (own instanceof MethodInvocation m) return LanguageWords.isName(m.resolveMethodBinding(), -1);
    return own instanceof SimpleName n && n.resolveBinding() instanceof IVariableBinding v && !v.isField() && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d && Code.bare(d.getInitializer()) instanceof MethodInvocation m && LanguageWords.isName(m.resolveMethodBinding(), -1);
  }
  /** Whether a local variable only goes where nobody reads it as words. */
  private boolean isUsedSo(IVariableBinding v) {
    if (v == null || v.isField() || v.isParameter()) return false; Boolean known = plain.get(v); if (known != null) return known; plain.put(v, false); boolean any = false;
    for (SimpleName use : Code.uses(r.unit, v)) { if (use.getParent() instanceof Assignment a && a.getLeftHandSide() == use) continue; any = true; Expression at = use; while (at != null && !isTechnical(at)) at = above(at, false); if (at == null) return false; }
    plain.put(v, any); return any;
  }
}
