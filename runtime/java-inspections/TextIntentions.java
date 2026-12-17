import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Comments, strings, and how arguments and parameters stand in lines. */
final class TextIntentions {
  private final Intentions i; private final String end;
  TextIntentions(Intentions i) { this.i = i; end = i.end; }

  // ---- comments
  void comments() {
    Comment c = i.comment(); if (c == null || c.isDocComment()) return; int from = c.getStartPosition(), line = i.text.lastIndexOf('\n', from - 1) + 1; String in = i.indent(from), own = i.text(c); boolean alone = i.text.substring(line, from).isBlank();
    if (c.isLineComment()) {
      List<Comment> all = new ArrayList<>(List.of(c)); if (alone) for (int step : new int[] { -1, 1 }) for (Comment next = beside(c, step); next != null; next = beside(next, step)) all.add(step < 0 ? 0 : all.size(), next);
      List<String> lines = new ArrayList<>(); for (Comment one : all) lines.add(i.text(one).substring(2).replace("*/", "* /").stripTrailing()); int start = all.get(0).getStartPosition(), stop = Code.end(all.get(all.size() - 1));
      i.offer("Replace with block comment", p -> p.fix("", start, stop, lines.size() == 1 ? "/*" + lines.get(0) + (lines.get(0).startsWith(" ") ? " " : "") + "*/" : "/*" + end + lines.stream().map(x -> in + x + end).reduce("", String::concat) + in + "*/"));
      ASTNode next = NodeFinder.perform(i.unit, skip(stop), 0); while (next != null && !(next instanceof BodyDeclaration)) next = next.getParent();
      if (alone && next instanceof BodyDeclaration b && b.getJavadoc() == null && b.getStartPosition() == skip(stop)) i.offer("Replace with Javadoc comment", p -> p.fix("", start, stop, "/**" + end + lines.stream().map(x -> in + " *" + (x.startsWith(" ") || x.isEmpty() ? "" : " ") + x + end).reduce("", String::concat) + in + " */"));
    } else {
      List<String> lines = new ArrayList<>(); for (String one : own.substring(2, own.length() - 2).split("\\r?\\n", -1)) lines.add(one.strip().replaceFirst("^\\*\\s?", "")); while (lines.size() > 1 && lines.get(0).isEmpty()) lines.remove(0); while (lines.size() > 1 && lines.get(lines.size() - 1).isEmpty()) lines.remove(lines.size() - 1);
      int stop = Code.end(c), next = stop; while (next < i.text.length() && (i.text.charAt(next) == ' ' || i.text.charAt(next) == '\t')) next++; boolean last = next >= i.text.length() || i.text.charAt(next) == '\n' || i.text.charAt(next) == '\r';
      if (last && (alone || lines.size() == 1)) i.offer("Replace with end-of-line comment", c, lines.stream().map(x -> "//" + (x.isEmpty() ? "" : " " + x)).reduce((a, b) -> a + end + in + b).orElse("//"));
    }
    if (!alone) { int trimmed = i.text.substring(0, from).stripTrailing().length(); i.offer("Move comment to separate line", p -> { p.fix("", line + in.length(), line + in.length(), own + end + in); p.fix("", trimmed, Code.end(c), ""); }); }
  }
  /** The line comment that stands alone in the next line, or the one before. */
  private Comment beside(Comment c, int step) {
    int line = i.unit.getLineNumber(c.getStartPosition()) + step; for (Object item : i.unit.getCommentList()) if (item instanceof LineComment other && i.unit.getLineNumber(other.getStartPosition()) == line && i.text.substring(i.text.lastIndexOf('\n', other.getStartPosition() - 1) + 1, other.getStartPosition()).isBlank()) return other; return null;
  }
  private int skip(int at) { while (at < i.text.length() && Character.isWhitespace(i.text.charAt(at))) at++; return Math.min(at, i.text.length() - 1); }

  // ---- strings
  void offer() {
    Expression literal = i.node instanceof StringLiteral || i.node instanceof TextBlock ? (Expression) i.node : null; if (literal instanceof StringLiteral s) literal(s); if (literal instanceof TextBlock t) i.offer("Replace with regular string literal", t, quoted(t.getLiteralValue()).replaceAll("(?<!\\\\)((?:\\\\\\\\)*)\\\\n(?=.)", "$1\\\\n\" +" + java.util.regex.Matcher.quoteReplacement(end + i.indent(t) + i.step() + i.step()) + "\""));
    InfixExpression sum = i.expression(InfixExpression.class, n -> n.getOperator() == Operator.PLUS && Code.isString(n)); if (sum != null) { while (sum.getParent() instanceof InfixExpression up && up.getOperator() == Operator.PLUS && Code.isString(up)) sum = up; concatenation(sum); }
    if (i.node instanceof CharacterLiteral c && Code.outmost(c).getParent() instanceof InfixExpression up && Code.isString(up)) i.offer("Replace character literal with string", c, quoted(String.valueOf(c.charValue())));
    MethodInvocation format = i.expression(MethodInvocation.class, m -> Code.calls(m, "java.lang.String", "format")); if (format != null && (i.on(format.getName()) || literal != null)) formatted(format);
    lines(); wrapped();
  }
  private void literal(StringLiteral n) {
    String own = i.text(n); boolean alone = !(Code.outmost(n).getParent() instanceof InfixExpression); if (alone) i.copy("Copy string literal text to the clipboard", n.getLiteralValue());
    int cut = own.indexOf("\\n"); while (cut >= 0 && slashes(own, cut) % 2 != 0) cut = own.indexOf("\\n", cut + 2);
    // At the place after the line break that comes next behind the caret.
    for (int at = cut; at >= 0; at = own.indexOf("\\n", at + 2)) if (slashes(own, at) % 2 == 0 && at + 2 < own.length() - 1) { cut = at; if (n.getStartPosition() + at + 2 >= i.at) break; }
    if (cut >= 0 && cut + 2 < own.length() - 1) { int at = n.getStartPosition() + cut + 2; i.offer("Break string on '\\n'", p -> p.fix("", at, at, "\" +" + end + i.indent(n) + i.step() + i.step() + "\"")); }
    if (i.r.level >= 15 && alone) i.offer("Replace with text block", n, block(n.getLiteralValue(), i.indent(n) + i.step() + i.step()));
    java.util.regex.Matcher octal = java.util.regex.Pattern.compile("(?<!\\\\)(?:\\\\\\\\)*(\\\\([0-3]?[0-7]{1,2}))").matcher(own); while (octal.find()) if (i.at >= n.getStartPosition() + octal.start(1) && i.at <= n.getStartPosition() + octal.end(1)) { int from = n.getStartPosition() + octal.start(1), to = n.getStartPosition() + octal.end(1); String code = String.format("\\u%04x", Integer.parseInt(octal.group(2), 8)); i.offer("Replace octal escape with unicode escape", p -> p.fix("", from, to, code)); }
    java.util.regex.Matcher unicode = java.util.regex.Pattern.compile("\\\\u+([0-9a-fA-F]{4})").matcher(own); while (unicode.find()) { int from = n.getStartPosition() + unicode.start(), to = n.getStartPosition() + unicode.end(); char c = (char) Integer.parseInt(unicode.group(1), 16); if (i.at >= from && i.at <= to && !Character.isISOControl(c) && c != '"' && c != '\\') i.offer("Replace Unicode escape with character", p -> p.fix("", from, to, String.valueOf(c))); }
  }
  private static int slashes(String text, int at) { int n = 0; while (at - n > 0 && text.charAt(at - n - 1) == '\\') n++; return n; }
  static String quoted(String text) {
    StringBuilder out = new StringBuilder("\""); for (char c : text.toCharArray()) out.append(switch (c) { case '"' -> "\\\""; case '\\' -> "\\\\"; case '\n' -> "\\n"; case '\r' -> "\\r"; case '\t' -> "\\t"; case '\b' -> "\\b"; case '\f' -> "\\f"; default -> c < 32 ? String.format("\\u%04x", (int) c) : String.valueOf(c); }); return out.append('"').toString();
  }
  static String quoted(char c) { String text = quoted(String.valueOf(c)); return c == '"' ? "'\"'" : c == '\'' ? "'\\''" : "'" + text.substring(1, text.length() - 1) + "'"; }
  /** A text between three quotes. */
  private String block(String text, String in) {
    String[] lines = text.split("\n", -1); StringBuilder out = new StringBuilder("\"\"\"").append(end);
    for (int k = 0; k < lines.length; k++) { boolean last = k == lines.length - 1; String line = quoted(lines[k]); line = line.substring(1, line.length() - 1).replace("\\\"", "\"").replace("\"\"\"", "\\\"\"\""); if (line.endsWith(" ")) line = line.substring(0, line.length() - 1) + "\\s"; if (last && line.endsWith("\"")) line = line.substring(0, line.length() - 1) + "\\\""; out.append(line.isEmpty() && !last ? "" : in + line).append(last ? "" : end); }
    return out.append("\"\"\"").toString();
  }

  private void concatenation(InfixExpression n) {
    List<Expression> all = Intentions.operands(n); boolean constant = n.resolveConstantExpressionValue() != null, plain = all.stream().allMatch(item -> Code.bare(item) instanceof StringLiteral); if (all.stream().noneMatch(item -> Code.bare(item) instanceof StringLiteral || Code.bare(item) instanceof CharacterLiteral || Code.bare(item) instanceof NumberLiteral)) return;
    i.copy("Copy string concatenation text to the clipboard", all.stream().map(item -> Code.bare(item) instanceof StringLiteral s ? s.getLiteralValue() : item.resolveConstantExpressionValue() != null ? String.valueOf(item.resolveConstantExpressionValue()) : "?").reduce("", String::concat));
    // Two literals around the sign at the caret become one.
    for (int k = 1; k < all.size(); k++) if (i.at >= Code.end(all.get(k - 1)) && i.at <= all.get(k).getStartPosition() && all.get(k - 1) instanceof StringLiteral a && all.get(k) instanceof StringLiteral b) i.offer("Join concatenated string literals", p -> p.fix("", a.getStartPosition(), Code.end(b), i.text(a).substring(0, a.getLength() - 1) + i.text(b).substring(1)));
    if (plain && i.r.level >= 15) i.offer("Replace with text block", n, block((String) n.resolveConstantExpressionValue(), i.indent(n) + i.step() + i.step()));
    StringBuilder out = new StringBuilder("new StringBuilder()"); for (Piece item : pieces(all)) out.append(".append(").append(item.code).append(")"); i.offer("Replace '+' with 'StringBuilder.append()'", n, out.append(".toString()").toString());
    StringBuilder format = new StringBuilder(), message = new StringBuilder(); List<String> values = new ArrayList<>();
    for (Piece item : pieces(all)) {
      if (item.own instanceof StringLiteral s) { String own = i.text(s), text = own.substring(1, own.length() - 1); format.append(text.replace("%", "%%")); message.append(text.replace("'", "''").replace("{", "'{'")); continue; } if (item.own instanceof CharacterLiteral c) { String text = quoted(String.valueOf(c.charValue())); text = text.substring(1, text.length() - 1); format.append(text.replace("%", "%%")); message.append(text.replace("'", "''").replace("{", "'{'")); continue; }
      ITypeBinding t = item.type; format.append(t != null && Code.isWhole(t) && !t.getName().equals("char") || Code.is(t, "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte") ? "%d" : Code.isPrimitive(t, "char") ? "%c" : "%s"); message.append('{').append(values.size()).append('}'); values.add(item.code);
    }
    String with = String.join(", ", values); if (i.r.level >= 15) i.offer("Replace '+' with 'formatted()'", n, "\"" + format + "\".formatted(" + with + ")"); else if (!constant) i.offer("Replace '+' with 'String.format()'", n, "String.format(\"" + format + "\", " + with + ")");
    if (constant) return;
    i.offer("Replace '+' with 'java.text.MessageFormat.format()'", n, "~java.text.MessageFormat.format(\"" + message + "\", " + with + ")");
  }
  /** Operands before the first string are added up as numbers. */
  private record Piece(Expression own, String code, ITypeBinding type) {}
  private List<Piece> pieces(List<Expression> all) {
    int first = 0; while (first < all.size() - 1 && !Code.isString(all.get(first))) first++; List<Piece> pieces = new ArrayList<>(); if (first < 2) first = 0; else { ITypeBinding t = Code.type(all.get(0)); for (Expression item : all.subList(0, first)) if (t != Code.type(item)) t = null; pieces.add(new Piece(null, i.r.text(all.get(0).getStartPosition(), Code.end(all.get(first - 1))), t)); }
    for (Expression item : all.subList(first, all.size())) pieces.add(new Piece(Code.bare(item), i.bare(item), Code.type(item))); return pieces;
  }
  /** String.format("%s is %d", a, b) → a + " is " + b */
  private void formatted(MethodInvocation n) {
    if (n.arguments().isEmpty() || !(n.arguments().get(0) instanceof StringLiteral s)) return; List<String> parts = new ArrayList<>(); String own = i.text(s), text = own.substring(1, own.length() - 1); StringBuilder words = new StringBuilder(); int next = 1;
    for (int at = 0; at < text.length(); at++) {
      if (text.charAt(at) != '%') { words.append(text.charAt(at)); continue; } if (at + 1 >= text.length()) return; char kind = text.charAt(++at); if (kind == '%') { words.append('%'); continue; } if (kind != 's' || next >= n.arguments().size()) return;
      if (!words.isEmpty() || parts.isEmpty() && !Code.isString((Expression) n.arguments().get(next))) { parts.add("\"" + words + "\""); words.setLength(0); } parts.add(i.in((Expression) n.arguments().get(next++), 13));
    }
    if (next != n.arguments().size() || next == 1) return; if (!words.isEmpty()) parts.add("\"" + words + "\""); i.offer("Replace 'String.format()' with concatenation", n, i.wrapped(String.join(" + ", parts), 12, n));
  }

  // ---- arguments and parameters
  private void lines() {
    ASTNode up = i.node; while (up != null && !(up instanceof Statement) && !(up instanceof MethodInvocation m && inside(m.arguments())) && !(up instanceof ClassInstanceCreation c && inside(c.arguments())) && !(up instanceof MethodDeclaration d && inside(d.parameters())) && !(up instanceof RecordDeclaration r && inside(r.recordComponents())) && !(up instanceof ArrayInitializer a && a.expressions().size() > 1 && i.at > a.getStartPosition() && i.at < Code.end(a))) { if (up instanceof BodyDeclaration && !(up instanceof MethodDeclaration) && !(up instanceof RecordDeclaration)) return; up = up.getParent(); }
    List<?> all = up instanceof MethodInvocation m ? m.arguments() : up instanceof ClassInstanceCreation c ? c.arguments() : up instanceof MethodDeclaration d ? d.parameters() : up instanceof RecordDeclaration r ? r.recordComponents() : up instanceof ArrayInitializer a ? a.expressions() : List.of(); if (all.size() < 2) return; String what = up instanceof ArrayInitializer ? "array elements" : up instanceof RecordDeclaration ? "record components" : up instanceof MethodDeclaration ? "parameters" : "arguments", in = i.indent(up) + i.step() + i.step();
    ASTNode first = (ASTNode) all.get(0), last = (ASTNode) all.get(all.size() - 1); boolean array = up instanceof ArrayInitializer; int open = array ? up.getStartPosition() : i.text.lastIndexOf('(', first.getStartPosition() - 1), close = array ? Code.end(up) - 1 : i.text.indexOf(')', Code.end(last)); if (i.hasComment(open, close)) return; List<String> texts = new ArrayList<>(); for (Object item : all) texts.add(i.text((ASTNode) item)); boolean apart = true, together = true;
    for (int k = 1; k < all.size(); k++) { boolean broken = i.r.text(Code.end((ASTNode) all.get(k - 1)), ((ASTNode) all.get(k)).getStartPosition()).contains("\n"); apart &= broken; together &= !broken; }
    // Parameters stand below each other, record components on lines of their own.
    boolean parts = up instanceof RecordDeclaration; String next = !(up instanceof MethodDeclaration) ? in : i.indent(first) + " ".repeat(first.getStartPosition() - i.text.lastIndexOf('\n', first.getStartPosition()) - 1 - i.indent(first).length());
    if (!apart) i.offer("Put " + what + " on separate lines", p -> p.fix("", open + 1, close, (parts ? end + in : "") + String.join("," + end + next, texts) + (parts ? end + i.indent(open) : ""))); if (!together || i.r.text(open, first.getStartPosition()).contains("\n")) i.offer("Put " + what + " on one line", p -> p.fix("", open + 1, close, String.join(", ", texts)));
  }
  /** Whether the caret stands between the parentheses, not in something with parentheses of its own. */
  private boolean inside(List<?> all) { return all.size() > 0 && i.at > i.text.lastIndexOf('(', ((ASTNode) all.get(0)).getStartPosition() - 1) && i.at <= i.text.indexOf(')', Code.end((ASTNode) all.get(all.size() - 1))); }
  private void wrapped() {
    ASTNode up = i.node; while (up != null && !(up instanceof Statement) && !(up instanceof MethodInvocation m && inside(m.arguments()))) up = up.getParent(); if (!(up instanceof MethodInvocation n) || Code.method(n) == null || !Code.method(n).isVarargs()) return; ITypeBinding[] wanted = n.resolveMethodBinding().getParameterTypes(); int first = wanted.length - 1; List<?> all = n.arguments(); if (all.size() <= first) return;
    ITypeBinding t = wanted[first], own = Code.type((Expression) all.get(first)); if (all.size() == first + 1 && own != null && own.isArray() || !t.getElementType().getErasure().isEqualTo(t.getElementType())) return; int from = ((ASTNode) all.get(first)).getStartPosition(), to = Code.end((ASTNode) all.get(all.size() - 1));
    i.offer("Wrap vararg arguments with explicit array creation", p -> p.fix("", from, to, "new " + i.type(t.getElementType()) + "[]{" + i.r.text(from, to) + "}"));
  }
}
