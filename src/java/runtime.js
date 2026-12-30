'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {resolveNullChecks}=require('./null-checks');
const crypto = require('node:crypto');
const { resolveDebugBundle } = require('./debug-runtime');
const { lombokAgent } = require('./annotation-processing');

const JDT_VERSION = '1.63.0';

function absoluteDirectory(value, label) {
  if (typeof value !== 'string' || !value.trim() || !path.isAbsolute(value)) throw new Error(`${label} must be an explicit absolute directory.`);
  const resolved = fs.realpathSync(value);
  if (!fs.statSync(resolved).isDirectory()) throw new Error(`${label} is not a directory.`);
  return resolved;
}

function jdtLaunchArguments({ launcher, configuration, data, javaAgent, vmOptions = [] }) {
  if (!Array.isArray(vmOptions)) throw Error('JDT VM options must be a validated list.');
  return ['-Declipse.application=org.eclipse.jdt.ls.core.id1', '-Dosgi.bundles.defaultStartLevel=4',
    '-Declipse.product=org.eclipse.jdt.ls.core.product', '-Dlog.level=WARNING',
    // The engine's own project files stay in its data folder instead of the user's project.
    '-Djava.import.generatesMetadataFilesAtProjectRoot=false',
    // The engine compares its saved index with the files by date when it starts. Without this it writes the index only when the next change
    // arrives: what was changed last is missing in it, though its date is the newer one.
    '-Djdt.core.indexManager.notifyIdleWait=-1',
    ...(!vmOptions.some(option => /^-Xmx/u.test(option)) ? ['-Xmx1G'] : []), ...vmOptions,
    '--add-modules=ALL-SYSTEM', '--add-opens', 'java.base/java.util=ALL-UNNAMED',
    '--add-opens', 'java.base/java.lang=ALL-UNNAMED', ...(javaAgent ? ['-javaagent:' + javaAgent] : []),
    '-jar', launcher, '-configuration', configuration, '-data', data];
}

/** Whether an index is about source files: the name of the first one stands right behind its version. */
function isOfSources(file) {
  let handle; try { handle = fs.openSync(file); const start = Buffer.alloc(1024), size = fs.readSync(handle, start, 0, start.length, 0); return /^[\s\S]{0,4}INDEX VERSION [\d.+]+[^.|]{1,300}\.java/u.test(start.toString('utf8', 0, size)); } catch { return false; } finally { if (handle !== undefined) fs.closeSync(handle); }
}

/**
 * Indexes that the engine should not trust get an old date, and it reads their files again: all of them once, as those written before the
 * setting above may be older than their date says, and those of source files whenever the engine wasn't closed properly. It then misses the
 * files that were made in the meantime. The engine leaves a ".snap" file when it had no time to save.
 */
function doubtOldIndexes(data) {
  const plugins = path.join(data, '.metadata', '.plugins'), folder = path.join(plugins, 'org.eclipse.jdt.core'), done = path.join(data, '.rocketbrain-index-dates');
  const namesIn = place => { try { return fs.readdirSync(place); } catch { return []; } }, isFirst = !fs.existsSync(done);
  if (!isFirst && !namesIn(path.join(plugins, 'org.eclipse.core.resources')).some(name => /^\d+\.snap$/u.test(name))) return 0;
  const indexes = namesIn(folder).filter(name => /^\d+\.index$/u.test(name) && (isFirst || isOfSources(path.join(folder, name)))), long = new Date('2000-01-01T00:00:00Z');
  try {
    for (const name of indexes) fs.utimesSync(path.join(folder, name), long, long);
    fs.writeFileSync(done, '1\n');
  } catch { /* An index that is in use keeps its date. */ }
  return indexes.length;
}

/**
 * Every version of the engine makes an index of its own, about 100 MB for a small project. Those that were not used for two weeks are
 * taken away once the engine runs; the one in use says so with the date of a file and always stays.
 */
async function dropOldIndexes(storagePath, identity, { now = Date.now(), days = 14 } = {}) {
  const dropped = [], when = async file => { try { return (await fs.promises.stat(file)).mtimeMs; } catch { return 0; } }, workspaces = path.join(storagePath, 'workspaces'), used = name => path.join(workspaces, name, '.rocketbrain-used');
  await fs.promises.writeFile(used(identity), '1\n').catch(() => {});
  for (const kind of ['workspaces', 'configuration']) {
    const folder = path.join(storagePath, kind); let items; try { items = await fs.promises.readdir(folder, { withFileTypes: true }); } catch { continue; }
    for (const item of items) {
      if (!item.isDirectory() || item.name === identity || !/^[\da-f]{20}$/u.test(item.name)) continue;
      const last = Math.max(...await Promise.all([used(item.name), path.join(workspaces, item.name, '.metadata', '.log'), path.join(workspaces, item.name), path.join(folder, item.name)].map(when))); if (now - last < days * 86400000) continue;
      try { await fs.promises.rm(path.join(folder, item.name), { recursive: true, force: true }); dropped.push(`${kind}/${item.name}`); } catch { /* What is in use is tried again another time. */ }
    }
  }
  return dropped;
}

// The engine writes this file each time that it saves its projects.
const BUILD_MARK = '.rocketbrain-build', SAVED = path.join('.metadata', '.plugins', 'org.eclipse.core.resources', '.safetable', 'org.eclipse.core.resources');
/** When the engine saved last what it knows of the projects, or undefined. */
const savedAt = data => fs.statSync(path.join(data, SAVED), { throwIfNoEntry: false })?.mtimeMs;
/**
 * What the classes and the projects in a data folder were made with: { agent, gradle }, the checksum of the Lombok that ran as an agent or
 * 'none', and whether the processors of Gradle projects ran. The engine doesn't see either of them change: classes that were compiled without
 * Lombok stay as they are, and a Gradle project keeps the class path that it was imported with. A folder from before this file had neither.
 * isRebuilt: everything was compiled anew in data that was made another way. An engine that ended before it could save has forgotten that build
 * and finds the problems of the one before it. Then the agent is 'unsaved'.
 */
function readBuildMark(data) {
  try {
    const file = path.join(data, BUILD_MARK), { agent, gradle, isRebuilt } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { agent: isRebuilt && savedAt(data) < fs.statSync(file).mtimeMs ? 'unsaved' : String(agent), gradle: gradle === true };
  } catch { return { agent: 'none', gradle: false }; }
}
/** The date counts, so a mark that says the same already stays as it is. */
function writeBuildMark(data, mark) {
  const file = path.join(data, BUILD_MARK), text = JSON.stringify(mark) + '\n';
  try { if (fs.readFileSync(file, 'utf8') === text) return; } catch { /* There is none. */ }
  try { fs.writeFileSync(file, text); } catch { /* The next start builds once more. */ }
}

function inspectJavaHome(value, platform = process.platform) {
  const javaHome = absoluteDirectory(value, 'Java engine JDK');
  const release = fs.readFileSync(path.join(javaHome, 'release'), 'utf8');
  if (/JetBrains/i.test(release) || /(?:^|[\\/])JetBrains(?:[\\/]|$)|(?:^|[\\/])jbr(?:[\\/]|$)/i.test(javaHome)) throw new Error('Use an independent general-purpose JDK. Installed IDE JetBrains Runtime is not used by Rocketbrain.');
  const version = /(?:^|\n)JAVA_VERSION="((\d+)[^"]*)"/.exec(release);
  if (!version || Number(version[2]) < 25) throw new Error('Rocketbrain Java requires an independent JDK 25 or newer to run JDT LS. Project JDKs can differ.');
  const command = path.join(javaHome, 'bin', platform === 'win32' ? 'java.exe' : 'java');
  if (!fs.statSync(command, { throwIfNoEntry: false })?.isFile()) throw new Error(`Java executable was not found in ${javaHome}.`);
  return {javaHome, release, command, version: version[1]};
}

function inspectServerPath(value, platform = process.platform, arch = process.arch) {
  const serverPath = absoluteDirectory(value, 'Eclipse JDT LS directory');
  const plugins = path.join(serverPath, 'plugins');
  const launchers = fs.readdirSync(plugins).filter(name => /^org\.eclipse\.equinox\.launcher_[^/]+\.jar$/.test(name));
  if (launchers.length !== 1) throw new Error('JDT LS must contain exactly one Equinox launcher JAR. Select an extracted official JDT LS distribution.');
  const configName = platform === 'win32' ? 'config_win' : (platform === 'darwin' ? 'config_mac' : 'config_linux') + (arch === 'arm64' ? '_arm' : '');
  const template = path.join(serverPath, configName);
  if (!fs.existsSync(path.join(template, 'config.ini'))) throw new Error(`JDT LS configuration ${configName} is missing.`);
  return {serverPath, plugins, launcher: launchers[0], configName, template};
}

/**
 * `lombok`: { override, bundled, places } where the project uses it (lombokAgent). A jar that can't be loaded doesn't keep the engine from
 * starting: annotationProcessing.lombokProblem says why then. `hasGradle`: false when no build file of Gradle was found.
 * `made` in the answer: what the data will be made with, see readBuildMark, whether it was made another way and needs a build of everything
 * (isStale), and whether an engine with this agent has compiled everything in it before (isProven).
 */
function resolveLaunch(options) {
  const platform = options.platform || process.platform;
  const arch = options.arch || process.arch;
  const {javaHome, release, command} = inspectJavaHome(options.javaHome, platform);
  const {serverPath, plugins, launcher, configName, template} = inspectServerPath(options.serverPath, platform, arch);
  if (!path.isAbsolute(options.storagePath || '')) throw new Error('Java storagePath must be absolute.');
  const gradleAnnotationProcessing = options.gradleAnnotationProcessing === true;
  const configuredGradleUserHome = options.gradleUserHome
    ? absoluteDirectory(options.gradleUserHome, 'rocketbrain.java.gradleUserHome') : '';
  if ((options.lombok || gradleAnnotationProcessing) && options.trustedWorkspace !== true) {
    throw new Error('Trust the workspace before enabling Java editor annotation processing.');
  }
  let lombok, lombokProblem;
  try { lombok = options.lombok && lombokAgent({ ...options.lombok, places: [...options.lombok.places ?? [], path.join(options.storagePath, 'verified-java-agents')] }); }
  catch (error) { lombokProblem = error.message; }
  const debugBundle = resolveDebugBundle(options.debugBundlePath, serverPath);
  const bundles = debugBundle ? [debugBundle.path] : [];
  const fileHash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const core = fs.readdirSync(plugins).filter(name => /^org\.eclipse\.jdt\.ls\.core_.*\.jar$/.test(name));
  // OSGi state and JDT/Buildship metadata must use the same engine identity.
  // Retain older indexes instead of opening incompatible/corrupted legacy state
  // when the independent JDK, distribution, debug bundle or import runtime changes.
  const identity = crypto.createHash('sha256').update(JSON.stringify({
    schema: 2, serverPath, javaHome, release, platform, arch, configName,
    template: fileHash(path.join(template, 'config.ini')),
    launcher: { name: launcher, sha256: fileHash(path.join(plugins, launcher)) },
    core: core.map(name => ({ name, sha256: fileHash(path.join(plugins, name)) })),
    bundles: debugBundle ? [{ path: debugBundle.path, sha256: debugBundle.sha256 }] : [],
    gradleUserHome: configuredGradleUserHome || process.env.GRADLE_USER_HOME || '',
    importRuntime: options.cacheContext || null,
    // Always the same, though both can change: another folder would cost a whole import, and the mark in the folder says what is to be done.
    processors: {gradle:false,lombok:null}
  })).digest('hex').slice(0, 20);
  const configuration = path.join(options.storagePath, 'configuration', identity);
  const data = path.join(options.storagePath, 'workspaces', identity);
  fs.mkdirSync(configuration, { recursive: true });
  fs.cpSync(template, configuration, { recursive: true, force: false, errorOnExist: false });
  fs.mkdirSync(data, { recursive: true });
  doubtOldIndexes(data);
  // Where nothing was saved the engine reads and compiles everything as it is wanted now.
  const agent = lombok?.sha256 ?? 'none', isOld = savedAt(data) !== undefined, before = isOld ? readBuildMark(data) : { agent, gradle: gradleAnnotationProcessing };
  // Gradle's switch reaches the projects that are there already only when it changes while the engine runs.
  const gradle = options.hasGradle === false ? gradleAnnotationProcessing : before.gradle;
  const env = { ...process.env, JAVA_HOME: javaHome };
  if (configuredGradleUserHome) env.GRADLE_USER_HOME = configuredGradleUserHome;
  // JDT LS interprets these variables as requests to use a socket or named pipe.
  for (const key of ['CLIENT_PORT', 'CLIENT_HOST', 'CLIENT_PIPE', 'SERVER_PORT', 'SERVER_HOST']) delete env[key];
  return {
    command,
    args: jdtLaunchArguments({ launcher: path.join(plugins, launcher), configuration, data,
      javaAgent: lombok?.file, vmOptions: options.vmOptions }),
    options: { cwd: serverPath, env, windowsHide: true },
    javaHome, serverPath, configuration, data, identity, bundles, debugBuild: debugBundle?.build,
    annotationProcessing: {gradle,maven:'project',lombok:lombok ? {version:lombok.version,sha256:lombok.sha256} : null,...(lombokProblem && {lombokProblem})},
    made: { agent, gradle: gradleAnnotationProcessing, isStale: before.agent !== agent || gradle !== gradleAnnotationProcessing, isProven: isOld && before.agent === agent }
  };
}

function serverSettings(projectJdks = [], options = {}) {
  if (!Array.isArray(projectJdks)) throw new Error('rocketbrain.java.projectJdks must be an array.');
  const runtimes = projectJdks.map(runtime => {
    if (!runtime || !/^JavaSE-(?:1\.8|\d+)$/.test(runtime.name || '') || !path.isAbsolute(runtime.path || '')) throw new Error('Each project JDK requires a JavaSE-N name and an absolute path. Use JavaSE-1.8 for Java 8.');
    const name = runtime.name === 'JavaSE-8' ? 'JavaSE-1.8' : runtime.name;
    return { name, path: absoluteDirectory(runtime.path, 'Project JDK'), default: Boolean(runtime.default) };
  });
  if (runtimes.filter(runtime => runtime.default).length > 1) throw new Error('Only one project JDK can be the default.');
  const distribution = options.gradleDistribution || 'wrapper';
  if (!['wrapper', 'local'].includes(distribution)) throw Error('Choose a supported Gradle distribution.');
  const gradleHome = distribution === 'local' ? options.gradleImportHome || options.gradleHome : options.gradleHome;
  if (distribution === 'local' && !gradleHome) throw Error('A local Gradle distribution needs a Gradle home.');
  const gradle = { enabled: true, wrapper: { enabled: distribution === 'wrapper' },
    annotationProcessing: {enabled:options.gradleAnnotationProcessing === true} };
  if (gradleHome) gradle.home = absoluteDirectory(gradleHome, 'rocketbrain.java.gradleImportHome');
  if (options.gradleJavaHome) gradle.java = { home: absoluteDirectory(options.gradleJavaHome, 'rocketbrain.java.gradleJavaHome') };
  if (options.gradleUserHome) gradle.user = { home: absoluteDirectory(options.gradleUserHome,
    'rocketbrain.java.gradleUserHome') };
  let mavenUserSettings;
  if (options.mavenUserSettings) {
    if (typeof options.mavenUserSettings !== 'string' || !path.isAbsolute(options.mavenUserSettings)) {
      throw Error('Maven user settings need an absolute local file.');
    }
    const stat = fs.lstatSync(options.mavenUserSettings);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Maven user settings need a physical XML file.');
    mavenUserSettings = fs.realpathSync.native(options.mavenUserSettings);
  }
  const {profile,...nullAnalysis}=resolveNullChecks(options.nullChecks);
  const favorites=options.favoriteStaticMembers;
  const qualifiedMember=/^(?:[\p{L}_$][\p{L}\p{N}_$]*\.){2,}(?:[\p{L}_$][\p{L}\p{N}_$]*|\*)$/u;
  if(favorites!==undefined&&(!Array.isArray(favorites)||favorites.length>200||favorites.some(value=>typeof value!=='string'||value.length>512||!qualifiedMember.test(value))))
    throw Error('Java static import favorites require at most 200 qualified member names or declaring-type wildcards.');
  return {
    java: {
      // Initial trusted import remains enabled; later build-file changes require
      // the explicit Java Projects resync action instead of executing automatically.
      configuration: { updateBuildConfiguration: 'disabled', runtimes,
        ...(mavenUserSettings && { maven: { userSettings: mavenUserSettings } }) },
      import: { maven: { enabled: true }, gradle },
      autobuild: { enabled: true },
      // The brackets of a call stay empty with the caret in them, as in IntelliJ IDEA (docs/desktop-04870-breakpoint-popup.md).
      // All results: a list that is cut at fifty has no keywords and no classes.
      completion: { enabled: true, guessMethodArguments: 'off', maxResults: 0, ...(favorites!==undefined?{favoriteStaticMembers:[...new Set(favorites)]}:{}), ...(options.filteredTypes ? { filteredTypes: options.filteredTypes } : {}) },
      ...(options.includeSourceMethodDeclarations === true && { symbols: { includeSourceMethodDeclarations: true } }),
      signatureHelp: { enabled: true },
      inlayHints: { parameterNames: { enabled: 'all' }, variableTypes: { enabled: true }, parameterTypes: { enabled: true } },
      compile: { nullAnalysis },
      referencesCodeLens: { enabled: true },
      // The uses of a field are its own. Those of its getter are asked for apart.
      references: { includeAccessors: false },
      implementationsCodeLens: { enabled: true },
      format: { enabled: true },
      refactoring: { extract: { interface: { replace:options.extractInterfaceReplaceUsages === true } } },
      errors: { incompleteClasspath: { severity: 'warning' } }
    }
  };
}

module.exports = { JDT_VERSION, doubtOldIndexes, dropOldIndexes, readBuildMark, writeBuildMark, inspectJavaHome, inspectServerPath, resolveLaunch, serverSettings, jdtLaunchArguments };
