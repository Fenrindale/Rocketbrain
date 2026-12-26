import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Lambdas that can be written shorter: a method reference, an expression instead of a block, a ready comparator. */
final class ExpressionLambdas extends ASTVisitor {
  private static final Pattern NUMBERED = Pattern.compile("(.*\\D)\\d+");
  // Words that the name of a type can become.
  private static final Set<String> KEYWORDS = Set.of("byte", "char", "class", "default", "double", "enum", "float", "int", "interface", "long", "package", "short");
  private final Report r; private final ExpressionText texts; private final ExpressionReferences references;
  ExpressionLambdas(Report report, ExpressionText texts, ExpressionReferences references) { r = report; this.texts = texts; this.references = references; }

  @Override public boolean visit(LambdaExpression n) {
    if (Code.single(n.resolveTypeBinding()) == null) return true; Expression body = only(n.getBody()); List<IVariableBinding> all = parameters(n);
    if (body != null && r.on("Convert2MethodRef")) referred(n, body, all); if (body != null && r.on("CodeBlock2Expr") && n.getBody() instanceof Block b) opened(n, b, body); if (r.on("ComparatorCombinators") && all.size() == 2 && !all.contains(null) && Code.is(n.resolveTypeBinding(), "java.util.Comparator")) comparator(n, body, all.get(0), all.get(1)); return true;
  }
  static List<IVariableBinding> parameters(LambdaExpression n) { List<IVariableBinding> all = new ArrayList<>(); for (Object p : n.parameters()) all.add(((VariableDeclaration) p).resolveBinding()); return all; }
  private static boolean isTyped(LambdaExpression n) { return !n.parameters().isEmpty() && n.parameters().get(0) instanceof SingleVariableDeclaration v && !v.getType().isVar(); }
  /** The one expression that a function consists of. */
  static Expression only(ASTNode body) { if (body instanceof Expression e) return e; Statement only = Code.only((Block) body); return only instanceof ReturnStatement s ? s.getExpression() : Code.expression(only); }

  private void referred(LambdaExpression n, Expression body, List<IVariableBinding> all) {
    if (ExpressionReferences.isNoted(n.parameters())) return; ExpressionReferences.Short now = references.of(body, all, n), more = now == null ? references.more(body, all) : null; if (now == null && more == null || now != null && !isStill(n, body, all.size())) return; if (now == null) now = more; Expression bare = Code.bare(body);
    if (isTyped(n) && !ExpressionTargets.isKept(n, all.stream().map(IVariableBinding::getType).toList(), taken(bare, all, n))) return;
    // List::getClass gives Class<? extends List>, whatever the list holds.
    if (bare instanceof MethodInvocation c && c.getName().getIdentifier().equals("getClass") && c.arguments().isEmpty() && (c.getExpression() == null ? ExpressionReferences.around(n) : Code.type(c.getExpression())) instanceof ITypeBinding t && isOpen(t) && !ExpressionTargets.isResultTold(n)) return;
    // ArrayList::new doesn't say what "new ArrayList<String>()" does.
    if (bare instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType t && !t.typeArguments().isEmpty() && ExpressionTargets.isAlone(n)) return;
    if (now.safe()) texts.put(r.add("Convert2MethodRef", bare, "A method reference says the same"), "Replace lambda with method reference", n, now.text());
    else texts.put(r.add("Convert2MethodRef", n, "A method reference can stand here, too").offered(), more == null ? "Replace lambda with method reference (may change semantics)" : "Replace lambda with method reference", n, now.text());
  }
  /** Whether a call with a method reference as argument still means the same method. A reference to one of several methods of a name doesn't help to choose. */
  static boolean isStill(ASTNode n, Expression body, int takes) {
    Expression bare = Code.bare(body); IMethodBinding m = Code.method(bare); ITypeBinding t = Code.type(bare); boolean behind = m != null && isBehindClass(bare, m, takes), one = m == null || !m.isVarargs() && !isShared(m) && !(behind && m.getDeclaringClass().getTypeDeclaration().isGenericType()); return ExpressionTargets.isStill(n, new ExpressionTargets.Shape(k -> k == takes || !one && has(m, k, behind), one, true, !one || !Code.isPrimitive(t, "void"), t));
  }
  /** Own::call and Own::new, not this::call. */
  private static boolean isBehindClass(Expression body, IMethodBinding m, int takes) { return m.isConstructor() || Modifier.isStatic(m.getModifiers()) || body instanceof MethodInvocation && m.getParameterTypes().length < takes; }
  /** Whether one of the methods with the name can stand for a function with so many parameters. */
  private static boolean has(IMethodBinding m, int takes, boolean behindClass) {
    for (ITypeBinding t = m.getDeclaringClass(); t != null; t = m.isConstructor() ? null : t.getSuperclass()) for (IMethodBinding other : t.getErasure().getDeclaredMethods()) if (other.getName().equals(m.getName()) && other.isConstructor() == m.isConstructor()) {
      int count = other.getParameterTypes().length; if (behindClass && !m.isConstructor() && !Modifier.isStatic(other.getModifiers())) count++; if (count == takes || other.isVarargs() && takes >= count - 1) return true;
    }
    return false;
  }
  /** Whether a type loses something when only its class is named. */
  private static boolean isOpen(ITypeBinding t) { t = t.isArray() ? t.getElementType() : t; return t.isTypeVariable() || t.isCapture() || t.isWildcardType() || t.getTypeDeclaration().isGenericType(); }
  /** What the method behind a reference takes, in the order of the lambda's parameters. Null when the reference doesn't tell: others have its name, or the class in front of it has type parameters. */
  private static List<ITypeBinding> taken(Expression body, List<IVariableBinding> all, ASTNode at) {
    IMethodBinding m = Code.method(body); if (m == null) return all.stream().map(v -> body instanceof ArrayCreation || body instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.PLUS ? v.getType() : at.getAST().resolveWellKnownType("java.lang.Object")).toList();
    boolean first = m.getParameterTypes().length < all.size(); if (m.isVarargs() || isShared(m) || (first || m.isConstructor() || Modifier.isStatic(m.getModifiers())) && m.getDeclaringClass().getTypeDeclaration().isGenericType()) return null;
    IMethodBinding now = m.getTypeParameters().length == 0 && body instanceof MethodInvocation call ? call.resolveMethodBinding() : m; List<ITypeBinding> takes = new ArrayList<>(List.of(now.getParameterTypes())); if (now == m) takes.replaceAll(t -> t.isTypeVariable() ? t.getErasure() : t); if (first) takes.add(0, m.getName().equals("getClass") ? all.get(0).getType() : m.getDeclaringClass()); return takes;
  }
  private static boolean isShared(IMethodBinding m) {
    int count = 0; for (ITypeBinding t = m.getDeclaringClass(); t != null; t = m.isConstructor() ? null : t.getSuperclass()) for (IMethodBinding other : t.getErasure().getDeclaredMethods()) if (other.getName().equals(m.getName()) && other.isConstructor() == m.isConstructor() && (other.isEqualTo(m) || !m.overrides(other))) count++; return count > 1;
  }

  private void opened(LambdaExpression n, Block block, Expression e) {
    if (!texts.lost(block.getStartPosition(), Code.end(block), r.text(e)).isEmpty() || !ExpressionTargets.isStill(n, ExpressionTargets.Shape.of(n.parameters().size(), isTyped(n), e))) return;
    int from = e.getParent() instanceof ReturnStatement s ? s.getStartPosition() : block.getStartPosition(); r.add("CodeBlock2Expr", from, from + (e.getParent() instanceof ReturnStatement ? 6 : 1), "The lambda needs no block").fix("Replace with expression lambda", block, r.text(e));
  }

  // ---- (a, b) -> a.name().compareTo(b.name())
  /** What a comparison looks at: Int, Long or Double for numbers. Without an expression it compares the two objects themselves, in their order or the other way around. */
  private record Key(String kind, Expression of, boolean turned) {}
  private void comparator(LambdaExpression n, Expression body, IVariableBinding a, IVariableBinding b) {
    if (body == null) { chain(n, a, b); return; } Key key = key(body, a, b, false); if (key == null) return; String made = key.of == null ? key.turned ? "reverseOrder" : "naturalOrder" : "comparing" + key.kind;
    texts.put(r.add("ComparatorCombinators", n, "'Comparator." + made + "()' makes the same comparator"), "Replace with 'Comparator." + made + "'", n, "~java.util.Comparator." + made + "(" + (key.of == null ? "" : asked(n, key, a, isTyped(n) || Code.above(n) instanceof CastExpression)) + ")");
  }
  /** What a comparison goes by. In a chain the boxes are counted, too: Integer.compareTo() makes a comparingInt(). */
  private static Key key(Expression e, IVariableBinding a, IVariableBinding b, boolean counted) {
    e = Code.bare(e); Expression x, y; String kind = "";
    if (e instanceof InfixExpression i) { if (i.getOperator() != InfixExpression.Operator.MINUS || i.hasExtendedOperands() || !Code.isPrimitive(Code.type(i), "int")) return null; x = i.getLeftOperand(); y = i.getRightOperand(); kind = "Int"; }
    else if (!(e instanceof MethodInvocation call) || call.resolveMethodBinding() == null || call.getExpression() == null) return null;
    else if (call.getName().getIdentifier().equals("compareTo") && call.arguments().size() == 1 && Code.calls(call, "java.lang.Comparable", "compareTo")) { x = call.getExpression(); y = Code.argument(call, 0); if (counted) kind = switch (Code.name(Code.type(x))) { case "java.lang.Integer", "java.lang.Short", "java.lang.Byte", "java.lang.Character" -> "Int"; case "java.lang.Long" -> "Long"; case "java.lang.Double" -> "Double"; default -> ""; }; if (Common.is(x, a) && Common.is(y, b)) return new Key("", null, false); if (Common.is(x, b) && Common.is(y, a)) return new Key("", null, true); }
    else if (call.getName().getIdentifier().equals("compare") && call.arguments().size() == 2 && Modifier.isStatic(call.resolveMethodBinding().getModifiers())) {
      kind = switch (Code.name(call.resolveMethodBinding().getDeclaringClass())) { case "java.lang.Integer", "java.lang.Character", "java.lang.Byte", "java.lang.Short" -> "Int"; case "java.lang.Long" -> "Long"; case "java.lang.Double" -> "Double"; default -> null; }; if (kind == null) return null; x = Code.argument(call, 0); y = Code.argument(call, 1);
    }
    else return null;
    if (!Code.uses(x, b).isEmpty() || !Code.uses(y, a).isEmpty() || isOwn(x)) return null; return renamed(x, a).equals(renamed(y, b)) ? new Key(kind, x, false) : null;
  }
  /** Whether an expression asks the object around it for something. */
  private static boolean isOwn(Expression e) {
    boolean[] found = { false }; e.accept(new ASTVisitor() {
      @Override public boolean visit(ThisExpression n) { found[0] |= n.getQualifier() == null; return false; }
      @Override public boolean visit(SimpleName n) { ASTNode up = n.getParent(); boolean alone = up instanceof MethodInvocation m && m.getName() == n ? m.getExpression() == null : !(up instanceof QualifiedName q && q.getName() == n || up instanceof FieldAccess); IBinding b = n.resolveBinding(); found[0] |= alone && (b instanceof IMethodBinding || b instanceof IVariableBinding v && v.isField()) && !Modifier.isStatic(b.getModifiers()); return true; }
    }); return found[0];
  }
  /** The text of an expression as the parser sees it, with one variable left open. */
  private static String renamed(Expression e, IVariableBinding v) {
    StringBuilder out = new StringBuilder(); Code.bare(e).accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) { if (n instanceof SimpleName s) out.append(' ').append(v.isEqualTo(s.resolveBinding()) ? "?" : s.getIdentifier()); else if (!(n instanceof ParenthesizedExpression)) out.append(' ').append(n.getNodeType()).append('(').append(n instanceof InfixExpression i ? i.getOperator() : n instanceof PrefixExpression p ? p.getOperator() : n instanceof Assignment || n instanceof NumberLiteral || n instanceof StringLiteral || n instanceof CharacterLiteral || n instanceof BooleanLiteral || n instanceof PrimitiveType ? n.toString() : ""); }
      @Override public void postVisit(ASTNode n) { out.append(')'); }
    });
    return out.toString();
  }
  /** What a comparator is made with: a method reference, or a lambda with one parameter. */
  private String asked(LambdaExpression n, Key key, IVariableBinding a, boolean typed) {
    if (key.of == null) return (typed ? "(" + type(n, a) + " " + a.getName() + ")" : a.getName()) + " -> " + a.getName(); ExpressionReferences.Short found = references.of(key.of, List.of(a), n);
    // comparing(Entry::getValue) with a call behind it doesn't know what the entry holds.
    if (found != null && found.safe() && !(typed && (a.getType().isTypeVariable() || a.getType().getTypeDeclaration().isGenericType()))) return found.text(); String name = named(n, a);
    StringBuilder out = new StringBuilder(); int at = key.of.getStartPosition(); for (SimpleName use : Code.uses(key.of, a)) { out.append(r.text(at, use.getStartPosition())).append(name); at = Code.end(use); } out.append(r.text(at, Code.end(key.of)));
    return (typed ? "(" + type(n, a) + " " + name + ")" : name) + " -> " + out;
  }
  private String type(LambdaExpression n, IVariableBinding a) { return isTyped(n) ? r.text(((SingleVariableDeclaration) n.parameters().get(0)).getType()) : written(a.getType(), n); }
  private String written(ITypeBinding t, ASTNode at) { if (t.isCapture()) return written(t.getWildcard(), at); if (t.isWildcardType()) return t.getBound() == null ? "?" : (t.isUpperbound() ? "? extends " : "? super ") + written(t.getBound(), at); if (t.isTypeVariable()) return t.getName(); if (t.isArray()) return written(t.getComponentType(), at) + "[]"; StringBuilder args = new StringBuilder(); for (ITypeBinding one : t.getTypeArguments()) args.append(args.isEmpty() ? "<" : ", ").append(written(one, at)); return references.name(t, at) + args + (args.isEmpty() ? "" : ">"); }
  /** o1 becomes o, and "first" gets the name of its type. */
  private static String named(LambdaExpression n, IVariableBinding a) {
    String own = a.getName(); Matcher numbered = NUMBERED.matcher(own); String name = numbered.matches() ? numbered.group(1) : own.equals("first") ? ofType(a.getType()) : own; if (name.equals(own)) return own; if (!Code.isTaken(n.getParent(), name) && !KEYWORDS.contains(name)) return name;
    for (int i = 1; ; i++) if (!(name + i).equals(own) && !Code.isTaken(n.getParent(), name + i)) return name + i;
  }
  private static String ofType(ITypeBinding t) {
    if (Code.is(t, "java.lang.String")) return "s"; if (t.isArray()) return Common.many(small(t.getElementType().getErasure().getName())); String name = t.getErasure().getName(); if (t.getTypeArguments().length == 0) return small(name);
    if (Code.isA(t, "java.util.Collection")) return Common.many(small(t.getTypeArguments()[0].getErasure().getName())); StringBuilder out = new StringBuilder(); for (ITypeBinding one : t.getTypeArguments()) if (!one.isWildcardType() && !one.isCapture()) out.append(one.getErasure().getName()); return small(out + name);
  }
  private static String small(String name) { return name.isEmpty() ? "o" : Character.toLowerCase(name.charAt(0)) + name.substring(1); }

  /** int r = first comparison; if (r == 0) r = next one; return r; and the other ways to write it. */
  private void chain(LambdaExpression n, IVariableBinding a, IVariableBinding b) {
    List<Statement> all = Code.list((Block) n.getBody()); if (all.size() < 2 || !(all.get(0) instanceof VariableDeclarationStatement s) || s.fragments().size() != 1 || !(s.fragments().get(0) instanceof VariableDeclarationFragment f) || f.getInitializer() == null || f.resolveBinding() == null) return; IVariableBinding v = f.resolveBinding(); List<Key> keys = new ArrayList<>();
    keys.add(key(f.getInitializer(), a, b, true)); boolean waits = false, ends = false;
    for (int i = 1; i < all.size(); i++) {
      Statement now = all.get(i); if (ends) return;
      if (now instanceof IfStatement c && c.getElseStatement() == null) {
        Boolean same = isNone(c.getExpression(), v); Statement then = Code.only(c.getThenStatement()); if (same == null || waits) return;
        if (same) { Expression next = set(then, v); if (next == null) return; keys.add(key(next, a, b, true)); } else if (then instanceof ReturnStatement back && Common.is(back.getExpression(), v)) waits = true; else return;
      }
      else if (waits && set(now, v) != null) { keys.add(key(set(now, v), a, b, true)); waits = false; }
      else if (now instanceof ReturnStatement back && back.getExpression() != null) {
        ends = true; Expression e = Code.bare(back.getExpression()); if (waits) { keys.add(key(e, a, b, true)); continue; } if (Common.is(e, v)) continue; if (!(e instanceof ConditionalExpression c)) return;
        Boolean same = isNone(c.getExpression(), v); Expression next = Boolean.TRUE.equals(same) ? c.getThenExpression() : c.getElseExpression(); if (same == null || !Common.is(same ? c.getElseExpression() : c.getThenExpression(), v) || !(next instanceof MethodInvocation)) return; keys.add(key(next, a, b, true));
      }
      else return;
    }
    if (!ends || keys.size() < 2 || keys.contains(null) || keys.stream().anyMatch(Key::turned)) return; StringBuilder out = new StringBuilder("~java.util.Comparator");
    for (Key key : keys) out.append(key == keys.get(0) ? ".comparing" : ".thenComparing").append(key.kind).append('(').append(asked(n, key, a, key == keys.get(0))).append(')'); texts.put(r.add("ComparatorCombinators", n, "'Comparator.comparing()' and 'thenComparing()' make the same comparator"), "Replace with 'Comparator' chain", n, out.toString());
  }
  /** r == 0: true, r != 0: false, anything else: null. */
  private static Boolean isNone(Expression e, IVariableBinding v) { return Code.bare(e) instanceof InfixExpression i && !i.hasExtendedOperands() && (Common.is(i.getLeftOperand(), v) && Code.isWholeValue(i.getRightOperand(), 0) || Common.is(i.getRightOperand(), v) && Code.isWholeValue(i.getLeftOperand(), 0)) ? i.getOperator() == InfixExpression.Operator.EQUALS ? Boolean.TRUE : i.getOperator() == InfixExpression.Operator.NOT_EQUALS ? Boolean.FALSE : null : null; }
  private static Expression set(Statement s, IVariableBinding v) { return Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Common.is(a.getLeftHandSide(), v) ? a.getRightHandSide() : null; }

  // ---- Collections.sort(list, comparator)
  @Override public boolean visit(MethodInvocation n) {
    if (!r.on("Java8ListSort") || !n.getName().getIdentifier().equals("sort") || n.arguments().size() != 2 || n.resolveMethodBinding() == null || !Code.is(n.resolveMethodBinding().getDeclaringClass(), "java.util.Collections")) return true; Expression list = Code.argument(n, 0); Report.Problem problem = r.add("Java8ListSort", n.getName(), "The list can sort itself with 'List.sort()'");
    // In a list's own sort() the call would never end.
    if (!(Code.bare(list) instanceof ThisExpression) || !(Code.body(n) instanceof MethodDeclaration m) || !m.getName().getIdentifier().equals("sort")) texts.put(problem, "Replace with 'List.sort()'", n, texts.before(list) + ".sort(" + r.text(Code.argument(n, 1)) + ")"); return true;
  }
}
