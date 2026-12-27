'use strict';

// The settings of Editor > Code Style > Java. Every row of the pages, in their order, with the field that .idea/codeStyles/Project.xml has for it. Everything that
// lays out Java reads the one setting rocketbrain.java.codeStyle: an object { FIELD: value } with the fields that differ from the usual ones.
//
// "[x] label :: FIELD" and "[ ] label :: FIELD" are boxes with their usual value, "label :: FIELD = value {choices}" are values. A group stands before its rows, a tab
// begins with "# ". "- idle" behind a row: IntelliJ IDEA lays out the same text whatever the row says (asked with samples made for it). "- typing": the row matters while
// one types or for what is generated, not for Reformat Code. A label without a field has none in the original's schemes either.
// The key of a row is the one that the page gives it (rocketbrainCodeStyleLanguagePages.ts): the headings of Blank Lines are no groups there.

const WRAP = { 0: 'Do not wrap', 1: 'Wrap if long', 5: 'Chop down if long', 2: 'Wrap always' };
const CHOICES = {
  wrap: WRAP, wrapKeyword: { 0: WRAP[0], 1: WRAP[1], 2: WRAP[2] },
  brace: { 1: 'End of line', 5: 'Next line if wrapped', 2: 'Next line', 3: 'Next line shifted', 4: 'Next line, each shifted' },
  force: { 0: 'Do not force', 1: 'When multiline', 3: 'Always' },
  typing: { '-1': 'Default', 0: 'No', 1: 'Yes' },
  javadocNames: { 2: 'Always', 1: 'If not already imported', 3: 'Never, use short name and add import' },
};

const PAGES = `
# Tabs and Indents
[ ] Use tab character :: USE_TAB_CHARACTER
[ ] Smart tabs :: SMART_TABS
Tab size: :: TAB_SIZE = 4
Indent: :: INDENT_SIZE = 4
Continuation indent: :: CONTINUATION_INDENT_SIZE = 8
[ ] Keep indents on empty lines :: KEEP_INDENTS_ON_EMPTY_LINES
Label indent: :: LABEL_INDENT_SIZE = 0
[ ] Absolute label indent :: LABEL_INDENT_ABSOLUTE
[ ] Do not indent top level class members :: DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS
[ ] Use indents relative to expression start :: USE_RELATIVE_INDENTS
# Spaces
Before parentheses
- [ ] Method declaration parentheses :: SPACE_BEFORE_METHOD_PARENTHESES
- [ ] Method call parentheses :: SPACE_BEFORE_METHOD_CALL_PARENTHESES
- [x] 'if' parentheses :: SPACE_BEFORE_IF_PARENTHESES
- [x] 'for' parentheses :: SPACE_BEFORE_FOR_PARENTHESES
- [x] 'while' parentheses :: SPACE_BEFORE_WHILE_PARENTHESES
- [x] 'switch' parentheses :: SPACE_BEFORE_SWITCH_PARENTHESES
- [x] 'try' parentheses :: SPACE_BEFORE_TRY_PARENTHESES
- [x] 'catch' parentheses :: SPACE_BEFORE_CATCH_PARENTHESES
- [x] 'synchronized' parentheses :: SPACE_BEFORE_SYNCHRONIZED_PARENTHESES
- [ ] Annotation parameters :: SPACE_BEFORE_ANOTATION_PARAMETER_LIST
- [ ] Deconstruction list :: SPACE_BEFORE_DECONSTRUCTION_LIST
Around operators
- [x] Assignment operators (=, +=, ...) :: SPACE_AROUND_ASSIGNMENT_OPERATORS
- [x] Logical operators (&&, ||) :: SPACE_AROUND_LOGICAL_OPERATORS
- [x] Equality operators (==, !=) :: SPACE_AROUND_EQUALITY_OPERATORS
- [x] Relational operators (<, >, <=, >=) :: SPACE_AROUND_RELATIONAL_OPERATORS
- [x] Bitwise operators (&, |, ^) :: SPACE_AROUND_BITWISE_OPERATORS
- [x] Additive operators (+, -) :: SPACE_AROUND_ADDITIVE_OPERATORS
- [x] Multiplicative operators (*, /, %) :: SPACE_AROUND_MULTIPLICATIVE_OPERATORS
- [x] Shift operators (<<, >>, >>>) :: SPACE_AROUND_SHIFT_OPERATORS
- [ ] Unary operators (!, -, +, ++, --) :: SPACE_AROUND_UNARY_OPERATOR
- [x] Lambda arrow :: SPACE_AROUND_LAMBDA_ARROW
- [ ] Method reference double colon :: SPACE_AROUND_METHOD_REF_DBL_COLON
Before left brace
- [x] Class left brace :: SPACE_BEFORE_CLASS_LBRACE
- [x] Method left brace :: SPACE_BEFORE_METHOD_LBRACE
- [x] 'if' left brace :: SPACE_BEFORE_IF_LBRACE
- [x] 'else' left brace :: SPACE_BEFORE_ELSE_LBRACE
- [x] 'for' left brace :: SPACE_BEFORE_FOR_LBRACE
- [x] 'while' left brace :: SPACE_BEFORE_WHILE_LBRACE
- [x] 'do' left brace :: SPACE_BEFORE_DO_LBRACE
- [x] 'switch' left brace :: SPACE_BEFORE_SWITCH_LBRACE
- [x] 'try' left brace :: SPACE_BEFORE_TRY_LBRACE
- [x] 'catch' left brace :: SPACE_BEFORE_CATCH_LBRACE
- [x] 'finally' left brace :: SPACE_BEFORE_FINALLY_LBRACE
- [x] 'synchronized' left brace :: SPACE_BEFORE_SYNCHRONIZED_LBRACE
- [ ] Array initializer left brace :: SPACE_BEFORE_ARRAY_INITIALIZER_LBRACE
- [ ] Annotation array initializer left brace :: SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE
Before keywords
- [x] 'else' keyword :: SPACE_BEFORE_ELSE_KEYWORD
- [x] 'while' keyword :: SPACE_BEFORE_WHILE_KEYWORD
- [x] 'catch' keyword :: SPACE_BEFORE_CATCH_KEYWORD
- [x] 'finally' keyword :: SPACE_BEFORE_FINALLY_KEYWORD
Within
- [ ] Code braces :: SPACE_WITHIN_BRACES
- [ ] Brackets :: SPACE_WITHIN_BRACKETS
- [ ] Array initializer braces :: SPACE_WITHIN_ARRAY_INITIALIZER_BRACES
- [ ] Empty array initializer braces :: SPACE_WITHIN_EMPTY_ARRAY_INITIALIZER_BRACES
- [ ] Grouping parentheses :: SPACE_WITHIN_PARENTHESES
- [ ] Method declaration parentheses :: SPACE_WITHIN_METHOD_PARENTHESES
- [ ] Empty method declaration parentheses :: SPACE_WITHIN_EMPTY_METHOD_PARENTHESES
- [ ] Method call parentheses :: SPACE_WITHIN_METHOD_CALL_PARENTHESES
- [ ] Empty method call parentheses :: SPACE_WITHIN_EMPTY_METHOD_CALL_PARENTHESES
- [ ] 'if' parentheses :: SPACE_WITHIN_IF_PARENTHESES
- [ ] 'for' parentheses :: SPACE_WITHIN_FOR_PARENTHESES
- [ ] 'while' parentheses :: SPACE_WITHIN_WHILE_PARENTHESES
- [ ] 'switch' parentheses :: SPACE_WITHIN_SWITCH_PARENTHESES
- [ ] 'try' parentheses :: SPACE_WITHIN_TRY_PARENTHESES
- [ ] 'catch' parentheses :: SPACE_WITHIN_CATCH_PARENTHESES
- [ ] 'synchronized' parentheses :: SPACE_WITHIN_SYNCHRONIZED_PARENTHESES
- [ ] Type cast parentheses :: SPACE_WITHIN_CAST_PARENTHESES
- [ ] Annotation parentheses :: SPACE_WITHIN_ANNOTATION_PARENTHESES
- [ ] Angle brackets :: SPACES_WITHIN_ANGLE_BRACKETS
- [ ] Record header :: SPACE_WITHIN_RECORD_HEADER
- [ ] Deconstruction list :: SPACE_WITHIN_DECONSTRUCTION_LIST
- [ ] Inside block braces when body is present :: SPACES_INSIDE_BLOCK_BRACES_WHEN_BODY_IS_PRESENT
In ternary operator (?:)
- [x] Before '?' :: SPACE_BEFORE_QUEST
- [x] After '?' :: SPACE_AFTER_QUEST
- [x] Before ':' :: SPACE_BEFORE_COLON
- [x] After ':' :: SPACE_AFTER_COLON
Type arguments
- [x] After comma :: SPACE_AFTER_COMMA_IN_TYPE_ARGUMENTS
- [ ] Before opening angle bracket :: SPACE_BEFORE_TYPE_PARAMETER_LIST
- [ ] After closing angle bracket :: SPACE_AFTER_CLOSING_ANGLE_BRACKET_IN_TYPE_ARGUMENT
Other
- [ ] Before comma :: SPACE_BEFORE_COMMA
- [x] After comma :: SPACE_AFTER_COMMA
- [ ] Before 'for' semicolon :: SPACE_BEFORE_SEMICOLON
- [x] After 'for' semicolon :: SPACE_AFTER_SEMICOLON
- [x] After type cast :: SPACE_AFTER_TYPE_CAST
- [x] Around '=' in annotation value pair :: SPACE_AROUND_ANNOTATION_EQ
- [x] Before colon in foreach :: SPACE_BEFORE_COLON_IN_FOREACH
- [ ] Strip whitespace from blank lines in text blocks :: STRIP_WHITESPACE_FROM_BLANK_LINES_IN_TEXT_BLOCKS
- [ ] Inside one line enum braces :: SPACE_INSIDE_ONE_LINE_ENUM_BRACES
Type parameters
- [ ] Before opening angle bracket :: SPACE_BEFORE_OPENING_ANGLE_BRACKET_IN_TYPE_PARAMETER
- [x] Around type bounds :: SPACE_AROUND_TYPE_BOUNDS_IN_TYPE_PARAMETERS
# Wrapping and Braces
Hard wrap at: :: RIGHT_MARGIN = 120
Wrap on typing :: WRAP_ON_TYPING = -1 {typing} - typing
Visual guides
Keep when reformatting
- [x] Line breaks :: KEEP_LINE_BREAKS
- [x] Comment at first column :: KEEP_FIRST_COLUMN_COMMENT
- [x] Control statement in one line :: KEEP_CONTROL_STATEMENT_IN_ONE_LINE
- [ ] Multiple expressions in one line :: KEEP_MULTIPLE_EXPRESSIONS_IN_ONE_LINE - idle
- [ ] Simple blocks in one line :: KEEP_SIMPLE_BLOCKS_IN_ONE_LINE
- [ ] Simple methods in one line :: KEEP_SIMPLE_METHODS_IN_ONE_LINE
- [ ] Simple lambdas in one line :: KEEP_SIMPLE_LAMBDAS_IN_ONE_LINE
- [ ] Simple classes in one line :: KEEP_SIMPLE_CLASSES_IN_ONE_LINE
[ ] Ensure right margin is not exceeded :: WRAP_LONG_LINES - idle
Braces placement
- In class declaration :: CLASS_BRACE_STYLE = 1 {brace}
- In method declaration :: METHOD_BRACE_STYLE = 1 {brace}
- In lambda declaration :: LAMBDA_BRACE_STYLE = 1 {brace}
- Other :: BRACE_STYLE = 1 {brace}
Extends/implements/permits list :: EXTENDS_LIST_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_EXTENDS_LIST
Extends/implements/permits keyword :: EXTENDS_KEYWORD_WRAP = 0 {wrapKeyword}
Throws list :: THROWS_LIST_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_THROWS_LIST
- [ ] Align 'throws' to method start :: ALIGN_THROWS_KEYWORD
Throws keyword :: THROWS_KEYWORD_WRAP = 0 {wrapKeyword}
Method declaration parameters :: METHOD_PARAMETERS_WRAP = 0 {wrap}
- [x] Align when multiline :: ALIGN_MULTILINE_PARAMETERS
- [ ] New line after '(' :: METHOD_PARAMETERS_LPAREN_ON_NEXT_LINE
- [ ] Place ')' on new line :: METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE
Method call arguments :: CALL_PARAMETERS_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_PARAMETERS_IN_CALLS
- [ ] Take priority over call chain wrapping :: PREFER_PARAMETERS_WRAP
- [ ] New line after '(' :: CALL_PARAMETERS_LPAREN_ON_NEXT_LINE
- [ ] Place ')' on new line :: CALL_PARAMETERS_RPAREN_ON_NEXT_LINE
Method parentheses
- [ ] Align when multiline :: ALIGN_MULTILINE_METHOD_BRACKETS
- [ ] New line when body is presented :: NEW_LINE_WHEN_BODY_IS_PRESENTED - idle
Chained method calls :: METHOD_CALL_CHAIN_WRAP = 0 {wrap}
- [ ] Wrap first call :: WRAP_FIRST_METHOD_IN_CALL_CHAIN
- [ ] Align when multiline :: ALIGN_MULTILINE_CHAINED_METHODS
- Builder methods :: BUILDER_METHODS = ''
- [ ] Keep builder methods indents :: KEEP_BUILDER_METHODS_INDENTS
- [ ] Place ';' on new line :: WRAP_SEMICOLON_AFTER_CALL_CHAIN
'if()' statement
- Force braces :: IF_BRACE_FORCE = 0 {force}
- [ ] 'else' on new line :: ELSE_ON_NEW_LINE
- [x] Special 'else if' treatment :: SPECIAL_ELSE_IF_TREATMENT
'for()' statement :: FOR_STATEMENT_WRAP = 0 {wrap}
- [x] Align when multiline :: ALIGN_MULTILINE_FOR
- [ ] New line after '(' :: FOR_STATEMENT_LPAREN_ON_NEXT_LINE
- [ ] Place ')' on new line :: FOR_STATEMENT_RPAREN_ON_NEXT_LINE
- Force braces :: FOR_BRACE_FORCE = 0 {force}
'while()' statement
- Force braces :: WHILE_BRACE_FORCE = 0 {force}
'do ... while()' statement
- Force braces :: DOWHILE_BRACE_FORCE = 0 {force}
- [ ] 'while' on new line :: WHILE_ON_NEW_LINE
'switch()' statement/expression :: SWITCH_EXPRESSIONS_WRAP = 1 {wrap}
- [x] Indent 'case' branches :: INDENT_CASE_FROM_SWITCH
- [x] Each 'case' on a separate line :: CASE_STATEMENT_ON_NEW_LINE
'try-with-resources' :: RESOURCE_LIST_WRAP = 0 {wrap}
- [x] Align when multiline :: ALIGN_MULTILINE_RESOURCES
- [ ] New line after '(' :: RESOURCE_LIST_LPAREN_ON_NEXT_LINE
- [ ] Place ')' on new line :: RESOURCE_LIST_RPAREN_ON_NEXT_LINE
'try' statement
- [ ] 'catch' on new line :: CATCH_ON_NEW_LINE
- [ ] 'finally' on new line :: FINALLY_ON_NEW_LINE
- Types in multi-catch :: MULTI_CATCH_TYPES_WRAP = 1 {wrap}
- [x] Align types in multi-catch :: ALIGN_TYPES_IN_MULTI_CATCH
Binary expressions :: BINARY_OPERATION_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_BINARY_OPERATION
- [ ] Operation sign on next line :: BINARY_OPERATION_SIGN_ON_NEXT_LINE
- [ ] Align parenthesised when multiline :: ALIGN_MULTILINE_PARENTHESIZED_EXPRESSION
- [ ] New line after '(' :: PARENTHESES_EXPRESSION_LPAREN_WRAP
- [ ] Place ')' on new line :: PARENTHESES_EXPRESSION_RPAREN_WRAP
Assignment statement :: ASSIGNMENT_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_ASSIGNMENT
- [ ] Assignment sign on next line :: PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE
Group declarations
- [ ] Align fields in columns :: ALIGN_GROUP_FIELD_DECLARATIONS
- [ ] Align variables in columns :: ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS
- [ ] Align assignments in columns :: ALIGN_CONSECUTIVE_ASSIGNMENTS
- [ ] Align simple methods in columns :: ALIGN_SUBSEQUENT_SIMPLE_METHODS
Ternary operator (?:) :: TERNARY_OPERATION_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_TERNARY_OPERATION
- [ ] '?' and ':' signs on next line :: TERNARY_OPERATION_SIGNS_ON_NEXT_LINE
Array initializer :: ARRAY_INITIALIZER_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION
- [ ] New line after '{' :: ARRAY_INITIALIZER_LBRACE_ON_NEXT_LINE
- [ ] Place '}' on new line :: ARRAY_INITIALIZER_RBRACE_ON_NEXT_LINE
Modifier list
- [ ] Wrap after modifier list :: MODIFIER_LIST_WRAP
'assert' statement :: ASSERT_STATEMENT_WRAP = 0 {wrap}
- [ ] ':' signs on next line :: ASSERT_STATEMENT_COLON_ON_NEXT_LINE
Enum constants :: ENUM_CONSTANTS_WRAP = 0 {wrap}
Class annotations :: CLASS_ANNOTATION_WRAP = 2 {wrap}
Method annotations :: METHOD_ANNOTATION_WRAP = 2 {wrap}
Field annotations :: FIELD_ANNOTATION_WRAP = 2 {wrap}
- [ ] Do not wrap after single annotation :: DO_NOT_WRAP_AFTER_SINGLE_ANNOTATION
Parameter annotations :: PARAMETER_ANNOTATION_WRAP = 0 {wrap}
- [ ] Do not wrap after single annotation :: DO_NOT_WRAP_AFTER_SINGLE_ANNOTATION_IN_PARAMETER
Local variable annotations :: VARIABLE_ANNOTATION_WRAP = 0 {wrap}
Enum field annotations :: ENUM_FIELD_ANNOTATION_WRAP = 0 {wrap}
Annotation parameters :: ANNOTATION_PARAMETER_WRAP = 0 {wrap}
- [ ] Align when multiline :: ALIGN_MULTILINE_ANNOTATION_PARAMETERS
- [ ] New line after '(' :: NEW_LINE_AFTER_LPAREN_IN_ANNOTATION
- [ ] Place ')' on new line :: RPAREN_ON_NEW_LINE_IN_ANNOTATION
Text blocks
- [ ] Align when multiline :: ALIGN_MULTILINE_TEXT_BLOCKS
Record components :: RECORD_COMPONENTS_WRAP = 1 {wrap}
- [x] Align when multiline :: ALIGN_MULTILINE_RECORDS
- [ ] New line after '(' :: NEW_LINE_AFTER_LPAREN_IN_RECORD_HEADER
- [ ] Place ')' on new line :: RPAREN_ON_NEW_LINE_IN_RECORD_HEADER
- [ ] New line for annotations :: ANNOTATION_NEW_LINE_IN_RECORD_COMPONENT
Deconstruction patterns :: DECONSTRUCTION_LIST_WRAP = 1 {wrap}
- [x] Align when multiline :: ALIGN_MULTILINE_DECONSTRUCTION_LIST_COMPONENTS
- [x] New line after '(' :: NEW_LINE_AFTER_LPAREN_IN_DECONSTRUCTION_PATTERN
- [x] Place ')' on new line :: RPAREN_ON_NEW_LINE_IN_DECONSTRUCTION_PATTERN
# Blank Lines
Keep maximum blank lines
- In declarations: :: KEEP_BLANK_LINES_IN_DECLARATIONS = 2
- In code: :: KEEP_BLANK_LINES_IN_CODE = 2
- Before '}': :: KEEP_BLANK_LINES_BEFORE_RBRACE = 2
- Between header and package: :: KEEP_BLANK_LINES_BETWEEN_PACKAGE_DECLARATION_AND_HEADER = 2
Minimum blank lines
- Before package statement: :: BLANK_LINES_BEFORE_PACKAGE = 0
- After package statement: :: BLANK_LINES_AFTER_PACKAGE = 1
- Before imports: :: BLANK_LINES_BEFORE_IMPORTS = 1
- After imports: :: BLANK_LINES_AFTER_IMPORTS = 1
- Around class: :: BLANK_LINES_AROUND_CLASS = 1
- After class header: :: BLANK_LINES_AFTER_CLASS_HEADER = 0
- Before class end: :: BLANK_LINES_BEFORE_CLASS_END = 0
- After anonymous class header: :: BLANK_LINES_AFTER_ANONYMOUS_CLASS_HEADER = 0
- Before field in interface :: BLANK_LINES_AROUND_FIELD_IN_INTERFACE = 0
- Before field without annotations: :: BLANK_LINES_AROUND_FIELD = 0
- Before field with annotations: :: BLANK_LINES_AROUND_FIELD_WITH_ANNOTATIONS = 0
- Around method in interface: :: BLANK_LINES_AROUND_METHOD_IN_INTERFACE = 1
- Around method: :: BLANK_LINES_AROUND_METHOD = 1
- Before method body: :: BLANK_LINES_BEFORE_METHOD_BODY = 0
- Around initializer: :: BLANK_LINES_AROUND_INITIALIZER = 1
- Between record components: :: BLANK_LINES_BETWEEN_RECORD_COMPONENTS = 0
# JavaDoc
[x] Enable JavaDoc formatting :: ENABLE_JAVADOC_FORMATTING
Alignment
- [x] Align parameter descriptions :: JD_ALIGN_PARAM_COMMENTS
- [x] Align thrown exception descriptions :: JD_ALIGN_EXCEPTION_COMMENTS
Blank lines
- [x] After description :: JD_ADD_BLANK_AFTER_DESCRIPTION
- [ ] After parameter descriptions :: JD_ADD_BLANK_AFTER_PARM_COMMENTS
- [ ] After return tag :: JD_ADD_BLANK_AFTER_RETURN
Invalid tags
- [x] Keep invalid tags :: JD_KEEP_INVALID_TAGS
- [x] Keep empty @param tags :: JD_KEEP_EMPTY_PARAMETER
- [x] Keep empty @return tags :: JD_KEEP_EMPTY_RETURN
- [x] Keep empty @throws tags :: JD_KEEP_EMPTY_EXCEPTION
Other
- [ ] Wrap at right margin :: WRAP_COMMENTS
- [x] Enable leading asterisks :: JD_LEADING_ASTERISKS_ARE_ENABLED
- [x] Use @throws rather than @exception :: JD_USE_THROWS_NOT_EXCEPTION
- [x] Generate "<p>" on empty lines :: JD_P_AT_EMPTY_LINES
- [x] Keep empty lines :: JD_KEEP_EMPTY_LINES
- [ ] Do not wrap one line comments :: JD_DO_NOT_WRAP_ONE_LINE_COMMENTS
- [ ] Preserve line feeds :: JD_PRESERVE_LINE_FEEDS
- [ ] Parameter descriptions on new line :: JD_PARAM_DESCRIPTION_ON_NEW_LINE
- [ ] Indent continuation lines :: JD_INDENT_ON_CONTINUATION
# Imports
[x] Use single class import :: USE_SINGLE_CLASS_IMPORTS
[ ] Use fully qualified class names :: USE_FQ_CLASS_NAMES - typing
[ ] Insert imports for inner classes :: INSERT_INNER_CLASS_IMPORTS - typing
[x] Do not separate module imports into single or package imports :: PRESERVE_MODULE_IMPORTS
[ ] Delete unused module imports :: DELETE_UNUSED_MODULE_IMPORTS
Use fully qualified class names in JavaDoc: :: CLASS_NAMES_IN_JAVADOC = 1 {javadocNames} - typing
Class count to use import with '*': :: CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND = 5
Names count to use static import with '*': :: NAMES_COUNT_TO_USE_IMPORT_ON_DEMAND = 3
[x] Place on-demand import before single-class imports from the same package :: LAYOUT_ON_DEMAND_IMPORT_FROM_SAME_PACKAGE_FIRST
[ ] Keep blank lines between imports :: KEEP_BLANK_LINES_BETWEEN_IMPORTS
[x] Layout static imports separately :: LAYOUT_STATIC_IMPORTS_SEPARATELY
# Code Generation
[x] Line comment at first column :: LINE_COMMENT_AT_FIRST_COLUMN - typing
[ ] Add a space at line comment start :: LINE_COMMENT_ADD_SPACE - typing
[ ] Enforce on reformat :: LINE_COMMENT_ADD_SPACE_ON_REFORMAT
[x] Block comment at first column :: BLOCK_COMMENT_AT_FIRST_COLUMN - typing
[ ] Add spaces around block comments :: BLOCK_COMMENT_ADD_SPACE - typing
[x] Prefer documentation line comments :: DOCUMENTATION_LINE_COMMENT_PREFERRED - typing
`;


function read(text) {
  const rows = []; let tab = '', group = '';
  for (const line of text.split('\n')) {
    if (!line.trim()) continue; if (line.startsWith('# ')) { tab = line.slice(2); group = ''; continue; }
    const isInner = line.startsWith('- '), [head, rest] = (isInner ? line.slice(2) : line).split(' :: '), box = /^\[([ x])\] /u.exec(head), label = box ? head.slice(4) : head; if (!isInner) group = '';
    if (rest !== undefined || !isInner && label === 'Visual guides') {
      const [, field, usual, choices, note] = /^(\w+)(?: = ('[^']*'|-?\d+))?(?: \{(\w+)\})?(?: - (\w+))?$/u.exec(rest ?? '') ?? [];
      const row = { key: `${tab}|${tab === 'Blank Lines' ? '' : group}|${label}`, tab, group, label }; if (field) Object.assign(row, { field, usual: box ? box[1] === 'x' : usual.startsWith("'") ? usual.slice(1, -1) : Number(usual) }); if (choices) row.choices = CHOICES[choices]; if (note === 'idle') row.isIdle = true; if (note === 'typing') row.isTyping = true;
      rows.push(row);
    }
    if (!isInner) group = label;
  }
  return rows;
}

const rows = Object.freeze(read(PAGES).map(Object.freeze)), byField = new Map(rows.filter(row => row.field).map(row => [row.field, row]));
/** The usual value of every field of the pages. */
const usualValues = Object.fromEntries([...byField].map(([field, row]) => [field, row.usual]));

// The two tables of the tab Imports, by their key there. A table is a text with its rows between "|", written like imports: "java.util.*" is a package, "java.util.**" one with all
// packages below it, "*" all other imports, "module *" those of modules, "static " before a row makes it one of static members, and an empty row is a blank line.
const tables = Object.freeze({
  'Imports||Packages to Use Import with \'*\':': { field: 'PACKAGES_TO_USE_IMPORT_ON_DEMAND', usual: 'java.awt.*|javax.swing.*' },
  'Imports||Import layout:': { field: 'IMPORT_LAYOUT_TABLE', usual: 'module *|*||javax.**|java.**||static *' },
});
const ROW = /^(?:(static|module) )?(?:([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)\.)?\*(\*)?$/u;
/** The rows of such a text: { isBlank } or { name, isStatic, isModule, isDeep }, with an empty name for all others. undefined when one of them says nothing. */
function readTable(text) {
  const rows = []; if (typeof text !== 'string') return undefined;
  for (const row of text ? text.split('|') : []) { if (!row.trim()) { rows.push({ isBlank: true }); continue; } const [, kind, name = '', deep] = ROW.exec(row.trim()) ?? []; if (!ROW.test(row.trim()) || !name && deep || name && kind === 'module') return undefined; rows.push({ name, isStatic: kind === 'static', isModule: kind === 'module', isDeep: deep === '*' }); }
  return rows;
}
const tableText = rows => rows.map(row => row.isBlank ? '' : `${row.isStatic ? 'static ' : row.isModule ? 'module ' : ''}${row.name ? `${row.name}.` : ''}*${row.isDeep ? '*' : ''}`).join('|');
for (const { field, usual: value } of Object.values(tables)) usualValues[field] = value;

const SECTION = 'rocketbrain.java.codeStyle';
const usual = Object.freeze(usualValues), tableFields = new Set(Object.values(tables).map(table => table.field));
/** Only fields that are known, with values of their kind, that differ from the usual ones; what somebody wrote wrong into the settings counts as not there. The hard wrap always counts: without one Java has that of all files. */
function readCodeStyle(value) {
  const style = {}; if (!value || typeof value !== 'object' || Array.isArray(value)) return style;
  for (const [field, given] of Object.entries(value)) {
    if (tableFields.has(field)) { if (given !== usual[field] && readTable(given)) style[field] = given; continue; }
    const row = byField.get(field); if (!row || typeof given !== typeof row.usual || given === row.usual && field !== 'RIGHT_MARGIN') continue;
    if (typeof given === 'number' && (!Number.isInteger(given) || (row.choices ? !Object.hasOwn(row.choices, given) : given < 0 || given > 1000))) continue;
    style[field] = given;
  }
  return style;
}

module.exports = { CHOICES, SECTION, byField, readCodeStyle, readTable, rows, tables, tableText, usual };
