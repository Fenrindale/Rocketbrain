'use strict';

// Repositories of Maven and Gradle in a temporary folder, with real JAR files, and what a completion makes of a text
// (docs/desktop-05770-build-files.md).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** A JAR with stored entries: { name: text }. comment: what stands behind its directory. */
function jar(entries, comment = '') {
  const parts = [], central = []; let at = 0;
  for (const [name, text] of Object.entries(entries)) {
    const label = Buffer.from(name), data = Buffer.from(text), head = Buffer.alloc(30), row = Buffer.alloc(46), crc = require('node:zlib').crc32(data);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x800, 6); head.writeUInt32LE(crc, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(label.length, 26);
    row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(20, 4); row.writeUInt16LE(20, 6); row.writeUInt16LE(0x800, 8); row.writeUInt32LE(crc, 16); row.writeUInt32LE(data.length, 20); row.writeUInt32LE(data.length, 24); row.writeUInt16LE(label.length, 28); row.writeUInt32LE(at, 42);
    parts.push(head, label, data); central.push(row, label); at += head.length + label.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22), said = Buffer.from(comment); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 8); end.writeUInt16LE(Object.keys(entries).length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(at, 16); end.writeUInt16LE(said.length, 20);
  return Buffer.concat([...parts, directory, end, said]);
}
const classes = (...names) => jar(Object.fromEntries(names.map(name => [`${name.replaceAll('.', '/')}.class`, 'x'])));

/** A folder with a letter that no code page of Windows has, which goes after the test. */
function place(t, name = 'rb-build-ก-') {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), name))), at = (...parts) => path.join(root, ...parts);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), text); return at(file); };
  return { root, at, write, read: file => fs.readFileSync(at(file), 'utf8'),
    /** An artifact in a repository of Maven. content: the bytes of its JAR, null for one that only has a POM. */
    maven(home, coordinates, content = classes(), pom = '<project/>') { const [group, artifact, version] = coordinates.split(':'), folder = path.join(home, ...group.split('.'), artifact, version, `${artifact}-${version}`); write(`${folder}.pom`, pom); if (content) write(`${folder}.jar`, content); return at(`${folder}.jar`); },
    /** One in the cache of Gradle, each file in a folder of its digest. */
    gradle(home, coordinates, content = classes()) { const [group, artifact, version] = coordinates.split(':'), folder = path.join(home, group, artifact, version); write(path.join(folder, 'a1', `${artifact}-${version}.pom`), '<project/>'); return content && write(path.join(folder, 'b2', `${artifact}-${version}.jar`), content); } };
}

/** Text with | at the caret. */
const marked = text => { const offset = text.indexOf('|'); return { text: text.slice(0, offset) + text.slice(offset + 1), offset }; };
/** What the editor makes of a chosen row: its own text with the indentation of the line, and the changes beside it, all in the text of before. */
function chosen(text, row, step = '    ') {
  const line = text.lastIndexOf('\n', row.start - 1) + 1, indent = /^[ \t]*/u.exec(text.slice(line, row.start))[0], eol = text.includes('\r\n') ? '\r\n' : '\n'; let { insert } = row;
  if (row.isSnippet) {
    insert = insert.replace(/\n/gu, `\n${indent}`).replace(/\t/gu, step)
      .replace(/\\([\\$}])|\$(?:\{\d+:([^}]*)\}|\d+)/gu, (_, plain, usual) => plain ?? usual ?? '').replaceAll('\n', eol);
  }
  const edits = [{ start: row.start, end: row.end, text: insert }, ...row.extra ?? []].sort((a, b) => b.start - a.start || b.end - a.end);
  for (let index = 1; index < edits.length; index++) if (edits[index].end > edits[index - 1].start) throw Error('Two changes of a row lie over each other.');
  return edits.reduce((all, edit) => all.slice(0, edit.start) + edit.text + all.slice(edit.end), text);
}

module.exports = { chosen, classes, jar, marked, place };
