'use strict';
// Builds the Java engine folder that the desktop installer carries: the pinned Temurin JDK, Eclipse JDT LS, the Rocketbrain
// debugger, the test runner, the Gradle wrapper that new Gradle projects get and, where the lock names it, the Lombok that the engine loads for
// projects that use it. Every download is checked against a SHA-256 that is in this repository.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const lock = require('../desktop/java-engine.json');
const { COMPLETE_FILE, JDT_FILE, JDT_SHA256, download, extract } = require('./java-provision');
const { JDT_VERSION, inspectJavaHome, inspectServerPath, resolveLaunch } = require('../src/java/runtime');
const { MANIFEST, TESTING_FILES, FOLDER, readBundledEngine } = require('../src/java/bundled-engine');
const { INSPECTOR_FOLDER, prepareInspector } = require('../src/inspections/java-inspector');
const { LAYOUT_FOLDER, prepareLayout } = require('../src/java/java-layout');
const { entryOf, lombokVersion } = require('../src/java/annotation-processing');

const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const slash = value => value.split(path.sep).join('/');

function parseArgs(args) {
  const result = {};
  for (let index = 0; index < args.length; index += 2) {
    if (!['--output', '--cache', '--java-home'].includes(args[index]) || !path.isAbsolute(args[index + 1] || '')) {
      throw Error('Usage: node scripts/java-engine-bundle.js --output <new absolute folder> --cache <absolute folder> [--java-home <unpacked pinned JDK>]');
    }
    result[args[index].slice(2)] = args[index + 1];
  }
  if (!result.output || !result.cache) throw Error('Choose an output and a cache folder.');
  if (path.basename(result.output) !== FOLDER) throw Error(`The output folder is named ${FOLDER}.`);
  return result;
}

async function remove(root, names) {
  for (const name of names) await fsp.rm(path.join(root, name), { recursive: true, force: true });
}

// The archive holds one folder, the JDK home.
async function unpackJdk(cache, destination, progress) {
  const archive = path.join(cache, decodeURIComponent(path.posix.basename(new URL(lock.jdk.url).pathname)));
  progress(`Downloading ${lock.jdk.name} ${lock.jdk.version}`);
  await download(lock.jdk.url, archive, lock.jdk.sha256);
  const unpacked = path.join(cache, 'jdk-unpacked');
  await extract(archive, unpacked);
  const home = (await fsp.readdir(unpacked, { withFileTypes: true })).filter(entry => entry.isDirectory())
    .map(entry => path.join(unpacked, entry.name)).find(folder => fs.existsSync(path.join(folder, 'release')));
  if (!home) throw Error('The JDK archive does not contain a JDK.');
  await fsp.cp(home, destination, { recursive: true });
}

// Programs and data a running engine never reads. The license files stay.
async function trim(jdk, server) {
  await remove(jdk, ['lib/src.zip', 'demo', 'man', 'jmods']);
  await remove(server, ['bin', 'config_linux', 'config_linux_arm', 'config_mac', 'config_mac_arm',
    'config_ss_linux', 'config_ss_linux_arm', 'config_ss_mac', 'config_ss_mac_arm']);
}

// The debugger and the test runner keep what they run and their notices; the sources they were built from are named in NOTICE.txt.
async function keepOnly(folder, keep) {
  for (const name of await fsp.readdir(folder)) {
    if (!keep.includes(name)) await fsp.rm(path.join(folder, name), { recursive: true, force: true });
  }
}

function notice({ debuggerSource, testing }) {
  const sources = testing.artifacts.filter(item => item.source);
  return ['Java engine of Rocketbrain Desktop', '',
    'This folder holds separately licensed programs that Rocketbrain runs. None of them comes from an installed IDE.', '',
    `${lock.jdk.name} ${lock.jdk.version}: ${lock.jdk.license}. The license files are in jdk/legal and jdk/NOTICE.`,
    '  lib/src.zip was left out; nothing else in the JDK was changed.',
    `  Binary: ${lock.jdk.url}`, `  Source: ${lock.jdk.sourceUrl} (SHA-256 ${lock.jdk.sourceSha256})`, '',
    `Eclipse JDT Language Server ${JDT_VERSION}: EPL-2.0 and the licenses inside its plugins.`,
    '  The launch configurations of other operating systems were left out.',
    `  Binary: https://download.eclipse.org/jdtls/milestones/${JDT_VERSION}/${JDT_FILE}`,
    '  Source: https://github.com/eclipse-jdtls/eclipse.jdt.ls', '',
    `${debuggerSource.name} ${debuggerSource.version}: EPL-1.0.`,
    '  The changes and the script that applies them are in scripts/java-debug-patch.js of https://github.com/Fenrindale/Rocketbrain.',
    `  Source: ${debuggerSource.upstream.sourceJarUrl}`, `  Source: ${debuggerSource.upstream.coreSourceJarUrl}`, '',
    'Test runner: the license files of the programs below are in java-testing/notices.',
    ...testing.artifacts.filter(item => !item.source).map(item => `  ${item.file}: ${item.license || 'see its notices'}. ${item.url}`),
    ...sources.filter(item => !/LICENSE/.test(item.file)).map(item => `  Source: ${item.url}`), '',
    `${lock.gradleWrapper.name} ${lock.gradleWrapper.version}: ${lock.gradleWrapper.license}. The license text is gradle-wrapper/LICENSE.`,
    '  New Gradle projects and modules get a copy of gradlew, gradlew.bat and gradle-wrapper.jar. gradlew.bat got Windows line ends; nothing else was changed.',
    `  Source: ${lock.gradleWrapper.source}`, '',
    "The Java inspections in java-inspections are Rocketbrain's own code: runtime/java-inspections of https://github.com/Fenrindale/Rocketbrain.",
    "The layout of Java code in java-layout is Rocketbrain's own code: runtime/java-layout of https://github.com/Fenrindale/Rocketbrain.", '',
    ...lock.lombok ? [`${lock.lombok.name} ${lock.lombok.version}: ${lock.lombok.license}. The license text is lombok/LICENSE.`,
      '  The Java engine loads it for projects that use Lombok. Nothing in it was changed.', `  Binary: ${lock.lombok.url}`, ''] : []].join('\r\n');
}

// The files as they are in Gradle's repository at that version; the batch file gets the line ends that cmd.exe needs.
async function gradleWrapper(cache, folder, progress) {
  progress(`Downloading the Gradle wrapper ${lock.gradleWrapper.version}`);
  const kept = path.join(cache, `gradle-wrapper-${lock.gradleWrapper.version}`);
  await fsp.mkdir(kept, { recursive: true }); await fsp.mkdir(folder, { recursive: true });
  for (const file of lock.gradleWrapper.files) {
    const from = path.join(kept, file.name); await download(file.url, from, file.sha256);
    const bytes = await fsp.readFile(from);
    await fsp.writeFile(path.join(folder, file.name), file.lineEnd === 'crlf' ? Buffer.from(bytes.toString('utf8').replace(/\r?\n/gu, '\r\n'), 'utf8') : bytes);
  }
}

/** The jar as it was published, with the license text that lies in it beside it. */
async function lombok(cache, folder, progress) {
  progress(`Downloading Lombok ${lock.lombok.version}`);
  const name = `lombok-${lock.lombok.version}.jar`, kept = path.join(cache, name), file = path.join(folder, name);
  await download(lock.lombok.url, kept, lock.lombok.sha256);
  const bytes = await fsp.readFile(kept), license = entryOf(bytes, 'LICENSE');
  if (lombokVersion(bytes) !== lock.lombok.version || !license) throw Error(`The file from ${lock.lombok.url} is not Lombok ${lock.lombok.version}.`);
  await fsp.mkdir(folder, { recursive: true });
  await fsp.writeFile(file, bytes); await fsp.writeFile(path.join(folder, 'LICENSE'), license);
  return file;
}

async function bundle({ output, cache, 'java-home': unpackedJdk, progress = console.log, provisionDebugger, provisionTestingRuntime } = {}) {
  if (fs.existsSync(output)) throw Error('Choose an output folder that does not exist yet.');
  provisionDebugger ||= require('./java-debug-provision').provisionDebugger;
  provisionTestingRuntime ||= require('../src/java/testing/provision').provisionTestingRuntime;
  await fsp.mkdir(cache, { recursive: true });
  await fsp.mkdir(output, { recursive: true });
  const jdk = path.join(output, 'jdk'), server = path.join(output, `jdtls-${JDT_VERSION}`);
  if (unpackedJdk) await fsp.cp(unpackedJdk, jdk, { recursive: true }); else await unpackJdk(cache, jdk, progress);
  const archive = path.join(cache, JDT_FILE);
  progress(`Downloading Eclipse JDT LS ${JDT_VERSION}`);
  await download(`https://download.eclipse.org/jdtls/milestones/${JDT_VERSION}/${JDT_FILE}`, archive, JDT_SHA256);
  await extract(archive, server);
  await fsp.rm(path.join(server, COMPLETE_FILE), { force: true });

  const debugFolder = path.join(output, 'java-debug'), testFolder = path.join(output, 'java-testing');
  const debugging = await provisionDebugger(debugFolder, progress, { javaHome: jdk, serverPath: server });
  const testing = await provisionTestingRuntime({ target: testFolder, javaHome: jdk, onProgress: progress });
  const wrapper = path.join(output, 'gradle-wrapper');
  await gradleWrapper(cache, wrapper, progress);
  const agent = lock.lombok && await lombok(cache, path.join(output, 'lombok'), progress);
  await fsp.writeFile(path.join(output, 'NOTICE.txt'), notice({ debuggerSource: debugging.source, testing }));
  // The runner's own notes describe a folder that also holds the sources, and two license texts lie beside its jars.
  const notices = path.join(testFolder, 'notices');
  for (const item of testing.artifacts.filter(value => /LICENSE/.test(value.file))) await fsp.copyFile(item.path, path.join(notices, item.file));
  await fsp.writeFile(path.join(notices, 'README.txt'), 'License texts of the programs in this folder. NOTICE.txt in the folder above names their sources.\r\n');
  await keepOnly(debugFolder, [path.basename(debugging.debugBundlePath)]);
  await keepOnly(testFolder, ['notices', ...TESTING_FILES.map(name => path.basename(testing[name]))]);
  await trim(jdk, server);
  // The Java inspections and the layout of Java code, compiled for this engine: the app would need a minute for it at its first start on a slow computer.
  progress('Compiling the Java inspections and the Java layout');
  await prepareInspector({ javaHome: jdk, serverPath: server }, path.join(output, INSPECTOR_FOLDER));
  await prepareLayout({ javaHome: jdk }, path.join(output, LAYOUT_FOLDER));

  const relative = file => slash(path.relative(output, file));
  await fsp.writeFile(path.join(output, MANIFEST), JSON.stringify({ schemaVersion: 1, platform: lock.platform,
    jdk: { path: 'jdk', name: lock.jdk.name, version: inspectJavaHome(jdk).version, release: lock.jdk.version, sha256: lock.jdk.sha256 },
    server: { path: relative(server), version: JDT_VERSION, sha256: JDT_SHA256 },
    debugger: { path: relative(debugging.debugBundlePath), version: debugging.source.version, sha256: hash(debugging.debugBundlePath) },
    testing: { version: testing.version, junitVersion: testing.junitVersion, jacocoVersion: testing.jacocoVersion,
      testngVersion: testing.testngVersion, launcherSha256: testing.launcherSha256,
      ...Object.fromEntries(TESTING_FILES.map(name => [name, relative(testing[name])])) },
    gradleWrapper: { path: relative(wrapper), version: lock.gradleWrapper.version, sha256: hash(path.join(wrapper, 'gradle-wrapper.jar')) },
    ...agent && { lombok: { path: relative(agent), version: lock.lombok.version, sha256: lock.lombok.sha256 } } }, null, 2) + '\n');
  const engine = readBundledEngine(path.dirname(output));
  if (!engine) throw Error('The finished Java engine folder could not be read back.');
  inspectServerPath(engine.serverPath);
  resolveLaunch({ javaHome: engine.javaHome, serverPath: engine.serverPath, debugBundlePath: engine.debugBundlePath,
    storagePath: path.join(cache, 'launch-check') });
  return engine;
}

if (require.main === module) {
  Promise.resolve().then(() => bundle(parseArgs(process.argv.slice(2))))
    .then(engine => console.log(JSON.stringify(engine, null, 2)))
    .catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
}
module.exports = { bundle, gradleWrapper, lombok, notice, parseArgs };
