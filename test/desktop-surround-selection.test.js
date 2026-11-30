'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { javaChoices, sqlChoices, registerDesktopSurround } = require('../src/desktop-surround-selection');

const form = (choices, id) => choices.find(choice => choice.id === id)?.parts;

test('Java surround offers control flow and keeps relative indentation, literal dollars and catch names', () => {
  const text = 'out.print("$message");\r\n    value += 2;';
  const choices = javaChoices(text, '    ', '  ', 'void test(Exception exception) {}');
  assert.deepEqual(choices.map(item => item.id), ['if', 'ifElse', 'while', 'for', 'doWhile', 'synchronized', 'tryCatch', 'tryFinally', 'braces']);
  assert.match(form(choices, 'tryCatch')[0], /try \{\n  out\.print\("\$message"\);\n  value \+= 2;\n\} catch \(/);
  assert.deepEqual(form(choices, 'tryCatch').filter(part => typeof part === 'object'),
    [{ text: 'Exception', index: 1 }, { text: 'exception_', index: 2 }, { index: 2 }]);
  for (const invalid of ['value(', 'this();', 'return run();', 'int value = object();', 'java.lang.String value = object();', 'foo(";")) ;']) {
    assert.deepEqual(javaChoices(invalid, '', '  ', invalid), [], invalid);
  }
});

test('SQL query wrappers keep the terminator only outside the nested query and share the CTE name', () => {
  const text = "SELECT 'semi;colon' AS phrase;";
  const choices = sqlChoices(text, '', '  ', text, 0, { dialect: 'mysql' });
  assert.deepEqual(form(choices, 'subquery'), ["SELECT * FROM (\n  SELECT 'semi;colon' AS phrase\n) AS ", { text: 'subquery', index: 1 }, ';']);
  assert.deepEqual(form(choices, 'cte'), ['WITH ', { text: 'cte', index: 1 },
    " AS (\n  SELECT 'semi;colon' AS phrase\n)\nSELECT * FROM ", { index: 1 }, ';']);
  assert.deepEqual(form(sqlChoices('column_name + 1', '', '  ', '', 0, {}), 'parentheses'), ['(column_name + 1)']);
  assert.equal(form(sqlChoices('SELECT 1; SELECT 2;', '', '  ', '', 0, {}), 'cte'), undefined);
  assert.equal(form(sqlChoices('SELECT a,', '', '  ', '', 0, {}), 'subquery'), undefined);
});

test('SQL compound wrappers honor the dialect and existing program context', () => {
  const text = 'SET @name = 5;';
  assert.equal(form(sqlChoices(text, '', '  ', text, 0, { dialect: 'mysql' }), 'begin'), undefined);
  assert.deepEqual(form(sqlChoices(text, '', '  ', text, 0, { dialect: 'mariadb' }), 'begin'),
    ['BEGIN NOT ATOMIC\n  SET @name = 5;\nEND;']);
  const program = 'CREATE PROCEDURE demo() BEGIN\n  ' + text + '\nEND';
  assert.deepEqual(form(sqlChoices(text, '  ', '  ', program, program.indexOf(text), { dialect: 'mysql' }), 'begin'),
    ['BEGIN\n  SET @name = 5;\nEND;']);
});

function host(language, code) {
  const disposables = [], registered = new Map(), inserts = [], picks = [];
  const disposable = { dispose() {} };
  const position = value => ({ line: 0, character: value });
  class Range {
    constructor(start, end) { this.start = start; this.end = end; }
  }
  class Selection extends Range {
    constructor(anchor, active = anchor) {
      super(position(Math.min(anchor, active)), position(Math.max(anchor, active)));
      this.anchor = position(anchor);
      this.active = position(active);
      this.isEmpty = anchor === active;
    }
    isEqual(range) { return this.start.character === range.start.character && this.end.character === range.end.character; }
  }
  const document = {
    uri: { scheme: 'file', toString: () => 'file:///fixture' }, version: 1, languageId: language,
    getText: range => range ? code.slice(range.start.character, range.end.character) : code,
    positionAt: position, offsetAt: value => value.character,
    lineAt: () => ({ text: code, range: new Range(position(0), position(code.length)) })
  };
  const editor = {
    document, selection: new Selection(3), get selections() { return [this.selection]; },
    options: { tabSize: 2, insertSpaces: true }, insertSnippet(...args) { inserts.push(args); return true; }
  };
  let provider;
  const vscode = {
    Range, CodeActionKind: { RefactorRewrite: 'refactor.rewrite' },
    CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
    SnippetString: class {
      parts = [];
      appendText(value) { this.parts.push(value); }
      appendPlaceholder(text, index) { this.parts.push({ text, index }); }
      appendTabstop(index) { this.parts.push({ index }); }
    },
    window: { activeTextEditor: editor, showQuickPick: (items, options) => new Promise(select => picks.push({ items, options, select })) },
    workspace: { fs: { isWritableFileSystem: () => true } },
    languages: { registerCodeActionsProvider(_selector, value) { provider = value; return disposable; } },
    commands: { registerCommand(id, handler) { registered.set(id, handler); return disposable; } }
  };
  const choose = registerDesktopSurround(vscode, disposables, () => ({ dialect: 'mysql' }));
  return { editor, document, Selection, choose, inserts, registered, picks,
    intentions: () => provider.provideCodeActions(document, editor.selection, {}, {}) };
}

test('the surround picker and per-caret intentions invoke the same guarded editor edit', async () => {
  const sql = host('sql', '  SELECT 42 AS answer;');
  const actions = sql.intentions();
  const action = actions.find(item => item.title === 'Surround with Common table expression (CTE)');
  assert.equal(action.kind, 'refactor.rewrite');
  await sql.registered.get(action.command.command)(...action.command.arguments);
  assert.equal(sql.inserts[0][1].start.character, 2);
  assert.deepEqual(sql.inserts[0][0].parts.filter(part => typeof part === 'object'), [{ text: 'cte', index: 1 }, { index: 1 }]);

  const java = host('java', '    out.print("$message");');
  const choosing = java.choose();
  assert.equal(java.picks[0].options.title, 'Surround With');
  java.picks[0].select(java.picks[0].items.find(item => item.id === 'tryCatch'));
  await choosing;
  assert.equal(java.inserts[0][1].start.character, 4);
  assert.match(java.inserts[0][0].parts[0], /out\.print\("\$message"\)/);

  await sql.registered.get(action.command.command)({ ...action.command.arguments[0], from: 0 }, 'cte');
  sql.document.version++;
  await sql.registered.get(action.command.command)(...action.command.arguments);
  assert.equal(sql.inserts.length, 1);
  const stalePicker = java.choose();
  java.editor.selection = new java.Selection(6);
  java.picks[1].select(java.picks[1].items[0]);
  await stalePicker;
  assert.equal(java.inserts.length, 1);
});

test('a code-looking selection inside a comment or SQL literal is not offered as executable code', () => {
  const java = host('java', '// abandoned();');
  java.editor.selection = new java.Selection(3, 15);
  assert.deepEqual(java.intentions(), []);
  const sql = host('sql', "SELECT 'SELECT 42';");
  sql.editor.selection = new sql.Selection(8, 17);
  assert.deepEqual(sql.intentions(), []);
});
