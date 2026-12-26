import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.eclipse.jdt.core.dom.*;

/** Lambdas and method references that can be written in a longer way. */
final class LayoutLambdas {
  private final Report r; private final LayoutHelp h;
  LayoutLambdas(LayoutHelp help) { h = help; r = h.r; }
  private static boolean isVoid(ITypeBinding t) { return Code.isPrimitive(t, "void"); }

  void check(LambdaExpression n) {
    ITypeBinding type = functional(n.resolveTypeBinding()); IMethodBinding single = Code.single(type);
    if (r.on("LambdaBodyCanBeCodeBlock") && n.getBody() instanceof Expression e) {
      String in = h.indent(n); boolean isAlone = single != null ? isVoid(single.getReturnType()) : isVoid(Code.type(e)); r.add("LambdaBodyCanBeCodeBlock", n, "The body of the lambda can be a block").fix("Expand lambda body to {...}", e, h.block((isAlone ? "" : "return ") + h.moved(e, in + h.step()) + ";", in));
    }
    if (single == null || !n.parameters().stream().allMatch(p -> LayoutTypes.isNamed(Code.declaredType(p)))) return; int arrow = arrow(n); List<String> parameters = new ArrayList<>(); IMethodBinding declared = single.getMethodDeclaration(); List<?> own = n.parameters();
    for (int i = 0; i < own.size(); i++) { VariableDeclaration v = (VariableDeclaration) own.get(i); String text = LayoutTypes.text(v.resolveBinding().getType(), n); if (declared.isVarargs() && i == own.size() - 1 && text.endsWith("[]")) text = text.substring(0, text.length() - 2) + "..."; parameters.add(text + " " + v.getName().getIdentifier()); }
    if (r.on("LambdaParameterTypeCanBeSpecified") && !own.isEmpty() && own.get(0) instanceof VariableDeclarationFragment) {
      Report.Problem p = r.add("LambdaParameterTypeCanBeSpecified", n.getStartPosition(), arrow + 2, "The parameters of the lambda can have types"); String name = "Expand parameter types to (" + parameters.stream().map(LayoutTypes::shown).collect(Collectors.joining(", ")) + ")";
      for (int i = 0; i < own.size(); i++) p.fix(name, (ASTNode) own.get(i), n.hasParentheses() ? parameters.get(i) : "(" + parameters.get(i) + ")");
    }
    if (r.on("LambdaCanBeReplacedWithAnonymous")) anonymous(n, type, single, arrow, parameters);
  }
  /** The interface of a lambda: the one with a method where a cast names several. */
  private static ITypeBinding functional(ITypeBinding t) { if (t != null && t.isIntersectionType()) for (ITypeBinding own : t.getTypeBounds()) if (Code.single(own) != null) return own; return t; }
  private int arrow(LambdaExpression n) { int from = n.parameters().isEmpty() ? n.getStartPosition() + 1 : Code.end((ASTNode) n.parameters().get(n.parameters().size() - 1)); return h.find("->", from); }

  private void anonymous(LambdaExpression n, ITypeBinding type, IMethodBinding single, int arrow, List<String> parameters) {
    if (!LayoutTypes.isNamed(type)) return; ITypeBinding result = n.resolveMethodBinding() == null ? single.getReturnType() : n.resolveMethodBinding().getReturnType(); if (result.isWildcardType()) result = result.getBound() == null ? result.getErasure() : result.getBound(); if (!isVoid(result) && !LayoutTypes.isNamed(result)) return;
    // In the new class "this" means something else, and an anonymous class around the lambda has no name.
    List<ASTNode> own = new ArrayList<>(); ITypeBinding around = around(n); boolean isInner = around == null || around.isAnonymous(); boolean[] state = { false, false }; Set<String> known = new HashSet<>(); members(type, known); for (IMethodBinding m : n.getAST().resolveWellKnownType("java.lang.Object").getDeclaredMethods()) known.add(m.getName());
    n.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(ThisExpression x) { if (x.getQualifier() == null) own.add(x); state[0] = true; return true; } @Override public boolean visit(SuperMethodInvocation x) { if (x.getQualifier() == null) own.add(x); state[0] = true; return true; } @Override public boolean visit(SuperFieldAccess x) { if (x.getQualifier() == null) own.add(x); state[0] = true; return true; }
      @Override public boolean visit(MethodInvocation x) { IMethodBinding m = x.resolveMethodBinding(); if (x.getExpression() != null || m == null) return true; boolean isHidden = known.contains(m.getName()); if (Modifier.isStatic(m.getModifiers()) && !m.getDeclaringClass().isAnonymous()) { if (isHidden) own.add(x); } else if (isInner) state[1] |= isHidden; else own.add(x); return true; }
      // A class in the body keeps its own "this", but where that can't be told apart nothing is offered.
      private boolean leave(ASTNode n) { n.accept(new ASTVisitor() { @Override public boolean visit(ThisExpression x) { state[0] = true; return true; } @Override public boolean visit(SuperMethodInvocation x) { state[0] = true; return true; } @Override public boolean visit(SuperFieldAccess x) { state[0] = true; return true; } }); return false; }
      @Override public boolean visit(AnonymousClassDeclaration x) { return leave(x); } @Override public boolean visit(TypeDeclarationStatement x) { return leave(x); }
    });
    if (isInner && state[0]) return; Report.Problem p = r.add("LambdaCanBeReplacedWithAnonymous", n.getStartPosition(), arrow + 2, "An anonymous class can stand here instead of the lambda"); ITypeBinding wanted = asked(n); if (state[1] || wanted != null && wanted.getTypeBounds().length > 1) return;
    String in = h.indent(n), one = in + h.step(), two = one + h.step(), code; ASTNode body = n.getBody(); int from = body.getStartPosition(), to = Code.end(body);
    if (body instanceof Block) { from++; to--; while (from < to && Character.isWhitespace(r.text.charAt(from))) from++; while (to > from && Character.isWhitespace(r.text.charAt(to - 1))) to--; }
    code = Intentions.moved(with(from, to, own, around), h.indent(from), two); if (body instanceof Expression) code = (isVoid(result) ? "" : "return ") + code + ";"; for (Comment c : h.comments(arrow, body.getStartPosition())) code = r.text(c) + h.end + two + code;
    // A method can't have a parameter without a name.
    Set<String> taken = LayoutCode.known(n); List<String> all = new ArrayList<>(parameters); for (int i = 0; i < all.size(); i++) if (all.get(i).endsWith(" _")) { String name = LayoutTypes.free(n, LayoutTypes.named(Code.declaredType(n.parameters().get(i))), taken, 1); taken.add(name); all.set(i, all.get(i).replaceFirst("_$", name)); }
    String thrown = Arrays.stream(single.getExceptionTypes()).map(t -> LayoutTypes.text(t, n)).collect(Collectors.joining(", ")); ASTNode whole = n.getParent() instanceof CastExpression c && !isTelling(c) ? c : n;
    p.fix("Replace lambda with anonymous class", whole, "new " + LayoutTypes.made(type, n) + "() {" + h.end + one + "@Override" + h.end + one + "public " + LayoutTypes.text(result, n) + " " + single.getName() + "(" + String.join(", ", all) + ")" + (thrown.isEmpty() ? "" : " throws " + thrown) + " " + h.block(code, one) + h.end + in + "}");
  }
  /** Whether a cast tells a type to what stands around it, so that it has to stay: to "var" and to a method that takes any type. */
  private static boolean isTelling(CastExpression c) {
    ASTNode at = c; while (at.getParent() instanceof ParenthesizedExpression) at = at.getParent(); ASTNode up = at.getParent(); if (up instanceof VariableDeclarationFragment f) return f.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar(); return asked(c) != null;
  }
  /** The type variable that a method declares as the type of an argument. */
  private static ITypeBinding asked(Expression e) {
    ASTNode at = e; while (at.getParent() instanceof ParenthesizedExpression) at = at.getParent(); ASTNode up = at.getParent(); IMethodBinding m = up instanceof MethodInvocation i ? i.resolveMethodBinding() : up instanceof ClassInstanceCreation n ? n.resolveConstructorBinding() : null; int i = m == null ? -1 : (up instanceof MethodInvocation x ? x.arguments() : ((ClassInstanceCreation) up).arguments()).indexOf(at); if (i < 0) return null;
    ITypeBinding[] all = m.getMethodDeclaration().getParameterTypes(); ITypeBinding wanted = all.length == 0 ? null : all[Math.min(i, all.length - 1)]; if (wanted != null && wanted.isArray()) wanted = wanted.getElementType(); return wanted != null && wanted.isTypeVariable() ? wanted : null;
  }
  private static void members(ITypeBinding t, Set<String> names) { for (IMethodBinding m : t.getDeclaredMethods()) names.add(m.getName()); for (ITypeBinding i : t.getInterfaces()) members(i, names); }
  static ITypeBinding around(ASTNode n) { return Common.owner(n.getParent()); }
  private String with(int from, int to, List<ASTNode> own, ITypeBinding around) {
    StringBuilder out = new StringBuilder(); int at = from; own.sort((a, b) -> a.getStartPosition() - b.getStartPosition());
    for (ASTNode x : own) { out.append(r.text, at, x.getStartPosition()); at = x.getStartPosition(); out.append(x instanceof MethodInvocation m ? Modifier.isStatic(m.resolveMethodBinding().getModifiers()) ? m.resolveMethodBinding().getDeclaringClass().getErasure().getName() + "." : holder(m, around).getName() + ".this." : around.getName() + "."); } return out.append(r.text, at, to).toString();
  }
  /** The class around a call whose method it is. */
  private static ITypeBinding holder(MethodInvocation m, ITypeBinding around) { ITypeBinding from = m.resolveMethodBinding().getDeclaringClass(); for (ITypeBinding t = around; t != null; t = t.getDeclaringClass()) if (LayoutTypes.isBelow(t, from)) return t.getErasure(); return around.getErasure(); }

  // The names of the parameters of functional interfaces in the JDK, where a class file doesn't tell them.
  private static final Map<String, List<String>> NAMES = Map.ofEntries(Map.entry("Function", List.of("t")), Map.entry("BiFunction", List.of("t", "u")), Map.entry("UnaryOperator", List.of("t")), Map.entry("BinaryOperator", List.of("t", "u")), Map.entry("ToIntFunction", List.of("value")), Map.entry("ToLongFunction", List.of("value")), Map.entry("ToDoubleFunction", List.of("value")),
    Map.entry("Consumer", List.of("t")), Map.entry("BiConsumer", List.of("t", "u")), Map.entry("Predicate", List.of("t")), Map.entry("BiPredicate", List.of("t", "u")), Map.entry("IntFunction", List.of("value")), Map.entry("LongFunction", List.of("value")), Map.entry("DoubleFunction", List.of("value")), Map.entry("IntUnaryOperator", List.of("operand")), Map.entry("IntPredicate", List.of("value")), Map.entry("IntConsumer", List.of("value")));

  // And those of methods without code, by the number of their parameters.
  private static final Map<String, List<String>> TARGETS = Map.ofEntries(Map.entry("compare2", List.of("o1", "o2")), Map.entry("compareTo1", List.of("o")), Map.entry("get1", List.of("index")), Map.entry("isInstance1", List.of("obj")), Map.entry("equals1", List.of("obj")), Map.entry("valueOf1", List.of("name")), Map.entry("add1", List.of("e")), Map.entry("offer1", List.of("e")),
    Map.entry("contains1", List.of("o")), Map.entry("remove1", List.of("o")), Map.entry("indexOf1", List.of("o")), Map.entry("lastIndexOf1", List.of("o")), Map.entry("addAll1", List.of("c")), Map.entry("containsAll1", List.of("c")), Map.entry("removeAll1", List.of("c")), Map.entry("containsKey1", List.of("key")), Map.entry("containsValue1", List.of("value")), Map.entry("put2", List.of("key", "value")), Map.entry("putIfAbsent2", List.of("key", "value")),
    Map.entry("apply1", List.of("t")), Map.entry("apply2", List.of("t", "u")), Map.entry("accept1", List.of("t")), Map.entry("accept2", List.of("t", "u")), Map.entry("test1", List.of("t")), Map.entry("test2", List.of("t", "u")), Map.entry("charAt1", List.of("index")), Map.entry("resolve1", List.of("other")), Map.entry("startsWith1", List.of("other")), Map.entry("setValue1", List.of("value")));
  private static String[] names(IMethodBinding target) {
    String[] own = target.getMethodDeclaration().getParameterNames(); int count = target.getParameterTypes().length; if (count == 0 || own.length == count && !own[0].matches("arg\\d+")) return own; List<String> known = TARGETS.get(target.getName() + count); if (known == null) return own;
    return known.get(0).equals("index") && !Code.isA(target.getDeclaringClass(), "java.util.List") && !Code.isA(target.getDeclaringClass(), "java.lang.CharSequence") ? new String[] { "key" } : known.toArray(String[]::new);
  }

  void check(MethodReference n) {
    if (!r.on("MethodRefCanBeReplacedWithLambda")) return; ITypeBinding type = n.resolveTypeBinding(); IMethodBinding single = Code.single(type), target = n.resolveMethodBinding() == null ? ofArray(n, single) : n.resolveMethodBinding(); boolean isArray = n instanceof CreationReference c && c.getType().isArrayType(); if (single == null || type.isRecovered() || target != null && target.isVarargs() && isPacked(single, target)) return;
    if (target == null && !isArray) {
      if (n instanceof TypeMethodReference t && t.getType().isArrayType() && t.getName().getIdentifier().equals("clone") && single.getParameterTypes().length == 1) { String own = LayoutTypes.free(n, LayoutTypes.named(t.getType().resolveBinding()), Set.of(), 1); r.add("MethodRefCanBeReplacedWithLambda", n, "A lambda can stand here instead of the method reference").fix("Replace method reference with lambda", n, own + " -> " + own + ".clone()"); }
      if (n instanceof ExpressionMethodReference x && Code.type(x.getExpression()) != null && Code.type(x.getExpression()).isArray() && x.getName().getIdentifier().equals("clone") && single.getParameterTypes().length == 0) { Report.Problem p = r.add("MethodRefCanBeReplacedWithLambda", n, "A lambda can stand here instead of the method reference"); String name = "Replace method reference with lambda", whole = "() -> " + r.text(x.getExpression()) + ".clone()"; if (!isFree(x.getExpression())) { String own = variable(x.getExpression(), n, near(n)); extract(p, name, n, x.getExpression(), own, "() -> " + own + ".clone()", whole); } else if (isSettled(x.getExpression())) p.fix(name, n, whole); } return;
    }
    Report.Problem p = r.add("MethodRefCanBeReplacedWithLambda", n, "A lambda can stand here instead of the method reference"); String name = "Replace method reference with lambda"; ITypeBinding[] given = single.getParameterTypes(); List<String> names = new ArrayList<>(); Set<String> taken = near(n);
    Expression from = n instanceof ExpressionMethodReference x ? x.getExpression() : null; boolean isType = n instanceof TypeMethodReference || from instanceof Name f && f.resolveBinding() instanceof ITypeBinding, first = isType && target != null && !Modifier.isStatic(target.getModifiers()); if (first && given.length == 0) return;
    String[] known = isArray ? null : names(target); if (isArray) known = NAMES.getOrDefault(type.getErasure().getName(), List.of()).toArray(String[]::new);
    for (int i = 0; i < given.length; i++) {
      int at = first ? i - 1 : i; String base; int next = 1; if (at < 0) base = LayoutTypes.named(given[i]); else if (known != null && at < known.length && !known[at].matches("arg\\d+")) base = known[at]; else if (known != null && known.length > 0 && at >= known.length && target != null && target.isVarargs() && !known[known.length - 1].matches("arg\\d+")) { base = known[known.length - 1]; next = at - known.length + 2; } else base = LayoutTypes.named(given[i]);
      String own = LayoutTypes.free(n, base, taken, next); names.add(own); taken.add(own);
    }
    String all = String.join(", ", first ? names.subList(1, names.size()) : names), code;
    if (isArray) { ArrayType t = (ArrayType) ((CreationReference) n).getType(); code = "new " + r.text(t.getElementType()) + "[" + all + "]" + "[]".repeat(t.getDimensions() - 1); }
    else if (n instanceof CreationReference c) { ITypeBinding made = made(c, single, target); code = "new " + (made != null && LayoutTypes.isNamed(made) ? LayoutTypes.text(made, n) : r.text(c.getType())) + "(" + all + ")"; }
    else if (n instanceof SuperMethodReference s) code = (s.getQualifier() == null ? "" : r.text(s.getQualifier()) + ".") + "super." + target.getName() + "(" + all + ")";
    else if (first) code = names.get(0) + "." + target.getName() + "(" + all + ")";
    else if (isType) { ITypeBinding in = around(n); code = (in != null && target.getDeclaringClass() != null && LayoutTypes.isBelow(in, target.getDeclaringClass()) ? "" : r.text(from != null ? from : ((TypeMethodReference) n).getType()) + ".") + target.getName() + "(" + all + ")"; }
    else {
      String call = target.getName() + "(" + all + ")"; if (!isFree(from)) { String own = variable(from, n, taken); extract(p, name, n, from, own, lambda(names, own + "." + call), lambda(names, r.text(from) + "." + call)); return; }
      code = from instanceof ThisExpression t && t.getQualifier() == null ? call : r.text(from) + "." + call;
    }
    if (from != null && !isType && !isSettled(from)) return; String whole = lambda(typed(n, given, names), code); p.fix(name, n, n.getParent() instanceof CastExpression || !(n.getParent() instanceof ConditionalExpression c && c.getExpression() == n) ? whole : "(" + whole + ")");
  }
  /** The library finds no method of an array: they are those of Object, but for "clone" with its own type. */
  private static IMethodBinding ofArray(MethodReference n, IMethodBinding single) {
    boolean isType = n instanceof TypeMethodReference; ITypeBinding in = n instanceof TypeMethodReference t ? t.getType().resolveBinding() : n instanceof ExpressionMethodReference x ? Code.type(x.getExpression()) : null; if (in == null || !in.isArray() || single == null) return null; String name = n instanceof TypeMethodReference t ? t.getName().getIdentifier() : ((ExpressionMethodReference) n).getName().getIdentifier();
    for (IMethodBinding b : n.getAST().resolveWellKnownType("java.lang.Object").getDeclaredMethods()) if (b.getName().equals(name) && !name.equals("clone") && b.getParameterTypes().length == single.getParameterTypes().length - (isType ? 1 : 0)) return b; return null;
  }
  /** Whether an open list of values would only be one of the values of a longer list. */
  private static boolean isPacked(IMethodBinding single, IMethodBinding target) { return single.isVarargs() && single.getParameterTypes().length > target.getParameterTypes().length; }
  /** The names of the variables in the statement around a place and in the ones behind it in its block. */
  private static Set<String> near(ASTNode n) {
    ASTNode s = n; while (!(s instanceof BodyDeclaration) && !(s.getParent() instanceof Block) && !(s.getParent() instanceof SwitchStatement)) s = s.getParent(); Set<String> all = new HashSet<>(); List<?> list = s.getParent() instanceof Block b ? b.statements() : s.getParent() instanceof SwitchStatement w ? w.statements() : List.of(s);
    for (Object x : list.subList(list.indexOf(s), list.size())) ((ASTNode) x).accept(new ASTVisitor() { @Override public void preVisit(ASTNode v) { if (v instanceof VariableDeclaration d) all.add(d.getName().getIdentifier()); } @Override public boolean visit(AnonymousClassDeclaration a) { return false; } @Override public boolean visit(TypeDeclarationStatement d) { return false; } }); return all;
  }
  /** The parameters, with their types where nothing around the lambda tells them. */
  private static List<String> typed(MethodReference n, ITypeBinding[] types, List<String> names) {
    if (LayoutTargets.isTold(n) || !Arrays.stream(types).allMatch(LayoutTypes::isNamed)) return names; List<String> all = new ArrayList<>(); for (int i = 0; i < types.length; i++) all.add(LayoutTypes.text(types[i], n) + " " + names.get(i)); return all;
  }
  /** Whether the variables of a value may stand in a lambda: nothing else is written to them. */
  private static boolean isSettled(Expression e) {
    boolean[] settled = { true }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { if (x.resolveBinding() instanceof IVariableBinding v && !v.isField() && !Modifier.isFinal(v.getModifiers()) && !v.isEffectivelyFinal()) settled[0] = false; return true; } }); return settled[0];
  }
  private static String lambda(List<String> names, String code) { return (names.size() == 1 && names.get(0).indexOf(' ') < 0 ? names.get(0) : "(" + String.join(", ", names) + ")") + " -> " + code; }
  /** The class a constructor reference makes, with its type arguments. */
  private static ITypeBinding made(CreationReference c, IMethodBinding single, IMethodBinding target) {
    ITypeBinding written = c.getType().resolveBinding(); if (written == null || written.isParameterizedType() || written.getTypeDeclaration().getTypeParameters().length == 0) return written; ITypeBinding made = target.getDeclaringClass(); if (made.isParameterizedType()) return made;
    ITypeBinding wanted = single.getReturnType(); return wanted.isParameterizedType() && wanted.getErasure().isEqualTo(written.getErasure()) ? wanted : null;
  }
  /** Whether computing a value once or every time makes no difference. */
  private static boolean isFree(Expression e) {
    boolean[] free = { true }; e.accept(new ASTVisitor() {
      @Override public boolean visit(ClassInstanceCreation x) { return free[0] = false; } @Override public boolean visit(ArrayCreation x) { return free[0] = false; } @Override public boolean visit(MethodInvocation x) { return LayoutPure.isIdle(x.resolveMethodBinding(), x) && !isFilled(x.resolveMethodBinding()) || isQuiet(x.resolveMethodBinding(), x) || (free[0] = false); } @Override public boolean visit(SuperMethodInvocation x) { return free[0] = false; }
      @Override public boolean visit(Assignment x) { return free[0] = false; } @Override public boolean visit(PostfixExpression x) { return free[0] = false; } @Override public boolean visit(LambdaExpression x) { return false; }
    }); return free[0];
  }
  /** A method that puts its values into a new collection. */
  private static boolean isFilled(IMethodBinding b) { return Modifier.isStatic(b.getModifiers()) && Set.of("java.util.List", "java.util.Set", "java.util.Map", "java.util.Arrays").contains(Code.name(b.getDeclaringClass())); }
  /** A method of the file that nobody can replace and that changes nothing: it has only variables of its own and an answer. */
  private static boolean isQuiet(IMethodBinding b, ASTNode at) {
    if (b != null && Modifier.isStatic(b.getModifiers()) && Code.is(b.getDeclaringClass(), "java.util.Comparator")) return true; if (b == null || (b.getModifiers() & (Modifier.STATIC | Modifier.PRIVATE)) == 0 || !(((CompilationUnit) at.getRoot()).findDeclaringNode(b.getMethodDeclaration()) instanceof MethodDeclaration d) || d.getBody() == null) return false; boolean[] quiet = { true };
    d.getBody().accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { quiet[0] &= !(x instanceof Statement && !(x instanceof Block || x instanceof ReturnStatement || x instanceof VariableDeclarationStatement) || x instanceof Assignment || x instanceof PostfixExpression || x instanceof SuperMethodInvocation || x instanceof ArrayCreation || x instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) || x instanceof MethodInvocation m && !LayoutPure.isPure(m.resolveMethodBinding()) || x instanceof ClassInstanceCreation c && !Code.name(Code.type(c)).startsWith("java.util.")); } }); return quiet[0];
  }
  /** The words of a text as one name; null where it has other signs too. */
  private static String joined(String text) {
    if (!text.matches("[A-Za-z][A-Za-z0-9]*([ _][A-Za-z0-9]+)*")) return null; StringBuilder all = new StringBuilder(); for (String word : text.split("[ _]")) { if (word.equals(word.toUpperCase(Locale.ROOT))) word = word.toLowerCase(Locale.ROOT); all.append(all.isEmpty() ? Character.toLowerCase(word.charAt(0)) : Character.toUpperCase(word.charAt(0))).append(word.substring(1)); }
    return Intentions.isWord(all.toString()) ? "a" + Character.toUpperCase(all.charAt(0)) + all.substring(1) : all.toString();
  }
  private static String variable(Expression e, ASTNode at, Set<String> taken) {
    e = Code.bare(e); String name = e instanceof MethodInvocation m ? m.getName().getIdentifier() : e instanceof SuperMethodInvocation m ? m.getName().getIdentifier() : ""; java.util.regex.Matcher part = java.util.regex.Pattern.compile("(?:get|is|find|create|to|as)([A-Z]\\w*)").matcher(name);
    // The only text among the arguments says best what the value is.
    List<?> texts = e instanceof MethodInvocation m ? m.arguments().stream().filter(x -> x instanceof StringLiteral).toList() : List.of(); String text = texts.size() == 1 ? joined(((StringLiteral) texts.get(0)).getLiteralValue()) : null;
    List<String> all = text != null ? List.of(text) : part.matches() ? List.of(LayoutTypes.small(part.group(1))) : name.matches("(?!(get|is|find|create|to|as|of)$)[a-z]+") ? List.of(name) : e.resolveTypeBinding().isAnonymous() ? List.of(LayoutTypes.named(e.resolveTypeBinding())) : LayoutTypes.names(e.resolveTypeBinding());
    for (String own : all) if (LayoutTypes.free(at, own, taken, 1).equals(own)) return own; return LayoutTypes.free(at, all.get(0), taken, 1);
  }

  /** The value a reference takes its method from is computed only once: it becomes a variable in front of the code. Where that code doesn't always run the value stays in the lambda. */
  private void extract(Report.Problem p, String name, MethodReference n, Expression from, String variable, String lambda, String inside) {
    ITypeBinding type = Code.type(from); boolean isOpen = type != null && type.isAnonymous() && r.level >= 10; if (!isOpen && !LayoutTypes.isNamed(type)) return; String own = (isOpen ? "var" : LayoutTypes.text(type, n)) + " " + variable + " = " + r.text(from) + ";"; Expression whole = n; boolean isChoice = false;
    for (; whole.getParent() instanceof Expression up && !(up instanceof LambdaExpression) && !(up instanceof SwitchExpression) && !(up instanceof VariableDeclarationExpression); whole = up) {
      if (up instanceof ConditionalExpression c && c.getExpression() != whole) { isChoice = true; continue; } if (up instanceof ParenthesizedExpression) continue; if (up instanceof Assignment a && a.getRightHandSide() == whole && a.getParent() instanceof ExpressionStatement) break;
      if (isChoice || up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) && i.getLeftOperand() != whole && !isLoop(i)) { p.fix(name, n, inside); return; }
    }
    ASTNode up = whole.getParent(), s = up; while (!(s instanceof Statement || s instanceof BodyDeclaration || s instanceof LambdaExpression)) s = s.getParent(); if (s instanceof SwitchCase || s instanceof AssertStatement || s instanceof SynchronizedStatement || s instanceof DoStatement || s instanceof ForStatement f && f.getExpression() != null && isIn(n, f.getExpression())) { p.fix(name, n, inside); return; } if (s instanceof BodyDeclaration && !(s instanceof FieldDeclaration) || isAmong(from, s)) return; String in = h.indent(s), deeper = in + h.step(); LayoutCall c = new LayoutCall(h, s);
    if (s instanceof LambdaExpression l) { Expression body = (Expression) l.getBody(); if (!h.comments(body.getStartPosition(), Code.end(body)).isEmpty()) return; fill(c, body, l.resolveMethodBinding() != null && isVoid(l.resolveMethodBinding().getReturnType()) ? "" : "return ", n, own, lambda); p.fix(name, body, h.block(c.written(deeper), in)); return; }
    if (s instanceof FieldDeclaration f) {
      VariableDeclarationFragment v = (VariableDeclarationFragment) f.fragments().get(0); if (f.fragments().size() > 1 || !v.extraDimensions().isEmpty() || whole != v.getInitializer() || !(f.getParent() instanceof TypeDeclaration t && !t.isInterface() || f.getParent() instanceof EnumDeclaration || f.getParent() instanceof AnonymousClassDeclaration || Modifier.isStatic(f.getModifiers())) || !h.comments(Code.end(v.getName()), Code.end(f)).isEmpty()) return;
      fill(c, whole, v.getName().getIdentifier() + " = ", n, own, lambda); p.fix(name, Code.end(v.getName()), Code.end(f), ";" + h.end + in + (Modifier.isStatic(f.getModifiers()) ? "static " : "") + h.block(c.written(deeper), in)); return;
    }
    if (s instanceof TryStatement || s instanceof ForStatement f && !f.initializers().stream().anyMatch(x -> isIn(n, (ASTNode) x)) || (s instanceof ConstructorInvocation || s instanceof SuperConstructorInvocation) && r.level < 25) return;
    ASTNode top = s; while (top.getParent() instanceof LabeledStatement l) top = l; ASTNode over = top.getParent(); boolean isListed = over instanceof Block || over instanceof SwitchStatement w && !Common.isRule(w.statements(), top) || over instanceof SwitchExpression x && !Common.isRule(x.statements(), top), isYield = s instanceof YieldStatement y && y.isImplicit();
    if (s instanceof WhileStatement w) {
      List<?> all = w.getBody() instanceof Block b ? b.statements() : w.getBody() instanceof EmptyStatement ? List.of() : List.of(w.getBody()); List<Expression> tests = Code.bare(w.getExpression()) instanceof InfixExpression i && i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND ? Common.operands(i) : List.of(w.getExpression()); int at = 0; while (!isIn(n, tests.get(at))) at++; if (!h.comments(w.getExpression().getStartPosition(), Code.end(w.getExpression())).isEmpty()) return;
      String test = tests.subList(at, tests.size()).stream().map(x -> isIn(n, x) ? with(x, n, lambda) : r.text(x)).collect(Collectors.joining(" && ")); c.open("while (" + (at == 0 ? "true" : tests.subList(0, at).stream().map(r::text).collect(Collectors.joining(" && "))) + ")"); c.line(own); c.line("if (!" + (at == tests.size() - 1 && Intentions.rank(tests.get(at)) >= 14 ? test : "(" + test + ")") + ") break;"); for (Object x : all) c.line(h.moved((ASTNode) x, in), false);
      if (h.lost(Code.end(w.getExpression()), Code.end(w), all.stream().flatMapToInt(x -> java.util.stream.IntStream.of(((ASTNode) x).getStartPosition(), Code.end((ASTNode) x))).toArray()).isEmpty()) p.fix(name, w, c.written(in)); return;
    }
    if (isChoice || isYield) {
      String before; if (up instanceof ReturnStatement) before = "return "; else if (up instanceof YieldStatement) before = "yield "; else if (up instanceof Assignment a) before = r.text(a.getStartPosition(), whole.getStartPosition());
      else if (up instanceof VariableDeclarationFragment v && s instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && v.extraDimensions().isEmpty() && !d.getType().isVar()) { before = v.getName().getIdentifier() + " = "; c.line(r.text(d.getStartPosition(), Code.end(d.getType())) + " " + v.getName().getIdentifier() + ";"); } else { p.fix(name, n, inside); return; }
      if (!h.comments(s.getStartPosition(), Code.end(s)).isEmpty()) return; fill(c, whole, before, n, own, lambda); p.fix(name, s, isListed ? c.written(in) : h.block(c.written(deeper), in)); return;
    }
    if (isListed) { p.fix(name, top.getStartPosition(), top.getStartPosition(), own + h.line(top)); p.fix(name, n, lambda); return; }
    p.fix(name, top, "{" + h.end + deeper + own + h.end + deeper + Intentions.moved(r.text(top.getStartPosition(), n.getStartPosition()) + lambda + r.text(Code.end(n), Code.end(top)), in, deeper) + h.end + in + "}");
  }
  /** Whether a condition is one of those a "while" asks one after the other. */
  private static boolean isLoop(InfixExpression i) { ASTNode at = i; while (at instanceof ParenthesizedExpression || at instanceof InfixExpression e && e.getOperator() == InfixExpression.Operator.CONDITIONAL_AND) at = at.getParent(); return at instanceof WhileStatement; }
  private static boolean isIn(ASTNode n, ASTNode around) { return n.getStartPosition() >= around.getStartPosition() && Code.end(n) <= Code.end(around); }
  /** Whether a value reads a variable that the statement around it declares, so that it can't stand in front of it. */
  private static boolean isAmong(Expression value, ASTNode around) {
    boolean[] found = { false }; value.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { if (x.resolveBinding() instanceof IVariableBinding v && !v.isField() && !(around instanceof LambdaExpression)) { ASTNode own = ((CompilationUnit) x.getRoot()).findDeclaringNode(v); found[0] |= own != null && isIn(own, around) && !isIn(own, value); } return true; } }); return found[0];
  }
  private String with(Expression e, MethodReference n, String lambda) { return r.text(e.getStartPosition(), n.getStartPosition()) + lambda + r.text(Code.end(n), Code.end(e)); }
  /** Lines that give a value on, with the variable in front of it; a choice becomes an "if". */
  private void fill(LayoutCall c, Expression e, String before, MethodReference n, String own, String lambda) {
    if (Code.bare(e) instanceof ConditionalExpression i && !isIn(n, i.getExpression()) && isIn(n, i)) { LayoutCall.Body at = c.at; c.open("if (" + r.text(Code.bare(i.getExpression())) + ")"); fill(c, i.getThenExpression(), before, n, own, lambda); c.at = at; c.open("else"); fill(c, i.getElseExpression(), before, n, own, lambda); c.at = at; return; }
    if (isIn(n, e)) c.line(own, false); c.line(before + (isIn(n, e) ? with(e, n, lambda) : r.text(e)) + ";", false);
  }
}
