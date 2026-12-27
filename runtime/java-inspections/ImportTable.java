import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What the tab Imports of the code style says about a new import: the table of the groups, and when the classes of a package come with one line. src/java/import-layout.js reads it the same way. */
final class ImportTable {
  /** The imports of a package, with those below it (isDeep) or without; an empty name: all others. */
  private record Row(String name, boolean isStatic, boolean isModule, boolean isDeep, boolean isBlank) { boolean covers(String home) { return home.equals(name) || isDeep && home.startsWith(name + "."); } }
  private static final Pattern ROW = Pattern.compile("(?:(static|module) )?(?:([\\p{L}\\p{N}_$.]+)\\.)?\\*(\\*)?");

  private final List<Row> rows, many; private final int count; private final boolean isSingle, isApart;
  /** style: the values that differ from the usual ones, by their names in src/java/code-style.js. */
  ImportTable(Map<String, String> style) {
    rows = rows(style.getOrDefault("IMPORT_LAYOUT_TABLE", "module *|*||javax.**|java.**||static *")); if (rows.stream().noneMatch(Row::isModule)) rows.add(0, new Row("", false, true, false, false));
    many = rows(style.getOrDefault("PACKAGES_TO_USE_IMPORT_ON_DEMAND", "java.awt.*|javax.swing.*")); count = Integer.parseInt(style.getOrDefault("CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND", "5"));
    isSingle = !"false".equals(style.get("USE_SINGLE_CLASS_IMPORTS")); isApart = !"false".equals(style.get("LAYOUT_STATIC_IMPORTS_SEPARATELY"));
  }
  private static List<Row> rows(String table) {
    List<Row> rows = new ArrayList<>(); for (String row : table.split("\\|", -1)) {
      if (row.isBlank()) { rows.add(new Row("", false, false, false, true)); continue; }
      Matcher found = ROW.matcher(row.strip()); if (found.matches()) rows.add(new Row(found.group(2) == null ? "" : found.group(2), "static".equals(found.group(1)), "module".equals(found.group(1)), found.group(3) != null, false));
    }
    return rows;
  }
  /** The row of an import, named as it is written: the longest name that fits. */
  int row(String name, boolean isStatic, boolean isModule) {
    String home = isModule ? name : name.substring(0, Math.max(0, name.lastIndexOf('.'))); int best = -1, others = rows.size();
    for (int i = 0; i < rows.size(); i++) {
      Row row = rows.get(i); if (row.isBlank) continue; if (row.name.isEmpty() && !row.isStatic && !row.isModule) others = i;
      if (row.isStatic != (isStatic && isApart) || row.isModule != isModule || !row.name.isEmpty() && !row.covers(home)) continue; if (best < 0 || rows.get(best).name.length() < row.name.length()) best = i;
    }
    // Without a row of their own the static ones stand among all others.
    return best < 0 ? isStatic && isApart ? others : rows.size() : best;
  }
  /** So many blank lines stand between two rows. */
  int blanks(int a, int b) { int most = 0, now = 0; for (int i = Math.min(a, b) + 1; i < Math.max(a, b); i++) most = Math.max(most, now = rows.get(i).isBlank ? now + 1 : 0); return most; }
  /** Whether so many classes of a package come with one line. */
  boolean isJoined(String home, int classes) { return !home.isEmpty() && (!isSingle || classes >= count || many.stream().anyMatch(row -> !row.isBlank && !row.isStatic && !row.name.isEmpty() && row.covers(home))); }
}
