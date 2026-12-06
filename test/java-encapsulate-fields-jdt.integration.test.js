'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { buildFieldEncapsulation } = require('../src/java/encapsulate-fields');
const { sourceKey, offsetAt } = require('../src/java/encapsulate-fields-vscode');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;

test('actual JDT field references drive reviewed cross-file encapsulation',
  { skip: !configPath && 'Provide managed independent JDK and JDT LS config.', timeout: 240000 }, async t => {
    const { javaHome, serverPath } = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const temp = fs.realpathSync.native(os.tmpdir());
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rocketbrain-jdt-fields-')));
    const storage = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rocketbrain-jdt-field-data-')));
    t.after(() => {
      for (const [folder, prefix] of [[root, 'rocketbrain-jdt-fields-'],
        [storage, 'rocketbrain-jdt-field-data-']]) {
        assert.equal(path.dirname(folder), temp);
        assert.ok(path.basename(folder).startsWith(prefix));
        assert.equal(fs.realpathSync.native(folder), folder);
        fs.rmSync(folder, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
      }
    });
    fs.writeFileSync(path.join(root, 'pom.xml'),
      '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>' +
      '<groupId>fixture</groupId><artifactId>field-fixture</artifactId><version>1.0.0</version>' +
      '<properties><maven.compiler.release>25</maven.compiler.release></properties></project>');
    const src = path.join(root, 'src', 'main', 'java', 'fixture');
    fs.mkdirSync(src, { recursive: true });
    const carFile = path.join(src, 'Car.java'), garageFile = path.join(src, 'Garage.java');
    const car = 'package fixture;\npublic final class Car {\n    public String color;\n    public String own() { return color; }\n}\n';
    const garage = 'package fixture;\npublic class Garage {\n    private Car car = new Car();\n' +
      '    public void repaint(String value) {\n        car.color = value;\n    }\n' +
      '    public String see() { return car.color; }\n}\n';
    fs.writeFileSync(carFile, car);
    fs.writeFileSync(garageFile, garage);
    const ownerUri = pathToFileURL(carFile).href, garageUri = pathToFileURL(garageFile).href;
    const sources = [{ uri: ownerUri, text: car }, { uri: garageUri, text: garage }];
    const rootUri = pathToFileURL(root).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
    settings.java.import.gradle.enabled = false;
    settings.java.autobuild.enabled = false;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: storage }));
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'field-fixture' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings } }, 90000);
      lsp.notify('initialized', {});
      await until(async () => {
        const projects = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        return projects?.some(uri => path.resolve(fileURLToPath(uri)).toLowerCase() ===
          path.resolve(root).toLowerCase());
      }, 180000);
      lsp.notify('textDocument/didOpen', {
        textDocument: { uri: ownerUri, languageId: 'java', version: 1, text: car }
      });
      lsp.notify('textDocument/didOpen', {
        textDocument: { uri: garageUri, languageId: 'java', version: 1, text: garage }
      });
      const locations = await until(async () => {
        const result = await lsp.request('textDocument/references', {
          textDocument: { uri: ownerUri }, position: positionOf(car, 'color'),
          context: { includeDeclaration: false }
        }, 30000);
        return Array.isArray(result) && result.length >= 3 ? result : null;
      }, 120000);
      const texts = new Map(sources.map(source => [sourceKey(source.uri), source]));
      const references = locations.map(location => {
        const source = texts.get(sourceKey(location.uri));
        assert.ok(source, 'JDT reference stays in the reviewed source project.');
        return { uri: source.uri, start: offsetAt(source.text, location.range.start),
          end: offsetAt(source.text, location.range.end) };
      });
      const result = buildFieldEncapsulation({ ownerUri, ownerText: car,
        offset: car.indexOf('class Car'), sources,
        selected: [{ name: 'color', getter: true, setter: true }],
        references: { color: references } });
      const updated = new Map(result.updates.map(row => [row.uri, row.after]));
      assert.ok(result.referenceCount >= 3);
      const compiler = await analyzeJavaSources({ javaHome, release: 25,
        sources: sources.map(source => ({ ...source, text: updated.get(source.uri) || source.text })) });
      assert.deepEqual(compiler.errors, []);
      assert.match(updated.get(garageUri), /car\.setColor\(value\)/);
      assert.match(updated.get(garageUri), /car\.getColor\(\)/);
      assert.equal(fs.readFileSync(carFile, 'utf8'), car, 'JDT inspection and review leave disk untouched.');
    } finally { await lsp.close(); }
  });
