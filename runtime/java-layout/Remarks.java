import java.util.ArrayList;
import java.util.List;

/** Puts the comments into the tree: behind a declaration or statement on its line they belong to it, before a declaration on lines of their own too, and elsewhere to the part around them. */
final class Remarks {
  private final String text; private final Lexer lexer; private final Node file; private final List<Node> leaves = new ArrayList<>();
  Remarks(String text, Lexer lexer, Node file) { this.text = text; this.lexer = lexer; this.file = file; }

  void place() {
    if (lexer.comments.isEmpty()) return; collect(file); int leaf = 0;
    for (int i = 0; i < lexer.comments.size(); ) {
      int more = i + 1; while (more < lexer.comments.size() && lexer.places.get(more).equals(lexer.places.get(i))) more++;
      List<Node> group = new ArrayList<>(lexer.comments.subList(i, more)); int start = group.getFirst().start; i = more;
      while (leaf < leaves.size() && leaves.get(leaf).start < start) leaf++;
      place(group, leaf == 0 ? null : leaves.get(leaf - 1), leaf == leaves.size() ? null : leaves.get(leaf));
    }
  }
  private void collect(Node node) { if (node.isToken()) leaves.add(node); else for (Node child : node.children) collect(child); }

  private void place(List<Node> group, Node before, Node after) {
    Node open = openList(before); if (before != null) {
      int same = 0, end = before.end; while (same < group.size() && !group.get(same).is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT) && !hasBreak(end, group.get(same).start)) end = group.get(same++).end;
      Node owner = same == 0 ? null : trailingOwner(before);
      if (owner != null) {
        List<Node> own = group.subList(0, same); add(owner, owner.children.size(), own); own.clear();
        // The others can't stand in a list that ends before those.
        if (open != null) open = owner;
      }
    }
    if (group.isEmpty()) return; if (open != null) { add(open, open.children.size(), group); return; }
    Node inside = before; while (inside != null && inside.parent != null && (after == null ? inside.parent != file : inside.parent.end <= after.start && inside.parent.parent != null)) inside = inside.parent;
    Node around = inside == null ? file : inside.parent; int at = inside == null ? 0 : around.children.indexOf(inside) + 1; Node behind = at < around.children.size() ? around.children.get(at) : null; boolean isCompact = behind != null && behind.kind == Kind.IMPLICIT_CLASS; if (isCompact) behind = behind.children.getFirst();
    if (behind != null && isDeclaration(behind)) {
      int from = leadingFrom(group); if (from < group.size()) {
        List<Node> own = group.subList(from, group.size()); Node first = own.getFirst(), members = behind.parent;
        // Below imports the first of them belongs to the file without a class, the others to its first member.
        boolean isApart = isCompact && inside != null && inside.kind == Kind.IMPORT_LIST && !first.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT); if (isApart) own = own.subList(1, own.size());
        add(behind, 0, own); if (isApart) add(members, 0, List.of(first)); group.subList(from, group.size()).clear();
      }
    }
    add(around, at, group);
  }
  private boolean hasBreak(int from, int to) { return text.substring(from, to).indexOf('\n') >= 0; }
  private boolean hasBlankLine(int from, int to) { int first = text.indexOf('\n', from); return first >= 0 && first < to && text.substring(first + 1, to).indexOf('\n') >= 0; }

  /** The list that this leaf ends without a closing parenthesis: the comments below it belong to it. */
  private static Node openList(Node leaf) {
    for (Node n = leaf; n != null && n.end == leaf.end; n = n.parent) if (n.is(Kind.ARGUMENT_LIST, Kind.PARAMETER_LIST, Kind.RESOURCE_LIST) && n.child(Kind.LPAREN) != null && n.child(Kind.RPAREN) == null) return n; return null;
  }
  private static Node trailingOwner(Node leaf) {
    for (Node n = leaf.parent; n != null && n.end == leaf.end; n = n.parent) {
      if (n.is(Kind.CLASS_DECLARATION, Kind.FIELD, Kind.METHOD, Kind.ANNOTATION_METHOD, Kind.INITIALIZER, Kind.ENUM_CONSTANT, Kind.PACKAGE_STATEMENT, Kind.IMPORT_STATEMENT, Kind.IMPORT_STATIC_STATEMENT, Kind.IMPORT_MODULE_STATEMENT, Kind.SWITCH_LABEL)) return n;
      if (n.kind.isStatement() && !n.is(Kind.SWITCH_RULE, Kind.LOCAL_VARIABLE, Kind.EXPRESSION_LIST, Kind.CASE_LABELS, Kind.DEFAULT_LABEL, Kind.RESOURCE_LIST, Kind.RESOURCE_VARIABLE, Kind.RESOURCE_EXPRESSION, Kind.CATCH_SECTION) && !n.isIn(Kind.SWITCH_RULE)
        && !(n.isIn(Kind.FOR_STATEMENT) && n.is(Kind.EXPRESSION_STATEMENT, Kind.EXPRESSION_LIST_STATEMENT) && n.last().kind != Kind.SEMICOLON)) return n;
    }
    return null;
  }
  private static boolean isDeclaration(Node n) { return n.is(Kind.CLASS_DECLARATION, Kind.FIELD, Kind.METHOD, Kind.ANNOTATION_METHOD, Kind.INITIALIZER, Kind.ENUM_CONSTANT, Kind.MODULE_DECLARATION); }
  /** Which comments before a declaration are its own: all from the last documentation on, else those without a blank line between, which begin on a line of their own. */
  private int leadingFrom(List<Node> group) {
    for (int i = group.size() - 1; i >= 0; i--) if (group.get(i).is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT)) return i;
    int from = group.size(); while (from > 0 && !hasBlankLine(group.get(from - 1).end, from == group.size() ? behindEnd(group.getLast()) : group.get(from).start)) from--;
    while (from < group.size() && !beginsLine(group.get(from))) from++; return from;
  }
  private int behindEnd(Node comment) { int i = comment.end; while (i < text.length() && Lexer.isBlank(text.charAt(i))) i++; return i; }
  private boolean beginsLine(Node comment) { int i = comment.start - 1; while (i >= 0 && Lexer.isBlank(text.charAt(i)) && text.charAt(i) != '\n') i--; return i < 0 || text.charAt(i) == '\n'; }

  private static void add(Node parent, int at, List<Node> comments) {
    if (comments.isEmpty()) return; parent.children.addAll(at, comments); for (Node c : comments) c.parent = parent; int start = comments.getFirst().start, end = comments.getLast().end;
    for (Node n = parent; n != null; n = n.parent) { if (n.start > start) n.start = start; if (n.end < end) n.end = end; }
  }
}
