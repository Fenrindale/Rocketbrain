'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { resolveMavenImportSettings } = require('../src/java/maven-import-settings');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;
const directJavaHome = process.env.RB_MAVEN_JDT_JAVA_HOME;
const directServerPath = process.env.RB_MAVEN_JDT_SERVER_PATH;
const same = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);

test('real JDT resolves a Java dependency available only in the selected Maven local repository',
  { skip: !(configPath || directJavaHome && directServerPath) &&
      'Provide an owned independent JDK/JDT runtime config.', timeout: 240000 }, async t => {
    const config = configPath ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
    const javaHome = directJavaHome || config.javaHome || config['rocketbrain.java.javaHome'];
    const serverPath = directServerPath || config.serverPath || config['rocketbrain.java.serverPath'];
    assert.ok(javaHome && serverPath);
    const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-jdt-local-repo-')));
    t.after(() => {
      assert.equal(path.dirname(scratch), fs.realpathSync.native(os.tmpdir()));
      assert.match(path.basename(scratch), /^rb-jdt-local-repo-/);
      fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    });
    const project = path.join(scratch, 'project'), repository = path.join(scratch, 'local-repository');
    const classes = path.join(scratch, 'classes'), librarySource = path.join(scratch, 'Library.java');
    const artifact = `local-only-${randomUUID().slice(0, 12)}`;
    const coordinate = path.join(repository, 'rb', 'local', artifact, '1.0.0');
    const appSource = path.join(project, 'src', 'main', 'java', 'app', 'Use.java');
    fs.mkdirSync(path.dirname(appSource), { recursive: true });
    fs.mkdirSync(coordinate, { recursive: true });
    fs.mkdirSync(classes);
    fs.writeFileSync(librarySource,
      'package local.fixture; public class Library { public static String value() { return "ready"; } }\n');
    const executable = name => path.join(javaHome, 'bin', process.platform === 'win32' ? `${name}.exe` : name);
    for (const [name, args] of [
      ['javac', ['-d', classes, librarySource]],
      ['jar', ['--create', '--file', path.join(coordinate, `${artifact}-1.0.0.jar`), '-C', classes, '.']]
    ]) {
      const result = spawnSync(executable(name), args, { encoding: 'utf8', windowsHide: true, timeout: 30000 });
      assert.equal(result.status, 0, `${name} could not prepare the owned Maven fixture.`);
    }
    const pomHead = '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>';
    fs.writeFileSync(path.join(coordinate, `${artifact}-1.0.0.pom`),
      `${pomHead}<groupId>rb.local</groupId><artifactId>${artifact}</artifactId>` +
      '<version>1.0.0</version></project>');
    fs.writeFileSync(path.join(project, 'pom.xml'), `${pomHead}<groupId>rb.test</groupId>` +
      '<artifactId>local-repository-probe</artifactId><version>1.0.0</version>' +
      '<properties><maven.compiler.release>25</maven.compiler.release></properties>' +
      `<dependencies><dependency><groupId>rb.local</groupId><artifactId>${artifact}</artifactId>` +
      '<version>1.0.0</version></dependency></dependencies></project>');
    const useText = 'package app; import local.fixture.Library; class Use { String value = Library.value(); }\n';
    fs.writeFileSync(appSource, useText);
    const userSettings = resolveMavenImportSettings({ localRepository: repository,
      storagePath: path.join(scratch, 'jdt'), homeDirectory: path.join(scratch, 'home') });
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }],
      { mavenUserSettings: userSettings });
    settings.java.import.gradle.enabled = false;
    settings.java.autobuild.enabled = false;
    const launch = resolveLaunch({ javaHome, serverPath, storagePath: path.join(scratch, 'jdt') });
    launch.options.env.USERPROFILE = scratch;
    launch.options.env.HOME = scratch;
    const lsp = new StdioLsp(launch);
    const rootUri = pathToFileURL(project).href;
    let stage = 'initialize', projectCount = 0, classpathCount = 0, definitionSchemes = [];
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'local-repository-probe' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings,
          extendedClientCapabilities: { classFileContentsSupport: true } } }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(appSource).href, languageId: 'java', version: 1, text: useText
      } });
      stage = 'project import';
      await until(async () => {
        const projects = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        projectCount = projects?.length || 0;
        return projects?.some(uri => {
          try { return same(fileURLToPath(uri), project); } catch { return false; }
        });
      }, 45000);
      stage = 'Maven classpath';
      await until(async () => {
        const resolved = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getClasspaths',
            arguments: [pathToFileURL(appSource).href, JSON.stringify({ scope: 'runtime' })] }, 30000);
        const entries = [...(resolved?.classpaths || []), ...(resolved?.modulepaths || [])];
        classpathCount = entries.length;
        return entries.some(entry => String(entry).includes(`${artifact}-1.0.0.jar`));
      }, 45000);
      stage = 'dependency definition';
      const target = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(appSource).href },
          position: positionOf(useText, 'Library.value()', 2)
        }, 30000);
        const locations = Array.isArray(raw) ? raw : raw ? [raw] : [];
        definitionSchemes = locations.map(item => {
          try { return new URL(item.targetUri || item.uri).protocol; } catch { return 'invalid'; }
        });
        return locations
          .find(item => String(item.targetUri || item.uri || '').startsWith('jdt:'));
      }, 45000);
      assert.ok(target, 'The selected local repository must supply the imported class.');
      assert.equal(fs.existsSync(path.join(scratch, '.m2', 'repository', 'rb', 'local', artifact)), false);
    } catch (error) {
      const diagnostics = lsp.notifications.filter(item => item.method === 'textDocument/publishDiagnostics')
        .flatMap(item => item.params?.diagnostics || []).map(item => String(item.code || item.severity || 'unknown'));
      throw Error(`JDT local repository check stopped at ${stage}: ` +
        `projects=${projectCount}, classpathEntries=${classpathCount}, definitionSchemes=${definitionSchemes.join(',') || 'none'}, ` +
        `diagnosticCodes=${[...new Set(diagnostics)].slice(0, 8).join(',') || 'none'}; ${error.message}`);
    } finally { await lsp.close(); }
  });
