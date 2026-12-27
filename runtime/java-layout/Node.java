import java.util.ArrayList;
import java.util.List;

/** A token or comment (no children), or a part of the file made of them. */
final class Node {
  final Kind kind; int start, end, index; Node parent, nextCode, previousCode; final ArrayList<Node> children;
  /** The text of a comment or token that the layout changes itself (Comments, JavaDocs). */
  String changed;
  /** Does something lack in it, or stand where it can't? */
  boolean isBroken;

  Node(Kind kind, int start, int end) { this.kind = kind; this.start = start; this.end = end; children = null; }
  Node(Kind kind, List<Node> children) {
    this.kind = kind; this.children = new ArrayList<>(children); for (Node child : children) child.parent = this;
    start = children.getFirst().start; end = children.getLast().end;
  }

  boolean isToken() { return children == null; }
  boolean is(Kind... kinds) { for (Kind k : kinds) if (kind == k) return true; return false; }
  List<Node> parts() { return children == null ? List.of() : children; }
  /** The first child of one of these kinds. */
  Node child(Kind... kinds) { for (Node n : parts()) if (n.is(kinds)) return n; return null; }
  /** Has a class this keyword? It stands before the braces. */
  boolean says(Kind word) { for (Node n : parts()) { if (n.kind == word) return true; if (n.kind == Kind.LBRACE) return false; } return false; }
  Node childAfter(Node before, Kind... kinds) { boolean on = false; for (Node n : parts()) if (n == before) on = true; else if (on && n.is(kinds)) return n; return null; }
  Node first() { Node n = this; while (n.children != null && !n.children.isEmpty()) n = n.children.getFirst(); return n; }
  Node last() { Node n = this; while (n.children != null && !n.children.isEmpty()) n = n.children.getLast(); return n; }
  /** The first child that is no comment. */
  Node code() { for (Node n : parts()) if (!n.kind.isComment()) return n; return null; }
  Node next() { return beside(1); }
  Node previous() { return beside(-1); }
  /** The neighbour that is no comment. */
  Node nextCode() { return nextCode; }
  Node previousCode() { return previousCode; }
  private Node beside(int step) { if (parent == null) return null; int at = index + step; return at < 0 || at >= parent.children.size() ? null : parent.children.get(at); }
  boolean isIn(Kind... kinds) { return parent != null && parent.is(kinds); }
}
