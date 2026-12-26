import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** x.is(A) || x.is(B) || x.is(C): the same code again and again, with another value in one place. A stream of the values says it once. */
final class LevelFold {
  private static final String TITLE = "Fold expression into Stream chain";
  private final Report r;
  LevelFold(Report report) { r = report; }

  void check(InfixExpression n) {
    Operator sign = n.getOperator(); if (sign != Operator.CONDITIONAL_OR && sign != Operator.CONDITIONAL_AND && sign != Operator.PLUS || n.getParent() instanceof InfixExpression up && up.getOperator() == sign && up.getLeftOperand() == n || !r.on("FoldExpressionIntoStream") || r.level < 8) return;
    List<Expression> all = Common.operands(n); if (all.size() < 3) return; if (sign != Operator.PLUS) match(n, all, sign == Operator.CONDITIONAL_OR); else if (Code.isString(n)) join(n, all); else sum(n, all);
  }

  /** What changes from one part to the next: its place in the first part, and its values. */
  private record Holes(Expression at, List<Expression> values, ITypeBinding type) { }
  private Holes holes(List<Expression> all) {
    List<Expression> values = new ArrayList<>(); Expression at = null;
    for (Expression other : all.subList(1, all.size())) { List<Expression[]> apart = new ArrayList<>(); if (!compare(all.get(0), other, apart) || apart.size() != 1) return null; Expression[] pair = apart.get(0); if (at != null && at != pair[0]) return null; if (at == null) { at = pair[0]; values.add(at); } values.add(pair[1]); }
    ITypeBinding type = type(at); if (type == null || type.isRecovered() || type.isNullType() || type.isPrimitive() && !type.getName().matches("int|long|double")) return null; for (Expression value : values) if (!isValue(value) || type(value) == null || !type(value).isEqualTo(type)) return null; return new Holes(at, values, type);
  }
  /** The type of a value. A choice has that of its two values, whatever its place asks for. */
  private static ITypeBinding type(Expression e) { if (!(Code.bare(e) instanceof ConditionalExpression c)) return Code.type(e); ITypeBinding a = type(c.getThenExpression()), b = type(c.getElseExpression()); return Code.isNull(c.getThenExpression()) ? b : Code.isNull(c.getElseExpression()) || a != null && b != null && a.isEqualTo(b) ? a : null; }
  /** Collects the pairs in which two expressions of the same shape differ; false when they have no common shape. */
  private static boolean compare(Expression a, Expression b, List<Expression[]> apart) {
    a = Code.bare(a); b = Code.bare(b); if (a == null || b == null) return a == b; if (Code.same(a, b)) return true; if (isValue(a) && isValue(b) && !isPart(a, b)) return apart.add(new Expression[] { a, b });
    if (a instanceof MethodInvocation x && b instanceof MethodInvocation y) return Code.method(x) != null && Code.method(y) != null && Code.method(x).getMethodDeclaration().isEqualTo(Code.method(y).getMethodDeclaration()) && compare(x.getExpression(), y.getExpression(), apart) && compare(x.arguments(), y.arguments(), apart);
    if (a instanceof SuperMethodInvocation x && b instanceof SuperMethodInvocation y) return x.getName().getIdentifier().equals(y.getName().getIdentifier()) && x.resolveMethodBinding() != null && y.resolveMethodBinding() != null && x.resolveMethodBinding().isEqualTo(y.resolveMethodBinding()) && compare(x.arguments(), y.arguments(), apart);
    if (a instanceof ClassInstanceCreation x && b instanceof ClassInstanceCreation y) return x.getAnonymousClassDeclaration() == null && y.getAnonymousClassDeclaration() == null && x.getExpression() == null && y.getExpression() == null && x.getType().subtreeMatch(new ASTMatcher(), y.getType()) && compare(x.arguments(), y.arguments(), apart);
    if (a instanceof InfixExpression x && b instanceof InfixExpression y) return x.getOperator() == y.getOperator() && compare(Common.operands(x), Common.operands(y), apart);
    if (a instanceof PrefixExpression x && b instanceof PrefixExpression y) return x.getOperator() == y.getOperator() && compare(x.getOperand(), y.getOperand(), apart);
    if (a instanceof CastExpression x && b instanceof CastExpression y) return x.getType().subtreeMatch(new ASTMatcher(), y.getType()) && compare(x.getExpression(), y.getExpression(), apart);
    if (a instanceof ArrayAccess x && b instanceof ArrayAccess y) return Code.same(x.getArray(), y.getArray()) && compare(x.getIndex(), y.getIndex(), apart);
    if (a instanceof QualifiedName x && b instanceof QualifiedName y) return isPart(a, b) && compare(x.getQualifier(), y.getQualifier(), apart);
    return a instanceof FieldAccess x && b instanceof FieldAccess y && LevelHelp.isSame(Code.variable(x), Code.variable(y)) && compare(x.getExpression(), y.getExpression(), apart);
  }
  private static boolean compare(List<?> a, List<?> b, List<Expression[]> apart) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!compare((Expression) a.get(i), (Expression) b.get(i), apart)) return false; return true; }
  /** a.size and b.size: the same field of two objects. */
  private static boolean isPart(Expression a, Expression b) { return a instanceof QualifiedName x && b instanceof QualifiedName y && LevelHelp.isSame(Code.variable(x), Code.variable(y)) && Code.variable(x.getQualifier()) != null && Code.variable(y.getQualifier()) != null; }
  /** A literal, or a variable that never changes: the stream can ask for it before anything else runs. A choice between such values is one too. */
  private static boolean isValue(Expression e) { e = Code.bare(e); if (e instanceof StringLiteral || e instanceof NumberLiteral || e instanceof TextBlock) return true; if (e instanceof ConditionalExpression c) return (isValue(c.getExpression()) || Code.truth(c.getExpression()) != null) && (Code.isNull(c.getThenExpression()) || isValue(c.getThenExpression())) && (Code.isNull(c.getElseExpression()) || isValue(c.getElseExpression())); IVariableBinding v = Code.variable(e); return v != null && (v.isField() ? Modifier.isFinal(v.getModifiers()) : LevelHelp.isFixed(v)); }
  /** a.size, where a is a variable. */
  private static boolean isOf(Expression e) { return e instanceof QualifiedName q && Code.variable(q.getQualifier()) != null; }
  private static boolean isPlain(Expression e) { e = Code.bare(e); return isValue(e) && !isOf(e) || e instanceof ThisExpression || e instanceof NullLiteral || e instanceof BooleanLiteral || e instanceof CharacterLiteral || e instanceof PrefixExpression p && p.getOperand() instanceof NumberLiteral; }

  /** Whether the common code is worth a function: a == b || a == c is as short as it gets. */
  private static boolean isWorth(Expression part, Holes h) {
    Expression e = Code.bare(part), at = h.at; if (e == at || e instanceof PrefixExpression p && Code.bare(p.getOperand()) == at) return false;
    if (e instanceof InfixExpression i && !i.hasExtendedOperands()) { Expression left = Code.bare(i.getLeftOperand()), right = Code.bare(i.getRightOperand()); boolean number = !Code.isPrimitive(Code.type(i), "boolean"); if (left == at && isPlain(right) && !number || right == at && isPlain(left) || number && isPlain(left) && left != at) return false; }
    // Where both sides of a sign may change places and look alike, the values could belong to either.
    for (ASTNode in = at; in != e; in = in.getParent()) if (in.getParent() instanceof InfixExpression i && !i.hasExtendedOperands() && (i.getOperator() == Operator.EQUALS || i.getOperator() == Operator.NOT_EQUALS || i.getOperator() == Operator.PLUS || i.getOperator() == Operator.TIMES)) {
      Expression own = Code.bare((Expression) in), other = Code.bare(in == i.getLeftOperand() ? i.getRightOperand() : i.getLeftOperand()); if (own instanceof Name != other instanceof Name || !(own instanceof Name) && own.getNodeType() != other.getNodeType() || own == at) { if (own == at && (other instanceof MethodInvocation && h.values.stream().map(v -> v instanceof Name).distinct().count() > 1 || isOf(other) && h.values.stream().anyMatch(LevelFold::isOf))) return false; continue; }
      boolean[] near = { false }; other.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { if (s.resolveBinding() instanceof IVariableBinding v && !v.isField() && Code.type(at) != null && v.getType() != null && v.getType().isEqualTo(Code.type(at))) near[0] = true; return true; } }); if (near[0]) return false;
    } return true;
  }

  private void match(InfixExpression n, List<Expression> all, boolean any) {
    boolean not = !any; for (Expression e : all) not &= negated(e) != null; List<Expression> parts = new ArrayList<>(); for (Expression e : all) parts.add(not ? negated(e) : e);
    Holes h = holes(parts); if (h == null || !isWorth(parts.get(0), h)) return; for (Expression e : all) if (!LevelHelp.isClosed(e, List.of())) return;
    Expression searched = any || not ? searched(parts.get(0), h.at) : null; String kind = not ? "noneMatch" : any ? "anyMatch" : "allMatch", code; Expression whole = n;
    if (searched != null && !not && !h.type.isPrimitive()) code = list(h) + ".contains(" + r.text(Code.bare(searched)) + ")";
    else { if (Code.above(n) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT && n.getParent() instanceof ParenthesizedExpression && !kind.equals("allMatch")) { whole = p; kind = kind.equals("anyMatch") ? "noneMatch" : "anyMatch"; } code = stream(h) + "." + kind + "(" + function(n, parts.get(0), h) + ")"; }
    add(n, whole, "The same question about " + all.size() + " values is one step of a stream", TITLE, code, h.values);
  }
  private static Expression negated(Expression e) { return Code.bare(e) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? p.getOperand() : null; }
  /** x of x.equals(value) or Objects.equals(value, x), when nothing but the value changes. */
  private static Expression searched(Expression part, Expression at) {
    if (!(Code.bare(part) instanceof MethodInvocation m) || !m.getName().getIdentifier().equals("equals")) return null; Expression first = m.getExpression(), second = Code.argument(m, 0); if (Code.calls(m, "java.util.Objects", "equals") && m.arguments().size() == 2) { first = second; second = Code.argument(m, 1); } else if (m.arguments().size() != 1 || first == null) return null;
    Expression other = Code.bare(first) == at ? second : Code.bare(second) == at ? first : null; return other != null && isValue(other) ? other : null;
  }
  private String list(Holes h) { boolean sure = true; for (Expression value : h.values) sure &= LevelHelp.isSure(value); return (sure && r.level > 8 ? "~java.util.List.of(" : "~java.util.Arrays.asList(") + texts(h.values) + ")"; }

  private void sum(InfixExpression n, List<Expression> all) {
    Holes h = holes(all); if (h == null || !isWorth(all.get(0), h)) return; for (Expression e : all) if (!LevelHelp.isClosed(e, List.of())) return; String to = kind(Code.type(all.get(0))); if (to == null) return;
    add(n, n, "The sum of " + all.size() + " values that are computed the same way is one step of a stream", TITLE, stream(h) + mapped(n, all.get(0), h, to) + ".sum()", h.values);
  }
  /** a + "," + b + "," + c */
  private void join(InfixExpression n, List<Expression> all) {
    if (all.size() < 5) return; Expression between = Code.bare(all.get(1)); if (!(between instanceof CharacterLiteral) && !(Code.isString(between) && isValue(between))) return; List<Expression> parts = new ArrayList<>(); for (int i = 0; i < all.size(); i++) if (i % 2 == 0) parts.add(all.get(i)); else if (!Code.same(between, all.get(i))) return; if (parts.size() < 3) return;
    Holes h = holes(parts); if (h == null) return; boolean plain = Code.bare(parts.get(0)) == h.at, text = Code.isA(h.type, "java.lang.CharSequence"); for (Expression e : parts) if (!LevelHelp.isClosed(e, List.of())) return; ITypeBinding type = Code.type(parts.get(0)); String to = kind(type), sign = between instanceof CharacterLiteral c ? LevelHelp.quoted(c) : r.text(between), code;
    if (plain && text) code = "String.join(" + sign + ", " + texts(h.values) + ")"; else if (type.isPrimitive() && !type.getName().matches("int|long|double")) return;
    else code = stream(h) + (plain ? "" : type.isPrimitive() ? mapped(n, parts.get(0), h, to) : (h.type.isPrimitive() ? ".mapToObj(" : ".map(") + function(n, parts.get(0), h) + ")") + (Code.is(type, "java.lang.String") ? "" : type.isPrimitive() ? ".mapToObj(String::valueOf)" : ".map(String::valueOf)") + ".collect(~java.util.stream.Collectors.joining(" + sign + "))";
    if (all.size() % 2 == 0) code += " + " + r.text(all.get(1)); ASTNode in = n; while (in instanceof Expression) in = in.getParent();
    // An annotation and a case want a text the compiler knows.
    if (in instanceof SwitchCase || in instanceof MemberValuePair || in instanceof BodyDeclaration && !(in instanceof FieldDeclaration)) r.add("FoldExpressionIntoStream", n, MESSAGE); else add(n, n, MESSAGE, plain && text ? "Fold expression into 'String.join'" : TITLE, code, h.values);
  }
  private static final String MESSAGE = "These values stand with the same text between them: that is a call that joins them";

  private void add(InfixExpression n, Expression whole, String message, String title, String code, List<Expression> stays) { Report.Problem p = r.add("FoldExpressionIntoStream", n, message); LevelHelp.hoist(p, r, title, whole, stays.toArray(new ASTNode[0])); p.fix(title, whole, code); }
  private String texts(List<Expression> all) { List<String> words = new ArrayList<>(); for (Expression e : all) words.add(r.text(Code.outmost(e).getParent() instanceof MethodInvocation m && m.getExpression() == Code.outmost(e) || Code.outmost(e).getParent() instanceof InfixExpression i && !Code.isString(i) ? e : Code.outmost(e))); return String.join(", ", words); }
  private String stream(Holes h) { return "~java.util.stream." + (h.type.isPrimitive() ? switch (h.type.getName()) { case "int" -> "IntStream"; case "long" -> "LongStream"; default -> "DoubleStream"; } : "Stream") + ".of(" + texts(h.values) + ")"; }
  private static String kind(ITypeBinding t) { if (t == null) return null; return switch (t.isPrimitive() ? Code.boxed(t) : Code.isBox(t) ? t.getName() : "") { case "Integer", "Short", "Byte", "Character" -> "int"; case "Long" -> "long"; case "Double" -> "double"; default -> null; }; }
  private String mapped(InfixExpression n, Expression part, Holes h, String to) { return (h.type.isPrimitive() && h.type.getName().equals(to) ? ".map(" : ".mapTo" + Character.toUpperCase(to.charAt(0)) + to.substring(1) + "(") + function(n, part, h) + ")"; }
  private String function(InfixExpression n, Expression part, Holes h) {
    String name = LevelHelp.named(h.type), code; if (Code.isTaken(n, name)) for (String other : name.equals("i") ? new String[] { "j", "k", "v" } : name.equals("s") ? new String[] { "string", "v" } : new String[] { "v" }) if (!Code.isTaken(n, other)) { name = other; break; } name = Intentions.free(n, name);
    String reference = LevelHelp.reference(r, part, List.of(h.at), h.type); if (reference != null) return reference; Map<ASTNode, String> words = new HashMap<>(); words.put(h.at, name); code = LevelHelp.with(r, part, words); return name + " -> " + code;
  }
}
