import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.eclipse.jdt.core.dom.*;

/** New text for expressions: opposites, parentheses, lambdas. */
final class LayoutCode {
  private LayoutCode() {}
  /** An expression for a place that needs a certain rank: with parentheses where they are missing. */
  static String in(Report r, Expression e, int least) { String code = r.text(Code.bare(e)); return Intentions.rank(e) < least ? "(" + code + ")" : code; }
  /** The opposite of a condition. */
  static String not(Report r, Expression whole, int least) { return not(r::text, whole, least); }
  /** The same when another text stands for some parts of it. */
  static String not(Function<ASTNode, String> text, Expression whole, int least) {
    Expression e = Code.bare(whole); String code; int rank = 14;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { Expression own = Code.bare(p.getOperand()); code = text.apply(own); rank = Intentions.rank(own); }
    else if (e instanceof BooleanLiteral b) { code = String.valueOf(!b.booleanValue()); rank = 16; }
    else if (e instanceof InfixExpression i && !i.hasExtendedOperands() && Intentions.opposite(i.getOperator()) != null && !(Intentions.rank(i.getOperator()) == 10 && (Code.isFloating(Code.type(i.getLeftOperand())) || Code.isFloating(Code.type(i.getRightOperand()))))) { rank = Intentions.rank(i.getOperator()); code = text.apply(i.getLeftOperand()) + " " + Intentions.opposite(i.getOperator()) + " " + text.apply(i.getRightOperand()); }
    else if (e instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) { InfixExpression.Operator other = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND ? InfixExpression.Operator.CONDITIONAL_OR : InfixExpression.Operator.CONDITIONAL_AND; int own = rank = Intentions.rank(other); code = Common.operands(i).stream().map(x -> not(text, x, own)).collect(Collectors.joining(" " + other + " ")); }
    else if (e instanceof MethodInvocation m && opposite(m) != null) { code = text.apply(e); int at = code.indexOf(m.getName().getIdentifier(), text.apply(m.getExpression()).length()); code = code.substring(0, at) + opposite(m) + code.substring(at + m.getName().getLength()); rank = 16; }
    else if (e instanceof ConditionalExpression c) { rank = 2; code = text.apply(c.getExpression()) + " ? " + not(text, c.getThenExpression(), 3) + " : " + not(text, c.getElseExpression(), 2); }
    else { code = text.apply(e); code = Intentions.rank(e) < 14 ? "!(" + code + ")" : "!" + code; }
    return rank < least ? "(" + code + ")" : code;
  }
  /** The method that says no where another one says yes; null for all but those of streams and of Optional. */
  private static String opposite(MethodInvocation m) {
    if (m.getExpression() == null || m.resolveMethodBinding() == null) return null; ITypeBinding in = m.resolveMethodBinding().getDeclaringClass(); String name = m.getName().getIdentifier(), other = LayoutStreams.isStream(in) ? name.equals("anyMatch") ? "noneMatch" : name.equals("noneMatch") ? "anyMatch" : null : !Code.name(in).matches("java\\.util\\.Optional(Int|Long|Double)?") ? null : name.equals("isPresent") ? "isEmpty" : name.equals("isEmpty") ? "isPresent" : null;
    for (IMethodBinding b : in.getDeclaredMethods()) if (b.getName().equals(other)) return other; return null;
  }
  /** The text of a node with other words for some of its parts. */
  static String with(Report r, ASTNode whole, List<? extends ASTNode> parts, String word) {
    StringBuilder out = new StringBuilder(); int from = whole.getStartPosition(); List<ASTNode> all = new ArrayList<>(parts); all.sort(Comparator.comparingInt(ASTNode::getStartPosition));
    for (ASTNode part : all) if (part.getStartPosition() >= from && Code.end(part) <= Code.end(whole)) { out.append(r.text, from, part.getStartPosition()).append(word); from = Code.end(part); } return out.append(r.text, from, Code.end(whole)).toString();
  }
  /** The name of the only parameter of a new lambda. */
  static String parameter(ASTNode at, ITypeBinding type) { String name = LayoutTypes.named(type), other = name.equals("s") ? "string" : name.equals("o") ? "object" : name; return !isKnown(at, name) ? name : LayoutTypes.free(at, other, known(at), 1); }
  static Set<String> known(ASTNode at) { Set<String> all = new java.util.HashSet<>(); at.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { all.add(n.getIdentifier()); return true; } }); return all; }
  private static boolean isKnown(ASTNode at, String name) { return known(at).contains(name) || Code.isTaken(at, name) || !LayoutTypes.free(at, name, Set.of(), 1).equals(name); }

  /** What a function does with a value: a method reference or a lambda; "values" are the places of the value in the code. */
  static String function(Report r, Expression whole, List<? extends ASTNode> values, ITypeBinding type) {
    Expression e = Code.bare(whole); String reference = reference(r, e, values, type); if (reference != null) return reference;
    String name = parameter(e, type); return name + " -> " + with(r, e, values, name);
  }
  private static boolean isValue(Object e, List<? extends ASTNode> values) { return values.size() == 1 && e instanceof Expression x && Code.bare(x) == values.get(0); }
  private static String reference(Report r, Expression e, List<? extends ASTNode> values, ITypeBinding type) {
    if (e instanceof MethodInvocation m && m.resolveMethodBinding() != null && m.typeArguments().isEmpty()) {
      IMethodBinding b = m.resolveMethodBinding(); String name = m.getName().getIdentifier(); boolean isStatic = Modifier.isStatic(b.getModifiers()), odd = false; if (b.isVarargs() && m.arguments().size() >= b.getParameterTypes().length) return null;
      if (m.arguments().isEmpty() && m.getExpression() != null && isValue(m.getExpression(), values)) { ITypeBinding own = type.isWildcardType() || type.isCapture() || type.isTypeVariable() ? type.getErasure() : type; for (ITypeBinding t = own; t != null; t = t.getSuperclass()) for (IMethodBinding x : t.getDeclaredMethods()) odd |= x.getName().equals(name) && Modifier.isStatic(x.getModifiers()) && x.getParameterTypes().length == 1; ITypeBinding in = b.getDeclaringClass().getErasure(); if (odd && name.equals("toString")) return "Object::toString"; return odd || isStatic ? null : LayoutTypes.text(own.isArray() && name.equals("clone") ? own : Modifier.isPublic(in.getModifiers()) || in.isFromSource() ? in : own.getErasure(), e) + "::" + name; }
      if (m.arguments().size() != 1 || !isValue(m.arguments().get(0), values)) return null; Expression from = m.getExpression(); ITypeBinding in = LayoutLambdas.around(e);
      if (from == null) return isStatic ? LayoutTypes.text(b.getDeclaringClass().getErasure(), e) + "::" + name : in != null && LayoutTypes.isBelow(in, b.getDeclaringClass()) ? "this::" + name : null;
      return from instanceof Name || from instanceof ThisExpression || from instanceof FieldAccess f && f.getExpression() instanceof ThisExpression ? r.text(from) + "::" + name : null;
    }
    return e instanceof ClassInstanceCreation c && c.getExpression() == null && c.getAnonymousClassDeclaration() == null && c.arguments().size() == 1 && isValue(c.arguments().get(0), values) && c.resolveConstructorBinding() != null && !c.resolveConstructorBinding().isVarargs() ? LayoutTypes.text(c.resolveConstructorBinding().getDeclaringClass().getErasure(), e) + "::new" : null;
  }
  /** Code that gives a value when it is asked for. */
  static String supplier(Report r, Expression whole) {
    Expression e = Code.bare(whole); if (e instanceof MethodInvocation m && m.arguments().isEmpty() && m.typeArguments().isEmpty() && m.resolveMethodBinding() != null) {
      IMethodBinding b = m.resolveMethodBinding(); String name = m.getName().getIdentifier(); ITypeBinding in = LayoutLambdas.around(e); Expression from = m.getExpression(); if (from == null && Modifier.isStatic(b.getModifiers())) return LayoutTypes.text(b.getDeclaringClass().getErasure(), e) + "::" + name; if (from == null && in != null && LayoutTypes.isBelow(in, b.getDeclaringClass())) return "this::" + name;
      if (from instanceof Name n && (n.resolveBinding() instanceof ITypeBinding || n.resolveBinding() instanceof IVariableBinding v && !v.isField()) || from instanceof ThisExpression) return r.text(from) + "::" + name;
    }
    if (e instanceof ClassInstanceCreation c && c.getExpression() == null && c.arguments().isEmpty() && c.getAnonymousClassDeclaration() == null && c.resolveConstructorBinding() != null) return LayoutTypes.text(c.resolveConstructorBinding().getDeclaringClass().getErasure(), e) + "::new";
    return "() -> " + r.text(whole);
  }
}
