import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Statements that do what a chain of calls does: names for its values, functions called with them, conditions around them. */
final class LayoutCall {
  final Report r; final LayoutHelp h; final ASTNode place; final List<ASTNode> kept = new ArrayList<>(); private final Set<String> taken = new HashSet<>(); private final Map<String, Value> given = new HashMap<>();
  LayoutCall(LayoutHelp help, ASTNode place) { h = help; r = h.r; this.place = place; }

  /** A value on its way through the chain: its code, whether that is only a name, and whether it surely is something. */
  record Value(String code, int rank, ITypeBinding type, boolean isNamed, boolean isSome) {}
  static Value named(String name, ITypeBinding type, boolean isSome) { return new Value(name, 16, type, true, isSome); }

  // The lines.
  /** A line that is one statement can do without braces around it. */
  private record Line(String code, boolean isOne) {}
  /** Lines behind a head; without one behind a condition that may get further parts. */
  static final class Body {
    String label; private final String head, sign; private final List<String> tests = new ArrayList<>(); private final List<Object> all = new ArrayList<>(); private Body(String head, String sign) { this.head = head; this.sign = sign; }
    boolean isEmpty() { return all.isEmpty(); } private Object last() { return all.isEmpty() ? null : all.get(all.size() - 1); }
  }
  final Body top = new Body("", null); Body at = top; private String leaving;
  void line(String code) { line(code, true); }
  void line(String code, boolean isOne) { at.all.add(new Line(code, isOne)); }
  /** Lines without a head of their own, to which more can be put in front. */
  Body group() { Body b = new Body("", null); at.all.add(b); return b; }
  static void first(Body group, List<String> code) { for (int i = 0; i < code.size(); i++) group.all.add(i, new Line(code.get(i), false)); }
  void declare(ITypeBinding type, String name, String value) { at.all.add(new Line(LayoutTypes.text(type, place) + " " + name + " = " + value + ";", false)); }
  Body open(String head) { Body b = new Body(head, null); at.all.add(b); return at = b; }
  /** From here on a condition that doesn't hold ends in this statement; null for conditions around the rest. */
  String guard(String statement) { String before = leaving; leaving = statement; return before; }
  /** The rest happens only when a condition holds. */
  void test(String condition, int rank, String opposite, int other) {
    if (leaving == null) { if (at.head != null || !at.all.isEmpty()) { Body b = new Body(null, " && "); at.all.add(b); at = b; } at.tests.add(rank < 5 ? "(" + condition + ")" : condition); return; }
    Body b = at.last() instanceof Body x ? x : null; if (b == null || !" || ".equals(b.sign) || !((Line) b.all.get(0)).code.equals(leaving)) { b = new Body(null, " || "); b.all.add(new Line(leaving, true)); at.all.add(b); } b.tests.add(other < 4 ? "(" + opposite + ")" : opposite);
  }
  void something(Value v) { test(v.code + " != null", 9, v.code + " == null", 9); }

  /** The lines, each with its indentation but the first. */
  String written(String indent) { StringBuilder out = new StringBuilder(); write(top, indent, out); return settled(out.toString()); }
  private void write(Body b, String indent, StringBuilder out) {
    String deeper = indent + h.step(); for (Object x : b.all) {
      if (x instanceof Body g && "".equals(g.head)) { write(g, indent, out); continue; } if (x instanceof Body e && "else".equals(e.head)) out.append(' '); else if (out.length() > 0) out.append(h.end).append(indent); if (x instanceof Line l) { out.append(Intentions.moved(l.code, h.indent(place), indent)); continue; }
      Body in = (Body) x; if (in.label != null) out.append(in.label).append(':').append(h.end).append(indent); out.append(in.head != null ? in.head : "if (" + (in.tests.size() == 1 ? bare(in.tests.get(0)) : String.join(in.sign, in.tests)) + ")"); if (in.head == null && in.all.size() == 1 && in.last() instanceof Line l && l.isOne && !l.code.contains("\n")) { out.append(' ').append(l.code); continue; }
      StringBuilder own = new StringBuilder(); write(in, deeper, own); out.append(own.length() == 0 ? " {" : " {" + h.end + deeper + own).append(h.end).append(indent).append('}');
    }
  }
  /** A condition that stands alone needs no parentheses of its own. */
  private static String bare(String condition) { if (!condition.startsWith("(") || !condition.endsWith(")")) return condition; int open = 0; for (int i = 0; i < condition.length() - 1; i++) { char c = condition.charAt(i); open += c == '(' ? 1 : c == ')' ? -1 : 0; if (open == 0) return condition; } return condition.substring(1, condition.length() - 1); }

  // Names.
  /** Whether nothing at the place, in the code that stays or behind it has a name. */
  private boolean isFree(String name) {
    if (!LayoutTypes.free(place, name, taken, 1).equals(name)) return false; boolean[] found = { false }; for (ASTNode s = place; s != null && !found[0]; s = s instanceof Statement own ? Code.after(own) : null) s.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (n.getIdentifier().equals(name) && n.resolveBinding() instanceof IVariableBinding v) found[0] |= n.isDeclaration() ? !gone.contains(v.getKey()) : v.isField() && !(n.getParent() instanceof QualifiedName q && q.getName() == n) && !(n.getParent() instanceof FieldAccess); return !found[0]; }
    }); return !found[0];
  }
  private final Set<String> gone = new HashSet<>();
  /** The parameters of a function whose code is written out go away with it. */
  void forget(Expression f, boolean isValue) { if (f != null && Code.bare(f) instanceof LambdaExpression l && isOpen(l, isValue)) forget(l); }
  void forget(LambdaExpression l) { for (Object v : l.parameters()) if (((VariableDeclaration) v).resolveBinding() != null) gone.add(((VariableDeclaration) v).resolveBinding().getKey()); }
  /** The first of the names that is free; any but the last may be null. */
  String fresh(String... names) { for (String name : names) if (name != null && isFree(name)) { taken.add(name); return name; } String last = names[names.length - 1]; for (int i = 1; ; i++) if (isFree(last + i)) { taken.add(last + i); return last + i; } }
  /** Names of a block that is over can be used again. */
  void free(List<String> names) { taken.removeAll(names); over.addAll(names); names.clear(); }
  private final Set<String> over = new HashSet<>();
  private final List<String[]> held = new ArrayList<>();
  /** A name that is chosen at the end, when all the others are known; a sign of its own stands for it until then. */
  String held(String... names) { held.add(names); order.add(order.size() - ends, held.size() - 1); if (isBehind) ends++; return String.valueOf((char) ('\uE000' + held.size() - 1)); }
  private final List<Integer> order = new ArrayList<>(); private int ends;
  /** Set while functions of the last call are stored in front of the steps before it. */
  boolean isBehind;
  /** Code with these names: the variable that is needed last gets the plain one. */
  private String settled(String code) { taken.addAll(over); for (int i = order.size() - 1; i >= 0; i--) code = code.replace(String.valueOf((char) ('\uE000' + order.get(i))), fresh(held.get(order.get(i)))); return code; }
  static String of(ITypeBinding type) { if (Code.isBox(type)) return type.getName().substring(0, 1).toLowerCase(); String name = LayoutTypes.named(type); return name.equals("s") ? "string" : name.equals("o") ? "object" : name; }
  static String parameter(Expression f, int at) { while (turned(f) != null) f = turned(f); return f != null && Code.bare(f) instanceof LambdaExpression l && l.parameters().size() > at ? ((VariableDeclaration) l.parameters().get(at)).getName().getIdentifier() : null; }
  /** Names for what a function gives: the ones of the code that makes it, before or behind the usual ones. */
  static List<String> names(Expression f, ITypeBinding type, List<String> usual) {
    Expression whole = f == null ? null : Code.bare(f), e = whole instanceof LambdaExpression l ? only(l) == null ? null : Code.bare(only(l)) : whole; List<String> names = new ArrayList<>(); if (e instanceof CastExpression cast) e = Code.bare(cast.getExpression());
    if (e == null) { if (whole != null && Code.type(whole) != null && Code.type(whole).getFunctionalInterfaceMethod().getName().equals("apply")) names.add("apply"); names.addAll(usual); return names; } String literal = literal(e, type), own = isCast(e) ? "obj" : made(e); if (literal != null) names.add(literal); if (own == null) { names.addAll(usual); return names; }
    boolean isField = e instanceof Name || e instanceof FieldAccess, isOne = own.equals(own.toLowerCase()) || !own.equals(name(e)), isPlain = e instanceof MethodReference m && !Modifier.isStatic(m.resolveMethodBinding().getModifiers()) && (m instanceof TypeMethodReference || m instanceof ExpressionMethodReference x && x.getExpression() instanceof Name n && n.resolveBinding() instanceof ITypeBinding);
    ITypeBinding made = e instanceof MethodReference m ? m.resolveMethodBinding().getReturnType() : Code.type(e); List<String> all = isField ? List.of(own) : List.of(own, past(own)); boolean isFirst = isField || isOne || isPlain || made != null && made.isPrimitive() && type != null && !type.isPrimitive(); if (isFirst) names.addAll(all); names.addAll(usual); if (!isFirst) names.addAll(all); return names;
  }
  private static String name(Expression e) { return e instanceof MethodInvocation m ? m.getName().getIdentifier() : e instanceof ExpressionMethodReference m ? m.getName().getIdentifier() : e instanceof SuperMethodInvocation m ? m.getName().getIdentifier() : e instanceof TypeMethodReference m ? m.getName().getIdentifier() : e instanceof FieldAccess a ? a.getName().getIdentifier() : e instanceof QualifiedName q ? q.getName().getIdentifier() : e instanceof SimpleName s ? s.getIdentifier() : null; }
  /** The name a result gets from the method that makes it: trim for x.trim(), own for getOwn(). */
  private static String made(Expression e) {
    String name = name(e); if (name == null || name.length() < 2 && !(e instanceof Name || e instanceof FieldAccess)) return null; if (e instanceof Name || e instanceof FieldAccess) return name.matches("[A-Z][A-Z0-9_]*") || name.indexOf('_') > 0 ? LayoutTypes.camel(name) : name;
    java.util.regex.Matcher part = java.util.regex.Pattern.compile("(?:get|is|to|find|create|as)([A-Z]\\w*)").matcher(name); if (part.matches()) name = Character.toLowerCase(part.group(1).charAt(0)) + part.group(1).substring(1); return name.matches("get|of|valueOf|cast|new|equals|clone") || Intentions.isWord(name) ? null : name;
  }
  /** The name in the only text that a call gets: size for of("size"). */
  static String literal(Expression e, ITypeBinding type) {
    List<Expression> all = new ArrayList<>(); if (e instanceof MethodInvocation m) { for (Object x : m.arguments()) all.add(Code.bare((Expression) x)); } else all.add(e); all.removeIf(x -> !(x instanceof StringLiteral) && !(x instanceof CharacterLiteral)); if (all.size() != 1) return null;
    String words = all.get(0) instanceof StringLiteral s ? s.getLiteralValue() : LanguageTexts.value((CharacterLiteral) all.get(0)); if (!words.matches("[A-Za-z]\\w*(?: \\w+)*")) return null; words = words.replace(' ', '_'); String own = words.indexOf('_') > 0 || words.equals(words.toUpperCase()) ? LayoutTypes.camel(words) : Character.toLowerCase(words.charAt(0)) + words.substring(1); if (type != null && type.isArray()) own = LayoutTypes.many(own); return Intentions.isWord(own) ? null : own;
  }
  /** Another name after the same method: trimmed. */
  private static String past(String name) { return name.endsWith("e") ? name + "d" : name.matches(".*[^aeiou]y") ? name.substring(0, name.length() - 1) + "ied" : name.matches("[^aeiou]*[aeiou][^aeiouwxy]") ? name + name.charAt(name.length() - 1) + "ed" : name + "ed"; }
  /** The value under a name: a line declares it where it has none. The name is the next function's, the one of the method that made it or a usual one. */
  Value name(Value v, String next, Expression made, String usual) { if (v.isNamed) return v; List<String> all = new ArrayList<>(); if (next != null) all.add(next); List<String> more = new ArrayList<>(); if (usual != null) more.add(usual); more.addAll(LayoutTypes.names(v.type)); all.addAll(names(made, v.type, more)); all.add(LayoutTypes.names(v.type).get(0)); String name = fresh(all.toArray(new String[0])); declare(v.type, name, v.code); return named(name, v.type, v.isSome); }
  /** Names whose variables nobody reads any more behind the next function: it may write to them. */
  final Set<String> spent = new HashSet<>();
  /** The value for a function that writes to its parameter or keeps it: that needs a variable of its own. */
  Value own(Value v, Expression f, int at) {
    if (!v.isNamed) return v; boolean[] odd = { false }; boolean isMoving = moving.contains(v.code); for (SimpleName n : uses(f, at)) { odd[0] |= Code.isWritten(n) && !spent.contains(v.code); for (ASTNode up = n; isMoving && up != Code.bare(f) && up != null; up = up.getParent()) odd[0] |= up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration || up instanceof TypeDeclarationStatement; }
    if (!odd[0]) return v; String name = fresh(parameter(f, at), of(v.type)); declare(v.type, name, v.code); return named(name, v.type, v.isSome);
  }
  /** Names of variables that get more than one value: no lambda can hold them. */
  final Set<String> moving = new HashSet<>();

  // Functions.
  /** The value of a lambda whose block only returns something. */
  static Expression only(LambdaExpression l) { return l.getBody() instanceof Expression e ? e : ((Block) l.getBody()).statements().size() == 1 && ((Block) l.getBody()).statements().get(0) instanceof ReturnStatement s ? s.getExpression() : null; }
  /** A lambda or a reference, which says how its result is made; null for every other function. */
  static Expression written(Expression f) { return f != null && (Code.bare(f) instanceof LambdaExpression || Code.bare(f) instanceof MethodReference) ? f : null; }
  /** Whether a function can be written out where it stands: a method, an expression, or a block that doesn't leave early. */
  static boolean isOpen(Expression whole, boolean isValue) {
    Expression f = Code.bare(whole); if (f instanceof MethodReference m) return m.resolveMethodBinding() != null || f instanceof CreationReference c && c.getType().isArrayType(); if (!(f instanceof LambdaExpression l)) return false; if (l.getBody() instanceof Expression) return true; if (isValue) return only(l) != null; boolean[] odd = { false };
    l.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { odd[0] = true; return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }); return !odd[0];
  }
  /** Whether a function gives its value at one place only. */
  static boolean isSingle(Expression f) { if (!(Code.bare(f) instanceof LambdaExpression l) || !(l.getBody() instanceof Block b)) return true; boolean[] odd = { false }; b.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { odd[0] |= n.getParent() != b; return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }); return !odd[0]; }
  static List<SimpleName> uses(Expression f, int at) { IVariableBinding v = Code.bare(f) instanceof LambdaExpression l && l.parameters().size() > at ? ((VariableDeclaration) l.parameters().get(at)).resolveBinding() : null; return v == null ? List.of() : Code.uses(((LambdaExpression) Code.bare(f)).getBody(), v); }
  void give(LambdaExpression l, Value... values) { for (int i = 0; i < values.length && i < l.parameters().size(); i++) { IVariableBinding v = ((VariableDeclaration) l.parameters().get(i)).resolveBinding(); if (v != null) given.put(v.getKey(), values[i]); } }
  /** The text of code in which the values of the chain stand for the parameters of its functions. */
  String text(ASTNode code) { return text(List.of(code), null); }
  /** The same for code in a row; "leaving" stands where a function would return. */
  String text(List<?> code, String leaving) {
    List<ASTNode> all = new ArrayList<>(); for (Object part : code) ((ASTNode) part).accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && given.containsKey(v.getKey())) all.add(n); return true; } @Override public boolean visit(ReturnStatement n) { if (leaving != null && inside(n, code)) all.add(n); return true; }
    });
    all.sort(Comparator.comparingInt(ASTNode::getStartPosition)); StringBuilder out = new StringBuilder(); int from = ((ASTNode) code.get(0)).getStartPosition(), to = Code.end((ASTNode) code.get(code.size() - 1));
    for (ASTNode part : all) {
      if (!(part instanceof SimpleName n)) { out.append(r.text, from, part.getStartPosition()).append(leaving); from = Code.end(part); continue; } Value v = given.get(n.resolveBinding().getKey()); boolean isPart = n != code.get(0) && n.getParent() instanceof Expression up && !(up instanceof ParenthesizedExpression) && !(up instanceof MethodInvocation m && m.getExpression() != n); out.append(r.text, from, n.getStartPosition()).append(v.rank < 16 && isPart ? "(" + v.code + ")" : v.code); from = Code.end(n); } return out.append(r.text, from, to).toString();
  }
  private static boolean inside(ASTNode n, List<?> code) { for (ASTNode up = n; ; up = up.getParent()) if (code.contains(up)) return true; else if (up instanceof LambdaExpression || up instanceof BodyDeclaration) return false; }
  /** Functions that stand in a variable. */
  private final Map<Expression, String> stored = new HashMap<>(); boolean isOdd;
  /** The declaration for a function that has to be made first, or for the object of a method that may be another one later; null where none is needed. */
  String store(Expression whole, String usual) {
    Expression f = Code.bare(whole); if (f instanceof LambdaExpression || f instanceof MethodReference && !(f instanceof ExpressionMethodReference) || isIdentity(f)) return null; Expression of = f instanceof ExpressionMethodReference m ? Code.bare(m.getExpression()) : f; if (stored.containsKey(of) || isSteady(of)) return null;
    ITypeBinding type = Code.type(of); if (!LayoutTypes.isNamed(type, true) || LayoutTypes.isHidden(type, place)) { isOdd = true; return null; } Expression bare = of instanceof CastExpression c && Code.type(c.getExpression()) != null && Code.type(c.getExpression()).isAssignmentCompatible(type) ? Code.bare(c.getExpression()) : of; String name = of == f ? usual : LayoutTypes.named(type), own = held(name.equals("e") ? LayoutTypes.names(type).get(1) : name); kept.add(bare); stored.put(of, own); return LayoutTypes.text(type, place) + " " + own + " = " + text(bare == of && f instanceof ExpressionMethodReference m ? m.getExpression() : bare) + ";";
  }
  /** Whether an expression is the same object all the time and costs nothing. */
  static boolean isSteady(Expression whole) {
    Expression e = Code.bare(whole); IBinding b = e instanceof Name n ? n.resolveBinding() : e instanceof FieldAccess a ? a.resolveFieldBinding() : null; if (!(b instanceof IVariableBinding v)) return b instanceof ITypeBinding || e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof StringLiteral || e instanceof CharacterLiteral; if (!v.isField()) return true;
    return Modifier.isFinal(v.getModifiers()) && (Modifier.isStatic(v.getModifiers()) || e instanceof SimpleName || e instanceof FieldAccess a && a.getExpression() instanceof ThisExpression);
  }
  static boolean isIdentity(Expression f) { return f instanceof MethodInvocation m && Code.calls(m, "java.util.function.Function", "identity"); }
  /** The function whose answer Predicate.not() turns; null for every other one. */
  static Expression turned(Expression whole) { return whole != null && Code.bare(whole) instanceof MethodInvocation m && Code.calls(m, "java.util.function.Predicate", "not") && m.arguments().size() == 1 && (Code.bare((Expression) m.arguments().get(0)) instanceof LambdaExpression || LayoutStreams.isKnown((Expression) m.arguments().get(0))) ? (Expression) m.arguments().get(0) : null; }
  private static boolean isSome(Expression e, Map<String, Value> given) { List<SimpleName> known = new ArrayList<>(); e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && given.containsKey(v.getKey()) && given.get(v.getKey()).isSome) known.add(n); return true; } }); return LayoutPure.isSomething(e, known); }
  Value value(Expression e, ITypeBinding type) { Expression own = Code.bare(e); kept.add(own); if (own instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && !v.isField() && !v.isEffectivelyFinal() && !Modifier.isFinal(v.getModifiers()) && !given.containsKey(v.getKey())) moving.add(s.getIdentifier()); SimpleName n = own instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && given.containsKey(v.getKey()) ? s : null; if (n != null) return given.get(n.resolveBinding().getKey()); String field = own instanceof FieldAccess a && a.getExpression() instanceof ThisExpression x && x.getQualifier() == null && !Code.isTaken(place, a.getName().getIdentifier()) ? a.getName().getIdentifier() : null; return new Value(field != null ? field : text(own), Intentions.rank(own), type, field != null || own instanceof Name, type != null && type.isPrimitive() || isSome(own, given)); }
  /** Whether a reference changes the type of a value by a class that is only known when the program runs. */
  private static boolean isCast(Expression e) { return e instanceof ExpressionMethodReference m && m.getName().getIdentifier().equals("cast") && !(Code.bare(m.getExpression()) instanceof TypeLiteral) && m.resolveMethodBinding() != null && Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.lang.Class"); }
  /** What a function gives for values, as an expression. */
  Value call(Expression whole, ITypeBinding type, Value... values) {
    Expression f = Code.bare(whole); if (isIdentity(f)) return values[0]; if (f instanceof LambdaExpression l && only(l) != null) { give(l, values); return value(only(l), type); }
    List<String> all = new ArrayList<>(); for (Value v : values) all.add(v.code); if (!isOpen(f, true)) { ITypeBinding own = Code.type(f); String end = "." + own.getFunctionalInterfaceMethod().getName() + "(" + String.join(", ", all) + ")"; kept.add(f); return new Value((f instanceof LambdaExpression || f instanceof MethodReference ? "((" + LayoutTypes.made(own, place) + ") " + text(f) + ")" : object(f)) + end, 16, type, false, type != null && type.isPrimitive()); }
    MethodReference m = (MethodReference) f; IMethodBinding b = m.resolveMethodBinding(); kept.add(f); if (m instanceof CreationReference c) { if (c.getType() instanceof ArrayType a) return new Value("new " + r.text(a.getElementType()) + "[" + all.get(0) + "]" + "[]".repeat(a.getDimensions() - 1), 16, type, false, true); ITypeBinding own = c.getType().resolveBinding(); ITypeBinding made = b.getDeclaringClass(); boolean isOpen = own != null && !own.isParameterizedType() && own.getTypeDeclaration().getTypeParameters().length > 0; return new Value("new " + (isOpen && made.isParameterizedType() && LayoutTypes.isNamed(made) ? LayoutTypes.made(made, place) : r.text(c.getType()) + (isOpen ? "<>" : "")) + "(" + String.join(", ", all) + ")", 16, type, false, true); }
    boolean isSome = type != null && type.isPrimitive() || LayoutPure.isAnswer(b, m) || isCast(m) && values[0].isSome; String end = b.getName() + "("; if (m instanceof SuperMethodReference s) return new Value((s.getQualifier() == null ? "" : r.text(s.getQualifier()) + ".") + "super." + end + String.join(", ", all) + ")", 16, type, false, isSome);
    Expression from = m instanceof ExpressionMethodReference x ? Code.bare(x.getExpression()) : null; boolean isType = from == null || from instanceof Name n && n.resolveBinding() instanceof ITypeBinding;
    if (from instanceof TypeLiteral t && b.getName().equals("cast") && values[0].type != null && type != null && LayoutTypes.isBelow(values[0].type, type)) return values[0]; if (from instanceof TypeLiteral t && b.getName().equals("cast")) return new Value("(" + r.text(t.getType()) + ") " + (values[0].rank < 14 ? "(" + values[0].code + ")" : values[0].code), 14, type, false, values[0].isSome); if (from instanceof TypeLiteral t && b.getName().equals("isInstance")) return new Value(values[0].code + " instanceof " + r.text(t.getType()), 10, type, false, true);
    if (Code.is(b.getDeclaringClass(), "java.util.Objects") && b.getName().matches("nonNull|isNull")) return new Value((values[0].rank < 10 ? "(" + values[0].code + ")" : values[0].code) + (b.getName().equals("isNull") ? " == null" : " != null"), 9, type, false, true); if (b.getName().equals("sum") && all.size() == 2 && Code.isBox(b.getDeclaringClass())) return new Value(all.get(0) + " + " + all.get(1), 12, type, false, true); String before; if (isType && !Modifier.isStatic(b.getModifiers())) { before = (values[0].rank < 16 ? "(" + values[0].code + ")" : values[0].code) + "."; all.remove(0); }
    else if (isType) { ITypeBinding in = LayoutLambdas.around(m); before = in != null && b.getDeclaringClass() != null && LayoutTypes.isBelow(in, b.getDeclaringClass()) ? "" : r.text(from != null ? from : ((TypeMethodReference) m).getType()) + "."; } else before = from instanceof ThisExpression t && t.getQualifier() == null ? "" : object(from) + "."; return new Value(before + end + String.join(", ", all) + ")", 16, type, false, isSome);
  }
  /** What stands in front of the dot of a call: the variable for it, where it has one. */
  private String object(Expression e) { return stored.containsKey(e) ? stored.get(e) : Intentions.rank(e) < 16 ? "(" + text(e) + ")" : text(e); }
  /** The opposite of what a method answers. */
  static String turned(Value v) { return v.rank == 9 && v.code.endsWith(" == null") ? v.code.substring(0, v.code.length() - 8) + " != null" : v.rank == 9 && v.code.endsWith(" != null") ? v.code.substring(0, v.code.length() - 8) + " == null" : v.rank < 14 ? "!(" + v.code + ")" : "!" + v.code; }
  /** Only goes on where a function says yes. */
  void test(Expression f, Value v) {
    if (turned(f) != null) { boolean isTurned = false; while (turned(f) != null) { f = turned(f); isTurned = !isTurned; } if (isTurned) { Value own = call(f, null, v); Expression answer = Code.bare(f) instanceof LambdaExpression l ? only(l) : null; String no = answer != null ? LayoutCode.not(this::text, answer, 5) : turned(own); test(bare(no), no.startsWith("(") ? 0 : 5, own.code, own.rank); return; } }
    Value yes = call(f, null, v); if (Code.bare(f) instanceof LambdaExpression l && only(l) != null) { if (yes.code.equals(v.code + " != null") && at.tests.contains(yes.code)) return; String no = LayoutCode.not(this::text, only(l), 4); test(yes.code, yes.rank, bare(no), no.startsWith("(") ? 0 : 4); return; }
    if (yes.code.equals(v.code + " != null") && at.tests.contains(yes.code)) return; String no = turned(yes); test(yes.code, yes.rank, no, no.startsWith("!") ? 14 : yes.rank);
  }
  /** The statements of a function that gives nothing. */
  void run(Expression whole, Value... values) {
    for (int i = 0; i < values.length; i++) values[i] = own(values[i], whole, i);
    if (!(Code.bare(whole) instanceof LambdaExpression l) || l.getBody() instanceof Expression) { line(call(whole, null, values).code + ";"); return; } give(l, values); Block b = (Block) l.getBody(); if (b.statements().isEmpty()) return;
    int from = b.getStartPosition() + 1, to = Code.end(b) - 1, start = from; while (Character.isWhitespace(r.text.charAt(from))) from++; while (Character.isWhitespace(r.text.charAt(to - 1))) to--; kept.add(b); String code = text(b); at.all.add(new Line(Intentions.moved(code.substring(1 + from - start, code.length() - (Code.end(b) - to)), h.indent(from), h.indent(place)), b.statements().size() == 1 && b.statements().get(0) instanceof ExpressionStatement));
  }
}
