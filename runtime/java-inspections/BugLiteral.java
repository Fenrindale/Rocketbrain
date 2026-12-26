import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** A text made of literals and other constants, with the place in the file where each character of a literal is written. */
final class BugLiteral {
  private final StringBuilder value = new StringBuilder(); private final List<int[]> places = new ArrayList<>(); private final String file; private final boolean only; private int end, part;
  private BugLiteral(String file, boolean only) { this.file = file; this.only = only; }

  /** Null when a part of the text is no literal. */
  static BugLiteral of(Report r, Expression e) { return of(r, e, true); }
  /** The same with names and numbers between the literals: nobody can point at their characters. */
  static BugLiteral mixed(Report r, Expression e) { return of(r, e, false); }
  private static BugLiteral of(Report r, Expression e, boolean only) { BugLiteral own = new BugLiteral(r.text, only); return own.read(e) && own.text().equals(Code.string(e)) ? own : null; }
  String text() { return value.toString(); }
  /** The place of the characters from one to another. Between two characters it is empty. */
  int start(int at) { return at < places.size() ? places.get(at)[0] : end; }
  int end(int from, int to) { return to > from ? places.get(to - 1)[1] : start(from); }
  /** Whether these characters stand in one literal. */
  boolean isWhole(int from, int to) { return places.get(from)[0] >= 0 && places.get(from)[2] == places.get(to - 1)[2]; }

  private boolean read(Expression e) {
    e = Code.bare(e); part++; if (e instanceof StringLiteral s) { scan(s.getStartPosition() + 1, Code.end(s) - 1); end = Code.end(s) - 1; return true; } if (e instanceof TextBlock b) { block(b); return true; }
    if (e instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.PLUS && (only || Code.isString(x.getLeftOperand()) || Code.isString(x.getRightOperand()))) { for (Expression one : BugCode.operands(x)) if (!read(one)) return false; return true; }
    Object known = only ? null : e.resolveConstantExpressionValue(); if (known == null) return false; for (char c : known.toString().toCharArray()) add(c, -1, -1); return true;
  }
  private void add(char c, int from, int to) { value.append(c); places.add(new int[] { from, to, part }); }
  /** Whether the piece ends in a backslash that takes the line break away. */
  private boolean scan(int from, int to) {
    for (int at = from; at < to;) {
      int start = at; char c = file.charAt(at++); if (c != '\\') { add(c, start, at); continue; } if (at >= to) return true; c = file.charAt(at++);
      if (c == 'u') { while (at < to && file.charAt(at) == 'u') at++; if (at + 4 > to) return false; c = (char) Integer.parseInt(file.substring(at, at + 4), 16); at += 4; add(c, start, at); continue; }
      if (c >= '0' && c <= '7') { int number = c - '0'; for (int more = c <= '3' ? 2 : 1; more > 0 && at < to && file.charAt(at) >= '0' && file.charAt(at) <= '7'; more--) number = number * 8 + file.charAt(at++) - '0'; add((char) number, start, at); continue; }
      add(switch (c) { case 'n' -> '\n'; case 't' -> '\t'; case 'b' -> '\b'; case 'r' -> '\r'; case 'f' -> '\f'; case 's' -> ' '; default -> c; }, start, at);
    }
    return false;
  }
  private void block(TextBlock b) {
    List<int[]> lines = lines(file, b); int indent = indent(file, lines);
    for (int i = 0; i < lines.size(); i++) {
      int from = lines.get(i)[0], to = lines.get(i)[1], last = to; boolean isLast = i == lines.size() - 1; for (int k = 0; k < indent && from < to && isSpace(file.charAt(from)); k++) from++;
      while (last > from && isSpace(file.charAt(last - 1))) last--; boolean joined = scan(from, last); if (!isLast && !joined) add('\n', to, to + 1);
    }
    end = Code.end(b) - 3;
  }
  static boolean isSpace(char c) { return c == ' ' || c == '\t' || c == '\f'; }
  /** Where the lines of a text block begin and end, without the line breaks. */
  static List<int[]> lines(String file, TextBlock b) {
    List<int[]> lines = new ArrayList<>(); int at = file.indexOf('\n', b.getStartPosition()) + 1, end = Code.end(b) - 3; if (at <= 0) return lines;
    while (true) { int to = file.indexOf('\n', at); if (to < 0 || to >= end) { lines.add(new int[] { at, end }); return lines; } lines.add(new int[] { at, to > at && file.charAt(to - 1) == '\r' ? to - 1 : to }); at = to + 1; }
  }
  static boolean isBlank(String file, int[] line) { return file.substring(line[0], line[1]).isBlank(); }
  /** The white space that all lines with something in them share. The line of the closing quotes always counts. */
  static int indent(String file, List<int[]> lines) {
    int least = Integer.MAX_VALUE; for (int i = 0; i < lines.size(); i++) { int[] line = lines.get(i); if (i < lines.size() - 1 && isBlank(file, line)) continue; int at = line[0]; while (at < line[1] && isSpace(file.charAt(at))) at++; least = Math.min(least, at - line[0]); }
    return least == Integer.MAX_VALUE ? 0 : least;
  }
}
