'use strict';

// The Java engine that ships inside the desktop app: the JDK that runs the language server and the other Java tools, the
// language server, the debugger and the test runner. IntelliJ IDEA carries its own runtime the same way, so a project's
// JDK is never asked for on the engine's behalf. scripts/java-engine-bundle.js writes the folder and its engine.json.
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = 'java-engine', MANIFEST = 'engine.json';
const TESTING_FILES = ['junitJar', 'jacocoAgentJar', 'jacocoCliJar', 'jacocoCoreJar', 'testngJar', 'slf4jJar', 'jcommanderJar',
  'jqueryJar', 'launcherJar'];
let current;

// A relative path that stays inside the bundle.
function inside(root, value) {
  if (typeof value !== 'string' || !value || path.isAbsolute(value)) throw Error('The bundled Java engine record is invalid.');
  const file = path.resolve(root, value);
  if (!file.startsWith(root + path.sep)) throw Error('The bundled Java engine record is invalid.');
  return file;
}

// Undefined when the app has no engine folder, as in the plain extension.
function readBundledEngine(extensionPath) {
  if (!path.isAbsolute(extensionPath || '')) return undefined;
  const root = path.join(path.resolve(extensionPath), FOLDER);
  let record;
  try { record = JSON.parse(fs.readFileSync(path.join(root, MANIFEST), 'utf8')); } catch { return undefined; }
  if (record?.schemaVersion !== 1) return undefined;
  const testing = record.testing && { version: record.testing.version, junitVersion: record.testing.junitVersion,
    jacocoVersion: record.testing.jacocoVersion, testngVersion: record.testing.testngVersion,
    launcherSha256: record.testing.launcherSha256,
    ...Object.fromEntries(TESTING_FILES.map(name => [name, inside(root, record.testing[name])])) };
  const engine = { root, javaHome: inside(root, record.jdk.path), javaVersion: record.jdk.version,
    serverPath: inside(root, record.server.path), serverVersion: record.server.version,
    debugBundlePath: inside(root, record.debugger.path), ...(testing && { testing: Object.freeze(testing) }) };
  // Older engine folders have no Gradle wrapper: new Gradle projects then come without one.
  const wrapper = record.gradleWrapper?.path && inside(root, record.gradleWrapper.path);
  if (wrapper && ['gradlew', 'gradlew.bat', 'gradle-wrapper.jar'].every(name => fs.existsSync(path.join(wrapper, name)))) engine.gradleWrapper = wrapper;
  // Nor do they have the Lombok that the engine loads for projects that use it.
  const { lombok } = record, agent = lombok?.path && inside(root, lombok.path);
  if (agent && /^[\da-f]{64}$/u.test(lombok.sha256) && fs.existsSync(agent)) engine.lombok = Object.freeze({ path: agent, version: String(lombok.version), sha256: lombok.sha256 });
  for (const needed of [path.join(engine.javaHome, 'release'), engine.serverPath, engine.debugBundlePath]) {
    if (!fs.existsSync(needed)) return undefined;
  }
  return Object.freeze(engine);
}

// A damaged folder must not keep the app from starting: Java then asks for its engine as the plain extension does.
function useBundledEngine(extensionPath) {
  try { current = readBundledEngine(extensionPath); } catch { current = undefined; }
  return current;
}
const bundledEngine = () => current;

// Project Structure keeps the project SDK per window; the setting is the one for projects that chose none.
let chosenSdk = () => undefined;
function setProjectSdk(read) { chosenSdk = read || (() => undefined); }

// The JDK that runs Rocketbrain's own Java tools: the bundled one, else the JDK set up for the engine.
function toolJavaHome(vscode, started) {
  return current?.javaHome || started || vscode.workspace?.getConfiguration?.('rocketbrain.java')?.get?.('javaHome') || undefined;
}

// The JDK that runs a project's build or program when the project model does not name one: the configured project JDK first.
function projectJavaHome(vscode, started, resource) {
  return chosenSdk() || vscode.workspace?.getConfiguration?.('rocketbrain.java', resource)?.get?.('javaHome') || started || current?.javaHome || undefined;
}

module.exports = { FOLDER, MANIFEST, TESTING_FILES, readBundledEngine, useBundledEngine, bundledEngine, toolJavaHome, projectJavaHome, setProjectSdk };
