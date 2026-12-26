import { codeStyleHeader, codeStyleTabStrip, optionKeys } from './rocketbrainCodeStylePage.js';

// BEGIN ROCKETBRAIN SQL CODE STYLE PAGE
// Editor > Code Style > SQL > General as recorded in DataGrip 2026.3 (orig-dg/settings-sql-general-*-0242.png, the option
// tables in orig-dg/sql-general-*-0242-table.json with their choices in -choices.json, summed up in
// orig-dg/sql-general-rows-0242.txt): Scheme with its actions, Set from…, the Indents Detection warning, Disable formatting,
// Preview dialect, and eight tabs. A tab holds an option table on the left and a preview on the right; Tabs and Indents and
// Code Generation are forms. The rows are those of the formatter (src/db/sql-layout/options.js, compared by
// test/desktop-workbench-sql-code-style.test.js) and stand together in one setting, rocketbrain.sql.codeStyle; Tabs and Indents are
// the editor settings of the SQL languages. The preview is laid out by the formatter itself (src/db/sql-code-style-preview.js).

type SqlOptionChoice = readonly [label: string, value: number];
// Without choices it is a check box. field: the name in the setting and in the code style files of the original.
export type SqlOptionRow = readonly [label: string, field: string, usual: number | boolean, choices?: readonly SqlOptionChoice[]];
type SqlOptionGroup = readonly [name: string, rows: readonly SqlOptionRow[]];
export type SqlCodeStyle = Readonly<Record<string, unknown>>;

const sqlCases: readonly SqlOptionChoice[] = [['Do not change', 0], ['To lower', 1], ['To upper', 2], ['To title', 5]];
const sqlTypeCases: readonly SqlOptionChoice[] = [['Do not change', 0], ['As keywords', 3], ['As identifiers', 4], ['To lower', 1], ['To upper', 2], ['To title', 5]];
const sqlCommas: readonly SqlOptionChoice[] = [['Auto', 0], ['To begin', 1], ['To end', 2]];
const sqlYesNo: readonly SqlOptionChoice[] = [['Do not change', 0], ['Yes', 1], ['No', 2]];
const sqlPlaces: readonly SqlOptionChoice[] = [['As in common', -1], ['Do not change', 0], ['Same line', 1], ['New line', 101]];
const sqlOpenings: readonly SqlOptionChoice[] = [['Do not change', 0], ['On the same line', 1], ['Aligned', 3], ['Indented', 4]];
const sqlContents: readonly SqlOptionChoice[] = [['Do not change', 0], ['Same line aligned', 1], ['Wrapped unindented', 2], ['Wrapped aligned', 3], ['Wrapped indented', 4]];
const sqlWraps: readonly SqlOptionChoice[] = [['Do not change', 0], ['Chop', 1], ['Chop if long', 2], ['Wrap if long', 3]];
const sqlOwnCommas: readonly SqlOptionChoice[] = [['As in common', -1], ['Auto', 0], ['To begin', 1], ['To end', 2]];
const sqlClosings: readonly SqlOptionChoice[] = [['Do not change', 0], ['At the end', 1], ['Unindented', 2], ['To begin', 3], ['Under opening', 4], ['Under elements', 6]];
const sqlLines: readonly SqlOptionChoice[] = [['No', 0], ['1', 1], ['2', 2], ['3', 3]];

export const sqlCodeStyleTables: Record<string, readonly SqlOptionGroup[]> = {
	'Case': [
		['Word Case', [
			['Keywords', 'KEYWORD_CASE', 0, sqlCases], ['Identifiers', 'IDENTIFIER_CASE', 0, sqlCases], ['Built-in types', 'TYPE_CASE', 0, sqlTypeCases],
			['Custom types', 'CUSTOM_TYPE_CASE', 4, sqlTypeCases],
			['Aliases', 'ALIAS_CASE', 0, [['Do not change', 0], ['As identifiers', 4], ['To lower', 1], ['To upper', 2], ['To title', 5]]],
			['Built-in functions', 'BUILT_IN_CASE', 3, [['Do not change', 0], ['As keywords', 3], ['As identifiers', 4], ['To lower', 1], ['To upper', 2]]],
			['Quoted identifiers', 'QUOTED_IDENTIFIER_CASE', 0, sqlCases], ['Use original case', 'ORIGINAL_CASE', false],
		]],
		['Quotation', [
			['Identifier quotation', 'QUOTE_IDENTIFIER', 0, [['Do not change', 0], ['Unquote', 1], ['Quote', 2]]],
			['Quotation character', 'QUOTE_TYPE', 0, [['Auto', 0], ['"Double Quotes" or another', 10], ['"Double Quotes" only', 11], ['[Brackets] or "Double Quotes"', 20], ['[Brackets] only', 21], ['`Grave Accents` or "Double Quotes"', 30], ['`Grave Accents` only', 31]]],
		]],
	],
	'Queries': [
		['Common', [
			['Align the first word of clause', 'QUERY_SECTION_1ST_WORD_ALIGN', 1, [['Do not change', 0], ['To left', 1], ['To left with indent', 2], ['To right', 8]]],
			['Place clause elements on', 'QUERY_EL_LINE', 1, [['Do not change', 0], ['Same line', 1], ['New line', 101]]],
			['Place comma', 'QUERY_EL_COMMA', 0, sqlCommas],
			['Collapse short statement', 'QUERY_IN_ONE_STRING', 2, [['Do not change', 0], ['Never', 1], ['Subqueries only', 2], ['Always', 3]]],
			['Keep section elements under section header', 'QUERY_TRUE_INDENT', true], ['Align section elements', 'QUERY_ALIGN_ELEMENTS', true],
			['Align line comments at right of elements', 'QUERY_ALIGN_LINE_COMMENTS', true],
		]],
		['INSERT statement and VALUES clause', [
			['Place INTO on the new line', 'INSERT_INTO_NL', 0, sqlYesNo], ['Place INTO clause elements on', 'INSERT_TABLE_EL_LINE', -1, sqlPlaces],
			['Place VALUES clause elements (rows) on', 'INSERT_VALUES_EL_LINE', -1, sqlPlaces],
			['Place the opening parenthesis', 'INSERT_OPENING', 1, sqlOpenings], ['Place columns or values', 'INSERT_CONTENT', 1, sqlContents],
			['Place the closing parenthesis', 'INSERT_CLOSING', 1, [['Do not change', 0], ['At the end', 1], ['To begin', 3], ['Under opening', 4], ['Under elements', 6]]],
			['Wrap columns or values', 'INSERT_EL_WRAP', 3, sqlWraps], ['Place comma', 'INSERT_EL_COMMA', -1, sqlOwnCommas],
			['Spaces within parentheses', 'INSERT_SPACE_WITHIN_PARENTHESES', false],
			['Collapse short multi-row values', 'INSERT_COLLAPSE_MULTI_ROW_VALUES', false], ['Align multi-row VALUES', 'INSERT_MATRIX_ALIGN', false],
			['Align multi-row VALUES with INSERT', 'INSERT_MATRIX_INCLUDING_HEADER', false],
			['Align multi-row VALUES percentile', 'INSERT_MATRIX_MODE', 0, [['Auto', 0], ['90', 90], ['95', 95], ['98', 98], ['All (don\'t break)', 100]]],
			['Align multi-row VALUES minimal increase threshold', 'INSERT_MATRIX_MIN_WIDENING_THRESHOLD', 3, [['No', 0], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7]]],
			['Align multi-row VALUES break threshold', 'INSERT_MATRIX_BREAK_THRESHOLD', 7, [['No', 0], ['1', 1], ['3', 3], ['7', 7], ['15', 15], ['30', 30]]],
		]],
		['UPDATE statement', [
			['Place elements on', 'SET_EL_LINE', -1, sqlPlaces], ['Wrap elements', 'SET_EL_WRAP', 1, sqlWraps],
			['Place comma', 'SET_EL_COMMA', -1, sqlOwnCommas], ['Align `=`', 'SET_ALIGN_EQUAL_SIGN', true],
		]],
		['WITH clause', [
			['Place elements on', 'WITH_EL_LINE', -1, sqlPlaces],
			['Wrap subqueries', 'WITH_EL_WRAP', 1, [['Do not change', 0], ['Chop', 1], ['Chop if long', 2]]],
			['Place comma', 'WITH_EL_COMMA', -1, [['As in common', -1], ['Auto', 0], ['To begin', 1], ['In the middle', 3], ['To end', 2]]],
			['Align AS', 'WITH_ALIGN_AS', false],
		]],
		['SELECT clause', [
			['Place elements on', 'SELECT_EL_LINE', -1, sqlPlaces], ['Wrap elements', 'SELECT_EL_WRAP', 1, sqlWraps],
			['Place comma', 'SELECT_EL_COMMA', -1, sqlOwnCommas], ['New line after ALL, DISTINCT', 'SELECT_NEW_LINE_AFTER_ALL_DISTINCT', false],
			['Keep elements on one line if ≤', 'SELECT_KEEP_N_ITEMS_IN_LINE', 7, [['0', 0], ['1', 1], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7]]],
			['Use AS', 'SELECT_USE_AS_WORD', 0, [['Do not change', 0], ['Add always', 1], ['Remove', 2]]], ['Align AS', 'SELECT_ALIGN_AS', true],
			['Treat asterisk as a regular element', 'SELECT_ASTERISK_REGULAR', false],
		]],
		['FROM clause', [
			['Place elements on', 'FROM_EL_LINE', -1, sqlPlaces], ['Wrap elements', 'FROM_EL_WRAP', 1, sqlWraps],
			['Place comma', 'FROM_EL_COMMA', -1, sqlOwnCommas], ['Wrap the first JOIN', 'FROM_WRAP_JOIN_1', true],
			['Wrap the next JOIN', 'FROM_WRAP_JOIN_2', true], ['Indent JOIN', 'FROM_INDENT_JOIN', true],
			['Place JOIN in join-only queries under', 'FROM_ONLY_JOIN_INDENT', -1, [['Table (as usual)', -1], ['FROM indented', 1], ['FROM', 2]]],
			['Align joined tables', 'FROM_ALIGN_JOIN_TABLES', false], ['Align table aliases', 'FROM_ALIGN_ALIASES', false],
			['Wrap ON/USING', 'FROM_WRAP_ON', false],
			['Place ON/USING under', 'FROM_PLACE_ON', 20, [['JOIN', 10], ['JOIN indented', 11], ['JOIN continuously indented', 12], ['Table', 20], ['Table indented', 21]]],
		]],
		['WHERE and HAVING clauses', [
			['Place elements on', 'WHERE_EL_LINE', -1, sqlPlaces], ['Wrap elements', 'WHERE_EL_WRAP', 1, sqlWraps],
			['Place top-level AND/OR', 'WHERE_EL_BOUND', 1, sqlCommas],
		]],
		['GROUP BY and ORDER BY clauses', [
			['Place elements on', 'ORDER_EL_LINE', -1, sqlPlaces], ['Wrap elements', 'ORDER_EL_WRAP', 3, sqlWraps],
			['Place comma', 'ORDER_EL_COMMA', -1, sqlOwnCommas], ['Align ASC/DESC', 'ORDER_ALIGN_ASC_DESC', false],
		]],
		['Subquery', [
			['Place the opening parenthesis', 'SUBQUERY_OPENING', 0, sqlOpenings], ['Place subquery', 'SUBQUERY_CONTENT', 0, sqlContents],
			['Place the closing parenthesis', 'SUBQUERY_CLOSING', 0, sqlClosings], ['Space after keyword', 'SUBQUERY_PAR_SPACE_BEFORE', 0, sqlYesNo],
			['Spaces within parentheses', 'SUBQUERY_PAR_SPACE_INSIDE', false],
		]],
	],
	'DDL': [
		['CREATE TABLE', [
			['Place the opening parenthesis', 'TABLE_OPENING', 3, sqlOpenings], ['Place elements', 'TABLE_CONTENT', 4, sqlContents],
			['Place the closing parenthesis', 'TABLE_CLOSING', 4, sqlClosings], ['Collapse when short', 'TABLE_COLLAPSE', false],
		]],
		['ALTER TABLE', [
			['Wrap altering instructions', 'TABLE_ALTER_INSTRUCTION_WRAP', 1, sqlYesNo],
			['Indent altering instructions', 'TABLE_ALTER_INSTRUCTION_INDENT', true], ['Align altering instructions', 'TABLE_ALTER_INSTRUCTION_ALIGN', true],
			['Wrap altered items', 'TABLE_ALTER_ITEM_WRAP', 0, sqlYesNo], ['Indent altered items', 'TABLE_ALTER_ITEM_INDENT', true],
			['Align altered items', 'TABLE_ALTER_ITEM_ALIGN', true],
		]],
		['CREATE or ALTER TABLE', [
			['Align types', 'TABLE_TYPES_ALIGN', true], ['Align defaults', 'TABLE_DEFAULTS_ALIGN', true],
			['Align nullabilities', 'TABLE_NULLABILITIES_ALIGN', true],
		]],
		['CONSTRAINT', [
			['Wrap CONSTRAINT', 'CONSTRAINT_WRAP_1', true], ['Wrap KEY/CHECK', 'CONSTRAINT_WRAP_2', false], ['Wrap REFERENCES', 'CONSTRAINT_WRAP_3', false],
			['Wrap cascade and deferrability', 'CONSTRAINT_WRAP_4', false],
		]],
		['CREATE SCHEMA', [
			['Indent content', 'CREATE_SCHEMA_CONTENT_INDENT', true],
			['Minimum blank lines between declaration', 'CREATE_SCHEMA_BLANK_LINES_MIN', 1, sqlLines],
			['Maximum blank lines between declaration', 'CREATE_SCHEMA_BLANK_LINES_MAX', 1, sqlLines],
		]],
		['Views', [
			['Wrap AS', 'VIEW_WRAP_AS', false], ['Wrap the beginning of the query', 'VIEW_WRAP_QUERY', true], ['Indent query', 'VIEW_INDENT_QUERY', false],
		]],
		['Postfix options', [
			['Wrap first option', 'POST_OPT_WRAP_1', false], ['Wrap next option', 'POST_OPT_WRAP_2', true], ['Indent options', 'POST_OPT_INDENT', true],
			['Align options', 'POST_OPT_ALIGN', true],
		]],
	],
	'Code': [
		['Script', [
			['Wrap command-ending semicolon', 'SCRIPT_STMT_SEMICOLON_WRAP', 0, sqlYesNo],
			['Add blank lines after commands', 'SCRIPT_STMT_FOLLOWS_BLANK_LINE', 0, sqlYesNo],
		]],
		['Imperative Commands', [
			['Wrap every statement', 'IMP_COMMON_WRAP_EVERY_STATEMENT', false],
			['Keep blank lines in code', 'IMP_COMMON_KEEP_BLANK_LINES_IN_CODE', 2, sqlLines],
		]],
		['Declared variables', [
			['Wrap section', 'IMP_DECLARE_CONTENT_WRAP', true], ['Wrap variables', 'IMP_DECLARE_EL_WRAP', 0, sqlWraps],
			['Align types', 'IMP_DECLARE_ALIGN_TYPE', true], ['Align assignments', 'IMP_DECLARE_ALIGN_EQ', true],
			['Align expressions', 'IMP_DECLARE_ALIGN_DEFAULT', false],
		]],
		['Routine arguments', [
			['Place the opening parenthesis', 'ROUTINE_ARG_OPENING', 1, sqlOpenings], ['Place elements', 'ROUTINE_ARG_CONTENT', 0, sqlContents],
			['Place the closing parenthesis', 'ROUTINE_ARG_CLOSING', 0, sqlClosings], ['Wrap elements', 'ROUTINE_ARG_WRAP', 3, sqlWraps],
			['Place comma', 'ROUTINE_ARG_COMMA', 0, sqlCommas], ['Spaces within parentheses', 'ROUTINE_ARG_SPACE_WITHIN_PARENTHESES', false],
			['Align types', 'ROUTINE_ARG_ALIGN_TYPES', false],
		]],
		['Routine statement', [
			['Wrap AS', 'ROUTINE_AS_WRAP', false], ['Wrap opening $$', 'ROUTINE_PG_L_QUOTE_WRAP_BEFORE', true],
			['Wrap the content after opening $$', 'ROUTINE_PG_L_QUOTE_WRAP_AFTER', true], ['Wrap before closing $$', 'ROUTINE_PG_R_QUOTE_WRAP_BEFORE', true],
			['Wrap options after closing $$', 'ROUTINE_PG_R_QUOTE_WRAP_AFTER', false],
		]],
		['IF … THEN … ELSE', [
			['Wrap THEN', 'IMP_IF_THEN_WRAP_THEN', false], ['Wrap ELSE', 'IMP_IF_THEN_WRAP_ELSE', true], ['Wrap inner code', 'IMP_IF_THEN_WRAP_INNER', true],
			['Indent THEN and ELSE', 'IMP_IF_THEN_INDENT_THEN_ELSE', false], ['Indent END IF', 'IMP_IF_THEN_INDENT_END', false],
			['Collapse when short', 'IMP_IF_THEN_COLLAPSE', true],
		]],
		['Loops', [
			['Wrap LOOP', 'IMP_LOOP_LOOP_WRAP', true], ['Indent LOOP', 'IMP_LOOP_LOOP_INDENT', true], ['Indent END LOOP', 'IMP_LOOP_END_INDENT', false],
			['Collapse when short', 'IMP_LOOP_COLLAPSE', false],
		]],
	],
	'Expressions': [
		['Cortege', [
			['Add space before `(`', 'CORTEGE_SPACE_BEFORE_L_PAREN', true], ['Space within parentheses', 'CORTEGE_SPACE_WITHIN_PARENTHESES', false],
			['Place comma to begin', 'CORTEGE_COMMA_1ST', false], ['Space before comma', 'CORTEGE_SPACE_BEFORE_COMMA', false],
			['Space after comma', 'CORTEGE_SPACE_AFTER_COMMA', true],
		]],
		['Binary expression', [
			['Use spaces around operators', 'EXPR_SPACE_AROUND_OPERATOR', 1, sqlYesNo],
			['Align operands in binary expressions', 'EXPR_BINARY_OP_ALIGN', true],
			['Space within parenthesized sub-expressions', 'EXPR_SPACE_WITHIN_PARENTHESES', false],
		]],
		['Function or procedure call', [
			['Space within parentheses', 'EXPR_CALL_SPACE_INSIDE_PARENTHESES', false], ['Space before comma', 'EXPR_CALL_SPACE_BEFORE_COMMA', false],
			['Space after comma', 'EXPR_CALL_SPACE_AFTER_COMMA', true],
		]],
		['CASE clause', [
			['Wrap WHEN', 'EXPR_CASE_WHEN_WRAP', true], ['Indent WHEN if wrapped', 'EXPR_CASE_WHEN_INDENT', true],
			['Wrap THEN', 'EXPR_CASE_THEN_WRAP', false], ['Align THEN', 'EXPR_CASE_THEN_ALIGN', false],
			['Align ELSE under THEN when THEN aligned', 'EXPR_CASE_ELSE_ALIGN_THEN', false],
			['Align END', 'EXPR_CASE_END', 0, [['Do not change', 0], ['Align with CASE', 1], ['Align with WHEN', 2], ['To end', 3]]],
			['Keep new line after THEN, ELSE', 'EXPR_CASE_KEEP_NL_AFTER_THEN', false], ['Collapse short clause', 'EXPR_CASE_COLLAPSE', true],
		]],
	],
	'Wrapping': [
		['Keep when reformatting', [
			['Line breaks', 'common.KEEP_LINE_BREAKS', true], ['Comment at first column', 'common.KEEP_FIRST_COLUMN_COMMENT', true],
		]],
	],
};
// These change nothing in the original either, as far as was seen; the rows stay grey.
export const sqlRowsWithoutEffect: ReadonlySet<string> = new Set(['ORIGINAL_CASE', 'ALIAS_CASE', 'QUERY_TRUE_INDENT', 'TABLE_ALTER_INSTRUCTION_ALIGN', 'TABLE_ALTER_ITEM_ALIGN', 'CORTEGE_COMMA_1ST', 'EXPR_CASE_KEEP_NL_AFTER_THEN']);
export const sqlCodeStyleTabs = ['Case', 'Queries', 'DDL', 'Code', 'Expressions', 'Tabs and Indents', 'Wrapping', 'Code Generation'];
// The names that the windows for tables give to what they make, with an example of each.
const sqlNameTemplates = [['Primary key:', 'PRIMARY_KEY_NAME_TEMPLATE', '{table}_pk', 'table1_pk'], ['Foreign key:', 'FOREIGN_KEY_NAME_TEMPLATE', '{table}_{ref_table}_{ref_columns}_fk', 'table1_rtable2_rcol1_rcol2_fk'],
	['Index:', 'INDEX_NAME_TEMPLATE', '{table}_{columns}_{unique?u:}index', 'table1_col1_col2_uindex']] as const;
// The dialects that the formatter reads in a way of their own.
const sqlPreviewDialects = ['DuckDB', 'MariaDB', 'Microsoft SQL Server', 'MySQL', 'Oracle', 'PostgreSQL', 'SQL2016', 'SQLite'];
/** The languages of the editor that hold SQL. They share the page, and the indents are written for each. */
export const sqlStyleLanguages = ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'];
export const sqlCodeStyleSearchText = (): string => [...sqlCodeStyleTabs, ...Object.values(sqlCodeStyleTables).flatMap(groups => groups.flatMap(([group, rows]) => [group, ...rows.map(([label]) => label)])),
	'Use tab character', 'Smart tabs', 'Tab size:', 'Indent:', 'Continuation indent:', 'Keep indents on empty lines', 'Disable formatting', 'Preview dialect:', ...sqlNameTemplates.map(([label]) => label)].join('\n');
export const sqlStyleKey = 'rocketbrain.sql.codeStyle';
const sqlCodeStyleTabKey = 'rocketbrain.workbench.settings.sqlCodeStyleTab.v1';

/** What a setting holds, as fields of a style. */
export const sqlStyleFrom = (value: unknown): SqlCodeStyle => value && typeof value === 'object' && !Array.isArray(value) ? value as SqlCodeStyle : {};
/** The value of a row: the one of the style if the row can have it. */
export const sqlRowValue = ([, field, usual, choices]: SqlOptionRow, style: SqlCodeStyle): number | boolean => {
	const now = style[field]; return typeof now === typeof usual && (!choices || choices.some(([, value]) => value === now)) ? now as number | boolean : usual;
};
export const sqlChoiceName = (row: SqlOptionRow, style: SqlCodeStyle): string => row[3]?.find(([, value]) => value === sqlRowValue(row, style))?.[0] ?? '';

export interface SqlPreviewText { text: string; words: readonly (readonly [number, number])[] }
export interface SqlPreviewRequest { tab: string; dialect: string; style: SqlCodeStyle; indent?: { size: number; tabSize: number; useTabs: boolean } }
// What the preview shows until the formatter answers, which is without the extension never. The words marked with ^ are keywords.
const previewSample = [
	'^create ^table customer_order',
	'(',
	'    id       ^int         ^not ^null ^primary ^key,',
	'    customer ^varchar(40) ^not ^null,',
	'    placed   ^date',
	');',
	'^select o.customer, count(*) ^as orders',
	'^from customer_order o',
	'^where o.placed >= ^date \'2026-01-01\'',
	'^group ^by o.customer;',
];
const sqlPreviewStart = (style: SqlCodeStyle): SqlPreviewText => {
	const words: [number, number][] = []; let text = '';
	for (const part of previewSample.join('\n').split(/(\^\w+)/)) {
		if (part.startsWith('^')) words.push([text.length, text.length + part.length - 1]);
		text += !part.startsWith('^') ? part : style.KEYWORD_CASE === 2 ? part.slice(1).toUpperCase() : part.slice(1);
	}
	return { text, words };
};

// Fills a preview with a text. Its words are keywords.
export function fillSqlPreview(host: any, preview: HTMLElement, { text, words }: SqlPreviewText, tabSize = 4): void {
	const part = (name: string, value: string): HTMLElement => { const item = host.element('span', name); item.textContent = value; return item; };
	let start = 0, next = 0;
	preview.replaceChildren(...text.replace(/\n$/, '').split('\n').map((line, index) => {
		const row = host.element('div', 'rb-sql-preview-line'); row.setAttribute('data-line', String(index + 1));
		// The originals show spaces as dots in their previews, and a tab character as an arrow as wide as a tab.
		const put = (value: string, name: string) => { for (const piece of value.split(/( +|\t)/)) if (piece) row.append(piece === '\t' ? part('rb-sql-preview-space', `→${' '.repeat(Math.max(0, tabSize - 1))}`) : piece.startsWith(' ') ? part('rb-sql-preview-space', '·'.repeat(piece.length)) : part(name, piece)); };
		let at = 0;
		for (; next < words.length && words[next][0] < start + line.length; next++) {
			const [from, to] = words[next]; put(line.slice(at, from - start), ''); put(line.slice(from - start, to - start), 'rb-sql-preview-keyword'); at = to - start;
		}
		put(line.slice(at), '');
		if (!line) row.textContent = ' ';
		start += line.length + 1;
		return row;
	}));
}

/** A preview whose statements end with a word in a line of its own in place of the semicolon. */
export function sqlEndedBy({ text, words }: SqlPreviewText, end: string): SqlPreviewText {
	const ends = [...text.matchAll(/;(?=\n|$)/g)].map(match => match.index!), move = (at: number) => at + ends.filter(own => own < at).length * end.length;
	return { text: text.replace(/;(?=\n|$)/g, `\n${end}`), words: words.map(([from, to]) => [move(from), move(to)] as const) };
}

export interface SqlPreviewContext {
	sqlStyle(): SqlCodeStyle;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	// An editor setting of one of the languages of SQL.
	languageValue(language: string, key: string): unknown;
}
/** A preview that follows its settings: fill() asks the formatter, and the last answer counts. */
export function createSqlPreview(host: any, ctx: SqlPreviewContext) {
	const pane: HTMLElement = host.element('div', 'rb-sql-preview'); pane.setAttribute('aria-label', 'Preview'); pane.setAttribute('role', 'document');
	let count = 0, isShown = false;
	return { pane, fill(tab: string, dialect: string, done?: (text: SqlPreviewText) => SqlPreviewText): void {
		const style = ctx.sqlStyle(), own = ++count, change = done ?? (text => text), { size, tabSize, useTabs } = sqlIndents(ctx);
		if (!isShown) fillSqlPreview(host, pane, change(sqlPreviewStart(style)), tabSize);
		const request: SqlPreviewRequest = { tab, dialect, style, indent: { size, tabSize, useTabs } };
		void Promise.resolve(ctx.run<SqlPreviewText>(`${sqlStyleKey}.preview`, request)).then(answer => {
			if (own !== count) return;
			if (typeof answer?.text === 'string' && Array.isArray(answer.words)) { isShown = true; fillSqlPreview(host, pane, change(answer), tabSize); }
			else fillSqlPreview(host, pane, change(sqlPreviewStart(style)), tabSize);
		}, () => undefined);
	} };
}
/** The indents of SQL. Indent follows Tab size until it has a value of its own. */
function sqlIndents({ languageValue }: Pick<SqlPreviewContext, 'languageValue'>): { size: number; tabSize: number; useTabs: boolean } {
	const [language] = sqlStyleLanguages, own = languageValue(language, 'editor.indentSize'), tabSize = Number(languageValue(language, 'editor.tabSize')) || 4;
	return { size: typeof own === 'number' ? own : tabSize, tabSize, useTabs: languageValue(language, 'editor.insertSpaces') === false };
}

interface SqlCodeStyleContext extends SqlPreviewContext {
	content: HTMLElement;
	storage(): Storage | undefined;
	stageStyle(style: SqlCodeStyle): void;
	stageLanguage(page: string, language: string, key: string, value: unknown): void;
	detectIndentation(): boolean; disableDetection(): void;
	schemeModified(): boolean;
}

export function createSqlCodeStylePage(host: any, ctx: SqlCodeStyleContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let tab = 'Case', dialect = 'SQL2016';
	try { const stored = ctx.storage()?.getItem(sqlCodeStyleTabKey); if (stored && sqlCodeStyleTabs.includes(stored)) tab = stored; }
	catch { /* storage is optional */ }
	const folded = new Set<string>();
	let selectedRow = '';
	let focusRow = false, focusTab = false;
	let closeHiddenTabs: (() => void) | undefined;
	let pendingFocus: HTMLElement | undefined;
	let refreshScheme: (() => void) | undefined, refreshPreview: (() => void) | undefined;
	// Show Scheme Actions, and what an import had to say.
	let closeMenu: (() => void) | undefined, note = '', focusGear = false;
	let shown: HTMLElement | undefined;
	// reveal is set before render to show the Keywords row and focus it (Settings opened at that setting).
	const page = { isShown: () => shown?.parentElement === ctx.content, reveal: false, keywords: undefined as HTMLSelectElement | undefined, render: () => render(), get tab() { return tab; } };

	// Only what differs from the usual values is written: what was saved in its order, then the rest in the order of the page. So a row that is set back leaves the saved value.
	let saved: string[] | undefined;
	const order = ['DISABLE_FORMATTING', ...Object.values(sqlCodeStyleTables).flatMap(groups => groups.flatMap(([, rows]) => rows.map(([, field]) => field))), ...sqlNameTemplates.map(([, field]) => field)];
	const stage = (field: string, value: unknown, usual: unknown) => {
		const style = ctx.sqlStyle(), names = saved ??= Object.keys(style), { [field]: _, ...rest } = style, next: Record<string, unknown> = value === usual ? rest : { ...rest, [field]: value };
		const place = (name: string) => { const at = names.indexOf(name); return at < 0 ? names.length + order.indexOf(name) : at; };
		ctx.stageStyle(Object.fromEntries(Object.entries(next).sort(([a], [b]) => place(a) - place(b))));
		refreshScheme?.(); refreshPreview?.();
	};

	const indents = (key: string, value: unknown) => { for (const language of sqlStyleLanguages) ctx.stageLanguage('sql-code-style', language, key, value); };
	const restore = () => {
		ctx.stageStyle({});
		for (const language of sqlStyleLanguages) for (const [key, usual] of [['editor.tabSize', 4], ['editor.indentSize', 'tabSize'], ['editor.insertSpaces', true]] as [string, unknown][]) if (ctx.languageValue(language, key) !== usual) ctx.stageLanguage('sql-code-style', language, key, usual);
	};
	// The code style file of an IDE or of a project. What it says of SQL goes into the rows, and Apply writes it.
	const importScheme = async () => {
		const call = 'rocketbrain.desktop.jetbrainsCodeStyle';
		try {
			const found = await ctx.run<{ token: string; entries: readonly { key: string; value: unknown }[] }>(`${call}.chooseAndPreview`);
			if (!found) return;
			void ctx.run(`${call}.cancel`, found.token);
			let count = 0;
			for (const { key, value } of found.entries) {
				const language = /^\[(.+)\]$/.exec(key)?.[1];
				if (key === sqlStyleKey) { ctx.stageStyle(sqlStyleFrom(value)); count++; }
				else if (language && sqlStyleLanguages.includes(language)) {
					for (const name of ['editor.tabSize', 'editor.indentSize', 'editor.insertSpaces']) { const next = sqlStyleFrom(value)[name]; if (next !== undefined) ctx.stageLanguage('sql-code-style', language, name, next); }
					count++;
				}
			}
			note = count ? '' : 'The file has no code style of SQL. An XML file has one when it differs from the usual style.';
		} catch (error) { note = String(error instanceof Error ? error.message : error); }
		if (page.isShown()) render();
	};

	const setTab = (next: string) => {
		tab = next; note = ''; closeHiddenTabs?.(); focusTab = true;
		try { ctx.storage()?.setItem(sqlCodeStyleTabKey, next); } catch { /* storage is optional */ }
		render();
	};

	const renderTable = (body: HTMLElement) => {
		const groups = sqlCodeStyleTables[tab], style = ctx.sqlStyle();
		const table = element('div', 'rb-sql-options'); table.setAttribute('role', 'treegrid');
		table.setAttribute('aria-label', `${tab} options`);
		type Entry = { id: string; group: string; row?: SqlOptionRow; element: HTMLElement; control?: HTMLElement };
		const entries: Entry[] = [];
		for (const [group, rows] of groups) {
			const groupId = `${tab}/${group}`;
			const open = !folded.has(groupId);
			const head = element('div', `rb-sql-option-row rb-sql-option-group${selectedRow === groupId ? ' rb-sql-option-selected' : ''}`);
			head.setAttribute('role', 'row'); head.setAttribute('aria-level', '1'); head.setAttribute('aria-expanded', String(open));
			head.setAttribute('aria-selected', String(selectedRow === groupId));
			const twisty = element('span', `rb-sql-option-twisty codicon ${open ? 'codicon-chevron-down' : 'codicon-chevron-right'}`);
			twisty.addEventListener('click', event => {
				event.stopPropagation();
				if (open) folded.add(groupId); else folded.delete(groupId);
				selectedRow = groupId; focusRow = true; render();
			});
			const name = element('span', 'rb-sql-option-name'); name.textContent = group;
			head.append(twisty, name);
			table.append(head); entries.push({ id: groupId, group: groupId, element: head });
			if (!open) continue;
			rows.forEach((option, index) => {
				const [label, fieldName, usual, choices] = option;
				const id = `${groupId}/${index}`, live = !sqlRowsWithoutEffect.has(fieldName);
				let control: HTMLElement | undefined;
				const row = element('div', `rb-sql-option-row${selectedRow === id ? ' rb-sql-option-selected' : ''}${live ? '' : ' rb-sql-option-fixed'}`);
				row.setAttribute('role', 'row'); row.setAttribute('aria-level', '2'); row.setAttribute('aria-selected', String(selectedRow === id));
				const cell = element('span', 'rb-sql-option-name'); cell.textContent = label; cell.title = label;
				row.append(cell);
				if (!choices) {
					const box = element('input', 'rb-sql-option-check'); box.type = 'checkbox'; box.checked = sqlRowValue(option, style) === true;
					box.disabled = !live; box.setAttribute('aria-label', label); row.append(box);
					if (live) { box.tabIndex = -1; box.addEventListener('change', () => stage(fieldName, box.checked, usual)); control = box; }
				} else if (live) {
					const select = element('select', 'rb-sql-option-select'); select.setAttribute('aria-label', label);
					for (const [choice, value] of choices) {
						const item = element('option', ''); item.textContent = choice; item.value = String(value); select.append(item);
					}
					select.value = String(sqlRowValue(option, style));
					select.addEventListener('change', () => stage(fieldName, Number(select.value), usual));
					select.addEventListener('keydown', event => event.stopPropagation());
					if (fieldName === 'KEYWORD_CASE') {
						page.keywords = select;
						if (page.reveal) { page.reveal = false; pendingFocus = select; }
					}
					row.append(select); control = select;
				} else {
					const text = element('span', 'rb-sql-option-value'); text.textContent = sqlChoiceName(option, style);
					text.setAttribute('aria-disabled', 'true');
					text.title = choices.map(([choice]) => choice).join(', ');
					row.append(text);
				}
				table.append(row); entries.push({ id, group: groupId, row: option, element: row, control });
			});
		}
		const select = (id: string) => { selectedRow = id; focusRow = true; render(); };
		// A click on a row's own control only marks the row: drawing the table again would close the list the click opened.
		const mark = (id: string) => {
			selectedRow = id;
			for (const entry of entries) {
				const on = entry.id === id;
				entry.element.classList.toggle('rb-sql-option-selected', on); entry.element.setAttribute('aria-selected', String(on));
				entry.element.tabIndex = on ? 0 : -1;
			}
		};
		for (const entry of entries) {
			entry.element.tabIndex = entry.id === selectedRow || (!selectedRow && entry === entries[0]) ? 0 : -1;
			entry.element.addEventListener('click', event => {
				if (event?.target && entry.control?.contains(event.target as Node)) mark(entry.id); else select(entry.id);
			});
		}
		table.addEventListener('keydown', event => {
			// Space changes the box of the chosen row, as in the originals.
			const box = entries.find(entry => entry.id === selectedRow)?.control as HTMLInputElement | undefined;
			if (event.key === ' ' && box?.type === 'checkbox') { event.preventDefault(); event.stopPropagation(); box.click(); return; }
			optionKeys(event, entries.map(entry => ({ id: entry.id, group: entry.row ? entry.group : '', folds: !entry.row })), selectedRow, folded, select, select);
		});
		body.append(table);
		// The table is drawn again for a chosen row, and stays where it was.
		table.scrollTop = scrolled.get(tab) ?? 0; table.addEventListener('scroll', () => { scrolled.set(tab, table.scrollTop); });
		if (focusRow) { focusRow = false; pendingFocus = entries.find(entry => entry.id === selectedRow)?.element; }
	};
	const scrolled = new Map<string, number>();

	// change: takes what was typed, and answers whether it can be used. Without it the row is grey.
	const field = (label: string, value: string, form: HTMLElement, change?: (text: string) => boolean) => {
		const row = element('label', 'rb-sql-form-row');
		const name = element('span', 'rb-sql-form-label'); name.textContent = label;
		const input = element('input', 'rb-settings-input rb-sql-form-input'); input.value = value; input.disabled = !change;
		input.setAttribute('aria-label', label.replace(/:$/, ''));
		if (change) input.addEventListener('input', () => { input.setAttribute('aria-invalid', String(!change(input.value.trim()))); });
		row.append(name, input); form.append(row);
		return input;
	};
	const check = (label: string, checked: boolean, form: HTMLElement, { className = 'rb-sql-form-check', change }: { className?: string; change?: (checked: boolean) => void } = {}) => {
		const row = element('label', className);
		const box = element('input', ''); box.type = 'checkbox'; box.checked = checked; box.disabled = !change;
		if (change) box.addEventListener('change', () => change(box.checked));
		const name = element('span', ''); name.textContent = label;
		row.append(box, name); form.append(row);
	};

	const render = () => {
		closeHiddenTabs?.(); closeHiddenTabs = undefined; closeMenu?.(); refreshPreview = undefined;
		page.keywords = undefined;
		if (page.reveal) { tab = 'Case'; folded.delete('Case/Word Case'); selectedRow = 'Case/Word Case/0'; }
		const content = ctx.content;
		content.replaceChildren();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › Code Style › SQL › General';
		content.append(heading);
		const root = element('div', 'rb-sql-code-style');

		const header = codeStyleHeader(host, ctx);
		refreshScheme = header.refresh;
		const setFrom = element('button', 'rb-sql-set-from rb-settings-link'); setFrom.type = 'button'; setFrom.disabled = true;
		setFrom.textContent = 'Set from…';
		root.append(header.schemeRow, setFrom);
		const { actions } = header; actions.disabled = false; actions.setAttribute('aria-haspopup', 'menu'); actions.setAttribute('aria-expanded', 'false');
		if (focusGear) { focusGear = false; pendingFocus = actions; }
		actions.addEventListener('click', () => {
			if (closeMenu) { closeMenu(); actions.focus(); return; }
			const menu = element('div', 'rb-file-colors-add-menu rb-cs-menu'), document = root.ownerDocument; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Scheme Actions');
			// A click elsewhere closes it and still does what it does there.
			const beside = (event: Event) => { const target = event.target as Node; if (!menu.contains(target) && !actions.contains(target)) closeMenu?.(); };
			closeMenu = () => { closeMenu = undefined; document.removeEventListener('pointerdown', beside, true); menu.remove(); actions.setAttribute('aria-expanded', 'false'); };
			for (const [label, run] of [['Duplicate…'], ['Restore Defaults', restore], ['Export'], ['Import Scheme', () => { void importScheme(); }]] as [string, (() => void)?][]) {
				const item = element('button', 'rb-file-colors-add-item'); item.type = 'button'; item.textContent = label; item.setAttribute('role', 'menuitem'); item.disabled = !run;
				if (run) item.addEventListener('click', () => { note = ''; run(); focusGear = true; render(); });
				menu.append(item);
			}
			menu.addEventListener('keydown', event => {
				const items = [...menu.children].filter(item => !(item as HTMLButtonElement).disabled) as HTMLElement[], at = items.indexOf(event.target as HTMLElement);
				if (event.key === 'Escape') { closeMenu?.(); actions.focus(); } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); else return;
				event.preventDefault(); event.stopPropagation();
			});
			header.schemeRow.append(menu); actions.setAttribute('aria-expanded', 'true'); document.addEventListener('pointerdown', beside, true);
			([...menu.children].find(item => !(item as HTMLButtonElement).disabled) as HTMLElement).focus();
		});
		if (note) { const told = element('div', 'rb-sql-indents-warning'); told.setAttribute('role', 'status'); const icon = element('span', 'codicon codicon-warning'), text = element('span', ''); text.textContent = note; told.append(icon, text); root.append(told); }
		if (header.warning) root.append(header.warning);

		const formatRow = element('div', 'rb-sql-format-row');
		check('Disable formatting', ctx.sqlStyle().DISABLE_FORMATTING === true, formatRow, { className: 'rb-sql-disable-formatting', change: checked => stage('DISABLE_FORMATTING', checked, false) });
		const dialectRow = element('label', 'rb-sql-preview-dialect');
		const dialectText = element('span', ''); dialectText.textContent = 'Preview dialect:';
		const dialectSelect = element('select', 'rb-clone-select');
		dialectSelect.setAttribute('aria-label', 'Preview dialect:');
		for (const name of sqlPreviewDialects) { const item = element('option', ''); item.textContent = name; item.value = name; dialectSelect.append(item); }
		dialectSelect.value = dialect;
		dialectSelect.addEventListener('change', () => { dialect = dialectSelect.value; refreshPreview?.(); });
		dialectRow.append(dialectText, dialectSelect);
		formatRow.append(dialectRow);
		root.append(formatRow);

		const strip = codeStyleTabStrip(host, { names: sqlCodeStyleTabs, selected: tab, label: 'SQL code style', select: setTab });
		closeHiddenTabs = strip.close;
		root.append(strip.element);

		const body = element('div', `rb-sql-tab-body${tab === 'Code Generation' ? ' rb-sql-tab-body-form' : ''}`);
		body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-label', tab);
		if (tab === 'Code Generation') {
			const form = element('div', 'rb-sql-form rb-sql-form-wide'), style = ctx.sqlStyle();
			for (const [label, name, usual, example] of sqlNameTemplates) {
				const now = style[name];
				field(label, typeof now === 'string' && now ? now : usual, form, text => { stage(name, text || usual, usual); return true; }).title = `For example: ${example}`;
			}
			body.append(form);
		} else {
			const preview = createSqlPreview(host, ctx);
			refreshPreview = () => preview.fill(tab, dialect);
			if (tab === 'Tabs and Indents') {
				const form = element('div', 'rb-sql-form'), { size, tabSize, useTabs } = sqlIndents(ctx);
				const write = (key: string, value: unknown) => { indents(key, value); refreshScheme?.(); refreshPreview?.(); };
				const number = (use: (value: number) => void) => (text: string) => { const isRight = /^\d{1,2}$/.test(text) && Number(text) > 0 && Number(text) <= 32; if (isRight) use(Number(text)); return isRight; };
				check('Use tab character', useTabs, form, { change: checked => write('editor.insertSpaces', !checked) });
				check('Smart tabs', false, form, { className: 'rb-sql-form-check rb-sql-form-indent' });
				// A new Tab size leaves Indent as it was.
				field('Tab size:', String(tabSize), form, number(value => { const indent = sqlIndents(ctx).size; write('editor.tabSize', value); write('editor.indentSize', indent); }));
				field('Indent:', String(size), form, number(value => write('editor.indentSize', value)));
				field('Continuation indent:', '8', form);
				check('Keep indents on empty lines', false, form);
				body.append(form);
			} else renderTable(body);
			body.append(preview.pane);
			refreshPreview();
		}
		root.append(body);
		content.append(root); shown = root;
		strip.settle();
		if (focusTab) { focusTab = false; pendingFocus = strip.current; }
		const target = pendingFocus; pendingFocus = undefined;
		target?.focus();
	};

	return page;
}
// END ROCKETBRAIN SQL CODE STYLE PAGE
