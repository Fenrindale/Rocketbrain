'use strict';

// The extension side of the Git tool window (desktop/workbench/rocketbrainGitWindow.ts): it keeps the list of commits of every Log
// tab, answers the window's questions and runs its actions. One command carries them all, so that the window needs no other.

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { issueRules: rulesOf, issueSegments } = require('./issue-links');
const data = require('./git-log-data');
const model = require('./git-tool-window-model');
const { createActions } = require('./git-log-actions');
const { foldersOf, keepGitState } = require('./git-kept-state');
const selection = require('./git-selection-history');
const shelf = require('./git-shelf');
const patches = require('./git-patch');
const { encodePatch } = require('./patch-encoding');
const changelists = require('./git-changelists');
const { createCommitChecks } = require('./commit-checks-vscode');
const { createGitChecks } = require('./commit-git-checks');
const { detectedGit, followGitProgram } = require('./git-program');
const { changeGitSettings, gitSettings } = require('./git-settings');
const { createSigning } = require('./git-signing');
const { createGitSearch } = require('./git-search');

const REQUEST = 'rocketbrain.gitWindow.request', CHANGED = 'rocketbrain.desktop.gitWindowChanged', VIEW = 'rocketbrain.gitLog';
const NONE = 'rocketbrain-no-revision', SHELF = 'rocketbrain-shelf', PATCHED = 'rocketbrain-patched';
const FAVORITES = 'rocketbrain.gitWindow.favorites', CONSOLE_LIMIT = 2000, SELECTION_LIMIT = 200, UNVERSIONED_LIMIT = 5000, STASH_LIMIT = 500;
// More comparisons in other programs than this are asked about first.
const MANY = 10;
// The preview of a History tab shows a file up to this many characters; a bigger one is shown as binary content.
const PREVIEW_LIMIT = 5 * 1024 * 1024;
// The lists of the Git extension. It makes them anew for each question, so the files in them are compared.
const CHANGES = ['mergeChanges', 'indexChanges', 'workingTreeChanges', 'untrackedChanges'];
const isSameChanges = (lists, before) => lists.every((list, at) => list.length === before[at].length && list.every(({ uri, status }, index) => status === before[at][index].status && uri?.path === before[at][index].uri?.path));
// What changes the files on the disk or takes them as they are there.
const TAKES_FILES = { ops: new Set(['commitBefore', 'shelve', 'unshelve', 'createPatch', 'applyPatch', 'patchBack', 'patchShelf', 'files']), actions: new Set(['checkout', 'newBranch', 'merge', 'rebase', 'checkoutRebase', 'pull', 'pullWith', 'mergeWith', 'rebaseWith', 'stash', 'unstash', 'add', 'rollback',
  'commitFiles', 'update', 'updateProject', 'cherryPick', 'revert', 'reset', 'undoCommit', 'reword', 'drop', 'squash', 'rebaseFrom', 'extractChanges', 'dropChanges', 'moveBack', 'abort', 'proceed', 'skip', 'finishConflicts']) };
const pad = (value, size = 2) => String(value).padStart(size, '0');
const stamp = date => `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;

function registerGitWindow(context, vscode, { getMode = () => 'intellij', getMappedGitRoots = () => null, gitApi } = {}) {
  let disposed = false, repositories = [], isOld = true;
  const tabs = new Map(), console_ = [], listeners = [], heard = new Set();
  // Settings > Version Control > Issue Navigation: the patterns that turn commit message text into links.
  const issueRules = () => rulesOf(vscode.workspace.getConfiguration?.('rocketbrain.vcs')?.get?.('issueNavigation', []));
  const trusted = () => !disposed && vscode.workspace.isTrusted;
  const notify = (what, details = {}) => {
    if (disposed) return;
    if (what === 'repository') isOld = true;
    if (what !== 'console') for (const listener of [...heard]) listener();
    void Promise.resolve(vscode.commands.executeCommand(CHANGED, { what, ...details })).catch(() => {});
  };
  const settings = () => gitSettings(vscode), actions = createActions({ settings, report: entry => {
    console_.push({ time: stamp(entry.time), root: entry.root, args: entry.args, output: entry.output, failed: entry.code !== 0 });
    if (console_.length > CONSOLE_LIMIT) console_.splice(0, console_.length - CONSOLE_LIMIT);
    notify('console');
  } });
  const checks = createCommitChecks(vscode, { git: (root, args, options) => data.git(root, args, options), isJava: () => getMode() === 'intellij', isDisposed: () => disposed });
  const search = createGitSearch({ git: data.git, repositories: async () => isOld || !repositories.length ? refreshRepositories() : repositories });
  const gitChecks = createGitChecks({ actions, settings }), signing = createSigning({ actions });
  // The originals write what is typed to the disk before Git works with the files, so that nothing on the screen is missing in a commit, a
  // stash or a shelf. A file of the commit that cannot be saved stops it.
  async function save(root, paths = [], isOverwritten = false) {
    const isTyped = (vscode.workspace.textDocuments ?? []).some(document => document.isDirty); await vscode.workspace.saveAll?.(false); const wanted = new Set(paths.map(file => path.join(root, file).toLowerCase()));
    const left = (vscode.workspace.textDocuments ?? []).find(document => document.isDirty && document.uri.scheme === 'file' && wanted.has(document.uri.fsPath.toLowerCase()));
    if (left) throw Error(`${path.basename(left.uri.fsPath)} has text that could not be saved. Save it first.`);
    // Local History has it before Git writes over it. Where there is none nothing is kept.
    if (isTyped || isOverwritten) await vscode.commands.executeCommand('rocketbrain.localHistory.keep').then(undefined, error => console.error('Local History:', error));
  }
  const api = gitApi ?? (async () => {
    const extension = vscode.extensions?.getExtension?.('vscode.git');
    if (!extension) return null;
    return (extension.isActive ? extension.exports : await extension.activate())?.getAPI?.(1) ?? null;
  });

  // Whether there are changes that Git knows, from what the Git extension read last. Without it nobody knows.
  async function hasChanges(root) {
    const git = await api().catch(() => null), place = path.resolve(root).toLowerCase(), repo = git?.repositories?.find(item => item.rootUri?.fsPath && path.resolve(item.rootUri.fsPath).toLowerCase() === place);
    return repo?.state ? { hasChanges: ['mergeChanges', 'indexChanges', 'workingTreeChanges'].some(name => (repo.state[name] ?? []).some(change => change?.status !== 7)) } : {};
  }
  async function refreshRepositories() {
    repositories = trusted() ? await model.workspaceRepositories(vscode.workspace.workspaceFolders || [],
      getMode() === 'intellij' ? getMappedGitRoots() : null) : [];
    isOld = false; return repositories;
  }
  const namesOf = text => text.split('\0').filter(Boolean), headOf = async root => (await actions.git(root, ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { allow: [1, 128], quiet: true })).out.trim();
  /** Every change that Git knows, against the last commit if there is one. */
  const changedFiles = async (root, head) => head ? data.parseFiles(await data.git(root, ['diff', '--name-status', '-z', '--find-renames', '--no-ext-diff', head, '--']))
    : namesOf(await data.git(root, ['ls-files', '-z', '--cached'])).map(file => ({ status: 'A', path: file }));
  const looseFiles = async root => namesOf(await data.git(root, ['ls-files', '-z', '--others', '--exclude-standard']));
  /**
   * The changes of the whole project for the TODO tool window (docs/desktop-05630-todo-changelist.md): the name of the changelist that takes new
   * changes, its files that are there, and [file, status] of every file that is not as Git has it; ? is a file that Git does not know. Each
   * repository has lists of its own, and the first one gives the name. Nothing without a repository.
   */
  async function activeChanges() {
    const known = isOld ? await refreshRepositories() : repositories; if (!known.length) return undefined;
    const read = await Promise.all(known.map(async ({ root }) => {
      const at = changelists.began(root), [files, loose] = await Promise.all([headOf(root).then(head => changedFiles(root, head)), looseFiles(root)]);
      const [list] = await changelists.read(runner(root), root, files, at), own = new Set(list.paths), whole = file => path.join(root, file);
      return { name: list.name, files: files.filter(({ status, path: file }) => status !== 'D' && own.has(file)).map(({ path: file }) => whole(file)),
        states: [...files.map(({ status, path: file }) => [whole(file), status]), ...loose.map(file => [whole(file), '?'])] };
    }));
    return { name: read[0].name, files: read.flatMap(({ files }) => files), states: read.flatMap(({ states }) => states) };
  }
  async function repository(key) {
    if (!trusted()) throw Error('Trust the project to use Git.');
    let found = repositories.find(item => item.key === key);
    if (!found) { await refreshRepositories(); found = repositories.find(item => item.key === key); }
    if (!found) throw Error('The Git repository is not in this project any more.');
    return found;
  }
  // Where a patch goes: the repository, or the first folder of a project that has none.
  const pasted = new Set(), held = new Map(), outside = root => ({ GIT_CEILING_DIRECTORIES: path.dirname(root) });
  async function patchPlace(key) {
    if (key) return repository(key);
    if (!trusted()) throw Error('Trust the project to apply a patch.');
    const folder = vscode.workspace.workspaceFolders?.find(item => item.uri.scheme === 'file');
    if (!folder) throw Error('Open a project to apply a patch.');
    return { root: folder.uri.fsPath, plain: true };
  }
  // What was there before a patch that left conflicts.
  function patchHeld(back, name) {
    const found = held.get(back); if (!found) throw Error('The files from before the patch are not there any more.');
    if (name !== undefined && !found.kept.files.some(item => item.name === name)) throw Error('The patch has no such file.'); return found;
  }
  // The base path of whole commits: all of their files have to be below it, or the patch would be without some of them.
  async function commitsBase(root, base, { ids, files }) {
    if (typeof base !== 'string' || !base.trim()) return [];
    return patches.basePath(root, base, files ?? (await data.readDetails(root, ids, { toParents: false })).flatMap(item => patches.namesOf(item.files)));
  }
  // make: writes the patch to a file, or gives its text without one. A patch that cannot be written in the encoding leaves no file.
  async function writePatch({ file, encoding }, make) {
    if (file === undefined || file === null) return make(undefined);
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Enter the file of the patch.');
    const place = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-patch-')), made = path.join(place, 'made.patch');
    try { await make(made); const bytes = await encodePatch(vscode, await fs.readFile(made), encoding); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes); return file; } finally { await fs.rm(place, { recursive: true, force: true }); }
  }
  const savedFavorites = () => context.workspaceState?.get(FAVORITES) ?? {};
  // main and master, and the ones of the remotes, are favorites until their star is taken away.
  function favorites(root, refs) {
    const saved = savedFavorites()[root] ?? {}, names = [...refs.local, ...refs.remote].map(item => item.name);
    return names.filter(name => saved[name] ?? /^(?:[^/]+\/)?(?:main|master)$/.test(name));
  }

  const relative = (root, file) => path.relative(root, file).split(path.sep).join('/');
  const absolute = (root, file) => {
    const target = path.resolve(root, ...String(file).split('/')), inside = path.relative(root, target);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) throw Error('Select a file of this repository.');
    return target;
  };
  const runner = root => (args, options) => actions.git(root, args, options);
  // The files that came back go to the changelist of the window that asked for them.
  const listed = async (root, paths, list) => { if (list && paths.length) await changelists.move(runner(root), root, { ...list, paths }); };
  async function revisionUri(root, file, id) {
    if (!id) return vscode.Uri.from({ scheme: NONE, path: '/' + file });
    const git = await api();
    if (!git) throw Error('Enable the Git extension to see revisions.');
    return git.toGitUri(vscode.Uri.file(absolute(root, file)), id);
  }
  // The texts of Show Difference of Apply Patch, by the query of their address; the last 20 are kept.
  const patched = new Map();
  // The comparison tabs with a list of files behind them (gitThrough of rocketbrainGitDialogs.ts), by their two sides: Compare Next File
  // (Alt+Shift+Right) and Compare Previous File (Alt+Shift+Left) go on in the same place.
  const compared = new Map(), sidesOf = tab => tab?.input?.original && tab.input.modified ? `${tab.input.original}\n${tab.input.modified}` : '';
  const activeTab = () => vscode.window.tabGroups?.activeTabGroup?.activeTab;
  let nextTold = false, previousTold = false, filesTold = '';
  const tellCompared = async () => {
    const found = compared.get(sidesOf(activeTab())), next = !!found?.among[found.at + 1], previous = !!found?.among[found.at - 1];
    // The tools above the comparison say which of the files it shows, as "1/3 files".
    const files = found ? `${found.at + 1}/${found.among.length} files` : '';
    if (files !== filesTold) { filesTold = files; await vscode.commands.executeCommand('setContext', 'rocketbrain.vcs.compareFiles', files); }
    if (next !== nextTold) { nextTold = next; await vscode.commands.executeCommand('setContext', 'rocketbrain.vcs.compareNext', next); }
    if (previous !== previousTold) { previousTold = previous; await vscode.commands.executeCommand('setContext', 'rocketbrain.vcs.comparePrevious', previous); }
  };
  const compare = async (request, before, after, title) => {
    const { op, key, among, at, tab } = request, sides = `${before}\n${after}`; compared.delete(sides);
    if (Array.isArray(among) && among[at]) { compared.set(sides, { op, key, among, at }); if (compared.size > 100) compared.delete(compared.keys().next().value); }
    await vscode.commands.executeCommand('vscode.diff', before, after, title, { preview: tab !== true }); await tellCompared();
    return true;
  };
  // Several chosen files (gitThrough): each one that goes to a program of External Diff Tools (docs/desktop-05900-external-diff-tools.md) gets one of
  // its own at once. The others stay in one tab, one behind the other. False when none goes out.
  const compareEach = async request => {
    const { op, key, among, tab } = request, outside = [], here = [];
    for (const item of among) (await vscode.commands.executeCommand('rocketbrain.desktop.externalDiffTool', 'diff', item.file?.path ?? item.path) ? outside : here).push(item);
    if (!outside.length) return false;
    if (outside.length > MANY && await vscode.window.showWarningMessage(`Compare ${outside.length} files in other programs?`, { modal: true, detail: 'A program starts for each of them.' }, 'Compare') !== 'Compare') return true;
    for (const item of outside) await handlers[op]({ ...item, op, key });
    if (here.length) await handlers[op]({ ...here[0], op, key, tab, ...here.length > 1 ? { among: here, at: 0 } : {} });
    return true;
  };
  const compareFile = async by => {
    const tab = activeTab(), found = compared.get(sidesOf(tab)), target = found?.among[found.at + by]; if (!target) return false;
    try { await handlers[found.op]({ ...target, op: found.op, key: found.key, among: found.among, at: found.at + by, tab: !tab.isPreview }); }
    catch (error) { void vscode.window.showErrorMessage(String(error?.message ?? error)); return false; }
    // A tab that was kept makes room for the one that took its place.
    if (!tab.isPreview && activeTab() !== tab) await Promise.resolve(vscode.window.tabGroups.close(tab)).catch(() => undefined);
    return true;
  };

  const handlers = {
    // Repositories, branches, tags and the stars of a repository.
    async open({ key } = {}) {
      await refreshRepositories();
      const repo = repositories.find(item => item.key === key) ?? repositories[0];
      if (!repo) return { repositories: [], trusted: vscode.workspace.isTrusted };
      const refs = await data.readRefs(repo.root);
      const user = await actions.git(repo.root, ['config', '--get-regexp', '^user\\.(name|email)$'], { allow: [1], quiet: true });
      const value = name => new RegExp(`^user\\.${name} (.*)$`, 'm').exec(user.out)?.[1]?.trim() ?? '';
      const names = await data.recentBranches(repo.root, refs);
      return { repositories: repositories.map(item => ({ key: item.key, name: path.basename(item.root), root: item.root })), key: repo.key, name: path.basename(repo.root),
        root: repo.root, ...names, refs, favorites: favorites(repo.root, refs), user: { name: value('name'), email: value('email') }, during: await actions.state(repo.root), ...await hasChanges(repo.root), settings: settings() };
    },
    // Reads the commits of a Log tab with its filters. The rows follow one by one. options.linear: Collapse Linear Branches.
    async log({ tab, key, filters = {}, options = {} }) {
      const repo = await repository(key), refs = await data.readRefs(repo.root);
      // Settings > Version Control > Confirmation: Limit history to, for the History of a file or a folder.
      const own = settings(), { history = false, linear = false, ...how } = options; if (history === true && own.limitHistory) how.limit = own.historyRows;
      const [{ commits: whole, truncated }, inHead, missing, open] = await Promise.all([data.readLog(repo.root, refs, filters, how), data.reachable(repo.root, refs),
        options.cherry ? data.missing(repo.root, refs, options.cherry) : null, data.rewritable(repo.root, refs, own.protectedBranches)]);
      const marks = new Map(), mark = (id, value) => marks.set(id, [...(marks.get(id) ?? []), value]);
      if (refs.head && !refs.branch) mark(refs.head, { kind: 'head', name: 'HEAD' });
      for (const item of refs.local) mark(item.commit, { kind: 'local', name: item.name, current: item.current, upstream: item.upstream });
      for (const item of refs.remote) mark(item.commit, { kind: 'remote', name: item.name });
      for (const item of refs.tags) mark(item.commit, { kind: 'tag', name: item.name });
      const commits = linear === true ? data.collapseLinear(whole, id => marks.has(id) || id === refs.head) : whole, graph = data.createGraph(commits, { headRank: data.headRank(refs) });
      tabs.set(tab, { key, refs, commits, graph, inHead, missing, marks, open, rules: issueRules(), ...commits === whole ? {} : { whole } });
      return { count: commits.length, truncated, usual: graph.usualWidth(), head: graph.rowOf(refs.head) ?? -1 };
    },
    rows({ tab, from, to, longEdges }) {
      const state = tabs.get(tab);
      if (!state) return [];
      return state.graph.rows(from, Math.min(to, from + 400), { longEdges }).map(row => {
        const commit = state.commits[row.row], links = state.rules.length ? issueSegments(commit.subject, state.rules) : [];
        return { ...row, id: commit.id, parents: commit.parents.length, subject: commit.subject, author: commit.author, email: commit.email,
          committer: commit.committer, date: commit.authored, committed: commit.committed, refs: state.marks.get(commit.id) ?? [],
          head: commit.id === state.refs.head, current: state.inHead.has(commit.id), open: state.open.has(commit.id), faded: !!state.missing && !state.missing.has(commit.id), ...links.some(part => part.url) ? { links } : {} };
      });
    },
    // The row of a branch, a tag, HEAD or the beginning of a hash.
    async find({ tab, revision }) {
      const state = tabs.get(tab), text = String(revision ?? '').trim();
      if (!state || !text) return { row: -1 };
      const named = [...state.refs.local, ...state.refs.remote, ...state.refs.tags].find(item => item.name === text)?.commit ?? (text === 'HEAD' ? state.refs.head : null);
      const row = named ? state.graph.rowOf(named) ?? -1 : /^[0-9a-f]{4,64}$/i.test(text) ? state.commits.findIndex(commit => commit.id.startsWith(text.toLowerCase())) : -1;
      // Collapse Linear Branches left it out.
      const isHidden = row < 0 && !named && /^[0-9a-f]{4,64}$/i.test(text) && !!state.whole?.some(commit => commit.id.startsWith(text.toLowerCase()));
      return { row, id: row >= 0 ? state.commits[row].id : named ?? null, ...isHidden ? { isHidden } : {} };
    },
    // The commit that a fixup!, squash! or amend! is for: an earlier one with the title, the hash or the beginning of the title behind the word.
    async foldTarget({ key, id }) {
      const { root } = await repository(key), commit = await actions.commitOf(root, id);
      const [[, subject], ...before] = (await data.git(root, ['log', '--max-count=5000', '--no-show-signature', '--format=%H%x00%s', commit, '--'])).split(/\r?\n/u).filter(Boolean).map(line => line.split('\0'));
      const name = subject.replace(/^(?:(?:fixup|squash|amend)! )+/u, '').trim(); if (!name || name === subject) return { id: null };
      const found = before.find(([, text]) => text === name) ?? (/^[0-9a-f]{4,64}$/u.test(name) ? before.find(([one]) => one.startsWith(name)) : undefined) ?? before.find(([, text]) => text.startsWith(name));
      return { id: found?.[0] ?? null };
    },
    step({ tab, row, to }) {
      const state = tabs.get(tab);
      return { row: (to === 'parent' ? state?.graph.parentRow(row) : state?.graph.childRow(row)) ?? -1 };
    },
    close({ tab }) { return tabs.delete(tab); },
    users({ tab }) { return [...new Set((tabs.get(tab)?.commits ?? []).map(commit => commit.author))].sort((a, b) => a.localeCompare(b)); },
    async details({ key, ids, toParents = false }) {
      const repo = await repository(key), refs = await data.readRefs(repo.root), rules = issueRules();
      return (await data.readDetails(repo.root, ids.slice(0, SELECTION_LIMIT), { toParents })).map(commit => {
        const { id } = commit;
        return { ...commit, issues: rules.length ? issueSegments(commit.message, rules) : null, refs: [
          ...(refs.head === id ? [{ kind: 'head', name: 'HEAD' }] : []), ...refs.local.filter(item => item.commit === id).map(item => ({ kind: 'local', name: item.name, current: item.current })),
          ...refs.remote.filter(item => item.commit === id).map(item => ({ kind: 'remote', name: item.name })), ...refs.tags.filter(item => item.commit === id).map(item => ({ kind: 'tag', name: item.name }))] };
      });
    },
    async mine({ key }) {
      const repo = await repository(key), { out } = await actions.git(repo.root, ['config', '--get', 'user.email'], { allow: [1], quiet: true });
      return data.mine(repo.root, await data.readRefs(repo.root), out.trim());
    },
    async containing({ key, id }) { return data.branchesWith((await repository(key)).root, id); },
    // A folder of the working tree for the Paths filter's chooser.
    async folder({ key, path: folder = '' }) {
      const repo = await repository(key), place = folder ? absolute(repo.root, folder) : repo.root;
      const entries = (await fs.readdir(place, { withFileTypes: true })).filter(entry => entry.name !== '.git');
      return entries.map(entry => ({ name: entry.name, folder: entry.isDirectory() })).sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name));
    },
    async favorite({ key, names, on }) {
      const repo = await repository(key), saved = { ...savedFavorites() };
      saved[repo.root] = { ...saved[repo.root], ...Object.fromEntries(names.map(name => [name, on])) };
      await context.workspaceState?.update(FAVORITES, saved);
      return favorites(repo.root, await data.readRefs(repo.root));
    },
    console() { return console_; },
    clearConsole() { console_.length = 0; return console_; },

    // A file of a commit beside the one before it, beside the working tree, or two branches.
    async diff(request) {
      const { key, file, left, right, local = false, title } = request;
      const repo = await repository(key), name = file.path.split('/').at(-1);
      const before = await revisionUri(repo.root, file.previous ?? file.path, file.status === 'A' ? null : left);
      const target = vscode.Uri.file(absolute(repo.root, file.path));
      const exists = !local || await fs.access(target.fsPath).then(() => true, () => false);
      const after = local ? exists ? target : vscode.Uri.from({ scheme: NONE, path: '/' + file.path }) : await revisionUri(repo.root, file.path, file.status === 'D' ? null : right);
      return compare(request, before, after, title ?? `Repository Diff: ${name}`);
    },
    // History for Selection: the commits of a file with the lines of the editor as each of them left them, and where those lines
    // stood in the file of a commit that did not change them.
    async selectionHistory({ key, path: file, text, start, end }) {
      const repo = await repository(key), target = absolute(repo.root, file), time = await fs.stat(target).then(stat => stat.mtimeMs, () => Date.now());
      return selection.selectionHistory((root, args) => data.git(root, args), { root: repo.root, path: relative(repo.root, target), text: String(text ?? ''), start, end, time });
    },
    // The diff preview of a History tab: a file as a commit (or the parent of one, "id^") left it. A file the commit did not have is none.
    // local: the file in the working tree (the Diff of Shelve Changes).
    async revisionText({ key, id, path: file, local = false }) {
      const repo = await repository(key);
      if (!local && (typeof id !== 'string' || !/^(?:HEAD|[0-9a-f]{7,64})\^?$/.test(id))) throw Error('Select a commit.');
      const text = local ? await fs.readFile(absolute(repo.root, file), 'utf8').then(value => value, () => undefined)
        : await data.git(repo.root, ['show', `${id}:${relative(repo.root, absolute(repo.root, file))}`]).then(value => value, () => undefined);
      if (text === undefined) return { state: 'none' };
      return text.length > PREVIEW_LIMIT || text.includes('\0') ? { state: 'binary' } : { state: 'text', text };
    },
    async selectionPlace({ key, id, path: file, text, near }) {
      const repo = await repository(key);
      if (typeof id !== 'string' || !/^(?:HEAD|[0-9a-f]{7,64})$/.test(id)) throw Error('Select a commit.');
      return selection.placeAt((root, args) => data.git(root, args), { root: repo.root, id, path: relative(repo.root, absolute(repo.root, file)), text: String(text ?? ''), near: Number.isInteger(near) ? near : 0 });
    },
    async openRevision({ key, file, id }) {
      const repo = await repository(key), name = file.path.split('/').at(-1);
      await vscode.commands.executeCommand('vscode.open', await revisionUri(repo.root, file.path, id), { preview: true }, `${name} (${id.slice(0, 8)})`);
      return true;
    },
    async openLocal({ key, path: file, line }) {
      const repo = await repository(key), at = Number.isInteger(line) && line > 0 ? new vscode.Position(line - 1, 0) : undefined;
      await vscode.window.showTextDocument(vscode.Uri.file(absolute(repo.root, file)), { preview: true, ...at ? { selection: new vscode.Range(at, at) } : {} });
      return true;
    },
    // The files that differ between two commits, or between a commit and the working tree; with under, only the files below
    // that folder of the repository.
    async compare({ key, left, right, under }) {
      const repo = await repository(key), from = await actions.commitOf(repo.root, left), to = right && await actions.commitOf(repo.root, right);
      const folder = typeof under === 'string' && under ? path.relative(repo.root, path.resolve(repo.root, under)).split(path.sep).join('/') : '';
      if (folder === '..' || folder.startsWith('../') || path.isAbsolute(folder)) throw Error('The folder is not inside the repository.');
      const text = await data.git(repo.root, ['diff', '--name-status', '-z', '--find-renames', '--no-ext-diff', from, ...(to ? [to] : []), '--', ...folder ? [folder] : []]);
      return { left: from, right: to ?? null, files: data.parseFiles(text) };
    },
    // The Commit tool window: the changes against HEAD, the files Git does not know, and the last commit for Amend.
    // Show Ignored Files adds what Git ignores; a folder that is ignored as a whole stands for its files and ends with /.
    async changes({ key, ignored }) {
      const repo = await repository(key), at = changelists.began(repo.root), head = await headOf(repo.root);
      // The readings that do not wait for each other run together: each Git call takes a while on Windows (0.457.0 installed: 1.1 s in all).
      const [files, unversioned, last, listed, merge] = await Promise.all([
        changedFiles(repo.root, head), looseFiles(repo.root),
        head ? actions.git(repo.root, ['show', '-s', '--format=%an%x00%B', head], { quiet: true }).then(answer => answer.out.split('\0')) : null,
        // Git names a folder whose files are all ignored and, when no pattern names the folder itself, those files too: the folder stands for them.
        ignored === true ? data.git(repo.root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']).then(text => text.split('\0').filter(Boolean)) : undefined,
        actions.mergeState(repo.root).catch(() => ({ conflicts: [], message: null }))]);
      // Settings > Version Control > Commit: Limit body line (git.inputValidation, git.inputValidationLength) and Limit subject line.
      const settings = vscode.workspace.getConfiguration?.('git'), whole = value => Number.isInteger(value) && value > 0 ? value : null;
      const limits = { on: settings?.get('inputValidation') === true, body: whole(settings?.get('inputValidationLength')) ?? 72, subject: whole(settings?.get('inputValidationSubjectLength')) };
      const own = vscode.workspace.getConfiguration?.('rocketbrain.vcs.commit'), severity = own?.get('severity');
      Object.assign(limits, { clear: own?.get('clearMessage') === true, blank: own?.get('blankLine') === true, show: own?.get('showMargin') !== false, wrap: own?.get('wrap') === true, severity: severity && typeof severity === 'object' ? severity : {} });
      const skipped = listed?.filter(path => !listed.some(folder => folder.endsWith('/') && path !== folder && path.startsWith(folder)));
      // The window draws so many of a group and says how many there are.
      const shown = list => list.slice(0, UNVERSIONED_LIMIT), totals = { unversioned: unversioned.length, ...skipped ? { ignored: skipped.length } : {} };
      Object.assign(limits, { checks: checks.settings() });
      const lists = await changelists.read(runner(repo.root), repo.root, files, at);
      return { files, lists, unversioned: shown(unversioned), ...skipped ? { ignored: shown(skipped) } : {}, totals, last: last ? { author: last[0], message: last.slice(1).join('\0').replace(/\s+$/, '') } : null, limits, conflicts: merge.conflicts, merge: merge.message };
    },
    // The checks around a commit (docs/desktop-04990-git-and-execute.md): before it, after it, the boxes of Show Commit Options, what their
    // links choose from, and the list of what was found.
    // First what Git itself is asked (commit-git-checks.js). Its question about line separators is answered by the window: crlf is what was said then.
    async commitBefore({ key, paths, push, crlf }) {
      const repo = await repository(key); for (const file of paths) absolute(repo.root, file);
      const found = await gitChecks.before(repo.root, { paths, crlf }); return found.question || found.text ? found : checks.before(repo.root, { paths, push });
    },
    // The answer to that question. isLast: Don't warn again.
    async lineSeparators({ key, fix, isLast }) {
      const repo = await repository(key); if (fix === true) await gitChecks.convertLineSeparators(repo.root);
      if (isLast === true) await changeGitSettings(vscode, { warnCrlf: false }); return true;
    },
    gitOptions({ changes }) { return changeGitSettings(vscode, changes); },
    // Search Everywhere: branches, tags and commits.
    searchEverywhere({ text, kinds }) { return trusted() ? search({ text, kinds }) : []; },
    // A file that was made anywhere, such as a patch, in the explorer of the system.
    async showFile({ file }) { if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('A file with its whole path is needed.'); await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(file)); },
    // Settings > Version Control > Git: where Git is found by itself, and whether it signs the commits of the project.
    async gitAbout() { const [repo] = await refreshRepositories(); return { detected: detectedGit(), signing: repo ? await signing.state(repo.root) : null }; },
    async signingKeys() { const [repo] = await refreshRepositories(); if (!repo) throw Error('This project has no Git repository.'); return { ...await signing.state(repo.root), keys: await signing.keys(repo.root) }; },
    async setSigning({ on, key }) { if (!(await refreshRepositories()).length) throw Error('This project has no Git repository.'); await signing.set(repositories.map(({ root }) => root), { on: on === true, key }); return signing.state(repositories[0].root); },
    async commitAfter({ key, paths, id, push }) {
      const repo = await repository(key); for (const file of paths) absolute(repo.root, file); return checks.after(repo.root, { paths, id: await actions.commitOf(repo.root, id), push });
    },
    commitOption({ name, value }) { return checks.set({ name, value }); },
    commitChoices() { return checks.choices(); },
    commitFound({ id, show }) { return show ? checks.show(id) : checks.drop(id); },
    // The changelists of the Commit tool window (docs/desktop-04570-commit-changelists.md). Files Git does not know are added before they go to
    // a list. A comment kept while the message is typed asks for no new reading of the changes.
    async changelist({ key, how, add = [], force = false, quiet = false, ...request }) {
      const repo = await repository(key);
      if (!['create', 'edit', 'activate', 'remove', 'move'].includes(how)) throw Error('Rocketbrain does not know this change of the changelists.');
      if (how === 'move') for (const file of [...Array.isArray(request.paths) ? request.paths : [], ...add]) absolute(repo.root, file);
      try { if (how === 'move' && add.length) await actions.add(repo.root, { paths: add, force }); return await changelists[how](runner(repo.root), repo.root, request); }
      finally { if (quiet !== true) notify('changes', { key }); }
    },
    // The Stash tab of the Commit tool window, newest first. A stash made with a message says "On <branch>: <message>"; one
    // without a branch in it gets a branch that points at the commit it was made on.
    async stashes({ key }) {
      const repo = await repository(key), text = await data.git(repo.root, ['stash', 'list', '--max-count=' + STASH_LIMIT, '--format=%x1e%gd%x00%H%x00%P%x00%ct%x00%gs']);
      const heads = new Map();
      for (const line of (await data.git(repo.root, ['for-each-ref', '--format=%(objectname)%00%(refname:short)', 'refs/heads'])).split(/\r?\n/)) {
        const [id, name] = line.split('\0'); if (id && name && !heads.has(id)) heads.set(id, name);
      }
      return text.split('\x1e').filter(Boolean).map(entry => {
        const [ref, id, parents, time, ...rest] = entry.split('\0'), subject = rest.join('\0').replace(/\s+$/, ''), made = /^(?:WIP on|On) ([^:]+): /.exec(subject);
        const parent = parents.split(' ')[0];
        return { ref, id, parent, date: Number(time) * 1000, message: /^On /.test(subject) && made ? subject.slice(made[0].length) : subject, branch: made?.[1] ?? heads.get(parent) ?? null };
      });
    },
    // The files of a stash: what it changed against the commit it was made on, and the files Git did not know that it took along.
    async stashFiles({ key, id }) {
      const repo = await repository(key), commit = await actions.commitOf(repo.root, id);
      const files = data.parseFiles(await data.git(repo.root, ['diff', '--name-status', '-z', '--find-renames', '--no-ext-diff', commit + '^1', commit, '--']));
      const third = (await actions.git(repo.root, ['rev-parse', '-q', '--verify', commit + '^3'], { allow: [1, 128], quiet: true })).out.trim();
      const untracked = third ? (await data.git(repo.root, ['ls-tree', '-r', '-z', '--name-only', third])).split('\0').filter(Boolean).slice(0, UNVERSIONED_LIMIT) : [];
      // What was staged: the second parent holds the index.
      const index = data.parseFiles(await data.git(repo.root, ['diff', '--name-status', '-z', '--find-renames', '--no-ext-diff', commit + '^1', commit + '^2', '--']));
      return { id: commit, files, index, untracked, untrackedId: third || null };
    },
    // The Shelf tab of the Commit tool window and the Shelve Changes and Unshelve Changes windows (docs/desktop-03800-git-shelf.md).
    async shelves({ key }) { const repo = await repository(key); return shelf.list((args, options) => actions.git(repo.root, args, options), repo.root); },
    async shelve({ key, files, message }) {
      const repo = await repository(key);
      if (!Array.isArray(files)) throw Error('Select the changes to shelve.');
      for (const file of files) { absolute(repo.root, file.path); if (file.previous) absolute(repo.root, file.previous); }
      try { return await shelf.shelve((args, options) => actions.git(repo.root, args, options), repo.root, { files: files.map(({ status, path: file, previous }) => ({ status, path: file, ...previous ? { previous } : {} })), message }); }
      finally { notify('changes', { key }); notify('repository', { key }); }
    },
    // list: the changelist the files go to, by its name, which may be a new one.
    async unshelve({ key, id, paths, remove, list }) {
      const repo = await repository(key);
      try {
        const { files } = list ? (await shelf.list(runner(repo.root), repo.root)).find(item => item.id === id) ?? { files: [] } : { files: [] };
        const done = await shelf.unshelve(runner(repo.root), repo.root, { id, paths, remove: remove === true });
        await listed(repo.root, files.filter(file => !Array.isArray(paths) || paths.includes(file.path)).map(file => file.path), list);
        return done;
      }
      finally { notify('changes', { key }); notify('repository', { key }); }
    },
    // Delete… and its Undo, Restore and Rename… of the Shelf tab.
    async shelfDelete({ key, items }) { const repo = await repository(key); return shelf.remove(runner(repo.root), repo.root, { items }); },
    async shelfUndo({ key, back }) { const repo = await repository(key); await shelf.takeBack(runner(repo.root), repo.root, { back }); },
    async shelfRestore({ key, ids }) { const repo = await repository(key); await shelf.restore(runner(repo.root), repo.root, { ids }); },
    async shelfRename({ key, id, message }) { const repo = await repository(key); await shelf.rename(runner(repo.root), repo.root, { id, message }); },
    // Show Diff: the file of the commit the shelf was made on beside the file kept on the shelf. Compare with Local: the kept file
    // beside the file as it is now.
    async shelfDiff(request) {
      const { key, id, path: file, local = false } = request;
      const repo = await repository(key), found = await shelf.fileOf((args, options) => actions.git(repo.root, args, options), repo.root, { id, path: file }), name = found.path.split('/').at(-1);
      const kept = found.after ? vscode.Uri.from({ scheme: SHELF, path: '/' + found.path, query: found.after }) : vscode.Uri.from({ scheme: NONE, path: '/' + found.path });
      if (local) {
        const target = vscode.Uri.file(absolute(repo.root, found.path)), exists = await fs.access(target.fsPath).then(() => true, () => false);
        return compare(request, kept, exists ? target : vscode.Uri.from({ scheme: NONE, path: '/' + found.path }), `${name} (Shelf) and Local`);
      }
      const before = await revisionUri(repo.root, found.previous ?? found.path, found.status === 'A' ? null : found.base);
      return compare(request, before, kept, `Shelf: ${name}`);
    },
    // Git > Patch (docs/desktop-03810-git-patch.md). Create Patch from Local Changes and Create Patch… of the Shelf tab write the
    // patch to a file, or give its text for To clipboard.
    // base: the folder that the names count from. left and right: two commits to compare in place of the local changes; right is null for the working tree.
    async createPatch({ key, files, file, reverse, base, encoding, left, right }) {
      const repo = await repository(key);
      if (!Array.isArray(files)) throw Error('Select the changes to put in the patch.');
      for (const item of files) { absolute(repo.root, item.path); if (item.previous) absolute(repo.root, item.previous); }
      const own = files.map(({ status, path: name, previous }) => ({ status, path: name, ...previous ? { previous } : {} })), flags = patches.basePath(repo.root, base, patches.namesOf(own));
      const between = left ? [await actions.commitOf(repo.root, left), right ? await actions.commitOf(repo.root, right) : null] : undefined;
      return writePatch({ file, encoding }, async to => { const made = await patches.localPatch(runner(repo.root), { files: own, file: to, reverse: reverse === true, flags, between }); return made.file ?? made.text; });
    },
    async shelfPatchFile({ key, id, paths, file, reverse, base, encoding }) {
      const repo = await repository(key);
      return writePatch({ file, encoding }, async to => { const made = await shelf.shelfPatch(runner(repo.root), repo.root, { id, paths, file: to, reverse: reverse === true, flags: names => patches.basePath(repo.root, base, names) }); return made.file ?? made.text; });
    },
    // Apply Patch: the files of a patch file, then those chosen put on the working tree, or on a new shelf (Import to Shelf).
    // A project without Git takes a patch too (VCS > Apply Patch…); it has no key, and its first folder stands for the repository.
    async readPatch({ key, file }) { await patchPlace(key); return patches.readPatch(file); },
    // Apply Patch from Clipboard… puts the text into a file of its own, which clipboardPatchDone takes away.
    async clipboardPatch({ key }) {
      const { root } = await patchPlace(key), text = await patches.clipboardPatch(await vscode.env.clipboard.readText(), root);
      const place = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-patch-')), file = path.join(place, 'clipboard.patch'); pasted.add(file);
      await fs.writeFile(file, text); return patches.readPatch(file);
    },
    async clipboardPatchDone({ file }) { if (pasted.delete(file)) await fs.rm(path.dirname(file), { recursive: true, force: true }); return true; },
    // places: the files of Change Directory Paths that go elsewhere (placeOf of git-patch.js). The answer names the files in conflict, and back takes the
    // whole patch out again (patchBack), which is possible until patchDone.
    async applyPatch({ key, file, paths, list, places }) {
      const repo = await patchPlace(key), chosen = { root: repo.root, file, paths: Array.isArray(paths) ? paths : undefined, places };
      if (repo.plain) return patches.applyPatch((args, options) => actions.git(repo.root, args, { ...options, extra: outside(repo.root) }), { ...chosen, plain: true });
      try {
        const { files } = list ? await patches.readPatch(file) : { files: [] }, place = name => patches.placeOf(name, (places ?? []).find(item => item.path === name));
        const { kept, ...done } = await patches.applyPatch(runner(repo.root), chosen);
        await listed(repo.root, files.filter(item => !Array.isArray(paths) || paths.includes(item.path)).map(item => place(item.path)), list);
        if (!kept) return done;
        const back = path.basename(kept.folder); held.set(back, { root: repo.root, kept }); return { ...done, back };
      }
      finally { notify('changes', { key }); notify('repository', { key }); }
    },
    // path: one file only, as Skip wants it.
    async patchBack({ key, back, path: name }) {
      const found = patchHeld(back, name); if (!name) held.delete(back);
      try { await patches.putBack(runner(found.root), found.root, found.kept, name); return true; } finally { notify('changes', { key }); notify('repository', { key }); }
    },
    // The conflicts of this file are solved.
    async patchSolved({ key, back, path: name }) { const found = patchHeld(back, name); await patches.settleFile(runner(found.root), found.kept, name); notify('changes', { key }); return true; },
    async patchDone({ back }) { const found = held.get(back); held.delete(back); if (found) await patches.dropKept(found.kept); return true; },
    // Which of these files are in the working tree, for the files of Apply Patch that are not there.
    async haveFiles({ key, names }) { const { root } = await patchPlace(key); return Promise.all(names.slice(0, UNVERSIONED_LIMIT).map(async name => { try { return (await fs.stat(absolute(root, name))).isFile(); } catch { return false; } })); },
    async patchShelf({ key, file, paths, message }) {
      const repo = await repository(key), { files } = await patches.readPatch(file);
      const chosen = Array.isArray(paths) ? patches.namesOf(files.filter(item => paths.includes(item.path))) : undefined;
      if (chosen && !chosen.length) throw Error('Select the changes to shelve.');
      return shelf.importPatch((args, options) => actions.git(repo.root, args, options), repo.root, { file, paths: chosen, message });
    },
    // Show Difference of Apply Patch: the file as it is beside the file with the patch.
    async patchDiff({ key, file, path: name, place }) {
      const repo = await patchPlace(key), shown = await patches.patchedText(actions.git, { root: repo.root, file, path: name, place }), title = String(name).split('/').at(-1);
      const token = `${Date.now().toString(36)}${(patched.size).toString(36)}`; patched.set(token, shown.text ?? '');
      while (patched.size > 20) patched.delete(patched.keys().next().value);
      const left = shown.before ? vscode.Uri.file(shown.before) : vscode.Uri.from({ scheme: NONE, path: '/' + name });
      const right = shown.text === null ? vscode.Uri.from({ scheme: NONE, path: '/' + name }) : vscode.Uri.from({ scheme: PATCHED, path: '/' + name, query: token });
      await vscode.commands.executeCommand('vscode.diff', left, right, `Apply Patch: ${title}`, { preview: true });
      return true;
    },
    // Remove successfully applied files from the shelf: the box of Unshelve Changes is the setting of Settings | Version Control | Shelf.
    async shelfRemove({ value }) {
      const settings = vscode.workspace.getConfiguration('rocketbrain.vcs.shelf');
      if (typeof value === 'boolean' && settings.get('removeApplied') !== value) await settings.update('removeApplied', value, vscode.ConfigurationTarget?.Global ?? true);
      return settings.get('removeApplied') === true;
    },
    async shelfPatch({ key, id, paths }) { const repo = await repository(key); return shelf.patchOf((args, options) => actions.git(repo.root, args, options), repo.root, { id, paths }); },
    async patchText({ key, ids, reverse, files, base }) { const { root } = await repository(key); return actions.patch(root, { ids, reverse, files, flags: await commitsBase(root, base, { ids, files }) }); },
    // What Push would send: the commits that the remote does not have and the files they change. upTo stops before the newer ones.
    async pushInfo({ key, branch, upTo, remote, target }) {
      const repo = await repository(key), info = await actions.pushInfo(repo.root, { name: branch, remote, target, upTo });
      if (!info.remote) return { ...info, base: null, commits: [], files: [] };
      const known = info.isNew ? ['--not', '--remotes=' + info.remote] : ['--not', `refs/remotes/${info.remote}/${info.target}`];
      const commits = data.parseCommits(await data.git(repo.root, ['log', '--max-count=1000', '--no-show-signature', '--format=%x1e' + data.FIELDS.join('%x00'), info.source, ...known, '--']));
      const last = commits.at(-1), base = !info.isNew ? await data.git(repo.root, ['merge-base', `refs/remotes/${info.remote}/${info.target}`, info.source], { allow: [1] }).then(text => text.trim() || null) : last?.parents[0] ?? null;
      const files = commits.length ? data.parseFiles(await data.git(repo.root, base ? ['diff', '--name-status', '-z', '--find-renames', '--no-ext-diff', base, info.source, '--']
        : ['diff-tree', '-r', '--root', '--name-status', '-z', '--no-commit-id', info.source])) : [];
      return { ...info, base, commits: commits.map(commit => ({ id: commit.id, subject: commit.subject })), files };
    },
    // The commits of Rebasing Commits, oldest first.
    async line({ key, id }) {
      const repo = await repository(key);
      return data.readLine(repo.root, await actions.commitOf(repo.root, id));
    },
    // Opens the Commit window with a message: Undo Commit, Fixup and Squash Into. rebase: the commit that the message is for, where Commit and Rebase… begins.
    async commitMessage({ key, text, rebase }) {
      await repository(key);
      await vscode.commands.executeCommand('rocketbrain.vcs.commit.show', { message: text, ...typeof rebase === 'string' ? { rebase } : {} });
      return true;
    },
    async savePatch({ key, ids, file, reverse, files, base, encoding }) {
      const { root } = await repository(key); if (typeof file !== 'string') throw Error('Enter the file of the patch.');
      const flags = await commitsBase(root, base, { ids, files }); await writePatch({ file, encoding }, to => actions.patch(root, { ids, reverse, files, flags, file: to }));
      return { file };
    },
    // Validate of Reset Head: the commit that a text names, with its message and its files.
    async commitNamed({ key, revision }) {
      const repo = await repository(key), id = await actions.commitOf(repo.root, revision), [{ message, files, parentFiles }] = await data.readDetails(repo.root, [id], { toParents: false });
      return { id, message, files: files.length ? files : parentFiles?.[0]?.files ?? [] };
    },
    // The GPG Signature column: who signed each commit, and what Git says of it. Git starts GnuPG for every signed commit, so only the rows that show ask.
    async signatures({ key, ids }) {
      const { root } = await repository(key); if (!Array.isArray(ids) || ids.length > SELECTION_LIMIT || ids.some(id => !/^[0-9a-f]{40,64}$/u.test(id))) throw Error('Select commits of the log.');
      const text = ids.length ? await data.git(root, ['log', '--no-walk=unsorted', '--no-show-signature', '--format=%H%x00%G?%x00%GS%x00%GK%x1e', ...ids, '--']) : '';
      return Object.fromEntries(text.split('\x1e').map(record => record.trim().split('\0')).filter(([id, state]) => id && state && state !== 'N').map(([id, state, signer, key]) => [id, { state, signer, key }]));
    },
    // Show Repository at Revision: what is in a folder of a commit, the folders first.
    async revisionTree({ key, id, path: folder = '' }) {
      const repo = await repository(key), commit = await actions.commitOf(repo.root, id), name = folder ? relative(repo.root, absolute(repo.root, folder)) + '/' : '';
      const entries = (await data.git(repo.root, ['ls-tree', '-z', commit, '--', ...name ? [name] : []])).split('\0').filter(Boolean).map(entry => ({ path: entry.slice(entry.indexOf('\t') + 1), kind: entry.split(' ', 2)[1] }));
      return entries.map(({ path: file, kind }) => ({ path: file, name: file.split('/').at(-1), folder: kind === 'tree', module: kind === 'commit' })).sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name));
    },
    // Brings the files of a commit back (Get from Revision), or takes their change back (Revert Selected Changes).
    async files({ key, id, files, take }) {
      const repo = await repository(key), commit = await actions.commitOf(repo.root, id);
      for (const file of files) absolute(repo.root, file.path);
      if (take === 'get') {
        const kept = files.filter(file => file.status !== 'D').map(file => file.path), gone = files.filter(file => file.status === 'D').map(file => file.path);
        if (kept.length) await actions.git(repo.root, ['checkout', commit, '--', ...kept]);
        if (gone.length) await actions.git(repo.root, ['rm', '-q', '--ignore-unmatch', '--', ...gone]);
        return { count: files.length };
      }
      const names = [...new Set(files.flatMap(file => file.previous ? [file.previous, file.path] : [file.path]))];
      const patch = await data.git(repo.root, ['diff-tree', '-p', '--root', '--binary', '--no-commit-id', ...(take === 'pick' ? [] : ['-R']), commit, '--', ...names]);
      await actions.git(repo.root, ['apply', '--3way', '--whitespace=nowarn', '-'], { input: patch });
      return { count: files.length };
    },
    async openIssue({ url }) {
      if (!/^(?:https?:\/\/|mailto:[^\s?]+$)/i.test(url)) return false;
      return vscode.env.openExternal(vscode.Uri.parse(url));
    },
    async action({ key, name, args = {} }) {
      const repo = await repository(key);
      if (!Object.hasOwn(actions, name) || ['git', 'unmerged', 'currentBranch', 'commitOf'].includes(name)) throw Error(`Unknown action ${name}`);
      if (TAKES_FILES.actions.has(name)) await save(repo.root, name === 'commitFiles' && Array.isArray(args.paths) ? args.paths.filter(file => typeof file === 'string') : [], args.how === 'force' || args.how === 'reset' || /^(?:rollback|reset|abort)$/.test(name));
      try { return await actions[name](repo.root, args) ?? {}; }
      finally { if (!/^(?:pushInfo|remotes|state|patch|currentRevision|worktrees|conflicts|mergeVersions|mergeFiles|mergeCommits|rebaseLine)$/.test(name)) notify('repository', { key }); if (/^(?:add|ignore|rollback|commitFiles|stash|unstash|dropStash|clearStashes|acceptConflict|writeMerge|finishConflicts|abort)$/.test(name)) notify('changes', { key }); }
    },
  };

  listeners.push(vscode.commands.registerCommand(REQUEST, async request => {
    if (disposed || !request || !Object.hasOwn(handlers, request.op)) return { error: 'The Git window asked for something unknown.' };
    try { if (TAKES_FILES.ops.has(request.op) && trusted()) await save('', []); if (request.each && Array.isArray(request.among) && await compareEach(request)) return { value: true }; return { value: await handlers[request.op](request) }; }
    catch (error) { return { error: String(error?.message ?? error) }; }
  }));
  listeners.push(vscode.commands.registerCommand('rocketbrain.vcs.compareNextFile', () => compareFile(1)), vscode.commands.registerCommand('rocketbrain.vcs.comparePreviousFile', () => compareFile(-1)));
  if (vscode.window.tabGroups?.onDidChangeTabs) listeners.push(vscode.window.tabGroups.onDidChangeTabs(() => void tellCompared()), vscode.window.tabGroups.onDidChangeTabGroups(() => void tellCompared()));
  // The files kept on a shelf, read only, for the diffs of the Shelf tab; the files with a patch, for Show Difference of Apply Patch.
  if (vscode.workspace.registerTextDocumentContentProvider) listeners.push(vscode.workspace.registerTextDocumentContentProvider(SHELF, { provideTextDocumentContent: uri => shelf.readKept(uri.query) }),
    vscode.workspace.registerTextDocumentContentProvider(PATCHED, { provideTextDocumentContent: uri => patched.get(uri.query) ?? '' }));
  // The window draws itself over this view; the view holds nothing.
  if (vscode.window.registerTreeDataProvider) listeners.push(vscode.window.registerTreeDataProvider(VIEW, { getTreeItem: item => item, getChildren: () => [] }));
  // With a commit, its row is selected and its details show: an annotation at the left of an editor opens it.
  listeners.push(vscode.commands.registerCommand('rocketbrain.vcs.log.show', async target => {
    await vscode.commands.executeCommand(VIEW + '.focus');
    await vscode.commands.executeCommand('rocketbrain.desktop.git', 'show', target?.commit ? { root: target.root, commit: target.commit } : undefined);
  }));
  listeners.push(vscode.commands.registerCommand('rocketbrain.vcs.log.refresh', () => notify('repository')));
  listeners.push(vscode.commands.registerCommand('rocketbrain.vcs.tag.new', () => vscode.commands.executeCommand('rocketbrain.desktop.git', 'newTag')));
  // The Git extension of Code OSS, which marks the changed lines and gives the old texts, starts the same Git the next time, unless another one was chosen for it.
  const pathOf = () => vscode.workspace.getConfiguration?.('rocketbrain.git')?.get?.('executablePath') || undefined; let gitPath = pathOf();
  const tellGitExtension = async () => {
    const own = vscode.workspace.getConfiguration('git'), before = gitPath; gitPath = pathOf(); const kept = own.inspect?.('path')?.globalValue ?? undefined;
    if (kept === before && gitPath !== before) await own.update('path', gitPath, vscode.ConfigurationTarget?.Global ?? 1);
  };
  listeners.push(followGitProgram(vscode, () => notify('repository')));
  if (vscode.workspace.onDidChangeConfiguration) listeners.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('rocketbrain.git.executablePath')) void tellGitExtension().catch(error => console.error('Path of Git:', error));
    if (['rocketbrain.git', 'rocketbrain.vcs.confirm', 'rocketbrain.vcs.history'].some(key => event.affectsConfiguration(key))) notify('repository', { settings: settings() });
  }), vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('rocketbrain.vcs.issueNavigation')) notify('repository'); if (['git.inputValidation', 'git.inputValidationLength', 'git.inputValidationSubjectLength', 'rocketbrain.vcs.commit'].some(key => event.affectsConfiguration(key))) notify('changes'); }));

  // Commits, checkouts and fetches from elsewhere reach the window through the Git extension.
  void (async () => {
    const git = await api().catch(() => null);
    if (!git || disposed) return;
    const seen = new WeakSet(), states = new WeakMap(), changes = new WeakMap(), stashes = new Map(), stateOf = keepGitState(actions);
    // Unstash Changes… and the Stash tab of the Commit tool window are there while a repository has stashes. Abort Merge and
    // Resolve Conflicts… of the Git menu are there while a merge runs or files are left unmerged (docs/desktop-03820-git-conflicts.md).
    // The Rebase submenu and the Rebasing branch widget are there while a rebase runs (docs/desktop-03850-git-rebase-state.md).
    let checking = false, again = false, anyStash, anyMerge, anyConflict, conflictFiles = '', anyRebase, rebaseName, anyPick, anyRevert;
    const during = new Map();
    const stashCheck = async () => {
      if (checking) { again = true; return; } checking = true;
      try {
        for (const repo of git.repositories) {
          const root = repo.rootUri?.fsPath; if (!root) continue;
          const found = await stateOf(root), before = during.get(root);
          if (before && before.stash !== found.stash) notify('changes');
          during.set(root, found);
        }
        const known = git.repositories.map(repo => ({ root: repo.rootUri?.fsPath, ...during.get(repo.rootUri?.fsPath) })), now = known.some(repo => repo.stash);
        if (now !== anyStash && !disposed) { anyStash = now; await vscode.commands.executeCommand('setContext', 'rocketbrain.git.hasStashes', now); }
        // The files as the paths of their URIs in lower case, which the editor banner compares (desktop/workbench/rocketbrainEditorBanner.ts).
        const files = known.flatMap(({ root, unmerged = [] }) => unmerged.map(file => `/${path.join(root, file).replace(/\\/g, '/').replace(/^\/+/, '')}`.toLowerCase())).sort();
        const merging = known.some(repo => repo.isMerging), conflicted = files.length > 0;
        if (merging !== anyMerge && !disposed) { anyMerge = merging; await vscode.commands.executeCommand('setContext', 'rocketbrain.git.merging', merging); }
        const rebased = known.find(repo => repo.rebasing)?.rebasing ?? '';
        if (rebased !== rebaseName && !disposed) { rebaseName = rebased; await vscode.commands.executeCommand('setContext', 'rocketbrain.git.rebasingBranch', rebased); }
        if (!!rebased !== anyRebase && !disposed) { anyRebase = !!rebased; await vscode.commands.executeCommand('setContext', 'rocketbrain.git.rebasing', !!rebased); }
        const picking = known.some(repo => repo.isPicking);
        if (picking !== anyPick && !disposed) { anyPick = picking; await vscode.commands.executeCommand('setContext', 'rocketbrain.git.cherryPicking', picking); }
        const reverting = known.some(repo => repo.isReverting);
        if (reverting !== anyRevert && !disposed) { anyRevert = reverting; await vscode.commands.executeCommand('setContext', 'rocketbrain.git.reverting', reverting); }
        if (conflicted !== anyConflict && !disposed) { anyConflict = conflicted; await vscode.commands.executeCommand('setContext', 'rocketbrain.git.conflicts', conflicted); }
        if (JSON.stringify(files) !== conflictFiles && !disposed) { conflictFiles = JSON.stringify(files); await vscode.commands.executeCommand('setContext', 'rocketbrain.git.conflictFiles', files); }
      } finally { checking = false; if (again && !disposed) { again = false; void stashCheck(); } }
    };
    // The Git extension does not look into the folders of the references, and a stash that is dropped elsewhere changes nothing but them.
    const watchStashes = async repo => {
      const root = repo.rootUri?.fsPath; if (!root || !vscode.workspace.createFileSystemWatcher) return;
      const kept = { listeners: [] }, forget = () => { clearTimeout(kept.timer); for (const one of kept.listeners) one.dispose(); }; stashes.get(root)?.(); stashes.set(root, forget);
      const folders = await foldersOf(root).catch(() => undefined); if (!folders || disposed || stashes.get(root) !== forget) return;
      const changed = () => { clearTimeout(kept.timer); kept.timer = setTimeout(async () => {
        const before = during.get(root)?.stash; await stashCheck().catch(() => {});
        // The newest one tells of itself. Another one is missing from the list of the Stash tab only.
        if (during.get(root)?.stash === before) notify('changes');
      }, 200); };
      for (const place of ['refs', 'logs/refs']) {
        const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.join(folders.shared, place)), 'stash'));
        kept.listeners.push(watcher, watcher.onDidCreate(changed), watcher.onDidChange(changed), watcher.onDidDelete(changed));
      }
    };
    const watch = repo => {
      if (seen.has(repo)) return; seen.add(repo); void stashCheck(); void watchStashes(repo);
      const key = () => JSON.stringify([repo.state.HEAD?.name, repo.state.HEAD?.commit, repo.state.HEAD?.ahead, repo.state.HEAD?.behind, repo.state.remotes?.length]);
      // Edits of the working tree reach the Commit tool window only.
      const files = () => CHANGES.map(name => (repo.state[name] ?? []).map(({ uri, status }) => ({ uri, status })));
      states.set(repo, key()); changes.set(repo, files());
      listeners.push(repo.state.onDidChange(() => {
        const now = key(), edited = files(); if (now !== states.get(repo)) { states.set(repo, now); notify('repository'); }
        if (!isSameChanges(edited, changes.get(repo))) { changes.set(repo, edited); notify('changes'); }
        void stashCheck();
      }));
    };
    for (const repo of git.repositories) watch(repo);
    listeners.push(git.onDidOpenRepository(repo => { watch(repo); notify('repository'); }), git.onDidCloseRepository(repo => { const root = repo?.rootUri?.fsPath; stashes.get(root)?.(); stashes.delete(root); notify('repository'); }),
      { dispose: () => { for (const forget of stashes.values()) forget(); stashes.clear(); } });
  })();
  if (vscode.workspace.onDidChangeWorkspaceFolders) listeners.push(vscode.workspace.onDidChangeWorkspaceFolders(() => { repositories = []; notify('repository'); }));
  // A Git tool window shown before these commands were registered read an error in place of the repository; it reads again now.
  notify('repository');

  return { REQUEST, CHANGED, request: (op, details = {}) => vscode.commands.executeCommand(REQUEST, { op, ...details }), relative,
    activeChanges, onDidChange: listener => { heard.add(listener); return { dispose: () => heard.delete(listener) }; },
    changed: () => { repositories = []; notify('repository'); },
    dispose() { disposed = true; tabs.clear(); heard.clear(); for (const item of listeners) item.dispose(); } };
}

module.exports = { REQUEST, CHANGED, registerGitWindow };
