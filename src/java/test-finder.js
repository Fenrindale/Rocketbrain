'use strict';

// Which tests belong to a class and which classes a test is about, found by their names in the whole project
// (_local/qa-0336/observed.md). Only files whose name fits are read; a class in the file of another one is asked of the Java engine.

const fs = require('node:fs/promises');
const path = require('node:path');
const M = require('./class-members');
const { TEST_CASE } = require('./create-test');
const { sourceTestMarks } = require('./test-marks');
const { pointAt } = require('./usage-target');

const SKIPPED = '**/{.git,.idea,.gradle,.metadata,node_modules,target,build,out,bin,dist}/**';
const MOST_FILES = 400, MOST_NAMES = 60, MOST_ASKED = 24, MOST_SIGNS = 1024 * 1024, WAIT = 3000;

const simple = name => String(name ?? '').replace(/<[\s\S]*$/u, '').trim();
/** The classes of a text that a test library runs. */
function testsIn(text, file = M.source(text)) {
  const marks = new Set((sourceTestMarks(text) ?? []).filter(item => item.kind === 'class').map(item => item.binary)), imports = M.importsOf(file);
  const isCase = own => { const parent = simple(own.head.extends?.items[0]?.text); return parent === TEST_CASE || parent === 'TestCase' && imports.some(item => item.name === TEST_CASE || item.name === 'junit.framework.*'); };
  return M.classesOf(file).filter(own => !own.node.parent && (marks.has(own.name) || isCase(own)));
}

/** The words of a name: "Calc", "Fixes", "Test". */
const wordsOf = name => name.match(/\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lu}+|\p{N}+|[^\p{L}\p{N}]+|\p{L}+/gu) ?? [];
/** Names that stand in a name as whole words beside each other: those of more words first, then by name. IntelliJ IDEA
 * 2026.3 listed CalcFixes, Calc, Fixes for CalcFixesTest and Calc, Sums for SumsCalcChecks (_local/qa-0336, qa-0343). */
function namesWithin(name) {
  const words = wordsOf(name), found = new Map();
  for (let from = 0; from < words.length; from++) for (let to = words.length; to > from; to--) { const item = words.slice(from, to).join(''); found.set(item, Math.max(found.get(item) ?? 0, to - from)); }
  found.delete(name);
  return [...found.keys()].filter(item => /^[\p{L}_$]/u.test(item)).sort((a, b) => found.get(b) - found.get(a) || (a < b ? -1 : 1)).slice(0, MOST_NAMES);
}
/** Where the name of the class stands first, then the shorter names. */
const testOrder = (name, home) => (a, b) => a.name.indexOf(name) - b.name.indexOf(name) || a.name.length - b.name.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || Number(b.package === home) - Number(a.package === home) || (a.package < b.package ? -1 : 1);
const subjectOrder = names => (a, b) => names.indexOf(a.name) - names.indexOf(b.name) || (a.package < b.package ? -1 : 1);

const soon = (work, time) => { let timer; return Promise.race([work, new Promise(resolve => { timer = setTimeout(resolve, time); })]).finally(() => clearTimeout(timer)); };

function createTestFinder(vscode) {
  const opened = uri => vscode.workspace.textDocuments.find(item => !item.isClosed && item.uri.toString() === uri.toString());
  async function read(uri) {
    const open = opened(uri); if (open) return open.getText();
    const { size } = await fs.stat(uri.fsPath); return size > MOST_SIGNS ? undefined : (await fs.readFile(uri.fsPath, 'utf8')).replace(/^﻿/u, '');
  }
  /** Classes of files. wanted: answers those of a file that count. */
  async function classesIn(uris, wanted) {
    const found = await Promise.all(uris.map(async uri => {
      try {
        const text = await read(uri); if (text === undefined) return [];
        const file = M.source(text);
        return wanted(text, file).map(own => ({ uri, name: own.name, path: own.path, package: file.package, kind: own.kind, at: pointAt(text, own.node.name[0]), end: pointAt(text, own.node.name[1]) }));
      } catch { return []; }
    }));
    return found.flat();
  }
  const files = pattern => vscode.workspace.findFiles(pattern, SKIPPED, MOST_FILES);

  /** The tests of a class: {uri, name, package, kind, at, end}. */
  async function testsOf(name, home) {
    const uris = (await files(`**/*${name}*.java`)).filter(uri => path.basename(uri.path, '.java').includes(name));
    const found = await classesIn(uris, (text, file) => testsIn(text, file).filter(own => own.name.includes(name) && own.name !== name));
    return found.sort(testOrder(name, home));
  }
  /** The classes that a test is about. */
  async function subjectsOf(name) {
    const names = namesWithin(name); if (!names.length) return [];
    const known = new Set(names), uris = new Map((await files(names.length > 1 ? `**/{${names.join(',')}}.java` : `**/${names[0]}.java`)).map(uri => [uri.toString(), uri]));
    // Classes that stand in the file of another one, or in a class.
    const others = await soon(Promise.all(names.slice(0, MOST_ASKED).map(one => Promise.resolve(vscode.commands.executeCommand('vscode.executeWorkspaceSymbolProvider', one)).then(list => (list ?? []).filter(item => item.name === one), () => []))), WAIT).catch(() => undefined) ?? [];
    for (const { location } of others.flat()) if (location?.uri?.scheme === 'file' && /\.java$/iu.test(location.uri.path) && vscode.workspace.getWorkspaceFolder(location.uri)) uris.set(location.uri.toString(), location.uri);
    const found = await classesIn([...uris.values()], (text, file) => { const tests = new Set(testsIn(text, file)); return M.classesOf(file).filter(own => known.has(own.name) && !tests.has(own)); });
    return found.sort(subjectOrder(names));
  }
  return { testsOf, subjectsOf };
}

module.exports = { createTestFinder, namesWithin, testsIn, wordsOf };
