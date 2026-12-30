'use strict';

// The auto-import hint of IntelliJ IDEA 2026.3 (docs/desktop-03420-import-hint.md): the classes a name the Java engine cannot resolve
// may come from, and the import of the chosen one. The workbench draws the hint and the Class to Import list
// (desktop/workbench/rocketbrainImportHint.ts); the candidates are the engine's own Import quick fixes.

const path = require('node:path');
const { protocolRange } = require('./format-edits');
const { javaFile } = require('./java-syntax');
const { placeNames } = require('./quick-definition-vscode');
const { hearDisk, isWithin } = require('../disk-events');
const { excludable, isExcluded } = require('./auto-import');
const { addedImports, excludedNames } = require('./auto-import-vscode');

const UNDEFINED_TYPE = '16777218', UNDEFINED_NAME = '570425394', UNRESOLVED_VARIABLE = '33554515', UNDEFINED_METHOD = '67108964';
const candidatesId = 'rocketbrain.java.importHint.candidates', applyId = 'rocketbrain.java.importHint.apply', placesId = 'rocketbrain.java.importHint.places';
const changedId = 'rocketbrain.desktop.importHint.refresh';
// Packages of the JDK's own inside, which a project does not import.
const internal = /^(?:sun|com\.sun|jdk)\./u;
const identifier = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const qualified = value => typeof value === 'string' && value.length < 1024 && value.split('.').length > 1 && value.split('.').every(part => identifier.test(part));
const importTitle = /^Import ['‘]([^'’]+)['’] \(([^)]+)\)$/u;
const notResolved = /^(\S+) cannot be resolved to a type$/u, notNamed = /^(\S+) cannot be resolved(?: to a variable)?$/u, notCalled = /^The method ([^\s(]+)\([^\n]*\) is undefined for the type /u;
const STATICS = 'rocketbrain.java.statics';

/** What an unknown name can be: a class, also one that a dot follows, a static method or a static field. undefined for other problems. */
function kindOf(code, message, name, before, after) {
  if (code === UNDEFINED_TYPE) return notResolved.exec(message)?.[1] === name ? 'class' : undefined;
  if (/\.\s*$/u.test(before)) return undefined;
  if (code === UNDEFINED_METHOD) return notCalled.exec(message)?.[1] === name ? 'method' : undefined;
  return (code === UNDEFINED_NAME || code === UNRESOLVED_VARIABLE) && notNamed.exec(message)?.[1] === name ? /^\s*\./u.test(after) ? 'class' : 'constant' : undefined;
}

/** The order of the candidates: the file's own package, java.lang, java.util, the other java packages, javax, then the rest; by name within. */
function rankCandidates(names, ownPackage = '') {
  const group = name => {
    const at = name.slice(0, name.lastIndexOf('.'));
    if (at === ownPackage) return 0;
    if (at === 'java.lang') return 1;
    if (at === 'java.util') return 2;
    if (at.startsWith('java.')) return 3;
    if (at.startsWith('javax.')) return 4;
    return 5;
  };
  return [...names].sort((a, b) => group(a) - group(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The qualified names the Import quick fixes offer for the name, without the JDK's inside. */
function importCandidates(actions, name, ownPackage) {
  const found = new Set();
  for (const action of (Array.isArray(actions) ? actions : []).slice(0, 200)) {
    const match = importTitle.exec(typeof action?.title === 'string' ? action.title : '');
    if (!match || match[1] !== name || action.disabled) continue;
    const fqn = match[2] + '.' + name;
    if (qualified(fqn) && !internal.test(fqn)) found.add(fqn);
  }
  return rankCandidates(found, ownPackage);
}

function packageOf(text) {
  const match = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*package\s+([\p{L}\p{N}_$.\s]+?)\s*;/u.exec(text);
  return match ? match[1].replace(/\s+/gu, '') : '';
}

const ENDS = new Set(['{', '}', ';']), DECLARES = new Set(['package', 'import', 'class', 'interface', 'enum', 'record']);
const isHead = words => words.some((word, index) => DECLARES.has(word) && /^[\p{L}_$]/u.test(words[index + 1] ?? ''));
/** What in the whole of a file decides which classes a name can come from: the package, the imports, and the heads of the types with their depth. */
function headsOf(tokens) {
  const heads = []; let words = [], depth = 0;
  for (const { value } of tokens) {
    if (!ENDS.has(value)) { words.push(value); continue; }
    if (isHead(words)) heads.push(`${depth} ${words.join(' ')}`);
    words = []; depth += value === '{' ? 1 : value === '}' ? -1 : 0;
  }
  return heads.join('\n');
}
/** Where a name stands: its statement, as the engine offers other classes behind "implements" than behind "new", and the types around it. */
function standingOf(tokens, offset) {
  const at = tokens.findIndex(token => token.start === offset); if (at < 0) return undefined;
  const before = index => { let from = index; while (from > 0 && !ENDS.has(tokens[from - 1].value)) from--; return tokens.slice(from, index).map(token => token.value); };
  let to = at; while (to < tokens.length && !ENDS.has(tokens[to].value)) to++;
  const around = [];
  for (let index = at - 1, closed = 0; index >= 0; index--) {
    const { value } = tokens[index]; if (value === '}') closed++; if (value !== '{') continue;
    if (closed) closed--; else { const words = before(index); if (isHead(words)) around.push(words.join(' ')); }
  }
  return [before(at).join(' '), tokens.slice(at, to + 1).map(token => token.value).join(' '), ...around].join('\n');
}

// What the engine reads classes from. Of a file that is open the text in the editor counts, which the engine is told of at once.
const READ_BY_ENGINE = /\.(?:java|jar|xml|gradle|kts|properties|toml|iml|classpath)$/iu;
const FILES = 12, NAMES = 200;

/**
 * settles: how long after a change on the disk the engine may still answer as before it, in ms. keeps: how long an answer is used at most;
 * a library can come without a word.
 */
function registerImportHint(vscode, { java, most = 8, settles = 3000, keeps = 30_000, clock = Date.now } = {}) {
  // By file: the classes found for each name, for as long as nothing they depend on changed.
  const files = new Map();
  let disposed = false, movedAt = -Infinity, lastState;
  const code = diagnostic => String(diagnostic.code?.value ?? diagnostic.code);
  // The engine's problems with unknown names whose words still stand where it found them.
  const whatIs = (document, diagnostic) => {
    const { start, end } = diagnostic.range; if (diagnostic.source !== 'Java' || diagnostic.severity !== vscode.DiagnosticSeverity.Error || start.line !== end.line) return undefined;
    const beside = (from, to) => document.getText(new vscode.Range(start.line, from, start.line, to));
    return kindOf(code(diagnostic), String(diagnostic.message), document.getText(diagnostic.range), code(diagnostic) === UNDEFINED_TYPE ? '' : beside(0, start.character), code(diagnostic) === UNDEFINED_TYPE ? '' : beside(end.character, end.character + 200));
  };
  const unresolved = (document, lines, kinds = ['class', 'method', 'constant']) => vscode.languages.getDiagnostics(document.uri).filter(({ range: { start } }) => !lines || start.line >= lines[0] && start.line <= lines[1]).filter(diagnostic => kinds.includes(whatIs(document, diagnostic)));
  const actionsAt = (uri, range, resolve) => vscode.commands.executeCommand('vscode.executeCodeActionProvider', uri, range,
    vscode.CodeActionKind.QuickFix.value, ...resolve ? [resolve] : []);
  // The engine alone is asked: the actions of all others are worked out for nothing. For static members it knows only those of a few classes, so the inspector looks.
  async function importsAt(opened, diagnostic, name, ownPackage, kind) {
    if (kind !== 'class') {
      const found = await vscode.commands.executeCommand(STATICS, opened.uri, opened.getText(), opened.offsetAt(diagnostic.range.start)); return (Array.isArray(found) ? found : []).filter(([what, owner]) => what === kind && qualified(`${owner}.${name}`) && !internal.test(owner)).map(([, owner]) => `${owner}.${name}`);
    }
    if (!java?.typeImportActions) return importCandidates(await actionsAt(opened.uri, diagnostic.range), name, ownPackage);
    const { state = 'running' } = java.getState?.() ?? {}, range = protocolRange(diagnostic.range); if (state !== 'running') return [];
    return importCandidates(await java.typeImportActions({ uri: opened.uri.toString() }, range, { range, severity: 1, code: code(diagnostic), source: 'Java', message: diagnostic.message }), name, ownPackage);
  }
  const forgetOthers = uri => { for (const key of [...files.keys()]) if (key !== uri) files.delete(key); };
  const renew = () => { movedAt = clock(); files.clear(); };
  const isOpen = file => vscode.workspace.textDocuments.some(item => !item.isClosed && item.uri.scheme === 'file' && path.relative(item.uri.fsPath, file) === '');
  // What comes or goes can be a folder with classes in it.
  const disk = java?.typeImportActions && hearDisk(vscode, (file, what) => { if (!isWithin(vscode.workspace, file, ['.git']) && (what !== 'changed' || READ_BY_ENGINE.test(file) && !isOpen(file))) renew(); });
  /** Whether an answer can outlive an edit of its file. The engine must have read the project; what it said before that is forgotten. */
  function canKeep() {
    const state = java?.getState?.(), isReady = state?.ready === true && !state.projectAnalysis?.active, now = [isReady, state?.state, state?.runtimeIdentity, state?.indexGeneration].join();
    if (now !== lastState) { lastState = now; files.clear(); }
    return isReady && Boolean(disk?.isWatching);
  }
  /** What is known of a file as it is now. An edit that changes no head leaves the names of before. */
  function knownOf(opened, isLasting) {
    const uri = opened.uri.toString(), before = files.get(uri); if (before?.document === opened && before.version === opened.version) return before;
    const tokens = isLasting ? javaFile(opened.getText()).tokens : undefined, heads = tokens && headsOf(tokens);
    const known = { document: opened, version: opened.version, tokens, heads, names: tokens && before?.document === opened && before.heads === heads ? before.names : new Map() };
    files.delete(uri); files.set(uri, known); if (files.size > FILES) files.delete(files.keys().next().value);
    return known;
  }
  function classesFor(opened, diagnostic, name, ownPackage, kind) {
    const { start } = diagnostic.range, { names, tokens, version } = knownOf(opened, canKeep()), standing = tokens && standingOf(tokens, opened.offsetAt(start)), now = clock();
    const key = `${kind} ${name}\n${standing ?? `${version}:${start.line}:${start.character}`}`, kept = names.get(key);
    // The engine looks at the place it was asked about in the text of the moment when it answers, and a line typed above has moved the name
    // away by then. So an answer counts for later texts only when nothing was typed before it came.
    if (kept && now - kept.asked < keeps && (kept.isSure || kept.version === version)) return kept.found;
    const own = { asked: now, version, isSure: false, found: importsAt(opened, diagnostic, name, ownPackage, kind) };
    if (now - movedAt < settles) return own.found;
    names.delete(key); names.set(key, own); if (names.size > NAMES) names.delete(names.keys().next().value);
    own.found.then(() => { own.isSure = opened.version === version; }, () => { if (names.get(key) === own) names.delete(key); });
    return own.found;
  }
  async function document(value) {
    if (typeof value !== 'string') return undefined;
    const uri = vscode.Uri.parse(value), open = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString());
    const found = open ?? (uri.scheme === 'file' ? await vscode.workspace.openTextDocument(uri) : undefined);
    return found?.languageId === 'java' && !found.isClosed ? found : undefined;
  }

  // { uri, lines: [first, last], caret, kinds } → { version, items }: the unresolved names on those lines that something can be imported for,
  // with the candidates in order. Only the ones nearest the caret line are asked about. An item without a kind is a class.
  async function candidates(request) {
    const opened = await document(request?.uri);
    if (!opened) return { version: -1, items: [] };
    const lines = Array.isArray(request.lines) && request.lines.length === 2 ? request.lines.map(Number) : undefined, caret = Number(request.caret) || 0;
    const version = opened.version, ownPackage = packageOf(opened.getText()), items = [], left = excludedNames(vscode), kinds = Array.isArray(request.kinds) ? request.kinds.flatMap(kind => kind === 'static' ? ['method', 'constant'] : [kind]) : undefined;
    const near = unresolved(opened, lines, kinds).sort((a, b) => Math.abs(a.range.start.line - caret) - Math.abs(b.range.start.line - caret) ||
      a.range.start.line - b.range.start.line || a.range.start.character - b.range.start.character).slice(0, most);
    for (const diagnostic of near) {
      const { start, end } = diagnostic.range, name = opened.getText(diagnostic.range), kind = whatIs(opened, diagnostic);
      if (!identifier.test(name)) continue;
      // Without an answer of the engine there is nothing to offer.
      const found = (await classesFor(opened, diagnostic, name, ownPackage, kind).catch(() => [])).filter(candidate => !isExcluded(candidate, left));
      if (opened.version !== version || disposed) return { version: -1, items: [] };
      if (found.length) items.push({ line: start.line, character: start.character, end: end.character, name, ...kind === 'class' ? {} : { kind }, candidates: found });
    }
    return { version, items: items.sort((a, b) => a.line - b.line || a.character - b.character) };
  }

  // { uri, names } → for each qualified name the module, the JDK or the library it comes from, as in Choose Implementation.
  async function places(request) {
    const opened = await document(request?.uri), names = Array.isArray(request?.names) ? request.names.filter(qualified).slice(0, 50) : [];
    if (!opened || !names.length) return [];
    const where = await placeNames(vscode, java ?? {}), found = new Map();
    for (const simple of new Set(names.map(name => name.slice(name.lastIndexOf('.') + 1)))) {
      const symbols = await Promise.resolve(vscode.commands.executeCommand('vscode.executeWorkspaceSymbolProvider', simple)).catch(() => undefined);
      for (const symbol of Array.isArray(symbols) ? symbols : []) {
        const fqn = `${symbol.containerName}.${symbol.name}`;
        if (symbol.name === simple && names.includes(fqn) && !found.has(fqn) && symbol.location?.uri) found.set(fqn, where(symbol.location.uri, opened.uri));
      }
    }
    return names.map(name => found.get(name) ?? { where: '', isLibrary: false });
  }

  // { uri, line, character, end, fqn } → whether the import was added.
  async function apply(request) {
    const opened = await document(request?.uri);
    if (!opened || !qualified(request.fqn) || internal.test(request.fqn)) return false;
    const range = new vscode.Range(Number(request.line), Number(request.character), Number(request.line), Number(request.end));
    const name = opened.getText(range), at = request.fqn.lastIndexOf('.'), problem = unresolved(opened).find(item => item.range.isEqual(range)), kind = problem && whatIs(opened, problem);
    if (request.fqn.slice(at + 1) !== name || !problem) return false;
    if (kind !== 'class') {
      const { version } = opened, text = opened.getText(), edits = await addedImports(vscode, opened, text, [{ name: request.fqn, isStatic: true }]); if (!edits.length || opened.version !== version) return false;
      const edit = new vscode.WorkspaceEdit(); for (const item of edits) edit.replace(opened.uri, new vscode.Range(opened.positionAt(item.start), opened.positionAt(item.end)), item.text); return vscode.workspace.applyEdit(edit);
    }
    const owner = request.fqn.slice(0, at), wanted = item => {
      const match = importTitle.exec(typeof item?.title === 'string' ? item.title : '');
      return match?.[1] === name && match[2] === owner && !item.disabled;
    };
    // Only the actions up to the import are worked out, not the many "Change to" ones after it.
    const listed = await actionsAt(opened.uri, range), index = Array.isArray(listed) ? listed.findIndex(wanted) : -1;
    if (index < 0) return false;
    const actions = await actionsAt(opened.uri, range, index + 1), action = (Array.isArray(actions) ? actions : []).find(wanted);
    if (!action || !action.edit && !action.command) return false;
    if (action.edit && !await vscode.workspace.applyEdit(action.edit)) return false;
    if (action.command) await vscode.commands.executeCommand(action.command.command, ...action.command.arguments ?? []);
    return true;
  }

  // The workbench asks again once the engine has looked at a changed Java file.
  const changed = vscode.languages.onDidChangeDiagnostics(event => {
    const shown = new Set(vscode.window.visibleTextEditors.filter(editor => editor.document.languageId === 'java').map(editor => editor.document.uri.toString()));
    for (const uri of event.uris) if (shown.has(uri.toString())) void Promise.resolve(vscode.commands.executeCommand(changedId, uri.toString())).catch(() => undefined);
  });
  // What is typed in another file can make a class, and what a closed one had unsaved is gone.
  const subscriptions = [changed, disk, java?.workbench?.onDidChange?.(renew), vscode.workspace.onDidChangeWorkspaceFolders?.(renew), vscode.workspace.onDidChangeConfiguration?.(renew),
    vscode.workspace.onDidChangeTextDocument?.(({ document: edited, contentChanges }) => { if (edited.languageId === 'java' && contentChanges.length) forgetOthers(edited.uri.toString()); }),
    vscode.workspace.onDidCloseTextDocument?.(closed => { if (closed.languageId === 'java') files.clear(); }), vscode.commands.registerCommand(candidatesId, candidates), vscode.commands.registerCommand(applyId, apply),
    vscode.commands.registerCommand(placesId, places)];
  return { candidates, apply, places, dispose: () => { disposed = true; for (const item of subscriptions) item?.dispose(); files.clear(); } };
}

module.exports = { STATICS, applyId, candidatesId, changedId, excludable, importCandidates, kindOf, packageOf, placesId, rankCandidates, registerImportHint };
