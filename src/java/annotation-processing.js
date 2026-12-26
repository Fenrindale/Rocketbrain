'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

// Lombok in the Java engine. It changes classes while they are compiled, and the engine shows its getters and builders only when Lombok was
// loaded with it, as an agent of its JVM. Which jar that is, is decided here for everybody: the one that Rocketbrain carries, or one that the
// user named by hand. Never one of the project: it would change the engine for all projects of the window, and an old one damages sources.

const SETTING = 'rocketbrain.java.annotationProcessing.lombokJar', PREFIX = 'lombok-agent-', DAY = 86400000;
const checksum = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/** One file of a zip, or undefined. The list of a zip stands at its end, behind it at most a comment. */
function entryOf(bytes, name) {
  const end = bytes.lastIndexOf('PK\x05\x06', undefined, 'latin1'); if (end < 0 || end + 22 > bytes.length) return undefined;
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0 && at + 46 <= bytes.length && bytes.readUInt32LE(at) === 0x02014b50; left--) {
    const size = bytes.readUInt16LE(at + 28);
    if (bytes.toString('utf8', at + 46, at + 46 + size) === name) {
      const from = bytes.readUInt32LE(at + 42), start = from + 30 + bytes.readUInt16LE(from + 26) + bytes.readUInt16LE(from + 28), packed = bytes.subarray(start, start + bytes.readUInt32LE(at + 20));
      return bytes.readUInt16LE(at + 10) ? zlib.inflateRawSync(packed, { maxOutputLength: 1048576 }) : packed;
    }
    at += 46 + size + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return undefined;
}

/** The version of a jar of Lombok, or undefined for any other file. */
function lombokVersion(bytes) {
  let text; try { text = entryOf(bytes, 'META-INF/MANIFEST.MF')?.toString('utf8'); } catch { return undefined; }
  if (!text || !/^Premain-Class:\s*lombok\./mu.test(text)) return undefined;
  const version = /^Lombok-Version:\s*(\S+)/mu.exec(text)?.[1]; return version && /^[\w.+-]{1,40}$/u.test(version) ? version : 'unknown';
}

function readChosen(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !/\.jar$/iu.test(file)) throw Error(`${SETTING} needs the absolute path of a JAR file.`);
  let bytes; try { bytes = fs.readFileSync(file); } catch { throw Error(`The file in ${SETTING} could not be read.`); }
  const version = lombokVersion(bytes); if (!version) throw Error(`The file in ${SETTING} is not a Lombok JAR.`);
  return { bytes, version, sha256: checksum(bytes) };
}

function readOwn({ path: file, version, sha256 }) {
  const bytes = fs.readFileSync(file);
  if (checksum(bytes) !== sha256) throw Error('The Lombok of the Java engine folder is damaged.');
  return { bytes, version, sha256 };
}

/**
 * The copy in a folder, or undefined when there can't be one. An engine that runs holds its agent, so the jar of the installation never
 * is it: an update could not replace that. Windows refuses to replace or delete a held file and lets it be read, and two windows may copy at
 * the same time. A copy with another checksum is never taken: a damaged agent ends the engine at every start.
 */
function copyIn(place, { bytes, version, sha256 }) {
  let folder; try { fs.mkdirSync(place, { recursive: true, mode: 0o700 }); folder = fs.realpathSync.native(place); } catch { return undefined; }
  const file = path.join(folder, `${PREFIX}${version}-${sha256.slice(0, 8)}.jar`); if (/[=\r\n]/u.test(file)) return undefined; // Java would cut the path there.
  const isGood = () => { try { return fs.lstatSync(file).isFile() && checksum(fs.readFileSync(file)) === sha256; } catch { return false; } };
  if (!isGood()) {
    const temporary = path.join(folder, `.${PREFIX}${crypto.randomUUID()}.jar`);
    try { fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 }); fs.renameSync(temporary, file); } catch { /* What is there now is looked at below. */ }
    finally { try { fs.rmSync(temporary, { force: true }); } catch { /* Cleared by dropOldCopies. */ } }
    if (!isGood()) return undefined;
  }
  // The date says that it is in use, see dropOldCopies.
  try { const now = new Date(); fs.utimesSync(file, now, now); } catch { /* A held file may keep its date. */ }
  return file;
}

/** Copies of other versions go when they weren't used for a day. One that an engine holds can't be deleted on Windows; elsewhere it could, so they stay there. */
function dropOldCopies(kept, now = Date.now(), platform = process.platform) {
  if (platform !== 'win32') return;
  const folder = path.dirname(kept); let names; try { names = fs.readdirSync(folder); } catch { return; }
  for (const name of names) {
    const file = path.join(folder, name); if (file === kept || !/^\.?lombok-agent-[\w.+-]+\.jar$/u.test(name)) continue;
    try { if (now - fs.statSync(file).mtimeMs > DAY) fs.rmSync(file, { force: true }); } catch { /* In use: another time. */ }
  }
}

/**
 * The Lombok that runs as an agent: { file, version, sha256, isOwn }, or undefined when there is none. It fails with a sentence for people.
 * `override`: the jar that the user named, of any version. `bundled`: the one of the engine folder, { path, version, sha256 }. `places`: the
 * folders for the copy, the best first. A short path matters: Lombok asks for the real path of its jar with every class that it loads, and
 * in a deep folder that makes the first build seconds longer.
 */
function lombokAgent({ override, bundled, places }) {
  if (!override && !bundled) return undefined;
  const chosen = override ? readChosen(override) : readOwn(bundled);
  for (const place of places) {
    const file = copyIn(place, chosen); if (!file) continue;
    dropOldCopies(file);
    return { file, version: chosen.version, sha256: chosen.sha256, isOwn: chosen.sha256 === bundled?.sha256 };
  }
  throw Error('Lombok could not be copied to a folder that the Java engine can load it from.');
}

/**
 * Whether the text of a build file names Lombok outside a comment. A // or /* begins one only at the start of a line or behind a blank:
 * otherwise it is part of an address or of a pattern for files.
 */
function namesLombok(text) {
  if (!/lombok/iu.test(text)) return false;
  return /lombok/iu.test(text.replace(/<!--[\s\S]*?(?:-->|$)/gu, ' ').replace(/(^|\s)\/\*[\s\S]*?(?:\*\/|$)/gu, '$1').replace(/(^|\s)\/\/.*$/gmu, '$1').replace(/^\s*#.*$/gmu, ''));
}

/** Whether a jar of Lombok is among the paths of a class path. */
const hasLombok = classpath => (classpath ?? []).some(item => typeof item === 'string' && /(?:^|[\\/])lombok(?:-\d[^\\/]*)?\.jar$/iu.test(item));

module.exports = { dropOldCopies, entryOf, hasLombok, lombokAgent, lombokVersion, namesLombok };
