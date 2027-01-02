'use strict';

// The answers behind Code vision and the annotations at the left of the editor. The workbench draws both
// (desktop/workbench/rocketbrainCodeVision.ts); here the symbols, references and Git are read.

const fs = require('node:fs/promises');
const path = require('node:path');
const { KIND, declarations, inherits, authored, usagesText, inheritorsText, quietWithoutUsages, implementations, parseBlame, authorText } = require('./code-vision');
const { SCRIPTS, isWord, keepCounts } = require('./code-vision-kept');
const { invokeGit } = require('./vcs/changelist-git');

const COMMANDS = Object.freeze({ declarations: 'rocketbrain.codeVision.declarations', count: 'rocketbrain.codeVision.count',
  inheritors: 'rocketbrain.codeVision.inheritors', annotate: 'rocketbrain.vcs.annotate', showDiff: 'rocketbrain.vcs.annotationDiff',
  open: 'rocketbrain.vcs.annotationRevision' });
const CHANGED = 'rocketbrain.desktop.codeVisionChanged';
const MAX_BYTES = 2 * 1024 * 1024, MAX_FAMILY = 40, MAX_FILES = 200, MAX_BLAMES = 20, MAX_MESSAGES = 5000;
// So long the authors beside the declarations do without a Git that has failed, in ms.
const AGAIN = 30_000;
// How often a number that the engine did not give is asked for again, as long as the text stays what it is.
const MOST_TRIES = 4;
const TYPES = [KIND.class, KIND.enum, KIND.interface];
// The status of a file that was added with --intent-to-add (Status in the interface of the Git extension).
const INTENT_TO_ADD = 9;

const plain = range => ({ start: { line: range.start.line, character: range.start.character }, end: { line: range.end.line, character: range.end.character } });
const place = ({ uri, range }) => `${uri}#${range.start.line}:${range.start.character}`;

/**
 * quiet: the time the Java engine gets to hear of a file that came, went or changed. longest: how long the numbers on the screen may be old
 * while files go on changing. patience: how long one number is waited for. pause: how long the engine is left alone after it gave none, twice
 * as long with each time in a row. runGit: a test looks at what Git is asked.
 */
function registerCodeVision(vscode, { java, output, runGit = invokeGit, quiet = 5000, longest, patience = 15000, pause = 5000 } = {}) {
  const subscriptions = [], read = new Map(), counts = keepCounts(vscode, quiet, { tell: () => tell(), longest });
  // missed: the declarations without an answer, and how often in a row.
  const missed = new Map();
  let disposed = false, timer, again, counting = 0;

  const source = uri => {
    const target = vscode.Uri.parse(String(uri), true);
    return vscode.workspace.textDocuments.find(document => !document.isClosed && document.uri.toString() === target.toString());
  };
  const usable = document => !disposed && vscode.workspace.isTrusted && document && !document.isClosed;

  // What a declaration is known by when the text around it changes, and the words its usages are written with. An annotation's value is
  // set by the name of the annotation alone, and the constructor of a class above by "super".
  function recognized(key, symbols, list) {
    const owners = new Map(), turns = new Map(), at = ({ line, character }) => `${line}:${character}`, bare = name => name.replace(/[<(].*$/s, '').trim();
    const visit = (items, around) => { for (const item of items) { owners.set(at(item.selectionRange.start), around); visit(item.children, TYPES.includes(item.kind) && isWord(bare(item.name)) ? [...around, bare(item.name)] : around); } };
    visit(symbols, []);
    return list.map(item => {
      const own = JSON.stringify([key, item.kind, item.name, item.head]), turn = turns.get(own) ?? 0;
      turns.set(own, turn + 1);
      return { ...item, id: `${own} ${turn}`, words: [bare(item.name), ...owners.get(at(item.position)) ?? [], ...item.kind === KIND.constructor ? ['super', 'this'] : []] };
    });
  }
  // The declarations of one version of a text.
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
    const entry = { version, text, language, list: recognized(key, symbols, declarations(symbols, text, language)) };
    // A language service that is still starting knows no symbols yet.
    if (symbols.length) read.set(key, entry);
    return entry;
  }

  // ---- Git ------------------------------------------------------------------------------------------------------------------
  // blames: the answers of Git, the newest last. roots: the repository of a folder, or nothing where there is none. unknown: the texts of
  // files Git does not have. committed: the lines of a file in the last commit. All of it holds until the Git extension tells of a change.
  const blames = [], roots = new Map(), unknown = new Set(), committed = new Map(), messages = new Map(), heads = new Map();
  const git = async (cwd, args, input) => (await runGit(cwd, args, input, { localOnly: true })).stdout.toString('utf8');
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
  let hearsGit = false;
  // Fails when Git could not say whether there is a repository.
  function rootOf(directory) {
    const known = roots.get(directory);
    if (known) return known;
    const asked = git(directory, ['rev-parse', '--show-toplevel']).then(found => found.trim(), error => {
      if (/not a git repository/i.test(String(error.stderr))) return undefined;
      if (roots.get(directory) === asked) roots.delete(directory);
      throw error;
    });
    if (hearsGit) roots.set(directory, asked);
    return asked;
  }
  // Whether a commit in this repository is heard of. Without that an answer holds for one version of a document only.
  const isHeard = root => [...heads.keys()].some(repository => repository.rootUri?.fsPath && !path.relative(repository.rootUri.fsPath, root));
  const bare = line => line.replace(/\s+/g, ''), indent = line => /^\s*/.exec(line)[0];
  // Every line of the file in the last commit, and in the one that is being merged. More lines than these do no harm.
  const committedLines = (key, directory, file) => {
    const known = committed.get(key);
    if (known) return known;
    const asked = git(directory, ['cat-file', '--batch'], `HEAD:./${file}\nMERGE_HEAD:./${file}\n`).then(found => /^[0-9a-f]+ blob /.test(found) ? new Set(found.split('\n').map(bare)) : undefined,
      () => { if (committed.get(key) === asked) committed.delete(key); });
    committed.set(key, asked);
    return asked;
  };
  // Whether only lines were typed in that Git does not know and that the last commit has nowhere, neither before nor now: Git then
  // compares the same lines as before, and every line keeps its author.
  async function sameAuthors(last, now, key, directory, file) {
    const found = await last.reading;
    if (!found || !last.isLasting) return false;
    const before = last.text.split('\n'), lines = now.split('\n'), changed = [];
    if (before.length !== lines.length) return false;
    for (const [index, line] of lines.entries()) if (line !== before[index]) changed.push(index);
    if (changed.some(index => found.lines[index] !== '' || !bare(before[index]) || !bare(lines[index]) || indent(before[index]) !== indent(lines[index]))) return false;
    const old = changed.length ? await committedLines(key, directory, file) : new Set();
    return Boolean(old) && changed.every(index => !old.has(bare(before[index])) && !old.has(bare(lines[index])));
  }
  // isChosen: somebody has asked for it and waits, so Git is asked again when it has failed before.
  async function blame(document, options = {}, isChosen = false) {
    const from = origin(document.uri), text = document.getText(), { version, isDirty } = document;
    if (!from || text.length > MAX_BYTES) return undefined;
    const uri = document.uri.toString(), how = moves(options), own = blames.filter(item => item.uri === uri && item.how === how.join(' '));
    // What Git said about the text of an unsaved editor does not hold for the saved file, whose signs can be written in another way.
    // The versions of a file that is opened again start anew, perhaps with another text.
    const known = own.find(item => item.text === text && (item.version === version && item.isDirty === isDirty || item.isLasting && (isDirty || !item.isDirty)));
    if (known && !(known.hasFailed && (isChosen || Date.now() >= known.until))) return known.reading;
    if (known) blames.splice(blames.indexOf(known), 1);
    if (unknown.has(uri)) return undefined;
    const directory = path.dirname(from.file), file = path.basename(from.file);
    // The text that was compared before this one. Options that look for moved lines weigh each letter of a line.
    const last = isDirty && !options.within && !options.across ? own.findLast(item => !item.isWaiting) : undefined;
    const entry = { uri, how: how.join(' '), version, isDirty, text, isLasting: false, isWaiting: Boolean(last) };
    entry.reading = (async () => {
      const root = await rootOf(directory);
      if (!root) return undefined;
      const hasEvents = isHeard(root);
      if (hasEvents && last) {
        if (await sameAuthors(last, text, uri, directory, file)) { entry.isLasting = true; entry.isWaiting = false; return last.reading; }
        // Typed on while Git was busy with the text before: nobody waits for this one any more.
        if (document.version !== version) return undefined;
      }
      entry.isWaiting = false;
      // The text of an unsaved editor is compared as it stands.
      const revision = from.revision ? [from.revision] : isDirty ? ['--contents', '-'] : [];
      const output = await git(directory, ['blame', '--porcelain', ...how, ...revision, '--', file], !from.revision && isDirty ? text : undefined).catch(error => {
        if (!/no such path/i.test(String(error.stderr))) throw error;
        if (hasEvents && blames.includes(entry)) unknown.add(uri);
      });
      if (output === undefined) return undefined;
      // What Git has read may not be the text of the editor: the file is written in another encoding, or has just been changed.
      const compared = output.split('\n').filter(line => line.startsWith('\t')).map(line => line.slice(1).replace(/\r$/, '')).join('\n').replace(/^\uFEFF/, '');
      entry.isLasting = hasEvents && compared === text.replace(/\r\n/g, '\n').replace(/\n$/, '');
      return { root, file: from.file, ...parseBlame(output) };
    })().catch(error => {
      // Git was too slow or broke down. An answer that is too long is so each time.
      entry.hasFailed = true; entry.until = error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? Infinity : Date.now() + AGAIN;
      return undefined;
    });
    if (blames.length >= MAX_BLAMES) blames.shift();
    blames.push(entry);
    return entry.reading;
  }

  // ---- Counting --------------------------------------------------------------------------------------------------------------
  const javaReady = () => java?.getState?.()?.ready === true;
  // The lines of files that are not open, until the file is another one.
  const files = new Map();
  async function linesIn(file) {
    const stat = await fs.stat(file).catch(() => undefined), stamp = stat && [stat.mtimeMs, stat.ctimeMs, stat.size].join(' '), known = files.get(file);
    files.delete(file);
    const lines = !stat ? undefined : known?.stamp === stamp ? known.lines : (await fs.readFile(file, 'utf8').catch(() => undefined))?.split(/\r?\n/);
    if (lines) files.set(file, { stamp, lines });
    if (files.size > MAX_FILES) files.delete(files.keys().next().value);
    return lines;
  }
  const linesOf = async uris => {
    const texts = new Map();
    await Promise.all([...new Set(uris)].slice(0, 100).map(async uri => {
      const open = source(uri), target = vscode.Uri.parse(uri, true);
      const lines = open ? open.getText().split(/\r?\n/) : target.scheme === 'file' ? await linesIn(target.fsPath) : undefined;
      if (lines) texts.set(uri, lines);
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
      const cancellation = new vscode.CancellationTokenSource(); let isLate = false, isAnswered = false; counting++;
      const limit = setTimeout(() => { isLate = true; cancellation.cancel(); }, patience);
      const stop = vscode.workspace.onDidChangeTextDocument(event => { if (event.document === document && event.contentChanges.length) cancellation.cancel(); });
      // The engine is asked again only for what may be another number by now.
      const counted = async (what, words, find) => {
        const id = `${what} ${declaration.id}`, state = counts.settle(), known = counts.get(id);
        if (known) return known.value;
        const value = await find();
        if (!cancellation.token.isCancellationRequested) counts.keep(id, state, value, words);
        return value;
      };
      try {
        const result = { usages: '', inheritors: '' };
        if (usages && !declaration.anonymous) {
          const number = script ? await scriptUsages(document, declaration) : await counted('usages', declaration.words, () => javaUsages(own, declaration, cancellation.token));
          // Code Vision: Minimum usages, of Advanced Settings, for Java.
          const least = script ? 0 : Number(vscode.workspace.getConfiguration?.('rocketbrain.java.codeVision')?.get?.('minimumUsages')) || 0;
          if ((number || number === 0 && !(!script && quietWithoutUsages(declaration, entry.text))) && !(number < least)) result.usages = usagesText(number, script);
        }
        // No name in a method body gives or takes an inheritor.
        if (inheritors && inherits(declaration, entry.language)) result.inheritors = inheritorsText(await counted('inheritors', [], async () => (await inheritorsOf(own, declaration.position, cancellation.token)).length), declaration);
        // A script service cannot be stopped: what it tells late is right all the same.
        isAnswered = (script || !cancellation.token.isCancellationRequested) && document.version === version;
        return isAnswered ? result : null;
      } catch (error) {
        if (!disposed && !cancellation.token.isCancellationRequested) output?.appendLine(`Code vision: ${error.message}`);
        return null;
      } finally {
        clearTimeout(limit); stop.dispose(); cancellation.dispose(); counting--;
        if (isLate && !isAnswered && !disposed) output?.appendLine(`Code vision: no number for ${declaration.name} within ${patience / 1000} s.`);
        // A text that has changed is read again anyway.
        if (isAnswered) missed.delete(declaration.id); else if (usable(document) && document.version === version) askLater(declaration.id);
      }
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
        const isType = symbol => TYPES.includes(symbol.kind), bare = symbol => symbol.name.replace(/<.*$/s, '').replace(/\(.*$/s, '');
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
      const document = source(uri), found = usable(document) ? await blame(document, options, true) : undefined;
      if (!found || !found.commits.size) return null;
      const ids = [...found.commits.keys()];
      if (messages.size > MAX_MESSAGES) messages.clear();
      // A commit never changes: its message is asked for once.
      const asked = ids.slice(0, 500).filter(id => !messages.has(id));
      const list = asked.length ? await git(found.root, ['log', '--no-walk=unsorted', '--format=%H%x00%B%x01', ...asked]).catch(() => '') : '';
      for (const part of list.split('\x01')) { const [id, message] = part.trimStart().split('\0'); if (message !== undefined) messages.set(id, message.trim()); }
      // The order of the commits: the newest has the strongest color.
      const order = [...found.commits.values()].sort((a, b) => a.time - b.time).map(commit => commit.id);
      return { commits: [...found.commits.values()].map(commit => ({ id: commit.id, author: commit.author ?? '', email: commit.email ?? '', time: commit.time ?? 0, committed: commit.committed ?? commit.time ?? 0,
        message: messages.get(commit.id) ?? commit.summary ?? '', order: order.indexOf(commit.id), path: commit.filename, previous: commit.previous ?? null })),
      lines: found.lines.map(id => id ? ids.indexOf(id) : -1), places: found.places, root: found.root };
    },
    // A revision of the file beside the one before it.
    async [COMMANDS.showDiff]({ uri, id } = {}) {
      const document = source(uri), api = await gitApi(), found = document && await blame(document, {}, true), commit = found?.commits.get(id);
      if (!commit || !api) return false;
      const at = (file, ref) => api.toGitUri(vscode.Uri.file(path.join(found.root, ...file.split('/'))), ref), file = commit.filename;
      const before = commit.previous ? at(commit.previous.path, commit.previous.id) : vscode.Uri.from({ scheme: 'rocketbrain-no-revision', path: `/${file}` });
      const name = path.basename(file), short = value => value.slice(0, 8);
      await vscode.commands.executeCommand('vscode.diff', before, at(file, id), commit.previous ? `${name} (${short(commit.previous.id)} vs ${short(id)})` : `${name} (${short(id)})`, { preview: true });
      return true;
    },
    // The file as it was in a commit, or before it. The workbench opens it under this title with its own annotations.
    async [COMMANDS.open]({ uri, id, previous = false } = {}) {
      const document = source(uri), api = await gitApi(), found = document && await blame(document, {}, true), commit = found?.commits.get(id);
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
  const tell = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!disposed) Promise.resolve(vscode.commands.executeCommand(CHANGED)).catch(() => {}); }, 400);
  };
  // The workbench keeps the number it has when there is no new one, and does not ask again by itself: it is told to, when the engine has had
  // its pause and no other number is being counted.
  const askLater = id => {
    const tries = (missed.get(id) ?? 0) + 1; missed.delete(id); missed.set(id, tries); if (missed.size > MAX_FILES) missed.delete(missed.keys().next().value);
    if (tries <= MOST_TRIES) wake(pause * 2 ** (tries - 1));
  };
  const wake = time => { clearTimeout(again); again = setTimeout(() => { if (counting) wake(time); else if (!disposed) tell(); }, time); };
  // Other projects or another engine can give each name another meaning. Who wrote a line stays the same.
  const changed = () => { counts.forget(true); missed.clear(); read.clear(); dropUnsure(); tell(); };
  // Answers of repositories whose commits are not heard of, and of files whose text could not be compared. They hold until something happens.
  const dropUnsure = uri => { blames.splice(0, blames.length, ...blames.filter(item => item.isLasting || uri !== undefined && item.uri !== uri)); };
  const forgetGit = () => { blames.length = 0; roots.clear(); unknown.clear(); committed.clear(); };
  // The last commit, and what is on its way into the next one: a file is added there, if only by its name, and a merge brings another commit into it.
  const headOf = ({ state }) => ({ commit: state?.HEAD?.commit, next: JSON.stringify([...state?.mergeChanges ?? [], ...state?.indexChanges ?? [], ...(state?.workingTreeChanges ?? []).filter(change => change.status === INTENT_TO_ADD)].map(change => [change.status, String(change.uri)])) });
  const watch = repository => {
    heads.set(repository, headOf(repository));
    const listener = repository.state?.onDidChange?.(() => {
      const before = heads.get(repository), now = headOf(repository);
      if (!before || before.commit === now.commit && before.next === now.next) return;
      heads.set(repository, now); forgetGit();
      if (before.commit !== now.commit) { counts.committed(); tell(); }
    });
    if (listener) subscriptions.push(listener);
  };
  subscriptions.push(vscode.workspace.onDidChangeConfiguration?.(event => { if (event.affectsConfiguration('rocketbrain.java.codeVision')) tell(); }));
  // The Git extension makes a new object of a repository each time it is asked or tells of one: what stays is its folder.
  const unwatch = ({ rootUri }) => { for (const repository of heads.keys()) if (repository.rootUri?.fsPath === rootUri?.fsPath) heads.delete(repository); };
  void gitApi().then(api => {
    if (disposed || !api) return;
    hearsGit = true;
    for (const repository of api.repositories ?? []) watch(repository);
    subscriptions.push(api.onDidOpenRepository?.(repository => { watch(repository); forgetGit(); }), api.onDidCloseRepository?.(repository => { unwatch(repository); forgetGit(); }));
  }, () => {});

  for (const [id, run] of Object.entries(handlers)) {
    subscriptions.push(vscode.commands.registerCommand(id, async request => {
      try { return await run(request); }
      catch (error) { if (!disposed) output?.appendLine(`Code vision: ${error.message}`); return null; }
    }));
  }
  subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('rocketbrain-no-revision', { provideTextDocumentContent: () => '' }),
    vscode.workspace.onDidSaveTextDocument(({ uri }) => {
      dropUnsure(uri.toString());
      // The Git extension does not open every repository, so a folder without one is looked at again.
      const folder = uri.scheme === 'file' ? path.dirname(uri.fsPath) : '', root = roots.get(folder);
      void root?.then(found => { if (!found && roots.get(folder) === root) roots.delete(folder); }, () => {});
    }),
    vscode.workspace.onDidCloseTextDocument(document => read.delete(document.uri.toString())));

  // The editors that are open already ask once the answers are there.
  tell();

  return { COMMANDS, changed, dispose() { disposed = true; clearTimeout(timer); clearTimeout(again); for (const item of subscriptions) item?.dispose?.(); counts.dispose(); read.clear(); files.clear(); messages.clear(); forgetGit(); } };
}

module.exports = { COMMANDS, registerCodeVision };
