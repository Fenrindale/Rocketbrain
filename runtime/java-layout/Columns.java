/** What stands in columns below each other: the parts of fields and local variables, the signs of assignments and the bodies of simple methods. Blanks go before the ones further left. */
final class Columns {
  private final String text; private final Style style; private final java.util.TreeSet<Integer> breaks = new java.util.TreeSet<>(), declared = new java.util.TreeSet<>(), documented = new java.util.TreeSet<>(); private int read, line = -1;
  Columns(String text, Style style) { this.text = text; this.style = style; }

  void align(Block b) { if (style.ALIGN_GROUP_FIELD_DECLARATIONS) read(b); columns(b); }
  /** Notes the line breaks between all parts, those inside comments and text blocks aren't among them, and where the modifiers of each declaration end or would stand. */
  private void read(Block b) {
    if (b.isLeaf() || b.kind == Kind.TEXT_BLOCK) { if (line < read) line = lineEnd(read); for (; line < b.start; line = lineEnd(line + 1)) breaks.add(line); read = b.end; if (b.kind == Kind.DOC_COMMENT) documented.add(b.end); return; }
    if (b.is(Kind.FIELD, Kind.METHOD, Kind.CLASS_DECLARATION, Kind.ENUM_CONSTANT, Kind.PARAMETER, Kind.RECORD_COMPONENT, Kind.LOCAL_VARIABLE, Kind.RESOURCE_VARIABLE, Kind.PATTERN_VARIABLE, Kind.ANNOTATION_METHOD) && b.child(Kind.TYPE) != null | !b.is(Kind.FIELD, Kind.LOCAL_VARIABLE)) { Block part = code(b); declared.add(part.kind == Kind.MODIFIER_LIST ? part.end : part.start); }
    for (Block c : b.children) read(c);
  }
  /** The next line break from there on. */
  private int lineEnd(int from) { int at = text.indexOf('\n', from); return at < 0 ? Integer.MAX_VALUE : at; }
  private void columns(Block b) {
    if (b.isLeaf()) return;
    if (b.kind == Kind.CLASS_BODY) { if (style.ALIGN_GROUP_FIELD_DECLARATIONS) fields(b); if (style.ALIGN_SUBSEQUENT_SIMPLE_METHODS && style.KEEP_SIMPLE_METHODS_IN_ONE_LINE) methods(b); }
    if (b.is(Kind.METHOD_BODY, Kind.CODE_BLOCK)) { if (style.ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS) variables(b); if (style.ALIGN_CONSECUTIVE_ASSIGNMENTS) assignments(b); }
    // The parts of an assignment stand below each other as elements of the list that it is one of.
    if (b.kind == Kind.ASSIGNMENT && b.align != null && style.ALIGN_CONSECUTIVE_ASSIGNMENTS) for (Block c : b.children) if (c.index > 0 && !c.is(Kind.CALL, Kind.CHAIN) && !c.kind.isComment()) c.align = b.align;
    for (Block c : b.children) columns(c);
  }
  private boolean isBroken(int from, int to) { return text.substring(from, to).indexOf('\n') >= 0; }
  private boolean isApart(int from, int to) { return text.substring(from, to).chars().filter(c -> c == '\n').count() > 1; }

  /** Fields without blank lines between them (or any, if none are kept), as long as their lines begin with the same parts. That their modifiers stand in one column shows when the first one may not move. Behind int a, b; a new group begins if those stand on lines of their own. */
  private void fields(Block body) {
    Align modifiers = null, type = null, name = null, sign = null; int end = body.start; String front = null;
    for (Block c : body.children) {
      if (style.KEEP_BLANK_LINES_IN_DECLARATIONS > 0 && isApart(end, c.start) || c.kind == Kind.SEMICOLON) front = null; int before = end; end = c.end; if (c.kind.isComment() || c.is(Kind.SEMICOLON, Kind.LBRACE)) continue;
      Block first = c.kind == Kind.VARIABLES ? c.child(Kind.FIELD) : c; if (first.kind != Kind.FIELD || first.child(Kind.IDENTIFIER) == null) { front = null; continue; }
      String own = front(first, before); if (!own.equals(front)) { modifiers = new Align(true, null); type = new Align(true, null); name = new Align(true, null); sign = new Align(true, null); }
      put(first.child(Kind.MODIFIER_LIST), modifiers); put(first.child(Kind.TYPE), type); put(first.child(Kind.IDENTIFIER), name); put(first.child(Kind.EQ), sign); front = own;
      if (c.kind == Kind.VARIABLES) for (Block f : c.children) if (f.kind == Kind.FIELD && f != first) { put(f.child(Kind.EQ), sign); front = isBroken(f.previous().end, f.start) ? "name" : ""; }
    }
  }
  /** The first part of it that is no comment. */
  private static Block code(Block b) { if (b.isLeaf()) return b; Block part = b.children.getFirst(); while (part.kind.isComment() && part.next() != null) part = part.next(); return part; }
  /** Which parts of a field begin a line, by the kind of what stands before the first blank there. A line break behind the modifiers of the declaration before it, wherever that stands, counts too; for a field with a JavaDoc it is a break behind the JavaDoc before. */
  private String front(Block field, int before) {
    Block first = field.children.getFirst(), part = code(field); boolean isLine = isBroken(before, first.start);
    while (first.kind.isComment() && first.next() != null && isBroken(first.end, first.next().start)) { isLine = true; first = first.next(); }
    while (first != field.children.getLast() && first.next().is(Kind.TYPE, Kind.MODIFIER_LIST, Kind.BLOCK_COMMENT) && first.end == first.next().start) first = first.next();
    String own = isLine ? first.kind.isComment() && first.next() != null ? "comment, " + first.next().kind : first.kind.name() : isBehindBreak(field, part) ? field.children.getFirst().kind.name() : "";
    if (part.kind == Kind.MODIFIER_LIST) { Block front = front(field.child(Kind.TYPE), part); if (front != null) own += front.kind; }
    Block front = front(field.child(Kind.IDENTIFIER), part); return front != null && front.kind.isComment() ? own + front.kind : own;
  }
  /** The part that begins the line with b, when that is behind another one. */
  private Block front(Block b, Block other) { for (Block c = b; c != null && c.start > other.start; c = c.previous()) if (isBroken(c.previous().end, c.start)) return c; return null; }
  private boolean isBehindBreak(Block field, Block part) {
    Integer from = field.children.getFirst().kind == Kind.DOC_COMMENT ? documented.lower(field.start) : declared.lower(part.start);
    return !breaks.subSet(from == null ? 0 : from, field.start).isEmpty();
  }
  private static void put(Block b, Align a) { if (b != null) b.align = a; }

  /** Declarations of one line each, without blank lines and comments between them; a class of one line may stand there. */
  private void variables(Block body) {
    Align name = null, sign = null; int end = body.start; boolean goesOn = false;
    for (Block c : body.children) {
      boolean isApart = isApart(end, c.start), isBroken = isBroken(end, c.start); end = c.end; if (isApart) goesOn = false;
      if (c.kind.isComment()) { if (isBroken) goesOn = false; continue; }
      if (c.kind != Kind.DECLARATION_STATEMENT || isBroken(c.start, c.end) || c.children.getFirst().kind == Kind.BLOCK_COMMENT) { goesOn = false; continue; }
      if (c.child(Kind.CLASS_DECLARATION) != null) continue; if (!goesOn) { name = new Align(true, null); sign = new Align(true, null); goesOn = true; }
      for (Block v : c.children) if (v.kind == Kind.LOCAL_VARIABLE) { put(v.child(Kind.IDENTIFIER), name); put(v.child(Kind.EQ), sign); }
    }
  }

  /** The signs of assignments that follow each other. The names on both sides of them are aligned too, with the first one of all. */
  private void assignments(Block body) {
    Align sign = null, name = null; int end = body.start; boolean goesOn = false;
    for (Block c : body.children) {
      boolean isApart = isApart(end, c.start), isBroken = isBroken(end, c.start); end = c.end; if (isApart) goesOn = false;
      if (c.kind.isComment()) { if (isBroken) goesOn = false; continue; }
      Block assignment = c.kind == Kind.EXPRESSION_STATEMENT ? c.child(Kind.ASSIGNMENT) : null; if (assignment == null) { goesOn = false; continue; }
      if (!goesOn) { sign = new Align(true, null); name = new Align(true, null); goesOn = true; } for (Block a = assignment; a != null; a = a.child(Kind.ASSIGNMENT)) for (Block part : a.children) if (part.kind == Kind.EQ) part.align = sign; else if (part.kind == Kind.NAME) part.align = name;
    }
  }

  /** The bodies of methods that have one line each; blank lines and methods without a body may stand between them. */
  private void methods(Block body) {
    Align brace = null;
    for (Block c : body.children) {
      if (c.kind != Kind.METHOD || isBroken(c.start, c.end)) { brace = null; continue; } Block code = c.child(Kind.CODE_BLOCK); if (code == null) continue;
      if (brace == null) brace = new Align(true, null); code.align = brace;
    }
  }
}
