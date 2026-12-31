'use strict';
// Explicit local installer. Run manually; extension activation never downloads runtimes.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { JDT_VERSION, resolveLaunch } = require('../src/java/runtime');
const run = promisify(execFile);
const JDT_FILE = 'jdt-language-server-1.63.0-202610191322.tar.gz';
const JDT_SHA256 = 'b1f2abe0b3cccb462cf64fb4a5587c7d09df60cf8be7748b152cbd89d018bdc4';
const COMPLETE_FILE = '.rocketbrain-install-complete';
const transientFileError = error => ['EPERM', 'EACCES', 'EBUSY'].includes(error?.code);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function retryWindowsFileOperation(operation, attempts = 8) {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (!transientFileError(error) || attempt >= attempts - 1) throw error;
      await pause(100 * (attempt + 1));
    }
  }
}

function parseArgs(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    if (!['--target', '--java-home'].includes(args[i]) || !args[i + 1]) throw new Error('Usage: node scripts/java-provision.js --target <absolute runtime directory> [--java-home <existing JDK 25+>]');
    result[args[i].slice(2)] = args[++i];
  }
  if (!result.target || !path.isAbsolute(result.target)) throw new Error('--target must be an explicit absolute directory.');
  if (result['java-home'] && !path.isAbsolute(result['java-home'])) throw new Error('--java-home must be absolute.');
  return result;
}

async function sha256(file) { const hash = crypto.createHash('sha256'); for await (const chunk of fs.createReadStream(file)) hash.update(chunk); return hash.digest('hex'); }
async function download(url, file, checksum, signal) {
  signal?.throwIfAborted();
  if (fs.existsSync(file) && await sha256(file) === checksum) return;
  const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(300000)]) : AbortSignal.timeout(300000);
  const response = await fetch(url, { signal: requestSignal });
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  const partial = file + '.' + crypto.randomUUID() + '.partial'; let bytes = 0;
  try {
    await pipeline(Readable.fromWeb(response.body), new Transform({ transform(chunk, encoding, done) { bytes += chunk.length; done(bytes > 350 * 1024 * 1024 ? new Error('Runtime archive exceeds 350 MiB.') : undefined, chunk); } }), fs.createWriteStream(partial, { flags: 'wx' }), { signal: requestSignal });
    signal?.throwIfAborted();
    if (await sha256(partial) !== checksum) throw new Error(`SHA-256 mismatch: ${path.basename(file)}`);
    await fsp.rename(partial, file);
  } finally { await fsp.rm(partial, { force: true }); }
}

// Windows ships bsdtar, which also reads the Temurin .zip. A GNU tar found earlier on PATH, such as Git for Windows'
// usr/bin, reads a drive letter as a remote host and cannot open zip archives.
function tarCommand() {
  const system = process.platform === 'win32' && process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : '';
  return system && fs.existsSync(system) ? system : 'tar';
}

/**
 * Runs tar with an archive in `folder`. The tar of Windows reads its arguments in the code page of the system and loses the letters that are not in it,
 * so there the archive is named from that folder. CreateProcessW gets the folder itself whole, and with the prefix of a namespace a deep one too.
 */
function runTar(how, archive, folder, options) {
  const isWindows = process.platform === 'win32';
  return run(tarCommand(), [how, isWindows ? path.relative(folder, archive) : archive], { ...options, cwd: isWindows ? path.toNamespacedPath(folder) : folder });
}

async function extract(archive, destination, signal, onCommit = () => {}) {
  signal?.throwIfAborted();
  if (fs.existsSync(path.join(destination, COMPLETE_FILE))) return;
  const archivePath = path.resolve(archive);
  const options = { encoding: 'utf8', windowsHide: true, maxBuffer: 20 * 1024 * 1024, signal };
  const listing = await runTar('-tf', archivePath, path.dirname(archivePath), options);
  for (const entry of listing.stdout.split(/\r?\n/).filter(Boolean)) {
    const normalized = entry.replace(/\\/g, '/');
    if (normalized.startsWith('/') || /^[a-z]:/i.test(normalized) || normalized.split('/').includes('..')) throw new Error('Unsafe archive entry.');
  }
  const parent = path.resolve(path.dirname(destination));
  const staged = path.join(parent, `.${path.basename(destination)}.${crypto.randomUUID()}.partial`);
  if (path.dirname(path.resolve(staged)) !== parent) throw new Error('Unsafe Java extraction directory.');
  await fsp.mkdir(staged, { recursive: true });
  let published = false;
  try {
    await runTar('-xf', archivePath, staged, options);
    signal?.throwIfAborted();
    onCommit();
    signal?.throwIfAborted();
    if (fs.existsSync(destination)) {
      await retryWindowsFileOperation(() => fsp.cp(staged, destination, { recursive: true, force: true }));
    } else {
      try { await retryWindowsFileOperation(() => fsp.rename(staged, destination)); }
      catch (error) {
        if (!transientFileError(error)) throw error;
        // Windows security scanners can hold an extracted JAR open briefly and prevent
        // renaming its parent directory. A complete copy is safe to retry in place.
        await retryWindowsFileOperation(() => fsp.cp(staged, destination, { recursive: true, force: true }));
      }
    }
    await retryWindowsFileOperation(() => fsp.writeFile(path.join(destination, COMPLETE_FILE), 'complete\n'));
    published = true;
  } finally {
    try { await retryWindowsFileOperation(() => fsp.rm(staged, { recursive: true, force: true })); }
    catch (error) {
      // A scanner retaining the completed staging directory must not undo a
      // fully published runtime. Another setup attempt can remove the orphan.
      if (!published || !transientFileError(error)) throw error;
    }
  }
}

async function provision(options) {
  const signal = options.signal;
  signal?.throwIfAborted();
  const target = path.resolve(options.target); await fsp.mkdir(target, { recursive: true });
  const progress = options.onProgress || (message => console.log(message));
  const sources = [];
  let javaHome = options['java-home'];
  if (!javaHome) {
    const platform = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform];
    const arch = { x64: 'x64', arm64: 'aarch64' }[process.arch];
    if (!platform || !arch) throw new Error('Automatic JDK provisioning supports Windows/macOS/Linux x64 or arm64. Supply --java-home on other systems.');
    const metadataUrl = `https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=${arch}&image_type=jdk&os=${platform}&vendor=eclipse`;
    const metadataSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000);
    const response = await fetch(metadataUrl, { signal: metadataSignal });
    if (!response.ok) throw new Error(`Adoptium metadata failed (${response.status}).`);
    const asset = (await response.json())[0];
    const pkg = asset?.binary?.package;
    if (!pkg || !/^[a-f0-9]{64}$/i.test(pkg.checksum) || new URL(pkg.link).hostname !== 'github.com' || !new URL(pkg.link).pathname.startsWith('/adoptium/temurin25-binaries/')) throw new Error('Unexpected Adoptium release metadata.');
    const archive = path.join(target, path.basename(pkg.name));
    progress(`Downloading and verifying Temurin ${asset.version.semver} (${platform}/${arch}).`);
    await download(pkg.link, archive, pkg.checksum.toLowerCase(), signal);
    const jdkRoot = path.join(target, 'temurin-' + asset.version.semver.replace(/[^a-zA-Z0-9._-]/g, '_'));
    progress('Installing the verified Temurin JDK.');
    await extract(archive, jdkRoot, signal, () => progress('Saving the verified Temurin JDK.', { cancellable: false }));
    const roots = (await fsp.readdir(jdkRoot, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => path.join(jdkRoot, entry.name));
    javaHome = roots.map(root => process.platform === 'darwin' ? path.join(root, 'Contents', 'Home') : root).find(root => fs.existsSync(path.join(root, 'release')));
    if (!javaHome) throw new Error('Temurin archive does not contain a JDK release file.');
    sources.push({ name: 'Temurin JDK', version: asset.version.semver, metadataUrl, url: pkg.link, sha256: pkg.checksum, license: 'GPL-2.0 with Classpath Exception; see downloaded legal directory.' });
  }
  // Download JDK… wants a JDK for projects; the engine inside the app has its own.
  if (options.jdkOnly) return { javaHome, sources };
  const jdtUrl = `https://download.eclipse.org/jdtls/milestones/${JDT_VERSION}/${JDT_FILE}`;
  const archive = path.join(target, JDT_FILE);
  progress(`Downloading and verifying Eclipse JDT LS ${JDT_VERSION}.`);
  await download(jdtUrl, archive, JDT_SHA256, signal);
  const serverPath = path.join(target, `jdtls-${JDT_VERSION}`);
  progress('Installing the verified Eclipse JDT LS.');
  await extract(archive, serverPath, signal, () => progress('Saving the verified Eclipse JDT LS.', { cancellable: false }));
  signal?.throwIfAborted();
  const launch = resolveLaunch({ javaHome, serverPath, storagePath: path.join(target, 'validation-storage') });
  const javaVersion = await run(launch.command, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 60000, signal });
  sources.push({ name: 'Eclipse JDT LS', version: JDT_VERSION, url: jdtUrl, checksumUrl: jdtUrl + '.sha256', sha256: JDT_SHA256, license: 'EPL-2.0 and included third-party licenses.' });
  const debuggerRuntime = await require('./java-debug-provision').provisionDebugger(path.join(target, 'java-debug'), progress, { javaHome, serverPath, signal });
  signal?.throwIfAborted();
  sources.push(debuggerRuntime.source);
  const settings = { 'rocketbrain.java.enabled': true, 'rocketbrain.java.serverPath': serverPath, 'rocketbrain.java.javaHome': javaHome, 'rocketbrain.java.debugBundlePath': debuggerRuntime.debugBundlePath, 'rocketbrain.spring.enabled': true };
  const result = { createdAt: new Date().toISOString(), javaHome, serverPath, debugBundlePath: debuggerRuntime.debugBundlePath, settings, javaVersion: javaVersion.stdout.trim(), sources, notice: 'Local installation only. Existing VS Code settings and global JAVA_HOME/PATH are unchanged. Copy settings into a trusted workspace. Final redistribution audit is separate.' };
  await fsp.writeFile(path.join(target, 'rocketbrain-java-runtime.json'), JSON.stringify(result, null, 2) + '\n');
  await fsp.writeFile(path.join(target, 'rocketbrain-java-settings.json'), JSON.stringify(settings, null, 2) + '\n');
  progress(`Java engine is ready. Settings: ${path.join(target, 'rocketbrain-java-settings.json')}`); return result;
}

if (require.main === module) provision(parseArgs(process.argv.slice(2))).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { parseArgs, provision, sha256, download, extract, runTar, tarCommand, retryWindowsFileOperation, COMPLETE_FILE, JDT_FILE, JDT_SHA256 };
