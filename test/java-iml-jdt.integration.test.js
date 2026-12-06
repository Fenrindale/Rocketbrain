'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { reviewImlModule } = require('../src/java/existing-iml-module');
const { planImlJdtBridge, createImlJdtBridge, generatedMetadataState, rollbackImlJdtBridge,
  observedImlJdtBridge } = require('../src/java/iml-jdt-bridge');
const { collectProjects } = require('../src/java/workbench-model');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const javaHome = process.env.RB_IML_JDT_JAVA_HOME;
const serverPath = process.env.RB_IML_JDT_SERVER;
const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();

test('real JDT imports a reviewed .iml module and resolves its module and JAR dependencies',
  { skip: !javaHome || !serverPath, timeout: 240000 }, async t => {
    const parent = fs.realpathSync.native(os.tmpdir());
    const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(parent, 'rb-iml-jdt-')));
    t.after(() => {
      assert.equal(path.dirname(fs.realpathSync.native(scratch)), parent);
      assert.match(path.basename(scratch), /^rb-iml-jdt-/);
      try { fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); }
      catch (error) { if (!['EPERM', 'EBUSY'].includes(error.code)) throw error; }
    });
    const current = path.join(scratch, 'current');
    const module = path.join(scratch, 'module');
    const currentJava = path.join(current, 'src', 'main', 'java', 'example', 'Current.java');
    const moduleJava = path.join(module, 'src', 'main', 'java', 'example', 'Attached.java');
    const libraryJava = path.join(scratch, 'library-src', 'library', 'Library.java');
    const classes = path.join(scratch, 'library-classes');
    const jar = path.join(module, 'lib', 'api.jar');
    fs.mkdirSync(path.dirname(currentJava), { recursive: true });
    fs.mkdirSync(path.dirname(moduleJava), { recursive: true });
    fs.mkdirSync(path.dirname(libraryJava), { recursive: true });
    fs.mkdirSync(path.dirname(jar), { recursive: true });
    fs.mkdirSync(classes);
    const currentText = 'package example; public class Current { public static int value() { return 42; } }\n';
    const moduleText = 'package example; public class Attached { int total() { return Current.value() + library.Library.value(); } }\n';
    fs.writeFileSync(currentJava, currentText);
    fs.writeFileSync(moduleJava, moduleText);
    fs.writeFileSync(libraryJava, 'package library; public class Library { public static int value() { return 1; } }\n');
    for (const [command, args] of [['javac', ['-d', classes, libraryJava]],
      ['jar', ['cf', jar, '-C', classes, '.']]]) {
      const result = spawnSync(path.join(javaHome, 'bin', command + (process.platform === 'win32' ? '.exe' : '')),
        args, { windowsHide: true, encoding: 'utf8', timeout: 30000 });
      assert.equal(result.status, 0, `${command}: ${result.stderr}`);
    }
    fs.writeFileSync(path.join(current, '.project'), '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<projectDescription><name>current</name><comment></comment><projects></projects>' +
      '<buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>' +
      '<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>\n');
    fs.writeFileSync(path.join(current, '.classpath'), '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<classpath><classpathentry kind="src" path="src/main/java"/>' +
      '<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>' +
      '<classpathentry kind="output" path="bin"/></classpath>\n');
    const iml = path.join(module, 'module.iml');
    fs.writeFileSync(iml, '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<module type="JAVA_MODULE"><component name="NewModuleRootManager">' +
      '<content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src/main/java" /></content>' +
      '<orderEntry type="inheritedJdk" /><orderEntry type="sourceFolder" forTests="false" />' +
      '<orderEntry type="module" module-name="current" />' +
      '<orderEntry type="module-library"><library><CLASSES>' +
      '<root url="jar://$MODULE_DIR$/lib/api.jar!/" /></CLASSES></library></orderEntry>' +
      '</component></module>\n');
    const original = [iml, currentJava, moduleJava, jar].map(file => fs.readFileSync(file));
    const plan = planImlJdtBridge(reviewImlModule(iml), [{ root: current, tool: 'eclipse',
      natures: ['org.eclipse.jdt.core.javanature'] }]);
    assert.match(plan.classpathXml, /kind="src" path="\/current"/);
    createImlJdtBridge(plan);
    const currentUri = pathToFileURL(current).href, moduleUri = pathToFileURL(module).href;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: path.join(scratch, 'jdt') }));
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri: currentUri,
        workspaceFolders: [{ uri: currentUri, name: 'current' }, { uri: moduleUri, name: 'module' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [currentUri, moduleUri],
          settings: serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]),
          extendedClientCapabilities: { classFileContentsSupport: true } } }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(moduleJava).href, languageId: 'java', version: 1, text: moduleText
      } });
      const request = (command, args) => lsp.request('workspace/executeCommand',
        { command, arguments: args }, 30000);
      const indexed = await until(async () => {
        const snapshot = await collectProjects({ request, folders: [currentUri, moduleUri] });
        return observedImlJdtBridge(plan, snapshot.projects) ? snapshot : null;
      }, 120000);
      assert.ok(observedImlJdtBridge(plan, indexed.projects));
      assert.ok(generatedMetadataState(plan).projectHash,
        'JDT must preserve the generated project/classpath meaning after formatting');
      const attached = indexed.projects.find(project => same(project.root, module));
      assert.ok(attached.libraries.some(entry => same(entry.path, jar)));
      const definition = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(moduleJava).href },
          position: positionOf(moduleText, 'Current.value()', 9)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : []).find(item => {
          try { return same(fileURLToPath(item.targetUri || item.uri), currentJava); }
          catch { return false; }
        });
      }, 45000);
      assert.ok(definition);
      const jarDefinition = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(moduleJava).href },
          position: positionOf(moduleText, 'Library.value()', 3)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : []).some(item =>
          String(item.targetUri || item.uri || '').startsWith('jdt://contents/'));
      }, 45000);
      assert.equal(jarDefinition, true);
      for (const [index, file] of [iml, currentJava, moduleJava, jar].entries())
        assert.deepEqual(fs.readFileSync(file), original[index]);
    } finally { await lsp.close(); }
    const reopened = new StdioLsp(resolveLaunch({ javaHome, serverPath,
      storagePath: path.join(scratch, 'jdt') }));
    try {
      await reopened.request('initialize', { processId: process.pid, rootUri: currentUri,
        workspaceFolders: [{ uri: currentUri, name: 'current' }, { uri: moduleUri, name: 'module' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [currentUri, moduleUri],
          settings: serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]),
          extendedClientCapabilities: { classFileContentsSupport: true } } }, 90000);
      reopened.notify('initialized', {});
      reopened.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(moduleJava).href, languageId: 'java', version: 1, text: moduleText
      } });
      await until(async () => {
        const request = (command, args) => reopened.request('workspace/executeCommand',
          { command, arguments: args }, 30000);
        const snapshot = await collectProjects({ request, folders: [currentUri, moduleUri] });
        return observedImlJdtBridge(plan, snapshot.projects);
      }, 90000);
      const raw = await reopened.request('textDocument/definition', {
        textDocument: { uri: pathToFileURL(moduleJava).href },
        position: positionOf(moduleText, 'Current.value()', 9)
      }, 30000);
      assert.ok((Array.isArray(raw) ? raw : raw ? [raw] : []).some(item => {
        try { return same(fileURLToPath(item.targetUri || item.uri), currentJava); }
        catch { return false; }
      }));
      for (const [index, file] of [iml, currentJava, moduleJava, jar].entries())
        assert.deepEqual(fs.readFileSync(file), original[index]);
    } finally { await reopened.close(); }
    const rollback = rollbackImlJdtBridge(plan);
    assert.equal(rollback.changed.length, 0);
    assert.equal(rollback.removed.length, 2);
    for (const [index, file] of [iml, currentJava, moduleJava, jar].entries())
      assert.deepEqual(fs.readFileSync(file), original[index]);
  });
