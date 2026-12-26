import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Patterns for dates and messages, and the indentation of text blocks. */
final class BugTexts extends ASTVisitor {
  private final Report r;
  BugTexts(Report report) { r = report; }

  @Override public boolean visit(MethodInvocation n) {
    IMethodBinding m = Code.method(n); if (m == null || n.arguments().isEmpty()) return true; Expression first = (Expression) n.arguments().get(0); String name = m.getName();
    if ((name.equals("ofPattern") && Code.is(m.getDeclaringClass(), "java.time.format.DateTimeFormatter") || name.equals("appendPattern") && Code.is(m.getDeclaringClass(), "java.time.format.DateTimeFormatterBuilder")) && r.on("IncorrectDateTimeFormat")) dates(first);
    if (name.equals("format") && n.arguments().size() > 1 && Modifier.isStatic(m.getModifiers()) && Code.is(m.getDeclaringClass(), "java.text.MessageFormat") && r.on("IncorrectMessageFormat")) message(first, n);
    return true;
  }
  @Override public boolean visit(ClassInstanceCreation n) {
    if (Code.is(Code.type(n), "java.text.MessageFormat") && !n.arguments().isEmpty() && r.on("IncorrectMessageFormat")) message((Expression) n.arguments().get(0), null); return true;
  }

  // ---- text blocks
  @Override public boolean visit(TextBlock n) {
    if (!r.on("InconsistentTextBlockIndent")) return true; List<int[]> lines = BugLiteral.lines(r.text, n); int indent = BugLiteral.indent(r.text, lines); if (indent == 0) return true;
    int[] first = lines.get(0); if (first[1] - first[0] < indent) return true;
    for (int[] line : lines) for (int i = 0; i < indent && line[1] - line[0] >= indent; i++) if (r.text.charAt(line[0] + i) != r.text.charAt(first[0] + i)) {
      ASTNode place = n; while (!(place instanceof Statement) && !(place instanceof BodyDeclaration)) place = place.getParent();
      int columns = 8; for (char c : r.line(place.getStartPosition()).substring(r.text.contains("\r\n") ? 2 : 1).toCharArray()) columns += c == '\t' ? 4 : 1;
      Report.Problem p = r.add("InconsistentTextBlockIndent", line[0] + i, line[0] + i + 1, "The lines of the text block are indented with different white space here");
      for (int[] own : lines) { boolean blank = BugLiteral.isBlank(r.text, own); p.fix("Indent text block with spaces only", own[0], blank ? own[1] : own[0] + indent, " ".repeat(columns)); }
      return true;
    }
    return true;
  }

  // ---- patterns of DateTimeFormatter
  // How often each letter may stand in a row.
  private static final Map<Character, Integer> MOST = Map.ofEntries(Map.entry('a', 1), Map.entry('c', 5), Map.entry('d', 2), Map.entry('e', 5), Map.entry('g', 19), Map.entry('h', 2), Map.entry('k', 2), Map.entry('m', 2), Map.entry('n', 19), Map.entry('q', 5), Map.entry('s', 2), Map.entry('u', 19), Map.entry('w', 2),
    Map.entry('x', 5), Map.entry('y', 19), Map.entry('z', 4), Map.entry('A', 19), Map.entry('D', 3), Map.entry('E', 5), Map.entry('F', 1), Map.entry('G', 5), Map.entry('H', 2), Map.entry('K', 2), Map.entry('L', 5), Map.entry('M', 5), Map.entry('N', 19), Map.entry('Q', 5), Map.entry('S', 9), Map.entry('W', 1), Map.entry('X', 5), Map.entry('Z', 5));
  private static final Map<Character, Set<Integer>> EXACT = Map.of('v', Set.of(1, 4), 'B', Set.of(1, 4, 5), 'O', Set.of(1, 4), 'V', Set.of(2));
  private void dates(Expression e) {
    String text = Code.string(e); if (text == null) return; BugLiteral own = BugLiteral.mixed(r, e); int depth = 0;
    for (int i = 0; i < text.length(); i++) {
      char c = text.charAt(i);
      if (c == '\'') { int end = text.indexOf('\'', i + 1); if (end < 0) { date(e, own, i, i + 1, "The quote is never closed"); return; } i = end; continue; }
      if (c == '[') depth++; if (c == ']' && --depth < 0) { depth = 0; date(e, own, i, i + 1, "Nothing opens this bracket"); } if (c == '{' || c == '}' || c == '#') date(e, own, i, i + 1, "'" + c + "' has no meaning yet and isn't allowed");
      if (!isLetter(c)) continue; int end = i; while (end < text.length() && text.charAt(end) == c) end++; int count = end - i;
      if (c == 'p') { if (end >= text.length() || !isLetter(text.charAt(end))) date(e, own, i, end, "Nothing that could be filled up stands behind 'p'"); }
      else if (EXACT.containsKey(c)) { if (!EXACT.get(c).contains(count)) date(e, own, i, end, "'" + c + "' can't stand " + times(count)); }
      else if (c == 'Y') { } else if (!MOST.containsKey(c)) date(e, own, i, end, "The letter '" + c + "' stands for nothing");
      else if (count > MOST.get(c)) date(e, own, i, end, "'" + c + "' can't stand " + times(count) + ", at most " + times(MOST.get(c)));
      i = end - 1;
    }
  }
  private static boolean isLetter(char c) { return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z'; }
  private static String times(int count) { return count == 1 ? "once" : count == 2 ? "twice" : count + " times"; }
  private void date(Expression e, BugLiteral own, int from, int to, String message) { if (own == null || !own.isWhole(from, to)) r.add("IncorrectDateTimeFormat", e, message + " in this pattern for dates").more(); else r.add("IncorrectDateTimeFormat", own.start(from), own.end(from, to), message + " in this pattern for dates").more(); }

  // ---- patterns of MessageFormat
  private static final Set<String> KINDS = Set.of("", "number", "date", "time", "choice", "list", "dtf_date", "dtf_time", "dtf_datetime", "basic_iso_date", "iso_local_date", "iso_offset_date", "iso_date", "iso_local_time", "iso_offset_time", "iso_time", "iso_local_date_time", "iso_offset_date_time", "iso_zoned_date_time", "iso_date_time", "iso_ordinal_date", "iso_week_date", "iso_instant", "rfc_1123_date_time");
  private record Trouble(int from, int to, String message) {}
  /** What a pattern asks for, and what is wrong with it: after a real mistake the arguments aren't looked at. */
  private static final class Asked { final List<Integer> numbers = new ArrayList<>(); final List<Trouble> weak = new ArrayList<>(); Trouble mistake; }
  /** A pattern and where each of its characters stands. A part of a choice has lost its quotes. */
  private record Part(String text, int[] from, int[] to) {
    static Part of(String text) { int[] from = new int[text.length()], to = new int[from.length]; for (int i = 0; i < from.length; i++) { from[i] = i; to[i] = i + 1; } return new Part(text, from, to); }
    Part inside(int start, int end) {
      StringBuilder kept = new StringBuilder(); int[] at = new int[end - start], behind = new int[end - start];
      for (int i = start; i < end; i++) { boolean isPair = text.charAt(i) == '\'' && i + 1 < end && text.charAt(i + 1) == '\''; if (text.charAt(i) == '\'' && !isPair) continue; at[kept.length()] = from[i]; if (isPair) i++; behind[kept.length()] = to[i]; kept.append(text.charAt(i)); }
      return new Part(kept.toString(), at, behind);
    }
    Trouble trouble(int start, int end, String message) { return new Trouble(start < text.length() ? from[start] : to[start - 1], end > start ? to[end - 1] : start < text.length() ? from[start] : to[start - 1], message); }
  }

  private void message(Expression e, MethodInvocation call) {
    if (e instanceof ParenthesizedExpression) return; Expression written = e; IVariableBinding v = Code.variable(e);
    if (v != null) { VariableDeclaration made = BugCode.declaration(r, v); if (made == null || made.getInitializer() == null && !BugCode.isLocal(v)) return; if (Modifier.isFinal(v.getModifiers()) && made.getInitializer() != null) written = made.getInitializer(); else if (!BugCode.isLocal(v)) return; }
    // The places are those in the file, so a literal is read as it is written.
    boolean plain = written instanceof StringLiteral || written instanceof TextBlock; int before = written instanceof TextBlock ? 3 : 1;
    String text = plain ? r.text.substring(written.getStartPosition() + before, Code.end(written) - before) : text(written, false, 0); if (text == null) return;
    int start = plain ? written.getStartPosition() + before : -1; Asked asked = read(Part.of(text)); for (Trouble t : asked.weak) message(e, start, t); if (asked.mistake != null) message(e, start, asked.mistake);
    if (call == null || asked.mistake != null) return; List<Expression> given = BugCode.arguments(call).subList(1, call.arguments().size()); if (given.size() == 1 && Code.type(given.get(0)) != null && Code.type(given.get(0)).isArray()) return;
    List<String> missing = new ArrayList<>(); for (int number : asked.numbers) if (number >= given.size() && !missing.contains(String.valueOf(number))) missing.add(String.valueOf(number));
    if (!missing.isEmpty()) r.add("IncorrectMessageFormat", call.getName(), "The pattern asks for " + (missing.size() == 1 ? "argument " : "arguments ") + String.join(", ", missing) + ", which nobody gives");
    for (int i = 0; i < given.size(); i++) if (!asked.numbers.contains(i)) r.add("IncorrectMessageFormat", given.get(i), "The pattern never uses argument " + i);
  }
  private void message(Expression e, int start, Trouble t) { if (start < 0) r.add("IncorrectMessageFormat", e, t.message); else r.add("IncorrectMessageFormat", start + t.from, start + t.to, t.message); }

  /** The text an expression is known to give here. Glued together, null and numbers are texts too. */
  private String text(Expression e, boolean glued, int depth) {
    Object value = e == null ? null : e.resolveConstantExpressionValue(); if (value != null || e == null || depth > 5) return value == null ? null : String.valueOf(value); e = BugCode.inner(e);
    if (e instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.PLUS && (Code.isString(x.getLeftOperand()) || Code.isString(x.getRightOperand()))) {
      StringBuilder all = new StringBuilder(); for (Expression one : BugCode.operands(x)) { String part = text(one, true, depth + 1); if (part == null) return null; all.append(part); } return all.toString();
    }
    return glued && e instanceof NullLiteral ? "null" : BugCode.isLocal(Code.variable(e)) ? text(BugCode.valueAt(r, e), glued, depth + 1) : null;
  }

  /** Reads a pattern the way MessageFormat does. */
  private static Asked read(Part p) {
    Asked asked = new Asked(); String text = p.text; boolean quoted = false; int quote = -1, open = -1, nested = 0;
    for (int i = 0; i < text.length(); i++) {
      char c = text.charAt(i);
      if (open < 0) {
        if (c == '\'') { if (i + 1 < text.length() && text.charAt(i + 1) == '\'') i++; else { quoted = !quoted; if (quoted) quote = i; } }
        else if (c == '{' && !quoted) { open = i; nested = 1; }
        continue;
      }
      if (c == '\'') { quoted = !quoted; if (quoted) quote = i; } else if (!quoted && c == '{') nested++;
      else if (!quoted && c == '}' && --nested == 0) { element(asked, p, open + 1, i); open = -1; if (asked.mistake != null) return asked; }
    }
    if (quoted) asked.weak.add(p.trouble(quote, quote + 1, "This quote is never closed"));
    if (open >= 0) { Trouble t = p.trouble(open, open + 1, "This brace is never closed"); if (nested > 1) asked.weak.add(t); else asked.mistake = t; }
    return asked;
  }
  /** {0,choice,0#none|1#one} */
  private static void element(Asked asked, Part p, int from, int to) {
    List<int[]> parts = new ArrayList<>(); String text = p.text; int start = from, nested = 0; boolean quoted = false;
    for (int i = from; i < to; i++) { char c = text.charAt(i); if (c == '\'') quoted = !quoted; else if (quoted) continue; else if (c == '{') nested++; else if (c == '}') nested--; else if (c == ',' && nested == 0 && parts.size() < 2) { parts.add(new int[] { start, i }); start = i + 1; } }
    parts.add(new int[] { start, to }); int[] number = parts.get(0); String index = text.substring(number[0], number[1]); int value;
    try { value = Integer.parseInt(index); } catch (NumberFormatException e) { value = -1; } if (value < 0) { asked.mistake = p.trouble(number[0], number[1], "The number of an argument has to stand here"); return; } asked.numbers.add(value); if (parts.size() < 2) return;
    int[] kind = parts.get(1); String name = text.substring(kind[0], kind[1]).strip().toLowerCase(java.util.Locale.ROOT); if (!KINDS.contains(name)) { asked.mistake = p.trouble(kind[0], kind[1], "There is no format of this name"); return; }
    if (name.equals("choice") && parts.size() > 2) choice(asked, p, parts.get(2)[0], parts.get(2)[1]);
  }
  /** The signs count wherever they stand outside of quotes, in braces too. */
  private static void choice(Asked asked, Part p, int from, int to) {
    double last = Double.NEGATIVE_INFINITY; List<int[]> texts = new ArrayList<>(); int start = from, sign = -1; boolean quoted = false;
    for (int i = from; i <= to; i++) {
      char c = i < to ? p.text.charAt(i) : '|'; if (c == '\'') { quoted = !quoted; continue; } if (quoted && i < to) continue;
      if (c == '|') { if (sign >= 0) texts.add(new int[] { sign + 1, i }); sign = -1; start = i + 1; continue; } if (c != '#' && c != '<' && c != '\u2264') continue;
      String bound = sign >= 0 ? "" : p.inside(start, i).text; double value; if (bound.isEmpty()) { asked.mistake = p.trouble(i, i + 1, "No number stands before the sign"); return; }
      try { value = bound.equals("\u221E") ? Double.POSITIVE_INFINITY : bound.equals("-\u221E") ? Double.NEGATIVE_INFINITY : Double.parseDouble(bound); } catch (NumberFormatException e) { asked.mistake = p.trouble(start, i, "A number has to stand here"); return; }
      if (c == '<' && !Double.isInfinite(value)) value = Math.nextUp(value); if (start > from && value <= last) { asked.mistake = p.trouble(start, i, "The numbers of a choice have to grow"); return; } last = value; sign = i;
    }
    for (int[] text : texts) if (p.text.substring(text[0], text[1]).indexOf('{') >= 0) { Asked own = read(p.inside(text[0], text[1])); asked.numbers.addAll(own.numbers); asked.weak.addAll(own.weak); if (own.mistake != null) { asked.mistake = own.mistake; return; } }
  }
}
