'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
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
