'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const { ResultsView } = require('../src/results');

function exportHost({ existing = new Map(), answer } = {}) {
  let receive, clipboard;
  const posted = [], writes = [], warnings = [], errors = [];
  const vscode = {
    Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => ({ fsPath: value }) },
    FileType: { File: 1, Directory: 2 },
    env: { clipboard: { writeText: async text => { clipboard = text; } } },
    window: {
      showSaveDialog: async options => ({ fsPath: options.defaultUri.fsPath.replace(/result\.(\w+)$/u, 'chosen.$1') }),
      showWarningMessage: async (message, options, ...items) => { warnings.push({ message, modal: options.modal, items }); return answer; },
      showErrorMessage: message => errors.push(message)
    },
    workspace: { fs: {
      writeFile: async (uri, data) => writes.push({ path: uri.fsPath, data }),
      stat: async uri => {
        if (!existing.has(uri.fsPath)) throw Error('missing');
        return { type: existing.get(uri.fsPath) };
      }
    } }
  };
  const view = new ResultsView(vscode, { extensionUri: '/virtual', subscriptions: [] });
  const webview = { visible: true, webview: { cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
    postMessage: async message => { posted.push(message); },
    onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; } }, onDidDispose() {} };
  view.resolveWebviewView(webview);
  const result = { columns: ['id', 'name'], rows: [[1, 'Ada'], [2, 'Bo, Jr']],
    fields: [{ type: 3, originalTable: 'people', schema: 'app' }, { type: 253, charsetNr: 255, originalTable: 'people', schema: 'app' }] };
  const id = view.begin('SELECT id, name FROM people', 'MySQL');
  view.finish(id, result);
  return { view, id, posted, writes, warnings, errors, send: message => receive({ id, ...message }),
    ready: () => receive({ type: 'ready' }), clipboard: () => clipboard };
}

test('Export Data previews, copies and writes the chosen extractor with its options', async () => {
  const host = exportHost();
  await host.ready();
  const html = host.view.view.webview.html;
  assert.match(html, new RegExp(`data-export-directory="${os.homedir().replaceAll('\\', '\\\\')}"`));
  assert.match(html, /<button id="export" type="button" aria-haspopup="dialog" aria-controls="export-data" disabled>Export Data…<\/button>/);
  assert.match(html, /<section id="export-data" role="dialog" aria-modal="true"/);

  await host.send({ type: 'exportPreview', requestId: 'p1', extractor: 'csv', options: { columnHeader: true } });
  assert.deepEqual(host.posted.at(-1), { type: 'exportPreview', id: host.id, requestId: 'p1', text: 'id,name\n1,Ada\n2,"Bo, Jr"\n' });
  await host.send({ type: 'exportPreview', requestId: 'p2', extractor: 'xlsx', options: {} });
  assert.equal(host.posted.at(-1).error, 'The file is binary, so there is nothing to show here.');
  await host.send({ type: 'exportPreview', requestId: 'p3', extractor: 'insert', options: {} });
  assert.equal(host.posted.at(-1).text, "INSERT INTO app.people (id, name) VALUES (1, 'Ada');\nINSERT INTO app.people (id, name) VALUES (2, 'Bo, Jr');\n");
  await host.send({ type: 'exportPreview', requestId: 'p4', extractor: 'html-js', options: {} });
  assert.equal(host.posted.at(-1).error, 'Choose a supported extractor.');

  await host.send({ type: 'exportData', target: 'clipboard', extractor: 'markdown', options: { transpose: true } });
  assert.equal(host.clipboard(), '| | | |\n| :- | :- | :- |\n| **id** | 1 | 2 |\n| **name** | Ada | Bo, Jr |');

  const file = path.join(os.tmpdir(), 'rocketbrain-export', 'people.tsv');
  await host.send({ type: 'exportData', target: 'file', extractor: 'tsv', options: { rowHeader: true }, path: file });
  assert.deepEqual(host.writes.map(write => [write.path, write.data.toString('utf8')]), [[file, '1\t1\tAda\n2\t2\tBo, Jr\n']]);

  await host.send({ type: 'chooseExportFile', requestId: 'b1', extractor: 'json', path: path.join(os.tmpdir(), 'result.json') });
  assert.deepEqual(host.posted.at(-1), { type: 'exportFileChosen', id: host.id, requestId: 'b1', path: path.join(os.tmpdir(), 'chosen.json') });
  assert.deepEqual(host.errors, []);
});

test('Export Data refuses relative paths, folders and binary clipboard copies, and asks before replacing a file', async () => {
  const folder = path.join(os.tmpdir(), 'rocketbrain-export');
  const existingFile = path.join(folder, 'people.csv');
  const host = exportHost({ existing: new Map([[folder, 2], [existingFile, 1]]) });
  await host.ready();
  await host.send({ type: 'exportData', target: 'file', extractor: 'csv', options: {}, path: 'people.csv' });
  await host.send({ type: 'exportData', target: 'file', extractor: 'csv', options: {}, path: folder });
  await host.send({ type: 'exportData', target: 'clipboard', extractor: 'xlsx', options: {} });
  assert.deepEqual(host.errors.map(message => message.replace(/^Rocketbrain: /u, '')), ['Enter an absolute output file path.', 'The output file is a folder. Choose a file name.',
    'Binary extractors cannot copy to the clipboard. Export to a file instead.']);
  await host.send({ type: 'exportData', target: 'file', extractor: 'csv', options: {}, path: existingFile });
  assert.deepEqual(host.warnings, [{ message: 'people.csv already exists. Do you want to replace it?', modal: true, items: ['Replace'] }]);
  assert.equal(host.writes.length, 0);

  const replacing = exportHost({ existing: new Map([[existingFile, 1]]), answer: 'Replace' });
  await replacing.ready();
  await replacing.send({ type: 'exportData', target: 'file', extractor: 'xlsx', options: { transpose: true }, path: existingFile });
  assert.equal(replacing.writes.length, 1);
  assert.equal(replacing.writes[0].data.readUInt32LE(), 0x04034b50);
});
