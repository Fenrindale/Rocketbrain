import java.util.ArrayList;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/** Puts braces around the statement that if, else, while, do and for hold: always, or when the whole statement has more than one line. */
final class Braces {
  /** Of each statement that gets braces: its start, its end and the new lines before it, that go away when the block stays on one line; 1 when it ends with a line comment; 1 when no braces are put around it or beside it later; the end of what the closing brace replaces; the start of what the opening one replaces; the start of the whole statement. */
  private final List<int[]> found = new ArrayList<>(); private final String text; private final Style style; private final Job job;
  private Braces(String text, Style style, Job job) { this.text = text; this.style = style; this.job = job; }

  /** The outermost statements that get braces somewhere. */
  private final List<int[]> parts = new ArrayList<>();
  static boolean isWanted(Style s) { return s.IF_BRACE_FORCE != 0 || s.WHILE_BRACE_FORCE != 0 || s.DOWHILE_BRACE_FORCE != 0 || s.FOR_BRACE_FORCE != 0; }
  /** The braces for a text that is laid out already; empty when all are there. */
  static List<Edit> edits(String text, Node file, Style style, Job job, Map<Integer, Integer> fresh, List<int[]> parts) {
    Braces b = new Braces(text, style, job); b.visit(file); parts.addAll(b.parts); List<Edit> edits = new ArrayList<>(); boolean stays = style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE; Map<Edit, Integer> last = new IdentityHashMap<>();
    Set<Integer> closed = new HashSet<>(); for (int[] place : b.found) if (place[4] == 0) closed.add(place[1]);
    for (int[] place : b.found) { Edit open = new Edit(place[6], place[0], stays ? place[6] < place[0] ? " { " : "{ " : "{\n"), close = new Edit(place[1], place[5], stays && place[3] == 0 ? place[5] > place[1] ? " } " : " }" : "\n}"); edits.add(open); edits.add(close); if (place[4] > 0) { last.put(open, place[7]); if (place[3] == 0 || closed.contains(place[1])) last.put(close, place[7]); } }
    // At one place the inner braces are closed before the outer ones, and the outer ones opened before the inner ones.
    edits.sort((x, y) -> Integer.compare(x.start(), y.start())); int shift = 0; TreeMap<Integer, Integer> shifts = new TreeMap<>(Map.of(-1, 0)); for (Edit e : edits) shifts.put(e.start(), shift += e.text().length() - (e.end() - e.start())); shift = 0;
    for (Edit e : edits) { Integer whole = last.get(e); if (whole != null && e.text().indexOf('{') >= 0 && !b.isBehindBreak(e.start())) fresh.put(e.start() + shift + e.text().indexOf('{'), whole + shifts.floorEntry(whole).getValue()); if (whole != null) fresh.put(e.start() + shift + (e.text().indexOf('{') >= 0 ? e.text().length() : 1), whole + shifts.floorEntry(whole).getValue()); shift += e.text().length() - (e.end() - e.start()); } return edits;
  }

  /** Has the statement more than one line, or gets it more by braces in it? A chosen range counts as if it began and ended with whole words. */
  private boolean visit(Node n) {
    if (n.isToken()) return false; boolean isMore = false; int before = found.size(); for (Node c : n.children) isMore |= visit(c);
    int force = switch (n.kind) { case IF_STATEMENT -> style.IF_BRACE_FORCE; case WHILE_STATEMENT -> style.WHILE_BRACE_FORCE; case DO_STATEMENT -> style.DOWHILE_BRACE_FORCE; case FOR_STATEMENT, FOREACH_STATEMENT -> style.FOR_BRACE_FORCE; default -> 0; };
    if (force == 0 || force == 1 && !isMore && lines(n.start, n.end, before) == 0) return isMore;
    boolean isBody = false; int count = found.size();
    for (Node c : n.children) {
      if (c.is(Kind.RPAREN, Kind.ELSE, Kind.DO)) { isBody = true; if (force == 1 && found.size() > count && !isMore && lines(n.start, n.end, before) == 0) break; continue; } if (c.kind.isComment()) continue;
      if (isBody && c.kind.isStatement() && !c.is(Kind.BLOCK_STATEMENT, Kind.EMPTY_STATEMENT) && !(style.SPECIAL_ELSE_IF_TREATMENT && c.kind == Kind.IF_STATEMENT && c.previousCode().kind == Kind.ELSE) && job.changes(c.start, c.end) && job.holds(c.first().end - 1, c.last().start)) { for (int[] place : found.subList(before, found.size())) place[4] = 0; boolean isJoined = style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE && !style.ELSE_ON_NEW_LINE && c.next() != null && c.next().kind == Kind.ELSE && !endsWithLineComment(c); int end = isJoined ? c.next().start : c.end, front = style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE && (style.BRACE_STYLE == 1 || style.BRACE_STYLE == 5) && !c.previous().kind.isComment() ? c.previous().end : c.start;
        found.add(count, new int[] { c.start, c.end, lines(front, c.start, found.size()) + lines(c.end, end, found.size()), endsWithLineComment(c) ? 1 : 0, 1, end, front, n.start }); } isBody = false;
    }
    if (found.size() > count) { while (!parts.isEmpty() && parts.getLast()[0] > n.start) parts.removeLast(); parts.add(new int[] { n.start, n.end }); }
    return isMore || found.size() > count && !style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE;
  }
  private boolean isBehindBreak(int at) { while (at > 0 && (text.charAt(at - 1) == ' ' || text.charAt(at - 1) == '\t')) at--; return at > 0 && text.charAt(at - 1) == '\n'; }
  private static boolean endsWithLineComment(Node n) { while (!n.isToken() && !n.children.isEmpty()) n = n.children.getLast(); return n.kind.isLineComment(); }
  /** The new lines of a part, without those that go away before the statements found from an index on. */
  private int lines(int from, int to, int first) {
    int count = 0; for (int i = text.indexOf('\n', from); i >= 0 && i < to; i = text.indexOf('\n', i + 1)) count++;
    if (style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE) for (int[] place : found.subList(first, found.size())) count -= place[2]; return count;
  }
}
