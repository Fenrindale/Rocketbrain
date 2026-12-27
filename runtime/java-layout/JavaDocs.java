import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Lays out the text of JavaDoc comments, before anything else is laid out: one line for each line of the text, <p> on empty lines, the tags in their order and their descriptions in columns. */
final class JavaDocs {
  private final Style style; private final int column; private final List<String> names; private final boolean isMarkdown;
  private JavaDocs(Style style, int column, Node owner, boolean isMarkdown) { this.style = style; this.column = column; this.isMarkdown = isMarkdown; names = owner.is(Kind.METHOD, Kind.ANNOTATION_METHOD) ? METHOD : owner.kind == Kind.CLASS_DECLARATION ? CLASS : OTHER; }

  /** The edits for all comments that belong to a declaration or stand between the declarations of the file. Of a chosen range those that lie in it; when the comment of a declaration changes that goes on behind the range, those inside of it stay, as in the original. */
  static List<Edit> edits(String text, Node file, Style style, Job job) { List<Edit> edits = new ArrayList<>(); if (style.ENABLE_JAVADOC_FORMATTING) visit(text, file, style, job, edits); return edits; }
  private static void visit(String text, Node n, Style style, Job job, List<Edit> edits) {
    if (n.isToken()) return;
    for (Node c : n.children) {
      if (c.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT) && isLaid(n, c, job) && job.changes(c.start, c.end) && job.holds(c.start, c.end) && !text.startsWith("/***", c.start)) { int depth = 0; for (Node p = n.parent; p != null; p = p.parent) if (p.is(Kind.CLASS_DECLARATION, Kind.IMPLICIT_CLASS, Kind.ANONYMOUS_CLASS, Kind.ENUM_CONSTANT_BODY, Kind.CODE_BLOCK) && !(style.DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS && p.kind == Kind.CLASS_DECLARATION && p.isIn(Kind.FILE))) depth++; String own = text.substring(c.start, c.end), laid = new JavaDocs(style, depth * style.INDENT_SIZE, n, c.kind == Kind.MARKDOWN_COMMENT).laid(own); Edit.add(edits, text, c.start, c.end, laid); if (!laid.equals(own) && !job.holds(n.start, n.end)) return; }
      visit(text, c, style, job, edits);
    }
  }
  private static boolean isLaid(Node parent, Node comment, Job job) {
    if (parent.is(Kind.FILE, Kind.IMPLICIT_CLASS)) return true; if (!parent.is(Kind.CLASS_DECLARATION, Kind.METHOD, Kind.ANNOTATION_METHOD, Kind.FIELD, Kind.ENUM_CONSTANT, Kind.PACKAGE_STATEMENT, Kind.MODULE_DECLARATION)) return false;
    if (parent.kind == Kind.CLASS_DECLARATION && parent.parent.kind == Kind.CODE_BLOCK) return false;
    // A type that has no name behind it yet: the tags aren't put in order before one knows whether they belong to a field or a method.
    if (parent.kind == Kind.FIELD && parent.child(Kind.IDENTIFIER) == null) return false;
    // What stands inside of a method, a value or an enum constant is no part of the documentation, unless the chosen range lies in there, too. The blocks of a class (static { }) are.
    boolean isInside = false; for (Node p = parent.parent; p != null; p = p.parent) {
      if (p.is(Kind.ANONYMOUS_CLASS, Kind.ENUM_CONSTANT_BODY, Kind.CODE_BLOCK)) isInside = true;
      if (isInside && p.is(Kind.METHOD, Kind.ANNOTATION_METHOD, Kind.FIELD, Kind.ENUM_CONSTANT) && job.holds(p.start, p.end)) return false;
    }
    for (Node before = comment.previous(); before != null; before = before.previous()) if (!before.kind.isComment()) return false; return true;
  }

  /** A line of the text. isCode: it stands inside <pre> and keeps its blanks. */
  private record Line(String text, boolean isCode, boolean isStarred) { Line(String text) { this(text, false, true); } boolean isEmpty() { return text.isEmpty(); } }
  /** A tag with the name of a parameter or an exception, if it has one, and the lines of its description. */
  private static final class Tag {
    String name = "", word = ""; final List<Line> lines = new ArrayList<>();
    /** The line that a list or table begins with: it and what follows keep their depth against each other. */
    int list = -1;
    /** The description begins below the tag, where a name was wanted (///). */
    boolean isLate, isKnown = true;
    boolean isEmpty() { for (Line l : lines) if (!l.isEmpty()) return false; return true; }
    /** The blanks that all lines from the begin of a list on have in common go, and <P> is written small when no </p> follows. */
    void close(Style style, boolean isHtml) {
      if (style.JD_P_AT_EMPTY_LINES && isHtml) for (int i = lines.size() - 1; i >= (isKnown || style.WRAP_COMMENTS ? 0 : 1) && !lines.get(i).text.contains("</p>"); i--) { Line l = lines.get(i); Matcher m = PARAGRAPH.matcher(l.text); if (m.matches()) lines.set(i, new Line(m.replaceFirst("<p$1>"), l.isCode, l.isStarred)); }
      if (list < 0) return; int least = Integer.MAX_VALUE; for (Line l : lines.subList(list, lines.size())) if (!l.isEmpty() && !PARAGRAPH.matcher(l.text).matches()) least = Math.min(least, l.text.length() - l.text.stripLeading().length());
      for (int i = list; i < lines.size(); i++) { Line l = lines.get(i); if (!l.isEmpty() && !PARAGRAPH.matcher(l.text).matches()) lines.set(i, new Line(l.text.substring(least), l.isCode, l.isStarred)); }
    }
  }

  private static final Pattern PRE = Pattern.compile("<pre(?:\\s[^>]*)?>|</pre>"), LIST = Pattern.compile("<(?:ul|ol|dl|table|div)(?=[\\s>])"), STARTS = Pattern.compile("\\s*(?:[-+*] |\\d+[.)]|>|---|\\|.*\\|$)"), PARAGRAPH = Pattern.compile("(?i)< *p *(/?) *>"), SNIPPET = Pattern.compile("\\{@snippet(?=[ :]|$)"), LATER = Pattern.compile("(?i)(?:todo|fixme)\\b"), MARKUP = Pattern.compile("</?\\w+(?:\\s+\\w+\\s*=.*?)?\\s*>"), LAYOUT = Pattern.compile("(?i)[\\s\\p{javaWhitespace}*/]+|< *p *(?:/ *)?>|@(?:exception|throws)\\b"), FENCE = Pattern.compile(" {0,3}(```+(?!.*`)|~~~+)");
  /** The tags that have a place of their own, in this order; "" stands for all others, which keep theirs. */
  private static final List<String> METHOD = List.of("@param", "@return", "@throws", "", "@see", "@since", "@deprecated"), CLASS = List.of("@param", "@author", "@version", "", "@see", "@since", "@deprecated"), OTHER = List.of("", "@see", "@since", "@deprecated");
  private final Tag description = new Tag(); private final List<Tag> tags = new ArrayList<>();

  /** The text of the tags that the settings take away. */
  private final StringBuilder dropped = new StringBuilder();
  /** A comment that would lose something, or that cannot be read, stays as it is; the rest of the file is laid out all the same. */
  private String laid(String comment) {
    try { String laid = lay(comment); return Arrays.equals(letters(comment), letters(laid + dropped)) ? laid : comment; } catch (RuntimeException e) { return comment; }
  }
  /** All that somebody wrote, in the order of the alphabet: tags change their places. */
  private static char[] letters(String comment) { char[] all = LAYOUT.matcher(comment).replaceAll("").toCharArray(); Arrays.sort(all); return all; }
  private String lay(String comment) {
    if (isMarkdown) { readMarkdown(comment); int open = trailing((tags.isEmpty() ? description : tags.getLast()).lines); List<String> out = write(); if (style.JD_KEEP_EMPTY_LINES) for (int i = 0; i < open; i++) out.add(""); if (out.isEmpty()) out.add(""); StringBuilder text = new StringBuilder(); for (String line : out) { if (!text.isEmpty()) text.append('\n').repeat(' ', column); text.append("///"); if (!line.isEmpty()) text.append(' ').append(line); } return text.toString(); }
    int end = comment.length() - 1; while (end > 3 && comment.charAt(end - 1) == '*') end--; if (!comment.endsWith("*/") || end < 3) return comment;
    String close = comment.substring(end); read(comment.substring(3, end)); int open = trailing((tags.isEmpty() ? description : tags.getLast()).lines);
    List<String> out = write(); if (out.isEmpty() && (open == 0 || !style.JD_KEEP_EMPTY_LINES)) out.add(""); boolean isBare = !style.JD_LEADING_ASTERISKS_ARE_ENABLED; if (isBare && open > 0 && !out.isEmpty() && column > 0) open++; if (style.JD_KEEP_EMPTY_LINES) for (int i = 0; i < open; i++) out.add("");
    // Without stars a comment in the first column has one line break less at its end when a tag stands there.
    boolean isShort = isBare && column == 0 && !tags.isEmpty() && (open == 0 || !style.JD_KEEP_EMPTY_LINES) && !isApart(out);
    if (!isShort && style.JD_DO_NOT_WRAP_ONE_LINE_COMMENTS && comment.indexOf('\n') < 0 && out.size() == 1) return "/** " + out.getFirst() + " " + close;
    StringBuilder text = new StringBuilder("/**"); String front = style.JD_LEADING_ASTERISKS_ARE_ENABLED ? " *" : ""; for (String line : out) { text.append('\n').repeat(' ', column).append(front); if (!line.isEmpty()) text.append(' ').append(line); }
    if (isShort) return text + (out.getLast().matches(style.JD_PARAM_DESCRIPTION_ON_NEW_LINE ? "@(?:see|since|deprecated|author|version)" : "@(?:param \\S+|see|since|deprecated|author|version)") ? " " : "") + " " + close; return text.append('\n').repeat(' ', column).append(' ').append(close).toString();
  }
  /** Behind the last tag a line would be left free, or it ends with the code of a <pre>. */
  private boolean isApart(List<String> out) {
    int last = out.size() - 1; while (last > 0 && !out.get(last).startsWith("@")) last--; String tag = out.get(last);
    return out.getLast().isEmpty() || tag.startsWith("@param") && style.JD_ADD_BLANK_AFTER_PARM_COMMENTS || out.getLast().equals("</pre>") && out.subList(last, out.size() - 1).stream().anyMatch(l -> l.contains("<pre>"));
  }

  /** Without the blanks around it. Those as wide as a letter of Korean (U+3000) are text at the front of a line: they are how some indent a paragraph. */
  private static String bare(String line) { String own = line.stripTrailing(); int at = 0; while (at < own.length() && own.charAt(at) <= ' ') at++; return own.substring(at); }
  private void read(String text) {
    String[] all = snippets(text).split("\n", -1); int code = 0, open = 0; boolean isLate = false, isLater = false, isTask = false, isList = false, isRaw = false; Tag to = description;
    for (int i = 0; i < all.length; i++) {
      String line = all[i].strip(); boolean isStarred = line.startsWith("*"); if (!isStarred) line = bare(all[i]);
      // A line that has nothing but a blank of another letter is one with text: no <p> comes there. In front of the text it goes, and the empty ones behind it.
      String wide = all[i].trim(); wide = (isStarred ? wide.substring(1) : wide).trim(); boolean isWide = !wide.isEmpty() && wide.isBlank() && open == 0 && code == 0;
      if (to == description && !hasText(to.lines) && line.length() == (isStarred ? 1 : 0) && (isWide || isLate)) { isLate = true; continue; } if (isWide) { to.lines.add(new Line(wide, false, isStarred)); continue; }
      if (line.isEmpty() && (i == 0 || i == all.length - 1 || to == description && to.lines.isEmpty())) continue;
      if (isStarred) line = line.substring(1); String own = bare(line); if (to == description && !hasText(to.lines)) own = own.strip(); int blanks = line.length() - line.replaceFirst("^[ \\t]+", "").length(); String raw = isStarred ? line.substring(line.startsWith("\t") && style.JD_LEADING_ASTERISKS_ARE_ENABLED ? 0 : Math.min(1, blanks)).stripTrailing() : own; boolean isEnd = isStarred && all[i].endsWith("*");
      if (open > 0) { open += braces(own); to.lines.add(new Line(open <= 0 && !isList ? own : raw, open > 0, isStarred)); continue; }
      // A paragraph stands at the front whatever is around it, and a list in code begins like any other.
      if (style.JD_P_AT_EMPTY_LINES && PARAGRAPH.matcher(own).matches()) raw = own; String sense = !isStarred ? behind(own) : own.indexOf('*') < 0 ? own : ""; boolean isBegin = to.list < 0 && LIST.matcher(sense).lookingAt();
      if (code > 0) { if (isBegin) { isList = true; to.list = to.lines.size(); } to.lines.add(new Line(raw, true, isStarred)); code = code(own, code); continue; }
      // What is to be done keeps its shape until the next line that is really empty; so long only tags at the front count, also behind other tags.
      if (own.isEmpty()) { if (isEnd) isLater = isTask = false; } else { isTask |= LATER.matcher(own).lookingAt(); if (!own.startsWith("@") && (isLater || LATER.matcher(sense).lookingAt()) || isLater && blanks > 1) { isLater = true; if (to == description || !to.isEmpty()) { to.lines.add(new Line(hasText(to.lines) ? raw : own)); code = code(own, code); continue; } } }
      Matcher begin = SNIPPET.matcher(own); if (begin.find()) open = Math.max(0, braces(own.substring(begin.start())));
      if (own.startsWith("@") && code(own, code) <= 0 && (!isList && !isTask || blanks <= 1)) { isLater = isRaw = false; to.close(style, !isMarkdown); to = tag(own); tags.add(to); }
      else if (to != description && !own.isEmpty() && to.isEmpty()) {
        to.lines.clear(); if (isBegin && to.isKnown) { isList = true; to.list = 0; to.isLate = blanks > 1; to.lines.add(new Line(own)); } else if (isList && blanks > 1 && hasWord(to)) { to.isLate = true; to.lines.add(new Line(own)); } else if (isBegin || !to.isKnown && (isList || isTask || code(own, code) > 0)) to.lines.add(new Line(raw)); else fill(to, own);
      } else {
        if (isBegin) { isList = true; to.list = to.lines.size(); if (!hasText(to.lines)) raw = own; }
        to.lines.add(new Line(to.list < 0 && !isRaw || own.isEmpty() ? own : raw, false, isStarred || i == 0));
      }
      isRaw = (isRaw || (isList || isTask) && own.contains("</pre>")) && to != description;
      code = code(own, code);
    }
    to.close(style, !isMarkdown);
  }
  /** Lines behind three slashes keep their depth; tags count anywhere but in code and behind the begin of a list of HTML. */
  /** Tabs before the first text of a comment with three slashes: they are blanks up to the next stop. */
  private static final Pattern LED = Pattern.compile("/// *\\t[ \\t]*\\S");
  private void readMarkdown(String text) {
    int code = 0; boolean isLater = false, isList = false; Tag to = description; String fence = null;
    if (LED.matcher(text).lookingAt()) { int column = 0, at = 3; for (; text.charAt(at) == ' ' || text.charAt(at) == '\t'; at++) column += text.charAt(at) == ' ' ? 1 : style.TAB_SIZE - column % style.TAB_SIZE; text = "///" + " ".repeat(column) + text.substring(at); }
    for (String line : text.split("\n", -1)) {
      line = line.stripLeading().substring(3); int blanks = line.length() - line.stripLeading().length(); if (style.WRAP_COMMENTS && !style.JD_PRESERVE_LINE_FEEDS && to == description && !hasText(to.lines) && !line.isBlank() && !line.stripLeading().startsWith("|")) line = " " + line.strip();
      String own = line.strip(), raw = (line.startsWith(" ") ? line.substring(1) : line).stripTrailing();
      if (fence != null) { if (blanks <= 3 && own.startsWith(fence) && own.replace(own.substring(0, 1), "").isEmpty()) fence = null; to.lines.add(new Line(raw, true, true)); continue; } if (code > 0) { code = code(own, code); to.lines.add(new Line(raw, true, true)); continue; }
      if (blanks <= 3 && FENCE.matcher(own).lookingAt()) { int end = 0; while (end < own.length() && own.charAt(end) == own.charAt(0)) end++; fence = own.substring(0, end); }
      raw = snippets(raw);
      if (line.isEmpty()) isLater = false; else if (LATER.matcher(own).lookingAt()) isLater = true;
      if (own.startsWith("@") && code(own, code) <= 0 && (!isLater && !isList || blanks <= 1)) { to.close(style, !isMarkdown); to = tag(own); tags.add(to); }
      else {
        boolean isFirst = to != description && !own.isEmpty() && to.isEmpty(), isBegin = to.list < 0 && !isLater && LIST.matcher(own).lookingAt(); if (isFirst) to.lines.clear(); isList |= isBegin; if (isBegin && !isFirst) to.list = to.lines.size();
        if (isFirst && hasWord(to) && blanks <= 1) { fill(to, own); code = code(own, code); continue; }
        if (isFirst) to.isLate = hasWord(to); to.lines.add(new Line(own.isEmpty() || isFirst && hasWord(to) ? own : raw));
      }
      code = code(own, code);
    }
    to.close(style, !isMarkdown);
  }
  /** How deep the text stands in <pre> behind this line. An end without a begin takes the next begin away. */
  private static int code(String line, int depth) { for (Matcher m = PRE.matcher(line); m.find(); ) depth += m.group().equals("</pre>") ? -1 : 1; return Math.min(1, depth); }
  private static int braces(String line) { int open = 0; for (int i = 0; i < line.length(); i++) if (line.charAt(i) == '{') open++; else if (line.charAt(i) == '}') open--; return open; }
  /** The attributes of a snippet: lang = "java". */
  private static String snippets(String text) { return HEAD.matcher(text).replaceAll(s -> Matcher.quoteReplacement(ATTRIBUTE.matcher(s.group()).replaceAll(m -> m.group(1) != null ? Matcher.quoteReplacement(m.group()) : m.group().isBlank() ? " " : " = ").stripTrailing())); }
  private static final Pattern HEAD = Pattern.compile("\\{@snippet(?=[^:}\\n]*=)(?: [^:}\\n]*)?+"), ATTRIBUTE = Pattern.compile("(\"[^\"]*\"|'[^']*')|\\s*=\\s*|\\s+");
  private boolean hasWord(Tag tag) { return (tag.name.equals("@param") || tag.name.equals("@throws")) && names.contains(tag.name); }
  private Tag tag(String line) { Tag tag = new Tag(); int end = 1; while (end < line.length() && line.charAt(end) > ' ') end++; tag.name = line.substring(0, end); if (tag.name.equals("@exception") && names == METHOD) tag.name = "@throws"; tag.isKnown = names.contains(tag.name); fill(tag, line.substring(end).strip()); return tag; }
  /** The first words behind the name of a tag. */
  private void fill(Tag tag, String rest) {
    if (tag.word.isEmpty() && hasWord(tag)) { int end = 0; while (end < rest.length() && !Character.isWhitespace(rest.charAt(end))) end++; tag.word = rest.substring(0, end); rest = rest.substring(end).strip(); } if (!rest.isEmpty()) tag.lines.add(new Line(rest));
  }
  /** Takes the empty lines at the end away; how many of them are there up to the last one with a star? */
  private static int trailing(List<Line> lines) {
    int count = 0; boolean isCounted = true, isLast = true;
    while (!lines.isEmpty() && lines.getLast().text.isBlank()) { Line line = lines.removeLast(); isCounted &= isLast || line.isEmpty(); isLast = false; if (isCounted && (line.isStarred || count > 0)) count++; }
    return count;
  }

  private List<String> write() {
    List<String> out = new ArrayList<>(); boolean isBlank = true; for (Line l : description.lines) isBlank &= l.isEmpty(); if (!isBlank) trailing(description.lines); write(out, description.lines, "", "", false);
    if (!isBlank && !tags.isEmpty() && style.JD_ADD_BLANK_AFTER_DESCRIPTION) out.add(""); int before = out.size();
    boolean isMore = false;
    for (String name : names) isMore = switch (name) {
      case "@param" -> group(out, name, style.JD_ALIGN_PARAM_COMMENTS, style.JD_KEEP_EMPTY_PARAMETER, false) && style.JD_ADD_BLANK_AFTER_PARM_COMMENTS;
      case "@return" -> group(out, name, false, style.JD_KEEP_EMPTY_RETURN, isMore);
      case "@throws" -> group(out, name, style.JD_ALIGN_EXCEPTION_COMMENTS, style.JD_KEEP_EMPTY_EXCEPTION, isMore);
      case "" -> { if (style.JD_KEEP_INVALID_TAGS) yield group(out, name, false, true, isMore); for (Tag t : tags) if (!names.contains(t.name)) { dropped.append(t.name).append(' '); for (Line l : t.lines) dropped.append(l.text).append(' '); } yield isMore; }
      default -> group(out, name, false, !name.equals("@version"), isMore);
    };
    if (out.size() == before && !tags.isEmpty()) if (isBlank && isMarkdown) out.add(""); else if (!isBlank && style.JD_ADD_BLANK_AFTER_DESCRIPTION) out.removeLast();
    return out;
  }
  /** Writes the tags of one name. waits: an empty line comes before them. Says whether one still has to come. */
  private boolean group(List<String> out, String name, boolean isAligned, boolean keepsEmpty, boolean waits) {
    int width = 0; List<Tag> own = new ArrayList<>(); for (Tag t : tags) { trailing(t.lines); if (name.isEmpty() ? !names.contains(t.name) : t.name.equals(name)) if (keepsEmpty || !t.isEmpty()) { own.add(t); width = Math.max(width, t.word.length()); } else dropped.append(t.name).append(' ').append(t.word).append(' '); }
    if (own.isEmpty()) return waits; if (waits) out.add("");
    for (Tag t : own) {
      if (t != own.getFirst() && name.equals("@return") && style.JD_ADD_BLANK_AFTER_RETURN) out.add("");
      String front = hasWord(t) && t.name.equals("@throws") && !style.JD_USE_THROWS_NOT_EXCEPTION ? "@exception" : t.name; boolean hasWord = hasWord(t); if (hasWord && (!t.word.isEmpty() || t.isLate)) front += " " + t.word;
      if (t.lines.isEmpty()) { out.add(front); continue; }
      if (isMarkdown && !isAligned && style.JD_INDENT_ON_CONTINUATION) unindent(t.lines.subList(1, t.lines.size())); if (hasWord && style.JD_PARAM_DESCRIPTION_ON_NEW_LINE) { out.add(front); write(out, t.lines, continuation(), continuation(), false); continue; }
      if (isAligned) front += " ".repeat(width - t.word.length()); front += " "; write(out, t.lines, front, isAligned ? " ".repeat(isMarkdown ? 0 : front.length()) : style.JD_INDENT_ON_CONTINUATION ? continuation() : "", !names.contains(t.name) || hasWord && !isAligned);
    }
    return (name.equals("@param") || name.equals("@return") && style.JD_ADD_BLANK_AFTER_RETURN);
  }

  private String continuation() { int size = style.CONTINUATION_INDENT_SIZE, tab = style.USE_TAB_CHARACTER ? style.TAB_SIZE : size + 1; return "\t".repeat(size / tab) + " ".repeat(size % tab); }
  /** Lines of /// keep their depth: what a layout before this one gave them goes, else each one would push them on. */
  private void unindent(List<Line> lines) {
    String deep = continuation(); for (Line l : lines) if (!l.isEmpty() && !l.text.startsWith(deep)) return;
    lines.replaceAll(l -> l.isEmpty() ? l : new Line(l.text.substring(deep.length()), l.isCode, l.isStarred));
  }
  /** Writes lines behind the front of a tag, and those after the first one so deep. isText: the front may be broken like the words behind it. An empty line gets <p> when text without a tag of HTML follows. */
  private void write(List<String> out, List<Line> all, String first, String deep, boolean isText) {
    List<Line> lines = all; if (style.WRAP_COMMENTS) { int room = deep.length(); lines = filled(all, isText ? first : "", isText ? room : Math.max(room, first.length()), room, !isText && room == 0 && !style.JD_PRESERVE_LINE_FEEDS && first.startsWith("@") && isMarkdown == (first.startsWith("@param ") || first.startsWith("@throws ") || first.startsWith("@exception "))); if (isText) first = ""; }
    boolean isPre = false;
    for (int i = 0; i < lines.size(); i++) {
      Line line = lines.get(i); for (Matcher m = PRE.matcher(line.text); m.find(); ) isPre = !m.group().equals("</pre>"); String front = i == 0 ? first : deep; if (!line.isEmpty()) { out.add(front + line.text); continue; } if (!style.JD_KEEP_EMPTY_LINES) continue; if (line.isCode || isPre) { out.add(""); continue; }
      int next = i; while (next < lines.size() && lines.get(next).isEmpty()) next++; out.add(style.JD_P_AT_EMPTY_LINES && !isMarkdown && next < lines.size() && hasText(lines.subList(0, i)) && !isMarkup(lines.get(next).text.strip()) ? front + "<p>" : "");
    }
  }
  /** The paragraphs, joined and broken again at the right margin. A line that begins with a tag of HTML begins a paragraph and ends it; behind the begin of a list, and behind what is to be done, all stays. */
  private List<Line> filled(List<Line> lines, String front, int first, int deep, boolean isSplit) {
    // Broken without the name of the tag before it, its first line may have room behind that name: then it stays so.
    if (isSplit) { List<Line> plain = filled(new ArrayList<>(lines), "", deep, deep, false); if (!plain.isEmpty() && plain.getFirst().text.length() <= room(first)) return plain; }
    List<Line> out = new ArrayList<>(); StringBuilder now = new StringBuilder(); boolean isKept = false, isDescription = front.isEmpty() && first == 0;
    isTight = false; if (style.JD_PRESERVE_LINE_FEEDS) for (int i = 0; i < lines.size(); i++) if ((i == 0 ? front.length() : 0) + lines.get(i).text.length() > most(i == 0 ? first : deep, deep, i == 0)) isTight = true;
    // The first line loses its depth as soon as one line is too long.
    if (isMarkdown && isDescription && style.JD_PRESERVE_LINE_FEEDS && hasText(lines) && lines.stream().anyMatch(l -> l.text.length() > room(0))) { int i = 0; while (lines.get(i).isEmpty()) i++; lines.set(i, new Line(lines.get(i).text.stripLeading(), lines.get(i).isCode, true)); }
    if (isMarkdown) lines = fenced(lines, front.isEmpty());
    for (int i = 0; i < lines.size(); i++) {
      Line l = lines.get(i); boolean isRaw = isMarkdown && (!isDescription || hasText(out) || !now.isEmpty() || style.JD_PRESERVE_LINE_FEEDS || l.text.stripLeading().startsWith("|")); String text = i == 0 && !front.isEmpty() ? l.text : l.text.strip(), before = i == 0 ? front : ""; boolean isBegin = isMarkup(text), isHeading = isMarkdown && text.stripLeading().startsWith("#"), isAlone = (isBegin || PARAGRAPH.matcher(text).matches() && (!isMarkdown || !l.text.startsWith(" "))) && before.isEmpty() || isHeading || SNIPPET.matcher(text).find();
      isKept |= before.isEmpty() && (isMarkup(behind(text)) && LIST.matcher(behind(text)).lookingAt() || LATER.matcher(behind(text)).lookingAt()); boolean stays = l.isEmpty() || isKept || l.isCode || isHeading && before.isEmpty() || (i + 1 < lines.size() && !isMarkdown ? lines.get(i + 1).isCode : code(text, 0) > 0);
      if (stays || isAlone || style.JD_PRESERVE_LINE_FEEDS) end(out, now, first, deep); if (stays) { out.add(new Line(before + (isMarkdown && !isRaw ? text : l.text), l.isCode, l.isStarred)); continue; }
      if (isMarkdown) { if (STARTS.matcher(text).lookingAt()) end(out, now, first, deep); if (now.isEmpty() && isRaw && (i > 0 || isDescription || style.JD_PRESERVE_LINE_FEEDS)) text = l.text; } if (!now.isEmpty()) now.append(' '); now.append(before).append(text);
      // Behind the name of a known tag only the first line is cut off; what is left of the line counts as a line of the text.
      int at = isSplit && out.isEmpty() && now.length() > most(first, deep, true) ? gap(now.toString(), room(first)) : 0;
      if (at > 0) { List<Line> rest = new ArrayList<>(lines.subList(i + 1, lines.size())); rest.addFirst(new Line(now.substring(at + 1).strip())); out.add(new Line(now.substring(0, at).stripTrailing())); out.addAll(filled(rest, "", deep, deep, false)); return out; }
      if (isAlone) end(out, now, first, deep);
    }
    end(out, now, first, deep); return out;
  }
  /** Which lines of /// are code? Behind the front of a tag nothing begins. */
  private static List<Line> fenced(List<Line> lines, boolean isAlone) {
    List<Line> out = new ArrayList<>(); int code = 0; String fence = null;
    for (Line l : lines) {
      String own = l.text.strip(); Matcher begin = FENCE.matcher(l.text); boolean isCode = fence != null || code > 0;
      if (fence != null) { if (begin.lookingAt() && begin.group(1).startsWith(fence) && own.length() == begin.group(1).length()) fence = null; }
      else if (code == 0 && (isAlone || !out.isEmpty()) && begin.lookingAt()) { fence = begin.group(1); isCode = true; } else code = code(own, code);
      out.add(new Line(l.text, isCode, true));
    }
    return out;
  }
  private void end(List<Line> out, StringBuilder paragraph, int first, int deep) {
    String text = paragraph.toString(); paragraph.setLength(0); boolean isFirst = out.isEmpty(), isBroken = false; if (!isFirst) first = deep;
    for (int most = most(first, deep, isFirst), room = room(first); (isMarkdown || isBroken ? text.stripTrailing() : text.strip()).length() > most; most = room - 1, isBroken = true) { int at = gap(text, room); if (at <= 0) break; String line = text.substring(0, at).stripTrailing(); out.add(new Line(isMarkdown && isFirst && !isBroken ? line.stripLeading() : line)); text = text.substring(at + 1); if (isMarkdown && isFirst && !isBroken && first > 0) text = text.stripLeading(); room = room(deep); }
    if (!text.isBlank()) out.add(new Line(isBroken && !isMarkdown ? text.strip() : text.stripTrailing()));
  }
  private int room(int deep) { return style.RIGHT_MARGIN - column - (isMarkdown ? 4 : style.JD_LEADING_ASTERISKS_ARE_ENABLED ? 3 : 0) - deep; }
  /** With the lines kept: one of them is too long, so that all are broken anew. */
  private boolean isTight;
  /** How long a text may be to stay in one line: one that just fills it stays only where the lines are kept, and behind the name of a known tag. */
  private int most(int first, int deep, boolean isFirst) { boolean isTag = isFirst && first > 0 && first != deep; return style.JD_PRESERVE_LINE_FEEDS && !isTight ? room(isTag ? 0 : first) : isTag ? room(first) : room(first) - 1; }
  /** The blank to break at: the last one with room before it, but none within {@link A b} or what hangs on it, except in one that begins the line; else the first one. */
  private static int gap(String text, int room) {
    int at = text.lastIndexOf(' ', room), last = 0, before = -1;
    for (int from = text.indexOf("{@"); from >= 0 && from < at; ) {
      int end = from, open = 0; do { if (text.charAt(end) == '{') open++; else if (text.charAt(end) == '}') open--; end++; } while (end < text.length() && open > 0);
      int blank = text.lastIndexOf(' ', from); if (blank >= last) before = blank; if (at < end) { if (before > 0) at = before; break; } last = end; from = text.indexOf("{@", end);
    }
    return at >= 0 ? at : text.indexOf(' ', Math.max(1, room));
  }
  /** The text behind the first star, when there is one: what begins there counts like the begin of the line. */
  private static String behind(String text) { return text.substring(text.indexOf('*') + 1).stripLeading(); }
  private static boolean hasText(List<Line> lines) { for (Line l : lines) if (!l.isEmpty()) return true; return false; }
  private static boolean isMarkup(String line) { return MARKUP.matcher(line).lookingAt(); }
}
