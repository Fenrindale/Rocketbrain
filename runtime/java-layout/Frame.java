/** What stands between two neighbours: new lines, blank lines, and the blanks that Spaces says when they are on one line. */
final class Frame {
  private final String text; private final Style style; private final Spaces spaces; private final Imports imports; private final Marks marks;
  Frame(String text, Style style) { this.text = text; this.style = style; spaces = new Spaces(text, style); imports = new Imports(text, style); marks = new Marks(text); }

  /** On one line, or on the lines of the text. */
  private Gap flow(int blanks) { return new Gap(blanks, blanks, 0, style.KEEP_LINE_BREAKS, style.KEEP_BLANK_LINES_IN_CODE); }
  private Gap flow(int blanks, int blank) { return new Gap(blanks, blanks, 0, style.KEEP_LINE_BREAKS, blank); }
  /** As in the text, also where line breaks are not kept. */
  private Gap free(int blanks) { return kept(blanks, style.KEEP_BLANK_LINES_IN_CODE); }
  private Gap kept(int blanks, int blank) { return new Gap(blanks, blanks, 0, true, blank); }
  /** Always on one line. */
  private Gap joined(int blanks) { return new Gap(blanks, blanks, 0, false, 0); }
  /** On one line, but blank lines stay. */
  private Gap close(int blanks) { return new Gap(blanks, blanks, 0, false, style.KEEP_BLANK_LINES_IN_CODE); }
  private Gap lines(int blanks, int lines, int blank) { return new Gap(blanks, blanks, lines, style.KEEP_LINE_BREAKS, blank); }
  private Gap apart(int lines, int blank) { return new Gap(0, Gap.ANY, lines, style.KEEP_LINE_BREAKS, blank); }

  Gap between(Block parent, Block left, Block right) {
    Kind in = parent.kind, l = left.kind, r = right.kind; int s = spaces.between(parent, left, right);
    if (r == Kind.TEXT_PIECE) return null;
    // What doesn't fit stays where it is, and what follows stands close to it.
    if (l == Kind.ERROR && r == Kind.ERROR && right.first().kind != Kind.IDENTIFIER && isNameBehindConstant(left.node)) return Gap.AS_IS;
    // Two signs without a place in a class don't become one.
    if (l == Kind.ERROR && r == Kind.ERROR && in == Kind.CLASS_BODY && text.charAt(left.end - 1) == '>' && ">=".indexOf(text.charAt(right.start)) >= 0) return Gap.AS_IS;
    if (text.charAt(right.start) == '.' && text.charAt(left.end - 1) == '.') { Block list = parent; while (list.is(Kind.NAME, Kind.CALL, Kind.CHAIN, Kind.LINK)) list = list.parent; return list.kind == Kind.ARGUMENT_LIST ? free(0) : Gap.AS_IS; } boolean isUnfinished = l == Kind.ERROR && left.children.getFirst().kind == Kind.MODIFIER_LIST; if (l == Kind.ERROR && r == Kind.ERROR && (!isUnfinished || text.charAt(right.start) == ';') && parent.is(Kind.FILE, Kind.CLASS_BODY, Kind.CLASS_DECLARATION)) return free(isOneWord(left.end, right.start) ? 1 : 0);
    // The words before the name of a member below a list without its end.
    if (!l.isComment() && !r.isComment() && (in == Kind.MODIFIER_LIST && isBehindOpenList(parent.node.parent) || (l == Kind.MODIFIER_LIST && r != Kind.CODE_BLOCK || l == Kind.TYPE_PARAMETER_LIST || l == Kind.TYPE || in == Kind.FIELD && (l == Kind.EQ || r == Kind.EQ)) && isBehindOpenList(parent.node))) return flow(isOneWord(left.end, right.start) ? 1 : 0);
    // What can't stand among parameters, as "= 1".
    if (parent.is(Kind.PARAMETER_LIST, Kind.RECORD_HEADER) && (l == Kind.ERROR && !r.isComment() || l == Kind.COMMA && r == Kind.ERROR && left.previous().kind == Kind.ERROR)) return flow(isOneWord(left.end, right.start) ? 1 : 0);
    if (l == Kind.ENUM_CONSTANT && r == Kind.ERROR && right.first().kind == Kind.IDENTIFIER) return flow(isOneWord(left.end, right.start) ? 1 : 0);
    if (in == Kind.ERROR || right.first().parent.kind == Kind.ERROR || r == Kind.ERROR && parent.is(Kind.METHOD_BODY, Kind.CODE_BLOCK, Kind.CASE_GROUP)) return Gap.AS_IS; if (l == Kind.ERROR && r == Kind.RBRACE && in == Kind.CLASS_BODY) return isUnfinished && !isBroken(left.end, right.start) ? Gap.AS_IS : lines(0, 1, isUnfinished ? 0 : style.KEEP_BLANK_LINES_BEFORE_RBRACE);
    if (l == Kind.ERROR && r != Kind.CLASS_BODY && r != Kind.CODE_BLOCK) return r.isMember() && parent.is(Kind.FILE, Kind.IMPLICIT_CLASS, Kind.CLASS_BODY) && !(r == Kind.FIELD && right.child(Kind.IDENTIFIER) == null) ? member(parent, left, right, s) : free(isOneWord(left.end, right.start) ? 1 : 0);
    if ((r == Kind.LINK || r == Kind.NAMES) && right.children.getFirst().kind.isComment()) return new Gap(0, Gap.ANY, 0, true, style.KEEP_BLANK_LINES_IN_CODE).column();
    if (l == Kind.LINK && left.children.getLast().kind.isComment() || in == Kind.LINK && l.isComment() && r == Kind.DOT && right.next() == null) return !(l == Kind.LINK ? left.children.getLast().kind : l).isLineComment() ? flow(0) : lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE);
    if (in == Kind.LABELED_STATEMENT && r.isComment() && r != Kind.BLOCK_COMMENT && right.previousCode() != null && right.previousCode().kind == Kind.COLON) return lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE).column();
    if (r.isComment()) return r == Kind.BLOCK_COMMENT && !parent.is(Kind.ARRAY_INITIALIZER, Kind.ANNOTATION_ARGUMENTS) ? Comments.isPlain(text, right.start, right.end) ? Gap.AS_IS : null : new Gap(0, Gap.ANY, 0, true, style.KEEP_BLANK_LINES_IN_CODE).column();
    if ((l == Kind.ENUM_CONSTANT && (r == Kind.SEMICOLON || r == Kind.COMMA) || in == Kind.VARIABLES && r == Kind.COMMA) && !left.children.isEmpty() && left.children.getLast().kind.isLineComment()) return free(0);
    // The comment below the imports of a file without a class stands apart from its first member.
    if (in == Kind.IMPLICIT_CLASS && left.index == 0 && l.isComment() && !r.isComment()) return lines(0, 1 + around(parent, left, right), Imports.KEPT);
    if (endsWithComment(left) && in != Kind.IMPORT_LIST) { Gap gap = behindComment(parent, left, right, s); if (gap != LIKE_CODE) return gap; }
    if (parent.is(Kind.FILE, Kind.IMPLICIT_CLASS, Kind.CLASS_BODY, Kind.METHOD_BODY, Kind.CODE_BLOCK, Kind.CASE_GROUP) && !r.isComment() && !(r == Kind.RBRACE && parent.kind == Kind.CLASS_BODY) && (isListOpen(left.node) || parent.is(Kind.FILE, Kind.IMPLICIT_CLASS, Kind.CLASS_BODY) && isHead(right.node))) return Gap.AS_IS;
    // An annotation whose name isn't typed yet.
    if (l == Kind.MODIFIER_LIST && left.node.last().kind == Kind.AT) return flow(s);
    switch (in) {
      case FILE, IMPLICIT_CLASS, CLASS_BODY -> { return member(parent, left, right, s); }
      case MODIFIER_LIST -> { return l == Kind.ANNOTATION && r != Kind.ANNOTATION && (r == Kind.FINAL || parent.parent.is(Kind.LOCAL_VARIABLE, Kind.PARAMETER, Kind.RESOURCE_VARIABLE)) && !isAstray(parent.parent, r) ? close(s) : flow(s); }
      case IMPORT_LIST -> { if (l.isComment()) return l == Kind.BLOCK_COMMENT ? null : l == Kind.DOC_COMMENT ? kept(0, Imports.KEPT) : lines(0, 1, Imports.KEPT); return l == Kind.SEMICOLON || r == Kind.SEMICOLON ? free(0) : imports.between(left.node, right.node); }
      case PACKAGE_STATEMENT -> { return l == Kind.MODIFIER_LIST ? lines(1, 1, style.KEEP_BLANK_LINES_IN_CODE) : r == Kind.SEMICOLON ? free(s) : flow(s); }
      case IMPORT_STATEMENT, IMPORT_STATIC_STATEMENT, IMPORT_MODULE_STATEMENT -> { return r == Kind.SEMICOLON || l == Kind.DOT || r == Kind.DOT ? free(s) : flow(s); }
      case PROVIDES_STATEMENT, USES_STATEMENT, EXPORTS_STATEMENT, OPENS_STATEMENT -> { return r == Kind.SEMICOLON && parent.child(Kind.TO) == null ? free(s) : flow(s); }
      case DO_STATEMENT -> { return r == Kind.SEMICOLON ? free(s) : control(parent, left, right, s); }
      case TYPE_PARAMETER_LIST -> { return r == Kind.COMMA ? free(s) : flow(s); }
      case CLASS_DECLARATION, ANONYMOUS_CLASS, ENUM_CONSTANT -> { if (r == Kind.CLASS_BODY) return brace(parent, right, style.CLASS_BRACE_STYLE, s); if (r == Kind.ENUM_CONSTANT_BODY) return brace(parent, right, style.BRACE_STYLE, s); if (l == Kind.MODIFIER_LIST && in == Kind.CLASS_DECLARATION) return modifiers(s, r != Kind.AT || left.children.getLast().kind == Kind.ANNOTATION); return r == Kind.RECORD_HEADER ? free(s) : flow(s); }
      case MODULE_DECLARATION -> { return l == Kind.MODIFIER_LIST ? modifiers(s, false) : flow(s); }
      case METHOD, SIGNATURE, ANNOTATION_METHOD -> { if (r == Kind.CODE_BLOCK) return brace(parent, right, style.METHOD_BRACE_STYLE, s); if (l == Kind.MODIFIER_LIST) return modifiers(s, left.children.getLast().kind == Kind.ANNOTATION && r != Kind.IDENTIFIER); return r == Kind.LBRACKET || r == Kind.RBRACKET || l == Kind.RBRACKET ? free(s) : flow(s); }
      case INITIALIZER -> { return brace(parent, right, style.BRACE_STYLE, s); }
      case FIELD, LOCAL_VARIABLE, RESOURCE_VARIABLE -> { if (in == Kind.LOCAL_VARIABLE && l == Kind.TYPE && text.startsWith("...", left.end - 3)) return flow(0); if (l == Kind.TYPE_PARAMETER_LIST && right.next() == null) return flow(0); if (l == Kind.EQ && parent.child(Kind.IDENTIFIER) == null) return flow(0); if (in == Kind.LOCAL_VARIABLE && (l == Kind.TYPE || l == Kind.MODIFIER_LIST) && r == Kind.SEMICOLON) return flow(1); if (in == Kind.LOCAL_VARIABLE && l == Kind.TYPE && r == Kind.EQ) return Gap.AS_IS; if (in != Kind.FIELD && l == Kind.MODIFIER_LIST && left.children.getLast().kind != Kind.ANNOTATION && parent.child(Kind.IDENTIFIER) != null && !isAstray(parent, left.children.getLast().kind)) return close(s); return Spaces.is(r, Kind.LBRACKET, Kind.RBRACKET) ? free(s) : r == Kind.SEMICOLON && !(parent.node.isIn(Kind.DECLARATION_STATEMENT) && parent.node.parent.isIn(Kind.FOR_STATEMENT)) ? behindChain(left, joined(s), s) : flow(s); }
      case EXPRESSION_STATEMENT -> { return r == Kind.SEMICOLON ? behindChain(left, flow(s), s) : flow(s); }
      case DECLARATION_STATEMENT -> { return r == Kind.COMMA ? close(s) : flow(s); }
      case VARIABLES -> { return parent.parent.node.kind == Kind.ENUM_CONSTANT_BODY ? free(0) : r == Kind.COMMA ? joined(s) : flow(s); }
      case METHOD_BODY, CODE_BLOCK -> { return statements(parent, left, right, s); }
      case CASE_GROUP -> { if (l == Kind.SWITCH_LABEL) return r == Kind.BLOCK_STATEMENT ? brace(parent, right, style.BRACE_STYLE, s) : style.CASE_STATEMENT_ON_NEW_LINE ? lines(s, 1, style.KEEP_BLANK_LINES_IN_CODE) : free(s); return isBehindBroken(left) ? flow(1) : lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE); }
      case RECORD_HEADER -> { return l == Kind.COMMA ? lines(s, style.BLANK_LINES_BETWEEN_RECORD_COMPONENTS > 0 ? style.BLANK_LINES_BETWEEN_RECORD_COMPONENTS + 1 : 0, style.KEEP_BLANK_LINES_IN_DECLARATIONS) : edge(parent, l, r, s, style.NEW_LINE_AFTER_LPAREN_IN_RECORD_HEADER, style.RPAREN_ON_NEW_LINE_IN_RECORD_HEADER); }
      case RECORD_PATTERN_LIST -> { return edge(parent, l, r, s, style.NEW_LINE_AFTER_LPAREN_IN_DECONSTRUCTION_PATTERN, style.RPAREN_ON_NEW_LINE_IN_DECONSTRUCTION_PATTERN); }
      case PARAMETER, RECORD_COMPONENT -> { if (l == Kind.TYPE && isLoose(parent.node)) return flow(isOneWord(left.end, right.start) ? 1 : 0); return Spaces.is(r, Kind.LBRACKET, Kind.RBRACKET) ? free(s) : flow(s); }
      case PARAMETER_LIST -> { return parent.node.isIn(Kind.METHOD, Kind.LAMBDA) ? edge(parent, l, r, s, style.METHOD_PARAMETERS_LPAREN_ON_NEXT_LINE, style.METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE) : flow(s); }
      case ARGUMENT_LIST -> { if (isCommaLacking(left, right)) return flow(isOneWord(left.end, right.start) ? 1 : 0); return edge(parent, l, r, s, style.CALL_PARAMETERS_LPAREN_ON_NEXT_LINE, style.CALL_PARAMETERS_RPAREN_ON_NEXT_LINE); }
      case ANNOTATION_ARGUMENTS -> { return left.kind.isComment() ? flow(s) : edge(parent, l, r, s, style.NEW_LINE_AFTER_LPAREN_IN_ANNOTATION && !(style.SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE && Spaces.beginsArray(right)), style.RPAREN_ON_NEW_LINE_IN_ANNOTATION); }
      case RESOURCE_LIST -> { return edge(parent, l, r, s, style.RESOURCE_LIST_LPAREN_ON_NEXT_LINE, style.RESOURCE_LIST_RPAREN_ON_NEXT_LINE); }
      case PARENTHESES -> { return edge(parent, l, r, s, style.PARENTHESES_EXPRESSION_LPAREN_WRAP, style.PARENTHESES_EXPRESSION_RPAREN_WRAP); }
      case ARRAY_INITIALIZER, ANNOTATION_ARRAY -> {
        if (in == Kind.ARRAY_INITIALIZER && isCommaLacking(left, right)) return flow(r == Kind.PARENTHESES || isOneWord(left.end, right.start) ? 1 : 0); boolean isOpen = l == Kind.LBRACE, isEnd = r == Kind.RBRACE; if (isOpen && isEnd) return style.ARRAY_INITIALIZER_LBRACE_ON_NEXT_LINE ? flow(s).when(parent.start, parent.end) : flow(s); Gap gap = flow(s, isEnd ? style.KEEP_BLANK_LINES_BEFORE_RBRACE : style.KEEP_BLANK_LINES_IN_CODE);
        return isOpen && style.ARRAY_INITIALIZER_LBRACE_ON_NEXT_LINE || isEnd && style.ARRAY_INITIALIZER_RBRACE_ON_NEXT_LINE ? gap.when(parent.start, parent.end) : gap;
      }
      case SWITCH_LABEL -> { return l == Kind.WHEN || r == Kind.WHEN ? flow(s) : joined(s); }
      case SWITCH_RULE -> { if (l == Kind.WHEN || r == Kind.WHEN) return flow(s); return r == Kind.BLOCK_STATEMENT ? brace(parent, right, style.BRACE_STYLE, s) : joined(s); }
      case LAMBDA -> { return r == Kind.CODE_BLOCK && !l.isComment() && style.LAMBDA_BRACE_STYLE != 1 && style.LAMBDA_BRACE_STYLE != 5 ? lines(s, 1, 0) : flow(s); }
      case BREAK_STATEMENT, CONTINUE_STATEMENT -> { return r == Kind.IDENTIFIER ? joined(s) : free(s); }
      case YIELD_STATEMENT -> { return l == Kind.YIELD ? joined(s) : free(s); }
      case THROW_STATEMENT, ASSERT_STATEMENT -> { return r == Kind.SEMICOLON ? free(s) : flow(s); }
      case LABELED_STATEMENT, THIS_EXPRESSION, SUPER_EXPRESSION, MODULE_REFERENCE, POSTFIX -> { return free(s); }
      case METHOD_REFERENCE -> { return l == Kind.TYPE_ARGUMENTS ? free(s) : flow(s); }
      case NEW_EXPRESSION -> { return l == Kind.DOT || r == Kind.DOT || r == Kind.LBRACKET || l == Kind.LBRACKET && r == Kind.RBRACKET ? free(s) : flow(s); }
      case IF_STATEMENT, WHILE_STATEMENT, FOR_STATEMENT, FOREACH_STATEMENT, FOREACH_PATTERN_STATEMENT, SWITCH_STATEMENT, SWITCH_EXPRESSION, TRY_STATEMENT, CATCH_SECTION, SYNCHRONIZED_STATEMENT -> { return control(parent, left, right, s); }
      default -> { return flow(s); }
    }
  }
  private static final Gap LIKE_CODE = new Gap(0, 0, 0, false, 0);
  private static boolean endsWithComment(Block b) { return b.kind.isComment() || b.kind == Kind.CASE_GROUP && b.children.getLast().kind.isComment(); }
  /** Behind a comment. null: as it stands. */
  private Gap behindComment(Block parent, Block left, Block right, int s) {
    Kind l = left.kind == Kind.CASE_GROUP ? left.children.getLast().kind : left.kind, r = right.kind, in = parent.kind;
    if (parent.is(Kind.METHOD_BODY, Kind.CODE_BLOCK, Kind.CASE_GROUP)) {

      Block whole = in == Kind.CASE_GROUP ? parent.parent : parent; int blank = style.KEEP_BLANK_LINES_IN_CODE; return l == Kind.DOC_COMMENT ? kept(0, blank) : new Gap(0, 1, 0, style.KEEP_LINE_BREAKS, blank).when(whole.start, whole.end);
    }
    if (parent.is(Kind.FILE, Kind.IMPLICIT_CLASS, Kind.CLASS_BODY)) {
      Node owner = parent.node; int keep = style.KEEP_BLANK_LINES_IN_DECLARATIONS; boolean isEnum = in == Kind.CLASS_BODY && owner.kind == Kind.CLASS_DECLARATION && owner.says(Kind.ENUM);
      if (owner.kind == Kind.MODULE_DECLARATION && in == Kind.CLASS_BODY) return lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE); if (l == Kind.DOC_COMMENT && in == Kind.FILE && (r == Kind.SEMICOLON || Spaces.is(r, Kind.IMPLICIT_CLASS, Kind.MODULE_DECLARATION) && right.first().kind == Kind.DOC_COMMENT)) return free(0);
      if (r == Kind.MODULE_DECLARATION && l.isLineComment()) return lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE);
      // A comment at the top of a file without a class isn't in the class that Java makes of it.
      if (r == Kind.IMPLICIT_CLASS && l != Kind.DOC_COMMENT) { Kind begin = right.first().kind; if (begin == Kind.BLOCK_COMMENT) return Gap.AS_IS; if (begin.isLineComment()) return new Gap(0, Gap.ANY, 0, true, style.KEEP_BLANK_LINES_IN_CODE).column(); if (l.isLineComment()) return lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE); } if (l == Kind.DOC_COMMENT && r == Kind.RBRACE && isEnum) return lines(0, 1, keep);
      // Behind the opening brace a comment takes the place of the first member.
      boolean isNameless = owner.kind == Kind.ANONYMOUS_CLASS, isFirst = in == Kind.CLASS_BODY && owner.kind != Kind.ENUM_CONSTANT_BODY && left.index == 1 && !isBroken(left.previous().end, left.start), isApart = isFirst && left.start > left.previous().end;
      if (isEnum && isApart && l == Kind.BLOCK_COMMENT && r == Kind.RBRACE && !isBroken(left.start, right.start)) return joined(style.SPACE_INSIDE_ONE_LINE_ENUM_BRACES ? 1 : 0);
      if (isFirst && (isApart || isNameless || l != Kind.BLOCK_COMMENT) && l != Kind.DOC_COMMENT && (r == Kind.RBRACE && (isEnum || isNameless && !isApart && l.isLineComment() || !style.KEEP_SIMPLE_CLASSES_IN_ONE_LINE) || l.isLineComment() && (r == Kind.SEMICOLON || isEnum && r == Kind.ENUM_CONSTANT)))
        return lines(0, 1 + (isEnum ? 0 : isNameless ? style.BLANK_LINES_AFTER_ANONYMOUS_CLASS_HEADER : isApart ? style.BLANK_LINES_AFTER_CLASS_HEADER : 0), isApart || isNameless || r != Kind.RBRACE ? keep : style.KEEP_BLANK_LINES_BEFORE_RBRACE);
      if (l == Kind.BLOCK_COMMENT && Spaces.is(r, Kind.SEMICOLON, Kind.ENUM_CONSTANT, Kind.COMMA) && isApart) { if (isNameless) return lines(0, 1 + style.BLANK_LINES_AFTER_ANONYMOUS_CLASS_HEADER, keep); if (isEnum) return kept(style.SPACE_INSIDE_ONE_LINE_ENUM_BRACES ? 1 : 0, keep).when(parent.start, owner.end); if (owner.kind == Kind.CLASS_DECLARATION) return lines(1, 1 + style.BLANK_LINES_AFTER_CLASS_HEADER, keep); }
    }
    if (parent.is(Kind.FILE, Kind.IMPLICIT_CLASS, Kind.CLASS_BODY)) return r.isMember() && !(r == Kind.ENUM_CONSTANT && l == Kind.BLOCK_COMMENT) || r == Kind.RBRACE && !(l == Kind.BLOCK_COMMENT && !parent.node.is(Kind.CLASS_DECLARATION, Kind.ANONYMOUS_CLASS, Kind.MODULE_DECLARATION)) || r == Kind.PACKAGE_STATEMENT && l == Kind.BLOCK_COMMENT ? LIKE_CODE : r == Kind.PACKAGE_STATEMENT ? lines(0, style.BLANK_LINES_BEFORE_PACKAGE + 1, comment(parent)) : r == Kind.IMPORT_LIST ? lines(0, style.BLANK_LINES_BEFORE_IMPORTS + 1, comment(parent)) : l == Kind.BLOCK_COMMENT ? r == Kind.COMMA || r == Kind.SEMICOLON ? LIKE_CODE : null : l == Kind.DOC_COMMENT && r == Kind.SEMICOLON && parent.node.kind == Kind.ENUM_CONSTANT_BODY ? flow(0) : lines(0, 1, l == Kind.LINE_COMMENT && Spaces.is(r, Kind.SEMICOLON, Kind.COMMA) ? style.KEEP_BLANK_LINES_IN_CODE : comment(parent));
    if (in == Kind.ENUM_CONSTANT && l == Kind.DOC_COMMENT && (r == Kind.MODIFIER_LIST || r == Kind.ARGUMENT_LIST)) return r == Kind.ARGUMENT_LIST ? flow(0) : free(0); if (in == Kind.ENUM_CONSTANT && l == Kind.DOC_COMMENT && r == Kind.ENUM_CONSTANT_BODY) return LIKE_CODE; if (in == Kind.ENUM_CONSTANT && l == Kind.DOC_COMMENT && r == Kind.IDENTIFIER) return left.index > 0 ? free(0) : free(1).when(parent.start, parent.end);
    if (in == Kind.MODULE_DECLARATION && l == Kind.DOC_COMMENT && (r != Kind.MODIFIER_LIST || right.child(Kind.ANNOTATION) == null)) return free(0);
    if (in == Kind.SWITCH_RULE && r == Kind.BLOCK_STATEMENT) return l == Kind.BLOCK_COMMENT ? null : kept(l == Kind.DOC_COMMENT ? 0 : 1, style.KEEP_BLANK_LINES_IN_CODE); if (parent.is(Kind.METHOD, Kind.ANNOTATION_METHOD, Kind.SIGNATURE) && l == Kind.BLOCK_COMMENT && (r == Kind.PARAMETER_LIST || r == Kind.SIGNATURE && right.children.getFirst().kind == Kind.PARAMETER_LIST)) return flow(style.SPACE_BEFORE_METHOD_PARENTHESES ? 1 : 0);
    if (in == Kind.ANNOTATION_METHOD && r == Kind.TYPE && l == Kind.BLOCK_COMMENT) return null;
    if (in == Kind.ANNOTATION_METHOD && r == Kind.MODIFIER_LIST && Spaces.is(l, Kind.LINE_COMMENT, Kind.BLOCK_COMMENT)) return lines(0, 1, 0);
    if (in == Kind.VARIABLES) return l == Kind.BLOCK_COMMENT && r == Kind.COMMA ? LIKE_CODE : new Gap(0, Gap.ANY, 1 + (r == Kind.COMMA || parent.parent.node.kind == Kind.ENUM_CONSTANT_BODY ? 0 : style.BLANK_LINES_AROUND_FIELD), true, style.KEEP_BLANK_LINES_IN_CODE);
    if (in == Kind.MODIFIER_LIST && l == Kind.BLOCK_COMMENT) return LIKE_CODE;
    if (r == Kind.SIGNATURE && right.children.getFirst().kind == Kind.MODIFIER_LIST) return lines(0, 1, l == Kind.BLOCK_COMMENT || l == Kind.LINE_COMMENT ? 0 : style.KEEP_BLANK_LINES_IN_DECLARATIONS); if (in == Kind.INITIALIZER && l == Kind.LINE_COMMENT && r == Kind.CODE_BLOCK) return lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE);
    if (Spaces.is(l, Kind.BLOCK_COMMENT, Kind.DOC_COMMENT) && r == Kind.RPAREN && in == Kind.FOR_STATEMENT) { Gap gap = flow(style.SPACE_WITHIN_FOR_PARENTHESES ? 1 : 0); return style.FOR_STATEMENT_RPAREN_ON_NEXT_LINE ? gap.when(parent.child(Kind.LPAREN).start, right.end) : gap; }
    if (l == Kind.BLOCK_COMMENT) return isRuled(parent, left, right) ? LIKE_CODE : null;
    if (l == Kind.DOC_COMMENT && r != Kind.ELSE && !parent.is(Kind.METHOD, Kind.SIGNATURE, Kind.ANNOTATION_METHOD, Kind.CLASS_DECLARATION, Kind.FIELD, Kind.ENUM_CONSTANT, Kind.INITIALIZER, Kind.LABELED_STATEMENT, Kind.ANONYMOUS_CLASS)) {
      if (in == Kind.SWITCH_LABEL && r == Kind.COLON || in == Kind.SWITCH_RULE && r == Kind.ARROW || in == Kind.DECLARATION_STATEMENT && r == Kind.COMMA || in == Kind.LOCAL_VARIABLE && r == Kind.SEMICOLON || in == Kind.RECORD_PATTERN_LIST && r == Kind.RPAREN) return LIKE_CODE;
      boolean isApart = isApart(parent, left, right); if (isApart && (Spaces.is(r, Kind.CATCH_SECTION, Kind.FINALLY, Kind.CODE_BLOCK, Kind.BLOCK_STATEMENT) || r.isStatement() || r == Kind.RPAREN && parent.is(Kind.ARGUMENT_LIST, Kind.PARAMETER_LIST, Kind.RESOURCE_LIST, Kind.RECORD_HEADER, Kind.ANNOTATION_ARGUMENTS) || r == Kind.RBRACE)) return LIKE_CODE; int blanks = isApart ? s : 0; return in == Kind.MODIFIER_LIST || isRuled(parent, left, right) ? flow(blanks) : free(blanks);
    }
    if (l == Kind.DOC_COMMENT && (in == Kind.RECORD_HEADER || in == Kind.LABELED_STATEMENT && r == Kind.COLON)) return free(0); if (in == Kind.INITIALIZER && l == Kind.DOC_COMMENT && r != Kind.CODE_BLOCK && !r.isComment()) return free(0); return in == Kind.INITIALIZER && r == Kind.CODE_BLOCK ? LIKE_CODE : lines(0, 1, Spaces.is(l, Kind.DOC_COMMENT, in == Kind.INITIALIZER ? null : Kind.MARKDOWN_COMMENT) && parent.is(Kind.CLASS_DECLARATION, Kind.METHOD, Kind.ANNOTATION_METHOD, Kind.FIELD, Kind.PACKAGE_STATEMENT, Kind.INITIALIZER) ? style.KEEP_BLANK_LINES_IN_DECLARATIONS : comment(parent));
  }
  /** Does a rule say what stands before this, whatever is in front of it? Else the white space behind a comment stays as it is. */
  private static boolean isRuled(Block parent, Block comment, Block right) {
    Kind in = parent.kind, r = right.kind; if (in == Kind.ANNOTATION_METHOD && comment.previousCode() != null && comment.previousCode().kind == Kind.DEFAULT) return true;
    return switch (r) {
      case CATCH_SECTION, FINALLY, RPAREN, BLOCK_STATEMENT, RESOURCE_LIST, EQ, ENUM_CONSTANT_BODY, ELSE, EXTENDS_LIST, IMPLEMENTS_LIST, PERMITS_LIST, EXTENDS_BOUND_LIST, ANNOTATION_ARGUMENTS, QUEST, ELSE_PART, COLONS, ELLIPSIS, WHEN, MODULE_REFERENCE -> true; case DOT -> !parent.is(Kind.CLASS_OBJECT, Kind.THIS_EXPRESSION, Kind.SUPER_EXPRESSION) && (right.next() == null || right.next().kind != Kind.STAR); case RBRACKET -> parent.is(Kind.NEW_EXPRESSION, Kind.ARRAY_ACCESS, Kind.TYPE); case LBRACKET, EXTENDS, SUPER -> in == Kind.TYPE; case DEFAULT -> in == Kind.ANNOTATION_METHOD; case TYPE_ARGUMENTS -> in != Kind.NEW_EXPRESSION; case ARRAY_INITIALIZER -> in == Kind.NEW_EXPRESSION;
      case COMMA -> !parent.is(Kind.TYPE_ARGUMENTS, Kind.TYPE_PARAMETER_LIST); case CLASS_BODY -> in != Kind.MODULE_DECLARATION; case TYPE_PATTERN, RECORD_PATTERN -> in == Kind.INSTANCE_OF;
      case SEMICOLON -> !parent.is(Kind.FOR_STATEMENT, Kind.DO_STATEMENT, Kind.THROW_STATEMENT, Kind.BREAK_STATEMENT, Kind.CONTINUE_STATEMENT, Kind.YIELD_STATEMENT, Kind.ASSERT_STATEMENT, Kind.PACKAGE_STATEMENT, Kind.IMPORT_STATEMENT, Kind.IMPORT_STATIC_STATEMENT, Kind.IMPORT_MODULE_STATEMENT,
        Kind.EXPORTS_STATEMENT, Kind.OPENS_STATEMENT, Kind.REQUIRES_STATEMENT, Kind.USES_STATEMENT, Kind.PROVIDES_STATEMENT);
      case LPAREN -> !parent.is(Kind.FOREACH_STATEMENT, Kind.DO_STATEMENT, Kind.SWITCH_STATEMENT, Kind.SWITCH_EXPRESSION);
      case CODE_BLOCK -> in != Kind.LAMBDA; case STAR -> !parent.is(Kind.IMPORT_STATEMENT, Kind.IMPORT_STATIC_STATEMENT); case TYPE -> !parent.is(Kind.TYPE_ARGUMENTS, Kind.PARAMETER, Kind.RECORD_COMPONENT, Kind.CAST, Kind.SIGNATURE) && (comment.previousCode() == null || comment.previousCode().kind != Kind.TYPE_PARAMETER_LIST); case TYPE_PARAMETER_LIST -> in == Kind.CLASS_DECLARATION; case ARGUMENT_LIST -> parent.is(Kind.ANONYMOUS_CLASS, Kind.NEW_EXPRESSION, Kind.ENUM_CONSTANT, Kind.LINK);
      case COLON -> parent.is(Kind.SWITCH_LABEL, Kind.ASSERT_STATEMENT, Kind.CONDITIONAL, Kind.ELSE_PART); case ARROW -> parent.is(Kind.SWITCH_RULE, Kind.LAMBDA); case RBRACE -> parent.is(Kind.ARRAY_INITIALIZER, Kind.ANNOTATION_ARRAY);
      default -> r.strength() > 0 || r.isAssignment() || r.isStatement() && comment.previousCode().kind != Kind.ELSE && parent.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_STATEMENT, Kind.DO_STATEMENT) && !(in == Kind.FOR_STATEMENT && right.next() != null);
    };
  }
  /** Behind a documentation comment only those keep their blank that have it whatever stands before them. */
  private static boolean isApart(Block parent, Block comment, Block right) {
    if (right.kind == Kind.STAR && parent.is(Kind.IMPORT_STATEMENT, Kind.IMPORT_STATIC_STATEMENT)) return false;
    Kind in = parent.kind, r = right.kind, before = comment.previousCode() == null ? null : comment.previousCode().kind;
    if (r == Kind.LPAREN) return parent.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_PATTERN_STATEMENT, Kind.CATCH_SECTION, Kind.SYNCHRONIZED_STATEMENT); if (r == Kind.COLON) return parent.is(Kind.CONDITIONAL, Kind.ELSE_PART, Kind.ASSERT_STATEMENT);
    if (Spaces.is(r, Kind.COMMA, Kind.RPAREN, Kind.ARGUMENT_LIST, Kind.ANNOTATION_ARGUMENTS, Kind.COLONS, Kind.TYPE_ARGUMENTS, Kind.ELSE_PART) || r == Kind.RBRACKET && parent.is(Kind.NEW_EXPRESSION, Kind.ARRAY_ACCESS) || r == Kind.RBRACE && in == Kind.ARRAY_INITIALIZER || r == Kind.ARRAY_INITIALIZER && in == Kind.NEW_EXPRESSION || parent.is(Kind.LOCAL_VARIABLE, Kind.RESOURCE_VARIABLE) && before == Kind.MODIFIER_LIST || in == Kind.TYPE && (Spaces.is(r, Kind.EXTENDS, Kind.SUPER) || Spaces.is(before, Kind.EXTENDS, Kind.SUPER, Kind.OR))) return true;
    if (Spaces.is(r, Kind.WHEN, Kind.MODULE_REFERENCE) || in == Kind.INSTANCE_OF && Spaces.is(r, Kind.TYPE_PATTERN, Kind.RECORD_PATTERN, Kind.TYPE)) return true; if (in == Kind.FOR_STATEMENT && right.next() != null && r.isStatement()) return false;
    return Spaces.operator(r) || r.isAssignment() || Spaces.is(r, Kind.CATCH_SECTION, Kind.FINALLY, Kind.CODE_BLOCK, Kind.BLOCK_STATEMENT, Kind.RESOURCE_LIST, Kind.ARROW, Kind.QUEST) && in != Kind.LAMBDA || in == Kind.LAMBDA && r == Kind.ARROW || in == Kind.MODIFIER_LIST || r == Kind.EXTENDS_BOUND_LIST || r.isStatement() && before != Kind.ELSE && parent.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT, Kind.FOR_STATEMENT, Kind.FOREACH_STATEMENT, Kind.DO_STATEMENT);
  }
  private int comment(Block parent) { return parent.node.kind != Kind.MODULE_DECLARATION && parent.is(Kind.FILE, Kind.IMPLICIT_CLASS, Kind.CLASS_BODY) ? style.KEEP_BLANK_LINES_IN_DECLARATIONS : style.KEEP_BLANK_LINES_IN_CODE; }

  /** Before a brace that opens a body. 1 end of line, 5 next line if wrapped, others next line. */
  private Gap brace(Block parent, Block brace, int kind, int s) {
    if (kind == 1) return joined(s);
    if (brace.kind == Kind.CLASS_BODY && style.KEEP_SIMPLE_CLASSES_IN_ONE_LINE && brace.children.size() == 2 && !isBroken(brace.start, brace.end)) { if (kind != 5) return kept(s, style.KEEP_BLANK_LINES_IN_CODE); if (!isBroken(brace.previous().end, brace.start)) return joined(s); }
    boolean isMethod = parent.is(Kind.METHOD, Kind.SIGNATURE);
    if (kind != 5) return brace.is(Kind.CODE_BLOCK, Kind.BLOCK_STATEMENT) && (isMethod ? style.KEEP_SIMPLE_METHODS_IN_ONE_LINE : style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE) ? (parent.kind == Kind.INITIALIZER && brace.node.previousCode() == null ? close(s) : free(s)).when(isMethod && name(parent) != null ? name(parent).start : brace.start, isMethod ? (parent.kind == Kind.METHOD ? parent : parent.parent).end : brace.end) : lines(s, 1, style.KEEP_BLANK_LINES_IN_CODE);
    return switch (parent.kind) {
      case CLASS_DECLARATION, METHOD, SIGNATURE -> { Node name = name(parent); yield name == null ? joined(s) : close(s).when(name.start, parent.kind == Kind.CLASS_DECLARATION ? brace.start : brace.start + 1); }
      case ANONYMOUS_CLASS -> close(s).when(parent.start, brace.start);
      case IF_STATEMENT -> { Block condition = brace.previous(); while (condition != null && condition.kind != Kind.RPAREN) condition = condition.previous(); if (condition != null) condition = condition.previousCode(); yield condition == null || brace.previousCode().kind == Kind.ELSE ? joined(s) : close(s).when(condition.start, condition.end); }
      case TRY_STATEMENT -> { Block list = parent.child(Kind.RESOURCE_LIST); yield list == null || brace.previousCode() != list ? joined(s) : close(s).when(list.start, list.end); }
      default -> joined(s);
    };
  }
  /** What the header of a class or method begins with when its brace is placed: the modifiers don't count. */
  private static Node name(Block b) {
    if (b.kind == Kind.CLASS_DECLARATION) return b.node.child(Kind.IDENTIFIER);
    Node type = b.node.child(Kind.TYPE, Kind.IDENTIFIER), name = type; while (name != null && name.previous() != null && name.previous().kind.isComment()) name = name.previous();
    return name == null || name.kind.isComment() && name.previous() == null ? type : name;
  }
  private Gap modifiers(int s, boolean keep) { return style.MODIFIER_LIST_WRAP ? new Gap(0, 0, 1, true, style.KEEP_BLANK_LINES_IN_CODE) : new Gap(s, s, 0, keep && style.KEEP_LINE_BREAKS, 0); }
  /** Behind the opening and before the closing parenthesis of a list. */
  private Gap edge(Block parent, Kind l, Kind r, int s, boolean opens, boolean closes) {
    boolean isOpen = l == Kind.LPAREN, isEnd = r == Kind.RPAREN; if (parent.kind == Kind.ARGUMENT_LIST && parent.child(Kind.COMMA) == null) return flow(s); 
    boolean isAsked = !isOpen ? isEnd && closes : !isEnd || parent.kind == Kind.PARAMETER_LIST ? opens : closes && parent.kind != Kind.ANNOTATION_ARGUMENTS; if (!isAsked) return flow(s);
    if (!parent.is(Kind.ARGUMENT_LIST, Kind.PARAMETER_LIST) || isOpen && isEnd) return flow(s).when(parent.start, parent.end); Block first = parent.children.get(1), last = parent.children.get(parent.children.size() - 2); while (first.next() != null && first.kind.isComment()) first = first.next(); while (last.index > 1 && last.kind.isComment()) last = last.previous();
    return first == last ? flow(s).when(parent.start, parent.end) : flow(s).when(first.start, last.end);
  }

  /** A semicolon behind three or more calls that take several lines gets a line of its own, if that is wanted. */
  private Gap behindChain(Block left, Gap gap, int s) { while (left.is(Kind.VARIABLES, Kind.LOCAL_VARIABLE, Kind.FIELD)) left = left.children.getLast(); return style.WRAP_SEMICOLON_AFTER_CALL_CHAIN && left.kind == Kind.CHAIN && calls(left.node) > 2 ? flow(s).when(left.start, left.end) : gap; }
  /** So many calls stand behind each other, up to one with a comment before its arguments, without those of a builder; the last one doesn't count when it names its types. */
  private int calls(Node n) { int count = 0; while (n != null && !n.isToken() && !n.children.isEmpty()) { if (n.kind == Kind.CALL) { if (n.children.getLast().previous().kind.isComment()) break; Node name = n.children.getFirst(); while (!name.isToken() && !name.children.isEmpty()) name = name.children.getLast(); if (!Wraps.isBuilder(style, text.substring(name.start, name.end))) count++; } else if (n.kind != Kind.NAME) break; n = n.children.getFirst(); } return count; }

  /** Would the two become one word without a blank? */
  private static boolean isCommaLacking(Block left, Block right) { return !left.is(Kind.LPAREN, Kind.LBRACE, Kind.COMMA) && !left.kind.isComment() && !right.is(Kind.RPAREN, Kind.RBRACE, Kind.COMMA); }
  private boolean isOneWord(int end, int start) { return Character.isJavaIdentifierPart(text.charAt(end - 1)) && Character.isJavaIdentifierPart(text.charAt(start)); }
  private boolean isBroken(int from, int to) { return text.substring(from, to).indexOf('\n') >= 0; }

  // Files, classes and their members.
  /** A comma between the constants of an enum, or the semicolon that ends them. */
  static boolean isBehindConstants(Node n) {
    if (n.kind == Kind.COMMA ? !n.isIn(Kind.CLASS_DECLARATION) : n.kind != Kind.SEMICOLON) return false; Node before = n.previousCode(); while (before != null && before.kind == Kind.COMMA) before = before.previousCode(); return before != null && before.kind == Kind.ENUM_CONSTANT;
  }
  /** One semicolon ends the constants of an enum, others may follow. */
  private static boolean isBehindConstants(Block b) { while (b.kind == Kind.SEMICOLON) b = b.previous(); return b.kind == Kind.ENUM_CONSTANT || b.kind == Kind.LBRACE && b.next().kind == Kind.SEMICOLON; }
  private Gap member(Block parent, Block left, Block right, int s) {
    Kind l = left.kind, r = right.kind; int keep = style.KEEP_BLANK_LINES_IN_DECLARATIONS; Node owner = parent.node;
    if (parent.kind == Kind.CLASS_BODY) {
      boolean isEnum = owner.kind == Kind.CLASS_DECLARATION && owner.says(Kind.ENUM), isConstant = owner.kind == Kind.ENUM_CONSTANT_BODY, isNameless = owner.kind == Kind.ANONYMOUS_CLASS, isModule = owner.kind == Kind.MODULE_DECLARATION;
      if (isModule) return lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE);
      if (l == Kind.LBRACE) {
        if (isConstant) return r == Kind.METHOD ? lines(0, 1, 0) : free(0); if (isNameless && isDouble(right.node)) return free(0); if (isEnum) return kept(s, keep).when(parent.start, owner.end);
        if (style.KEEP_SIMPLE_CLASSES_IN_ONE_LINE && r == Kind.RBRACE) return flow(s, keep); int before = isNameless ? style.BLANK_LINES_AFTER_ANONYMOUS_CLASS_HEADER : style.BLANK_LINES_AFTER_CLASS_HEADER; return lines(isNameless ? 0 : 1, before + 1, keep);
      }
      if (isConstant && !l.isMethod() && !r.isMethod() && r != Kind.RBRACE && r != Kind.COMMA) return l == Kind.BLOCK_COMMENT ? null : free(0);
      if (r == Kind.RBRACE && !isEnum && !isConstant && (l == Kind.INITIALIZER || l == Kind.BLOCK_COMMENT) && !isBroken(left.end, right.start)) { Node last = l == Kind.INITIALIZER ? left.node : left.node.previousCode(); if (last != null && last.kind == Kind.INITIALIZER && last.previous() != null && last.previous().kind == Kind.LBRACE && last.previous().end == last.start) return null; }
      if (r == Kind.RBRACE && left.index == 1 && (l == Kind.BLOCK_COMMENT || l == Kind.LINE_COMMENT) && left.start > left.previous().end && !isBroken(left.previous().end, left.start) && style.KEEP_SIMPLE_CLASSES_IN_ONE_LINE) return flow(style.SPACE_WITHIN_BRACES ? 1 : 0, keep);
      if (r == Kind.RBRACE) return isConstant && l != Kind.METHOD ? free(s) : isEnum ? kept(s, Spaces.is(l, Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT) ? keep : style.KEEP_BLANK_LINES_BEFORE_RBRACE).when(parent.start, owner.end) : apart((owner.kind == Kind.CLASS_DECLARATION && !l.isComment() && l != Kind.INITIALIZER && l != Kind.SEMICOLON ? style.BLANK_LINES_BEFORE_CLASS_END : 0) + 1, Spaces.is(l, Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT) ? keep : style.KEEP_BLANK_LINES_BEFORE_RBRACE);
      if (r == Kind.COMMA || r == Kind.SEMICOLON && isEnum && isBehindConstants(left)) return joined(s); if (l == Kind.COMMA && (r == Kind.FIELD || r == Kind.VARIABLES)) return flow(1); if (l == Kind.COMMA && r.isMethod()) return lines(0, style.BLANK_LINES_AROUND_METHOD + 1, keep); if (l == Kind.COMMA && r == Kind.SEMICOLON) return flow(0, style.KEEP_BLANK_LINES_IN_CODE).when(owner.start, owner.end); if (l == Kind.COMMA) return right.isLeaf() || !right.children.getFirst().is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT) ? flow(s, keep) : right.children.getFirst().kind == Kind.MARKDOWN_COMMENT ? flow(s, style.KEEP_BLANK_LINES_IN_CODE) : flow(s, style.KEEP_BLANK_LINES_IN_CODE).when(owner.start, owner.end);
    }
    if (Imports.isEnd(left, right)) return lines(0, style.BLANK_LINES_AFTER_IMPORTS + 1, keep);
    if (r == Kind.COMMA) return joined(s); if (l == Kind.COMMA) return flow(s); if (r == Kind.SEMICOLON && (l == Kind.SEMICOLON && parent.kind != Kind.FILE || l == Kind.BLOCK_COMMENT)) return parent.kind == Kind.FILE ? null : joined(0); if (parent.kind == Kind.FILE && l != Kind.PACKAGE_STATEMENT && (r == Kind.SEMICOLON || l == Kind.SEMICOLON && right.is(Kind.IMPLICIT_CLASS, Kind.IMPORT_LIST))) return free(0);
    if (r == Kind.PACKAGE_STATEMENT) return lines(0, style.BLANK_LINES_BEFORE_PACKAGE + 1, style.KEEP_BLANK_LINES_BETWEEN_PACKAGE_DECLARATION_AND_HEADER);
    if (l == Kind.PACKAGE_STATEMENT) return lines(0, style.BLANK_LINES_AFTER_PACKAGE + 1, keep);
    if (l == Kind.IMPORT_LIST) return lines(0, style.BLANK_LINES_AFTER_IMPORTS + 1, keep);
    boolean isDocument = left.is(Kind.DOC_COMMENT, Kind.MARKDOWN_COMMENT);
    if (l.isComment() && isBehindBrace(left) && owner.kind != Kind.ENUM_CONSTANT_BODY) {
      boolean isNameless = owner.kind == Kind.ANONYMOUS_CLASS; Block first = left; while (first.previous().kind != Kind.LBRACE) first = first.previous();
      if (first == left && (isNameless || first.start > first.previous().end) && !isBroken(first.previous().end, first.start)) return lines(0, 1 + (isNameless ? style.BLANK_LINES_AFTER_ANONYMOUS_CLASS_HEADER : style.BLANK_LINES_AFTER_CLASS_HEADER), keep);
    }
    if (l == Kind.INITIALIZER && r.isMethod() || Spaces.is(l, Kind.FIELD, Kind.VARIABLES) && r == Kind.INITIALIZER) keep = style.KEEP_BLANK_LINES_BEFORE_RBRACE;
    if (l == Kind.LINE_COMMENT && r == Kind.ENUM_CONSTANT) keep = style.KEEP_BLANK_LINES_IN_CODE;
    boolean inFile = parent.kind == Kind.FILE; int around = isDocument && !inFile ? 0 : around(parent, left, right);
    if (l != Kind.INITIALIZER && r.isMethod() || inFile) return lines(0, around + 1, keep); return apart(around + 1, keep);
  }
  /** new A() {{ … }}: a block that stands alone between the braces of the class, without a blank. */
  static boolean isDouble(Node n) { Node before = n.previous(), behind = n.next(); return n.kind == Kind.INITIALIZER && before != null && before.kind == Kind.LBRACE && before.end == n.start && behind != null && behind.start == n.end && (behind.kind == Kind.RBRACE || behind.kind == Kind.BLOCK_COMMENT && behind.next() != null && behind.next().kind == Kind.RBRACE); }
  /** Only comments stand between the opening brace and this. */
  private static boolean isBehindBrace(Block b) { while (b != null && b.kind.isComment()) b = b.previous(); return b != null && b.kind == Kind.LBRACE; }
  /** The blank lines between two members: those of a method count before those of a class, an initializer and a field. */
  private int around(Block parent, Block left, Block right) {
    Kind l = left.kind, r = right.kind; boolean isInterface = parent.node.kind == Kind.CLASS_DECLARATION && parent.node.says(Kind.INTERFACE); int method = isInterface || isAbstract(left) && isAbstract(right) ? style.BLANK_LINES_AROUND_METHOD_IN_INTERFACE : style.BLANK_LINES_AROUND_METHOD;
    if (l.isMethod() || r.isMethod() && l != Kind.INITIALIZER || l == Kind.FIELD && isBehindOpenList(left.node)) return method; if (l == Kind.CLASS_DECLARATION || r == Kind.CLASS_DECLARATION) return style.BLANK_LINES_AROUND_CLASS;
    if (l == Kind.INITIALIZER || r == Kind.INITIALIZER) return r == Kind.INITIALIZER && (l == Kind.INITIALIZER || l == Kind.SEMICOLON || l.isComment()) ? method : style.BLANK_LINES_AROUND_INITIALIZER;
    if (!left.is(Kind.FIELD, Kind.VARIABLES) && !right.is(Kind.FIELD, Kind.VARIABLES)) return 0; if (isInterface) return style.BLANK_LINES_AROUND_FIELD_IN_INTERFACE;
    Block field = r == Kind.VARIABLES ? right.children.getFirst() : right, modifiers = field.kind == Kind.FIELD ? field.children.getFirst() : null; return modifiers != null && modifiers.kind == Kind.MODIFIER_LIST && modifiers.first().parent.kind == Kind.ANNOTATION && !marks.isAtType(modifiers.children.getFirst()) ? style.BLANK_LINES_AROUND_FIELD_WITH_ANNOTATIONS : style.BLANK_LINES_AROUND_FIELD;
  }
  private static boolean isAbstract(Block method) { Node modifiers = method.kind == Kind.METHOD ? method.node.child(Kind.MODIFIER_LIST) : null; return modifiers != null && modifiers.child(Kind.ABSTRACT) != null; }

  // Statements.
  /** May this body stay on one line? */
  private boolean isKept(Block body) { return body.kind == Kind.METHOD_BODY ? style.KEEP_SIMPLE_METHODS_IN_ONE_LINE : body.node.isIn(Kind.LAMBDA) ? style.KEEP_SIMPLE_LAMBDAS_IN_ONE_LINE : style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE; }
  /** From here to its end a body has to stand on one line to stay there. Most look behind their brace only, some already in front of it. */
  private static int simple(Block body) {
    Block around = body.parent; if (around.kind == Kind.LAMBDA) return around.start; if (!around.is(Kind.TRY_STATEMENT, Kind.CATCH_SECTION, Kind.SYNCHRONIZED_STATEMENT, Kind.SWITCH_STATEMENT, Kind.SWITCH_EXPRESSION, Kind.INITIALIZER)) return body.start; Block before = body.previous(); return before == null || around.kind == Kind.INITIALIZER && body.node.previousCode() == null ? body.start : before.end;
  }
  /** A name that begins no member, right behind the constants of an enum: the text between it and "=" stays. */
  private static boolean isNameBehindConstant(Node name) { Node before = name.first().kind == Kind.IDENTIFIER ? name.previousCode() : null; if (before != null && before.kind == Kind.ERROR && before.first().kind == Kind.LT) before = before.previousCode(); return before != null && before.kind == Kind.ENUM_CONSTANT; }
  /** Is it the member below a method or record whose list has no end? The original takes the words before its name one by one. */
  static boolean isBehindOpenList(Node member) {
    if (member == null || !member.is(Kind.METHOD, Kind.FIELD, Kind.CLASS_DECLARATION) || !isListOpen(member.previousCode())) return false;
    Node list = member.child(Kind.MODIFIER_LIST); return list == null || list.children.stream().allMatch(c -> c.child(Kind.ANNOTATION_ARGUMENTS) == null);
  }
  /** Is it the first parameter behind a parenthesis that belongs to no list, or to a method below a list without its end? The original knows its type and its name, but not that they are a parameter. */
  private static boolean isLoose(Node parameter) { Node before = parameter.previousCode(); return before != null && (before.kind == Kind.ERROR || before.kind == Kind.LPAREN && isBehindOpenList(parameter.parent.parent)); }
  /** Does the parenthesis behind the last parameter or resource lack? */
  private static boolean isListOpen(Node n) {
    Node list = n == null ? null : n.is(Kind.METHOD) ? n.child(Kind.PARAMETER_LIST) : n.is(Kind.TRY_STATEMENT) ? n.child(Kind.RESOURCE_LIST) : n.is(Kind.CLASS_DECLARATION) ? n.child(Kind.RECORD_HEADER) : null; Node last = list == null ? null : end(list); return last != null && last.is(Kind.PARAMETER, Kind.ANNOTATION, Kind.RECORD_COMPONENT, Kind.RECEIVER, Kind.RESOURCE_VARIABLE, Kind.RESOURCE_EXPRESSION) && n.nextCode() != null && end(n) == list;
  }
  /** "&lt;T>", "&lt;T> void" or "@" without the member that it begins. */
  private static boolean isHead(Node n) {
    if (n == null || n.isToken()) return false; Node first = n.code(); if (first != null && first.kind == Kind.TYPE_PARAMETER_LIST) return n.kind == Kind.ERROR || first.nextCode() == null || first.nextCode().nextCode() == null;
    return n.first().kind == Kind.AT && n.first().parent.kind == Kind.ANNOTATION && n.first().parent.children.size() == 1;
  }
  /** Behind a statement in which something lacks the next one stays on its line. */
  private static boolean isBehindBroken(Block left) { return (left.kind.isStatement() || left.kind == Kind.SWITCH_RULE) && left.node.isBroken && !(left.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT) && left.node.children.getLast().kind == Kind.SEMICOLON); }
  /** Does the semicolon at the end of a statement lack? */
  private static boolean isOpen(Node statement) {
    Node n = statement, last = end(n); while (last != null && (n.is(Kind.CASE_GROUP, Kind.SWITCH_RULE) || last.kind.isStatement())) { n = last; last = end(n); }
    if (n.kind == Kind.DECLARATION_STATEMENT) { if (last == null || !last.is(Kind.LOCAL_VARIABLE, Kind.COMMA)) return false; if (last.kind != Kind.COMMA) last = end(last); }
    return last != null && last.kind != Kind.SEMICOLON && n.is(Kind.EXPRESSION_STATEMENT, Kind.EXPRESSION_LIST_STATEMENT, Kind.DECLARATION_STATEMENT, Kind.RETURN_STATEMENT, Kind.THROW_STATEMENT, Kind.YIELD_STATEMENT, Kind.BREAK_STATEMENT, Kind.CONTINUE_STATEMENT, Kind.ASSERT_STATEMENT, Kind.DO_STATEMENT);
  }
  /** Is this modifier of the head of a method or a field that stands in the body of a method or in a list, because a brace or parenthesis lacks above it? */
  private static boolean isAstray(Block variable, Kind modifier) { return modifier != Kind.FINAL && variable.is(Kind.PARAMETER, Kind.RESOURCE_VARIABLE) || variable.kind == Kind.LOCAL_VARIABLE && variable.node.isIn(Kind.DECLARATION_STATEMENT) && (modifier != Kind.FINAL || isOpen(variable.node.parent)); }
  /** Does the declaration end with its type? */
  private static boolean isBareType(Block variable) { return !variable.isLeaf() && variable.children.getLast().kind == Kind.TYPE; }
  /** The last child that is no comment. */
  private static Node end(Node n) { if (n.children == null || n.children.isEmpty()) return null; Node last = n.children.getLast(); return last.kind.isComment() ? last.previousCode() : last; }
  private Gap statements(Block parent, Block left, Block right, int s) {
    int code = style.KEEP_BLANK_LINES_IN_CODE; boolean isEmpty = left.kind == Kind.LBRACE && right.kind == Kind.RBRACE;
    if (left.kind == Kind.LBRACE || right.kind == Kind.RBRACE) {
      int least = 1 + (left.kind == Kind.LBRACE && parent.kind == Kind.METHOD_BODY ? style.BLANK_LINES_BEFORE_METHOD_BODY : 0), blank = left.kind == Kind.LBRACE ? code : style.KEEP_BLANK_LINES_BEFORE_RBRACE;
      if (!isKept(parent) || isBroken(simple(parent), parent.start) || style.NEW_LINE_WHEN_BODY_IS_PRESENTED && !isEmpty) return lines(0, least, blank); Gap gap = new Gap(s, s, 0, style.KEEP_LINE_BREAKS, blank).when(parent.start, parent.end); gap.wrapped = isBroken(parent.start, parent.end) ? least : 1; return gap;
    }
    if (isOpen(left.node)) return flow(left.kind == Kind.EXPRESSION_LIST_STATEMENT && text.charAt(left.end - 1) == ',' || (left.kind != Kind.DECLARATION_STATEMENT ? text.startsWith("[]", left.end - 2) : text.charAt(right.start) == '(' && isBareType(left.children.getLast())) ? 0 : 1);
    if (isBehindBroken(left)) return flow(left.node != null && left.node.last().parent.kind == Kind.ERROR && !isOneWord(left.end, right.start) ? 0 : 1);
    if (left.kind == Kind.SWITCH_LABEL && right.kind == Kind.BLOCK_STATEMENT) return brace(parent, right, style.BRACE_STYLE, style.SPACE_BEFORE_SWITCH_LBRACE ? 1 : 0);
    if (left.kind == Kind.CASE_GROUP && right.kind == Kind.CASE_GROUP && !style.CASE_STATEMENT_ON_NEW_LINE) { boolean isLabel = true; for (Block c : left.children) isLabel &= c.kind == Kind.SWITCH_LABEL || c.kind.isComment(); if (isLabel) return kept(1, code); }
    return lines(left.kind == Kind.CASE_GROUP || right.kind == Kind.CASE_GROUP ? 1 : 0, 1, code);
  }
  /** A keyword behind a block on a line of its own, unless simple blocks stay on one line and the whole statement does. */
  private Gap below(Block parent) { return style.KEEP_SIMPLE_BLOCKS_IN_ONE_LINE ? new Gap(0, 1, 0, style.KEEP_LINE_BREAKS, style.KEEP_BLANK_LINES_IN_CODE).when(parent.start, parent.end) : lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE); }
  private Gap control(Block parent, Block left, Block right, int s) {
    Kind in = parent.kind, r = right.kind, l = !r.isStatement() || !left.kind.isComment() || left.previousCode() == null || left.previousCode().kind == Kind.ELSE ? left.kind : left.previousCode().kind;
    if (l == Kind.LPAREN && !right.is(Kind.EMPTY_STATEMENT, Kind.SEMICOLON) && in == Kind.FOR_STATEMENT && style.FOR_STATEMENT_LPAREN_ON_NEXT_LINE || r == Kind.RPAREN && l != Kind.SEMICOLON && in == Kind.FOR_STATEMENT && style.FOR_STATEMENT_RPAREN_ON_NEXT_LINE) { Block end = parent.child(Kind.RPAREN); return flow(s).when(parent.child(Kind.LPAREN).start, end == null ? parent.end : end.end); }
    if (l == Kind.LPAREN && parent.is(Kind.IF_STATEMENT, Kind.WHILE_STATEMENT) && parent.child(Kind.RPAREN) == null && parent.children.getLast().kind == Kind.SEMICOLON) return free(1);
    if (l == Kind.SWITCH) return joined(s); if (r == Kind.COLON && !style.SPACE_BEFORE_COLON_IN_FOREACH) return free(s);
    if (r == Kind.ELSE && l == Kind.RPAREN) return Gap.AS_IS;
    if (r == Kind.ELSE) return l == Kind.BLOCK_STATEMENT && !style.ELSE_ON_NEW_LINE && !left.children.getLast().kind.isLineComment() ? joined(s) : lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE);
    if (r == Kind.WHILE) return style.WHILE_ON_NEW_LINE ? below(parent) : flow(s);
    if (r == Kind.CATCH_SECTION) return style.CATCH_ON_NEW_LINE ? below(parent) : joined(s); if (r == Kind.FINALLY) return style.FINALLY_ON_NEW_LINE ? below(parent) : joined(s);
    if (r == Kind.BLOCK_STATEMENT || r == Kind.CODE_BLOCK) return brace(parent, right, style.BRACE_STYLE, s);
    if (l == Kind.ELSE && r == Kind.IF_STATEMENT) return style.SPECIAL_ELSE_IF_TREATMENT ? joined(s) : lines(0, 1, style.KEEP_BLANK_LINES_IN_CODE);
    if (r.isStatement() && (l == Kind.RPAREN || l == Kind.ELSE || l == Kind.DO)) {
      if (!style.KEEP_CONTROL_STATEMENT_IN_ONE_LINE) return lines(in == Kind.FOR_STATEMENT ? 0 : 1, 1, style.KEEP_BLANK_LINES_IN_CODE);
      return in == Kind.FOR_STATEMENT || in == Kind.FOREACH_STATEMENT ? free(s).when(parent.start, parent.end) : flow(s);
    }
    return flow(s);
  }
}
