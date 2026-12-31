'use strict';

// Puts a JDK of jdk-catalog.js into the folder that was chosen in Download JDK… (docs/desktop-05660-download-jdk.md). The folder is the home of the JDK
// itself, as with IntelliJ IDEA: the one folder that every archive has around it goes away.

const fs = require('node:fs'), fsp = fs.promises, path = require('node:path'), crypto = require('node:crypto');
const { Readable, Transform } = require('node:stream'), { pipeline } = require('node:stream/promises');
const { tarCommand, retryWindowsFileOperation, runTool } = require('../../scripts/java-provision');

const LARGEST = 1024 * 1024 * 1024, STALLED = 60_000;
const megabytes = bytes => `${Math.round(bytes / 1_000_000)} MB`;

/** Why a JDK cannot go into a folder, or nothing. */
function whyNot(folder) {
  if (typeof folder !== 'string' || !folder.trim()) return 'Enter the folder for the JDK.';
  if (!path.isAbsolute(folder) || /[\0-\x1f"*?<>|]/u.test(folder)) return 'Enter the whole path of a folder.';
  const stat = fs.statSync(folder, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) return 'There is a file with this name.';
  let names = []; try { names = stat ? fs.readdirSync(folder) : []; } catch { return 'This folder cannot be read.'; }
  return names.length ? 'The folder is not empty. Choose another one.' : undefined;
}

async function load({ url, checksum, kind, vendor, version, size }, file, { signal, onProgress, fetch }) {
  // A download may take as long as it needs, but not stand still.
  const still = new AbortController(); let clock, bytes = 0, told = -1; const heard = () => { clearTimeout(clock); clock = setTimeout(() => still.abort(Error('The download stood still.')), STALLED); };
  const both = signal ? AbortSignal.any([signal, still.signal]) : still.signal, hash = crypto.createHash(kind); heard();
  try {
    const response = await fetch(url, { signal: both, redirect: 'follow' });
    if (!response.ok) throw Error(`The download failed: ${new URL(url).host} answered ${response.status}.`);
    if (response.url && new URL(response.url).protocol !== 'https:') throw Error('The download was sent to an address without HTTPS.');
    const all = Number(response.headers.get('content-length')) || size;
    await pipeline(Readable.fromWeb(response.body), new Transform({ transform(piece, _, done) {
      heard(); bytes += piece.length; hash.update(piece); const share = Math.min(99, Math.floor(bytes / all * 100));
      if (share !== told) { told = share; onProgress(`Downloading ${vendor} ${version}: ${megabytes(bytes)} of ${megabytes(all)}`, share); }
      done(bytes > LARGEST ? Error('The archive is larger than 1 GB.') : undefined, piece);
    } }), fs.createWriteStream(file, { flags: 'wx' }), { signal: both });
  } catch (error) { signal?.throwIfAborted(); throw still.signal.aborted ? still.signal.reason : error; } finally { clearTimeout(clock); }
  if (hash.digest('hex') !== checksum) throw Error(`The file of ${vendor} ${version} is not the one that its checksum names. Nothing was installed.`);
}

/** Loads, checks and unpacks: installJdk(jdk, folder, { signal, onProgress(text, percent) }) answers with the home of the JDK. */
async function installJdk(jdk, folder, { signal, onProgress = () => {}, fetch = globalThis.fetch, platform = process.platform } = {}) {
  const why = whyNot(folder); if (why) throw Error(why);
  const target = path.resolve(folder), parent = path.dirname(target), work = path.join(parent, `.${path.basename(target)}.${crypto.randomUUID()}.partial`), options = { encoding: 'utf8', windowsHide: true, maxBuffer: 20 * 1024 * 1024, signal };
  signal?.throwIfAborted(); await fsp.mkdir(work, { recursive: true });
  try {
    const archive = path.join(work, platform === 'win32' ? 'jdk.zip' : 'jdk.tar.gz'), inside = path.join(work, 'jdk');
    onProgress(`Downloading ${jdk.vendor} ${jdk.version}`, 0); await load(jdk, archive, { signal, onProgress, fetch });
    onProgress(`Unpacking ${jdk.vendor} ${jdk.version}`, 100);
    for (const entry of (await runTool(tarCommand(), ['-tf', archive], options)).stdout.split(/\r?\n/u).filter(Boolean)) { const name = entry.replaceAll('\\', '/'); if (name.startsWith('/') || /^[a-z]:/iu.test(name) || name.split('/').includes('..')) throw Error('The archive names files outside of its folder.'); }
    await fsp.mkdir(inside); await runTool(tarCommand(), ['-xf', archive], { ...options, cwd: platform === 'win32' ? path.toNamespacedPath(inside) : inside });
    const isHome = place => fs.existsSync(path.join(place, 'release')) || fs.existsSync(path.join(place, 'bin', platform === 'win32' ? 'java.exe' : 'java'));
    let root = inside; while (!isHome(root) && !(platform === 'darwin' && isHome(path.join(root, 'Contents', 'Home')))) { const names = (await fsp.readdir(root)).filter(name => !name.startsWith('.')); if (names.length !== 1 || !fs.statSync(path.join(root, names[0])).isDirectory()) throw Error('The archive does not contain a JDK.'); root = path.join(root, names[0]); }
    signal?.throwIfAborted(); const late = whyNot(target); if (late) throw Error(late);
    if (fs.existsSync(target)) await fsp.rmdir(target);
    try { await retryWindowsFileOperation(() => fsp.rename(root, target)); }
    // A scanner can hold an unpacked file for a while, and then its folder cannot be moved.
    catch (error) { if (!['EPERM', 'EACCES', 'EBUSY'].includes(error?.code)) throw error; await retryWindowsFileOperation(() => fsp.cp(root, target, { recursive: true, force: true })); }
    return isHome(target) ? target : path.join(target, 'Contents', 'Home');
  } finally { await retryWindowsFileOperation(() => fsp.rm(work, { recursive: true, force: true })).catch(() => {}); }
}

module.exports = { installJdk, whyNot };
