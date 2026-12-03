'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { reviewProjectSelection, reviewExistingSourcesConfiguration } = require('../src/java/project-import');
const { prepareExistingSourcesProject, createExistingSourcesProject } = require('../src/java/existing-sources-create');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;

test('JDT LS imports a created Java source project and reports its source root and local JAR',
  { skip: !configPath && 'Provide an owned JDK/JDT LS runtime config.', timeout: 210000 }, async t => {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const javaHome = config.javaHome || config['rocketbrain.java.javaHome'];
    const serverPath = config.serverPath || config['rocketbrain.java.serverPath'];
    assert.ok(javaHome && serverPath);
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-existing-jdt-'));
    t.after(() => {
      assert.ok(path.relative(os.tmpdir(), base).startsWith('rocketbrain-existing-jdt-'));
      fs.rmSync(base, { recursive: true, force: true });
    });
    const root = path.join(base, 'project');
    const source = path.join(root, 'src/main/java/Example.java');
    const librarySource = path.join(base, 'library-src/helper/Library.java');
    const libraryClasses = path.join(base, 'library-classes');
    const jar = path.join(root, 'lib/api.jar');
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.mkdirSync(path.dirname(librarySource), { recursive: true });
    fs.mkdirSync(path.dirname(jar), { recursive: true });
    fs.writeFileSync(source, 'class Example { int value = helper.Library.answer(); }\n');
    fs.writeFileSync(librarySource,
      'package helper; public class Library { public static int answer() { return 42; } }\n');
    fs.mkdirSync(libraryClasses);
    const executable = process.platform === 'win32' ? '.exe' : '';
    for (const [command, args] of [
      ['javac', ['-d', libraryClasses, librarySource]],
      ['jar', ['cf', jar, '-C', libraryClasses, '.']]
    ]) {
      const result = spawnSync(path.join(javaHome, 'bin', command + executable), args,
        { windowsHide: true, encoding: 'utf8', timeout: 30000 });
      assert.equal(result.status, 0, `${command}: ${result.stderr}`);
    }
    const review = reviewProjectSelection(root);
    const configuration = reviewExistingSourcesConfiguration(review, { name: 'ExampleProject',
      location: root, format: 'directory', sourceRoots: ['src/main/java'] });
    const sdk = { name: 'JavaSE-25', path: javaHome };
    const choices = { moduleName: 'ExampleModule', libraries: ['lib/api.jar'], sdk, frameworks: [] };
    const plan = await prepareExistingSourcesProject(review, configuration, choices);
    const created = await createExistingSourcesProject(review, configuration, choices, plan.reviewId);
    assert.equal(created.status, 'created');
    const rootUri = pathToFileURL(root).href;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: path.join(base, 'jdt') }));
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'ExampleProject' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri],
          settings: serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]) } }, 90000);
      lsp.notify('initialized', {});
      await until(async () => {
        const all = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        return all?.some(uri => path.resolve(fileURLToPath(uri)) === path.resolve(root));
      }, 120000);
      const settings = await until(async () => {
        const value = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getSettings', arguments: [rootUri,
            ['org.eclipse.jdt.ls.core.sourcePaths', 'org.eclipse.jdt.ls.core.natureIds']] }, 30000);
        return value?.['org.eclipse.jdt.ls.core.sourcePaths']?.length ? value : null;
      }, 60000);
      assert.ok(settings['org.eclipse.jdt.ls.core.sourcePaths'].some(item =>
        path.resolve(item) === path.resolve(path.dirname(source))));
      assert.ok(settings['org.eclipse.jdt.ls.core.natureIds'].includes('org.eclipse.jdt.core.javanature'));
      const classpaths = await lsp.request('workspace/executeCommand',
        { command: 'java.project.getClasspaths', arguments: [rootUri, { scope: 'runtime' }] }, 30000);
      assert.ok(classpaths.classpaths.some(item => path.resolve(item) === path.resolve(jar)));
    } finally { await lsp.close(); }
  });

test('JDT LS resolves a method definition across explicitly linked existing-source modules',
  { skip: !configPath && !(process.env.RB_EXISTING_SOURCES_JAVA_HOME &&
    process.env.RB_EXISTING_SOURCES_JDT_SERVER) &&
    'Provide an owned JDK/JDT LS runtime config.', timeout: 210000 }, async t => {
    const config = configPath ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
    const javaHome = process.env.RB_EXISTING_SOURCES_JAVA_HOME ||
      config.javaHome || config['rocketbrain.java.javaHome'];
    const serverPath = process.env.RB_EXISTING_SOURCES_JDT_SERVER ||
      config.serverPath || config['rocketbrain.java.serverPath'];
    assert.ok(javaHome && serverPath);
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-existing-multi-jdt-'));
    t.after(() => {
      const parent = fs.realpathSync.native(os.tmpdir());
      assert.equal(path.dirname(fs.realpathSync.native(base)), parent);
      assert.ok(path.basename(base).startsWith('rocketbrain-existing-multi-jdt-'));
      fs.rmSync(base, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    });
    const root = path.join(base, 'project');
    const apiFile = path.join(root, 'api', 'src/main/java/example/api/Api.java');
    const workerFile = path.join(root, 'worker', 'src/main/java/example/worker/Worker.java');
    const apiText = 'package example.api; public class Api { public static int answer() { return 42; } }\n';
    const workerText = 'package example.worker; public class Worker { int value = example.api.Api.answer(); }\n';
    fs.mkdirSync(path.dirname(apiFile), { recursive: true });
    fs.mkdirSync(path.dirname(workerFile), { recursive: true });
    fs.writeFileSync(apiFile, apiText);
    fs.writeFileSync(workerFile, workerText);
    const empty = path.join(base, 'empty-library'), jar = path.join(root, 'lib/shared.jar');
    fs.mkdirSync(empty); fs.mkdirSync(path.dirname(jar));
    const packed = spawnSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar'),
      ['cf', jar, '-C', empty, '.'], { windowsHide: true, encoding: 'utf8', timeout: 30000 });
    assert.equal(packed.status, 0, packed.stderr);
    const review = reviewProjectSelection(root);
    const configuration = reviewExistingSourcesConfiguration(review, {
      name: 'Multi', location: root, format: 'directory',
      sourceRoots: review.sourceRoots.map(item => item.relative)
    });
    const sdk = { name: 'JavaSE-25', path: javaHome };
    const choices = { moduleName: 'Unused', libraries: ['lib/shared.jar'], sdk, frameworks: [],
      modules: ['api', 'worker'].map(module => ({ root: module, name: module,
        sourceRoots: [module + '/src/main/java'], output: '.rocketbrain-out',
        dependsOn: module === 'worker' ? ['api'] : [] })) };
    const plan = await prepareExistingSourcesProject(review, configuration, choices);
    const created = await createExistingSourcesProject(review, configuration, choices, plan.reviewId);
    assert.equal(created.status, 'created');
    assert.match(fs.readFileSync(path.join(root, 'worker', '.classpath'), 'utf8'),
      /kind="src" path="\/api"/);
    const rootUri = pathToFileURL(root).href;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: path.join(base, 'jdt') }));
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'Multi' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri],
          settings: serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]) } }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(workerFile).href, languageId: 'java', version: 1, text: workerText
      } });
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(apiFile).href, languageId: 'java', version: 1, text: apiText
      } });
      const observed = await until(async () => {
        const all = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        const roots = new Set((all || []).map(uri => path.resolve(fileURLToPath(uri))));
        return ['api', 'worker'].every(module => roots.has(path.resolve(root, module))) ? roots : null;
      }, 120000);
      assert.ok(observed.has(path.resolve(root, 'api')));
      assert.ok(observed.has(path.resolve(root, 'worker')));
      for (const module of ['api', 'worker']) {
        const settings = await until(async () => {
          const value = await lsp.request('workspace/executeCommand', {
            command: 'java.project.getSettings',
            arguments: [pathToFileURL(path.join(root, module)).href,
              ['org.eclipse.jdt.ls.core.sourcePaths', 'org.eclipse.jdt.ls.core.natureIds']]
          }, 30000);
          return value?.['org.eclipse.jdt.ls.core.sourcePaths']?.length ? value : null;
        }, 60000);
        assert.ok(settings['org.eclipse.jdt.ls.core.sourcePaths'].some(item =>
          path.resolve(item) === path.resolve(root, module, 'src/main/java')));
        assert.ok(settings['org.eclipse.jdt.ls.core.natureIds'].includes('org.eclipse.jdt.core.javanature'));
        const classpaths = await lsp.request('workspace/executeCommand', {
          command: 'java.project.getClasspaths',
          arguments: [pathToFileURL(path.join(root, module)).href, { scope: 'runtime' }]
        }, 30000);
        assert.ok(classpaths.classpaths.some(item => path.resolve(item) === path.resolve(jar)));
        if (module === 'worker') assert.ok(classpaths.classpaths.some(item =>
          path.resolve(item) === path.resolve(root, 'api', '.rocketbrain-out')));
      }
      const definition = await until(async () => {
        const locations = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(workerFile).href },
          position: { line: 0, character: workerText.indexOf('answer()') + 2 }
        }, 30000);
        return (Array.isArray(locations) ? locations : locations ? [locations] : [])
          .find(item => {
            try { return path.resolve(fileURLToPath(item.targetUri || item.uri)) === path.resolve(apiFile); }
            catch { return false; }
          });
      }, 60000);
      assert.equal(path.resolve(fileURLToPath(definition.targetUri || definition.uri)),
        path.resolve(apiFile));
      const range = definition.targetSelectionRange || definition.range || definition.targetRange;
      const method = apiText.indexOf('answer()');
      const classNameEnd = apiText.indexOf('class Api') + 'class Api'.length;
      assert.ok(range && range.start.line === 0 && range.end.line === 0 &&
        range.start.character > classNameEnd && range.start.character <= method &&
        range.end.character >= method + 'answer'.length,
      'Definition must select the answer method, not the Api class or file.');
    } finally { await lsp.close(); }
  });
