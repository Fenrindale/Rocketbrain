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

test('the code style of the project is a source, and its indents of SQL join what the language has', async t => {
  const root = path.dirname(await fixture(t, '')), file = path.join(root, '.idea', 'codeStyles', 'Project.xml');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `<component name="ProjectCodeStyleConfiguration"><code_scheme name="Project" version="173"><SqlCodeStyleSettings version="7"><option name="KEYWORD_CASE" value="2" /></SqlCodeStyleSettings>
    <codeStyleSettings language="SQL"><indentOptions><option name="INDENT_SIZE" value="2" /></indentOptions></codeStyleSettings></code_scheme></component>`);
  const vscode = fakeVSCode(file, new Map([['[sql]', { 'editor.wordWrap': 'on', 'editor.tabSize': 8 }]]));
  vscode.workspace.workspaceFolders = [{ name: 'shop', uri: { scheme: 'file', fsPath: root } }, { name: 'other', uri: { scheme: 'file', fsPath: path.join(root, 'none') } }];
  const importer = createJetBrainsCodeStyleImport(vscode, { env: {}, platform: 'win32' });
  const [source, ...rest] = await importer.sources();
  assert.deepEqual([source.label, source.older, rest], ['Project shop', false, []]);
  const preview = await importer.previewProfile(source.id);
  assert.deepEqual(preview.entries.slice(0, 2).map(item => [item.key, item.value, item.changed]), [['rocketbrain.sql.codeStyle', { KEYWORD_CASE: 2 }, true],
    ['[sql]', { 'editor.wordWrap': 'on', 'editor.tabSize': 4, 'editor.indentSize': 2 }, true]]);
  await importer.apply(preview.token, ['rocketbrain.sql.codeStyle', '[sql]']);
  assert.deepEqual(vscode.updates, [['rocketbrain.sql.codeStyle', { KEYWORD_CASE: 2 }], ['[sql]', { 'editor.wordWrap': 'on', 'editor.tabSize': 4, 'editor.indentSize': 2 }]]);
  // The same file by hand, which has nothing new now.
  const again = await importer.chooseAndPreview();
  assert.deepEqual([again.source, again.entries.filter(item => item.changed).map(item => item.key)], [file, ['[rocketbrain-sqlite]', '[duckdb-sql]', '[rocketbrain-jdbc]']]);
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

test('the code style of the project is a source, and the indents of Java join what the language has', async t => {
  const root = path.dirname(await fixture(t, '')), file = path.join(root, '.idea', 'codeStyles', 'Project.xml');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `<component name="ProjectCodeStyleConfiguration"><code_scheme name="Project" version="173"><JavaCodeStyleSettings><option name="CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND" value="99" /></JavaCodeStyleSettings>
    <codeStyleSettings language="JAVA"><option name="BRACE_STYLE" value="2" /><indentOptions><option name="INDENT_SIZE" value="2" /></indentOptions></codeStyleSettings></code_scheme></component>`);
  const vscode = fakeVSCode(file, new Map([['[java]', { 'editor.wordWrap': 'on', 'editor.tabSize': 8 }], ['rocketbrain.java.codeStyle', { ELSE_ON_NEW_LINE: true }]]));
  vscode.workspace.workspaceFolders = [{ name: 'shop', uri: { scheme: 'file', fsPath: root } }, { name: 'other', uri: { scheme: 'file', fsPath: path.join(root, 'none') } }];
  const importer = createJetBrainsCodeStyleImport(vscode, { env: {}, platform: 'win32' }), [source, ...rest] = await importer.sources();
  assert.deepEqual([source.label, source.older, rest], ['Project shop', false, []]);
  const preview = await importer.previewProfile(source.id), expected = [['rocketbrain.java.codeStyle', { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 99, BRACE_STYLE: 2 }], ['[java]', { 'editor.wordWrap': 'on', 'editor.tabSize': 4, 'editor.indentSize': 2 }]];
  assert.deepEqual(preview.entries.map(item => [item.key, item.value, item.changed]), expected.map(item => [...item, true]));
  await importer.apply(preview.token, expected.map(([key]) => key)); assert.deepEqual(vscode.updates, expected);
});

test('what a scheme does not say of Java and SQL goes back to the usual of the IDE', async t => {
  const root = path.dirname(await fixture(t, '')), file = path.join(root, '.idea', 'codeStyles', 'Project.xml'); await fs.mkdir(path.dirname(file), { recursive: true });
  const previewOf = async (scheme, there) => {
    await fs.writeFile(file, `<component name="ProjectCodeStyleConfiguration"><code_scheme name="Project" version="173">${scheme}</code_scheme></component>`); const vscode = fakeVSCode(file, new Map(Object.entries(there))); vscode.workspace.workspaceFolders = [{ name: 'shop', uri: { scheme: 'file', fsPath: root } }];
    const importer = createJetBrainsCodeStyleImport(vscode, { env: {}, platform: 'win32' }), [source] = await importer.sources(), preview = await importer.previewProfile(source.id); await importer.apply(preview.token, preview.entries.map(item => item.key)); return vscode.updates;
  };
  const old = { 'rocketbrain.java.codeStyle': { BRACE_STYLE: 2 }, '[java]': { 'editor.wordWrap': 'on', 'editor.tabSize': 8, 'editor.indentSize': 2, 'editor.insertSpaces': false } }, usual = { 'editor.wordWrap': 'on', 'editor.tabSize': 4, 'editor.indentSize': 4, 'editor.insertSpaces': true };
  assert.deepEqual(await previewOf('', old), [['rocketbrain.java.codeStyle', {}], ['[java]', usual]]);
  assert.deepEqual(await previewOf('<codeStyleSettings language="JAVA"><indentOptions><option name="INDENT_SIZE" value="3" /></indentOptions></codeStyleSettings>', old), [['[java]', { ...usual, 'editor.indentSize': 3 }], ['rocketbrain.java.codeStyle', {}]]);
  // The indents of other languages aren't those of Java and SQL.
  const sql = ['[sql]', '[rocketbrain-sqlite]', '[duckdb-sql]', '[rocketbrain-jdbc]'];
  assert.deepEqual(await previewOf('<option name="OTHER_INDENT_OPTIONS"><value><option name="INDENT_SIZE" value="2" /></value></option>', {}), [['editor.tabSize', 2], ...['[java]', ...sql].map(key => [key, { 'editor.tabSize': 4 }])]);
  const oldSql = { 'rocketbrain.sql.codeStyle': { KEYWORD_CASE: 1 }, '[sql]': { 'editor.wordWrap': 'on', 'editor.tabSize': 2, 'editor.indentSize': 2 } };
  assert.deepEqual(await previewOf('', oldSql), [['rocketbrain.sql.codeStyle', {}], ['[sql]', { 'editor.wordWrap': 'on', 'editor.tabSize': 4, 'editor.indentSize': 4 }]]);
  assert.deepEqual((await previewOf('<SqlCodeStyleSettings version="7"><option name="KEYWORD_CASE" value="2" /></SqlCodeStyleSettings>', oldSql)).map(([key, value]) => key === '[sql]' ? value['editor.tabSize'] : value.KEYWORD_CASE), [2, 4]);
  assert.deepEqual(await previewOf('', {}), []);
});
