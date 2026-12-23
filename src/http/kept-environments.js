'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { hearDisk, isSkipped, keepList } = require('../disk-events');
const { contained } = require('../project-files');
const { PRIVATE, PUBLIC, createEnvironments } = require('./environments');

// The environments of request files as the editor asks for them: at every completion and hover, after every edit, and for the bar over the
// text. The folder is searched for their files once and again only after something came, went or was renamed in it; a file is read again when
// it is another one on the disk, and an answer is made again when a text it was made of is another one.

const NOT_SEARCHED = ['.git', 'node_modules', 'build', 'target', 'bin', 'out', '.gradle'], MOST_FILES = 200, MOST_ANSWERS = 40;
const isEnvironment = file => [PUBLIC, PRIVATE].includes(path.basename(file));

/** draftOf: the text of a file that is open with changes. heard(file, what): what src/disk-events.js tells, once it counts here. */
function keepEnvironments(vscode, { draftOf = () => undefined, heard = () => {} } = {}) {
  const { workspace } = vscode, texts = new Map(), answers = new Map(), own = () => (workspace.workspaceFolders ?? []).filter(item => item.uri.scheme === 'file').map(item => item.uri.fsPath);
  let found = [];
  // A folder is told of without its files. What was away only for the moment of the search, as when a program replaces a file, is told of as changed.
  function isNews(file, what) {
    if (what !== 'changed') return true;
    return isEnvironment(file) ? !found.some(folder => path.relative(folder, path.dirname(file)) === '') : found.some(folder => contained(file, folder));
  }
  const disk = hearDisk(vscode, (file, what) => {
    if (isEnvironment(file)) texts.delete(file);
    if (list.isKept && isNews(file, what) && !isSkipped(own(), file, NOT_SEARCHED)) forget();
    heard(file, what);
  });
  // The folders of the project that hold environments.
  const list = keepList(disk, async () => { const files = await workspace.findFiles(`**/{${PUBLIC},${PRIVATE}}`, `**/{${NOT_SEARCHED}}/**`, MOST_FILES); return found = [...new Set(files.map(uri => path.dirname(uri.fsPath)))].sort(); });
  function forget() { found = []; list.forget(); }
  const subscriptions = [disk, workspace.onDidChangeWorkspaceFolders?.(forget), workspace.onDidChangeConfiguration?.(event => { if (['files.exclude', 'search'].some(name => event.affectsConfiguration(name))) forget(); })];

  async function read(file) {
    const draft = draftOf(file); if (draft !== undefined) return draft;
    let about; try { about = await fs.promises.stat(file); } catch (error) { texts.delete(file); if (error.code === 'ENOENT') return undefined; throw error; }
    const stamp = `${about.mtimeMs} ${about.ctimeMs} ${about.size}`, kept = texts.get(file); if (kept?.stamp === stamp) return kept.text;
    try { const text = await fs.promises.readFile(file, 'utf8'); texts.set(file, { stamp, text }); return text; } catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
  }
  async function answer(kind, name, file, root, others = []) {
    const key = JSON.stringify([kind, name, file, root, others]), old = answers.get(key), isSame = async ([from, text]) => await read(from).catch(() => null) === text;
    if (old && (await Promise.all([...old.from].map(isSame))).every(Boolean)) return old.value;
    const from = new Map(), environments = createEnvironments(async item => { const text = await read(item); from.set(item, text); return text; });
    let value = await (kind === 'list' ? environments.list(file, root, others) : environments.values(name, file, root, others));
    // Who asks for the values wants to know as well which of them the file for everybody holds.
    if (kind === 'values') value = { ...value, publicText: from.get(value.files.public) };
    answers.delete(key); answers.set(key, { from, value }); if (answers.size > MOST_ANSWERS) answers.delete(answers.keys().next().value); return value;
  }
  return { folders: list.now, forget, disk, list: (file, root, others) => answer('list', '', file, root, others), values: (name, file, root, others) => answer('values', name, file, root, others), dispose() { for (const item of subscriptions) item?.dispose(); } };
}

module.exports = { NOT_SEARCHED, isEnvironment, keepEnvironments };
