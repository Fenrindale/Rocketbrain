'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');
const { parseGlobalCodeStyleXml, discoverJetBrainsProfiles, readProfileCodeStyle,
  readCodeStylesFromZip, readKeymapsFromZip, readZipComponentPreview } = require('../src/jetbrains-settings-profiles');
const { createJetBrainsCodeStyleImport } = require('../src/jetbrains-code-style-import');
const { createJetBrainsKeymapImport } = require('../src/jetbrains-keymap-import');

const xml = (tabs = false, width = 4) => Buffer.from(
  `<code_scheme name="Default" version="173"><option name="OTHER_INDENT_OPTIONS"><value>` +
  `<option name="USE_TAB_CHARACTER" value="${tabs}" />` +
  `<option name="INDENT_SIZE" value="${width}" />` +
  `<option name="TAB_SIZE" value="8" />` +
  `</value></option><codeStyleSettings language="Groovy"><option name="INDENT_SIZE" value="12" /></codeStyleSettings></code_scheme>`);

const crcTable = Uint32Array.from({ length: 256 }, (_, initial) => {
  let crc = initial;
  for (let index = 0; index < 8; index++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  return crc >>> 0;
});
function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const item of entries) {
    const name = Buffer.from(item.name);
    const data = Buffer.from(item.data ?? '');
    const payload = item.deflated ? zlib.deflateRawSync(data) : data;
    const crc = item.badCrc ? 0 : crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034B50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(item.flags ?? 0, 6);
    localHeader.writeUInt16LE(item.deflated ? 8 : 0, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    local.push(localHeader, name, payload);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014B50, 0);
    centralHeader.writeUInt16LE(0x0314, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(item.flags ?? 0, 8);
    centralHeader.writeUInt16LE(item.deflated ? 8 : 0, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt32LE(((item.mode ?? 0x8000) << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, name);
    offset += localHeader.length + name.length + payload.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054B50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

async function tempRoot(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-jb-settings-'));
  t.after(async () => {
    const resolved = path.resolve(directory);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.match(path.basename(resolved), /^rocketbrain-jb-settings-/);
    await fs.rm(resolved, { recursive: true, force: true });
  });
  return directory;
}

test('IDE code style parser reads only bounded global indentation values', () => {
  assert.deepEqual(parseGlobalCodeStyleXml(xml()).map(item => [item.key, item.value]),
    [['editor.insertSpaces', true], ['editor.tabSize', 4]]);
  assert.deepEqual(parseGlobalCodeStyleXml(xml(true)).map(item => [item.key, item.value]),
    [['editor.insertSpaces', false], ['editor.tabSize', 8]]);
  assert.throws(() => parseGlobalCodeStyleXml(Buffer.from('<!DOCTYPE code_scheme><code_scheme/>')), /document type/);
  assert.throws(() => parseGlobalCodeStyleXml(Buffer.from('<settings/>')), /IDE code style/);
  assert.throws(() => parseGlobalCodeStyleXml(Buffer.alloc(1024 * 1024 + 1)), /1 MiB/);
});

test('the style and the indents of Java come from a scheme and from the code style of a project', () => {
  const scheme = `<code_scheme name="Project" version="173">
    <option name="RIGHT_MARGIN" value="100" />
    <JavaCodeStyleSettings><option name="SPACE_WITHIN_RECORD_HEADER" value="true" /><option name="NOT_KNOWN" value="4" /><option name="IMPORT_LAYOUT_TABLE"><value><package name="" withSubpackages="true" static="false" /><emptyLine /><package name="" withSubpackages="true" static="true" /></value></option></JavaCodeStyleSettings>
    <codeStyleSettings language="kotlin"><option name="BRACE_STYLE" value="3" /></codeStyleSettings>
    <codeStyleSettings language="JAVA"><option name="BRACE_STYLE" value="2" /><option name="CLASS_BRACE_STYLE" value="1" />
      <indentOptions><option name="INDENT_SIZE" value="2" /><option name="CONTINUATION_INDENT_SIZE" value="4" /><option name="USE_TAB_CHARACTER" value="true" /></indentOptions></codeStyleSettings>
  </code_scheme>`;
  for (const text of [scheme, `<component name="ProjectCodeStyleConfiguration">${scheme}</component>`]) assert.deepEqual(parseGlobalCodeStyleXml(Buffer.from(text)), [
    { key: 'rocketbrain.java.codeStyle', value: { RIGHT_MARGIN: 100, SPACE_WITHIN_RECORD_HEADER: true, BRACE_STYLE: 2, CONTINUATION_INDENT_SIZE: 4, IMPORT_LAYOUT_TABLE: 'module *|*||static *' }, label: 'Code style of Java' },
    { key: '[java]', value: { 'editor.tabSize': 4, 'editor.indentSize': 2, 'editor.insertSpaces': false }, isPart: true, label: 'Indents of Java' }]);
  for (const outside of ['<component name="ProjectDictionaryState">', '<component name="ProjectCodeStyleConfiguration"><state/>']) assert.throws(() => parseGlobalCodeStyleXml(Buffer.from(`${outside}${scheme}</component>`)), /IDE code style/);
  assert.throws(() => parseGlobalCodeStyleXml(Buffer.from('<component name="ProjectCodeStyleConfiguration"></component>')), /IDE code style/);
});

test('the style and the indents of SQL come from a scheme and from the code style of a project', () => {
  const scheme = `<code_scheme name="Project" version="173">
    <SqlCodeStyleSettings version="7">
      <option name="KEYWORD_CASE" value="2" /><option name="QUERY_ALIGN_ELEMENTS" value="false" /><option name="QUERY_IN_ONE_STRING" value="99" />
      <option name="TYPE_CASE" value="0" /><option name="NOT_KNOWN" value="4" /><option name="INDEX_NAME_TEMPLATE" value="ix_{table}" />
    </SqlCodeStyleSettings>
    <MySQLCodeStyleSettings version="7"><option name="IDENTIFIER_CASE" value="2" /></MySQLCodeStyleSettings>
    <codeStyleSettings language="kotlin"><option name="KEEP_FIRST_COLUMN_COMMENT" value="false" /></codeStyleSettings>
    <codeStyleSettings language="SQL"><option name="KEEP_LINE_BREAKS" value="false" />
      <indentOptions><option name="INDENT_SIZE" value="2" /><option name="USE_TAB_CHARACTER" value="true" /></indentOptions></codeStyleSettings>
  </code_scheme>`;
  const style = { key: 'rocketbrain.sql.codeStyle', value: { KEYWORD_CASE: 2, QUERY_ALIGN_ELEMENTS: false, INDEX_NAME_TEMPLATE: 'ix_{table}', 'common.KEEP_LINE_BREAKS': false }, label: 'Code style of SQL' };
  const indents = { 'editor.tabSize': 4, 'editor.indentSize': 2, 'editor.insertSpaces': false };
  for (const text of [scheme, `<component name="ProjectCodeStyleConfiguration">${scheme}</component>`]) {
    const [first, ...others] = parseGlobalCodeStyleXml(Buffer.from(text));
    assert.deepEqual(first, style, 'a value that is no choice and a name that is not known are left out, and so is what is usual');
    assert.deepEqual(others.map(item => [item.key, item.value, item.isPart]), ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'].map(language => [`[${language}]`, indents, true]));
  }
  assert.throws(() => parseGlobalCodeStyleXml(Buffer.from(`<component name="ProjectDictionaryState">${scheme}</component>`)), /IDE code style/);
  assert.throws(() => parseGlobalCodeStyleXml(Buffer.from('<component name="ProjectCodeStyleConfiguration"><state /></component>')), /IDE code style/);
});

test('Windows profile discovery lists recent and older IDEA/DataGrip configurations', async t => {
  const root = await tempRoot(t);
  const base = path.join(root, 'JetBrains');
  const idea = path.join(base, 'IntelliJIdea2026.3');
  const dataGrip = path.join(base, 'DataGrip2025.2');
  await fs.mkdir(path.join(idea, 'codestyles'), { recursive: true });
  await fs.mkdir(dataGrip);
  await fs.mkdir(path.join(base, 'Unrelated2026.3'));
  await fs.writeFile(path.join(idea, 'codestyles', 'Default.xml'), xml());
  const now = Date.now();
  await fs.utimes(dataGrip, new Date(now - 200 * 86400000), new Date(now - 200 * 86400000));
  const profiles = await discoverJetBrainsProfiles({ env: { APPDATA: root }, platform: 'win32', now });
  assert.deepEqual(profiles.map(item => [item.label, item.older]),
    [['IntelliJ IDEA 2026.3', false], ['DataGrip 2025.2', true]]);
  assert.deepEqual((await readProfileCodeStyle(profiles[0])).entries.map(item => [item.key, item.value]),
    [['editor.insertSpaces', true], ['editor.tabSize', 4]]);
  assert.deepEqual((await readProfileCodeStyle(profiles[1])).entries, []);
});

test('profile preview can be cancelled and rejects changed source before applying', async t => {
  const root = await tempRoot(t);
  const scheme = path.join(root, 'JetBrains', 'IntelliJIdea2026.3', 'codestyles', 'Default.xml');
  await fs.mkdir(path.dirname(scheme), { recursive: true });
  await fs.writeFile(scheme, xml());
  const values = new Map(), updates = [];
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    workspace: { getConfiguration: () => ({
      inspect: key => ({ globalValue: values.get(key) }),
      update: async (key, value) => { updates.push([key, value]); values.set(key, value); },
    }) },
  };
  const importer = createJetBrainsCodeStyleImport(vscode, { env: { APPDATA: root }, platform: 'win32' });
  const [source] = await importer.sources();
  const cancelled = await importer.previewProfile(source.id);
  assert.equal(importer.cancel(cancelled.token), true);
  await assert.rejects(importer.apply(cancelled.token, ['editor.tabSize']), /expired/);
  const stale = await importer.previewProfile(source.id);
  await fs.writeFile(scheme, xml(false, 6));
  await assert.rejects(importer.apply(stale.token, ['editor.tabSize']), /changed after the preview/);
  assert.deepEqual(updates, []);
  const valid = await importer.previewProfile(source.id);
  assert.deepEqual(await importer.apply(valid.token, ['editor.tabSize']),
    { count: 1, keys: ['editor.tabSize'] });
  assert.deepEqual(updates, [['editor.tabSize', 6]]);
});

test('exported settings ZIP reads a single default scheme without extraction', async () => {
  const archive = zip([
    { name: 'options/other.xml', data: '<private>ignored</private>' },
    { name: 'codestyles/Default.xml', data: xml(), deflated: true },
  ]);
  const result = await readCodeStylesFromZip(archive);
  assert.equal(result.scheme, 'Default.xml');
  assert.deepEqual(result.entries.map(item => [item.key, item.value]),
    [['editor.insertSpaces', true], ['editor.tabSize', 4]]);
  assert.deepEqual((await readCodeStylesFromZip(zip([
    { name: 'codestyles/One.xml', data: xml() },
    { name: 'codestyles/Two.xml', data: xml() },
  ]))).entries, []);
});

test('selected settings ZIP requires review and keeps cancel free of writes', async t => {
  const root = await tempRoot(t);
  const file = path.join(root, 'settings.zip');
  await fs.writeFile(file, zip([{ name: 'codestyles/Default.xml', data: xml() }]));
  const updates = [];
  let cancelled = false;
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    window: { showOpenDialog: async () => cancelled ? undefined : [{ fsPath: file }] },
    workspace: { getConfiguration: () => ({
      inspect: () => ({ globalValue: undefined }),
      update: async (key, value) => updates.push([key, value]),
    }) },
  };
  const importer = createJetBrainsCodeStyleImport(vscode);
  cancelled = true;
  assert.equal(await importer.chooseArchiveAndPreview(), undefined);
  assert.deepEqual(updates, []);
  cancelled = false;
  const preview = await importer.chooseArchiveAndPreview();
  assert.deepEqual(preview.entries.map(item => item.key), ['editor.insertSpaces', 'editor.tabSize']);
  assert.deepEqual(updates, []);
  await fs.writeFile(file, zip([{ name: 'codestyles/Default.xml', data: xml(false, 6) }]));
  await assert.rejects(importer.apply(preview.token, ['editor.tabSize']), /changed after the preview/);
  assert.deepEqual(updates, []);
});

test('manual ZIP component review shows supported scope without exposing database content', async t => {
  const root = await tempRoot(t);
  const file = path.join(root, 'settings.zip');
  const privateValue = 'synthetic-private-url-password-do-not-show';
  await fs.writeFile(file, zip([
    { name: 'codestyles/Default.xml', data: xml() },
    { name: 'keymaps/Custom.xml', data: '<keymap version="1" name="Custom" />' },
    { name: 'options/dataSources.xml', data: `<database>${privateValue}</database>` },
    { name: 'options/other.xml', data: '<state />' },
  ]));
  const snapshot = await readZipComponentPreview(file);
  assert.deepEqual(snapshot.components.map(item => [item.id, item.supported]), [
    ['code-style', true], ['keymap', false], ['global-data-sources', false], ['other', false],
  ]);
  assert.equal(JSON.stringify(snapshot).includes(privateValue), false);
  const values = new Map([['editor.insertSpaces', false], ['editor.tabSize', 2]]);
  const updates = [];
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    window: { showOpenDialog: async () => [{ fsPath: file }] },
    workspace: { getConfiguration: () => ({
      inspect: key => ({ globalValue: values.get(key) }),
      update: async (key, value) => { updates.push([key, value]); values.set(key, value); },
    }) },
  };
  const importer = createJetBrainsCodeStyleImport(vscode);
  const cancelled = await importer.chooseArchiveComponentsAndPreview();
  assert.equal(importer.cancel(cancelled.token), true);
  await assert.rejects(importer.applyArchiveComponents(cancelled.token, ['code-style']), /expired/);
  assert.deepEqual(updates, []);
  const preview = await importer.chooseArchiveComponentsAndPreview();
  await assert.rejects(importer.applyArchiveComponents(preview.token, ['keymap']), /supported component/);
  assert.deepEqual(await importer.applyArchiveComponents(preview.token, ['code-style']), {
    count: 2, keys: ['editor.insertSpaces', 'editor.tabSize'],
    components: ['code-style'], restartRequired: false,
  });
  assert.deepEqual(updates, [['editor.insertSpaces', true], ['editor.tabSize', 4]]);
});

test('manual ZIP rejects unsafe unsupported entries without reading their content', async t => {
  const root = await tempRoot(t);
  const file = path.join(root, 'settings.zip');
  for (const entries of [
    [{ name: '../dataSources.xml', data: '<database />' }],
    [{ name: 'dataSources.xml', data: '<database />' },
      { name: 'DATASOURCES.XML', data: '<database />' }],
    [{ name: 'dataSources.xml', data: '<database />', flags: 1 }],
  ]) {
    await fs.writeFile(file, zip(entries));
    await assert.rejects(readZipComponentPreview(file), /unsafe or duplicate|ZIP is damaged/);
  }
});

test('manual ZIP component import rejects changed archive and rolls back a failed update', async t => {
  const root = await tempRoot(t);
  const file = path.join(root, 'settings.zip');
  await fs.writeFile(file, zip([{ name: 'codestyles/Default.xml', data: xml() }]));
  const values = new Map([['editor.insertSpaces', false], ['editor.tabSize', 2]]);
  let failSecond = false;
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    window: { showOpenDialog: async () => [{ fsPath: file }] },
    workspace: { getConfiguration: () => ({
      inspect: key => ({ globalValue: values.get(key) }),
      update: async (key, value) => {
        if (failSecond && key === 'editor.tabSize') throw Error('synthetic write failure');
        values.set(key, value);
      },
    }) },
  };
  const importer = createJetBrainsCodeStyleImport(vscode);
  const stale = await importer.chooseArchiveComponentsAndPreview();
  await fs.writeFile(file, zip([{ name: 'codestyles/Default.xml', data: xml(false, 6) }]));
  await assert.rejects(importer.applyArchiveComponents(stale.token, ['code-style']), /changed after the preview/);
  assert.deepEqual([...values], [['editor.insertSpaces', false], ['editor.tabSize', 2]]);
  const preview = await importer.chooseArchiveComponentsAndPreview();
  failSecond = true;
  await assert.rejects(importer.applyArchiveComponents(preview.token, ['code-style']), /earlier changes were restored/);
  assert.deepEqual([...values], [['editor.insertSpaces', false], ['editor.tabSize', 2]]);
});

test('cancelling manual ZIP application restores a completed first setting', async t => {
  const root = await tempRoot(t);
  const file = path.join(root, 'settings.zip');
  await fs.writeFile(file, zip([{ name: 'codestyles/Default.xml', data: xml() }]));
  const values = new Map([['editor.insertSpaces', false], ['editor.tabSize', 2]]);
  let firstUpdateStarted;
  const started = new Promise(resolve => { firstUpdateStarted = resolve; });
  let releaseFirst;
  const hold = new Promise(resolve => { releaseFirst = resolve; });
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    window: { showOpenDialog: async () => [{ fsPath: file }] },
    workspace: { getConfiguration: () => ({
      inspect: key => ({ globalValue: values.get(key) }),
      update: async (key, value) => {
        values.set(key, value);
        if (key === 'editor.insertSpaces' && value === true) {
          firstUpdateStarted();
          await hold;
        }
      },
    }) },
  };
  const importer = createJetBrainsCodeStyleImport(vscode);
  const preview = await importer.chooseArchiveComponentsAndPreview();
  const applying = importer.applyArchiveComponents(preview.token, ['code-style']);
  await started;
  assert.equal(importer.cancel(preview.token), true);
  releaseFirst();
  await assert.rejects(applying, /earlier changes were restored/);
  assert.deepEqual([...values], [['editor.insertSpaces', false], ['editor.tabSize', 2]]);
});

test('settings ZIP rejects traversal, duplicates, links, encryption, and bad CRC', async () => {
  for (const entries of [
    [{ name: '../codestyles/Default.xml', data: xml() }],
    [{ name: 'codestyles/Default.xml', data: xml() }, { name: 'CODESTYLES/default.xml', data: xml() }],
    [{ name: 'codestyles/Default.xml', data: xml() }, { name: 'nested/codestyles/Default.xml', data: xml(false, 6) }],
    [{ name: 'codestyles/Default.xml', data: xml(), mode: 0xA000 }],
    [{ name: 'codestyles/Default.xml', data: xml(), flags: 1 }],
    [{ name: 'codestyles/Default.xml', data: xml(), badCrc: true }],
  ]) {
    await assert.rejects(readCodeStylesFromZip(zip(entries)));
  }
});

test('settings ZIP isolates one custom keymap and rejects ambiguous or unsafe archives', async () => {
  const keymap = '<keymap version="1" name="Custom" parent="$default"><action id="RecentFiles"><keyboard-shortcut first-keystroke="ctrl alt e" /></action></keymap>';
  const selected = await readKeymapsFromZip(zip([
    { name: 'options/other.xml', data: '<private>ignored</private>' },
    { name: 'keymaps/Custom.xml', data: keymap, deflated: true },
  ]));
  assert.equal(selected.name, 'Custom.xml');
  assert.equal(selected.bytes.toString(), keymap);
  for (const entries of [
    [{ name: 'keymaps/One.xml', data: keymap }, { name: 'keymaps/Two.xml', data: keymap }],
    [{ name: '../keymaps/Custom.xml', data: keymap }],
    [{ name: 'keymaps/Custom.xml', data: keymap, badCrc: true }],
    [{ name: 'keymaps/Custom.xml', data: keymap, mode: 0xA000 }],
  ]) await assert.rejects(readKeymapsFromZip(zip(entries)));
});

test('exported keymap ZIP preview is read-only and rejects a changed archive', async t => {
  const root = await tempRoot(t);
  const file = path.join(root, 'settings.zip');
  const keymap = key => `<keymap version="1" name="Custom" parent="$default"><action id="RecentFiles"><keyboard-shortcut first-keystroke="${key}" /></action></keymap>`;
  await fs.writeFile(file, zip([{ name: 'keymaps/Custom.xml', data: keymap('ctrl alt e') }]));
  const importer = createJetBrainsKeymapImport({ window: { showOpenDialog: async () => [{ fsPath: file }] } });
  const preview = await importer.chooseArchiveAndPreview();
  assert.deepEqual(preview.entries.map(entry => [entry.command, entry.key]), [['rocketbrain.recentFiles', 'ctrl+alt+e']]);
  await fs.writeFile(file, zip([{ name: 'keymaps/Custom.xml', data: keymap('ctrl shift e') }]));
  await assert.rejects(importer.validate(preview.token), /changed after the preview/u);
});
