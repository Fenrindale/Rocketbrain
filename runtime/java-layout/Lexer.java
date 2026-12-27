import java.util.ArrayList;
import java.util.List;

/** Cuts a text into tokens and comments. It never fails: what is no token of Java is one of the kind UNKNOWN. A first line "#!/usr/bin/java" is a comment. A ">" always stands alone, the parser joins it with its neighbours. */
final class Lexer {
  final List<Node> tokens = new ArrayList<>(), comments = new ArrayList<>();
  /** For each comment: how many tokens stand before it. */
  final List<Integer> places = new ArrayList<>();
  private final String text; private final int end; private int at;

  Lexer(String text) {
    this.text = text; end = text.length();
    while (true) {
      while (at < end && isBlank(text.charAt(at))) at++;
      if (at >= end) break;
      int from = at; Kind kind = next();
      if (kind.isComment()) { comments.add(new Node(kind, from, at)); places.add(tokens.size()); } else tokens.add(new Node(kind, from, at));
    }
    tokens.add(new Node(Kind.END, end, end));
  }
  static boolean isBlank(char c) { return c == ' ' || c == '\n' || c == '\t' || c == '\f' || c == '\r'; }

  private char peek(int more) { return at + more < end ? text.charAt(at + more) : 0; }
  private boolean has(String word) { return text.startsWith(word, at); }

  private Kind next() {
    char c = text.charAt(at); if (at == 0 && has("#!")) return line();
    if (c == '/') {
      if (peek(1) == '/') return peek(2) == '/' ? markdown() : line();
      if (peek(1) == '*') { boolean isDoc = peek(2) == '*' && peek(3) != '/'; int close = text.indexOf("*/", at + 2); at = close < 0 ? end : close + 2; return isDoc ? Kind.DOC_COMMENT : Kind.BLOCK_COMMENT; }
    }
    if (c == '"') return has("\"\"\"") ? block() : quoted('"', Kind.TEXT);
    if (c == '\'') return quoted('\'', Kind.CHARACTER);
    if (isDigit(c) || c == '.' && isDigit(peek(1))) return number();
    if (Character.isJavaIdentifierStart(c) || Character.isHighSurrogate(c) || c == '\\' && peek(1) == 'u') {
      int from = at++; while (at < end && (Character.isJavaIdentifierPart(text.charAt(at)) || Character.isSurrogate(text.charAt(at)) || text.charAt(at) == '\\' && peek(1) == 'u')) at++;
      return Kind.KEYWORDS.getOrDefault(text.substring(from, at), Kind.IDENTIFIER);
    }
    return sign(c);
  }
  private Kind line() { int close = text.indexOf('\n', at); at = close < 0 ? end : close; if (at > 0 && text.charAt(at - 1) == '\r') at--; return Kind.LINE_COMMENT; }
  /** Lines with three slashes that follow each other are one comment. */
  private Kind markdown() {
    while (true) { line(); int next = at; while (next < end && isBlank(text.charAt(next)) && text.charAt(next) != '\n') next++; if (next >= end) break; next++; while (next < end && isBlank(text.charAt(next)) && text.charAt(next) != '\n') next++;
      if (!text.startsWith("///", next)) break; at = next; }
    return Kind.MARKDOWN_COMMENT;
  }
  private Kind quoted(char quote, Kind kind) {
    at++; while (at < end) { char c = text.charAt(at); if (c == '\n' || c == '\r') return kind; at++; if (c == quote) return kind; if (c == '\\' && at < end && text.charAt(at) != '\n' && text.charAt(at) != '\r') at++; }
    return kind;
  }
  private Kind block() { at += 3; while (at < end && !has("\"\"\"")) at += text.charAt(at) == '\\' ? 2 : 1; at = Math.min(end, at + 3); return Kind.TEXT_BLOCK; }
  private static boolean isDigit(char c) { return c >= '0' && c <= '9'; }
  private Kind number() {
    boolean isHex = has("0x") || has("0X"); if (isHex) at += 2;
    while (at < end) { char c = text.charAt(at);
      if ((c == '+' || c == '-') && (isHex ? "pP" : "eE").indexOf(text.charAt(at - 1)) >= 0) at++;
      else if (c == '.' ? peek(1) != '.' && !(Character.isJavaIdentifierStart(peek(1)) && "eEfFdD".indexOf(peek(1)) < 0 && !isHex) : Character.isLetterOrDigit(c) || c == '_') at++; else break; }
    return Kind.NUMBER;
  }
  private static final Kind[] SIGNS = java.util.Arrays.stream(Kind.values()).filter(k -> k.word != null && !Character.isLetter(k.word.charAt(0)) && (k == Kind.GT || k.word.charAt(0) != '>'))
    .sorted((a, b) -> b.word.length() - a.word.length()).toArray(Kind[]::new);
  private Kind sign(char c) { for (Kind k : SIGNS) if (k.word.charAt(0) == c && has(k.word)) { at += k.word.length(); return k; } at++; return Kind.UNKNOWN; }
}
