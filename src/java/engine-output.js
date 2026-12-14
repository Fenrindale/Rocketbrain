'use strict';

// Without a build file the Java engine compiles sources and tests into one folder of its own. This tells the tests' part of it.

const fs = require('node:fs');
const path = require('node:path');

// The source file name a class file carries (JVM specification, chapter 4).
function sourceFile(bytes) {
  if (bytes.length < 10 || bytes.readUInt32BE(0) !== 0xCAFEBABE) return undefined;
  const count = bytes.readUInt16BE(8), text = [];
  let at = 10;
  for (let index = 1; index < count; index++) {
    const tag = bytes[at];
    if (tag === 1) { const size = bytes.readUInt16BE(at + 1); text[index] = bytes.toString('utf8', at + 3, at + 3 + size); at += 3 + size; }
    else if (tag === 5 || tag === 6) { at += 9; index++; }
    else if ([7, 8, 16, 19, 20].includes(tag)) at += 3;
    else if (tag === 15) at += 4;
    else if ([3, 4, 9, 10, 11, 12, 17, 18].includes(tag)) at += 5;
    else return undefined;
  }
  at += 6;
  at += 2 + 2 * bytes.readUInt16BE(at);
  const attributes = visit => {
    const size = bytes.readUInt16BE(at); at += 2;
    for (let index = 0; index < size; index++) { visit?.(text[bytes.readUInt16BE(at)], at + 6); at += 6 + bytes.readUInt32BE(at + 2); }
  };
  for (let part = 0; part < 2; part++) {
    const members = bytes.readUInt16BE(at); at += 2;
    for (let index = 0; index < members; index++) { at += 6; attributes(); }
  }
  let name;
  attributes((attribute, value) => { if (attribute === 'SourceFile') name = text[bytes.readUInt16BE(value)]; });
  return name;
}

function files(directory, visit, relative = '') {
  for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
    const name = relative ? relative + '/' + entry.name : entry.name;
    if (entry.isDirectory()) files(directory, visit, name); else if (entry.isFile()) visit(name);
  }
}

// The files of the output that only the test folders account for, relative to the output.
function testOutput(directory, sourceRoots) {
  const main = new Set(), test = new Set(), found = new Set();
  for (const root of sourceRoots ?? []) {
    if (!root.unavailable && fs.existsSync(root.path)) files(root.path, name => (root.scope === 'test' ? test : main).add(name));
  }
  if (!test.size) return found;
  files(directory, name => {
    let source = name;
    if (name.endsWith('.class')) {
      let from;
      try { from = sourceFile(fs.readFileSync(path.join(directory, name))); } catch { /* A damaged class file has no source name. */ }
      if (!from) return;
      source = path.posix.join(path.posix.dirname(name), from);
    }
    if (test.has(source) && !main.has(source)) found.add(name);
  });
  return found;
}

module.exports = { sourceFile, testOutput };
