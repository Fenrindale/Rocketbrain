/** The blanks between two neighbours on one line: 0 or 1. */
final class Spaces {
  private final String text; private final Style style;
  Spaces(String text, Style style) { this.text = text; this.style = style; }

  int between(Block parent, Block left, Block right) { return !right.kind.isComment() && isLongAssignment(left) || isSpaced(parent, left, right) ? 1 : 0; }
  /** ">>=" and ">>>=" have a blank on both sides whatever the settings say, also where the right side isn't typed yet. */
  private boolean isLongAssignment(Block b) { return text.startsWith(">>=", b.end - 3) && !b.kind.isComment(); }

  private boolean isSpaced(Block parent, Block left, Block right) {
    Kind in = parent.kind, l = left.kind, r = right.kind; Style s = style;
    switch (in) {
      case MODIFIER_LIST, PACKAGE_STATEMENT, IMPORT_STATEMENT, IMPORT_STATIC_STATEMENT, IMPORT_MODULE_STATEMENT, REQUIRES_STATEMENT, USES_STATEMENT -> { return !is(l, Kind.DOT) && !is(r, Kind.DOT, Kind.SEMICOLON); }
      case MODULE_DECLARATION, PROVIDES_STATEMENT, EXPORTS_STATEMENT, OPENS_STATEMENT, PROVIDES_WITH_LIST -> { return r != Kind.COMMA && r != Kind.SEMICOLON; }
      case ANNOTATION -> { return l != Kind.AT && s.SPACE_BEFORE_ANOTATION_PARAMETER_LIST; }
      case ANNOTATION_ARGUMENTS -> { if (r == Kind.COMMA || l == Kind.COMMA) return l == Kind.COMMA; if (l == Kind.LPAREN && s.SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE && (beginsArray(right) || s.NEW_LINE_AFTER_LPAREN_IN_ANNOTATION && r != Kind.RPAREN)) return true; return list(in, l, r, s.SPACE_WITHIN_ANNOTATION_PARENTHESES && !(l == Kind.LPAREN && (r == Kind.RPAREN || s.NEW_LINE_AFTER_LPAREN_IN_ANNOTATION)) && !(r == Kind.RPAREN && s.RPAREN_ON_NEW_LINE_IN_ANNOTATION && !l.isComment())); }
      case NAME_VALUE_PAIR -> { return s.SPACE_AROUND_ANNOTATION_EQ; }
      case ANNOTATION_ARRAY, ARRAY_INITIALIZER -> { if (l == Kind.LBRACE && isSpacedSign(right)) return true; return list(in, l, r, l == Kind.LBRACE && r == Kind.RBRACE ? s.SPACE_WITHIN_EMPTY_ARRAY_INITIALIZER_BRACES : s.SPACE_WITHIN_ARRAY_INITIALIZER_BRACES); }
      case TYPE_PARAMETER_LIST -> { return l == Kind.LT || r == Kind.GT ? s.SPACES_WITHIN_ANGLE_BRACKETS : r != Kind.COMMA && (l != Kind.COMMA || s.SPACE_AFTER_COMMA); }
      case TYPE_ARGUMENTS -> { return l == Kind.LT && r == Kind.GT ? false : l == Kind.LT || r == Kind.GT ? s.SPACES_WITHIN_ANGLE_BRACKETS : r != Kind.COMMA && (l != Kind.COMMA || s.SPACE_AFTER_COMMA_IN_TYPE_ARGUMENTS); }
      case EXTENDS_BOUND_LIST -> { return l != Kind.AND && r != Kind.AND || s.SPACE_AROUND_TYPE_BOUNDS_IN_TYPE_PARAMETERS; }
      case CLASS_DECLARATION, ENUM_CONSTANT_BODY -> {
        if (r == Kind.CLASS_BODY) return s.SPACE_BEFORE_CLASS_LBRACE; if (l == Kind.AT || r == Kind.RECORD_HEADER) return false; return r != Kind.TYPE_PARAMETER_LIST || s.SPACE_BEFORE_OPENING_ANGLE_BRACKET_IN_TYPE_PARAMETER;
      }
      case ANONYMOUS_CLASS -> { return r == Kind.CLASS_BODY ? s.SPACE_BEFORE_CLASS_LBRACE : r == Kind.ARGUMENT_LIST && s.SPACE_BEFORE_METHOD_CALL_PARENTHESES; }
      case ENUM_CONSTANT -> { return r == Kind.ENUM_CONSTANT_BODY ? s.SPACE_BEFORE_CLASS_LBRACE : r == Kind.ARGUMENT_LIST ? s.SPACE_BEFORE_METHOD_CALL_PARENTHESES : true; }
      case CLASS_BODY -> {
        if (l == Kind.LBRACE || r == Kind.RBRACE) return parent.node.says(Kind.ENUM) ? s.SPACE_INSIDE_ONE_LINE_ENUM_BRACES : parent.node.kind != Kind.ENUM_CONSTANT_BODY && s.SPACE_WITHIN_BRACES;
        return l == Kind.COMMA && r != Kind.RBRACE && s.SPACE_AFTER_COMMA; }
      case NAMES, VARIABLES, DECLARATION_STATEMENT -> { return r != Kind.COMMA; }
      case METHOD, SIGNATURE, ANNOTATION_METHOD, INITIALIZER -> {
        if (r == Kind.CODE_BLOCK) return s.SPACE_BEFORE_METHOD_LBRACE; if (r == Kind.PARAMETER_LIST) return s.SPACE_BEFORE_METHOD_PARENTHESES; return !is(r, Kind.LBRACKET, Kind.RBRACKET, Kind.SEMICOLON) && (l != Kind.RBRACKET || r != Kind.THROWS_LIST);
      }
      case PARAMETER_LIST -> {
        if (parent.node.isIn(Kind.LAMBDA)) return list(in, l, r, l == Kind.LPAREN && r == Kind.RPAREN ? s.SPACE_WITHIN_EMPTY_METHOD_PARENTHESES : s.SPACE_WITHIN_METHOD_PARENTHESES);
        return list(in, l, r, l == Kind.LPAREN && r == Kind.RPAREN ? s.SPACE_WITHIN_EMPTY_METHOD_PARENTHESES : s.SPACE_WITHIN_METHOD_PARENTHESES);
      }
      case RECORD_HEADER -> { return list(in, l, r, s.SPACE_WITHIN_RECORD_HEADER); }
      case ARGUMENT_LIST -> { return list(in, l, r, l == Kind.LPAREN && r == Kind.RPAREN ? s.SPACE_WITHIN_EMPTY_METHOD_CALL_PARENTHESES : s.SPACE_WITHIN_METHOD_CALL_PARENTHESES); }
      case RECORD_PATTERN_LIST -> { return list(in, l, r, s.SPACE_WITHIN_DECONSTRUCTION_LIST); }
      case CASE_LABELS, EXPRESSION_LIST -> { return list(in, l, r, false); }
      case RESOURCE_LIST -> { return r == Kind.SEMICOLON ? s.SPACE_BEFORE_SEMICOLON : l == Kind.SEMICOLON && r != Kind.RPAREN ? s.SPACE_AFTER_SEMICOLON : s.SPACE_WITHIN_TRY_PARENTHESES; }
      case RECORD_PATTERN -> { return r != Kind.RECORD_PATTERN_LIST || s.SPACE_BEFORE_DECONSTRUCTION_LIST; }
      case FIELD, LOCAL_VARIABLE, RESOURCE_VARIABLE -> { if (l == Kind.EQ && r == Kind.SEMICOLON) return s.SPACE_AROUND_ASSIGNMENT_OPERATORS; if (r == Kind.SEMICOLON) return s.SPACE_BEFORE_SEMICOLON && parent.node.isIn(Kind.DECLARATION_STATEMENT) && parent.node.parent.isIn(Kind.FOR_STATEMENT); if (is(r, Kind.LBRACKET, Kind.RBRACKET)) return false; return l != Kind.EQ && r != Kind.EQ || s.SPACE_AROUND_ASSIGNMENT_OPERATORS; }
      case TYPE -> { return type(l, r); }
      case REFERENCE -> { if (r == Kind.TYPE_ARGUMENTS) return s.SPACE_BEFORE_TYPE_PARAMETER_LIST; return l == Kind.ANNOTATION; }
      case CALL -> { return s.SPACE_BEFORE_METHOD_CALL_PARENTHESES; }
      case NAME -> { if (r == Kind.TYPE_ARGUMENTS) return s.SPACE_BEFORE_TYPE_PARAMETER_LIST; return l == Kind.TYPE_ARGUMENTS && s.SPACE_AFTER_CLOSING_ANGLE_BRACKET_IN_TYPE_ARGUMENT; }
      case CLASS_OBJECT, THIS_EXPRESSION, SUPER_EXPRESSION, MODULE_REFERENCE, CHAIN -> { return false; }
      case LINK -> { if (r == Kind.ARGUMENT_LIST) return s.SPACE_BEFORE_METHOD_CALL_PARENTHESES; if (r == Kind.TYPE_ARGUMENTS) return s.SPACE_BEFORE_TYPE_PARAMETER_LIST; return l == Kind.TYPE_ARGUMENTS && s.SPACE_AFTER_CLOSING_ANGLE_BRACKET_IN_TYPE_ARGUMENT; }
      case NEW_EXPRESSION -> {
        if (r == Kind.ARGUMENT_LIST) return s.SPACE_BEFORE_METHOD_CALL_PARENTHESES; if (r == Kind.ARRAY_INITIALIZER) return s.SPACE_BEFORE_ARRAY_INITIALIZER_LBRACE; if (l == Kind.LBRACKET && r != Kind.RBRACKET || r == Kind.RBRACKET && l != Kind.LBRACKET) return s.SPACE_WITHIN_BRACKETS;
        if (l == Kind.NEW) return true; return l == Kind.ANNOTATION && r != Kind.LBRACKET;
      }
      case ARRAY_ACCESS -> { return l == Kind.LBRACKET || r == Kind.RBRACKET ? s.SPACE_WITHIN_BRACKETS : false; }
      case PARENTHESES -> { return s.SPACE_WITHIN_PARENTHESES; }
      case CAST -> { return l == Kind.RPAREN ? s.SPACE_AFTER_TYPE_CAST : s.SPACE_WITHIN_CAST_PARENTHESES; }
      case PREFIX -> { return s.SPACE_AROUND_UNARY_OPERATOR || isSameSign(left, right); }
      case POSTFIX -> { return false; }
      case BINARY, POLYADIC -> { Kind o = operator(l) ? l : r; return around(o) || operator(l) && isSameSign(left, right); }
      case ASSIGNMENT -> { return s.SPACE_AROUND_ASSIGNMENT_OPERATORS || is(r, Kind.SHR_EQ, Kind.USHR_EQ); }
      case CONDITIONAL, ELSE_PART -> { return r == Kind.QUEST ? s.SPACE_BEFORE_QUEST : l == Kind.QUEST ? s.SPACE_AFTER_QUEST : r == Kind.COLON || r == Kind.ELSE_PART ? s.SPACE_BEFORE_COLON : s.SPACE_AFTER_COLON; }
      case LAMBDA -> { return s.SPACE_AROUND_LAMBDA_ARROW; }
      case METHOD_REFERENCE -> { return (l == Kind.COLONS || r == Kind.COLONS) && s.SPACE_AROUND_METHOD_REF_DBL_COLON; }
      case ASSERT_STATEMENT -> { return r == Kind.SEMICOLON ? false : r == Kind.COLON ? s.SPACE_BEFORE_COLON : l != Kind.COLON || s.SPACE_AFTER_COLON; }
      case LABELED_STATEMENT, SWITCH_LABEL -> { return is(l, Kind.CASE, Kind.WHEN) || r == Kind.WHEN; }
      case FOR_STATEMENT, FOREACH_STATEMENT, FOREACH_PATTERN_STATEMENT, IF_STATEMENT, WHILE_STATEMENT, DO_STATEMENT, SWITCH_STATEMENT, SWITCH_EXPRESSION, SYNCHRONIZED_STATEMENT, TRY_STATEMENT, CATCH_SECTION -> { return control(in, l, r, parent, left); }
      case SWITCH_RULE -> { return true; }
      case METHOD_BODY, CODE_BLOCK -> { return (l == Kind.LBRACE || r == Kind.RBRACE) && (s.SPACE_WITHIN_BRACES || s.SPACES_INSIDE_BLOCK_BRACES_WHEN_BODY_IS_PRESENT && (l != Kind.LBRACE || r != Kind.RBRACE)); }
      case CASE_GROUP, FILE, IMPORT_LIST, IMPLICIT_CLASS -> { return in == Kind.CASE_GROUP && l == Kind.SWITCH_LABEL && (r != Kind.BLOCK_STATEMENT || s.SPACE_BEFORE_SWITCH_LBRACE); }
      default -> { return l == Kind.COMMA || !is(r, Kind.SEMICOLON, Kind.LBRACKET, Kind.RBRACKET); }
    }
  }
  static boolean is(Kind kind, Kind... kinds) { for (Kind k : kinds) if (k == kind) return true; return false; }
  /** a, b between parentheses or braces. */
  /** Two signs that would become one without a blank. */
  private boolean isSameSign(Block left, Block right) { char sign = text.charAt(left.end - 1); return (sign == '+' || sign == '-') && text.charAt(right.start) == sign; }
  static boolean beginsArray(Block b) { return b.first().kind == Kind.LBRACE && b.first().parent.kind == Kind.ANNOTATION_ARRAY; }
  private boolean list(Kind in, Kind l, Kind r, boolean within) {
    if (l == Kind.COMMA && (r == Kind.COMMA && in != Kind.PARAMETER_LIST || in == Kind.ARGUMENT_LIST)) return style.SPACE_AFTER_COMMA; if (r == Kind.COMMA && l != Kind.LBRACE) return style.SPACE_BEFORE_COMMA; if (is(l, Kind.LPAREN, Kind.LBRACE) || is(r, Kind.RPAREN, Kind.RBRACE)) return within; return l != Kind.COMMA || style.SPACE_AFTER_COMMA;
  }
  private boolean type(Kind l, Kind r) {
    if (l == Kind.OR || r == Kind.OR) return style.SPACE_AROUND_BITWISE_OPERATORS; if (r == Kind.LBRACKET) return l == Kind.ANNOTATION; if (r == Kind.RBRACKET) return false; if (r == Kind.ELLIPSIS) return l == Kind.ANNOTATION; return true;
  }
  /** An expression that begins with its operator, because the left side isn't typed yet. */
  private boolean isSpacedSign(Block b) {
    if (!b.is(Kind.BINARY, Kind.POLYADIC, Kind.ASSIGNMENT, Kind.CONDITIONAL)) return false; Kind sign = b.first().kind;
    return operator(sign) ? around(sign) : sign == Kind.QUEST ? style.SPACE_BEFORE_QUEST : sign.isAssignment() && style.SPACE_AROUND_ASSIGNMENT_OPERATORS;
  }
  static boolean operator(Kind kind) { return kind.strength() > 0; }
  private boolean around(Kind o) {
    return switch (o) {
      case OR_OR, AND_AND -> style.SPACE_AROUND_LOGICAL_OPERATORS; case EQUAL, NOT_EQUAL -> style.SPACE_AROUND_EQUALITY_OPERATORS; case LT, GT, LE, GE -> style.SPACE_AROUND_RELATIONAL_OPERATORS;
      case AND, OR, XOR -> style.SPACE_AROUND_BITWISE_OPERATORS; case PLUS, MINUS -> style.SPACE_AROUND_ADDITIVE_OPERATORS; case STAR, SLASH, PERCENT -> style.SPACE_AROUND_MULTIPLICATIVE_OPERATORS;
      case SHL, SHR -> style.SPACE_AROUND_SHIFT_OPERATORS; default -> true;
    };
  }
  private boolean control(Kind in, Kind l, Kind r, Block parent, Block left) {
    Style s = style; if (l.isComment() && left.previousCode() != null) l = left.previousCode().kind;
    if (r == Kind.LPAREN) return switch (l) { case IF -> s.SPACE_BEFORE_IF_PARENTHESES; case FOR -> s.SPACE_BEFORE_FOR_PARENTHESES; case WHILE -> s.SPACE_BEFORE_WHILE_PARENTHESES; case SWITCH -> s.SPACE_BEFORE_SWITCH_PARENTHESES;
      case SYNCHRONIZED -> s.SPACE_BEFORE_SYNCHRONIZED_PARENTHESES; case CATCH -> s.SPACE_BEFORE_CATCH_PARENTHESES; default -> true; };
    if (r == Kind.RESOURCE_LIST) return s.SPACE_BEFORE_TRY_PARENTHESES;
    if (l == Kind.LPAREN || r == Kind.RPAREN) {
      if (in == Kind.FOR_STATEMENT && l == Kind.SEMICOLON) return s.SPACE_AFTER_SEMICOLON;
      if (in == Kind.FOR_STATEMENT && r == Kind.EMPTY_STATEMENT) return s.SPACE_BEFORE_SEMICOLON || s.SPACE_WITHIN_FOR_PARENTHESES;
      return switch (in) { case IF_STATEMENT -> s.SPACE_WITHIN_IF_PARENTHESES; case WHILE_STATEMENT, DO_STATEMENT -> s.SPACE_WITHIN_WHILE_PARENTHESES; case FOR_STATEMENT, FOREACH_STATEMENT, FOREACH_PATTERN_STATEMENT -> s.SPACE_WITHIN_FOR_PARENTHESES;
        case SWITCH_STATEMENT, SWITCH_EXPRESSION -> s.SPACE_WITHIN_SWITCH_PARENTHESES; case SYNCHRONIZED_STATEMENT -> s.SPACE_WITHIN_SYNCHRONIZED_PARENTHESES; case CATCH_SECTION -> s.SPACE_WITHIN_CATCH_PARENTHESES; default -> false; };
    }
    if (r == Kind.BLOCK_STATEMENT || r == Kind.CODE_BLOCK) return switch (in) {
      case IF_STATEMENT -> l == Kind.ELSE ? s.SPACE_BEFORE_ELSE_LBRACE : s.SPACE_BEFORE_IF_LBRACE; case WHILE_STATEMENT -> s.SPACE_BEFORE_WHILE_LBRACE; case DO_STATEMENT -> s.SPACE_BEFORE_DO_LBRACE; case CATCH_SECTION -> s.SPACE_BEFORE_CATCH_LBRACE;
      case SWITCH_STATEMENT, SWITCH_EXPRESSION -> s.SPACE_BEFORE_SWITCH_LBRACE; case SYNCHRONIZED_STATEMENT -> s.SPACE_BEFORE_SYNCHRONIZED_LBRACE; case TRY_STATEMENT -> l == Kind.FINALLY ? s.SPACE_BEFORE_FINALLY_LBRACE : s.SPACE_BEFORE_TRY_LBRACE;
      default -> s.SPACE_BEFORE_FOR_LBRACE; };
    if (r == Kind.ELSE) return s.SPACE_BEFORE_ELSE_KEYWORD; if (r == Kind.WHILE) return s.SPACE_BEFORE_WHILE_KEYWORD; if (r == Kind.FINALLY) return s.SPACE_BEFORE_FINALLY_KEYWORD; if (r == Kind.CATCH_SECTION) return s.SPACE_BEFORE_CATCH_KEYWORD;
    if (in == Kind.FOR_STATEMENT) { if (r == Kind.SEMICOLON) return l.isStatement() ? s.SPACE_AFTER_SEMICOLON : s.SPACE_BEFORE_SEMICOLON; if (l == Kind.SEMICOLON || l.isStatement()) return s.SPACE_AFTER_SEMICOLON; }
    if (in == Kind.FOREACH_STATEMENT || in == Kind.FOREACH_PATTERN_STATEMENT) if (r == Kind.COLON) return s.SPACE_BEFORE_COLON_IN_FOREACH;
    return r != Kind.SEMICOLON;
  }
}
