import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The table of import groups, and the blank lines between them. What stands in the table is written in src/java/code-style.js, and read there and in import-layout.js the same way. */
final class Imports {
  /** One row of the table: the imports of a package, with those below it (isDeep) or without; an empty name: all others. */
  record Row(String name, boolean isStatic, boolean isModule, boolean isDeep, boolean isBlank) {}
  private static final Pattern ROW = Pattern.compile("(?:(static|module) )?(?:([\\p{L}\\p{N}_$.]+)\\.)?\\*(\\*)?");

  private final String text; private final Style style; private final List<Row> rows = new ArrayList<>();
  Imports(String text, Style style) {
    this.text = text; this.style = style;
    for (String row : style.IMPORT_LAYOUT_TABLE.split("\\|", -1)) {
      if (row.isBlank()) { rows.add(new Row("", false, false, false, true)); continue; }
      Matcher found = ROW.matcher(row.strip()); if (found.matches()) rows.add(new Row(found.group(2) == null ? "" : found.group(2), "static".equals(found.group(1)), "module".equals(found.group(1)), found.group(3) != null, false));
    }
    if (rows.stream().noneMatch(Row::isModule)) rows.add(0, new Row("", false, true, false, false));
  }

  /** The row that an import belongs to: the longest name that fits, -1 without one. */
  int row(Node n) {
    boolean isStatic = n.kind == Kind.IMPORT_STATIC_STATEMENT && style.LAYOUT_STATIC_IMPORTS_SEPARATELY, isModule = n.kind == Kind.IMPORT_MODULE_STATEMENT; String name = name(n), in = isModule ? name : name.substring(0, Math.max(0, name.lastIndexOf('.'))); int best = -1, others = -1;
    for (int i = 0; i < rows.size(); i++) {
      Row row = rows.get(i); if (row.isBlank) continue; if (row.name.isEmpty() && !row.isStatic && !row.isModule) others = i;
      if (row.isStatic != isStatic || row.isModule != isModule || !row.name.isEmpty() && !in.equals(row.name) && !(row.isDeep && in.startsWith(row.name + "."))) continue;
      if (best < 0 || rows.get(best).name.length() < row.name.length()) best = i;
    }
    // Without a row of their own the static ones stand among all others.
    return best < 0 && isStatic ? others : best;
  }
  String name(Node n) { StringBuilder name = new StringBuilder(); add(name, n); return name.toString(); }
  private void add(StringBuilder name, Node n) { if (n.children != null) for (Node child : n.children) add(name, child); else if (n.is(Kind.IDENTIFIER, Kind.DOT, Kind.STAR)) name.append(text, n.start, n.end); }

  /** Blank lines that stay at most behind a comment above a file without a class or between imports, whatever the settings say. */
  static final int KEPT = 2;
  /** Whether the imports end with lonely semicolons. */
  static boolean isEnd(Block left, Block right) {
    if (left.kind != Kind.SEMICOLON || right.kind == Kind.SEMICOLON) return false; while (left != null && left.kind == Kind.SEMICOLON) left = left.previousCode(); return left != null && left.kind == Kind.IMPORT_LIST;
  }

  Gap between(Node left, Node right) {
    int a = row(left), b = row(right), most = 0, count = 0; for (int i = Math.min(a, b) + 1; i < Math.max(a, b); i++) most = Math.max(most, count = rows.get(i).isBlank ? count + 1 : 0);
    return new Gap(0, 0, 1 + most, true, style.KEEP_BLANK_LINES_BETWEEN_IMPORTS ? Math.max(most, style.KEEP_BLANK_LINES_IN_DECLARATIONS) : most);
  }
}
