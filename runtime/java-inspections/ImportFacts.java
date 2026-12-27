import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.ToolFactory;
import org.eclipse.jdt.core.compiler.CategorizedProblem;
import org.eclipse.jdt.core.compiler.IProblem;
import org.eclipse.jdt.core.compiler.IScanner;
import org.eclipse.jdt.core.compiler.ITerminalSymbols;
import org.eclipse.jdt.core.compiler.InvalidInputException;
import org.eclipse.jdt.core.dom.*;

/**
 * What a file needs its imports for: the classes and static members that it names by their short names, which other packages and classes have such a name, and what nobody knows.
 * What the lines look like is made of it by src/java/import-layout.js. The answer, one of these a line:
 *   class NAME          a class that needs an import            member CLASS.NAME   a static member that needs one, by the class that its import names
 *   near NAME           a class that is known without one       lost KIND NAME      a name that means nothing: t a type, m a method, v a value, a anything that a dot can follow
 *   unknown NAME        an import that leads nowhere            holds KIND NAME NAMES  a package or class, and which of the short names mean something else there: KIND "class" classes alone, "static" all members
 *   module NAME CLASSES the classes that an imported module brings for the short names
 *   spare NAME          an imported module that another one hands on
 *   implicit NAME       a module that the file has without an import: java.base, when no class stands around its methods
 */
final class ImportFacts {
  private final Report r; private final Lookup lookup; private final String own; private final List<ImportDeclaration> imports = new ArrayList<>();
  private final Set<String> classes = new TreeSet<>(), members = new TreeSet<>(), near = new TreeSet<>(), lost = new TreeSet<>(), seen = new HashSet<>();
  private ImportFacts(Report report) { r = report; lookup = r.lookup(); own = r.unit.getPackage() == null ? "" : r.unit.getPackage().getName().getFullyQualifiedName(); for (Object item : r.unit.imports()) imports.add((ImportDeclaration) item); }

  static List<String> of(Report report) {
    return of(report, isBroken(report.unit));
  }
  /** isPart: the tree leaves out some of the text. */
  static List<String> of(Report report, boolean isPart) { ImportFacts facts = new ImportFacts(report); facts.read(); facts.readDocs(); if (isPart) facts.readWords(); return facts.lines(); }
  /** The text without the code of its methods and the values of its fields, each place as it was: the compiler can give up over code whose classes are missing. */
  static String withoutCode(CompilationUnit unit, String text) {
    StringBuilder left = new StringBuilder(text);
    unit.accept(new ASTVisitor() {
      private void blank(int from, int to) { for (int i = from; i < to; i++) if (!Character.isWhitespace(left.charAt(i))) left.setCharAt(i, ' '); }
      @Override public boolean visit(Block n) { blank(n.getStartPosition() + 1, Code.end(n) - 1); return false; }
      @Override public boolean visit(VariableDeclarationFragment n) { if (n.getInitializer() != null) blank(Code.end(n.getName()), Code.end(n)); return false; }
      @Override public boolean visit(EnumConstantDeclaration n) { blank(Code.end(n.getName()), Code.end(n)); return false; }
    });
    return left.toString();
  }
  private static boolean isBroken(CompilationUnit unit) { for (IProblem p : unit.getProblems()) if (p instanceof CategorizedProblem c && c.getCategoryID() == CategorizedProblem.CAT_SYNTAX) return true; return false; }
  private static String last(String full) { return full.substring(full.lastIndexOf('.') + 1); }
  private static String in(String full) { return full.substring(0, Math.max(0, full.lastIndexOf('.'))); }
  private final Map<String, Optional<ITypeBinding>> types = new HashMap<>();
  private ITypeBinding type(String name) { Optional<ITypeBinding> known = types.get(name); if (known == null) types.put(name, known = Optional.ofNullable(lookup.anyType(name)).map(ITypeBinding::getErasure)); return known.orElse(null); }
  private static boolean isModule(ImportDeclaration i) { return Modifier.isModule(i.getModifiers()); }

  private void read() {
    r.unit.accept(new ASTVisitor(true) {
      @Override public boolean visit(ImportDeclaration n) { return false; }
      @Override public boolean visit(PackageDeclaration n) { for (Object item : n.annotations()) ((ASTNode) item).accept(this); return false; }
      // Of a module only the classes of its services are names of classes.
      @Override public boolean visit(ModuleDeclaration n) { if (n.getJavadoc() != null) n.getJavadoc().accept(this); for (Object item : n.annotations()) ((ASTNode) item).accept(this); for (Object item : n.moduleStatements()) if (item instanceof UsesDirective || item instanceof ProvidesDirective) ((ASTNode) item).accept(this); return false; }
      @Override public boolean visit(SimpleName n) { if (!r.isMade(n)) name(n); return false; }
    });
  }

  /** Whether a name says by itself what it means: no name behind a dot, of a declaration, a label or a value of an annotation. */
  private static boolean isFirst(SimpleName n) {
    ASTNode up = n.getParent(); StructuralPropertyDescriptor role = n.getLocationInParent();
    if (n.isDeclaration() || role == QualifiedName.NAME_PROPERTY || role == QualifiedType.NAME_PROPERTY || role == NameQualifiedType.NAME_PROPERTY || role == FieldAccess.NAME_PROPERTY || role == SuperFieldAccess.NAME_PROPERTY || role == SuperMethodInvocation.NAME_PROPERTY
      || role == ExpressionMethodReference.NAME_PROPERTY || role == TypeMethodReference.NAME_PROPERTY || role == SuperMethodReference.NAME_PROPERTY || role == LabeledStatement.LABEL_PROPERTY || role == BreakStatement.LABEL_PROPERTY || role == ContinueStatement.LABEL_PROPERTY
      || role == MemberValuePair.NAME_PROPERTY || role == MemberRef.NAME_PROPERTY || role == MethodRef.NAME_PROPERTY || role == MethodRefParameter.NAME_PROPERTY) return false;
    if (up instanceof MethodInvocation call && role == MethodInvocation.NAME_PROPERTY) return call.getExpression() == null;
    // "var" is no name.
    if (up instanceof SimpleType plain && plain.isVar()) return false;
    return !(up instanceof TagElement tag && ("@param".equals(tag.getTagName()) || "@author".equals(tag.getTagName())));
  }

  private void name(SimpleName n) {
    if (isInner(n)) { ITypeBinding t = n.resolveTypeBinding(); if ((t == null || t.isRecovered()) && isMissing(n.getIdentifier(), "")) lost.add("t\t" + n.getIdentifier()); return; }
    if (!isFirst(n)) return; String name = n.getIdentifier(); ASTNode up = n.getParent(); IBinding means = n.resolveBinding(); seen.add(name);
    if (means instanceof ITypeBinding t && !t.isRecovered()) { type(t.getErasure(), name, n); return; }
    if (means instanceof IVariableBinding v) { if (v.isField() && !(v.isEnumConstant() && up instanceof SwitchCase one && isClear(one)) && Modifier.isStatic(v.getModifiers()) && v.getDeclaringClass() != null && !isInherited(v.getDeclaringClass(), n)) member(name, v.getDeclaringClass()); return; }
    if (means instanceof IMethodBinding m) { if (Modifier.isStatic(m.getModifiers()) && !isInherited(m.getDeclaringClass(), n)) member(name, m.getDeclaringClass()); return; }
    if (means instanceof IPackageBinding p && !p.isRecovered() && lookup.isPackage(name)) return;
    boolean isCall = up instanceof MethodInvocation && n.getLocationInParent() == MethodInvocation.NAME_PROPERTY;
    // A call whose arguments are wrong finds no method, but its name is known.
    if (isCall && isOwnMethod(name, n)) return; if (known(name, isCall ? 'm' : 'a') instanceof String owner) { members.add(owner + "." + name); return; }
    if (lookup.within(name, n) != null) return; if (!isCall && (outside(name) instanceof ITypeBinding t ? t : ofStars(name)) instanceof ITypeBinding t) { type(t, name, n); return; }
    boolean isOuter = n.getLocationInParent() == SuperMethodInvocation.QUALIFIER_PROPERTY || n.getLocationInParent() == SuperFieldAccess.QUALIFIER_PROPERTY || n.getLocationInParent() == SuperMethodReference.QUALIFIER_PROPERTY;
    lost.add((isCall ? "m" : isOuter || up instanceof Type || up instanceof ModuleDirective || up instanceof Annotation || up instanceof TagElement || up instanceof AbstractTypeDeclaration ? "t" : up instanceof QualifiedName || up instanceof MethodInvocation call && call.getExpression() == n || up instanceof FieldAccess || up instanceof MemberRef || up instanceof MethodRef || up instanceof ThisExpression || up instanceof ExpressionMethodReference ? "a" : "v") + "\t" + name);
  }

  /** The name in "outer.new Inner()" is found in the class of outer. */
  private static boolean isInner(SimpleName n) {
    if (!(n.getParent() instanceof SimpleType up)) return false; ASTNode type = up; while (type.getParent() instanceof Type) type = type.getParent();
    return type.getParent() instanceof ClassInstanceCreation made && made.getExpression() != null && made.getType() == type && up == (type instanceof ParameterizedType p ? p.getType() : type);
  }
  /** Whether the cases of a switch are the constants of an enum that is there. */
  private static boolean isClear(SwitchCase one) {
    Expression of = one.getParent() instanceof SwitchStatement s ? s.getExpression() : one.getParent() instanceof SwitchExpression s ? s.getExpression() : null; ITypeBinding t = of == null ? null : of.resolveTypeBinding(); return t != null && !t.isRecovered();
  }

  private void type(ITypeBinding t, String name, ASTNode at) {
    if (t.isTypeVariable() || t.isLocal() || t.isPrimitive() || t.isArray() || r.unit.findDeclaringNode(t) != null && t.getDeclaringClass() == null || lookup.within(name, at) != null) return; String full = t.getQualifiedName(), in = t.getPackage() == null ? "" : t.getPackage().getName(); if (full.isEmpty()) return;
    if (isMissing(name, full) || !isSeen(t, in) && !isOfStars(t)) { lost.add("t\t" + name); return; }
    if (t.getDeclaringClass() == null && (in.equals(own) || in.equals("java.lang"))) near.add(full); else if (staticImport(name, t) instanceof String owner) members.add(owner + "." + name); else classes.add(full);
  }
  /** Whether code of this package may name a class that stands in another. One of a package that isn't open is imported all the same. */
  private boolean isSeen(ITypeBinding t, String in) { for (; t.getDeclaringClass() != null; t = t.getDeclaringClass()) if (Modifier.isPrivate(t.getModifiers()) || !in.equals(own) && !Modifier.isPublic(t.getModifiers()) && !Modifier.isProtected(t.getModifiers())) return false; return true; }
  /** Whether a class stands in one whose classes a "*" brings. */
  private boolean isOfStars(ITypeBinding t) { if (t.getDeclaringClass() == null) return false; String outer = t.getDeclaringClass().getErasure().getQualifiedName(); return imports.stream().anyMatch(i -> i.isOnDemand() && !isModule(i) && i.getName().getFullyQualifiedName().equals(outer)); }
  /** The import of a class with this name. Of several the first one counts. */
  private String firstImport(String name) { if (firsts == null) { firsts = new HashMap<>(); for (ImportDeclaration i : imports) if (!i.isStatic() && !i.isOnDemand() && !isModule(i)) firsts.putIfAbsent(last(i.getName().getFullyQualifiedName()), i.getName().getFullyQualifiedName()); } return firsts.get(name); }
  private Map<String, String> firsts;
  /** Whether an import that leads nowhere has a name: it goes before the classes that the compiler finds instead. */
  private boolean isMissing(String name, String found) { String first = firstImport(name); return first != null && !first.equals(found) && type(first) == null; }
  /** The class through which a static import brings another class. */
  private String staticImport(String name, ITypeBinding t) {
    for (ImportDeclaration i : imports) if (!i.isStatic() && !i.isOnDemand() && i.getName().getFullyQualifiedName().equals(t.getQualifiedName())) return null;
    for (ImportDeclaration i : imports) if (i.isStatic() && !i.isOnDemand() && last(i.getName().getFullyQualifiedName()).equals(name) && members(in(i.getName().getFullyQualifiedName()), name, 't').contains(t.getKey())) return in(i.getName().getFullyQualifiedName());
    for (ImportDeclaration i : imports) if (i.isStatic() && i.isOnDemand() && members(i.getName().getFullyQualifiedName(), name, 't').contains(t.getKey())) return i.getName().getFullyQualifiedName(); return null;
  }
  /** Whether the classes around a place have or inherit the members of a class. */
  private static boolean isInherited(ITypeBinding declaring, ASTNode at) {
    declaring = declaring.getErasure(); for (ASTNode up = at.getParent(); up != null; up = up.getParent()) { ITypeBinding around = around(up); if (around != null && around.getErasure().isSubTypeCompatible(declaring)) return true; } return false;
  }
  private static ITypeBinding around(ASTNode n) { return n instanceof AbstractTypeDeclaration t ? t.resolveBinding() : n instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; }
  private boolean isOwnMethod(String name, ASTNode at) { for (ASTNode up = at.getParent(); up != null; up = up.getParent()) { ITypeBinding around = around(up); if (around != null && hasMethod(around, name, false, new HashSet<>())) return true; } return false; }

  private void member(String name, ITypeBinding declaring) {
    String owner = null; for (boolean isMany : new boolean[] { false, true }) for (ImportDeclaration i : imports) {
      if (owner != null || !i.isStatic() || i.isOnDemand() != isMany) continue; String full = i.getName().getFullyQualifiedName(), in = isMany ? full : in(full); if (!isMany && !last(full).equals(name)) continue;
      ITypeBinding t = type(in); if (t != null && t.getErasure().isSubTypeCompatible(declaring.getErasure())) owner = in;
    }
    members.add((owner == null ? declaring.getErasure().getQualifiedName() : owner) + "." + name);
  }
  /** The class through which a static import brings a name that the compiler couldn't bind here. */
  private String known(String name, char kind) {
    for (boolean isMany : new boolean[] { false, true }) for (ImportDeclaration i : imports) { if (!i.isStatic() || i.isOnDemand() != isMany) continue; String full = i.getName().getFullyQualifiedName(), in = isMany ? full : in(full); if ((isMany || last(full).equals(name)) && has(in, name, kind)) return in; } return null;
  }
  /** Whether a class has a static member of a name, also from above: a type, a method, a value, or any. */
  private boolean has(String owner, String name, char kind) { return !members(owner, name, kind).isEmpty(); }
  /** The keys of these members. */
  private Set<String> members(String owner, String name, char kind) { Set<String> keys = new HashSet<>(); ITypeBinding t = type(owner); if (t != null) members(t, name, kind, keys, new HashSet<>()); return keys; }
  private static void members(ITypeBinding t, String name, char kind, Set<String> keys, Set<String> done) {
    if (!done.add(t.getKey())) return; int before = keys.size(); boolean isValue = kind == 'v' || kind == 'a', isMethod = kind == 'm' || kind == 'a';
    if (!(kind == 'm')) for (ITypeBinding one : t.getDeclaredTypes()) if (one.getName().equals(name)) keys.add(one.getErasure().getKey());
    if (isValue) for (IVariableBinding one : t.getDeclaredFields()) if (one.getName().equals(name) && isOpen(one)) keys.add(one.getKey());
    if (isMethod) for (IMethodBinding one : t.getDeclaredMethods()) if (one.getName().equals(name) && isOpen(one)) keys.add(one.getKey());
    if (keys.size() > before && kind != 'a') return;
    // Static methods of an interface belong to it alone.
    if (kind != 'm') for (ITypeBinding up : t.getInterfaces()) members(up.getErasure(), name, kind == 'a' ? 'v' : kind, keys, done); if (t.getSuperclass() != null) members(t.getSuperclass().getErasure(), name, kind, keys, done);
  }
  private static boolean isOpen(IBinding member) { return Modifier.isStatic(member.getModifiers()) && !Modifier.isPrivate(member.getModifiers()); }
  private static boolean hasMethod(ITypeBinding t, String name, boolean isAbove, Set<String> done) {
    if (!done.add(t.getKey())) return false; for (IMethodBinding one : t.getDeclaredMethods()) if (one.getName().equals(name) && !(isAbove && Modifier.isPrivate(one.getModifiers()))) return true;
    for (ITypeBinding up : t.getInterfaces()) if (hasMethod(up, name, true, done)) return true; return t.getSuperclass() != null && hasMethod(t.getSuperclass(), name, true, done);
  }

  private static final Pattern VERBATIM = Pattern.compile("\\{\\s*+@(?:code|literal|snippet)\\b(?:[^{}]++|\\{(?:[^{}]++|\\{[^{}]*+\\})*+\\})*+\\}"), TAG = Pattern.compile("(?:\\{\\s*@(?:link|linkplain|inheritDoc)|(?m:^)[ \\t]*@(?:see|throws|exception|uses|provides))\\s+([\\p{L}_$][\\p{L}\\p{N}_$.]*)?(?![\\w/])(?:#[\\w$]+\\s*\\(([^()]*)\\))?"),
    BRACKET = Pattern.compile("(?<![\\w\\\\])\\[([\\p{L}_$][\\p{L}\\p{N}_$.]*)(?:#[\\w$#]+(?:\\(([^()]*)\\))?)?\\](?![(:])"), FIRST = Pattern.compile("^\\s*([\\p{L}_$][\\p{L}\\p{N}_$]*)(\\s*\\.)?");
  /** The tree holds the documentation of declarations alone, and doesn't know every way to name a class there. */
  private void readDocs() {
    for (Object item : r.unit.getCommentList()) {
      Comment comment = (Comment) item; String text = r.text(comment); boolean isMarkdown = text.startsWith("///"); if (!isMarkdown && !comment.isDocComment()) continue;
      text = VERBATIM.matcher(isMarkdown ? text.replaceAll("(?m)^\\s*///", " ").replaceAll("`[^`\n]*`", " ") : text.replaceAll("^/\\*+|\\*/$", " ").replaceAll("(?m)^\\s*\\*+", " ")).replaceAll(" "); ASTNode at = comment.getParent() == null && comment.getAlternateRoot() != null ? NodeFinder.perform(r.unit, comment.getStartPosition(), 0) : comment; if (at == null) at = r.unit;
      for (Matcher tag = TAG.matcher(text); tag.find(); ) documented(tag.group(1), tag.group(2), at, true);
      if (isMarkdown) for (Matcher tag = BRACKET.matcher(text); tag.find(); ) documented(tag.group(1), tag.group(2), at, false);
    }
  }
  private void documented(String named, String types, ASTNode at, boolean isTag) {
    List<String> all = new ArrayList<>(); if (named != null) all.add(named); if (types != null) all.addAll(List.of(types.split(",")));
    for (String one : all) {
      Matcher first = FIRST.matcher(one); if (!first.find()) continue; String name = first.group(1); if (PRIMITIVE.contains(name) || lookup.within(name, at) != null) continue; seen.add(name);
      if (outside(name) instanceof ITypeBinding t) type(t, name, at); else if (isTag && !lookup.isPackage(name)) lost.add((first.group(2) == null ? "t" : "a") + "\t" + name);
    }
  }
  private static final Set<String> PRIMITIVE = Set.of("int", "long", "short", "byte", "char", "boolean", "float", "double", "void");

  /** In a file that doesn't parse, the tree leaves out what the compiler skipped. Every word of the text that an import can stand for keeps it. */
  private void readWords() {
    IScanner scanner = ToolFactory.createScanner(false, false, false, String.valueOf(Math.max(9, r.level))); scanner.setSource(r.text.toCharArray()); int from = imports.isEmpty() ? r.unit.getPackage() == null ? 0 : Code.end(r.unit.getPackage()) : Code.end(imports.getLast()); scanner.resetTo(from, r.text.length() - 1);
    String word = null; boolean isBehindDot = false;
    while (true) {
      int token; try { token = scanner.getNextToken(); } catch (InvalidInputException e) { continue; }
      if (word != null) { word(word, token == ITerminalSymbols.TokenNameLPAREN ? 'm' : 'a'); word = null; }
      if (token == ITerminalSymbols.TokenNameEOF) return; if (token == ITerminalSymbols.TokenNameIdentifier && !isBehindDot) word = new String(scanner.getCurrentTokenSource()); isBehindDot = token == ITerminalSymbols.TokenNameDOT || token == ITerminalSymbols.TokenNameCOLON_COLON;
    }
  }
  /** The class that a name means for the whole file. */
  private ITypeBinding outside(String name) { String id = lookup.outside(name); return id == null || id.isEmpty() || id.equals(Lookup.OTHER) ? null : type(id.replace('$', '.')); }
  /** What the compiler doesn't find through the imports with "*": a class that a module has as well, for it takes both for the same, and one of a package that isn't open. */
  private ITypeBinding ofStars(String name) {
    List<ITypeBinding> open = new ArrayList<>(), others = new ArrayList<>();
    for (ImportDeclaration i : imports) if (i.isOnDemand() && !i.isStatic() && !isModule(i) && type(i.getName().getFullyQualifiedName() + "." + name) instanceof ITypeBinding t) (Modifier.isPublic(t.getModifiers()) ? open : others).add(t);
    List<ITypeBinding> found = open.isEmpty() ? others : open; return found.stream().map(ITypeBinding::getKey).distinct().count() == 1 ? found.get(0) : null;
  }
  private void word(String name, char kind) {
    if (!seen.add(name)) return; if (known(name, kind) instanceof String owner) members.add(owner + "." + name);
    if (outside(name) instanceof ITypeBinding t && !isMissing(name, t.getQualifiedName())) { String in = t.getPackage() == null ? "" : t.getPackage().getName(); (t.getDeclaringClass() == null && (in.equals(own) || in.equals("java.lang")) ? near : classes).add(t.getQualifiedName()); }
    else for (ImportDeclaration i : imports) if (!i.isOnDemand() && !isModule(i) && last(i.getName().getFullyQualifiedName()).equals(name)) lost.add((i.isStatic() ? kind : 't') + "\t" + name);
  }

  private static void held(List<String> lines, String home, Map<String, Set<String>> names, java.util.function.Function<String, Set<String>> find) {
    String all = String.join("\t", names.entrySet().stream().filter(one -> !one.getValue().containsAll(find.apply(one.getKey()))).map(Map.Entry::getKey).toList()); if (!all.isEmpty()) lines.add("holds\t" + home + "\t" + all);
  }
  private List<String> lines() {
    List<String> lines = new ArrayList<>(); for (String name : classes) lines.add("class\t" + name); for (String name : members) lines.add("member\t" + name); for (String name : near) lines.add("near\t" + name); for (String name : lost) lines.add("lost\t" + name);
    TreeMap<Integer, ImportDeclaration> places = new TreeMap<>(); for (ImportDeclaration i : imports) places.put(i.getStartPosition(), i);
    for (IProblem p : r.unit.getProblems()) if (p.isError() && places.floorEntry(p.getSourceStart()) instanceof Map.Entry<Integer, ImportDeclaration> i && p.getSourceEnd() < Code.end(i.getValue()) && (i.getValue().isStatic() && !i.getValue().isOnDemand() || isModule(i.getValue()) || type(i.getValue().getName().getFullyQualifiedName()) == null)) lines.add("unknown\t" + i.getValue().getName().getFullyQualifiedName());
    // What each name means here: the same thing seen through another class is no other thing.
    Map<String, Set<String>> names = new TreeMap<>(), statics = new TreeMap<>(); Set<String> homes = new TreeSet<>(List.of(own, "java.lang")), owners = new TreeSet<>();
    for (ImportDeclaration i : imports) if (i.isOnDemand() && !isModule(i)) { homes.add(i.getName().getFullyQualifiedName()); if (i.isStatic()) owners.add(i.getName().getFullyQualifiedName()); }
    for (Collection<String> all : List.of(classes, near, members)) for (String full : all) { if (type(full) instanceof ITypeBinding t) names.computeIfAbsent(last(full), name -> new HashSet<>()).add(t.getKey()); if (all != near) homes.add(in(full)); }
    for (String full : members) { owners.add(in(full)); statics.computeIfAbsent(last(full), name -> new HashSet<>()).addAll(members(in(full), last(full), 'a')); }
    // A class that was just imported may stand nowhere yet, and its line can become one with those of its package.
    for (ImportDeclaration i : imports) if (!i.isOnDemand() && !isModule(i)) {
      String full = i.getName().getFullyQualifiedName(), name = last(full); if (i.isStatic()) { owners.add(in(full)); statics.computeIfAbsent(name, key -> new HashSet<>()).addAll(members(in(full), name, 'a')); }
      // Of a class that nobody knows, whatever else has its name is something else.
      else { homes.add(in(full)); Set<String> keys = names.computeIfAbsent(name, key -> new HashSet<>()); if (full.equals(firstImport(name)) && type(full) instanceof ITypeBinding t) keys.add(t.getKey()); }
    }
    for (String home : homes) held(lines, "class\t" + home, names, name -> type(home) != null ? members(home, name, 't') : type(home.isEmpty() ? name : home + "." + name) instanceof ITypeBinding t ? Set.of(t.getKey()) : Set.of());
    if (!statics.isEmpty()) for (String home : homes) if (type(home) != null) owners.add(home);
    for (String owner : owners) held(lines, "static\t" + owner, statics, name -> members(owner, name, 'a'));
    Set<String> modules = new TreeSet<>(); for (ImportDeclaration i : imports) if (isModule(i)) modules.add(i.getName().getFullyQualifiedName()); for (String module : modules) if (modules.stream().anyMatch(other -> lookup.isHanded(module, other))) lines.add("spare\t" + module); for (Object item : r.unit.types()) if (item instanceof ImplicitTypeDeclaration) { modules.add("java.base"); lines.add("implicit\tjava.base"); }
    for (String module : modules) lines.add("module\t" + module + String.join("", lookup.brought(module, names.keySet()).stream().map(name -> "\t" + name).toList())); return lines;
  }
}
