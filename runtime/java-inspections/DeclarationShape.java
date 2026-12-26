import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** What a method does, written so that two methods have the same text when they do the same: names of variables and labels, brackets, braces around one statement and comments don't count. What the comments say follows behind a line break. */
final class DeclarationShape {
  private final Map<Object, Integer> numbers = new HashMap<>(); private boolean isOdd;
  private DeclarationShape() {}

  /** Null when another method can't be the same. source: the text of the file, or null when it isn't there. Then only the length of a comment counts. */
  static String of(MethodDeclaration n, String source) {
    IMethodBinding own = n.resolveBinding(); if (own == null || n.getBody() == null || n.isConstructor() || Modifier.isStatic(n.getModifiers()) || Modifier.isPrivate(n.getModifiers())) return null; DeclarationShape shape = new DeclarationShape(); List<String> notes = new ArrayList<>(), thrown = new ArrayList<>();
    for (Object item : n.modifiers()) if (item instanceof Annotation a && !a.getTypeName().getFullyQualifiedName().matches("(java\\.lang\\.)?(Override|SuppressWarnings)")) { if (hasName(a)) return null; notes.add(a.toString()); } for (ITypeBinding t : own.getExceptionTypes()) thrown.add(Code.name(t)); Collections.sort(notes); Collections.sort(thrown);
    for (Object item : n.typeParameters()) shape.number(((TypeParameter) item).resolveBinding()); for (Object item : n.parameters()) { SingleVariableDeclaration p = (SingleVariableDeclaration) item; for (Object note : p.modifiers()) if (note instanceof Annotation a) notes.add(a.toString()); shape.number(p.resolveBinding()); }
    int seen = own.getModifiers() & (Modifier.PUBLIC | Modifier.PROTECTED | Modifier.STRICTFP) | (own.getDeclaringClass().isInterface() ? Modifier.PUBLIC : 0);
    String all = seen + " " + Modifier.isSynchronized(own.getModifiers()) + " " + Code.name(own.getReturnType()) + " " + thrown + notes + n.isVarargs() + shape.say(n.getBody()); return shape.isOdd ? null : brief(all) + "\n" + brief(said(n, source));
  }
  /** Whether a method repeats the one above it. A comment of its own is a reason for it to be there. */
  static boolean isSame(String own, String above) { return own != null && above != null && (own.equals(above) || own.endsWith("\n") && above.startsWith(own)); }
  private static String brief(String text) { return text.length() < 64 ? text : text.length() + " " + text.hashCode() + " " + new StringBuilder(text).reverse().toString().hashCode(); }
  /** An annotation that names a constant is never seen as the same. */
  private static boolean hasName(Annotation a) { boolean[] found = { false }; for (Object item : a instanceof NormalAnnotation n ? n.values() : a instanceof SingleMemberAnnotation s ? List.of(s.getValue()) : List.of()) (item instanceof MemberValuePair p ? p.getValue() : (Expression) item).accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.resolveBinding() instanceof IVariableBinding; return false; } }); return found[0]; }
  private static String said(MethodDeclaration n, String source) {
    if (!(n.getRoot() instanceof CompilationUnit unit)) return ""; List<?> all = unit.getCommentList(); int from = 0, to = all.size(), start = n.getBody().getStartPosition(); while (from < to) { int middle = (from + to) / 2; if (((ASTNode) all.get(middle)).getStartPosition() < start) from = middle + 1; else to = middle; }
    StringBuilder text = new StringBuilder(n.getJavadoc() == null ? "" : n.getJavadoc().toString()); for (int i = from; i < all.size() && ((ASTNode) all.get(i)).getStartPosition() < Code.end(n); i++) { ASTNode one = (ASTNode) all.get(i); text.append(source == null ? String.valueOf(one.getLength()) : source.substring(one.getStartPosition(), Code.end(one))).append(' '); } return text.toString();
  }
  private int number(Object b) { return numbers.computeIfAbsent(b, key -> numbers.size()); }

  private String say(ASTNode n) {
    if (n == null) return ""; if (n instanceof Block b) { List<String> parts = parts(b.statements()); return parts.size() == 1 ? parts.get(0) : "{" + String.join(";", parts) + "}"; }
    // A class with a name inside is never seen as the same.
    if (n instanceof TypeDeclarationStatement) { isOdd = true; return ""; }
    if (n instanceof LambdaExpression l) return "lambda" + l.parameters().stream().map(p -> number(((VariableDeclaration) p).resolveBinding())).toList() + (l.getBody() instanceof Block b && b.statements().size() == 1 && Code.expression((Statement) b.statements().get(0)) instanceof Expression only ? say(only) : l.getBody() instanceof Block b && b.statements().size() == 1 && b.statements().get(0) instanceof ReturnStatement s && s.getExpression() != null ? say(s.getExpression()) : say(l.getBody()));
    if (n instanceof SwitchStatement s) return "switch(" + say(s.getExpression()) + parts(s.statements()) + ")"; if (n instanceof YieldStatement y && y.isImplicit()) return n.getParent() instanceof SwitchStatement ? ASTNode.EXPRESSION_STATEMENT + "(" + say(y.getExpression()) + ",)" : "value(" + say(y.getExpression()) + ")";
    if (n instanceof NumberLiteral || n instanceof StringLiteral || n instanceof TextBlock || n instanceof CharacterLiteral) return ((Expression) n).resolveConstantExpressionValue() instanceof Object value ? value.getClass().getSimpleName() + " " + value : n.toString();
    if (n instanceof PrimitiveType t && t.annotations().isEmpty()) return t.toString(); if (n instanceof SimpleType t && t.annotations().isEmpty()) return t.isVar() && t.resolveBinding() != null ? t.resolveBinding().getQualifiedName() : say(t.getName()); if (n instanceof SuperFieldAccess f && f.getQualifier() == null) return name(f.getName());
    if (n instanceof ParenthesizedExpression p) return say(p.getExpression()); if (n instanceof ThisExpression t) return isOwn(t) ? "this" : t.getQualifier().resolveTypeBinding() == null ? "other" : Code.name(t.getQualifier().resolveTypeBinding()) + ".this";
    if (n instanceof SimpleName s) return name(s); if (n instanceof QualifiedName q) return field(q.getQualifier(), q.getName()); if (n instanceof FieldAccess f) return field(f.getExpression(), f.getName());
    if (n instanceof InfixExpression i && isEither(i)) { List<String> parts = new ArrayList<>(List.of(say(i.getLeftOperand()), say(i.getRightOperand()))); for (Object more : i.extendedOperands()) parts.add(say((ASTNode) more)); Collections.sort(parts); return "(" + String.join(i.getOperator().toString(), parts) + ")"; }
    if (n instanceof InfixExpression i && !i.hasExtendedOperands() && (i.getOperator() == InfixExpression.Operator.GREATER || i.getOperator() == InfixExpression.Operator.GREATER_EQUALS)) return ASTNode.INFIX_EXPRESSION + "(" + say(i.getRightOperand()) + (i.getOperator() == InfixExpression.Operator.GREATER ? "<" : "<=") + say(i.getLeftOperand()) + ")";
    if (n instanceof InfixExpression i) { StringBuilder text = new StringBuilder(ASTNode.INFIX_EXPRESSION + "(").append(say(i.getLeftOperand())).append(i.getOperator()).append(say(i.getRightOperand())); for (Object more : i.extendedOperands()) text.append(i.getOperator()).append(say((ASTNode) more)); return text.append(')').toString(); }
    if (n instanceof MethodInvocation m && m.getExpression() != null && m.resolveMethodBinding() != null && (Code.bare(m.getExpression()) instanceof ThisExpression || Modifier.isStatic(m.resolveMethodBinding().getModifiers()))) return "call(" + name(m.getName()) + all(m.arguments()) + ")";
    if (n instanceof MethodInvocation m && m.getExpression() == null) return "call(" + name(m.getName()) + all(m.arguments()) + ")";
    StringBuilder text = new StringBuilder().append(n.getNodeType()).append('('); for (Object item : n.structuralPropertiesForType()) { StructuralPropertyDescriptor part = (StructuralPropertyDescriptor) item; Object value = part.getId().equals("javadoc") ? null : n.getStructuralProperty(part); text.append(value instanceof ASTNode one ? say(one) : value instanceof List<?> list ? all(list) : String.valueOf(value)).append(','); }
    return text.append(')').toString();
  }
  /** "this" of the class around, not of one further out. */
  private static boolean isOwn(ThisExpression t) { if (t.getQualifier() == null) return true; ASTNode up = t; while (up != null && !(up instanceof AbstractTypeDeclaration || up instanceof AnonymousClassDeclaration)) up = up.getParent(); return up instanceof AbstractTypeDeclaration d && d.resolveBinding() != null && t.getQualifier().resolveTypeBinding() != null && d.resolveBinding().getErasure().isEqualTo(t.getQualifier().resolveTypeBinding().getErasure()); }
  /** Statements without the braces that only group them. */
  private List<String> parts(List<?> list) { List<String> all = new ArrayList<>(); for (Object one : list) if (one instanceof Block b) all.addAll(parts(b.statements())); else if (!(one instanceof EmptyStatement)) all.add(say((ASTNode) one)); return all; }
  private String all(List<?> list) { StringBuilder text = new StringBuilder("["); for (Object one : list) if (!(one instanceof Modifier m && m.isFinal())) text.append(say((ASTNode) one)).append(' '); return text.append(']').toString(); }
  /** The operands can change places. */
  private static boolean isEither(InfixExpression i) {
    InfixExpression.Operator own = i.getOperator(); return own == InfixExpression.Operator.PLUS && !Code.isString(i) || own == InfixExpression.Operator.TIMES || own == InfixExpression.Operator.AND || own == InfixExpression.Operator.OR || own == InfixExpression.Operator.XOR || own == InfixExpression.Operator.EQUALS || own == InfixExpression.Operator.NOT_EQUALS;
  }
  private String field(Expression from, SimpleName n) { return Code.bare(from) instanceof ThisExpression || n.resolveBinding() instanceof IVariableBinding v && v.isField() && Modifier.isStatic(v.getModifiers()) || n.resolveBinding() instanceof ITypeBinding ? name(n) : say(from) + "." + name(n); }
  private String name(SimpleName n) {
    if (n.getParent() instanceof LabeledStatement || n.getParent() instanceof BreakStatement || n.getParent() instanceof ContinueStatement) return "label" + number(n.getIdentifier()); IBinding b = n.resolveBinding(); if (b instanceof IVariableBinding v) return v.isField() ? Code.name(v.getDeclaringClass()) + "#" + v.getName() : "v" + number(v.getVariableDeclaration());
    if (b instanceof IMethodBinding m) { isOdd |= m.getDeclaringClass().isAnonymous() && n.getParent() instanceof MethodInvocation call && Code.bare(call.getExpression()) instanceof ClassInstanceCreation; StringBuilder text = new StringBuilder(m.getDeclaringClass().isAnonymous() ? "" : Code.name(m.getDeclaringClass())).append('#').append(m.getName()); for (ITypeBinding p : m.getMethodDeclaration().getParameterTypes()) text.append(' ').append(Code.name(p)); return text.toString(); }
    return b instanceof ITypeBinding t ? t.isTypeVariable() ? "t" + (t.getDeclaringMethod() == null ? t.getName() : String.valueOf(number(t))) : t.getQualifiedName() : n.getIdentifier();
  }
}
