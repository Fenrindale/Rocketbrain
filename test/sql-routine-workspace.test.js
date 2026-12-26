'use strict';

// Change Signature of a routine looks for its calls in the SQL files of the folder (src/db/sql-routine-workspace-vscode.js), whatever the end of their names is.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { registerWorkspaceRoutineSignature } = require('../src/db/sql-routine-workspace-vscode');

test('the calls of a routine are found in every SQL file of the folder', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-routine-files-'))), call = 'CALL shop.refill(1, @left);\n'; t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const texts = { 'refill.prc': 'DELIMITER //\nCREATE PROCEDURE shop.refill(IN amount INT, OUT remains INT)\nBEGIN\n  SET remains = amount;\nEND//\nDELIMITER ;\n', 'a.sql': call, 'b.PRC': call, 'c.ddl': call, 'd.txt': call }; for (const [name, text] of Object.entries(texts)) fs.writeFileSync(path.join(root, name), text);
  const uri = fsPath => ({ scheme: 'file', fsPath, path: `/${fsPath.replaceAll('\\', '/')}`, toString: () => pathToFileURL(fsPath).href }), folder = { uri: uri(root) }, documents = new Map();
  const open = name => { const file = uri(path.join(root, name)), text = texts[name]; return documents.get(name) ?? documents.set(name, { uri: file, languageId: 'sql', version: 1, isClosed: false, getText: () => text, offsetAt: position => position }).get(name); };
  const vscode = { RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }, workspace: { isTrusted: true, getWorkspaceFolder: () => folder, registerTextDocumentContentProvider: () => ({ dispose() {} }), openTextDocument: async file => open(path.basename(file.fsPath)),
    findFiles: async ({ pattern }) => { const ends = /\{(.+)\}$/u.exec(pattern)[1].split(',').map(end => `.${end}`); return Object.keys(texts).filter(name => ends.some(end => name.endsWith(end))).map(name => uri(path.join(root, name))); } } };
  const routines = registerWorkspaceRoutineSignature(vscode, {}, { virtualActive: () => false }), document = open('refill.prc');
  const plan = await routines.capture({ document, options: { dialect: 'mysql', database: 'shop', sqlMode: [] }, selection: { active: texts['refill.prc'].indexOf('refill') }, assertSource() {} });
  assert.equal(plan.callCount, 3); assert.deepEqual(plan.unresolved, []); routines.dispose();
});
