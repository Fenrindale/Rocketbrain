'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// The workspace of the editor over a real folder, for the tests that count how often it is searched: findFiles as the editor answers it, the
// one watcher, and the events of what the app does itself.

const uri = file => ({ scheme: 'file', authority: '', path: file.replaceAll('\\', '/'), fsPath: file, toString: () => pathToFileURL(file).href });
/** A glob of the editor: **, * and {a,b}. */
const matcher = glob => RegExp(`^${glob.replace(/\*\*\/|\/\*\*$|\*|\{([^}]*)\}|[.+?^$()|[\]\\]/gu, (part, names) => part === '**/' ? '(?:.*/)?' : part === '/**' ? '(?:/.*)?' : part === '*' ? '[^/]*'
  : names === undefined ? `\\${part}` : `(?:${names.split(',').map(name => name.replaceAll('.', '\\.').replaceAll('*', '[^/]*')).join('|')})`)}$`, 'u');
const filesBelow = (folder, below = '') => fs.readdirSync(path.join(folder, below), { withFileTypes: true }).flatMap(item => item.isDirectory() ? filesBelow(folder, `${below}${item.name}/`) : [below + item.name]);

/** Moves a file or a folder. Windows refuses that for a moment while another program, such as a virus scanner, looks into it. */
function rename(from, to) {
  for (let attempt = 1; ; attempt++) {
    try { return fs.renameSync(from, to); } catch (error) { if (attempt === 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt * 20); }
  }
}

/**
 * root: the folder of the project; isWatched: whether the editor watches it. Answers { workspace, searches, fire, disk, app }: the parts of
 * vscode.workspace, the searches so far, fire(event, value), and what another program or the app does with the files, which is told as the
 * editor tells it. A folder comes, goes and moves without a word about the files in it.
 */
function countedDisk(root, { isWatched = true } = {}) {
  const events = new Map(), searches = [], on = name => run => { const list = events.get(name) ?? new Set(); events.set(name, list); list.add(run); return { dispose: () => list.delete(run) }; };
  const fire = (name, value) => { for (const run of [...events.get(name) ?? []]) run(value); }, at = name => path.join(root, ...name.split('/'));
  const write = (name, text = '') => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), text); return at(name); }, move = (from, to) => { fs.mkdirSync(path.dirname(at(to)), { recursive: true }); rename(at(from), at(to)); };
  const workspace = { workspaceFolders: [{ name: 'shop', uri: uri(root), index: 0 }], onDidChangeWorkspaceFolders: on('folders'), onDidChangeConfiguration: on('configuration'), onDidCreateFiles: on('created'), onDidDeleteFiles: on('deleted'), onDidRenameFiles: on('renamed'),
    async findFiles(include, exclude, most = Infinity) {
      const pattern = include.pattern ?? include, bases = include.pattern === undefined ? workspace.workspaceFolders.map(item => item.uri.fsPath) : [include.base], wanted = matcher(pattern), left = exclude ? matcher(exclude) : undefined; searches.push({ bases, pattern }); await undefined;
      return bases.filter(base => fs.existsSync(base)).flatMap(base => filesBelow(base).filter(name => wanted.test(name) && !left?.test(name)).map(name => uri(path.join(base, ...name.split('/'))))).slice(0, most);
    } };
  if (isWatched) workspace.createFileSystemWatcher = (pattern, ...ignored) => { const test = matcher(pattern.pattern ?? pattern), hears = name => run => on(name)(file => { if (test.test(path.relative(root, file.fsPath).replaceAll('\\', '/'))) run(file); });
    const [create, change, remove] = ignored, none = () => ({ dispose() {} }); return { onDidCreate: create ? none : hears('disk new'), onDidChange: change ? none : hears('disk changed'), onDidDelete: remove ? none : hears('disk gone'), dispose() {} }; };
  const disk = {
    write(name, text) { const isNew = !fs.existsSync(at(name)); fire(isNew ? 'disk new' : 'disk changed', uri(write(name, text))); },
    remove(name) { fs.rmSync(at(name), { recursive: true }); fire('disk gone', uri(at(name))); },
    move(from, to) { move(from, to); fire('disk gone', uri(at(from))); fire('disk new', uri(at(to))); }
  }, app = {
    write(name, text) { write(name, text); fire('created', { files: [uri(at(name))] }); },
    remove(name) { fs.rmSync(at(name), { recursive: true }); fire('deleted', { files: [uri(at(name))] }); },
    move(from, to) { move(from, to); fire('renamed', { files: [{ oldUri: uri(at(from)), newUri: uri(at(to)) }] }); }
  };
  return { workspace, searches, on, fire, disk, app, at, uri };
}

module.exports = { countedDisk, rename };
