import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Lays out Java files as IntelliJ IDEA does: the parser makes a tree of the text, Blocks a tree of blocks with their depth, wraps and gaps, and the engine gives each block its place. */
final class Layout {
  private Layout() { }
  /** The edits that lay out a text whose lines end with \n. */
  static List<Edit> edits(String text, Style style, Job job) {
    Node file = Parser.parse(text); job.read(text); List<Edit> docs = JavaDocs.edits(text, file, style, job); if (docs.isEmpty() && !Braces.isWanted(style)) return once(text, file, style, job);
    // JavaDoc comes first, because its lines count in what follows. Whether a statement gets braces depends on its lines, and with the braces only that statement is laid out anew.
    boolean isBraced = false; String documented = apply(text, docs), laid; Job then = job.moved(docs); List<Edit> edits = once(documented, docs.isEmpty() ? file : Parser.parse(documented), style, then); laid = apply(documented, edits);
    if (Braces.isWanted(style)) { then = then.moved(edits); Map<Integer, Integer> fresh = new HashMap<>(); List<int[]> parts = new ArrayList<>(); List<Edit> braces = Braces.edits(laid, Parser.parse(laid), style, then, fresh, parts); if (!braces.isEmpty()) { isBraced = true; String braced = apply(laid, braces); then = then.braced(braces, fresh, parts); laid = apply(braced, once(braced, Parser.parse(braced), style, then)); } }
    return between(text, laid, isBraced && !job.isWhole() ? job : null);
  }
  static List<Edit> edits(String text, Style style) { return edits(text, style, new Job()); }
  private static List<Edit> once(String text, Node file, Style style, Job job) {
    job.check(); Block root = Blocks.of(text, file, style); job.check(); return Guard.kept(text, Engine.lay(text, style, root, job));
  }

  static String apply(String text, List<Edit> edits) { StringBuilder out = new StringBuilder(); int at = 0; for (Edit e : edits) { out.append(text, at, e.start()).append(e.text()); at = e.end(); } return out.append(text, at, text.length()).toString(); }

  /** The edits from one text to another that has the same tokens and comments, and some braces more. */
  private static List<Edit> between(String text, String laid, Job chosen) {
    List<int[]> a = pieces(text), b = pieces(laid); List<Edit> edits = new ArrayList<>(); int from = 0, to = 0; java.util.BitSet open = new java.util.BitSet(); int depth = 0;
    for (int i = 0, k = 0; i < a.size(); i++, k++) {
      int[] piece = a.get(i); char old = text.charAt(piece[0]);
      // Of several } in a row the new one is that which closes a new {.
      for (; k < b.size() && isBrace(laid, b.get(k)); k++) {
        boolean closes = laid.charAt(b.get(k)[0]) == '}', isNew = k < b.size() - (a.size() - i) && (closes && depth > 0 && open.get(depth - 1) || old != laid.charAt(b.get(k)[0]) || !isBrace(text, piece));
        if (!closes) open.set(depth++, isNew); else if (depth > 0) depth--; if (!isNew) break;
      }
      if (k >= b.size()) return List.of(); int[] other = b.get(k); Edit.add(edits, text, from, piece[0], laid.substring(to, other[0])); String own = laid.substring(other[0], other[1]); Edit.add(edits, text, piece[0], piece[1], chosen == null ? own : upTo(chosen.endIn(piece[0], piece[1]), text, piece, own)); from = piece[1]; to = other[1];
    }
    Edit.add(edits, text, from, text.length(), laid.substring(to)); return edits;
  }
  /** Beside new braces the lines of a comment change only as far as the chosen range goes. */
  private static String upTo(int place, String text, int[] piece, String own) {
    if (place < 0) return own; String[] was = text.substring(piece[0], piece[1]).split("\n", -1), lines = own.split("\n", -1); if (was.length != lines.length) return own;
    for (int i = (int) text.substring(piece[0], place).chars().filter(c -> c == '\n').count() + 1; i < lines.length; i++) lines[i] = was[i]; return String.join("\n", lines);
  }
  private static List<int[]> pieces(String text) {
    Lexer lexer = new Lexer(text); List<int[]> all = new ArrayList<>(); int next = 0;
    for (int i = 0; i < lexer.tokens.size(); i++) { while (next < lexer.comments.size() && lexer.places.get(next) == i) { Node c = lexer.comments.get(next++); all.add(new int[] { c.start, c.end }); } Node n = lexer.tokens.get(i); if (n.end > n.start) all.add(new int[] { n.start, n.end }); }
    return all;
  }
  private static boolean isBrace(String text, int[] piece) { char c = text.charAt(piece[0]); return c == '{' || c == '}'; }
}
