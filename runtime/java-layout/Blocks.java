import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/**
 * Makes the blocks of a file from its tree: which neighbours form a group, and how deep each block stands below the one around it.
 * Where lines wrap and what is aligned say Wraps and Columns, what stands between two blocks Frame (new lines, blank lines) and Spaces (blanks).
 */
final class Blocks {
  private static final Block.Indent NONE = Block.Indent.NONE, NORMAL = Block.Indent.NORMAL, CONTINUATION = Block.Indent.CONTINUATION, REST = Block.Indent.REST, SMART = Block.Indent.SMART;
  private final String text; private final Style style; private final Wraps wraps; private final Frame frame;

  private Blocks(String text, Style style) { this.text = text; this.style = style; wraps = new Wraps(text, style); frame = new Frame(text, style); }
  static Block of(String text, Node file, Style style) {
    Blocks b = new Blocks(text, style); Block root = b.block(file, NONE); if (!root.isLeaf()) new Columns(text, style).align(root); b.gaps(root); return root;
  }
  private void gaps(Block block) { Block before = null; for (Block child : block.children) { if (before != null) child.gap = frame.between(block, before, child); gaps(child); before = child; } }

  private Block block(Node n, Block.Indent indent) {
    boolean isPlainCall = n.kind == Kind.CALL && n.isIn(Kind.ARRAY_INITIALIZER); Block b = new Block(n.kind == Kind.CALL && !isPlainCall ? Kind.CHAIN : n.kind, n, n.start, n.end, indent);
    if (n.isToken()) { if (n.kind == Kind.TEXT_BLOCK && !n.parent.isIn(Kind.ARRAY_INITIALIZER)) textBlock(b); return b; }
    switch (n.kind) {
      case CLASS_DECLARATION, ENUM_CONSTANT_BODY, MODULE_DECLARATION, ANONYMOUS_CLASS -> classLike(b);
      case CODE_BLOCK -> codeBlock(b);
      case METHOD -> method(b);
      case EXTENDS_LIST, IMPLEMENTS_LIST, PERMITS_LIST, THROWS_LIST -> names(b);
      case CALL -> { if (isPlainCall) all(b, n.children); else chain(b); }
      case CONDITIONAL -> conditional(b);
      default -> all(b, n.children);
    }
    wraps.of(b); return b;
  }
  private Block group(Kind kind, Block parent, List<Node> children, Block.Indent indent) {
    return new Block(kind, parent.node, children.getFirst().start, children.getLast().end, indent);
  }
  private void all(Block b, List<Node> children) {
    for (int i = 0; i < children.size(); i++) {
      Node n = children.get(i); if (n.start == n.end) continue;
      if (n.kind == Kind.FIELD && n.nextCode() != null && n.nextCode().kind == Kind.COMMA) { i = variables(b, children, i); continue; }
      b.add(block(n, indent(b, n)));
    }
  }

  /** a ? b : c with the signs at the begin of lines: the colon and what follows are a group. */
  private void conditional(Block b) {
    List<Node> all = b.node.children; int colon = 0; while (colon < all.size() && all.get(colon).kind != Kind.COLON) colon++; if (!style.TERNARY_OPERATION_SIGNS_ON_NEXT_LINE || colon == all.size()) { all(b, all); return; }
    all(b, all.subList(0, colon)); Block group = group(Kind.ELSE_PART, b, all.subList(colon, all.size()), REST); all(group, all.subList(colon, all.size())); b.add(group);
  }

  /** The members between the braces are a group of their own. */
  private void classLike(Block b) {
    List<Node> all = b.node.children; int brace = 0; while (brace < all.size() && all.get(brace).kind != Kind.LBRACE) brace++;
    all(b, all.subList(0, brace)); if (brace == all.size()) return;
    int end = all.size(); while (all.get(end - 1).kind.isComment() && all.indexOf(b.node.child(Kind.RBRACE)) >= 0) end--;
    Block body = group(Kind.CLASS_BODY, b, all.subList(brace, end), braces(b.kind == Kind.MODULE_DECLARATION ? style.BRACE_STYLE : style.CLASS_BRACE_STYLE)); all(body, all.subList(brace, end)); wraps.of(body); b.add(body); all(b, all.subList(end, all.size()));
  }
  /** Where the braces themselves stand: shifted by a level or not. */
  private Block.Indent braces(int brace) { return brace == 3 || brace == 4 ? NORMAL : NONE; }
  /** Behind comments the method itself is a group. */
  private void method(Block b) {
    List<Node> all = b.node.children; int at = 0; while (at < all.size() && !all.get(at).kind.isComment()) at++; while (at < all.size() && all.get(at).kind.isComment()) at++; if (at == all.size() || all.get(at).is(Kind.CODE_BLOCK, Kind.SEMICOLON)) { all(b, all); return; }
    all(b, all.subList(0, at)); Block group = group(Kind.SIGNATURE, b, all.subList(at, all.size()), NONE); all(group, all.subList(at, all.size())); wraps.of(group); b.add(group);
  }
  /** int a, b = 1, c; are a group, up to a blank line and up to a field that begins with a comment. */
  private int variables(Block b, List<Node> children, int from) {
    int to = from;
    for (int i = from + 1; i < children.size(); i++) {
      Node n = children.get(i); if (n.kind.isComment() || n.kind == Kind.COMMA) continue; if (n.kind != Kind.FIELD || n.previousCode().kind != Kind.COMMA || n.children.getFirst().kind.isComment() || isBehindBlankLine(n.start)) break; to = i;
    }
    if (to == from) { b.add(block(children.get(from), b.is(Kind.FILE, Kind.IMPLICIT_CLASS) ? NONE : member(b))); return to; }
    Block group = group(Kind.VARIABLES, b, children.subList(from, to + 1), b.is(Kind.FILE, Kind.IMPLICIT_CLASS) ? REST : member(b)); for (Node n : children.subList(from, to + 1)) group.add(block(n, REST)); wraps.of(group); b.add(group); return to;
  }
  private boolean isBehindBlankLine(int at) { int lines = 0; for (int i = at - 1; i >= 0 && Character.isWhitespace(text.charAt(i)); i--) if (text.charAt(i) == '\n') lines++; return lines > 1; }
  private void names(Block b) {
    Node keyword = b.node.code(); int at = keyword == null ? 0 : b.node.children.indexOf(keyword) + 1; List<Node> all = b.node.children;
    Block.Indent deep = b.kind == Kind.THROWS_LIST && style.ALIGN_THROWS_KEYWORD ? NONE : CONTINUATION; for (Node n : all.subList(0, at)) b.add(block(n, deep)); if (at == all.size()) return;
    Block group = group(Kind.NAMES, b, all.subList(at, all.size()), NONE); for (Node n : group.node.children.subList(at, all.size())) group.add(block(n, CONTINUATION)); wraps.of(group); b.add(group);
  }

  private void codeBlock(Block b) {
    Block to = b; if (b.node.isIn(Kind.METHOD)) { to = group(Kind.METHOD_BODY, b, b.node.children, NONE); b.add(to); }
    List<Node> all = b.node.children;
    for (int i = 0; i < all.size(); i++) {
      if (all.get(i).kind != Kind.SWITCH_LABEL || to != b) { to.add(block(all.get(i), indent(to, all.get(i)))); continue; }
      // What follows break and return belongs to the case no more.
      int end = i + 1; while (end < all.size() && !all.get(end).is(Kind.SWITCH_LABEL, Kind.RBRACE) && !all.get(end - 1).is(Kind.BREAK_STATEMENT, Kind.RETURN_STATEMENT)) end++;
      Block group = group(Kind.CASE_GROUP, b, all.subList(i, end), (style.INDENT_CASE_FROM_SWITCH || !b.node.isIn(Kind.SWITCH_STATEMENT)) && style.BRACE_STYLE != 3 ? NORMAL : NONE); for (Node n : all.subList(i, end)) group.add(block(n, indent(group, n))); wraps.of(group); to.add(group); i = end - 1;
    }
    if (to != b) wraps.of(to);
  }

  /** a.b(1).c().d(): a, then a link for each name behind a dot with its arguments. */
  private void chain(Block b) {
    ArrayDeque<Node> back = new ArrayDeque<>(); Node at = b.node;
    while (true) {
      if (at.kind == Kind.CALL && at.children.getFirst().is(Kind.NAME)) { for (int i = at.children.size() - 1; i > 0; i--) back.push(at.children.get(i)); at = at.children.getFirst(); }
      else if (at.kind == Kind.NAME && at.children.size() > 1 && isQualified(at)) { for (int i = at.children.size() - 1; i > 0; i--) back.push(at.children.get(i)); at = at.children.getFirst(); }
      else { if (at.kind == Kind.CALL || at.kind == Kind.NAME) for (int i = at.children.size() - 1; i >= 0; i--) back.push(at.children.get(i)); else back.push(at); break; }
    }
    List<Node> parts = new ArrayList<>(back); int from = 0; Block.Indent deep = style.ALIGN_MULTILINE_CHAINED_METHODS && isChosen(b.node) ? Block.Indent.BELOW : SMART;
    for (int i = 1; i <= parts.size(); i++) if (i == parts.size() || parts.get(i).kind == Kind.DOT && !isLineEnd(parts, i) || i > 1 && parts.get(i - 1).kind == Kind.DOT && isLineEnd(parts, i - 1) && parts.get(i).kind != Kind.TYPE_ARGUMENTS || parts.get(i).kind.isComment() || parts.get(i - 1).kind.isComment() && parts.get(i).kind == Kind.DOT && !isLineEnd(parts, i)) {
      List<Node> own = parts.subList(from, i); Block link = group(Kind.LINK, b, own, from == 0 ? NONE : own.getFirst().kind.isComment() ? CONTINUATION : deep); for (int k = 0; k < own.size(); k++) { Node n = own.get(k); link.add(block(n, from > 0 && (k == 0 || n.kind == Kind.DOT && k == own.size() - 1) ? NONE : REST)); } b.add(link); from = i;
    }
  }
  /** Is it a part of b or c in the innermost a ? b : c around it? */
  static boolean isChosen(Node n) { for (Node p = n; p.parent != null; p = p.parent) if (p.parent.kind == Kind.CONDITIONAL) return p.previousCode() != null; return false; }
  /** A dot at the end of a line stays with the name before it, and so does a.⏎<T>b(). */
  private boolean isLineEnd(List<Node> parts, int i) { return style.KEEP_LINE_BREAKS && i + 1 < parts.size() && text.substring(parts.get(i).end, parts.get(i + 1).start).indexOf('\n') >= 0; }
  private static boolean isQualified(Node name) { for (Node n : name.children) if (n.kind == Kind.DOT) return true; return false; }

  /** The first quotes, and each line without the blanks that all of them begin with. */
  private void textBlock(Block b) {
    int at = b.start + 3; while (at < b.end && text.charAt(at) != '\n') at++; if (at == b.end || b.end - b.start < 7 || !text.startsWith("\"\"\"", b.end - 3)) return; int first = at;
    int common = Integer.MAX_VALUE; List<int[]> lines = new ArrayList<>();
    while (at < b.end) { int from = at + 1; at = from; while (at < b.end && text.charAt(at) != '\n') at++; int code = from; while (code < at && (text.charAt(code) == ' ' || text.charAt(code) == '\t')) code++; if (code < at) { common = Math.min(common, code - from); lines.add(new int[] { from, at }); } }
    b.add(new Block(Kind.TEXT_PIECE, null, b.start, first, NONE)); for (int[] line : lines) b.add(new Block(Kind.TEXT_PIECE, null, line[1] == b.end && text.substring(line[0], b.end - 3).isBlank() ? b.end - 3 : line[0] + common, line[1], CONTINUATION));
    if (style.ALIGN_MULTILINE_TEXT_BLOCKS) { Align a = new Align(); for (Block c : b.children) c.align = a; }
  }

  private Block.Indent member(Block body) {
    if (body.node.kind == Kind.MODULE_DECLARATION) return style.BRACE_STYLE == 3 ? NONE : NORMAL; if (style.CLASS_BRACE_STYLE == 3) return NONE;
    if (style.DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS && body.kind == Kind.CLASS_BODY && body.node.isIn(Kind.FILE)) return NONE; return NORMAL;
  }

  /** The brace of an enum in which other members follow the constants without a semicolon. */
  private static boolean isBehindOpenConstants(Node brace) {
    boolean isMember = false; for (Node p = brace.previousCode(); p != null && (p.kind != Kind.SEMICOLON || isLoneWord(p.previousCode())); p = p.previousCode()) if (p.kind == Kind.ENUM_CONSTANT) return isMember && !(p.nextCode().kind == Kind.ERROR && !isLoneWord(p.nextCode())); else if (p.kind != Kind.COMMA) isMember = true; return false;
  }
  /** Words that no member can be made of; the first is a name. */
  private static boolean isLoneWord(Node n) { while (n != null && n.kind == Kind.ERROR && n.previousCode() != null && n.previousCode().kind == Kind.ERROR) n = n.previousCode(); return n != null && n.kind == Kind.ERROR && (n.first().kind == Kind.IDENTIFIER || n.first().kind == Kind.LT); }
  /** case 1: { } break; */
  private static boolean isBehindBlock(Node n) { for (Node p = n.previous(); p != null && p.kind != Kind.SWITCH_LABEL; p = p.previous()) if (p.kind == Kind.BLOCK_STATEMENT) return true; return false; }

  /** How deep a part stands in the block around it. */
  private Block.Indent indent(Block b, Node n) {
    boolean isBrace = n.is(Kind.LBRACE, Kind.RBRACE), isParenthesis = n.is(Kind.LPAREN, Kind.RPAREN); if (isBody(b.node) && !b.is(Kind.BLOCK_STATEMENT, Kind.EMPTY_STATEMENT) || b.kind == Kind.BLOCK_STATEMENT && n.kind.isComment() && b.node.isIn(Kind.IF_STATEMENT)) return control(b, n);
    if (b.is(Kind.MODIFIER_LIST, Kind.METHOD, Kind.FIELD, Kind.CLASS_DECLARATION) && n.kind != Kind.CODE_BLOCK && !n.kind.isComment() && Frame.isBehindOpenList(b.kind == Kind.MODIFIER_LIST ? b.node.parent : b.node)) return REST;
    switch (b.kind) {
      case FILE, IMPORT_LIST, PACKAGE_STATEMENT, MODIFIER_LIST, IMPLICIT_CLASS, RECORD_COMPONENT, CASE_LABELS, BLOCK_STATEMENT -> { return NONE; }
      case CLASS_DECLARATION, ANONYMOUS_CLASS, MODULE_DECLARATION -> { if (n.kind.isComment()) return n.previousCode() == null ? NONE : n.previousCode().kind == Kind.RBRACE ? NORMAL : CONTINUATION; return n.is(Kind.TYPE_PARAMETER_LIST, Kind.RECORD_HEADER, Kind.ARGUMENT_LIST) ? CONTINUATION : NONE; }
      case CLASS_BODY -> { if (n.kind.isComment() && n.previousCode() != null && n.nextCode() != null && n.previousCode().is(Kind.ENUM_CONSTANT, Kind.COMMA) && n.nextCode().is(Kind.ENUM_CONSTANT, Kind.COMMA, Kind.SEMICOLON)) return NORMAL; return n.kind == Kind.RBRACE && isBehindOpenConstants(n) ? NORMAL : isBrace || b.node.kind == Kind.ANONYMOUS_CLASS && Frame.isDouble(n) ? NONE : n.kind == Kind.ENUM_CONSTANT || Frame.isBehindConstants(n) ? NORMAL : member(b); }
      case SIGNATURE -> { return n.kind == Kind.CODE_BLOCK ? braces(style.METHOD_BRACE_STYLE) : n.kind.isComment() && n.previousCode().kind == Kind.SEMICOLON ? NORMAL : NONE; }
      case METHOD -> { if (n.kind.isComment()) return n.previousCode() == null || isBehindComment(n) ? NONE : comment(n, style.METHOD_BRACE_STYLE); if (n.kind == Kind.CODE_BLOCK) return n.previous().kind.isComment() && !isBehindComment(n.previous()) ? NONE : braces(style.METHOD_BRACE_STYLE); return isBehindComment(n) && n.kind != Kind.THROWS_LIST ? NONE : n.is(Kind.PARAMETER_LIST, Kind.SEMICOLON, Kind.LBRACKET, Kind.RBRACKET) ? CONTINUATION : NONE; }
      case INITIALIZER -> { return n.kind.isComment() && n.previousCode() != null ? comment(n, style.BRACE_STYLE) : n.kind == Kind.CODE_BLOCK && n.previousCode() != null ? braces(style.BRACE_STYLE) : NONE; }
      case METHOD_BODY -> { return isBrace || style.METHOD_BRACE_STYLE == 3 ? NONE : NORMAL; }
      case CODE_BLOCK -> { return isBrace || style.BRACE_STYLE == 3 || !style.INDENT_CASE_FROM_SWITCH && b.node.isIn(Kind.SWITCH_STATEMENT) || b.node.isIn(Kind.LAMBDA) && style.LAMBDA_BRACE_STYLE == 3 ? NONE : NORMAL; }
      case CASE_GROUP -> { return n.is(Kind.SWITCH_LABEL, Kind.BLOCK_STATEMENT) || isBehindBlock(n) ? NONE : NORMAL; }
      case TYPE_PARAMETER -> { return n.kind == Kind.EXTENDS_BOUND_LIST || (n.kind == Kind.ANNOTATION || n.kind.isComment()) && n.previousCode() != null ? CONTINUATION : NONE; }
      case PARAMETER_LIST -> { return isParenthesis ? NONE : b.node.isIn(Kind.METHOD) ? SMART : REST; }
      case ARGUMENT_LIST -> { return isParenthesis ? NONE : b.node.isIn(Kind.CALL) ? SMART : REST; }
      case ANNOTATION_ARGUMENTS, RECORD_HEADER, RESOURCE_LIST, RECORD_PATTERN_LIST, PARENTHESES -> { return isParenthesis ? NONE : REST; }
      case ARRAY_INITIALIZER, ANNOTATION_ARRAY -> { return isBrace ? NONE : REST; }
      case SWITCH_EXPRESSION, LAMBDA, SWITCH_STATEMENT, IF_STATEMENT, WHILE_STATEMENT, FOR_STATEMENT, FOREACH_STATEMENT, DO_STATEMENT, TRY_STATEMENT, CATCH_SECTION, SYNCHRONIZED_STATEMENT -> { return control(b, n); }
      case SWITCH_RULE -> { return n.kind.isComment() ? n.nextCode() != null && n.nextCode().kind == Kind.BLOCK_STATEMENT ? comment(n, style.BRACE_STYLE) : isDocument(n) ? document(n) : deeper() : n.is(Kind.CASE, Kind.DEFAULT) ? NONE : n.kind == Kind.BLOCK_STATEMENT ? n.previous().kind.isComment() && text.substring(n.previous().end, n.start).indexOf('\n') < 0 ? NONE : braces(style.BRACE_STYLE) : CONTINUATION; }
      case EXPRESSION_STATEMENT -> { return n.kind == Kind.CALL ? REST : n.previous() != null && n.previous().kind == Kind.MODIFIER_LIST ? CONTINUATION : NONE; }
      case EMPTY_STATEMENT -> { return b.node.isIn(Kind.FOR_STATEMENT) ? REST : NONE; }
      case LABELED_STATEMENT -> { return n.kind.isStatement() || n.kind.isComment() ? NONE : Block.Indent.LABEL; }
      default -> { }
    }
    if (n.kind == Kind.ANNOTATION && !(b.kind == Kind.ANNOTATION_METHOD && b.node.children.getFirst().kind.isComment())) return NONE;
    if (n.previousCode() != null && n.previousCode().kind == Kind.MODIFIER_LIST && !isBehindBlockComment(n) && !(n.previous().kind == Kind.LINE_COMMENT && b.kind == Kind.FIELD && b.node.children.getFirst().kind.isComment())) return NONE;
    if (b.node.children.getFirst().kind.isComment()) return n.previousCode() == null ? NONE : CONTINUATION; return REST;
  }
  /** Stands a comment that isn't a line comment between a part and the modifiers before it? */
  private static boolean isBehindBlockComment(Node n) { for (Node c = n.previous(); c != null && c.kind.isComment(); c = c.previous()) if (c.kind != Kind.LINE_COMMENT) return true; return false; }
  /** A comment inside a statement: with the braces shifted it stands where they would without that. */
  private Block.Indent deeper() { return style.BRACE_STYLE == 3 ? NONE : NORMAL; }
  /** A comment inside the header of a method or a statement; those that end the lines before a brace stand where the brace does. */
  private Block.Indent comment(Node n, int braces) {
    Node next = n.next(); while (n.kind != Kind.BLOCK_COMMENT && next != null && next.kind != Kind.BLOCK_COMMENT && next.kind.isComment()) next = next.next();
    if (n.kind != Kind.BLOCK_COMMENT && next != null && next.is(Kind.BLOCK_STATEMENT, Kind.CODE_BLOCK)) return braces(braces); return isDocument(n) ? braces(braces) : braces == 3 ? NONE : NORMAL;
  }
  /** Is there another comment before it, and something between them? */
  private static boolean isBehindComment(Node n) { Node p = n.kind.isComment() ? n.previousCode() : n; while (p != null && !p.kind.isComment()) p = p.previous(); return p != null && p.previousCode() != null; }
  /** In the head of a statement it stands where a brace would, behind a block below its brace. */
  private Block.Indent document(Node n) { return n.previousCode() != null && n.previousCode().is(Kind.BLOCK_STATEMENT, Kind.CODE_BLOCK, Kind.CATCH_SECTION) ? NONE : braces(style.BRACE_STYLE); }
  private static boolean isDocument(Node n) { return n.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT); }
  /** A statement that a control statement holds without braces. */
  private static boolean isBody(Node n) { return n != null && n.kind.isStatement() && n.isIn(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_STATEMENT, Kind.DO_STATEMENT) && !isInHead(n); }
  /** Does it stand between the parentheses of a "for"? The closing one may lack. */
  static boolean isInHead(Node n) { return n.isIn(Kind.FOR_STATEMENT) && (n.nextCode() != null || n.parent.child(Kind.RPAREN) == null); }
  private Block.Indent control(Block b, Node n) {
    if (n.kind == Kind.CODE_BLOCK) return braces(b.kind == Kind.LAMBDA ? style.LAMBDA_BRACE_STYLE : style.BRACE_STYLE); if (b.is(Kind.LAMBDA, Kind.SWITCH_EXPRESSION)) return REST;
    if (n.kind == Kind.BLOCK_STATEMENT && b.kind != Kind.LABELED_STATEMENT) return braces(style.BRACE_STYLE);
    if (b.kind == Kind.EXPRESSION_STATEMENT && (n.kind != Kind.SEMICOLON || style.ALIGN_CONSECUTIVE_ASSIGNMENTS) && !n.kind.isComment()) return NONE;
    if (b.is(Kind.LABELED_STATEMENT, Kind.DECLARATION_STATEMENT) && !n.kind.isComment()) return n.previousCode() == null ? NONE : CONTINUATION;
    if (n.is(Kind.LPAREN, Kind.RPAREN, Kind.CATCH_SECTION, Kind.IDENTIFIER) || n.kind.isKeyword()) return NONE;
    if (n.kind.isComment() && n.nextCode() != null && n.nextCode().is(Kind.BLOCK_STATEMENT, Kind.CODE_BLOCK, Kind.LPAREN, Kind.RESOURCE_LIST)) return comment(n, style.BRACE_STYLE);
    if (n.kind.isComment() && b.is(Kind.TRY_STATEMENT, Kind.SWITCH_STATEMENT, Kind.SYNCHRONIZED_STATEMENT)) return isDocument(n) ? document(n) : b.kind == Kind.TRY_STATEMENT ? NONE : deeper();
    if (n.kind.isComment() && !isBody(b.node) | b.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_STATEMENT, Kind.DO_STATEMENT)) {
      Node before = n.previousCode(), next = n.nextCode(); if (next != null && isDocument(n)) return document(n); if (b.kind == Kind.DO_STATEMENT && before != null && before.kind == Kind.BLOCK_STATEMENT) return NONE;
      if (b.is(Kind.FOR_STATEMENT, Kind.DO_STATEMENT) && next != null) return deeper();
    }
    if (n.kind.isComment()) return isBody(b.node) && !b.node.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_STATEMENT, Kind.DO_STATEMENT) || n.previousCode() != null && n.previousCode().kind.isStatement() ? b.kind == Kind.IF_STATEMENT && n.nextCode() != null ? n.previousCode().kind == Kind.BLOCK_STATEMENT ? NONE : deeper() : CONTINUATION : deeper();
    if (!n.kind.isStatement() || n.is(Kind.RESOURCE_LIST) || b.kind == Kind.FOR_STATEMENT && isInHead(n)) return CONTINUATION;
    if (n.kind == Kind.IF_STATEMENT && b.kind == Kind.IF_STATEMENT && n.previous().kind == Kind.ELSE && (style.SPECIAL_ELSE_IF_TREATMENT || style.BRACE_STYLE == 3)) return NONE;
    return NORMAL;
  }
}
