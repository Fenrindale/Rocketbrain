'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { reviewProjectSelection } = require('../src/java/project-import');
const { registerProjectImport } = require('../src/java/project-import-vscode');
const { collectProjects } = require('../src/java/workbench-model');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const configFile = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const gradleHome = process.env.ROCKETBRAIN_GRADLE_HOME;

test('installed JDT observes source roots and module review for copied Spring Maven and Gradle projects', {
  skip: !configFile || !gradleHome,
  timeout: 540000
}, async () => {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const javaHome = config.javaHome || config.settings?.['rocketbrain.java.javaHome'];
  const serverPath = config.serverPath || config.settings?.['rocketbrain.java.serverPath'];
  const scratchParent = fs.realpathSync(os.tmpdir());
  const scratch = fs.mkdtempSync(path.join(scratchParent, 'rb-import-spring-'));
  try {
    const cases = [
      { model: 'maven', fixture: path.join(__dirname, 'fixtures/java/quarkus-native-linux/spring'),
        source: 'src/main/java/fixture/springjdbc/SpringComparison.java' },
      { model: 'gradle', fixture: path.join(__dirname, 'fixtures/spring-configuration-app'),
        source: 'src/main/java/fixture/configuration/ConfigurationFixtureApplication.java' }
    ];
    for (const item of cases) {
      const root = path.join(scratch, item.model);
      fs.cpSync(item.fixture, root, { recursive: true, filter: file =>
        !['.gradle', 'build', 'target', '.project', '.classpath', '.settings'].includes(path.basename(file)) });
      const review = reviewProjectSelection(root);
      assert.equal(review.available.length, 1);
      assert.equal(review.available[0].model, item.model);
      assert.ok(review.sourceRoots.some(source => source.relative === 'src/main/java'));

      const rootUri = pathToFileURL(root).href;
      const file = path.join(root, ...item.source.split('/'));
      const fileUri = pathToFileURL(file).href;
      const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }],
        item.model === 'gradle' ? { gradleHome, gradleJavaHome: javaHome } : {});
      if (item.model === 'gradle') {
        settings.java.import.gradle.wrapper.enabled = false;
        settings.java.import.gradle.offline = { enabled: true };
      }
      const launch = resolveLaunch({ javaHome, serverPath, storagePath: path.join(scratch, 'jdt-' + item.model) });
      if (item.model === 'gradle') {
        launch.options.env.GRADLE_USER_HOME = process.env.ROCKETBRAIN_GRADLE_USER_HOME ||
          path.join(scratch, 'gradle-user-home');
      }
      const lsp = new StdioLsp(launch);
      try {
        await lsp.request('initialize', {
          processId: process.pid, rootUri,
          workspaceFolders: [{ uri: rootUri, name: 'spring-' + item.model }],
          capabilities: { workspace: { workspaceFolders: true, configuration: true } },
          initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings,
            extendedClientCapabilities: { progressReportProvider: true } }
        }, 90000);
        lsp.notify('initialized', {});
        const source = fs.readFileSync(file, 'utf8');
        lsp.notify('textDocument/didOpen', { textDocument: {
          uri: fileUri, languageId: 'java', version: 1, text: source
        } });
        const request = (command, args) => lsp.request('workspace/executeCommand',
          { command, arguments: args }, 30000);
        const snapshot = await until(async () => {
          const observed = await collectProjects({ request, folders: [rootUri] });
          const project = observed.projects.find(project =>
            path.normalize(project.root).toLowerCase() === path.normalize(root).toLowerCase() &&
            project.sourceRoots.some(sourceRoot =>
              path.normalize(sourceRoot.path).toLowerCase() ===
                path.normalize(path.join(root, 'src/main/java')).toLowerCase()));
          return project ? observed : false;
        }, 180000);
        const project = snapshot.projects.find(project =>
          path.normalize(project.root).toLowerCase() === path.normalize(root).toLowerCase());
        assert.equal(project.tool, item.model);
        assert.ok(project.sourceRoots.some(sourceRoot => sourceRoot.scope === 'main'));

        const messages = [], quickPicks = [];
        let latestSnapshot = snapshot;
        const vscode = {
          Uri: { file: file => ({ fsPath: file, scheme: 'file' }) },
          ProgressLocation: { Notification: 15 },
          workspace: { isTrusted: true },
          commands: { registerCommand() { return { dispose() {} }; } },
          window: {
            async showQuickPick(rows, options) { quickPicks.push({ rows, options }); return rows[0]; },
            async showInformationMessage(message) { messages.push(message); },
            async showWarningMessage(message, _options, ...actions) {
              messages.push(message);
              return actions.includes('Continue') ? 'Continue' : undefined;
            },
            async showErrorMessage(message) { messages.push(message); },
            async withProgress(_options, operation) {
              return operation({}, { isCancellationRequested: false });
            }
          }
        };
        const controller = registerProjectImport(vscode, {
          java: { getState: () => ({ state: 'running', javaHome }) },
          workspaceRoots: () => [root],
          resyncProject: async options => {
            assert.equal(options.projectUri, rootUri);
            assert.equal(options.expectedModel, item.model);
            assert.equal(options.configurationFile, review.available[0].path);
            assert.equal(options.expectedDescriptorDigest, review.available[0].digest);
            await request('java.project.changeImportedProjects', [[], [rootUri], []]);
            latestSnapshot = await collectProjects({ request, folders: [rootUri] });
            return latestSnapshot;
          },
          chooseProject: async () => project,
          getSnapshot: () => latestSnapshot,
          refresh: async () => latestSnapshot,
          configuredJdks: () => [],
          output: { appendLine() {} }
        });
        try {
          const imported = await controller.importProject({ uri: root });
          assert.equal(imported.status, 'imported');
          assert.equal(imported.tool, item.model);
          assert.ok(imported.sourceRoots.some(sourceRoot =>
            path.normalize(sourceRoot.path).toLowerCase() ===
              path.normalize(path.join(root, 'src/main/java')).toLowerCase()));
          const roots = await controller.reviewSourceRoots({ projectUri: project.uri });
          assert.equal(roots.status, 'reviewed');
          assert.ok(quickPicks[0].rows.some(row => row.detail &&
            path.normalize(row.detail).toLowerCase() ===
              path.normalize(path.join(root, 'src/main/java')).toLowerCase()));
          const modules = await controller.reviewProjectModules({ projectUri: project.uri });
          assert.equal(modules.status, 'reviewed');
          assert.equal(modules.observed.length, 1);
          assert.equal(modules.observed[0].tool, item.model);
          assert.ok(modules.observed[0].sourceRoots >= 1);
          console.log(JSON.stringify({ model: item.model, observed: modules.observed,
            sourceRoots: project.sourceRoots.map(sourceRoot => ({ name: sourceRoot.name,
              scope: sourceRoot.scope, generated: sourceRoot.generated || false })),
            natures: project.natures }));
        } finally {
          controller.dispose();
        }
      } finally {
        await lsp.close();
      }
    }
  } finally {
    const actual = fs.realpathSync(scratch);
    assert.equal(path.dirname(actual), scratchParent);
    assert.match(path.basename(actual), /^rb-import-spring-/);
    fs.rmSync(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
});
