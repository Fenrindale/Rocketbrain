'use strict';

const { readCodeStyle, usual } = require('./code-style');

// The settings of Editor > Code Style > Java as options of the formatter in the Java engine. It lays out what the engine's own fixes and refactorings write, what is typed where the editor asks it
// to, and whole files where the layout of our own cannot run (java-layout-vscode.js). Eclipse has another set of options, so this is as near as they come. docs/desktop-05030-java-layout.md

const PLACES = ['end_of_line', 'next_line', 'next_line_shifted', 'next_line', 'next_line_on_wrap'];
/** How the parts of a list wrap: where the margin asks for it, each of them then, each of them always. Below the first one, or not. What never wraps would lose the line breaks that somebody made. */
const wrapped = (how, isBelow, isKept) => ({ 0: isKept || isBelow ? 16 : 0, 1: 16, 5: 48, 2: 49 }[how] + (isBelow ? 2 : 0));
/** The margin of the engine is one for everything, so it stays out of the way while none of the common lists wraps there. These two do with the usual settings. */
const WIDEST = 9999, RARE = new Set(['RECORD_COMPONENTS_WRAP', 'MULTI_CATCH_TYPES_WRAP']);

/** { name: value } of org.eclipse.jdt.core.formatter for a style that has every field that differs from the usual one. */
function engineCodeStyle(given) {
  const style = { ...usual, ...readCodeStyle(given) }, options = {}, asked = [], set = (value, ...names) => { for (const name of names) options[name] = String(value); };
  const spaces = (field, ...names) => set(style[field] ? 'insert' : 'do not insert', ...names.map(name => `insert_space_${name}`)), breaks = (field, ...names) => set(style[field] ? 'insert' : 'do not insert', ...names.map(name => `insert_new_line_${name}`));
  const braces = (field, ...names) => set(PLACES[style[field] - 1], ...names.map(name => `brace_position_for_${name}`)), wraps = (field, align, ...names) => { if (!RARE.has(field)) asked.push(style[field]); set(wrapped(style[field], align && style[align], style.KEEP_LINE_BREAKS), ...names.map(name => `alignment_for_${name}`)); };
  const within = (field, ...names) => spaces(field, ...names.flatMap(name => [`after_opening_paren_in_${name}`, `before_closing_paren_in_${name}`])), around = (field, name) => spaces(field, `before_${name}`, `after_${name}`);
  const oneLine = (field, ...names) => set(style[field] ? 'one_line_preserve' : 'one_line_never', ...names.map(name => `keep_${name}_on_one_line`));

  // Indents. A continuation is counted in indents there.
  set(style.USE_TAB_CHARACTER ? 'tab' : 'space', 'tabulation.char'); set(style.USE_TAB_CHARACTER ? style.TAB_SIZE : style.INDENT_SIZE, 'tabulation.size'); set(style.INDENT_SIZE, 'indentation.size');
  set(Math.max(1, Math.round(style.CONTINUATION_INDENT_SIZE / Math.max(1, style.INDENT_SIZE))), 'continuation_indentation', 'continuation_indentation_for_array_initializer');
  set(style.KEEP_INDENTS_ON_EMPTY_LINES, 'indent_empty_lines'); set(style.INDENT_CASE_FROM_SWITCH, 'indent_switchstatements_compare_to_switch'); set(!style.DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS, 'indent_body_declarations_compare_to_type_header');

  // Braces, and what stands behind them.
  braces('CLASS_BRACE_STYLE', 'type_declaration', 'anonymous_type_declaration', 'enum_declaration', 'enum_constant', 'record_declaration', 'annotation_type_declaration');
  braces('METHOD_BRACE_STYLE', 'method_declaration', 'constructor_declaration', 'record_constructor'); braces('LAMBDA_BRACE_STYLE', 'lambda_body'); braces('BRACE_STYLE', 'block', 'block_in_case', 'switch');
  breaks('ELSE_ON_NEW_LINE', 'before_else_in_if_statement'); breaks('CATCH_ON_NEW_LINE', 'before_catch_in_try_statement'); breaks('FINALLY_ON_NEW_LINE', 'before_finally_in_try_statement'); breaks('WHILE_ON_NEW_LINE', 'before_while_in_do_statement'); set(style.SPECIAL_ELSE_IF_TREATMENT, 'compact_else_if');
  oneLine('KEEP_SIMPLE_METHODS_IN_ONE_LINE', 'method_body', 'record_constructor'); oneLine('KEEP_SIMPLE_CLASSES_IN_ONE_LINE', 'type_declaration', 'anonymous_type_declaration', 'enum_declaration', 'enum_constant_declaration', 'record_declaration', 'annotation_declaration');
  oneLine('KEEP_SIMPLE_LAMBDAS_IN_ONE_LINE', 'lambda_body_block'); oneLine('KEEP_SIMPLE_BLOCKS_IN_ONE_LINE', 'if_then_body_block', 'loop_body_block'); set(style.KEEP_CONTROL_STATEMENT_IN_ONE_LINE, 'keep_then_statement_on_same_line');

  // Blanks.
  spaces('SPACE_BEFORE_METHOD_PARENTHESES', 'before_opening_paren_in_method_declaration', 'before_opening_paren_in_constructor_declaration'); spaces('SPACE_BEFORE_METHOD_CALL_PARENTHESES', 'before_opening_paren_in_method_invocation');
  for (const word of ['if', 'for', 'while', 'switch', 'try', 'catch', 'synchronized']) { spaces(`SPACE_BEFORE_${word.toUpperCase()}_PARENTHESES`, `before_opening_paren_in_${word}`); within(`SPACE_WITHIN_${word.toUpperCase()}_PARENTHESES`, word); }
  spaces('SPACE_BEFORE_ANOTATION_PARAMETER_LIST', 'before_opening_paren_in_annotation'); within('SPACE_WITHIN_ANNOTATION_PARENTHESES', 'annotation'); within('SPACE_WITHIN_PARENTHESES', 'parenthesized_expression'); within('SPACE_WITHIN_CAST_PARENTHESES', 'cast');
  within('SPACE_WITHIN_METHOD_PARENTHESES', 'method_declaration', 'constructor_declaration'); spaces('SPACE_WITHIN_EMPTY_METHOD_PARENTHESES', 'between_empty_parens_in_method_declaration', 'between_empty_parens_in_constructor_declaration');
  within('SPACE_WITHIN_METHOD_CALL_PARENTHESES', 'method_invocation'); spaces('SPACE_WITHIN_EMPTY_METHOD_CALL_PARENTHESES', 'between_empty_parens_in_method_invocation'); within('SPACE_WITHIN_RECORD_HEADER', 'record_declaration');
  for (const [field, name] of [['ASSIGNMENT', 'assignment_operator'], ['LOGICAL', 'logical_operator'], ['BITWISE', 'bitwise_operator'], ['ADDITIVE', 'additive_operator'], ['MULTIPLICATIVE', 'multiplicative_operator'], ['SHIFT', 'shift_operator'], ['RELATIONAL', 'relational_operator']]) around(`SPACE_AROUND_${field}_OPERATORS`, name);
  spaces('SPACE_AROUND_ADDITIVE_OPERATORS', 'before_string_concatenation', 'after_string_concatenation'); around('SPACE_AROUND_LAMBDA_ARROW', 'lambda_arrow'); spaces('SPACE_AROUND_UNARY_OPERATOR', 'before_unary_operator', 'after_unary_operator', 'before_prefix_operator', 'after_prefix_operator');
  spaces('SPACE_BEFORE_CLASS_LBRACE', ...['type_declaration', 'anonymous_type_declaration', 'enum_declaration', 'enum_constant', 'record_declaration', 'annotation_type_declaration'].map(name => `before_opening_brace_in_${name}`)); spaces('SPACE_BEFORE_METHOD_LBRACE', ...['method_declaration', 'constructor_declaration', 'record_constructor'].map(name => `before_opening_brace_in_${name}`));
  spaces('SPACE_BEFORE_IF_LBRACE', 'before_opening_brace_in_block'); spaces('SPACE_BEFORE_SWITCH_LBRACE', 'before_opening_brace_in_switch'); spaces('SPACE_BEFORE_ARRAY_INITIALIZER_LBRACE', 'before_opening_brace_in_array_initializer'); spaces('SPACE_WITHIN_ARRAY_INITIALIZER_BRACES', 'after_opening_brace_in_array_initializer', 'before_closing_brace_in_array_initializer');
  spaces('SPACE_WITHIN_EMPTY_ARRAY_INITIALIZER_BRACES', 'between_empty_braces_in_array_initializer'); spaces('SPACE_WITHIN_BRACKETS', 'after_opening_bracket_in_array_reference', 'before_closing_bracket_in_array_reference', 'after_opening_bracket_in_array_allocation_expression', 'before_closing_bracket_in_array_allocation_expression');
  spaces('SPACES_WITHIN_ANGLE_BRACKETS', ...['type_arguments', 'type_parameters', 'parameterized_type_reference'].flatMap(name => [`after_opening_angle_bracket_in_${name}`, `before_closing_angle_bracket_in_${name}`]));
  const lists = ['allocation_expression', 'annotation', 'array_initializer', 'constructor_declaration_parameters', 'constructor_declaration_throws', 'enum_constant_arguments', 'enum_declarations', 'explicitconstructorcall_arguments', 'for_increments', 'for_inits', 'method_declaration_parameters',
    'method_declaration_throws', 'method_invocation_arguments', 'multiple_field_declarations', 'multiple_local_declarations', 'record_components', 'superinterfaces', 'switch_case_expressions'];
  spaces('SPACE_BEFORE_COMMA', ...lists.map(name => `before_comma_in_${name}`)); spaces('SPACE_AFTER_COMMA', ...lists.map(name => `after_comma_in_${name}`)); spaces('SPACE_AFTER_COMMA_IN_TYPE_ARGUMENTS', 'after_comma_in_type_arguments', 'after_comma_in_parameterized_type_reference', 'after_comma_in_type_parameters');
  spaces('SPACE_BEFORE_SEMICOLON', 'before_semicolon_in_for', 'before_semicolon_in_try_resources'); spaces('SPACE_AFTER_SEMICOLON', 'after_semicolon_in_for', 'after_semicolon_in_try_resources'); spaces('SPACE_AFTER_TYPE_CAST', 'after_closing_paren_in_cast');
  for (const [field, name] of [['QUEST', 'question_in_conditional'], ['COLON', 'colon_in_conditional']]) { spaces(`SPACE_BEFORE_${field}`, `before_${name}`); spaces(`SPACE_AFTER_${field}`, `after_${name}`); } spaces('SPACE_BEFORE_COLON_IN_FOREACH', 'before_colon_in_for');

  // The margin and what wraps there. Lines that were broken by hand stay unless the page says otherwise.
  const margin = Math.max(20, style.RIGHT_MARGIN); set(margin, 'comment.line_length'); set(!style.KEEP_LINE_BREAKS, 'join_wrapped_lines'); set(false, 'join_lines_in_comments', 'comment.count_line_length_from_starting_position');
  wraps('METHOD_PARAMETERS_WRAP', 'ALIGN_MULTILINE_PARAMETERS', 'parameters_in_method_declaration', 'parameters_in_constructor_declaration'); wraps('RECORD_COMPONENTS_WRAP', 'ALIGN_MULTILINE_RECORDS', 'record_components');
  wraps('CALL_PARAMETERS_WRAP', 'ALIGN_MULTILINE_PARAMETERS_IN_CALLS', ...['method_invocation', 'allocation_expression', 'explicit_constructor_call', 'enum_constant', 'qualified_allocation_expression'].map(name => `arguments_in_${name}`)); wraps('METHOD_CALL_CHAIN_WRAP', 'ALIGN_MULTILINE_CHAINED_METHODS', 'selector_in_method_invocation');
  wraps('EXTENDS_LIST_WRAP', 'ALIGN_MULTILINE_EXTENDS_LIST', 'superinterfaces_in_type_declaration', 'superinterfaces_in_enum_declaration', 'superinterfaces_in_record_declaration', 'permitted_types_in_type_declaration'); wraps('EXTENDS_KEYWORD_WRAP', undefined, 'superclass_in_type_declaration');
  wraps('THROWS_LIST_WRAP', 'ALIGN_MULTILINE_THROWS_LIST', 'throws_clause_in_method_declaration', 'throws_clause_in_constructor_declaration'); wraps('BINARY_OPERATION_WRAP', 'ALIGN_MULTILINE_BINARY_OPERATION', ...['additive', 'bitwise', 'logical', 'multiplicative', 'relational', 'shift'].map(name => `${name}_operator`), 'string_concatenation');
  set(style.BINARY_OPERATION_SIGN_ON_NEXT_LINE, ...['additive_operator', 'bitwise_operator', 'logical_operator', 'multiplicative_operator', 'relational_operator', 'shift_operator', 'string_concatenation'].map(name => `wrap_before_${name}`));
  wraps('TERNARY_OPERATION_WRAP', 'ALIGN_MULTILINE_TERNARY_OPERATION', 'conditional_expression'); set(style.TERNARY_OPERATION_SIGNS_ON_NEXT_LINE, 'wrap_before_conditional_operator'); wraps('ASSIGNMENT_WRAP', 'ALIGN_MULTILINE_ASSIGNMENT', 'assignment'); set(style.PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE, 'wrap_before_assignment_operator');
  wraps('ARRAY_INITIALIZER_WRAP', 'ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION', 'expressions_in_array_initializer'); wraps('ENUM_CONSTANTS_WRAP', undefined, 'enum_constants'); wraps('RESOURCE_LIST_WRAP', 'ALIGN_MULTILINE_RESOURCES', 'resources_in_try'); wraps('MULTI_CATCH_TYPES_WRAP', 'ALIGN_TYPES_IN_MULTI_CATCH', 'union_type_in_multicatch');
  wraps('FOR_STATEMENT_WRAP', 'ALIGN_MULTILINE_FOR', 'expressions_in_for_loop_header'); wraps('ANNOTATION_PARAMETER_WRAP', 'ALIGN_MULTILINE_ANNOTATION_PARAMETERS', 'arguments_in_annotation');
  set(asked.some(how => how === 1 || how === 5) ? margin : WIDEST, 'lineSplit'); set(false, 'wrap_outer_expressions_when_nested');
  // Both parentheses of a list that wraps on lines of their own, or none: one of them alone isn't known there. The names are written as Eclipse has them.
  for (const [left, right, name] of [['METHOD_PARAMETERS_LPAREN_ON_NEXT_LINE', 'METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE', 'method_delcaration'], ['CALL_PARAMETERS_LPAREN_ON_NEXT_LINE', 'CALL_PARAMETERS_RPAREN_ON_NEXT_LINE', 'method_invocation'], ['NEW_LINE_AFTER_LPAREN_IN_RECORD_HEADER', 'RPAREN_ON_NEW_LINE_IN_RECORD_HEADER', 'record_declaration'],
    ['FOR_STATEMENT_LPAREN_ON_NEXT_LINE', 'FOR_STATEMENT_RPAREN_ON_NEXT_LINE', 'for_statment'], ['RESOURCE_LIST_LPAREN_ON_NEXT_LINE', 'RESOURCE_LIST_RPAREN_ON_NEXT_LINE', 'try_clause'], ['NEW_LINE_AFTER_LPAREN_IN_ANNOTATION', 'RPAREN_ON_NEW_LINE_IN_ANNOTATION', 'annotation']]) set(style[left] && style[right] ? 'separate_lines_if_wrapped' : 'common_lines', `parentheses_positions_in_${name}`);
  set(style.ALIGN_GROUP_FIELD_DECLARATIONS, 'align_type_members_on_columns'); set(style.ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS, 'align_variable_declarations_on_columns'); set(style.ALIGN_CONSECUTIVE_ASSIGNMENTS, 'align_assignment_statements_on_columns');
  for (const [field, ...names] of [['CLASS_ANNOTATION_WRAP', 'type'], ['METHOD_ANNOTATION_WRAP', 'method'], ['FIELD_ANNOTATION_WRAP', 'field'], ['PARAMETER_ANNOTATION_WRAP', 'parameter'], ['VARIABLE_ANNOTATION_WRAP', 'local_variable'], ['ENUM_FIELD_ANNOTATION_WRAP', 'enum_constant']]) set(style[field] === 2 ? 'insert' : 'do not insert', ...names.map(name => `insert_new_line_after_annotation_on_${name}`));

  // Blank lines.
  set(style.KEEP_BLANK_LINES_IN_CODE, 'number_of_empty_lines_to_preserve'); set(style.BLANK_LINES_BEFORE_PACKAGE, 'blank_lines_before_package'); set(style.BLANK_LINES_AFTER_PACKAGE, 'blank_lines_after_package'); set(style.BLANK_LINES_BEFORE_IMPORTS, 'blank_lines_before_imports'); set(style.BLANK_LINES_AFTER_IMPORTS, 'blank_lines_after_imports');
  set(style.BLANK_LINES_AROUND_CLASS, 'blank_lines_between_type_declarations', 'blank_lines_before_member_type'); set(style.BLANK_LINES_AROUND_METHOD, 'blank_lines_before_method'); set(style.BLANK_LINES_AROUND_FIELD, 'blank_lines_before_field'); set(style.BLANK_LINES_AFTER_CLASS_HEADER, 'blank_lines_before_first_class_body_declaration');
  set(style.BLANK_LINES_BEFORE_CLASS_END, 'blank_lines_after_last_class_body_declaration'); set(style.BLANK_LINES_BEFORE_METHOD_BODY, 'number_of_blank_lines_at_beginning_of_method_body');

  // Comments.
  set(style.ENABLE_JAVADOC_FORMATTING, 'comment.format_javadoc_comments'); set(false, 'comment.format_line_comments', 'comment.format_block_comments', 'comment.clear_blank_lines_in_javadoc_comment', 'comment.indent_root_tags', 'comment.format_header', 'comment.format_source_code');
  set(style.JD_ADD_BLANK_AFTER_DESCRIPTION ? 'insert' : 'do not insert', 'comment.insert_new_line_before_root_tags'); set(style.JD_PARAM_DESCRIPTION_ON_NEW_LINE ? 'insert' : 'do not insert', 'comment.insert_new_line_for_parameter'); set(style.JD_ALIGN_PARAM_COMMENTS, 'comment.align_tags_descriptions_grouped');
  return options;
}

module.exports = { engineCodeStyle };
