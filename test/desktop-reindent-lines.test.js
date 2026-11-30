'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { javaIndentation, sqlIndentation, reindentEditorLines } = require('../src/desktop-reindent-lines');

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

test('SQL indentation preserves delimiters, protected multiline text, comments and compact spacing', () => {
  const source = join([
    'DELIMITER $$',
    'CREATE PROCEDURE observed_indent()',
    'BEGIN',
    ' IF 1=1 THEN',
    '  SELECT CONCAT(',
    " 'first line",
    '  DELIMITER invalid some words',
    " ) literal text',",
    '  7),',
    '  15 AS another_item',
    '   FROM transaction_probe',
    '   WHERE id>1',
    '   AND id<5;',
    '  /* The next line can look like SQL',
    ' END IF;',
    '  */',
    ' ELSE',
    ' SET @value:=3;',
    ' END IF;',
    'END$$',
    'DELIMITER ;'
  ]);
  const expected = join([
    'DELIMITER $$',
    'CREATE PROCEDURE observed_indent()',
    'BEGIN',
    '\tIF 1=1 THEN',
    '\t\tSELECT CONCAT(',
    "\t\t\t'first line",
    '  DELIMITER invalid some words',
    " ) literal text',",
    '\t\t\t7),',
    '\t\t\t15 AS another_item',
    '\t\tFROM transaction_probe',
    '\t\tWHERE id>1',
    '\t\t\tAND id<5;',
    '  /* The next line can look like SQL',
    ' END IF;',
    '  */',
    '\tELSE',
    '\t\tSET @value:=3;',
    '\tEND IF;',
    'END$$',
    'DELIMITER ;'
  ]);
  for (const dialect of ['mysql', 'mariadb']) {
    const options = { dialect, sqlMode: [] };
    assert.equal(apply(source, sqlIndentation(source, options, '\t')), expected);
    assert.deepEqual(sqlIndentation(expected, options, '\t'), []);
  }
});

test('SQL indentation separates statements and guards unknown quoting, SQL_MODE changes and incomplete programs', () => {
  const source = join([
    '  SELECT id,', ' value_text', '  FROM transaction_probe;', '  SELECT id,', '  3 AS marker;'
  ]);
  assert.equal(apply(source, sqlIndentation(source, {}, '  ')), join([
    'SELECT id,', '  value_text', 'FROM transaction_probe;', 'SELECT id,', '  3 AS marker;'
  ]));
  assert.deepEqual(sqlIndentation('    SELECT 1;', { dialect: 'oracle' }, '  '), []);
  assert.deepEqual(sqlIndentation('    SET @@session.sql_mode = \'ANSI_QUOTES\';\n SELECT "quoted" AS name;',
    { sqlMode: [] }, '  '), []);
  assert.throws(() => sqlIndentation('    SELECT "mode dependency";', {}, '  '), /ANSI_QUOTES/);
  assert.throws(() => sqlIndentation('DELIMITER $$\nCREATE PROCEDURE example() BEGIN\n SELECT 1;', {}, '  '), /DELIMITER/);
  assert.deepEqual(sqlIndentation('    VACUUM;', {}, '  '), []);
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
  const vscode = { Range, window: { activeTextEditor: editor }, commands: {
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

test('shortcut uses current line and disjoint selections with one undo boundary', async () => {
  const source = 'SELECT CONCAT(\n  2,\n  3),\n  8\n  FROM transaction_probe;';
  const { vscode, transactions, commands } = harness(source, 'sql', [
    selection(1, 0, 2, 0), selection(3, 2), selection(3, 2, 3, 3)
  ]);
  assert.equal(await reindentEditorLines(vscode, () => ({ dialect: 'mysql', sqlMode: [] })), true);
  assert.deepEqual(commands, []);
  assert.equal(transactions.length, 1);
  assert.deepEqual(transactions[0].options, { undoStopBefore: true, undoStopAfter: true });
  assert.equal(apply(source, transactions[0].edits), 'SELECT CONCAT(\n    2,\n  3),\n    8\n  FROM transaction_probe;');
});

test('Java shortcut requests document layout, ignores stale results, and retains stock behavior for other languages', async () => {
  const source = 'class Sample {\n int number;\n}';
  const format = [{ range: { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } }, newText: '    ' }];
  const stable = harness(source, 'java', [selection(1, 2)], () => format);
  await reindentEditorLines(stable.vscode);
  assert.deepEqual(stable.commands, [['vscode.executeFormatDocumentProvider', 'file:///owned', { tabSize: 4, insertSpaces: true }]]);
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
