'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { registerSqlInspectionShortcut } = require('../src/db/sql-inspection-shortcut');

test('SQL inspection selects one named rule, restricts scope and rejects stale findings', async () => {
  const visible = { languageId: 'sql', uri: { path: '/main.sql', scheme: 'file' } };
  const other = { languageId: 'sql', uri: { path: '/other.sql', scheme: 'file' } };
  const range = { start: { line: 3 }, end: { line: 3 } };
  const events = [];
  let command, current = true, opened;
  const document = visible;
  const vscode = {
    workspace: { isTrusted: true, textDocuments: [visible, other] },
    commands: { registerCommand(_id, handler) { command = handler; return { dispose() {} }; } },
    window: {
      activeTextEditor: { document },
      async showQuickPick(items, { title }) {
        if (title === 'Run SQL Inspection by Name') return items.find(item => item.label === 'Unknown column');
        if (title === 'SQL Inspection Scope') return items.find(item => item.label === 'Current SQL File');
        assert.equal(title, 'Unknown column · 1 findings in 1 SQL files');
        assert.deepEqual(items.map(item => item.label), ['Unknown column absent.']);
        return items[0];
      },
      async showErrorMessage(message) { events.push(message); },
      async showTextDocument(file, options) { opened = { file, options }; }
    }
  };
  const registration = registerSqlInspectionShortcut(vscode, file => {
    assert.equal(file, visible);
    return { isCurrent: () => current, diagnostics: [
      { code: 'sql.name.column', message: 'Unknown column absent.', range },
      { code: 'sql.dml.noWhere', message: 'No WHERE', range }
    ] };
  });
  await command();
  assert.equal(opened.file, visible);
  assert.equal(opened.options.selection, range);
  current = false;
  opened = undefined;
  await command();
  assert.equal(opened, undefined);
  assert.match(events[0], /catalog changed/);
  registration.dispose();
  await command();
  assert.equal(events.length, 1);
});

test('a workspace folder has all files that are SQL by their name, and a mask can name the others', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-shortcut-'))), names = ['a.sql', 'b.pks', 'C.PKB', 'd.txt']; t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of names) fs.writeFileSync(path.join(root, name), 'delete from invoice;\n');
  const uri = fsPath => ({ scheme: 'file', authority: '', path: `/${fsPath.replaceAll('\\', '/')}`, fsPath, toString: () => pathToFileURL(fsPath).href }), folder = { name: 'shop', uri: uri(root) }, titles = [], errors = []; let command, scope, mask;
  const fits = pattern => /\{(.+)\}$/u.exec(pattern)?.[1].split(',').map(end => `.${end}`) ?? [pattern.slice(pattern.lastIndexOf('*') + 1)];
  registerSqlInspectionShortcut({ RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }, ProgressLocation: {}, commands: { registerCommand: (_id, run) => { command = run; return { dispose() {} }; } },
    workspace: { isTrusted: true, workspaceFolders: [folder], textDocuments: [], getWorkspaceFolder: () => folder, openTextDocument: async file => ({ uri: file, languageId: 'sql', getText: () => 'delete from invoice;\n' }), findFiles: async ({ pattern }) => names.filter(name => fits(pattern).some(end => name.endsWith(end))).map(name => uri(path.join(root, name))) },
    window: { withProgress: (_options, run) => run({}, {}), showInputBox: async () => mask, showErrorMessage: async message => { errors.push(message); }, showInformationMessage: async title => { titles.push(title); },
      showQuickPick: async (items, { title }) => title === 'Run SQL Inspection by Name' ? items.find(item => item.label === 'Unknown column') : title === 'SQL Inspection Scope' ? items.find(item => item.label === scope) : void titles.push(title) } }, () => ({ isCurrent: () => true, diagnostics: [] }));
  scope = 'Workspace Folder · shop'; await command(); scope = 'Workspace Folder with File Masks · shop'; mask = '*.pks, *.txt'; await command();
  assert.deepEqual(titles, ['Unknown column · 0 findings in 3 SQL files', 'Unknown column · 0 findings in 1 SQL files'], 'a text is no SQL file, even where the mask names it'); assert.deepEqual(errors, []);
});
