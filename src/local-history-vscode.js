'use strict';

// Local History: writes down what happens to the files of the project and of the consoles, and answers the windows of the workbench.
// What the windows of IntelliJ IDEA 2026.3 show was recorded in _local/qa-0316/observed.md.

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { LocalHistoryStore, OUTSIDE } = require('./local-history-store');
const { linesBefore, split, unifiedPatch } = require('./line-diff');
const { encodePatch } = require('./vcs/patch-encoding');

// SAVE: a save is reported some seconds behind the disk when the PC is busy; one that never is failed.
const SETTLE = 400, START = 4000, SAVE = 10_000;
// What Git wrote into its own log says which of its commands changed the files.
const GIT = [[/^checkout\b/u, 'Git checkout'], [/^merge\b/u, 'Git merge'], [/^cherry-pick\b/u, 'Git cherry-pick'], [/^revert\b/u, 'Git revert'], [/^pull\b/u, 'Git pull'], [/^rebase\b/u, 'Git rebase'], [/^reset\b/u, 'Git reset']];
const kindOfGit = name => ({ 'Git merge': 'merge', 'Git cherry-pick': 'cherry-pick', 'Git revert': 'revert' })[name];
const fold = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
// A scratch file that was made by an earlier version comes back in its tab with the address of the storage.
const isLocal = uri => ['file', 'vscode-userdata'].includes(uri?.scheme) && Boolean(uri.fsPath);

const LINE = /> (\d+) [+-]\d{4}\t(.*)$/u, RESET = 'reset: moving to HEAD';
/** The last line of a log of Git and the one before: { line, time in seconds, text }. */
async function lastOf(file) {
  const log = await fs.promises.open(file).catch(() => undefined);
  if (!log) return [];
  try {
    const { size } = await log.stat(), part = Buffer.alloc(Math.min(size, 4096));
    await log.read(part, 0, part.length, size - part.length);
    return part.toString('utf8').trimEnd().split('\n').slice(-2).reverse().map(line => { const found = LINE.exec(line); return { line, time: Number(found?.[1]), text: found?.[2] ?? '' }; });
  } finally { await log.close(); }
}
/** The command of Git behind changes heard since a time. Its log counts whole seconds and a busy PC tells of files late, so a line not seen before may be some seconds old. */
async function gitAction(root, since, seen = {}) {
  for (let folder = root, last; folder !== last; last = folder, folder = path.dirname(folder)) {
    const stat = await fs.promises.stat(path.join(folder, '.git')).catch(() => undefined);
    if (!stat) continue;
    const place = stat.isDirectory() ? path.join(folder, '.git') : path.resolve(folder, /^gitdir: (.+)$/mu.exec(await fs.promises.readFile(path.join(folder, '.git'), 'utf8').catch(() => ''))?.[1].trim() ?? '.git');
    const [last, before] = await lastOf(path.join(place, 'logs', 'HEAD'));
    if (!last) return undefined;
    const late = last.line === seen.line ? 1000 : 10000; seen.line = last.line;
    if (!(last.time * 1000 >= since - late)) return undefined;
    // A stash writes the changes down and takes them away with a reset, which a busy PC starts some seconds later. A reset behind that one is of
    // its own. All worktrees have the same stashes.
    if (last.text === RESET) {
      const all = path.resolve(place, (await fs.promises.readFile(path.join(place, 'commondir'), 'utf8').catch(() => '.')).trim()), [stash] = await lastOf(path.join(all, 'logs', 'refs', 'stash'));
      if (stash && last.time >= stash.time && last.time - stash.time <= 10 && !(before?.text === RESET && before.time >= stash.time && last.time > before.time)) return 'Git stash';
    }
    return GIT.find(([verb]) => verb.test(last.text))?.[1];
  }
  return undefined;
}

function registerLocalHistory(vscode, { context, limits, settle = SETTLE, start = START, save = SAVE, storage = context.globalStorageUri?.fsPath } = {}) {
  const { workspace, window, commands, Uri } = vscode, stores = new Map(), disposables = [], open = new Map(), saving = new Map();
  const base = uri => path.basename(uri.fsPath);
  // Duration of storing changes, of Advanced Settings. What is over goes when a project is opened.
  const keptDays = () => { const days = workspace.getConfiguration?.('rocketbrain.localHistory')?.get?.('days'); return Number.isInteger(days) && days > 0 ? { days } : {}; };
  // ---- The folders that have a history ----
  const consoles = storage ? ['query-consoles', 'profile-sql-consoles', 'scratches'].map(name => path.join(storage, name)) : [];
  // They are there before the first scratch or console, so that their history starts with it. Where they cannot be made there will be none.
  const made = consoles.filter(folder => { try { return Boolean(fs.mkdirSync(folder, { recursive: true })); } catch { return false; } });
  function store(root, name) {
    const key = fold(root); let found = stores.get(key);
    if (found || !storage) return found;
    // The folders of the consoles are the same for all windows; each project keeps its own history of them.
    const project = workspace.workspaceFolders?.[0]?.uri.fsPath, whose = consoles.some(folder => fold(folder) === key) && project ? `${key}|${fold(project)}` : key;
    const history = new LocalHistoryStore({ root, directory: path.join(storage, 'local-history', createHash('sha256').update(whose).digest('hex').slice(0, 24)), limits: { ...keptDays(), ...limits } });
    const stop = new AbortController(), watcher = workspace.createFileSystemWatcher(new vscode.RelativePattern(Uri.file(root), '**/*'));
    found = { key, root, name, history, stop, watcher, heard: new Map(), since: 0, timer: undefined, git: {} };
    stores.set(key, found);
    for (const event of [watcher.onDidCreate, watcher.onDidChange, watcher.onDidDelete]) event(uri => hear(found, uri.fsPath));
    // The files are read when the window has come up, or with the first change.
    found.begin = setTimeout(() => { void history.scan({ signal: stop.signal }).catch(error => console.error('Local History:', error)); }, start); found.begin.unref?.();
    return found;
  }
  async function close(found) { stores.delete(found.key); clearTimeout(found.timer); clearTimeout(found.begin); found.stop.abort(); found.watcher.dispose(); await found.history.dispose(); }
  function folders() {
    const wanted = new Map();
    if (workspace.isTrusted) for (const folder of workspace.workspaceFolders ?? []) if (folder.uri.scheme === 'file') wanted.set(fold(folder.uri.fsPath), [folder.uri.fsPath, folder.name]);
    for (const folder of consoles) if (fs.existsSync(folder)) wanted.set(fold(folder), [folder, 'Scratches and Consoles']);
    for (const found of [...stores.values()]) if (!wanted.has(found.key)) void close(found);
    for (const [root, name] of wanted.values()) store(root, name);
  }
  const storeOf = file => [...stores.values()].filter(({ history }) => history.relative(file) !== undefined).sort((left, right) => right.root.length - left.root.length)[0];

  // ---- What happens to the files ----
  function hear(found, file) {
    if (found.history.relative(file) === undefined) return;
    if (!found.heard.size) found.since = Date.now();
    found.heard.set(fold(file), file); clearTimeout(found.timer);
    found.timer = setTimeout(() => { void flush(found).catch(error => console.error('Local History:', error)); }, settle);
  }
  async function flush(found) {
    clearTimeout(found.timer);
    // What a save of this window is writing is its own change, although the editor has not reported the save yet.
    const isSaved = ([key]) => !found.doing && Date.now() - (saving.get(key) ?? -Infinity) < save, heard = [...found.heard], saved = heard.filter(isSaved), files = heard.filter(one => !isSaved(one)).map(([, file]) => file), { since } = found;
    found.heard.clear();
    for (const [, file] of saved) await found.history.record([file], `Modify ${path.basename(file)}`);
    if (!files.length) return;
    const name = found.doing ?? await gitAction(found.root, since, found.git).catch(() => undefined);
    await found.history.record(files, name ?? OUTSIDE, { kind: kindOfGit(name) });
  }
  // One entry for what one command did to the files of a folder.
  function together(uris, name, moved) {
    const groups = new Map();
    for (const uri of uris) { const found = isLocal(uri) && storeOf(uri.fsPath); if (found) groups.set(found, [...groups.get(found) ?? [], uri.fsPath]); }
    const work = [...groups].map(([found, files]) => { for (const file of files) found.heard.delete(fold(file)); return found.history.record(moved ? [] : files, name, { moved: moved?.filter(([, to]) => files.includes(to)) }); });
    return Promise.all(work).catch(error => console.error('Local History:', error));
  }
  const several = (uris, verb) => `${verb} ${uris.length === 1 ? base(uris[0]) : `${base(uris[0])} and ${uris.length - 1} more`}`;
  function renamed(files) {
    const [{ oldUri, newUri }] = files, stays = path.dirname(oldUri.fsPath) === path.dirname(newUri.fsPath);
    return files.length > 1 ? several(files.map(({ newUri }) => newUri), 'Move') : stays ? `Rename ${base(oldUri)} to ${base(newUri)}` : `Move ${base(newUri)} to ${path.basename(path.dirname(newUri.fsPath))}`;
  }
  /** A place in the history without a change, such as the start of a build. */
  const mark = (name, { system = false, root } = {}) => Promise.all([...stores.values()].filter(found => root ? found === root : !consoles.some(folder => fold(folder) === found.key)).map(({ history }) => history.label(name, { system })));

  // ---- What the windows ask ----
  const uriOf = given => given instanceof Uri ? given : given?.resourceUri ?? given?.uri;
  const inEditor = () => window.activeTextEditor?.document.uri ?? window.tabGroups?.activeTabGroup?.activeTab?.input?.uri;
  async function show(uri, more = {}) {
    if (!isLocal(uri)) throw Error('Only local files have a history.');
    const found = storeOf(uri.fsPath);
    if (!found) throw Error(`${base(uri)} does not belong to the project.`);
    const file = found.history.relative(uri.fsPath), folder = file === '' || (await fs.promises.stat(uri.fsPath).catch(() => undefined))?.isDirectory() === true;
    if (more.lines && !folder) more.start = `${more.lines[0] + 1}:${more.lines[1]}`;
    if (!folder) await unsaved(found, uri);
    const id = String(Math.random()).slice(2);
    open.set(id, { found, file, folder, lines: more.lines });
    try { return await commands.executeCommand('rocketbrain.desktop.localHistory', { id, title: `Local History: ${file === '' ? found.name : base(uri)}${more.start ? ` ${more.start}` : ''}`, name: base(uri), folder, uri: uri.toString(), project: found.name, base: found.root }); }
    finally { open.delete(id); }
  }
  // Changes that were not saved yet belong to the right side, which is the open document itself.
  const unsaved = async (found, uri) => { if (found.heard.size) await flush(found); return uri; };
  const isText = bytes => !bytes.subarray(0, 8000).includes(0);
  const at = file => { const same = workspace.textDocuments.filter(one => isLocal(one.uri) && fold(one.uri.fsPath) === fold(file)); return same.find(({ uri }) => uri.scheme === 'file') ?? same[0]; };
  const decode = async (bytes, uri) => typeof workspace.decode === 'function' ? workspace.decode(bytes, { uri }) : new TextDecoder().decode(bytes);
  async function contentOf({ found, file }, hash, name = file) {
    if (hash === undefined) return { state: 'none' };
    const bytes = hash === null ? undefined : await found.history.content(hash);
    if (!bytes) return { state: 'lost' };
    return isText(bytes) ? { state: 'text', name, text: await decode(bytes, Uri.file(found.history.absolute(name || file))) } : { state: 'binary', name };
  }
  async function currentOf({ found }, file) {
    const uri = Uri.file(found.history.absolute(file)), document = at(uri.fsPath);
    const bytes = await fs.promises.readFile(uri.fsPath).catch(() => undefined);
    // A document can outlive its file. Only one with unsaved text still stands for it then.
    if (document && (bytes || document.isDirty)) return { state: 'text', text: document.getText(), uri: uri.toString(), name: file };
    return !bytes ? { state: 'none' } : isText(bytes) ? { state: 'text', text: await decode(bytes, uri), uri: uri.toString(), name: file } : { state: 'binary', name: file, uri: uri.toString() };
  }
  /** Both sides of one file. `next`: the right side is the state after the newest of the entries instead of the file as it is now. */
  async function sides(entry, { ids, next, file = entry.file, was, before, after, known }) {
    const { found, lines } = entry;
    if (!known) { const change = (await found.history.changes(file, ids, { next })).find(one => fold(one.file) === fold(file)), old = change ? undefined : await found.history.before(file, ids.at(-1)); ({ was, before, after } = change ?? { was: old.name, before: old.hash, after: old.hash }); }
    const left = await contentOf(entry, before, was ?? file), right = next ? await contentOf(entry, after, file) : await currentOf(entry, file);
    if (!lines || left.state !== 'text' || right.state !== 'text') return { left, right };
    // The lines were chosen in the file as it is now.
    const now = next ? await currentOf(entry, entry.file) : right, part = side => { const [from, to] = linesBefore(side.text, now.text ?? '', ...lines); return { ...side, text: split(side.text).slice(from, to).join('\n'), from, part: true }; };
    return { left: part(left), right: part(right) };
  }
  async function revert(entry, { ids, files, name }) {
    const { found } = entry, chosen = async () => (await found.history.changes(entry.file, ids)).filter(({ file }) => !files || files.includes(file));
    // What was typed and not saved yet goes into the history first, so that it can be brought back.
    for (const document of workspace.textDocuments) if (document.isDirty && isLocal(document.uri) && found.history.relative(document.uri.fsPath) !== undefined && await document.save()) await found.history.record([document.uri.fsPath], `Modify ${base(document.uri)}`);
    const changes = await chosen(), lost = changes.filter(({ before }) => before === null);
    if (lost.length) throw Error(`${path.posix.basename(lost[0].file)} was too large to be kept.`);
    const contents = await Promise.all(changes.map(({ before }) => before === undefined ? undefined : found.history.content(before)));
    if (changes.some(({ before }, index) => before !== undefined && !contents[index])) throw Error('A content of this history is gone.');
    const edit = new vscode.WorkspaceEdit(), saved = [], paths = [];
    for (const [index, { file, was = file, kind }] of changes.entries()) {
      const now = found.history.absolute(file), then = found.history.absolute(was), document = at(now);
      paths.push(now, then);
      if (kind === 'create') { await fs.promises.rm(now, { force: true }); continue; }
      // An open file keeps its editor and can be undone there.
      if (document && now === then && isText(contents[index])) { edit.replace(document.uri, new vscode.Range(0, 0, document.lineCount, 0), await decode(contents[index], document.uri)); saved.push(document); continue; }
      await fs.promises.mkdir(path.dirname(then), { recursive: true });
      if (now !== then) await fs.promises.rm(now, { force: true });
      await fs.promises.writeFile(then, contents[index]);
    }
    found.doing = name;
    try {
      if (saved.length) { if (!await workspace.applyEdit(edit)) throw Error('The open files could not be changed.'); for (const document of saved) await document.save(); }
      for (const file of paths) found.heard.delete(fold(file));
      await found.history.record(paths, name);
    } finally { found.doing = undefined; }
    return { count: changes.length };
  }
  // base: the folder that the names of the patch count from, the one of the history when it is not given.
  async function patch(entry, { ids, next, reverse, file, clipboard, base: from, encoding }) {
    const { found } = entry, changes = await found.history.changes(entry.file, ids, { next }), parts = [];
    if (!changes.length) throw Error('There are no changes for a patch.');
    if (from && !path.isAbsolute(from)) throw Error('Enter the whole path of the base path.');
    const named = name => {
      if (!from) return name; const below = path.relative(path.resolve(from), entry.found.history.absolute(name));
      if (!below || below === '..' || below.startsWith('..' + path.sep) || path.isAbsolute(below)) throw Error(`${name} is not below the base path.`); return below.split(path.sep).join('/');
    };
    for (const change of changes) {
      const left = await contentOf(entry, change.before, change.was ?? change.file), right = next ? await contentOf(entry, change.after, change.file) : await currentOf(entry, change.file);
      if ([left, right].some(({ state }) => state === 'lost' || state === 'binary')) { parts.push({ left: change.file }); continue; }
      const [before, after] = reverse ? [right, left] : [left, right], [was, now] = reverse ? [change.file, change.was ?? change.file] : [change.was ?? change.file, change.file];
      parts.push({ text: unifiedPatch({ file: named(now), was: named(was), before: before.text, after: after.text }) });
    }
    const text = parts.map(part => part.text ?? '').join('');
    if (!text) throw Error('These changes cannot be written as a patch.');
    if (clipboard) await vscode.env.clipboard.writeText(text); else await fs.promises.writeFile(file, await encodePatch(vscode, text, encoding));
    return { files: parts.filter(part => part.text).length, left: parts.filter(part => part.left).length };
  }
  const actions = {
    rows: async (entry, { text, names }) => { if (entry.found.heard.size) await flush(entry.found); return { rows: await entry.found.history.rows(entry.file, { text, names }) }; },
    changes: async (entry, { ids, next }) => ({ changes: await entry.found.history.changes(entry.file, ids, { next }) }),
    sides, revert, patch
  };
  async function ask(request) {
    const entry = open.get(request?.id);
    try { if (!entry || !Object.hasOwn(actions, request.action)) throw Error('The window was closed.'); return await actions[request.action](entry, request) ?? {}; }
    catch (error) { return { error: error.message }; }
  }
  async function label(given) {
    if (!stores.size) throw Error('Open a project first.');
    const name = typeof given === 'string' ? given : await commands.executeCommand('rocketbrain.desktop.putLabel');
    if (typeof name === 'string' && name.trim()) await mark(name.trim());
  }
  const run = work => async (...given) => { try { return await work(...given); } catch (error) { void window.showErrorMessage(`Local History: ${error.message}`); } };
  const selection = () => {
    const editor = window.activeTextEditor; if (!editor) throw Error('Select some lines in an editor first.');
    const { start, end, isEmpty } = editor.selection, last = !isEmpty && end.character === 0 && end.line > start.line ? end.line : end.line + 1;
    return show(editor.document.uri, { lines: [start.line, last] });
  };
  const saves = new Set(), written = async () => { await Promise.all(saves); for (const found of stores.values()) await flush(found); };
  for (const [id, work] of Object.entries({
    show: run(async given => show(uriOf(given) ?? inEditor())), showSelection: run(async () => selection()), putLabel: run(async given => label(given)), ask,
    // Git asks for this before it writes over files: what was saved a moment ago is written down first.
    keep: written,
    showProject: run(async () => { const folder = workspace.workspaceFolders?.find(({ uri }) => uri.scheme === 'file'); if (!folder) throw Error('Open a project first.'); return show(folder.uri); })
  })) disposables.push(commands.registerCommand(`rocketbrain.localHistory.${id}`, work));

  const created = files => together(files, several(files, 'Create'));
  // New makes its files without the editor, which tells of its own ones only.
  disposables.push(commands.registerCommand('rocketbrain.localHistory.created', async files => { if (files?.length) await created(files); }),
    workspace.onWillSaveTextDocument(({ document: { uri } }) => { if (isLocal(uri)) saving.set(fold(uri.fsPath), Date.now()); }),
    workspace.onDidSaveTextDocument(({ uri }) => { saving.delete(fold(uri.fsPath)); if ([...stores.values()].some(({ doing }) => doing)) return; const work = together([uri], `Modify ${base(uri)}`); saves.add(work); void work.finally(() => saves.delete(work)); }),
    workspace.onDidCreateFiles(({ files }) => { void created(files); }), workspace.onDidDeleteFiles(({ files }) => { void together(files, several(files, 'Delete')); }),
    workspace.onDidRenameFiles(({ files }) => { void together(files.map(({ newUri }) => newUri), renamed(files), files.map(({ oldUri, newUri }) => [oldUri.fsPath, newUri.fsPath])); }),
    workspace.onDidChangeWorkspaceFolders(folders), ...(workspace.onDidGrantWorkspaceTrust ? [workspace.onDidGrantWorkspaceTrust(folders)] : []));
  folders();
  // The first look at a folder writes nothing down, so it is taken while the folder is empty.
  for (const folder of made) void stores.get(fold(folder))?.history.scan().catch(error => console.error('Local History:', error));
  return { mark, folders, flush: written, storeOf: file => storeOf(file)?.history,
    dispose: async () => { for (const one of disposables) one.dispose(); await Promise.all([...stores.values()].map(close)); } };
}

module.exports = { registerLocalHistory };
