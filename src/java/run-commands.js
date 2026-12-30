'use strict';

const fs = require('node:fs');
const path = require('node:path');
const yauzl = require('yauzl');
const { split } = require('./run-configuration-model');

// The command lines of the configurations that are no Java programs of the project: Maven, Gradle, npm and shell scripts.

const windows = process.platform === 'win32', exe = windows ? '.exe' : '';
const isFile = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
const text = (charset = 'UTF-8') => ['stdout', 'stderr'].flatMap(name => [`-D${name}.encoding=${charset}`, `-Dsun.${name}.encoding=${charset}`]);
const JAVA_OPTIONS = ['JAVA_TOOL_OPTIONS', 'JDK_JAVA_OPTIONS', '_JAVA_OPTIONS'];

function onPath(names, env = process.env) {
  for (const folder of String(env.PATH ?? env.Path ?? '').split(path.delimiter)) {
    for (const name of names) if (folder && path.isAbsolute(folder) && isFile(path.join(folder, name))) return path.join(folder, name);
  }
  return undefined;
}
// One line for cmd.exe, which takes quotation marks as they are.
function batch(file, args) {
  const quote = value => /[\s"&|<>^()%!]/u.test(value) || !value ? `"${value.replaceAll('"', '""')}"` : value;
  return { args: [process.env.ComSpec || 'cmd.exe', '/d', '/s', '/c', `"${[file, ...args].map(quote).join(' ')}"`], options: { whole: true } };
}
const script = (file, args) => windows ? batch(file, args) : { args: ['/bin/sh', file, ...args] };
const one = (folder, shape) => { const found = fs.existsSync(folder) ? fs.readdirSync(folder).filter(name => shape.test(name)) : []; return found.length === 1 ? path.join(folder, found[0]) : undefined; };

function mavenLine(home, root, java, args) {
  const launcher = one(path.join(home, 'boot'), /^plexus-classworlds-[\d.]+\.jar$/u), configuration = path.join(home, 'bin', 'm2.conf');
  if (!launcher || !isFile(configuration)) throw Error(`${home} is no Maven home folder.`);
  return { args: [java, ...args.vm, `-Dmaven.home=${home}`, `-Dclassworlds.conf=${configuration}`, `-Dmaven.multiModuleProjectDirectory=${args.multiModule || root}`,
    '-cp', launcher, 'org.codehaus.plexus.classworlds.launcher.Launcher', ...args.rest] };
}
// What the fields of a Maven configuration mean on the command line.
function mavenOptions(values) {
  const flags = [], add = (on, ...parts) => { if (on) flags.push(...parts); };
  add(values.offline, '--offline'); add(values.nonRecursive, '--non-recursive'); add(values.stackTraces, '--errors'); add(values.updateSnapshots, '--update-snapshots');
  add(values.outputLevel === 'debug', '--debug'); add(['error', 'fatal', 'disabled'].includes(values.outputLevel), '--quiet'); add(values.outputLevel === 'warn', '--quiet');
  add(values.checksum === 'fail', '--strict-checksums'); add(values.checksum === 'warn', '--lax-checksums');
  add(values.failPolicy === 'fast', '--fail-fast'); add(values.failPolicy === 'end', '--fail-at-end'); add(values.failPolicy === 'never', '--fail-never');
  add(values.threads?.trim(), '-T', values.threads?.trim()); add(values.userSettings, '--settings', values.userSettings); add(values.localRepository, `-Dmaven.repo.local=${values.localRepository}`);
  add(values.skipTests, '-DskipTests=true');
  for (const { key, value } of values.properties ?? []) flags.push(`-D${key}=${value}`);
  const profiles = (values.profiles ?? '').split(/[\s,]+/u).filter(Boolean).map(name => name.replace(/^-/u, '!'));
  add(profiles.length, '-P', profiles.join(','));
  return flags;
}
// The project's wrapper comes first, as IntelliJ IDEA has it, then the Maven of the settings and the one on the PATH.
function maven(values, { javaHome, mavenHome, wrapper = true, env = process.env, encoding }) {
  const root = values.workingDirectory, java = path.join(javaHome, 'bin', `java${exe}`);
  const rest = ['--batch-mode', '--no-transfer-progress', ...mavenOptions(values), ...split(values.command)], vm = [...text(encoding), ...split(values.vmArgs)], args = { vm, rest, multiModule: values.multiModule };
  if (values.mavenHome) return mavenLine(values.mavenHome, root, java, args);
  let folder = root;
  for (; wrapper; folder = path.dirname(folder)) {
    const jar = path.join(folder, '.mvn', 'wrapper', 'maven-wrapper.jar'), file = path.join(folder, windows ? 'mvnw.cmd' : 'mvnw');
    if (isFile(jar)) return { args: [java, ...vm, `-Dmaven.multiModuleProjectDirectory=${args.multiModule || folder}`, '-cp', jar, 'org.apache.maven.wrapper.MavenWrapperMain', ...rest] };
    if (isFile(file)) return { ...script(file, rest), env: { MAVEN_OPTS: vm.join(' ') } };
    if (folder === path.dirname(folder) || fs.existsSync(path.join(folder, '.git'))) break;
  }
  if (mavenHome) return mavenLine(mavenHome, root, java, args);
  const found = onPath([windows ? 'mvn.cmd' : 'mvn'], env);
  if (found) return mavenLine(path.dirname(path.dirname(fs.realpathSync(found))), root, java, args);
  throw Error('There is no Maven to run: set its home folder in the configuration or in Settings, or add the Maven wrapper to the project.');
}
function gradle(values, { javaHome, gradleHome, env = process.env, encoding }) {
  const root = values.workingDirectory, java = path.join(javaHome, 'bin', `java${exe}`), rest = ['--console=plain', ...(values.vmArgs?.trim() ? [`-Dorg.gradle.jvmargs=${values.vmArgs.trim()}`] : []), ...split(values.command)];
  for (let folder = root; ; folder = path.dirname(folder)) {
    const jar = path.join(folder, 'gradle', 'wrapper', 'gradle-wrapper.jar');
    if (isFile(jar)) return { args: [java, ...text(encoding), '-cp', jar, 'org.gradle.wrapper.GradleWrapperMain', ...(folder === root ? [] : ['-p', root]), ...rest], cwd: folder };
    if (folder === path.dirname(folder) || fs.existsSync(path.join(folder, '.git'))) break;
  }
  const found = gradleHome ? undefined : onPath([windows ? 'gradle.bat' : 'gradle'], env), home = gradleHome || found && path.dirname(path.dirname(fs.realpathSync(found)));
  const launcher = home && one(path.join(home, 'lib'), /^gradle-launcher-[\d.]+\.jar$/u);
  if (!launcher) throw Error('There is no Gradle to run: add the Gradle wrapper to the project, or set the Gradle home folder in Settings.');
  return { args: [java, ...text(encoding), '-cp', launcher, 'org.gradle.launcher.GradleMain', ...rest] };
}
const javaEnvironment = javaHome => ({ JAVA_HOME: javaHome, ...Object.fromEntries(JAVA_OPTIONS.map(name => [name, null])) });

const MANAGERS = { npm: ['npm/bin/npm-cli.js'], yarn: ['yarn/bin/yarn.js', 'corepack/dist/yarn.js'], pnpm: ['pnpm/bin/pnpm.cjs', 'corepack/dist/pnpm.js'] };
const nodeProgram = (chosen, env = process.env) => chosen || onPath([`node${exe}`], env);
// The package manager of package.json, found beside the Node.js that runs it.
function packageManager(values, node) {
  if (values.manager) {
    if (isFile(values.manager)) return values.manager;
    for (const rows of Object.values(MANAGERS)) for (const row of rows) { const file = path.join(values.manager, row.slice(row.indexOf('/') + 1)); if (isFile(file)) return file; }
    throw Error(`${values.manager} is no package manager.`);
  }
  let name = 'npm';
  try { name = /^(npm|yarn|pnpm)@/u.exec(JSON.parse(fs.readFileSync(values.packageJson, 'utf8')).packageManager ?? '')?.[1] ?? 'npm'; } catch { /* Told by the manager itself. */ }
  const folder = path.dirname(fs.realpathSync(node));
  for (const base of [path.join(folder, 'node_modules'), path.join(folder, '..', 'lib', 'node_modules')]) for (const row of MANAGERS[name]) if (isFile(path.join(base, row))) return path.join(base, row);
  const found = onPath(windows ? [`${name}.cmd`, `${name}.exe`] : [name]);
  if (found) return found;
  throw Error(`There is no ${name} beside ${node}.`);
}
function npm(values, { env = process.env } = {}) {
  const node = nodeProgram(values.node, env);
  if (!node || !isFile(node)) throw Error('There is no Node.js to run: choose its program in the configuration, or put it on the PATH.');
  const manager = packageManager(values, node), scripts = values.scripts.split(/\s+/u).filter(Boolean), args = split(values.args);
  const line = [values.command, ...(['run', 'run-script'].includes(values.command) ? scripts : []), ...(args.length ? ['--', ...args] : [])];
  const folder = path.dirname(values.packageJson), separator = path.delimiter;
  const program = /\.(?:c|m)?js$/iu.test(manager) ? { args: [node, ...split(values.nodeOptions), manager, ...line] } : script(manager, line);
  return { ...program, cwd: folder, env: { PATH: [path.dirname(node), env.PATH ?? env.Path].filter(Boolean).join(separator) } };
}

const shellProgram = () => windows ? 'powershell.exe' : process.env.SHELL || '/bin/sh';
// A script file in its interpreter, or text given to it.
function shell(values) {
  const interpreter = values.interpreter || shellProgram(), options = split(values.interpreterOptions), kind = path.basename(interpreter).replace(/\.exe$/iu, '').toLowerCase();
  if (values.scriptKind === 'file') {
    const rest = [values.script, ...split(values.scriptOptions)];
    return { args: kind === 'cmd' ? [interpreter, ...options, '/c', ...rest] : ['powershell', 'pwsh'].includes(kind) ? [interpreter, ...options, '-File', ...rest] : [interpreter, ...options, ...rest] };
  }
  return { args: [interpreter, ...options, kind === 'cmd' ? '/c' : ['powershell', 'pwsh'].includes(kind) ? '-Command' : '-c', values.scriptText] };
}

// The class that `java -jar` starts, told by the manifest of the file.
const jarMain = file => new Promise((resolve, reject) => yauzl.open(file, { lazyEntries: true }, (error, archive) => {
  if (error) { reject(error); return; }
  const end = (value, failed) => { archive.close(); if (failed) reject(failed); else resolve(value); };
  archive.on('error', failed => end(undefined, failed)); archive.on('end', () => end());
  archive.on('entry', entry => {
    if (entry.fileName !== 'META-INF/MANIFEST.MF' || entry.uncompressedSize > 1024 * 1024) { archive.readEntry(); return; }
    archive.openReadStream(entry, (failed, stream) => {
      if (failed) { end(undefined, failed); return; }
      const parts = [];
      stream.on('data', part => parts.push(part)); stream.on('error', bad => end(undefined, bad));
      stream.on('end', () => end(/^Main-Class:\s*(\S+)/imu.exec(Buffer.concat(parts).toString('utf8').replace(/\r?\n /gu, ''))?.[1]));
    });
  });
  archive.readEntry();
}));

module.exports = { batch, gradle, jarMain, javaEnvironment, maven, mavenOptions, nodeProgram, npm, onPath, shell, shellProgram };
