'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JDT_VERSION, inspectJavaHome, inspectServerPath } = require('./runtime');
const { BREAKPOINT_ACTIONS_BUILD, BREAKPOINT_ACTIONS_FILE, resolveDebugBundle } = require('./debug-runtime');
const { bundledEngine } = require('./bundled-engine');
const COMPLETE_FILE = '.rocketbrain-install-complete';
// The oldest JDK whose projects JDT LS still compiles.
const OLDEST_PROJECT_JDK = 8;

function completedManagedRuntime(target, folder, key, value) {
  if (fs.existsSync(path.join(folder, COMPLETE_FILE))) return true;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(target, 'rocketbrain-java-runtime.json'), 'utf8'));
    const equal = (left, right) => process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
    return path.isAbsolute(manifest[key] || '') && equal(path.resolve(manifest[key]), path.resolve(value));
  } catch { return false; }
}

function desktopJavaHome(value, platform = process.platform) {
  const jdk = inspectJavaHome(value, platform);
  const executable = name => path.join(jdk.javaHome, 'bin', name + (platform === 'win32' ? '.exe' : ''));
  if (!['javac', 'jar'].every(name => fs.statSync(executable(name), { throwIfNoEntry: false })?.isFile())) {
    throw Error('Select a full JDK with javac and jar. The JDK runs editor services and builds the debugger.');
  }
  return { path: jdk.javaHome, version: jdk.version };
}

// A JDK for projects: any independent JDK from Java 8 on, also one that is too old to run the engine.
function projectJdk(value, platform = process.platform) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw Error('Choose the home folder of a JDK.');
  const home = fs.realpathSync(value);
  let release = '';
  try { release = fs.readFileSync(path.join(home, 'release'), 'utf8'); } catch { /* Reported below. */ }
  const version = /(?:^|\n)JAVA_VERSION="([^"]+)"/.exec(release)?.[1];
  const major = Number(/^(?:1\.)?(\d+)/.exec(version || '')?.[1]);
  const executable = name => path.join(home, 'bin', name + (platform === 'win32' ? '.exe' : ''));
  if (!(major >= OLDEST_PROJECT_JDK) || !['java', 'javac'].every(name => fs.statSync(executable(name), { throwIfNoEntry: false })?.isFile())) {
    throw Error('The selected folder is not the home of a JDK 8 or later.');
  }
  if (/JetBrains/i.test(release) || /(?:^|[\\/])JetBrains(?:[\\/]|$)|(?:^|[\\/])jbr(?:[\\/]|$)/i.test(home)) {
    throw Error('Choose an independent JDK. The runtime of an installed IDE is not used.');
  }
  return { path: home, version, major };
}

const runtimeName = major => major === 8 ? 'JavaSE-1.8' : `JavaSE-${major}`;

// What JDT LS is told about the JDKs on this computer: the configured ones, the project JDK as the default, and the
// detected ones for the versions nobody configured, so a project that asks for Java 17 gets an installed JDK 17.
function projectRuntimes({ configured = [], chosen, detected = [] }) {
  if (!Array.isArray(configured)) return configured;
  const runtimes = configured.map(item => ({ ...item }));
  const add = (jdk, isDefault) => {
    const name = runtimeName(jdk.major), listed = runtimes.find(item => item?.name === name);
    if (!listed) runtimes.push({ name, path: jdk.path, ...(isDefault && { default: true }) });
    else if (isDefault) Object.assign(listed, { path: jdk.path, default: true });
  };
  if (chosen) {
    for (const item of runtimes) if (item) delete item.default;
    add(chosen, true);
  }
  for (const jdk of detected) add(jdk, false);
  if (!runtimes.some(item => item?.default)) {
    const first = runtimes.find(item => item?.name === runtimeName(detected[0]?.major)) || runtimes[0];
    if (first) first.default = true;
  }
  return runtimes;
}

function childDirectories(folder) {
  if (!path.isAbsolute(folder || '')) return [];
  try {
    return fs.readdirSync(folder, { withFileTypes: true })
      .filter(entry => entry.isDirectory() || entry.isSymbolicLink())
      .map(entry => entry.name)
      .sort((left, right) => right.localeCompare(left, 'en', { numeric: true }))
      .map(name => path.join(folder, name));
  } catch {
    return [];
  }
}

// Every compatible JDK found in the usual install places, in the order the engine prefers them.
function discoverDesktopJdks(target, { env = process.env, platform = process.platform, home = os.homedir(), limit = 20, inspect = desktopJavaHome } = {}) {
  const macHome = root => platform === 'darwin' ? path.join(root, 'Contents', 'Home') : root;
  const managed = childDirectories(target).filter(folder => path.basename(folder).startsWith('temurin-'));
  const vendors = ['Eclipse Adoptium', 'Microsoft', 'Java', 'Amazon Corretto', 'BellSoft', 'Zulu', 'IBM', 'OpenJDK'];
  const programs = [env.ProgramFiles, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter(Boolean);
  const system = platform === 'win32' ? programs.flatMap(folder => vendors.map(vendor => path.join(folder, vendor))) :
    platform === 'darwin' ? ['/Library/Java/JavaVirtualMachines', path.join(home, 'Library/Java/JavaVirtualMachines')] : ['/usr/lib/jvm'];
  const fileName = platform === 'win32' ? 'java.exe' : 'java';
  const pathHomes = (env.PATH || '').split(path.delimiter).flatMap(raw => {
    const bin = raw.replace(/^"|"$/g, '');
    if (!path.isAbsolute(bin)) return [];
    try { return [path.dirname(path.dirname(fs.realpathSync(path.join(bin, fileName))))]; }
    catch { return []; }
  });
  const localHomes = [path.join(home, '.jdks'), path.join(home, '.sdkman', 'candidates', 'java')];
  const managedHomes = managed.flatMap(folder => childDirectories(folder)
    .filter(candidate => completedManagedRuntime(target, folder, 'javaHome', macHome(candidate))));
  const candidates = [...managedHomes.map(macHome), env.JDK_HOME, env.JAVA_HOME, ...pathHomes,
    ...localHomes.flatMap(childDirectories), ...system.flatMap(childDirectories).map(macHome)];
  const found = [];
  const same = (left, right) => platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
  for (const candidate of new Set(candidates)) {
    if (found.length >= limit) break;
    if (!path.isAbsolute(candidate || '')) continue;
    let jdk;
    try { jdk = inspect(candidate, platform); } catch { continue; /* Try the next installation. */ }
    if (!found.some(item => same(path.resolve(item.path), path.resolve(jdk.path)))) found.push(jdk);
  }
  return found;
}

function discoverDesktopJdk(target, options = {}) {
  return discoverDesktopJdks(target, { ...options, limit: 1 })[0];
}

// Every JDK that a project can use, in the same places and order.
const discoverProjectJdks = (target, options = {}) => discoverDesktopJdks(target, { ...options, inspect: projectJdk });

// The names IntelliJ IDEA gives common JDK builds in its SDK lists, from the release file's IMPLEMENTOR.
const JDK_VENDOR_NAMES = new Map([['eclipse adoptium', 'Eclipse Temurin'], ['oracle corporation', 'Oracle OpenJDK'],
  ['microsoft', 'Microsoft OpenJDK'], ['amazon.com inc.', 'Amazon Corretto'], ['bellsoft', 'BellSoft Liberica'],
  ['azul systems, inc.', 'Azul Zulu'], ['ibm corporation', 'IBM Semeru'], ['international business machines corporation', 'IBM Semeru'],
  ['graalvm community', 'GraalVM Community Edition'], ['sap se', 'SAP SapMachine'], ['eclipse foundation', 'Eclipse OpenJ9']]);

// "25 Eclipse Temurin 25.0.1": the feature version, the vendor and the full version, as the original's SDK popup lists a JDK.
function desktopJdkLabel(jdk) {
  let vendor = '';
  try {
    const release = fs.readFileSync(path.join(jdk.path, 'release'), 'utf8');
    vendor = /(?:^|\n)IMPLEMENTOR="([^"\n]{1,80})"/.exec(release)?.[1] || '';
  } catch { /* The version alone still names it. */ }
  const name = JDK_VENDOR_NAMES.get(vendor.toLowerCase()) || vendor || 'JDK';
  const version = String(jdk.version || '');
  return [/^(?:1\.)?(\d+)/.exec(version)?.[1], name, version].filter(Boolean).join(' ');
}

function inspectDesktopRuntime(config, target, detectJdk = () => discoverDesktopJdk(target)) {
  // The engine inside the app needs nothing from the user. A language server someone chose by hand still comes first.
  const bundled = bundledEngine();
  if (bundled && !handPickedServer(config, target)) {
    return { jdk: { path: bundled.javaHome, version: bundled.javaVersion }, configuredJdk: undefined, configuredServer: undefined,
      serverPath: bundled.serverPath, debugBundlePath: bundled.debugBundlePath, problems: [], bundled: true };
  }
  const configuredJdk = config.get('javaHome');
  const configuredServer = config.get('serverPath');
  const debugBundlePath = config.get('debugBundlePath');
  const expected = path.join(target, `jdtls-${JDT_VERSION}`);
  const problems = [];
  let jdk, serverPath;
  if (configuredJdk) {
    try { jdk = desktopJavaHome(configuredJdk); }
    catch (error) { problems.push(`JDK: ${error.message}`); }
  } else {
    jdk = detectJdk();
  }
  if (configuredServer || fs.existsSync(expected)) {
    if (!configuredServer && !completedManagedRuntime(target, expected, 'serverPath', expected)) {
      problems.push('Java language engine: The installation is incomplete.');
    } else {
      try { serverPath = inspectServerPath(configuredServer || expected).serverPath; }
      catch (error) { problems.push(`Java language engine: ${error.message}`); }
    }
  }
  return { jdk, configuredJdk, configuredServer, serverPath, debugBundlePath, problems };
}

// Earlier versions wrote the paths of their own downloads into the settings. Those give way to the engine inside the app.
function handPickedServer(config, target) {
  const value = config.get('serverPath');
  if (!value) return false;
  if (!path.isAbsolute(value)) return true;
  const relative = path.relative(path.resolve(target), path.resolve(value));
  return relative.startsWith('..') || path.isAbsolute(relative);
}

async function updateManagedDebugger(target, { javaHome, serverPath, debugBundlePath }, log) {
  const folder = path.join(target, 'java-debug');
  if (!fs.existsSync(folder)) return debugBundlePath;
  const selected = resolveDebugBundle(debugBundlePath, serverPath);
  if (!selected || selected.build === BREAKPOINT_ACTIONS_BUILD || path.dirname(selected.path) !== fs.realpathSync(folder)) {
    return debugBundlePath;
  }
  try {
    const latest = path.join(folder, BREAKPOINT_ACTIONS_FILE);
    if (fs.existsSync(latest)) return resolveDebugBundle(latest).path;
    const { provisionDebugger } = require('../../scripts/java-debug-provision');
    return (await provisionDebugger(folder, log, { javaHome, serverPath })).debugBundlePath;
  } catch (error) {
    log(`Managed Java debugger upgrade: ${error.message}`);
    return selected.path;
  }
}

module.exports = { projectJdk, projectRuntimes, discoverProjectJdks, desktopJavaHome, desktopJdkLabel, discoverDesktopJdk, discoverDesktopJdks, inspectDesktopRuntime, updateManagedDebugger };
