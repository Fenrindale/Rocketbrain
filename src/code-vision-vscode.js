'use strict';

// The answers behind Code vision and the annotations at the left of the editor. The workbench draws both
// (desktop/workbench/rocketbrainCodeVision.ts); here the symbols, references and Git are read.

const fs = require('node:fs/promises');
const path = require('node:path');
const { KIND, declarations, inherits, authored, usagesText, inheritorsText, quietWithoutUsages, implementations, parseBlame, authorText } = require('./code-vision');
const { invokeGit } = require('./vcs/changelist-git');

const SCRIPTS = ['javascript', 'javascriptreact', 'typescript', 'typescriptreact'];
const COMMANDS = Object.freeze({ declarations: 'rocketbrain.codeVision.declarations', count: 'rocketbrain.codeVision.count',
  inheritors: 'rocketbrain.codeVision.inheritors', annotate: 'rocketbrain.vcs.annotate', showDiff: 'rocketbrain.vcs.annotationDiff',
  open: 'rocketbrain.vcs.annotationRevision' });
const CHANGED = 'rocketbrain.desktop.codeVisionChanged';
const MAX_BYTES = 2 * 1024 * 1024, MAX_FAMILY = 40;

const plain = range => ({ start: { line: range.start.line, character: range.start.character }, end: { line: range.end.line, character: range.end.character } });
const place = ({ uri, range }) => `${uri}#${range.start.line}:${range.start.character}`;

function registerCodeVision(vscode, { java, output } = {}) {
  const subscriptions = [], read = new Map(), blames = new Map();
  let disposed = false, timer;

  const source = uri => {
    const target = vscode.Uri.parse(String(uri), true);
    return vscode.workspace.textDocuments.find(document => !document.isClosed && document.uri.toString() === target.toString());
  };
  const usable = document => !disposed && vscode.workspace.isTrusted && document && !document.isClosed;

  // The declarations of one version of a text, and what was counted for them.
  async function symbolsOf(document) {
    const key = document.uri.toString(), known = read.get(key);
    if (known?.version === document.version && known.list) return known;
    const { version } = document, text = document.getText();
    if (text.length > MAX_BYTES) return undefined;
    const language = document.languageId === 'java' ? 'java' : 'script';
    const convert = list => (list ?? []).map(({ name, kind, range, selectionRange, location, children }) => {
      const own = range ?? location?.range;
      return own && { name, kind, range: plain(own), selectionRange: plain(selectionRange ?? own), children: convert(children) };
    }).filter(Boolean);
    const symbols = convert(await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', document.uri));
    if (!usable(document) || document.version !== version) return undefined;
    const entry = { version, text, language, list: declarations(symbols, text, language) };
    // A language service that is still starting knows no symbols yet.
    if (symbols.length) read.set(key, entry);
    return entry;
  }

  // ---- Git ------------------------------------------------------------------------------------------------------------------
  const git = async (cwd, args, input) => (await invokeGit(cwd, args, input, { localOnly: true })).stdout.toString('utf8');
  // Where a text comes from: a file of the working tree, or a file of a revision that Git opened.
  function origin(uri) {
    if (uri.scheme === 'file' && !uri.authority) return { file: uri.fsPath };
    if (uri.scheme !== 'git') return undefined;
    try {
      const { path: file, ref } = JSON.parse(uri.query);
      return typeof file === 'string' && /^[0-9a-f]{7,64}$/.test(ref) ? { file, revision: ref } : undefined;
    } catch { return undefined; }
  }
  const moves = options => [...options.whitespace === false ? [] : ['-w'], ...options.within ? ['-M'] : [], ...options.across ? ['-C'] : []];
  async function blame(document, options = {}) {
    const from = origin(document.uri);
    if (!from || document.getText().length > MAX_BYTES) return undefined;
    const key = JSON.stringify([document.uri.toString(), document.version, document.isDirty, moves(options)]), known = blames.get(key);
    if (known) return known;
    const directory = path.dirname(from.file), file = path.basename(from.file);
    const reading = (async () => {
      const root = (await git(directory, ['rev-parse', '--show-toplevel'])).trim();
      // The text of an unsaved editor is compared as it stands.
      const own = from.revision ? [from.revision] : document.isDirty ? ['--contents', '-'] : [];
      const found = parseBlame(await git(directory, ['blame', '--porcelain', ...moves(options), ...own, '--', file], !from.revision && document.isDirty ? document.getText() : undefined));
      return { root, file: from.file, ...found };
    })().catch(() => undefined);
    for (const old of blames.keys()) if (blames.size >= 20) blames.delete(old);
    blames.set(key, reading);
    return reading;
  }

  // ---- Counting --------------------------------------------------------------------------------------------------------------
  const javaReady = () => java?.getState?.()?.ready === true;
  const linesOf = async uris => {
    const texts = new Map();
    await Promise.all([...new Set(uris)].slice(0, 100).map(async uri => {
      const open = source(uri), target = vscode.Uri.parse(uri, true);
      if (!open && target.scheme !== 'file') return;
      const text = open ? open.getText() : await fs.readFile(target.fsPath, 'utf8').catch(() => undefined);
      if (text !== undefined) texts.set(uri, text.split(/\r?\n/));
    }));
    return uri => texts.get(uri);
  };
  const ask = async (kind, uri, position, token, extra) => {
    const found = await java.navigationLocations(kind, { textDocument: { uri }, position, ...extra }, token);
    // The language server writes a path in another way than the editor.
    return (Array.isArray(found) ? found : found ? [found] : []).filter(item => item?.uri && item.range).map(item => ({ uri: vscode.Uri.parse(item.uri, true).toString(), range: item.range }));
  };
  async function inheritorsOf(uri, position, token) {
    const found = await ask('implementation', uri, position, token);
    return implementations(found, { uri, position }, await linesOf(found.map(item => item.uri)));
  }
  // The method a method overrides at the very start; undefined when that one belongs to a library.
  async function firstDeclared(uri, position, token) {
    let own = { uri, position };
    for (let step = 0; step < 20; step++) {
      const [next] = await ask('super', own.uri, own.position, token);
      if (!next) return own;
      if (!/^file:/i.test(next.uri)) return undefined;
      own = { uri: next.uri, position: next.range.start };
    }
    return own;
  }
  async function javaUsages(uri, declaration, token) {
    const references = (from, position) => ask('references', from, position, token, { context: { includeDeclaration: false } });
    if (declaration.kind !== KIND.method) return (await references(uri, declaration.position)).length;
    const first = await firstDeclared(uri, declaration.position, token);
    if (!first) return undefined;
    // A call of any method that overrides another is a usage of them all.
    const family = [first, ...(await inheritorsOf(first.uri, first.position, token)).slice(0, MAX_FAMILY).map(item => ({ uri: item.uri, position: item.range.start }))];
    const found = new Set();
    for (const { uri: from, position } of family) for (const item of await references(from, position)) found.add(place(item));
    return found.size;
  }
  async function scriptUsages(document, declaration) {
    const at = new vscode.Position(declaration.position.line, declaration.position.character);
    const found = await vscode.commands.executeCommand('vscode.executeReferenceProvider', document.uri, at);
    return (found ?? []).filter(item => item.uri.toString() !== document.uri.toString() || !item.range.contains(at)).length;
  }

  const handlers = {
    // The declarations of a text with their authors; what has to be counted is asked for one by one.
    async [COMMANDS.declarations]({ uri, version, author = true, git: options } = {}) {
      const document = source(uri);
      if (!usable(document) || document.version !== version || !['java', ...SCRIPTS].includes(document.languageId) || document.uri.scheme !== 'file') return null;
      const [entry, written] = await Promise.all([symbolsOf(document), author ? blame(document, options) : undefined]);
      if (!entry || document.version !== version) return null;
      const authors = written?.lines.map(id => id && written.commits.get(id)?.author);
      return { version, language: entry.language, items: entry.list.map(item => ({ line: item.line, name: item.name, kind: item.kind, position: item.position,
        usages: !item.anonymous, inheritors: inherits(item, entry.language), author: authors && authored(item) ? authorText(authors, item.line, item.end) : '' })) };
    },
    async [COMMANDS.count]({ uri, version, line, usages = true, inheritors = true } = {}) {
      const document = source(uri), entry = usable(document) && document.version === version ? await symbolsOf(document) : undefined;
      const declaration = entry?.version === version ? entry.list.find(item => item.line === line) : undefined;
      if (!usable(document) || !declaration) return null;
      const own = document.uri.toString(), script = entry.language !== 'java';
      if (!script && !javaReady()) return null;
      const cancellation = new vscode.CancellationTokenSource(), limit = setTimeout(() => cancellation.cancel(), 15000);
      const stop = vscode.workspace.onDidChangeTextDocument(event => { if (event.document === document && event.contentChanges.length) cancellation.cancel(); });
      try {
        const result = { usages: '', inheritors: '' };
        if (usages && !declaration.anonymous) {
          const number = script ? await scriptUsages(document, declaration) : await javaUsages(own, declaration, cancellation.token);
          if (number || number === 0 && !(!script && quietWithoutUsages(declaration, entry.text))) result.usages = usagesText(number, script);
        }
        if (inheritors && inherits(declaration, entry.language)) result.inheritors = inheritorsText((await inheritorsOf(own, declaration.position, cancellation.token)).length, declaration);
        return cancellation.token.isCancellationRequested || document.version !== version ? null : result;
      } catch (error) {
        if (!disposed && !cancellation.token.isCancellationRequested) output?.appendLine(`Code vision: ${error.message}`);
        return null;
      } finally { clearTimeout(limit); stop.dispose(); cancellation.dispose(); }
    },
    // The classes behind "3 inheritors": the name, the package and where they stand.
    async [COMMANDS.inheritors]({ uri, version, line } = {}) {
      const document = source(uri), entry = document && await symbolsOf(document);
      const declaration = document?.version === version ? entry?.list.find(item => item.line === line) : undefined;
      if (!usable(document) || !declaration) return null;
      const own = document.uri.toString(), cancellation = new vscode.CancellationTokenSource(), limit = setTimeout(() => cancellation.cancel(), 15000);
      try {
        const found = await inheritorsOf(own, declaration.position, cancellation.token), textOf = await linesOf(found.map(item => item.uri));
        const trees = new Map();
        for (const target of new Set(found.map(item => item.uri))) {
          trees.set(target, await Promise.resolve(vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', vscode.Uri.parse(target, true))).catch(() => []));
        }
        // The symbols around a place, from the outside in.
        const around = (list, at) => {
          const symbol = (list ?? []).find(item => item.range?.contains(at));
          return symbol ? [symbol, ...around(symbol.children, at)] : [];
        };
        const isType = symbol => [KIND.class, KIND.enum, KIND.interface].includes(symbol.kind), bare = symbol => symbol.name.replace(/<.*$/s, '').replace(/\(.*$/s, '');
        // "Second", or "Anonymous in run() in Second".
        const named = symbols => {
          const at = symbols.findLastIndex(isType), symbol = symbols[at];
          if (!symbol || !/^new\b/.test(symbol.name)) return symbol ? bare(symbol) : '';
          const inside = symbols[at - 1], outer = named(symbols.slice(0, at));
          return ['Anonymous', ...inside && [KIND.method, KIND.constructor].includes(inside.kind) ? [`${bare(inside)}()`] : [], ...outer ? [outer] : []].join(' in ');
        };
        const items = found.map(item => {
          const lines = textOf(item.uri) ?? [], target = vscode.Uri.parse(item.uri, true);
          const symbols = around(trees.get(item.uri), new vscode.Position(item.range.start.line, item.range.start.character)), name = named(symbols);
          const pack = lines.map(text => /^\s*package\s+([\w.]+)\s*;/.exec(text)?.[1]).find(Boolean) ?? '';
          return { name: name || path.basename(target.fsPath, path.extname(target.fsPath)), package: pack, anonymous: name.startsWith('Anonymous in ') || name === 'Anonymous',
            module: vscode.workspace.getWorkspaceFolder(target)?.name ?? '', kind: symbols.findLast(isType)?.kind ?? KIND.class, uri: item.uri, range: plain(item.range) };
        }).sort((a, b) => a.name.localeCompare(b.name));
        const type = declaration.kind === KIND.method ? entry.list.filter(item => item.line < declaration.line && item.end >= declaration.end && item.name && !item.anonymous).at(-1)?.name : undefined;
        return { title: type ? `${type}.${declaration.name}()` : declaration.name, items };
      } finally { clearTimeout(limit); cancellation.dispose(); }
    },
    // Who wrote every line, for the column at the left of the editor.
    async [COMMANDS.annotate]({ uri, options } = {}) {
      const document = source(uri), found = usable(document) ? await blame(document, options) : undefined;
      if (!found || !found.commits.size) return null;
      const ids = [...found.commits.keys()], messages = new Map();
      const list = await git(found.root, ['log', '--no-walk=unsorted', '--format=%H%x00%B%x01', ...ids.slice(0, 500)]).catch(() => '');
      for (const part of list.split('\x01')) { const [id, message] = part.trimStart().split('\0'); if (message !== undefined) messages.set(id, message.trim()); }
      // The order of the commits: the newest has the strongest color.
      const order = [...found.commits.values()].sort((a, b) => a.time - b.time).map(commit => commit.id);
      return { commits: [...found.commits.values()].map(commit => ({ id: commit.id, author: commit.author ?? '', email: commit.email ?? '', time: commit.time ?? 0, committed: commit.committed ?? commit.time ?? 0,
        message: messages.get(commit.id) ?? commit.summary ?? '', order: order.indexOf(commit.id), path: commit.filename, previous: commit.previous ?? null })),
      lines: found.lines.map(id => id ? ids.indexOf(id) : -1), places: found.places, root: found.root };
    },
    // A revision of the file beside the one before it.
    async [COMMANDS.showDiff]({ uri, id } = {}) {
      const document = source(uri), api = await gitApi(), found = document && await blame(document), commit = found?.commits.get(id);
      if (!commit || !api) return false;
      const at = (file, ref) => api.toGitUri(vscode.Uri.file(path.join(found.root, ...file.split('/'))), ref), file = commit.filename;
      const before = commit.previous ? at(commit.previous.path, commit.previous.id) : vscode.Uri.from({ scheme: 'rocketbrain-no-revision', path: `/${file}` });
      const name = path.basename(file), short = value => value.slice(0, 8);
      await vscode.commands.executeCommand('vscode.diff', before, at(file, id), commit.previous ? `${name} (${short(commit.previous.id)} vs ${short(id)})` : `${name} (${short(id)})`, { preview: true });
      return true;
    },
    // The file as it was in a commit, or before it. The workbench opens it under this title with its own annotations.
    async [COMMANDS.open]({ uri, id, previous = false } = {}) {
      const document = source(uri), api = await gitApi(), found = document && await blame(document), commit = found?.commits.get(id);
      const target = previous ? commit?.previous && { id: commit.previous.id, path: commit.previous.path } : commit && { id, path: commit.filename };
      if (!target || !api) return null;
      const revision = api.toGitUri(vscode.Uri.file(path.join(found.root, ...target.path.split('/'))), target.id);
      return { uri: revision.toString(), title: `${path.basename(target.path)} (${target.id.slice(0, 8)})` };
    },
  };

  async function gitApi() {
    const extension = vscode.extensions?.getExtension('vscode.git');
    if (!extension) return undefined;
    if (!extension.isActive) await extension.activate();
    return extension.exports?.getAPI?.(1);
  }

  // The workbench reads again when a commit is made or the Java engine has started.
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (disposed) return;
      blames.clear(); read.clear();
      Promise.resolve(vscode.commands.executeCommand(CHANGED)).catch(() => {});
    }, 400);
  };
  const heads = new Map();
  const watch = repository => {
    heads.set(repository, repository.state?.HEAD?.commit);
    const listener = repository.state?.onDidChange?.(() => {
      const commit = repository.state.HEAD?.commit;
      if (heads.get(repository) === commit) return;
      heads.set(repository, commit); changed();
    });
    if (listener) subscriptions.push(listener);
  };
  void gitApi().then(api => {
    if (disposed || !api) return;
    for (const repository of api.repositories ?? []) watch(repository);
    const opened = api.onDidOpenRepository?.(watch);
    if (opened) subscriptions.push(opened);
  }, () => {});

  for (const [id, run] of Object.entries(handlers)) {
    subscriptions.push(vscode.commands.registerCommand(id, async request => {
      try { return await run(request); }
      catch (error) { if (!disposed) output?.appendLine(`Code vision: ${error.message}`); return null; }
    }));
  }
  subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('rocketbrain-no-revision', { provideTextDocumentContent: () => '' }),
    vscode.workspace.onDidSaveTextDocument(document => { for (const key of blames.keys()) if (key.includes(JSON.stringify(document.uri.toString()))) blames.delete(key); }),
    vscode.workspace.onDidCloseTextDocument(document => read.delete(document.uri.toString())));

  // The editors that are open already ask once the answers are there.
  changed();

  return { COMMANDS, changed, dispose() { disposed = true; clearTimeout(timer); for (const item of subscriptions) item?.dispose?.(); read.clear(); blames.clear(); } };
}

module.exports = { COMMANDS, registerCodeVision };
