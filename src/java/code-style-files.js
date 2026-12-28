'use strict';

const { CHOICES, byField, readCodeStyle, readTable, tableText, tables } = require('./code-style');

// The Java settings that files of a project have for its code style: the names of .editorconfig that begin with ij_, and the schemes of IntelliJ IDEA (.idea/codeStyles/Project.xml).
// Both become fields of rocketbrain.java.codeStyle. docs/desktop-05030-java-layout.md

const INDENTS = Object.freeze(['USE_TAB_CHARACTER', 'TAB_SIZE', 'INDENT_SIZE']), [LAYOUT, DEMAND] = ['IMPORT_LAYOUT_TABLE', 'PACKAGES_TO_USE_IMPORT_ON_DEMAND'];

// ----- .editorconfig
// Most names are those of the fields in small letters. These are not, beside the ones that a rule below tells.
const NAMES = {
  USE_TAB_CHARACTER: 'indent_style', TAB_SIZE: 'tab_width', RIGHT_MARGIN: 'max_line_length', BRACE_STYLE: 'block_brace_style', DOWHILE_BRACE_FORCE: 'do_while_brace_force',
  SPACE_BEFORE_ANOTATION_PARAMETER_LIST: 'space_before_annotation_parameter_list', SPACE_BEFORE_SEMICOLON: 'space_before_for_semicolon', SPACE_AFTER_SEMICOLON: 'space_after_for_semicolon',
  CASE_STATEMENT_ON_NEW_LINE: 'case_statement_on_separate_line', ALIGN_MULTILINE_METHOD_BRACKETS: 'align_multiline_method_parentheses', KEEP_BLANK_LINES_BEFORE_RBRACE: 'keep_blank_lines_before_right_brace',
  ENABLE_JAVADOC_FORMATTING: 'doc_enable_formatting', JD_ADD_BLANK_AFTER_DESCRIPTION: 'doc_add_blank_line_after_description', JD_ADD_BLANK_AFTER_PARM_COMMENTS: 'doc_add_blank_line_after_param_comments',
  JD_ADD_BLANK_AFTER_RETURN: 'doc_add_blank_line_after_return', JD_KEEP_EMPTY_PARAMETER: 'doc_keep_empty_parameter_tag', JD_KEEP_EMPTY_RETURN: 'doc_keep_empty_return_tag',
  JD_KEEP_EMPTY_EXCEPTION: 'doc_keep_empty_throws_tag', JD_LEADING_ASTERISKS_ARE_ENABLED: 'doc_enable_leading_asterisks', JD_USE_THROWS_NOT_EXCEPTION: 'doc_use_throws_not_exception_tag',
  JD_P_AT_EMPTY_LINES: 'doc_add_p_tag_on_empty_lines', JD_DO_NOT_WRAP_ONE_LINE_COMMENTS: 'doc_do_not_wrap_if_one_line', JD_PRESERVE_LINE_FEEDS: 'doc_preserve_line_breaks',
  [LAYOUT]: 'imports_layout', [DEMAND]: 'packages_to_use_import_on_demand',
};
const nameOf = field => NAMES[field] ?? field.toLowerCase().replace(/^jd_/u, 'doc_').replace(/^space_(around|within)_(?!empty_)/u, 'spaces_$1_').replace(/^(space_before_\w+)_lbrace$/u, '$1_left_brace')
  .replace(/_l(paren|brace)_(?:on_next_line|wrap)$/u, '_new_line_after_left_$1').replace(/_r(paren|brace)_(?:on_next_line|wrap)$/u, '_right_$1_on_new_line');
const fieldOf = new Map([...byField.keys(), LAYOUT, DEMAND].map(field => [nameOf(field), field]));

// "Chop down if long" is written like that for all of them; a keyword that can only wrap or not does the same then as with "Wrap if long".
const WORDS = new Map([
  [CHOICES.wrap, { off: 0, normal: 1, on_every_item: 5, split_into_lines: 2 }], [CHOICES.wrapKeyword, { off: 0, normal: 1, on_every_item: 1, split_into_lines: 2 }],
  [CHOICES.brace, { end_of_line: 1, next_line: 2, whitesmiths: 3, gnu: 4, next_line_if_wrapped: 5 }], [CHOICES.force, { never: 0, if_multiline: 1, always: 3 }], [CHOICES.typing, { false: 0, true: 1 }],
]);
/** "*,|,javax.**,@*,|,$*": "$" makes a row one of static members, "@*" is all modules. Those come first when the text has no word of them. */
function listed(text, field) {
  const rows = text.split(',').map(row => row.trim()).map(row => row === '|' ? '' : row === '@*' ? 'module *' : row.replace(/^\$/u, 'static ').replace(/^((?:static )?[^*]*[^*.\s])$/u, '$1.*'));
  const made = readTable((field === LAYOUT && !rows.includes('module *') ? ['module *', ...rows] : rows).join('|')); return made && tableText(made);
}
function valueOf(field, text) {
  if (field === LAYOUT || field === DEMAND) return listed(text, field); if (field === 'USE_TAB_CHARACTER') return text === 'tab'; const { usual, choices } = byField.get(field), words = WORDS.get(choices);
  if (words) return Object.hasOwn(words, text) ? words[text] : undefined; if (typeof usual === 'boolean') return text.toLowerCase() === 'true';
  return typeof usual === 'number' ? /^\d{1,9}$/u.test(text) ? Math.min(1000, Number(text)) : undefined : text.split(',').map(item => item.trim()).join(',');
}
const whole = text => /^\d{1,9}$/u.test(text ?? '') ? Number(text) : undefined;

/**
 * The fields that .editorconfig has for a Java file. settings: { name: value } of the sections that count for it (editorconfig.js); tabSize: what counts without a word of it there.
 * ij_java_ goes before ij_ and ij_any_. As in IntelliJ IDEA the indent is the width of a tab where tabs are used, a tab is as wide as the indent where nobody says more, and so is the continuation indent.
 */
function editorConfigStyle(settings, { tabSize = 4 } = {}) {
  const style = {}, { indent_style: kind, indent_size: size, tab_width: width, max_line_length: margin } = settings;
  if (margin === 'off') style.RIGHT_MARGIN = 1000; else if (whole(margin) !== undefined) style.RIGHT_MARGIN = Math.min(1000, whole(margin));
  if (kind === 'tab' || kind === 'space') style.USE_TAB_CHARACTER = kind === 'tab';
  const indent = kind === 'tab' ? whole(width) ?? whole(size) ?? tabSize : size === 'tab' ? whole(width) ?? tabSize : whole(size), tab = whole(width) ?? indent;
  if (indent !== undefined) style.INDENT_SIZE = indent; if (tab !== undefined) style.TAB_SIZE = tab;
  for (const pattern of [/^ij_(?:any_)?(?!java_)(\w+)$/u, /^ij_java_(\w+)$/u]) for (const [name, text] of Object.entries(settings)) {
    const own = fieldOf.get(pattern.exec(name)?.[1]), value = own && own !== 'RIGHT_MARGIN' ? valueOf(own, text) : undefined; if (value !== undefined) style[own] = value;
  }
  if (indent !== undefined || Object.hasOwn(style, 'INDENT_SIZE')) style.CONTINUATION_INDENT_SIZE ??= style.INDENT_SIZE;
  return style;
}

// ----- Schemes
const typed = text => text === 'true' ? true : text === 'false' ? false : /^-?\d{1,9}$/u.test(text) ? Number(text) : text;
// Schemes older than this version have these fields at their top. What the part of Java says of them doesn't count there.
const FIRST = 173, MOVED = new Set(['ENABLE_JAVADOC_FORMATTING', 'JD_LEADING_ASTERISKS_ARE_ENABLED', 'USE_SINGLE_CLASS_IMPORTS', 'USE_FQ_CLASS_NAMES', 'INSERT_INNER_CLASS_IMPORTS', 'CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND', 'NAMES_COUNT_TO_USE_IMPORT_ON_DEMAND', 'LAYOUT_STATIC_IMPORTS_SEPARATELY', LAYOUT, DEMAND]);
/** Hears the elements of a code_scheme, with those that they stand in: open(tag, stack), where stack[0] is the scheme. */
function schemeReader() {
  const values = {}, lists = {}; let margin, isOld = false;
  /** The field of a list whose rows stand here: option, value, package. */
  const listAt = stack => { const [part, option, value] = stack.slice(1); if (part?.name === 'JavaCodeStyleSettings') return !isOld && value?.name === 'value' ? option.optionName : undefined; return isOld && part?.name === 'option' && option?.name === 'value' ? part.optionName : undefined; };
  return {
    open({ name: kind, attributes }, stack) {
      const { name, value } = attributes, [scheme, part, inner] = stack;
      if (!scheme) { isOld = attributes.version === undefined || Number(attributes.version || NaN) < FIRST; return; }
      if (kind === 'option' && typeof name === 'string') {
        const isMoved = isOld && MOVED.has(name); if (isMoved && part?.name === 'JavaCodeStyleSettings') return;
        const isJava = isMoved && stack.length === 1 || part?.name === 'JavaCodeStyleSettings' && stack.length === 2 || part?.name === 'codeStyleSettings' && part.language === 'JAVA' && (stack.length === 2 || stack.length === 3 && inner.name === 'indentOptions');
        if (isJava && typeof value === 'string') values[name] = typed(value); else if (isJava && (name === LAYOUT || name === DEMAND)) lists[name] = [];
        // The margin of the scheme counts for every language without one.
        else if (stack.length === 1 && name === 'RIGHT_MARGIN' && typeof value === 'string') margin = typed(value);
        return;
      }
      const rows = lists[listAt(stack)]; if (!rows) return; if (kind === 'emptyLine') rows.push({ isBlank: true });
      else if (kind === 'package') rows.push({ name: name ?? '', isStatic: attributes.static === 'true', isModule: attributes.module === 'true', isDeep: Boolean(name) && attributes.withSubpackages !== 'false' });
    },
    /** The fields that differ from the usual ones. The three of the indents, which the editor needs as well, stand apart: { style, indents }. */
    end() {
      const given = { ...margin === undefined ? {} : { RIGHT_MARGIN: margin }, ...values }; if (given.RIGHT_MARGIN === -1) if (margin === undefined) delete given.RIGHT_MARGIN; else given.RIGHT_MARGIN = margin;
      for (const [field, value] of Object.entries(given)) if (value === 4 && byField.get(field)?.choices === CHOICES.wrap) given[field] = 5; else if ((value === 4 || value === 5) && byField.get(field)?.choices === CHOICES.wrapKeyword) given[field] = 1;
      for (const [field, rows] of Object.entries(lists)) { const all = field === LAYOUT ? [...rows.some(row => row.isModule) ? [] : [{ name: '', isModule: true }], ...rows.some(row => row.isStatic && !row.name) ? [] : [{ name: '', isStatic: true }], ...rows] : rows; given[field] = tableText(all); }
      const style = readCodeStyle(given), indents = {}; for (const field of INDENTS) { if (typeof given[field] === typeof byField.get(field).usual) indents[field] = given[field]; delete style[field]; }
      return { style, indents };
    },
  };
}
/** The Java settings of the text of a scheme, which may stand in the component of a project. */
function schemeStyle(text) {
  // The build looks into modules that lead here before the packages are there.
  const { SaxesParser } = require('saxes'), parser = new SaxesParser({ xmlns: false }), stack = [], reader = schemeReader(); let isOutside = false, nodes = 0, isScheme = false;
  parser.on('doctype', () => { throw Error('Code style XML cannot contain a document type.'); }); parser.on('error', () => { throw Error('The code style XML is not well formed.'); });
  parser.on('opentag', tag => {
    if (++nodes > 20000) throw Error('The code style XML has too many nodes.'); if (!stack.length && !isOutside && tag.name === 'component') { isOutside = true; return; } if (!stack.length && tag.name !== 'code_scheme') throw Error('This is no code style.');
    isScheme = true; reader.open(tag, stack); stack.push({ name: tag.name, optionName: tag.attributes.name, language: tag.attributes.language });
  });
  parser.on('closetag', () => stack.pop()); parser.write(text).close(); if (!isScheme) throw Error('This is no code style.'); return reader.end();
}

module.exports = { INDENTS, editorConfigStyle, fieldOf, nameOf, schemeReader, schemeStyle };
