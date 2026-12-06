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

const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;
const directJavaHome = process.env.RB_MAVEN_JDT_JAVA_HOME;
const directServerPath = process.env.RB_MAVEN_JDT_SERVER_PATH;
const same = (a, b) => process.platform === 'win32'
  ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
  : path.resolve(a) === path.resolve(b);

test('real JDT imports 31 Maven modules and resolves the last module call to the first',
  { skip: !(configPath || directJavaHome && directServerPath) &&
      'Provide an owned independent JDK/JDT runtime config.', timeout: 480000 }, async t => {
    const config = configPath ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
    const javaHome = directJavaHome || config.javaHome || config['rocketbrain.java.javaHome'];
    const serverPath = directServerPath || config.serverPath || config['rocketbrain.java.serverPath'];
    assert.ok(javaHome && serverPath);
    const parent = fs.realpathSync.native(process.env.RB_JDT31_TEMP_PARENT || os.tmpdir());
    const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(parent, 'rb-jdt31-maven-')));
    t.after(() => {
      const physical = fs.realpathSync.native(scratch);
      assert.equal(path.dirname(physical), parent);
      assert.match(path.basename(physical), /^rb-jdt31-maven-/);
      fs.rmSync(physical, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    });
    const root = path.join(scratch, 'reactor');
    fs.mkdirSync(root);
    const names = Array.from({ length: 31 }, (_, index) => `module${String(index + 1).padStart(2, '0')}`);
    const header = '<project xmlns="http://maven.apache.org/POM/4.0.0" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
      'xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 ' +
      'https://maven.apache.org/xsd/maven-4.0.0.xsd"><modelVersion>4.0.0</modelVersion>';
    fs.writeFileSync(path.join(root, 'pom.xml'), header +
      '<groupId>rb.qa</groupId><artifactId>reactor</artifactId><version>1.0.0</version>' +
      '<packaging>pom</packaging><modules>' + names.map(name => `<module>${name}</module>`).join('') +
      '</modules><properties><maven.compiler.release>25</maven.compiler.release></properties></project>\n');
    for (const [index, name] of names.entries()) {
      const module = path.join(root, name);
      const source = path.join(module, 'src/main/java/rb/qa', name);
      fs.mkdirSync(source, { recursive: true });
      const dependency = index === names.length - 1
        ? '<dependencies><dependency><groupId>rb.qa</groupId><artifactId>module01</artifactId>' +
          '<version>1.0.0</version></dependency></dependencies>' : '';
      fs.writeFileSync(path.join(module, 'pom.xml'), header +
        '<parent><groupId>rb.qa</groupId><artifactId>reactor</artifactId>' +
        '<version>1.0.0</version><relativePath>../pom.xml</relativePath></parent>' +
        `<artifactId>${name}</artifactId>${dependency}</project>\n`);
      const content = index === 0
        ? `package rb.qa.${name}; public class Api { public static int answer() { return 42; } }\n`
        : index === names.length - 1
          ? `package rb.qa.${name}; import rb.qa.module01.Api; public class Probe { int value = Api.answer(); }\n`
          : `package rb.qa.${name}; public class Module${String(index + 1).padStart(2, '0')} { }\n`;
      fs.writeFileSync(path.join(source, index === 0 ? 'Api.java' :
        index === names.length - 1 ? 'Probe.java' : `Module${String(index + 1).padStart(2, '0')}.java`), content);
    }
    const first = path.join(root, names[0], 'src/main/java/rb/qa', names[0], 'Api.java');
    const last = path.join(root, names.at(-1), 'src/main/java/rb/qa', names.at(-1), 'Probe.java');
    const lastText = fs.readFileSync(last, 'utf8');
    const rootUri = pathToFileURL(root).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
    settings.java.import.gradle.enabled = false;
    settings.java.autobuild.enabled = false;
    const launch = resolveLaunch({ javaHome, serverPath, storagePath: path.join(scratch, 'jdt') });
    launch.options.env.USERPROFILE = scratch;
    launch.options.env.HOME = scratch;
    const lsp = new StdioLsp(launch);
    const started = Date.now();
    let stage = 'initialize';
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'reactor' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings } }, 90000);
      lsp.notify('initialized', {});
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(last).href, languageId: 'java', version: 1, text: lastText
      } });
      stage = 'java.project.getAll';
      let lastProjectNames = [];
      const observed = await until(async () => {
        const all = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        const paths = (all || []).flatMap(uri => {
          try { return [path.resolve(fileURLToPath(uri))]; } catch { return []; }
        });
        lastProjectNames = paths.map(item => path.basename(item)).sort();
        return names.every(name => paths.some(item => same(item, path.join(root, name)))) ? all : null;
      }, 120000).catch(error => {
        throw Error(`JDT project discovery did not include all 31 modules: ` +
          `${lastProjectNames.length} project paths; names=${lastProjectNames.join(',')}; ${error.message}`);
      });
      console.log(JSON.stringify({ stage, projectCount: observed.length,
        projectNames: lastProjectNames }));
      stage = 'collectProjects';
      const snapshot = await collectProjects({ folders: [root], request: (command, args) =>
        lsp.request('workspace/executeCommand', { command, arguments: args }, 30000) });
      const lastProject = snapshot.projects.find(project => same(project.root, path.join(root, names.at(-1))));
      assert.ok(lastProject?.sourceRoots.some(source => source.packages.some(item =>
        item.files.some(file => same(file.path, last)))),
      'The final imported Maven component must expose its Java file in the project tree.');
      stage = 'textDocument/definition';
      const definition = await until(async () => {
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(last).href },
          position: positionOf(lastText, 'Api.answer()', 'Api.'.length + 2)
        }, 30000);
        return (Array.isArray(raw) ? raw : raw ? [raw] : [])
          .find(item => {
            try { return same(fileURLToPath(item.targetUri || item.uri), first); }
            catch { return false; }
          });
      }, 90000);
      assert.ok(definition);
      const firstText = fs.readFileSync(first, 'utf8');
      const method = firstText.indexOf('answer()');
      const range = definition.targetSelectionRange || definition.range || definition.targetRange;
      assert.ok(range && range.start.line === 0 && range.end.line === 0 &&
        range.start.character <= method && range.end.character >= method + 'answer'.length,
      'The definition must select the first module method, not only its class or file.');
      console.log(JSON.stringify({ jdtProjects: observed.length,
        rocketbrainProjects: snapshot.projects.length, lastModuleJavaVisible: true,
        lastModuleDefinitionResolved: true, definitionTarget: 'module01/Api.java',
        definitionRange: range, elapsedMs: Date.now() - started }));
    } catch (error) {
      throw Error(`Real JDT 31-module check stopped at ${stage}: ${error.message}`);
    } finally { await lsp.close(); }
  });
