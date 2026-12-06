'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { resolveMavenImporterRuntime } = require('../src/java/maven-importer-runtime');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { createFixtureSet } = require('../scripts/create-public-import-fixtures');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const javaHome = process.env.RB_MAVEN_JDT_JAVA_HOME;
const serverPath = process.env.RB_MAVEN_JDT_SERVER_PATH;
const same = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);

test('selected JDK and VM options launch real JDT/m2e for the public Maven reactor',
  { skip: !(javaHome && serverPath) && 'Set owned JDT/JDK paths to test the actual importer.',
    timeout: 240000 }, async t => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-importer-jdt-'));
    t.after(() => {
      assert.equal(path.dirname(scratch), os.tmpdir());
      assert.match(path.basename(scratch), /^rb-importer-jdt-/);
      fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    });
    const inputs = path.join(scratch, 'inputs');
    createFixtureSet(inputs);
    const root = path.join(inputs, 'maven-reactor', 'reference', 'reactor');
    const source = path.join(root, 'app', 'src', 'main', 'java', 'fixture', 'imports', 'App.java');
    const definition = path.join(root, 'compile-lib', 'src', 'main', 'java', 'fixture', 'imports', 'CompileLib.java');
    const sourceText = fs.readFileSync(source, 'utf8'), rootUri = pathToFileURL(root).href;
    const importer = resolveMavenImporterRuntime({ source: 'custom', customJavaHome: javaHome,
      engineJavaHome: javaHome, vmOptions: '-Xmx768m -Drb.importer.probe=public-fixture' });
    const launch = resolveLaunch({ javaHome: importer.javaHome, vmOptions: importer.vmOptions,
      serverPath, storagePath: path.join(scratch, 'jdt') });
    assert.equal(launch.options.env.JAVA_HOME, importer.javaHome);
    assert.ok(launch.args.includes('-Drb.importer.probe=public-fixture'));
    assert.ok(launch.args.includes('-Xmx768m'));
    launch.options.env.USERPROFILE = scratch;
    launch.options.env.HOME = scratch;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
    settings.java.import.gradle.enabled = false;
    settings.java.autobuild.enabled = false;
    const lsp = new StdioLsp(launch);
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'reactor' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings } }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(source).href, languageId: 'java', version: 1, text: sourceText
      } });
      const projects = await until(async () => {
        const result = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        const paths = (result || []).flatMap(uri => {
          try { return [fileURLToPath(uri)]; } catch { return []; }
        });
        return ['app', 'compile-lib', 'runtime-lib', 'provided-lib', 'test-lib'].every(name =>
          paths.some(item => same(item, path.join(root, name)))) ? paths : null;
      }, 120000);
      assert.equal(projects.length >= 5, true);
      const target = await until(async () => {
        const result = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(source).href },
          position: positionOf(sourceText, 'CompileLib.value()', 3)
        }, 30000);
        return (Array.isArray(result) ? result : result ? [result] : []).find(item => {
          try { return same(fileURLToPath(item.targetUri || item.uri), definition); }
          catch { return false; }
        });
      }, 90000);
      assert.ok(target, 'JDT definition navigation must use the Maven reactor classpath.');
    } finally { await lsp.close(); }
  });
