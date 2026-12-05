'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { reviewGradleSourceFallback, createGradleSourceShadow } =
  require('../src/java/gradle-source-fallback');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');
const { selectJavaCallCandidates } = require('./helpers/java-cross-root-candidates');

const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;

function sourceSnapshot(root) {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else files.push([path.relative(root, file).split(path.sep).join('/'),
        crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]);
    }
  };
  walk(root);
  return files.sort((a, b) => a[0].localeCompare(b[0]));
}

test('shadow-only JDT resolves an imported instance call across Gradle source roots',
  { skip: !configPath && 'Provide an owned JDK/JDT LS runtime config.', timeout: 180000 }, async t => {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const javaHome = config.javaHome || config['rocketbrain.java.javaHome'];
    const serverPath = config.serverPath || config['rocketbrain.java.serverPath'];
    assert.ok(javaHome && serverPath);
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-shadow-jdt-'));
    t.after(() => {
      assert.equal(path.dirname(fs.realpathSync.native(base)), fs.realpathSync.native(os.tmpdir()));
      assert.ok(path.basename(base).startsWith('rb-gradle-shadow-jdt-'));
      fs.rmSync(base, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    });
    const original = path.join(base, 'original');
    const app = path.join(original, 'app/src/main/java/fixture/app/App.java');
    const core = path.join(original, 'core/src/main/java/fixture/api/GreetingService.java');
    const custom = path.join(original, 'app/src/integrationTest/java/fixture/custom/CustomService.java');
    const fixtures = path.join(original, 'core/src/testFixtures/java/fixture/extra/FixtureService.java');
    const appText = 'package fixture.app; import fixture.api.GreetingService; ' +
      'import fixture.custom.CustomService; import fixture.extra.FixtureService; ' +
      'class App { GreetingService service = new GreetingService(); ' +
      'String value = service.message(); CustomService custom = new CustomService(); ' +
      'String customValue = custom.result(); FixtureService fixture = new FixtureService(); ' +
      'String fixtureValue = fixture.value(); }\n';
    const coreText = 'package fixture.api; public class GreetingService { ' +
      'public String message() { return "ready"; } }\n';
    const customText = 'package fixture.custom; public class CustomService { ' +
      'public String result() { return "custom"; } }\n';
    const fixtureText = 'package fixture.extra; public class FixtureService { ' +
      'public String value() { return "fixture"; } }\n';
    for (const file of [app, core, custom, fixtures]) fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(app, appText);
    fs.writeFileSync(core, coreText);
    fs.writeFileSync(custom, customText);
    fs.writeFileSync(fixtures, fixtureText);
    fs.writeFileSync(path.join(original, 'app/build.gradle'),
      'plugins { id "java" }\nsourceSets { integrationTest { java.srcDir("src/integrationTest/java") } }\n');
    fs.writeFileSync(path.join(original, 'core/build.gradle'),
      'plugins { id "java"; id "java-test-fixtures" }\n');
    fs.writeFileSync(path.join(original, 'build.gradle'), 'plugins { id "java" }\n');
    fs.writeFileSync(path.join(original, 'settings.gradle'), "include ':app', ':core'\n");
    const before = sourceSnapshot(original);
    const plan = reviewGradleSourceFallback(path.join(original, 'build.gradle'));
    assert.equal(plan.sourceRoots.length, 4);
    assert.equal(plan.customSourceCandidates, 2);
    const candidates = selectJavaCallCandidates(plan.sourceRoots);
    assert.ok(candidates.some(item => item.crossSourceRoot && item.caller.file === app &&
      item.target.file === core && item.method === 'message'),
    'The imported instance call should be selected across source roots.');
    const record = createGradleSourceShadow(plan, path.join(base, 'app-data'));
    const shadowUri = pathToFileURL(record.shadowRoot).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
    settings.java.import.gradle.enabled = false;
    settings.java.import.maven.enabled = false;
    settings.java.autobuild.enabled = false;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath,
      storagePath: path.join(base, 'jdt') }));
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri: shadowUri,
        workspaceFolders: [{ uri: shadowUri, name: 'Java source index' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [shadowUri], settings } }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(app).href, languageId: 'java', version: 1, text: appText
      } });
      await until(async () => {
        const all = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        return all?.some(uri => path.resolve(fileURLToPath(uri)) === path.resolve(record.projectRoot));
      }, 120000);
      const observed = await until(async () => {
        const value = await lsp.request('workspace/executeCommand', {
          command: 'java.project.getSettings', arguments: [pathToFileURL(record.projectRoot).href,
            ['org.eclipse.jdt.ls.core.sourcePaths']]
        }, 30000);
        return value?.['org.eclipse.jdt.ls.core.sourcePaths']?.length >= plan.sourceRoots.length
          ? value : null;
      }, 60000);
      assert.equal(observed['org.eclipse.jdt.ls.core.sourcePaths'].length, 4);
      for (const [call, offset, target] of [
        ['service.message()', 'service.'.length + 2, core],
        ['custom.result()', 'custom.'.length + 2, custom],
        ['fixture.value()', 'fixture.'.length + 2, fixtures]
      ]) {
        const definition = await until(async () => {
          const locations = await lsp.request('textDocument/definition', {
            textDocument: { uri: pathToFileURL(app).href },
            position: positionOf(appText, call, offset)
          }, 30000);
          return (Array.isArray(locations) ? locations : locations ? [locations] : [])
            .find(item => path.resolve(fileURLToPath(item.targetUri || item.uri)) === path.resolve(target));
        }, 60000);
        assert.ok(definition, `JDT should resolve ${call} into its physical source root.`);
      }
      assert.deepEqual(sourceSnapshot(original), before,
        'Shadow-only JDT may not create .project, .settings, .gradle or change source files in the original tree.');
      console.log(JSON.stringify({ reviewedSourceRoots: plan.sourceRoots.length,
        jdtSourceRoots: observed['org.eclipse.jdt.ls.core.sourcePaths'].length,
        importedInstanceCandidate: true, crossRootDefinitionResolved: true,
        customSourceDefinitionsResolved: 2,
        originalTreeUnchanged: true }));
    } finally { await lsp.close(); }
  });
