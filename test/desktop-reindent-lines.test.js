'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { javaIndentation, lineIndentation, pasteLayout, reindentEditorLines } = require('../src/desktop-reindent-lines');
const { createSqlFormatter } = require('../src/db/sql-code-style');

const join = rows => rows.join('\r\n');
function apply(source, changes) {
  let last = source.length;
  for (const { start, end, text } of [...changes].sort((left, right) => right.start - left.start)) {
    assert.ok(end <= last && /^[ \t]*$/.test(source.slice(start, end)) && /^[ \t]*$/.test(text));
    source = source.slice(0, start) + text + source.slice(end);
    last = start;
  }
  return source;
}

test('Java indentation draws from the JDT layout but preserves code spacing, text blocks and block comment bytes', () => {
  const source = join([
    'final class Demo {',
    ' static void run() {',
    '  // String delimiters here are data: } "',
    '  /*',
    '    { the original block comment bytes stay in this column.',
    '  */',
    '  call(")",',
    '  1+2);',
    '  String message = """',
    '   guard {',
    '   """;',
    ' }',
    '}'
  ]);
  const formatter = join([
    'final class Demo {',
    '    static void run() {',
    '        // String delimiters here are data: } "',
    '        /*',
    '          { the original block comment bytes stay in this column.',
    '        */',
    '        call(")",',
    '                1 + 2);',
    '        String message = """',
    '                guard {',
    '                """;',
    '    }',
    '}'
  ]);
  const actual = apply(source, javaIndentation(source, formatter));
  assert.equal(actual, join([
    'final class Demo {',
    '    static void run() {',
    '        // String delimiters here are data: } "',
    '  /*',
    '    { the original block comment bytes stay in this column.',
    '  */',
    '        call(")",',
    '                1+2);',
    '        String message = """',
    '   guard {',
    '   """;',
    '    }',
    '}'
  ]));
  assert.deepEqual(javaIndentation(source, formatter.replace('1 + 2', '1 + 3')), []);
  assert.deepEqual(javaIndentation('class X { \\u007d', 'class X { }'), []);
});

function harness(source, languageId, selections, execute) {
  class Range {
    constructor(start, end) { this.start = start; this.end = end; }
  }
  const rows = source.split('\n');
  const positionAt = offset => {
    const preceding = source.slice(0, offset).split('\n');
    return { line: preceding.length - 1, character: preceding.at(-1).length };
  };
  const offsetAt = position => rows.slice(0, position.line).reduce((offset, row) => offset + row.length + 1, 0) +
    position.character;
  const document = { languageId, uri: 'file:///owned', version: 1, getText: () => source, positionAt, offsetAt };
  const transactions = [], commands = [];
  const editor = {
    document, selections, options: { tabSize: 4, insertSpaces: true },
    edit(build, options) {
      const edits = [];
      build({ replace(range, text) {
        edits.push({ start: offsetAt(range.start), end: offsetAt(range.end), text });
      } });
      transactions.push({ edits, options });
      return true;
    }
  };
  const vscode = { Range, window: { activeTextEditor: editor }, workspace: { getConfiguration: () => ({ get: (key, usual) => usual }) }, commands: {
    executeCommand(command, ...args) {
      commands.push([command, ...args]);
      return execute?.(document, editor);
    }
  } };
  return { vscode, document, transactions, commands };
}

function selection(line, character, endLine = line, endCharacter = character) {
  return {
    start: { line, character }, end: { line: endLine, character: endCharacter },
    isEmpty: line === endLine && character === endCharacter,
    isEqual(other) { return this === other; }
  };
}

/** The text after Auto-Indent Lines of all its lines, or of those that a selection holds. */
async function indented(source, { language = 'sql', dialect = 'mysql', options, selections = [selection(0, 0, source.split('\n').length - 1, 200)] } = {}) {
  const { vscode, transactions, commands } = harness(source, language, selections);
  if (options) vscode.window.activeTextEditor.options = options;
  await reindentEditorLines(vscode, createSqlFormatter(vscode, { dialectOf: () => dialect }));
  assert.deepEqual(commands, []);
  assert.ok(transactions.length <= 1);
  for (const { options: undo } of transactions) assert.deepEqual(undo, { undoStopBefore: true, undoStopAfter: true });
  return transactions.length ? apply(source, transactions[0].edits) : source;
}

test('SQL lines get the indent of Reformat Code, and nothing else of them changes', async () => {
  const source = ['DELIMITER $$', 'CREATE PROCEDURE observed_indent()', 'BEGIN', ' IF 1=1 THEN', '  SELECT CONCAT(', " 'first line", '  DELIMITER invalid some words', " ) literal text',", '  7),',
    '  15 AS another_item', '   FROM transaction_probe', '   WHERE id>1', '   AND id<5;', ' ELSE', ' SET @value:=3;', ' END IF;', 'END$$', 'DELIMITER ;'].join('\n');
  const expected = ['DELIMITER $$', 'CREATE PROCEDURE observed_indent()', 'BEGIN', '\tIF 1=1 THEN', '\t\tSELECT CONCAT(', "\t\t\t\t\t   'first line", '  DELIMITER invalid some words', " ) literal text',", '\t\t\t\t\t   7),',
    '\t\t\t   15 AS another_item', '\t\tFROM transaction_probe', '\t\tWHERE id>1', '\t\t  AND id<5;', '\tELSE', '\t\tSET @value:=3;', '\tEND IF;', 'END$$', 'DELIMITER ;'].join('\n');
  const options = { tabSize: 4, insertSpaces: false };
  assert.equal(await indented(source, { options }), expected);
  assert.equal(await indented(expected, { options }), expected);
  assert.equal(await indented('  SELECT id,\n value_text\n  FROM transaction_probe;\n\n  SELECT id,\n  3 AS marker;'), 'SELECT id,\n       value_text\nFROM transaction_probe;\n\nSELECT id,\n       3 AS marker;');
});

test('SQL lines are indented in every dialect, and a statement that cannot be read keeps its lines', async () => {
  const body = 'BEGIN\nIF n > 0 THEN\nn := 0;\nEND IF;\nEND;', laid = 'BEGIN\n  IF n > 0 THEN\n    n := 0;\n  END IF;\nEND;', options = { tabSize: 8, indentSize: 2, insertSpaces: true };
  assert.equal(await indented(`CREATE PROCEDURE p AS\n n NUMBER;\n${body}\n/`, { dialect: 'oracle', options }), `CREATE PROCEDURE p AS\n  n NUMBER;\n${laid}\n/`);
  assert.equal(await indented(' select 1\n   from t;', { language: 'rocketbrain-sqlite', dialect: 'sqlite' }), 'select 1\nfrom t;');
  assert.equal(await indented("  select 1;\n  select 'open\n   from t;"), "select 1;\n  select 'open\n   from t;");
});

test('shortcut uses current line and disjoint selections with one undo boundary', async () => {
  const source = 'SELECT CONCAT(\n  2,\n  3),\n  8\n  FROM transaction_probe;';
  assert.equal(await indented(source, { selections: [selection(1, 0, 2, 0), selection(3, 2), selection(3, 2, 3, 3)] }), 'SELECT CONCAT(\n               2,\n  3),\n       8\n  FROM transaction_probe;');
});

test('the lines of comments go along where only blanks differ, and those of a text block stay', () => {
  const source = 'class A {\n/**\n* so\n*/\n  String a = """\n  x\n  """; /* b\n c */\n}\n', formatted = 'class A {\n    /**\n     * so\n     */\n    String a = """\n            x\n            """; /* b\n     c */\n}\n';
  assert.equal(apply(source, lineIndentation(source, formatted)), 'class A {\n    /**\n     * so\n     */\n    String a = """\n  x\n  """; /* b\n     c */\n}\n');
  // Words that came or went, and code that nobody can read.
  assert.equal(lineIndentation(source, formatted.replace('so', 'so far')), undefined); assert.deepEqual(lineIndentation('class A { "', 'class A { "'), []);
  assert.equal(apply('int a =\n"\\u0041";\n', lineIndentation('int a =\n"\\u0041";\n', 'int a =\n        "\\u0041";\n')), 'int a =\n        "\\u0041";\n', 'a letter written by its number');
  // Lines that came or went are no hindrance, and a line that joined another one has no indent.
  assert.equal(apply('int a;\nint b\n= 1;\n', lineIndentation('int a;\nint b\n= 1;\n', '    int a;\n\n    int b = 1;\n')), '    int a;\n    int b\n= 1;\n');
});

test('Java shortcut requests document layout, ignores stale results, and retains stock behavior for other languages', async () => {
  const source = 'class Sample {\n int number;\n}';
  const format = [{ range: { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } }, newText: '    ' }];
  const stable = harness(source, 'java', [selection(1, 2)], () => format);
  await reindentEditorLines(stable.vscode);
  assert.deepEqual(stable.commands, [['vscode.executeFormatDocumentProvider', 'file:///owned', { tabSize: 4, insertSpaces: true, isIndentOnly: true }]]);
  assert.equal(apply(source, stable.transactions[0].edits), 'class Sample {\n    int number;\n}');
  const stale = harness(source, 'java', [selection(1, 2)], document => {
    document.version++;
    return format;
  });
  await reindentEditorLines(stale.vscode);
  assert.deepEqual(stale.transactions, []);
  const other = harness('{"key": "value"}', 'json', [selection(0, 0)]);
  await reindentEditorLines(other.vscode);
  assert.deepEqual(other.commands, [['editor.action.reindentselectedlines']]);
});

test('a paste gets the indentation of its lines, or the layout of its text', async () => {
  const pasted = (source, language, execute) => {
    const made = harness(source, language, [selection(0, 0)], execute), { document, vscode } = made;
    document.lineAt = line => ({ text: source.split('\n')[line] }); vscode.workspace.textDocuments = [document]; vscode.window.visibleTextEditors = [vscode.window.activeTextEditor];
    vscode.Range = class { constructor(...at) { [this.start, this.end] = at.length === 4 ? [{ line: at[0], character: at[1] }, { line: at[2], character: at[3] }] : at; } };
    return { ...made, lay: (from, start, to, end, more) => pasteLayout(vscode, createSqlFormatter(vscode, { dialectOf: () => 'mysql' }), { uri: 'file:///owned', version: 1, from, start, to, end, ...more }) };
  };
  const row = (line, endColumn, text) => ({ line, column: 1, endLine: line, endColumn, text });
  const source = 'SELECT id,\n value_text,\n  3,\n4\nFROM t;', sql = pasted(source, 'sql'), lines = [row(2, 2, '       '), row(3, 3, '       '), row(4, 1, '       ')];
  assert.deepEqual(await sql.lay(2, 1, 4, 2), lines); assert.deepEqual(await sql.lay(2, 1, 4, 1), lines.slice(0, 2), 'the line behind the last line break was there before'); assert.deepEqual(await sql.lay(2, 5, 4, 2), lines.slice(1), 'so was the code before the paste');
  assert.deepEqual(await sql.lay(2, 2, 2, 5), lines.slice(0, 1), 'blanks before it are no code'); assert.deepEqual(sql.transactions, []);

  const java = 'class Sample {\n int number;\n}', format = [{ range: { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } }, newText: '    ' }];
  assert.deepEqual(await pasted(java, 'java', () => format).lay(2, 1, 2, 13), [row(2, 2, '    ')]); assert.deepEqual(await pasted(java, 'java', document => { document.version++; return format; }).lay(2, 1, 2, 13), []);
  // With isWhole the layout of the language for the pasted text alone, which every language with one has.
  const whole = pasted('{"a":1}', 'json', () => [{ range: { start: { line: 0, character: 5 }, end: { line: 0, character: 5 } }, newText: ' ' }, { newEol: 1, range: {}, newText: '' }]);
  assert.deepEqual(await whole.lay(1, 2, 1, 7, { isWhole: true }), [{ line: 1, column: 6, endLine: 1, endColumn: 6, text: ' ' }]);
  const [[command, uri, range, options]] = whole.commands; assert.deepEqual([command, uri, { ...range }, options], ['vscode.executeFormatRangeProvider', 'file:///owned', { start: { line: 0, character: 1 }, end: { line: 0, character: 6 } }, { tabSize: 4, insertSpaces: true }]);
  for (const [lay, more] of [[whole.lay, {}], [sql.lay, { version: 2 }], [sql.lay, { uri: 'file:///other' }], [sql.lay, { end: undefined }]]) assert.deepEqual(await lay(1, 1, 1, 2, more), []);
});
