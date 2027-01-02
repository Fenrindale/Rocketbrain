import { hexText } from './rocketbrainFileStatusColorsPage.js';
import { formatSize, lineHeightFactor } from './rocketbrainFontPage.js';
import { colorSchemeEffects, colorSchemeMarks, colorSchemePageOrder, colorSchemeRows } from './rocketbrainColorSchemeData.js';
import { colorSchemeDiffSample, colorSchemeGutterSamples, colorSchemeSamples } from './rocketbrainColorSchemeSamples.js';
// BEGIN ROCKETBRAIN COLOR SCHEME PAGES
// Editor > Color Scheme and its pages as recorded in IntelliJ IDEA and DataGrip 2026.3: the pages and their rows in
// orig-idea/color-scheme-0288.json and orig-dg/color-scheme-0288.json (rocketbrainColorSchemeData.ts), the layout in
// orig-idea/cs-*-0288.png and sweep-0287/editor-color-scheme-*.png. Above every page the Scheme with its actions and Change IDE
// Theme…; then the attributes as a tree that opens folded, the options of the selected attribute at its right, and a preview
// under both whose pieces of text select their attribute.
// An attribute Rocketbrain can draw is live: the workbench's own colors go to workbench.colorCustomizations, the colors of code
// to rules named "Rocketbrain: <page> > <attribute>" in editor.tokenColorCustomizations and to editor.semanticTokenColorCustomizations.
// Its options show what the theme and these rules give now. The other attributes keep the recorded marks and are off.

export const colorSchemePagePrefix = 'color-scheme:';
const schemeColorsKey = 'workbench.colorCustomizations';
const schemeTokensKey = 'editor.tokenColorCustomizations';
const schemeSemanticKey = 'editor.semanticTokenColorCustomizations';
export const colorSchemeKeys: readonly string[] = [schemeColorsKey, schemeTokensKey, schemeSemanticKey];
type SchemePart = 'foreground' | 'background' | 'stripe' | 'effect';
const schemeParts: readonly (readonly [part: SchemePart, letter: string, label: string])[] = [
	['foreground', 'F', 'Foreground'], ['background', 'G', 'Background'], ['stripe', 'E', 'Error stripe mark'], ['effect', 'X', 'Effects'],
];
// Attributes that are one of the workbench's own colors: F foreground, G background, E error stripe mark, X effects.
const schemeProblems: Record<string, string> = {
	'Errors and Warnings > Error': 'X editorError.foreground, E editorOverviewRuler.errorForeground',
	'Errors and Warnings > Warning': 'X editorWarning.foreground, E editorOverviewRuler.warningForeground',
	'Errors and Warnings > Weak Warning': 'X editorInfo.foreground, E editorOverviewRuler.infoForeground',
};
const ansiColorNames = ['Black', 'Red', 'Green', 'Yellow', 'Blue', 'Magenta', 'Cyan', 'White'];
const ansiColors = (group: string, white: string): Record<string, string> => Object.fromEntries(ansiColorNames.flatMap(name => [
	[`${group} > ${name === 'White' ? white : name}`, `F terminal.ansi${name}`], [`${group} > Bright ${name}`, `F terminal.ansiBright${name}`],
]));
const schemeColorBindings: Record<string, Record<string, string>> = {
	'General': {
		'Code > Identifier under caret': 'G editor.wordHighlightBackground, E editorOverviewRuler.wordHighlightForeground',
		'Code > Identifier under caret (write)': 'G editor.wordHighlightStrongBackground, E editorOverviewRuler.wordHighlightStrongForeground',
		'Code > Line number': 'F editorLineNumber.foreground', 'Code > Line number on caret row': 'F editorLineNumber.activeForeground',
		'Code > Matched brace': 'G editorBracketMatch.background',
		'Code > TODO defaults': 'F rocketbrain.todoForeground, E rocketbrain.todoMark',
		'Editor > Breadcrumbs > Current': 'F breadcrumb.activeSelectionForeground', 'Editor > Breadcrumbs > Default': 'F breadcrumb.foreground',
		'Editor > Breadcrumbs > Hovered': 'F breadcrumb.focusForeground',
		'Editor > Caret': 'F editorCursor.foreground', 'Editor > Caret row': 'G editor.lineHighlightBackground',
		'Editor > Guides > Hard wrap guide': 'F editorRuler.foreground', 'Editor > Guides > Indent guide': 'G editorIndentGuide.background1',
		'Editor > Guides > Indent guide selected': 'G editorIndentGuide.activeBackground1',
		'Editor > Gutter background': 'G editorGutter.background',
		'Editor > Selection background': 'G editor.selectionBackground',
		'Editor > Selection background inactive': 'G editor.inactiveSelectionBackground', 'Editor > Selection foreground': 'F editor.selectionForeground',
		'Editor > Sticky Lines > Background': 'G editorStickyScroll.background', 'Editor > Sticky Lines > Border': 'G editorStickyScroll.border',
		'Editor > Sticky Lines > Hovered': 'G editorStickyScrollHover.background',
		'Editor > Tabs > Selected Tab': 'F tab.activeForeground, G tab.activeBackground',
		'Editor > Tabs > Selected Tab inactive': 'F tab.unfocusedActiveForeground, G tab.unfocusedActiveBackground',
		'Editor > Vertical Scrollbar > Thumb': 'G scrollbarSlider.background',
		'Editor > Vertical Scrollbar > Thumb while scrolling': 'G scrollbarSlider.activeBackground',
		...schemeProblems,
		'Hyperlinks > Reference': 'F editorLink.activeForeground', 'Hyperlinks > Unfollowed': 'F textLink.foreground',
		'Popups and Hints > Completion': 'G editorSuggestWidget.background', 'Popups and Hints > Documentation': 'G editorHoverWidget.background',
		'Popups and Hints > Hint border': 'G editorHoverWidget.border',
		'Preview > Background': 'G peekViewEditor.background', 'Preview > Border': 'G peekView.border',
		'Search Results > Search result': 'G rocketbrain.usageReadBackground, E rocketbrain.usageReadMark',
		'Search Results > Search result (write access)': 'G rocketbrain.usageWriteBackground, E rocketbrain.usageWriteMark',
		'Search Results > Text search result': 'G editor.findMatchHighlightBackground, E editorOverviewRuler.findMatchForeground, X editor.findMatchHighlightBorder',
		'Text > Default text': 'F editor.foreground, G editor.background',
		'Text > Folded text': 'F editor.foldPlaceholderForeground, G editor.foldBackground',
		'Text > Whitespaces': 'F editorWhitespace.foreground',
	},
	'Language Defaults': {
		'Inline hints > Default': 'F editorInlayHint.foreground, G editorInlayHint.background',
		'Inline hints > Parameters > Default': 'F editorInlayHint.parameterForeground, G editorInlayHint.parameterBackground',
	},
	'Java': schemeProblems,
	'Console Colors': {
		...ansiColors('ANSI colors', 'White (Gray)'), ...ansiColors('Reworked terminal', 'White'),
		'Console > Background': 'G terminal.background', 'Console > Standard output': 'F terminal.foreground',
		'Console > Error output': 'F debugConsole.errorForeground', 'Console > System output': 'F debugConsole.infoForeground',
		'Reworked terminal > Default background': 'G terminal.background', 'Reworked terminal > Default foreground': 'F terminal.foreground',
		'Reworked terminal > Current search entry': 'G terminal.findMatchBackground',
		'Reworked terminal > Search entry': 'G terminal.findMatchHighlightBackground',
	},
	'Debugger': {
		'Execution point': 'G editor.stackFrameHighlightBackground', 'Not top frame': 'G editor.focusedStackFrameHighlightBackground',
		'Inlined values': 'F editor.inlineValuesForeground, G editor.inlineValuesBackground',
	},
	// Important is the changed words, Ignored the rest of their lines.
	'Diff & Merge': {
		'Changed lines > Changed': 'F mergeEditor.change.word.background, G mergeEditor.change.background',
		'Changed lines > Deleted': 'F diffEditor.removedTextBackground, G diffEditor.removedLineBackground, E diffEditorOverview.removedForeground',
		'Changed lines > Inserted': 'F diffEditor.insertedTextBackground, G diffEditor.insertedLineBackground, E diffEditorOverview.insertedForeground',
	},
	'VCS': {
		'Editor Gutter > Added lines': 'G editorGutter.addedBackground', 'Editor Gutter > Deleted lines': 'G editorGutter.deletedBackground',
		'Editor Gutter > Modified lines': 'G editorGutter.modifiedBackground',
	},
};
// Attributes of code: the token scopes before the bar and the semantic tokens after it. = takes both from the attribute the row
// inherits from. The scopes of a language are looked up under its root scopes.
const commentMark = (...scopes: string[]) => scopes.flatMap(scope => [scope, `${scope} punctuation.definition.comment`]).join(', ');
const stringMark = (...scopes: string[]) => scopes.flatMap(scope => [scope, `${scope} punctuation.definition.string`]).join(', ');
const schemeDefaultTokens: Record<string, string> = {
	'Bad character': 'invalid.illegal, invalid',
	'Braces and Operators > Braces': 'punctuation.bracket.curly, punctuation.section.block, punctuation.section.class, punctuation.section.inner-class, punctuation.section.enum, punctuation.section.method, punctuation.section.property-list, punctuation.section.document, punctuation.definition.block, punctuation.definition.dictionary',
	'Braces and Operators > Brackets': 'punctuation.bracket.square, punctuation.definition.array, punctuation.section.brackets, meta.brace.square',
	'Braces and Operators > Comma': 'punctuation.separator.delimiter, punctuation.separator.comma, punctuation.separator.parameter, punctuation.separator.array, punctuation.separator.dictionary.pair, punctuation.separator.list.comma',
	'Braces and Operators > Dot': 'punctuation.separator.period, punctuation.accessor',
	'Braces and Operators > Operation sign': 'keyword.operator | operator',
	'Braces and Operators > Parentheses': 'punctuation.bracket.round, punctuation.definition.parameters, punctuation.section.parens, meta.brace.round',
	'Braces and Operators > Semicolon': 'punctuation.terminator',
	'Classes > Class name': 'entity.name.type.class, entity.name.class | class', 'Classes > Class reference': 'entity.name.type, entity.other.inherited-class, support.class | type',
	'Classes > Instance field': 'variable.other.object.property, variable.other.property | property', 'Classes > Instance method': 'meta.definition.method entity.name.function | method',
	'Classes > Interface name': 'entity.name.type.interface | interface', 'Classes > Static field': '| property.static', 'Classes > Static method': '| method.static',
	'Comments > Block comment': commentMark('comment.block'), 'Comments > Line comment': commentMark('comment.line'),
	'Comments > Doc comment > Tag': 'keyword.other.documentation, storage.type.class.jsdoc, punctuation.definition.block.tag.jsdoc',
	'Comments > Doc comment > Tag value': 'comment.block variable.parameter, variable.other.jsdoc',
	'Comments > Doc comment > Text': commentMark('comment.block.documentation', 'comment.block.javadoc'),
	'Identifiers > Constant': 'variable.other.constant, variable.other.enummember, constant.other.enum | variable.readonly, enumMember',
	'Identifiers > Default': 'variable', 'Identifiers > Function call': 'meta.function-call entity.name.function, support.function | function',
	'Identifiers > Function declaration': 'entity.name.function | function.declaration, method.declaration', 'Identifiers > Label': 'entity.name.label',
	'Identifiers > Local variable': 'variable.other.readwrite, variable.other.definition | variable', 'Identifiers > Parameter': 'variable.parameter | parameter',
	'Identifiers > Predefined symbol': 'support.constant, support.variable | variable.defaultLibrary',
	// Operators are keyword.operator, so the kinds of keywords are named one by one.
	'Keyword': 'keyword.control, keyword.other, keyword.reserved, keyword.module, keyword.declaration, storage, storage.type, storage.type.primitive, storage.modifier, constant.language, variable.language | keyword, modifier',
	'Markup > Attribute': 'entity.other.attribute-name', 'Markup > Entity': 'constant.character.entity', 'Markup > Tag': 'entity.name.tag, punctuation.definition.tag',
	'Metadata': 'storage.type.annotation, punctuation.definition.annotation, punctuation.decorator | annotation, decorator',
	'Number': 'constant.numeric | number', 'String > Escape sequence > Invalid': 'invalid.illegal.unrecognized-string-escape',
	'String > Escape sequence > Valid': 'constant.character.escape', 'String > String text': 'string, punctuation.definition.string | string',
	'Template language': 'punctuation.definition.template-expression, punctuation.section.embedded',
};
interface SchemeLanguage { roots: readonly string[]; semantic?: readonly string[]; rows: Record<string, string> }
const scriptRows: Record<string, string> = {
	'Braces and Operators > Arrow function': 'storage.type.function.arrow', 'Braces and Operators > Braces': 'punctuation.definition.block, punctuation.definition.binding-pattern.object',
	'Braces and Operators > Brackets': 'meta.brace.square, punctuation.definition.binding-pattern.array', 'Braces and Operators > Comma': 'punctuation.separator.comma, punctuation.separator.parameter',
	'Braces and Operators > Dot': 'punctuation.accessor', 'Braces and Operators > Operation': '=', 'Braces and Operators > Parenthesis': 'meta.brace.round, punctuation.definition.parameters',
	'Braces and Operators > Semicolon': 'punctuation.terminator.statement', 'Classes > Class name': 'entity.name.type.class, entity.other.inherited-class | class',
	'Classes > Static method': '| method.static', 'Classes > Static property': '| property.static', 'Comments > Block comment': '=', 'Comments > Line comment': '=',
	'Decorator': 'punctuation.decorator, meta.decorator variable.other.readwrite | decorator', 'Identifiers > Global function': 'entity.name.function | function',
	'Identifiers > Global variable': '| variable.defaultLibrary', 'Identifiers > Label': '=', 'Identifiers > Local function': '| function.local',
	'Identifiers > Local variable': 'variable.other.readwrite, variable.other.constant | variable.local', 'Identifiers > Parameter': '=', 'Keyword': '=', 'Number': '=',
	'Object > Method': 'meta.definition.method entity.name.function | method', 'Object > Property': 'variable.other.object.property, variable.other.property, meta.object-literal.key | property',
	'Regular expression': stringMark('string.regexp'), 'String > Escape Sequence > Valid': '=', 'String > String text': '=',
	'Template literal > Placeholder delimiters': 'punctuation.definition.template-expression',
};
const schemeLanguages: Record<string, SchemeLanguage> = {
	'Java': { roots: ['source.java'], semantic: ['java'], rows: {
		'Annotations > Annotation attribute name': 'constant.other.key | annotationMember', 'Annotations > Annotation name': 'storage.type.annotation, punctuation.definition.annotation | annotation',
		'Braces and Operators > Braces': '=', 'Braces and Operators > Brackets': '=', 'Braces and Operators > Comma': '=', 'Braces and Operators > Dot': '=',
		'Braces and Operators > Operator sign': '=', 'Braces and Operators > Parentheses': '=', 'Braces and Operators > Semicolon': '=',
		'Class Fields > Constant (static final field)': '| property.static.readonly', 'Class Fields > Instance field': 'variable.other.object.property | property',
		'Class Fields > Instance final field': '| property.readonly', 'Class Fields > Record component': '| recordComponent', 'Class Fields > Static field': '| property.static',
		'Classes and Interfaces > Abstract class': '| class.abstract',
		'Classes and Interfaces > Class': 'entity.name.type.class, entity.other.inherited-class, storage.type.java, storage.type.generic, storage.type.object | class',
		'Classes and Interfaces > Enum': 'entity.name.type.enum | enum', 'Classes and Interfaces > Interface': '| interface', 'Classes and Interfaces > Record': 'entity.name.type.record | record',
		'Comments > Block comment': '=', 'Comments > JavaDoc > Tag': 'keyword.other.documentation', 'Comments > JavaDoc > Tag value': 'comment.block variable.parameter',
		'Comments > JavaDoc > Text': commentMark('comment.block.javadoc'), 'Comments > Line comment': '=', 'Keyword': '=', 'Methods > Abstract method': '| method.abstract',
		'Methods > Constructor call': '| class.constructor', 'Methods > Constructor declaration': '| class.constructor.declaration',
		'Methods > Method call': 'meta.function-call entity.name.function | method', 'Methods > Method declaration': 'entity.name.function | method.declaration',
		'Methods > Static method': '| method.static', 'Number': '=', 'Parameters > Parameter': '=', 'Parameters > Type parameter': '| typeParameter',
		'String > Escape Sequence > Valid': '=', 'String > String text': '=', 'Variables > Local variable': 'variable.other.definition | variable',
		'Visibility > Private': '| *.private', 'Visibility > Protected': '| *.protected', 'Visibility > Public': '| *.public',
	} },
	'CSS': { roots: ['source.css'], rows: {
		'Ampersand selector': 'entity.name.tag.nesting', 'At-keyword': 'keyword.control.at-rule', 'Attribute name': 'entity.other.attribute-name', 'Bad character': 'invalid.illegal',
		'Braces': 'punctuation.section', 'Brackets': 'punctuation.definition.entity.begin.bracket.square, punctuation.definition.entity.end.bracket.square',
		'Class name': 'entity.other.attribute-name.class', 'Colon': 'punctuation.separator.key-value', 'Comma': 'punctuation.separator.list.comma', 'Comment': commentMark('comment.block'),
		'Function': 'support.function', 'Hex color': 'constant.other.color', 'Id selector': 'entity.other.attribute-name.id', 'Important': 'keyword.other.important', 'Number': '=',
		'Operation sign': '=', 'Parenthesis': 'punctuation.section.function, punctuation.definition.parameters', 'Property name': 'support.type.property-name, support.type.vendored.property-name',
		'Property value': 'support.constant.property-value, support.constant.color, support.constant.font-name',
		'Pseudo selector': 'entity.other.attribute-name.pseudo-class, entity.other.attribute-name.pseudo-element', 'Semicolon': '=', 'String': '=', 'Tag name': 'entity.name.tag',
		'Unicode range': 'constant.other.unicode-range', 'Unit': 'keyword.other.unit', 'URL': 'variable.parameter.url',
	} },
	'Dockerfile': { roots: ['source.dockerfile'], rows: { 'Comments': '=', 'Keyword': '=', 'String': '=' } },
	'Groovy': { roots: ['source.groovy'], rows: {
		'Annotations > Annotation name': 'storage.type.annotation', 'Braces and Operators > Operator sign': 'keyword.operator', 'Classes and Interfaces > Class': 'entity.name.type.class, entity.other.inherited-class',
		'Comments > Block comment': commentMark('comment.block'), 'Comments > Line comment': '=', 'Keyword': 'keyword.control, keyword.other, storage.type, storage.modifier, constant.language, variable.language',
		'Map key/Named argument': 'constant.other.key', 'Methods > Method declaration': 'entity.name.function', 'Number': 'constant.numeric', 'Strings > GString': stringMark('string.quoted.double'),
		'Strings > String': stringMark('string.quoted.single'), 'Strings > Valid string escape': 'constant.character.escape', 'Variables and Parameters > Parameter': 'variable.parameter',
	} },
	'HTML': { roots: ['text.html.derivative'], rows: {
		'Attribute name': 'entity.other.attribute-name', 'Attribute value': '=', 'Comment': commentMark('comment.block'), 'Entity reference': 'constant.character.entity',
		'Tag': 'punctuation.definition.tag', 'Tag name': 'entity.name.tag',
	} },
	'JavaScript': { roots: ['source.js'], semantic: ['javascript', 'javascriptreact'], rows: { ...scriptRows,
		'Comments > JSDoc > Tag': 'storage.type.class.jsdoc, punctuation.definition.block.tag.jsdoc', 'Comments > JSDoc > Tag namepath': 'variable.other.jsdoc',
		'Comments > JSDoc > Text': commentMark('comment.block.documentation'), 'Comments > JSDoc > Type': 'entity.name.type.instance.jsdoc',
	} },
	'TypeScript': { roots: ['source.ts', 'source.tsx'], semantic: ['typescript', 'typescriptreact'], rows: { ...scriptRows,
		'Comments > Documentation > Tag': 'storage.type.class.jsdoc, punctuation.definition.block.tag.jsdoc', 'Comments > Documentation > Text': commentMark('comment.block.documentation'),
		'Comments > Documentation > Value': 'variable.other.jsdoc', 'Comments > JSDoc type': 'entity.name.type.instance.jsdoc', 'Enum > Enum name': 'entity.name.type.enum | enum',
		'Enum > Member': 'variable.other.enummember | enumMember', 'Interface': 'entity.name.type.interface | interface', 'Module name': 'entity.name.type.module | namespace',
		'Types > Primitive type': 'support.type.primitive', 'Types > Type alias': 'entity.name.type.alias | type', 'Types > Type parameter': '| typeParameter',
	} },
	'JPA/Hibernate QL': { roots: ['source.rocketbrain-jpql'], rows: { 'Keyword': '=', 'Number': '=', 'Parameter': '=', 'String': '=' } },
	'JSON': { roots: ['source.json'], rows: {
		'Block comment': '=', 'Braces': 'punctuation.definition.dictionary', 'Brackets': 'punctuation.definition.array', 'Colon': 'punctuation.separator.dictionary.key-value',
		'Comma': 'punctuation.separator.array, punctuation.separator.dictionary.pair', 'Invalid escape sequence': '=', 'Keyword': 'constant.language', 'Line comment': '=', 'Number': '=',
		'Property key': 'support.type.property-name, punctuation.support.type.property-name', 'String': '=', 'Valid escape sequence': '=',
	} },
	'Markdown': { roots: ['text.html.markdown'], rows: {
		'Blockquote > Blockquote': 'markup.quote', 'Blockquote > Blockquote marker': 'punctuation.definition.quote', 'Code > Code block': 'markup.raw.block', 'Code > Code fence': 'markup.fenced_code.block',
		'Code > Code span': 'markup.inline.raw.string', 'Code > Code span marker': 'punctuation.definition.raw', 'Header > Header marker': 'punctuation.definition.heading',
		...Object.fromEntries(['1st', '2nd', '3rd', '4th', '5th', '6th'].map((name, index) => [`Header > ${name} level header`, `heading.${index + 1} entity.name.section`])),
		'Horizontal rule': 'meta.separator', 'Links > Link destination': 'markup.underline.link', 'Links > Link label': 'constant.other.reference.link', 'Links > Link text': 'string.other.link.title',
		'Links > Link title': 'string.other.link.description.title', 'Lists > List marker': 'punctuation.definition.list.begin', 'Lists > Ordered list': 'markup.list.numbered',
		'Lists > Unordered list': 'markup.list.unnumbered', 'Style > Bold marker': 'punctuation.definition.bold', 'Style > Bold text': 'markup.bold', 'Style > Italic marker': 'punctuation.definition.italic',
		'Style > Italic text': 'markup.italic', 'Style > Strikethrough': 'markup.strikethrough', 'Table separator': 'punctuation.definition.table, punctuation.separator.table', 'Text': 'meta.paragraph',
	} },
	'Properties': { roots: ['source.ini'], rows: {
		'Comment': '=', 'Key/value separator': 'punctuation.separator.key-value', 'Property key': 'keyword.other.definition', 'Valid string escape': '=',
	} },
	'RegExp': { roots: ['source.rocketbrain-java-regex'], rows: {
		'Character class': 'constant.other.character-class', 'Escaped character': 'constant.character.escape', 'Name': 'entity.name.section', 'Operator character': 'keyword.operator',
		'Parenthesis': 'keyword.operator.group', 'Quantifier': 'keyword.operator.quantifier', 'Quote escape': 'string.quoted.other',
	} },
	'Shell Script': { roots: ['source.shell'], rows: {
		'Backquotes': 'string.interpolated.backtick punctuation.definition.string', 'Commands > generic command': 'entity.name.command, entity.name.function.call, support.function.builtin',
		'Conditional operators': 'keyword.operator.logical', 'Function declaration': 'entity.name.function', 'Here documents': 'string.quoted.heredoc, string.unquoted.heredoc',
		'Here documents start': 'punctuation.definition.string.heredoc', 'Keyword': 'keyword.control, storage.type.function, storage.modifier', 'Line comment': '=', 'Number': '=',
		'Raw string': stringMark('string.quoted.single'), 'Redirection': 'keyword.operator.redirect, keyword.operator.heredoc, keyword.operator.herestring', 'String': stringMark('string.quoted.double'),
		'Variables > composed variable': 'punctuation.section.bracket.curly.variable', 'Variables > variable declaration': 'variable.other.assignment',
		'Variables > variable usage': 'variable.other.normal, variable.parameter.positional, variable.language.special',
	} },
	'XML': { roots: ['text.xml'], rows: {
		'Attribute Name': 'entity.other.attribute-name', 'Attribute Value': '=', 'Comment': commentMark('comment.block'), 'Entity Reference': 'constant.character.entity',
		'Namespace Prefix': 'entity.name.tag.namespace, entity.other.attribute-name.namespace', 'Prologue': 'meta.tag.preprocessor entity.name.tag, meta.tag.preprocessor punctuation.definition.tag',
		'Tag': 'punctuation.definition.tag', 'Tag Name': 'entity.name.tag',
	} },
	'XSLT': { roots: ['text.xml.xsl'], rows: { 'XSLT Directive': 'meta.tag.xml.template entity.name.tag' } },
	'YAML': { roots: ['source.yaml'], rows: {
		"'>' block": 'keyword.control.flow.block-scalar.folded', "'|' block": 'keyword.control.flow.block-scalar.literal', 'Anchor/Alias': 'variable.other.anchor, variable.other.alias, keyword.control.flow.anchor, keyword.control.flow.alias',
		'Comment': commentMark('comment.line'), 'Double quoted string': stringMark('string.quoted.double'), 'Key': 'entity.name.tag', 'Sign: brace, comma, etc': 'punctuation.separator, punctuation.definition.mapping, punctuation.definition.sequence, punctuation.definition.block.sequence',
		'String': stringMark('string.quoted.single'), 'Text': 'string.unquoted',
	} },
	'SQL': { roots: ['source.sql', 'source.duckdb-sql', 'source.rocketbrain-sqlite', 'source.rocketbrain-jdbc'], rows: {
		'Comment': commentMark('comment.line', 'comment.block'), 'Keyword': 'keyword.other, keyword.control, storage.modifier', 'Number token': '=', 'Parentheses': 'punctuation.section.scope',
		'Procedure or function': 'support.function, entity.name.function', 'Schema': 'constant.other.database-name', 'String token': '=', 'Table': 'constant.other.table-name', 'Type': 'storage.type',
		'Variable': 'text.variable',
	} },
	'Console Colors': { roots: ['text.log'], rows: {
		'Log console > Debug': 'log.debug', 'Log console > Error': 'log.error', 'Log console > Info': 'log.info', 'Log console > Verbose': 'log.verbose', 'Log console > Warning': 'log.warning',
	} },
};

export interface SchemeRule { name?: string; scope?: string | readonly string[]; settings?: { foreground?: string; fontStyle?: string } }
export interface SchemeStyle { foreground?: string; fontStyle?: string }
export interface SchemeAttribute {
	page: string; path: string; name: string; depth: number; group: boolean;
	// The recorded state of Bold, Italic, Foreground, Background, Error stripe mark and Effects, and the effect type.
	marks: readonly { checked: boolean; enabled: boolean }[]; effect: number; semanticRow: boolean;
	target?: string;
	colors?: Partial<Record<SchemePart, string>>;
	scopes?: readonly string[]; semantic?: readonly string[];
}
const splitList = (text: string) => text.split(',').map(part => part.trim()).filter(Boolean);
// One recorded line: its depth and name, the option marks with the effect type, and the attribute it inherits from.
export function parseSchemeRows(page: string, mode: 'java' | 'database'): SchemeAttribute[] {
	const lines = (colorSchemeRows[page] ?? '').split('\n').filter(line => line && line[0] !== (mode === 'java' ? '>' : '<')).map(line => line.replace(/^[<>]/, ''));
	const names: string[] = [];
	return lines.map(line => {
		const depth = Number(line[0]);
		// A name of its own may hold the separator ('|' block of YAML), so the fields are cut from the end.
		const field = /^(.*?)(?:\|([0-9a-z?][0-9]?)(?:\|((?:[*+]|[A-Z]).*))?)?$/.exec(line.slice(1))!;
		const [, name, code, target] = field;
		names.length = depth; names[depth] = name;
		const path = names.slice(0, depth + 1).join(' > ');
		const semanticRow = code === '?' && name === 'Semantic highlighting';
		const text = code && code !== '?' ? colorSchemeMarks[parseInt(code[0], 36)] : '';
		const marks = [...text.matchAll(/([A-Za-z-])(!?)/g)].map(([, letter, off]) => ({ checked: Boolean(off) || /[A-Z]/.test(letter), enabled: !off && letter !== '-' }));
		const resolved = target?.startsWith('*') ? `Language Defaults: ${target.slice(1)}` : target?.startsWith('+') ? `General: ${target.slice(1)}` : target;
		const attribute: SchemeAttribute = { page, path, name, depth, group: !code, marks, effect: Number(code?.[1] ?? 0), semanticRow };
		if (resolved) attribute.target = resolved;
		return attribute;
	});
}
// Ties the recorded rows of one mode to the workbench's colors and to token scopes.
export function buildColorScheme(mode: 'java' | 'database'): { pages: readonly string[]; rows: Map<string, SchemeAttribute[]>; byId: Map<string, SchemeAttribute> } {
	const pages = colorSchemePageOrder[mode];
	const rows = new Map<string, SchemeAttribute[]>(), byId = new Map<string, SchemeAttribute>();
	const tokensOf = (page: string, path: string, target: string | undefined): string | undefined => {
		const own = page === 'Language Defaults' ? schemeDefaultTokens[path] : schemeLanguages[page]?.rows[path];
		if (own !== '=') return own;
		const parent = target ? byId.get(target) : undefined;
		return parent && tokensOf(parent.page, parent.path, parent.target);
	};
	for (const page of pages) for (const row of parseSchemeRows(page, mode)) if (!row.group) byId.set(`${page}: ${row.path}`, row);
	for (const page of pages) {
		const list = parseSchemeRows(page, mode); rows.set(page, list);
		const language = schemeLanguages[page];
		for (const row of list) {
			if (row.group) continue;
			byId.set(`${page}: ${row.path}`, row);
			const colors = schemeColorBindings[page]?.[row.path];
			if (colors) row.colors = Object.fromEntries(splitList(colors).map(item =>
				[schemeParts.find(([, letter]) => letter === item[0])![0], item.slice(2)]));
			const text = tokensOf(page, row.path, row.target);
			if (text === undefined) continue;
			const [scopes, semantic = ''] = text.split('|');
			row.scopes = splitList(scopes).flatMap(scope => language ? language.roots.map(root => `${root} ${scope}`) : [scope]);
			row.semantic = splitList(semantic).flatMap(selector => language ? (language.semantic ?? []).map(id => `${selector}:${id}`) : [selector]);
		}
	}
	return { pages, rows, byId };
}

// Names the grammars file under the keywords, which are plain text in the originals.
const schemePlainScopes: readonly string[] = ['java', 'groovy'].flatMap(id => ['package', 'import'].map(kind => `source.${id} storage.modifier.${kind}`));
const scopeMatches = (scope: string, selector: string) => scope === selector || scope.startsWith(`${selector}.`);
// How well a theme rule's selector fits a token whose scopes lead to depth: the length of its last part, then its parents'.
const selectorScore = (selector: string, scopes: readonly string[], depth: number): number[] | undefined => {
	const parts = selector.split(/\s+/).filter(part => part && part !== '>');
	const last = parts.pop();
	if (!last || !scopeMatches(scopes[depth], last)) return undefined;
	const score = [last.length];
	let at = depth - 1;
	for (const part of parts.reverse()) {
		while (at >= 0 && !scopeMatches(scopes[at], part)) at--;
		if (at < 0) return undefined;
		score.push(part.length); at--;
	}
	return score;
};
const scoreNotLess = (a: readonly number[], b: readonly number[]) => {
	for (let index = 0; index < Math.max(a.length, b.length); index++) if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
	return true;
};
// The color and font style theme rules give a token, as the editor's tokenizer does: every scope of the token from the outside
// in, the closest selector first, and the later of two equal ones.
export function resolveSchemeStyle(rules: readonly SchemeRule[], scopes: readonly string[]): SchemeStyle {
	const style: SchemeStyle = {};
	for (let depth = 0; depth < scopes.length; depth++) {
		for (const property of ['foreground', 'fontStyle'] as const) {
			let best: number[] | undefined, value: string | undefined;
			for (const rule of rules) {
				const given = rule.settings?.[property];
				if (typeof given !== 'string' || !rule.scope) continue;
				for (const selector of typeof rule.scope === 'string' ? rule.scope.split(',') : rule.scope) {
					const score = selectorScore(selector.split(' - ')[0].trim(), scopes, depth);
					if (score && (!best || scoreNotLess(score, best))) { best = score; value = given; }
				}
			}
			if (value !== undefined) style[property] = value;
		}
	}
	return style;
}
// The simple groups of editor.tokenColorCustomizations ("comments": "#..."), with the scopes the editor gives them.
const tokenGroupScopes: Record<string, readonly string[]> = {
	comments: ['comment', 'punctuation.definition.comment'], strings: ['string', 'meta.embedded.assembly'],
	keywords: ['keyword - keyword.operator', 'keyword.control', 'storage', 'storage.type'], numbers: ['constant.numeric'],
	types: ['entity.name.type', 'entity.name.class', 'support.type', 'support.class'], functions: ['entity.name.function', 'support.function'],
	variables: ['variable', 'entity.name.variable'],
};
const plainObject = (value: unknown): Record<string, unknown> =>
	value && typeof value === 'object' && !Array.isArray(value) ? { ...value as Record<string, unknown> } : {};
export function customTokenRules(customizations: unknown, theme: string): SchemeRule[] {
	const value = plainObject(customizations);
	const read = (block: Record<string, unknown>): SchemeRule[] => [
		...Object.entries(tokenGroupScopes).flatMap(([group, scope]) => {
			const given = block[group];
			return given ? [{ scope, settings: typeof given === 'string' ? { foreground: given } : given as SchemeRule['settings'] }] : [];
		}),
		...Array.isArray(block.textMateRules) ? block.textMateRules as SchemeRule[] : [],
	];
	return [...read(value), ...read(plainObject(value[`[${theme}]`]))];
}

const luminance = (hex: string) => {
	const [red, green, blue] = [0, 2, 4].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(part => part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
export function contrastRatio(one: string, other: string): number {
	const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
	return (light + 0.05) / (dark + 0.05);
}
// What a transparent color looks like on the paper under it.
export function mixColor(color: string, paper: string): string {
	const alpha = color.length === 8 ? parseInt(color.slice(6), 16) / 255 : 1;
	return [0, 2, 4].map(at => Math.round(parseInt(color.slice(at, at + 2), 16) * alpha + parseInt(paper.slice(at, at + 2), 16) * (1 - alpha)).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// {{path::text}} pieces of a sample line, the text between them without a path.
export function schemeSamplePieces(line: string): { path?: string; text: string }[] {
	const pieces: { path?: string; text: string }[] = [];
	let from = 0;
	for (const match of line.matchAll(/\{\{([^{}]+?)::(.*?)\}\}(?!\})/g)) {
		if (match.index! > from) pieces.push({ text: line.slice(from, match.index) });
		pieces.push({ path: match[1], text: match[2] }); from = match.index! + match[0].length;
	}
	if (from < line.length) pieces.push({ text: line.slice(from) });
	return pieces;
}

interface SchemeValue { bold: boolean; italic: boolean; foreground?: string; background?: string; stripe?: string; effect?: string; effectType: number }
interface ColorSchemeContext {
	content: HTMLElement;
	mode(): 'java' | 'database';
	// The user's value with the dialog's pending change, the place to stage a new one ('' takes the setting out) and the saved value.
	value(key: string): unknown; stage(key: string, value: unknown): void; saved(key: string): unknown;
	themeName(): string;
	// The color the theme itself gives a key, without the user's customizations, and the theme's token rules.
	themeColor(key: string): string | undefined; themeRules(): readonly SchemeRule[];
	openPage(path: string): void;
}

export function createColorSchemePages(host: any, ctx: ColorSchemeContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
		const made = host.element(tag, className) as HTMLElementTagNameMap[K];
		if (text !== undefined) made.textContent = text;
		return made;
	};
	const scheme = buildColorScheme(ctx.mode());
	const states = new Map<string, { open: Set<string>; selected?: string; scroll: number }>();
	const stateOf = (page: string) => {
		let state = states.get(page);
		// Diff & Merge opens at its first kind of change; the other pages open folded with nothing selected.
		if (!state) states.set(page, state = page === 'Diff & Merge' ? { open: new Set(['Changed lines']), selected: 'Changed lines > Changed', scroll: 0 }
			: { open: new Set(), scroll: 0 });
		return state;
	};
	// Inherit values from was cleared, or a part was checked that has no color yet.
	const detached = new Set<SchemeAttribute>(), opened = new Set<string>();
	let current = '', menuOpen = false;
	const targetOf = (row: SchemeAttribute) => row.target ? scheme.byId.get(row.target) : undefined;
	const bound = (row: SchemeAttribute) => Boolean(row.colors || row.scopes);
	const rulePrefix = 'Rocketbrain: ', inheritedSuffix = ' (inherited)', keptSuffix = ' (kept)';
	const ruleName = (row: SchemeAttribute) => `${rulePrefix}${row.page} > ${row.path}`;
	const read = (key: string, saved: boolean) => plainObject(saved ? ctx.saved(key) : ctx.value(key));
	const ownRuleList = (saved = false) => { const rules = read(schemeTokensKey, saved).textMateRules; return Array.isArray(rules) ? rules as SchemeRule[] : []; };
	const ownRule = (row: SchemeAttribute, saved = false) => {
		const name = ruleName(row);
		return ownRuleList(saved).find(rule => rule?.name === name || rule?.name === name + inheritedSuffix);
	};
	const ownSemantic = (row: SchemeAttribute, saved = false): Record<string, unknown> | undefined => {
		const value = row.semantic?.length ? plainObject(read(schemeSemanticKey, saved).rules)[row.semantic[0]] : undefined;
		return typeof value === 'string' ? { foreground: value } : value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
	};
	const ownColor = (key: string, saved = false) => hexText(String(read(schemeColorsKey, saved)[key] ?? ''));
	const own = (row: SchemeAttribute, saved = false) => JSON.stringify([
		Object.values(row.colors ?? {}).map(key => ownColor(key, saved) ?? ''), ownRule(row, saved)?.settings ?? '', ownSemantic(row, saved) ?? '']);
	const hasOwn = (row: SchemeAttribute) => Object.values(row.colors ?? {}).some(key => ownColor(key)) || Boolean(ownRule(row) || ownSemantic(row));
	const clearColor = (hex: string | undefined) => hex?.length === 8 && hex.endsWith('00');
	const colorOf = (key: string) => { const hex = ownColor(key) ?? hexText(ctx.themeColor(key) ?? ''); return clearColor(hex) ? undefined : hex; };
	const textColor = () => (colorOf('editor.foreground') ?? 'CCCCCC').slice(0, 6);
	const paperColor = () => (colorOf('editor.background') ?? '1E1E1E').slice(0, 6);
	const tokenRules = (without?: SchemeAttribute) => {
		const rules = [...ctx.themeRules(), ...customTokenRules(ctx.value(schemeTokensKey), ctx.themeName())];
		const dropped = without && ownRule(without);
		return dropped ? rules.filter(rule => rule !== dropped && rule.name !== dropped.name) : rules;
	};
	const semanticStyle = (value: Record<string, unknown>): SchemeStyle => {
		const style: SchemeStyle = {};
		if (typeof value.foreground === 'string') style.foreground = value.foreground;
		if (typeof value.fontStyle === 'string') style.fontStyle = value.fontStyle;
		else if (['bold', 'italic', 'underline', 'strikethrough'].some(name => typeof value[name] === 'boolean'))
			style.fontStyle = ['bold', 'italic', 'underline', 'strikethrough'].filter(name => value[name] === true).join(' ');
		return style;
	};
	const styled = (style: SchemeStyle): SchemeValue => {
		const font = style.fontStyle ?? '', hex = hexText(style.foreground ?? '')?.slice(0, 6);
		const underline = /\bunderline\b/.test(font), strike = /\bstrikethrough\b/.test(font);
		const value: SchemeValue = { bold: /\bbold\b/.test(font), italic: /\bitalic\b/.test(font), effectType: strike && !underline ? 4 : 1 };
		if (hex && hex !== textColor()) value.foreground = hex;
		if (underline || strike) value.effect = value.foreground ?? textColor();
		return value;
	};
	// What the attribute gives now: from the workbench's colors, from the token rules, or for the others as recorded, with the
	// colors of the attribute they inherit from.
	const valueOf = (row: SchemeAttribute, without = false, level = 0): SchemeValue => {
		if (row.colors) {
			// Of the rows that are colors of the workbench, only the TODO items are drawn in italics.
			const value: SchemeValue = { bold: false, italic: row.path === 'Code > TODO defaults', effectType: row.effect };
			for (const [part, key] of Object.entries(row.colors) as [SchemePart, string][]) { const hex = colorOf(key); if (hex) value[part] = hex; }
			return value;
		}
		const parent = targetOf(row);
		if (row.scopes?.length) return styled(resolveSchemeStyle(tokenRules(without ? row : undefined), row.scopes[0].split(' ')));
		if (row.scopes) {
			const given = without ? undefined : ownSemantic(row);
			const base = parent && level < 8 ? valueOf(parent, false, level + 1) : undefined;
			if (!given) return base ?? { bold: false, italic: false, effectType: 1 };
			const font = semanticStyle(given);
			return styled({ foreground: font.foreground ?? (base?.foreground ? `#${base.foreground}` : undefined), fontStyle: font.fontStyle ?? (base ? fontStyleOf(base) : '') });
		}
		const from = parent && level < 8 ? valueOf(parent, false, level + 1) : undefined;
		if (from && !row.marks.some(mark => mark.enabled)) return from;
		const value: SchemeValue = { bold: Boolean(row.marks[0]?.checked), italic: Boolean(row.marks[1]?.checked), effectType: row.effect };
		if (row.marks[2]?.checked) value.foreground = from?.foreground ?? textColor();
		if (row.marks[3]?.checked) value.background = from?.background ?? colorOf('editor.wordHighlightBackground') ?? paperColor();
		if (row.marks[4]?.checked) value.stripe = from?.stripe ?? colorOf('editorOverviewRuler.infoForeground') ?? textColor();
		if (row.marks[5]?.checked) value.effect = from?.effect ?? colorOf('editorInfo.foreground') ?? textColor();
		return value;
	};
	const fontStyleOf = (value: SchemeValue) => [value.bold ? 'bold' : '', value.italic ? 'italic' : '',
		value.effect ? value.effectType === 4 ? 'strikethrough' : 'underline' : ''].filter(Boolean).join(' ');
	const sameValue = (a: SchemeValue, b: SchemeValue) => a.foreground === b.foreground && a.background === b.background &&
		a.stripe === b.stripe && fontStyleOf(a) === fontStyleOf(b);
	const inherits = (row: SchemeAttribute) => {
		const parent = targetOf(row);
		if (!parent) return false;
		if (!bound(row)) return !row.marks.some(mark => mark.enabled);
		if (detached.has(row)) return false;
		if (ownRule(row)?.name?.endsWith(inheritedSuffix)) return true;
		const [mine, theirs] = [valueOf(row), valueOf(parent)];
		if (row.colors) return Object.keys(row.colors).every(part => mine[part as SchemePart] === theirs[part as SchemePart]);
		return sameValue(mine, theirs);
	};

	const stage = (key: string, value: Record<string, unknown>) => ctx.stage(key, Object.keys(value).length ? value : '');
	const putColor = (key: string, hex: string | undefined) => {
		const next = read(schemeColorsKey, false);
		if (hex === undefined) delete next[key]; else next[key] = `#${hex.toLowerCase()}`;
		stage(schemeColorsKey, next);
	};
	const putStyle = (row: SchemeAttribute, style: SchemeStyle | undefined, inherited = false) => {
		const given = style && (style.foreground !== undefined || style.fontStyle !== undefined) ? style : undefined;
		if (row.scopes?.length) {
			const tokens = read(schemeTokensKey, false), name = ruleName(row);
			const rules = ownRuleList().filter(rule => rule?.name !== name && rule?.name !== name + inheritedSuffix);
			if (given) rules.push({ name: inherited ? name + inheritedSuffix : name, scope: [...row.scopes], settings: given });
			if (rules.length) tokens.textMateRules = rules; else delete tokens.textMateRules;
			stage(schemeTokensKey, tokens);
		}
		if (row.semantic?.length) {
			const semantic = read(schemeSemanticKey, false), rules = plainObject(semantic.rules);
			for (const selector of row.semantic) {
				if (!given) { delete rules[selector]; continue; }
				const rule: Record<string, unknown> = {};
				if (given.foreground !== undefined) rule.foreground = given.foreground;
				if (given.fontStyle !== undefined) for (const name of ['bold', 'italic', 'underline', 'strikethrough']) rule[name] = given.fontStyle.split(' ').includes(name);
				rules[selector] = rule;
			}
			if (Object.keys(rules).length) semantic.rules = rules; else delete semantic.rules;
			stage(schemeSemanticKey, semantic);
		}
	};
	// An attribute that takes its values from another one follows a change of that one.
	const followInherited = () => {
		for (let round = 0; round < 3; round++) for (const row of scheme.byId.values()) {
			const rule = row.scopes?.length ? ownRule(row) : undefined, parent = targetOf(row);
			if (!rule?.name?.endsWith(inheritedSuffix) || !parent) continue;
			const value = valueOf(parent), style = { foreground: `#${(value.foreground ?? textColor()).toLowerCase()}`, fontStyle: fontStyleOf(value) };
			if (rule.settings?.foreground !== style.foreground || rule.settings?.fontStyle !== style.fontStyle) putStyle(row, style, true);
		}
		keepOthers();
	};
	// A rule also reaches narrower scopes: storage.type.annotation is a kind of storage.type. An attribute that does not take its
	// values from the changed one keeps the look it has without that rule, in a rule of its own after the others.
	const keepOthers = () => {
		const tokens = read(schemeTokensKey, false), list = ownRuleList(), chosen = list.filter(rule => !rule?.name?.endsWith(keptSuffix));
		const mine = chosen.filter(rule => rule?.name?.startsWith(rulePrefix)), others = chosen.filter(rule => !mine.includes(rule)), kept: SchemeRule[] = [];
		const styleAt = (rules: readonly SchemeRule[], scope: string): SchemeStyle => {
			const { foreground, fontStyle = '' } = resolveSchemeStyle([...ctx.themeRules(), ...customTokenRules({ ...tokens, textMateRules: rules }, ctx.themeName())], scope.split(' '));
			return { foreground: `#${(hexText(foreground ?? '') ?? textColor()).toLowerCase()}`, fontStyle };
		};
		const same = (a: SchemeStyle, b: SchemeStyle) => a.foreground === b.foreground && a.fontStyle === b.fontStyle;
		const taken = new Set(mine.flatMap(rule => typeof rule.scope === 'string' ? [rule.scope] : rule.scope ?? []));
		const names = new Set([...taken].map(scope => scope.slice(scope.lastIndexOf(' ') + 1)));
		const reached = (scope: string) => !taken.has(scope) && scope.split(' ').some(part => [...names].some(name => scopeMatches(part, name)));
		const keep = (name: string, scopes: readonly string[], sources: readonly SchemeRule[]) => {
			const held = new Map<string, { scope: string[]; settings: SchemeStyle }>();
			for (const scope of scopes) {
				const alone = styleAt([...others, ...sources], scope);
				if (same(alone, styleAt([...others, ...mine, ...kept], scope))) continue;
				const key = JSON.stringify(alone); held.set(key, { scope: [...held.get(key)?.scope ?? [], scope], settings: alone });
			}
			for (const { scope, settings } of held.values()) kept.push({ name: name + keptSuffix, scope, settings });
		};
		if (taken.size) {
			for (const row of scheme.byId.values()) {
				const scopes = (row.scopes ?? []).filter(reached);
				if (!scopes.length || ownRule(row)) continue;
				// The attributes it takes its values from, as far as they look the same without any of these rules.
				const sources: SchemeRule[] = [];
				for (let at = row, parent = targetOf(at); parent?.scopes?.length && at.scopes?.length && sources.length < 9 && same(styleAt(others, at.scopes[0]), styleAt(others, parent.scopes[0])); at = parent, parent = targetOf(at)) {
					const rule = ownRule(parent); if (rule) sources.push(rule);
				}
				keep(ruleName(row), scopes, sources);
			}
			keep(`${rulePrefix}Package names`, schemePlainScopes.filter(reached), []);
		}
		const next = [...chosen, ...kept];
		if (JSON.stringify(next) === JSON.stringify(list)) return;
		if (next.length) tokens.textMateRules = next; else delete tokens.textMateRules;
		stage(schemeTokensKey, tokens);
	};
	// A part that gets back the value it has without the user's rule leaves the rule.
	const editStyle = (row: SchemeAttribute, change: SchemeStyle) => {
		const base = valueOf(row, true), now = valueOf(row);
		const mine = row.scopes?.length ? ownRule(row)?.settings : ownSemantic(row) && semanticStyle(ownSemantic(row)!);
		const next: SchemeStyle = { ...mine, ...change };
		if (next.foreground !== undefined && hexText(next.foreground) === (base.foreground ?? textColor())) delete next.foreground;
		if (next.fontStyle !== undefined && next.fontStyle === fontStyleOf(base)) delete next.fontStyle;
		// An inherited rule that is edited becomes the attribute's own with all its values.
		if (ownRule(row)?.name?.endsWith(inheritedSuffix)) { next.foreground ??= `#${(now.foreground ?? textColor()).toLowerCase()}`; next.fontStyle ??= fontStyleOf(now); }
		putStyle(row, next); followInherited(); refresh();
	};
	const pick = (row: SchemeAttribute, part: SchemePart, picked: string) => {
		opened.delete(`${row.page}: ${row.path}|${part}`);
		const key = row.colors?.[part];
		if (key) {
			// The workbench draws many of its backgrounds through a transparent color; the picked one keeps that transparency.
			const alpha = colorOf(key)?.slice(6) ?? '';
			const hex = picked + alpha;
			putColor(key, hex === hexText(ctx.themeColor(key) ?? '') ? undefined : hex);
			followInherited(); refresh();
		} else if (part === 'foreground') editStyle(row, { foreground: `#${picked.toLowerCase()}` });
	};
	const checkPart = (row: SchemeAttribute, part: SchemePart, checked: boolean) => {
		const key = row.colors?.[part], id = `${row.page}: ${row.path}|${part}`;
		if (!checked) opened.delete(id);
		if (key) {
			if (checked) { if (clearColor(ownColor(key))) putColor(key, undefined); if (!colorOf(key)) opened.add(id); }
			else if (colorOf(key)) putColor(key, colorOf(key)!.slice(0, 6) + '00');
			followInherited(); refresh(); return;
		}
		const value = valueOf(row);
		if (part === 'effect') {
			const next = { ...value }; if (checked) { next.effect = textColor(); next.effectType = 1; } else delete next.effect;
			editStyle(row, { fontStyle: fontStyleOf(next) }); return;
		}
		if (checked) { opened.add(id); refresh(); } else if (value.foreground) editStyle(row, { foreground: `#${textColor().toLowerCase()}` }); else refresh();
	};
	const setInherit = (row: SchemeAttribute, on: boolean) => {
		const parent = targetOf(row);
		if (!parent) return;
		if (!on) { detached.add(row); refresh(); return; }
		detached.delete(row);
		const value = valueOf(parent);
		if (row.colors) for (const [part, key] of Object.entries(row.colors) as [SchemePart, string][]) putColor(key, value[part]);
		else {
			putStyle(row, undefined);
			if (!sameValue(valueOf(row), value)) putStyle(row, { foreground: `#${(value.foreground ?? textColor()).toLowerCase()}`, fontStyle: fontStyleOf(value) }, true);
		}
		followInherited(); refresh();
	};
	const clearRows = (rows: Iterable<SchemeAttribute>) => {
		for (const row of rows) {
			if (!hasOwn(row)) continue;
			for (const key of Object.values(row.colors ?? {})) if (ownColor(key)) putColor(key, undefined);
			if (row.scopes) putStyle(row, undefined);
		}
		keepOthers();
	};

	const select = (path: string | undefined, focus = true) => {
		const state = stateOf(current); state.selected = path;
		if (path) { const parts = path.split(' > '); for (let length = 1; length < parts.length; length++) state.open.add(parts.slice(0, length).join(' > ')); }
		refresh(); if (focus) revealSelected();
	};
	const revealSelected = () => {
		const tree = ctx.content.querySelector('.rb-cs-tree') as HTMLElement | null;
		tree?.focus(); (tree?.querySelector('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });
	};
	const goTo = (row: SchemeAttribute) => {
		const state = stateOf(row.page); state.selected = row.path;
		const parts = row.path.split(' > '); for (let length = 1; length < parts.length; length++) state.open.add(parts.slice(0, length).join(' > '));
		if (row.page === current) { refresh(); revealSelected(); } else { ctx.openPage(`Editor > Color Scheme > ${row.page}`); revealSelected(); }
	};
	const visibleRows = (page: string) => {
		const state = stateOf(page); let hidden = 99;
		return (scheme.rows.get(page) ?? []).filter(row => {
			if (row.depth > hidden) return false;
			hidden = row.group && !state.open.has(row.path) ? row.depth : 99;
			return true;
		});
	};
	const renderTree = () => {
		const state = stateOf(current);
		const tree = element('div', 'rb-cs-tree'); tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', current); tree.tabIndex = 0;
		const rows = visibleRows(current);
		for (const row of rows) {
			const line = element('div', 'rb-cs-row'); line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(row.depth + 1));
			line.setAttribute('aria-selected', String(row.path === state.selected)); line.style.paddingLeft = `${3 + row.depth * 19}px`;
			if (row.group) line.setAttribute('aria-expanded', String(state.open.has(row.path)));
			const twisty = element('span', row.group ? `rb-cs-twisty codicon codicon-chevron-${state.open.has(row.path) ? 'down' : 'right'}` : 'rb-cs-twisty');
			const toggle = () => { if (state.open.has(row.path)) state.open.delete(row.path); else state.open.add(row.path); };
			if (row.group) {
				twisty.addEventListener('mousedown', event => { event.stopPropagation(); event.preventDefault(); toggle(); refresh(); });
				line.addEventListener('dblclick', () => { toggle(); refresh(); revealSelected(); });
			}
			line.append(twisty, element('span', 'rb-cs-name', row.name));
			line.addEventListener('mousedown', event => { event.preventDefault(); select(row.path); });
			tree.append(line);
		}
		tree.addEventListener('keydown', event => {
			if (event.ctrlKey || event.altKey || event.metaKey) return;
			const at = rows.findIndex(row => row.path === state.selected), row = rows[at];
			let next: SchemeAttribute | undefined;
			if (event.key === 'ArrowDown') next = rows[Math.min(rows.length - 1, at + 1)];
			else if (event.key === 'ArrowUp') next = rows[Math.max(0, at - 1)];
			else if (event.key === 'Home') next = rows[0];
			else if (event.key === 'End') next = rows[rows.length - 1];
			else if (event.key === 'ArrowRight' && row?.group) { if (!state.open.has(row.path)) state.open.add(row.path); else next = rows[at + 1]; }
			else if (event.key === 'ArrowLeft' && row) {
				if (row.group && state.open.has(row.path)) state.open.delete(row.path);
				else next = rows.slice(0, at).reverse().find(item => item.depth < row.depth);
			} else return;
			event.preventDefault(); event.stopPropagation();
			select((next ?? row)?.path);
		});
		return tree;
	};
	const swatch = (color: string | undefined, label: string, enabled: boolean, picked?: (hex: string) => void) => {
		const holder = element('span', 'rb-cs-swatch-holder');
		const button = element('button', 'rb-cs-swatch', color ?? ''); button.type = 'button'; button.disabled = !enabled; button.setAttribute('aria-label', label);
		if (color) {
			button.style.backgroundColor = `#${color}`;
			button.style.color = contrastRatio(mixColor(color, paperColor()), 'FFFFFF') > 4 ? '#ffffffaa' : '#000000aa';
		}
		holder.append(button);
		if (enabled && picked) {
			button.title = 'Choose another color';
			const picker = element('input', 'rb-cs-picker'); picker.type = 'color'; picker.tabIndex = -1; picker.setAttribute('aria-label', `Pick: ${label}`);
			picker.value = `#${(color ?? '000000').slice(0, 6).toLowerCase()}`;
			button.addEventListener('click', () => picker.click());
			picker.addEventListener('change', () => { const hex = hexText(picker.value); if (hex) picked(hex); });
			holder.append(picker);
		}
		return holder;
	};
	const check = (text: string, checked: boolean, enabled: boolean, changed?: (on: boolean) => void, className = '') => {
		const label = element('label', `rb-cs-check${className ? ` ${className}` : ''}${enabled ? '' : ' rb-cs-off'}`);
		const box = element('input', ''); box.type = 'checkbox'; box.checked = checked; box.disabled = !enabled;
		box.addEventListener('change', () => changed?.(box.checked));
		label.append(box, element('span', '', text));
		return label;
	};
	const inheritBlock = (row: SchemeAttribute, panel: HTMLElement, live: boolean) => {
		const parent = targetOf(row);
		if (!parent) return;
		panel.append(check('Inherit values from:', inherits(row), live, on => setInherit(row, on), 'rb-cs-inherit'));
		const target = element('div', 'rb-cs-inherit-target');
		const link = element('button', 'rb-settings-link', parent.path.split(' > ').join('→')); link.type = 'button';
		link.title = `Editor › Color Scheme › ${parent.page}: ${parent.path}`;
		link.addEventListener('click', () => goTo(parent));
		target.append(link, element('div', '', `(${parent.page})`));
		panel.append(target);
	};
	const renderSemanticPanel = (row: SchemeAttribute) => {
		const panel = element('div', 'rb-cs-panel rb-cs-semantic');
		panel.append(check('Semantic highlighting', false, false, undefined, 'rb-cs-semantic-check'),
			element('div', 'rb-cs-semantic-note', 'Give every parameter and variable a color of its own from these:'));
		for (let index = 1; index <= 5; index++) {
			const line = element('div', 'rb-cs-semantic-color');
			line.append(element('span', '', `Color #${index}`), swatch(undefined, `Color #${index}`, false));
			panel.append(line);
		}
		inheritBlock(row, panel, false);
		return panel;
	};
	const renderDiffPanel = (row: SchemeAttribute) => {
		const panel = element('div', 'rb-cs-panel rb-cs-diff'), value = valueOf(row);
		for (const [part, label] of [['foreground', 'Important'], ['background', 'Ignored'], ['stripe', 'Error stripe mark']] as const) {
			const line = element('div', 'rb-cs-diff-row');
			line.append(element('span', '', label), swatch(value[part], label, Boolean(row.colors?.[part]), hex => pick(row, part, hex)));
			panel.append(line);
		}
		// The editor always has its own color for the rest of a changed line.
		panel.append(check('Inherit ignored color', !row.colors, false));
		return panel;
	};
	const renderPanel = (row: SchemeAttribute) => {
		if (row.semanticRow) return renderSemanticPanel(row);
		if (row.page === 'Diff & Merge' && row.path.startsWith('Changed lines')) return renderDiffPanel(row);
		const panel = element('div', 'rb-cs-panel');
		const value = valueOf(row), live = bound(row), free = live && !inherits(row), style = free && !row.colors;
		const fonts = element('div', 'rb-cs-fonts');
		for (const [name, label] of [['bold', 'Bold'], ['italic', 'Italic']] as const)
			fonts.append(check(label, value[name], style, on => editStyle(row, { fontStyle: fontStyleOf({ ...valueOf(row), [name]: on }) })));
		panel.append(fonts);
		for (const [part, , label] of schemeParts) {
			const line = element('div', 'rb-cs-part'), key = row.colors?.[part];
			const open = opened.has(`${row.page}: ${row.path}|${part}`);
			const checked = value[part] !== undefined || open;
			// Text always has a color, so the box of a workbench foreground stays checked; token rules have no background or stripe.
			const enabled = free && (row.colors ? Boolean(key) && part !== 'foreground' : part === 'foreground' || part === 'effect');
			line.append(check(label, checked, enabled, on => checkPart(row, part, on)),
				swatch(value[part], label, free && checked && (Boolean(key) || !row.colors && part === 'foreground'), hex => pick(row, part, hex)));
			panel.append(line);
		}
		const type = element('select', 'rb-clone-select rb-cs-effect'); type.setAttribute('aria-label', 'Effect type');
		// The editor draws token effects as an underline or a strikeout.
		colorSchemeEffects.forEach((name, index) => {
			const option = element('option', '', name); option.value = String(index); option.disabled = style && index !== 1 && index !== 4; type.append(option);
		});
		type.value = String(value.effect ? value.effectType : row.effect); type.disabled = !style || !value.effect;
		type.addEventListener('change', () => editStyle(row, { fontStyle: fontStyleOf({ ...valueOf(row), effect: textColor(), effectType: Number(type.value) }) }));
		panel.append(type);
		inheritBlock(row, panel, live);
		// The panels of VCS and Code Review have no contrast line.
		if ((value.foreground || value.background) && row.page !== 'VCS' && row.page !== 'Code Review') {
			const paper = value.background ? mixColor(value.background, paperColor()) : paperColor();
			const ratio = Math.floor(contrastRatio(mixColor(value.foreground ?? textColor(), paper), paper) * 10) / 10;
			if (ratio < 4.5) {
				const warning = element('div', 'rb-cs-contrast');
				warning.append(element('span', 'codicon codicon-warning'), element('span', '', `The contrast is ${ratio}:1. Text is easier to read from 4.5:1.`));
				panel.append(warning);
			}
		}
		return panel;
	};

	const paint = (span: HTMLElement, value: SchemeValue) => {
		if (value.foreground) span.style.color = `#${value.foreground}`;
		if (value.background) span.style.backgroundColor = `#${value.background}`;
		if (value.bold) span.style.fontWeight = 'bold';
		if (value.italic) span.style.fontStyle = 'italic';
		if (!value.effect) return;
		const color = `#${value.effect}`;
		if (value.effectType === 0) { span.style.outline = `1px solid ${color}`; span.style.outlineOffset = '-1px'; }
		else span.style.textDecoration = ['', 'underline', 'underline 2px', 'underline wavy', 'line-through', 'underline dotted'][value.effectType] + ` ${color}`;
	};
	const editorFont = (target: HTMLElement) => {
		target.style.fontFamily = String(ctx.value('editor.fontFamily') || 'monospace');
		target.style.fontSize = `${Number(ctx.value('editor.fontSize')) || 13}px`;
		target.style.color = `#${textColor()}`; target.style.backgroundColor = `#${paperColor()}`;
	};
	const pieceFor = (path: string, text: string) => {
		const row = scheme.byId.get(`${current}: ${path}`);
		const span = element('span', 'rb-cs-piece', text);
		if (!row) return span;
		paint(span, valueOf(row)); span.title = path.split(' > ').join(' › ');
		span.addEventListener('click', () => select(row.path));
		return span;
	};
	const renderPreview = (): HTMLElement | undefined => {
		const text = colorSchemeSamples[current], gutter = colorSchemeGutterSamples[current];
		if (current === 'Diff & Merge') {
			const preview = element('div', 'rb-cs-preview rb-cs-diff-preview'); editorFont(preview);
			for (const lines of colorSchemeDiffSample) {
				const pane = element('div', 'rb-cs-diff-pane'); pane.append(element('span', 'rb-cs-diff-lock codicon codicon-lock'));
				lines.forEach(([line, change, word], index) => {
					const row = change ? scheme.byId.get(`Diff & Merge: Changed lines > ${change}`) : undefined, value = row && valueOf(row);
					const item = element('div', 'rb-cs-diff-line'); item.append(element('span', 'rb-cs-line-number', String(index + 1)));
					if (value?.background ?? value?.foreground) item.style.backgroundColor = `#${value!.background ?? value!.foreground}`;
					const body = element('span', 'rb-cs-diff-text');
					if (word && value?.foreground) {
						const at = line.indexOf(word), mark = element('span', '', word); mark.style.backgroundColor = `#${value.foreground}`;
						body.append(element('span', '', line.slice(0, at)), mark, element('span', '', line.slice(at + word.length)));
					} else body.textContent = line;
					item.append(body);
					if (row) item.addEventListener('click', () => select(row.path));
					pane.append(item);
				});
				preview.append(pane);
			}
			return preview;
		}
		if (!text && !gutter) return undefined;
		const preview = element('div', 'rb-cs-preview'); editorFont(preview);
		if (current === 'Console Colors') { const paper = colorOf('terminal.background'); if (paper) preview.style.backgroundColor = `#${paper}`; }
		const lines = gutter ?? text.split('\n').map(line => [undefined, line] as const);
		lines.forEach(([path, line], index) => {
			const item = element('div', 'rb-cs-line');
			if (gutter) {
				const bar = element('span', 'rb-cs-gutter'), row = path ? scheme.byId.get(`${current}: ${path}`) : undefined, color = row && valueOf(row).background;
				if (color) bar.style.backgroundColor = `#${color}`;
				// VCS also shows the annotations at the left, every kind of background on two lines.
				const note = current === 'VCS' ? scheme.byId.get(`VCS: VCS Annotations > Background color #${Math.floor(index / 2) + 1}`) : undefined;
				if (note) {
					const annotation = element('span', 'rb-cs-annotation', index % 2 ? 'Annotation' : `Annotation color #${index / 2 + 1}`), back = valueOf(note).background;
					if (back) annotation.style.backgroundColor = `#${back}`;
					annotation.addEventListener('click', event => { event.stopPropagation(); select(note.path); });
					item.append(annotation);
				}
				item.append(element('span', 'rb-cs-line-number', String(index + 1)), bar, element('span', '', line));
				if (row) item.addEventListener('click', () => select(row.path));
			} else for (const piece of schemeSamplePieces(line)) item.append(piece.path ? pieceFor(piece.path, piece.text) : element('span', '', piece.text));
			preview.append(item);
		});
		return preview;
	};

	const renderHeader = () => {
		const header = element('div', 'rb-cs-header');
		const modified = [...scheme.byId.values()].some(hasOwn);
		const combo = element('button', 'rb-sql-scheme rb-cs-scheme'); combo.type = 'button'; combo.disabled = true; combo.setAttribute('aria-label', 'Scheme');
		combo.append(element('span', `rb-sql-scheme-name${modified ? ' rb-sql-scheme-modified' : ''}`, ctx.themeName()), element('span', 'rb-sql-scheme-kind', 'Theme default'), element('span', 'codicon codicon-chevron-down'));
		const gear = element('button', 'rb-sql-scheme-actions rb-cs-actions codicon codicon-gear'); gear.type = 'button'; gear.title = 'Show Scheme Actions';
		gear.setAttribute('aria-label', 'Show Scheme Actions'); gear.setAttribute('aria-haspopup', 'menu'); gear.setAttribute('aria-expanded', String(menuOpen));
		gear.addEventListener('click', () => { menuOpen = !menuOpen; refresh(); if (menuOpen) (ctx.content.querySelector('.rb-cs-menu button:not(:disabled)') as HTMLElement | null)?.focus(); });
		const theme = element('button', 'rb-settings-link rb-cs-theme', 'Change IDE Theme…'); theme.type = 'button';
		theme.addEventListener('click', () => ctx.openPage('Appearance & Behavior > Appearance'));
		const help = element('span', 'rb-font-help codicon codicon-question'); help.title = 'The colors here belong to the IDE theme. Choose another theme in Appearance to change all of them at once.';
		header.append(element('span', 'rb-cs-scheme-label', 'Scheme:'), combo, gear, theme, help);
		if (menuOpen) {
			const menu = element('div', 'rb-file-colors-add-menu rb-cs-menu'); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Scheme Actions');
			const close = () => { menuOpen = false; refresh(); (ctx.content.querySelector('.rb-cs-actions') as HTMLElement | null)?.focus(); };
			const add = (label: string, more: boolean, run?: () => void) => {
				const item = element('button', 'rb-file-colors-add-item', label); item.type = 'button'; item.setAttribute('role', 'menuitem'); item.disabled = !run;
				if (more) item.append(element('span', 'codicon codicon-chevron-right'));
				if (run) item.addEventListener('click', () => { run(); close(); });
				menu.append(item);
			};
			// Rocketbrain keeps no schemes apart from the themes, so there is none to copy, export or import.
			add('Duplicate…', false);
			add('Restore Defaults', false, modified ? () => { clearRows(scheme.byId.values()); detached.clear(); opened.clear(); } : undefined);
			add('Export', true); menu.append(element('div', 'rb-cs-menu-line')); add('Import Scheme', true);
			menu.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } });
			menu.addEventListener('focusout', event => { if (menuOpen && !menu.contains(event.relatedTarget as Node | null) && event.relatedTarget !== gear) { menuOpen = false; menu.remove(); } });
			header.append(menu);
		}
		return header;
	};
	const renderFontPage = (body: HTMLElement) => {
		const family = String(ctx.value('editor.fontFamily') || '').split(',')[0].replace(/['"]/g, '').trim() || 'monospace';
		const size = Number(ctx.value('editor.fontSize')) || 13;
		const use = element('div', 'rb-cs-font-use');
		// Rocketbrain draws every editor and console with the font of Editor > Font, so the box stays clear.
		const box = check(`Use ${current === 'Console Font' ? 'console' : 'color scheme'} font instead of the`, false, false);
		const link = element('button', 'rb-settings-link', 'default'); link.type = 'button'; link.addEventListener('click', () => ctx.openPage('Editor > Font'));
		use.append(box, link, element('span', 'rb-cs-off', `(${family},${size})`)); body.append(use);
		const form = element('div', 'rb-cs-font-form');
		const field = (label: string, value: string, className: string, list: boolean) => {
			const wrap = element('label', `rb-cs-font-field ${className}`); wrap.append(element('span', '', label));
			const control = element(list ? 'select' : 'input', list ? 'rb-clone-select' : 'rb-settings-input') as HTMLSelectElement | HTMLInputElement; control.disabled = true;
			if (list) { const option = element('option', '', value); option.value = value; control.append(option); }
			control.value = value; wrap.append(control);
			return wrap;
		};
		const factor = lineHeightFactor(ctx.value('editor.lineHeight'), size, ctx.value('editor.fontFamily'));
		const first = element('div', 'rb-cs-font-line'), sizes = element('div', 'rb-cs-font-line');
		first.append(field('Font:', family, 'rb-cs-font-family', true), field('Fallback font:', '<None>', 'rb-cs-font-fallback', true));
		sizes.append(field('Size:', size.toFixed(1), 'rb-cs-font-size', false), field('Line height:', formatSize(factor), 'rb-cs-font-size', false));
		const options = element('div', 'rb-cs-font-options');
		options.append(check('Show only monospaced fonts', true, false), element('span', 'rb-cs-font-note', 'Draws the characters the font above does not have'));
		const ligatures = check('Enable ligatures', ctx.value('editor.fontLigatures') === true, false, undefined, 'rb-cs-font-ligatures');
		const help = element('span', 'rb-font-help codicon codicon-question'); help.title = 'Some fonts draw pairs such as != or -> as one sign.'; ligatures.append(help);
		const reader = element('div', 'rb-cs-font-reader'); reader.append(element('span', '', 'Also used by '));
		const readerLink = element('button', 'rb-settings-link', 'Reader mode'); readerLink.type = 'button'; readerLink.addEventListener('click', () => ctx.openPage('Editor > Reader Mode'));
		reader.append(readerLink);
		form.append(first, options, sizes, ligatures, reader);
		body.append(form);
		const preview = element('div', 'rb-cs-preview rb-cs-font-sample'), sample = element('div', 'rb-font-sample'); editorFont(sample);
		sample.contentEditable = 'plaintext-only'; sample.spellcheck = false; sample.setAttribute('role', 'textbox');
		sample.setAttribute('aria-multiline', 'true'); sample.setAttribute('aria-label', 'Editor');
		for (const line of ['Rocketbrain opens your projects', 'and databases in one window.', '', 'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ' 0123456789 (){}[]', ' +-*/= .,;:!? #&$%@|^']) sample.append(element('div', 'rb-font-sample-line', line));
		preview.append(sample, element('div', 'rb-font-preview-note', 'Type here to try the font'));
		body.append(preview);
	};
	const renderBody = (body: HTMLElement) => {
		body.append(renderHeader());
		if (!current) {
			body.append(element('p', 'rb-cs-intro', 'Set the colors and fonts of the code editor and the consoles here:'));
			const links = element('div', 'rb-settings-group-links rb-cs-links');
			for (const page of scheme.pages) {
				const link = element('button', 'rb-settings-group-link', page); link.type = 'button';
				link.addEventListener('click', () => ctx.openPage(`Editor > Color Scheme > ${page}`)); links.append(link);
			}
			body.append(links); return;
		}
		if (current === 'Color Scheme Font' || current === 'Console Font') { renderFontPage(body); return; }
		const state = stateOf(current), row = scheme.byId.get(`${current}: ${state.selected ?? ''}`);
		const main = element('div', 'rb-cs-main'), side = element('div', 'rb-cs-side');
		const tree = renderTree(), preview = renderPreview();
		main.classList.toggle('rb-cs-wide', current === 'Diff & Merge');
		main.classList.toggle('rb-cs-fill', !preview && current !== 'By Scope');
		if (current === 'By Scope') {
			const column = element('div', 'rb-cs-scope-column');
			const manage = element('button', 'rb-clone-button rb-cs-manage', 'Manage Scopes…'); manage.type = 'button';
			manage.addEventListener('click', () => ctx.openPage('Appearance & Behavior > Scopes'));
			column.append(tree, manage); main.append(column, side);
		} else main.append(tree, side);
		if (row) side.append(renderPanel(row));
		body.append(main); if (preview) body.append(preview);
	};
	const refresh = () => {
		const body = ctx.content.querySelector('.rb-cs') as HTMLElement | null;
		if (!body) return;
		const tree = body.querySelector('.rb-cs-tree') as HTMLElement | null, preview = body.querySelector('.rb-cs-preview') as HTMLElement | null;
		const focused = body.ownerDocument?.activeElement as HTMLElement | null;
		const label = focused && body.contains(focused) ? focused.getAttribute('aria-label') ?? (focused.parentElement?.textContent || '') : undefined;
		const treeFocus = Boolean(tree && focused === tree), [treeTop, previewTop, previewLeft] = [tree?.scrollTop ?? 0, preview?.scrollTop ?? 0, preview?.scrollLeft ?? 0];
		body.replaceChildren(); renderBody(body);
		const nextTree = body.querySelector('.rb-cs-tree') as HTMLElement | null, nextPreview = body.querySelector('.rb-cs-preview') as HTMLElement | null;
		if (nextTree) nextTree.scrollTop = treeTop;
		if (nextPreview) { nextPreview.scrollTop = previewTop; nextPreview.scrollLeft = previewLeft; }
		if (treeFocus) nextTree?.focus();
		else if (label) for (const control of Array.from(body.querySelectorAll<HTMLElement>('button, input, select')))
			if ((control.getAttribute('aria-label') ?? (control.parentElement?.textContent || '')) === label) { control.focus(); break; }
	};
	const pageName = (id: string) => id.slice(colorSchemePagePrefix.length);
	const rowsOf = (id: string) => scheme.rows.get(pageName(id)) ?? [];
	return {
		// The colors code has now, for the previews of the Code Style pages.
		showCodeColors(target: HTMLElement) {
			const rules = tokenRules();
			for (const [name, scope] of Object.entries({ word: 'keyword.control', comment: 'comment.line', string: 'string.quoted', number: 'constant.numeric', note: 'entity.other.attribute-name' })) {
				const hex = hexText(resolveSchemeStyle(rules, [scope]).foreground ?? '');
				if (hex) target.style.setProperty?.(`--rb-code-${name}`, `#${hex}`); else target.style.removeProperty?.(`--rb-code-${name}`);
			}
		},
		owns: (id: string) => id.startsWith(colorSchemePagePrefix),
		/** Opens a page with one of its attributes chosen. */
		show(page: string, path: string) { const row = scheme.byId.get(`${page}: ${path}`); if (row) goTo(row); else ctx.openPage(`Editor > Color Scheme > ${page}`); },
		render(id: string) {
			const page = pageName(id);
			if (page !== current) menuOpen = false;
			current = page;
			ctx.content.replaceChildren();
			const body = element('div', 'rb-cs'); renderBody(body);
			ctx.content.append(element('h3', 'rb-settings-heading', ['Editor', 'Color Scheme', ...page ? [page] : []].join(' › ')), body);
		},
		changed: (id: string) => rowsOf(id).some(row => bound(row) && own(row) !== own(row, true)),
		// Revert changes puts back the saved values of the page's own attributes only.
		revert(id: string) {
			for (const row of rowsOf(id)) {
				if (!bound(row) || own(row) === own(row, true)) continue;
				for (const key of Object.values(row.colors ?? {})) putColor(key, ownColor(key, true));
				if (!row.scopes) continue;
				const rule = ownRule(row, true), semantic = ownSemantic(row, true);
				putStyle(row, rule?.settings ?? (semantic && semanticStyle(semantic)), Boolean(rule?.name?.endsWith(inheritedSuffix)));
			}
			keepOthers();
			for (const row of rowsOf(id)) detached.delete(row);
			opened.clear();
		},
	};
}
// END ROCKETBRAIN COLOR SCHEME PAGES
