'use strict';

const path = require('node:path');
const { contained } = require('./project-files');

// What a feature read from the folders of the project can only be kept as long as somebody says when it is another one.

// So long a list counts without another look, in ms.
const OLD = 10_000;
const isLocal = uri => uri?.scheme === 'file' && !uri.authority;
const slashed = name => name.replaceAll('\\', '/');

/** A pattern of the editor as a test for paths with slashes: true for what it names and for everything below that. */
function matcher(pattern) {
  let braces = 0;
  const source = pattern.replace(/\/(?:\*\*)?$/u, '').replace(/\*\*\/|\*+|\[[^\]/]+\]|[^\w/]/gu, part => {
    if (part === '**/') return '(?:.*/)?';
    if (part[0] === '*') return part === '*' ? '[^/]*' : '.*';
    if (part === '?') return '[^/]';
    if (part === '{') { braces++; return '(?:'; }
    if (part === '}' && braces) { braces--; return ')'; }
    if (part === ',' && braces) return '|';
    if (part.length > 2 && part[0] === '[') return part.replace('[!', '[^');
    return /[$^.+()[\]{}|]/u.test(part) ? `\\${part}` : part;
  });
  // What cannot be read may leave out everything.
  try { const test = RegExp(`^${source}(?:/.*)?$`, process.platform === 'linux' ? 's' : 'is'); return name => test.test(name); } catch { return () => true; }
}

const isBelow = (parts, folders) => parts.some(names => names.every(name => folders.includes(name)));
/**
 * The patterns of files.watcherExclude for one folder of the project, as { folder, pattern, base, parts, test }. base: the folder below which
 * all of it lies; parts: the names that each part below the folder of the project stands for, none when a slash stands in braces, since such a
 * pattern is several in one. Nobody keeps what Git and Mercurial have for themselves.
 */
function exclusionsIn(workspace, uri) {
  if (!isLocal(uri)) return [];
  const folder = uri.fsPath, patterns = workspace.getConfiguration?.('files', uri)?.get?.('watcherExclude') ?? {};
  return Object.keys(patterns).filter(key => key && patterns[key] === true).map(key => {
    const isWhole = path.isAbsolute(key), pattern = slashed(key).replace(/^(?:\.\/)+/u, ''), all = pattern.split('/'), glob = all.findIndex(part => /[*?[{]/u.test(part));
    const fixed = all.slice(0, glob < 0 ? all.length : glob), base = isWhole ? path.resolve(`${fixed.join('/')}/`) : path.join(folder, ...fixed), test = matcher(pattern);
    const below = /\{[^}]*\//u.test(pattern) ? [] : !isWhole ? all : contained(folder, base) ? [...path.relative(folder, base).split(path.sep), ...all.slice(fixed.length)] : [];
    return { folder, pattern, base, parts: below.map(part => /^\{[^{}]*\}$/u.test(part) ? part.slice(1, -1).split(',') : [part]), test: file => test(slashed(isWhole ? file : path.relative(folder, file))) };
  }).filter(({ parts }) => !isBelow(parts, ['.git', '.hg']));
}

/**
 * Calls `hear(file, what)` for every file and folder of the project that is 'new', 'gone' or 'changed': at once when the app did it, and as
 * soon as the editor sees it on the disk when Git, a build or another program did. Much is told twice, and a folder that comes or goes with
 * its files is told without them. Once the editor watches other folders than before, those of the project are told as new.
 * Answers { isWatching, isMissed, mayMiss, dispose }.
 * isWatching: whether the disk is watched. Without that nothing may be kept. Of a network share, and the folders of WSL are one, only some
 * things are told.
 * isMissed(file): whether nothing is told of this file of the project, because files.watcherExclude leaves it out.
 * mayMiss(folder, leftOut): whether that is so of something in or below this folder, apart from what lies below folders with the left out names.
 */
function hearDisk(vscode, hear, { changes = true } = {}) {
  const { workspace } = vscode, subscriptions = [], on = (event, run) => { const item = event?.(run); if (item) subscriptions.push(item); };
  const folders = () => (workspace.workspaceFolders ?? []).map(folder => folder.uri), tell = what => uri => { if (uri?.scheme === 'file') hear(uri.fsPath, what); };
  on(workspace.onDidCreateFiles, ({ files }) => files.forEach(tell('new')));
  on(workspace.onDidDeleteFiles, ({ files }) => files.forEach(tell('gone')));
  on(workspace.onDidRenameFiles, ({ files }) => { for (const { oldUri, newUri } of files) { tell('gone')(oldUri); tell('new')(newUri); } });
  const watcher = workspace.createFileSystemWatcher?.('**/*', false, !changes, false);
  if (watcher) { on(watcher.onDidCreate, tell('new')); on(watcher.onDidDelete, tell('gone')); if (changes) on(watcher.onDidChange, tell('changed')); subscriptions.push(watcher); }

  let exclusions; const look = () => { exclusions = folders().flatMap(uri => exclusionsIn(workspace, uri)); }, signs = () => JSON.stringify(exclusions);
  const isMissed = file => exclusions.some(({ folder, test }) => contained(folder, file) && test(file));
  look(); on(workspace.onDidChangeWorkspaceFolders, look);
  on(workspace.onDidChangeConfiguration, () => { const before = signs(); look(); if (signs() !== before) folders().forEach(tell('new')); });
  return {
    get isWatching() { return Boolean(watcher) && folders().every(uri => isLocal(uri) && !(exclusions.length && isMissed(uri.fsPath))); },
    isMissed,
    mayMiss: (folder, leftOut = []) => exclusions.some(({ base, parts }) => (contained(base, folder) || contained(folder, base)) && !isBelow(parts, leftOut)),
    dispose() { for (const item of subscriptions.splice(0)) item.dispose(); }
  };
}

/**
 * A list that search() makes of the project, kept until forget(). Not every change is told: nobody hears of what lies below a linked folder or
 * is named in files.watcherExclude, and the editor drops events when there are too many. So a list that is some seconds old is still the
 * answer, but another one is made behind it. disk: what hearDisk answers, or something else that says isWatching.
 */
function keepList(disk, search) {
  let list, next;
  const start = () => ({ at: Date.now(), found: (async () => search())() }), forget = () => { list = undefined; next = undefined; };
  function now() {
    if (!list || !disk.isWatching) {
      const own = start(); list = own; next = undefined;
      own.found.catch(() => { if (list === own) forget(); });
    } else if (!next && Date.now() - list.at >= OLD) {
      const own = start(); next = own;
      own.found.then(() => { if (next === own) { list = own; next = undefined; } }, () => { if (next === own) { list.at = Date.now(); next = undefined; } });
    }
    return list.found;
  }
  return { now, forget, get isKept() { return Boolean(list); } };
}

/** Whether a search of the folders that leaves out everything below the named ones passes a file by. */
const isSkipped = (folders, file, names) => folders.filter(folder => contained(folder, file)).every(folder => path.relative(folder, file).split(path.sep).some(part => names.includes(part)));

/** Whether a file stands in a folder with one of these names. The project itself may stand in one: that does not count for its files. */
function isWithin(workspace, file, names) {
  const folders = (workspace.workspaceFolders ?? []).map(({ uri }) => uri.fsPath).filter(folder => contained(folder, file)), places = folders.map(folder => path.relative(folder, file));
  return (places.length ? places : [file]).every(place => place.toLowerCase().split(path.sep).some(part => names.includes(part)));
}

module.exports = { OLD, hearDisk, isSkipped, isWithin, keepList };
