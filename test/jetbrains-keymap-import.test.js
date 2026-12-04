'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { normalizedKeystroke, parseKeymapXml, createJetBrainsKeymapImport } =
  require('../src/jetbrains-keymap-import');

const xml = key => Buffer.from(`<keymap version="1" name="Custom" parent="$default">
  <action id="GotoDeclaration"><keyboard-shortcut first-keystroke="${key}" /></action>
  <action id="FindUsages"><keyboard-shortcut first-keystroke="alt f7" /></action>
  <action id="RecentFiles"><keyboard-shortcut first-keystroke="ctrl alt e" /></action>
  <action id="UnknownAction"><keyboard-shortcut first-keystroke="ctrl z" /></action>
  <action id="ExtractMethod"><keyboard-shortcut first-keystroke="ctrl k" second-keystroke="ctrl m" /></action>
  <action id="GotoAction"><mouse-shortcut keystroke="control button1" /></action>
</keymap>`);

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-keymap-import-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^rocketbrain-keymap-import-/u);
    await fs.rm(root, { recursive: true, force: true });
  });
  const file = path.join(root, 'JetBrains', 'IntelliJIdea2026.3', 'keymaps', 'Custom.xml');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, xml('shift ctrl b'));
  return { root, file };
}

test('custom keymap parser accepts only mapped, one-stroke Windows keyboard shortcuts', () => {
  assert.equal(normalizedKeystroke('shift ctrl B'), 'ctrl+shift+b');
  assert.equal(normalizedKeystroke('alt F7'), 'alt+f7');
  for (const key of ['meta B', 'ctrl ctrl B', 'ctrl BACK_SLASH', 'ctrl k ctrl m', 'ctrl']) {
    assert.equal(normalizedKeystroke(key), undefined);
  }
  const result = parseKeymapXml(xml('shift ctrl b'));
  assert.deepEqual(result.entries.map(entry => [entry.actionId, entry.command, entry.key]), [
    ['GotoDeclaration', 'rocketbrain.goToDeclarationOrUsages', 'ctrl+shift+b'],
    ['FindUsages', 'rocketbrain.java.findUsages', 'alt+f7'],
    ['RecentFiles', 'rocketbrain.recentFiles', 'ctrl+alt+e'],
  ]);
  assert.equal(result.skipped, 2);
  assert.equal(result.name, 'Custom');
  assert.throws(() => parseKeymapXml(Buffer.from('<!DOCTYPE keymap><keymap/>')), /document type/u);
  assert.throws(() => parseKeymapXml(Buffer.from('<settings/>')), /custom keymap/u);
  assert.throws(() => parseKeymapXml(Buffer.from('<keymap><action id="RecentFiles"/><action id="RecentFiles"/></keymap>')), /duplicate/u);
  assert.deepEqual(parseKeymapXml(Buffer.from('<keymap><action id="constructor"><keyboard-shortcut first-keystroke="ctrl a"/></action></keymap>')).entries, []);
});

test('local profile preview is read-only, cancellable, and invalidates changed input', async t => {
  const { root, file } = await fixture(t);
  const importer = createJetBrainsKeymapImport({}, { env: { APPDATA: root }, platform: 'win32' });
  const [source] = await importer.sources();
  assert.equal(source.label, 'IntelliJ IDEA 2026.3');
  const cancelled = await importer.previewProfile(source.id);
  assert.equal(cancelled.entries.length, 3);
  assert.equal(importer.cancel(cancelled.token), true);
  await assert.rejects(importer.validate(cancelled.token), /expired/u);
  const stale = await importer.previewProfile(source.id);
  await fs.writeFile(file, xml('ctrl alt b'));
  await assert.rejects(importer.validate(stale.token), /changed after the preview/u);
  const current = await importer.previewProfile(source.id);
  assert.equal(await importer.validate(current.token), true);
  assert.equal(importer.cancel(current.token), true);
});

test('local profile rejects ambiguous or linked custom keymaps', async t => {
  const { root, file } = await fixture(t);
  const importer = createJetBrainsKeymapImport({}, { env: { APPDATA: root }, platform: 'win32' });
  const [source] = await importer.sources();
  await fs.writeFile(path.join(path.dirname(file), 'Another.xml'), xml('ctrl b'));
  await assert.rejects(importer.previewProfile(source.id), /exactly one/u);
  await fs.rm(path.join(path.dirname(file), 'Another.xml'));
  const linked = path.join(path.dirname(file), 'Linked.xml');
  try {
    await fs.rename(file, linked);
    await fs.symlink(linked, file, 'file');
    await assert.rejects(importer.previewProfile(source.id), /linked/u);
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
  }
});

test('an older preview finishing last cannot invalidate the newer preview token', { timeout: 5000 }, async t => {
  const { root, file } = await fixture(t);
  const pending = [];
  let holdReads = true;
  const fileSystem = new Proxy(fs, { get(target, property) {
    if (property === 'readFile') return selected => holdReads && path.basename(selected).toLowerCase() === 'custom.xml'
      ? new Promise(resolve => pending.push(resolve)) : fs.readFile(selected);
    return target[property];
  } });
  const importer = createJetBrainsKeymapImport({}, { env: { APPDATA: root }, platform: 'win32', fileSystem });
  const [source] = await importer.sources();
  const waitForReads = async count => {
    const deadline = Date.now() + 2000;
    while (pending.length < count && Date.now() < deadline) await flush();
    assert.equal(pending.length, count, `Expected ${count} controlled keymap read(s).`);
  };
  const older = importer.previewProfile(source.id);
  await waitForReads(1);
  const newer = importer.previewProfile(source.id);
  await waitForReads(2);
  const latest = xml('ctrl alt b');
  await fs.writeFile(file, latest);
  holdReads = false;
  pending[1](latest);
  const newerPreview = await newer;
  pending[0](xml('shift ctrl b'));
  const olderPreview = await older;
  assert.notEqual(newerPreview.token, olderPreview.token);
  assert.equal(await importer.validate(newerPreview.token), true);
  assert.equal(importer.cancel(olderPreview.token), true);
  assert.equal(await importer.validate(newerPreview.token), true);
});
