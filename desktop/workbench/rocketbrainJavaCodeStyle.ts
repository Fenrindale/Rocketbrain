import type { MiscRow } from './rocketbrainDatabaseMiscPages.js';
// BEGIN ROCKETBRAIN JAVA CODE STYLE
// Editor > Code Style > Java: the settings behind the rows of its tabs (rocketbrainCodeStyleLanguagePages.ts draws them), its previews and the two
// tables of Imports. All of them stand in one setting, rocketbrain.java.codeStyle, with the names that IntelliJ IDEA's scheme files have; only what
// differs from the usual value is written. src/java/code-style.js has the same rows for the formatter; test/desktop-java-code-style-page.test.js
// compares them. A row without a name here changes nothing in Rocketbrain and stays gray.

export const javaStyleKey = 'rocketbrain.java.codeStyle';
// The names tab by tab, in the order of the rows there. "-" is a gray row, or an indent, which is a setting of the editor.
const javaStyleFields: Record<string, string> = {
	'Tabs and Indents': `
		- SMART_TABS - - CONTINUATION_INDENT_SIZE KEEP_INDENTS_ON_EMPTY_LINES LABEL_INDENT_SIZE LABEL_INDENT_ABSOLUTE DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS
		USE_RELATIVE_INDENTS`,
	'Spaces': `
		SPACE_BEFORE_METHOD_PARENTHESES SPACE_BEFORE_METHOD_CALL_PARENTHESES SPACE_BEFORE_IF_PARENTHESES SPACE_BEFORE_FOR_PARENTHESES SPACE_BEFORE_WHILE_PARENTHESES
		SPACE_BEFORE_SWITCH_PARENTHESES SPACE_BEFORE_TRY_PARENTHESES SPACE_BEFORE_CATCH_PARENTHESES SPACE_BEFORE_SYNCHRONIZED_PARENTHESES
		SPACE_BEFORE_ANOTATION_PARAMETER_LIST SPACE_BEFORE_DECONSTRUCTION_LIST SPACE_AROUND_ASSIGNMENT_OPERATORS SPACE_AROUND_LOGICAL_OPERATORS
		SPACE_AROUND_EQUALITY_OPERATORS SPACE_AROUND_RELATIONAL_OPERATORS SPACE_AROUND_BITWISE_OPERATORS SPACE_AROUND_ADDITIVE_OPERATORS SPACE_AROUND_MULTIPLICATIVE_OPERATORS
		SPACE_AROUND_SHIFT_OPERATORS SPACE_AROUND_UNARY_OPERATOR SPACE_AROUND_LAMBDA_ARROW SPACE_AROUND_METHOD_REF_DBL_COLON SPACE_BEFORE_CLASS_LBRACE
		SPACE_BEFORE_METHOD_LBRACE SPACE_BEFORE_IF_LBRACE SPACE_BEFORE_ELSE_LBRACE SPACE_BEFORE_FOR_LBRACE SPACE_BEFORE_WHILE_LBRACE SPACE_BEFORE_DO_LBRACE
		SPACE_BEFORE_SWITCH_LBRACE SPACE_BEFORE_TRY_LBRACE SPACE_BEFORE_CATCH_LBRACE SPACE_BEFORE_FINALLY_LBRACE SPACE_BEFORE_SYNCHRONIZED_LBRACE
		SPACE_BEFORE_ARRAY_INITIALIZER_LBRACE SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE SPACE_BEFORE_ELSE_KEYWORD SPACE_BEFORE_WHILE_KEYWORD SPACE_BEFORE_CATCH_KEYWORD
		SPACE_BEFORE_FINALLY_KEYWORD SPACE_WITHIN_BRACES SPACE_WITHIN_BRACKETS SPACE_WITHIN_ARRAY_INITIALIZER_BRACES SPACE_WITHIN_EMPTY_ARRAY_INITIALIZER_BRACES
		SPACE_WITHIN_PARENTHESES SPACE_WITHIN_METHOD_PARENTHESES SPACE_WITHIN_EMPTY_METHOD_PARENTHESES SPACE_WITHIN_METHOD_CALL_PARENTHESES
		SPACE_WITHIN_EMPTY_METHOD_CALL_PARENTHESES SPACE_WITHIN_IF_PARENTHESES SPACE_WITHIN_FOR_PARENTHESES SPACE_WITHIN_WHILE_PARENTHESES SPACE_WITHIN_SWITCH_PARENTHESES
		SPACE_WITHIN_TRY_PARENTHESES SPACE_WITHIN_CATCH_PARENTHESES SPACE_WITHIN_SYNCHRONIZED_PARENTHESES SPACE_WITHIN_CAST_PARENTHESES SPACE_WITHIN_ANNOTATION_PARENTHESES
		SPACES_WITHIN_ANGLE_BRACKETS SPACE_WITHIN_RECORD_HEADER SPACE_WITHIN_DECONSTRUCTION_LIST SPACES_INSIDE_BLOCK_BRACES_WHEN_BODY_IS_PRESENT SPACE_BEFORE_QUEST
		SPACE_AFTER_QUEST SPACE_BEFORE_COLON SPACE_AFTER_COLON SPACE_AFTER_COMMA_IN_TYPE_ARGUMENTS SPACE_BEFORE_TYPE_PARAMETER_LIST
		SPACE_AFTER_CLOSING_ANGLE_BRACKET_IN_TYPE_ARGUMENT SPACE_BEFORE_COMMA SPACE_AFTER_COMMA SPACE_BEFORE_SEMICOLON SPACE_AFTER_SEMICOLON SPACE_AFTER_TYPE_CAST
		SPACE_AROUND_ANNOTATION_EQ SPACE_BEFORE_COLON_IN_FOREACH STRIP_WHITESPACE_FROM_BLANK_LINES_IN_TEXT_BLOCKS SPACE_INSIDE_ONE_LINE_ENUM_BRACES
		SPACE_BEFORE_OPENING_ANGLE_BRACKET_IN_TYPE_PARAMETER SPACE_AROUND_TYPE_BOUNDS_IN_TYPE_PARAMETERS`,
	'Wrapping and Braces': `
		RIGHT_MARGIN - - KEEP_LINE_BREAKS KEEP_FIRST_COLUMN_COMMENT KEEP_CONTROL_STATEMENT_IN_ONE_LINE - KEEP_SIMPLE_BLOCKS_IN_ONE_LINE KEEP_SIMPLE_METHODS_IN_ONE_LINE
		KEEP_SIMPLE_LAMBDAS_IN_ONE_LINE KEEP_SIMPLE_CLASSES_IN_ONE_LINE - CLASS_BRACE_STYLE METHOD_BRACE_STYLE LAMBDA_BRACE_STYLE BRACE_STYLE EXTENDS_LIST_WRAP
		ALIGN_MULTILINE_EXTENDS_LIST EXTENDS_KEYWORD_WRAP THROWS_LIST_WRAP ALIGN_MULTILINE_THROWS_LIST ALIGN_THROWS_KEYWORD THROWS_KEYWORD_WRAP METHOD_PARAMETERS_WRAP
		ALIGN_MULTILINE_PARAMETERS METHOD_PARAMETERS_LPAREN_ON_NEXT_LINE METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE CALL_PARAMETERS_WRAP ALIGN_MULTILINE_PARAMETERS_IN_CALLS
		PREFER_PARAMETERS_WRAP CALL_PARAMETERS_LPAREN_ON_NEXT_LINE CALL_PARAMETERS_RPAREN_ON_NEXT_LINE ALIGN_MULTILINE_METHOD_BRACKETS - METHOD_CALL_CHAIN_WRAP
		WRAP_FIRST_METHOD_IN_CALL_CHAIN ALIGN_MULTILINE_CHAINED_METHODS BUILDER_METHODS KEEP_BUILDER_METHODS_INDENTS WRAP_SEMICOLON_AFTER_CALL_CHAIN IF_BRACE_FORCE
		ELSE_ON_NEW_LINE SPECIAL_ELSE_IF_TREATMENT FOR_STATEMENT_WRAP ALIGN_MULTILINE_FOR FOR_STATEMENT_LPAREN_ON_NEXT_LINE FOR_STATEMENT_RPAREN_ON_NEXT_LINE FOR_BRACE_FORCE
		WHILE_BRACE_FORCE DOWHILE_BRACE_FORCE WHILE_ON_NEW_LINE SWITCH_EXPRESSIONS_WRAP INDENT_CASE_FROM_SWITCH CASE_STATEMENT_ON_NEW_LINE RESOURCE_LIST_WRAP
		ALIGN_MULTILINE_RESOURCES RESOURCE_LIST_LPAREN_ON_NEXT_LINE RESOURCE_LIST_RPAREN_ON_NEXT_LINE CATCH_ON_NEW_LINE FINALLY_ON_NEW_LINE MULTI_CATCH_TYPES_WRAP
		ALIGN_TYPES_IN_MULTI_CATCH BINARY_OPERATION_WRAP ALIGN_MULTILINE_BINARY_OPERATION BINARY_OPERATION_SIGN_ON_NEXT_LINE ALIGN_MULTILINE_PARENTHESIZED_EXPRESSION
		PARENTHESES_EXPRESSION_LPAREN_WRAP PARENTHESES_EXPRESSION_RPAREN_WRAP ASSIGNMENT_WRAP ALIGN_MULTILINE_ASSIGNMENT PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE
		ALIGN_GROUP_FIELD_DECLARATIONS ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS ALIGN_CONSECUTIVE_ASSIGNMENTS ALIGN_SUBSEQUENT_SIMPLE_METHODS TERNARY_OPERATION_WRAP
		ALIGN_MULTILINE_TERNARY_OPERATION TERNARY_OPERATION_SIGNS_ON_NEXT_LINE ARRAY_INITIALIZER_WRAP ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION
		ARRAY_INITIALIZER_LBRACE_ON_NEXT_LINE ARRAY_INITIALIZER_RBRACE_ON_NEXT_LINE MODIFIER_LIST_WRAP ASSERT_STATEMENT_WRAP ASSERT_STATEMENT_COLON_ON_NEXT_LINE
		ENUM_CONSTANTS_WRAP CLASS_ANNOTATION_WRAP METHOD_ANNOTATION_WRAP FIELD_ANNOTATION_WRAP DO_NOT_WRAP_AFTER_SINGLE_ANNOTATION PARAMETER_ANNOTATION_WRAP
		DO_NOT_WRAP_AFTER_SINGLE_ANNOTATION_IN_PARAMETER VARIABLE_ANNOTATION_WRAP ENUM_FIELD_ANNOTATION_WRAP ANNOTATION_PARAMETER_WRAP ALIGN_MULTILINE_ANNOTATION_PARAMETERS
		NEW_LINE_AFTER_LPAREN_IN_ANNOTATION RPAREN_ON_NEW_LINE_IN_ANNOTATION ALIGN_MULTILINE_TEXT_BLOCKS RECORD_COMPONENTS_WRAP ALIGN_MULTILINE_RECORDS
		NEW_LINE_AFTER_LPAREN_IN_RECORD_HEADER RPAREN_ON_NEW_LINE_IN_RECORD_HEADER ANNOTATION_NEW_LINE_IN_RECORD_COMPONENT DECONSTRUCTION_LIST_WRAP
		ALIGN_MULTILINE_DECONSTRUCTION_LIST_COMPONENTS NEW_LINE_AFTER_LPAREN_IN_DECONSTRUCTION_PATTERN RPAREN_ON_NEW_LINE_IN_DECONSTRUCTION_PATTERN`,
	'Blank Lines': `
		KEEP_BLANK_LINES_IN_DECLARATIONS KEEP_BLANK_LINES_IN_CODE KEEP_BLANK_LINES_BEFORE_RBRACE KEEP_BLANK_LINES_BETWEEN_PACKAGE_DECLARATION_AND_HEADER
		BLANK_LINES_BEFORE_PACKAGE BLANK_LINES_AFTER_PACKAGE BLANK_LINES_BEFORE_IMPORTS BLANK_LINES_AFTER_IMPORTS BLANK_LINES_AROUND_CLASS BLANK_LINES_AFTER_CLASS_HEADER
		BLANK_LINES_BEFORE_CLASS_END BLANK_LINES_AFTER_ANONYMOUS_CLASS_HEADER BLANK_LINES_AROUND_FIELD_IN_INTERFACE BLANK_LINES_AROUND_FIELD
		BLANK_LINES_AROUND_FIELD_WITH_ANNOTATIONS BLANK_LINES_AROUND_METHOD_IN_INTERFACE BLANK_LINES_AROUND_METHOD BLANK_LINES_BEFORE_METHOD_BODY
		BLANK_LINES_AROUND_INITIALIZER BLANK_LINES_BETWEEN_RECORD_COMPONENTS`,
	'JavaDoc': `
		ENABLE_JAVADOC_FORMATTING JD_ALIGN_PARAM_COMMENTS JD_ALIGN_EXCEPTION_COMMENTS JD_ADD_BLANK_AFTER_DESCRIPTION JD_ADD_BLANK_AFTER_PARM_COMMENTS
		JD_ADD_BLANK_AFTER_RETURN JD_KEEP_INVALID_TAGS JD_KEEP_EMPTY_PARAMETER JD_KEEP_EMPTY_RETURN JD_KEEP_EMPTY_EXCEPTION WRAP_COMMENTS JD_LEADING_ASTERISKS_ARE_ENABLED
		JD_USE_THROWS_NOT_EXCEPTION JD_P_AT_EMPTY_LINES JD_KEEP_EMPTY_LINES JD_DO_NOT_WRAP_ONE_LINE_COMMENTS JD_PRESERVE_LINE_FEEDS JD_PARAM_DESCRIPTION_ON_NEW_LINE
		JD_INDENT_ON_CONTINUATION`,
	'Imports': `
		USE_SINGLE_CLASS_IMPORTS - - PRESERVE_MODULE_IMPORTS DELETE_UNUSED_MODULE_IMPORTS - CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND NAMES_COUNT_TO_USE_IMPORT_ON_DEMAND
		LAYOUT_ON_DEMAND_IMPORT_FROM_SAME_PACKAGE_FIRST KEEP_BLANK_LINES_BETWEEN_IMPORTS LAYOUT_STATIC_IMPORTS_SEPARATELY`,
};
const javaStyleOwnRows: Record<string, string> = { 'Code Generation||Enforce on reformat': 'LINE_COMMENT_ADD_SPACE_ON_REFORMAT' };
const javaStyleNumbers: Record<string, number> = {
	'Do not wrap': 0, 'Wrap if long': 1, 'Chop down if long': 5, 'Wrap always': 2,
	'End of line': 1, 'Next line if wrapped': 5, 'Next line': 2, 'Next line shifted': 3, 'Next line, each shifted': 4,
	'Do not force': 0, 'When multiline': 1, 'Always': 3,
};
const javaPackages = { field: 'PACKAGES_TO_USE_IMPORT_ON_DEMAND', label: 'Packages to Use Import with \'*\'', usual: 'java.awt.*|javax.swing.*' };
const javaImportLayout = { field: 'IMPORT_LAYOUT_TABLE', label: 'Import layout', usual: 'module *|*||javax.**|java.**||static *' };

export interface JavaStyleRow { group: string; label: string; box?: boolean; value?: string; choices?: readonly string[] }
export interface JavaStyleSetting { key: string; usual: unknown; names?: Record<string, number>; read?: (value: unknown) => string; write?: (text: string, current: unknown) => unknown }
// The rows with a setting, by "tab|group|name". rows: those of each tab, from the page itself.
export function javaStyleSettings(tabs: readonly { name: string; rows: readonly JavaStyleRow[] }[]): Record<string, JavaStyleSetting> {
	return Object.fromEntries(tabs.flatMap(({ name: tab, rows }) => {
		const fields = javaStyleFields[tab]?.trim().split(/\s+/) ?? [];
		return rows.flatMap((row, at): [string, JavaStyleSetting][] => {
			const place = `${tab}|${row.group}|${row.label}`, field = fields[at] ?? javaStyleOwnRows[place], key = `${javaStyleKey}#${field}`;
			if (!field || field === '-') return [];
			if (row.box !== undefined) return [[place, { key, usual: row.box }]];
			if (row.choices) return [[place, { key, usual: javaStyleNumbers[row.value ?? ''], names: Object.fromEntries(row.choices.map(choice => [choice, javaStyleNumbers[choice]])) }]];
			// Without a value of its own Java has the hard wrap of the page Code Style.
			if (field === 'RIGHT_MARGIN') return [[place, { key, usual: undefined, read: value => value === undefined ? '' : String(value),
				write: (text, current) => !text.trim() ? undefined : /^[1-9]\d{0,3}$/.test(text.trim()) && Number(text) <= 1000 ? Number(text) : current }]];
			if (field === 'BUILDER_METHODS') return [[place, { key, usual: '', read: String, write: text => text.trim() }]];
			return [[place, { key, usual: Number(row.value), read: String, write: (text, current) => /^\d{1,3}$/.test(text.trim()) ? Number(text) : current }]];
		});
	}));
}

interface JavaStyleSource { value(key: string): unknown; stage(key: string, value: unknown): void; available(key: string): boolean }
// The one setting as if every row had its own: "rocketbrain.java.codeStyle#FIELD".
export function withJavaStyle<T extends JavaStyleSource>(ctx: T, settings: Record<string, JavaStyleSetting>): T & { javaStyle(): Record<string, unknown> } {
	const usual = new Map<string, unknown>([...Object.values(settings).map(({ key, usual }): [string, unknown] => [key, usual]), ...[javaPackages, javaImportLayout].map(({ field, usual }): [string, unknown] => [`${javaStyleKey}#${field}`, usual])]);
	// A value put back to what is saved leaves nothing to apply, whatever was clicked in between: the fields keep the order they were first seen in.
	const order: string[] = [];
	const javaStyle = () => {
		const value = ctx.value(javaStyleKey), style = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
		for (const field of Object.keys(style)) if (!order.includes(field)) order.push(field);
		return style;
	};
	const fieldOf = (key: string) => key.startsWith(`${javaStyleKey}#`) ? key.slice(javaStyleKey.length + 1) : undefined;
	return { ...ctx, javaStyle, available: key => ctx.available(fieldOf(key) === undefined ? key : javaStyleKey),
		value: key => {
			const field = fieldOf(key); if (field === undefined) return ctx.value(key);
			const value = javaStyle()[field], plain = usual.get(key), kind = field === 'RIGHT_MARGIN' ? 'number' : typeof plain;
			return typeof value === kind ? value : plain;
		},
		stage: (key, value) => {
			const field = fieldOf(key); if (field === undefined) { ctx.stage(key, value); return; }
			const style = { ...javaStyle() }; delete style[field];
			if (value !== usual.get(key)) { style[field] = value; if (!order.includes(field)) order.push(field); }
			ctx.stage(javaStyleKey, Object.fromEntries(order.filter(name => Object.hasOwn(style, name)).map(name => [name, style[name]])));
		} };
}

// A row of the import tables. The text of a table has them between "|", as src/java/code-style.js reads it.
interface JavaImportRow { blank?: boolean; name: string; isStatic: boolean; isModule: boolean; isDeep: boolean }
const javaImportName = /^[\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*$/u;
export function javaImportRows(text: unknown): JavaImportRow[] | undefined {
	const rows: JavaImportRow[] = []; if (typeof text !== 'string') return undefined;
	for (const part of text ? text.split('|') : []) {
		if (!part.trim()) { rows.push({ blank: true, name: '', isStatic: false, isModule: false, isDeep: false }); continue; }
		const found = /^(?:(static|module) )?(?:(.+)\.)?\*(\*)?$/u.exec(part.trim()), [, kind, name = '', deep] = found ?? [];
		if (!found || name && (!javaImportName.test(name) || kind === 'module') || !name && deep) return undefined;
		rows.push({ name, isStatic: kind === 'static', isModule: kind === 'module', isDeep: Boolean(deep) });
	}
	return rows;
}
export const javaImportText = (rows: readonly JavaImportRow[]) => rows.map(row => row.blank ? '' : `${row.isStatic ? 'static ' : row.isModule ? 'module ' : ''}${row.name ? `${row.name}.` : ''}*${row.isDeep ? '*' : ''}`).join('|');

// The previews: code of our own that has every row of its tab, laid out by the formatter with what the page shows. A short margin makes the wraps
// visible, and the tab Spaces keeps blocks in one line, so that their braces have an inside.
const javaSamples: Record<string, { text: string; style?: Record<string, unknown> }> = {
	'Tabs and Indents': { text: `public class Shelf {
	private final List<Row> rows = new ArrayList<>();

	public int fill(List<Book> books,
	                int most) {
		int count = 0;
		search:
		for (Row row : rows) {
			for (Book book : books) {
				if (row.isFull()) continue search;

				count += row.add(book.title(), book.width(),
						book.height());
				note(row.name(), book.author()
						.trim());
			}
		}
		return count;
	}
}` },
	'Spaces': { style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, text: `@Labels({"new", "old"})
@Place(row = 3, side = "left")
public class Shelf<T extends Book & Loan> {
	enum Side {LEFT, RIGHT}

	int[] widths = {3, 5, 8};
	int[] none = {};

	int limit() {return 40;}

	Shelf() {
		this.<Integer>find(new ArrayList<Integer>());
		int[] more = new int[]{limit()};
	}

	<K> void sort(int limit, Map<String, List<T>> books) {
		if (limit > 0 && !books.isEmpty()) {
			limit += (limit << 2) * 3 - widths[0];
		} else {
			limit = limit == 1 ? limit | 4 : -limit;
		}
		for (int i = 0; i < limit; i++) {
			books.clear();
		}
		for (String name : books.keySet()) {
			books.get(name).sort((a, b) -> a.compareTo(b));
		}
		while (limit > 9) {
			limit--;
		}
		do {
			limit++;
		} while (limit < 4);
		synchronized (books) {
			books.values().forEach(List::clear);
		}
	}

	String text(Object given) {
		switch (given) {
			case Size(int width, int height):
				return "size" + (long) width;
			default:
				return """
						<row>
						\x20
						</row>""";
		}
	}

	void read(Path file) {
		try (Reader in = open(file)) {
			in.read();
		} catch (IOException e) {
			throw new Unread(e);
		} finally {
			close();
		}
	}

	record Size(int width, int height) {
	}
}` },
	'Wrapping and Braces': { style: { RIGHT_MARGIN: 60 }, text: `/*
 * The shelves of a small library.
 */
@Entity @Table(name = "shelf", schema = "library", catalog = "town")
public class Shelf extends Furniture implements Comparable<Shelf>,
		Iterable<Book> {
	private static final int LIMIT = 40;
	private int row = 1;
	@Column(name = "title") private String title = """
			top
			  shelf""";

	enum Side {@Old LEFT, @Old RIGHT, MIDDLE, TOP, BOTTOM, IN_FRONT}

	record Size(@Positive int width, @Positive int height, int depth) {
	}

	interface Note {}

	int limit() { return LIMIT; }
	int rowOfShelf() { return row; }

	@Override public void add(@NonNull String name, @Min(1) int copies,
			int width) throws FullShelfException, IOException,
			ClosedException {
		@SuppressWarnings("unused") int free = limit() - width;
		int left = free, right = 12;
		if (copies > 9 && width > 120 ||
				copies + left + free > right) return;
		else if (free < 0) throw new FullShelfException(name, copies,
				width);
		else {
			count = copies * 2;
			total = (count + copies) * (left + free
					+ width);
		}
// left as it is
		for (int i = 0, last = copies - 1; i < last && i < limit();
				i++) add(name, i, width);
		while (left > 0) left--;
		do right--; while (right > 0);
		assert copies < 100 : "too many copies of one book here";
	}

	void read(Object given, Path first, Path second) {
		try (Reader in = open(first); Writer out = create(second);
				Log log = log()) {
			in.transferTo(out);
		} catch (FileNotFoundException | AccessDeniedException e) {
			books.stream().filter(book -> { return book.isNew(); }).map(Book::title).toList();
		} catch (ClosedException | InterruptedByTimeoutException |
				 NotDirectoryException e) {
			log(e);
		} finally {
			title = given == null ? "nothing at all is there"
					: given.toString();
		}
		int[] widths = {100, 200, 300, 400, 500, 600, 700, 800,
				900};
		longNameOfTheLibrary = longNameOfTheTown = longNameOfLand =
				title;
		if (row > 3) { row--; } else { row = 3; }
		do {
			row++;
		} while (row < 3);
		switch (given) {
			case Size(int width, int height, int depthOfTheShelf) ->
					add("size", width, height);
			case Book(String text, int pages) -> add(text, 1, pages);
			default -> title = given.toString() + title.trim() + "!";
		}
		switch (row) {
			case 1, 2: row = 2; break;
			case 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17:
				row = 3;
		}
		new Thread(() -> {
			read(given, first, second);
		}).start();
		Shelf.builder()
				.add("Atlas")
					.at(3)
				.build();
		Shelf.newShelf().add("Herbs").at(5).build();
	}
}` },
	'Blank Lines': { text: `/*
 * The shelves of a small library.
 */



package shelves;
import java.util.List;
public class Shelf {
	private final int row;
	private int width = 40;



	@Deprecated
	private int height;
	@Deprecated
	private int depth;
	{
		width = 60;
	}
	static {
		load();
	}
	public Shelf(int row) {
		this.row = row;
	}
	public void add(Book book) {
		books.add(book);



		books.sort(new Order() {
			@Override
			public int compare(Book one, Book two) {
				return one.place() - two.place();



			}
		});
	}
}
interface Furniture {
	int LEGS = 4;
	int DOORS = 2;
	int width();
	int height();
}
record Size(
		int width,
		int height
) {
}` },
	'JavaDoc': { style: { RIGHT_MARGIN: 70 }, text: `public class Shelf {
	/** The most books that fit. */
	int limit = 40;

	/**
	 * Puts a book on the shelf where its author stands, and moves the books behind it to the right.
	 * The shelf does not grow:
	 *
	 * when it is full, the last book has to go.
	 * @param book the book to add,
	 * new or old
	 * @param copies how many copies of it stand there afterwards, with those that were there before
	 * @param shelfNumber
	 * @return whether there was room
	 * @throws FullShelfException when the shelf is full
	 * @exception IOException when the list of the books cannot be written
	 * @throws RuntimeException
	 * @shelved by hand
	 */
	boolean add(Book book, int copies, int shelfNumber) throws FullShelfException, IOException {
		return true;
	}

	/**
	 * @param name
	 * @return
	 */
	int count(String name) {
		return 0;
	}
}` },
};
export const javaPreviewSample = (tab: string) => javaSamples[tab];

export interface JavaStyleIndents { tabSize: number; indentSize: number; spaces: boolean }
interface JavaPartsContext { javaStyle(): Record<string, unknown>; value(key: string): unknown; run<T>(command: string, ...args: unknown[]): Promise<T | undefined> }
export function createJavaStyleParts(host: any, ctx: JavaPartsContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => host.element(tag, className);
	const said = (className: string, text: string) => { const item = element('span', className); item.textContent = text; return item; };

	// The formatter's last answer for each tab stays until the next one comes. Where the formatter does not run, the sample stands as it is written.
	const answers = new Map<string, string>(); let asked = 0;
	const fillPreview = (tab: string, indents: JavaStyleIndents, draw: (lines: readonly string[], indents: JavaStyleIndents) => void) => {
		const sample = javaSamples[tab], now = ++asked, margin = ctx.value('editor.wordWrapColumn'), answered = { ...indents, indentSize: indents.tabSize, spaces: false };
		const show = () => { const answer = answers.get(tab); if (answer === undefined) draw(sample.text.split('\n'), indents); else draw(answer.replace(/\n$/, '').split('\n'), answered); };
		show();
		const style = { ...typeof margin === 'number' ? { RIGHT_MARGIN: margin } : {}, ...ctx.javaStyle(), ...sample.style, TAB_SIZE: indents.tabSize, INDENT_SIZE: indents.indentSize, USE_TAB_CHARACTER: !indents.spaces };
		const take = (answer: unknown) => { if (now !== asked) return; if (typeof answer === 'string') answers.set(tab, answer); else answers.delete(tab); show(); };
		void Promise.resolve().then(() => ctx.run<string>(`${javaStyleKey}.preview`, `${sample.text}\n`, style)).then(take, () => take(undefined));
	};

	// The tables of the tab Imports: a click on a box changes it, a double click, F2 or Enter the name of a package.
	const states = new Map<string, { selected: number; edited?: { at: number; isNew: boolean } }>();
	const importTable = (row: MiscRow, stage: (key: string, value: unknown) => void): MiscRow | undefined => {
		if (row.kind !== 'table' || !row.marks) return undefined;
		const isLayout = row.tools.includes('Up'), { field, label, usual } = isLayout ? javaImportLayout : javaPackages, key = `${javaStyleKey}#${field}`;
		const state = states.get(label) ?? { selected: -1 }; states.set(label, state);
		const make = () => {
			state.edited = undefined;
			const root = element('div', 'rb-dbmisc-frame'), bar = element('div', 'rb-dbmisc-tools'), header = element('div', 'rb-dbmisc-header'), list = element('div', 'rb-dbmisc-table rb-dbmisc-scroll');
			const saved = javaImportRows(ctx.value(key)) ?? javaImportRows(usual)!, tools = new Map<string, HTMLButtonElement>(); let lines: HTMLElement[] = [], rows = saved;
			const isFixed = (at: number) => !rows[at] || !rows[at].blank && !rows[at].name;
			// The focus is in the table before it is drawn anew, which keeps it there.
			const write = (next: readonly JavaImportRow[], selected: number) => { state.selected = selected; state.edited = undefined; stage(key, javaImportText(next)); };
			const choose = (at: number) => {
				state.selected = at; lines.forEach((line, index) => { line.classList.toggle('rb-dbmisc-selected', index === at); line.setAttribute('aria-selected', String(index === at)); });
				const enabled: Record<string, boolean> = { Remove: !isFixed(at), Up: at > 0, Down: at >= 0 && at < rows.length - 1 };
				for (const [name, tool] of tools) tool.disabled = enabled[name] === false;
			};
			const edit = (at: number, isNew = false) => { if (!isNew && !rows[at]?.name) return; state.edited = { at, isNew }; draw(); };
			const place = () => state.selected < 0 ? rows.length : state.selected + 1;
			const actions: Record<string, () => void> = {
				'Add': () => edit(place(), true),
				'Add Blank Line': () => { const at = place(); write(rows.toSpliced(at, 0, { blank: true, name: '', isStatic: false, isModule: false, isDeep: false }), at); },
				'Remove': () => { const at = state.selected; if (!isFixed(at)) write(rows.toSpliced(at, 1), Math.min(at, rows.length - 2)); },
				'Up': () => move(-1), 'Down': () => move(1),
			};
			const move = (step: number) => { const at = state.selected, to = at + step; if (at >= 0 && rows[to]) write(rows.toSpliced(at, 1).toSpliced(to, 0, rows[at]), to); };
			const nameField = (at: number, isNew: boolean) => {
				const input = element('input', 'rb-settings-input rb-java-import-name'); input.type = 'text'; input.value = rows[at].name; input.setAttribute('aria-label', 'Package');
				const end = (keeps: boolean) => {
					if (!state.edited) return; const name = input.value.trim().replace(/^import\s+/, '').replace(/;$/, '').replace(/\.\*{1,2}$/, '');
					if (keeps && name && !javaImportName.test(name)) { input.setAttribute('aria-invalid', 'true'); return; }
					const next = rows.with(at, { ...rows[at], name }), isChanged = keeps && name && name !== rows[at].name; state.edited = undefined; list.focus();
					if (isChanged) write(next, at); else { if (isNew) state.selected = Math.min(state.selected, saved.length - 1); draw(); }
				};
				input.addEventListener('blur', () => { if (state.edited) end(javaImportName.test(input.value.trim().replace(/\.\*{1,2}$/, ''))); });
				input.addEventListener('keydown', (event: KeyboardEvent) => { event.stopPropagation(); if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); end(event.key === 'Enter'); } });
				return input;
			};
			const draw = () => {
				const { edited } = state; rows = edited?.isNew ? saved.toSpliced(edited.at, 0, { name: '', isStatic: false, isModule: false, isDeep: isLayout }) : saved;
				let field: HTMLInputElement | undefined;
				lines = rows.map((item, at) => {
					const line = element('div', 'rb-dbmisc-row rb-dbmisc-tight'), isEdited = edited?.at === at; line.setAttribute('role', 'row'); line.style.gridTemplateColumns = row.grid ?? ''; line.style.height = line.style.lineHeight = `${row.rowHeight ?? 24}px`;
					const box = (name: 'isStatic' | 'isDeep', column: string) => {
						const cell = element('span', 'rb-dbmisc-cell'); if (item.blank || !item.name) return cell;
						const mark = element('input', 'rb-dbmisc-check'); mark.type = 'checkbox'; mark.checked = item[name]; mark.tabIndex = -1; mark.setAttribute('aria-label', `${column}: ${item.name}`);
						mark.addEventListener('change', () => write(rows.with(at, { ...item, [name]: mark.checked }), at)); cell.append(mark); return cell;
					};
					const cell = element('span', 'rb-dbmisc-cell');
					if (item.blank) cell.append(said('rb-dbmisc-faint', '<blank line>'));
					else {
						cell.append(said('rb-dbmisc-keyword', `import${item.isStatic ? ' static' : item.isModule ? ' module' : ''}`));
						if (isEdited && edited) { field = nameField(at, edited.isNew); cell.append(field); }
						else cell.append(said('', item.name ? ` ${item.name}.*` : ` ${item.isModule ? 'all module imports' : `all ${item.isStatic ? 'static ' : ''}imports not matched by other rules`}`));
					}
					line.append(box('isStatic', row.columns[0]), cell, box('isDeep', row.columns[2]));
					line.addEventListener('click', () => { if (!state.edited) choose(at); }); line.addEventListener('dblclick', () => { if (!state.edited) edit(at); });
					return line;
				});
				list.replaceChildren(...lines); choose(edited ? edited.at : Math.min(state.selected, rows.length - 1)); field?.focus(); field?.select?.();
			};
			bar.setAttribute('role', 'toolbar');
			for (const [name, icon] of [['Add', 'add'], ...isLayout ? [['Add Blank Line', 'newline']] : [], ['Remove', 'remove'], ...isLayout ? [['Up', 'arrow-up'], ['Down', 'arrow-down']] : []]) {
				const tool = element('button', `rb-dbmisc-tool codicon codicon-${icon}`); tool.type = 'button'; tool.title = name; tool.setAttribute('aria-label', name);
				tool.addEventListener('mousedown', event => event.preventDefault()); tool.addEventListener('click', () => { list.focus(); actions[name](); }); tools.set(name, tool); bar.append(tool);
			}
			header.append(...row.columns.map(name => said('rb-dbmisc-column', name))); header.style.gridTemplateColumns = row.grid ?? '';
			list.setAttribute('role', 'table'); list.setAttribute('aria-label', label); list.setAttribute('aria-disabled', 'false'); list.tabIndex = 0;
			list.addEventListener('keydown', (event: KeyboardEvent) => {
				const at = state.selected, action = event.altKey ? { Insert: 'Add', Delete: 'Remove', ArrowUp: 'Up', ArrowDown: 'Down' }[event.key] : event.key === 'Delete' ? 'Remove' : undefined;
				if (action) { if (tools.get(action)?.disabled === false) actions[action](); }
				else if (event.altKey || event.ctrlKey) return;
				else if (event.key === 'ArrowDown') choose(Math.min(rows.length - 1, at + 1)); else if (event.key === 'ArrowUp') choose(Math.max(0, at - 1));
				else if ((event.key === 'Enter' || event.key === 'F2') && rows[at]?.name) edit(at); else return;
				event.preventDefault(); event.stopPropagation();
			});
			root.append(bar, header, list); draw();
			return root;
		};
		return { kind: 'own', top: row.top, left: row.left ?? 0, width: row.width, height: row.height, make };
	};
	return { fillPreview, importTable };
}
// END ROCKETBRAIN JAVA CODE STYLE
