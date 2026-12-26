import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Changes of declarations: their modifiers, and several variables that no longer share one type. */
final class DeclarationEdits {
  private final Report r;
  DeclarationEdits(Report report) { r = report; }
  // The usual order of modifiers.
  private static final List<String> ORDER = List.of("public", "protected", "private", "abstract", "default", "static", "sealed", "non-sealed", "final", "transient", "volatile", "synchronized", "native", "strictfp");

  static Modifier modifier(List<?> modifiers, Modifier.ModifierKeyword word) { for (Object item : modifiers) if (item instanceof Modifier m && m.getKeyword() == word) return m; return null; }
  /** Takes a modifier away, with the space behind it. */
  Report.Problem without(Report.Problem problem, String title, Modifier m) { int to = Code.end(m); while (to < r.text.length() && Character.isWhitespace(r.text.charAt(to))) to++; return problem.fix(title, m.getStartPosition(), to, ""); }
  /** Adds modifiers, given in their usual order. */
  Report.Problem with(Report.Problem problem, String title, BodyDeclaration n, String... words) { for (int i = 0; i < words.length; i++) { int at = place(n, words[i]); String all = gap(at) + words[i] + " "; while (i + 1 < words.length && place(n, words[i + 1]) == at) all += words[++i] + " "; problem.fix(title, at, at, all); } return problem; }
  /** Where a new modifier belongs. */
  private int place(BodyDeclaration n, String word) {
    ASTNode last = null; for (Object item : n.modifiers()) { if (item instanceof Modifier m && ORDER.indexOf(m.getKeyword().toString()) > ORDER.indexOf(word)) return m.getStartPosition(); last = (ASTNode) item; }
    if (last == null) return next(n.getJavadoc() != null ? Code.end(n.getJavadoc()) : n.getStartPosition()); int at = Code.end(last); while (at < r.text.length() && Character.isWhitespace(r.text.charAt(at))) at++; return at;
  }
  /** What a new word needs before it: a comment can stand right behind the word before. */
  private String gap(int at) { return at > 0 && Character.isJavaIdentifierPart(r.text.charAt(at - 1)) ? " " : ""; }
  /** The first place from here that is neither space nor comment. */
  int next(int at) {
    while (at < r.text.length()) { if (Character.isWhitespace(r.text.charAt(at))) at++; else if (r.text.startsWith("//", at)) { int end = r.text.indexOf('\n', at); at = end < 0 ? r.text.length() : end; } else if (r.text.startsWith("/*", at)) { int end = r.text.indexOf("*/", at + 2); at = end < 0 ? r.text.length() : end + 2; } else break; }
    return at;
  }
  /** Makes one variable of a declaration final. The others get declarations of their own. */
  void makeFinal(Report.Problem problem, FieldDeclaration n, VariableDeclarationFragment f) {
    String title = "Make '" + f.getName() + "' 'final'"; List<?> all = n.fragments(), behind = f.extraDimensions(); Modifier old = modifier(n.modifiers(), Modifier.ModifierKeyword.VOLATILE_KEYWORD); SimpleName first = ((VariableDeclarationFragment) all.get(0)).getName(); String brackets = "[]".repeat(behind.size());
    int from = n.modifiers().isEmpty() ? n.getType().getStartPosition() : ((ASTNode) n.modifiers().get(0)).getStartPosition(), at = place(n, "final"), end = first.getStartPosition(), close = end(n.getType(), first), gone = old == null ? close : old.getStartPosition(), left = old == null ? close : Code.end(old); while (old != null && Character.isWhitespace(r.text.charAt(left))) left++;
    if (!behind.isEmpty()) problem.fix(title, Code.end(f.getName()), Code.end((ASTNode) behind.get(behind.size() - 1)), "");
    if (all.get(0) == f) { if (at == gone) problem.fix(title, gone, left, "final "); else { problem.fix(title, at, at, gap(at) + "final "); if (old != null) problem.fix(title, gone, left, ""); } if (!behind.isEmpty()) problem.fix(title, close, close, brackets); }
    String own = r.text(from, end), other = r.text(from, at) + gap(at) + "final " + r.text(at, gone) + r.text(left, close) + brackets + r.text(close, end); for (int i = 1; i < all.size(); i++) problem.fix(title, Code.end((ASTNode) all.get(i - 1)), ((ASTNode) all.get(i)).getStartPosition(), ";" + r.line(n.getStartPosition()) + (all.get(i) == f ? other : own));
  }

  /** The comments that belong to a member: those right above it, and those behind it on its last line. */
  List<ASTNode> above(ASTNode n) {
    java.util.LinkedList<ASTNode> found = new java.util.LinkedList<>(); int at = n.getStartPosition(); List<?> all = r.unit.getCommentList();
    for (int i = all.size() - 1; i >= 0; i--) { ASTNode comment = (ASTNode) all.get(i); if (comment.getStartPosition() >= at) continue; String between = r.text(Code.end(comment), at); if (!between.isBlank() || between.indexOf('\n') != between.lastIndexOf('\n')) break; found.addFirst(comment); at = comment.getStartPosition(); }
    // A line that begins with code keeps its comment.
    while (!found.isEmpty() && !r.text(start(found.getFirst()), found.getFirst().getStartPosition()).isBlank()) { int line = start(found.getFirst()); while (!found.isEmpty() && start(found.getFirst()) == line) found.removeFirst(); } return found;
  }
  List<ASTNode> beside(ASTNode n) {
    List<ASTNode> found = new ArrayList<>(); int at = Code.end(n); for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; if (comment.getStartPosition() < at) continue; String between = r.text(at, comment.getStartPosition()); if (!between.isBlank() || between.indexOf('\n') >= 0) break; found.add(comment); at = Code.end(comment); }
    int end = r.text.indexOf('\n', at); return r.text(at, end < 0 ? r.text.length() : end).isBlank() ? found : List.of();
  }
  private int start(ASTNode n) { return r.text.lastIndexOf('\n', n.getStartPosition()) + 1; }

  /** Takes a statement or member away, with its line when nothing else stands there. */
  void line(Report.Problem problem, String title, ASTNode n) { line(problem, title, n.getStartPosition(), Code.end(n)); }
  void line(Report.Problem problem, String title, int start, int end) {
    int from = start, to = end; while (from > 0 && " \t".indexOf(r.text.charAt(from - 1)) >= 0) from--; while (to < r.text.length() && " \t\r".indexOf(r.text.charAt(to)) >= 0) to++;
    boolean opens = from == 0 || r.text.charAt(from - 1) == '\n', closes = to == r.text.length() || r.text.charAt(to) == '\n'; problem.fix(title, opens && closes ? from : start, opens && closes ? Math.min(to + 1, r.text.length()) : closes ? end : to, "");
  }

  /** The same, but the comments inside stay. */
  void code(Report.Problem problem, String title, ASTNode n) {
    StringBuilder kept = new StringBuilder(); for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; if (comment.getStartPosition() >= n.getStartPosition() && Code.end(comment) <= Code.end(n)) kept.append(kept.isEmpty() ? "" : r.line(n.getStartPosition())).append(r.text(comment)); }
    if (kept.isEmpty()) line(problem, title, n); else problem.fix(title, n, kept + (kept.indexOf("//", kept.lastIndexOf("\n") + 1) >= 0 ? r.line(n.getStartPosition()) : ""));
  }

  // ---- brackets behind the name
  /** The tree doesn't keep the brackets behind a member of an annotation. */
  void array(AnnotationTypeMemberDeclaration n) {
    int close = r.text.indexOf(')', Code.end(n.getName())), from = close < 0 ? close : next(close + 1), to = from; int count = 0; while (to >= 0 && to < Code.end(n) && r.text.charAt(to) == '[') { to = r.text.indexOf(']', to) + 1; count++; int more = next(to); if (r.text.charAt(more) == '[') to = more; } if (count == 0) return; int type = n.getName().getStartPosition(); while (Character.isWhitespace(r.text.charAt(type - 1))) type--; String title = "Replace with Java-style array declaration";
    r.add("CStyleArrayDeclaration", from, to, "The brackets of the array stand behind the name '" + n.getName() + "'").fix(title, type, type, "[]".repeat(count)).fix(title, from, to, "");
  }
  /** all: the variables of the declaration around, none for a parameter or a method. */
  void array(Type type, SimpleName name, List<?> dimensions, ASTNode group, List<?> all) {
    if (dimensions.isEmpty() || type == null || !r.on("CStyleArrayDeclaration") || group != null && r.on("CStyleArrayDeclaration.ignoreVariables")) return; String title = "Replace with Java-style array declaration"; int from = next(((ASTNode) dimensions.get(0)).getStartPosition());
    Report.Problem problem = r.add("CStyleArrayDeclaration", from, Code.end((ASTNode) dimensions.get(dimensions.size() - 1)), "The brackets of the array stand behind the name '" + name + "'"); List<VariableDeclarationFragment> parts = new ArrayList<>(); for (Object item : all) parts.add((VariableDeclarationFragment) item);
    int start = type.getStartPosition(), end = end(type, parts.isEmpty() || group == null ? name : parts.get(0).getName()); String own = brackets(dimensions); if (parts.size() < 2) { problem.fix(title, end, end, own); moved(problem, title, dimensions); return; }
    if (group instanceof VariableDeclarationExpression loop) { if (loop.getParent() instanceof ForStatement f) apart(problem, title, f, r.text(loop.getStartPosition(), end), parts, end); return; }
    if (parts.stream().allMatch(one -> brackets(one.extraDimensions()).equals(own))) { problem.fix(title, end, end, own); for (VariableDeclarationFragment one : parts) moved(problem, title, one.extraDimensions()); return; }
    // Each variable gets a declaration of its own, and the comments stay where they are.
    if (group instanceof FieldDeclaration f && !f.modifiers().isEmpty()) start = ((ASTNode) f.modifiers().get(0)).getStartPosition(); else if (!(group instanceof FieldDeclaration)) start = group.getStartPosition(); String before = r.text(start, end), line = r.line(start);
    for (int i = 0; i < parts.size(); i++) {
      VariableDeclarationFragment one = parts.get(i); int at = one.getStartPosition(), comma = i == 0 ? 0 : next(Code.end(parts.get(i - 1))), gap = at; if (i == 0) problem.fix(title, end, end, brackets(one.extraDimensions())); else { while (Character.isWhitespace(r.text.charAt(gap - 1))) gap--; problem.fix(title, comma, comma + 1, ";").fix(title, gap, at, line + before + brackets(one.extraDimensions()) + " "); } moved(problem, title, one.extraDimensions());
    }
  }
  /** The head of a loop has a place for one type: the first variable stays there, the others go before the loop. */
  private void apart(Report.Problem problem, String title, ForStatement loop, String type, List<VariableDeclarationFragment> parts, int end) {
    VariableDeclarationFragment first = parts.get(0); ASTNode around = loop.getParent(); boolean isOpen = around instanceof Block || around instanceof SwitchStatement; boolean[] odd = { false }; StringBuilder others = new StringBuilder(); String line = r.line(loop.getStartPosition());
    for (VariableDeclarationFragment one : parts.subList(1, parts.size())) {
      if (one.getInitializer() != null) one.getInitializer().accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { odd[0] |= n.getIdentifier().equals(first.getName().getIdentifier()); return false; } }); isOpen &= !Code.isTaken(around, one.getName().getIdentifier());
      others.append(type).append(brackets(one.extraDimensions())).append(' ').append(one.getName()).append(one.getInitializer() == null ? "" : " = " + r.text(one.getInitializer())).append(';').append(line);
    }
    for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; if (comment.getStartPosition() >= Code.end(first) && Code.end(comment) <= Code.end(parts.get(parts.size() - 1)) && others.indexOf(r.text(comment)) < 0) others.insert(0, r.text(comment) + line); }
    if (around instanceof LabeledStatement l) loop.accept(new ASTVisitor() { @Override public boolean visit(ContinueStatement n) { odd[0] |= n.getLabel() != null && n.getLabel().getIdentifier().equals(l.getLabel().getIdentifier()); return false; } }); if (odd[0]) return;
    problem.fix(title, loop.getStartPosition(), loop.getStartPosition(), (isOpen ? "" : "{" + line) + others).fix(title, end, end, brackets(first.extraDimensions())).fix(title, Code.end(first), Code.end(parts.get(parts.size() - 1)), ""); moved(problem, title, first.extraDimensions()); if (!isOpen) problem.fix(title, Code.end(loop), Code.end(loop), line + "}");
  }
  /** Where a type ends, with its brackets: the tree ends too early behind the brackets of a type argument. */
  int end(Type type, SimpleName name) { int end = Code.end(type); for (int at = next(end); at < name.getStartPosition(); at = next(end)) end = at + 1; return end; }
  /** The brackets behind a name, as they stand behind a type. */
  private String brackets(List<?> dimensions) { StringBuilder text = new StringBuilder(); for (Object item : dimensions) { List<?> notes = ((Dimension) item).annotations(); for (Object note : notes) text.append(' ').append(r.text((ASTNode) note)); text.append(notes.isEmpty() ? "[]" : " []"); } return text.toString(); }
  /** Takes the brackets behind a name away, but not the comments between them. */
  private void moved(Report.Problem problem, String title, List<?> dimensions) {
    if (dimensions.isEmpty()) return; int from = next(((ASTNode) dimensions.get(0)).getStartPosition()), to = Code.end((ASTNode) dimensions.get(dimensions.size() - 1)); StringBuilder kept = new StringBuilder();
    for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; if (comment.getStartPosition() >= from && Code.end(comment) <= to) kept.append(kept.isEmpty() ? "" : " ").append(r.text(comment)).append(comment instanceof LineComment ? r.line(from) : ""); } problem.fix(title, from, to, kept.toString());
  }
}
