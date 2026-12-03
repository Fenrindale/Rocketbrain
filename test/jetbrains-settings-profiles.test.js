'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');
const { parseGlobalCodeStyleXml, discoverJetBrainsProfiles, readProfileCodeStyle,
  readCodeStylesFromZip, readKeymapsFromZip } = require('../src/jetbrains-settings-profiles');
const { createJetBrainsCodeStyleImport } = require('../src/jetbrains-code-style-import');
const { createJetBrainsKeymapImport } = require('../src/jetbrains-keymap-import');

const xml = (tabs = false, width = 4) => Buffer.from(
  `<code_scheme name="Default" version="173"><option name="OTHER_INDENT_OPTIONS"><value>` +
  `<option name="USE_TAB_CHARACTER" value="${tabs}" />` +
  `<option name="INDENT_SIZE" value="${width}" />` +
  `<option name="TAB_SIZE" value="8" />` +
  `</value></option><codeStyleSettings language="JAVA"><option name="INDENT_SIZE" value="12" /></codeStyleSettings></code_scheme>`);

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
