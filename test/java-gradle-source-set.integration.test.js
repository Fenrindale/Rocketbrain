'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { collectProjects } = require('../src/java/workbench-model');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const configPath = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const gradleHome = process.env.ROCKETBRAIN_GRADLE_HOME;
const same = (left, right) => path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();

function assertGraph(snapshot, app, core) {
  const appModel = snapshot.projects.find(project => same(project.root, app));
  const coreModel = snapshot.projects.find(project => same(project.root, core));
  assert.equal(appModel?.tool, 'gradle');
  assert.equal(coreModel?.tool, 'gradle');
  for (const [project, sourceRoot] of [[appModel, app], [coreModel, core]]) {
    assert.ok(project.sourceRoots.some(item =>
      same(item.path, path.join(sourceRoot, 'src/main/java')) && item.scope === 'main'));
    assert.ok(project.sourceRoots.some(item =>
      same(item.path, path.join(sourceRoot, 'src/test/java')) && item.scope === 'test'));
  }
  assert.equal(appModel.compliance, '21');
  assert.equal(coreModel.compliance, '17');
  assert.ok(appModel.libraries.some(item => item.projectDependency?.id === coreModel.id),
    'The observed app classpath must include a bound core project output.');
  return { appModel, coreModel };
}

test('real Gradle/JDT reports main and test source sets, language levels and app to core navigation',
  { skip: !configPath || !gradleHome, timeout: 420000 }, async t => {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const javaHome = config.javaHome || config.settings?.['rocketbrain.java.javaHome'];
    const serverPath = config.serverPath || config.settings?.['rocketbrain.java.serverPath'];
    assert.ok(javaHome && serverPath);
    const parent = fs.realpathSync.native(os.tmpdir());
    const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(parent, 'rb-gradle-scopes-')));
    t.after(() => {
      const actual = fs.realpathSync.native(scratch);
      assert.equal(path.dirname(actual), parent);
      assert.match(path.basename(actual), /^rb-gradle-scopes-/);
      try { fs.rmSync(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); }
      catch (error) {
        if (error.code !== 'EPERM' && error.code !== 'EBUSY') throw error;
        console.log('Gradle left its bounded temporary model for later cleanup.');
      }
    });
    const root = path.join(scratch, 'project');
    const app = path.join(root, 'app');
    const core = path.join(root, 'core');
    const files = {
      appMain: path.join(app, 'src/main/java/fixture/app/App.java'),
      appTest: path.join(app, 'src/test/java/fixture/app/AppTest.java'),
      coreMain: path.join(core, 'src/main/java/fixture/core/Api.java'),
      coreTest: path.join(core, 'src/test/java/fixture/core/ApiTest.java')
    };
    for (const file of Object.values(files)) fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(path.join(root, 'settings.gradle'),
      "rootProject.name = 'scope-check'\ninclude ':app', ':core'\n");
    fs.writeFileSync(path.join(root, 'build.gradle'), "plugins { id 'base' }\n");
    fs.writeFileSync(path.join(app, 'build.gradle'),
      "plugins { id 'java' }\njava { sourceCompatibility = JavaVersion.VERSION_21 }\n" +
      "dependencies { implementation project(':core') }\n");
    fs.writeFileSync(path.join(core, 'build.gradle'),
      "plugins { id 'java' }\njava { sourceCompatibility = JavaVersion.VERSION_17 }\n");
    const appText = 'package fixture.app; import fixture.core.Api; ' +
      'public class App { public int value() { return Api.answer(); } }\n';
    fs.writeFileSync(files.appMain, appText);
    fs.writeFileSync(files.appTest, 'package fixture.app; public class AppTest { App app = new App(); }\n');
    fs.writeFileSync(files.coreMain,
      'package fixture.core; public class Api { public static int answer() { return 42; } }\n');
    fs.writeFileSync(files.coreTest,
      'package fixture.core; public class ApiTest { Api api = new Api(); }\n');

    const rootUri = pathToFileURL(root).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }], {
      gradleDistribution: 'local', gradleImportHome: gradleHome, gradleJavaHome: javaHome
    });
    settings.java.import.maven.enabled = false;
    settings.java.import.gradle.offline = { enabled: true };
    settings.java.autobuild.enabled = false;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath,
      storagePath: path.join(scratch, 'jdt') }));
    let stage = 'initialize';
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'scope-check' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings }
      }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(files.appMain).href, languageId: 'java', version: 1, text: appText
      } });
      const request = (command, args) => lsp.request('workspace/executeCommand',
        { command, arguments: args }, 30000);
      stage = 'project import';
      const snapshot = await until(async () => {
        const observed = await collectProjects({ request, folders: [rootUri] });
        return [app, core].every(member => observed.projects.some(project =>
          same(project.root, member) && project.tool === 'gradle')) ? observed : null;
      }, 180000);
      stage = 'source scopes, language levels and dependency edge';
      const { appModel, coreModel } = assertGraph(snapshot, app, core);
      stage = 'definition';
      const target = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(files.appMain).href },
          position: positionOf(appText, 'Api.answer()', 'Api.'.length + 2)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : []).find(item => {
          try { return same(fileURLToPath(item.targetUri || item.uri), files.coreMain); }
          catch { return false; }
        });
      }, 90000);
      assert.ok(target);
      stage = 'Gradle reload';
      await request('java.project.changeImportedProjects', [[], [rootUri], []]);
      await until(async () => {
        const refreshed = await collectProjects({ request, folders: [rootUri] });
        try { assertGraph(refreshed, app, core); return true; }
        catch { return false; }
      }, 90000);
      console.log(JSON.stringify({ importedGradleModules: 2, mainAndTestRoots: 4,
        levels: [appModel.compliance, coreModel.compliance],
        appToCoreProjectDependency: true, appToCoreDefinition: true, reloadPreservedModel: true }));
    } catch (error) {
      throw Error(`Gradle source-set contract stopped at ${stage}: ${error.message}`);
    } finally { await lsp.close(); }

    const reopened = new StdioLsp(resolveLaunch({ javaHome, serverPath,
      storagePath: path.join(scratch, 'jdt') }));
    try {
      await reopened.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'scope-check' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings }
      }, 90000);
      reopened.notify('initialized', {});
      await until(async () => {
        const snapshot = await collectProjects({ folders: [rootUri], request: (command, args) =>
          reopened.request('workspace/executeCommand', { command, arguments: args }, 30000) });
        try { assertGraph(snapshot, app, core); return true; }
        catch { return false; }
      }, 90000);
      console.log(JSON.stringify({ reopenedGradleModules: 2, restoredSourceScopes: 4,
        restoredLanguageLevels: ['21', '17'], restoredDependency: true }));
    } finally { await reopened.close(); }
  });
