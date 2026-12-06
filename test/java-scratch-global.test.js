'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { storagePaths, migrateLegacyScratchFiles } = require('../src/java/scratch-storage');
const { registerJavaUtilities } = require('../src/java/utilities-vscode');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-global-scratch-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const globalRoot = path.join(root, 'global');
  const workspaceA = path.join(root, 'workspace-a');
  const workspaceB = path.join(root, 'workspace-b');
  await Promise.all([globalRoot, workspaceA, workspaceB].map(directory =>
    fs.mkdir(directory, { recursive: true })));
  return { root, globalRoot, workspaceA, workspaceB };
}

const uri = fsPath => ({ scheme: 'file', fsPath });
class EventEmitter {
  event = () => ({ dispose() {} });
  fire() {}
  dispose() {}
}

test('Java scratch uses global storage across two workspaces and retains its contents', async t => {
  const { globalRoot, workspaceA, workspaceB } = await fixture(t);
  async function openIn(workspaceRoot) {
    const shown = [];
    const vscode = {
      EventEmitter,
      Uri: { file: uri },
      workspace: { isTrusted: true, textDocuments: [], getWorkspaceFolder: () => undefined,
        openTextDocument: async file => ({ uri: file }) },
      window: { activeTextEditor: undefined,
        createOutputChannel: () => ({ dispose() {} }),
        showTextDocument: async document => { shown.push(document.uri.fsPath); } },
      commands: { registerCommand: () => ({ dispose() {} }) }
    };
    const api = registerJavaUtilities({ globalStorageUri: uri(globalRoot), storageUri: uri(workspaceRoot) },
      vscode, { java: {} });
    return { api, shown };
  }
  const first = await openIn(workspaceA);
  const created = await first.api.openScratch({ name: 'Shared' });
  await fs.writeFile(created.uri.fsPath, 'System.out.println("shared");\n');
  await first.api.dispose();
  const second = await openIn(workspaceB);
  try {
    const reopened = await second.api.openScratch({ name: 'Shared' });
    assert.equal(reopened.uri.fsPath, created.uri.fsPath);
    assert.equal(await fs.readFile(reopened.uri.fsPath, 'utf8'), 'System.out.println("shared");\n');
    assert.deepEqual(second.shown, [created.uri.fsPath]);
    assert.equal(reopened.uri.fsPath, path.join(globalRoot, 'java-scratch', 'Shared.jsh'));
  } finally { await second.api.dispose(); }
});

test('legacy workspace scratches copy to global storage without deleting originals or overwriting collisions', async t => {
  const { globalRoot, workspaceA, workspaceB } = await fixture(t);
  const scratchDirectory = path.join(globalRoot, 'java-scratch');
  const legacyA = path.join(workspaceA, 'java-scratch');
  const legacyB = path.join(workspaceB, 'java-scratch');
  await Promise.all([scratchDirectory, legacyA, legacyB].map(directory => fs.mkdir(directory)));
  await fs.writeFile(path.join(legacyA, 'Probe.jsh'), 'A\n');
  await fs.writeFile(path.join(legacyB, 'Probe.jsh'), 'B\n');
  const first = await migrateLegacyScratchFiles({ legacyDirectory: legacyA, scratchDirectory });
  const second = await migrateLegacyScratchFiles({ legacyDirectory: legacyB, scratchDirectory });
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  assert.notEqual(first[0].destination, second[0].destination);
  assert.equal(await fs.readFile(first[0].destination, 'utf8'), 'A\n');
  assert.equal(await fs.readFile(second[0].destination, 'utf8'), 'B\n');
  assert.equal(await fs.readFile(path.join(legacyA, 'Probe.jsh'), 'utf8'), 'A\n');
  assert.equal(await fs.readFile(path.join(legacyB, 'Probe.jsh'), 'utf8'), 'B\n');
  await fs.writeFile(first[0].destination, 'Edited global copy\n');
  assert.deepEqual(await migrateLegacyScratchFiles({ legacyDirectory: legacyA, scratchDirectory }), []);
  assert.equal(await fs.readFile(first[0].destination, 'utf8'), 'Edited global copy\n');
  assert.equal((await fs.readdir(scratchDirectory)).length, 2);
});

test('opening a legacy scratch selects its migrated copy in the current workspace', async t => {
  const { globalRoot, workspaceA } = await fixture(t);
  const legacyDirectory = path.join(workspaceA, 'java-scratch');
  await fs.mkdir(legacyDirectory);
  await fs.writeFile(path.join(legacyDirectory, 'Old.jsh'), 'System.out.println(7);\n');
  const shown = [];
  const vscode = {
    EventEmitter,
    Uri: { file: uri },
    workspace: { isTrusted: true, textDocuments: [], getWorkspaceFolder: () => undefined,
      openTextDocument: async file => ({ uri: file }) },
    window: { activeTextEditor: undefined, createOutputChannel: () => ({ dispose() {} }),
      showTextDocument: async document => { shown.push(document.uri.fsPath); } },
    commands: { registerCommand: () => ({ dispose() {} }) }
  };
  const api = registerJavaUtilities({ globalStorageUri: uri(globalRoot), storageUri: uri(workspaceA) },
    vscode, { java: {} });
  try {
    const opened = await api.openScratch({ name: 'Old' });
    assert.match(path.basename(opened.uri.fsPath), /^Old-[a-f0-9]{12}\.jsh$/);
    assert.equal(await fs.readFile(opened.uri.fsPath, 'utf8'), 'System.out.println(7);\n');
    assert.deepEqual(shown, [opened.uri.fsPath]);
    assert.equal((await api.openScratch({ name: 'Old' })).uri.fsPath, opened.uri.fsPath);
  } finally { await api.dispose(); }
});

test('legacy migration defers open files and rejects unsafe source entries', async t => {
  const { globalRoot, workspaceA } = await fixture(t);
  const scratchDirectory = path.join(globalRoot, 'java-scratch');
  const legacyDirectory = path.join(workspaceA, 'java-scratch');
  await fs.mkdir(legacyDirectory);
  const open = path.join(legacyDirectory, 'Open.jsh');
  await fs.writeFile(open, 'unsaved editor may differ\n');
  await fs.writeFile(path.join(legacyDirectory, 'invalid name.jsh'), 'skip\n');
  await fs.mkdir(path.join(legacyDirectory, 'Directory.jsh'));
  try { await fs.symlink(open, path.join(legacyDirectory, 'Link.jsh'), 'file'); }
  catch (error) { if (error.code !== 'EPERM') throw error; }
  assert.deepEqual(await migrateLegacyScratchFiles({ legacyDirectory, scratchDirectory,
    isOpen: file => file === open }), []);
  assert.deepEqual(await fs.readdir(scratchDirectory), []);
  assert.equal((await migrateLegacyScratchFiles({ legacyDirectory, scratchDirectory })).length, 1);
  assert.match((await fs.readdir(scratchDirectory))[0], /^Open-[a-f0-9]{12}\.jsh$/);
});

test('simultaneous windows converge on one migrated global scratch', async t => {
  const { globalRoot, workspaceA } = await fixture(t);
  const scratchDirectory = path.join(globalRoot, 'java-scratch');
  const legacyDirectory = path.join(workspaceA, 'java-scratch');
  await fs.mkdir(legacyDirectory);
  await fs.writeFile(path.join(legacyDirectory, 'Race.jsh'), 'class Race {}\n');
  const results = await Promise.all(Array.from({ length: 5 }, () =>
    migrateLegacyScratchFiles({ legacyDirectory, scratchDirectory })));
  assert.equal(results.flat().length, 1);
  const files = await fs.readdir(scratchDirectory);
  assert.equal(files.length, 1);
  assert.match(files[0], /^Race-[a-f0-9]{12}\.jsh$/);
  assert.equal(await fs.readFile(path.join(legacyDirectory, 'Race.jsh'), 'utf8'), 'class Race {}\n');
});

test('a failed marker write leaves a reusable copy and can retry without duplicates', async t => {
  const { globalRoot, workspaceA } = await fixture(t);
  const scratchDirectory = path.join(globalRoot, 'java-scratch');
  const legacyDirectory = path.join(workspaceA, 'java-scratch');
  await fs.mkdir(legacyDirectory);
  await fs.writeFile(path.join(legacyDirectory, 'Crash.jsh'), 'class Crash {}\n');
  let checks = 0;
  await assert.rejects(migrateLegacyScratchFiles({ legacyDirectory, scratchDirectory,
    assertTrusted() { if (++checks === 3) throw Error('Workspace trust changed'); }
  }), /Workspace trust changed/);
  const pending = await fs.readdir(scratchDirectory);
  assert.equal(pending.length, 1);
  assert.equal(await fs.readFile(path.join(legacyDirectory, 'Crash.jsh'), 'utf8'), 'class Crash {}\n');
  const retried = await migrateLegacyScratchFiles({ legacyDirectory, scratchDirectory });
  assert.equal(retried.length, 1);
  assert.deepEqual(await fs.readdir(scratchDirectory), pending);
});

test('scratch paths keep run artifacts scoped while moving documents to global storage', async t => {
  const { globalRoot, workspaceA } = await fixture(t);
  assert.deepEqual(storagePaths({ globalStorageUri: uri(globalRoot), storageUri: uri(workspaceA) }), {
    scratchDirectory: path.join(globalRoot, 'java-scratch'),
    legacyDirectory: path.join(workspaceA, 'java-scratch'),
    runDirectory: path.join(workspaceA, 'java-scratch-runs')
  });
});
