import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** What comments say about the code, and letters that not every file can hold. */
final class ClassTexts extends ASTVisitor {
  private final Report r;
  ClassTexts(Report report) { super(true); r = report; }

  // ---- @return list of names, for a method that gives a set
  private static final Pattern VALUE = Pattern.compile("(true|false|null|[A-Z][A-Z\\d_]*) (?:if|iff|when) "), KIND = Pattern.compile("(?:(?:a|an|the) )?((?i:boolean|number|string|list|set|map|array)) (?:of|with|containing|that|which) ");
  @Override public boolean visit(TagElement n) {
    if (!r.on("MismatchedJavadocCode") || !TagElement.TAG_RETURN.equals(n.getTagName()) || !(Code.around(n, Javadoc.class) instanceof Javadoc doc)) return true; IMethodBinding m = doc.getParent() instanceof MethodDeclaration d ? d.resolveBinding() : doc.getParent() instanceof AnnotationTypeMemberDeclaration d ? d.resolveBinding() : null; ITypeBinding type = m == null ? null : m.getReturnType(); if (type == null || type.isRecovered() || Code.isPrimitive(type, "void")) return true;
    int from = r.text.indexOf("@return", n.getStartPosition()) + 7, at = from, end = Code.end(doc); boolean isBelow = false;
    // The words may start on a later line, behind its star. A kind of thing is only seen without one.
    for (; at < end; at++) { char c = r.text.charAt(at); if (Character.isWhitespace(c)) continue; if (c != '*' || !r.text(from, at).contains("\n") || !Character.isWhitespace(r.text.charAt(at + 1))) break; isBelow = true; from = at + 1; }
    int line = r.text.indexOf('\n', at); String text = r.text(Math.min(at, end), line < 0 ? end : Math.max(at, Math.min(line, end))); Matcher value = VALUE.matcher(text), kind = KIND.matcher(text);
    if (value.lookingAt()) {
      String word = value.group(1); boolean isPlain = word.equals("true") || word.equals("false"); String said = null;
      if (word.equals("null")) said = type.isPrimitive() ? "a '" + type.getName() + "' is never 'null'" : null; else if (type.isEnum()) said = hasConstant(type, word) ? null : "'" + type.getName() + "' has no constant '" + word + "'"; else if (isPlain && !Code.isPrimitive(type, "boolean") && !Code.is(type, "java.lang.Boolean")) said = "the method gives '" + type.getName() + "', which is never '" + word + "'";
      if (said != null) r.add("MismatchedJavadocCode", at, at + word.length(), "The comment doesn't fit: " + said);
    } else if (!isBelow && kind.lookingAt()) {
      String word = kind.group(1), other = kind(type, word.toLowerCase(java.util.Locale.ROOT)); if (other != null) r.add("MismatchedJavadocCode", at + kind.start(1), at + kind.end(1), "The comment promises a " + word.toLowerCase(java.util.Locale.ROOT) + ", but the method gives a " + other);
    }
    return true;
  }
  private static boolean hasConstant(ITypeBinding type, String name) { for (IVariableBinding f : type.getDeclaredFields()) if (f.isEnumConstant() && f.getName().equals(name)) return true; return false; }
  /** What a type is, when it certainly isn't the thing that is told. */
  private static String kind(ITypeBinding t, String told) {
    String own = t.isArray() ? "array" : Code.isPrimitive(t, "boolean") || Code.is(t, "java.lang.Boolean") ? "boolean" : t.isPrimitive() || Code.isBox(t) ? "number" : null; if (own != null) return own.equals(told) ? null : own;
    return !told.equals("list") && Code.isA(t, "java.util.List") ? "list" : !told.equals("set") && Code.isA(t, "java.util.Set") ? "set" : !told.equals("map") && Code.isA(t, "java.util.Map") ? "map" : null;
  }

  // ---- letters beyond ASCII
  @Override public boolean visit(StringLiteral n) { letters(n); return true; }
  @Override public boolean visit(CharacterLiteral n) { letters(n); return true; }
  @Override public boolean visit(TextBlock n) { letters(n); return true; }
  @Override public void endVisit(CompilationUnit n) { if (r.on("ConvertToBasicLatin")) for (Object item : n.getCommentList()) letters((ASTNode) item); }
  private void letters(ASTNode n) {
    if (!r.on("ConvertToBasicLatin")) return; String text = r.text(n); int first = 0; while (first < text.length() && text.charAt(first) < 128) first++; if (first == text.length()) return; boolean isComment = n instanceof Comment; StringBuilder out = new StringBuilder();
    for (int i = 0; i < text.length(); i++) { char c = text.charAt(i); if (c < 128) out.append(c); else if (!isComment) out.append(String.format("\\u%04X", (int) c)); else if (ClassLetters.name(c) != null) out.append('&').append(ClassLetters.name(c)).append(';'); else { int whole = text.codePointAt(i); out.append(String.format("&#x%X;", whole)); if (whole > 0xffff) i++; } }
    r.add("ConvertToBasicLatin", n, "'" + text.substring(first, text.offsetByCodePoints(first, 1)) + "' is no letter of ASCII").fix("Convert to Basic Latin", n, out.toString());
  }
}
