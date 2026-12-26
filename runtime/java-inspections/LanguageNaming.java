import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Names for a new variable: what its value says, then what its type says, then the same with a number. */
final class LanguageNaming {
  /** First words of a method's name that say nothing about what it gives. */
  private static final Set<String> STARTS = Set.of("get", "is", "to", "as", "create", "find"), BOXES = Set.of("Object", "String", "Integer", "Boolean", "Byte");
  private LanguageNaming() {}

  static String name(ASTNode place, Expression value, ITypeBinding type) { return name(place, value, type, null, null); }
  /** For a variable that takes the place of another one: its type counts too, and its name when the value has none. */
  static String name(ASTNode place, Expression value, ITypeBinding type, String old, ITypeBinding declared) {
    // The name of a method such as "loadAll" says less than the type of what it gives.
    List<String> all = new ArrayList<>(), late = new ArrayList<>(); value(Code.bare(value), all, late); String first = all.isEmpty() ? old : all.get(0); type(value, type, all); for (String name : late) add(all, name);
    if (declared != null && !declared.isEqualTo(type)) { type(declared, all); all.removeAll(List.of("j", "k")); } if (all.isEmpty()) all.add("value"); if (first == null) first = all.get(0);
    for (String name : all) if (isFree(place, name)) return name; for (int number = 1; ; number++) if (isFree(place, first + number)) return first + number;
  }
  private static boolean isFree(ASTNode place, String name) {
    if (!isName(name) || Code.isTaken(place, name) || isLater(place, name)) return false;
    for (ASTNode up = place; up != null; up = up.getParent()) { ITypeBinding own = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; for (; own != null; own = own.getSuperclass()) for (IVariableBinding f : own.getDeclaredFields()) if (f.getName().equals(name)) return false; }
    return true;
  }
  /** Whether the code behind a place, which may come to use the new name, declares it once more. */
  private static boolean isLater(ASTNode place, String name) {
    boolean[] found = { false }; ASTNode in = place instanceof Block ? place : place.getParent();
    in.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.isDeclaration() && n.getStartPosition() >= place.getStartPosition() && n.getIdentifier().equals(name) && n.getParent() instanceof VariableDeclaration; return false; } }); return found[0];
  }
  static boolean isName(String text) {
    if (text.isEmpty() || !Character.isJavaIdentifierStart(text.charAt(0)) || javax.lang.model.SourceVersion.isKeyword(text)) return false;
    return text.chars().allMatch(Character::isJavaIdentifierPart);
  }

  // ---- what the value says
  private static void value(Expression e, List<String> all) { value(e, all, new ArrayList<>()); }
  private static void value(Expression e, List<String> all, List<String> late) {
    if (e instanceof StringLiteral s) { if (isName(s.getLiteralValue())) words(all, camel(s.getLiteralValue())); } else if (e instanceof CharacterLiteral c) add(all, LanguageTexts.value(c));
    else if (e instanceof Name || e instanceof FieldAccess || e instanceof SuperFieldAccess) words(all, camel(own(e)));
    else if (e instanceof CastExpression c) value(Code.bare(c.getExpression()), all, late); else if (e instanceof ArrayAccess a) { List<String> many = new ArrayList<>(); value(Code.bare(a.getArray()), many); for (String one : many) if (one.endsWith("s") && !(Code.bare(a.getArray()) instanceof MethodInvocation)) words(all, one.endsWith("ies") ? one.substring(0, one.length() - 3) + "y" : one.substring(0, one.length() - 1)); }
    else if (e instanceof ClassInstanceCreation n) literal(n.arguments(), all); else if (e instanceof ExpressionMethodReference n) words(all, n.getName().getIdentifier()); else if (e instanceof TypeMethodReference n) words(all, n.getName().getIdentifier()); else if (e instanceof SuperMethodReference n) words(all, n.getName().getIdentifier()); else if (e instanceof CreationReference) words(all, "new");
    else if (e instanceof MethodInvocation m) {
      literal(m.arguments(), all); given(m, all); String own = m.getName().getIdentifier(), rest = rest(own); if (rest == null) { if (!own.equals("of") && !isStep(m)) add(own.equals(own.toLowerCase(Locale.ROOT)) ? all : late, own); return; } if (rest.isEmpty()) return;
      words(all, small(rest)); if (Code.variable(m.getExpression()) != null) add(all, own(Code.bare(m.getExpression())) + rest);
    }
  }
  private static String own(Expression e) { return e instanceof QualifiedName q ? q.getName().getIdentifier() : e instanceof SimpleName s ? s.getIdentifier() : e instanceof FieldAccess f ? f.getName().getIdentifier() : e instanceof SuperFieldAccess f ? f.getName().getIdentifier() : ""; }
  /** The one text that is given: the value is often named like it. */
  private static void literal(List<?> arguments, List<String> all) {
    List<StringLiteral> texts = new ArrayList<>(); for (Object one : arguments) if (Code.bare((Expression) one) instanceof StringLiteral s) texts.add(s); else if (one instanceof CharacterLiteral c && arguments.size() == 1) value(c, all); if (texts.size() != 1 || Code.bare((Expression) arguments.get(0)) != texts.get(0)) return;
    String[] parts = texts.get(0).getLiteralValue().split(" "); if (parts.length > 3) return; StringBuilder out = new StringBuilder(); for (String part : parts) { if (!part.chars().allMatch(Character::isJavaIdentifierPart) || part.isEmpty()) return; String own = camel(part); out.append(out.isEmpty() ? own : Character.toUpperCase(own.charAt(0)) + own.substring(1)); }
    if (!out.isEmpty() && Character.isJavaIdentifierStart(out.charAt(0))) words(all, out.toString());
  }
  /** A method that hands on what it gets, or keeps it: the value has the name of its argument. */
  private static void given(MethodInvocation m, List<String> all) {
    IMethodBinding own = m.resolveMethodBinding(); if (own == null || m.arguments().isEmpty() || !Modifier.isStatic(own.getModifiers())) return; Expression first = Code.bare((Expression) m.arguments().get(0)); ITypeBinding t = first.resolveTypeBinding(); String name = own.getName();
    if (Code.variable(first) != null && t != null && !t.isPrimitive() && (name.equals("of") || name.equals("ofNullable") || t.isEqualTo(own.getReturnType()))) value(first, all);
  }
  /** "NextLamp" for "getNextLamp", nothing for "get", null for a name without such a start. */
  private static String rest(String name) { for (String start : STARTS) if (name.startsWith(start) && (name.length() == start.length() || Character.isUpperCase(name.charAt(start.length())))) return name.substring(start.length()); return null; }
  /** One more step of the same thing, such as ".filter(x -> …)". */
  private static boolean isStep(MethodInvocation m) { IMethodBinding own = m.resolveMethodBinding(); return own != null && !Modifier.isStatic(own.getModifiers()) && !m.arguments().isEmpty() && LanguageOverloads.isFunction((Expression) m.arguments().get(0)) && own.getReturnType().getErasure().isEqualTo(own.getDeclaringClass().getErasure()); }

  // ---- words
  /** nextIndex, then index. */
  private static void words(List<String> all, String name) { add(all, named(name)); for (int at = 1; at < name.length(); at++) if (Character.isUpperCase(name.charAt(at)) && !Character.isUpperCase(name.charAt(at - 1))) add(all, named(small(name.substring(at)))); }
  /** A word of the language gets an article. */
  private static String named(String name) { return name.isEmpty() || !javax.lang.model.SourceVersion.isKeyword(name) ? name : ("aeiou".indexOf(name.charAt(0)) < 0 ? "a" : "an") + Character.toUpperCase(name.charAt(0)) + name.substring(1); }
  private static void add(List<String> all, String name) { if (isName(name) && !all.contains(name)) all.add(name); }
  /** MAX_VALUE as maxValue, Lamp as lamp. */
  private static String camel(String name) {
    if (name.length() < 2 || !name.equals(name.toUpperCase(Locale.ROOT))) return small(name);
    StringBuilder out = new StringBuilder(); for (String part : name.toLowerCase(Locale.ROOT).split("_")) if (!part.isEmpty()) out.append(out.isEmpty() ? part : Character.toUpperCase(part.charAt(0)) + part.substring(1)); return out.toString();
  }
  /** URLThing as urlThing. */
  static String small(String name) { int to = 0; while (to < name.length() && Character.isUpperCase(name.charAt(to))) to++; if (to > 1 && to < name.length()) to--; return name.substring(0, to).toLowerCase(Locale.ROOT) + name.substring(to); }
  private static String many(String name) { return name.endsWith("s") || name.endsWith("x") || name.endsWith("ch") || name.endsWith("sh") ? name + "es" : name.endsWith("y") && name.length() > 1 && "aeiou".indexOf(name.charAt(name.length() - 2)) < 0 ? name.substring(0, name.length() - 1) + "ies" : name + "s"; }

  // ---- what the type says
  private static void type(Expression value, ITypeBinding type, List<String> all) {
    Expression own = Code.bare(value); if (own instanceof ConditionalExpression c && Code.type(c.getThenExpression()) != null && Code.type(c.getThenExpression()).isEqualTo(Code.type(c.getElseExpression()))) type = Code.type(c.getThenExpression());
    type(type != null && type.isAnonymous() ? type.getInterfaces().length > 0 ? type.getInterfaces()[0] : type.getSuperclass() : type, all);
  }
  private static void type(ITypeBinding t, List<String> all) {
    if (t == null || t.isNullType()) { add(all, "o"); return; } if (t.isArray()) { add(all, many(small(simple(t)))); return; } String own = simple(t);
    String plain = t.isPrimitive() ? own : Code.isBox(t) || BOXES.contains(own) && t.getPackage() != null && t.getPackage().getName().equals("java.lang") ? own.equals("Integer") ? "int" : own.toLowerCase(Locale.ROOT) : "";
    if (!plain.isEmpty()) { switch (plain) { case "int" -> { add(all, "i"); if (t.isPrimitive()) { add(all, "j"); add(all, "k"); } } case "short" -> add(all, "i"); case "double", "float" -> add(all, "v"); default -> add(all, plain.substring(0, 1)); } if (t.isPrimitive()) return; }
    ITypeBinding[] of = t.getTypeArguments(); if (of.length == 1 && (Code.isA(t, "java.lang.Iterable") || Code.is(t, "java.util.Optional"))) { ITypeBinding one = LanguagePairs.upper(of[0]); String item = one == null ? "object" : small(simple(one)); add(all, Code.is(t, "java.util.Optional") ? item : many(item)); }
    StringBuilder whole = new StringBuilder(); for (ITypeBinding one : of) if (!one.isWildcardType() && !one.isCapture() && !one.isArray()) whole.append(simple(one)); words(all, Code.is(t, "java.util.Optional") ? small(own + whole) : small(whole + own));
  }
  private static String simple(ITypeBinding t) { return (t.isArray() ? t.getElementType() : t).getErasure().getName(); }
}
