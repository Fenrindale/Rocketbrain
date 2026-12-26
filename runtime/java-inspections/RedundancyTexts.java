import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;
import org.eclipse.jdt.core.dom.*;

/** Replacements in a text that find nothing, and backslashes that a replacement doesn't need. */
final class RedundancyTexts {
  private final Report r; private final RedundancyCode code;
  RedundancyTexts(RedundancyCode code) { this.code = code; r = code.r; }

  /** "text".replace("a", "b") */
  void replace(MethodInvocation n) {
    if (!r.on("ReplaceOnLiteralHasNoEffect") || n.arguments().size() != 2 || !RedundancyCode.name(n).startsWith("replace") || !(Code.bare(n.getExpression()) instanceof StringLiteral || Code.bare(n.getExpression()) instanceof TextBlock)) return; String text = Code.string(Code.bare(n.getExpression())); Object what = ((Expression) n.arguments().get(0)).resolveConstantExpressionValue();
    if (text == null || !(what instanceof String || what instanceof Character) || (RedundancyCode.name(n).equals("replace") ? text.contains(what.toString()) : !(what instanceof String regex) || isFound(regex, text))) return;
    Report.Problem problem = r.add("ReplaceOnLiteralHasNoEffect", n.getName().getStartPosition(), Code.end(n), "The text holds nothing that '" + RedundancyCode.name(n) + "()' would replace"); if (!(Code.outmost(n).getParent() instanceof ExpressionStatement)) code.cut(problem, "Remove redundant call", n);
  }
  /** A text that ends the search when it takes too long. */
  private record Slow(String text, int[] left) implements CharSequence {
    @Override public char charAt(int at) { if (left[0]-- == 0) throw new IllegalStateException(); return text.charAt(at); }
    @Override public int length() { return text.length(); } @Override public CharSequence subSequence(int from, int to) { return text.substring(from, to); }
  }
  private static boolean isFound(String regex, String text) { try { return Pattern.compile(regex).matcher(new Slow(text, new int[] { 200_000 })).find(); } catch (PatternSyntaxException | IllegalStateException | StackOverflowError e) { return true; } }

  /** text.replaceAll("a", "\\-") */
  void escape(MethodInvocation n) {
    if (!r.on("RedundantEscapeInRegexReplacement")) return; ITypeBinding owner = RedundancyCode.owner(n); String name = RedundancyCode.name(n); int count = n.arguments().size();
    Expression to = Code.is(owner, "java.lang.String") && (name.equals("replaceAll") || name.equals("replaceFirst")) && count == 2 || Code.is(owner, "java.util.regex.Matcher") && name.equals("appendReplacement") && count == 2 ? (Expression) n.arguments().get(1) : Code.is(owner, "java.util.regex.Matcher") && (name.equals("replaceAll") || name.equals("replaceFirst")) && count == 1 ? (Expression) n.arguments().get(0) : null;
    if (to == null || Code.string(to) == null) return; List<Mark> marks = new ArrayList<>(); if (!read(to, marks)) { String text = Code.string(to); for (int i = 0; i < text.length(); i++) if (text.charAt(i) == '\\') { if (i + 1 < text.length() && isRedundant(text.charAt(i + 1))) { tell(Code.bare(to).getStartPosition(), Code.end(Code.bare(to))); return; } i++; } return; }
    for (int i = 0; i < marks.size(); i++) if (marks.get(i).letter == '\\') { Mark own = marks.get(i); if (i + 1 < marks.size() && isRedundant(marks.get(i + 1).letter) && own.to - own.from == 2) tell(own.from, own.to).fix("Remove redundant escape", own.from, own.to, ""); i++; }
  }
  private static boolean isRedundant(char next) { return next != '\\' && next != '$'; }
  private Report.Problem tell(int from, int to) { return r.add("RedundantEscapeInRegexReplacement", from, to, "In a replacement only '\\' and '$' need a backslash before them"); }
  /** A character of a text, and where the source has it. */
  private record Mark(char letter, int from, int to) {}
  /** The characters of literals and of their sums. False when something else is part of the text. */
  private boolean read(Expression e, List<Mark> marks) {
    e = Code.bare(e); if (e instanceof InfixExpression i) { for (Expression one : RedundancyCode.operands(i)) if (!read(one, marks)) return false; return true; }
    if (e instanceof NumberLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral) { for (char c : String.valueOf(e.resolveConstantExpressionValue()).toCharArray()) marks.add(new Mark(c, 0, 0)); return true; }
    String text = r.text(e); int at = 1, end = text.length() - 1; if (e instanceof TextBlock) { at = text.indexOf('\n') + 1; end = text.length() - 3; } else if (!(e instanceof StringLiteral)) return false;
    while (at < end) { int next = at + 1; if (text.charAt(at) == '\\' && next < end) { char kind = text.charAt(next++); if (kind == 'u') { while (next < end && text.charAt(next) == 'u') next++; next += 4; } } marks.add(new Mark(text.charAt(at) == '\\' && text.charAt(at + 1) != '\\' ? 'x' : text.charAt(at), e.getStartPosition() + at, e.getStartPosition() + next)); at = next; }
    return true;
  }
}
