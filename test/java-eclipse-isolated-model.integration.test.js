'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { collectProjects } = require('../src/java/workbench-model');
const { reviewEclipseWorkspace } = require('../src/java/project-import');
const { reviewEclipseIsolatedModel, createEclipseIsolatedModel,
  validEclipseIsolatedModel, refreshEclipseIsolatedModelDigests } = require('../src/java/eclipse-isolated-model');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const configFile = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const same = (left, right) => path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();

test('real JDT models linked Eclipse source roots outside the original metadata directory',
  { skip: !configFile, timeout: 240000 }, async t => {
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    const javaHome = config.javaHome || config.settings?.['rocketbrain.java.javaHome'];
    const serverPath = config.serverPath || config.settings?.['rocketbrain.java.serverPath'];
    const parent = fs.realpathSync.native(os.tmpdir());
    const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(parent, 'rb-eclipse-shadow-')));
    t.after(() => {
      const actual = fs.realpathSync.native(scratch);
      assert.equal(path.dirname(actual), parent);
      assert.match(path.basename(actual), /^rb-eclipse-shadow-/);
      try { fs.rmSync(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); }
      catch (error) {
        if (error.code !== 'EPERM' && error.code !== 'EBUSY') throw error;
        console.log('JDT left its bounded Eclipse shadow fixture for later cleanup.');
      }
    });
    const original = path.join(scratch, 'original', 'eclipse-project');
    const shadowStorage = path.join(scratch, 'shadow');
    const main = path.join(original, 'src', 'main', 'java');
    const qa = path.join(original, 'qa');
    const helper = path.join(main, 'fixture', 'Helper.java');
    const usage = path.join(qa, 'fixture', 'Usage.java');
    const library = path.join(original, 'lib', 'fixture.jar');
    fs.mkdirSync(path.dirname(helper), { recursive: true });
    fs.mkdirSync(path.dirname(usage), { recursive: true });
    fs.mkdirSync(path.dirname(library), { recursive: true });
    const librarySource = path.join(scratch, 'library-src', 'library', 'FixtureLib.java');
    const libraryClasses = path.join(scratch, 'library-classes');
    fs.mkdirSync(path.dirname(librarySource), { recursive: true });
    fs.writeFileSync(librarySource, 'package library; public class FixtureLib { public static int value() { return 1; } }\n');
    const javac = spawnSync(path.join(javaHome, 'bin', 'javac.exe'),
      ['-d', libraryClasses, librarySource], { encoding: 'utf8', windowsHide: true });
    assert.equal(javac.status, 0, javac.stderr);
    const jar = spawnSync(path.join(javaHome, 'bin', 'jar.exe'),
      ['--create', '--file', library, '-C', libraryClasses, '.'],
      { encoding: 'utf8', windowsHide: true });
    assert.equal(jar.status, 0, jar.stderr);
    const originalProject = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<projectDescription><name>eclipse-fixture</name><comment></comment><projects></projects>' +
      '<buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>' +
      '<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>\n';
    const originalClasspath = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<classpath><classpathentry kind="src" path="src/main/java"/>' +
      '<classpathentry kind="src" path="qa"><attributes><attribute name="test" value="true"/></attributes></classpathentry>' +
      '<classpathentry kind="lib" path="lib/fixture.jar"/>' +
      '<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>' +
      '<classpathentry kind="output" path="bin"/></classpath>\n';
    fs.writeFileSync(path.join(original, '.project'), originalProject);
    fs.writeFileSync(path.join(original, '.classpath'), originalClasspath);
    fs.writeFileSync(helper, 'package fixture; public class Helper { public static int answer() { return 42; } }\n');
    const usageText = 'package fixture; import library.FixtureLib; public class Usage { int value() { String text = "x"; return Helper.answer() + FixtureLib.value() + text.length(); } }\n';
    fs.writeFileSync(usage, usageText);
    const before = [path.join(original, '.project'), path.join(original, '.classpath'), helper, usage, library]
      .map(file => fs.readFileSync(file));
    const review = reviewEclipseWorkspace(path.join(scratch, 'original'));
    const plan = reviewEclipseIsolatedModel(review, 'eclipse-project');
    const record = createEclipseIsolatedModel(plan, shadowStorage);
    const saved = { ...record, root: original, mode: 'isolated' };
    assert.equal(validEclipseIsolatedModel(saved, shadowStorage, [original]), true);
    const project = record.projectRoot;
    const shadowUri = pathToFileURL(record.shadowRoot).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
    settings.java.import.maven.enabled = false;
    settings.java.import.gradle.enabled = false;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath,
      storagePath: path.join(scratch, 'jdt') }));
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri: shadowUri,
        workspaceFolders: [{ uri: shadowUri, name: 'shadow' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [shadowUri], settings,
          extendedClientCapabilities: { classFileContentsSupport: true } }
      }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(usage).href, languageId: 'java', version: 1, text: usageText
      } });
      const request = (command, args) => lsp.request('workspace/executeCommand',
        { command, arguments: args }, 30000);
      const snapshot = await until(async () => {
        const observed = await collectProjects({ request, folders: [shadowUri] });
        return observed.projects.find(item => same(item.root, project) && item.sourceRoots.length >= 2)
          ? observed : null;
      }, 90000);
      const model = snapshot.projects.find(item => same(item.root, project));
      assert.equal(model.sourceRoots.length, 2);
      assert.ok(model.libraries.some(item => same(item.path, library)));
      // The product workbench intentionally rejects source roots outside its
      // workspace folder. The shadow client must map these separately.
      const target = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(usage).href },
          position: positionOf(usageText, 'Helper.answer()', 3)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : []).find(item => {
          try { return same(fileURLToPath(item.targetUri || item.uri), helper); }
          catch { return false; }
        });
      }, 45000);
      assert.ok(target);
      const libraryTarget = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(usage).href },
          position: positionOf(usageText, 'FixtureLib.value()', 2)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : [])
          .find(item => String(item.targetUri || item.uri || '').startsWith('jdt://contents/lib0.jar/'));
      }, 45000);
      const jdkTarget = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(usage).href },
          position: positionOf(usageText, 'String text', 2)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : [])
          .find(item => String(item.targetUri || item.uri || '').startsWith('jdt://contents/java.base/'));
      }, 45000);
      for (const [location, expected] of [[libraryTarget, /class FixtureLib\b/u],
        [jdkTarget, /class String\b/u]]) {
        const content = await lsp.request('java/classFileContents',
          { uri: location.targetUri || location.uri }, 30000);
        assert.ok(typeof content === 'string' && expected.test(content));
      }
      for (const [index, file] of [path.join(original, '.project'), path.join(original, '.classpath'), helper, usage, library].entries()) {
        assert.deepEqual(fs.readFileSync(file), before[index], 'The original file changed: ' + file);
      }
      console.log(JSON.stringify({ shadowProject: true, sourceRoots: model.sourceRoots.length,
        localJar: true, definitionToOriginal: true, jdkDefinition: true,
        jarDefinition: true, originalFilesPreserved: before.length }));
    } finally { await lsp.close(); }
    const accepted = refreshEclipseIsolatedModelDigests(saved, shadowStorage, [original]);
    assert.equal(validEclipseIsolatedModel(accepted, shadowStorage, [original]), true,
      'JDT metadata formatting and filters must retain the reviewed linked-source contract.');

    const reopened = new StdioLsp(resolveLaunch({ javaHome, serverPath,
      storagePath: path.join(scratch, 'jdt') }));
    try {
      await reopened.request('initialize', { processId: process.pid, rootUri: shadowUri,
        workspaceFolders: [{ uri: shadowUri, name: 'shadow' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [shadowUri], settings,
          extendedClientCapabilities: { classFileContentsSupport: true } }
      }, 90000);
      reopened.notify('initialized', {});
      reopened.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(usage).href, languageId: 'java', version: 1, text: usageText
      } });
      const request = (command, args) => reopened.request('workspace/executeCommand',
        { command, arguments: args }, 30000);
      await until(async () => {
        const observed = await collectProjects({ request, folders: [shadowUri] });
        const model = observed.projects.find(item => same(item.root, project));
        return model?.sourceRoots.length === 2 && model.libraries.some(item => same(item.path, library));
      }, 90000);
      const target = await until(async () => {
        const raw = await reopened.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(usage).href },
          position: positionOf(usageText, 'Helper.answer()', 3)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : []).find(item => {
          try { return same(fileURLToPath(item.targetUri || item.uri), helper); }
          catch { return false; }
        });
      }, 45000);
      assert.ok(target);
      for (const [index, file] of [path.join(original, '.project'), path.join(original, '.classpath'), helper, usage, library].entries()) {
        assert.deepEqual(fs.readFileSync(file), before[index], 'Reopening changed the original file: ' + file);
      }
      console.log(JSON.stringify({ reopened: true, definitionToOriginal: true,
        originalFilesPreserved: before.length }));
    } finally { await reopened.close(); }
    const reopenedRecord = refreshEclipseIsolatedModelDigests(accepted, shadowStorage, [original]);
    assert.equal(validEclipseIsolatedModel(reopenedRecord, shadowStorage, [original]), true);
  });
