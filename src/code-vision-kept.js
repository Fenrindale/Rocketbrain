'use strict';

// The counts of Code vision between two pauses in typing. For each of them the Java engine searches the whole project, so a count stays
// until something happens that can make it another one: what was typed since is compared with the text the count was asked for.

const path = require('node:path');
const { OLD, hearDisk, isWithin } = require('./disk-events');
const { javaFile } = require('./java/java-syntax');

const SCRIPTS = ['javascript', 'javascriptreact', 'typescript', 'typescriptreact'];
const WORDS = /[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*/gu, WORD = /^[\p{L}\p{Nl}_$]/u;
const isWord = text => text.match(WORDS)?.[0] === text;
const CLOSED_TEXT = /^(?:"""[\s\S]*"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')$/u;
// What stands before the brackets in front of the brace of a statement. Behind other brackets a class begins: new Name() { }.
const STATEMENTS = new Set(['if', 'for', 'while', 'switch', 'catch', 'try', 'synchronized']);
const MAX_TEXT = 512 * 1024, MOST = 5000;

/**
 * The index of the brace that closes the body opened at a token. Nothing when the body is more than statements: a class inside it can
 * override and inherit, and a text or a bracket that is not closed changes how what follows is read.
 */
function endOfBody(tokens, from) {
  const open = [from], opened = new Map();
  for (let at = from + 1; at < tokens.length; at++) {
    const { value } = tokens[at], before = tokens[at - 1].value;
    if (['interface', 'enum', '#', '`', '\\'].includes(value) || value === 'class' && before !== '.') return undefined;
    if (value === 'record' && WORD.test(tokens[at + 1]?.value ?? '') && ['(', '<'].includes(tokens[at + 2]?.value)) return undefined;
    if (/^["']/u.test(value) && !CLOSED_TEXT.test(value)) return undefined;
    if (value === '(') open.push(at);
    else if (value === ')') { if (tokens[open.at(-1)].value === '(') opened.set(at, open.pop()); }
    else if (value === '{') {
      if (before === ')' && !STATEMENTS.has(tokens[opened.get(at - 1) - 1]?.value)) return undefined;
      open.push(at);
    } else if (value === '}') {
      while (tokens[open.pop()].value !== '{');
      if (!open.length) return at;
    }
  }
  return undefined;
}

/** A Java text in two parts: the code without its method bodies, and the bodies and comments by their place in it. */
function shapeOf(text) {
  // A sign can also be written as its number. Then the words of the text are not those the engine reads.
  if (text.length > MAX_TEXT || /\\u+00[2-7]/iu.test(text)) return undefined;
  const { parts, tokens } = javaFile(text), indexes = new Map(tokens.map((token, index) => [token.start, index])), ends = new Map();
  for (const part of parts) {
    const isBody = part.type === 'initializer' || part.type === 'method' && part.body && part.name && tokens[indexes.get(part.name[0]) + 1]?.value === '(';
    const from = isBody ? indexes.get(part.body.start) : undefined, end = from === undefined ? undefined : endOfBody(tokens, from);
    if (end !== undefined && tokens[end].end === part.body.end) ends.set(from, end);
  }
  const code = [], pieces = new Map();
  let behind = 0;
  const piece = to => { const own = text.slice(behind, to).trim(); if (own) pieces.set(code.length, own); };
  const take = ({ value, start, end }) => { piece(start); code.push(value); behind = end; };
  for (let index = 0; index < tokens.length; index++) {
    take(tokens[index]);
    if (ends.has(index)) take(tokens[index = ends.get(index)]);
  }
  piece(text.length);
  return { code: code.join('\0'), pieces };
}

/**
 * The names whose usages an edit can have changed. A usage in a method body or a comment needs the name there, and nothing outside a body
 * depends on what the body says: so these are the words of each body and comment that is another one now, as it was and as it is.
 * Nothing when the code around them has changed, which can give any name another meaning.
 */
function touchedNames(before, after) {
  if (!before || !after || before.code !== after.code) return undefined;
  const names = new Set();
  for (const at of new Set([...before.pieces.keys(), ...after.pieces.keys()])) {
    const was = before.pieces.get(at) ?? '', is = after.pieces.get(at) ?? '';
    if (was !== is) for (const [name] of `${was}\n${is}`.matchAll(WORDS)) names.add(name);
  }
  return names;
}

const BUILD_FILE = /[\\/](?:pom\.xml|gradle\.properties|[^\\/]+\.(?:gradle|gradle\.kts|versions\.toml|iml))$/iu;
const JAVA_FILE = /\.java$/iu, SCRIPT_FILE = /\.[cm]?[jt]sx?$/iu;
// Where a build writes, by the thousand.
const OUTPUT = ['target', 'build', 'out', 'bin', 'dist', 'node_modules', '.gradle', '.idea'];

/**
 * settle() takes in what was typed and tells the state that an answer asked for now belongs to; nothing while the engine may still be
 * behind. keep() holds an answer when that state is still the present one. forget() drops them all; isLate says that the engine hears of
 * the reason after us, as it does of files: it gets `quiet` ms.
 * tell() is called when what was counted may be another number although nobody has typed on the screen: once the engine had its time after
 * the last change, and at the latest `longest` ms after the first one, as some programs never stop to write.
 */
function keepCounts(vscode, quiet, { tell = () => {}, longest = 3 * quiet } = {}) {
  const { workspace } = vscode, counts = new Map(), texts = new Map(), listeners = [];
  let state = 0, calmFrom = 0, timer, since = 0, knownFrom = 0;
  const on = (event, run) => { const listener = event?.(run); if (listener) listeners.push(listener); };
  function later() { since ||= Date.now(); knownFrom = Date.now() + quiet; wait(); }
  function wait() {
    const latest = since + longest, isEarly = latest < knownFrom; clearTimeout(timer);
    // Told before the engine had its time after the last change, the view may have got an old number again: it hears of that change, too.
    timer = setTimeout(() => { since = isEarly ? Date.now() : 0; tell(); if (isEarly) wait(); }, Math.max(0, Math.min(latest, knownFrom) - Date.now())); timer.unref?.();
  }
  // Whatever was shown until the engine has caught up may have been an old number, so it is asked for once more.
  const forget = (isLate = false) => { state++; counts.clear(); if (isLate) { calmFrom = Date.now() + quiet; later(); } };
  const isJava = ({ languageId, uri }) => languageId === 'java' && uri.scheme === 'file';

  function settle() {
    for (const document of workspace.textDocuments) {
      if (document.isClosed || !isJava(document)) continue;
      const key = document.uri.toString(), known = texts.get(key), { version } = document;
      if (known?.document === document && known.version === version) continue;
      const next = { document, version, text: document.getText() };
      texts.set(key, next);
      if (known?.text === next.text) { next.shape = known.shape; continue; }
      // A file that was only opened is as it is on the disk.
      if (!known && version === 1 && !document.isDirty) continue;
      state++;
      if (!counts.size) continue;
      const names = known && touchedNames(known.shape ??= shapeOf(known.text), next.shape = shapeOf(next.text));
      if (!names) counts.clear(); else for (const [id, count] of counts) if (count.names.some(name => names.has(name))) counts.delete(id);
    }
    return Date.now() < calmFrom ? undefined : state;
  }

  // The text of an open file counts, not what was saved.
  const isOpen = file => workspace.textDocuments.some(({ isClosed, uri }) => !isClosed && uri.scheme === 'file' && path.relative(uri.fsPath, file) === '');
  // Of what has an ending: a folder comes and goes alone, without the files in it.
  const isOutput = file => isWithin(workspace, file, ['.git']) || path.extname(file) !== '' && isWithin(workspace, file, OUTPUT);
  const disk = hearDisk(vscode, (file, what) => {
    if (what !== 'changed') { if (JAVA_FILE.test(file) || !isOutput(file)) forget(true); return; }
    if (JAVA_FILE.test(file) ? !isOpen(file) : BUILD_FILE.test(file)) forget(true);
    // Nothing is kept of scripts, but their numbers are on the screen, too.
    else if (SCRIPT_FILE.test(file) && !isOpen(file) && !isOutput(file)) later();
  });
  listeners.push(disk);
  // Whether files.watcherExclude leaves out a folder that can hold sources: nobody tells of a change there.
  const mayMiss = () => (workspace.workspaceFolders ?? []).some(({ uri }) => disk.mayMiss(uri.fsPath, ['.git', 'node_modules']));
  on(workspace.onDidChangeWorkspaceFolders, () => forget(true));
  // The workbench follows what is typed in an editor on the screen. A checkout or a replacement in many files also reaches those behind
  // other tabs. A comparison and a small editor inside another one have no column: the workbench does not follow these.
  const isFollowed = document => (vscode.window?.visibleTextEditors ?? []).some(editor => editor.document === document && editor.viewColumn !== undefined);
  const isSource = ({ languageId, uri }) => uri.scheme === 'file' && ['java', ...SCRIPTS].includes(languageId);
  on(workspace.onDidChangeTextDocument, ({ document, contentChanges }) => { if (contentChanges.length && isSource(document) && !isFollowed(document)) later(); });
  on(workspace.onDidCloseTextDocument, document => {
    if (!isJava(document)) return;
    texts.delete(document.uri.toString());
    // It may have been closed without being saved.
    if (document.version > 1) forget(true);
  });

  return {
    settle, forget,
    /** Another commit is checked out, or a new one was made. The files that a checkout has changed are told of one by one, if at all. */
    committed() { if (mayMiss()) forget(true); else later(); },
    get(id) {
      const count = counts.get(id);
      if (count && Date.now() - count.at >= OLD && mayMiss()) { counts.delete(id); return undefined; }
      return count;
    },
    /** names: the words a usage is written with. */
    keep(id, asked, value, names) {
      if (!disk.isWatching || asked === undefined || !names.every(isWord) || settle() !== asked) return;
      if (counts.size >= MOST) counts.delete(counts.keys().next().value);
      counts.set(id, { value, names, at: Date.now() });
    },
    dispose() { clearTimeout(timer); counts.clear(); texts.clear(); for (const listener of listeners.splice(0)) listener?.dispose?.(); }
  };
}

module.exports = { SCRIPTS, isWord, shapeOf, touchedNames, keepCounts };
