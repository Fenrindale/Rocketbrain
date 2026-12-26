import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.JavaCore;
import org.eclipse.jdt.core.compiler.IProblem;
import org.eclipse.jdt.core.dom.*;

/** Inspections of comments, Javadoc and the way characters are written. */
final class DeclarationText {
  private final Report r;
  DeclarationText(Report report) { r = report; }

  // ---- escapes in literals
  void string(StringLiteral n) { if (r.on("UnnecessaryStringEscape")) unescape(n, plain(n.getEscapedValue(), '\'')); }
  void character(CharacterLiteral n) { if (r.on("UnnecessaryStringEscape") && r.on("UnnecessaryStringEscape.reportChars")) unescape(n, plain(n.getEscapedValue(), '"')); }
  private static List<Integer> plain(String text, char mark) { List<Integer> found = new ArrayList<>(); for (int at = 1; at < text.length() - 2; at++) if (text.charAt(at) == '\\') { if (text.charAt(at + 1) == mark) found.add(at); at++; } return found; }
  /** In a text block three quotes in a row would end it, so one of them keeps its backslash. */
  void block(TextBlock n) {
    if (!r.on("UnnecessaryStringEscape")) return; String text = n.getEscapedValue(); List<Integer> found = new ArrayList<>(); int before = 0;
    for (int at = 3; at < text.length() - 3; at++) {
      // Quotes with only spaces between them count as a row, too.
      char own = text.charAt(at); if (own == '"') before++; else if (own != ' ' && own != '\t' && own != '\\') before = 0; if (own != '\\') continue; if (text.charAt(at + 1) == '\'') found.add(at);
      if (text.charAt(at + 1) == '"') { int after = 0; for (int next = at + 2; next < text.length() && after < 2; after++) if (text.charAt(next) == '"') next++; else if (text.startsWith("\\\"", next)) next += 2; else break; if (before + after < 2) found.add(at); }
      before = 0; at++;
    }
    unescape(n, found);
  }
  private void unescape(Expression n, List<Integer> places) {
    int start = n.getStartPosition(); for (int at : places) { Report.Problem problem = r.add("UnnecessaryStringEscape", start + at, start + at + 2, "'" + r.text.charAt(start + at + 1) + "' needs no backslash here"); for (int other : places) problem.fix("Remove unnecessary escaping", start + other, start + other + 1, ""); }
  }

  private static final Pattern UNICODE = Pattern.compile("(?<!\\\\)(?:\\\\\\\\)*(\\\\u+([0-9a-fA-F]{4}))");
  void unicode() {
    if (!r.on("UnnecessaryUnicodeEscape") || !r.text.contains("\\u")) return; Matcher found = UNICODE.matcher(r.text);
    while (found.find()) {
      char own = (char) Integer.parseInt(found.group(2), 16); if (!isSeen(own)) continue; String name = own == '\n' ? "new line character" : own == '\t' ? "tab character" : own == ' ' ? "space character" : "'" + own + "'";
      boolean isTab = own == '\t' && NodeFinder.perform(r.unit, found.start(1), 0) instanceof Expression n && (n instanceof StringLiteral || n instanceof TextBlock);
      r.add("UnnecessaryUnicodeEscape", found.start(1), found.end(1), "'" + found.group(1) + "' can be written as " + name).fix("Replace with " + name, found.start(1), found.end(1), isTab ? "\\t" : String.valueOf(own));
    }
  }
  /** Whether a character can be told from others when it stands in the text itself. */
  private static boolean isSeen(char c) {
    if (c == '\n' || c == '\t' || c == ' ') return true; if (c == '\uFFFD') return false; Character.UnicodeBlock block = Character.UnicodeBlock.of(c);
    if (block == Character.UnicodeBlock.COMBINING_DIACRITICAL_MARKS || block == Character.UnicodeBlock.COMBINING_DIACRITICAL_MARKS_EXTENDED || block == Character.UnicodeBlock.COMBINING_DIACRITICAL_MARKS_SUPPLEMENT || block == Character.UnicodeBlock.COMBINING_MARKS_FOR_SYMBOLS || block == Character.UnicodeBlock.COMBINING_HALF_MARKS) return false;
    return switch (Character.getType(c)) { case Character.CONTROL, Character.FORMAT, Character.SURROGATE, Character.PRIVATE_USE, Character.UNASSIGNED, Character.SPACE_SEPARATOR, Character.LINE_SEPARATOR, Character.PARAGRAPH_SEPARATOR -> false; default -> true; };
  }

  // ---- comments
  void comments() {
    List<LineComment> lines = new ArrayList<>(); boolean isFirst = true;
    for (Object item : r.unit.getCommentList()) {
      ASTNode comment = (ASTNode) item; boolean isTop = isFirst && r.text.substring(0, comment.getStartPosition()).isBlank(); isFirst = false;
      if (comment instanceof LineComment line) { if (!lines.isEmpty() && isApart(Code.end(lines.get(lines.size() - 1)), line.getStartPosition())) { code(lines); lines.clear(); } if (isAlone(line)) lines.add(line); continue; }
      if (comment instanceof BlockComment) block(comment); else if (comment instanceof Javadoc doc) { if (!isLost(doc)) { if (r.on("JavadocLinkAsPlainText")) links(doc); } else if (!isTop || r.on("DanglingJavadoc.!ignoreCopyright")) dangling(doc); if (r.on("JavadocBlankLines")) blank(doc); }
    }
    code(lines); unicode();
  }
  /** Whether no tool reads a Javadoc comment. The tree gives one to every declaration, also to local classes, initializers and the package of an ordinary file. */
  private boolean isLost(Javadoc doc) {
    ASTNode up = doc.getParent(); int at = doc.getStartPosition();
    // Around the members of a record the tree gives a comment to the wrong one or to none: then it belongs to what begins with it.
    if (up == null || up instanceof BodyDeclaration && up.getStartPosition() != at) up = NodeFinder.perform(r.unit, at, 1);
    if (up == null || up instanceof BodyDeclaration && up.getStartPosition() != at || !(up instanceof BodyDeclaration || up instanceof PackageDeclaration || up instanceof ModuleDeclaration)) return true;
    return up instanceof Initializer || up.getParent() instanceof TypeDeclarationStatement || up instanceof PackageDeclaration && !r.unit.types().isEmpty();
  }
  /** Whether two comments say different things. After an empty line a comment can belong to the member below it. */
  private boolean isApart(int end, int next) { String text = r.text(end, next); return !text.isBlank() || text.indexOf('\n') != text.lastIndexOf('\n') && MEMBER.matcher(r.text).region(next, r.text.length()).lookingAt() && !isInside(around(next)); }
  private static final Pattern MEMBER = Pattern.compile("(?:[ \\t]*//[^\\n]*\\n)++[ \\t]*[^\\s}/]");
  /** The body around a place. */
  private ASTNode around(int place) { ASTNode n = NodeFinder.perform(r.unit, place, 0); while (n != null && !(isInside(n) || n instanceof AbstractTypeDeclaration || n instanceof AnonymousClassDeclaration)) n = n.getParent(); return n; }
  private static boolean isInside(ASTNode body) { return body instanceof Block || body instanceof SwitchStatement; }
  private boolean isAlone(ASTNode comment) { int at = comment.getStartPosition(); while (at > 0 && r.text.charAt(at - 1) != '\n') if (!Character.isWhitespace(r.text.charAt(--at))) return false; return true; }
  private void dangling(Javadoc doc) {
    String text = r.text(doc); if (text.startsWith("/***") || text.length() < 5) return; int start = doc.getStartPosition(), end = Code.end(doc); boolean isMarkdown = text.startsWith("///");
    Report.Problem problem = r.add("DanglingJavadoc", start, start + 3, "The Javadoc comment belongs to no declaration"); remove(problem, "Remove dangling comment", start, end); problem = problem.other(); String title = isMarkdown ? "Replace with line comments" : "Replace with block comment";
    Matcher line = (isMarkdown ? MARKDOWN : STAR).matcher(text); if (!isMarkdown) problem.fix(title, start, start + 3, "/*"); while (line.find()) problem.fix(title, start + line.start(1), start + line.end(1), isMarkdown ? "//" : "");
  }
  private static final Pattern MARKDOWN = Pattern.compile("(?m)^[ \\t]*(///)"), STAR = Pattern.compile("\\n[ \\t]*(\\*)(?!/)");
  /** Takes a comment away, with its lines when nothing else stands there. */
  private void remove(Report.Problem problem, String title, int start, int end) {
    int from = start, to = end; while (from > 0 && " \t".indexOf(r.text.charAt(from - 1)) >= 0) from--; while (to < r.text.length() && " \t\r".indexOf(r.text.charAt(to)) >= 0) to++;
    boolean opens = from == 0 || r.text.charAt(from - 1) == '\n', closes = to == r.text.length() || r.text.charAt(to) == '\n'; problem.fix(title, opens && closes || closes ? from : start, opens && closes ? Math.min(to + 1, r.text.length()) : closes ? end : to, "");
  }

  // ---- code in comments
  private void block(ASTNode comment) {
    if (!r.on("CommentedOutCode")) return; int start = comment.getStartPosition(), end = Code.end(comment); String text = r.text(start + 2, end - 2); if (text.lines().filter(line -> !line.isBlank()).count() < least() || !closes(text) || !isCode(start, text)) return;
    Report.Problem problem = found(start, (int) text.lines().count()); remove(problem, "Delete comment", start, end); problem.other().fix("Uncomment code", start, start + 2, "").fix("Uncomment code", end - 2, end, "");
  }
  private int least() { return r.number("CommentedOutCode.minLines", 2); }
  private Report.Problem found(int start, int lines) { return r.add("CommentedOutCode", start, start + 2, "This comment is code of " + lines + " lines"); }
  /** The first comment of a row from which on everything can be read as code. */
  private void code(List<LineComment> lines) {
    if (lines.size() < least() || !r.on("CommentedOutCode")) return; StringBuilder text = new StringBuilder(); int[] starts = new int[lines.size()]; for (int i = 0; i < starts.length; i++) { starts[i] = text.length(); text.append(r.text(lines.get(i)).substring(2)).append('\n'); }
    if (!closes(text.toString())) return; int start = lines.get(0).getStartPosition(), end = Code.end(lines.get(lines.size() - 1));
    for (int i = 0; i < starts.length; i++) {
      String rest = text.substring(starts[i]); if (rest.isBlank() || rest.lines().filter(line -> !line.isBlank()).count() < least()) break; if (rest.lines().findFirst().orElse("").isBlank() || !isCode(start, rest)) continue; int from = lines.get(i).getStartPosition();
      Report.Problem problem = found(from, starts.length - i); remove(problem, "Delete comment", from, end); problem = problem.other(); for (LineComment line : lines.subList(i, starts.length)) problem.fix("Uncomment code", line.getStartPosition(), line.getStartPosition() + 2, ""); return;
    }
  }
  /** Code ends with a semicolon or a brace, whatever comments follow: most comments are ruled out by that. */
  private static boolean closes(String text) {
    String[] lines = text.split("\n"); for (int i = lines.length - 1; i >= 0; i--) { String line = lines[i].strip(); int comment = line.lastIndexOf("//"); boolean isDone = line.endsWith(";") || line.endsWith("}") || line.endsWith("*/"); if (isDone) return true; if (line.isEmpty() || comment == 0) continue; if (comment < 0) return false; line = line.substring(0, comment).strip(); return line.endsWith(";") || line.endsWith("}"); }
    return false;
  }
  private static final Pattern ADDRESS = Pattern.compile("(?m)^\\s*\\w+://");
  /** Between statements the text has to be statements, elsewhere members. */
  private boolean isCode(int place, String text) {
    if (ADDRESS.matcher(text).find()) return false; ASTNode around = around(place); if (!isInside(around)) return made(ASTParser.K_CLASS_BODY_DECLARATIONS, text) instanceof TypeDeclaration t && !t.bodyDeclarations().isEmpty() && isWhole(t);
    String own = text.strip(); boolean isCase = own.startsWith("case ") || own.startsWith("default"); if (!(made(ASTParser.K_STATEMENTS, isCase ? "switch (0) {" + text + "\n}" : text) instanceof Block b) || !isWhole(b)) return false; List<Statement> all = Code.list(isCase && b.statements().size() == 1 && b.statements().get(0) instanceof SwitchStatement s ? Code.list(b).get(0) : b);
    // One call of a method without an object, such as "see that(one);", is more likely a sentence when nobody knows the method.
    return !b.statements().isEmpty() && !(all.size() == 1 && Code.expression(all.get(0)) instanceof MethodInvocation m && m.getExpression() == null && own.length() == all.get(0).getLength() && !isKnown(around, m));
  }
  private static boolean isKnown(ASTNode place, MethodInvocation call) {
    Set<String> names = new HashSet<>(); for (ASTNode up = place; up != null; up = up.getParent()) {
      if (up instanceof MethodDeclaration m) m.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v) names.add(v.getName().getIdentifier()); } });
      List<IMethodBinding> all = new ArrayList<>(); for (ITypeBinding t = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; t != null; t = t.getSuperclass()) { for (IVariableBinding v : t.getDeclaredFields()) names.add(v.getName()); for (IMethodBinding m : t.getDeclaredMethods()) if (!m.isConstructor() && m.getName().equals(call.getName().getIdentifier()) && all.stream().noneMatch(one -> one.isSubsignature(m))) all.add(m); }
      if (all.isEmpty()) continue; if (all.size() > 1) all.removeIf(m -> m.isVarargs() || m.getParameterTypes().length != call.arguments().size()); return all.size() == 1 && (!all.get(0).isVarargs() || isNamed(call, names));
    }
    return false;
  }
  /** Whether all variables in a call exist. */
  private static boolean isNamed(MethodInvocation call, Set<String> names) {
    boolean[] isOdd = { false }; for (Object item : call.arguments()) ((ASTNode) item).accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { ASTNode up = n.getParent(); isOdd[0] |= !names.contains(n.getIdentifier()) && !(up instanceof MethodInvocation m && m.getName() == n || up instanceof FieldAccess f && f.getName() == n || up instanceof QualifiedName q && q.getName() == n); return true; } }); return !isOdd[0];
  }
  private static final Map<String, String> LATEST = new HashMap<>(JavaCore.getDefaultOptions()); static { JavaCore.setComplianceOptions(JavaCore.latestSupportedJavaVersion(), LATEST); }
  private static ASTNode made(int kind, String text) { ASTParser parser = ASTParser.newParser(AST.getJLSLatest()); parser.setKind(kind); parser.setCompilerOptions(LATEST); parser.setSource(text.toCharArray()); return parser.createAST(null); }
  private static boolean isWhole(ASTNode n) {
    // Without their class around them, a constructor looks like a method without a type and an abstract method like one without a body.
    if (n.getRoot() instanceof CompilationUnit u) for (IProblem problem : u.getProblems()) if (problem.isError() && problem.getID() != IProblem.MissingReturnType && problem.getID() != IProblem.MethodRequiresBody) return false;
    boolean[] odd = { false }; n.accept(new ASTVisitor() { @Override public void preVisit(ASTNode at) { odd[0] |= (at.getFlags() & (ASTNode.MALFORMED | ASTNode.RECOVERED)) != 0; } }); return !odd[0];
  }

  // ---- Javadoc
  private static final Pattern LINK = Pattern.compile("(?<!\\w)https?://(?:[\\w\\-.~:/?#@!$&%+,;=|]++|\\([\\w\\-.~:/?#@!$&%+,;=|]*\\))+"), TAGGED = Pattern.compile("(?s)<\\w+[\\s*]+\\w+\\s*=[^>]*>.*</\\w+>"), MAIL = Pattern.compile("(?s)(?<!\\w)mailto:\\S.*"), HIDDEN = Pattern.compile("(?is)\\{@code\\b(?:[^{}]++|\\{[^{}]*\\})*+(?:\\}|\\z)|<[a-z][\\w-]*\\s[^<>\"'=]*=(?:[^<>\"']++|\"[^\"]*\"|'[^']*')*+>|(?:\\A|\\n)[\\s*/]*@see\\b[^\\n]*(?:\\n(?![\\s*/]*@\\w)[^\\n]*)*+"), CODE = Pattern.compile("(`+)(?!`).*?(?<!`)\\1(?!`)|(?<!\\\\)\\[[^\\]]*\\]\\([^)]*\\)", Pattern.DOTALL);
  /** Addresses that stand in the text by themselves. What a tag with attributes begins ends with the last closing tag, whichever it is. A mail address takes the rest of the comment with it, and in Markdown an address in a link or in code does so too. */
  private void links(Javadoc doc) {
    String text = r.text(doc); if (!text.contains("://")) return; boolean isMarkdown = text.startsWith("///"); List<int[]> hidden = new ArrayList<>(); for (Pattern one : isMarkdown ? List.of(TAGGED, MAIL, HIDDEN, CODE) : List.of(TAGGED, MAIL, HIDDEN)) { Matcher found = one.matcher(text); while (found.find()) hidden.add(new int[] { found.start(), one == CODE && LINK.matcher(found.group()).find() ? text.length() : found.end() }); }
    Matcher found = LINK.matcher(text); while (found.find()) {
      int from = found.start(), to = found.end(); while (to > from && ".,:;!?".indexOf(text.charAt(to - 1)) >= 0) to--; if (text.startsWith("//", to - 2) && to - from < 9 || hidden.stream().anyMatch(one -> one[0] <= from && from < one[1])) continue; String address = text.substring(from, to); int start = doc.getStartPosition() + from;
      r.add("JavadocLinkAsPlainText", start, start + address.length(), "The address stands here as plain text").fix("Replace URL with link", start, start + address.length(), isMarkdown ? "[...](" + address + ")" : "<a href=\"" + address + "\">...</a>");
    }
  }
  /** What a line of a comment says, without the stars around it. */
  private static String said(String line, boolean isLast) { line = line.strip(); if (isLast && line.endsWith("*/")) line = line.substring(0, line.length() - 2); return line.replaceFirst("^/?\\*+", "").strip(); }
  // Tags that begin a paragraph of their own.
  private static final String PARTS = "(?:p|br|h[1-6]|ul|ol|li|dl|dd|table|th|td|pre|hr|div|blockquote|center|form|fieldset|address|noscript)";
  private static final Pattern OPENS = Pattern.compile("(?i)^<" + PARTS + "(?:\\s[^>]*)?(?<!/)>.*", Pattern.DOTALL), ENDS = Pattern.compile("(?i).*</?" + PARTS + "(?:\\s[^>]*)?/?>$", Pattern.DOTALL);
  // The tags whose text can have paragraphs, and those that only name something yet.
  private static final Pattern TOLD = Pattern.compile("@(?:param|return|throws|exception|author|deprecated)\\b.*"), NAMED = Pattern.compile("@(?:param|throws|exception)\\s+\\S+|@\\w+");
  /** An empty line shows nothing: it takes a tag to begin a new paragraph. */
  private void blank(Javadoc doc) {
    String text = r.text(doc); if (text.startsWith("///")) return; String[] lines = text.split("\n", -1); int at = doc.getStartPosition(), open = 0; String before = ""; boolean isPre = false, isSnippet = false, isInline = false, isTag = false, isShut = false;
    for (int i = 0; i < lines.length; at += lines[i].length() + 1, i++) {
      String own = said(lines[i], i == lines.length - 1); if (own.startsWith("@") && open == 0) { isTag = true; isShut = !TOLD.matcher(own).matches(); }
      if (own.isEmpty() && !before.isEmpty() && !isPre && !isSnippet && !isShut && i > 0 && lines[i].strip().startsWith("*")) {
        String next = "", last = ""; for (int j = i + 1; j < lines.length && last.isEmpty(); j++) if (next.isEmpty()) next = said(lines[j], j == lines.length - 1); else last = said(lines[j], j == lines.length - 1);
        if (!next.isEmpty() && !(isTag && (last.isEmpty() || NAMED.matcher(before).matches())) && !(next.startsWith("@") && open == 0) && !OPENS.matcher(next).matches() && !ENDS.matcher(before).matches() && !isInline) { int star = at + lines[i].indexOf('*'), stars = lines[i].strip().length(); r.add("JavadocBlankLines", star, star + stars, "An empty line doesn't begin a new paragraph in Javadoc").fix("Replace blank lines with <p>", star, star + stars, "* <p>"); }
      }
      before = own; isInline = false; for (int c = 0; c < own.length(); c++) { if (own.startsWith("{@", c) && open == 0) { open = 1; isSnippet = own.startsWith("{@snippet", c) || own.startsWith("{@link", c); } else if (own.charAt(c) == '{' && open > 0) open++; else if (own.charAt(c) == '}' && open > 0 && --open == 0) { isSnippet = false; isInline = c == own.length() - 1; } }
      String small = own.toLowerCase(java.util.Locale.ROOT); int pre = small.lastIndexOf("<pre"), closed = small.lastIndexOf("</pre"); if (pre >= 0 || closed >= 0) isPre = pre > closed;
    }
  }
}
