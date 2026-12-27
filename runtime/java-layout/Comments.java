import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** The lines of comments: those with stars stand below the first star, others move with the comment. What JavaDoc says is laid out before, by JavaDocs. */
final class Comments {
  private final String text; private final Style style;
  Comments(String text, Style style) { this.text = text; this.style = style; }

  /** A comment as it is written back: how many columns it takes depends on where it stands. */
  interface Comment {
    /** Its text when it begins in this column. */
    String lay(int column);
    /** Does it take several lines, whatever the column? */
    boolean isLong();
    /** Its lines only move as many columns as the first one: with USE_TAB_CHARACTER they keep their blanks when it stays. */
    default boolean isMoved() { return false; }
  }

  /** null: it stays as it is. */
  Comment of(Block b) {
    String own = text.substring(b.start, b.end), said = own; if (b.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT)) own = tabs(values(own)); if (b.kind == Kind.DOC_COMMENT) own = close(own); if (b.kind == Kind.MARKDOWN_COMMENT) own = own.lines().map(Comments::bare).collect(Collectors.joining("\n"));
    if (b.kind == Kind.LINE_COMMENT) return line(own);
    if (own.indexOf('\n') < 0) return own.equals(said) ? null : fixed(own);
    if (b.kind == Kind.MARKDOWN_COMMENT) { String[] lines = own.split("\n"); return lines(lines, new int[lines.length]); } if (b.kind == Kind.DOC_COMMENT) return document(own); if (b.kind != Kind.BLOCK_COMMENT) return null;
    return b.parent.is(Kind.ARRAY_INITIALIZER, Kind.ANNOTATION_ARGUMENTS) || isPlain(text, b.start, b.end) ? moved(own, column(b.start)) : lines(own, 1, 1);
  }
  /** Several lines that don't all begin with a star; empty ones don't count. */
  static boolean isPlain(String text, int start, int end) {
    for (int at = text.indexOf('\n', start); at >= 0 && at < end; at = text.indexOf('\n', at + 1)) { int code = at + 1; while (code < end && (text.charAt(code) == ' ' || text.charAt(code) == '\t')) code++; if (code < end && text.charAt(code) != '*' && text.charAt(code) != '\n') return true; }
    return false;
  }
  private int column(int at) { return width(text, text.lastIndexOf('\n', at - 1) + 1, at); }
  private int width(String text, int from, int to) { int width = to - from; for (int i = from; i < to; i++) if (text.charAt(i) == '\t') width += style.TAB_SIZE - 1; return width; }

  /** Each line begins below the first one, so many columns to the right; the last one stands below the first when {@code} has no end. */
  private Comment lines(String own, int shift, int last) {
    String[] lines = own.split("\n", -1); int[] shifts = new int[lines.length]; Arrays.fill(shifts, shift); shifts[shifts.length - 1] = last;
    for (int i = 0; i < lines.length; i++) lines[i] = lines[i].strip(); return lines(lines, shifts);
  }
  private Comment lines(String[] lines, int[] shifts) {
    return new Comment() {
      @Override public boolean isLong() { return true; }
      @Override public String lay(int column) { StringBuilder out = new StringBuilder(lines[0]); for (int i = 1; i < lines.length; i++) { out.append('\n'); if (!lines[i].isEmpty() || style.KEEP_INDENTS_ON_EMPTY_LINES) out.repeat(' ', column + shifts[i]).append(lines[i]); } return out.toString(); }
    };
  }
  /** A tag that begins a line without a star is the depth of the lines that belong to it; those of all others stand below the first line of the comment. Types in parentheses stand deeper, as in code. */
  private Comment document(String own) {
    int end = own.length(); List<int[]> tags = tags(own), types = types(own); boolean isOpen = verbatim(own).stream().anyMatch(k -> k[1] == end); String[] lines = own.split("\n", -1); int[] shifts = new int[lines.length];
    for (int i = 0, from = 0; i < lines.length; i++) {
      String line = lines[i]; int at = from; from += line.length() + 1; line = lines[i] = i == lines.length - 1 ? line.strip() : bare(line); shifts[i] = 1; if (i == 0) continue;
      int[] tag = tags.stream().filter(k -> k[0] < at && at < k[1]).findFirst().orElse(null); boolean isStarred = line.startsWith("*");
      if (line.matches("\\*+/")) { if (isOpen && tag != null && tag[2] == 0) shifts[i] = 0; continue; }
      if (tag != null && isStarred == (tag[2] == 1) && !(line.equals("*") && own.substring(at).matches("[\\s*]*/"))) shifts[i] = 2 * tag[2]; if (isStarred) continue;
      for (int[] k : types) if (k[0] < at && at <= k[1]) shifts[i] += style.CONTINUATION_INDENT_SIZE * (own.charAt(k[0]) == '\n' && !line.startsWith(")") && !own.substring(k[0], at).isBlank() ? 2 : 1);
    }
    return lines(lines, shifts);
  }
  private static String bare(String line) { return BARE.matcher(line).find() ? line.strip() : line.stripLeading(); }
  /** Free lines before one with a star go, but not in a tag that begins behind the first line. */
  private static String close(String own) {
    List<int[]> tags = null; Matcher m = FREE.matcher(own); StringBuilder out = new StringBuilder(); int at = 0;
    while (m.find()) { if (tags == null) tags = tags(own); int from = m.start(); if (tags.stream().anyMatch(k -> own.lastIndexOf('\n', k[0]) >= 0 && k[0] < from && from < k[1])) continue; out.append(own, at, from).append('\n'); at = m.end(); }
    return at == 0 ? own : out.append(own, at, own.length()).toString();
  }
  /** The tags with their begins and ends, and 1 for those that begin a line without a star. */
  private static List<int[]> tags(String own) {
    List<int[]> all = new ArrayList<>(); int at = 0, end = own.length();
    for (Matcher m = ANY_TAG.matcher(own); at < end && m.find(at); ) {
      int begin = m.end(), close = begin; if (own.charAt(close) != '{') { Matcher next = BLOCK_TAG.matcher(own); boolean isNext = next.find(begin + 1); at = isNext ? next.start() : end; close = isNext && next.group().indexOf('*') >= 0 ? next.end() : at; }
      else { int open = 0; do { char c = own.charAt(close++); if (c == '{') open++; else if (c == '}') open--; } while (close < end && open > 0); at = close; }
      all.add(new int[] { begin, close, own.substring(own.lastIndexOf('\n', begin) + 1, begin).isBlank() ? 1 : 0 });
    }
    return all;
  }
  /** What stands in the parentheses of the values of tags. */
  private static List<int[]> types(String own) {
    List<int[]> all = new ArrayList<>();
    for (Matcher m = TAG.matcher(own); m.find(); ) { String name = m.group(2); boolean isInline = m.group(1) != null; if ((isInline ? PLAIN_INLINE : PLAIN).contains(name) || !isInline && (name.equals("throws") || name.equals("exception"))) continue; Matcher types = TYPES.matcher(own).region(m.end(), own.length()); if (types.lookingAt()) { int close = types.end(); while (close < own.length() && "()}".indexOf(own.charAt(close)) < 0) close++; all.add(new int[] { types.end(), close }); } }
    return all;
  }
  private Comment moved(String own, int from) {
    String[] lines = own.split("\n", -1);
    return new Comment() {
      @Override public boolean isLong() { return true; }
      @Override public boolean isMoved() { return true; }
      @Override public String lay(int column) {
        if (column == from) return own; StringBuilder out = new StringBuilder(lines[0]);
        for (int i = 1; i < lines.length; i++) { String line = lines[i].stripLeading(); out.append('\n'); int front = lines[i].length() - line.length(); if (line.isEmpty()) out.append(lines[i]); else if (style.SMART_TABS) { if (column > from) out.append(lines[i], 0, front).repeat(' ', column - from); else { for (int k = from; k > column && front > 0 && lines[i].charAt(front - 1) == ' '; k--) front--; out.append(lines[i], 0, front); } out.append(line); } else out.repeat(' ', Math.max(0, width(lines[i], 0, front) + column - from)).append(line); } return out.toString();
      }
    };
  }
  private Comment line(String own) { return !style.LINE_COMMENT_ADD_SPACE_ON_REFORMAT || own.length() < 3 || own.charAt(0) == '#' || !Character.isLetterOrDigit(own.charAt(2)) ? null : fixed("// " + own.substring(2)); }
  private static Comment fixed(String own) { return new Comment() { @Override public boolean isLong() { return false; } @Override public String lay(int column) { return own; } }; }

  /** A tag at the front of a line or in braces, and the white space behind its name. */
  private static final Pattern FREE = Pattern.compile("\\n[ \\t\\n]*\\n(?=[ \\t]*\\*(?!/))"), BLOCK_TAG = Pattern.compile("^[ \\t]*\\*?[ \\t]*@\\w", Pattern.MULTILINE), ANY_TAG = Pattern.compile("^[ \\t]*(?:/\\*\\*|\\*)?[ \\t]*(?=@\\w)|(?=\\{@\\w)", Pattern.MULTILINE), TAG = Pattern.compile("(?:^[ \\t]*(?:/\\*\\*|\\*|///)?[ \\t]*|(\\{))@([\\w.-]+)([ \\t]++|[ \\t]*+\\n[ \\t]*+(?:\\*|///)?+[ \\t]*+)(?=[^\\s@])", Pattern.MULTILINE), TYPES = Pattern.compile("[\\w$\\-.\\[\\]#/\\\\]*\\(", Pattern.UNICODE_CHARACTER_CLASS);
  /** The white space before and behind the name of a tag, and behind its value. */
  private static final Pattern TABS = Pattern.compile("(\\{|^[ \\t]*(?:/\\*\\*|\\*|///)?[ \\t]*)(@[\\w.-]+)([ \\t]*)([^\\s{}]*)([ \\t]*)(?=\\S)", Pattern.MULTILINE);
  /** What ends with the name of a tag or with its value keeps no blanks at its end; behind a text they stay. */
  private static final Pattern BARE = Pattern.compile("(?:^[ \\t]*(?:/\\*\\*|\\*|///)?\\p{javaWhitespace}*|(?:^[ \\t]*(?:/\\*\\*|\\*|///)?[ \\t]*|\\{)@[\\w.-]+(?:(?<!(?:\\{@code|\\{@literal|@return|@summary|@snippet|@author|@deprecated|@hidden|@implNote|@serial|@index))[ \\t]+(?=[\\w$\\-,./\\[\\]#(])(?:[^\\s(){}]+|[^\\s(){}]*\\([^()]*\\)))?)[ \\t]*$");
  /** java.base/java.util.List */
  private static final Pattern MODULE = Pattern.compile("[\\w$.\\-]+/");
  /** What stands in these keeps its shape: code of a comment with three slashes, {@code} and {@literal}. */
  private static final Pattern MARKDOWN = Pattern.compile("([`~])\\1{2,}[\\s\\S]*?(?:\\1{3,}|\\z)|(`{1,2})[^\\n]*?\\2"), VERBATIM = Pattern.compile("\\{@(?:code|literal)\\b");
  /** Behind the names of these the white space stays. The first ones are read as plain text, and of the next ones only what stands in parentheses is no text. */
  private static final Set<String> PLAIN = Set.of("author", "deprecated", "hidden", "implNote", "return", "serial", "index"), LOOSE = Set.of("exception", "throws", "param", "provides", "uses"),
      PLAIN_INLINE = Set.of("code", "literal", "return", "summary", "snippet"), WIDE_INLINE = Set.of("link", "linkplain", "value");

  /** The values of tags are read as names with types behind them: @see #name(int, int). One blank stands behind the name of the tag; the commas are those of code. */
  private String values(String comment) {
    Matcher m = TAG.matcher(comment); if (!m.find()) return comment; List<int[]> kept = verbatim(comment); StringBuilder out = new StringBuilder(); int at = 0;
    do {
      int from = m.start(2) - 1; if (from < at || kept.stream().anyMatch(k -> k[0] < from && from < k[1])) continue; String name = m.group(2), gap = m.group(3); boolean isInline = m.group(1) != null; char next = comment.charAt(m.end()); if (name.equals("param") && comment.startsWith("{@", m.end())) { out.append(comment, at, m.end() + 2); at = m.end() + 2; continue; } if ((isInline ? PLAIN_INLINE : PLAIN).contains(name)) continue;
      if ((gap.indexOf('\n') < 0 || !isInline && gap.indexOf('*') < 0 && gap.indexOf('/') < 0) && (isInline ? !WIDE_INLINE.contains(name) : !name.equals("param") && (!name.equals("see") || next == '(' || MODULE.matcher(comment).region(m.end(), comment.length()).lookingAt()) && isValue(next))) gap = " "; out.append(comment, at, m.end(2)).append(gap); at = m.end();
      for (Matcher types = TYPES.matcher(comment).region(at, comment.length()); types.lookingAt(); types.region(at, comment.length())) {
        boolean isNamed = types.end() > types.start() + 1, isLoose = !isInline && LOOSE.contains(name); if (isLoose && isNamed || isInline && (name.equals("inheritDoc") || WIDE_INLINE.contains(name) && !isNamed)) break;
        int close = types.end(); while (close < comment.length() && "()}".indexOf(comment.charAt(close)) < 0) close++; if (close == comment.length()) { close = comment.indexOf('\n', types.end()); if (close < 0) close = comment.endsWith("*/") ? comment.length() - 2 : comment.length(); }
        String inner = comment.substring(types.end(), close).replaceAll(close == comment.length() || comment.charAt(close) == '(' || comment.substring(types.end(), close).indexOf('\n') >= 0 ? "^[ \\t]+" : "^[ \\t]+|[ \\t]+$", ""); if (!isLoose) inner = inner.replaceAll("[ \\t]*,[ \\t]*(?=\\S)", style.SPACE_AFTER_COMMA ? ", " : ",").replaceAll("[ \\t]*,", style.SPACE_BEFORE_COMMA ? " ," : ",").replaceAll("^(\\s*\\n[ \\t]*\\*)[ \\t]+", "$1"); if (!isLoose && close < comment.length() && comment.charAt(close) == ')') inner = inner.replaceAll("(\\n[ \\t]*\\*)[ \\t]+$", "$1"); out.append(comment, at, types.end()).append(isInline && WIDE_INLINE.contains(name) ? inner : inner.replaceAll("(?<=\\S)(?<!\n[ \\t]{0,99}\\*)[ \\t]+(?=[^\\s*])", " ")); at = close; if (close == comment.length() || comment.charAt(close) != ')') break; out.append(')'); at++;
      }
    } while (m.find());
    return out.append(comment, at, comment.length()).toString();
  }
  /** Tabs around the name of a tag and behind its value are so many blanks. */
  private String tabs(String comment) {
    if (comment.indexOf('\t') < 0) return comment;
    return TABS.matcher(comment).replaceAll(m -> { String name = m.group(2); boolean isPlain = (m.group(1).equals("{") ? PLAIN_INLINE : PLAIN).contains(name.substring(1)); return Matcher.quoteReplacement(wide(m.group(1)) + name + wide(m.group(3)) + m.group(4) + (isPlain ? m.group(5) : wide(m.group(5)))); });
  }
  private String wide(String white) { return white.replace("\t", " ".repeat(style.TAB_SIZE)); }
  private static boolean isValue(char c) { return Character.isJavaIdentifierPart(c) || "-,./[]#(".indexOf(c) >= 0; }
  private static List<int[]> verbatim(String comment) {
    List<int[]> all = new ArrayList<>(); if (comment.startsWith("///")) for (Matcher m = MARKDOWN.matcher(comment); m.find(); ) all.add(new int[] { m.start(), m.end() });
    int[] ends = null; for (Matcher m = VERBATIM.matcher(comment); m.find(); ) { if (ends == null) ends = ends(comment); all.add(new int[] { m.start(), ends[m.start()] }); }
    return all;
  }
  /** For each opening brace the place behind the one that closes it, or the end. */
  private static int[] ends(String comment) {
    int[] ends = new int[comment.length()]; Arrays.fill(ends, comment.length()); ArrayDeque<Integer> open = new ArrayDeque<>();
    for (int i = 0; i < ends.length; i++) if (comment.charAt(i) == '{') open.push(i); else if (comment.charAt(i) == '}' && !open.isEmpty()) ends[open.pop()] = i + 1; return ends;
  }
}
