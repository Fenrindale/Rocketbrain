import java.util.HashMap;
import java.util.Map;

/** The kinds of the tokens of a Java file, and of the parts that they form. */
enum Kind {
  // Tokens.
  IDENTIFIER, NUMBER, TEXT, CHARACTER, TEXT_BLOCK, UNKNOWN,
  LINE_COMMENT, BLOCK_COMMENT, DOC_COMMENT, MARKDOWN_COMMENT,
  ABSTRACT("abstract"), ASSERT("assert"), BOOLEAN("boolean"), BREAK("break"), BYTE("byte"), CASE("case"), CATCH("catch"), CHAR("char"), CLASS("class"), CONST("const"), CONTINUE("continue"),
  DEFAULT("default"), DO("do"), DOUBLE("double"), ELSE("else"), ENUM("enum"), EXTENDS("extends"), FINAL("final"), FINALLY("finally"), FLOAT("float"), FOR("for"), GOTO("goto"), IF("if"),
  IMPLEMENTS("implements"), IMPORT("import"), INSTANCEOF("instanceof"), INT("int"), INTERFACE("interface"), LONG("long"), NATIVE("native"), NEW("new"), PACKAGE("package"), PRIVATE("private"),
  PROTECTED("protected"), PUBLIC("public"), RETURN("return"), SHORT("short"), STATIC("static"), STRICTFP("strictfp"), SUPER("super"), SWITCH("switch"), SYNCHRONIZED("synchronized"), THIS("this"),
  THROW("throw"), THROWS("throws"), TRANSIENT("transient"), TRY("try"), VOID("void"), VOLATILE("volatile"), WHILE("while"), TRUE("true"), FALSE("false"), NULL("null"),
  // Names that are keywords where they stand: the parser finds out.
  RECORD, SEALED, NON_SEALED, PERMITS, VAR, YIELD, WHEN, OPEN, MODULE, REQUIRES, TRANSITIVE, EXPORTS, OPENS, TO, USES, PROVIDES, WITH,
  LPAREN("("), RPAREN(")"), LBRACE("{"), RBRACE("}"), LBRACKET("["), RBRACKET("]"), SEMICOLON(";"), COMMA(","), DOT("."), ELLIPSIS("..."), AT("@"), COLONS("::"), COLON(":"), QUEST("?"), ARROW("->"),
  LT("<"), GT(">"), LE("<="), GE(">="), EQ("="), EQUAL("=="), NOT_EQUAL("!="), AND_AND("&&"), OR_OR("||"), AND("&"), OR("|"), XOR("^"), NOT("!"), TILDE("~"),
  PLUS("+"), MINUS("-"), STAR("*"), SLASH("/"), PERCENT("%"), PLUS_PLUS("++"), MINUS_MINUS("--"), SHL("<<"), SHR(">>"), USHR(">>>"),
  PLUS_EQ("+="), MINUS_EQ("-="), STAR_EQ("*="), SLASH_EQ("/="), PERCENT_EQ("%="), AND_EQ("&="), OR_EQ("|="), XOR_EQ("^="), SHL_EQ("<<="), SHR_EQ(">>="), USHR_EQ(">>>="),
  END,
  // Parts of a file.
  FILE, PACKAGE_STATEMENT, IMPORT_LIST, IMPORT_STATEMENT, IMPORT_STATIC_STATEMENT, IMPORT_MODULE_STATEMENT,
  MODULE_DECLARATION, MODULE_REFERENCE, REQUIRES_STATEMENT, EXPORTS_STATEMENT, OPENS_STATEMENT, USES_STATEMENT, PROVIDES_STATEMENT, PROVIDES_WITH_LIST,
  CLASS_DECLARATION, IMPLICIT_CLASS, ANONYMOUS_CLASS, ENUM_CONSTANT, ENUM_CONSTANT_BODY, TYPE_PARAMETER_LIST, TYPE_PARAMETER, EXTENDS_BOUND_LIST, EXTENDS_LIST, IMPLEMENTS_LIST, PERMITS_LIST, THROWS_LIST,
  RECORD_HEADER, RECORD_COMPONENT, FIELD, METHOD, ANNOTATION_METHOD, INITIALIZER, MODIFIER_LIST, ANNOTATION, ANNOTATION_ARGUMENTS, NAME_VALUE_PAIR, ANNOTATION_ARRAY,
  TYPE, REFERENCE, TYPE_ARGUMENTS, PARAMETER_LIST, PARAMETER, RECEIVER, CODE_BLOCK, ERROR,
  // Statements.
  BLOCK_STATEMENT, DECLARATION_STATEMENT, LOCAL_VARIABLE, EXPRESSION_STATEMENT, EXPRESSION_LIST, EXPRESSION_LIST_STATEMENT, EMPTY_STATEMENT, IF_STATEMENT, WHILE_STATEMENT, FOR_STATEMENT, FOREACH_STATEMENT, FOREACH_PATTERN_STATEMENT,
  DO_STATEMENT, SWITCH_STATEMENT, SWITCH_LABEL, SWITCH_RULE, CASE_LABELS, DEFAULT_LABEL, TRY_STATEMENT, RESOURCE_LIST, RESOURCE_VARIABLE, RESOURCE_EXPRESSION, CATCH_SECTION, SYNCHRONIZED_STATEMENT,
  RETURN_STATEMENT, BREAK_STATEMENT, CONTINUE_STATEMENT, THROW_STATEMENT, ASSERT_STATEMENT, YIELD_STATEMENT, LABELED_STATEMENT,
  // Expressions and patterns.
  NAME, LITERAL, THIS_EXPRESSION, SUPER_EXPRESSION, CALL, ARGUMENT_LIST, NEW_EXPRESSION, ARRAY_INITIALIZER, ARRAY_ACCESS, PARENTHESES, CAST, PREFIX, POSTFIX, BINARY, POLYADIC, INSTANCE_OF, CONDITIONAL,
  ASSIGNMENT, LAMBDA, METHOD_REFERENCE, CLASS_OBJECT, SWITCH_EXPRESSION, EMPTY_EXPRESSION, TYPE_PATTERN, PATTERN_VARIABLE, RECORD_PATTERN, RECORD_PATTERN_LIST, UNNAMED_PATTERN,
  // Groups that only the layout knows (Blocks): the braces of a class with all between them, those of a method, the variables of one declaration, a case with its statements, the names behind extends, a chain of calls, a link of it, a piece of a text block.
  CLASS_BODY, SIGNATURE, METHOD_BODY, VARIABLES, CASE_GROUP, NAMES, CHAIN, LINK, TEXT_PIECE, ELSE_PART;

  final String word;
  Kind() { this(null); }
  Kind(String word) { this.word = word; }

  static final Map<String, Kind> KEYWORDS = new HashMap<>();
  static { for (Kind k : values()) if (k.word != null && Character.isLetter(k.word.charAt(0))) KEYWORDS.put(k.word, k); }

  /** Elements between brackets. */
  boolean isList() { return this == ARGUMENT_LIST || this == ARRAY_INITIALIZER || this == ANNOTATION_ARRAY || this == ANNOTATION_ARGUMENTS || this == RECORD_HEADER || this == RECORD_PATTERN_LIST || this == PARAMETER_LIST; }
  boolean isComment() { return this == LINE_COMMENT || this == BLOCK_COMMENT || this == DOC_COMMENT || this == MARKDOWN_COMMENT; }
  /** Comments that end with their line. */
  boolean isLineComment() { return this == LINE_COMMENT || this == MARKDOWN_COMMENT; }
  boolean isPrimitive() { return switch (this) { case BOOLEAN, BYTE, CHAR, DOUBLE, FLOAT, INT, LONG, SHORT, VOID -> true; default -> false; }; }
  boolean isModifier() {
    return switch (this) { case ABSTRACT, DEFAULT, FINAL, NATIVE, PRIVATE, PROTECTED, PUBLIC, STATIC, STRICTFP, SYNCHRONIZED, TRANSIENT, VOLATILE, SEALED, NON_SEALED -> true; default -> false; };
  }
  boolean isAssignment() { return switch (this) { case EQ, PLUS_EQ, MINUS_EQ, STAR_EQ, SLASH_EQ, PERCENT_EQ, AND_EQ, OR_EQ, XOR_EQ, SHL_EQ, SHR_EQ, USHR_EQ -> true; default -> false; }; }
  boolean isMember() { return isMethod() || this == FIELD || this == VARIABLES || this == CLASS_DECLARATION || this == INITIALIZER || this == ENUM_CONSTANT; }
  boolean isMethod() { return this == METHOD || this == ANNOTATION_METHOD; }
  boolean isKeyword() { return ordinal() >= ABSTRACT.ordinal() && ordinal() <= WITH.ordinal(); }
  boolean isStatement() { return ordinal() >= BLOCK_STATEMENT.ordinal() && ordinal() <= LABELED_STATEMENT.ordinal() && this != LOCAL_VARIABLE && this != EXPRESSION_LIST && !(ordinal() >= SWITCH_LABEL.ordinal() && ordinal() <= DEFAULT_LABEL.ordinal()) && !(ordinal() >= RESOURCE_LIST.ordinal() && ordinal() <= CATCH_SECTION.ordinal()); }
  /** How strong an operator with two sides binds; 0: it is none. */
  int strength() {
    return switch (this) {
      case OR_OR -> 1; case AND_AND -> 2; case OR -> 3; case XOR -> 4; case AND -> 5; case EQUAL, NOT_EQUAL -> 6; case LT, GT, LE, GE, INSTANCEOF -> 7; case SHL, SHR, USHR -> 8; case PLUS, MINUS -> 9;
      case STAR, SLASH, PERCENT -> 10; default -> 0;
    };
  }
}
