'use strict';

const path = require('node:path');
const M = require('./workbench-model');

// The kinds of run configurations: what each of them keeps, what a new one starts with and what keeps one from running.

const text = '', flag = false, list = () => [], map = () => ({});
// Kept by every kind. `steps` is the list of things to do before the launch.
const COMMON = { allowMultiple: flag, steps: list, showSettings: flag, activate: true, focus: flag,
  saveOutput: flag, outputFile: text, showStdout: flag, showStderr: flag };
const PROGRAM = { vmArgs: text, args: text, workingDirectory: text, env: map, envFiles: list, parentEnv: true,
  redirect: flag, input: text, jre: text, projectUri: text, module: text };
const MAIN = { ...PROGRAM, mainClass: text, projectName: text, shorten: text, changeClasspath: flag, classpath: list, noModulePath: flag };
// The classes and packages whose coverage is measured: all of the project when none is named.
const COVERAGE = { coverageInclude: list, coverageExclude: list };
const TESTS = { projectUri: text, module: text, testKind: 'class', className: text, methodName: text, packageName: text, vmArgs: '-ea',
  workingDirectory: '$MODULE_WORKING_DIR$', env: map, parentEnv: true, jre: text };
const build = () => [{ kind: 'build' }];

const TYPES = Object.freeze({
  application: { label: 'Application', values: { ...COMMON, ...MAIN, ...COVERAGE, steps: build } },
  'spring-boot': { label: 'Spring Boot', values: { ...COMMON, ...MAIN, ...COVERAGE, steps: build, profiles: text, profileSource: 'jvm', properties: list,
    debugOutput: flag, hideBanner: flag, noOptimization: flag } },
  junit: { label: 'JUnit', values: { ...COMMON, ...TESTS, ...COVERAGE, steps: build } },
  testng: { label: 'TestNG', values: { ...COMMON, ...TESTS, ...COVERAGE, steps: build } },
  maven: { label: 'Maven', values: { ...COMMON, command: text, workingDirectory: text, profiles: text, env: map, parentEnv: true, jre: text, vmArgs: text,
    properties: list, skipTests: flag, mavenHome: text, outputLevel: 'info', userSettings: text, localRepository: text, threads: text, multiModule: text,
    stackTraces: flag, updateSnapshots: flag, nonRecursive: flag, offline: flag, checksum: text, failPolicy: text } },
  gradle: { label: 'Gradle', values: { ...COMMON, command: text, workingDirectory: text, env: map, parentEnv: true, vmArgs: text } },
  jar: { label: 'JAR Application', values: { ...COMMON, ...PROGRAM, jar: text } },
  remote: { label: 'Remote JVM Debug', values: { ...COMMON, host: 'localhost', port: '5005', jdk: '9', projectUri: text, module: text } },
  compound: { label: 'Compound', values: { ...COMMON, configurations: list } },
  shell: { label: 'Shell Script', values: { ...COMMON, scriptKind: 'file', script: text, scriptText: text, scriptOptions: text, workingDirectory: text, env: map,
    parentEnv: true, interpreter: text, interpreterOptions: text, terminal: true } },
  // The requests of a .http file: all of them, or the one with this name (or at this place, when the name is gone).
  http: { label: 'HTTP Request', values: { ...COMMON, file: text, runType: 'all', request: text, index: text, environment: text } },
  npm: { label: 'npm', values: { ...COMMON, packageJson: text, command: 'run', scripts: text, args: text, node: text, nodeOptions: text, manager: text,
    env: map, parentEnv: true } },
  // SQL run on one data source after another: its own text or files. A target is a data source and, if chosen, a schema of it.
  'database-script': { label: 'Database Script', values: { ...COMMON, targets: list, scriptMode: 'text', scriptText: text, files: list } }
});
const CHOICES = { testKind: ['all', 'package', 'class', 'method'], shorten: ['', 'none', 'jarmanifest', 'argfile'], profileSource: ['environment', 'jvm', 'arguments'],
  outputLevel: ['debug', 'info', 'warn', 'error', 'fatal', 'disabled'], checksum: ['', 'fail', 'warn'], failPolicy: ['', 'fast', 'end', 'never'],
  jdk: ['9', '5', '1.4', '1.3'], scriptKind: ['file', 'text'], scriptMode: ['text', 'files'], runType: ['all', 'one'] };
const STEPS = new Set(['build', 'buildProject', 'buildNoCheck', 'configuration', 'browser', 'npm', 'maven', 'gradle', 'artifact', 'external']);
const TEXT_LIMIT = 32768, ROWS = 200;
const JAVA_NAME = /^(?:[\p{L}_$][\p{L}\p{N}_$]*\.)*[\p{L}_$][\p{L}\p{N}_$]*$/u;
const own = value => typeof value === 'function' ? value() : value;
const plain = value => typeof value === 'string' && value.length <= TEXT_LIMIT && !value.includes('\0');
const object = value => value && typeof value === 'object' && !Array.isArray(value);

const step = value => object(value) && STEPS.has(value.kind) ? Object.fromEntries(['kind', 'id', 'url', 'command', 'workingDirectory', 'packageJson', 'script', 'scriptArgs', 'name', 'tool']
  .filter(key => plain(value[key])).map(key => [key, value[key]])) : undefined;
const measured = value => object(value) && plain(value.name) && value.name.trim() ? { name: value.name.trim(), enabled: value.enabled !== false } : undefined;
const ROW_SHAPES = {
  steps: step,
  classpath: value => object(value) && plain(value.path) && value.path ? { path: value.path, ...(value.exclude === true && { exclude: true }) } : undefined,
  properties: value => object(value) && plain(value.key) && value.key ? { key: value.key, value: plain(value.value) ? value.value : '', enabled: value.enabled !== false } : undefined,
  envFiles: value => plain(value) && value ? value : undefined,
  files: value => plain(value) && value ? value : undefined,
  coverageInclude: measured, coverageExclude: measured,
  targets: value => object(value) && plain(value.id) && value.id ? { id: value.id, ...(plain(value.namespace) && value.namespace && { namespace: value.namespace }) } : undefined,
  configurations: value => plain(value) && value ? value : undefined
};
function environment(value) {
  const env = {};
  if (object(value)) for (const [name, item] of Object.entries(value).slice(0, ROWS)) {
    if (name && !/[=\0\r\n]/u.test(name) && !['__proto__', 'constructor', 'prototype'].includes(name) && plain(item)) env[name] = item;
  }
  return env;
}

const known = type => Object.hasOwn(TYPES, type);
const defaults = type => Object.fromEntries(Object.entries(TYPES[type].values).map(([key, value]) => [key, own(value)]));
// What was read from a file, the storage or the dialog, with everything a kind does not keep left out.
function shape(type, input) {
  const values = defaults(type);
  if (!object(input)) return values;
  for (const [key, usual] of Object.entries(values)) {
    const value = input[key];
    if (value === undefined || value === null) continue;
    if (key === 'env') values.env = environment(value);
    else if (Array.isArray(usual)) { if (Array.isArray(value)) values[key] = value.slice(0, ROWS).map(ROW_SHAPES[key]).filter(Boolean); }
    else if (typeof usual === 'boolean') { if (typeof value === 'boolean') values[key] = value; }
    else if (plain(value) && (!CHOICES[key] || CHOICES[key].includes(value))) values[key] = value;
  }
  return values;
}

const validName = value => typeof value === 'string' && Boolean(value.trim()) && value.length <= 120 && !/[\0\r\n]/u.test(value);

// A command line as it is typed, and back. Macros stay in one piece.
const split = value => {
  try { return M.splitArguments(String(value ?? '')); }
  catch (error) { throw M.fail(error.message); }
};
const join = values => (values || []).map(value => !value || /[\s"']|\\\\/u.test(value) ? `"${value.replace(/(["\\])/gu, '\\$1')}"` : value).join(' ');

// `known`: the projects, the configurations and the files that exist. Text that names a macro is told only when it runs.
function problem(type, name, values, { projects = [], configurations = [], exists = () => true } = {}) {
  const macro = value => /\$[A-Za-z_/]\w*(?:\([^)]*\))?\$/u.test(value);
  const missing = value => Boolean(value) && !macro(value) && !exists(value);
  if (!validName(name)) return 'Enter a name.';
  const project = projects.find(item => item.uri === values.projectUri);
  for (const key of ['args', 'vmArgs', 'command', 'scriptOptions', 'interpreterOptions', 'nodeOptions']) {
    if (typeof values[key] === 'string') try { split(values[key]); } catch (error) { return error.message; }
  }
  if (values.redirect && !values.input) return 'Choose the file the program reads its input from.';
  if (values.saveOutput && !values.outputFile) return 'Choose the file for the console output.';
  if (values.workingDirectory && missing(values.workingDirectory)) return `There is no folder ${values.workingDirectory}.`;
  if (values.jre && missing(values.jre)) return `There is no JDK in ${values.jre}.`;
  if (type === 'application' || type === 'spring-boot') {
    if (!values.mainClass) return 'Choose a main class.';
    if (!JAVA_NAME.test(values.mainClass)) return `${values.mainClass} is no class name.`;
    if (!project) return 'Choose a module.';
    return project.buildOnly ? `The module ${project.name} has no Java sources.` : '';
  }
  if (type === 'junit' || type === 'testng') {
    if (!project) return 'Choose a module.';
    if (values.testKind === 'package' && !JAVA_NAME.test(values.packageName)) return 'Enter a package.';
    if (['class', 'method'].includes(values.testKind) && !JAVA_NAME.test(values.className)) return 'Choose a test class.';
    if (values.testKind === 'method' && !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(values.methodName)) return 'Choose a test method.';
    return '';
  }
  if (type === 'maven' || type === 'gradle') return values.workingDirectory ? '' : type === 'maven' ? 'Choose a working directory.' : 'Choose a Gradle project.';
  if (type === 'jar') return !values.jar ? 'Choose a JAR file.' : missing(values.jar) ? `There is no file ${values.jar}.` : '';
  if (type === 'remote') return !values.host.trim() ? 'Enter a host.' : /^\d{1,5}$/u.test(values.port) && Number(values.port) > 0 && Number(values.port) < 65536 ? '' : 'Enter a port from 1 to 65535.';
  if (type === 'compound') return values.configurations.some(id => configurations.some(row => row.id === id)) ? '' : 'Add a configuration to run.';
  if (type === 'shell') return values.scriptKind === 'text' ? values.scriptText.trim() ? '' : 'Enter the script.'
    : !values.script ? 'Choose a script.' : missing(values.script) ? `There is no file ${values.script}.` : '';
  if (type === 'http') return !values.file ? 'Choose a file with requests.' : missing(values.file) ? `There is no file ${values.file}.` : values.runType === 'one' && !values.request ? 'Choose a request.' : '';
  if (type === 'npm') return !values.packageJson ? 'Choose a package.json file.' : missing(values.packageJson) ? `There is no file ${values.packageJson}.`
    : ['run', 'run-script'].includes(values.command) && !values.scripts.trim() ? 'Choose a script.' : '';
  if (type === 'database-script') {
    const files = values.scriptMode === 'files', gone = files && values.files.find(missing);
    if (files ? !values.files.length : !values.scriptText.trim()) return 'There is no SQL to run.';
    if (gone) return `There is no file ${gone}.`;
    return values.targets.length ? '' : 'Choose a data source to run the SQL on.';
  }
  return '';
}

// IntelliJ IDEA and DataGrip each have configurations of their own. A compound is there where something is that it starts, and an empty one in both.
const DATABASE = new Set(['database-script']);
function inMode(row, mode, get, seen = new Set()) {
  if (row.type !== 'compound') return DATABASE.has(row.type) === (mode !== 'intellij');
  seen.add(row.id);
  const members = (row.values?.configurations ?? []).filter(id => !seen.has(id)).map(get).filter(Boolean);
  return !members.length || members.some(member => inMode(member, mode, get, seen));
}

// The text of an .env file.
function envFile(source) {
  const env = {};
  for (const line of String(source).split(/\r?\n/u)) {
    const found = /^\s*(?:export\s+)?([A-Za-z_][\w.-]*)\s*=\s*(.*)$/u.exec(line);
    if (!found) continue;
    const quoted = /^(["'])(.*)\1\s*(?:#.*)?$/u.exec(found[2]);
    env[found[1]] = quoted ? quoted[1] === '"' ? quoted[2].replace(/\\([nrt"\\$])/gu, (_all, key) => ({ n: '\n', r: '\r', t: '\t' })[key] ?? key) : quoted[2]
      : found[2].replace(/\s+#.*$/u, '').trim();
  }
  return environment(env);
}

const inside = (root, file) => { const relative = path.relative(root, file); return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative); };

module.exports = { TYPES, STEPS, JAVA_NAME, known, defaults, shape, validName, split, join, problem, environment, envFile, inMode, inside };
