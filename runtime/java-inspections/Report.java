import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** The problems of one file. */
final class Report {
  record Edit(int start, int end, String text) {}
  static final class Problem {
    private final Report report; final String id, message; int start, end; String title; final List<Edit> edits = new ArrayList<>(); boolean error, syntax, offered; Problem next;
    Problem(Report report, String id, int start, int end, String message) { this.report = report; this.id = id; this.start = start; this.end = end; this.message = message; }
    Problem fix(String name, int from, int to, String text) { if (text == null) return this; title = name; edits.add(new Edit(from, to, shortened(text))); return this; }
    Problem fix(String name, ASTNode node, String text) { return fix(name, node.getStartPosition(), Code.end(node), text); }
    /** Another way to fix the same problem: the edits that follow belong to it. */
    Problem other() { return next = new Problem(report, id, start, end, message); }
    /** Nothing is shown at the place: Alt+Enter only offers the fix. */
    Problem offered() { offered = true; return this; }
    /** "~java.util.Objects" is written as "Objects", with an import where the file has none. */
    private String shortened(String text) {
      java.util.regex.Matcher named = NAMED.matcher(text); StringBuilder out = new StringBuilder();
      while (named.find()) { String full = named.group(1), simple = full.substring(full.lastIndexOf('.') + 1); Edit edit = report.imported(full, simple); if (edit != null && edit.start() >= 0 && !edits.contains(edit)) edits.add(edit); named.appendReplacement(out, edit != null && edit.start() < 0 ? full : simple); }
      return named.appendTail(out).toString();
    }
  }
  private static final java.util.regex.Pattern NAMED = java.util.regex.Pattern.compile("~((?:[a-z_]\\w*\\.)+[A-Z]\\w*)");
  /** The edit that imports a class: none when its short name is known, one before the start when the name already means another class. */
  private Edit imported(String full, String simple) {
    String in = full.substring(0, full.lastIndexOf('.')); if (unit.getPackage() != null && unit.getPackage().getName().getFullyQualifiedName().equals(in)) return null; ImportDeclaration before = null, first = null;
    for (Object item : unit.imports()) { ImportDeclaration i = (ImportDeclaration) item; if (i.isStatic()) continue; String name = i.getName().getFullyQualifiedName(); if (name.equals(full) || i.isOnDemand() && name.equals(in)) return null; if (!i.isOnDemand() && name.endsWith("." + simple)) return new Edit(-1, -1, ""); if (first == null) first = i; if (name.compareTo(full) < 0) before = i; }
    for (Object item : unit.types()) if (((AbstractTypeDeclaration) item).getName().getIdentifier().equals(simple)) return new Edit(-1, -1, "");
    String end = text.contains("\r\n") ? "\r\n" : "\n", line = "import " + full + ";"; if (before != null) return new Edit(Code.end(before), Code.end(before), end + line); if (first != null) return new Edit(first.getStartPosition(), first.getStartPosition(), line + end);
    return unit.getPackage() == null ? new Edit(0, 0, line + end + end) : new Edit(Code.end(unit.getPackage()), Code.end(unit.getPackage()), end + end + line);
  }
  /** A block that moves to the line where another node begins. */
  String moved(ASTNode block, ASTNode to) {
    int from = indent(block), wanted = indent(to); String[] lines = text(block).split("(?<=\n)"); StringBuilder out = new StringBuilder(lines[0]);
    for (int i = 1; i < lines.length; i++) { int at = 0; while (at < from - wanted && at < lines[i].length() && (lines[i].charAt(at) == ' ' || lines[i].charAt(at) == '\t')) at++; out.append(lines[i].substring(at)); } return out.toString();
  }
  /** A line break, with the indentation of the line a place stands in. */
  String line(int place) { int from = text.lastIndexOf('\n', place - 1) + 1, to = from; while (to < text.length() && (text.charAt(to) == ' ' || text.charAt(to) == '\t')) to++; return (text.contains("\r\n") ? "\r\n" : "\n") + text.substring(from, to); }
  private int indent(ASTNode n) { int line = unit.getPosition(unit.getLineNumber(n.getStartPosition()), 0), at = line; while (at < text.length() && (text.charAt(at) == ' ' || text.charAt(at) == '\t')) at++; return at - line; }
  // The names that stand in @SuppressWarnings for an inspection, where they differ from its own.
  private static final Map<String, List<String>> ALSO = Map.ofEntries(Map.entry("UNCHECKED_WARNING", List.of("unchecked")), Map.entry("Deprecation", List.of("deprecation")), Map.entry("MarkedForRemoval", List.of("removal")),
    Map.entry("RawUseOfParameterizedType", List.of("rawtypes")), Map.entry("FallthruInSwitchStatement", List.of("fallthrough")), Map.entry("SerializableHasSerialVersionUIDField", List.of("serial")), Map.entry("DataFlowIssue", List.of("ConstantConditions", "null")),
    Map.entry("ConstantValue", List.of("ConstantConditions")), Map.entry("FinallyBlockCannotCompleteNormally", List.of("finally")));

  final CompilationUnit unit; final String text; final int level; final List<Problem> found = new ArrayList<>();
  private final Set<String> on; private final Map<Integer, Set<String>> silenced = new HashMap<>();

  Report(CompilationUnit unit, String text, int level, Set<String> on) {
    this.unit = unit; this.text = text; this.level = level; this.on = on;
    for (Object item : unit.getCommentList()) {
      if (!(item instanceof LineComment comment)) continue;
      String words = text(comment).substring(2).strip(); if (!words.startsWith("noinspection ")) continue;
      Set<String> names = new HashSet<>(); for (String name : words.substring(13).split("[,\\s]+")) names.add(name); silenced.put(unit.getLineNumber(comment.getStartPosition()), names);
    }
  }
  boolean on(String... ids) { for (String id : ids) if (on.contains(id)) return true; return false; }
  String text(ASTNode node) { return text(node.getStartPosition(), Code.end(node)); }
  String text(int from, int to) { return text.substring(Math.max(0, from), Math.min(text.length(), Math.max(from, to))); }
  /** Whether a tool such as Lombok made the declaration around a node: its name doesn't stand where it says. */
  boolean isMade(ASTNode node) {
    for (ASTNode up = node; up != null; up = up.getParent()) { SimpleName name = up instanceof MethodDeclaration m ? m.getName() : up instanceof AbstractTypeDeclaration t ? t.getName() : up instanceof VariableDeclaration v ? v.getName() : null; if (name != null && !text.startsWith(name.getIdentifier(), Math.max(0, name.getStartPosition())) && !(name.getIdentifier().startsWith("$") || text(name).contains("\\u"))) return true; }
    return false;
  }
  Problem add(String id, ASTNode at, String message) { if (isMade(at)) return new Problem(this, id, 0, 0, message); return add(id, at.getStartPosition(), Code.end(at), message); }
  Problem add(String id, int start, int end, String message) { Problem problem = new Problem(this, id, start, end, message); if (on.contains(id)) found.add(problem); return problem; }

  /** Whether an annotation or a "noinspection" comment above a place keeps the inspection quiet there. */
  boolean isQuiet(String id, int start, int end) {
    ASTNode node = NodeFinder.perform(unit, start, Math.max(0, end - start));
    for (; node != null; node = node.getParent()) {
      if (node instanceof BodyDeclaration && isMade(node)) continue; List<?> modifiers = node instanceof BodyDeclaration b ? b.modifiers() : node instanceof VariableDeclarationStatement v ? v.modifiers() : node instanceof SingleVariableDeclaration s ? s.modifiers() : List.of();
      for (Object item : modifiers) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("SuppressWarnings") && names(a).stream().anyMatch(name -> isFor(name, id))) return true;
      if (node instanceof Statement || node instanceof BodyDeclaration) {
        int first = node instanceof BodyDeclaration b && b.getJavadoc() != null ? Code.end(b.getJavadoc()) : node.getStartPosition();
        for (int at : new int[] { unit.getLineNumber(node.getStartPosition()) - 1, unit.getLineNumber(first) - 1 }) if (silenced.getOrDefault(at, Set.of()).stream().anyMatch(name -> isFor(name, id))) return true;
      }
    }
    return false;
  }
  private static boolean isFor(String name, String id) { return name.equals("ALL") || name.equals("all") || name.equals(id) || ALSO.getOrDefault(id, List.of()).contains(name); }
  private static List<String> names(Annotation a) {
    Expression value = a instanceof SingleMemberAnnotation s ? s.getValue() : null;
    if (a instanceof NormalAnnotation n) for (Object pair : n.values()) if (((MemberValuePair) pair).getName().getIdentifier().equals("value")) value = ((MemberValuePair) pair).getValue();
    List<String> found = new ArrayList<>(); List<?> items = value instanceof ArrayInitializer array ? array.expressions() : value == null ? List.of() : List.of(value);
    for (Object item : items) { String name = item instanceof StringLiteral s ? s.getLiteralValue() : Code.string((Expression) item); if (name != null) found.add(name); }
    return found;
  }
}
