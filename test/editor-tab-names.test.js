'use strict';

// Database | Query Files and Consoles as recorded in DataGrip 2026.3 (orig-dg/settings-query-files-0258.json and the -chip-, -chips-,
// -reset- and -noquery-0258 shots). DataGrip names a console's editor tab console [observe.sqlite] with the template
// $NAME$ [$DATASOURCE$].

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { formatTabName, tabName, registerEditorTabNames } = require('../src/db/editor-tab-names');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const labelPatch = require('../desktop/editor-tab-names.cjs');

test('the template names a console without .sql and a query file with its extension', () => {
  const console = { kind: 'console', fileName: 'console_1.sql', dataSource: 'MySQL 8.4 QA', database: 'rocketbrain_fixture' };
  assert.equal(tabName(console, '$NAME$ [$DATASOURCE$]', true), 'console_1 [MySQL 8.4 QA]');
  assert.equal(tabName(console, '$NAME$ $SEARCH_PATH$/$DATABASE$/$SCHEMA$', true),
    'console_1 rocketbrain_fixture/rocketbrain_fixture/rocketbrain_fixture');
  const query = { kind: 'query', fileName: 'query.sql', dataSource: 'MySQL 8.4 QA', database: '' };
  assert.equal(tabName(query, '$NAME$ [$DATASOURCE$]', true), 'query.sql [MySQL 8.4 QA]');
  assert.equal(tabName(query, '$NAME$ [$DATASOURCE$]', false), undefined, 'query files keep their name when the box is cleared');
  assert.equal(tabName(console, '   ', true), undefined, 'an empty name leaves the file its own');
  for (const template of ['$NAME$ [$DATASOURCE$]', '$DATASOURCE$: $NAME$ ($SCHEMA$)', undefined]) for (const dataSource of ['', undefined]) {
    assert.equal(tabName({ ...console, dataSource }, template, true), 'console_1', 'the data source was removed');
    assert.equal(tabName({ ...query, dataSource }, template, true), 'query.sql');
  }
  assert.equal(formatTabName('$NAME$ $UNKNOWN$', { NAME: 'a' }), 'a $UNKNOWN$');
});

test('open tabs get their names sent to the workbench, again when the template changes, and only when they change', async () => {
  const sent = [], listeners = { tabs: [], configuration: [] };
  let template = '$NAME$ [$DATASOURCE$]', queryFiles = true, dataSource = 'MySQL 8.4 QA';
  const uri = (file, scheme = 'file') => ({ scheme, path: `/c:/rb/${file}`, toString: () => `${scheme}:///c%3A/rb/${file}` });
  const tabs = [uri('console.sql'), uri('query.sql'), uri('Main.java'), uri('console.sql', 'untitled')].map(value => ({ input: { uri: value } }));
  const vscode = {
    window: { tabGroups: { all: [{ tabs }], onDidChangeTabs: listener => (listeners.tabs.push(listener), { dispose() {} }) } },
    workspace: {
      getConfiguration: () => ({ get: (key, fallback) => key === 'tabTemplate' ? template : key === 'tabTemplateForQueryFiles' ? queryFiles : fallback }),
      onDidChangeConfiguration: listener => (listeners.configuration.push(listener), { dispose() {} }),
    },
    commands: { executeCommand: async (id, names) => { sent.push([id, names]); return true; } },
  };
  const describe = value => value.path.endsWith('console.sql') ? { kind: 'console', fileName: 'console.sql', dataSource }
    : value.path.endsWith('query.sql') ? { kind: 'query', fileName: 'query.sql', dataSource: 'Local' } : undefined;
  const names = registerEditorTabNames(vscode, { describe, desktop: true });
  const settle = () => new Promise(resolve => setTimeout(resolve, 80));
  await settle();
  assert.deepEqual(sent, [['rocketbrain.desktop.editorTabNames',
    [['file:///c%3A/rb/console.sql', 'console [MySQL 8.4 QA]'], ['file:///c%3A/rb/query.sql', 'query.sql [Local]']]]]);
  listeners.tabs[0](); await settle();
  assert.equal(sent.length, 1, 'nothing changed, nothing is sent');
  queryFiles = false;
  listeners.configuration[0]({ affectsConfiguration: key => key === 'rocketbrain.database.console' }); await settle();
  assert.deepEqual(sent[1][1], [['file:///c%3A/rb/console.sql', 'console [MySQL 8.4 QA]']]);
  template = '$NAME$';
  names.refresh(); await settle();
  assert.deepEqual(sent[2][1], [['file:///c%3A/rb/console.sql', 'console']]);
  // The console of a removed data source loses the whole tail, and gets it again with its source.
  template = '$NAME$ [$DATASOURCE$]';
  names.refresh(); await settle(); dataSource = ''; names.refresh(); await settle();
  assert.deepEqual([sent[4][1], names.nameOf(tabs[0].input.uri)], [[['file:///c%3A/rb/console.sql', 'console']], 'console']);
  dataSource = 'MySQL 8.4 QA'; names.refresh(); await settle();
  assert.deepEqual(sent[5][1], [['file:///c%3A/rb/console.sql', 'console [MySQL 8.4 QA]']]);
  names.dispose();
  const elsewhere = registerEditorTabNames(vscode, { describe, desktop: false });
  await settle();
  assert.equal(sent.length, 6, 'outside the desktop build nothing is sent');
  elsewhere.dispose();
});

test('new consoles are named after the default file name, then _1 and _2', async () => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-console-name-'));
  try {
    const owner = '21a79717-53b0-4d7b-8671-13530594ab25';
    const files = createManagedConsoleFiles({ scheme: 'file', fsPath: storage, query: '', fragment: '' });
    assert.equal(path.basename(await files.createConsole(owner, undefined, 'scratch')), 'scratch.sql');
    assert.equal(path.basename(await files.createConsole(owner, undefined, 'scratch')), 'scratch_1.sql');
    assert.equal(path.basename(await files.createConsole(owner)), 'console.sql');
    await assert.rejects(files.createConsole(owner, undefined, 'a/b'));
  } finally { await fs.rm(storage, { recursive: true, force: true }); }
});

test('the label service returns the names it is given before its own patterns and tells editors', () => {
  // The patched pieces run in a small stand-in for CustomEditorLabelService.
  assert.match(labelPatch.patchedInterface, /setRocketbrainNames\?\(names/);
  const service = transformSync(`${labelPatch.namesState}
    class Service {
      fired = 0; enabled = true; patterns: string[] = [];
      _onDidChange = { fire: () => { this.fired++; } };
${labelPatch.patchedGetName}
			return undefined;
		}
		return 'pattern';
	}
    }
    module.exports = Service;`, { loader: 'ts', format: 'cjs' }).code;
  const holder = { exports: {} };
  new Function('module', service)(holder);
  const label = new holder.exports();
  const resource = { toString: () => 'file:///c%3A/rb/console.sql' };
  assert.equal(label.getName(resource), undefined);
  label.setRocketbrainNames([['file:///c%3A/rb/console.sql', 'console [MySQL 8.4 QA]']]);
  assert.equal(label.getName(resource), 'console [MySQL 8.4 QA]');
  assert.equal(label.fired, 1);
  label.setRocketbrainNames([]);
  assert.equal(label.getName(resource), undefined);
});
