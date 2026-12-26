import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.eclipse.jdt.core.dom.*;

/** The import lines of a file, and what becomes of them when a fix names more classes. */
final class Imports {
  /** So many classes of one package come with one line. */
  private static final int MANY = 5;
  /** node: where the line stands, null for a new one. */
  private static final class Line { final String name; ImportDeclaration node; boolean gone, taken; Line(String name, ImportDeclaration node) { this.name = name; this.node = node; } }

  private final Report r; private final String own; private final List<ImportDeclaration> all = new ArrayList<>(); private final Map<Set<String>, List<Report.Edit>> made = new HashMap<>(); private Map<String, Set<String>> used;
  Imports(Report report) { r = report; own = r.unit.getPackage() == null ? "" : r.unit.getPackage().getName().getFullyQualifiedName(); for (Object item : r.unit.imports()) all.add((ImportDeclaration) item); }

  private static String in(String full) { return full.substring(0, Math.max(0, full.lastIndexOf('.'))); }
  private static String last(String full) { return full.substring(full.lastIndexOf('.') + 1); }
  private static String name(ImportDeclaration i) { return i.getName().getFullyQualifiedName() + (i.isOnDemand() ? ".*" : ""); }
  private static boolean isClass(ImportDeclaration i) { return !i.isStatic() && !Modifier.isModule(i.getModifiers()); }
  private boolean isThere(String name) { return all.stream().anyMatch(i -> isClass(i) && name(i).equals(name)); }

  /** Whether code at a place can write a class by its short name, with a new import where it needs one. Where the name stands for another class, only the whole name is right. */
  boolean isShort(String full, int at) {
    String name = last(full); ASTNode node = NodeFinder.perform(r.unit, Math.min(at, r.unit.getLength()), 0); if (node != null && r.lookup().within(name, node) instanceof String near) return near.equals(full);
    if (isThere(full)) return true; if (used().getOrDefault(name, Set.of()).stream().anyMatch(id -> !id.equals(full)) || all.stream().anyMatch(i -> isClass(i) && !i.isOnDemand() && last(name(i)).equals(name))) return false;
    // An import wins over the classes of the package and those of java.lang.
    String means = r.lookup().outside(name); if (means == null || means.isEmpty() || means.equals(Lookup.OTHER) || means.equals(full) || in(means).equals("java.lang")) return true;
    return in(means).equals(own) && r.unit.types().stream().noneMatch(t -> ((AbstractTypeDeclaration) t).getName().getIdentifier().equals(name));
  }
  private boolean isMissing(String full) {
    String means = r.lookup().outside(last(full)), in = in(full); if (full.equals(means) || isThere(full)) return false;
    return means != null && !means.equals(Lookup.OTHER) || !in.equals(own) && !in.equals("java.lang") && !isThere(in + ".*");
  }
  /** The classes that the short names of the file stand for. */
  private Map<String, Set<String>> used() {
    if (used != null) return used; used = new HashMap<>();
    r.unit.accept(new ASTVisitor(true) {
      @Override public boolean visit(ImportDeclaration n) { return false; }
      @Override public boolean visit(SimpleName n) { if (!n.isDeclaration() && !(n.getParent() instanceof QualifiedName q && q.getName() == n) && n.resolveBinding() instanceof ITypeBinding t && !t.isTypeVariable() && !t.isRecovered()) used.computeIfAbsent(n.getIdentifier(), name -> new HashSet<>()).add(Lookup.id(t)); return false; }
    });
    return used;
  }

  /** The edits that import some classes, as far as the file doesn't know them. */
  List<Report.Edit> with(Set<String> wanted) { Set<String> key = Set.copyOf(wanted); List<Report.Edit> known = made.get(key); if (known == null) made.put(key, known = edits(key)); return known; }
  private List<Report.Edit> edits(Set<String> wanted) {
    List<Line> now = new ArrayList<>(); for (ImportDeclaration i : all) now.add(new Line(name(i), i)); Set<String> more = new TreeSet<>(); for (String full : wanted) if (isMissing(full)) more.add(full); if (more.isEmpty()) return List.of();
    Set<String> joined = new HashSet<>();
    for (String in : more.stream().map(Imports::in).distinct().toList()) {
      List<Line> old = now.stream().filter(line -> isClass(line.node) && !line.node.isOnDemand() && in(line.name).equals(in)).toList(); Set<String> names = new HashSet<>(); for (Line line : old) names.add(line.name); for (String full : more) if (in(full).equals(in)) names.add(full);
      // A class of the package would win over the common line.
      if (names.size() < MANY || isThere(in + ".*") || r.lookup().isKnown(in) || names.stream().anyMatch(full -> r.lookup().isKnown(own.isEmpty() ? last(full) : own + "." + last(full)))) continue;
      for (Line line : old) line.gone = true; more.removeAll(names); more.add(in + ".*"); joined.addAll(names);
    }
    if (!joined.isEmpty()) clear(now, more, joined); for (String name : more) insert(now, new Line(name, null)); return edits(now);
  }
  /** Names that two common lines know keep a line of their own. */
  private void clear(List<Line> now, Set<String> more, Set<String> joined) {
    Set<String> open = new HashSet<>(Set.of("java.lang")), named = new HashSet<>(joined); for (Line line : now) if (isClass(line.node) && line.node.isOnDemand()) open.add(in(line.name)); for (String name : more) if (name.endsWith(".*")) open.add(in(name));
    for (Set<String> ids : used().values()) for (String id : ids) if (open.contains(in(id)) && !id.contains("$")) named.add(id);
    for (String full : named) if (now.stream().noneMatch(line -> !line.gone && line.name.equals(full)) && open.stream().anyMatch(in -> !in.equals(in(full)) && r.lookup().isOpen(in + "." + last(full)))) more.add(full);
  }

  // ---- the place of a line
  /** Other packages come first, then javax and java, then what is static. */
  private static int group(Line line) { return line.node == null || isClass(line.node) ? line.name.startsWith("java.") ? 2 : line.name.startsWith("javax.") ? 1 : 0 : line.node.isStatic() ? 3 : -1; }
  /** Whether a blank line stands between two lines. */
  private static boolean isApart(Line a, Line b) { return a != null && b != null && group(a) != group(b) && !(Math.min(group(a), group(b)) == 1 && Math.max(group(a), group(b)) == 2); }
  /** In the order of the alphabet, as far as the lines there have one. A common line takes the place of the first one it stands for. */
  private static void insert(List<Line> now, Line line) {
    boolean isMany = line.name.endsWith(".*"); int at = -1, own = group(line); for (int i = 0; i < now.size(); i++) { Line other = now.get(i); if (other.gone && !isMany) continue; if (group(other) == own && other.name.compareTo(line.name) > 0) { at = i - 1; break; } if (group(other) <= own && (at < 0 || group(now.get(at)) != own || group(other) == own)) at = i; }
    now.add(++at, line); if (isMany && at + 1 < now.size() && now.get(at + 1).gone) { line.node = now.get(at + 1).node; now.get(at + 1).taken = true; }
  }
  private List<Report.Edit> edits(List<Line> now) {
    List<Report.Edit> edits = new ArrayList<>(); List<Line> run = new ArrayList<>(); Line before = null;
    for (Line line : now) {
      if (line.gone) { if (!line.taken) edits.add(without(line.node)); continue; } if (line.node == null) { run.add(line); continue; }
      if (!name(line.node).equals(line.name)) edits.add(new Report.Edit(line.node.getStartPosition(), Code.end(line.node), "import " + line.name + ";")); put(edits, run, before, line); run.clear(); before = line;
    }
    put(edits, run, before, null); return edits;
  }
  private void put(List<Report.Edit> edits, List<Line> run, Line before, Line after) {
    if (run.isEmpty()) return; String end = r.text.contains("\r\n") ? "\r\n" : "\n"; StringBuilder text = new StringBuilder(); Line first = run.get(0), last = first;
    for (Line line : run) { if (line != first) text.append(end).append(isApart(last, line) ? end : ""); text.append("import ").append(line.name).append(";"); last = line; }
    ASTNode above = before != null ? before.node : r.unit.getPackage(); boolean isBlank = before != null && after != null && r.text(Code.end(before.node), after.node.getStartPosition()).matches("(?s).*\\n[ \\t\\r]*\\n.*");
    if (after != null && (before == null || !isApart(last, after))) { int at = after.node.getStartPosition(); edits.add(new Report.Edit(at, at, (isApart(before, first) && !isBlank ? end : "") + text + end + (isApart(last, after) ? end : ""))); return; }
    if (above == null) { edits.add(new Report.Edit(0, 0, text + end + end)); return; } int at = behind(above), to = at;
    // Behind the last one stands a blank line, also where the class came at once.
    String tail = isApart(last, after) && !isBlank ? end : ""; if (after == null) { int from = all.isEmpty() ? at : Math.max(at, behind(all.get(all.size() - 1))), next = from, lines = 0; while (next < r.text.length() && Character.isWhitespace(r.text.charAt(next))) if (r.text.charAt(next++) == '\n') lines++; if (lines == 0 && from == at) to = next; tail = next == r.text.length() ? "" : end.repeat(Math.max(0, 2 - lines)); }
    edits.add(new Report.Edit(at, to, end + (before == null || isApart(before, first) ? end : "") + text + tail));
  }
  /** Behind a line, with the comment at its end. */
  private int behind(ASTNode n) { int end = Code.end(n), to = r.text.indexOf('\n', end); if (to < 0) to = r.text.length(); String rest = r.text(end, to).strip(); return rest.startsWith("//") || rest.startsWith("/*") && rest.indexOf("*/") == rest.length() - 2 ? end + r.text(end, to).stripTrailing().length() : end; }
  /** An import with its line. A comment behind it stays. */
  private Report.Edit without(ImportDeclaration n) {
    int from = n.getStartPosition(), to = Code.end(n), line = r.text.lastIndexOf('\n', from - 1) + 1; while (to < r.text.length() && " \t\r".indexOf(r.text.charAt(to)) >= 0) to++;
    return r.text(line, from).isBlank() && (to == r.text.length() || r.text.charAt(to) == '\n') ? new Report.Edit(line, Math.min(r.text.length(), to + 1), "") : new Report.Edit(from, Code.end(n), "");
  }
}
