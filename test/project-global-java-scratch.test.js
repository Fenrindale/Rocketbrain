'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { ProjectTree } = require('../src/project-tree');
const { registerJavaUtilities } = require('../src/java/utilities-vscode');

const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });

class EventEmitter {
  handlers = new Set();
  event = callback => { this.handlers.add(callback); return { dispose: () => this.handlers.delete(callback) }; };
  fire() { for (const callback of this.handlers) callback(); }
  dispose() { this.handlers.clear(); }
}

function windowFor(workspaceRoot, globalRoot) {
  const vscode = {
    EventEmitter,
    TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    Uri: { file: uri, joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(workspaceRoot), name: 'Fixture' }],
      textDocuments: [], getWorkspaceFolder: () => undefined },
    window: { createOutputChannel: () => ({ dispose() {} }), showWarningMessage: async () => {} },
    commands: { registerCommand: () => ({ dispose() {} }) }
  };
  const java = registerJavaUtilities({ storageUri: uri(path.join(workspaceRoot, 'storage')),
    globalStorageUri: uri(globalRoot) }, vscode, { java: {} });
  const project = new ProjectTree(vscode);
  project.setSpecialFilesProvider({ onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: async parent => parent.kind === 'special' ? [
      { kind: 'scratches', id: 'scratches', label: 'Scratch Files' },
      { kind: 'consoles', id: 'consoles', label: 'Database Consoles' }
    ] : [] });
  project.setJavaScratchSource(java);
  return { java, project };
}

test('Project Scratch Files imports a legacy Java scratch and shows it in another project', async t => {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rb-project-global-scratch-'));
  t.after(async () => {
    const resolved = await fs.realpath(root);
    assert.equal(path.dirname(resolved), parent);
    assert.match(path.basename(resolved), /^rb-project-global-scratch-/);
    await fs.rm(resolved, { recursive: true, force: true });
  });
  const globalRoot = path.join(root, 'global');
  const firstRoot = path.join(root, 'first');
  const secondRoot = path.join(root, 'second');
  const legacy = path.join(firstRoot, 'storage', 'java-scratch', 'Probe.jsh');
  await fs.mkdir(path.dirname(legacy), { recursive: true });
  await fs.mkdir(secondRoot, { recursive: true });
  await fs.writeFile(legacy, 'System.out.println(42);\n');

  async function scratchRows(host) {
    const special = (await host.project.getChildren()).at(-1);
    const scratches = (await host.project.getChildren(special))[0];
    return host.project.getChildren(scratches);
  }
  const first = windowFor(firstRoot, globalRoot);
  let migrated;
  try {
    const [row] = await scratchRows(first);
    assert.ok(row, 'expanding Project must import and list the legacy scratch');
    migrated = row.resourceUri.fsPath;
    assert.equal(path.dirname(migrated), path.join(globalRoot, 'java-scratch'));
    assert.equal(await fs.readFile(migrated, 'utf8'), 'System.out.println(42);\n');
    assert.equal(await fs.readFile(legacy, 'utf8'), 'System.out.println(42);\n');
  } finally { first.project.dispose(); await first.java.dispose(); }

  const second = windowFor(secondRoot, globalRoot);
  try {
    assert.deepEqual((await scratchRows(second)).map(row => row.resourceUri.fsPath), [migrated]);
  } finally { second.project.dispose(); await second.java.dispose(); }
});
