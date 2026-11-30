'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { registerJavaInspections } = require('../src/java/inspections-vscode');

const javaHome = process.env.ROCKETBRAIN_INSPECTION_JAVA_HOME;
const springProject = process.env.ROCKETBRAIN_INSPECTION_SPRING_PROJECT;

function fixtureUri(file) {
  const url = pathToFileURL(file);
  return { scheme: 'file', fsPath: file, path: url.pathname, toString: () => url.href };
}

test('a named compiler inspection reports only the redundant cast in an unopened Spring project source',
  { skip: !(javaHome && springProject) && 'Use a local JDK and a compiled Spring test project.', timeout: 90000 }, async () => {
    const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-named-lint-'));
    const root = path.join(scratch, 'src', 'main', 'java', 'fixture', 'boot');
    await fs.mkdir(root, { recursive: true });
    const target = path.join(root, 'SpringCastFinding.java');
    const policy = path.join(root, 'RiskPolicy.java');
    await fs.copyFile(path.join(springProject, 'src', 'main', 'java', 'fixture', 'boot', 'RiskPolicy.java'), policy);
    const targetSource = [
      'package fixture.boot;',
      'import org.springframework.stereotype.Component;',
      '@Component class SpringCastFinding {',
      '    String result(RiskPolicy policy) { return (String) policy.category(200); }',
      '    java.util.List absentType;',
      '}'
    ].join('\n');
    await fs.writeFile(target, targetSource, { flag: 'wx' });
    const springPaths = (await fs.readFile(path.join(springProject, 'build', 'test-runtime-classpath.txt'), 'utf8')).trim()
      .split(path.delimiter).filter(file => /^spring-(?:context|core|beans)-\d[^\\/]*\.jar$/.test(path.basename(file)));
    assert.ok(springPaths.some(file => /^spring-context-/.test(path.basename(file))));
    const folder = { name: 'Spring component inspection fixture', uri: fixtureUri(scratch) };
    const disposable = () => ({ dispose() {} });
    const requests = [], published = new Map();
    const project = { uri: folder.uri.toString(), root: scratch, compliance: '25',
      sourceRoots: [{ path: path.join(scratch, 'src', 'main', 'java') }] };
    const model = { state: 'running', javaHome, runtimeIdentity: 'owned-project-jdk' };
    const java = {
      start: async () => ({ ...model }), getState: () => ({ ...model }), workbench: { getSnapshot: () => ({ projects: [project] }) },
      async requestWorkspaceCommand(name, arguments_) {
        requests.push([name, arguments_]);
        return { classpaths: springPaths, modulepaths: [] };
      }
    };
    let revealed;
    const vscode = {
      Uri: { parse: value => fixtureUri(fileURLToPath(value)) },
      RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } },
      DiagnosticSeverity: { Warning: 1 },
      Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
      Range: class { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } },
      commands: { registerCommand: disposable },
      window: { showTextDocument: async (document, options) => { revealed = { document, options }; } },
      languages: { createDiagnosticCollection: () => ({
        clear: () => published.clear(), get: uri => published.get(uri.toString()),
        set: entries => entries.forEach(([uri, items]) => published.set(uri.toString(), items)), dispose() {}
      }) },
      workspace: {
        isTrusted: true, workspaceFolders: [folder], textDocuments: [],
        getWorkspaceFolder: () => folder, getConfiguration: () => ({ get: (_key, otherwise) => otherwise }),
        findFiles: async () => [target, policy].map(fixtureUri),
        openTextDocument: async uri => ({ uri, getText: () => targetSource }),
        createFileSystemWatcher: () => ({ dispose() {}, onDidChange: disposable, onDidDelete: disposable }),
        registerTextDocumentContentProvider: disposable, onDidCloseTextDocument: disposable,
        onDidChangeTextDocument: disposable, onDidChangeWorkspaceFolders: disposable, onDidChangeConfiguration: disposable
      }
    };
    let service;
    try {
      service = registerJavaInspections({}, vscode, { java });
      const report = await service.scan({ ruleId: 'cast', folderUri: folder.uri });
      assert.equal(report.profile, 'Redundant cast');
      assert.equal(report.scannedFiles, 2);
      assert.deepEqual(report.skipped, []);
      assert.deepEqual(report.findings.map(item => [item.id, item.uri, item.range.start.line]),
        [['cast', fixtureUri(target).toString(), 3]]);
      assert.deepEqual(requests, [['java.project.getClasspaths', [project.uri, { scope: 'runtime' }]]]);
      assert.deepEqual(published.get(fixtureUri(target).toString()).map(item => item.code), ['cast']);
      await service.reveal(report, report.findings[0]);
      assert.equal(revealed.document.uri.fsPath, target);
      assert.match(targetSource.split('\n')[3].slice(revealed.options.selection.start.character, revealed.options.selection.end.character), /\(String\)/);
      assert.equal(vscode.workspace.textDocuments.length, 0);
      const raw = await service.scan({ ruleId: 'rawtypes', folderUri: folder.uri });
      assert.deepEqual(raw.findings.map(item => [item.id, item.range.start.line]), [['rawtypes', 4]]);
      assert.deepEqual(published.get(fixtureUri(target).toString()).map(item => item.code), ['cast', 'rawtypes']);
      model.runtimeIdentity = 'restarted-java-engine';
      await assert.rejects(service.reveal(report, report.findings[0]), /language engine changed/);
    } finally {
      await service?.dispose();
      const resolved = await fs.realpath(scratch);
      assert.equal(path.dirname(resolved), await fs.realpath(os.tmpdir()));
      assert.match(path.basename(resolved), /^rocketbrain-named-lint-[a-z0-9]+$/i);
      await fs.rm(resolved, { recursive: true, force: true });
    }
  });
