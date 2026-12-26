'use strict';

// The places of a frame from elsewhere (src/java/stack-trace.js) with the real engine of an installed build, whose extension folder
// ROCKETBRAIN_ENGINE_EXTENSION names. Nothing is downloaded: Maven works offline and the project needs nothing.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { COMMAND, registerStackTrace } = require('../src/java/stack-trace');
const { rootPom, writeModule } = require('./helpers/engine-real');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION;

test('a class of two modules has two places, and one of a library has a place when its sources are at hand', { skip: !extension && 'needs an installed Java engine', timeout: 300_000 }, async t => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-stack-trace-'))), root = path.join(base, 'shop'), modules = ['front', 'back']; t.after(() => fs.promises.rm(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }));
  fs.mkdirSync(root); fs.writeFileSync(path.join(root, 'pom.xml'), rootPom(modules)); const fileOf = name => path.join(root, name, 'src', 'main', 'java', 'garden', 'Pump.java');
  for (const name of modules) { writeModule(root, name); fs.mkdirSync(path.dirname(fileOf(name))); fs.writeFileSync(fileOf(name), 'package garden;\n\npublic class Pump {\n  static class Valve { }\n}\n'); }
  const engine = readBundledEngine(path.resolve(extension)), launch = resolveLaunch({ serverPath: engine.serverPath, javaHome: engine.javaHome, debugBundlePath: engine.debugBundlePath, storagePath: path.join(base, 'storage') }); launch.args.splice(launch.args.indexOf('-jar'), 0, '-Xmx1g');
  const settings = serverSettings([], {}); settings.java.maven = { downloadSources: false }; settings.java.import.maven.offline = { enabled: true };
  const lsp = new StdioLsp(launch), folder = pathToFileURL(root).href, executeWorkspaceCommand = (command, ...args) => lsp.request('workspace/executeCommand', { command, arguments: args });
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri: folder, workspaceFolders: [{ uri: folder, name: 'shop' }], capabilities: { workspace: { configuration: true } }, initializationOptions: { extendedClientCapabilities: { classFileContentsSupport: true }, bundles: launch.bundles, workspaceFolders: [folder], settings } }, 120_000);
    lsp.notify('initialized', {}); lsp.notify('workspace/didChangeConfiguration', { settings });
    const parse = text => { const { protocol, pathname } = new URL(text), isFile = protocol === 'file:'; return { scheme: protocol.slice(0, -1), path: decodeURIComponent(pathname), fsPath: isFile ? fileURLToPath(text) : '', toString: () => isFile ? pathToFileURL(fileURLToPath(text)).href : text }; }, commands = new Map();
    registerStackTrace({ Uri: { parse, file: file => parse(pathToFileURL(file).href) }, commands: { registerCommand: (name, run) => commands.set(name, run) }, workspace: { isTrusted: true, asRelativePath: uri => path.relative(root, uri.fsPath), fs: { readFile: uri => fs.promises.readFile(uri.fsPath) },
      findFiles: async pattern => modules.map(fileOf).filter(file => file.replaceAll('\\', '/').endsWith(pattern.replace('**/', '/'))).map(file => parse(pathToFileURL(file).href)) } }, { java: { getState: () => ({ state: 'running' }), executeWorkspaceCommand } });
    const places = (type, file) => commands.get(COMMAND)({ type, file });
    await until(async () => (await executeWorkspaceCommand('vscode.java.resolveSourceUri', 'garden.Pump.call(Pump.java:1)'))?.startsWith('file:'), 180_000);
    assert.deepEqual((await places('garden.Pump$Valve', 'Pump.java')).map(place => place.where).sort(), modules.map(name => `${name}/src/main/java/garden/Pump.java`).sort());
    // The JDK of the engine comes without its sources: such a frame has no place, and the window says so.
    const list = await places('java.util.ArrayList', 'ArrayList.java');
    if (!fs.existsSync(path.join(engine.javaHome, 'lib', 'src.zip'))) assert.deepEqual(list, []);
    else { assert.deepEqual(list.map(place => [place.isLibrary, place.label, place.detail]), [[true, 'ArrayList', '(java.util)']]); assert.match(await lsp.request('java/classFileContents', { uri: list[0].uri }), /class ArrayList<E>/u); }
    assert.deepEqual(await places('garden.Nowhere', 'Nowhere.java'), []);
  } finally { await lsp.close(); }
});
