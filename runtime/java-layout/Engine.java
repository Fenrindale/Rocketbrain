import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Lays the blocks out: goes from leaf to leaf, decides for each whether it begins a line, and in which column it stands. When a line is too long it goes back to the last place that may be broken. A gap can depend on the
 * lines of a text that lies behind it; when these prove its answer wrong, all leaves are looked at once more. At last all columns are counted anew, because the depth of a line can depend on lines below it (Indent.SMART).
 */
final class Engine {
  /** A leaf with the white space before it. */
  private static final class Leaf {
    Block block; int index; Gap gap; Comments.Comment comment; int lines, column, width; boolean isLong;
    /** The new lines and blanks of the text. */
    int wasLines, wasBlanks;
    /** The text that the gap depends on, and the innermost such text around this leaf. */
    Range range, around;
    /** Blanks that put it below the others of its column. */
    int shift;
    /** Its column moved it: the blanks before it are never tabs. */
    boolean isBeside;
    /** How often it put the first one of its column further right. */
    int pushes;
    /** It stays out of its column. */
    boolean isApart;
    /** The line was broken before it; when that is taken back no blank remains where no rule asks for one. */
    boolean isBare;
    /** So far it was moved to stand in its column; the line isn't too long for that. */
    int moved;
    /** The blanks before a leaf that begins a line, as its last look left them, or as they are in the text. A line that is there already is judged with them, before it gets its new indent; there are none when the text has no line there. */
    int before;
    /** Has the gap its new line for the lines in its range? The answer comes from the lines that are there when the gap is looked at. The first time that they turn out to be others later, it turns, and there is one more look. */
    boolean hasLines, isTurned;
    /** It turned again. There is no further look for that: when it wants a new line it gets it at the end, and the lines behind it stay as they are; the line that it has it keeps, also in a look that something else asks for. */
    boolean isLate, isLeft, isAgain;
    /** Where it stood before it got its line at the very end: those aligned with it stay there. */
    int stood = -1;
    /** The looks in which the gap was passed, and in which it turned. */
    int passedIn = -1, turnedIn = -1;
    /** The new line here, or a lost one, turned a gap. */
    boolean isCause;
    /** Outside the chosen ranges: its white space stays. */
    boolean isFixed;
    /** So much of the column is the depth of the line, the rest puts it below another block (SMART_TABS): for what counts from it, and in its own white space. */
    int depth, tabs;
    /** Lists that this leaf may be broken in, although an element of the list around them has the break already. */
    ArrayList<Wrap> ignored;
  }
  /** The leaves from first to last that gaps depend on, with the number of new lines between them, and the next range around it. agreed: what all gaps that were passed say (1: there are lines, 0: none); -1: they must be looked at. */
  private static final class Range { int first, last, lines, agreed = -1; Range outer; final ArrayList<Leaf> gaps = new ArrayList<>(); }

  private final String text; private final Style style; private final Block root; private final ArrayList<Leaf> leaves = new ArrayList<>(); private final ArrayList<Wrap> wraps = new ArrayList<>();
  private final Comments comments; private long steps;
  /** The last place of the line that may be broken, and the element that the line begins with because the one before it was too long. */
  private Block candidate, front;
  /** The last way back was taken because a line was too long, not because an inner list always has its lines. */
  private boolean lacksRoom;
  /** The list that the candidate was taken for. When the line begins with an element of an outer list, that one isn't broken as a whole. */
  private Wrap list;
  /** How often the leaves were looked at, and how many of them turned a gap this time. */
  private int look, causes;
  /** How many elements of the file are aligned, and the leaf that put the first one of its column further right last. */
  private int aligned; private Leaf last; private int lastLook;
  /** Lines whose first ones of a column were put further right, by which leaves and how often: one of these for all lines from the first of them to the last leaf that did it. */
  private static final class Pushes {
    int from, to, count; final HashSet<Integer> lines = new HashSet<>(); final ArrayList<Leaf> by = new ArrayList<>();
    Leaf first(Leaf leaf) { for (Leaf l : by) if (l.index < leaf.index) leaf = l; return leaf; }
  }
  private final ArrayList<Pushes> pushes = new ArrayList<>();

  private final Job job;
  private Engine(String text, Style style, Block root, Job job) { this.job = job; this.text = text; this.style = style; this.root = root; comments = new Comments(text, style); }

  /** The white space of the laid out file: for each place between two leaves its start, its end and the new text, where it differs. */
  static List<Edit> lay(String text, Style style, Block root, Job job) {
    Engine e = new Engine(text, style, root, job); if (root.isLeaf()) return List.of(); e.chosen(root); e.collect(root); e.ranges(); e.breaks(); e.columns(); return e.edits();
  }

  private void collect(Block b) {
    b.from = leaves.size(); if (b.wrap != null) wraps.add(b.wrap); if (b.align != null) aligned++;
    if (b.isLeaf()) {
      Leaf leaf = new Leaf(); leaf.block = b; int end = text.indexOf('\n', b.start, b.end); leaf.isLong = end >= 0; leaf.width = (leaf.isLong ? end : b.end) - b.start;
      if (b.kind.isComment()) { leaf.comment = comments.of(b); if (leaf.comment != null) { leaf.isLong = leaf.comment.isLong(); String first = leaf.comment.lay(0); int cut = first.indexOf('\n'); leaf.width = cut < 0 ? first.length() : cut; } }
      int from = leaves.isEmpty() ? 0 : leaves.getLast().block.end, last = -1; for (int i = from; i < b.start; i++) if (text.charAt(i) == '\n') { leaf.wasLines++; last = i; } leaf.wasBlanks = 0; for (int i = last < 0 ? from : last + 1; i < b.start; i++) leaf.wasBlanks += text.charAt(i) == '\t' ? last < 0 ? style.TAB_SIZE : style.TAB_SIZE - leaf.wasBlanks % style.TAB_SIZE : 1; leaf.isFixed = !job.changes(from, b.start);
      Block top = b; while (top.gap == null && top.index == 0 && top.parent != null) top = top.parent; leaf.gap = top.gap; leaf.index = leaves.size(); leaves.add(leaf);
    } else for (Block child : b.children) collect(child);
    b.to = leaves.size() - 1;
  }

  /** What lies wholly outside the chosen ranges is one part: nothing within it stands in a column with others or has an indent of its own. */
  private void chosen(Block b) { if (job.isOpen()) return; for (Block c : b.children) if (job.touches(c.start, c.kind == Kind.LOCAL_VARIABLE && c.next() != null && c.next().kind == Kind.SEMICOLON ? c.next().end : c.end)) chosen(c); else apart(c); }
  private static void apart(Block b) { for (Block c : b.children) { c.align = null; c.indent = Block.Indent.NONE; c.deeper = 0; apart(c); } }

  private void ranges() {
    HashMap<Long, Range> all = new HashMap<>();
    for (Leaf l : leaves) { if (l.gap == null || l.gap.from < 0) continue; int first = leafAt(l.gap.from), last = leafAt(l.gap.to) - 1; if (first <= last) (l.range = all.computeIfAbsent((long) first << 32 | last, key -> { Range r = new Range(); r.first = first; r.last = last; return r; })).gaps.add(l); }
    ArrayList<Range> sorted = new ArrayList<>(all.values()); sorted.sort((a, b) -> a.first != b.first ? Integer.compare(a.first, b.first) : Integer.compare(b.last, a.last));
    // The original looks no further than 1000 characters: a longer text counts as one with several lines.
    for (Range r : sorted) if (r.last > r.first && leaves.get(r.last - 1).block.start - leaves.get(r.first).block.start > 1000) r.lines++;
    Range open = null; int next = 0;
    for (int i = 0; i < leaves.size(); i++) {
      while (open != null && open.last < i) open = open.outer; for (; next < sorted.size() && sorted.get(next).first == i; next++) { sorted.get(next).outer = open; open = sorted.get(next); }
      Leaf l = leaves.get(i); l.around = open; if (l.isLong) for (Range r = open; r != null; r = r.outer) if (i < r.last || i == r.last && !(l.comment != null && l.comment.isMoved() && l.block.parent.kind != Kind.BLOCK_STATEMENT)) r.lines++;
    }
  }
  /** The first leaf that begins at a place of the text or behind it. */
  private int leafAt(int place) { int low = 0, high = leaves.size(); while (low < high) { int middle = (low + high) >>> 1; if (leaves.get(middle).block.start < place) low = middle + 1; else high = middle; } return low; }
  private void lines(int i, int lines) { Leaf leaf = leaves.get(i); if (leaf.lines > 0 != lines > 0) for (Range r = leaf.around; r != null; r = r.outer) if (r.first < i && i <= r.last) r.lines += lines > 0 ? 1 : -1; leaf.lines = lines; }

  // First: which leaf begins a line. The leaves behind the one that is looked at have the lines of the text, or those of an earlier look.
  private static final int MOST_LOOKS = 50;
  private void breaks() {
    // Assignments that push each other need many steps, however short the file is.
    long limit = 1_000_000L + 60L * leaves.size(); reset();
    do { causes = 0; for (Leaf l : leaves) l.isCause = false; for (Wrap w : wraps) w.start = -1; walk(limit); look++; } while (causes > 0 && look < MOST_LOOKS);
    for (int i = 1; i < leaves.size(); i++) { Leaf l = leaves.get(i); if (l.isLate && l.hasLines && l.lines == 0 && !l.isLeft) { if (isInNew(l.block)) l.stood = l.column; lines(i, Math.max(1, l.gap.wrapped)); } }
  }
  private void reset() {
    for (int i = 0; i < leaves.size(); i++) { Leaf l = leaves.get(i); lines(i, l.wasLines); l.before = l.wasLines > 0 ? l.wasBlanks : 0; l.shift = 0; l.hasLines = l.isTurned = l.isLate = l.isLeft = l.isCause = false; l.pushes = 0; l.isApart = false; l.passedIn = l.turnedIn = l.stood = -1; l.ignored = null; }
    for (Wrap w : wraps) { w.isChopped = false; w.start = -1; } causes = 0; last = null; pushes.clear(); candidate = front = null;
  }
  private void walk(long limit) {
    candidate = front = null; if (look > 0) for (Pushes p : pushes) if (!p.by.isEmpty()) { p.first(p.by.getFirst()).pushes++; p.count++; }
    for (int i = 0; i < leaves.size(); ) {
      if ((steps & 255) == 0) job.check(); int back = wrap(i, steps++ < limit); if (back >= 0) { i = back; continue; }
      Leaf leaf = leaves.get(i); if (leaf.lines > 0 || leaf.isLong) candidate = null; anchors(i); settle(i); leaf.before = leaf.wasLines > 0 ? leaf.column : 0; i++;
    }
  }
  /** Decides whether a leaf begins a line. -1, or the leaf to go on with: the line is broken there, or the lines from there on have to be made anew. */
  private int wrap(int i, boolean canGoBack) {
    Leaf leaf = leaves.get(i); boolean had = leaf.lines > 0; begins(i); decide(i); if (style.keepsLines) return -1; had = had && (leaf.gap == null || leaf.gap.keep) || leaf.lines > 0; if (had) front = null; if (i == 0 || leaf.gap == Gap.AS_IS) return -1; if (leaf.isFixed) return canGoBack ? pushed(i) : -1;
    boolean isLong = (leaf.lines > 0 ? leaf.before : leaf.column - leaf.moved) + leaf.width > style.RIGHT_MARGIN; if (isLong && leaf.lines == 0 && !pushes.isEmpty()) isLong = leaf.column - leaf.moved - pushedName(i) + leaf.width > style.RIGHT_MARGIN; Block b = broken(i, isLong);
    if (b == null && leaf.lines == 0) {
      note(i, isLong); if (isLong && candidate != null && canGoBack) { lacksRoom = true; return candidate.from; } return canGoBack ? pushed(i) : -1;
    }
    if (leaf.lines == 0 && canGoBack && !isBetter(b, i)) { lacksRoom = isLong && (b.wrap.type != Wrap.ALWAYS || b.wrap.begin == b); return candidate.from; }
    if (b != null && leaf.lines == 0 && look > 0 && b.wrap.type == Wrap.CHOP && b.wrap.begin == b && !b.wrap.first && !b.wrap.isChopped && hasMore(b)) { b.wrap.isChopped = leaf.isLeft = true; candidate = null; return -1; }
    if (b != null && b.wrap.type == Wrap.CHOP && (b != candidate || b.wrap == list)) { int start = b.wrap.start; b.wrap.start = -1; b.wrap.isChopped = true; if (start >= 0 && canGoBack) return start; }
    if (leaf.lines == 0) {
      lines(i, 1); leaf.isBare = true; leaf.column = column(i, false); beside(i);
      // The line begins with an element of an outer list that was broken to make room, and that didn't help: only the inner list is broken.
      if (!had && front != null && canGoBack && (isLong || b.wrap.type != Wrap.ALWAYS || !b.wrap.first || !lacksRoom || !front.kind.isStatement()) && isInner(b, front, i)) { if (leaf.ignored == null) leaf.ignored = new ArrayList<>(); leaf.ignored.add(front.wrap); candidate = null; return front.from; }
      if (!had) front = outermost(b);
    }
    candidate = null; return -1;
  }

  private static boolean hasMore(Block b) { for (Block c = b.next(); c != null; c = c.next()) if (c.wrap == b.wrap) return true; return false; }

  private void decide(int i) {
    Leaf leaf = leaves.get(i); Gap gap = leaf.gap; if (i == 0) { boolean stays = leaf.isFixed || leaf.block.kind == Kind.BLOCK_COMMENT && leaf.block.parent.kind == Kind.FILE && !(leaf.comment != null && leaf.comment.isMoved()); lines(i, stays ? leaf.wasLines : 0); leaf.column = stays ? leaf.wasBlanks : 0; return; }
    Leaf before = leaves.get(i - 1); boolean isBehindLine = before.block.kind.isLineComment(); int blanks;
    if (gap == Gap.AS_IS || leaf.isFixed) { lines(i, leaf.wasLines); leaf.column = leaf.lines > 0 ? leaf.wasBlanks : end(before) + leaf.wasBlanks; return; }
    if (gap == null || style.keepsLines) { lines(i, leaf.wasLines); blanks = blanks(leaf); }
    else {
      int least = gap.lines; if (leaf.range != null) { if (leaf.lines != leaf.wasLines) lines(i, leaf.wasLines); if (!leaf.isTurned && leaf.hasLines != leaf.range.lines > 0) { leaf.hasLines = !leaf.hasLines; if (leaf.passedIn == look) leaf.range.agreed = -1; } if (leaf.hasLines || leaf.isLate) least = Math.max(least, gap.wrapped); }
      lines(i, gap.keep || gap.blank > 0 && leaf.wasLines > 1 ? Math.max(least, Math.min(leaf.wasLines, Math.max(gap.blank + 1, least))) : least); blanks = blanks(leaf);
    }
    if (isBehindLine && leaf.lines == 0) lines(i, 1);
    leaf.isLeft = false; leaf.shift = 0; leaf.column = leaf.lines > 0 ? column(i, false) : end(before) + blanks; int own = leaf.column; beside(i); leaf.moved = leaf.column - own;
  }
  private int end(Leaf leaf) {
    if (!leaf.isLong) return leaf.column + leaf.width; if (leaf.comment != null) { String own = lay(leaf); return own.length() - own.lastIndexOf('\n') - 1; } int last = text.lastIndexOf('\n', leaf.block.end - 1); return leaf.block.end - last - 1;
  }

  private static final Pattern FRONT = Pattern.compile("(?<=\n)[ \t]*\t");
  /** The text of a comment; its lines stand below the first one, or below the line that it follows. In a chosen range the tabs before them are made anew even when it stays where it is. */
  private String lay(Leaf leaf) { return lay(leaf, false); }
  private String lay(Leaf leaf, boolean isTabbed) {
    String own = text.substring(leaf.block.start, leaf.block.end); if ((leaf.gap == Gap.AS_IS || leaf.comment.isMoved() && leaf.lines == 0 && leaf.block.from > 0) && leaf.comment.isLong()) return own;
    String laid = leaf.comment.lay(leaf.lines > 0 || leaf.block.from == 0 ? leaf.column : beside(top(leaf.block.from), leaf.block.from)); if (!job.isWhole() && leaf.comment.isMoved() && !leaf.isFixed) laid = FRONT.matcher(laid).replaceAll(m -> m.group().replace("\t", " ".repeat(style.TAB_SIZE))); if (job.isWhole()) return laid; if (!leaf.comment.isLong()) { String merged = merged(own, laid, leaf.block.start); return merged == null ? laid : merged; } return leaf.comment.isMoved() ? leaf.isFixed ? own : laid : chosen(own, isTabbed ? tabbed(laid, style.SMART_TABS ? leaf.tabs : Integer.MAX_VALUE) : laid, leaf.block.start);
  }
  /** Only the lines of the comment that the chosen ranges touch. */
  private String chosen(String own, String laid, int start) {
    String merged = merged(own, laid, start); if (merged != null) return merged; String[] olds = own.split("\n", -1), news = laid.split("\n", -1); if (olds.length != news.length) return laid; StringBuilder out = new StringBuilder(), white = new StringBuilder(); int line = start, end = start;
    for (int i = 0; i < olds.length; i++) {
      String was = olds[i].strip(), is = news[i].strip(); int from = line + olds[i].length() - olds[i].stripLeading().length(); line += olds[i].length() + 1;
      if (i > 0 && !news[i - 1].isBlank()) white.append(news[i - 1], news[i - 1].stripTrailing().length(), news[i - 1].length());
      if (i > 0) white.append('\n').append(news[i], 0, news[i].length() - news[i].stripLeading().length()); if (was.isEmpty()) continue;
      if (job.changes(end, from)) out.append(white); else out.append(text, end, from); white.setLength(0); out.append(job.changes(from, from + was.length()) ? chosen(was.split(BLANKS), is.split(BLANKS), from, is) : was); end = from + was.length();
    }
    return out.toString();
  }
  private static final String BLANKS = "(?<=\\s)(?=\\S)|(?<=\\S)(?=\\s)";
  /** Of the texts and blanks of a line only the blanks that the ranges touch. */
  /** The laid text with the old white space where nothing may change; null when more than white space differs. */
  private String merged(String own, String laid, int start) {
    StringBuilder out = new StringBuilder(); int i = 0, k = 0;
    while (true) {
      int from = i, at = k; while (i < own.length() && Character.isWhitespace(own.charAt(i))) i++; while (k < laid.length() && Character.isWhitespace(laid.charAt(k))) k++;
      if (job.changes(start + from, start + i)) out.append(laid, at, k); else out.append(own, from, i); if (i == own.length() || k == laid.length()) return i == own.length() && k == laid.length() ? out.toString() : null; if (own.charAt(i) != laid.charAt(k++)) return null; out.append(own.charAt(i++));
    }
  }
  private String chosen(String[] was, String[] is, int at, String all) {
    if (was.length != is.length) return all; StringBuilder out = new StringBuilder(); for (int i = 0; i < was.length; at += was[i++].length()) if (!was[i].isBlank() && !was[i].equals(is[i])) return all; else out.append(job.changes(at, at + was[i].length()) ? is[i] : was[i]); return out.toString();
  }
  /** The column that a block on the line of others would have on a line of its own, when one before it has its own line. */
  private int beside(Block b, int i) { if (b.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT) && b.parent.kind != Kind.CASE_LABELS && b.align != null && (isHeld(b) || b.kind == Kind.MARKDOWN_COMMENT)) return at(b.align.anchor == null ? b.from : b.align.anchor.from); return base(b, i, true, false) + (isDeepened(b) || isSmart(b) && goOn(b.parent) ? size(b) : 0); }
  private boolean isDeepened(Block b) { return (b.indent == Block.Indent.NORMAL || b.indent == Block.Indent.CONTINUATION || b.indent == Block.Indent.SMART) && b.parent != null && b.parent.parent != null && b.parent.from > 0 && leaves.get(b.parent.from).lines == 0 && isBehindLine(b); }

  /** The white space before a leaf is made. Looks at the gaps that were passed before and depend on it: are they still right? */
  private void settle(int i) {
    Leaf leaf = leaves.get(i); if (leaf.range != null && leaf.range.last >= i) { leaf.passedIn = look; if (leaf.range.agreed != (leaf.hasLines ? 1 : 0)) leaf.range.agreed = -1; } boolean isCause = false, isTight = i > 0 && leaves.get(i - 1).block.end == leaf.block.start;
    for (Range r = leaf.around; r != null; r = r.outer) if (r.first < i || isTight) isCause = isCause || turns(r, i); if (isTight) for (Range r = leaves.get(i - 1).around; r != null && r.last < i; r = r.outer) isCause = isCause || turns(r, i);
    if (isCause != leaf.isCause) { leaf.isCause = isCause; causes += isCause ? 1 : -1; }
  }
  /** Turns the gaps that depend on a range, when its lines aren't as they were. True when that needs one more look. */
  private boolean turns(Range range, int i) {
    int now = range.lines > 0 ? 1 : 0; if (range.agreed == now) return false; range.agreed = now;
    boolean isFirst = false; for (Leaf l : range.gaps) if (!l.isFixed && l.passedIn == look && l.turnedIn < look && l.hasLines != range.lines > 0) { l.hasLines = !l.hasLines; l.turnedIn = look; if (l.isTurned) { l.isAgain = l.isLate; l.isLate = true; } else l.isTurned = isFirst = true; } return isFirst;
  }

  // Wraps. The blocks that begin with a leaf, from the outer one inwards.
  /** May the line be broken before this element? The first one of a list only when it comes further to the left by that, and in a list that is broken as a whole only when it is too long itself. */
  private boolean isElement(Block b, int i, boolean isLong) {
    if (b.wrap == null || b.wrap.type == Wrap.NEVER) return false; if (b.wrap.begin != b || b.wrap.first) return true; if (b.wrap.type != Wrap.LONG && !(b.wrap.type == Wrap.CHOP && isLong)) return false; return leaves.get(i).lines > 0 || column(i, false) < leaves.get(i).column;
  }
  /** The element that the line has to be broken for. */
  private Block broken(int i, boolean isLong) {
    if (candidate != null && candidate.from == i) return candidate;
    for (Block b = top(i); ; b = b.children.getFirst()) { if (isElement(b, i, isLong) && (b.wrap.isChopped || b.wrap.type == Wrap.ALWAYS || isLong)) return b; if (b.isLeaf()) return null; }
  }
  /** Is this place better than the last one that was found? Not when it belongs to a list inside the list of that one. */
  private boolean isBetter(Block b, int i) { return candidate == null || b.wrap.isChopped || !isInner(b, candidate, i); }
  /** Remembers the places before this leaf that the line may be broken at later. */
  private void note(int i, boolean isLong) {
    for (Block b = top(i); ; b = b.children.getFirst()) { if (isElement(b, i, isLong)) { if (isBetter(b, i)) { candidate = outermost(b); list = b.wrap; } if (b.wrap.type == Wrap.CHOP && (b.wrap.start < 0 || b.wrap.start > i)) b.wrap.start = i; } if (b.isLeaf()) return; }
  }
  private Block top(int i) { Block b = leaves.get(i).block; while (b.parent != null && b.parent.from == i) b = b.parent; return b; }
  private void begins(int i) { for (Block b = top(i); ; b = b.children.getFirst()) { if (b.wrap != null && b.wrap.begin == null) b.wrap.begin = b; if (b.isLeaf()) return; } }
  /** The outermost element of a list that begins with the same leaf, may it be broken or not. */
  private Block outermost(Block b) { for (Block c = top(b.from); c != b; c = c.children.getFirst()) if (c.wrap != null) return c; return b; }
  /** Belongs an element to a list inside the list of the other one? Then the outer list is broken first. The parameters of a method lie inside the list of its modifiers. */
  private boolean isInner(Block b, Block other, int i) {
    Block outer = outermost(other), around = outer.parent; boolean isModifier = around != null && around.kind == Kind.MODIFIER_LIST && outer.kind != Kind.ANNOTATION && around.parent.kind == Kind.METHOD; if (isModifier) around = around.parent.child(Kind.PARAMETER_LIST);
    if (around == null) return false;
    if (b.wrap == outer.wrap || b == outer || around.from > b.from || b.to > around.to) return false; Block c = b; while (c != null && c.parent != around) { if (c.wrap != null && c.wrap.isAlone) return false; c = c.parent; } return c != null && (isModifier || c.wrap == outer.wrap || isOperand(b, c, outer)) && (leaves.get(i).ignored == null || !leaves.get(i).ignored.contains(outer.wrap));
  }
  /** Belongs c to the sign before it that begins a line, a\n+ c, and is b a part of an element of c? Parentheses are one when they are the first operand, but not behind a sign: that has the place where the line is broken. */
  private static boolean isOperand(Block b, Block c, Block sign) { boolean isPart = false; for (Block p = b; p != c; p = p.parent) isPart = (isPart || p.wrap != null) && p.parent.is(Kind.BINARY, Kind.POLYADIC); if (!isPart) return false; Block before = c.previous(); while (before != null && before.kind.isComment()) before = before.previous(); return before != null && before.wrap == sign.wrap && Spaces.operator(before.kind); }

  // Then: the columns.
  /** All lines are known. */
  private boolean isLast;
  private void columns() {
    isLast = true; HashSet<Leaf> hasMoved = new HashSet<>();
    for (int i = 1; i < leaves.size(); i++) { if ((i & 255) == 0) job.check(); Leaf leaf = leaves.get(i), before = leaves.get(i - 1); if (leaf.lines == 0) leaf.column = end(before) + leaf.shift + (leaf.gap == Gap.AS_IS || leaf.isFixed ? leaf.wasBlanks : blanks(leaf)); else if (leaf.gap != Gap.AS_IS && !leaf.isFixed) { leaf.column = column(i, true) + leaf.shift; if (style.USE_TAB_CHARACTER) if (isAligned(i)) { leaf.tabs = Math.min(leaf.column, depth(i, true)); leaf.depth = Math.min(leaf.column, depth(i, false)); } else leaf.tabs = leaf.depth = leaf.column - leaf.shift - beyond(source, i); } else leaf.tabs = leaf.depth = job.braced.isEmpty() ? tabs(leaf) : leaf.column; int own = leaf.column - leaf.shift; if (!leaf.isFixed) beside(i); leaf.isBeside = leaf.column > own; int first = shifted(i); if (first < 0) continue; if (!hasMoved.add(leaf)) { shared(i).givenUp = i; hasMoved.clear(); for (Leaf l : leaves) l.shift = 0; i = 0; } else i = first; }
  }
  /** The list whose elements stand in one column, when a leaf begins such an element behind the first one. Only the first one in a line counts. */
  private Align shared(int i) {
    Align a = leaves.get(i).isApart ? null : shifting(i); if (a == null || i >= a.givenUp || a.anchor == null || a.anchor.from >= i || style.keepsLines && leaves.get(i).lines == 0) return null;
    if (leaves.get(i).lines == 0) for (int k = i - 1; k >= a.anchor.from; k--) { for (Block c = top(k); ; c = c.children.getFirst()) { if (c.align == a) return null; if (c.isLeaf()) break; } if (leaves.get(k).lines > 0) break; } return a;
  }
  private Align shifting(int i) { Block b = top(i); while (!b.isLeaf() && (b.align == null || !b.align.shifts)) b = b.children.getFirst(); return b.align == null || !b.align.shifts ? null : b.align; }
  /** Puts a leaf below the first one of its column, when that one stands further right. */
  private void beside(int i) { Align a = shared(i); if (a == null) return; Leaf leaf = leaves.get(i); int column = leaves.get(a.anchor.from).column; if (leaf.lines > 0 || leaf.column < column) leaf.column = column; }
  /** Puts the first one of a column below a leaf that stands further right. The first one, or -1. */
  private int shifted(int i) { Align a = shared(i); if (a == null) return -1; Leaf leaf = leaves.get(i), first = leaves.get(a.anchor.from); if (leaf.column <= first.column || first.isFixed) return -1; first.shift += leaf.column - first.column; first.column = leaf.column; return a.anchor.from; }
  /**
   * The same while the lines are made. The leaf to go on with, or -1. The original keeps itself from going on for ever, and that shows: when the same leaf does it twice running the column is given up from there on, and all is
   * looked at anew; so it is when the first one stands outside the chosen ranges; when it happened to lines that move each other more often than there are aligned elements in the file, the first leaf that did it does it no more,
   * and it and those before it stay out of the columns. Among the bodies of methods that counts as having done it once more.
   */
  /** The column that was given up last. */
  private Align partly;
  private int pushed(int i) {
    Align a = shared(i); if (a == null) return -1; Leaf leaf = leaves.get(i), line = leaves.get(a.anchor.from); if (leaf.column <= line.column) { if (hasPushed(i) && isBehindNewBreak(i)) { a.givenUp = 0; line.shift = 0; } return -1; }
    if (line.isFixed) { a.givenUp = i; candidate = front = null; return a.anchor.from + 1; }
    if (last == leaf) return givesUp(a, lastLook == look && !isBelowLater(i, a) ? i : 0);
    Pushes p = pushes(front(line.index), i);
    if (p.count >= aligned + p.lines.size() - 1) { Leaf out = p.first(leaf); p.by.remove(out); p.count -= out.pushes; for (int k = p.from; k <= out.index; k++) leaves.get(k).isApart = true; if (leaf.isApart) { if (a.anchor.kind == Kind.CODE_BLOCK) { last = leaf; lastLook = look; } return -1; } }
    if (partly != null && partly != a && partly.givenUp > 0 && partly.givenUp < i && front(partly.anchor.from) == front(line.index)) partly.givenUp = 0;
    if (leaf.pushes++ == 0) p.by.add(leaf); p.count++; last = leaf; lastLook = look; candidate = front = null; return shifted(i) + 1;
  }
  private Pushes pushes(int line, int i) {
    Pushes p = null; for (Pushes o : pushes) if (line <= o.to && o.from <= i) p = o; if (p == null) { pushes.add(p = new Pushes()); p.from = line; }
    p.from = Math.min(p.from, line); p.to = Math.max(p.to, i); p.lines.add(line); return p;
  }
  /** The column ends there, and everything is looked at anew. What stays out of a column that begins in another line does so further on. */
  private int givesUp(Align a, int from) {
    a.givenUp = from; partly = a; int line = front(a.anchor.from);
    for (Leaf l : leaves) {
      if (l.turnedIn == look) { l.hasLines = !l.hasLines; if (l.isLate) l.isLate = l.isAgain; else l.isTurned = false; } l.passedIn = l.turnedIn = -1; l.isLeft = false; l.pushes = 0;
      if (l.isApart) { Align own = shifting(l.index); l.isApart = own != null && own.anchor != null && front(own.anchor.from) != line; }
    }
    // What was chopped in the statements of the column behind the first one is open again.
    int start = statement(a.anchor).to, end = start; if (a.anchor.parent.kind == Kind.ASSIGNMENT) for (Leaf l : leaves) if (l.index > start && shifting(l.index) == a) end = statement(l.block).to;
    if (end > start) for (Wrap w : wraps) if (w.begin != null && w.begin.from > start && w.begin.from <= end) { w.isChopped = false; w.start = -1; }
    pushes.clear(); last = null; candidate = front = null; return 0;
  }
  /** So far was the name moved that begins the line, by one behind it in the same column of assignments. */
  private int pushedName(int i) { Leaf first = leaves.get(front(i)); Align a = shifting(first.index); return a != null && a.anchor != null && a.anchor.kind == Kind.NAME ? first.shift : 0; }
  private static Block statement(Block b) { while (b.parent.parent != null && !b.parent.is(Kind.METHOD_BODY, Kind.CODE_BLOCK, Kind.CLASS_BODY, Kind.CASE_GROUP)) b = b.parent; return b; }
  /** Stands something before it in its line below one that comes behind the line with the first one of its column? */
  private boolean isBelowLater(int i, Align a) {
    int line = front(a.anchor.from); for (int k = front(i); k < i; k++) { Align before = shared(k); if (before != null && front(before.anchor.from) > line) return true; } return false;
  }
  private boolean hasPushed(int i) { for (int k = front(i); k <= i; k++) if (leaves.get(k).pushes > 0) return true; return false; }
  /** Begins its line with an argument of a call or a link of a chain, in a declaration that was on one line in the text? The original gives up the column of what stands behind the call then. */
  private boolean isBehindNewBreak(int i) {
    Block first = leaves.get(front(i)).block; boolean isPart = false;
    for (Block b = first; b.parent != null && !b.is(Kind.LOCAL_VARIABLE, Kind.FIELD) && !isPart; b = b.parent) if (b.kind == Kind.LINK || b.parent.kind == Kind.ARGUMENT_LIST && b.parent.parent.is(Kind.CALL, Kind.LINK) && b.kind != Kind.RPAREN)
      for (Block c : b.parent.children) if (c.index > 0 && leaves.get(c.from).lines > 0) isPart = true;
    if (isPart) for (int k = statement(leaves.get(i).block).from + 1; k <= i; k++) if (leaves.get(k).wasLines > 0) return false;
    return isPart;
  }
  /** The leaf that begins the line. */
  private int front(int i) { while (i > 0 && leaves.get(i).lines == 0) i--; return i; }
  private int blanks(Leaf leaf) { return style.keepsLines ? leaf.wasBlanks : leaf.gap == null ? leaf.isBare ? 0 : leaf.wasBlanks : leaf.wasLines > 0 || leaf.isBare ? leaf.gap.min : Math.max(leaf.gap.min, Math.min(leaf.gap.max, leaf.wasBlanks)); }

  private static boolean isSmart(Block b) { return b.indent == Block.Indent.SMART || b.indent == Block.Indent.BELOW; }
  private int size(Block b) {
    return b.deeper + switch (b.indent) { case NONE, BELOW -> 0; case NORMAL -> style.INDENT_SIZE; case LABEL -> style.LABEL_INDENT_SIZE; case REST -> b.index == 0 ? 0 : style.CONTINUATION_INDENT_SIZE; case CONTINUATION, SMART -> style.CONTINUATION_INDENT_SIZE; };
  }
  /** The leaf that the column asked for last counts from. */
  private int source;
  private int at(int leaf) { source = leaf; return leaves.get(leaf).column; }
  /** The depth of a line that stays as the text has it: its tabs, blanks are none. */
  private int tabs(Leaf leaf) {
    int from = leaf.block.start; while (from > 0 && (text.charAt(from - 1) == ' ' || text.charAt(from - 1) == '\t')) from--; int depth = 0; while (from < leaf.block.start && text.charAt(from) == '\t') { from++; depth += style.TAB_SIZE; } return Math.min(leaf.column, depth);
  }
  /** The depth of an element that is aligned with others: that of what begins a line around it or before it. isOwn: that of its own white space, which counts from a comma too, and is none when that is deeper than its column. */
  private int depth(int i, boolean isOwn) {
    boolean isBehindComma = false; Block top = top(i);
    for (Block b = top; b != null; b = b.parent) {
      if (b.from != i && b.from > 0 && leaves.get(b.from).lines > 0) return leaves.get(b.from).depth;
      if (b == top && b.is(Kind.RPAREN, Kind.RBRACKET, Kind.RBRACE)) continue;
      boolean isBehindSign = b == top && isOwn && isBehindSign(b), isBehindHeld = false;
      for (Block c = b.previous(); c != null; c = c.previous()) {
        if (isBehindComma && b != top) { for (int k = c.to; k >= c.from && k > 0; k--) if (leaves.get(k).lines > 0) return leaves.get(k).depth; continue; }
        if (c.from == 0 || leaves.get(c.from).lines == 0 || isBehindHeld && c.previousCode() != null && !c.previousCode().is(Kind.LPAREN, Kind.LBRACE)) continue;
        if (isOwn && b == top && c.kind.isComment() && (top.kind.strength() > 0 || top.align != null && top.align.shifts)) continue;
        if (isHeld(leaves.get(c.from))) { isBehindHeld = isBehindSign; continue; }
        if (!isOwn && c.is(Kind.COMMA, Kind.SEMICOLON)) { isBehindComma = true; continue; }
        int deep = leaves.get(c.from).tabs; if (deep <= leaves.get(i).column) return deep;
        if (isBehindSign || isOwn && !c.kind.isComment()) return 0; break;
      }
      if (isBehindHeld) return 0;
    }
    return leaves.getFirst().depth;
  }
  /** Whether a comma or an operator stands before it, comments aside: a comment there belongs to what comes. */
  private static boolean isBehindSign(Block b) { Block before = b.previousCode(); return before != null && (b.kind == Kind.LINK || before.is(Kind.COMMA, Kind.QUEST, Kind.COLON) || before.kind.strength() > 0 || before.kind.isAssignment()); }
  private boolean isAligned(int i) { for (Block b = top(i); ; b = b.children.getFirst()) { if (anchor(b, i) >= 0 && (!b.align.shifts || leaves.get(source).lines == 0)) return true; if (b.isLeaf()) return false; } }
  /** So far stands a leaf behind the depth of its line, for a leaf that is counted from it: one in a list of its own inside the aligned element counts from the white space of the line. */
  private int beyond(int i, int leaf) { int k = i; while (k > 0 && leaves.get(k).lines == 0) k--; Block around = top(leaf).parent; Leaf line = leaves.get(k); return Math.max(0, leaves.get(i).column - (around != null && around.from > k ? line.tabs : line.depth)); }
  /** The column of a leaf that begins a line. */
  private int column(int i, boolean isLast) {
    Leaf leaf = leaves.get(i); source = 0; if (isHeld(leaf)) return 0;
    Block top = top(i); return column(top, i, isLast);
  }
  /** A comment in the first column stays there. */
  private boolean isHeld(Leaf leaf) { return leaf.gap != null && leaf.gap.column && style.KEEP_FIRST_COLUMN_COMMENT && leaf.wasBlanks == 0 && (leaf.wasLines > 0 || leaf.lines > 0); }
  /** A comment that stood in the first column takes no part in what stands below each other. */
  private boolean isLoose(Leaf leaf) { return leaf.block.kind.isComment() && !leaf.block.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT) && leaf.wasBlanks == 0 && leaf.wasLines > 0 && !leaf.block.parent.is(Kind.ARRAY_INITIALIZER, Kind.ANNOTATION_ARGUMENTS, Kind.LINK) && !(leaf.block.kind == Kind.LINE_COMMENT && leaf.block.parent.kind == Kind.CASE_LABELS && !style.KEEP_FIRST_COLUMN_COMMENT); }
  private int column(Block top, int i, boolean isLast) {
    int own = 0; boolean isLoose = top.isLeaf() && isLoose(leaves.get(i)); for (Block b = top; ; b = b.children.getFirst()) { int anchor = isLoose ? -1 : anchor(b, i); if (anchor >= 0) return anchor; if (b.indent == Block.Indent.LABEL && style.LABEL_INDENT_ABSOLUTE) return style.LABEL_INDENT_SIZE; if (b.indent == Block.Indent.BELOW) return at(b.parent.from); own += size(b); if (b.isLeaf()) break; }
    Block around = top.parent;
    // Counted from the expression around it; the elements of lists in brackets are counted from the line as ever.
    if (style.USE_RELATIVE_INDENTS && around != null && around.from < i && (top.indent == Block.Indent.REST || top.indent == Block.Indent.CONTINUATION) && top.kind != Kind.TEXT_PIECE && !around.kind.isList() && !around.is(Kind.PARENTHESES, Kind.RESOURCE_LIST) || style.USE_RELATIVE_INDENTS && around != null && around.from < i && around.kind == Kind.CHAIN) return own + at(around.from);
    return own + base(top, i, isLast, true);
  }
  /** The column that the depth of a block counts from: that of the nearest block around it that begins a line. isReal: the leaf begins a line itself, it isn't only asked where it would stand. */
  private int base(Block b, int i, boolean isLast, boolean isReal) {
    for (Block p = b.parent; p != null; p = p.parent) {
      if (p.parent == null) return at(0); if (p.kind == Kind.NAMES && isHeld(leaves.get(p.from))) { if (p.align == null) continue; return 0; } if (p.from != i && leaves.get(p.from).lines > 0) { if (p.kind == Kind.LINK && p.align != null && p.align.anchor != null && isHeld(leaves.get(p.from)) && isBrokenBetween(p.align.anchor.from, p.from - 1)) return at(p.align.anchor.from);
        // The lines of a method body in a column count from that column, even when the brace has left it.
        if (p.kind == Kind.METHOD_BODY && p.parent.align != null && p.parent.align.anchor != null && p.parent.align.anchor.from < p.from) return at(p.parent.align.anchor.from);
        // Behind another one that begins a line the lines of an element count from the first one, even where the element stays elsewhere.
        if (p.from == b.parent.from && leaves.get(p.from).isFixed) for (Block e = p; e != null && e.from == p.from; e = e.parent) if (e.align != null && !e.align.shifts && e.align.anchor != null && isBehindBrokenElement(e)) return at(e.align.anchor.from);
        int start = start(p); if (leaves.get(p.from).isFixed && start < at(p.from)) if (p.kind == Kind.LABELED_STATEMENT) return unlabeled(p); else continue; return leaves.get(p.from).gap == Gap.AS_IS && (p.kind.isMember() || p.kind.isStatement() || p.kind == Kind.MODIFIER_LIST) && !isLooseHead(p, i) ? unlabeled(p) : start; } if (p.from == i) continue;
      if (isReal && p.from == b.parent.from && isHeld(p)) return at(p.align.anchor == null ? p.from : p.align.anchor.from);
      if (isSmart(p) && (isLast ? goesOn(p) : leaves.get(p.parent.from).lines == 0 && hasBreak(p, i))) {
        Block link = p.kind == Kind.LINK && p.align != null && p.index > 1 ? p.parent.children.get(1) : null; if (link != null && (leaves.get(p.parent.from).lines > 0 || Blocks.isChosen(p.parent.node) || !isBehindLine(p))) return at(link.from);
        if (p.align != null && link == null) {
          // Behind a comment that the arguments or parameters begin with they are counted from that.
          Block note = p.parent.is(Kind.ARGUMENT_LIST, Kind.PARAMETER_LIST) ? p.parent.children.get(1) : p; if (note.kind == Kind.BLOCK_COMMENT && p.align.anchor != null && !isBrokenBetween(note.from - 1, p.align.anchor.from) && !isBehindBrokenElement(p)) return at(note.from);
          if (p.align.anchor == p && !(p.index > 0 && p.previous().kind == Kind.BLOCK_COMMENT && leaves.get(p.previous().from).lines > 0)) return at(p.from); int anchor = anchor(p, p.from); if (anchor >= 0 && (leaves.get(p.parent.from).lines > 0 || !isBehindBrokenElement(p))) { Block first = p.align.anchor; return first != null && first.kind == Kind.DOC_COMMENT && leaves.get(p.parent.from).lines == 0 && isHeld(leaves.get(first.from)) && text.indexOf('\n', first.start, first.end) < 0 ? column(first, first.from, isLast) : anchor; } } return p.indent == Block.Indent.BELOW ? at(p.parent.from) : size(p) + base(p, p.from, isLast, false);
      }
      if (isDeepened(p)) return size(p) + base(p, p.from, isLast, false);
    }
    return 0;
  }
  /** The direct children of an aligned block stand below the first one of those aligned when that one is in a line above, or is the block itself. */
  private boolean isHeld(Block b) { return b.align != null && (b.align.anchor == null || b.align.anchor.from >= b.from || isBrokenBetween(b.align.anchor.from, b.from)); }
  private boolean isBrokenBetween(int from, int to) { for (int i = from + 1; i <= to; i++) if (leaves.get(i).lines > 0 || leaves.get(i - 1).isLong) return true; return false; }
  /** Stands behind another element than the first one of those aligned, or behind a comma, that begins a line. */
  private boolean isBehindBrokenElement(Block b) { for (Block c = b.previous(); c != null && c.index > 0 && c.kind != Kind.LPAREN; c = c.previous()) if (c != b.align.anchor && leaves.get(c.from).lines > 0) return true; return false; }
  /** The column that a block stands in itself, without the depth of its first children. */
  /** Is a leaf one of the words before the name of a member below a list without its end? */
  private boolean isLooseHead(Block p, int i) {
    Node member = p.kind == Kind.MODIFIER_LIST ? p.node.parent : p.node; if (!Frame.isBehindOpenList(member)) return false;
    Node rest = member.child(Kind.PARAMETER_LIST, Kind.LBRACE); return rest == null || leaves.get(i).block.start < rest.start;
  }
  private int start(Block p) { int inner = 0; for (Block b = p; !b.isLeaf(); ) { if (anchor(b, b.from) >= 0) break; b = b.children.getFirst(); if (b.indent == Block.Indent.LABEL && style.LABEL_INDENT_ABSOLUTE) return unlabeled(p); inner += size(b); } return at(p.from) - inner; }
  /** The column that a member or statement would have: its label stands at the front of the line, or it stays where it is. */
  private int unlabeled(Block p) { int own = 0; Block top = top(p.from); for (Block b = top; ; b = b.children.getFirst()) { own += size(b); if (b == p) return own + base(top, p.from, true, true); } }
  /** Does another element of the list begin a line? Then the inner lines of this one stand below it, not below the line. A closing parenthesis counts when an inner line would stand below it. */
  private boolean goesOn(Block b) {
    if (!isLast) return goOn(b.parent); if (b.parent.goesOn == null) b.parent.goesOn = goOn(b.parent); return b.parent.goesOn;
  }
  /** As far as the lines are known while they are made. */
  private boolean hasBreak(Block b, int i) { for (Block c = b.parent.children.getFirst(); c != null && c.from <= i; c = c.next()) if (c.index > 0 && isSmart(c) && leaves.get(c.from).lines > 0) return true; return false; }
  private boolean goOn(Block list) {
    for (Block c : list.children) if (c.index > 0 && leaves.get(c.from).lines > 0 && (isSmart(c) || (c.kind == Kind.LINK ? isEnd(c) : anyShallow(list)))) return true; return false;
  }
  /** A comment in a chain counts only behind the last name, and in the first column only when a comment inside a call before it stands there too. */
  private boolean isEnd(Block link) {
    for (Block c = link.next(); c != null; c = c.next()) if (isSmart(c)) return false; if (!isHeld(leaves.get(link.from))) return true;
    for (Block c = link.previous(); c != null; c = c.previous()) if (isSmart(c)) for (int i = c.from + 1; i <= c.to; i++) if (leaves.get(i).lines > 0 && isHeld(leaves.get(i))) return true; return false;
  }
  private boolean isBehindBreak(Block b) { for (Block c = b.previous(); c != null && c.index > 0; c = c.previous()) if (isSmart(c) && leaves.get(c.from).lines > 0) return true; return false; }
  /** The block around it begins inside a line, but a child before this one begins a line. */
  private boolean isBehindLine(Block b) { for (Block c = b.previous(); c != null && c.index > 0; c = c.previous()) if (leaves.get(c.from).lines > 0) return true; return false; }
  private boolean anyShallow(Block list) { for (Block c : list.children) if (isSmart(c) && isShallow(c)) return true; return false; }
  private boolean isShallow(Block b) {
    Block close = b.parent.children.getLast(); int limit = close.kind == Kind.RPAREN && close.align != null && close.align.anchor != null && close.align.anchor != close ? leaves.get(close.align.anchor.from).column - base(b, b.from, true, false) : 0;
    for (int i = b.from + 1; i <= b.to; i++) {
      if (leaves.get(i).lines == 0) continue; if (isHeld(leaves.get(i))) return true; Block top = top(i); if ((top.parent == b || top.parent.kind == Kind.MODIFIER_LIST && top.parent.parent == b) && isHeld(b)) continue; boolean isInner = false; for (Block p = top.parent; p != b; p = p.parent) if (leaves.get(p.from).lines > 0 || isSmart(p) && isBehindBreak(p)) isInner = true; if (isInner) continue;
      int own = 0; for (Block c = top; ; c = c.children.getFirst()) { own += size(c); if (c.isLeaf()) break; } if (own <= limit) return true;
    }
    return false;
  }
  /** The column of the first block that this one is aligned with; -1: there is none before it. */
  /** Do all lists around it belong to new objects? A list with a single argument doesn't count while that stays on the line. */
  private boolean isInNew(Block b) {
    for (; b != null; b = b.parent) if (b.kind == Kind.PARAMETER_LIST || b.kind == Kind.ARGUMENT_LIST && !b.node.isIn(Kind.NEW_EXPRESSION, Kind.ANONYMOUS_CLASS) && (b.child(Kind.COMMA) != null || b.children.size() > 1 && leaves.get(b.children.get(1).from).lines > 0)) return false; return true;
  }
  private int anchor(Block b, int i) { for (Align a = b.align; a != null; a = a.base) if (a.anchor != null && a.anchor.from < b.from && !(a.shifts && b.from >= a.givenUp)) { int stood = leaves.get(a.anchor.from).stood; return isLast && stood >= 0 && !a.shifts ? stood : at(a.anchor.from); } return -1; }
  private void anchors(int i) { if (isLoose(leaves.get(i))) return; for (Block b = top(i); ; b = b.children.getFirst()) { if (b.align != null && (b.align.anchor == null || b.align.anchor.from > b.from)) b.align.anchor = b; if (b.isLeaf()) return; } }

  private List<Edit> edits() {
    List<Edit> edits = new ArrayList<>(); int from = 0; long made = 0;
    for (Leaf leaf : leaves) {
      if (leaf.lines > 0 && (made += leaf.column) > MOST_BLANKS + text.length() * 4L) throw new IllegalStateException("Its lines would stand too far to the right.");
      StringBuilder white = new StringBuilder(); if (leaf.lines == 0) { int blanks = from == 0 ? leaf.column : leaf.column - (int) lastEnd; boolean isTabbed = from > 0 && leaf.wasLines > 0 && !leaf.isBeside && style.USE_TAB_CHARACTER && !style.SMART_TABS; int tabs = isTabbed ? blanks / style.TAB_SIZE : 0; white.repeat('\t', tabs).repeat(' ', blanks - tabs * style.TAB_SIZE); } else { for (int i = 1; i < leaf.lines; i++) { white.append('\n'); if (leaf.block.kind == Kind.TEXT_PIECE && leaf.block.index > 0 ? !style.STRIP_WHITESPACE_FROM_BLANK_LINES_IN_TEXT_BLOCKS : style.KEEP_INDENTS_ON_EMPTY_LINES) indent(white, leaf.column + (leaf.block.kind == Kind.RBRACE && leaf.block.parent.is(Kind.CLASS_BODY, Kind.METHOD_BODY, Kind.CODE_BLOCK, Kind.ARRAY_INITIALIZER, Kind.ANNOTATION_ARRAY) ? style.INDENT_SIZE : 0), leaf); } white.append('\n'); indent(white, leaf.column, leaf); }
      if (!leaf.isFixed && leaf.gap != Gap.AS_IS) Edit.add(edits, text, from, leaf.block.start, white.toString()); if (leaf.comment != null && job.changes(leaf.block.start, leaf.block.end)) { String laid = lay(leaf, true); Edit.add(edits, text, leaf.block.start, leaf.block.end, !job.isWhole() && !leaf.comment.isMoved() || leaf.comment.isMoved() && (job.isWhole() && style.SMART_TABS || (job.isWhole() || leaf.isFixed || leaf.lines == 0 || leaf.gap == Gap.AS_IS) && text.startsWith(laid, leaf.block.start)) ? laid : tabbed(laid)); } from = leaf.block.end; lastEnd = end(leaf);
    }
    return edits;
  }
  /** Each line of a file whose parentheses are never closed stands deeper than the one before it. */
  private static final int MOST_BLANKS = 80 << 20;
  private long lastEnd;
  /** The depth around the statement that got braces and for them this line; with smart tabs all lines of the statement are counted so. */
  private int around(Leaf leaf) {
    if (job.braced.isEmpty()) return 0; Integer start = null; int at = leaf.block.start; if (!style.SMART_TABS) { start = job.fresh.get(at); if (start == null && leaf.wasLines == 0) start = freshLine; freshLine = start; } else for (int[] part : job.braced) if (at >= part[0] && at < part[1]) { start = part[0]; break; } if (start == null) return 0;
    return arounds.computeIfAbsent(start, place -> { int i = leafAt(place); return base(top(i), i, true, leaves.get(i).lines > 0); });
  }
  private final HashMap<Integer, Integer> arounds = new HashMap<>();
  /** A new line behind a fresh one, as that of a statement behind its label, is counted as that one. */
  private Integer freshLine;
  /** The lines of a comment begin with tabs too. */
  private String tabbed(String comment) { return tabbed(comment, Integer.MAX_VALUE); }
  /** most: so many columns at the front of a line can be tabs. */
  private String tabbed(String comment, int most) {
    if (!style.USE_TAB_CHARACTER || comment.indexOf('\n') < 0) return comment; StringBuilder out = new StringBuilder(); boolean isFront = false; int blanks = 0;
    for (int i = 0; i < comment.length(); i++) { char c = comment.charAt(i); if (isFront && c == ' ') { blanks++; continue; } if (blanks > 0) { int tabs = Math.min(blanks, most) / style.TAB_SIZE; out.repeat('\t', tabs).repeat(' ', blanks - tabs * style.TAB_SIZE); blanks = 0; } isFront = c == '\n'; out.append(c); } return out.toString();
  }
  private void indent(StringBuilder white, int column, Leaf leaf) {
    if (!style.USE_TAB_CHARACTER) { white.repeat(' ', column); return; }
    int deep = style.SMART_TABS || leaf.wasLines == 0 ? Math.clamp(leaf.tabs + column - leaf.column, 0, column) : column, around = around(leaf);
    // The original counts the depth around a statement that gets braces and what comes behind it one by one.
    int tabs = around > 0 && around <= deep ? around / style.TAB_SIZE + (deep - around) / style.TAB_SIZE : deep / style.TAB_SIZE; white.repeat('\t', tabs); white.repeat(' ', column - tabs * style.TAB_SIZE);
  }
}

/** The text from start to end becomes another one. */
record Edit(int start, int end, String text) {
  static void add(List<Edit> edits, String file, int start, int end, String text) { if (end - start != text.length() || !file.startsWith(text, start)) edits.add(new Edit(start, end, text)); }
}
