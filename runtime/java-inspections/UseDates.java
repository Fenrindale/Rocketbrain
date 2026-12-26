import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Patterns for dates and times with a letter whose upper or lower case means something else. */
final class UseDates extends ASTVisitor {
  private final Report r;
  UseDates(Report report) { r = report; }

  @Override public boolean visit(ClassInstanceCreation n) { if (n.getAnonymousClassDeclaration() == null && !n.arguments().isEmpty() && Code.is(n.resolveTypeBinding(), "java.text.SimpleDateFormat")) pattern(UseCode.arguments(n).get(0)); return true; }
  @Override public boolean visit(MethodInvocation n) {
    if (!n.arguments().isEmpty() && (Code.calls(n, "java.text.SimpleDateFormat", "applyPattern", "applyLocalizedPattern") || Code.calls(n, "java.time.format.DateTimeFormatter", "ofPattern") || Code.calls(n, "java.time.format.DateTimeFormatterBuilder", "appendPattern"))) pattern(UseCode.arguments(n).get(0)); return true;
  }
  @Override public boolean visit(SuperMethodInvocation n) { if (!n.arguments().isEmpty() && n.getName().getIdentifier().matches("apply(Localized)?Pattern") && Code.method(n) != null && Code.is(Code.method(n).getDeclaringClass(), "java.text.SimpleDateFormat")) pattern(UseCode.arguments(n).get(0)); return true; }
  /** A run of the same letter, with the letters next to it that are not further away than one separator. */
  private record Run(char letter, int from, int to) {}

  private void pattern(Expression e) {
    e = Code.bare(e); if (e instanceof ConditionalExpression c) { pattern(c.getThenExpression()); pattern(c.getElseExpression()); return; } if (e instanceof SwitchExpression s) { UseCode.results(s).forEach(this::pattern); return; } if (e instanceof CastExpression c) { pattern(c.getExpression()); return; }
    String text = e instanceof StringLiteral s ? s.getLiteralValue() : e instanceof TextBlock b ? b.getLiteralValue() : null; if (text == null) return; int[] places = places(e, text); if (places == null) return;
    List<Run> runs = new ArrayList<>(); List<Integer> between = new ArrayList<>(); boolean quoted = false; int apart = 0;
    for (int i = 0, end; i < text.length(); i = end) {
      char one = text.charAt(i); end = i + 1; while (end < text.length() && text.charAt(end) == one) end++;
      if (one == '\'') { if ((end - i) % 2 == 1) quoted = !quoted; apart++; } else if (!quoted && (one >= 'a' && one <= 'z' || one >= 'A' && one <= 'Z')) { runs.add(new Run(one, i, end)); between.add(apart); apart = 0; } else apart++;
    }
    for (int i = 0; i < runs.size(); i++) {
      Run own = runs.get(i); String near = (i > 0 && between.get(i) < 4 ? runs.get(i - 1).letter : ' ') + "" + (i + 1 < runs.size() && between.get(i + 1) < 4 ? runs.get(i + 1).letter : ' ');
      char better = switch (own.letter) { case 'Y' -> has(near, "w") ? 0 : 'y'; case 'D' -> has(near, "ML") ? 'd' : 0; case 'm' -> has(near, "yd") && !has(near, "HhKk") ? 'M' : 0; case 'M' -> has(near, "HhKk") && !has(near, "yd") ? 'm' : 0; case 'S' -> has(near, "m") ? 's' : 0; default -> 0; }; if (better == 0) continue;
      String is = text.substring(own.from, own.to), wanted = String.valueOf(better).repeat(is.length()); int from = places[own.from], to = places[own.to];
      r.add("SuspiciousDateFormat", from, to, "'" + is + "' is the " + meaning(own.letter) + ", '" + wanted + "' the " + meaning(better)).fix("Replace '" + is + "' with '" + wanted + "'", from, to, wanted);
    }
  }
  private static boolean has(String near, String letters) { return near.chars().anyMatch(one -> letters.indexOf(one) >= 0); }
  private static String meaning(char letter) { return switch (letter) { case 'Y' -> "year of the week"; case 'y' -> "year"; case 'D' -> "day of the year"; case 'd' -> "day of the month"; case 'm' -> "minute"; case 'M' -> "month"; case 'S' -> "part of a second"; default -> "second"; }; }

  /** Where each character of a literal stands in the file, null when that is not clear. */
  private int[] places(Expression literal, String text) {
    int[] at = new int[text.length() + 1]; int from = literal.getStartPosition(), end = Code.end(literal);
    if (literal instanceof TextBlock) { int place = r.text.indexOf('\n', from) + 1; for (int i = 0; i < text.length(); i++) { char one = text.charAt(i); while (place < end && r.text.charAt(place) != one) { if (!Character.isWhitespace(r.text.charAt(place))) return null; place++; } if (place >= end) return null; at[i] = place++; } at[text.length()] = place; return at; }
    int place = from + 1; for (int i = 0; i < text.length(); i++) {
      at[i] = place; if (r.text.charAt(place) != '\\') { if (r.text.charAt(place) != text.charAt(i)) return null; place++; continue; } char kind = r.text.charAt(place + 1);
      if (kind == 'u') { place++; while (r.text.charAt(place) == 'u') place++; place += 4; } else if (kind >= '0' && kind <= '7') { int most = kind <= '3' ? 3 : 2, n = 0; place++; while (n++ < most && r.text.charAt(place) >= '0' && r.text.charAt(place) <= '7') place++; } else place += 2;
    }
    at[text.length()] = place; return place == end - 1 ? at : null;
  }
}
