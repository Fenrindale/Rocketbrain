/** Where a list may go on in a new line, and which of its elements stand below each other. */
final class Wraps {
  private final String text; private final Style style; private final Marks marks;
  /** What the parameters of the last method stand below. */
  private Align above;
  Wraps(String text, Style style) { this.text = text; this.style = style; marks = new Marks(text); }

  void of(Block b) {
    Style s = style; Node n = b.node;
    switch (b.kind) {
      case PARAMETER_LIST -> {
        if (n.isIn(Kind.METHOD)) { list(b, s.METHOD_PARAMETERS_WRAP, s.ALIGN_MULTILINE_PARAMETERS, Kind.PARAMETER, Kind.RECEIVER, Kind.LINE_COMMENT, Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT, Kind.ANNOTATION); brackets(b); above(b); }
        else if (n.isIn(Kind.LAMBDA)) list(b, -1, s.ALIGN_MULTILINE_PARAMETERS, Kind.PARAMETER, Kind.LINE_COMMENT, Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT);
      }
      case ARGUMENT_LIST -> { items(b, s.CALL_PARAMETERS_WRAP, s.ALIGN_MULTILINE_PARAMETERS_IN_CALLS); if (s.PREFER_PARAMETERS_WRAP && !isArgument(n)) for (Block c : b.children) if (c.wrap != null) c.wrap.isAlone = true; anonymous(b); if (n.isIn(Kind.CALL)) brackets(b); }
      case ANNOTATION_ARGUMENTS -> parameters(b);
      case RECORD_HEADER -> { items(b, s.RECORD_COMPONENTS_WRAP, s.ALIGN_MULTILINE_RECORDS); }
      case RECORD_PATTERN_LIST -> items(b, s.DECONSTRUCTION_LIST_WRAP, s.ALIGN_MULTILINE_DECONSTRUCTION_LIST_COMPONENTS);
      case RESOURCE_LIST -> { items(b, s.RESOURCE_LIST_WRAP, s.ALIGN_MULTILINE_RESOURCES); }
      case CASE_LABELS -> items(b, s.SWITCH_EXPRESSIONS_WRAP, true);
      case ARRAY_INITIALIZER, ANNOTATION_ARRAY -> items(b, s.ARRAY_INITIALIZER_WRAP, s.ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION);
      case NAMES -> items(b, n.kind == Kind.THROWS_LIST ? new Wrap(s.THROWS_LIST_WRAP, true) : new Wrap(s.EXTENDS_LIST_WRAP), false);
      case EXTENDS_LIST, IMPLEMENTS_LIST, PERMITS_LIST -> { b.wrap = new Wrap(s.EXTENDS_KEYWORD_WRAP, true); names(b, s.ALIGN_MULTILINE_EXTENDS_LIST); }
      case THROWS_LIST -> { b.wrap = new Wrap(s.THROWS_KEYWORD_WRAP, true); names(b, s.ALIGN_MULTILINE_THROWS_LIST); }
      case FIELD, LOCAL_VARIABLE -> variable(b);
      case ASSIGNMENT -> { operands(b, new Wrap(s.ASSIGNMENT_WRAP, true), s.PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE, false); if (s.ALIGN_MULTILINE_ASSIGNMENT && !s.ALIGN_CONSECUTIVE_ASSIGNMENTS) { Align a = new Align(); for (Block c = b; c.kind == Kind.ASSIGNMENT; c = c.children.getLast()) c.children.getFirst().align = a; } }
      case BINARY, POLYADIC -> operands(b, new Wrap(s.BINARY_OPERATION_WRAP), s.BINARY_OPERATION_SIGN_ON_NEXT_LINE, s.ALIGN_MULTILINE_BINARY_OPERATION);
      case CONDITIONAL -> conditional(b);
      case ASSERT_STATEMENT -> operands(b, new Wrap(s.ASSERT_STATEMENT_WRAP), s.ASSERT_STATEMENT_COLON_ON_NEXT_LINE, false);
      case METHOD, SIGNATURE, CLASS_DECLARATION -> {
        Block list = b.child(Kind.MODIFIER_LIST), next = list == null ? null : list.next(); boolean isClass = n.kind == Kind.CLASS_DECLARATION;
        if (next != null && next.kind.isComment() && !next.is(Kind.BLOCK_COMMENT, isClass ? Kind.LINE_COMMENT : Kind.BLOCK_COMMENT) && list.node.children.stream().allMatch(c -> c.kind == Kind.ANNOTATION || c.kind.isComment()) && !marks.isAtType(list.children.getLast())) next.wrap = new Wrap(isClass ? s.CLASS_ANNOTATION_WRAP : s.METHOD_ANNOTATION_WRAP, true);
      }
      case METHOD_BODY, CODE_BLOCK -> { if (b.kind == Kind.METHOD_BODY && s.KEEP_SIMPLE_METHODS_IN_ONE_LINE) return; Wrap w = new Wrap(Wrap.LONG); for (Block c : b.children) if (c.kind.isStatement() || c.is(Kind.CASE_GROUP, Kind.SWITCH_RULE)) c.wrap = w; }
      case MODIFIER_LIST -> { if (!Frame.isBehindOpenList(n.parent)) modifiers(b); }
      case TYPE -> { if (b.child(Kind.OR) != null || n.isIn(Kind.PARAMETER) && n.parent.isIn(Kind.CATCH_SECTION)) catchTypes(b); }
      case CLASS_BODY -> { Wrap w = new Wrap(s.ENUM_CONSTANTS_WRAP, true); for (Block c : b.children) if (c.kind == Kind.ENUM_CONSTANT) c.wrap = w; }
      case CHAIN -> calls(b);
      case PARENTHESES -> { Align a = s.ALIGN_MULTILINE_PARENTHESIZED_EXPRESSION ? new Align() : null; for (Block c : b.children) if (!c.is(Kind.LPAREN, Kind.RPAREN, Kind.BLOCK_COMMENT)) c.align = a != null ? a : isAnonymous(c) ? new Align() : null; }
      default -> { }
    }
    behindAnnotations(b);
    if (b.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.DO_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_STATEMENT, Kind.SWITCH_RULE, Kind.LABELED_STATEMENT)) bodies(b);
  }

  private void list(Block b, int wrap, boolean aligned, Kind... kinds) {
    Wrap w = wrap < 0 ? null : new Wrap(wrap); Align a = aligned ? new Align() : null; for (Block c : b.children) if (c.is(kinds)) { c.wrap = w; c.align = a; }
  }
  /** All between the brackets but the commas. */
  /** The parameters of a method below one whose list has no end stand below those of that one, but not the first. */
  private void above(Block b) {
    boolean isBehind = Frame.isBehindOpenList(b.node.parent); Align own = null; for (Block c : b.children) if (c.align != null && own == null) { own = c.align; if (isBehind) c.align = null; } else if (c.align != null && isBehind && above != null) c.align = above;
    if (!isBehind) above = own;
  }
  private void items(Block b, int wrap, boolean aligned) { items(b, new Wrap(wrap), aligned); }
  private void items(Block b, Wrap w, boolean aligned) {
    Align a = aligned ? new Align() : null;
    for (Block c : b.children) if (!c.is(Kind.LPAREN, Kind.RPAREN, Kind.LBRACE, Kind.RBRACE, Kind.COMMA, Kind.SEMICOLON) && (c.kind != Kind.BLOCK_COMMENT || b.is(Kind.ARRAY_INITIALIZER, Kind.ANNOTATION_ARGUMENTS)) && !(c.kind.isComment() && b.is(Kind.ARGUMENT_LIST, Kind.NAMES))) { c.wrap = w; c.align = a; } else if (c.kind == Kind.SEMICOLON || c.kind.isComment() && (c.kind != Kind.BLOCK_COMMENT || b.is(Kind.ARRAY_INITIALIZER, Kind.ANNOTATION_ARGUMENTS)) || c.kind == Kind.RBRACE && b.kind == Kind.ARRAY_INITIALIZER && c.previous().kind == Kind.COMMA) { if (b.kind != Kind.ARGUMENT_LIST || c.index > 1 && (c.previous().align != null || c.previous().kind == Kind.COMMA)) c.align = a; if (b.kind == Kind.ARGUMENT_LIST && c.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT)) { c.wrap = w; c.align = a; } }
  }
  /** The parameters of an annotation; a comment is one of them, and the parenthesis behind it stands below it. A single parameter isn't aligned. */
  private void parameters(Block b) {
    Node pair = b.node.child(Kind.NAME_VALUE_PAIR); boolean isAligned = pair != null && pair.child(Kind.EQ) != null && b.node.children.stream().filter(c -> c.kind == Kind.NAME_VALUE_PAIR).count() > 1;
    Wrap w = new Wrap(style.ANNOTATION_PARAMETER_WRAP); Align a = style.ALIGN_MULTILINE_ANNOTATION_PARAMETERS ? new Align() : null;
    for (Block c : b.children) { boolean isComment = c.kind.isComment(); if (!c.is(Kind.LPAREN, Kind.RPAREN, Kind.COMMA)) c.wrap = w; if (isComment || isAligned && c.wrap != null || c.kind == Kind.RPAREN && c.previous().kind.isComment()) c.align = a; }
  }
  /** Does the call stand in the arguments of another one, not much deeper? */
  private static boolean isArgument(Node list) { Node p = list.parent.parent; for (int i = 0; i < 4 && p != null && !p.is(Kind.ARRAY_INITIALIZER, Kind.CODE_BLOCK); i++, p = p.parent) if (p.kind == Kind.ARGUMENT_LIST) return true; return false; }
  private static boolean isAnonymous(Block b) { return b.kind == Kind.NEW_EXPRESSION && b.child(Kind.ANONYMOUS_CLASS) != null; }
  /** Nameless classes at the front of the list: their bodies stand below the first one, as long as each begins on the line that the one before it ends on. */
  private void anonymous(Block b) {
    Align a = new Align(); int end = b.start; for (Block c : b.children) { if (c.is(Kind.DOC_COMMENT, Kind.BLOCK_COMMENT)) return; if (c.is(Kind.LPAREN, Kind.COMMA) || c.kind.isComment()) continue; if (c.align != null || !isAnonymous(c) || end > b.start && text.substring(end, c.start).indexOf('\n') >= 0) return; c.align = a; end = c.end; }
  }
  /** The names behind dots that are called, from the second on: what is no call begins the count anew. The call of a builder isn't aligned, and those behind it stand below each other anew. */
  private void calls(Block b) {
    if (style.KEEP_BUILDER_METHODS_INDENTS) indents(b); Wrap w = null; boolean isAligned = style.ALIGN_MULTILINE_CHAINED_METHODS, isCall = false; Align a = null; int count = 0;
    for (Block c : b.children) {
      if (c.index == 0) continue; boolean before = isCall, isComment = isComment(c); isCall = isCall(c);
      if (isAligned && (isCall || isComment)) { if (isBuilder(c)) a = null; else if (a == null || !before && !isComment(c.previous())) a = new Align(); c.align = a; }
      count = isCall ? before ? count : run(c) : 0; if (count > 1 && (before || style.WRAP_FIRST_METHOD_IN_CALL_CHAIN && !c.children.getFirst().kind.isComment())) { if (w == null) w = new Wrap(style.METHOD_CALL_CHAIN_WRAP, true); c.wrap = isBuilder(c) ? new Wrap(Wrap.ALWAYS, true) : w; }
    }
  }
  private static boolean isComment(Block link) { return link.children.size() == 1 && link.children.getFirst().kind.isComment(); }
  /** With a comment between the name and the arguments it is none. */
  private static boolean isCall(Block link) { Block list = link.child(Kind.ARGUMENT_LIST); return list != null && !(list.index > 0 && list.previous().kind.isComment()); }
  /** So many calls stand behind each other from here on. */
  private static int run(Block link) { int count = 0; for (Block c = link; c != null && isCall(c); c = c.next()) count++; return count; }
  private boolean isBuilder(Block link) { Block name = link.child(Kind.IDENTIFIER); return name != null && isCall(link) && isBuilder(style, text.substring(name.start, name.end)); }
  static boolean isBuilder(Style style, String name) {
    if (style.BUILDER_METHODS.isBlank()) return false; for (String builder : style.BUILDER_METHODS.split(",")) if (name.equals(builder.strip())) return true; return false;
  }
  /** What stood deeper than the calls of a builder stays so: it counts from the one of them furthest left that begins a line. */
  private void indents(Block b) {
    int first = Integer.MAX_VALUE; for (Block c : b.children) if (c.index > 0 && isBuilder(c)) { int column = column(c); if (column >= 0) first = Math.min(first, column); }
    if (first < Integer.MAX_VALUE) for (Block c : b.children) if (c.index > 0) c.deeper = Math.max(0, column(c) - first);
  }
  /** The column of what begins a line, else -1. */
  private int column(Block b) { int line = text.lastIndexOf('\n', b.start - 1); return line < 0 || !text.substring(line + 1, b.start).isBlank() ? -1 : b.start - line - 1; }
  private void brackets(Block b) { if (style.ALIGN_MULTILINE_METHOD_BRACKETS) { Align a = new Align(); for (Block c : b.children) if (c.is(Kind.LPAREN, Kind.RPAREN)) c.align = a; } }
  private void names(Block b, boolean aligned) { if (!aligned) return; Align a = new Align(), own = new Align(); for (Block c : b.children) { c.align = a; if (c.kind == Kind.NAMES) for (Block name : c.children) if (name.kind == Kind.REFERENCE) name.align = own; } }
  /** Operands with signs between them: a new line comes before the operand, or before the sign. */
  private void operands(Block b, Wrap w, boolean isBeforeSign, boolean aligned) {
    Align a = aligned ? new Align() : null; boolean first = true;
    for (Block c : b.children) {
      if (aligned && c.kind == Kind.BLOCK_COMMENT && c.index > 0 && Blocks.isChosen(b.node)) c.indent = Block.Indent.BELOW;
      if (c.kind == Kind.BLOCK_COMMENT || c.kind.isComment() && b.kind == Kind.ASSERT_STATEMENT) continue; c.align = a; boolean isSign = c.is(Kind.QUEST, Kind.COLON) || c.kind.isAssignment() || Spaces.operator(c.kind); if (c.is(Kind.ASSERT, Kind.SEMICOLON)) continue;
      if (first ? !isSign : isSign == isBeforeSign || isBeforeSign && c.kind.isComment()) c.wrap = w; first = false;
    }
  }
  /** a ? b : c: the operands stand below each other, and so do the signs. */
  private void conditional(Block b) {
    Wrap w = new Wrap(style.TERNARY_OPERATION_WRAP); Align operands = style.ALIGN_MULTILINE_TERNARY_OPERATION ? new Align() : null, signs = operands == null ? null : new Align(operands); boolean isBeforeSign = style.TERNARY_OPERATION_SIGNS_ON_NEXT_LINE;
    for (Block c : b.children) { part(c, w, operands, signs, isBeforeSign); if (c.kind == Kind.ELSE_PART) for (Block d : c.children) part(d, w, operands, signs, true); }
  }
  private static void part(Block c, Wrap w, Align operands, Align signs, boolean isBeforeSign) {
    if (c.kind == Kind.BLOCK_COMMENT) return; boolean isSign = c.is(Kind.QUEST, Kind.COLON, Kind.ELSE_PART); c.align = isSign ? signs : operands; if (isSign == isBeforeSign || isBeforeSign && c.kind.isComment() || c.index == 0 && c.parent.kind == Kind.CONDITIONAL) c.wrap = w;
  }
  /** int x = 1: the name and the value. */
  private void variable(Block b) {
    Wrap w = new Wrap(style.ASSIGNMENT_WRAP, true); boolean isValue = false;
    for (Block c : b.children) {
      if (c.kind == Kind.EQ) { isValue = true; if (style.PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE) c.wrap = w; } else if (c.is(Kind.MODIFIER_LIST, Kind.IDENTIFIER, Kind.LBRACKET, Kind.RBRACKET) || c.kind.isComment() && c.kind != Kind.BLOCK_COMMENT && c.node.previousCode() != null || isValue && !c.is(Kind.SEMICOLON, Kind.BLOCK_COMMENT) && !style.PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE) c.wrap = w;
    }
  }
  private int annotationWrap(Node list) {
    if (list.parent == null) return 0;
    return switch (list.parent.kind) { case METHOD -> style.METHOD_ANNOTATION_WRAP; case CLASS_DECLARATION, MODULE_DECLARATION -> style.CLASS_ANNOTATION_WRAP; case FIELD -> style.FIELD_ANNOTATION_WRAP; case ENUM_CONSTANT -> style.ENUM_FIELD_ANNOTATION_WRAP; case PARAMETER, RESOURCE_VARIABLE -> style.PARAMETER_ANNOTATION_WRAP; case RECORD_COMPONENT -> style.ANNOTATION_NEW_LINE_IN_RECORD_COMPONENT && style.RECORD_COMPONENTS_WRAP == Wrap.ALWAYS ? Wrap.ALWAYS : 0; case LOCAL_VARIABLE -> style.VARIABLE_ANNOTATION_WRAP; default -> 0; };
  }
  /** @A int x; in one line, if that is wanted. */
  private boolean isSingle(Node list) {
    int count = 0, others = 0; for (Node n : list.children) if (n.kind == Kind.ANNOTATION) count++; else if (!n.kind.isComment()) others++;
    return count == 1 && (list.isIn(Kind.FIELD) && style.DO_NOT_WRAP_AFTER_SINGLE_ANNOTATION || list.isIn(Kind.PARAMETER) && others == 0 && style.DO_NOT_WRAP_AFTER_SINGLE_ANNOTATION_IN_PARAMETER);
  }
  /** Annotations stand on lines of their own, but not one that follows a keyword. */
  private void modifiers(Block b) {
    int wrap = annotationWrap(b.node), behind = isSingle(b.node) ? 0 : wrap; boolean isBehindKeyword = false, isComponent = b.node.isIn(Kind.RECORD_COMPONENT);
    for (Block c : b.children) {
      Block before = c.previous(); if (c.kind.isComment()) { if (c.index == 0) continue; if (c.kind != Kind.BLOCK_COMMENT) c.wrap = (c.kind != Kind.LINE_COMMENT || isComponent && behind != 0) && before.kind == Kind.ANNOTATION ? new Wrap(behind, true) : new Wrap(c.kind == Kind.LINE_COMMENT ? Wrap.LONG : 0); continue; }
      if (c.kind == Kind.ANNOTATION && before != null && before.kind.isComment()) { c.wrap = new Wrap(marks.isAtType(c) ? 0 : wrap, true); continue; }
      if (c.kind != Kind.ANNOTATION) isBehindKeyword = true; if (before == null ? c.kind == Kind.ANNOTATION : before.kind == Kind.ANNOTATION) c.wrap = new Wrap(c.kind == Kind.ANNOTATION && isBehindKeyword && b.node.isIn(Kind.METHOD) || marks.isAtType(before == null ? c : before) ? 0 : before == null ? isComponent ? 0 : wrap : behind, true);
    }
  }
  private void behindAnnotations(Block b) {
    Block list = b.child(Kind.MODIFIER_LIST); if (list == null || list.isLeaf() || list.children.getLast().kind != Kind.ANNOTATION || Frame.isBehindOpenList(b.node)) return; Block next = list.next(); if (next == null || next.kind.isComment() && !(b.is(Kind.RECORD_COMPONENT, Kind.PARAMETER, Kind.ENUM_CONSTANT) && next.kind != Kind.BLOCK_COMMENT) || b.kind == Kind.PACKAGE_STATEMENT) return;
    boolean isAll = true; for (Block c : list.children) if (c.kind != Kind.ANNOTATION && !c.kind.isComment()) isAll = false; next.wrap = new Wrap(isAll && !isSingle(list.node) && !marks.isAtType(list.children.getLast()) ? annotationWrap(list.node) : 0, true);
  }
  private void catchTypes(Block b) {
    Wrap w = new Wrap(style.MULTI_CATCH_TYPES_WRAP); Align a = style.ALIGN_TYPES_IN_MULTI_CATCH ? new Align() : null; for (Block c : b.children) if (c.kind != Kind.BLOCK_COMMENT) { c.align = a; c.wrap = c.kind == Kind.OR ? new Wrap(0) : w; }
  }
  /** With assignments in columns an expression in the head of a loop is no block of its own, and neither is the one that the loop holds. */
  private boolean isPart(Block b) { return style.ALIGN_CONSECUTIVE_ASSIGNMENTS && b.kind == Kind.EXPRESSION_STATEMENT; }
  /** Statements that a control statement holds without braces. */
  private void bodies(Block b) {
    for (Block c : b.children) {
      if (!c.kind.isStatement()) continue; boolean isPart = b.kind == Kind.FOR_STATEMENT && (c.next() != null || Blocks.isInHead(c.node));
      if (isPart) continue; if (b.kind == Kind.LABELED_STATEMENT) c.wrap = new Wrap(b.node.parent.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.DO_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_STATEMENT) ? 0 : Wrap.ALWAYS, true);
      else if (c.kind == Kind.BLOCK_STATEMENT) { if (b.kind == Kind.DO_STATEMENT) c.wrap = new Wrap(Wrap.LONG, true); else if (b.is(Kind.FOR_STATEMENT, Kind.SWITCH_RULE)) c.wrap = new Wrap(style.BRACE_STYLE == 1 ? 0 : Wrap.LONG, true); }
      else if (c.kind == Kind.IF_STATEMENT && b.kind == Kind.IF_STATEMENT && c.previousCode().kind == Kind.ELSE && style.SPECIAL_ELSE_IF_TREATMENT) c.wrap = new Wrap(0);
      else { if (c.kind != Kind.EXPRESSION_STATEMENT || !style.ALIGN_CONSECUTIVE_ASSIGNMENTS) c.wrap = new Wrap(Wrap.LONG, true); if (b.kind == Kind.DO_STATEMENT && c.next() != null) c.next().wrap = new Wrap(Wrap.LONG, true); }
    }
    if (b.kind == Kind.DO_STATEMENT) { Block end = b.child(Kind.WHILE); if (end != null && end.previous().kind.isComment()) end.wrap = new Wrap(Wrap.LONG, true); }
    if (b.kind == Kind.FOR_STATEMENT) { Wrap w = new Wrap(style.FOR_STATEMENT_WRAP); Align a = style.ALIGN_MULTILINE_FOR ? new Align() : null; for (Block c : b.children) if (!c.is(Kind.FOR, Kind.LPAREN, Kind.RPAREN, Kind.SEMICOLON) && !c.kind.isComment() && (c.next() != null || Blocks.isInHead(c.node) || isPart(c))) { c.wrap = w; c.align = a; if (isPart(c)) for (Block x = c.child(Kind.ASSIGNMENT); x != null; x = x.child(Kind.ASSIGNMENT)) for (Block part : x.children) if (part.index > 0 && !(style.ALIGN_CONSECUTIVE_ASSIGNMENTS && part.is(Kind.CALL, Kind.CHAIN))) part.align = a; if (c.kind == Kind.DECLARATION_STATEMENT) for (Block v : c.children) { if (v.kind != Kind.BLOCK_COMMENT) v.align = a; if (v.kind == Kind.LOCAL_VARIABLE) for (Block part : v.children) if (part.kind != Kind.BLOCK_COMMENT || part.previous() != null && part.previous().kind == Kind.MODIFIER_LIST) part.align = a; } } }
  }
}
