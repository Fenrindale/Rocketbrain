'use strict';

// Run explicitly with ROCKETBRAIN_PRIVATE_JAVA_FIXTURE_POINTER. The pointer and
// copied source stay outside this repository; the test prints counts only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { discoverDesktopJdk, inspectDesktopRuntime } = require('../src/java/desktop-runtime');
const { resolveGradleImportJdk } = require('../src/java/gradle-runtime-compat');
const { reviewProjectSelection } = require('../src/java/project-import');
const { registerProjectImport } = require('../src/java/project-import-vscode');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { collectProjects } = require('../src/java/workbench-model');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const pointer = process.env.ROCKETBRAIN_PRIVATE_JAVA_FIXTURE_POINTER;

test('private large Gradle project is observed by an actual JDT server', {
  skip: !pointer,
  timeout: 900000
}, async () => {
  const source = fs.realpathSync(fs.readFileSync(pointer, 'utf8').trim());
  assert.ok(fs.statSync(source).isDirectory());
  const review = reviewProjectSelection(source);
  assert.ok(review.available.some(model => model.model === 'gradle'));

  const scratchParent = fs.realpathSync(os.tmpdir());
  const scratch = fs.mkdtempSync(path.join(scratchParent, 'rb-private-jdt-'));
  let server;
  try {
    const root = path.join(scratch, 'project');
    const excluded = new Set(['.git', '.gradle', 'build', 'target', 'out', 'bin', '.idea', '.settings']);
    fs.cpSync(source, root, { recursive: true, filter: item =>
      !excluded.has(path.basename(item)) && !fs.lstatSync(item).isSymbolicLink() });
    const engine = path.join(process.env.APPDATA || '', 'Rocketbrain', 'User', 'globalStorage',
      'rocketbrain-local.rocketbrain', 'java-engine');
    const jdk = discoverDesktopJdk(engine);
    const runtime = inspectDesktopRuntime({ get: () => '' }, engine, () => jdk);
    assert.ok(jdk && runtime.serverPath, 'Managed Java runtime is not configured.');
    const gradle = resolveGradleImportJdk({ workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }],
      engineJavaHome: jdk.path });
    assert.ok(!gradle.issue && gradle.javaHome, 'A Gradle-compatible JDK is not available.');
    const rootUri = pathToFileURL(root).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: jdk.path, default: true }],
      { gradleJavaHome: gradle.javaHome });
    const launch = resolveLaunch({ javaHome: jdk.path, serverPath: runtime.serverPath,
      storagePath: path.join(scratch, 'jdt') });
    server = new StdioLsp(launch);
    await server.request('initialize', {
      processId: process.pid, rootUri,
      workspaceFolders: [{ uri: rootUri, name: 'private-gradle-project' }],
      capabilities: { workspace: { workspaceFolders: true, configuration: true },
        textDocument: { definition: { linkSupport: true } } },
      initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings,
        extendedClientCapabilities: { progressReportProvider: true, classFileContentsSupport: true } }
    }, 90000);
    server.notify('initialized', {});
    server.notify('workspace/didChangeConfiguration', { settings });
    const request = (command, args) => server.request('workspace/executeCommand',
      { command, arguments: args }, 45000);
    const observed = await until(async () => {
      const snapshot = await collectProjects({ request, folders: [rootUri] });
      const projects = snapshot.projects.filter(project => project.tool === 'gradle' &&
        path.relative(root, project.root) && !path.relative(root, project.root).startsWith('..'));
      return projects.length > 0 && projects.some(project => project.sourceRoots.length > 0)
        ? { projects, snapshot } : false;
    }, 720000);
    const roots = observed.projects.reduce((count, project) => count + project.sourceRoots.length, 0);
    const importedReview = reviewProjectSelection(root);
    const reviewedGradle = importedReview.available.find(model => model.model === 'gradle');
    assert.ok(reviewedGradle?.moduleReview && !reviewedGradle.moduleReview.complete);
    const pending = new Map(), importOptions = [];
    const key = 'rocketbrain.java.pendingProjectImport.v1.' + createHash('sha256')
      .update(path.resolve(root).toLowerCase()).digest('hex');
    const importer = registerProjectImport({
      Uri: { file: fsPath => ({ fsPath }) }, workspace: { isTrusted: true },
      ProgressLocation: { Notification: 1 },
      window: { async showWarningMessage(title) {
        return title === 'Review Java project import' ? 'Continue' : undefined;
      }, async showInformationMessage() {},
      async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); } },
      commands: { registerCommand() { return { dispose() {} }; },
        async executeCommand(name) {
          if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
          if (name === 'rocketbrain.desktop.buildImportSettingsDialog') return undefined;
          throw Error('Unexpected headless import command');
        } }
    }, {
      java: { getState: () => ({ state: 'running', javaHome: jdk.path }) },
      workspaceRoots: () => [root], configuredJdks: () => [], autoResume: false,
      pendingState: { get: name => pending.get(name), async update(name, value) {
        if (value === undefined) pending.delete(name);
        else pending.set(name, value);
      } },
      async resyncProject(options) {
        importOptions.push(options);
        return { projects: observed.snapshot.projects.map(project => ({ ...project, sourceRoots: [] })) };
      },
      async refresh() { return observed.snapshot; }
    });
    let importStatus, continuedStatus;
    try {
      importStatus = await importer.importProject({ uri: { fsPath: root } }, undefined,
        { origin: 'clone', silentResult: true, reviewedModel: { reviewId: importedReview.reviewId,
          model: reviewedGradle.model, file: reviewedGradle.file, digest: reviewedGradle.digest } });
      assert.equal(importStatus.status, 'review-required');
      assert.equal(importStatus.reason, 'source-roots-unobserved');
      assert.ok(importStatus.expectedJavaRoots > 0);
      assert.equal(pending.get(key)?.origin, 'clone');
      assert.equal(importOptions.length, 1);
      assert.equal(importOptions[0].expectedModuleReviewFingerprint,
        reviewedGradle.moduleReview.fingerprint);
      continuedStatus = await importer.resumePendingImport({ manual: true });
      const observedMembers = reviewedGradle.moduleReview.members.filter(member =>
        observed.projects.some(project => project.root === member.root)).length;
      assert.equal(continuedStatus.status, observedMembers === reviewedGradle.moduleReview.members.length
        ? 'observed-after-timeout' : 'review-required');
      assert.equal(importOptions.length, 1, 'status observation must not replay Gradle configuration');
      if (continuedStatus.status === 'observed-after-timeout') {
        assert.equal(continuedStatus.completeness, 'partial');
        assert.ok(continuedStatus.sourceRoots > 0);
        assert.equal(pending.size, 0);
      } else assert.ok(pending.has(key));
    } finally { importer.dispose(); }
    const ready = await until(() => server.notifications.some(event =>
      event.method === 'language/status' && event.params?.type === 'ServiceReady'), 90000).catch(() => false);
    const marker = 'String.valueOf(';
    const methods = [];
    for (const sourceRoot of observed.projects.flatMap(project => project.sourceRoots)) {
      if (methods.length >= 12) break;
      if (sourceRoot.scope === 'main' && sourceRoot.path) {
        methods.push(...findMethodCalls(sourceRoot.path, marker, 12 - methods.length));
      }
    }
    assert.ok(methods.length, 'No imported main-source method call was available for navigation.');
    let definitions = 0, attempts = 0;
    for (const method of methods) {
      attempts++;
      const uri = pathToFileURL(method.file).href;
      server.notify('textDocument/didOpen', { textDocument: {
        uri, languageId: 'java', version: 1, text: method.text
      } });
      const position = positionOf(method.text, marker, 'String.val'.length);
      const definition = await server.request('textDocument/definition', {
        textDocument: { uri }, position
      }, 60000);
      const targets = Array.isArray(definition) ? definition : definition ? [definition] : [];
      definitions = targets.filter(target => target.uri || target.targetUri).length;
      server.notify('textDocument/didClose', { textDocument: { uri } });
      if (definitions) break;
    }
    assert.ok(definitions, `No Java method declaration resolved across ${methods.length} imported sources; serviceReady=${ready}.`);
    console.log(JSON.stringify({ model: 'gradle', observedProjects: observed.projects.length,
      observedSourceRoots: roots, fixtureJavaFiles: countJavaFiles(root), jdtMethodDefinitions: definitions,
      attemptedMethodSources: attempts, serviceReady: ready,
      importStatus: importStatus.status, continuationStatus: continuedStatus.status,
      importExpectedJavaRoots: importStatus.expectedJavaRoots }));
  } finally {
    await server?.close();
    const actual = fs.realpathSync(scratch);
    assert.equal(path.dirname(actual), scratchParent);
    assert.match(path.basename(actual), /^rb-private-jdt-/);
    fs.rmSync(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
});

function countJavaFiles(root) {
  let count = 0;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) count += countJavaFiles(file);
    else if (entry.isFile() && entry.name.endsWith('.java')) count += 1;
  }
  return count;
}

function findMethodCalls(root, marker, limit) {
  const found = [];
  if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) return found;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (found.length >= limit) break;
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) {
      found.push(...findMethodCalls(file, marker, limit - found.length));
    } else if (entry.isFile() && entry.name.endsWith('.java')) {
      const text = fs.readFileSync(file, 'utf8');
      const index = text.indexOf(marker);
      if (index < 0) continue;
      const line = text.slice(text.lastIndexOf('\n', index) + 1, index).trimStart();
      if (!line.startsWith('//') && !line.startsWith('*') && !line.startsWith('/*')) found.push({ file, text });
    }
  }
  return found;
}
