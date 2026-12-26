import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What stands between quotes: escaped spaces, and white space at the end of the lines of a text block. */
final class WordingText {
  private final Report r;
  WordingText(Report report) { r = report; }

  /** A single \s that does nothing a plain space wouldn't do. Several in a row are taken as meant. */
  void spaces(Expression n) {
    String text = r.text(n); if (!text.contains("\\s")) return; boolean block = n instanceof TextBlock; int start = n.getStartPosition(), end = text.length() - (block ? 3 : 1); List<Integer> found = new ArrayList<>();
    for (int at = block ? 3 : 1; at < end; at++) {
      if (text.charAt(at) != '\\') continue; int from = at; while (text.startsWith("\\s", at) && at < end) at += 2;
      if (at == from) at++; else { if (at == from + 2 && !(block && (at >= end || text.charAt(at) == '\n' || text.charAt(at) == '\r'))) found.add(start + from); at--; }
    }
    for (int place : found) { Report.Problem p = r.add("EscapedSpace", place, place + 2, block ? "A space inside a line needs no escape" : "A space needs no escape outside a text block"); for (int one : found) p.fix("Replace '\\s' sequences with spaces", one, one + 2, " "); }
  }

  /** Spaces and tabs that the compiler takes away at the ends of lines. */
  void trailing(TextBlock n) {
    String text = r.text(n); int start = n.getStartPosition(), first = text.indexOf('\n') + 1; if (first <= 0) return;
    List<int[]> lines = new ArrayList<>(); int indentation = Integer.MAX_VALUE;
    for (int from = first, close = text.length() - 3; from <= close; ) {
      int next = text.indexOf('\n', from), to = next < 0 || next >= close ? close : next; if (to < close && to > from && text.charAt(to - 1) == '\r') to--;
      int words = from, last = to; while (words < to && isSpace(text.charAt(words))) words++; while (last > words && isSpace(text.charAt(last - 1))) last--;
      boolean closing = next < 0 || next >= close; if (words < to || closing) indentation = Math.min(indentation, words - from); lines.add(new int[] { from, words == to ? -1 : last, to }); if (closing) break; from = next + 1;
    }
    Report.Problem p = null; List<int[]> found = new ArrayList<>();
    // A blank line says nothing about the indentation: only what goes beyond it counts.
    for (int[] line : lines) { int from = line[1] < 0 ? line[0] + indentation : line[1]; if (from < line[2] && (line[1] >= 0 || indentation > 0)) found.add(new int[] { start + from, start + line[2] }); }
    for (int[] one : found) { if (p == null) p = r.add("TrailingWhitespacesInTextBlock", one[0], one[1], "The white space at the end of this line isn't part of the text"); p.fix("Remove trailing whitespace characters", one[0], one[1], ""); }
    if (p != null) p = p.other(); for (int[] one : found) p.fix("Escape trailing whitespace characters", one[1] - 1, one[1], r.text.charAt(one[1] - 1) == '\t' ? "\\t" : "\\s");
  }
  private static boolean isSpace(char c) { return c == ' ' || c == '\t'; }
}
