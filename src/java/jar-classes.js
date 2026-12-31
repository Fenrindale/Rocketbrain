'use strict';

// Which classes are in the JAR files of this computer (docs/desktop-05770-build-files.md): the names in the directory of a JAR, not its classes.
// yauzl asks the disk for every entry anew, which takes too long for a whole repository, so the directory is read here in one piece. What was
// read counts as long as the file has the same size and time.

const fs = require('node:fs');
const { together } = require('./local-artifacts');

const LIMITS = Object.freeze({ directory: 16 * 1024 * 1024, kept: 48 * 1024 * 1024, files: 4000, together: 6 });
const END = 0x06054b50, ENTRY = 0x02014b50, TAIL = 65_557;
const CLASS = /^((?:[\p{L}_$][\p{L}\p{N}_$]*\/)*)([\p{L}_][\p{L}\p{N}_]*)\.class$/u;

/** The directory of a JAR as bytes, undefined for a file that is none or that is too large. */
async function directoryOf(file, size, limits) {
  const handle = await fs.promises.open(file, 'r');
  try {
    const tail = Buffer.alloc(Math.min(size, TAIL)); await handle.read(tail, 0, tail.length, size - tail.length);
    let at = tail.length - 22; while (at >= 0 && tail.readUInt32LE(at) !== END) at--;
    if (at < 0) return undefined;
    const length = tail.readUInt32LE(at + 12), start = tail.readUInt32LE(at + 16);
    // Beyond 4 GB these two say nothing. No library is that large.
    if (length > limits.directory || start + length > size) return undefined;
    const from = size - tail.length; if (start >= from) return tail.subarray(start - from, start - from + length);
    const bytes = Buffer.alloc(length); await handle.read(bytes, 0, length, start); return bytes;
  } finally { await handle.close(); }
}
/** The top classes of a directory as one text, a line for each package: "org.example;Crate;Lid;". Classes within others have no line. */
function linesOf(bytes) {
  const packages = new Map();
  for (let at = 0; at + 46 <= bytes.length && bytes.readUInt32LE(at) === ENTRY;) {
    const length = bytes.readUInt16LE(at + 28), next = at + 46 + length + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
    const found = CLASS.exec(bytes.toString('utf8', at + 46, at + 46 + length)); at = next;
    if (!found || found[1].startsWith('META-INF/') || found[2] === 'package') continue;
    const name = found[1].slice(0, -1).replaceAll('/', '.'); packages.set(name, `${packages.get(name) ?? ''}${found[2]};`);
  }
  return [...packages].map(([name, classes]) => `${name};${classes}`).join('\n');
}
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** How a class is asked for: by its name, by its beginning, or with its package. `*` stands for any characters. */
function wantedClass(query, { isWhole = false } = {}) {
  const text = query.trim(), at = text.lastIndexOf('.'), name = text.slice(at + 1), wild = part => escaped(part).replaceAll('\\*', '[^;\\n]*');
  if (!/^[\p{L}_*][\p{L}\p{N}_*]*$/u.test(name) || !/[\p{L}_]/u.test(name)) return undefined;
  return { owner: at < 0 ? undefined : new RegExp(`^${wild(text.slice(0, at))}$`, 'u'), name: new RegExp(`;(${wild(name)}${isWhole ? '' : '[^;\\n]*'})(?=;)`, `gu${isWhole ? '' : 'i'}`), exact: name };
}
/** The qualified names in the text of a JAR that are asked for. */
function classesIn(lines, wanted, most = 50) {
  const found = [];
  for (const { index, 1: name } of lines.matchAll(wanted.name)) {
    const start = lines.lastIndexOf('\n', index) + 1, owner = lines.slice(start, lines.indexOf(';', start));
    if (wanted.owner && !wanted.owner.test(owner)) continue;
    found.push(owner ? `${owner}.${name}` : name); if (found.length >= most) break;
  }
  return found;
}

function createJarClasses(given = {}) {
  const limits = { ...LIMITS, ...given }, kept = new Map(); let weight = 0, reads = 0;
  const drop = file => { const old = kept.get(file); if (old) { weight -= old.lines.length; kept.delete(file); } };
  /** The text of one JAR, '' for a file that can't be read. */
  async function linesFor(file) {
    let stat; try { stat = await fs.promises.stat(file); } catch { drop(file); return ''; }
    const old = kept.get(file);
    if (old?.size === stat.size && old.time === stat.mtimeMs) { kept.delete(file); kept.set(file, old); return old.lines; }
    drop(file); reads++;
    let lines = ''; try { const bytes = stat.isFile() && await directoryOf(file, stat.size, limits); if (bytes) lines = linesOf(bytes); } catch { /* A file that is being written has no classes yet. */ }
    kept.set(file, { size: stat.size, time: stat.mtimeMs, lines }); weight += lines.length;
    for (const first of kept.keys()) { if (weight <= limits.kept || first === file) break; drop(first); }
    return lines;
  }
  /**
   * Looks for classes in files. on(file, names): called for each file that has some. isOver(): nobody waits for it any more. Answers how many
   * files were looked at and whether there were too many.
   */
  async function find(files, wanted, on, { isOver = () => false, progress } = {}) {
    const waiting = files.slice(0, limits.files).reverse(), all = waiting.length; let done = 0;
    await together(waiting, async file => {
      if (isOver()) { waiting.length = 0; return; }
      const names = classesIn(await linesFor(file), wanted); done++; if (names.length) on(file, names); progress?.(done, all);
    }, limits.together);
    return { done, all, isCut: files.length > limits.files };
  }
  return { find, linesFor, get reads() { return reads; }, get weight() { return weight; } };
}

module.exports = { classesIn, createJarClasses, wantedClass };
