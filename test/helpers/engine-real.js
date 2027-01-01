'use strict';

// The real src/java/index.js and src/java/workbench.js with the Java engine of an installed build, beside the stand-in editor of engine-wire.js.
// The client library starts the engine as it does in the application. Nothing is downloaded: Maven works offline and the projects need nothing.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startEngine } = require('./engine-wire');
const { readBundledEngine } = require('../../src/java/bundled-engine');
const runtime = require('../../src/java/runtime'), { resolveLaunch, serverSettings } = runtime;

const POM = 'http://maven.apache.org/POM/4.0.0', LEVEL = '<properties><maven.compiler.source>21</maven.compiler.source><maven.compiler.target>21</maven.compiler.target></properties>';
const rootPom = modules => `<project xmlns="${POM}"><modelVersion>4.0.0</modelVersion><groupId>shop</groupId><artifactId>shop</artifactId><version>1</version><packaging>pom</packaging><modules>${modules.map(name => `<module>${name}</module>`).join('')}</modules>${LEVEL}</project>\n`;
const modulePom = name => `<project xmlns="${POM}"><modelVersion>4.0.0</modelVersion><parent><groupId>shop</groupId><artifactId>shop</artifactId><version>1</version></parent><artifactId>${name}</artifactId></project>\n`;

/** Writes a module with one class into the folder of a build. */
function writeModule(root, name) {
  const sources = path.join(root, name, 'src', 'main', 'java', name); fs.mkdirSync(sources, { recursive: true });
  fs.writeFileSync(path.join(root, name, 'pom.xml'), modulePom(name)); fs.writeFileSync(path.join(sources, 'Main.java'), `package ${name};\n\npublic class Main {\n}\n`);
}

/** A Maven build with these modules in a folder of its own, and the engine of an installed extension that has read it. */
async function startRealEngine(t, { extension, modules }) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-real-'))), root = path.join(base, 'shop'); fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'pom.xml'), rootPom(modules)); for (const name of modules) writeModule(root, name);
  const engine = readBundledEngine(path.resolve(extension)), launch = resolveLaunch({ serverPath: engine.serverPath, javaHome: engine.javaHome, storagePath: path.join(base, 'storage'), trustedWorkspace: true });
  const settings = serverSettings([], {}); settings.java.maven = { downloadSources: false }; settings.java.import.maven.offline = { enabled: true };
  const values = new Map(), memory = { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, value); } };
  const run = await startEngine({ start: false, parts: ['workbench', 'workbench-model'], context: { workspaceState: memory, globalState: memory, storageUri: { fsPath: path.join(base, 'state') }, globalStorageUri: { fsPath: path.join(base, 'global') }, secrets: { async get() {}, async store() {}, async delete() {} } },
    prepare: ({ vscode }) => { const folder = { uri: vscode.Uri.file(root), name: 'shop', index: 0 }; Object.assign(vscode.workspace, { workspaceFolders: [folder], getWorkspaceFolder: () => folder, findFiles: async () => [] }); } });
  // The library that this window was loaded with. Its client in memory gets the program to start in place of the streams.
  const { LanguageClient } = require('vscode-languageclient/node'), connect = LanguageClient.prototype.createMessageTransports, engines = [];
  LanguageClient.prototype.createMessageTransports = async function (encoding) {
    this._serverOptions = { command: launch.command, args: launch.args, options: launch.options }; this._clientOptions.initializationOptions = { ...this._clientOptions.initializationOptions, settings };
    const transports = await connect.call(this, encoding); engines.push(this._serverProcess); return transports;
  };
  t.after(async () => {
    await run.stop().catch(() => {}); for (const child of engines) if (child?.exitCode === null && child.signalCode === null) child.kill();
    for (let left = 20; left; left--) try { fs.rmSync(base, { recursive: true, force: true }); return; } catch (error) { if (left === 1) throw error; await new Promise(resolve => setTimeout(resolve, 500)); }
  });
  return { ...run, base, root, engines };
}

/**
 * A window on a Maven project where src/java/index.js decides itself how the engine starts. files: the project; lombok: what the engine folder
 * has of it, { path, version, sha256 }; again: a window that was closed, whose project, engine data and memory this one opens. launches: what
 * the engine was started with, each time. close({ isKilled }): the end of the window, with an engine that saves its projects or that is gone at once.
 */
async function openWindow(t, { extension, files = {}, lombok, settings = {}, again, inspections, stands = {} }) {
  const base = again?.base ?? fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-real-'))), root = path.join(base, 'shop'), values = again?.values ?? new Map(), windows = again?.windows ?? [];
  for (const [name, text] of Object.entries(files)) { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  const engine = readBundledEngine(path.resolve(extension)), launches = [], engines = [], memory = { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, value); } };
  const run = await startEngine({ start: false, inspections: inspections?.(base), parts: ['workbench', 'workbench-model', 'eclipse-isolated-model'], context: { workspaceState: memory, globalState: memory, storageUri: { fsPath: path.join(base, 'state') }, globalStorageUri: { fsPath: path.join(base, 'global') }, secrets: { async get() {}, async store() {}, async delete() {} } },
    stands: { ...stands, 'bundled-engine': { bundledEngine: () => ({ lombok }) }, runtime: { ...runtime,
      resolveLaunch(options) { const launch = resolveLaunch({ ...options, serverPath: engine.serverPath, javaHome: engine.javaHome, storagePath: path.join(base, 'storage') }); launch.args.splice(launch.args.indexOf('-jar'), 0, '-Xmx1g'); launches.push(launch); return launch; },
      serverSettings(jdks, options) { const made = serverSettings(jdks, { ...options, gradleJavaHome: engine.javaHome }); made.java.maven = { downloadSources: false }; made.java.import.maven.offline = { enabled: true }; made.java.import.gradle.offline = { enabled: true }; return made; } } },
    prepare: editor => { const { workspace, Uri } = editor.vscode, folder = { uri: Uri.file(root), name: 'shop', index: 0 }; Object.assign(workspace, { workspaceFolders: [folder], getWorkspaceFolder: () => folder, findFiles: async () => [] }); editor.configure(settings); } });
  const { LanguageClient } = require('vscode-languageclient/node'), connect = LanguageClient.prototype.createMessageTransports;
  LanguageClient.prototype.createMessageTransports = async function (encoding) {
    const { command, args, options } = launches.at(-1); this._serverOptions = { command, args, options };
    const transports = await connect.call(this, encoding); engines.push(this._serverProcess); return transports;
  };
  const isOver = child => !child || child.exitCode !== null || child.signalCode !== null, gone = child => new Promise(resolve => { if (isOver(child)) resolve(); else child.once('exit', resolve); });
  async function close({ isKilled = false } = {}) {
    if (isKilled) for (const child of engines) if (!isOver(child)) child.kill();
    await run.stop().catch(() => {});
    for (const child of engines) { const timer = setTimeout(() => child.kill(), 30_000); await gone(child); clearTimeout(timer); }
  }
  windows.push(close);
  if (!again) t.after(async () => { for (const end of windows) await end(); await fs.promises.rm(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }); });
  return { ...run, base, root, values, windows, launches, engines, close };
}

module.exports = { openWindow, rootPom, startRealEngine, writeModule };
