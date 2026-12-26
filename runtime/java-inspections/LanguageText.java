import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Places in the text that have no node of their own, and code that moves. */
final class LanguageText {
  private final Report r; private final String text;
  LanguageText(Report report) { r = report; text = report.text; }

  /** The next place that is neither space nor comment. */
  int skip(int at) {
    while (at < text.length()) { if (Character.isWhitespace(text.charAt(at))) at++; else if (text.startsWith("//", at)) { int to = text.indexOf('\n', at); if (to < 0) return text.length(); at = to + 1; } else if (text.startsWith("/*", at)) { int to = text.indexOf("*/", at + 2); if (to < 0) return text.length(); at = to + 2; } else break; }
    return at;
  }
  /** Where a sign or word stands behind a place, before another one; -1 when it isn't there. */
  int find(String word, int from, int to) { for (int at = skip(from); at < to; at = skip(at + 1)) { if (text.startsWith(word, at)) return at; char c = text.charAt(at); if (c == '"' || c == '\'') { at++; while (at < to && text.charAt(at) != c) at += text.charAt(at) == '\\' ? 2 : 1; } } return -1; }
  /** The first place that is no space or line end. */
  int blanks(int at) { while (at < text.length() && Character.isWhitespace(text.charAt(at))) at++; return at; }
  /** The end of a node and of a comment that stands on the same line. */
  int behind(ASTNode n) { int at = Code.end(n), to = text.indexOf('\n', at); if (to < 0) to = text.length(); String rest = text.substring(at, to); return !rest.isBlank() && skip(at) >= to ? at + rest.stripTrailing().length() : at; }
  boolean hasComment(int from, int to) { for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= from && Code.end(c) <= to) return true; } return false; }
  /** The comments between two places, each on a line of its own like the given one. */
  String comments(int from, int to, String line) { StringBuilder all = new StringBuilder(); for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= from && Code.end(c) <= to) all.append(all.isEmpty() ? "" : line).append(r.text(c)); } return all.toString(); }

  /** The brace where the members of a class begin. */
  int opened(ASTNode n) {
    ASTNode last = ((AbstractTypeDeclaration) n).getName(); List<Object> head = new ArrayList<>();
    if (n instanceof TypeDeclaration d) { head.addAll(d.typeParameters()); if (d.getSuperclassType() != null) head.add(d.getSuperclassType()); head.addAll(d.superInterfaceTypes()); head.addAll(d.permittedTypes()); } else if (n instanceof RecordDeclaration d) { head.addAll(d.typeParameters()); head.addAll(d.recordComponents()); head.addAll(d.superInterfaceTypes()); }
    for (Object item : head) if (Code.end((ASTNode) item) > Code.end(last)) last = (ASTNode) item; return find("{", Code.end(last), Code.end(n));
  }
  /** Where a declaration begins after its Javadoc and the comments behind that. */
  int begin(BodyDeclaration d) { return d.getJavadoc() == null ? d.getStartPosition() : skip(Code.end(d.getJavadoc())); }

  private boolean isBlank(char c) { return c == ' ' || c == '\t'; }
  /** Takes a statement or another node out, with its line when nothing else stands there. */
  Report.Problem without(Report.Problem p, String title, int from, int to) {
    int a = from, b = to; while (a > 0 && isBlank(text.charAt(a - 1))) a--; while (b < text.length() && isBlank(text.charAt(b))) b++; boolean starts = a == 0 || text.charAt(a - 1) == '\n', ends = b == text.length() || text.charAt(b) == '\n' || text.charAt(b) == '\r';
    if (starts && ends) { if (text.startsWith("\r\n", b)) b += 2; else if (b < text.length()) b++; return p.fix(title, a, b, ""); }
    return p.fix(title, a < from && (ends || b > to) && a > 0 && text.charAt(a - 1) != '\n' ? a : from, to, "");
  }
  Report.Problem without(Report.Problem p, String title, ASTNode n) { return without(p, title, n.getStartPosition(), Code.end(n)); }
  /** A statement goes; where the language needs one an empty block stays. */
  Report.Problem delete(Report.Problem p, String title, Statement s) { return s.getParent() instanceof Block || s.getParent() instanceof SwitchStatement ? without(p, title, s) : p.fix(title, s, "{" + r.line(s.getStartPosition()) + "}"); }

  /** What stands in a block, for the line where another node begins. */
  String inner(Block b, ASTNode to) {
    String line = r.line(to.getStartPosition()), indent = line.substring(line.indexOf('\n') + 1), all = r.text(b); all = all.substring(1, all.length() - 1); String[] lines = all.split("\r?\n", -1); int least = Integer.MAX_VALUE;
    for (int i = 1; i < lines.length; i++) if (!lines[i].isBlank()) least = Math.min(least, lines[i].length() - lines[i].stripLeading().length());
    StringBuilder out = new StringBuilder(); for (int i = 0; i < lines.length; i++) { String own = i == 0 ? lines[i].strip() : lines[i].isBlank() ? "" : lines[i].substring(least).stripTrailing(); if (out.isEmpty() && own.isEmpty()) continue; if (!out.isEmpty()) out.append(own.isEmpty() ? line.substring(0, line.indexOf('\n') + 1) : line); out.append(own); }
    return out.toString().stripTrailing();
  }
}
