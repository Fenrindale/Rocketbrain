import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** The problems of one file. */
final class Report {
  record Edit(int start, int end, String text) {}
  static final class Problem {
    private Report report; final String id, message; int start, end; String title, unless, caught; final List<Edit> edits = new ArrayList<>(); private final Set<String> named = new LinkedHashSet<>(); private List<Edit> imports = List.of(); boolean error, syntax, offered, more; Problem next;
    Problem(Report report, String id, int start, int end, String message) { this.report = report; this.id = id; this.start = start; this.end = end; this.message = message; }
    Problem fix(String name, int from, int to, String text) { if (text == null) return this; title = name; edits.add(new Edit(from, to, shortened(text, from))); return this; }
    Problem fix(String name, ASTNode node, String text) { return fix(name, node.getStartPosition(), Code.end(node), text); }
    /** Another way to fix the same problem: the edits that follow belong to it. */
    Problem other() { return next = new Problem(report, id, start, end, message); }
    /** Nothing is shown at the place: Alt+Enter only offers the fix. */
    Problem offered() { offered = true; return this; }
    /** Says something else than another problem of the same inspection that may stand at this place: both are shown. */
    Problem more() { more = true; return this; }
    /** Only counts when no file of the project overrides this method. caught: and none that calls it catches this exception. */
    Problem unless(IMethodBinding method) { unless = Usage.key(method); return this; }
    /** Lets go of the file, for a problem that waits until all others are read. */
    void loosen() { for (Problem one = this; one != null; one = one.next) one.report = null; }
    /** "~java.util.Objects" is written as "Objects", with an import where the file has none. */
    private String shortened(String text, int at) {
      java.util.regex.Matcher named = NAMED.matcher(text); StringBuilder out = new StringBuilder();
      // "~this.MASK" can stand in the code itself.
      while (named.find()) { String full = named.group(1); if (report.text.contains(named.group())) continue; boolean isShort = report.imports().isShort(full, at); if (isShort) known(full); named.appendReplacement(out, java.util.regex.Matcher.quoteReplacement(isShort ? full.substring(full.lastIndexOf('.') + 1) : full)); }
      return named.appendTail(out).toString();
    }
    /** An import for a class whose name stands in the code already. */
    Problem imports(String name, String full) { title = name; known(full); return this; }
    /** The lines depend on all classes that the fix needs, so they are made anew with each. */
    private void known(String full) { if (!edits.containsAll(imports)) named.clear(); else edits.removeAll(imports); named.add(full); edits.addAll(imports = report.imports().with(named)); }
  }
  private static final java.util.regex.Pattern NAMED = java.util.regex.Pattern.compile("~((?:[a-z_]\\w*\\.)+[A-Z]\\w*)");
  /** A block that moves to the line where another node begins. */
  String moved(ASTNode block, ASTNode to) {
    int from = indent(block), wanted = indent(to); String[] lines = text(block).split("(?<=\n)"); StringBuilder out = new StringBuilder(lines[0]);
    for (int i = 1; i < lines.length; i++) { int at = 0; while (at < from - wanted && at < lines[i].length() && (lines[i].charAt(at) == ' ' || lines[i].charAt(at) == '\t')) at++; out.append(lines[i].substring(at)); } return out.toString();
  }
  /** A line break, with the indentation of the line a place stands in. */
  String line(int place) { int from = text.lastIndexOf('\n', place - 1) + 1, to = from; while (to < text.length() && (text.charAt(to) == ' ' || text.charAt(to) == '\t')) to++; return (text.contains("\r\n") ? "\r\n" : "\n") + text.substring(from, to); }
  private int indent(ASTNode n) { int line = unit.getPosition(unit.getLineNumber(n.getStartPosition()), 0), at = line; while (at < text.length() && (text.charAt(at) == ' ' || text.charAt(at) == '\t')) at++; return at - line; }
  // The names that keep an inspection quiet beside its own, and those whose own name does nothing.
  private static final Map<String, List<String>> ALSO = Map.ofEntries(Map.entry("UNCHECKED_WARNING", List.of("unchecked")), Map.entry("Deprecation", List.of("deprecation")), Map.entry("MarkedForRemoval", List.of("removal")),
    Map.entry("RawUseOfParameterizedType", List.of("rawtypes")), Map.entry("FallthruInSwitchStatement", List.of("fallthrough")), Map.entry("SerializableHasSerialVersionUIDField", List.of("serial")), Map.entry("DataFlowIssue", List.of("ConstantConditions", "null")),
    Map.entry("ConstantValue", List.of("ConstantConditions")), Map.entry("FinallyBlockCannotCompleteNormally", List.of("finally")),
    Map.entry("AutoCloseableResource", List.of("resource")), Map.entry("AutoBoxing", List.of("boxing")), Map.entry("HardCodedStringLiteral", List.of("nls")), Map.entry("MissingJavadoc", List.of("JavaDoc")), Map.entry("JavadocDeclaration", List.of("javadoc", "JavaDoc")),
    Map.entry("ExtendsObject", List.of("ClassExplicitlyExtendsObject")), Map.entry("TypeParameterExtendsObject", List.of("TypeParameterExplicitlyExtendsObject")), Map.entry("EmptyInitializer", List.of("EmptyClassInitializer")), Map.entry("OctalLiteral", List.of("OctalInteger")),
    Map.entry("LongLiteralsEndingWithLowercaseL", List.of("LongLiteralEndingWithLowercaseL")), Map.entry("SerialVersionUIDNotStaticFinal", List.of("SerialVersionUIDWithWrongSignature")), Map.entry("NonSerializableWithSerialVersionUIDField", List.of("NonSerializableClassWithSerialVersionUID")));
  private static final Set<String> RENAMED = Set.of("Deprecation", "AutoCloseableResource", "ExtendsObject", "LongLiteralsEndingWithLowercaseL");

  /** Where the file is, and the package that its folder stands for: null when nobody knows. */
  java.nio.file.Path path; String expected;
  /** Whether a text is a key of a ".properties" file that this file can see. */
  java.util.function.Predicate<String> isKey = text -> false;
  /** What the tab Imports of the code style says, as far as it isn't usual (ImportTable). */
  Map<String, String> importStyle = Map.of();
  final CompilationUnit unit; final String text; final int level; final List<Problem> found = new ArrayList<>();
  private final Set<String> on; private Imports imports; private Lookup lookup; private final Map<Integer, Set<String>> silenced = new HashMap<>();

  Report(CompilationUnit unit, String text, int level, Set<String> on) {
    this.unit = unit; this.text = text; this.level = level; this.on = on;
    for (Object item : unit.getCommentList()) {
      if (!(item instanceof LineComment comment)) continue;
      String words = text(comment).substring(2).strip(); if (!words.startsWith("noinspection ")) continue;
      // Behind a statement on its line the comment belongs to that one.
      String before = text(text.lastIndexOf('\n', comment.getStartPosition()) + 1, comment.getStartPosition()).strip(); if (before.isEmpty() || before.matches("(?s).*[{:>]")) silenced.put(Code.end(comment), words(words.substring(13)));
    }
  }
  Imports imports() { if (imports == null) imports = new Imports(this); return imports; }
  Lookup lookup() { if (lookup == null) lookup = new Lookup(unit); return lookup; }
  /** The value of an option that is no tick, "Inspection.option": what the profile says, or the usual one. */
  String value(String option, String usual) { return value(on, option, usual); }
  int number(String option, int usual) { return number(on, option, usual); }
  static String value(Set<String> on, String option, String usual) { for (String one : on) if (one.length() > option.length() && one.startsWith(option) && one.charAt(option.length()) == '=') return one.substring(option.length() + 1); return usual; }
  static int number(Set<String> on, String option, int usual) { try { return Integer.parseInt(value(on, option, String.valueOf(usual)).strip()); } catch (NumberFormatException e) { return usual; } }
  boolean on(String... ids) { for (String id : ids) if (on.contains(id)) return true; return false; }
  String text(ASTNode node) { return text(node.getStartPosition(), Code.end(node)); }
  String text(int from, int to) { int start = Math.min(text.length(), Math.max(0, from)); return text.substring(start, Math.min(text.length(), Math.max(start, to))); }
  /** Whether a tool such as Lombok made the declaration around a node: its name doesn't stand where it says. */
  boolean isMade(ASTNode node) {
    for (ASTNode up = node; up != null; up = up.getParent()) { SimpleName name = up instanceof MethodDeclaration m ? m.getName() : up instanceof AbstractTypeDeclaration t ? t.getName() : up instanceof VariableDeclaration v ? v.getName() : null; if (name != null && !text.startsWith(name.getIdentifier(), Math.max(0, name.getStartPosition())) && !(name.getIdentifier().startsWith("$") || text(name).contains("\\u"))) return true; }
    return false;
  }
  Problem add(String id, ASTNode at, String message) { if (isMade(at)) return new Problem(this, id, 0, 0, message); return add(id, at.getStartPosition(), Code.end(at), message); }
  Problem add(String id, int start, int end, String message) { Problem problem = new Problem(this, id, start, end, message); if (on.contains(id)) found.add(problem); return problem; }

  /** Whether an annotation, a "noinspection" comment in front of the statement or that tag in the Javadoc of a declaration keeps the inspection quiet at a place. */
  boolean isQuiet(String id, int start, int end) {
    ASTNode node = NodeFinder.perform(unit, start, Math.max(0, end - start)); boolean isInside = false;
    for (; node != null; node = node.getParent()) {
      if (node instanceof BodyDeclaration && isMade(node)) continue; List<?> modifiers = node instanceof BodyDeclaration b ? b.modifiers() : node instanceof VariableDeclarationStatement v ? v.modifiers() : node instanceof SingleVariableDeclaration s ? s.modifiers() : List.of();
      for (Object item : modifiers) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("SuppressWarnings") && names(a).stream().anyMatch(name -> name.equals("all") || isFor(name, id))) return true;
      if (node instanceof BodyDeclaration d && d.getJavadoc() != null) for (Object item : d.getJavadoc().tags()) if (item instanceof TagElement tag && "@noinspection".equals(tag.getTagName()) && words(text(tag).substring(13)).stream().anyMatch(name -> isFor(name, id))) return true;
      // Only the innermost statement counts, not one around it.
      if (!isInside && node instanceof Statement && !isBody(node)) { isInside = true; int before = node.getStartPosition(); while (before > 0 && Character.isWhitespace(text.charAt(before - 1))) before--; if (silenced.getOrDefault(before, Set.of()).stream().anyMatch(name -> isFor(name, id))) return true; }
    }
    return false;
  }
  private static boolean isBody(ASTNode n) { return n instanceof Block && (n.getParent() instanceof BodyDeclaration || n.getParent() instanceof LambdaExpression || n.getParent() instanceof TryStatement || n.getParent() instanceof CatchClause || n.getParent() instanceof SynchronizedStatement); }
  private static Set<String> words(String text) { return new HashSet<>(List.of(text.strip().split("[,\\s]+"))); }
  private static boolean isFor(String name, String id) { return name.equals("ALL") || name.equals(id) && !RENAMED.contains(id) || ALSO.getOrDefault(id, List.of()).contains(name); }
  private static List<String> names(Annotation a) {
    Expression value = a instanceof SingleMemberAnnotation s ? s.getValue() : null;
    if (a instanceof NormalAnnotation n) for (Object pair : n.values()) if (((MemberValuePair) pair).getName().getIdentifier().equals("value")) value = ((MemberValuePair) pair).getValue();
    List<String> found = new ArrayList<>(); List<?> items = value instanceof ArrayInitializer array ? array.expressions() : value == null ? List.of() : List.of(value);
    for (Object item : items) { String name = item instanceof StringLiteral s ? s.getLiteralValue() : Code.string((Expression) item); if (name != null) found.add(name); }
    return found;
  }
}
