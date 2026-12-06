'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const MAX_FILES = 2000;
const MAX_DEPTH = 32;
const MAX_HASH_BYTES = 32 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 256 * 1024;
const compareModes = Object.freeze(['content', 'size', 'timestamp']);

function inside(root, value) {
  const relative = path.relative(root, value);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function plainDirectory(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw Error('Choose a local directory.');
  const stat = await fs.lstat(value);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Choose a plain local directory.');
  return fs.realpath(value);
}

async function inventory(root) {
  const rows = new Map();
  async function walk(folder, depth) {
    if (depth > MAX_DEPTH) throw Error('Folder comparison is limited to 32 levels.');
    const entries = await fs.readdir(folder, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(folder, entry.name);
      const relative = path.relative(root, full).split(path.sep).join('/');
      if (!inside(root, full)) throw Error('A folder entry left the selected directory.');
      if (entry.isSymbolicLink()) {
        rows.set(relative, { path: full, kind: 'link', size: 0, mtimeMs: 0 });
      } else if (entry.isDirectory()) {
        const current = await fs.lstat(full);
        if (!current.isDirectory() || current.isSymbolicLink() ||
            !inside(root, await fs.realpath(full))) throw Error('A compared directory changed during reading.');
        await walk(full, depth + 1);
      } else if (entry.isFile()) {
        const stat = await fs.lstat(full);
        rows.set(relative, { path: full, kind: 'file', size: stat.size, mtimeMs: stat.mtimeMs });
      } else rows.set(relative, { path: full, kind: 'other', size: 0, mtimeMs: 0 });
      if (rows.size > MAX_FILES) throw Error('Folder comparison is limited to 2,000 files.');
    }
  }
  await walk(root, 0);
  return rows;
}

async function contentHash(file, size) {
  if (size > MAX_HASH_BYTES) return null;
  const original = await fs.lstat(file);
  if (!original.isFile() || original.isSymbolicLink() || original.size !== size) {
    throw Error('A compared file changed during reading.');
  }
  const handle = await fs.open(file, 'r');
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(64 * 1024);
  try {
    let offset = 0;
    while (offset < size) {
      const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, size - offset), offset);
      if (!bytesRead) throw Error('A compared file changed during reading.');
      hash.update(buffer.subarray(0, bytesRead)); offset += bytesRead;
    }
    const current = await handle.stat();
    if (current.size !== size || current.mtimeMs !== original.mtimeMs) {
      throw Error('A compared file changed during reading.');
    }
    return hash.digest('hex');
  } finally { await handle.close(); }
}

async function compareDirectories(left, right, { compareBy = 'content' } = {}) {
  if (!compareModes.includes(compareBy)) throw Error('Choose content, size or timestamp comparison.');
  const [leftRoot, rightRoot] = await Promise.all([plainDirectory(left), plainDirectory(right)]);
  if (leftRoot === rightRoot) throw Error('Choose two different directories.');
  const [leftFiles, rightFiles] = await Promise.all([inventory(leftRoot), inventory(rightRoot)]);
  const names = [...new Set([...leftFiles.keys(), ...rightFiles.keys()])].sort((a, b) => a.localeCompare(b));
  const rows = [];
  for (const name of names) {
    const a = leftFiles.get(name), b = rightFiles.get(name);
    let status;
    if (!a) status = 'right-only';
    else if (!b) status = 'left-only';
    else if (a.kind !== 'file' || b.kind !== 'file') status = 'unreviewed';
    else if (compareBy === 'size') status = a.size === b.size ? 'identical' : 'different';
    else if (compareBy === 'timestamp') status = Math.trunc(a.mtimeMs) === Math.trunc(b.mtimeMs) ? 'identical' : 'different';
    else if (a.size !== b.size) status = 'different';
    else {
      const [aHash, bHash] = await Promise.all([contentHash(a.path, a.size), contentHash(b.path, b.size)]);
      status = aHash === null || bHash === null ? 'unreviewed' : aHash === bHash ? 'identical' : 'different';
    }
    rows.push({ path: name, status, left: a, right: b });
  }
  return { leftRoot, rightRoot, compareBy, rows };
}

async function textPreview(entry) {
  if (!entry) return { kind: 'missing', text: '' };
  if (entry.kind !== 'file') return { kind: 'unsupported', text: 'This entry is not a regular file.' };
  if (entry.size > MAX_PREVIEW_BYTES) return { kind: 'large', text: 'Use Open File Diff to inspect this file.' };
  const before = await fs.lstat(entry.path);
  if (!before.isFile() || before.isSymbolicLink() || before.size !== entry.size || before.mtimeMs !== entry.mtimeMs) {
    return { kind: 'changed', text: 'This file changed. Refresh the comparison.' };
  }
  const bytes = await fs.readFile(entry.path);
  const after = await fs.lstat(entry.path);
  if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
    return { kind: 'changed', text: 'This file changed. Refresh the comparison.' };
  }
  if (bytes.includes(0)) return { kind: 'binary', text: 'Binary file. Use Open File Diff.' };
  try { return { kind: 'text', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }; }
  catch { return { kind: 'binary', text: 'Binary file. Use Open File Diff.' }; }
}

function alignTextLines(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return null;
  const a = left.replace(/\r\n/g, '\n').split('\n');
  const b = right.replace(/\r\n/g, '\n').split('\n');
  if (a.length > 400 || b.length > 400) return null;
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    lengths[i][j] = a[i] === b[j] ? lengths[i + 1][j + 1] + 1 :
      Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  }
  const rows = [], removed = [], inserted = [];
  const flush = () => {
    for (let index = 0; index < Math.max(removed.length, inserted.length); index++) {
      rows.push({ left: removed[index] ?? null, right: inserted[index] ?? null, changed: true });
    }
    removed.length = 0; inserted.length = 0;
  };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush(); rows.push({ left: a[i++], right: b[j++], changed: false });
    } else if (i < a.length && (j === b.length || lengths[i + 1][j] >= lengths[i][j + 1])) {
      removed.push(a[i++]);
    } else inserted.push(b[j++]);
  }
  flush();
  return { rows, changedLines: rows.filter(row => row.changed).length };
}

module.exports = { MAX_FILES, MAX_DEPTH, MAX_HASH_BYTES, MAX_PREVIEW_BYTES, compareModes,
  compareDirectories, textPreview, alignTextLines };
