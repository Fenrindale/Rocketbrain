import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Documentation comments with HTML in them, which Java 23 also reads as Markdown. */
final class LevelDocs {
  private static final String ID = "MarkdownDocumentationCommentsMigration", TITLE = "Convert to Markdown documentation comment";
  private final Report r;
  LevelDocs(Report report) { r = report; }

  void check() {
    if (!r.on(ID) || r.level < 23) return;
    for (Object item : r.unit.getCommentList()) {
      ASTNode c = (ASTNode) item; int from = c.getStartPosition(), to = Code.end(c); if (to - from < 5 || !r.text.startsWith("/**", from)) continue; Report.Problem p = r.add(ID, from, to, "This documentation can be written in Markdown"); String line = r.line(from), before = r.text(0, from).stripTrailing();
      // Two comments of /// under each other would become one.
      if (before.startsWith("///", before.lastIndexOf('\n') + 1 + indent(before.substring(before.lastIndexOf('\n') + 1))) || r.text(to, r.text.length()).stripLeading().startsWith("///")) continue;
      String text = new Writer(content(r.text(from, to))).all(); StringBuilder out = new StringBuilder(); for (String one : text.split("\n", -1)) out.append(out.isEmpty() ? "" : line).append(one.isBlank() ? "///" : "/// " + one.stripTrailing());
      int end = to; while (end < r.text.length() && (r.text.charAt(end) == ' ' || r.text.charAt(end) == '\t')) end++; boolean last = end == r.text.length() || r.text.charAt(end) == '\n' || r.text.charAt(end) == '\r';
      // The tag alone marks nothing as deprecated in a comment of this kind.
      if (c instanceof Javadoc d && d.getParent() instanceof BodyDeclaration own && text.lines().anyMatch(x -> x.startsWith("@deprecated")) && own.modifiers().stream().noneMatch(m -> m instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("Deprecated"))) out.append(line).append("@Deprecated");
      p.fix(TITLE, from, last ? to : end, out + (last ? "" : line));
    }
  }
  private static int indent(String s) { return s.length() - s.stripLeading().length(); }
  /** The text of a comment without its stars. */
  private static String content(String s) {
    StringBuilder out = new StringBuilder(); for (String one : s.substring(3, Math.max(3, s.length() - 2)).split("\r?\n", -1)) { if (out.isEmpty()) { out.append(one).append('\n'); continue; } String bare = one.stripLeading(); int star = 0; while (star < bare.length() && bare.charAt(star) == '*') star++; bare = bare.substring(star); out.append(star > 0 && bare.startsWith(" ") ? bare.substring(1) : bare).append('\n'); }
    String all = out.toString(), first = all.substring(0, all.indexOf('\n')); return first.isBlank() ? all.substring(first.length() + 1) : first.stripLeading() + all.substring(first.length());
  }

  /** Writes the text of a comment again, element after element. What Markdown has no sign for stays HTML, which it takes as well. */
  private static final class Writer {
    private static final Pattern TAG = Pattern.compile("</?([a-zA-Z][a-zA-Z0-9]*)((?:\\s[^<>]*)?)/?>"), HREF = Pattern.compile("\\s+href\\s*=\\s*(?:\"([^\"\\s()]+)\"|'([^'\\s()]+)')\\s*"), CODE = Pattern.compile("(?i)\\s*<pre>([^<{&]*)</pre>\\s*</blockquote>"), IMAGE = Pattern.compile("\\s+src=\"([^\"\\s()]+)\"\\s+alt=\"([^\"\\[\\]]*)\"\\s*"), ENTITY = Pattern.compile("&(#\\d{1,6}|#[xX][0-9a-fA-F]{1,5}|[a-zA-Z]+);");
    private static final Set<String> WHOLE = Set.of("table", "dl", "div", "center", "details", "figure", "form", "ul", "ol", "pre", "h1", "h2", "h3", "h4", "h5", "h6"), ENDS = Set.of("p", "li", "ul", "ol", "blockquote", "table", "dl", "div", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "hr");
    private static final Map<String, String> SIGNS = Map.ofEntries(Map.entry("quot", "\""), Map.entry("apos", "'"), Map.entry("mdash", "\u2014"), Map.entry("ndash", "\u2013"), Map.entry("hellip", "\u2026"), Map.entry("le", "\u2264"), Map.entry("ge", "\u2265"), Map.entry("ne", "\u2260"), Map.entry("times", "\u00d7"), Map.entry("rarr", "\u2192"), Map.entry("larr", "\u2190"), Map.entry("copy", "\u00a9"));
    private final String s; private int at;
    Writer(String text) { s = text; }

    /** The description, and then every tag on lines of its own. */
    String all() {
      int tags = tag(0); StringBuilder out = new StringBuilder(new Writer(s.substring(0, tags)).flow(true, List.of()).stripTrailing()); boolean apart = !out.isEmpty() && isApart(s.substring(0, tags));
      while (tags < s.length()) {
        int next = tag(tags + 1); String part = s.substring(tags, next); int name = 1; while (name < part.length() && Character.isLetter(part.charAt(name))) name++;
        if (!out.isEmpty()) out.append(apart ? "\n\n" : "\n"); apart = isApart(part); String text = part.substring(name); out.append(part, 0, name).append(part.startsWith("@see") ? text.stripTrailing() : (Character.isWhitespace(text.charAt(0)) ? " " : "") + new Writer(text.stripLeading()).flow(true, List.of()).stripTrailing()); tags = next;
      } return out.toString();
    }
    private static boolean isApart(String part) { String end = part.substring(part.stripTrailing().length()); return end.indexOf('\n') != end.lastIndexOf('\n'); }
    /** Where the next tag of the kind of @param begins; one within {@code } or a pre is none. */
    private int tag(int from) {
      for (int i = 0; i < s.length(); i++) {
        if (s.startsWith("{@", i)) i = inline(i) - 1;
        else if (s.regionMatches(true, i, "<pre", 0, 4)) i = Math.max(i, s.toLowerCase(java.util.Locale.ROOT).indexOf("</pre>", i));
        else if (i >= from && s.charAt(i) == '@' && i + 1 < s.length() && Character.isLetter(s.charAt(i + 1)) && s.substring(s.lastIndexOf('\n', i) + 1, i).isBlank()) return i;
      } return s.length();
    }
    /** The end of the {@...} that begins at a place. */
    private int inline(int from) { int depth = 0; for (int i = from; i < s.length(); i++) if (s.charAt(i) == '{') depth++; else if (s.charAt(i) == '}' && --depth == 0) return i + 1; return s.length(); }

    /** Text and elements up to the end of the element around them. top: the lines keep their indent. */
    private String flow(boolean top, List<String> ends) {
      StringBuilder out = new StringBuilder();
      while (at < s.length()) {
        char c = s.charAt(at); boolean start = out.isEmpty() || out.charAt(out.length() - 1) == '\n';
        if (Character.isWhitespace(c)) { int from = at; while (at < s.length() && Character.isWhitespace(s.charAt(at))) at++; String space = s.substring(from, at); int line = space.lastIndexOf('\n'); if (line < 0) { if (!start) out.append(space); continue; } boolean blank = out.length() > 1 && out.charAt(out.length() - 2) == '\n'; if (!start) out.append('\n'); if (top && !blank && !out.isEmpty()) out.append(space.substring(line + 1)); continue; }
        if (s.startsWith("{@", at)) { out.append(tagged()); continue; } if (s.startsWith("<!--", at)) { int end = s.indexOf("-->", at); end = end < 0 ? s.length() : end + 3; out.append(s, at, end); at = end; continue; }
        if (c == '<') { Matcher m = TAG.matcher(s).region(at, s.length()); if (m.lookingAt()) { String name = m.group(1).toLowerCase(java.util.Locale.ROOT); boolean close = s.charAt(at + 1) == '/'; if (close && ends.contains(name)) return out.toString(); if (!close && name.equals("li") && ends.contains("li")) return out.toString(); if (ends.contains("p") && ENDS.contains(name)) return out.toString(); element(out, m, name, close, top, ends); continue; } }
        if (c == '&') { out.append(sign(true)); continue; } if ("*_`~".indexOf(c) >= 0 || (c == '#' || c == '>') && out.substring(out.lastIndexOf("\n") + 1).isBlank()) out.append('\\'); out.append(c); at++;
      } return out.toString();
    }
    private static void line(StringBuilder out, int count) { if (out.toString().isBlank()) { out.setLength(0); return; } int end = out.length(); while (end > 0 && Character.isWhitespace(out.charAt(end - 1))) end--; int have = (int) out.substring(end).chars().filter(x -> x == '\n').count(); out.setLength(end); out.append("\n".repeat(Math.max(count, Math.min(have, 2)))); }

    private void element(StringBuilder out, Matcher m, String name, boolean close, boolean top, List<String> ends) {
      int from = at; String given = m.group(2); at = m.end(); boolean plain = given.isBlank() || given.strip().equals("/");
      if (close) { if (name.equals("p")) line(out, 2); else if (!name.equals("br")) out.append(s, from, at); return; }
      if (plain) switch (name) {
        case "p" -> { line(out, 2); return; }
        case "br" -> { line(out, 1); if (at < s.length() && Character.isWhitespace(s.charAt(at))) line(out, 2); return; }
        case "hr" -> { line(out, 2); out.append("___\n"); return; }
        case "b", "strong" -> { mark(out, "**", "**", name); return; } case "i", "em" -> { mark(out, "_", "*", name); return; }
        case "code", "tt" -> { int end = close(name, at); String text = end < 0 ? null : s.substring(at, end); if (text == null || text.contains("<") || text.contains("{@") || text.isBlank()) { out.append(s, from, at); return; } at = s.indexOf('>', end) + 1; out.append(code(plain(text))); return; }
        case "h1", "h2", "h3", "h4", "h5", "h6" -> { String text = flow(false, List.of(name)).strip().replace("\n", " "); past(name); line(out, 1); out.append("#".repeat(name.charAt(1) - '0')).append(' ').append(text).append('\n'); return; }
        case "ul", "ol" -> { list(out, name, top); return; }
        case "blockquote" -> { Matcher code = CODE.matcher(s).region(at, s.length()); if (code.lookingAt()) { line(out, 1); at = code.end(); fence(out, code.group(1)); return; } String text = flow(false, List.of(name)).strip(); past(name); line(out, 1); for (String one : text.split("\n")) out.append(one.isBlank() ? ">" : "> ").append(one).append('\n'); out.append('\n'); return; }
        case "pre" -> { if (pre(out)) return; }
        default -> { }
      }
      if (name.equals("a") && HREF.matcher(given).matches()) { int end = close(name, at); if (end > 0 && s.indexOf('<', at) == end) { Matcher href = HREF.matcher(given); href.matches(); String text = flow(false, List.of(name)); past(name); out.append('[').append(text).append("](").append(href.group(1) != null ? href.group(1) : href.group(2)).append(')'); return; } }
      if (name.equals("img")) { Matcher image = IMAGE.matcher(given); if (image.matches()) { out.append("![").append(image.group(2)).append("](").append(image.group(1)).append(')'); return; } }
      // An empty line would end a block of HTML.
      int end = WHOLE.contains(name) ? close(name, at) : -1; if (end < 0) { out.append(s, from, at); return; } at = s.indexOf('>', end) + 1; line(out, 1); String all = s.substring(from, at); out.append(name.equals("pre") ? all : all.replaceAll("\n\\s*\n", "\n")).append('\n');
    }
    /** Where the element that is open ends; it may hold others of its name. */
    private int close(String name, int from) { Matcher m = Pattern.compile("(?i)<(/?)" + name + "(?=[\\s>])[^<>]*>").matcher(s); int depth = 1; for (int i = from; m.find(i); i = m.end()) { depth += m.group(1).isEmpty() ? 1 : -1; if (depth == 0) return m.start(); } return -1; }
    private void past(String name) { Matcher m = Pattern.compile("(?i)\\s*</" + name + "\\s*>").matcher(s).region(at, s.length()); if (m.lookingAt()) at = m.end(); }
    /** **bold** and _this_. Within a word only the star is a sign, and none stands beside a space. */
    private void mark(StringBuilder out, String sign, String inside, String name) {
      String text = flow(false, List.of(name)); past(name); String bare = text.strip(); if (bare.isEmpty()) { out.append(text); return; } boolean word = !out.isEmpty() && Character.isLetterOrDigit(out.charAt(out.length() - 1)) && bare.length() == text.stripTrailing().length() || at < s.length() && Character.isLetterOrDigit(s.charAt(at)); if (word) sign = inside;
      out.append(text, 0, indent(text)).append(sign).append(bare).append(sign).append(text, text.stripTrailing().length(), text.length());
    }
    private void list(StringBuilder out, String name, boolean top) {
      line(out, top ? 2 : 1); int number = 0; boolean first = true;
      while (at < s.length()) {
        flow(false, List.of("li", name)); Matcher m = TAG.matcher(s).region(at, s.length()); if (!m.lookingAt()) break; at = m.end(); if (m.group(1).equalsIgnoreCase(name)) break; if (s.charAt(m.start() + 1) == '/') continue;
        String text = flow(false, List.of("li", name)).strip(); String sign = name.equals("ol") ? "  " + ++number + ". " : "  - "; if (!first && text.contains("\n\n") && !text.contains("\n\n  ")) line(out, 2); first = false; out.append(sign).append(text.replace("\n", "\n" + " ".repeat(sign.length())).replaceAll("(?m)^ +$", "")).append('\n'); if (text.contains("\n\n") && !text.contains("\n\n  ")) out.append('\n');
      } line(out, 2);
    }
    /** Code in a pre goes between fences; a pre with other text stays what it is. */
    private boolean pre(StringBuilder out) {
      int end = close("pre", at); if (end < 0) return false; String text = s.substring(at, end), bare = text.strip(), code = null; int open = at + indent(text);
      if (bare.startsWith("{@code") && inline(open) == open + bare.length()) code = bare.substring(6, bare.length() - 1); else if (bare.matches("(?s)<code>[^<{]*</code>")) code = plain(bare.substring(6, bare.length() - 7)); else if (!text.contains("\n")) { int from = at - 5; at = s.indexOf('>', end) + 1; out.append(s, from, at); return true; }
      line(out, 1); at = s.indexOf('>', end) + 1; if (code == null) { out.append("<pre>").append(text).append("</pre>\n\n"); return true; }
      fence(out, code); return true;
    }
    private static void fence(StringBuilder out, String code) { String sign = code.contains("```") ? "~~~" : "```"; out.append(sign).append('\n').append(code.replaceFirst("^[ \t]*\n", "").stripTrailing()).append('\n').append(sign).append("\n\n"); }
    /** {@code x} and {@link X the text}; the others are the same in both kinds of comments. */
    private String tagged() {
      int from = at; at = inline(at); String all = s.substring(from, at); Matcher m = Pattern.compile("(?s)\\{@(code|link|linkplain)\\s+(.*)}").matcher(all); if (!m.matches() || m.group(2).isBlank()) return all; String text = m.group(2); if (m.group(1).equals("code")) return code(text);
      int end = 0, depth = 0; text = text.strip(); while (end < text.length() && (depth > 0 || !Character.isWhitespace(text.charAt(end)))) { if (text.charAt(end) == '(' || text.charAt(end) == '<') depth++; else if (text.charAt(end) == ')' || text.charAt(end) == '>') depth--; end++; }
      String to = text.substring(0, end).replaceAll("\\s+", " ").replace("[", "\\[").replace("]", "\\]"), label = text.substring(end).strip(); return label.isEmpty() ? "[" + to + "]" : "[" + (m.group(1).equals("link") ? "`" + label + "`" : label) + "][" + to + "]";
    }
    private static String code(String text) { return text.contains("`") ? "`` " + text.strip() + " ``" : "`" + text + "`"; }
    /** An entity as the sign it means. One that would begin an element or another entity stays. */
    private String sign(boolean safe) {
      Matcher m = ENTITY.matcher(s).region(at, s.length()); if (!m.lookingAt()) { at++; return "&"; } int from = at; at = m.end(); String name = m.group(1), all = s.substring(from, at); char next = at < s.length() ? s.charAt(at) : ' ';
      if (name.equals("lt")) return safe && (Character.isLetter(next) || next == '/' || next == '!' || next == '?') ? all : "<"; if (name.equals("gt")) return ">"; if (name.equals("amp")) return safe && (Character.isLetter(next) || next == '#') ? all : "&"; if (SIGNS.containsKey(name)) return SIGNS.get(name);
      if (name.charAt(0) != '#') return all; int code = Character.toLowerCase(name.charAt(1)) == 'x' ? Integer.parseInt(name.substring(2), 16) : Integer.parseInt(name.substring(1)); return code > 32 && Character.isValidCodePoint(code) && !(safe && "<&*_`~\\".indexOf(code) >= 0) ? Character.toString(code) : all;
    }
    private static String plain(String text) { Writer w = new Writer(text); StringBuilder out = new StringBuilder(); while (w.at < text.length()) if (text.charAt(w.at) == '&') out.append(w.sign(false)); else out.append(text.charAt(w.at++)); return out.toString(); }
  }
}
