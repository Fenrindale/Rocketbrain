'use strict';

// The settings of Editor > Code Style > SQL > General. The names are those of the original's own files, so a style can be taken over as it is. Our own setting is one object, rocketbrain.sql.codeStyle,
// with the fields that differ from the usual ones.

const choices = (...pairs) => pairs, KEPT = ['Do not change', 0], COMMON = ['As in common', -1], LOWER = ['To lower', 1], UPPER = ['To upper', 2], TITLE = ['To title', 5], KEYWORDS = ['As keywords', 3], IDENTIFIERS = ['As identifiers', 4];
const CASE = choices(KEPT, LOWER, UPPER, TITLE), TYPES = choices(KEPT, KEYWORDS, IDENTIFIERS, LOWER, UPPER, TITLE), YES_NO = choices(KEPT, ['Yes', 1], ['No', 2]);
const PLACE = choices(COMMON, KEPT, ['Same line', 1], ['New line', 101]), OPENING = choices(KEPT, ['On the same line', 1], ['Aligned', 3], ['Indented', 4]);
const CONTENT = choices(KEPT, ['Same line aligned', 1], ['Wrapped unindented', 2], ['Wrapped aligned', 3], ['Wrapped indented', 4]), CLOSING = choices(KEPT, ['At the end', 1], ['Unindented', 2], ['To begin', 3], ['Under opening', 4], ['Under elements', 6]);
const WRAP = choices(KEPT, ['Chop', 1], ['Chop if long', 2], ['Wrap if long', 3]), COMMA = choices(['Auto', 0], ['To begin', 1], ['To end', 2]), OWN_COMMA = choices(COMMON, ...COMMA), numbers = (...values) => values.map(value => [value === 0 ? 'No' : String(value), value]), LINES = numbers(0, 1, 2, 3);

/** The page: tab, group and [label, field, usual value, choices with their numbers]. A row without choices is a check box. The order is that of the page. */
const PAGE = {
  'Case': [
    ['Word Case', [
      ['Keywords', 'KEYWORD_CASE', 0, CASE], ['Identifiers', 'IDENTIFIER_CASE', 0, CASE], ['Built-in types', 'TYPE_CASE', 0, TYPES], ['Custom types', 'CUSTOM_TYPE_CASE', 4, TYPES], ['Aliases', 'ALIAS_CASE', 0, choices(KEPT, IDENTIFIERS, LOWER, UPPER, TITLE)],
      ['Built-in functions', 'BUILT_IN_CASE', 3, choices(KEPT, KEYWORDS, IDENTIFIERS, LOWER, UPPER)], ['Quoted identifiers', 'QUOTED_IDENTIFIER_CASE', 0, CASE], ['Use original case', 'ORIGINAL_CASE', false]
    ]],
    ['Quotation', [
      ['Identifier quotation', 'QUOTE_IDENTIFIER', 0, choices(KEPT, ['Unquote', 1], ['Quote', 2])],
      ['Quotation character', 'QUOTE_TYPE', 0, choices(['Auto', 0], ['"Double Quotes" or another', 10], ['"Double Quotes" only', 11], ['[Brackets] or "Double Quotes"', 20], ['[Brackets] only', 21], ['`Grave Accents` or "Double Quotes"', 30], ['`Grave Accents` only', 31])]
    ]]
  ],
  'Queries': [
    ['Common', [
      ['Align the first word of clause', 'QUERY_SECTION_1ST_WORD_ALIGN', 1, choices(KEPT, ['To left', 1], ['To left with indent', 2], ['To right', 8])], ['Place clause elements on', 'QUERY_EL_LINE', 1, PLACE.slice(1)], ['Place comma', 'QUERY_EL_COMMA', 0, COMMA],
      ['Collapse short statement', 'QUERY_IN_ONE_STRING', 2, choices(KEPT, ['Never', 1], ['Subqueries only', 2], ['Always', 3])], ['Keep section elements under section header', 'QUERY_TRUE_INDENT', true], ['Align section elements', 'QUERY_ALIGN_ELEMENTS', true],
      ['Align line comments at right of elements', 'QUERY_ALIGN_LINE_COMMENTS', true]
    ]],
    ['INSERT statement and VALUES clause', [
      ['Place INTO on the new line', 'INSERT_INTO_NL', 0, YES_NO], ['Place INTO clause elements on', 'INSERT_TABLE_EL_LINE', -1, PLACE], ['Place VALUES clause elements (rows) on', 'INSERT_VALUES_EL_LINE', -1, PLACE],
      ['Place the opening parenthesis', 'INSERT_OPENING', 1, OPENING], ['Place columns or values', 'INSERT_CONTENT', 1, CONTENT], ['Place the closing parenthesis', 'INSERT_CLOSING', 1, CLOSING.filter(([label]) => label !== 'Unindented')], ['Wrap columns or values', 'INSERT_EL_WRAP', 3, WRAP],
      ['Place comma', 'INSERT_EL_COMMA', -1, OWN_COMMA], ['Spaces within parentheses', 'INSERT_SPACE_WITHIN_PARENTHESES', false], ['Collapse short multi-row values', 'INSERT_COLLAPSE_MULTI_ROW_VALUES', false], ['Align multi-row VALUES', 'INSERT_MATRIX_ALIGN', false],
      ['Align multi-row VALUES with INSERT', 'INSERT_MATRIX_INCLUDING_HEADER', false], ['Align multi-row VALUES percentile', 'INSERT_MATRIX_MODE', 0, choices(['Auto', 0], ['90', 90], ['95', 95], ['98', 98], ['All (don\'t break)', 100])],
      ['Align multi-row VALUES minimal increase threshold', 'INSERT_MATRIX_MIN_WIDENING_THRESHOLD', 3, numbers(0, 2, 3, 4, 5, 6, 7)], ['Align multi-row VALUES break threshold', 'INSERT_MATRIX_BREAK_THRESHOLD', 7, numbers(0, 1, 3, 7, 15, 30)]
    ]],
    ['UPDATE statement', [['Place elements on', 'SET_EL_LINE', -1, PLACE], ['Wrap elements', 'SET_EL_WRAP', 1, WRAP], ['Place comma', 'SET_EL_COMMA', -1, OWN_COMMA], ['Align `=`', 'SET_ALIGN_EQUAL_SIGN', true]]],
    ['WITH clause', [
      ['Place elements on', 'WITH_EL_LINE', -1, PLACE], ['Wrap subqueries', 'WITH_EL_WRAP', 1, WRAP.slice(0, 3)], ['Place comma', 'WITH_EL_COMMA', -1, choices(COMMON, ['Auto', 0], ['To begin', 1], ['In the middle', 3], ['To end', 2])], ['Align AS', 'WITH_ALIGN_AS', false]
    ]],
    ['SELECT clause', [
      ['Place elements on', 'SELECT_EL_LINE', -1, PLACE], ['Wrap elements', 'SELECT_EL_WRAP', 1, WRAP], ['Place comma', 'SELECT_EL_COMMA', -1, OWN_COMMA], ['New line after ALL, DISTINCT', 'SELECT_NEW_LINE_AFTER_ALL_DISTINCT', false],
      ['Keep elements on one line if ≤', 'SELECT_KEEP_N_ITEMS_IN_LINE', 7, [0, 1, 2, 3, 4, 5, 6, 7].map(value => [String(value), value])], ['Use AS', 'SELECT_USE_AS_WORD', 0, choices(KEPT, ['Add always', 1], ['Remove', 2])], ['Align AS', 'SELECT_ALIGN_AS', true],
      ['Treat asterisk as a regular element', 'SELECT_ASTERISK_REGULAR', false]
    ]],
    ['FROM clause', [
      ['Place elements on', 'FROM_EL_LINE', -1, PLACE], ['Wrap elements', 'FROM_EL_WRAP', 1, WRAP], ['Place comma', 'FROM_EL_COMMA', -1, OWN_COMMA], ['Wrap the first JOIN', 'FROM_WRAP_JOIN_1', true], ['Wrap the next JOIN', 'FROM_WRAP_JOIN_2', true],
      ['Indent JOIN', 'FROM_INDENT_JOIN', true], ['Place JOIN in join-only queries under', 'FROM_ONLY_JOIN_INDENT', -1, choices(['Table (as usual)', -1], ['FROM indented', 1], ['FROM', 2])], ['Align joined tables', 'FROM_ALIGN_JOIN_TABLES', false],
      ['Align table aliases', 'FROM_ALIGN_ALIASES', false], ['Wrap ON/USING', 'FROM_WRAP_ON', false], ['Place ON/USING under', 'FROM_PLACE_ON', 20, choices(['JOIN', 10], ['JOIN indented', 11], ['JOIN continuously indented', 12], ['Table', 20], ['Table indented', 21])]
    ]],
    ['WHERE and HAVING clauses', [['Place elements on', 'WHERE_EL_LINE', -1, PLACE], ['Wrap elements', 'WHERE_EL_WRAP', 1, WRAP], ['Place top-level AND/OR', 'WHERE_EL_BOUND', 1, COMMA]]],
    ['GROUP BY and ORDER BY clauses', [['Place elements on', 'ORDER_EL_LINE', -1, PLACE], ['Wrap elements', 'ORDER_EL_WRAP', 3, WRAP], ['Place comma', 'ORDER_EL_COMMA', -1, OWN_COMMA], ['Align ASC/DESC', 'ORDER_ALIGN_ASC_DESC', false]]],
    ['Subquery', [
      ['Place the opening parenthesis', 'SUBQUERY_OPENING', 0, OPENING], ['Place subquery', 'SUBQUERY_CONTENT', 0, CONTENT], ['Place the closing parenthesis', 'SUBQUERY_CLOSING', 0, CLOSING], ['Space after keyword', 'SUBQUERY_PAR_SPACE_BEFORE', 0, YES_NO],
      ['Spaces within parentheses', 'SUBQUERY_PAR_SPACE_INSIDE', false]
    ]]
  ],
  'DDL': [
    ['CREATE TABLE', [['Place the opening parenthesis', 'TABLE_OPENING', 3, OPENING], ['Place elements', 'TABLE_CONTENT', 4, CONTENT], ['Place the closing parenthesis', 'TABLE_CLOSING', 4, CLOSING], ['Collapse when short', 'TABLE_COLLAPSE', false]]],
    ['ALTER TABLE', [
      ['Wrap altering instructions', 'TABLE_ALTER_INSTRUCTION_WRAP', 1, YES_NO], ['Indent altering instructions', 'TABLE_ALTER_INSTRUCTION_INDENT', true], ['Align altering instructions', 'TABLE_ALTER_INSTRUCTION_ALIGN', true],
      ['Wrap altered items', 'TABLE_ALTER_ITEM_WRAP', 0, YES_NO], ['Indent altered items', 'TABLE_ALTER_ITEM_INDENT', true], ['Align altered items', 'TABLE_ALTER_ITEM_ALIGN', true]
    ]],
    ['CREATE or ALTER TABLE', [['Align types', 'TABLE_TYPES_ALIGN', true], ['Align defaults', 'TABLE_DEFAULTS_ALIGN', true], ['Align nullabilities', 'TABLE_NULLABILITIES_ALIGN', true]]],
    ['CONSTRAINT', [['Wrap CONSTRAINT', 'CONSTRAINT_WRAP_1', true], ['Wrap KEY/CHECK', 'CONSTRAINT_WRAP_2', false], ['Wrap REFERENCES', 'CONSTRAINT_WRAP_3', false], ['Wrap cascade and deferrability', 'CONSTRAINT_WRAP_4', false]]],
    ['CREATE SCHEMA', [['Indent content', 'CREATE_SCHEMA_CONTENT_INDENT', true], ['Minimum blank lines between declaration', 'CREATE_SCHEMA_BLANK_LINES_MIN', 1, LINES], ['Maximum blank lines between declaration', 'CREATE_SCHEMA_BLANK_LINES_MAX', 1, LINES]]],
    ['Views', [['Wrap AS', 'VIEW_WRAP_AS', false], ['Wrap the beginning of the query', 'VIEW_WRAP_QUERY', true], ['Indent query', 'VIEW_INDENT_QUERY', false]]],
    ['Postfix options', [['Wrap first option', 'POST_OPT_WRAP_1', false], ['Wrap next option', 'POST_OPT_WRAP_2', true], ['Indent options', 'POST_OPT_INDENT', true], ['Align options', 'POST_OPT_ALIGN', true]]]
  ],
  'Code': [
    ['Script', [['Wrap command-ending semicolon', 'SCRIPT_STMT_SEMICOLON_WRAP', 0, YES_NO], ['Add blank lines after commands', 'SCRIPT_STMT_FOLLOWS_BLANK_LINE', 0, YES_NO]]],
    ['Imperative Commands', [['Wrap every statement', 'IMP_COMMON_WRAP_EVERY_STATEMENT', false], ['Keep blank lines in code', 'IMP_COMMON_KEEP_BLANK_LINES_IN_CODE', 2, LINES]]],
    ['Declared variables', [['Wrap section', 'IMP_DECLARE_CONTENT_WRAP', true], ['Wrap variables', 'IMP_DECLARE_EL_WRAP', 0, WRAP], ['Align types', 'IMP_DECLARE_ALIGN_TYPE', true], ['Align assignments', 'IMP_DECLARE_ALIGN_EQ', true], ['Align expressions', 'IMP_DECLARE_ALIGN_DEFAULT', false]]],
    ['Routine arguments', [
      ['Place the opening parenthesis', 'ROUTINE_ARG_OPENING', 1, OPENING], ['Place elements', 'ROUTINE_ARG_CONTENT', 0, CONTENT], ['Place the closing parenthesis', 'ROUTINE_ARG_CLOSING', 0, CLOSING], ['Wrap elements', 'ROUTINE_ARG_WRAP', 3, WRAP], ['Place comma', 'ROUTINE_ARG_COMMA', 0, COMMA],
      ['Spaces within parentheses', 'ROUTINE_ARG_SPACE_WITHIN_PARENTHESES', false], ['Align types', 'ROUTINE_ARG_ALIGN_TYPES', false]
    ]],
    ['Routine statement', [
      ['Wrap AS', 'ROUTINE_AS_WRAP', false], ['Wrap opening $$', 'ROUTINE_PG_L_QUOTE_WRAP_BEFORE', true], ['Wrap the content after opening $$', 'ROUTINE_PG_L_QUOTE_WRAP_AFTER', true], ['Wrap before closing $$', 'ROUTINE_PG_R_QUOTE_WRAP_BEFORE', true],
      ['Wrap options after closing $$', 'ROUTINE_PG_R_QUOTE_WRAP_AFTER', false]
    ]],
    ['IF … THEN … ELSE', [
      ['Wrap THEN', 'IMP_IF_THEN_WRAP_THEN', false], ['Wrap ELSE', 'IMP_IF_THEN_WRAP_ELSE', true], ['Wrap inner code', 'IMP_IF_THEN_WRAP_INNER', true], ['Indent THEN and ELSE', 'IMP_IF_THEN_INDENT_THEN_ELSE', false], ['Indent END IF', 'IMP_IF_THEN_INDENT_END', false],
      ['Collapse when short', 'IMP_IF_THEN_COLLAPSE', true]
    ]],
    ['Loops', [['Wrap LOOP', 'IMP_LOOP_LOOP_WRAP', true], ['Indent LOOP', 'IMP_LOOP_LOOP_INDENT', true], ['Indent END LOOP', 'IMP_LOOP_END_INDENT', false], ['Collapse when short', 'IMP_LOOP_COLLAPSE', false]]]
  ],
  'Expressions': [
    ['Cortege', [
      ['Add space before `(`', 'CORTEGE_SPACE_BEFORE_L_PAREN', true], ['Space within parentheses', 'CORTEGE_SPACE_WITHIN_PARENTHESES', false], ['Place comma to begin', 'CORTEGE_COMMA_1ST', false], ['Space before comma', 'CORTEGE_SPACE_BEFORE_COMMA', false],
      ['Space after comma', 'CORTEGE_SPACE_AFTER_COMMA', true]
    ]],
    ['Binary expression', [['Use spaces around operators', 'EXPR_SPACE_AROUND_OPERATOR', 1, YES_NO], ['Align operands in binary expressions', 'EXPR_BINARY_OP_ALIGN', true], ['Space within parenthesized sub-expressions', 'EXPR_SPACE_WITHIN_PARENTHESES', false]]],
    ['Function or procedure call', [['Space within parentheses', 'EXPR_CALL_SPACE_INSIDE_PARENTHESES', false], ['Space before comma', 'EXPR_CALL_SPACE_BEFORE_COMMA', false], ['Space after comma', 'EXPR_CALL_SPACE_AFTER_COMMA', true]]],
    ['CASE clause', [
      ['Wrap WHEN', 'EXPR_CASE_WHEN_WRAP', true], ['Indent WHEN if wrapped', 'EXPR_CASE_WHEN_INDENT', true], ['Wrap THEN', 'EXPR_CASE_THEN_WRAP', false], ['Align THEN', 'EXPR_CASE_THEN_ALIGN', false], ['Align ELSE under THEN when THEN aligned', 'EXPR_CASE_ELSE_ALIGN_THEN', false],
      ['Align END', 'EXPR_CASE_END', 0, choices(KEPT, ['Align with CASE', 1], ['Align with WHEN', 2], ['To end', 3])], ['Keep new line after THEN, ELSE', 'EXPR_CASE_KEEP_NL_AFTER_THEN', false], ['Collapse short clause', 'EXPR_CASE_COLLAPSE', true]
    ]]
  ],
  'Wrapping': [['Keep when reformatting', [['Line breaks', 'common.KEEP_LINE_BREAKS', true], ['Comment at first column', 'common.KEEP_FIRST_COLUMN_COMMENT', true]]]]
};
/** The rows of the page that the original has, but that change nothing in it, whatever the other settings are. */
const WITHOUT_EFFECT = new Set(['ORIGINAL_CASE', 'ALIAS_CASE', 'QUERY_TRUE_INDENT', 'TABLE_ALTER_INSTRUCTION_ALIGN', 'TABLE_ALTER_ITEM_ALIGN', 'CORTEGE_COMMA_1ST', 'EXPR_CASE_KEEP_NL_AFTER_THEN']);

const ROWS = Object.values(PAGE).flatMap(groups => groups.flatMap(([, rows]) => rows));
/** Every field with its usual value: the rows of the page, and what the other pages say of the blanks. */
const DEFAULTS = Object.freeze({ ...Object.fromEntries(ROWS.map(([, field, usual]) => [field, usual])), DISABLE_FORMATTING: false, 'indent.INDENT_SIZE': 4, 'indent.TAB_SIZE': 4, 'indent.USE_TAB_CHARACTER': false });

/** The settings of one layout. A value of another type than the usual one is not taken. What the engine and the builder need of them is added: step, keepsBreaks, keepsFirstColumn, inset. indent: { size, tabSize, useTabs } of the editor, which the fields indent.… of the options go before. */
function styleOf(options, indent) {
  const style = { ...DEFAULTS }; if (indent) for (const [name, field] of [['size', 'indent.INDENT_SIZE'], ['tabSize', 'indent.TAB_SIZE'], ['useTabs', 'indent.USE_TAB_CHARACTER']]) if (typeof indent[name] === typeof DEFAULTS[field]) style[field] = indent[name]; for (const [field, value] of Object.entries(options ?? {})) if (typeof value === typeof DEFAULTS[field] && (typeof value === 'boolean' || Number.isInteger(value))) style[field] = value;
  const size = Math.min(32, Math.max(1, style['indent.TAB_SIZE'])); style.step = Math.min(32, Math.max(0, style['indent.INDENT_SIZE'])); style.keepsBreaks = style['common.KEEP_LINE_BREAKS']; style.keepsFirstColumn = style['common.KEEP_FIRST_COLUMN_COMMENT'];
  /** The blanks at the beginning of a line, of which tabs may stand for the first ones. */
  style.inset = style['indent.USE_TAB_CHARACTER'] ? (blanks, indent = blanks) => '\t'.repeat(Math.floor(indent / size)) + ' '.repeat(blanks - indent + indent % size) : blanks => ' '.repeat(blanks); return style;
}

module.exports = { DEFAULTS, PAGE, ROWS, WITHOUT_EFFECT, styleOf };
