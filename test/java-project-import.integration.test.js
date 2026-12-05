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
const { registerJavaWorkbench } = require('../src/java/workbench');
const { collectProjects } = require('../src/java/workbench-model');
const { StdioLsp, until } = require('./helpers/stdio-lsp');
const { fixture: workbenchFixture, fakeVscode } = require('./java-workbench-fixture');

const configFile = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const gradleHome = process.env.ROCKETBRAIN_GRADLE_HOME;

async function confirmProductResync(t, { root, rootUri, javaHome, model, sourceRoot, request }) {
  const fixture = workbenchFixture(t);
  const host = fakeVscode(fixture);
  host.vscode.workspace.workspaceFolders = [{
    uri: { scheme: 'file', fsPath: root, toString: () => rootUri }, name: 'external-model-fixture'
  }];
  host.java.getState = () => ({ state: 'running', javaHome });
  host.java.requestWorkspaceCommand = async (name, args) => {
    try { return await request(name, args); }
    catch (error) {
      let response;
      try { response = JSON.parse(error.message); } catch { /* non-LSP error */ }
      if (response) throw Object.assign(Error(response.message), { code: response.code });
      throw error;
    }
  };
  const workbench = registerJavaWorkbench(host.context, host.vscode, host.java, host.output,
    { runner: host.runner });
  try {
    const reviewed = reviewProjectSelection(root);
    const selected = reviewed.available.find(candidate => candidate.model === model);
    assert.ok(selected);
    const synced = await workbench.resyncProject({ projectUri: rootUri,
      configurationFile: selected.path, expectedDescriptorDigest: selected.digest,
      expectedFingerprint: reviewed.fingerprint,
      ...(selected.moduleGraph && { expectedModuleFingerprint: selected.moduleGraph.fingerprint }),
      expectedModel: model, allowProjectExecution: true });
    const confirmed = synced.projects.find(item => path.resolve(item.root) === path.resolve(root));
    assert.equal(confirmed?.tool, model);
    assert.ok(confirmed.sourceRoots.some(item => path.resolve(item.path) === path.resolve(sourceRoot)));
  } finally { await workbench.dispose(); }
}

test('installed JDT observes source roots and module review for copied Spring Maven and Gradle projects', {
  skip: !configFile || !gradleHome,
  timeout: 540000
}, async t => {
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

        const messages = [], quickPicks = [], modelChoices = [];
        let latestSnapshot = snapshot;
        const vscode = {
          Uri: { file: file => ({ fsPath: file, scheme: 'file' }) },
          ProgressLocation: { Notification: 15 },
          workspace: { isTrusted: true },
          commands: {
            registerCommand() { return { dispose() {} }; },
            async executeCommand(command, options) {
              if (command !== 'rocketbrain.desktop.existingSourcesChoiceDialog') return undefined;
              modelChoices.push(options);
              return { branch: 'external', file: review.available[0].file, model: item.model };
            }
          },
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
          const imported = await controller.projectFromExistingSources({ uri: root });
          assert.equal(imported.status, 'imported');
          assert.equal(imported.branch, 'external');
          assert.equal(imported.model, item.model);
          assert.equal(imported.tool, item.model);
          assert.equal(modelChoices.length, 1);
          assert.ok(modelChoices[0].models.some(candidate => candidate.model === item.model));
          assert.ok(imported.sourceRoots.some(sourceRoot =>
            path.normalize(sourceRoot.path).toLowerCase() ===
              path.normalize(path.join(root, 'src/main/java')).toLowerCase()));
          const roots = await controller.reviewSourceRoots({ projectUri: project.uri });
          assert.equal(roots.status, 'reviewed');
          assert.ok(quickPicks.some(pick => pick.rows.some(row => row.detail &&
            path.normalize(row.detail).toLowerCase() ===
              path.normalize(path.join(root, 'src/main/java')).toLowerCase())));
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
        await confirmProductResync(t, { root, rootUri, javaHome, model: item.model,
          sourceRoot: path.join(root, 'src/main/java'), request });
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

test('installed JDT observes a copied Spring Maven reactor as separate imported components', {
  skip: !configFile,
  timeout: 540000
}, async () => {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const javaHome = config.javaHome || config.settings?.['rocketbrain.java.javaHome'];
  const serverPath = config.serverPath || config.settings?.['rocketbrain.java.serverPath'];
  const scratchParent = fs.realpathSync(os.tmpdir());
  const scratch = fs.mkdtempSync(path.join(scratchParent, 'rb-import-reactor-'));
  try {
    const root = path.join(scratch, 'spring-maven-reactor');
    fs.cpSync(path.join(__dirname, 'fixtures/refactoring-v24-maven'), root, { recursive: true,
      filter: file => !['target', '.project', '.classpath', '.settings'].includes(path.basename(file)) });
    const review = reviewProjectSelection(root);
    const members = review.available[0].moduleGraph?.members;
    assert.equal(review.available[0].model, 'maven');
    assert.equal(members?.length, 3);
    const rootUri = pathToFileURL(root).href;
    const file = path.join(root, 'rb24-app/src/main/java/fixture/mavenv24/MavenContractApplication.java');
    const launch = resolveLaunch({ javaHome, serverPath, storagePath: path.join(scratch, 'jdt') });
    const lsp = new StdioLsp(launch);
    try {
      await lsp.request('initialize', {
        processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'spring-maven-reactor' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true } },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri],
          settings: serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]),
          extendedClientCapabilities: { progressReportProvider: true } }
      }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(file).href, languageId: 'java', version: 1,
        text: fs.readFileSync(file, 'utf8')
      } });
      const request = (command, args) => lsp.request('workspace/executeCommand',
        { command, arguments: args }, 30000);
      const snapshot = await until(async () => {
        const observed = await collectProjects({ request, folders: [rootUri] });
        return members.every(member => observed.projects.some(project =>
          path.normalize(project.root).toLowerCase() === path.normalize(member).toLowerCase() &&
          project.tool === 'maven')) ? observed : false;
      }, 240000);
      const components = snapshot.projects.filter(project => members.some(member =>
        path.normalize(project.root).toLowerCase() === path.normalize(member).toLowerCase()));
      assert.equal(components.length, 3);
      assert.ok(components.some(project => project.sourceRoots.some(source =>
        source.scope === 'main')));
      console.log(JSON.stringify({ model: 'maven-reactor', components: components.map(project => ({
        root: path.relative(root, project.root), sourceRoots: project.sourceRoots.length
      })) }));
    } finally {
      await lsp.close();
    }
  } finally {
    const actual = fs.realpathSync(scratch);
    assert.equal(path.dirname(actual), scratchParent);
    assert.match(path.basename(actual), /^rb-import-reactor-/);
    fs.rmSync(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
});

test('installed JDT observes static Gradle modules with a copied Spring application', {
  skip: !configFile || !gradleHome,
  timeout: 540000
}, async () => {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const javaHome = config.javaHome || config.settings?.['rocketbrain.java.javaHome'];
  const serverPath = config.serverPath || config.settings?.['rocketbrain.java.serverPath'];
  const scratchParent = fs.realpathSync(os.tmpdir());
  const scratch = fs.mkdtempSync(path.join(scratchParent, 'rb-import-gradle-multi-'));
  try {
    const root = path.join(scratch, 'spring-gradle-reactor');
    const app = path.join(root, 'app'), core = path.join(root, 'core');
    fs.mkdirSync(root);
    fs.cpSync(path.join(__dirname, 'fixtures/spring-configuration-app'), app, { recursive: true,
      filter: file => !['.gradle', 'build', 'settings.gradle'].includes(path.basename(file)) });
    fs.mkdirSync(path.join(core, 'src/main/java/fixture/core'), { recursive: true });
    fs.writeFileSync(path.join(root, 'build.gradle'), 'allprojects { repositories { mavenCentral() } }\n');
    fs.writeFileSync(path.join(root, 'settings.gradle'),
      'rootProject.name = "spring-gradle-reactor"\ninclude(":app", ":core")\n');
    fs.writeFileSync(path.join(core, 'build.gradle'), "plugins { id 'java' }\n");
    fs.writeFileSync(path.join(core, 'src/main/java/fixture/core/CoreMarker.java'),
      'package fixture.core; public class CoreMarker {}\n');
    const review = reviewProjectSelection(root);
    assert.deepEqual(review.available[0].moduleGraph?.members, [app, core]);
    const rootUri = pathToFileURL(root).href;
    const file = path.join(app, 'src/main/java/fixture/configuration/ConfigurationFixtureApplication.java');
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }],
      { gradleHome, gradleJavaHome: javaHome });
    settings.java.import.gradle.wrapper.enabled = false;
    settings.java.import.gradle.offline = { enabled: true };
    const launch = resolveLaunch({ javaHome, serverPath, storagePath: path.join(scratch, 'jdt') });
    launch.options.env.GRADLE_USER_HOME = process.env.ROCKETBRAIN_GRADLE_USER_HOME ||
      path.join(scratch, 'gradle-user-home');
    const lsp = new StdioLsp(launch);
    try {
      await lsp.request('initialize', {
        processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'spring-gradle-reactor' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true } },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings,
          extendedClientCapabilities: { progressReportProvider: true } }
      }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(file).href, languageId: 'java', version: 1,
        text: fs.readFileSync(file, 'utf8')
      } });
      const request = (command, args) => lsp.request('workspace/executeCommand',
        { command, arguments: args }, 30000);
      const snapshot = await until(async () => {
        const observed = await collectProjects({ request, folders: [rootUri] });
        return [app, core].every(member => observed.projects.some(project =>
          path.normalize(project.root).toLowerCase() === path.normalize(member).toLowerCase() &&
          project.tool === 'gradle')) ? observed : false;
      }, 240000);
      const components = snapshot.projects.filter(project => [app, core].some(member =>
        path.normalize(project.root).toLowerCase() === path.normalize(member).toLowerCase()));
      assert.equal(components.length, 2);
      assert.ok(components.every(project => project.sourceRoots.some(source => source.scope === 'main')));
      console.log(JSON.stringify({ model: 'gradle-reactor', components: components.map(project => ({
        root: path.relative(root, project.root), sourceRoots: project.sourceRoots.length
      })) }));
    } finally {
      await lsp.close();
    }
  } finally {
    const actual = fs.realpathSync(scratch);
    assert.equal(path.dirname(actual), scratchParent);
    assert.match(path.basename(actual), /^rb-import-gradle-multi-/);
    fs.rmSync(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
});

test('installed JDT observes an Eclipse source project selected from Project from Existing Sources', {
  skip: !configFile,
  timeout: 240000
}, async t => {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const javaHome = config.javaHome || config.settings?.['rocketbrain.java.javaHome'];
  const serverPath = config.serverPath || config.settings?.['rocketbrain.java.serverPath'];
  const scratchParent = fs.realpathSync(os.tmpdir());
  const scratch = fs.mkdtempSync(path.join(scratchParent, 'rb-import-eclipse-'));
  t.after(() => {
    const actual = fs.realpathSync(scratch);
    assert.equal(path.dirname(actual), scratchParent);
    assert.match(path.basename(actual), /^rb-import-eclipse-/);
    fs.rmSync(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  });
  const root = path.join(scratch, 'eclipse-project');
  const sourceRoot = path.join(root, 'src/main/java');
  const testRoot = path.join(root, 'qa');
  const source = path.join(sourceRoot, 'fixture/eclipse/Example.java');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.mkdirSync(testRoot);
  fs.writeFileSync(path.join(root, '.project'), `<?xml version="1.0" encoding="UTF-8"?>
<projectDescription><name>eclipse-external-fixture</name><comment></comment><projects></projects>
<buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>
<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>`);
  fs.writeFileSync(path.join(root, '.classpath'), `<?xml version="1.0" encoding="UTF-8"?>
<classpath><classpathentry kind="src" path="src/main/java"/>
<classpathentry kind="src" path="qa"><attributes><attribute name="test" value="true"/></attributes></classpathentry>
<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>
<classpathentry kind="output" path="bin"/></classpath>`);
  fs.writeFileSync(source, 'package fixture.eclipse; public class Example { int value() { return 42; } }\n');
  const review = reviewProjectSelection(root);
  assert.deepEqual(review.available.map(candidate => candidate.model), ['eclipse']);
  const rootUri = pathToFileURL(root).href;
  const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath,
    storagePath: path.join(scratch, 'jdt') }));
  try {
    await lsp.request('initialize', {
      processId: process.pid, rootUri,
      workspaceFolders: [{ uri: rootUri, name: 'eclipse-external-fixture' }],
      capabilities: { workspace: { workspaceFolders: true, configuration: true } },
      initializationOptions: { bundles: [], workspaceFolders: [rootUri],
        settings: serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]) }
    }, 90000);
    lsp.notify('initialized', {});
    lsp.notify('textDocument/didOpen', { textDocument: {
      uri: pathToFileURL(source).href, languageId: 'java', version: 1,
      text: fs.readFileSync(source, 'utf8')
    } });
    const request = (command, args) => lsp.request('workspace/executeCommand',
      { command, arguments: args }, 30000);
    const snapshot = await until(async () => {
      const observed = await collectProjects({ request, folders: [rootUri] });
      return observed.projects.find(project => path.resolve(project.root) === path.resolve(root) &&
        project.natures.includes('org.eclipse.jdt.core.javanature') &&
        project.sourceRoots.some(item => path.resolve(item.path) === path.resolve(sourceRoot)) &&
        project.sourceRoots.some(item => path.resolve(item.path) === path.resolve(testRoot)))
        ? observed : false;
    }, 150000);
    const project = snapshot.projects.find(item => path.resolve(item.root) === path.resolve(root));
    assert.ok(project);
    assert.ok(!project.natures.includes('org.eclipse.m2e.core.maven2Nature'));
    assert.ok(!project.natures.includes('org.eclipse.buildship.core.gradleprojectnature'));
    assert.equal(project.sourceRoots.find(item => path.resolve(item.path) === path.resolve(testRoot))?.scope,
      'test');
    const selections = [];
    const vscode = {
      Uri: { file: file => ({ fsPath: file, scheme: 'file' }) },
      ProgressLocation: { Notification: 15 },
      workspace: { isTrusted: true },
      commands: {
        registerCommand() { return { dispose() {} }; },
        async executeCommand(command, options) {
          if (command !== 'rocketbrain.desktop.existingSourcesChoiceDialog') return undefined;
          selections.push(options);
          return { branch: 'external', file: '.project', model: 'eclipse' };
        }
      },
      window: {
        async showWarningMessage(_message, _options, ...actions) {
          return actions.includes('Continue') ? 'Continue' : undefined;
        },
        async showInformationMessage() {},
        async showErrorMessage(message) { throw Error(message); },
        async withProgress(_options, operation) {
          return operation({}, { isCancellationRequested: false });
        }
      }
    };
    const controller = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'running', javaHome }) },
      workspaceRoots: () => [root],
      resyncProject: async options => {
        assert.equal(options.expectedModel, 'eclipse');
        assert.equal(options.configurationFile, path.join(root, '.project'));
        assert.equal(options.expectedDescriptorDigest,
          reviewProjectSelection(root).available.find(candidate => candidate.model === 'eclipse').digest);
        await request('java.project.changeImportedProjects', [[], [rootUri], []]);
        return collectProjects({ request, folders: [rootUri] });
      },
      configuredJdks: () => [], output: { appendLine() {} }
    });
    try {
      const result = await controller.projectFromExistingSources({ uri: root });
      assert.equal(result.status, 'imported');
      assert.equal(result.branch, 'external');
      assert.equal(result.model, 'eclipse');
      assert.equal(result.tool, 'eclipse');
      assert.equal(selections.length, 1);
      assert.deepEqual(selections[0].models.map(candidate => candidate.model), ['eclipse']);
      assert.ok(result.sourceRoots.some(item => path.resolve(item.path) === path.resolve(sourceRoot)));
    } finally { controller.dispose(); }

    await confirmProductResync(t, { root, rootUri, javaHome, model: 'eclipse', sourceRoot, request });
  } finally { await lsp.close(); }
});
