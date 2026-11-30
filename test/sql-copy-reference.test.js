'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { copyFileTreeReferences, observedObjectReference, scopedSqlReference } = require('../src/db/sql-copy-reference');
const { registerSqlEditing } = require('../src/db/sql-editing-vscode');
const { instrumentClipboard, clipboardHistory } = require('../src/desktop-clipboard-history');

const file = name => ({ scheme: 'file', path: '/' + name, fsPath: 'C:\\project\\' + name, toString: () => 'file:' + name });
const position = (line, character = 0) => ({ line, character, isEqual: other => other.line === line && other.character === character });
const selection = (line, character) => {
  const active = position(line, character);
  return { active, isEqual: other => active.isEqual(other.active) };
};

function editorHost() {
  const copies = [], commands = new Map(), errors = [];
  const noOp = () => ({ dispose() {} });
  const uri = file('opened.sql');
  const editor = { document: { uri, version: 1, languageId: 'sql', isClosed: false }, selection: selection(4, 8) };
  const vscode = {
    CodeActionKind: { QuickFix: 'quickfix' },
    commands: { registerCommand(id, action) { commands.set(id, action); return noOp(); } },
    env: { clipboard: instrumentClipboard({ async writeText(text) { copies.push(text); }, async readText() { return copies.at(-1); } }) },
    window: { activeTextEditor: editor, visibleTextEditors: [editor], async showErrorMessage(text) { errors.push(text); } },
    workspace: { asRelativePath: uri => uri.path.slice(1) },
    languages: {
      registerCodeActionsProvider: noOp, registerDocumentFormattingEditProvider: noOp,
      registerDocumentRangeFormattingEditProvider: noOp, registerCompletionItemProvider: noOp
    }
  };
  return { copies, commands, errors, editor, vscode };
}

test('Copy Reference quotes live verified symbols and omits unresolved or offline candidates', () => {
  const object = { schema: 'schema`name', name: 'table name', kind: 'table' };
  const member = { name: 'column`value' };
  assert.equal(observedObjectReference({ object, member, observed: true }, 'mysql'),
    '`schema``name`.`table name`.`column``value`');
  assert.equal(observedObjectReference({ object, observed: true }, 'mariadb'), '`schema``name`.`table name`');
  assert.equal(observedObjectReference({ object, member, observed: false }, 'mysql'), undefined);
  assert.equal(observedObjectReference({ object, observed: true }, 'sqlite'), undefined);
});

test('Files copy exact selected references and use the matching editor caret or first line', async () => {
  const { copies, editor, vscode } = editorHost();
  const closed = file('closed.sql');
  await copyFileTreeReferences(vscode, [
    { resource: editor.document.uri, isDirectory: false }, { resource: closed, isDirectory: false },
    { resource: file('sources'), isDirectory: true }, { resource: file('closed.sql'), isDirectory: false },
    { resource: { scheme: 'untitled', fsPath: 'unrelated' } }
  ]);
  assert.deepEqual(copies, ['opened.sql:5\nclosed.sql:1\nsources']);
  assert.deepEqual(clipboardHistory(vscode.env.clipboard).snapshot(), copies);
  await copyFileTreeReferences(vscode, [{ resource: editor.document.uri, isDirectory: false, line: 6 }]);
  assert.equal(copies.at(-1), 'opened.sql:7');
});

test('SQL Copy Reference prefers a verified declaration or live target, retains file and line, and ignores stale editor selection', async () => {
  const { copies, commands, editor, errors, vscode } = editorHost();
  let source, observed;
  const registration = registerSqlEditing({}, vscode, {
    database: {},
    captureDeclarationReference: () => source,
    sqlAnalysis: { async captureCopyReference() { return observed?.(); } }
  });
  const run = commands.get('rocketbrain.sql.copyReference');
  try {
    await run();
    assert.deepEqual(copies, ['opened.sql:5']);
    let guards = 0;
    source = { text: '`db`.`source`', assertCurrent() { guards++; } };
    observed = () => assert.fail('Read a live target despite the retained declaration.');
    await run();
    assert.equal(copies.at(-1), '`db`.`source`');
    source = undefined;
    observed = () => ({ text: '`db`.`source`.`value`', assertCurrent() { guards++; } });
    await run();
    assert.deepEqual(copies, ['opened.sql:5', '`db`.`source`', '`db`.`source`.`value`']);
    assert.equal(guards, 2);
    observed = () => {
      editor.selection = selection(8, 12);
      return { text: '`stale`', assertCurrent() { assert.fail('Processed a stale editor target.'); } };
    };
    assert.equal(await run(), false);
    assert.equal(copies.length, 3);
    assert.deepEqual(errors, []);
    assert.deepEqual(clipboardHistory(vscode.env.clipboard).snapshot(), [...copies].reverse());
  } finally { registration.dispose(); }
});

test('SQL console Copy Reference uses only the captured profile catalog and retains ordinary source locations', async () => {
  const { copies, commands, editor, vscode } = editorHost();
  const column = 'profile_marker';
  const text = 'SELECT d.' + column + ' FROM owned_data AS d;';
  const catalog = {
    semanticContextObserved:true,dialect:'mariadb',sqlMode:[],database:'dedicated_scope',
    coverage:{tables:'loaded',columns:'loaded'},
    tables:[{name:'owned_data',kind:'table',columns:[{name:column,type:'INT'}]}]
  };
  const offset = text.indexOf(column)+1;
  editor.document.getText = () => text;
  editor.document.offsetAt = () => offset;
  let capture = async () => ({ catalog, assertCurrent() {} });
  const registration = registerSqlEditing({},vscode,{
    database:{isProfileSql:() => true, captureProfileSqlCopyCatalog:document => {
      assert.equal(document,editor.document);
      return capture();
    }},
    sqlAnalysis:{captureCopyReference() { assert.fail('The active global catalog must not resolve a bound console.'); }}
  });
  const run = commands.get('rocketbrain.sql.copyReference');
  try {
    assert.equal(await run(),true);
    assert.deepEqual(copies,['`dedicated_scope`.`owned_data`.`profile_marker`']);
    capture = async () => { throw Error('Session closed'); };
    assert.equal(await run(),true);
    assert.equal(copies.at(-1),'opened.sql:5');
    capture = async () => {
      editor.selection=selection(8,2);
      return {catalog,assertCurrent() { assert.fail('Stale reference should not be written.'); }};
    };
    assert.equal(await run(),false);
    assert.equal(copies.length,2);
  } finally { registration.dispose(); }
  const mixed = 'USE active_scope;\n' + text;
  assert.equal(scopedSqlReference(mixed,mixed.indexOf(column)+1,catalog),undefined);
  assert.equal(scopedSqlReference(text,offset,{ ...catalog, semanticContextObserved:false }),undefined);
  assert.equal(scopedSqlReference(text,offset,{ ...catalog, database:'global_scope', tables:[] }),undefined);
});
