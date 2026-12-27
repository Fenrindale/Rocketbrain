import java.util.ArrayList;

/** A piece of the text that is laid out as one: a part of the tree or a group of its neighbours. */
final class Block {
  /** How deep the lines of a block stand below the block around it. REST: a continuation, but not for the first in its parent. SMART: a continuation that holds for the inner lines too when the list goes on behind them. BELOW: like SMART, but below the first in its parent. */
  enum Indent { NONE, NORMAL, CONTINUATION, REST, SMART, LABEL, BELOW }

  final Kind kind; final Node node; final int start, end; Block parent; int index; final ArrayList<Block> children = new ArrayList<>();
  Indent indent; Wrap wrap; Align align;
  /** So much deeper than its indent says (KEEP_BUILDER_METHODS_INDENTS). */
  int deeper;
  /** Between this and the block before it in the same parent. */
  Gap gap;
  /** The first and the last leaf. */
  int from, to;
  /** Does the list of SMART children go on in a new line? null: not looked at yet. */
  Boolean goesOn;

  Block(Kind kind, Node node, int start, int end, Indent indent) { this.kind = kind; this.node = node; this.start = start; this.end = end; this.indent = indent; }

  boolean isLeaf() { return children.isEmpty(); }
  boolean is(Kind... kinds) { for (Kind k : kinds) if (kind == k) return true; return false; }
  void add(Block child) { child.parent = this; child.index = children.size(); children.add(child); }
  Block previous() { return parent == null || index == 0 ? null : parent.children.get(index - 1); }
  Block previousCode() { Block b = previous(); while (b != null && b.kind.isComment()) b = b.previous(); return b; }
  Block next() { return parent == null || index + 1 == parent.children.size() ? null : parent.children.get(index + 1); }
  Block child(Kind... kinds) { for (Block b : children) if (b.is(kinds)) return b; return null; }
  Block first() { Block b = this; while (!b.isLeaf()) b = b.children.getFirst(); return b; }
}

/** Where lines may be broken: all blocks that share one are the elements of one list. */
final class Wrap {
  static final int NEVER = 0, LONG = 1, CHOP = 5, ALWAYS = 2;
  /** The first element goes on a new line too. */
  final int type; final boolean first; Block begin;
  /** A list that is broken as a whole: is it, and the first element that got no line yet (a leaf). */
  boolean isChopped; int start = -1;
  /** Broken without a look at the lists around it. */
  boolean isAlone;
  Wrap(int type, boolean first) { this.type = type; this.first = first; }
  Wrap(int type) { this(type, false); }
}

/** Blocks that share one begin in the same column when they begin a line. shifts: they do on one line too, blanks go before the ones further left (fields and variables in columns). */
final class Align {
  final boolean shifts; Block anchor;
  /** The column is given up from this leaf on. */
  int givenUp = Integer.MAX_VALUE;
  /** What the first of these stands below. */
  final Align base;
  Align(boolean shifts, Align base) { this.shifts = shifts; this.base = base; }
  Align(Align base) { this(false, base); }
  Align() { this(false, null); }
}

/** What stands between two neighbours: least and most blanks, least new lines, whether new lines and how many blank lines of the text are kept (blank lines can be kept where a single new line is not). */
final class Gap {
  static final int ANY = Integer.MAX_VALUE;
  final int min, max, lines, blank; final boolean keep;
  /** A comment in the first column stays there. */
  boolean column;
  /** A new line comes between them when the text from..to has more than one line. */
  int from = -1, to, wrapped = 1;
  Gap(int min, int max, int lines, boolean keep, int blank) { this.min = min; this.max = max; this.lines = lines; this.keep = keep; this.blank = blank; }
  Gap when(int from, int to) { this.from = from; this.to = to; return this; }
  Gap column() { column = true; return this; }
  /** All white space stays as it is, the column too. */
  static final Gap AS_IS = new Gap(0, 0, 0, true, 0);
  @Override public String toString() { return min + "," + (max == ANY ? "inf" : max) + "," + (column ? -1 : lines) + "," + (keep ? blank : -1) + (from < 0 ? "" : "," + from + "," + to); }
}
