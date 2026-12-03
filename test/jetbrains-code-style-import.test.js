'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { parseExportedEditorConfig, createJetBrainsCodeStyleImport } = require('../src/jetbrains-code-style-import');

function fakeVSCode(file, values = new Map(), failKey) {
  const updates = [];
  let cancelled = false;
  return {
    values, updates, cancel() { cancelled = true; },
    ConfigurationTarget: { Global: 1 },
    window: { async showOpenDialog() { return cancelled ? undefined : [{ fsPath: file }]; } },
    workspace: { getConfiguration() { return {
      inspect(key) { return { globalValue: values.get(key) }; },
      async update(key, value, target) {
        assert.equal(target, 1);
        if (key === failKey) throw Error('simulated write failure');
        updates.push([key, value]);
        if (value === undefined) values.delete(key); else values.set(key, value);
      },
    }; } },
  };
}

async function fixture(t, contents) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-exported-style-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'JetBrains.editorconfig');
  await fs.writeFile(file, contents);
  return file;
}

test('only supported global EditorConfig values are mapped', () => {
  const entries = parseExportedEditorConfig(`root = true
password = secret
[*.java]
indent_size = 8
[*]
indent_style = space
indent_size = 4
tab_width = 8
end_of_line = crlf
insert_final_newline = true
trim_trailing_whitespace = false
ij_java_align_multiline_parameters = true
[*.sql]
indent_size = 6`);
  assert.deepEqual(entries.map(({ key, value }) => [key, value]), [
    ['editor.insertSpaces', true], ['editor.tabSize', 4], ['files.eol', '\r\n'],
    ['files.insertFinalNewline', true], ['files.trimTrailingWhitespace', false],
  ]);
  assert.deepEqual(parseExportedEditorConfig('[*.java]\nindent_size=8'), []);
  assert.deepEqual(parseExportedEditorConfig('[*]\nindent_style=tab\ntab_width=2').map(({ key, value }) => [key, value]),
    [['editor.insertSpaces', false], ['editor.tabSize', 2]]);
});

test('cancel does not inspect or change a profile', async t => {
  const file = await fixture(t, '[*]\nindent_size=4');
  const vscode = fakeVSCode(file);
  const importer = createJetBrainsCodeStyleImport(vscode);
  vscode.cancel();
  assert.equal(await importer.chooseAndPreview(), undefined);
  assert.equal(vscode.updates.length, 0);
});

test('explicit file preview and selected apply preserve existing settings', async t => {
  const file = await fixture(t, '[*]\nindent_style=space\nindent_size=4\ninsert_final_newline=true');
  const vscode = fakeVSCode(file, new Map([['editor.tabSize', 2]]));
  const importer = createJetBrainsCodeStyleImport(vscode);
  const preview = await importer.chooseAndPreview();
  assert.equal(preview.source, file);
  assert.deepEqual(preview.entries.map(entry => entry.key),
    ['editor.insertSpaces', 'editor.tabSize', 'files.insertFinalNewline']);
  assert.equal(vscode.updates.length, 0);
  assert.deepEqual(await importer.apply(preview.token, ['editor.tabSize']),
    { count: 1, keys: ['editor.tabSize'] });
  assert.deepEqual(vscode.updates, [['editor.tabSize', 4]]);
  assert.equal(vscode.values.has('editor.insertSpaces'), false);
  await assert.rejects(importer.apply(preview.token, ['editor.insertSpaces']), /expired/);
});

test('changed source, changed target, and invalid selection reject without writes', async t => {
  const file = await fixture(t, '[*]\nindent_size=4');
  const vscode = fakeVSCode(file);
  const importer = createJetBrainsCodeStyleImport(vscode);
  let preview = await importer.chooseAndPreview();
  await assert.rejects(importer.apply(preview.token, ['remote.password']), /Choose only settings/);
  await fs.writeFile(file, '[*]\nindent_size=8');
  await assert.rejects(importer.apply(preview.token, ['editor.tabSize']), /changed after the preview/);
  preview = await importer.chooseAndPreview();
  vscode.values.set('editor.tabSize', 12);
  await assert.rejects(importer.apply(preview.token, ['editor.tabSize']), /Rocketbrain settings changed/);
  assert.equal(vscode.updates.length, 0);
});

test('failed import restores earlier selected settings', async t => {
  const file = await fixture(t, '[*]\nindent_style=space\nindent_size=4');
  const vscode = fakeVSCode(file, new Map([['editor.insertSpaces', false]]), 'editor.tabSize');
  const importer = createJetBrainsCodeStyleImport(vscode);
  const preview = await importer.chooseAndPreview();
  await assert.rejects(importer.apply(preview.token, preview.entries.map(entry => entry.key)), /earlier changes were restored/);
  assert.equal(vscode.values.get('editor.insertSpaces'), false);
  assert.equal(vscode.values.has('editor.tabSize'), false);
});
