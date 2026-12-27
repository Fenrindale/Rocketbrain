import java.util.ArrayList;
import java.util.List;

/** Looks whether the text still says the same behind the edits: the same tokens and the same comments in the same order. Where it doesn't, the edits around that place are left out. */
final class Guard {
  private Guard() { }

  static List<Edit> kept(String text, List<Edit> edits) {
    if (edits.isEmpty()) return edits; Lexer before = new Lexer(text);
    for (int turn = 0; turn < 20; turn++) {
      String made = Layout.apply(text, edits); int[] place = difference(text, before, made, new Lexer(made)); if (place == null) return edits;
      List<Edit> left = new ArrayList<>(); for (Edit e : edits) if (e.end() < place[0] || e.start() > place[1]) left.add(e); if (left.size() == edits.size()) break; edits = left;
    }
    return List.of();
  }

  /** Start and end of what differs, with its neighbours. null: nothing. */
  private static int[] difference(String text, Lexer before, String made, Lexer after) {
    List<Node> a = before.tokens, b = after.tokens;
    for (int i = 0; i < a.size(); i++) if (i >= b.size() || a.get(i).kind != b.get(i).kind || !isSame(text, a.get(i), made, b.get(i))) return around(a, i);
    if (a.size() != b.size()) return around(a, a.size() - 1); a = before.comments; b = after.comments;
    for (int i = 0; i < a.size(); i++) if (i >= b.size() || a.get(i).kind != b.get(i).kind || !before.places.get(i).equals(after.places.get(i)) || !isSame(text, a.get(i), made, b.get(i))) return new int[] { a.get(i).start, a.get(i).end };
    return a.size() == b.size() ? null : new int[] { 0, text.length() };
  }
  private static int[] around(List<Node> tokens, int i) { return new int[] { tokens.get(Math.max(0, i - 1)).start, tokens.get(Math.min(tokens.size() - 1, i + 1)).end }; }
  private static boolean isSame(String text, Node a, String made, Node b) {
    if (a.end - a.start == b.end - b.start && text.regionMatches(a.start, made, b.start, a.end - a.start)) return true; String x = text.substring(a.start, a.end), y = made.substring(b.start, b.end);
    return switch (a.kind) { case TEXT_BLOCK -> lines(x).equals(lines(y)); case DOC_COMMENT, MARKDOWN_COMMENT -> x.replaceAll("[\\s\\p{javaWhitespace}*]+", "").equals(y.replaceAll("[\\s\\p{javaWhitespace}*]+", "")); case LINE_COMMENT, BLOCK_COMMENT -> x.replaceAll("\\s+", "").equals(y.replaceAll("\\s+", "")); default -> false; };
  }
  /** What a text block says. */
  private static String lines(String block) { int from = block.indexOf('\n'); return from < 0 || block.length() < 7 || !block.endsWith("\"\"\"") ? block : block.substring(0, from).stripTrailing() + '\n' + block.substring(from + 1, Math.max(from + 1, block.length() - 3)).stripIndent(); }
}
