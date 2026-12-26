import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Comments above a declaration that tools for documentation don't see. */
final class ClassComments extends ASTVisitor {
  private static final String ID = "ReplaceWithJavadoc"; private final Report r;
  ClassComments(Report report) { r = report; }

  @Override public boolean preVisit2(ASTNode n) {
    if (!r.on(ID)) return false; if (n instanceof BodyDeclaration d && !(n instanceof ImplicitTypeDeclaration) && !(n.getParent() instanceof TypeDeclarationStatement)) { above(d); if (n instanceof FieldDeclaration f) for (int i = 1; i < f.fragments().size(); i++) later(f, i); }
    // Between the name of a type variable and its bounds.
    if (n instanceof TypeParameter p) { int end = Code.end(p.getName()); if (!p.typeBounds().isEmpty()) for (Comment c : between(end, ((ASTNode) p.typeBounds().get(0)).getStartPosition())) { if (r.text(end, c.getStartPosition()).contains("extends")) break; end = Code.end(c); say(c, p.getName().toString()); } if (!p.modifiers().isEmpty()) for (Comment c : between(Code.end((ASTNode) p.modifiers().getLast()), p.getName().getStartPosition())) say(c, p.getName().toString()); }
    return true;
  }
  private Report.Problem say(Comment c, String name) { return r.add(ID, c, "Only a comment for documentation is shown where '" + name + "' is used"); }
  private List<Comment> between(int from, int to) { List<Comment> all = new ArrayList<>(); for (Object item : r.unit.getCommentList()) if (item instanceof Comment c && !(c instanceof Javadoc) && c.getStartPosition() >= from && c.getStartPosition() < to) all.add(c); return all; }
  /** All behind the first variable of a field are members of their own. No fix for what stands inside of one: a documentation there would say nothing. */
  private void later(FieldDeclaration n, int i) {
    VariableDeclarationFragment v = (VariableDeclarationFragment) n.fragments().get(i); String name = v.getName().toString(); ASTNode before = (ASTNode) n.fragments().get(i - 1); DeclarationEdits edits = new DeclarationEdits(r); boolean isLast = i == n.fragments().size() - 1; int end = isLast ? Code.end(n) : edits.next(Code.end(v)), line = r.unit.getLineNumber(Math.max(0, end - 1));
    // Above it: on lines of their own.
    List<Comment> own = new ArrayList<>(); int at = v.getStartPosition(); for (Comment c : between(edits.next(Code.end(before)), at).reversed()) { String between = r.text(Code.end(c), at); if (!between.isBlank() || between.indexOf('\n') != between.lastIndexOf('\n')) break; own.add(0, c); at = c.getStartPosition(); }
    while (!own.isEmpty() && !r.text(r.text.lastIndexOf('\n', own.get(0).getStartPosition()) + 1, own.get(0).getStartPosition()).isBlank()) { int first = r.unit.getLineNumber(own.get(0).getStartPosition()); while (!own.isEmpty() && r.unit.getLineNumber(own.get(0).getStartPosition()) == first) own.remove(0); }
    if (!own.isEmpty()) replace(null, own, name);
    for (Comment c : between(v.getStartPosition(), end)) if (v.getInitializer() == null || c.getStartPosition() < v.getInitializer().getStartPosition() || c.getStartPosition() >= Code.end(v.getInitializer())) say(c, name);
    // What stands behind the last one in its line belongs to it too.
    if (isLast) for (Object item : r.unit.getCommentList()) { Comment c = (Comment) item; if (c.getStartPosition() < end) continue; if (c instanceof Javadoc || r.unit.getLineNumber(c.getStartPosition()) != line || !r.text(end, c.getStartPosition()).isBlank()) break; say(c, name); end = Code.end(c); }
  }
  private void above(BodyDeclaration n) {
    Javadoc doc = n.getJavadoc(); int start = n.getStartPosition(); if (doc != null && doc.getStartPosition() == start) start = new DeclarationEdits(r).next(Code.end(doc)); List<Comment> own = new ArrayList<>(); int at = start; List<?> all = r.unit.getCommentList();
    // Behind a documentation everything belongs to the declaration, without one only what stands right above it.
    for (int i = all.size() - 1; i >= 0; i--) { Comment c = (Comment) all.get(i); if (c.getStartPosition() >= at) continue; if (c instanceof Javadoc) break; String between = r.text(Code.end(c), at); if (!between.isBlank() || doc == null && between.indexOf('\n') != between.lastIndexOf('\n')) break; own.add(0, c); at = c.getStartPosition(); }
    // The first of them may belong to the code before.
    while (doc == null && !own.isEmpty() && !r.text(r.text.lastIndexOf('\n', own.get(0).getStartPosition()) + 1, own.get(0).getStartPosition()).isBlank()) { int line = r.unit.getLineNumber(own.get(0).getStartPosition()); while (!own.isEmpty() && r.unit.getLineNumber(own.get(0).getStartPosition()) == line) own.remove(0); }
    if (!own.isEmpty()) replace(doc, own, name(n));
  }
  private void replace(Javadoc doc, List<Comment> own, String name) {
    boolean isKept = doc != null && !r.text(doc).startsWith("/**"); String text = written(isKept ? null : doc, own); int from = (doc != null && !isKept ? doc : own.get(0)).getStartPosition(), to = Code.end(own.get(own.size() - 1)), code = to; while (code < r.text.length() && " \t".indexOf(r.text.charAt(code)) >= 0) code++; if ("\r\n".indexOf(r.text.charAt(code)) < 0) { to = code; text = text == null ? null : text + r.line(from); }
    for (Comment c : own) say(c, name).fix("Replace with Javadoc comment", from, to, text);
  }
  /** The comments as one documentation, behind what the old one says and before its tags. */
  private String written(Javadoc doc, List<Comment> own) {
    List<String> all = doc == null ? new ArrayList<>() : said(doc), tags = new ArrayList<>(); int first = 0; while (first < all.size() && !all.get(first).stripLeading().startsWith("@")) first++; tags.addAll(all.subList(first, all.size())); all.subList(first, all.size()).clear(); while (!all.isEmpty() && all.getLast().isEmpty()) all.removeLast();
    for (Comment c : own) for (String line : said(c)) if (!line.isBlank()) all.add(line.strip()); all.addAll(tags); if (all.isEmpty()) all.add(""); String line = r.line((doc == null ? own.get(0) : doc).getStartPosition()); if (r.level < 23 && all.stream().anyMatch(one -> one.contains("*/"))) return null;
    StringBuilder out = new StringBuilder(r.level < 23 ? "/**" : ""); for (String one : all) out.append(out.isEmpty() ? "" : line).append(r.level < 23 ? " *" : "///").append(one.isEmpty() ? "" : " ").append(one); return r.level < 23 ? out + line + " */" : out.toString();
  }
  /** The lines of a comment without what only draws its border. */
  private List<String> said(Comment c) {
    String text = r.text(c); boolean isLine = c instanceof LineComment; List<String> lines = new ArrayList<>(); for (String line : text.substring(c instanceof Javadoc ? 3 : 2, isLine ? text.length() : text.length() - 2).split("\\R", -1)) lines.add(line.stripTrailing());
    for (int i = 0; i < lines.size(); i++) lines.set(i, c instanceof Javadoc ? i == 0 ? lines.get(i).stripLeading() : lines.get(i).replaceFirst("^\\s*\\*? ?", "") : lines.get(i).replaceFirst("^\\s*(?:\\*+(?=\\s|$)\\s*)*", "").replaceFirst(isLine ? "^$" : "^\\*(?!\\*)", ""));
    while (!lines.isEmpty() && lines.getFirst().isBlank()) lines.removeFirst(); while (!lines.isEmpty() && lines.getLast().isBlank()) lines.removeLast(); return lines;
  }
  private static String name(BodyDeclaration n) { return n instanceof MethodDeclaration m ? m.getName() + "()" : n instanceof FieldDeclaration f ? ((VariableDeclarationFragment) f.fragments().getFirst()).getName().toString() : n instanceof AbstractTypeDeclaration t ? t.getName().toString() : n instanceof EnumConstantDeclaration e ? e.getName().toString() : "this"; }
}
