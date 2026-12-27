'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { CHOICES, SECTION, byField, usual } = require('../src/java/code-style');
const { editorConfigStyle, fieldOf, nameOf, schemeStyle } = require('../src/java/code-style-files');
const { editorConfig } = require('../src/java/editorconfig');

// The settings of Java that files of a project bring along: .editorconfig with the names of IntelliJ IDEA, and its schemes.

test('every field has one name of its own in .editorconfig', () => {
  assert.equal(fieldOf.size, byField.size + 2); for (const [name, field] of fieldOf) { assert.equal(nameOf(field), name); assert.match(name, /^[a-z][a-z0-9_]*$/u); }
  for (const [field, name] of Object.entries({ BRACE_STYLE: 'block_brace_style', CLASS_BRACE_STYLE: 'class_brace_style', SPACE_WITHIN_IF_PARENTHESES: 'spaces_within_if_parentheses', SPACE_AROUND_ASSIGNMENT_OPERATORS: 'spaces_around_assignment_operators', SPACE_BEFORE_IF_LBRACE: 'space_before_if_left_brace',
    METHOD_PARAMETERS_LPAREN_ON_NEXT_LINE: 'method_parameters_new_line_after_left_paren', METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE: 'method_parameters_right_paren_on_new_line', KEEP_BLANK_LINES_BEFORE_RBRACE: 'keep_blank_lines_before_right_brace', JD_ALIGN_PARAM_COMMENTS: 'doc_align_param_comments',
    ENABLE_JAVADOC_FORMATTING: 'doc_enable_formatting', IMPORT_LAYOUT_TABLE: 'imports_layout', CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 'class_count_to_use_import_on_demand', INDENT_CASE_FROM_SWITCH: 'indent_case_from_switch' })) assert.equal(nameOf(field), name, field);
});

test('.editorconfig: the words of the choices, numbers and boxes', () => {
  const words = { ij_java_method_parameters_wrap: 'on_every_item', ij_java_extends_keyword_wrap: 'on_every_item', ij_java_call_parameters_wrap: 'split_into_lines', ij_java_binary_operation_wrap: 'normal', ij_java_class_brace_style: 'next_line_if_wrapped', ij_java_if_brace_force: 'if_multiline',
    ij_java_keep_blank_lines_in_code: '1', ij_java_space_before_colon: 'FALSE', ij_java_block_brace_style: 'Next_Line', ij_java_class_names_in_javadoc: '3', ij_java_blank_lines_after_imports: '-2', ij_java_no_such_name: 'true', ij_java_wrap_long_lines: 'true' };
  const found = editorConfigStyle(words); assert.deepEqual({ ...found, WRAP_LONG_LINES: undefined }, { METHOD_PARAMETERS_WRAP: 5, EXTENDS_KEYWORD_WRAP: 1, CALL_PARAMETERS_WRAP: 2, BINARY_OPERATION_WRAP: 1, CLASS_BRACE_STYLE: 5, IF_BRACE_FORCE: 1, KEEP_BLANK_LINES_IN_CODE: 1, SPACE_BEFORE_COLON: false, CLASS_NAMES_IN_JAVADOC: 3, WRAP_LONG_LINES: undefined });
  assert.equal(byField.get('METHOD_PARAMETERS_WRAP').choices, CHOICES.wrap);
  assert.deepEqual(editorConfigStyle({ ij_space_before_comma: 'true', ij_java_space_before_comma: 'false', ij_any_space_after_comma: 'false' }), { SPACE_BEFORE_COMMA: false, SPACE_AFTER_COMMA: false });
});

test('.editorconfig: indents and the margin', () => {
  const of = (settings, how) => editorConfigStyle(settings, how);
  assert.deepEqual(of({ indent_size: '2' }), { INDENT_SIZE: 2, TAB_SIZE: 2, CONTINUATION_INDENT_SIZE: 2 }); assert.deepEqual(of({ tab_width: '3' }), { TAB_SIZE: 3 });
  assert.deepEqual(of({ indent_style: 'tab' }, { tabSize: 8 }), { USE_TAB_CHARACTER: true, INDENT_SIZE: 8, TAB_SIZE: 8, CONTINUATION_INDENT_SIZE: 8 }); assert.deepEqual(of({ indent_style: 'tab', indent_size: '2', tab_width: '6' }), { USE_TAB_CHARACTER: true, INDENT_SIZE: 6, TAB_SIZE: 6, CONTINUATION_INDENT_SIZE: 6 });
  assert.deepEqual(of({ indent_style: 'space', indent_size: 'tab', tab_width: '5' }), { USE_TAB_CHARACTER: false, INDENT_SIZE: 5, TAB_SIZE: 5, CONTINUATION_INDENT_SIZE: 5 }); assert.deepEqual(of({ indent_size: '2', ij_continuation_indent_size: '6' }), { INDENT_SIZE: 2, TAB_SIZE: 2, CONTINUATION_INDENT_SIZE: 6 });
  assert.deepEqual(of({ max_line_length: 'off' }), { RIGHT_MARGIN: 1000 }); assert.deepEqual(of({ max_line_length: '90', ij_java_right_margin: '70' }), { RIGHT_MARGIN: 90 }); assert.deepEqual(of({ max_line_length: 'wide', indent_size: 'big' }), {});
});

test('.editorconfig: the tables of the imports', () => {
  const of = text => editorConfigStyle({ ij_java_imports_layout: text }).IMPORT_LAYOUT_TABLE; assert.equal(of('*,|,javax.**,|,$*'), 'module *|*||javax.**||static *'); assert.equal(of('$*,|,@*,*'), 'static *||module *|*');
  assert.equal(editorConfigStyle({ ij_java_packages_to_use_import_on_demand: 'java.awt.*,$org.junit.**' }).PACKAGES_TO_USE_IMPORT_ON_DEMAND, 'java.awt.*|static org.junit.**');
});

test('.editorconfig is read with the names of IntelliJ IDEA beside the usual ones, nearer files and later sections first', t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-java-names-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, '.editorconfig'), 'root = true\n[*]\nIndent_Size = 3 ; three\nmax_line_length = 90 # margin\nij_java_block_brace_style = next_line\n[*.java]\nij_java_imports_layout = *,|,$*\nij_java_space_before_comma = true\n[*.{kt,kts}]\nij_java_space_after_comma = false\n');
  fs.writeFileSync(path.join(root, 'src/.editorconfig'), '[*.java]\nij_java_space_before_comma = unset\nindent_style = space\n');
  const found = editorConfig(path.join(root, 'src/A.java'), root); assert.equal(found.settings.indent_size, '3'); assert.equal(found.settings.indent_style, 'space');
  assert.deepEqual({ ...found.own }, { max_line_length: '90', ij_java_block_brace_style: 'next_line', ij_java_imports_layout: '*,|,$*' }); assert.deepEqual(editorConfigStyle({ ...found.own, ...found.settings }), { RIGHT_MARGIN: 90, USE_TAB_CHARACTER: false, INDENT_SIZE: 3, TAB_SIZE: 3, CONTINUATION_INDENT_SIZE: 3, BRACE_STYLE: 2, IMPORT_LAYOUT_TABLE: 'module *|*||static *' });
});

const scheme = (inner, head = 'version="173"') => `<code_scheme name="Own" ${head}>${inner}</code_scheme>`;
test('a scheme: the settings of Java from its two parts, and none of another language', () => {
  const text = scheme(`<option name="RIGHT_MARGIN" value="100"/><option name="SPACE_BEFORE_COMMA" value="true"/>
    <JavaCodeStyleSettings><option name="CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND" value="9"/><option name="JD_P_AT_EMPTY_LINES" value="false"/><option name="REPEAT_SYNCHRONIZED" value="true"/>
      <option name="IMPORT_LAYOUT_TABLE"><value><package name="java" withSubpackages="true" static="false"/><emptyLine/><package name="" withSubpackages="true" static="false"/><emptyLine/><package name="" withSubpackages="true" static="true"/></value></option>
      <option name="PACKAGES_TO_USE_IMPORT_ON_DEMAND"><value><package name="java.awt" withSubpackages="false" static="false"/></value></option></JavaCodeStyleSettings>
    <JetCodeStyleSettings><option name="CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND" value="4"/></JetCodeStyleSettings>
    <codeStyleSettings language="kotlin"><option name="BRACE_STYLE" value="3"/></codeStyleSettings>
    <codeStyleSettings language="JAVA"><option name="BRACE_STYLE" value="2"/><option name="METHOD_PARAMETERS_WRAP" value="4"/><option name="THROWS_KEYWORD_WRAP" value="5"/><option name="KEEP_LINE_BREAKS" value="false"/><option name="NEW_ONE" value="1"/>
      <indentOptions><option name="INDENT_SIZE" value="2"/><option name="CONTINUATION_INDENT_SIZE" value="4"/><option name="USE_TAB_CHARACTER" value="true"/></indentOptions><arrangement><rules><rule/></rules></arrangement></codeStyleSettings>`);
  assert.deepEqual(schemeStyle(text), { style: { RIGHT_MARGIN: 100, CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 9, JD_P_AT_EMPTY_LINES: false, IMPORT_LAYOUT_TABLE: 'module *|java.**||*||static *', PACKAGES_TO_USE_IMPORT_ON_DEMAND: 'java.awt.*', BRACE_STYLE: 2, METHOD_PARAMETERS_WRAP: 5, THROWS_KEYWORD_WRAP: 1, KEEP_LINE_BREAKS: false,
    CONTINUATION_INDENT_SIZE: 4 }, indents: { USE_TAB_CHARACTER: true, INDENT_SIZE: 2 } });
  // The settings of a project stand in a component.
  assert.deepEqual(schemeStyle(`<component name="ProjectCodeStyleConfiguration">${scheme('<codeStyleSettings language="JAVA"><option name="RIGHT_MARGIN" value="80"/></codeStyleSettings><option name="RIGHT_MARGIN" value="100"/>')}</component>`), { style: { RIGHT_MARGIN: 80 }, indents: {} });
  assert.deepEqual(schemeStyle(scheme('')), { style: {}, indents: {} });
});

test('a scheme of before the versions has the imports outside, and what is no scheme is told', () => {
  const text = scheme('<option name="CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND" value="50"/><option name="IMPORT_LAYOUT_TABLE"><value><package name="" withSubpackages="true" static="false"/></value></option><option name="BRACE_STYLE" value="2"/>', '');
  assert.deepEqual(schemeStyle(text).style, { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 50, IMPORT_LAYOUT_TABLE: 'module *|static *|*' }); assert.deepEqual(schemeStyle(text.replace('<code_scheme ', '<code_scheme version="173" ')).style, {});
  assert.throws(() => schemeStyle('<project/>'), /no code style/u); assert.throws(() => schemeStyle('<component name="x"/>'), /no code style/u); assert.throws(() => schemeStyle('<!DOCTYPE a><code_scheme/>'), /document type/u); assert.throws(() => schemeStyle('<code_scheme>'), /not well formed/u);
});

test('a scheme older than 173 has some fields of Java at its top, and only those there count', () => {
  const top = '<option name="ENABLE_JAVADOC_FORMATTING" value="false" /><option name="JD_LEADING_ASTERISKS_ARE_ENABLED" value="false" /><option name="INSERT_INNER_CLASS_IMPORTS" value="true" /><option name="JD_P_AT_EMPTY_LINES" value="false" /><option name="IF_BRACE_FORCE" value="3" />';
  const own = '<JavaCodeStyleSettings><option name="ENABLE_JAVADOC_FORMATTING" value="true" /><option name="CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND" value="50" /><option name="JD_KEEP_EMPTY_RETURN" value="false" /><option name="IMPORT_LAYOUT_TABLE"><value><package name="" withSubpackages="true" static="false" /></value></option></JavaCodeStyleSettings>';
  const moved = { ENABLE_JAVADOC_FORMATTING: false, JD_LEADING_ASTERISKS_ARE_ENABLED: false, INSERT_INNER_CLASS_IMPORTS: true };
  for (const head of ['', 'version="1"', 'version="172"']) {
    assert.deepEqual(schemeStyle(scheme(top, head)).style, moved, head); for (const both of [top + own, own + top]) assert.deepEqual(schemeStyle(scheme(both, head)).style, { ...moved, JD_KEEP_EMPTY_RETURN: false }, head);
  }
  for (const head of ['version="173"', 'version="999"', 'version="x"']) assert.deepEqual(schemeStyle(scheme(top, head)).style, {}, head);
});

test('the usual values are not told', () => { assert.deepEqual(schemeStyle(scheme(`<codeStyleSettings language="JAVA"><option name="BRACE_STYLE" value="${usual.BRACE_STYLE}"/><option name="RIGHT_MARGIN" value="-1"/></codeStyleSettings>`)), { style: {}, indents: {} }); });

test('each folder of a workspace has a code style of its own', () => {
  // Code OSS leaves settings of a folder aside whose scope isn't "resource" when several folders are open.
  const { properties } = [require('../package.json').contributes.configuration].flat().find(part => part.properties?.[SECTION]); assert.equal(properties[SECTION].scope, 'resource');
});
