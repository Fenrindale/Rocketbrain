import java.util.HashSet;
import java.util.Set;

/** Annotations that belong to the type behind them and stay on its line: @Nullable String name(). The original knows a few names alone, and any import of one counts, whatever others say. */
final class Marks {
  private static final Set<String> NAMES = Set.of("org.jetbrains.annotations.NotNull", "org.jetbrains.annotations.Nullable", "org.jspecify.annotations.NonNull", "org.jspecify.annotations.Nullable");
  private final String text;
  /** The names as this file may write them. */
  private Set<String> names;
  Marks(String text) { this.text = text; }

  /** Does this annotation of a list of modifiers belong to the type, with all that follow it? */
  boolean isAtType(Block annotation) {
    if (annotation.kind != Kind.ANNOTATION || annotation.parent.node.isIn(Kind.RECORD_COMPONENT)) return false;
    for (Block b = annotation; b != null; b = b.next()) if (!b.kind.isComment() && (b.kind != Kind.ANNOTATION || !isKnown(b.node))) return false; return true;
  }
  private boolean isKnown(Node annotation) { if (names == null) names = read(annotation); return names.contains(said(annotation.child(Kind.REFERENCE))); }
  private Set<String> read(Node node) {
    Set<String> all = new HashSet<>(NAMES); Node file = node; while (file.parent != null) file = file.parent; Node imports = file.child(Kind.IMPORT_LIST); if (imports == null) return all;
    for (Node n : imports.children) {
      boolean isModule = n.kind == Kind.IMPORT_MODULE_STATEMENT; if (!isModule && n.kind != Kind.IMPORT_STATEMENT) continue; String own = said(n.child(Kind.REFERENCE, Kind.MODULE_REFERENCE)); boolean isAll = isModule || n.child(Kind.STAR) != null;
      for (String name : NAMES) { int dot = name.lastIndexOf('.'); if (own.equals(isAll ? name.substring(0, dot) : name)) all.add(name.substring(dot + 1)); }
    }
    return all;
  }
  private String said(Node name) { return name == null ? "" : text.substring(name.start, name.end).replaceAll("\\s+", ""); }
}
