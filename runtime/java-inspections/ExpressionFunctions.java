import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Makes a lambda, or a method reference, out of code that stood somewhere else until now. */
final class ExpressionFunctions {
  // Names of types that no variable can have.
  private static final Set<String> KEYWORDS = Set.of("byte", "char", "class", "default", "double", "enum", "float", "int", "interface", "long", "package", "short", "case", "new", "return", "this", "super", "switch", "static", "goto", "const", "boolean", "void");
  private final Report r; private final ExpressionReferences references;
  ExpressionFunctions(Report report, ExpressionReferences references) { r = report; this.references = references; }

  /** The text of a piece of code with other words for some of its nodes. */
  String with(ASTNode n, Map<? extends ASTNode, String> now) { return with(n.getStartPosition(), Code.end(n), now); }
  String with(int from, int to, Map<? extends ASTNode, String> now) {
    StringBuilder out = new StringBuilder(); int at = from; List<ASTNode> all = new ArrayList<>(now.keySet()); all.sort(java.util.Comparator.comparingInt(ASTNode::getStartPosition));
    for (ASTNode one : all) if (one.getStartPosition() >= at && Code.end(one) <= to) { out.append(r.text(at, one.getStartPosition())).append(now.get(one)); at = Code.end(one); } return out.append(r.text(at, to)).toString();
  }
  /** Other words for each use of a variable. */
  static Map<ASTNode, String> named(ASTNode in, IVariableBinding v, String name) { Map<ASTNode, String> now = new LinkedHashMap<>(); if (v != null) for (SimpleName use : Code.uses(in, v)) now.put(use, name); return now; }
  /** The first of the names that is free at a place, or one with a number. */
  static String free(ASTNode place, String... names) { for (String name : names) if (!KEYWORDS.contains(name) && !isSeen(place, name)) return name; for (int i = 1; ; i++) if (!isSeen(place, names[0] + i)) return names[0] + i; }
  /** Whether a variable of that name is known here. One that is made behind the place doesn't matter. */
  private static boolean isSeen(ASTNode place, String name) {
    if (!Code.isTaken(place, name)) return false; boolean[] found = { false }; ASTNode body = Code.around(place, BodyDeclaration.class); while (body.getParent() instanceof AnonymousClassDeclaration) body = Code.around(body, BodyDeclaration.class); body.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof VariableDeclaration v && v.getName().getIdentifier().equals(name) && n.getStartPosition() < Code.end(place); } }); return found[0];
  }
  /** The same for a parameter around some code, where the name may not hide a field. */
  static String free(ASTNode place, ASTNode code, String... names) {
    java.util.Set<String> fields = new java.util.HashSet<>(); code.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && v.isField()) fields.add(n.getIdentifier()); return true; } });
    String[] left = java.util.Arrays.stream(names).filter(name -> !fields.contains(name)).toArray(String[]::new); return left.length > 0 ? free(place, left) : free(place, names[0] + "Value");
  }
  /** A function with one parameter, the variable that the code already uses for it. */
  String of(Expression body, IVariableBinding v, String name, ASTNode at) {
    ExpressionReferences.Short found = v == null ? null : references.of(body, List.of(v), at); return found != null && found.safe() ? found.text() : name + " -> " + with(body, named(body, v, name));
  }

  /** Whether a lambda could hold the code: it reads only variables that keep their value, and throws nothing that must be declared. */
  static boolean canMove(ASTNode code) {
    boolean[] can = { true }; int from = code.getStartPosition(), to = Code.end(code);
    code.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && !v.isField() && !n.isDeclaration() && !isFixed(v, n)) can[0] &= isInside(v); return false; }
      /** A variable of the code itself moves with it. */
      private boolean isInside(IVariableBinding v) { ASTNode made = ((CompilationUnit) code.getRoot()).findDeclaringNode(v); return made != null && made.getStartPosition() >= from && Code.end(made) <= to; }
      @Override public void preVisit(ASTNode n) { IMethodBinding m = n instanceof ClassInstanceCreation c ? c.resolveConstructorBinding() : n instanceof MethodInvocation i ? i.resolveMethodBinding() : n instanceof SuperMethodInvocation s ? s.resolveMethodBinding() : null; if (m != null) for (ITypeBinding t : m.getExceptionTypes()) can[0] &= Common.isUnchecked(t); }
      @Override public boolean visit(LambdaExpression n) { return false; }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    });
    return can[0];
  }
  /** Where the code has errors, the compiler doesn't say that a variable changes. */
  private static boolean isFixed(IVariableBinding v, SimpleName n) {
    if (Modifier.isFinal(v.getModifiers()) || !v.isEffectivelyFinal()) return Modifier.isFinal(v.getModifiers()); ASTNode body = Code.body(n);
    return body == null || !(((CompilationUnit) n.getRoot()).findDeclaringNode(v) instanceof VariableDeclaration made && (made.getInitializer() != null || v.isParameter())) || Code.uses(body, v).stream().noneMatch(Code::isWritten);
  }

  // ---- names for the parameter
  /** What one element of "names", "entries" or "boxes" is called: name, entry, box. Without such a name it is called like its type. */
  static String each(ASTNode place, Expression all, ITypeBinding type) {
    IVariableBinding v = Code.variable(all); String own = v == null ? "" : one(v.getName()), kind = word(type); if (KEYWORDS.contains(own)) own = article(own); return own.isEmpty() ? free(place, kind, "item") : free(place, own, kind, "item");
  }
  /** What a method without arguments gives: getName() a name, isOpen() open, size() a size. In front of a name that is taken comes the name of the parameter until now. */
  static String part(ASTNode place, ASTNode code, String method, String before) {
    String word = method.replaceFirst("^(?:get|is|to)(?=[A-Z])", ""), own = Character.toLowerCase(word.charAt(0)) + word.substring(1); return free(place, code, KEYWORDS.contains(own) ? article(own) : own, word.equals(method) ? own + (own.endsWith("e") ? "d" : "ed") : before + word);
  }
  /** What a value of a type is called. A number called "int" gets an article. */
  static String word(ITypeBinding t) { String name = type(t); return KEYWORDS.contains(name) ? article(name) : name; }
  static String article(String word) { return ("aeiou".indexOf(word.charAt(0)) < 0 ? "a" : "an") + Character.toUpperCase(word.charAt(0)) + word.substring(1); }
  private static String one(String many) {
    if (many.equals("men")) return "man"; if (many.equals("children")) return "child"; if (many.length() < 3 || !many.endsWith("s") || many.endsWith("ss")) return ""; if (many.endsWith("ies")) return many.substring(0, many.length() - 3) + "y";
    return many.substring(0, many.length() - (many.endsWith("xes") || many.endsWith("ches") || many.endsWith("shes") || many.endsWith("sses") ? 2 : 1));
  }
  /** String: string, String[] and List&lt;String&gt;: strings, int: int. */
  private static String type(ITypeBinding t) {
    if (t == null) return "item"; if (t.isArray()) return Common.many(type(t.getElementType())); if (Code.isA(t, "java.util.Collection") && t.getTypeArguments().length == 1 && !t.getTypeArguments()[0].isWildcardType()) return Common.many(type(t.getTypeArguments()[0]));
    if (t.isWildcardType() || t.isCapture() || t.isTypeVariable() || t.isAnonymous()) return "item"; String name = t.getErasure().getName(); int at = 0; while (at < name.length() && Character.isUpperCase(name.charAt(at)) && (at == 0 || at + 1 == name.length() || Character.isUpperCase(name.charAt(at + 1)))) at++; return name.substring(0, at).toLowerCase(java.util.Locale.ROOT) + name.substring(at);
  }
}
