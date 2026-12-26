import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Calls that make an object for nothing, or that compare and search in a slow way. */
final class FlowValues {
  private static final Set<String> PARSED = Set.of("Integer", "Long", "Short", "Byte", "Float", "Double", "Boolean");
  private final Report r; private final FlowCode c; private final FlowSizes sizes;
  FlowValues(FlowCode code, FlowPurity purity) { c = code; r = code.r; sizes = new FlowSizes(code.r, purity); }

  void call(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null || m.getDeclaringClass() == null) return; List<?> given = n.arguments(); String name = m.getName();
    if (name.equals("valueOf") && given.size() == 1) box(n, m, (Expression) given.get(0));
    if (given.isEmpty() && n.getExpression() != null && Code.bare(n.getExpression()) instanceof ClassInstanceCreation made && made.arguments().size() == 1 && made.getAnonymousClassDeclaration() == null) passing(n, made, name);
    if (name.equals("containsAll") && given.size() == 1) search(n, m); if (name.equals("removeAll") && given.size() == 1) remove(n, m, n.getExpression() == null ? "this" : r.text(n.getExpression()), n.getName(), (Expression) given.get(0));
    if (Code.is(m.getDeclaringClass(), "java.lang.String") && !given.isEmpty() && n.getExpression() != null && (name.equals("split") || name.equals("matches") || name.equals("replaceAll") || name.equals("replaceFirst"))) pattern(n, name);
    if (name.equals("equals")) equal(n, m);
  }
  void call(SuperMethodInvocation n) { IMethodBinding m = n.resolveMethodBinding(); if (m == null || n.arguments().size() != 1) return; if (m.getName().equals("removeAll")) remove(n, m, "super", n.getName(), (Expression) n.arguments().get(0)); if (m.getName().equals("equals") && r.on("ObjectEqualsCanBeEquality") && Code.is(m.getParameterTypes()[0], "java.lang.Object") && Code.type((Expression) n.arguments().get(0)) instanceof ITypeBinding t && !t.isPrimitive()) r.add("ObjectEqualsCanBeEquality", n.getName(), "This 'equals()' only asks whether both are the same object").offered(); }
  void create(ClassInstanceCreation n) { IMethodBinding m = n.resolveConstructorBinding(); if (m != null && n.arguments().size() == 1 && n.getAnonymousClassDeclaration() == null) box(n, m, (Expression) n.arguments().get(0)); }

  /** Integer.valueOf(a) and new Integer(a), where "a" is an Integer already */
  private void box(Expression n, IMethodBinding m, Expression given) {
    ITypeBinding in = m.getDeclaringClass(), t = Code.type(given); if (!Code.isBox(in) || m.getParameterTypes().length != 1 || !m.getParameterTypes()[0].isPrimitive() || t == null || t.isTypeVariable() || t.isCapture() || !Code.is(t, Code.name(in)) || !r.on("BoxingBoxedValue")) return;
    Report.Problem p = r.add("BoxingBoxedValue", given, "This value is a boxed one already"); Expression own = Code.bare(given); if (!(Code.above(n) instanceof ExpressionStatement) || own instanceof MethodInvocation || own instanceof Assignment || own instanceof ClassInstanceCreation) c.swap(p, "Remove unnecessary boxing", n, FlowCode.wrapped(n, FlowCode.rank(given), r.text(given)), given);
  }
  /** new Integer(text).intValue() and new Integer(number).toString() */
  private void passing(MethodInvocation n, ClassInstanceCreation made, String name) {
    ITypeBinding box = Code.type(made); Expression given = (Expression) made.arguments().get(0); if (!Code.isBox(box) || Code.type(given) == null) return; String own = box.getName(), text = Code.isString(given) ? "String" : "", asked = Character.toLowerCase(own.charAt(0)) + own.substring(1);
    if (!text.isEmpty() && n.getExpression() == made && PARSED.contains(own) && name.equals((own.equals("Integer") ? "int" : asked) + "Value") && r.on("UnnecessaryTemporaryOnConversionFromString")) turn("UnnecessaryTemporaryOnConversionFromString", n, n.getName(), own + ".parse" + (own.equals("Integer") ? "Int" : own), given, "The object is made only to get its number", true);
    if (text.isEmpty() && name.equals("toString") && r.on("UnnecessaryTemporaryOnConversionToString")) turn("UnnecessaryTemporaryOnConversionToString", n, made.getType(), own + ".toString", given, "The object is made only to get its text", !own.equals("Float") || !Code.isPrimitive(Code.type(given), "double"));
  }
  private void turn(String id, Expression n, ASTNode place, String call, Expression given, String message, boolean fits) { Report.Problem p = r.add(id, place, message); String text = call + "(" + r.text(given) + ")"; if (fits) c.swap(p, "Replace with '" + text + "'", n, text, given); }

  /** list.containsAll(b): each element of "b" is looked for from the start of the list. */
  private void search(MethodInvocation n, IMethodBinding m) {
    Expression list = n.getExpression(); if (!Code.isA(m.getDeclaringClass(), "java.util.List") || !r.on("SlowListContainsAll") || list != null && sizes.most(list, n) <= 5) return;
    Report.Problem p = r.add("SlowListContainsAll", n.getStartPosition(), Code.end(n.getName()), "'containsAll()' of a list looks through the whole list for each element: a 'HashSet' finds them at once"); String name = "Wrap '" + (list == null ? "this" : r.text(list)) + "' in 'HashSet' constructor", set = "new ~java.util.HashSet<>(";
    if (list == null) p.fix(name, n.getStartPosition(), n.getStartPosition(), set + "this)."); else p.fix(name, list, set + r.text(Code.bare(list)) + ")");
  }
  /** set.removeAll(list): when the list is the longer one, it is looked through for each element of the set. */
  private void remove(Expression n, IMethodBinding m, String set, SimpleName place, Expression given) {
    if (!Code.is(m.getDeclaringClass(), "java.util.Set", "java.util.AbstractSet", "java.util.concurrent.ConcurrentSkipListSet") || !isList(given) || !r.on("SlowAbstractSetRemoveAll") || sizes.most(given, n) <= 2) return;
    Expression on = n instanceof MethodInvocation own ? own.getExpression() : null; if (on != null && sizes.most(on, n) <= 1) return; Report.Problem p = r.add("SlowAbstractSetRemoveAll", place, "'removeAll()' of a set is slow when the list is longer than the set: it looks through the list for each element of the set"); if (Code.isUsed(n)) return;
    if (on == null) { ASTNode in = n; while (in != null && !(in instanceof AbstractTypeDeclaration || in instanceof AnonymousClassDeclaration)) in = in.getParent(); ITypeBinding t = in instanceof AbstractTypeDeclaration d ? d.resolveBinding() : in instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (t == null || !Code.isA(t, "java.util.Set")) return; }
    String text = (FlowCode.rank(given) > 0 ? "(" + r.text(given) + ")" : r.text(given)) + ".forEach(" + set + "::remove)"; c.swap(p, "Replace with '" + text + "'", n, text, on, given);
  }

  /** In "a ? b : c" the parser only knows what the place asks for. */
  private static boolean isList(Expression e) { return Code.bare(e) instanceof ConditionalExpression c ? isList(c.getThenExpression()) && isList(c.getElseExpression()) : Code.isA(Code.type(e), "java.util.List"); }

  // ---- text.matches("a+") ----

  private void pattern(MethodInvocation n, String name) {
    Expression regex = (Expression) n.arguments().get(0); String value = Code.string(regex); if (value == null || name.equals("split") && isPlain(value) || !r.on("DynamicRegexReplaceableByCompiledPattern")) return;
    Report.Problem p = r.add("DynamicRegexReplaceableByCompiledPattern", n.getName(), "The pattern is the same each time, but this call compiles it anew: a constant keeps it"); ASTNode in = n; while (in != null && !isHome(in)) in = in.getParent(); if (!(in instanceof AbstractTypeDeclaration home) || home instanceof EnumDeclaration && isEarly(n, home)) return; boolean[] local = { false }; String[] text = { r.text(regex) };
    // The constant is made before others that stand behind it in the class: they are asked for by their full name.
    regex.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { IVariableBinding v = Code.variable(s); if (v != null && !v.isField()) local[0] = true; else if (v != null && s.getParent().getNodeType() != ASTNode.QUALIFIED_NAME && home.resolveBinding() != null && v.getDeclaringClass() != null && v.getDeclaringClass().isEqualTo(home.resolveBinding()) && !isAhead(home, v)) text[0] = text[0].replaceAll("\\b" + s.getIdentifier() + "\\b", home.getName() + "." + s.getIdentifier()); return true; } }); if (local[0]) return;
    String own = constant(home, n, Code.bare(regex) instanceof StringLiteral ? value : ""), from = r.text(n.getExpression()), step = r.line(home.getStartPosition()) + c.step(home.getStartPosition()), type = "~java.util.regex.Pattern"; boolean open = Common.isInterface(home); int at = start(home); ASTNode next = null; for (Object one : home.bodyDeclarations()) if (next == null && ((ASTNode) one).getStartPosition() >= at) next = (ASTNode) one;
    StringBuilder rest = new StringBuilder(); for (Object one : n.arguments().subList(1, n.arguments().size())) rest.append(rest.isEmpty() ? "" : ", ").append(r.text((ASTNode) one)); String call = name.equals("split") ? own + ".split(" + from + (rest.isEmpty() ? "" : ", " + rest) + ")" : own + ".matcher(" + from + ")." + name + "(" + rest + ")";
    String made = (open ? "" : "private static final ") + type + " " + own + " = " + type + ".compile(" + text[0] + ");"; p.fix("Replace with call to method of compiled 'Pattern' constant", at, at, step + made + (next == null || next instanceof FieldDeclaration ? "" : r.line(home.getStartPosition()).substring(0, 1))).fix("Replace with call to method of compiled 'Pattern' constant", n, call);
  }
  /** "split" does without a pattern for a single character that means nothing special. */
  private static boolean isPlain(String s) { return s.length() == 1 && ".$|()[{^?*+\\".indexOf(s.charAt(0)) < 0 && !Character.isSurrogate(s.charAt(0)) || s.length() == 2 && s.charAt(0) == '\\' && !(s.charAt(1) < 128 && Character.isLetterOrDigit(s.charAt(1))) && !Character.isSurrogate(s.charAt(1)); }
  /** Whether a class can have a constant of its own. */
  private static boolean isHome(ASTNode n) { return n instanceof AbstractTypeDeclaration t && !(t.getParent() instanceof TypeDeclarationStatement) && (t.getParent() instanceof CompilationUnit || !(t instanceof TypeDeclaration d) || d.isInterface() || Modifier.isStatic(d.getModifiers()) || t.getParent() instanceof TypeDeclaration up && up.isInterface()); }
  /** Behind the constants that the class begins with. */
  private int start(AbstractTypeDeclaration home) {
    int at = -1; for (Object one : home.bodyDeclarations()) if (one instanceof FieldDeclaration f && (Common.isInterface(home) || Modifier.isStatic(f.getModifiers()) && Modifier.isFinal(f.getModifiers()))) at = c.tail(f); else break; if (at >= 0) return at;
    if (home instanceof EnumDeclaration e) { int from = e.enumConstants().isEmpty() ? c.word(Code.end(e.getName()), "{") + 1 : Code.end((ASTNode) e.enumConstants().get(e.enumConstants().size() - 1)); return c.word(from, ";") + 1; }
    int from = Code.end(home.getName()); if (home instanceof RecordDeclaration d) for (Object one : d.recordComponents()) from = Code.end((ASTNode) one); for (Object one : home instanceof TypeDeclaration d ? d.superInterfaceTypes() : home instanceof RecordDeclaration d ? d.superInterfaceTypes() : List.of()) from = Math.max(from, Code.end((ASTNode) one)); return c.word(from, "{") + 1;
  }
  /** What makes the constants of an enum runs before the enum has its other static fields. */
  private static boolean isEarly(ASTNode n, ASTNode home) { while (n.getParent() != home) n = n.getParent(); return n instanceof EnumConstantDeclaration || n instanceof MethodDeclaration m && m.isConstructor() || (n instanceof Initializer || n instanceof FieldDeclaration) && !Modifier.isStatic(((BodyDeclaration) n).getModifiers()); }
  private boolean isAhead(AbstractTypeDeclaration home, IVariableBinding v) { ASTNode d = r.unit.findDeclaringNode(v); return d != null && d.getStartPosition() < start(home); }
  private static String constant(AbstractTypeDeclaration home, ASTNode place, String value) {
    List<String> names = new ArrayList<>(); if (!value.isEmpty() && value.chars().allMatch(Character::isJavaIdentifierPart) && Character.isJavaIdentifierStart(value.charAt(0))) names.add(value.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toUpperCase(java.util.Locale.ROOT)); names.addAll(List.of("PATTERN", "REGEX", "REGEXP")); for (int i = 1; i < 99; i++) names.add(names.get(0) + i);
    for (ITypeBinding t = home.resolveBinding(); t != null; t = t.getDeclaringClass()) names.removeAll(fields(t, new HashSet<>())); Code.around(place, BodyDeclaration.class).accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.isDeclaration() && Code.variable(n) != null) names.remove(n.getIdentifier()); return false; } }); return names.get(0);
  }
  /** The names of the fields that a class has or inherits. */
  private static Set<String> fields(ITypeBinding t, Set<String> all) { if (t == null) return all; for (IVariableBinding v : t.getDeclaredFields()) all.add(v.getName()); fields(t.getSuperclass(), all); for (ITypeBinding up : t.getInterfaces()) fields(up, all); return all; }

  // ---- a.equals(b) ----

  private void equal(MethodInvocation n, IMethodBinding m) {
    if (!r.on("ObjectEqualsCanBeEquality")) return; boolean both = Code.is(m.getDeclaringClass(), "java.util.Objects") && n.arguments().size() == 2; if (!both && (n.getExpression() == null || n.arguments().size() != 1 || Modifier.isStatic(m.getModifiers()) || !Code.is(m.getParameterTypes()[0], "java.lang.Object"))) return;
    Expression a = both ? (Expression) n.arguments().get(0) : n.getExpression(), b = (Expression) n.arguments().get(both ? 1 : 0); ITypeBinding s = Code.type(a), t = Code.type(b); if (s == null || t == null || isEnum(s) || !fits(s, t)) return; ASTNode up = Code.above(n); boolean not = Common.isNot(up);
    Report.Problem p = r.add("ObjectEqualsCanBeEquality", n.getName(), "This 'equals()' only asks whether both are the same object: '" + (not ? "!=" : "==") + "' says so"); if (!isSame(s)) p.offered(); if (!Code.isUsed(n)) return;
    Expression old = not ? (Expression) up : n; c.swap(p, not ? "Replace '!equals()' with '!='" : "Replace 'equals()' with '=='", old, FlowCode.wrapped(old, FlowCode.EQUAL, side(a) + (not ? " != " : " == ") + side(b)), a, b);
  }
  private String side(Expression e) { return FlowCode.rank(e) >= FlowCode.EQUAL ? "(" + r.text(e) + ")" : r.text(e); }
  private static boolean isEnum(ITypeBinding t) { return t.isEnum() || t.getSuperclass() != null && t.getSuperclass().isEnum(); }
  private static boolean fits(ITypeBinding a, ITypeBinding b) { if (a.isPrimitive() || b.isPrimitive()) { boolean x = Code.is(a, "java.lang.Boolean") || Code.isPrimitive(a, "boolean"), y = Code.is(b, "java.lang.Boolean") || Code.isPrimitive(b, "boolean"); return (a.isPrimitive() || Code.isBox(a)) && (b.isPrimitive() || Code.isBox(b)) && x == y; } return a.isCastCompatible(b) || b.isCastCompatible(a); }
  /** Whether objects of a type are equal only to themselves: no class below it can say something else. */
  private static boolean isSame(ITypeBinding t) {
    if (Code.is(t, "java.lang.Class")) return true; ITypeBinding own = t.getErasure(); if (!own.isClass() || own.isRecord() || own.isAnonymous() || !Modifier.isFinal(own.getModifiers()) && !isClosed(own)) return false;
    for (ITypeBinding in = own; in != null && !Code.is(in, "java.lang.Object"); in = in.getSuperclass()) for (IMethodBinding m : in.getDeclaredMethods()) if (m.getName().equals("equals") && m.getParameterTypes().length == 1 && Code.is(m.getParameterTypes()[0], "java.lang.Object")) return false; return true;
  }
  private static boolean isClosed(ITypeBinding t) { boolean any = false; for (IMethodBinding m : t.getDeclaredMethods()) if (m.isConstructor()) { any = true; if (!Modifier.isPrivate(m.getModifiers())) return false; } return any; }

  // ---- new Tag[0] ----

  void array(ArrayCreation n) {
    ITypeBinding t = Code.type(n); if (t == null || t.getDimensions() != 1 || !r.on("UnnecessaryEmptyArrayUsage") || !(n.getInitializer() != null ? n.getInitializer().expressions().isEmpty() : n.dimensions().size() == 1 && Code.isWholeValue((Expression) n.dimensions().get(0), 0))) return; ITypeBinding of = t.getElementType(); if (of.isPrimitive() || of.isTypeVariable()) return;
    for (IVariableBinding v : of.getErasure().getDeclaredFields()) if (Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()) && Modifier.isPublic(v.getModifiers()) && v.getType().isEqualTo(t) && isEmpty(v) && !isWithin(n, of)) {
      String field = "." + v.getName(); r.add("UnnecessaryEmptyArrayUsage", n, "The class has a constant for this empty array").fix("Replace with '" + of.getErasure().getName() + field + "'", n, (isNear(n, of) ? of.getErasure().getName() : r.text(n.getType().getElementType()).replaceAll("<.*>", "")) + field); return;
    }
  }
  /** Whether a class stands in one of the classes around a place, or in its package: the short name is enough there. */
  private static boolean isNear(ASTNode n, ITypeBinding t) { if (t.isTopLevel()) return ((CompilationUnit) n.getRoot()).getPackage() instanceof PackageDeclaration p && t.getPackage() != null && p.getName().getFullyQualifiedName().equals(t.getPackage().getName()); return t.getDeclaringClass() != null && isWithin(n, t.getDeclaringClass()); }
  // Of a constant in another file only the name is known.
  private boolean isEmpty(IVariableBinding v) { if (!(r.unit.findDeclaringNode(v) instanceof VariableDeclaration d)) return v.getName().contains("EMPTY") || v.getName().equals("NONE"); Expression e = Code.bare(d.getInitializer()); return e instanceof ArrayInitializer i && i.expressions().isEmpty() || e instanceof ArrayCreation a && (a.getInitializer() != null ? a.getInitializer().expressions().isEmpty() : a.dimensions().size() == 1 && Code.isWholeValue((Expression) a.dimensions().get(0), 0)); }
  private static boolean isWithin(ASTNode n, ITypeBinding t) { for (ASTNode up = n; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration d && d.resolveBinding() != null && d.resolveBinding().getErasure().isEqualTo(t.getErasure())) return true; return false; }
}
